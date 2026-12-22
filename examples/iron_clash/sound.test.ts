// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSounds } from "./sound";
import { RandomStreams } from "../../source/random";
import * as Sound from "../../source/sound";

const sampleRate = 22050;
class FakeBuffer {
    private readonly data: Float32Array;
    constructor({ length }: { length: number }) {
        this.data = new Float32Array(length);
    }
    getChannelData() {
        return this.data;
    }
}

const play = vi.spyOn(Sound, "play");
beforeEach(() => {
    vi.stubGlobal("AudioBuffer", FakeBuffer);
    vi.spyOn(Sound, "isAvailable").mockReturnValue(true);
    play.mockReset().mockReturnValue(null);
});
afterEach(() => vi.unstubAllGlobals());

type Sounds = ReturnType<typeof createSounds>;
function record(start: (sounds: Sounds) => void) {
    start(createSounds(new RandomStreams(5).get("sound").next));
    const [buffer, options] = play.mock.lastCall ?? [];
    if (!buffer) throw new Error("Nothing was played.");
    return { data: buffer.getChannelData(0), options };
}

/** How the energy is spread from 0 Hz up, in bands of about 86 Hz. */
function spectrum(data: Float32Array) {
    const size = 256;
    const bands = new Array<number>(size / 2).fill(0);
    for (let start = 0; start + size <= data.length; start += size)
        for (let band = 1; band < bands.length; band++) {
            let [real, imaginary] = [0, 0];
            for (let i = 0; i < size; i++) {
                const angle = (2 * Math.PI * band * i) / size;
                real += data[start + i] * Math.cos(angle);
                imaginary += data[start + i] * Math.sin(angle);
            }
            bands[band] += real ** 2 + imaginary ** 2;
        }
    const total = bands.reduce((sum, energy) => sum + energy);
    return bands.map((energy) => energy / total);
}

const energy = (data: Float32Array) =>
    data.reduce((sum, value) => sum + value ** 2, 0);

test.each([
    ["punch", false],
    ["kick", true],
])("blocking a %s sounds like an impact, not like a beep", (_, heavy) => {
    const { data } = record((sounds) => sounds.block(heavy));
    const above = Math.round((1500 / sampleRate) * 256);
    const crack = spectrum(data)
        .slice(above)
        .reduce((sum, share) => sum + share);
    expect(crack).toBeGreaterThan(0.2);
});

test("a strong attack is heavier to block, and a block is softer than a hit", () => {
    const light = record((sounds) => sounds.block(false)).data;
    const heavy = record((sounds) => sounds.block(true)).data;
    expect(heavy.length).toBeGreaterThan(light.length);
    expect(energy(heavy)).toBeGreaterThan(energy(light));
    expect(energy(light)).toBeLessThan(energy(record((s) => s.punch()).data));
    expect(energy(heavy)).toBeLessThan(energy(record((s) => s.kick()).data));
});

test("repeated hits sound a bit different each time, but not the gong", () => {
    const sounds = createSounds(new RandomStreams(5).get("sound").next);
    const rates = (sound: () => unknown) => {
        play.mockClear();
        for (let i = 0; i < 20; i++) sound();
        return play.mock.calls.map(([, options]) => options?.rate ?? 1);
    };
    for (const hit of [sounds.punch, sounds.kick, () => sounds.block(true)]) {
        const heard = rates(hit);
        expect(new Set(heard).size).toBeGreaterThan(15);
        expect(Math.min(...heard)).toBeGreaterThan(0.9);
        expect(Math.max(...heard)).toBeLessThan(1.1);
    }
    expect(new Set(rates(sounds.gong))).toEqual(new Set([1]));
});

test("a hit is heard from where it lands", () => {
    const { next } = new RandomStreams(5).get("sound");
    const sounds = createSounds(next);
    const pan = (sound: () => void) => {
        sound();
        return play.mock.lastCall?.[1]?.pan;
    };
    expect(pan(() => sounds.punch(-0.4))).toBe(-0.4);
    expect(pan(() => sounds.kick(0.3))).toBe(0.3);
    expect(pan(() => sounds.block(true, 0.2))).toBe(0.2);
    expect(pan(() => sounds.finish())).toBe(0);
});

test("a deep, short drum announces the round, and a gong joins it to start the fight", () => {
    const drum = record((sounds) => sounds.drum()).data;
    const [, first, second] = spectrum(drum.slice(0, 2048));
    expect(first + second).toBeGreaterThan(0.5); // below 215 Hz
    // It's over when the gong comes, 45 steps later.
    expect(drum.length / sampleRate).toBeLessThan(0.75);

    const recording = new FakeBuffer({ length: 1 }) as unknown as AudioBuffer;
    const loaded: AudioBuffer[] = [];
    const { next } = new RandomStreams(5).get("sound");
    const sounds = createSounds(next, () => loaded[0]);
    const played = () => {
        play.mockClear();
        sounds.gong();
        return play.mock.calls.map(([buffer]) => buffer);
    };
    // Until the recording is loaded, there's only the drum.
    expect(played()).toHaveLength(1);
    loaded.push(recording);
    expect(played()).toHaveLength(2);
    expect(played()).toContain(recording);
});
