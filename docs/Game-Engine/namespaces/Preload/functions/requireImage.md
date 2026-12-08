[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Preload](../README.md) / requireImage

# Function: requireImage()

> **requireImage**(`id`): `HTMLImageElement`

Defined in: [source/preload.ts:538](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/preload.ts#L538)

Get a loaded image (saved in the global `DATA` object). Throws an error naming the id when there isn't one (for
the files the game can't run without: after `loadManifest()` resolved, that can only be a wrong id).

## Parameters

### id

`string`

## Returns

`HTMLImageElement`
