import { followPageLanguage } from "../page_language.js";
import type { FrameStats } from "../renderer.js";
import type { GPUImage, WebGPUBackend } from "./webgpu_backend.js";

const SHELF_STEP = 8; // the heights of the shelves are a multiple of this, so that a shelf fits several

interface Span {
    x: number;
    width: number;
}

interface Shelf {
    y: number;
    height: number;
    free: Span[]; // its free spans, from the left, not touching each other
}

/**
 * Places rectangles in a bigger one, on shelves (rows): each rectangle goes on a shelf of its height (rounded up),
 * left to right, and a freed rectangle can be used by another one on its shelf. The empty shelves at the bottom are
 * given back, for shelves of other heights.
 */
export class ShelfAllocator {
    readonly width: number;
    readonly height: number;
    protected _shelves: Shelf[] = []; // from the top
    protected _bottom = 0; // where the next shelf goes

    constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
    }

    /**
     * @return Where a rectangle of the given size goes (its top-left corner), or `null` if there's no room for it.
     */
    allocate(width: number, height: number) {
        if (
            !(width > 0 && height > 0) ||
            width > this.width ||
            height > this.height
        ) {
            return null;
        }

        const shelfHeight = Math.ceil(height / SHELF_STEP) * SHELF_STEP;

        for (const shelf of this._shelves) {
            if (shelf.height !== shelfHeight) {
                continue;
            }

            for (let a = 0; a < shelf.free.length; a++) {
                const span = shelf.free[a];

                if (span.width >= width) {
                    const x = span.x;

                    span.x += width;
                    span.width -= width;

                    if (span.width === 0) {
                        shelf.free.splice(a, 1);
                    }

                    return { x, y: shelf.y };
                }
            }
        }

        if (this._bottom + shelfHeight > this.height) {
            return null;
        }

        const shelf: Shelf = {
            y: this._bottom,
            height: shelfHeight,
            free: [],
        };

        if (width < this.width) {
            shelf.free.push({ x: width, width: this.width - width });
        }

        this._shelves.push(shelf);
        this._bottom += shelfHeight;

        return { x: 0, y: shelf.y };
    }

    /**
     * Free a rectangle that was allocated (by its top-left corner and width).
     */
    free(x: number, y: number, width: number) {
        const shelf = this._shelves.find((shelf) => shelf.y === y);

        if (shelf === undefined) {
            return;
        }

        // put it back in order, joined to the free spans next to it
        const free = shelf.free;
        let index = free.findIndex((span) => span.x > x);

        if (index === -1) {
            index = free.length;
        }

        free.splice(index, 0, { x, width });

        const next = free[index + 1];

        if (next !== undefined && x + width === next.x) {
            free[index].width += next.width;
            free.splice(index + 1, 1);
        }

        const previous = free[index - 1];

        if (previous !== undefined && previous.x + previous.width === x) {
            previous.width += free[index].width;
            free.splice(index, 1);
        }

        // give back the empty shelves at the bottom
        let last = this._shelves[this._shelves.length - 1];

        while (
            last !== undefined &&
            last.free.length === 1 &&
            last.free[0].width === this.width
        ) {
            this._shelves.pop();
            this._bottom -= last.height;
            last = this._shelves[this._shelves.length - 1];
        }
    }
}

/**
 * A texture shared by the texts and drawings (of a renderer), and a canvas with the same pixels, which they're drawn
 * on: the parts that changed in a frame are copied to the texture together, at its end.
 */
export interface AtlasPage {
    image: GPUImage;
    ctx: CanvasRenderingContext2D;
    allocator: ShelfAllocator;
    changed: {
        left: number;
        top: number;
        right: number;
        bottom: number;
    } | null;
}

/**
 * A rectangle of an atlas' page.
 */
export interface AtlasRegion {
    page: AtlasPage;
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * Pages of textures, where the texts and drawings that are drawn with the 2d context are kept: copying a canvas to
 * the GPU takes long (each time), so they're copied together, once in each frame. And the ones on the same page are
 * drawn together (with one draw call).
 */
export class Atlas {
    readonly pageSize: number;
    readonly maxPages: number;
    protected _gpu: WebGPUBackend;
    protected _pages: AtlasPage[] = [];

    constructor(gpu: WebGPUBackend, pageSize: number, maxPages: number) {
        this._gpu = gpu;
        this.pageSize = pageSize;
        this.maxPages = maxPages;
    }

    /**
     * Find room for a rectangle, on a page that has it (a new one if needed).
     *
     * @return `null` if it's too big for a page (more than half its width, or a quarter of its height), or all the
     *         pages are full.
     */
    allocate(width: number, height: number): AtlasRegion | null {
        if (width > this.pageSize / 2 || height > this.pageSize / 4) {
            return null;
        }

        for (const page of this._pages) {
            const spot = page.allocator.allocate(width, height);

            if (spot !== null) {
                return { page, ...spot, width, height };
            }
        }

        if (this._pages.length >= this.maxPages) {
            return null;
        }

        const page = this._newPage();
        const spot = page.allocator.allocate(width, height);

        return spot === null ? null : { page, ...spot, width, height };
    }

    /**
     * Give back a rectangle, for others.
     */
    free(region: AtlasRegion) {
        region.page.allocator.free(region.x, region.y, region.width);
    }

    /**
     * Get the context to draw a rectangle with: it's cleared, and what's drawn outside of it is cut off. Call
     * `ctx.restore()` after drawing.
     */
    paint(region: AtlasRegion) {
        const { page, x, y, width, height } = region;
        const ctx = page.ctx;
        const changed = page.changed;

        followPageLanguage(ctx.canvas);
        ctx.save();
        ctx.clearRect(x, y, width, height);
        ctx.beginPath();
        ctx.rect(x, y, width, height);
        ctx.clip();
        ctx.beginPath();

        if (changed === null) {
            page.changed = {
                left: x,
                top: y,
                right: x + width,
                bottom: y + height,
            };
        } else {
            changed.left = Math.min(changed.left, x);
            changed.top = Math.min(changed.top, y);
            changed.right = Math.max(changed.right, x + width);
            changed.bottom = Math.max(changed.bottom, y + height);
        }

        return ctx;
    }

    /**
     * Copy what was drawn on the pages since the last time to their textures (one copy for each page).
     */
    upload(stats?: FrameStats | null) {
        let failed: Set<GPUImage> | undefined;
        for (const page of this._pages) {
            const changed = page.changed;

            if (changed !== null) {
                const uploaded = this._gpu.uploadCanvas(
                    page.ctx.canvas,
                    page.image,
                    changed.right - changed.left,
                    changed.bottom - changed.top,
                    changed.left,
                    changed.top,
                );
                page.changed = null;
                if (!uploaded) {
                    // Clearing pixels cannot make a tainted canvas readable again.
                    (failed ??= new Set()).add(page.image);
                    page.image.texture.destroy();
                } else if (stats) {
                    stats.textureUploads++;
                }
            }
        }
        if (failed) {
            this._pages = this._pages.filter((page) => !failed.has(page.image));
        }
        return failed;
    }

    /**
     * Destroy the pages' textures.
     */
    destroy() {
        for (const page of this._pages) {
            page.image.texture.destroy();
        }

        this._pages = [];
    }

    protected _newPage() {
        const size = this.pageSize;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        if (ctx === null) {
            throw new Error("Unable to create 2D canvas context.");
        }

        canvas.width = size;
        canvas.height = size;

        const page: AtlasPage = {
            image: this._gpu.createImage(size, size),
            ctx,
            allocator: new ShelfAllocator(size, size),
            changed: null,
        };

        this._pages.push(page);

        return page;
    }
}
