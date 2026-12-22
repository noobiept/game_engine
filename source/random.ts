import { seededRandom, type SeededRandom } from "@drk4/utilities";

export { seededRandom, type SeededRandom };

/** The position of each stream, by name. */
export type RandomStreamsState = Readonly<Record<string, number>>;

/** Independent, reproducible random sequences derived from one game seed. */
export class RandomStreams {
    readonly seed: number;
    private readonly streams = new Map<string, SeededRandom>();

    constructor(seed: number = Math.random() * 0x100000000) {
        if (!Number.isFinite(seed))
            throw new RangeError("Expected a finite game seed");
        this.seed = seed >>> 0;
    }

    /** Get the same generator on each request, regardless of the order in which other streams were created. */
    get(name: string) {
        let stream = this.streams.get(name);
        if (!stream) {
            stream = seededRandom(this.streamSeed(name));
            this.streams.set(name, stream);
        }
        return stream;
    }

    /** Copy where each stream is, to continue from there with `setState()`. */
    getState(): RandomStreamsState {
        const state: Record<string, number> = {};
        for (const [name, stream] of this.streams)
            state[name] = stream.getState();
        return state;
    }

    /** Streams that aren't in the state restart from the seed. */
    setState(state: RandomStreamsState) {
        for (const name of this.streams.keys())
            if (!(name in state))
                this.get(name).setState(this.streamSeed(name));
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
