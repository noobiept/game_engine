import { Game } from "../shared";
import { COLUMNS, HEIGHT, ROWS, TILE, WIDTH } from "./world";

// The field: `p` is the path that the monsters walk (from the left edge to the right one), `.` the grass where the
// gems go, and `r` rocks (nothing goes there).
const MAP = [
    "....................",
    "..r..........r......",
    "pppppp..............",
    ".....p.......r......",
    ".r...p....pppppppp..",
    ".....p....p......p..",
    "..r..p....p..r...p..",
    ".....pppppp......p.r",
    "...r.............p..",
    "..pppppppppp.....p..",
    "..p........p.....p..",
    "..p...r....ppppppp..",
    "..p.............r...",
    "..pppppppppppppppppp",
    "....r...............",
];

export const SPAWN = { column: 0, line: 2 };
export const EXIT = { column: COLUMNS - 1, line: 13 };

const PATH = Game.PathFinding.breadthFirstSearch(
    MAP.map((row) => Array.from(row, (tile) => (tile === "p" ? 1 : 0))),
    EXIT,
    { passable: 1, blocked: 0 },
);

/**
 * The next tile of the path, from a tile of it (the same one at the exit).
 */
export function nextTile(column: number, line: number) {
    const next = PATH[line]?.[column];

    if (next === null || next === undefined) {
        throw new Error(`The tile ${column}x${line} isn't on the path.`);
    }

    return next;
}

/**
 * If a gem can be placed on a tile (on the grass).
 */
export function isBuildable(column: number, line: number) {
    return MAP[line]?.[column] === ".";
}

/**
 * Random numbers from a seed (the same field each time).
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
 * The field, drawn once with the 2d context (a `Drawing2D`, which WebGPU keeps as a texture). It has no shape.
 */
export class Field extends Game.Element {
    protected _drawing = new Game.Drawing2D((ctx) => this._drawField(ctx));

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
        return new Field();
    }

    protected _drawField(ctx: CanvasRenderingContext2D) {
        const random = seededRandom(24);
        const shade = (base: number[], spread: number) => {
            const change = (random() - 0.5) * spread;

            return `rgb(${base.map((value) => Math.round(value + change)).join(", ")})`;
        };

        for (let line = 0; line < ROWS; line++) {
            for (let column = 0; column < COLUMNS; column++) {
                const x = column * TILE;
                const y = line * TILE;
                const tile = MAP[line][column];

                if (tile === "p") {
                    // trodden earth, with pebbles
                    ctx.fillStyle = shade([150, 118, 84], 16);
                    ctx.fillRect(x, y, TILE, TILE);

                    for (let pebble = 0; pebble < 3; pebble++) {
                        ctx.fillStyle = shade([118, 104, 92], 30);
                        ctx.beginPath();
                        ctx.arc(
                            x + 4 + random() * (TILE - 8),
                            y + 4 + random() * (TILE - 8),
                            1 + random() * 1.5,
                            0,
                            Math.PI * 2,
                        );
                        ctx.fill();
                    }
                } else {
                    // grass, with tufts
                    ctx.fillStyle = shade([58, 112, 62], 18);
                    ctx.fillRect(x, y, TILE, TILE);
                    ctx.strokeStyle = shade([84, 148, 80], 30);
                    ctx.lineWidth = 1;

                    for (let tuft = 0; tuft < 3; tuft++) {
                        const tuftX = x + 4 + random() * (TILE - 8);
                        const tuftY = y + 8 + random() * (TILE - 12);

                        ctx.beginPath();
                        ctx.moveTo(tuftX - 2, tuftY - 4);
                        ctx.lineTo(tuftX, tuftY);
                        ctx.lineTo(tuftX + 2, tuftY - 5);
                        ctx.stroke();
                    }

                    if (tile === "r") {
                        ctx.fillStyle = shade([120, 122, 132], 20);
                        ctx.beginPath();
                        ctx.ellipse(
                            x + TILE / 2,
                            y + TILE / 2 + 2,
                            11,
                            8,
                            random(),
                            0,
                            Math.PI * 2,
                        );
                        ctx.fill();
                        ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
                        ctx.beginPath();
                        ctx.ellipse(
                            x + TILE / 2 - 3,
                            y + TILE / 2 - 1,
                            5,
                            3,
                            0,
                            0,
                            Math.PI * 2,
                        );
                        ctx.fill();
                    }
                }
            }
        }
    }
}
