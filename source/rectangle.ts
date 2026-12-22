import { Element, ElementArgs } from "./element.js";
import type { Renderer } from "./renderer/renderer.js";

export interface RectangleArgs extends ElementArgs {
    width: number;
    height: number;
    color: string;
    fill?: boolean; // fill or stroke
}

/**
 * Basic Usage:
 *
 *     const rectangle = new Game.Rectangle({
 *             x: 100,
 *             y: 200,
 *             width: 10,
 *             height: 20,
 *             color: 'gray'
 *         });
 *     Game.addElement( rectangle );
 *
 * Examples -- `basic_example`, `bullets`, `clone`, `collision_detection`, `custom_element`, `game_of_life`, `grid`, `mouse_move`, `multiple_canvas`, `preload`, `snake`, `tower_defense`, `tween`
 */
export class Rectangle extends Element {
    color: string;
    fill: boolean;

    constructor(args: RectangleArgs) {
        super(args);

        this.fill = args.fill ?? true;
        this._width = args.width;
        this._height = args.height;
        this._half_width = args.width / 2;
        this._half_height = args.height / 2;
        this.color = args.color;
    }

    /**
     * Draw this element.
     *
     * @param renderer What draws on the canvas.
     */
    drawElement(renderer: Renderer) {
        renderer.save();
        this._applyTransform(renderer);

        if (this.fill) {
            renderer.fillRect(
                -this._half_width,
                -this._half_height,
                this._width,
                this._height,
                this.color,
            );
        } else {
            renderer.strokeRect(
                -this._half_width,
                -this._half_height,
                this._width,
                this._height,
                this.color,
            );
        }
        renderer.restore();
    }

    /** @internal */
    protected override _outlineMargin() {
        return this.fill ? 0 : 0.5; // half of the line
    }

    clone() {
        const element = new Rectangle({
            x: this.x,
            y: this.y,
            width: this._width,
            height: this._height,
            color: this.color,
            fill: this.fill,
        });
        this._copyPropertiesTo(element);

        return element;
    }
}
