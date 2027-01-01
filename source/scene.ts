import { currentEvents, trackEvent, watchInputs } from "./browser_event.js";
import type { Canvas } from "./canvas.js";
import { Cleanup } from "./cleanup.js";
import type { Element } from "./element.js";
import { EventDispatcher } from "./event_dispatcher.js";
import * as Game from "./game.js";
import {
    _dropPresses,
    Input,
    type KeyboardKeys,
    type KeyboardOptions,
} from "./keyboard.js";
import type { PointerAction, PointerData } from "./pointer.js";
import { TIME_TOLERANCE } from "./time.js";

export interface SceneLoopOptions extends Game.GameLoopOptions {
    /** Go on calling it while the scene is paused, for example to resume with a gamepad. `false` by default. */
    whilePaused?: boolean;
}

export interface SceneInputOptions extends KeyboardOptions {
    /** Keep pending actions and holds across pause and resume, for example for menu controls. */
    whilePaused?: boolean;
}

/** The options of `Scene.listen()`. The scene removes the listener itself, so there's no `signal`. */
export type SceneListenOptions = Omit<AddEventListenerOptions, "signal">;

// Look up the name and payload together. Indexing this type keeps generic helpers
// (T extends Element or HTMLElement) free to listen for custom events. On a canvas
// check literal names, but still accept a name widened to string in a loop.
type SceneEvent<T, Name extends string> = T extends Canvas
    ? { type: string extends Name ? string : PointerAction; data: PointerData }
    : { type: string; data: any };

let current: Scene | null = null;
let next: Scene | null | undefined;
let changing = false;
let deferred = 0; // a frame can include several canvases, and a canvas can draw another one

/**
 * One screen of a game: a menu, a level, "game over". What's added through the scene is removed when the game goes to
 * another one: elements (with their tweens), callbacks and listeners. What's added with `Game.addElement()` or
 * `Game.addToGameLoop()` stays.
 *
 * Basic Usage:
 *
 *     class Level extends Game.Scene {
 *         override enter() {
 *             const player = new Game.Circle({ x: 50, y: 50, radius: 10, color: "green" });
 *
 *             this.addElement(player);
 *             this.addToGameLoop((deltaTime) => { player.x += 50 * deltaTime; });
 *             this.listen(window, "keydown", ({ key, repeat }) => {
 *                 if (key === "p" && !repeat) this.paused = !this.paused;
 *                 if (key === "Escape") Game.setScene(new Menu());
 *             });
 *         }
 *     }
 *
 *     Game.setScene(new Level());
 *
 * Examples -- `snake`, `2048`, `minesweeper`, `tower_defense`, `gem_tower_defense`, `echo_woods`
 */
export class Scene {
    /**
     * Stop the callbacks of the scene, and the logic, tweens and `collision` events of its elements. They go on from
     * the same point. It's still drawn, and its listeners still work, so a key can resume it. Sounds, the camera and
     * what's outside of the scene go on, and so does the `timeout` of a `Text`.
     */
    paused = false;

    private _active = false;
    private _elapsedMilliseconds = 0;
    private _fractionalMilliseconds = 0;
    private _gameplayInputs?: Set<Input<string>>;
    private _exits: (() => void)[] = [];
    private _causes?: WeakSet<Event>; // the browser events that led to this scene, which aren't for it

    /** Whether it's the current scene. Check it after an `await`, as the game can be in another scene by then. */
    get active() {
        return this._active;
    }

    /** Whole milliseconds of game time since enter(), excluding steps that started paused. */
    get elapsedMilliseconds() {
        return this._elapsedMilliseconds;
    }

    /** Advance once at the start of each logic step. @internal */
    _advanceSceneTime(deltaTime: number) {
        if (this.paused) return;
        // Carry only the fraction so that sub-millisecond steps stay precise in long runs.
        const ms = this._fractionalMilliseconds + deltaTime * 1000;
        const whole = Math.max(0, Math.floor(ms + TIME_TOLERANCE * 1000));
        this._elapsedMilliseconds += whole;
        this._fractionalMilliseconds = ms - whole;
    }

    /** Set the screen up. To override. */
    enter() {}

    /** Called before the scene is removed, while everything is still there. To override, when that's needed. */
    exit() {}

    /**
     * Add elements to a canvas, for as long as the scene lasts. They're destroyed when it ends. One that's taken out
     * of the canvas before that (with `Game.removeElement()`) no longer belongs to the scene. Neither does one that's
     * added again with the canvas' own `addChild()`, so move it to the front with `bringToFront()`.
     *
     * @param canvasId The canvas, the first one by default.
     */
    addElement(element: Element | readonly Element[], canvasId?: number) {
        this._checkActive();

        const elements = Array.isArray(element)
            ? (element as readonly Element[]).slice()
            : [element as Element];

        // one at a time, as the ones before one that can't be added belong to the scene too
        for (const one of elements) {
            Game.addElement(one, canvasId);
            one._owner_scene = this;
        }
    }

    /**
     * Add a callback to the game loop, for as long as the scene lasts. For a timeout, set `interval` to `false`.
     *
     * @param callback It receives the time since the last update, in seconds.
     */
    addToGameLoop(
        callback: (deltaTime: number) => any,
        options?: SceneLoopOptions,
    ) {
        this._checkActive();
        Game._addSceneCallback(this, callback, options);
    }

    /**
     * Create controls that are destroyed on exit. They require a fresh keyboard press by default and clear on
     * both pause and resume. Use `whilePaused` for controls that should keep their state across these changes.
     */
    createInput<Action extends string>(
        actions: Record<Action, KeyboardKeys>,
        options?: SceneInputOptions,
    ) {
        this._checkActive();
        const input = new Input(actions, {
            ...options,
            requireFreshPress: options?.requireFreshPress ?? true,
        });
        if (!options?.whilePaused) this._trackGameplayInput(input);
        this.onExit(() => {
            this._gameplayInputs?.delete(input);
            input.destroy();
        });
        return input;
    }

    private _trackGameplayInput(input: Input<string>) {
        if (!this._gameplayInputs) {
            // Observe both transitions even between frames. Keep paused a public field for existing subclasses.
            const inputs = new Set<Input<string>>();
            this._gameplayInputs = inputs;
            let paused = this.paused;
            Object.defineProperty(this, "paused", {
                configurable: true,
                enumerable: true,
                get: () => paused,
                set(value: boolean) {
                    if (paused === value) return;
                    paused = value;
                    for (const controls of inputs) controls.clear();
                },
            });
        }
        this._gameplayInputs.add(input);
    }

    /**
     * Listen to an event of the page or of an object of the engine, for as long as the scene lasts. It also works
     * while the scene is paused. The click or key press that led to the scene isn't for it, so it's skipped.
     * An engine canvas sends `PointerData` for pointer actions. Custom event dispatchers accept any event name.
     *
     * @param options Like in `addEventListener()`. Only `once` is for the objects of the engine too.
     */
    listen<K extends keyof WindowEventMap>(
        target: Window,
        type: K,
        listener: (event: WindowEventMap[K]) => void,
        options?: SceneListenOptions,
    ): void;
    listen<K extends keyof DocumentEventMap>(
        target: Document,
        type: K,
        listener: (event: DocumentEventMap[K]) => void,
        options?: SceneListenOptions,
    ): void;
    listen<K extends keyof HTMLElementEventMap>(
        target: HTMLElement,
        type: K,
        listener: (event: HTMLElementEventMap[K]) => void,
        options?: SceneListenOptions,
    ): void;
    listen<T extends EventTarget | EventDispatcher, Name extends string>(
        target: T,
        type: Name & SceneEvent<T, Name>["type"],
        listener: (event: SceneEvent<T, Name>["data"]) => void,
        options?: SceneListenOptions,
    ): void;
    listen(
        target: EventTarget | EventDispatcher,
        type: string,
        listener: (event: any) => void,
        options?: SceneListenOptions,
    ) {
        this._checkActive();

        // `once` counts the events that aren't skipped
        const { once, ...others } = options ?? {};
        const remove = () => {
            if (target instanceof EventDispatcher) {
                target.removeEventListener(type, call);
            } else {
                target.removeEventListener(type, call, others);
            }
        };
        // its own function, so that it doesn't take away the same listener added by something else
        const receive = (event: any) => {
            // the pointer events of the engine have the browser's one inside
            if (this._isCause(event) || this._isCause(event?.event)) return;
            if (once) remove();
            listener(event);
        };

        const call =
            target instanceof EventDispatcher ? receive : trackEvent(receive);
        if (target instanceof EventDispatcher) {
            target.addEventListener(type, call);
        } else {
            target.addEventListener(type, call, others);
        }

        this._exits.push(remove);
    }

    /** Call a function when the scene ends, to remove something else: `this.onExit(() => message.clear())`. */
    onExit(callback: () => void) {
        this._checkActive();
        this._exits.push(callback);
    }

    private _checkActive() {
        if (!this._active) {
            throw new Error(
                "This scene isn't active. Add to it from enter() on, and until the game goes to another scene.",
            );
        }
    }

    /** @internal */
    _isCause(event: Event) {
        return this._causes?.has(event) ?? false;
    }

    // These two have longer names, as a game's scene is likely to have a `_start()` or an `_end()` of its own. They stay
    // in the published types, so that the compiler reports it if it has one of these.
    // oxlint-disable-next-line no-unused-private-class-members -- called through `["_startScene"]`
    private _startScene(causes: WeakSet<Event>) {
        this._causes = causes;
        this.paused = false;
        this._elapsedMilliseconds = 0;
        this._fractionalMilliseconds = 0;
        this._active = true;
        this.enter();
    }

    /** Clean everything up, even when a part of it fails. */
    // oxlint-disable-next-line no-unused-private-class-members -- called through `["_endScene"]`
    private _endScene(cleanup: Cleanup) {
        cleanup.attempt(() => this.exit());

        for (let exit = this._exits.pop(); exit; exit = this._exits.pop()) {
            cleanup.attempt(exit);
        }

        this._active = false;
        this._causes = undefined;
        Game._removeScene(this, cleanup);
    }
}

/**
 * Go to another scene, or to none with `null`. The one before is left first (see `Scene`). To start a level over, make
 * a new one: the same object is entered again, but the elements that it keeps in its fields were destroyed.
 *
 * In the game's logic (a callback, a tween, `logic()`, a collision) it happens at the end of the update, so the code
 * after it still runs in the old scene. While drawing it waits until the frame is complete. In `enter()`, `exit()`
 * and `onExit()` it waits for the change under way. Anywhere else it happens right away.
 *
 * The key press or click that led to a scene isn't for it: its listeners, its elements and the `Keyboard` skip it. A
 * key that's still down counts as held, and later events of the same press (`keyup`, or `click` after `pointerdown`) do
 * reach it.
 *
 * An error in `enter()`, `exit()` or the cleanup doesn't stop the change. The first one is thrown at the end, and any
 * others are reported with `reportError()`. When an error ends the update early, the change happens at the start of the
 * next one.
 */
export function setScene(scene: Scene | null) {
    const closing = Game._isResetting();
    if (closing && scene) return;
    if (!current && scene) watchInputs();
    // An absent level leaves the scene. Reserve undefined for "no change pending".
    next = scene ?? null;

    // An abort listener may also request setScene(null) in the middle of a frame.
    if (!deferred) {
        // what's destroyed on the way isn't drawn with the next scene
        queueMicrotask(Game._flushDestroyed);
        changeScene();
    }
}

/** The current scene, or `null`. */
export function getScene() {
    return current;
}

/** Whether a scene or frame is still in the middle of an operation. @internal */
export function _sceneBusy() {
    return changing || deferred > 0;
}

/**
 * Keep one scene throughout an update or a drawing pass, including nested calls to Canvas.draw().
 * @internal
 */
export function _deferSceneChanges(run: () => void) {
    // An error can have kept the last one from getting to the change. The old scene can fail every time, so it doesn't
    // run again.
    applyDeferred();

    deferred++;
    try {
        run();
    } finally {
        deferred--;
    }

    applyDeferred();
}

function applyDeferred() {
    if (deferred || changing || next === undefined || Game._isResetting())
        return;

    const cleanup = new Cleanup();
    cleanup.attempt(changeScene);
    cleanup.attempt(Game._flushDestroyed);
    cleanup.finish();
}

/** An error doesn't keep the game in between two scenes. */
function changeScene() {
    if (changing || next === undefined) return;

    const cleanup = new Cleanup();
    changing = true;

    try {
        while (next !== undefined) {
            const scene: Scene | null = next;
            next = undefined;

            cleanup.attempt(() => current?.["_endScene"](cleanup));
            // The previous scene's exit can have aborted the game.
            current = Game._isResetting() ? null : scene;

            // Only now, as another event can have come in since setScene() was called.
            // The events can refer to a menu the game just removed. Don't keep it alive for the whole level.
            const causes = new WeakSet(currentEvents());
            _dropPresses(causes);
            cleanup.attempt(() => current?.["_startScene"](causes));
        }
    } finally {
        changing = false;
    }

    cleanup.finish();
}
