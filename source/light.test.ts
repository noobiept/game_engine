// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Canvas } from "./canvas";
import { Container } from "./container";
import { Light } from "./light";
import { Rectangle } from "./rectangle";
import { RecordingRenderer } from "./testing";
import { CheckAll } from "./collision-detection/collision_check_all";
import * as CollisionDetection from "./collision-detection/collision_detection";
import { stubCanvasContext } from "../tests/helpers";

let canvas: Canvas;

beforeEach(function () {
    stubCanvasContext();
    CollisionDetection.init(new CheckAll());
    canvas = new Canvas({ width: 200, height: 100 });
});

afterEach(function () {
    vi.restoreAllMocks();
});

describe("Light", function () {
    test("is white, as bright as its color, and fades quadratically, by default", function () {
        const light = new Light({ x: 10, y: 20, radius: 50 });

        expect([light.x, light.y, light.radius]).toEqual([10, 20, 50]);
        expect(light.color).toBe("white");
        expect(light.intensity).toBe(1);
        expect(light.falloff).toBe(2);
    });

    test("draws its light in its coordinate system (its position, scale and opacity), with its settings as they are", function () {
        const renderer = new RecordingRenderer();
        const light = new Light({
            x: 10,
            y: 20,
            radius: 50,
            color: "orange",
            intensity: 1.5,
            falloff: 1,
        });

        light.opacity = 0.5;
        light.scaleX = 2;
        light.draw(renderer);

        light.radius = 60;
        light.intensity = 0.5;
        light.draw(renderer);

        expect(renderer.calls.slice(0, 7)).toEqual([
            { method: "save", args: [] },
            { method: "multiplyOpacity", args: [0.5] },
            { method: "translate", args: [10, 20] },
            { method: "scale", args: [2, 1] },
            { method: "rotate", args: [0] },
            {
                method: "drawLight",
                args: [0, 0, 50, "orange", 1.5, 1],
            },
            { method: "restore", args: [] },
        ]);
        expect(renderer.callsTo("drawLight")[1]).toEqual([
            0,
            0,
            60,
            "orange",
            0.5,
            1,
        ]);
    });

    test("has no shape: it doesn't collide, nor gets the mouse events, nor adds to its container's shape", function () {
        const wall = new Rectangle({
            x: 50,
            y: 50,
            width: 40,
            height: 40,
            color: "gray",
            category: 2,
            collidesWith: 1,
        });
        const light = new Light({
            x: 50,
            y: 50,
            radius: 100,
            category: 1,
            collidesWith: 2,
        });
        const container = new Container({ x: 150, y: 50 });
        const inContainer = new Light({ radius: 100 });
        const collisions = vi.fn();

        container.addChild(
            new Rectangle({ width: 10, height: 10, color: "red" }),
            inContainer,
        );
        light.addEventListener("collision", collisions);
        wall.addEventListener("collision", collisions);
        light.addEventListener("click", collisions);
        canvas.addChild(wall, light, container);

        CollisionDetection.checkCollision();

        expect(collisions).not.toHaveBeenCalled();
        expect(light.getVertices()).toBe(null);
        expect(light.toAxisAligned()).toBe(null);
        expect(light.intersect(50, 50)).toEqual([]);
        expect(container.getVertices()).toHaveLength(1);
        expect(canvas.getChildrenIn(50, 50)).toEqual([wall]);
    });

    test("clone() copies its settings", function () {
        const light = new Light({
            x: 10,
            y: 20,
            radius: 50,
            color: "orange",
            intensity: 1.5,
            falloff: 1,
        });

        light.opacity = 0.5;

        const clone = light.clone();

        expect(clone).not.toBe(light);
        expect([clone.x, clone.y, clone.radius, clone.color]).toEqual([
            10,
            20,
            50,
            "orange",
        ]);
        expect([clone.intensity, clone.falloff, clone.opacity]).toEqual([
            1.5, 1, 0.5,
        ]);
    });
});

describe("Canvas.ambientLight", function () {
    test("isn't set by default, and is given to the renderer when it's set (or taken away)", function () {
        const renderer = canvas.getRenderer();
        const setAmbientLight = vi.spyOn(renderer, "setAmbientLight");

        expect(canvas.ambientLight).toBe(null);

        canvas.ambientLight = "#101018";
        expect(canvas.ambientLight).toBe("#101018");

        canvas.ambientLight = null;
        expect(canvas.ambientLight).toBe(null);
        expect(setAmbientLight.mock.calls).toEqual([["#101018"], [null]]);
    });

    test("can be set when the canvas is created", function () {
        const lit = new Canvas({
            width: 10,
            height: 10,
            ambientLight: "black",
        });

        expect(lit.ambientLight).toBe("black");
    });
});
