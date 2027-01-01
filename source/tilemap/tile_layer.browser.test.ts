import { afterEach, expect, test } from "vitest";
import { needRenderer, RENDERERS } from "../../tests/browsers";
import { darkestSeam, drawnPixels, paintImage } from "../../tests/tile_seams";
import * as Game from "../index";
import { resetGame } from "../testing";

afterEach(resetGame);

const COLORS: Record<string, string> = {
    red: "255,0,0",
    lime: "0,255,0",
    blue: "0,0,255",
    yellow: "255,255,0",
};

// Unlike Chromium, WebKit smooths the edges of images that aren't on whole pixels.
test.each(RENDERERS)("%s shows no lines between tiles", async (type) => {
    expect(await darkestSeam(type)).toBe(255);
});

/** A layer of 32 x 32 tiles, with one tile in the tileset: a color in each corner. */
async function corners(columns: number, data: number[]) {
    const size = { tileWidth: 32, tileHeight: 32 };
    const tileSet = new Game.TileSet({
        name: "corners",
        image: "corners.png",
        ...size,
        count: 1,
        columns: 1,
        margin: 3,
    });
    const image = await paintImage(38, 38, (ctx) => {
        ["red", "lime", "blue", "yellow"].forEach((color, index) => {
            ctx.fillStyle = color;
            ctx.fillRect(3 + (index % 2) * 16, 3 + (index >> 1) * 16, 16, 16);
        });
    });
    return new Game.TileLayer({
        map: new Game.TileMap({
            columns,
            lines: data.length / columns,
            ...size,
            tileSets: [{ first: 1, tileSet }],
            layers: [{ name: "ground", data }],
        }),
        layer: "ground",
        images: [await Game.prepareTileSet(tileSet, image)],
    });
}

test.each(RENDERERS)("%s mirrors and turns tiles like Tiled", async (type) => {
    await Game.init({
        container: document.body,
        width: 256,
        height: 32,
        renderer: type,
        startPaused: true,
    });
    // the colors of the top left, top right, bottom left and bottom right corners
    const expected: [number, string[]][] = [
        [0x00000001, ["red", "lime", "blue", "yellow"]],
        [0x80000001, ["lime", "red", "yellow", "blue"]],
        [0x40000001, ["blue", "yellow", "red", "lime"]],
        [0xc0000001, ["yellow", "blue", "lime", "red"]],
        [0x20000001, ["red", "blue", "lime", "yellow"]],
        [0xa0000001, ["blue", "red", "yellow", "lime"]], // a quarter turn clockwise
        [0x60000001, ["lime", "yellow", "red", "blue"]], // and the other way
        [0xe0000001, ["yellow", "lime", "blue", "red"]],
    ];
    Game.addElement(
        await corners(
            8,
            expected.map(([number]) => number),
        ),
    );
    const { data } = drawnPixels();
    const colorAt = (x: number, y: number) =>
        data.slice((y * 256 + x) * 4, (y * 256 + x) * 4 + 3).join();

    expected.forEach(([, colors], column) => {
        const x = column * 32;
        // right at the corners, so that a tile that's a pixel off fails
        expect(
            [
                colorAt(x, 0),
                colorAt(x + 31, 0),
                colorAt(x, 31),
                colorAt(x + 31, 31),
            ],
            `column ${column}`,
        ).toEqual(colors.map((color) => COLORS[color]));
    });
});

test("a layer takes the same number of draw calls at any size", async () => {
    needRenderer("webgpu");
    await Game.init({
        container: document.body,
        width: 320,
        height: 180,
        renderer: "webgpu",
        startPaused: true,
        collectStats: true,
    });
    const canvas = Game.getCanvas();
    const calls = [];
    for (const size of [2, 200]) {
        const layer = await corners(size, Array(size * size).fill(1));
        canvas.addChild(layer);
        canvas.draw();
        calls.push(canvas.getRenderer().stats?.drawCalls);
        canvas.removeChild(layer);
    }
    expect(calls[0]).toBeGreaterThan(0);
    expect(calls[1]).toBe(calls[0]);
});
