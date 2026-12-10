// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { WebGPUBackend } from "./webgpu_backend";
import { WebGPURenderer } from "./webgpu_renderer";
import { VERTEX_SIZE } from "./quad_batch";
import {
    createFakeDevice,
    createFakeGPUContext,
    stubNavigatorGPU,
} from "../../../tests/fake_gpu";

/**
 * A 2d context that records the calls to its methods (in its `calls`). It gives the colors back as they're set, and
 * measures 10 pixels per character (8 above the baseline, 2 below).
 */
function fake2DContext(canvas: HTMLCanvasElement) {
    const values: Record<string | symbol, unknown> = {
        canvas,
        calls: [] as unknown[][],
        fillStyle: "#000000",
    };

    return new Proxy(values, {
        get(target, property) {
            if (property in target) {
                return target[property];
            }

            if (property === "measureText") {
                return (text: string) => ({
                    width: text.length * 10,
                    actualBoundingBoxLeft: 0,
                    actualBoundingBoxRight: text.length * 10,
                    actualBoundingBoxAscent: 8,
                    actualBoundingBoxDescent: 2,
                });
            }

            return (...args: unknown[]) =>
                (target.calls as unknown[][]).push([property, ...args]);
        },
        set(target, property, value) {
            target[property] = value;
            return true;
        },
    });
}

/**
 * An image that says it's loaded, with the given size (jsdom doesn't load them).
 */
function loadedImage(width: number, height: number, src = "ship.png") {
    const image = new Image();

    image.src = src;
    Object.defineProperties(image, {
        complete: { value: true },
        naturalWidth: { value: width },
        naturalHeight: { value: height },
    });

    return image;
}

let fake: ReturnType<typeof createFakeDevice>;
let gpu: WebGPUBackend;
let canvas: HTMLCanvasElement;
let context: ReturnType<typeof createFakeGPUContext>;
let renderer: WebGPURenderer;

/**
 * The vertices of the last frame, a quad (4 vertices) at a time.
 */
function drawnQuads() {
    const call = fake.device.queue.writeBuffer.mock.calls
        .filter((args: unknown[]) => args[2] instanceof ArrayBuffer)
        .pop() as unknown[];
    const floats = new Float32Array(
        call[2] as ArrayBuffer,
        0,
        (call[4] as number) / 4,
    );
    const uints = new Uint32Array(floats.buffer, 0, floats.length);
    const values = VERTEX_SIZE / 4;
    const quads = [];

    for (let quad = 0; quad < floats.length / (values * 4); quad++) {
        const corners = [];

        for (let corner = 0; corner < 4; corner++) {
            const index = (quad * 4 + corner) * values;

            corners.push({
                x: floats[index],
                y: floats[index + 1],
                u: floats[index + 2],
                v: floats[index + 3],
                alpha: uints[index + 4] >>> 24,
                local: floats[index + 5],
                circle: uints[index + 7],
            });
        }

        quads.push(corners);
    }

    return quads;
}

/**
 * The rectangle a quad covers (its top-left and bottom-right corners).
 */
function bounds(quad: { x: number; y: number }[]) {
    return [quad[0].x, quad[0].y, quad[2].x, quad[2].y];
}

beforeEach(function () {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        function (this: HTMLCanvasElement) {
            return fake2DContext(this) as any;
        },
    );

    fake = createFakeDevice();
    gpu = new WebGPUBackend(fake.device as unknown as GPUDevice, "bgra8unorm");
    canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 100;
    context = createFakeGPUContext(canvas);
    // only this canvas (a spy on it would change the one of all the canvases)
    canvas.getContext = (() => context) as any;
    renderer = new WebGPURenderer(canvas, gpu);
});

afterEach(function () {
    vi.restoreAllMocks();
});

describe("WebGPURenderer", function () {
    test("throws without a webgpu context", function () {
        const other = document.createElement("canvas");

        other.getContext = () => null;

        expect(() => new WebGPURenderer(other, gpu)).toThrow(
            "Unable to create WebGPU canvas context.",
        );
    });

    test("configures the canvas with the device, and lets the page show through", function () {
        expect(renderer.type).toBe("webgpu");
        expect(context.configure).toHaveBeenCalledWith({
            device: fake.device,
            format: "bgra8unorm",
            alphaMode: "premultiplied",
        });
    });

    test("a frame's quads go in one buffer, with a draw call for each change of texture", function () {
        const image = loadedImage(40, 20);

        renderer.beginFrame();
        renderer.fillRect(0, 0, 10, 10, "#ff0000");
        renderer.drawImage(image, 0, 0, 40, 20, 0, 0, 40, 20);
        renderer.drawImage(image, 0, 0, 40, 20, 50, 0, 40, 20);
        renderer.fillRect(0, 0, 10, 10, "#00ff00");
        renderer.endFrame();

        const uniforms = fake.device.queue.writeBuffer.mock.calls[0];

        expect(Array.from(uniforms[2] as Float32Array)).toEqual([
            200, 100, 0, 0,
        ]);
        expect(drawnQuads()).toHaveLength(4);
        expect(fake.pass.drawIndexed.mock.calls).toEqual([
            [6, 1, 0],
            [12, 1, 6],
            [6, 1, 18],
        ]);
        expect(fake.device.queue.submit).toHaveBeenCalledTimes(1);
    });

    test("a frame without quads still clears the canvas", function () {
        renderer.beginFrame();
        renderer.endFrame();

        expect(fake.pass.drawIndexed).not.toHaveBeenCalled();
        expect(fake.pass.end).toHaveBeenCalledTimes(1);
        expect(fake.device.queue.submit).toHaveBeenCalledTimes(1);
    });

    test("the shapes are placed with the coordinate system, which save() and restore() keep", function () {
        renderer.beginFrame();
        renderer.save();
        renderer.translate(100, 50);
        renderer.scale(2, 3);
        renderer.fillRect(0, 0, 10, 10, "#ff0000");
        renderer.save();
        renderer.rotate(Math.PI / 2);
        renderer.fillRect(0, 0, 10, 10, "#ff0000");
        renderer.restore();
        renderer.fillRect(0, 0, 10, 10, "#ff0000");
        renderer.restore();
        renderer.restore(); // one too many does nothing
        renderer.fillRect(0, 0, 10, 10, "#ff0000");
        renderer.endFrame();

        const [scaled, turned, again, back] = drawnQuads();

        expect(bounds(scaled)).toEqual([100, 50, 120, 80]);
        // (10, 10) turned a quarter clockwise is (-10, 10), then scaled (-20, 30) and moved
        expect(turned[2].x).toBeCloseTo(80);
        expect(turned[2].y).toBeCloseTo(80);
        expect(bounds(again)).toEqual([100, 50, 120, 80]);
        expect(bounds(back)).toEqual([0, 0, 10, 10]);
    });

    test("the opacity multiplies, and a value outside 0 to 1 is ignored (like the 2d context's globalAlpha)", function () {
        renderer.beginFrame();
        renderer.multiplyOpacity(0.5);
        renderer.fillRect(0, 0, 1, 1, "#ff0000");
        renderer.multiplyOpacity(4);
        renderer.fillRect(0, 0, 1, 1, "#ff0000");
        renderer.multiplyOpacity(0.5);
        renderer.fillRect(0, 0, 1, 1, "rgba(255, 0, 0, 0.5)");
        renderer.endFrame();

        expect(drawnQuads().map((quad) => quad[0].alpha)).toEqual([
            128, 128, 32,
        ]);
    });

    test("an outline is 4 rectangles, centered on the edges (2 when it's too short for the sides)", function () {
        renderer.beginFrame();
        renderer.strokeRect(10, 20, 30, 40, "#000000", 2);
        renderer.strokeRect(0, 0, 30, 1, "#000000");
        renderer.endFrame();

        expect(drawnQuads().map(bounds)).toEqual([
            [9, 19, 41, 21],
            [9, 59, 41, 61],
            [9, 21, 11, 59],
            [39, 21, 41, 59],
            [-0.5, -0.5, 30.5, 0.5],
            [-0.5, 0.5, 30.5, 1.5],
        ]);
    });

    test("a circle is a quad a pixel bigger, marked as a circle (none without a radius)", function () {
        renderer.beginFrame();
        renderer.fillCircle(50, 50, 10, "#0000ff");
        renderer.fillCircle(50, 50, 0, "#0000ff");
        renderer.endFrame();

        const quads = drawnQuads();

        expect(quads).toHaveLength(1);
        expect(bounds(quads[0])).toEqual([39, 39, 61, 61]);
        expect(quads[0][2].local).toBeCloseTo(1.1);
        expect(quads[0][0].circle).toBe(1);
    });

    test("an image is uploaded once, and drawn from the part of it that's asked for", function () {
        const image = loadedImage(40, 20);

        for (let frame = 0; frame < 2; frame++) {
            renderer.beginFrame();
            renderer.drawImage(image, 10, 5, 20, 10, 0, 0, 20, 10);
            renderer.endFrame();
        }

        const quad = drawnQuads()[0];

        expect(
            fake.device.queue.copyExternalImageToTexture,
        ).toHaveBeenCalledTimes(1);
        expect([quad[0].u, quad[0].v, quad[2].u, quad[2].v]).toEqual([
            0.25, 0.25, 0.75, 0.75,
        ]);
    });

    test("an image is uploaded again when its source changes, and a canvas in each frame it's drawn", function () {
        const image = loadedImage(40, 20);
        const source = document.createElement("canvas");
        const upload = fake.device.queue.copyExternalImageToTexture;

        source.width = 10;
        source.height = 10;

        renderer.beginFrame();
        renderer.drawImage(image, 0, 0, 40, 20, 0, 0, 40, 20);
        renderer.drawImage(source, 0, 0, 10, 10, 0, 0, 10, 10);
        renderer.drawImage(source, 0, 0, 10, 10, 0, 0, 10, 10);
        renderer.endFrame();
        expect(upload).toHaveBeenCalledTimes(2);

        image.src = "other.png";
        renderer.beginFrame();
        renderer.drawImage(image, 0, 0, 40, 20, 0, 0, 40, 20);
        renderer.drawImage(source, 0, 0, 10, 10, 0, 0, 10, 10);
        renderer.endFrame();
        expect(upload).toHaveBeenCalledTimes(4);
    });

    test("an image that isn't loaded isn't drawn, and one that can't be uploaded is skipped from then on", function () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const loading = new Image();
        const blocked = loadedImage(
            10,
            10,
            "https://elsewhere.example/ship.png",
        );

        fake.device.queue.copyExternalImageToTexture.mockImplementationOnce(
            () => {
                throw new Error("SecurityError");
            },
        );

        renderer.beginFrame();
        renderer.drawImage(loading, 0, 0, 1, 1, 0, 0, 1, 1);
        renderer.drawImage(blocked, 0, 0, 10, 10, 0, 0, 10, 10);
        renderer.drawImage(blocked, 0, 0, 10, 10, 0, 0, 10, 10);
        renderer.fillRect(0, 0, 1, 1, "#000000");
        renderer.endFrame();

        expect(drawnQuads()).toHaveLength(1);
        expect(warn).toHaveBeenCalledTimes(1);
    });

    test("draw2D() draws on a 2d context, cut to the box, which is uploaded and drawn where the box is", function () {
        const draw = vi.fn();

        renderer.beginFrame();
        renderer.multiplyOpacity(0.5);
        renderer.draw2D(-10.5, -5, 21, 10, draw);
        renderer.endFrame();

        const scratch = gpu.scratch() as unknown as {
            canvas: HTMLCanvasElement;
            calls: unknown[][];
        };
        const quad = drawnQuads()[0];

        // the same context (compared as it is: the fake answers any method, even the ones of a matcher)
        expect(draw).toHaveBeenCalledTimes(1);
        expect(draw.mock.calls[0][0]).toBe(scratch);
        expect(scratch.calls).toEqual([
            ["translate", 10.5, 5],
            ["beginPath"],
            ["rect", -10.5, -5, 21, 10],
            ["clip"],
            ["beginPath"],
        ]);
        expect(
            fake.device.queue.copyExternalImageToTexture,
        ).toHaveBeenCalledWith(
            { source: scratch.canvas },
            expect.objectContaining({ premultipliedAlpha: true }),
            [21, 10],
        );
        expect(bounds(quad)).toEqual([-10.5, -5, 10.5, 5]);
        expect(quad[0].alpha).toBe(128);
    });

    test("each draw2D() of a frame has its own texture, and they're reused in the next frame", function () {
        const created = () =>
            fake.device.createTexture.mock.calls.filter(
                ([descriptor]) => (descriptor.sampleCount ?? 1) === 1,
            ).length;
        const before = created();

        for (let frame = 0; frame < 2; frame++) {
            renderer.beginFrame();
            renderer.draw2D(0, 0, 10, 10, () => {});
            renderer.draw2D(0, 0, 10, 10, () => {});
            renderer.endFrame();
        }

        expect(created() - before).toBe(2);

        // a bigger box needs a bigger texture
        renderer.beginFrame();
        renderer.draw2D(0, 0, 20, 5, () => {});
        renderer.endFrame();
        expect(created() - before).toBe(3);
        expect(fake.device.createTexture).toHaveBeenLastCalledWith(
            expect.objectContaining({ size: [20, 10] }),
        );
    });

    test("draw2D() of an empty box draws nothing, and of one bigger than a texture warns", function () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        renderer.beginFrame();
        renderer.draw2D(0, 0, 0, 10, () => {});
        renderer.draw2D(0, 0, 10000, 10, () => {});
        renderer.fillRect(0, 0, 1, 1, "#000000");
        renderer.endFrame();

        expect(drawnQuads()).toHaveLength(1);
        expect(warn).toHaveBeenCalledTimes(1);
    });

    test("a text is drawn in the box where its lines are, measured with its font and alignment", function () {
        renderer.beginFrame();
        renderer.drawText(5, 10, ["hi", "", "hello"], {
            font: "20px serif",
            color: "#000000",
            fill: true,
            textAlign: "start",
            textBaseline: "alphabetic",
            lineHeight: 20,
        });
        renderer.drawText(0, 0, ["", ""], {
            font: "20px serif",
            color: "#000000",
            fill: true,
            textAlign: "start",
            textBaseline: "alphabetic",
            lineHeight: 20,
        });
        renderer.endFrame();

        const scratch = gpu.scratch() as unknown as { calls: unknown[][] };
        const quads = drawnQuads();

        // from 2 pixels left of the text, to 2 right of "hello" (50 wide), and from 8 above the first line to 2 below
        // the third one (40 lower), with 2 pixels around
        expect(quads).toHaveLength(1);
        expect(bounds(quads[0])).toEqual([3, 0, 57, 54]);
        expect(scratch.calls.filter((call) => call[0] === "fillText")).toEqual([
            ["fillText", "hi", 5, 10],
            ["fillText", "", 5, 30],
            ["fillText", "hello", 5, 50],
        ]);
    });

    test("a canvas without pixels isn't drawn", function () {
        canvas.width = 0;
        renderer.beginFrame();
        renderer.fillRect(0, 0, 1, 1, "#000000");
        renderer.endFrame();

        expect(fake.device.queue.submit).not.toHaveBeenCalled();
    });

    test("the samples' texture follows the canvas' size", function () {
        const samples = () =>
            fake.device.createTexture.mock.calls.filter(
                ([descriptor]) => descriptor.sampleCount === 4,
            );

        renderer.beginFrame();
        renderer.endFrame();
        renderer.beginFrame();
        renderer.endFrame();
        expect(samples()).toHaveLength(1);

        canvas.width = 300;
        renderer.beginFrame();
        renderer.endFrame();
        expect(samples()).toHaveLength(2);
        expect(samples()[1][0].size).toEqual([300, 100]);
    });

    test("when the device is lost, nothing is drawn until a new one is set up", async function () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const replacement = createFakeDevice();
        let giveDevice: (device: object) => void = () => {};
        const removeGPU = stubNavigatorGPU([
            new Promise((resolve) => {
                giveDevice = resolve;
            }),
        ]);

        try {
            fake.lose();
            await vi.waitFor(() => expect(gpu.device).toBe(null));

            renderer.beginFrame();
            renderer.fillRect(0, 0, 1, 1, "#000000");
            renderer.endFrame();
            expect(fake.device.queue.submit).not.toHaveBeenCalled();

            giveDevice(replacement.device);

            await vi.waitFor(() => expect(gpu.device).toBe(replacement.device));
            expect(gpu.generation).toBe(2);
            expect(warn).toHaveBeenCalledTimes(1);

            renderer.beginFrame();
            renderer.fillRect(0, 0, 1, 1, "#000000");
            renderer.endFrame();

            expect(context.configure).toHaveBeenLastCalledWith(
                expect.objectContaining({ device: replacement.device }),
            );
            expect(replacement.device.queue.submit).toHaveBeenCalledTimes(1);
        } finally {
            removeGPU();
        }
    });

    test("when the device is lost and there's no new one, the canvases stay blank", async function () {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const removeGPU = stubNavigatorGPU([null]);

        try {
            fake.lose();
            await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
            expect(gpu.device).toBe(null);
            expect(() => gpu.createImage(1, 1)).toThrow(
                "The GPU device was lost.",
            );
        } finally {
            removeGPU();
        }
    });

    test("the index buffer grows with the quads (and is shared by the frames)", function () {
        const indexBuffers = () =>
            fake.device.createBuffer.mock.calls.filter(
                ([descriptor]) => descriptor.usage & 0x10,
            );

        renderer.beginFrame();
        renderer.fillRect(0, 0, 1, 1, "#000000");
        renderer.endFrame();
        expect(indexBuffers()).toHaveLength(1);
        expect(indexBuffers()[0][0].size).toBe(1024 * 6 * 4);

        renderer.beginFrame();
        for (let a = 0; a < 3000; a++) {
            renderer.fillRect(0, 0, 1, 1, "#000000");
        }
        renderer.endFrame();
        expect(indexBuffers()).toHaveLength(2);
        expect(indexBuffers()[1][0].size).toBe(4096 * 6 * 4);
    });
});
