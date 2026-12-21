import { Game, exampleRenderer, runOnLoad } from "../shared";
import { showLightingMenu } from "../lighting_menu";
import { Velocity } from "./velocity";
import "./menu.css";

// A dark dungeon, lit with lights (`Game.Light`): the rogue carries a torch (move it with the arrows, or WASD), and
// torches flicker on the walls. The canvas has an ambient light (`Canvas.ambientLight`), the light that reaches
// everything: black is pitch dark but for the torches. Change the lights with the controls, and add wisps (small lights
// that wander) to see how many lights each renderer keeps up with.

const TILE = 32;

// `#` a wall, `t` a wall with a torch, `.` the floor
const MAP = [
    "###t#######t#####t##",
    "#......##......#...#",
    "#......##..........#",
    "#..............#...#",
    "t......##......#...t",
    "#......#####.###...#",
    "###.########.###...#",
    "###.##t###.....#...#",
    "#.......##.....#...#",
    "#.......##.........#",
    "t.......##.....#...t",
    "#..............#...#",
    "#.......##.....#...#",
    "#.......##.....#...#",
    "####t#######t####t##",
];
const COLUMNS = MAP[0].length;
const ROWS = MAP.length;
const WIDTH = COLUMNS * TILE;
const HEIGHT = ROWS * TILE;

const TORCH_COLORS: Record<string, string> = {
    Fire: "#ff9a3c",
    Candle: "#ffe2a8",
    Magic: "#c77dff",
    Frost: "#7cc8ff",
};

// what the controls change (the torches are all alike, the ones on the walls smaller and dimmer than the rogue's)
const settings = {
    radius: 150,
    color: TORCH_COLORS.Fire,
    intensity: 1,
    falloff: 1.5,
    flicker: 0.4, // how much the torches flicker (0 to 1)
};

runOnLoad(function () {
    const preload = new Game.Preload({ saveGlobal: true });

    preload.addEventListener("complete", start);
    preload.loadManifest(
        [{ id: "rogue", path: "sprites/rogue.png" }],
        "../assets/",
    );
});

async function start() {
    await Game.init({
        container: document.body,
        width: WIDTH,
        height: HEIGHT,
        renderer: exampleRenderer,
    });

    const canvas = Game.getCanvas();
    const torches: Torch[] = [];
    const wisps = new Game.Container();

    Game.addElement(new DungeonMap());

    for (let row = 0; row < ROWS; row++) {
        for (let column = 0; column < COLUMNS; column++) {
            if (MAP[row][column] === "t") {
                torches.push(new WallTorch(column, row));
            }
        }
    }

    Game.addElement(torches);
    Game.addElement(wisps);

    const rogue = new Rogue(4 * TILE, 3 * TILE);

    torches.push(rogue.torch);
    Game.addElement(rogue);

    for (const torch of torches) {
        torch.flicker();
    }

    let wispCount = 0;
    let ambient = 0.06;

    const updateAmbient = function () {
        // from pitch black to dusk (a dark blue)
        const [red, green, blue] = [100, 110, 150].map((value) =>
            Math.round(value * ambient),
        );

        canvas.ambientLight = lights.getValue()
            ? `rgb(${red}, ${green}, ${blue})`
            : null;
    };
    const lights = new Game.Html.Boolean({
        preText: "Lighting",
        value: true,
        callback: updateAmbient,
    });
    const setColor = function () {
        settings.color = TORCH_COLORS[torchColor.getValue() ?? "Fire"];

        for (const torch of torches) {
            torch.setColor(settings.color);
        }
    };
    const torchColor = new Game.Html.MultipleOptions({
        preText: "Torches",
        options: Object.keys(TORCH_COLORS),
        callback: setColor,
    });
    torchColor.container.querySelectorAll("button").forEach((button, index) => {
        button.style.setProperty("--tint", Object.values(TORCH_COLORS)[index]);
    });

    const sliders = [
        slider("Ambient", 0, 1, 0.01, ambient, (value) => {
            ambient = value;
            updateAmbient();
        }),
        slider("Radius", 40, 400, 10, settings.radius, (value) => {
            settings.radius = value;
        }),
        slider("Intensity", 0, 3, 0.1, settings.intensity, (value) => {
            settings.intensity = value;
        }),
        slider("Falloff", 0, 4, 0.1, settings.falloff, (value) => {
            settings.falloff = value;
            for (const torch of torches) {
                torch.light.falloff = value;
            }
        }),
        slider("Flicker", 0, 1, 0.05, settings.flicker, (value) => {
            settings.flicker = value;
        }),
        slider("Wisps", 0, 5000, 50, wispCount, (value) => {
            wispCount = value;
        }),
    ];
    const reset = new Game.Html.Button({
        value: "Reset",
        callback() {
            lights.setValue(true);
            torchColor.select(0);
            setColor();
            for (const control of sliders) {
                control.reset();
            }
        },
    });
    showLightingMenu(
        "Dungeon-menu",
        [
            new Game.Html.HtmlContainer({
                cssClass: "controls",
                children: [lights, torchColor, reset],
            }),
            new Game.Html.HtmlContainer({
                cssClass: "sliders",
                children: sliders.map((slider) => slider.range),
            }),
        ],
        new Game.Html.Value({ value: "Move with WASD or arrow keys" }),
    );
    updateAmbient();

    Game.addToGameLoop(function (deltaTime) {
        // Apply only the last slider position in a frame. Destroyed wisps
        // stay in the container until the end of that frame.
        if (wisps.getAllChildren().length !== wispCount) {
            setWisps(wisps, wispCount);
        }
        for (const wisp of wisps.getAllChildren() as Wisp[]) {
            wisp.wander(deltaTime);
        }
    });
}

function slider(
    preText: string,
    min: number,
    max: number,
    step: number,
    value: number,
    apply: (value: number) => void,
) {
    const range = new Game.Html.Range({
        preText,
        min,
        max,
        step,
        value,
        onInput: (_range, current) => apply(current),
    });
    return {
        range,
        reset() {
            range.setValue(value);
            apply(value);
        },
    };
}

/**
 * Add wisps (at random places), or take some away, until there are `count` of them.
 */
function setWisps(wisps: Game.Container, count: number) {
    const current = wisps.getAllChildren();

    for (let a = current.length; a < count; a++) {
        wisps.addChild(new Wisp());
    }

    for (let a = count; a < current.length; a++) {
        current[a].destroy();
    }
}

/**
 * If a position of the map is in a wall (or out of it).
 */
function isWall(x: number, y: number) {
    const row = MAP[Math.floor(y / TILE)];
    const tile = row?.[Math.floor(x / TILE)];

    return tile !== ".";
}

/**
 * Random numbers from a seed (the same dungeon each time).
 */
function seededRandom(seed: number) {
    return function () {
        seed = (seed + 0x6d2b79f5) | 0;

        let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);

        value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * The dungeon's floor and walls, drawn once with the 2d context (a `Drawing2D`, which WebGPU keeps as a texture).
 * It has no shape (the rogue is kept off the walls with `isWall()`).
 */
class DungeonMap extends Game.Element {
    protected _drawing = new Game.Drawing2D((ctx) => this._drawMap(ctx));

    constructor() {
        super({ x: 0, y: 0 });
    }

    override updateVertices() {
        this.vertices = null;
    }

    drawElement(renderer: Game.Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        renderer.draw2D(0, 0, WIDTH, HEIGHT, this._drawing);
        renderer.restore();
    }

    clone() {
        return new DungeonMap();
    }

    protected _drawMap(ctx: CanvasRenderingContext2D) {
        const random = seededRandom(7);
        const shade = (base: number[], spread: number) => {
            const change = (random() - 0.5) * spread;

            return `rgb(${base.map((value) => Math.round(value + change)).join(", ")})`;
        };

        for (let row = 0; row < ROWS; row++) {
            for (let column = 0; column < COLUMNS; column++) {
                const x = column * TILE;
                const y = row * TILE;

                if (MAP[row][column] === ".") {
                    // flagstones, with a crack here and there
                    ctx.fillStyle = "#2c2a2c";
                    ctx.fillRect(x, y, TILE, TILE);
                    ctx.fillStyle = shade([132, 128, 126], 26);
                    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);

                    if (random() < 0.2) {
                        ctx.strokeStyle = "rgba(40, 32, 26, 0.7)";
                        ctx.lineWidth = 1;
                        ctx.beginPath();
                        ctx.moveTo(x + 4 + random() * 10, y + 4);
                        ctx.lineTo(x + 10 + random() * 12, y + 16);
                        ctx.lineTo(x + 6 + random() * 20, y + TILE - 5);
                        ctx.stroke();
                    }
                } else {
                    // bricks: two rows of them, offset
                    ctx.fillStyle = "#1c1a22";
                    ctx.fillRect(x, y, TILE, TILE);

                    for (let brick = 0; brick < 4; brick++) {
                        const brickRow = Math.floor(brick / 2);
                        const offset = brickRow % 2 === 0 ? 0 : TILE / 4;
                        const left = x + ((brick % 2) * TILE) / 2 + offset;

                        ctx.fillStyle = shade([92, 86, 104], 24);
                        ctx.fillRect(
                            left + 1,
                            y + brickRow * (TILE / 2) + 1,
                            Math.min(TILE / 2 - 2, x + TILE - left - 1),
                            TILE / 2 - 2,
                        );
                    }
                }
            }
        }

        // the walls' shadows on the floor (below and right of them)
        ctx.fillStyle = "rgba(0, 0, 0, 0.35)";

        for (let row = 1; row < ROWS; row++) {
            for (let column = 0; column < COLUMNS; column++) {
                const x = column * TILE;
                const y = row * TILE;

                if (MAP[row][column] !== ".") {
                    continue;
                }

                if (MAP[row - 1][column] !== ".") {
                    ctx.fillRect(x, y, TILE, 6);
                }

                if (MAP[row][column - 1] !== ".") {
                    ctx.fillRect(x, y, 4, TILE);
                }
            }
        }
    }
}

/**
 * A light that flickers: its radius and intensity change a bit, quickly and at random (with a `Game.Tween`), around
 * the settings.
 */
class Torch extends Game.Container {
    light: Game.Light;
    readonly size: number; // its radius, a part of the settings' radius
    readonly strength: number; // its intensity, a part of the settings' intensity

    constructor(x: number, y: number, size: number, strength: number) {
        super({ x, y });

        this.size = size;
        this.strength = strength;
        this.light = new Game.Light({
            radius: settings.radius * size,
            color: settings.color,
            intensity: settings.intensity * strength,
            falloff: settings.falloff,
        });
        this.addChild(this.light);
    }

    setColor(color: string) {
        this.light.color = color;
    }

    /**
     * Change its light to the next flicker, and then to the one after it, and so on.
     */
    flicker() {
        const flicker = settings.flicker;

        new Game.Tween(this.light)
            .to(
                {
                    radius:
                        settings.radius *
                        this.size *
                        (1 - flicker * 0.12 * Math.random()),
                    intensity:
                        settings.intensity *
                        this.strength *
                        (1 - flicker * 0.5 * Math.random()),
                },
                0.05 + Math.random() * 0.1,
            )
            .call(() => this.flicker())
            .start();
    }
}

/**
 * A torch on a wall: a flame, with its light in front of the wall (on the floor's side).
 */
class WallTorch extends Torch {
    protected _flame: Game.Circle;

    constructor(column: number, row: number) {
        const x = (column + 0.5) * TILE;
        const y = (row + 0.5) * TILE;
        const toFloor = [
            [0, 1],
            [0, -1],
            [1, 0],
            [-1, 0],
        ].find(([dx, dy]) => !isWall(x + dx * TILE, y + dy * TILE)) ?? [0, 0];

        super(x, y, 0.6, 0.8);

        // the bracket, and the flame above it
        const [dx, dy] = toFloor;

        this.addChild(
            new Game.Rectangle({
                x: dx * 6,
                y: dy * 6 + 4,
                width: 4,
                height: 10,
                color: "#5a3a22",
            }),
        );
        this._flame = new Game.Circle({
            x: dx * 6,
            y: dy * 6 - 3,
            radius: 4,
            color: settings.color,
        });
        this.addChild(this._flame);
        this.light.x = dx * 14;
        this.light.y = dy * 14;
    }

    override setColor(color: string) {
        super.setColor(color);
        this._flame.color = color;
    }

    override flicker() {
        super.flicker();

        // the flame flickers with its light
        this._flame.scaleY = 1 + settings.flicker * (Math.random() - 0.5);
    }
}

/**
 * The rogue, which carries a torch, and walks around the dungeon (but not into its walls).
 */
class Rogue extends Game.Container {
    torch: Torch;
    protected _sprite: Game.Sprite;
    protected _keys = new Game.Keyboard({
        left: ["ArrowLeft", "KeyA"],
        right: ["ArrowRight", "KeyD"],
        up: ["ArrowUp", "KeyW"],
        down: ["ArrowDown", "KeyS"],
    });
    protected _facing: "left" | "right" = "right";
    protected _animation = "";

    static readonly SPEED = 110; // pixels per second
    static readonly HALF_SIZE = 9; // of the box that's kept off the walls
    private readonly velocity = new Velocity({
        speed: Rogue.SPEED,
        deceleration: Rogue.SPEED ** 2 / (2 * 7), // brake over seven pixels
    });

    constructor(x: number, y: number) {
        super({ x, y });

        this._sprite = new Game.Sprite({
            image: Game.Preload.get("rogue"),
            frameWidth: 32,
            frameHeight: 32,
            interval: 0.12,
            animations: {
                idle_left: [50, 51, 52, 53, 54, 55, 56, 57, 58, 59],
                idle_right: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
                walk_left: [70, 71, 72, 73, 74, 75, 76, 77, 78, 79],
                walk_right: [20, 21, 22, 23, 24, 25, 26, 27, 28, 29],
            },
        });
        this.torch = new Torch(0, 0, 1, 1);
        this.addChild(this._sprite, this.torch);
        this.logicEnabled = true;
        this._play("idle");
    }

    override logic(deltaTime: number) {
        super.logic(deltaTime);

        const keys = this._keys;
        const { x, y } = this.velocity.update(
            Number(keys.isHeld("right")) - Number(keys.isHeld("left")),
            Number(keys.isHeld("down")) - Number(keys.isHeld("up")),
            deltaTime,
        );

        // each way on its own, so that it slides along a wall
        if (x && this._fits(this.x + x, this.y)) this.x += x;
        if (y && this._fits(this.x, this.y + y)) this.y += y;

        // Animate the movement that made it past the walls, including the glide.
        if (!this.deltaX && !this.deltaY) {
            this.velocity.stop();
            this._play("idle");
            return;
        }

        if (this.deltaX) {
            this._facing = this.deltaX < 0 ? "left" : "right";
        }
        this._play("walk");
    }

    /**
     * If it fits at a position (its box isn't in a wall).
     */
    protected _fits(x: number, y: number) {
        const half = Rogue.HALF_SIZE;

        return (
            !isWall(x - half, y - half) &&
            !isWall(x + half, y - half) &&
            !isWall(x - half, y + half) &&
            !isWall(x + half, y + half)
        );
    }

    protected _play(action: "idle" | "walk") {
        const animation = `${action}_${this._facing}`;

        if (animation !== this._animation) {
            this._animation = animation;
            this._sprite.play(animation);
        }
    }
}

/**
 * A wisp: a small light that wanders around (through the walls too).
 */
class Wisp extends Game.Container {
    protected _angle = Math.random() * Math.PI * 2;
    protected _speed = 30 + Math.random() * 40;

    constructor() {
        super({
            x: Math.random() * WIDTH,
            y: Math.random() * HEIGHT,
        });

        this.addChild(
            new Game.Circle({ radius: 2, color: "#d8fbff" }),
            new Game.Light({
                radius: 40,
                color: "#4fd6ff",
                intensity: 0.8,
                falloff: 2,
            }),
        );
    }

    wander(deltaTime: number) {
        this._angle += (Math.random() - 0.5) * 6 * deltaTime;
        this.x += Math.cos(this._angle) * this._speed * deltaTime;
        this.y += Math.sin(this._angle) * this._speed * deltaTime;

        // back the other way at the edges
        if (this.x < 0 || this.x > WIDTH) {
            this._angle = Math.PI - this._angle;
            this.x = Math.min(Math.max(this.x, 0), WIDTH);
        }

        if (this.y < 0 || this.y > HEIGHT) {
            this._angle = -this._angle;
            this.y = Math.min(Math.max(this.y, 0), HEIGHT);
        }
    }
}
