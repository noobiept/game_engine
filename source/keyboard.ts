import {
    connectedGamepads,
    type GamepadCode,
    type GamepadReading,
    type GamepadStick,
    readGamepad,
    vibrateGamepad,
} from "./gamepad.js";
import { InputBuffer } from "./input_buffer.js";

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
}

export interface KeyboardOptions {
    gamepad?: number | null; // only listen to this gamepad (its `Gamepad.index`, from 0), or to none of them (`null`), for a game with several players (default: all of them)
    preventDefault?: boolean; // the bound keys don't do their default browser action, like scrolling the page with the arrows or space (default `true`)
}

// the state of the keys (by `KeyboardEvent.code`), shared by all the `Keyboard` objects
const HELD = new Set<string>();
const PRESSED = new Set<string>();
const RELEASED = new Set<string>();
const PRESSES: Change[] = []; // every press since the last update, in order (a key pressed twice is there twice)

// the gamepads (by their number) when they were last read
const GAMEPADS = new Map<number, GamepadReading>();
const GAMEPAD_RELEASES: Change[] = [];
let GAMEPADS_IGNORED = false; // since the last time they were read, so what's held isn't a new press
let WINDOW_BLURRED = false; // the window lost the focus (a page in a frame can start without it, and still use gamepads)

const ALL_KEYBOARDS = new Set<Keyboard<string>>();
let LISTENING = false;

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
    protected _bindings: Map<Action, string[]>;
    protected _prevent_default: boolean;

    /**
     * The only gamepad it listens to (its `Gamepad.index`), `null` for none of them, or `undefined` for all of them.
     * Change it when a player joins. What the new one is already holding counts as held, but not as pressed.
     */
    gamepad: number | null | undefined;

    /**
     * @param actions The keys of each action (`KeyboardEvent.code` values, or a gamepad's buttons).
     * @param options `preventDefault` (default `true`): the bound keys don't do their default browser action.
     * `gamepad`: the number of the only gamepad to listen to, or `null` for none of them.
     */
    constructor(
        actions: Record<Action, KeyboardKeys>,
        options?: KeyboardOptions,
    ) {
        this._bindings = new Map();
        this._prevent_default = options?.preventDefault ?? true;
        this.gamepad = options?.gamepad;

        for (const action of Object.keys(actions) as Action[]) {
            this.setKeys(action, actions[action]);
        }

        ALL_KEYBOARDS.add(this);
        listen();
    }

    /**
     * If any of the keys of the action is held down.
     */
    isHeld(action: Action) {
        if (this._some(action, HELD)) return true;
        const bound = this._bindings.get(action);
        return this._readings().some(({ held }) =>
            bound?.some((code) => held.has(code)),
        );
    }

    /**
     * If any of the keys of the action was pressed since the last update (it can be released already).
     */
    wasPressed(action: Action) {
        return (
            this._some(action, PRESSED) ||
            PRESSES.some(
                (press) =>
                    press.pad !== undefined && this._triggers(action, press),
            )
        );
    }

    /**
     * If any of the keys of the action was released since the last update.
     */
    wasReleased(action: Action) {
        return (
            this._some(action, RELEASED) ||
            GAMEPAD_RELEASES.some((release) => this._triggers(action, release))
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
        return PRESSES.flatMap((press) => this._actionsOf(press));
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
        ALL_KEYBOARDS.delete(this);
    }

    /** Whether the set contains any key bound to the action. */
    protected _some(action: Action, keys: Set<string>) {
        return (
            this._bindings.get(action)?.some((code) => keys.has(code)) ?? false
        );
    }

    /** @internal */
    protected _triggers(action: Action, { code, pad }: Change) {
        const listening =
            pad === undefined ||
            this.gamepad === undefined ||
            this.gamepad === pad;

        return listening && !!this._bindings.get(action)?.includes(code);
    }

    /** @internal */
    protected _actionsOf(change: Change) {
        return [...this._bindings.keys()].filter((action) =>
            this._triggers(action, change),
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
    private readonly releases = new Set<Action>();

    /** Bind a button until the returned cleanup function or destroy() is called. */
    bindButton(action: Action, button: HTMLElement) {
        this.buttons.get(button)?.();
        const down = (event: PointerEvent) => {
            if (event.button !== 0 || button.matches(":disabled")) return;
            button.setPointerCapture?.(event.pointerId);
            this.pointers.set(event.pointerId, { button, action });
            this._last_gamepad = undefined;
            this.press(action);
        };
        const up = (event: PointerEvent) => {
            if (this.pointers.get(event.pointerId)?.button !== button) return;
            this.pointers.delete(event.pointerId);
            this.releases.add(action);
        };
        const click = (event: MouseEvent) => {
            // Keyboard and assistive technology clicks have no preceding pointerdown.
            if (event.detail !== 0) return;
            this.press(action);
            this.releases.add(action);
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
        return this.releases.has(action) || super.wasReleased(action);
    }

    override getPresses() {
        return [...this.presses];
    }

    /** Drop pending presses and button holds on a menu transition. Physical keys remain held until released. */
    clear() {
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

    private press(action: Action) {
        this.presses.push(action);
        this.buffer.press(action);
    }

    /** @internal */
    _endStep(deltaTime = 0) {
        this.buffer.advance(deltaTime);
        this.presses.length = 0;
        this.releases.clear();
    }
}

/**
 * Start listening to the keyboard (once, when the first `Keyboard` object is created).
 */
function listen() {
    if (LISTENING) {
        return;
    }

    LISTENING = true;

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);

    // in the capture phase, so it's known before the page's listeners can stop the event
    window.addEventListener("keydown", onAnyKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("focusin", onFocusIn);
    window.addEventListener("focus", onWindowFocus);
}

function inDialog(target: EventTarget | null) {
    return target instanceof Element && target.closest("dialog") !== null;
}

function onAnyKeyDown(event: KeyboardEvent) {
    // A new interaction outside a dialog is no longer part of focus restoration.
    if (DIALOG_OPENER && !inDialog(event.target)) {
        DIALOG_OPENER = null;
    }
    // not a shortcut (like `Cmd + Tab` to another window)
    if (!event.metaKey && !event.altKey && !event.ctrlKey) {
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
    if (!event.code || !isForTheGame(event)) {
        return;
    }

    preventDefault(event);

    if (HELD.has(event.code)) {
        return;
    }

    HELD.add(event.code);

    // an auto-repeat only brings back a key that was let go while held (see `onKeyUp()`), it isn't a new press
    if (!event.repeat) {
        PRESSED.add(event.code);
        press({ code: event.code });
    }
}

function press(change: Change) {
    PRESSES.push(change);
    for (const keyboard of ALL_KEYBOARDS) {
        if (keyboard instanceof Input) keyboard._pressKey(change);
    }
}

function onKeyUp(event: KeyboardEvent) {
    // a key held before the focus went to a form field (or a dialog opened) is still let go
    if (HELD.delete(event.code)) {
        RELEASED.add(event.code);
    }

    // on macOS, the browsers don't send the `keyup` of the other keys while `cmd` is held, so let go of all of them
    // (one that is still held comes back with its auto-repeat)
    if (event.code === "MetaLeft" || event.code === "MetaRight") {
        for (const code of HELD) {
            RELEASED.add(code);
        }

        HELD.clear();
    }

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

function isModalDialogOpen() {
    for (const dialog of document.querySelectorAll("dialog[open]")) {
        // the `:modal` selector is from Chrome 105, Firefox 103 and Safari 15.6, it throws in the browsers before
        // them (where only the keys that go to the dialog are left to it)
        try {
            if (dialog.matches(":modal")) {
                return true;
            }
        } catch {
            return false;
        }
    }

    return false;
}

/**
 * Read what the gamepads are doing (there are no events for their buttons). Called by the game loop on every animation
 * frame, even when it's not time for an update yet, so a quick tap isn't lost.
 * @internal
 */
export function _readGamepads() {
    if (ALL_KEYBOARDS.size === 0) {
        return;
    }

    const pads = connectedGamepads();

    for (const [index, { held }] of GAMEPADS) {
        if (!pads.some((pad) => pad.index === index)) {
            GAMEPADS.delete(index);
            for (const code of held)
                GAMEPAD_RELEASES.push({ code, pad: index });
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
                GAMEPAD_RELEASES.push({ code, pad: pad.index });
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

function clearChanges() {
    PRESSED.clear();
    RELEASED.clear();
    PRESSES.length = 0;
    GAMEPAD_RELEASES.length = 0;
}

/**
 * Let go of all the keys.
 */
function clearKeys() {
    for (const keyboard of ALL_KEYBOARDS) {
        if (keyboard instanceof Input) keyboard.clear();
    }
    HELD.clear();
    ignoreGamepads();
    clearChanges();
}

/**
 * Let go of all the keys, and forget the `Keyboard` objects and how the focus moved (for tests, see `resetGame()` in
 * `@drk4/game-engine/testing`).
 * @internal
 */
export function _reset() {
    clearKeys();
    for (const keyboard of ALL_KEYBOARDS) keyboard.destroy();
    GAMEPADS_IGNORED = false;
    WINDOW_BLURRED = false;
    KEYBOARD_INPUT = false;
    KEYBOARD_FOCUSED = null;
    DIALOG_OPENER = null;
    REFOCUSING = false;
}

/**
 * Called by the game loop at the end of each update (the presses/releases were seen by that update).
 * @internal
 */
export function _endUpdate(deltaTime = 0) {
    for (const keyboard of ALL_KEYBOARDS) {
        if (keyboard instanceof Input) keyboard._endStep(deltaTime);
    }
    clearChanges();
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
    for (const keyboard of ALL_KEYBOARDS) {
        if (keyboard instanceof Input) keyboard.clear();
    }
    clearChanges();
}
