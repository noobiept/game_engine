// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import * as Game from "./index";
import { resetGame } from "./testing";

afterEach(() => {
    resetGame();
    vi.unstubAllGlobals();
});

function motion(matches: boolean) {
    const media = Object.assign(new EventTarget(), { matches });
    vi.stubGlobal(
        "matchMedia",
        vi.fn(() => media),
    );
    return (value: boolean) => {
        media.matches = value;
        media.dispatchEvent(
            Object.assign(new Event("change"), { matches: value }),
        );
    };
}

test("the current motion preference and its changes work before init, with one subscription", () => {
    const set = motion(false);
    const first = vi.fn(),
        second = vi.fn();
    expect(Game.prefersReducedMotion()).toBe(false);
    Game.addEventListener("reducedmotionchange", first);
    Game.addEventListener("reducedmotionchange", second);
    set(true);
    expect(Game.prefersReducedMotion()).toBe(true);
    expect(window.matchMedia).toHaveBeenCalledExactlyOnceWith(
        "(prefers-reduced-motion: reduce)",
    );
    Game.removeEventListener("reducedmotionchange", first);
    set(false);
    expect(first).toHaveBeenCalledExactlyOnceWith(true);
    expect(second.mock.calls).toEqual([[true], [false]]);
    Game.removeEventListener("reducedmotionchange");
    Game.addEventListener("reducedmotionchange", first);
    resetGame();
    motion(false);
    Game.addEventListener("reducedmotionchange", first);
    set(true); // the previous page's query
    expect(first).toHaveBeenCalledOnce();
    expect(Game.prefersReducedMotion()).toBe(false);
});

test("only opted-in properties skip. Waits, callbacks and ordinary tweens keep their timing", () => {
    motion(true);
    const o = { x: 0, opacity: 1 };
    const log: number[] = [];
    new Game.Tween(o).to({ opacity: 0 }, 2).start();
    new Game.Tween(o, { reducedMotion: "skip" })
        .to({ x: 10 }, 5)
        .call(() => log.push(o.x))
        .wait(1)
        .to({ x: 20 }, 5)
        .call(() => log.push(o.x))
        .start();
    expect(log).toEqual([10]);
    Game.Tween.update(0.5);
    expect(o).toEqual({ x: 10, opacity: 0.75 });
    Game.Tween.update(0.5);
    expect(log).toEqual([10, 20]);
    Game.Tween.update(1);
    expect(Game.Tween.getTween(o)).toBeNull();
});

test("switching during a move completes it on the next tick and respects later preference changes", () => {
    const set = motion(false);
    const o = { x: 0 };
    new Game.Tween(o, { reducedMotion: "skip" })
        .to({ x: 10 }, 2)
        .wait(1)
        .to({ x: 20 }, 1)
        .start();
    Game.Tween.update(1);
    expect(o.x).toBe(5);
    set(true);
    Game.Tween.update(0.25);
    expect(o.x).toBe(10);
    set(false);
    Game.Tween.update(1.25);
    expect(o.x).toBe(15);
});

test("an effect that restarts from its own callback can only restart once per update", () => {
    motion(true);
    const o = { x: 0 };
    function repeat() {
        new Game.Tween(o, { reducedMotion: "skip" })
            .to({ x: o.x + 1 }, 1)
            .call(repeat)
            .start();
    }
    repeat();
    expect(o.x).toBe(1);
    Game.Tween.update(0.1);
    expect(o.x).toBe(2);
});

test("layouts label the player's keys without changing the physical bindings", async () => {
    const layout = new Map([
        ["KeyW", "z"],
        ["Digit1", "&"],
        ["Semicolon", "ö"],
        ["Space", " "],
        ["Minus", "ß"],
    ]);
    vi.stubGlobal("navigator", {
        keyboard: { getLayoutMap: async () => layout },
    });
    const keys = new Game.Input({ up: "KeyW" });
    expect(await Game.Keyboard.loadLayout()).toBe(true);
    const label = Game.Keyboard.getKeyLabel;
    expect(label("KeyW")).toBe("Z");
    expect(label("Digit1")).toBe("&");
    expect(label("Semicolon")).toBe("Ö");
    expect(label("Minus")).toBe("ß");
    expect(label("Space")).toBe("Space");
    expect(label("Space", { Space: "Espace" })).toBe("Espace");
    window.dispatchEvent(
        new KeyboardEvent("keydown", { code: "KeyW", key: "z" }),
    );
    expect(keys.getKeys("up")).toEqual(["KeyW"]);
    expect(keys.isHeld("up")).toBe(true);
});

test("no browser support or a denied layout gives readable fallbacks", async () => {
    vi.stubGlobal("matchMedia", undefined);
    vi.stubGlobal("navigator", {});
    expect(Game.prefersReducedMotion()).toBe(false);
    expect(await Game.Keyboard.loadLayout()).toBe(false);
    vi.stubGlobal("navigator", {
        keyboard: {
            getLayoutMap: async () => {
                throw new Error("blocked");
            },
        },
    });
    expect(await Game.Keyboard.loadLayout()).toBe(false);
    const codes = [
        "KeyW",
        "Digit1",
        "ArrowLeft",
        "Comma",
        "Period",
        "Space",
        "Numpad4",
        "Keypad",
        "toString",
    ];
    expect(codes.map((code) => Game.Keyboard.getKeyLabel(code))).toEqual([
        "W",
        "1",
        "←",
        ",",
        ".",
        "Space",
        "Num 4",
        "Keypad",
        "toString",
    ]);
});

test("a layout request from a previous game cannot replace a newer layout after reset", async () => {
    let resolve!: (map: Map<string, string>) => void;
    const pending = new Promise<Map<string, string>>((done) => {
        resolve = done;
    });
    vi.stubGlobal("navigator", { keyboard: { getLayoutMap: () => pending } });
    const first = Game.Keyboard.loadLayout();
    resetGame();
    vi.stubGlobal("navigator", {
        keyboard: { getLayoutMap: async () => new Map([["KeyW", "z"]]) },
    });
    await Game.Keyboard.loadLayout();
    resolve(new Map([["KeyW", "w"]]));
    expect(await first).toBe(false);
    expect(Game.Keyboard.getKeyLabel("KeyW")).toBe("Z");
});
