import { describe, expect, test } from "vitest";
import { QuadBatch, quadIndices, VERTEX_SIZE } from "./quad_batch";

const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/**
 * The vertices of a batch's quads, as objects.
 */
function vertices(batch: QuadBatch<unknown>) {
    const floats = new Float32Array(batch.data, 0, batch.byteLength / 4);
    const uints = new Uint32Array(batch.data, 0, batch.byteLength / 4);
    const all = [];

    for (let index = 0; index < floats.length; index += VERTEX_SIZE / 4) {
        all.push({
            x: floats[index],
            y: floats[index + 1],
            u: floats[index + 2],
            v: floats[index + 3],
            color: uints[index + 4],
            localX: floats[index + 5],
            localY: floats[index + 6],
            circle: uints[index + 7],
        });
    }

    return all;
}

describe("QuadBatch", function () {
    test("a quad's 4 corners go clockwise from the top-left, with their texture coordinates and color", function () {
        const batch = new QuadBatch<string>();

        batch.add("image", IDENTITY, 10, 20, 30, 40, 0.1, 0.2, 0.3, 0.4, 7);

        expect(batch.quadCount).toBe(1);
        expect(batch.byteLength).toBe(4 * VERTEX_SIZE);
        expect(vertices(batch)).toEqual([
            expect.objectContaining({ x: 10, y: 20, color: 7, circle: 0 }),
            expect.objectContaining({ x: 40, y: 20, color: 7, circle: 0 }),
            expect.objectContaining({ x: 40, y: 60, color: 7, circle: 0 }),
            expect.objectContaining({ x: 10, y: 60, color: 7, circle: 0 }),
        ]);
        expect(vertices(batch).map((vertex) => [vertex.u, vertex.v])).toEqual(
            [
                [0.1, 0.2],
                [0.3, 0.2],
                [0.3, 0.4],
                [0.1, 0.4],
            ].map(([u, v]) => [Math.fround(u), Math.fround(v)]),
        );
    });

    test("the corners are placed with the coordinate system (moved, scaled and turned)", function () {
        const batch = new QuadBatch<string>();

        // turned a quarter clockwise, twice as big, and moved to (100, 50)
        batch.add(
            "image",
            { a: 0, b: 2, c: -2, d: 0, e: 100, f: 50 },
            0,
            0,
            10,
            5,
            0,
            0,
            1,
            1,
            0,
        );

        expect(vertices(batch).map((vertex) => [vertex.x, vertex.y])).toEqual([
            [100, 50],
            [100, 70],
            [90, 70],
            [90, 50],
        ]);
    });

    test("a circle's corners say where they are in it, and that it's a circle", function () {
        const batch = new QuadBatch<string>();

        batch.add("white", IDENTITY, 0, 0, 10, 10, 0, 0, 1, 1, 0, 1.5);

        expect(
            vertices(batch).map((vertex) => [
                vertex.localX,
                vertex.localY,
                vertex.circle,
            ]),
        ).toEqual([
            [-1.5, -1.5, 1],
            [1.5, -1.5, 1],
            [1.5, 1.5, 1],
            [-1.5, 1.5, 1],
        ]);
    });

    test("the quads in a row with the same texture are one draw, and it grows past its first size", function () {
        const batch = new QuadBatch<string>(2);
        const add = (texture: string) =>
            batch.add(texture, IDENTITY, 0, 0, 1, 1, 0, 0, 1, 1, 0);

        add("a");
        add("a");
        add("b");
        add("a");
        add("a");

        expect(batch.quadCount).toBe(5);
        expect(batch.draws).toEqual([
            { texture: "a", firstQuad: 0, quadCount: 2 },
            { texture: "b", firstQuad: 2, quadCount: 1 },
            { texture: "a", firstQuad: 3, quadCount: 2 },
        ]);
        expect(vertices(batch)[0]).toEqual(
            expect.objectContaining({ x: 0, y: 0 }),
        ); // kept when it grew

        batch.clear();
        expect(batch.quadCount).toBe(0);
        expect(batch.draws).toEqual([]);
    });

    test("each quad is two triangles", function () {
        expect(Array.from(quadIndices(2))).toEqual([
            0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7,
        ]);
    });
});
