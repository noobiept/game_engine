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
    red: { name: "Red", color: "#ff5a5f", effect: "Splash" },
    blue: { name: "Blue", color: "#5aa9ff", effect: "Slow" },
    green: { name: "Green", color: "#5aff8c", effect: "Poison" },
    yellow: { name: "Yellow", color: "#ffd75a", effect: "Chain" },
};

export const GEM_COLORS = Object.keys(GEMS) as GemColor[];

// The light and the bolts take the average of the gems' #rrggbb colors.
function glow(colors: readonly GemColor[]) {
    if (colors.length === 1) {
        return GEMS[colors[0]].color;
    }
    const channels = [1, 3, 5].map((offset) => {
        let sum = 0;
        for (const color of colors) {
            sum += parseInt(GEMS[color].color.slice(offset, offset + 2), 16);
        }
        return Math.round(sum / colors.length);
    });
    return `rgb(${channels.join(", ")})`;
}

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
 * of the same grade merge into one of the next grade that keeps each distinct effect.
 */
export class Tower extends Game.Container {
    protected _colors: GemColor[];
    readonly column: number;
    readonly line: number;
    grade = 1;
    range = 0;
    weapon: Game.Weapon;

    protected _jewel: Game.Container;
    protected _label: Game.Text;
    protected _ring: Game.Rectangle; // the selected gem or a possible merge target
    protected _light: Game.Light;
    protected _boltLight: Game.Light;
    protected _bolt: number; // its bullet type

    constructor(column: number, line: number, gem: GemColor) {
        super(tileCenter(column, line));

        const color = GEMS[gem].color;

        this._colors = [gem];
        this.column = column;
        this.line = line;
        this.logicEnabled = true;

        this._jewel = new Game.Container();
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
        });
        this._ring.visible = false;
        this._light = new Game.Light({ radius: 0, color, falloff: 1.6 });
        this.addChild(
            this._ring,
            new Game.Rectangle({ width: 26, height: 26, color: "#5b606e" }),
            new Game.Rectangle({ width: 20, height: 20, color: "#7a8090" }),
            this._jewel,
            new Game.Rectangle({
                x: 8,
                y: 8,
                width: 12,
                height: 12,
                color: "#121827",
            }),
            this._label,
            this._light,
        );

        this.weapon = new Game.Weapon({
            element: this,
            bulletContainer: world.bolts,
            category: BOLT,
            collidesWith: MONSTER,
        });
        this._boltLight = new Game.Light({
            radius: 24,
            color,
            intensity: 1.6,
            falloff: 1.5,
        });
        this._bolt = this.weapon.addBulletType(
            new Game.Bullet({
                movementSpeed: 280,
                children: [
                    new Game.Circle({ radius: 3, color: "#fffbe8" }),
                    this._boltLight,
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

    get colors(): readonly GemColor[] {
        return this._colors;
    }

    canCombine(other: Tower) {
        return (
            other !== this &&
            !this.isDestroyed() &&
            !other.isDestroyed() &&
            other.grade === this.grade
        );
    }

    // The destination stays on its tile. Color order is independent of which gem was clicked first.
    combine(other: Tower) {
        if (!this.canCombine(other)) {
            return false;
        }

        this._colors = GEM_COLORS.filter(
            (color) =>
                this.colors.includes(color) || other.colors.includes(color),
        );
        this._setGrade(this.grade + 1);
        const color = this._light.color;
        chain([other, this], color);
        other.destroy();
        flash(this.x, this.y, color, this.range * 1.5, 0.6, 2.5);
        sparks(this.x, this.y, color, world.sparks * 2);
        return true;
    }

    highlight(state: "selected" | "target" | null) {
        this._ring.visible = state !== null;
        this._ring.color = state === "selected" ? "#ffffff" : "#65ffce";
    }

    override logic(deltaTime: number) {
        super.logic(deltaTime);
        this.weapon.logic(deltaTime);

        if (this.weapon.isReady()) {
            const target = this._target();

            if (target !== null) {
                this.weapon.fire(target, this._bolt);
                flash(this.x, this.y, this._light.color, 26, 0.15, 1);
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
        // A stripe for each effect, even after merging two mixed gems.
        this._jewel.removeAllChildren();
        const width = size / this.colors.length;
        this.colors.forEach((color, index) => {
            this._jewel.addChild(
                new Game.Rectangle({
                    x: (index + 0.5) * width - size / 2,
                    width,
                    height: size,
                    color: GEMS[color].color,
                }),
            );
        });
        this._light.color = this._boltLight.color = glow(this.colors);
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
        const damage = this.weapon.damage;
        const color = this._light.color;
        const grade = this.grade;

        sparks(monster.x, monster.y, color, world.sparks);
        flash(monster.x, monster.y, color, 30 + 6 * grade, 0.25);

        // Decide who is hit before applying damage. A monster reached by both splash
        // and lightning takes the stronger hit once, including any slow and poison.
        const hits = new Map([[monster, damage]]);
        if (this.colors.includes("yellow")) {
            let last = monster;
            let amount = damage;
            for (let jump = 0; jump < grade; jump++) {
                const next = this._monstersNear(last, 90).find(
                    (other) => !hits.has(other),
                );
                if (!next) {
                    break;
                }
                amount *= 0.7;
                hits.set(next, amount);
                last = next;
            }
            chain([...hits.keys()], color);
        }

        if (this.colors.includes("red")) {
            const radius = 28 + 6 * grade;
            flash(monster.x, monster.y, color, radius * 1.6, 0.35, 2);
            for (const other of this._monstersNear(monster, radius)) {
                hits.set(other, Math.max(hits.get(other) ?? 0, damage / 2));
            }
        }

        for (const [target, amount] of hits) {
            if (this.colors.includes("blue")) {
                target.slow(Math.min(0.7, 0.35 + 0.05 * grade), 1.5);
            }
            if (this.colors.includes("green")) {
                target.poison(amount / 2, 3);
            }
            target.damage(amount);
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
