import { expect, test } from "vitest";
import { RandomStreams } from "./random";
import { Round } from "../examples/iron_clash/combat";

test("stream lookup is stable across creation order and supports restoring a saved state", () => {
    const a = new RandomStreams(42),
        b = new RandomStreams(42);
    a.get("visual").next();
    const cpu = a.get("cpu");
    expect(cpu).toBe(a.get("cpu"));
    expect(cpu.next()).toBe(b.get("cpu").next());
    const before = cpu.getState();
    const roll = cpu.int(0, 100);
    cpu.setState(before);
    expect(cpu.int(0, 100)).toBe(roll);
    expect(a.get("visual").getState()).not.toBe(b.get("cpu").getState());
    expect(new RandomStreams(43).get("cpu").next()).not.toBe(
        new RandomStreams(42).get("cpu").next(),
    );
});

test("the same CPU decisions survive a different number of visual effects", () => {
    function replay(extraEffects: number) {
        const streams = new RandomStreams(237);
        const round = new Round("Kael", streams.get("cpu").next);
        const frames = [];
        for (let i = 0; i < 600; i++) {
            for (let j = 0; j < extraEffects; j++) streams.get("sparks").next();
            round.step(i % 35 === 0 ? { attack: "punch" } : {});
            frames.push([
                round.cpu.x,
                round.cpu.move,
                round.cpu.guarding,
                round.cpu.health,
                round.player.health,
            ]);
        }
        return frames;
    }
    expect(replay(30)).toEqual(replay(0));
});
