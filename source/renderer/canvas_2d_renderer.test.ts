// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { Canvas2DRenderer } from "./canvas_2d_renderer";
import { Drawing2D } from "./drawing_2d";
import type { TextStyle } from "./renderer";

/**
 * A 2d context that records, in order, the calls to its methods (`["fillRect", x, y, ...]`) and the values set on it
 * (`["fillStyle =", "red"]`). It starts with a `globalAlpha` of `1`.
 */
function fakeContext() {
    const log: unknown[][] = [];
    const values: Record<string | symbol, unknown> = { globalAlpha: 1 };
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

    return { ctx, log };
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
            ["lineWidth =", 1],
            ["strokeStyle =", "blue"],
            ["strokeRect", 5, 6, 7, 8],
            ["lineWidth =", 3],
            ["strokeStyle =", "green"],
            ["strokeRect", 5, 6, 7, 8],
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
            ["font =", "20px serif"],
            ["textAlign =", "center"],
            ["textBaseline =", "middle"],
            ["fillStyle =", "white"],
            ["fillText", "one", 10, 5],
            ["fillText", "two", 10, 30],
            ["font =", "20px serif"],
            ["textAlign =", "center"],
            ["textBaseline =", "middle"],
            ["strokeStyle =", "white"],
            ["strokeText", "three", 0, 0],
        ]);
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
});
