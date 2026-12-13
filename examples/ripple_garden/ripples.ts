export const MAX_RIPPLES = 8;
const SPEED = 180; // pixels per second

interface Point {
    x: number;
    y: number;
}

export class Ripple {
    radius = 0;

    constructor(
        readonly x: number,
        readonly y: number,
        readonly reach: number,
    ) {}

    get strength() {
        return 1 - (this.radius / this.reach) ** 2;
    }

    // Test the whole band swept out since the last update. Even a slow frame
    // must hit a pad once, including one directly under the drop.
    advance<T extends Point>(dt: number, pads: T[], hit: (pad: T) => void) {
        const previous = this.radius;
        this.radius = Math.min(this.reach, previous + dt * SPEED);
        if (this.radius <= previous) {
            return;
        }
        for (const pad of pads) {
            const distance = Math.hypot(pad.x - this.x, pad.y - this.y);
            if (
                distance <= this.radius &&
                (previous === 0 || distance > previous)
            ) {
                hit(pad);
            }
        }
    }
}
