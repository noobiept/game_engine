import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import "./css/game_engine.css";
import * as Game from "./index";
import { Button, Text } from "./html";
import { Keyboard } from "./keyboard";
import { Message, type MessageArgs } from "./message";
import { resetGame } from "./testing";
import { TAB } from "../tests/browsers";

let container: HTMLElement;
let opener: HTMLButtonElement;
let messages: Message[];
let styles: HTMLStyleElement[];

beforeEach(() => {
    messages = [];
    styles = [];
    opener = document.createElement("button");
    opener.textContent = "Inventory";
    container = document.createElement("div");
    container.style.cssText = "position:relative;width:300px;height:200px";
    document.body.append(opener, container);
    opener.focus();
});

afterEach(() => {
    for (const message of messages) message.clear();
    for (const style of styles) style.remove();
    opener.remove();
    container.remove();
    resetGame();
});

function open(args: Partial<MessageArgs>) {
    const message = new Message({ container, body: "Game over", ...args });
    messages.push(message);
    return message;
}

/** The game's own stylesheet. */
function css(rules: string) {
    const style = document.createElement("style");
    style.textContent = rules;
    document.head.append(style);
    styles.push(style);
}

function dialog() {
    const dialogs = container.querySelectorAll("dialog");
    return dialogs[dialogs.length - 1];
}

const requestFrame = window.requestAnimationFrame.bind(window);

function nextFrame() {
    return new Promise(requestFrame);
}

/** Long enough for the browser to tell what it did on its own (a `close` event, a resize), however busy it is. */
async function settle() {
    for (let frame = 0; frame < 4; frame++) {
        await nextFrame();
    }
}

describe("a plain message", () => {
    test("with a button and a background leaves the focus, the game's keys and the page alone", async () => {
        const controls = new Keyboard({ right: "KeyD" });
        const pressed = vi.fn();
        opener.addEventListener("click", pressed);
        const close = new Button({ value: "Continue" });
        const message = open({
            background: true,
            buttons: close,
            label: "Pause",
            closeOnEscape: true,
        });
        expect(dialog()).toBeUndefined();
        expect(message.container.parentElement).toBe(container);
        expect(document.activeElement).toBe(opener);
        await userEvent.keyboard("d{Escape}");
        expect(controls.wasPressed("right")).toBe(true);
        expect(message.isCleared()).toBe(false);
        await userEvent.click(opener);
        expect(pressed).toHaveBeenCalledOnce();
        message.clear();
        expect(container.children).toHaveLength(0);
    });

    test.each([
        ["without controls", undefined, "status"],
        ["with a button", new Button({ value: "Continue" }), null],
    ])(
        "%s is announced and leaves the focus on the game",
        async (_, buttons, role) => {
            const body = "Stage " + (buttons ? "seven" : "eight");
            const notice = open({ body, buttons });
            expect(notice.container.getAttribute("role")).toBe(role);
            await expect
                .poll(() =>
                    Array.from(
                        document.querySelectorAll('[aria-live="polite"]'),
                    ).some((region) => region.textContent?.includes(body)),
                )
                .toBe(true);
            expect(document.activeElement).toBe(opener);
        },
    );
});

describe("a modal message", () => {
    test("names the dialog, releases game input and restores focus on Escape", async () => {
        const controls = new Keyboard({ right: "KeyD", pause: "Escape" });
        const button = new Button({ value: "First" });
        const close = new Button({ value: "Second" });
        await userEvent.keyboard("{d>}");
        expect(controls.isHeld("right")).toBe(true);
        const message = open({
            body: "Buy a shield?",
            modal: true,
            closeOnEscape: true,
            buttons: [button, close],
        });
        expect(dialog().matches(":modal")).toBe(true);
        expect(
            document.getElementById(
                dialog().getAttribute("aria-labelledby") ?? "",
            )?.textContent,
        ).toBe("Buy a shield?");
        expect(document.activeElement).toBe(button.element);
        expect(controls.isHeld("right")).toBe(false);
        opener.focus();
        expect(document.activeElement).toBe(button.element);
        await userEvent.keyboard("{/d}d" + TAB);
        expect(document.activeElement).toBe(close.element);
        expect(controls.wasPressed("right")).toBe(false);
        const keys = vi.fn();
        window.addEventListener("keydown", keys);
        await userEvent.keyboard("{Escape}");
        window.removeEventListener("keydown", keys);
        expect(keys).not.toHaveBeenCalled();
        expect(controls.wasPressed("pause")).toBe(false);
        expect(message.isCleared()).toBe(true);
        expect(container.children).toHaveLength(0);
        expect(document.activeElement).toBe(opener);
        await userEvent.keyboard("d");
        expect(controls.wasPressed("right")).toBe(true);
    });

    test.each(["open", "closed"] as const)(
        "keeps keystrokes in a shadow root (%s) from reaching the game",
        async (mode) => {
            const root = container.attachShadow({ mode });
            const game = document.createElement("div");
            root.append(game);
            const controls = new Keyboard({ right: "KeyD", jump: "Enter" });
            const pressed = vi.fn();
            const button = new Button({ value: "Restart", callback: pressed });
            const message = open({
                container: game,
                modal: true,
                buttons: button,
            });

            expect(root.activeElement).toBe(button.element);
            await userEvent.keyboard("d{Enter}");
            expect(controls.wasPressed("right")).toBe(false);
            expect(controls.wasPressed("jump")).toBe(false);
            expect(pressed).toHaveBeenCalledOnce();

            message.clear();
            await userEvent.keyboard("d");
            expect(controls.wasPressed("right")).toBe(true);
        },
    );

    test("can be named with a label, and doesn't need a control", async () => {
        const message = open({
            modal: true,
            label: "Loading",
            closeOnEscape: true,
        });
        expect(dialog().getAttribute("aria-label")).toBe("Loading");
        expect(dialog().matches(":modal")).toBe(true);
        await userEvent.keyboard("{Escape}");
        expect(message.isCleared()).toBe(true);
    });

    describe("ignores the rest of the key press that was there before it", () => {
        test.each(["Enter", " "])("held key: %j", async (key) => {
            const pressed = vi.fn();
            const repeats: boolean[] = [];
            window.addEventListener("keydown", function hold(event) {
                repeats.push(event.repeat);
                if (event.repeat) {
                    window.removeEventListener("keydown", hold);
                    open({
                        modal: true,
                        buttons: new Button({
                            value: "Restart",
                            callback: pressed,
                        }),
                    });
                }
            });
            await userEvent.keyboard(`{${key}>5/}`);
            expect(repeats).toEqual([false, true]);
            expect(pressed).not.toHaveBeenCalled();
            await userEvent.keyboard(`{${key}}`);
            expect(pressed).toHaveBeenCalledOnce();
        });

        test.each(["Enter", " ", "Escape", "t"])(
            "the key that opened it: %j",
            async (key) => {
                const field = new Text({});
                const pressed = vi.fn();
                const button = new Button({
                    value: "Restart",
                    callback: pressed,
                });
                let message: Message | undefined;
                window.addEventListener(
                    "keydown",
                    () => {
                        message = open({
                            modal: true,
                            closeOnEscape: true,
                            body: field,
                            // the letter goes to the field, and the others to the button
                            buttons: key === "t" ? undefined : button,
                        });
                    },
                    { once: true },
                );
                await userEvent.keyboard(`{${key}}`);
                await settle();
                expect(message?.isCleared()).toBe(false);
                expect(pressed).not.toHaveBeenCalled();
                expect(field.getValue()).toBe("");
            },
        );

        test("but not a key that is held down in one of its fields", async () => {
            const field = new Text({});
            open({ modal: true, body: field });
            await userEvent.keyboard("{a>3}{/a}");
            expect(field.getValue()).toBe("aaa");
        });
    });

    describe("stays until the player answers it", () => {
        test("after a mouse press opened it and with Escape pressed again and again", async () => {
            const retry = new Button({ value: "Restart" });
            const pressed = vi.fn();
            retry.container.addEventListener("click", pressed);
            let message: Message | undefined;
            container.addEventListener(
                "mousedown",
                () => (message = open({ modal: true, buttons: retry })),
                { once: true },
            );
            await userEvent.click(container);
            await settle();
            expect(document.activeElement).toBe(retry.element);
            retry.element.blur();
            await userEvent.keyboard("{Escape}{Escape}{Escape}{Escape}");
            await settle();
            expect(message?.isCleared()).toBe(false);
            expect(dialog().matches(":modal")).toBe(true);
            await userEvent.click(retry.element);
            expect(pressed).toHaveBeenCalledOnce();
        });

        test("also when the browser closes it without asking", async () => {
            const retry = new Button({ value: "Restart" });
            const message = open({ modal: true, buttons: retry });
            const cancel = new Event("cancel", { cancelable: true });
            dialog().dispatchEvent(cancel);
            expect(cancel.defaultPrevented).toBe(true);
            dialog().close(); // like the back button of an Android phone
            await settle();
            expect(message.isCleared()).toBe(false);
            expect(dialog().matches(":modal")).toBe(true);
            expect(document.activeElement).toBe(retry.element);

            message.clear();
            expect(container.children).toHaveLength(0);
        });

        test("or when a file picker in it is cancelled", async () => {
            const file = document.createElement("input");
            file.type = "file";
            const message = open({
                modal: true,
                closeOnEscape: true,
                body: file,
            });
            file.dispatchEvent(new Event("cancel", { bubbles: true }));
            await settle();
            expect(message.isCleared()).toBe(false);
        });
    });

    test("is cleared when the browser closes it, if Escape can close it", async () => {
        const message = open({ modal: true, closeOnEscape: true });
        dialog().close();
        await settle();
        expect(message.isCleared()).toBe(true);
        expect(container.children).toHaveLength(0);
    });

    test.each(["form", "button"])(
        "a dialog submission on the %s answers the message even with Escape disabled",
        async (methodOn) => {
            const form = document.createElement("form");
            const submit = document.createElement("button");
            submit.textContent = "Restart";
            if (methodOn === "form") {
                form.method = "dialog";
                submit.value = "restart";
            } else {
                submit.formMethod = "dialog";
            }
            form.append(submit);
            const message = open({ modal: true, body: form, background: true });
            const native = dialog();
            await userEvent.click(submit);
            await settle();
            expect(message.isCleared()).toBe(true);
            expect(native.returnValue).toBe(submit.value);
            expect(container.children).toHaveLength(0);
            expect(document.activeElement).toBe(opener);
        },
    );

    test("a blocked or cancelled form submission doesn't allow a later dismissal", async () => {
        const form = document.createElement("form");
        form.method = "dialog";
        const input = document.createElement("input");
        input.required = true;
        form.append(input);
        const message = open({ modal: true, body: form });
        form.requestSubmit();
        await settle();
        expect(dialog().matches(":modal")).toBe(true);

        input.value = "Player";
        form.addEventListener("submit", (event) => event.preventDefault(), {
            once: true,
        });
        form.requestSubmit();
        await settle();
        expect(dialog().matches(":modal")).toBe(true);
        dialog().close();
        await settle();
        expect(message.isCleared()).toBe(false);
        expect(dialog().matches(":modal")).toBe(true);

        form.requestSubmit();
        await settle();
        expect(message.isCleared()).toBe(true);
    });

    test("isn't opened again by a frame that comes before the browser says that it closed it", async () => {
        const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
        try {
            requestFrame(() => dialog().close());
            const message = open({ modal: true, closeOnEscape: true });
            await settle();
            expect(message.isCleared()).toBe(true);
            expect(showModal).toHaveBeenCalledTimes(1);
        } finally {
            showModal.mockRestore();
        }
    });

    test("runs a subclass' clear() once", async () => {
        const cleared = vi.fn();
        class Menu extends Message {
            override clear() {
                cleared();
                super.clear();
            }
        }
        for (const closeOnEscape of [false, true]) {
            const args = { container, body: "Menu", modal: true };
            const menu = new Menu({ ...args, closeOnEscape });
            if (closeOnEscape) await userEvent.keyboard("{Escape}");
            else menu.clear();
            await settle();
            expect(cleared).toHaveBeenCalledOnce();
            cleared.mockClear();
        }
    });

    test("keeps its mouse events from the game under it", async () => {
        await Game.init({ container, width: 300, height: 200 });
        const canvas = Game.getCanvas();
        const field = new Game.Rectangle({
            ...{ x: 150, y: 100, width: 300, height: 200 },
            color: "green",
        });
        canvas.addChild(field);
        const events = vi.fn();
        for (const type of ["mousedown", "mouseup", "click", "mouseover"]) {
            field.addEventListener(type as "click", () => events(type));
        }
        const restart = document.createElement("button");
        restart.textContent = "Restart";
        restart.addEventListener("click", () => message.clear());
        const message = open({
            container: Game.getCanvasContainer(),
            modal: true,
            body: restart,
        });
        Game.activateMouseMoveEvents(10);
        await userEvent.click(dialog(), { position: { x: 5, y: 5 } });
        await userEvent.click(message.container, {
            position: { x: 5, y: 5 },
        });
        await userEvent.click(restart);
        expect(message.isCleared()).toBe(true);
        expect(events).not.toHaveBeenCalled();

        await userEvent.click(canvas.getHtmlCanvasElement(), {
            position: { x: 5, y: 5 },
        });
        await expect.poll(() => events).toHaveBeenCalledTimes(4);
        const { left, top } = container.getBoundingClientRect();
        expect(Game.getMousePosition()).toEqual({
            x: Math.round(left) + 5,
            y: Math.round(top) + 5,
        });

        // the press goes to the game, and the message that it opens gets the rest of the click
        events.mockClear();
        const hud = document.createElement("div");
        Game.getCanvasContainer().append(hud);
        field.addEventListener("mousedown", () =>
            open({ container: hud, modal: true }),
        );
        await userEvent.click(canvas.getHtmlCanvasElement());
        expect(events.mock.calls).toEqual([["mousedown"]]);
    });
});

describe("the place of a modal message", () => {
    function boxes(message: Message) {
        const background = container.querySelector(".Game-Message-background");
        return [message.container, background].map((element) => {
            const box = element?.getBoundingClientRect();
            return [box?.x, box?.y, box?.width, box?.height].map((value) =>
                Math.round(value ?? NaN),
            );
        });
    }

    /** Where a message without `modal` is. */
    function plainBoxes(args: Partial<MessageArgs>) {
        const plain = open(args);
        const expected = boxes(plain);
        plain.clear();
        return expected;
    }

    const long = "The monsters got through on the seventh wave. ".repeat(4);

    test.each([
        ["a short text", "Game over", ""],
        ["a long text", long, ""],
        ["its own place", "Game over", "left:12px; top:8px; transform:none"],
        ["its own size", long, "width:180px; max-width:none; padding:3px 20px"],
        ["the bottom of the game", "Saved", "top:auto; bottom:0"],
        ["a container that isn't positioned", "Game over", "", "static"],
    ])(
        "is the one of a plain message: %s",
        async (_, body, place, position = "relative") => {
            css(`#Shop { ${place} }`);
            // the browser reports a ResizeObserver that never settles as an error
            const errors = vi.fn((event: Event) => event.preventDefault());
            window.addEventListener("error", errors);
            container.style.margin = "150px 0 0 40px"; // the long text is higher than the game
            container.style.position = position;
            try {
                const args = () => ({
                    body,
                    cssId: "Shop",
                    background: true,
                    buttons: new Button({ value: "Ok" }),
                });
                const expected = plainBoxes(args());
                const modal = open({ ...args(), modal: true });
                expect(boxes(modal)).toEqual(expected);
                await settle();
                expect(boxes(modal)).toEqual(expected);
                expect(errors).not.toHaveBeenCalled();
            } finally {
                window.removeEventListener("error", errors);
            }
        },
    );

    test.each([0.5, 1.5])(
        "is the one of a plain message, or in the window, in a game with a zoom of %d",
        async (zoom) => {
            container.style.zoom = String(zoom);
            container.style.marginLeft = "10px";
            const expected = plainBoxes({ background: true });
            const message = open({ modal: true, background: true });
            expect(boxes(message)).toEqual(expected);
            await settle();
            expect(boxes(message)).toEqual(expected);

            container.style.marginTop = "-150px";
            await settle();
            expect(boxes(message)[0][1]).toBe(0);
            open({ background: true });
            const over = dialog().querySelector(".Game-Message-background");
            const { x, y } = container.getBoundingClientRect();
            expect(over?.getBoundingClientRect().x).toBeCloseTo(x, 0);
            expect(over?.getBoundingClientRect().y).toBeCloseTo(y, 0);
        },
    );

    test.each([0.5, 1.5])(
        "is the one of a plain message in a game with a zoom of %d, in a browser without `currentCSSZoom`",
        (zoom) => {
            // like WebKit on Linux, which measures with the zoom too
            const dialogs = HTMLDialogElement.prototype;
            Object.defineProperty(dialogs, "currentCSSZoom", {
                configurable: true,
                value: undefined,
            });
            try {
                container.style.zoom = String(zoom);
                const expected = plainBoxes({ background: true });
                const message = open({ modal: true, background: true });
                expect(boxes(message)).toEqual(expected);
            } finally {
                Reflect.deleteProperty(dialogs, "currentCSSZoom");
            }
        },
    );

    test("is the one of a plain message without the engine's stylesheet too, and the dialog isn't visible", () => {
        const engine = Array.from(document.styleSheets).find((sheet) =>
            Array.from(sheet.cssRules).some((rule) =>
                rule.cssText.startsWith(".Game-Message-container {"),
            ),
        );
        if (!engine) throw new Error("No stylesheet");
        css(`
            .Game-Message-container { position:absolute; left:20%; top:30px }
            .Game-Message-background { position:absolute; inset:0 }
            dialog { padding:30px; background:red; box-shadow:0 0 9px red }
            div { margin:5px; border:3px solid }
        `);
        engine.disabled = true;
        try {
            const expected = plainBoxes({ background: true });
            const modal = open({ modal: true, background: true });
            expect(boxes(modal)).toEqual(expected);
            const { backgroundColor, borderTopStyle, boxShadow } =
                getComputedStyle(dialog());
            expect([backgroundColor, borderTopStyle, boxShadow]).toEqual([
                "rgba(0, 0, 0, 0)",
                "none",
                "none",
            ]);
        } finally {
            engine.disabled = false;
        }
    });

    test.each([
        ["a custom element", ""],
        ["a layer without a size", "position:absolute; left:100px; top:50px"],
        ["a group without a box of its own", "display:contents"],
    ])(
        "is the one of a plain message whenever its container is shown: %s",
        async (_, layout) => {
            const hud = document.createElement("game-hud");
            hud.style.cssText = layout;
            container.style.marginLeft = "40px";
            container.append(hud);
            const args = { container: hud, background: true };
            const expected = plainBoxes(args);
            container.style.display = "none";
            const message = open({ ...args, modal: true });
            for (let times = 0; times < 2; times++) {
                await settle();
                expect(dialog().open).toBe(false);
                container.style.display = "";
                await settle();
                expect(dialog().matches(":modal")).toBe(true);
                // (give or take a pixel)
                expect(boxes(message)).toEqual(
                    expected.map((box) =>
                        box.map((value) => expect.closeTo(value, -0.4)),
                    ),
                );
                container.style.display = "none";
            }
        },
    );

    /** End the animations of the game's CSS, some of which take long enough to see where they start. */
    function finishAnimations(message: Message) {
        for (const animation of message.container.getAnimations()) {
            animation.finish();
        }
    }

    test.each([
        ["from above the window", "transform:translate(-50%, -150vh)"],
        ["from the side", "left:-200%"],
    ])("comes in like a plain message, %s", async (_, from) => {
        css(`
            @keyframes arrive { from { ${from} } }
            #Shop { animation:arrive 1000s }
        `);
        const args = { cssId: "Shop", background: true };
        const plain = open(args);
        // WebKit leaves out the percentages of an animation until its first frame
        await nextFrame();
        const start = boxes(plain);
        finishAnimations(plain);
        const end = boxes(plain);
        plain.clear();

        const modal = open({ ...args, modal: true });
        await nextFrame();
        expect(boxes(modal)).toEqual(start);
        await settle();
        expect(boxes(modal)).toEqual(start);
        finishAnimations(modal);
        await settle();
        expect(boxes(modal)).toEqual(end);
    });

    test("follows the game when the page moves it or changes its size", async () => {
        const [text, background] = plainBoxes({ background: true });
        const grow = container.animate(
            [{ transform: "scale(0.5)" }, { transform: "none" }],
            1e6,
        );
        const message = open({ modal: true, background: true });
        await settle();
        grow.finish();
        await settle();
        expect(boxes(message)).toEqual([text, background]);

        opener.style.marginBottom = "70px"; // like an ad that loads above the game
        await settle();
        const moved = boxes(message);
        expect(moved[0]).toEqual([text[0], text[1] + 70, text[2], text[3]]);
        expect(moved[1][1]).toBe(background[1] + 70);

        container.style.width = "240px";
        container.style.height = "300px";
        await settle();
        const resized = boxes(message);
        expect(resized[0].slice(0, 2)).toEqual([
            moved[0][0] - 30,
            moved[0][1] + 50,
        ]);
        expect(resized[1].slice(2)).toEqual([240, 300]);
    });

    test("is still over the game in the frame that shows the page scrolled", async () => {
        const page = document.createElement("div");
        const scroller = document.createElement("div");
        page.style.height = "3000px";
        scroller.style.cssText = "height:400px;overflow:auto";
        container.style.margin = "150px 0 900px";
        document.body.append(scroller, page);
        scroller.append(container);
        try {
            const message = open({ modal: true });
            await settle();
            for (const [target, element] of [
                [window, document.documentElement],
                [scroller, scroller],
            ] as const) {
                const [text] = boxes(message);
                const shown = new Promise((resolve) => {
                    const onScroll = () =>
                        window.requestAnimationFrame(() =>
                            resolve(boxes(message)[0]),
                        );
                    target.addEventListener("scroll", onScroll, { once: true });
                });
                element.scrollTop = 35;
                expect(await shown).toEqual([
                    text[0],
                    text[1] - 35,
                    ...text.slice(2),
                ]);
            }
        } finally {
            scroller.remove();
            page.remove();
        }
    });

    test("stays in the window when the game is partly out of it, also with a longer text", async () => {
        container.style.cssText =
            "position:absolute;left:20px;top:-190px;width:300px;height:200px";
        const message = open({ modal: true, background: true });
        const [text, background] = boxes(message);
        expect(text[1]).toBe(0);
        expect(background).toEqual([20, -190, 300, 200]);

        const notice = open({ background: true });
        const over = dialog().querySelector(".Game-Message-background");
        expect(over?.getBoundingClientRect().y).toBe(-190);
        notice.clear();

        const top = window.innerHeight - 10;
        container.style.top = top + "px";
        await settle();
        const bottom = boxes(message);
        expect(bottom[0][1] + text[3]).toBe(window.innerHeight);
        expect(bottom[1][1]).toBe(top);

        message.setBody(long);
        await settle();
        const [, y, , height] = boxes(message)[0];
        expect(height).toBeGreaterThan(text[3]);
        expect(y + height).toBe(window.innerHeight);

        css(".Game-Message-container { max-height:none; height:3000px }");
        await settle();
        expect(boxes(message)[0][1]).toBe(0); // it can be read from its start
    });

    test("is in the window after its animation, during a later one and during one that never ends", async () => {
        container.style.cssText =
            "position:absolute;left:20px;top:-190px;width:300px;height:200px";
        css(`
            @keyframes fade { from { opacity:0 } }
            #Shop { animation:fade 1000s both }
            #Exit { animation:fade 1s infinite }
        `);
        const shop = open({ modal: true, cssId: "Shop" });
        finishAnimations(shop);
        await settle();
        expect(boxes(shop)[0][1]).toBe(0);
        shop.container.animate([{ opacity: 0.8 }, { opacity: 1 }], 1e6);
        await settle();
        expect(boxes(shop)[0][1]).toBe(0);
        shop.clear();
        const exit = open({ modal: true, cssId: "Exit" });
        expect(boxes(exit)[0][1]).toBe(0);
    });

    test("follows the game once per frame, until it's cleared or the page drops the game", async () => {
        const frames = vi.spyOn(window, "requestAnimationFrame");
        try {
            for (const end of [
                (message: Message) => message.clear(),
                () => container.remove(),
            ]) {
                const message = open({ modal: true });
                await settle();
                dialog().close(); // the message opens it again
                await settle();
                frames.mockClear();
                for (let frame = 0; frame < 3; frame++) {
                    await nextFrame();
                }
                expect(frames).toHaveBeenCalledTimes(3);
                end(message);
                await settle();
                frames.mockClear();
                await settle();
                expect(frames).not.toHaveBeenCalled();
            }
        } finally {
            frames.mockRestore();
        }
    });

    test("isn't opened again if the page is hidden at the moment that it's cleared", async () => {
        const errors = vi.fn((event: Event) => event.preventDefault());
        window.addEventListener("error", errors);
        try {
            const message = open({ modal: true });
            await settle();
            message.clear();
            document.documentElement.style.display = "none";
            await settle();
            expect(errors).not.toHaveBeenCalled();
        } finally {
            document.documentElement.style.display = "";
            window.removeEventListener("error", errors);
        }
    });

    test.each([1, 1.5])(
        "has the end of a text that is longer than the window in reach, with a zoom of %d",
        async (zoom) => {
            container.style.zoom = String(zoom);
            const button = new Button({ value: "Continue" });
            const message = open({
                modal: true,
                body: long.repeat(40),
                buttons: button,
            });
            const [, y, , height] = boxes(message)[0];
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y + height).toBeLessThanOrEqual(window.innerHeight);

            message.container.scrollTop = 1e6;
            const { scrollTop } = message.container;
            await settle();
            expect(message.container.scrollTop).toBe(scrollTop);
            const end = button.container.getBoundingClientRect();
            expect(
                document
                    .elementFromPoint(end.x + end.width / 2, end.y + 3)
                    ?.closest(".Game-Button"),
            ).toBe(button.container);
        },
    );
});

describe("a modal message and the rest of the page", () => {
    test("another message can be used over it, and stays after it", async () => {
        const modal = open({
            modal: true,
            background: true,
            buttons: new Button({ value: "Restart" }),
        });
        const pressed = vi.fn();
        const notice = open({
            body: "Connection lost",
            background: true,
            buttons: new Button({ value: "Retry", callback: pressed }),
        });
        const button = notice.container.querySelector("button");
        if (!button) throw new Error("No button");
        await userEvent.click(button);
        expect(pressed).toHaveBeenCalledTimes(1);

        modal.clear();
        await settle();
        expect(notice.container.parentElement).toBe(container);
        expect(container.children).toHaveLength(2); // with its background
        await userEvent.click(button);
        expect(pressed).toHaveBeenCalledTimes(2);
        notice.clear();
        expect(container.children).toHaveLength(0);
    });

    test("can be seen and clicked in a layer that is invisible and lets the mouse through", async () => {
        container.style.visibility = "hidden";
        container.style.pointerEvents = "none";
        const pressed = vi.fn();
        const button = new Button({ value: "Restart", callback: pressed });
        open({ modal: true, buttons: button });
        await userEvent.click(button.element, { timeout: 500 });
        expect(pressed).toHaveBeenCalledOnce();
    });

    test("the background of a second modal message covers the first one, and stays without it", async () => {
        const first = open({ modal: true, background: true });
        const second = open({ modal: true, background: true });
        const [back, front] = container.querySelectorAll("dialog");
        const shade = back.querySelector(".Game-Message-background");
        expect(
            shade?.compareDocumentPosition(first.container) ===
                Node.DOCUMENT_POSITION_PRECEDING,
        ).toBe(true);
        expect(front.contains(second.container)).toBe(true);
        first.clear();
        expect(shade?.parentElement).toBe(container);
        expect(front.matches(":modal")).toBe(true);
        second.clear();
        expect(container.children).toHaveLength(0);
    });

    test("a message that is still behind a second modal one waits for it", async () => {
        const first = new Button({ value: "First" });
        const second = new Button({ value: "Second" });
        const back = open({ modal: true, buttons: first });
        const front = open({ modal: true, buttons: second });
        const notice = open({ body: "Saved" });
        expect(notice.container.parentElement).toBe(dialog());
        expect(document.activeElement).toBe(second.element);
        front.clear();
        expect(document.activeElement).toBe(first.element);
        expect(notice.container.closest("dialog")).toBe(dialog());
        back.clear();
        expect(notice.container.parentElement).toBe(container);
        expect(document.activeElement).toBe(opener);
    });

    test("still blocks the page when the game moves to a different parent between frames", async () => {
        const game = document.createElement("div");
        const parent = document.createElement("div");
        container.append(game, parent);
        const button = new Button({ value: "Continue" });
        const message = open({
            container: game,
            modal: true,
            buttons: button,
            closeOnEscape: true,
        });

        parent.append(game);
        await settle();
        expect(dialog().matches(":modal")).toBe(true);
        opener.focus();
        expect(document.activeElement).toBe(button.element);

        await userEvent.keyboard("{Escape}");
        expect(message.isCleared()).toBe(true);
        expect(document.activeElement).toBe(opener);
    });

    test("comes back when its container is hidden for a moment, in the middle of a frame", async () => {
        const message = open({ modal: true, closeOnEscape: true });
        await settle();
        await new Promise((resolve) => setTimeout(resolve)); // between two frames
        container.style.display = "none";
        await nextFrame(); // the message saw it already, and the page wasn't drawn yet
        expect(dialog().open).toBe(false);
        container.style.display = "";
        await settle();
        expect(message.isCleared()).toBe(false);
        expect(dialog().matches(":modal")).toBe(true);
    });

    test("in a hidden container it waits until the container is shown, and blocks nothing", async () => {
        const controls = new Keyboard({ right: "KeyD" });
        const pressed = vi.fn();
        opener.addEventListener("click", pressed);
        container.style.display = "none";
        const button = new Button({ value: "Restart" });
        const message = open({ modal: true, buttons: button });
        await userEvent.click(opener);
        await userEvent.keyboard("d");
        expect(pressed).toHaveBeenCalledTimes(1);
        expect(controls.wasPressed("right")).toBe(true);

        container.style.display = "";
        await expect.poll(() => dialog().matches(":modal")).toBe(true);
        expect(document.activeElement).toBe(button.element);

        container.style.display = "none";
        await expect.poll(() => dialog().open).toBe(false);
        await settle();
        await userEvent.click(opener);
        expect(pressed).toHaveBeenCalledTimes(2);
        expect(message.isCleared()).toBe(false);

        message.clear();
        container.style.display = "";
        await settle();
        expect(container.children).toHaveLength(0);
        expect(document.activeElement).toBe(opener);
    });
});
