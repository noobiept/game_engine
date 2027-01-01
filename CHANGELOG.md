# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Releases before `3.0.0` are not tracked here. To update a game from v3 or v4,
see the [migration guide](MIGRATION.md). From v2, go through the **Breaking**
entries of 3.0.0 first.

## [Unreleased]

## [5.5.0] - 2027-01-01

Give each scene its own controls and clock, wrap text to fit a label, and
cancel a game when the player leaves the page. Try steering Snake with a swipe
or a gamepad and pausing the round to see the clock stop. Most games made for
5.4 need no changes. If you subclass engine classes or use `Scene.listen()`
with a canvas, check the [migration guide](MIGRATION.md).

### Added

- Pass an `AbortSignal` to `Game.init()` to cancel startup or release the current game when its host leaves the page. A later successful initialization takes ownership. Pass `sound: false` to skip audio setup.
- Call `Sound.init(signal)` before `Game.init()` to give the page's audio context its own lifetime.
- Read `Keyboard.getReleases()` and `Input.getReleases()` for every release in order, including repeated actions in one update. Pass `releaseOnDisconnect: false` to ignore releases caused by disconnecting a gamepad.
- Use `Scene.createInput()` for controls that clear on pause and resume and are destroyed on exit. Read `Scene.elapsedMilliseconds` for game time spent in the scene while unpaused.
- Check `Tween.active` to wait for a particular tween. Use `reducedMotion: "hold"` to keep its timing and omit intermediate motion when the player requests reduced motion.
- Give `ParticleEmitter.burst()` a factory to set the position, color and other properties of particles in a single burst.
- Set `Rectangle.cornerRadius` to round a rectangle's corners.
- `Game.Text` can wrap translated text at a `maxWidth`, including words in languages written without spaces. Signs, currency symbols and units stay with their numbers when they fit on a line.

### Changed

- `Scene.listen()` checks literal pointer event names on an engine canvas and infers `PointerData` for the callback, including when the name comes from a `string[]`. Custom event dispatchers still accept arbitrary event names.
- In Snake, steer with a swipe or a gamepad as well as the keyboard. The round clock stops when you pause. Eating an apple sets off a burst of particles unless you prefer reduced motion.
- In 2048, release a direction on the D-pad to slide the blocks. Both 2048 and Snake use rounded rectangles.
- Build the engine with Node.js 26.15.1, pnpm 12.31.0 and TypeScript 7.1.2. The package declarations are checked with both TypeScript 6 and 7.
- Lint and format the code with Oxlint and Oxfmt instead of ESLint and Prettier.

### Fixed

- Reading `prefersReducedMotion()` after a page change could prevent Chromium from delivering `reducedmotionchange` to the game.
- `Input.clear()` now discards pending releases for that input even when several controls share keyboard or gamepad bindings.
- Gamepad buttons held across a scene without controls no longer generate stray presses or releases. A new press counts as soon as the next scene creates its controls, even before its first update.
- When `Game.init()` replaces a game, a `pause` handler can no longer override `startPaused` and a `mouseout` handler can no longer leave hover tracking on the old canvas.
- If a `Tween.call()` callback throws, the tween stops before the error reaches the caller. It used to stay active indefinitely.
- When a `Tween.call()` callback adds a step to its own tween and starts it again, the new step plays. It used to be skipped.
- Removing a tween from a property setter stops the remaining writes and callbacks.
- With fixed updates, reduced-motion tweens now show the final position and zoom of a camera, or the final transform and opacity of an element, as soon as the tween step finishes. Other properties still interpolate.
- Ending a drag after hitting a wall in Snake leaves the game-over screen open until the next press.
- A particle factory that triggers another burst on the same emitter can no longer exceed its capacity.
- With Canvas 2D, a circle outline that's wider than the circle could have a hole in the middle, depending on the browser. It's now filled, as with WebGPU.
- Text could be measured, and drawn with WebGPU, in a different font than the one Canvas 2D uses for the page's language (`lang`). It happened in Safari with the default `monospace` font, and in every browser on a page in Japanese. Changing `lang` now updates wrapping and hit boxes too.
- Enter and Space now click a button that the player went to with Option + Tab, even when the game uses those keys. In Safari, Tab alone skips buttons by default.
- In WebKit browsers on Linux, a modal message in a game with a CSS `zoom` had the wrong size and place.

## [5.4.0] - 2026-12-30

Make games out of screens with scenes, and levels out of tiles with maps from
the Tiled editor. The new Echo Woods example uses both. Snake now has a start,
a pause and an end, and four more examples start over with a new scene. Games
made for 5.3 keep working. If yours sets a slider to a value that it can't
have, or uses a `Grid` or an `ElementGrid`, check the
[migration guide](MIGRATION.md).

### Added

- Split a game into screens with `Game.Scene` and `Game.setScene()`. A scene removes its elements, callbacks and listeners when the game goes to another one. `paused` stops everything but the listeners, so a key can resume it.
- Load maps made in the Tiled editor with `Game.parseTiledMap()`, or make a `Game.TileMap` in code. Read and change its tiles, and find its objects by type.
- Draw a layer of a map with `Game.TileLayer`. It only draws the tiles in view of the camera. Prepare the tileset's image once with `Game.prepareTileSet()`, which keeps lines from showing between the tiles.
- Move characters through a map with `Game.moveBox()`: solid tiles, one-way platforms, slopes, and moving boxes to stand on. It works in the steps of a `Timeline` or a `Rollback`.
- Play Echo Woods, a new example with five puzzle rooms. Go back in time, and work together with an echo of what you did before.
- Pass a `format` function to `Html.Range` and `Html.Value` to display numbers in the player's language or add units.

### Changed

- When you set an `Html.Range` to a value outside its range or between two steps, `getValue()` returns the value the slider reached. Its label keeps the decimals of the minimum, where the steps start, and ignores small rounding errors such as the one in `0.1 + 0.2`. If the minimum still needs more than 10 decimals (`-Math.PI`), the step sets the precision. The label no longer shows `-0.0` for zero.
- In the 2048 example, swipe or use the arrow keys or WASD. The board shows the score and respects the player's reduced motion setting.
- Minesweeper fits the board to the screen. Turn on Flag mode to place or remove a flag with a tap.

### Fixed

- An error while one element is destroyed no longer keeps the rest of its container from being destroyed. If a collision algorithm throws in `remove()`, the game finishes removing the other elements destroyed in the same update before reporting the error.
- When a collision algorithm throws in `remove()`, `removeChild()` and `removeAllChildren()` of a container still take out all of the children. After `removeAllChildren()`, the others used to go on colliding without being drawn.
- When an element of a list can't be added to a container, the container's size includes the ones added before it.
- `Game.init()` replaces the previous game even when taking that down fails, and reports the error with `reportError()`. Before, the old game could stay on the page, frozen.
- After an error in an update, the next one no longer sees the same key press again.
- When your own collision algorithm throws an error in `add()`, the element is taken out of the canvas or the container again. If another `Game.init()` had taken it off the canvas, its scene still pauses and destroys it.
- `Grid` rejects fractional coordinates and `NaN` before moving anything, and `isInGrid()` returns `false` for them. Placing an element again in an `ElementGrid` frees its old cell in that grid and stops a slide that was still running.
- In 2048, blocks merge in pairs from the edge you're moving toward. A blocked move leaves the board alone, and the game ends as soon as there are no moves left.
- Closing Minesweeper's high scores leaves the board untouched. Flagged squares stay covered when clicked or when a neighboring blank opens up.

## [5.3.0] - 2026-12-24

In the new Orbit Guard example, steer with one finger and aim with another.
Each weapon uses a different collision query, and you can adjust the music
and sound effects separately. Games that use the built-in controls and
elements keep working as they did in 5.2. If you subclass `Canvas` or
`Movement`, check the [migration guide](MIGRATION.md).

### Added

- Enable `pointerEvents` in `Game.init()` for mouse, pen and multi-touch controls on canvases and elements. Each drag has its own capture and cancellation.
- Find the first contact between two moving shapes with `CollisionDetection.sweep()`. The Swept Collisions example shows how to count piercing hits in travel order.
- Find the nearest hit with `CollisionDetection.raycast()`, all hits along a path with `sweepAll()`, or targets inside a blast with `queryArea()`. Pass `fromEnd: true` to a sweep after both bodies have moved.
- Pass `{ respectFilters: true }` to `overlaps()` or `sweep()` to apply the collision categories and masks.
- Set horizontal and vertical speeds in pixels per second with `Movement.moveVelocity()`. Use `faceDirection: false` to aim independently of the direction of travel.
- Set independent music and effects volumes with `Sound.setGroupGain()`. Use `Sound.play(buffer, { group })` for samples and `Sound.connectMedia()` for streaming tracks.
- Read `Game.prefersReducedMotion()`, listen for `reducedmotionchange` and opt decorative tweens into `reducedMotion: "skip"` while preserving waits and callbacks.
- Show the player's keyboard labels with `Keyboard.loadLayout()` and `Keyboard.getKeyLabel()`. Translate special keys or supply custom names by code.
- Open a message that needs an answer with `modal: true`. It focuses a dialog, cancels active drags and blocks the rest of the page until it's cleared. Set `label` to name it or `closeOnEscape: true` to allow keyboard dismissal. Other messages announce their text without taking focus.
- Set `requireFreshPress: true` on `Keyboard` or `Input` to ignore held keys and repeats after blur, loop resume or `Input.clear()`.
- Pass `startPaused: true` to `Game.init()` to start with the game loop stopped. Simulate elapsed display frames, including fixed steps and interpolation, with `advanceFrame(seconds)` from `@drk4/game-engine/testing`.
- Listen for `webgpuerror` when the engine cannot replace a lost GPU device.

### Fixed

- A control that stops `keyup` propagation no longer leaves a key held. Releases missing a physical code can also match the key reported on press.
- `Sound.setGlobalGain()` rejects empty strings and invalid numbers without changing the volume. It still accepts a slider's value or a checkbox's checked state.
- A WebGPU replacement that arrives already lost now counts as a failed recovery.
- Calling `Game.init()` again starts the new game without step time left over from the previous one.

## [5.2.0] - 2026-12-22

Games can go back in time, run in slow motion and be played over a network
without a server (`Game.Timeline`, `Game.Rollback`, `Game.Peer`). There's a
camera with depth, support for gamepads, particles, glows and shockwaves, and
sprites with timed poses. Iron Clash, a new fighting game in the examples, uses
all of it. Games for 5.1 work as they are. See the
[migration guide](MIGRATION.md) for custom renderers and elements.

### Added

- Play a fast game over a network with `Rollback`: each side goes on with a guess of what the other player does, and
  corrects it when their input arrives.
- Connect the browsers of two players directly with `Peer`. They send each other a short code instead of using a server.
- Rewind, replay or branch off a fixed-step simulation with `Timeline`. It copies inputs and replays changes
  recorded with `capture()`. `Clock`, `InputBuffer` and
  `RandomStreams` can save and restore their state with `getState()` and `setState()`.
- Run the whole game in slow motion with `Game.setTimeScale()`. At zero the game keeps drawing and skips logic updates.
- Scale child updates with `Container.timeScale` and briefly freeze a simulation with `Clock`.
- Create reproducible, independent random streams for simulation and effects.
- Bind the buttons and sticks of gamepads to actions, next to the keys (`jump: ["Space", "GamepadA"]`). `Input` also has
  `getStick()`, `vibrate()` and `usesGamepad`. Use the `gamepad` option to listen to a single one, or to none of them.
  Change it when a player joins with the gamepad in `lastGamepad`.
- Add `Input` to share actions between keyboard and on-screen controls.
- Buffer and consume recent actions with `Input` or a standalone `InputBuffer`.
- Add a canvas camera with group framing, zoom, bounds, shake, optional culling and pointer conversion.
  The view moves and zooms smoothly between fixed steps. Use `camera.resetInterpolation()` for sudden changes.
  The Culling example compares the same scene with and without offscreen culling as shapes move, turn and scale.
- Give the scene depth with `element.parallax`: how much the camera's moves and zoom affect a child of the canvas.
  Clicks and hover follow it. `camera.worldToScreen()`, `screenToWorld()`, `isVisible()` and `canvas.clientToWorld()`
  accept it too.
- Draw glows, flashes and trails with `blend: "add"` on any element, or `renderer.setBlend?.("add")` in a custom one.
- Bend the picture with `Shockwave`, a ring that spreads out from an explosion or a heavy hit, or with
  `renderer.drawShockwave?.(x, y, radius, thickness, strength)` in a custom element.
- Emit continuous or burst particles with a configurable cap, gravity and per-particle drawing.
  With a fixed timestep, they move smoothly between the steps.
- Bitmap lights accept local `offsetX` and `offsetY` and independent `scaleX`
  and `scaleY`. A sprite can carry a stretched beam without a second tween.
- Sprites support timed poses, frame events, reverse playback and seeking.
- Play a sound faster and higher, or slower and lower, with the `rate` option of `Game.Sound.play()` and
  `SoundInstance.rate`, and let it come from the left or the right with `pan`.
- `overlapsPixels()` checks cached image frames and custom `MaskedElement`
  poses at native size, including translated and horizontally mirrored
  containers. Existing collision checks and events are unchanged.
- Inspect collision polygons, axis-aligned bounds and origins with `canvas.debug`.
- `Element.deltaX` and `deltaY` report local movement during the current
  logic step in variable, fixed and manual updates. `resetInterpolation()`
  clears both when an element teleports.
- Enable custom element updates with the public `logicEnabled` option and property. The old `_has_logic` flag remains available.
- Iron Clash is a fighting example with two animated fighters, crouching,
  directional blocking, sweeps, combos and character-specific special moves.
  Play with the keyboard, on-screen buttons or a gamepad, against the CPU or
  another person: on the same keyboard, or with gamepads that join at any time.
  Play online by sending a friend an invite link, without a server for the game.
  Press M for training settings or / for the controls and move list. Training
  offers an idle opponent, four CPU difficulties, visible hitboxes, a list of your key presses and timed rounds.
  A jump or an attack that's pressed a bit too early starts once the current move ends.
  Blocking briefly holds the defender, strong attacks are easier to punish, and the
  CPU learns to block an attack you repeat. A knockout rewinds and shows the last
  attack again in slow motion. In training, rewind with Z or freeze with F.
  Lanterns light the rooftop, which dims for special moves and their afterimages.
  The Master CPU plays its moves ahead in a copy of the fight, and learns how you answer them.
  Special moves and knockouts send a shockwave through the picture.
  The stage has depth: the city stays far behind while the gate and the wet floor move with the camera.
  A block sounds like one, heavier when it still costs health, and repeated hits vary in pitch.
  A drum announces each timed round, and a gong starts the fight.
  Hits are heard from the side of the screen where they land.
- The Dungeon example uses an experimental velocity helper for gradual
  braking and animates the rogue based on actual movement.

### Changed

- Setting an element's position to the one it already has no longer refreshes its shape and its children's.

### Fixed

- The playground gives the keys to the example right away, without a click on it first.

## [5.1.0] - 2026-12-15

### Added

- `renderer.strokeCircle(x, y, radius, color, lineWidth)` centers the outline
  on the radius. It supports fractional widths and defaults to one pixel.
  WebGPU batches rings with other shapes. `RecordingRenderer` records them.
- `Text` and `renderer.drawText()` accept `strokeColor` and `strokeWidth`.
  Each line can have both an outline and a fill. `fill: false` still draws
  only the outline.
- `canvas.clientToCanvas(clientX, clientY)` converts pointer positions with
  the same offset and CSS scaling as click and hover events.
- `container.paused` skips child updates without accumulating time. Drawing,
  input, collision checks and separately scheduled tweens continue.
- `canvas.backgroundColor` fills the canvas before its children and lighting.
  `Game.init()` also accepts the canvas options, including `ambientLight`.
- `Bitmap`, `Sprite` and `ScrollingBitmap` accept an optional centered `light`
  that follows the image's transform, visibility and opacity.
- Set `canvas.collectStats = true` to read draw calls, WebGPU uploads and
  cache hits and misses from `canvas.getRenderer().stats` after each frame.
  See the [migration guide](MIGRATION.md) for custom renderer implementations.

### Fixed

- On Canvas 2D, `strokeRect()` now restores the previous stroke width and
  color. A thick rectangle outline could also thicken outlined text and
  affect custom `draw2D()` calls in the same frame.
- `Sparks.clone()` copies the original burst and restarts it without
  consuming random numbers.

## [5.0.0] - 2026-12-15

The elements draw through a renderer instead of the canvas' 2d context, and
the game can draw with WebGPU (`Game.init({ renderer: "webgpu" })`, or
`"auto"`), which keeps up with many more elements and lights. A game can light
its canvases (`Game.Light`, `Game.Flash`, `Game.Sparks`), and render on the
GPU itself (`Game.GPUDrawing`). The collision detection is faster with many
elements, and compares them where they're drawn. Custom elements change how
they draw, and `Game.init()` has to be awaited: see the
[migration guide](MIGRATION.md).

### Changed

- **Breaking**: the elements draw themselves with a renderer
  (`Game.Renderer`) supplied by the canvas instead of the
  canvas' 2d context. `drawElement()`, `draw()` and `_applyTransform()` take
  it. It fills and outlines rectangles, fills circles, draws images (or a part
  of them), text and lights (`drawLight()`), and has `save()`, `restore()`, `translate()`, `scale()`,
  `rotate()` and `multiplyOpacity()` for the coordinate system and the
  opacity. For the rest (paths, gradients), `draw2D()` gives the 2d context,
  to draw in a box (what's outside it is cut off), and `drawGPU()` draws what
  the game renders on the GPU itself.
- **Breaking**: use `canvas.draw(renderer => ...)` for manual drawing after
  the children. `Canvas.getCanvasContext()` is gone. `getRenderer()` returns
  read-only `RendererInfo` with the renderer type and the last frame's light count.
- **Breaking**: the declarations require TypeScript 6 with DOM types, including
  for Canvas 2D. JavaScript games need no compiler.
- **Breaking**: subclasses that declare fields for `category`, `collidesWith`,
  `scaleX`, `scaleY`, `vertices`, `textAlign` or `textBaseline` should initialize
  them in the constructor so the new accessors run.
- **Breaking**: internal loop and reset helpers are no longer exported. Tests
  can use `resetGame()` from `@drk4/game-engine/testing`.
- **Breaking**: `Game.init()` returns a promise, and sets up the game once it
  resolves (never right away), so wait for it before adding elements. It
  keeps the previous game if the renderer or canvas context can't be set up.
  If calls overlap, the last call sets up the game and earlier calls reject.
- **Breaking**: the collision detection compares the elements where the logic
  moved them (where they're drawn), instead of where they were at the start of
  the update. An element that the logic moves into another one, or adds on
  top of it, collides in that update (it waited for the next one).
- **Breaking**: the vertices of an element (its shape for the collision
  detection and the mouse events) are calculated on demand and cached until
  the next update or a change in geometry. The stored `element.vertices` can
  be out of date or `null`.
  `getVertices()` calculates them first. The game loop no longer calls
  `Canvas.updateVertices()`.
- **Breaking**: `updateVertices()` takes the transform of the element's
  container (a `Transform.Matrix`, like the 2d context's: `Transform.IDENTITY`
  by default), instead of the position, scale and rotation of its containers,
  which couldn't describe a shape that a container slants. `Game.Transform`
  has `compose()` and `apply()`, to put a custom shape's points where they're
  drawn.
- Faster with many elements: the collision detection only compares the
  elements that can collide (one of them collides with the other's category),
  so the bullets that hit the ships aren't compared with each other.
  `SpatialPartition` keeps the elements of each `category` and `collidesWith`
  in a grid of their own, and compares two of them from the cells of the
  smaller one. A circle's shape takes no `Math.cos()`/`Math.sin()` for each of
  its 16 points. With 50,000 bullets, an update took 55 ms before drawing; it
  takes about 6 ms with `SpatialPartition`, also when the bullets collide with
  the ships.
- Changing an element's `category` or `collidesWith` calls the collision
  algorithm's `update()` (they're accessors now), like changing its position
  does, so a custom algorithm can keep track of them.
- Faster to add and destroy many elements: a container measures its size
  (`width`, `height`, `left`, etc.) when it's read after children were added
  or removed, instead of going through all its children each time one is, and
  the elements destroyed in an update leave their container or canvas
  together at its end, instead of a search of its children for each one.
  `Weapon` keeps its bullets in a `Set` (`_bullets`). With 50,000 bullets
  leaving the screen and fired again (the `bullet_hell` example), an update
  took 3.3 seconds before drawing; it takes about 14 ms. A container's size
  covers where its children are when it's read (it was where they were when
  the last one was added or removed).
- The `tween_override` example lets you interrupt a four-second slide with
  a half-second move. Replay it to compare which squares keep pulsing and
  which one returns to its original slide.
- Spatial Partition highlights the cells tested for collisions. Pause the
  scene and compare the number of checks with `CheckAll`. Transformed
  Collisions and Mouse Move show contact and pointer events on the page.
- Game of Life starts with a blinker and lets you edit cells, load a glider
  or step through generations. Bullets, Clone and Multiple Canvas have a
  Replay button.
- Updated the development tools to Node.js 26.15.0, pnpm 12.29.0, Vite
  8.4.2, Vitest 5.1.2 and Playwright 1.66.0. TypeScript stays on 6.0.3 for
  compatibility with TypeDoc and typescript-eslint.

### Added

- A WebGPU renderer: `Game.init()`'s `renderer` option is `"2d"` (the
  default), `"webgpu"` (which rejects when the browser doesn't have WebGPU) or
  `"auto"` (WebGPU when the browser has it, the 2d context otherwise). It draws
  the rectangles, circles and images of a frame together on the GPU, with 4x
  multisampling for smooth edges. It draws the texts and `draw2D()` with a 2d
  context, and copies them to the GPU together (to an atlas of textures, once
  in each frame), where the texts are kept while they're drawn the same way.
  When the GPU device is lost, it asks for a new one, and goes on drawing with
  it. If recovery fails, the next WebGPU request retries. With `"auto"`,
  setup falls back to a fresh 2d canvas even when context creation fails.
- `Drawing2D`, a drawing with the 2d context for `Renderer.draw2D()` (instead
  of a function). WebGPU reuses the drawing until the box, scale or opacity
  changes or `redraw()` is called. Both renderers apply opacity to each paint.
  The `custom_element` example draws its stars with it, and changes a star's
  colors when it's clicked.
- `Renderer.type` (`"2d"` or `"webgpu"`): which renderer draws a canvas.
- `GPUDrawing`, what a game renders on the GPU itself, with its own pipelines
  (a 3D background, or an effect with its own shaders), drawn with
  `Renderer.drawGPU()` in a box. With WebGPU, it renders on a texture of the
  size the box covers on the canvas (`setUp()` creates what it renders with,
  again when the device is replaced, and `render()` encodes its render passes
  with the device, an encoder and the target, which are submitted before the
  frame's), and the texture is drawn in the box like an image, with the element's
  position, scale, rotation, opacity and lights. It's rendered in each frame
  it's drawn in, or, when it isn't `animated`, until its `redraw()` is called.
  The 2d context calls its `fallback()` instead. The `bullet_hell` example has
  a 3D starfield behind the bullets, with a planet that turns (and a switch to
  take it away).
- Lights: `Game.Light`, a round light (a `radius`, `color`, `intensity` and
  `falloff`, plain properties to change or tween), and `Canvas.ambientLight`,
  the light that reaches everything on a canvas (`null` by default: its lights
  aren't drawn, and nothing changes). Once a canvas has one, what's drawn is
  multiplied by it, and by the lights where they reach, and the canvas isn't
  transparent anymore. The canvas starts each frame with its ambient light.
  Custom elements add lights to the light map with `Renderer.drawLight()`.
  WebGPU can draw thousands of lights on the GPU. The 2d context draws
  a radial gradient for each light. The `dungeon` example has a rogue that carries a torch,
  flickering torches on the walls, controls for the lights, and wisps (lights
  that wander), up to 5,000 of them.
- `Game.Flash`, a light that fades out over its `duration` (spreading out with
  a `spread` above 1, with an `ease`), and `Game.Sparks`, a burst of sparks
  that fly out from its position and fade, each one with a small light (its
  `count`, `color`, `lightColor`, `size`, `distance`, `duration`, `light` and
  `intensity`, and a `random` generator for the same sparks from the same
  seed). Both destroy themselves once they fade, and pause with the game. One
  `Sparks` element draws all of its sparks, so a burst is cheap.
- `Renderer.lightCount` reports how many lights the last frame drew. Dungeon,
  Gem Tower Defense and Ripple Garden show it alongside the renderer and FPS
  in menus that keep the controls in place as the numbers change.
- `Game.Html.Range` accepts `onInput(slider, value)` to preview a value while
  dragging. `getValue()` and `onChange` still use the committed value. Dungeon
  uses the live preview for its lighting controls and has a Reset button.
- In `ripple_garden`, tap or drag on the pond or turn on rain. Ripples open
  the lilies and release sparks. A `Game.GPUDrawing` refracts the moon’s
  reflection and the pond floor on WebGPU. The Canvas 2D fallback draws
  the same waves, lights and flowers without refraction.
- The `gem_tower_defense` example: a tower defense at night, where the
  monsters are only seen where the gems light them. Two gems of the same
  grade merge into a stronger gem on the second tile. It keeps each distinct
  effect from both gems (red hits the monsters
  around its target, blue slows them, green poisons them, and yellow jumps
  from one to the next). Every bolt, hit, spark and chain is a light that
  comes and goes (`Flash` and `Sparks`), so a busy wave has hundreds of them:
  change the sparks per hit to compare the renderers.
- The playground opens Ripple Garden by default. The sidebar groups the
  examples under Games & Showcases and Feature Examples.
- The examples page has a switch for the renderer (the 2D canvas, WebGPU or
  auto), and shows which one draws the example, or why it didn't start. The
  `bullet_hell` example fires up to 50,000 bullets, and shows the time the
  logic and the drawing take, to compare them.
- `RecordingRenderer` in `@drk4/game-engine/testing`: a renderer that draws
  nothing, but records what's drawn with it, to check how an element draws
  itself. Its `type` is `"2d"`, or the one it's given.

### Fixed

- Changing or disabling the fixed timestep during an update finishes the
  current frame. Very short steps no longer repeat after time runs out.
- Clicks and hover hit the right elements when CSS scales a canvas. The
  Minesweeper and Tower Defense examples also account for scaling.
- Destroying a child immediately removes its shape from its container's
  collisions, even before the end of the update.
- WebGPU checks the canvas size against the device limit. An oversized
  canvas falls back to Canvas 2D with `"auto"`. An explicit WebGPU request
  rejects and keeps the previous game.
- WebGPU draws translucent rectangle outlines without double-painting
  overlaps and handles negative and zero dimensions.
- `stubCanvasContext()` supports stepping a lit scene in tests.
- After a chain of dialogs closes, Enter and Space still go to the game
  if the player clicked the button that opened the first dialog.
- WebGPU recovers when a cross-origin image in `draw2D()` makes an atlas
  page unreadable. Subsequent frames isolate custom drawings.
- `SpatialPartition` tracks the bounds of offset custom polygons, including
  those inside transformed containers.
- The Gem Tower Defense countdown keeps the controls in place on narrow
  screens when a wave starts.
- TypeScript projects using `NodeNext` or `Node16` can resolve the declarations
  for `@drk4/game-engine` and `@drk4/game-engine/testing`. Relative imports in
  the declarations now include the file extension.
- **Breaking**: a `Text` is measured with its own font, and again when its
  `fontSize` or `fontFamily` changes. It was measured with the canvas' default
  font (`10px sans-serif`), so its width, and the area of its mouse events and
  collisions, were smaller than the text that's drawn.
- **Breaking**: an element scaled differently in x and y, and turned, is
  drawn stretched along its own sides, like its shape (for the collisions and
  the mouse events) is. It was turned first and then scaled, so it was drawn
  stretched along the canvas' sides, and slanted. A flipped element (a
  negative scale) turns the same way as the others when its rotation goes up
  (clockwise): it turned the other way.
- The shapes of the elements in containers are where they're drawn: a turned
  element in a container scaled differently in x and y is slanted (its shape
  was a rectangle), and an element in a container in a turned container is
  in its place (the inner container's position wasn't turned).
- **Breaking**: a `Text`'s box (the area of its mouse events and collisions,
  and its `left`, `top`, `right`, `bottom` and `getBoundingBox()`) is where
  it's drawn. It was centered on its position, but a text is drawn from its
  position after its `textAlign` and `textBaseline` (to the right of it and
  below it by default), so the box covered a quarter of the text, and an empty
  area above it and to its left. The box goes across the text from its
  alignment, and down from its baseline, as tall as its font (whatever the
  letters) for each line, instead of its `fontSize`. It scales and turns
  around the position, as the text is drawn. Changing its `textBaseline`
  measures it again. A container's size covers its children's boxes.
- `"start"` and `"end"` follow the page's direction (`document.dir`) in both
  renderers: WebGPU drew `"start"` on the left on a right-to-left page.
- `SpatialPartition` uses the center of a collider on the canvas, including
  parent transforms and text alignment. Hit testing also follows changes
  made while the loop is paused.
- A `Text` can be created before `Game.init()` (it measured itself with the
  game's canvas).
- The `grid` example tracks clicks after a resize. In `tween`, the
  `backOut` and `elasticOut` squares stay visible as they pass the endpoints.

## [4.5.0] - 2026-12-08

The engine is on `@drk4/utilities` v9, and uses what it brings: the usual ease
functions for the tweens, `circleBox()`, positions from a seed, and the
utilities' `Preload` (which loads more formats). And a start on accessibility
and translation: `Game.Html`'s buttons work with the keyboard and screen
readers, the canvas has a label, `Game.Keyboard` leaves the keys of a dialog or
a focused button to it, and the texts and the layout can follow the player's
language.

### Added

- `Tween.Ease` has the usual ease functions, the `Easing` of `@drk4/utilities`
  v9: the `sine`, `quad`, `cubic`, `quart`, `quint`, `expo` and `circ` ones
  (`quadOut`, `cubicInOut`, and so on), and the `back`, `elastic` and `bounce`
  ones (`backOut` and `elasticOut` go past the end value on the way), each in
  an `In`, `Out` and `InOut` version. The `tween` example races some of them.
  `quadraticIn` is now `quadIn` (the old name still works, but is deprecated).
- `CollisionDetection.circleBox()`, the collision between a circle and an
  axis-aligned box (given by its top-left corner and size, like
  `getBoundingBox()` gives it), from `@drk4/utilities` v9. `boxBox()`,
  `circleCircle()`, `circlePoint()` and `pointBox()` are the utilities'
  functions now as well (they were copies of them).
- `Canvas.getRandomPosition()`, `Grid.getRandomPosition()` and
  `Grid.getRandomEmptyPosition()` take a generator from the utilities'
  `seededRandom()`, for the same positions from the same seed (a level made
  from a seed, or a replay).
- `Html.Boolean` takes its own texts (`onText` and `offText`, instead of 'On'
  and 'Off'), and `Html.Boolean.texts` changes them for all the buttons, to
  translate them.
- `Game.init()` takes a `label`, what the game is ('Minesweeper board'), for
  screen readers: the canvas is an image named after it (`role="img"`). They
  can't tell what's drawn on a canvas, so they leave out one without a label. A
  `Canvas` takes a `label` as well.
- `Game.Preload` loads more formats: gif, webp, avif, svg, bmp and ico images,
  and oga, opus, wav, m4a, aac, flac and weba audio files (the ones the
  utilities' `Preload` loads, see `Preload.EXTENSIONS`).

### Changed

- `@drk4/utilities` is updated to v9 (9.1.0, see its
  [changelog](https://github.com/noobiept/utilities/blob/master/CHANGELOG.md)).
  The engine has its own copy of what it uses, so a game that imports the
  utilities as well can update them separately (section 8 of the
  [migration guide](MIGRATION.md) has the changes games are most likely to
  notice).
- `Game.Preload` loads the files with the utilities' `Preload` (it was a copy of
  an older one), and keeps its API. What a game can notice:
    - `loadManifest()` settles once its own files are done, with only them
      (it waited for every file that was loading, and had all of them), so
      awaiting the last call no longer waits for the files of the others:
      await each one whose files the game needs. The `complete` event still
      has every file, and it comes after an empty manifest as well.
    - The getters of the object return its files with `saveGlobal` as well
      (they returned `undefined`), and its `getJson()` returns `undefined` for
      a file that isn't json, like the other typed getters do for theirs
      (`Game.Preload.getJson()` still returns any file saved with that id).
    - A json file with just `null` in it loads (it failed, since the browser
      gives `null` for invalid json as well).
    - A path that isn't a valid url throws before any file is loaded, like a
      file of an unknown type (`loadManifest()` threw after the files before
      it started loading).
    - `timeout` is read-only (it's given to the constructor). The protected
      methods and properties are gone (a class that extends `Preload` could
      use them), and `Preload.RESPONSE_TYPE` is deprecated (the engine doesn't
      use it anymore).
- `HighScore.init()` no longer warns when the storage can't be read (it starts
  with no scores, as before). Adding a score that can't be saved still warns.
- `Game.Html`'s buttons are `<button>` elements (they were `<span>`s, which only
  a mouse could click): the player can go to them with Tab and click them with
  Enter and Space, and screen readers announce them. So are the options of
  `MultipleOptions`, and the selected one is pressed (`aria-pressed`) and
  underlined (red and green look alike to some players). `Boolean` is a switch
  (`role="switch"`), and the `preText` names it for screen readers, like it
  names the group of `MultipleOptions` and the inputs of `Range` and `Text`. An
  inactive element (`setActive(false)`) is disabled, and the button of a `Text`
  is inactive with it (it looked active). The buttons look like the text they
  were, at least 24px tall, and the colors are easier to read: the green on
  black, and the blue and the red (of the selected option) on the light
  background of a `Message`. A game's CSS that styles their `span` can style
  the `button` instead.

### Fixed

- An element with an `opacity` below `0` was drawn fully opaque: the canvas
  ignores a `globalAlpha` outside of 0 to 1 (it keeps the one it had), so a
  fade-out with an ease function that goes past the end value (like `backOut`)
  flashed before it ended. An opacity below `0` is drawn as `0` now, and one
  above `1` as `1`.
- `HighScore.clear()` threw where the browser blocks the storage. It warns
  instead now (and still clears the scores), like adding a score does.
- `Game.Keyboard` kept the bound keys from working in a dialog: Enter and Space
  didn't click its buttons, Escape didn't close it, and the game got them as
  well. The utilities' `Dialog` moves the focus to its buttons since v9. The
  keys that go to a `<dialog>` are left to it now, and so are all the keys while
  a modal one is open.
- `Game.Keyboard` kept a bound Enter or Space from clicking a button that the
  player went to with the keyboard (Tab), so a game's menu couldn't be used from
  the keyboard. They click it now (and Enter follows a link), but not a button
  that was clicked: it keeps the focus, and the game still gets them (also when
  the focus comes back to it from another window, or from a dialog).
- `Html.Text` called its callback on the Enter that picks a word in an input
  method (for Chinese or Japanese, for example), before the player was done
  typing. It's called when Enter is pressed now (it was when released), but not
  while composing a word, nor on the auto-repeat of a held Enter. That Enter
  does nothing else, so it doesn't click a button that the callback moves the
  focus to.
- In a right-to-left language (a page with `dir="rtl"`, in Arabic or Hebrew),
  the space after a `preText` was on the wrong side, and the buttons of a
  `Message` weren't at the end of their line. The engine's CSS uses the start
  and end sides now, instead of left and right.
- An audio file that can't be decoded was reported twice: in the `error` event
  of `Game.Preload`, and as an unhandled promise rejection (an
  `Uncaught (in promise) EncodingError` in the console). `Sound.decodeAudio()`
  uses the promise of the browser's `decodeAudioData()` now, instead of its
  callbacks.

## [4.4.0] - 2026-11-21

Improvements from updating two more games (`cross_roads` on v4.3, and
`2048_game` from v2): tweens that don't jump when a new one starts on the same
property (and `override: "properties"`), timers that fire on the exact step
with a fixed timestep, helpers to test a game (`@drk4/game-engine/testing`),
the keyboard presses in order, getters for the files a game can't run without,
and sounds that start on the first interaction with the page.

### Added

- `@drk4/game-engine/testing`, with helpers to test a game in jsdom:
  `stubCanvasContext()`, `stubAnimationFrames()` (the game is updated with
  `Game.step()`), and `resetGame()`, which leaves the engine as if it was just
  loaded, so a test doesn't affect the next one (no game loop callbacks, tweens,
  event listeners, held keys or preloaded files are left). It's a separate
  entry, so it isn't in a game's bundle (its types are found with TypeScript's
  `moduleResolution` `node` as well, through `typesVersions`).
- `Keyboard.getPresses()`, the actions pressed since the last update, in order
  and once per press, for games where every press is an action (a move in a
  turn-based game): `wasPressed()` can't tell the order of the presses within
  one update, or a key pressed twice.
- `override: "properties"` for `Tween`, which only takes the properties the
  tween animates out of the element's other tweens, when the step that animates
  them starts (they keep animating the rest, and their `.call()` steps still
  run), instead of
  removing them like `override: true`. A move started on each key press takes
  over from the previous move, while a fade-in on the same element keeps going.
  `ElementGrid.move()` uses it, and `Tween.removeProperties(element,
  properties)` does the same for an element moved somewhere at once (an
  `ElementGrid.move()` without a duration stops a move that is still running).
- `Tween.start()` returns the tween, so it can be kept in one statement
  (`const slide = new Tween(block).to({ x: 100 }, 0.1).start()`) and removed
  later.
- `requireImage()`, `requireAudio()`, `requireJson<T>()` and `requireText()` on
  `Preload` (and on `Game.Preload`, for `saveGlobal`), for the files a game
  can't run without: they return the file (not `undefined`, so it can be given
  to a `Bitmap` or `Sprite` as is), or throw an error naming the id.

### Changed

- The sounds played before the player interacted with the page (browsers keep
  the audio suspended until then) start on the first key press, click or
  touch, so a game doesn't need a listener of its own to start its music.
- The migration guide covers games already on an earlier v4 (what each version
  makes unnecessary), pnpm 12 adding the `minimumReleaseAgeExclude` entries by
  itself, and a release that can't be downloaded for a minute. From updating a
  game from v2: where a game on v2 starts, a modal `Dialog` taking the focus,
  when to keep the utilities' `Timer` for a time score (a turn-based puzzle),
  and a tween started on each input.
- The package is built in three files: `game_engine.js` (the main entry),
  `testing.js`, and `engine.js` (the engine's code, which both use, so the
  testing helpers reset the engine that the game uses).

### Fixed

- When two tweens set the same property at once (a new move started while the
  previous one runs), the older one's value was the one drawn: the element
  reached the old target, then jumped back and went on with the newer tween.
  The tweens are updated from the oldest to the newest now, so the newest one's
  value stays (this also fixes `ElementGrid.move()` called again mid-move).
- The examples in the documentation of `Preload` and in the README's "Loading
  assets" didn't compile (an image that can be `undefined` given to a
  `Bitmap`, and a `return` outside of a function), and the ones of `Bitmap`,
  `Sprite`, `ScrollingBitmap` and `Sound` used `get()` (`any`).
- With a fixed timestep, a timer of a whole number of steps took one more step,
  for some intervals (adding up steps of `1 / 60` gives a rounding error: a
  `Cooldown` of 0.5 seconds was ready after 31 steps, and "every 2 seconds"
  was 121 steps). The timers compare their time with a tiny tolerance now: the
  `Cooldown`, game loop callbacks with a `delay`, `Game.Timeout`, sprite
  animations, scrolling bitmaps, weapon fire intervals and tween steps.

## [4.3.0] - 2026-11-17

Improvements from updating a third game to v4: a fixed update rate (with smooth
drawing at any refresh rate), keyboard controls with named actions, sounds that
pause while the page is hidden, game time for timeouts and measured times,
safer loading, tweens that stop as soon as their element is destroyed, and a
few conveniences (`overlaps()`, `Game.step()`, positioning by the edges).

### Added

- `Game.setFixedTimestep()`, to run the game logic at a fixed rate (the
  callbacks, tweens, `logic()` and collisions always get the same `deltaTime`,
  as many times as the time that passed calls for), while drawing on every
  animation frame. The elements are drawn between the last two steps (their
  position, rotation, scale and opacity), so they move smoothly on displays
  that refresh faster than the steps. `resetInterpolation()` draws an element
  that was moved to a new place at once right there, and `getFixedTimestep()`
  tells the current one. Custom elements can use `_applyTransform()` in their
  `drawElement()` to be drawn between the steps too.
- `element.overlaps(other)`, which tells if two elements overlap right now
  (with their current positions, and of the containers they're in), for a game
  that checks it in its own logic instead of waiting for the `collision` event.
  It uses the same shapes as the collision detection, but not the categories.
- `Game.Keyboard`, for keyboard controls: the game names its actions and binds
  keys to them (`new Game.Keyboard({ left: ["ArrowLeft", "KeyA"] })`), then asks
  `isHeld("left")`, `wasPressed()` or `wasReleased()`. The action names are
  checked by TypeScript, the keys are `KeyboardEvent.code` values (the same with
  any layout or `Shift`), a quick tap between two updates isn't lost,
  auto-repeat is ignored, the keys are let go when the window loses the focus
  or the loop pauses, keys typed in form fields are ignored, and the bound keys
  don't scroll the page (the browser's shortcuts, with ctrl, cmd or alt held,
  keep working). `setKeys()` changes the keys of an action.
- `Game.Timeout` and `Game.Stopwatch`, which count game time (they run on the
  game loop, so they pause with it): a timeout with the methods of the
  utilities' `Timeout` (in seconds), and a stopwatch to measure a time that is
  shown or scored.
- `Preload.loadManifest()` returns a promise, which rejects with a
  `PreloadError` when a file that isn't `optional` fails to load (manifest
  entries take an `optional` flag). An `await` that isn't caught makes a
  missing file an error, instead of a game that starts without it.
- `getImage()`, `getAudio()`, `getJson<T>()` and `getText()` on `Preload` (and
  on `Game.Preload`, for `saveGlobal`), which return `undefined` for a file that
  wasn't loaded (or is of another type), so TypeScript makes the game check.
- `Game.Sound.setPauseWhenHidden()`.
- `Game.step(deltaTime)`, to update the game by hand while the loop is stopped
  (for tests of a game's timing).
- Setters for `left` and `top`, and `right`/`bottom` (getters and setters), to
  position an element by its edges.
- A `destroyOnEnd` option for `Sprite.play()`, which destroys the sprite once a
  non-looping animation ends.

### Changed

- The sounds pause while the page is hidden (like the game loop): `Sound`
  suspends its audio context then, and doesn't resume it for a sound that
  starts while the page is hidden. They kept playing in background tabs.
  `Game.Sound.setPauseWhenHidden(false)` keeps them playing. They don't pause
  for `stopGameLoop()` (the `pause`/`resume` events are for that).
- `destroy()` stops the element's tweens right away, instead of at the end of
  the frame, so a tween's `.call()` no longer runs for an element destroyed
  earlier in that frame.
- `Sound.play()` returns `null` for something that isn't an audio buffer (like
  a file that failed to load), instead of a `SoundInstance` that throws later.
- A `Cooldown` keeps the time past an interval of `0`, and doesn't count an
  interval that just started (`{ ready: false }`, or `restart()`) as waiting
  in its first update. A timer with a first delay of `0` (then
  `restart(interval)`) was one update late on every use.
- The migration guide covers more: games that compile without errors, timeouts
  and measured times, the sounds, tweens restarted on every update, timers with
  a first delay, how much faster the repeating timers are than in v3, and the
  leftover `minimumReleaseAgeExclude` entries.

### Fixed

- The `Game.addEventListener()` example called `music.suspend()`, which
  `SoundInstance` doesn't have (it's `pause()`).

## [4.2.0] - 2026-11-15

Improvements from updating a second game to v4 (one that wraps the engine's
elements instead of extending them): game loop events, typed `Preload` events,
random intervals with `Cooldown`, and a more complete migration guide.

### Added

- `Game.addEventListener()` and `Game.removeEventListener()`, with the `pause`
  and `resume` events of the game loop (dispatched when the page is hidden or
  visible again, and for `stopGameLoop()`/`startGameLoop()`), to stop what runs
  outside of the loop with the game (a timer in the page, music, timeouts).
- `Cooldown.restart(nextInterval)`, for intervals that change each time (a
  random spawn time). It keeps the time past the interval that ended, which
  setting `interval` before `restart()` didn't.
- The `PreloadCompleteData` and `PreloadEvents` types.

### Changed

- `Preload.addEventListener()` and `removeEventListener()` are typed: the event
  name has to be one of `Preload`'s, and the listener gets that event's data
  (it was `any`). A wrong event name, or a wrong property of the data (like
  `failed_ids` instead of `failedIds`), no longer compiles.
- The `setFps()` documentation and the 4.0.0 entry below say what v3's
  `setFps()` actually did (it ran well below the set rate, for example about 40
  updates per second for `setFps(60)` on a 60Hz display), and that the time
  between updates varies when the rate doesn't divide the display's refresh
  rate.
- The migration guide covers more: installing the latest 4.x, games that wrap
  the engine's elements, games that called `setFps()`, steps that happen once
  per timer, translating counters to a `Cooldown`, `Game.Preload`'s
  `failedIds`, the utilities' `Timer`, and testing with automation tools.

## [4.1.0] - 2026-11-15

Improvements from updating a game to v4: a way to destroy a container's
children, a cooldown timer for game code, and a v3 to v4
[migration guide](MIGRATION.md).

### Added

- `Container.destroyAllChildren()`, which destroys all the children but keeps
  the container (for a layer that sets the drawing order, for example).
- `Game.Cooldown`, a timer for an action that can only happen once per
  interval (an attack, a spawn, health regeneration). It keeps the time past
  the interval like the engine's own timers do, so the rate doesn't depend on
  the display, and doesn't build up time while it waits to be used.
- A [migration guide](MIGRATION.md) for updating a game from v3 to v4
  (included in the npm package).

### Changed

- `getAllChildren()` (of `Container` and `Canvas`) is typed as returning a
  `readonly Element[]`, since it's the container's own list. Code that changes
  it, or passes it to a function that takes an `Element[]`, has to copy it
  first (with `slice()`), which TypeScript now reports.
- `Weapon` uses a `Cooldown` for its fire interval (the protected `_is_ready`
  and `_fire_count` are replaced by `_cooldown`). `fireInterval` throws a
  `RangeError` for a value that isn't a number `>= 0`, and changing it applies
  to the current interval, also when the weapon is ready (it uses the time
  since the last shot).
- The engine is type checked with `noImplicitOverride` (as are the examples),
  which the README now recommends for games: when a new version renames a
  method, the compiler reports the game's overrides of it.
- The `setFps()` documentation says that `setFps(30)` gets close to v3's
  timing.
- The 4.0.0 entry for the container size fix is moved to **Changed** and
  marked as **Breaking**, since it changes how existing games behave.
- The `tower_defense` example destroys the level's elements when restarting
  (it detached them), and its towers and creeps destroy their weapon and
  movement.

### Fixed

- Passing a container's own `getAllChildren()` to its `removeChild()`, to
  another container's `addChild()`, or to `Game.removeElement()`, skipped every
  other element (the list changed while it was gone through).

## [4.0.0] - 2026-11-15

A major release with a pass of bug fixes and a few API changes for clarity:
`remove()` is now `destroy()`, `removeChild()` detaches an element (so it can
be added again), and `@drk4/utilities` is imported directly instead of through
`Game.Utilities`. Many of the fixes change how existing games behave, so check
the **Breaking** entries when updating.

### Changed

- **Breaking**: clearer removal of elements, in line with PixiJS. `remove()`
  is renamed `destroy()` (and `isRemoved()` is `isDestroyed()`), which
  **destroys** an element: it stops colliding right away, and at the end of the
  frame it's taken out of its container/canvas and its tweens are stopped
  (destroying a container destroys its children). `removeChild()`,
  `removeAllChildren()` and `Game.removeElement()` **detach** an element right
  away: it's no longer drawn, updated or considered in the collision detection,
  and it can be added again later. `removeAllChildren()` used to destroy the
  children, `Game.removeElement()` now also detaches elements that are in a
  container, and `Container.removeChild()` returns whether an element was
  detached.
- **Breaking**: `Weapon.remove()` and `Movement.remove()` are renamed
  `destroy()`, and the `Bullet` event `remove` is renamed `destroy`.
- **Breaking**: elements only take part in the collision detection while
  they're in a canvas (directly or through containers), instead of from the
  moment they're created. Elements can now be created before `Game.init()`.
- **Breaking**: adding an element that is already in a container/canvas moves
  it (it used to end up in both). Adding a destroyed element, or a container to
  itself or to one of its children, throws.
- **Breaking**: by default the game loop updates on every animation frame (at
  the display's refresh rate), instead of trying to run at 35 fps, which
  actually ran at 30 on a 60Hz display. `setFps()` limits it, and now keeps to
  the set rate. It used to run well below it: it skipped every animation frame
  that came less than `1000 / fps` milliseconds (in whole milliseconds) after
  the last update, so on a 60Hz display `setFps(60)` ran at about 40 updates
  per second and `setFps(30)` at 20. A game that called `setFps(60)` updates
  50% more often in v4. `setFps(Infinity)` removes the limit, and `setFps()`
  throws a `RangeError` for a value that isn't a positive number.
- **Breaking**: `deltaTime` is limited to `0.25` seconds, so a long pause
  doesn't move the elements a big distance at once (see `setMaxDeltaTime()`).
- **Breaking**: repeating timers keep the time past their interval instead of
  dropping it, so they no longer run slower than set: game loop callbacks with
  a `delay`, sprite animations (which advance several frames when several
  intervals passed), weapon fire intervals, and scrolling bitmaps. Tween steps
  pass the time left over to the next step. A game loop callback is called at
  most once per update.
- **Breaking**: an element that is destroyed or detached during the logic
  isn't updated for the rest of that frame, and a destroyed element doesn't
  collide with anything else in that frame (both elements of a collision still
  get the event).
- **Breaking**: `Circle` collides (and gets the mouse events) as a circle (a
  16-sided polygon), instead of as its bounding square.
- **Breaking**: a container's `width`/`height` (`calculateDimensions()`)
  covers its children correctly. It treated each child's `x`/`y` as its
  top-left corner (it's the center), so the size was off whenever the children
  weren't all at the same position (a container with a 10×10 sprite and a
  health bar above it measured 15×17 instead of 10×13). Check the game logic
  that uses a container's size (hit radiuses, range checks, health bars).
- **Breaking**: `Preload` dispatches the `error` event for every file that
  fails (error statuses, invalid json, files that can't be decoded), with
  `{ id, event?, status?, error? }`. Any 2xx status, `304` and `0` (`file://`)
  count as loaded, and the type is taken from the file name ignoring the case
  and the url's query/hash. The protected `_on_error()` and `_on_progress()`
  methods take different arguments.
- **Breaking**: `HighScore.add()` throws before `init()` is called, ignores
  values that aren't finite numbers, and returns whether the score is in the
  list. `HighScore.get()` is typed as possibly `undefined`, and `init()` throws
  when `maxScoresSaved` isn't a positive integer.
- **Breaking**: the `container` of the `Html` elements (and the `element` of
  `Html.Value`) is always set: it was typed as possibly `null`, since `clear()`
  set it to `null`. `clear()` now takes it out of the page, and the new
  `isCleared()` tells if it was called.
- **Breaking**: `Grid` and `PathFinding.breadthFirstSearch()` throw a
  `RangeError` for invalid arguments (columns/lines that aren't positive
  integers, a destination outside the map).
- **Breaking**: `SpatialPartition` throws a `RangeError` when `partitions`
  isn't a positive integer, or the canvas dimensions aren't positive numbers.
- **Breaking**: `removeFromGameLoop()` removes the callback every time it was
  added.
- **Breaking**: `EventDispatcher` calls the listeners in the order they were
  added (it used to call them in reverse order), like the DOM and
  `@drk4/utilities` do.
- **Breaking**: `@drk4/utilities` is no longer re-exported as
  `Game.Utilities`. To use it, install `@drk4/utilities` and import it
  directly. It's updated to v8, which has breaking changes of its own (for
  example `Dialog` titles and bodies given as strings are set as plain text
  instead of HTML), see its
  [changelog](https://github.com/noobiept/utilities/blob/master/CHANGELOG.md).
- `Game.init()` can be called again, which replaces the previous game.
- `disableMouseMoveEvents()` dispatches `mouseout` to the elements that were
  under the mouse.
- Releases are now published to npm from CI, with
  [provenance](https://docs.npmjs.com/generating-provenance-statements).
- Updated the runtimes (Node 26, pnpm 12) and the development dependencies to
  their latest versions (TypeScript stays on v6, since the tooling doesn't
  support v7 yet).

### Added

- `Game.setMaxDeltaTime()` and `Game.isGameLoopRunning()`.
- `isCleared()` on the `Html` elements.
- A `timeout` option for `Preload` (in seconds), and the `PreloadErrorData`
  type for its `error` event.

### Fixed

- Detached elements stayed in the collision detection, as invisible colliders
  at their last position.
- Removing an element that wasn't in the collision detection (removed twice,
  or after a new `Game.init()`) took another element out of it.
- A destroyed element came back to the spatial partition when it moved (its
  tweens kept moving it).
- Moving or removing elements from a collision listener made the spatial
  partition skip or repeat collisions, and could make `CheckAll` throw.
- An element with a `NaN` position crashed the spatial partition.
- `Vector.normalize()` and `Vector.projection()` with the zero vector gave `NaN`.
- In the spatial partition, an element whose center was just outside the
  canvas didn't collide with the elements inside.
- `clone()` didn't keep the `category`/`collidesWith`, and sprite clones shared
  the animations.
- `EventDispatcher` called a listener twice, or after it was removed, when
  listeners were removed during a dispatch, and event types like `__proto__`
  or `constructor` threw.
- Destroying a container from the logic of one of its children threw.
- `removeAllCallbacks()` and `Tween.removeAll()` called from a callback threw,
  or updated a tween twice, and a tween removed from its own `.call()` step was
  left half active.
- `Container.removeChild()` with an element that isn't a child broke the link
  to its real parent, and a container's size wasn't updated when children were
  removed.
- `startGameLoop()` started a second loop when the loop was already running,
  and a loop stopped with `stopGameLoop()` restarted when the page became
  visible again. Calling `activateMouseMoveEvents()` twice left an interval
  running. Elements destroyed while the loop was stopped were never taken out.
- `Preload` never dispatched `complete` when a file had a network error, was
  aborted, or a listener threw. The `complete` event's lists were emptied after
  it was dispatched, loading files from its listener broke the counting, the
  progress was wrong with several files, and an id like `__proto__` replaced
  the prototype of the data object.
- `HighScore` threw on startup when the saved scores weren't valid JSON, saved
  data of the wrong shape crashed it or lost the scores, a saved list bigger
  than the limit was never cut, a full storage made `add()` throw, and
  `get('__proto__')` returned `Object.prototype`.
- `Sprite.play()` accepted inherited properties (like `toString`) as
  animations.
- A bullet's collisions were passed on to the element that fired it after that
  element was destroyed.
- `PathFinding.breadthFirstSearch()` spread from a blocked destination, gave a
  `TypeError` or wrong paths for a destination outside the map, and its result
  referenced the given destination object.
- A `Text` with a `timeout` couldn't be cleaned up before the timeout.
- `HtmlElement` threw for a `cssClass` with spaces.
- `Weapon` no longer changes the arguments object given to it.
- `Movement` could miss its destination and keep going (moving left or up near
  the coordinate `0`, or to the position it was already in), and `follow()`
  didn't settle on the target once it reached it.
- A container's click listener didn't get the clicks on its children unless a
  child listened to them too, and got one per overlapping child. Now only the
  front child under the mouse gets the click (like the elements of a canvas).
- `ScrollingBitmap` jumped when the step didn't divide the image size evenly.
- `Text.clone()` didn't keep the color.
- `ElementGrid.add()` on a taken position left the replaced element's
  `grid_data` pointing at that position.
- `Html.Range` didn't show its value when it started at `0`.
- `Rectangle`, `Bullet`, `ElementGrid` and `Html.Range` no longer change the
  arguments object given to them.

## [3.0.2] - 2026-06-02

### Documentation

- Rewrote the README: clearer introduction with a feature list, npm and pnpm
  install instructions, the optional stylesheet import, a table of contents,
  and version/license badges.
- Expanded the getting-started example into a small playable demo — movement,
  bounds clamping, live text, and a click tween.
- Removed the outdated "Direct Browser Usage" and "Build" sections.

## [3.0.1] - 2026-05-31

### Fixed

- `async` functions can now be registered as event listeners
  (`addEventListener()`). They were previously rejected by the internal
  `isFunction` check.

### Documentation

- Expanded the README with usage examples — getting started, loading assets,
  sprites & animation, input, tweens, the game loop, and collision detection.
- Added and modernized the usage examples shown in the in-code API
  documentation.

## [3.0.0] - 2026-05-31

Enhancements to make the engine easier to use for CreateJS-style ports, plus a
pass of breaking API-consistency cleanups.

### Added

- **Sound**: `Sound.play()` now returns a `SoundInstance` that supports looping
  and per-instance volume, and can be controlled with `pause()`, `resume()`,
  `stop()`, the `loop`/`volume` setters, and a `playing` getter.
- **Sprite**: one-shot animations via `play(id, { loop: false })`, which stop on
  the last frame and dispatch an `animationend` event
  (`{ sprite, animationId }`).
- **Container** and **Canvas**: z-order control — `bringToFront()`,
  `sendToBack()`, and `setChildIndex()`.
- **Tween**: an `override` option (`new Tween(target, { override: true })`) that
  removes any existing tweens on the target before starting.
- **Element**: top-left bounds accessors — `left`, `top`, and `getBoundingBox()`
  (a non-rotated, top-left box).
- Game-loop callbacks added with `addToGameLoop()` now receive the loop's
  `deltaTime`.
- New examples: `sound`, `sprite_animation`, `z_order`, and `tween_override`.

### Changed

- **Breaking**: `Sound.play()` now returns a `SoundInstance | null` instead of
  the raw `AudioBufferSourceNode`.
- **Breaking**: `Sprite.play()`'s second parameter is now an options object
  (`{ loop?, reset? }`) instead of a positional `reset` boolean.
- **Breaking**: `Game.init()` now takes an options object —
  `init({ container, width, height, collision? })`.
- **Breaking**: `addToGameLoop()`'s second argument is now an options object —
  `addToGameLoop(callback, { delay?, interval? })`.
- **Breaking**: `Element.rotate()` now only accepts radians; use the new
  `rotateDegrees()` for degrees.
- **Breaking**: dimension accessors were consolidated — `width`/`height` are now
  get/set on `Element` and getters on `Canvas`; the
  `getWidth()`/`getHeight()`/`setWidth()`/`setHeight()` methods were removed
  (`setDimensions()` remains).
- **Breaking**: several public members were renamed to camelCase for
  consistency:
    - `Text`: `font_family`/`font_size` → `fontFamily`/`fontSize`
    - `Element`: `half_width`/`half_height` → `halfWidth`/`halfHeight`
    - `Canvas`: `events_enabled`/`update_on_loop` → `eventsEnabled`/`updateOnLoop`
    - `Preload`: `save_global` → `saveGlobal`; the `complete` event's
      `failed_ids`/`loaded_ids` → `failedIds`/`loadedIds`
    - `ElementGrid`: `square_size`/`ref_x`/`ref_y` → `squareSize`/`refX`/`refY`
    - `Weapon`: `fire_interval` → `fireInterval`
    - `Movement`: `movement_speed` → `movementSpeed`
- A suspended `AudioContext` is now resumed automatically when a sound starts,
  so audio becomes audible after the first user interaction.

[Unreleased]: https://github.com/noobiept/game_engine/compare/v5.5.0...HEAD
[5.5.0]: https://github.com/noobiept/game_engine/releases/tag/v5.5.0
[5.4.0]: https://github.com/noobiept/game_engine/releases/tag/v5.4.0
[5.3.0]: https://github.com/noobiept/game_engine/releases/tag/v5.3.0
[5.2.0]: https://github.com/noobiept/game_engine/releases/tag/v5.2.0
[5.1.0]: https://github.com/noobiept/game_engine/releases/tag/v5.1.0
[5.0.0]: https://github.com/noobiept/game_engine/releases/tag/v5.0.0
[4.5.0]: https://github.com/noobiept/game_engine/releases/tag/v4.5.0
[4.4.0]: https://github.com/noobiept/game_engine/releases/tag/v4.4.0
[4.3.0]: https://github.com/noobiept/game_engine/releases/tag/v4.3.0
[4.2.0]: https://github.com/noobiept/game_engine/releases/tag/v4.2.0
[4.1.0]: https://github.com/noobiept/game_engine/releases/tag/v4.1.0
[4.0.0]: https://github.com/noobiept/game_engine/releases/tag/v4.0.0
[3.0.2]: https://github.com/noobiept/game_engine/releases/tag/v3.0.2
[3.0.1]: https://github.com/noobiept/game_engine/releases/tag/v3.0.1
[3.0.0]: https://github.com/noobiept/game_engine/releases/tag/v3.0.0
