// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { Atlas, ShelfAllocator } from "./atlas";
import type { WebGPUBackend } from "./webgpu_backend";

describe("ShelfAllocator", function () {
    test("places the rectangles left to right, on shelves of their height (rounded up to 8), from the top", function () {
        const shelves = new ShelfAllocator(100, 40);

        expect(shelves.allocate(30, 10)).toEqual({ x: 0, y: 0 }); // a shelf 16 high
        expect(shelves.allocate(30, 14)).toEqual({ x: 30, y: 0 });
        expect(shelves.allocate(30, 5)).toEqual({ x: 0, y: 16 }); // 8 high
        expect(shelves.allocate(40, 16)).toEqual({ x: 60, y: 0 });
        expect(shelves.allocate(1, 16)).toEqual({ x: 0, y: 24 }); // no room on the first one: the last shelf (16 + 8 + 16 = 40)
        expect(shelves.allocate(1, 1)).toEqual({ x: 30, y: 16 });
        expect(shelves.allocate(80, 1)).toBe(null); // no room left (69 on its shelf, and no room for another)
    });

    test("doesn't place a rectangle that's too big, or empty", function () {
        const shelves = new ShelfAllocator(100, 40);

        expect(shelves.allocate(101, 1)).toBe(null);
        expect(shelves.allocate(1, 41)).toBe(null);
        expect(shelves.allocate(0, 10)).toBe(null);
        expect(shelves.allocate(100, 40)).toEqual({ x: 0, y: 0 });
    });

    test("a freed rectangle is used by the next ones (joined to the free space next to it)", function () {
        const shelves = new ShelfAllocator(100, 8); // one shelf

        shelves.allocate(30, 8);
        shelves.allocate(30, 8);
        shelves.allocate(30, 8);

        shelves.free(30, 0, 30);
        expect(shelves.allocate(40, 8)).toBe(null);

        shelves.free(0, 0, 30);
        expect(shelves.allocate(40, 8)).toEqual({ x: 0, y: 0 });

        shelves.free(0, 0, 40);
        shelves.free(60, 0, 30);
        expect(shelves.allocate(100, 8)).toEqual({ x: 0, y: 0 });

        shelves.free(5, 99, 10); // not on a shelf
    });

    test("the empty shelves at the bottom are given back, for shelves of other heights", function () {
        const shelves = new ShelfAllocator(100, 32);

        shelves.allocate(100, 8);
        shelves.allocate(100, 16);
        shelves.allocate(100, 8);
        expect(shelves.allocate(10, 16)).toBe(null);

        shelves.free(0, 8, 100); // the middle one stays, as the one below is used
        expect(shelves.allocate(10, 24)).toBe(null);

        shelves.free(0, 24, 100); // gives back both
        expect(shelves.allocate(10, 24)).toEqual({ x: 0, y: 8 });
    });
});

/**
 * Find room in an atlas (and fail the test if there's none).
 */
function place(atlas: Atlas, width: number, height: number) {
    const region = atlas.allocate(width, height);

    if (region === null) {
        throw new Error(`No room for ${width}x${height}.`);
    }

    return region;
}

describe("Atlas", function () {
    afterEach(function () {
        vi.restoreAllMocks();
    });

    /**
     * An atlas with pages of 64 pixels, with a backend that makes pretend textures (and a 2d context that records
     * its calls).
     */
    function makeAtlas(maxPages = 2) {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
            function (this: HTMLCanvasElement) {
                const calls: unknown[][] = [];

                return new Proxy(
                    { canvas: this, calls },
                    {
                        get(target, property) {
                            if (property in target) {
                                return target[property as "calls"];
                            }

                            return (...args: unknown[]) =>
                                calls.push([property, ...args]);
                        },
                    },
                ) as any;
            },
        );

        const gpu = {
            createImage: vi.fn((width: number, height: number) => ({
                texture: { destroy: vi.fn() },
                bindGroup: {},
                width,
                height,
            })),
            uploadCanvas: vi.fn(() => true),
        };

        return {
            atlas: new Atlas(gpu as unknown as WebGPUBackend, 64, maxPages),
            gpu,
        };
    }

    test("a rectangle goes on a page with room for it (a new one if needed, up to the most pages)", function () {
        const { atlas, gpu } = makeAtlas();

        const first = place(atlas, 32, 16);
        const second = place(atlas, 32, 16);

        expect([first.x, first.y, second.x, second.y]).toEqual([0, 0, 32, 0]);
        expect(second.page).toBe(first.page);
        expect(gpu.createImage).toHaveBeenCalledTimes(1);

        // too big for a page (more than half its width, or a quarter of its height)
        expect(atlas.allocate(33, 1)).toBe(null);
        expect(atlas.allocate(1, 17)).toBe(null);

        // 4 shelves of 16 fill a page
        for (let a = 0; a < 7; a++) {
            atlas.allocate(32, 16);
        }

        const other = place(atlas, 32, 16);

        expect(other.page).not.toBe(first.page);
        expect(gpu.createImage).toHaveBeenCalledTimes(2);

        for (let a = 0; a < 7; a++) {
            atlas.allocate(32, 16);
        }

        expect(atlas.allocate(32, 16)).toBe(null);

        // freed, it's used again
        atlas.free(second);
        expect(atlas.allocate(32, 16)).toEqual(second);
    });

    test("a rectangle is cleared and cut off before it's drawn, and the changed part of each page is copied once", function () {
        const { atlas, gpu } = makeAtlas();
        const first = place(atlas, 10, 8);
        const second = place(atlas, 20, 16); // on a shelf below (8 high, then 16)
        const ctx = atlas.paint(first) as unknown as {
            canvas: HTMLCanvasElement;
            calls: unknown[][];
        };

        expect(ctx.canvas.width).toBe(64);
        expect(ctx.calls).toEqual([
            ["save"],
            ["clearRect", 0, 0, 10, 8],
            ["beginPath"],
            ["rect", 0, 0, 10, 8],
            ["clip"],
            ["beginPath"],
        ]);

        atlas.paint(second);
        atlas.upload();
        expect(gpu.uploadCanvas).toHaveBeenCalledTimes(1);
        expect(gpu.uploadCanvas).toHaveBeenCalledWith(
            ctx.canvas,
            first.page.image,
            20,
            24,
            0,
            0,
        );

        // nothing changed since
        atlas.upload();
        expect(gpu.uploadCanvas).toHaveBeenCalledTimes(1);

        atlas.paint(second);
        atlas.upload();
        expect(gpu.uploadCanvas).toHaveBeenLastCalledWith(
            ctx.canvas,
            first.page.image,
            20,
            16,
            0,
            8,
        );

        atlas.destroy();
        expect(first.page.image.texture.destroy).toHaveBeenCalledTimes(1);
    });
});
