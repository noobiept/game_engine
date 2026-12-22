import { Game } from "../shared";
import type { Input } from "./combat";

const names = {
    left: "Left",
    right: "Right",
    jump: "Jump",
    crouch: "Crouch",
    punch: "Punch",
    kick: "Kick",
    special: "Special",
} as const;

export type Action = keyof typeof names;
const actions = Object.keys(names) as Action[];

const arrows: Partial<Record<Action, string>> = {
    left: "←",
    right: "→",
    jump: "↑",
    crouch: "↓",
};

const gamepad = {
    left: ["GamepadLeft", "GamepadLeftStickLeft"],
    right: ["GamepadRight", "GamepadLeftStickRight"],
    jump: ["GamepadUp", "GamepadLeftStickUp"],
    crouch: ["GamepadDown", "GamepadLeftStickDown"],
    punch: ["GamepadX"],
    kick: ["GamepadA"],
    special: ["GamepadB", "GamepadY"],
} as const;

// The first key of each action is the one on its button.
const keyboards = {
    solo: {
        left: ["KeyA", "ArrowLeft"],
        right: ["KeyD", "ArrowRight"],
        jump: ["KeyW", "ArrowUp"],
        crouch: ["KeyS", "ArrowDown"],
        punch: ["KeyJ"],
        kick: ["KeyK"],
        special: ["KeyL"],
    },
    // Two players on one keyboard need their hands apart.
    first: {
        left: ["KeyA"],
        right: ["KeyD"],
        jump: ["KeyW"],
        crouch: ["KeyS"],
        punch: ["KeyF", "KeyJ"],
        kick: ["KeyG", "KeyK"],
        special: ["KeyH", "KeyL"],
    },
    second: {
        left: ["ArrowLeft"],
        right: ["ArrowRight"],
        jump: ["ArrowUp"],
        crouch: ["ArrowDown"],
        punch: ["Comma", "Numpad1"],
        kick: ["Period", "Numpad2"],
        special: ["Slash", "Numpad3"],
    },
} satisfies Record<string, Record<Action, string[]>>;

const symbols: Record<string, string> = {
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
    Comma: ",",
    Period: ".",
    Slash: "/",
};

function keyName(code: string) {
    return symbols[code] ?? code.replace("Key", "").replace("pad", "pad ");
}

export type Player = ReturnType<typeof controls>;

/** The keys, the gamepad and the on-screen buttons of a player. */
export function controls(
    parent: HTMLElement,
    keyboard: keyof typeof keyboards,
) {
    const solo = keyboard === "solo";
    const bindings = keyboards[keyboard];
    const keys = new Game.Input<Action>(
        Object.fromEntries(
            actions.map((action) => [
                action,
                [...bindings[action], ...gamepad[action]],
            ]),
        ) as Record<Action, string[]>,
        // Two players get theirs when they join.
        { gamepad: solo ? undefined : null },
    );
    const buttons = new Map<Action, HTMLButtonElement>();
    for (const action of actions) {
        const name = names[action];
        const arrow = arrows[action];
        const button = document.createElement("button");
        const key = document.createElement("kbd");
        const label = document.createElement("span");
        key.textContent = keyName(bindings[action][0]);
        // The name of a gamepad's button, unless the arrow says it.
        key.dataset.pad = arrow
            ? solo
                ? ""
                : arrow
            : gamepad[action][0].replace("Gamepad", "");
        label.textContent = arrow ?? name;
        button.type = "button";
        button.append(key, label);
        button.title = `${name} (${bindings[action].map(keyName).join(" or ")})`;
        button.setAttribute(
            "aria-label",
            solo ? name : `Player ${keyboard === "first" ? 1 : 2}: ${name}`,
        );
        keys.bindButton(action, button);
        buttons.set(action, button);
        parent.append(button);
    }

    function read(): Input {
        const held = (action: Action) =>
            keys.isHeld(action) || keys.wasPressed(action);
        for (const [action, button] of buttons) {
            button.classList.toggle("held", held(action));
        }
        return {
            direction: Number(held("right")) - Number(held("left")),
            jump: held("jump"),
            crouch: held("crouch"),
            attack: (["special", "kick", "punch"] as const).find((attack) =>
                keys.wasPressed(attack),
            ),
        };
    }
    return {
        parent,
        keys,
        onGamepad: false, // Instead of the keyboard.
        read,
        clear() {
            keys.clear();
            for (const button of buttons.values())
                button.classList.remove("held");
        },
        destroy() {
            keys.destroy();
            parent.replaceChildren();
            parent.classList.remove("gamepad");
        },
    };
}

/**
 * Give a gamepad to the first of these players who needs one, unless somebody has it already. A gamepad that was
 * unplugged keeps its player until another one takes its place.
 */
export function join(players: readonly Player[], pad: number) {
    if (players.some(({ keys }) => keys.gamepad === pad)) return;
    const connected = navigator.getGamepads();
    const free = players.find(
        ({ keys }) =>
            typeof keys.gamepad !== "number" ||
            !connected[keys.gamepad]?.connected,
    );
    if (!free) return;
    free.keys.gamepad = pad;
    free.onGamepad = true;
}

/** The menus, and the tools of the training. Any gamepad works. */
export function shortcuts() {
    return new Game.Input({
        left: ["KeyA", "ArrowLeft", ...gamepad.left],
        right: ["KeyD", "ArrowRight", ...gamepad.right],
        up: ["KeyW", "ArrowUp", ...gamepad.jump],
        down: ["KeyS", "ArrowDown", ...gamepad.crouch],
        choose: "GamepadA",
        back: "GamepadB",
        join: ["GamepadX", "GamepadY"],
        pause: ["Escape", "KeyP", "GamepadStart"],
        menu: "KeyM",
        help: ["Slash", "GamepadBack"],
        timed: "KeyT",
        idle: "Digit1",
        easy: "Digit2",
        normal: "Digit3",
        hard: "Digit4",
        master: "Digit5",
        reset: "KeyR",
        boxes: "KeyH",
        presses: "KeyI",
        rewind: ["KeyZ", "GamepadLB"],
        freeze: "KeyF",
        previous: "Comma",
        next: "Period",
        kael: "Digit1",
        lian: "Digit2",
        versus: "KeyV",
        online: "KeyO",
        confirm: "Enter",
    });
}
