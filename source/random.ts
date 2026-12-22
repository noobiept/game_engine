import { seededRandom, type SeededRandom } from "@drk4/utilities";

export { seededRandom, type SeededRandom };

/** The position of each stream, by name. */
export type RandomStreamsState = Readonly<Record<string, number>>;

/** Independent, reproducible random sequences derived from one game seed. */
export class RandomStreams {
    readonly seed: number;
    private readonly streams = new Map<string, SeededRandom>();
    // A caller may still have a reference to a stream from a discarded prediction.
    private readonly inactive = new Set<string>();

    constructor(seed: number = Math.random() * 0x100000000) {
        if (!Number.isFinite(seed))
            throw new RangeError("Expected a finite game seed");
        this.seed = seed >>> 0;
    }

    /** Get the same generator on each request, regardless of the order in which other streams were created. */
    get(name: string) {
        this.inactive.delete(name);
        let stream = this.streams.get(name);
        if (!stream) {
            stream = seededRandom(this.streamSeed(name));
            this.streams.set(name, stream);
        }
        return stream;
    }

    /** Copy the streams in a stable order so that creation order doesn't affect a rollback checksum. */
    getState(): RandomStreamsState {
        const entries: [string, number][] = [];
        for (const [name, stream] of this.streams) {
            const value = stream.getState();
            if (this.inactive.has(name)) {
                if (value === this.streamSeed(name)) continue;
                // The caller used the saved reference without another get().
                this.inactive.delete(name);
            }
            entries.push([name, value]);
        }
        entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return Object.fromEntries(entries);
    }

    /** Streams that aren't in the state restart from the seed. */
    setState(state: RandomStreamsState) {
        for (const [name, stream] of this.streams) {
            if (Object.prototype.hasOwnProperty.call(state, name)) continue;
            stream.setState(this.streamSeed(name));
            this.inactive.add(name);
        }
        for (const [name, value] of Object.entries(state))
            this.get(name).setState(value);
    }

    // Mix the name into a separate seed without consuming another stream.
    private streamSeed(name: string) {
        let hash = 2166136261 ^ this.seed;
        for (let i = 0; i < name.length; i++)
            hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
        return hash >>> 0;
    }
}
