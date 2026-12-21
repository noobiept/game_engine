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

const fighters = {
    Kael: {
        speed: 5.8,
        jump: 16,
        width: 76,
        height: 180,
        punch: { windup: 7, recovery: 14, reach: 118, damage: 7 },
        kick: { windup: 14, recovery: 21, reach: 147, damage: 13 },
    },
    Lian: {
        speed: 4.8,
        jump: 15.5,
        width: 72,
        height: 180,
        punch: { windup: 10, recovery: 17, reach: 116, damage: 10 },
        kick: { windup: 18, recovery: 26, reach: 151, damage: 18 },
    },
};

export type Name = keyof typeof fighters;
export type Move = "punch" | "kick";
export interface Input {
    direction?: number;
    jump?: boolean;
    attack?: Move;
}

export interface Hit {
    target: Fighter;
    damage: number;
    blocked: boolean;
    kick: boolean;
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
    stride = 0;
    landing = 0;
    move: Move | null = null;
    frame = 0;
    stun = 0;
    private result: "hit" | "block" | null = null;
    private vy = 0;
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

    bufferAttack(move: Move) {
        this.attacks.clear();
        this.attacks.press(move);
    }

    advance(input: Input, opponentX: number, threatened: boolean) {
        this.guarding = false;
        this.stride = 0;
        if (this.landing) this.landing--;
        if (this.move) {
            const attack = this.stats[this.move];
            this.frame++;
            // A clean punch can chain straight into a kick.
            if (
                this.frame >= attack.windup + ACTIVE + attack.recovery ||
                (this.move === "punch" &&
                    this.result === "hit" &&
                    this.attacks.wasPressedWithin("kick"))
            ) {
                this.move = null;
            }
        }

        if (this.stun > 0) {
            this.stun--;
        } else if (!this.move) {
            this.scaleX = opponentX >= this.x ? 1 : -1;
            if (input.jump && this.y === FLOOR) this.vy = -this.stats.jump;
            const attack = this.attacks.consumePress("kick")
                ? "kick"
                : this.attacks.consumePress("punch")
                  ? "punch"
                  : null;
            if (attack) {
                this.move = attack;
                this.frame = 0;
                this.result = null;
                const reach = this.stats[this.move].reach;
                this.strike.width = reach - 32;
                this.strike.x = 32 + this.strike.halfWidth;
                this.strike.y = this.move === "kick" ? -141 : -150;
            } else {
                // Back walks away until a strike is coming. A jump or attack
                // commits the fighter and gives up the block.
                this.guarding =
                    input.direction === -this.scaleX &&
                    this.y === FLOOR &&
                    !this.vy &&
                    threatened;
            }
        }
        this.attacks.advance(1 / FPS);

        if (!this.stun && !this.guarding && (!this.move || this.y < FLOOR)) {
            this.stride = (input.direction ?? 0) * this.scaleX;
            this.x +=
                this.stride *
                this.scaleX *
                this.stats.speed *
                (this.stride < 0 ? 0.7 : 1);
        }
        if (this.move && this.frame === this.stats[this.move].windup) {
            this.x += this.scaleX * (this.move === "kick" ? 14 : 8);
        }
        this.x += this.push;
        this.push *= 0.8;
        this.y = Math.min(FLOOR, this.y + this.vy);
        if (this.y === FLOOR && this.vy > 0) this.landing = 5;
        this.vy = this.y === FLOOR ? 0 : this.vy + 0.8;
        // Knees tuck in the air. A well-timed jump clears a high strike.
        const tucked = this.y < FLOOR && !this.move;
        const height = this.stats.height - (tucked ? 48 : 0);
        if (height !== this.body.height) this.body.height = height;
        this.x = Math.max(EDGE, Math.min(WIDTH - EDGE, this.x));
    }

    threatens(target: Fighter) {
        if (!this.move) return false;
        const move = this.stats[this.move];
        return (
            this.frame < move.windup + ACTIVE - 1 &&
            Math.abs(this.x - target.x) <
                move.reach + target.body.halfWidth + 28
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
        const kick = this.move === "kick";
        const blocked = target.guarding;
        const damage = blocked ? (kick ? 2 : 0) : this.stats[this.move].damage;
        this.result = blocked ? "block" : "hit";
        return {
            target,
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
        this.push = hit.direction * (hit.blocked ? 5 : hit.kick ? 19 : 6);
        if (!hit.blocked) {
            this.move = null;
            this.stun = hit.kick ? 22 : 16;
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
            this.intent = { direction: -toward };
            return this.intent;
        }
        if (this.delay-- > 0) return this.intent;
        const counter = this.intent.direction === -toward && player.move;
        this.delay = level.delay + Math.floor(this.random() * 10);
        this.intent = {};
        const roll = this.random();
        if (distance > cpu.stats.kick.reach + 27) {
            this.intent = { direction: toward };
        } else if (!counter && roll < 1 - level.attack) {
            if (roll < 0.12) this.intent = { direction: -toward };
        } else {
            const close = distance < cpu.stats.punch.reach + 32;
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
        if (input.attack) this.player.bufferAttack(input.attack);
        if (!this.clock.advance(1 / FPS)) return [];
        const { player, cpu } = this;
        const reply = cpuInput ?? this.opponent.decide(cpu, player);
        if (reply.attack) cpu.bufferAttack(reply.attack);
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
