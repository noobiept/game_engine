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
import { resolveTextAlign } from "./text_align.js";

// the color stops of a light's gradient, closer together towards its edge (where it changes the most when it stays
// bright until close to it)
const LIGHT_STOPS: number[] = [];
const LIGHT_STOP_COUNT = 24;

for (let a = 0; a <= LIGHT_STOP_COUNT; a++) {
    const fromEdge = 1 - a / LIGHT_STOP_COUNT;

    LIGHT_STOPS.push(1 - fromEdge * fromEdge);
}

/**
 * A CSS color from red, green and blue values from `0` to `1` (more is `1`).
 */
function rgb(red: number, green: number, blue: number) {
    const channel = (value: number) => Math.round(Math.min(value, 1) * 255);

    return `rgb(${channel(red)}, ${channel(green)}, ${channel(blue)})`;
}

/** Width of the outline to draw, or zero for fill only. */
export function textStrokeWidth(style: TextStyle) {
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
        const lights = this._light_map;

        this.lightCount = this._frame_lights;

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

    /**
     * The light map, of the canvas' size (made the first time).
     */
    protected _lightMap() {
        let lights = this._light_map;

        if (lights === null) {
            const ctx = document.createElement("canvas").getContext("2d");

            if (ctx === null) {
                throw new Error(
                    "Unable to create the 2D context of the lights.",
                );
            }

            lights = ctx;
            this._light_map = lights;
        }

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
