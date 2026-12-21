import * as Utilities from "@drk4/utilities";
import { Element, ElementArgs } from "./element.js";
import * as Game from "./game.js";
import type { Renderer } from "./renderer/renderer.js";
import { hasReached } from "./time.js";

const CLONE_FROM = Symbol("cloneFrom");

export interface SparksArgs extends ElementArgs {
    count: number; // how many sparks
    color?: string; // the sparks' color (a CSS color, `"#ffd27a"` by default)
    lightColor?: string; // the color of their lights (the sparks' color by default)
    size?: number; // a spark's radius, in pixels (`1.5` by default)
    distance?: number; // how far they fly, at most, in pixels (`40` by default): each one from a third of it to all of it
    duration?: number; // how long they last, at most, in seconds (`0.7` by default): each one from half of it to all of it
    light?: number; // the radius of each spark's light, in pixels (`16` by default, `0` for none)
    intensity?: number; // how bright their lights are (`1.2` by default)
    /** A generator from `seededRandom()` or a function like `Math.random` (the default). */
    random?: Utilities.SeededRandom | (() => number);
    /** @internal */
    [CLONE_FROM]?: Sparks;
}

/**
 * A burst of sparks: they fly out from its position, each in a random direction, slowing down and fading, each one with
 * a small light. It's destroyed once the last one fades. One element draws them all (the sparks aren't elements), so a
 * burst is cheap: for a hit, an explosion, or a monster that dies.
 *
 *     Game.getCanvas().ambientLight = "#101018";
 *
 *     const sparks = new Game.Sparks({
 *             x: 100,
 *             y: 50,
 *             count: 20,
 *             color: "#fff3d6",
 *             lightColor: "orange",
 *         });
 *     Game.addElement( sparks ); // gone once they fade
 *
 * It's updated with the game (it pauses with it), and its position, scale, rotation and opacity apply to all of its
 * sparks. Their lights only light a canvas with an ambient light (see `Light`). It has no shape: it doesn't collide,
 * nor gets the mouse events.
 *
 * Examples -- `gem_tower_defense`
 */
export class Sparks extends Element {
    readonly count: number;
    readonly color: string;
    readonly lightColor: string;
    readonly size: number;
    readonly light: number;
    readonly intensity: number;

    protected _sparks: number[]; // for each spark: its direction (x and y), its distance, and its duration
    protected _duration = 0; // of the longest spark
    protected _time = 0;
    protected _previous_time = 0;

    constructor(args: SparksArgs) {
        super(args);

        this.count = Math.max(0, Math.floor(args.count));
        this.color = args.color ?? "#ffd27a";
        this.lightColor = args.lightColor ?? this.color;
        this.size = args.size ?? 1.5;
        this.light = args.light ?? 16;
        this.intensity = args.intensity ?? 1.2;
        this.logicEnabled = args.logicEnabled ?? true;

        const original = args[CLONE_FROM];
        if (original) {
            this._sparks = original._sparks.slice();
            this._duration = original._duration;
            return;
        }

        const random =
            typeof args.random === "function"
                ? args.random
                : (args.random?.next ?? Math.random);
        const distance = args.distance ?? 40;
        const duration = args.duration ?? 0.7;

        this._sparks = [];
        for (let a = 0; a < this.count; a++) {
            const angle = random() * 2 * Math.PI;
            const sparkDuration = duration * (0.5 + 0.5 * random());

            this._sparks.push(
                Math.cos(angle),
                Math.sin(angle),
                distance * (1 / 3 + (2 / 3) * random()),
                sparkDuration,
            );
            this._duration = Math.max(this._duration, sparkDuration);
        }
    }

    /**
     * The sparks have no shape (no vertices), for the collision detection and the mouse events.
     */
    override updateVertices() {
        this.vertices = null;
    }

    /**
     * Move the sparks on, and destroy it once the last one fades.
     */
    override logic(deltaTime: number) {
        this._time += deltaTime;

        if (hasReached(this._time, this._duration)) {
            this.destroy();
        }
    }

    /** @internal */
    override _savePrevious() {
        super._savePrevious();
        this._previous_time = this._time;
    }

    drawElement(renderer: Renderer) {
        // with a fixed update rate, the sparks are drawn between the last two steps (like the elements' positions)
        const alpha = Game._getRenderAlpha();
        const time =
            alpha >= 1 || !this._has_previous
                ? this._time
                : Utilities.lerp(this._previous_time, this._time, alpha);
        const sparks = this._sparks;

        renderer.save();
        this._applyTransform(renderer);

        for (let index = 0; index < sparks.length; index += 4) {
            const duration = sparks[index + 3];

            if (time >= duration) {
                continue;
            }

            const progress = time / duration;
            const flown =
                Utilities.Easing.quadOut(progress) * sparks[index + 2];
            const x = sparks[index] * flown;
            const y = sparks[index + 1] * flown;

            renderer.save();
            renderer.multiplyOpacity(1 - progress);
            renderer.fillCircle(x, y, this.size, this.color);

            if (this.light > 0) {
                renderer.drawLight(
                    x,
                    y,
                    this.light,
                    this.lightColor,
                    this.intensity,
                    2,
                );
            }

            renderer.restore();
        }

        renderer.restore();
    }

    /**
     * Sparks like these ones (the same ones), from the start.
     */
    clone() {
        const sparks = new Sparks({
            x: this.x,
            y: this.y,
            count: this.count,
            color: this.color,
            lightColor: this.lightColor,
            size: this.size,
            light: this.light,
            intensity: this.intensity,
            [CLONE_FROM]: this,
        });

        this._copyPropertiesTo(sparks);

        return sparks;
    }
}
