// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { _endUpdate } from "../../source/keyboard";
import { controls, join } from "./controls";
import { resetGame } from "../../source/testing";

const connected = new Set<number>();

beforeEach(() => {
    connected.clear();
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () =>
            [0, 1, 2, 3].map((index) =>
                connected.has(index) ? { index, connected: true } : null,
            ),
    });
});

afterEach(() => {
    resetGame();
    Reflect.deleteProperty(navigator, "getGamepads");
});

function twoPlayers() {
    const first = controls(document.createElement("div"), "first");
    const second = controls(document.createElement("div"), "second");
    return {
        first,
        second,
        pads: () => [first.keys.gamepad, second.keys.gamepad],
    };
}

test("a held jump key stays down, and an attack is a single press", () => {
    const { read } = controls(document.createElement("div"), "solo");
    const press = (type: string, code: string) =>
        window.dispatchEvent(new KeyboardEvent(type, { code }));
    press("keydown", "KeyW");
    press("keydown", "KeyK");
    expect(read()).toMatchObject({ jump: true, attack: "kick" });
    _endUpdate(1 / 60);
    expect(read()).toMatchObject({ jump: true, attack: undefined });
    press("keyup", "KeyW");
    _endUpdate(1 / 60);
    expect(read().jump).toBe(false);
});

describe("Iron Clash players joining with gamepads", () => {
    test("each one goes to the first player who needs it, and stays with them", () => {
        const { first, second, pads } = twoPlayers();
        for (const pad of [0, 1, 2]) connected.add(pad);
        expect(pads()).toEqual([null, null]);
        join([second, first], 1);
        expect(pads()).toEqual([null, 1]);
        join([second, first], 1);
        expect(pads()).toEqual([null, 1]);
        join([second, first], 0);
        expect(pads()).toEqual([0, 1]);
        join([second, first], 2);
        expect(pads()).toEqual([0, 1]);
        expect(first.onGamepad && second.onGamepad).toBe(true);
    });

    test("a new one replaces one that was unplugged", () => {
        const { first, second, pads } = twoPlayers();
        for (const pad of [0, 1, 3]) connected.add(pad);
        join([first, second], 0);
        join([first, second], 1);
        // It can come back to the same player.
        connected.delete(1);
        connected.add(1);
        join([first, second], 1);
        expect(pads()).toEqual([0, 1]);
        connected.delete(1);
        join([first, second], 3);
        expect(pads()).toEqual([0, 3]);
    });

    test("a single player can use any of them", () => {
        const { keys } = controls(document.createElement("div"), "solo");
        expect(keys.gamepad).toBeUndefined();
    });

    test("two players don't share any key", () => {
        const { first, second } = twoPlayers();
        const moves = ["left", "right", "jump", "crouch"] as const;
        const attacks = ["punch", "kick", "special"] as const;
        const keys = (player: typeof first) =>
            [...moves, ...attacks]
                .flatMap((action) => player.keys.getKeys(action))
                .filter((key) => !key.startsWith("Gamepad"));
        expect(keys(first)).toHaveLength(10);
        expect(keys(first).filter((key) => second.keys.hasKey(key))).toEqual(
            [],
        );
    });
});
