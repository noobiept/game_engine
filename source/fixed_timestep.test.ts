// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as Game from "./game";
import { Container } from "./container";
import { Keyboard } from "./keyboard";
import * as Motion from "./motion";
import { ParticleEmitter } from "./particle_emitter";
import { Rectangle } from "./rectangle";
import { Tween } from "./tween";
import { createFrameDriver, setDocumentHidden } from "../tests/helpers";

/**
 * A canvas context that does nothing, but records where the elements are drawn (`translate()`, `scale()` and
 * `rotate()`), and the `globalAlpha` they set before it (their opacity, as the context always gives `1`).
 */
function recordDrawing() {
    const drawn: {
        x: number;
        y: number;
        scaleX: number;
        scaleY: number;
        rotation: number;
        opacity: number;
    }[] = [];
    let opacity = 1;
    const context = new Proxy(
        {},
        {
            get(_target, property) {
                if (property === "globalAlpha") {
                    return 1;
                }

                if (property === "translate") {
                    return (x: number, y: number) =>
                        drawn.push({
                            x,
                            y,
                            scaleX: 1,
                            scaleY: 1,
                            rotation: 0,
                            opacity,
                        });
                }

                if (property === "scale") {
                    return (scaleX: number, scaleY: number) => {
                        drawn[drawn.length - 1].scaleX = scaleX;
                        drawn[drawn.length - 1].scaleY = scaleY;
                    };
                }

                if (property === "rotate") {
                    return (rotation: number) => {
                        drawn[drawn.length - 1].rotation = rotation;
                    };
                }

                if (property === "measureText") {
                    return (text: string) => ({ width: text.length * 10 });
                }

                return () => {};
            },
            set(_target, property, value) {
                if (property === "globalAlpha") {
                    opacity = value;
                }

                return true;
            },
        },
    );

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        () => context as any,
    );

    return drawn;
}

let driver: ReturnType<typeof createFrameDriver>;
let drawn: ReturnType<typeof recordDrawing>;

beforeEach(async function () {
    drawn = recordDrawing();
    driver = createFrameDriver();
    setDocumentHidden(false);

    await Game.init({ container: document.body, width: 100, height: 100 });
});

afterEach(function () {
    Game.stopGameLoop();
    Game.setTimeScale(1);
    Game.setFixedTimestep(null);
    Game.removeAllCallbacks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("Game.setFixedTimestep()", function () {
    test("the logic runs in steps of the fixed time, as many as the time that passed calls for", function () {
        const deltas: number[] = [];

        Game.setFixedTimestep(1 / 60);
        Game.addToGameLoop((deltaTime) => deltas.push(deltaTime));

        driver.run(144, 144); // a second at 144Hz
        expect(deltas.length).toBeGreaterThanOrEqual(59);
        expect(deltas.length).toBeLessThanOrEqual(60);
        expect(new Set(deltas)).toEqual(new Set([1 / 60]));

        deltas.length = 0;
        driver.run(60, 60); // a second at 60Hz, a step per frame
        expect(deltas).toHaveLength(60);

        deltas.length = 0;
        driver.run(30, 30); // a second at 30Hz, two steps per frame
        expect(deltas).toHaveLength(60);
    });

    test("the elements are drawn between the last two steps, so they move smoothly", function () {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });

        Game.addElement(rect);
        Game.setFixedTimestep(1 / 30);

        // 1 pixel per step
        Game.addToGameLoop(() => (rect.x += 1));

        driver.run(40, 120); // a third of a second at 120Hz (4 frames per step)

        // after the first step, each frame moves a quarter of a pixel
        const positions = drawn.map((draw) => draw.x).slice(4);
        const moves = positions.slice(1).map((x, a) => x - positions[a]);

        for (const move of moves) {
            expect(move).toBeCloseTo(0.25, 6);
        }

        // the drawing is a step behind the logic
        expect(drawn[drawn.length - 1].x).toBeLessThan(rect.x);
        expect(drawn[drawn.length - 1].x).toBeGreaterThanOrEqual(rect.x - 1);
    });

    test("an element that doesn't move is drawn exactly where it is (not off by a rounding error)", function () {
        const rect = new Rectangle({
            x: 123.4,
            y: 45.6,
            width: 10,
            height: 10,
            color: "red",
        });

        rect.opacity = 0.7;
        rect.scaleX = 1.3;
        Game.addElement(rect);
        Game.setFixedTimestep(1 / 60);

        // a second at 144Hz, with the frames at many points between two steps
        driver.run(144, 144);

        expect(drawn).toHaveLength(144);

        for (const draw of drawn) {
            expect(draw.x).toBe(123.4);
            expect(draw.y).toBe(45.6);
            expect(draw.opacity).toBe(0.7);
            expect(draw.scaleX).toBe(1.3);
        }
    });

    test.each<Record<string, number>>([
        { x: 25, y: 55 },
        { left: 20, bottom: 60 },
        { right: 30, top: 50 },
    ])(
        "skipping a move to %o snaps the transform for one step and preserves both deltas",
        (position) => {
            vi.spyOn(Motion, "prefersReducedMotion").mockReturnValue(true);
            const rect = new Rectangle({ width: 10, height: 10, color: "red" });
            Game.addElement(rect);
            Game.setFixedTimestep(0.1);
            const style = { rotation: 1, scaleX: 2, scaleY: 3, opacity: 0.5 };
            Game.addToGameLoop(
                () =>
                    new Tween(rect, { reducedMotion: "skip" })
                        .to({ ...position, ...style }, 1)
                        .start(),
                { interval: false },
            );
            driver.frame(150);
            expect(drawn.at(-1)).toEqual({ x: 25, y: 55, ...style });
            expect([rect.deltaX, rect.deltaY]).toEqual([25, 55]);

            Game.addToGameLoop(() => rect.addToPosition(10, -10));
            driver.frame(100);
            expect(drawn.at(-1)).toEqual({ x: 30, y: 50, ...style });
            expect([rect.deltaX, rect.deltaY]).toEqual([10, -10]);
        },
    );

    test("an element moved with resetInterpolation(), or just added, is drawn where it is", function () {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });
        let teleport = false;

        Game.addElement(rect);
        Game.setFixedTimestep(1 / 30);
        Game.addToGameLoop(function () {
            if (teleport) {
                rect.x = 500;
                rect.resetInterpolation();
                teleport = false;
            }
        });

        driver.run(8, 120);
        teleport = true;
        driver.run(4, 120); // a step happens in one of these frames

        expect(drawn[drawn.length - 1].x).toBe(500);

        const other = new Rectangle({
            x: 50,
            width: 10,
            height: 10,
            color: "blue",
        });

        Game.addElement(other);
        drawn.length = 0;
        driver.run(1, 120);
        expect(drawn[drawn.length - 1].x).toBe(50);
    });

    test("turning the fixed timestep on again draws the elements where they are (not from where they were then)", function () {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });

        Game.addElement(rect);
        Game.setFixedTimestep(1 / 30);
        driver.run(8, 120);

        // moved a long way while it was off
        Game.setFixedTimestep(null);
        Game.addToGameLoop(() => (rect.x = 500));
        driver.run(4, 120);

        Game.setFixedTimestep(1 / 30);
        drawn.length = 0;
        driver.run(2, 120); // no step yet

        expect(drawn.map((draw) => draw.x)).toEqual([500, 500]);
    });

    test("resuming after a manual step keeps its position and deltas until the next fixed step", () => {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });
        Game.addElement(rect);
        Game.setFixedTimestep(0.05);
        Game.addToGameLoop(() => (rect.x += 10));
        driver.frame(55);
        Game.stopGameLoop();
        Game.step(0.05);
        Game.startGameLoop();
        driver.frame(5);
        expect(drawn.slice(-2).map((draw) => draw.x)).toEqual([20, 20]);
        expect(rect.deltaX).toBe(10);
    });

    test("the drawing doesn't jump back when the loop resumes", function () {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });

        Game.addElement(rect);
        Game.setFixedTimestep(1 / 30);
        Game.addToGameLoop(() => (rect.x += 1));

        driver.run(11, 120); // ends between two steps
        const beforePause = drawn[drawn.length - 1].x;

        setDocumentHidden(true);
        setDocumentHidden(false);
        driver.run(1, 120);

        expect(drawn[drawn.length - 1].x).toBeGreaterThanOrEqual(beforePause);
    });

    test("the rotation is drawn the short way around", function () {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });
        let step = 0;

        rect.rotation = 3.1;
        Game.addElement(rect);
        Game.setFixedTimestep(1 / 30);
        Game.addToGameLoop(function () {
            step++;

            if (step === 2) {
                rect.rotation = -3.1; // 0.08 radians further, across the -PI/PI border
            }
        });

        driver.run(12, 120);

        // between the two, it's drawn near PI (not around 0)
        for (const draw of drawn) {
            expect(Math.abs(draw.rotation)).toBeGreaterThan(3);
        }
    });

    test("an opacity past 0 or 1 (from an ease function that goes past the end value) is drawn as 0 or 1", function () {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });
        const opacities = [1, 1.5, -0.5];
        let step = 0;

        Game.addElement(rect);

        // without a fixed timestep (the canvas would ignore a `globalAlpha` of -0.5, and draw it fully opaque)
        rect.opacity = -0.5;
        driver.run(2);
        expect(drawn[drawn.length - 1].opacity).toBe(0);

        rect.opacity = 1.5;
        driver.run(2);
        expect(drawn[drawn.length - 1].opacity).toBe(1);

        // and in between the steps
        Game.setFixedTimestep(1 / 30);
        Game.addToGameLoop(function () {
            rect.opacity = opacities[Math.min(step, opacities.length - 1)];
            step++;
        });
        drawn.length = 0;

        driver.run(16, 120);

        const drawnOpacities = drawn.map((draw) => draw.opacity);

        expect(
            drawnOpacities.every((opacity) => opacity >= 0 && opacity <= 1),
        ).toBe(true);
        expect(drawnOpacities).toContain(0);
        expect(drawnOpacities).toContain(1);
        expect(
            drawnOpacities.some((opacity) => opacity > 0 && opacity < 1),
        ).toBe(true);
    });

    test("a scale that changes sign (a flipped sprite) isn't drawn squashed in between", function () {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });
        let step = 0;

        Game.addElement(rect);
        Game.setFixedTimestep(1 / 30);
        Game.addToGameLoop(function () {
            step++;

            if (step === 2) {
                rect.scaleX = -1; // turn left
            }

            if (step === 3) {
                rect.scaleY = 2; // a scale that doesn't change sign is still drawn in between
            }
        });

        driver.run(16, 120);

        expect(
            drawn.map((draw) => draw.scaleX).every((x) => Math.abs(x) === 1),
        ).toBe(true);
        expect(drawn.some((draw) => draw.scaleY > 1 && draw.scaleY < 2)).toBe(
            true,
        );
    });

    test("without a fixed timestep, the logic runs once per frame, with the time that passed", function () {
        const deltas: number[] = [];

        Game.setFixedTimestep(1 / 60);
        Game.setFixedTimestep(null);
        expect(Game.getFixedTimestep()).toBe(null);

        Game.addToGameLoop((deltaTime) => deltas.push(deltaTime));
        driver.run(10, 144);

        expect(deltas).toHaveLength(10);
        expect(deltas[0]).toBeCloseTo(1 / 144, 6);
    });

    test("switching to variable timing in an update finishes the frame", () => {
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });
        Game.addElement(rect);
        Game.setFixedTimestep(1 / 60);
        const deltas: number[] = [];
        Game.addToGameLoop((dt) => {
            // Bound the test so a regression can't hang the runner.
            if (dt === null || deltas.length >= 2) {
                throw new Error(
                    "Extra update after disabling the fixed timestep",
                );
            }
            deltas.push(dt);
            if (deltas.length === 1) Game.setFixedTimestep(null);
            rect.x += 10;
        });
        driver.frame(40);
        expect(deltas).toEqual([1 / 60]);
        expect(drawn[0].x).toBe(10);
        driver.frame(10);
        expect(deltas).toEqual([1 / 60, 0.01]);
    });

    test("a microsecond step only runs when enough time has elapsed", () => {
        Game.setFixedTimestep(1e-6);
        let steps = 0;
        Game.addToGameLoop(() => {
            if (++steps > 1)
                throw new Error("Extra update at zero elapsed time");
        });
        driver.frame(0.0005);
        expect(steps).toBe(0);
        driver.frame(0.0005);
        expect(steps).toBe(1);
    });

    test("a step too small to subtract fails before entering an endless loop", () => {
        Game.setFixedTimestep(Number.MIN_VALUE);
        Game.addToGameLoop(() => {
            throw new Error("Unexpected step");
        });
        expect(() => driver.frame(16)).toThrow(RangeError);
        expect(driver.pending).toBe(0);
    });

    test("throws a RangeError for a time that isn't a positive number", function () {
        expect(() => Game.setFixedTimestep(0)).toThrow(RangeError);
        expect(() => Game.setFixedTimestep(-1)).toThrow(RangeError);
        expect(() => Game.setFixedTimestep(NaN)).toThrow(RangeError);
        expect(() => Game.setFixedTimestep(Infinity)).toThrow(RangeError);
    });

    test("a key pressed during frames without a step counts in the next step", function () {
        const controls = new Keyboard({ fire: "Space" });
        const pressed: boolean[] = [];

        Game.setFixedTimestep(1 / 30);
        Game.addToGameLoop(() => pressed.push(controls.wasPressed("fire")));

        driver.run(4, 120); // a step
        document.body.dispatchEvent(
            new KeyboardEvent("keydown", { code: "Space", bubbles: true }),
        );
        driver.run(8, 120); // two more steps

        expect(pressed.filter((value) => value)).toHaveLength(1);

        controls.destroy();
        window.dispatchEvent(new Event("blur"));
    });
});

describe("ParticleEmitter with a fixed timestep", () => {
    function fall() {
        const y: number[] = [];
        const rain = new ParticleEmitter({
            gravity: 200,
            create: () => ({ vy: 100, lifetime: 0.35 }),
            drawParticle: (_, particle) => y.push(particle.y),
        });
        const group = new Container({ children: rain });
        Game.addElement(group);
        Game.setFixedTimestep(0.1);
        rain.burst(1);
        return { y, group, rain };
    }

    test("particles are drawn along their path between the last two steps", () => {
        const { y } = fall();
        driver.frame(0);
        y.length = 0;
        for (let i = 0; i < 8; i++) driver.frame(25);
        // Position at the drawn time, one step behind the simulation.
        const path = (t: number) => 100 * t + 100 * t * t;
        expect(y.slice(3)).toEqual(
            [0, 0.025, 0.05, 0.075, 0.1].map((t) => expect.closeTo(path(t))),
        );
    });

    test("paused particles stay in place, and new ones wait for their birth", () => {
        const { y, group, rain } = fall();
        for (let i = 0; i < 4; i++) driver.frame(50);
        group.paused = true;
        driver.frame(100);
        y.length = 0;
        for (let i = 0; i < 4; i++) driver.frame(25);
        expect(new Set(y).size).toBe(1);
        group.paused = false;
        rain.clear();
        rain.rate = 10;
        y.length = 0;
        // Born halfway through a step, so it's hidden until the drawing gets there.
        rain.logic(0.05);
        driver.frame(100);
        expect(rain.count).toBe(1);
        expect(y).toHaveLength(0);
        driver.frame(75);
        expect(y).toHaveLength(1);
    });
});

describe("setTimeScale()", () => {
    test("zero skips variable callbacks and elements while drawing and resumes without catching up", () => {
        const rect = new Rectangle({
            width: 1,
            height: 1,
            color: "red",
            logicEnabled: true,
        });
        const logic = vi.spyOn(rect, "logic");
        const callback = vi.fn(() => rect.x++);
        Game.addElement(rect);
        Game.addToGameLoop(callback);
        Game.setTimeScale(0);
        driver.frame(100);
        driver.frame(100);
        expect(drawn.map(({ x }) => x)).toEqual([0, 0]);
        expect(callback).not.toHaveBeenCalled();
        expect(logic).not.toHaveBeenCalled();
        Game.setTimeScale(1);
        driver.frame(20);
        expect(logic).toHaveBeenCalledExactlyOnceWith(0.02);
        expect(rect.x).toBe(1);
    });

    test("a fixed step can freeze the game before the next step of the same frame", () => {
        const rect = new Rectangle({ width: 1, height: 1, color: "red" });
        Game.addElement(rect);
        Game.setFixedTimestep(0.01);
        Game.addToGameLoop(() => {
            rect.x++;
            if (rect.x === 1) Game.setTimeScale(0);
        });
        driver.frame(60);
        driver.frame(100);
        expect(drawn.map(({ x }) => x)).toEqual([1, 1]);
        Game.setTimeScale(1);
        driver.frame(10);
        expect(rect.x).toBe(2);
    });

    test("slows down the fixed steps and draws between them", () => {
        const element = new Rectangle({ width: 1, height: 1, color: "red" });
        const steps: number[] = [];
        Game.addElement(element);
        Game.setFixedTimestep(0.1);
        Game.addToGameLoop((deltaTime) => {
            steps.push(deltaTime);
            element.x += 10;
        });
        Game.setTimeScale(0.25);
        expect(Game.getTimeScale()).toBe(0.25);

        driver.frame(0);
        const positions: number[] = [];
        for (let i = 0; i < 8; i++) {
            drawn.length = 0;
            driver.frame(100);
            positions.push(drawn[0].x);
        }
        // The steps are as long as always, there are just fewer of them.
        expect(steps).toEqual([0.1, 0.1]);
        // The first step is drawn a quarter of a step at a time.
        const expected = [0, 2.5, 5, 7.5, 10];
        expect(positions.slice(3)).toEqual(
            expected.map((x) => expect.closeTo(x)),
        );
    });

    test("scales a variable update and stops at zero while drawing continues", () => {
        const update = vi.fn();
        Game.addElement(new Rectangle({ width: 1, height: 1, color: "red" }));
        Game.addToGameLoop(update);
        driver.frame(0);
        update.mockClear();
        Game.setTimeScale(0.5);
        driver.frame(100);
        expect(update.mock.lastCall?.[0]).toBeCloseTo(0.05);
        Game.setFixedTimestep(0.01);
        Game.setTimeScale(0);
        update.mockClear();
        drawn.length = 0;
        driver.frame(100);
        expect(update).not.toHaveBeenCalled();
        expect(drawn.length).toBeGreaterThan(0);
    });

    test("rejects invalid scales, and a manual step isn't scaled", () => {
        for (const scale of [-1, NaN, Infinity])
            expect(() => Game.setTimeScale(scale)).toThrow(RangeError);
        const update = vi.fn();
        Game.addToGameLoop(update);
        Game.setTimeScale(0.1);
        Game.stopGameLoop();
        Game.step(0.5);
        expect(update).toHaveBeenLastCalledWith(0.5);
        Game._reset();
        expect(Game.getTimeScale()).toBe(1);
    });
});
