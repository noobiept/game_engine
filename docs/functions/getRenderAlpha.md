[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / \_getRenderAlpha

# Function: \_getRenderAlpha()

> **\_getRenderAlpha**(): `number`

Defined in: [source/game.ts:435](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/game.ts#L435)

Where the drawing is between the last two steps of the logic (see `setFixedTimestep()`): `0` is the state of the
previous step, `1` the last one (always `1` outside of the drawing, or without a fixed timestep).

## Returns

`number`
