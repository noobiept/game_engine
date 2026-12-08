[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / \_getRenderAlpha

# Function: \_getRenderAlpha()

> **\_getRenderAlpha**(): `number`

Defined in: [source/game.ts:404](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/game.ts#L404)

Where the drawing is between the last two steps of the logic (see `setFixedTimestep()`): `0` is the state of the
previous step, `1` the last one (always `1` outside of the drawing, or without a fixed timestep).

## Returns

`number`
