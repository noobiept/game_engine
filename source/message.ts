import * as Html from "./html.js";
import { clearKeys } from "./keyboard.js";
import * as Utilities from "@drk4/utilities";

let nextBodyId = 0;
const focusable =
    "button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], [tabindex], [contenteditable=true]";

export interface MessageArgs extends Html.HtmlContainerArgs {
    body: any; // Either a `string`, `HTMLElement`, `Html.HtmlElement` or an `array` with any combination of the types before.
    container: HTMLElement; // where the message is going to be added to
    buttons?: Html.HtmlElement | Html.HtmlElement[];
    timeout?: number; // remove the message after a certain time (in seconds)
    /** Dim the game and make a message with controls modal. */
    background?: boolean;
    /** Accessible name for an interactive message. Defaults to the message body. */
    label?: string;
    /** Set false when a choice is required, such as a game-over screen with a restart button. */
    closeOnEscape?: boolean;
}

// A modal dialog lives in the browser's top layer. Keep it over the game
// when the canvas is offset, scaled or inside a scrolling playground.
function anchor(dialog: HTMLDialogElement, host: HTMLElement) {
    function position() {
        if (!dialog.isConnected) {
            detach();
            return;
        }
        const { left, top, width, height } = host.getBoundingClientRect();
        const x = Math.max(
            dialog.offsetWidth / 2,
            Math.min(innerWidth - dialog.offsetWidth / 2, left + width / 2),
        );
        const y = Math.max(
            dialog.offsetHeight / 2,
            Math.min(innerHeight - dialog.offsetHeight / 2, top + height / 2),
        );
        dialog.style.setProperty("--message-x", x + "px");
        dialog.style.setProperty("--message-y", y + "px");
    }
    const observer =
        typeof ResizeObserver === "undefined"
            ? null
            : new ResizeObserver(position);
    function detach() {
        observer?.disconnect();
        window.removeEventListener("resize", position);
        window.removeEventListener("scroll", position, true);
    }
    observer?.observe(host);
    observer?.observe(dialog);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    position();
    return detach;
}

/**
 * Basic Usage:
 *
 *     const container = Game.getCanvasContainer();
 *
 *     const button = new Game.Html.Button({
 *             value: 'Ok',
 *             callback: function( button )
 *                 {
 *                 message.clear();
 *                 }
 *         });
 *     const message = new Game.Message({
 *             body: 'Hi there!',
 *             container: container,
 *             background: true,
 *             buttons: button
 *         });
 *
 * Examples -- `message`, `minesweeper`
 */
export class Message extends Html.HtmlContainer {
    protected body: Html.HtmlContainer;
    protected buttons: Html.HtmlContainer | null;
    protected background: HTMLElement | null;
    protected timeout: Utilities.Timeout | null;
    private closeDialog?: () => void;

    constructor(args: MessageArgs) {
        super(args);

        this.body = new Html.HtmlContainer({
            cssClass: "Game-Message-body",
        });

        this.setBody(args.body);
        this.container.classList.add("Game-Message-container");
        this.addChild(this.body);

        this.timeout = null;
        this.background = null;
        this.buttons = null;

        if (typeof args.buttons !== "undefined") {
            let buttons;

            if (args.buttons instanceof Array) {
                buttons = args.buttons;
            } else {
                buttons = [args.buttons];
            }

            const length = buttons.length;

            this.buttons = new Html.HtmlContainer({
                cssClass: "Game-Message-Buttons",
            });

            for (let a = 0; a < length; a++) {
                this.buttons.addChild(buttons[a]);
            }

            this.addChild(this.buttons);
        }

        if (Utilities.isNumber(args.timeout)) {
            this.timeout = new Utilities.Timeout();

            this.timeout.start(() => {
                this.clear();
            }, args.timeout * 1000);
        }

        if (args.background === true) {
            this.background = document.createElement("div");
            this.background.className = "Game-Message-background";

            args.container.appendChild(this.background);
        }

        const control =
            this.buttons?.container.querySelector<HTMLElement>(focusable) ??
            this.container.querySelector<HTMLElement>(focusable);
        if (control || this.buttons?.container.childElementCount) {
            this.openDialog(args, control);
        } else {
            args.container.appendChild(this.container);
            // Announce the initial content in an existing live region, and
            // let the status itself announce later changes from setBody().
            this.container.setAttribute("role", "status");
            queueMicrotask(() => {
                if (this.container.isConnected && !this.isCleared()) {
                    const text = this.body.container.textContent?.trim();
                    if (text) Utilities.announce(text);
                }
            });
        }
    }

    private openDialog(args: MessageArgs, control: HTMLElement | null) {
        const opener = document.activeElement;
        const dialog = document.createElement("dialog");
        dialog.className = "Game-Message-dialog";
        if (args.label) dialog.setAttribute("aria-label", args.label);
        else {
            this.body.container.id = "Game-Message-body-" + ++nextBodyId;
            dialog.setAttribute("aria-labelledby", this.body.container.id);
        }
        if (args.background) dialog.setAttribute("aria-modal", "true");
        dialog.appendChild(this.container);
        args.container.appendChild(dialog);
        const cancel = (event: Event) => {
            event.preventDefault();
            if (args.closeOnEscape !== false) this.clear();
        };
        dialog.addEventListener("cancel", cancel);
        dialog.addEventListener("keydown", (event) => {
            if (
                event.key === "Escape" &&
                !event.defaultPrevented &&
                !event.isComposing
            ) {
                event.stopPropagation();
                cancel(event);
            }
        });
        dialog.addEventListener("close", () => this.clear());

        let detach: (() => void) | undefined;
        this.closeDialog = () => {
            detach?.();
            const restore = dialog.contains(document.activeElement);
            if (dialog.open) dialog.close?.();
            dialog.remove();
            if (
                restore &&
                opener instanceof HTMLElement &&
                document.activeElement === document.body
            ) {
                opener.focus({ preventScroll: true });
            }
        };
        if (args.background) clearKeys();
        // Browsers without native dialogs and detached containers still
        // display the content and accept keyboard dismissal.
        if (dialog.isConnected && typeof dialog.showModal === "function") {
            if (args.background) dialog.showModal();
            else dialog.show();
        } else {
            dialog.setAttribute("open", "");
            dialog.setAttribute("role", "dialog");
        }
        if (args.background && dialog.isConnected)
            detach = anchor(dialog, args.container);
        (control ?? dialog).focus({ preventScroll: true });
    }

    /**
     * Remove the message.
     */
    override clear() {
        if (this.isCleared()) return;
        const close = this.closeDialog;
        this.closeDialog = undefined;
        close?.();
        if (this.timeout) {
            this.timeout.clear();
            this.timeout = null;
        }

        if (this.background) {
            this.background.remove();
            this.background = null;
        }

        super.clear();
    }

    /**
     * @param body Set the body of the message. Either a `string`, `HTMLElement`, `Html.HtmlElement` or an `array` with any combination of the types before.
     */
    setBody(body: any) {
        // clear previous content
        this.body.removeAllChildren();

        // make sure 'body' is always an array
        if (!(body instanceof Array)) {
            body = [body];
        }

        const length = body.length;

        for (let a = 0; a < length; a++) {
            const element = body[a];

            if (element instanceof Html.HtmlElement) {
                this.body.addChild(element);
            } else if (element instanceof HTMLElement) {
                this.body.container.appendChild(element);
            }

            // a string
            else {
                const bodyElement = document.createElement("div");
                bodyElement.textContent = String(element);

                this.body.container.appendChild(bodyElement);
            }
        }
    }
}
