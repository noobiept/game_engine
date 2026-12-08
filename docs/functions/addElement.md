[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / addElement

# Function: addElement()

> **addElement**(`element`, `id?`): `void`

Defined in: [source/game.ts:482](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/game.ts#L482)

Adds an element to a canvas. If 'id' is not given, then its added to the first canvas (the one most to the back).
An element that is already in a container/canvas is taken out of it first.

## Parameters

### element

[`Element`](../classes/Element.md) \| readonly [`Element`](../classes/Element.md)[]

Element or Element[] to be added.

### id?

`number`

The canvas id.

## Returns

`void`
