import { seededRandom } from "@drk4/utilities";
import { afterEach, expect, test, vi } from "vitest";
import * as Game from "../index";
import { advanceFrame, resetGame } from "../testing";
import { WebGPUBackend } from "./webgpu/webgpu_backend";
import { createFrameDriver } from "../../tests/helpers";
import { needRenderer, nextTask } from "../../tests/browsers";

afterEach(() => {
    resetGame();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

async function setup(renderer: Game.RendererType = "webgpu") {
    needRenderer(renderer);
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
    Game.getCanvas().draw(draw);
}

// Read RGBA directly, including the alpha of the uncomposited canvas.
function pixel(x = 4, y = 4) {
    const ctx = context(64, 64);
    ctx.drawImage(Game.getCanvas().getHtmlCanvasElement(), 0, 0);
    return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

const blue = [0, 0, 255, 255];

test.each(["2d", "webgpu"] as const)(
    "rounded rectangles keep transparent corners and update their style with %s",
    async (renderer) => {
        const canvas = await setup(renderer);
        const rect = new Game.Rectangle({
            x: 32,
            y: 32,
            width: 32,
            height: 32,
            color: "blue",
            cornerRadius: 12,
        });
        canvas.addChild(rect);
        canvas.draw();
        expect(pixel(16, 16)[3]).toBe(0);
        expect(pixel(32, 32)).toEqual(blue);
        await nextTask();
        rect.color = "red";
        rect.cornerRadius = 2;
        canvas.draw();
        expect(pixel(18, 18)).toEqual([255, 0, 0, 255]);
        await nextTask();
        rect.fill = false;
        canvas.draw();
        expect(pixel(32, 32)[3]).toBe(0);
        expect(pixel(32, 16)[3]).toBeGreaterThan(0);
    },
);

test.each(["2d", "webgpu"] as const)(
    "reduced motion snaps the held axis at the fixed step boundary with %s",
    async (renderer) => {
        const canvas = await setup(renderer);
        vi.stubGlobal("matchMedia", () => ({ matches: true }));
        Game.setFixedTimestep(0.1);
        const rect = new Game.Rectangle({
            x: 12,
            y: 12,
            width: 6,
            height: 6,
            color: "blue",
        });
        canvas.addChild(rect);
        const move = new Game.Tween(rect, { reducedMotion: "hold" })
            .to({ x: 52 }, 0.2)
            .start();
        // The unrelated vertical motion still interpolates.
        new Game.Tween(rect).to({ y: 52 }, 0.4).start();
        advanceFrame(0.1);
        expect(pixel(12, 12)).toEqual(blue);
        await nextTask();
        advanceFrame(0.1);
        expect(move.active).toBe(false);
        expect(rect.x).toBe(52);
        expect(rect.deltaX).toBe(40);
        const atEnd = pixel(52, 22);
        await nextTask();
        advanceFrame(0.05);
        expect([atEnd, pixel(52, 27)]).toEqual([blue, blue]);
    },
);

test("a game can restart on Canvas 2D if a lost device cannot be replaced", async () => {
    await setup("webgpu");
    const gpu = await WebGPUBackend.get();
    if (!gpu?.device) throw new Error("Missing WebGPU device");
    const lost = vi.fn();
    Game.addEventListener("webgpuerror", lost);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(navigator.gpu, "requestAdapter").mockResolvedValue(null);
    gpu.device.destroy();
    await vi.waitFor(() => expect(lost).toHaveBeenCalledTimes(1), {
        timeout: 5000,
    });
    expect(lost.mock.calls[0][0].reason).toBe("destroyed");
    const canvas = await setup("2d");
    canvas.draw((r) => r.fillRect(0, 0, 64, 64, "blue"));
    expect(pixel()).toEqual(blue);
});

for (const change of ["move", "shrink", "rotate", "move child"]) {
    test.each(["2d", "webgpu"] as const)(
        "%s draws the same pixels at the edge with culling on and off: " +
            change,
        async (type) => {
            const canvas = await setup(type);
            const driver = createFrameDriver();
            const camera = (canvas.camera = new Game.Camera({
                width: 64,
                height: 64,
            }));
            // Draw the same shape twice, once in each half. Only the top copy is cullable.
            const boxes = [16, 48].map((y, i) => {
                const box = new Game.Rectangle({
                    x: 70,
                    y,
                    width: 28,
                    height: 6,
                    color: "red",
                });
                const root =
                    change === "move child"
                        ? new Game.Container({ children: box })
                        : box;
                root.cullable = i === 0;
                canvas.addChild(root);
                return box;
            });
            Game.setFixedTimestep(0.1);
            Game.addToGameLoop(() => {
                for (const box of boxes) {
                    if (change === "shrink") box.scaleX = 0.25;
                    else if (change === "rotate") box.rotation = Math.PI / 2;
                    else box.x += 12;
                }
                if (change === "move") camera.x += 12;
            });
            Game.startGameLoop();
            const ctx = context(64, 64);
            for (const dt of [100, 25, 25]) {
                await nextTask();
                driver.frame(dt);
                ctx.clearRect(0, 0, 64, 64);
                ctx.drawImage(canvas.getHtmlCanvasElement(), 0, 0);
                const count = (y: number) =>
                    ctx
                        .getImageData(0, y, 64, 32)
                        .data.filter((v, i) => i % 4 === 3 && v > 0).length;
                const expected = count(32);
                expect(expected).toBeGreaterThan(0);
                expect(count(0)).toBe(expected);
            }
        },
    );
}

// Count painted pixels with culling on and off, reading the same region in both cases.
async function compareCulling(canvas: Game.Canvas, element: Game.Element) {
    const ctx = context(64, 64);
    const counts: number[] = [];
    canvas.addChild(element);
    for (const cullable of [true, false]) {
        await nextTask();
        element.cullable = cullable;
        canvas.draw();
        ctx.clearRect(0, 0, 64, 64);
        ctx.drawImage(canvas.getHtmlCanvasElement(), 0, 0);
        counts.push(
            ctx
                .getImageData(0, 0, 64, 64)
                .data.filter((v, i) => i % 4 === 3 && v > 0).length,
        );
    }
    canvas.removeChild(element);
    return counts;
}

test.each(["2d", "webgpu"] as const)(
    "%s draws an outline that reaches into the view with culling on and off",
    async (type) => {
        const canvas = await setup(type);
        canvas.camera = new Game.Camera({ width: 64, height: 64 });
        const box = new Game.Rectangle({
            x: 125, // the box starts at 65
            y: 32,
            width: 20,
            height: 5,
            color: "red",
            fill: false,
        });
        box.scaleX = box.scaleY = 6;
        const outlined = { x: 65, y: 20, text: "H", strokeWidth: 12 };
        const elements = [
            box,
            new Game.Text({ ...outlined, strokeColor: "red" }),
            new Game.Text({ ...outlined, fill: false }),
        ];
        for (const element of elements) {
            const [on, off] = await compareCulling(canvas, element);
            expect(off).toBeGreaterThan(0);
            expect(on).toBe(off);
        }
    },
);

test.each(["2d", "webgpu"] as const)(
    "%s keeps the outline of a glyph that overhangs its layout box",
    async (type) => {
        const canvas = await setup(type);
        canvas.camera = new Game.Camera({ width: 64, height: 64 });
        const text = new Game.Text({
            text: "j",
            fontFamily: "serif",
            fontSize: 48,
            textAlign: "left",
            x: 69,
            y: 1,
            strokeWidth: 8,
            strokeColor: "blue",
        });
        const [on, off] = await compareCulling(canvas, text);
        text.strokeWidth = 0;
        const [, fill] = await compareCulling(canvas, text);
        expect(off).toBeGreaterThan(fill);
        expect(on).toBe(off);
    },
);

test.each(["2d", "webgpu"] as const)(
    "%s keeps a custom background sized by a hidden child",
    async (type) => {
        const canvas = await setup(type);
        canvas.camera = new Game.Camera({ width: 64, height: 64 });
        class Panel extends Game.Container {
            override draw(renderer: Game.Renderer) {
                const box = this.toAxisAligned();
                if (box)
                    renderer.fillRect(
                        box.minX,
                        box.minY,
                        box.maxX - box.minX,
                        box.maxY - box.minY,
                        "blue",
                    );
                super.draw(renderer);
            }
        }
        const shape = { y: 20, width: 10, height: 10, color: "red" };
        const left = new Game.Rectangle({ ...shape, x: 10 });
        left.visible = false;
        const right = new Game.Rectangle({ ...shape, x: 80 });
        const [on, off] = await compareCulling(
            canvas,
            new Panel({ children: [left, right] }),
        );
        expect(off).toBeGreaterThan(0);
        expect(on).toBe(off);
    },
);

test.each(["2d", "webgpu"] as const)(
    "%s keeps a moving target centered between fixed steps while zooming",
    async (type) => {
        const canvas = await setup(type);
        const driver = createFrameDriver();
        const camera = (canvas.camera = new Game.Camera({
            width: 64,
            height: 64,
        }));
        const target = new Game.Rectangle({
            x: 32,
            y: 32,
            width: 8,
            height: 8,
            color: "blue",
        });
        canvas.addChild(target);
        camera.follow(target);
        Game.setFixedTimestep(0.1);
        Game.addToGameLoop(() => {
            target.addToPosition(16, 12);
            camera.zoom = 2;
        });
        Game.startGameLoop();
        driver.frame(100);
        expect(pixel(32, 32)).toEqual(blue);
        expect(pixel(37, 32)[3]).toBe(0);
        await nextTask();
        driver.frame(50);
        expect(pixel(32, 32)).toEqual(blue);
        expect(pixel(37, 32)).toEqual(blue);
        expect(pixel(39, 32)[3]).toBe(0);
        await nextTask();
        driver.frame(50);
        expect(pixel(32, 32)).toEqual(blue);
        expect(pixel(39, 32)).toEqual(blue);
    },
);

test.each(["2d", "webgpu"] as const)(
    "manual %s frames draw on top of children and restore the next frame",
    async (type) => {
        const canvas = await setup(type);
        const info = canvas.getRenderer();
        expect(info).not.toHaveProperty("fillRect");
        expect(info).not.toHaveProperty("beginFrame");
        canvas.ambientLight = "white";
        canvas.addChild(
            new Game.Rectangle({
                x: 16,
                y: 16,
                width: 32,
                height: 32,
                color: "blue",
            }),
        );
        canvas.draw((renderer) => {
            renderer.fillRect(0, 0, 10, 10, "red");
            renderer.drawLight(4, 4, 10, "white", 1, 1);
            renderer.translate(50, 50);
        });
        expect(pixel()).toEqual([255, 0, 0, 255]);
        expect(pixel(15, 15)).toEqual(blue);
        expect(info.lightCount).toBe(1);
        await nextTask();
        expect(() => canvas.draw(() => canvas.draw())).toThrow(
            /already drawing/,
        );
        canvas.draw();
        expect(pixel()).toEqual(blue);
        expect(info.lightCount).toBe(0);
    },
);

test.each(["2d", "webgpu"] as const)(
    "%s dispatches clicks and hover at the drawn position on a CSS-scaled canvas",
    async (type) => {
        const canvas = await setup(type);
        const el = canvas.getHtmlCanvasElement();
        el.style.position = "absolute";
        el.style.left = "53px";
        el.style.top = "17px";
        el.style.width = "32px";
        el.style.height = "128px";
        const events: string[] = [];
        for (const [x, y, color] of [
            [24, 48, "red"],
            [48, 24, "blue"],
        ] as const) {
            const tile = new Game.Rectangle({
                x,
                y,
                width: 10,
                height: 10,
                color,
            });
            for (const event of [
                "mousedown",
                "mouseup",
                "click",
                "mouseover",
                "mousemove",
            ] as const) {
                tile.addEventListener(event, () =>
                    events.push(event + " " + color),
                );
            }
            canvas.addChild(tile);
        }
        canvas.draw();
        Game.activateMouseMoveEvents(10);
        const bounds = el.getBoundingClientRect();
        const position = {
            clientX: bounds.left + 24,
            clientY: bounds.top + 48,
            bubbles: true,
        };
        const dragged: { x: number; y: number }[] = [];
        el.addEventListener("mousemove", (event) => {
            dragged.push(canvas.clientToCanvas(event.clientX, event.clientY));
        });
        for (const event of ["mousedown", "mouseup", "click", "mousemove"]) {
            el.dispatchEvent(new MouseEvent(event, position));
        }
        await vi.waitFor(() => expect(events.length).toBeGreaterThanOrEqual(5));
        expect(dragged).toEqual([{ x: 48, y: 24 }]);
        expect(Game.getMousePosition()).toEqual({
            x: position.clientX,
            y: position.clientY,
        });
        expect(events).toEqual([
            "mousedown blue",
            "mouseup blue",
            "click blue",
            "mousemove blue",
            "mouseover blue",
        ]);
    },
);

test("an oversized WebGPU canvas preserves the game or falls back to Canvas 2D", async () => {
    const canvas = await setup();
    const device = (await WebGPUBackend.get())?.device;
    if (!device) throw new Error("Missing WebGPU device");
    const width = device.limits.maxTextureDimension2D + 1;
    const options = { container: document.body, width, height: 16 };
    expect(() => canvas.updateDimensions(16, width)).toThrow(RangeError);
    expect(canvas.getHtmlCanvasElement().height).toBe(64);
    expect(canvas.width).toBe(64);
    await expect(Game.init({ ...options, renderer: "webgpu" })).rejects.toThrow(
        RangeError,
    );
    expect(Game.getCanvas()).toBe(canvas);
    frame((r) => r.fillRect(0, 0, 10, 10, "blue"));
    expect(pixel()).toEqual(blue);
    await Game.init({ ...options, renderer: "auto" });
    Game.stopGameLoop();
    expect(Game.getCanvas().getRenderer().type).toBe("2d");
    frame((r) => r.fillRect(0, 0, 10, 10, "blue"));
    expect(pixel()).toEqual(blue);
});

test.each(["2d", "webgpu"] as const)(
    "%s isolates rectangle strokes from custom drawing and outlined text",
    async (type) => {
        const canvas = await setup(type);
        canvas.updateDimensions(160, 64);

        function capture(withRect: boolean) {
            let lineWidth = 0;
            let strokeStyle: CanvasRenderingContext2D["strokeStyle"] = "";
            canvas.draw((r) => {
                if (withRect) {
                    r.strokeRect(8, 8, 14, 14, "white", 8);
                }
                r.draw2D(0, 40, 5, 5, (ctx) => {
                    lineWidth = ctx.lineWidth;
                    strokeStyle = ctx.strokeStyle;
                });
                r.drawText(40, 8, ["Score"], {
                    color: "white",
                    font: "32px monospace",
                    fill: false,
                    textAlign: "left",
                    textBaseline: "top",
                    lineHeight: 36,
                });
            });
            // Compare only the text, against the same renderer without the rectangle.
            const ctx = context(160, 64);
            ctx.drawImage(canvas.getHtmlCanvasElement(), 0, 0);
            const pixels = ctx.getImageData(32, 0, 128, 64).data;
            return { lineWidth, strokeStyle, pixels };
        }

        const baseline = capture(false);
        expect(baseline.lineWidth).toBe(1);
        expect(baseline.pixels.some((value) => value > 0)).toBe(true);
        await nextTask();
        const afterRect = capture(true);
        expect.soft(afterRect.lineWidth).toBe(baseline.lineWidth);
        expect.soft(afterRect.strokeStyle).toBe(baseline.strokeStyle);
        const mismatch = afterRect.pixels.findIndex(
            (value, i) => value !== baseline.pixels[i],
        );
        expect(mismatch).toBe(-1);
    },
);

test("WebGPU matches Canvas 2D for thick, reversed and zero-size outlines", async () => {
    async function draw(type: Game.RendererType) {
        await setup(type);
        frame((r) => {
            const color = "rgba(255,0,0,0.5)";
            r.strokeRect(8, 8, 24, 4, color, 12);
            r.strokeRect(48, 8, 4, 24, color, 12);
            r.strokeRect(32, 48, -24, -20, color, 4);
            r.strokeRect(44, 44, 0, 10, color, 4);
            r.strokeRect(8, 58, 24, 0, color, 4);
            r.strokeRect(56, 56, 0, 0, color, 4);
        });
        const ctx = context(64, 64);
        // Compare visible colors. At a nearly transparent edge, a single
        // alpha step can change the unpremultiplied red channel by 255.
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 64, 64);
        ctx.drawImage(Game.getCanvas().getHtmlCanvasElement(), 0, 0);
        return ctx.getImageData(0, 0, 64, 64).data;
    }
    const expected = await draw("2d");
    const actual = await draw("webgpu");
    const mismatch = actual.findIndex(
        (value, i) => Math.abs(value - expected[i]) > 2,
    );
    const index = Math.floor(mismatch / 4);
    const rgba = (data: Uint8ClampedArray) =>
        data.slice(index * 4, index * 4 + 4).join(", ");
    expect(
        mismatch,
        `Pixel (${index % 64}, ${Math.floor(index / 64)}) differs. WebGPU [${rgba(actual)}], Canvas 2D [${rgba(expected)}]`,
    ).toBe(-1);
});

test("a cross-origin draw2D image cannot break subsequent WebGPU frames", async () => {
    // Load a local asset through the other loopback hostname, without CORS.
    const url = new URL("/examples/assets/images/one.png", location.href);
    url.hostname =
        location.hostname === "localhost" ? "127.0.0.1" : "localhost";
    const image = new Image();
    image.src = url.href;
    await image.decode();
    await setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const paint = vi.fn((ctx: CanvasRenderingContext2D) => {
        ctx.fillStyle = "lime";
        ctx.fillRect(0, 0, 10, 10);
    });
    const good = new Game.Drawing2D(paint);
    const bad = (ctx: CanvasRenderingContext2D) => ctx.drawImage(image, 0, 0);
    const draw = (r: Game.Renderer) => {
        r.fillRect(0, 0, 64, 64, "blue");
        r.draw2D(0, 0, 10, 10, good);
        r.draw2D(0, 0, 10, 10, bad);
    };

    frame(draw);
    expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("CORS"),
        expect.anything(),
    );
    expect(pixel(20, 20)).toEqual(blue);
    // Rebuild the cached drawing and isolate further bad uploads.
    await nextTask();
    frame(draw);
    expect(pixel()).toEqual([0, 255, 0, 255]);
    expect(paint).toHaveBeenCalledTimes(2);
    await nextTask();
    frame((r) => r.fillRect(0, 0, 64, 64, "blue"));
    expect(pixel()).toEqual(blue);
});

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
    await nextTask();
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
        await nextTask();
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
        await nextTask();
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
        await nextTask();
        canvas.draw();
        expect(pixel()).toEqual(flashed);
        expect(canvas.getRenderer().lightCount).toBe(5);
        await nextTask();
        Game.step(1);
        expect(canvas.getRenderer().lightCount).toBe(1);
        expect(pixel()).toEqual(baseline);
    },
);

test.each(["2d", "webgpu"] as const)(
    "%s centers fractional strokes on a scaled circle at the current opacity",
    async (type) => {
        const canvas = await setup(type);
        canvas.draw((r) => {
            r.translate(32, 32);
            r.scale(2, 1.5);
            r.multiplyOpacity(0.5);
            r.strokeCircle(0, 0, 10, "red", 1.5);
            r.strokeCircle(0, 0, 5, "white", 0);
            r.strokeCircle(0, 0, 0, "white", 10);
            r.draw2D(0, 0, 1, 1, (ctx) => expect(ctx.lineWidth).toBe(1));
        });
        const ctx = context(64, 64);
        ctx.drawImage(canvas.getHtmlCanvasElement(), 0, 0);
        const data = ctx.getImageData(0, 0, 64, 64).data;
        const alpha = (x: number, y: number) => data[4 * (64 * y + x) + 3];
        expect(alpha(32, 32)).toBe(0);
        expect(alpha(42, 32)).toBe(0);
        // Measure both edges, including the partly covered pixels.
        for (const [dx, dy, scale] of [
            [1, 0, 2],
            [0, 1, 1.5],
        ]) {
            let coverage = 0;
            let moment = 0;
            for (let i = 0; i < 32; i++) {
                const a = alpha(32 + i * dx, 32 + i * dy);
                coverage += a;
                moment += (i + 0.5) * a;
            }
            expect(Math.abs(moment / coverage - 10 * scale)).toBeLessThan(0.35);
            expect(Math.abs(coverage / 128 - 1.5 * scale)).toBeLessThan(0.4);
        }
        await nextTask();
        canvas.draw((r) => r.strokeCircle(4, 4, 2, "blue", 6));
        expect(pixel()).toEqual(blue);
    },
);

test.each(["2d", "webgpu"] as const)(
    "%s rotates and mirrors an offset beam without stretching its offset",
    async (type) => {
        const canvas = await setup(type);
        canvas.backgroundColor = "white";
        canvas.ambientLight = "black";
        const image = new Image();
        image.src = context(4, 4).canvas.toDataURL();
        await image.decode();
        const bitmap = new Game.Bitmap({
            x: 32,
            y: 42,
            image,
            light: {
                radius: 4,
                offsetX: 18,
                offsetY: 6,
                scaleX: 2,
                color: "blue",
                falloff: 0,
            },
        });
        bitmap.scaleX = -1;
        bitmap.rotation = Math.PI / 2;
        canvas.addChild(bitmap);
        canvas.draw();
        // (-18, 6) rotates to (-6, -18). The long axis is now vertical.
        expect(pixel(26, 24)).toEqual(blue);
        expect(pixel(26, 30)).toEqual(blue);
        expect(pixel(32, 24)).toEqual([0, 0, 0, 255]);
        expect(pixel(32, 42)).toEqual([0, 0, 0, 255]);
        await nextTask();
        // The round beam takes the direct drawLight path with the same center.
        bitmap.light = {
            radius: 4,
            offsetX: 18,
            offsetY: 6,
            color: "blue",
            falloff: 0,
        };
        canvas.draw();
        expect(pixel(26, 24)).toEqual(blue);
        expect(pixel(26, 30)).toEqual([0, 0, 0, 255]);
        await nextTask();
        bitmap.light = null;
        canvas.draw();
        expect(canvas.getRenderer().lightCount).toBe(0);
        expect(pixel(26, 24)).toEqual([0, 0, 0, 255]);
    },
);

test.each(["2d", "webgpu"] as const)(
    "%s lights the background and follows a bitmap's transform, visibility and lifetime",
    async (type) => {
        const canvas = await setup(type);
        canvas.draw();
        expect(pixel()).toEqual([0, 0, 0, 0]);
        await nextTask();
        canvas.ambientLight = "black";
        canvas.draw();
        expect(pixel()).toEqual([0, 0, 0, 255]);
        await nextTask();
        canvas.backgroundColor = "white";
        canvas.collectStats = true;
        const image = new Image();
        image.src = context(2, 2).canvas.toDataURL();
        await image.decode();
        const bitmap = new Game.Bitmap({
            image,
            x: 24,
            y: 24,
            light: { radius: 10, color: "red", falloff: 0 },
        });
        bitmap.scaleX = 2;
        bitmap.opacity = 0.5;
        canvas.addChild(bitmap);
        canvas.draw();
        expect(canvas.getRenderer().lightCount).toBe(1);
        expect(canvas.getRenderer().stats?.drawCalls).toBe(
            type === "webgpu" ? 4 : 7,
        );
        expect(pixel(39, 24)[0]).toBeCloseTo(128, -1);
        expect(pixel(24, 39)).toEqual([0, 0, 0, 255]);
        await nextTask();
        bitmap.visible = false;
        canvas.draw();
        expect(canvas.getRenderer().lightCount).toBe(0);
        expect(pixel(24, 24)).toEqual([0, 0, 0, 255]);
        await nextTask();
        bitmap.visible = true;
        bitmap.destroy();
        Game.step(0);
        expect(canvas.getRenderer().lightCount).toBe(0);
        canvas.ambientLight = null;
        canvas.draw((r) => r.fillRect(0, 0, 10, 10, "blue"));
        expect(pixel()).toEqual(blue);
        expect(pixel(30, 30)).toEqual([255, 255, 255, 255]);
        await nextTask();
        canvas.backgroundColor = null;
        canvas.draw();
        expect(pixel()).toEqual([0, 0, 0, 0]);
    },
);

test.each(["2d", "webgpu"] as const)(
    "%s reports per-frame work only when requested",
    async (type) => {
        const canvas = await setup(type);
        const info = canvas.getRenderer();
        const drawing = new Game.Drawing2D((ctx) => ctx.fillRect(0, 0, 4, 4));
        const source = context(8, 8).canvas;
        const draw = (r: Game.Renderer) => {
            r.fillRect(0, 0, 10, 10, "red");
            r.strokeCircle(12, 12, 8, "white");
            r.draw2D(0, 0, 4, 4, drawing);
            r.draw2D(0, 0, 4, 4, drawing);
            r.drawText(20, 20, ["OK"], {
                color: "white",
                fill: true,
                strokeColor: "blue",
                font: "10px serif",
                textAlign: "left",
                textBaseline: "top",
                lineHeight: 10,
            });
            r.drawImage(source, 0, 0, 8, 8, 0, 0, 8, 8);
            r.drawImage(source, 0, 0, 8, 8, 8, 8, 8, 8);
        };
        canvas.draw();
        expect(info.stats).toBeNull();
        canvas.collectStats = true;
        canvas.draw((r) => {
            draw(r);
            expect(info.stats).toBeNull();
        });
        const first = info.stats;
        const gpu = type === "webgpu";
        expect(first).toEqual({
            drawCalls: gpu ? 3 : 8,
            textureUploads: gpu ? 2 : 0,
            drawingCacheHits: gpu ? 1 : 0,
            drawingCacheMisses: gpu ? 1 : 0,
            textCacheHits: 0,
            textCacheMisses: gpu ? 1 : 0,
        });
        expect(Object.isFrozen(first)).toBe(true);
        canvas.draw(draw);
        expect(info.stats).toMatchObject({
            textureUploads: gpu ? 1 : 0,
            drawingCacheHits: gpu ? 2 : 0,
            drawingCacheMisses: 0,
            textCacheHits: gpu ? 1 : 0,
            textCacheMisses: 0,
        });
        expect(first?.textureUploads).toBe(gpu ? 2 : 0);
        drawing.redraw();
        canvas.draw(draw);
        expect(info.stats?.drawingCacheMisses).toBe(gpu ? 1 : 0);
        canvas.draw();
        expect(info.stats?.drawCalls).toBe(0);
        canvas.collectStats = false;
        canvas.draw(draw);
        expect(info.stats).toBeNull();
    },
);
