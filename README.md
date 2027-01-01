# @drk4/game-engine

[![npm version](https://img.shields.io/npm/v/@drk4/game-engine.svg)](https://www.npmjs.com/package/@drk4/game-engine)
[![license](https://img.shields.io/npm/l/@drk4/game-engine.svg)](https://github.com/noobiept/game_engine/blob/master/license.txt)

A small TypeScript-first 2D game engine for browser games rendered with the HTML canvas, with its 2d context or with WebGPU. It provides the pieces most simple games need:

- **Canvas & game loop** — automatic canvas setup and a frame loop you can hook into.
- **Drawable elements** — rectangles, circles, text, bitmaps, and sprites, and your own elements drawn through a renderer.
- **Input & events** — keyboard, gamepad and touch actions, buffered presses, mouse events and multi-pointer drags.
- **Tweens** — animate element properties over time.
- **Assets & sound** — preload images, audio, JSON and text, and mix sounds in groups.
- **Sprite animation** — frame-based animation from sprite sheets.
- **Collision detection** — category-based collisions, spatial partitioning, raycasts, sweeps and area queries.
- **HTML helpers** — lightweight, styled UI helpers like buttons, menus, and messages, which work from the keyboard and with screen readers.

Browse the [API reference](https://noobiept.github.io/game_engine/modules.html) or [run the examples](https://noobiept.github.io/game_engine/playground/) with Canvas 2D or WebGPU.

Try [Orbit Guard](examples/orbit_guard/orbit_guard.ts) in **Games & Showcases**. Drag to aim and fire, steer with WASD or a second finger, or hold Space to auto-aim. Switch weapons with 1, 2 and 3. On a gamepad, steer with the left stick, aim and fire with the right stick, and switch weapons with the right bumper.

## Contents

- [Install](#install)
- [Upgrading](#upgrading)
- [Getting started](#getting-started)
- [Loading assets](#loading-assets)
- [Sprites and animation](#sprites-and-animation)
- [Input and events](#input-and-events)
- [Removing elements](#removing-elements)
- [Tweens](#tweens)
- [Game loop](#game-loop)
- [Scenes](#scenes)
- [Collision detection](#collision-detection)
- [Tilemaps](#tilemaps)
- [Camera](#camera)
- [Renderers](#renderers)
- [Lights](#lights)
- [Particle emitters](#particle-emitters)
- [Custom elements](#custom-elements)
- [Accessibility and translation](#accessibility-and-translation)
- [Testing](#testing)
- [Documentation](#documentation)
- [Release](#release)
- [License](#license)

## Install

```sh
# with pnpm
pnpm add @drk4/game-engine

# with npm
npm install @drk4/game-engine
```

For TypeScript projects, use **TypeScript 6 or 7** with the DOM library. The engine's declarations use its WebGPU types even when you choose Canvas 2D. The compiler is only needed during development and builds. JavaScript games can use the package directly.

Import the engine from your app code:

```ts
import * as Game from "@drk4/game-engine";
```

You can also import the optional stylesheet:

```ts
import "@drk4/game-engine/style.css";
```

The stylesheet is exported by the package and maps to the bundled `dist/game_engine.css` file. It provides basic styling for the engine's HTML helpers. Every class and id defined by the engine starts with `Game-`, for example `.Game-Container`, so custom game styles can avoid conflicts easily.

The engine is built on [`@drk4/utilities`](https://www.npmjs.com/package/@drk4/utilities) (dialogs, timers, random numbers, local storage, and more). To use those in your game, install it and import it directly:

```sh
pnpm add @drk4/utilities
```

```ts
import * as Utilities from "@drk4/utilities";
```

When your game extends the engine's classes, enable [`noImplicitOverride`](https://www.typescriptlang.org/tsconfig/#noImplicitOverride) in your `tsconfig.json`. Overriding a method then requires the `override` keyword, so when a new version of the engine renames a method, the compiler reports your overrides of it (instead of keeping them as new methods that the engine never calls).

```json
{
    "compilerOptions": {
        "noImplicitOverride": true
    }
}
```

## Upgrading

The changes in each version are in the [changelog](https://github.com/noobiept/game_engine/blob/master/CHANGELOG.md). To update a game from v4 to v5, or from v3 to v4, follow the [migration guide](https://github.com/noobiept/game_engine/blob/master/MIGRATION.md).

## Getting started

`Game.init()` creates the canvas, attaches it to the page, and starts the game loop unless you pass `startPaused: true`. Wait for the promise to resolve (`await Game.init(...)`), then create elements and add them to the canvas with `Game.addElement()`.

This example creates a movable player, keeps it inside the canvas, updates text each frame, and uses a tween when the player is clicked.

```ts
import * as Game from "@drk4/game-engine";
import "@drk4/game-engine/style.css";

const WIDTH = 480;
const HEIGHT = 320;
const SPEED = 180; // Player movement, in pixels per second.

await Game.init({ container: document.body, width: WIDTH, height: HEIGHT });

// Name the actions, and bind keys to them (the arrows or WASD).
const controls = new Game.Keyboard({
    left: ["ArrowLeft", "KeyA"],
    right: ["ArrowRight", "KeyD"],
    up: ["ArrowUp", "KeyW"],
    down: ["ArrowDown", "KeyS"],
});

const player = new Game.Rectangle({
    x: WIDTH / 2, // x/y is the center of the element.
    y: HEIGHT / 2,
    width: 32,
    height: 32,
    color: "seagreen",
});

const label = new Game.Text({
    x: 16, // A text goes right and down from x/y (see its textAlign and textBaseline).
    y: 16,
    text: "Move with the arrows or WASD",
    fontSize: 18,
});

Game.addElement([player, label]);

player.addEventListener("click", function () {
    new Game.Tween(player, { override: true })
        .to({ rotation: player.rotation + Math.PI * 2 }, 0.4)
        .start();
});

Game.addToGameLoop(function (deltaTime) {
    let x = 0;
    let y = 0;

    if (controls.isHeld("left")) x -= 1;
    if (controls.isHeld("right")) x += 1;
    if (controls.isHeld("up")) y -= 1;
    if (controls.isHeld("down")) y += 1;

    if (x !== 0 || y !== 0) {
        const length = Math.hypot(x, y);
        const half = player.width / 2;

        // Move at a constant speed, kept inside the canvas bounds.
        player.x = clamp(
            player.x + (x / length) * SPEED * deltaTime,
            half,
            WIDTH - half,
        );
        player.y = clamp(
            player.y + (y / length) * SPEED * deltaTime,
            half,
            HEIGHT - half,
        );
    }

    label.text = `Position: ${Math.round(player.x)}, ${Math.round(player.y)}`;
});

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}
```

### Mounting and removing a game

If a page can close while the renderer is starting, give each visit its own `AbortController`. Register the cleanup right away. Removing the host element alone leaves the game running.

```ts
function mount(host: HTMLElement, level: Game.Scene) {
    const controller = new AbortController();
    const { signal } = controller;
    Game.init({ container: host, width: 400, height: 400, signal })
        .then(() => {
            if (!signal.aborted) Game.setScene(level);
        })
        .catch((error) => {
            if (!signal.aborted || error !== signal.reason)
                console.error(error);
        });

    return () => controller.abort();
}
```

Aborting while the renderer is pending rejects `init()` with `signal.reason` and leaves the current game alone. After startup, aborting stops the loop, exits the scene, removes the canvas wrapper and clears the game's callbacks, listeners, controls and tweens. If you abort during an update, that step finishes. Further calls to `Game.step()` or `advanceFrame()` do nothing while cleanup is pending. Files saved with `Preload` stay available.

The engine runs one game at a time. Calling `init()` again replaces the canvases and keeps the scene, callbacks and tweens. Once that succeeds, aborting the previous visit has no effect. For a fresh game, abort the old visit before starting the next one.

Pass `sound: false` to skip audio setup in a silent game. A context created by `Game.init()` closes when the current visit is aborted. If the page already initialized `Game.Sound`, it keeps control of that context and can give `Game.Sound.init(signal)` its own lifetime.

Closing a context stops its sounds. On the next visit, call `Game.Sound.play()` with the saved buffer to start a new instance. For streaming audio, use a new media element because the browser keeps each one bound to its first context.

To wait for the first press before creating the audio context, use `sound: false` and register `document.addEventListener("pointerdown", Game.Sound.init, { once: true })`. The page owns the context it creates. Wait until then to load audio files with `Preload`, which uses the context to decode them.

## Loading assets

Use `Preload` to load images, audio, JSON, and text files. With `saveGlobal: true`, the loaded files are stored globally and retrieved from `Game.Preload`.

```ts
async function loadAssets() {
    const preload = new Game.Preload({ saveGlobal: true });

    try {
        await preload.loadManifest(
            [
                { id: "ship", path: "ship.png" },
                { id: "music", path: "music.ogg", optional: true }, // The game can run without it.
            ],
            "assets/", // Base path, prepended to every file.
        );
    } catch (error) {
        // A `Game.PreloadError`, with the files that couldn't be loaded (and aren't optional) in `failedIds`.
        console.error(error);
        return;
    }

    const ship = new Game.Bitmap({
        x: 200,
        y: 200,
        image: Game.Preload.requireImage("ship"),
    });
    Game.addElement(ship);

    // Play looping background music at half volume (`undefined` when the music couldn't be loaded).
    const music = Game.Preload.getAudio("music");

    if (music) {
        Game.Sound.play(music, { loop: true, volume: 0.5 });
    }
}

loadAssets();
```

`loadManifest()` returns a promise that resolves once its files were dealt with, or rejects with a `Game.PreloadError` when a file that isn't `optional` fails, so a missing file is an error instead of a game that starts without it. Get the files the game can't run without with `requireImage()`, `requireAudio()`, `requireJson<T>()` or `requireText()`, which throw an error naming the id when there's no such file (after `loadManifest()` resolved, that can only be a wrong id). Get the optional ones with `getImage()`, `getAudio()`, `getJson<T>()` or `getText()`, which return `undefined` for a file that wasn't loaded (`get()` returns `any`). There are also events: `complete` once every file was dealt with (with `failedIds` and `loadedIds`), and `error` for each file that fails. Their listeners are typed (see `PreloadEvents`).

Play a sound faster and higher, or slower and lower, with `rate`. A slightly different one each time keeps a sound that's often repeated from getting boring:

```ts
Game.Sound.play(hit, { rate: 0.95 + Math.random() * 0.1 });
```

Let a sound come from where it happens with `pan`, from `-1` (left) to `1` (right). It's as loud everywhere, and can move while it plays:

```ts
const { x } = camera.worldToScreen(enemy.x, enemy.y);
const engine = Game.Sound.play(rumble, { pan: (2 * x) / canvas.width - 1 });
```

The sounds pause while the page is hidden, like the game loop (see `Game.Sound.setPauseWhenHidden()`). Browsers only play audio after the player interacts with the page, so the sounds played before that (the music, when the game starts) start on the first key press, click or touch.

### Sound groups

After `Game.init()`, set a separate volume for music, effects or any other named group. Changes affect sounds already playing and future sounds. The volume of each sound is multiplied by the group gain and the global gain.

```ts
Game.Sound.setGroupGain("music", 0.3);
Game.Sound.setGroupGain("effects", 0.8);
Game.Sound.play(hit, { group: "effects", volume: 0.5 });

// Keep the existing playback and crossfade controls for a streaming track.
const track = new Audio("/music/theme.ogg");
Game.Sound.connectMedia(track, "music");
```

Start the track with `track.play()` during a user gesture. Use same-origin or CORS-enabled media. Once connected, the browser routes the element through Web Audio for its lifetime. Call `connectMedia(track)` to send it directly to the master volume. The function returns `false` when it cannot connect. If a visit closes its audio context, create a new media element for the next visit.

Group gains range from 0 to 1 and start at 1. Read them with `getGroupGain(name)` or restore them with `resetGroupGains()`. When audio is unavailable, the getter returns `-1` and the setter returns `false`.

`setGroupGain()` and `setGlobalGain()` also accept a slider's numeric text or a checkbox's checked state (`false` for 0, `true` for 1). A missing, blank or out-of-range value returns `false` and leaves the volume unchanged.

## Sprites and animation

A `Sprite` animates frames from a sprite sheet. Pass `{ loop: false }` to play an animation once; it emits an `animationend` event when it reaches the last frame. Add `destroyOnEnd: true` to destroy the sprite then (for one-shot effects).

```ts
const explosion = new Game.Sprite({
    x: 200,
    y: 200,
    image: Game.Preload.requireImage("explosion"),
    frameWidth: 40,
    frameHeight: 40,
    interval: 0.07, // Seconds between frames.
    animations: { boom: [0, 1, 2, 3, 4, 5] },
});

Game.addElement(explosion);

// Play once, then destroy itself when finished.
explosion.play("boom", { loop: false, destroyOnEnd: true });
```

An animation can mix indices with poses like `{ frame: 5, duration: 0.12, event: "impact" }`. The duration in seconds overrides `interval`. Listen for `animationframe` to get `{ sprite, animationId, index, frame, event }` on entry, including the first pose and every pose crossed during a long step. The optional event is a marker name. Use `sprite.play("walk", { speed: -1 })` to start at the end. Change `sprite.playbackRate` during playback (zero holds the pose). `sprite.seek(seconds)` silently positions the current clip in playback order. Read the sheet index with `sprite.frame`.

In TypeScript, `Game.SpriteArgs` keeps the mutable `number[]` clips from 5.1. For timed poses or readonly clips, pass the options directly to `new Game.Sprite(...)` or type them as `Game.SpriteArgs<Game.SpriteAnimations>`.

`Game.sampleAnimation([20, 21, 22, 23], distance, 32)` selects a pose every 32 pixels, including backwards travel. It accepts timed poses in the same units, wraps by default and clamps with a fourth argument of `false`. Sampling and seeking require positive durations above one nanosecond. [Iron Clash](examples/iron_clash/arena.ts) samples one pose for the fighter and its reflection.

## Input and events

Add listeners to any element. The mouse events are `click`, `mousedown`, `mouseup`, `mouseover`, `mouseout`, and `mousemove`.

For drags, use `canvas.clientToCanvas(event.clientX, event.clientY)` with a mouse or pointer event. It uses the same offset and CSS scale as clicks and hover, even if the canvas stretches more on one axis. An axis with no layout size uses one canvas pixel per client pixel. Coordinates can extend outside the canvas. `Game.getMousePosition()` still returns client coordinates.

```ts
const button = new Game.Rectangle({
    x: 200,
    y: 200,
    width: 80,
    height: 30,
    color: "steelblue",
});

Game.addElement(button);

button.addEventListener("click", function () {
    console.log("clicked!");
});
```

### Pointer controls

Enable `pointerEvents` in `Game.init()` to handle a mouse, pen and multiple fingers through the same events. For aiming in a busy scene, skip individual hit tests with `elements: false`. Set `preventScroll: true` to disable browser panning and zooming over the game canvases.

```ts
await Game.init({
    container: document.body,
    width: 720,
    height: 390,
    pointerEvents: { elements: false, preventScroll: true },
});
const canvas = Game.getCanvas();
const held = new Map<number, { x: number; y: number }>();
canvas.addEventListener("pointerdown", ({ pointerId, x, y }) => {
    held.set(pointerId, { x, y });
});
canvas.addEventListener("pointermove", ({ pointerId, x, y }) => {
    if (held.has(pointerId)) held.set(pointerId, { x, y });
});
const release = ({ pointerId }: Game.PointerData) => held.delete(pointerId);
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
```

With `pointerEvents: true`, the front visible element with a pointer listener receives the drag. Events reach its containers and the canvas, which keep getting them if a listener moves or destroys the element during the drag. Each pointer stays captured until release or cancellation, even outside the canvas. Use `capture: false` to hit-test on each event. A release outside the game then arrives as `pointercancel`.

Stopping the loop, opening a modal `Game.Message`, hiding the page or losing window focus cancels active drags. Setting `canvas.eventsEnabled = false` sends `pointercancel` for that canvas alone. After you enable it again, the player can start a new drag.

Use `x` and `y` for world coordinates, including layer parallax on elements, or `canvasX` and `canvasY` for screen controls. The original browser event is available as `event`. The existing mouse listeners still work, so bind each action to just one input path.

### Keyboard controls

For a help screen, call `await Game.Keyboard.loadLayout()` once, then use `Game.Keyboard.getKeyLabel(code)` to display each binding. The controls keep their physical positions. On an AZERTY layout the player may see Z for `KeyW`. If the browser cannot provide a layout, the loader returns `false` and the labels use US key names and arrow symbols. Call it again to refresh the layout.

```ts
const input = new Game.Input({ up: ["KeyW", "ArrowUp"], fire: "Space" });
await Game.Keyboard.loadLayout();
const labels = input
    .getKeys("up")
    .map((code) => Game.Keyboard.getKeyLabel(code));
const fire = Game.Keyboard.getKeyLabel("Space", { Space: "Espace" });
```

For the keyboard, name the game's actions and bind keys to them once, with `Game.Keyboard`. The game code then only asks about the actions:

```ts
const controls = new Game.Keyboard({
    left: ["ArrowLeft", "KeyA"],
    right: ["ArrowRight", "KeyD"],
    fire: "Space",
});

Game.addToGameLoop(function (deltaTime) {
    if (controls.isHeld("left")) {
        player.x -= 100 * deltaTime;
    }

    // True for one update, even for a quick tap between two updates.
    if (controls.wasPressed("fire")) {
        player.fire();
    }
});
```

The keys are `KeyboardEvent.code` values, which name a key by its position on the keyboard (`KeyW` is where W is on a US keyboard, and where Z is on a French one), so the controls stay in place with any layout. The action names are checked by TypeScript. The keys are let go when the window loses the focus or the game loop pauses, keys typed in form fields are ignored (and so are the keys that go to a dialog, and all of them while a modal one is open, so Enter, Space and Escape work in it), Enter and Space click a button that the player went to with Tab (but not one that was clicked), and the bound keys don't scroll the page (with Ctrl, Cmd or Alt held they do their default action, so the browser's shortcuts keep working). Change the keys with `controls.setKeys()` (for an options screen). For a game where every press is an action (a move in a turn-based game), `controls.getPresses()` gives the actions pressed since the last update, in order and once per press.

For actions that happen on release, read `controls.getReleases()` in the game loop. Both `Keyboard` and `Input` return a copy in release order. If two keys bound to `"turn"` are released in one update, the result is `["turn", "turn"]`. Reading it again in that update gives the same actions. `wasReleased("turn")` stays true for the whole update, so it can't distinguish individual `keyup` events.

When a gamepad disconnects, its holds end and count as releases by default. Pass `{ releaseOnDisconnect: false }` to `Keyboard`, `Input` or `Scene.createInput()` to leave those releases out of `wasReleased()` and `getReleases()`. [2048](examples/2048/play.ts) uses this option so releasing a direction on the D-pad slides the blocks and unplugging the controller leaves the board alone.

By default a key pressed while paused can still count as held on resume. An auto-repeat after losing focus can also restore a hold. For movement that should wait for a new press, set `requireFreshPress` on `Keyboard` or `Input`.

```ts
const steering = new Game.Input(
    { left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"] },
    { requireFreshPress: true },
);
```

After window blur, loop resume or `steering.clear()`, this input ignores keyboard holds, repeats and releases until a fresh press of each key. Other controllers and gamepads keep their own behavior. The engine tracks releases even when a control stops the event from bubbling. If a release lacks a physical code, the engine uses the key label reported on press.

### Gamepads

Bind a gamepad's buttons next to the keys. Everything that works with a key works with them too, like `wasPressed()`, buffered presses and `setKeys()`:

```ts
const input = new Game.Input({
    left: ["KeyA", "GamepadLeft", "GamepadLeftStickLeft"],
    jump: ["Space", "GamepadA"],
});

Game.addToGameLoop(function (deltaTime) {
    // Or move at any speed and in any direction.
    const { x, y } = input.getStick("left");
    player.x += 200 * x * deltaTime;
    player.y += 200 * y * deltaTime;

    if (input.consumePress("jump")) {
        player.jump();
        input.vibrate(0.1, 0.5); // seconds, strength
    }
});
```

- Like the keys, the names stand for a place. They're the labels of an Xbox gamepad: `GamepadA` is the lowest of the four buttons on the right, which is ✕ on a PlayStation gamepad and B on a Nintendo one. The others are `GamepadB`, `X`, `Y`, `LB`, `RB`, `LT`, `RT`, `Back`, `Start`, `LS` and `RS` (pressing a stick), and `GamepadUp`, `Down`, `Left` and `Right` on the directional pad. The sticks have `GamepadLeftStickUp` and so on.
- `getStick()` goes from -1 to 1 on each axis (`y` is down) and ignores the small values of a stick at rest. A stick's direction counts as held from halfway.
- Every connected gamepad works by default. With several players, give each one an `Input` with their own: `new Game.Input({ jump: "GamepadA" }, { gamepad: 1 })` only listens to the second one (its `Gamepad.index`), and `gamepad: null` to none of them.
- To let players join, listen to every gamepad with another `Input`. When it has a press, give its `lastGamepad` to the next player: `player.gamepad = menu.lastGamepad`. [Iron Clash](examples/iron_clash/controls.ts) does it for two players.
- `input.usesGamepad` tells if the last press came from a gamepad, to name its buttons in the game's help. `vibrate()` does nothing when it didn't, or when the browser can't do it.
- The browsers only show a gamepad to the page after one of its buttons is pressed, and only on a secure page (https or localhost). Gamepads without the browser's standard layout are ignored.

`Game.Keyboard` accepts the same buttons, without `getStick()`, `vibrate()`, `lastGamepad` and `usesGamepad`. [Iron Clash](examples/iron_clash/controls.ts) plays entirely with a gamepad, and [walks through its menus](examples/iron_clash/navigation.ts) with one.

### On-screen controls

`Game.Input` extends `Keyboard`. Bind each HTML button once and give touch controls `touch-action: none` in CSS. Each pointer holds its own button until release, even outside the button. A quick tap or accessible click still counts as a press. Use `clear()` to forget button holds and pending presses on a menu transition, or `destroy()` to detach all controls.

```ts
const input = new Game.Input({ left: ["KeyA", "ArrowLeft"], punch: "KeyJ" });
const unbind = input.bindButton("punch", punchButton);
Game.addToGameLoop(() => {
    if (input.wasPressed("punch")) punch();
});
```

### Buffered presses

Use `input.wasPressedWithin("jump", 0.15)` to check for a recent press, or `if (onGround && input.consumePress("jump")) jump()` to use it once. The default window is 0.15 seconds. Consuming leaves the single-step `wasPressed()` and `getPresses()` results intact. The game loop advances the buffer in simulation seconds and clears it on pause or blur.

For an independent simulation, create `new Game.InputBuffer<Move>(8 / 60)`, call `press(move)` to record a move and `advance(dt)` at the end of each playable step. Iron Clash clears the previous move on each new attack and skips the advance during hitstop.

## Removing elements

There are two ways to take an element out of the game:

- `element.destroy()` **destroys** it. It stops colliding and its tweens stop right away, and at the end of the current frame it's taken out of its container/canvas. Destroying a container destroys its children as well. A destroyed element can't be added again.
- `container.removeChild(element)`, `canvas.removeChild(element)` or `Game.removeElement(element)` **detach** it right away. It's no longer drawn, updated or considered in the collision detection, but it stays usable, so you can add it again later (to the same or another container/canvas).

```ts
// A bullet that hit something is gone for good.
bullet.destroy();

// A paused menu is taken out, and added back later.
Game.removeElement(menu);
Game.addElement(menu);

// Restarting a level: the layer stays (it sets the drawing order), its elements are thrown away.
enemiesLayer.destroyAllChildren();
```

Adding an element that is already in a container/canvas moves it to the new one.

The elements are positioned by their center (`x`/`y`). To position them by an edge, set `left`, `top`, `right` or `bottom`.

Set `cornerRadius` on a `Game.Rectangle` to round its corners in local pixels. The radius is limited to half the shorter side. Both filled and outlined rectangles keep their rectangular hit box.

## Tweens

A `Tween` animates an element's properties over time. Durations are in seconds. Pass `{ override: true }` to cancel any tween already running on the target, or `{ override: "properties" }` to only take the properties this tween animates out of the target's other tweens (a move that takes over from the previous move, while a fade-in keeps going).

```ts
const tween = new Game.Tween(player, { override: true });

tween
    .to({ x: 350 }, 1) // Animate x to 350 over 1 second.
    .wait(0.5)
    .to({ y: 350 }, 1, Game.Tween.Ease.quadIn)
    .call(function () {
        console.log("done");
    });

tween.start();
```

Read `tween.active` to wait for a specific animation, even when several tweens share a target. It stays true while the scene is paused and becomes false on completion or removal. For example, `moves.some((move) => move.active)` tells you whether any move is still in progress. Removing a tween skips its pending callbacks.

For an optional transition, pass `{ reducedMotion: "skip" }`. With reduced motion on, each `.to()` sets its final values immediately. Explicit waits retain their duration and callbacks run in order. A callback after a skipped `.to()` runs on the next update, so a repeating effect can safely restart. Switching the setting on during a transition finishes that step on the next update. Ordinary tweens keep their timing.

When timing affects gameplay, pass `{ reducedMotion: "hold" }`. With reduced motion on, a `.to()` keeps the current values until its scheduled end, then applies the destination. Waits and callbacks stay on schedule. Turning the preference on mid-move holds the last position. Turning it off resumes interpolation at the current point in the move.

With fixed updates, both `"skip"` and `"hold"` draw the destination immediately when the step finishes under reduced motion. Other properties still interpolate, and `deltaX` and `deltaY` still include the move.

The ease function (the third argument of `to()`) changes the speed along the way. `Game.Tween.Ease` has the usual ones, the `Easing` of `@drk4/utilities` (see [easings.net](https://easings.net/) for how each one moves): `quadIn` starts slow, `quadOut` ends slow, `quadInOut` does both, and the same with `sine`, `cubic`, `quart`, `quint`, `expo` and `circ`. `backOut` and `elasticOut` go past the end value on the way (and `backIn` and `elasticIn` back from the start), and `bounceOut` bounces on it. The tween still ends on the end value (an `opacity` past `0` or `1` is drawn as `0` or `1`).

Try [Tween Override](https://noobiept.github.io/game_engine/playground/#/examples/tween_override/tween_override.ts) in the playground. Click a track to interrupt a four-second slide with a half-second move. Green cancels both the slide and the pulse. Blue cancels only the slide. Red keeps both tweens running, so it jumps back to where the original slide has reached when the short move ends.

## Game loop

Set `effects.paused = true` on a `Game.Container` to freeze its children's updates while keeping the scene visible and controls responsive. Set it to `false` to resume from the next step. No time accumulates, and nested containers keep their own pause settings. You can also start with `new Game.Container({ paused: true })`.

This flag only skips the child updates inside `Container.logic()`. An override's own code still runs when the container receives an update. Collision checks, input, tweens, and separately scheduled callbacks continue. To freeze a timer with its element, advance a `Game.Cooldown` in the child's `logic()`.

Run your own logic on the loop with `Game.addToGameLoop()`. The callback receives `deltaTime`, the number of seconds since the last update. By default it runs every tick; pass a `delay` in seconds to run on an interval.

```ts
// Every tick: move at a constant speed regardless of frame rate.
Game.addToGameLoop(function (deltaTime) {
    player.x += 50 * deltaTime;
});

// Every 2 seconds.
Game.addToGameLoop(spawnEnemy, { delay: 2 });
```

For a timer that belongs to an element (an attack, health regeneration), use a `Game.Cooldown` in the element's `logic()`, so it pauses with the game. It keeps to the interval whatever the frame rate is, and doesn't build up time while it waits to be used. For an interval that changes each time (a random spawn time), pass the next one to `restart()`:

```ts
class Tower extends Game.Rectangle {
    attack = new Game.Cooldown(0.5); // Twice per second.

    constructor(args: Game.RectangleArgs) {
        super(args);
        this.logicEnabled = true; // Call logic() on every update.
    }

    override logic(deltaTime: number) {
        this.attack.update(deltaTime);

        const target = findTarget(this);

        if (target && this.attack.isReady()) {
            this.attack.restart();
            shoot(this, target);
        }
    }
}
```

To aim or spin while moving, set `faceDirection: false`. This keeps the element's rotation independent of `moveAngle()`, `follow()` and `moveVelocity()`.

```ts
const steering = new Game.Movement({
    element: ship,
    movementSpeed: 100,
    faceDirection: false,
});
steering.moveVelocity(80, -60); // 80 px/s to the right and 60 px/s up.
Game.addToGameLoop((dt) => steering.logic(dt));
```

The velocity components are in the parent's coordinates. Set both to zero to stop without turning. Changing velocity leaves `movementSpeed` available for the next path, angle or follow command.

For a start menu, pass `startPaused: true` to `Game.init()`. The canvas is ready for `draw()` and manual steps. Call `Game.startGameLoop()` to begin play. The first `resume` event waits for that start, even if the page becomes visible in the meantime.

By default the loop updates on every animation frame, which follows the display's refresh rate (60 times per second on most displays). To limit it, use `Game.setFps()`. The loop pauses while the page is hidden. To keep a long pause (a slow device, the debugger) from moving the elements a big distance at once, `deltaTime` is limited to `0.25` seconds (change it with `Game.setMaxDeltaTime()`). A loop stopped with `Game.stopGameLoop()` stays stopped until `Game.startGameLoop()` is called.

To make the game behave the same on every display, run its logic at a fixed rate with `Game.setFixedTimestep()`. The logic (the callbacks, tweens, `logic()` and collisions) then always gets the same `deltaTime`, as many times as the time that passed calls for, and the elements are drawn between the last two steps, so they still move smoothly at 120 or 144Hz:

```ts
Game.setFixedTimestep(1 / 60); // The logic runs 60 times per second, whatever the display.

// After moving an element to a new place at once, draw it there (instead of moving there smoothly).
player.x = START_X;
player.resetInterpolation();
```

Call `Game.setFixedTimestep(null)` to return to one update per frame. If you change the timestep during an update, the loop finishes that step, draws the current state and uses the new timing on the next frame.

[Iron Clash](examples/iron_clash/iron_clash.ts) runs a rooftop fight, against the CPU or between two players, at 60 logic steps per second. Each [attack](examples/iron_clash/combat.ts) has a windup, five frames when it can hit, and a recovery. A fighter's container flips the sprite and both collision boxes together. Press **H** to see the body in green and the active strike in red. The game checks both strikes with `overlaps()` before applying either hit, so a double knockout is possible.

Run `pnpm run dev` and choose **Iron Clash** in the playground. Press **1** for Kael (quick punches) or **2** for Lian (powerful kicks). Move with **A/D** or **←/→**, jump with **W** or **↑**, punch with **J** and kick with **K**. Press **K** as a punch lands to skip its recovery. The on-screen buttons also work with touch. On a gamepad, move with the directional pad or the left stick, punch with **X**, kick with **A**, use the special with **B**, hold **LB** to rewind and open the settings with **Start**.

Choose a direction when you jump. Forward and backward jumps keep their speed until landing. A neutral jump goes straight up. If you press jump during another move, it starts as soon as that move ends: for as long as you hold the key, or up to eight frames after a tap. Attacks wait for eight frames too. You can punch, kick or **hold away from your opponent to block** in midair. If you cross over, switch which direction you hold to block. You can only guard between attacks.

On the ground, hold **S** or **↓** to duck a punch. Add **J** for a body strike or **K** for a sweep. Press **L** for Kael’s lunging punch or Lian’s flying kick. Block sweeps with down and back, and specials with back alone: a special breaks a low guard. A blocked kick or special costs two health. After a block you stay on guard for a moment, then act before your opponent does: 3 frames sooner against a body strike and up to 17 against a special. The CPU gets used to an attack you repeat, so mix them up.

Press **V** before choosing a fighter to play with two people. On one keyboard, the first player uses **A/D/W/S** with **F**, **G** and **H**, and the second one the arrows with **,**, **.** and **/** (or **1**, **2** and **3** on the number pad). Press any button on a gamepad to join: the one that chooses the fighter is the first player's. If the first player chose with the keyboard, the next gamepad is for the second one. Pause with **Esc** or **Start**.

Training is untimed and restarts after each knockout. Press **R** to reset both fighters. Press **/** for Help & Moves. Open **Settings** with **M**, **P** or **Esc** to change fighters, show hitboxes, list your [key presses](examples/iron_clash/presses.ts) or set the CPU to Idle, Easy, Normal, Hard or Master. Idle gives you a stationary target. Easy to Hard react sooner and counter more often as you go up. Master [plans ahead](examples/iron_clash/planner.ts) instead: it copies the fight into a practice round, plays each of its moves there against your likely answers, and picks the one that turns out best. It learns those answers from how you play. It never sees your buttons, and takes 0.2 seconds to react to an attack. Turn on **Timed rounds** to play first to two wins with a 60-second clock.

`element.deltaX` and `element.deltaY` give the signed change in local position since the start of the logic step. Use them after movement, for example in a character's `logic()` after callbacks and tweens have run.

```ts
const distance = Math.hypot(player.deltaX, player.deltaY);
if (player.deltaX) player.scaleX = Math.sign(player.deltaX);
if (distance > 0) advanceWalkCycle(distance);
```

Each variable update, fixed step and manual `Game.step()` starts a fresh measurement on canvases updated by the loop. Moving a parent leaves its children's local deltas unchanged. Drawing and repeated reads preserve the values. Both are zero before the first step and after `resetInterpolation()` until the next step.

The [Dungeon example](examples/dungeon/dungeon.ts) uses these deltas to keep the walk animation going while the player slows down and switch to idle against a wall. Its [experimental velocity helper](examples/dungeon/velocity.ts) accepts separate acceleration and braking rates. To stop over seven pixels from full speed, set `deceleration` to `speed ** 2 / (2 * 7)`. Call `stop()` to cancel movement immediately.

What runs outside of the loop doesn't pause with it, like a `setTimeout()` or a timer shown in the page. For those, use game time: `Game.Timeout` (a timeout) and `Game.Stopwatch` (to measure a time, like how long a level took) run on the loop, so they pause with it.

```ts
const nextLevel = new Game.Timeout();
nextLevel.start(() => startLevel(2), 2); // After 2 seconds of game time.

const levelTime = new Game.Stopwatch();
levelTime.start();
// ...
showScore(levelTime.getTime()); // In seconds.
```

For anything else, listen to the loop's `pause` and `resume` events (dispatched for a hidden page and for `stopGameLoop()`/`startGameLoop()`):

```ts
Game.addEventListener("pause", () => music.pause());
Game.addEventListener("resume", () => music.resume());
```

With the loop stopped, use `Game.step(deltaTime)` for one logic update or `advanceFrame(seconds)` to simulate a display frame (see [Testing](#testing)).

### Slow motion

`Game.setTimeScale(0.25)` runs the whole game at quarter speed: the callbacks, elements, tweens, particles and cameras. `0` skips logic updates in both timing modes and keeps drawing. `1` resumes at normal speed. With a fixed timestep, each step keeps its length and there are fewer of them. The result of the game doesn't change, and elements still move smoothly between the steps. Sounds keep their speed, and `Game.step()` ignores the scale.

The game loop callbacks don't run at `0`, so change it back somewhere else, like in a `click` or `keydown` listener. A key that's pressed in the meantime counts in the first update after it. For a pause menu, use `Game.stopGameLoop()` and `Game.startGameLoop()` instead, which forget those presses.

### Local time and hitstop

Use `effects.timeScale = 0.25` for quarter-speed child logic, `0` to stop it and `1` to resume at normal speed. Nested scales multiply. Like `paused`, this leaves input, collision checks, tweens and game loop callbacks running.

`effects.clock.freeze(0.1)` skips the next tenth of a second of parent time. Pausing the container suspends that countdown. For manual simulations, use `new Game.Clock()` and pass the seconds returned by `clock.advance(dt)` to the simulation. Iron Clash freezes combat for a few fixed steps on contact and slows down the effects container on a knockout.

### Rewind and replay

`Game.Timeline` records a simulation so you can go back to any earlier step, watch it again or play on from there. It keeps every input and a copy of the state every 60 steps. To reach a step, it restores the last copy before it and repeats the inputs from there.

```ts
const timeline = new Game.Timeline(fight);

// On each fixed step of the game.
const hits = timeline.step(input);

// Watch the last second again, one step per update.
timeline.seek(timeline.end - 60);
const sameHits = timeline.replay();

// Or continue from there. This replaces the steps that came after it.
timeline.step(input);
```

The simulation needs three methods. `step(input)` advances it and returns what the game shows, like the hits. `getState()` returns a copy of everything that later steps depend on, and `setState()` restores it. `Clock`, `InputBuffer`, `RandomStreams` and the seeded generators have the same two methods for their part of the state.

The timeline copies object inputs with `structuredClone()` so you can reuse a controls object. If your inputs need a custom copy, for example to keep a class prototype, implement `copyInput(input)` on the simulation. It runs when recording and again for each playback.

[Iron Clash](examples/iron_clash/replay.ts) uses it to rewind each knockout and repeat the last attack in slow motion. In training, hold **Z** to see earlier frames with their recorded difficulty and timer. Release it to play from there with the current menu settings. Press **F** to freeze the fight, then **,** and **.** to step through its frames.

Call `timeline.capture()` after changing the simulation outside of `step()`, like its difficulty. Seeking and replaying both restore the change at that step. Capturing in the past replaces the later steps. By default the timeline keeps at least the last 3600 steps, a minute at 60 steps per second. The same inputs have to give the same result, so use a fixed timestep and seeded random numbers.

### Play over a network

`Game.Rollback` lets two people play a fast game together without waiting for each other's messages. Each side runs the whole game, and they only send what the players press. When an input is late, the game goes on with a guess. If the guess was wrong, it goes back to that step and repeats the ones after it before drawing the next frame.

```ts
const rollback = new Game.Rollback(fight, {
    player: 0, // 1 on the other side
    idle: {}, // the input of someone who does nothing
    send: (message) => channel.send(message),
});
channel.onmessage = (event) => rollback.receive(event.data);

// On each fixed step of the game.
const { advanced, results } = rollback.update(input);
```

`fight` has the same three methods as for a `Timeline`, and its `step()` gets the inputs of both players as `[first, second]`. Messages can get lost, or arrive late, twice or in another order. A network that drops late messages instead of holding up the next ones works best.

- **Delay:** your own input counts after `delay` steps (2 by default). If messages arrive within that time, there's nothing to correct.
- **Waiting:** after `maxPrediction` steps without the other player (8 by default), the game waits for them and `waiting` is `true`. `advanced` tells whether a step happened, so keep a button press for the next update if it didn't.
- **Guesses:** by default, the other player keeps doing the same. Use `predict` to leave out what's only pressed for a moment, like a jump.
- **Results:** `results` has what each new step returned, after the steps that a late input changed (with `corrected: true`). Wait until a step is `confirmed` before something that can't be undone, like the end of a round.
- **Safety:** the other side can send anything, so check their inputs in `parse`. Both sides run it on the same original JSON value. Only include data you want to send in `input`, even if `parse` removes it.

Both games have to calculate exactly the same, also in different browsers. Avoid `Math.sin()`, `Math.pow()` and similar functions in the simulation, as their last digits can differ. The games compare checksums now and then, and `desynced` turns `true` if they went apart.

[Iron Clash](examples/iron_clash/duel.ts) sends each input as a single number. It shows a hit as soon as it's likely, but only once, and waits for the confirmed step before it calls a knockout.

### Connect two browsers

`Game.Peer` connects the browsers of two players directly, without a server for the game. They only send each other a code, for example in a chat.

```ts
// The first player sends the invite to the second one.
const host = new Game.Peer({ iceServers });
const invite = await host.invite();

// The second player sends the answer back.
const guest = new Game.Peer({ iceServers });
const answer = await guest.join(invite);

// The first player connects with it.
await host.accept(answer);
```

Both get an `open` event when they're connected, a `message` event for each message, and a `close` event when it's over. `send(message)` is fast but can lose messages, which is what `Rollback` needs. Use `send(message, true)` for what has to arrive, like the chosen fighter.

- **Over the internet:** a browser needs a STUN server to find out its own address, like `iceServers: [{ urls: "stun:stun.example.com" }]`. It only sees that address, not the game. Without one, only players in the same network can connect.
- **Strict networks:** some of them, mostly in companies, block direct connections. Then it only works with a TURN server that passes the messages on.
- **Privacy:** the codes contain the network addresses of the players, so they should only share them with each other.
- **Time:** a code works once, and only while the page that made it stays open.

In Iron Clash, press **O** and invite a friend. They open the link and send you back the answer. The game puts the invite in the [link](examples/iron_clash/lobby.ts), and sends the choice of the fighters and the next rounds as [reliable messages](examples/iron_clash/session.ts). To try it with two windows on one computer, turn off a VPN first, as it can block the connection between them.

## Scenes

A scene is one screen of the game: a menu, a level, "game over". Extend `Game.Scene`, set the screen up in `enter()`, and go to it with `Game.setScene()`. What was added to the scene before is removed.

```ts
class Menu extends Game.Scene {
    override enter() {
        this.addElement(
            new Game.Text({
                x: 200,
                y: 200,
                text: "Press Space",
                textAlign: "center",
            }),
        );
        this.listen(window, "keydown", ({ code }) => {
            if (code === "Space") Game.setScene(new Level(1));
        });
    }
}

class Level extends Game.Scene {
    constructor(private readonly level: number) {
        super();
    }

    override enter() {
        const player = new Game.Circle({
            x: 200,
            y: 200,
            radius: 10,
            color: "seagreen",
        });

        this.addElement(player);
        this.addToGameLoop((deltaTime) =>
            player.addToPosition(50 * deltaTime, 0),
        );
        this.addToGameLoop(() => this.addElement(makeEnemy(this.level)), {
            delay: 2,
        });
        this.addToGameLoop(() => Game.setScene(new Level(this.level + 1)), {
            delay: 30, // The next level after 30 seconds.
            interval: false,
        });
        this.listen(window, "keydown", ({ code, repeat }) => {
            if (code === "KeyP" && !repeat) this.paused = !this.paused;
            if (code === "Escape") Game.setScene(new Menu());
        });
    }
}

Game.setScene(new Menu());
```

A scene removes what was added through it:

- `addElement()` adds elements to the canvas. They're destroyed when the scene ends, and their tweens stop.
- `addToGameLoop()` takes the same options as `Game.addToGameLoop()`.
- `listen()` listens to the window, the document, an HTML element, or an object of the engine such as `grid.events`.
- `onExit()` calls a function when the scene ends. Use it for everything else: `this.onExit(() => message.clear())`.

What you add with `Game.addElement()` or `Game.addToGameLoop()` stays when the scene changes, such as a score. Some objects of the engine add things themselves, and these stay too:

- The bullets of a `Game.Weapon` go into its `bulletContainer`. Use a container that you added to the scene, not the canvas.
- A `Game.ElementGrid` adds its `background`. Remove it with `this.onExit(() => grid.clear())`.
- A `Game.Timeout` and a `Game.Stopwatch` use the game loop. Call `timeout.clear()` or `stopwatch.stop()` in `onExit()`.
- The canvas keeps its `camera`, and a `Game.Keyboard` or a `Game.Input` constructed directly keeps its keys. Make them once for the whole game, or set `canvas.camera = null` and call `keys.destroy()` in `onExit()`.

Set `scene.paused = true` to stop its callbacks, and the logic, tweens and `collision` events of its elements. They go on from the same point. The scene is still drawn and still listens, so a key can resume it. To resume with a gamepad, add a callback with `whilePaused: true`. Sounds, the camera and everything outside of the scene go on, and so does the `timeout` of a `Game.Text`.

`scene.elapsedMilliseconds` counts whole milliseconds of game time since the scene entered. It advances before callbacks on each step that starts unpaused, carries fractional milliseconds forward and resets on the next entry.

Use `this.createInput()` inside `enter()` for controls that the scene destroys on exit. By default, it calls `clear()` on pause and resume and requires a fresh keyboard press. Held gamepad buttons still count as held. Use `whilePaused: true` on menu controls to preserve their state across those transitions.

```ts
const play = this.createInput({ turn: ["ArrowUp", "KeyD"] });
const menu = this.createInput({ pause: "KeyP" }, { whilePaused: true });
this.addToGameLoop(() => {
    for (const action of play.getReleases()) handleMove(action);
});
this.addToGameLoop(
    () => {
        if (menu.wasPressed("pause")) this.paused = !this.paused;
    },
    { whilePaused: true },
);
```

When listening to an engine canvas, `this.listen()` checks literal pointer event names and infers `Game.PointerData`, including `event.canvasX` and `event.canvasY`. Names from a `string[]` also work. Use `Game.PointerAction[]` to catch typos in the array. Custom `Game.EventDispatcher` objects can use their own event names.

When you change the scene in a game loop callback, a tween, `logic()` or a collision, it happens at the end of that update. During drawing, all canvases finish the frame before the scene changes. This also applies when you call `canvas.draw()` yourself. In `enter()`, `exit()` and `onExit()` it waits for the change under way. Anywhere else it happens right away.

The key press or click that led to a scene isn't for it, so the Space that starts a level doesn't also make the player jump. If a menu's `keydown` handler calls `button.click()` to open the level, the level skips both events. This also works for a button inside a shadow root. Later events from the same press still reach the new scene, including a `keyup` or the `click` after a `pointerdown`.

To start a level over, call `Game.setScene()` with a new one. After an `await` in `enter()`, check `this.active` before adding anything. The player may have left the scene.

In [Snake](examples/snake/scenes.ts), swipe, use the arrows or WASD, or steer with a gamepad. Press **P**, tap **Pause** or press **Start** on the gamepad. The round clock stops, queued turns are cleared and the pause control stays active so you can resume. In [Echo Woods](examples/echo_woods/scene.ts), each room is a scene.

## Collision detection

Give elements a `category` bit flag and the categories they should collide with through `collidesWith`. Colliding elements receive a `collision` event. Only the elements added to a canvas (directly or through containers) take part in the collision detection.

```ts
const PLAYER = 1; // 0b01
const ENEMY = 2; // 0b10

player.category = PLAYER;
player.collidesWith = ENEMY;

const enemy = new Game.Rectangle({
    x: 100,
    y: 100,
    width: 20,
    height: 20,
    color: "red",
    category: ENEMY,
    collidesWith: PLAYER,
});

Game.addElement(enemy);

player.addEventListener("collision", function (data) {
    console.log("player hit", data.collidedWith);
});
```

The engine checks for `collision` events once per update after the logic. To check two shapes directly, use `overlaps()` at their current positions. Manual checks work on detached shapes and never dispatch events. By default they ignore categories. Pass `{ respectFilters: true }` to require two nonzero categories and a matching `collidesWith` mask on either side.

```ts
if (player.overlaps(enemy)) {
    loseLife();
}
```

Only the elements that can collide are compared (one of them collides with the other's category), so many bullets that hit the ships aren't compared with each other. The default algorithm compares every pair of them. For a large number of elements, use the spatial-partition algorithm instead, which only compares the elements near each other:

```ts
const collision = new Game.CollisionDetection.SpatialPartition({
    canvasWidth: 400,
    canvasHeight: 400,
    partitions: 10,
});

await Game.init({
    container: document.body,
    width: 400,
    height: 400,
    collision,
});
```

Choose the grid size so that a cell is at least as wide and tall as the largest collider after scaling and rotation. In this example, each cell is 40 × 40 pixels. The grid uses the center of each shape on the canvas, including its parent transforms and text alignment.

In [Spatial Partition](https://noobiept.github.io/game_engine/playground/#/examples/collision_spatial_partition/collision_spatial_partititon.ts), pause the blue square in a corner and switch between `SpatialPartition` and `CheckAll`. With one target per cell, the first checks four pairs and the second checks all 16. Both find the same collisions. In [Transformed Collisions](https://noobiept.github.io/game_engine/playground/#/examples/collision_detection2/collision_detection2.ts), move the blue block along the edges of the rotated shape to see how its parent’s scale affects contact.

### Swept collisions

A fast projectile can pass through a target between updates. Before moving either element, give `Game.CollisionDetection.sweep()` their displacements for the step in world pixels. It returns the first contact as a fraction of the step, from `0` for shapes already touching to `1` for contact at the end. A miss returns `null`. Both elements stay in place.

```ts
const travel = { x: 20, y: 0 };
const drift = { x: -2, y: 0 };
const fraction = Game.CollisionDetection.sweep(shot, travel, enemy, drift);
if (fraction !== null) {
    // The projectile's center at impact, for an explosion.
    explode(shot.x + travel.x * fraction, shot.y + travel.y * fraction);
}
```

Omit `drift` for a stationary target. To apply the same filters as `overlaps()`, pass `{ respectFilters: true }` as the fifth argument. Sweeps use the current collision polygons, including transformed children and 16-sided circles. Orientation and scale stay fixed during each sweep. Split a path at turns and start a new sweep after a teleport or wrap.

### Raycasts, piercing shots and blasts

Pass an iterable of targets, including detached hitboxes. These queries leave the shapes in place and send no collision events. They check the supplied candidates, so pass nearby targets when the game already has a spatial index.

```ts
const { raycast, sweepAll, queryArea } = Game.CollisionDetection;
const hit = raycast(start, end, enemies);
const hits = sweepAll(shot, travel, enemies, {
    targetDisplacement: (enemy) => enemy.travel,
    fromEnd: true,
});
const nearby = queryArea(blastCircle, enemies, { respectFilters: true });
```

- `raycast` checks the finite segment from `start` to `end` in world coordinates. It returns the nearest `{ target, fraction, point }` or `null`. Starting inside a target counts at fraction 0.
- `sweepAll` returns one hit per target in travel order. Its `point` is the projectile's world origin at impact. Equal fractions keep the order of the targets. For both `sweep` and `sweepAll`, set `fromEnd: true` when the shapes have already moved and pass the same forward displacements. Omit `targetDisplacement` for stationary targets.
- `queryArea` returns the overlapping targets once each in input order. Both `queryArea` and `sweepAll` accept `respectFilters: true`.

For a piercing shot, keep a set of targets already hit across updates. To detect re-entry, compare this step's overlaps with the previous step's set. In [Swept Collisions](examples/sweep/sweep.ts), use **Next step** to compare the two methods. [Orbit Guard](examples/orbit_guard/round.ts) uses each query for a different weapon.

### Pixel masks

Use `Game.overlapsPixels(player, car)` when transparent corners should be safe. Pass a `Bitmap` or `Sprite` on either side to use the current image frame. The first time the boxes intersect, the engine reads the frame's alpha and caches it by image and source rectangle. Any alpha above zero counts. Use loaded, static images that the browser allows the canvas to read.

For custom art, scrolled images or images that restrict pixel access, supply a `Game.MaskedElement` on either side. Prepare a `Uint8Array` or `Uint8ClampedArray` per pose, one byte per pixel in rows from the top left. Zero is empty. This lets you include a painted outline and leave out a shadow.

```ts
const pose: Game.MaskedElement = {
    element: player,
    mask: currentPose.mask, // player.width * player.height bytes
    mirrorX: facingLeft, // only for a flip applied inside drawElement()
};
if (Game.overlapsPixels(pose, car)) loseLife();
```

Each mask is centered on the element's position. The helper applies parent translations and horizontal flips (`scaleX = -1`), then rounds each top-left corner independently to canvas pixels. It checks the current logic positions, regardless of draw interpolation, opacity or lighting. Rotations, other scales and invalid mask dimensions throw. Destroyed elements always miss. This check leaves `overlaps()`, collision events and categories unchanged.

### Collision overlays

Enable `canvas.debug.showCollisions` to outline colliders, including hidden shapes, in the current simulation step. A container's category includes its children. For manual overlap tests like Iron Clash's attack boxes, assign `element.debugColor = "#ff465a"` to include a shape and clear it with `undefined`. This leaves visibility, picking and collision filters unchanged.

Use `canvas.debug.showBounds` and `canvas.debug.showOrigins` independently for axis-aligned boxes and pivot points. All three overlays follow the camera and default to off.

## Tilemaps

Build levels in the [Tiled](https://www.mapeditor.org/) editor, draw them with `Game.TileLayer`, and move characters through them with `Game.moveBox()`. Export the map from Tiled as JSON, with the tileset embedded in it.

This is a complete platformer character. In the map, the layer `ground` has the tiles, and a point of the type `start` is where the player's feet are at the start:

```ts
await Game.init({ container: document.body, width: 640, height: 360 });
Game.setFixedTimestep(1 / 60); // The same jump at any frame rate.

const preload = new Game.Preload({ saveGlobal: true });
await preload.loadManifest(
    [
        { id: "level", path: "level.json" },
        { id: "tiles", path: "tiles.png" },
    ],
    "assets/",
);

const map = Game.parseTiledMap(Game.Preload.requireJson("level"));
const images = await Promise.all(
    map.tileSets.map(({ tileSet }) =>
        Game.prepareTileSet(tileSet, Game.Preload.requireImage("tiles")),
    ),
);
Game.addElement(new Game.TileLayer({ map, layer: "ground", images }));

const start = map.objects.find(({ type }) => type === "start");
const player = new Game.Rectangle({
    x: start?.x ?? 100,
    y: (start?.y ?? 100) - 20, // From the feet to the center.
    width: 20,
    height: 40,
    color: "seagreen",
});
Game.addElement(player);

const camera = new Game.Camera({ width: 640, height: 360 });
camera.follow(player);
Game.getCanvas().camera = camera;

const keys = new Game.Keyboard({
    left: "ArrowLeft",
    right: "ArrowRight",
    jump: "Space",
});
let speedY = 0;
let onGround = false;

Game.addToGameLoop(function (deltaTime) {
    const direction =
        Number(keys.isHeld("right")) - Number(keys.isHeld("left"));
    const jumps = onGround && keys.isHeld("jump");

    speedY = jumps ? -480 : speedY + 1400 * deltaTime;

    const moved = Game.moveBox({
        map,
        layers: "ground",
        box: player,
        dx: direction * 200 * deltaTime,
        dy: speedY * deltaTime,
        snap: onGround && !jumps ? 5 : 0, // Stay on the floor down a slope.
    });

    player.setPosition(moved.x, moved.y);
    onGround = moved.ground !== null;
    if (onGround || (moved.top && speedY < 0)) speedY = 0;
});
```

[Echo Woods](examples/echo_woods/echo_woods.ts) is a puzzle platformer made this way. Hold **R** to go back in time, and what you did before plays again beside you as an echo. Its [rooms](examples/echo_woods/room.ts) are steps of a `Timeline`, where the doors change tiles of the map with `setTile()`, and the echo is one of the `boxes`, so you can stand on it.

### What stops at a tile

Give the tiles of the tileset a custom property named `collision` in Tiled. Tiles without it are only drawn.

| `collision` | What it does                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| `solid`     | Stops from every side.                                                                                     |
| `oneWay`    | Only stops what lands on its top. Pass `dropThrough: true` to `moveBox()` to fall through.                 |
| `slope`     | A floor between two heights, in the properties `left` and `right`: from 0 (bottom) to 1 (top) of the tile. |

A tile mirrored in Tiled mirrors its slope too. A slope that's turned or upside down is solid.

`moveBox()` returns the new position and what the box touched, and changes nothing itself. It doesn't pass through tiles at any speed. With the same input it gives the same result in every browser, so it works in the `step()` of a `Timeline` or a `Rollback`. Tiles don't send `collision` events.

Pass crates, lifts or other characters in `boxes`. Move the lowest one first. Give each moving box its new position and how far it moved vertically in `dy` (0 if it stayed at the same height). Leave out `dy` for a fixed box.

- A rising lift takes along what's stacked on it, and what waits at the top of a slope with a corner over it.
- To follow a lift down, give the rider enough `snap` to reach it. If the lift drops 10 pixels, use `snap: 10` while standing on it. Leave out `snap` when jumping.
- To carry the rider sideways, first call `moveBox()` for the rider with the lift's `dx` and `dy: 0`, then move the rider from that position. You can carry it down the same way with the lift's `dy` instead of using `snap`. Check that the rider's previous `ground` was the lift before carrying it.

Read a tile with `map.getTile()` and change it with `map.setTile()`, which shows in the next frame. Both take an integer column and line. For fractional coordinates or positions outside the map, `getTile()` returns `null` and `setTile()` throws a `RangeError`. Use `map.getTileAt()` for positions in pixels.

The custom properties of tiles, layers and objects are in their `properties`. An object's x/y is its center, like for an element.

### Limits

- Only orthogonal maps with a fixed size work. Set **Tile Layer Format** to CSV. Groups, image layers, templates and tilesets made of separate images aren't supported. `parseTiledMap()` throws an error that says what to change.
- A tileset in its own file has to be exported as JSON too. Pass it in `tileSets`, by the path the map has for it.
- Animated tiles and collision shapes from Tiled's editor are left out, and so are the parallax and the tint of a layer. Set `parallax` on the `TileLayer`.
- `moveBox()` throws an error for a layer with an offset. Leave it at 0 for the layers that stop things.
- Use finite numbers for box positions and sizes, `dx`, `dy` and `snap`. `moveBox()` throws a `RangeError` for `NaN` or infinity, and for a move of more than 500,000 tiles.
- `moveBox()` doesn't push a box out of a tile that it starts in. With its feet in the floor, it falls through.
- A box that walks off the high side of a slope with nothing behind it ends up partly inside of the slope, and can only leave it the other way.
- Polygons, polylines and ellipses only give their position and size. An object made from a tile has to be aligned at its bottom left, which is the default in Tiled.
- The edges of tiles are drawn on whole pixels, as Safari shows lines between them otherwise. A tile can be up to half a pixel away from an element in the same position.
- A layer only draws the tiles in view. Inside a container, scaled or rotated, it draws all of them, and Safari can show lines between them.

## Camera

```ts
const canvas = Game.getCanvas();
const camera = new Game.Camera({ width: canvas.width, height: canvas.height });
canvas.camera = camera;
camera.follow([player, rival], {
    damping: 7,
    fit: { minZoom: 1, maxZoom: 1.2, padding: 120 },
});
camera.shake({ intensity: 8, duration: 0.2 });
```

The canvas updates its camera after its children. Use world positions for targets. Follow one target with `camera.follow(player)` or return to manual positioning with `camera.follow(null)`. Set `camera.bounds` to a world rectangle to limit panning and shake. Set `camera.paused` to freeze the view. With a fixed timestep the view moves and zooms between steps along with the elements. Call `camera.resetInterpolation()` after an instant change of view.

The camera moves the drawing and lights. Collisions stay in world coordinates. Clicks and hover are converted automatically. Use `canvas.clientToWorld(x, y)` for pointer events or `camera.worldToScreen(x, y)` for labels. The background and the callback in `canvas.draw(callback)` stay in screen coordinates.

Give the scene depth with the `parallax` of the canvas' children:

```ts
mountains.parallax = 0.1; // far away: they hardly move
grass.parallax = 1.5; // in front of the world, which is at 1
score.parallax = 0; // stays in place on the screen
Game.addElement([mountains, player, grass, score]);
```

The layers line up while the camera is where it starts, centered on half the canvas' size without zoom. Zooming in moves the camera closer, so close layers grow faster than distant ones. A layer that fills the canvas at the start keeps covering it while the camera stays inside `bounds` of the same size. Only direct children of the canvas have a depth of their own, and what's inside a container moves with it. Collisions ignore it. For a floor that goes into the distance, a custom element can draw row by row with `camera.worldToScreen(x, y, parallax)`, as the [stage of Iron Clash](examples/iron_clash/stage.ts) does.

For a direct child whose bounds cover everything it draws, set `element.cullable = true` to skip offscreen rendering. Logic continues. Culling includes rectangle and text outlines and letters that extend beyond the text's layout box. This leaves the hit box unchanged. Leave culling off for effects or lights that extend beyond their collision shapes.

A container normally uses its visible children's bounds. If it overrides `draw()` or `drawElement()`, the camera keeps it visible unless it also provides `toAxisAligned()` bounds that cover the entire drawing.

Try [Culling](https://noobiept.github.io/game_engine/playground/#/examples/culling/culling.ts) in slow motion. The upper view skips offscreen objects and the lower one draws all of them. Watch the edges as the bars shrink, the arms rotate and the diamonds move inside containers. The pictures should match even between fixed steps. The counters show how many objects reached `drawElement()` in each view.

## Renderers

The game draws with the canvas' 2d context, unless `Game.init()` is given another renderer:

```ts
await Game.init({
    container: document.body,
    width: 800,
    height: 600,
    renderer: "auto", // WebGPU when the browser has it, the 2d context otherwise
});

Game.getCanvas().getRenderer().type; // "webgpu" or "2d"
```

- `"2d"` (the default) draws with the canvas' 2d context, in every browser.
- `"webgpu"` draws with [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API). `Game.init()` rejects if the device or canvas context is unavailable. A game already running keeps its canvas and renderer.
- `"auto"` tries WebGPU first. If setup fails, it tries the 2d context on a fresh canvas.

The elements look the same with both (the edges of the shapes differ by a few pixels). WebGPU draws the rectangles, circles and images of a frame together on the GPU, so it keeps up with many more elements: thousands of bullets, particles or tiles.

To compare them, run the examples (`pnpm run dev`) and pick the renderer at the top of the page. The `bullet_hell` example draws up to 50,000 bullets, with the time the logic and the drawing take.

The GPU has no fonts, so WebGPU draws a text with a 2d context, and keeps it on the GPU while it's drawn the same way (the same text and style, and the same scale and rotation): it's drawn again when it changes. A text that changes in every frame, like a timer, costs a bit more than with the 2d context, and one that doesn't change costs less. The same goes for `draw2D()` (see [Custom elements](#custom-elements)).

With WebGPU:

- The canvas must fit the device's texture limit in both dimensions. If it exceeds that limit, `Game.init()` falls back to Canvas 2D with `"auto"` or rejects with `"webgpu"`. On an existing WebGPU canvas, `updateDimensions()` throws a `RangeError` and preserves the old size.
- The canvas has no 2d context: `getHtmlCanvasElement().getContext("2d")` gives `null`. Draw on it through the renderer.
- An image from another site is drawn only if its server allows it ([CORS](https://developer.mozilla.org/en-US/docs/Web/HTML/CORS_enabled_image)), and the image asks for it (`image.crossOrigin = "anonymous"`, before its `src`). Otherwise it's skipped, with a warning. The 2d context draws it, but then the canvas can't be read.
- This also applies to images drawn inside `draw2D()`. If an image makes a shared texture unreadable, that texture's contents can disappear for one frame. The renderer then isolates custom drawings so a failed upload can't interrupt later frames.
- Paint a source canvas before passing it to `drawImage()`. WebGPU uploads it on its first draw in each frame and again if its size changes. Further paints at the same size appear in the next frame.
- The full image must fit the device's texture size limit, even for a small crop. WebGPU skips an oversized image and warns once per source. Other draws in the frame continue.
- If the device is lost, the engine requests a replacement and resumes drawing when it becomes available. If recovery fails, the active game receives one `webgpuerror` event with the original device's loss information. The simulation can continue even while the canvas stays blank. The next `Game.init()` with `"webgpu"` or `"auto"` tries again.

To offer a Canvas 2D restart, listen once during setup and show the choice outside the affected canvas. A new `Game.init()` replaces the canvas and detaches its children, so the game needs to add them again. A game with [scenes](#scenes) can start the level over instead, with `Game.setScene(new Level(1))`.

```ts
Game.addEventListener("webgpuerror", (info) => {
    Game.stopGameLoop();
    console.warn(info.message || info.reason);
    restartButton.hidden = false;
});
```

### Drawing a frame by hand

`canvas.getRenderer()` returns read-only information about the canvas (`type`, `lightCount`, and optional frame statistics). Each frame, the canvas gives its renderer to the elements' `drawElement()` methods. To draw a frame by hand, pass a synchronous callback to `canvas.draw()`. The canvas clears the previous frame, draws its visible children, runs the callback, then applies lighting and presents the result.

```ts
const overlay = new Game.Canvas({ width: 400, height: 400 });
Game.addCanvas(overlay);
overlay.updateOnLoop = false; // Keep the frame until we draw this canvas again.
overlay.draw((renderer) => {
    renderer.fillRect(10, 10, 100, 6, "seagreen");
    renderer.strokeCircle(100, 100, 50, "navy", 3);
    renderer.strokeCircle(100, 100, 50, "white", 1.5);
});
```

Both rings follow the same 50-pixel radius. The stroke extends half its width on either side, and scales with the circle. Omit the width for a one-pixel stroke.

Use the renderer only during the callback. For something that should appear on every update, use a [custom element](#custom-elements).

### Wrapping text

Set `maxWidth` on a `Game.Text` to wrap it in local pixels, before scaling. For example:

```ts
const label = new Game.Text({ text: "Ready to play?", maxWidth: 120 });
label.text = "准备好开始游戏了吗？";
label.maxWidth = 100;
```

The text keeps its explicit line breaks. The browser's `Intl.Segmenter` finds word boundaries even without spaces. Punctuation and symbols stay with the word or number next to them when they fit on a line, as in `$50`, `0:45` and `item(s)`. A line can end after the hyphen in `well-known`. Use a nonbreaking space to keep a value and its unit together, as in `"10\u00a0kg"`.

When a range like `$50-$60` or `20℃-30℃` is too wide, the line breaks after the hyphen if the first value and hyphen fit together. In `-10°C–-5°C`, the second minus sign stays with `5°C` when they fit. Paired dashes like `——` also stay together when they fit on a line. If `-$19.99` is too wide, the currency symbol stays with `19.99` when they fit.

A word wider than the line breaks between graphemes, so a single wide character or emoji can still stick out. Changing the font, text, limit or page language (`<html lang>`) updates the drawing and hit box together. Reading `label.text` gives the original string.

Omit `maxWidth`, or set it to zero or less, to break only at `\n`. Browsers without `Intl.Segmenter` also use only those explicit breaks.

### Outlined text

Set `strokeColor` to outline each line just before filling it. `strokeWidth` defaults to one pixel. With `fill: false`, the renderer draws only the outline, using `color` when `strokeColor` is omitted. A non-positive width turns off the stroke. The outline extends outside the text's layout and hit box. These options also work in `renderer.drawText()`.

```ts
Game.addElement(
    new Game.Text({
        x: 200,
        y: 120,
        text: "Wave complete\nScore 1200",
        textAlign: "center",
        fontSize: 28,
        color: "white",
        strokeColor: "#18293e",
        strokeWidth: 5,
    }),
);
```

### Frame statistics

Set `canvas.collectStats = true` to count work on that canvas starting with the next frame. After drawing, read `canvas.getRenderer().stats`. Each completed frame replaces the previous snapshot with a new read-only one. Counters start at zero each frame. The result is `null` before the first measured frame and after a frame with collection off (the default).

- `drawCalls` counts Canvas 2D paint operations or WebGPU draw commands after batching, including lighting. On Canvas 2D a `draw2D()` callback counts once. Commands inside a game's GPU render pass are outside the count.
- `textureUploads` counts successful WebGPU uploads of images, standalone rasters and changed atlas pages. Multiple drawings on one page can share an upload.
- `drawingCacheHits`, `drawingCacheMisses`, `textCacheHits` and `textCacheMisses` count WebGPU raster lookups for `Drawing2D` objects and text. Plain callbacks bypass the cache. Canvas 2D reports zero uploads and cache lookups.

### Additive blending

Set `blend: "add"` on an element to add its colors to what's behind it, like light. Use it for glows, flashes and trails. Black adds nothing, and colors stop at white. It also applies to a container's children.

```ts
const trail = sprite.clone();
trail.blend = "add";
trail.opacity = 0.4;
container.addChild(trail);
```

In a custom element, call `renderer.setBlend?.("add")` between `save()` and `restore()`. Both renderers draw the same over an opaque background, and WebGPU keeps additive elements in the same draw call as the rest. The canvas' lights still multiply the result, so an additive element stays dark in the dark. Give it a light too, or draw it on a canvas without an ambient light.

[Iron Clash](examples/iron_clash/arena.ts) uses it for the afterimages of a special move, the flash of a fighter who gets hit, and the reflections on the wet roof.

## Lights

Set `canvas.backgroundColor` to a CSS color to paint the whole canvas before its children. Lighting applies to the background too. With `null` (the default), unpainted pixels stay transparent on an unlit canvas and black on a lit one. You can pass `backgroundColor`, `ambientLight` and `collectStats` to `Game.init()` or `new Game.Canvas()`.

The canvas reads `canvas.ambientLight` at the start of each frame. A change made while drawing takes effect on the next frame. Custom elements can add lights with `renderer.drawLight()` and read the last frame's `renderer.lightCount`.

A canvas is lit once it has an ambient light, the light that reaches everything on it: what's drawn is multiplied by it, and by the lights (`Game.Light`) where they reach. Black is pitch dark but for the lights, and white leaves the colors as they are. Until a canvas has one (`null`, the default), its lights aren't drawn, and nothing changes.

```ts
const canvas = Game.getCanvas();

canvas.ambientLight = "#101018"; // almost dark

const torch = new Game.Light({
    radius: 150, // how far it reaches
    color: "#ff9a3c", // white by default
    intensity: 1, // how bright it is (1, the default, is its color at its center)
    falloff: 1.5, // how it fades towards its edge: 1 evenly, more sooner, less later (2 by default)
});

player.addChild(torch); // a container: the torch follows it
```

A light's settings are plain properties: change them while the game runs, or animate them with a tween (a torch that flickers, or runs out). Its `opacity` dims it, and a scale stretches it into an ellipse. It has no shape: it doesn't collide, nor gets the mouse events. The lights add up (and a color can't get brighter than white).

For the lights that come and go, two elements fade out and destroy themselves (they're updated with the game, so they pause with it):

```ts
// a hit: a light that fades out over 0.3 seconds, spreading to 1.5 times its radius
Game.addElement(
    new Game.Flash({
        x,
        y,
        radius: 40,
        color: "orange",
        intensity: 2,
        duration: 0.3,
        spread: 1.5,
    }),
);

// a burst of 20 sparks that fly out and fade, each one with a small light
Game.addElement(
    new Game.Sparks({
        x,
        y,
        count: 20,
        color: "#fff3d6",
        lightColor: "orange",
    }),
);
```

A `Sparks` element draws all of its sparks itself (they aren't elements), so a burst is cheap. Each spark flies in a random direction, from a third of its `distance` to all of it, and lasts from half of its `duration` to all of it. Its `random` option accepts a function such as `Math.random` (the default) or a generator from the utilities' `seededRandom(42)` for reproducible bursts.

A `Bitmap`, `Sprite` or `ScrollingBitmap` can carry a light. Pass `light` at construction or set it later. Offsets start at the center of the image or frame and use local pixels. For a right-facing car, this puts the center of a wide beam 11 pixels beyond the front bumper.

```ts
car.light = {
    radius: 24,
    color: "#ffe5a3",
    intensity: 0.95,
    offsetX: car.width / 2 + 11,
    scaleX: 1.6,
};
```

`offsetX` and `offsetY` default to zero. The light's `scaleX` and `scaleY` default to one and stretch the beam around its own center, leaving its offset and the image's collision shape unchanged. The beam follows the image's interpolated transform, opacity and visibility. Set `car.light = null` to switch it off. Removing the image also removes its light.

## Shockwaves

A `Game.Shockwave` is a ring that spreads out from its position and bends the picture where it passes, like glass. It weakens until it's gone, and then destroys itself.

```ts
Game.addElement(
    new Game.Shockwave({
        x,
        y,
        radius: 200, // how far it spreads
        thickness: 60, // how thick its ring is (60 by default)
        strength: 16, // how far it moves the picture at the start, in pixels (12 by default)
        duration: 0.5, // in seconds (0.5 by default)
    }),
);
```

A negative `strength` pulls the picture in. Keep it under about a third of the `thickness`, or the ring starts to show parts of the picture twice.

It bends everything on its canvas, lights included, and also what's added after it. Put what should stay still, like a score, on another canvas or in the page.

In a custom element, `renderer.drawShockwave?.(x, y, radius, thickness, strength)` draws a ring for one frame. Both built-in renderers support shockwaves and additive blending. Custom renderers can omit either method. WebGPU draws two more passes in a frame that has any, and nothing extra in the others. Canvas 2D draws the picture again from a copy, in thin rings, so each shockwave costs more there. They look the same to about a pixel.

[Iron Clash](examples/iron_clash/arena.ts) sends one out from special moves and knockouts. Its health bars are in the page, so they stay still.

To see how many lights a game draws, the renderer has the count of the last frame: `Game.getCanvas().getRenderer().lightCount`.

Where nothing is drawn is dark too, so a lit canvas isn't transparent: draw what shouldn't be lit (the score, a menu) on another canvas on top of it, or in the page.

Both renderers draw the lights the same way, on a light map the size of the canvas that the frame is multiplied by. WebGPU draws 5,000 lights in about 7 ms a frame. The 2d context draws each light as a radial gradient: it keeps up with about 1,000 of them, and takes about 90 ms a frame with 5,000. The `dungeon` example has a rogue with a torch (moved with the arrows, or WASD), flickering torches on the walls, and controls for the lights, and wisps (small lights that wander) to see how many lights each renderer keeps up with. The `gem_tower_defense` example is a tower defense at night, where the monsters are only seen where the gems light them, and every bolt, hit and spark is a light that comes and goes. Click two gems of the same grade to merge them for free on the second tile. Each color adds its effect once. For example, a red and blue gem together slow every monster hit by the splash.

In `ripple_garden`, tap the moonlit pond, drag across it, or press **Ripple** to reach the next closed flower. Each wave opens the lilies it reaches and sends out a burst of lit sparks. Turn on **Rain** to watch waves overlap. WebGPU refracts the pond floor and the moon’s reflection with a custom `Game.GPUDrawing`. Its Canvas 2D fallback draws the wave crests over the same pond. The flowers, sparks, and lights work with either renderer.

## Particle emitters

```ts
const embers = new Game.ParticleEmitter({
    x: 180,
    y: 260,
    rate: 24,
    capacity: 100,
    gravity: -30,
    random: Game.seededRandom(7),
    create: (random) => ({
        vx: random() * 60 - 30,
        vy: -40,
        lifetime: 1 + random(),
        color: "orange",
    }),
});
Game.addElement(embers);
embers.burst(20);
```

Each emitter draws all its particles in local coordinates. Set `rate = 0` to stop new births while live particles finish, or call `clear()` to remove them immediately. The default drawing is a fading circle. Supply `drawParticle(renderer, particle)` for other shapes. Iron Clash uses the last tenth of a raindrop's lifetime to draw a splash. A parent container's pause and time scale apply to the entire effect.

To burst at several points without moving live particles, keep the emitter in place and pass a factory for each burst. It replaces `create` for that call only. All bursts share the emitter's capacity and random stream.

```ts
embers.burst(8, (random) => ({ x: -25, vy: -60 * random(), color: "red" }));
embers.burst(8, (random) => ({ x: 25, vy: -60 * random(), color: "gold" }));
```

[Snake](examples/snake/food.ts) uses one emitter for all the apples. Each burst starts where the snake took a bite. A separate random generator keeps the next apple in the same place even if the player turns off the effects with reduced motion.

## Custom elements

Pass `logicEnabled: true` to the constructor of a custom element that overrides `logic(deltaTime)`. Use `element.logicEnabled` to toggle updates later. Static shapes default to off. Containers and effects default to on. Sprite playback and automatic scrolling control this flag when they start and stop.

An element draws itself in `drawElement()`, with the canvas' renderer. To draw something of your own, extend an element and draw with the renderer in its coordinate system, centered on the element's position: it has rectangles, circles, images, text and lights, and `save()`/`restore()`, `translate()`, `scale()`, `rotate()` and `multiplyOpacity()` like the canvas' 2d context.

```ts
class Coin extends Game.Circle {
    override drawElement(renderer: Game.Renderer) {
        renderer.save();
        this._applyTransform(renderer); // the element's opacity, position, scale and rotation

        renderer.fillCircle(0, 0, this.radius, "gold");
        renderer.fillRect(-2, -6, 4, 12, "darkgoldenrod");

        renderer.restore();
    }
}
```

For what the renderer doesn't draw (paths, gradients, shadows), `draw2D()` gives the 2d context, to draw in a box around the element. What's outside the box is cut off, so make it big enough:

```ts
renderer.draw2D(-size, -size, size * 2, size * 2, (ctx) => {
    ctx.beginPath();
    // ...the star's points
    ctx.fill();
});
```

The context starts with the current opacity in `globalAlpha`. It applies to each paint operation, including overlapping fills. WebGPU copies a function's output to the GPU in each frame. For a drawing that changes infrequently, use `Game.Drawing2D`. WebGPU reuses it until the box, scale or opacity changes, or until you call `redraw()`. The `custom_element` example draws its stars this way:

```ts
class Star extends Game.Circle {
    protected _drawing = new Game.Drawing2D((ctx) => this._drawStar(ctx));

    setColors(fillColor: string, strokeColor: string) {
        this.fill_color = fillColor;
        this.stroke_color = strokeColor;
        this._drawing.redraw(); // what it draws changed
    }

    override drawElement(renderer: Game.Renderer) {
        const size = this.outer_radius + 2; // the outline is 2 pixels wide

        renderer.save();
        this._applyTransform(renderer);
        renderer.draw2D(-size, -size, size * 2, size * 2, this._drawing);
        renderer.restore();
    }
}
```

### Rendering on the GPU yourself

The engine stays 2D, but a game can render something on the GPU itself, with its own pipelines: a 3D background (a starfield, a planet, terrain), or an effect with its own shaders. Extend `Game.GPUDrawing`, and draw it with `drawGPU()` in a box around the element:

```ts
class Planet extends Game.GPUDrawing {
    protected _pipeline: GPURenderPipeline | null = null;

    // create the pipelines and buffers: called before it's first rendered, and again if the device is replaced
    override setUp(device: GPUDevice) {
        this._pipeline = device.createRenderPipeline({
            // ...
            fragment: {
                module,
                entryPoint: "main",
                targets: [{ format: "rgba8unorm" }],
            },
        });
    }

    // render on the target: a texture of the size the box covers on the canvas
    override render(
        device: GPUDevice,
        encoder: GPUCommandEncoder,
        target: Game.GPUDrawingTarget,
    ) {
        const pass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: target.view,
                    clearValue: [0, 0, 0, 0],
                    loadOp: "clear",
                    storeOp: "store",
                },
            ],
        });
        // ...
        pass.end();
    }

    // drawn instead with the 2d context (nothing by default)
    override fallback(
        renderer: Game.Renderer,
        x: number,
        y: number,
        width: number,
        height: number,
    ) {
        renderer.fillCircle(
            x + width / 2,
            y + height / 2,
            width / 2,
            "steelblue",
        );
    }
}

class PlanetElement extends Game.Rectangle {
    readonly planet = new Planet();

    override drawElement(renderer: Game.Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        renderer.drawGPU(
            -this._half_width,
            -this._half_height,
            this._width,
            this._height,
            this.planet,
        );
        renderer.restore();
    }
}
```

With WebGPU, the drawing renders on its texture before the frame is drawn, with render passes of its own (with a depth buffer, more samples per pixel, a camera: whatever it needs). Then the texture is drawn in the box like an image, in the order of the elements, and with their position, scale, rotation, opacity and lights. Its colors are premultiplied by their alpha, like the canvas' (what's transparent is `[0, 0, 0, 0]`). The engine adds no 3D math or model loading: that's the game's code, or a library's.

- It's rendered in each frame it's drawn in. For one that doesn't change, set its `animated` to `false`: it's rendered once, and again when its `redraw()` is called (or it's drawn at another size).
- When the device is lost and replaced, everything made with it is gone: `setUp()` is called again with the new one.
- If `setUp()` or `render()` throws, the drawing is left out of the frame, which is still drawn, and the error is thrown after it.

The 2d context can't draw what's rendered on the GPU, so it calls the drawing's `fallback()`, which draws it with the renderer. The `bullet_hell` example has a 3D starfield behind the bullets, with a planet that turns, and its fallback draws a part of the stars, and the planet as a circle.

## Accessibility and translation

### Reduced motion

Read `Game.prefersReducedMotion()` even before initialization. It returns `false` if media queries are unavailable. The `reducedmotionchange` event supplies the new boolean value, even while the game is paused.

```ts
let showDebris = !Game.prefersReducedMotion();
Game.addEventListener("reducedmotionchange", (reduce) => {
    showDebris = !reduce;
});
```

[Orbit Guard](examples/orbit_guard/scene.ts) hides the beam flash and moving debris while keeping the reticle, damage indicators and combat simulation. For optional transitions see [Tweens](#tweens).

### Messages

A `Game.Message` shows text, elements and buttons over the game until `clear()` or its `timeout`. It leaves the focus and the game's controls alone, and announces its text to screen readers.

For something the player has to answer, pass `modal: true`. The message opens as a dialog that focuses its first available button and blocks the rest of the page, including the game's keys, gamepads and pointers. It has the same place as any other message, but a CSS `transform` that scales the game doesn't scale it. The message body names the dialog by default. Supply a short `label` for a form or table.

```ts
const close = new Game.Html.Button({
    value: "Continue",
    callback: () => message.clear(),
});
const message = new Game.Message({
    container: Game.getCanvasContainer(),
    body: "Shield restored",
    background: true,
    modal: true,
    closeOnEscape: true,
    buttons: close,
});
```

By default, Escape leaves a modal message open so the player can still choose an action such as Restart. With `closeOnEscape: true`, Escape clears the message and returns focus to the opener without running a button callback. A key or tap that opens the message doesn't press its button. Opening a dialog leaves the game loop running.

A form in the message body can use `method="dialog"` to clear the message on submission, even with Escape disabled. The message stays open if validation fails or a handler cancels the submission. To submit from code, use `form.requestSubmit()` so the browser fires the `submit` event.

A gamepad can't press the buttons of a dialog. Leave out `modal` when the game reads the answer from its own controls.

### Controls and translations

The HTML helpers (`Game.Html`) work from the keyboard and with screen readers:

- The buttons are `<button>` elements: the player can go to them with Tab and click them with Enter and Space, and screen readers announce them. An inactive element (`setActive(false)`) is disabled.
- The `preText` names a control for screen readers, so give one to a `Boolean` (a switch), a `MultipleOptions` (a group of buttons, the selected one pressed) and the inputs of a `Range` and a `Text`.
- To preview a slider while dragging, use `Range` with `onInput: (slider, value) => preview(value)`. The label shows the live value. When the player commits the change, `getValue()` updates and `onChange` runs. See `dungeon` for an example.
- To show numbers in the player's language, pass a `format` function to `Range` or `Value`, e.g. `format: new Intl.NumberFormat("de", { minimumFractionDigits: 2 }).format` to show `1.5` as `1,50`. The slider uses the same text for screen readers. `getValue()` and the callbacks still give you numbers. A slider counts steps from `min`, so with `min: 0.5` and `step: 1` the values are 0.5, 1.5, 2.5 and so on. If you set a value outside the range, the label and `getValue()` follow the position the browser allows.
- `Game.Keyboard` leaves Enter and Space to a button that the player went to with Tab (but not to one that was clicked), and the keys that go to a dialog to it. Take the focus away from a button that starts the game (hide the menu, or call its `blur()`), or they keep clicking it.
- The colors of the CSS are easy to read on its backgrounds (a contrast of 4.5:1 at least), the selected option isn't told apart by its color only, and the buttons are at least 24px tall.

What's on the canvas is up to the game. Screen readers can't tell what's drawn on it, so name the game with a `label` (the canvas is an image named after it), and tell them what happens with `announce()` from `@drk4/utilities` (see [Install](#install)), which they read out without showing it:

```ts
import { announce } from "@drk4/utilities";

await Game.init({
    container: document.body,
    width: 400,
    height: 400,
    label: "Minesweeper board",
});

announce("You won, in 52 seconds!");
```

Let the players change the keys as well (`controls.setKeys()`, in an options screen), and show the keys of each action (`controls.getKeys()`).

For a game in other languages:

- The texts of `Game.Html` are the game's, except 'On' and 'Off' of `Boolean`: translate them with `Game.Html.Boolean.texts` (for all the buttons), or a button's `onText` and `offText`.
- `Game.Html.Text` works with input methods (for Chinese or Japanese): the Enter that picks a word doesn't call its callback.
- The CSS uses the start and end sides (not left and right), so it works in a right-to-left language (a page with `dir="rtl"`, in Arabic or Hebrew).
- The keys of `Game.Keyboard` stay in place with any keyboard layout (see [Input and events](#input-and-events)).

## Testing

A game can be tested with a test runner like [Vitest](https://vitest.dev/), in a browser-like environment ([jsdom](https://github.com/jsdom/jsdom)), with the helpers of `@drk4/game-engine/testing` (they aren't in the main entry, so they aren't in the game's bundle):

- `stubCanvasContext()` gives the canvas a 2d context that does nothing (jsdom doesn't draw).
- `stubAnimationFrames()` keeps the game loop from running by itself, so the game is updated with `Game.step(deltaTime)`.
- `advanceFrame(seconds)` simulates a display frame while the loop is stopped. It uses the same frame limit, delta time clamp, time scale, fixed steps and interpolation as the running loop. `Game.step(seconds)` always runs one full update.
- `RecordingRenderer` draws nothing, but records what an element draws with it (`element.draw(renderer)`), to check it.
- `resetGame()` leaves the engine as if it was just loaded, so a test doesn't affect the next one: the game is taken out of the page, and its game loop callbacks, tweens, held keys and preloaded files are removed.

```ts
import * as Game from "@drk4/game-engine";
import {
    advanceFrame,
    resetGame,
    stubCanvasContext,
} from "@drk4/game-engine/testing";
import { afterEach, beforeEach, expect, test } from "vitest";

beforeEach(async function () {
    stubCanvasContext();
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        startPaused: true,
    });
});

afterEach(function () {
    resetGame();
});

test.each([30, 60, 144])("a car spawns after two seconds at %i Hz", (hz) => {
    Game.setFixedTimestep(1 / 20);
    startLevel(1);

    // Two seconds of display frames give 40 logic steps.
    for (let a = 0; a < 2 * hz; a++) {
        advanceFrame(1 / hz);
    }

    expect(countCars()).toBe(1);
});
```

With the loop stopped, `Game.step(seconds)` runs game and scene callbacks, then tweens, element logic and collisions. It finishes pending removals, clears the update's input and applies pending scene changes before drawing. If `Game.step(0.1)` finishes a 100 ms tween, a scene callback can observe that completion on `Game.step(0)`. The second call still runs a full update and draw without advancing the clock.

### Reproducible randomness

Use `Game.seededRandom(42)` for one generator, or `const random = new Game.RandomStreams(42)` for several. Each name returns its own generator, so `random.get("sparks").next()` leaves `random.get("cpu")` unchanged. Omit the seed to pick one at startup. Save `random.seed` to repeat a session from the beginning, or use a generator's `getState()` and `setState()` to restore its sequence.

To save all the streams at once, use `const snapshot = random.getState()`. Later, `random.setState(snapshot)` restores those streams and resets any created since the snapshot. You can keep using existing generator references.

Iron Clash accepts a numeric `seed` query parameter on its runner page and exposes the chosen value in `#iron-clash`'s `data-seed`. Use the same inputs on the same simulation steps to repeat CPU decisions.

## Documentation

The [documentation site](https://noobiept.github.io/game_engine/) covers the [engine](https://noobiept.github.io/game_engine/modules/Game.html) and its [testing helpers](https://noobiept.github.io/game_engine/modules/testing.html). Try the [examples](https://noobiept.github.io/game_engine/playground/) or browse their [source code](https://github.com/noobiept/game_engine/tree/master/examples).

To work on the engine, use the Node.js and pnpm versions in `.tool-versions` and run `pnpm install --frozen-lockfile`. The build uses TypeScript 7 (`tsc`). TypeDoc still uses the TypeScript 6 API. The build runs `pnpm run test:types` to check both public entry points with both compilers.

- Run `pnpm run dev` to work on the examples locally.
- Run `pnpm run docs` to generate the API reference from the README and TypeScript comments.
- Run `pnpm run site` to build the full site, then `pnpm exec vite preview --outDir build/docs` to preview it. The generated files in `build/docs/` are ignored by Git.

## Release

1. Run the checks (`pnpm run format:check`, `pnpm run typecheck:all`, `pnpm run lint`, `pnpm test`, `pnpm run test:browser`, `pnpm run build`, `pnpm run test:input`, `pnpm run site` and `pnpm run test:site`), and try the examples (`pnpm run dev`) in the different browsers. Install the browsers once with `pnpm exec playwright install --only-shell chromium firefox webkit`. The browser tests run in all three, and compare Canvas 2D with WebGPU in Chromium, and in WebKit on a Mac. The input tests use the built package in all three. Turn off any VPN first: it can stop Firefox and WebKit from connecting to themselves, and the tests of the online play are skipped then.
2. Update the version in `package.json` and set the version and release date in `CHANGELOG.md`, then commit the source changes.
3. Tag the commit and push it (`git tag vX.Y.Z` and `git push origin master vX.Y.Z`).
4. The `release` workflow stages the package on npm (with provenance), then approve it on [npmjs.com](https://www.npmjs.com/package/@drk4/game-engine) to publish it.
5. The [Documentation workflow](https://github.com/noobiept/game_engine/actions/workflows/docs.yml) deploys the API reference and examples for that tag to GitHub Pages. You can also run it manually from Actions.
6. Before announcing it, check that it installs: npm can list a new version a minute before its files can be downloaded.

## License

[MIT](https://github.com/noobiept/game_engine/blob/master/license.txt)
