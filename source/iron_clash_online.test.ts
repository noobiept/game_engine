import { describe, expect, test } from "vitest";
import type { Input, Name } from "../examples/iron_clash/combat";
import { Duel, pack, unpack } from "../examples/iron_clash/duel";
import { Replay } from "../examples/iron_clash/replay";
import { type Link, Session } from "../examples/iron_clash/session";
import { seededRandom } from "./random";

/** Someone who mostly walks towards the other one and attacks, so that rounds end. */
function hands(seed: number, forward: number) {
    const { next } = seededRandom(seed);
    let held: Input = {};
    return (): Input => {
        if (next() < 0.08)
            held = {
                direction: next() < 0.7 ? forward : -forward,
                crouch: next() < 0.2,
            };
        const attacks = ["punch", "kick", "special"] as const;
        return {
            ...held,
            jump: next() < 0.01,
            attack: next() < 0.07 ? attacks[Math.floor(next() * 3)] : undefined,
        };
    };
}

/** Two links with a slow connection between them. The reliable messages arrive in order, the others maybe not at all. */
function wire({ latency = 0, jitter = 0, loss = 0 } = {}) {
    const random = seededRandom(3).next;
    let now = 0;
    let mail: { at: number; to: number; message: string; reliable: boolean }[] =
        [];
    const listeners = [new Map(), new Map()] as Map<
        string,
        (data: unknown) => void
    >[];
    const links = [0, 1].map((side): Link => ({
        send(message, reliable = false) {
            if (reliable || random() >= loss)
                mail.push({
                    at: now + latency + (reliable ? 0 : random() * jitter),
                    to: 1 - side,
                    message,
                    reliable,
                });
            return true;
        },
        addEventListener: (type, listener) =>
            listeners[side].set(type, listener),
        close() {
            for (const each of listeners) each.get("close")?.(undefined);
        },
    }));
    function deliver() {
        now++;
        const due = mail.filter(({ at }) => at <= now);
        mail = mail.filter(({ at }) => at > now);
        for (const { to, message, reliable } of due)
            listeners[to].get("message")?.({ message, reliable });
    }
    return { links, deliver };
}

describe("the inputs", () => {
    test("fit in a number", () => {
        for (const direction of [-1, 0, 1])
            for (const jump of [false, true])
                for (const crouch of [false, true])
                    for (const attack of [
                        undefined,
                        "punch",
                        "kick",
                        "special",
                    ] as const) {
                        const input = { direction, jump, crouch, attack };
                        expect(unpack(pack(input))).toEqual(input);
                    }
    });

    test.each([null, "9", -1, 1.5, NaN, 1e9, {}, 3])(
        "%j from the other side is harmless",
        (value) => {
            const { direction } = unpack(value);
            expect([-1, 0, 1]).toContain(direction);
        },
    );
});

function duel(conditions: Parameters<typeof wire>[0]) {
    const { links, deliver } = wire(conditions);
    const sides = ([0, 1] as const).map((side) => {
        const fight = new Duel("Kael", side, (message) =>
            links[side].send(message),
        );
        links[side].addEventListener("message", ({ message }) =>
            fight.receive(message),
        );
        const hits: string[] = [];
        const update = (input: Input) => {
            for (const { target, blocked } of fight.update(input))
                hits.push(`${target.name} ${blocked}`);
        };
        return { fight, hits, update };
    });
    return { sides, deliver };
}

function fightOut(conditions: Parameters<typeof wire>[0], seed = 1) {
    const game = duel(conditions);
    const players = [hands(seed, 1), hands(seed + 100, -1)];
    let updates = 0;
    while (game.sides.some(({ fight }) => !fight.over) && updates++ < 6000) {
        game.deliver();
        game.sides.forEach(({ fight, update }, i) => {
            if (!fight.over) update(players[i]());
        });
    }
    return game.sides;
}

describe("a duel", () => {
    test.each([
        ["on a good connection", { latency: 2 }],
        ["on a slow one", { latency: 6, jitter: 3 }],
        ["on a bad one", { latency: 4, jitter: 5, loss: 0.3 }],
    ])("ends the same for both %s", (_, conditions) => {
        for (const seed of [1, 2, 3, 4]) {
            const [one, two] = fightOut(conditions, seed);
            expect(one.fight.over && two.fight.over).toBe(true);
            expect(one.fight.round.finished).toBe(true);
            expect(one.fight.round.getState()).toEqual(
                two.fight.round.getState(),
            );
            expect(one.fight.recording.end).toBe(two.fight.recording.end);
            expect(one.fight.desynced || two.fight.desynced).toBe(false);
        }
    });

    test("shows each hit once, even if a late input repeats its step", () => {
        for (const seed of [1, 2, 3, 4]) {
            const [exact] = fightOut({ latency: 1 }, seed);
            expect(exact.hits.length).toBeGreaterThan(5);
            // A recording has the final hits.
            const { recording } = exact.fight;
            recording.seek(0);
            const final: string[] = [];
            while (recording.position < recording.end)
                for (const { target, blocked } of recording.replay() ?? [])
                    final.push(`${target.name} ${blocked}`);
            expect(exact.hits).toEqual(final);
        }
        // With wrong guesses, a few more can appear for a moment. But never all of them twice.
        for (const seed of [1, 2, 3, 4]) {
            const [{ fight, hits }] = fightOut({ latency: 6 }, seed);
            fight.recording.seek(0);
            let final = 0;
            while (fight.recording.position < fight.recording.end)
                final += fight.recording.replay()?.length ?? 0;
            expect(hits.length).toBeGreaterThanOrEqual(final);
            expect(hits.length).toBeLessThan(final * 1.4);
        }
    });

    test("can replay the last attack", () => {
        const [{ fight }] = fightOut({ latency: 3 });
        const { recording } = fight;
        const replay = new Replay(recording, 45);
        let last = 0;
        let hits = 0;
        for (let i = 0; i < 1000 && !replay.done; i++) {
            const landed = replay.update().length;
            hits += landed;
            if (landed) last = recording.position;
        }
        expect(hits).toBeGreaterThan(0);
        expect(last).toBe(recording.end); // without the steps after the knockout
        expect(fight.round.finished).toBe(true);
    });

    test("keeps a press while it waits for the other one", () => {
        const { sides, deliver } = duel({});
        const [one, two] = sides;
        for (let i = 0; i < 20; i++) one.update({});
        expect(one.fight.waiting).toBe(true);
        one.update({ attack: "punch" });
        one.update({});
        for (let i = 0; i < 30; i++) {
            deliver();
            one.update({});
            two.update({});
            if (one.fight.round.player.move) break;
        }
        expect(one.fight.round.player.move).toBe("punch");
    });
});

function play(conditions?: Parameters<typeof wire>[0]) {
    const { links, deliver } = wire(conditions);
    const sides = ([0, 1] as const).map((side) => {
        const events: string[] = [];
        const session = new Session(links[side], side, {
            start: (fight, first) =>
                events.push(
                    `${first ? "match" : "round"} ${fight.round.player.name}`,
                ),
            choose: () => events.push("choose"),
            apart: () => events.push("apart"),
            end: () => events.push("end"),
        });
        return { session, events };
    });
    const wait = (updates = 30) => {
        for (let i = 0; i < updates; i++) deliver();
    };
    function fight(seed: number) {
        const players = [hands(seed, 1), hands(seed + 100, -1)];
        const running = () =>
            sides.some(({ session }) => session.duel && !session.duel.over);
        for (let i = 0; i < 6000 && running(); i++) {
            deliver();
            sides.forEach(({ session: { duel } }, j) => {
                if (duel && !duel.over) duel.update(players[j]());
            });
        }
        return sides.map(({ session }) => session.duel?.round.winner?.name);
    }
    return { sides, wait, fight };
}

describe("a session", () => {
    const pairs: [string, number, Name, string][] = [
        ["host", 0, "Lian", "match Lian"],
        ["guest", 1, "Lian", "match Kael"],
    ];
    test.each(pairs)(
        "the %s gets the fighter they pick",
        (_, side, name, event) => {
            const { sides, wait } = play({ latency: 3 });
            sides[side].session.pick(name);
            wait();
            for (const { events } of sides) expect(events).toEqual([event]);
        },
    );

    test("both see the same fighters when they pick at the same time", () => {
        const { sides, wait } = play({ latency: 5 });
        for (const { session } of sides) session.pick("Lian");
        wait();
        for (const { events } of sides) expect(events).toEqual(["match Lian"]);
    });

    test("goes on when both are ready, for several rounds and a new choice", () => {
        const { sides, wait, fight } = play({
            latency: 4,
            jitter: 4,
            loss: 0.2,
        });
        const [host, guest] = sides;
        guest.session.pick("Kael");
        wait();
        for (let round = 1; round <= 4; round++) {
            const [one, two] = fight(round);
            expect(one).toBe(two);
            host.session.next();
            host.session.next(); // twice is the same
            wait();
            expect(host.events).toHaveLength(round);
            guest.session.next();
            wait();
        }
        const rounds = Array.from({ length: 4 }, () => "round Lian");
        for (const { events } of sides)
            expect(events).toEqual(["match Lian", ...rounds]);

        fight(9);
        host.session.next();
        guest.session.choose();
        wait();
        host.session.pick("Kael");
        wait();
        for (const { events } of sides)
            expect(events.slice(5)).toEqual(["choose", "match Kael"]);
        const [one, two] = fight(10);
        expect(one).toBe(two);
    });

    test.each([0, 1])(
        "a new choice counts for someone who hasn't seen the end yet (%i)",
        (side) => {
            const { sides, wait } = play({ latency: 3 });
            const [ahead, behind] = [sides[side], sides[1 - side]];
            ahead.session.pick("Kael");
            wait();
            const { duel } = ahead.session;
            const other = behind.session.duel;
            const players = [hands(1, 1), hands(101, -1)];
            for (let i = 0; i < 6000 && !duel?.over; i++) {
                wait(1);
                duel?.update(players[side]());
                // Then their page is in the background.
                if (!duel?.round.finished) other?.update(players[1 - side]());
                else if (i % 20 === 0) other?.update({});
            }
            expect(duel?.over).toBe(true);
            expect(other?.over).toBe(false);
            ahead.session.choose();
            wait();
            ahead.session.pick("Lian");
            wait();
            for (const { events } of sides) {
                expect(events[1]).toBe("choose");
                expect(events[2]).toMatch("match");
            }
        },
    );

    test("a choice from before a round doesn't end it", () => {
        const { sides, wait, fight } = play({ latency: 5 });
        const [host, guest] = sides;
        host.session.pick("Kael");
        wait();
        fight(1);
        host.session.choose();
        guest.session.choose();
        host.session.pick("Lian");
        wait();
        for (const { events } of sides)
            expect(events.at(-1)).toBe("match Lian");
        for (const { events } of sides)
            expect(events.filter((event) => event === "choose")).toHaveLength(
                1,
            );
    });

    test("both hear when it ends", () => {
        const { sides } = play();
        sides[0].session.leave();
        for (const { events } of sides) expect(events).toEqual(["end"]);
    });

    test("both stop when their fights aren't the same", () => {
        const { sides, wait, fight } = play({ latency: 2 });
        sides[0].session.pick("Kael");
        wait();
        const { duel } = sides[1].session;
        if (duel) duel.round.cpu.health = 60;
        fight(1);
        wait();
        for (const { events } of sides)
            expect(events).toEqual(["match Kael", "apart"]);
    });

    test("ignores messages that make no sense", () => {
        const { links, deliver } = wire();
        const events: string[] = [];
        const add = (name: string) => () => events.push(name);
        new Session(links[0], 0, {
            start: add("start"),
            choose: add("choose"),
            apart: add("apart"),
            end: add("end"),
        });
        for (const message of [
            "",
            "null",
            "{",
            '{"type":"pick","name":"Bob"}',
            '{"type":"start","id":7,"name":"Kael"}',
            '{"type":"start","id":1,"name":"Kael"}', // only the host does this
            '{"type":"ready","id":"1"}',
            "1:{}",
        ])
            for (const reliable of [true, false])
                links[1].send(message, reliable);
        deliver();
        expect(events).toEqual([]);
    });
});
