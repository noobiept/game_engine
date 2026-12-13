import { seededRandom } from "@drk4/utilities";
import { afterEach, expect, test, vi } from "vitest";
import * as Game from "../index";
import { resetGame } from "../testing";
import { WebGPUBackend } from "./webgpu/webgpu_backend";

afterEach(() => {
    resetGame();
    vi.restoreAllMocks();
});

async function setup(renderer: Game.RendererType = "webgpu") {
    await Game.init({
        container: document.body,
        width: 64,
        height: 64,
        renderer,
    });
    Game.stopGameLoop();
    return Game.getCanvas();
}

function context(width: number, height: number) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        throw new Error("Missing canvas context");
    }
    return ctx;
}

// Exercise the public drawing API. Only the canvas starts and finishes the frame.
function frame(draw: (renderer: Game.Renderer) => void) {
    const canvas = Game.getCanvas();
    const element = new Game.Rectangle({ width: 1, height: 1, color: "black" });
    element.drawElement = draw;
    canvas.addChild(element);
    try {
        canvas.draw();
    } finally {
        canvas.removeChild(element);
    }
}

// Read RGBA directly, including the alpha of the uncomposited canvas.
function pixel(x = 4, y = 4) {
    const ctx = context(64, 64);
    ctx.drawImage(Game.getCanvas().getHtmlCanvasElement(), 0, 0);
    return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

const blue = [0, 0, 255, 255];

test.each(["oversized", "resized"])(
    "%s source preserves the other draws in the frame",
    async (kind) => {
        await setup();
        const device = (await WebGPUBackend.get())?.device;
        if (!device) {
            throw new Error("Missing WebGPU device");
        }
        const width =
            kind === "oversized" ? device.limits.maxTextureDimension2D + 1 : 4;
        const ctx = context(width, 4);
        ctx.fillStyle = "red";
        ctx.fillRect(0, 0, width, 4);
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        device.pushErrorScope("validation");
        let background;
        let error;
        try {
            frame((r) => {
                r.fillRect(0, 0, 64, 64, "blue");
                r.drawImage(ctx.canvas, 0, 0, 4, 4, 24, 24, 4, 4);
                if (kind === "oversized") {
                    r.drawImage(ctx.canvas, 0, 0, 4, 4, 24, 24, 4, 4);
                }
                ctx.canvas.width = 8;
                ctx.fillStyle = "lime";
                ctx.fillRect(0, 0, 8, 4);
                r.drawImage(ctx.canvas, 0, 0, 8, 4, 32, 32, 8, 4);
            });
            background = pixel();
            expect(pixel(26, 26)).toEqual(
                kind === "oversized" ? blue : [255, 0, 0, 255],
            );
            expect(pixel(34, 34)).toEqual([0, 255, 0, 255]);
            expect(warn).toHaveBeenCalledTimes(kind === "oversized" ? 1 : 0);
        } finally {
            error = await device.popErrorScope();
        }
        expect.soft(error?.message ?? null).toBeNull();
        expect(background).toEqual(blue);
    },
);

test("a source rectangle extending past the left edge clips the destination", async () => {
    await setup();
    const ctx = context(4, 4);
    ctx.fillRect(0, 0, 4, 4);
    frame((r) => {
        r.fillRect(0, 0, 64, 64, "blue");
        r.drawImage(ctx.canvas, -4, 0, 8, 4, 0, 0, 16, 8);
    });
    expect(pixel()).toEqual(blue);
    expect(pixel(12, 4)).toEqual([0, 0, 0, 255]);
});

test.each(["callback", "Drawing2D"])(
    "overlapping fills at half opacity agree in both renderers for a %s",
    async (kind) => {
        const paint = (ctx: CanvasRenderingContext2D) => {
            ctx.fillStyle = "red";
            ctx.fillRect(0, 0, 10, 10);
            ctx.fillStyle = "blue";
            ctx.fillRect(0, 0, 10, 10);
        };
        const draw = kind === "callback" ? paint : new Game.Drawing2D(paint);
        async function render(type: Game.RendererType) {
            await setup(type);
            frame((r) => {
                r.save();
                r.multiplyOpacity(0.5);
                r.draw2D(0, 0, 10, 10, draw);
                r.restore();
            });
            return pixel();
        }
        const expected = await render("2d");
        const actual = await render("webgpu");
        for (const [channel, value] of actual.entries()) {
            expect(Math.abs(value - expected[channel])).toBeLessThanOrEqual(2);
        }
    },
);

test("a failed GPUDrawing does not cover the scene with its last good frame", async () => {
    class Drawing extends Game.GPUDrawing {
        fail = false;
        override render(
            _device: GPUDevice,
            encoder: GPUCommandEncoder,
            target: Game.GPUDrawingTarget,
        ) {
            if (this.fail) {
                throw new Error("second frame");
            }
            encoder
                .beginRenderPass({
                    colorAttachments: [
                        {
                            view: target.view,
                            loadOp: "clear",
                            clearValue: [1, 0, 0, 1],
                            storeOp: "store",
                        },
                    ],
                })
                .end();
        }
    }
    await setup();
    const drawing = new Drawing();
    function draw(renderer: Game.Renderer) {
        renderer.fillRect(0, 0, 64, 64, "blue");
        renderer.drawGPU(0, 0, 24, 24, drawing);
    }
    frame(draw);
    expect(pixel()).toEqual([255, 0, 0, 255]);
    drawing.fail = true;
    expect(() => frame(draw)).toThrow("second frame");
    expect(pixel()).toEqual(blue);
});

test.each(["2d", "webgpu"] as const)(
    "ambient light changes take effect at the next frame in %s",
    async (renderer) => {
        const canvas = await setup(renderer);
        canvas.ambientLight = "black";
        frame((r) => {
            canvas.ambientLight = null;
            r.fillRect(0, 0, 64, 64, "blue");
        });
        expect(pixel()).toEqual([0, 0, 0, 255]);
        frame((r) => r.fillRect(0, 0, 64, 64, "blue"));
        expect(pixel()).toEqual(blue);
    },
);

test.each(["2d", "webgpu"] as const)(
    "a paused lit scene keeps its effects until expiry in %s",
    async (renderer) => {
        const canvas = await setup(renderer);
        canvas.ambientLight = "black";
        canvas.addChild(
            new Game.Rectangle({
                x: 32,
                y: 32,
                width: 64,
                height: 64,
                color: "white",
            }),
            new Game.Light({ x: 50, y: 50, radius: 8, color: "blue" }),
        );
        canvas.draw();
        const baseline = pixel();
        expect(canvas.getRenderer().lightCount).toBe(1);
        canvas.addChild(
            new Game.Sparks({
                x: 10,
                y: 10,
                count: 3,
                random: seededRandom(42),
            }),
            new Game.Flash({
                x: 4,
                y: 4,
                radius: 16,
                color: "red",
                duration: 0.3,
            }),
        );
        Game.step(0.05);
        const flashed = pixel();
        expect(flashed[0]).toBeGreaterThan(baseline[0]);
        expect(canvas.getRenderer().lightCount).toBe(5);
        if (renderer === "webgpu") {
            const gpu = await WebGPUBackend.get();
            if (!gpu?.device) {
                throw new Error("Missing WebGPU device");
            }
            const generation = gpu.generation;
            vi.spyOn(console, "warn").mockImplementation(() => {});
            gpu.device.destroy();
            await vi.waitFor(
                () => expect(gpu.generation).toBe(generation + 1),
                { timeout: 5000 },
            );
        }
        canvas.draw();
        expect(pixel()).toEqual(flashed);
        expect(canvas.getRenderer().lightCount).toBe(5);
        Game.step(1);
        expect(canvas.getRenderer().lightCount).toBe(1);
        expect(pixel()).toEqual(baseline);
    },
);
