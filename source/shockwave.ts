import * as Utilities from "@drk4/utilities";
import { Element, ElementArgs } from "./element.js";
import * as Game from "./game.js";
import type { Renderer } from "./renderer/renderer.js";
import { hasReached } from "./time.js";

export interface ShockwaveArgs extends ElementArgs {
    radius: number; // how far it spreads, in pixels
    thickness?: number; // how thick its ring is, in pixels (`60` by default)
    strength?: number; // how far it moves the picture at the start, in pixels: outwards (`12` by default), or inwards below 0
    duration?: number; // how long it lasts, in seconds (`0.5` by default)
}

/**
 * A shockwave: a ring that spreads out from its position and bends the picture where it passes, like glass. It weakens
 * until it's gone, and then it's destroyed. For an explosion, a heavy hit or a landing. It's updated with the game (it
 * pauses with it).
 *
 *     const wave = new Game.Shockwave({
 *             x: 100,
 *             y: 50,
 *             radius: 200,
 *             strength: 16,
 *         });
 *     Game.addElement( wave ); // gone once it fades
 *
 * It bends everything on its canvas (with its lights), also what's added after it. Put what should stay still, like a
 * score, on another canvas. Up to about a third of the `thickness`, the `strength` bends the picture, and above that the
 * ring starts to show parts of it twice.
 *
 * Its scale, rotation and opacity (which weakens it) apply to it. It has no shape: it doesn't collide, nor gets the
 * mouse events.
 *
 * Examples -- `iron_clash`
 */
export class Shockwave extends Element {
    readonly radius: number;
    readonly thickness: number;
    readonly strength: number;
    readonly duration: number;

    protected _time = 0;
    protected _previous_time = 0;

    constructor(args: ShockwaveArgs) {
        super(args);

        this.radius = args.radius;
        this.thickness = args.thickness ?? 60;
        this.strength = args.strength ?? 12;
        this.duration = args.duration ?? 0.5;
        this.logicEnabled = args.logicEnabled ?? true;
    }

    /**
     * It has no shape (no vertices), for the collision detection and the mouse events.
     */
    override updateVertices() {
        this.vertices = null;
    }

    /**
     * Spread it out, and destroy it at the end (a `duration` that isn't above 0 ends in the first update).
     */
    override logic(deltaTime: number) {
        this._time += deltaTime;

        if (!(this.duration > 0) || hasReached(this._time, this.duration)) {
            this.destroy();
        }
    }

    /** @internal */
    override _savePrevious() {
        super._savePrevious();
        this._previous_time = this._time;
    }

    drawElement(renderer: Renderer) {
        if (!renderer.drawShockwave) return;
        // with a fixed update rate, it's drawn between the last two steps (like the elements' positions)
        const alpha = Game._getRenderAlpha();
        const time =
            alpha >= 1 || !this._has_previous
                ? this._time
                : Utilities.lerp(this._previous_time, this._time, alpha);
        const progress = this.duration > 0 ? time / this.duration : 1;

        if (progress >= 1) {
            return;
        }

        renderer.save();
        this._applyTransform(renderer);
        renderer.drawShockwave(
            0,
            0,
            this.radius * Utilities.Easing.quadOut(progress),
            this.thickness,
            this.strength * (1 - progress),
        );
        renderer.restore();
    }

    /**
     * A shockwave like this one, from its start.
     */
    clone() {
        const wave = new Shockwave({
            x: this.x,
            y: this.y,
            radius: this.radius,
            thickness: this.thickness,
            strength: this.strength,
            duration: this.duration,
        });

        this._copyPropertiesTo(wave);
        return wave;
    }
}
