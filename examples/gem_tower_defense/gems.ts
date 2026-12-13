import { Game } from "../shared";
import { chain, flash, sparks } from "./effects";
import { Monster } from "./monster";
import { BOLT, MONSTER, tileCenter, world } from "./world";

export type GemColor = "red" | "blue" | "green" | "yellow";

/**
 * The gems' colors, and what each one does when its bolt hits.
 */
export const GEMS: Record<
    GemColor,
    { name: string; color: string; effect: string }
> = {
    red: {
        name: "Red",
        color: "#ff5a5f",
        effect: "hits the monsters around its target",
    },
    blue: { name: "Blue", color: "#5aa9ff", effect: "slows them down" },
    green: { name: "Green", color: "#5aff8c", effect: "poisons them" },
    yellow: {
        name: "Yellow",
        color: "#ffd75a",
        effect: "jumps from monster to monster",
    },
};

export const GEM_COLORS = Object.keys(GEMS) as GemColor[];

/**
 * How a gem of a grade shoots: each grade hits about twice as hard, a bit faster, and reaches further (and its light,
 * which covers its reach, is brighter).
 */
export function gemStats(grade: number) {
    return {
        damage: 6 * Math.pow(2.1, grade - 1),
        range: 64 + 16 * grade,
        fireInterval: Math.max(0.35, 0.9 - 0.08 * (grade - 1)),
    };
}

/**
 * A tower with a gem, which shoots glowing bolts at the monster in its reach that's furthest along the path. Two gems
 * of the same color and grade combine into one of the next grade.
 */
export class Tower extends Game.Container {
    readonly gem: GemColor;
    readonly column: number;
    readonly line: number;
    grade = 1;
    range = 0;
    weapon: Game.Weapon;

    protected _stone: Game.Rectangle;
    protected _jewel: Game.Rectangle;
    protected _label: Game.Text;
    protected _ring: Game.Rectangle; // shows that it's selected
    protected _light: Game.Light;
    protected _bolt: number; // its bullet type

    constructor(column: number, line: number, gem: GemColor) {
        super(tileCenter(column, line));

        const color = GEMS[gem].color;

        this.gem = gem;
        this.column = column;
        this.line = line;
        this._has_logic = true;

        this._stone = new Game.Rectangle({
            width: 26,
            height: 26,
            color: "#5b606e",
        });
        this._jewel = new Game.Rectangle({ width: 10, height: 10, color });
        this._jewel.rotation = Math.PI / 4;
        this._label = new Game.Text({
            x: 8,
            y: 8,
            text: "1",
            fontSize: 10,
            color: "#ffffff",
            textAlign: "center",
            textBaseline: "middle",
        });
        this._ring = new Game.Rectangle({
            width: 30,
            height: 30,
            color: "#ffffff",
            fill: false,
        });
        this._ring.visible = false;
        this._light = new Game.Light({ radius: 0, color, falloff: 1.6 });
        this.addChild(
            this._stone,
            new Game.Rectangle({ width: 20, height: 20, color: "#7a8090" }),
            this._jewel,
            this._label,
            this._ring,
            this._light,
        );

        this.weapon = new Game.Weapon({
            element: this,
            bulletContainer: world.bolts,
            category: BOLT,
            collidesWith: MONSTER,
        });
        this._bolt = this.weapon.addBulletType(
            new Game.Bullet({
                movementSpeed: 280,
                children: [
                    new Game.Circle({ radius: 3, color: "#fffbe8" }),
                    new Game.Light({
                        radius: 24,
                        color,
                        intensity: 1.6,
                        falloff: 1.5,
                    }),
                ],
            }),
        );

        // a bolt hit a monster
        this.addEventListener("collision", (data) => {
            data.bullet?.destroy();

            if (data.collidedWith instanceof Monster) {
                this._hit(data.collidedWith);
            }
        });

        this._setGrade(1);
    }

    /**
     * Combine another gem into this one: it goes up a grade.
     */
    upgrade() {
        this._setGrade(this.grade + 1);
        flash(this.x, this.y, GEMS[this.gem].color, this.range * 1.5, 0.6, 2.5);
        sparks(this.x, this.y, GEMS[this.gem].color, world.sparks * 2);
    }

    /**
     * If another gem can be combined with this one (the same color and grade).
     */
    canCombine(other: Tower) {
        return (
            other !== this &&
            other.gem === this.gem &&
            other.grade === this.grade
        );
    }

    select(selected: boolean) {
        this._ring.visible = selected;
    }

    override logic(deltaTime: number) {
        super.logic(deltaTime);
        this.weapon.logic(deltaTime);

        if (this.weapon.isReady()) {
            const target = this._target();

            if (target !== null) {
                this.weapon.fire(target, this._bolt);
                flash(this.x, this.y, GEMS[this.gem].color, 26, 0.15, 1);
            }
        }
    }

    override destroy() {
        super.destroy();
        this.weapon.destroy();
    }

    protected _setGrade(grade: number) {
        const stats = gemStats(grade);
        const size = Math.min(18, 8 + grade * 2);

        this.grade = grade;
        this.range = stats.range;
        this.weapon.damage = stats.damage;
        this.weapon.fireInterval = stats.fireInterval;
        this._jewel.scaleX = size / 10;
        this._jewel.scaleY = size / 10;
        this._label.text = String(grade);
        this._light.radius = stats.range + 10;
        this._light.intensity = 1 + 0.2 * grade;
    }

    /**
     * The monster in its reach that's furthest along the path (or `null`).
     */
    protected _target() {
        let target: Monster | null = null;

        for (const element of world.monsters.getAllChildren()) {
            const monster = element as Monster;

            if (
                !monster.isDestroyed() &&
                Math.hypot(monster.x - this.x, monster.y - this.y) <=
                    this.range + monster.radius &&
                (target === null || monster.progress > target.progress)
            ) {
                target = monster;
            }
        }

        return target;
    }

    /**
     * A bolt hit a monster: damage it, with the gem's effect.
     */
    protected _hit(monster: Monster) {
        const { damage } = gemStats(this.grade);
        const color = GEMS[this.gem].color;
        const grade = this.grade;

        sparks(monster.x, monster.y, color, world.sparks);
        flash(monster.x, monster.y, color, 30 + 6 * grade, 0.25);

        switch (this.gem) {
            case "red": {
                // a blast that hits the monsters around it (half as hard)
                const radius = 28 + 6 * grade;

                flash(monster.x, monster.y, color, radius * 1.6, 0.35, 2);

                for (const other of this._monstersNear(monster, radius)) {
                    other.damage(damage / 2);
                }

                monster.damage(damage);
                break;
            }

            case "blue":
                monster.slow(Math.min(0.7, 0.35 + 0.05 * grade), 1.5);
                monster.damage(damage);
                break;

            case "green":
                monster.poison(damage / 2, 3);
                monster.damage(damage);
                break;

            case "yellow": {
                // it jumps to the nearest monster that it didn't hit yet, once for each grade, each time 70% as hard
                const hit = [monster];
                let amount = damage;

                for (let jump = 0; jump < grade; jump++) {
                    const next = this._monstersNear(
                        hit[hit.length - 1],
                        90,
                    ).find((other) => !hit.includes(other));

                    if (next === undefined) {
                        break;
                    }

                    hit.push(next);
                }

                chain(
                    hit.map((each) => ({ x: each.x, y: each.y })),
                    color,
                );

                for (const each of hit) {
                    each.damage(amount);
                    amount *= 0.7;
                }

                break;
            }
        }
    }

    /**
     * The other monsters around one (that are still alive), the nearest first.
     */
    protected _monstersNear(monster: Monster, radius: number) {
        const near: { monster: Monster; distance: number }[] = [];

        for (const element of world.monsters.getAllChildren()) {
            const other = element as Monster;
            const distance = Math.hypot(
                other.x - monster.x,
                other.y - monster.y,
            );

            if (
                other !== monster &&
                !other.isDestroyed() &&
                distance <= radius
            ) {
                near.push({ monster: other, distance });
            }
        }

        return near
            .sort((a, b) => a.distance - b.distance)
            .map((each) => each.monster);
    }
}
