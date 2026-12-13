import { expect, test, vi } from "vitest";
import { Ripple } from "../examples/ripple_garden/ripples";

test("a wave hits each lily once, including at its origin and exactly on a frame boundary", () => {
    const wave = new Ripple(10, 20, 100);
    const pads = [
        { x: 10, y: 20 },
        { x: 10, y: 38 },
        { x: 40, y: 60 },
    ];
    const hit = vi.fn();
    wave.advance(0, pads, hit);
    expect(hit).not.toHaveBeenCalled();
    wave.advance(0.1, pads, hit);
    expect(hit.mock.calls).toEqual([[pads[0]], [pads[1]]]);
    wave.advance(0.2, pads, hit);
    expect(hit.mock.calls).toEqual([[pads[0]], [pads[1]], [pads[2]]]);
});

test("a long frame sweeps all the way to the edge and stops there", () => {
    const wave = new Ripple(0, 0, 60);
    const pads = [
        { x: 36, y: 48 },
        { x: 61, y: 0 },
    ];
    const hit = vi.fn();
    wave.advance(1, pads, hit);
    wave.advance(1, pads, hit);
    expect(hit.mock.calls).toEqual([[pads[0]]]);
    expect(wave.strength).toBe(0);
});
