import {
    Clock,
    Container,
    InputBuffer,
    Rectangle,
    type SeededRandom,
} from "../../source/index";
import { Planner } from "./planner";

// One update is one frame of combat, including the windup, contact and recovery.
export const FPS = 60;
export const WIDTH = 960;
export const HEIGHT = 540;
export const FLOOR = 465;
const EDGE = 80;
const SPACING = 102;
const ACTIVE = 5;
const ROUND_TIME = 60 * FPS;

const moves = ["punch", "kick", "jab", "sweep", "special"] as const;
type Button = "punch" | "kick" | "special";
export type Move = (typeof moves)[number];

const fighters = {
    Kael: {
        speed: 5.8,
        jump: 16,
        width: 76,
        height: 180,
        punch: { windup: 7, recovery: 14, reach: 122, damage: 7 },
        kick: { windup: 14, recovery: 21, reach: 153, damage: 13 },
        jab: { windup: 5, recovery: 10, reach: 105, damage: 5 },
        sweep: { windup: 11, recovery: 22, reach: 156, damage: 10 },
        special: {
            windup: 17,
            recovery: 29,
            reach: 135,
            damage: 16,
            travel: 87,
        },
    },
    Lian: {
        speed: 4.8,
        jump: 15.5,
        width: 72,
        height: 180,
        punch: { windup: 10, recovery: 17, reach: 116, damage: 9 },
        kick: { windup: 18, recovery: 26, reach: 151, damage: 16 },
        jab: { windup: 7, recovery: 12, reach: 110, damage: 7 },
        sweep: { windup: 13, recovery: 25, reach: 158, damage: 12 },
        special: {
            windup: 23,
            recovery: 34,
            reach: 151,
            damage: 20,
            travel: 70,
        },
    },
};

export type Name = keyof typeof fighters;
// Heights from the floor. A crouch clears a punch but remains vulnerable to kicks.
const strikes = {
    punch: { y: -150, height: 44, step: 8 },
    kick: { y: -134, height: 48, step: 14 },
    jab: { y: -76, height: 34, step: 4 },
    sweep: { y: -24, height: 34, step: 6 },
    special: { y: -108, height: 52, step: 0 },
};
// How many frames sooner the defender can act after blocking each attack. A
// block has to earn its counter: only the slow, strong attacks lose to a punch.
const blockAdvantage = { jab: 3, punch: 6, kick: 10, sweep: 13, special: 17 };

export interface Input {
    direction?: number;
    /** Whether the key is held. It only jumps again after letting go of it. */
    jump?: boolean;
    crouch?: boolean;
    /** Only in the step when it's pressed. */
    attack?: Button;
}

export interface Hit {
    target: Fighter;
    damage: number;
    blocked: boolean;
    kick: boolean;
    move: Move;
    direction: number;
    /** Frames before the target can act again. */
    stun: number;
    x: number;
    y: number;
}

// The fighter's origin is at the feet. Turning the container mirrors both
// the sprite and its collision boxes. Clothing and hair don't count as hits.
export class Fighter extends Container {
    readonly art = new Container();
    readonly body: Rectangle;
    readonly strike = new Rectangle({
        width: 0,
        height: 44,
        color: "#ff465a",
        fill: false,
    });
    readonly stats;
    health = 100;
    guarding = false;
    crouching = false;
    crouchFrames = 0;
    stride = 0;
    landing = 0;
    move: Move | null = null;
    frame = 0;
    stun = 0;
    blockstun = 0;
    private result: "hit" | "block" | null = null;
    private vy = 0;
    private jumpSpeed = 0;
    private push = 0;
    private jumpHeld = false;
    // What's pressed too early still counts if it's possible soon after.
    private readonly attacks = new InputBuffer<Move>(8 / FPS);
    private readonly jumps = new InputBuffer<"jump">(8 / FPS);

    constructor(
        readonly name: Name,
        side: number,
    ) {
        super({ x: WIDTH / 2 - side * 195, y: FLOOR });
        this.scaleX = side;
        this.stats = fighters[name];
        const { width, height } = this.stats;
        this.body = new Rectangle({
            width,
            height,
            y: -height / 2 - 9,
            color: "#5bffab",
            fill: false,
        });
        this.body.debugColor = this.body.color;
        this.body.visible = this.strike.visible = false;
        this.addChild(this.art, this.body, this.strike);
    }

    get active() {
        if (!this.move) return false;
        const elapsed = this.frame - this.stats[this.move].windup;
        return elapsed >= 0 && elapsed < ACTIVE;
    }

    get airborne() {
        return this.y < FLOOR || this.vy < 0;
    }

    /** Whether the current attack connected, which allows a follow-up. */
    get landed() {
        return !!this.move && this.result === "hit";
    }

    get recoveryFrame() {
        return this.move
            ? this.frame - this.stats[this.move].windup - ACTIVE
            : 0;
    }

    /** Remember what's pressed until it's possible, even during hitstop. */
    buffer(input: Input) {
        const { jump = false } = input;
        // A jump waits for as long as the key is held.
        if (jump && (!this.jumpHeld || this.jumps.wasPressedWithin("jump")))
            this.jumps.press("jump");
        this.jumpHeld = jump;
        if (!input.attack) return;
        // Remember the stance at the button press.
        const jumping = jump && this.jumps.wasPressedWithin("jump");
        const grounded = this.y === FLOOR && !jumping;
        if (!grounded && input.attack === "special") return;
        let move: Move = input.attack;
        if (grounded && input.crouch) {
            if (move === "punch") move = "jab";
            if (move === "kick") move = "sweep";
        }
        this.attacks.clear();
        this.attacks.press(move);
    }

    private startAttack(move: Move) {
        this.move = move;
        this.frame = 0;
        this.result = null;
        this.crouching = move === "jab" || move === "sweep";
        this.updateStrike(move);
    }

    private updateStrike(move: Move) {
        const shape = strikes[move];
        this.strike.width = this.stats[move].reach - 32;
        this.strike.height = shape.height;
        this.strike.x = 32 + this.strike.halfWidth;
        this.strike.y = shape.y;
    }

    private horizontalSpeed(direction: number) {
        return (
            direction *
            this.stats.speed *
            (direction === -this.scaleX ? 0.7 : 1)
        );
    }

    advance(input: Input, opponentX: number, threatened: boolean) {
        const direction = input.direction ?? 0;
        let chained = false;
        this.guarding = false;
        this.stride = 0;
        if (this.landing) this.landing--;
        if (this.move) {
            const attack = this.stats[this.move];
            this.frame++;
            // Chain a clean punch into a kick, or a crouching jab into a sweep.
            chained =
                this.landed &&
                ((this.move === "punch" &&
                    this.attacks.wasPressedWithin("kick")) ||
                    (this.move === "jab" &&
                        this.attacks.wasPressedWithin("sweep")));
            if (
                chained ||
                this.frame >= attack.windup + ACTIVE + attack.recovery
            ) {
                this.move = null;
            }
        }

        if (this.stun > 0) {
            this.stun--;
        } else if (this.blockstun > 0) {
            // Stay on guard without holding back, but still choose its height.
            this.blockstun--;
            this.guarding = true;
            this.crouching = !!input.crouch && this.y === FLOOR;
        } else if (!this.move) {
            this.scaleX = opponentX >= this.x ? 1 : -1;
            const attack = moves.find((move) =>
                this.attacks.consumePress(move),
            );
            // A combo stays on the ground. The jump can come after it.
            const canJump =
                !chained &&
                (!attack || attack === "punch" || attack === "kick");
            if (
                canJump &&
                this.y === FLOOR &&
                this.jumps.consumePress("jump")
            ) {
                this.vy = -this.stats.jump;
                // Keep world velocity even when crossing over changes which way we face.
                this.jumpSpeed = this.horizontalSpeed(direction);
            }
            if (attack) {
                this.startAttack(attack);
            } else {
                this.crouching = !!input.crouch && this.y === FLOOR && !this.vy;
                this.guarding = direction === -this.scaleX && threatened;
            }
        }
        this.attacks.advance(1 / FPS);
        this.jumps.advance(1 / FPS);

        if (this.airborne) {
            // Attacks and blocks are available in the air, without their ground footwork.
            this.x += this.jumpSpeed;
        } else if (
            !this.move &&
            !this.stun &&
            !this.guarding &&
            !this.crouching
        ) {
            this.stride = direction * this.scaleX;
            this.x += this.horizontalSpeed(direction);
        } else if (this.move === "special") {
            // Cover the distance in the last few frames, leaving time to react.
            const { windup, travel } = this.stats.special;
            const remaining = windup - this.frame;
            if (remaining >= 0 && remaining < 8) {
                this.x +=
                    this.scaleX *
                    Math.min(
                        travel / 8,
                        Math.max(0, Math.abs(opponentX - this.x) - SPACING),
                    );
            }
        } else if (this.move && this.frame === this.stats[this.move].windup) {
            this.x += this.scaleX * strikes[this.move].step;
        }
        this.x += this.push;
        this.push *= 0.8;
        this.y = Math.min(FLOOR, this.y + this.vy);
        if (this.y === FLOOR && this.vy > 0) {
            this.landing = 5;
            this.jumpSpeed = 0;
        }
        this.vy = this.y === FLOOR ? 0 : this.vy + 0.8;
        this.crouchFrames = this.crouching ? this.crouchFrames + 1 : 0;
        this.updateBody();
        this.x = Math.max(EDGE, Math.min(WIDTH - EDGE, this.x));
    }

    private updateBody() {
        // A crouch keeps the feet planted. Lian's flying kick clears a sweep.
        const flying =
            this.name === "Lian" && this.move === "special" && this.active;
        const tucked = this.y < FLOOR && !this.move;
        const height = this.crouching
            ? 113
            : flying
              ? 126
              : this.stats.height - (tucked ? 48 : 0);
        if (height !== this.body.height) this.body.height = height;
        this.body.y = this.crouching
            ? -height / 2 - 9
            : flying
              ? -128
              : -this.stats.height / 2 - 9;
    }

    /** Plain data, so a fight can be rewound, repeated or simulated ahead. */
    getState() {
        return {
            x: this.x,
            y: this.y,
            scaleX: this.scaleX,
            health: this.health,
            guarding: this.guarding,
            crouching: this.crouching,
            crouchFrames: this.crouchFrames,
            stride: this.stride,
            landing: this.landing,
            move: this.move,
            frame: this.frame,
            stun: this.stun,
            blockstun: this.blockstun,
            result: this.result,
            vy: this.vy,
            jumpSpeed: this.jumpSpeed,
            push: this.push,
            jumpHeld: this.jumpHeld,
            attacks: this.attacks.getState(),
            jumps: this.jumps.getState(),
        };
    }

    setState({ attacks, jumps, ...state }: ReturnType<Fighter["getState"]>) {
        Object.assign(this, state);
        this.attacks.setState(attacks);
        this.jumps.setState(jumps);
        // The boxes follow from the pose.
        if (this.move) this.updateStrike(this.move);
        this.updateBody();
    }

    threatens(target: Fighter) {
        if (!this.move) return false;
        const move = this.stats[this.move];
        const travel =
            this.move === "special"
                ? this.stats.special.travel *
                  Math.min(1, Math.max(0, move.windup - this.frame) / 8)
                : 0;
        return (
            this.frame < move.windup + ACTIVE - 1 &&
            Math.abs(this.x - target.x) <
                move.reach + travel + target.body.halfWidth + 28
        );
    }

    contact(target: Fighter): Hit | undefined {
        if (
            !this.move ||
            !this.active ||
            this.result ||
            !this.strike.overlaps(target.body)
        )
            return;
        const kick =
            this.move === "kick" ||
            this.move === "sweep" ||
            (this.move === "special" && this.name === "Lian");
        const blocked =
            target.guarding &&
            (this.move !== "sweep" || target.crouching) &&
            (this.move !== "special" || !target.crouching);
        const damage = blocked
            ? this.move === "kick" || this.move === "special"
                ? 2
                : 0
            : this.stats[this.move].damage;
        this.result = blocked ? "block" : "hit";
        // Contact is on the first active frame, with the rest still to recover.
        const { recovery } = this.stats[this.move];
        const stun = blocked
            ? recovery + ACTIVE - 1 - blockAdvantage[this.move]
            : this.move === "special"
              ? 25
              : kick
                ? 22
                : // Just long enough for the kick it chains into.
                  this.move === "punch"
                  ? this.stats.kick.windup + 2
                  : 16;
        return {
            target,
            move: this.move,
            damage,
            blocked,
            kick,
            direction: this.scaleX,
            stun,
            x: target.x - this.scaleX * target.body.halfWidth,
            y: Math.max(
                this.y + this.strike.y,
                target.y + target.body.y - target.body.halfHeight,
            ),
        };
    }

    receive(hit: Hit) {
        this.health = Math.max(0, this.health - hit.damage);
        this.push =
            hit.direction *
            (hit.blocked ? 5 : hit.move === "special" ? 23 : hit.kick ? 19 : 6);
        this.blockstun = hit.blocked ? hit.stun : 0;
        if (!hit.blocked) {
            this.move = null;
            this.guarding = this.crouching = false;
            this.crouchFrames = 0;
            this.updateBody();
            this.stun = hit.stun;
        }
    }
}

const levels = {
    Easy: {
        reaction: 10,
        block: 0.2,
        delay: 25,
        attack: 0.48,
        combo: 0,
        learning: 0,
    },
    Normal: {
        reaction: 6,
        block: 0.58,
        delay: 10,
        attack: 0.7,
        combo: 0.3,
        learning: 1,
    },
    Hard: {
        reaction: 4,
        block: 0.85,
        delay: 4,
        attack: 0.9,
        combo: 0.75,
        learning: 1,
    },
};
/** Master plans ahead instead (see `Planner`). */
export type Difficulty = "Idle" | keyof typeof levels | "Master";

// Commit to decisions for several frames. The CPU sees positions and poses,
// never the player's input. After a swing it often leaves an opening. Repeating
// one attack teaches it the timing, so it reacts sooner and blocks more often.
export class Opponent {
    private delay = 0;
    private intent: Input = {};
    private lastMove: Move | null = null;
    private repeats = 0;
    private followed = false;
    private reacted = false;
    private readonly planner: Planner;

    constructor(
        public level: Difficulty,
        private readonly random: () => number,
    ) {
        this.planner = new Planner((name) => new Round(name), random);
    }

    getState() {
        return {
            level: this.level,
            delay: this.delay,
            intent: this.intent,
            lastMove: this.lastMove,
            repeats: this.repeats,
            followed: this.followed,
            reacted: this.reacted,
            planner: this.planner.getState(),
        };
    }

    setState({ planner, ...state }: ReturnType<Opponent["getState"]>) {
        Object.assign(this, state);
        this.planner.setState(planner);
    }

    decide(cpu: Fighter, player: Fighter): Input {
        if (this.level === "Idle") return {};
        if (this.level === "Master") return this.planner.decide(cpu, player);
        const level = levels[this.level];
        if (player.move && !player.frame) {
            this.repeats = player.move === this.lastMove ? this.repeats + 1 : 0;
            this.lastMove = player.move;
            this.reacted = false;
        }
        if (cpu.landed && cpu.move === "punch" && !this.followed) {
            this.followed = true;
            if (this.random() < level.combo) return { attack: "kick" };
        }
        if (!cpu.move) this.followed = false;
        if (cpu.stun || cpu.move) return {};
        const toward = Math.sign(player.x - cpu.x);
        const distance = Math.abs(player.x - cpu.x);
        // Two repeats in a row are enough to see a third one coming.
        const familiar = Math.min(4, Math.max(0, this.repeats - 1));
        const reaction = Math.max(
            2,
            level.reaction - 2 * familiar * level.learning,
        );
        const block = level.block + 0.1 * familiar * level.learning;
        // One chance to react to each windup, as soon as the CPU is free. Wait for
        // the active frames to end before countering, even if the attack fell short.
        if (
            player.move &&
            player.frame >= reaction &&
            !this.reacted &&
            player.threatens(cpu)
        ) {
            this.reacted = true;
            if (this.random() < block) {
                this.delay =
                    player.stats[player.move].windup +
                    ACTIVE -
                    player.frame -
                    1;
                this.intent = {
                    direction: -toward,
                    crouch: player.move === "sweep",
                };
                return this.intent;
            }
        }
        // Keep the guard's height through the block, then answer immediately.
        if (cpu.blockstun) {
            this.delay = 0;
            return this.intent;
        }
        // On Hard, avoid starting a slow swing into a visible windup.
        if (
            this.level === "Hard" &&
            player.frame < reaction &&
            player.threatens(cpu)
        )
            return {};
        if (this.delay-- > 0) return this.intent;
        const counter = this.intent.direction === -toward && player.move;
        this.delay = level.delay + Math.floor(this.random() * 10);
        this.intent = {};
        const roll = this.random();
        if (distance > cpu.stats.kick.reach + 27) {
            if (
                distance <
                    cpu.stats.special.reach + cpu.stats.special.travel + 20 &&
                roll > 0.72
            )
                return { attack: "special" };
            this.intent = { direction: toward };
        } else if (!counter && roll < 1 - level.attack) {
            if (roll < 0.12) this.intent = { direction: -toward };
        } else {
            const close = distance < cpu.stats.punch.reach + 32;
            if (counter && close) {
                // Pick the strongest attack that lands before the opponent recovers.
                const { windup, recovery } = player.stats[counter];
                const left = windup + ACTIVE + recovery - player.frame;
                if (cpu.stats.kick.windup < left && roll < level.attack)
                    return { attack: "kick" };
                return {
                    attack: "punch",
                    crouch: cpu.stats.punch.windup >= left,
                };
            }
            if (player.crouching && roll > 0.55) return { attack: "special" };
            if (roll > 0.84) return { crouch: true, attack: "kick" };
            if (close && (player.crouching || (roll > 0.5 && roll < 0.6)))
                return { crouch: true, attack: "punch" };
            return { attack: close && roll < 0.72 ? "punch" : "kick" };
        }
        return this.intent;
    }
}

/** What both players do in a step. Without a rival, the CPU controls the second fighter. */
export interface Inputs extends Input {
    rival?: Input;
}

export type RoundState = ReturnType<Round["getState"]>;

export class Round {
    readonly player: Fighter;
    readonly cpu: Fighter; // Or the second player's.
    private opponent: Opponent;
    timed = true;
    time = ROUND_TIME;
    private readonly clock = new Clock();

    get freeze() {
        return Math.round(this.clock.frozenFor * FPS);
    }

    private readonly next: () => number;

    /** Rewinding needs a seeded generator, to repeat the CPU's decisions. */
    constructor(
        name: Name,
        private readonly random: SeededRandom | (() => number) = Math.random,
    ) {
        this.next = typeof random === "function" ? random : random.next;
        this.opponent = new Opponent("Normal", this.next);
        this.player = new Fighter(name, 1);
        this.cpu = new Fighter(name === "Kael" ? "Lian" : "Kael", -1);
    }

    get difficulty() {
        return this.opponent.level;
    }

    set difficulty(level: Difficulty) {
        // Drop any previous movement or pending counter on a menu change.
        this.opponent = new Opponent(level, this.next);
    }

    getState() {
        return {
            player: this.player.getState(),
            cpu: this.cpu.getState(),
            opponent: this.opponent.getState(),
            clock: this.clock.getState(),
            timed: this.timed,
            time: this.time,
            random:
                typeof this.random === "function"
                    ? null
                    : this.random.getState(),
        };
    }

    setState(state: RoundState) {
        this.player.setState(state.player);
        this.cpu.setState(state.cpu);
        this.opponent.setState(state.opponent);
        this.clock.setState(state.clock);
        this.timed = state.timed;
        this.time = state.time;
        if (typeof this.random !== "function" && state.random !== null)
            this.random.setState(state.random);
    }

    get finished() {
        return !this.time || !this.player.health || !this.cpu.health;
    }

    get winner() {
        if (!this.finished || this.player.health === this.cpu.health)
            return null;
        return this.player.health > this.cpu.health ? this.player : this.cpu;
    }

    /** The CPU can practise with a `cpuInput`. */
    step(input: Inputs, cpuInput?: Input): Hit[] {
        if (this.finished) return [];
        const { player, cpu } = this;
        const { rival } = input;
        // The CPU doesn't decide anything while a hit freezes the fight, but both players can prepare their next move.
        player.buffer(input);
        if (rival) cpu.buffer(rival);
        if (!this.clock.advance(1 / FPS)) return [];
        const reply = rival ?? cpuInput ?? this.opponent.decide(cpu, player);
        if (!rival) cpu.buffer(reply);
        if (this.timed) this.time--;
        const startX = player.x;
        const cpuThreatened = player.threatens(cpu);
        player.advance(input, cpu.x, cpu.threatens(player));
        cpu.advance(reply, startX, cpuThreatened);

        // Keep grounded fighters apart even in the corners. Jumping over is allowed.
        const [left, right] = player.x < cpu.x ? [player, cpu] : [cpu, player];
        if (Math.abs(left.y - right.y) < 96 && right.x - left.x < SPACING) {
            const middle = Math.max(
                EDGE + SPACING / 2,
                Math.min(WIDTH - EDGE - SPACING / 2, (left.x + right.x) / 2),
            );
            left.x = middle - SPACING / 2;
            right.x = middle + SPACING / 2;
        }

        // Sample both strikes before resolving either so simultaneous hits trade.
        const hits = [player.contact(cpu), cpu.contact(player)].filter(
            (hit): hit is Hit => !!hit,
        );
        for (const hit of hits) {
            hit.target.receive(hit);
            this.clock.freeze((hit.blocked ? 3 : hit.kick ? 7 : 4) / FPS);
        }
        return hits;
    }
}
