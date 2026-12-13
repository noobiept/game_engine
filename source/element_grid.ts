import { EventDispatcher, EventDispatcherArgs } from "./event_dispatcher.js";
import { Grid, GridArgs } from "./grid.js";
import { Rectangle } from "./rectangle.js";
import { Element } from "./element.js";
import * as Game from "./game.js";
import { Tween } from "./tween.js";

export interface ElementGridArgs extends EventDispatcherArgs, GridArgs {
    squareSize: number;
    refX?: number;
    refY?: number;
    background?: { color: string; fill: boolean; canvasId?: number };
}

/**
 * Basic Usage:
 *
 *     const rectangle = new Game.Rectangle({
 *             width: 10,
 *             height: 10,
 *             color: 'green'
 *         });
 *     Game.addElement( rectangle );
 *
 *     const grid = new Game.ElementGrid({
 *             squareSize: 10,
 *             columns: 20,
 *             lines: 20
 *         });
 *     grid.add( rectangle, 10, 10 );
 *
 * Events:
 *
 * - `collision` -- `listener( data: { element: Element; collidedWith: Element; } );`
 *
 * Examples -- `2048`, `game_of_life`, `grid`, `minesweeper`, `snake`
 */
export class ElementGrid extends Grid {
    squareSize: number;
    refX: number;
    refY: number;
    protected _background: Rectangle | null;
    events: EventDispatcher; // since typescript doesn't allow multiple class inheritance, we need to deal with the events through a property

    constructor(args: ElementGridArgs) {
        super(args);

        const refX = args.refX ?? args.squareSize / 2;
        const refY = args.refY ?? args.squareSize / 2;

        if (typeof args.background !== "undefined") {
            const width = args.squareSize * args.columns;
            const height = args.squareSize * args.lines;

            this._background = new Rectangle({
                x: refX + width / 2 - args.squareSize / 2,
                y: refY + height / 2 - args.squareSize / 2,
                width: width,
                height: height,
                color: args.background.color,
                fill: args.background.fill,
            });

            Game.getCanvas(args.background.canvasId ?? 0).addChild(
                this._background,
            );
        } else {
            this._background = null;
        }

        this.events = new EventDispatcher(args);
        this.squareSize = args.squareSize;
        this.refX = refX;
        this.refY = refY;
    }

    /**
     * Get the equivalent x/y position from a column/line position.
     *
     * @param column The column position.
     * @param line The line position.
     * @return The x/y position.
     */
    toCanvas(column: number, line: number) {
        return {
            x: this.refX + column * this.squareSize,
            y: this.refY + line * this.squareSize,
        };
    }

    /**
     * Get the equivalent column/line position from a x/y position.
     *
     * @param x The x position.
     * @param y The y position.
     * @return The column/line position.
     */
    toGrid(x: number, y: number) {
        return {
            column: Math.round((x - this.refX) / this.squareSize),
            line: Math.round((y - this.refY) / this.squareSize),
        };
    }

    /**
     * Add an `Element` to a grid position.
     * Throws an exception if its an invalid column/line position.
     *
     * @param element The element to be added.
     * @param column The column position.
     * @param line The line position.
     * @return The previous element that was in that position (or `null` if there wasn't one).
     */
    override add(element: Element, column: number, line: number) {
        const previous = super.add(element, column, line);
        const canvasPosition = this.toCanvas(column, line);

        element.setPosition(canvasPosition.x, canvasPosition.y);
        element.grid_data = {
            column: column,
            line: line,
        };

        if (previous !== null && previous !== element) {
            // it's no longer in the grid
            previous.grid_data.column = -1;
            previous.grid_data.line = -1;

            this.events.dispatchEvent("collision", {
                element: element,
                collidedWith: previous,
            });
        }

        return previous;
    }

    /**
     * Move an element from one grid position to another (the element needs to be already in the grid).
     * Throws an exception if any of the positions are invalid.
     *
     * @param sourceColumn The source column of an existing element.
     * @param sourceLine The source line of an existing element.
     * @param destColumn The destination column position.
     * @param destLine The destination line position.
     * @param duration If duration >0, then a tween animation is going to be applied to the movement.
     * @return The previous element that was in the destination position (or null if there wasn't one).
     */
    override move(
        sourceColumn: number,
        sourceLine: number,
        destColumn: number,
        destLine: number,
        duration?: number,
    ) {
        const element = this.get(sourceColumn, sourceLine);

        if (
            element === null ||
            (sourceColumn === destColumn && sourceLine === destLine)
        ) {
            return null;
        }

        const previous = super.move(
            sourceColumn,
            sourceLine,
            destColumn,
            destLine,
        );

        const canvasPosition = this.toCanvas(destColumn, destLine);

        element.grid_data.column = destColumn;
        element.grid_data.line = destLine;

        // move immediately (and stop a move that is still running, the element's other tweens keep going)
        if (typeof duration === "undefined" || duration <= 0) {
            Tween.removeProperties(element, ["x", "y"]);
            element.setPosition(canvasPosition.x, canvasPosition.y);
        }

        // use a tween for the animation
        else {
            // a move takes over from a move that is still running, the element's other tweens (a fade) keep going
            const tween = new Tween(element, { override: "properties" });

            tween.to(
                {
                    x: canvasPosition.x,
                    y: canvasPosition.y,
                },
                duration,
            );
            tween.start();
        }

        if (previous !== null) {
            previous.grid_data.column = -1;
            previous.grid_data.line = -1;

            this.events.dispatchEvent("collision", {
                element: element,
                collidedWith: previous,
            });
        }

        return previous;
    }

    /**
     * Remove an element from the grid.
     * Throws an exception if its an invalid column/line position.
     *
     * @param column The column position.
     * @param line The line position.
     * @return The element that was removed.
     */
    override remove(column: number, line: number) {
        const element = super.remove(column, line);

        if (element !== null) {
            element.grid_data.column = -1;
            element.grid_data.line = -1;
        }

        return element;
    }

    /**
     * @return The grid's dimensions.
     */
    getDimensions() {
        return {
            x: this.refX,
            y: this.refY,
            width: this.squareSize * this.columns,
            height: this.squareSize * this.lines,
        };
    }

    /**
     * Clear grid related elements etc.
     * Called when we don't need the grid anymore.
     */
    clear() {
        if (this._background !== null) {
            this._background.destroy();
        }
    }
}
