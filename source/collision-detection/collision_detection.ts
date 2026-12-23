import * as Vector from "../vector.js";
import { Element } from "../element.js";
import { CheckAll } from "./collision_check_all.js";
import { canQuery } from "./collision_pair.js";
import { SpatialPartition } from "./collision_spatial_partition.js";

export { CheckAll, SpatialPartition };

export interface CollisionDetectionAlgorithm {
    checkCollision(): void;
    add(element: Element): void;
    remove(element: Element): void;
    update(element: Element): void;
    clear(): void;
}

export type Vertices = { x: number; y: number }[];

export interface QueryOptions {
    /** Require nonzero categories and a matching collidesWith mask on at least one side. Defaults to false. */
    respectFilters?: boolean;
}

export interface SweepOptions extends QueryOptions {
    /** Both elements are already at the end of their travel. Keep the forward displacements and time order. */
    fromEnd?: boolean;
}

export interface SweepAllOptions<T extends Element> extends SweepOptions {
    /** Each target's travel in world pixels over this same step. Targets are stationary by default. */
    targetDisplacement?: (target: T) => Vector.Vector;
}

/** The first hit on a target during a sweep or a raycast. */
export interface CastHit<T extends Element> {
    target: T;
    /** Time along the path, from 0 to 1. */
    fraction: number;
    /** World position of the moving element's origin, or the point on the ray. */
    point: Vector.Vector;
}

let COLLISION: CollisionDetectionAlgorithm | null = null;

function getCollision() {
    if (COLLISION === null) {
        throw new Error("Collision detection has not been initialized.");
    }

    return COLLISION;
}

export function init(collision?: CollisionDetectionAlgorithm) {
    if (typeof collision === "undefined") {
        COLLISION = new CheckAll();
    } else {
        COLLISION = collision;
    }
}

/**
 * Elements added will be considered in the collision detection tests.
 * This is done automatically when an element is added to a canvas (directly or through containers).
 * Throws if the collision detection wasn't initialized (with `Game.init()`).
 */
export function addElement(element: Element) {
    getCollision().add(element);
}

/**
 * Remove an element from being considered in the collision detection.
 * This is done automatically when an element is taken out of a canvas.
 */
export function removeElement(element: Element) {
    // without the collision detection, there's nothing to remove it from
    COLLISION?.remove(element);
}

/**
 * When an element changes its position, category or collidesWith, need to update the collision detection data
 * structure. Elements that aren't part of the collision detection are ignored.
 */
export function updateElement(element: Element) {
    COLLISION?.update(element);
}

/**
 * Look for collisions between the elements.
 */
export function checkCollision() {
    getCollision().checkCollision();
}

/**
 * Remove the collision object. The engine won't work properly after this.
 */
export function clear() {
    getCollision().clear();
    COLLISION = null;
}

/**
 * Uses the `Separating Axis Theorem` to determine if two elements have collided.
 *
 * Works for convex polygon shapes.
 */
export function polygonPolygon(one: Vertices, two: Vertices) {
    // a quick check first: the shapes can't overlap when their bounding boxes don't
    if (!boundsOverlap(one, two)) {
        return false;
    }

    const axes1 = getAxes(one);
    const axes2 = getAxes(two);

    let a;
    let axis;
    let projection1, projection2;

    // loop over the axes 1
    for (a = 0; a < axes1.length; a++) {
        axis = axes1[a];

        projection1 = projectShapeIntoAxis(one, axis);
        projection2 = projectShapeIntoAxis(two, axis);

        // no overlap between the shapes
        if (!projectionOverlaps(projection1, projection2)) {
            return false;
        }
    }

    // loop over the axes 2
    for (a = 0; a < axes2.length; a++) {
        axis = axes2[a];

        projection1 = projectShapeIntoAxis(one, axis);
        projection2 = projectShapeIntoAxis(two, axis);

        // no overlap between the shapes
        if (!projectionOverlaps(projection1, projection2)) {
            return false;
        }
    }

    // if the shape's projections overlap for all the axes, then they are intersecting
    return true;
}

/**
 * Uses the `Separating Axis Theorem` to determine if two elements have collided.
 * Checks a list of vertices against another list of vertices (for example for comparing containers, which can have several elements).
 *
 * Works for convex polygon shapes.
 */
export function polygonPolygonList(list1: Vertices[], list2: Vertices[]) {
    for (let a = list1.length - 1; a >= 0; a--) {
        const one = list1[a];

        for (let b = list2.length - 1; b >= 0; b--) {
            const two = list2[b];

            const collided = polygonPolygon(one, two);

            if (collided) {
                return true;
            }
        }
    }

    return false;
}

const STATIONARY = { x: 0, y: 0 };

/**
 * First contact as two elements travel from their current positions by the given displacements in world pixels.
 * Their rotations and scales stay fixed. Use separate sweeps for the parts of a path on either side of a teleport.
 * Pass `{ fromEnd: true }` if both elements have already moved by those displacements.
 * Like `Element.overlaps()`, this works on detached shapes and containers, and dispatches no events.
 *
 * @returns A fraction from 0 (already touching) to 1 (touching at the end), or null for a miss.
 *
 *     const time = Game.CollisionDetection.sweep(shot, { x: 20, y: 0 }, target);
 *     if (time !== null) shot.x += time * 20;
 */
export function sweep(
    one: Element,
    displacement: Vector.Vector,
    two: Element,
    otherDisplacement: Vector.Vector = STATIONARY,
    options?: SweepOptions,
): number | null {
    if (!canQuery(one, two, options?.respectFilters)) return null;
    const relative = validMotion(
        Vector.subtract(displacement, otherDisplacement),
    );
    return firstContact(
        polygons(one),
        polygons(two),
        relative,
        options?.fromEnd,
    );
}

/**
 * Sweep against a collection of targets, including detached hitboxes. Each live target appears once, in travel
 * order. Equal fractions keep the input order. No events are dispatched and no positions are changed.
 * Keep a hit history across steps in the game if a projectile should damage each target only once.
 */
export function sweepAll<T extends Element>(
    source: Element,
    displacement: Vector.Vector,
    targets: Iterable<T>,
    options?: SweepAllOptions<T>,
): CastHit<T>[] {
    const hits: CastHit<T>[] = [];
    if (source._destroyed) return hits;
    validMotion(displacement);
    const first = polygons(source);
    if (!first?.length) return hits;
    const origin = source.getWorldOrigin();
    const fromEnd = options?.fromEnd ?? false;
    for (const target of unique(targets)) {
        if (
            target === source ||
            !canQuery(source, target, options?.respectFilters)
        )
            continue;
        const relative = options?.targetDisplacement
            ? validMotion(
                  Vector.subtract(
                      displacement,
                      options.targetDisplacement(target),
                  ),
              )
            : displacement;
        const fraction = firstContact(
            first,
            polygons(target),
            relative,
            fromEnd,
        );
        if (fraction !== null) {
            const point = along(
                origin,
                displacement,
                fromEnd ? fraction - 1 : fraction,
            );
            hits.push({ target, fraction, point });
        }
    }
    return hits.sort((a, b) => a.fraction - b.fraction);
}

/**
 * Cast a finite line segment between two world positions. Return the nearest hit, or null.
 * Starting on or inside a target counts at fraction 0. The first target wins a tie.
 * Pass the targets the ray can hit, such as a set of active enemies.
 */
export function raycast<T extends Element>(
    start: Vector.Vector,
    end: Vector.Vector,
    targets: Iterable<T>,
): CastHit<T> | null {
    const motion = validMotion(Vector.subtract(end, start));
    const ray = [[start]];
    let nearest: CastHit<T> | null = null;
    for (const target of targets) {
        if (target._destroyed) continue;
        const fraction = firstContact(ray, polygons(target), motion);
        if (fraction === null || (nearest && fraction >= nearest.fraction))
            continue;
        nearest = { target, fraction, point: along(start, motion, fraction) };
        if (fraction === 0) break;
    }
    return nearest;
}

/**
 * Find live targets overlapping an area such as a blast circle, in input order. Uses the same shapes
 * and optional filters as overlaps(). Skips the area itself and returns each target once.
 */
export function queryArea<T extends Element>(
    area: Element,
    targets: Iterable<T>,
    options?: QueryOptions,
): T[] {
    const result: T[] = [];
    if (area._destroyed) return result;
    area._refreshVertices();
    for (const target of unique(targets)) {
        if (target === area || !canQuery(area, target, options?.respectFilters))
            continue;
        target._refreshVertices();
        if (area.checkCollision(target)) result.push(target);
    }
    return result;
}

function unique<T>(targets: Iterable<T>): Set<T> {
    return targets instanceof Set ? targets : new Set(targets);
}

function validMotion(motion: Vector.Vector) {
    if (!Number.isFinite(motion.x) || !Number.isFinite(motion.y)) {
        throw new RangeError("Cast displacements must be finite.");
    }
    return motion;
}

function along(origin: Vector.Vector, motion: Vector.Vector, fraction: number) {
    return {
        x: origin.x + motion.x * fraction,
        y: origin.y + motion.y * fraction,
    };
}

function polygons(element: Element) {
    element._refreshVertices();
    return element.getVertices();
}

// Work in the target's frame so only the first polygon moves.
function firstContact(
    first: Vertices[] | null,
    second: Vertices[] | null,
    relative: Vector.Vector,
    fromEnd = false,
) {
    if (!first || !second) return null;

    let earliest: number | null = null;
    for (const a of first) {
        for (const b of second) {
            const time = sweepPolygons(a, b, relative, fromEnd);
            if (time === 0) return 0;
            if (time !== null && (earliest === null || time < earliest)) {
                earliest = time;
            }
        }
    }
    return earliest;
}

// Intersect the time intervals when the projected polygons touch on each separating axis.
function sweepPolygons(
    one: Vertices,
    two: Vertices,
    motion: Vector.Vector,
    fromEnd: boolean,
) {
    if (!one.length || !two.length) return null;
    let enter = 0;
    let exit = 1;
    const poseTime = fromEnd ? 1 : 0;

    function clip(low: number, high: number, speed: number) {
        if (speed === 0) return low <= 0 && high >= 0;
        const start = poseTime + low / speed;
        const end = poseTime + high / speed;
        enter = Math.max(enter, Math.min(start, end));
        exit = Math.min(exit, Math.max(start, end));
        // Repeated fractional movement can leave an endpoint a few trillionths of a step away.
        // Allow for that in time, without enlarging stationary hitboxes.
        return enter <= exit + 1e-11;
    }

    // Reject paths whose bounding boxes never meet before projecting on the edges.
    const a = getBounds(one);
    const b = getBounds(two);
    if (
        !clip(b.minX - a.maxX, b.maxX - a.minX, motion.x) ||
        !clip(b.minY - a.maxY, b.maxY - a.minY, motion.y)
    )
        return null;

    for (const polygon of [one, two]) {
        if (polygon.length === 1) continue; // the point at the start of a ray has no edges
        for (const axis of getAxes(polygon)) {
            const first = projectShapeIntoAxis(one, axis);
            const second = projectShapeIntoAxis(two, axis);
            if (
                !clip(
                    second.min - first.max,
                    second.max - first.min,
                    Vector.dotProduct(motion, axis),
                )
            )
                return null;
        }
    }
    return Math.min(1, enter);
}

/**
 * Check if a point is colliding with a element.
 */
export function polygonPoint(vertices: Vertices, point: Vector.Vector) {
    let isInside = false;
    let minX = vertices[0].x;
    let maxX = minX;
    let minY = vertices[0].y;
    let maxY = minY;
    let a, b;

    for (a = 1; a < vertices.length; a++) {
        const vertex = vertices[a];

        minX = Math.min(vertex.x, minX);
        maxX = Math.max(vertex.x, maxX);
        minY = Math.min(vertex.y, minY);
        maxY = Math.max(vertex.y, maxY);
    }

    if (point.x < minX || point.x > maxX || point.y < minY || point.y > maxY) {
        return false;
    }

    a = 0;
    b = vertices.length - 1;

    for (; a < vertices.length; b = a++) {
        if (
            vertices[a].y > point.y !== vertices[b].y > point.y &&
            point.x <
                ((vertices[b].x - vertices[a].x) * (point.y - vertices[a].y)) /
                    (vertices[b].y - vertices[a].y) +
                    vertices[a].x
        ) {
            isInside = !isInside;
        }
    }

    return isInside;
}

/**
 * If the bounding boxes of two shapes overlap (or touch, so the separating axis test decides those, like before).
 */
function boundsOverlap(one: Vertices, two: Vertices) {
    const bounds1 = getBounds(one);
    const bounds2 = getBounds(two);

    return !(
        bounds1.maxX < bounds2.minX ||
        bounds2.maxX < bounds1.minX ||
        bounds1.maxY < bounds2.minY ||
        bounds2.maxY < bounds1.minY
    );
}

/**
 * The bounding box of a shape.
 */
function getBounds(vertices: Vertices) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let a = 0; a < vertices.length; a++) {
        const vertex = vertices[a];

        if (vertex.x < minX) {
            minX = vertex.x;
        }

        if (vertex.x > maxX) {
            maxX = vertex.x;
        }

        if (vertex.y < minY) {
            minY = vertex.y;
        }

        if (vertex.y > maxY) {
            maxY = vertex.y;
        }
    }

    return { minX, maxX, minY, maxY };
}

function getAxes(vertices: Vertices) {
    const verticesLength = vertices.length;

    // the number of axes will be the number of vertices
    const axes: Vector.Vector[] = [];

    for (let a = 0; a < verticesLength; a++) {
        // current vertex
        const point1 = vertices[a];

        // next vertex
        let next = a + 1;

        if (next >= verticesLength) {
            next = 0;
        }

        const point2 = vertices[next];

        // subtract the two to get the edge vector
        const edge = Vector.subtract(point1, point2);

        axes[a] = Vector.normalRight(edge);
    }

    return axes;
}

function projectShapeIntoAxis(vertices: Vertices, axis: Vector.Vector) {
    // project a shape onto an axis
    let min = Vector.dotProduct(axis, vertices[0]);
    let max = min;

    for (let a = 1; a < vertices.length; a++) {
        const p = Vector.dotProduct(axis, vertices[a]);

        if (p < min) {
            min = p;
        } else if (p > max) {
            max = p;
        }
    }

    return {
        min: min,
        max: max,
    };
}

function projectionOverlaps(
    one: { min: number; max: number },
    two: { min: number; max: number },
) {
    return !(one.min > two.max || two.min > one.max);
}

// ------ The functions below assume the axis are aligned (no rotations) ------ //
// They're the utilities' functions (`boxBoxCollision()`, and so on) with the engine's names. A box is given by its
// top-left corner and its size, like `getBoundingBox()` gives it:
//
//     const box = wall.getBoundingBox();
//     Game.CollisionDetection.circleBox( ball.x, ball.y, ball.radius, box.x, box.y, box.width, box.height );

export {
    boxBoxCollision as boxBox,
    circleBoxCollision as circleBox,
    circleCircleCollision as circleCircle,
    circlePointCollision as circlePoint,
    pointBoxCollision as pointBox,
} from "@drk4/utilities";
