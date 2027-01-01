import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import * as Game from "./index";
import { resetGame } from "./testing";

let host: HTMLDivElement;
let root: ShadowRoot;

beforeEach(async () => {
    host = document.body.appendChild(document.createElement("div"));
    root = host.attachShadow({ mode: "open" });
    await Game.init({
        container: root.appendChild(document.createElement("div")),
        width: 100,
        height: 100,
        startPaused: true,
        pointerEvents: true,
    });
});

afterEach(() => {
    resetGame();
    host.remove();
});

test("a click from a shadow root skips the new scene even after a nested event", async () => {
    const button = root.appendChild(document.createElement("button"));
    const menu = new Game.Scene();
    const level = new Game.Scene();
    const action = vi.fn();
    level.enter = () => level.listen(window, "click", action, { once: true });
    Game.setScene(menu);
    menu.listen(button, "nested", () => {});
    menu.listen(button, "click", () => {
        button.dispatchEvent(new Event("nested"));
        Game.setScene(level);
    });
    await userEvent.click(button);
    expect(Game.getScene()).toBe(level);
    expect(action).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(action).toHaveBeenCalledTimes(1);
});

test.each([
    "click",
    "pointerdown",
    "pointerup",
    "mousedown",
    "mouseup",
    "keydown",
    "keyup",
] as const)(
    "a shadow %s still belongs to the menu after a microtask",
    async (type) => {
        const button = root.appendChild(document.createElement("button"));
        const menu = new Game.Scene();
        const level = new Game.Scene();
        const action = vi.fn();
        level.enter = () => level.listen(window, type, action, { once: true });
        Game.setScene(menu);
        menu.listen(button, type, async () => {
            await Promise.resolve();
            Game.setScene(level);
        });
        button.focus();
        const press = () =>
            type === "keyup" || type === "keydown"
                ? userEvent.keyboard("j")
                : userEvent.click(button);
        await press();
        expect(Game.getScene()).toBe(level);
        expect(action).not.toHaveBeenCalled();
        await press();
        expect(action).toHaveBeenCalledTimes(1);
    },
);

test("a menu control in a shadow root can enter a scene without clicking through it", async () => {
    const level = new Game.Scene();
    const action = vi.fn();
    level.enter = () => level.listen(window, "click", action);
    const menu = new Game.Html.MultipleOptions({
        options: ["Menu", "Play"],
        callback: () => Game.setScene(level),
    });
    root.appendChild(menu.container);
    try {
        const play = menu.container.querySelectorAll("button")[1];
        await userEvent.click(play);
        expect(Game.getScene()).toBe(level);
        expect(action).not.toHaveBeenCalled();
        await userEvent.click(play);
        expect(action).toHaveBeenCalledTimes(1);
    } finally {
        menu.clear();
    }
});

test("a key from a shadow root stays held without a press for the new scene", async () => {
    const target = root.appendChild(document.createElement("div"));
    target.tabIndex = 0;
    target.focus();
    const input = new Game.Input({ jump: "KeyJ" });
    const menu = new Game.Scene();
    const level = new Game.Scene();
    const action = vi.fn();
    level.enter = () => level.listen(window, "keydown", action);
    Game.setScene(menu);
    menu.listen(target, "keydown", () => Game.setScene(level));
    await userEvent.keyboard("{j>}");
    expect(Game.getScene()).toBe(level);
    expect(action).not.toHaveBeenCalled();
    expect(input.isHeld("jump")).toBe(true);
    expect(input.wasPressed("jump")).toBe(false);
    await userEvent.keyboard("{/j}j");
    expect(input.wasPressed("jump")).toBe(true);
    expect(action).toHaveBeenCalledTimes(1);
});

// Either listener can be one that the game added itself.
test.each([
    ["scene", "Html.Button"],
    ["scene", "button"],
    ["document", "Html.Button"],
    ["document", "button"],
])(
    "a key on the %s that clicks a %s isn't for the new scene, and neither is the click",
    async (listener, kind) => {
        const input = new Game.Input({ jump: "Enter" });
        const menu = new Game.Scene();
        const level = new Game.Scene();
        const heard = vi.fn();
        level.enter = () => {
            level.listen(window, "keydown", heard);
            level.listen(window, "click", heard);
        };
        const play = () => Game.setScene(level);
        let button = document.createElement("button") as HTMLElement;
        if (kind === "button") button.addEventListener("click", play);
        else {
            button = new Game.Html.Button({ value: "Play", callback: play })
                .container;
        }
        host.append(button);
        const down = () => button.click();
        if (listener === "scene") {
            menu.enter = () => menu.listen(document, "keydown", down);
        } else {
            document.addEventListener("keydown", down, { once: true });
            menu.enter = () =>
                menu.onExit(() =>
                    document.removeEventListener("keydown", down),
                );
        }
        Game.setScene(menu);

        await userEvent.keyboard("{Enter>}");
        expect(Game.getScene()).toBe(level);
        expect(heard).not.toHaveBeenCalled();
        expect(input.wasPressed("jump")).toBe(false);
        expect(input.isHeld("jump")).toBe(true);
        await userEvent.keyboard("{/Enter}{Enter}");
        expect(heard).toHaveBeenCalledTimes(1);
        expect(input.wasPressed("jump")).toBe(true);
    },
);

test("a touch button in a shadow root skips the press that changes scenes", async () => {
    const button = root.appendChild(document.createElement("button"));
    const input = new Game.Input({ jump: "KeyJ" });
    const menu = new Game.Scene();
    Game.setScene(menu);
    menu.listen(button, "pointerdown", () => Game.setScene(null), {
        capture: true,
    });
    input.bindButton("jump", button);
    await userEvent.click(button);
    expect(Game.getScene()).toBeNull();
    expect(input.wasPressed("jump")).toBe(false);
    await userEvent.click(button);
    expect(input.wasPressed("jump")).toBe(true);
});

test.each(["click", "pointerdown"] as const)(
    "the %s on a canvas element in a shadow root isn't for the new scene",
    async (type) => {
        const button = new Game.Rectangle({
            x: 50,
            y: 50,
            width: 100,
            height: 100,
            color: "red",
        });
        const menu = new Game.Scene();
        const level = new Game.Scene();
        const action = vi.fn();
        level.enter = () => level.listen(window, type, action);
        Game.setScene(menu);
        menu.addElement(button);
        button.addEventListener(type, () => Game.setScene(level));
        const canvas = Game.getCanvas().getHtmlCanvasElement();
        await userEvent.click(canvas);
        expect(Game.getScene()).toBe(level);
        expect(action).not.toHaveBeenCalled();
        await userEvent.click(canvas);
        expect(action).toHaveBeenCalledTimes(1);
    },
);
