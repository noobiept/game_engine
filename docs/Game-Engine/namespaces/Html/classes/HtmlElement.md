[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Html](../README.md) / HtmlElement

# Class: HtmlElement

Defined in: [source/html.ts:43](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L43)

Generic html element, serves as base for the rest of the classes.

## Extended by

- [`HtmlContainer`](HtmlContainer.md)
- [`Value`](Value.md)
- [`MultipleOptions`](MultipleOptions.md)
- [`Range`](Range.md)
- [`Text`](Text.md)

## Constructors

### Constructor

> **new HtmlElement**(`args?`): `HtmlElement`

Defined in: [source/html.ts:49](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L49)

#### Parameters

##### args?

[`HtmlElementArgs`](../interfaces/HtmlElementArgs.md)

#### Returns

`HtmlElement`

## Properties

### \_cleared

> `protected` **\_cleared**: `boolean`

Defined in: [source/html.ts:47](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L47)

---

### \_is\_active

> `protected` **\_is\_active**: `boolean`

Defined in: [source/html.ts:45](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L45)

---

### \_pre\_text

> `protected` **\_pre\_text**: `HTMLElement` \| `null`

Defined in: [source/html.ts:46](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L46)

---

### container

> **container**: `HTMLElement`

Defined in: [source/html.ts:44](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L44)

## Methods

### \_labelWithPreText()

> `protected` **\_labelWithPreText**(`control`): `void`

Defined in: [source/html.ts:139](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L139)

Label a control with the pre text (when there's one), so screen readers name it after it.

#### Parameters

##### control

`HTMLElement`

#### Returns

`void`

---

### \_setDisabled()

> `protected` **\_setDisabled**(`_disabled`): `void`

Defined in: [source/html.ts:132](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L132)

Disable (or enable) the element's controls, when it's set inactive (or active).

#### Parameters

##### \_disabled

`boolean`

#### Returns

`void`

---

### addEvents()

> **addEvents**(): `void`

Defined in: [source/html.ts:148](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L148)

Activates the element's event handlers.

#### Returns

`void`

---

### clear()

> **clear**(): `void`

Defined in: [source/html.ts:162](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L162)

Calls this to remove the element.

#### Returns

`void`

---

### isActive()

> **isActive**(): `boolean`

Defined in: [source/html.ts:125](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L125)

Check if the element is active or not currently.

#### Returns

`boolean`

---

### isCleared()

> **isCleared**(): `boolean`

Defined in: [source/html.ts:175](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L175)

Tells if the element was cleared (with `clear()`).

#### Returns

`boolean`

---

### removeEvents()

> **removeEvents**(): `void`

Defined in: [source/html.ts:155](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L155)

Deactivate the element's event handlers.

#### Returns

`void`

---

### setActive()

> **setActive**(`yesNo`): `void`

Defined in: [source/html.ts:102](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L102)

When the element is inactive, its events are disabled, so are its controls (buttons and inputs), and a
`.Game-inactive` css class is applied.

#### Parameters

##### yesNo

`boolean`

Whether to set it active or not.

#### Returns

`void`
