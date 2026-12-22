import { setTimeScale, type Timeline } from "../../source/index";
import type { Hit, Inputs, RoundState } from "./combat";

const LEAD = 60; // Steps shown before the last contact, enough for a combo.
const FALL = 60;

// How far a rewind goes back per update: slowly at first, a bit further each time, and slower again before it stops.
const SLOWEST = 0.3;
const FASTEST = 3;
const ACCELERATION = 0.07;
const BRAKING = 0.18;
// From here on a fighter who fell lies still, so a rewind can start at this moment without a visible jump.
const STILL = 16;

export type RoundTimeline = Timeline<Inputs, RoundState, Hit[]>;
/** What's needed to watch a round again. */
export type Recording = Pick<
    RoundTimeline,
    "start" | "end" | "position" | "seek" | "replay"
>;

/** Goes back in time: through the fall after a knockout, and then through the fight. */
export class Rewind {
    private speed: number;
    private position: number; // In steps, with the updates of the fall after the last one.
    /** How far the last update went back. */
    moved = 0;

    constructor(
        private readonly timeline: Recording,
        public endTime: number,
        private readonly fastest = FASTEST,
    ) {
        this.endTime = Math.min(endTime, STILL);
        this.position = timeline.position + this.endTime;
        // Only someone lying still needs a slow start.
        this.speed = this.endTime ? SLOWEST : fastest;
    }

    update(from = this.timeline.start) {
        const { timeline } = this;
        const left = this.position - from;
        this.moved = Math.min(this.speed, SLOWEST + left * BRAKING, left);
        this.position -= this.moved;
        this.speed = Math.min(this.fastest, this.speed + ACCELERATION);
        this.endTime = Math.max(0, this.position - timeline.end);
        // The fight only has whole steps.
        const step = Math.round(this.position);
        if (step < timeline.position) timeline.seek(step);
    }
}

// Play a knockout backwards, then again in slow motion. The fight ends on the
// step of the last contact, and `endTime` counts the updates of the fall after it.
export class Replay {
    private phase: "rewind" | "fight" | "fall" | "done" = "rewind";

    private readonly rewind: Rewind;

    constructor(
        private readonly timeline: Recording,
        public endTime: number,
    ) {
        this.rewind = new Rewind(timeline, endTime);
    }

    get rewinding() {
        return this.phase === "rewind";
    }

    get done() {
        return this.phase === "done";
    }

    /** How far the animations moved on in the last update. */
    get direction() {
        return this.rewinding ? -this.rewind.moved : 1;
    }

    /** Advance by one update of the game, and return the hits to show. */
    update(): Hit[] {
        const { timeline } = this;
        if (this.phase === "rewind") {
            const from = Math.max(timeline.start, timeline.end - LEAD);
            this.rewind.update(from);
            this.endTime = this.rewind.endTime;
            if (timeline.position === from) {
                this.phase = "fight";
                this.slowDown();
            }
        } else if (this.phase === "fight") {
            const hits = timeline.replay() ?? [];
            this.slowDown();
            if (timeline.position === timeline.end) this.phase = "fall";
            return hits;
        } else if (this.phase === "fall") {
            this.endTime++;
            setTimeScale(Math.min(1, 0.2 + this.endTime / FALL));
            if (this.endTime >= FALL) this.skip();
        }
        return [];
    }

    skip() {
        this.timeline.seek(this.timeline.end);
        this.leave();
    }

    /** Stop at the moment it's showing. */
    leave() {
        this.phase = "done";
        setTimeScale(1);
    }

    // Slow down gradually over the last windup.
    private slowDown() {
        const left = this.timeline.end - this.timeline.position;
        setTimeScale(0.2 + 0.5 * Math.min(1, left / 24));
    }
}
