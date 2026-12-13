import { Element, ElementArgs } from "./element.js";
import type { Renderer } from "./renderer/renderer.js";

export interface LightArgs extends ElementArgs {
    radius: number; // how far it reaches, in pixels
    color?: string; // a CSS color (white by default)
    intensity?: number; // how bright it is: `1` (the default) is the color at its center, more stays at the color further out
    falloff?: number; // how it fades towards its edge: `1` evenly, more sooner, less later (`0` is a disc). `2` by default
}

/**
 * A round light. It lights the canvas it's in only when the canvas has an ambient light (see `Canvas.ambientLight`):
 * what's drawn on the canvas is multiplied by the ambient light, and by the lights where they reach. Its light fades
 * from its center to its edge (its `radius`): it's `(1 - distance / radius) ^ falloff` times its color and `intensity`.
 *
 * Its settings are plain properties: change them while the game runs, or animate them with a `Game.Tween` (a torch that
 * flickers, or runs out). Its `opacity` dims it, and its scale stretches it (into an ellipse). Add it to a container to
 * have it follow the container. A light has no shape: it doesn't collide, nor gets the mouse events.
 *
 *     Game.getCanvas().ambientLight = "#101018";
 *
 *     const torch = new Game.Light({
 *             radius: 120,
 *             color: "#ffb45c",
 *         });
 *     player.addChild( torch ); // a container
 *
 * Examples -- `dungeon`
 */
export class Light extends Element {
    radius: number;
    color: string;
    intensity: number;
    falloff: number;

    constructor(args: LightArgs) {
        super(args);

        this.radius = args.radius;
        this.color = args.color ?? "white";
        this.intensity = args.intensity ?? 1;
        this.falloff = args.falloff ?? 2;
    }

    /**
     * A light has no shape (no vertices), for the collision detection and the mouse events.
     */
    override updateVertices() {
        this.vertices = null;
    }

    drawElement(renderer: Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        renderer.drawLight(
            0,
            0,
            this.radius,
            this.color,
            this.intensity,
            this.falloff,
        );
        renderer.restore();
    }

    clone() {
        const light = new Light({
            x: this.x,
            y: this.y,
            radius: this.radius,
            color: this.color,
            intensity: this.intensity,
            falloff: this.falloff,
        });
        this._copyPropertiesTo(light);

        return light;
    }
}
