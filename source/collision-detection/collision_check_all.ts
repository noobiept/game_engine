import { CollisionDetectionAlgorithm } from "./collision_detection.js";
import { Element } from "../element.js";
import {
    CollisionGroup,
    checkPair,
    groupKey,
    groupsMeet,
} from "./collision_pair.js";

/**
 * The registered elements with the same `category` and `collidesWith`.
 */
interface Group extends CollisionGroup {
    key: string;
    elements: Set<Element>;
}

/**
 * The information saved in an element's `collision_data`.
 */
interface CheckAllData {
    owner: CheckAll; // the object this data belongs to
    registered: boolean; // if the element is part of the collision detection
    group: Group | null; // its group (`null` when it isn't registered, or its category is 0)
}

/**
 * Checks every pair of elements that can collide (one of them collides with the other's category). Useful when
 * there's a small number of elements in the game.
 *
 * The elements are kept in groups of the same `category` and `collidesWith`, so the elements that can't collide (the
 * bullets of a group with each other) aren't compared at all.
 */
export class CheckAll implements CollisionDetectionAlgorithm {
    /** @internal */
    _elements: Set<Element>; // all the registered elements
    protected _groups: Map<string, Group>; // the ones that can collide, by their category and collidesWith

    constructor() {
        this._elements = new Set();
        this._groups = new Map();
    }

    add(element: Element) {
        if (this._elements.has(element)) {
            return;
        }

        const data: CheckAllData = {
            owner: this,
            registered: true,
            group: null,
        };

        element.collision_data = data;
        this._elements.add(element);
        this._regroup(element, data);
    }

    /**
     * The element's category or collidesWith may have changed.
     */
    update(element: Element) {
        const data = this._getData(element);

        if (data !== null && data.registered) {
            this._regroup(element, data);
        }
    }

    remove(element: Element) {
        const data = this._getData(element);

        if (data === null || !data.registered) {
            return;
        }

        data.registered = false;
        this._elements.delete(element);
        this._regroup(element, data);
    }

    /**
     * Checks the collision between all the elements that can collide.
     */
    checkCollision() {
        // go through copies, since the collision listeners can add/remove elements (or change their category)
        const groups = Array.from(this._groups.values(), (group) => ({
            group,
            elements: Array.from(group.elements),
        }));

        for (let a = 0; a < groups.length; a++) {
            for (let b = a; b < groups.length; b++) {
                if (!groupsMeet(groups[a].group, groups[b].group)) {
                    continue;
                }

                if (a === b) {
                    this._checkWithin(groups[a].elements);
                } else {
                    this._checkBetween(groups[a].elements, groups[b].elements);
                }
            }
        }
    }

    clear() {
        for (const element of this._elements) {
            const data = this._getData(element);

            if (data !== null) {
                data.registered = false;
                data.group = null;
            }
        }

        this._elements.clear();
        this._groups.clear();
    }

    /**
     * Check every pair of the elements of a group.
     */
    protected _checkWithin(elements: Element[]) {
        const length = elements.length;

        for (let a = 0; a < length - 1; a++) {
            const one = elements[a];

            for (let b = a + 1; b < length; b++) {
                // check every time, since a collision listener may have removed it (then it doesn't collide with anything else)
                if (!this._canCollide(one)) {
                    break;
                }

                const two = elements[b];

                if (this._canCollide(two)) {
                    checkPair(one, two);
                }
            }
        }
    }

    /**
     * Check each element of a group with each element of another.
     */
    protected _checkBetween(first: Element[], second: Element[]) {
        for (const one of first) {
            for (const two of second) {
                if (!this._canCollide(one)) {
                    break;
                }

                if (this._canCollide(two)) {
                    checkPair(one, two);
                }
            }
        }
    }

    /**
     * Put the element in the group of its category and collidesWith (or in none, when it isn't registered, or its
     * category is 0).
     */
    protected _regroup(element: Element, data: CheckAllData) {
        const category = data.registered ? element.category : 0;
        const collidesWith = element.collidesWith;
        const current = data.group;

        if (
            current === null
                ? category === 0
                : current.category === category &&
                  current.collidesWith === collidesWith
        ) {
            return;
        }

        if (current !== null) {
            current.elements.delete(element);

            if (current.elements.size === 0) {
                this._groups.delete(current.key);
            }
        }

        data.group = null;

        if (category !== 0) {
            const key = groupKey(category, collidesWith);
            let group = this._groups.get(key);

            if (group === undefined) {
                group = { key, category, collidesWith, elements: new Set() };
                this._groups.set(key, group);
            }

            group.elements.add(element);
            data.group = group;
        }
    }

    /**
     * The element's data, if it was created by this object.
     */
    protected _getData(element: Element): CheckAllData | null {
        const data = element.collision_data;

        if (data && data.owner === this) {
            return data as CheckAllData;
        }

        return null;
    }

    /**
     * If the element is still part of the collision detection (it may have been removed by a collision listener).
     */
    protected _canCollide(element: Element) {
        return (
            element.category !== 0 &&
            !element._destroyed &&
            this._getData(element)?.registered === true
        );
    }
}
