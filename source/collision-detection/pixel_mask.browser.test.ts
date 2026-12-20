import { afterEach, expect, test, vi } from "vitest";
import * as Game from "../index";

afterEach(() => {
    vi.restoreAllMocks();
});

async function sheet() {
    const canvas = document.createElement("canvas");
    canvas.width = 6;
    canvas.height = 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Missing canvas context");
    const pixels = ctx.createImageData(6, 2);
    pixels.data[3] = 1; // barely visible, top left of frame 0
    pixels.data[4 * 11 + 3] = 255; // bottom right of frame 1
    ctx.putImageData(pixels, 0, 0);
    const image = new Image();
    image.src = canvas.toDataURL();
    await image.decode();
    return image;
}

test("pixel reads are lazy and shared per image and frame across sprites", async () => {
    const image = await sheet();
    const sprite = new Game.Sprite({ image, frameWidth: 3, frameHeight: 2 });
    const clone = sprite.clone();
    const car = new Game.Bitmap({ image, x: 100 });
    const read = vi.spyOn(CanvasRenderingContext2D.prototype, "getImageData");
    expect(Game.overlapsPixels(sprite, car)).toBe(false);
    expect(read).not.toHaveBeenCalled();

    expect(Game.overlapsPixels(sprite, clone)).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
    sprite.setFrame(1);
    expect(Game.overlapsPixels(sprite, clone)).toBe(false);
    expect(read).toHaveBeenCalledTimes(2);
    sprite.setFrame(0);
    sprite.scaleX = -1;
    expect(Game.overlapsPixels(sprite, clone)).toBe(false);
    clone.left += 2;
    expect(Game.overlapsPixels(sprite, clone)).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);

    car.left = clone.left;
    expect(Game.overlapsPixels(car, clone)).toBe(true);
    expect(read).toHaveBeenCalledTimes(3); // same origin, different width
    sprite.setFrame(2);
    expect(() => Game.overlapsPixels(sprite, clone)).toThrow(/frame/);
});

test("a custom pose can meet an image or replace it when pixel reads are unavailable", async () => {
    const image = await sheet();
    const car = new Game.Bitmap({ image });
    const pose: Game.MaskedElement = {
        element: car.clone(),
        mask: new Uint8Array(12),
    };
    pose.mask[5] = 1;
    expect(Game.overlapsPixels(car, pose)).toBe(false);
    pose.mirrorX = true;
    expect(Game.overlapsPixels(car, pose)).toBe(true);
    const scrolling = new Game.ScrollingBitmap({
        image,
        direction: Game.ScrollingBitmapArgs.Direction.left,
        step: 1,
    });
    expect(() => Game.overlapsPixels(scrolling, pose)).toThrow(/custom mask/);
    const read = vi.spyOn(CanvasRenderingContext2D.prototype, "getImageData");
    expect(Game.overlapsPixels({ ...pose, element: scrolling }, pose)).toBe(
        true,
    );
    expect(read).not.toHaveBeenCalled();
});
