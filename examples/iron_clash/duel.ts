import { Rollback } from "../../source/index";
import { type Fighter, type Hit, type Input, type Name, Round } from "./combat";
import type { Recording } from "./replay";

const attacks = [undefined, "punch", "kick", "special"] as const;
// A corrected guess can move a hit by a few steps. Nobody lands two attacks that quickly.
const SAME_HIT = 8;

/** An input as a number: the direction, the jump, the crouch and the attack. */
export function pack({ direction = 0, jump, crouch, attack }: Input) {
    return (
        (Math.sign(direction) + 1) |
        (jump ? 4 : 0) |
        (crouch ? 8 : 0) |
        (attacks.indexOf(attack) << 4)
    );
}

/** Whatever the other side sent, it's an input that somebody could make. */
export function unpack(value: unknown) {
    const bits =
        typeof value === "number" && value >= 0 && value < 64 ? value : 1;
    return {
        direction: ((bits & 3) % 3) - 1,
        jump: !!(bits & 4),
        crouch: !!(bits & 8),
        attack: attacks[(bits >> 4) & 3],
    };
}

interface Step {
    hits: Hit[];
    finished: boolean;
}

/** A round against someone on another computer. Both play all of it, and only send what they press. */
export class Duel {
    readonly round: Round;
    private readonly rollback: Rollback<
        number,
        ReturnType<Round["getState"]>,
        Step
    >;
    private pressed: Input = {}; // What didn't count yet, because the fight had to wait.
    private shown: { step: number; target: Fighter; blocked: boolean }[] = [];
    private lastStep = Infinity; // The one of the knockout, as far as this side knows.
    /** Whether the round is over for both, whatever still arrives. */
    over = false;

    /** The first player (`0`) is on the left, with the fighter of this name. */
    constructor(name: Name, side: 0 | 1, send: (message: string) => void) {
        // Without a CPU there's nothing random, and both sides have to start with the same state.
        const round = (this.round = new Round(name, () => 0));
        this.rollback = new Rollback<
            number,
            ReturnType<Round["getState"]>,
            Step
        >(
            {
                step([first, second]) {
                    const rival = unpack(second);
                    const hits = round.step({ ...unpack(first), rival });
                    return { hits, finished: round.finished };
                },
                getState: () => round.getState(),
                setState: (state) => round.setState(state),
            },
            {
                player: side,
                idle: pack({}),
                send,
                parse: (input) => pack(unpack(input)),
                // Whoever walks or crouches probably goes on with it, but a jump or an attack is a single press.
                predict: (last) => last & 11,
            },
        );
    }

    /** Whether it can't go on without the other player. */
    get waiting() {
        return this.rollback.waiting;
    }

    get desynced() {
        return this.rollback.desynced;
    }

    /** The round up to the knockout, once it's `over`. */
    get recording(): Recording {
        const { timeline } = this.rollback;
        const end = this.lastStep + 1;
        return {
            start: timeline.start,
            end,
            get position() {
                return Math.min(end, timeline.position);
            },
            seek: (position) => timeline.seek(Math.min(end, position)),
            replay: () =>
                timeline.position < end ? timeline.replay()?.hits : undefined,
        };
    }

    receive(message: string) {
        this.rollback.receive(message);
    }

    /** Advance by a step, if possible, and return the hits that weren't shown yet. */
    update(input: Input): Hit[] {
        this.pressed = {
            jump: this.pressed.jump || input.jump,
            attack: input.attack ?? this.pressed.attack,
        };
        const { advanced, results } = this.rollback.update(
            pack({ ...input, ...this.pressed }),
        );
        if (advanced) this.pressed = {};

        const hits: Hit[] = [];
        for (const { step, result } of results) {
            if (result.finished) this.lastStep = Math.min(this.lastStep, step);
            else if (step >= this.lastStep) this.lastStep = Infinity;
            this.shown = this.shown.filter((hit) => step - hit.step < 60);
            for (const hit of result.hits) {
                const { target, blocked } = hit;
                const known = this.shown.some(
                    (other) =>
                        other.target === target &&
                        other.blocked === blocked &&
                        Math.abs(other.step - step) < SAME_HIT,
                );
                if (known) continue;
                this.shown.push({ step, target, blocked });
                hits.push(hit);
            }
        }
        if (this.lastStep < this.rollback.confirmed) {
            this.over = true;
            this.rollback.close();
        }
        return hits;
    }
}
