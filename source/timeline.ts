/**
 * What a `Timeline` records: anything that advances one step at a time from the given input, always in the same way
 * from the same state. Keep the effects (particles, sounds) out of `step()`, and return what they need instead.
 */
export interface Simulation<Input, State, Result = unknown> {
    step(input: Input): Result;
    /** Copy everything that later steps depend on. The next steps can't change the copy. */
    getState(): State;
    /** Return to a copied state, without keeping it: it can be restored again later. */
    setState(state: State): void;
}

export interface TimelineArgs {
    /** Steps between the saved states (60 by default). Lower values seek faster and use more memory. */
    interval?: number;
    /** The least number of steps to keep, 3600 by default. Older steps are forgotten. Use `Infinity` to keep them all. */
    capacity?: number;
}

/**
 * Records a simulation while it runs, to rewind it, replay it, or continue from an earlier step. It keeps every input
 * and a copy of the state now and then. To reach a step, it restores the last copy before it, and repeats the inputs
 * from there.
 *
 *     const timeline = new Game.Timeline( fight ); // has `step()`, `getState()` and `setState()`
 *
 *         // on each fixed step of the game
 *     const hits = timeline.step( input );
 *
 *         // show the last second again
 *     timeline.seek( timeline.end - 60 );
 *     timeline.replay(); // one step, with the recorded input
 *
 *         // or play on from there, which replaces what came after it
 *     timeline.step( input );
 *
 * It only repeats the same steps if the simulation is deterministic: use a fixed timestep, get the random numbers from
 * a seeded generator, and save its state too (see `RandomStreams.getState()`).
 *
 * Examples -- `iron_clash`
 */
export class Timeline<Input, State, Result = unknown> {
    private readonly interval: number;
    private readonly capacity: number;
    private inputs: Input[] = []; // the first one is for the step after `start`
    private snapshots: { position: number; state: State }[] = []; // from the oldest, which is at `start`
    private current = 0;

    /** Starts at the simulation's current state, as step 0. */
    constructor(
        private readonly simulation: Simulation<Input, State, Result>,
        args: TimelineArgs = {},
    ) {
        const { interval = 60, capacity = 3600 } = args;
        if (!(Number.isSafeInteger(interval) && interval > 0))
            throw new RangeError("Expected a positive whole interval");
        if (!(
            capacity === Infinity ||
            (Number.isSafeInteger(capacity) && capacity > 0)
        ))
            throw new RangeError("Expected a positive whole capacity");
        this.interval = interval;
        this.capacity = capacity;
        this.snapshots.push({ position: 0, state: simulation.getState() });
    }

    /** The oldest step that can still be reached. */
    get start() {
        return this.snapshots[0].position;
    }

    /** The step the simulation is at now. */
    get position() {
        return this.current;
    }

    /** The last recorded step. */
    get end() {
        return this.start + this.inputs.length;
    }

    /** Advance the simulation and record the input. After going back, this replaces the steps that came later. */
    step(input: Input): Result {
        this.dropLaterSteps();
        this.inputs.push(input);
        const result = this.advance(input);
        const last = this.snapshots[this.snapshots.length - 1];
        if (this.current - last.position >= this.interval) {
            this.save();
            this.forget();
        }
        return result;
    }

    /** Repeat the next recorded step and return its result again, or `undefined` at the end. */
    replay(): Result | undefined {
        return this.current < this.end
            ? this.advance(this.inputs[this.current - this.start])
            : undefined;
    }

    /** Go to a step, or to the closest one that's recorded. The results of the steps on the way are ignored. */
    seek(position: number) {
        if (!Number.isInteger(position))
            throw new RangeError("Expected a whole step");
        const target = Math.max(this.start, Math.min(this.end, position));
        let index = this.snapshots.length - 1;
        while (this.snapshots[index].position > target) index--;
        const snapshot = this.snapshots[index];
        if (target < this.current || snapshot.position > this.current) {
            this.simulation.setState(snapshot.state);
            this.current = snapshot.position;
        }
        while (this.current < target) this.replay();
    }

    /**
     * Record a change made outside of `step()`, like another difficulty: seeking to this step or a later one includes
     * it. After going back, this drops the steps that came later, as the change can affect them.
     */
    capture() {
        this.dropLaterSteps();
        if (this.snapshots[this.snapshots.length - 1].position === this.current)
            this.snapshots.pop();
        this.save();
    }

    private advance(input: Input) {
        const result = this.simulation.step(input);
        this.current++;
        return result;
    }

    private save() {
        const state = this.simulation.getState();
        this.snapshots.push({ position: this.current, state });
    }

    private dropLaterSteps() {
        if (this.current === this.end) return;
        this.inputs.length = this.current - this.start;
        while (
            this.snapshots[this.snapshots.length - 1].position > this.current
        )
            this.snapshots.pop();
    }

    private forget() {
        let count = 0;
        while (
            count + 1 < this.snapshots.length &&
            this.current - this.snapshots[count + 1].position >= this.capacity
        )
            count++;
        if (!count) return;
        const steps = this.snapshots[count].position - this.start;
        this.inputs.splice(0, steps);
        this.snapshots.splice(0, count);
    }
}
