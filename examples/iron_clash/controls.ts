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

// Each finger owns a button until release, including when it slides outside.
// Keep taps between updates, just like Keyboard.wasPressed().
export function controls(parent: HTMLElement) {
    const keys = new Game.Keyboard({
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
    const fingers = new Map<number, Action>();
    const taps = new Set<Action>();
    const buttons = new Map<Action, HTMLButtonElement>();
    for (const action of Object.keys(actions) as Action[]) {
        const [letter, arrow, label] = actions[action];
        const button = document.createElement("button");
        button.type = "button";
        button.innerHTML = `<kbd>${letter}</kbd><span>${arrow || label}</span>`;
        button.title =
            label + " (" + letter + (arrow ? " or " + arrow : "") + ")";
        button.setAttribute("aria-label", label);
        button.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            button.setPointerCapture(event.pointerId);
            fingers.set(event.pointerId, action);
            taps.add(action);
        });
        button.addEventListener("lostpointercapture", (event) =>
            fingers.delete(event.pointerId),
        );
        button.addEventListener("click", (event) => {
            if (event.detail === 0) taps.add(action);
        });
        buttons.set(action, button);
        parent.append(button);
    }

    function clear() {
        fingers.clear();
        taps.clear();
        for (const button of buttons.values()) button.classList.remove("held");
    }
    window.addEventListener("blur", clear);
    Game.addEventListener("pause", clear);

    function read(): Input {
        const held = new Set(fingers.values());
        for (const [action, button] of buttons) {
            if (keys.isHeld(action) || taps.has(action)) held.add(action);
            button.classList.toggle("held", held.has(action));
        }
        const pressed = (action: Action) =>
            keys.wasPressed(action) || taps.has(action);
        const input = {
            direction: Number(held.has("right")) - Number(held.has("left")),
            jump: pressed("jump"),
            attack: pressed("kick")
                ? "kick"
                : pressed("punch")
                  ? "punch"
                  : undefined,
        } satisfies Input;
        taps.clear();
        return input;
    }
    return { keys, read, clear };
}
