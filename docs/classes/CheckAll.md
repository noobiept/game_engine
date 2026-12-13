[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / CheckAll

# Class: CheckAll

Defined in: [source/collision-detection/collision\_check\_all.ts:34](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L34)

Checks every pair of elements that can collide (one of them collides with the other's category). Useful when
there's a small number of elements in the game.

The elements are kept in groups of the same `category` and `collidesWith`, so the elements that can't collide (the
bullets of a group with each other) aren't compared at all.

## Implements

- [`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md)

## Constructors

### Constructor

> **new CheckAll**(): `CheckAll`

Defined in: [source/collision-detection/collision\_check\_all.ts:38](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L38)

#### Returns

`CheckAll`

## Properties

### \_elements

> **\_elements**: `Set`\<[`Element`](Element.md)\>

Defined in: [source/collision-detection/collision\_check\_all.ts:35](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L35)

---

### \_groups

> `protected` **\_groups**: `Map`\<`string`, `Group`\>

Defined in: [source/collision-detection/collision\_check\_all.ts:36](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L36)

## Methods

### \_canCollide()

> `protected` **\_canCollide**(`element`): `boolean`

Defined in: [source/collision-detection/collision\_check\_all.ts:220](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L220)

If the element is still part of the collision detection (it may have been removed by a collision listener).

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`boolean`

---

### \_checkBetween()

> `protected` **\_checkBetween**(`first`, `second`): `void`

Defined in: [source/collision-detection/collision\_check\_all.ts:148](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L148)

Check each element of a group with each element of another.

#### Parameters

##### first

[`Element`](Element.md)[]

##### second

[`Element`](Element.md)[]

#### Returns

`void`

---

### \_checkWithin()

> `protected` **\_checkWithin**(`elements`): `void`

Defined in: [source/collision-detection/collision\_check\_all.ts:124](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L124)

Check every pair of the elements of a group.

#### Parameters

##### elements

[`Element`](Element.md)[]

#### Returns

`void`

---

### \_getData()

> `protected` **\_getData**(`element`): `CheckAllData` \| `null`

Defined in: [source/collision-detection/collision\_check\_all.ts:207](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L207)

The element's data, if it was created by this object.

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`CheckAllData` \| `null`

---

### \_regroup()

> `protected` **\_regroup**(`element`, `data`): `void`

Defined in: [source/collision-detection/collision\_check\_all.ts:166](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L166)

Put the element in the group of its category and collidesWith (or in none, when it isn't registered, or its
category is 0).

#### Parameters

##### element

[`Element`](Element.md)

##### data

`CheckAllData`

#### Returns

`void`

---

### add()

> **add**(`element`): `void`

Defined in: [source/collision-detection/collision\_check\_all.ts:43](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L43)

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

Defined in: [source/collision-detection/collision\_check\_all.ts:85](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L85)

Checks the collision between all the elements that can collide.

#### Returns

`void`

#### Implementation of

[`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md).[`checkCollision`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md#checkcollision)

---

### clear()

> **clear**(): `void`

Defined in: [source/collision-detection/collision\_check\_all.ts:107](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L107)

#### Returns

`void`

#### Implementation of

[`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md).[`clear`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md#clear)

---

### remove()

> **remove**(`element`): `void`

Defined in: [source/collision-detection/collision\_check\_all.ts:70](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L70)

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

Defined in: [source/collision-detection/collision\_check\_all.ts:62](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/collision-detection/collision_check_all.ts#L62)

The element's category or collidesWith may have changed.

#### Parameters

##### element

[`Element`](Element.md)

#### Returns

`void`

#### Implementation of

[`CollisionDetectionAlgorithm`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md).[`update`](../Game-Engine/namespaces/CollisionDetection/interfaces/CollisionDetectionAlgorithm.md#update)
