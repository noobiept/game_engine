import type { Element } from "../element.js";

/**
 * The elements with the same `category` and `collidesWith` collide (or not) with the same elements, so the collision
 * detection keeps them in groups, and only compares the groups that can collide.
 */
export interface CollisionGroup {
    readonly category: number;
    readonly collidesWith: number;
}

/**
 * The key of the group of a `category` and `collidesWith`.
 */
export function groupKey(category: number, collidesWith: number) {
    return `${category},${collidesWith}`;
}

/**
 * If the elements of two groups can collide (one of them collides with the other's category).
 */
export function groupsMeet(one: CollisionGroup, two: CollisionGroup) {
    return (
        (one.collidesWith & two.category) !== 0 ||
        (two.collidesWith & one.category) !== 0
    );
}

/** Manual queries also work on detached elements. Automatic checks omit category zero. */
export function canQuery(one: Element, two: Element, respectFilters = false) {
    return (
        !one._destroyed &&
        !two._destroyed &&
        (!respectFilters ||
            (one.category !== 0 && two.category !== 0 && groupsMeet(one, two)))
    );
}

/**
 * Check if two elements collide, and dispatch the `collision` event to the ones that collide with the other (both get
 * it, even if the first listener takes one of them out).
 */
export function checkPair(one: Element, two: Element) {
    // checked again for each pair, since a collision listener can change them
    const oneCollidesWithTwo = (one.collidesWith & two.category) !== 0;
    const twoCollidesWithOne = (two.collidesWith & one.category) !== 0;

    if (!oneCollidesWithTwo && !twoCollidesWithOne) {
        return;
    }

    if (!one.checkCollision(two)) {
        return;
    }

    if (oneCollidesWithTwo) {
        one.dispatchEvent("collision", { element: one, collidedWith: two });
    }

    if (twoCollidesWithOne) {
        two.dispatchEvent("collision", { element: two, collidedWith: one });
    }
}
