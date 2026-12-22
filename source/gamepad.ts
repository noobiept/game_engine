/**
 * A gamepad's button, or a direction of one of its sticks. Like the codes of the keys, they name a position:
 * `GamepadA` is the lowest of the four buttons on the right, labeled A on an Xbox gamepad, ✕ on a PlayStation one and
 * B on a Nintendo one. `GamepadUp` and the other plain directions are on the directional pad, and `GamepadLS` and
 * `GamepadRS` are pressing a stick.
 */
export type GamepadCode =
    | "GamepadA"
    | "GamepadB"
    | "GamepadX"
    | "GamepadY"
    | "GamepadLB"
    | "GamepadRB"
    | "GamepadLT"
    | "GamepadRT"
    | "GamepadBack"
    | "GamepadStart"
    | "GamepadLS"
    | "GamepadRS"
    | "GamepadUp"
    | "GamepadDown"
    | "GamepadLeft"
    | "GamepadRight"
    | "GamepadLeftStickUp"
    | "GamepadLeftStickDown"
    | "GamepadLeftStickLeft"
    | "GamepadLeftStickRight"
    | "GamepadRightStickUp"
    | "GamepadRightStickDown"
    | "GamepadRightStickLeft"
    | "GamepadRightStickRight";

// in the order of the browsers' standard layout
export const BUTTONS: readonly GamepadCode[] = [
    "GamepadA",
    "GamepadB",
    "GamepadX",
    "GamepadY",
    "GamepadLB",
    "GamepadRB",
    "GamepadLT",
    "GamepadRT",
    "GamepadBack",
    "GamepadStart",
    "GamepadLS",
    "GamepadRS",
    "GamepadUp",
    "GamepadDown",
    "GamepadLeft",
    "GamepadRight",
];

// each axis goes from -1 (the first direction) to 1 (the second one)
const AXES: readonly (readonly [GamepadCode, GamepadCode])[] = [
    ["GamepadLeftStickLeft", "GamepadLeftStickRight"],
    ["GamepadLeftStickUp", "GamepadLeftStickDown"],
    ["GamepadRightStickLeft", "GamepadRightStickRight"],
    ["GamepadRightStickUp", "GamepadRightStickDown"],
];

export type GamepadStick = "left" | "right";

// How far a stick is pushed for its direction to count as held, and to stop counting. The gap keeps a stick that
// rests around one value from pressing it again and again.
const PUSHED = 0.5;
const LET_GO = 0.4;

// a stick doesn't come back exactly to the middle
const DEAD_ZONE = 0.2;

/** What a gamepad was doing when it was read. */
export interface GamepadReading {
    held: ReadonlySet<string>;
    sticks: Record<GamepadStick, { x: number; y: number }>;
}

/**
 * The connected gamepads that have the standard layout (what the buttons of the others are isn't known).
 */
export function connectedGamepads(): Gamepad[] {
    try {
        // it only exists in a secure page (https or localhost)
        const pads: readonly (Gamepad | null)[] =
            navigator.getGamepads?.() ?? [];

        return pads.filter(
            (pad) =>
                pad !== null && pad.connected && pad.mapping === "standard",
        ) as Gamepad[];
    } catch {
        // an embedded page isn't always allowed to use them
        return [];
    }
}

/**
 * @param before What was held the last time it was read.
 */
export function readGamepad(
    { axes, buttons }: Gamepad,
    before?: ReadonlySet<string>,
): GamepadReading {
    const held = new Set<string>(
        BUTTONS.filter((_, index) => buttons[index]?.pressed),
    );

    AXES.forEach((directions, index) => {
        const value = axes[index] ?? 0;
        const code = directions[value < 0 ? 0 : 1];

        if (Math.abs(value) >= (before?.has(code) ? LET_GO : PUSHED)) {
            held.add(code);
        }
    });

    return {
        held,
        sticks: {
            left: stickPosition(axes[0], axes[1]),
            right: stickPosition(axes[2], axes[3]),
        },
    };
}

function stickPosition(x = 0, y = 0) {
    const distance = Math.hypot(x, y);

    if (distance <= DEAD_ZONE) {
        return { x: 0, y: 0 };
    }

    // from 0 at the edge of the dead zone, so slow movements are possible, to 1 (the corners go over it)
    const pushed = Math.min((distance - DEAD_ZONE) / (1 - DEAD_ZONE), 1);

    return { x: (x / distance) * pushed, y: (y / distance) * pushed };
}

/**
 * Make a gamepad vibrate, if it can.
 */
export function vibrateGamepad(
    index: number,
    seconds: number,
    strength: number,
) {
    const pad = connectedGamepads().find((pad) => pad.index === index);
    const magnitude = Math.min(Math.max(strength, 0), 1);

    // not every browser has it
    pad?.vibrationActuator
        ?.playEffect?.("dual-rumble", {
            duration: seconds * 1000,
            strongMagnitude: magnitude,
            weakMagnitude: magnitude,
        })
        .catch(() => {});
}
