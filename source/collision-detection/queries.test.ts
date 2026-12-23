import { expect, test, vi } from "vitest";
import {
    Circle,
    CollisionDetection,
    Container,
    RandomStreams,
    Rectangle,
} from "../index";

const { sweep, sweepAll, raycast, queryArea } = CollisionDetection;
const origin = { x: 0, y: 0 };
const travel = { x: 20, y: 0 };

function box(x: number, y = 0) {
    return new Rectangle({ x, y, width: 2, height: 2, color: "red" });
}

test("a piercing shot hits each target once, in travel order with stable ties", () => {
    const shot = box(0);
    const first = box(6);
    const second = box(6);
    const last = box(22);
    const missed = box(23);
    const targets = [last, second, missed, first, shot, second];
    const hits = sweepAll(shot, travel, targets);
    expect(hits.map((h) => h.fraction)).toEqual([0.2, 0.2, 1]);
    expect(hits[0].target).toBe(second);
    expect(hits[1].target).toBe(first);
    expect(hits[2].target).toBe(last);
    expect(hits[2].point).toEqual(travel);
    expect(shot.x).toBe(0);
    expect(targets[0]).toBe(last);
});

test("the same moving hits and blast positions are obtained before and after movement", () => {
    const shot = box(2);
    const parent = new Container({ x: 5, children: shot });
    const moving = box(23);
    const waiting = box(21);
    const targets = new Set([waiting, moving]);
    const targetDisplacement = (t: Rectangle) =>
        t === moving ? { x: -8, y: 0 } : origin;
    const before = sweepAll(shot, travel, targets, { targetDisplacement });
    expect(before.map((h) => h.fraction)).toEqual([0.5, 0.6]);
    expect(before[0].point).toEqual({ x: 17, y: 0 });
    parent.x += 20;
    moving.x -= 8;
    expect(
        sweepAll(shot, travel, targets, { targetDisplacement, fromEnd: true }),
    ).toEqual(before);
    expect(
        sweep(shot, travel, moving, targetDisplacement(moving), {
            fromEnd: true,
        }),
    ).toBe(0.5);
    expect([parent.x, shot.x, moving.x]).toEqual([25, 2, 15]);
});

test("100 seeded moving pairs agree before and after travel, including initial overlap", () => {
    const rng = new RandomStreams(42).get("shots");
    for (let i = 0; i < 100; i++) {
        const shot = box(0);
        shot.rotation = rng.float(-3, 3);
        const target = new Circle({
            x: rng.float(-5, 25),
            y: rng.float(-10, 10),
            radius: 7,
            color: "blue",
        });
        const drift = { x: rng.float(-10, 10), y: rng.float(-5, 5) };
        const before = sweep(shot, travel, target, drift);
        shot.x += travel.x;
        target.addToPosition(drift.x, drift.y);
        const after = sweep(shot, travel, target, drift, { fromEnd: true });
        if (before === null) expect(after).toBeNull();
        else expect(after).toBeCloseTo(before, 10);
    }
});

test("a finite ray hits the closest edge of transformed children, including start and end points", () => {
    const diamond = box(0);
    diamond.rotation = Math.PI / 4;
    const group = new Container({ x: 10, children: [box(5), diamond] });
    const hit = raycast(origin, travel, [box(20), group]);
    expect(hit?.target).toBe(group);
    expect(hit?.point.x).toBeCloseTo(10 - Math.SQRT2);
    expect(hit?.fraction).toBeCloseTo((10 - Math.SQRT2) / 20);
    expect(raycast(origin, travel, [box(21)])?.fraction).toBe(1);
    expect(raycast(origin, travel, [box(21.001)])).toBeNull();
    expect(raycast(origin, origin, [box(1)])?.fraction).toBe(0);
    expect(raycast(origin, origin, [box(2)])).toBeNull();
    expect(raycast(travel, origin, [box(9)])?.point).toEqual({ x: 10, y: 0 });
    diamond.destroy();
    expect(raycast(origin, travel, [group])?.point.x).toBe(14);
});

test("queries respect filters on request and ignore destroyed, empty and duplicate targets", () => {
    const blast = new Circle({
        radius: 5,
        color: "orange",
        category: 1,
        collidesWith: 2,
    });
    const enemy = box(5.5);
    enemy.category = 2;
    const friendly = box(4);
    friendly.category = 4;
    const gone = box(0);
    gone.destroy();
    const listener = vi.fn();
    enemy.addEventListener("collision", listener);
    const targets = [gone, new Container(), friendly, blast, enemy, enemy];
    const filtered = { respectFilters: true };
    expect(queryArea(blast, targets.values())).toEqual([friendly, enemy]);
    expect(queryArea(blast, targets, filtered)).toEqual([enemy]);
    expect(sweepAll(blast, travel, targets, filtered)).toEqual([
        { target: enemy, fraction: 0, point: origin },
    ]);
    expect(raycast(origin, travel, [gone, friendly, enemy])?.target).toBe(
        friendly,
    );
    expect(listener).not.toHaveBeenCalled();
    blast.destroy();
    expect(queryArea(blast, targets)).toEqual([]);
    expect(sweepAll(blast, travel, targets)).toEqual([]);
    expect(sweepAll(new Container(), travel, targets)).toEqual([]);
});

test("invalid paths fail before returning misleading hits", () => {
    const bad = { x: NaN, y: 0 };
    expect(() => raycast(bad, travel, [])).toThrow(RangeError);
    expect(() => sweepAll(box(0), bad, [])).toThrow(RangeError);
    expect(() =>
        sweepAll(box(0), travel, [box(0)], { targetDisplacement: () => bad }),
    ).toThrow(RangeError);
});
