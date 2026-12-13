[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Canvas

# Class: Canvas

Defined in: [source/canvas.ts:43](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L43)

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

Defined in: [source/canvas.ts:56](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L56)

#### Parameters

##### args

[`CanvasArgs`](../interfaces/CanvasArgs.md)

#### Returns

`Canvas`

## Properties

### \_ambient\_light

> `protected` **\_ambient\_light**: `string` \| `null` = `null`

Defined in: [source/canvas.ts:49](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L49)

---

### \_canvas

> **\_canvas**: `HTMLCanvasElement`

Defined in: [source/canvas.ts:44](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L44)

---

### \_children

> `protected` **\_children**: [`Element`](Element.md)[]

Defined in: [source/canvas.ts:51](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L51)

---

### \_height

> `protected` **\_height**: `number`

Defined in: [source/canvas.ts:48](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L48)

---

### \_renderer

> `protected` **\_renderer**: [`Renderer`](../interfaces/Renderer.md)

Defined in: [source/canvas.ts:45](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L45)

---

### \_width

> `protected` **\_width**: `number`

Defined in: [source/canvas.ts:47](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L47)

---

### eventsEnabled

> **eventsEnabled**: `boolean`

Defined in: [source/canvas.ts:53](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L53)

---

### updateOnLoop

> **updateOnLoop**: `boolean`

Defined in: [source/canvas.ts:54](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L54)

## Accessors

### ambientLight

#### Get Signature

> **get** **ambientLight**(): `string` \| `null`

Defined in: [source/canvas.ts:86](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L86)

The light that reaches everything on this canvas, a CSS color: `null` (the default) doesn't light the canvas.
Once it's set, what's drawn on the canvas is multiplied by it, and by the lights (`Game.Light`) where they reach:
black is pitch dark but for the lights, and white leaves the colors as they are. Where nothing is drawn is dark
too, so the canvas isn't transparent: draw what isn't lit (a menu, the score) on another canvas, on top of it.

##### Returns

`string` \| `null`

#### Set Signature

> **set** **ambientLight**(`color`): `void`

Defined in: [source/canvas.ts:90](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L90)

##### Parameters

###### color

`string` \| `null`

##### Returns

`void`

---

### height

#### Get Signature

> **get** **height**(): `number`

Defined in: [source/canvas.ts:374](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L374)

The canvas height.

##### Returns

`number`

---

### width

#### Get Signature

> **get** **width**(): `number`

Defined in: [source/canvas.ts:367](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L367)

The canvas width.

##### Returns

`number`

## Methods

### \_removeChildren()

> **\_removeChildren**(`elements`): `void`

Defined in: [source/canvas.ts:161](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L161)

Detach these elements together, going through the children once (the game does it with the elements destroyed
in an update, at its end).

#### Parameters

##### elements

`ReadonlySet`\<[`Element`](Element.md)\>

#### Returns

`void`

---

### \_savePrevious()

> **\_savePrevious**(): `void`

Defined in: [source/canvas.ts:272](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L272)

Save the current state of the elements, at the start of a step (with a fixed update rate, see
`Game.setFixedTimestep()`), to draw them between the last two steps.

#### Returns

`void`

---

### addChild()

#### Call Signature

> **addChild**(`children`): `void`

Defined in: [source/canvas.ts:107](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L107)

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

Defined in: [source/canvas.ts:108](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L108)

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

Defined in: [source/canvas.ts:171](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L171)

Move an element to the front (drawn on top of the other elements).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

---

### draw()

> **draw**(): `void`

Defined in: [source/canvas.ts:281](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L281)

Draw all the elements added to the canvas.

#### Returns

`void`

---

### getAllChildren()

> **getAllChildren**(): readonly [`Element`](Element.md)[]

Defined in: [source/canvas.ts:397](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L397)

#### Returns

readonly [`Element`](Element.md)[]

The elements added to this canvas (in the drawing order, from the back to the front). It's the canvas'
own list, so it changes when elements are added/removed. Copy it (with `slice()`) to keep the current
elements.

---

### getChildrenIn()

> **getChildrenIn**(`x`, `y`): [`Element`](Element.md)[]

Defined in: [source/canvas.ts:220](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L220)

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

Defined in: [source/canvas.ts:381](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L381)

#### Returns

`HTMLCanvasElement`

The canvas html element.

---

### getRandomPosition()

> **getRandomPosition**(`random?`): `object`

Defined in: [source/canvas.ts:342](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L342)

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

### getRenderer()

> **getRenderer**(): [`Renderer`](../interfaces/Renderer.md)

Defined in: [source/canvas.ts:388](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L388)

#### Returns

[`Renderer`](../interfaces/Renderer.md)

What draws on this canvas (it's given to the elements' `drawElement()`).

---

### isInCanvas()

> **isInCanvas**(`x`, `y`): `boolean`

Defined in: [source/canvas.ts:356](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L356)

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

Defined in: [source/canvas.ts:250](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L250)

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

Defined in: [source/canvas.ts:303](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L303)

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

Defined in: [source/canvas.ts:135](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L135)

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

Defined in: [source/canvas.ts:136](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L136)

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

Defined in: [source/canvas.ts:185](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L185)

Move an element to the back (drawn behind the other elements).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

---

### setChildIndex()

> **setChildIndex**(`element`, `index`): `void`

Defined in: [source/canvas.ts:199](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L199)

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

Defined in: [source/canvas.ts:330](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L330)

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

Defined in: [source/canvas.ts:239](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/canvas.ts#L239)

Calculate the vertices of all the elements, from where they are now (they're calculated when they're needed, so
this isn't required).

#### Returns

`void`
