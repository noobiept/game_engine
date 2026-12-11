// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Preload, PreloadError } from "./preload";

/**
 * A request that the tests finish (with a response or a failure).
 */
class FakeRequest extends EventTarget {
    static all: FakeRequest[] = [];

    url = "";
    status = 0;
    response: any = null;
    responseType = "";
    timeout = 0;

    constructor() {
        super();
        FakeRequest.all.push(this);
    }

    open(_method: string, url: string) {
        this.url = url;
    }

    send() {}

    succeed(response: any, status = 200) {
        this.status = status;
        this.response = response;
        this.dispatchEvent(new Event("load"));
    }

    fail(type: "error" | "abort" | "timeout" = "error") {
        this.dispatchEvent(new Event(type));
    }

    progress(loaded: number, total: number) {
        this.dispatchEvent(
            Object.assign(new Event("progress"), {
                lengthComputable: true,
                loaded,
                total,
            }),
        );
    }
}

function request(url: string) {
    const found = FakeRequest.all.find((item) => item.url === url);

    if (!found) {
        throw new Error(`No request for ${url}`);
    }

    return found;
}

/**
 * Record the events of a preload object.
 */
function record(preload: Preload) {
    const events: { type: string; data: any }[] = [];

    for (const type of [
        "complete",
        "error",
        "abort",
        "fileload",
        "progress",
    ] as const) {
        preload.addEventListener(type, (data) => events.push({ type, data }));
    }

    return events;
}

/**
 * Let the promises that are already settled run their callbacks (an audio file is decoded asynchronously).
 */
function flushPromises() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(function () {
    FakeRequest.all = [];
    vi.stubGlobal("XMLHttpRequest", FakeRequest);
});

afterEach(function () {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("Preload", function () {
    test("a network error still completes the loading (with the file as failed)", function () {
        const preload = new Preload();
        const events = record(preload);

        preload.load("a", "a.json");
        preload.load("b", "b.json");
        request("a.json").fail("error");
        request("b.json").succeed('{ "value": 1 }');

        expect(events.map((event) => event.type)).toEqual([
            "error",
            "fileload",
            "complete",
        ]);
        expect(events[0].data).toEqual({ id: "a", event: expect.any(Event) });
        expect(events[1].data).toEqual({ id: "b", data: { value: 1 } });
        expect(events[2].data).toEqual({ failedIds: ["a"], loadedIds: ["b"] });
    });

    test("an aborted request or a timeout still completes the loading", function () {
        const preload = new Preload({ timeout: 2 });
        const events = record(preload);

        preload.load("a", "a.json");
        preload.load("b", "b.json");

        expect(preload.timeout).toBe(2);
        expect(request("a.json").timeout).toBe(2000);

        request("a.json").fail("abort");
        request("b.json").fail("timeout");

        expect(events.map((event) => event.type)).toEqual([
            "abort",
            "error",
            "complete",
        ]);
        expect(events[0].data).toEqual({ id: "a", event: expect.any(Event) });
        expect(events[1].data).toEqual({ id: "b", event: expect.any(Event) });
        expect(events[2].data.failedIds).toEqual(["a", "b"]);
    });

    test("an error status is dispatched as an error", function () {
        const preload = new Preload();
        const events = record(preload);

        preload.load("a", "a.json");
        request("a.json").succeed(null, 404);

        expect(events[0]).toEqual({
            type: "error",
            data: { id: "a", status: 404 },
        });
        expect(events[1].data.failedIds).toEqual(["a"]);
    });

    test("any successful status loads the file", function () {
        const preload = new Preload();

        preload.load("a", "a.txt");
        preload.load("b", "b.txt");
        preload.load("c", "c.txt");
        request("a.txt").succeed("a", 204);
        request("b.txt").succeed("b", 304);
        request("c.txt").succeed("c", 0); // file:// protocol

        expect(preload.get("a")).toBe("a");
        expect(preload.get("b")).toBe("b");
        expect(preload.get("c")).toBe("c");
    });

    test("invalid json is dispatched as an error", function () {
        const preload = new Preload();
        const events = record(preload);

        preload.load("a", "a.json");
        preload.load("b", "b.json");
        request("a.json").succeed("{ not json");
        request("b.json").succeed(""); // an empty file

        const errors = events.filter((event) => event.type === "error");

        expect(errors).toHaveLength(2);
        expect(errors[0].data).toEqual({
            id: "a",
            error: expect.any(SyntaxError),
        });
        expect(errors[1].data.error).toBeInstanceOf(SyntaxError);
        expect(preload.get("a")).toBe(undefined);
    });

    test("a listener that throws doesn't stop the loading from completing (its error is reported)", function () {
        const reportError = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const preload = new Preload();
        const error = new Error("listener error");
        let completed = 0;

        preload.addEventListener("fileload", () => {
            throw error;
        });
        preload.addEventListener("complete", () => completed++);
        preload.load("a", "a.txt");
        request("a.txt").succeed("data");

        expect(reportError).toHaveBeenCalledWith(error);
        expect(completed).toBe(1);
        expect(preload.get("a")).toBe("data");
    });

    test("the complete event's lists aren't changed afterwards, and more files can be loaded from its listener", function () {
        const preload = new Preload();
        const completed: { failedIds: string[]; loadedIds: string[] }[] = [];

        preload.addEventListener("complete", (data) => {
            completed.push(data);

            if (completed.length === 1) {
                preload.load("b", "b.txt");
            }
        });

        preload.load("a", "a.txt");
        request("a.txt").succeed("a");
        request("b.txt").succeed("b");

        expect(completed).toEqual([
            { failedIds: [], loadedIds: ["a"] },
            { failedIds: [], loadedIds: ["b"] },
        ]);
    });

    test("the progress considers all the files being loaded", function () {
        const preload = new Preload();
        const progress: number[] = [];

        preload.addEventListener("progress", (value) => progress.push(value));
        preload.load("a", "a.txt");
        preload.load("b", "b.txt");

        request("a.txt").progress(50, 100);
        request("b.txt").progress(100, 100);

        expect(progress).toEqual([25, 75]);
    });

    test("ids with the name of an object property are plain ids", function () {
        const preload = new Preload();

        preload.load("__proto__", "a.json");
        request("a.json").succeed('{ "value": 1 }');

        expect(preload.get("__proto__")).toEqual({ value: 1 });
        expect(preload.get("toString")).toBe(undefined);
        expect(preload.get("value")).toBe(undefined);
    });

    test("getType() uses the file name's extension (ignoring the case and the url's query/hash)", function () {
        expect(Preload.getType("image.PNG")).toBe("image");
        expect(Preload.getType("image.webp")).toBe("image");
        expect(Preload.getType("jump.wav")).toBe("audio");
        expect(Preload.getType("data.json?v=2")).toBe("json");
        expect(Preload.getType("notes.txt#top")).toBe("text");
        expect(Preload.getType("/steal?q=.json")).toBe(null);
        expect(Preload.getType("folder.v2/file")).toBe(null);
    });

    test("loadManifest() resolves with the files once they all loaded", async function () {
        const preload = new Preload();
        const promise = preload.loadManifest(
            [
                { id: "a", path: "a.json" },
                { id: "b", path: "b.txt" },
            ],
            "data/",
        );

        request("data/a.json").succeed('{ "value": 1 }');
        request("data/b.txt").succeed("text");

        await expect(promise).resolves.toEqual({
            failedIds: [],
            loadedIds: ["a", "b"],
        });
    });

    test("loadManifest() rejects with the required files that failed (not the optional ones)", async function () {
        const preload = new Preload();
        const events = record(preload);
        const promise = preload.loadManifest([
            { id: "level", path: "level.json" },
            { id: "map", path: "map.json" },
            { id: "music", path: "music.txt", optional: true },
        ]);

        request("level.json").succeed('{ "value": 1 }');
        request("map.json").succeed("x", 404);
        request("music.txt").fail("error");

        const error = await promise.catch((error: unknown) => error);

        expect(error).toBeInstanceOf(PreloadError);
        expect((error as PreloadError).failedIds).toEqual(["map"]);
        expect((error as PreloadError).data).toEqual({
            failedIds: ["map", "music"],
            loadedIds: ["level"],
        });

        // the events are dispatched as well
        expect(
            events.filter((event) => event.type === "complete"),
        ).toHaveLength(1);
    });

    test("loadManifest() that isn't awaited doesn't give an unhandled rejection (a game that uses the events)", async function () {
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => unhandled.push(reason);

        process.on("unhandledRejection", onUnhandled);

        const preload = new Preload();

        preload.loadManifest([{ id: "level", path: "level.json" }]);
        request("level.json").succeed("x", 404);

        // let the rejection be reported, if it's unhandled
        await new Promise((resolve) => setTimeout(resolve, 10));
        process.off("unhandledRejection", onUnhandled);

        expect(unhandled).toEqual([]);
    });

    test("loadManifest() resolves when only optional files failed", async function () {
        const preload = new Preload();
        const promise = preload.loadManifest([
            { id: "level", path: "level.json" },
            { id: "music", path: "music.txt", optional: true },
        ]);

        request("level.json").succeed('{ "value": 1 }');
        request("music.txt").fail("timeout");

        await expect(promise).resolves.toEqual({
            failedIds: ["music"],
            loadedIds: ["level"],
        });
    });

    test("loadManifest() settles even when a complete listener throws", async function () {
        const reportError = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const preload = new Preload();

        preload.addEventListener("complete", () => {
            throw new Error("listener error");
        });

        const promise = preload.loadManifest([{ id: "a", path: "a.txt" }]);

        request("a.txt").succeed("data");

        await expect(promise).resolves.toEqual({
            failedIds: [],
            loadedIds: ["a"],
        });
        expect(reportError).toHaveBeenCalledTimes(1);
    });

    test("loadManifest() resolves with its own files (the complete event has the files of all the calls)", async function () {
        const preload = new Preload();
        const events = record(preload);
        const first = preload.loadManifest([{ id: "a", path: "a.txt" }]);
        const second = preload.loadManifest([{ id: "b", path: "b.txt" }]);

        // the first one is done before the other
        request("a.txt").succeed("a");
        await expect(first).resolves.toEqual({
            failedIds: [],
            loadedIds: ["a"],
        });

        request("b.txt").fail("error");

        const error = await second.catch((error: unknown) => error);

        expect((error as PreloadError).data).toEqual({
            failedIds: ["b"],
            loadedIds: [],
        });
        expect(events.filter((event) => event.type === "complete")).toEqual([
            { type: "complete", data: { failedIds: ["b"], loadedIds: ["a"] } },
        ]);
    });

    test("loadManifest() with an empty manifest resolves, and dispatches the complete event", async function () {
        const preload = new Preload();
        const events = record(preload);

        await expect(preload.loadManifest([])).resolves.toEqual({
            failedIds: [],
            loadedIds: [],
        });
        expect(events).toEqual([
            { type: "complete", data: { failedIds: [], loadedIds: [] } },
        ]);
    });

    test("a file with an invalid type or path throws before loading anything", function () {
        const preload = new Preload();

        expect(() =>
            preload.loadManifest([
                { id: "a", path: "a.json" },
                { id: "b", path: "b.unknown" },
            ]),
        ).toThrow("Invalid file type: b.unknown");
        expect(() =>
            preload.loadManifest([
                { id: "a", path: "a.json" },
                { id: "b", path: "http://[b.json" },
            ]),
        ).toThrow("Invalid path: http://[b.json");
        expect(() => preload.load("a", "a.unknown")).toThrow(
            "Invalid file type.",
        );
        expect(() => preload.load("a", "a.txt", 7 as Preload.TYPES)).toThrow(
            "Invalid file type.",
        );
        expect(() => preload.load("a", "http://[a.txt")).toThrow(
            "Invalid path",
        );
        expect(FakeRequest.all).toHaveLength(0);
    });

    test("without a page (in tests that fake the requests), the path isn't checked", function () {
        const preload = new Preload();

        vi.stubGlobal("document", undefined);
        preload.load("a", "a.txt");
        vi.unstubAllGlobals();
        vi.stubGlobal("XMLHttpRequest", FakeRequest);

        request("a.txt").succeed("a");
        expect(preload.getText("a")).toBe("a");
    });

    test("a file loaded with a type is that type, whatever its extension", function () {
        const preload = new Preload();

        preload.load("notes", "notes.json", Preload.TYPES.text);
        request("notes.json").succeed('{ "value": 1 }');

        expect(preload.getText("notes")).toBe('{ "value": 1 }');
        expect(preload.getJson("notes")).toBe(undefined);
    });

    test("with saveGlobal, the files are on Game.Preload as well", function () {
        const preload = new Preload({ saveGlobal: true });

        preload.load("level", "level.json");
        request("level.json").succeed('{ "cars": 3 }');

        expect(Preload.requireJson("level")).toEqual({ cars: 3 });
        expect(Preload.get("level")).toBe(preload.get("level"));

        delete Preload.DATA["level"];
    });

    test("an audio file fails where audio isn't supported", async function () {
        const preload = new Preload();
        const events = record(preload);

        preload.load("music", "music.ogg");
        expect(request("music.ogg").responseType).toBe("arraybuffer");
        request("music.ogg").succeed(new ArrayBuffer(8));
        await flushPromises();

        expect(events.map((event) => event.type)).toEqual([
            "error",
            "complete",
        ]);
        expect(events[0].data.error).toEqual(
            new Error("Audio isn't supported."),
        );
    });

    test("an audio file that can't be decoded fails (an error event, and a rejected loadManifest())", async function () {
        vi.stubGlobal(
            "AudioContext",
            class {
                state = "running";
                destination = {};
                onstatechange = null;

                createGain() {
                    return { gain: { value: 1 }, connect() {} };
                }

                decodeAudioData() {
                    return Promise.reject(
                        new DOMException(
                            "Unable to decode audio data",
                            "EncodingError",
                        ),
                    );
                }
            },
        );
        vi.resetModules();

        const Sound = await import("./sound");
        const module = await import("./preload");

        Sound.init();

        const preload = new module.Preload();
        const events = record(preload as unknown as Preload);
        const promise = preload.loadManifest([
            { id: "music", path: "music.ogg" },
        ]);

        request("music.ogg").succeed(new ArrayBuffer(8));
        await flushPromises();

        expect(events.map((event) => event.type)).toEqual([
            "error",
            "complete",
        ]);
        expect(events[0].data).toEqual({
            id: "music",
            error: expect.objectContaining({ name: "EncodingError" }),
        });
        expect(events[1].data).toEqual({ failedIds: ["music"], loadedIds: [] });

        const error = await promise.catch((error: unknown) => error);

        expect(error).toBeInstanceOf(module.PreloadError);
        expect((error as PreloadError).failedIds).toEqual(["music"]);
    });

    test("with saveGlobal, a file is on Game.Preload even when a fileload listener throws", function () {
        vi.spyOn(window, "reportError").mockImplementation(() => {});
        const preload = new Preload({ saveGlobal: true });

        preload.addEventListener("fileload", () => {
            throw new Error("listener error");
        });
        preload.load("level", "level.json");
        request("level.json").succeed('{ "cars": 3 }');

        expect(Preload.getJson("level")).toEqual({ cars: 3 });

        delete Preload.DATA["level"];
    });

    test("a json file with just null in it loads", function () {
        const preload = new Preload();
        const events = record(preload);

        preload.load("a", "a.json");
        request("a.json").succeed("null");

        expect(events).toEqual([
            { type: "fileload", data: { id: "a", data: null } },
            { type: "complete", data: { failedIds: [], loadedIds: ["a"] } },
        ]);
        expect(preload.getJson("a")).toBe(null);
        expect(preload.requireJson("a")).toBe(null);
    });

    test("an audio file is decoded into the AudioBuffer that Sound.play() takes", async function () {
        const buffer = { duration: 10 } as AudioBuffer;

        // a new `Sound` module (it keeps its audio context in the module), with a fake audio context
        vi.stubGlobal(
            "AudioContext",
            class {
                state = "running";
                destination = {};
                onstatechange = null;

                createGain() {
                    return { gain: { value: 1 }, connect() {} };
                }

                decodeAudioData() {
                    return Promise.resolve(buffer);
                }
            },
        );
        vi.resetModules();

        const Sound = await import("./sound");
        const module = await import("./preload");

        Sound.init();

        const preload = new module.Preload({ saveGlobal: true });

        preload.load("music", "music.mp3");
        request("music.mp3").succeed(new ArrayBuffer(8));
        await flushPromises();

        expect(preload.requireAudio("music")).toBe(buffer);
        expect(module.Preload.getAudio("music")).toBe(buffer);
    });

    test("the require*() getters return the file, or throw an error naming the id", function () {
        const preload = new Preload();

        preload.load("text", "a.txt");
        preload.load("data", "b.json");
        request("a.txt").succeed("hello");
        request("b.json").succeed('{ "value": 1 }');

        expect(preload.requireText("text")).toBe("hello");
        expect(preload.requireJson<{ value: number }>("data").value).toBe(1);
        expect(() => preload.requireJson("levle")).toThrow(/"levle"/);
        expect(() => preload.requireImage("text")).toThrow(/image .*"text"/);
        expect(() => preload.requireAudio("text")).toThrow(/audio/);

        // with `saveGlobal`, on `Preload`
        Preload.DATA["global"] = "saved";
        expect(Preload.requireText("global")).toBe("saved");
        expect(() => Preload.requireJson("nothing")).toThrow(/"nothing"/);
        delete Preload.DATA["global"];
    });

    test("the typed getters return undefined for a missing file, or one of another type", function () {
        const preload = new Preload();

        preload.load("text", "a.txt");
        preload.load("data", "b.json");
        request("a.txt").succeed("hello");
        request("b.json").succeed('{ "value": 1 }');

        expect(preload.getText("text")).toBe("hello");
        expect(preload.getText("data")).toBe(undefined);
        expect(preload.getJson<{ value: number }>("data")?.value).toBe(1);
        expect(preload.getJson("text")).toBe(undefined);
        expect(preload.getJson("missing")).toBe(undefined);
        expect(preload.getImage("text")).toBe(undefined);
        expect(preload.getAudio("text")).toBe(undefined);
    });
});
