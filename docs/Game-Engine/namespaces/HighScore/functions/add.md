[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [HighScore](../README.md) / add

# Function: add()

> **add**(`key`, `value`): `boolean`

Defined in: [source/highscore.ts:78](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/highscore.ts#L78)

Add a score. For example `Game.HighScore.add( 'easy', 5 );`.
Throws if `init()` wasn't called yet.

## Parameters

### key

`string`

The key of the score.

### value

`number`

The score value (a finite number).

## Returns

`boolean`

If the score is now in the list (`false` when it isn't a valid number, it was already there, or isn't one of the top scores).
