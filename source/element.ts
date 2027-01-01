import * as Utilities from "@drk4/utilities";
import { Vertices } from "./collision-detection/collision_detection.js";
import type { Canvas } from "./canvas.js";
import type { Cleanup } from "./cleanup.js";
import type { Container } from "./container.js";
import type { BlendMode, Renderer } from "./renderer/renderer.js";
import { EventDispatcher } from "./event_dispatcher.js";
import { EventDispatcherArgs } from "./event_dispatcher.js";
import * as CollisionDetection from "./collision-detection/collision_detection.js";
import { canQuery } from "./collision-detection/collision_pair.js";
import * as Transform from "./transform.js";
import * as Game from "./game.js";
import type { Scene } from "./scene.js";
import { SNAP_TWEEN_PROPERTY } from "./motion.js";
import { Tween } from "./tween.js";

export interface ElementArgs extends EventDispatcherArgs {
    /** Opt a custom element into logic updates. */
    logicEnabled?: boolean;
    x?: number;
    y?: number;

    // these are used for collision detection
    // bit identifier, for example: 001, 010, 100, etc (in decimal is 1, 2, 4, 8, 16, etc)
    category?: number;

    // bit flag field, with the category bits above
    // use the bitwise OR operator to set several bits, for example: 2 | 4, sets 0110
    collidesWith?: number;

    blend?: BlendMode; // `"add"` for something that glows (`"normal"` by default)
}

/**
 * Base class for a canvas element. Don't create an object directly — use one of the
 * subclasses (`Rectangle`, `Circle`, `Bitmap`, `Sprite`, `Text`, `Container`, ...).
 *
 * All elements share the same basic API: `x`/`y` is the element's **center**, and you can
 * move, scale, rotate, hide, destroy it, and listen to its events.
 *
 * Basic Usage:
 *
 *     const element = new Game.Rectangle({
 *             x: 50,
 *             y: 50,
 *             width: 20,
 *             height: 20,
 *             color: 'red'
 *         });
 *     Game.addElement( element );
 *
 *     element.x += 10; // move
 *     element.rotateDegrees( 45 ); // rotate
 *     element.scaleX = 2; // scale
 *     element.visible = false; // hide
 *     element.addEventListener( 'click', function() {
 *         element.destroy();
 *     });
 *
 * Taking an element out of the game:
 *
 * - `element.destroy()` **destroys** the element: at the end of the current frame it's taken out of its
 *   container/canvas and out of the collision detection, and its tweens are stopped. Don't add it again
 *   afterwards (it throws). Destroying a container destroys its children as well.
 * - `container.removeChild( element )`, `canvas.removeChild( element )` or `Game.removeElement( element )`
 *   **detach** the element right away: it's no longer drawn, updated or considered in the collision
 *   detection, but it stays usable, so you can add it again later (to the same or another container/canvas).
 *
 * An element only takes part in the collision detection while it's added to a canvas (directly, or through
 * containers).
 *
 * Events:
 *
 * - `click`     -- `listener( data: { event: MouseEvent; } );`
 * - `mousedown` -- `listener( data: { event: MouseEvent; } );`
 * - `mouseup`   -- `listener( data: { event: MouseEvent; } );`
 * - `mousemove` -- `listener( data: { element: Element; } );`
 * - `mouseover` -- `listener( data: { element: Element; } );`
 * - `mouseout`  -- `listener( data: { element: Element; } );`
 * - `pointerdown`, `pointermove`, `pointerup`, `pointercancel` -- `listener(data: PointerData)` with pointer events enabled.
 * - `collision` -- `listener( data: element: Element; collidedWith: Element; bullet?: Bullet; );`
 */
export abstract class Element extends EventDispatcher {
    opacity: number; // value between 0 and 1 (it's drawn as `0` below it, and `1` above it)
    /** How it combines with what's behind it. `"add"` adds its colors, also for a container's children. */
    blend: BlendMode;
    /** Allow a camera to skip this canvas child when its bounds are outside the view. */
    cullable = false;
    /**
     * How much the camera's moves affect this canvas child, to give the scene depth: 1 moves with the world (the
     * default), less is farther away, more is closer than the world, and 0 stays in place on the screen (a score).
     *
     * Everything lines up when the camera is where it starts: centered on half the canvas' size, without zoom. Zooming
     * in moves the camera closer, so what's closer grows faster, and is gone once the camera passes it. Collisions
     * stay in world coordinates. Give a light the same value as what it's on.
     */
    parallax = 1;
    /** Show a manually tested shape in the collision overlay with this color. */
    debugColor?: string;
    visible: boolean; // whether the element is drawn or not

    protected _scale_x = 1;
    protected _scale_y = 1;

    grid_data: any; // can be used by a grid class that needs to save extra information in the element
    collision_data: any; // can be used by a collision detection algorithm

    protected _x: number;
    protected _y: number;
    protected _width: number;
    protected _height: number;
    protected _half_width: number;
    protected _half_height: number;

    protected _rotation: number; // in radians (clockwise)
    protected _category: number;
    protected _collides_with: number;
    protected _vertices: Vertices | null;
    protected _vertices_check: number; // the collision check they were calculated for (see `Game._getCheckNumber()`)
    /** @internal */
    _container: Container | null; // the container this element was added to
    /** @internal */
    _parent_canvas: Canvas | null; // the canvas this element was added to (directly, not through a container)
    /** @internal */
    _owner_scene: Scene | null = null; // the scene that added it to its canvas
    /** @internal */
    _attached: boolean; // if it's in a canvas (directly or through containers), which is when it takes part in the collision detection
    /** @deprecated Use logicEnabled. */
    _has_logic: boolean;

    /** Whether the canvas or parent container should call logic() each update. */
    get logicEnabled() {
        return this._has_logic;
    }

    set logicEnabled(value: boolean) {
        this._has_logic = value;
    }

    /** @internal */
    _destroyed: boolean; // a reference to this element may be saved in several places, so we need a way to know if its ok to work on the element or not

    // State at the start of the logic step, also used to interpolate fixed steps.
    protected _has_previous: boolean;
    protected _previous_x: number;
    protected _previous_y: number;
    protected _previous_rotation: number;
    protected _previous_scale_x: number;
    protected _previous_scale_y: number;
    protected _previous_opacity: number;
    // A snapped position changes the start of draw interpolation, but not the step's deltaX and deltaY.
    private _snap_x?: number;
    private _snap_y?: number;

    constructor(args?: ElementArgs) {
        super(args);

        let x = 0;
        let y = 0;
        let category = 0;
        let collidesWith = 0;

        if (typeof args !== "undefined") {
            if (typeof args.x !== "undefined") {
                x = args.x;
            }

            if (typeof args.y !== "undefined") {
                y = args.y;
            }

            if (typeof args.category !== "undefined") {
                category = args.category;
            }

            if (typeof args.collidesWith !== "undefined") {
                collidesWith = args.collidesWith;
            }
        }

        this._x = x;
        this._y = y;
        this._width = this._half_width = 0;
        this._height = this._half_height = 0;

        this.visible = true;
        this.opacity = 1;
        this.blend = args?.blend ?? "normal";

        this._vertices = null;
        this._vertices_check = -1;
        this._rotation = 0;
        this._container = null;
        this._parent_canvas = null;
        this._attached = false;
        this._has_logic = args?.logicEnabled ?? false;
        this._destroyed = false;

        this._has_previous = false;
        this._previous_x = x;
        this._previous_y = y;
        this._previous_rotation = 0;
        this._previous_scale_x = 1;
        this._previous_scale_y = 1;
        this._previous_opacity = 1;

        this._category = category;
        this._collides_with = collidesWith;
    }

    /**
     * The bits of this element's category, for the collision detection (`1`, `2`, `4`, ... or several of them, like
     * `1 | 4`). It collides with the elements whose `collidesWith` has one of them. With `0` (the default), it isn't in
     * the collision detection.
     */
    get category() {
        return this._category;
    }

    set category(category: number) {
        this._category = category;
        CollisionDetection.updateElement(this);
    }

    /**
     * The categories this element collides with (it gets the `collision` event): `2`, or several of them, like `2 | 4`.
     */
    get collidesWith() {
        return this._collides_with;
    }

    set collidesWith(collidesWith: number) {
        this._collides_with = collidesWith;
        CollisionDetection.updateElement(this);
    }

    /**
     * The last polygon used for collision and mouse events. The engine calculates it on demand
     * and caches it until the next update or a change to the shape or its transform. This value
     * can be stale or null. Call `getVertices()` for the current shape.
     */
    get vertices() {
        return this._vertices;
    }

    set vertices(vertices: Vertices | null) {
        this._vertices = vertices;
        this._vertices_check = Game._getCheckNumber();
    }

    /**
     * The vertices, calculated first when they're out of date (the logic may have moved the element since).
     */
    protected _currentVertices() {
        if (this._attached && this._vertices_check !== Game._getCheckNumber()) {
            this._refreshVertices();
        }

        return this._vertices;
    }

    /**
     * Draws just this element.
     *
     * @param renderer What draws on the canvas.
     */
    abstract drawElement(renderer: Renderer): void;

    /**
     * Draws this element, and all of its _children.
     *
     * @param renderer What draws on the canvas.
     */
    draw(renderer: Renderer) {
        this.drawElement(renderer);
    }

    /**
     * Apply this element's opacity, position, scale and rotation to the renderer (used when drawing it).
     * With a fixed update rate (see `Game.setFixedTimestep()`), they're between the ones of the last two steps, so the
     * element moves smoothly on displays that refresh faster than the steps.
     *
     * @param renderer What draws on the canvas.
     */
    protected _applyTransform(renderer: Renderer) {
        const alpha = Game._getRenderAlpha();
        const pose = this._drawnPose(alpha);

        if (this.blend !== "normal") renderer.setBlend?.(this.blend);

        const opacity =
            alpha < 1 && this._has_previous
                ? Utilities.lerp(this._previous_opacity, this.opacity, alpha)
                : this.opacity;
        renderer.multiplyOpacity(drawnOpacity(opacity));
        renderer.translate(pose.x, pose.y);
        renderer.rotate(pose.rotation);
        renderer.scale(pose.scaleX, pose.scaleY);
    }

    // Culling and drawing must use the same position, turn and scale, including in nested containers.
    private _drawnPose(alpha: number) {
        if (alpha >= 1 || !this._has_previous) return this;

        // the rotation goes the short way around (from `3.1` to `-3.1` is a small turn, not almost a whole one)
        const turn = this._rotation - this._previous_rotation;
        const shortestTurn =
            turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI));

        return {
            x: Utilities.lerp(this._snap_x ?? this._previous_x, this._x, alpha),
            y: Utilities.lerp(this._snap_y ?? this._previous_y, this._y, alpha),
            rotation: this._previous_rotation + shortestTurn * alpha,
            scaleX: lerpScale(this._previous_scale_x, this.scaleX, alpha),
            scaleY: lerpScale(this._previous_scale_y, this.scaleY, alpha),
        };
    }

    /** @internal */
    protected _drawnTransform(parent: Readonly<Transform.Matrix>) {
        const { x, y, rotation, scaleX, scaleY } = this._drawnPose(
            Game._getRenderAlpha(),
        );
        return Transform.compose(parent, x, y, rotation, scaleX, scaleY);
    }

    /**
     * Save the current state at the start of a logic step.
     * @internal
     */
    _savePrevious() {
        this._has_previous = true;
        this._snap_x = this._snap_y = undefined;
        this._previous_x = this._x;
        this._previous_y = this._y;
        this._previous_rotation = this._rotation;
        this._previous_scale_x = this.scaleX;
        this._previous_scale_y = this.scaleY;
        this._previous_opacity = this.opacity;
    }

    /** Draw just this property from its new value, leaving other animations alone. @internal */
    [SNAP_TWEEN_PROPERTY](property: string) {
        if (!this._has_previous) return;
        switch (property) {
            case "x":
            case "left":
            case "right":
                this._snap_x = this._x;
                break;
            case "y":
            case "top":
            case "bottom":
                this._snap_y = this._y;
                break;
            case "rotation":
                this._previous_rotation = this._rotation;
                break;
            case "scaleX":
                this._previous_scale_x = this.scaleX;
                break;
            case "scaleY":
                this._previous_scale_y = this.scaleY;
                break;
            case "opacity":
                this._previous_opacity = this.opacity;
                break;
        }
    }

    /**
     * Bound the drawn box without changing the vertices used for collisions and picking.
     * @internal
     */
    _drawnBounds(parent: Readonly<Transform.Matrix> = Transform.IDENTITY) {
        // A custom polygon may extend beyond the local box.
        if (
            this.updateVertices !== Element.prototype.updateVertices ||
            this.toAxisAligned !== Element.prototype.toAxisAligned
        ) {
            const bounds = this.toAxisAligned();
            if (!bounds || Game._getRenderAlpha() >= 1) return bounds;
            // Its world bounds can be translated exactly, but may be too small after a turn or resize.
            const current = this._transformIn(this._parentTransform());
            const drawn = this._drawnTransform(parent);
            if (
                current.a !== drawn.a ||
                current.b !== drawn.b ||
                current.c !== drawn.c ||
                current.d !== drawn.d
            )
                return null;
            const dx = drawn.e - current.e;
            const dy = drawn.f - current.f;
            return {
                minX: bounds.minX + dx,
                maxX: bounds.maxX + dx,
                minY: bounds.minY + dy,
                maxY: bounds.maxY + dy,
            };
        }
        const matrix = this._drawnTransform(parent);
        const { x, y } = Transform.apply(
            matrix,
            this._boxOffsetX(),
            this._boxOffsetY(),
        );
        const margin = this._drawingMargin();
        const halfWidth = Math.abs(this._half_width) + margin;
        const halfHeight = Math.abs(this._half_height) + margin;
        // Project both half-axes onto each world axis. This also covers mirrors and skew from a parent.
        const w =
            Math.abs(matrix.a) * halfWidth + Math.abs(matrix.c) * halfHeight;
        const h =
            Math.abs(matrix.b) * halfWidth + Math.abs(matrix.d) * halfHeight;
        return {
            minX: x - w,
            minY: y - h,
            maxX: x + w,
            maxY: y + h,
        };
    }

    /**
     * How far the drawing can extend beyond the layout box, before scaling and rotation.
     * @internal
     */
    protected _drawingMargin() {
        return 0;
    }

    /**
     * If it's drawn on the way to its current position, turn or scale (see `_applyTransform()`).
     * @internal
     */
    _isBetweenSteps() {
        const pose = this._drawnPose(Game._getRenderAlpha());
        return (
            pose.x !== this._x ||
            pose.y !== this._y ||
            pose.rotation !== this._rotation ||
            pose.scaleX !== this.scaleX ||
            pose.scaleY !== this.scaleY
        );
    }

    /**
     * With a fixed update rate (see `Game.setFixedTimestep()`), the elements are drawn between where they were in
     * the last two steps, so they move smoothly. After moving an element to a new place at once (a respawn, or
     * starting a level), call this to draw it right there, instead of moving there smoothly during the next step.
     * This also clears deltaX and deltaY until the next step. Elements are reset when added to a container/canvas.
     */
    resetInterpolation() {
        this._has_previous = false;
    }

    /**
     * Signed change in local x since the current logic step began, in pixels.
     * Zero before the first step and after resetInterpolation(). Reading it or drawing a frame leaves it unchanged.
     */
    get deltaX() {
        return this._has_previous ? this._x - this._previous_x : 0;
    }

    /** Signed change in local y during this logic step, in pixels. See deltaX. */
    get deltaY() {
        return this._has_previous ? this._y - this._previous_y : 0;
    }

    /**
     * Logic code here (runs every update/tick).
     * Set the `logicEnabled` property to `true` for this to get called.
     *
     * @param _deltaTime Time elapsed since the last update.
     */
    logic(_deltaTime: number) {
        // optional
    }

    /**
     * Check if the element is within the given x/y position.
     */
    intersect(refX: number, refY: number): Element[] {
        const elements: Element[] = [];
        const vertices = this._currentVertices();

        // an element that isn't in a canvas has no vertices
        if (vertices) {
            if (
                CollisionDetection.polygonPoint(vertices, {
                    x: refX,
                    y: refY,
                })
            ) {
                elements.push(this);
            }
        }

        return elements;
    }

    /**
     * Check collision between two elements.
     */
    checkCollision(other: Element) {
        const vertices = this.getVertices();
        const otherVertices = other.getVertices();

        if (!vertices || !otherVertices) {
            return false;
        }

        return CollisionDetection.polygonPolygonList(vertices, otherVertices);
    }

    /**
     * Tells if this element overlaps another one right now, for a game that checks it in its own logic (the player
     * against the cars, after moving them). It uses the current position, scale and rotation of both elements and of
     * the containers they're in, and the same shapes as the collision detection (a circle is a 16-sided polygon, a
     * container is the shapes of its children). Pass `{ respectFilters: true }` to check the categories and masks too.
     * No events are dispatched. A destroyed element doesn't overlap anything.
     *
     *     if ( player.overlaps( car ) ) {
     *         loseLife();
     *     }
     *
     *     const hit = cars.some( player.overlaps, player );
     */
    overlaps(other: Element): boolean;
    overlaps(
        other: Element,
        options?: CollisionDetection.QueryOptions,
    ): boolean;
    overlaps(other: Element, options?: CollisionDetection.QueryOptions) {
        if (!canQuery(this, other, options?.respectFilters)) {
            return false;
        }

        this._refreshVertices();
        other._refreshVertices();

        return this.checkCollision(other);
    }

    /**
     * Calculate the vertices from the current position/scale/rotation of this element, and of the containers it's in.
     * @internal
     */
    _refreshVertices() {
        this.updateVertices(this._parentTransform());
    }

    protected _parentTransform(): Readonly<Transform.Matrix> {
        const parent = this._container;
        if (parent === null) {
            return Transform.IDENTITY;
        }
        const outer = parent._parentTransform();
        if (
            parent.x === 0 &&
            parent.y === 0 &&
            parent.rotation === 0 &&
            parent.scaleX === 1 &&
            parent.scaleY === 1
        ) {
            return outer;
        }

        return parent._transformIn(outer);
    }

    /** Center of the box in canvas coordinates for the spatial grid. @internal */
    _collisionCenter(): { x: number; y: number } {
        // A custom polygon can be anywhere relative to the element's origin.
        // Keep the cheap center calculation for the built-in rectangular shapes.
        if (this.updateVertices !== Element.prototype.updateVertices) {
            const bounds = this.toAxisAligned();
            if (bounds) {
                return {
                    x: (bounds.minX + bounds.maxX) / 2,
                    y: (bounds.minY + bounds.maxY) / 2,
                };
            }
        }

        const x = this._boxOffsetX();
        const y = this._boxOffsetY();
        if (x === 0 && y === 0) {
            return this._originOnCanvas();
        }

        return Transform.apply(
            this._transformIn(this._parentTransform()),
            x,
            y,
        );
    }

    /** World position of the element's origin, including all parent transforms. */
    getWorldOrigin() {
        const { x, y } = this._originOnCanvas();
        return { x, y };
    }

    // A centered child shares its container's origin even when the container rotates.
    protected _originOnCanvas(): { x: number; y: number } {
        if (this._container && this.x === 0 && this.y === 0) {
            return this._container._originOnCanvas();
        }

        const parent = this._parentTransform();
        return parent === Transform.IDENTITY
            ? this
            : Transform.apply(parent, this.x, this.y);
    }

    /** The front element that listens under a pointer, out of this one and its children. @internal */
    _pointerTarget(
        x: number,
        y: number,
        listens: (element: Element) => boolean,
    ): Element | null {
        return listens(this) && this._isVisibleAt(x, y) ? this : null;
    }

    /** @internal */
    _isVisibleAt(x: number, y: number) {
        return (
            this.visible && !this._destroyed && this.intersect(x, y).length > 0
        );
    }

    mouseClickEvents(x: number, y: number, event: MouseEvent) {
        if (this.hasListeners(event.type)) {
            const elements = this.intersect(x, y);

            if (elements.length > 0) {
                elements[0].dispatchMouseClickEvent(event);

                return true;
            }
        }

        return false;
    }

    dispatchMouseOverEvent() {
        if (this._container) {
            this._container.dispatchMouseOverEvent();
        }

        this.dispatchEvent("mouseover", { element: this });
    }

    dispatchMouseOutEvent() {
        if (this._container) {
            this._container.dispatchMouseOutEvent();
        }

        this.dispatchEvent("mouseout", { element: this });
    }

    dispatchMouseMoveEvent() {
        if (this._container) {
            this._container.dispatchMouseMoveEvent();
        }

        this.dispatchEvent("mousemove", { element: this });
    }

    /**
     * @param event Either a mouse up, mouse down or click event.
     */
    dispatchMouseClickEvent(event: MouseEvent) {
        if (this._getOwnerScene()?._isCause(event)) {
            return;
        }

        if (this._container) {
            this._container.dispatchMouseClickEvent(event);
        }

        this.dispatchEvent(event.type, { event: event });
    }

    /**
     * Set the width and height at the same time.
     */
    setDimensions(width: number, height: number) {
        this._width = width;
        this._half_width = width / 2;
        this._height = height;
        this._half_height = height / 2;
        this._shapeChanged();
    }

    /**
     * Calculates an axis-aligned rectangle from the rotated shape.
     */
    toAxisAligned() {
        const vertices = this._currentVertices();

        // an element that isn't in a canvas has no vertices
        if (vertices === null || vertices.length === 0) {
            return null;
        }

        const length = vertices.length;
        const firstVertex = vertices[0];
        let minX = firstVertex.x;
        let maxX = minX;
        let minY = firstVertex.y;
        let maxY = minY;

        for (let a = 1; a < length; a++) {
            const vertex = vertices[a];
            const x = vertex.x;
            const y = vertex.y;

            if (x < minX) {
                minX = x;
            } else if (x > maxX) {
                maxX = x;
            }

            if (y < minY) {
                minY = y;
            } else if (y > maxY) {
                maxY = y;
            }
        }

        return {
            minX: minX,
            maxX: maxX,
            minY: minY,
            maxY: maxY,
        };
    }

    get scaleX() {
        return this._scale_x;
    }
    set scaleX(value: number) {
        this._scale_x = value;
        this._positionChanged();
    }

    get scaleY() {
        return this._scale_y;
    }
    set scaleY(value: number) {
        this._scale_y = value;
        this._positionChanged();
    }

    /**
     * @returns Rotation in radians.
     */
    get rotation() {
        return this._rotation;
    }

    /**
     * @param angle Rotation in radians.
     */
    set rotation(angle: number) {
        this._rotation = angle;
        this._positionChanged();
    }

    /**
     * Rotate the element to a given angle, in radians.
     *
     * @param radians Rotation in radians.
     */
    rotate(radians: number) {
        this.rotation = radians;
    }

    /**
     * Rotate the element to a given angle, in degrees.
     *
     * @param degrees Rotation in degrees.
     */
    rotateDegrees(degrees: number) {
        this.rotation = (Math.PI / 180) * degrees;
    }

    /**
     * Destroy this element. Right away, it's marked as destroyed (`isDestroyed()` returns `true`), it stops colliding,
     * and its tweens are stopped (so a tween's `.call()` doesn't run for it anymore). At the end of the current frame
     * it's taken out of its container/canvas and out of the collision detection. It's safe to call from the
     * logic/event code.
     *
     * A destroyed element can't be added again. To take an element out of the game and add it back later, use
     * `removeChild()` on its container/canvas (or `Game.removeElement()`) instead.
     */
    destroy() {
        if (!this._destroyed) {
            this._destroyed = true;

            Tween.removeTweens(this);
            Game._safeDestroy(this);
        }
    }

    /**
     * Does the actual destruction (see `destroy()`). Don't call this directly, use the `destroy()` method instead.
     * @internal
     */
    _destroyNow() {
        this._destroyed = true;
        this._detachFromParent();

        // the tweens added since `destroy()`
        Tween.removeTweens(this);
    }

    /**
     * Tells if this element was destroyed (with `destroy()`).
     * A detached element (with `removeChild()`) isn't destroyed.
     */
    isDestroyed() {
        return this._destroyed;
    }

    /**
     * The scene it's in, directly or through containers.
     * @internal
     */
    _getOwnerScene(): Scene | null {
        return this._container
            ? this._container._getOwnerScene()
            : this._owner_scene;
    }

    /** @internal */
    _isInPausedScene() {
        return this._getOwnerScene()?.paused ?? false;
    }

    /**
     * Take this element out of its container or canvas, if it's in one.
     *
     * @return If it was in a container/canvas.
     * @internal
     */
    _detachFromParent() {
        if (this._container !== null) {
            return this._container.removeChild(this);
        }

        if (this._parent_canvas !== null) {
            return this._parent_canvas.removeChild(this);
        }

        this._owner_scene = null; // it can still have one when another `init()` took it off the canvas

        return false;
    }

    /**
     * Called when the element becomes part of a canvas (directly or through containers).
     * @internal
     */
    _attach() {
        if (!this._attached) {
            this._attached = true;
            this._vertices_check = -1;

            CollisionDetection.addElement(this);
        }
    }

    /**
     * Called when the element stops being part of a canvas.
     * @internal
     */
    _detach(cleanup?: Cleanup) {
        if (this._attached) {
            this._attached = false;

            // they're out of date, and are calculated again when it's added back
            this._vertices = null;
            this._vertices_check = -1;

            if (cleanup)
                cleanup.attempt(() => CollisionDetection.removeElement(this));
            else CollisionDetection.removeElement(this);
        }
    }

    /**
     * Throws if this element can't be added to the given parent (a container or canvas).
     * @internal
     */
    _checkCanBeAdded() {
        if (this._destroyed) {
            throw new Error(
                "Can't add an element that was destroyed. To take an element out of the game and add it back later, use removeChild() instead of destroy().",
            );
        }
    }

    /**
     * Copy the properties that every element has (opacity, visibility, scale, rotation and collision settings) to a clone.
     */
    protected _copyPropertiesTo(element: Element) {
        element.opacity = this.opacity;
        element.blend = this.blend;
        element.visible = this.visible;
        element.scaleX = this.scaleX;
        element.scaleY = this.scaleY;
        element._rotation = this._rotation;
        element.category = this.category;
        element.collidesWith = this.collidesWith;
        element.cullable = this.cullable;
        element.parallax = this.parallax;
        element.debugColor = this.debugColor;
        element.logicEnabled = this.logicEnabled;
    }

    /**
     * Create a clone of this element.
     */
    abstract clone(): Element;

    /**
     * Calculate the vertices of this element on the canvas: the corners of its box, where they're drawn.
     *
     * @param parent The transform of its container, from the canvas (`Transform.IDENTITY`, the default, for an
     *        element on the canvas). A custom shape puts its points through `Transform.compose()` and `apply()`.
     */
    updateVertices(parent: Readonly<Transform.Matrix> = Transform.IDENTITY) {
        // like `Transform.compose()`, without a matrix for each element (there can be many)
        const rotation = this._rotation;
        const cos = rotation === 0 ? 1 : Math.cos(rotation);
        const sin = rotation === 0 ? 0 : Math.sin(rotation);
        const scaleX = this.scaleX;
        const scaleY = this.scaleY;
        const a = (parent.a * cos + parent.c * sin) * scaleX;
        const b = (parent.b * cos + parent.d * sin) * scaleX;
        const c = (parent.c * cos - parent.a * sin) * scaleY;
        const d = (parent.d * cos - parent.b * sin) * scaleY;
        const e = parent.a * this._x + parent.c * this._y + parent.e;
        const f = parent.b * this._x + parent.d * this._y + parent.f;

        // the box is around its center, which is off the position for an element that's drawn off it (a text)
        const centerX = this._boxOffsetX();
        const centerY = this._boxOffsetY();
        const left = centerX - this._half_width;
        const right = centerX + this._half_width;
        const top = centerY - this._half_height;
        const bottom = centerY + this._half_height;

        // in clockwise order (unless it's flipped)
        this.vertices = [
            { x: a * left + c * top + e, y: b * left + d * top + f },
            { x: a * right + c * top + e, y: b * right + d * top + f },
            { x: a * right + c * bottom + e, y: b * right + d * bottom + f },
            { x: a * left + c * bottom + e, y: b * left + d * bottom + f },
        ];
    }

    /**
     * This element's transform on the canvas, as it's drawn (moved to its position, turned, and scaled along its own
     * sides), in its parent's.
     */
    protected _transformIn(parent: Readonly<Transform.Matrix>) {
        return Transform.compose(
            parent,
            this._x,
            this._y,
            this._rotation,
            this.scaleX,
            this.scaleY,
        );
    }

    /**
     * How far the center of the element's box (its shape, and its `left`/`top`/`right`/`bottom`) is from its position,
     * horizontally, before it's scaled and turned: `0` for the elements drawn around their position. A `Text` is drawn
     * from its position, according to its alignment.
     */
    protected _boxOffsetX() {
        return 0;
    }

    /**
     * How far the center of the element's box is from its position, vertically. See `_boxOffsetX()`.
     */
    protected _boxOffsetY() {
        return 0;
    }

    /**
     * Get the vertices of this element (a list with its polygon, or the ones of a container's children), calculated
     * first when they're out of date. `null` when it isn't in a canvas.
     */
    getVertices(): Vertices[] | null {
        const vertices = this._currentVertices();

        if (vertices) {
            return [vertices];
        }

        return null;
    }

    /**
     * Let the collision detection know the position changed (some algorithms keep track of the positions).
     */
    protected _positionChanged() {
        this._invalidateTransform();
        this._shapeChanged();
    }

    /** A parent's transform also moves its descendants on the canvas. @internal */
    _invalidateTransform() {
        this._vertices_check = -1;
    }

    /** Call this when custom shape data changes, to refresh hit tests and the spatial grid. */
    protected _shapeChanged() {
        this._vertices_check = -1;
        CollisionDetection.updateElement(this);
        for (let parent = this._container; parent; parent = parent._container) {
            if (parent.category !== 0) {
                CollisionDetection.updateElement(parent);
            }
        }
    }

    /**
     * Move the unit to the given x/y position.
     */
    setPosition(x: number, y: number) {
        if (x === this._x && y === this._y) return;

        this._x = x;
        this._y = y;

        this._positionChanged();
    }

    /**
     * Adds to the current position.
     */
    addToPosition(x: number, y: number) {
        this.setPosition(this._x + x, this._y + y);
    }

    set x(x: number) {
        if (x === this._x) return;

        this._x = x;

        this._positionChanged();
    }

    get x() {
        return this._x;
    }

    set y(y: number) {
        if (y === this._y) return;

        this._y = y;

        this._positionChanged();
    }

    get y() {
        return this._y;
    }

    get width() {
        return this._width;
    }

    set width(width: number) {
        this._width = width;
        this._half_width = width / 2;
        this._shapeChanged();
    }

    get height() {
        return this._height;
    }

    set height(height: number) {
        this._height = height;
        this._half_height = height / 2;
        this._shapeChanged();
    }

    get halfWidth() {
        return this._half_width;
    }

    get halfHeight() {
        return this._half_height;
    }

    /**
     * The position model is center-origin (`x`/`y` is the center), except for a `Text`, which is drawn from its
     * position according to its alignment. `left` is the `x` of the left edge of its box (`x - halfWidth`), and setting
     * it moves the element so its left edge is there. With `top`, `right` and `bottom`, it's convenient for top-left
     * based games. They don't consider the rotation or scale.
     */
    get left() {
        return this._x + this._boxOffsetX() - this.halfWidth;
    }

    set left(left: number) {
        this.x = left + this.halfWidth - this._boxOffsetX();
    }

    /**
     * The `y` of the top edge (`y - halfHeight`). See `left`.
     */
    get top() {
        return this._y + this._boxOffsetY() - this.halfHeight;
    }

    set top(top: number) {
        this.y = top + this.halfHeight - this._boxOffsetY();
    }

    /**
     * The `x` of the right edge (`x + halfWidth`). See `left`.
     */
    get right() {
        return this._x + this._boxOffsetX() + this.halfWidth;
    }

    set right(right: number) {
        this.x = right - this.halfWidth - this._boxOffsetX();
    }

    /**
     * The `y` of the bottom edge (`y + halfHeight`). See `left`.
     */
    get bottom() {
        return this._y + this._boxOffsetY() + this.halfHeight;
    }

    set bottom(bottom: number) {
        this.y = bottom - this.halfHeight - this._boxOffsetY();
    }

    /**
     * The element's axis-aligned bounding box in top-left form (does not consider rotation or scale).
     * Unlike `toAxisAligned()` (which is rotation-aware and returns min/max), this is the simple
     * top-left box that top-left/grid based ports usually want.
     */
    getBoundingBox() {
        return {
            x: this.left,
            y: this.top,
            width: this.width,
            height: this.height,
        };
    }
}

/**
 * The canvas ignores a `globalAlpha` outside of 0 to 1 (it keeps the one it had), so an opacity past them (from a tween
 * with an ease function that goes past the end value, like `backOut`) would be drawn fully opaque.
 */
function drawnOpacity(opacity: number) {
    return Utilities.clamp(opacity, 0, 1);
}

/**
 * A scale that changes sign (a sprite flipped with `scaleX = -1`) isn't blended, or it would be drawn squashed (going
 * through `0`) between the two steps.
 */
function lerpScale(from: number, to: number, alpha: number) {
    return from * to < 0 ? to : Utilities.lerp(from, to, alpha);
}
