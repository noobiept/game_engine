import { Element, ElementArgs } from "./element.js";
import { Drawing2D } from "./renderer/drawing_2d.js";
import type { Renderer } from "./renderer/renderer.js";

export interface RectangleArgs extends ElementArgs {
    width: number;
    height: number;
    color: string;
    fill?: boolean; // fill or stroke
    /** Radius in local pixels. Rounding changes the drawing only, leaving the hit box rectangular. */
    cornerRadius?: number;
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
    /** Positive values round the corners up to half the shorter side. Defaults to zero. */
    cornerRadius: number;
    private _roundedDrawing?: {
        radius: number;
        color: string;
        fill: boolean;
        drawing: Drawing2D;
    };

    constructor(args: RectangleArgs) {
        super(args);

        this.fill = args.fill ?? true;
        this.cornerRadius = args.cornerRadius ?? 0;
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

        if (this.cornerRadius > 0) {
            this._drawRoundedRectangle(renderer);
        } else if (this.fill) {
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

    private _drawRoundedRectangle(renderer: Renderer) {
        const { fill, color } = this;
        const width = Math.abs(this._width);
        const height = Math.abs(this._height);
        const radius = Math.min(this.cornerRadius, width / 2, height / 2);
        // WebGPU already keys the drawing by its bounds. Reuse it while its style stays the same.
        if (
            this._roundedDrawing?.radius !== radius ||
            this._roundedDrawing.color !== color ||
            this._roundedDrawing.fill !== fill
        ) {
            this._roundedDrawing = {
                radius,
                color,
                fill,
                drawing: new Drawing2D((ctx) => {
                    ctx.beginPath();
                    ctx.roundRect(
                        -this._half_width,
                        -this._half_height,
                        this._width,
                        this._height,
                        radius,
                    );
                    if (fill) {
                        ctx.fillStyle = color;
                        ctx.fill();
                    } else {
                        ctx.strokeStyle = color;
                        ctx.lineWidth = 1;
                        ctx.stroke();
                    }
                }),
            };
        }
        const margin = this._drawingMargin();
        renderer.draw2D(
            -width / 2 - margin,
            -height / 2 - margin,
            width + 2 * margin,
            height + 2 * margin,
            this._roundedDrawing.drawing,
        );
    }

    /** @internal */
    protected override _drawingMargin() {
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
            cornerRadius: this.cornerRadius,
        });
        this._copyPropertiesTo(element);

        return element;
    }
}
