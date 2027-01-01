import type { Drawing2D } from "./drawing_2d.js";
import type { GPUDrawing } from "./gpu_drawing.js";
import type {
    BlendMode,
    FrameRenderer,
    FrameStats,
    RendererImage,
    TextStyle,
} from "./renderer.js";
import { parseColor } from "./webgpu/color.js";
import { movesPicture, shiftAt } from "./shockwave_ring.js";
import { resolveTextAlign } from "./text_align.js";

// the color stops of a light's gradient, closer together towards its edge (where it changes the most when it stays
// bright until close to it)
const LIGHT_STOPS: number[] = [];
const LIGHT_STOP_COUNT = 24;

for (let a = 0; a <= LIGHT_STOP_COUNT; a++) {
    const fromEdge = 1 - a / LIGHT_STOP_COUNT;

    LIGHT_STOPS.push(1 - fromEdge * fromEdge);
}

// a shockwave is drawn as thin rings, each one about this many pixels wide
const RING_PIXELS = 3;
const MAX_RINGS = 64;

/** A shockwave, and the coordinate system it's drawn in. */
interface Wave {
    transform: DOMMatrix;
    x: number;
    y: number;
    radius: number;
    thickness: number;
    strength: number;
}

/**
 * A CSS color from red, green and blue values from `0` to `1` (more is `1`).
 */
function rgb(red: number, green: number, blue: number) {
    const channel = (value: number) => Math.round(Math.min(value, 1) * 255);

    return `rgb(${channel(red)}, ${channel(green)}, ${channel(blue)})`;
}

/** The 2D context of a new canvas, which isn't in the page. */
function newContext(use: string) {
    const ctx = document.createElement("canvas").getContext("2d");

    if (ctx === null) {
        throw new Error(`Unable to create the 2D context of the ${use}.`);
    }

    return ctx;
}

/** Width of the outline to draw, or zero for fill only. */
export function textStrokeWidth(
    style: Pick<TextStyle, "fill" | "strokeColor" | "strokeWidth">,
) {
    const width = style.strokeWidth ?? 1;
    if (
        (style.fill && style.strokeColor === undefined) ||
        !Number.isFinite(width) ||
        width <= 0
    ) {
        return 0;
    }
    return width;
}

/**
 * Draw lines of text with a 2d context, the first one at the given position, and each one below the other.
 */
export function drawTextLines(
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    x: number,
    y: number,
    lines: readonly string[],
    style: TextStyle,
) {
    ctx.font = style.font;
    ctx.textAlign = resolveTextAlign(style.textAlign);
    ctx.textBaseline = style.textBaseline;

    const stroke = textStrokeWidth(style);
    if (style.fill) {
        ctx.fillStyle = style.color;
    }
    if (stroke) {
        ctx.strokeStyle = style.strokeColor ?? style.color;
        ctx.lineWidth = stroke;
        if (
            style.strokeColor !== undefined ||
            style.strokeWidth !== undefined
        ) {
            // Keep the default join for 5.0 outline-only text. Round new strokes to bound their raster padding.
            ctx.lineJoin = "round";
        }
    }

    for (let a = 0; a < lines.length; a++) {
        const lineY = y + a * style.lineHeight;

        if (stroke) {
            ctx.strokeText(lines[a], x, lineY);
        }
        if (style.fill) {
            ctx.fillText(lines[a], x, lineY);
        }
    }
}

/**
 * Draws with the canvas' 2d context.
 *
 * A lit canvas (with an ambient light) has a light map, another canvas of its size: each frame starts it with the
 * ambient light, adds the lights to it (each one a radial gradient), and multiplies what was drawn by it at the end.
 *
 * Then each shockwave bends the picture: it's drawn again from a copy, in thin rings that are scaled around the
 * shockwave's center by how far they move.
 */
export class Canvas2DRenderer implements FrameRenderer {
    readonly type = "2d";
    lightCount = 0;
    stats: Readonly<FrameStats> | null = null;
    frameStats: FrameStats | null = null;
    protected _canvas: HTMLCanvasElement;
    protected _ctx: CanvasRenderingContext2D;
    protected _light_map: CanvasRenderingContext2D | null = null; // made when the canvas is lit
    protected _lit = false; // the current frame is lit (the canvas had an ambient light when it started)
    protected _frame_lights = 0; // the lights drawn in the current frame
    protected _waves: Wave[] = []; // the shockwaves of the current frame
    protected _picture: CanvasRenderingContext2D | null = null; // the copy to bend, made with the first shockwave

    constructor(canvas: HTMLCanvasElement) {
        const ctx = canvas.getContext("2d");

        if (ctx === null) {
            throw new Error("Unable to create 2D canvas context.");
        }

        this._canvas = canvas;
        this._ctx = ctx;
    }

    beginFrame(ambientLight: string | null = null) {
        const width = this._canvas.width;
        const height = this._canvas.height;

        this._frame_lights = 0;
        this._waves.length = 0;
        this._ctx.clearRect(0, 0, width, height);
        this._lit = ambientLight !== null;

        if (ambientLight === null) {
            return;
        }

        const lights = this._lightMap();

        // the ambient light (its alpha mixes it with darkness), then the lights add up
        lights.setTransform(1, 0, 0, 1, 0, 0);
        lights.globalCompositeOperation = "source-over";
        lights.fillStyle = "black";
        lights.fillRect(0, 0, width, height);
        lights.fillStyle = ambientLight;
        lights.fillRect(0, 0, width, height);
        lights.globalCompositeOperation = "lighter";
    }

    endFrame() {
        this.lightCount = this._frame_lights;
        this._light();

        for (const wave of this._waves) {
            this._distort(wave);
        }
    }

    /**
     * Multiply what was drawn by the light map, on a lit canvas.
     */
    protected _light() {
        const lights = this._light_map;

        if (!this._lit || lights === null) {
            return;
        }

        this._lit = false;
        // Two ambient fills, one fill per light and two passes to composite the scene.
        if (this.frameStats) this.frameStats.drawCalls += this.lightCount + 4;

        const ctx = this._ctx;
        const width = this._canvas.width;
        const height = this._canvas.height;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;

        // what isn't drawn is dark too
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = "black";
        ctx.fillRect(0, 0, width, height);

        ctx.globalCompositeOperation = "multiply";
        ctx.drawImage(lights.canvas, 0, 0);
        ctx.restore();
    }

    drawLight(
        x: number,
        y: number,
        radius: number,
        color: string,
        intensity: number,
        falloff: number,
    ) {
        const lights = this._light_map;

        if (!this._lit || lights === null || !(radius > 0)) {
            return;
        }

        const [red, green, blue, alpha] = parseColor(color);
        const strength = alpha * intensity * this._ctx.globalAlpha;

        if (!(strength > 0)) {
            return;
        }

        const exponent = Math.max(falloff, 0);
        const gradient = lights.createRadialGradient(x, y, 0, x, y, radius);

        for (const stop of LIGHT_STOPS) {
            const light =
                stop < 1 ? Math.pow(1 - stop, exponent) * strength : 0;

            gradient.addColorStop(
                stop,
                rgb(red * light, green * light, blue * light),
            );
        }

        lights.setTransform(this._ctx.getTransform());
        lights.beginPath();
        lights.arc(x, y, radius, 0, 2 * Math.PI);
        lights.fillStyle = gradient;
        lights.fill();
        this._frame_lights++;
    }

    drawShockwave(
        x: number,
        y: number,
        radius: number,
        thickness: number,
        strength: number,
    ) {
        strength *= this._ctx.globalAlpha;

        if (movesPicture(radius, thickness, strength)) {
            const transform = this._ctx.getTransform();

            this._waves.push({ transform, x, y, radius, thickness, strength });
        }
    }

    /**
     * Bend the picture with a shockwave.
     */
    protected _distort({ transform, x, y, radius, thickness, strength }: Wave) {
        const { a, b, c, d, e, f } = transform;
        const scale = Math.max(Math.hypot(a, b), Math.hypot(c, d));
        const half = thickness / 2;
        const inner = Math.max(radius - half, 0);
        const reach = radius + half - inner;
        const rings = Math.min(
            Math.ceil((reach * scale) / RING_PIXELS),
            MAX_RINGS,
        );

        if (!(rings > 0)) {
            return;
        }

        const ctx = this._ctx;
        const { picture, margin } = this._copyPicture(
            Math.abs(strength) * Math.hypot(a, b, c, d),
        );
        const centerX = a * x + c * y + e;
        const centerY = b * x + d * y + f;

        // From the outside in. Each ring reaches a pixel under the next one, so that their smooth edges have no gaps.
        for (let index = rings - 1; index >= 0; index--) {
            const start = inner + (index / rings) * reach;
            const end = inner + ((index + 1) / rings) * reach;
            const middle = (start + end) / 2;
            const zoom =
                middle / (middle - shiftAt(middle, radius, half, strength));
            const hole = Math.max(start - 1 / scale, 0);

            ctx.save();
            ctx.setTransform(a, b, c, d, e, f);
            ctx.beginPath();
            ctx.arc(x, y, end, 0, 2 * Math.PI);
            ctx.moveTo(x + hole, y);
            ctx.arc(x, y, hole, 0, 2 * Math.PI);
            ctx.clip("evenodd");
            ctx.globalAlpha = 1;

            // Replace what's there. It takes two steps, as "copy" leaves the ring's smooth edges see-through on a
            // canvas that isn't drawn by the graphics card.
            ctx.globalCompositeOperation = "destination-out";
            ctx.fillStyle = "black";
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillRect(0, 0, this._canvas.width, this._canvas.height);
            ctx.globalCompositeOperation = "lighter";
            ctx.setTransform(
                zoom,
                0,
                0,
                zoom,
                centerX * (1 - zoom),
                centerY * (1 - zoom),
            );
            ctx.drawImage(picture, -margin, -margin);
            ctx.restore();
        }

        if (this.frameStats) this.frameStats.drawCalls += 2 * rings;
    }

    /**
     * Copy the canvas, with its edges stretched around it, for what comes from outside of it.
     *
     * @param reach How far from the canvas it's going to be read, in pixels.
     */
    protected _copyPicture(reach: number) {
        const { width, height } = this._canvas;
        const margin = Math.min(Math.ceil(reach) + 1, Math.max(width, height));
        const copy = (this._picture ??= newContext("shockwaves"));
        const picture = copy.canvas;

        // it only grows: a shockwave needs less as it weakens
        if (picture.width < width + 2 * margin)
            picture.width = width + 2 * margin;
        if (picture.height < height + 2 * margin)
            picture.height = height + 2 * margin;
        copy.clearRect(0, 0, picture.width, picture.height);

        // where each part is on the canvas and on the copy, and its size on them
        const columns = [
            [0, 1, 0, margin],
            [0, width, margin, width],
            [width - 1, 1, margin + width, margin],
        ];
        const rows = [
            [0, 1, 0, margin],
            [0, height, margin, height],
            [height - 1, 1, margin + height, margin],
        ];

        for (const [fromX, fromWidth, toX, toWidth] of columns) {
            for (const [fromY, fromHeight, toY, toHeight] of rows) {
                copy.drawImage(
                    this._canvas,
                    fromX,
                    fromY,
                    fromWidth,
                    fromHeight,
                    toX,
                    toY,
                    toWidth,
                    toHeight,
                );
            }
        }

        if (this.frameStats) this.frameStats.drawCalls += 9;
        return { picture, margin };
    }

    /**
     * The light map, of the canvas' size (made the first time).
     */
    protected _lightMap() {
        const lights = (this._light_map ??= newContext("lights"));
        const canvas = lights.canvas;

        if (
            canvas.width !== this._canvas.width ||
            canvas.height !== this._canvas.height
        ) {
            canvas.width = this._canvas.width;
            canvas.height = this._canvas.height;
        }

        return lights;
    }

    setBlend(mode: BlendMode) {
        this._ctx.globalCompositeOperation =
            mode === "add" ? "lighter" : "source-over";
    }

    save() {
        this._ctx.save();
    }

    restore() {
        this._ctx.restore();
    }

    translate(x: number, y: number) {
        this._ctx.translate(x, y);
    }

    scale(x: number, y: number) {
        this._ctx.scale(x, y);
    }

    rotate(angle: number) {
        this._ctx.rotate(angle);
    }

    multiplyOpacity(opacity: number) {
        this._ctx.globalAlpha *= opacity;
    }

    fillRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: string,
    ) {
        this._ctx.fillStyle = color;
        this._ctx.fillRect(x, y, width, height);
        if (this.frameStats) this.frameStats.drawCalls++;
    }

    strokeRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: string,
        lineWidth = 1,
    ) {
        const ctx = this._ctx;

        ctx.save();
        try {
            ctx.lineWidth = lineWidth;
            ctx.strokeStyle = color;
            ctx.strokeRect(x, y, width, height);
            if (this.frameStats) this.frameStats.drawCalls++;
        } finally {
            ctx.restore();
        }
    }

    fillCircle(x: number, y: number, radius: number, color: string) {
        const ctx = this._ctx;

        ctx.beginPath();
        ctx.arc(x, y, radius, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
        if (this.frameStats) this.frameStats.drawCalls++;
    }

    strokeCircle(
        x: number,
        y: number,
        radius: number,
        color: string,
        lineWidth = 1,
    ) {
        if (
            !(radius > 0 && lineWidth > 0) ||
            !Number.isFinite(radius + lineWidth)
        ) {
            return;
        }

        // The line covers the middle as well, but most browsers leave a hole there.
        if (lineWidth > 2 * radius) {
            this.fillCircle(x, y, radius + lineWidth / 2, color);
            return;
        }

        const ctx = this._ctx;
        ctx.save();
        try {
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, 2 * Math.PI);
            ctx.lineWidth = lineWidth;
            ctx.strokeStyle = color;
            ctx.stroke();
            if (this.frameStats) this.frameStats.drawCalls++;
        } finally {
            ctx.restore();
        }
    }

    drawImage(
        image: RendererImage,
        sourceX: number,
        sourceY: number,
        sourceWidth: number,
        sourceHeight: number,
        x: number,
        y: number,
        width: number,
        height: number,
    ) {
        if (this.frameStats) this.frameStats.drawCalls++;
        this._ctx.drawImage(
            image,
            sourceX,
            sourceY,
            sourceWidth,
            sourceHeight,
            x,
            y,
            width,
            height,
        );
    }

    drawText(x: number, y: number, lines: readonly string[], style: TextStyle) {
        const ctx = this._ctx;
        ctx.save();
        try {
            drawTextLines(ctx, x, y, lines, style);
            if (this.frameStats) {
                this.frameStats.drawCalls +=
                    lines.length *
                    (Number(style.fill) + Number(textStrokeWidth(style) > 0));
            }
        } finally {
            ctx.restore();
        }
    }

    draw2D(
        x: number,
        y: number,
        width: number,
        height: number,
        draw: ((ctx: CanvasRenderingContext2D) => void) | Drawing2D,
    ) {
        const ctx = this._ctx;

        ctx.save();

        // cut off what's outside the box, like the renderers that draw it on a separate canvas
        ctx.beginPath();
        ctx.rect(x, y, width, height);
        ctx.clip();
        ctx.beginPath();

        try {
            if (this.frameStats) this.frameStats.drawCalls++;
            if (typeof draw === "function") {
                draw(ctx);
            } else {
                draw.draw(ctx);
            }
        } finally {
            ctx.restore();
        }
    }

    /**
     * The 2d context can't draw what's rendered on the GPU: the drawing's `fallback()` draws it instead.
     */
    drawGPU(
        x: number,
        y: number,
        width: number,
        height: number,
        drawing: GPUDrawing,
    ) {
        this._ctx.save();

        try {
            drawing.fallback(this, x, y, width, height);
        } finally {
            this._ctx.restore();
        }
    }
}
