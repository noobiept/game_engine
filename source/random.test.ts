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

test("restoring a snapshot forgets speculative streams but keeps their handles usable", () => {
    const random = new RandomStreams(123);
    random.get("rain").next();
    const before = random.getState();
    const speculative = random.get("block");
    const first = speculative.next();
    const after = random.getState();
    random.setState(before);
    expect(random.getState()).toEqual(before);
    expect(speculative.next()).toBe(first);
    expect(random.getState()).toEqual(after);
    random.setState(before);
    expect(random.get("block")).toBe(speculative);
    expect(speculative.next()).toBe(first);
});

test("snapshots serialize identically in different creation orders, even for built-in property names", () => {
    const a = new RandomStreams(5);
    const b = new RandomStreams(5);
    const names = ["weather", "cpu", "__proto__", "constructor"];
    for (const name of names) a.get(name).next();
    for (const name of names.reverse()) b.get(name).next();
    const state = a.getState();
    expect(Object.keys(state)).toHaveLength(4);
    expect(JSON.stringify(state)).toBe(JSON.stringify(b.getState()));
    b.setState({});
    expect(b.getState()).toEqual({});
    b.setState(state);
    expect(b.getState()).toEqual(state);
});
