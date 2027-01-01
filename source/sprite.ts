import { Bitmap, BitmapArgs } from "./bitmap.js";
import { hasReached, TIME_TOLERANCE } from "./time.js";

/** A sheet index or a pose with its own duration and optional marker. */
export type SpriteFrame =
    | number
    | { frame: number; duration?: number; event?: string };
export type SpriteAnimations = Record<string, readonly SpriteFrame[]>;

function duration(pose: SpriteFrame, interval: number) {
    return typeof pose === "number" ? interval : (pose.duration ?? interval);
}

function locate(
    frames: readonly SpriteFrame[],
    position: number,
    interval: number,
    loop: boolean,
    reverse: boolean,
) {
    if (!frames.length || !Number.isFinite(position))
        throw new RangeError("Expected frames and a finite position.");
    let total = 0;
    for (const frame of frames) {
        const span = duration(frame, interval);
        if (!Number.isFinite(span) || span <= TIME_TOLERANCE)
            throw new RangeError("Frame durations must exceed 1 ns.");
        total += span;
    }
    let offset = loop ? position % total : Math.max(0, position);
    if (offset < 0) offset += total;
    if (loop && hasReached(offset, total)) offset = 0;
    for (let n = 0; n < frames.length; n++) {
        const index = reverse ? frames.length - 1 - n : n;
        const span = duration(frames[index], interval);
        if (!hasReached(offset, span) || n === frames.length - 1)
            return { index, offset: Math.min(offset, span) };
        offset = Math.max(0, offset - span);
    }
    throw new RangeError("Empty animation");
}

/** Sample a looping or clamped clip without playing it or firing events. Use the same units for position, interval and durations (e.g. seconds or pixels). */
export function sampleAnimation(
    frames: readonly SpriteFrame[],
    position: number,
    interval = 1,
    loop = true,
) {
    const pose = frames[locate(frames, position, interval, loop, false).index];
    return typeof pose === "number" ? pose : pose.frame;
}

/** Defaults to mutable frame indices. Use `SpriteArgs<SpriteAnimations>` for timed poses or readonly clips. */
export interface SpriteArgs<
    Animations extends SpriteAnimations = Record<string, number[]>,
> extends BitmapArgs {
    frameWidth: number;
    frameHeight: number;

    animations?: Animations;
    interval?: number;
}

function copyAnimations(animations: SpriteAnimations) {
    const copy: SpriteAnimations = {};

    for (const id of Object.keys(animations)) {
        copy[id] = animations[id].map((pose) =>
            typeof pose === "number" ? pose : { ...pose },
        );
    }

    return copy;
}

export interface SpritePlayOptions {
    speed?: number; // playback multiplier, negative to play backwards, zero to hold
    loop?: boolean; // whether the animation loops (default) or plays once
    reset?: boolean; // when re-playing the current animation, restart it from the first frame
    destroyOnEnd?: boolean; // with `loop: false`, destroy the sprite once the animation ends (for one-shot effects, like an explosion), unless an `animationend` listener plays another animation
}

/**
 * Basic usage:
 *
 *     const sprite = new Game.Sprite({
 *             x: 10,
 *             y: 20,
 *             image: Game.Preload.requireImage( 'id' ),
 *             frameWidth: 30,
 *             frameHeight: 40,
 *             interval: 1,
 *             animations: {
 *                 animationName: [ 0, 1 ]
 *             }
 *         });
 *     Game.addElement( sprite );
 *
 *         // set a static frame
 *     sprite.setFrame( 1 );
 *
 *         // or play a specific animation
 *     sprite.play( 'animationName' );
 *
 *         // play a one-shot animation and do something when it finishes
 *     sprite.play( 'explosion', { loop: false } );
 *     sprite.play( 'explosion', { loop: false, destroyOnEnd: true } ); // a one-shot effect that goes away by itself
 *     sprite.addEventListener( 'animationend', function( data ) {
 *         data.sprite.destroy();
 *     });
 *
 * Events:
 *
 * - `animationend` -- `listener( data: { sprite: Sprite; animationId: string; } );`
 *   Dispatched when a non-looping animation (played with `{ loop: false }`) reaches its last frame.
 *
 * Examples -- `clone`, `sprite`
 */
export class Sprite extends Bitmap {
    interval: number; // time between each frame
    protected _count_interval: number; // count time to compare with the set interval

    protected _frames_per_line: number;

    protected _animations: SpriteAnimations;
    protected _current_animation: readonly SpriteFrame[] | null;
    private generation = 0;
    private rate = 1;
    private sheetFrame = 0;
    get frame() {
        return this.sheetFrame;
    }
    get playbackRate() {
        return this.rate;
    }
    set playbackRate(value: number) {
        if (!Number.isFinite(value))
            throw new RangeError("Playback rate must be finite.");
        this.rate = value;
    }
    protected _current_animation_id: string | null;
    protected _current_animation_position: number; // position in the array in '_current_animation'
    protected _loop: boolean; // whether the current animation loops or plays once
    protected _destroy_on_end = false; // destroy the sprite once a non-looping animation ends

    constructor(args: SpriteArgs<SpriteAnimations>) {
        super(args);

        this._width = args.frameWidth;
        this._height = args.frameHeight;
        this._half_width = args.frameWidth / 2;
        this._half_height = args.frameHeight / 2;

        this._frames_per_line = Math.floor(args.image.width / args.frameWidth);

        this._current_animation_position = 0;
        this._count_interval = 0;
        this._current_animation = null;
        this._current_animation_id = null;
        this._loop = true;

        this.setFrame(0);

        // no animation set
        if (typeof args.animations === "undefined") {
            this._animations = {};
            this.interval = 1;
        } else {
            for (const frames of Object.values(args.animations)) {
                for (const pose of frames) {
                    if (
                        typeof pose !== "number" &&
                        pose.duration !== undefined &&
                        (!Number.isFinite(pose.duration) ||
                            pose.duration <= TIME_TOLERANCE)
                    )
                        throw new RangeError(
                            "Frame durations must exceed 1 ns.",
                        );
                }
            }
            this._animations = args.animations;
            this.interval = args.interval ?? 1;
        }
    }

    /**
     * Show a specific frame of the sprite.
     *
     * @param frame The position of the frame.
     */
    setFrame(frame: number) {
        this.sheetFrame = frame;
        const line = Math.floor(frame / this._frames_per_line);
        const column = frame - line * this._frames_per_line;

        this._source_x = column * this._width;
        this._source_y = line * this._height;
    }

    /**
     * Play a previously set animation.
     *
     * @param animationId The name of the animation.
     * @param options Playback options. `loop` (default `true`) controls whether the animation loops or plays
     *                once (dispatching an `animationend` event on the last frame). `reset` (default `false`)
     *                restarts the animation from the first frame when its already the current one. `destroyOnEnd`
     *                (default `false`) destroys the sprite when a non-looping animation ends (after `animationend`).
     * @return If it was successful.
     */
    play(animationId: string, options?: SpritePlayOptions) {
        // doesnt't exist an animation with the given id (only its own properties, not inherited ones like `toString`)
        if (
            !Object.prototype.hasOwnProperty.call(this._animations, animationId)
        ) {
            return false;
        }

        const next = this._animations[animationId];

        if (!Array.isArray(next) || next.length === 0) {
            return false;
        }

        const same =
            animationId === this._current_animation_id && this.logicEnabled;
        this.playbackRate = options?.speed ?? (same ? this.rate : 1);
        this._loop = options?.loop ?? true;
        this._destroy_on_end = options?.destroyOnEnd ?? false;
        if (same && !options?.reset) return true;

        this.generation++;
        this._current_animation = next;
        this._current_animation_id = animationId;
        this._count_interval = 0;
        this.logicEnabled = true;
        this.enter(this.rate < 0 ? next.length - 1 : 0);
        return true;
    }

    private enter(index: number, notify = true) {
        if (!this._current_animation) return;
        this._current_animation_position = index;
        const pose = this._current_animation[index];
        this.setFrame(typeof pose === "number" ? pose : pose.frame);
        if (notify && this.hasListeners("animationframe")) {
            this.dispatchEvent("animationframe", {
                sprite: this,
                animationId: this._current_animation_id,
                index,
                frame: this.frame,
                event: typeof pose === "number" ? undefined : pose.event,
            });
        }
    }

    /** Position the current clip in seconds from its playback start, silently. */
    seek(seconds: number) {
        if (!this._current_animation) return false;
        const { index, offset } = locate(
            this._current_animation,
            seconds,
            this.interval,
            this._loop,
            this.rate < 0,
        );
        this.generation++;
        this._count_interval = offset;
        this.enter(index, false);
        return true;
    }

    /** Stop playback and keep displaying the current frame. */
    stop() {
        this.logicEnabled = false;
    }

    /** Step in playback order. A one-shot ends after its final pose. */
    nextFrame() {
        const frames = this._current_animation;
        if (!frames) return;
        const next =
            this._current_animation_position + (this.rate < 0 ? -1 : 1);
        if (next >= 0 && next < frames.length) {
            this.enter(next);
        } else if (this._loop) {
            this.enter(next < 0 ? frames.length - 1 : 0);
        } else {
            this.stop();
            this.enter(this._current_animation_position, false);
            const destroy = this._destroy_on_end;
            this.dispatchEvent("animationend", {
                sprite: this,
                animationId: this._current_animation_id,
            });
            if (destroy && !this.logicEnabled) this.destroy();
        }
    }

    override logic(deltaTime: number) {
        const frames = this._current_animation;
        if (!frames || !this.rate || !this.logicEnabled) return;
        const elapsed = deltaTime * Math.abs(this.rate);
        if (!Number.isFinite(elapsed)) return;
        this._count_interval += elapsed;
        const generation = this.generation;
        let steps = 0;
        let cycle = 0;
        while (
            this.logicEnabled &&
            generation === this.generation &&
            !this.isDestroyed()
        ) {
            const span = duration(
                frames[this._current_animation_position],
                this.interval,
            );
            // A zero default interval still means one frame per update.
            if (!(span > TIME_TOLERANCE)) {
                this._count_interval = 0;
                this.nextFrame();
                return;
            }
            if (!hasReached(this._count_interval, span)) return;
            this._count_interval = Math.max(0, this._count_interval - span);
            cycle += span;
            this.nextFrame();
            // Skip complete unobserved loops, but never drop marker events.
            if (
                ++steps === frames.length &&
                this._loop &&
                !this.hasListeners("animationframe")
            ) {
                this._count_interval %= cycle;
            }
        }
    }

    /**
     * @return A cloned sprite object.
     */
    override clone() {
        const element = new Sprite({
            x: this.x,
            y: this.y,
            image: this.image,
            light: this.light,
            frameWidth: this._width,
            frameHeight: this._height,
            animations: copyAnimations(this._animations),
            interval: this.interval,
        });
        this._copyPropertiesTo(element);

        return element;
    }
}
