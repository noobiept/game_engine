import { expect, test } from "vitest";
import { RandomStreams } from "./random";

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
