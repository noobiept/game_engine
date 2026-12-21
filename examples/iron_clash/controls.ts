import { Game } from "../shared";
import type { Input } from "./combat";

const actions = {
    left: ["A", "←", "Left"],
    right: ["D", "→", "Right"],
    jump: ["W", "↑", "Jump"],
    punch: ["J", "", "Punch"],
    kick: ["K", "", "Kick"],
} as const;

type Action = keyof typeof actions;

export function controls(parent: HTMLElement) {
    const keys = new Game.Input({
        left: ["KeyA", "ArrowLeft"],
        right: ["KeyD", "ArrowRight"],
        jump: ["KeyW", "ArrowUp"],
        punch: "KeyJ",
        kick: "KeyK",
        pause: ["Escape", "KeyP"],
        reset: "KeyR",
        boxes: "KeyH",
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
            attack: keys.wasPressed("kick")
                ? "kick"
                : keys.wasPressed("punch")
                  ? "punch"
                  : undefined,
        };
    }
    return { keys, read, clear };
}
