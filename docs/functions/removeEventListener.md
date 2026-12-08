[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / removeEventListener

# Function: removeEventListener()

> **removeEventListener**\<`K`\>(`type`, `listener?`): `boolean`

Defined in: [source/game.ts:247](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/game.ts#L247)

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
