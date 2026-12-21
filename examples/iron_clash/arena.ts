import { Game } from "../shared";
import { Fighter, FLOOR, FPS, HEIGHT, type Hit, Round, WIDTH } from "./combat";

// The lower half of each sheet fills in the transitions between key poses.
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
const punch = { windup: [24, 4, 25], contact: 5, recover: [26, 27, 6, 0] };
const kick = { windup: [28, 8, 29], contact: 9, recover: [29, 30, 10, 28, 31] };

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
    if (f.guarding) return 7;
    if (f.move) {
        const frames = f.move === "punch" ? punch : kick;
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
    private readonly sprite: Game.Sprite;
    private readonly reflection: Game.Sprite;
    private readonly shadow = new Game.Circle({ radius: 88, color: "#060416" });

    constructor(
        readonly fighter: Fighter,
        image: HTMLImageElement,
    ) {
        const sheet = { image, frameWidth: 352, frameHeight: 248 };
        this.sprite = new Game.Sprite({
            ...sheet,
            y: -112,
            light: { radius: 185, intensity: 0.8, scaleY: 1.4 },
        });
        this.reflection = new Game.Sprite(sheet);
        this.reflection.scaleY = -0.62;
        this.shadow.scaleY = 0.14;
        this.shadow.opacity = 0.8;
        fighter.art.addChild(this.reflection, this.shadow, this.sprite);
    }

    update(tick: number, round: Round, endTime: number) {
        const f = this.fighter;
        if (endTime) {
            f.y = Math.min(FLOOR, f.y + 16);
            // The prone sprite is wider than the standing one.
            if (!f.health)
                f.art.x =
                    (Math.max(134, Math.min(WIDTH - 134, f.x)) - f.x) *
                    f.scaleX;
        }
        // Advance on distance travelled. Backpedalling plays the steps in reverse.
        if (f.stride && f.y === FLOOR) {
            this.distance += f.deltaX * f.scaleX;
        }
        const frame = pose(f, tick, this.distance, round, endTime);
        this.sprite.setFrame(frame);
        this.reflection.setFrame(frame);
        const lift = FLOOR - f.y;
        this.reflection.y = lift + (lift + 112) * 0.62;
        this.reflection.opacity = 0.26 * Math.max(0, 1 - lift / 130);
        this.shadow.y = lift;
        this.shadow.scaleX = 1 - lift / 360;
        f.strike.debugColor = f.active ? f.strike.color : undefined;
    }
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
    private readonly rain: Game.ParticleEmitter;
    private actors: Actor[] = [];
    readonly camera: Game.Camera;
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
        Game.addElement([skyline, this.scene]);
    }

    enter(round: Round, selecting = false) {
        this.scene.removeAllChildren();
        this.effects.destroyAllChildren();
        this.effects.timeScale = 1;
        this.camera.shake({ duration: 0, intensity: 0 });
        this.camera.zoom = 1;
        this.camera.x = WIDTH / 2;
        this.camera.y = HEIGHT / 2;
        this.camera.follow(selecting ? null : [round.player, round.cpu], {
            offsetY: -165,
            damping: 7,
            fit: { minZoom: 1, maxZoom: 1.12, padding: 148 },
        });
        this.actors = [round.player, round.cpu].map((f, index) => {
            if (selecting) {
                f.x = WIDTH * (index ? 0.75 : 0.25);
                f.art.y = -33;
                f.art.scaleX = f.art.scaleY = 1.25;
            }
            this.scene.addChild(f);
            return new Actor(f, this.images.requireImage(f.name));
        });
        this.scene.addChild(this.effects, this.rain);
        this.update(round, 0, false);
    }

    impact({ x, y, kick, blocked }: Hit) {
        const color = blocked ? "#67edff" : "#ffaf34";
        this.camera.shake({
            intensity: blocked ? 2 : kick ? 8 : 4,
            duration: 10 / FPS,
        });
        const ring = new Impact({
            x,
            y,
            radius: kick ? 23 : 16,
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
                count: blocked ? 14 : 32,
                size: 3,
                distance: kick ? 145 : 95,
                duration: 0.32,
            }),
            ring,
        );
    }

    showBoxes(enabled: boolean) {
        Game.getCanvas().debug.showCollisions = enabled;
    }

    update(round: Round, endTime: number, boxes: boolean) {
        this.showBoxes(boxes && !round.finished);
        // Let the final impact linger while the rematch countdown runs at full speed.
        this.effects.timeScale = round.finished && endTime < 16 ? 0.35 : 1;
        if (!round.freeze) this.tick++;
        for (const [i, actor] of this.actors.entries()) {
            actor.update(this.tick + i * 13, round, endTime);
        }
    }
}
