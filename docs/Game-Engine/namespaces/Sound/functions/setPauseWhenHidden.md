[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Sound](../README.md) / setPauseWhenHidden

# Function: setPauseWhenHidden()

> **setPauseWhenHidden**(`pause`): `void`

Defined in: [source/sound.ts:138](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/sound.ts#L138)

Pause all the sounds while the page is hidden (`true` by default), like the game loop. Browsers keep playing audio
in background tabs, so without it the music goes on while the game is frozen. Pass `false` for sounds that should
keep playing.

## Parameters

### pause

`boolean`

## Returns

`void`
