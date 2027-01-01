// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Bitmap } from "./bitmap";
import { Canvas } from "./canvas";
import { Canvas2DRenderer } from "./renderer/canvas_2d_renderer";
import { Circle } from "./circle";
import { Container } from "./container";
import { Rectangle } from "./rectangle";
import { ScrollingBitmap, ScrollingBitmapArgs } from "./scrolling_bitmap";
import { Sprite } from "./sprite";
import { Text } from "./text";
import { RecordingRenderer } from "./testing";
import * as CollisionDetection from "./collision-detection/collision_detection";
import { stubCanvasContext } from "../tests/helpers";

/**
 * An image of the given size (jsdom doesn't load them).
 */
function makeImage(width: number, height: number) {
    const image = new Image();

    image.width = width;
    image.height = height;

    return image;
}

/**
 * The calls of an element that's drawn at (x, y), not scaled or rotated, and fully opaque, around what it draws.
 */
function placed(x: number, y: number, ...drawn: unknown[]) {
    return [
        { method: "save", args: [] },
        { method: "multiplyOpacity", args: [1] },
        { method: "translate", args: [x, y] },
        { method: "rotate", args: [0] },
        { method: "scale", args: [1, 1] },
        ...drawn,
        { method: "restore", args: [] },
    ];
}

let renderer: RecordingRenderer;

beforeEach(function () {
    stubCanvasContext();
    CollisionDetection.init();
    renderer = new RecordingRenderer();
});

afterEach(function () {
    vi.restoreAllMocks();
});

describe("how the elements draw themselves", function () {
    test("a rectangle is filled, or outlined, around its position", function () {
        const rectangle = new Rectangle({
            x: 50,
            y: 40,
            width: 20,
            height: 10,
            color: "red",
        });

        rectangle.draw(renderer);
        rectangle.fill = false;
        rectangle.draw(renderer);

        expect(renderer.calls).toEqual([
            ...placed(50, 40, {
                method: "fillRect",
                args: [-10, -5, 20, 10, "red"],
            }),
            ...placed(50, 40, {
                method: "strokeRect",
                args: [-10, -5, 20, 10, "red"],
            }),
        ]);
    });

    test("rounded corners keep the hit box and cache the drawing until the style changes", () => {
        const rect = new Rectangle({
            width: 20,
            height: 10,
            cornerRadius: 2,
            color: "red",
        });
        const copy = rect.clone();
        expect(copy.cornerRadius).toBe(2);
        expect(copy.getVertices()).toEqual(
            new Rectangle({
                width: 20,
                height: 10,
                color: "red",
            }).getVertices(),
        );
        copy.draw(renderer);
        copy.x = 50;
        copy.draw(renderer);
        copy.color = "blue";
        copy.draw(renderer);
        copy.cornerRadius = 4;
        copy.draw(renderer);
        copy.cornerRadius = 100;
        copy.fill = false;
        copy.draw(renderer);
        const [first, moved, recolored, rounder, outlined] =
            renderer.callsTo("draw2D");
        expect(first.slice(0, 4)).toEqual([-10, -5, 20, 10]);
        expect(first[4]).toBe(moved[4]);
        expect(recolored[4]).not.toBe(first[4]);
        expect(rounder[4]).not.toBe(recolored[4]);
        expect(outlined.slice(0, 4)).toEqual([-10.5, -5.5, 21, 11]);
        const ctx = { beginPath: vi.fn(), roundRect: vi.fn(), stroke: vi.fn() };
        const drawing = outlined[4];
        if (typeof drawing === "function")
            throw new Error("Expected a cached drawing");
        drawing.draw(ctx as unknown as CanvasRenderingContext2D);
        expect(ctx.roundRect).toHaveBeenCalledExactlyOnceWith(
            -10,
            -5,
            20,
            10,
            5,
        );
        expect(ctx.stroke).toHaveBeenCalledOnce();
        expect(ctx).toMatchObject({ strokeStyle: "blue", lineWidth: 1 });
    });

    test("a circle is filled around its position", function () {
        new Circle({ x: 5, y: 6, radius: 4, color: "blue" }).draw(renderer);

        expect(renderer.calls).toEqual(
            placed(5, 6, { method: "fillCircle", args: [0, 0, 4, "blue"] }),
        );
    });

    test("the opacity, scale and rotation are applied before it's drawn", function () {
        const circle = new Circle({ x: 5, y: 6, radius: 4, color: "blue" });

        circle.opacity = 2; // drawn as 1
        circle.scaleX = -1;
        circle.rotation = Math.PI / 2;
        circle.draw(renderer);
        circle.opacity = 0.25;
        circle.draw(renderer);

        expect(renderer.callsTo("multiplyOpacity")).toEqual([[1], [0.25]]);
        expect(renderer.callsTo("scale")[0]).toEqual([-1, 1]);
        expect(renderer.callsTo("rotate")[0]).toEqual([Math.PI / 2]);
    });

    test("a bitmap draws its whole image, and a sprite the part of its frame", function () {
        const image = makeImage(40, 20);
        const sprite = new Sprite({
            x: 0,
            y: 0,
            image,
            frameWidth: 10,
            frameHeight: 10,
        });

        new Bitmap({ x: 100, y: 50, image }).draw(renderer);
        sprite.setFrame(5); // the second column of the second line
        sprite.draw(renderer);

        expect(renderer.callsTo("drawImage")).toEqual([
            [image, 0, 0, 40, 20, -20, -10, 40, 20],
            [image, 10, 10, 10, 10, -5, -5, 10, 10],
        ]);
    });

    test("bitmap lights share the image transform and are cloned independently", () => {
        const image = makeImage(40, 20);
        const light = {
            radius: 10,
            color: "lime",
            intensity: 0.75,
            falloff: 0,
        };
        const bitmap = new Bitmap({ image, light, x: 12, y: 13 });
        bitmap.opacity = 0.5;
        bitmap.scaleX = -2;
        const clone = bitmap.clone();
        expect(clone.light).toEqual(light);
        expect(clone.light).not.toBe(bitmap.light);
        bitmap.light = null;
        clone.draw(renderer);
        expect(renderer.calls.map((call) => call.method)).toEqual([
            "save",
            "multiplyOpacity",
            "translate",
            "rotate",
            "scale",
            "drawImage",
            "drawLight",
            "restore",
        ]);
        expect(renderer.callsTo("multiplyOpacity")).toEqual([[0.5]]);
        expect(renderer.callsTo("scale")).toEqual([[-2, 1]]);
        bitmap.draw(renderer);
        expect(renderer.callsTo("drawLight")).toEqual([
            [0, 0, 10, "lime", 0.75, 0],
        ]);
    });

    test("sprites and split scrolling images keep one centered light when cloned", () => {
        const args = { image: makeImage(40, 20), light: { radius: 12 } };
        const sprite = new Sprite({ ...args, frameWidth: 10, frameHeight: 10 });
        sprite.clone().draw(renderer);
        for (const direction of [
            ScrollingBitmapArgs.Direction.left,
            ScrollingBitmapArgs.Direction.top,
        ]) {
            const scrolling = new ScrollingBitmap({
                ...args,
                step: 4,
                direction,
                interval: 0.1,
            });
            scrolling.logic(0.1);
            scrolling.clone().draw(renderer);
        }
        expect(renderer.callsTo("drawImage")).toHaveLength(5);
        expect(renderer.callsTo("drawLight")).toEqual(
            Array(3).fill([0, 0, 12, "white", 1, 2]),
        );
    });

    test("offsets are local to each image and a clone can aim its own light", () => {
        const image = makeImage(40, 20);
        const light = { radius: 8, offsetX: 11, offsetY: -2 };
        for (const original of [
            new Bitmap({ image, light }),
            new Sprite({ image, light, frameWidth: 10, frameHeight: 10 }),
            new ScrollingBitmap({
                image,
                light,
                step: 4,
                direction: ScrollingBitmapArgs.Direction.left,
            }),
        ]) {
            const clone = original.clone();
            if (!clone.light) throw new Error("Missing light");
            clone.light.offsetX = -7;
            original.draw(renderer);
            clone.draw(renderer);
        }
        expect(renderer.callsTo("drawLight")).toEqual(
            Array(3)
                .fill([
                    [11, -2, 8, "white", 1, 2],
                    [-7, -2, 8, "white", 1, 2],
                ])
                .flat(),
        );
    });

    test("a stretched beam leaves the image and its collision shape alone", () => {
        const car = new Bitmap({
            image: makeImage(40, 20),
            light: { radius: 24, offsetX: 31, scaleX: 1.6, scaleY: 0.75 },
        });
        const target = new Rectangle({
            x: 31,
            width: 2,
            height: 2,
            color: "red",
        });
        car.draw(renderer);
        expect(renderer.callsTo("translate")).toEqual([
            [0, 0],
            [31, 0],
        ]);
        expect(renderer.callsTo("scale")).toEqual([
            [1, 1],
            [1.6, 0.75],
        ]);
        expect(renderer.callsTo("drawLight")).toEqual([
            [0, 0, 24, "white", 1, 2],
        ]);
        expect(car.overlaps(target)).toBe(false);
        target.x = 19;
        expect(car.overlaps(target)).toBe(true);
        car.light = { radius: 24, scaleX: 0 };
        car.draw(renderer);
        expect(renderer.callsTo("drawLight")).toHaveLength(1);
    });

    test("a scrolling bitmap draws its image in two parts, split where it scrolled to", function () {
        const image = makeImage(40, 20);
        const horizontal = new ScrollingBitmap({
            image,
            direction: ScrollingBitmapArgs.Direction.left,
            step: 10,
        });
        const vertical = new ScrollingBitmap({
            image,
            direction: ScrollingBitmapArgs.Direction.top,
            step: 5,
        });

        horizontal.draw(renderer);
        expect(renderer.callsTo("drawImage")).toEqual([
            [image, 0, 0, 40, 20, -20, -10, 40, 20],
        ]);

        renderer = new RecordingRenderer();
        horizontal.scroll_left();
        horizontal.draw(renderer);
        expect(renderer.callsTo("drawImage")).toEqual([
            [image, 10, 0, 30, 20, -20, -10, 30, 20],
            [image, 0, 0, 10, 20, 10, -10, 10, 20],
        ]);

        renderer = new RecordingRenderer();
        vertical.scroll_top();
        vertical.draw(renderer);
        expect(renderer.callsTo("drawImage")).toEqual([
            [image, 0, 5, 40, 15, -20, -10, 40, 15],
            [image, 0, 0, 40, 5, -20, 5, 40, 5],
        ]);
    });

    test("a text draws its lines with its font, color and alignment (no need for Game.init())", function () {
        const text = new Text({
            x: 10,
            y: 20,
            text: "one\ntwo",
            fontSize: 12,
            fontFamily: "serif",
            color: "white",
            textAlign: "center",
            textBaseline: "middle",
            fill: false,
        });

        text.draw(renderer);

        expect(renderer.calls).toEqual(
            placed(10, 20, {
                method: "drawText",
                args: [
                    0,
                    0,
                    ["one", "two"],
                    {
                        font: "12px serif",
                        color: "white",
                        fill: false,
                        textAlign: "center",
                        textBaseline: "middle",
                        lineHeight: 12,
                    },
                ],
            }),
        );
    });

    test("a text clone preserves its outline without changing the layout box", () => {
        const text = new Text({
            text: "Score",
            color: "white",
            strokeColor: "black",
            strokeWidth: 3,
        });
        const clone = text.clone();
        text.strokeWidth = 12;
        expect(clone.width).toBe(text.width);
        clone.draw(renderer);
        expect(renderer.callsTo("drawText")[0][3]).toMatchObject({
            color: "white",
            fill: true,
            strokeColor: "black",
            strokeWidth: 3,
        });
    });

    test("a container draws its visible children inside its own coordinate system", function () {
        const shown = new Circle({ x: 1, y: 2, radius: 3, color: "red" });
        const hidden = new Circle({ x: 4, y: 5, radius: 6, color: "red" });
        const container = new Container({ x: 100, y: 200 });

        container.addChild(shown, hidden);
        hidden.visible = false;
        container.draw(renderer);

        expect(renderer.calls).toEqual(
            placed(
                100,
                200,
                ...placed(1, 2, {
                    method: "fillCircle",
                    args: [0, 0, 3, "red"],
                }),
            ),
        );
    });

    test("a canvas draws a frame of its visible elements with its renderer", function () {
        const canvas = new Canvas({ width: 100, height: 100 });
        const shown = new Circle({ x: 1, y: 2, radius: 3, color: "red" });
        const hidden = new Circle({ x: 4, y: 5, radius: 6, color: "red" });

        const frame = Canvas2DRenderer.prototype;
        const begin = vi.spyOn(frame, "beginFrame");
        const end = vi.spyOn(frame, "endFrame");
        const circle = vi.spyOn(frame, "fillCircle");
        canvas.addChild(shown, hidden);
        hidden.visible = false;
        canvas.draw();

        expect(begin).toHaveBeenCalledWith(null);
        expect(begin).toHaveBeenCalledBefore(circle);
        expect(circle).toHaveBeenCalledExactlyOnceWith(0, 0, 3, "red");
        expect(circle).toHaveBeenCalledBefore(end);
    });
});
