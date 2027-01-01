import * as Game from "../source/index";
import { nextTask } from "./browsers";

/** An image drawn with the 2d context. */
export async function paintImage(
    width: number,
    height: number,
    paint: (ctx: CanvasRenderingContext2D) => void,
) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    paint(context(canvas));
    const image = new Image();
    image.src = canvas.toDataURL();
    await image.decode();
    return image;
}

function context(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("No 2d context.");
    return ctx;
}

const copy = document.createElement("canvas");

/** Draw the game's canvas now, and get its pixels. */
export function drawnPixels() {
    const canvas = Game.getCanvas();
    canvas.draw();
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = context(copy);
    ctx.drawImage(canvas.getHtmlCanvasElement(), 0, 0);
    return ctx.getImageData(0, 0, copy.width, copy.height);
}

/**
 * Fill a black canvas with white tiles, look at it from many places, and get the darkest value: 255 if there's never a
 * line between two tiles. In the image of the tileset, the white tile is between two black ones.
 */
export async function darkestSeam(renderer: Game.RendererType) {
    await Game.init({
        container: document.body,
        width: 64,
        height: 64,
        renderer,
        startPaused: true,
        backgroundColor: "#000",
    });
    const size = { tileWidth: 32, tileHeight: 32 };
    const tileSet = new Game.TileSet({
        name: "tiles",
        image: "tiles.png",
        ...size,
        count: 3,
        columns: 3,
    });
    const image = await paintImage(96, 32, (ctx) => {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, 96, 32);
        ctx.fillStyle = "#fff";
        ctx.fillRect(32, 0, 32, 32);
    });
    const map = new Game.TileMap({
        columns: 6,
        lines: 6,
        ...size,
        tileSets: [{ first: 1, tileSet }],
        layers: [{ name: "ground", data: Array(36).fill(2) }],
    });
    const canvas = Game.getCanvas();
    const camera = new Game.Camera({ width: 64, height: 64 });
    canvas.camera = camera;
    canvas.addChild(
        new Game.TileLayer({
            map,
            layer: "ground",
            images: [await Game.prepareTileSet(tileSet, image)],
        }),
    );

    let darkest = 255;
    for (const zoom of [0.73, 1, 1.1, 1.5, 2.2]) {
        camera.zoom = zoom;
        for (let step = 0; step < 40; step++) {
            camera.x = camera.y = 80 + step * 0.137;
            await nextTask();
            for (const value of drawnPixels().data)
                darkest = Math.min(darkest, value);
        }
    }
    return darkest;
}
