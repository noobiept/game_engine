/**
 * Helpers to test a game with a test runner (like Vitest or Jest) in a browser-like environment (jsdom), imported
 * from `@drk4/game-engine/testing`. They're kept out of the main entry, so they aren't in the game's bundle.
 *
 * Basic Usage (with Vitest):
 *
 *     import * as Game from '@drk4/game-engine';
 *     import { resetGame, stubCanvasContext } from '@drk4/game-engine/testing';
 *
 *     beforeEach( async function() {
 *         stubCanvasContext(); // jsdom doesn't draw on a canvas
 *         await Game.init({ container: document.body, width: 400, height: 400, startPaused: true });
 *     });
 *
 *     afterEach( function() {
 *         resetGame(); // nothing of this test's game is left for the next one
 *     });
 *
 *     test( 'a car spawns every 2 seconds', function() {
 *         startLevel( 1 );
 *
 *         for ( let a = 0; a < 120; a++ ) {
 *             Game.step( 1 / 60 );
 *         }
 *
 *         expect( countCars() ).toBe( 1 );
 *     });
 */
import * as Game from "./game.js";
import * as Keyboard from "./keyboard.js";
import { Preload } from "./preload.js";
import type { Renderer, RendererType } from "./renderer/renderer.js";
import * as Sound from "./sound.js";
import { Tween } from "./tween.js";

let restoreCanvas: (() => void) | null = null;
let restoreFrames: (() => void) | null = null;

/**
 * Simulate one display frame with the game loop stopped. The elapsed seconds pass through the frame rate limit,
 * delta time clamp, time scale and fixed-step accumulator, including draw interpolation. No browser clock is changed.
 * Use Game.step() when you want exactly one full update.
 *
 *     await Game.init({ container: document.body, width: 400, height: 400, startPaused: true });
 *     Game.setFixedTimestep(1 / 20);
 *     for (let i = 0; i < 144; i++) advanceFrame(1 / 144); // 20 updates
 */
export function advanceFrame(seconds: number) {
    Game._advanceFrame(seconds);
}

function stubContext(canvas: HTMLCanvasElement) {
    const opacity: number[] = [];
    const noop = () => {};
    // Lighting reads back a color, multiplies opacity and creates a gradient on a second canvas.
    // Keep the state needed to count lights without rasterizing any pixels.
    return new Proxy(
        {
            canvas,
            globalAlpha: 1,
            fillStyle: "#000000",
            save() {
                opacity.push(this.globalAlpha);
            },
            restore() {
                this.globalAlpha = opacity.pop() ?? this.globalAlpha;
            },
            measureText: (text: string) => ({ width: text.length * 10 }),
            createRadialGradient: () => ({ addColorStop: noop }),
            createLinearGradient: () => ({ addColorStop: noop }),
            getImageData() {
                return {
                    data: [0, 0, 0, this.fillStyle === "transparent" ? 0 : 255],
                };
            },
        },
        {
            get(target, property) {
                return Reflect.get(target, property) ?? noop;
            },
        },
    );
}

/**
 * Give the canvas elements a 2d context that does nothing (jsdom doesn't implement it, so `Game.init()` would reject,
 * and a `Text` would throw).
 * `measureText()` gives 10 pixels per character. Calling it again does nothing.
 *
 * @return A function that puts back the original `getContext()`.
 */
export function stubCanvasContext() {
    if (restoreCanvas) {
        return restoreCanvas;
    }

    const prototype = HTMLCanvasElement.prototype;
    const original = prototype.getContext;
    const contexts = new WeakMap<
        HTMLCanvasElement,
        ReturnType<typeof stubContext>
    >();

    prototype.getContext = function (this: HTMLCanvasElement) {
        let context = contexts.get(this);
        if (!context) {
            context = stubContext(this);
            contexts.set(this, context);
        }
        return context;
    } as unknown as typeof prototype.getContext;

    restoreCanvas = function () {
        prototype.getContext = original;
        restoreCanvas = null;
    };

    return restoreCanvas;
}

/**
 * Replace `requestAnimationFrame()` with one that never calls back, so the game loop doesn't run by itself and the
 * game is updated with `Game.step()` (jsdom doesn't always have it, which makes `Game.init()` throw). Calling it again
 * does nothing.
 *
 * @return A function that puts back the original functions.
 */
export function stubAnimationFrames() {
    if (restoreFrames) {
        return restoreFrames;
    }

    const request = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    let id = 0;

    window.requestAnimationFrame = () => ++id;
    window.cancelAnimationFrame = () => {};

    restoreFrames = function () {
        window.requestAnimationFrame = request;
        window.cancelAnimationFrame = cancel;
        restoreFrames = null;
    };

    return restoreFrames;
}

/**
 * Leave the engine as if it was just loaded, so a test doesn't affect the next one: the game is taken out of the page
 * (canvas, elements, collision detection), the game loop is stopped, and the game loop callbacks, the loop's
 * event listeners, the tweens, the held keys, the `Keyboard` objects and the files saved in `Game.Preload` are
 * removed. The settings (`setFps()`, `setMaxDeltaTime()`, `setFixedTimestep()`, `Sound.setPauseWhenHidden()`,
 * `Sound.setGlobalGain()`, `Sound.setGroupGain()`) go back to their defaults. The stubs (`stubCanvasContext()`, `stubAnimationFrames()`) are
 * kept.
 *
 * Files that are still loading aren't cancelled (with `saveGlobal`, they'd be saved in `Game.Preload` once they load),
 * so a test that loads files should wait for them (`await preload.loadManifest(...)`).
 */
export function resetGame() {
    Game._reset();
    Tween.removeAll();
    Keyboard._reset();
    Sound.setPauseWhenHidden(true);
    Sound.setGlobalGain(1);
    Sound.resetGroupGains();

    for (const id of Object.keys(Preload.DATA)) {
        delete Preload.DATA[id];
    }
}

/** The methods of a renderer, including optional drawing methods. */
export type RendererMethod = {
    [Key in keyof Renderer]-?: Required<Renderer>[Key] extends (
        ...args: any[]
    ) => any
        ? Key
        : never;
}[keyof Renderer];

/**
 * A call that a `RecordingRenderer` recorded: the method's name and its arguments.
 */
export type RecordedCall = {
    [Method in RendererMethod]: {
        method: Method;
        args: Parameters<Required<Renderer>[Method]>;
    };
}[RendererMethod];

/**
 * A renderer that draws nothing, but records what's drawn with it, to check how an element draws itself.
 *
 *     const renderer = new RecordingRenderer();
 *
 *     ship.draw( renderer );
 *
 *     expect( renderer.callsTo( 'drawImage' ) ).toHaveLength( 1 );
 *     expect( renderer.calls ).toContainEqual({ method: 'translate', args: [ 100, 50 ] });
 *
 * `draw2D()` doesn't call its function (or its `Drawing2D`'s): get it from the recorded arguments to call it with a
 * context. `drawGPU()` doesn't render its `GPUDrawing`, nor call its `fallback()`. Its `lightCount` is how many times
 * `drawLight()` was called (since it was created).
 */
export class RecordingRenderer implements Required<Renderer> {
    /**
     * Every call, in order (only with the arguments that were given).
     */
    readonly calls: RecordedCall[] = [];
    readonly stats = null;

    /**
     * @param type The renderer it says it is (for an element that draws differently with each one).
     */
    constructor(readonly type: RendererType = "2d") {}

    get lightCount() {
        return this.callsTo("drawLight").length;
    }

    /**
     * @return The arguments of each call to the given method, in order.
     */
    callsTo<Method extends RendererMethod>(
        method: Method,
    ): Parameters<Required<Renderer>[Method]>[] {
        const args = [];

        for (const call of this.calls) {
            if (call.method === method) {
                args.push(call.args as Parameters<Required<Renderer>[Method]>);
            }
        }

        return args;
    }

    save(...args: Parameters<Renderer["save"]>) {
        this.calls.push({ method: "save", args });
    }

    restore(...args: Parameters<Renderer["restore"]>) {
        this.calls.push({ method: "restore", args });
    }

    translate(...args: Parameters<Renderer["translate"]>) {
        this.calls.push({ method: "translate", args });
    }

    scale(...args: Parameters<Renderer["scale"]>) {
        this.calls.push({ method: "scale", args });
    }

    rotate(...args: Parameters<Renderer["rotate"]>) {
        this.calls.push({ method: "rotate", args });
    }

    multiplyOpacity(...args: Parameters<Renderer["multiplyOpacity"]>) {
        this.calls.push({ method: "multiplyOpacity", args });
    }

    setBlend(...args: Parameters<Required<Renderer>["setBlend"]>) {
        this.calls.push({ method: "setBlend", args });
    }

    fillRect(...args: Parameters<Renderer["fillRect"]>) {
        this.calls.push({ method: "fillRect", args });
    }

    strokeRect(...args: Parameters<Renderer["strokeRect"]>) {
        this.calls.push({ method: "strokeRect", args });
    }

    fillCircle(...args: Parameters<Renderer["fillCircle"]>) {
        this.calls.push({ method: "fillCircle", args });
    }

    strokeCircle(...args: Parameters<Renderer["strokeCircle"]>) {
        this.calls.push({ method: "strokeCircle", args });
    }

    drawImage(...args: Parameters<Renderer["drawImage"]>) {
        this.calls.push({ method: "drawImage", args });
    }

    drawText(...args: Parameters<Renderer["drawText"]>) {
        this.calls.push({ method: "drawText", args });
    }

    draw2D(...args: Parameters<Renderer["draw2D"]>) {
        this.calls.push({ method: "draw2D", args });
    }

    drawGPU(...args: Parameters<Renderer["drawGPU"]>) {
        this.calls.push({ method: "drawGPU", args });
    }

    drawLight(...args: Parameters<Renderer["drawLight"]>) {
        this.calls.push({ method: "drawLight", args });
    }

    drawShockwave(...args: Parameters<Required<Renderer>["drawShockwave"]>) {
        this.calls.push({ method: "drawShockwave", args });
    }
}
