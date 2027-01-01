// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Text, TextArgs } from "./text";
import { Camera } from "./camera";
import { Container } from "./container";
import { Rectangle } from "./rectangle";
import * as Game from "./game";
import { flushMicrotasks, stubCanvasContext } from "../tests/helpers";

beforeEach(async function () {
    // the fake context measures 10 pixels per character
    stubCanvasContext();
    await Game.init({ container: document.body, width: 100, height: 100 });
    Game.stopGameLoop();
});

afterEach(function () {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.dir = "";
});

/**
 * A text of 5 characters ("hello", 50 pixels wide with the fake context, 20 tall) in the canvas at (100, 50).
 */
function hello(args: TextArgs = {}) {
    const text = new Text({ x: 100, y: 50, text: "hello", ...args });

    Game.addElement(text);
    return text;
}

/**
 * The box of an element (its shape, as the collisions and the mouse events see it) in the next update:
 * `[left, top, right, bottom]`.
 */
function box(text: Text) {
    // its shape is calculated once in each update
    Game.step(0);

    const aligned = text.toAxisAligned();

    if (aligned === null) {
        throw new Error("The text has no shape.");
    }

    return [aligned.minX, aligned.minY, aligned.maxX, aligned.maxY].map(
        (value) => Math.round(value * 1000) / 1000 + 0, // no -0
    );
}

describe("Text", function () {
    test("wraps whole words, keeps explicit breaks and reflows the original text", function () {
        const text = hello({ text: "go home\n\nend", maxWidth: 50 });
        expect(text.text).toBe("go home\n\nend");
        expect(box(text)).toEqual([100, 50, 140, 130]);

        const clone = text.clone();
        expect(clone.maxWidth).toBe(50);
        expect([clone.width, clone.height]).toEqual([40, 80]);

        text.maxWidth = 70;
        expect(box(text)).toEqual([100, 50, 170, 110]);
        text.text = "new      line";
        expect(box(text)).toEqual([100, 50, 140, 90]);
        text.maxWidth = undefined;
        expect(box(text)).toEqual([100, 50, 230, 70]);
    });

    test("measures lines set by subclasses when wrapping is off", function () {
        class Label extends Text {
            protected override _measure() {
                this._lines = this.text.split("|");
                super._measure();
            }
        }

        const text = new Label({ text: "Next|round" });
        expect([text.width, text.height]).toEqual([50, 40]);

        text.text = "Press|Start|now";
        text.fontSize = 24;
        expect([text.width, text.height]).toEqual([50, 72]);
    });

    test("a change of page language updates dimensions and cached hit boxes before the next frame", () => {
        const page = document.documentElement;
        const { lang } = page;
        const measureText = vi.fn((line: string) => ({
            width: line.length * (page.lang === "ja" ? 15 : 10),
        }));
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
            measureText,
        } as any);
        try {
            page.lang = "en";
            const label = hello({ text: "go now", maxWidth: 60 });
            const plain = hello();
            expect(label.intersect(110, 80)).toEqual([]);
            expect(label.width).toBe(60);
            page.lang = "ja";
            expect(label.intersect(110, 80)).toContain(label);
            expect([label.width, label.height]).toEqual([45, 40]);
            expect(plain.width).toBe(75);
            measureText.mockClear();
            expect(label.right).toBe(145);
            expect(label.bottom).toBe(90);
            expect(measureText).not.toHaveBeenCalled();
            page.lang = "en";
            expect(label.halfHeight).toBe(10);
            expect(plain.halfWidth).toBe(25);
        } finally {
            page.lang = lang;
        }
    });

    test("uses explicit breaks without Intl.Segmenter", function () {
        vi.stubGlobal(
            "Intl",
            Object.create(Intl, { Segmenter: { value: undefined } }),
        );
        try {
            const text = new Text({ text: "go home\nnow", maxWidth: 40 });
            expect([text.width, text.height]).toEqual([70, 40]);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    test.each([
        ["你好世界", 30, ["你好", "世界"]],
        ["Play now!", 80, ["Play", "now!"]],
        ["Try (now)", 50, ["Try", "(now)"]],
        ['Say "yes"', 50, ["Say", '"yes"']],
        ["Say “go!”", 50, ["Say", "“go!”"]],
        ["你好，世界！", 50, ["你好，", "世界！"]],
        ["你好，世界！", 20, ["你", "好，", "世", "界！"]],
        ["Buy 10\u00a0kg", 60, ["Buy", "10\u00a0kg"]],
        ["Pay 10\u202f€", 70, ["Pay", "10\u202f€"]],
        ["Get 1\u00a0234\u00a0kg", 90, ["Get", "1\u00a0234\u00a0kg"]],
        ["日本語日本語", 40, ["日本語", "日本語"]],
        ["Pay $50 now", 50, ["Pay", "$50", "now"]],
        ["Pay $50-$60", 50, ["Pay", "$50-", "$60"]],
        ["Pay $50-60", 50, ["Pay", "$50-", "60"]],
        ["Pay $50-$60", 70, ["Pay", "$50-$60"]],
        ["Pay 50€–60€", 60, ["Pay", "50€–", "60€"]],
        ["Pay £5.99/day", 60, ["Pay", "£5.99/", "day"]],
        ["Gain +10/+20", 60, ["Gain", "+10/", "+20"]],
        ["Lose -10/-20", 60, ["Lose", "-10/", "-20"]],
        ["Save 20%-30%", 50, ["Save", "20%-", "30%"]],
        ["Turn 20°-30°", 50, ["Turn", "20°-", "30°"]],
        ["Open 9am-5pm", 50, ["Open", "9am-", "5pm"]],
        ["Pay $50k-60k", 50, ["Pay", "$50k-", "60k"]],
        ["Reach Level-10", 60, ["Reach", "Level-", "10"]],
        ["श्रेणी-10", 70, ["श्रेणी-", "10"]],
        ["Jump 10′-12′", 50, ["Jump", "10′-", "12′"]],
        ["Lose -$50/-$60", 60, ["Lose", "-$50/", "-$60"]],
        ["Gain +10€/+20€", 80, ["Gain", "+10€/", "+20€"]],
        ["From (-50/-60)", 80, ["From", "(-50/", "-60)"]],
        ["Pay -$19.99", 60, ["Pay -", "$19.99"]],
        ["Pay -$19.99", 70, ["Pay", "-$19.99"]],
        ["Save +£19.99", 60, ["Save +", "£19.99"]],
        ["−50€", 30, ["−", "50€"]],
        ["$10$20", 40, ["$10", "$20"]],
        ["HP 20%-30%", 60, ["HP", "20%-", "30%"]],
        ["HP:20%-30%", 60, ["HP:", "20%-", "30%"]],
        ["At 9am-5pm", 60, ["At", "9am-", "5pm"]],
        ["At 9am-5pm", 70, ["At", "9am-5pm"]],
        ["At $50-$60", 60, ["At", "$50-", "$60"]],
        ["At 50€–60€", 60, ["At", "50€–", "60€"]],
        ["20％-30％", 50, ["20％-", "30％"]],
        ["HP ２０％-３０％", 60, ["HP", "２０％-", "３０％"]],
        ["20℃-30℃", 50, ["20℃-", "30℃"]],
        ["At:20℃-30℃", 50, ["At:", "20℃-", "30℃"]],
        ["At 20℉-30℉", 60, ["At", "20℉-", "30℉"]],
        ["20㎏-30㎏", 50, ["20㎏-", "30㎏"]],
        ["At 20°C-30°C", 70, ["At", "20°C-", "30°C"]],
        ["-10℃–-５℃", 60, ["-10℃–", "-５℃"]],
        ["-10℃–−５℃", 60, ["-10℃–", "−５℃"]],
        ["-10℃–+５℃", 60, ["-10℃–", "+５℃"]],
        ["-10°C–-5°C", 90, ["-10°C–", "-5°C"]],
        ["-10°C–-５°C", 90, ["-10°C–", "-５°C"]],
        ["−２０°F–−１０°F", 70, ["−２０°F–", "−１０°F"]],
        ["-10°C--5°C", 90, ["-10°C-", "-5°C"]],
        ["-05:00–-04:00", 110, ["-05:00–", "-04:00"]],
        ["10時〜12時", 50, ["10時〜", "12時"]],
        ["100円〜200円", 60, ["100円〜", "200円"]],
        ["10时—12时", 50, ["10时—", "12时"]],
        ["10〜20人", 50, ["10〜20", "人"]],
        ["得分——100", 50, ["得分——", "100"]],
        ["得分——100", 30, ["得分", "——", "100"]],
        ["Boss——100", 60, ["Boss——", "100"]],
        ["Boss——100", 50, ["Boss", "——100"]],
        ["A Boss——100", 70, ["A", "Boss——", "100"]],
        ["Go Boss――100", 80, ["Go", "Boss――", "100"]],
        ["「——」", 20, ["「", "——", "」"]],
        ["——", 10, ["—", "—"]],
        ["Cost 50€", 70, ["Cost", "50€"]],
        ["Gain +10 HP", 60, ["Gain", "+10 HP"]],
        ["Lose -5 HP", 60, ["Lose", "-5 HP"]],
        ["Time 0:45", 70, ["Time", "0:45"]],
        ["Up to 3-5", 80, ["Up to", "3-5"]],
        ["120 km/h", 70, ["120", "km/h"]],
        ["It is 20°C", 90, ["It is", "20°C"]],
        ["Use C#", 50, ["Use", "C#"]],
        ["3 item(s)", 70, ["3", "item(s)"]],
        ["a well-known", 60, ["a", "well-", "known"]],
        ["he said—“no”", 90, ["he said—", "“no”"]],
        ["wait--what", 60, ["wait--", "what"]],
        ["HP:50/100", 80, ["HP:50/", "100"]],
        ["Win 10/\u200b10", 80, ["Win 10/", "10"]],
        ["내 HP를 봐", 40, ["내", "HP를", "봐"]],
        ["价格$50", 40, ["价格", "$50"]],
        ["攻击-5", 30, ["攻击", "-5"]],
        ["减攻击\u00a0-5", 50, ["减", "攻击\u00a0-5"]],
        ["请等等——快跑", 40, ["请", "等等——", "快跑"]],
        ["完成50％", 40, ["完成", "50％"]],
        ["玩1～3人", 20, ["玩", "1～", "3人"]],
        ["胜利🎉再来", 40, ["胜利🎉", "再来"]],
        ["新得分:50", 50, ["新得分:", "50"]],
        ["玩RPG，30分", 60, ["玩RPG，", "30分"]],
        ["玩RPG「你好」", 70, ["玩RPG", "「你好」"]],
        ["ราคา$50", 60, ["ราคา", "$50"]],
        ["abcdefgh", 30, ["abc", "def", "gh"]],
        ["a\u0301b", 10, ["a\u0301", "b"]],
        ["👩‍🚀!", 10, ["👩‍🚀", "!"]],
        ["a\n\nb\n", 10, ["a", "", "b", ""]],
    ] as const)(
        "wraps %s at %i pixels while preserving graphemes",
        (value, maxWidth, expected) => {
            class Label extends Text {
                lines() {
                    return this._lines;
                }
            }
            const label = new Label({ text: value, maxWidth });
            expect(label.lines()).toEqual(expected);
        },
    );

    test.each([..."/—―〜～~·・‥"])(
        "wraps after the %s between two words written without spaces",
        (mark) => {
            class Label extends Text {
                lines() {
                    return this._lines;
                }
            }
            const label = new Label({
                text: `看哈利${mark}波特`,
                maxWidth: 30,
            });
            expect(label.lines()).toEqual(["看", `哈利${mark}`, "波特"]);
        },
    );

    test("wraps a long run of symbols with no word boundaries", () => {
        // The fake context fits six of these emoji per line.
        const label = new Text({ text: "🌲".repeat(36_000), maxWidth: 120 });
        expect(label.width).toBe(120);
        expect(label.height).toBe(6_000 * label.fontSize);
    });

    // The layout is 40 by 40. On the side facing the view, the shorter line extends four
    // pixels past the box. Only its outline reaches the view.
    test.each([
        { side: "left", text: "j\nwide", x: 105, y: 25 },
        { side: "right", text: "wide\nj", x: -5, y: 25 },
        { side: "top", text: "j\nwide", x: 25, y: 105 },
        { side: "bottom", text: "wide\nj", x: 25, y: -45 },
    ])(
        "culling includes the $side overhang without enlarging the hit box",
        ({ side, text, x, y }) => {
            const measureText = vi.fn((line: string) => {
                const width = line.length * 10;
                const extra = line === "j" ? 4 : 0;
                return {
                    width,
                    fontBoundingBoxAscent: 0,
                    fontBoundingBoxDescent: 20,
                    actualBoundingBoxLeft: side === "left" ? extra : 0,
                    actualBoundingBoxRight:
                        width + (side === "right" ? extra : 0),
                    actualBoundingBoxAscent: side === "top" ? extra : 0,
                    actualBoundingBoxDescent:
                        20 + (side === "bottom" ? extra : 0),
                };
            });
            vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
                { measureText } as any,
            );
            const canvas = Game.getCanvas();
            canvas.camera = new Camera({ width: 100, height: 100 });
            const label = hello({
                text,
                x,
                y,
                strokeColor: "blue",
                strokeWidth: 4,
            });
            label.cullable = true;
            if (side === "right") document.dir = "rtl";
            const draw = vi.spyOn(label, "draw");
            canvas.draw();
            expect(draw).toHaveBeenCalledOnce();
            expect(canvas.camera.isVisible(label.toAxisAligned())).toBe(false);
            expect([label.width, label.height]).toEqual([40, 40]);
            label.strokeWidth = 0;
            canvas.draw();
            expect(draw).toHaveBeenCalledOnce();
            expect(measureText).toHaveBeenCalledTimes(2);
            label.strokeWidth = 4;
            label.text = text.replace("j", "i");
            canvas.draw();
            expect(draw).toHaveBeenCalledOnce();
        },
    );

    test("its dimensions come from the longest line and the number of lines", function () {
        const text = new Text({ text: "hi", fontSize: 20 });

        expect(text.width).toBe(20);
        expect(text.height).toBe(20);

        text.text = "first line\nsecond line\nthird";

        expect(text.width).toBe(110); // "second line"
        expect(text.height).toBe(60);
        expect(text.halfWidth).toBe(55);
    });

    test("a non-positive maxWidth keeps just the explicit line breaks", function () {
        const text = hello({ text: "one two", maxWidth: 0 });
        expect([text.width, text.height]).toEqual([70, 20]);
        text.maxWidth = -1;
        expect([text.width, text.height]).toEqual([70, 20]);
    });

    test("the font follows the family and size", function () {
        const text = new Text({ fontFamily: "serif", fontSize: 12 });
        const font = () => (text as unknown as { _font: string })._font;

        expect(font()).toBe("12px serif");

        text.fontSize = 30;
        text.fontFamily = "monospace";

        expect(font()).toBe("30px monospace");
        expect(text.fontSize).toBe(30);
        expect(text.fontFamily).toBe("monospace");
    });

    test("is measured with its own font, again when the font changes", function () {
        // a context whose characters are as wide as the font size (twice as wide in the "wide" font)
        let font = "10px sans-serif";
        const context = {
            get font() {
                return font;
            },
            set font(value: string) {
                font = value;
            },
            measureText: (line: string) => ({
                width:
                    line.length *
                    parseInt(font) *
                    (font.endsWith("wide") ? 2 : 1),
            }),
        };

        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
            context as any,
        );

        const text = new Text({ text: "abc", fontSize: 20 });
        expect(text.width).toBe(60);

        text.fontSize = 10;
        expect(text.width).toBe(30);

        text.fontFamily = "serif";
        expect(font).toBe("10px serif");

        text.text = "ab\nabcd";
        expect(text.width).toBe(40);
        expect(text.height).toBe(20);

        text.text = "go go";
        text.maxWidth = 50;
        expect([text.width, text.height]).toEqual([50, 10]);
        text.fontSize = 20;
        expect([text.width, text.height]).toEqual([40, 40]);
        text.fontSize = 10;
        text.fontFamily = "wide";
        expect([text.width, text.height]).toEqual([40, 20]);
    });

    test("is destroyed once the timeout passes", async function () {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

        const text = new Text({ text: "bye", timeout: 2 });
        Game.addElement(text);

        vi.advanceTimersByTime(1999);
        expect(text.isDestroyed()).toBe(false);

        vi.advanceTimersByTime(1);
        expect(text.isDestroyed()).toBe(true);

        await flushMicrotasks();
        expect(Game.getCanvas().getAllChildren()).toHaveLength(0);
    });

    test("destroying it before the timeout cancels the timeout", async function () {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

        const text = new Text({ text: "bye", timeout: 2 });

        text.destroy();
        await flushMicrotasks();

        expect(vi.getTimerCount()).toBe(0);
    });

    test("clone() keeps the text, font, color and the other settings", function () {
        const text = new Text({
            x: 10,
            y: 20,
            text: "hello",
            fontFamily: "serif",
            fontSize: 15,
            color: "red",
            textAlign: "center",
            textBaseline: "middle",
            fill: false,
            category: 4,
        });

        const clone = text.clone();

        expect(clone.text).toBe("hello");
        expect(clone.fontFamily).toBe("serif");
        expect(clone.fontSize).toBe(15);
        expect(clone.color).toBe("red");
        expect(clone.textAlign).toBe("center");
        expect(clone.textBaseline).toBe("middle");
        expect(clone.fill).toBe(false);
        expect(clone.category).toBe(4);
        expect([clone.x, clone.y]).toEqual([10, 20]);
    });

    test("its box is where it's drawn: to the right of its position and below it by default, or from its alignment and baseline", function () {
        expect(box(hello())).toEqual([100, 50, 150, 70]);
        expect(box(hello({ textAlign: "left" }))).toEqual([100, 50, 150, 70]);
        expect(
            box(hello({ textAlign: "center", textBaseline: "middle" })),
        ).toEqual([75, 40, 125, 60]);
        expect(
            box(hello({ textAlign: "right", textBaseline: "bottom" })),
        ).toEqual([50, 30, 100, 50]);
        expect(box(hello({ textAlign: "end" }))).toEqual([50, 50, 100, 70]);

        // the lines go down from the first one
        expect(
            box(hello({ text: "ab\nabcd", textBaseline: "bottom" })),
        ).toEqual([100, 30, 140, 70]);
    });

    test("its left, top, right, bottom and bounding box are its box's, and setting them moves it there", function () {
        const text = hello({ textAlign: "right", textBaseline: "bottom" });

        expect([text.left, text.top, text.right, text.bottom]).toEqual([
            50, 30, 100, 50,
        ]);
        expect(text.getBoundingBox()).toEqual({
            x: 50,
            y: 30,
            width: 50,
            height: 20,
        });

        text.left = 0;
        text.top = 0;
        expect([text.x, text.y]).toEqual([50, 20]);

        text.right = 200;
        text.bottom = 100;
        expect([text.x, text.y]).toEqual([200, 100]);
        expect(box(text)).toEqual([150, 80, 200, 100]);
    });

    test("is as tall as its font, from where the baseline is in it (when the browser measures it)", function () {
        // a font that goes 16 pixels above the alphabetic baseline, and 5 below it
        const above: Record<string, number> = {
            top: 0,
            middle: 10.5,
            alphabetic: 16,
            bottom: 21,
        };
        let baseline = "alphabetic";
        const context = {
            font: "",
            set textBaseline(value: string) {
                baseline = value;
            },
            measureText: (line: string) => ({
                width: line.length * 10,
                fontBoundingBoxAscent: above[baseline],
                fontBoundingBoxDescent: 21 - above[baseline],
            }),
        };

        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
            context as any,
        );

        const text = hello({ textBaseline: "alphabetic" });

        expect(text.height).toBe(21);
        expect(box(text)).toEqual([100, 34, 150, 55]);

        // two lines: the second one 20 pixels (the font size) below the first
        text.text = "hello\nhi";
        expect(text.height).toBe(41);
        expect(box(text)).toEqual([100, 34, 150, 75]);

        text.textBaseline = "middle";
        expect(box(text)).toEqual([100, 39.5, 150, 80.5]);
    });

    test("without the browser measuring the font, it's as tall as the font size, from where the baseline usually is in it", function () {
        expect(box(hello({ textBaseline: "alphabetic" }))).toEqual([
            100, 34, 150, 54,
        ]);
        expect(box(hello({ textBaseline: "hanging" }))).toEqual([
            100, 48, 150, 68,
        ]);
        expect(box(hello({ textBaseline: "ideographic" }))).toEqual([
            100, 30, 150, 50,
        ]);
    });

    test("changing its alignment or baseline moves its box", function () {
        const text = hello();

        text.textAlign = "center";
        text.textBaseline = "bottom";

        expect(box(text)).toEqual([75, 30, 125, 50]);
    });

    test('"start" and "end" follow the page\'s direction: on a right-to-left page, "start" is to the left of the position', function () {
        const start = hello();
        const end = hello({ textAlign: "end" });

        document.dir = "rtl";

        expect(box(start)).toEqual([50, 50, 100, 70]);
        expect(box(end)).toEqual([100, 50, 150, 70]);

        // "left" and "right" don't change
        expect(box(hello({ textAlign: "left" }))).toEqual([100, 50, 150, 70]);
    });

    test("its box scales and turns around its position, as it's drawn (in a container too)", function () {
        const text = hello();

        text.scaleX = 2;
        text.scaleY = 2;
        expect(box(text)).toEqual([100, 50, 200, 90]);

        // a quarter turn (clockwise): the text goes down from its position, and its top is to the right of it
        text.rotation = Math.PI / 2;
        expect(box(text)).toEqual([60, 50, 100, 150]);

        const container = new Container({ x: 10, y: 10 });
        const inside = new Text({ x: 20, y: 0, text: "hi" });

        container.scaleX = 2;
        container.scaleY = 2;
        container.addChild(inside);
        Game.addElement(container);
        expect(box(inside)).toEqual([50, 10, 90, 50]);
    });

    test("is clicked where it's drawn", function () {
        const text = hello({ textAlign: "right", textBaseline: "bottom" });
        const clicked = vi.fn();

        text.addEventListener("click", clicked);

        const click = (x: number, y: number) =>
            Game.getCanvas().mouseClickEvents(
                new MouseEvent("click", { clientX: x, clientY: y }),
            );

        // the center of the old box (around the position), where nothing is drawn
        click(110, 55);
        expect(clicked).not.toHaveBeenCalled();

        click(60, 35);
        expect(clicked).toHaveBeenCalledTimes(1);
    });

    test("a container covers its texts' boxes", function () {
        const container = new Container();

        container.addChild(
            new Text({ x: 0, y: 0, text: "hello", textAlign: "right" }),
            new Rectangle({ x: 10, y: 0, width: 20, height: 20, color: "red" }),
        );

        expect([container.width, container.height]).toEqual([70, 30]);
    });
});
