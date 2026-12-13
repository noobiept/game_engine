[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Transform](../README.md) / compose

# Function: compose()

> **compose**(`parent`, `x`, `y`, `rotation`, `scaleX`, `scaleY`): [`Matrix`](../interfaces/Matrix.md)

Defined in: [source/transform.ts:34](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/transform.ts#L34)

The transform of an element in its parent (a container, or the canvas), as it's drawn: moved to its position, turned,
and scaled along its own sides.

## Parameters

### parent

`Readonly`\<[`Matrix`](../interfaces/Matrix.md)\>

The parent's transform (from the canvas).

### x

`number`

### y

`number`

### rotation

`number`

### scaleX

`number`

### scaleY

`number`

## Returns

[`Matrix`](../interfaces/Matrix.md)
