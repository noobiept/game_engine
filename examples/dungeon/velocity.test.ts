import { describe, expect, test } from "vitest";
import { Velocity } from "./velocity";

describe("Dungeon velocity example", () => {
    const speed = 122;
    const deceleration = speed ** 2 / (2 * 7);

    test.each([30, 60, 144])(
        "a diagonal release glides seven pixels at %i Hz",
        (hz) => {
            const velocity = new Velocity({ speed, deceleration });
            const held = velocity.update(-1, 1, 1 / hz);
            expect(Math.hypot(held.x, held.y)).toBeCloseTo(speed / hz, 10);
            let x = 0;
            let y = 0;
            for (let step = 0; step < hz; step++) {
                const move = velocity.update(0, 0, 1 / hz);
                x += move.x;
                y += move.y;
            }
            expect(x).toBeCloseTo(-7 * Math.SQRT1_2, 10);
            expect(y).toBeCloseTo(7 * Math.SQRT1_2, 10);
            expect(velocity.update(0, 0, 1).y).toBe(0);
        },
    );

    test("turning takes over during braking and stop cancels the glide", () => {
        const velocity = new Velocity({ speed, deceleration });
        velocity.update(1, 0, 0.1);
        expect(velocity.update(0, 0, 0.05).x).toBeGreaterThan(0);
        const turn = velocity.update(0, -1, 0.1);
        expect(turn.x).toBe(0);
        expect(turn.y).toBeCloseTo(-12.2);
        velocity.stop();
        const stopped = velocity.update(0, 0, 1);
        expect(Math.hypot(stopped.x, stopped.y)).toBe(0);
    });

    test("a partial acceleration step includes time at full speed and can stop instantly", () => {
        const velocity = new Velocity({ speed: 100, acceleration: 200 });
        expect(velocity.update(1, 0, 0.25).x).toBeCloseTo(6.25);
        expect(velocity.update(1, 0, 0.75).x).toBeCloseTo(68.75);
        expect(velocity.update(0, 0, 1).x).toBe(0);
    });
});
