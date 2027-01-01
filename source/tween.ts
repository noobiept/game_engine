import * as Utilities from "@drk4/utilities";
import type { Camera } from "./camera.js";
import type { Element } from "./element.js";
import { prefersReducedMotion, SNAP_TWEEN_PROPERTY } from "./motion.js";
import { hasReached } from "./time.js";

export enum TweenAction {
    properties,
    wait,
    call,
}

type TweenProperties = Record<string, number>;

export interface TweenArgs {
    // `true` removes the target's other tweens when this one is created. `"properties"` only takes the properties this
    // tween animates out of the target's other tweens, when the step that animates them starts (they keep animating
    // the rest, and their `.call()` steps still run).
    override?: boolean | "properties";
    /**
     * When the player requests reduced motion, "skip" finishes .to() steps immediately and "hold" keeps the
     * current values until the scheduled end. Both keep waits and callbacks. A .call() after a skipped step
     * runs in the next update.
     */
    reducedMotion?: "skip" | "hold";
}

export type TweenStep =
    | {
          action: TweenAction.properties;
          duration: number;
          end_properties: TweenProperties;
          ease: Utilities.EasingFunction;
      }
    | {
          action: TweenAction.wait;
          duration: number;
      }
    | {
          action: TweenAction.call;
          callback: () => any;
      };

/**
 * Basic Usage:
 *
 *     const rectangle = new Game.Rectangle({
 *             x: 10,
 *             y: 10,
 *             width: 10,
 *             height: 10,
 *             color: 'green'
 *         });
 *     Game.addElement( rectangle );
 *
 *     const tween = new Game.Tween( rectangle );
 *
 *     tween.to( { x: 200 }, 2 ).wait( 1 ).call( function()
 *         {
 *         console.log( 'Finished!' );
 *         }).start();
 *
 * When two tweens set the same property at once, the newest one's value is the one that stays, but the older one
 * keeps running until it ends. To start a move from where the element is (a new move per key press), while its other
 * tweens keep going (a fade-in), use `override: "properties"`:
 *
 *     new Game.Tween( block, { override: 'properties' } ).to( { x: 200, y: 100 }, 0.1 ).start();
 *
 * Examples -- `2048`, `basic_example`, `clone`, `multiple_canvas`, `tween`, `tween_override`
 */
export class Tween {
    /** @internal */
    static _tweens: Tween[] = [];

    protected _element: Record<string, any>;
    protected _steps: TweenStep[];
    protected _current_step: TweenStep | null;
    protected _start_properties: TweenProperties | null;
    protected _count: number;
    protected _update: ((delta: number) => any) | null;
    protected _active: boolean; // if it's in the list of tweens being updated
    protected _override_properties: boolean; // take this tween's properties out of the element's other tweens when it starts
    private readonly _reduced_motion: TweenArgs["reducedMotion"];
    private skipped = false; // if a `.to()` step was skipped since the last update

    constructor(element: object, options?: TweenArgs) {
        // remove any existing tweens on the target (`this` isn't registered yet, so it won't remove itself)
        if (options?.override === true) {
            Tween.removeTweens(element);
        }

        this._override_properties = options?.override === "properties";
        this._reduced_motion = options?.reducedMotion;

        this._element = element as Record<string, any>;
        this._steps = [];
        this._current_step = null;
        this._start_properties = null;
        this._count = 0;
        this._update = null;
        this._active = false;
    }

    /** True from start() until this tween finishes or is removed, including while its scene is paused. */
    get active() {
        return this._active;
    }

    /**
     * Start the tween animation.
     *
     * @return The tween object, to keep it (and `remove()` it later): `const slide = new Tween( block ).to( ... ).start();`
     */
    start() {
        if (!this._active) {
            this._active = true;
            Tween._tweens.push(this);
        }

        this.nextStep();

        return this;
    }

    /**
     * Set the end value of some properties, and the animation duration.
     *
     * @param properties The `key` is the element's properties we want to animate, and the `value` is the value that property will have at the end of the animation.
     * @param duration Duration of the animation.
     * @param ease Ease function, that describes how the value of the property will progress between the animation
     * (one of `Tween.Ease`, like `Tween.Ease.quadOut`; `linear` by default).
     * @return The tween object for chaining.
     */
    to(
        properties: TweenProperties,
        duration: number,
        ease?: Utilities.EasingFunction,
    ) {
        if (typeof ease === "undefined") {
            ease = Tween.Ease.linear;
        }

        // a copy, since `override: "properties"` can take properties out of it (with the properties the update reads,
        // the inherited ones as well)
        const endProperties: TweenProperties = {};

        for (const property in properties) {
            endProperties[property] = properties[property];
        }

        this._steps.push({
            action: TweenAction.properties,
            end_properties: endProperties,
            duration: duration,
            ease: ease,
        });

        return this;
    }

    /**
     * Wait for some time doing nothing.
     *
     * @param duration Duration of the wait.
     * @return The tween object for chaining.
     */
    wait(duration: number) {
        this._steps.push({
            action: TweenAction.wait,
            duration: duration,
        });

        return this;
    }

    /**
     * Call a given function. If it throws, stop this tween and propagate the error.
     *
     * @param callback The function to be called.
     * @return The tween object for chaining.
     */
    call(callback: () => any) {
        this._steps.push({
            action: TweenAction.call,
            callback: callback,
        });

        return this;
    }

    /**
     * Take some properties out of the element's other tweens (for `override: "properties"`, when the step that animates
     * them starts).
     */
    protected _takeOverProperties(properties: Set<string>) {
        for (const tween of Tween._tweens) {
            if (tween !== this && tween._element === this._element) {
                tween._removeProperties(properties);
            }
        }
    }

    /**
     * Stop animating some properties. A step left with nothing to animate still takes its time, so the steps after it
     * (a `.call()`) keep their timing.
     */
    protected _removeProperties(properties: Set<string>) {
        const current = this._current_step;

        if (current?.action === TweenAction.properties) {
            for (const property of properties) {
                delete current.end_properties[property];
                delete this._start_properties?.[property];
            }
        }

        for (let a = 0; a < this._steps.length; a++) {
            const step = this._steps[a];

            if (step.action !== TweenAction.properties) {
                continue;
            }

            for (const property of properties) {
                delete step.end_properties[property];
            }

            if (
                this._reduced_motion !== "skip" &&
                Object.keys(step.end_properties).length === 0
            ) {
                this._steps[a] = {
                    action: TweenAction.wait,
                    duration: step.duration,
                };
            }
        }
    }

    /**
     * Remove the tween (it stops, and the remaining steps aren't run).
     */
    remove() {
        const index = Tween._tweens.indexOf(this);

        if (index >= 0) {
            Tween._tweens.splice(index, 1);
        }

        this._deactivate();
    }

    /**
     * Stop updating the tween (when it's taken out of the tweens list).
     */
    protected _deactivate() {
        this._active = false;
        this._current_step = null;
        this._update = null;
        this.skipped = false;
    }

    /**
     * Move unto the next step in the tween animation.
     *
     * @param leftover Time (in seconds) left over from the previous step, which is applied to this step (so the steps don't fall behind).
     */
    nextStep(leftover = 0) {
        // A skipped animation takes no time, so one that repeats itself from its callback would never end. The callback
        // waits for the next update, where the steps after it still get all the time that passed.
        if (this.skipped && this._steps[0]?.action === TweenAction.call) {
            this._current_step = null;
            this._update = (deltaTime) => this.nextStep(leftover + deltaTime);
            return;
        }

        const step = this._steps.shift();

        if (!step) {
            this.remove();
            return;
        }

        this._current_step = step;

        if (step.action === TweenAction.call) {
            try {
                step.callback();
            } catch (error) {
                // A call has no update function. Leaving it active would keep other code waiting forever.
                this.remove();
                throw error;
            }

            // The callback may have removed or restarted the tween.
            if (this._active && this._current_step === step) {
                this.nextStep(leftover);
            }
        } else if (step.action === TweenAction.wait) {
            this._count = 0;
            this._update = this.waitUpdate;

            if (leftover > 0) {
                this.waitUpdate(leftover);
            }
        } else if (step.action === TweenAction.properties) {
            if (this._override_properties) {
                this._takeOverProperties(
                    new Set(Object.keys(step.end_properties)),
                );
            }

            const startProperties: TweenProperties = {};

            for (const property in step.end_properties) {
                startProperties[property] = this._element[property];
                if (this._current_step !== step) return;
            }

            this._start_properties = startProperties;
            this._count = 0;
            this._update = this.propertiesUpdate;

            if (
                leftover > 0 ||
                (this._reduced_motion === "skip" && prefersReducedMotion())
            ) {
                this.propertiesUpdate(leftover);
            }
        }
    }

    /**
     * .wait() tick logic.
     *
     * @param deltaTime Time elapsed since the last update.
     */
    protected waitUpdate(deltaTime: number) {
        const step = this._current_step;

        if (!step || step.action !== TweenAction.wait) {
            return;
        }

        this._count += deltaTime;

        if (hasReached(this._count, step.duration)) {
            this.nextStep(Math.max(this._count - step.duration, 0));
        }
    }

    /**
     * .to() tick logic.
     *
     * @param deltaTime Time elapsed since the last update.
     */
    protected propertiesUpdate(deltaTime: number) {
        const step = this._current_step;
        const startProperties = this._start_properties;

        if (
            !step ||
            step.action !== TweenAction.properties ||
            !startProperties
        ) {
            return;
        }

        this._count += deltaTime;

        const reduce = this._reduced_motion && prefersReducedMotion();
        const skip = reduce && this._reduced_motion === "skip";
        if (skip || hasReached(this._count, step.duration)) {
            // make sure it ends exactly on the end value
            for (const property in step.end_properties) {
                this._element[property] = step.end_properties[property];
                if (reduce) {
                    const target = this._element as Partial<Element | Camera>;
                    target[SNAP_TWEEN_PROPERTY]?.(property);
                }
                // A setter can remove this tween, even starting another step on it.
                if (this._current_step !== step) return;
            }

            if (skip) {
                this.skipped = true;
            }

            // A mid-animation change gives only this update's time to the next step.
            this.nextStep(
                skip ? deltaTime : Math.max(this._count - step.duration, 0),
            );
            return;
        }

        // Keep counting time even when we stop drawing intermediate values mid-step.
        if (reduce) return;

        // how far into the complete movement we're in
        const percentage = this._count / step.duration;

        const value = step.ease(percentage);

        for (const property in step.end_properties) {
            // The easing function or a previous setter can cancel this step.
            if (this._current_step !== step) return;
            const start = startProperties[property];
            const end = step.end_properties[property];

            this._element[property] = Utilities.lerp(start, end, value);
        }
    }

    /**
     * Returns an existing tween of an element, or null if there's no active tween working on the element.
     *
     * @param element The element that has a tween animation.
     * @return The associated tween object.
     */
    static getTween(element: object) {
        for (let a = Tween._tweens.length - 1; a >= 0; a--) {
            const tween = Tween._tweens[a];

            if (tween._element === element) {
                return tween;
            }
        }

        return null;
    }

    /**
     * Stop animating some properties of an element, in all its tweens (they keep animating the rest, and their
     * `.call()` steps still run). For an element moved somewhere at once while a tween moves it (a teleport):
     *
     *     Tween.removeProperties( player, [ 'x', 'y' ] );
     *     player.setPosition( 50, 50 );
     *
     * @param element The element whose tweens animate the properties.
     * @param properties The names of the properties.
     */
    static removeProperties(element: object, properties: readonly string[]) {
        const names = new Set(properties);

        for (const tween of Tween._tweens) {
            if (tween._element === element) {
                tween._removeProperties(names);
            }
        }
    }

    /**
     * Remove all the tweens of an element.
     *
     * @param element The element associated with the tweens we want to remove.
     */
    static removeTweens(element: object) {
        for (let a = Tween._tweens.length - 1; a >= 0; a--) {
            const tween = Tween._tweens[a];

            if (tween._element === element) {
                Tween._tweens.splice(a, 1);
                tween._deactivate();
            }
        }
    }

    /**
     * Remove all the tween animations.
     */
    static removeAll() {
        const tweens = Tween._tweens.splice(0);

        for (const tween of tweens) {
            tween._deactivate();
        }
    }

    /**
     * Gets called in the game loop, to update all the tween animations.
     *
     * @param deltaTime Time elapsed since the last update.
     */
    static update(deltaTime: number) {
        // go through a copy, since the tweens can add/remove tweens (from a `.call()` step for example)
        const tweens = Tween._tweens.slice();

        // from the oldest to the newest, so when two tweens set the same property, the newest one's value is the one
        // that stays (the older one could otherwise take over at its own progress when the newer one is started, and
        // the element jumps once it ends)
        for (const tween of tweens) {
            const element = tween._element as Partial<Element>;

            // skip the ones removed in the meantime
            if (tween._active && !element._isInPausedScene?.()) {
                tween.skipped = false;
                tween._update?.(deltaTime);
            }
        }
    }
}

export namespace Tween {
    /**
     * Ease functions, which describe how the value of the properties progresses during the animation: the `Easing`
     * functions of `@drk4/utilities` (see https://easings.net/ for how each one moves). The `In` ones start slow, the
     * `Out` ones end slow, and the `InOut` ones do both. Some go a bit past the start or end value on the way
     * (`backOut`, `elasticOut`), the tween still ends on the end value.
     *
     *     new Game.Tween( coin ).to( { y: 50 }, 0.5, Game.Tween.Ease.bounceOut ).start();
     */
    export const Ease = {
        ...Utilities.Easing,

        /**
         * @deprecated The same as `quadIn`, its name before the other ease functions were added.
         */
        quadraticIn: Utilities.Easing.quadIn,
    };
}
