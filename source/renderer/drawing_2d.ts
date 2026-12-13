/**
 * A drawing with the 2d context, for `Renderer.draw2D()`, which the renderer can keep instead of drawing it in each
 * frame: WebGPU keeps it as a texture, until `redraw()` is called (or it's drawn in another box, or at another scale or opacity).
 * The 2d context draws it in each frame, like a function.
 *
 * Keep it in the element, and call `redraw()` when what it draws changes:
 *
 *     class Star extends Game.Element {
 *         protected _drawing = new Game.Drawing2D((ctx) => {
 *             ctx.fillStyle = this.color;
 *             // ...the star's path
 *             ctx.fill();
 *         });
 *
 *         setColor(color: string) {
 *             this.color = color;
 *             this._drawing.redraw();
 *         }
 *
 *         override drawElement(renderer: Game.Renderer) {
 *             renderer.save();
 *             this._applyTransform(renderer);
 *             renderer.draw2D(-10, -10, 20, 20, this._drawing);
 *             renderer.restore();
 *         }
 *     }
 *
 * Examples -- `custom_element`
 */
export class Drawing2D {
    readonly draw: (ctx: CanvasRenderingContext2D) => void;
    protected _version = 0;

    /**
     * @param draw Draws it, like the function of `draw2D()`.
     */
    constructor(draw: (ctx: CanvasRenderingContext2D) => void) {
        this.draw = draw;
    }

    /**
     * Changes each time `redraw()` is called.
     */
    get version() {
        return this._version;
    }

    /**
     * What it draws changed: draw it again, the next time it's drawn.
     */
    redraw() {
        this._version++;
    }
}
