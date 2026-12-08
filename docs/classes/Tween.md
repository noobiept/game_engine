[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Tween

# Class: Tween

Defined in: [source/tween.ts:62](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L62)

Basic Usage:

    const rectangle = new Game.Rectangle({
            x: 10,
            y: 10,
            width: 10,
            height: 10,
            color: 'green'
        });
    Game.addElement( rectangle );

    const tween = new Game.Tween( rectangle );

    tween.to( { x: 200 }, 2 ).wait( 1 ).call( function()
        {
        console.log( 'Finished!' );
        }).start();

When two tweens set the same property at once, the newest one's value is the one that stays, but the older one
keeps running until it ends. To start a move from where the element is (a new move per key press), while its other
tweens keep going (a fade-in), use `override: "properties"`:

    new Game.Tween( block, { override: 'properties' } ).to( { x: 200, y: 100 }, 0.1 ).start();

Examples -- `2048`, `basic_example`, `clone`, `multiple_canvas`, `tween`

## Constructors

### Constructor

> **new Tween**(`element`, `options?`): `Tween`

Defined in: [source/tween.ts:74](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L74)

#### Parameters

##### element

`object`

##### options?

[`TweenArgs`](../interfaces/TweenArgs.md)

#### Returns

`Tween`

## Properties

### \_active

> `protected` **\_active**: `boolean`

Defined in: [source/tween.ts:71](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L71)

---

### \_count

> `protected` **\_count**: `number`

Defined in: [source/tween.ts:69](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L69)

---

### \_current\_step

> `protected` **\_current\_step**: [`TweenStep`](../type-aliases/TweenStep.md) \| `null`

Defined in: [source/tween.ts:67](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L67)

---

### \_element

> `protected` **\_element**: `Record`\<`string`, `any`\>

Defined in: [source/tween.ts:65](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L65)

---

### \_override\_properties

> `protected` **\_override\_properties**: `boolean`

Defined in: [source/tween.ts:72](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L72)

---

### \_start\_properties

> `protected` **\_start\_properties**: `TweenProperties` \| `null`

Defined in: [source/tween.ts:68](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L68)

---

### \_steps

> `protected` **\_steps**: [`TweenStep`](../type-aliases/TweenStep.md)[]

Defined in: [source/tween.ts:66](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L66)

---

### \_update

> `protected` **\_update**: ((`delta`) => `any`) \| `null`

Defined in: [source/tween.ts:70](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L70)

---

### \_tweens

> `static` **\_tweens**: `Tween`[] = `[]`

Defined in: [source/tween.ts:63](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L63)

## Methods

### \_deactivate()

> `protected` **\_deactivate**(): `void`

Defined in: [source/tween.ts:235](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L235)

Stop updating the tween (when it's taken out of the tweens list).

#### Returns

`void`

---

### \_removeProperties()

> `protected` **\_removeProperties**(`properties`): `void`

Defined in: [source/tween.ts:189](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L189)

Stop animating some properties. A step left with nothing to animate still takes its time, so the steps after it
(a `.call()`) keep their timing.

#### Parameters

##### properties

`Set`\<`string`\>

#### Returns

`void`

---

### \_takeOverProperties()

> `protected` **\_takeOverProperties**(`properties`): `void`

Defined in: [source/tween.ts:177](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L177)

Take some properties out of the element's other tweens (for `override: "properties"`, when the step that animates
them starts).

#### Parameters

##### properties

`Set`\<`string`\>

#### Returns

`void`

---

### call()

> **call**(`callback`): `Tween`

Defined in: [source/tween.ts:164](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L164)

Call a given function.

#### Parameters

##### callback

() => `any`

The function to be called.

#### Returns

`Tween`

The tween object for chaining.

---

### nextStep()

> **nextStep**(`leftover?`): `void`

Defined in: [source/tween.ts:246](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L246)

Move unto the next step in the tween animation.

#### Parameters

##### leftover?

`number` = `0`

Time (in seconds) left over from the previous step, which is applied to this step (so the steps don't fall behind).

#### Returns

`void`

---

### propertiesUpdate()

> `protected` **propertiesUpdate**(`deltaTime`): `void`

Defined in: [source/tween.ts:317](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L317)

.to() tick logic.

#### Parameters

##### deltaTime

`number`

Time elapsed since the last update.

#### Returns

`void`

---

### remove()

> **remove**(): `void`

Defined in: [source/tween.ts:222](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L222)

Remove the tween (it stops, and the remaining steps aren't run).

#### Returns

`void`

---

### start()

> **start**(): `Tween`

Defined in: [source/tween.ts:96](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L96)

Start the tween animation.

#### Returns

`Tween`

The tween object, to keep it (and `remove()` it later): `const slide = new Tween( block ).to( ... ).start();`

---

### to()

> **to**(`properties`, `duration`, `ease?`): `Tween`

Defined in: [source/tween.ts:116](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L116)

Set the end value of some properties, and the animation duration.

#### Parameters

##### properties

`TweenProperties`

The `key` is the element's properties we want to animate, and the `value` is the value that property will have at the end of the animation.

##### duration

`number`

Duration of the animation.

##### ease?

`EasingFunction`

Ease function, that describes how the value of the property will progress between the animation
(one of `Tween.Ease`, like `Tween.Ease.quadOut`; `linear` by default).

#### Returns

`Tween`

The tween object for chaining.

---

### wait()

> **wait**(`duration`): `Tween`

Defined in: [source/tween.ts:149](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L149)

Wait for some time doing nothing.

#### Parameters

##### duration

`number`

Duration of the wait.

#### Returns

`Tween`

The tween object for chaining.

---

### waitUpdate()

> `protected` **waitUpdate**(`deltaTime`): `void`

Defined in: [source/tween.ts:298](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L298)

.wait() tick logic.

#### Parameters

##### deltaTime

`number`

Time elapsed since the last update.

#### Returns

`void`

---

### getTween()

> `static` **getTween**(`element`): `Tween` \| `null`

Defined in: [source/tween.ts:360](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L360)

Returns an existing tween of an element, or null if there's no active tween working on the element.

#### Parameters

##### element

`object`

The element that has a tween animation.

#### Returns

`Tween` \| `null`

The associated tween object.

---

### removeAll()

> `static` **removeAll**(): `void`

Defined in: [source/tween.ts:411](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L411)

Remove all the tween animations.

#### Returns

`void`

---

### removeProperties()

> `static` **removeProperties**(`element`, `properties`): `void`

Defined in: [source/tween.ts:382](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L382)

Stop animating some properties of an element, in all its tweens (they keep animating the rest, and their
`.call()` steps still run). For an element moved somewhere at once while a tween moves it (a teleport):

    Tween.removeProperties( player, [ 'x', 'y' ] );
    player.setPosition( 50, 50 );

#### Parameters

##### element

`object`

The element whose tweens animate the properties.

##### properties

readonly `string`[]

The names of the properties.

#### Returns

`void`

---

### removeTweens()

> `static` **removeTweens**(`element`): `void`

Defined in: [source/tween.ts:397](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L397)

Remove all the tweens of an element.

#### Parameters

##### element

`object`

The element associated with the tweens we want to remove.

#### Returns

`void`

---

### update()

> `static` **update**(`deltaTime`): `void`

Defined in: [source/tween.ts:424](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L424)

Gets called in the game loop, to update all the tween animations.

#### Parameters

##### deltaTime

`number`

Time elapsed since the last update.

#### Returns

`void`
