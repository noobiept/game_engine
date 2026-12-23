import { expect, test } from "vitest";
import { Circle } from "../../source/index";
import { Round, shoot } from "./round";

test("a line of drones and a cluster give each weapon a different hit list", () => {
    const { ship } = new Round();
    const drone = (dx: number, dy = 0) =>
        new Circle({
            x: ship.x + dx,
            y: ship.y + dy,
            radius: 10,
            color: "red",
        });
    const near = drone(80);
    const far = drone(180);
    const neighbor = drone(80, 40);
    const behind = drone(-60);
    const enemies = [behind, far, near, neighbor];
    expect(shoot(ship, far, 0, enemies).victims).toEqual([near]);
    expect(shoot(ship, far, 1, enemies).victims).toEqual([near, far]);
    expect(shoot(ship, far, 2, enemies).victims).toEqual([near, neighbor]);
});

test("diagonal movement keeps full speed and aim, and releasing the controls stops the ship", () => {
    const round = new Round();
    const { ship } = round;
    const from = { x: ship.x, y: ship.y };
    const aim = { x: from.x - 100, y: from.y };
    round.step(0.2, { x: 1, y: 1 }, aim, false, 0);
    expect(Math.hypot(ship.x - from.x, ship.y - from.y)).toBeCloseTo(37);
    expect(ship.rotation).toBeCloseTo(
        Math.atan2(aim.y - ship.y, aim.x - ship.x),
    );
    const position = [ship.x, ship.y];
    round.step(0.2, { x: 0, y: 0 }, aim, false, 0);
    expect([ship.x, ship.y]).toEqual(position);
});

test("the same volley survives the round at a fixed rate and a finished run stops scoring", () => {
    const run = new Round();
    for (let frame = 0; frame < 60 * 30; frame++)
        run.step(1 / 60, { x: 0, y: 0 }, undefined, true, 0);
    expect(run.finished).toBe(true);
    expect(run.remaining).toBe(0);
    expect(run.hull).toBe(3);
    expect(run.score).toBeGreaterThan(3000);
    const score = run.score;
    run.step(1, { x: 1, y: 0 }, undefined, true, 0);
    expect(run.score).toBe(score);
});
