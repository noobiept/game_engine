// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import * as Game from "./index";
import { Keyboard } from "./keyboard";
import { Preload } from "./preload";
import { GPUDrawing } from "./renderer/gpu_drawing";
import { Rectangle } from "./rectangle";
import { Tween } from "./tween";
import {
    advanceFrame,
    RecordingRenderer,
    resetGame,
    stubAnimationFrames,
    stubCanvasContext,
} from "./testing";

let restore: (() => void)[] = [];

afterEach(function () {
    resetGame();

    for (const undo of restore) {
        undo();
    }

    restore = [];
});

async function startGame() {
    restore.push(stubCanvasContext(), stubAnimationFrames());

    await Game.init({ container: document.body, width: 100, height: 100 });
    Game.stopGameLoop();
}

describe("@drk4/game-engine/testing", function () {
    test.each([30, 60, 144])(
        "three seconds at %i Hz produce 60 fixed steps",
        async (hz) => {
            restore.push(stubCanvasContext());
            const resume = vi.fn();
            const pause = vi.fn();
            Game.addEventListener("resume", resume);
            Game.addEventListener("pause", pause);
            await Game.init({
                container: document.body,
                width: 100,
                height: 100,
                startPaused: true,
            });
            expect(resume).not.toHaveBeenCalled();
            expect(pause).not.toHaveBeenCalled();
            const draw = vi.spyOn(Game.getCanvas(), "draw");
            const update = vi.fn();
            Game.setFixedTimestep(1 / 20);
            Game.addToGameLoop(update);
            for (let i = 0; i < hz * 3; i++) advanceFrame(1 / hz);
            expect(update).toHaveBeenCalledTimes(60);
            expect(update).toHaveBeenCalledWith(1 / 20);
            expect(draw).toHaveBeenCalledTimes(hz * 3);
            expect(Game.isGameLoopRunning()).toBe(false);
        },
    );

    test("advanceFrame uses frame limits, clamping and time scale while step stays manual", async () => {
        await startGame();
        const updates: number[] = [];
        Game.addToGameLoop((dt) => updates.push(dt));
        Game.setFps(10);
        Game.setMaxDeltaTime(0.2);
        Game.setTimeScale(0.5);
        advanceFrame(0.05);
        expect(updates).toEqual([]);
        advanceFrame(0.05);
        advanceFrame(30);
        Game.step(1);
        expect(updates).toEqual([0.05, 0.1, 1]);
    });

    test("advancing requires a stopped game and a finite nonnegative duration", async () => {
        expect(() => advanceFrame(0)).toThrow(/Initialize/);
        await startGame();
        for (const dt of [-1, NaN, Infinity])
            expect(() => advanceFrame(dt)).toThrow(RangeError);
        Game.startGameLoop();
        expect(() => advanceFrame(0)).toThrow(/stop/);
    });

    test("internal helpers are absent from the engine's public exports", () => {
        for (const api of [Game, Game.Sound]) {
            expect(
                Object.keys(api).filter((name) => name.startsWith("_")),
            ).toEqual([]);
        }
    });

    test("RecordingRenderer records each call with the arguments given, and lists those of one method", function () {
        const renderer = new RecordingRenderer();
        const draw = () => {};
        const drawing = new (class extends GPUDrawing {
            override render() {}
        })();

        renderer.save();
        renderer.strokeRect(1, 2, 3, 4, "red");
        renderer.strokeRect(5, 6, 7, 8, "blue", 2);
        renderer.draw2D(0, 0, 10, 10, draw);
        renderer.drawGPU(0, 0, 10, 10, drawing);
        renderer.restore();

        expect(renderer.calls).toEqual([
            { method: "save", args: [] },
            { method: "strokeRect", args: [1, 2, 3, 4, "red"] },
            { method: "strokeRect", args: [5, 6, 7, 8, "blue", 2] },
            { method: "draw2D", args: [0, 0, 10, 10, draw] },
            { method: "drawGPU", args: [0, 0, 10, 10, drawing] },
            { method: "restore", args: [] },
        ]);
        expect(renderer.callsTo("strokeRect")).toEqual([
            [1, 2, 3, 4, "red"],
            [5, 6, 7, 8, "blue", 2],
        ]);
        expect(renderer.callsTo("fillRect")).toEqual([]);
    });

    test("RecordingRenderer records rings with default and fractional widths", () => {
        const renderer = new RecordingRenderer();
        renderer.strokeCircle(1, 2, 3, "red");
        renderer.strokeCircle(4, 5, 6, "blue", 1.5);
        expect(renderer.callsTo("strokeCircle")).toEqual([
            [1, 2, 3, "red"],
            [4, 5, 6, "blue", 1.5],
        ]);
    });

    test("RecordingRenderer's lightCount is how many times drawLight() was called", function () {
        const renderer = new RecordingRenderer();

        expect(renderer.lightCount).toBe(0);
        renderer.drawLight(0, 0, 10, "white", 1, 2);
        renderer.drawLight(5, 5, 10, "white", 1, 2);
        expect(renderer.lightCount).toBe(2);
    });

    test("stubCanvasContext() gives the canvas a 2d context (and puts the original back)", function () {
        const original = HTMLCanvasElement.prototype.getContext;
        const undo = stubCanvasContext();

        expect(stubCanvasContext()).toBe(undo); // only once
        expect(document.createElement("canvas").getContext("2d")).not.toBe(
            null,
        );

        undo();
        expect(HTMLCanvasElement.prototype.getContext).toBe(original);
    });

    test("stubAnimationFrames() never calls back (and puts the originals back)", function () {
        const original = window.requestAnimationFrame;
        const undo = stubAnimationFrames();
        let called = false;

        const id = window.requestAnimationFrame(() => (called = true));

        expect(typeof id).toBe("number");
        expect(called).toBe(false);

        undo();
        expect(window.requestAnimationFrame).toBe(original);
    });

    test("a lit game can be stepped with the canvas stub", async () => {
        await startGame();
        const canvas = Game.getCanvas();
        canvas.ambientLight = "black";
        const light = new Game.Light({ x: 50, y: 50, radius: 12 });
        const hidden = new Game.Light({ radius: 12 });
        hidden.opacity = 0;
        Game.addElement([hidden, light]);
        Game.step(1 / 60);
        expect(canvas.getRenderer().lightCount).toBe(1);
        expect(canvas.getHtmlCanvasElement().width).toBe(100);
        light.color = "rgba(0, 0, 0, 0)";
        Game.step(1 / 60);
        expect(canvas.getRenderer().lightCount).toBe(0);
    });

    test("a game can be started and updated with Game.step()", async function () {
        await startGame();

        const rect = new Rectangle({ width: 10, height: 10, color: "red" });
        Game.addElement(rect);
        Game.addToGameLoop((deltaTime) => (rect.x += 60 * deltaTime));

        Game.step(1 / 60);
        expect(rect.x).toBeCloseTo(1);
    });

    test("resetGame() leaves nothing of the game for the next test", async function () {
        await startGame();

        const rect = new Rectangle({ width: 10, height: 10, color: "red" });
        let callbacks = 0;
        let pauses = 0;
        const controls = new Keyboard({ fire: "Space" });

        Game.addElement(rect);
        Game.addToGameLoop(() => callbacks++);
        Game.addEventListener("pause", () => pauses++);
        new Tween(rect).to({ x: 100 }, 1).start();
        Game.setFixedTimestep(1 / 30);
        Preload.DATA["level"] = { cars: 3 };
        document.body.dispatchEvent(
            new KeyboardEvent("keydown", { code: "Space", bubbles: true }),
        );

        resetGame();

        // the game is out of the page, and its settings are the defaults
        expect(document.querySelector("#Game-canvasContainer")).toBe(null);
        expect(Game.isGameLoopRunning()).toBe(false);
        expect(Game.getFixedTimestep()).toBe(null);
        expect(Tween.getTween(rect)).toBe(null);
        expect(Object.keys(Preload.DATA)).toEqual([]);
        expect(controls.isHeld("fire")).toBe(false);

        // a new game doesn't run the old game's callbacks or listeners
        await startGame();
        Game.step(1 / 60);
        Game.startGameLoop();
        Game.stopGameLoop();

        expect(callbacks).toBe(0);
        expect(pauses).toBe(0);

        // the old Keyboard object doesn't keep its keys from their default action
        const event = new KeyboardEvent("keydown", {
            code: "Space",
            bubbles: true,
            cancelable: true,
        });
        document.body.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
    });

    test("resetGame() forgets how the focus moved, so a key of a test doesn't make a button of the next one reached with the keyboard", function () {
        const button = document.createElement("button");
        document.body.appendChild(button);
        new Keyboard({ fire: "Space" }); // (the engine listens to the keys from the first one on)

        function tab() {
            document.body.dispatchEvent(
                new KeyboardEvent("keydown", {
                    code: "Tab",
                    key: "Tab",
                    bubbles: true,
                }),
            );
        }

        // if Space on the button is for the game (instead of clicking it)
        function spaceIsForTheGame() {
            const controls = new Keyboard({ fire: "Space" });
            const event = new KeyboardEvent("keydown", {
                code: "Space",
                key: " ",
                bubbles: true,
                cancelable: true,
            });

            button.dispatchEvent(event);
            button.dispatchEvent(
                new KeyboardEvent("keyup", {
                    code: "Space",
                    key: " ",
                    bubbles: true,
                }),
            );
            controls.destroy();

            return event.defaultPrevented;
        }

        // the test before ended with a key, and this one focuses the button
        tab();
        resetGame();
        button.focus();
        expect(spaceIsForTheGame()).toBe(true);

        // the test before reached the button with the keyboard, and it still has the focus
        button.blur();
        tab();
        button.focus();
        resetGame();
        expect(spaceIsForTheGame()).toBe(true);

        // the test before ended as the window got the focus back, and this one reaches the button with the keyboard
        button.blur();
        window.dispatchEvent(new FocusEvent("focus"));
        resetGame();
        tab();
        button.focus();
        expect(spaceIsForTheGame()).toBe(false);

        button.remove();
    });

    test("resetGame() works before Game.init() too", function () {
        expect(() => resetGame()).not.toThrow();
    });
});
