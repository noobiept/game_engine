import { describe, expect, test } from "vitest";
import { Circle } from "./circle";
import * as Transform from "./transform";

function makeCircle(x: number, y: number, radius = 10) {
    const circle = new Circle({
        x,
        y,
        radius,
        color: "blue",
        category: 1,
        collidesWith: 2,
    });
    circle.updateVertices();

    return circle;
}

describe("Circle", function () {
    test("collides as a circle, not as its bounding square", function () {
        // the bounding squares overlap on the diagonal, but the circles don't (25.5 apart, the radii add up to 20)
        expect(makeCircle(0, 0).checkCollision(makeCircle(18, 18))).toBe(false);

        expect(makeCircle(0, 0).checkCollision(makeCircle(19, 0))).toBe(true);
        expect(makeCircle(0, 0).checkCollision(makeCircle(13, 13))).toBe(true);
    });

    test("its polygon has 16 points around the circle (scaled and rotated like the element)", function () {
        const circle = new Circle({ x: 30, y: 20, radius: 10, color: "blue" });

        circle.scaleX = 2;
        circle.rotation = 0.5;
        circle.updateVertices(
            Transform.compose(Transform.IDENTITY, 5, 5, 0, 1, 1),
        );

        // the formula it had before the points were calculated once
        const expected: { x: number; y: number }[] = [];

        for (let a = 0; a < 16; a++) {
            const theta = (a / 16) * 2 * Math.PI;
            const pointX = Math.cos(theta) * 20;
            const pointY = Math.sin(theta) * 10;

            expected.push({
                x: 35 + pointX * Math.cos(0.5) - pointY * Math.sin(0.5),
                y: 25 + pointX * Math.sin(0.5) + pointY * Math.cos(0.5),
            });
        }

        expect(circle.vertices).toHaveLength(16);
        circle.vertices?.forEach((vertex, index) => {
            expect(vertex.x).toBeCloseTo(expected[index].x, 9);
            expect(vertex.y).toBeCloseTo(expected[index].y, 9);
        });
    });

    test("the mouse position is checked against the circle", function () {
        const circle = makeCircle(0, 0);

        expect(circle.intersect(9, 0)).toEqual([circle]);
        expect(circle.intersect(8, 8)).toEqual([]); // inside the bounding square, outside the circle
    });

    test("clone() keeps the collision settings", function () {
        const clone = makeCircle(0, 0).clone();

        expect(clone.category).toBe(1);
        expect(clone.collidesWith).toBe(2);
    });
});
