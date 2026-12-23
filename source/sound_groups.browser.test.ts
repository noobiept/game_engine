import { expect, test, vi } from "vitest";
import * as Sound from "./sound";

test("the rendered mix combines live group, per-sound and master levels", async () => {
    const ctx = new OfflineAudioContext(2, 1024, 44100);
    vi.stubGlobal(
        "AudioContext",
        class {
            constructor() {
                return ctx;
            }
        },
    );
    try {
        Sound.init();
        const music = ctx.createBuffer(2, 1024, 44100);
        music.getChannelData(0).fill(1);
        const effects = ctx.createBuffer(2, 1024, 44100);
        effects.getChannelData(1).fill(1);
        const first = Sound.play(music, {
            group: "music",
            volume: 0.5,
            loop: true,
        });
        if (!first) throw new Error("Could not play the test buffer");
        first.pause();
        Sound.setGroupGain("music", 0.25);
        first.resume();
        Sound.play(music, { group: "music", volume: 0.5 });
        Sound.play(effects, { group: "effects" });
        Sound.setGroupGain("effects", 0);
        Sound.play(effects, { volume: 0.125 });
        Sound.setGlobalGain(0.5);
        const mix = await ctx.startRendering();
        expect(mix.getChannelData(0)[512]).toBeCloseTo(0.125);
        expect(mix.getChannelData(1)[512]).toBeCloseTo(0.0625);
        expect(first.volume).toBe(0.5);

        // the value of a mute checkbox, or the text of a slider, straight from the page
        const gains = [false, "0.5", true] as unknown as number[];
        const set = gains.map((gain) => [
            Sound.setGlobalGain(gain),
            Sound.getGlobalGain(),
        ]);
        expect(set).toEqual([
            [true, 0],
            [true, 0.5],
            [true, 1],
        ]);
    } finally {
        vi.unstubAllGlobals();
    }
});
