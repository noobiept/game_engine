import { drawDebug, type DebugOptions } from "./debug.js";
import type { Camera } from "./camera.js";
import { Element } from "./element.js";
import { EventDispatcher } from "./event_dispatcher.js";
import type { PointerData, PointerAction } from "./pointer.js";
import { takeOut } from "./element_list.js";
import {
    _createRenderer,
    type FrameRenderer,
    type Renderer,
    type RendererInfo,
} from "./renderer/renderer.js";
import type { Vector } from "./vector.js";
import * as Utilities from "@drk4/utilities";

/**
 * Get the elements given as `Element`, `...Element` or `Element[]`, in a new array (the given array can be one that
 * changes while the elements are added/removed, like the `getAllChildren()` of the same canvas).
 */
function normalizeElements(args: (Element | readonly Element[])[]): Element[] {
    if (args.length === 1 && Array.isArray(args[0])) {
        return (args[0] as readonly Element[]).slice();
    }

    return args as Element[];
}

export interface CanvasArgs {
    width: number;
    height: number;
    label?: string; // what the canvas shows, for screen readers (it's an image named after it, `role="img"`)
    /** Optional CSS color painted behind the children, before lighting. */
    backgroundColor?: string | null;
    collectStats?: boolean;
    ambientLight?: string | null; // lights the canvas (see `ambientLight`): `null` by default
}

/**
 * When you call `Game.init()`, a canvas is already added, which you can use to add elements. If you need more than one canvas, then you can create a new canvas object and add to the game.
 *
 * Basic Usage:
 *
 *     const canvas1 = Game.getCanvas();
 *     const canvas2 = new Game.Canvas({
 *             width: 400,
 *             height: 400
 *         });
 *     Game.addCanvas( canvas2 );
 *
 *     const container = new Game.Container();
 *
 *     canvas2.addChild( container );
 *
 * Examples -- `multiple_canvas`
 */
export class Canvas extends EventDispatcher {
    /** @internal */
    _canvas: HTMLCanvasElement;
    private readonly _renderer: FrameRenderer;
    private readonly _info: RendererInfo;
    private _drawing = false;

    protected _width: number;
    protected _height: number;

    protected _children: Element[];

    /** Disabling input cancels this canvas's active drags, leaving other layers alone. */
    eventsEnabled: boolean;
    updateOnLoop: boolean; // if it calls the .logic() and .draw() on the game loop (if false, then you need to call it manually)

    constructor(args: CanvasArgs) {
        super();
        this._canvas = document.createElement("canvas");
        this._canvas.className = "Game-Canvas";
        const renderer = _createRenderer(this._canvas);
        // Fail during setup, while Game.init() can still fall back or keep the previous game.
        renderer.validateSize?.(args.width, args.height);
        this._renderer = renderer;
        this._info = Object.freeze({
            type: renderer.type,
            get stats() {
                return renderer.stats;
            },
            get lightCount() {
                return renderer.lightCount;
            },
        });

        this._canvas.width = this._width = args.width;
        this._canvas.height = this._height = args.height;

        // screen readers can't tell what's drawn on it, so tell them what it is (a canvas without a label is left out)
        if (typeof args.label !== "undefined") {
            this._canvas.setAttribute("role", "img");
            this._canvas.setAttribute("aria-label", args.label);
        }

        this._children = [];

        this.eventsEnabled = true;
        this.updateOnLoop = true;

        this.ambientLight = args.ambientLight ?? null;
        this.backgroundColor = args.backgroundColor ?? null;
        this.collectStats = args.collectStats ?? false;
    }

    /**
     * The light that reaches everything on this canvas, a CSS color: `null` (the default) doesn't light the canvas.
     * Once it's set, what's drawn on the canvas is multiplied by it, and by the lights (`Game.Light`) where they reach:
     * black is pitch dark but for the lights, and white leaves the colors as they are. Where nothing is drawn is dark
     * too, so the canvas isn't transparent: draw what isn't lit (a menu, the score) on another canvas, on top of it.
     */
    ambientLight: string | null;
    /** Optional world view. The background and draw callback stay in screen space. */
    camera: Camera | null = null;
    /** World-space diagnostics drawn above the children, before the screen-space callback. */
    readonly debug: DebugOptions = {
        showCollisions: false,
        showBounds: false,
        showOrigins: false,
    };

    /** A CSS color behind the children, lit along with them. With `null` (the default), leave the canvas clear. */
    backgroundColor: string | null;

    /** Count renderer work starting with the next frame. Read the result from `getRenderer().stats`. Off by default. */
    collectStats: boolean;

    /**
     * Add elements to this canvas (drawn on top of the current elements).
     * An element that is already in a container/canvas is taken out of it first (adding a current child moves it to the front).
     *
     *     addChild( element );
     *     addChild( element1, element2 );
     *     addChild( [ element1, element2 ] );
     *
     * Throws if an element was destroyed (with `destroy()`).
     *
     * @param children Either an `Element`, or `...Element` or an `Element[]`
     */
    addChild(children: Element | readonly Element[]): void;
    addChild(...elements: Element[]): void;
    addChild(...args: (Element | readonly Element[])[]) {
        const elements = normalizeElements(args);

        for (const element of elements) {
            element._checkCanBeAdded();
            element._detachFromParent();

            this._children.push(element);
            element._parent_canvas = this;
            element.resetInterpolation(); // its position is in this canvas' space now
            element._attach();
        }
    }

    /**
     * Detach elements from this canvas, right away. They're no longer drawn, updated or considered in the collision
     * detection, but they aren't destroyed, so they can be added again later. Elements that aren't directly in this
     * canvas are ignored. To destroy an element, call its `destroy()` method instead.
     *
     *     removeChild( element );
     *     removeChild( element1, element2 );
     *     removeChild( [ element1, element2 ] );
     *
     * @param children Either an `Element` or `...Element` or an `Element[]`
     * @return If any of the elements was in this canvas (and was detached).
     */
    removeChild(children: Element | readonly Element[]): boolean;
    removeChild(...elements: Element[]): boolean;
    removeChild(...args: (Element | readonly Element[])[]) {
        const elements = normalizeElements(args);
        let removed = false;

        for (const element of elements) {
            const index = this._children.indexOf(element);

            if (index < 0) {
                continue;
            }

            this._children.splice(index, 1);
            element._parent_canvas = null;
            element._detach();
            removed = true;
        }

        return removed;
    }

    /**
     * Detach these elements together, going through the children once (the game does it with the elements destroyed
     * in an update, at its end).
     * @internal
     */
    _removeChildren(elements: ReadonlySet<Element>) {
        for (const element of takeOut(this._children, elements)) {
            element._parent_canvas = null;
            element._detach();
        }
    }

    /**
     * Move an element to the front (drawn on top of the other elements).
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
     * Move an element to the back (drawn behind the other elements).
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
     * Move an element to a specific draw position (0 is the back, higher values are more to the front).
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
     * Get all the child elements that are in a given x/y position.
     */
    getChildrenIn(x: number, y: number) {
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

    /**
     * Calculate the vertices of all the elements, from where they are now (they're calculated when they're needed, so
     * this isn't required).
     */
    updateVertices() {
        for (let a = this._children.length - 1; a >= 0; a--) {
            this._children[a].updateVertices();
        }
    }

    /**
     * Call the logic of the elements added to this canvas (normally on the game loop).
     *
     * @param deltaTime Time elapsed since the last update.
     */
    logic(deltaTime: number) {
        // go through a copy, since the logic code can add/remove elements
        const children = this._children.slice();

        for (let a = children.length - 1; a >= 0; a--) {
            const element = children[a];

            // skip the ones that were detached or destroyed in the meantime
            if (
                element.logicEnabled === true &&
                element._parent_canvas === this &&
                !element._destroyed
            ) {
                element.logic(deltaTime);
            }
        }
        this.camera?.update(deltaTime);
    }

    /**
     * Save the current state of the elements at the start of a logic step.
     * @internal
     */
    _savePrevious() {
        this.camera?._savePrevious();
        for (const element of this._children) {
            element._savePrevious();
        }
    }

    /**
     * Clear the canvas and draw its visible elements. An optional callback draws on top of them,
     * before lighting and presentation. Draw synchronously and use the renderer only during the callback.
     * Set `updateOnLoop = false` to keep a manually drawn frame until the next call.
     */
    draw(afterChildren?: (renderer: Required<Renderer>) => void) {
        if (this._drawing) {
            throw new Error("This canvas is already drawing a frame.");
        }
        const renderer = this._renderer;
        this._drawing = true;

        try {
            if (this.collectStats) {
                renderer.frameStats = {
                    drawCalls: 0,
                    textureUploads: 0,
                    drawingCacheHits: 0,
                    drawingCacheMisses: 0,
                    textCacheHits: 0,
                    textCacheMisses: 0,
                };
            }
            renderer.beginFrame(this.ambientLight);
            if (this.backgroundColor !== null) {
                renderer.save();
                renderer.fillRect(
                    0,
                    0,
                    this.width,
                    this.height,
                    this.backgroundColor,
                );
                renderer.restore();
            }

            const { camera, debug } = this;
            this._drawLayers((element) => {
                const visible =
                    element.visible &&
                    (!camera ||
                        !element.cullable ||
                        camera.isVisible(
                            element._drawnBounds(),
                            element.parallax,
                        ));
                if (visible) element.draw(renderer);
            });
            if (debug.showCollisions || debug.showBounds || debug.showOrigins) {
                this._drawLayers((element) =>
                    drawDebug(renderer, [element], debug),
                );
            }

            if (afterChildren) {
                renderer.save();
                try {
                    afterChildren(renderer);
                } finally {
                    renderer.restore();
                }
            }
            renderer.endFrame();
            renderer.stats =
                renderer.frameStats && Object.freeze(renderer.frameStats);
        } finally {
            renderer.frameStats = null;
            this._drawing = false;
        }
    }

    /**
     * Go through the children, with each one's view of the camera. The ones that the camera has passed are skipped.
     */
    private _drawLayers(draw: (element: Element) => void) {
        const { camera, _renderer: renderer } = this;
        const { length } = this._children;
        let parallax: number | undefined; // the one of the current view

        if (camera) renderer.save();
        try {
            for (let a = 0; a < length; a++) {
                const element = this._children[a];
                if (camera && element.parallax !== parallax) {
                    if (parallax !== undefined) {
                        renderer.restore();
                        renderer.save();
                    }
                    parallax = element.parallax;
                    camera._apply(renderer, parallax);
                }
                if (!camera || camera.zoomAt(element.parallax) > 0)
                    draw(element);
            }
        } finally {
            if (camera) renderer.restore();
        }
    }

    /**
     * Convert a mouse or pointer event's client coordinates into this canvas' drawing coordinates.
     * Accounts for the canvas' offset and CSS scale on each axis. With no layout, one client pixel is one canvas pixel.
     */
    clientToCanvas(clientX: number, clientY: number) {
        const rect = this._canvas.getBoundingClientRect();
        // A canvas without layout (for example in jsdom) uses its natural size.
        return {
            x:
                (clientX - rect.left) *
                (rect.width ? this._canvas.width / rect.width : 1),
            y:
                (clientY - rect.top) *
                (rect.height ? this._canvas.height / rect.height : 1),
        };
    }

    /** Convert client coordinates to world coordinates, including the camera view (of an element's `parallax`). */
    clientToWorld(clientX: number, clientY: number, parallax = 1) {
        const point = this.clientToCanvas(clientX, clientY);
        return this.camera?.screenToWorld(point.x, point.y, parallax) ?? point;
    }

    /** Listen for pointer input anywhere on this canvas. Enable it with `pointerEvents` in Game.init(). */
    override addEventListener(
        type: PointerAction,
        listener: (data: PointerData) => void,
    ) {
        return super.addEventListener(type, listener);
    }

    /** Remove one pointer listener, or all listeners for the action. */
    override removeEventListener(
        type: PointerAction,
        listener?: (data: PointerData) => void,
    ) {
        return super.removeEventListener(type, listener);
    }

    /** The front listener under the pointer, in the same view as the drawing. @internal */
    _pointerTarget(
        point: Vector,
        listens: (element: Element) => boolean,
    ): Element | null {
        for (let i = this._children.length - 1; i >= 0; i--) {
            const child = this._children[i];
            const position = this._toLayer(child, point);
            if (!position) continue;
            const target = child._pointerTarget(
                position.x,
                position.y,
                listens,
            );
            if (target) return target;
        }
        return null;
    }

    /**
     * The elements drawn at a point of the page, the ones in front first.
     * @internal
     */
    _getChildrenAt(clientX: number, clientY: number) {
        const point = this.clientToCanvas(clientX, clientY);

        return this._children
            .slice()
            .reverse()
            .flatMap((element) => {
                const position = this._toLayer(element, point);
                return position
                    ? element.intersect(position.x, position.y)
                    : [];
            });
    }

    /**
     * A point of the canvas, in the coordinates of a child. There's none if the camera has passed it.
     */
    private _toLayer({ parallax }: Element, point: Vector) {
        const { camera } = this;
        if (!camera) return point;
        return camera.zoomAt(parallax) > 0
            ? camera.screenToWorld(point.x, point.y, parallax)
            : null;
    }

    /**
     * Receives a mouse event. Move it along to this canvas elements, to see if there's an element that has listeners to it.
     *
     * @param event The mouse event triggered.
     */
    mouseClickEvents(event: MouseEvent) {
        // go through a copy, since the listeners can add/remove elements
        const elements = this._children.slice();
        const point = this.clientToCanvas(event.clientX, event.clientY);

        // find the element on the x/y position
        for (let a = elements.length - 1; a >= 0; a--) {
            const element = elements[a];
            const position = this._toLayer(element, point);

            if (
                position &&
                element._parent_canvas === this &&
                element.mouseClickEvents(position.x, position.y, event)
            ) {
                break;
            }
        }
    }

    /**
     * Change the canvas dimensions (width/height). With WebGPU, a size above the device's
     * texture limit throws a RangeError and leaves the current size unchanged.
     *
     * @param width The new width.
     * @param height The new Height.
     */
    updateDimensions(width: number, height: number) {
        this._renderer.validateSize?.(width, height);
        this._canvas.width = this._width = width;
        this._canvas.height = this._height = height;
        if (this.camera) {
            this.camera.width = width;
            this.camera.height = height;
        }
    }

    /**
     * Get a random x/y position that is within the canvas.
     *
     * @param random A generator from the utilities' `seededRandom()`, for the same positions from the same seed (a
     * level made from a seed, or a replay). `Math.random()` by default.
     * @return The random x/y position.
     */
    getRandomPosition(random?: Utilities.SeededRandom) {
        const randomInt = random?.int ?? Utilities.getRandomInt;

        return {
            x: randomInt(0, this._width),
            y: randomInt(0, this._height),
        };
    }

    /**
     * @param x The x position.
     * @param y The y position.
     * @return If this position is located inside the canvas or not.
     */
    isInCanvas(x: number, y: number) {
        if (x < 0 || x > this._width || y < 0 || y > this._height) {
            return false;
        }

        return true;
    }

    /**
     * The canvas width.
     */
    get width() {
        return this._width;
    }

    /**
     * The canvas height.
     */
    get height() {
        return this._height;
    }

    /**
     * @return The canvas html element.
     */
    getHtmlCanvasElement() {
        return this._canvas;
    }

    /**
     * @return The renderer type, light count and optional statistics from the last frame. Use `draw()` to draw a frame.
     */
    getRenderer(): RendererInfo {
        return this._info;
    }

    /**
     * @return The elements added to this canvas (in the drawing order, from the back to the front). It's the canvas'
     *         own list, so it changes when elements are added/removed. Copy it (with `slice()`) to keep the current
     *         elements.
     */
    getAllChildren(): readonly Element[] {
        return this._children;
    }
}
