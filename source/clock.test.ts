import { expect, test, vi } from "vitest";
import { Clock } from "./clock";
import { Container } from "./container";
import { Rectangle } from "./rectangle";

test("nested containers multiply time scales and skip zero without catching up", () => {
    const child = new Rectangle({ width: 1, height: 1, color: "red" });
    child.logicEnabled = true;
    const update = vi.spyOn(child, "logic");
    const inner = new Container({ children: child, timeScale: 0.5 });
    const outer = new Container({ children: inner, timeScale: 0.25 });
    outer.logic(1);
    expect(update).toHaveBeenLastCalledWith(0.125);
    inner.timeScale = 0;
    outer.logic(1);
    inner.timeScale = 2;
    inner.clock.freeze(0.375);
    outer.paused = true;
    outer.logic(1);
    outer.paused = false;
    outer.logic(1);
    expect(update).toHaveBeenCalledOnce();
    const copy = inner.clone();
    expect(copy.clock.frozenFor).toBe(0.125);
    expect(copy.timeScale).toBe(2);
    outer.logic(1);
    expect(update).toHaveBeenLastCalledWith(0.25);
    expect(copy.clock.frozenFor).toBe(0.125);
});

test("a freeze lasts exactly the requested fixed steps, including overlaps", () => {
    const clock = new Clock();
    clock.freeze(0.5);
    clock.freeze(0.2);
    for (let i = 0; i < 30; i++) expect(clock.advance(1 / 60)).toBe(0);
    expect(clock.frozenFor).toBe(0);
    expect(clock.advance(1 / 60)).toBe(1 / 60);
    for (const value of [-1, NaN, Infinity]) {
        expect(() => (clock.timeScale = value)).toThrow(RangeError);
        expect(() => clock.freeze(value)).toThrow(RangeError);
    }
});
