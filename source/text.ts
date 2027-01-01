/// <reference lib="es2022.intl" />
import { Element, ElementArgs } from "./element.js";
import * as Utilities from "@drk4/utilities";
import type { Renderer } from "./renderer/renderer.js";
import { textStrokeWidth } from "./renderer/canvas_2d_renderer.js";
import { followPageLanguage, pageLanguage } from "./renderer/page_language.js";
import { resolveTextAlign } from "./renderer/text_align.js";

let MEASURE_CANVAS: HTMLCanvasElement | null = null;

/**
 * A 2d context to measure the texts with (the same canvas each time, but its context is asked for again, as a test can
 * replace `getContext()`).
 */
function measureContext() {
    if (MEASURE_CANVAS === null) {
        MEASURE_CANVAS = document.createElement("canvas");
    }

    followPageLanguage(MEASURE_CANVAS);

    const ctx = MEASURE_CANVAS.getContext("2d");

    if (ctx === null) {
        throw new Error("Unable to create 2D canvas context.");
    }

    return ctx;
}

let words: Intl.Segmenter | undefined;
let graphemes: Intl.Segmenter | undefined;

// Nonbreaking spaces, nonbreaking hyphen, word joiner and zero-width no-break space.
const NO_BREAK = /[\u00a0\u2007\u2011\u202f\u2060\ufeff]/u;
const OPENING = /[\p{Open_Punctuation}\p{Initial_Punctuation}¡¿]$/u;
const CLOSING =
    /^[\p{Close_Punctuation}\p{Final_Punctuation}\p{Terminal_Punctuation}…%％]/u;
// The scripts that don't put spaces between words (Chinese, Japanese, Thai...), and the full-width punctuation.
const UNSPACED =
    /[\p{Script=Han}\u3000-\u33ff\uff00-\uffef\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const STARTS_UNSPACED = new RegExp("^" + UNSPACED.source, "u");
const DASH = /^\p{Dash_Punctuation}+$/u;
// Includes single-character units such as ㎏ and ㎞.
const UNIT_SUFFIX = /(?:°[CF]|[%％‰°℃℉′″\u3380-\u33df])$/u;

interface LinePart {
    /** The space before the word. */
    gap: string;
    word: string;
}

/**
 * Keep "——", "――", "°C" and "°F" together before attaching surrounding punctuation.
 * In "–-5" and "--5" the second dash is a sign.
 */
function* pairedSegments(
    segments: Intl.Segments,
    fits?: (text: string) => boolean,
) {
    const iterator = segments[Symbol.iterator]();
    let current = iterator.next();
    while (!current.done) {
        const { segment } = current.value;
        current = iterator.next();
        const next = current.value?.segment;
        const pair =
            ((segment === "—" || segment === "―") && next === segment) ||
            (segment === "°" && (next === "C" || next === "F"));
        if (pair && (!fits || fits(segment + next))) {
            yield segment + next;
            current = iterator.next();
        } else {
            yield segment;
        }
    }
}

/**
 * Keep punctuation and joined words together. When splitting an over-wide word into graphemes,
 * keep a group like "好，" together only if the group fits on a line.
 */
function* lineParts(
    segments: Intl.Segments,
    fits?: (text: string) => boolean,
): Generator<LinePart> {
    let word = "";
    let gap = "";
    let joinNext = false;
    for (const segment of pairedSegments(segments, fits)) {
        const glue = NO_BREAK.test(segment[0]);
        // a zero-width space marks a place where a line can end
        const space = !glue && /^[\s\u200b]+$/u.test(segment);
        const quote = segment === '"' || segment === "'";
        const joinPrevious = glue || quote || CLOSING.test(segment);
        if (
            word &&
            (space ||
                (!joinNext && !joinPrevious) ||
                (fits && !fits(word + segment)))
        ) {
            yield { gap, word };
            gap = "";
            word = "";
        }
        if (space) {
            gap += segment;
        } else {
            // A straight quote opens after whitespace and closes after a word.
            joinNext =
                NO_BREAK.test(segment[segment.length - 1]) ||
                OPENING.test(segment) ||
                (quote && !word);
            word += segment;
        }
    }
    if (word) yield { gap, word };
}

type Ending = "symbols" | "word" | "unspaced";

// Keep track of the last letter or digit and the symbols after it. Only scan
// the new part, even for a long run of emoji with no letters at all.
function endingAfter(ending: Ending, word: string): Ending {
    for (const char of word) {
        if (/\s/u.test(char)) ending = "symbols";
        else if (/[\p{Letter}\p{Decimal_Number}]/u.test(char))
            ending = UNSPACED.test(char) ? "unspaced" : "word";
        else if (ending === "word" && UNSPACED.test(char)) ending = "unspaced";
    }
    return ending;
}

/** If it ends with a number or its unit: "20", "20％", "㎏". */
function endsNumber(word: string) {
    return /\p{Decimal_Number}$/u.test(word) || UNIT_SUFFIX.test(word);
}

/** If a line can't end between these parts and the next one: "$|50", "0:|45", "C|#", "item|(s)", "km/|h". */
function belongTogether(ending: Ending, parts: LinePart[], after: string) {
    // symbols with no word before them belong to what comes after them
    if (ending === "symbols") return true;

    const before = parts[parts.length - 1].word;

    // a line can end on either side of these words, but an emoji, a slash or a connecting mark stays with the one before
    if (ending === "unspaced" || STARTS_UNSPACED.test(after)) {
        const previous = parts[parts.length - 2]?.word ?? "";
        if (isNumberSign(previous, before, after)) return true;
        // Keep a full-width range together ("２０％-３０％"), but allow a break before a signed value ("攻击-5"),
        // and after a dash that isn't right after a number ("10時〜|12時", "得分——|100").
        if (DASH.test(after) && endsNumber(before)) return true;
        if (
            DASH.test(before) &&
            /^\p{Decimal_Number}/u.test(after) &&
            endsNumber(previous)
        )
            return true;
        return /^[\p{Other_Symbol}/—―〜～~·・‥]/u.test(after);
    }

    // a line can end after a dash ("well-|known"), but not inside a number ("3-5")
    return !(
        /\p{Dash_Punctuation}$/u.test(before) &&
        /^[\p{Letter}\p{Open_Punctuation}\p{Initial_Punctuation}]/u.test(after)
    );
}

// A hyphen or plus after a value is a separator in "20%-30%", "9am-5pm", "Level-10" and "C++20".
function endsValue(word: string) {
    return (
        UNIT_SUFFIX.test(word) ||
        /(?:\p{Letter}\p{Mark}*|[\p{Number}\p{Currency_Symbol}\p{Close_Punctuation}\p{Final_Punctuation}+"'])$/u.test(
            word,
        )
    );
}

/** The sign belongs to the following number, even after a range dash ("–-５") or an opening bracket ("(-50"). */
function isNumberSign(before: string, sign: string, after: string) {
    return (
        /[-+−]$/u.test(sign) &&
        /^\p{Currency_Symbol}?\p{Decimal_Number}/u.test(after) &&
        !endsValue(sign.slice(0, -1) || before)
    );
}

/** Keep "$|50", "50|€" and "20|℃" together before trying to include a sign or a range dash. */
function amountPair(word: string, next: string) {
    return (
        (/\p{Currency_Symbol}$/u.test(word) &&
            /^\p{Decimal_Number}/u.test(next)) ||
        (/\p{Decimal_Number}$/u.test(word) &&
            (/^\p{Currency_Symbol}/u.test(next) || UNIT_SUFFIX.test(next)))
    );
}

/** If "-$50" is too wide, keep "$50" together on the next line. */
function joinAmounts(parts: LinePart[], fits: (text: string) => boolean) {
    const result: LinePart[] = [];
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        let word = part.word;
        const next = parts[i + 1]?.word;
        if (next && amountPair(word, next) && fits(word + next)) {
            word += next;
            i++;
        }

        const last = result[result.length - 1];
        const signed =
            last &&
            isNumberSign(
                result[result.length - 2]?.word ?? "",
                last.word,
                word,
            );
        const range = last && DASH.test(word) && endsValue(last.word);
        if ((signed || range) && fits(last.word + word)) {
            last.word += word;
        } else {
            result.push({ gap: part.gap, word });
        }
    }
    return result;
}

/** Try each side of a range as a whole, including the dash with the first value. */
function splitRange(parts: LinePart[], fits: (text: string) => boolean) {
    const chunks: LinePart[][] = [];
    let start = 0;
    for (let i = 1; i < parts.length - 1; i++) {
        if (DASH.test(parts[i].word) && endsValue(parts[i - 1].word)) {
            chunks.push(parts.slice(start, i + 1));
            start = i + 1;
        }
    }
    if (start === 0) return joinAmounts(parts, fits);
    chunks.push(parts.slice(start));
    return chunks.flatMap((chunk) => {
        const text = chunk.map((part) => part.word).join("");
        return fits(text)
            ? { gap: chunk[0].gap, word: text }
            : joinAmounts(chunk, fits);
    });
}

/** Join the parts that belong together when they fit on a line. */
function joinParts(
    parts: Iterable<LinePart>,
    fits: (text: string) => boolean,
): LinePart[] {
    const groups: { text: string; parts: LinePart[] }[] = [];
    let ending: Ending = "symbols";
    for (const part of parts) {
        const group = groups[groups.length - 1];
        if (
            group &&
            !part.gap &&
            belongTogether(ending, group.parts, part.word)
        ) {
            group.text += part.word;
            group.parts.push(part);
        } else {
            groups.push({ text: part.word, parts: [part] });
            ending = "symbols";
        }
        ending = endingAfter(ending, part.word);
    }
    return groups.flatMap(({ text, parts }) => {
        if (parts.length === 1) return parts;
        if (fits(text)) return { gap: parts[0].gap, word: text };
        return splitRange(parts, fits);
    });
}

/** Wrap one explicit line. Measure whole candidates so that kerning is taken into account. */
function wrapLine(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
) {
    const fits = (line: string) => ctx.measureText(line).width <= maxWidth;
    if (fits(text)) return [text];

    words ??= new Intl.Segmenter(undefined, { granularity: "word" });
    const lines: string[] = [];
    let line = "";
    const parts = joinParts(lineParts(words.segment(text)), fits);
    for (const { gap, word } of parts) {
        const candidate = line + gap + word;
        if (fits(candidate)) {
            line = candidate;
            continue;
        }
        if (line) lines.push(line);
        line = word;
        if (fits(line)) continue;

        // Keep even an over-wide grapheme (e.g. a joined emoji) in one piece.
        graphemes ??= new Intl.Segmenter(undefined, {
            granularity: "grapheme",
        });
        line = "";
        for (const { word: part } of lineParts(graphemes.segment(word), fits)) {
            if (line && !fits(line + part)) {
                lines.push(line);
                line = "";
            }
            line += part;
        }
    }
    lines.push(line);
    return lines;
}

// where the top of the font is, from each baseline, as a part of the font's size (for the browsers whose
// `measureText()` doesn't give the font's height)
const FONT_TOP: Record<CanvasTextBaseline, number> = {
    top: 0,
    hanging: 0.1,
    middle: 0.5,
    alphabetic: 0.8,
    ideographic: 1,
    bottom: 1,
};

export interface TextArgs extends ElementArgs {
    text?: string;
    /** Wrap at this width in local pixels. Omit it to break only at newlines. */
    maxWidth?: number;
    fontFamily?: string;
    fontSize?: number;
    timeout?: number;
    textAlign?: CanvasTextAlign;
    textBaseline?: CanvasTextBaseline;
    fill?: boolean;
    color?: string;
    strokeColor?: string;
    strokeWidth?: number;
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
 * It's drawn from its position, like the canvas' 2d context draws a text: to the right of it by default
 * (`textAlign: "start"`, or `"left"`), around it (`"center"`), or to its left (`"right"`, or `"end"`). `"start"` and
 * `"end"` follow the page's direction (on a right-to-left page, `"start"` is the right side). Below it by default
 * (`textBaseline: "top"`), around it (`"middle"`), or above it (`"bottom"`). Each line is below the one before it.
 *
 * Its box (for the collisions and the mouse events, and its `left`, `top`, `right` and `bottom`) is where it's drawn:
 * as wide as its longest line, and as tall as its font (whatever the letters) for each line. It scales and turns around
 * its position, as it's drawn.
 *
 * Examples -- `2048`, `clone`, `collision_detection`, `game_loop_callbacks`, `preload`
 */
export class Text extends Element {
    protected _text_align: CanvasTextAlign;
    protected _resolved_align?: CanvasTextAlign;
    fill: boolean; // fill or stroke text
    color: string;
    /** Draw an outline before the fill. With `fill: false`, defaults to the text color. */
    strokeColor?: string;
    /** Width of the outline in local pixels (1 by default). The outline doesn't change the text's layout box. */
    strokeWidth?: number;

    protected _text = "";
    private _language = "";
    private _max_width?: number;
    protected _font_family = "monospace";
    protected _font_size = 20;
    protected _font = "20px monospace"; // fontFamily + fontSize
    protected _timeout: number | undefined;
    protected _timeout_handle: Utilities.Timeout | null = null; // destroys the text once the `timeout` passes
    protected _lines: string[] = [""];
    protected _text_baseline: CanvasTextBaseline = "top";
    protected _box_top = 0; // where the box is, from the position (before it's scaled or turned)
    protected _box_bottom = 0;
    private _overhang = 0; // glyphs can reach outside the layout box on any side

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

        // the font and baseline first, as setting the text measures it with them
        this._font_size = args.fontSize;
        this._font_family = args.fontFamily;
        this._font = args.fontSize + "px " + args.fontFamily;
        this._text_baseline = args.textBaseline;
        this._text_align = args.textAlign;
        this._max_width = args.maxWidth;
        this.text = args.text;

        this.color = args.color;
        this.fill = args.fill;
        this.strokeColor = args.strokeColor;
        this.strokeWidth = args.strokeWidth;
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
     * @internal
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
        this._ensureLayout();
        renderer.save();
        this._applyTransform(renderer);
        renderer.drawText(0, 0, this._lines, {
            font: this._font,
            color: this.color,
            strokeColor: this.strokeColor,
            strokeWidth: this.strokeWidth,
            fill: this.fill,
            textAlign: this.textAlign,
            textBaseline: this._text_baseline,
            lineHeight: this._font_size,
        });
        renderer.restore();
    }

    get textAlign() {
        return this._text_align;
    }

    set textAlign(value: CanvasTextAlign) {
        this._text_align = value;
        this._shapeChanged();
    }

    // The page language can change the font even between two reads in the same frame.
    private _ensureLayout() {
        if (this._language !== pageLanguage()) this._reflow();
    }

    override get width() {
        this._ensureLayout();
        return super.width;
    }

    override set width(value: number) {
        super.width = value;
    }

    override get height() {
        this._ensureLayout();
        return super.height;
    }

    override set height(value: number) {
        super.height = value;
    }

    override get halfWidth() {
        this._ensureLayout();
        return super.halfWidth;
    }

    override get halfHeight() {
        this._ensureLayout();
        return super.halfHeight;
    }

    // The page direction can change outside the game loop.
    protected override _currentVertices() {
        this._ensureLayout();
        const align = resolveTextAlign(this.textAlign);
        if (this._resolved_align !== align) {
            this._resolved_align = align;
            this._vertices_check = -1;
        }
        return super._currentVertices();
    }

    /**
     * The box is to the right of the position, around it or to its left, from the alignment (and the page's
     * direction, which can change, so it's checked each time).
     */
    protected override _boxOffsetX() {
        switch (resolveTextAlign(this.textAlign)) {
            case "left":
                return this.halfWidth;
            case "right":
                return -this.halfWidth;
            default:
                return 0;
        }
    }

    protected override _boxOffsetY() {
        this._ensureLayout();
        return (this._box_top + this._box_bottom) / 2;
    }

    /** @internal */
    protected override _drawingMargin() {
        return this._overhang + textStrokeWidth(this) / 2;
    }

    /**
     * @param value Change the text to this.
     */
    set text(value: string) {
        this._text = value;
        this._reflow();
    }

    get maxWidth() {
        return this._max_width;
    }

    set maxWidth(value: number | undefined) {
        this._max_width = value;
        this._reflow();
    }

    // Prepare the lines before calling _measure(), so subclasses can still supply their own.
    private _reflow() {
        this._language = pageLanguage();
        const maxWidth = this._max_width;
        const paragraphs = this._text.split("\n");
        if (
            maxWidth !== undefined &&
            maxWidth > 0 &&
            typeof Intl.Segmenter === "function"
        ) {
            const ctx = measureContext();
            ctx.font = this._font;
            this._lines = paragraphs.flatMap((line) =>
                wrapLine(ctx, line, maxWidth),
            );
        } else {
            this._lines = paragraphs;
        }
        this._measure();
    }

    /**
     * Update the width and height, from the lines, the font and the baseline: as wide as the longest line, and from
     * the top of the font on the first line to its bottom on the last one.
     */
    protected _measure() {
        const ctx = measureContext();
        const size = this._font_size;
        const lines = this._lines;
        let widest = 0;
        let overhang = 0;
        let inkTop = Infinity;
        let inkBottom = -Infinity;
        let metrics: TextMetrics | null = null;

        ctx.font = this._font;
        ctx.textBaseline = this._text_baseline;
        // Measure from the left of each line. Its overhang stays the same when alignment or page direction changes.
        ctx.textAlign = "left";

        for (let i = 0; i < lines.length; i++) {
            metrics = ctx.measureText(lines[i]);
            widest = Math.max(widest, metrics.width);
            overhang = Math.max(
                overhang,
                metrics.actualBoundingBoxLeft ?? 0,
                (metrics.actualBoundingBoxRight ?? 0) - metrics.width,
            );
            if (Number.isFinite(metrics.actualBoundingBoxAscent))
                inkTop = Math.min(
                    inkTop,
                    i * size - metrics.actualBoundingBoxAscent,
                );
            if (Number.isFinite(metrics.actualBoundingBoxDescent))
                inkBottom = Math.max(
                    inkBottom,
                    i * size + metrics.actualBoundingBoxDescent,
                );
        }

        // the font's height (the same for any letters), from the baseline
        let ascent = metrics?.fontBoundingBoxAscent;
        let descent = metrics?.fontBoundingBoxDescent;

        if (typeof ascent !== "number" || typeof descent !== "number") {
            ascent = FONT_TOP[this._text_baseline] * size;
            descent = size - ascent;
        }

        this._box_top = -ascent;
        this._box_bottom = (lines.length - 1) * size + descent;
        this._overhang = Math.max(
            overhang,
            this._box_top - inkTop,
            inkBottom - this._box_bottom,
        );
        this._width = widest;
        this._height = this._box_bottom - this._box_top;
        this._half_width = this._width / 2;
        this._half_height = this._height / 2;
        this._shapeChanged();
    }

    /**
     * @return The current text.
     */
    get text() {
        return this._text;
    }

    /**
     * @param baseline Where the text is drawn from its position, vertically (it's measured again).
     */
    set textBaseline(baseline: CanvasTextBaseline) {
        this._text_baseline = baseline;
        this._measure();
    }

    /**
     * @return Where the text is drawn from its position, vertically.
     */
    get textBaseline() {
        return this._text_baseline;
    }

    /**
     * @param font Set a new font family.
     */
    set fontFamily(font: string) {
        this._font_family = font;
        this._updateFont();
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
        this._updateFont();
    }

    private _updateFont() {
        this._font = this._font_size + "px " + this._font_family;
        if (this._max_width !== undefined && this._max_width > 0) {
            this._reflow();
        } else {
            this._measure();
        }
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
            maxWidth: this._max_width,
            fontFamily: this._font_family,
            fontSize: this._font_size,
            timeout: this._timeout,
            textAlign: this.textAlign,
            textBaseline: this.textBaseline,
            fill: this.fill,
            color: this.color,
            strokeColor: this.strokeColor,
            strokeWidth: this.strokeWidth,
        });
        this._copyPropertiesTo(element);

        return element;
    }
}
