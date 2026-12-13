[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / init

# Function: init()

> **init**(`args`): `Promise`\<`void`\>

Defined in: [source/game.ts:113](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/game.ts#L113)

Initialize the canvas/game loop/etc. Wait for it (`await Game.init(...)`) before adding elements: the canvas is
created once the renderer is ready, which is never right away (WebGPU asks the browser for the GPU).

Calling it again replaces the previous game: its canvas are taken out of the page (and their elements are detached),
and a new canvas/collision detection is set up. The game loop callbacks and the tweens are kept.

## Parameters

### args

[`InitArgs`](../interfaces/InitArgs.md)

Initialization options.

## Returns

`Promise`\<`void`\>

Resolves once the game is ready. Rejects (keeping the previous game, if any) with an unknown `renderer`,
with `"webgpu"` when the browser doesn't have it, or when `init()` is called again before this one is ready
(the last one sets up the game).
