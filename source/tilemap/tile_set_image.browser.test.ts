import { expect, test } from "vitest";
import { paintImage } from "../../tests/tile_seams";
import { prepareTileSet, TileSet } from "../index";

const tiles = new TileSet({
    name: "two",
    image: "two.png",
    tileWidth: 32,
    tileHeight: 32,
    columns: 2,
    count: 2,
});

test("the image can be displayed smaller than the tileset", async () => {
    const image = await paintImage(64, 32, (ctx) => ctx.fillRect(0, 0, 64, 32));
    image.width = 32;
    image.height = 16;
    expect(image.naturalWidth).toBe(64);
    const prepared = await prepareTileSet(tiles, image);
    expect(prepared.tileSet).toBe(tiles);
    if (prepared.image instanceof ImageBitmap) prepared.image.close();
});

test.each([
    [32, 32],
    [64, 16],
])(
    "stretching a %d × %d image doesn't supply missing pixels",
    async (width, height) => {
        const image = await paintImage(width, height, (ctx) =>
            ctx.fillRect(0, 0, width, height),
        );
        image.width = 64;
        image.height = 32;
        await expect(prepareTileSet(tiles, image)).rejects.toThrow(
            `${width}×${height} pixels`,
        );
    },
);
