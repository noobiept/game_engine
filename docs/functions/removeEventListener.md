[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / removeEventListener

# Function: removeEventListener()

> **removeEventListener**\<`K`\>(`type`, `listener?`): `boolean`

Defined in: [source/game.ts:278](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/game.ts#L278)

Remove a listener of a game loop event (see `addEventListener()`), or all its listeners (when `listener` isn't given).

## Type Parameters

### K

`K` _extends_ keyof [`GameEvents`](../interfaces/GameEvents.md)

## Parameters

### type

`K`

### listener?

() => `any`

## Returns

`boolean`

If it was successfully removed.
