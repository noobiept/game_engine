import { Game } from "../shared";

// Synthesize a few short arcade sounds once and play them through the engine. Only the gong is a recording.
export function createSounds(
    random: () => number,
    recordedGong: () => AudioBuffer | undefined = () => undefined,
) {
    /** With `vary`, it's a bit higher or lower each time, so that repeated hits don't all sound the same. */
    function sample(
        seconds: number,
        wave: (t: number) => number,
        vary = 0,
    ): (pan?: number, loudness?: number) => void {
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
        return (pan = 0, loudness = 1) =>
            Game.Sound.play(buffer, {
                volume: 0.38 * loudness,
                rate: 1 + (random() * 2 - 1) * vary,
                pan,
            });
    }
    const VARY = 0.08; // a bit more than a semitone
    const tone = (frequency: number, t: number) =>
        Math.sin(2 * Math.PI * frequency * t);
    const thud = (t: number) =>
        tone(59, t + 0.03 * (1 - Math.exp(-80 * t))) +
        (random() - 0.5) * 1.4 * Math.exp(-27 * t);

    // Forearms that catch a strike: a sharp crack, the knock of the bracers and a short thud. It's over sooner than
    // a hit, and has more of the middle frequencies.
    function guard(volume: number, low: number, knock: number, fade: number) {
        let last = 0;
        let muffled = 0;
        return (t: number) => {
            const noise = random() * 2 - 1;
            const crack = noise - last;
            last = noise;
            muffled += (noise - muffled) * 0.24;
            const rattle =
                tone(knock, t) + tone(knock * 1.62, t) + tone(knock * 2.57, t);
            return (
                volume *
                (0.75 *
                    tone(low, t + (1 - Math.exp(-45 * t)) / 45) *
                    Math.exp(-fade * t) +
                    1.5 * muffled * Math.exp(-1.5 * fade * t) +
                    0.7 * crack * Math.exp(-130 * t) +
                    0.3 * rattle * Math.exp(-85 * t))
            );
        };
    }
    const lightBlock = sample(0.18, guard(0.65, 130, 880, 22), VARY);
    const heavyBlock = sample(0.3, guard(0.75, 90, 610, 13), VARY);

    const drum = sample(
        0.7,
        (t) =>
            1.3 *
                tone(68, t + (1 - Math.exp(-28 * t)) / 28) *
                Math.exp(-6 * t) +
            0.5 * tone(157, t) * Math.exp(-16 * t) +
            (random() - 0.5) * 1.1 * Math.exp(-70 * t),
    );
    return {
        drum,
        gong() {
            drum(0, 0.7);
            const recording = recordedGong();
            if (recording) Game.Sound.play(recording, { volume: 0.31 });
        },
        punch: sample(0.17, (t) => thud(t * 1.45), VARY),
        kick: sample(0.32, thud, VARY),
        block: (heavy: boolean, pan?: number) =>
            heavy ? heavyBlock(pan) : lightBlock(pan),
        finish: sample(
            0.85,
            (t) => thud(t * 0.77) + 0.32 * tone(96 - t * 48, t),
        ),
    };
}
