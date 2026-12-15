/**
 * The bytes of a vertex: its position on the canvas (2 floats, in pixels), its texture coordinates (2 floats), its
 * color (4 bytes, premultiplied by its alpha), its position in a circle (2 floats, 1 is the edge), and the inner radius
 * relative to the outer one (one float, negative for a rectangle).
 */
export const VERTEX_SIZE = 32;

const VERTEX_VALUES = VERTEX_SIZE / 4;
const QUAD_VALUES = VERTEX_VALUES * 4;

/**
 * A coordinate system, like the 2d context's: a point (x, y) is at (a * x + c * y + e, b * x + d * y + f).
 */
export interface Transform {
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    f: number;
}

/**
 * A run of quads, one after the other, that use the same texture (one draw call).
 */
export interface QuadDraw<Texture> {
    texture: Texture;
    firstQuad: number;
    quadCount: number;
}

/**
 * The quads drawn in a frame: their vertices (4 each, from the top-left corner, clockwise), in the order they're
 * drawn, and the runs of quads with the same texture.
 */
export class QuadBatch<Texture> {
    data: ArrayBuffer;
    quadCount = 0;
    readonly draws: QuadDraw<Texture>[] = [];

    protected _floats: Float32Array;
    protected _uints: Uint32Array;

    constructor(capacity = 256) {
        this.data = new ArrayBuffer(capacity * QUAD_VALUES * 4);
        this._floats = new Float32Array(this.data);
        this._uints = new Uint32Array(this.data);
    }

    /**
     * @return The bytes of the quads' vertices.
     */
    get byteLength() {
        return this.quadCount * QUAD_VALUES * 4;
    }

    /**
     * Take out all the quads, for a new frame.
     */
    clear() {
        this.quadCount = 0;
        this.draws.length = 0;
    }

    /**
     * Add a quad: the rectangle (x, y, width, height) in the given coordinate system, with the part of the texture
     * between (u0, v0) and (u1, v1).
     *
     * @param color A packed color (see `packColor()`).
     * @param circle For a circle, where the quad's edges are in it (`1` is the circle's edge, so a bit more than that
     *               to fit its smooth edge). `0` for any other quad.
     * @param innerRadius The fraction of the radius left empty at the center of a ring.
     */
    add(
        texture: Texture,
        transform: Transform,
        x: number,
        y: number,
        width: number,
        height: number,
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        color: number,
        circle = 0,
        innerRadius = 0,
    ) {
        if ((this.quadCount + 1) * QUAD_VALUES * 4 > this.data.byteLength) {
            this._grow();
        }

        const last = this.draws[this.draws.length - 1];

        if (last !== undefined && last.texture === texture) {
            last.quadCount++;
        } else {
            this.draws.push({
                texture,
                firstQuad: this.quadCount,
                quadCount: 1,
            });
        }

        const right = x + width;
        const bottom = y + height;
        const inner = circle > 0 ? innerRadius : -1;
        let index = this.quadCount * QUAD_VALUES;

        // prettier-ignore
        {
            this._vertex(index, transform, x, y, u0, v0, color, -circle, -circle, inner);
            index += VERTEX_VALUES;
            this._vertex(index, transform, right, y, u1, v0, color, circle, -circle, inner);
            index += VERTEX_VALUES;
            this._vertex(index, transform, right, bottom, u1, v1, color, circle, circle, inner);
            index += VERTEX_VALUES;
            this._vertex(index, transform, x, bottom, u0, v1, color, -circle, circle, inner);
        }

        this.quadCount++;
    }

    protected _vertex(
        index: number,
        transform: Transform,
        x: number,
        y: number,
        u: number,
        v: number,
        color: number,
        localX: number,
        localY: number,
        inner: number,
    ) {
        const floats = this._floats;

        floats[index] = transform.a * x + transform.c * y + transform.e;
        floats[index + 1] = transform.b * x + transform.d * y + transform.f;
        floats[index + 2] = u;
        floats[index + 3] = v;
        this._uints[index + 4] = color;
        floats[index + 5] = localX;
        floats[index + 6] = localY;
        floats[index + 7] = inner;
    }

    /**
     * Double the room for the quads, keeping the ones there.
     */
    protected _grow() {
        const data = new ArrayBuffer(this.data.byteLength * 2);

        new Uint8Array(data).set(new Uint8Array(this.data));
        this.data = data;
        this._floats = new Float32Array(data);
        this._uints = new Uint32Array(data);
    }
}

/**
 * The indices of the quads' two triangles (top-left, top-right, bottom-right, then top-left, bottom-right,
 * bottom-left), for the given number of quads.
 */
export function quadIndices(quadCount: number) {
    const indices = new Uint32Array(quadCount * 6);

    for (let quad = 0; quad < quadCount; quad++) {
        const vertex = quad * 4;
        const index = quad * 6;

        indices[index] = vertex;
        indices[index + 1] = vertex + 1;
        indices[index + 2] = vertex + 2;
        indices[index + 3] = vertex;
        indices[index + 4] = vertex + 2;
        indices[index + 5] = vertex + 3;
    }

    return indices;
}
