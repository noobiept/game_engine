import { Element, ElementArgs } from "./element.js";
import type { Renderer } from "./renderer/renderer.js";
import type { LightArgs } from "./light.js";

/** A light at the center of an image, with the same defaults as a Light. */
export type BitmapLight = Pick<
    LightArgs,
    "radius" | "color" | "intensity" | "falloff"
>;

export interface BitmapArgs extends ElementArgs {
    image: HTMLImageElement;
    light?: BitmapLight | null;
}

/**
 * The images are expected to be in a certain orientated (this way ->), so that the rotations match.
 *
 * Basic Usage:
 *
 *     const bitmap = new Game.Bitmap({
 *             x: 10,
 *             y: 20,
 *             image: Game.Preload.requireImage( 'id' )
 *         });
 *     Game.addElement( bitmap );
 *
 * Examples -- `clone`, `minesweeper`, `multiple_canvas`, `preload`
 */
export class Bitmap extends Element {
    /** Follows the image's transform, including interpolation and opacity. Set to `null` to turn it off. */
    light: BitmapLight | null;
    protected _image!: HTMLImageElement;
    protected _source_x: number;
    protected _source_y: number;

    constructor(args: BitmapArgs) {
        super(args);

        this.light = args.light ? { ...args.light } : null;
        this.image = args.image;
        this._source_x = 0;
        this._source_y = 0;
    }

    drawElement(renderer: Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        renderer.drawImage(
            this._image,
            this._source_x,
            this._source_y,
            this._width,
            this._height,
            -this._half_width,
            -this._half_height,
            this._width,
            this._height,
        );
        this._drawLight(renderer);
        renderer.restore();
    }

    protected _drawLight(renderer: Renderer) {
        const light = this.light;
        if (light) {
            renderer.drawLight(
                0,
                0,
                light.radius,
                light.color ?? "white",
                light.intensity ?? 1,
                light.falloff ?? 2,
            );
        }
    }

    clone() {
        const element = new Bitmap({
            x: this.x,
            y: this.y,
            image: this._image,
            light: this.light,
        });
        this._copyPropertiesTo(element);

        return element;
    }

    get image() {
        return this._image;
    }

    set image(newImage: HTMLImageElement) {
        this._width = newImage.width;
        this._height = newImage.height;
        this._half_width = newImage.width / 2;
        this._half_height = newImage.height / 2;
        this._image = newImage;
        this._shapeChanged();
    }
}
