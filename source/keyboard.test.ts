// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as Game from "./game";
import { Keyboard } from "./keyboard";
import {
    createFrameDriver,
    setDocumentHidden,
    stubCanvasContext,
} from "../tests/helpers";

/**
 * Dispatch a key event (on the page, or on the given element).
 */
function key(
    type: "keydown" | "keyup",
    code: string,
    options?: {
        key?: string;
        repeat?: boolean;
        target?: EventTarget;
        ctrlKey?: boolean;
        metaKey?: boolean;
        altKey?: boolean;
    },
) {
    const event = new KeyboardEvent(type, {
        code,
        key: options?.key ?? code,
        repeat: options?.repeat ?? false,
        ctrlKey: options?.ctrlKey ?? false,
        metaKey: options?.metaKey ?? false,
        altKey: options?.altKey ?? false,
        bubbles: true,
        cancelable: true,
    });

    (options?.target ?? document.body).dispatchEvent(event);

    return event;
}

function makeControls() {
    return new Keyboard({
        left: ["ArrowLeft", "KeyA"],
        right: "ArrowRight",
        fire: "Space",
    });
}

let controls: ReturnType<typeof makeControls>;

beforeEach(async function () {
    stubCanvasContext();
    createFrameDriver();
    setDocumentHidden(false);

    await Game.init({ container: document.body, width: 100, height: 100 });
    Game.stopGameLoop();

    controls = makeControls();
});

afterEach(function () {
    controls.destroy();
    window.dispatchEvent(new Event("blur")); // let go of the keys
    Game.stopGameLoop();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("Keyboard", function () {
    test("a subclass can match its own set of keys after rebinding", function () {
        class Controls extends Keyboard<"jump"> {
            matches(keys: Set<string>) {
                return this._some("jump", keys);
            }
        }
        const player = new Controls({ jump: ["Space", "KeyW"] });
        const keys = new Set(["KeyW", "KeyA"]);
        expect(player.matches(keys)).toBe(true);
        player.setKeys("jump", "ArrowUp");
        expect(player.matches(keys)).toBe(false);
        player.destroy();
    });

    test("keyboard holds, presses and releases respect a subclass's key matching", function () {
        class Controls extends Keyboard<"jump"> {
            protected override _some(action: "jump", keys: Set<string>) {
                return super._some(action, keys) || keys.has("KeyW");
            }
        }
        const player = new Controls({ jump: "Space" });
        key("keydown", "KeyW");
        expect(player.isHeld("jump")).toBe(true);
        expect(player.wasPressed("jump")).toBe(true);
        expect(player.getPresses()).toEqual(["jump"]);
        key("keyup", "KeyW");
        expect(player.isHeld("jump")).toBe(false);
        expect(player.wasReleased("jump")).toBe(true);
        expect(player.getReleases()).toEqual(["jump"]);
        Game.step(1 / 60);
        expect(player.wasPressed("jump")).toBe(false);
        expect(player.wasReleased("jump")).toBe(false);
        player.destroy();
    });

    test("an action is held while any of its keys is held", function () {
        key("keydown", "KeyA");
        expect(controls.isHeld("left")).toBe(true);
        expect(controls.isHeld("right")).toBe(false);

        key("keydown", "ArrowLeft");
        key("keyup", "KeyA");
        expect(controls.isHeld("left")).toBe(true);

        key("keyup", "ArrowLeft");
        expect(controls.isHeld("left")).toBe(false);
    });

    test("wasPressed() lasts one update, even when that fails", function () {
        const shots = vi.fn(() => {
            throw new Error("no bullets");
        });
        const shoot = () => {
            if (controls.wasPressed("fire")) shots();
        };
        Game.addToGameLoop(shoot);
        key("keydown", "Space");

        try {
            expect(() => Game.step(1 / 60)).toThrow("no bullets");
            expect(() => Game.step(1 / 60)).not.toThrow();
        } finally {
            Game.removeFromGameLoop(shoot);
        }
        expect(shots).toHaveBeenCalledTimes(1);
        expect(controls.isHeld("fire")).toBe(true);
    });

    test("wasPressed() and wasReleased() last one update, and a quick tap between two updates isn't lost", function () {
        key("keydown", "Space");
        key("keyup", "Space");

        expect(controls.isHeld("fire")).toBe(false);
        expect(controls.wasPressed("fire")).toBe(true);
        expect(controls.wasReleased("fire")).toBe(true);

        Game.step(1 / 60);
        expect(controls.wasPressed("fire")).toBe(false);
        expect(controls.wasReleased("fire")).toBe(false);
    });

    test("getPresses() gives the presses since the last update in order, once per press", function () {
        const moves = new Keyboard({
            up: ["ArrowUp", "KeyW"],
            left: "ArrowLeft",
        });

        // up, left, up within one update (a slow device)
        key("keydown", "ArrowUp");
        key("keyup", "ArrowUp");
        key("keydown", "ArrowLeft");
        key("keydown", "KeyW");
        key("keydown", "KeyW", { repeat: true }); // auto-repeat isn't a press
        key("keydown", "KeyZ"); // not bound

        expect(moves.getPresses()).toEqual(["up", "left", "up"]);
        expect(moves.wasPressed("up")).toBe(true);

        Game.step(1 / 60);
        expect(moves.getPresses()).toEqual([]);

        moves.destroy();
    });

    test("a key held down doesn't count as pressed again (auto-repeat)", function () {
        key("keydown", "Space");
        Game.step(1 / 60);

        key("keydown", "Space", { repeat: true });
        expect(controls.wasPressed("fire")).toBe(false);
        expect(controls.isHeld("fire")).toBe(true);
    });

    test("changing Shift while a key is held doesn't leave it stuck (the keys are codes)", function () {
        key("keydown", "KeyA", { key: "a" });
        key("keyup", "KeyA", { key: "A" });

        expect(controls.isHeld("left")).toBe(false);
    });

    test("a control can consume keyup without leaving a hold or losing its default action", () => {
        const button = document.createElement("button");
        document.body.appendChild(button);
        button.addEventListener("keyup", (event) => event.stopPropagation());
        key("keydown", "ArrowLeft");
        const event = key("keyup", "ArrowLeft", { target: button });
        button.remove();
        expect(event.defaultPrevented).toBe(false);
        expect(controls.isHeld("left")).toBe(false);
        expect(controls.wasReleased("left")).toBe(true);
    });

    test.each(["", "Unidentified"])(
        "a release with code '%s' uses the label from the press",
        (code) => {
            key("keydown", "KeyA", { key: "q" });
            key("keydown", "ArrowRight");
            key("keyup", code, { key: "Q" });
            expect(controls.isHeld("left")).toBe(false);
            expect(controls.wasReleased("left")).toBe(true);
            expect(controls.isHeld("right")).toBe(true);
        },
    );

    test("fresh presses are optional per player after blur and resume", async () => {
        const fresh = new Keyboard(
            { left: "ArrowLeft" },
            { requireFreshPress: true },
        );
        try {
            Game.startGameLoop();
            key("keydown", "ArrowLeft");
            expect(fresh.isHeld("left")).toBe(true);
            window.dispatchEvent(new Event("blur"));
            key("keydown", "ArrowLeft", { repeat: true });
            window.dispatchEvent(new Event("focus"));
            await new Promise((resolve) => setTimeout(resolve)); // let the window finish refocusing
            expect(controls.isHeld("left")).toBe(true);
            expect(fresh.isHeld("left")).toBe(false);
            expect(fresh.wasPressed("left")).toBe(false);
            key("keydown", "ArrowLeft"); // the release went to another window
            expect(fresh.isHeld("left")).toBe(true);
            expect(fresh.wasPressed("left")).toBe(true);
            expect(fresh.getPresses()).toEqual(["left"]);
            expect(controls.wasPressed("left")).toBe(false);
            expect(controls.getPresses()).toEqual([]);

            Game.stopGameLoop();
            key("keydown", "ArrowLeft");
            Game.startGameLoop();
            key("keydown", "ArrowLeft", { repeat: true });
            expect(controls.isHeld("left")).toBe(true);
            expect(fresh.isHeld("left")).toBe(false);
            key("keyup", "ArrowLeft");
            expect(fresh.wasReleased("left")).toBe(false);
            expect(controls.wasReleased("left")).toBe(true);
        } finally {
            fresh.destroy();
        }
    });

    test("the keys are let go when cmd is released (macOS doesn't send their keyup while it's held)", function () {
        key("keydown", "ArrowLeft");
        key("keydown", "MetaLeft");
        key("keyup", "MetaLeft"); // no keyup for ArrowLeft

        expect(controls.isHeld("left")).toBe(false);
        expect(controls.wasReleased("left")).toBe(true);

        // a key still held comes back with its auto-repeat, without counting as a new press
        Game.step(1 / 60);
        key("keydown", "ArrowLeft", { repeat: true });
        expect(controls.isHeld("left")).toBe(true);
        expect(controls.wasPressed("left")).toBe(false);
    });

    test("the keys are let go when the window loses the focus", function () {
        key("keydown", "ArrowRight");
        window.dispatchEvent(new Event("blur"));

        expect(controls.isHeld("right")).toBe(false);
    });

    test("the keys are let go when the loop pauses, and the ones pressed while paused don't count as pressed", function () {
        Game.startGameLoop();
        key("keydown", "ArrowRight");

        setDocumentHidden(true);
        expect(controls.isHeld("right")).toBe(false);

        key("keydown", "Space");
        setDocumentHidden(false);

        expect(controls.wasPressed("fire")).toBe(false);
        expect(controls.isHeld("fire")).toBe(true);
    });

    test("keys typed in a form field are ignored (but a held key is still let go there)", function () {
        const input = document.createElement("input");
        document.body.appendChild(input);

        key("keydown", "KeyA", { target: input });
        expect(controls.isHeld("left")).toBe(false);

        key("keydown", "KeyA");
        key("keyup", "KeyA", { target: input });
        expect(controls.isHeld("left")).toBe(false);

        input.remove();
    });

    test("the keys that go to a dialog are left to it, so Enter and Space click its buttons and Escape closes it", function () {
        const dialog = document.createElement("dialog");
        const button = document.createElement("button");
        dialog.appendChild(button);
        dialog.setAttribute("open", "");
        document.body.appendChild(dialog);

        expect(
            key("keydown", "Space", { target: button }).defaultPrevented,
        ).toBe(false);
        expect(key("keyup", "Space", { target: button }).defaultPrevented).toBe(
            false,
        );
        expect(controls.wasPressed("fire")).toBe(false);

        // a key held for the game is still let go there
        key("keydown", "KeyA");
        key("keyup", "KeyA", { target: button });
        expect(controls.isHeld("left")).toBe(false);

        dialog.remove();
    });

    test("Enter and Space click a button that was reached with the keyboard, but not one that was clicked", function () {
        const menu = new Keyboard({ confirm: "Enter" });
        const button = document.createElement("button");
        document.body.appendChild(button);

        // reached with the keyboard
        key("keydown", "Tab", { key: "Tab" });
        button.focus();

        expect(
            key("keydown", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(false);
        expect(
            key("keyup", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(false);
        expect(
            key("keydown", "Enter", { key: "Enter", target: button })
                .defaultPrevented,
        ).toBe(false);
        key("keyup", "Enter", { key: "Enter", target: button });
        expect(controls.wasPressed("fire")).toBe(false);
        expect(menu.wasPressed("confirm")).toBe(false);

        // the other keys are still for the game
        expect(
            key("keydown", "ArrowRight", { target: button }).defaultPrevented,
        ).toBe(true);
        expect(controls.isHeld("right")).toBe(true);
        key("keyup", "ArrowRight", { target: button });

        // clicked: it keeps the focus, but the game's keys don't click it again
        button.dispatchEvent(
            new PointerEvent("pointerdown", { bubbles: true }),
        );
        expect(
            key("keydown", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(true);
        expect(controls.wasPressed("fire")).toBe(true);
        key("keyup", "Space", { key: " ", target: button });

        menu.destroy();
        button.remove();
    });

    test("a clicked button doesn't get Enter and Space when the window gets the focus back (after the keys were used)", async function () {
        const button = document.createElement("button");
        document.body.appendChild(button);

        button.dispatchEvent(
            new PointerEvent("pointerdown", { bubbles: true }),
        );
        button.focus();
        key("keydown", "Space", { key: " ", target: button });
        key("keyup", "Space", { key: " ", target: button });

        // the player goes to another window (with Alt + Tab on Windows) and back, and the button gets the focus again
        key("keydown", "Tab", { key: "Tab", altKey: true });
        window.dispatchEvent(new FocusEvent("focus"));
        button.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

        expect(
            key("keydown", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(true);
        key("keyup", "Space", { key: " ", target: button });

        // (once the window has the focus, a new focus is counted again)
        await new Promise((resolve) => setTimeout(resolve));
        button.remove();
    });

    test("a button reached with Tab after the window got the focus back gets Enter and Space", async function () {
        const button = document.createElement("button");
        document.body.appendChild(button);

        // back from another window, then the player goes to the button with Tab
        window.dispatchEvent(new FocusEvent("focus"));
        await new Promise((resolve) => setTimeout(resolve));
        key("keydown", "Tab", { key: "Tab" });
        button.focus();

        expect(
            key("keydown", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(false);
        key("keyup", "Space", { key: " ", target: button });
        expect(controls.wasPressed("fire")).toBe(false);

        button.remove();
    });

    test("a button reached with Option + Tab, like in Safari, gets Enter and Space", function () {
        const button = document.createElement("button");
        document.body.appendChild(button);

        // the last input before it was a click
        window.dispatchEvent(new PointerEvent("pointerdown"));
        key("keydown", "AltLeft", { key: "Alt", altKey: true });
        key("keydown", "Tab", { key: "Tab", altKey: true });
        button.focus();

        expect(
            key("keydown", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(false);
        key("keyup", "Space", { key: " ", target: button });
        expect(controls.wasPressed("fire")).toBe(false);

        button.remove();
    });

    test("Tab from a text field that stops its keys still reaches a button with the keyboard", function () {
        const input = document.createElement("input");
        const button = document.createElement("button");

        input.addEventListener("keydown", (event) => event.stopPropagation());
        document.body.append(input, button);

        input.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        input.focus();
        key("keydown", "Tab", { key: "Tab", target: input });
        button.focus();

        expect(
            key("keydown", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(false);
        key("keyup", "Space", { key: " ", target: button });
        expect(controls.wasPressed("fire")).toBe(false);

        input.remove();
        button.remove();
    });

    test("a clicked button whose pointerdown doesn't bubble still doesn't get Enter and Space", function () {
        const button = document.createElement("button");

        button.addEventListener("pointerdown", (event) =>
            event.stopPropagation(),
        );
        document.body.appendChild(button);

        key("keydown", "Tab", { key: "Tab" }); // the last input was a key
        button.dispatchEvent(
            new PointerEvent("pointerdown", { bubbles: true }),
        );
        button.focus();

        expect(
            key("keydown", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(true);
        expect(controls.wasPressed("fire")).toBe(true);
        key("keyup", "Space", { key: " ", target: button });

        button.remove();
    });

    test("a button keeps the way it got the focus when a dialog that was closed with a key gives it back", function () {
        const help = document.createElement("button");
        const dialog = document.createElement("dialog");
        const ok = document.createElement("button");

        dialog.appendChild(ok);
        document.body.append(help, dialog);

        // the button opens the dialog, and once it's closed with a key the browser gives the focus back to the button
        // (like `showModal()` and `close()` do, which jsdom doesn't have)
        function openAndCloseTheDialog(closeKey: string) {
            dialog.setAttribute("open", "");
            ok.focus();
            key("keydown", closeKey, { key: closeKey, target: ok });
            dialog.removeAttribute("open");
            help.focus();
            key("keyup", closeKey, { key: closeKey, target: help });
        }

        // clicked: the game still gets Enter and Space
        help.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        help.focus();
        openAndCloseTheDialog("Enter");

        expect(
            key("keydown", "Space", { key: " ", target: help })
                .defaultPrevented,
        ).toBe(true);
        expect(controls.isHeld("fire")).toBe(true);
        key("keyup", "Space", { key: " ", target: help });

        // reached with the keyboard: they still click it
        help.blur();
        key("keydown", "Tab", { key: "Tab" });
        help.focus();
        openAndCloseTheDialog("Escape");

        expect(
            key("keydown", "Space", { key: " ", target: help })
                .defaultPrevented,
        ).toBe(false);
        expect(controls.isHeld("fire")).toBe(false);
        key("keyup", "Space", { key: " ", target: help });

        help.remove();
        dialog.remove();
    });

    test("Space activates a different button focused after Enter closes a dialog", () => {
        const start = document.createElement("button");
        const dialog = document.createElement("dialog");
        const ok = document.createElement("button");
        const other = document.createElement("button");
        dialog.appendChild(ok);
        document.body.append(start, dialog, other);
        start.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        start.focus();
        dialog.setAttribute("open", "");
        ok.focus();
        key("keydown", "Enter", { target: ok });
        dialog.remove();
        other.focus();
        key("keyup", "Enter", { target: other });
        const space = key("keydown", "Space", { key: " ", target: other });
        expect(space.defaultPrevented).toBe(false);
        expect(controls.wasPressed("fire")).toBe(false);
        start.remove();
        other.remove();
    });

    test("a button reached with Tab from a dialog that is still open gets Enter and Space", function () {
        const dialog = document.createElement("dialog");
        const close = document.createElement("button");
        const button = document.createElement("button");

        dialog.appendChild(close);
        dialog.setAttribute("open", ""); // like `show()`
        document.body.append(dialog, button);

        close.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        close.focus();
        key("keydown", "Tab", { key: "Tab", target: close });
        button.focus();

        expect(
            key("keydown", "Space", { key: " ", target: button })
                .defaultPrevented,
        ).toBe(false);
        expect(controls.isHeld("fire")).toBe(false);
        key("keyup", "Space", { key: " ", target: button });

        dialog.remove();
        button.remove();
    });

    test("Enter and Space on a focusable canvas reached with Tab are for the game, and so is Space on a link (only Enter follows it)", function () {
        const canvas = Game.getCanvas().getHtmlCanvasElement();

        canvas.tabIndex = 0;
        key("keydown", "Tab", { key: "Tab" });
        canvas.focus();

        expect(
            key("keydown", "Space", { key: " ", target: canvas })
                .defaultPrevented,
        ).toBe(true);
        expect(controls.wasPressed("fire")).toBe(true);
        key("keyup", "Space", { key: " ", target: canvas });
        canvas.removeAttribute("tabindex");

        const menu = new Keyboard({ confirm: "Enter" });
        const link = document.createElement("a");

        link.href = "#help";
        document.body.appendChild(link);
        key("keydown", "Tab", { key: "Tab" });
        link.focus();

        expect(
            key("keydown", "Enter", { key: "Enter", target: link })
                .defaultPrevented,
        ).toBe(false);
        expect(menu.wasPressed("confirm")).toBe(false);
        key("keyup", "Enter", { key: "Enter", target: link });

        // Space scrolls the page there (unless the game keeps it from that)
        expect(
            key("keydown", "Space", { key: " ", target: link })
                .defaultPrevented,
        ).toBe(true);
        expect(controls.isHeld("fire")).toBe(true);
        key("keyup", "Space", { key: " ", target: link });

        menu.destroy();
        link.remove();
    });

    test("no key is for the game while a modal dialog is open (wherever the focus is), unlike a non-modal one", function () {
        const dialog = document.createElement("dialog");
        dialog.setAttribute("open", ""); // like `show()`
        document.body.appendChild(dialog);

        expect(key("keydown", "Space").defaultPrevented).toBe(true);
        expect(controls.wasPressed("fire")).toBe(true);
        key("keyup", "Space");

        // like `showModal()`, which jsdom doesn't have
        vi.spyOn(dialog, "matches").mockImplementation(
            (selectors: string) => selectors === ":modal",
        );

        expect(key("keydown", "ArrowRight").defaultPrevented).toBe(false);
        expect(controls.isHeld("right")).toBe(false);

        dialog.remove();
    });

    test("the keys still work while a dialog is open in a browser where the :modal selector throws (before it had it)", function () {
        const dialog = document.createElement("dialog");
        dialog.setAttribute("open", "");
        document.body.appendChild(dialog);

        vi.spyOn(dialog, "matches").mockImplementation((selectors: string) => {
            throw new DOMException(
                `'${selectors}' is not a valid selector`,
                "SyntaxError",
            );
        });

        expect(key("keydown", "Space").defaultPrevented).toBe(true);
        expect(controls.isHeld("fire")).toBe(true);
        key("keyup", "Space");

        dialog.remove();
    });

    test("the bound keys don't do their default action (unless preventDefault is false)", function () {
        expect(key("keydown", "Space").defaultPrevented).toBe(true);
        expect(key("keyup", "Space").defaultPrevented).toBe(true);
        expect(key("keydown", "KeyZ").defaultPrevented).toBe(false);

        controls.destroy();
        expect(key("keydown", "ArrowDown").defaultPrevented).toBe(false);

        const other = new Keyboard(
            { down: "ArrowDown" },
            { preventDefault: false },
        );
        expect(key("keydown", "ArrowDown").defaultPrevented).toBe(false);
        other.destroy();
    });

    test("the browser's shortcuts keep working (with ctrl, cmd or alt held)", function () {
        expect(
            key("keydown", "Space", { ctrlKey: true }).defaultPrevented,
        ).toBe(false);
        expect(
            key("keydown", "ArrowLeft", { altKey: true }).defaultPrevented,
        ).toBe(false);
        expect(
            key("keyup", "ArrowLeft", { metaKey: true }).defaultPrevented,
        ).toBe(false);

        // the keys still count (a game can use ctrl as an action)
        expect(controls.isHeld("fire")).toBe(true);
    });

    test("setKeys() changes the keys of an action, and getKeys() lists them", function () {
        controls.setKeys("fire", ["Enter", "KeyF"]);

        expect(controls.getKeys("fire")).toEqual(["Enter", "KeyF"]);
        expect(controls.getKeys("left")).toEqual(["ArrowLeft", "KeyA"]);

        key("keydown", "Space");
        expect(controls.isHeld("fire")).toBe(false);

        key("keydown", "KeyF");
        expect(controls.isHeld("fire")).toBe(true);
    });

    test("several objects share the keys (two players on the same keyboard)", function () {
        const player2 = new Keyboard({ left: "KeyJ" });

        key("keydown", "KeyJ");
        expect(player2.isHeld("left")).toBe(true);
        expect(controls.isHeld("left")).toBe(false);

        player2.destroy();
    });
});
