import type { Input } from "./combat";

// By row (up, level, down) and column (left, neither, right).
const arrows = ["↖↑↗", "← →", "↙↓↘"];
const names = { punch: "Punch", kick: "Kick", special: "Special" };
const LINES = 10;
const CAPACITY = 1000;

interface Press {
    start: number;
    end: number; // the step after the last one
    label: string;
}

/** What a player pressed, by the steps of the fight, so that it goes back in time with it. */
export class Presses {
    private presses: Press[] = []; // from the oldest

    /** After going back, this replaces what came later. */
    record(step: number, { direction = 0, jump, crouch, attack }: Input) {
        const { presses } = this;
        while (presses.length && presses[presses.length - 1].start >= step)
            presses.pop();
        const last = presses[presses.length - 1] as Press | undefined;
        if (last) last.end = Math.min(last.end, step);

        const arrow =
            arrows[jump ? 0 : crouch ? 2 : 1][Math.sign(direction) + 1].trim();
        if (!attack && !arrow) return;
        // An attack is a single press, so the direction goes on in the same line.
        if (last?.end === step && !attack && last.label.startsWith(arrow)) {
            last.end++;
            return;
        }
        const label = [arrow, attack && names[attack]]
            .filter(Boolean)
            .join(" ");
        presses.push({ start: step, end: step + 1, label });
        if (presses.length > CAPACITY) presses.shift();
    }

    /** The last lines before a step, from the newest, with the number of steps that each was held. */
    list(step: number) {
        return this.presses
            .filter(({ start }) => start < step)
            .slice(-LINES)
            .reverse()
            .map(({ start, end, label }) => ({
                label,
                frames: Math.min(end, step) - start,
            }));
    }
}
