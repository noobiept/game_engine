import { type Simulation, Timeline, type TimelineArgs } from "./timeline.js";

export interface RollbackArgs<Input> extends TimelineArgs {
    /** Which player is on this computer: the first (`0`) or the second one (`1`). */
    player: 0 | 1;
    /** The input of someone who does nothing. */
    idle: Input;
    /**
     * Bring a message to the other player's `receive()`. It's fine when some get lost, or arrive late, twice or in
     * another order. Each update resends the oldest unacknowledged inputs, up to 1000 at a time.
     */
    send: (message: string) => void;
    /**
     * Steps until an own input counts, 2 by default. The other player gets it in the meantime, so more of them mean
     * fewer corrections, and slower controls.
     */
    delay?: number;
    /** How many steps to go on without the other player's inputs, 8 by default. After that, it waits for them. */
    maxPrediction?: number;
    /** Guess what the other player does from their last input: the same again, by default. */
    predict?: (last: Input) => Input;
    /** Each side parses the original JSON input once. Validate it here, as the other side can send anything. */
    parse?: (input: unknown) => Input;
}

export interface RollbackResult<Result> {
    /** Which step it's from. */
    step: number;
    /** What `step()` of the simulation returned. */
    result: Result;
    /** Whether it replaces the result that this step had before. */
    corrected: boolean;
}

export interface RollbackUpdate<Result> {
    /** Whether the game moved on by a step. If it didn't, the input wasn't used: keep a button press for the next one. */
    advanced: boolean;
    /** The new results, after the ones that a late input changed. */
    results: RollbackResult<Result>[];
}

interface LocalInput<Input> {
    wire: unknown;
    value: Input;
}

interface Message {
    at: number; // the step of the sender
    lead: number; // how far the sender thinks it's ahead, including the time that messages take
    ack: number; // how many inputs it has
    from: number; // the step of the first input
    inputs: unknown[];
    check?: [step: number, checksum: number];
}

const CHECK = 30; // steps between two checksums
const LONGEST = 1000; // inputs in a message
const SMOOTHING = 0.1;
const PATIENCE = 20; // updates between two skipped steps, to see their effect

/**
 * Play over a network without waiting for the other player. Both sides run the whole game and only send each other what
 * the players press. Until that arrives, a game goes on with a guess. If the guess was wrong, it goes back to that step
 * and repeats the ones after it, before anything is drawn.
 *
 *     const rollback = new Game.Rollback( fight, { // `fight.step()` gets the inputs of both players
 *         player: 0,
 *         idle: {},
 *         send: ( message ) => channel.send( message )
 *     });
 *     channel.onmessage = ( event ) => rollback.receive( event.data );
 *
 *         // on each fixed step of the game
 *     const { results } = rollback.update( input );
 *
 * The simulation has to be deterministic (see `Timeline`), with inputs that `JSON.stringify()` can write (it turns
 * `undefined` into `null`). Avoid functions like `Math.sin()` in it, which aren't exactly the same in every browser.
 * `desynced` tells if the games went apart anyway.
 *
 * Examples -- `iron_clash`
 */
export class Rollback<Input, State, Result = unknown> {
    /** Everything played so far. Don't move it before `close()`. The last steps can still change, see `confirmed`. */
    readonly timeline: Timeline<readonly [Input, Input], State, Result>;
    private readonly player: 0 | 1;
    private readonly idle: LocalInput<Input>;
    private readonly send: (message: string) => void;
    private readonly maxPrediction: number;
    private readonly predict: (last: Input) => Input;
    private readonly parse: (input: unknown) => Input;

    // The inputs that are still needed, by step. The ends are the steps after the last ones.
    private readonly own = new Map<number, LocalInput<Input>>();
    private readonly other = new Map<number, Input>();
    private ownEnd = 0;
    private otherEnd = 0;
    private acknowledged = 0; // how many of the own ones have arrived
    private readonly guesses = new Map<number, string | undefined>();
    private wrong: number | null = null; // the first step with a wrong guess

    private lead: number | null = null;
    private otherLead = 0;
    private pause = 0;

    private readonly checks = new Map<number, number>();
    private readonly otherChecks = new Map<number, number>();
    private isWaiting = false;
    private isDesynced = false;
    private closed = false;

    constructor(
        private readonly simulation: Simulation<
            readonly [Input, Input],
            State,
            Result
        >,
        args: RollbackArgs<Input>,
    ) {
        const { delay = 2, maxPrediction = 8, interval = 5 } = args;
        if (!(Number.isSafeInteger(delay) && delay >= 0))
            throw new RangeError("Expected a whole delay, not below 0");
        if (!(Number.isSafeInteger(maxPrediction) && maxPrediction > 0))
            throw new RangeError("Expected a positive whole maxPrediction");
        this.player = args.player;
        this.send = args.send;
        this.maxPrediction = maxPrediction;
        this.predict = args.predict ?? ((last) => last);
        this.parse = args.parse ?? ((input) => input as Input);
        this.idle = this.prepare(args.idle);
        this.timeline = new Timeline(simulation, {
            interval,
            capacity: Math.max(args.capacity ?? 3600, maxPrediction),
        });
        while (this.ownEnd < delay) this.own.set(this.ownEnd++, this.idle);
    }

    /** How many steps are final, because both inputs are known. A later one can still change. */
    get confirmed() {
        return this.wrong ?? Math.min(this.timeline.position, this.otherEnd);
    }

    /** Whether it stopped to wait for the other player. */
    get waiting() {
        return this.isWaiting;
    }

    /** Whether both games went apart. They can't get back together. */
    get desynced() {
        return this.isDesynced;
    }

    /** Call it on every fixed step, with the input of the player on this computer. */
    update(input: Input): RollbackUpdate<Result> {
        const results: RollbackResult<Result>[] = [];
        if (this.closed) return { advanced: false, results };

        if (this.wrong !== null) {
            const { timeline, wrong } = this;
            const end = timeline.position;
            this.wrong = null;
            timeline.seek(wrong);
            while (timeline.position < end) results.push(this.advance(true));
        }
        this.compareChecks();
        const advanced = this.isReady();
        if (advanced) {
            const local = this.prepare(input);
            this.own.set(this.ownEnd++, local);
        }
        this.write();
        if (advanced) results.push(this.advance(false));
        this.forget();
        return { advanced, results };
    }

    /** Take a message of the other player. Ones that make no sense are ignored. */
    receive(message: string) {
        const read = this.read(message);
        if (!read) return;
        const { at, lead, ack, from, inputs, check } = read;
        const { position } = this.timeline;
        this.acknowledged = Math.max(this.acknowledged, ack);
        for (
            let step = this.otherEnd;
            step >= from &&
            step < from + inputs.length &&
            step < position + LONGEST;
            step++
        ) {
            const input = this.parse(inputs[step - from]);
            this.other.set(step, input);
            this.otherEnd = step + 1;
            const guess = this.guesses.get(step);
            if (this.guesses.delete(step) && guess !== JSON.stringify(input))
                this.wrong = Math.min(this.wrong ?? step, step);
        }
        if (this.closed) {
            if (ack < this.ownEnd) this.write();
            return;
        }
        const ahead = position - at;
        this.lead ??= ahead;
        this.lead += (ahead - this.lead) * SMOOTHING;
        this.otherLead = lead;
        if (check && this.otherChecks.size < LONGEST)
            this.otherChecks.set(...check);
    }

    /**
     * Stop here, for example after the last step of a round is `confirmed`. It still answers the other player, who may
     * need the last inputs to get there too, so keep passing the messages to `receive()`.
     */
    close() {
        this.closed = true;
        this.isWaiting = false;
    }

    private isReady() {
        const { position } = this.timeline;
        this.isWaiting = position - this.otherEnd >= this.maxPrediction;
        if (this.isWaiting) return false;
        if (this.pause) {
            this.pause--;
        } else if (
            this.lead !== null &&
            // Messages take as long in both directions, so what's left is how far the games are apart.
            (this.lead - this.otherLead) / 2 >= 1
        ) {
            this.lead--;
            this.pause = PATIENCE;
            return false;
        }
        return true;
    }

    /** Keep both players' controls intact for corrections, even if predict() or step() consumes a button. */
    private inputs(step: number): readonly [Input, Input] {
        const own = (this.own.get(step) ?? this.idle).value;
        // An input can be `undefined` too, if parse() returns it.
        const last = Math.min(step, this.otherEnd - 1);
        const other = this.other.has(last)
            ? (this.other.get(last) as Input)
            : this.idle.value;
        const pair: readonly [Input, Input] = this.player
            ? [other, own]
            : [own, other];
        if (this.simulation.copyInput) return this.simulation.copyInput(pair);
        // Both players can be using the same idle object. Give each their own copy.
        return [copy(pair[0]), copy(pair[1])];
    }

    private advance(corrected: boolean): RollbackResult<Result> {
        const { timeline, player } = this;
        const step = timeline.position;
        let [first, second] = this.inputs(step);
        if (step >= this.otherEnd) {
            const guess = this.predict(player ? first : second);
            this.guesses.set(step, JSON.stringify(guess));
            if (player) first = guess;
            else second = guess;
        }
        const result = timeline.step([first, second]);
        if (timeline.position % CHECK === 0)
            this.checks.set(
                timeline.position,
                checksum(JSON.stringify(this.simulation.getState())),
            );
        return { step, result, corrected };
    }

    /** Keep the original JSON value for retries, even if the parser changes its argument in place. */
    private prepare(input: Input): LocalInput<Input> {
        const json = JSON.stringify(input) ?? "null";
        return { wire: JSON.parse(json), value: this.parse(JSON.parse(json)) };
    }

    private write() {
        const inputs: unknown[] = [];
        for (
            let step = this.acknowledged;
            step < this.ownEnd && inputs.length < LONGEST;
            step++
        )
            inputs.push((this.own.get(step) ?? this.idle).wire);
        const step = this.confirmed - (this.confirmed % CHECK);
        const check = this.checks.get(step);
        const message: Message = {
            at: this.timeline.position,
            lead: this.lead ?? 0,
            ack: this.otherEnd,
            from: this.acknowledged,
            inputs,
            check: check === undefined ? undefined : [step, check],
        };
        this.send(JSON.stringify(message));
    }

    private read(text: string): Message | null {
        let message: Partial<Message> | null;
        try {
            message = JSON.parse(text) as Partial<Message> | null;
        } catch {
            return null;
        }
        const { at, lead, ack, from, inputs, check } = message ?? {};
        if (!isStep(at) || !isStep(ack) || !isStep(from)) return null;
        if (ack > this.ownEnd || !Number.isFinite(lead)) return null;
        if (!Array.isArray(inputs) || inputs.length > LONGEST) return null;
        const valid =
            Array.isArray(check) && isStep(check[0]) && isStep(check[1]);
        return {
            ...{ at, ack, from, inputs },
            lead: lead ?? 0,
            check: valid ? check : undefined,
        };
    }

    private compareChecks() {
        const { confirmed } = this;
        for (const [step, theirs] of this.otherChecks) {
            if (step > confirmed) continue;
            this.otherChecks.delete(step);
            const ours = this.checks.get(step);
            if (ours !== undefined && ours !== theirs) this.isDesynced = true;
        }
    }

    private forget() {
        // No guess is older than this.
        const needed = this.timeline.position - this.maxPrediction;
        drop(this.own, Math.min(needed, this.acknowledged));
        drop(this.other, Math.min(needed, this.otherEnd - 1));
        drop(this.checks, needed - 10 * CHECK);
        drop(this.otherChecks, needed - 10 * CHECK);
    }
}

function copy<T>(value: T): T {
    return typeof value === "object" && value !== null
        ? structuredClone(value)
        : value;
}

function isStep(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) >= 0;
}

/** Remove what's from before a step. */
function drop(map: Map<number, unknown>, step: number) {
    for (const key of map.keys()) {
        if (key >= step) break; // They were added in order.
        map.delete(key);
    }
}

/** FNV-1a. */
function checksum(text: string) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++)
        hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return hash >>> 0;
}
