import type { Vector } from "./vector.js";

/**
 * A 2d transform (a matrix), like the canvas' 2d context's (`DOMMatrix`'s `a` to `f`): it takes a point `(x, y)` to
 * `(a * x + c * y + e, b * x + d * y + f)`.
 */
export interface Matrix {
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    f: number;
}

/**
 * The transform that changes nothing (of the canvas, for the elements that aren't in a container).
 */
export const IDENTITY: Readonly<Matrix> = Object.freeze({
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: 0,
    f: 0,
});

/**
 * The transform of an element in its parent (a container, or the canvas), as it's drawn: moved to its position, turned,
 * and scaled along its own sides.
 *
 * @param parent The parent's transform (from the canvas).
 */
export function compose(
    parent: Readonly<Matrix>,
    x: number,
    y: number,
    rotation: number,
    scaleX: number,
    scaleY: number,
): Matrix {
    const cos = rotation === 0 ? 1 : Math.cos(rotation);
    const sin = rotation === 0 ? 0 : Math.sin(rotation);

    // turned, after it's scaled
    const a = cos * scaleX;
    const b = sin * scaleX;
    const c = -sin * scaleY;
    const d = cos * scaleY;

    return {
        a: parent.a * a + parent.c * b,
        b: parent.b * a + parent.d * b,
        c: parent.a * c + parent.c * d,
        d: parent.b * c + parent.d * d,
        e: parent.a * x + parent.c * y + parent.e,
        f: parent.b * x + parent.d * y + parent.f,
    };
}

/**
 * Where a point goes with a transform.
 */
export function apply(matrix: Readonly<Matrix>, x: number, y: number): Vector {
    return {
        x: matrix.a * x + matrix.c * y + matrix.e,
        y: matrix.b * x + matrix.d * y + matrix.f,
    };
}
