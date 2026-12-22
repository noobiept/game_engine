import { describe, expect, test } from "vitest";
import { RandomStreams, seededRandom } from "./random";
import { Rollback, type RollbackArgs } from "./rollback";
import type { Simulation } from "./timeline";

type Inputs = readonly [number, number];
type State = { hash: number; steps: number };

/** Every input changes everything after it, so a wrong or a misplaced one always shows. */
class Scramble implements Simulation<Inputs, State, number> {
    private state = { hash: 1, steps: 0 };
    noise = 0;
    step([a, b]: Inputs) {
        const { hash, steps } = this.state;
        this.state = {
            hash: (hash * 31 + a * 7 + b * 13 + this.noise + 1) % 1000003,
            steps: steps + 1,
        };
        return this.state.hash;
    }
    getState() {
        return { ...this.state };
    }
    setState(state: State) {
        this.state = { ...state };
    }
}

interface Conditions {
    /** In updates of the game. */
    latency?: number;
    jitter?: number;
    loss?: number;
    copies?: number;
    /** How many updates the first game starts sooner. */
    headstart?: number;
}

/** Two games that only know each other through a network that behaves badly, but always in the same way. */
function connect(
    { latency = 0, jitter = 0, loss = 0, copies = 0 }: Conditions = {},
    args: Partial<RollbackArgs<number>> = {},
) {
    const random = seededRandom(7).next;
    const mail: { at: number; to: 0 | 1; message: string }[] = [];
    let now = 0;
    const network = { broken: false };
    const sides = ([0, 1] as const).map((player) => {
        const simulation = new Scramble();
        const pressed: number[] = [];
        const shown = new Map<number, number>();
        const corrected = new Set<number>();
        const rollback = new Rollback<number, State, number>(simulation, {
            player,
            idle: 0,
            send(message) {
                if (network.broken || random() < loss) return;
                for (let i = 0; i <= (random() < copies ? 1 : 0); i++)
                    mail.push({
                        at: now + latency + random() * jitter,
                        to: player ? 0 : 1,
                        message,
                    });
            },
            ...args,
        });
        const update = (input: number) => {
            const { advanced, results } = rollback.update(input);
            if (advanced) pressed.push(input);
            for (const { step, result, corrected: again } of results) {
                expect(shown.has(step)).toBe(again);
                if (again) corrected.add(step);
                shown.set(step, result);
            }
            return advanced;
        };
        return { rollback, simulation, pressed, shown, corrected, update };
    });
    function deliver() {
        now++;
        const due = mail.filter(({ at }) => at <= now);
        for (const letter of due) {
            mail.splice(mail.indexOf(letter), 1);
            sides[letter.to].rollback.receive(letter.message);
        }
    }
    return { sides, deliver, network, mail };
}

/** Change what's held now and then, like a person does. */
function hands(seed: number) {
    const { next } = seededRandom(seed);
    let held = 0;
    return () => (next() < 0.15 ? (held = Math.floor(next() * 5)) : held);
}

function play(
    game: ReturnType<typeof connect>,
    updates: number,
    headstart = 0,
) {
    const [first, second] = [hands(1), hands(2)];
    for (let i = 0; i < headstart; i++) game.sides[0].update(first());
    for (let i = 0; i < updates; i++) {
        game.deliver();
        game.sides[0].update(first());
        game.sides[1].update(second());
    }
}

/** What happens when both games know every input in time. */
function truth({ sides }: ReturnType<typeof connect>, delay: number) {
    const simulation = new Scramble();
    return (step: number) => {
        const { steps } = simulation.getState();
        let result = 0;
        for (let i = steps; i <= step; i++) {
            const [a, b] = sides.map(({ pressed }) => pressed[i - delay] ?? 0);
            result = simulation.step([a, b]);
        }
        return result;
    };
}

describe("two games stay the same", () => {
    test.each<[string, Conditions]>([
        ["on one computer", {}],
        ["on a good connection", { latency: 2 }],
        ["on a slow connection", { latency: 7, jitter: 1 }],
        ["when messages arrive in another order", { latency: 1, jitter: 6 }],
        ["when one starts sooner", { latency: 1, headstart: 7 }],
        ["when messages arrive twice", { latency: 3, copies: 0.5 }],
        ["when a third of the messages are lost", { latency: 3, loss: 0.33 }],
        [
            "when everything goes wrong",
            { latency: 4, jitter: 5, loss: 0.25, copies: 0.3 },
        ],
    ])("%s", (_, conditions) => {
        const game = connect(conditions);
        play(game, 1500, conditions.headstart);
        const right = truth(game, 2);
        const confirmed = Math.min(
            ...game.sides.map(({ rollback }) => rollback.confirmed),
        );
        expect(confirmed).toBeGreaterThan(1000);
        for (let step = 0; step < confirmed; step++) {
            const result = right(step);
            for (const { shown } of game.sides)
                expect(shown.get(step)).toBe(result);
        }
        for (const { rollback } of game.sides)
            expect(rollback.desynced).toBe(false);
    });

    test("nothing has to be corrected when the messages arrive within the delay", () => {
        const game = connect({ latency: 2 }, { delay: 3 });
        play(game, 300);
        for (const { corrected } of game.sides) expect(corrected.size).toBe(0);

        const late = connect({ latency: 6 }, { delay: 3 });
        play(late, 300);
        for (const { corrected } of late.sides)
            expect(corrected.size).toBeGreaterThan(20);
    });
});

describe("waiting", () => {
    test("goes on without the other player for a moment, then waits, and continues", () => {
        const { sides, deliver, network } = connect({}, { maxPrediction: 6 });
        const [one, two] = sides;
        network.broken = true;
        const alone = Array.from({ length: 20 }, () => one.update(1));
        expect(alone.filter(Boolean)).toHaveLength(6);
        expect(one.rollback.waiting).toBe(true);
        expect(one.rollback.confirmed).toBe(0);

        network.broken = false;
        two.update(1);
        one.update(1);
        deliver();
        one.update(1); // lets the other one catch up a bit
        expect(one.rollback.waiting).toBe(false);
        expect(one.update(1)).toBe(true);
    });

    test("an own input counts after the delay, without waiting for anyone", () => {
        const { sides, network } = connect({}, { delay: 2 });
        network.broken = true;
        const pressed = connect({}, { delay: 2 });
        pressed.network.broken = true;
        const results = [0, 0, 0, 0].map((_, i) => {
            sides[0].update(0);
            pressed.sides[0].update(i === 0 ? 4 : 0);
            return sides[0].shown.get(i) === pressed.sides[0].shown.get(i);
        });
        expect(results).toEqual([true, true, false, false]);
    });

    test("a game that runs ahead slows down a little, instead of making the other one guess", () => {
        const { sides, deliver } = connect({ latency: 2 });
        const [ahead, behind] = sides;
        for (let i = 0; i < 6; i++) ahead.update(0);
        const lead = () =>
            ahead.rollback.timeline.position -
            behind.rollback.timeline.position;
        expect(lead()).toBe(6);
        let skipped = 0;
        for (let i = 0; i < 400; i++) {
            deliver();
            if (!ahead.update(0)) skipped++;
            behind.update(0);
        }
        expect(Math.abs(lead())).toBeLessThanOrEqual(1);
        expect(skipped).toBeLessThan(10);
    });
});

test("the guess is the last input, unless the game knows better", () => {
    const guesses = (args: Partial<RollbackArgs<number>>) => {
        const seen: Inputs[] = [];
        const simulation = new Scramble();
        const step = simulation.step.bind(simulation);
        simulation.step = (inputs) => {
            seen.push(inputs);
            return step(inputs);
        };
        const make = (player: 0 | 1, send: (message: string) => void) =>
            new Rollback<number, State, number>(
                player ? new Scramble() : simulation,
                { player, idle: 0, delay: 0, send, ...args },
            );
        const one = make(0, () => {});
        make(1, (message) => one.receive(message)).update(4);
        for (let i = 0; i < 3; i++) one.update(0);
        return seen.map(([, other]) => other);
    };
    expect(guesses({})).toEqual([4, 4, 4]);
    expect(guesses({ predict: (last) => last - 1 })).toEqual([4, 3, 3]);
});

test("notices when the games aren't the same", () => {
    const game = connect({ latency: 2 });
    play(game, 200);
    game.sides[1].simulation.noise = 1;
    play(game, 200);
    for (const { rollback } of game.sides) expect(rollback.desynced).toBe(true);
});

test("a player who's done still gives the other one the last inputs", () => {
    const { sides, deliver, network, mail } = connect({ latency: 1 });
    const [done, late] = sides;
    network.broken = true;
    for (let i = 0; i < 5; i++) {
        done.update(3);
        late.update(1);
    }
    done.rollback.close();
    expect(done.update(1)).toBe(false);
    network.broken = false;
    for (let i = 0; i < 6; i++) {
        deliver();
        late.update(1);
    }
    expect(late.rollback.confirmed).toBeGreaterThanOrEqual(5);
    // And then there's nothing left to say.
    late.rollback.close();
    for (let i = 0; i < 10; i++) deliver();
    expect(mail).toHaveLength(0);
});

test("ignores messages that make no sense", () => {
    const { sides } = connect();
    const [{ rollback, update }] = sides;
    for (const message of [
        "",
        "hello",
        "null",
        "[]",
        "{}",
        '{"at":0,"ack":-1,"from":0,"inputs":[1],"lead":0}',
        '{"at":0,"ack":999,"from":0,"inputs":[1],"lead":0}',
        '{"at":0,"ack":0,"from":0.5,"inputs":[1],"lead":0}',
        '{"at":0,"ack":0,"from":0,"inputs":{"length":9},"lead":0}',
        '{"at":"1","ack":0,"from":0,"inputs":[1],"lead":0}',
        `{"at":0,"ack":0,"from":0,"inputs":[${"1,".repeat(5000)}1],"lead":0}`,
    ])
        rollback.receive(message);
    for (let i = 0; i < 20; i++) update(0);
    expect(rollback.confirmed).toBe(0);
    expect(rollback.waiting).toBe(true);
});

test("a flood of inputs and checksums doesn't fill the memory", () => {
    const { sides } = connect();
    const [{ rollback, update }] = sides;
    const inputs = Array.from({ length: 1000 }, () => 1);
    for (let i = 0; i < 50; i++)
        rollback.receive(
            JSON.stringify({
                ...{ at: 0, ack: 0, lead: 0, inputs, from: i * 1000 },
                check: [30 * i + 30, 1],
            }),
        );
    for (let i = 0; i < 1100; i++) update(0);
    expect(rollback.timeline.position).toBeLessThan(1020);
});

test("inputs of the other player can be cleaned, and are the same on both sides", () => {
    const parse = (input: unknown) =>
        typeof input === "number" ? Math.max(0, Math.min(4, input)) : 0;
    const game = connect({}, { parse });
    for (let i = 0; i < 20; i++) {
        game.deliver();
        game.sides[0].update(i % 2 ? 900 : -0);
        game.sides[1].update(NaN);
    }
    const [one, two] = game.sides;
    expect(one.rollback.confirmed).toBeGreaterThan(10);
    for (let i = 0; i < 10; i++)
        expect(one.shown.get(i)).toBe(two.shown.get(i));
});

test("non-idempotent input parsing agrees on both sides, including delayed idle inputs and retries", () => {
    const game = connect(
        { latency: 4, loss: 0.2, copies: 0.25 },
        {
            delay: 2,
            idle: 7,
            parse: (n) => (typeof n === "number" ? n + 1 : 0),
        },
    );
    play(game, 200);
    const [a, b] = game.sides;
    const end = Math.min(a.rollback.confirmed, b.rollback.confirmed);
    expect(end).toBeGreaterThan(150);
    const reference = new Scramble();
    for (let i = 0; i < end; i++) {
        const expected = reference.step([
            (a.pressed[i - 2] ?? 7) + 1,
            (b.pressed[i - 2] ?? 7) + 1,
        ]);
        expect(a.shown.get(i)).toBe(expected);
        expect(b.shown.get(i)).toBe(expected);
    }
    expect(a.rollback.desynced || b.rollback.desynced).toBe(false);
});

test("input retries keep the submitted value even when the parser or caller changes it", () => {
    const packets: string[] = [];
    const game = new Rollback(
        {
            step: ([input]: readonly [{ x: number }, { x: number }]) => input.x,
            getState: () => 0,
            setState() {},
        },
        {
            player: 0,
            idle: { x: 0 },
            delay: 0,
            send: (message) => packets.push(message),
            parse(raw) {
                const input = raw as { x: number };
                input.x++;
                return input;
            },
        },
    );
    const input = { x: 1 };
    expect(game.update(input).results[0].result).toBe(2);
    input.x = 42;
    game.update(input);
    expect(JSON.parse(packets[1]).inputs).toEqual([{ x: 1 }, { x: 42 }]);
});

test("a null input is distinct from a missing input, including when predicting", () => {
    type Button = string | null;
    const game = new Rollback<Button, number, readonly [Button, Button]>(
        {
            step: (input) => input,
            getState: () => 0,
            setState() {},
        },
        { player: 0, idle: "idle", delay: 0, send() {} },
    );
    game.receive('{"at":0,"lead":0,"ack":0,"from":0,"inputs":[null]}');
    expect(game.update(null).results[0].result).toEqual([null, null]);
    expect(game.update(null).results[0].result).toEqual([null, null]);
});

describe("undefined as no button", () => {
    type Button = string | undefined;
    const simulation = {
        step: (input: readonly [Button, Button]) => input,
        getState: () => 0,
        setState() {},
    };

    test("a wrong guess of it is corrected", () => {
        const game = new Rollback(simulation, {
            ...{ player: 0, idle: undefined, delay: 0, send() {} },
            predict: () => undefined,
        });
        game.update("kick");
        game.receive('{"at":0,"lead":0,"ack":0,"from":0,"inputs":["jump"]}');
        expect(game.update("kick").results[0]).toEqual({
            step: 0,
            corrected: true,
            result: ["kick", "jump"],
        });
    });

    test("it isn't replaced by an idle input when parse() returns it", () => {
        const game = new Rollback(simulation, {
            ...{ player: 0, idle: "guard", delay: 0, send() {} },
            parse: (input) => (typeof input === "string" ? input : undefined),
        });
        game.receive('{"at":0,"lead":0,"ack":0,"from":0,"inputs":[null]}');
        const [known] = game.update(undefined).results;
        expect(known.result).toEqual([undefined, undefined]);
        // It's also what the next guess starts from.
        const [guess] = game.update("kick").results;
        expect(guess.result).toEqual(["kick", undefined]);
    });
});

test("corrections reuse the original controls after the simulation consumes a button", () => {
    type Controls = { buttons: string[] };
    const game = new Rollback(
        {
            step: ([a, b]: readonly [Controls, Controls]) => [
                a.buttons.pop(),
                b.buttons.pop(),
            ],
            getState: () => 0,
            setState() {},
        },
        {
            player: 0,
            idle: { buttons: [] },
            delay: 0,
            send() {},
            predict(last) {
                return { buttons: last.buttons.splice(0) };
            },
        },
    );
    game.update({ buttons: ["jump"] });
    game.receive(
        '{"at":0,"lead":0,"ack":0,"from":0,"inputs":[{"buttons":["run"]}]}',
    );
    const { results } = game.update({ buttons: [] });
    expect(results[0]).toEqual({
        step: 0,
        corrected: true,
        result: ["jump", "run"],
    });
    expect(results[1].result).toEqual([undefined, "run"]);
    expect(game.update({ buttons: [] }).results[0].result).toEqual([
        undefined,
        "run",
    ]);
});

test("the delayed local and predicted remote controls can share one idle value", () => {
    type Controls = { buttons: string[] };
    const game = new Rollback(
        {
            step: ([a, b]: readonly [Controls, Controls]) => [
                a.buttons.pop(),
                b.buttons.pop(),
            ],
            getState: () => 0,
            setState() {},
        },
        { player: 1, idle: { buttons: ["block"] }, delay: 2, send() {} },
    );
    for (let i = 0; i < 2; i++) {
        expect(game.update({ buttons: [] }).results[0].result).toEqual([
            "block",
            "block",
        ]);
    }
});

test("a random stream used only by a wrong prediction causes no desync", () => {
    const mail: string[][] = [[], []];
    const sides = ([0, 1] as const).map((player) => {
        const random = new RandomStreams(42);
        return new Rollback(
            {
                step([a, b]: Inputs) {
                    if (a && b) random.get("block").next();
                },
                getState: () => random.getState(),
                setState: (state) => random.setState(state),
            },
            {
                player,
                delay: 0,
                idle: 0,
                send: (message) => mail[1 - player].push(message),
            },
        );
    });
    for (let i = 0; i < 100; i++) {
        sides[0].update(Number(i === 0));
        sides[1].update(Number(i === 1)); // predicts both actions at once
        sides.forEach((side, player) => {
            for (const message of mail[player].splice(0)) side.receive(message);
        });
    }
    for (const side of sides) {
        expect(side.confirmed).toBe(100);
        expect(side.desynced).toBe(false);
    }
});

test("a delay covering a full packet doesn't leave both peers waiting forever", () => {
    const game = connect({}, { delay: 1000 });
    play(game, 50);
    for (const { rollback } of game.sides) expect(rollback.confirmed).toBe(50);
});

test.each([
    { delay: -1 },
    { delay: 1.5 },
    { maxPrediction: 0 },
    { maxPrediction: NaN },
])("rejects %o", (args) => {
    expect(() => connect({}, args)).toThrow(RangeError);
});
