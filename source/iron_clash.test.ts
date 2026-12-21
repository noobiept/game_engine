import { describe, expect, test } from "vitest";
import { FLOOR, FPS, Round, type Input } from "../examples/iron_clash/combat";

function duel(random?: () => number) {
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
