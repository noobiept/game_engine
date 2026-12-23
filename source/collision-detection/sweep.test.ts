import { expect, test, vi } from "vitest";
import {
    Circle,
    CollisionDetection,
    Container,
    RandomStreams,
    Rectangle,
} from "../index";

const { sweep } = CollisionDetection;
const still = { x: 0, y: 0 };
const right = { x: 20, y: 0 };

function box(x: number, y = 0, width = 2, height = 2) {
    return new Rectangle({ x, y, width, height, color: "red" });
}

test("a shot can graze a circle between two samples at 20 Hz", () => {
    const shot = box(100, 100, 10);
    const target = new Circle({ x: 110, y: 107, radius: 7, color: "blue" });
    expect(shot.overlaps(target)).toBe(false);
    const time = sweep(shot, right, target);
    expect(time).toBeGreaterThan(0);
    expect(time).toBeLessThan(0.25);
    expect([shot.x, target.x]).toEqual([100, 110]);
    shot.x += 20;
    expect(shot.overlaps(target)).toBe(false);
    target.y = 109;
    expect(sweep(shot, { x: -20, y: 0 }, target)).toBeNull();
});

test("a diagonal shot crosses a moving corner between 60 Hz samples", () => {
    const shot = box(100, 100, 10);
    shot.rotation = Math.PI / 4;
    const target = box(88.1, 110, 20, 20);
    const distance = (400 * Math.SQRT1_2) / 60;
    const travel = { x: distance, y: distance };
    const drift = { x: 70 / 60, y: 0 };
    const time = sweep(shot, travel, target, drift);
    expect(time).toBeCloseTo(0.4163883751, 9);
    expect(sweep(target, drift, shot, travel)).toBeCloseTo(0.4163883751, 9);
    expect(
        [0, 0.5, 1].map((t) => {
            shot.x = shot.y = 100 + t * distance;
            target.x = 88.1 + t * drift.x;
            return shot.overlaps(target);
        }),
    ).toEqual([false, true, false]);
});

test("fractional 60 Hz steps count a laser's endpoint on the arrival update", () => {
    const laser = box(405, 200, 4);
    const enemy = box(450, 200, 20, 20);
    const travel = { x: 140 / 60, y: 0 };
    const drift = { x: 40 / 60, y: 0 };
    // The target advances for one 20 Hz update before firing.
    for (let i = 0; i < 3; i++) enemy.x += drift.x;
    for (let i = 0; i < 20; i++) {
        expect(sweep(laser, travel, enemy, drift)).toBeNull();
        laser.x += travel.x;
        enemy.x += drift.x;
    }
    expect(sweep(laser, travel, enemy, drift)).toBeCloseTo(1, 12);
    enemy.x += 0.000001;
    expect(sweep(laser, travel, enemy, drift)).toBeNull();
});

test("touching counts at either end, even for a moment or with no relative motion", () => {
    const shot = box(0);
    expect(sweep(shot, right, box(22))).toBe(1);
    expect(sweep(shot, right, box(-2))).toBe(0);
    expect(sweep(shot, right, box(1), right)).toBe(0);
    expect(sweep(shot, right, box(3), right)).toBeNull();
    expect(sweep(shot, right, box(12, 2))).toBe(0.5);
    expect(sweep(shot, right, box(12, 2.0001))).toBeNull();
    expect(sweep(shot, { x: 20, y: 20 }, box(12, 8))).toBe(0.5);
    expect(sweep(shot, still, box(-12), right)).toBe(0.5);
    expect(() => sweep(shot, { x: NaN, y: 0 }, box(1))).toThrow(RangeError);
    expect(() => sweep(shot, right, box(1), { x: 0, y: Infinity })).toThrow(
        RangeError,
    );
});

test("world-space sweeps find the first live child and refresh detached transforms", () => {
    const shot = box(2);
    const parent = new Container({ x: 10, children: shot });
    parent.scaleX = -2; // shot extends from 4 to 8
    const near = box(1);
    const far = box(6);
    const target = new Container({ x: 16, children: [near, far] });
    expect(sweep(parent, right, target)).toBeCloseTo(0.4);
    parent.x = 12;
    expect(sweep(shot, right, target)).toBeCloseTo(0.3);
    near.destroy();
    expect(sweep(shot, right, target)).toBeCloseTo(0.55);
    expect(sweep(shot, right, near)).toBeNull();
    expect(sweep(shot, right, new Container())).toBeNull();
    shot.destroy();
    expect(sweep(shot, right, target)).toBeNull();
});

test("manual queries optionally use the same one-sided masks as automatic pairs, without events", () => {
    const shot = box(0);
    const target = box(1);
    const listener = vi.fn();
    target.addEventListener("collision", listener);
    const options = { respectFilters: true };
    function check(matches: boolean) {
        for (const [a, b] of [
            [shot, target],
            [target, shot],
        ]) {
            expect(a.overlaps(b)).toBe(true);
            expect(sweep(a, still, b)).toBe(0);
            expect(a.overlaps(b, options)).toBe(matches);
            expect(sweep(a, still, b, still, options)).toBe(matches ? 0 : null);
        }
    }
    shot.category = 1;
    target.collidesWith = 1 | 4;
    check(false); // target category is zero
    target.category = 2;
    check(true);
    target.collidesWith = 4;
    check(false);
    shot.collidesWith = 2;
    check(true);
    expect(listener).not.toHaveBeenCalled();
});

test("100 seeded moving pairs agree with the first of 1025 sampled poses", () => {
    const random = new RandomStreams(42).get("shots");
    let hits = 0;
    for (let i = 0; i < 100; i++) {
        const shot = box(100, 100, 10);
        const target =
            i % 2
                ? new Circle({ radius: 7, color: "blue" })
                : box(0, 0, 20, 20);
        shot.rotation = random.float(0, Math.PI * 2);
        target.rotation = random.float(0, Math.PI * 2);
        const x = random.float(80, 120);
        const y = random.float(80, 120);
        target.setPosition(x, y);
        const path = {
            x: 20 * Math.cos(shot.rotation),
            y: 20 * Math.sin(shot.rotation),
        };
        const drift = { x: random.float(-5, 5), y: random.float(-5, 5) };
        const time = sweep(shot, path, target, drift);
        let sampled = null;
        for (let n = 0; n <= 1024; n++) {
            const t = n / 1024;
            shot.setPosition(100 + path.x * t, 100 + path.y * t);
            target.setPosition(x + drift.x * t, y + drift.y * t);
            if (shot.overlaps(target)) {
                sampled = t;
                hits++;
                break;
            }
        }
        if (sampled === null) expect(time).toBeNull();
        else {
            expect(time).toBeLessThanOrEqual(sampled);
            expect(time).toBeGreaterThan(sampled - 1 / 1024);
        }
    }
    expect(hits).toBeGreaterThan(10);
    expect(hits).toBeLessThan(90);
});
