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

beforeEach(function () {
    stubCanvasContext();
    createFrameDriver();
    setDocumentHidden(false);

    Game.init({ container: document.body, width: 100, height: 100 });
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

        // the window gets the focus back, and so does the button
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
