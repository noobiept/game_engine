[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Preload](../README.md) / requireJson

# Function: requireJson()

> **requireJson**\<`T`\>(`id`): `T`

Defined in: [source/preload.ts:561](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/preload.ts#L561)

Get a loaded json file (parsed, saved in the global `DATA` object). Throws an error naming the id when there
isn't a file with that id. Like `getJson()`, it doesn't check that the file is json, nor the data against `T`.

## Type Parameters

### T

`T` = `unknown`

## Parameters

### id

`string`

## Returns

`T`
