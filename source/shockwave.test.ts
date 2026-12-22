// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Canvas } from "./canvas";
import { Shockwave } from "./shockwave";
import { Rectangle } from "./rectangle";
import type { Renderer } from "./renderer/renderer";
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
 * The radius, thickness and strength that a shockwave is drawn with.
 */
function drawn(wave: Shockwave) {
    const renderer = new RecordingRenderer();

    wave.draw(renderer);

    const calls = renderer.callsTo("drawShockwave");

    expect(calls).toHaveLength(1);
    expect(calls[0].slice(0, 2)).toEqual([0, 0]); // around its position
    return calls[0].slice(2);
}

describe("Shockwave", function () {
    test("a 5.1 renderer skips waves and draws additive elements normally", () => {
        const recording = new RecordingRenderer();
        const renderer: Renderer = recording;
        renderer.setBlend = undefined;
        renderer.drawShockwave = undefined;
        new Shockwave({ radius: 40 }).draw(renderer);
        new Rectangle({ width: 8, height: 8, color: "red", blend: "add" }).draw(
            renderer,
        );
        expect(recording.callsTo("fillRect")).toHaveLength(1);
        expect(recording.callsTo("save").length).toBe(
            recording.callsTo("restore").length,
        );
    });

    test("spreads out to its radius (quickly at first) while it weakens, and is destroyed at the end", function () {
        const wave = new Shockwave({
            radius: 200,
            thickness: 50,
            strength: 20,
            duration: 1,
        });

        canvas.addChild(wave);
        expect(drawn(wave)).toEqual([0, 50, 20]);

        // a quadratic ease out: three quarters of the way at half the time
        canvas.logic(0.5);
        expect(drawn(wave)).toEqual([150, 50, 10]);
        expect(wave.isDestroyed()).toBe(false);

        canvas.logic(0.5);
        expect(wave.isDestroyed()).toBe(true);
    });

    test("a duration that isn't above 0 ends in the first update", function () {
        for (const duration of [0, -1, NaN]) {
            const wave = new Shockwave({ radius: 40, duration });

            wave.logic(0.01);
            expect(wave.isDestroyed()).toBe(true);
        }
    });

    test("has no shape", function () {
        expect(new Shockwave({ radius: 40 }).vertices).toBe(null);
    });

    test("a clone starts again, with the same settings", function () {
        const wave = new Shockwave({
            x: 10,
            y: 20,
            radius: 100,
            thickness: 30,
            strength: -8,
            duration: 2,
        });

        wave.opacity = 0.5;
        wave.logic(1);

        const clone = wave.clone();

        expect([clone.x, clone.y, clone.opacity]).toEqual([10, 20, 0.5]);
        expect(clone.duration).toBe(2);
        expect(drawn(clone)).toEqual([0, 30, -8]);
    });
});
