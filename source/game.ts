import {
    stopWatchingInputs,
    trackEvent,
    watchInputs,
} from "./browser_event.js";
import { CollisionDetectionAlgorithm } from "./collision-detection/collision_detection.js";
import { Cleanup } from "./cleanup.js";
import { Element } from "./element.js";
import { EventDispatcher } from "./event_dispatcher.js";
import * as Keyboard from "./keyboard.js";
import { isForMessageDialog } from "./message_dialog.js";
import { motionQuery, resetMotionQuery } from "./motion.js";
import { listenForPointers, type PointerOptions } from "./pointer.js";
import * as Utilities from "@drk4/utilities";
import * as CollisionDetection from "./collision-detection/collision_detection.js";
import * as Sound from "./sound.js";
import { Canvas, type CanvasArgs } from "./canvas.js";
import type { Container } from "./container.js";
import {
    _deferSceneChanges,
    _sceneBusy,
    getScene,
    setScene,
    type Scene,
    type SceneLoopOptions,
} from "./scene.js";
import { Tween } from "./tween.js";
import { hasReached, timePast } from "./time.js";
import {
    _reset as resetRenderer,
    _setUp as setUpRenderer,
    _use as useRenderer,
    type RendererBackend,
    type RendererOption,
} from "./renderer/renderer.js";

/**
 * Basic usage:
 *
 *     await Game.init({ container: document.body, width: 400, height: 400 });
 *
 *     const rect = new Game.Rectangle({
 *             x: 200,
 *             y: 200,
 *             width: 20,
 *             height: 20,
 *             color: 'green'
 *         });
 *     Game.addElement( rect );
 *
 *     Game.addToGameLoop( function()
 *         {
 *         console.log( 'hi' );
 *         }, { delay: 1 } );
 *
 */
interface Callback {
    callback: (deltaTime: number) => any;
    delay: number;
    count: number;
    isInterval: boolean;
    removed: boolean;
    scene: Scene | null; // it's removed with the scene
    whilePaused: boolean; // go on while the scene is paused
}

export interface GameLoopOptions {
    delay?: number; // time (in seconds) until/between calls (default 0, every tick)
    interval?: boolean; // call repeatedly (every `delay`) vs once like a timeout (default true)
}

/**
 * Game events and the data their listeners receive (see `Game.addEventListener()`).
 */
export interface GameEvents {
    pause: void; // the loop stopped (the page was hidden, or `stopGameLoop()` was called)
    resume: void; // the loop is running again (the page is visible again, `startGameLoop()`, or `init()`)
    /** Automatic WebGPU recovery failed. The original device's loss information is supplied. */
    webgpuerror: GPUDeviceLostInfo;
    /** The player's system preference changed. True means reduce decorative motion. */
    reducedmotionchange: boolean;
}

const ALL_CANVAS: Canvas[] = [];
const EVENTS = new EventDispatcher();
let motionListener: MediaQueryList | undefined;

function onMotionChange(event: MediaQueryListEvent) {
    EVENTS.dispatchEvent("reducedmotionchange", event.matches);
}

function stopWatchingMotion() {
    motionListener?.removeEventListener("change", onMotionChange);
    motionListener = undefined;
}
let CANVAS_CONTAINER: HTMLDivElement | undefined;
let pointers: ReturnType<typeof listenForPointers> | undefined;
let owner: AbortSignal | undefined;
let soundLifetime: AbortController | undefined;
// Neither operation may restart the outgoing loop or hover timer. Only a reset closes the scene.
let teardownMode: "replace" | "reset" | undefined;
let detachGPUListener: (() => void) | undefined;
let INIT_ID = 0; // goes up with each `init()`, so only the last one sets up the game

// game loop variables
let FRAME_INTERVAL = 0; // least time between updates in milliseconds (0 is no limit, updates on every animation frame)
let MAX_DELTA_TIME = 0.25; // the longest time step (in seconds) given to the game logic in one update
let TIME_SCALE = 1; // how fast the game runs in the loop (1 is real time)
let MANUAL_TIME = 0; // milliseconds on the testing clock while the loop is stopped
let LAST_UPDATE_TIME = 0; // when the last update happened (milliseconds, same clock as `performance.now()`)
let NEXT_UPDATE_TIME = 0; // when the next update is due
let ANIMATION_ID: number | null = null; // the requested animation frame (`null` when the loop isn't running)
let STOPPED_BY_USER = false; // if the loop was stopped with `stopGameLoop()` (so it isn't restarted when the page becomes visible again)
const FRAME_TOLERANCE = 2; // how early (in milliseconds) an animation frame can be and still update (the frame times jitter a bit)
let FIXED_TIMESTEP: number | null = null; // the time (in seconds) of each step of the logic with a fixed update rate (`null` updates once per frame)
let ACCUMULATOR = 0; // with a fixed update rate, the time that passed but wasn't stepped yet (in seconds)
let CAN_INTERPOLATE = false; // a fixed step has run since the last timing change
let RENDER_ALPHA = 1; // where the drawing is between the last two steps (0 is the previous one, 1 the last one)
let CHECK_NUMBER = 0; // goes up before each collision check (the vertices calculated before it are out of date)
const STEP_TOLERANCE = 1e-6; // a step is due when the time is this close to it (in seconds), so a rounding error doesn't leave it for the next frame

// mouse move variables
let MOUSE_MOVE_ID: number | null = null;
const ELEMENTS_UNDER_MOUSE: Element[] = [];
let MOUSE_X: number = -1;
let MOUSE_Y: number = -1;
let MOUSE_MOVED = false; // if the mouse moved since the last time we checked
let MOUSE_BLOCKED = false; // if a modal message opened over the game since the last time the mouse moved on it

const CALLBACKS: Callback[] = [];

const TO_BE_DESTROYED: Element[] = [];
let DESTROY_SCHEDULED = false;
const OFF_CANVAS: Element[] = []; // the current scene's elements that another `init()` took off the canvas

export interface InitArgs extends CanvasArgs {
    /** Enable pointer events on canvases and elements. Pass true for drag capture with normal page scrolling. */
    pointerEvents?: boolean | PointerOptions;
    /** Keep the loop stopped until startGameLoop(), even if the page becomes visible. */
    startPaused?: boolean;
    /** Abort startup or release the game until the next successful init(). */
    signal?: AbortSignal;
    /** Set to false to skip Sound.init(). An existing audio context is left alone. */
    sound?: boolean;
    container: HTMLElement; // the canvas is appended to this html element
    collision?: CollisionDetectionAlgorithm; // collision detection algorithm (default: the 'CheckAll' algorithm)
    renderer?: RendererOption; // what draws the game: `"2d"` (the default), `"webgpu"`, or `"auto"` (WebGPU when the browser has it, the 2d context otherwise)
}

/**
 * Initialize the canvas/game loop/etc. Wait for it (`await Game.init(...)`) before adding elements: the canvas is
 * created once the renderer is ready, which is never right away (WebGPU asks the browser for the GPU).
 *
 * Calling it again replaces the previous game: its canvas are taken out of the page (and their elements are detached),
 * and a new canvas/collision detection is set up. The game loop callbacks, tweens and timing settings are kept,
 * but the new game starts with no elapsed frame time or partial logic step. The current scene is kept as well. Its
 * detached elements are destroyed when it ends, unless the game has added them somewhere else. An error while the
 * previous game is taken down is reported (with `reportError()`), and doesn't keep the new one from starting.
 *
 * Pass a separate `signal` for each mount. Aborting while waiting for the renderer rejects with the signal's
 * reason and leaves the previous game alone. After startup it closes this game, including its scene, controls,
 * loop, tweens and listeners. A successful new `init()` takes ownership, even without a signal.
 *
 * @param args Initialization options.
 * @return Resolves once the game is ready. Rejects (keeping the previous game, if any) with an unknown `renderer`,
 *         with `"webgpu"` if setup fails, or when `init()` is called again before this one is ready
 *         (the last one sets up the game).
 */
export async function init(args: InitArgs) {
    const { signal } = args;
    signal?.throwIfAborted();
    const id = ++INIT_ID;

    // the 2d renderer is ready right away, but the game is still set up after it (like with WebGPU, which has to
    // wait), so a game that doesn't wait for `init()` finds out with any renderer
    const ready = setUpRenderer(args.renderer ?? "2d");
    let renderer = await (signal ? waitForRenderer(ready, signal) : ready);
    signal?.throwIfAborted();

    // A frame can start a replacement just before its own abort is safe to handle.
    if (owner?.aborted) abortGame();
    if (id !== INIT_ID) {
        throw new Error(
            "Game.init() was called again before this one was ready, so the game is set up by the last one.",
        );
    }

    // A canvas that failed to configure WebGPU can't be reused for a 2D context.
    let canvas: Canvas;
    try {
        canvas = prepareCanvas(args, renderer);
    } catch (error) {
        if (args.renderer !== "auto" || renderer.type !== "webgpu") {
            throw error;
        }
        renderer = { type: "2d" };
        canvas = prepareCanvas(args, renderer);
    }

    if (CANVAS_CONTAINER) {
        const cleanup = new Cleanup();
        teardownMode = "replace";
        try {
            teardown(cleanup);
            cleanup.report();
        } finally {
            teardownMode = undefined;
        }
    }

    resetManualClock();
    ACCUMULATOR = 0;
    CAN_INTERPOLATE = false;
    if (renderer.type === "webgpu") {
        const { gpu } = renderer;
        gpu.onRecoveryFailed = (info) =>
            EVENTS.dispatchEvent("webgpuerror", info);
        detachGPUListener = () => {
            gpu.onRecoveryFailed = undefined;
        };
    }

    CANVAS_CONTAINER = document.createElement("div");
    CANVAS_CONTAINER.id = "Game-canvasContainer";

    // set up the collision detection first, so it's ready when elements are added
    CollisionDetection.init(args.collision);

    if (args.pointerEvents) {
        pointers = listenForPointers(
            CANVAS_CONTAINER,
            ALL_CANVAS,
            args.pointerEvents === true ? {} : args.pointerEvents,
        );
    }
    addCanvas(canvas);

    CANVAS_CONTAINER.addEventListener("click", clickEvents);
    CANVAS_CONTAINER.addEventListener("mousedown", clickEvents);
    CANVAS_CONTAINER.addEventListener("mouseup", clickEvents);
    watchInputs();

    // adding the same function again doesn't add a second listener
    document.addEventListener("visibilitychange", onVisibilityChange);

    owner = signal;
    owner?.addEventListener("abort", abortGame, { once: true });
    // A previous game's pause handler can abort the incoming game during teardown.
    if (signal?.aborted) {
        abortGame();
        signal.throwIfAborted();
    }

    args.container.appendChild(CANVAS_CONTAINER);
    if (args.sound !== false && !Sound.isAvailable()) {
        soundLifetime = new AbortController();
        Sound.init(soundLifetime.signal);
    }

    if (args.startPaused) {
        stopGameLoop();
    } else {
        startGameLoop();
    }
    signal?.throwIfAborted();
}

// WebGPU setup is shared and can still be waiting for the device when a host goes away.
function waitForRenderer(ready: Promise<RendererBackend>, signal: AbortSignal) {
    let abort: () => void;
    const cancelled = new Promise<never>((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
    });
    return Promise.race([ready, cancelled]).finally(() =>
        signal.removeEventListener("abort", abort),
    );
}

function abortGame() {
    if (!owner?.aborted) return;
    // Finish a scene transition, logic step or draw before removing its collision data and canvases.
    if (_sceneBusy()) {
        queueMicrotask(abortGame);
        return;
    }
    const cleanup = new Cleanup();
    resetState(cleanup);
    Keyboard._stopListening();
    cleanup.report();
}

// Leave the current game and its choice of renderer intact if the new context fails.
function prepareCanvas(options: CanvasArgs, backend: RendererBackend) {
    const previous = useRenderer(backend);
    try {
        return new Canvas(options);
    } catch (error) {
        useRenderer(previous);
        throw error;
    }
}

/**
 * Undo what `init()` did, so it can be initialized again. The game's own listeners and collision algorithm can fail.
 */
function teardown(cleanup: Cleanup) {
    owner?.removeEventListener("abort", abortGame);
    owner = undefined;
    cleanup.attempt(() => pointers?.destroy());
    pointers = undefined;
    detachGPUListener?.();
    detachGPUListener = undefined;
    cleanup.attempt(pauseLoop);
    cleanup.attempt(disableMouseMoveEvents);
    cleanup.attempt(_flushDestroyed);

    const container = getCanvasContainer();
    container.removeEventListener("click", clickEvents);
    container.removeEventListener("mousedown", clickEvents);
    container.removeEventListener("mouseup", clickEvents);
    container.remove();
    CANVAS_CONTAINER = undefined;

    for (const canvas of ALL_CANVAS) {
        for (const element of canvas.getAllChildren().slice()) {
            const scene = element._owner_scene;
            cleanup.attempt(() => canvas.removeChild(element));

            // the scene goes on, so it still pauses them, and destroys them when it ends
            if (scene) {
                element._owner_scene = scene;
                OFF_CANVAS.push(element);
            }
        }
    }

    ALL_CANVAS.length = 0;
}

/**
 * Leave the game as if the engine was just loaded: no canvas, game loop, callbacks or loop event listeners, and the
 * default settings. For tests, see `resetGame()` in `@drk4/game-engine/testing`.
 * @internal
 */
export function _reset() {
    const cleanup = new Cleanup();
    resetState(cleanup);
    INIT_ID++; // A test reset also invalidates pending startup. Aborting a previous owner must not.
    cleanup.finish();
}

/** Don't open another scene from an exit or cancellation handler during shutdown. @internal */
export function _isResetting() {
    return teardownMode === "reset" || owner?.aborted === true;
}

function resetState(cleanup: Cleanup) {
    teardownMode = "reset";
    try {
        cleanup.attempt(() => setScene(null));
        if (CANVAS_CONTAINER) {
            teardown(cleanup);
            cleanup.attempt(CollisionDetection.clear);
        } else {
            pauseLoop();
        }
        cleanup.attempt(() => soundLifetime?.abort());
        soundLifetime = undefined;
        cleanup.attempt(Tween.removeAll);
        cleanup.attempt(Keyboard._reset);
    } finally {
        teardownMode = undefined;
    }

    // A pointercancel or mouseout during teardown can have registered more listeners.
    EVENTS.removeAllEventListeners();
    stopWatchingInputs();
    stopWatchingMotion();
    resetMotionQuery();
    resetRenderer();

    document.removeEventListener("visibilitychange", onVisibilityChange);
    removeAllCallbacks();

    STOPPED_BY_USER = false;
    FRAME_INTERVAL = 0;
    MAX_DELTA_TIME = 0.25;
    TIME_SCALE = 1;
    resetManualClock();
    FIXED_TIMESTEP = null;
    ACCUMULATOR = 0;
    CAN_INTERPOLATE = false;
    RENDER_ALPHA = 1;
    TO_BE_DESTROYED.length = 0;
    MOUSE_X = -1;
    MOUSE_Y = -1;
    MOUSE_MOVED = false;
    MOUSE_BLOCKED = false;
}

/**
 * Starts the game loop. Game.init() starts it automatically unless startPaused is true.
 * Does nothing if the loop is already running, or before `init()` is called. While the page is hidden, the loop only starts once it becomes visible.
 */
export function startGameLoop() {
    STOPPED_BY_USER = false;

    if (CANVAS_CONTAINER && !document.hidden) {
        resumeLoop();
    }
}

/**
 * Stops the game loop (that means there's no redrawn of the canvas, callbacks in the game loop being called, tween loop, etc).
 * The loop stays stopped until `startGameLoop()` is called (it isn't restarted when the page becomes visible again).
 */
export function stopGameLoop() {
    STOPPED_BY_USER = true;

    pauseLoop();
}

/**
 * Tells if the game loop is currently running.
 */
export function isGameLoopRunning() {
    return ANIMATION_ID !== null;
}

/**
 * Listen for a game event. For example, pause music played through your own `AudioContext` when the loop stops.
 * `Game.Timeout` and `Game.Stopwatch` already run on the loop.
 *
 * - `pause` -- the loop stopped: the page was hidden, or `stopGameLoop()` was called.
 * - `resume` -- the loop is running again: the page is visible again, or `startGameLoop()` was called (and when
 *   `init()` starts it).
 * - `webgpuerror` -- replacing a lost device failed. The game can pause and offer a restart with Canvas 2D.
 * - `reducedmotionchange` -- the player changed the system motion preference. Receives the new boolean value.
 *
 * Pause and resume listeners run after the loop changes state. Listeners are kept when `init()` is called again.
 *
 *     Game.addEventListener( 'pause', () => music.pause() );
 *     Game.addEventListener( 'resume', () => music.resume() );
 *
 * @return If it was successfully added (`false` when it isn't a function, or was already added).
 */
export function addEventListener<K extends keyof GameEvents>(
    type: K,
    listener: GameEvents[K] extends void
        ? () => any
        : (data: GameEvents[K]) => any,
) {
    const added = EVENTS.addEventListener(type, listener);
    if (added && type === "reducedmotionchange" && !motionListener) {
        motionListener = motionQuery();
        motionListener?.addEventListener("change", onMotionChange);
    }
    return added;
}

/**
 * Remove a listener of a game event (see `addEventListener()`), or all its listeners (when `listener` isn't given).
 *
 * @return If it was successfully removed.
 */
export function removeEventListener<K extends keyof GameEvents>(
    type: K,
    listener?: GameEvents[K] extends void
        ? () => any
        : (data: GameEvents[K]) => any,
) {
    const removed = EVENTS.removeEventListener(type, listener);
    if (type === "reducedmotionchange" && !EVENTS.hasListeners(type)) {
        stopWatchingMotion();
    }
    return removed;
}

function resumeLoop() {
    if (ANIMATION_ID !== null || teardownMode) {
        return;
    }

    const now = performance.now();

    // the time that was left from before the pause is kept (less than a step), so the drawing continues from where it was
    LAST_UPDATE_TIME = now;
    NEXT_UPDATE_TIME = now + FRAME_INTERVAL;
    ANIMATION_ID = window.requestAnimationFrame(loop);

    Keyboard._onLoopResume();
    EVENTS.dispatchEvent("resume");
}

function resetManualClock() {
    MANUAL_TIME = LAST_UPDATE_TIME = 0;
    NEXT_UPDATE_TIME = FRAME_INTERVAL;
}

function pauseLoop() {
    pointers?.cancelAll();
    if (ANIMATION_ID !== null) {
        window.cancelAnimationFrame(ANIMATION_ID);
        ANIMATION_ID = null;
        // Start manual frames on their own clock, preserving any fractional logic step.
        resetManualClock();

        Keyboard._onLoopPause();
        if (teardownMode !== "reset") EVENTS.dispatchEvent("pause");
    }
}

/** Release held controls without stopping the game loop. @internal */
export function _onModalOpen() {
    Keyboard.clearKeys();
    pointers?.cancelAll();
    MOUSE_MOVED = false;
    MOUSE_BLOCKED = true;
}

/**
 * Pause the game loop while the page is hidden.
 */
function onVisibilityChange() {
    if (document.hidden) {
        pauseLoop();
    } else if (CANVAS_CONTAINER && !STOPPED_BY_USER) {
        resumeLoop();
    }
}

/**
 * Activate the mouse move events: `mouseout` and `mouseover`.
 * Calling it again while active only changes the interval.
 *
 * @param interval Interval (in milliseconds) between calls of the function that checks for these events.
 */
export function activateMouseMoveEvents(interval: number) {
    // A mouseout handler can try to start another interval during shutdown.
    if (teardownMode) return;
    if (MOUSE_MOVE_ID !== null) {
        window.clearInterval(MOUSE_MOVE_ID);
    } else {
        ELEMENTS_UNDER_MOUSE.length = 0;
        getCanvasContainer().addEventListener("mousemove", updateMousePosition);
    }

    MOUSE_MOVE_ID = window.setInterval(mouseMoveEvents, interval);
}

/**
 * Disable the mouse move events: `mouseout` and `mouseover`.
 * The elements that are under the mouse get a `mouseout` event.
 */
export function disableMouseMoveEvents() {
    if (MOUSE_MOVE_ID === null) {
        return;
    }

    window.clearInterval(MOUSE_MOVE_ID);
    MOUSE_MOVE_ID = null;
    MOUSE_MOVED = false;
    getCanvasContainer().removeEventListener("mousemove", updateMousePosition);

    const elements = ELEMENTS_UNDER_MOUSE.splice(0);

    for (let a = elements.length - 1; a >= 0; a--) {
        elements[a].dispatchMouseOutEvent();
    }
}

/**
 * Limit how many times per second the game is updated (the logic, and drawing the canvas).
 * By default there's no limit: it's updated on every animation frame, which follows the display's refresh rate (60 times
 * per second on most displays, more on high refresh rate ones). Pass `Infinity` to remove the limit again.
 *
 * The updates happen on animation frames, so when the rate doesn't divide the display's refresh rate, the time between
 * them varies to keep to the rate on average (`setFps(60)` on a 144Hz display updates every 2 or 3 frames, so
 * `deltaTime` is about 0.014 or 0.021 seconds).
 *
 * In v3 of the engine, the loop ran below the set rate: it skipped every animation frame that came less than
 * `1000 / fps` milliseconds (counted in whole milliseconds) after the last update. On a 60Hz display, the default
 * (35) ran at 30 updates per second, `setFps(60)` at about 40, and `setFps(30)` at 20. To keep a v3 game's timing
 * while updating it, set the rate it actually ran at (`setFps(30)` for a game that didn't call `setFps()`).
 *
 * @param fps A positive number (or `Infinity`).
 */
export function setFps(fps: number) {
    if (!(fps > 0)) {
        throw new RangeError("The fps needs to be a positive number.");
    }

    FRAME_INTERVAL = 1000 / fps;

    // the new rate applies from the last update
    NEXT_UPDATE_TIME = LAST_UPDATE_TIME + FRAME_INTERVAL;
}

/**
 * Run the game logic at a fixed rate: the game loop callbacks, the tweens, the logic of the elements and the collision
 * detection always get the same `deltaTime` (`seconds`), and run as many times as the time that passed calls for
 * (none on some animation frames, several on others). The drawing still happens on every animation frame (or at the
 * rate set with `setFps()`), between the last two steps, so the elements move smoothly on any display.
 *
 * It makes the game's behavior the same whatever the display's refresh rate is (a timer, a jump or a step of a
 * movement is the same at 60Hz and 144Hz), and repeatable (the same input gives the same result). The drawing shows
 * the game one step late (at most `seconds`).
 *
 *     Game.setFixedTimestep( 1 / 60 ); // the logic runs 60 times per second, whatever the display
 *
 * - Elements moved to a new place at once (a respawn) should call `resetInterpolation()`, or they move there smoothly
 *   during the next step.
 * - The camera view and the elements' position, rotation, scale and opacity are drawn between steps. Elements that draw themselves
 *   (a custom `drawElement()`) are drawn at their state in the last step, unless they use `_applyTransform()`.
 * - `Game.Keyboard`'s `wasPressed()` and `wasReleased()` last one step.
 *
 * By default (`null`) the logic runs once per animation frame, with the time that passed as `deltaTime`.
 *
 * @param seconds The time of each step (a positive number), or `null` for a step per animation frame.
 */
export function setFixedTimestep(seconds: number | null) {
    if (seconds !== null && !(seconds > 0 && seconds !== Infinity)) {
        throw new RangeError(
            "The fixed timestep needs to be a positive number (or null).",
        );
    }

    FIXED_TIMESTEP = seconds;
    ACCUMULATOR = 0;

    // Draw the current state until a new fixed step, without overwriting this step's movement.
    CAN_INTERPOLATE = false;
}

/**
 * The time of each step of the logic set with `setFixedTimestep()` (`null` when the logic runs once per frame).
 */
export function getFixedTimestep() {
    return FIXED_TIMESTEP;
}

/**
 * Where the drawing is between the last two steps of the logic (see `setFixedTimestep()`): `0` is the state of the
 * previous step, `1` the last one (always `1` outside of the drawing, or without a fixed timestep).
 * @internal
 */
export function _getRenderAlpha() {
    return RENDER_ALPHA;
}

/**
 * The number of the last collision check (it goes up right before each one, and isn't reset). The elements keep the
 * number their vertices were calculated with, so they're recalculated on demand after the logic runs.
 * @internal
 */
export function _getCheckNumber() {
    return CHECK_NUMBER;
}

/**
 * Set how fast the whole game runs in the game loop: `1` is real time (the default), `0.25` slow motion, and `0` stops
 * logic updates but keeps drawing. It includes the tweens, the particles and the camera, but not the sounds.
 *
 * With `setFixedTimestep()`, the steps keep their length and there are fewer (or more) of them, so the game plays out the
 * same way, and the elements still move smoothly as they're drawn between the steps. To slow down only some
 * elements, use `Container.timeScale`.
 *
 * @param scale A number `>= 0`.
 */
export function setTimeScale(scale: number) {
    if (!(Number.isFinite(scale) && scale >= 0)) {
        throw new RangeError("Expected a finite, non-negative time scale.");
    }

    TIME_SCALE = scale;
}

/**
 * How fast the game runs in the game loop, see `setTimeScale()`.
 */
export function getTimeScale() {
    return TIME_SCALE;
}

/**
 * Set the longest time step (in seconds) given to the game logic in one update (default `0.25`).
 * When an update takes longer than this (a slow device, the debugger was paused, etc), the game slows down instead of
 * moving the elements a big distance at once (which could make them go through each other without colliding).
 *
 * @param seconds A positive number.
 */
export function setMaxDeltaTime(seconds: number) {
    if (!(seconds > 0)) {
        throw new RangeError(
            "The max delta time needs to be a positive number.",
        );
    }

    MAX_DELTA_TIME = seconds;
}

function updateMousePosition(event: MouseEvent) {
    if (isForMessageDialog(event, getCanvasContainer())) {
        return;
    }

    MOUSE_X = event.clientX;
    MOUSE_Y = event.clientY;

    MOUSE_MOVED = true;
    MOUSE_BLOCKED = false;
}

/**
 * Get a canvas object (Game.Canvas). When called without an argument it returns the first one.
 *
 * @param id Id of the canvas, returns the first one (id 0) by default.
 */
export function getCanvas(id?: number) {
    if (typeof id === "undefined") {
        id = 0;
    }

    return ALL_CANVAS[id];
}

/**
    @param canvas The canvas to be added.
    @param position The desired position of the canvas. The canvas are stacked on the same space. The 0 position, is the one in the back, and the higher the value, the most on top. Keep in mind that the position may not be the same as the returned id. If not provided, then the canvas is added on top (last position).
    @return The id of the canvas. Can be used to retrieve the canvas later on with Game.getCanvas(). The id can be invalidated if there's new canvas added in a specific position.
 */
export function addCanvas(canvas: Canvas, position?: number) {
    if (Utilities.isNumber(position)) {
        if (position < 0) {
            position = 0;
        } else if (position > ALL_CANVAS.length) {
            position = ALL_CANVAS.length;
        }
    } else {
        // add at the end
        position = ALL_CANVAS.length;
    }

    const previous = ALL_CANVAS[position];

    ALL_CANVAS.splice(position, 0, canvas);
    pointers?.attach(canvas);

    if (previous) {
        getCanvasContainer().insertBefore(canvas._canvas, previous._canvas);
    } else {
        getCanvasContainer().appendChild(canvas._canvas);
    }

    return position;
}

/**
    Adds an element to a canvas. If 'id' is not given, then its added to the first canvas (the one most to the back).
    An element that is already in a container/canvas is taken out of it first.

    @param element Element or Element[] to be added.
    @param id The canvas id.
 */
export function addElement(element: Element | readonly Element[], id?: number) {
    if (typeof id === "undefined") {
        id = 0;
    }

    const canvas = ALL_CANVAS[id];

    if (!canvas) {
        throw new Error(`There's no canvas with the id ${id}.`);
    }

    return canvas.addChild(element);
}

/**
 * Detach elements from wherever they are (their canvas or container), right away. They're no longer drawn, updated or
 * considered in the collision detection, but they aren't destroyed, so they can be added again later.
 * To destroy an element, call its `destroy()` method instead.
 *
 * @param element Element or Element[] to be detached.
 * @return If any of the elements was in a canvas/container (and was detached).
 */
export function removeElement(element: Element | readonly Element[]) {
    // a copy, since the given array can change while the elements are detached (a container's `getAllChildren()`)
    const elements = Array.isArray(element)
        ? (element as readonly Element[]).slice()
        : [element as Element];
    let removed = false;

    for (const item of elements) {
        if (item._detachFromParent()) {
            removed = true;
        }
    }

    return removed;
}

/**
 * It can be problematic to destroy elements during the logic functions, since the logic functions are called in a loop over all the elements.
 * The elements passed to this function, will only be destroyed after (at the end of the current game loop update, or once the
 * current code finishes when the game loop isn't running).
 * Don't call this directly, use the `Element.destroy()` method instead.
 * @internal
 */
export function _safeDestroy(element: Element) {
    TO_BE_DESTROYED.push(element);

    // without the game loop running there's no update to do it, so do it once the current code finishes
    if (ANIMATION_ID === null && !DESTROY_SCHEDULED) {
        DESTROY_SCHEDULED = true;

        queueMicrotask(function () {
            DESTROY_SCHEDULED = false;

            if (ANIMATION_ID === null) {
                _flushDestroyed();
            }
        });
    }
}

/**
 * Destroy the elements that were marked to be destroyed (with `Element.destroy()`).
 * @internal
 */
export function _flushDestroyed() {
    if (!TO_BE_DESTROYED.length) return;

    const elements = TO_BE_DESTROYED.splice(0);
    const cleanup = new Cleanup();
    detachTogether(elements, cleanup);

    for (let a = elements.length - 1; a >= 0; a--) {
        cleanup.attempt(() => elements[a]._destroyNow());
    }
    cleanup.finish();
}

/**
 * Take the elements out of their containers/canvas, the ones of each together (going through its children once,
 * instead of searching them for each element, which takes long when thousands of bullets leave the screen).
 */
function detachTogether(elements: readonly Element[], cleanup: Cleanup) {
    const parents = new Map<Container | Canvas, Set<Element>>();

    for (const element of elements) {
        const parent = element._container ?? element._parent_canvas;

        if (parent === null) {
            continue;
        }

        const children = parents.get(parent);

        if (children) {
            children.add(element);
        } else {
            parents.set(parent, new Set([element]));
        }
    }

    for (const [parent, children] of parents) {
        cleanup.attempt(() => parent._removeChildren(children, cleanup));
    }
}

/**
 * Adds a callback function to be called at a certain timeout/interval (or every tick) in the game loop (before the draw phase).
 *
 * Sometimes its useful to add a function call through this, for example when you have code that may remove elements, but its called from an event handler (which may try to process the elements that you removed).
 *
 * A callback is called at most once per update. When the `delay` is shorter than the time between updates, it's called on every update.
 *
 * @param callback The callback function. It receives the loop's `deltaTime` (time elapsed since the last update, in seconds).
 * @param options `delay` is the time (in seconds) until/between calls (default `0`, every tick). `interval` controls whether
 *                it's called repeatedly (every `delay`) or just once like a timeout (default `true`, an interval).
 * @return If it was added successfully.
 */
export function addToGameLoop(
    callback: (deltaTime: number) => any,
    options?: GameLoopOptions,
) {
    return addCallback(callback, options, null);
}

function addCallback(
    callback: (deltaTime: number) => any,
    options: SceneLoopOptions | undefined,
    scene: Scene | null,
) {
    if (!Utilities.isFunction(callback)) {
        return false;
    }

    CALLBACKS.push({
        callback: callback,
        isInterval: options?.interval ?? true,
        delay: options?.delay ?? 0,
        count: 0,
        removed: false,
        scene,
        whilePaused: options?.whilePaused ?? false,
    });

    return true;
}

/**
 * Add a callback that belongs to a scene (see `Scene.addToGameLoop()`).
 * @internal
 */
export function _addSceneCallback(
    scene: Scene,
    callback: (deltaTime: number) => any,
    options?: SceneLoopOptions,
) {
    return addCallback(callback, options, scene);
}

/**
 * Remove the callbacks of a scene, and destroy its elements.
 * @internal
 */
export function _removeScene(scene: Scene, cleanup: Cleanup) {
    for (let a = CALLBACKS.length - 1; a >= 0; a--) {
        if (CALLBACKS[a].scene === scene) {
            CALLBACKS[a].removed = true;
            CALLBACKS.splice(a, 1);
        }
    }

    // right away, so that they aren't drawn together with the next scene
    const removed = ALL_CANVAS.flatMap((canvas) => {
        const elements = canvas
            .getAllChildren()
            .filter((element) => element._owner_scene === scene);

        canvas._removeChildren(new Set(elements), cleanup);

        return elements;
    });

    for (const element of OFF_CANVAS.splice(0)) {
        // It has no scene when the game added it somewhere else since then.
        if (element._owner_scene === scene) {
            element._owner_scene = null;
            removed.push(element);
        }
    }

    for (const element of removed) cleanup.attempt(() => element.destroy());
}

/**
 * Remove a callback from the game loop (every time it was added).
 *
 * @param callback The function to remove.
 * @return If the function was removed or wasn't found.
 */
export function removeFromGameLoop(callback: (deltaTime: number) => any) {
    let removed = false;

    for (let a = CALLBACKS.length - 1; a >= 0; a--) {
        const callInfo = CALLBACKS[a];

        if (callInfo.callback === callback) {
            callInfo.removed = true;
            CALLBACKS.splice(a, 1);
            removed = true;
        }
    }

    return removed;
}

/**
 * Tells if a callback is in the game loop (it was added, and wasn't removed or called as a timeout).
 * @internal
 */
export function _hasCallback(callback: (deltaTime: number) => any) {
    return CALLBACKS.some(
        (call) => call.callback === callback && !call.removed,
    );
}

/**
 * Remove all the callbacks from the game loop (including the ones of the `Timeout` and `Stopwatch` objects).
 */
export function removeAllCallbacks() {
    for (const callInfo of CALLBACKS) {
        callInfo.removed = true;
    }

    CALLBACKS.length = 0;
}

/**
 * When a mouse event is fired on the canvas, this is called, which will pass it to the canvas objects to check if there's any element that has listeners to it.
 *
 * @param event The mouse event fired.
 */
const clickEvents = trackEvent((event: MouseEvent) => {
    if (isForMessageDialog(event, getCanvasContainer())) {
        return;
    }

    // go through a copy, since the listeners can change the canvas list
    const allCanvas = ALL_CANVAS.slice();

    for (let a = allCanvas.length - 1; a >= 0; a--) {
        const canvas = allCanvas[a];

        if (canvas.eventsEnabled) {
            canvas.mouseClickEvents(event);
        }
    }
});

/**
 * Deal with the mouse move events: `mouseout`, `mouseover` and `mousemove`.
 */
function mouseMoveEvents() {
    // find all the elements that are under the current x/y position of the mouse
    let all: Element[] = [];
    let a;

    for (a = ALL_CANVAS.length - 1; a >= 0; a--) {
        const canvas = ALL_CANVAS[a];

        if (canvas.eventsEnabled && !MOUSE_BLOCKED) {
            const elements = canvas._getChildrenAt(MOUSE_X, MOUSE_Y);

            // found some elements that are under the x/y position
            if (elements.length > 0) {
                all = all.concat(elements);
            }
        }
    }

    // update the state before dispatching the events (the listeners may call this module's functions)
    const previous = ELEMENTS_UNDER_MOUSE.splice(0);
    ELEMENTS_UNDER_MOUSE.push(...all);

    const moved = MOUSE_MOVED;
    MOUSE_MOVED = false;

    // if the mouse moved since the last time, dispatch the mouse move events for the elements under it
    if (moved) {
        for (a = all.length - 1; a >= 0; a--) {
            all[a].dispatchMouseMoveEvent();
        }
    }

    // the elements that were under the mouse, but aren't anymore
    for (a = previous.length - 1; a >= 0; a--) {
        if (all.indexOf(previous[a]) < 0) {
            previous[a].dispatchMouseOutEvent();
        }
    }

    // the elements that weren't under the mouse before
    for (a = all.length - 1; a >= 0; a--) {
        if (previous.indexOf(all[a]) < 0) {
            all[a].dispatchMouseOverEvent();
        }
    }
}

/**
 * The game loop, called on every animation frame.
 * Updates the game on every frame, or at the set fps (see `setFps()`).
 *
 * @param now The time of the animation frame (in milliseconds).
 */
function loop(now: number) {
    ANIMATION_ID = window.requestAnimationFrame(loop);
    runFrame(now);
}

/** Feed the same clock and frame rate gate as an animation frame, without scheduling another one. @internal */
export function _advanceFrame(seconds: number) {
    if (!CANVAS_CONTAINER || isGameLoopRunning()) {
        throw new Error(
            "Initialize the game and stop the loop before advancing a frame.",
        );
    }
    const now = MANUAL_TIME + seconds * 1000;
    if (seconds < 0 || !Number.isFinite(now)) {
        throw new RangeError("Frame time must be finite and nonnegative.");
    }
    // An earlier frame in the same task can have queued abortGame() for the next microtask.
    if (_isResetting()) return;
    MANUAL_TIME = now;
    runFrame(now);
}

function runFrame(now: number) {
    Keyboard._readGamepads();

    // not time for the next update yet
    if (now < NEXT_UPDATE_TIME - FRAME_TOLERANCE) {
        return;
    }

    // keep to the update rate on average (instead of only updating on whole animation frames), but don't try to catch up after a long pause
    NEXT_UPDATE_TIME = Math.max(NEXT_UPDATE_TIME + FRAME_INTERVAL, now);

    // time since the last update (in seconds), limited so a long pause doesn't move the elements a big distance at once
    const deltaTime =
        Math.min(Math.max(now - LAST_UPDATE_TIME, 0) / 1000, MAX_DELTA_TIME) *
        TIME_SCALE;
    LAST_UPDATE_TIME = now;

    const timestep = FIXED_TIMESTEP;
    if (timestep === null) {
        if (TIME_SCALE === 0) draw(1);
        else update(deltaTime);
        return;
    }

    // Keep the rounding allowance small compared with the step, even for sub-millisecond steps.
    const tolerance = Math.min(STEP_TOLERANCE, timestep / 1000);
    ACCUMULATOR += deltaTime;

    while (ACCUMULATOR >= timestep - tolerance) {
        const remaining = ACCUMULATOR - timestep;
        if (remaining === ACCUMULATOR) {
            stopGameLoop();
            throw new RangeError(
                "The fixed timestep is too small to advance the game clock.",
            );
        }
        ACCUMULATOR = Math.max(remaining, 0);
        CAN_INTERPOLATE = true;
        updateLogic(timestep);
        if (owner?.aborted) return;

        // A callback can freeze the game in the middle of a batch. Present this step and drop the backlog.
        if (TIME_SCALE === 0) {
            ACCUMULATOR = 0;
            CAN_INTERPOLATE = false;
            draw(1);
            return;
        }

        // An update can change or disable fixed timing. The setter reset the
        // accumulator, so present this step and use the new timing next frame.
        if (FIXED_TIMESTEP !== timestep) {
            draw(1);
            return;
        }
    }

    draw(CAN_INTERPOLATE ? ACCUMULATOR / timestep : 1);
}

/**
 * Update the game once, by hand, while the game loop is stopped (`stopGameLoop()`): the game loop callbacks, the
 * tweens, the logic of the elements, the collision detection, and the drawing, like one update of the loop. For tests
 * that check the game's timing ("the lanes spawn at the same times at 30 and 144 updates per second"), or to run a
 * game step by step. The `deltaTime` isn't limited (unlike the loop's, see `setMaxDeltaTime()`).
 *
 *     Game.stopGameLoop();
 *
 *     for ( let a = 0; a < 60; a++ ) {
 *         Game.step( 1 / 60 ); // one second at 60 updates per second
 *     }
 *
 * @param deltaTime The time to update the game by, in seconds (a number `>= 0`).
 */
export function step(deltaTime: number) {
    if (!(deltaTime >= 0)) {
        throw new RangeError("The delta time needs to be a number >= 0.");
    }

    if (isGameLoopRunning()) {
        throw new Error(
            "The game loop is running. Stop it first (with stopGameLoop()) to update the game by hand.",
        );
    }

    // As with advanceFrame(), don't start another update while abort cleanup is pending.
    if (_isResetting()) return;
    Keyboard._readGamepads();
    update(deltaTime);
}

/**
 * Updates the game logic, the tweens, the collision detection, and draws the canvas.
 *
 * @param deltaTime Time elapsed since the last update (in seconds).
 */
function update(deltaTime: number) {
    // A manual step is already presented in full if the fixed loop resumes.
    CAN_INTERPOLATE = false;
    updateLogic(deltaTime);
    if (!owner?.aborted) draw(1);
}

/**
 * The canvas that are updated on the game loop (see `Canvas.updateOnLoop`), from the front to the back.
 */
function canvasToUpdate() {
    const allCanvas: Canvas[] = [];

    for (let a = ALL_CANVAS.length - 1; a >= 0; a--) {
        const canvas = ALL_CANVAS[a];

        if (canvas.updateOnLoop) {
            allCanvas.push(canvas);
        }
    }

    return allCanvas;
}

/**
 * Updates the game logic: the game loop callbacks, the tweens, the logic of the elements and the collision detection.
 *
 * @param deltaTime Time elapsed since the last update (in seconds).
 */
function updateLogic(deltaTime: number) {
    _deferSceneChanges(() => {
        try {
            runLogic(deltaTime);
        } finally {
            // the key presses/releases were seen by this update, even when it fails
            Keyboard._endUpdate(deltaTime);
        }
    });
}

function runLogic(deltaTime: number) {
    getScene()?._advanceSceneTime(deltaTime);

    // One snapshot per logic step, before any callbacks or tweens can move the elements.
    for (const canvas of canvasToUpdate()) {
        canvas._savePrevious();
    }

    // call any function added to the game loop
    callbacks(deltaTime);

    // update all the tweens
    Tween.update(deltaTime);

    // get all the canvas that are to be updated on the game loop
    const allCanvas = canvasToUpdate();

    // call any game logic (from units/etc)
    for (let a = allCanvas.length - 1; a >= 0; a--) {
        allCanvas[a].logic(deltaTime);
    }

    // run the collision detection, where the elements are now (their vertices are calculated again when they're needed)
    CHECK_NUMBER++;
    CollisionDetection.checkCollision();

    // destroy the deferred elements
    _flushDestroyed();
}

/**
 * Draw all the canvas that are updated on the game loop.
 *
 * @param alpha Where to draw between the last two steps of the logic (`1` is the state of the last one).
 */
function draw(alpha: number) {
    _deferSceneChanges(() => {
        const allCanvas = canvasToUpdate();
        RENDER_ALPHA = alpha;

        try {
            for (let a = allCanvas.length - 1; a >= 0; a--) {
                allCanvas[a].draw();
            }
        } finally {
            // a canvas drawn by hand (outside of the loop) shows the current state
            RENDER_ALPHA = 1;
        }
    });
}

/**
 * Deal with the callbacks added to the game loop.
 *
 * @param deltaTime Time elapsed since the last update.
 */
function callbacks(deltaTime: number) {
    // go through a copy, since the callbacks can add/remove callbacks
    const calls = CALLBACKS.slice();

    for (let a = calls.length - 1; a >= 0; a--) {
        const call = calls[a];

        if (call.removed || (call.scene?.paused && !call.whilePaused)) {
            continue;
        }

        if (call.delay > 0) {
            call.count += deltaTime;

            if (!hasReached(call.count, call.delay)) {
                continue;
            }

            // keep the time past the delay (so the calls don't drift), but at most once per update
            // (less than a delay, and not one that is a whole delay but for a rounding error, or it would be called
            // again in the next update)
            call.count = timePast(
                Math.max(call.count - call.delay, 0),
                call.delay,
            );
        }

        // a timeout is only called once
        if (!call.isInterval) {
            removeCall(call);
        }

        call.callback(deltaTime);
    }
}

function removeCall(call: Callback) {
    call.removed = true;

    const index = CALLBACKS.indexOf(call);

    if (index >= 0) {
        CALLBACKS.splice(index, 1);
    }
}

/**
 * @return The canvas container, available like getCanvas() after init() and until the game is released.
 */
export function getCanvasContainer() {
    return CANVAS_CONTAINER as HTMLDivElement;
}

/**
 * Return the current mouse position (in the client area, not the canvas).
 */
export function getMousePosition() {
    return {
        x: MOUSE_X,
        y: MOUSE_Y,
    };
}
