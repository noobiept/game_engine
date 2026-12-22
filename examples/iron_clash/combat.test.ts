import { afterEach, describe, expect, test, vi } from "vitest";
import {
    FLOOR,
    FPS,
    Opponent,
    Round,
    type Difficulty,
    type Input,
    type Inputs,
    type Name,
    type RoundState,
} from "./combat";
import { Replay, Rewind } from "./replay";
import { getTimeScale, setTimeScale } from "../../source/game";
import { RandomStreams } from "../../source/random";
import { Timeline } from "../../source/timeline";

function duel(random?: ConstructorParameters<typeof Round>[1]) {
    const round = new Round("Kael", random);
    round.player.x = 400;
    round.cpu.x = 530;
    return round;
}

function advance(
    round: Round,
    steps: number,
    player: Input = {},
    cpu: Input = {},
) {
    for (let i = 0; i < steps; i++) round.step(player, cpu);
}

describe("Iron Clash", () => {
    test.each([7, 8])(
        "attack buffer lasts eight playable frames after %i frames of stun",
        (stun) => {
            const r = duel();
            r.player.stun = stun;
            r.step({ attack: "kick" }, {});
            advance(r, stun);
            expect(r.player.move).toBe(stun === 7 ? "kick" : null);
        },
    );
    test("punch has a windup, hits once, freezes both fighters, then recovers", () => {
        const r = duel();
        const punch = r.player.stats.punch;
        r.step({ attack: "punch" }, {});
        advance(r, punch.windup - 1);
        expect(r.cpu.health).toBe(100);
        expect(r.step({}, {})).toHaveLength(1);
        const time = r.time;
        expect(r.freeze).toBeGreaterThan(0);
        advance(r, r.freeze);
        expect(r.time).toBe(time);
        expect(r.cpu.x).toBe(530);
        advance(r, 20);
        expect(r.cpu.health).toBe(100 - punch.damage);
        expect(r.cpu.x).toBeGreaterThan(530);
        expect(r.player.move).toBeNull();
    });

    test("buffering a kick during contact cancels only a successful punch", () => {
        for (const guard of [false, true]) {
            const r = duel();
            const input = { direction: guard ? 1 : 0 };
            r.step({ attack: "punch" }, input);
            advance(r, r.player.stats.punch.windup, {}, input);
            r.step({ attack: "kick" }, input);
            advance(r, r.freeze + 1, {}, input);
            expect(r.player.move).toBe(guard ? "punch" : "kick");
            advance(r, 40, {}, input);
            const { punch, kick } = r.player.stats;
            expect(r.cpu.health).toBe(
                guard ? 100 : 100 - punch.damage - kick.damage,
            );
        }
    });

    test("a blocked kick chips once, even though the boxes still overlap", () => {
        const r = duel();
        r.step({ direction: -1 }, { attack: "kick" });
        advance(r, 32, { direction: -1 });
        expect(r.player.health).toBe(98);
        expect(r.player.stun).toBe(0);
        expect(r.player.x).toBeLessThan(400);
    });

    test.each([-1, 1])(
        "back (%i) retreats, then blocks only while facing the threat",
        (back) => {
            const r = duel();
            r.player.x = r.cpu.x + back * 115;
            const before = r.player.x;
            r.step({ direction: back }, {});
            expect((r.player.x - before) * back).toBeGreaterThan(0);
            expect(r.player.guarding).toBe(false);
            r.step({ direction: back }, { attack: "punch" });
            advance(r, r.cpu.stats.punch.windup, { direction: back });
            expect(r.player.guarding).toBe(true);
            expect(r.player.health).toBe(100);
            expect(r.freeze).toBeGreaterThan(0);
            advance(r, 40);
            r.step({ direction: -back }, { attack: "punch" });
            advance(r, r.cpu.stats.punch.windup, { direction: -back });
            expect(r.player.health).toBeLessThan(100);
        },
    );

    test("a grounded crouch stays in place and ducks punches, then releases into a jump", () => {
        const r = duel();
        const start = r.player.x;
        const crouch = { crouch: true, direction: 1 };
        r.step(crouch, { attack: "punch" });
        advance(r, r.cpu.stats.punch.windup, crouch);
        expect(r.player.crouching).toBe(true);
        expect(r.player.x).toBe(start);
        expect(r.player.body.height).toBeLessThan(r.player.stats.height);
        expect(r.player.body.bottom).toBe(-9);
        expect(r.player.health).toBe(100);
        expect(r.cpu.active).toBe(true);
        expect(r.cpu.strike.overlaps(r.player.body)).toBe(false);
        advance(r, 8, crouch);
        r.step({}, {});
        expect(r.player.crouching).toBe(false);
        expect(r.player.body.height).toBe(r.player.stats.height);
        r.step({ jump: true, crouch: true }, {});
        r.step({ crouch: true, attack: "special" }, {});
        expect(r.player.y).toBeLessThan(FLOOR);
        expect(r.player.move).toBeNull();
        expect(r.player.crouching).toBe(false);
    });

    test.each([-1, 1])(
        "low guard faces the opponent on side %i and blocks sweeps only while crouching",
        (side) => {
            for (const crouch of [false, true]) {
                const r = duel();
                r.player.x = r.cpu.x + side * 120;
                const guard = { crouch, direction: side };
                r.step(guard, { crouch: true, attack: "kick" });
                advance(r, r.cpu.stats.sweep.windup - 1, guard);
                const hits = r.step(guard, {});
                expect(hits).toHaveLength(1);
                expect(hits[0]).toMatchObject({
                    move: "sweep",
                    blocked: crouch,
                });
                expect(r.player.health).toBe(
                    crouch ? 100 : 100 - r.cpu.stats.sweep.damage,
                );
                expect(r.cpu.strike.y).toBeGreaterThan(-40);
                expect(r.cpu.crouching).toBe(true);
                advance(r, 50, guard);
                expect(r.cpu.crouching).toBe(false);
            }
        },
    );

    test.each(["Kael", "Lian"] as const)(
        "%s can buffer a crouch combo during hitstop",
        (name) => {
            const r = new Round(name);
            r.cpu.x = r.player.x + 120;
            r.step({ crouch: true, attack: "punch" }, {});
            advance(r, r.player.stats.jab.windup);
            expect(r.player.move).toBe("jab");
            expect(r.cpu.health).toBe(100 - r.player.stats.jab.damage);
            r.step({ crouch: true, attack: "kick" }, {});
            advance(r, r.freeze + 1);
            expect(r.player.move).toBe("sweep");
            advance(r, 65);
            expect(r.cpu.health).toBe(
                100 - r.player.stats.jab.damage - r.player.stats.sweep.damage,
            );
            expect(r.player.crouching).toBe(false);
        },
    );

    test.each(["Kael", "Lian"] as const)(
        "%s closes a gap with a special and breaks low guard",
        (name) => {
            for (const crouch of [true, false]) {
                const r = new Round(name);
                const start = r.player.x;
                r.cpu.x = start + 212;
                const guard = { crouch, direction: 1 };
                r.step({ attack: "special" }, guard);
                const move = r.player.stats.special;
                advance(r, move.windup - 1, {}, guard);
                expect(r.cpu.health).toBe(100);
                const hits = r.step({}, guard);
                expect(hits).toHaveLength(1);
                expect(hits[0]).toMatchObject({
                    move: "special",
                    kick: name === "Lian",
                    blocked: !crouch,
                });
                expect(r.player.x - start).toBeCloseTo(move.travel);
                advance(r, 80, {}, guard);
                expect(r.cpu.health).toBe(crouch ? 100 - move.damage : 98);
                expect(r.player.move).toBeNull();
            }
        },
    );

    test("Lian's flying kick clears a simultaneous sweep", () => {
        const r = duel();
        r.step({}, { attack: "special" });
        advance(
            r,
            r.cpu.stats.special.windup - r.player.stats.sweep.windup - 1,
        );
        r.step({ crouch: true, attack: "kick" }, {});
        advance(r, r.player.stats.sweep.windup - 1);
        const hits = r.step({}, {});
        expect(hits).toHaveLength(1);
        expect(hits[0].move).toBe("special");
        expect(r.cpu.health).toBe(100);
    });

    test("the CPU chooses low guard against a sweep and attacks under a standing guard", () => {
        const r = duel(() => 0);
        r.difficulty = "Hard";
        r.step({ crouch: true, attack: "kick" }, {});
        for (let i = 0; i < r.player.stats.sweep.windup; i++) r.step({});
        expect(r.cpu.crouching).toBe(true);
        expect(r.cpu.guarding).toBe(true);
        expect(r.cpu.health).toBe(100);
        const aggressor = duel(() => 0.95);
        aggressor.step({ direction: -1 });
        expect(aggressor.cpu.move).toBe("sweep");
    });

    test.each(["Kael", "Lian"] as const)(
        "%s keeps forward, backward and neutral jump speed until landing",
        (name) => {
            for (const direction of [1, -1, 0]) {
                const r = new Round(name);
                const f = r.player;
                const start = f.x;
                const speed =
                    direction * f.stats.speed * (direction < 0 ? 0.7 : 1);
                r.step({ jump: true, direction }, {});
                expect(f.x).toBeCloseTo(start + speed);
                expect(f.y).toBeLessThan(FLOOR);
                for (let frame = 2; frame <= 50 && f.y < FLOOR; frame++) {
                    // Release, reverse and press jump again while in the air.
                    r.step(
                        { direction: (frame % 3) - 1, jump: frame === 6 },
                        {},
                    );
                    expect(f.x).toBeCloseTo(start + speed * frame);
                }
                expect(f.y).toBe(FLOOR);
                const landed = f.x;
                r.step({ direction: -1 }, {});
                expect(f.x).toBeCloseTo(landed - f.stats.speed * 0.7);
            }
        },
    );

    test.each([-1, 1])(
        "holding back blocks in midair without steering a jump toward side %i",
        (side) => {
            const r = duel();
            r.player.x = r.cpu.x - side * 140;
            const start = r.player.x;
            r.step({}, { attack: "punch" });
            advance(r, r.cpu.stats.punch.windup - 3);
            r.step({ jump: true, direction: side }, {});
            r.step({ direction: -side }, {});
            expect(r.player.guarding).toBe(true);
            const hits = r.step({ direction: -side }, {});
            expect(r.player.y).toBeLessThan(FLOOR);
            expect(r.player.x).toBeCloseTo(
                start + side * r.player.stats.speed * 3,
            );
            expect(hits[0].blocked).toBe(true);
            expect(r.player.health).toBe(100);
            expect(r.player.stun).toBe(0);
        },
    );

    test.each(["punch", "kick"] as const)(
        "a descending %s can hit without adding a ground step",
        (attack) => {
            const r = duel();
            const start = r.player.x;
            const move = r.player.stats[attack];
            r.step({ jump: true }, {});
            advance(r, 36 - move.windup);
            r.step({ direction: 1, attack }, {});
            advance(r, move.windup - 1, { direction: 1 });
            const hits = r.step({ direction: 1 }, {});
            expect(r.player.y).toBeLessThan(FLOOR);
            expect(r.player.x).toBeCloseTo(start);
            expect(hits[0].move).toBe(attack);
            expect(r.cpu.health).toBe(100 - move.damage);
        },
    );

    test("an attack gives up the block even on takeoff", () => {
        for (const jump of [true, false]) {
            const r = duel();
            const start = r.player.x;
            r.step({}, { attack: "punch" });
            advance(r, r.cpu.stats.punch.windup - 1);
            const hits = r.step({ direction: -1, jump, attack: "kick" }, {});
            expect(hits[0].blocked).toBe(false);
            expect(r.player.health).toBeLessThan(100);
            expect(r.player.x).toBeCloseTo(
                start - (jump ? r.player.stats.speed * 0.7 : 0),
            );
        }
    });

    describe("a jump that's pressed too early", () => {
        /** Kick, with other input for the steps that are left. The fighter is free again when there are none. */
        function kick(during: (left: number) => Input) {
            const r = duel();
            r.cpu.x = 850;
            const { windup, recovery } = r.player.stats.kick;
            r.step({ attack: "kick" }, {});
            for (let left = windup + 5 + recovery - 1; left >= 0; left--) {
                expect(r.player.move).toBe("kick");
                expect(r.player.y).toBe(FLOOR);
                r.step(during(left), {});
            }
            return r;
        }

        test.each([
            ["a tap up to eight frames before counts", [7, 7], true],
            ["an earlier tap doesn't", [8, 8], false],
            ["it waits while the key is held", [30, 0], true],
            ["and a moment after that", [30, 7], true],
            ["but no longer", [30, 8], false],
        ] as const)("%s", (_, [from, to], jumps) => {
            const r = kick((left) => ({ jump: left <= from && left >= to }));
            expect(r.player.airborne).toBe(jumps);
            expect(r.player.move).toBeNull();
        });

        test("holding the key jumps once, in the direction that's held", () => {
            const r = kick(() => ({ jump: true, direction: 1 }));
            const { x } = r.player;
            let takeoffs = 1;
            for (let i = 0; i < 120; i++) {
                const { y } = r.player;
                r.step({ jump: true, direction: i ? 0 : 1 }, {});
                if (y === FLOOR && r.player.airborne) takeoffs++;
            }
            expect(r.player.x).toBeGreaterThan(x + 100);
            expect(takeoffs).toBe(1);
            // The next press works again, and what's only possible on the ground isn't held up by the key.
            r.step({ jump: true, attack: "special" }, {});
            expect(r.player.move).toBe("special");
        });

        test("time stands still for it while a hit freezes the fight", () => {
            const r = duel();
            r.step({}, { attack: "kick" });
            advance(r, r.cpu.stats.kick.windup);
            expect(r.freeze).toBe(7);
            r.player.stun = 7;
            r.step({ jump: true }, {});
            advance(r, 6 + 7);
            expect(r.player.airborne).toBe(false);
            r.step({}, {});
            expect(r.player.airborne).toBe(true);
        });

        test("a punch or kick after it becomes a jumping one", () => {
            const { player } = kick((left) => ({
                jump: left === 6,
                attack: left === 3 ? "punch" : undefined,
            }));
            expect(player.airborne).toBe(true);
            expect(player.move).toBe("punch");
        });

        test.each([
            ["special", { attack: "special" }],
            ["sweep", { attack: "kick", crouch: true }],
        ] as const)("a %s after it replaces it", (move, input) => {
            const r = kick((left) =>
                left === 6 ? { jump: true } : left === 3 ? input : {},
            );
            expect(r.player.move).toBe(move);
            advance(r, 3);
            expect(r.player.airborne).toBe(false);
        });

        test("the kick of a combo stays on the ground, and the jump comes after it", () => {
            const r = duel();
            const { punch, kick } = r.player.stats;
            r.step({ attack: "punch" }, {});
            advance(r, punch.windup, { jump: true });
            r.step({ jump: true, attack: "kick" }, {});
            advance(r, r.freeze + 1, { jump: true });
            expect(r.player.move).toBe("kick");
            advance(r, kick.windup, { jump: true });
            expect(r.player.y).toBe(FLOOR);
            expect(r.cpu.health).toBe(100 - punch.damage - kick.damage);
            advance(r, r.freeze + 5 + kick.recovery, { jump: true });
            expect(r.player.airborne).toBe(true);
        });
    });

    test("untimed practice with an idle opponent can run past a minute and resume live AI", () => {
        const r = new Round("Kael");
        r.timed = false;
        r.difficulty = "Idle";
        for (let i = 0; i < FPS * 61; i++) r.step({});
        expect(r.time).toBe(FPS * 60);
        const startX = r.cpu.x;
        expect(r.player.health).toBe(100);
        r.difficulty = "Hard";
        r.step({});
        expect(r.cpu.x).toBeLessThan(startX);
        r.difficulty = "Idle";
        const stopped = r.cpu.x;
        for (let i = 0; i < FPS; i++) r.step({});
        expect(r.cpu.x).toBe(stopped);
        expect(r.finished).toBe(false);
    });

    test("hard CPU reacts to a jab that is too quick for easy CPU", () => {
        for (const level of ["Easy", "Normal", "Hard"] as const) {
            const r = duel(() => 0.14);
            r.difficulty = level;
            r.step({ attack: "punch" }, {});
            advance(r, 4);
            r.step({});
            r.step({});
            const hits = r.step({});
            expect(hits[0].blocked).toBe(level !== "Easy");
        }
    });
    test("mirrored strikes trade and a double knockout is a draw", () => {
        const r = duel();
        r.player.health = r.cpu.health = 5;
        r.step({}, { attack: "punch" });
        const lead = r.cpu.stats.punch.windup - r.player.stats.punch.windup;
        advance(r, lead - 1);
        r.step({ attack: "punch" }, {});
        advance(r, r.player.stats.punch.windup - 1);
        expect(r.step({}, {})).toHaveLength(2);
        expect(r.finished).toBe(true);
        expect(r.winner).toBeNull();
        expect(r.player.health).toBe(0);
        expect(r.cpu.health).toBe(0);
    });

    test("a jump clears a high attack, crosses over and reverses the next punch", () => {
        const r = duel();
        r.step({ direction: 1, jump: true }, { attack: "kick" });
        advance(r, 40);
        expect(r.player.health).toBe(100);
        expect(r.player.y).toBeCloseTo(FLOOR);
        expect(r.player.x).toBeGreaterThan(r.cpu.x);
        expect(r.player.scaleX).toBe(-1);
        r.step({ attack: "punch" }, {});
        advance(r, r.player.stats.punch.windup);
        expect(r.cpu.health).toBeLessThan(100);
    });

    test("a distant swing misses and the clock settles a round by remaining health", () => {
        const r = new Round("Lian");
        r.step({ attack: "kick" }, {});
        advance(r, 60);
        expect(r.cpu.health).toBe(100);
        expect(r.time).toBe(59 * FPS - 1);
        r.player.health = 80;
        advance(r, r.time);
        expect(r.finished).toBe(true);
        expect(r.winner).toBe(r.cpu);
        expect(r.step({ attack: "kick" })).toEqual([]);
        expect(r.time).toBe(0);
    });

    test.each(["Kael", "Lian"] as const)(
        "the CPU closes in and can defeat an idle %s",
        (name) => {
            const r = new Round(name, () => 0.65);
            for (let i = 0; i < 30 * FPS && !r.finished; i++) r.step({});
            expect(r.winner).toBe(r.cpu);
            expect(r.player.health).toBe(0);
            expect(r.player.x).toBeGreaterThan(0);
            expect(r.cpu.x - r.player.x).toBeGreaterThanOrEqual(100);
        },
    );
});

describe("Iron Clash guard", () => {
    const attacks: [string, Input, number][] = [
        ["jab", { crouch: true, attack: "punch" }, 3],
        ["punch", { attack: "punch" }, 6],
        ["kick", { attack: "kick" }, 10],
        ["sweep", { crouch: true, attack: "kick" }, 13],
        ["special", { attack: "special" }, 17],
    ];

    // Playable steps from the contact until each fighter can start an attack.
    function recovery(name: Name, attack: Input, guard: Input) {
        const act = (attacker: boolean) => {
            const r = new Round(name);
            r.player.x = 400;
            r.cpu.x = 520;
            r.step(attack, guard);
            while (!r.step({}, guard).length);
            const fighter = attacker ? r.player : r.cpu;
            const landed = fighter.move;
            for (let n = 1; n < 100; n++) {
                advance(r, r.freeze, {}, {});
                // A jab can start as soon as its fighter is free.
                const jab: Input = { attack: "punch", crouch: true };
                const before = fighter.frame;
                r.step(attacker ? jab : {}, attacker ? {} : jab);
                if (fighter.move && (!landed || fighter.frame < before))
                    return n;
            }
            throw new Error("Never recovered");
        };
        return act(true) - act(false);
    }

    for (const name of ["Kael", "Lian"] as const) {
        test.each(attacks)(
            name + "'s blocked %s recovers late enough to answer",
            (move, attack, behind) => {
                const guard = { direction: 1, crouch: move === "sweep" };
                expect(recovery(name, attack, guard)).toBe(behind);
                // Landing it is never worse than having it blocked.
                expect(recovery(name, attack, {})).toBeLessThanOrEqual(behind);
            },
        );
    }

    test("a blocked hit holds the guard in place without the back key", () => {
        const r = duel();
        r.step({ direction: -1 }, { attack: "punch" });
        advance(r, r.cpu.stats.punch.windup, { direction: -1 });
        expect(r.player.health).toBe(100);
        advance(r, r.freeze);
        r.step({ direction: 1, attack: "punch" }, {});
        expect(r.player.guarding).toBe(true);
        expect(r.player.move).toBeNull();
        expect(r.player.stun).toBe(0);
    });

    test("a held guard can still switch between high and low", () => {
        const r = duel();
        r.step({ direction: -1 }, { attack: "punch" });
        advance(r, r.cpu.stats.punch.windup, { direction: -1 });
        advance(r, r.freeze);
        r.step({ crouch: true }, {});
        expect(r.player.crouching).toBe(true);
        r.step({}, {});
        expect(r.player.crouching).toBe(false);
        expect(r.player.guarding).toBe(true);
    });
});

test.each(["Kael", "Lian"] as const)(
    "%s's punch holds a guarding opponent for the kick that follows",
    (name) => {
        const r = new Round(name);
        r.cpu.x = r.player.x + 120;
        r.step({ attack: "punch" }, {});
        while (!r.step({}, {}).length);
        r.step({ attack: "kick" }, { direction: 1 });
        while (!r.step({}, { direction: 1 }).length);
        const { punch, kick } = r.player.stats;
        expect(r.cpu.health).toBe(100 - punch.damage - kick.damage);
    },
);

describe("Iron Clash CPU", () => {
    // Walk into range and press the same attack whenever it's available.
    function mash(name: Name, difficulty: Difficulty, attack: Input) {
        const range =
            attack.attack === "special"
                ? 230
                : attack.attack === "kick"
                  ? 160
                  : 120;
        let won = 0;
        const fights = 100;
        for (let seed = 0; seed < fights; seed++) {
            const r = new Round(name, new RandomStreams(seed).get("cpu").next);
            r.difficulty = difficulty;
            while (!r.finished) {
                const { player, cpu } = r;
                const far = Math.abs(player.x - cpu.x) > range;
                r.step(
                    far
                        ? { direction: Math.sign(cpu.x - player.x) }
                        : player.move
                          ? {}
                          : attack,
                );
            }
            if (r.winner === r.player) won++;
        }
        return won / fights;
    }

    for (const name of ["Kael", "Lian"] as const) {
        test.each<[string, Input]>([
            ["jab", { crouch: true, attack: "punch" }],
            ["punch", { attack: "punch" }],
            ["kick", { attack: "kick" }],
            ["sweep", { crouch: true, attack: "kick" }],
            ["special", { attack: "special" }],
        ])(name + " can't win most fights by repeating the %s", (_, attack) => {
            expect(mash(name, "Normal", attack)).toBeLessThan(0.6);
            expect(mash(name, "Hard", attack)).toBeLessThan(0.4);
        });
    }

    test.each(["Easy", "Normal", "Hard"] as const)(
        "%s gives neither fighter a big advantage over the other",
        (level) => {
            let kael = 0;
            const fights = 120;
            for (let i = 0; i < fights; i++) {
                const streams = new RandomStreams(i);
                const r = new Round(
                    i % 2 ? "Kael" : "Lian",
                    streams.get("cpu").next,
                );
                r.difficulty = level;
                const player = new Opponent(level, streams.get("player").next);
                while (!r.finished)
                    r.step(r.freeze ? {} : player.decide(r.player, r.cpu));
                if (r.winner?.name === "Kael") kael++;
            }
            expect(kael / fights).toBeGreaterThan(1 / 3);
            expect(kael / fights).toBeLessThan(2 / 3);
        },
    );

    test("Normal learns to block Kael's jab, which is too fast to react to", () => {
        const blocked = (difficulty: Difficulty) => {
            const r = duel(() => 0.3);
            r.difficulty = difficulty;
            const results: boolean[] = [];
            for (let i = 0; i < 4; i++) {
                r.player.x = 400;
                r.cpu.x = 520;
                r.step({ crouch: true, attack: "punch" });
                while (r.player.move)
                    results.push(...r.step({}).map((hit) => hit.blocked));
                // Let go of the counterattack to repeat the same exchange.
                advance(r, 60);
            }
            return results;
        };
        expect(blocked("Easy")).toEqual([false, false, false, false]);
        expect(blocked("Normal")).toEqual([false, false, true, true]);
    });

    test("the CPU can still react to a windup when its own attack ends late", () => {
        const r = duel(() => 0.1);
        r.step({}, { crouch: true, attack: "punch" });
        r.player.x = 300;
        const { jab } = r.cpu.stats;
        const { special } = r.player.stats;
        // Free the CPU after its reaction frame, but before the contact.
        advance(r, jab.windup + jab.recovery + 5 - 10);
        r.step({ attack: "special" }, {});
        let blocked;
        for (let i = 0; i <= special.windup; i++)
            for (const hit of r.step({})) blocked = hit.blocked;
        expect(blocked).toBe(true);
    });

    test("the CPU answers a blocked jab with an attack that fits the opening", () => {
        for (const roll of [0.05, 0.3, 0.57, 0.95]) {
            let next = 0.05; // Wait, then block.
            const r = duel(() => next);
            r.difficulty = "Hard";
            r.player.x = 410;
            r.step({ crouch: true, attack: "punch" });
            let hits = r.step({});
            while (!hits.length) hits = r.step({});
            expect(hits[0].blocked).toBe(true);
            next = roll;
            while (!r.cpu.move) r.step({ crouch: true });
            expect(r.cpu.move).not.toBe("special");
            expect(r.cpu.move).not.toBe("kick");
        }
    });

    test("Hard cancels a landed punch into a kick", () => {
        const r = duel(() => 0.1);
        r.difficulty = "Hard";
        r.step({}, { attack: "punch" });
        while (!r.step({}).length);
        advance(r, r.freeze, {}, {});
        r.step({});
        r.step({});
        expect(r.cpu.move).toBe("kick");
        // The first hit still holds the player when the second one lands.
        while (!r.step({ direction: -1 }).length);
        const { punch, kick } = r.cpu.stats;
        expect(r.player.health).toBe(100 - punch.damage - kick.damage);
    });
});

// Its fights take over ten times longer on a slow computer that also measures the coverage.
describe("Iron Clash Master CPU", { timeout: 60_000 }, () => {
    const presses = {
        jab: { crouch: true, attack: "punch" },
        punch: { attack: "punch" },
        kick: { attack: "kick" },
        sweep: { crouch: true, attack: "kick" },
        special: { attack: "special" },
    } satisfies Record<string, Input>;

    const reaction = 12;

    function master(name: Name, seed = 1) {
        const round = new Round(name, new RandomStreams(seed).get("cpu"));
        round.difficulty = "Master";
        return round;
    }

    test("tries its moves without changing the fight", () => {
        const r = duel();
        const before = JSON.stringify(
            [r.player, r.cpu].map((f) => f.getState()),
        );
        new Opponent("Master", () => 0.5).decide(r.cpu, r.player);
        expect(JSON.stringify([r.player, r.cpu].map((f) => f.getState()))).toBe(
            before,
        );
    });

    // It thinks all the time, so the attack starts at any point of that.
    test.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])(
        "takes a while to notice an attack, %i frames into the fight",
        (delay) => {
            // What it plans in each frame, too far away for its guard to come up by itself.
            const plans = (input: Input) => {
                const r = master("Kael");
                r.player.x = 400;
                r.cpu.x = 640;
                for (let i = 0; i < delay; i++) r.step({});
                r.step(input);
                const seen = [];
                for (let i = 0; i < 40; i++) {
                    const { action, age } = r.getState().opponent.planner;
                    seen.push(action + age);
                    r.step({});
                }
                return seen;
            };
            const usual = plans({});
            const kicked = plans({ attack: "kick" });
            // Its thoughts are still about something else 3 frames before it reacts.
            expect(kicked.slice(0, reaction - 2)).toEqual(
                usual.slice(0, reaction - 2),
            );
            expect(kicked).not.toEqual(usual);
        },
    );

    test.each(["Kael", "Lian"] as const)(
        "sees %s's slow attacks coming, and avoids or guards them",
        (name) => {
            for (const attack of ["kick", "sweep", "special"] as const) {
                const r = master(name);
                if (r.player.stats[attack].windup <= reaction) continue;
                r.player.x = 400;
                r.cpu.x = 540;
                r.step(presses[attack], {});
                // Too late for the CPU to do anything else first.
                advance(r, reaction - 3);
                while (r.player.move) r.step({});
                expect(r.cpu.health, attack).toBeGreaterThanOrEqual(98);
            }
        },
    );

    test("doesn't work out a decision again after a rewind", () => {
        const r = master("Kael");
        const timeline = new Timeline(r, { interval: 30 });
        for (let i = 0; i < 240; i++) timeline.step({ direction: 1 });
        const step = vi.spyOn(Round.prototype, "step");
        timeline.seek(100);
        while (timeline.position < timeline.end) timeline.replay();
        // Only the fight's own steps, without any practice rounds.
        expect(step.mock.calls.length).toBeLessThan(240);
        step.mockRestore();
    });

    test("makes a missed special pay", () => {
        const r = master("Kael");
        r.player.x = 300;
        r.cpu.x = 580;
        r.step({ attack: "special" }, {});
        advance(r, r.player.stats.special.windup + 5);
        expect(r.cpu.health).toBe(100);
        for (let i = 0; i < 40; i++) r.step({});
        expect(r.player.health).toBeLessThan(100);
    });

    test.each([
        ["standing", "sweep", {}],
        ["crouching", "special", { crouch: true }],
    ] as const)(
        "gets around someone who is always on a %s guard with the %s",
        (_, answer, stance) => {
            const r = master("Kael");
            const landed: string[] = [];
            for (let i = 0; i < 30 * FPS && !r.finished; i++) {
                const away = Math.sign(r.player.x - r.cpu.x);
                for (const hit of r.step({ direction: away, ...stance }))
                    if (!hit.blocked) landed.push(hit.move);
            }
            expect(r.winner).toBe(r.cpu);
            expect(new Set(landed)).toContain(answer);
        },
    );

    test.each(["Kael", "Lian"] as const)(
        "%s can't beat it by repeating one attack",
        (name) => {
            for (const [move, press] of Object.entries(presses)) {
                const range = { special: 230, kick: 160 }[move] ?? 120;
                let won = 0;
                for (let seed = 0; seed < 4; seed++) {
                    const r = master(name, seed);
                    while (!r.finished) {
                        const gap = r.cpu.x - r.player.x;
                        r.step(
                            Math.abs(gap) > range
                                ? { direction: Math.sign(gap) }
                                : r.player.move
                                  ? {}
                                  : press,
                        );
                    }
                    if (r.winner === r.player) won++;
                }
                expect(won, move).toBe(0);
            }
        },
    );

    test("beats Hard more often than not", () => {
        let won = 0;
        const fights = 20;
        for (let seed = 0; seed < fights; seed++) {
            const r = master(seed % 2 ? "Kael" : "Lian", seed);
            const { next } = new RandomStreams(seed).get("player");
            const hard = new Opponent("Hard", next);
            while (!r.finished)
                r.step(r.freeze ? {} : hard.decide(r.player, r.cpu));
            if (r.winner === r.cpu) won++;
        }
        expect(won).toBeGreaterThan(fights / 2);
    });
});

describe("Iron Clash rewind", () => {
    // Everything a later step or the drawing can depend on.
    const look = ({ player, cpu, time, freeze }: Round) =>
        [player, cpu].map((f) => [
            [f.x, f.y, f.scaleX, f.health, f.move, f.frame, f.stun],
            [f.blockstun, f.guarding, f.crouching, f.crouchFrames, f.landing],
            // A saved zero has no sign.
            [f.body.y, f.body.height, f.stride + 0, f.active, time, freeze],
            f.active && [f.strike.x, f.strike.y, f.strike.width],
        ]);

    function press(random: () => number): Input {
        const attacks = ["punch", "kick", "special", undefined, undefined];
        return {
            direction: Math.floor(random() * 3) - 1,
            jump: random() < 0.03,
            crouch: random() < 0.2,
            attack:
                random() < 0.1
                    ? (attacks[Math.floor(random() * 5)] as Input["attack"])
                    : undefined,
        };
    }

    function fight(name: Name, seed: number, level: Difficulty = "Normal") {
        const streams = new RandomStreams(seed);
        const round = new Round(name, streams.get("cpu"));
        round.difficulty = level;
        const timeline = new Timeline(round, { interval: 45 });
        const frames = [look(round)];
        const hits = [0];
        const random = streams.get("player").next;
        while (!round.finished) {
            hits.push(timeline.step(press(random)).length);
            frames.push(look(round));
        }
        return { round, timeline, frames, hits };
    }

    test.each(["Kael", "Lian"] as const)(
        "every moment of %s's fight can be shown again with its hits",
        (name) => {
            for (let seed = 0; seed < 5; seed++) {
                const { round, timeline, frames, hits } = fight(name, seed);
                expect(timeline.end).toBe(frames.length - 1);
                for (const position of [timeline.end - 1, 0, 200, 61, 44]) {
                    timeline.seek(position);
                    expect(look(round)).toEqual(frames[timeline.position]);
                }
                while (timeline.position < timeline.end) {
                    const count = timeline.replay()?.length;
                    expect(count).toBe(hits[timeline.position]);
                    expect(look(round)).toEqual(frames[timeline.position]);
                }
                expect(round.finished).toBe(true);
            }
        },
    );

    test.each([
        ["Normal", 11],
        ["Master", 2],
    ] as const)(
        "a saved %s fight continues the same way in another round",
        (level, seed) => {
            const { round, timeline } = fight("Kael", seed, level);
            expect(timeline.end).toBeGreaterThan(260);
            for (const position of [50, 137, 200, 260]) {
                timeline.seek(position);
                const saved = JSON.parse(JSON.stringify(round.getState()));
                const copy = new Round(
                    "Kael",
                    new RandomStreams(99).get("cpu"),
                );
                copy.setState(saved);
                expect(look(copy)).toEqual(look(round));
                const inputs = new RandomStreams(3).get("inputs").next;
                for (let i = 0; i < 200; i++) {
                    const input = press(inputs);
                    round.step(input);
                    copy.step(input);
                    expect(look(copy)).toEqual(look(round));
                }
            }
        },
    );

    test("replay changes the CPU and timer at the recorded frame", () => {
        const round = new Round("Kael", new RandomStreams(42).get("cpu"));
        const timeline = new Timeline(round);
        timeline.step({});
        round.difficulty = "Idle";
        round.timed = false;
        timeline.capture();
        const changed = round.getState();
        timeline.step({});
        const end = round.getState();

        timeline.seek(0);
        expect(round.difficulty).toBe("Normal");
        expect(round.timed).toBe(true);
        timeline.replay();
        expect(round.getState()).toEqual(changed);
        timeline.replay();
        expect(round.getState()).toEqual(end);
        expect(round.time).toBe(changed.time);
    });

    test("a rewind undoes a knockout and keeps the CPU's level", () => {
        const r = new Round("Kael", new RandomStreams(1).get("cpu"));
        r.difficulty = "Hard";
        const timeline = new Timeline(r);
        while (!r.finished) timeline.step({});
        expect(r.player.health).toBe(0);
        timeline.seek(timeline.end - 30);
        expect(r.finished).toBe(false);
        expect(r.player.health).toBeGreaterThan(0);
        expect(r.getState().opponent.level).toBe("Hard");
    });
});

describe("Iron Clash knockout replay", () => {
    afterEach(() => setTimeScale(1));

    function knockout(steps = 200) {
        const r = duel(new RandomStreams(8).get("cpu"));
        r.difficulty = "Idle";
        r.cpu.health = 1;
        const timeline = new Timeline(r, { interval: 45 });
        for (let i = 0; i < steps; i++) timeline.step({});
        timeline.step({ attack: "kick" });
        while (!r.finished) timeline.step({});
        return { r, timeline };
    }

    test("rewinds to a second before the last contact, then repeats it slowly", () => {
        const { r, timeline } = knockout();
        const end = timeline.end;
        const replay = new Replay(timeline, 30);
        let last = end;
        // The fall plays backwards first, then the fight.
        while (replay.rewinding) {
            expect(replay.update()).toEqual([]);
            expect(timeline.position).toBeLessThanOrEqual(last);
            if (timeline.position < end) expect(replay.endTime).toBe(0);
            last = timeline.position;
        }
        expect(timeline.position).toBe(end - 60);
        expect(r.finished).toBe(false);
        expect(getTimeScale()).toBeLessThan(1);
        const scales: number[] = [];
        let hits = replay.update();
        while (!hits.length) {
            scales.push(getTimeScale());
            hits = replay.update();
        }
        expect(hits[0]).toMatchObject({ move: "kick", blocked: false });
        expect(timeline.position).toBe(end);
        expect(r.finished).toBe(true);
        expect(scales).toEqual([...scales].sort((a, b) => b - a));
        expect(getTimeScale()).toBeLessThan(0.3);
        while (!replay.done) expect(replay.update()).toEqual([]);
        expect(replay.endTime).toBeGreaterThan(30);
        expect(getTimeScale()).toBe(1);
    });

    test("the rewind speeds up and slows down gradually", () => {
        const { timeline } = knockout();
        const replay = new Replay(timeline, 45);
        const speeds: number[] = [];
        while (replay.rewinding) {
            replay.update();
            if (replay.rewinding) speeds.push(-replay.direction);
        }
        expect(speeds[0]).toBeLessThan(0.5);
        expect(Math.max(...speeds)).toBeGreaterThan(2.5);
        expect(speeds.at(-1)).toBeLessThan(1);
        for (let i = 1; i < speeds.length; i++)
            expect(Math.abs(speeds[i] - speeds[i - 1])).toBeLessThan(0.6);
        // Nothing moves in the first part of the fall, so it doesn't wait for that.
        expect(speeds.length).toBeLessThan(60);
    });

    test("rewinding by hand lifts the fighter up before it goes back into the fight", () => {
        const { r, timeline } = knockout();
        const rewind = new Rewind(timeline, 45, 2);
        let lifting = 0;
        for (; rewind.endTime > 0; lifting++) {
            expect(timeline.position).toBe(timeline.end);
            const { endTime } = rewind;
            rewind.update();
            expect(rewind.endTime).toBeLessThan(endTime);
            if (lifting) expect(endTime - rewind.endTime).toBeLessThan(2);
        }
        expect(lifting).toBeGreaterThan(12);
        for (let i = 0; i < 20; i++) rewind.update();
        expect(timeline.position).toBeLessThan(timeline.end - 20);
        expect(r.finished).toBe(false);
    });

    test("rewinding by hand in the middle of a fight responds at once", () => {
        const { timeline } = knockout();
        timeline.seek(timeline.end - 10);
        const { position } = timeline;
        const rewind = new Rewind(timeline, 0, 2);
        for (let i = 1; i <= 20; i++) {
            rewind.update();
            expect(timeline.position).toBe(position - 2 * i);
        }
    });

    test("rewinding by hand stops at the start of the recording", () => {
        const { timeline } = knockout(5);
        timeline.seek(10);
        const rewind = new Rewind(timeline, 0, 2);
        for (let i = 0; i < 40; i++) {
            const { position } = timeline;
            rewind.update();
            expect(position - timeline.position).toBeLessThanOrEqual(2);
        }
        expect(timeline.position).toBe(timeline.start);
    });

    test("a short round replays from its first step", () => {
        const { timeline } = knockout(5);
        const replay = new Replay(timeline, 10);
        while (replay.rewinding) replay.update();
        expect(timeline.position).toBe(0);
        expect(timeline.end).toBeLessThan(60);
    });

    test("skipping returns to the end of the round in real time", () => {
        for (const updates of [0, 5, 20, 40, 90]) {
            const { r, timeline } = knockout();
            const replay = new Replay(timeline, 30);
            for (let i = 0; i < updates; i++) replay.update();
            replay.skip();
            expect(replay.done).toBe(true);
            expect(timeline.position).toBe(timeline.end);
            expect(r.finished).toBe(true);
            expect(getTimeScale()).toBe(1);
        }
    });
});

describe("Iron Clash with two players", () => {
    const seeded = (seed: number) => new RandomStreams(seed).get("test").next;

    // Hold each choice for a while, like a person does.
    function play(random: () => number): () => Input {
        let left = 0;
        let held: Input = {};
        return () => {
            const roll = random();
            if (left-- <= 0) {
                left = Math.floor(random() * 25);
                held = {
                    direction: Math.floor(random() * 3) - 1,
                    crouch: random() < 0.25,
                };
            }
            return {
                ...held,
                jump: roll > 0.97,
                attack:
                    roll < 0.05
                        ? "punch"
                        : roll < 0.09
                          ? "kick"
                          : roll < 0.11
                            ? "special"
                            : undefined,
            };
        };
    }

    test("the rival does what the second player presses", () => {
        for (const difficulty of ["Hard", "Master"] as const) {
            const r = duel(seeded(1));
            r.difficulty = difficulty;
            for (let i = 0; i < 200; i++) r.step({ rival: {} });
            expect(r.cpu.x).toBe(530);
            expect(r.player.health).toBe(100);
            r.step({ rival: { attack: "punch" } });
            expect(r.cpu.move).toBe("punch");
            expect(r.player.move).toBeNull();
        }
    });

    test("both players can prepare an attack while a hit freezes the fight", () => {
        const r = duel();
        r.step({ attack: "punch", rival: {} });
        while (!r.freeze) r.step({ rival: {} });
        r.step({ rival: { attack: "kick" } });
        expect(r.freeze).toBeGreaterThan(0);
        // It waits for the end of the hit, for up to eight steps.
        r.cpu.stun = 3;
        for (let i = 0; i < 12; i++) r.step({ rival: {} });
        expect(r.cpu.move).toBe("kick");
    });

    test("neither side has an advantage", () => {
        const flip = (input: Input): Input => ({
            ...input,
            direction: -(input.direction ?? 0),
        });
        const look = (f: Round["player"], mirrored = false) => ({
            x: +(mirrored ? 960 - f.x : f.x).toFixed(6),
            y: +f.y.toFixed(6),
            ...{ health: f.health, move: f.move, frame: f.frame },
            ...{ stun: f.stun, blockstun: f.blockstun },
        });
        let hits = 0;
        for (let seed = 0; seed < 20; seed++) {
            const [one, two] = [play(seeded(seed)), play(seeded(seed + 100))];
            // The same fight, and its reflection in a mirror.
            const [a, b] = [new Round("Kael"), new Round("Lian")];
            while (!a.finished) {
                const [kael, lian] = [one(), two()];
                hits += a.step({ ...kael, rival: lian }).length;
                b.step({ ...flip(lian), rival: flip(kael) });
                expect(look(b.cpu, true)).toEqual(look(a.player));
                expect(look(b.player, true)).toEqual(look(a.cpu));
            }
            expect(b.finished).toBe(true);
            expect(b.winner?.name).toBe(a.winner?.name);
        }
        expect(hits).toBeGreaterThan(200);
    });

    test("a rewind repeats what both players did", () => {
        const r = duel(new RandomStreams(3).get("cpu"));
        const timeline = new Timeline<Inputs, RoundState>(r, { interval: 30 });
        const [one, two] = [play(seeded(5)), play(seeded(6))];
        for (let i = 0; i < 500; i++) timeline.step({ ...one(), rival: two() });
        const end = r.getState();
        expect(end.player.health + end.cpu.health).toBeLessThan(200);
        timeline.seek(120);
        expect(r.getState()).not.toEqual(end);
        while (timeline.position < timeline.end) timeline.replay();
        expect(r.getState()).toEqual(end);
    });
});

test("the same CPU decisions survive a different number of visual effects", () => {
    function replay(extraEffects: number) {
        const streams = new RandomStreams(237);
        const round = new Round("Kael", streams.get("cpu").next);
        const frames = [];
        for (let i = 0; i < 600; i++) {
            for (let j = 0; j < extraEffects; j++) streams.get("sparks").next();
            round.step(i % 35 === 0 ? { attack: "punch" } : {});
            frames.push([
                round.cpu.x,
                round.cpu.move,
                round.cpu.guarding,
                round.cpu.health,
                round.player.health,
            ]);
        }
        return frames;
    }
    expect(replay(30)).toEqual(replay(0));
});
