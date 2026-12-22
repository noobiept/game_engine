import { expect, test } from "vitest";
import { type PlayOptions, SoundInstance } from "./sound";

/** How loud a sound of 1 is on the left and on the right. */
async function hear(
    options?: PlayOptions,
    channels = 1,
    change?: (sound: SoundInstance) => void,
) {
    const ctx = new OfflineAudioContext(2, 1024, 44100);
    const master = ctx.createGain();
    master.connect(ctx.destination);
    const buffer = ctx.createBuffer(channels, 1024, 44100);
    for (let i = 0; i < channels; i++) buffer.getChannelData(i).fill(1);
    const sound = new SoundInstance(
        ctx as unknown as AudioContext,
        master,
        buffer,
        options,
    );
    change?.(sound);
    const heard = await ctx.startRendering();
    const [left, right] = [0, 1].map((i) => heard.getChannelData(i)[1000]);
    return { left, right, sound };
}

test("a sound is in the middle by default", async () => {
    const { left, right, sound } = await hear();
    expect([left, right, sound.pan]).toEqual([1, 1, 0]);
});

test("a sound comes from the side it's panned to", async () => {
    const some = await hear({ pan: 0.5 });
    expect(some.sound.pan).toBe(0.5);
    expect(some.right).toBeGreaterThan(some.left * 1.5);
    expect(some.left).toBeGreaterThan(0.2);

    const mirrored = await hear({ pan: -0.5 });
    expect(mirrored.left).toBeCloseTo(some.right, 4);
    expect(mirrored.right).toBeCloseTo(some.left, 4);

    const all = await hear({ pan: 1 });
    expect(all.left).toBeCloseTo(0, 4);
});

test("it's as loud everywhere, and with the volume of the sound", async () => {
    for (const pan of [-1, -0.3, 0.01, 0.6]) {
        const { left, right, sound } = await hear({ pan, volume: 0.5 });
        expect(left ** 2 + right ** 2).toBeCloseTo(0.5, 3);
        expect(sound.volume).toBe(0.5);
    }
});

test("the pan can change while the sound plays, and go back to the middle", async () => {
    const moved = await hear({}, 1, (sound) => (sound.pan = -1));
    expect(moved.right).toBeCloseTo(0, 4);
    for (const channels of [1, 2]) {
        const { left, right } = await hear({ pan: 1 }, channels, (sound) => {
            sound.pan = 0;
        });
        expect(left).toBeCloseTo(1, 4);
        expect(right).toBeCloseTo(1, 4);
    }
});

test("a pan beyond the sides stays at the side, but it has to be a number", async () => {
    expect((await hear({ pan: -7 })).sound.pan).toBe(-1);
    expect((await hear({ pan: 7 })).sound.pan).toBe(1);
    await expect(hear({ pan: NaN })).rejects.toThrow(RangeError);
});
