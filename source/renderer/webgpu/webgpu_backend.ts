import type { GPUDrawing } from "../gpu_drawing.js";
import { followPageLanguage } from "../page_language.js";
import type { FrameStats, RendererImage } from "../renderer.js";
import { quadIndices, VERTEX_SIZE } from "./quad_batch.js";
import {
    COMPOSITE_SHADER,
    LIGHT_SHADER,
    SHADER,
    DISTORT_SHADER,
    SHOCKWAVE_SHADER,
} from "./shader.js";

// WebGPU's flags (`GPUBufferUsage`, `GPUTextureUsage` and `GPUShaderStage`), which TypeScript doesn't declare
export const BUFFER_USAGE = {
    COPY_DST: 0x8,
    INDEX: 0x10,
    VERTEX: 0x20,
    UNIFORM: 0x40,
};
export const TEXTURE_USAGE = {
    COPY_DST: 0x2,
    TEXTURE_BINDING: 0x4,
    RENDER_ATTACHMENT: 0x10,
};
const SHADER_STAGE = {
    VERTEX: 0x1,
    FRAGMENT: 0x2,
};

// the edges are smoothed with 4 samples per pixel, like the 2d context's antialiasing (which shades a pixel by how
// much of it a shape covers)
export const SAMPLE_COUNT = 4;

// what's drawn goes over what's there, as with the 2d context (the colors are premultiplied by their alpha)
const BLEND: GPUBlendState = {
    color: {
        srcFactor: "one",
        dstFactor: "one-minus-src-alpha",
        operation: "add",
    },
    alpha: {
        srcFactor: "one",
        dstFactor: "one-minus-src-alpha",
        operation: "add",
    },
};

// the lights add up on the light map (its alpha stays the ambient light's, which is 1)
const ADD: GPUBlendState = {
    color: { srcFactor: "one", dstFactor: "one", operation: "add" },
    alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
};

// the format of the light map
export const LIGHT_FORMAT: GPUTextureFormat = "rgba8unorm";

// the size of a light's vertex: its position, its position in the light, its color and its falloff
export const LIGHT_VERTEX_FLOATS = 8;

// the format of the map of how far the shockwaves move each pixel (in x and y, with fractions and below 0)
export const MOVES_FORMAT: GPUTextureFormat = "rg16float";

// the size of a shockwave's vertex: its position, its position from the center (in the coordinate system, and on the
// canvas), and the ring's radius, half its thickness and its strength
export const SHOCKWAVE_VERTEX_FLOATS = 9;

/**
 * A texture on the GPU, ready to draw (with its bind group).
 */
export interface GPUImage {
    texture: GPUTexture;
    bindGroup: GPUBindGroup;
    width: number;
    height: number;
}

interface CachedImage extends GPUImage {
    source: string; // the image's `src`, to upload it again when it changes
    frame: number; // the frame it was uploaded in (a canvas is uploaded again in each frame it's drawn)
}

let BACKEND: Promise<WebGPUBackend | null> | null = null;

/**
 * Ask the browser for a GPU device.
 *
 * @return `null` when it doesn't have WebGPU, or doesn't give a device.
 */
async function requestDevice() {
    const gpu = typeof navigator === "undefined" ? undefined : navigator.gpu;

    if (gpu === undefined) {
        return null;
    }

    try {
        const adapter = await gpu.requestAdapter();

        return adapter === null ? null : await adapter.requestDevice();
    } catch {
        return null;
    }
}

/**
 * What the WebGPU renderers of all the canvases share: the GPU device, the pipeline that draws the quads, and the
 * images uploaded to the GPU.
 *
 * When the device is lost (the GPU's driver restarts, or the browser takes it back), it asks for a new one and sets
 * everything up again with it. The renderers see that the `generation` changed and set themselves up again too, and
 * the images are uploaded again the next time they're drawn.
 */
export class WebGPUBackend {
    device: GPUDevice | null; // `null` while a lost device is being replaced
    onRecoveryFailed?: (info: GPUDeviceLostInfo) => void;
    maxTextureDimension2D!: number; // keep checking canvas resizes during device replacement
    generation = 0; // goes up each time the device is replaced
    readonly format: GPUTextureFormat; // the canvases' format
    frame = 0; // goes up at the start of each canvas' frame

    pipeline!: GPURenderPipeline;
    lightPipeline!: GPURenderPipeline; // draws the lights on the light map
    compositePipeline!: GPURenderPipeline; // multiplies what's drawn by the light map, on the canvas
    uniformLayout!: GPUBindGroupLayout;
    textureLayout!: GPUBindGroupLayout;
    compositeLayout!: GPUBindGroupLayout; // what's drawn, and the light map
    shockwavePipeline!: GPURenderPipeline; // draws the shockwaves on the map of how far the pixels move
    distortPipeline!: GPURenderPipeline; // draws the finished picture through that map, on the canvas
    distortLayout!: GPUBindGroupLayout; // the finished picture, the map, and the sampler
    white!: GPUImage; // a 1 pixel white texture, for what's drawn with a color only

    protected _replacement: Promise<WebGPUBackend | null> | null = null;
    protected _oversized = new WeakSet<object>();
    sampler!: GPUSampler;
    protected _images = new WeakMap<object, CachedImage>();
    protected _failed = new WeakSet<object>(); // the images that can't be uploaded (from another site)
    protected _warned_taint = false;
    protected _drawings = new WeakSet<GPUDrawing>(); // the `GPUDrawing`s set up with the current device
    protected _indices: GPUBuffer | null = null;
    protected _index_quads = 0; // how many quads the indices are for
    protected _scratch: CanvasRenderingContext2D | null = null;

    /**
     * The backend, with a device from the browser the first time.
     *
     * @return `null` when the browser doesn't have WebGPU, or doesn't give a device.
     */
    static async get(): Promise<WebGPUBackend | null> {
        if (BACKEND === null) {
            BACKEND = requestDevice()
                .then((device) => {
                    if (device === null) {
                        BACKEND = null; // try again next time

                        return null;
                    }

                    return new WebGPUBackend(
                        device,
                        navigator.gpu.getPreferredCanvasFormat(),
                    );
                })
                .catch((error) => {
                    BACKEND = null;
                    throw error;
                });
        }

        const gpu = await BACKEND;
        return gpu !== null && gpu.device === null ? gpu._replaceDevice() : gpu;
    }

    constructor(device: GPUDevice, format: GPUTextureFormat) {
        this.device = device;
        this.format = format;
        this._setUp(device);
    }

    /**
     * Create what's drawn with, on the given device.
     */
    protected _setUp(device: GPUDevice) {
        const module = device.createShaderModule({ code: SHADER });

        this.device = device;
        this.maxTextureDimension2D = device.limits.maxTextureDimension2D;
        this.generation++;
        this._images = new WeakMap();
        this._drawings = new WeakSet();
        this._indices = null;
        this._index_quads = 0;

        this.uniformLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: SHADER_STAGE.VERTEX,
                    buffer: { type: "uniform" },
                },
            ],
        });
        this.textureLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: SHADER_STAGE.FRAGMENT,
                    texture: {},
                },
                {
                    binding: 1,
                    visibility: SHADER_STAGE.FRAGMENT,
                    sampler: {},
                },
            ],
        });
        this.pipeline = device.createRenderPipeline({
            layout: device.createPipelineLayout({
                bindGroupLayouts: [this.uniformLayout, this.textureLayout],
            }),
            vertex: {
                module,
                entryPoint: "vertexMain",
                buffers: [
                    {
                        arrayStride: VERTEX_SIZE,
                        attributes: [
                            {
                                shaderLocation: 0,
                                offset: 0,
                                format: "float32x2",
                            },
                            {
                                shaderLocation: 1,
                                offset: 8,
                                format: "float32x2",
                            },
                            {
                                shaderLocation: 2,
                                offset: 16,
                                format: "unorm8x4",
                            },
                            {
                                shaderLocation: 3,
                                offset: 20,
                                format: "float32x2",
                            },
                            {
                                shaderLocation: 4,
                                offset: 28,
                                format: "float32",
                            },
                        ],
                    },
                ],
            },
            fragment: {
                module,
                entryPoint: "fragmentMain",
                targets: [{ format: this.format, blend: BLEND }],
            },
            primitive: { topology: "triangle-list" },
            multisample: { count: SAMPLE_COUNT },
        });

        this._setUpLights(device);
        this._setUpShockwaves(device);

        // the images are smoothed when they're scaled, like with the 2d context's `imageSmoothingEnabled`
        this.sampler = device.createSampler({
            magFilter: "linear",
            minFilter: "linear",
        });

        this.white = this.createImage(1, 1);
        device.queue.writeTexture(
            { texture: this.white.texture },
            new Uint8Array([255, 255, 255, 255]),
            { bytesPerRow: 4 },
            [1, 1],
        );

        device.lost.then((info) => this._lost(device, info));
    }

    /**
     * Create the pipelines that light the canvases.
     */
    protected _setUpLights(device: GPUDevice) {
        const lights = device.createShaderModule({ code: LIGHT_SHADER });
        const composite = device.createShaderModule({
            code: COMPOSITE_SHADER,
        });

        this.lightPipeline = device.createRenderPipeline({
            layout: device.createPipelineLayout({
                bindGroupLayouts: [this.uniformLayout],
            }),
            vertex: {
                module: lights,
                entryPoint: "lightVertex",
                buffers: [
                    {
                        arrayStride: LIGHT_VERTEX_FLOATS * 4,
                        attributes: [
                            {
                                shaderLocation: 0,
                                offset: 0,
                                format: "float32x2",
                            },
                            {
                                shaderLocation: 1,
                                offset: 8,
                                format: "float32x2",
                            },
                            {
                                shaderLocation: 2,
                                offset: 16,
                                format: "float32x3",
                            },
                            {
                                shaderLocation: 3,
                                offset: 28,
                                format: "float32",
                            },
                        ],
                    },
                ],
            },
            fragment: {
                module: lights,
                entryPoint: "lightFragment",
                targets: [{ format: LIGHT_FORMAT, blend: ADD }],
            },
            primitive: { topology: "triangle-list" },
        });
        this.compositeLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: SHADER_STAGE.FRAGMENT,
                    texture: {},
                },
                {
                    binding: 1,
                    visibility: SHADER_STAGE.FRAGMENT,
                    texture: {},
                },
            ],
        });
        this.compositePipeline = device.createRenderPipeline({
            layout: device.createPipelineLayout({
                bindGroupLayouts: [this.compositeLayout],
            }),
            vertex: { module: composite, entryPoint: "coverVertex" },
            fragment: {
                module: composite,
                entryPoint: "compositeFragment",
                targets: [{ format: this.format }],
            },
            primitive: { topology: "triangle-list" },
        });
    }

    /**
     * Create the pipelines that bend the finished picture.
     */
    protected _setUpShockwaves(device: GPUDevice) {
        const waves = device.createShaderModule({ code: SHOCKWAVE_SHADER });
        const distort = device.createShaderModule({ code: DISTORT_SHADER });

        this.shockwavePipeline = device.createRenderPipeline({
            layout: device.createPipelineLayout({
                bindGroupLayouts: [this.uniformLayout],
            }),
            vertex: {
                module: waves,
                entryPoint: "waveVertex",
                buffers: [
                    {
                        arrayStride: SHOCKWAVE_VERTEX_FLOATS * 4,
                        attributes: [
                            {
                                shaderLocation: 0,
                                offset: 0,
                                format: "float32x2",
                            },
                            {
                                shaderLocation: 1,
                                offset: 8,
                                format: "float32x2",
                            },
                            {
                                shaderLocation: 2,
                                offset: 16,
                                format: "float32x2",
                            },
                            {
                                shaderLocation: 3,
                                offset: 24,
                                format: "float32x3",
                            },
                        ],
                    },
                ],
            },
            fragment: {
                module: waves,
                entryPoint: "waveFragment",
                targets: [{ format: MOVES_FORMAT, blend: ADD }],
            },
            primitive: { topology: "triangle-list" },
        });
        this.distortLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: SHADER_STAGE.FRAGMENT,
                    texture: {},
                },
                {
                    binding: 1,
                    visibility: SHADER_STAGE.FRAGMENT,
                    texture: {},
                },
                {
                    binding: 2,
                    visibility: SHADER_STAGE.FRAGMENT,
                    sampler: {},
                },
            ],
        });
        this.distortPipeline = device.createRenderPipeline({
            layout: device.createPipelineLayout({
                bindGroupLayouts: [this.distortLayout],
            }),
            vertex: { module: distort, entryPoint: "coverVertex" },
            fragment: {
                module: distort,
                entryPoint: "distortFragment",
                targets: [{ format: this.format }],
            },
            primitive: { topology: "triangle-list" },
        });
    }

    /**
     * Ask for a new device when the current one is lost.
     */
    protected async _lost(device: GPUDevice, info: GPUDeviceLostInfo) {
        if (device !== this.device) {
            return;
        }

        this.device = null;
        // A replacement can arrive already lost. Let the pending request report that failure once.
        if (this._replacement) return;

        console.warn(
            `The GPU device was lost (${info.message || info.reason}), asking for a new one.`,
        );

        if ((await this._replaceDevice()) === null) {
            console.error(
                "Couldn't replace the lost GPU device. The next Game.init() can try again.",
            );
            this.onRecoveryFailed?.(info);
        }
    }

    // A new game waits for an ongoing replacement. After a failure the next request
    // can try again, sharing the new device with any previously created canvases.
    protected _replaceDevice() {
        return (this._replacement ??= requestDevice()
            .then((device) => {
                if (device === null) {
                    return null;
                }
                this._setUp(device);
                return this;
            })
            .catch((error) => {
                this.device = null;
                console.warn("WebGPU setup failed.", error);
                return null;
            })
            .then((backend) => {
                this._replacement = null;
                return this.device === null ? null : backend;
            }));
    }

    /**
     * Start a canvas' frame (the canvases are uploaded again in the next frame they're drawn in).
     */
    nextFrame() {
        this.frame++;
    }

    /**
     * Create an empty texture, ready to draw.
     */
    createImage(width: number, height: number): GPUImage {
        const device = this._device();
        const texture = device.createTexture({
            size: [width, height],
            format: "rgba8unorm",
            usage:
                TEXTURE_USAGE.TEXTURE_BINDING |
                TEXTURE_USAGE.COPY_DST |
                TEXTURE_USAGE.RENDER_ATTACHMENT,
        });
        const bindGroup = device.createBindGroup({
            layout: this.textureLayout,
            entries: [
                { binding: 0, resource: texture.createView() },
                { binding: 1, resource: this.sampler },
            ],
        });

        return { texture, bindGroup, width, height };
    }

    /**
     * Copy an image (or a canvas) to a texture, or a part of it to the same part of the texture (premultiplied by its
     * alpha).
     *
     * @param width The width to copy (the texture's by default), at most the image's.
     * @param height The height to copy (the texture's by default), at most the image's.
     * @param x Where the part to copy starts, in the image and in the texture.
     * @param y Where the part to copy starts, in the image and in the texture.
     */
    upload(
        source: GPUCopyExternalImageSource,
        image: GPUImage,
        width = image.width,
        height = image.height,
        x = 0,
        y = 0,
    ) {
        this._device().queue.copyExternalImageToTexture(
            { source, origin: { x, y } },
            {
                texture: image.texture,
                origin: { x, y },
                premultipliedAlpha: true,
            },
            [width, height],
        );
    }

    /** A draw2D callback can draw a cross-origin image. Only that upload is recoverable here. */
    uploadCanvas(
        source: HTMLCanvasElement,
        image: GPUImage,
        width: number,
        height: number,
        x = 0,
        y = 0,
    ) {
        try {
            this.upload(source, image, width, height, x, y);
            return true;
        } catch (error) {
            if (!(
                error instanceof DOMException && error.name === "SecurityError"
            )) {
                throw error;
            }
            if (!this._warned_taint) {
                console.warn(
                    "WebGPU skipped a draw2D upload. Cross-origin images need CORS.",
                    error,
                );
                this._warned_taint = true;
            }
            return false;
        }
    }

    /**
     * Get an image on the GPU, uploading it the first time (and again when it changes). A canvas is uploaded again in
     * each frame it's drawn in, as what's drawn on it can change.
     *
     * @return `null` while it isn't loaded, or when it can't be uploaded (an image from another site, without CORS).
     */
    image(
        image: RendererImage,
        retired: GPUTexture[],
        stats?: FrameStats | null,
    ): GPUImage | null {
        if (this.device === null || this._failed.has(image)) {
            return null;
        }

        const size = imageSize(image);

        if (size === null) {
            return null;
        }

        // A validation error here would invalidate the entire render pass, including
        // unrelated quads. A canvas can shrink again, so only suppress repeat warnings.
        const limit = this.maxTextureDimension2D;
        if (size.width > limit || size.height > limit) {
            if (!this._oversized.has(image)) {
                this._oversized.add(image);
                console.warn(
                    `WebGPU skipped a ${size.width}×${size.height} image. The texture limit is ${limit} pixels per side.`,
                );
            }
            return null;
        }

        const source = image instanceof HTMLImageElement ? image.src : "";
        const isCanvas = !(
            image instanceof HTMLImageElement ||
            (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap)
        );
        let cached = this._images.get(image);

        if (
            cached !== undefined &&
            cached.width === size.width &&
            cached.height === size.height &&
            cached.source === source &&
            (!isCanvas || cached.frame === this.frame)
        ) {
            return cached;
        }

        if (
            cached === undefined ||
            cached.width !== size.width ||
            cached.height !== size.height ||
            cached.source !== source
        ) {
            // Earlier quads can still reference this texture until the frame is submitted.
            if (cached !== undefined) {
                retired.push(cached.texture);
            }
            cached = {
                ...this.createImage(size.width, size.height),
                source,
                frame: this.frame,
            };
            this._images.set(image, cached);
        }

        try {
            this.upload(image, cached);
            if (stats) stats.textureUploads++;
        } catch (error) {
            this._failed.add(image);
            this._images.delete(image);
            cached.texture.destroy();
            console.warn(
                "An image can't be drawn with WebGPU, so it's skipped (an image from another site needs CORS: its server has to allow it, and the image `crossOrigin = \"anonymous\"`).",
                image,
                error,
            );

            return null;
        }

        cached.source = source;
        cached.frame = this.frame;

        return cached;
    }

    /**
     * Set up a `GPUDrawing` with the current device, the first time it's rendered with it (it's set up again when
     * `setUp()` throws).
     */
    setUpDrawing(drawing: GPUDrawing) {
        if (!this._drawings.has(drawing)) {
            drawing.setUp(this._device());
            this._drawings.add(drawing);
        }
    }

    /**
     * Get the indices of the quads' triangles, for at least the given number of quads.
     */
    indices(quadCount: number) {
        if (this._indices === null || quadCount > this._index_quads) {
            let quads = Math.max(1024, this._index_quads);

            while (quads < quadCount) {
                quads *= 2;
            }

            const device = this._device();
            const indices = quadIndices(quads);

            this._indices?.destroy();
            this._indices = device.createBuffer({
                size: indices.byteLength,
                usage: BUFFER_USAGE.INDEX | BUFFER_USAGE.COPY_DST,
            });
            device.queue.writeBuffer(this._indices, 0, indices);
            this._index_quads = quads;
        }

        return this._indices;
    }

    /**
     * A 2d context to draw text and `draw2D()` on, before they're uploaded (the same one for all the canvases).
     */
    scratch() {
        if (this._scratch === null) {
            const ctx = document.createElement("canvas").getContext("2d");

            if (ctx === null) {
                throw new Error("Unable to create 2D canvas context.");
            }

            this._scratch = ctx;
        }

        followPageLanguage(this._scratch.canvas);

        return this._scratch;
    }

    protected _device() {
        if (this.device === null) {
            throw new Error("The GPU device was lost.");
        }

        return this.device;
    }
}

/**
 * @return The size of an image, in its pixels, or `null` while it isn't loaded (or has no pixels).
 */
function imageSize(image: RendererImage) {
    let width;
    let height;

    if (image instanceof HTMLImageElement) {
        if (!image.complete) {
            return null;
        }

        width = image.naturalWidth;
        height = image.naturalHeight;
    } else {
        width = image.width;
        height = image.height;
    }

    return width > 0 && height > 0 ? { width, height } : null;
}
