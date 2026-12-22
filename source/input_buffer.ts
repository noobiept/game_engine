import { hasReached } from "./time.js";

/** The age in seconds of each buffered press. */
export type InputBufferState<Action extends string> = readonly (readonly [
    action: Action,
    age: number,
])[];

/** Keeps the most recent unconsumed press per action. All times are in game seconds. */
export class InputBuffer<Action extends string> {
    private readonly ages = new Map<Action, number>();

    constructor(readonly window = 0.15) {
        if (!(window > 0 && Number.isFinite(window)))
            throw new RangeError("Expected a positive input window");
    }

    press(action: Action) {
        this.ages.set(action, 0);
    }

    /** Advance at the end of a simulation step. Skip this during hitstop. */
    advance(deltaTime: number) {
        if (!(deltaTime >= 0 && Number.isFinite(deltaTime)))
            throw new RangeError("Expected a non-negative time step");
        for (const [action, age] of this.ages)
            this.ages.set(action, age + deltaTime);
    }

    /** The window excludes its end, so 8/60 accepts exactly eight 60 Hz updates. */
    wasPressedWithin(action: Action, seconds = this.window) {
        const age = this.ages.get(action);
        return age !== undefined && seconds > 0 && !hasReached(age, seconds);
    }

    /** Return true once for a press inside the window. */
    consumePress(action: Action, seconds = this.window) {
        return (
            this.wasPressedWithin(action, seconds) && this.ages.delete(action)
        );
    }

    clear() {
        this.ages.clear();
    }

    /** Copy the buffered presses, to return to them with `setState()`. */
    getState(): InputBufferState<Action> {
        return [...this.ages];
    }

    setState(state: InputBufferState<Action>) {
        this.ages.clear();
        for (const [action, age] of state) this.ages.set(action, age);
    }
}
