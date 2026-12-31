import { expect, test, vi } from "vitest";
import { ParticleEmitter, type Particle } from "./particle_emitter";
import { seededRandom } from "./random";
import { RecordingRenderer } from "./testing";
import { Container } from "./container";

test("burst ignores the index when used as a forEach callback", () => {
    const create = vi.fn(() => ({ color: "blue" }));
    const emitter = new ParticleEmitter({ create });
    [1, 2].forEach(emitter.burst, emitter);
    expect(create).toHaveBeenCalledTimes(3);
    expect(emitter.count).toBe(3);
});

test("a nested burst cannot exceed capacity or run more factories once full", () => {
    const emitter = new ParticleEmitter({ capacity: 2 });
    const create = vi.fn(() => {
        emitter.burst(2);
        return { color: "blue" };
    });
    emitter.burst(2, create);
    expect(emitter.count).toBe(2);
    expect(create).toHaveBeenCalledOnce();
});

test("each burst can set its own origin and color while sharing capacity and the random stream", () => {
    const random = vi.fn(() => 0.5);
    const emitter = new ParticleEmitter({
        capacity: 3,
        rate: 2,
        random,
        create: (next) => ({ x: 5, y: next(), color: "blue" }),
    });
    emitter.burst(1, (next) => ({ x: 25, y: next(), color: "red" }));
    emitter.burst(1, (next) => ({ x: 75, y: next(), color: "gold" }));
    emitter.logic(0.5);
    emitter.burst(1, (next) => ({ x: next() }));
    expect(random).toHaveBeenCalledTimes(3);
    const renderer = new RecordingRenderer();
    emitter.drawElement(renderer);
    expect(renderer.callsTo("fillCircle")).toEqual([
        [25, 0.5, 2, "red"],
        [75, 0.5, 2, "gold"],
        [5, 0.5, 2, "blue"],
    ]);
});

test("continuous births retain fractional steps and integrate velocity and gravity", () => {
    function run(steps: number) {
        const particles: Particle[] = [];
        const rain = new ParticleEmitter({
            rate: 4,
            gravity: 8,
            random: seededRandom(13),
            create: (random) => ({ x: random(), vx: 2, vy: 4 }),
            drawParticle: (_, p) => particles.push({ ...p }),
        });
        for (let i = 0; i < steps; i++) rain.logic(1 / steps);
        rain.drawElement(new RecordingRenderer());
        return particles;
    }
    const single = run(1),
        multiple = run(60);
    expect(single).toHaveLength(4);
    expect(single[0]).toMatchObject({ age: 0.75, y: 5.25, vy: 10 });
    expect(multiple).toHaveLength(single.length);
    for (const [i, p] of single.entries()) {
        expect(multiple[i].x).toBeCloseTo(p.x);
        expect(multiple[i].y).toBeCloseTo(p.y);
    }
});

test("capacity bounds bursts and long updates, clearing drops all live particles", () => {
    const create = vi.fn(() => ({ lifetime: 2 }));
    const emitter = new ParticleEmitter({ capacity: 5, rate: 1000, create });
    emitter.logic(10);
    expect(create).toHaveBeenCalledTimes(5);
    emitter.burst(20);
    expect(emitter.count).toBe(5);
    emitter.rate = 0;
    emitter.logic(2);
    expect(emitter.count).toBe(0);
    emitter.burst(20);
    expect(emitter.count).toBe(5);
    emitter.clear();
    expect(emitter.count).toBe(0);
    expect(() => (emitter.rate = -1)).toThrow(RangeError);
    expect(() => emitter.burst(Infinity)).toThrow(RangeError);
    expect(() => new ParticleEmitter({ capacity: 0 })).toThrow(RangeError);
});

test("particles pause and scale with their container and clone independently", () => {
    const emitter = new ParticleEmitter({
        x: 10,
        y: 20,
        create: () => ({ vx: 4, lifetime: 1, color: "blue" }),
    });
    const group = new Container({
        children: emitter,
        timeScale: 0.5,
        paused: true,
    });
    emitter.burst(1);
    group.logic(2);
    group.paused = false;
    group.logic(1);
    const copy = emitter.clone();
    group.logic(1);
    expect(emitter.count).toBe(0);
    const renderer = new RecordingRenderer();
    copy.drawElement(renderer);
    expect(renderer.callsTo("translate")).toContainEqual([10, 20]);
    expect(renderer.callsTo("fillCircle")).toEqual([[2, 0, 2, "blue"]]);
    expect(renderer.callsTo("multiplyOpacity")).toContainEqual([0.5]);
    expect(copy.getVertices()).toBeNull();
});
