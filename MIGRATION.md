# Updating from 5.4 to 5.5

Most games need no changes. If a page mounts and removes the game, you can now [tie its lifetime to an abort signal](README.md#mounting-and-removing-a-game). You can still pass `Game.Sound.init` directly to `addEventListener()`.

The engine builds with TypeScript 7. Games can keep using TypeScript 6 or move to 7. Include the DOM library with either version.

TypeScript now checks literal pointer names in `scene.listen(Game.getCanvas(), name, listener)` and infers `Game.PointerData` for the listener. Loops over a `string[]` still compile. Use `Game.PointerAction[]` to check the names in the array too. Use a `Game.EventDispatcher` for custom events.

If you subclass engine classes, check for members that share a name with `Scene.createInput()`, `Scene.elapsedMilliseconds`, `Keyboard.getReleases()`, `Tween.active`, `Rectangle.cornerRadius` or `Text.maxWidth`. Rename any that serve a different purpose.

# Updating from 5.3 to 5.4

Most games need no changes. 5.4 adds [scenes](README.md#scenes), [tilemaps](README.md#tilemaps), and a `format` option for `Html.Range` and `Html.Value`.

Check your sliders if you set one to a value outside of its range or between two steps. `getValue()` now returns the value that the slider moved to. With `max: 10`, `setValue(12)` gives 10, and it gave 12 before.

Round the positions that you pass to a `Grid` or an `ElementGrid`, for example with `Math.floor()`. `isInGrid(2.5, 1)` now returns `false`, and it returned `true` before. Methods such as `add()` and `get()` throw an error for a line like 2.5, which they accepted before.

An element is now in one cell of an `ElementGrid` at a time. When you add it to another cell, the one it was in is empty again. For something that takes up several cells, use a `Grid`.

A game that already has screens of its own can move to scenes one screen at a time. What it adds with `Game.addElement()` and `Game.addToGameLoop()` stays until the game removes it, as before.

# Updating from 5.2 to 5.3

A game that uses the engine's elements, controls and messages needs no changes.

If you subclass `Canvas` or `Movement`, rename any members that conflict with the new ones. `Canvas` now has the methods of an `EventDispatcher` (`addEventListener()`, `removeEventListener()`, `removeAllEventListeners()`, `dispatchEvent()` and `hasListeners()`), and `Movement` has `faceDirection` and `moveVelocity()`.

# Updating from 5.1 to 5.2

A game that uses the engine's elements and renderers needs no changes. Check these if you go further than that:

- **Your own `Game.Renderer`** can optionally implement `setBlend(mode)` and `drawShockwave(x, y, radius, thickness, strength)`. Without them, elements draw with normal blending and skip shockwaves. Both built-in renderers and `RecordingRenderer` support both methods.
- **Your own elements:** `blend`, `cullable`, `parallax`, `debugColor`, `logicEnabled`, `deltaX` and `deltaY` are now properties of every element, and `clock` and `timeScale` of every container. Rename fields of a subclass that have the same names.
- **`_has_logic`:** use `logicEnabled` instead. The old name still works.

# Updating from 5.0 to 5.1

Games using the built-in renderers can opt into the [new drawing options and frame statistics](README.md#drawing-a-frame-by-hand). If you implement `Game.Renderer` yourself, add `strokeCircle(x, y, radius, color, lineWidth = 1)` and a read-only `stats` property. A renderer without counters can return `null`. The engine's `RecordingRenderer` includes both.

# Migrating from v4 to v5

v5 draws through a renderer instead of the canvas' 2d context, so that the engine can draw with WebGPU as well. A game that only uses the engine's elements changes how it starts (step 1). A game with its own elements also changes how they draw (step 2). Every change is listed in the [changelog](CHANGELOG.md).

Canvas 2D remains the default. To draw with WebGPU, see [Renderers](README.md#renderers) once the game runs on v5.

TypeScript games need **TypeScript 6** and the DOM library to check v5's declarations, including the WebGPU types used by the public renderer. This applies even if the game always selects Canvas 2D. Upgrade the compiler with `pnpm add -D typescript@^6`. If you added `@webgpu/types` for an older compiler, remove it from the project's global types to avoid duplicate definitions. JavaScript games need no compiler.

Update the engine (it still uses v9 of `@drk4/utilities`):

```sh
pnpm add @drk4/game-engine@^5.0.0
```

Right after a release, pnpm's `minimumReleaseAge` can keep the new version from being installed, and npm can list it a minute before its files can be downloaded: see [Install](#2-install) in the v3 to v4 guide.

## 1. Wait for `Game.init()`

`Game.init()` returns a promise, and sets up the game once it resolves, never right away. Code that adds elements right after it without waiting throws, because there's no canvas yet:

```ts
// v4
Game.init({ container: document.body, width: 400, height: 400 });
Game.addElement(player);

// v5
await Game.init({ container: document.body, width: 400, height: 400 });
Game.addElement(player);
```

The function that calls it becomes `async`, and so do the ones that need the game to be ready after calling that one. In tests, the `beforeEach()` that calls it becomes `async` as well.

The compiler doesn't report a missing `await`. ESLint's [`no-floating-promises`](https://typescript-eslint.io/rules/no-floating-promises/) does (it needs [linting with type information](https://typescript-eslint.io/getting-started/typed-linting/)).

## 2. Custom elements draw with the renderer

`drawElement()`, `draw()` and `_applyTransform()` take a `Game.Renderer` instead of a `CanvasRenderingContext2D`, so the compiler reports each element that overrides them. The renderer works like the 2d context for the coordinate system, and draws what the engine's elements draw:

| v4 (the 2d context)                                         | v5 (the renderer)                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------- |
| `save()`, `restore()`, `translate()`, `scale()`, `rotate()` | the same                                                       |
| `ctx.globalAlpha *= opacity`                                | `renderer.multiplyOpacity(opacity)`                            |
| `ctx.fillStyle = color; ctx.fillRect(x, y, w, h)`           | `renderer.fillRect(x, y, w, h, color)`                         |
| `ctx.strokeStyle = color; ctx.strokeRect(x, y, w, h)`       | `renderer.strokeRect(x, y, w, h, color, lineWidth)`            |
| `ctx.arc(x, y, radius, 0, 2 * Math.PI); ctx.fill()`         | `renderer.fillCircle(x, y, radius, color)`                     |
| `ctx.arc(x, y, radius, 0, 2 * Math.PI); ctx.stroke()`       | `renderer.strokeCircle(x, y, radius, color, lineWidth)` (5.1+) |
| `ctx.drawImage(image, sx, sy, sw, sh, x, y, w, h)`          | `renderer.drawImage(image, sx, sy, sw, sh, x, y, w, h)`        |
| `ctx.fillText(text, x, y)`, `ctx.strokeText()`              | `renderer.drawText(x, y, lines, style)`                        |

The canvas manages the frame and reads `canvas.ambientLight` once at its start. Custom elements contribute lights through `renderer.drawLight()`. The current opacity applies to each paint inside `draw2D()`.

Draw the rest (paths, gradients, shadows) in `draw2D()`, which gives the 2d context to draw in a box around the element, from its top-left corner. What's outside the box is cut off, with every renderer, so make it big enough: a line's width, and its sharp corners (`lineJoin`), go past the shape it outlines. To draw with WebGPU later, a drawing that doesn't change in each frame is better as a `Game.Drawing2D` (see [Custom elements](README.md#custom-elements)).

```ts
// v4
override drawElement(ctx: CanvasRenderingContext2D) {
    ctx.save();
    this._applyTransform(ctx);
    drawStar(ctx, this.radius);
    ctx.restore();
}

// v5
override drawElement(renderer: Game.Renderer) {
    renderer.save();
    this._applyTransform(renderer);

    const size = this.radius + 2; // the outline is 2 pixels wide
    renderer.draw2D(-size, -size, size * 2, size * 2, (ctx) => {
        drawStar(ctx, this.radius);
    });

    renderer.restore();
}
```

An element that has its own shape for the collisions and the mouse events (it overrides `updateVertices()`) gets the transform of its container, a matrix like the 2d context's, instead of the position, scale and rotation of its containers. Put its points through its transform in it:

```ts
// v4
override updateVertices(x: number, y: number, scaleX: number, scaleY: number, rotation: number) {
    // ...the points, scaled, turned and moved by hand
}

// v5
override updateVertices(parent = Game.Transform.IDENTITY) {
    const transform = Game.Transform.compose(parent, this.x, this.y, this.rotation, this.scaleX, this.scaleY);

    this.vertices = this.points.map((point) => Game.Transform.apply(transform, point.x, point.y));
}
```

If a custom property changes the points, call `this._shapeChanged()` from its setter so hit tests and `SpatialPartition` pick up the change. The grid uses the center of the transformed polygon's bounds. Keep each cell large enough for the whole transformed shape.

### Move field initializers into the constructor

`Element.category`, `collidesWith`, `scaleX`, `scaleY`, `vertices`, `Text.textAlign` and `Text.textBaseline` are now accessors. Class fields with those names cause TypeScript error TS2610. In JavaScript they can silently shadow the setters, leaving collision groups, hit areas or text measurements out of date.

```ts
// v4
class Player extends Game.Rectangle {
    override collidesWith = 2;
    override scaleX = -1;
}

// v5
class Player extends Game.Rectangle {
    constructor(args: Game.RectangleArgs) {
        super({ ...args, collidesWith: 2 });
        this.scaleX = -1;
    }
}
```

Later assignments such as `player.collidesWith = 4` work normally. For a custom polygon, assign `this.vertices` in `updateVertices()`.

## 3. Replace `getCanvasContext()` calls

For manual drawing, use `canvas.draw(callback)`. It clears the frame, draws the canvas' children and then runs the callback before applying lights. Draw synchronously. For drawing on every frame, use `drawElement()` as in step 2.

```ts
// v4
const ctx = canvas.getCanvasContext();
ctx.fillStyle = "red";
ctx.fillRect(10, 10, 20, 20);

// v5
canvas.draw((renderer) => renderer.fillRect(10, 10, 20, 20, "red"));
```

For a manually updated layer, set `canvas.updateOnLoop = false` so the game loop leaves its frame in place. `canvas.getRenderer()` now reports only `type` and `lightCount`. To measure text, use the `width` of a `Game.Text` or a separate 2D context.

For tests, use `resetGame()` from `@drk4/game-engine/testing`. The engine's internal loop and reset helpers are no longer part of the package API.

## 4. Check the size of the texts

A `Text` is now measured with its own font. In v4, it was measured with the canvas' default font (`10px sans-serif`), so its `width` was smaller than the text that's drawn: less than half, with the default `20px monospace`. The area of its mouse events and collisions grows with it. Check the code that places things after a text's `width`, and the texts that are clicked.

Its box is where it's drawn as well. In v4, it was centered on the text's position, but the text is drawn from its position after its `textAlign` and `textBaseline`: with the defaults (`"start"` and `"top"`), to the right of it and below it, so the box covered the text's top-left quarter, and an empty area above it and to its left. Now the box covers the text, and is as tall as its font for each line (instead of its `fontSize`). The texts with `textAlign: "center"` and `textBaseline: "middle"` (like a button's label) are where they were, and the others move:

- Its `left`, `top`, `right`, `bottom` and `getBoundingBox()` are its box's. Code that placed a text with them (`text.left = 10`) placed its position as if the text were around it. Check where those texts are now.
- The texts clicked, or that collide, are where they're drawn. A game that made up for the old box (by clicking a larger area, or offsetting the text) can drop that.

## 5. The collisions happen where the elements are drawn

The collision detection compares the elements where the logic moved them, instead of where they were at the start of the update. So a collision comes one update sooner than in v4: an element that moves into another one collides in the update it moved, and so does an element added on top of another one. A game whose timing counted on that update (a bullet fired from inside its target, an element placed and then moved away in the same update) may see collisions it didn't before.

The vertices of an element are calculated when they're needed, so `element.vertices` can be out of date, or `null`. Read them with `getVertices()` instead, which calculates them first.

## 6. Scaled and turned elements

An element is scaled before it's turned, as its shape always was: one scaled differently in x and y, and turned, is stretched along its own sides. In v4, it was drawn turned first and then scaled, stretched along the canvas' sides and slanted, while its collisions were with the unslanted shape. A flipped element (`scaleX = -1`) turns clockwise like the others when its rotation goes up: in v4, it turned the other way. Check the elements that are both flipped and turned (a ship that faces left and aims), and those scaled differently in x and y and turned.

---

# Migrating from v3 to v4

v4 renames `remove()` to `destroy()`, changes what removing an element means, runs the game loop at the display's refresh rate, and fixes many bugs in ways that change how existing games behave. This guide goes through what to check, in order. Every change is listed in the [changelog](CHANGELOG.md).

Games use the engine in two ways, and some steps only apply to one of them: classes that **extend** the engine's elements (`class Tower extends Game.Rectangle`), or classes that **wrap** them (a `Ship` class that holds a `Game.Bitmap` in a `shape` property, and adds it to a container). Most games do some of both.

A game that only wraps the engine's elements may compile against v4 without a single error. Steps 1 and 3 then find nothing, and the whole update is in sections 4, 6, 7 and 8, which the compiler can't check.

**From v2**: first go through the **Breaking** entries of 3.0.0 in the [changelog](CHANGELOG.md). They change signatures and names (`Game.init()` takes an options object, for example), so the compiler reports most of them. A game on v2 also comes with `@drk4/utilities` v6 (through `Game.Utilities`), so section 8 applies to it as well.

Once the game runs on v4, see [Updating from an earlier v4](#updating-from-an-earlier-v4) at the end for what it can use instead of its own code (keyboard controls, game time, tests).

## 1. Before updating: enable `noImplicitOverride`

For classes that extend the engine's elements, most of the renamed methods are ones that games override (`remove()` on their own elements), and the compiler doesn't report those: after the update, a game's `remove()` is a new method that happens to have the old name. The engine never calls it, so when the engine destroys the element itself (destroying a container destroys its children, for example) the game's cleanup is skipped.

TypeScript's [`noImplicitOverride`](https://www.typescriptlang.org/tsconfig/#noImplicitOverride) catches these. Enable it **while still on v3**:

```json
{
    "compilerOptions": {
        "noImplicitOverride": true
    }
}
```

1. On v3, it requires the `override` keyword on every method that overrides one of the engine's (error TS4114). Add them.
2. After updating to v4, each `override remove()` fails (error TS4113, the method isn't in the base class anymore), so the compiler points at every override of a renamed method.

## 2. Install

`Game.Utilities` is gone, so `@drk4/utilities` becomes a direct dependency, and the engine requires v9 of it. Update both together, to the latest 4.x (this guide uses what was added up to v4.5, like `Cooldown`, the game loop events, `Game.Timeout`, `Game.Stopwatch` and `override: "properties"`):

```sh
pnpm add @drk4/game-engine@^4.5.0 @drk4/utilities@^9.1.0
```

Then check the version that was installed (`pnpm list @drk4/game-engine`). With pnpm's `minimumReleaseAge` setting, releases newer than that age aren't installed right away:

- pnpm 12 adds the packages to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` by itself, and installs them (with `minimumReleaseAgeStrict`, it asks first).
- Older versions of pnpm can install an older 4.x instead of failing. Add both packages to `minimumReleaseAgeExclude` by hand to update within that time.

Either way, run your formatter on `pnpm-workspace.yaml` afterwards (pnpm writes it in its own style), and remove the entries left over from earlier updates (releases older than that age don't need one).

Right after a release, npm can list the new version a minute before its files can be downloaded, and the install then fails (with pnpm, `ERR_PNPM_TARBALL_SIBLING_FETCH_FAILED`). Try again a minute later.

Then replace `Game.Utilities` with a direct import:

```ts
import * as Utilities from "@drk4/utilities";
```

## 3. `remove()` is now `destroy()`

| v3                        | v4                         |
| ------------------------- | -------------------------- |
| `element.remove()`        | `element.destroy()`        |
| `element.isRemoved()`     | `element.isDestroyed()`    |
| `weapon.remove()`         | `weapon.destroy()`         |
| `movement.remove()`       | `movement.destroy()`       |
| `Bullet` event `"remove"` | `Bullet` event `"destroy"` |

Besides the compiler errors, search for what the compiler can't find (event names in strings, and hand-written "removed" flags), in your source folder:

```sh
grep -rnE "\.remove\(\)|_removed|isRemoved|['\"]remove['\"]" src/
```

In classes that wrap the engine's elements, this also finds their own `remove()` methods. Those aren't overrides, so there's nothing to rename: what matters is what they call on the element they hold (see the next step).

`isDestroyed()` is `true` right after `destroy()` (only taking the element out waits for the end of the frame), so it replaces a hand-written flag as a guard:

```ts
// v3
remove() {
    if (this.removed) {
        return;
    }
    this.removed = true;
    super.remove();
    // ...cleanup
}

// v4
override destroy() {
    if (this.isDestroyed()) {
        return;
    }
    super.destroy();
    // ...cleanup
}
```

## 4. Detaching versus destroying

`removeChild()`, `removeAllChildren()` and `Game.removeElement()` only **detach** elements now: they're taken out right away, but they can be added again. `removeAllChildren()` used to destroy the children. Find the calls:

```sh
grep -rnE "\.(removeChild|removeAllChildren|removeElement)\(" src/
```

For each call, decide which one is meant:

- The element is added again later (a menu, a pooled object): keep the call.
- The element is gone for good (a bullet that hit something, clearing a level): destroy it with `destroy()`. When an element is always taken out through one method of your own (a `remove()` that also takes it out of your lists), destroy it there, which covers both the one-off removals and clearing a level. To destroy all of a container's children but keep the container (when its position in the canvas sets the drawing order, for example), use `destroyAllChildren()` (added in v4.1.0).

Destroying an element also stops its tweens right away, which detaching doesn't. (In v4.0 to v4.2 the tweens were only stopped at the end of the frame, so a tween's `.call()` could still run for an element destroyed in that frame. A game that calls `Tween.removeTweens()` next to `destroy()` for that reason can drop it with v4.3.)

## 5. Container sizes

A container's `width`/`height` now covers its children correctly. v3 treated each child's `x`/`y` as its top-left corner (it's the center), so the size was off whenever the children weren't all at the same position. For example, a container with a 10×10 sprite and a health bar above it measured 15×17 in v3, and measures 10×13 in v4.

Check the game logic that uses a container's size: collision or hit radiuses, range checks, health bars, text positioned above an element.

## 6. The game loop runs at the display's refresh rate

v3 aimed for 35 updates per second, which ran at 30 on a 60Hz display. v4 updates on every animation frame by default: 60 times per second on most displays, and more on high refresh rate ones.

If the game called `setFps(n)` in v3, it ran **below** `n`: v3 skipped every animation frame that came less than `1000 / n` milliseconds (in whole milliseconds) after the last update. On a 60Hz display, `setFps(60)` ran at about 40 updates per second, and `setFps(30)` at 20. v4 keeps to the set rate, so check the game's balance against the rate it really ran at, not against `n`.

- Continuous movement should be scaled by `deltaTime` (it probably already is). But a step that happens once per timer (a beat, a turn, a move to the next tile) should be a fixed distance, not scaled by the `deltaTime` of the frame the timer happens to fire on. Otherwise the step's size depends on the frame rate (and in v3 it also varied from one step to the next).
- A tween started on each input (a move per key press), while the previous one may still be running: since v4.4.0, the newest tween's value is the one drawn, and `new Tween(element, { override: "properties" })` stops the previous move without stopping the element's other tweens (a fade-in). Before v4.4.0, the older tween's value was drawn until it ended, then the element jumped. `override: true` stops all the element's tweens.
- A tween started again on every update (to move an element while a key is held, for example) also depends on the frame rate: what's left of the tween when it stops being restarted (when the key is released) is a different distance at each rate. Tween to a target based on the time instead (`speed * deltaTime` ahead, plus a fixed glide, at the same speed), or move the element by `speed * deltaTime` in its logic.
- Repeating timers that reset their counter lose part of a frame every time, so their rate depends on the display. For a tower that attacks 5 times per second:

    | Refresh rate     | Attacks per second |
    | ---------------- | ------------------ |
    | 30Hz (v3's loop) | 4.62               |
    | 60Hz             | 4.80               |
    | 144Hz            | 4.96               |

    Use `Game.Cooldown` (added in v4.1.0) for these timers. It keeps the time past the interval, and doesn't build up time while it waits to be used (a tower without a target in range):

    ```ts
    // v3
    this.attackCount -= deltaTime;

    if (this.attackCount <= 0 && target) {
        this.attackCount = this.attackInterval; // loses up to a frame per attack
        this.attack(target);
    }

    // v4
    this.attackCooldown.update(deltaTime);

    if (this.attackCooldown.isReady() && target) {
        this.attackCooldown.restart(); // keeps the time past the interval
        this.attack(target);
    }
    ```

    When translating a counter to a `Cooldown`:
    - **The start**: a counter set to the interval at the start (`count = interval`) waits a whole interval first, which is `new Game.Cooldown(interval, { ready: false })`. `new Game.Cooldown(interval)` is ready right away, so the first use happens on the first update. A timer that first waits a different time (a spawner that starts after 3 seconds, then spawns every second) is `new Game.Cooldown(firstDelay, { ready: false })`, then `restart(interval)` on each use (see below).
    - **Units**: a `Cooldown` is in seconds, like `deltaTime`. Convert counters in milliseconds.
    - **An interval that changes** (it gets faster as the game goes on): set `interval` at any time. It applies to the current interval, using the time that already passed.
    - **An interval that is different each time** (a random spawn time, or a first delay followed by a regular interval): pass the next one to `restart(nextInterval)` (added in v4.2.0). Setting `interval` before `restart()` would compare the time to the new interval, and lose the time past the one that ended.

    `Game.addToGameLoop(callback, { delay })` already keeps to the interval, for timers that don't belong to an element.

- Logic that changes the page (updating the text of a score, for example) runs 2 to 5 times as often. Only change the page when the value changes.
- `deltaTime` is limited to `0.25` seconds, so a long pause doesn't move the elements a big distance at once (see `Game.setMaxDeltaTime()`).
- To make the game behave the same on every display, run its logic at a fixed rate with `Game.setFixedTimestep()` (added in v4.3.0): the logic always gets the same `deltaTime`, and the drawing is still smooth at any refresh rate. With the rate the game really ran at in v3, it also gets close to v3's timing: `Game.setFixedTimestep(1 / 30)` for a game that didn't call `setFps()`. That's better than `Game.setFps(30)`, which also draws only 30 times per second. Elements moved to a new place at once (a respawn) should call `resetInterpolation()`, or they glide there during a step.
- Setting the rate the game really ran at in v3 with `setFps()` gets close to its old timing too: `Game.setFps(30)` for a game that didn't call `setFps()`, or `Game.setFps(40)` for one that called `setFps(60)`. It's a stopgap while updating a game whose balance depends on it.
- What runs outside of the loop doesn't pause with it. The loop pauses while the page is hidden and for `stopGameLoop()`, so the game freezes, but:
    - **Timeouts** (`setTimeout()`, or the utilities' `Timeout`) keep counting, and what they call runs while the game is frozen (the next level starts on a hidden page). Use `Game.Timeout` (added in v4.3.0), which has the same methods as the utilities' one but counts game time.
    - **A measured time** (a time shown in the page, or a score that is a time) keeps counting. When the time should stop with the game (a game played in real time, which freezes while the page is hidden), use `Game.Stopwatch` (added in v4.3.0), which adds up the game time. Stopping a utilities `Timer` on `pause` loses up to an interval (a second) every time (see section 8). When the score is the time the player took (a turn-based puzzle, where nothing happens while they think), keep a utilities `Timer`, which counts real time: a clock that stops on a hidden page lets the player think with it stopped.
    - **The engine's sounds** (`Game.Sound`) pause while the page is hidden since v4.3.0. They kept playing in v4.0 to v4.2. They don't pause for `stopGameLoop()`.
    - For anything else (music played through your own `AudioContext`, or sounds that should pause for `stopGameLoop()` too), use the `pause` and `resume` events (`Game.addEventListener("pause", ...)`, added in v4.2.0).

## 7. Other changes in behavior

Most games don't need to do anything for these, but check the ones a game uses:

- Elements only collide while they're in a canvas (directly or through containers), instead of from the moment they're created.
- `Circle` collides (and gets the mouse events) as a circle instead of as its bounding square.
- `EventDispatcher` calls the listeners in the order they were added (it used to be the reverse order). This only matters when an event has several listeners.
- Adding an element that is already in a container/canvas moves it (it used to end up in both).
- Repeating timers keep the time past their interval: game loop callbacks with a `delay`, sprite animations, weapon fire intervals and scrolling bitmaps run at the set rate. v3 dropped the time past the interval, which rounded every interval up to a whole number of updates. At v3's 30 updates per second, a sprite frame of 0.08 seconds took 0.1 (the animation is now 20% shorter), and an interval just above a multiple of 1/30 of a second (0.034) ran at nearly half its rate.
- The `container` of the `Html` elements is never `null`. `clear()` takes it out of the page, and `isCleared()` tells if it was called.
- `Game.Preload` dispatches `error` for every file that fails (error statuses, invalid json, files that can't be decoded). The `complete` event still comes once every file was dealt with, so check its `failedIds` before starting the game (a missing image otherwise only shows up later, as a broken element). Since v4.2.0 the listeners are typed. Since v4.3.0, `await preload.loadManifest(...)` rejects when a file that isn't `optional` fails, and `getImage()`, `getAudio()`, `getJson()` and `getText()` return `undefined` for a file that wasn't loaded (`get()` returns `any`, so using a missing file compiles).
- `HighScore.add()` throws before `init()` is called, and ignores values that aren't finite numbers.
- `Grid`, `SpatialPartition` and `PathFinding.breadthFirstSearch()` throw a `RangeError` for invalid arguments (a destination outside the map, for example). `breadthFirstSearch()` returns all `null` for a blocked destination.

## 8. `@drk4/utilities` v9

The utilities have breaking changes of their own (see [its changelog](https://github.com/noobiept/utilities/blob/master/CHANGELOG.md)). The ones games are most likely to notice, from v8:

- The utilities' own `Preload` (not `Game.Preload`) dispatches `error` for HTTP error statuses and for files that can't be parsed or decoded. A game that uses it and only listens to `complete` should check its `failedIds` (`failed_ids` before v9.1) before starting, or a missing file only shows up later as a crash when it's used.
- `Timer` counts real elapsed time. Its `onTick` is still called once per interval callback, but the browser slows those down in a background tab, and then the time jumps several seconds at once. Read `getTimeMilliseconds()` instead of counting `onTick` calls. A `Timer` also keeps running while the game loop is paused (a hidden page). Stopping it on the loop's `pause` event loses up to an interval each time, and a timer started while the loop is paused gets no `pause` event. Before v8, a `Timer` added its interval on each callback, which browsers run about once a second in a background tab, so a timer with an interval under a second nearly stopped while the page was hidden. Either way, what a hidden page does to a time is a decision to make (see "A measured time" in section 6).
- `Dialog` titles and bodies given as strings are set as plain text. Pass an `HTMLElement` for markup.
- A modal `Dialog` takes the focus when it opens, and makes the page behind it inert. A game that styles the dialog itself (instead of importing the utilities' `dialog.css`) should add `.dialog:focus { outline: none; }`, or the browser draws its focus ring around the whole dialog when it's opened from a key press.
- `getObject()` returns `null` for invalid JSON instead of throwing (with v7, corrupted saved data could stop a game from starting).
- `EventDispatcher` calls the listeners in the order they were added.

And from v9:

- `Dialog` is a `<dialog>` element, whose `::backdrop` covers the page behind a modal one: the `.dialogOverlay` element is gone, so a game's own style for it goes on `.dialog::backdrop`. The focus goes to its first button (to the 'cancel' one in `Dialog.confirm()`), so the 'enter' key presses it (it no longer closes a dialog by itself), and only a dialog without buttons takes the focus itself (the `.dialog:focus` above). The title is an `h2` (the utilities' `dialog.css` keeps its size). `Dialog.alert()` and `Dialog.confirm()` replace a dialog built to tell or ask one thing, and resolve once it's closed.
- `saveObject()` returns `false` when it can't save (the storage is full, or the browser blocks it) instead of throwing, so a `try`/`catch` around it no longer sees the failure: check what it returns. `getObject()` takes a fallback, for when nothing is saved (`getObject("options", { sound: true })`).
- `deepClone()` uses `structuredClone()`: a `Date`, `Map` or `Set` is copied as it is (json turned them into a string or an empty object), and it throws for a function or a DOM element (json left them out).
- `createEnum()` was removed. Use an `as const` object, or a TypeScript `enum` where the name is looked up from the value (`Value[value]`, like the `minesweeper` example does).
- The utilities' own `EventDispatcher` (not the engine's) returns a function that removes the listener from `addEventListener()`, and a listener that throws no longer stops the others (its error is reported instead).
- `round()` rounds a negative half away from zero, like a positive one (`round(-2.5, 0)` is `-3`).

And from v9.1, a few names are deprecated (they still work, and are removed in v10): the `failed_ids` and `loaded_ids` of `Preload`'s results (use `failedIds` and `loadedIds`), the `partial_daytime` and `short_string` formats of `timeToString()` and `Timer` (use `partialDaytime` and `shortString`), and a string as the third argument of `withTimeout()` (use `{ message }`).

## 9. Testing the update

- Play the game at the refresh rates players have (60 and 120 or 144Hz), since the timing is what changed the most.
- Browsers driven by automation tools (like Playwright) run the animation frames at a rate that depends on the setup: 30Hz on some, the display's rate on others. Measure it (from a few `requestAnimationFrame` timestamps) before drawing conclusions about timing.
- Automation tools can keep every page visible, so switching tabs doesn't hide the page. To test what happens while the page is hidden, override `document.hidden` and dispatch a `visibilitychange` event, which is what the engine listens to.
- To check the timing in unit tests, stop the loop (`Game.stopGameLoop()`) and update the game by hand with `Game.step(deltaTime)` (added in v4.3.0), at the rates players have. `@drk4/game-engine/testing` (added in v4.4.0) has the setup for that: `stubCanvasContext()` and `stubAnimationFrames()` for jsdom, and `resetGame()` between the tests (see the README).

## Updating from an earlier v4

The steps above are for a game on v3 (or v2). A game already on v4 can skip them, and check what the later versions make unnecessary in it (every change is in the [changelog](CHANGELOG.md)):

- **v4.1**: `Game.Cooldown` replaces hand-written timers (section 6), and `destroyAllChildren()` a loop that destroys a container's children.
- **v4.2**: the game loop's `pause`/`resume` events, `Cooldown.restart(nextInterval)` for intervals that change each time, and typed `Preload` listeners.
- **v4.3**:
    - The engine's sounds pause while the page is hidden. Remove the game's own pausing of them on a hidden page (doing both pauses them twice).
    - `destroy()` stops the element's tweens right away, so a `Tween.removeTweens()` next to it isn't needed.
    - `Sound.play()` returns `null` for a file that failed to load, so the checks before it aren't needed.
    - `Game.Timeout` and `Game.Stopwatch` replace the utilities' `Timeout` and `Timer` for what should pause with the game.
    - `Game.Keyboard` replaces the game's own keyboard handling, `overlaps()` its own collision checks, `left`/`top`/`right`/`bottom` the conversions from the center, and `destroyOnEnd` the `animationend` listeners that destroy a one-shot sprite. `setFixedTimestep()` makes the game behave the same on every display, and `Game.step()` makes it testable.
- **v4.4**:
    - The sounds played before the player interacted with the page start on the first key press, click or touch. Remove the game's own listener that starts the music on the first key press.
    - `requireImage()` and the other `require*()` getters replace a game's own helper that checks what `getImage()` returns (or the `!` after it).
    - `@drk4/game-engine/testing` replaces a copy of the canvas stub, and resetting the engine by hand between tests.
    - With a fixed timestep, the timers of a whole number of steps fire on that step. Tests that allowed for an extra step can be exact.
    - When two tweens set the same property, the newest one's value is drawn, and `override: "properties"` stops the previous move only. Keeping each tween to `remove()` it before the next one isn't needed anymore (and `Tween.start()` returns the tween, for when it's kept).
    - `Keyboard.getPresses()` gives the presses in order, for a game where every press is an action.
- **v4.5**:
    - `Game.Tween.Ease` has the usual ease functions (`quadOut`, `cubicInOut`, `backOut`, `elasticOut`, `bounceOut`, and so on), which replace a game's own. `quadraticIn` is `quadIn` now (the old name is deprecated).
    - `CollisionDetection.circleBox()` replaces a game's own check between a circle and a box.
    - `getRandomPosition()` and `getRandomEmptyPosition()` take a generator from the utilities' `seededRandom()`, which replaces a game's own seeded picking of positions.
    - The engine is on `@drk4/utilities` v9. A game that imports the utilities as well can update them with section 8.
    - `Game.Keyboard` leaves the keys that go to a dialog to it, and all of them while a modal one is open. A game that stops reading its controls while it shows a modal dialog doesn't need to anymore. Enter and Space click a button that the player went to with Tab (but not one that was clicked), so take the focus away from a button that starts the game (hide the menu, or call its `blur()`).
    - `Game.Html`'s buttons, and the options of `MultipleOptions`, are `<button>` elements. A game's CSS that styles their `span` (`.Game-MultipleOptions span`, `.Game-Button > span`) styles the `button` instead. Give a `preText` to a `Boolean`, `MultipleOptions`, `Range` or `Text` that has none, since screen readers name them after it. A clicked button keeps the focus, so a game that reads the keys with its own listeners gets Enter and Space there, and they click the button as well: read them with `Game.Keyboard`, which leaves them to a button only when the player went to it with Tab.
    - `Html.Boolean.texts` (or a button's `onText` and `offText`) translates 'On' and 'Off'. `Html.Text` calls its callback when Enter is pressed (it was when released).
    - Give `Game.init()` a `label` (what the game is), which screen readers tell for the canvas.
    - `Game.Preload` loads more formats (webp and svg images, wav and m4a sounds, and others), so they no longer need their type given (`Preload.TYPES`). It's built on the utilities' `Preload` now: give it the `timeout` when creating it (it's read-only), and await each `loadManifest()` whose files the game needs: it resolves once its own files are done (with several loading at the same time, awaiting the last one waited for all of them).
