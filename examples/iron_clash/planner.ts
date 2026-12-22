import type { Fighter, Input, Name, Round } from "./combat";

// All in frames: how long an attack takes to be noticed (anything faster has to be expected), how far to look ahead
// (an attack, its recovery and the answer to it), and how long to walk or guard before thinking again.
const REACTION = 12;
const HORIZON = 80;
const HOLD = 3;
// Trying everything out at once would take most of a frame, so spread it over a few. It starts that much sooner, both
// after an attack and before it can act again.
const THINKING = 4;
const NOTICE = REACTION - THINKING + 1;
// Stop looking ahead once neither fighter has done anything for this long.
const QUIET = 16;
// How much the worst answer counts, next to the likely ones. Less is greedier. It fades while nothing lands, until the
// CPU takes its chances after this many frames.
const CAUTION = 0.8;
const PATIENCE = 240;
// Answers that are less likely than this don't count.
const UNLIKELY = 0.03;
// How much each new observation fades the older ones.
const MEMORY = 0.96;
// How many points of damage a plan can fall short of the best one, to stay unpredictable.
const WHIM = 2;
// How many frames of thinking to remember, enough for a long rewind.
const KNOWN = 2400;

const toward = (self: Fighter, other: Fighter) => (other.x >= self.x ? 1 : -1);
const guard = (self: Fighter, other: Fighter): Input => ({
    direction: -toward(self, other),
});
const free = (f: Fighter) => !f.move && !f.stun && !f.blockstun;

/** What a fighter does over the next frames. Both sides choose from the same actions. */
type Script = (self: Fighter, other: Fighter, frame: number) => Input;

/** Attack, chain a hit that allows it into another attack, and then guard. */
function attack(press: Input, chain?: Input): Script {
    return (self, other, frame) => {
        if (!frame) return press;
        if (chain && self.landed) return chain;
        return self.move ? {} : guard(self, other);
    };
}

const kick: Input = { attack: "kick" };
const sweep: Input = { crouch: true, attack: "kick" };
const scripts = {
    wait: () => ({}),
    walk: (self, other) => ({ direction: toward(self, other) }),
    guard,
    low: (self, other) => ({ ...guard(self, other), crouch: true }),
    jump: (self, other, frame) => ({
        direction: toward(self, other),
        jump: !frame,
        attack: frame === 16 && self.airborne ? "kick" : undefined,
    }),
    // Guard until the other's attack is over, and strike back.
    counter: (self, other) => {
        if (!free(self)) return self.move ? {} : guard(self, other);
        if (other.recoveryFrame <= 0) return guard(self, other);
        const close = Math.abs(other.x - self.x) < self.stats.kick.reach + 40;
        return close ? kick : { attack: "special" };
    },
    punch: attack({ attack: "punch" }, kick),
    jab: attack({ crouch: true, attack: "punch" }, sweep),
    kick: attack(kick),
    sweep: attack(sweep),
    special: attack({ attack: "special" }),
} satisfies Record<string, Script>;

type Action = keyof typeof scripts;
const actions = Object.keys(scripts) as Action[];
const attacks: readonly Action[] = ["punch", "jab", "kick", "sweep", "special"];

// People answer an attack differently than they open, up close or from afar.
const situations = ["near", "far", "attacked"] as const;
type Situation = (typeof situations)[number];
type Habits = Record<Situation, number[]>;
type Answers = readonly (readonly [action: Action, chance: number])[];

/** A decision in progress: what it's about, and the scores of the actions tried so far. */
interface Thought {
    /** What it keeps doing while it thinks, and for how long it has. */
    current: Action;
    age: number;
    start: ReturnType<Round["getState"]>;
    near: Situation;
    usual: Answers;
    attacked: Answers;
    caution: number;
    whims: readonly number[];
    scores: readonly number[];
}

/** How many frames until a fighter can act again. */
function busy(f: Fighter) {
    return f.move
        ? f.stats[f.move].recovery - f.recoveryFrame
        : f.stun + f.blockstun;
}

/**
 * Chooses what to do by trying it: it copies the fight into a practice round, plays each of its actions against the
 * player's likely answers, and takes the one that turns out best. It learns those answers by watching.
 *
 * It plays fair. It never knows which buttons are pressed, and only notices an attack after a while.
 */
export class Planner {
    private action: Action = "wait";
    private age = 0;
    private hold = 0;
    private waited = 0;
    private thought: Thought | null = null;
    private situation: Situation = "far";
    private seen: Action | null = null;
    private started: Action = "wait"; // the player's attack, maybe not noticed yet
    private habits: Habits = {
        near: actions.map(() => 0.5),
        far: actions.map(() => 0.5),
        attacked: actions.map(() => 0.5),
    };
    // The latest scores, by everything they depend on: a rewound fight needs the same ones again.
    private readonly known = new Map<string, readonly number[]>();
    private practice: Round | null = null;
    private blank: ReturnType<Round["getState"]> | null = null;

    constructor(
        private readonly createRound: (name: Name) => Round,
        private readonly random: () => number,
    ) {}

    getState() {
        const { action, age, hold, waited, thought } = this;
        const { situation, seen, started } = this;
        const { near, far, attacked } = this.habits;
        return {
            ...{ action, age, hold, waited, thought },
            ...{ situation, seen, started },
            habits: {
                near: [...near],
                far: [...far],
                attacked: [...attacked],
            },
        };
    }

    setState({ habits, ...state }: ReturnType<Planner["getState"]>) {
        Object.assign(this, state);
        for (const situation of situations)
            this.habits[situation] = [...habits[situation]];
    }

    decide(cpu: Fighter, player: Fighter): Input {
        this.watch(cpu, player);
        this.waited = cpu.stun || cpu.landed ? 0 : this.waited + 1;
        if (cpu.airborne || busy(cpu) >= THINKING) {
            this.thought = null;
            this.hold = 0; // think again in time to act
            if (cpu.stun) this.action = "guard";
        } else {
            const noticed = player.move && player.frame === NOTICE;
            if (noticed || (!this.thought && this.hold-- <= 0))
                this.thought = this.begin(cpu, player);
            if (this.thought) this.think(this.thought);
        }
        return scripts[this.action](cpu, player, this.age++);
    }

    /** Remember the most telling thing the player does until the next decision. */
    private watch(cpu: Fighter, player: Fighter) {
        if (player.move && !player.frame)
            this.started = cpu.recoveryFrame > 0 ? "counter" : player.move;
        if (player.move && player.frame >= NOTICE) {
            if (player.frame === NOTICE) this.seen = this.started;
            return;
        }
        // Until it's noticed, an attack looks like standing still.
        const { seen } = this;
        if (player.stun || seen === "counter") return;
        if (seen && attacks.includes(seen)) return;
        if (player.airborne) this.seen = "jump";
        else if (player.crouching) this.seen = "low";
        else if (player.guarding || player.stride < 0) this.seen = "guard";
        else if (seen !== "guard" && seen !== "low")
            this.seen = player.stride ? "walk" : "wait";
    }

    private learn() {
        if (!this.seen) return;
        const habits = this.habits[this.situation];
        for (const i of habits.keys()) habits[i] *= MEMORY;
        habits[actions.indexOf(this.seen)]++;
        this.seen = null;
    }

    /** Look at the fight, to decide what to do. */
    private begin(cpu: Fighter, player: Fighter): Thought {
        this.learn();
        const hidden = player.getState();
        hidden.attacks = [];
        hidden.jumps = [];
        hidden.jumpHeld = false;
        if (player.frame < NOTICE) hidden.move = null;
        const near = Math.abs(cpu.x - player.x) < 220 ? "near" : "far";
        this.practice ??= this.createRound(player.name);
        this.blank ??= this.practice.getState();
        return {
            current: this.action,
            age: this.age,
            start: {
                ...this.blank,
                timed: false,
                player: hidden,
                cpu: cpu.getState(),
            },
            near,
            usual: this.answers(near),
            attacked: this.answers("attacked"),
            caution: CAUTION * Math.max(0, 1 - this.waited / PATIENCE),
            whims: actions.map(() => WHIM * this.random()),
            scores: [],
        };
    }

    /** Try the next few actions, and decide after the last one. */
    private think(thought: Thought) {
        const { start, ...rest } = thought;
        const { whims, usual, attacked } = rest;
        const scores = [...thought.scores];
        const key = JSON.stringify([start.player, start.cpu, rest]);
        const known = this.known.get(key);
        if (known) scores.push(...known);
        else {
            const count = Math.ceil(actions.length / THINKING);
            const next = actions.slice(scores.length, scores.length + count);
            const rated = next.map((action) => {
                const answers = attacks.includes(action) ? attacked : usual;
                return this.rate(thought, action, answers);
            });
            if (this.known.size >= KNOWN) this.known.clear();
            this.known.set(key, rated);
            scores.push(...rated);
        }
        if (scores.length < actions.length) {
            this.thought = { ...thought, scores };
            return;
        }
        const totals = scores.map((score, i) => score + whims[i]);
        this.action = actions[totals.indexOf(Math.max(...totals))];
        this.thought = null;
        this.age = 0;
        this.hold = HOLD;
        this.situation = attacks.includes(this.action)
            ? "attacked"
            : thought.near;
    }

    /** What to expect from the player in a situation, and the chance of each answer. */
    private answers(situation: Situation): Answers {
        const counts = this.habits[situation];
        const total = counts.reduce((sum, count) => sum + count, 0);
        return actions
            .map((action, i) => [action, counts[i] / total] as const)
            .filter(([, chance]) => chance > UNLIKELY);
    }

    /** How well an action goes against the player's answers, between the likely and the worst outcome. */
    private rate(thought: Thought, action: Action, answers: Answers) {
        let expected = 0;
        let worst = Infinity;
        for (const [answer, chance] of answers) {
            const value = this.foresee(thought, action, answer);
            expected += chance * value;
            worst = Math.min(worst, value);
        }
        return expected + thought.caution * (worst - expected);
    }

    /** Play both actions out, and return how well it goes for the CPU, in points of damage. */
    private foresee(
        { start, current, age }: Thought,
        action: Action,
        answer: Action,
    ) {
        const round = this.practice;
        if (!round) return 0;
        round.setState(start);
        const { player, cpu } = round;
        let frame = 0;
        let quiet = 0;
        for (let i = 0; i < HORIZON && quiet < QUIET && !round.finished; i++) {
            if (round.freeze) {
                round.step({}, {});
                continue;
            }
            // It only acts once it's done thinking.
            const acting = frame - (THINKING - 1);
            const own =
                acting < 0
                    ? scripts[current](cpu, player, age + frame)
                    : scripts[action](cpu, player, acting);
            round.step(scripts[answer](player, cpu, frame), own);
            frame++;
            const still = [player, cpu].every((f) => free(f) && !f.airborne);
            quiet = still ? quiet + 1 : 0;
        }
        const dealt = start.player.health - player.health;
        const taken = start.cpu.health - cpu.health;
        const ahead = Math.max(-20, Math.min(20, busy(player) - busy(cpu)));
        const apart = Math.max(0, Math.abs(cpu.x - player.x) - 150);
        return (
            dealt -
            taken +
            (player.health ? 0 : 50) -
            (cpu.health ? 0 : 50) +
            0.15 * ahead -
            0.02 * apart
        );
    }
}
