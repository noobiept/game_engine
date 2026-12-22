import { Game } from "../shared";
import { FLOOR, HEIGHT, WIDTH } from "./combat";

// Where the city meets the water, and the end of the floor.
const HORIZON = 351;
const RAILING = 411.7;

/**
 * How close a line of the floor is: 0 at the horizon, 1 where the fighters stand and more in front of them (see
 * `Element.parallax`). It grows evenly down the picture, so the lines between the tiles stay straight.
 */
function depthAt(y: number) {
    return (y - HORIZON) / (FLOOR - HORIZON);
}

const CITY = 0.06;
const GATE = depthAt(RAILING);
const SHORE = 0.3; // The water at the foot of the building, far below the floor.

interface Row {
    y: number;
    height: number;
    /** How close its upper and its lower edge are. */
    depth: readonly [number, number];
    /** How much of the picture it shows, if it isn't its height. */
    source?: number;
}

function slice(from: number, to: number, depth: (y: number) => number) {
    const count = Math.round((to - from) / 1.8);
    const height = (to - from) / count;
    return Array.from({ length: count }, (_, i): Row => {
        const y = from + i * height;
        return { y, height, depth: [depth(y), depth(y + height)] };
    });
}

/** From the back to the front. Each row starts where the one before it ends. */
export const rows: readonly Row[] = [
    { y: 0, height: HORIZON, depth: [CITY, CITY] },
    ...slice(
        HORIZON,
        RAILING,
        (y) => CITY + ((SHORE - CITY) * (y - HORIZON)) / (RAILING - HORIZON),
    ),
    // The end of the water goes on behind the floor, for when the camera looks up.
    { y: RAILING - 1, height: 60, depth: [SHORE, SHORE], source: 1 },
    ...slice(RAILING, HEIGHT, depthAt),
];

/** The part of the screen that a row covers. */
export function place(
    { y, height, depth: [far, near] }: Row,
    camera: Game.Camera,
) {
    const middle = (far + near) / 2;
    const left = camera.worldToScreen(0, y, middle).x;
    const top = camera.worldToScreen(0, y, far).y;
    return {
        x: left,
        y: top,
        width: camera.worldToScreen(WIDTH, y, middle).x - left,
        height: camera.worldToScreen(0, y + height, near).y - top,
    };
}

/** The city, the water and the wet floor, from one picture. */
class Scenery extends Game.Element {
    override parallax = 0; // Each row follows the camera on its own.

    constructor(
        private readonly image: HTMLImageElement,
        private readonly camera: Game.Camera,
    ) {
        super({ x: 0, y: 0 });
    }

    override drawElement(r: Game.Renderer) {
        const { image, camera } = this;
        const scale = image.height / HEIGHT;
        for (const row of rows) {
            const { x, y, width, height } = place(row, camera);
            const source = row.source ?? row.height;
            // A bit of the next row, which covers it, so that no seam shines through between them.
            const more = row.source ? 0 : Math.min(1, HEIGHT - row.y - source);
            r.drawImage(
                image,
                0,
                row.y * scale,
                image.width,
                (source + more) * scale,
                x,
                y,
                width,
                height * (1 + more / source),
            );
        }
    }

    override clone() {
        return new Scenery(this.image, this.camera);
    }
}

// Where they are in the picture of the gate.
const lanterns = [
    [50, 208],
    [80, 219],
    [106, 228],
    [854, 229],
    [880, 218],
    [909, 204],
];

/** The rooftop behind the fighters, and its lights. */
export function createStage(images: Game.Preload, camera: Game.Camera) {
    const gate = new Game.Bitmap({ image: images.requireImage("gate") });
    gate.scaleX = gate.scaleY = WIDTH / gate.width;
    gate.x = WIDTH / 2;
    gate.y = (gate.height * gate.scaleY) / 2;
    const sun = new Game.Light({
        x: 477,
        y: 190,
        radius: 330,
        color: "#ff9a4d",
        intensity: 0.75,
    });
    sun.parallax = CITY;
    const lights = lanterns.map(
        ([x, y]) => new Game.Light({ x, y, radius: 130, color: "#ff7a3c" }),
    );
    for (const element of [gate, ...lights]) element.parallax = GATE;
    return {
        elements: [
            new Scenery(images.requireImage("rooftop"), camera),
            gate,
            sun,
            ...lights,
        ],
        /** The lanterns flicker, each in its own rhythm. */
        flicker(tick: number) {
            for (const [i, light] of lights.entries()) {
                light.intensity =
                    1.1 +
                    0.13 * Math.sin(tick * 0.11 + (i + 1) * 2.1) +
                    0.08 * Math.sin(tick * 0.29 + (i + 1) * 5.3);
            }
        },
    };
}
