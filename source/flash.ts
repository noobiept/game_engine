import * as Utilities from "@drk4/utilities";
import { Light, LightArgs } from "./light.js";
import { hasReached } from "./time.js";

export interface FlashArgs extends LightArgs {
    duration: number; // how long it takes to fade out, in seconds
    spread?: number; // its radius at the end, as a multiple of its radius at the start (`1` by default: it doesn't change)
    ease?: Utilities.EasingFunction; // how it fades (`Tween.Ease.quadOut` by default: quickly, and then slower)
}

/**
 * A light that flashes: it fades out over its `duration` (from its `intensity` to nothing), spreading out with a
 * `spread` above 1, and then it's destroyed. For a hit, a shot or an explosion. It's updated with the game (it pauses
 * with it), and its `radius` and `intensity` are where it is in the flash.
 *
 *     Game.getCanvas().ambientLight = "#101018";
 *
 *     const flash = new Game.Flash({
 *             x: 100,
 *             y: 50,
 *             radius: 40,
 *             color: "orange",
 *             intensity: 2,
 *             duration: 0.3,
 *             spread: 1.5,
 *         });
 *     Game.addElement( flash ); // gone once it fades out
 *
 * Like any light, it only lights a canvas with an ambient light (see `Light`).
 *
 * Examples -- `gem_tower_defense`
 */
export class Flash extends Light {
    readonly duration: number;
    readonly spread: number;
    readonly ease: Utilities.EasingFunction;

    protected _start_radius: number;
    protected _start_intensity: number;
    protected _time = 0;

    constructor(args: FlashArgs) {
        super(args);

        this.duration = args.duration;
        this.spread = args.spread ?? 1;
        this.ease = args.ease ?? Utilities.Easing.quadOut;
        this._start_radius = this.radius;
        this._start_intensity = this.intensity;
        this.logicEnabled = args.logicEnabled ?? true;
    }

    /**
     * Fade it out, and destroy it at the end (a `duration` that isn't above 0 ends in the first update).
     */
    override logic(deltaTime: number) {
        this._time += deltaTime;

        const done =
            !(this.duration > 0) || hasReached(this._time, this.duration);
        const progress = this.ease(done ? 1 : this._time / this.duration);

        this.intensity = this._start_intensity * (1 - progress);
        this.radius = this._start_radius * (1 + (this.spread - 1) * progress);

        if (done) {
            this.destroy();
        }
    }

    /**
     * A flash like this one, from its start.
     */
    override clone() {
        const flash = new Flash({
            x: this.x,
            y: this.y,
            radius: this._start_radius,
            color: this.color,
            intensity: this._start_intensity,
            falloff: this.falloff,
            duration: this.duration,
            spread: this.spread,
            ease: this.ease,
        });

        this._copyPropertiesTo(flash);
        return flash;
    }
}
