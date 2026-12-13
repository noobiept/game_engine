[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / SpatialPartition

# Class: SpatialPartition

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:67](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L67)

Useful when there's lots of elements in the game.
Need to make sure no element is bigger than the size of a partition.

The canvas is divided in a grid of `partitions` x `partitions` cells, and each element is placed in the cell of its center position,
so an element only needs to be compared with the elements in the same and neighbor cells.
Elements whose center is outside the canvas (by more than a partition) aren't considered.

Only the elements that can collide are compared (one of them collides with the other's category): the elements of
the same `category` and `collidesWith` are in a grid of their own, and two of these groups are compared from the
cells of the smaller one. So many bullets that hit a few ships are only compared with the ships near them, and not
with each other.

Basic Usage:

    const width = 400;
    const height = 400;

    const collision = new Game.CollisionDetection.SpatialPartition({
            canvasWidth: width,
            canvasHeight: height,
            partitions: 10
        });
    Game.init({ container: document.body, width, height, collision });

Examples -- `collision_spatial_partition`, `bullet_hell`

## Implements

- [`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md)

## Constructors

### Constructor

> **new SpatialPartition**(`args`): `SpatialPartition`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:79](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L79)

Throws if `partitions` isn't a positive integer, or the canvas dimensions aren't positive numbers.

#### Parameters

##### args

[`SpatialPartitionArgs`](../interfaces/SpatialPartitionArgs.md)

#### Returns

`SpatialPartition`

## Properties

### \_checking

> `protected` **\_checking**: `boolean`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:73](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L73)

---

### \_elements

> `protected` **\_elements**: `Set`\<[`Element`](Element.md)\>

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:72](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L72)

---

### \_grid\_size

> **\_grid\_size**: `number`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:68](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L68)

---

### \_groups

> `protected` **\_groups**: `Map`\<`string`, `Group`\>

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:71](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L71)

---

### \_partition\_height

> **\_partition\_height**: `number`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:70](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L70)

---

### \_partition\_width

> **\_partition\_width**: `number`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:69](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L69)

---

### \_pending

> `protected` **\_pending**: `Set`\<[`Element`](Element.md)\>

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:74](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L74)

## Methods

### \_canCollide()

> `protected` **\_canCollide**(`element`): `any`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:325](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L325)

If the element is still part of the collision detection (it may have been removed by a collision listener).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`any`

---

### \_checkGroup()

> `protected` **\_checkGroup**(`group`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:242](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L242)

Compare the elements of a group with each other: each one with the ones after it in its cell, and with the ones in
half of the neighbor cells (the other half compares with it).

#### Parameters

##### group

`Group`

#### Returns

`void`

---

### \_checkGroups()

> `protected` **\_checkGroups**(`few`, `many`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:284](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L284)

Compare each element of a group with the elements of another group in its cell and in the neighbor cells.

#### Parameters

##### few

`Group`

The smaller group (the one gone through).

##### many

`Group`

The other.

#### Returns

`void`

---

### \_getData()

> `protected` **\_getData**(`element`): `PartitionData` \| `null`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:312](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L312)

The element's data, if it was created by this object.

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`PartitionData` \| `null`

---

### \_getGroup()

> `protected` **\_getGroup**(`category`, `collidesWith`): `Group`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:398](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L398)

The group of a category and collidesWith (a new one, when there's none yet).

#### Parameters

##### category

`number`

##### collidesWith

`number`

#### Returns

`Group`

---

### \_leaveGroup()

> `protected` **\_leaveGroup**(`data`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:419](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L419)

Take the element out of its group (the group is removed once it has no elements).

#### Parameters

##### data

`PartitionData`

#### Returns

`void`

---

### \_link()

> `protected` **\_link**(`element`, `data`, `column`, `line`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:438](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L438)

Add the element to the start of a cell's linked list (in the grid of its group).

#### Parameters

##### element

[`Element`](Element.md)

##### data

`PartitionData`

##### column

`number`

##### line

`number`

#### Returns

`void`

---

### \_sync()

> `protected` **\_sync**(`element`, `data`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:337](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L337)

Put the element in its group and in the cell of its current position, or take it out of the grids (when it's no
longer registered, its category is 0, or it's outside the canvas).

#### Parameters

##### element

[`Element`](Element.md)

##### data

`PartitionData`

#### Returns

`void`

---

### \_unlink()

> `protected` **\_unlink**(`element`, `data`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:463](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L463)

Take the element out of its cell's linked list (if it's in one).

#### Parameters

##### element

[`Element`](Element.md)

##### data

`PartitionData`

#### Returns

`void`

---

### add()

> **add**(`element`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:107](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L107)

Add an element to a partition in the grid of its group, based on its current x/y position.

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

#### Implementation of

[`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md).[`add`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md#add)

---

### checkCollision()

> **checkCollision**(): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:154](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L154)

#### Returns

`void`

#### Implementation of

[`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md).[`checkCollision`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md#checkcollision)

---

### checkElement()

> **checkElement**(`element`, `other`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:203](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L203)

#### Parameters

##### element

[`Element`](Element.md)

The element to be compared with.

##### other

[`Element`](Element.md) \| `null`

First element of the partition linked list.

#### Returns

`void`

---

### clear()

> **clear**(): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:219](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L219)

Remove all the elements (the object can still be used).

#### Returns

`void`

#### Implementation of

[`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md).[`clear`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md#clear)

---

### remove()

> **remove**(`element`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:142](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L142)

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

#### Implementation of

[`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md).[`remove`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md#remove)

---

### update()

> **update**(`element`): `void`

Defined in: [source/collision-detection/collision\_spatial\_partition.ts:134](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_spatial_partition.ts#L134)

Move the element to the partition of its current position (and to the group of its category and collidesWith).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

#### Implementation of

[`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md).[`update`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md#update)
