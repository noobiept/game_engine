import { Element, ElementArgs } from "./element.js";
import type { Renderer } from "./renderer/renderer.js";

export interface BitmapArgs extends ElementArgs {
    image: HTMLImageElement;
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
 *     Game.addElement( image );
 *
 * Examples -- `clone`, `minesweeper`, `multiple_canvas`, `preload`
 */
export class Bitmap extends Element {
    protected _image!: HTMLImageElement;
    protected _source_x: number;
    protected _source_y: number;

    constructor(args: BitmapArgs) {
        super(args);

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
        renderer.restore();
    }

    clone() {
        const element = new Bitmap({
            x: this.x,
            y: this.y,
            image: this._image,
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
