import { drawTextLines } from "../canvas_2d_renderer";
import type { Renderer, RendererImage, TextStyle } from "../renderer";
import { packColor, parseColor, WHITE } from "./color";
import { QuadBatch, type Transform } from "./quad_batch";
import {
    BUFFER_USAGE,
    type GPUImage,
    SAMPLE_COUNT,
    TEXTURE_USAGE,
    WebGPUBackend,
} from "./webgpu_backend";

const TEXT_MARGIN = 2; // around the text that's measured, for its smooth edges and its outline

/**
 * Draws with the GPU, with WebGPU. Everything is a quad (two triangles): the quads of a frame go in one buffer, in
 * the order they're drawn, and are drawn with as few draw calls as there are changes of texture.
 *
 * What the GPU doesn't draw itself (text, and `draw2D()`) is drawn on a 2d context first, and uploaded as a texture.
 */
export class WebGPURenderer implements Renderer {
    readonly type = "webgpu";

    protected _canvas: HTMLCanvasElement;
    protected _gpu: WebGPUBackend;
    protected _context: GPUCanvasContext;
    protected _generation = -1; // the backend's device that this renderer is set up with
    protected _drawing = false; // if the current frame is drawn (not while the device is being replaced)

    protected _batch = new QuadBatch<GPUImage>();
    protected _vertices: GPUBuffer | null = null;
    protected _samples: GPUTexture | null = null; // what's drawn, with several samples per pixel (then averaged on the canvas)
    protected _uniforms!: GPUBuffer;
    protected _uniform_group!: GPUBindGroup;
    protected _scratch: GPUImage[] = []; // the textures of the text and `draw2D()`, reused in each frame
    protected _scratch_used = 0;

    // the coordinate system and the opacity, and the ones kept with `save()` (7 values each)
    protected _transform: Transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    protected _opacity = 1;
    protected _saved: number[] = [];

    constructor(canvas: HTMLCanvasElement, gpu: WebGPUBackend) {
        // TypeScript doesn't give the type of a "webgpu" context
        const context = canvas.getContext("webgpu") as GPUCanvasContext | null;

        if (context === null) {
            throw new Error("Unable to create WebGPU canvas context.");
        }

        this._canvas = canvas;
        this._gpu = gpu;
        this._context = context;

        if (gpu.device !== null) {
            this._setUp(gpu.device);
        }
    }

    /**
     * Set up the canvas and the buffers with the backend's (current) device.
     */
    protected _setUp(device: GPUDevice) {
        this._context.configure({
            device,
            format: this._gpu.format,
            alphaMode: "premultiplied", // the page shows through, like with the 2d context
        });
        this._uniforms = device.createBuffer({
            size: 16,
            usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST,
        });
        this._uniform_group = device.createBindGroup({
            layout: this._gpu.uniformLayout,
            entries: [{ binding: 0, resource: { buffer: this._uniforms } }],
        });
        this._vertices = null;
        this._samples = null;
        this._scratch = [];
        this._generation = this._gpu.generation;
    }

    beginFrame() {
        const device = this._gpu.device;

        this._drawing =
            device !== null &&
            this._canvas.width > 0 &&
            this._canvas.height > 0;

        if (device !== null && this._generation !== this._gpu.generation) {
            this._setUp(device);
        }

        this._gpu.nextFrame();
        this._batch.clear();
        this._scratch_used = 0;
        this._transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
        this._opacity = 1;
        this._saved.length = 0;
    }

    endFrame() {
        const gpu = this._gpu;
        const device = gpu.device;

        // the device can be lost while the frame is drawn
        if (
            !this._drawing ||
            device === null ||
            this._generation !== gpu.generation
        ) {
            return;
        }

        const batch = this._batch;

        device.queue.writeBuffer(
            this._uniforms,
            0,
            new Float32Array([this._canvas.width, this._canvas.height, 0, 0]),
        );

        if (batch.quadCount > 0) {
            if (
                this._vertices === null ||
                this._vertices.size < batch.byteLength
            ) {
                this._vertices?.destroy();
                this._vertices = device.createBuffer({
                    size: batch.data.byteLength,
                    usage: BUFFER_USAGE.VERTEX | BUFFER_USAGE.COPY_DST,
                });
            }

            device.queue.writeBuffer(
                this._vertices,
                0,
                batch.data,
                0,
                batch.byteLength,
            );
        }

        const target = this._context.getCurrentTexture();
        let samples = this._samples;

        if (
            samples === null ||
            samples.width !== target.width ||
            samples.height !== target.height
        ) {
            samples?.destroy();
            samples = device.createTexture({
                size: [target.width, target.height],
                sampleCount: SAMPLE_COUNT,
                format: gpu.format,
                usage: TEXTURE_USAGE.RENDER_ATTACHMENT,
            });
            this._samples = samples;
        }

        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: samples.createView(),
                    resolveTarget: target.createView(),
                    clearValue: { r: 0, g: 0, b: 0, a: 0 },
                    loadOp: "clear",
                    storeOp: "discard",
                },
            ],
        });

        if (batch.quadCount > 0 && this._vertices !== null) {
            pass.setPipeline(gpu.pipeline);
            pass.setBindGroup(0, this._uniform_group);
            pass.setVertexBuffer(0, this._vertices);
            pass.setIndexBuffer(gpu.indices(batch.quadCount), "uint32");

            for (const draw of batch.draws) {
                pass.setBindGroup(1, draw.texture.bindGroup);
                pass.drawIndexed(draw.quadCount * 6, 1, draw.firstQuad * 6);
            }
        }

        pass.end();
        device.queue.submit([encoder.finish()]);
    }

    save() {
        const t = this._transform;

        this._saved.push(t.a, t.b, t.c, t.d, t.e, t.f, this._opacity);
    }

    restore() {
        const saved = this._saved;
        const start = saved.length - 7;

        if (start < 0) {
            return;
        }

        this._transform = {
            a: saved[start],
            b: saved[start + 1],
            c: saved[start + 2],
            d: saved[start + 3],
            e: saved[start + 4],
            f: saved[start + 5],
        };
        this._opacity = saved[start + 6];
        saved.length = start;
    }

    translate(x: number, y: number) {
        const t = this._transform;

        t.e += t.a * x + t.c * y;
        t.f += t.b * x + t.d * y;
    }

    scale(x: number, y: number) {
        const t = this._transform;

        t.a *= x;
        t.b *= x;
        t.c *= y;
        t.d *= y;
    }

    rotate(angle: number) {
        const t = this._transform;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const a = t.a;
        const b = t.b;

        t.a = a * cos + t.c * sin;
        t.b = b * cos + t.d * sin;
        t.c = t.c * cos - a * sin;
        t.d = t.d * cos - b * sin;
    }

    multiplyOpacity(opacity: number) {
        const value = this._opacity * opacity;

        // like the 2d context's `globalAlpha`, which ignores a value outside of 0 to 1
        if (value >= 0 && value <= 1) {
            this._opacity = value;
        }
    }

    fillRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: string,
    ) {
        if (this._drawing) {
            this._rectangle(x, y, width, height, color);
        }
    }

    strokeRect(
        x: number,
        y: number,
        width: number,
        height: number,
        color: string,
        lineWidth = 1,
    ) {
        if (!this._drawing) {
            return;
        }

        // the line is centered on the edges, like with the 2d context: the top and bottom lines go across the corners
        const half = lineWidth / 2;

        this._rectangle(
            x - half,
            y - half,
            width + lineWidth,
            lineWidth,
            color,
        );
        this._rectangle(
            x - half,
            y + height - half,
            width + lineWidth,
            lineWidth,
            color,
        );

        if (height > lineWidth) {
            this._rectangle(
                x - half,
                y + half,
                lineWidth,
                height - lineWidth,
                color,
            );
            this._rectangle(
                x + width - half,
                y + half,
                lineWidth,
                height - lineWidth,
                color,
            );
        }
    }

    fillCircle(x: number, y: number, radius: number, color: string) {
        if (!this._drawing || !(radius > 0)) {
            return;
        }

        // the quad goes a pixel past the circle, for its smooth edge
        const extent = 1 + 1 / radius;
        const size = radius * extent;

        this._batch.add(
            this._gpu.white,
            this._transform,
            x - size,
            y - size,
            size * 2,
            size * 2,
            0,
            0,
            1,
            1,
            packColor(parseColor(color), this._opacity),
            extent,
        );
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
        if (!this._drawing) {
            return;
        }

        const texture = this._gpu.image(image);

        if (texture === null) {
            return;
        }

        this._batch.add(
            texture,
            this._transform,
            x,
            y,
            width,
            height,
            sourceX / texture.width,
            sourceY / texture.height,
            (sourceX + sourceWidth) / texture.width,
            (sourceY + sourceHeight) / texture.height,
            packColor(WHITE, this._opacity),
        );
    }

    drawText(x: number, y: number, lines: readonly string[], style: TextStyle) {
        if (!this._drawing) {
            return;
        }

        // measure where the text is drawn (its alignment moves it around the position), to draw it in that box
        const ctx = this._gpu.scratch();
        let left = Infinity;
        let right = -Infinity;
        let top = Infinity;
        let bottom = -Infinity;

        ctx.font = style.font;
        ctx.textAlign = style.textAlign;
        ctx.textBaseline = style.textBaseline;

        for (let a = 0; a < lines.length; a++) {
            if (lines[a] === "") {
                continue;
            }

            const metrics = ctx.measureText(lines[a]);
            const lineY = y + a * style.lineHeight;

            left = Math.min(left, x - metrics.actualBoundingBoxLeft);
            right = Math.max(right, x + metrics.actualBoundingBoxRight);
            top = Math.min(top, lineY - metrics.actualBoundingBoxAscent);
            bottom = Math.max(bottom, lineY + metrics.actualBoundingBoxDescent);
        }

        if (left >= right || top >= bottom) {
            return;
        }

        left = Math.floor(left - TEXT_MARGIN);
        top = Math.floor(top - TEXT_MARGIN);

        this.draw2D(
            left,
            top,
            Math.ceil(right + TEXT_MARGIN) - left,
            Math.ceil(bottom + TEXT_MARGIN) - top,
            (context) => drawTextLines(context, x, y, lines, style),
        );
    }

    draw2D(
        x: number,
        y: number,
        width: number,
        height: number,
        draw: (ctx: CanvasRenderingContext2D) => void,
    ) {
        const device = this._gpu.device;
        const pixelsWidth = Math.ceil(width);
        const pixelsHeight = Math.ceil(height);

        if (
            !this._drawing ||
            device === null ||
            pixelsWidth <= 0 ||
            pixelsHeight <= 0
        ) {
            return;
        }

        const limit = device.limits.maxTextureDimension2D;

        if (pixelsWidth > limit || pixelsHeight > limit) {
            console.warn(
                `draw2D() can't draw a box of ${pixelsWidth}x${pixelsHeight} pixels with WebGPU (at most ${limit}).`,
            );
            return;
        }

        const image = this._scratchImage(pixelsWidth, pixelsHeight);
        const ctx = this._gpu.scratch();
        const canvas = ctx.canvas;

        // the whole texture is drawn on (and so cleared), so its pixels around the box are transparent when it's smoothed
        canvas.width = image.width;
        canvas.height = image.height;
        ctx.translate(-x, -y);
        ctx.beginPath();
        ctx.rect(x, y, width, height);
        ctx.clip();
        ctx.beginPath();
        draw(ctx);

        this._gpu.upload(canvas, image);
        this._batch.add(
            image,
            this._transform,
            x,
            y,
            pixelsWidth,
            pixelsHeight,
            0,
            0,
            pixelsWidth / image.width,
            pixelsHeight / image.height,
            packColor(WHITE, this._opacity),
        );
    }

    protected _rectangle(
        x: number,
        y: number,
        width: number,
        height: number,
        color: string,
    ) {
        this._batch.add(
            this._gpu.white,
            this._transform,
            x,
            y,
            width,
            height,
            0,
            0,
            1,
            1,
            packColor(parseColor(color), this._opacity),
        );
    }

    /**
     * Get a texture of at least the given size for the next text or `draw2D()` of this frame (each one is drawn on its
     * own, as they're all drawn at the end of the frame).
     */
    protected _scratchImage(width: number, height: number) {
        let image = this._scratch[this._scratch_used];

        if (
            image === undefined ||
            image.width < width ||
            image.height < height
        ) {
            image?.texture.destroy();
            image = this._gpu.createImage(
                Math.max(width, image?.width ?? 0),
                Math.max(height, image?.height ?? 0),
            );
            this._scratch[this._scratch_used] = image;
        }

        this._scratch_used++;

        return image;
    }
}
