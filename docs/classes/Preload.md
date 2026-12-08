[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Preload

# Class: Preload

Defined in: [source/preload.ts:217](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L217)

Loads the files of a game (images, audio, json and text), with the `Preload` of `@drk4/utilities`. The audio files
are decoded for `Sound.play()`.

Basic Usage:

    const preload = new Game.Preload({ saveGlobal: true });

    try {
        await preload.loadManifest([
            { id: 'ship', path: 'ship.png' },
            { id: 'music', path: 'music.ogg', optional: true }, // the game can run without it
        ]);
    } catch ( error ) {
        // `error.failedIds` has the files that couldn't be loaded (and aren't optional)
    }

    const ship = new Game.Bitmap({ image: Game.Preload.requireImage( 'ship' ) });
    const music = Game.Preload.getAudio( 'music' ); // `undefined` when it failed to load

        // or file by file, with the events
    preload.addEventListener( 'complete', function( data ) {
        if ( data.failedIds.length > 0 ) {
            // show an error, instead of starting the game with missing files
        }
    });
    preload.load( 'id', 'path_to_file.png' );

Get the files the game can't run without with `requireImage()`, `requireAudio()`, `requireJson()` or `requireText()`,
which throw an error naming the id when there's no such file (after `loadManifest()` resolved, that can only be a
wrong id). Get the optional ones with `getImage()`, `getAudio()`, `getJson()` or `getText()` (on the object, or on
`Game.Preload` with `saveGlobal`). They return `undefined` for a file that wasn't loaded (or is of another type), which
TypeScript makes you check. `get()` returns `any`.

The type of a file comes from its extension (ignoring the case, and the url's query/hash), see `Preload.EXTENSIONS`:

- `image` (png, jpg, jpeg, gif, webp, avif, svg, bmp, ico) -- an `HTMLImageElement`
- `json` (json) -- the parsed value
- `text` (txt) -- a string
- `audio` (ogg, oga, opus, mp3, wav, m4a, aac, flac, weba) -- an `AudioBuffer`, which `Sound.play()` takes

A file with another extension throws, unless its type is given to `load()` (`Preload.TYPES`).

Events (the listeners are typed, see `PreloadEvents`):

- `complete` -- `listener( data: PreloadCompleteData );`
  Dispatched once all the files that are loading were dealt with (loaded or failed), also after an empty manifest. More
  files can be loaded from the listener.
- `error` -- `listener( data: PreloadErrorData );`
  Dispatched for every file that fails to load: network errors and timeouts (`event`), error statuses (`status`), and files that
  can't be parsed or decoded (`error`).
- `abort` -- `listener( data: { id: string; event: ProgressEvent; } );`
- `progress` -- `listener( progress: number );`
- `fileload` -- `listener( data: { id: string; data: Object; } );`

A listener that throws doesn't stop the loading (its error is reported, with `reportError()`).

The `path` is used as is, so don't build it from untrusted data (a url parameter, user input, etc) without validating it first.

Examples -- `clone`, `minesweeper`, `multiple_canvas`, `preload`, `sprite`

## Extends

- [`EventDispatcher`](EventDispatcher.md)

## Constructors

### Constructor

> **new Preload**(`args?`): `Preload`

Defined in: [source/preload.ts:222](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L222)

#### Parameters

##### args?

[`PreloadArgs`](../interfaces/PreloadArgs.md)

#### Returns

`Preload`

#### Overrides

[`EventDispatcher`](EventDispatcher.md).[`constructor`](EventDispatcher.md#constructor)

## Properties

### \_listeners

> `protected` **\_listeners**: `Map`\<`string`, `ListenerEntry`[]\>

Defined in: [source/event\_dispatcher.ts:34](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/event_dispatcher.ts#L34)

#### Inherited from

[`EventDispatcher`](EventDispatcher.md).[`_listeners`](EventDispatcher.md#_listeners)

---

### \_preload

> `protected` **\_preload**: `Preload`\<`AudioBuffer`\>

Defined in: [source/preload.ts:220](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L220)

---

### saveGlobal

> **saveGlobal**: `boolean`

Defined in: [source/preload.ts:218](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L218)

---

### timeout

> `readonly` **timeout**: `number`

Defined in: [source/preload.ts:219](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L219)

## Methods

### addEventListener()

> **addEventListener**\<`K`\>(`type`, `listener`): `boolean`

Defined in: [source/preload.ts:272](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L272)

Add a listener to one of the events (see `PreloadEvents` for the data each one gets).

#### Type Parameters

##### K

`K` _extends_ keyof [`PreloadEvents`](../interfaces/PreloadEvents.md)

#### Parameters

##### type

`K`

##### listener

(`data`) => `any`

#### Returns

`boolean`

If it was successfully added (`false` when it isn't a function, or was already added).

#### Overrides

[`EventDispatcher`](EventDispatcher.md).[`addEventListener`](EventDispatcher.md#addeventlistener)

---

### dispatchEvent()

> **dispatchEvent**(`type`, `data?`): `void`

Defined in: [source/event\_dispatcher.ts:125](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/event_dispatcher.ts#L125)

Dispatches an event, which will trigger the listeners of that event.

#### Parameters

##### type

`string`

Type of the event to dispatch.

##### data?

`any`

Data to be sent to every listener.

#### Returns

`void`

#### Inherited from

[`EventDispatcher`](EventDispatcher.md).[`dispatchEvent`](EventDispatcher.md#dispatchevent)

---

### get()

> **get**(`id`): `any`

Defined in: [source/preload.ts:371](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L371)

Get a previously loaded file (as `any`). See `getImage()`, `getAudio()`, `getJson()` and `getText()` for typed
versions.

#### Parameters

##### id

`string`

The id of the file.

#### Returns

`any`

---

### getAudio()

> **getAudio**(`id`): `AudioBuffer` \| `undefined`

Defined in: [source/preload.ts:385](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L385)

Get a loaded audio file (decoded), or `undefined` when there isn't one with that id.

#### Parameters

##### id

`string`

#### Returns

`AudioBuffer` \| `undefined`

---

### getImage()

> **getImage**(`id`): `HTMLImageElement` \| `undefined`

Defined in: [source/preload.ts:378](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L378)

Get a loaded image, or `undefined` when there isn't one with that id.

#### Parameters

##### id

`string`

#### Returns

`HTMLImageElement` \| `undefined`

---

### getJson()

> **getJson**\<`T`\>(`id`): `T` \| `undefined`

Defined in: [source/preload.ts:400](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L400)

Get a loaded json file (parsed), or `undefined` when there isn't one with that id. The data isn't checked
against `T`.

#### Type Parameters

##### T

`T` = `unknown`

#### Parameters

##### id

`string`

#### Returns

`T` \| `undefined`

---

### getText()

> **getText**(`id`): `string` \| `undefined`

Defined in: [source/preload.ts:392](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L392)

Get a loaded text file, or `undefined` when there isn't one with that id.

#### Parameters

##### id

`string`

#### Returns

`string` \| `undefined`

---

### hasListeners()

> **hasListeners**(`type`): `boolean`

Defined in: [source/event\_dispatcher.ts:146](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/event_dispatcher.ts#L146)

Check if there are listeners to a particular event type.

#### Parameters

##### type

`string`

The event type to check.

#### Returns

`boolean`

If there are listeners or not.

#### Inherited from

[`EventDispatcher`](EventDispatcher.md).[`hasListeners`](EventDispatcher.md#haslisteners)

---

### load()

> **load**(`id`, `path`, `typeId?`): `void`

Defined in: [source/preload.ts:299](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L299)

Load a file.

#### Parameters

##### id

`string`

The id to be used later on to get the element.

##### path

`string`

Path to the file.

##### typeId?

[`TYPES`](../Game-Engine/namespaces/Preload/enumerations/TYPES.md)

Type of the file to load. If not provided then it will try to determine the type from the file extension.

#### Returns

`void`

#### Throws

When the file's type isn't supported, or its path isn't a valid url (then it isn't loaded).

---

### loadManifest()

> **loadManifest**(`manifest`, `basePath?`): `Promise`\<[`PreloadCompleteData`](../interfaces/PreloadCompleteData.md)\>

Defined in: [source/preload.ts:327](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L327)

Load several files.

The returned promise resolves once the manifest's files were dealt with (with the ones that loaded, and the ones
that failed), or rejects with a `PreloadError` when any file that isn't `optional` fails to load. Awaiting it
makes a missing file an error, instead of a game that starts without it. The events are dispatched as well, and a
game that uses them instead can ignore the promise (its rejection isn't reported as unhandled).

#### Parameters

##### manifest

[`PreloadManifestEntry`](../interfaces/PreloadManifestEntry.md)[]

Has the information about the files (`optional` ones don't fail the promise).

##### basePath?

`string` = `""`

Base path for all the files in the manifest.

#### Returns

`Promise`\<[`PreloadCompleteData`](../interfaces/PreloadCompleteData.md)\>

#### Throws

When a file's type isn't supported, or its path isn't a valid url (then none of the files is loaded).

---

### removeAllEventListeners()

> **removeAllEventListeners**(): `void`

Defined in: [source/event\_dispatcher.ts:109](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/event_dispatcher.ts#L109)

Remove all the event listeners.

#### Returns

`void`

#### Inherited from

[`EventDispatcher`](EventDispatcher.md).[`removeAllEventListeners`](EventDispatcher.md#removealleventlisteners)

---

### removeEventListener()

> **removeEventListener**\<`K`\>(`type`, `listener?`): `boolean`

Defined in: [source/preload.ts:284](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L284)

Remove a listener of an event, or all its listeners (when `listener` isn't given).

#### Type Parameters

##### K

`K` _extends_ keyof [`PreloadEvents`](../interfaces/PreloadEvents.md)

#### Parameters

##### type

`K`

##### listener?

(`data`) => `any`

#### Returns

`boolean`

If it was successfully removed.

#### Overrides

[`EventDispatcher`](EventDispatcher.md).[`removeEventListener`](EventDispatcher.md#removeeventlistener)

---

### requireAudio()

> **requireAudio**(`id`): `AudioBuffer`

Defined in: [source/preload.ts:415](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L415)

Get a loaded audio file (decoded). Throws an error naming the id when there isn't one (see `requireImage()`).

#### Parameters

##### id

`string`

#### Returns

`AudioBuffer`

---

### requireImage()

> **requireImage**(`id`): `HTMLImageElement`

Defined in: [source/preload.ts:408](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L408)

Get a loaded image. Throws an error naming the id when there isn't one (for the files the game can't run
without: after `loadManifest()` resolved, that can only be a wrong id).

#### Parameters

##### id

`string`

#### Returns

`HTMLImageElement`

---

### requireJson()

> **requireJson**\<`T`\>(`id`): `T`

Defined in: [source/preload.ts:430](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L430)

Get a loaded json file (parsed). Throws an error naming the id when there isn't one (see `requireImage()`). The
data isn't checked against `T`.

#### Type Parameters

##### T

`T` = `unknown`

#### Parameters

##### id

`string`

#### Returns

`T`

---

### requireText()

> **requireText**(`id`): `string`

Defined in: [source/preload.ts:422](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L422)

Get a loaded text file. Throws an error naming the id when there isn't one (see `requireImage()`).

#### Parameters

##### id

`string`

#### Returns

`string`
