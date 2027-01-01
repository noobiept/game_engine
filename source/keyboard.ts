import { currentEvents } from "./browser_event.js";
import { Cleanup } from "./cleanup.js";
import {
    connectedGamepads,
    type GamepadCode,
    type GamepadReading,
    type GamepadStick,
    readGamepad,
    vibrateGamepad,
} from "./gamepad.js";
import { InputBuffer } from "./input_buffer.js";
import { isModalDialogOpen } from "./message_dialog.js";

/** A `KeyboardEvent.code` value, or a gamepad's button. */
export type KeyboardKey = GamepadCode | (string & {});

/**
 * The keys of each action: one key, or several (any of them triggers it). Keys are `KeyboardEvent.code` values, or the
 * buttons of a gamepad (see `GamepadCode`).
 */
export type KeyboardKeys = KeyboardKey | readonly KeyboardKey[];

/** A key that was pressed or released, or a button of a gamepad (`pad` is its number). */
interface Change {
    code: string;
    pad?: number;
    disconnected?: boolean;
}

export interface KeyboardOptions {
    gamepad?: number | null; // only listen to this gamepad (its `Gamepad.index`, from 0), or to none of them (`null`), for a game with several players (default: all of them)
    preventDefault?: boolean; // the bound keys don't do their default browser action, like scrolling the page with the arrows or space (default `true`)
    /** Only hold a keyboard key after a new press since blur, loop resume or Input.clear(). Defaults to false. */
    requireFreshPress?: boolean;
    /** Count held gamepad buttons as releases on disconnect. Defaults to true. Holds always end. */
    releaseOnDisconnect?: boolean;
}

// By default keyboards share holds. An input that requires fresh presses can reset independently.
class KeyState {
    readonly held = new Set<string>();
    readonly pressed = new Set<string>();
    readonly released = new Set<string>();
    readonly presses: Change[] = []; // keep the order of keyboard and gamepad presses
    readonly releases: Change[] = [];

    press(change: Change, event?: KeyboardEvent) {
        if (change.pad === undefined) {
            if (this.held.has(change.code)) return false;
            this.held.add(change.code);
            if (event && SEEN.has(event)) return false;
            this.pressed.add(change.code);
        }
        this.presses.push(change);
        return true;
    }

    release(change: Change) {
        if (change.pad === undefined) {
            if (!this.held.delete(change.code)) return false;
            this.released.add(change.code);
        }
        this.releases.push(change);
        return true;
    }

    clearChanges() {
        this.pressed.clear();
        this.released.clear();
        this.presses.length = 0;
        this.releases.length = 0;
    }

    clear() {
        this.held.clear();
        this.clearChanges();
    }
}

const SHARED = new KeyState();
let SEEN = new WeakSet<Event>(); // the presses that led to the current scene, which aren't for it
const REPORTED_KEYS = new Map<string, string>(); // code to key, for releases missing their physical code

type KeyLayout = Pick<ReadonlyMap<string, string>, "get">;
let layout: KeyLayout | undefined;
let layoutRequest = 0;
const keyNames = new Map(
    Object.entries({
        ArrowLeft: "←",
        ArrowUp: "↑",
        ArrowRight: "→",
        ArrowDown: "↓",
        Backquote: "`",
        Minus: "-",
        Equal: "=",
        BracketLeft: "[",
        BracketRight: "]",
        Backslash: "\\",
        Semicolon: ";",
        Quote: "'",
        Comma: ",",
        Period: ".",
        Slash: "/",
        ShiftLeft: "Left Shift",
        ShiftRight: "Right Shift",
        ControlLeft: "Left Ctrl",
        ControlRight: "Right Ctrl",
        AltLeft: "Left Alt",
        AltRight: "Right Alt",
        MetaLeft: "Left Meta",
        MetaRight: "Right Meta",
        PageUp: "Page Up",
        PageDown: "Page Down",
        CapsLock: "Caps Lock",
    }),
);

// the gamepads (by their number) when they were last read
const GAMEPADS = new Map<number, GamepadReading>();
let GAMEPADS_IGNORED = false; // since the last time they were read, so what's held isn't a new press
let WINDOW_BLURRED = false; // the window lost the focus (a page in a frame can start without it, and still use gamepads)

const ALL_KEYBOARDS = new Set<Keyboard<string>>();
let listeners: AbortController | undefined;

// where the focus came from, so Enter and Space click a button that the player went to with the keyboard, but not one
// that was clicked (`:focus-visible` can't tell them apart: a clicked button matches it once a key is pressed)
let KEYBOARD_INPUT = false; // the last input was from the keyboard (not a pointer)
let KEYBOARD_FOCUSED: EventTarget | null = null; // the element that got the focus from the keyboard
let DIALOG_OPENER: { element: Element; keyboard: boolean } | null = null;
let REFOCUSING = false; // the window is getting the focus back (and its element too, but not from the keyboard)

// the elements that Enter and Space click (the form fields get all the keys already), but Space doesn't follow a link
// (it scrolls the page)
const CLICKED_BY_ENTER = "button, a[href], summary, [role='button']";
const CLICKED_BY_SPACE = "button, summary, [role='button']";

/**
 * Keyboard controls: name the game's actions and bind keys to them when the game starts, then the game code only asks
 * about the actions (`isHeld( 'left' )`), not about the keys.
 *
 * - The keys are `KeyboardEvent.code` values: the key's position on the keyboard (`KeyW`, `ArrowLeft`, `Space`,
 *   `Digit1`), named after a US keyboard. They're the same with any keyboard layout (`KeyW` is the key labeled Z on a
 *   French keyboard, where players expect it), and they don't change with `Shift` (so a key can't get stuck held).
 * - `wasPressed()`/`wasReleased()` are true for one update of the game loop, even when the key was pressed and released
 *   between two updates (a quick tap isn't lost). A key held down doesn't count as pressed again (no auto-repeat).
 * - The keys are let go when the window loses the focus (their `keyup` goes to another window), when the game loop
 *   pauses, and when `Cmd` is released (on macOS, the browsers don't send the other keys' `keyup` while it's held).
 *   Keys pressed while the loop is paused don't count as pressed when it resumes.
 * - Keys typed in a form field (an `<input>`, `<textarea>`, `<select>` or an editable element) are ignored. So are the
 *   keys that go to a `<dialog>`, and all of them while a modal one is open, so Enter and Space click its buttons and
 *   Escape closes it (like with the utilities' `Dialog`, which moves the focus to its buttons). Enter and Space also
 *   click a button that the player went to with the keyboard (and Enter follows a link), but not one that was
 *   clicked: it keeps the focus, and the game still gets them. Take the focus away from a button that starts the
 *   game (hide the menu, or call its `blur()`), or they keep clicking it.
 * - The bound keys don't do their default browser action (the arrows and space scroll the page), see `preventDefault`.
 *   With `Ctrl`, `Cmd` or `Alt` held they do, so the browser's shortcuts keep working (`Cmd + R` reloads the page).
 *
 * The buttons and the sticks of a gamepad are bound like keys (`GamepadA`, `GamepadLeft`, `GamepadLeftStickUp`, see
 * `GamepadCode`), and follow the same rules. They're read on every animation frame, or on each `Game.step()`. Any
 * gamepad with the browsers' standard layout works, or only the one given with the `gamepad` option.
 *
 * The action names are checked by TypeScript (`isHeld( 'lefft' )` doesn't compile). Several objects can be used at
 * the same time (a player on WASD, another one on the arrows).
 *
 * Basic Usage:
 *
 *     const controls = new Game.Keyboard({
 *         left: [ 'ArrowLeft', 'KeyA' ],
 *         right: [ 'ArrowRight', 'KeyD' ],
 *         fire: 'Space',
 *     });
 *
 *     Game.addToGameLoop( function( deltaTime ) {
 *         if ( controls.isHeld( 'left' ) ) {
 *             player.x -= 100 * deltaTime;
 *         }
 *
 *         if ( controls.wasPressed( 'fire' ) ) {
 *             player.fire();
 *         }
 *     });
 *
 *     controls.setKeys( 'fire', [ 'Space', 'Enter' ] ); // change the keys (an options screen, for example)
 */
export class Keyboard<Action extends string> {
    /**
     * Load the player's layout for getKeyLabel(). Call again to refresh a help screen.
     * Returns false and uses the default labels if the browser cannot supply a layout.
     * A slower request never overwrites a newer one.
     */
    static async loadLayout(): Promise<boolean> {
        const request = ++layoutRequest;
        let result: KeyLayout | undefined;
        try {
            if (typeof navigator !== "undefined") {
                const keyboard = (
                    navigator as Navigator & {
                        keyboard?: { getLayoutMap(): Promise<KeyLayout> };
                    }
                ).keyboard;
                result = await keyboard?.getLayoutMap();
            }
        } catch {
            // Some browsers expose the API but deny access inside an iframe.
        }
        if (request !== layoutRequest) return false;
        layout = result;
        return !!layout;
    }

    /**
     * Display a physical key without changing the binding. Uses US labels until
     * loadLayout() succeeds. Pass translations by code, e.g. { Space: "Espace" }.
     */
    static getKeyLabel(
        code: KeyboardKey,
        translations?: Readonly<Record<string, string>>,
    ): string {
        if (
            translations &&
            Object.prototype.hasOwnProperty.call(translations, code)
        ) {
            return translations[code];
        }
        const label = layout?.get(code);
        if (label?.trim()) {
            if (code.startsWith("Digit")) return label;
            const upper = label.toUpperCase();
            return upper.length === 1 ? upper : label;
        }
        if (/^Key[A-Z]$/.test(code)) return code.slice(3);
        if (/^Digit[0-9]$/.test(code)) return code.slice(5);
        if (/^Numpad[0-9]$/.test(code)) return "Num " + code.slice(6);
        return keyNames.get(code) ?? code;
    }

    protected _bindings: Map<Action, string[]>;
    protected _prevent_default: boolean;
    private readonly _release_on_disconnect: boolean;
    /** @internal */
    readonly _freshKeys?: KeyState;

    /**
     * The only gamepad it listens to (its `Gamepad.index`), `null` for none of them, or `undefined` for all of them.
     * Change it when a player joins. What the new one is already holding counts as held, but not as pressed.
     */
    gamepad: number | null | undefined;

    /**
     * @param actions The keys of each action (`KeyboardEvent.code` values, or a gamepad's buttons).
     * @param options `preventDefault` (default `true`): the bound keys don't do their default browser action.
     * `gamepad`: the number of the only gamepad to listen to, or `null` for none of them.
     * `requireFreshPress`: ignore keyboard holds and auto-repeats carried over from before a reset.
     * `releaseOnDisconnect`: set to false if a release plays a move that disconnecting shouldn't trigger.
     */
    constructor(
        actions: Record<Action, KeyboardKeys>,
        options?: KeyboardOptions,
    ) {
        this._bindings = new Map();
        this._prevent_default = options?.preventDefault ?? true;
        this.gamepad = options?.gamepad;
        this._release_on_disconnect = options?.releaseOnDisconnect ?? true;
        if (options?.requireFreshPress) this._freshKeys = new KeyState();

        for (const action of Object.keys(actions) as Action[]) {
            this.setKeys(action, actions[action]);
        }

        ALL_KEYBOARDS.add(this);
        // Record what was already held when controls returned. A press between
        // now and the next animation frame belongs to the new controls.
        if (ALL_KEYBOARDS.size === 1 && GAMEPADS_IGNORED) _readGamepads();
        listen();
    }

    /**
     * If any of the keys of the action is held down.
     */
    isHeld(action: Action) {
        if (this._some(action, (this._freshKeys ?? SHARED).held)) return true;
        const bound = this._bindings.get(action);
        return this._readings().some(({ held }) =>
            bound?.some((code) => held.has(code)),
        );
    }

    /**
     * If any of the keys of the action was pressed since the last update (it can be released already).
     */
    wasPressed(action: Action) {
        const keys = this._freshKeys ?? SHARED;
        return (
            this._some(action, keys.pressed) ||
            keys.presses.some(
                (press) =>
                    press.pad !== undefined && this._triggers(action, press),
            )
        );
    }

    /**
     * If any of the keys of the action was released since the last update.
     */
    wasReleased(action: Action) {
        const keys = this._freshKeys ?? SHARED;
        return (
            this._some(action, keys.released) ||
            keys.releases.some(
                (release) =>
                    release.pad !== undefined &&
                    this._triggers(action, release),
            )
        );
    }

    /**
     * The actions pressed since the last update, in the order of the presses, once per press (a key pressed twice is
     * there twice). For games where every press is an action (a move in a turn-based game), so the presses within one
     * update (a slow device, a stalled frame) aren't lost or reordered, which `wasPressed()` can't tell.
     *
     *     for ( const action of controls.getPresses() ) {
     *         move( action );
     *     }
     */
    getPresses(): Action[] {
        return (this._freshKeys ?? SHARED).presses.flatMap((press) =>
            this._actionsOf(press),
        );
    }

    /**
     * The actions released since the last update, once per release in the order received.
     * Releasing two keys for the same action returns it twice, even if both were held together.
     */
    getReleases(): Action[] {
        return (this._freshKeys ?? SHARED).releases.flatMap((release) =>
            this._actionsOf(release),
        );
    }

    /**
     * Change the keys of an action.
     *
     * @param keys One key, or several (`KeyboardEvent.code` values).
     */
    setKeys(action: Action, keys: KeyboardKeys) {
        this._bindings.set(
            action,
            typeof keys === "string" ? [keys] : [...keys],
        );
    }

    /**
     * The keys of an action (to show them in the game's help, for example).
     */
    getKeys(action: Action): string[] {
        return [...(this._bindings.get(action) ?? [])];
    }

    /**
     * Tells if a key is bound to any of the actions.
     */
    hasKey(code: string) {
        for (const keys of this._bindings.values()) {
            if (keys.includes(code)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Stop using this object: its keys aren't kept from their default browser action anymore.
     */
    destroy() {
        this._freshKeys?.clear();
        ALL_KEYBOARDS.delete(this);
    }

    /** Whether the set contains any key bound to the action. */
    protected _some(action: Action, keys: Set<string>) {
        return (
            this._bindings.get(action)?.some((code) => keys.has(code)) ?? false
        );
    }

    /** @internal */
    protected _triggers(action: Action, { code, pad, disconnected }: Change) {
        if (disconnected && !this._release_on_disconnect) return false;
        const listening =
            pad === undefined ||
            this.gamepad === undefined ||
            this.gamepad === pad;

        return listening && !!this._bindings.get(action)?.includes(code);
    }

    /** @internal */
    protected _actionsOf(change: Change) {
        // Apply a subclass's keyboard matching to this one press or release.
        const keys =
            change.pad === undefined ? new Set([change.code]) : undefined;
        return [...this._bindings.keys()].filter((action) =>
            keys ? this._some(action, keys) : this._triggers(action, change),
        );
    }

    /**
     * What the gamepads it listens to are doing.
     * @internal
     */
    protected _readings() {
        return [...GAMEPADS]
            .filter(
                ([index]) =>
                    this.gamepad === undefined || this.gamepad === index,
            )
            .map(([, reading]) => reading);
    }

    /**
     * If the default browser action of a key should be prevented (when it's bound to an action of this object).
     * @internal
     */
    _preventsDefault(code: string) {
        return this._prevent_default && this.hasKey(code);
    }
}

/** Keyboard and gamepad bindings, and on-screen buttons, sharing the same game actions. */
export class Input<Action extends string> extends Keyboard<Action> {
    private readonly buttons = new Map<HTMLElement, () => void>();
    private readonly pointers = new Map<
        number,
        { button: HTMLElement; action: Action }
    >();
    private readonly presses: Action[] = [];
    private readonly releases: Action[] = [];
    private readonly buffer = new InputBuffer<Action>();
    private _last_gamepad: number | undefined;

    /**
     * The gamepad of the last press (its `Gamepad.index`), or `undefined` if it wasn't from a gamepad. To let players
     * join, listen to all the gamepads, and give the one that was pressed to the next player's `gamepad`.
     */
    get lastGamepad() {
        return this._last_gamepad;
    }

    /** Whether the last press was from a gamepad, to show its buttons in the game's help instead of the keys. */
    get usesGamepad() {
        return this._last_gamepad !== undefined;
    }

    /**
     * How far a gamepad's stick is pushed: `x` to the right and `y` down, from -1 to 1 (and never more than 1 away from
     * the middle). To move in 8 directions, bind the stick's directions to actions instead (`GamepadLeftStickUp`).
     */
    getStick(stick: GamepadStick) {
        let position = { x: 0, y: 0 };

        for (const { sticks } of this._readings()) {
            const { x, y } = sticks[stick];

            if (Math.hypot(x, y) > Math.hypot(position.x, position.y)) {
                position = { x, y };
            }
        }

        return position;
    }

    /**
     * Make the gamepad vibrate, if the last press was from one (and it can).
     *
     * @param seconds For how long.
     * @param strength From 0 to 1.
     */
    vibrate(seconds: number, strength = 1) {
        if (this._last_gamepad !== undefined) {
            vibrateGamepad(this._last_gamepad, seconds, strength);
        }
    }

    /** Check a press from a recent update without consuming it. */
    wasPressedWithin(action: Action, seconds: number) {
        return this.buffer.wasPressedWithin(action, seconds);
    }

    /** Consume the most recent buffered press once (default 0.15 seconds). */
    consumePress(action: Action, seconds?: number) {
        return this.buffer.consumePress(action, seconds);
    }

    /** Bind a button until the returned cleanup function or destroy() is called. */
    bindButton(action: Action, button: HTMLElement) {
        this.buttons.get(button)?.();
        const down = (event: PointerEvent) => {
            if (event.button !== 0 || button.matches(":disabled")) return;
            button.setPointerCapture?.(event.pointerId);
            this.pointers.set(event.pointerId, { button, action });
            this._last_gamepad = undefined;
            if (!SEEN.has(event)) this.press(action);
        };
        const up = (event: PointerEvent) => {
            if (this.pointers.get(event.pointerId)?.button !== button) return;
            this.pointers.delete(event.pointerId);
            this.releases.push(action);
        };
        const click = (event: MouseEvent) => {
            // Keyboard and assistive technology clicks have no preceding pointerdown.
            if (event.detail !== 0 || SEEN.has(event)) return;
            this.press(action);
            this.releases.push(action);
        };
        const endings = [
            "pointerup",
            "pointercancel",
            "lostpointercapture",
        ] as const;
        button.addEventListener("pointerdown", down);
        for (const event of endings) button.addEventListener(event, up);
        button.addEventListener("click", click);
        const unbind = () => {
            if (this.buttons.get(button) !== unbind) return;
            this.buttons.delete(button);
            button.removeEventListener("pointerdown", down);
            for (const event of endings) button.removeEventListener(event, up);
            button.removeEventListener("click", click);
            for (const [id, pointer] of this.pointers) {
                if (pointer.button === button) this.pointers.delete(id);
            }
        };
        this.buttons.set(button, unbind);
        return unbind;
    }

    override isHeld(action: Action) {
        if (super.isHeld(action)) return true;
        for (const pointer of this.pointers.values()) {
            if (pointer.action === action) return true;
        }
        return false;
    }

    override wasPressed(action: Action) {
        return this.presses.includes(action);
    }

    override wasReleased(action: Action) {
        return this.releases.includes(action);
    }

    override getPresses() {
        return [...this.presses];
    }

    /** An ordered copy, including releases of bound on-screen buttons. */
    override getReleases() {
        return [...this.releases];
    }

    /** Drop pending presses, releases and button holds. With requireFreshPress, also forget this input's keyboard holds. */
    clear() {
        this._freshKeys?.clear();
        this.pointers.clear();
        this.buffer.clear();
        this._endStep();
    }

    override destroy() {
        for (const unbind of this.buttons.values()) unbind();
        this.clear();
        super.destroy();
    }

    /** @internal */
    _pressKey(change: Change) {
        for (const action of this._actionsOf(change)) {
            this._last_gamepad = change.pad;
            this.press(action);
        }
    }

    /** @internal */
    _releaseKey(change: Change) {
        this.releases.push(...this._actionsOf(change));
    }

    private press(action: Action) {
        this.presses.push(action);
        this.buffer.press(action);
    }

    /** @internal */
    _dropPresses() {
        this.buffer.clear();
        this._endStep();
    }

    /** @internal */
    _endStep(deltaTime = 0) {
        this.buffer.advance(deltaTime);
        this.presses.length = 0;
        this.releases.length = 0;
    }
}

/**
 * Start listening to the keyboard (once, when the first `Keyboard` object is created).
 */
function listen() {
    if (listeners) return;
    listeners = new AbortController();
    const { signal } = listeners;
    const capture = { capture: true, signal };

    window.addEventListener("keydown", onKeyDown, { signal });
    // Track releases before a control can stop propagation. Leave default actions to the bubbling phase.
    window.addEventListener("keyup", captureRelease, capture);
    window.addEventListener("keyup", onKeyUp, { signal });
    window.addEventListener("blur", onWindowBlur, { signal });

    // in the capture phase, so it's known before the page's listeners can stop the event
    window.addEventListener("keydown", onAnyKeyDown, capture);
    window.addEventListener("pointerdown", onPointerDown, capture);
    window.addEventListener("focusin", onFocusIn, { signal });
    window.addEventListener("focus", onWindowFocus, { signal });

    // The key that led to a scene is still down, and it can be past these new listeners already.
    for (const event of currentEvents()) {
        if (
            event.type === "keydown" &&
            SEEN.has(event) &&
            event.eventPhase !== Event.NONE
        ) {
            onKeyDown(event as KeyboardEvent);
        }
    }
}

function inDialog(target: EventTarget | null) {
    return target instanceof Element && target.closest("dialog") !== null;
}

function onAnyKeyDown(event: KeyboardEvent) {
    // A new interaction outside a dialog is no longer part of focus restoration.
    if (DIALOG_OPENER && !inDialog(event.target)) {
        DIALOG_OPENER = null;
    }
    // Not a shortcut (like `Cmd + Tab` to another window). `Option + Tab` counts as well: it's how the players reach a
    // button in Safari, where Tab alone skips them.
    if (
        !event.metaKey &&
        !event.ctrlKey &&
        (!event.altKey || event.code === "Tab")
    ) {
        KEYBOARD_INPUT = true;
    }
}

function onPointerDown(event: PointerEvent) {
    if (DIALOG_OPENER && !inDialog(event.target)) {
        DIALOG_OPENER = null;
    }
    KEYBOARD_INPUT = false;
    // a button that was reached with the keyboard and then clicked keeps the focus, but it was clicked
    KEYBOARD_FOCUSED = null;
}

function onFocusIn(event: FocusEvent) {
    const target = event.target;
    const from = event.relatedTarget; // the element that had the focus

    // the element that had the focus before the window lost it gets it back, the same way it got it
    if (REFOCUSING) {
        return;
    }

    // Remember the original opener across transitions between dialogs.
    if (inDialog(target)) {
        if (from instanceof Element && !inDialog(from)) {
            DIALOG_OPENER = {
                element: from,
                keyboard: from === KEYBOARD_FOCUSED,
            };
        }
        return;
    }

    // A browser restores focus from a closed dialog. Utilities.Dialog can also
    // restore it after removing the last dialog, leaving no relatedTarget.
    const opener = DIALOG_OPENER;
    DIALOG_OPENER = null;
    const closed =
        from instanceof Element && from.closest("dialog:not([open])") !== null;
    if (opener && target === opener.element && (from === null || closed)) {
        KEYBOARD_FOCUSED = opener.keyboard ? target : null;
        return;
    }
    if (!opener && closed) {
        return;
    }

    KEYBOARD_FOCUSED = KEYBOARD_INPUT ? target : null;
}

function onWindowBlur() {
    WINDOW_BLURRED = true;
    clearKeys();
}

function onWindowFocus() {
    WINDOW_BLURRED = false;
    // the window's `focus` comes right before its element's `focusin`, in the same task
    REFOCUSING = true;
    setTimeout(() => {
        REFOCUSING = false;
    });
}

function onKeyDown(event: KeyboardEvent) {
    // some virtual keyboards don't give a `code`
    if (!event.code || event.code === "Unidentified" || !isForTheGame(event)) {
        return;
    }

    preventDefault(event);

    if (event.repeat && SHARED.held.has(event.code)) return;
    REPORTED_KEYS.set(event.code, event.key.toLowerCase());
    // A late repeat restores only the shared hold. Each controller decides whether a real press is new.
    if (event.repeat) SHARED.held.add(event.code);
    else press({ code: event.code }, event);
}

function press(change: Change, event?: KeyboardEvent) {
    const sharedPress = SHARED.press(change, event);
    for (const keyboard of ALL_KEYBOARDS) {
        const pressed =
            keyboard._freshKeys?.press(change, event) ?? sharedPress;
        if (pressed && keyboard instanceof Input) keyboard._pressKey(change);
    }
}

function release(change: Change) {
    if (change.pad === undefined && !REPORTED_KEYS.delete(change.code)) return;
    const sharedRelease = SHARED.release(change);
    for (const keyboard of ALL_KEYBOARDS) {
        const released = keyboard._freshKeys?.release(change) ?? sharedRelease;
        if (released && keyboard instanceof Input) keyboard._releaseKey(change);
    }
}

function captureRelease(event: KeyboardEvent) {
    // A held key is still let go when focus moves to a form field or dialog.
    if (event.code && event.code !== "Unidentified") {
        release({ code: event.code });
    } else if (event.key && event.key !== "Unidentified") {
        // Use the label from keydown so this also works on non-US layouts.
        const key = event.key.toLowerCase();
        for (const [code, label] of REPORTED_KEYS) {
            if (label === key) release({ code });
        }
    }

    // macOS can swallow other releases while Cmd is held.
    if (
        event.code === "MetaLeft" ||
        event.code === "MetaRight" ||
        event.key === "Meta"
    ) {
        for (const code of SHARED.held) release({ code });
    }
}

function onKeyUp(event: KeyboardEvent) {
    if (isForTheGame(event)) {
        preventDefault(event);
    }
}

function preventDefault(event: KeyboardEvent) {
    // keep the browser's shortcuts (ctrl/cmd + R to reload, alt + left to go back)
    if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
    }

    for (const keyboard of ALL_KEYBOARDS) {
        if (keyboard._preventsDefault(event.code)) {
            event.preventDefault();
            return;
        }
    }
}

/**
 * If the key is for the game. It isn't when it goes to a form field (what's typed there isn't for the game) or to a
 * dialog (Enter and Space click its buttons, Escape closes it), or while a modal dialog is open (the page behind it
 * is inert, wherever the focus is). Nor is Enter or Space on a button that the player went to with the keyboard (or
 * Enter on a link).
 */
function isForTheGame(event: KeyboardEvent) {
    const target = event.target;

    if (
        target instanceof HTMLElement &&
        (target instanceof HTMLInputElement ||
            target instanceof HTMLTextAreaElement ||
            target instanceof HTMLSelectElement ||
            target.isContentEditable ||
            inDialog(target) ||
            (target === KEYBOARD_FOCUSED &&
                ((event.key === "Enter" && target.matches(CLICKED_BY_ENTER)) ||
                    (event.key === " " && target.matches(CLICKED_BY_SPACE)))))
    ) {
        return false;
    }

    return !isModalDialogOpen();
}

/**
 * Read what the gamepads are doing (there are no events for their buttons). Called by the game loop on every animation
 * frame, even when it's not time for an update yet, so a quick tap isn't lost.
 * @internal
 */
export function _readGamepads() {
    if (ALL_KEYBOARDS.size === 0) {
        ignoreGamepads(); // by the time there are controls again, what was held here may have been let go
        return;
    }

    const pads = connectedGamepads();

    for (const [index, { held }] of GAMEPADS) {
        if (!pads.some((pad) => pad.index === index)) {
            GAMEPADS.delete(index);
            for (const code of held)
                release({ code, pad: index, disconnected: true });
        }
    }

    if (pads.length === 0) {
        GAMEPADS_IGNORED = false; // the browsers show a gamepad once a button is pressed, and that press counts
        return;
    }

    // the same as with the keys
    if (WINDOW_BLURRED || isModalDialogOpen()) {
        ignoreGamepads();
        return;
    }

    for (const pad of pads) {
        const before = GAMEPADS.get(pad.index)?.held;
        const reading = readGamepad(pad, before);
        GAMEPADS.set(pad.index, reading);

        for (const code of reading.held) {
            if (before?.has(code) || GAMEPADS_IGNORED) continue;
            // it isn't the pointer, so Enter and Space click a button that the game focuses for the gamepad
            KEYBOARD_INPUT = true;
            press({ code, pad: pad.index });
        }

        for (const code of before ?? []) {
            if (!reading.held.has(code)) {
                release({ code, pad: pad.index });
            }
        }
    }

    GAMEPADS_IGNORED = false;
}

/**
 * Let go of the gamepads' buttons. The ones still held when they're read again are held, but not pressed again.
 */
function ignoreGamepads() {
    GAMEPADS.clear();
    GAMEPADS_IGNORED = true;
}

// Discard pending input while preserving the shared physical holds on resume.
function resetControls() {
    for (const keyboard of ALL_KEYBOARDS) {
        if (keyboard instanceof Input) keyboard.clear();
        else keyboard._freshKeys?.clear();
    }
    SHARED.clearChanges();
}

/** Drop controls when the window loses focus or a modal message takes over. @internal */
export function clearKeys() {
    resetControls();
    SHARED.held.clear();
    REPORTED_KEYS.clear();
    ignoreGamepads();
}

/** Stop tracking input on the host page when the game is unmounted. @internal */
export function _stopListening() {
    listeners?.abort();
    listeners = undefined;
}

/**
 * Let go of all the keys, and forget the `Keyboard` objects and how the focus moved (for tests, see `resetGame()` in
 * `@drk4/game-engine/testing`).
 * @internal
 */
export function _reset() {
    const cleanup = new Cleanup();
    for (const keyboard of ALL_KEYBOARDS) {
        cleanup.attempt(() => keyboard.destroy());
    }
    ALL_KEYBOARDS.clear(); // a subclass may have thrown before calling super.destroy()
    layoutRequest++;
    layout = undefined;
    clearKeys();
    GAMEPADS_IGNORED = false;
    WINDOW_BLURRED = false;
    KEYBOARD_INPUT = false;
    KEYBOARD_FOCUSED = null;
    DIALOG_OPENER = null;
    REFOCUSING = false;
    SEEN = new WeakSet();
    cleanup.finish();
}

/**
 * Called by the game loop at the end of each update (the presses/releases were seen by that update).
 * @internal
 */
export function _endUpdate(deltaTime = 0) {
    for (const keyboard of ALL_KEYBOARDS) {
        keyboard._freshKeys?.clearChanges();
        if (keyboard instanceof Input) keyboard._endStep(deltaTime);
    }
    SHARED.clearChanges();
}

/**
 * Called when the game goes to another scene: the presses so far were for the one before. What's held stays held.
 *
 * @param events The browser events that are being dispatched. They can still be on their way to the keyboards.
 * @internal
 */
export function _dropPresses(events: WeakSet<Event>) {
    SEEN = events;
    _endUpdate();

    for (const keyboard of ALL_KEYBOARDS) {
        if (keyboard instanceof Input) keyboard._dropPresses();
    }
}

/**
 * Called when the game loop pauses (let go of the keys).
 * @internal
 */
export function _onLoopPause() {
    clearKeys();
}

/**
 * Called when the game loop resumes (the keys pressed while it was paused don't count as pressed).
 * @internal
 */
export function _onLoopResume() {
    resetControls();
}
