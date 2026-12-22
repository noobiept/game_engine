import { Game } from "../shared";
import type { Input } from "./combat";

const actions = {
    left: ["A", "←", "Left"],
    right: ["D", "→", "Right"],
    jump: ["W", "↑", "Jump"],
    crouch: ["S", "↓", "Crouch"],
    punch: ["J", "", "Punch"],
    kick: ["K", "", "Kick"],
    special: ["L", "", "Special"],
} as const;

type Action = keyof typeof actions;

export function controls(parent: HTMLElement) {
    const keys = new Game.Input({
        left: ["KeyA", "ArrowLeft"],
        right: ["KeyD", "ArrowRight"],
        jump: ["KeyW", "ArrowUp"],
        crouch: ["KeyS", "ArrowDown"],
        punch: "KeyJ",
        kick: "KeyK",
        special: "KeyL",
        pause: ["Escape", "KeyP", "KeyM"],
        help: "Slash",
        timed: "KeyT",
        idle: "Digit1",
        easy: "Digit2",
        normal: "Digit3",
        hard: "Digit4",
        master: "Digit5",
        reset: "KeyR",
        boxes: "KeyH",
        rewind: "KeyZ",
        freeze: "KeyF",
        previous: "Comma",
        next: "Period",
        kael: "Digit1",
        lian: "Digit2",
        confirm: "Enter",
    });
    const buttons = new Map<Action, HTMLButtonElement>();
    for (const action of Object.keys(actions) as Action[]) {
        const [letter, arrow, label] = actions[action];
        const button = document.createElement("button");
        button.type = "button";
        button.innerHTML = `<kbd>${letter}</kbd><span>${arrow || label}</span>`;
        button.title =
            label + " (" + letter + (arrow ? " or " + arrow : "") + ")";
        button.setAttribute("aria-label", label);
        keys.bindButton(action, button);
        buttons.set(action, button);
        parent.append(button);
    }

    function clear() {
        keys.clear();
        for (const button of buttons.values()) button.classList.remove("held");
    }
    window.addEventListener("blur", clear);
    Game.addEventListener("pause", clear);

    function read(): Input {
        const held = (action: Action) =>
            keys.isHeld(action) || keys.wasPressed(action);
        for (const [action, button] of buttons) {
            button.classList.toggle("held", held(action));
        }
        return {
            direction: Number(held("right")) - Number(held("left")),
            jump: keys.wasPressed("jump"),
            crouch: held("crouch"),
            attack: keys.wasPressed("special")
                ? "special"
                : keys.wasPressed("kick")
                  ? "kick"
                  : keys.wasPressed("punch")
                    ? "punch"
                    : undefined,
        };
    }
    return { keys, read, clear, bind: keys.bindButton.bind(keys) };
}
