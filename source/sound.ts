/**
 * Uses the `web audio api` to play the sounds.
 * If it isn't supported by a browser, the function calls will still go through, but no sound will be played.
 *
 * Basic Usage:
 *
 *     const preload = new Game.Preload({ saveGlobal: true });
 *
 *     preload.addEventListener( 'complete', function()
 *         {
 *             // play once
 *         Game.Sound.play( Game.Preload.requireAudio( 'sound' ) );
 *
 *             // or loop it (for example background music) and keep a reference to control it later
 *         const music = Game.Sound.play( Game.Preload.requireAudio( 'sound' ), { loop: true, volume: 0.5 } );
 *         music.pause();
 *         music.resume();
 *         music.stop();
 *         });
 *     preload.load( 'sound', 'path_to_file.ogg' );
 *
 * Browsers only play audio after the user interacted with the page, so the sounds played before that (the music, when
 * the game starts) start on the first key press, click or touch.
 *
 * The sounds pause while the page is hidden (like the game loop), see `setPauseWhenHidden()`. They keep playing when
 * the loop is stopped with `Game.stopGameLoop()`. To pause them then too, use the loop's `pause`/`resume` events
 * (`Game.addEventListener()`).
 *
 * Examples -- `preload`
 */

let CTX: AudioContext | null = null;
// WebKit can leave state unchanged until close() resolves. Instances stop at abort.
const CLOSED_CONTEXTS = new WeakSet<AudioContext>();
let GLOBAL_GAIN: GainNode | null = null;
const GROUPS = new Map<string, GainNode>();
// A media element can only have one Web Audio source, including across game restarts.
const MEDIA = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
let PAUSE_WHEN_HIDDEN = true;
let RESUME_WHEN_VISIBLE = false; // the audio context was suspended (or kept suspended) because the page is hidden
let WAITING_FOR_GESTURE = false; // the audio context is suspended until the user interacts with the page (autoplay)
const GESTURE_EVENTS = ["pointerdown", "keydown", "touchend", "click"];

/**
 * Initialize the `Sound` module. Called by `Game.init()` unless `sound: false`.
 * You can also use `Sound.init` as the listener for the first user gesture.
 */
export function init(): boolean;
/** A signal closes a newly created context on abort. An existing context keeps its original lifetime. */
export function init(source?: AbortSignal | Event): boolean;
export function init(source?: AbortSignal | Event) {
    // already initialized
    if (CTX) {
        return true;
    }
    // As a callback, init can receive an event or a timestamp. Signals can come from another window.
    const signal =
        source &&
        typeof source === "object" &&
        "aborted" in source &&
        typeof source.addEventListener === "function"
            ? source
            : undefined;
    if (signal?.aborted) return false;

    try {
        CTX = new AudioContext();
    } catch {
        // AudioContext not supported
        CTX = null;
        return false;
    }

    // all played sounds will be connected to this global gain node
    GLOBAL_GAIN = CTX.createGain();
    GLOBAL_GAIN.connect(CTX.destination);

    document.addEventListener("visibilitychange", onVisibilityChange);
    onVisibilityChange();

    // a resume that was asked for while the page was visible can finish after it's hidden
    CTX.onstatechange = onStateChange;

    if (CTX.state === "suspended") {
        waitForGesture();
    }

    signal?.addEventListener("abort", closeContext, { once: true });
    return true;
}

function closeContext() {
    const ctx = CTX;
    if (!ctx) return;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    stopWaitingForGesture();
    ctx.onstatechange = null;
    CTX = null;
    GLOBAL_GAIN = null;
    GROUPS.clear();
    RESUME_WHEN_VISIBLE = false;
    PAUSE_WHEN_HIDDEN = true;
    CLOSED_CONTEXTS.add(ctx);
    ignoreRejection(ctx.close());
}

function isClosed(ctx: AudioContext) {
    return ctx.state === "closed" || CLOSED_CONTEXTS.has(ctx);
}

/**
 * When the audio context starts running while the page is hidden (a resume asked for just before, on the first key
 * press or when a sound started, finishing after the player switched tabs), suspend it again until the page is visible.
 */
function onStateChange() {
    if (CTX?.state === "running" && PAUSE_WHEN_HIDDEN && document.hidden) {
        RESUME_WHEN_VISIBLE = true;
        ignoreRejection(CTX.suspend());
    }
}

/**
 * Browsers keep the audio context suspended until the user interacts with the page (their autoplay policy), so it's
 * resumed on the first key press, click or touch: the sounds played before then (the music, when the game starts)
 * start at that moment, without the game listening to the first key press itself.
 */
function waitForGesture() {
    if (WAITING_FOR_GESTURE) {
        return;
    }

    WAITING_FOR_GESTURE = true;

    for (const type of GESTURE_EVENTS) {
        window.addEventListener(type, onGesture, true);
    }
}

function stopWaitingForGesture() {
    WAITING_FOR_GESTURE = false;

    for (const type of GESTURE_EVENTS) {
        window.removeEventListener(type, onGesture, true);
    }
}

function onGesture() {
    const ctx = CTX;

    if (!ctx || ctx.state !== "suspended") {
        stopWaitingForGesture();
        return;
    }

    // the sounds pause while the page is hidden
    if (PAUSE_WHEN_HIDDEN && document.hidden) {
        return;
    }

    // some keys don't count as an interaction (escape), so it waits until the context actually runs
    ctx.resume().then(
        () => {
            if (ctx === CTX && ctx.state === "running") {
                stopWaitingForGesture();
            }
        },
        () => {},
    );
}

/**
 * Pause all the sounds while the page is hidden (`true` by default), like the game loop. Browsers keep playing audio
 * in background tabs, so without it the music goes on while the game is frozen. Pass `false` for sounds that should
 * keep playing.
 */
export function setPauseWhenHidden(pause: boolean) {
    PAUSE_WHEN_HIDDEN = pause;

    onVisibilityChange();
}

/**
 * Suspend the audio context while the page is hidden, and resume it once it's visible again.
 * Suspending the context also stops its clock, so the sounds continue from where they were.
 */
function onVisibilityChange() {
    if (!CTX) {
        return;
    }

    if (PAUSE_WHEN_HIDDEN && document.hidden) {
        if (CTX.state === "running") {
            RESUME_WHEN_VISIBLE = true;
            ignoreRejection(CTX.suspend());
        }
    } else if (RESUME_WHEN_VISIBLE) {
        RESUME_WHEN_VISIBLE = false;
        ignoreRejection(CTX.resume());
    }
}

/**
 * Resume a suspended audio context so the sounds are audible (browsers start it suspended until there's a user
 * gesture). While the page is hidden (and the sounds pause then), it's only resumed once it's visible again.
 */
function resumeContext(ctx: AudioContext) {
    if (ctx.state !== "suspended") {
        return;
    }

    if (PAUSE_WHEN_HIDDEN && document.hidden) {
        RESUME_WHEN_VISIBLE = true;
    } else {
        ignoreRejection(ctx.resume());
    }
}

/**
 * Suspending/resuming fails when the context was closed, which there's nothing to do about.
 */
function ignoreRejection(promise: Promise<void> | undefined) {
    promise?.catch(() => {});
}

/**
 * Decode audio file data contained in an ArrayBuffer.
 *
 * @param data The audio data.
 * @param successCallback Function to be called when the data has been decoded.
 * @param errorCallback Function to be called in case it fails to decode the audio data.
 */
export function decodeAudio(
    data: ArrayBuffer,
    successCallback: (decodedData: AudioBuffer) => any,
    errorCallback: DecodeErrorCallback,
) {
    if (!CTX) {
        return false;
    }

    // its promise instead of its callbacks: with the callbacks, the browser rejects the promise as well (for a file that
    // can't be decoded), which would be an unhandled rejection
    CTX.decodeAudioData(data).then(successCallback, errorCallback);
    return true;
}

export interface PlayOptions {
    loop?: boolean;
    volume?: number; // value between 0 and 1
    /** Optional shared volume set by Sound.setGroupGain(), for example "music" or "effects". */
    group?: string;
    /**
     * How fast it plays, which changes its pitch too: `2` is twice as fast and an octave higher (`1` by default).
     * A slightly different one each time keeps a sound that's often repeated from getting boring.
     */
    rate?: number;
    /**
     * Where it comes from: `-1` is the left, `0` the middle (the default) and `1` the right. Values beyond the sides
     * count as the side, like the position of something that's off the screen. It's as loud everywhere.
     */
    pan?: number;
}

/**
 * Play a sound.
 *
 * @param audioBuffer The audio buffer of the sound we want to play.
 * @param options Optional playback options (loop, per-sound volume, group, rate and pan).
 * @return A `SoundInstance` you can use to control the playback, or `null` if it wasn't possible to play the sound
 *         (audio isn't available, or `audioBuffer` isn't an audio buffer, like for a file that failed to load).
 */
export function play(audioBuffer: AudioBuffer, options?: PlayOptions) {
    if (!CTX || !GLOBAL_GAIN || !isAudioBuffer(audioBuffer)) {
        return null;
    }

    return new SoundInstance(
        CTX,
        output(CTX, GLOBAL_GAIN, options?.group),
        audioBuffer,
        options,
    );
}

function output(ctx: AudioContext, master: GainNode, group?: string) {
    if (group === undefined) return master;
    let node = GROUPS.get(group);
    if (!node) {
        node = ctx.createGain();
        node.connect(master);
        GROUPS.set(group, node);
    }
    return node;
}

/**
 * Route a streaming audio or video element through the game's mixer. Its play, pause and volume controls
 * still work. Use same-origin or CORS-enabled media. The browser keeps the element on Web Audio for life.
 * Call again to change groups, or omit the group to route directly to the global gain.
 * Returns false when audio is unavailable or the element already belongs to another Web Audio source.
 */
export function connectMedia(element: HTMLMediaElement, group?: string) {
    if (!CTX || !GLOBAL_GAIN) return false;
    let source = MEDIA.get(element);
    if (source) {
        // A media element stays bound to its first context even after that context closes.
        if (source.context !== CTX) return false;
        source.disconnect();
    } else {
        try {
            source = CTX.createMediaElementSource(element);
        } catch {
            return false;
        }
        MEDIA.set(element, source);
    }
    source.connect(output(CTX, GLOBAL_GAIN, group));
    resumeContext(CTX);
    return true;
}

/**
 * Change the volume of current and future sounds in a named group. The effective volume is the sound's
 * own volume times the group gain times the global gain. Returns false for an invalid gain or unavailable audio.
 */
export function setGroupGain(group: string, gain: number | boolean | string) {
    const value = parseGain(gain);
    if (!CTX || !GLOBAL_GAIN || value === null) return false;
    output(CTX, GLOBAL_GAIN, group).gain.value = value;
    return true;
}

/** The group's gain, initially 1, or -1 if audio is unavailable. */
export function getGroupGain(group: string) {
    if (!CTX || !GLOBAL_GAIN) return -1;
    return GROUPS.get(group)?.gain.value ?? 1;
}

/** Restore all groups to full volume, preserving the global and per-sound volumes. */
export function resetGroupGains() {
    for (const node of GROUPS.values()) node.gain.value = 1;
}

// Accept a checkbox's state or a slider's text, without turning a missing setting into a mute.
function parseGain(gain: unknown) {
    if (
        typeof gain === "boolean" ||
        (typeof gain === "string" && gain.trim() !== "")
    ) {
        gain = Number(gain);
    }
    return typeof gain === "number" && gain >= 0 && gain <= 1 ? gain : null;
}

/**
 * Tells if a value is a decoded audio file (an `AudioBuffer`), which is what `play()` takes.
 */
export function isAudioBuffer(value: unknown): value is AudioBuffer {
    if (typeof AudioBuffer !== "undefined") {
        return value instanceof AudioBuffer;
    }

    // where the web audio api isn't available, anything that looks like one
    return (
        typeof value === "object" &&
        value !== null &&
        typeof (value as AudioBuffer).duration === "number"
    );
}

/**
 * Sets the global gain/volume of all the sounds played.
 *
 * @param gain A number between 0 and 1, a slider's value or a checkbox's checked state.
 * @return If the gain was set or not.
 */
export function setGlobalGain(gain: number | boolean | string) {
    const value = parseGain(gain);
    if (!CTX || !GLOBAL_GAIN || value === null) {
        return false;
    }

    GLOBAL_GAIN.gain.value = value;

    return true;
}

/**
 * Get the current global gain/volume value (between 0 and 1).
 * Will return -1 if the sound is not available.
 */
export function getGlobalGain() {
    if (!CTX || !GLOBAL_GAIN) {
        return -1;
    }

    return GLOBAL_GAIN.gain.value;
}

/**
 * Tells if the module is working properly or not.
 * When it isn't, calling the functions (like `Game.Sound.play()`) won't give you an error, but no sound will be played.
 */
export function isAvailable() {
    if (CTX) {
        return true;
    }

    return false;
}

function validRate(rate: number) {
    if (!(Number.isFinite(rate) && rate > 0)) {
        throw new RangeError("Expected a finite, positive sound rate.");
    }

    return rate;
}

/**
 * Represents a single playing sound. Returned by `Game.Sound.play()`.
 *
 * Web audio source nodes are one-shot (can only be started once), so `pause()`/`resume()`
 * work by remembering the played offset and creating a new source node when resuming.
 * Each instance owns its own gain node (feeding its group or the global gain), so its volume
 * can be controlled independently from the other sounds.
 */
export class SoundInstance {
    protected _ctx: AudioContext;
    protected _buffer: AudioBuffer;
    protected _gain: GainNode;
    protected _source: AudioBufferSourceNode | null;

    protected _master: GainNode;
    protected _panner: StereoPannerNode | null; // only when it isn't in the middle
    protected _pan: number;

    protected _loop: boolean;
    protected _rate: number;
    protected _playing: boolean;
    protected _offset: number; // buffer time (in seconds) where the current source started
    protected _startedAt: number; // ctx.currentTime when the current source started

    constructor(
        ctx: AudioContext,
        master: GainNode,
        buffer: AudioBuffer,
        options?: PlayOptions,
    ) {
        this._ctx = ctx;
        this._buffer = buffer;
        this._rate = validRate(options?.rate ?? 1);

        this._gain = ctx.createGain();
        this._gain.gain.value = options?.volume ?? 1;
        this._gain.connect(master);

        this._master = master;
        this._panner = null;
        this._pan = 0;
        this.pan = options?.pan ?? 0;

        this._loop = options?.loop ?? false;
        this._playing = false;
        this._offset = 0;
        this._startedAt = 0;
        this._source = null;

        this._startSource(0);
    }

    /**
     * Create and start a new source node at the given buffer offset.
     */
    protected _startSource(offset: number) {
        // browsers start the audio context suspended until a user gesture, so resume it (if needed) to be audible
        resumeContext(this._ctx);

        const source = this._ctx.createBufferSource();

        source.buffer = this._buffer;
        source.loop = this._loop;
        if (this._rate !== 1) source.playbackRate.value = this._rate;
        source.connect(this._gain);

        // when the sound finishes on its own (only happens when not looping)
        source.onended = () => {
            if (this._source === source) {
                this._source = null;
                this._playing = false;
                this._offset = 0;
            }
        };

        source.start(0, offset);

        this._source = source;
        this._offset = offset;
        this._startedAt = this._ctx.currentTime;
        this._playing = true;
    }

    /**
     * Stop the current source node without triggering the `onended` handling.
     */
    protected _stopSource() {
        if (this._source) {
            const source = this._source;
            this._source = null; // detach first so onended doesn't run our handler
            source.onended = null;
            source.stop();
        }
    }

    /**
     * Move the offset to what's playing now.
     */
    protected _updateOffset() {
        const now = this._ctx.currentTime;
        const played = (now - this._startedAt) * this._rate;

        this._offset = (this._offset + played) % this._buffer.duration;
        this._startedAt = now;
    }

    /**
     * Suspend the playback, remembering the current offset so it can be resumed later.
     */
    pause() {
        if (!this._playing || !this._source) {
            return;
        }

        this._updateOffset();
        this._stopSource();
        this._playing = false;
    }

    /**
     * Resume the playback from where it was paused, unless its context was closed.
     */
    resume() {
        if (this._playing || isClosed(this._ctx)) {
            return;
        }

        this._startSource(this._offset);
    }

    /**
     * Stop the playback and discard the saved offset.
     */
    stop() {
        this._stopSource();
        this._playing = false;
        this._offset = 0;
    }

    set loop(loop: boolean) {
        this._loop = loop;

        if (this._source) {
            this._source.loop = loop;
        }
    }

    get loop() {
        return this._loop;
    }

    set volume(volume: number) {
        this._gain.gain.value = volume;
    }

    get volume() {
        return this._gain.gain.value;
    }

    /**
     * How fast it plays, which changes its pitch too (see `PlayOptions.rate`).
     */
    set rate(rate: number) {
        validRate(rate);

        if (this._source) {
            this._updateOffset(); // what was played until now was at the previous rate
            this._source.playbackRate.value = rate;
        }

        this._rate = rate;
    }

    get rate() {
        return this._rate;
    }

    /**
     * Where it comes from, from the left (`-1`) to the right (`1`), see `PlayOptions.pan`.
     */
    set pan(pan: number) {
        if (Number.isNaN(pan)) {
            throw new RangeError("Expected a number for the pan of a sound.");
        }

        this._pan = Math.max(-1, Math.min(pan, 1));

        if (this._pan !== 0) {
            this._panner ??= this._addPanner();
        }

        if (this._panner) {
            this._panner.pan.value = this._pan;
        }
    }

    get pan() {
        return this._pan;
    }

    /**
     * Put a panner between the sound and the master gain.
     */
    protected _addPanner() {
        const panner = this._ctx.createStereoPanner();
        const level = this._ctx.createGain();

        // a panner splits the power of a mono sound between both sides, so in the middle it'd be quieter than without it
        level.gain.value = this._buffer.numberOfChannels === 1 ? Math.SQRT2 : 1;

        this._gain.disconnect();
        this._gain.connect(panner);
        panner.connect(level);
        level.connect(this._master);

        return panner;
    }

    /**
     * Whether the sound is playing. Closing its context stops it permanently.
     */
    get playing() {
        return this._playing && !isClosed(this._ctx);
    }
}
