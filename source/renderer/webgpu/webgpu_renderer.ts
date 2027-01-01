import { drawTextLines, textStrokeWidth } from "../canvas_2d_renderer.js";
import { pageLanguage } from "../page_language.js";
import { resolveTextAlign } from "../text_align.js";
import type { Drawing2D } from "../drawing_2d.js";
import type { GPUDrawing, GPUDrawingTarget } from "../gpu_drawing.js";
import type {
    BlendMode,
    FrameRenderer,
    FrameStats,
    RendererImage,
    TextStyle,
} from "../renderer.js";
import { Atlas, type AtlasRegion } from "./atlas.js";
import { type Color, packColor, parseColor, WHITE } from "./color.js";
import { QuadBatch, type Transform } from "./quad_batch.js";
import {
    BUFFER_USAGE,
    type GPUImage,
    LIGHT_FORMAT,
    LIGHT_VERTEX_FLOATS,
    SAMPLE_COUNT,
    TEXTURE_USAGE,
    WebGPUBackend,
    MOVES_FORMAT,
    SHOCKWAVE_VERTEX_FLOATS,
} from "./webgpu_backend.js";
import { movesPicture } from "../shockwave_ring.js";

const TEXT_MARGIN = 2; // around the text that's measured, for its smooth edges and its outline (in pixels)
const PRECISION = 4096; // the coordinate system of the kept texts and drawings is rounded to this fraction, for their keys
const FREE_FRAMES = 60; // a texture that isn't reused for this many frames is destroyed
const ATLAS_SIZE = 1024; // the width and height of the atlas' pages
const ATLAS_PAGES = 4; // the most pages of the atlas (what doesn't fit has a texture of its own)
const IDENTITY: Transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

// the corners of a light's quad (two triangles), from its center (1 is its edge)
const LIGHT_CORNERS = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
] as const;

/**
 * Pixels drawn with the 2d context, in a texture: in a part of the atlas, or in a texture of their own.
 */
interface Painted {
    image: GPUImage;
    region: AtlasRegion | null; // the part of the atlas, or `null` with a texture of its own
    u0: number; // where they are in the texture (from 0 to 1)
    v0: number;
    u1: number;
    v1: number;
}

/**
 * A text or a `Drawing2D` drawn with the 2d context, which is kept in a texture while it's drawn in each frame.
 */
interface Raster extends Painted {
    onCanvas: boolean; // a text is drawn on the canvas' pixels (it has the coordinate system), a `Drawing2D` with the coordinate system
    x: number; // its box, from the position it's drawn at (on the canvas, or in the coordinate system)
    y: number;
    width: number;
    height: number;
    frame: number; // the last frame it was drawn in
}

/**
 * The texture a `GPUDrawing` renders on, in a canvas.
 */
interface GPUTarget {
    drawing: GPUDrawing;
    image: GPUImage;
    target: GPUDrawingTarget;
    version: number; // the drawing's version it rendered (-1 before it does)
    frame: number; // the last frame it was drawn in
}

const DRAWING_IDS = new WeakMap<Drawing2D, number>();
let NEXT_DRAWING_ID = 0;

/**
 * A number for each `Drawing2D`, for the key of its texture.
 */
function drawingId(drawing: Drawing2D) {
    let id = DRAWING_IDS.get(drawing);

    if (id === undefined) {
        id = NEXT_DRAWING_ID++;
        DRAWING_IDS.set(drawing, id);
    }

    return id;
}

/**
 * Round a value of the coordinate system, so that the same one computed again (with other rounding errors) is the same.
 */
function round(value: number) {
    return Math.round(value * PRECISION) / PRECISION;
}

/**
 * Cut off what's drawn outside of a box (in the context's coordinate system).
 */
function clip(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
) {
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.beginPath();
}

/**
 * Draws with the GPU, with WebGPU. Everything is a quad (two triangles): the quads of a frame go in one buffer, in
 * the order they're drawn, and are drawn with as few draw calls as there are changes of texture.
 *
 * What the GPU doesn't draw itself (text, and `draw2D()`) is drawn on a 2d context first, and copied to a texture: to
 * the pages of an atlas, which are copied once in each frame (each copy takes long), and drawn with a draw call for
 * each page. The texts and the `Drawing2D`s are kept while they're drawn in each frame (and drawn again when they
 * change): a function of `draw2D()` is drawn in each frame.
 *
 * A `GPUDrawing` renders on a texture of its own, with its own render passes, which are submitted before the frame's.
 *
 * A lit canvas (with an ambient light) is drawn on a texture first. The lights are drawn on a light map, which starts
 * with the ambient light and adds them up, and the last pass multiplies the drawing by it, on the canvas.
 */
export class WebGPURenderer implements FrameRenderer {
    readonly type = "webgpu";
    lightCount = 0;
    stats: Readonly<FrameStats> | null = null;
    frameStats: FrameStats | null = null;

    protected _canvas: HTMLCanvasElement;
    protected _gpu: WebGPUBackend;
    protected _context: GPUCanvasContext;
    protected _generation = -1; // the backend's device that this renderer is set up with
    protected _drawing = false; // if the current frame is drawn (not while the device is being replaced)

    protected _retired: GPUTexture[] = []; // images replaced before their draws were submitted
    protected _batch = new QuadBatch<GPUImage>();
    protected _vertices: GPUBuffer | null = null;
    protected _samples: GPUTexture | null = null; // what's drawn, with several samples per pixel (then averaged on the canvas)
    protected _uniforms!: GPUBuffer;
    protected _uniform_group!: GPUBindGroup;
    protected _atlas: Atlas | null = null; // made with the first text or drawing
    protected _isolate_drawings = false; // after a tainted page, keep callbacks off the shared text atlas
    protected _transient: AtlasRegion[] = []; // the parts of the atlas with the `draw2D()` functions of this frame
    protected _scratch: GPUImage[] = []; // the textures of the `draw2D()` functions too big for the atlas, reused in each frame
    protected _scratch_used = 0;
    protected _frame = 0;
    protected _kept = new Map<string, Raster>(); // the texts and the `Drawing2D`s of the last frame, by what they draw
    protected _free: { image: GPUImage; frame: number }[] = []; // the textures of their own to reuse for the next ones (since that frame)
    protected _gpu_targets = new Map<GPUDrawing, GPUTarget>(); // the textures of the `GPUDrawing`s (kept a while after they're drawn)
    protected _gpu_pending: GPUTarget[] = []; // the ones drawn in this frame, to render before it's drawn

    protected _frame_ambient: Color | null = null; // the ambient light of the current frame (when it started)
    protected _lights: number[] = []; // the vertices of the lights of this frame
    protected _light_vertices: GPUBuffer | null = null;
    protected _scene: GPUTexture | null = null; // what a lit canvas draws, before it's lit
    protected _light_map: GPUTexture | null = null;
    protected _composite_group: GPUBindGroup | null = null; // with the scene and the light map

    protected _waves: number[] = []; // the vertices of the shockwaves of this frame
    protected _wave_vertices: GPUBuffer | null = null;
    protected _picture: GPUTexture | null = null; // the finished picture, before the shockwaves bend it
    protected _moves: GPUTexture | null = null; // how far each pixel moves
    protected _distort_group: GPUBindGroup | null = null; // with the picture and the moves

    // the coordinate system and the opacity, and the ones kept with `save()` (8 values each)
    protected _transform: Transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    protected _opacity = 1;
    protected _additive = false;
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
        this._light_vertices = null;
        this._scene = null;
        this._light_map = null;
        this._composite_group = null;
        this._wave_vertices = null;
        this._picture = null;
        this._moves = null;
        this._distort_group = null;
        this._scratch = [];
        this._atlas = null; // its textures were the previous device's
        this._transient = [];
        this._kept.clear();
        this._free = [];
        this._gpu_targets.clear();
        this._gpu_pending = [];
        this._generation = this._gpu.generation;
    }

    validateSize(width: number, height: number) {
        const limit = this._gpu.maxTextureDimension2D;
        if (width > limit || height > limit) {
            throw new RangeError(
                `WebGPU cannot draw a ${width}×${height} canvas. The texture limit is ${limit} pixels per side.`,
            );
        }
    }

    beginFrame(ambientLight: string | null = null) {
        const device = this._gpu.device;

        this._drawing =
            device !== null &&
            this._canvas.width > 0 &&
            this._canvas.height > 0;

        if (device !== null && this._generation !== this._gpu.generation) {
            this.validateSize(this._canvas.width, this._canvas.height);
            this._setUp(device);
        }

        this._gpu.nextFrame();
        this._frame++;
        this._batch.clear();
        this._releaseRetired(); // if the last frame was abandoned
        this._freeTransient(); // if the last frame wasn't finished
        this._scratch_used = 0;
        this._transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
        this._opacity = 1;
        this._additive = false;
        this._saved.length = 0;
        this._frame_ambient =
            ambientLight === null ? null : parseColor(ambientLight);
        this._lights.length = 0;
        this._waves.length = 0;
        this._gpu_pending.length = 0;
    }

    endFrame() {
        const gpu = this._gpu;
        const device = gpu.device;

        // each light is 6 vertices
        this.lightCount =
            this._lights.length / (LIGHT_CORNERS.length * LIGHT_VERTEX_FLOATS);

        // the device can be lost while the frame is drawn
        if (
            !this._drawing ||
            device === null ||
            this._generation !== gpu.generation
        ) {
            return;
        }

        const batch = this._batch;

        // what was drawn on the atlas in this frame
        const failed = this._atlas?.upload(this.frameStats);
        if (failed) {
            this._isolate_drawings = true;
            for (const [key, raster] of this._kept) {
                if (failed.has(raster.image)) {
                    this._kept.delete(key);
                }
            }
        }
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

        // a lit frame is drawn on a texture first, and multiplied by the light map on the canvas
        const ambient = this._frame_ambient;
        const finished =
            this._waves.length === 0
                ? target
                : this._pictureTexture(device, target.width, target.height);
        const drawnOn =
            ambient === null
                ? finished
                : this._sceneTexture(device, target.width, target.height);
        const drawings = this._renderDrawings(device);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: samples.createView(),
                    resolveTarget: drawnOn.createView(),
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
                if (
                    failed?.has(draw.texture) ||
                    drawings.skipped?.has(draw.texture)
                ) {
                    continue;
                }
                pass.setBindGroup(1, draw.texture.bindGroup);
                pass.drawIndexed(draw.quadCount * 6, 1, draw.firstQuad * 6);
                if (this.frameStats) this.frameStats.drawCalls++;
            }
        }

        pass.end();

        if (ambient !== null) {
            this._light(device, encoder, finished, ambient);
        }

        if (this._waves.length > 0) {
            this._distort(device, encoder, target);
        }

        device.queue.submit([encoder.finish()]);
        this._releaseRetired();
        this._release();

        // once the frame is drawn
        if (drawings.skipped) {
            throw drawings.error;
        }
    }

    /**
     * Render the `GPUDrawing`s of this frame on their textures (one that isn't `animated` only when it changed), before
     * the frame. Each one has an encoder and a submit of its own: one that throws is left out (its commands aren't
     * submitted, and its texture keeps what it had), and one whose commands aren't valid only loses them (the GPU
     * rejects a whole submit).
     *
     * @return The targets to omit from this frame and the first error that was thrown.
     */
    protected _renderDrawings(device: GPUDevice) {
        let skipped: Set<GPUImage> | undefined;
        let error: unknown = undefined;

        for (const target of this._gpu_pending) {
            const drawing = target.drawing;

            if (!drawing.animated && target.version === drawing.version) {
                continue;
            }

            try {
                this._gpu.setUpDrawing(drawing);

                const encoder = device.createCommandEncoder();

                drawing.render(device, encoder, target.target);
                device.queue.submit([encoder.finish()]);
                target.version = drawing.version;
            } catch (thrown) {
                if (!skipped) {
                    skipped = new Set();
                    error = thrown;
                }
                skipped.add(target.image);
            }
        }

        return { skipped, error };
    }

    drawLight(
        x: number,
        y: number,
        radius: number,
        color: string,
        intensity: number,
        falloff: number,
    ) {
        if (!this._drawing || this._frame_ambient === null || !(radius > 0)) {
            return;
        }

        const [red, green, blue, alpha] = parseColor(color);
        const strength = alpha * intensity * this._opacity;

        if (!(strength > 0)) {
            return;
        }

        const t = this._transform;
        const exponent = Math.max(falloff, 0);
        const lights = this._lights;

        for (const [cornerX, cornerY] of LIGHT_CORNERS) {
            const pointX = x + cornerX * radius;
            const pointY = y + cornerY * radius;

            lights.push(
                t.a * pointX + t.c * pointY + t.e,
                t.b * pointX + t.d * pointY + t.f,
                cornerX,
                cornerY,
                red * strength,
                green * strength,
                blue * strength,
                exponent,
            );
        }
    }

    /**
     * The texture that a lit frame is drawn on, of the canvas' size (with the light map, of the same size).
     */
    protected _sceneTexture(device: GPUDevice, width: number, height: number) {
        let scene = this._scene;

        if (
            scene === null ||
            scene.width !== width ||
            scene.height !== height
        ) {
            const usage =
                TEXTURE_USAGE.RENDER_ATTACHMENT | TEXTURE_USAGE.TEXTURE_BINDING;

            scene?.destroy();
            this._light_map?.destroy();

            scene = device.createTexture({
                size: [width, height],
                format: this._gpu.format,
                usage,
            });

            const lightMap = device.createTexture({
                size: [width, height],
                format: LIGHT_FORMAT,
                usage,
            });

            this._scene = scene;
            this._light_map = lightMap;
            this._composite_group = device.createBindGroup({
                layout: this._gpu.compositeLayout,
                entries: [
                    { binding: 0, resource: scene.createView() },
                    { binding: 1, resource: lightMap.createView() },
                ],
            });
        }

        return scene;
    }

    /**
     * Draw the lights on the light map (over the ambient light), and multiply what was drawn by it, on the canvas.
     */
    protected _light(
        device: GPUDevice,
        encoder: GPUCommandEncoder,
        target: GPUTexture,
        ambient: Color,
    ) {
        const gpu = this._gpu;
        const lightMap = this._light_map;
        const group = this._composite_group;

        if (lightMap === null || group === null) {
            return;
        }

        // its alpha mixes it with darkness
        const alpha = ambient[3];
        const lightPass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: lightMap.createView(),
                    clearValue: {
                        r: ambient[0] * alpha,
                        g: ambient[1] * alpha,
                        b: ambient[2] * alpha,
                        a: 1,
                    },
                    loadOp: "clear",
                    storeOp: "store",
                },
            ],
        });

        if (this._lights.length > 0) {
            this._light_vertices = this._writeVertices(
                device,
                this._light_vertices,
                this._lights,
            );
            lightPass.setPipeline(gpu.lightPipeline);
            lightPass.setBindGroup(0, this._uniform_group);
            lightPass.setVertexBuffer(0, this._light_vertices);
            lightPass.draw(this._lights.length / LIGHT_VERTEX_FLOATS);
            if (this.frameStats) this.frameStats.drawCalls++;
        }

        lightPass.end();

        const composite = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: target.createView(),
                    clearValue: { r: 0, g: 0, b: 0, a: 0 },
                    loadOp: "clear",
                    storeOp: "store",
                },
            ],
        });

        composite.setPipeline(gpu.compositePipeline);
        composite.setBindGroup(0, group);
        composite.draw(3);
        if (this.frameStats) this.frameStats.drawCalls++;
        composite.end();
    }

    /**
     * Write vertices in a buffer, or in a bigger one if they don't fit (at least twice its size).
     *
     * @return The buffer with them.
     */
    protected _writeVertices(
        device: GPUDevice,
        buffer: GPUBuffer | null,
        vertices: readonly number[],
    ) {
        const data = new Float32Array(vertices);

        if (buffer === null || buffer.size < data.byteLength) {
            const size = Math.max(data.byteLength, (buffer?.size ?? 0) * 2);

            buffer?.destroy();
            buffer = device.createBuffer({
                size,
                usage: BUFFER_USAGE.VERTEX | BUFFER_USAGE.COPY_DST,
            });
        }

        device.queue.writeBuffer(buffer, 0, data);
        return buffer;
    }

    drawShockwave(
        x: number,
        y: number,
        radius: number,
        thickness: number,
        strength: number,
    ) {
        strength *= this._opacity;

        if (!this._drawing || !movesPicture(radius, thickness, strength)) {
            return;
        }

        const t = this._transform;
        const reach = radius + thickness / 2;

        for (const [cornerX, cornerY] of LIGHT_CORNERS) {
            const localX = cornerX * reach;
            const localY = cornerY * reach;
            const awayX = t.a * localX + t.c * localY;
            const awayY = t.b * localX + t.d * localY;

            this._waves.push(
                t.a * x + t.c * y + t.e + awayX,
                t.b * x + t.d * y + t.f + awayY,
                localX,
                localY,
                awayX,
                awayY,
                radius,
                thickness / 2,
                strength,
            );
        }
    }

    /**
     * The texture that a frame with shockwaves is finished on, of the canvas' size (with the map of how far its pixels
     * move, of the same size).
     */
    protected _pictureTexture(
        device: GPUDevice,
        width: number,
        height: number,
    ) {
        let picture = this._picture;

        if (
            picture === null ||
            picture.width !== width ||
            picture.height !== height
        ) {
            const usage =
                TEXTURE_USAGE.RENDER_ATTACHMENT | TEXTURE_USAGE.TEXTURE_BINDING;

            picture?.destroy();
            this._moves?.destroy();

            picture = device.createTexture({
                size: [width, height],
                format: this._gpu.format,
                usage,
            });

            const moves = device.createTexture({
                size: [width, height],
                format: MOVES_FORMAT,
                usage,
            });

            this._picture = picture;
            this._moves = moves;
            this._distort_group = device.createBindGroup({
                layout: this._gpu.distortLayout,
                entries: [
                    { binding: 0, resource: picture.createView() },
                    { binding: 1, resource: moves.createView() },
                    { binding: 2, resource: this._gpu.sampler },
                ],
            });
        }

        return picture;
    }

    /**
     * Draw the shockwaves on the map of how far the pixels move, and the finished picture through it, on the canvas.
     */
    protected _distort(
        device: GPUDevice,
        encoder: GPUCommandEncoder,
        target: GPUTexture,
    ) {
        const gpu = this._gpu;
        const moves = this._moves;
        const group = this._distort_group;

        if (moves === null || group === null) {
            return;
        }

        const clear = {
            clearValue: { r: 0, g: 0, b: 0, a: 0 },
            loadOp: "clear",
            storeOp: "store",
        } as const;
        const wavePass = encoder.beginRenderPass({
            colorAttachments: [{ view: moves.createView(), ...clear }],
        });

        this._wave_vertices = this._writeVertices(
            device,
            this._wave_vertices,
            this._waves,
        );
        wavePass.setPipeline(gpu.shockwavePipeline);
        wavePass.setBindGroup(0, this._uniform_group);
        wavePass.setVertexBuffer(0, this._wave_vertices);
        wavePass.draw(this._waves.length / SHOCKWAVE_VERTEX_FLOATS);
        wavePass.end();

        const distort = encoder.beginRenderPass({
            colorAttachments: [{ view: target.createView(), ...clear }],
        });

        distort.setPipeline(gpu.distortPipeline);
        distort.setBindGroup(0, group);
        distort.draw(3);
        distort.end();
        if (this.frameStats) this.frameStats.drawCalls += 2;
    }

    save() {
        const t = this._transform;

        this._saved.push(
            t.a,
            t.b,
            t.c,
            t.d,
            t.e,
            t.f,
            this._opacity,
            Number(this._additive),
        );
    }

    restore() {
        const saved = this._saved;
        const start = saved.length - 8;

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
        this._additive = saved[start + 7] === 1;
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

    setBlend(mode: BlendMode) {
        this._additive = mode === "add";
    }

    /**
     * Premultiplied colors with an alpha of 0 are added to what's behind them, in the same pipeline and batch.
     */
    protected _pack(color: Color, opacity: number) {
        const packed = packColor(color, opacity);
        return this._additive ? packed & 0xffffff : packed;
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

        // Negative extents move the origin. Paint each pixel once, including
        // when a translucent stroke is too wide to leave a hole in the middle.
        if (width < 0) {
            x += width;
            width = -width;
        }
        if (height < 0) {
            y += height;
            height = -height;
        }
        const half = lineWidth / 2;
        if (width === 0 || height === 0) {
            // A degenerate outline is a single line with flat ends.
            if (width > 0)
                this._rectangle(x, y - half, width, lineWidth, color);
            if (height > 0)
                this._rectangle(x - half, y, lineWidth, height, color);
            return;
        }
        if (width <= lineWidth || height <= lineWidth) {
            this._rectangle(
                x - half,
                y - half,
                width + lineWidth,
                height + lineWidth,
                color,
            );
            return;
        }

        // The top and bottom lines go across the corners.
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

    fillCircle(x: number, y: number, radius: number, color: string) {
        if (!this._drawing || !(radius > 0)) {
            return;
        }

        this._circle(x, y, radius, color, 0);
    }

    strokeCircle(
        x: number,
        y: number,
        radius: number,
        color: string,
        lineWidth = 1,
    ) {
        if (
            !this._drawing ||
            !(radius > 0 && lineWidth > 0) ||
            !Number.isFinite(radius + lineWidth)
        ) {
            return;
        }

        const half = lineWidth / 2;
        this._circle(x, y, radius + half, color, Math.max(0, radius - half));
    }

    private _circle(
        x: number,
        y: number,
        radius: number,
        color: string,
        innerRadius: number,
    ) {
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
            this._pack(parseColor(color), this._opacity),
            extent,
            innerRadius / radius,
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

        if (
            sourceWidth === 0 ||
            sourceHeight === 0 ||
            width === 0 ||
            height === 0
        ) {
            return;
        }

        const texture = this._gpu.image(image, this._retired, this.frameStats);

        if (texture === null) {
            return;
        }

        // Like Canvas 2D, negative extents extend to the left or up without flipping.
        if (sourceWidth < 0) {
            sourceX += sourceWidth;
            sourceWidth = -sourceWidth;
        }
        if (sourceHeight < 0) {
            sourceY += sourceHeight;
            sourceHeight = -sourceHeight;
        }
        if (width < 0) {
            x += width;
            width = -width;
        }
        if (height < 0) {
            y += height;
            height = -height;
        }

        // Clip in source pixels before calculating UVs. Otherwise the sampler repeats
        // the outermost texels across the part of the quad outside the source.
        const left = Math.max(0, sourceX);
        const top = Math.max(0, sourceY);
        const right = Math.min(texture.width, sourceX + sourceWidth);
        const bottom = Math.min(texture.height, sourceY + sourceHeight);
        if (!(left < right && top < bottom)) {
            return;
        }
        const scaleX = width / sourceWidth;
        const scaleY = height / sourceHeight;
        this._batch.add(
            texture,
            this._transform,
            x + (left - sourceX) * scaleX,
            y + (top - sourceY) * scaleY,
            (right - left) * scaleX,
            (bottom - top) * scaleY,
            left / texture.width,
            top / texture.height,
            right / texture.width,
            bottom / texture.height,
            this._pack(WHITE, this._opacity),
        );
    }

    drawText(x: number, y: number, lines: readonly string[], style: TextStyle) {
        const device = this._gpu.device;

        if (!this._drawing || device === null) {
            return;
        }

        // drawn with the coordinate system (without its position), as the 2d context draws it: kept while it's drawn
        // with the same one
        const t = this._transform;
        const a = round(t.a);
        const b = round(t.b);
        const c = round(t.c);
        const d = round(t.d);
        const scale = Math.min(Math.hypot(a, b), Math.hypot(c, d));

        if (a * d - b * c === 0) {
            return; // flattened (scaled down to nothing)
        }

        const stroke = textStrokeWidth(style);
        // The fill overlaps the outline. Apply opacity to each pass, as on Canvas 2D.
        const combined = style.fill && stroke > 0;
        const paintOpacity = combined ? this._opacity : 1;
        // the style can't have a new line, so the key of each text is different
        const key = [
            "text",
            a,
            b,
            c,
            d,
            style.font,
            style.color,
            style.fill,
            style.strokeColor,
            style.strokeWidth,
            paintOpacity,
            resolveTextAlign(style.textAlign), // "start" changes with the page's direction
            pageLanguage(), // the font can change with it
            style.textBaseline,
            style.lineHeight,
            ...lines,
        ].join("\n");
        let raster = this._kept.get(key);

        if (raster === undefined) {
            if (this.frameStats) this.frameStats.textCacheMisses++;
            const box = this._measureText(lines, style);

            if (box === null) {
                return;
            }

            // The round stroke extends half its width beyond the measured glyphs, before transforms.
            const margin = TEXT_MARGIN * Math.max(1, 1 / scale) + stroke / 2;
            const drawn = this._rasterize(
                device,
                "text",
                box.left - margin,
                box.top - margin,
                box.right - box.left + margin * 2,
                box.bottom - box.top + margin * 2,
                a,
                b,
                c,
                d,
                (ctx) => {
                    ctx.globalAlpha = paintOpacity;
                    drawTextLines(ctx, 0, 0, lines, style);
                },
            );
            if (!drawn) {
                return;
            }

            raster = { ...drawn, onCanvas: true, frame: this._frame };
            this._kept.set(key, raster);
        } else if (this.frameStats) {
            this.frameStats.textCacheHits++;
        }

        this._drawRaster(raster, x, y, combined ? 1 : this._opacity);
    }

    draw2D(
        x: number,
        y: number,
        width: number,
        height: number,
        draw: ((ctx: CanvasRenderingContext2D) => void) | Drawing2D,
    ) {
        const device = this._gpu.device;

        if (
            !this._drawing ||
            device === null ||
            !(width > 0) ||
            !(height > 0)
        ) {
            return;
        }

        if (typeof draw === "function") {
            this._draw2DNow(x, y, width, height, draw);
            return;
        }

        // Keep the raster at this scale and opacity. Rotation is applied when drawing the quad.
        const t = this._transform;
        const scaleX = round(Math.hypot(t.a, t.b));
        const scaleY = round(Math.hypot(t.c, t.d));

        if (scaleX === 0 || scaleY === 0) {
            return;
        }

        const key = [
            "drawing",
            drawingId(draw),
            draw.version,
            this._opacity,
            scaleX,
            scaleY,
            x,
            y,
            width,
            height,
        ].join("\n");
        let raster = this._kept.get(key);

        if (raster === undefined) {
            if (this.frameStats) this.frameStats.drawingCacheMisses++;
            const drawn = this._rasterize(
                device,
                "drawing",
                x,
                y,
                width,
                height,
                scaleX,
                0,
                0,
                scaleY,
                (ctx) => {
                    ctx.globalAlpha = this._opacity;
                    draw.draw(ctx);
                },
            );
            if (!drawn) {
                return;
            }

            raster = {
                ...drawn,
                onCanvas: false,
                x: drawn.x / scaleX,
                y: drawn.y / scaleY,
                width: drawn.width / scaleX,
                height: drawn.height / scaleY,
                frame: this._frame,
            };
            this._kept.set(key, raster);
        } else if (this.frameStats) {
            this.frameStats.drawingCacheHits++;
        }

        this._drawRaster(raster, 0, 0);
    }

    drawGPU(
        x: number,
        y: number,
        width: number,
        height: number,
        drawing: GPUDrawing,
    ) {
        const device = this._gpu.device;

        if (!this._drawing || device === null) {
            return;
        }

        // rendered at the size its box covers on the canvas, and turned like an image
        const t = this._transform;
        const maxSize = device.limits.maxTextureDimension2D;
        const pixelsWidth = Math.min(
            maxSize,
            Math.ceil(round(width * Math.hypot(t.a, t.b))),
        );
        const pixelsHeight = Math.min(
            maxSize,
            Math.ceil(round(height * Math.hypot(t.c, t.d))),
        );

        // scaled down to nothing (or not a number)
        if (!(pixelsWidth > 0 && pixelsHeight > 0)) {
            return;
        }

        let target = this._gpu_targets.get(drawing);

        // rendered once in a frame, at the size it's drawn at first
        if (target === undefined || target.frame !== this._frame) {
            if (
                target === undefined ||
                target.target.width !== pixelsWidth ||
                target.target.height !== pixelsHeight
            ) {
                const image = this._gpu.createImage(pixelsWidth, pixelsHeight);

                target?.image.texture.destroy();
                target = {
                    drawing,
                    image,
                    target: {
                        texture: image.texture,
                        view: image.texture.createView(),
                        format: "rgba8unorm",
                        width: pixelsWidth,
                        height: pixelsHeight,
                    },
                    version: -1,
                    frame: this._frame,
                };
                this._gpu_targets.set(drawing, target);
            }

            target.frame = this._frame;
            this._gpu_pending.push(target);
        }

        this._batch.add(
            target.image,
            this._transform,
            x,
            y,
            width,
            height,
            0,
            0,
            1,
            1,
            this._pack(WHITE, this._opacity),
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
            this._pack(parseColor(color), this._opacity),
        );
    }

    /**
     * Measure where lines of text are drawn, from the position they're drawn at (their alignment moves them around it).
     *
     * @return Their box, or `null` if they draw nothing.
     */
    protected _measureText(lines: readonly string[], style: TextStyle) {
        const ctx = this._gpu.scratch();
        let left = Infinity;
        let right = -Infinity;
        let top = Infinity;
        let bottom = -Infinity;

        ctx.font = style.font;
        ctx.textAlign = resolveTextAlign(style.textAlign);
        ctx.textBaseline = style.textBaseline;

        for (let a = 0; a < lines.length; a++) {
            if (lines[a] === "") {
                continue;
            }

            const metrics = ctx.measureText(lines[a]);
            const lineY = a * style.lineHeight;

            left = Math.min(left, -metrics.actualBoundingBoxLeft);
            right = Math.max(right, metrics.actualBoundingBoxRight);
            top = Math.min(top, lineY - metrics.actualBoundingBoxAscent);
            bottom = Math.max(bottom, lineY + metrics.actualBoundingBoxDescent);
        }

        if (!(left < right && top < bottom)) {
            return null;
        }

        return { left, top, right, bottom };
    }

    /**
     * Draw a box with the 2d context in a texture, with the given coordinate system (without a position), to keep it.
     *
     * @return Its box in that coordinate system's pixels, and where it is in the texture.
     */
    protected _rasterize(
        device: GPUDevice,
        kind: "text" | "drawing",
        x: number,
        y: number,
        width: number,
        height: number,
        a: number,
        b: number,
        c: number,
        d: number,
        draw: (ctx: CanvasRenderingContext2D) => void,
    ) {
        let left = Infinity;
        let right = -Infinity;
        let top = Infinity;
        let bottom = -Infinity;

        for (const [cornerX, cornerY] of [
            [x, y],
            [x + width, y],
            [x + width, y + height],
            [x, y + height],
        ]) {
            const pixelX = a * cornerX + c * cornerY;
            const pixelY = b * cornerX + d * cornerY;

            left = Math.min(left, pixelX);
            right = Math.max(right, pixelX);
            top = Math.min(top, pixelY);
            bottom = Math.max(bottom, pixelY);
        }

        // a box that's bigger than a texture is drawn with fewer pixels, and stretched (with a column and a row more,
        // see `_paint()`)
        const maxSize = device.limits.maxTextureDimension2D - 1;
        const fit = Math.min(
            1,
            maxSize / (right - left),
            maxSize / (bottom - top),
        );

        // on whole pixels, so that a text that's drawn on whole pixels has the canvas' pixels (it isn't blurred)
        left = Math.floor(left * fit);
        top = Math.floor(top * fit);

        const pixelsWidth = Math.min(maxSize, Math.ceil(right * fit) - left);
        const pixelsHeight = Math.min(maxSize, Math.ceil(bottom * fit) - top);
        const painted = this._paint(
            device,
            pixelsWidth,
            pixelsHeight,
            kind,
            (ctx, originX, originY) => {
                ctx.setTransform(
                    a * fit,
                    b * fit,
                    c * fit,
                    d * fit,
                    originX - left,
                    originY - top,
                );
                clip(ctx, x, y, width, height);
                draw(ctx);
            },
        );
        if (!painted) {
            return null;
        }

        return {
            ...painted,
            x: left / fit,
            y: top / fit,
            width: pixelsWidth / fit,
            height: pixelsHeight / fit,
        };
    }

    /**
     * Draw a kept text or `Drawing2D`, at the given position (in the coordinate system).
     */
    protected _drawRaster(raster: Raster, x: number, y: number, opacity = 1) {
        const t = this._transform;
        let transform = t;

        if (raster.onCanvas) {
            // on the canvas' whole pixels (a text moves a pixel at a time, but it's as sharp as with the 2d context)
            transform = IDENTITY;
            [x, y] = [
                Math.round(t.a * x + t.c * y + t.e),
                Math.round(t.b * x + t.d * y + t.f),
            ];
        }

        raster.frame = this._frame;
        this._batch.add(
            raster.image,
            transform,
            x + raster.x,
            y + raster.y,
            raster.width,
            raster.height,
            raster.u0,
            raster.v0,
            raster.u1,
            raster.v1,
            this._pack(WHITE, opacity),
        );
    }

    /**
     * Draw a function of `draw2D()`, for this frame only: as the 2d context would draw it on the canvas (with the
     * whole coordinate system), on the canvas' pixels that the box covers.
     */
    protected _draw2DNow(
        x: number,
        y: number,
        width: number,
        height: number,
        draw: (ctx: CanvasRenderingContext2D) => void,
    ) {
        const device = this._gpu.device;
        const t = this._transform;
        let left = Infinity;
        let right = -Infinity;
        let top = Infinity;
        let bottom = -Infinity;

        if (device === null) {
            return;
        }

        for (const [cornerX, cornerY] of [
            [x, y],
            [x + width, y],
            [x + width, y + height],
            [x, y + height],
        ]) {
            const canvasX = t.a * cornerX + t.c * cornerY + t.e;
            const canvasY = t.b * cornerX + t.d * cornerY + t.f;

            left = Math.min(left, canvasX);
            right = Math.max(right, canvasX);
            top = Math.min(top, canvasY);
            bottom = Math.max(bottom, canvasY);
        }

        left = Math.max(0, Math.floor(left));
        top = Math.max(0, Math.floor(top));
        right = Math.min(this._canvas.width, Math.ceil(right));
        bottom = Math.min(this._canvas.height, Math.ceil(bottom));

        // outside of the canvas (or not a number)
        if (!(left < right && top < bottom)) {
            return;
        }

        const pixelsWidth = right - left;
        const pixelsHeight = bottom - top;
        const painted = this._paint(
            device,
            pixelsWidth,
            pixelsHeight,
            "transient",
            (ctx, originX, originY) => {
                ctx.setTransform(
                    t.a,
                    t.b,
                    t.c,
                    t.d,
                    t.e - left + originX,
                    t.f - top + originY,
                );
                clip(ctx, x, y, width, height);
                // Opacity applies to each paint, including where two paints overlap.
                ctx.globalAlpha = this._opacity;
                draw(ctx);
            },
        );
        if (!painted) {
            return;
        }

        this._batch.add(
            painted.image,
            IDENTITY,
            left,
            top,
            pixelsWidth,
            pixelsHeight,
            painted.u0,
            painted.v0,
            painted.u1,
            painted.v1,
            this._pack(WHITE, 1),
        );
    }

    /**
     * Draw pixels with the 2d context, in a part of the atlas (copied to the GPU at the end of the frame), or in a
     * texture of their own if they don't fit (copied now).
     *
     * @param kind Text and Drawing2D are cached. A callback is transient, for this frame only.
     * @param paint Draws them with the context, with their top-left corner at the given position.
     */
    protected _paint(
        device: GPUDevice,
        pixelsWidth: number,
        pixelsHeight: number,
        kind: "text" | "drawing" | "transient",
        paint: (
            ctx: CanvasRenderingContext2D,
            originX: number,
            originY: number,
        ) => void,
    ): Painted | null {
        const keep = kind !== "transient";
        const maxSize = device.limits.maxTextureDimension2D;
        const atlas = (this._atlas ??= new Atlas(
            this._gpu,
            Math.min(ATLAS_SIZE, maxSize),
            ATLAS_PAGES,
        ));

        // with a transparent pixel around them, so that the pixels next to them aren't blended in their edges
        const region =
            this._isolate_drawings && kind !== "text"
                ? null
                : atlas.allocate(pixelsWidth + 2, pixelsHeight + 2);
        let image: GPUImage;
        let x = 0;
        let y = 0;

        if (region !== null) {
            const ctx = atlas.paint(region);

            image = region.page.image;
            x = region.x + 1;
            y = region.y + 1;

            try {
                paint(ctx, x, y);
            } catch (error) {
                atlas.free(region);
                throw error;
            } finally {
                ctx.restore();
            }

            if (!keep) {
                this._transient.push(region);
            }
        } else {
            // Leave a transparent column and row when the device limit allows it.
            const width = Math.min(maxSize, pixelsWidth + 1);
            const height = Math.min(maxSize, pixelsHeight + 1);
            image = keep
                ? this._takeImage(width, height, maxSize)
                : this._scratchImage(width, height);

            const ctx = this._gpu.scratch();
            const canvas = ctx.canvas;

            canvas.width = width;
            canvas.height = height;
            paint(ctx, 0, 0);
            if (!this._gpu.uploadCanvas(canvas, image, width, height)) {
                // Never draw or cache stale pixels from a previously used texture.
                if (keep) {
                    this._free.push({ image, frame: this._frame });
                }
                return null;
            }
            if (this.frameStats) this.frameStats.textureUploads++;
        }

        return {
            image,
            region,
            u0: x / image.width,
            v0: y / image.height,
            u1: (x + pixelsWidth) / image.width,
            v1: (y + pixelsHeight) / image.height,
        };
    }

    /**
     * Get a texture of at least the given size for the next `draw2D()` function of this frame that doesn't fit in the
     * atlas (each one is drawn on its own, as they're all drawn at the end of the frame).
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

    /**
     * Get a texture of at least the given size, for a text or a `Drawing2D` to keep that doesn't fit in the atlas: the
     * smallest free one that fits (if it's not much bigger), or a new one (a bit bigger, to be reused by others).
     *
     * @param maxSize The textures' biggest width and height.
     */
    protected _takeImage(width: number, height: number, maxSize: number) {
        const roundedWidth = Math.min(maxSize, Math.ceil(width / 32) * 32);
        const roundedHeight = Math.min(maxSize, Math.ceil(height / 32) * 32);
        const free = this._free;
        let best = -1;
        let bestArea = Infinity;

        for (let a = 0; a < free.length; a++) {
            const image = free[a].image;
            const area = image.width * image.height;

            if (
                image.width >= width &&
                image.height >= height &&
                area <= roundedWidth * roundedHeight * 4 &&
                area < bestArea
            ) {
                best = a;
                bestArea = area;
            }
        }

        if (best !== -1) {
            return free.splice(best, 1)[0].image;
        }

        return this._gpu.createImage(roundedWidth, roundedHeight);
    }

    protected _releaseRetired() {
        for (const texture of this._retired) {
            texture.destroy();
        }
        this._retired.length = 0;
    }

    /**
     * Free the parts of the atlas of the `draw2D()` functions of this frame.
     */
    protected _freeTransient() {
        for (const region of this._transient) {
            this._atlas?.free(region);
        }

        this._transient.length = 0;
    }

    /**
     * Free the atlas parts and textures of the texts and `Drawing2D`s that weren't drawn in this frame (and of the
     * `draw2D()` functions), for the next ones, and destroy the free textures that weren't reused for a while (and the
     * textures of the `GPUDrawing`s that weren't drawn for a while).
     */
    protected _release() {
        const frame = this._frame;

        this._freeTransient();

        for (const [key, raster] of this._kept) {
            if (raster.frame !== frame) {
                this._kept.delete(key);

                if (raster.region !== null) {
                    this._atlas?.free(raster.region);
                } else {
                    this._free.push({ image: raster.image, frame });
                }
            }
        }

        for (const [drawing, target] of this._gpu_targets) {
            if (frame - target.frame >= FREE_FRAMES) {
                target.image.texture.destroy();
                this._gpu_targets.delete(drawing);
            }
        }

        this._free = this._free.filter((free) => {
            if (frame - free.frame < FREE_FRAMES) {
                return true;
            }

            free.image.texture.destroy();
            return false;
        });
    }
}
