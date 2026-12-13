[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Preload](../README.md) / getJson

# Function: getJson()

> **getJson**\<`T`\>(`id`): `T` \| `undefined`

Defined in: [source/preload.ts:530](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/preload.ts#L530)

Get a loaded json file (parsed, saved in the global `DATA` object), or `undefined` when there isn't a file with
that id. It doesn't check that the file is json (`DATA` doesn't keep the types, the object's `getJson()` does),
nor the data against `T`.

## Type Parameters

### T

`T` = `unknown`

## Parameters

### id

`string`

## Returns

`T` \| `undefined`
