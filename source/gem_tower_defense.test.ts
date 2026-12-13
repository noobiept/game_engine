// @vitest-environment jsdom
/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { stubCanvasContext } from "../tests/helpers";
import { resetGame } from "./testing";
import {
    GEM_COLORS,
    gemStats,
    Tower,
} from "../examples/gem_tower_defense/gems";
import { world } from "../examples/gem_tower_defense/world";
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

describe("merging gems", () => {
    beforeEach(() => {
        stubCanvasContext();
    });

    afterEach(() => {
        world.monsters.removeAllChildren();
        world.effects.removeAllChildren();
        resetGame();
        vi.restoreAllMocks();
    });

    test("only distinct live gems of equal grade can merge", () => {
        const red = new Tower(1, 1, "red");
        const blue = new Tower(3, 1, "blue");
        const green = new Tower(4, 1, "green");
        expect(red.combine(red)).toBe(false);
        expect(blue.combine(red)).toBe(true);
        expect(red.isDestroyed()).toBe(true);
        expect(blue.colors).toEqual(["red", "blue"]);
        expect(blue.grade).toBe(2);
        expect(blue.range).toBe(gemStats(2).range);
        expect(blue.combine(green)).toBe(false);
        expect(green.combine(red)).toBe(false);
        expect(green.isDestroyed()).toBe(false);
        expect(green.grade).toBe(1);
        expect(blue.grade).toBe(2);
    });

    test("matching colors upgrade without duplicating an effect", () => {
        const green = new Tower(1, 1, "green");
        green.combine(new Tower(3, 1, "green"));
        const target = new Monster(kind);
        green.dispatchEvent("collision", { collidedWith: target });
        target.logic(1);
        expect(green.colors).toEqual(["green"]);
        expect(target.health).toBeCloseTo(
            kind.health - gemStats(2).damage * 1.5,
        );
    });

    test("a mixed red and blue gem slows both the target and nearby monsters", () => {
        const red = new Tower(1, 1, "red");
        red.combine(new Tower(3, 1, "blue"));
        const direct = new Monster(kind);
        const splash = new Monster(kind);
        const outside = new Monster(kind);
        splash.y += 30;
        outside.y += 60;
        world.monsters.addChild(direct, splash, outside);
        const slow = [direct, splash, outside].map((monster) =>
            vi.spyOn(monster, "slow"),
        );
        red.dispatchEvent("collision", { collidedWith: direct });
        expect(direct.health).toBeCloseTo(kind.health - gemStats(2).damage);
        expect(splash.health).toBeCloseTo(kind.health - gemStats(2).damage / 2);
        expect(outside.health).toBe(kind.health);
        expect(slow.map((spy) => spy.mock.calls.length)).toEqual([1, 1, 0]);
    });

    test("two mixed gems keep all four effects and count overlapping hits once", () => {
        const left = new Tower(1, 1, "red");
        left.combine(new Tower(3, 1, "blue"));
        const right = new Tower(4, 1, "yellow");
        right.combine(new Tower(5, 1, "green"));
        expect(right.combine(left)).toBe(true);
        expect(right.grade).toBe(3);
        expect(right.colors).toEqual(GEM_COLORS);

        const direct = new Monster(kind);
        const both = new Monster(kind);
        const chained = new Monster(kind);
        both.y += 30;
        chained.y += 100;
        world.monsters.addChild(direct, both, chained);
        const poison = vi.spyOn(chained, "poison");
        const slow = vi.spyOn(chained, "slow");
        right.dispatchEvent("collision", { collidedWith: direct });
        const damage = gemStats(3).damage;
        expect(direct.health).toBeCloseTo(kind.health - damage);
        expect(both.health).toBeCloseTo(kind.health - damage * 0.7);
        expect(chained.health).toBeCloseTo(kind.health - damage * 0.7 * 0.7);
        expect(poison).toHaveBeenCalledExactlyOnceWith(
            (damage * 0.7 * 0.7) / 2,
            3,
        );
        expect(slow).toHaveBeenCalledTimes(1);
    });
});
