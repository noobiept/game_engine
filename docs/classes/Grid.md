[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Grid

# Class: Grid

Defined in: [source/grid.ts:25](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L25)

Generic grid, to hold any value in a 2d array. Values are added/retrieved by a column/line position.

Basic Usage:

    const grid = new Game.Grid({
            columns: 20,
            lines: 20
        });
    const value = 100;
    const column = 5;
    const line = 10;

    grid.add( value, column, line );

Examples -- `tower_defense`

## Extended by

- [`ElementGrid`](ElementGrid.md)

## Constructors

### Constructor

> **new Grid**(`args`): `Grid`

Defined in: [source/grid.ts:33](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L33)

Throws a `RangeError` if the number of columns/lines isn't a positive integer.

#### Parameters

##### args

[`GridArgs`](../interfaces/GridArgs.md)

#### Returns

`Grid`

## Properties

### \_grid

> `protected` **\_grid**: `any`[][]

Defined in: [source/grid.ts:26](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L26)

---

### columns

> **columns**: `number`

Defined in: [source/grid.ts:27](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L27)

---

### lines

> **lines**: `number`

Defined in: [source/grid.ts:28](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L28)

## Methods

### add()

> **add**(`value`, `column`, `line`): `any`

Defined in: [source/grid.ts:68](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L68)

Adds a value to a given column/line position.
Throws an exception if its an invalid column/line position.

#### Parameters

##### value

`any`

Any value to add to the grid.

##### column

`number`

Column position.

##### line

`number`

Line position.

#### Returns

`any`

The previous value.

---

### get()

> **get**(`column`, `line`): `any`

Defined in: [source/grid.ts:140](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L140)

Get the value from a column/line position of the grid.
Throws an exception if its an invalid column/line position.

#### Parameters

##### column

`number`

The column position.

##### line

`number`

The line position.

#### Returns

`any`

The value on that position. The default value is `null`, so if there was no value set previously, that's what you'll get.

---

### getEmptyPositions()

> **getEmptyPositions**(): `object`[]

Defined in: [source/grid.ts:249](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L249)

#### Returns

`object`[]

An array with all the empty column/line positions of this grid (the array will be empty if there aren't any empty positions).

---

### getNeighbors()

> **getNeighbors**(`refColumn`, `refLine`, `range?`): `any`[]

Defined in: [source/grid.ts:275](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L275)

Get the neighbor values around the given position.
Throws an exception if the reference position is invalid.

#### Parameters

##### refColumn

`number`

The reference column position.

##### refLine

`number`

The reference line position.

##### range?

`number`

The range around the reference position to get.

#### Returns

`any`[]

The neighbor values.

---

### getRandomEmptyPosition()

> **getRandomEmptyPosition**(`random?`): \{ `column`: `number`; `line`: `number`; \} \| `null`

Defined in: [source/grid.ts:234](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L234)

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

\{ `column`: `number`; `line`: `number`; \} \| `null`

A random empty column/line position, or `null` if there aren't any empty positions.

---

### getRandomPosition()

> **getRandomPosition**(`random?`): `object`

Defined in: [source/grid.ts:220](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L220)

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

A random column/line position that is within the grid's dimensions.

##### column

> **column**: `number`

##### line

> **line**: `number`

---

### isEmpty()

> **isEmpty**(`column`, `line`): `boolean`

Defined in: [source/grid.ts:156](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L156)

Check if a given position is empty. A position is considered empty if it has the value `null`.
Throws an exception if its an invalid column/line position.

#### Parameters

##### column

`number`

The column position.

##### line

`number`

The line position.

#### Returns

`boolean`

If the position is empty or not.

---

### isInGrid()

> **isInGrid**(`column`, `line`): `boolean`

Defined in: [source/grid.ts:202](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L202)

Checks if a given column/line position is within the grid's dimensions.

#### Parameters

##### column

`number`

The column position.

##### line

`number`

The line position.

#### Returns

`boolean`

If this position is valid for this grid (is within it).

---

### move()

> **move**(`sourceColumn`, `sourceLine`, `destinationColumn`, `destinationLine`): `any`

Defined in: [source/grid.ts:90](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L90)

Move an value from one position to another.
Throws an exception if any of the positions are invalid.

#### Parameters

##### sourceColumn

`number`

The column of the source value.

##### sourceLine

`number`

The line of the source value.

##### destinationColumn

`number`

The column of the destination.

##### destinationLine

`number`

The line of the destination.

#### Returns

`any`

The previous value that was on the destination position.

---

### normalizePosition()

> **normalizePosition**(`column`, `line`): `object`

Defined in: [source/grid.ts:176](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L176)

Makes sure the position is within the grid's dimensions.
For example if you pass a column that is <0 then it will return a column with value 0 (since you can't have negative columns).

#### Parameters

##### column

`number`

The column position.

##### line

`number`

The line position.

#### Returns

`object`

The column/line position that is guaranteed to be within the grid's dimensions.

##### column

> **column**: `number`

##### line

> **line**: `number`

---

### remove()

> **remove**(`column`, `line`): `any`

Defined in: [source/grid.ts:120](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/grid.ts#L120)

Remove a value from the grid.
Throws an exception if its an invalid column/line position.

#### Parameters

##### column

`number`

The column position.

##### line

`number`

The line position.

#### Returns

`any`

The value that was removed.
