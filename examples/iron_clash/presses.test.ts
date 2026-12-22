import { expect, test } from "vitest";
import type { Input } from "./combat";
import { Presses } from "./presses";

function record(inputs: Input[], presses = new Presses(), from = 0) {
    inputs.forEach((input, i) => presses.record(from + i, input));
    return presses;
}

const lines = (presses: Presses, step: number) =>
    presses.list(step).map(({ label, frames }) => `${label} ${frames}`);

const hold = (steps: number, input: Input): Input[] =>
    Array.from({ length: steps }, () => input);

test("lists what was pressed, from the newest, and for how many frames", () => {
    const presses = record([
        ...hold(12, { direction: 1 }),
        ...hold(5, {}),
        { attack: "punch" },
        ...hold(3, {}),
        { crouch: true, attack: "kick" },
        ...hold(7, { crouch: true }),
    ]);
    expect(lines(presses, 29)).toEqual(["↓ Kick 8", "Punch 1", "→ 12"]);
});

test("a new direction or attack is a new line, also in the same direction after letting go", () => {
    const presses = record([
        { direction: 1 },
        {},
        { direction: 1 },
        { direction: 1, jump: true },
        { direction: -1, crouch: true },
        { direction: -1, crouch: true, attack: "special" },
        { direction: -1, crouch: true, attack: "special" },
    ]);
    expect(lines(presses, 7)).toEqual([
        "↙ Special 1",
        "↙ Special 1",
        "↙ 1",
        "↗ 1",
        "→ 1",
        "→ 1",
    ]);
});

test("goes back in time with the fight", () => {
    const presses = record([
        ...hold(10, { direction: -1 }),
        { attack: "kick" },
        ...hold(9, { jump: true }),
    ]);
    expect(lines(presses, 20)).toEqual(["↑ 9", "Kick 1", "← 10"]);
    expect(lines(presses, 13)).toEqual(["↑ 2", "Kick 1", "← 10"]);
    expect(lines(presses, 4)).toEqual(["← 4"]);
    expect(lines(presses, 0)).toEqual([]);
    // Playing on from there replaces what came after it.
    record(hold(2, { direction: -1 }), presses, 4);
    record([{ attack: "punch" }], presses, 6);
    expect(lines(presses, 7)).toEqual(["Punch 1", "← 6"]);
});

test("only has the last ones, and forgets very old ones", () => {
    const presses = new Presses();
    for (let i = 0; i < 5000; i++) presses.record(i, { attack: "punch" });
    expect(presses.list(5000)).toHaveLength(10);
    expect(presses.list(4500)).toHaveLength(10);
    expect(presses.list(20)).toHaveLength(0);
});
