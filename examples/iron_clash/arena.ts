import { Game } from "../shared";
import { Fighter, FLOOR, FPS, HEIGHT, type Hit, Round, WIDTH } from "./combat";

// Indices 32–47 are on the second sheet for each fighter.
// Only the contact pose gets an active hitbox, even during hitstop.
const idle = [
    { frame: 0, duration: 10 },
    16,
    17,
    18,
    { frame: 1, duration: 4 },
    18,
    17,
    19,
];
const walk = [20, 21, 22, 23];
const attacks = {
    punch: { windup: [24, 4, 25], contact: 5, recover: [26, 27, 6, 0] },
    kick: { windup: [28, 8, 29], contact: 9, recover: [29, 30, 10, 28, 31] },
    jab: { windup: [36, 37], contact: 38, recover: [37, 39, 34] },
    sweep: { windup: [34, 40, 41], contact: 42, recover: [41, 43, 33, 34] },
    special: {
        windup: [32, 44, 44, 45],
        contact: 46,
        recover: [47, 47, 32, 31, 1],
    },
};

function pose(
    f: Fighter,
    tick: number,
    distance: number,
    round: Round,
    endTime: number,
) {
    if (endTime > 15 && round.winner === f) return 15;
    if (endTime > 10 && !f.health) return 14;
    if (!f.health || f.stun > 16) return 13;
    if (f.stun) return 12;
    if (f.guarding) return f.crouching || f.y < FLOOR ? 35 : 7;
    if (f.move) {
        const frames = attacks[f.move];
        const { windup, recovery } = f.stats[f.move];
        if (f.frame < windup) {
            return Game.sampleAnimation(
                frames.windup,
                f.frame,
                windup / frames.windup.length,
                false,
            );
        }
        if (f.active) return frames.contact;
        return Game.sampleAnimation(
            frames.recover,
            f.recoveryFrame,
            recovery / frames.recover.length,
            false,
        );
    }
    if (f.crouching) {
        if (f.crouchFrames <= 2) return 32;
        if (f.crouchFrames <= 5) return 33;
        return Game.sampleAnimation([34, 34, 34, 39], tick, 9);
    }
    if (f.y < FLOOR) {
        if (FLOOR - f.y > 100) return 11;
        return f.deltaY < 0 ? 28 : 30;
    }
    if (f.landing) return 31;
    if (f.stride) return Game.sampleAnimation(walk, distance, 32);
    return Game.sampleAnimation(idle, tick, 7);
}

class Actor {
    private distance = 0;
    private readonly sheets: {
        sprite: Game.Sprite;
        reflection: Game.Sprite;
        flash: Game.Sprite;
    }[];
    private flashing = 0;
    private readonly shadow = new Game.Circle({ radius: 88, color: "#060416" });

    constructor(
        readonly fighter: Fighter,
        images: Game.Preload,
        private readonly selecting: boolean,
    ) {
        this.sheets = [fighter.name, fighter.name + "Moves"].map((id) => {
            const sheet = {
                image: images.requireImage(id),
                frameWidth: 352,
                frameHeight: 248,
            };
            const sprite = new Game.Sprite({
                ...sheet,
                y: -112,
                light: { radius: 185, intensity: 0.8, scaleY: 1.4 },
            });
            // The wet floor adds the fighter's light to its own.
            const reflection = new Game.Sprite({ ...sheet, blend: "add" });
            reflection.scaleY = -0.62;
            const flash = new Game.Sprite({ ...sheet, blend: "add" });
            return { sprite, reflection, flash };
        });
        this.shadow.scaleY = 0.14;
        this.shadow.opacity = 0.8;
        fighter.art.addChild(
            ...this.sheets.map((s) => s.reflection),
            this.shadow,
            ...this.sheets.map((s) => s.sprite),
            ...this.sheets.map((s) => s.flash),
        );
    }

    /** Light up the whole fighter for a moment. */
    flash(strength: number) {
        this.flashing = strength;
    }

    /** A copy of the current pose, in the arena's coordinates. */
    afterimage() {
        const { sprite } = this.sheets[this.sheets[0].sprite.visible ? 0 : 1];
        const f = this.fighter;
        const image = new Afterimage({
            image: sprite.image,
            frameWidth: sprite.width,
            frameHeight: sprite.height,
            x: f.x,
            y: f.y + sprite.y,
            blend: "add",
            logicEnabled: true,
        });
        image.scaleX = f.scaleX;
        image.opacity = 0.55;
        image.setFrame(sprite.frame);
        return image;
    }

    update(tick: number, round: Round, endTime: number) {
        const f = this.fighter;
        // Only the drawing falls, so that rewinding also lifts it back up.
        const drop = Math.min(FLOOR - f.y, 16 * endTime);
        if (!this.selecting) {
            f.art.y = drop;
            // The prone sprite is wider than the standing one, so it moves away from the edge during the fall.
            const room = Math.max(134, Math.min(WIDTH - 134, f.x)) - f.x;
            const fallen = f.health ? 0 : Math.min(1, endTime / 10);
            f.art.x = room * fallen * f.scaleX;
        }
        // Advance on distance travelled. Backpedalling plays the steps in reverse.
        if (f.stride && f.y === FLOOR) {
            this.distance += f.deltaX * f.scaleX;
        }
        const frame = pose(f, tick, this.distance, round, endTime);
        const lift = FLOOR - f.y - drop;
        for (const [
            i,
            { sprite, reflection, flash },
        ] of this.sheets.entries()) {
            sprite.visible = reflection.visible = i === (frame >= 32 ? 1 : 0);
            flash.visible = sprite.visible && this.flashing > 0.02;
            if (!sprite.visible) continue;
            for (const image of [sprite, reflection, flash])
                image.setFrame(frame % 32);
            // Anchor the compact guard pose to the tucked feet during a jump.
            sprite.y = -112 + (f.guarding && lift > 0 ? f.body.bottom : 0);
            reflection.y = lift + (lift - sprite.y) * 0.62;
            reflection.opacity = 0.34 * Math.max(0, 1 - lift / 130);
            flash.y = sprite.y;
            flash.opacity = Math.min(1, this.flashing);
        }
        this.flashing *= 0.8;
        this.shadow.y = lift;
        this.shadow.scaleX = 1 - lift / 360;
        f.strike.debugColor = f.active ? f.strike.color : undefined;
    }
}

// A fading copy of a fighter, left behind by a special move.
class Afterimage extends Game.Sprite {
    override logic(dt: number) {
        this.opacity -= 2.4 * dt;
        if (this.opacity <= 0) this.destroy();
    }
}

// Painted lanterns in the background, on both sides of the roof.
const lanterns = [
    [50, 208],
    [80, 219],
    [106, 228],
    [854, 229],
    [880, 218],
    [909, 204],
];

function stageLights() {
    return [
        new Game.Light({
            x: 477,
            y: 190,
            radius: 330,
            color: "#ff9a4d",
            intensity: 0.75,
        }),
        ...lanterns.map(
            ([x, y]) => new Game.Light({ x, y, radius: 130, color: "#ff7a3c" }),
        ),
    ];
}

// From the evening light to the dark behind a special move.
function ambientLight(dim: number) {
    const [r, g, b] = [
        [164, 70],
        [158, 62],
        [196, 104],
    ].map(([evening, dark]) => Math.round(evening + (dark - evening) * dim));
    return `rgb(${r}, ${g}, ${b})`;
}

// Each drop spends its final tenth of a second splashing on the roof.
function rooftopRain(stream: Game.SeededRandom) {
    const rain = new Game.ParticleEmitter({
        rate: 125,
        capacity: 256,
        random: stream,
        create(random) {
            const vy = 300 + random() * 360;
            const floor = 418 + random() * 120;
            return { x: random() * WIDTH, vy, lifetime: floor / vy + 0.1 };
        },
        drawParticle(r, { x, y, vy, age, lifetime }) {
            const splash = age - lifetime + 0.1;
            if (splash < 0) r.fillRect(x, y, 1, (vy * 1.6) / FPS, "#d3eaff33");
            else {
                const spread = splash * FPS;
                r.fillRect(
                    x - spread,
                    y - vy * splash,
                    2 * spread,
                    1,
                    "#d3eaff59",
                );
            }
        },
    });
    rain.logic(2); // Populate the sky before the first frame.
    return rain;
}

class Impact extends Game.Circle {
    override blend = "add" as const;
    private age = 0;
    override logic(dt: number) {
        this.age += dt;
        if (this.age >= 0.18) this.destroy();
    }

    override drawElement(r: Game.Renderer) {
        const t = this.age / 0.18;
        r.save();
        this._applyTransform(r);
        r.multiplyOpacity(1 - t);
        r.strokeCircle(0, 0, this.radius * (1 + 2 * t), this.color, 4);
        for (let i = 0; i < 12; i++) {
            r.rotate(Math.PI / 6);
            r.fillRect(
                0,
                -2,
                this.radius * (i % 2 ? 1.5 : 3) * (1 - t),
                4,
                "#fffde0",
            );
        }
        r.restore();
    }
}

export class Arena {
    readonly scene = new Game.Container();
    readonly effects = new Game.Container();
    private readonly trails = new Game.Container();
    private readonly lights = stageLights();
    private dim = 0;
    private readonly rain: Game.ParticleEmitter;
    private actors: Actor[] = [];
    private fighters: Fighter[] = [];
    readonly camera: Game.Camera;
    private closeness = 0; // From both fighters with room to move (0) to a close-up (1).
    private closingUp = false;
    private tick = 0;

    constructor(
        private readonly images: Game.Preload,
        private readonly random: Game.RandomStreams,
    ) {
        this.rain = rooftopRain(random.get("rain"));
        this.camera = new Game.Camera({
            width: WIDTH,
            height: HEIGHT,
            bounds: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
            random: random.get("camera").next,
        });
        Game.getCanvas().camera = this.camera;
        const skyline = new Game.Bitmap({
            image: images.requireImage("rooftop"),
            x: WIDTH / 2,
            y: HEIGHT / 2,
        });
        skyline.scaleX = WIDTH / skyline.width;
        skyline.scaleY = HEIGHT / skyline.height;
        Game.addElement([skyline, ...this.lights, this.scene]);
    }

    enter(round: Round, selecting = false) {
        this.scene.removeAllChildren();
        this.scene.addChild(this.trails);
        this.clearEffects();
        this.effects.timeScale = 1;
        this.camera.zoom = 1;
        this.camera.x = WIDTH / 2;
        this.camera.y = HEIGHT / 2;
        this.fighters = [round.player, round.cpu];
        this.camera.follow(null);
        this.closingUp = false;
        this.closeness = 0;
        if (!selecting) this.frameFighters();
        this.actors = [round.player, round.cpu].map((f, index) => {
            if (selecting) {
                f.x = WIDTH * (index ? 0.75 : 0.25);
                f.art.y = -33;
                f.art.scaleX = f.art.scaleY = 1.25;
            }
            this.scene.addChild(f);
            return new Actor(f, this.images, selecting);
        });
        this.scene.addChild(this.effects, this.rain);
        this.update(round, 0, false);
    }

    /** Move in on the last exchange, or show both fighters with room to move. */
    closeUp(enabled: boolean) {
        this.closingUp = enabled;
    }

    // The damping alone starts a big move with a jolt.
    private updateCloseness() {
        const target = this.closingUp ? 1 : 0;
        if (this.closeness === target) return;
        const change = target - this.closeness;
        this.closeness += Math.sign(change) * Math.min(Math.abs(change), 0.03);
        this.frameFighters();
    }

    private frameFighters() {
        const mix = (far: number, near: number) =>
            far + (near - far) * this.closeness;
        this.camera.follow(this.fighters, {
            offsetY: mix(-165, -120),
            damping: 7,
            fit: {
                minZoom: mix(1, 1.3),
                maxZoom: mix(1.12, 1.7),
                padding: mix(148, 130),
            },
        });
    }

    clearEffects() {
        this.effects.destroyAllChildren();
        this.trails.destroyAllChildren();
        for (const actor of this.actors) actor.flash(0);
        this.camera.shake({ duration: 0, intensity: 0 });
    }

    impact({ target, x, y, kick, blocked, move }: Hit) {
        const special = move === "special";
        this.actors
            .find((actor) => actor.fighter === target)
            ?.flash(blocked ? 0.35 : special ? 1.3 : 0.9);
        const color = blocked
            ? "#67edff"
            : special
              ? kick
                  ? "#14e1df"
                  : "#ff5437"
              : "#ffaf34";
        this.camera.shake({
            intensity: blocked ? 2 : special ? 10 : kick ? 8 : 4,
            duration: 10 / FPS,
        });
        const ring = new Impact({
            x,
            y,
            radius: special ? 30 : kick ? 23 : 16,
            color,
            logicEnabled: true,
        });
        this.effects.addChild(
            new Game.Flash({
                x,
                y,
                color,
                radius: 175,
                duration: 0.22,
                intensity: 4,
            }),
            new Game.Sparks({
                random: this.random.get("sparks"),
                x,
                y,
                color: blocked ? color : "#fff7b1",
                lightColor: color,
                count: blocked ? 14 : special ? 48 : 32,
                size: 3,
                distance: kick ? 145 : 95,
                duration: 0.32,
                blend: "add",
            }),
            ring,
        );
        const knockout = !target.health;
        if (special || knockout)
            this.effects.addChild(
                new Game.Shockwave({
                    x,
                    y,
                    radius: knockout ? 520 : 320,
                    thickness: knockout ? 150 : 110,
                    strength: blocked ? 9 : knockout ? 36 : 24,
                    duration: knockout ? 0.6 : 0.45,
                }),
            );
    }

    showBoxes(enabled: boolean) {
        Game.getCanvas().debug.showCollisions = enabled;
    }

    /** Pass a negative direction to play the animations backwards. */
    update(round: Round, endTime: number, boxes: boolean, direction = 1) {
        this.showBoxes(boxes && !round.finished);
        this.updateCloseness();
        // Let the final impact linger while the rematch countdown runs at full speed.
        this.effects.timeScale =
            round.finished && endTime < 16 && Game.getTimeScale() === 1
                ? 0.35
                : 1;
        if (!round.freeze) this.tick += direction;
        let special = false;
        for (const [i, actor] of this.actors.entries()) {
            actor.update(this.tick + i * 13, round, endTime);
            const f = actor.fighter;
            if (f.move !== "special" || round.finished) continue;
            const { windup } = f.stats.special;
            special ||= f.frame < windup + 8;
            // Trace the dash at the end of the windup.
            const dash = f.frame - windup;
            if (direction > 0 && !round.freeze && dash > -8 && dash <= 1)
                if (dash % 2 === 0) this.trails.addChild(actor.afterimage());
        }
        const slow = Game.getTimeScale() < 0.45;
        this.dim += ((special || slow ? 1 : 0) - this.dim) * 0.16;
        Game.getCanvas().ambientLight = ambientLight(this.dim);
        for (const [i, light] of this.lights.entries()) {
            // Lanterns flicker, each in its own rhythm. The sun is steady.
            if (i)
                light.intensity =
                    1.1 +
                    0.13 * Math.sin(this.tick * 0.11 + i * 2.1) +
                    0.08 * Math.sin(this.tick * 0.29 + i * 5.3);
        }
    }
}
