import { Bitmap } from "../bitmap.js";
import type { Element } from "../element.js";
import { ScrollingBitmap } from "../scrolling_bitmap.js";

/** A custom mask centered on an element, with one byte per local pixel. */
export interface MaskedElement {
    element: Element;
    /** Rows from top to bottom, left to right. A nonzero byte is solid. */
    mask: Uint8Array | Uint8ClampedArray;
    /** Extra horizontal flip for a pose mirrored inside drawElement(). */
    mirrorX?: boolean;
}

const cache = new WeakMap<
    HTMLImageElement,
    { source: string; frames: Map<string, Uint8Array> }
>();

// Read only the selected frame, and only when the two boxes actually intersect.
function frameMask(bitmap: Bitmap) {
    const { image, width, height } = bitmap;
    const { x, y } = bitmap._sourceOrigin();
    if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 0 ||
        y < 0 ||
        x + width > image.naturalWidth ||
        y + height > image.naturalHeight
    ) {
        throw new RangeError(
            "A pixel mask needs a loaded image and a frame inside it.",
        );
    }

    const source = image.currentSrc || image.src;
    let entry = cache.get(image);
    if (!entry || entry.source !== source) {
        entry = { source, frames: new Map() };
        cache.set(image, entry);
    }
    const key = `${x},${y},${width},${height}`;
    const cached = entry.frames.get(key);
    if (cached) return cached;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        throw new Error("Reading a pixel mask requires a 2D canvas context.");
    }
    ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    const mask = new Uint8Array(width * height);
    for (let i = 0; i < mask.length; i++) {
        mask[i] = data[4 * i + 3];
    }
    entry.frames.set(key, mask);
    return mask;
}

function placement(target: Bitmap | MaskedElement) {
    if (target instanceof ScrollingBitmap) {
        throw new TypeError(
            "A scrolling bitmap needs a custom mask for its scrolled image.",
        );
    }
    const automatic = target instanceof Bitmap;
    const element = automatic ? target : target.element;
    const { width, height } = element;
    if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width <= 0 ||
        height <= 0 ||
        (!automatic && target.mask.length !== width * height)
    ) {
        throw new RangeError(
            "Pixel masks need positive integer dimensions and one byte per pixel.",
        );
    }

    // Compose the supported transforms from the inside out. Snap only after
    // all translations and flips, independently for each element.
    let x = 0;
    let y = 0;
    let mirrorX = !automatic && !!target.mirrorX;
    for (let node: Element | null = element; node; node = node._container) {
        if (
            node.rotation !== 0 ||
            Math.abs(node.scaleX) !== 1 ||
            node.scaleY !== 1
        ) {
            throw new RangeError(
                "Pixel masks only support translation and horizontal mirroring.",
            );
        }
        x = node.x + node.scaleX * x;
        y += node.y;
        if (node.scaleX < 0) mirrorX = !mirrorX;
    }
    return {
        left: Math.round(x - width / 2),
        top: Math.round(y - height / 2),
        width,
        height,
        mirrorX,
    };
}

/**
 * Test the current pixels of two bitmaps, sprites or custom masks. A source
 * pixel with alpha above zero is solid. Static image frames are cached on
 * first contact. Supply a custom mask for images the browser can't read.
 *
 * Uses the current logic positions, rounding each top-left corner in canvas
 * coordinates. The elements and their ancestors may translate or flip
 * horizontally. Other transforms throw. Destroyed elements never hit.
 * Ignores opacity, visibility and collision categories. Dispatches no events.
 */
export function overlapsPixels(
    first: Bitmap | MaskedElement,
    second: Bitmap | MaskedElement,
) {
    const a = first instanceof Bitmap ? first : first.element;
    const b = second instanceof Bitmap ? second : second.element;
    if (a.isDestroyed() || b.isDestroyed()) return false;

    const one = placement(first);
    const two = placement(second);
    // Work in the first mask's pixel grid. A column x in it maps to x - dx in the second.
    const dx = two.left - one.left;
    const dy = two.top - one.top;
    const left = Math.max(0, dx);
    const top = Math.max(0, dy);
    const right = Math.min(one.width, dx + two.width);
    const bottom = Math.min(one.height, dy + two.height);
    if (left >= right || top >= bottom) return false;

    const pixelsA = first instanceof Bitmap ? frameMask(first) : first.mask;
    const pixelsB = second instanceof Bitmap ? frameMask(second) : second.mask;
    const stepA = one.mirrorX ? -1 : 1;
    const stepB = two.mirrorX ? -1 : 1;
    const columnA = one.mirrorX ? one.width - 1 - left : left;
    const columnB = two.mirrorX ? two.width - 1 - (left - dx) : left - dx;
    for (let y = top; y < bottom; y++) {
        let indexA = y * one.width + columnA;
        let indexB = (y - dy) * two.width + columnB;
        for (let x = left; x < right; x++) {
            if (pixelsA[indexA] && pixelsB[indexB]) return true;
            indexA += stepA;
            indexB += stepB;
        }
    }
    return false;
}
