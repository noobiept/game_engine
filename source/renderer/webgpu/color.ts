/**
 * A color's red, green, blue and alpha, from `0` to `1` (not premultiplied).
 */
export type Color = readonly [number, number, number, number];

export const WHITE: Color = [1, 1, 1, 1];

const BLACK: Color = [0, 0, 0, 1];
const MAX_CACHED = 1000; // forget the colors past this many (a game that makes a new one each frame)
const CACHE = new Map<string, Color>();
let CONTEXT: CanvasRenderingContext2D | null = null;

/**
 * Get the red, green, blue and alpha of a CSS color (`"red"`, `"#fff"`, `"rgba(0, 0, 0, 0.5)"`, `"oklch(...)"`). An
 * invalid one is black, as the 2d context draws it (it keeps its last color, which is black after a `restore()`).
 */
export function parseColor(css: string): Color {
    let color = CACHE.get(css);

    if (color === undefined) {
        if (CACHE.size >= MAX_CACHED) {
            CACHE.clear();
        }

        color = readColor(css);
        CACHE.set(css, color);
    }

    return color;
}

/**
 * Read a color with a 2d context: it gives it back as `#rrggbb` or `rgba(r, g, b, a)` (in sRGB). A color in another
 * color space comes back in it, so it's drawn and its pixel is read instead.
 */
function readColor(css: string): Color {
    if (CONTEXT === null) {
        const canvas = document.createElement("canvas");

        canvas.width = 1;
        canvas.height = 1;
        CONTEXT = canvas.getContext("2d", { willReadFrequently: true });

        if (CONTEXT === null) {
            return BLACK;
        }
    }

    const ctx = CONTEXT;

    ctx.fillStyle = "#000000";
    ctx.fillStyle = css;

    const serialized = ctx.fillStyle;

    if (typeof serialized === "string") {
        const color = parseSerializedColor(serialized);

        if (color !== null) {
            return color;
        }
    }

    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);

    const data = ctx.getImageData(0, 0, 1, 1).data;

    return [data[0] / 255, data[1] / 255, data[2] / 255, data[3] / 255];
}

/**
 * Parse a color the way the 2d context gives it back: `#rrggbb`, or `rgba(r, g, b, a)` (or `rgb(r, g, b)`).
 *
 * @return `null` for another format.
 */
export function parseSerializedColor(value: string): Color | null {
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);

    if (hex !== null) {
        return [
            parseInt(hex[1], 16) / 255,
            parseInt(hex[2], 16) / 255,
            parseInt(hex[3], 16) / 255,
            1,
        ];
    }

    const rgb =
        /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(
            value,
        );

    if (rgb !== null) {
        return [
            Number(rgb[1]) / 255,
            Number(rgb[2]) / 255,
            Number(rgb[3]) / 255,
            rgb[4] === undefined ? 1 : Number(rgb[4]),
        ];
    }

    return null;
}

/**
 * Pack a color, with an opacity, in the 4 bytes of a vertex (red, green, blue and alpha, premultiplied by the alpha).
 */
export function packColor(color: Color, opacity: number) {
    const alpha = color[3] * opacity * 255;

    return (
        (Math.round(color[0] * alpha) |
            (Math.round(color[1] * alpha) << 8) |
            (Math.round(color[2] * alpha) << 16) |
            (Math.round(alpha) << 24)) >>>
        0
    );
}
