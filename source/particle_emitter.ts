import { Element, type ElementArgs } from "./element.js";
import * as Game from "./game.js";
import type { Renderer } from "./renderer/renderer.js";
import type { SeededRandom } from "./random.js";
import { hasReached } from "./time.js";

/** Positions are local to the emitter, velocities are in pixels per second. */
export interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    age: number;
    lifetime: number;
    size: number;
    color: string;
}

export interface ParticleEmitterArgs extends ElementArgs {
    /** Particles per second. Set to zero for bursts only. */
    rate?: number;
    /** Maximum live particles and maximum spawn attempts per update. Defaults to 256. */
    capacity?: number;
    /** Vertical acceleration in pixels per second squared. */
    gravity?: number;
    random?: SeededRandom | (() => number);
    /** Set initial properties for each new particle. Lifetime defaults to one second. */
    create?: (random: () => number) => Partial<Omit<Particle, "age">>;
    /** Draw in emitter coordinates. Defaults to a fading circle. */
    drawParticle?: (renderer: Renderer, particle: Readonly<Particle>) => void;
}

function drawCircle(renderer: Renderer, p: Readonly<Particle>) {
    renderer.save();
    renderer.multiplyOpacity(1 - p.age / p.lifetime);
    renderer.fillCircle(p.x, p.y, p.size, p.color);
    renderer.restore();
}

/**
 * One element for a continuous effect or repeated bursts. Particles have no collision shapes.
 * In the `snake` example, the factory passed to `burst()` starts each burst at the apple the snake just ate.
 */
export class ParticleEmitter extends Element {
    readonly capacity: number;
    gravity: number;
    private frequency = 0;
    private remainder = 0;
    private particles: Particle[] = [];
    private elapsed = 0; // in the current logic step
    private readonly random: () => number;
    private readonly create: ParticleEmitterArgs["create"];
    private readonly drawParticle: NonNullable<
        ParticleEmitterArgs["drawParticle"]
    >;

    constructor(args: ParticleEmitterArgs = {}) {
        super(args);
        this.logicEnabled = args.logicEnabled ?? true;
        this.capacity = args.capacity ?? 256;
        if (!Number.isSafeInteger(this.capacity) || this.capacity < 1)
            throw new RangeError(
                "Expected a positive integer particle capacity",
            );
        this.rate = args.rate ?? 0;
        this.gravity = args.gravity ?? 0;
        this.random =
            typeof args.random === "function"
                ? args.random
                : (args.random?.next ?? Math.random);
        this.create = args.create;
        this.drawParticle = args.drawParticle ?? drawCircle;
    }

    get count() {
        return this.particles.length;
    }
    get rate() {
        return this.frequency;
    }
    set rate(value: number) {
        if (!(Number.isFinite(value) && value >= 0))
            throw new RangeError(
                "Expected a finite, non-negative particle rate",
            );
        this.frequency = value;
    }

    clear() {
        this.particles.length = 0;
        this.remainder = 0;
    }

    /** Add particles up to the capacity. */
    burst(count: number): void;
    /** An optional factory replaces `create` for this burst only. */
    burst(count: number, create?: ParticleEmitterArgs["create"]): void;
    burst(count: number, create?: ParticleEmitterArgs["create"]) {
        if (!Number.isSafeInteger(count) || count < 0)
            throw new RangeError("Expected a non-negative integer burst size");
        // forEach passes the array index as the second argument.
        if (typeof create !== "function") create = undefined;
        const n = Math.min(count, this.capacity - this.count);
        for (let i = 0; i < n && this.count < this.capacity; i++)
            this.spawn(0, create);
    }

    private spawn(age: number, create = this.create) {
        const init = create?.call(this, this.random);
        // The factory may have filled the remaining slots with another burst.
        if (this.count >= this.capacity) return;
        const lifetime = init?.lifetime ?? 1;
        if (!(Number.isFinite(lifetime) && lifetime > 0))
            throw new RangeError(
                "Expected a positive, finite particle lifetime",
            );
        if (hasReached(age, lifetime)) return;
        const particle = {
            x: init?.x ?? 0,
            y: init?.y ?? 0,
            vx: init?.vx ?? 0,
            vy: init?.vy ?? 0,
            size: init?.size ?? 2,
            color: init?.color ?? "white",
            age: 0,
            lifetime,
        };
        this.move(particle, age);
        this.particles.push(particle);
    }

    private move(p: Particle, dt: number) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += (p.vy + 0.5 * this.gravity * dt) * dt;
        p.vy += this.gravity * dt;
    }

    /** @internal */
    override _savePrevious() {
        super._savePrevious();
        this.elapsed = 0;
    }

    override logic(deltaTime: number) {
        this.elapsed += deltaTime;
        let live = 0;
        for (const p of this.particles) {
            if (hasReached(p.age + deltaTime, p.lifetime)) continue;
            this.move(p, deltaTime);
            this.particles[live++] = p;
        }
        this.particles.length = live;
        if (!this.rate) return;

        // Space births across this update and drop excess work on a stalled frame.
        const total = this.remainder + deltaTime * this.rate;
        const births = Math.floor(total + 1e-9);
        this.remainder = Math.max(0, total - births);
        for (
            let i = Math.min(this.capacity, births) - 1;
            i >= 0 && this.count < this.capacity;
            i--
        ) {
            this.spawn((i + this.remainder) / this.rate);
        }
    }

    override updateVertices() {
        this.vertices = null;
    }

    override drawElement(renderer: Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        // With a fixed update rate, draw between the last two steps, like the other elements.
        const behind = this._has_previous
            ? (1 - Game._getRenderAlpha()) * this.elapsed
            : 0;
        for (const particle of this.particles) {
            if (!behind) {
                this.drawParticle(renderer, particle);
            } else if (particle.age >= behind) {
                const earlier = { ...particle };
                this.move(earlier, -behind);
                this.drawParticle(renderer, earlier);
            }
        }
        renderer.restore();
    }

    /** Copy the live particles. Future births share the generator and callbacks. */
    override clone() {
        const copy = new ParticleEmitter({
            x: this.x,
            y: this.y,
            capacity: this.capacity,
            rate: this.rate,
            gravity: this.gravity,
            random: this.random,
            create: this.create,
            drawParticle: this.drawParticle,
        });
        this._copyPropertiesTo(copy);
        copy.remainder = this.remainder;
        copy.particles = this.particles.map((p) => ({ ...p }));
        return copy;
    }
}
