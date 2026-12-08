[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Canvas

# Class: Canvas

Defined in: [source/canvas.ts:40](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L40)

When you call `Game.init()`, a canvas is already added, which you can use to add elements. If you need more than one canvas, then you can create a new canvas object and add to the game.

Basic Usage:

    const canvas1 = Game.getCanvas();
    const canvas2 = new Game.Canvas({
            width: 400,
            height: 400
        });
    Game.addCanvas( canvas2 );

    const container = new Game.Container();

    canvas2.addChild( container );

Examples -- `multiple_canvas`

## Constructors

### Constructor

> **new Canvas**(`args`): `Canvas`

Defined in: [source/canvas.ts:52](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L52)

#### Parameters

##### args

[`CanvasArgs`](../interfaces/CanvasArgs.md)

#### Returns

`Canvas`

## Properties

### \_canvas

> **\_canvas**: `HTMLCanvasElement`

Defined in: [source/canvas.ts:41](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L41)

---

### \_children

> `protected` **\_children**: [`Element`](Element.md)[]

Defined in: [source/canvas.ts:47](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L47)

---

### \_ctx

> `protected` **\_ctx**: `CanvasRenderingContext2D`

Defined in: [source/canvas.ts:42](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L42)

---

### \_height

> `protected` **\_height**: `number`

Defined in: [source/canvas.ts:45](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L45)

---

### \_width

> `protected` **\_width**: `number`

Defined in: [source/canvas.ts:44](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L44)

---

### eventsEnabled

> **eventsEnabled**: `boolean`

Defined in: [source/canvas.ts:49](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L49)

---

### updateOnLoop

> **updateOnLoop**: `boolean`

Defined in: [source/canvas.ts:50](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L50)

## Accessors

### height

#### Get Signature

> **get** **height**(): `number`

Defined in: [source/canvas.ts:342](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L342)

The canvas height.

##### Returns

`number`

---

### width

#### Get Signature

> **get** **width**(): `number`

Defined in: [source/canvas.ts:335](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L335)

The canvas width.

##### Returns

`number`

## Methods

### \_savePrevious()

> **\_savePrevious**(): `void`

Defined in: [source/canvas.ts:243](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L243)

Save the current state of the elements, at the start of a step (with a fixed update rate, see
`Game.setFixedTimestep()`), to draw them between the last two steps.

#### Returns

`void`

---

### addChild()

#### Call Signature

> **addChild**(`children`): `void`

Defined in: [source/canvas.ts:90](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L90)

Add elements to this canvas (drawn on top of the current elements).
An element that is already in a container/canvas is taken out of it first (adding a current child moves it to the front).

    addChild( element );
    addChild( element1, element2 );
    addChild( [ element1, element2 ] );

Throws if an element was destroyed (with `destroy()`).

##### Parameters

###### children

[`Element`](Element.md) \| readonly [`Element`](Element.md)[]

##### Returns

`void`

#### Call Signature

> **addChild**(...`elements`): `void`

Defined in: [source/canvas.ts:91](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L91)

Add elements to this canvas (drawn on top of the current elements).
An element that is already in a container/canvas is taken out of it first (adding a current child moves it to the front).

    addChild( element );
    addChild( element1, element2 );
    addChild( [ element1, element2 ] );

Throws if an element was destroyed (with `destroy()`).

##### Parameters

###### elements

...[`Element`](Element.md)[]

##### Returns

`void`

---

### bringToFront()

> **bringToFront**(`element`): `void`

Defined in: [source/canvas.ts:143](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L143)

Move an element to the front (drawn on top of the other elements).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

---

### draw()

> **draw**(): `void`

Defined in: [source/canvas.ts:252](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L252)

Draw all the elements added to the canvas.

#### Returns

`void`

---

### getAllChildren()

> **getAllChildren**(): readonly [`Element`](Element.md)[]

Defined in: [source/canvas.ts:365](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L365)

#### Returns

readonly [`Element`](Element.md)[]

The elements added to this canvas (in the drawing order, from the back to the front). It's the canvas'
own list, so it changes when elements are added/removed. Copy it (with `slice()`) to keep the current
elements.

---

### getCanvasContext()

> **getCanvasContext**(): `CanvasRenderingContext2D`

Defined in: [source/canvas.ts:356](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L356)

#### Returns

`CanvasRenderingContext2D`

The 2d canvas rendering context object.

---

### getChildrenIn()

> **getChildrenIn**(`x`, `y`): [`Element`](Element.md)[]

Defined in: [source/canvas.ts:192](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L192)

Get all the child elements that are in a given x/y position.

#### Parameters

##### x

`number`

##### y

`number`

#### Returns

[`Element`](Element.md)[]

---

### getHtmlCanvasElement()

> **getHtmlCanvasElement**(): `HTMLCanvasElement`

Defined in: [source/canvas.ts:349](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L349)

#### Returns

`HTMLCanvasElement`

The canvas html element.

---

### getRandomPosition()

> **getRandomPosition**(`random?`): `object`

Defined in: [source/canvas.ts:310](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L310)

Get a random x/y position that is within the canvas.

#### Parameters

##### random?

A generator from the utilities' `seededRandom()`, for the same positions from the same seed (a
level made from a seed, or a replay). `Math.random()` by default.

###### float

(`min`, `max`) => `number`

###### getState

() => `number`

The current state (a 32-bit unsigned integer).

###### int

(`min`, `max`) => `number`

###### next

() => `number`

###### pickN

\<`T`\>(`array`, `n`) => `T`[]

###### pickOne

\<`T`\>(`array`) => `T` \| `undefined`

###### setState

(`state`) => `void`

Continue from a state that `getState()` returned (used as a 32-bit unsigned integer, like the seed).

###### shuffle

\<`T`\>(`array`) => `T`[]

###### weightedPick

\<`T`\>(`items`, `weights`) => `T` \| `undefined`

#### Returns

`object`

The random x/y position.

##### x

> **x**: `number`

##### y

> **y**: `number`

---

### isInCanvas()

> **isInCanvas**(`x`, `y`): `boolean`

Defined in: [source/canvas.ts:324](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L324)

#### Parameters

##### x

`number`

The x position.

##### y

`number`

The y position.

#### Returns

`boolean`

If this position is located inside the canvas or not.

---

### logic()

> **logic**(`deltaTime`): `void`

Defined in: [source/canvas.ts:221](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L221)

Call the logic of the elements added to this canvas (normally on the game loop).

#### Parameters

##### deltaTime

`number`

Time elapsed since the last update.

#### Returns

`void`

---

### mouseClickEvents()

> **mouseClickEvents**(`event`): `void`

Defined in: [source/canvas.ts:271](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L271)

Receives a mouse event. Move it along to this canvas elements, to see if there's an element that has listeners to it.

#### Parameters

##### event

`MouseEvent`

The mouse event triggered.

#### Returns

`void`

---

### removeChild()

#### Call Signature

> **removeChild**(`children`): `boolean`

Defined in: [source/canvas.ts:118](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L118)

Detach elements from this canvas, right away. They're no longer drawn, updated or considered in the collision
detection, but they aren't destroyed, so they can be added again later. Elements that aren't directly in this
canvas are ignored. To destroy an element, call its `destroy()` method instead.

    removeChild( element );
    removeChild( element1, element2 );
    removeChild( [ element1, element2 ] );

##### Parameters

###### children

[`Element`](Element.md) \| readonly [`Element`](Element.md)[]

##### Returns

`boolean`

If any of the elements was in this canvas (and was detached).

#### Call Signature

> **removeChild**(...`elements`): `boolean`

Defined in: [source/canvas.ts:119](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L119)

Detach elements from this canvas, right away. They're no longer drawn, updated or considered in the collision
detection, but they aren't destroyed, so they can be added again later. Elements that aren't directly in this
canvas are ignored. To destroy an element, call its `destroy()` method instead.

    removeChild( element );
    removeChild( element1, element2 );
    removeChild( [ element1, element2 ] );

##### Parameters

###### elements

...[`Element`](Element.md)[]

##### Returns

`boolean`

If any of the elements was in this canvas (and was detached).

---

### sendToBack()

> **sendToBack**(`element`): `void`

Defined in: [source/canvas.ts:157](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L157)

Move an element to the back (drawn behind the other elements).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

---

### setChildIndex()

> **setChildIndex**(`element`, `index`): `void`

Defined in: [source/canvas.ts:171](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L171)

Move an element to a specific draw position (0 is the back, higher values are more to the front).

#### Parameters

##### element

[`Element`](Element.md)

##### index

`number`

#### Returns

`void`

---

### updateDimensions()

> **updateDimensions**(`width`, `height`): `void`

Defined in: [source/canvas.ts:298](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L298)

Change the canvas dimensions (width/height).

#### Parameters

##### width

`number`

The new width.

##### height

`number`

The new Height.

#### Returns

`void`

---

### updateVertices()

> **updateVertices**(): `void`

Defined in: [source/canvas.ts:210](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/canvas.ts#L210)

Update the vertices of all the children elements. Useful for collision detection for example.

#### Returns

`void`
