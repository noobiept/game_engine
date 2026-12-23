import { Game } from "../shared";

// A quiet looping arpeggio and a short chirp. Synthesize once, then control the two groups independently.
export function mixer() {
    if (!Game.Sound.isAvailable() || typeof AudioBuffer === "undefined") return;
    function sample(seconds: number, tone: (t: number) => number) {
        const sampleRate = 22050;
        const buffer = new AudioBuffer({
            sampleRate,
            length: sampleRate * seconds,
        });
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = tone(i / sampleRate);
        return buffer;
    }
    const notes = [
        220, 330, 440, 494, 392, 330, 247, 294, 196, 294, 392, 440, 392, 330,
        294, 247,
    ];
    const loop = sample(4, (t) => {
        const dt = t % 0.25;
        const note = notes[Math.floor(t * 4)];
        return (
            Math.sin(2 * Math.PI * dt * note) *
            Math.sin(Math.PI * dt * 4) ** 2 *
            0.24
        );
    });
    const laser = sample(
        0.12,
        (t) =>
            Math.sin(2 * Math.PI * t * (940 - 3400 * t)) *
            Math.min(1, t * 600) *
            (1 - t / 0.12) ** 3,
    );
    let music: Game.Sound.SoundInstance | null = null;
    return {
        play() {
            if (music) music.resume();
            else music = Game.Sound.play(loop, { group: "music", loop: true });
        },
        pause() {
            music?.pause();
        },
        fire(weapon: number) {
            Game.Sound.play(laser, {
                group: "effects",
                rate: [1, 0.65, 0.36][weapon],
                volume: 0.3,
            });
        },
    };
}
