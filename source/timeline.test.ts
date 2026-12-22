import { describe, expect, test, vi } from "vitest";
import { Clock } from "./clock";
import { InputBuffer } from "./input_buffer";
import { RandomStreams } from "./random";
import { Timeline, type Simulation } from "./timeline";

/** Its position depends on every earlier input, a random stream and a freeze. */
class Walker implements Simulation<number, unknown, string> {
    x = 0;
    taken = 0; // part of the state
    steps = 0; // work done by this object
    readonly streams = new RandomStreams(5);
    readonly clock = new Clock();
    readonly buffer = new InputBuffer<"jump">(0.05);

    step(input: number) {
        this.steps++;
        if (input === 9) {
            this.buffer.press("jump");
            this.clock.freeze(0.03);
        }
        const result = "step " + this.taken++;
        if (!this.clock.advance(1 / 60)) return result;
        this.x = this.x * 0.5 + input + this.streams.get("wind").next();
        if (this.buffer.wasPressedWithin("jump")) this.x += 100;
        this.buffer.advance(1 / 60);
        return result;
    }

    getState() {
        return {
            x: this.x,
            taken: this.taken,
            streams: this.streams.getState(),
            clock: this.clock.getState(),
            buffer: this.buffer.getState(),
        };
    }

    setState(state: ReturnType<Walker["getState"]>) {
        this.x = state.x;
        this.taken = state.taken;
        this.streams.setState(state.streams);
        this.clock.setState(state.clock);
        this.buffer.setState(state.buffer);
    }
}

function walk(steps: number, args?: ConstructorParameters<typeof Timeline>[1]) {
    const walker = new Walker();
    const timeline = new Timeline(walker, args);
    const path = [walker.x];
    for (let i = 0; i < steps; i++) {
        timeline.step(i % 11 === 10 ? 9 : i % 4);
        path.push(walker.x);
    }
    return { walker, timeline, path };
}

describe("Timeline", () => {
    test("returns to any step exactly, in any order", () => {
        const { walker, timeline, path } = walk(200, { interval: 16 });
        expect([timeline.start, timeline.position, timeline.end]).toEqual([
            0, 200, 200,
        ]);
        for (const position of [200, 3, 0, 16, 17, 15, 199, 100, 101, 100]) {
            timeline.seek(position);
            expect(timeline.position).toBe(position);
            expect(walker.x).toBe(path[position]);
        }
        expect(timeline.end).toBe(200);
    });

    test("replays the recorded inputs one at a time and returns each result", () => {
        const { walker, timeline, path } = walk(30);
        timeline.seek(5);
        const results = [];
        while (timeline.position < timeline.end) {
            results.push(timeline.replay());
            expect(walker.x).toBe(path[timeline.position]);
        }
        expect(results).toHaveLength(25);
        expect(results.indexOf("step 5")).toBe(0);
        expect(timeline.replay()).toBeUndefined();
        expect(timeline.position).toBe(30);
    });

    test("seeking forward continues from the current step instead of a snapshot", () => {
        const { walker, timeline } = walk(200, { interval: 50 });
        timeline.seek(60);
        walker.steps = 0;
        timeline.seek(70);
        expect(walker.steps).toBe(10);
        // A snapshot on the way is closer than the current step.
        timeline.seek(155);
        expect(walker.steps).toBe(15);
    });

    test("a new step after going back replaces the later ones", () => {
        const { walker, timeline, path } = walk(100, { interval: 10 });
        timeline.seek(45);
        timeline.step(3);
        const branch = walker.x;
        expect(branch).not.toBe(path[46]);
        expect(timeline.end).toBe(46);
        expect(timeline.replay()).toBeUndefined();
        for (let i = 0; i < 30; i++) timeline.step(1);
        const last = walker.x;
        timeline.seek(46);
        expect(walker.x).toBe(branch);
        timeline.seek(76);
        expect(walker.x).toBe(last);
        timeline.seek(44);
        expect(walker.x).toBe(path[44]);
    });

    test("capture() keeps a change made between steps and drops the later ones", () => {
        const { walker, timeline, path } = walk(40, { interval: 100 });
        timeline.seek(25);
        walker.x = 1000;
        timeline.capture();
        expect(timeline.end).toBe(25);
        timeline.step(0);
        const after = walker.x;
        timeline.seek(24);
        expect(walker.x).toBe(path[24]);
        timeline.seek(26);
        expect(walker.x).toBe(after);
        timeline.seek(25);
        expect(walker.x).toBe(1000);
    });

    test("replay restores each captured change and returns the preceding step's result", () => {
        const { walker, timeline } = walk(4, { interval: 4 });
        walker.taken = 100;
        timeline.capture(); // replace the regular snapshot
        walker.taken = 200;
        timeline.capture(); // replace a capture at the same position
        expect(timeline.step(1)).toBe("step 200");
        walker.x = 42;
        timeline.capture();
        timeline.step(2);
        const end = walker.getState();

        timeline.seek(3);
        expect(timeline.replay()).toBe("step 3");
        expect(walker.taken).toBe(200);
        expect(timeline.replay()).toBe("step 200");
        expect(walker.x).toBe(42);
        timeline.replay();
        expect(walker.getState()).toEqual(end);

        timeline.seek(3);
        timeline.step(2);
        timeline.seek(3);
        timeline.replay();
        expect(walker.taken).toBe(4);
    });

    test("manual captures between automatic saves still retire old inputs and states", () => {
        const { timeline, walker } = walk(0, { interval: 10, capacity: 30 });
        for (let i = 1; i <= 2000; i++) {
            timeline.step(1);
            if (i % 5 === 0) {
                walker.x = i;
                timeline.capture();
            }
        }
        expect(timeline.start).toBe(1970);
        timeline.seek(0);
        expect(walker.x).toBe(1970);
        while (timeline.position < timeline.end) timeline.replay();
        expect(walker.x).toBe(2000);
    });

    test("reusing nested inputs and changing them during playback leaves the recording intact", () => {
        const timeline = new Timeline({
            getState: () => null,
            setState() {},
            step: (input: { buttons: string[] }) => input.buttons.pop(),
        });
        const input = { buttons: ["jump"] };
        timeline.step(input);
        input.buttons.push("kick");
        timeline.step(input);
        for (let i = 0; i < 2; i++) {
            timeline.seek(0);
            expect(timeline.replay()).toBe("jump");
            expect(timeline.replay()).toBe("kick");
        }
    });

    test("a simulation can copy inputs that structuredClone can't handle", () => {
        const timeline = new Timeline({
            getState: () => null,
            setState() {},
            copyInput: (input: { read(): number }) => {
                const value = input.read();
                return { read: () => value };
            },
            step: (input: { read(): number }) => input.read(),
        });
        let n = 1;
        timeline.step({ read: () => n });
        n++;
        timeline.seek(0);
        expect(timeline.replay()).toBe(1);
    });

    test("keeps at least the requested number of steps and forgets older ones", () => {
        const { walker, timeline, path } = walk(1000, {
            interval: 20,
            capacity: 90,
        });
        expect(timeline.end - timeline.start).toBeGreaterThanOrEqual(90);
        expect(timeline.end - timeline.start).toBeLessThan(110);
        timeline.seek(0);
        expect(timeline.position).toBe(timeline.start);
        expect(walker.x).toBe(path[timeline.start]);
        timeline.seek(2000);
        expect(timeline.position).toBe(1000);
        expect(walker.x).toBe(path[1000]);
    });

    test("a restored snapshot isn't changed by the steps after it", () => {
        const { walker, timeline, path } = walk(30, { interval: 10 });
        for (let i = 0; i < 3; i++) {
            timeline.seek(10);
            expect(walker.x).toBe(path[10]);
            timeline.seek(19);
            expect(walker.x).toBe(path[19]);
        }
    });

    test("rejects positions and settings that aren't whole steps", () => {
        const walker = new Walker();
        for (const interval of [0, -1, 1.5, NaN, Infinity])
            expect(() => new Timeline(walker, { interval })).toThrow(
                RangeError,
            );
        for (const capacity of [0, -1, 1.5, NaN])
            expect(() => new Timeline(walker, { capacity })).toThrow(
                RangeError,
            );
        const timeline = new Timeline(walker, { capacity: Infinity });
        expect(() => timeline.seek(0.5)).toThrow(RangeError);
        expect(() => timeline.seek(NaN)).toThrow(RangeError);
    });

    test("starts from the simulation's current state", () => {
        const walker = new Walker();
        walker.x = 7;
        const save = vi.spyOn(walker, "getState");
        const timeline = new Timeline(walker);
        expect(save).toHaveBeenCalledOnce();
        timeline.step(1);
        timeline.seek(0);
        expect(walker.x).toBe(7);
    });
});

describe("saved state", () => {
    test("a clock returns to its scale and remaining freeze", () => {
        const clock = new Clock();
        clock.timeScale = 0.5;
        clock.freeze(0.25);
        const state = clock.getState();
        clock.advance(1);
        clock.timeScale = 2;
        clock.setState(state);
        expect(clock.frozenFor).toBe(0.25);
        expect(clock.advance(1.25)).toBe(0.5);
    });

    test("an input buffer returns to its presses without sharing them", () => {
        const buffer = new InputBuffer<"hit" | "jump">(0.2);
        buffer.press("hit");
        buffer.advance(0.1);
        const state = buffer.getState();
        buffer.consumePress("hit");
        buffer.press("jump");
        buffer.setState(state);
        expect(buffer.wasPressedWithin("jump")).toBe(false);
        buffer.advance(0.05);
        expect(buffer.consumePress("hit")).toBe(true);
        buffer.setState(state);
        expect(buffer.wasPressedWithin("hit", 0.11)).toBe(true);
    });

    test("random streams continue with the same numbers, including ones created later", () => {
        const streams = new RandomStreams(3);
        const rain = streams.get("rain");
        rain.next();
        const state = streams.getState();
        const next = [rain.next(), streams.get("cpu").next()];
        streams.setState(state);
        expect([rain.next(), streams.get("cpu").next()]).toEqual(next);
        const copy = new RandomStreams(3);
        copy.setState(state);
        expect(copy.get("rain").next()).toBe(next[0]);
    });
});
