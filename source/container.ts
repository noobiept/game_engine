import { Clock } from "./clock.js";
import { Element, ElementArgs } from "./element.js";
import * as CollisionDetection from "./collision-detection/collision_detection.js";
import { takeOut } from "./element_list.js";
import type { Renderer } from "./renderer/renderer.js";
import * as Transform from "./transform.js";

/**
 * Get the elements given as `Element`, `...Element` or `Element[]`, in a new array (the given array can be one that
 * changes while the elements are added/removed, like the `getAllChildren()` of the same container).
 */
function normalizeChildren(args: (Element | readonly Element[])[]): Element[] {
    if (args.length === 1 && Array.isArray(args[0])) {
        return (args[0] as readonly Element[]).slice();
    }

    return args as Element[];
}

export interface ContainerArgs extends ElementArgs {
    children?: Element | readonly Element[];
    paused?: boolean;
    timeScale?: number;
}

/**
 * Groups elements together: the children are drawn and updated with the container, and are moved, scaled and
 * rotated with it (their `x`/`y` is relative to the container).
 *
 * - `addChild()` adds elements. An element that is already in another container/canvas is moved to this one.
 * - `removeChild()` and `removeAllChildren()` **detach** elements right away. They stay usable and can be added again.
 * - `destroyAllChildren()` **destroys** all the children, but keeps the container (see `Element.destroy()`).
 * - `destroy()` **destroys** the container and all of its children.
 *
 * Basic Usage:
 *
 *     const container = new Game.Container();
 *
 *     const rectangle = new Game.Rectangle({
 *             width: 10,
 *             height: 10,
 *             color: 'red'
 *         });
 *     container.addChild( rectangle );
 *
 *     Game.addElement( container );
 *
 * Events:
 *
 * Examples -- `basic_example`, `clone`, `minesweeper`
 */
export class Container extends Element {
    /**
     * Skip child logic while continuing to draw and dispatch events. Resuming uses only the next step's time.
     * Collisions, separately scheduled callbacks and tweens still run.
     */
    paused: boolean;
    /** Time for this container's children. Advances whenever this container runs and isn't paused. */
    readonly clock = new Clock();

    get timeScale() {
        return this.clock.timeScale;
    }
    set timeScale(value: number) {
        this.clock.timeScale = value;
    }

    protected _children: Element[];
    protected _size_changed = false; // children were added/removed since the size was calculated

    constructor(args?: ContainerArgs) {
        super(args);

        this.paused = args?.paused ?? false;
        this.timeScale = args?.timeScale ?? 1;
        this._children = [];
        this.logicEnabled = args?.logicEnabled ?? true;

        if (typeof args !== "undefined") {
            if (typeof args.children !== "undefined") {
                this.addChild(args.children);
            }
        }
    }

    /**
     * Add elements to this container (drawn on top of the current children).
     * An element that is already in a container/canvas is taken out of it first (adding a current child moves it to the front).
     *
     *     addChild( element );
     *     addChild( element1, element2 );
     *     addChild( [ element1, element2 ] );
     *
     * Throws if an element was destroyed (with `destroy()`), or when adding a container to itself or to one of its children.
     *
     * @param children Either `Element` or `...Element` or `Element[]`.
     */
    addChild(children: Element | readonly Element[]): void;
    addChild(...elements: Element[]): void;
    addChild(...elements: (Element | readonly Element[])[]) {
        const children = normalizeChildren(elements);

        for (const element of children) {
            element._checkCanBeAdded();

            if (element === this || this._hasAncestor(element)) {
                throw new Error(
                    "Can't add a container to itself, or to one of its children.",
                );
            }

            element._detachFromParent();

            this._children.push(element);
            element._container = this;
            element.resetInterpolation(); // its position is in this container's space now

            if (this._attached) {
                element._attach();
            }
        }

        this._size_changed = true;
        this._shapeChanged();
    }

    /**
     * Detach elements from this container, right away. They're no longer drawn, updated or considered in the collision
     * detection, but they aren't destroyed, so they can be added again later. Elements that aren't children of this
     * container are ignored. To destroy an element, call its `destroy()` method instead.
     *
     *     removeChild( element );
     *     removeChild( element1, element2 );
     *     removeChild( [ element1, element2 ] );
     *
     * @param children Either `Element` or `...Element` or `Element[]`.
     * @return If any of the elements was a child (and was detached).
     */
    removeChild(children: Element | readonly Element[]): boolean;
    removeChild(...elements: Element[]): boolean;
    removeChild(...args: (Element | readonly Element[])[]) {
        const children = normalizeChildren(args);
        let removed = false;

        for (const element of children) {
            const index = this._children.indexOf(element);

            if (index < 0) {
                continue;
            }

            this._children.splice(index, 1);
            element._container = null;
            element._detach();
            removed = true;
        }

        if (removed) {
            this._size_changed = true;
            this._shapeChanged();
        }

        return removed;
    }

    /**
     * Detach these children together, going through the children once (the game does it with the elements destroyed in
     * an update, at its end).
     * @internal
     */
    _removeChildren(elements: ReadonlySet<Element>) {
        const removed = takeOut(this._children, elements);

        for (const element of removed) {
            element._container = null;
            element._detach();
        }

        if (removed.length > 0) {
            this._size_changed = true;
            this._shapeChanged();
        }
    }

    /**
     * Detach all of this container's children, right away (see `removeChild()`).
     * To destroy the children instead, call `destroyAllChildren()` (or `destroy()` to destroy the container as well).
     */
    removeAllChildren() {
        const children = this._children.splice(0);

        for (const element of children) {
            element._container = null;
            element._detach();
        }

        this._size_changed = true;
        this._shapeChanged();
    }

    /**
     * Destroy all of this container's children (see `Element.destroy()`), but keep the container. Useful when the
     * container stays in the game, for example a layer that sets the drawing order, and its elements are thrown away
     * (when restarting a level).
     *
     * Like `destroy()`, the children stop colliding right away, but they're only taken out of the container at the end
     * of the frame (until then they're still in `getAllChildren()`).
     */
    destroyAllChildren() {
        for (const child of this._children.slice()) {
            child.destroy();
        }
    }

    /**
     * Get all the children elements (in the drawing order, from the back to the front).
     * It's the container's own list, so it changes when children are added/removed. Copy it (with `slice()`) to keep
     * the current children.
     */
    getAllChildren(): readonly Element[] {
        return this._children;
    }

    /**
     * Tells if the given element is one of the containers this container is in (its parent, the parent's parent, etc).
     */
    protected _hasAncestor(element: Element) {
        let parent = this._container;

        while (parent !== null) {
            if (parent === element) {
                return true;
            }

            parent = parent._container;
        }

        return false;
    }

    /** @internal */
    override _attach() {
        if (this._attached) {
            return;
        }

        super._attach();

        for (const child of this._children) {
            child._attach();
        }

        // Even a single child can supply custom vertices that need to be attached first.
        if (this.category !== 0 && this._children.length > 0) {
            this._shapeChanged();
        }
    }

    /** @internal */
    override _detach() {
        if (!this._attached) {
            return;
        }

        super._detach();

        for (const child of this._children) {
            child._detach();
        }
    }

    /**
     * Move a child element to the front (drawn on top of the other children).
     */
    bringToFront(element: Element) {
        const index = this._children.indexOf(element);

        if (index < 0) {
            return;
        }

        this._children.splice(index, 1);
        this._children.push(element);
    }

    /**
     * Move a child element to the back (drawn behind the other children).
     */
    sendToBack(element: Element) {
        const index = this._children.indexOf(element);

        if (index < 0) {
            return;
        }

        this._children.splice(index, 1);
        this._children.unshift(element);
    }

    /**
     * Move a child element to a specific draw position (0 is the back, higher values are more to the front).
     */
    setChildIndex(element: Element, index: number) {
        const current = this._children.indexOf(element);

        if (current < 0) {
            return;
        }

        this._children.splice(current, 1);

        if (index < 0) {
            index = 0;
        } else if (index > this._children.length) {
            index = this._children.length;
        }

        this._children.splice(index, 0, element);
    }

    /**
     * Destroy the container and all of its children (see `Element.destroy()`).
     * To keep the children, detach them first (with `removeChild()` or `removeAllChildren()`).
     */
    override destroy() {
        if (this._destroyed) {
            return;
        }

        super.destroy();

        // the children are only taken out at the end of the frame (`_children` can't change while the logic is running)
        for (const child of this._children.slice()) {
            child.destroy();
        }
    }

    /**
     * Save the current state of the container and its children at the start of a logic step.
     * @internal
     */
    override _savePrevious() {
        super._savePrevious();

        for (const child of this._children) {
            child._savePrevious();
        }
    }

    /**
     * Draw all the elements in the container.
     *
     * @param renderer What draws on the canvas.
     */
    override draw(renderer: Renderer) {
        renderer.save();
        this._applyTransform(renderer);

        const length = this._children.length;
        let child;

        for (let a = 0; a < length; a++) {
            child = this._children[a];

            if (child.visible) {
                child.drawElement(renderer);
            }
        }

        renderer.restore();
    }

    /**
     * Normally draws the element, but in the case of the container just draw its children.
     *
     * @param renderer What draws on the canvas.
     */
    drawElement(renderer: Renderer) {
        this.draw(renderer); // to allow containers to be inside containers
    }

    /**
     * Check if the given x/y position intersects with any of this container's children. Returns all the elements it intersects.
     */
    override intersect(x: number, y: number) {
        let all: Element[] = [];
        let elements: Element[];

        for (let a = this._children.length - 1; a >= 0; a--) {
            elements = this._children[a].intersect(x, y);

            if (elements.length > 0) {
                all = all.concat(elements);
            }
        }

        return all;
    }

    /** Like with the mouse, a child that listens goes before the container, also when another child covers it. @internal */
    override _pointerTarget(
        x: number,
        y: number,
        listens: (element: Element) => boolean,
    ): Element | null {
        if (!this.visible || this._destroyed) return null;
        for (let i = this._children.length - 1; i >= 0; i--) {
            const target = this._children[i]._pointerTarget(x, y, listens);
            if (target) return target;
        }
        return super._pointerTarget(x, y, listens);
    }

    /** @internal */
    override _isVisibleAt(x: number, y: number) {
        return (
            this.visible &&
            !this._destroyed &&
            this._children.some((child) => child._isVisibleAt(x, y))
        );
    }

    /**
     * The front child under the mouse that listens to the event gets it (and it reaches this container through it).
     * When no child listens to it, this container gets it if the mouse is over one of its children.
     *
     * @return If an element got the event.
     */
    override mouseClickEvents(x: number, y: number, event: MouseEvent) {
        // go through a copy, since the listeners can add/remove elements
        const children = this._children.slice();

        for (let a = children.length - 1; a >= 0; a--) {
            const child = children[a];

            if (
                child._container === this &&
                child.mouseClickEvents(x, y, event)
            ) {
                return true;
            }
        }

        if (this.hasListeners(event.type) && this.intersect(x, y).length > 0) {
            this.dispatchMouseClickEvent(event);
            return true;
        }

        return false;
    }

    /**
     * Calculate the width/height of the container, from the area its children cover (their boxes: `left`, `top`,
     * `right` and `bottom`). Doesn't consider the scale or rotation of the children. It's called when the size is read after children were
     * added/removed (once, not for each child, so a container with many children doesn't go through all of them each
     * time one is added). Call it to measure again after the children moved.
     */
    calculateDimensions() {
        const children = this._children;

        this._size_changed = false;

        if (children.length === 0) {
            this._width = this._height = 0;
            this._half_width = this._half_height = 0;
            return;
        }

        let left = Infinity;
        let right = -Infinity;
        let top = Infinity;
        let bottom = -Infinity;

        for (const child of children) {
            left = Math.min(left, child.left);
            right = Math.max(right, child.right);
            top = Math.min(top, child.top);
            bottom = Math.max(bottom, child.bottom);
        }

        this._width = right - left;
        this._height = bottom - top;
        this._half_width = this._width / 2;
        this._half_height = this._height / 2;
    }

    /**
     * The size covers the children (see `calculateDimensions()`).
     */
    override get width() {
        this._updateSize();
        return this._width;
    }

    override set width(width: number) {
        this._updateSize();
        this._width = width;
        this._half_width = width / 2;
    }

    override get height() {
        this._updateSize();
        return this._height;
    }

    override set height(height: number) {
        this._updateSize();
        this._height = height;
        this._half_height = height / 2;
    }

    override get halfWidth() {
        this._updateSize();
        return this._half_width;
    }

    override get halfHeight() {
        this._updateSize();
        return this._half_height;
    }

    override setDimensions(width: number, height: number) {
        this._size_changed = false;
        super.setDimensions(width, height);
    }

    /**
     * Calculate the size if children were added/removed since it was calculated.
     */
    protected _updateSize() {
        if (this._size_changed) {
            this.calculateDimensions();
        }
    }

    /** @internal */
    override _invalidateTransform() {
        super._invalidateTransform();
        for (const child of this._children) {
            child._invalidateTransform();
            if (child.category !== 0) {
                CollisionDetection.updateElement(child);
            }
        }
    }

    /** @internal */
    override _collisionCenter(): { x: number; y: number } {
        // Single-shape containers (such as bullets) need no polygon calculation.
        if (this._children.length === 1) {
            return this._children[0]._collisionCenter();
        }

        return super._collisionCenter();
    }

    /**
     * Calculates an axis-aligned rectangle from the rotated shape.
     */
    override toAxisAligned() {
        return this._childBounds();
    }

    /** @internal */
    override _drawnBounds(
        parent: Readonly<Transform.Matrix> = Transform.IDENTITY,
    ) {
        if (this.toAxisAligned !== Container.prototype.toAxisAligned)
            // Its own bounds are from the last step. They can't tell where a child that moved since then is drawn.
            return this._hasChildBetweenSteps()
                ? null
                : super._drawnBounds(parent);
        // A custom drawing can cover more than the visible children, even when they have known bounds.
        if (!this._drawsOnlyChildren()) return null;
        return this._childBounds(this._drawnTransform(parent));
    }

    /** @internal */
    override _isBetweenSteps(): boolean {
        return super._isBetweenSteps() || this._hasChildBetweenSteps();
    }

    private _hasChildBetweenSteps() {
        return this._children.some(
            (child) => child.visible && child._isBetweenSteps(),
        );
    }

    // A subclass can also draw something besides its children.
    private _drawsOnlyChildren() {
        return (
            this.draw === Container.prototype.draw &&
            this.drawElement === Container.prototype.drawElement
        );
    }

    private _childBounds(drawnTransform?: Readonly<Transform.Matrix>) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        for (const child of this._children) {
            // a hidden child isn't drawn, but it still has its shape
            if (child._destroyed || (drawnTransform && !child.visible)) {
                continue;
            }
            const rect = drawnTransform
                ? child._drawnBounds(drawnTransform)
                : child.toAxisAligned();
            // One child of unknown extent is enough to keep the whole group visible.
            if (!rect && drawnTransform) return null;
            if (rect) {
                minX = Math.min(minX, rect.minX);
                maxX = Math.max(maxX, rect.maxX);
                minY = Math.min(minY, rect.minY);
                maxY = Math.max(maxY, rect.maxY);
            }
        }
        // When nothing is drawn, the bounds stay empty: they're never in the view, and don't add to a parent's.
        if (!drawnTransform && minX === Infinity) return null;
        return { minX, maxX, minY, maxY };
    }

    /**
     * Call the logic of the children elements.
     *
     * @param deltaTime Time elapsed since the last update.
     */
    override logic(deltaTime: number) {
        if (this.paused) {
            return;
        }

        const frozen = this.clock.frozenFor > 0;
        deltaTime = this.clock.advance(deltaTime);
        if (this.timeScale === 0 || (frozen && deltaTime === 0)) return;

        // go through a copy, since the logic code can add/remove elements
        const children = this._children.slice();

        for (let a = children.length - 1; a >= 0; a--) {
            const element = children[a];

            // skip the ones that were detached or destroyed in the meantime
            if (
                element.logicEnabled === true &&
                element._container === this &&
                !element._destroyed
            ) {
                element.logic(deltaTime);
            }
        }
    }

    /**
     * Calculate the vertices of the children (a container is the shapes of its children), in its transform.
     *
     * @param parent The transform of its container, from the canvas.
     */
    override updateVertices(
        parent: Readonly<Transform.Matrix> = Transform.IDENTITY,
    ) {
        const matrix = this._transformIn(parent);

        for (let a = this._children.length - 1; a >= 0; a--) {
            this._children[a].updateVertices(matrix);
        }
    }

    /**
     * Get the vertices of the children (a list with a polygon for each, calculated first when they're out of date).
     */
    override getVertices() {
        let vertices: NonNullable<ReturnType<Element["getVertices"]>> = [];

        for (let a = this._children.length - 1; a >= 0; a--) {
            // Destruction takes effect immediately, even before the end-of-step removal.
            const child = this._children[a];
            if (child._destroyed) {
                continue;
            }
            const childVertices = child.getVertices();

            if (childVertices) {
                vertices = vertices.concat(childVertices);
            }
        }

        return vertices;
    }

    /**
     * Clones the container (as well as the children).
     *
     * @return A new cloned container.
     */
    clone() {
        const children = [];
        const length = this._children.length;

        for (let a = 0; a < length; a++) {
            children.push(this._children[a].clone());
        }

        const container = new Container({
            x: this.x,
            y: this.y,
            children: children,
            paused: this.paused,
            timeScale: this.timeScale,
        });
        container.clock.freeze(this.clock.frozenFor);
        this._copyPropertiesTo(container);

        return container;
    }
}
