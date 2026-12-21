import { seededRandom, type SeededRandom } from "@drk4/utilities";

export { seededRandom, type SeededRandom };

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
            // Mix the name into a separate seed without consuming another stream.
            let hash = 2166136261 ^ this.seed;
            for (let i = 0; i < name.length; i++)
                hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
            stream = seededRandom(hash >>> 0);
            this.streams.set(name, stream);
        }
        return stream;
    }
}
