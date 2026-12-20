import { Element, ElementArgs } from "./element.js";
import type { Renderer } from "./renderer/renderer.js";
import type { LightArgs } from "./light.js";

/** A light positioned relative to the center of the image or sprite frame. */
export type BitmapLight = Pick<
    LightArgs,
    "radius" | "color" | "intensity" | "falloff"
> & {
    /** Horizontal offset in local pixels, positive to the right (default 0). */
    offsetX?: number;
    /** Vertical offset in local pixels, positive down (default 0). */
    offsetY?: number;
    /** Stretch the light around its own center along the image's x axis (default 1). */
    scaleX?: number;
    /** Stretch the light around its own center along the image's y axis (default 1). */
    scaleY?: number;
};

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
        if (!light) return;

        const { offsetX = 0, offsetY = 0, scaleX = 1, scaleY = 1 } = light;
        if (scaleX === 0 || scaleY === 0) return;

        const stretched = scaleX !== 1 || scaleY !== 1;
        if (stretched) {
            // Stretch around the light's center, leaving the offset unchanged.
            renderer.save();
            renderer.translate(offsetX, offsetY);
            renderer.scale(scaleX, scaleY);
        }
        renderer.drawLight(
            stretched ? 0 : offsetX,
            stretched ? 0 : offsetY,
            light.radius,
            light.color ?? "white",
            light.intensity ?? 1,
            light.falloff ?? 2,
        );
        if (stretched) renderer.restore();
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

    /** Top left of the current frame in the source image. @internal */
    _sourceOrigin() {
        return { x: this._source_x, y: this._source_y };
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
