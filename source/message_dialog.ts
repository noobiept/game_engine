const CSS_CLASS = "Game-Message-dialog";

// The longest time (in milliseconds) between the end of a touch and the `click` that the browser makes out of it.
const CLICK_DELAY = 500;

// A document query can't see a game's dialogs inside a shadow root, even an open one.
const shownDialogs = new Set<HTMLDialogElement>();
let nextLabelId = 0;

export interface MessageDialogArgs {
    host: HTMLElement; // where the message was added to
    message: HTMLElement;
    label: string | HTMLElement; // the name for screen readers, or the element that has it
    control: HTMLElement | null; // what gets the focus (the dialog itself by default)
    onBlock: () => void; // called whenever the dialog starts to block the page
    closeOnEscape: boolean;
    onDismiss: () => void; // the player submitted a dialog form or dismissed the message
}

/**
 * The `<dialog>` of a modal message, which blocks the rest of the page. It's an invisible layer over the box that the
 * message would be placed in without it, so the CSS that places a message in the game does the same in the dialog.
 * @internal
 */
export class MessageDialog {
    private readonly args: MessageDialogArgs;
    private readonly element: HTMLDialogElement;
    private readonly marker: HTMLElement; // has the box to cover, whatever the host is
    private readonly opener: Element | null;
    private readonly observer: ResizeObserver | null;
    private listeners: AbortController | null = null; // while it's shown
    private wasModal = false; // whether the browser recognized it as `:modal` when shown
    private frame = 0; // the request to follow the host in the next frame
    private x = 0; // how much it's moved to have the message in the window
    private y = 0;

    constructor(args: MessageDialogArgs) {
        const { host, message, label } = args;
        const element = document.createElement("dialog");
        const marker = document.createElement("div");

        this.args = args;
        this.element = element;
        this.marker = marker;
        this.opener = document.activeElement;

        // Inline, as the engine's CSS is optional and the game's can have rules for any dialog or element. (With a
        // minimum size, the observer can tell when the marker is shown in a host that has no size. The dialog has a
        // width before it's placed for `measuredZoom()`.)
        element.style.cssText =
            "all: unset; position: fixed; width: 100px; visibility: visible; pointer-events: auto";
        marker.style.cssText =
            "all: unset; position: absolute; left: 0; top: 0; width: 100%; height: 100%; min-width: 1px; min-height: 1px; visibility: hidden; pointer-events: none";

        element.className = CSS_CLASS;
        element.setAttribute("aria-modal", "true");

        if (typeof label === "string") {
            element.setAttribute("aria-label", label);
        } else {
            label.id = "Game-Message-body-" + ++nextLabelId;
            element.setAttribute("aria-labelledby", label.id);
        }

        if (!args.closeOnEscape) {
            element.setAttribute("closedby", "none");
        }

        element.append(message);
        host.append(marker, element);

        this.observer =
            typeof ResizeObserver === "undefined"
                ? null
                : new ResizeObserver(() => this.update());
        this.update();
    }

    /**
     * Remove the dialog, and give the focus back to where it was.
     */
    close() {
        const { element, opener } = this;
        const { host, message } = this.args;
        const layer = lastDialog(element.previousElementSibling) ?? host;

        this.observer?.disconnect();
        window.cancelAnimationFrame(this.frame);
        this.hide();

        for (const part of [message, this.marker, element]) {
            part.remove();
        }

        // the messages that were opened over this one stay
        layer.append(...element.children);

        if (opener instanceof HTMLElement && !hasFocus()) {
            opener.focus({ preventScroll: true });
        }
    }

    /**
     * Follow the host, which the page or an animation can move at any time. While the host is hidden, the page isn't
     * blocked by something that can't be seen.
     */
    private update() {
        const { element } = this;
        const isRendered = hasBox(this.marker);

        // (without a layout, like in jsdom, nothing has a box)
        if (!isRendered && hasBox(document.documentElement)) {
            this.hide();
        } else if (!this.listeners) {
            this.show();
        } else if (this.wasModal && element.open && !isModal(element)) {
            // Moving the host between parents can take the dialog out of the top layer without closing it.
            // A closed dialog, on the other hand, is waiting for its `close` event.
            this.hide();
            this.show();
        }

        window.cancelAnimationFrame(this.frame);

        if (isRendered) {
            this.place();
            this.frame = window.requestAnimationFrame(() => this.update());
        } else {
            // it tells when there is something to follow (from now on, whatever it saw before)
            this.observer?.observe(this.marker);
        }
    }

    private show() {
        const { element, args } = this;
        const { event } = window;
        const listeners = new AbortController();

        this.listeners = listeners;
        this.ignoreEarlierInput(listeners.signal);
        this.listen(listeners.signal);

        // the Escape that opened it doesn't close it
        if (event instanceof KeyboardEvent && event.key === "Escape") {
            event.preventDefault();
        }

        if (typeof element.showModal === "function") {
            element.showModal();
            this.wasModal = isModal(element);
        } else {
            element.setAttribute("open", "");
            element.setAttribute("role", "dialog");
        }

        shownDialogs.add(element);
        args.onBlock();
        this.focus();

        // a mouse press that opened it takes the focus away once its listeners are done
        const timeout = window.setTimeout(() => {
            if (!hasFocus()) {
                this.focus();
            }
        });
        listeners.signal.addEventListener("abort", () =>
            window.clearTimeout(timeout),
        );
    }

    private hide() {
        shownDialogs.delete(this.element);
        this.listeners?.abort();
        this.listeners = null;
        this.element.close?.();
    }

    private focus() {
        (this.args.control ?? this.element).focus({ preventScroll: true });
    }

    private listen(signal: AbortSignal) {
        const { element } = this;
        const { closeOnEscape, onDismiss } = this.args;
        let submission: SubmitEvent | undefined;

        element.addEventListener(
            "keydown",
            (event) => {
                if (
                    event.key === "Escape" &&
                    !event.defaultPrevented &&
                    !event.isComposing
                ) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (closeOnEscape) onDismiss();
                }
            },
            { signal },
        );

        if (!closeOnEscape) {
            // Escape while nothing has the focus, or the back button of a phone (for browsers without `closedby`).
            element.addEventListener(
                "cancel",
                (event) => event.preventDefault(),
                { signal },
            );

            // A form can answer the message even with Escape disabled. Check defaultPrevented at close,
            // after the form's own listeners have had a chance to cancel the submission.
            element.addEventListener(
                "submit",
                (event) => {
                    const form = event.target;
                    if (
                        form instanceof HTMLFormElement &&
                        form.closest("dialog") === element
                    ) {
                        const method =
                            event.submitter?.getAttribute("formmethod") ??
                            form.getAttribute("method");
                        if (method?.toLowerCase() === "dialog") {
                            submission = event;
                        }
                    }
                },
                { signal, capture: true },
            );
        }

        // the browser closed it, which it can do without a `cancel`
        element.addEventListener(
            "close",
            () => {
                if (element.open) {
                    return; // a late event of when it was hidden
                }

                if (
                    closeOnEscape ||
                    (submission && !submission.defaultPrevented)
                ) {
                    onDismiss();
                } else {
                    this.hide();
                    this.update();
                }
            },
            { signal },
        );
    }

    /**
     * What's left of a key press or a tap that started before the dialog was there isn't for it. It would press the
     * button that has the focus now, or that is under the finger.
     */
    private ignoreEarlierInput(signal: AbortSignal) {
        const { element } = this;
        const options = { signal, capture: true };
        const keys = new Set<string>(); // pressed since it's open
        let pressed = false; // if there was a press since it's open
        let lastPress = performance.now(); // the last time there was something of an earlier one

        const ignore = (event: Event) => {
            event.preventDefault();
            event.stopPropagation();
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.type === "keydown" && !event.repeat) {
                keys.add(event.code);
            } else if (!keys.has(event.code)) {
                ignore(event);
            }
        };

        element.addEventListener("keydown", onKey, options);
        element.addEventListener("keypress", onKey, options);
        window.addEventListener("pointerdown", () => (pressed = true), options);
        window.addEventListener(
            "pointerup",
            () => (lastPress = performance.now()),
            options,
        );
        element.addEventListener(
            "click",
            (event) => {
                // the clicks of the keyboard and of the page's code don't have a press either, but their `detail` is 0
                if (
                    !pressed &&
                    event.detail > 0 &&
                    performance.now() - lastPress < CLICK_DELAY
                ) {
                    ignore(event);
                }
            },
            options,
        );
    }

    /**
     * Cover the marker's box, moved by what it takes to have the message in the window.
     */
    private place() {
        const { element, marker } = this;
        const { style } = element;
        const { message } = this.args;
        const { left, top, width, height } = marker.getBoundingClientRect();

        // the CSS `zoom` of a game is for its dialogs as well
        const zoom = element.currentCSSZoom ?? measuredZoom(element);
        const move = (x: number, y: number) => {
            this.x = x;
            this.y = y;
            style.left = (left + x) / zoom + "px";
            style.top = (top + y) / zoom + "px";
            // for the backgrounds of the messages that are opened over this one, which stay over the host
            style.setProperty("--Game-Message-x", -x / zoom + "px");
            style.setProperty("--Game-Message-y", -y / zoom + "px");
        };

        style.width = width / zoom + "px";
        style.height = height / zoom + "px";
        style.setProperty("--Game-Message-zoom", String(zoom)); // to keep the size of the messages in the window

        // the game's CSS may be bringing it in from outside the window, so it's only measured once it's there
        if (isArriving(message)) {
            move(this.x, this.y);
            return;
        }

        move(0, 0);

        const box = message.getBoundingClientRect();
        move(
            intoWindow(box.left, box.right, window.innerWidth),
            intoWindow(box.top, box.bottom, window.innerHeight),
        );
    }
}

/**
 * The CSS `zoom` in what the browser measures of a dialog, for the ones without `currentCSSZoom`. Safari before 26.4
 * measures without the zoom (so it's 1), but WebKit on Linux measures with it.
 */
function measuredZoom(dialog: HTMLDialogElement) {
    const { width } = window.getComputedStyle(dialog);

    return dialog.getBoundingClientRect().width / parseFloat(width) || 1;
}

/**
 * Tells if an animation of the message is going to end.
 */
function isArriving(message: HTMLElement) {
    return message
        .getAnimations()
        .some(
            ({ playState, effect }) =>
                playState === "running" &&
                effect?.getComputedTiming().endTime !== Infinity,
        );
}

/**
 * How much to move something to have it in the window (only its start, if it's longer than the window).
 */
function intoWindow(start: number, end: number, size: number) {
    return Math.max(-start, Math.min(0, size - end));
}

function hasBox(element: Element) {
    return element.getClientRects().length > 0;
}

function hasFocus() {
    return (
        document.activeElement !== null &&
        document.activeElement !== document.body
    );
}

function isModal(dialog: Element) {
    try {
        return dialog.matches(":modal");
    } catch {
        // Some browsers support showModal() but predate the selector.
        return false;
    }
}

/** Whether a modal message or another modal dialog on the page blocks game input. @internal */
export function isModalDialogOpen() {
    for (const dialog of shownDialogs) {
        if (dialog.isConnected && dialog.open) return true;
    }

    for (const dialog of document.querySelectorAll("dialog[open]")) {
        if (isModal(dialog)) return true;
    }

    return false;
}

/**
 * Where a message is added to: the page is blocked while a modal one is open, so the next ones go in its dialog.
 * @internal
 */
export function layerOf(container: HTMLElement): Element {
    return lastDialog(container.lastElementChild) ?? container;
}

/**
 * The last open dialog of a message, out of an element and the ones before it.
 */
function lastDialog(element: Element | null) {
    while (element && !element.matches(`.${CSS_CLASS}[open]`)) {
        element = element.previousElementSibling;
    }

    return element;
}

/**
 * Tells if a mouse event that got to the game's container is for a modal message, and not for the game under it.
 * @internal
 */
export function isForMessageDialog(event: Event, container: HTMLElement) {
    return (
        // a press on the game that is let go over the dialog is a click on what both are in
        container.querySelector(`.${CSS_CLASS}[open]`) !== null ||
        // the dialog may be gone already, if this click closed it
        event
            .composedPath()
            .some(
                (target) =>
                    target instanceof Element &&
                    target.classList.contains(CSS_CLASS),
            )
    );
}
