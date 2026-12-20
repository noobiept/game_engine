interface VelocityOptions {
    /** Maximum speed in pixels per second. */
    speed: number;
    /** Rates in pixels per second squared. Omit either rate for an instant change. */
    acceleration?: number;
    deceleration?: number;
}

/** Steer immediately. Releasing the controls brakes along the last direction. */
export class Velocity {
    private speed = 0;
    private directionX = 0;
    private directionY = 0;

    constructor(private readonly options: VelocityOptions) {
        const {
            speed,
            acceleration = Infinity,
            deceleration = Infinity,
        } = options;
        if (
            !Number.isFinite(speed) ||
            !(speed > 0 && acceleration > 0 && deceleration > 0)
        ) {
            throw new RangeError("Speed and movement rates must be positive.");
        }
    }

    stop() {
        this.speed = 0;
    }

    /** Return displacement for this step. The caller handles walls and input. */
    update(x: number, y: number, seconds: number) {
        const length = Math.hypot(x, y);
        if (length) {
            this.directionX = x / length;
            this.directionY = y / length;
        }

        const target = length ? this.options.speed : 0;
        const rate =
            (length ? this.options.acceleration : this.options.deceleration) ??
            Infinity;
        const before = this.speed;
        const duration = Math.abs(target - before) / rate;
        const ramp = Math.min(seconds, duration);
        this.speed =
            seconds >= duration
                ? target
                : before + (length ? rate : -rate) * ramp;

        // Integrate the ramp and any time left at the target speed separately.
        const distance =
            ((before + this.speed) * ramp) / 2 + target * (seconds - ramp);
        return { x: this.directionX * distance, y: this.directionY * distance };
    }
}
