import { Game } from "../shared";
import { sparks } from "./effects";
import { nextTile, SPAWN } from "./map";
import { addMana, MONSTER, TILE, tileCenter, world } from "./world";

/**
 * What a monster is like.
 */
export interface MonsterKind {
    health: number;
    speed: number; // pixels per second
    worth: number; // the mana it gives when it's killed
    radius: number;
    color: string; // its body's color (it's only seen where a gem lights it)
}

/**
 * A monster that walks the path, from the left edge to the right one, where it takes a life. It can be slowed (by the
 * blue gems) and poisoned (by the green ones).
 */
export class Monster extends Game.Circle {
    health: number;
    readonly maxHealth: number;
    readonly speed: number;
    readonly worth: number;
    progress = 0; // the tiles it walked (the gems aim at the one that's furthest along)

    movement: Game.Movement;

    protected _column = SPAWN.column;
    protected _line = SPAWN.line;
    protected _facing = 0; // the way it walks (an angle), for its eyes
    protected _slow = 0; // the part of its speed it loses (0 to 1)
    protected _slow_time = 0; // seconds left
    protected _poison = 0; // damage per second
    protected _poison_time = 0; // seconds left

    constructor(kind: MonsterKind) {
        const spawn = tileCenter(SPAWN.column, SPAWN.line);

        // it comes in from outside the field
        super({
            x: spawn.x - TILE,
            y: spawn.y,
            radius: kind.radius,
            color: kind.color,
            category: MONSTER,
        });

        this.health = kind.health;
        this.maxHealth = kind.health;
        this.speed = kind.speed;
        this.worth = kind.worth;
        this.logicEnabled = true;
        this.movement = new Game.Movement({
            element: this,
            movementSpeed: kind.speed,
        });
        this.movement.moveTo(spawn.x, spawn.y, () => this._walk());
    }

    /**
     * Take damage, and die when there's no health left (giving its mana, and bursting into sparks).
     *
     * @return If it was killed.
     */
    damage(amount: number) {
        if (this.isDestroyed()) {
            return false;
        }

        this.health -= amount;

        if (this.health > 0) {
            return false;
        }

        addMana(this.worth);
        sparks(this.x, this.y, "#ffb36b", world.sparks * 2);
        this.destroy();

        return true;
    }

    /**
     * Lose a part of its speed for a while (the strongest slow is the one that counts).
     */
    slow(amount: number, duration: number) {
        this._slow = Math.max(this._slow, amount);
        this._slow_time = Math.max(this._slow_time, duration);
    }

    /**
     * Take damage over time, for a while (the strongest poison is the one that counts).
     */
    poison(damagePerSecond: number, duration: number) {
        this._poison = Math.max(this._poison, damagePerSecond);
        this._poison_time = Math.max(this._poison_time, duration);
    }

    override logic(deltaTime: number) {
        // Only the part of the step before expiry is slowed.
        const slowed = Math.min(deltaTime, this._slow_time);
        this.movement.movementSpeed = this.speed;
        this.movement.logic(deltaTime - slowed * this._slow);
        this._slow_time -= slowed;
        if (this._slow_time <= 0) {
            this._slow = 0;
        }

        if (this._poison_time > 0) {
            const time = Math.min(deltaTime, this._poison_time);
            this.damage(this._poison * time);
            this._poison_time -= time;
            if (this._poison_time <= 0) {
                this._poison = 0;
            }
        }
    }

    override drawElement(renderer: Game.Renderer) {
        const radius = this.radius;
        const eyeX = Math.cos(this._facing) * radius * 0.35;
        const eyeY = Math.sin(this._facing) * radius * 0.35;
        let color = this.color;

        if (this._slow > 0) {
            color = "#5f7fd6";
        } else if (this._poison > 0) {
            color = "#6fae4f";
        }

        renderer.save();
        this._applyTransform(renderer);
        renderer.fillCircle(0, 0, radius, color);

        // its eyes, looking the way it walks
        for (const side of [-1, 1]) {
            renderer.fillCircle(
                eyeX - side * eyeY * 0.9,
                eyeY + side * eyeX * 0.9 - radius * 0.15,
                radius * 0.22,
                "#ffe9a8",
            );
        }

        // its health
        const width = radius * 2;

        renderer.fillRect(-radius, -radius - 6, width, 3, "#3a0d12");
        renderer.fillRect(
            -radius,
            -radius - 6,
            width * Math.max(0, this.health / this.maxHealth),
            3,
            "#ff4d4d",
        );
        renderer.restore();
    }

    override destroy() {
        super.destroy();
        this.movement.destroy();
    }

    /**
     * Walk to the next tile of the path, or take a life at the exit.
     */
    protected _walk() {
        const next = nextTile(this._column, this._line);

        if (next.column === this._column && next.line === this._line) {
            this.destroy();
            world.lives--;
            world.changed();
            return;
        }

        const { x, y } = tileCenter(next.column, next.line);

        this._facing = Math.atan2(
            next.line - this._line,
            next.column - this._column,
        );
        this.movement.moveTo(x, y, () => {
            this._column = next.column;
            this._line = next.line;
            this.progress++;
            this._walk();
        });
    }
}
