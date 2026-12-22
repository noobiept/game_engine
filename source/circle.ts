import { Element, ElementArgs } from "./element.js";
import type { Renderer } from "./renderer/renderer.js";
import * as Vector from "./vector.js";
import * as Transform from "./transform.js";

// number of sides of the polygon used as the circle's shape in the collision detection
const COLLISION_SIDES = 16;

// the points of that polygon around a circle of radius 1 (calculated once)
const UNIT_POLYGON: Vector.Vector[] = [];

for (let a = 0; a < COLLISION_SIDES; a++) {
    const theta = (a / COLLISION_SIDES) * 2 * Math.PI;

    UNIT_POLYGON.push({ x: Math.cos(theta), y: Math.sin(theta) });
}

export interface CircleArgs extends ElementArgs {
    radius: number;
    color: string;
}

/**
 * For the collision detection (and the mouse events), the circle is a 16 sided polygon (it's within 2% of the circle's radius).
 *
 * Basic Usage:
 *
 *     const circle = new Game.Circle({
 *             x: 10,
 *             y: 10,
 *             radius: 5,
 *             color: 'blue'
 *         });
 *     Game.addElement( circle );
 *
 * Examples -- `basic_example`, `clone`, `custom_element`, `tower_defense`
 */
export class Circle extends Element {
    color: string;
    protected _radius: number;

    constructor(args: CircleArgs) {
        super(args);

        this._radius = args.radius;
        this._width = this._height = args.radius * 2;
        this._half_width = this._half_height = args.radius;
        this.color = args.color;
    }

    set radius(value: number) {
        this._radius = value;
        this._width = this._height = value * 2;
        this._half_width = this._half_height = value;
        this._shapeChanged();
    }

    get radius() {
        return this._radius;
    }

    /** @internal */
    override _collisionCenter() {
        // A transformed circle stays centered. A subclass can supply a different polygon.
        return this.updateVertices === Circle.prototype.updateVertices
            ? this._originOnCanvas()
            : super._collisionCenter();
    }

    /**
     * Calculate the vertices of this element (a polygon close to the circle, an ellipse when it's scaled differently in
     * x and y).
     *
     * @param parent The transform of its container, from the canvas.
     */
    override updateVertices(
        parent: Readonly<Transform.Matrix> = Transform.IDENTITY,
    ) {
        const matrix = this._transformIn(parent);
        const radius = this._radius;
        const vertices = [];

        for (let a = 0; a < COLLISION_SIDES; a++) {
            vertices.push(
                Transform.apply(
                    matrix,
                    UNIT_POLYGON[a].x * radius,
                    UNIT_POLYGON[a].y * radius,
                ),
            );
        }

        this.vertices = vertices;
    }

    /** @internal */
    override _drawnBounds(
        parent: Readonly<Transform.Matrix> = Transform.IDENTITY,
    ) {
        if (
            this.updateVertices !== Circle.prototype.updateVertices ||
            this.toAxisAligned !== Circle.prototype.toAxisAligned
        )
            return super._drawnBounds(parent);
        // Bound the actual ellipse, including the parts between the vertices of the collision polygon.
        const { a, b, c, d, e, f } = this._drawnTransform(parent);
        const w = this._radius * Math.hypot(a, c);
        const h = this._radius * Math.hypot(b, d);
        return { minX: e - w, minY: f - h, maxX: e + w, maxY: f + h };
    }

    drawElement(renderer: Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        renderer.fillCircle(0, 0, this._radius, this.color);
        renderer.restore();
    }

    clone() {
        const element = new Circle({
            x: this.x,
            y: this.y,
            radius: this._radius,
            color: this.color,
        });
        this._copyPropertiesTo(element);

        return element;
    }
}
