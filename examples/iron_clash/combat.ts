import { Clock, Container, InputBuffer, Rectangle } from "../../source/index";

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
        punch: { windup: 7, recovery: 14, reach: 118, damage: 7 },
        kick: { windup: 14, recovery: 21, reach: 147, damage: 13 },
        jab: { windup: 5, recovery: 10, reach: 105, damage: 5 },
        sweep: { windup: 11, recovery: 22, reach: 150, damage: 10 },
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
        punch: { windup: 10, recovery: 17, reach: 116, damage: 10 },
        kick: { windup: 18, recovery: 26, reach: 151, damage: 18 },
        jab: { windup: 7, recovery: 12, reach: 110, damage: 7 },
        sweep: { windup: 13, recovery: 25, reach: 158, damage: 13 },
        special: {
            windup: 23,
            recovery: 34,
            reach: 151,
            damage: 21,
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

export interface Input {
    direction?: number;
    jump?: boolean;
    crouch?: boolean;
    attack?: Button;
}

export interface Hit {
    target: Fighter;
    damage: number;
    blocked: boolean;
    kick: boolean;
    move: Move;
    direction: number;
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
    private result: "hit" | "block" | null = null;
    private vy = 0;
    private jumpSpeed = 0;
    private push = 0;
    private readonly attacks = new InputBuffer<Move>(8 / FPS);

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

    get recoveryFrame() {
        return this.move
            ? this.frame - this.stats[this.move].windup - ACTIVE
            : 0;
    }

    bufferAttack(input: Input) {
        if (!input.attack) return;
        // Remember the stance at the button press, even during hitstop.
        const grounded = this.y === FLOOR && !input.jump;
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
        this.guarding = false;
        this.stride = 0;
        if (this.landing) this.landing--;
        if (this.move) {
            const attack = this.stats[this.move];
            this.frame++;
            // Chain a clean punch into a kick, or a crouching jab into a sweep.
            if (
                this.frame >= attack.windup + ACTIVE + attack.recovery ||
                (this.result === "hit" &&
                    ((this.move === "punch" &&
                        this.attacks.wasPressedWithin("kick")) ||
                        (this.move === "jab" &&
                            this.attacks.wasPressedWithin("sweep"))))
            ) {
                this.move = null;
            }
        }

        if (this.stun > 0) {
            this.stun--;
        } else if (!this.move) {
            this.scaleX = opponentX >= this.x ? 1 : -1;
            const attack = moves.find((move) =>
                this.attacks.consumePress(move),
            );
            const canJump = !attack || attack === "punch" || attack === "kick";
            if (input.jump && canJump && this.y === FLOOR) {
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

        if (this.y < FLOOR || this.vy < 0) {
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
        return {
            target,
            move: this.move,
            damage,
            blocked,
            kick,
            direction: this.scaleX,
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
        if (!hit.blocked) {
            this.move = null;
            this.guarding = this.crouching = false;
            this.crouchFrames = 0;
            this.updateBody();
            this.stun = hit.move === "special" ? 25 : hit.kick ? 22 : 16;
        }
    }
}

const levels = {
    Easy: { reaction: 10, block: 0.2, delay: 25, attack: 0.48 },
    Normal: { reaction: 6, block: 0.58, delay: 10, attack: 0.7 },
    Hard: { reaction: 4, block: 0.85, delay: 4, attack: 0.9 },
};
export type Difficulty = "Idle" | keyof typeof levels;

// Commit to decisions for several frames. The CPU sees positions and poses,
// never the player's input. After a swing it often leaves an opening.
class Opponent {
    private delay = 0;
    private intent: Input = {};

    constructor(
        readonly level: Difficulty,
        private readonly random: () => number,
    ) {}

    decide(cpu: Fighter, player: Fighter): Input {
        if (this.level === "Idle" || cpu.stun || cpu.move) return {};
        const level = levels[this.level];
        const toward = Math.sign(player.x - cpu.x);
        const distance = Math.abs(player.x - cpu.x);
        // On Hard, avoid starting a slow swing into a visible windup.
        if (
            this.level === "Hard" &&
            player.frame < level.reaction &&
            player.threatens(cpu)
        )
            return {};
        // One chance to react to each windup. Wait for the active frames
        // to end before countering, even if the attack fell short.
        if (
            player.move &&
            player.frame === level.reaction &&
            player.threatens(cpu) &&
            this.random() < level.block
        ) {
            this.delay =
                player.stats[player.move].windup + ACTIVE - player.frame - 1;
            this.intent = {
                direction: -toward,
                crouch: player.move === "sweep",
            };
            return this.intent;
        }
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
            if (player.crouching && roll > 0.55) return { attack: "special" };
            if (roll > 0.84) return { crouch: true, attack: "kick" };
            if (close && (player.crouching || (roll > 0.5 && roll < 0.6)))
                return { crouch: true, attack: "punch" };
            return {
                attack: close && (counter || roll < 0.72) ? "punch" : "kick",
            };
        }
        return this.intent;
    }
}

export class Round {
    readonly player: Fighter;
    readonly cpu: Fighter;
    private opponent: Opponent;
    timed = true;
    time = ROUND_TIME;
    private readonly clock = new Clock();

    get freeze() {
        return Math.round(this.clock.frozenFor * FPS);
    }

    constructor(
        name: Name,
        private readonly random: () => number = Math.random,
    ) {
        this.opponent = new Opponent("Normal", random);
        this.player = new Fighter(name, 1);
        this.cpu = new Fighter(name === "Kael" ? "Lian" : "Kael", -1);
    }

    set difficulty(level: Difficulty) {
        // Drop any previous movement or pending counter on a menu change.
        this.opponent = new Opponent(level, this.random);
    }

    get finished() {
        return !this.time || !this.player.health || !this.cpu.health;
    }

    get winner() {
        if (!this.finished || this.player.health === this.cpu.health)
            return null;
        return this.player.health > this.cpu.health ? this.player : this.cpu;
    }

    step(input: Input, cpuInput?: Input): Hit[] {
        if (this.finished) return [];
        this.player.bufferAttack(input);
        if (!this.clock.advance(1 / FPS)) return [];
        const { player, cpu } = this;
        const reply = cpuInput ?? this.opponent.decide(cpu, player);
        cpu.bufferAttack(reply);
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
