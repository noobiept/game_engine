// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { Canvas2DRenderer } from "./canvas_2d_renderer";
import { Drawing2D } from "./drawing_2d";
import { GPUDrawing } from "./gpu_drawing";
import type { Renderer } from "./renderer";
import type { TextStyle } from "./renderer";

// jsdom's canvas has no 2d context to read the colors with: the tests give them as #rrggbb or rgb()
vi.mock("./webgpu/color", async function (importOriginal) {
    const original = await importOriginal<typeof import("./webgpu/color")>();

    return {
        ...original,
        parseColor: (css: string) =>
            original.parseSerializedColor(css) ?? [0, 0, 0, 1],
    };
});

/**
 * A 2d context that records, in order, the calls to its methods (`["fillRect", x, y, ...]`) and the values set on it
 * (`["fillStyle =", "red"]`). It starts with a `globalAlpha` of `1`, and the given values (and methods, which aren't
 * recorded).
 */
function fakeContext(start: Record<string, unknown> = {}) {
    const log: unknown[][] = [];
    const values: Record<string | symbol, unknown> = {
        globalAlpha: 1,
        ...start,
    };
    const ctx = new Proxy(values, {
        get(target, property) {
            if (property in target) {
                return target[property];
            }

            return (...args: unknown[]) => log.push([property, ...args]);
        },
        set(target, property, value) {
            target[property] = value;
            log.push([`${String(property)} =`, value]);
            return true;
        },
    });

    return { ctx, log, values };
}

let log: unknown[][];
let renderer: Canvas2DRenderer;

beforeEach(function () {
    const canvas = document.createElement("canvas");
    const fake = fakeContext();

    canvas.width = 200;
    canvas.height = 100;
    vi.spyOn(canvas, "getContext").mockReturnValue(fake.ctx as any);

    log = fake.log;
    renderer = new Canvas2DRenderer(canvas);
});

describe("Canvas2DRenderer", function () {
    test("throws without a 2d context", function () {
        const canvas = document.createElement("canvas");

        vi.spyOn(canvas, "getContext").mockReturnValue(null);

        expect(() => new Canvas2DRenderer(canvas)).toThrow(
            "Unable to create 2D canvas context.",
        );
    });

    test("a frame starts by clearing the whole canvas", function () {
        renderer.beginFrame();
        renderer.endFrame();

        expect(log).toEqual([["clearRect", 0, 0, 200, 100]]);
    });

    test("the coordinate system and the state go to the context, and the opacity multiplies its globalAlpha", function () {
        renderer.save();
        renderer.translate(10, 20);
        renderer.scale(2, -1);
        renderer.rotate(Math.PI);
        renderer.multiplyOpacity(0.5);
        renderer.multiplyOpacity(0.5);
        renderer.restore();

        expect(log).toEqual([
            ["save"],
            ["translate", 10, 20],
            ["scale", 2, -1],
            ["rotate", Math.PI],
            ["globalAlpha =", 0.5],
            ["globalAlpha =", 0.25],
            ["restore"],
        ]);
    });

    test("rectangles are filled, or outlined 1 pixel wide unless told otherwise", function () {
        renderer.fillRect(1, 2, 3, 4, "red");
        renderer.strokeRect(5, 6, 7, 8, "blue");
        renderer.strokeRect(5, 6, 7, 8, "green", 3);

        expect(log).toEqual([
            ["fillStyle =", "red"],
            ["fillRect", 1, 2, 3, 4],
            ["save"],
            ["lineWidth =", 1],
            ["strokeStyle =", "blue"],
            ["strokeRect", 5, 6, 7, 8],
            ["restore"],
            ["save"],
            ["lineWidth =", 3],
            ["strokeStyle =", "green"],
            ["strokeRect", 5, 6, 7, 8],
            ["restore"],
        ]);
    });

    test("a circle is a new path, filled", function () {
        renderer.fillCircle(10, 20, 5, "gold");

        expect(log).toEqual([
            ["beginPath"],
            ["arc", 10, 20, 5, 0, 2 * Math.PI],
            ["fillStyle =", "gold"],
            ["fill"],
        ]);
    });

    test("the fill follows the outline of each line at the same position", () => {
        const style: TextStyle = {
            font: "24px serif",
            color: "white",
            fill: true,
            strokeColor: "blue",
            strokeWidth: 4.5,
            textAlign: "center",
            textBaseline: "middle",
            lineHeight: 29,
        };
        renderer.drawText(20, 30, ["A", "B"], style);
        expect(log).toContainEqual(["lineWidth =", 4.5]);
        expect(log).toContainEqual(["strokeStyle =", "blue"]);
        expect(log).toContainEqual(["fillStyle =", "white"]);
        expect(log.slice(-5)).toEqual([
            ["strokeText", "A", 20, 30],
            ["fillText", "A", 20, 30],
            ["strokeText", "B", 20, 59],
            ["fillText", "B", 20, 59],
            ["restore"],
        ]);
        log.length = 0;
        renderer.drawText(1, 2, ["C"], { ...style, strokeWidth: 0 });
        expect(log).not.toContainEqual(["strokeText", "C", 1, 2]);
        expect(log).toContainEqual(["fillText", "C", 1, 2]);
    });

    test("an image is drawn from its source rectangle to the destination one", function () {
        const image = new Image();

        renderer.drawImage(image, 1, 2, 3, 4, 5, 6, 7, 8);

        expect(log).toEqual([["drawImage", image, 1, 2, 3, 4, 5, 6, 7, 8]]);
    });

    test("the lines of a text are drawn one below the other, filled or outlined", function () {
        const style: TextStyle = {
            font: "20px serif",
            color: "white",
            fill: true,
            textAlign: "center",
            textBaseline: "middle",
            lineHeight: 25,
        };

        renderer.drawText(10, 5, ["one", "two"], style);
        renderer.drawText(0, 0, ["three"], { ...style, fill: false });

        expect(log).toEqual([
            ["save"],
            ["font =", "20px serif"],
            ["textAlign =", "center"],
            ["textBaseline =", "middle"],
            ["fillStyle =", "white"],
            ["fillText", "one", 10, 5],
            ["fillText", "two", 10, 30],
            ["restore"],
            ["save"],
            ["font =", "20px serif"],
            ["textAlign =", "center"],
            ["textBaseline =", "middle"],
            ["strokeStyle =", "white"],
            ["lineWidth =", 1],
            ["strokeText", "three", 0, 0],
            ["restore"],
        ]);
    });

    test('"start" and "end" follow the page\'s direction: on a right-to-left page, "start" is the right side', function () {
        const style: TextStyle = {
            font: "20px serif",
            color: "white",
            fill: true,
            textAlign: "start",
            textBaseline: "top",
            lineHeight: 20,
        };
        const aligned = () =>
            log
                .filter(([call]) => call === "textAlign =")
                .map(([, value]) => value);

        try {
            renderer.drawText(0, 0, ["hi"], style);
            renderer.drawText(0, 0, ["hi"], { ...style, textAlign: "end" });
            document.dir = "rtl";
            renderer.drawText(0, 0, ["hi"], style);
            renderer.drawText(0, 0, ["hi"], { ...style, textAlign: "end" });
            renderer.drawText(0, 0, ["hi"], { ...style, textAlign: "left" });
        } finally {
            document.dir = "";
        }

        expect(aligned()).toEqual(["left", "right", "right", "left", "left"]);
    });

    test("draw2D() gives the context, cut to the box, and restores it after (even when the function throws)", function () {
        const draw = vi.fn((ctx: CanvasRenderingContext2D) => {
            ctx.fillStyle = "red";
        });

        renderer.draw2D(-5, -5, 10, 10, draw);

        expect(draw).toHaveBeenCalledTimes(1);
        expect(log).toEqual([
            ["save"],
            ["beginPath"],
            ["rect", -5, -5, 10, 10],
            ["clip"],
            ["beginPath"],
            ["fillStyle =", "red"],
            ["restore"],
        ]);

        log.length = 0;

        expect(() =>
            renderer.draw2D(0, 0, 1, 1, () => {
                throw new Error("oops");
            }),
        ).toThrow("oops");
        expect(log[log.length - 1]).toEqual(["restore"]);
    });

    test("draw2D() draws a Drawing2D in each frame, like a function (redraw() changes its version)", function () {
        const draw = vi.fn();
        const drawing = new Drawing2D(draw);

        renderer.draw2D(0, 0, 1, 1, drawing);
        renderer.draw2D(0, 0, 1, 1, drawing);
        expect(draw).toHaveBeenCalledTimes(2);
        expect(log.filter((call) => call[0] === "clip")).toHaveLength(2);

        expect(drawing.version).toBe(0);
        drawing.redraw();
        expect(drawing.version).toBe(1);
    });

    test("drawGPU() calls the drawing's fallback() with the box, and restores the context after (even when it throws)", function () {
        const fallback = vi.fn(
            (
                drawn: Renderer,
                _x: number,
                _y: number,
                _width: number,
                _height: number,
            ) => {
                drawn.translate(5, 5);
            },
        );
        const render = vi.fn();
        const drawing = new (class extends GPUDrawing {
            override render() {
                render();
            }

            override fallback(
                drawn: Renderer,
                x: number,
                y: number,
                width: number,
                height: number,
            ) {
                fallback(drawn, x, y, width, height);
            }
        })();

        renderer.drawGPU(-5, -5, 10, 20, drawing);

        expect(render).not.toHaveBeenCalled();
        expect(fallback).toHaveBeenCalledWith(renderer, -5, -5, 10, 20);
        expect(log).toEqual([["save"], ["translate", 5, 5], ["restore"]]);

        log.length = 0;
        fallback.mockImplementation(() => {
            throw new Error("oops");
        });

        expect(() => renderer.drawGPU(0, 0, 1, 1, drawing)).toThrow("oops");
        expect(log).toEqual([["save"], ["restore"]]);
    });

    test("drawGPU() draws nothing without a fallback(), and redraw() changes the drawing's version", function () {
        const drawing = new (class extends GPUDrawing {
            override render() {}
        })();

        renderer.drawGPU(0, 0, 10, 10, drawing);
        expect(log).toEqual([["save"], ["restore"]]);

        expect(drawing.animated).toBe(true);
        expect(drawing.version).toBe(0);
        drawing.redraw();
        expect(drawing.version).toBe(1);
    });
});

/**
 * A radial gradient that keeps its color stops.
 */
interface FakeGradient {
    args: number[];
    stops: [number, string][];
    addColorStop(offset: number, color: string): void;
}

describe("Canvas2DRenderer shockwaves", function () {
    test("one that moves nothing isn't drawn", function () {
        const start = log.length;

        renderer.beginFrame();
        renderer.drawShockwave(0, 0, 10, 0, 5);
        renderer.drawShockwave(0, 0, 10, 10, 0);
        renderer.drawShockwave(0, 0, -1, 10, 5);
        renderer.drawShockwave(0, 0, NaN, 10, 5);
        renderer.drawShockwave(0, 0, 10, Infinity, 5);
        renderer.drawShockwave(0, 0, 10, 10, NaN);
        renderer.endFrame();
        expect(log.slice(start).map(([name]) => name)).toEqual(["clearRect"]);
    });
});

describe("Canvas2DRenderer lights", function () {
    let lights: ReturnType<typeof fakeContext>;
    let gradients: FakeGradient[];
    let main: HTMLCanvasElement;

    /**
     * The light map's canvas (once it's made).
     */
    function lightCanvas() {
        return lights.values.canvas as HTMLCanvasElement | undefined;
    }

    beforeEach(function () {
        gradients = [];
        lights = fakeContext({
            getTransform: () => "the transform",
            createRadialGradient: (...args: number[]) => {
                const gradient: FakeGradient = {
                    args,
                    stops: [],
                    addColorStop(offset, color) {
                        this.stops.push([offset, color]);
                    },
                };

                gradients.push(gradient);
                lights.log.push(["createRadialGradient", ...args]);
                return gradient;
            },
        });

        // the light map's canvas (the renderer's has a context of its own)
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
            function (this: HTMLCanvasElement) {
                lights.values.canvas = this;
                return lights.ctx as any;
            },
        );

        main = document.createElement("canvas");
        main.width = 200;
        main.height = 100;

        const fake = fakeContext({ getTransform: () => "the transform" });

        main.getContext = (() => fake.ctx) as any;
        log = fake.log;
        renderer = new Canvas2DRenderer(main);
    });

    test("a canvas without an ambient light has no light map, and draws no lights", function () {
        renderer.beginFrame();
        renderer.drawLight(10, 10, 50, "#ffffff", 1, 2);
        renderer.endFrame();

        expect(lightCanvas()).toBe(undefined);
        expect(log).toEqual([["clearRect", 0, 0, 200, 100]]);
    });

    test("a lit frame starts the light map with the ambient light (over darkness), adds the lights in the coordinate system, and multiplies what was drawn by it", function () {
        renderer.beginFrame("#203040");
        renderer.fillRect(0, 0, 10, 10, "red");
        renderer.drawLight(5, 6, 10, "#ffa500", 1, 2);
        renderer.endFrame();

        expect(lightCanvas()?.width).toBe(200);
        expect(lightCanvas()?.height).toBe(100);
        expect(lights.log).toEqual([
            ["setTransform", 1, 0, 0, 1, 0, 0],
            ["globalCompositeOperation =", "source-over"],
            ["fillStyle =", "black"],
            ["fillRect", 0, 0, 200, 100],
            ["fillStyle =", "#203040"],
            ["fillRect", 0, 0, 200, 100],
            ["globalCompositeOperation =", "lighter"],
            ["createRadialGradient", 5, 6, 0, 5, 6, 10],
            ["setTransform", "the transform"],
            ["beginPath"],
            ["arc", 5, 6, 10, 0, 2 * Math.PI],
            ["fillStyle =", gradients[0]],
            ["fill"],
        ]);
        expect(log).toEqual([
            ["clearRect", 0, 0, 200, 100],
            ["fillStyle =", "red"],
            ["fillRect", 0, 0, 10, 10],
            ["save"],
            ["setTransform", 1, 0, 0, 1, 0, 0],
            ["globalAlpha =", 1],
            ["globalCompositeOperation =", "destination-over"],
            ["fillStyle =", "black"],
            ["fillRect", 0, 0, 200, 100],
            ["globalCompositeOperation =", "multiply"],
            ["drawImage", lightCanvas(), 0, 0],
            ["restore"],
        ]);
    });

    test("a light fades from its color (times its intensity and the opacity) at its center, to nothing at its edge", function () {
        renderer.beginFrame("black");
        renderer.multiplyOpacity(0.5);
        renderer.drawLight(0, 0, 10, "rgb(255, 128, 0)", 4, 1);
        renderer.drawLight(0, 0, 10, "rgb(255, 128, 0)", 1, 0);

        const [fading, disc] = gradients;
        const offsets = fading.stops.map(([offset]) => offset);
        const at = (offset: number) =>
            fading.stops.find((stop) => stop[0] === offset)?.[1];

        // twice the color is past white, and the stops are closer together towards the edge
        expect(fading.stops[0]).toEqual([0, "rgb(255, 255, 0)"]);
        expect(at(0.75)).toBe("rgb(128, 64, 0)");
        expect(fading.stops.at(-1)).toEqual([1, "rgb(0, 0, 0)"]);
        expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
        expect(offsets[1] - offsets[0]).toBeGreaterThan(
            offsets[offsets.length - 1] - offsets[offsets.length - 2],
        );

        // a falloff of 0 is a disc (of half the color, with the opacity)
        expect(disc.stops.at(-2)?.[1]).toBe("rgb(128, 64, 0)");
        expect(disc.stops.at(-1)?.[1]).toBe("rgb(0, 0, 0)");
    });

    test("a light without a radius or any light isn't drawn", function () {
        renderer.beginFrame("black");
        renderer.drawLight(0, 0, 0, "#ffffff", 1, 2);
        renderer.drawLight(0, 0, 10, "#ffffff", 0, 2);
        renderer.drawLight(0, 0, 10, "rgba(255, 255, 255, 0)", 1, 2);
        renderer.multiplyOpacity(0);
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);

        expect(gradients).toHaveLength(0);
    });

    test("lightCount is how many lights the last frame drew (not the ones without a radius or any light, nor on a canvas without an ambient light)", function () {
        expect(renderer.lightCount).toBe(0);

        renderer.beginFrame();
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2); // not lit
        renderer.endFrame();
        expect(renderer.lightCount).toBe(0);

        renderer.beginFrame("black");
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

        expect(gradients).toHaveLength(0);
        expect(log.some(([call]) => call === "drawImage")).toBe(false);

        renderer.beginFrame("black");
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);
        renderer.endFrame();

        expect(gradients).toHaveLength(1);
        expect(log.filter(([call]) => call === "drawImage")).toHaveLength(1);

        renderer.beginFrame();
        renderer.drawLight(0, 0, 10, "#ffffff", 1, 2);
        renderer.endFrame();

        expect(gradients).toHaveLength(1);
        expect(log.filter(([call]) => call === "drawImage")).toHaveLength(1);
    });

    test("the light map follows the canvas' size", function () {
        renderer.beginFrame("black");
        renderer.endFrame();

        main.width = 300;
        renderer.beginFrame("black");
        renderer.endFrame();

        expect(lightCanvas()?.width).toBe(300);
        expect(lightCanvas()?.height).toBe(100);
    });

    test("throws without a 2d context for the light map", function () {
        vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
        expect(() => renderer.beginFrame("black")).toThrow(
            "Unable to create the 2D context of the lights.",
        );
    });
});
