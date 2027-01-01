import { Canvas2DRenderer } from "./canvas_2d_renderer.js";
import type { Drawing2D } from "./drawing_2d.js";
import type { GPUDrawing } from "./gpu_drawing.js";
import { WebGPUBackend } from "./webgpu/webgpu_backend.js";
import { WebGPURenderer } from "./webgpu/webgpu_renderer.js";

/**
 * What draws the game: `"2d"` is the canvas' 2d context, and `"webgpu"` the GPU, with WebGPU.
 */
export type RendererType = "2d" | "webgpu";

/**
 * The renderer to ask `Game.init()` for: `"auto"` is WebGPU when the browser has it, and the 2d context otherwise.
 */
export type RendererOption = RendererType | "auto";

/** Work done by the engine for one canvas in one frame. */
export interface FrameStats {
    /** Canvas paint operations (each draw2D counts once), or WebGPU draw commands after batching, including lighting. */
    drawCalls: number;
    /** Successful image, atlas page and standalone canvas uploads to WebGPU. */
    textureUploads: number;
    /** Reused Drawing2D rasters on WebGPU. */
    drawingCacheHits: number;
    /** Drawing2D rasters requested from the cache but not found. */
    drawingCacheMisses: number;
    /** Reused text rasters on WebGPU. */
    textCacheHits: number;
    /** Text rasters requested from the cache but not found. */
    textCacheMisses: number;
}

/** Read-only information about the canvas' renderer, available between frames. */
export interface RendererInfo {
    /** Which renderer draws this canvas. */
    readonly type: RendererType;

    /** The number of lights that contributed to the last frame, zero without an ambient light. */
    readonly lightCount: number;

    /** Last completed frame's counters, or null when collection was off. See Canvas.collectStats. */
    readonly stats: Readonly<FrameStats> | null;
}

/**
 * How a drawing combines with what's behind it: `"normal"` covers it, and `"add"` adds its colors, like light.
 */
export type BlendMode = "normal" | "add";

/**
 * An image a renderer can draw (all or part of it).
 */
export type RendererImage =
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | OffscreenCanvas;

/**
 * How `Renderer.drawText()` draws its lines.
 */
export interface TextStyle {
    font: string; // a CSS font, like `"20px monospace"`
    color: string; // a CSS color
    fill: boolean; // fill the text, or only draw its outline
    /** Outline each line before filling it. With `fill: false`, defaults to `color`. */
    strokeColor?: string;
    /** Width in local pixels (1 by default). Non-positive widths disable the outline. */
    strokeWidth?: number;
    textAlign: CanvasTextAlign;
    textBaseline: CanvasTextBaseline;
    lineHeight: number; // the distance between the lines, in pixels
}

/**
 * The canvas supplies this to `drawElement()` and to the optional callback of `Canvas.draw()`.
 * Draw synchronously inside those calls. For information between frames, use `Canvas.getRenderer()`.
 *
 * It works like the canvas' 2d context: the positions are in the current coordinate system, which `translate()`,
 * `scale()` and `rotate()` change, and `save()`/`restore()` keep and bring back the coordinate system and the
 * opacity. The colors are CSS colors (`"red"`, `"#fff"`, `"rgba(0, 0, 0, 0.5)"`).
 *
 * A custom element draws itself in its own coordinate system, centered on its position:
 *
 *     class Coin extends Game.Circle {
 *         override drawElement(renderer: Game.Renderer) {
 *             renderer.save();
 *             this._applyTransform(renderer); // the element's opacity, position, scale and rotation
 *
 *             renderer.fillCircle(0, 0, this.radius, "gold");
 *             renderer.fillRect(-2, -6, 4, 12, "darkgoldenrod");
 *
 *             renderer.restore();
 *         }
 *     }
 *
 * For what the renderer doesn't draw (paths, gradients), see `draw2D()`. For what the game renders on the GPU itself,
 * see `drawGPU()`.
 *
 * Examples -- `custom_element`
 */
export interface Renderer extends RendererInfo {
    /**
     * Keep the current coordinate system and opacity, to bring them back with `restore()`.
     */
    save(): void;

    /**
     * Bring back the coordinate system and opacity of the last `save()`.
     */
    restore(): void;

    /**
     * Move the coordinate system.
     */
    translate(x: number, y: number): void;

    /**
     * Scale the coordinate system (a negative scale flips it).
     */
    scale(x: number, y: number): void;

    /**
     * Rotate the coordinate system, clockwise.
     *
     * @param angle In radians.
     */
    rotate(angle: number): void;

    /**
     * Multiply the opacity of what's drawn next by this value (between `0` and `1`).
     */
    multiplyOpacity(opacity: number): void;

    /**
     * Set how what's drawn next combines with what's behind it, until the `restore()` of the last `save()`. With
     * `"add"`, its colors add up to brighter ones, for glows, flashes and trails (black adds nothing). Both renderers
     * draw the same over an opaque background. Doesn't change the lights, which always add up.
     * Custom renderers can omit this and keep normal blending.
     */
    setBlend?(mode: BlendMode): void;

    /**
     * Fill a rectangle, from its top-left corner.
     */
    fillRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: string,
    ): void;

    /**
     * Draw the outline of a rectangle, from its top-left corner. The line is centered on the rectangle's edges.
     *
     * @param lineWidth The line's width, in pixels (`1` by default).
     */
    strokeRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: string,
        lineWidth?: number,
    ): void;

    /**
     * Fill a circle, from its center.
     */
    fillCircle(x: number, y: number, radius: number, color: string): void;

    /**
     * Draw a ring centered on the given radius. Its width (one pixel by default) scales with the circle.
     * Non-positive radii and widths draw nothing.
     */
    strokeCircle(
        x: number,
        y: number,
        radius: number,
        color: string,
        lineWidth?: number,
    ): void;

    /**
     * Draw a part of an image (the source rectangle) in the destination rectangle, scaled to fit it.
     * A source rectangle that extends past the image clips the corresponding part of the destination.
     * WebGPU snapshots a source canvas on its first draw each frame and again on resize. Finish painting
     * it before drawing from it. Images larger than the device texture limit are skipped with a warning.
     */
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
    ): void;

    /**
     * Draw lines of text, the first one at the given position, and each one below the other (`style.lineHeight`
     * apart).
     */
    drawText(
        x: number,
        y: number,
        lines: readonly string[],
        style: TextStyle,
    ): void;

    /**
     * Draw with the canvas' 2d context, for what the renderer doesn't draw itself (paths, gradients, shadows). The
     * `draw` function gets the context in the current coordinate system and opacity, and draws in the given box (from
     * its top-left corner). What it draws outside the box is cut off: a renderer that doesn't use the 2d context draws
     * the box on a separate canvas first. The context is restored after it, so `draw` can change its settings.
     *
     * A function is called in each frame. With WebGPU, what it draws is copied to the GPU each time, so for a drawing
     * that doesn't change in each frame, give a `Drawing2D`: WebGPU reuses it at the same scale, box and opacity until `redraw()`.
     */
    draw2D(
        x: number,
        y: number,
        width: number,
        height: number,
        draw: ((ctx: CanvasRenderingContext2D) => void) | Drawing2D,
    ): void;

    /**
     * Draw what the game renders on the GPU itself (with its own pipelines, like a 3D background) in the given box
     * (from its top-left corner), in the current coordinate system and opacity.
     *
     * With WebGPU, the drawing renders on a texture of the size the box covers on the canvas, before the frame is
     * drawn, and the texture is drawn in the box like an image. It's rendered once in each frame it's drawn in (if it's
     * drawn twice, the second one shows the same texture). With the 2d context, its `fallback()` draws it instead.
     */
    drawGPU(
        x: number,
        y: number,
        width: number,
        height: number,
        drawing: GPUDrawing,
    ): void;

    /**
     * Light the canvas with a round light, centered on the given position in the current coordinate system (its scale
     * makes it an ellipse). It only lights a canvas that has an ambient light (see `Canvas.ambientLight`), and does
     * nothing otherwise. The lights of a frame add up, on top of the ambient light, and what's drawn in the frame (before
     * or after them) is multiplied by them.
     *
     * @param color A CSS color, multiplied by the `intensity` and the current opacity.
     * @param intensity How bright it is: `1` is the color at its center, and more stays at the color further out.
     * @param falloff How it fades from its center to its edge (`radius`): its light is `(1 - distance / radius) ^
     *        falloff`, so `1` fades evenly, more fades sooner, and less stays bright until close to the edge (`0` is
     *        a disc).
     */
    drawLight(
        x: number,
        y: number,
        radius: number,
        color: string,
        intensity: number,
        falloff: number,
    ): void;

    /**
     * Bend the finished picture along a ring, centered on the given position in the current coordinate system (its
     * scale makes it an ellipse). It moves everything that's drawn in the frame (before or after it), once it's lit.
     * Where rings cross, their moves add up. Colors at the canvas' edge are stretched into what comes from outside it.
     * Custom renderers can omit this to skip shockwaves.
     *
     * @param radius The ring's radius, where it moves the picture the most.
     * @param thickness How thick the ring is: it moves nothing half of it away from the radius.
     * @param strength How far it moves the picture, away from the center (or towards it, below 0). Multiplied by the
     *        current opacity.
     */
    drawShockwave?(
        x: number,
        y: number,
        radius: number,
        thickness: number,
        strength: number,
    ): void;
}

/** The canvas controls the frame and supplies its ambient light once per frame. */
export interface FrameRenderer extends Required<Renderer> {
    stats: Readonly<FrameStats> | null;
    frameStats: FrameStats | null;
    validateSize?(width: number, height: number): void;
    beginFrame(ambientLight: string | null): void;
    endFrame(): void;
}

/**
 * What the canvas' renderers are made with: the 2d context, or WebGPU's device (shared by all the canvases).
 */
export type RendererBackend =
    | { type: "2d" }
    | { type: "webgpu"; gpu: WebGPUBackend };

const CANVAS_2D: RendererBackend = { type: "2d" };
let BACKEND: RendererBackend = CANVAS_2D;

/**
 * Prepare to draw with the given renderer (called by `Game.init()`). It's asynchronous, as WebGPU has to ask for the
 * device. It doesn't change the renderer that new canvases get yet: that's `_use()`, once the game is set up with it.
 *
 * @return What to make the renderers with.
 * @internal
 */
export async function _setUp(option: RendererOption): Promise<RendererBackend> {
    if (option === "2d") {
        return CANVAS_2D;
    }

    if (option !== "webgpu" && option !== "auto") {
        throw new TypeError(
            `Unknown renderer: "${option}" (use "2d", "webgpu" or "auto").`,
        );
    }

    let gpu;
    try {
        gpu = await WebGPUBackend.get();
    } catch (error) {
        if (option === "auto") {
            return CANVAS_2D;
        }
        throw error;
    }

    if (gpu !== null) {
        return { type: "webgpu", gpu };
    }

    if (option === "webgpu") {
        throw new Error("WebGPU isn't available in this browser.");
    }

    return CANVAS_2D;
}

/**
 * Make the new canvases' renderers with this.
 * @internal
 */
export function _use(backend: RendererBackend) {
    const previous = BACKEND;
    BACKEND = backend;
    return previous;
}

/**
 * Go back to the 2d context, as when the engine is loaded.
 * @internal
 */
export function _reset() {
    BACKEND = CANVAS_2D;
}

/**
 * Create the renderer that draws on the given canvas.
 * @internal
 */
export function _createRenderer(canvas: HTMLCanvasElement): FrameRenderer {
    if (BACKEND.type === "webgpu") {
        return new WebGPURenderer(canvas, BACKEND.gpu);
    }

    return new Canvas2DRenderer(canvas);
}
