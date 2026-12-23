import * as Html from "./html.js";
import { _onModalOpen } from "./game.js";
import { layerOf, MessageDialog } from "./message_dialog.js";
import * as Utilities from "@drk4/utilities";

const focusable =
    "button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], [tabindex], [contenteditable=true]";

export interface MessageArgs extends Html.HtmlContainerArgs {
    body: any; // Either a `string`, `HTMLElement`, `Html.HtmlElement` or an `array` with any combination of the types before.
    container: HTMLElement; // where the message is going to be added to
    buttons?: Html.HtmlElement | Html.HtmlElement[];
    timeout?: number; // remove the message after a certain time (in seconds)
    background?: boolean; // add a faded background behind the message
    /**
     * Block the rest of the page (the game's controls as well) until the message is cleared, for something the player
     * has to answer. It's a `<dialog>`, and its first button gets the focus. Defaults to false.
     */
    modal?: boolean;
    /** The name of a modal message for screen readers. Defaults to its body. */
    label?: string;
    /** Let Escape clear a modal message, without running a button's callback. Defaults to false. */
    closeOnEscape?: boolean;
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
 *             modal: true,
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
    private modalDialog: MessageDialog | null;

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
        this.modalDialog = null;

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

        const layer = layerOf(args.container);

        if (args.background === true) {
            this.background = document.createElement("div");
            this.background.className = "Game-Message-background";

            layer.appendChild(this.background);
        }

        const control =
            this.buttons?.container.querySelector<HTMLElement>(focusable) ??
            this.container.querySelector<HTMLElement>(focusable);

        if (args.modal === true) {
            this.modalDialog = new MessageDialog({
                host: args.container,
                message: this.container,
                label: args.label || this.body.container,
                control,
                onBlock: _onModalOpen,
                onDismiss:
                    args.closeOnEscape === true
                        ? () => this.clear()
                        : undefined,
            });
        } else {
            layer.appendChild(this.container);

            // the announcement is for the initial content, and the status itself for the changes with `setBody()`
            if (!control) {
                this.container.setAttribute("role", "status");
            }

            queueMicrotask(() => {
                const text = this.body.container.textContent?.trim();

                if (text && !this.isCleared() && this.container.isConnected) {
                    Utilities.announce(text);
                }
            });
        }
    }

    /**
     * Remove the message.
     */
    override clear() {
        if (this.isCleared()) {
            return;
        }

        this.modalDialog?.close();
        this.modalDialog = null;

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
