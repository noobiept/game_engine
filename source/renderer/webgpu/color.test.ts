// @vitest-environment jsdom
import { beforeAll, describe, expect, test, vi } from "vitest";
import { packColor, parseColor, parseSerializedColor, WHITE } from "./color";

/**
 * A 2d context that gives a color back as it's set, except `oklch()`, which it gives back as it was set too, but
 * draws as a half transparent green pixel.
 */
function fakeColorContext() {
    let fillStyle = "#000000";

    return {
        get fillStyle() {
            return fillStyle;
        },
        set fillStyle(value: string) {
            // an invalid color is ignored, like the 2d context does
            if (value !== "not a color") {
                fillStyle = value;
            }
        },
        clearRect() {},
        fillRect() {},
        getImageData: () => ({ data: [0, 255, 0, 128] }),
    };
}

beforeAll(function () {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
        fakeColorContext() as any,
    );
});

describe("colors", function () {
    test("the colors the 2d context gives back are parsed (#rrggbb, rgb() and rgba())", function () {
        expect(parseSerializedColor("#ff8000")).toEqual([1, 128 / 255, 0, 1]);
        expect(parseSerializedColor("#FFFFFF")).toEqual([1, 1, 1, 1]);
        expect(parseSerializedColor("rgba(255, 0, 51, 0.5)")).toEqual([
            1, 0, 0.2, 0.5,
        ]);
        expect(parseSerializedColor("rgb(0, 255, 0)")).toEqual([0, 1, 0, 1]);
        expect(parseSerializedColor("oklch(0.7 0.2 150)")).toBe(null);
        expect(parseSerializedColor("#fff")).toBe(null);
    });

    test("a CSS color is read with a 2d context, and another color space from its pixel (each one once)", function () {
        const color = parseColor("rgba(0, 0, 255, 0.25)");

        expect(color).toEqual([0, 0, 1, 0.25]);
        expect(parseColor("rgba(0, 0, 255, 0.25)")).toBe(color); // cached
        expect(parseColor("oklch(0.7 0.2 150)")).toEqual([0, 1, 0, 128 / 255]);
    });

    test("an invalid color is black, as the 2d context draws it", function () {
        expect(parseColor("not a color")).toEqual([0, 0, 0, 1]);
    });

    test("a color is packed in 4 bytes (red first), premultiplied by its alpha and the opacity", function () {
        const bytes = (value: number) => [
            value & 0xff,
            (value >>> 8) & 0xff,
            (value >>> 16) & 0xff,
            value >>> 24,
        ];

        expect(bytes(packColor(WHITE, 1))).toEqual([255, 255, 255, 255]);
        expect(bytes(packColor([1, 0.5, 0, 1], 0.5))).toEqual([
            128, 64, 0, 128,
        ]);
        expect(bytes(packColor([0, 0, 1, 0.5], 0.5))).toEqual([0, 0, 64, 64]);
        expect(packColor(WHITE, 0)).toBe(0);
    });
});
