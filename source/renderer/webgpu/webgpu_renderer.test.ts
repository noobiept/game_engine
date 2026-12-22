// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { WebGPUBackend } from "./webgpu_backend";
import { WebGPURenderer } from "./webgpu_renderer";
import { VERTEX_SIZE } from "./quad_batch";
import { Drawing2D } from "../drawing_2d";
import { GPUDrawing, type GPUDrawingTarget } from "../gpu_drawing";
import type { TextStyle } from "../renderer";
import {
    createFakeDevice,
    createFakeGPUContext,
    stubNavigatorGPU,
} from "../../../tests/fake_gpu";

/**
 * A 2d context that records the calls to its methods (in its `calls`). It gives the colors back as they're set, and
 * measures 10 pixels per character (8 above the baseline, 2 below), from its `textAlign`.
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
                return (text: string) => {
                    const width = text.length * 10;
                    const align = target.textAlign;
                    const left =
                        align === "right"
                            ? width
                            : align === "center"
                              ? width / 2
                              : 0;

                    return {
                        width,
                        actualBoundingBoxLeft: left,
                        actualBoundingBoxRight: width - left,
                        actualBoundingBoxAscent: 8,
                        actualBoundingBoxDescent: 2,
                    };
                };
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

const STYLE: TextStyle = {
    font: "20px serif",
    color: "#000000",
    fill: true,
    textAlign: "start",
    textBaseline: "alphabetic",
    lineHeight: 20,
};

type FakeContext = {
    globalAlpha?: number;
    canvas: HTMLCanvasElement;
    calls: unknown[][];
    textAlign?: CanvasTextAlign;
};

let contexts: FakeContext[]; // every 2d context made in a test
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
                inner: floats[index + 7],
            });
        }

        quads.push(corners);
    }

    return quads;
}

/**
 * The 2d context that the texts are measured with, and that what's too big for the atlas is drawn with.
 */
function scratch() {
    return gpu.scratch() as unknown as FakeContext;
}

/**
 * If the atlas has a page (made with the first text or drawing).
 */
function hasPage() {
    return contexts.some((ctx) => ctx.canvas.width === 1024);
}

/**
 * The 2d context of the atlas' first page.
 */
function page() {
    const ctx = contexts.find((ctx) => ctx.canvas.width === 1024);

    if (ctx === undefined) {
        throw new Error("The atlas has no page.");
    }

    return ctx;
}

/**
 * The calls to a method of the 2d contexts.
 */
function calls(method: string) {
    return contexts
        .flatMap((ctx) => ctx.calls)
        .filter((call) => call[0] === method);
}

/**
 * The copies of the atlas' pages to the GPU.
 */
function atlasCopies() {
    return fake.device.queue.copyExternalImageToTexture.mock.calls.filter(
        ([source]) =>
            (source as { source: HTMLCanvasElement }).source.width === 1024,
    );
}

/**
 * How many textures were made (not counting the samples').
 */
function textures() {
    return fake.device.createTexture.mock.calls.filter(
        ([descriptor]) => (descriptor.sampleCount ?? 1) === 1,
    ).length;
}

/**
 * The rectangle a quad covers (its top-left and bottom-right corners).
 */
function bounds(quad: { x: number; y: number }[]) {
    return [quad[0].x, quad[0].y, quad[2].x, quad[2].y];
}

beforeEach(function () {
    contexts = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        function (this: HTMLCanvasElement) {
            const ctx = fake2DContext(this);

            contexts.push(ctx as unknown as FakeContext);
            return ctx as any;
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

    test("an outline uses four disjoint rectangles or one when the stroke fills it", function () {
        renderer.beginFrame();
        renderer.strokeRect(10, 20, 30, 40, "#000000", 2);
        renderer.strokeRect(0, 0, 30, 1, "#000000");
        renderer.endFrame();

        expect(drawnQuads().map(bounds)).toEqual([
            [9, 19, 41, 21],
            [9, 59, 41, 61],
            [9, 21, 11, 59],
            [39, 21, 41, 59],
            [-0.5, -0.5, 30.5, 1.5],
        ]);
    });

    test("thick, reversed and zero-size outlines cover each point once", function () {
        renderer.beginFrame();
        const color = "rgba(255,0,0,0.5)";
        renderer.strokeRect(8, 8, 24, 4, color, 12);
        renderer.strokeRect(48, 8, 4, 24, color, 12);
        renderer.strokeRect(32, 48, -24, -20, color, 4);
        renderer.strokeRect(44, 44, 0, 10, color, 4);
        renderer.strokeRect(8, 58, 24, 0, color, 4);
        renderer.strokeRect(56, 56, 0, 0, color, 4);
        renderer.endFrame();

        expect(drawnQuads().map(bounds)).toEqual([
            [2, 2, 38, 18],
            [42, 2, 58, 38],
            [6, 26, 34, 30],
            [6, 46, 34, 50],
            [6, 30, 10, 46],
            [30, 30, 34, 46],
            [42, 44, 46, 54],
            [8, 56, 32, 60],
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
        expect(quads[0][0].inner).toBe(0);
    });

    test("rings batch with disks and rectangles, with their hole relative to the outer radius", () => {
        renderer.beginFrame();
        renderer.strokeCircle(50, 50, 10, "#0000ff");
        renderer.strokeCircle(50, 50, 10, "#0000ff", 1.5);
        renderer.strokeCircle(50, 50, 10, "#0000ff", 24);
        renderer.fillCircle(20, 20, 10, "#0000ff");
        renderer.fillRect(10, 20, 30, 40, "#ff0000");
        renderer.endFrame();
        const quads = drawnQuads();
        expect(bounds(quads[0])).toEqual([38.5, 38.5, 61.5, 61.5]);
        expect(quads[0][0].inner).toBeCloseTo(9.5 / 10.5);
        expect(quads[1][0].inner).toBeCloseTo(9.25 / 10.75);
        expect(quads[2][0].inner).toBe(0);
        expect(fake.pass.drawIndexed).toHaveBeenCalledExactlyOnceWith(30, 1, 0);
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

    test("negative image extents grow backwards and clip both axes proportionally", function () {
        const image = loadedImage(40, 20);
        renderer.beginFrame();
        renderer.drawImage(image, 50, 30, -60, -40, 130, 90, -120, -80);
        renderer.drawImage(image, 50, 0, 10, 10, 0, 0, 10, 10); // fully clipped
        renderer.drawImage(image, 0, 0, 0, 10, 0, 0, 10, 10);
        renderer.endFrame();

        const quads = drawnQuads();
        expect(quads).toHaveLength(1);
        expect(bounds(quads[0])).toEqual([30, 30, 110, 70]);
        expect([
            quads[0][0].u,
            quads[0][0].v,
            quads[0][2].u,
            quads[0][2].v,
        ]).toEqual([0, 0, 1, 1]);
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

    test("a rejected standalone drawing is skipped and can be retried", () => {
        const paint = vi.fn();
        const drawing = new Drawing2D(paint);
        const draw = () => {
            renderer.beginFrame();
            renderer.draw2D(0, 0, 600, 10, drawing);
            renderer.endFrame();
        };
        vi.spyOn(console, "warn").mockImplementation(() => {});
        fake.device.queue.copyExternalImageToTexture.mockImplementationOnce(
            () => {
                throw new DOMException("tainted", "SecurityError");
            },
        );
        draw();
        expect(fake.pass.drawIndexed).not.toHaveBeenCalled();
        draw();
        expect(paint).toHaveBeenCalledTimes(2);
        expect(fake.pass.drawIndexed).toHaveBeenCalledTimes(1);
    });

    test("an unexpected atlas upload error still reaches the caller", () => {
        renderer.beginFrame();
        renderer.draw2D(0, 0, 10, 10, () => {});
        fake.device.queue.copyExternalImageToTexture.mockImplementationOnce(
            () => {
                throw new Error("unexpected upload failure");
            },
        );
        expect(() => renderer.endFrame()).toThrow("unexpected upload failure");
    });

    test("a draw2D() function draws on an atlas page with the coordinate system, on the canvas' pixels that its box covers", function () {
        const draw = vi.fn();

        renderer.beginFrame();
        renderer.translate(50.5, 20);
        renderer.scale(2, 2);
        renderer.multiplyOpacity(0.5);
        renderer.draw2D(-10, -5, 20, 10, draw);
        renderer.endFrame();

        const ctx = page();
        const quad = drawnQuads()[0];

        // from (30.5, 10) to (70.5, 30) on the canvas: 41 by 20 pixels, with a transparent one around them
        expect(draw).toHaveBeenCalledTimes(1);
        expect(draw.mock.calls[0][0]).toBe(ctx); // (compared as it is: the fake answers any method, even a matcher's)
        expect(ctx.calls).toEqual([
            ["save"],
            ["clearRect", 0, 0, 43, 22],
            ["beginPath"],
            ["rect", 0, 0, 43, 22],
            ["clip"],
            ["beginPath"],
            ["setTransform", 2, 0, 0, 2, 21.5, 11],
            ["beginPath"],
            ["rect", -10, -5, 20, 10],
            ["clip"],
            ["beginPath"],
            ["restore"],
        ]);
        expect(
            fake.device.queue.copyExternalImageToTexture,
        ).toHaveBeenCalledWith(
            { source: ctx.canvas, origin: { x: 0, y: 0 } },
            expect.objectContaining({
                origin: { x: 0, y: 0 },
                premultipliedAlpha: true,
            }),
            [43, 22],
        );
        expect(bounds(quad)).toEqual([30, 10, 71, 30]);
        expect([quad[0].u, quad[0].v, quad[2].u, quad[2].v]).toEqual([
            1 / 1024,
            1 / 1024,
            42 / 1024,
            21 / 1024,
        ]);
        expect(ctx.globalAlpha).toBe(0.5);
        expect(quad[0].alpha).toBe(255);
    });

    test("a draw2D() function is drawn only in the canvas: turned, cut at its edges, or not at all", function () {
        const draw = vi.fn();

        renderer.beginFrame();
        renderer.draw2D(-50, -50, 100, 100, draw);
        renderer.draw2D(300, 0, 10, 10, draw); // past the right edge
        renderer.draw2D(0, 0, 0, 10, draw); // empty
        renderer.save();
        renderer.translate(100, 50);
        renderer.rotate(Math.PI / 2);
        renderer.draw2D(0, 0, 10, 20, draw);
        renderer.restore();
        renderer.endFrame();

        expect(draw).toHaveBeenCalledTimes(2);
        expect(drawnQuads().map(bounds)).toEqual([
            [0, 0, 50, 50],
            [80, 50, 100, 60],
        ]);
    });

    test("a draw2D() function that throws gives back its part of the atlas, and the context is restored", function () {
        renderer.beginFrame();
        expect(() =>
            renderer.draw2D(0, 0, 10, 10, () => {
                throw new Error("oops");
            }),
        ).toThrow("oops");
        renderer.draw2D(0, 0, 10, 10, () => {});
        renderer.endFrame();

        const ctx = page();

        expect(ctx.calls.filter((call) => call[0] === "restore")).toHaveLength(
            2,
        );
        // the second one is in the same place
        expect(drawnQuads()[0][0].u).toBe(1 / 1024);
    });

    test("the texts and drawings of a frame share an atlas page: it's copied once, and they're drawn with one draw call", function () {
        const drawing = new Drawing2D(() => {});
        const frame = () => {
            renderer.beginFrame();
            renderer.draw2D(0, 0, 10, 10, () => {});
            renderer.drawText(20, 20, ["hi"], STYLE);
            renderer.draw2D(0, 0, 10, 10, drawing);
            renderer.endFrame();
        };

        frame();
        expect(atlasCopies()).toHaveLength(1);
        expect(fake.pass.drawIndexed.mock.calls).toEqual([[18, 1, 0]]);

        // the function is drawn again (in the same place, given back at the end of the frame), the others are kept
        const first = drawnQuads()[0][0].u;

        frame();
        expect(atlasCopies()).toHaveLength(2);
        expect(atlasCopies()[1][2]).toEqual([12, 12]);
        expect(drawnQuads()[0][0].u).toBe(first);
        expect(calls("fillText")).toHaveLength(1);
    });

    test("a draw2D() function too big for the atlas has a texture of its own, reused in the next frame", function () {
        const before = textures();

        canvas.width = 800; // (a box is cut at the canvas' edges)

        for (let frame = 0; frame < 2; frame++) {
            renderer.beginFrame();
            renderer.draw2D(0, 0, 600, 10, () => {});
            renderer.endFrame();
        }

        // the atlas has no page, and the texture has a transparent column and row past the drawing
        expect(textures() - before).toBe(1);
        expect(fake.device.createTexture).toHaveBeenCalledWith(
            expect.objectContaining({ size: [601, 11] }),
        );
        expect(scratch().calls[0]).toEqual(["setTransform", 1, 0, 0, 1, 0, 0]);
        expect(hasPage()).toBe(false);
    });

    test("a Drawing2D is kept in the atlas, until its redraw() (or until it's drawn in another box)", function () {
        const draw = vi.fn();
        const drawing = new Drawing2D(draw);
        const frame = (box = [-10, -10, 20, 20]) => {
            renderer.beginFrame();
            renderer.translate(100, 50);
            renderer.draw2D(box[0], box[1], box[2], box[3], drawing);
            renderer.draw2D(box[0], box[1], box[2], box[3], drawing);
            renderer.endFrame();
        };

        frame();
        expect(draw).toHaveBeenCalledTimes(1);
        expect(draw.mock.calls[0][0]).toBe(page());
        expect(atlasCopies()).toHaveLength(1);
        expect(drawnQuads().map(bounds)).toEqual([
            [90, 40, 110, 60],
            [90, 40, 110, 60],
        ]);
        expect(fake.pass.drawIndexed).toHaveBeenLastCalledWith(12, 1, 0); // both in one draw call

        frame();
        expect(draw).toHaveBeenCalledTimes(1);
        expect(atlasCopies()).toHaveLength(1); // nothing new to copy

        drawing.redraw();
        frame();
        expect(draw).toHaveBeenCalledTimes(2);
        expect(atlasCopies()).toHaveLength(2);

        frame([-20, -10, 40, 20]);
        expect(draw).toHaveBeenCalledTimes(3);
    });

    test("a Drawing2D is reused only for paints at the same opacity", function () {
        const alphas: number[] = [];
        const drawing = new Drawing2D((ctx) => alphas.push(ctx.globalAlpha));

        renderer.beginFrame();
        renderer.draw2D(0, 0, 10, 10, drawing);
        renderer.multiplyOpacity(0.5);
        renderer.draw2D(0, 0, 10, 10, drawing);
        renderer.draw2D(0, 0, 10, 10, drawing);
        renderer.endFrame();

        expect(alphas).toEqual([1, 0.5]);
        expect(drawnQuads().map((quad) => quad[0].alpha)).toEqual([
            255, 255, 255,
        ]);
    });

    test("a Drawing2D is drawn at its scale, and turned like an image (it's not drawn again)", function () {
        const draw = vi.fn();
        const drawing = new Drawing2D(draw);

        renderer.beginFrame();
        renderer.scale(2, 3);
        renderer.draw2D(-10, -10, 20, 20, drawing);
        renderer.endFrame();

        expect(page().calls).toContainEqual([
            "setTransform",
            2,
            0,
            0,
            3,
            21,
            31,
        ]);
        expect(bounds(drawnQuads()[0])).toEqual([-20, -30, 20, 30]);

        // (like an element, which turns and then scales)
        renderer.beginFrame();
        renderer.rotate(Math.PI / 2);
        renderer.scale(2, 3);
        renderer.draw2D(-10, -10, 20, 20, drawing);
        renderer.endFrame();

        const turned = drawnQuads()[0];

        expect(draw).toHaveBeenCalledTimes(1);
        expect(turned[0].x).toBeCloseTo(30); // the top-left corner is at the top-right
        expect(turned[0].y).toBeCloseTo(-20);
    });

    test("a Drawing2D bigger than a texture is drawn with fewer pixels, and one scaled down to nothing isn't drawn", function () {
        const draw = vi.fn();
        const drawing = new Drawing2D(draw);

        renderer.beginFrame();
        renderer.draw2D(0, 0, 10000, 10, drawing);
        renderer.scale(0, 1);
        renderer.draw2D(0, 0, 10, 10, drawing);
        renderer.endFrame();

        const quads = drawnQuads();

        expect(draw).toHaveBeenCalledTimes(1);
        // (both ways, to keep its shape)
        expect(scratch().calls[0]).toEqual([
            "setTransform",
            8191 / 10000,
            0,
            0,
            8191 / 10000,
            0,
            0,
        ]);
        expect(scratch().canvas.width).toBe(8192);
        expect(quads).toHaveLength(1);
        expect(quads[0][2].x).toBeCloseTo(10000);
    });

    test("a text is drawn in the box where its lines are, measured with its font and alignment", function () {
        renderer.beginFrame();
        renderer.drawText(5, 10, ["hi", "", "hello"], STYLE);
        renderer.drawText(0, 0, ["", ""], STYLE);
        renderer.endFrame();

        const quads = drawnQuads();

        // from 2 pixels left of the text, to 2 right of "hello" (50 wide), and from 8 above the first line to 2 below
        // the third one (40 lower), with 2 pixels around
        expect(quads).toHaveLength(1);
        expect(bounds(quads[0])).toEqual([3, 0, 57, 54]);
        expect(page().calls).toContainEqual([
            "setTransform",
            1,
            0,
            0,
            1,
            3,
            11,
        ]);
        expect(calls("fillText")).toEqual([
            ["fillText", "hi", 0, 0],
            ["fillText", "", 0, 20],
            ["fillText", "hello", 0, 40],
        ]);
    });

    test('"start" and "end" follow the page\'s direction (on a right-to-left page, "start" is to the left of the position), and a text is drawn again when it changes', function () {
        const frame = (textAlign: CanvasTextAlign) => {
            renderer.beginFrame();
            renderer.drawText(100, 10, ["hello"], { ...STYLE, textAlign });
            renderer.endFrame();
        };

        try {
            frame("start");
            expect(bounds(drawnQuads()[0])).toEqual([98, 0, 152, 14]);

            document.dir = "rtl";
            frame("start");
            expect(bounds(drawnQuads()[0])).toEqual([48, 0, 102, 14]);
            expect(calls("fillText")).toHaveLength(2);
            expect(page().textAlign).toBe("right");

            frame("end");
            expect(bounds(drawnQuads()[0])).toEqual([98, 0, 152, 14]);
        } finally {
            document.dir = "";
        }
    });

    test("a text is kept while it's drawn (the same text, twice, is drawn once), and drawn again when it changes", function () {
        const texts = () => calls("fillText").length;
        const frame = (text: string, style = STYLE) => {
            renderer.beginFrame();
            renderer.drawText(0, 10, [text], style);
            renderer.drawText(100, 10, [text], style);
            renderer.endFrame();
        };

        frame("score 1");
        expect(texts()).toBe(1);
        expect(drawnQuads()).toHaveLength(2);
        expect(fake.pass.drawIndexed).toHaveBeenLastCalledWith(12, 1, 0);

        const before = textures();

        frame("score 1");
        expect(texts()).toBe(1);

        frame("score 1", { ...STYLE, color: "red" });
        frame("score 2");
        expect(texts()).toBe(3);

        // the space of the texts that aren't drawn anymore is reused (from the end of the frame they're not drawn in)
        for (let score = 3; score < 300; score++) {
            frame(`score ${score}`);
        }

        expect(texts()).toBe(300);
        expect(textures()).toBe(before);
    });

    test("a text is drawn with the coordinate system (again when it changes), on whole pixels, and not at all when it's scaled down to nothing", function () {
        const texts = () => calls("fillText").length;
        const frame = (scale: number, angle = 0) => {
            renderer.beginFrame();
            renderer.translate(10.4, 20.6);
            renderer.scale(scale, scale);
            renderer.rotate(angle);
            renderer.drawText(0, 0, ["hi"], STYLE);
            renderer.endFrame();
        };

        frame(1.01);
        frame(1.01);
        expect(texts()).toBe(1);

        // 20 pixels wide, 8 above the line and 2 below, and 2 more on each side (at that scale)
        frame(4);
        expect(texts()).toBe(2);
        expect(bounds(drawnQuads()[0])).toEqual([2, -19, 98, 37]);

        // turned a quarter clockwise
        frame(1, Math.PI / 2);
        expect(texts()).toBe(3);
        expect(bounds(drawnQuads()[0])).toEqual([6, 19, 20, 43]);

        fake.pass.drawIndexed.mockClear();
        frame(0);
        expect(texts()).toBe(3);
        expect(fake.pass.drawIndexed).not.toHaveBeenCalled();
    });

    test("the textures of their own (of what's too big for the atlas) that aren't reused for 60 frames are destroyed", function () {
        const created = fake.device.createTexture.mock;

        renderer.beginFrame();

        const index = created.calls.length; // its texture (before the samples')

        renderer.draw2D(0, 0, 600, 10, new Drawing2D(() => {}));
        renderer.endFrame();

        const texture = created.results[index].value;

        for (let frame = 0; frame < 60; frame++) {
            renderer.beginFrame();
            renderer.endFrame();
        }

        expect(texture.destroy).not.toHaveBeenCalled();

        renderer.beginFrame();
        renderer.endFrame();
        expect(texture.destroy).toHaveBeenCalledTimes(1);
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

        const texts = () => calls("fillText").length;

        try {
            renderer.beginFrame();
            renderer.drawText(0, 10, ["kept"], STYLE);
            renderer.endFrame();
            fake.device.queue.submit.mockClear();

            fake.lose();
            await vi.waitFor(() => expect(gpu.device).toBe(null));

            expect(() => renderer.validateSize(8193, 10)).toThrow(RangeError);
            renderer.beginFrame();
            renderer.fillRect(0, 0, 1, 1, "#000000");
            renderer.drawText(0, 10, ["kept"], STYLE);
            renderer.endFrame();
            expect(fake.device.queue.submit).not.toHaveBeenCalled();
            expect(texts()).toBe(1);

            giveDevice(replacement.device);

            await vi.waitFor(() => expect(gpu.device).toBe(replacement.device));
            expect(gpu.generation).toBe(2);
            expect(warn).toHaveBeenCalledTimes(1);

            // the text's texture was the lost device's
            renderer.beginFrame();
            renderer.fillRect(0, 0, 1, 1, "#000000");
            renderer.drawText(0, 10, ["kept"], STYLE);
            renderer.endFrame();
            expect(texts()).toBe(2);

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

describe("WebGPURenderer lights", function () {
    /**
     * The vertices of the lights of the last frame (each one's values).
     */
    function lightVertices() {
        const call = fake.device.queue.writeBuffer.mock.calls
            .filter(
                (args: unknown[]) =>
                    args[2] instanceof Float32Array && args[2].length !== 4,
            )
            .pop();
        const data = call === undefined ? [] : Array.from(call[2] as number[]);
        const vertices = [];

        for (let index = 0; index < data.length; index += 8) {
            vertices.push(data.slice(index, index + 8));
        }

        return vertices;
    }

    /**
     * The render passes, in the order they were begun (what they were begun with).
     */
    function passes() {
        return fake.device.createCommandEncoder.mock.results.flatMap((result) =>
            result.value.beginRenderPass.mock.calls.map(
                (call: unknown[]) =>
                    (call[0] as { colorAttachments: Record<string, unknown>[] })
                        .colorAttachments[0],
            ),
        );
    }

    /**
     * The textures made to light the canvas (what's drawn, and the light map).
     */
    function litTextures() {
        return fake.device.createTexture.mock.calls
            .map(
                ([descriptor]) =>
                    descriptor as {
                        size: number[];
                        format: string;
                        usage: number;
                        sampleCount?: number;
                    },
            )
            .filter(
                (descriptor) =>
                    descriptor.usage === 0x14 &&
                    descriptor.sampleCount === undefined,
            )
            .map((descriptor) => [descriptor.format, ...descriptor.size]);
    }

    test("without an ambient light, a frame is drawn on the canvas, and its lights aren't drawn", function () {
        renderer.beginFrame();
        renderer.fillRect(0, 0, 10, 10, "#ff0000");
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);
        renderer.endFrame();

        expect(passes()).toHaveLength(1);
        expect(litTextures()).toEqual([]);
        expect(fake.pass.draw).not.toHaveBeenCalled();
    });

    test("a lit frame is drawn on a texture, the lights on a light map (that starts with the ambient light), and it's multiplied by them on the canvas", function () {
        renderer.beginFrame("rgba(255, 0, 0, 0.5)");
        renderer.fillRect(0, 0, 10, 10, "#ff0000");
        renderer.save();
        renderer.translate(100, 50);
        renderer.scale(2, 1);
        renderer.multiplyOpacity(0.5);
        renderer.drawLight(0, 0, 10, "#ffffff", 2, 1.5);
        renderer.restore();
        renderer.drawLight(10, 20, 5, "#ff8000", 1, -1);
        renderer.endFrame();

        expect(litTextures()).toEqual([
            ["bgra8unorm", 200, 100],
            ["rgba8unorm", 200, 100],
        ]);

        const [drawn, lights, composite] = passes();

        expect(drawn.resolveTarget).toBeDefined();
        expect(lights.clearValue).toEqual({ r: 0.5, g: 0, b: 0, a: 1 });
        expect(composite).toEqual(
            expect.objectContaining({
                loadOp: "clear",
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
            }),
        );

        const pipelines = fake.pass.setPipeline.mock.calls.map(
            ([pipeline]) => pipeline,
        );

        expect(pipelines[1]).toBe(gpu.lightPipeline);
        expect(pipelines[2]).toBe(gpu.compositePipeline);
        expect(fake.pass.draw.mock.calls).toEqual([[12], [3]]);

        // a light is a quad (2 triangles) in the coordinate system, its color times its intensity and the opacity
        const vertices = lightVertices();
        const expected = [
            [80, 40, -1, -1, 1, 1, 1, 1.5],
            [120, 40, 1, -1, 1, 1, 1, 1.5],
            [120, 60, 1, 1, 1, 1, 1, 1.5],
        ];

        expect(vertices).toHaveLength(12);
        expected.forEach((values, index) =>
            values.forEach((value, at) =>
                expect(vertices[index][at]).toBeCloseTo(value),
            ),
        );

        // a negative falloff is 0
        [5, 15, -1, -1, 1, 128 / 255, 0, 0].forEach((value, at) =>
            expect(vertices[6][at]).toBeCloseTo(value),
        );
    });

    test("a light without a radius or any light isn't drawn", function () {
        renderer.beginFrame("#000000");
        renderer.drawLight(0, 0, 0, "#ffffff", 1, 2);
        renderer.drawLight(0, 0, 10, "#ffffff", 0, 2);
        renderer.drawLight(0, 0, 10, "rgba(255, 255, 255, 0)", 1, 2);
        renderer.endFrame();

        expect(passes()).toHaveLength(3);
        expect(fake.pass.draw.mock.calls).toEqual([[3]]);
    });

    test("lightCount is how many lights the last frame drew (not the ones without a radius or any light, nor on a canvas without an ambient light)", function () {
        expect(renderer.lightCount).toBe(0);

        renderer.beginFrame();
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2); // not lit
        renderer.endFrame();
        expect(renderer.lightCount).toBe(0);

        renderer.beginFrame("#000000");
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);
        renderer.drawLight(5, 5, 10, "#ffffff", 1, 2);
        renderer.drawLight(0, 0, 0, "#ffffff", 1, 2);
        renderer.drawLight(0, 0, 10, "#ffffff", 0, 2);
        expect(renderer.lightCount).toBe(0); // the last frame's, until this one ends
        renderer.endFrame();
        expect(renderer.lightCount).toBe(2);

        renderer.beginFrame();
        renderer.endFrame();
        expect(renderer.lightCount).toBe(0);
    });

    test("switching the ambient light on and off changes only the selected frame", function () {
        renderer.beginFrame();
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);
        renderer.endFrame();
        expect(passes()).toHaveLength(1);

        renderer.beginFrame("#000000");
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);
        renderer.endFrame();
        expect(passes()).toHaveLength(4);

        renderer.beginFrame();
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);
        renderer.endFrame();
        expect(passes()).toHaveLength(5);
    });

    test("the textures follow the canvas' size, and the lights' buffer grows to fit them (at least twice its size)", function () {
        const buffers = () =>
            fake.device.createBuffer.mock.calls
                .filter(([descriptor]) => descriptor.usage === 0x28)
                .map(([descriptor]) => descriptor.size);
        const frame = (lights: number) => {
            renderer.beginFrame("#000000");

            for (let a = 0; a < lights; a++) {
                renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);
            }

            renderer.endFrame();
        };

        frame(1);
        frame(2);
        frame(5);
        expect(buffers()).toEqual([192, 384, 960]);

        canvas.width = 300;
        frame(1);
        expect(litTextures()).toEqual([
            ["bgra8unorm", 200, 100],
            ["rgba8unorm", 200, 100],
            ["bgra8unorm", 300, 100],
            ["rgba8unorm", 300, 100],
        ]);
    });
});

describe("WebGPURenderer shockwaves", function () {
    /**
     * How many render passes there were.
     */
    function passCount() {
        return fake.device.createCommandEncoder.mock.results.reduce(
            (count, result) =>
                count + result.value.beginRenderPass.mock.calls.length,
            0,
        );
    }

    /**
     * The textures to draw on and read from.
     */
    function layers() {
        return fake.device.createTexture.mock.calls
            .map(
                ([descriptor]) =>
                    descriptor as {
                        size: number[];
                        format: string;
                        usage: number;
                    },
            )
            .filter((descriptor) => descriptor.usage === 0x14)
            .map((descriptor) => [descriptor.format, ...descriptor.size]);
    }

    function frame(waves: number, ambient: string | null = null) {
        renderer.beginFrame(ambient);

        for (let a = 0; a < waves; a++) {
            renderer.drawShockwave(10, 10, 20, 10, 4);
        }

        renderer.endFrame();
    }

    test("a frame without one has no more passes nor textures", function () {
        frame(0);
        expect(passCount()).toBe(1);
        expect(layers()).toEqual([]);
    });

    test("it's drawn on a map of how far the pixels move, which the finished picture is read through", function () {
        renderer.beginFrame();
        renderer.save();
        renderer.translate(100, 50);
        renderer.scale(2, 1);
        renderer.multiplyOpacity(0.5);
        renderer.drawShockwave(0, 0, 20, 10, 8);
        renderer.restore();
        renderer.endFrame();

        expect(passCount()).toBe(3);
        expect(layers()).toEqual([
            ["bgra8unorm", 200, 100],
            ["rg16float", 200, 100],
        ]);

        const pipelines = fake.pass.setPipeline.mock.calls.map(
            ([pipeline]) => pipeline,
        );

        expect(pipelines[0]).toBe(gpu.shockwavePipeline);
        expect(pipelines[1]).toBe(gpu.distortPipeline);
        expect(fake.pass.draw.mock.calls).toEqual([[6], [3]]);

        // the first corner: on the canvas, in the coordinate system, and from the center on the canvas, then the
        // ring's radius, half its thickness, and its strength times the opacity
        const data = fake.device.queue.writeBuffer.mock.calls
            .map((args: unknown[]) => args[2])
            .filter(
                (value): value is Float32Array =>
                    value instanceof Float32Array && value.length !== 4,
            )
            .pop();

        expect(data).toHaveLength(6 * 9);
        expect(Array.from(data?.slice(0, 9) ?? [])).toEqual([
            50, 25, -25, -25, -50, -25, 20, 5, 4,
        ]);
    });

    test("a lit frame is lit first", function () {
        frame(1, "#000000");
        expect(passCount()).toBe(5);

        const pipelines = fake.pass.setPipeline.mock.calls.map(
            ([pipeline]) => pipeline,
        );

        expect(pipelines).toEqual([
            gpu.compositePipeline,
            gpu.shockwavePipeline,
            gpu.distortPipeline,
        ]);
    });

    test("one that moves nothing isn't drawn", function () {
        renderer.beginFrame();
        renderer.drawShockwave(0, 0, 10, 0, 5);
        renderer.drawShockwave(0, 0, 10, 10, 0);
        renderer.drawShockwave(0, 0, -1, 10, 5);
        renderer.drawShockwave(0, 0, NaN, 10, 5);
        renderer.drawShockwave(0, 0, 10, Infinity, 5);
        renderer.drawShockwave(0, 0, 10, 10, NaN);
        renderer.multiplyOpacity(0);
        renderer.drawShockwave(0, 0, 10, 10, 5);
        renderer.endFrame();
        expect(passCount()).toBe(1);
    });

    test("they last one frame, and the textures are kept until the canvas' size changes", function () {
        frame(1);
        frame(0);
        expect(passCount()).toBe(4);

        frame(3);
        expect(layers()).toHaveLength(2);

        canvas.width = 300;
        frame(1);
        expect(layers().slice(2)).toEqual([
            ["bgra8unorm", 300, 100],
            ["rg16float", 300, 100],
        ]);
    });
});

/**
 * A `GPUDrawing` that records the devices it's set up with and what it renders with, and throws its `failure` (in
 * `setUp()` or `render()`) while it has one.
 */
class FakeDrawing extends GPUDrawing {
    setUps: GPUDevice[] = [];
    renders: {
        device: GPUDevice;
        encoder: { finish: ReturnType<typeof vi.fn> };
        target: GPUDrawingTarget;
    }[] = [];
    failure: { in: "setUp" | "render"; error: Error } | null = null;

    override setUp(device: GPUDevice) {
        if (this.failure?.in === "setUp") {
            throw this.failure.error;
        }

        this.setUps.push(device);
    }

    override render(
        device: GPUDevice,
        encoder: GPUCommandEncoder,
        target: GPUDrawingTarget,
    ) {
        if (this.failure?.in === "render") {
            throw this.failure.error;
        }

        this.renders.push({
            device,
            encoder: encoder as unknown as {
                finish: ReturnType<typeof vi.fn>;
            },
            target,
        });
    }
}

describe("WebGPURenderer GPUDrawing", function () {
    /**
     * The command buffers of each submit.
     */
    function submits() {
        return fake.device.queue.submit.mock.calls.map(
            ([buffers]) => buffers as object[],
        );
    }

    test("renders on a texture of the size its box covers on the canvas, submitted before the frame, which draws it like an image", function () {
        const drawing = new FakeDrawing();

        renderer.beginFrame();
        renderer.translate(100, 50);
        renderer.scale(2, 3);
        renderer.multiplyOpacity(0.5);
        renderer.drawGPU(-10, -10, 20, 20, drawing);
        renderer.endFrame();

        expect(drawing.setUps).toEqual([fake.device]);
        expect(drawing.renders).toHaveLength(1);

        const { device, encoder, target } = drawing.renders[0];

        expect(device).toBe(fake.device);
        expect(target).toMatchObject({
            format: "rgba8unorm",
            width: 40,
            height: 60,
        });
        expect(target.texture).toMatchObject({ width: 40, height: 60 });
        expect(target.view).toBeDefined();

        // its own encoder and submit, before the frame's (the GPU rejects a whole submit when a command isn't valid)
        const [own, frame] = submits();

        expect(submits()).toHaveLength(2);
        expect(own).toHaveLength(1);
        expect(own[0]).toBe(encoder.finish.mock.results[0].value);
        expect(frame).toHaveLength(1);

        const [quad] = drawnQuads();

        expect(bounds(quad)).toEqual([80, 20, 120, 80]);
        expect([quad[0].u, quad[0].v, quad[2].u, quad[2].v]).toEqual([
            0, 0, 1, 1,
        ]);
        expect(quad[0].alpha).toBe(128);
    });

    test("is turned like an image, rendered at the size of its own sides", function () {
        const drawing = new FakeDrawing();

        renderer.beginFrame();
        renderer.rotate(Math.PI / 2);
        renderer.scale(2, 3);
        renderer.drawGPU(-10, -10, 20, 20, drawing);
        renderer.endFrame();

        const turned = drawnQuads()[0];

        expect(drawing.renders[0].target).toMatchObject({
            width: 40,
            height: 60,
        });
        expect(turned[0].x).toBeCloseTo(30); // the top-left corner is at the top-right
        expect(turned[0].y).toBeCloseTo(-20);
    });

    test("an animated one renders in each frame it's drawn in (once, when it's drawn twice), and is set up once", function () {
        const drawing = new FakeDrawing();
        const frame = () => {
            renderer.beginFrame();
            renderer.drawGPU(0, 0, 20, 10, drawing);
            renderer.drawGPU(30, 0, 40, 20, drawing); // the same texture, stretched
            renderer.endFrame();
        };

        frame();
        expect(drawing.renders).toHaveLength(1);
        expect(drawnQuads().map(bounds)).toEqual([
            [0, 0, 20, 10],
            [30, 0, 70, 20],
        ]);
        expect(fake.pass.drawIndexed).toHaveBeenLastCalledWith(12, 1, 0); // one texture, one draw call

        frame();
        expect(drawing.renders).toHaveLength(2);
        expect(drawing.renders[1].target).toBe(drawing.renders[0].target);
        expect(drawing.setUps).toHaveLength(1);

        // not drawn, not rendered
        fake.device.queue.submit.mockClear();
        renderer.beginFrame();
        renderer.endFrame();
        expect(drawing.renders).toHaveLength(2);
        expect(submits()).toHaveLength(1);
    });

    test("one that isn't animated renders once, and again after redraw() or at another size", function () {
        const drawing = new FakeDrawing();
        const frame = (width = 20) => {
            renderer.beginFrame();
            renderer.drawGPU(0, 0, width, 10, drawing);
            renderer.endFrame();
        };

        drawing.animated = false;

        frame();
        fake.device.queue.submit.mockClear();
        frame();
        expect(drawing.renders).toHaveLength(1);
        expect(drawnQuads()).toHaveLength(1); // still drawn
        expect(submits()).toHaveLength(1); // nothing rendered

        drawing.redraw();
        frame();
        expect(drawing.renders).toHaveLength(2);

        frame(30);
        expect(drawing.renders).toHaveLength(3);
        expect(drawing.renders[2].target.width).toBe(30);
    });

    test("its texture follows its size (the last one is destroyed), up to the biggest texture, and one scaled down to nothing isn't drawn", function () {
        const drawing = new FakeDrawing();

        renderer.beginFrame();
        renderer.drawGPU(0, 0, 20.2, 10, drawing);
        renderer.endFrame();

        const first = drawing.renders[0].target;

        expect([first.width, first.height]).toEqual([21, 10]); // the pixels it covers, even in part

        renderer.beginFrame();
        renderer.drawGPU(0, 0, 10000, 10, drawing);
        renderer.endFrame();

        expect(drawing.renders[1].target.width).toBe(8192);
        expect(
            (first.texture as unknown as { destroy: ReturnType<typeof vi.fn> })
                .destroy,
        ).toHaveBeenCalledTimes(1);

        renderer.beginFrame();
        renderer.scale(0, 1);
        renderer.drawGPU(0, 0, 10, 10, drawing);
        renderer.drawGPU(0, 0, NaN, 10, drawing);
        renderer.endFrame();
        renderer.beginFrame();
        renderer.drawGPU(0, 0, -10, 10, drawing);
        renderer.endFrame();

        expect(drawing.renders).toHaveLength(2);
        expect(fake.pass.drawIndexed).toHaveBeenCalledTimes(2);
    });

    test("one that throws is left out (the frame is drawn), and the error is thrown after the frame", function () {
        const broken = new FakeDrawing();
        const working = new FakeDrawing();
        const error = new Error("oops");

        broken.failure = { in: "render", error };

        renderer.beginFrame();
        renderer.drawGPU(0, 0, 10, 10, broken);
        renderer.drawGPU(0, 0, 10, 10, working);
        expect(() => renderer.endFrame()).toThrow(error);

        expect(working.renders).toHaveLength(1);
        expect(submits()).toHaveLength(2); // the working one's, and the frame's
        expect(fake.pass.drawIndexed).toHaveBeenCalledTimes(1); // only the working drawing

        // a setUp() that throws is called again the next time
        const other = new FakeDrawing();

        other.failure = { in: "setUp", error };
        renderer.beginFrame();
        renderer.drawGPU(0, 0, 10, 10, other);
        expect(() => renderer.endFrame()).toThrow(error);

        other.failure = null;
        renderer.beginFrame();
        renderer.drawGPU(0, 0, 10, 10, other);
        renderer.endFrame();
        expect(other.setUps).toEqual([fake.device]);
        expect(other.renders).toHaveLength(1);
    });

    test("is set up once with the device, for all the canvases (each one has a texture of its own)", function () {
        const drawing = new FakeDrawing();
        const otherCanvas = document.createElement("canvas");
        const otherContext = createFakeGPUContext(otherCanvas);

        otherCanvas.getContext = (() => otherContext) as any;

        const other = new WebGPURenderer(otherCanvas, gpu);

        for (const each of [renderer, other]) {
            each.beginFrame();
            each.drawGPU(0, 0, 10, 10, drawing);
            each.endFrame();
        }

        expect(drawing.setUps).toHaveLength(1);
        expect(drawing.renders).toHaveLength(2);
        expect(drawing.renders[0].target).not.toBe(drawing.renders[1].target);
    });

    test("its texture is destroyed when it isn't drawn for 60 frames", function () {
        const drawing = new FakeDrawing();

        renderer.beginFrame();
        renderer.drawGPU(0, 0, 10, 10, drawing);
        renderer.endFrame();

        const texture = drawing.renders[0].target.texture as unknown as {
            destroy: ReturnType<typeof vi.fn>;
        };

        for (let frame = 0; frame < 59; frame++) {
            renderer.beginFrame();
            renderer.endFrame();
        }

        expect(texture.destroy).not.toHaveBeenCalled();

        renderer.beginFrame();
        renderer.endFrame();
        expect(texture.destroy).toHaveBeenCalledTimes(1);

        // a new one when it's drawn again
        renderer.beginFrame();
        renderer.drawGPU(0, 0, 10, 10, drawing);
        renderer.endFrame();
        expect(drawing.renders[1].target).not.toBe(drawing.renders[0].target);
    });

    test("when the device is replaced, it's set up again with the new one, and renders on a new texture", async function () {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const replacement = createFakeDevice();
        const removeGPU = stubNavigatorGPU([replacement.device]);
        const drawing = new FakeDrawing();

        drawing.animated = false;

        try {
            renderer.beginFrame();
            renderer.drawGPU(0, 0, 10, 10, drawing);
            renderer.endFrame();

            fake.lose();
            await vi.waitFor(() => expect(gpu.device).toBe(replacement.device));

            renderer.beginFrame();
            renderer.drawGPU(0, 0, 10, 10, drawing);
            renderer.endFrame();

            expect(drawing.setUps).toEqual([fake.device, replacement.device]);
            expect(drawing.renders).toHaveLength(2);
            expect(drawing.renders[1].device).toBe(replacement.device);
            expect(drawing.renders[1].target).not.toBe(
                drawing.renders[0].target,
            );
        } finally {
            removeGPU();
        }
    });

    test("nothing is rendered while the device is lost", async function () {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const removeGPU = stubNavigatorGPU([new Promise(() => {})]);
        const drawing = new FakeDrawing();

        try {
            fake.lose();
            await vi.waitFor(() => expect(gpu.device).toBe(null));

            renderer.beginFrame();
            renderer.drawGPU(0, 0, 10, 10, drawing);
            renderer.endFrame();

            expect(drawing.setUps).toHaveLength(0);
            expect(drawing.renders).toHaveLength(0);
        } finally {
            removeGPU();
        }
    });
});
