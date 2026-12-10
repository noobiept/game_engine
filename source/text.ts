import { Element, ElementArgs } from "./element";
import * as Utilities from "@drk4/utilities";
import type { Renderer } from "./renderer/renderer";

let MEASURE_CANVAS: HTMLCanvasElement | null = null;

/**
 * A 2d context to measure the texts with (the same canvas each time, but its context is asked for again, as a test can
 * replace `getContext()`).
 */
function measureContext() {
    if (MEASURE_CANVAS === null) {
        MEASURE_CANVAS = document.createElement("canvas");
    }

    const ctx = MEASURE_CANVAS.getContext("2d");

    if (ctx === null) {
        throw new Error("Unable to create 2D canvas context.");
    }

    return ctx;
}

export interface TextArgs extends ElementArgs {
    text?: string;
    fontFamily?: string;
    fontSize?: number;
    timeout?: number;
    textAlign?: CanvasTextAlign;
    textBaseline?: CanvasTextBaseline;
    fill?: boolean;
    color?: string;
}

/**
 * Basic Usage:
 *
 *     const text = new Game.Text({
 *             x: 10,
 *             y: 20,
 *             text: 'Hi'
 *         });
 *     Game.addElement( text );
 *
 * Examples -- `2048`, `clone`, `collision_detection`, `game_loop_callbacks`, `preload`, `snake`
 */
export class Text extends Element {
    textAlign: CanvasTextAlign;
    textBaseline: CanvasTextBaseline;
    fill: boolean; // fill or stroke text
    color: string;

    protected _text = "";
    protected _font_family = "monospace";
    protected _font_size = 20;
    protected _font = "20px monospace"; // fontFamily + fontSize
    protected _timeout: number | undefined;
    protected _timeout_handle: Utilities.Timeout | null = null; // destroys the text once the `timeout` passes
    protected _lines: string[] = [""];

    constructor(args: TextArgs) {
        if (typeof args === "undefined") {
            args = {};
        }

        if (typeof args.text === "undefined") {
            args.text = "";
        }

        if (typeof args.fontFamily === "undefined") {
            args.fontFamily = "monospace";
        }

        if (typeof args.fontSize === "undefined") {
            args.fontSize = 20;
        }

        if (typeof args.textAlign === "undefined") {
            args.textAlign = "start";
        }

        if (typeof args.textBaseline === "undefined") {
            args.textBaseline = "top";
        }

        if (typeof args.fill === "undefined") {
            args.fill = true;
        }

        if (typeof args.color === "undefined") {
            args.color = "black";
        }

        super(args);

        // the font first, as setting the text measures it with the font
        this._font_size = args.fontSize;
        this._font_family = args.fontFamily;
        this._font = args.fontSize + "px " + args.fontFamily;
        this.text = args.text;

        this.color = args.color;
        this.textAlign = args.textAlign;
        this.textBaseline = args.textBaseline;
        this.fill = args.fill;
        this._timeout = args.timeout;

        if (Utilities.isNumber(args.timeout) && args.timeout > 0) {
            const timeout = new Utilities.Timeout();

            timeout.start(() => {
                this._timeout_handle = null;
                this.destroy();
            }, args.timeout * 1000);

            this._timeout_handle = timeout;
        }
    }

    /**
     * Also cancels the `timeout` (if the text is destroyed before it).
     */
    override _destroyNow() {
        if (this._timeout_handle) {
            this._timeout_handle.clear();
            this._timeout_handle = null;
        }

        super._destroyNow();
    }

    /**
     * Draw this element.
     *
     * @param renderer What draws on the canvas.
     */
    drawElement(renderer: Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        renderer.drawText(0, 0, this._lines, {
            font: this._font,
            color: this.color,
            fill: this.fill,
            textAlign: this.textAlign,
            textBaseline: this.textBaseline,
            lineHeight: this._font_size,
        });
        renderer.restore();
    }

    /**
     * @param value Change the text to this.
     */
    set text(value: string) {
        this._text = value;
        this._lines = this._text.split("\n");
        this._measure();
    }

    /**
     * Update the width and height, from the lines and the font.
     */
    protected _measure() {
        const ctx = measureContext();

        ctx.font = this._font;

        let line = this._lines[0];
        let highestWidth = ctx.measureText(line).width;
        let width;
        const length = this._lines.length;

        for (let a = 1; a < length; a++) {
            line = this._lines[a];

            width = ctx.measureText(line).width;

            if (width > highestWidth) {
                highestWidth = width;
            }
        }

        this._width = highestWidth;
        this._height = this.fontSize * length; // 'fontSize' not quite the same thing as height, but there's no way to determine the height right now so..
        this._half_width = this._width / 2;
        this._half_height = this._height / 2;
    }

    /**
     * @return The current text.
     */
    get text() {
        return this._text;
    }

    /**
     * @param font Set a new font family.
     */
    set fontFamily(font: string) {
        this._font_family = font;
        this._font = this._font_size + "px " + font;
        this._measure();
    }

    /**
     * @return Current font family.
     */
    get fontFamily() {
        return this._font_family;
    }

    /**
     * @param size New font size.
     */
    set fontSize(size: number) {
        this._font_size = size;
        this._font = size + "px " + this._font_family;
        this._measure();
    }

    /**
     * @return Current font size.
     */
    get fontSize() {
        return this._font_size;
    }

    /**
     * @return New cloned text object.
     */
    clone() {
        const element = new Text({
            x: this.x,
            y: this.y,
            text: this._text,
            fontFamily: this._font_family,
            fontSize: this._font_size,
            timeout: this._timeout,
            textAlign: this.textAlign,
            textBaseline: this.textBaseline,
            fill: this.fill,
            color: this.color,
        });
        this._copyPropertiesTo(element);

        return element;
    }
}
