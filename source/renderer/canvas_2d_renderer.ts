import type { Drawing2D } from "./drawing_2d";
import type { Renderer, RendererImage, TextStyle } from "./renderer";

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
    ctx.textAlign = style.textAlign;
    ctx.textBaseline = style.textBaseline;

    if (style.fill) {
        ctx.fillStyle = style.color;
    } else {
        ctx.strokeStyle = style.color;
    }

    for (let a = 0; a < lines.length; a++) {
        const lineY = y + a * style.lineHeight;

        if (style.fill) {
            ctx.fillText(lines[a], x, lineY);
        } else {
            ctx.strokeText(lines[a], x, lineY);
        }
    }
}

/**
 * Draws with the canvas' 2d context.
 */
export class Canvas2DRenderer implements Renderer {
    readonly type = "2d";
    protected _canvas: HTMLCanvasElement;
    protected _ctx: CanvasRenderingContext2D;

    constructor(canvas: HTMLCanvasElement) {
        const ctx = canvas.getContext("2d");

        if (ctx === null) {
            throw new Error("Unable to create 2D canvas context.");
        }

        this._canvas = canvas;
        this._ctx = ctx;
    }

    beginFrame() {
        this._ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
    }

    endFrame() {}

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
    }

    strokeRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: string,
        lineWidth = 1,
    ) {
        this._ctx.lineWidth = lineWidth;
        this._ctx.strokeStyle = color;
        this._ctx.strokeRect(x, y, width, height);
    }

    fillCircle(x: number, y: number, radius: number, color: string) {
        const ctx = this._ctx;

        ctx.beginPath();
        ctx.arc(x, y, radius, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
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
        drawTextLines(this._ctx, x, y, lines, style);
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
            if (typeof draw === "function") {
                draw(ctx);
            } else {
                draw.draw(ctx);
            }
        } finally {
            ctx.restore();
        }
    }
}
