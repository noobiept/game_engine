[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / \_getCheckNumber

# Function: \_getCheckNumber()

> **\_getCheckNumber**(): `number`

Defined in: [source/game.ts:443](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/game.ts#L443)

The number of the last collision check (it goes up right before each one, and isn't reset). The elements keep the
number their vertices were calculated with, so they're calculated again (at most once) after the logic moved them.

## Returns

`number`
