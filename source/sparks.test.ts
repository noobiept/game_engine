// @vitest-environment jsdom
import { seededRandom } from "@drk4/utilities";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Canvas } from "./canvas";
import { Rectangle } from "./rectangle";
import { Sparks } from "./sparks";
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

/**
 * Random numbers that are the given ones, in turn (for each spark: its angle, its duration and its distance).
 */
function numbers(...values: number[]) {
    let index = 0;

    return () => values[index++ % values.length];
}

/**
 * Where the sparks are drawn (and how faded), with their lights.
 */
function drawn(sparks: Sparks) {
    const renderer = new RecordingRenderer();

    sparks.draw(renderer);

    return renderer.calls.slice(5, -1);
}

describe("Sparks", function () {
    test("fly out from its position (slowing down) and fade, each with its light, and it's destroyed once the last one fades", function () {
        // to the right, for all of the duration, two thirds of the distance; and down, for half of it, all of it
        const sparks = new Sparks({
            x: 10,
            y: 20,
            count: 2,
            color: "white",
            lightColor: "orange",
            size: 2,
            distance: 30,
            duration: 0.8,
            light: 10,
            intensity: 1.5,
            random: numbers(0, 1, 0.5, 0.25, 0, 1),
        });

        expect(drawn(sparks)).toEqual([
            { method: "save", args: [] },
            { method: "multiplyOpacity", args: [1] },
            { method: "fillCircle", args: [0, 0, 2, "white"] },
            { method: "drawLight", args: [0, 0, 10, "orange", 1.5, 2] },
            { method: "restore", args: [] },
            { method: "save", args: [] },
            { method: "multiplyOpacity", args: [1] },
            { method: "fillCircle", args: [0, 0, 2, "white"] },
            { method: "drawLight", args: [0, 0, 10, "orange", 1.5, 2] },
            { method: "restore", args: [] },
        ]);

        // a quadratic ease out: three quarters of the way at half the time
        sparks.logic(0.2);

        const calls = drawn(sparks);
        const [first, second] = [calls[2].args, calls[7].args] as number[][];

        expect(calls[1].args).toEqual([0.75]);
        expect(first[0]).toBeCloseTo(20 * 0.4375);
        expect(first[1]).toBeCloseTo(0);
        expect(calls[6].args).toEqual([0.5]);
        expect(second[0]).toBeCloseTo(0);
        expect(second[1]).toBeCloseTo(30 * 0.75);

        // the second one is gone
        sparks.logic(0.3);
        expect(drawn(sparks)).toHaveLength(5);
        expect(sparks.isDestroyed()).toBe(false);

        sparks.logic(0.3);
        expect(sparks.isDestroyed()).toBe(true);
        expect(drawn(sparks)).toEqual([]);
    });

    test("are in its coordinate system: its position, scale, rotation and opacity", function () {
        const renderer = new RecordingRenderer();
        const sparks = new Sparks({ x: 10, y: 20, count: 1 });

        sparks.opacity = 0.5;
        sparks.scaleX = 2;
        sparks.draw(renderer);

        expect(renderer.calls.slice(0, 5)).toEqual([
            { method: "save", args: [] },
            { method: "multiplyOpacity", args: [0.5] },
            { method: "translate", args: [10, 20] },
            { method: "rotate", args: [0] },
            { method: "scale", args: [2, 1] },
        ]);
        expect(renderer.calls.at(-1)).toEqual({ method: "restore", args: [] });
    });

    test("have defaults: golden, with lights of their color (none with a light of 0), and a whole number of them", function () {
        const sparks = new Sparks({ count: 3.7, random: numbers(0) });

        expect(sparks).toMatchObject({
            count: 3,
            color: "#ffd27a",
            lightColor: "#ffd27a",
            size: 1.5,
            light: 16,
            intensity: 1.2,
        });
        expect(
            drawn(sparks).filter((call) => call.method === "drawLight"),
        ).toEqual(
            [
                [0, 0, 16, "#ffd27a", 1.2, 2],
                [0, 0, 16, "#ffd27a", 1.2, 2],
                [0, 0, 16, "#ffd27a", 1.2, 2],
            ].map((args) => ({ method: "drawLight", args })),
        );

        const dark = new Sparks({ count: 2, light: 0 });

        expect(drawn(dark).some((call) => call.method === "drawLight")).toBe(
            false,
        );
        expect(new Sparks({ count: -2 }).count).toBe(0);
    });

    test("last from half of the duration to all of it (the longest one ends it), and fly from a third of the distance to all of it", function () {
        const short = new Sparks({
            count: 1,
            distance: 30,
            duration: 1,
            random: numbers(0, 0, 0),
        });

        short.logic(0.49);
        expect(drawn(short)[2].args[0]).toBeGreaterThan(9.9); // almost all of its 10 pixels
        short.logic(0.01);
        expect(short.isDestroyed()).toBe(true);

        // without sparks, it ends in the first update
        const none = new Sparks({ count: 0 });

        none.logic(0.01);
        expect(none.isDestroyed()).toBe(true);
    });

    test("have no shape: they don't collide, nor get the mouse events", function () {
        const wall = new Rectangle({
            x: 50,
            y: 50,
            width: 40,
            height: 40,
            color: "gray",
            category: 2,
            collidesWith: 1,
        });
        const sparks = new Sparks({
            x: 50,
            y: 50,
            count: 10,
            category: 1,
            collidesWith: 2,
        });
        const collisions = vi.fn();

        sparks.addEventListener("collision", collisions);
        wall.addEventListener("collision", collisions);
        canvas.addChild(wall, sparks);
        CollisionDetection.checkCollision();

        expect(collisions).not.toHaveBeenCalled();
        expect(sparks.getVertices()).toBe(null);
        expect(sparks.intersect(50, 50)).toEqual([]);
    });

    test("cloning consumes no random numbers", function () {
        const random = seededRandom(17);
        const sparks = new Sparks({ count: 6, random });
        const state = random.getState();
        const globalRandom = vi.spyOn(Math, "random");

        const clone = sparks.clone();

        expect(globalRandom).not.toHaveBeenCalled();
        expect(random.getState()).toBe(state);
        expect(clone["_sparks"]).not.toBe(sparks["_sparks"]);
        sparks.logic(0.1);
        clone.logic(0.1);
        expect(drawn(clone)).toEqual(drawn(sparks));
    });

    test("a clone has the same sparks, from the start", function () {
        const sparks = new Sparks({
            x: 10,
            y: 20,
            count: 4,
            color: "white",
            lightColor: "orange",
            size: 2,
            light: 10,
            intensity: 1.5,
            duration: 2,
            random: numbers(0, 0.5, 1), // each lasts 1.5 seconds
        });

        sparks.opacity = 0.5;
        sparks.scaleX = 2;
        sparks.logic(0.1);

        const clone = sparks.clone();

        expect(clone).toBeInstanceOf(Sparks);
        expect(clone).toMatchObject({
            x: 10,
            y: 20,
            count: 4,
            color: "white",
            lightColor: "orange",
            size: 2,
            light: 10,
            intensity: 1.5,
            opacity: 0.5,
            scaleX: 2,
        });
        expect(drawn(clone)).not.toEqual(drawn(sparks)); // at the start

        clone.logic(0.1);
        expect(drawn(clone)).toEqual(drawn(sparks));

        clone.logic(1.39);
        expect(clone.isDestroyed()).toBe(false);
        clone.logic(0.01);
        expect(clone.isDestroyed()).toBe(true);
        expect(sparks.isDestroyed()).toBe(false);
    });
});
