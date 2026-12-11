import { vi } from "vitest";

/**
 * A pretend GPU device, which records what's done with it (jsdom has no WebGPU). Its objects are plain objects, with
 * the properties the engine reads (a texture's size, a buffer's size).
 */
export function createFakeDevice() {
    let loseDevice: (info: {
        reason: string;
        message: string;
    }) => void = () => {};

    const pass = {
        setPipeline: vi.fn(),
        setBindGroup: vi.fn(),
        setVertexBuffer: vi.fn(),
        setIndexBuffer: vi.fn(),
        drawIndexed: vi.fn(),
        draw: vi.fn(),
        end: vi.fn(),
    };
    const device = {
        limits: { maxTextureDimension2D: 8192 },
        lost: new Promise((resolve) => {
            loseDevice = resolve;
        }),
        createShaderModule: vi.fn(() => ({})),
        createBindGroupLayout: vi.fn(() => ({})),
        createPipelineLayout: vi.fn(() => ({})),
        createRenderPipeline: vi.fn(() => ({ pipeline: true })),
        createSampler: vi.fn(() => ({})),
        createTexture: vi.fn(
            (descriptor: { size: number[]; sampleCount?: number }) => ({
                width: descriptor.size[0],
                height: descriptor.size[1],
                sampleCount: descriptor.sampleCount ?? 1,
                createView: () => ({}),
                destroy: vi.fn(),
            }),
        ),
        createBindGroup: vi.fn((descriptor: object) => ({ ...descriptor })),
        createBuffer: vi.fn((descriptor: { size: number; usage: number }) => ({
            size: descriptor.size,
            usage: descriptor.usage,
            destroy: vi.fn(),
        })),
        createCommandEncoder: vi.fn(() => ({
            beginRenderPass: vi.fn(() => pass),
            finish: vi.fn(() => ({})),
        })),
        queue: {
            writeBuffer: vi.fn(),
            writeTexture: vi.fn(),
            copyExternalImageToTexture: vi.fn(),
            submit: vi.fn(),
        },
    };

    return {
        device,
        pass,
        /**
         * Lose the device (as when the GPU's driver restarts).
         */
        lose() {
            loseDevice({ reason: "unknown", message: "the driver restarted" });
        },
    };
}

/**
 * A pretend `webgpu` context of a canvas, which gives a texture of the canvas' size.
 */
export function createFakeGPUContext(canvas: HTMLCanvasElement) {
    return {
        configure: vi.fn(),
        getCurrentTexture: vi.fn(() => ({
            width: canvas.width,
            height: canvas.height,
            createView: () => ({}),
        })),
    };
}

/**
 * Give the browser a pretend WebGPU (`navigator.gpu`), whose adapter gives the next of the given devices each time
 * (or no adapter, with `null`). A promise gives it once it resolves.
 *
 * @return A function that takes it out.
 */
export function stubNavigatorGPU(
    devices: (object | null | Promise<object | null>)[],
) {
    const queue = devices.slice();

    Object.defineProperty(navigator, "gpu", {
        configurable: true,
        value: {
            getPreferredCanvasFormat: () => "bgra8unorm",
            requestAdapter: vi.fn(async () => {
                const device = (await queue.shift()) ?? null;

                return device === null
                    ? null
                    : { requestDevice: async () => device };
            }),
        },
    });

    return function () {
        delete (navigator as unknown as { gpu?: unknown }).gpu;
    };
}
