[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Bullet

# Class: Bullet

Defined in: [source/bullet.ts:39](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L39)

Basic Usage:

    const bulletShape = new Game.Rectangle({
            width: 10,
            height: 2,
            color: 'blue'
        });
    const bullet = new Game.Bullet({
            x: 10,
            y: 10,
            angleOrTarget: 0,
            movementSpeed: 100
        });
    bullet.addChild( bulletShape );
    bullet.addEventListener( 'destroy', function( data )
        {
        console.log( 'Bullet destroyed!' );
        });

    Game.addElement( bullet );

Events:

- `destroy` -- `listener( data: { element: Bullet; };` (when the bullet is destroyed)

## Extends

- [`Container`](Container.md)

## Constructors

### Constructor

> **new Bullet**(`args`): `Bullet`

Defined in: [source/bullet.ts:44](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L44)

#### Parameters

##### args

[`BulletArgs`](../interfaces/BulletArgs.md)

#### Returns

`Bullet`

#### Overrides

[`Container`](Container.md).[`constructor`](Container.md#constructor)

## Properties

### \_attached

> **\_attached**: `boolean`

Defined in: [source/element.ts:98](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L98)

#### Inherited from

[`Container`](Container.md).[`_attached`](Container.md#_attached)

---

### \_category

> `protected` **\_category**: `number`

Defined in: [source/element.ts:92](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L92)

#### Inherited from

[`Container`](Container.md).[`_category`](Container.md#_category)

---

### \_children

> `protected` **\_children**: [`Element`](Element.md)[]

Defined in: [source/container.ts:49](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L49)

#### Inherited from

[`Container`](Container.md).[`_children`](Container.md#_children)

---

### \_collides\_with

> `protected` **\_collides\_with**: `number`

Defined in: [source/element.ts:93](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L93)

#### Inherited from

[`Container`](Container.md).[`_collides_with`](Container.md#_collides_with)

---

### \_container

> **\_container**: [`Container`](Container.md) \| `null`

Defined in: [source/element.ts:96](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L96)

#### Inherited from

[`Container`](Container.md).[`_container`](Container.md#_container)

---

### \_destroyed

> **\_destroyed**: `boolean`

Defined in: [source/element.ts:100](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L100)

#### Inherited from

[`Container`](Container.md).[`_destroyed`](Container.md#_destroyed)

---

### \_half\_height

> `protected` **\_half\_height**: `number`

Defined in: [source/element.ts:89](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L89)

#### Inherited from

[`Container`](Container.md).[`_half_height`](Container.md#_half_height)

---

### \_half\_width

> `protected` **\_half\_width**: `number`

Defined in: [source/element.ts:88](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L88)

#### Inherited from

[`Container`](Container.md).[`_half_width`](Container.md#_half_width)

---

### \_has\_logic

> **\_has\_logic**: `boolean`

Defined in: [source/element.ts:99](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L99)

#### Inherited from

[`Container`](Container.md).[`_has_logic`](Container.md#_has_logic)

---

### \_has\_previous

> `protected` **\_has\_previous**: `boolean`

Defined in: [source/element.ts:103](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L103)

#### Inherited from

[`Container`](Container.md).[`_has_previous`](Container.md#_has_previous)

---

### \_height

> `protected` **\_height**: `number`

Defined in: [source/element.ts:87](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L87)

#### Inherited from

[`Container`](Container.md).[`_height`](Container.md#_height)

---

### \_listeners

> `protected` **\_listeners**: `Map`\<`string`, `ListenerEntry`[]\>

Defined in: [source/event\_dispatcher.ts:34](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/event_dispatcher.ts#L34)

#### Inherited from

[`Container`](Container.md).[`_listeners`](Container.md#_listeners)

---

### \_parent\_canvas

> **\_parent\_canvas**: [`Canvas`](Canvas.md) \| `null`

Defined in: [source/element.ts:97](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L97)

#### Inherited from

[`Container`](Container.md).[`_parent_canvas`](Container.md#_parent_canvas)

---

### \_previous\_opacity

> `protected` **\_previous\_opacity**: `number`

Defined in: [source/element.ts:109](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L109)

#### Inherited from

[`Container`](Container.md).[`_previous_opacity`](Container.md#_previous_opacity)

---

### \_previous\_rotation

> `protected` **\_previous\_rotation**: `number`

Defined in: [source/element.ts:106](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L106)

#### Inherited from

[`Container`](Container.md).[`_previous_rotation`](Container.md#_previous_rotation)

---

### \_previous\_scale\_x

> `protected` **\_previous\_scale\_x**: `number`

Defined in: [source/element.ts:107](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L107)

#### Inherited from

[`Container`](Container.md).[`_previous_scale_x`](Container.md#_previous_scale_x)

---

### \_previous\_scale\_y

> `protected` **\_previous\_scale\_y**: `number`

Defined in: [source/element.ts:108](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L108)

#### Inherited from

[`Container`](Container.md).[`_previous_scale_y`](Container.md#_previous_scale_y)

---

### \_previous\_x

> `protected` **\_previous\_x**: `number`

Defined in: [source/element.ts:104](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L104)

#### Inherited from

[`Container`](Container.md).[`_previous_x`](Container.md#_previous_x)

---

### \_previous\_y

> `protected` **\_previous\_y**: `number`

Defined in: [source/element.ts:105](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L105)

#### Inherited from

[`Container`](Container.md).[`_previous_y`](Container.md#_previous_y)

---

### \_rotation

> `protected` **\_rotation**: `number`

Defined in: [source/element.ts:91](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L91)

#### Inherited from

[`Container`](Container.md).[`_rotation`](Container.md#_rotation)

---

### \_size\_changed

> `protected` **\_size\_changed**: `boolean` = `false`

Defined in: [source/container.ts:50](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L50)

#### Inherited from

[`Container`](Container.md).[`_size_changed`](Container.md#_size_changed)

---

### \_vertices

> `protected` **\_vertices**: [`Vertices`](../Game-Engine/namespaces/CollisionDetection/type-aliases/Vertices.md) \| `null`

Defined in: [source/element.ts:94](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L94)

#### Inherited from

[`Container`](Container.md).[`_vertices`](Container.md#_vertices)

---

### \_vertices\_check

> `protected` **\_vertices\_check**: `number`

Defined in: [source/element.ts:95](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L95)

#### Inherited from

[`Container`](Container.md).[`_vertices_check`](Container.md#_vertices_check)

---

### \_width

> `protected` **\_width**: `number`

Defined in: [source/element.ts:86](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L86)

#### Inherited from

[`Container`](Container.md).[`_width`](Container.md#_width)

---

### \_x

> `protected` **\_x**: `number`

Defined in: [source/element.ts:84](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L84)

#### Inherited from

[`Container`](Container.md).[`_x`](Container.md#_x)

---

### \_y

> `protected` **\_y**: `number`

Defined in: [source/element.ts:85](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L85)

#### Inherited from

[`Container`](Container.md).[`_y`](Container.md#_y)

---

### collision\_data

> **collision\_data**: `any`

Defined in: [source/element.ts:82](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L82)

#### Inherited from

[`Container`](Container.md).[`collision_data`](Container.md#collision_data)

---

### damage

> **damage**: `number`

Defined in: [source/bullet.ts:41](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L41)

---

### element

> **element**: [`Element`](Element.md) \| `null`

Defined in: [source/bullet.ts:42](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L42)

---

### grid\_data

> **grid\_data**: `any`

Defined in: [source/element.ts:81](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L81)

#### Inherited from

[`Container`](Container.md).[`grid_data`](Container.md#grid_data)

---

### movement

> **movement**: [`Movement`](Movement.md) \| `null`

Defined in: [source/bullet.ts:40](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L40)

---

### opacity

> **opacity**: `number`

Defined in: [source/element.ts:75](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L75)

#### Inherited from

[`Container`](Container.md).[`opacity`](Container.md#opacity)

---

### scaleX

> **scaleX**: `number`

Defined in: [source/element.ts:78](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L78)

#### Inherited from

[`Container`](Container.md).[`scaleX`](Container.md#scalex)

---

### scaleY

> **scaleY**: `number`

Defined in: [source/element.ts:79](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L79)

#### Inherited from

[`Container`](Container.md).[`scaleY`](Container.md#scaley)

---

### visible

> **visible**: `boolean`

Defined in: [source/element.ts:76](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L76)

#### Inherited from

[`Container`](Container.md).[`visible`](Container.md#visible)

## Accessors

### bottom

#### Get Signature

> **get** **bottom**(): `number`

Defined in: [source/element.ts:828](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L828)

The `y` of the bottom edge (`y + halfHeight`). See `left`.

##### Returns

`number`

#### Set Signature

> **set** **bottom**(`bottom`): `void`

Defined in: [source/element.ts:832](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L832)

##### Parameters

###### bottom

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`bottom`](Container.md#bottom)

---

### category

#### Get Signature

> **get** **category**(): `number`

Defined in: [source/element.ts:174](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L174)

The bits of this element's category, for the collision detection (`1`, `2`, `4`, ... or several of them, like
`1 | 4`). It collides with the elements whose `collidesWith` has one of them. With `0` (the default), it isn't in
the collision detection.

##### Returns

`number`

#### Set Signature

> **set** **category**(`category`): `void`

Defined in: [source/element.ts:178](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L178)

##### Parameters

###### category

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`category`](Container.md#category)

---

### collidesWith

#### Get Signature

> **get** **collidesWith**(): `number`

Defined in: [source/element.ts:186](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L186)

The categories this element collides with (it gets the `collision` event): `2`, or several of them, like `2 | 4`.

##### Returns

`number`

#### Set Signature

> **set** **collidesWith**(`collidesWith`): `void`

Defined in: [source/element.ts:190](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L190)

##### Parameters

###### collidesWith

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`collidesWith`](Container.md#collideswith)

---

### halfHeight

#### Get Signature

> **get** **halfHeight**(): `number`

Defined in: [source/container.ts:460](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L460)

##### Returns

`number`

#### Inherited from

[`Container`](Container.md).[`halfHeight`](Container.md#halfheight)

---

### halfWidth

#### Get Signature

> **get** **halfWidth**(): `number`

Defined in: [source/container.ts:455](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L455)

##### Returns

`number`

#### Inherited from

[`Container`](Container.md).[`halfWidth`](Container.md#halfwidth)

---

### height

#### Get Signature

> **get** **height**(): `number`

Defined in: [source/container.ts:444](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L444)

##### Returns

`number`

#### Set Signature

> **set** **height**(`height`): `void`

Defined in: [source/container.ts:449](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L449)

##### Parameters

###### height

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`height`](Container.md#height)

---

### left

#### Get Signature

> **get** **left**(): `number`

Defined in: [source/element.ts:795](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L795)

The position model is center-origin (`x`/`y` is the center), except for a `Text`, which is drawn from its
position according to its alignment. `left` is the `x` of the left edge of its box (`x - halfWidth`), and setting
it moves the element so its left edge is there. With `top`, `right` and `bottom`, it's convenient for top-left
based games. They don't consider the rotation or scale.

##### Returns

`number`

#### Set Signature

> **set** **left**(`left`): `void`

Defined in: [source/element.ts:799](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L799)

##### Parameters

###### left

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`left`](Container.md#left)

---

### right

#### Get Signature

> **get** **right**(): `number`

Defined in: [source/element.ts:817](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L817)

The `x` of the right edge (`x + halfWidth`). See `left`.

##### Returns

`number`

#### Set Signature

> **set** **right**(`right`): `void`

Defined in: [source/element.ts:821](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L821)

##### Parameters

###### right

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`right`](Container.md#right)

---

### rotation

#### Get Signature

> **get** **rotation**(): `number`

Defined in: [source/element.ts:496](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L496)

##### Returns

`number`

Rotation in radians.

#### Set Signature

> **set** **rotation**(`angle`): `void`

Defined in: [source/element.ts:503](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L503)

##### Parameters

###### angle

`number`

Rotation in radians.

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`rotation`](Container.md#rotation)

---

### top

#### Get Signature

> **get** **top**(): `number`

Defined in: [source/element.ts:806](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L806)

The `y` of the top edge (`y - halfHeight`). See `left`.

##### Returns

`number`

#### Set Signature

> **set** **top**(`top`): `void`

Defined in: [source/element.ts:810](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L810)

##### Parameters

###### top

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`top`](Container.md#top)

---

### vertices

#### Get Signature

> **get** **vertices**(): [`Vertices`](../Game-Engine/namespaces/CollisionDetection/type-aliases/Vertices.md) \| `null`

Defined in: [source/element.ts:201](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L201)

The polygon of this element on the canvas (its corners, or 16 points around a circle), as the collision
detection sees it. It's only calculated when it's needed (by the collision detection when it compares this
element with another, the mouse events, `getVertices()`), at most once per update, from where the element is
after the logic. So here it can be out of date (or `null`): use `getVertices()` instead.

##### Returns

[`Vertices`](../Game-Engine/namespaces/CollisionDetection/type-aliases/Vertices.md) \| `null`

#### Set Signature

> **set** **vertices**(`vertices`): `void`

Defined in: [source/element.ts:205](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L205)

##### Parameters

###### vertices

[`Vertices`](../Game-Engine/namespaces/CollisionDetection/type-aliases/Vertices.md) \| `null`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`vertices`](Container.md#vertices)

---

### width

#### Get Signature

> **get** **width**(): `number`

Defined in: [source/container.ts:433](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L433)

The size covers the children (see `calculateDimensions()`).

##### Returns

`number`

#### Set Signature

> **set** **width**(`width`): `void`

Defined in: [source/container.ts:438](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L438)

##### Parameters

###### width

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`width`](Container.md#width)

---

### x

#### Get Signature

> **get** **x**(): `number`

Defined in: [source/element.ts:749](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L749)

##### Returns

`number`

#### Set Signature

> **set** **x**(`x`): `void`

Defined in: [source/element.ts:743](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L743)

##### Parameters

###### x

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`x`](Container.md#x)

---

### y

#### Get Signature

> **get** **y**(): `number`

Defined in: [source/element.ts:759](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L759)

##### Returns

`number`

#### Set Signature

> **set** **y**(`y`): `void`

Defined in: [source/element.ts:753](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L753)

##### Parameters

###### y

`number`

##### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`y`](Container.md#y)

## Methods

### \_applyTransform()

> `protected` **\_applyTransform**(`renderer`): `void`

Defined in: [source/element.ts:244](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L244)

Apply this element's opacity, position, scale and rotation to the renderer (used when drawing it).
With a fixed update rate (see `Game.setFixedTimestep()`), they're between the ones of the last two steps, so the
element moves smoothly on displays that refresh faster than the steps.

#### Parameters

##### renderer

[`Renderer`](../interfaces/Renderer.md)

What draws on the canvas.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_applyTransform`](Container.md#_applytransform)

---

### \_attach()

> **\_attach**(): `void`

Defined in: [source/container.ts:215](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L215)

Called when the element becomes part of a canvas (directly or through containers).

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_attach`](Container.md#_attach)

---

### \_boxOffsetX()

> `protected` **\_boxOffsetX**(): `number`

Defined in: [source/element.ts:691](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L691)

How far the center of the element's box (its shape, and its `left`/`top`/`right`/`bottom`) is from its position,
horizontally, before it's scaled and turned: `0` for the elements drawn around their position. A `Text` is drawn
from its position, according to its alignment.

#### Returns

`number`

#### Inherited from

[`Container`](Container.md).[`_boxOffsetX`](Container.md#_boxoffsetx)

---

### \_boxOffsetY()

> `protected` **\_boxOffsetY**(): `number`

Defined in: [source/element.ts:698](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L698)

How far the center of the element's box is from its position, vertically. See `_boxOffsetX()`.

#### Returns

`number`

#### Inherited from

[`Container`](Container.md).[`_boxOffsetY`](Container.md#_boxoffsety)

---

### \_checkCanBeAdded()

> **\_checkCanBeAdded**(): `void`

Defined in: [source/element.ts:608](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L608)

Throws if this element can't be added to the given parent (a container or canvas).

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_checkCanBeAdded`](Container.md#_checkcanbeadded)

---

### \_copyPropertiesTo()

> `protected` **\_copyPropertiesTo**(`element`): `void`

Defined in: [source/element.ts:619](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L619)

Copy the properties that every element has (opacity, visibility, scale, rotation and collision settings) to a clone.

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_copyPropertiesTo`](Container.md#_copypropertiesto)

---

### \_currentVertices()

> `protected` **\_currentVertices**(): [`Vertices`](../Game-Engine/namespaces/CollisionDetection/type-aliases/Vertices.md) \| `null`

Defined in: [source/element.ts:213](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L213)

The vertices, calculated first when they're out of date (the logic may have moved the element since).

#### Returns

[`Vertices`](../Game-Engine/namespaces/CollisionDetection/type-aliases/Vertices.md) \| `null`

#### Inherited from

[`Container`](Container.md).[`_currentVertices`](Container.md#_currentvertices)

---

### \_destroyNow()

> **\_destroyNow**(): `void`

Defined in: [source/element.ts:546](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L546)

Does the actual destruction (see `destroy()`). Don't call this directly, use the `destroy()` method instead.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_destroyNow`](Container.md#_destroynow)

---

### \_detach()

> **\_detach**(): `void`

Defined in: [source/container.ts:227](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L227)

Called when the element stops being part of a canvas.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_detach`](Container.md#_detach)

---

### \_detachFromParent()

> **\_detachFromParent**(): `boolean`

Defined in: [source/element.ts:567](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L567)

Take this element out of its container or canvas, if it's in one.

#### Returns

`boolean`

If it was in a container/canvas.

#### Inherited from

[`Container`](Container.md).[`_detachFromParent`](Container.md#_detachfromparent)

---

### \_hasAncestor()

> `protected` **\_hasAncestor**(`element`): `boolean`

Defined in: [source/container.ts:201](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L201)

Tells if the given element is one of the containers this container is in (its parent, the parent's parent, etc).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`boolean`

#### Inherited from

[`Container`](Container.md).[`_hasAncestor`](Container.md#_hasancestor)

---

### \_positionChanged()

> `protected` **\_positionChanged**(): `void`

Defined in: [source/element.ts:719](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L719)

Let the collision detection know the position changed (some algorithms keep track of the positions).

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_positionChanged`](Container.md#_positionchanged)

---

### \_refreshVertices()

> **\_refreshVertices**(): `void`

Defined in: [source/element.ts:371](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L371)

Calculate the vertices from the current position/scale/rotation of this element, and of the containers it's in.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_refreshVertices`](Container.md#_refreshvertices)

---

### \_removeChildren()

> **\_removeChildren**(`elements`): `void`

Defined in: [source/container.ts:147](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L147)

Detach these children together, going through the children once (the game does it with the elements destroyed in
an update, at its end).

#### Parameters

##### elements

`ReadonlySet`\<[`Element`](Element.md)\>

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_removeChildren`](Container.md#_removechildren)

---

### \_savePrevious()

> **\_savePrevious**(): `void`

Defined in: [source/container.ts:308](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L308)

Save the current state of the container and its children, at the start of a step (with a fixed update rate).

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_savePrevious`](Container.md#_saveprevious)

---

### \_transformIn()

> `protected` **\_transformIn**(`parent`): [`Matrix`](../Game-Engine/namespaces/Transform/interfaces/Matrix.md)

Defined in: [source/element.ts:675](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L675)

This element's transform on the canvas, as it's drawn (moved to its position, turned, and scaled along its own
sides), in its parent's.

#### Parameters

##### parent

`Readonly`\<[`Matrix`](../Game-Engine/namespaces/Transform/interfaces/Matrix.md)\>

#### Returns

[`Matrix`](../Game-Engine/namespaces/Transform/interfaces/Matrix.md)

#### Inherited from

[`Container`](Container.md).[`_transformIn`](Container.md#_transformin)

---

### \_updateSize()

> `protected` **\_updateSize**(): `void`

Defined in: [source/container.ts:473](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L473)

Calculate the size if children were added/removed since it was calculated.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`_updateSize`](Container.md#_updatesize)

---

### addChild()

#### Call Signature

> **addChild**(`children`): `void`

Defined in: [source/container.ts:77](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L77)

Add elements to this container (drawn on top of the current children).
An element that is already in a container/canvas is taken out of it first (adding a current child moves it to the front).

    addChild( element );
    addChild( element1, element2 );
    addChild( [ element1, element2 ] );

Throws if an element was destroyed (with `destroy()`), or when adding a container to itself or to one of its children.

##### Parameters

###### children

[`Element`](Element.md) \| readonly [`Element`](Element.md)[]

##### Returns

`void`

##### Inherited from

[`Container`](Container.md).[`addChild`](Container.md#addchild)

#### Call Signature

> **addChild**(...`elements`): `void`

Defined in: [source/container.ts:78](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L78)

Add elements to this container (drawn on top of the current children).
An element that is already in a container/canvas is taken out of it first (adding a current child moves it to the front).

    addChild( element );
    addChild( element1, element2 );
    addChild( [ element1, element2 ] );

Throws if an element was destroyed (with `destroy()`), or when adding a container to itself or to one of its children.

##### Parameters

###### elements

...[`Element`](Element.md)[]

Either `Element` or `...Element` or `Element[]`.

##### Returns

`void`

##### Inherited from

[`Container`](Container.md).[`addChild`](Container.md#addchild)

---

### addEventListener()

> **addEventListener**(`type`, `listener`): `boolean`

Defined in: [source/event\_dispatcher.ts:48](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/event_dispatcher.ts#L48)

'listener' will receive a 'data' argument when its called.
What 'data' is, depends on the event type.

#### Parameters

##### type

`string`

Type of the event.

##### listener

`EventListener`

A function to be called when the event is dispatched.

#### Returns

`boolean`

If it was successfully added (`false` when it isn't a function, or was already added).

#### Inherited from

[`Container`](Container.md).[`addEventListener`](Container.md#addeventlistener)

---

### addToPosition()

> **addToPosition**(`x`, `y`): `void`

Defined in: [source/element.ts:736](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L736)

Adds to the current position.

#### Parameters

##### x

`number`

##### y

`number`

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`addToPosition`](Container.md#addtoposition)

---

### bringToFront()

> **bringToFront**(`element`): `void`

Defined in: [source/container.ts:242](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L242)

Move a child element to the front (drawn on top of the other children).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`bringToFront`](Container.md#bringtofront)

---

### calculateDimensions()

> **calculateDimensions**(): `void`

Defined in: [source/container.ts:401](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L401)

Calculate the width/height of the container, from the area its children cover (their boxes: `left`, `top`,
`right` and `bottom`). Doesn't consider the scale or rotation of the children. It's called when the size is read after children were
added/removed (once, not for each child, so a container with many children doesn't go through all of them each
time one is added). Call it to measure again after the children moved.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`calculateDimensions`](Container.md#calculatedimensions)

---

### checkCollision()

> **checkCollision**(`other`): `boolean`

Defined in: [source/element.ts:335](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L335)

Check collision between two elements.

#### Parameters

##### other

[`Element`](Element.md)

#### Returns

`boolean`

#### Inherited from

[`Container`](Container.md).[`checkCollision`](Container.md#checkcollision)

---

### clone()

> **clone**(): `Bullet`

Defined in: [source/bullet.ts:114](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L114)

Create a clone of this element.

#### Returns

`Bullet`

#### Overrides

[`Container`](Container.md).[`clone`](Container.md#clone)

---

### destroy()

> **destroy**(): `void`

Defined in: [source/bullet.ts:101](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L101)

Clear the target reference, before removing.
Dispatch the `destroy` event as well.

#### Returns

`void`

#### Overrides

[`Container`](Container.md).[`destroy`](Container.md#destroy)

---

### destroyAllChildren()

> **destroyAllChildren**(): `void`

Defined in: [source/container.ts:183](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L183)

Destroy all of this container's children (see `Element.destroy()`), but keep the container. Useful when the
container stays in the game, for example a layer that sets the drawing order, and its elements are thrown away
(when restarting a level).

Like `destroy()`, the children stop colliding right away, but they're only taken out of the container at the end
of the frame (until then they're still in `getAllChildren()`).

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`destroyAllChildren`](Container.md#destroyallchildren)

---

### dispatchEvent()

> **dispatchEvent**(`type`, `data?`): `void`

Defined in: [source/event\_dispatcher.ts:125](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/event_dispatcher.ts#L125)

Dispatches an event, which will trigger the listeners of that event.

#### Parameters

##### type

`string`

Type of the event to dispatch.

##### data?

`any`

Data to be sent to every listener.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`dispatchEvent`](Container.md#dispatchevent)

---

### dispatchMouseClickEvent()

> **dispatchMouseClickEvent**(`event`): `void`

Defined in: [source/element.ts:431](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L431)

#### Parameters

##### event

`MouseEvent`

Either a mouse up, mouse down or click event.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`dispatchMouseClickEvent`](Container.md#dispatchmouseclickevent)

---

### dispatchMouseMoveEvent()

> **dispatchMouseMoveEvent**(): `void`

Defined in: [source/element.ts:420](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L420)

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`dispatchMouseMoveEvent`](Container.md#dispatchmousemoveevent)

---

### dispatchMouseOutEvent()

> **dispatchMouseOutEvent**(): `void`

Defined in: [source/element.ts:412](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L412)

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`dispatchMouseOutEvent`](Container.md#dispatchmouseoutevent)

---

### dispatchMouseOverEvent()

> **dispatchMouseOverEvent**(): `void`

Defined in: [source/element.ts:404](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L404)

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`dispatchMouseOverEvent`](Container.md#dispatchmouseoverevent)

---

### draw()

> **draw**(`renderer`): `void`

Defined in: [source/container.ts:321](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L321)

Draw all the elements in the container.

#### Parameters

##### renderer

[`Renderer`](../interfaces/Renderer.md)

What draws on the canvas.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`draw`](Container.md#draw)

---

### drawElement()

> **drawElement**(`renderer`): `void`

Defined in: [source/container.ts:344](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L344)

Normally draws the element, but in the case of the container just draw its children.

#### Parameters

##### renderer

[`Renderer`](../interfaces/Renderer.md)

What draws on the canvas.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`drawElement`](Container.md#drawelement)

---

### getAllChildren()

> **getAllChildren**(): readonly [`Element`](Element.md)[]

Defined in: [source/container.ts:194](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L194)

Get all the children elements (in the drawing order, from the back to the front).
It's the container's own list, so it changes when children are added/removed. Copy it (with `slice()`) to keep
the current children.

#### Returns

readonly [`Element`](Element.md)[]

#### Inherited from

[`Container`](Container.md).[`getAllChildren`](Container.md#getallchildren)

---

### getBoundingBox()

> **getBoundingBox**(): `object`

Defined in: [source/element.ts:841](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L841)

The element's axis-aligned bounding box in top-left form (does not consider rotation or scale).
Unlike `toAxisAligned()` (which is rotation-aware and returns min/max), this is the simple
top-left box that top-left/grid based ports usually want.

#### Returns

`object`

##### height

> **height**: `number`

##### width

> **width**: `number`

##### x

> **x**: `number`

##### y

> **y**: `number`

#### Inherited from

[`Container`](Container.md).[`getBoundingBox`](Container.md#getboundingbox)

---

### getVertices()

> **getVertices**(): [`Vertices`](../Game-Engine/namespaces/CollisionDetection/type-aliases/Vertices.md)[]

Defined in: [source/container.ts:565](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L565)

Get the vertices of the children (a list with a polygon for each, calculated first when they're out of date).

#### Returns

[`Vertices`](../Game-Engine/namespaces/CollisionDetection/type-aliases/Vertices.md)[]

#### Inherited from

[`Container`](Container.md).[`getVertices`](Container.md#getvertices)

---

### hasListeners()

> **hasListeners**(`type`): `boolean`

Defined in: [source/event\_dispatcher.ts:146](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/event_dispatcher.ts#L146)

Check if there are listeners to a particular event type.

#### Parameters

##### type

`string`

The event type to check.

#### Returns

`boolean`

If there are listeners or not.

#### Inherited from

[`Container`](Container.md).[`hasListeners`](Container.md#haslisteners)

---

### intersect()

> **intersect**(`x`, `y`): [`Element`](Element.md)[]

Defined in: [source/container.ts:351](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L351)

Check if the given x/y position intersects with any of this container's children. Returns all the elements it intersects.

#### Parameters

##### x

`number`

##### y

`number`

#### Returns

[`Element`](Element.md)[]

#### Inherited from

[`Container`](Container.md).[`intersect`](Container.md#intersect)

---

### isDestroyed()

> **isDestroyed**(): `boolean`

Defined in: [source/element.ts:558](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L558)

Tells if this element was destroyed (with `destroy()`).
A detached element (with `removeChild()`) isn't destroyed.

#### Returns

`boolean`

#### Inherited from

[`Container`](Container.md).[`isDestroyed`](Container.md#isdestroyed)

---

### logic()

> **logic**(`deltaTime`): `void`

Defined in: [source/bullet.ts:93](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L93)

#### Parameters

##### deltaTime

`number`

Time elapsed since the last update.

#### Returns

`void`

#### Overrides

[`Container`](Container.md).[`logic`](Container.md#logic)

---

### mouseClickEvents()

> **mouseClickEvents**(`x`, `y`, `event`): `boolean`

Defined in: [source/container.ts:372](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L372)

The front child under the mouse that listens to the event gets it (and it reaches this container through it).
When no child listens to it, this container gets it if the mouse is over one of its children.

#### Parameters

##### x

`number`

##### y

`number`

##### event

`MouseEvent`

#### Returns

`boolean`

If an element got the event.

#### Inherited from

[`Container`](Container.md).[`mouseClickEvents`](Container.md#mouseclickevents)

---

### overlaps()

> **overlaps**(`other`): `boolean`

Defined in: [source/element.ts:357](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L357)

Tells if this element overlaps another one right now, for a game that checks it in its own logic (the player
against the cars, after moving them). It uses the current position, scale and rotation of both elements and of
the containers they're in, and the same shapes as the collision detection (a circle is a 16-sided polygon, a
container is the shapes of its children). It doesn't consider `category`/`collidesWith`, and it doesn't dispatch
the `collision` event. A destroyed element doesn't overlap anything.

    if ( player.overlaps( car ) ) {
        loseLife();
    }

#### Parameters

##### other

[`Element`](Element.md)

#### Returns

`boolean`

#### Inherited from

[`Container`](Container.md).[`overlaps`](Container.md#overlaps)

---

### removeAllChildren()

> **removeAllChildren**(): `void`

Defined in: [source/container.ts:164](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L164)

Detach all of this container's children, right away (see `removeChild()`).
To destroy the children instead, call `destroyAllChildren()` (or `destroy()` to destroy the container as well).

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`removeAllChildren`](Container.md#removeallchildren)

---

### removeAllEventListeners()

> **removeAllEventListeners**(): `void`

Defined in: [source/event\_dispatcher.ts:109](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/event_dispatcher.ts#L109)

Remove all the event listeners.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`removeAllEventListeners`](Container.md#removealleventlisteners)

---

### removeChild()

#### Call Signature

> **removeChild**(`children`): `boolean`

Defined in: [source/container.ts:117](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L117)

Detach elements from this container, right away. They're no longer drawn, updated or considered in the collision
detection, but they aren't destroyed, so they can be added again later. Elements that aren't children of this
container are ignored. To destroy an element, call its `destroy()` method instead.

    removeChild( element );
    removeChild( element1, element2 );
    removeChild( [ element1, element2 ] );

##### Parameters

###### children

[`Element`](Element.md) \| readonly [`Element`](Element.md)[]

##### Returns

`boolean`

If any of the elements was a child (and was detached).

##### Inherited from

[`Container`](Container.md).[`removeChild`](Container.md#removechild)

#### Call Signature

> **removeChild**(...`elements`): `boolean`

Defined in: [source/container.ts:118](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L118)

Detach elements from this container, right away. They're no longer drawn, updated or considered in the collision
detection, but they aren't destroyed, so they can be added again later. Elements that aren't children of this
container are ignored. To destroy an element, call its `destroy()` method instead.

    removeChild( element );
    removeChild( element1, element2 );
    removeChild( [ element1, element2 ] );

##### Parameters

###### elements

...[`Element`](Element.md)[]

##### Returns

`boolean`

If any of the elements was a child (and was detached).

##### Inherited from

[`Container`](Container.md).[`removeChild`](Container.md#removechild)

---

### removeEventListener()

> **removeEventListener**(`type`, `listener?`): `boolean`

Defined in: [source/event\_dispatcher.ts:74](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/event_dispatcher.ts#L74)

Removes a specific listener of an event type, or all the listeners for that type (if 'listener' is not provided).

#### Parameters

##### type

`string`

The event type.

##### listener?

`EventListener`

The listener function to remove. If not provided then remove all the functions associated with the event type.

#### Returns

`boolean`

If it was successfully removed.

#### Inherited from

[`Container`](Container.md).[`removeEventListener`](Container.md#removeeventlistener)

---

### resetInterpolation()

> **resetInterpolation**(): `void`

Defined in: [source/element.ts:296](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L296)

With a fixed update rate (see `Game.setFixedTimestep()`), the elements are drawn between where they were in
the last two steps, so they move smoothly. After moving an element to a new place at once (a respawn, or
starting a level), call this to draw it right there, instead of moving there smoothly during the next step.
Elements are reset when they're added to a container/canvas.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`resetInterpolation`](Container.md#resetinterpolation)

---

### rotate()

> **rotate**(`radians`): `void`

Defined in: [source/element.ts:512](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L512)

Rotate the element to a given angle, in radians.

#### Parameters

##### radians

`number`

Rotation in radians.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`rotate`](Container.md#rotate)

---

### rotateDegrees()

> **rotateDegrees**(`degrees`): `void`

Defined in: [source/element.ts:521](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L521)

Rotate the element to a given angle, in degrees.

#### Parameters

##### degrees

`number`

Rotation in degrees.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`rotateDegrees`](Container.md#rotatedegrees)

---

### sendToBack()

> **sendToBack**(`element`): `void`

Defined in: [source/container.ts:256](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L256)

Move a child element to the back (drawn behind the other children).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`sendToBack`](Container.md#sendtoback)

---

### setAngle()

> **setAngle**(`angle`): `void`

Defined in: [source/bullet.ts:73](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L73)

The bullet will travel in a set direction, based on the angle given.

#### Parameters

##### angle

`number`

In radians.

#### Returns

`void`

---

### setChildIndex()

> **setChildIndex**(`element`, `index`): `void`

Defined in: [source/container.ts:270](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L270)

Move a child element to a specific draw position (0 is the back, higher values are more to the front).

#### Parameters

##### element

[`Element`](Element.md)

##### index

`number`

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`setChildIndex`](Container.md#setchildindex)

---

### setDimensions()

> **setDimensions**(`width`, `height`): `void`

Defined in: [source/container.ts:465](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L465)

Set the width and height at the same time.

#### Parameters

##### width

`number`

##### height

`number`

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`setDimensions`](Container.md#setdimensions)

---

### setPosition()

> **setPosition**(`x`, `y`): `void`

Defined in: [source/element.ts:726](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/element.ts#L726)

Move the unit to the given x/y position.

#### Parameters

##### x

`number`

##### y

`number`

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`setPosition`](Container.md#setposition)

---

### setTarget()

> **setTarget**(`target`): `void`

Defined in: [source/bullet.ts:84](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/bullet.ts#L84)

The bullet will follow the target, until it hits.

#### Parameters

##### target

[`Element`](Element.md)

The element to go to.

#### Returns

`void`

---

### toAxisAligned()

> **toAxisAligned**(): \{ `maxX`: `number`; `maxY`: `number`; `minX`: `number`; `minY`: `number`; \} \| `null`

Defined in: [source/container.ts:482](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L482)

Calculates an axis-aligned rectangle from the rotated shape.

#### Returns

\{ `maxX`: `number`; `maxY`: `number`; `minX`: `number`; `minY`: `number`; \} \| `null`

#### Inherited from

[`Container`](Container.md).[`toAxisAligned`](Container.md#toaxisaligned)

---

### updateVertices()

> **updateVertices**(`parent?`): `void`

Defined in: [source/container.ts:552](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/container.ts#L552)

Calculate the vertices of the children (a container is the shapes of its children), in its transform.

#### Parameters

##### parent?

`Readonly`\<[`Matrix`](../Game-Engine/namespaces/Transform/interfaces/Matrix.md)\> = `Transform.IDENTITY`

The transform of its container, from the canvas.

#### Returns

`void`

#### Inherited from

[`Container`](Container.md).[`updateVertices`](Container.md#updatevertices)
