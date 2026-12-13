import { EventDispatcher, EventDispatcherArgs } from "./event_dispatcher.js";
import * as Utilities from "@drk4/utilities";
import * as Sound from "./sound.js";

export interface PreloadArgs extends EventDispatcherArgs {
    saveGlobal?: boolean; // save the files on `Game.Preload` as well (to get them from there), not only on this object
    timeout?: number; // time (in seconds) a file can take to load, before it fails (default 0, no limit)
}

/**
 * Data of the `error` event (only the properties that apply to the failure are set).
 */
export interface PreloadErrorData {
    id: string;
    event?: ProgressEvent; // a network error, or the request took longer than the `timeout`
    status?: number; // the response had an error status (404, 500, etc)
    error?: unknown; // the file couldn't be parsed (invalid json) or decoded (images, audio)
}

/**
 * Data of the `complete` event (all the files that were loading), and what `loadManifest()` resolves with (the files of
 * the manifest).
 */
export interface PreloadCompleteData {
    failedIds: string[]; // the files that couldn't be loaded (check it before starting the game)
    loadedIds: string[];
}

/**
 * A file to load with `loadManifest()`.
 */
export interface PreloadManifestEntry {
    id: string;
    path: string;
    optional?: boolean; // the game can run without it (the music, for example), so it doesn't fail the `loadManifest()` promise
}

/**
 * The error `loadManifest()` rejects with, when files that aren't `optional` fail to load.
 */
export class PreloadError extends Error {
    failedIds: string[]; // the files of the manifest that failed and aren't optional
    data: PreloadCompleteData; // the files of the manifest that loaded, and the ones that failed (optional or not)

    constructor(failedIds: string[], data: PreloadCompleteData) {
        super(`Couldn't load: ${failedIds.join(", ")}.`);

        this.name = "PreloadError";
        this.failedIds = failedIds;
        this.data = data;
    }
}

function asImage(data: unknown) {
    return typeof HTMLImageElement !== "undefined" &&
        data instanceof HTMLImageElement
        ? data
        : undefined;
}

function asAudio(data: unknown) {
    return Sound.isAudioBuffer(data) ? data : undefined;
}

function asText(data: unknown) {
    return typeof data === "string" ? data : undefined;
}

/**
 * The file, or an error naming the id when there's no such file (for the `require*()` getters).
 */
function required<T>(file: T | undefined, id: string, kind: string): T {
    if (file === undefined) {
        throw new Error(
            `There's no ${kind} loaded with the id "${id}" (check the id, and that it's in the manifest).`,
        );
    }

    return file;
}

/**
 * The events of `Preload`, and the data their listeners get.
 */
export interface PreloadEvents {
    complete: PreloadCompleteData;
    error: PreloadErrorData;
    abort: { id: string; event: ProgressEvent };
    progress: number; // the percentage of all the files being loaded (0 to 100)
    fileload: { id: string; data: any };
}

/**
 * The data of the utilities' `complete` event, or of what their `loadManifest()` resolves with (without their deprecated
 * `failed_ids` and `loaded_ids`).
 */
function completeData({
    failedIds,
    loadedIds,
}: Utilities.PreloadResult): PreloadCompleteData {
    return { failedIds, loadedIds };
}

/**
 * The data of the utilities' `error` event, with only what applies to the failure (theirs has the event and the status
 * of every failure).
 */
function errorData({
    id,
    event,
    status,
    error,
}: Utilities.PreloadEvents["error"]): PreloadErrorData {
    // a network error, or the request took longer than the `timeout` (which has a `TimeoutError` as well)
    if (event.type === "error" || event.type === "timeout") {
        return { id, event };
    }

    // the file couldn't be parsed or decoded
    if (error !== undefined) {
        return { id, error };
    }

    return { id, status };
}

/**
 * Decode an audio file into the `AudioBuffer` that `Sound.play()` takes (with the engine's audio context).
 */
function decodeAudio(data: ArrayBuffer) {
    return new Promise<AudioBuffer>((resolve, reject) => {
        if (!Sound.decodeAudio(data, resolve, reject)) {
            reject(new Error("Audio isn't supported."));
        }
    });
}

/**
 * Throws when the path isn't a valid url, which the request can't open (the utilities' `Preload` would reject its promise
 * instead, which a game that uses the events doesn't see). So a wrong path throws from the call that loads it, before
 * any file is loaded.
 */
function checkPath(path: string) {
    // (without a page, like in tests that fake the requests, there's no base url to check it with)
    if (typeof document === "undefined") {
        return;
    }

    try {
        new URL(path, document.baseURI);
    } catch {
        throw new Error(`Invalid path: ${path}`);
    }
}

/**
 * Loads the files of a game (images, audio, json and text), with the `Preload` of `@drk4/utilities`. The audio files
 * are decoded for `Sound.play()`.
 *
 * Basic Usage:
 *
 *     const preload = new Game.Preload({ saveGlobal: true });
 *
 *     try {
 *         await preload.loadManifest([
 *             { id: 'ship', path: 'ship.png' },
 *             { id: 'music', path: 'music.ogg', optional: true }, // the game can run without it
 *         ]);
 *     } catch ( error ) {
 *         // `error.failedIds` has the files that couldn't be loaded (and aren't optional)
 *     }
 *
 *     const ship = new Game.Bitmap({ image: Game.Preload.requireImage( 'ship' ) });
 *     const music = Game.Preload.getAudio( 'music' ); // `undefined` when it failed to load
 *
 *         // or file by file, with the events
 *     preload.addEventListener( 'complete', function( data ) {
 *         if ( data.failedIds.length > 0 ) {
 *             // show an error, instead of starting the game with missing files
 *         }
 *     });
 *     preload.load( 'id', 'path_to_file.png' );
 *
 * Get the files the game can't run without with `requireImage()`, `requireAudio()`, `requireJson()` or `requireText()`,
 * which throw an error naming the id when there's no such file (after `loadManifest()` resolved, that can only be a
 * wrong id). Get the optional ones with `getImage()`, `getAudio()`, `getJson()` or `getText()` (on the object, or on
 * `Game.Preload` with `saveGlobal`). They return `undefined` for a file that wasn't loaded (or is of another type), which
 * TypeScript makes you check. `get()` returns `any`.
 *
 * The type of a file comes from its extension (ignoring the case, and the url's query/hash), see `Preload.EXTENSIONS`:
 *
 * - `image` (png, jpg, jpeg, gif, webp, avif, svg, bmp, ico) -- an `HTMLImageElement`
 * - `json` (json) -- the parsed value
 * - `text` (txt) -- a string
 * - `audio` (ogg, oga, opus, mp3, wav, m4a, aac, flac, weba) -- an `AudioBuffer`, which `Sound.play()` takes
 *
 * A file with another extension throws, unless its type is given to `load()` (`Preload.TYPES`).
 *
 * Events (the listeners are typed, see `PreloadEvents`):
 *
 * - `complete` -- `listener( data: PreloadCompleteData );`
 *   Dispatched once all the files that are loading were dealt with (loaded or failed), also after an empty manifest. More
 *   files can be loaded from the listener.
 * - `error` -- `listener( data: PreloadErrorData );`
 *   Dispatched for every file that fails to load: network errors and timeouts (`event`), error statuses (`status`), and files that
 *   can't be parsed or decoded (`error`).
 * - `abort` -- `listener( data: { id: string; event: ProgressEvent; } );`
 * - `progress` -- `listener( progress: number );`
 * - `fileload` -- `listener( data: { id: string; data: Object; } );`
 *
 * A listener that throws doesn't stop the loading (its error is reported, with `reportError()`).
 *
 * The `path` is used as is, so don't build it from untrusted data (a url parameter, user input, etc) without validating it first.
 *
 * Examples -- `clone`, `minesweeper`, `multiple_canvas`, `preload`, `sprite`
 */
export class Preload extends EventDispatcher {
    saveGlobal: boolean;
    readonly timeout: number; // time (in seconds) a file can take to load (0 is no limit)
    protected _preload: Utilities.Preload<AudioBuffer>; // loads the files

    constructor(args?: PreloadArgs) {
        super(args);

        let saveGlobal = false;
        let timeout = 0;

        if (typeof args !== "undefined") {
            if (Utilities.isBoolean(args.saveGlobal)) {
                saveGlobal = args.saveGlobal;
            }

            if (Utilities.isNumber(args.timeout) && args.timeout > 0) {
                timeout = args.timeout;
            }
        }

        this.saveGlobal = saveGlobal;
        this.timeout = timeout;
        this._preload = new Utilities.Preload<AudioBuffer>({
            timeout: timeout * 1000,
            decodeAudio: decodeAudio,
        });

        // its events, with the engine's data
        this._preload.addEventListener("fileload", (data) => {
            if (this.saveGlobal) {
                Preload.DATA[data.id] = data.data;
            }

            this.dispatchEvent("fileload", data);
        });
        this._preload.addEventListener("error", (data) => {
            this.dispatchEvent("error", errorData(data));
        });
        this._preload.addEventListener("abort", (data) => {
            this.dispatchEvent("abort", data);
        });
        this._preload.addEventListener("progress", (progress) => {
            this.dispatchEvent("progress", progress);
        });
        this._preload.addEventListener("complete", (data) => {
            this.dispatchEvent("complete", completeData(data));
        });
    }

    /**
     * Add a listener to one of the events (see `PreloadEvents` for the data each one gets).
     *
     * @return If it was successfully added (`false` when it isn't a function, or was already added).
     */
    override addEventListener<K extends keyof PreloadEvents>(
        type: K,
        listener: (data: PreloadEvents[K]) => any,
    ) {
        return super.addEventListener(type, listener);
    }

    /**
     * Remove a listener of an event, or all its listeners (when `listener` isn't given).
     *
     * @return If it was successfully removed.
     */
    override removeEventListener<K extends keyof PreloadEvents>(
        type: K,
        listener?: (data: PreloadEvents[K]) => any,
    ) {
        return super.removeEventListener(type, listener);
    }

    /**
     * Load a file.
     *
     * @param id The id to be used later on to get the element.
     * @param path Path to the file.
     * @param typeId Type of the file to load. If not provided then it will try to determine the type from the file extension.
     * @throws When the file's type isn't supported, or its path isn't a valid url (then it isn't loaded).
     */
    load(id: string, path: string, typeId?: Preload.TYPES) {
        const type =
            typeof typeId === "undefined"
                ? Preload.getType(path)
                : (Preload.TYPES[typeId] as Preload.FileType | undefined);

        if (!type) {
            throw new Error("Invalid file type.");
        }

        checkPath(path);

        // (with the type and the path checked, it only resolves: a file that fails is in the events)
        void this._preload.load(id, path, { type: type });
    }

    /**
     * Load several files.
     *
     * The returned promise resolves once the manifest's files were dealt with (with the ones that loaded, and the ones
     * that failed), or rejects with a `PreloadError` when any file that isn't `optional` fails to load. Awaiting it
     * makes a missing file an error, instead of a game that starts without it. The events are dispatched as well, and a
     * game that uses them instead can ignore the promise (its rejection isn't reported as unhandled).
     *
     * @param manifest Has the information about the files (`optional` ones don't fail the promise).
     * @param basePath Base path for all the files in the manifest.
     * @throws When a file's type isn't supported, or its path isn't a valid url (then none of the files is loaded).
     */
    loadManifest(manifest: PreloadManifestEntry[], basePath = "") {
        // check all the files first, so an invalid one doesn't leave the others loading
        const files = manifest.map((file) => {
            const path = basePath + file.path;
            const type = Preload.getType(path);

            if (!type) {
                throw new Error(`Invalid file type: ${file.path}`);
            }

            checkPath(path);

            return {
                id: file.id,
                path: path,
                type: type,
                optional: file.optional,
            };
        });

        const promise = this._preload
            .loadManifest(files, { rejectOnError: true })
            .then(completeData, (error: unknown) => {
                throw error instanceof Utilities.PreloadError
                    ? new PreloadError(
                          error.failedIds,
                          completeData(error.result),
                      )
                    : error;
            });

        // a game that uses the events instead (and doesn't await it) doesn't get an unhandled rejection, but an
        // `await` still throws
        promise.catch(() => {});

        return promise;
    }

    /**
     * Get a previously loaded file (as `any`). See `getImage()`, `getAudio()`, `getJson()` and `getText()` for typed
     * versions.
     *
     * @param id The id of the file.
     */
    get(id: string) {
        return this._preload.get(id);
    }

    /**
     * Get a loaded image, or `undefined` when there isn't one with that id.
     */
    getImage(id: string) {
        return this._preload.getImage(id);
    }

    /**
     * Get a loaded audio file (decoded), or `undefined` when there isn't one with that id.
     */
    getAudio(id: string) {
        return this._preload.getAudio(id);
    }

    /**
     * Get a loaded text file, or `undefined` when there isn't one with that id.
     */
    getText(id: string) {
        return this._preload.getText(id);
    }

    /**
     * Get a loaded json file (parsed), or `undefined` when there isn't one with that id. The data isn't checked
     * against `T`.
     */
    getJson<T = unknown>(id: string): T | undefined {
        return this._preload.getJson<T>(id);
    }

    /**
     * Get a loaded image. Throws an error naming the id when there isn't one (for the files the game can't run
     * without: after `loadManifest()` resolved, that can only be a wrong id).
     */
    requireImage(id: string) {
        return required(this.getImage(id), id, "image");
    }

    /**
     * Get a loaded audio file (decoded). Throws an error naming the id when there isn't one (see `requireImage()`).
     */
    requireAudio(id: string) {
        return required(this.getAudio(id), id, "audio file");
    }

    /**
     * Get a loaded text file. Throws an error naming the id when there isn't one (see `requireImage()`).
     */
    requireText(id: string) {
        return required(this.getText(id), id, "text file");
    }

    /**
     * Get a loaded json file (parsed). Throws an error naming the id when there isn't one (see `requireImage()`). The
     * data isn't checked against `T`.
     */
    requireJson<T = unknown>(id: string): T {
        return required(this.getJson<T>(id), id, "json file");
    }
}

export namespace Preload {
    // supported file types
    export enum TYPES {
        image,
        json,
        text,
        audio,
    }

    // the name of each type
    export type FileType = "image" | "json" | "text" | "audio";

    // file extensions of each type
    export const EXTENSIONS: Record<FileType, string[]> = {
        image: [
            "png",
            "jpg",
            "jpeg",
            "gif",
            "webp",
            "avif",
            "svg",
            "bmp",
            "ico",
        ],
        json: ["json"],
        text: ["txt"],
        audio: [
            "ogg",
            "oga",
            "opus",
            "mp3",
            "wav",
            "m4a",
            "aac",
            "flac",
            "weba",
        ],
    };

    /**
     * The `XMLHttpRequest` response type of each file type.
     *
     * @deprecated The engine doesn't use it anymore: the files are loaded by the utilities' `Preload` (it's removed in
     * v5).
     */
    export const RESPONSE_TYPE: Record<FileType, XMLHttpRequestResponseType> = {
        image: "blob",
        json: "json",
        text: "text",
        audio: "arraybuffer",
    };

    // key is the 'id'
    // value is the 'data'
    // (without a prototype, so ids like `__proto__` are plain keys)
    export const DATA: Record<string, any> = Object.create(null);

    /**
     * Get an element that was saved in the global `DATA` object.
     *
     * @param id The id of the element we're retrieving.
     * @return The preloaded element.
     */
    export function get(id: string) {
        return DATA[id];
    }

    /**
     * Get a loaded image (saved in the global `DATA` object), or `undefined` when there isn't one with that id.
     */
    export function getImage(id: string) {
        return asImage(DATA[id]);
    }

    /**
     * Get a loaded audio file (decoded, saved in the global `DATA` object), or `undefined` when there isn't one with
     * that id.
     */
    export function getAudio(id: string) {
        return asAudio(DATA[id]);
    }

    /**
     * Get a loaded text file (saved in the global `DATA` object), or `undefined` when there isn't one with that id.
     */
    export function getText(id: string) {
        return asText(DATA[id]);
    }

    /**
     * Get a loaded json file (parsed, saved in the global `DATA` object), or `undefined` when there isn't a file with
     * that id. It doesn't check that the file is json (`DATA` doesn't keep the types, the object's `getJson()` does),
     * nor the data against `T`.
     */
    export function getJson<T = unknown>(id: string): T | undefined {
        return DATA[id] as T | undefined;
    }

    /**
     * Get a loaded image (saved in the global `DATA` object). Throws an error naming the id when there isn't one (for
     * the files the game can't run without: after `loadManifest()` resolved, that can only be a wrong id).
     */
    export function requireImage(id: string) {
        return required(getImage(id), id, "image");
    }

    /**
     * Get a loaded audio file (decoded, saved in the global `DATA` object). Throws an error naming the id when there
     * isn't one.
     */
    export function requireAudio(id: string) {
        return required(getAudio(id), id, "audio file");
    }

    /**
     * Get a loaded text file (saved in the global `DATA` object). Throws an error naming the id when there isn't one.
     */
    export function requireText(id: string) {
        return required(getText(id), id, "text file");
    }

    /**
     * Get a loaded json file (parsed, saved in the global `DATA` object). Throws an error naming the id when there
     * isn't a file with that id. Like `getJson()`, it doesn't check that the file is json, nor the data against `T`.
     */
    export function requireJson<T = unknown>(id: string): T {
        return required(getJson<T>(id), id, "json file");
    }

    /**
     * Determine the type of a file based on its extension (ignoring the case, and the url's query/hash).
     *
     * @param file The file name.
     * @return The file type.
     */
    export function getType(file: string): FileType | null {
        const name = file.split(/[?#]/)[0];
        const dot = name.lastIndexOf(".");

        // no extension (a dot before the last `/` is part of a folder name)
        if (dot < 0 || dot < name.lastIndexOf("/")) {
            return null;
        }

        const extension = name.slice(dot + 1).toLowerCase();

        for (const type in EXTENSIONS) {
            const fileType = type as FileType;

            if (Object.prototype.hasOwnProperty.call(EXTENSIONS, type)) {
                if (EXTENSIONS[fileType].indexOf(extension) >= 0) {
                    return fileType;
                }
            }
        }

        return null;
    }
}
