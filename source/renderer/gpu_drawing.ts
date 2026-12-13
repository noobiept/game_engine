import type { Renderer } from "./renderer.js";

/**
 * The texture a `GPUDrawing` renders on, of the size its box covers on the canvas (in the canvas' pixels).
 */
export interface GPUDrawingTarget {
    readonly texture: GPUTexture;
    readonly view: GPUTextureView; // to render on: the `view` (or the `resolveTarget`) of a color attachment
    readonly format: GPUTextureFormat; // `"rgba8unorm"`, for the pipelines that render on it
    readonly width: number; // in pixels
    readonly height: number;
}

/**
 * Something the game renders on the GPU itself, with its own pipelines, like a 3D background: give it to
 * `Renderer.drawGPU()`. The WebGPU renderer gives it a texture of the size its box covers on the canvas, calls its
 * `render()` before the frame is drawn, and then draws the texture in the box, like an image. So it's drawn in the
 * order of the elements, and with their position, scale, rotation, opacity and lights.
 *
 * The engine doesn't do 3D: the pipelines, depth buffer, camera and models are the game's (or a library's). With the
 * 2d context, `fallback()` draws it instead.
 *
 *     class Planet extends Game.GPUDrawing {
 *         protected _pipeline!: GPURenderPipeline;
 *
 *         override setUp(device: GPUDevice) {
 *             // create the pipelines and buffers (again when the device is replaced)
 *             this._pipeline = device.createRenderPipeline({
 *                 // ...
 *                 fragment: { module, targets: [{ format: "rgba8unorm" }] },
 *             });
 *         }
 *
 *         override render(device: GPUDevice, encoder: GPUCommandEncoder, target: Game.GPUDrawingTarget) {
 *             const pass = encoder.beginRenderPass({
 *                 colorAttachments: [
 *                     { view: target.view, loadOp: "clear", clearValue: [0, 0, 0, 0], storeOp: "store" },
 *                 ],
 *             });
 *
 *             pass.setPipeline(this._pipeline);
 *             // ...
 *             pass.end();
 *         }
 *
 *         override fallback(renderer: Game.Renderer, x: number, y: number, width: number, height: number) {
 *             renderer.fillCircle(x + width / 2, y + height / 2, width / 2, "steelblue");
 *         }
 *     }
 *
 * Examples -- `bullet_hell`, `ripple_garden`
 */
export abstract class GPUDrawing {
    /**
     * If it's rendered in each frame it's drawn in (`true`, the default). When it's `false`, it's rendered once, and
     * kept until `redraw()` is called (or it's drawn at another size, or the device is replaced).
     */
    animated = true;

    protected _version = 0;

    /**
     * Create what it renders with, on the given device: called before it's first rendered, and again when the device
     * is replaced (when it's lost, everything made with it is gone).
     */
    setUp(_device: GPUDevice): void {}

    /**
     * Render it on the target, with render passes encoded with the given encoder (they're submitted before the frame
     * is drawn). Clear the target first: it keeps what was rendered on it before. Its colors are premultiplied by their
     * alpha, like the canvas' (what's transparent is `[0, 0, 0, 0]`).
     *
     * The target has one sample per pixel: to smooth the edges, render on a texture with more samples, with the target
     * as its `resolveTarget`.
     */
    abstract render(
        device: GPUDevice,
        encoder: GPUCommandEncoder,
        target: GPUDrawingTarget,
    ): void;

    /**
     * Draw it with a renderer that isn't WebGPU's (the 2d context's), in the box it's drawn in (in the coordinate system
     * of `drawGPU()`, which is restored after it). It draws nothing by default.
     */
    fallback(
        _renderer: Renderer,
        _x: number,
        _y: number,
        _width: number,
        _height: number,
    ): void {}

    /**
     * Changes each time `redraw()` is called.
     */
    get version() {
        return this._version;
    }

    /**
     * What it renders changed: render it again, the next time it's drawn (for one that isn't `animated`).
     */
    redraw() {
        this._version++;
    }
}
