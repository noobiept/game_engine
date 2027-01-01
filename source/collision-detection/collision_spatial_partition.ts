import * as Utilities from "@drk4/utilities";
import { CollisionDetectionAlgorithm } from "./collision_detection.js";
import { Element } from "../element.js";
import { pageLanguage } from "../renderer/page_language.js";
import {
    CollisionGroup,
    checkPair,
    groupKey,
    groupsMeet,
} from "./collision_pair.js";

export interface SpatialPartitionArgs {
    canvasWidth: number;
    canvasHeight: number;
    partitions: number;
}

/**
 * The registered elements with the same `category` and `collidesWith`, in a grid of their own.
 */
interface Group extends CollisionGroup {
    key: string;
    grid: (Element | null)[][]; // a grid of linked lists (the first element of the list)
    count: number; // how many of its elements are in the grid
    members: number; // how many registered elements it has (in the grid, or outside the canvas)
}

/**
 * The information saved in an element's `collision_data`.
 */
interface PartitionData {
    owner: SpatialPartition; // the object this data belongs to
    registered: boolean; // if the element is part of the collision detection
    group: Group | null; // its group (`null` when it isn't registered, or its category is 0)
    column: number; // the cell the element is linked in (-1 when it isn't in any)
    line: number;
    previous: Element | null; // the elements before/after in the cell's linked list
    next: Element | null;
}

/**
 * Useful when there's lots of elements in the game.
 * Each collider's bounds on the canvas, after transforms, must fit within the size of one partition.
 *
 * The canvas is divided in a grid of `partitions` x `partitions` cells, and each element is placed in the cell of its center position,
 * so an element only needs to be compared with the elements in the same and neighbor cells.
 * Elements whose center is outside the canvas (by more than a partition) aren't considered.
 *
 * Only the elements that can collide are compared (one of them collides with the other's category): the elements of
 * the same `category` and `collidesWith` are in a grid of their own, and two of these groups are compared from the
 * cells of the smaller one. So many bullets that hit a few ships are only compared with the ships near them, and not
 * with each other.
 *
 * Basic Usage:
 *
 *     const width = 400;
 *     const height = 400;
 *
 *     const collision = new Game.CollisionDetection.SpatialPartition({
 *             canvasWidth: width,
 *             canvasHeight: height,
 *             partitions: 10
 *         });
 *     await Game.init({ container: document.body, width, height, collision });
 *
 * Examples -- `collision_spatial_partition`, `bullet_hell`
 */
export class SpatialPartition implements CollisionDetectionAlgorithm {
    protected _direction = typeof document === "undefined" ? "" : document.dir;
    private _language = pageLanguage();
    /** @internal */
    _grid_size: number;
    /** @internal */
    _partition_width: number;
    /** @internal */
    _partition_height: number;
    protected _groups: Map<string, Group>; // the groups of the registered elements that can collide
    protected _elements: Set<Element>; // all the registered elements
    protected _checking: boolean; // if it's going through the grids, checking the collisions
    protected _pending: Set<Element>; // elements whose cell needs to be updated once the collision check is done

    /**
     * Throws if `partitions` isn't a positive integer, or the canvas dimensions aren't positive numbers.
     */
    constructor(args: SpatialPartitionArgs) {
        const partitions = args.partitions;

        if (!Number.isInteger(partitions) || partitions < 1) {
            throw new RangeError(
                "The number of partitions needs to be a positive integer.",
            );
        }

        if (!(args.canvasWidth > 0) || !(args.canvasHeight > 0)) {
            throw new RangeError(
                "The canvas width and height need to be positive numbers.",
            );
        }

        this._partition_width = args.canvasWidth / partitions;
        this._partition_height = args.canvasHeight / partitions;
        this._grid_size = partitions;

        this._groups = new Map();
        this._elements = new Set();
        this._checking = false;
        this._pending = new Set();
    }

    /**
     * Add an element to a partition in the grid of its group, based on its current x/y position.
     */
    add(element: Element) {
        let data = this._getData(element);

        if (data === null) {
            data = {
                owner: this,
                registered: true,
                group: null,
                column: -1,
                line: -1,
                previous: null,
                next: null,
            };
            element.collision_data = data;
        } else if (data.registered) {
            return;
        } else {
            data.registered = true;
        }

        this._elements.add(element);
        this._sync(element, data);
    }

    /**
     * Move the element to the partition of its current position (and to the group of its category and collidesWith).
     */
    update(element: Element) {
        const data = this._getData(element);

        if (data !== null && data.registered) {
            this._sync(element, data);
        }
    }

    remove(element: Element) {
        const data = this._getData(element);

        if (data === null || !data.registered) {
            return;
        }

        data.registered = false;
        this._elements.delete(element);
        this._sync(element, data);
    }

    checkCollision() {
        // Changes to the page can move labels and compound colliders into
        // other cells by changing text alignment, font metrics or wrapping.
        const direction = typeof document === "undefined" ? "" : document.dir;
        const language = pageLanguage();
        if (direction !== this._direction || language !== this._language) {
            this._direction = direction;
            this._language = language;
            for (const element of this._elements) {
                this.update(element);
            }
        }

        // the grids can't change while we're going through them (the elements that change are updated after)
        this._checking = true;

        try {
            const groups = Array.from(this._groups.values());

            for (let a = 0; a < groups.length; a++) {
                for (let b = a; b < groups.length; b++) {
                    const one = groups[a];
                    const two = groups[b];

                    if (
                        one.count === 0 ||
                        two.count === 0 ||
                        !groupsMeet(one, two)
                    ) {
                        continue;
                    }

                    if (one === two) {
                        this._checkGroup(one);
                    } else if (one.count <= two.count) {
                        this._checkGroups(one, two);
                    } else {
                        this._checkGroups(two, one);
                    }
                }
            }
        } finally {
            this._checking = false;

            const pending = Array.from(this._pending);
            this._pending.clear();

            for (const element of pending) {
                const data = this._getData(element);

                if (data !== null) {
                    this._sync(element, data);
                }
            }
        }
    }

    /**
     * @param element The element to be compared with.
     * @param other First element of the partition linked list.
     */
    checkElement(element: Element, other: Element | null) {
        for (; other !== null; other = other.collision_data.next) {
            // check every time, since a collision listener may have removed it (then it doesn't collide with anything else)
            if (!this._canCollide(element)) {
                return;
            }

            if (this._canCollide(other)) {
                checkPair(element, other);
            }
        }
    }

    /**
     * Remove all the elements (the object can still be used).
     */
    clear() {
        for (const element of [...this._elements, ...this._pending]) {
            const data = this._getData(element);

            if (data !== null) {
                data.registered = false;
                data.group = null;
                data.column = -1;
                data.line = -1;
                data.previous = null;
                data.next = null;
            }
        }

        this._elements.clear();
        this._pending.clear();
        this._groups.clear();
    }

    /**
     * Compare the elements of a group with each other: each one with the ones after it in its cell, and with the ones in
     * half of the neighbor cells (the other half compares with it).
     */
    protected _checkGroup(group: Group) {
        const gridSize = this._grid_size;
        const grid = group.grid;

        for (let column = 0; column < gridSize; column++) {
            for (let line = 0; line < gridSize; line++) {
                let element = grid[column][line];

                for (
                    ;
                    element !== null;
                    element = element.collision_data.next
                ) {
                    this.checkElement(element, element.collision_data.next);

                    // try neighbor partitions as well
                    if (column > 0 && line > 0) {
                        this.checkElement(element, grid[column - 1][line - 1]);
                    }

                    if (column > 0) {
                        this.checkElement(element, grid[column - 1][line]);
                    }

                    if (line > 0) {
                        this.checkElement(element, grid[column][line - 1]);
                    }

                    if (column > 0 && line < gridSize - 1) {
                        this.checkElement(element, grid[column - 1][line + 1]);
                    }
                }
            }
        }
    }

    /**
     * Compare each element of a group with the elements of another group in its cell and in the neighbor cells.
     *
     * @param few The smaller group (the one gone through).
     * @param many The other.
     */
    protected _checkGroups(few: Group, many: Group) {
        const last = this._grid_size - 1;

        for (let column = 0; column <= last; column++) {
            for (let line = 0; line <= last; line++) {
                let element = few.grid[column][line];

                for (
                    ;
                    element !== null;
                    element = element.collision_data.next
                ) {
                    const toColumn = Math.min(column + 1, last);
                    const toLine = Math.min(line + 1, last);

                    for (let c = Math.max(column - 1, 0); c <= toColumn; c++) {
                        for (let l = Math.max(line - 1, 0); l <= toLine; l++) {
                            this.checkElement(element, many.grid[c][l]);
                        }
                    }
                }
            }
        }
    }

    /**
     * The element's data, if it was created by this object.
     */
    protected _getData(element: Element): PartitionData | null {
        const data = element.collision_data;

        if (data && data.owner === this) {
            return data as PartitionData;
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
            element.collision_data.registered
        );
    }

    /**
     * Put the element in its group and in the cell of its current position, or take it out of the grids (when it's no
     * longer registered, its category is 0, or it's outside the canvas).
     */
    protected _sync(element: Element, data: PartitionData) {
        if (this._checking) {
            this._pending.add(element);
            return;
        }

        let group: Group | null = null;
        let column = -1;
        let line = -1;

        if (data.registered && element.category !== 0) {
            group = data.group;

            if (
                group === null ||
                group.category !== element.category ||
                group.collidesWith !== element.collidesWith
            ) {
                group = this._getGroup(element.category, element.collidesWith);
            }

            // the cell of its center position. An element whose center is just outside the canvas (in the ring of
            // cells around the grid) can still overlap elements inside, so it's put in the closest cell of the grid
            const size = this._grid_size;
            const center = element._collisionCenter();
            const x = Math.floor(center.x / this._partition_width);
            const y = Math.floor(center.y / this._partition_height);

            // written this way so `NaN` is rejected as well
            if (x >= -1 && x <= size && y >= -1 && y <= size) {
                column = Utilities.clamp(x, 0, size - 1);
                line = Utilities.clamp(y, 0, size - 1);
            }
        }

        if (
            group === data.group &&
            column === data.column &&
            line === data.line
        ) {
            return;
        }

        this._unlink(element, data);

        if (group !== data.group) {
            this._leaveGroup(data);
            data.group = group;

            if (group !== null) {
                group.members++;
            }
        }

        if (column >= 0) {
            this._link(element, data, column, line);
        }
    }

    /**
     * The group of a category and collidesWith (a new one, when there's none yet).
     */
    protected _getGroup(category: number, collidesWith: number) {
        const key = groupKey(category, collidesWith);
        let group = this._groups.get(key);

        if (group === undefined) {
            const grid: (Element | null)[][] = [];

            for (let column = 0; column < this._grid_size; column++) {
                grid.push(new Array(this._grid_size).fill(null));
            }

            group = { key, category, collidesWith, grid, count: 0, members: 0 };
            this._groups.set(key, group);
        }

        return group;
    }

    /**
     * Take the element out of its group (the group is removed once it has no elements).
     */
    protected _leaveGroup(data: PartitionData) {
        const group = data.group;

        if (group === null) {
            return;
        }

        group.members--;

        if (group.members === 0) {
            this._groups.delete(group.key);
        }

        data.group = null;
    }

    /**
     * Add the element to the start of a cell's linked list (in the grid of its group).
     */
    protected _link(
        element: Element,
        data: PartitionData,
        column: number,
        line: number,
    ) {
        const group = data.group as Group;
        const first = group.grid[column][line];

        data.column = column;
        data.line = line;
        data.previous = null;
        data.next = first;

        if (first) {
            first.collision_data.previous = element;
        }

        group.grid[column][line] = element;
        group.count++;
    }

    /**
     * Take the element out of its cell's linked list (if it's in one).
     */
    protected _unlink(element: Element, data: PartitionData) {
        if (data.column < 0) {
            return;
        }

        const group = data.group as Group;
        const previous = data.previous;
        const next = data.next;

        if (previous) {
            previous.collision_data.next = next;
        }

        if (next) {
            next.collision_data.previous = previous;
        }

        if (group.grid[data.column][data.line] === element) {
            group.grid[data.column][data.line] = next;
        }

        group.count--;
        data.column = -1;
        data.line = -1;
        data.previous = null;
        data.next = null;
    }
}
