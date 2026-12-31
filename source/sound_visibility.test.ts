// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setDocumentHidden, stubCanvasContext } from "../tests/helpers";

/**
 * A fake of the parts of `AudioContext` that the `Sound` module uses, which records the suspend/resume calls.
 */
class FakeAudioContext {
    static last: FakeAudioContext;
    static initialState: "running" | "suspended" = "running";
    static autoplayAllowed = true; // if `resume()` works (browsers only allow it after the user interacted with the page)
    static slowResume = false; // if `resume()` only finishes when the test calls `finishResume()` (like a browser)
    static decodeFails = false; // if `decodeAudioData()` fails (the data isn't audio)

    onstatechange: (() => void) | null = null;
    pendingResume: (() => void) | null = null;

    state: "running" | "suspended" = FakeAudioContext.initialState;
    currentTime = 0;
    destination = {};
    calls: string[] = [];

    constructor() {
        FakeAudioContext.last = this;
    }

    createGain() {
        return { gain: { value: 1 }, connect() {} };
    }

    createBufferSource() {
        return {
            buffer: null,
            loop: false,
            onended: null,
            connect() {},
            start() {},
            stop() {},
        };
    }

    suspend() {
        this.calls.push("suspend");
        this.state = "suspended";
        return Promise.resolve();
    }

    close() {
        this.calls.push("close");
        return Promise.resolve();
    }

    resume() {
        this.calls.push("resume");

        const finish = () => {
            if (FakeAudioContext.autoplayAllowed && this.state !== "running") {
                this.state = "running";
                this.onstatechange?.();
            }
        };

        if (FakeAudioContext.slowResume) {
            return new Promise<void>((resolve) => {
                this.pendingResume = () => {
                    finish();
                    resolve();
                };
            });
        }

        finish();
        return Promise.resolve();
    }

    finishResume() {
        this.pendingResume?.();
        this.pendingResume = null;
    }

    // like a browser, it calls the callbacks (when they're given), and settles its promise as well
    decodeAudioData(
        _data: ArrayBuffer,
        onSuccess?: (buffer: AudioBuffer) => void,
        onError?: (error: DOMException) => void,
    ) {
        if (FakeAudioContext.decodeFails) {
            const error = new DOMException(
                "Unable to decode audio data",
                "EncodingError",
            );

            queueMicrotask(() => onError?.(error));
            return Promise.reject(error);
        }

        queueMicrotask(() => onSuccess?.(BUFFER));
        return Promise.resolve(BUFFER);
    }
}

const BUFFER = { duration: 10 } as AudioBuffer;

/**
 * A new `Sound` module (it keeps its audio context in the module), initialized with a fake audio context.
 */
async function initSound(state: "running" | "suspended" = "running") {
    vi.resetModules();

    const Sound = await import("./sound");

    FakeAudioContext.initialState = state;
    Sound.init();

    return { Sound, ctx: FakeAudioContext.last };
}

beforeEach(function () {
    FakeAudioContext.initialState = "running";
    FakeAudioContext.autoplayAllowed = true;
    FakeAudioContext.slowResume = false;
    FakeAudioContext.decodeFails = false;
    setDocumentHidden(false);
    vi.stubGlobal("AudioContext", FakeAudioContext);
});

afterEach(function () {
    setDocumentHidden(false);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

test("Sound.init works as a first-gesture listener", async () => {
    vi.resetModules();
    const Sound = await import("./sound");
    expect(Sound.isAvailable()).toBe(false);

    // dispatchEvent reports listener exceptions on window even if the context was created.
    const errors = vi.fn((event: ErrorEvent) => event.preventDefault());
    window.addEventListener("error", errors);
    try {
        document.addEventListener("pointerdown", Sound.init, { once: true });
        document.dispatchEvent(new PointerEvent("pointerdown"));
        expect(Sound.isAvailable()).toBe(true);
        expect(errors).not.toHaveBeenCalled();
    } finally {
        window.removeEventListener("error", errors);
    }
});

test("Sound.init ignores the timestamp passed to a frame callback", async () => {
    vi.resetModules();
    const Sound = await import("./sound");
    const onFrame: FrameRequestCallback = Sound.init;
    onFrame(16);
    expect(Sound.isAvailable()).toBe(true);
});

test("a silent game skips audio, and a replacement inherits the context until its own abort", async () => {
    vi.resetModules();
    stubCanvasContext();
    const Game = await import("./index");
    const settings = {
        container: document.body,
        width: 40,
        height: 40,
        startPaused: true,
    };
    const first = new AbortController();
    const second = new AbortController();
    await Game.init({ ...settings, sound: false });
    expect(Game.Sound.isAvailable()).toBe(false);
    FakeAudioContext.initialState = "suspended";
    await Game.init({ ...settings, signal: first.signal });
    const ctx = FakeAudioContext.last;
    Game.Sound.setGroupGain("music", 0.25);
    await Game.init({ ...settings, signal: second.signal });
    first.abort();
    expect(Game.Sound.isAvailable()).toBe(true);
    expect(Game.Sound.getGroupGain("music")).toBe(0.25);
    second.abort();
    expect(Game.Sound.isAvailable()).toBe(false);
    expect(ctx.onstatechange).toBeNull();
    window.dispatchEvent(new Event("click"));
    setDocumentHidden(true);
    setDocumentHidden(false);
    expect(ctx.calls).toEqual(["close"]);

    const next = new AbortController();
    await Game.init({ ...settings, signal: next.signal });
    expect(Game.Sound.getGroupGain("music")).toBe(1);
    window.dispatchEvent(new Event("click"));
    expect(FakeAudioContext.last.calls).toEqual(["resume"]);
    next.abort();
});

test("a host's own audio lifetime survives the unmount of a game", async () => {
    vi.resetModules();
    stubCanvasContext();
    const Game = await import("./index");
    const host = new AbortController();
    const game = new AbortController();
    expect(Game.Sound.init(host.signal)).toBe(true);
    expect(Game.Sound.init(game.signal)).toBe(true);
    await Game.init({
        container: document.body,
        width: 40,
        height: 40,
        startPaused: true,
        signal: game.signal,
    });
    game.abort();
    expect(Game.Sound.isAvailable()).toBe(true);
    expect(Game.Sound.init(game.signal)).toBe(true);
    host.abort();
    expect(Game.Sound.isAvailable()).toBe(false);
    expect(Game.Sound.init(host.signal)).toBe(false);
});

describe("Sound while the page is hidden", function () {
    test("the sounds pause while the page is hidden, and continue once it's visible", async function () {
        const { Sound, ctx } = await initSound();

        Sound.play(BUFFER, { loop: true });
        setDocumentHidden(true);
        expect(ctx.calls).toEqual(["suspend"]);

        setDocumentHidden(false);
        expect(ctx.calls).toEqual(["suspend", "resume"]);
    });

    test("a sound started while the page is hidden is only audible once it's visible", async function () {
        // browsers start the audio context suspended, until a user gesture
        const { Sound, ctx } = await initSound("suspended");

        setDocumentHidden(true);
        Sound.play(BUFFER);
        expect(ctx.calls).toEqual([]);

        setDocumentHidden(false);
        expect(ctx.calls).toEqual(["resume"]);
    });

    test("a sound started while the page is visible resumes a suspended context", async function () {
        const { Sound, ctx } = await initSound("suspended");

        Sound.play(BUFFER);
        expect(ctx.calls).toEqual(["resume"]);
    });

    test("setPauseWhenHidden( false ) keeps them playing", async function () {
        const { Sound, ctx } = await initSound();

        setDocumentHidden(true);
        expect(ctx.calls).toEqual(["suspend"]);

        // resumes the ones it paused
        Sound.setPauseWhenHidden(false);
        expect(ctx.calls).toEqual(["suspend", "resume"]);

        setDocumentHidden(false);
        setDocumentHidden(true);
        expect(ctx.calls).toEqual(["suspend", "resume"]);

        Sound.setPauseWhenHidden(true);
        expect(ctx.calls).toEqual(["suspend", "resume", "suspend"]);
    });

    test("resetGame() in the testing helpers sets the volume back", async function () {
        const { Sound } = await initSound();
        const { resetGame } = await import("./testing");

        Sound.setGlobalGain(0.2);
        Sound.setGroupGain("effects", 0);
        resetGame();

        expect(Sound.getGlobalGain()).toBe(1);
        expect(Sound.getGroupGain("effects")).toBe(1);
    });

    test("play() returns null for something that isn't an audio buffer (a file that failed to load)", async function () {
        const { Sound } = await initSound();

        expect(Sound.play(undefined as unknown as AudioBuffer)).toBe(null);
        expect(Sound.play(BUFFER)).not.toBe(null);
    });

    test("play() and Preload.getAudio() take the same audio buffers (an AudioBuffer, where the browser has them)", async function () {
        class FakeAudioBuffer {
            duration = 10;
        }

        vi.stubGlobal("AudioBuffer", FakeAudioBuffer);

        const { Sound } = await initSound();
        const { Preload } = await import("./preload");
        const buffer = new FakeAudioBuffer() as unknown as AudioBuffer;
        const lookalike = { duration: 3 } as AudioBuffer;

        Preload.DATA["real"] = buffer;
        Preload.DATA["lookalike"] = lookalike;

        expect(Sound.play(buffer)).not.toBe(null);
        expect(Preload.getAudio("real")).toBe(buffer);

        expect(Sound.play(lookalike)).toBe(null);
        expect(Preload.getAudio("lookalike")).toBe(undefined);
    });
});

describe("Sound.decodeAudio()", function () {
    test("calls the callback of what happened, once (without an unhandled rejection for data that isn't audio)", async function () {
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => unhandled.push(reason);

        process.on("unhandledRejection", onUnhandled);

        const { Sound } = await initSound();
        const onSuccess = vi.fn();
        const onError = vi.fn();

        expect(Sound.decodeAudio(new ArrayBuffer(8), onSuccess, onError)).toBe(
            true,
        );
        FakeAudioContext.decodeFails = true;
        Sound.decodeAudio(new ArrayBuffer(8), onSuccess, onError);

        // let the rejection be reported, if it's unhandled
        await new Promise((resolve) => setTimeout(resolve, 10));
        process.off("unhandledRejection", onUnhandled);

        expect(onSuccess).toHaveBeenCalledTimes(1);
        expect(onSuccess).toHaveBeenCalledWith(BUFFER);
        expect(onError).toHaveBeenCalledTimes(1);
        expect(onError.mock.calls[0][0].name).toBe("EncodingError");
        expect(unhandled).toEqual([]);
    });
});

describe("Sound before the user interacts with the page", function () {
    test("a context suspended by the autoplay policy is resumed on the first key press, click or touch", async function () {
        FakeAudioContext.autoplayAllowed = false;
        const { Sound, ctx } = await initSound("suspended");

        // the music starts with the game, before any interaction
        Sound.play(BUFFER, { loop: true });
        expect(ctx.state).toBe("suspended");

        // the browser allows audio once the player presses a key
        FakeAudioContext.autoplayAllowed = true;
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
        expect(ctx.state).toBe("running");

        // it doesn't wait for more interactions
        await Promise.resolve();
        const calls = ctx.calls.length;

        window.dispatchEvent(new MouseEvent("click"));
        expect(ctx.calls).toHaveLength(calls);
    });

    test("a press that doesn't count as an interaction (escape) leaves it waiting for the next one", async function () {
        FakeAudioContext.autoplayAllowed = false;
        const { ctx } = await initSound("suspended");

        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape" }));
        await Promise.resolve();
        expect(ctx.state).toBe("suspended");

        FakeAudioContext.autoplayAllowed = true;
        window.dispatchEvent(new PointerEvent("pointerdown"));
        expect(ctx.state).toBe("running");
    });

    test("a context that already runs doesn't wait for an interaction", async function () {
        const { ctx } = await initSound("running");

        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
        expect(ctx.calls).toEqual([]);
    });

    test("a resume that finishes after the page was hidden (the player switched tabs) is suspended again", async function () {
        FakeAudioContext.slowResume = true;
        const { Sound, ctx } = await initSound("suspended");

        Sound.play(BUFFER, { loop: true });
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));

        // the player switches tabs before the resume finishes
        setDocumentHidden(true);
        ctx.finishResume();

        expect(ctx.state).toBe("suspended");

        // and it plays again once the page is visible
        setDocumentHidden(false);
        ctx.finishResume();
        expect(ctx.state).toBe("running");
    });
});

test("group gains work before playback and keep the previous mix on invalid input", async () => {
    const { Sound } = await initSound();
    expect(Sound.getGroupGain("music")).toBe(1);
    expect(Sound.setGroupGain("music", 0.4)).toBe(true);
    for (const gain of [NaN, Infinity, -1, 1.1, "", "  ", "0.5x", "-1", "2"]) {
        expect(Sound.setGroupGain("music", gain)).toBe(false);
        expect(Sound.setGlobalGain(gain)).toBe(false);
    }
    // JavaScript games can pass the missing value of a setting or a different type altogether.
    for (const gain of [null, undefined, [], [0], {}, 1n, Symbol()]) {
        // @ts-expect-error Invalid gain from JavaScript.
        expect(Sound.setGroupGain("music", gain)).toBe(false);
        // @ts-expect-error Invalid gain from JavaScript.
        expect(Sound.setGlobalGain(gain)).toBe(false);
    }
    expect(Sound.getGroupGain("music")).toBe(0.4);
    expect(Sound.getGlobalGain()).toBe(1);
    expect(Sound.getGroupGain("effects")).toBe(1);
});

test("both gain setters convert checkbox and slider values to numbers", async () => {
    const { Sound } = await initSound();
    for (const [gain, expected] of [
        [false, 0],
        [true, 1],
        [" 0.25 ", 0.25],
    ] as const) {
        expect(Sound.setGroupGain("effects", gain)).toBe(true);
        expect(Sound.getGroupGain("effects")).toBe(expected);
        expect(Sound.setGlobalGain(gain)).toBe(true);
        expect(Sound.getGlobalGain()).toBe(expected);
    }
});

test("an HTML track can change groups without restarting or losing its own fade", async () => {
    const { Sound, ctx } = await initSound();
    const source = { context: ctx, connect: vi.fn(), disconnect: vi.fn() };
    const create = vi.fn(() => source);
    Object.assign(ctx, { createMediaElementSource: create });
    const track = document.createElement("audio");
    track.volume = 0.6;
    Sound.setGroupGain("music", 0.25);
    expect(Sound.connectMedia(track, "music")).toBe(true);
    const music = source.connect.mock.calls[0][0];
    expect(music.gain.value).toBe(0.25);
    Sound.setGroupGain("music", 0);
    expect(music.gain.value).toBe(0);
    expect(track.volume).toBe(0.6);
    expect(Sound.connectMedia(track, "effects")).toBe(true);
    const effects = source.connect.mock.calls[1][0];
    expect(effects).not.toBe(music);
    Sound.setGroupGain("effects", 0.8);
    expect(effects.gain.value).toBe(0.8);
    expect(Sound.connectMedia(track)).toBe(true);
    expect(source.connect.mock.calls[2][0].gain.value).toBe(1);
    expect(source.disconnect).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledExactlyOnceWith(track);
    create.mockImplementation(() => {
        throw new Error("already connected");
    });
    expect(Sound.connectMedia(document.createElement("audio"))).toBe(false);
});

test("aborting stops sound instances but the next visit can play the same buffer", async () => {
    vi.resetModules();
    const Sound = await import("./sound");
    const first = new AbortController();
    Sound.init(first.signal);
    const loop = Sound.play(BUFFER, { loop: true });
    const paused = Sound.play(BUFFER);
    if (!loop || !paused) throw new Error("Could not play the test buffer");
    paused.pause();
    expect(loop.playing).toBe(true);
    const create = vi.spyOn(FakeAudioContext.last, "createBufferSource");
    first.abort();
    expect(loop.playing).toBe(false);

    const second = new AbortController();
    Sound.init(second.signal);
    paused.resume();
    expect(paused.playing).toBe(false);
    expect(create).not.toHaveBeenCalled();
    expect(Sound.play(BUFFER)?.playing).toBe(true);
    second.abort();
});

test("a new audio context cannot reuse a media element from a closed visit", async () => {
    vi.resetModules();
    const Sound = await import("./sound");
    const first = new AbortController();
    const second = new AbortController();
    Sound.init(first.signal);
    const ctx = FakeAudioContext.last;
    const source = { context: ctx, connect: vi.fn(), disconnect: vi.fn() };
    Object.assign(ctx, { createMediaElementSource: () => source });
    const track = document.createElement("audio");
    expect(Sound.connectMedia(track)).toBe(true);
    first.abort();
    Sound.init(second.signal);
    expect(Sound.connectMedia(track)).toBe(false);
    expect(source.connect).toHaveBeenCalledOnce();
    second.abort();
});

test("groups are safe when audio is unavailable", async () => {
    vi.resetModules();
    const Sound = await import("./sound");
    expect(Sound.setGroupGain("music", 0)).toBe(false);
    expect(Sound.getGroupGain("music")).toBe(-1);
    expect(Sound.connectMedia(document.createElement("audio"))).toBe(false);
});
