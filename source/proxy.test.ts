// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as Game from "./index";
import { advanceFrame, resetGame, stubCanvasContext } from "./testing";

// Vue's ref() and reactive() hand out a Proxy of an object, which then reaches the engine's methods as `this`.
// JavaScript's #private members throw there, unlike TypeScript's `private` ones.
const reactive = <Value extends object>(value: Value) => new Proxy(value, {});

beforeEach(async () => {
    stubCanvasContext();
    await Game.init({
        container: document.body,
        width: 100,
        height: 100,
        startPaused: true,
    });
});

afterEach(() => {
    resetGame();
    vi.unstubAllGlobals();
});

test("an element in a Proxy moves and is drawn between fixed steps", () => {
    const player = reactive(
        new Game.Rectangle({ width: 10, height: 10, color: "red" }),
    );
    Game.addElement(player);
    Game.setFixedTimestep(0.1);
    Game.addToGameLoop(() => player.addToPosition(10, 0));
    advanceFrame(0.25);
    expect([player.x, player.deltaX]).toEqual([20, 10]);
});

test("a tween in a Proxy runs to its end", () => {
    const target = { x: 0 };
    const move = reactive(new Game.Tween(target).to({ x: 10 }, 0.2));
    move.start();
    Game.step(0.1);
    expect([target.x, move.active]).toEqual([5, true]);
    Game.step(0.1);
    expect([target.x, move.active]).toEqual([10, false]);
});

test("controls in a Proxy hear the release of a gamepad that disconnects", () => {
    const buttons = Array.from({ length: 16 }, (_, index) => ({
        pressed: index === 0, // A
    }));
    let pads = [
        { index: 0, connected: true, mapping: "standard", axes: [], buttons },
    ];
    vi.stubGlobal("navigator", { getGamepads: () => pads });
    const keys = reactive(new Game.Keyboard({ jump: "GamepadA" }));
    Game.step(0.1);
    pads = [];
    let released = false;
    Game.addToGameLoop(() => {
        released = keys.wasReleased("jump");
    });
    Game.step(0.1);
    expect(released).toBe(true);
});
