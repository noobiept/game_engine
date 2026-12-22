// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { FLOOR, HEIGHT, WIDTH } from "../examples/iron_clash/combat";
import { place, rows } from "../examples/iron_clash/stage";
import { Camera } from "./camera";

const views = [1, 1.12, 1.3, 1.7].flatMap((zoom) =>
    [
        [WIDTH / 2, HEIGHT / 2],
        [0, 0],
        [WIDTH, 0],
        [0, HEIGHT],
        [WIDTH, HEIGHT],
        [300, 250],
    ].map(([x, y]) => ({ x, y, zoom })),
);

function look(view: (typeof views)[number]) {
    const camera = new Camera({
        width: WIDTH,
        height: HEIGHT,
        bounds: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
    });
    Object.assign(camera, view);
    camera.update(0);
    return camera;
}

describe("the depth of Iron Clash's stage", () => {
    test.each(views)("the floor stays under the feet at %o", (view) => {
        const camera = look(view);
        const row = [...rows].reverse().find(({ y }) => y <= FLOOR);
        if (!row) throw new Error("There's no floor under the fighters.");
        const area = place(row, camera);
        for (const x of [200, 480, 760]) {
            const feet = camera.worldToScreen(x, FLOOR);
            const y = area.y + ((FLOOR - row.y) / row.height) * area.height;
            expect(
                Math.abs(area.x + (x / WIDTH) * area.width - feet.x),
            ).toBeLessThan(2);
            expect(Math.abs(y - feet.y)).toBeLessThan(0.5);
        }
    });

    test.each(views)("there's never a gap at %o", (view) => {
        const camera = look(view);
        let bottom = 0;
        for (const row of rows) {
            const area = place(row, camera);
            expect(area.x).toBeLessThan(0.01);
            expect(area.x + area.width).toBeGreaterThan(WIDTH - 0.01);
            expect(area.y).toBeLessThan(bottom + 0.01);
            bottom = area.y + area.height;
        }
        expect(bottom).toBeGreaterThan(HEIGHT - 0.01);
    });
});
