// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as Utilities from "@drk4/utilities";
import { Canvas } from "./canvas";
import { Flash } from "./flash";
import { Light } from "./light";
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

describe("Flash", function () {
    test("fades out over its duration (quickly at first), spreading out, and is destroyed at the end", function () {
        const flash = new Flash({
            x: 10,
            y: 20,
            radius: 40,
            color: "orange",
            intensity: 2,
            duration: 1,
            spread: 1.5,
        });

        expect(flash).toBeInstanceOf(Light);
        expect([flash.radius, flash.intensity]).toEqual([40, 2]);

        // a quadratic ease out: three quarters of the way at half the time
        flash.logic(0.5);
        expect(flash.intensity).toBeCloseTo(0.5);
        expect(flash.radius).toBeCloseTo(55);
        expect(flash.isDestroyed()).toBe(false);

        flash.logic(0.5);
        expect(flash.intensity).toBe(0);
        expect(flash.radius).toBeCloseTo(60);
        expect(flash.isDestroyed()).toBe(true);
    });

    test("keeps its radius by default, fades with the given ease, and a duration that isn't above 0 ends in the first update", function () {
        const flash = new Flash({
            radius: 40,
            duration: 2,
            ease: Utilities.Easing.linear,
        });

        flash.logic(0.5);
        expect(flash.radius).toBe(40);
        expect(flash.intensity).toBeCloseTo(0.75);

        for (const duration of [0, -1, NaN]) {
            const instant = new Flash({ radius: 40, duration });

            instant.logic(0.01);
            expect(instant.intensity).toBe(0);
            expect(instant.isDestroyed()).toBe(true);
        }
    });

    test("is updated with its canvas, and drawn like a light, where it is in the flash", async function () {
        const renderer = new RecordingRenderer();
        const flash = new Flash({
            x: 10,
            y: 20,
            radius: 40,
            intensity: 2,
            duration: 1,
            ease: Utilities.Easing.linear,
        });

        canvas.addChild(flash);
        canvas.logic(0.25);
        flash.draw(renderer);

        expect(renderer.callsTo("drawLight")).toEqual([
            [0, 0, 40, "white", 1.5, 2],
        ]);

        canvas.logic(1);
        await Promise.resolve(); // destroyed elements are taken out once the code finishes (without a game loop)
        expect(canvas.getAllChildren()).toEqual([]);
    });

    test("a clone flashes from the start", function () {
        const flash = new Flash({
            x: 10,
            y: 20,
            radius: 40,
            color: "orange",
            intensity: 2,
            falloff: 1,
            duration: 1,
            spread: 2,
        });

        flash.opacity = 0.5;
        flash.logic(0.5);

        const clone = flash.clone();

        expect(clone).toBeInstanceOf(Flash);
        expect(clone).toMatchObject({
            x: 10,
            y: 20,
            radius: 40,
            color: "orange",
            intensity: 2,
            falloff: 1,
            duration: 1,
            spread: 2,
            ease: flash.ease,
            opacity: 0.5,
        });
    });
});
