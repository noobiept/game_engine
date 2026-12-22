import { Game } from "../shared";

// Tells a browser its own address on the internet, and nothing else goes there. The players connect directly.
const iceServers = [{ urls: "stun:stun.cloudflare.com:3478" }];

const FAILED =
    "Couldn't connect. Some networks, like those of companies, don't allow it. Otherwise try again with a new invite.";

/** The code in a link or in a pasted text. */
export function findCode(text: string) {
    return (text.split("join=").pop() ?? "").trim();
}

/** The window where two players exchange their codes. */
export function createLobby(
    dialog: HTMLDialogElement,
    connected: (peer: Game.Peer, side: 0 | 1) => void,
) {
    function find<T extends HTMLElement>(selector: string) {
        const node = dialog.querySelector<T>(selector);
        if (!node) throw new Error("Missing in the lobby: " + selector);
        return node;
    }
    const steps = [...dialog.querySelectorAll<HTMLElement>("[data-step]")];
    const status = find("#lobby-status");
    const link = find<HTMLInputElement>("#invite-link");
    const answer = find<HTMLInputElement>("#answer-code");
    const connect = find<HTMLButtonElement>("#connect");
    let peer: Game.Peer | null = null;

    function show(step: "start" | "host" | "guest" | null, message = "") {
        for (const part of steps) part.hidden = part.dataset.step !== step;
        status.textContent = message;
    }

    function drop() {
        const last = peer;
        peer = null;
        last?.close();
    }

    /** Get a code, unless the player does something else in the meantime. */
    async function begin(
        side: 0 | 1,
        message: string,
        getCode: (created: Game.Peer) => Promise<string>,
    ) {
        drop();
        show(null, message);
        try {
            const created = (peer = new Game.Peer({ iceServers }));
            created.addEventListener("open", () => {
                peer = null;
                dialog.close();
                connected(created, side);
            });
            created.addEventListener("close", () => {
                if (peer !== created) return;
                peer = null;
                show("start", FAILED);
            });
            const code = await getCode(created);
            return peer === created ? code : null;
        } catch (error) {
            drop();
            show(
                "start",
                String(error instanceof Error ? error.message : error),
            );
            return null;
        }
    }

    async function invite() {
        const code = await begin(0, "Preparing the invite…", (created) =>
            created.invite(),
        );
        if (!code) return;
        const url = new URL(location.href);
        url.hash = "join=" + code;
        link.value = url.href;
        answer.value = "";
        connect.disabled = false;
        show("host");
        find("#invite-link + button").focus();
    }

    async function join(text: string) {
        const code = await begin(1, "Preparing the answer…", (created) =>
            created.join(findCode(text)),
        );
        if (!code) return;
        find<HTMLInputElement>("#answer").value = code;
        show("guest");
        find("#answer + button").focus();
    }

    async function accept() {
        connect.disabled = true;
        status.textContent = "Connecting…";
        try {
            await peer?.accept(findCode(answer.value));
        } catch (error) {
            connect.disabled = false;
            status.textContent = String(
                error instanceof Error ? error.message : error,
            );
        }
    }

    for (const button of dialog.querySelectorAll<HTMLButtonElement>(
        "input[readonly] + button",
    )) {
        const field = button.previousElementSibling as HTMLInputElement;
        const label = button.textContent;
        button.onclick = async () => {
            field.select();
            try {
                await navigator.clipboard.writeText(field.value);
                button.textContent = "Copied";
            } catch {
                button.textContent = "Press Ctrl+C"; // It's selected.
            }
            setTimeout(() => (button.textContent = label), 2000);
        };
    }
    find("#invite").onclick = invite;
    find("#join").onsubmit = (event) => {
        event.preventDefault();
        void join(find<HTMLInputElement>("#invite-code").value);
    };
    find("#accept").onsubmit = (event) => {
        event.preventDefault();
        void accept();
    };
    find("#lobby-close").onclick = () => dialog.close();
    dialog.addEventListener("close", drop);

    return {
        get isOpen() {
            return dialog.open;
        },
        /** With the code of an invite, it goes straight to the answer. */
        open(code?: string) {
            find<HTMLInputElement>("#invite-code").value = "";
            show("start");
            if (!dialog.open) dialog.showModal();
            if (code) void join(code);
        },
    };
}
