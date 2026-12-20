import { expect, test } from "vitest";
import { Container } from "../container";
import { Rectangle } from "../rectangle";
import { type MaskedElement, overlapsPixels } from "./pixel_mask";

function shape(rows: number[][]): MaskedElement {
    const element = new Rectangle({
        width: rows[0].length,
        height: rows.length,
        color: "red",
    });
    element.left = 0;
    element.top = 0;
    return { element, mask: new Uint8Array(rows.flat()) };
}

test("adjacent pixels and empty corners miss, one shared pixel hits", () => {
    const a = shape([
        [0, 1, 0],
        [1, 0, 0],
    ]);
    const b = shape([
        [1, 0],
        [0, 1],
    ]);
    expect(a.element.overlaps(b.element)).toBe(true);
    expect(overlapsPixels(a, b)).toBe(false);
    b.element.left = 1;
    expect(overlapsPixels(a, b)).toBe(true);
    expect(overlapsPixels(b, a)).toBe(true);
    b.element.left = 2;
    expect(overlapsPixels(a, b)).toBe(false);
    b.element.top = -1;
    b.element.left = 0;
    expect(overlapsPixels(a, b)).toBe(true);
    a.element.destroy();
    expect(overlapsPixels(a, b)).toBe(false);
    expect(overlapsPixels(b, a)).toBe(false);
});

test("round each top left independently, including negative coordinates", () => {
    const a = shape([[1]]);
    const b = shape([[1]]);
    a.element.setPosition(0.99, 0.99);
    b.element.setPosition(1.01, 0.99);
    expect(overlapsPixels(a, b)).toBe(false);
    b.element.setPosition(0.01, 0.01);
    expect(overlapsPixels(a, b)).toBe(true);
    b.element.top = -0.51;
    expect(overlapsPixels(a, b)).toBe(false);
});

test("flips inside a custom pose, on the element and on ancestors compose", () => {
    const a = shape([[1, 0, 0]]);
    const b = shape([[1]]);
    const parent = new Container({ x: 1.3, y: 2.3, children: [a.element] });
    const outer = new Container({ x: 10.3, y: 3.3, children: [parent] });
    b.element.left = 12;
    b.element.top = 6;
    expect(overlapsPixels(a, b)).toBe(true);
    a.mirrorX = true;
    expect(overlapsPixels(a, b)).toBe(false);
    a.element.scaleX = -1;
    expect(overlapsPixels(a, b)).toBe(true);
    parent.scaleX = -1;
    // The child's [0, 3) is mirrored into [-3, 0) relative to its parent.
    b.element.left = 11;
    expect(overlapsPixels(b, a)).toBe(true);
    b.element.left = 9;
    expect(overlapsPixels(b, a)).toBe(false);
    outer.rotation = 0.1;
    expect(() => overlapsPixels(a, b)).toThrow(/horizontal mirroring/);
});

test("rejects resizing, vertical flips and malformed masks", () => {
    const a = shape([[1]]);
    const b = shape([[1]]);
    a.element.scaleX = 2;
    expect(() => overlapsPixels(a, b)).toThrow(RangeError);
    a.element.scaleX = 1;
    a.element.scaleY = -1;
    expect(() => overlapsPixels(a, b)).toThrow(RangeError);
    a.element.scaleY = 1;
    a.element.width = 1.5;
    expect(() => overlapsPixels(a, b)).toThrow(RangeError);
    a.element.width = 2;
    expect(() => overlapsPixels(a, b)).toThrow(/one byte/);
});
