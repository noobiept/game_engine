import { hasReached } from "./time.js";

/** Local time for a simulation or a container's child updates, in seconds. */
export class Clock {
    private scale = 1;
    private remaining = 0;

    get timeScale() {
        return this.scale;
    }

    set timeScale(value: number) {
        if (!(Number.isFinite(value) && value >= 0))
            throw new RangeError("Expected a finite, non-negative time scale");
        this.scale = value;
    }

    /** Seconds left in the freeze, measured in the parent clock's time. */
    get frozenFor() {
        return this.remaining;
    }

    /** Overlapping freezes end when the longest one expires. */
    freeze(seconds: number) {
        if (!(Number.isFinite(seconds) && seconds >= 0))
            throw new RangeError(
                "Expected a finite, non-negative freeze duration",
            );
        this.remaining = Math.max(this.remaining, seconds);
    }

    /** Return elapsed local time, retaining any part of the step past a freeze. */
    advance(deltaTime: number) {
        if (!(Number.isFinite(deltaTime) && deltaTime >= 0))
            throw new RangeError("Expected a finite, non-negative time step");
        if (this.remaining > 0) {
            if (hasReached(this.remaining, deltaTime)) {
                this.remaining = hasReached(deltaTime, this.remaining)
                    ? 0
                    : this.remaining - deltaTime;
                return 0;
            }
            deltaTime -= this.remaining;
            this.remaining = 0;
        }
        return deltaTime * this.scale;
    }
}
