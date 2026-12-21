import { describe, expect, test, vi } from "vitest";
import { FLOOR, FPS, Round, type Input } from "../examples/iron_clash/combat";

function duel() {
    const round = new Round("Kael");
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

    test("back does not protect an airborne or attacking fighter", () => {
        for (const action of [{ jump: true }, { attack: "kick" as const }]) {
            const r = duel();
            r.step({}, { attack: "punch" });
            advance(r, r.cpu.stats.punch.windup - 1);
            r.step({ direction: -1, ...action }, {});
            expect(r.player.health).toBeLessThan(100);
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
        const random = vi.spyOn(Math, "random").mockReturnValue(0.14);
        try {
            for (const level of ["Easy", "Normal", "Hard"] as const) {
                const r = duel();
                r.difficulty = level;
                r.step({ attack: "punch" }, {});
                advance(r, 4);
                r.step({});
                r.step({});
                const hits = r.step({});
                expect(hits[0].blocked).toBe(level !== "Easy");
            }
        } finally {
            random.mockRestore();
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
        advance(r, 40, { direction: 1 });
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
            const r = new Round(name);
            const random = vi.spyOn(Math, "random").mockReturnValue(0.65);
            try {
                for (let i = 0; i < 30 * FPS && !r.finished; i++) r.step({});
                expect(r.winner).toBe(r.cpu);
                expect(r.player.health).toBe(0);
                expect(r.player.x).toBeGreaterThan(0);
                expect(r.cpu.x - r.player.x).toBeGreaterThanOrEqual(100);
            } finally {
                random.mockRestore();
            }
        },
    );
});
