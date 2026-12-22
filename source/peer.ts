import {
    EventDispatcher,
    type EventDispatcherArgs,
} from "./event_dispatcher.js";
import { decode, encode, type PeerCodeKind } from "./peer_code.js";

export interface PeerArgs extends EventDispatcherArgs {
    /**
     * Servers that tell a browser its address on the internet (STUN), or that pass the messages on if there's no direct
     * way (TURN). Without any, which is the default, only players in the same network find each other.
     */
    iceServers?: RTCIceServer[];
}

export interface PeerMessage {
    message: string;
    /** Whether it was sent as a reliable one. */
    reliable: boolean;
}

// In milliseconds.
const GATHERING = 3000; // the longest wait for the own addresses
const KNOCK = 4000; // between two tries of the other player's addresses
const PATIENCE = 20000; // for a connection, when both codes are known

const FULL = 16384; // bytes that wait to be sent

/**
 * A direct connection between the browsers of two players, without a server for the game. They only have to send each
 * other a code, for example in a chat:
 *
 *     const host = new Game.Peer();
 *     const invite = await host.invite();       // the first player sends this to the second one
 *
 *     const guest = new Game.Peer();
 *     const answer = await guest.join( invite ); // who sends this back
 *
 *     await host.accept( answer );
 *
 * Both get an `open` event when they're connected. Then `send()` triggers a `message` event on the other side, with a
 * `PeerMessage`. The `close` event comes once, when it's over: after `close()` on any side, if the connection is lost,
 * or if there's none 20 seconds after `accept()`.
 *
 * The codes contain the network addresses of the players, so they should only share them with each other. A code works
 * once, and only while the page that made it stays open.
 *
 * Examples -- `iron_clash`
 */
export class Peer extends EventDispatcher {
    private readonly connection: RTCPeerConnection;
    private readonly fast: RTCDataChannel;
    private readonly reliable: RTCDataChannel;
    private step: "new" | "invited" | "done" = "new";
    private opened = false;
    private closed = false;
    private knocking?: ReturnType<typeof setInterval>;
    private patience?: ReturnType<typeof setTimeout>;

    constructor(args: PeerArgs = {}) {
        super(args);
        this.connection = new RTCPeerConnection({
            iceServers: args.iceServers,
        });
        this.fast = this.createChannel(0, {
            ordered: false,
            maxRetransmits: 0,
        });
        this.reliable = this.createChannel(1);
        this.connection.addEventListener("connectionstatechange", () => {
            // Before it's open, it can still work when the other player is ready.
            if (this.opened && this.connection.connectionState === "failed")
                this.close();
        });
    }

    get connected() {
        return (
            this.fast.readyState === "open" &&
            this.reliable.readyState === "open"
        );
    }

    /** Start a connection. Send the code to the other player, for their `join()`. */
    async invite() {
        this.begin("invited");
        return this.describe("invite", await this.connection.createOffer());
    }

    /** Join with the code of the other player. Send the new code back to them, for their `accept()`. */
    async join(invite: string) {
        const { sdp, candidates } = decode("invite", invite);
        this.begin("done");
        await this.connection.setRemoteDescription({ type: "offer", sdp });
        const answer = await this.connection.createAnswer();
        const code = await this.describe("answer", answer);
        this.knock(candidates);
        return code;
    }

    /** Connect with the code that the other player got from `join()`. */
    async accept(answer: string) {
        if (this.closed) throw new Error("The connection is closed");
        if (this.step !== "invited")
            throw new Error("Expected a single answer, after an invite()");
        const { sdp, candidates } = decode("answer", answer);
        this.step = "done";
        await this.connection.setRemoteDescription({ type: "answer", sdp });
        this.knock(candidates);
        this.patience = setTimeout(() => this.close(), PATIENCE);
    }

    /**
     * Send a message. It gets there as fast as possible, or not at all, which is right for a `Rollback`. A `reliable` one
     * always arrives, and in order, but a lost one holds up the ones after it.
     *
     * @return If it was sent. It isn't without a connection, or if too much is waiting already.
     */
    send(message: string, reliable = false) {
        if (!this.connected) return false;
        const channel = reliable ? this.reliable : this.fast;
        if (!reliable && channel.bufferedAmount > FULL) return false;
        channel.send(message);
        return true;
    }

    close() {
        if (this.closed) return;
        this.closed = true;
        clearInterval(this.knocking);
        clearTimeout(this.patience);
        this.connection.close();
        this.dispatchEvent("close");
    }

    private begin(step: "invited" | "done") {
        if (this.closed) throw new Error("The connection is closed");
        if (this.step !== "new")
            throw new Error("This connection is already in use");
        this.step = step;
    }

    private createChannel(id: number, options?: RTCDataChannelInit) {
        const channel = this.connection.createDataChannel("game", {
            ...options,
            negotiated: true,
            id,
        });
        channel.addEventListener("open", () => {
            if (this.opened || !this.connected) return;
            this.opened = true;
            clearInterval(this.knocking);
            clearTimeout(this.patience);
            this.dispatchEvent("open");
        });
        channel.addEventListener("close", () => this.close());
        channel.addEventListener("message", ({ data }) => {
            if (this.closed || typeof data !== "string") return;
            const message: PeerMessage = { message: data, reliable: id === 1 };
            this.dispatchEvent("message", message);
        });
        return channel;
    }

    /** The code for the other player, with all the addresses of this one. */
    private async describe(
        kind: PeerCodeKind,
        description: RTCSessionDescriptionInit,
    ) {
        const { connection } = this;
        await connection.setLocalDescription(description);
        await new Promise<void>((resolve) => {
            const check = () => {
                if (connection.iceGatheringState === "complete") resolve();
            };
            connection.addEventListener("icegatheringstatechange", check);
            setTimeout(resolve, GATHERING);
            check();
        });
        return encode(kind, connection.localDescription?.sdp ?? "");
    }

    /**
     * Try to reach the other player until it works. Their code can take a while to arrive, and a router only lets their
     * messages in shortly after one went out to them. A browser stops trying an address after about 15 seconds, unless it
     * gets a new name.
     */
    private knock(candidates: string[]) {
        let name = 0;
        const knock = () => {
            for (const candidate of candidates)
                this.connection
                    .addIceCandidate({
                        candidate: candidate.replace(/:\d+/, `:${++name}`),
                        sdpMid: "0",
                    })
                    .catch(() => {}); // An address that this browser can't use. There are others.
        };
        knock();
        this.knocking = setInterval(knock, KNOCK);
    }
}
