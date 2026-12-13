// @vitest-environment jsdom
/// <reference types="vite/client" />
import { expect, test } from "vitest";
import { Monster } from "../examples/gem_tower_defense/monster";

const kind = { health: 100, speed: 40, worth: 4, radius: 9, color: "red" };

test("a green gem deals its full poison damage at a step boundary", () => {
    const monster = new Monster(kind);
    monster.poison(3, 3);
    for (let step = 0; step < 12; step++) {
        monster.logic(0.25);
    }
    expect(monster.health).toBe(91);
});

test("a blue gem slows movement only for the part of a step before expiry", () => {
    const monster = new Monster(kind);
    const start = monster.x;
    monster.slow(0.5, 0.125);
    monster.logic(0.25);
    expect(monster.x - start).toBeCloseTo(7.5);
    monster.logic(0.25);
    expect(monster.x - start).toBeCloseTo(17.5);
});
