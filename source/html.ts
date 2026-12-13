/**
 * Basic Usage:
 *
 *     const menu = new Game.Html.HtmlContainer();
 *
 *     const button = new Game.Html.Button({
 *             value: 'click here',
 *             callback: function( button )
 *                 {
 *                 console.log( 'clicked!' );
 *                 }
 *         });
 *     menu.addChild( button );
 *
 *     document.body.appendChild( menu.container );
 *
 * The buttons are `<button>` elements (the player can go to them with `Tab` and click them with `Enter` and `Space`, and
 * screen readers announce them), and an inactive element (see `setActive()`) is disabled. The `preText` labels the
 * controls for screen readers (a `Boolean`, `MultipleOptions`, `Range` or `Text`), so give them one.
 *
 * Examples -- `game_menu`, `game_of_life`, `message`, `minesweeper`, `tower_defense`
 */

let PRE_TEXT_COUNT = 0; // to give each pre text its own id (the controls are labelled by it)

function normalizeChildren(args: (HtmlElement | HtmlElement[])[]) {
    if (args.length === 1 && args[0] instanceof Array) {
        return args[0];
    }

    return args as HtmlElement[];
}

export interface HtmlElementArgs {
    cssId?: string;
    cssClass?: string | string[];
    preText?: string;
}

/**
 * Generic html element, serves as base for the rest of the classes.
 */
export class HtmlElement {
    container: HTMLElement;
    protected _is_active: boolean;
    protected _pre_text: HTMLElement | null;
    protected _cleared: boolean; // `clear()` was called (the element can't be used anymore)

    constructor(args?: HtmlElementArgs) {
        const container = document.createElement("div");

        container.className = "Game-Element";

        this.container = container;
        this._is_active = true;
        this._pre_text = null;
        this._cleared = false;

        if (typeof args !== "undefined") {
            // add an optional id
            if (typeof args.cssId !== "undefined") {
                container.id = args.cssId;
            }

            const cssClass = args.cssClass;

            // add optional class/classes (a string can have several classes separated by spaces)
            if (typeof cssClass !== "undefined") {
                const names =
                    typeof cssClass === "string" ? [cssClass] : cssClass;

                for (const name of names) {
                    for (const token of name.split(/\s+/)) {
                        if (token !== "") {
                            container.classList.add(token);
                        }
                    }
                }
            }

            // add optional pre text
            if (typeof args.preText !== "undefined") {
                const preText = document.createElement("span");

                preText.className = "Game-preText";
                preText.id = `Game-preText-${++PRE_TEXT_COUNT}`;
                preText.textContent = args.preText;

                container.appendChild(preText);

                this._pre_text = preText;
            }
        }
    }

    /**
     * When the element is inactive, its events are disabled, so are its controls (buttons and inputs), and a
     * `.Game-inactive` css class is applied.
     *
     * @param yesNo Whether to set it active or not.
     */
    setActive(yesNo: boolean) {
        const container = this.container;

        // already in that state
        if (yesNo === this._is_active) {
            return;
        }

        if (yesNo === true) {
            this.addEvents();
            container.classList.remove("Game-inactive");
        } else {
            this.removeEvents();
            container.classList.add("Game-inactive");
        }

        this._is_active = yesNo;
        this._setDisabled(!yesNo);
    }

    /**
     * Check if the element is active or not currently.
     */
    isActive() {
        return this._is_active;
    }

    /**
     * Disable (or enable) the element's controls, when it's set inactive (or active).
     */
    protected _setDisabled(_disabled: boolean) {
        // implement this if needed
    }

    /**
     * Label a control with the pre text (when there's one), so screen readers name it after it.
     */
    protected _labelWithPreText(control: HTMLElement) {
        if (this._pre_text) {
            control.setAttribute("aria-labelledby", this._pre_text.id);
        }
    }

    /**
     * Activates the element's event handlers.
     */
    addEvents() {
        // implement this if needed
    }

    /**
     * Deactivate the element's event handlers.
     */
    removeEvents() {
        // implement this if needed
    }

    /**
     * Calls this to remove the element.
     */
    clear() {
        if (this._pre_text) {
            this._pre_text.remove();
            this._pre_text = null;
        }

        this.container.remove();
        this._cleared = true;
    }

    /**
     * Tells if the element was cleared (with `clear()`).
     */
    isCleared() {
        return this._cleared;
    }
}

export interface HtmlContainerArgs extends HtmlElementArgs {
    children?: HtmlElement | HtmlElement[];
}

/**
 * Container of the other html elements.
 */
export class HtmlContainer extends HtmlElement {
    protected _children: HtmlElement[];

    constructor(args?: HtmlContainerArgs) {
        super(args);

        this.container.classList.add("Game-Container");
        this._children = [];

        if (typeof args !== "undefined") {
            if (typeof args.children !== "undefined") {
                this.addChild(args.children);
            }
        }
    }

    /**
     *     addChild( element );
     *     addChild( element1, element2 );
     *     addChild( [ element1, element2 ] );
     *
     * @param children `HtmlElement` or `...HtmlElement` or `HtmlElement[]`.
     */
    addChild(children: HtmlElement | HtmlElement[]): void;
    addChild(...elements: HtmlElement[]): void;
    addChild(...args: (HtmlElement | HtmlElement[])[]) {
        const elements = normalizeChildren(args);

        const length = elements.length;

        for (let a = 0; a < length; a++) {
            const child = elements[a];

            // a cleared element can't be used anymore
            if (!child.isCleared()) {
                this._children.push(child);
                this.container.appendChild(child.container);
            }
        }
    }

    /**
     *     removeChild( element );
     *     removeChild( element1, element2 );
     *     removeChild( [ element1, element2 ] );
     *
     * @param children `HtmlElement` or `...HtmlElement` or `HtmlElement[]`.
     */
    removeChild(children: HtmlElement | HtmlElement[]): void;
    removeChild(...elements: HtmlElement[]): void;
    removeChild(...args: (HtmlElement | HtmlElement[])[]) {
        const elements = normalizeChildren(args);

        const length = elements.length;

        for (let a = 0; a < length; a++) {
            const child = elements[a];

            const index = this._children.indexOf(child);

            if (index >= 0) {
                this._children.splice(index, 1);
                child.clear();
            }
        }
    }

    /**
     * Remove all children of this container.
     */
    removeAllChildren() {
        for (let a = this._children.length - 1; a >= 0; a--) {
            this._children[a].clear();
        }

        this._children.length = 0;

        // there may be other children that are not classes from Game.Html.*, so we just remove the html normally
        while (this.container.lastChild) {
            this.container.removeChild(this.container.lastChild);
        }
    }

    /**
     * Removes the container, plus all of its children (can't use the container after this).
     */
    override clear() {
        this.removeAllChildren();
        super.clear();
    }
}

export interface ValueArgs extends HtmlElementArgs {
    value: any;
}

/**
 * Display a value.
 */
export class Value extends HtmlElement {
    protected value: any;
    element: HTMLElement;

    constructor(args: ValueArgs) {
        // set properties before this
        super(args);

        // .container only available after super()
        this.element = this._createElement();
        this.container.appendChild(this.element);
        this.container.classList.add("Game-Value");

        this.setValue(args.value);
    }

    /**
     * Create the element that shows the value (a `<span>`).
     */
    protected _createElement(): HTMLElement {
        return document.createElement("span");
    }

    /**
     * @param value New value to be displayed.
     */
    setValue(value: any) {
        if (value === this.value) {
            return;
        }

        this.value = value;
        this.element.textContent = String(value);
    }

    /**
     * @return The current value set.
     */
    getValue() {
        return this.value;
    }

    /**
     * Clear the object (don't use it after this).
     */
    override clear() {
        this.element.remove();
        this.value = null;

        super.clear();
    }
}

export interface ButtonArgs extends ValueArgs {
    callback?: (button: Button) => any;
    click_ref?: (event: MouseEvent) => any;
}

/**
 * An html button (a `<button>` element, with the value as its text).
 */
export class Button extends Value {
    declare element: HTMLButtonElement;
    protected click_ref: ((event: MouseEvent) => any) | null;

    constructor(args: ButtonArgs) {
        super(args);

        if (typeof args.click_ref === "undefined") {
            this.click_ref = (event: MouseEvent) => {
                if (args.callback) {
                    args.callback(this);
                }

                event.stopPropagation();
            };
        } else {
            this.click_ref = args.click_ref;
        }

        // .container only available after super()
        this.container.classList.add("Game-Button");
        this.addEvents();
    }

    /**
     * Create the element that shows the value: a `<button>`, so the player can go to it with `Tab` and click it with
     * `Enter` and `Space`, and screen readers announce it as a button.
     */
    protected override _createElement(): HTMLButtonElement {
        const button = document.createElement("button");

        button.type = "button";

        return button;
    }

    protected override _setDisabled(disabled: boolean) {
        this.element.disabled = disabled;
    }

    /**
     * Add the click event handler.
     */
    override addEvents() {
        if (this.click_ref) {
            this.container.addEventListener("click", this.click_ref);
        }
    }

    /**
     * Remove the click event handler.
     */
    override removeEvents() {
        if (this.click_ref) {
            this.container.removeEventListener("click", this.click_ref);
        }
    }

    /**
     * Clear the object (don't use it after this).
     */
    override clear() {
        this.removeEvents();
        this.click_ref = null;

        super.clear();
    }
}

export interface BooleanArgs extends ButtonArgs {
    value: boolean;
    onText?: string; // the text when the value is `true` (default `Boolean.texts.on`, 'On')
    offText?: string; // the text when the value is `false` (default `Boolean.texts.off`, 'Off')
}

/**
 * A boolean html button (possible values are 'On' or 'Off', or the game's `onText` and `offText`). It's a switch for
 * screen readers (`role="switch"`), named after its `preText`.
 *
 * To translate 'On' and 'Off' for all the buttons, change `Boolean.texts` before creating them:
 *
 *     Game.Html.Boolean.texts = { on: 'Ligado', off: 'Desligado' };
 */
export class Boolean extends Button {
    /**
     * The texts of the values, when a button doesn't have its own `onText` and `offText`.
     */
    static texts = { on: "On", off: "Off" };

    protected on_text?: string;
    protected off_text?: string;

    constructor(args: BooleanArgs) {
        super({
            ...args,
            click_ref: (event: MouseEvent) => {
                this.setValue(!this.value);

                if (args.callback) {
                    args.callback(this);
                }

                event.stopPropagation();
            },
        });

        // .container only available after super()
        this.on_text = args.onText;
        this.off_text = args.offText;
        this._showValue(); // with its own texts (`Value`'s constructor showed the value before they were set)
        this.element.setAttribute("role", "switch");
        this._labelWithPreText(this.element);
        this.container.classList.add("Game-Boolean");
        this.addEvents();
    }

    /**
     * @param value New value of the button. When the value is `true`, the display text is 'On' (or the `onText`), and
     * when the value is `false`, the display text will be 'Off' (or the `offText`).
     */
    override setValue(value: boolean) {
        if (value === this.value) {
            return;
        }

        this.value = value;
        this._showValue();
    }

    protected _showValue() {
        const isOn = this.value === true;

        this.element.textContent = isOn
            ? (this.on_text ?? Boolean.texts.on)
            : (this.off_text ?? Boolean.texts.off);
        this.element.setAttribute("aria-checked", String(isOn));
    }

    /**
     * @return The current value that is set.
     */
    override getValue() {
        return this.value;
    }
}

export interface TwoStateArgs extends ButtonArgs {
    value2: string;
    callback2?: (button: TwoState) => any;
}

/**
 * A button that has 2 states, each state with its own value and callback.
 */
export class TwoState extends Button {
    protected isValue1: boolean;

    constructor(args: TwoStateArgs) {
        super({
            ...args,
            click_ref: (event: MouseEvent) => {
                if (this.isValue1) {
                    this.element.textContent = args.value2;

                    if (args.callback) {
                        args.callback(this);
                    }
                } else {
                    this.element.textContent = String(args.value);

                    if (args.callback2) {
                        args.callback2(this);
                    }
                }

                this.isValue1 = !this.isValue1;
                event.stopPropagation();
            },
        });

        this.isValue1 = true;
        this.container.classList.add("Game-TwoState");
    }

    override getValue() {
        return this.element.textContent;
    }
}

export interface MultipleOptionsArgs extends HtmlElementArgs {
    options: string[];
    callback?: (
        button: MultipleOptions,
        position: number,
        htmlElement: HTMLElement,
    ) => any;
}

/**
 * Multiple options button. The options are `<button>` elements (the selected one is pressed, `aria-pressed`), in a
 * group named after the `preText`.
 */
export class MultipleOptions extends HtmlElement {
    protected elements: HTMLButtonElement[];
    protected click_ref: ((event: MouseEvent) => any) | null;
    protected selected: HTMLButtonElement | null;

    constructor(args: MultipleOptionsArgs) {
        super(args);

        this.click_ref = (event: MouseEvent) => {
            const element = event.currentTarget as HTMLButtonElement;

            if (element === this.selected) {
                return;
            }

            const position = this.elements.indexOf(element);

            this.select(position);

            if (args.callback) {
                args.callback(this, position, element);
            }
        };

        // .container only available after super()
        this.elements = [];

        const length = args.options.length;

        for (let a = 0; a < length; a++) {
            const option = document.createElement("button");

            option.type = "button";
            option.textContent = args.options[a];
            option.setAttribute("aria-pressed", "false");

            this.container.appendChild(option);
            this.elements.push(option);
        }

        this.container.classList.add("Game-Button");
        this.container.classList.add("Game-MultipleOptions");
        this.container.setAttribute("role", "group");
        this._labelWithPreText(this.container);
        this.selected = null;
        this.select(0);
        this.addEvents();
    }

    /**
     * Select the active option by position.
     *
     * @param position The position to select.
     */
    select(position: number) {
        const element = this.elements[position];

        if (!element || element === this.selected) {
            return;
        }

        if (this.selected) {
            this.selected.classList.remove("Game-selected");
            this.selected.setAttribute("aria-pressed", "false");
        }

        this.selected = element;
        element.classList.add("Game-selected");
        element.setAttribute("aria-pressed", "true");
    }

    /**
     * Get the string value of the currently selected option.
     */
    getValue() {
        return this.selected?.textContent ?? undefined;
    }

    protected override _setDisabled(disabled: boolean) {
        for (const element of this.elements) {
            element.disabled = disabled;
        }
    }

    /**
     * add the click event handler on the options.
     */
    override addEvents() {
        if (!this.click_ref) {
            return;
        }

        for (let a = this.elements.length - 1; a >= 0; a--) {
            this.elements[a].addEventListener("click", this.click_ref);
        }
    }

    /**
     * Remove the click event handlers from the options elements.
     */
    override removeEvents() {
        if (!this.click_ref) {
            return;
        }

        for (let a = this.elements.length - 1; a >= 0; a--) {
            this.elements[a].removeEventListener("click", this.click_ref);
        }
    }

    /**
     * Clear the object.
     */
    override clear() {
        this.removeEvents();
        this.click_ref = null;
        this.selected = null;

        for (let a = this.elements.length - 1; a >= 0; a--) {
            this.elements[a].remove();
        }

        this.elements.length = 0;

        super.clear();
    }
}

export interface RangeArgs extends HtmlElementArgs {
    min: number;
    max: number;
    value: number;
    step?: number;
    /** Called while the slider moves. The second argument is the live value, before the change is committed. */
    onInput?: (button: Range, value: number) => void;
    /** Called when the player commits a change. `getValue()` now returns the new value. */
    onChange?: (button: Range) => any;
}

/**
 * Number range control.
 */
export class Range extends HtmlElement {
    protected value: HTMLElement | null;
    protected input: HTMLInputElement | null;
    protected current_value = NaN; // so the first `setValue()` always updates the displayed value
    protected change_ref: ((event: Event) => any) | null;
    protected input_ref: ((event: Event) => any) | null;
    number_of_decimals: number;

    constructor(args: RangeArgs) {
        super(args);

        const step = args.step ?? 1;

        if (typeof args.step === "undefined") {
            this.number_of_decimals = 0;
        } else {
            // find the number of decimals cases
            const split = args.step.toString().split(".");

            if (split.length > 1) {
                this.number_of_decimals = split[1].length;
            } else {
                this.number_of_decimals = 0;
            }
        }

        this.change_ref = (event) => {
            const target = event.target as HTMLInputElement;

            this.setValue(parseFloat(target.value));

            if (args.onChange) {
                args.onChange(this);
            }
        };
        this.input_ref = (event) => {
            const target = event.target as HTMLInputElement;
            const value = parseFloat(target.value);

            if (this.value) {
                this.value.textContent = value.toFixed(this.number_of_decimals);
            }

            args.onInput?.(this, value);
        };

        // .container only available after super()
        this.input = document.createElement("input");
        this.input.type = "range";
        this.input.min = args.min.toString();
        this.input.max = args.max.toString();
        this.input.value = args.value.toString();
        this.input.step = step.toString();
        this._labelWithPreText(this.input);

        this.value = document.createElement("span");

        this.container.classList.add("Game-Range");
        this.container.appendChild(this.input);
        this.container.appendChild(this.value);

        this.setValue(args.value);
        this.addEvents();
    }

    /**
     * @param value New value to be set.
     */
    setValue(value: number) {
        if (value === this.current_value) {
            return;
        }

        const valueStr = value.toFixed(this.number_of_decimals);

        this.current_value = value;

        if (this.input) {
            this.input.value = valueStr;
        }
        if (this.value) {
            this.value.textContent = valueStr;
        }
    }

    /**
     * @return Current value that is set.
     */
    getValue() {
        return this.current_value;
    }

    protected override _setDisabled(disabled: boolean) {
        if (this.input) {
            this.input.disabled = disabled;
        }
    }

    /**
     * Add the relevant event handlers.
     */
    override addEvents() {
        if (this.input_ref && this.input) {
            this.input.addEventListener("input", this.input_ref);
        }

        if (this.change_ref && this.input) {
            this.input.addEventListener("change", this.change_ref);
        }
    }

    /**
     * Remove the event handlers.
     */
    override removeEvents() {
        if (this.input_ref && this.input) {
            this.input.removeEventListener("input", this.input_ref);
        }

        if (this.change_ref && this.input) {
            this.input.removeEventListener("change", this.change_ref);
        }
    }

    /**
     * Clear the object.
     */
    override clear() {
        this.removeEvents();
        this.change_ref = null;
        this.input_ref = null;

        if (this.value) {
            this.value.remove();
            this.value = null;
        }

        if (this.input) {
            this.input.remove();
            this.input = null;
        }

        super.clear();
    }
}

export interface TextArgs extends HtmlElementArgs {
    placeholder?: string; // placeholder text, that shows when the input has no text
    callback?: (button: Text) => any; // to be called when the 'enter' key is pressed (and the input is on focus), or through an optional button
    buttonText?: string; // adds a button next to the input (which will trigger the callback if clicked)
}

/**
 * Text input control.
 */
export class Text extends HtmlElement {
    protected input: HTMLInputElement | null;
    protected button: Button | null;
    protected key_ref: ((event: KeyboardEvent) => any) | null;

    constructor(args?: TextArgs) {
        super(args);

        this.button = null;
        this.key_ref = null;

        if (typeof args === "undefined") {
            args = {};
        }

        // .container only available after super()
        // add the input element
        const input = document.createElement("input");

        input.type = "text";

        if (typeof args.placeholder !== "undefined") {
            input.setAttribute("placeholder", args.placeholder);
        }

        this._labelWithPreText(input);
        this.container.appendChild(input);
        this.input = input;

        // setup the callback function
        if (typeof args.callback !== "undefined") {
            this.key_ref = (event: KeyboardEvent) => {
                // not the Enter that picks a word in an input method (for Chinese or Japanese, for example), which is
                // still composing on its `keydown` (or has the `keyCode` 229, in Safari), nor its auto-repeat
                if (
                    event.key === "Enter" &&
                    !event.isComposing &&
                    event.keyCode !== 229 &&
                    !event.repeat
                ) {
                    // the rest of this key press (its `keypress`) goes to where the focus is then, so it would click
                    // a button that the callback moves the focus to
                    event.preventDefault();
                    args.callback?.(this);
                }
            };
        }

        // add a button if needed
        if (typeof args.buttonText !== "undefined") {
            this.button = new Button({
                value: args.buttonText,
                callback: () => {
                    args.callback?.(this);
                },
            });
            this.container.appendChild(this.button.container);
        }

        this.container.classList.add("Game-Text");
        this.addEvents();
    }

    setValue(value: string) {
        if (this.input) {
            this.input.value = value;
        }
    }

    getValue() {
        return this.input?.value ?? null;
    }

    protected override _setDisabled(disabled: boolean) {
        if (this.input) {
            this.input.disabled = disabled;
        }

        this.button?.setActive(!disabled);
    }

    override addEvents() {
        if (this.key_ref && this.input) {
            this.input.addEventListener("keydown", this.key_ref);
        }

        if (this.button) {
            this.button.addEvents();
        }
    }

    override removeEvents() {
        if (this.key_ref && this.input) {
            this.input.removeEventListener("keydown", this.key_ref);
        }

        if (this.button) {
            this.button.removeEvents();
        }
    }

    override clear() {
        this.removeEvents();
        this.key_ref = null;
        if (this.input) {
            this.input.remove();
            this.input = null;
        }

        if (this.button) {
            this.button.clear();
            this.button = null;
        }

        super.clear();
    }
}
