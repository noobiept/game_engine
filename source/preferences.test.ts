// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import * as Game from "./index";
import { resetGame } from "./testing";

afterEach(() => {
    resetGame();
    vi.unstubAllGlobals();
});

function motion(matches: boolean) {
    const queries: (EventTarget & { matches: boolean })[] = [];
    vi.stubGlobal(
        "matchMedia",
        vi.fn(() => {
            const media = Object.assign(new EventTarget(), { matches });
            queries.push(media);
            return media;
        }),
    );
    return (value: boolean) => {
        matches = value;
        for (const media of queries) media.matches = value;
        for (const media of queries)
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
    // One query for all reads and a second one for all listeners.
    expect(window.matchMedia).toHaveBeenCalledTimes(2);
    expect(window.matchMedia).toHaveBeenCalledWith(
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

test.each([false, true])(
    "hold keeps the same schedule with reduced motion set to %s",
    (reduced) => {
        motion(reduced);
        const target = { x: 0, size: 1 };
        const moved = vi.fn();
        const cleared = vi.fn();
        const tween = new Game.Tween(target, { reducedMotion: "hold" })
            .to({ x: 50 }, 0.1)
            .call(moved)
            .to({ size: 0 }, 0.3)
            .call(cleared)
            .start();
        Game.Tween.update(0.05);
        expect(target.x).toBe(reduced ? 0 : 25);
        expect(moved).not.toHaveBeenCalled();
        Game.Tween.update(0.05);
        expect(target.x).toBe(50);
        expect(moved).toHaveBeenCalledOnce();
        Game.Tween.update(0.15);
        expect(target.size).toBe(reduced ? 1 : 0.5);
        expect(cleared).not.toHaveBeenCalled();
        Game.Tween.update(0.15);
        expect(target.size).toBe(0);
        expect(cleared).toHaveBeenCalledOnce();
        expect(tween.active).toBe(false);
    },
);

test("a change to reduced motion holds the current position without losing time between steps", () => {
    const set = motion(false);
    const target = { x: 0 };
    const tween = new Game.Tween(target, { reducedMotion: "hold" })
        .to({ x: 10 }, 1)
        .wait(0.5)
        .to({ x: 20 }, 1)
        .start();
    Game.Tween.update(0.5);
    set(true);
    Game.Tween.update(0.25);
    expect(target.x).toBe(5);
    Game.Tween.update(1);
    expect(target.x).toBe(10);
    set(false);
    Game.Tween.update(0.25);
    expect(target.x).toBe(15);
    Game.Tween.update(0.5);
    expect(tween.active).toBe(false);
    expect(target.x).toBe(20);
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
    expect(o.x).toBe(10);
    expect(log).toEqual([]);
    Game.Tween.update(0.5);
    expect(log).toEqual([10]);
    expect(o).toEqual({ x: 10, opacity: 0.75 });
    Game.Tween.update(0.4);
    expect(o.x).toBe(10);
    Game.Tween.update(0.1); // the wait still ends one second after the start
    expect(o.x).toBe(20);
    expect(log).toEqual([10]);
    Game.Tween.update(1);
    expect(log).toEqual([10, 20]);
    expect(Game.Tween.getTween(o)).toBeNull();
});

test("the callback of a skipped move can use the tween that start() returns", () => {
    motion(true);
    const o = { x: 0 };
    const spin: Game.Tween = new Game.Tween(o, { reducedMotion: "skip" })
        .to({ x: 10 }, 1)
        .call(() => spin.remove())
        .to({ x: 20 }, 1)
        .start();
    Game.Tween.update(0.1);
    expect(o.x).toBe(10);
    expect(Game.Tween.getTween(o)).toBeNull();
});

test("a loop that waits for each skipped move leaves the page its turn", async () => {
    motion(true);
    const o = { x: 0 };
    let turns = 0;
    let playing = true;
    const loop = (async () => {
        // stop on our own, so the broken version fails instead of freezing the test
        while (playing && turns < 50) {
            turns++;
            await new Promise<void>((resolve) => {
                new Game.Tween(o, { reducedMotion: "skip" })
                    .to({ x: turns }, 1)
                    .call(resolve)
                    .start();
            });
        }
    })();
    await new Promise((resolve) => setTimeout(resolve));
    expect(turns).toBe(1);
    Game.Tween.update(0.1);
    await new Promise((resolve) => setTimeout(resolve));
    expect(turns).toBe(2);
    playing = false;
    Game.Tween.update(0.1);
    await loop;
});

test.each([0, 0.05])(
    "a skipped tween that extends itself takes one turn per update, with a wait of %s",
    (wait) => {
        motion(true);
        const o = { x: 0 };
        const steps = vi.fn(() => {
            tween
                .to({ x: o.x + 1 }, 1)
                .wait(wait)
                .call(steps);
        });
        const tween = new Game.Tween(o, { reducedMotion: "skip" });
        steps();
        tween.start();
        for (let update = 1; update <= 3; update++) {
            Game.Tween.update(0.1);
            expect(steps).toHaveBeenCalledTimes(1 + update);
        }
    },
);

test("starting a tween again while a callback waits doesn't lose the callback", () => {
    motion(true);
    const done = vi.fn();
    const tween = new Game.Tween({ x: 0 }, { reducedMotion: "skip" })
        .to({ x: 10 }, 1)
        .call(done);
    tween.start().start();
    Game.Tween.update(0.1);
    expect(done).toHaveBeenCalledOnce();

    // the callback comes first the next time, so there's nothing to wait for
    tween.to({ x: 20 }, 1).start();
    tween.call(done).start();
    expect(done).toHaveBeenCalledTimes(2);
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
