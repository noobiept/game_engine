import type { PeerMessage } from "../../source/index";
import type { Name } from "./combat";
import { Duel } from "./duel";

/** What it needs of a `Peer`. */
export interface Link {
    send(message: string, reliable?: boolean): boolean;
    addEventListener(type: string, listener: (data: any) => void): unknown;
    close(): void;
}

export interface SessionEvents {
    /** A round starts. The first one of a new pair of fighters is the start of a match. */
    start(duel: Duel, first: boolean): void;
    /** Both choose their fighters again. */
    choose(): void;
    /** The fights on both sides aren't the same anymore. */
    apart(): void;
    /** Somebody left, or the connection is lost. */
    end(): void;
}

type Message =
    | { type: "pick"; name: Name } // The guest would like this fighter.
    | { type: "start"; id: number; name: Name } // The host has this fighter.
    | { type: "ready"; id: number } // For the round with this number.
    | { type: "choose"; id: number } // Instead of going on after this round.
    | { type: "apart" };

const isName = (name: unknown): name is Name =>
    name === "Kael" || name === "Lian";
const other = (name: Name): Name => (name === "Kael" ? "Lian" : "Kael");

/** Everything that two connected players do together, from the choice of the fighters to the last rematch. */
export class Session {
    duel: Duel | null = null;
    private id = 0; // of the round
    private name: Name = "Kael"; // the host's
    private choosing = true;
    private isApart = false;
    private ready = 0; // for this round
    private otherReady = 0;

    /** The host (`0`) is on the left. */
    constructor(
        private readonly link: Link,
        readonly side: 0 | 1,
        private readonly events: SessionEvents,
    ) {
        link.addEventListener("message", (data: PeerMessage) => {
            if (data.reliable) this.receive(data.message);
            else this.receiveInputs(data.message);
        });
        link.addEventListener("close", () => events.end());
    }

    /** Whoever is first gets their fighter. If it's close, the host decides. */
    pick(name: Name) {
        if (!this.choosing) return;
        if (this.side) this.tell({ type: "pick", name });
        else this.begin(name);
    }

    /** Go on with the next round, as soon as the other player is ready too. */
    next() {
        if (this.choosing || this.ready > this.id) return;
        this.ready = this.id + 1;
        this.tell({ type: "ready", id: this.ready });
        this.startIfReady();
    }

    choose() {
        if (this.choosing) return;
        this.tell({ type: "choose", id: this.id });
        this.chooseAgain();
    }

    leave() {
        this.link.close();
    }

    private tell(message: Message) {
        this.link.send(JSON.stringify(message), true);
    }

    private receive(text: string) {
        let message: Partial<Record<"type" | "name" | "id", unknown>> | null;
        try {
            message = JSON.parse(text);
        } catch {
            return;
        }
        const { type, name, id } = message ?? {};
        const isHost = !this.side;
        if (type === "pick" && isHost && this.choosing && isName(name)) {
            this.begin(other(name));
        } else if (type === "start" && !isHost && isName(name)) {
            if (id === this.id + 1) this.start(name, true);
        } else if (type === "ready" && typeof id === "number") {
            this.otherReady = id;
            this.startIfReady();
        } else if (type === "choose") {
            // It can cross the start of a new match. For this round it counts, even if it isn't over here yet.
            if (!this.choosing && id === this.id) this.chooseAgain();
        } else if (type === "apart") {
            this.stop();
        }
    }

    private receiveInputs(text: string) {
        const [, id, message] = /^(\d+):(.*)$/s.exec(text) ?? [];
        if (Number(id) === this.id) this.duel?.receive(message);
        if (this.duel?.desynced && !this.isApart) {
            this.tell({ type: "apart" });
            this.stop();
        }
    }

    private begin(name: Name) {
        this.tell({ type: "start", id: this.id + 1, name });
        this.start(name, true);
    }

    private startIfReady() {
        const next = this.id + 1;
        if (!this.choosing && this.ready === next && this.otherReady === next)
            this.start(this.name, false);
    }

    private start(name: Name, first: boolean) {
        const id = ++this.id;
        this.name = name;
        this.choosing = this.isApart = false;
        this.duel = new Duel(name, this.side, (message) =>
            this.link.send(`${id}:${message}`),
        );
        this.events.start(this.duel, first);
    }

    private chooseAgain() {
        this.choosing = true;
        this.ready = 0;
        this.events.choose();
    }

    private stop() {
        if (this.isApart || this.choosing) return;
        this.isApart = true;
        this.events.apart();
    }
}
