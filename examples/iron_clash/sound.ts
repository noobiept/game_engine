import { Game } from "../shared";

// Synthesize a few short arcade sounds once and play them through the engine.
export function createSounds(random: () => number) {
    function sample(seconds: number, wave: (t: number) => number) {
        if (!Game.Sound.isAvailable() || typeof AudioBuffer === "undefined")
            return () => {};
        const sampleRate = 22050;
        const buffer = new AudioBuffer({
            length: Math.ceil(sampleRate * seconds),
            sampleRate,
        });
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
            const t = i / sampleRate;
            data[i] = wave(t) * Math.min(1, t * 900) * (1 - t / seconds) ** 3;
        }
        return () => Game.Sound.play(buffer, { volume: 0.38 });
    }
    const tone = (frequency: number, t: number) =>
        Math.sin(2 * Math.PI * frequency * t);
    const thud = (t: number) =>
        tone(59, t + 0.03 * (1 - Math.exp(-80 * t))) +
        (random() - 0.5) * 1.4 * Math.exp(-27 * t);
    return {
        bell: sample(
            1.25,
            (t) =>
                0.5 * tone(740, t) +
                0.25 * tone(1190, t) +
                0.18 * tone(1840, t),
        ),
        punch: sample(0.17, (t) => thud(t * 1.45)),
        kick: sample(0.32, thud),
        block: sample(0.14, (t) => 0.5 * tone(510, t) + 0.4 * tone(713, t)),
        finish: sample(
            0.85,
            (t) => thud(t * 0.77) + 0.32 * tone(96 - t * 48, t),
        ),
    };
}
