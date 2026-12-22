import { setTimeScale, type Timeline } from "../../source/index";
import type { Hit, Input, RoundState } from "./combat";

const LEAD = 60; // Steps shown before the last contact, enough for a combo.
const REWIND_SPEED = 3; // Steps back per update.
const FALL = 60;

export type RoundTimeline = Timeline<Input, RoundState, Hit[]>;

// Play a knockout backwards, then again in slow motion. The fight ends on the
// step of the last contact, and `endTime` counts the updates of the fall after it.
export class Replay {
    private phase: "rewind" | "fight" | "fall" | "done" = "rewind";

    constructor(
        private readonly timeline: RoundTimeline,
        public endTime: number,
    ) {}

    get rewinding() {
        return this.phase === "rewind";
    }

    get done() {
        return this.phase === "done";
    }

    /** How far the animations move on in this update. */
    get direction() {
        return this.rewinding ? -REWIND_SPEED : 1;
    }

    /** Advance by one update of the game, and return the hits to show. */
    update(): Hit[] {
        const { timeline } = this;
        if (this.phase === "rewind") {
            const from = Math.max(timeline.start, timeline.end - LEAD);
            if (this.endTime > 0) {
                this.endTime = Math.max(0, this.endTime - REWIND_SPEED);
            } else {
                timeline.seek(Math.max(from, timeline.position - REWIND_SPEED));
            }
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
        this.phase = "done";
        setTimeScale(1);
    }

    // Slow down gradually over the last windup.
    private slowDown() {
        const left = this.timeline.end - this.timeline.position;
        setTimeScale(0.2 + 0.5 * Math.min(1, left / 24));
    }
}
