[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Html](../README.md) / Value

# Class: Value

Defined in: [source/html.ts:286](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L286)

Display a value.

## Extends

- [`HtmlElement`](HtmlElement.md)

## Extended by

- [`Button`](Button.md)

## Constructors

### Constructor

> **new Value**(`args`): `Value`

Defined in: [source/html.ts:290](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L290)

#### Parameters

##### args

[`ValueArgs`](../interfaces/ValueArgs.md)

#### Returns

`Value`

#### Overrides

[`HtmlElement`](HtmlElement.md).[`constructor`](HtmlElement.md#constructor)

## Properties

### \_cleared

> `protected` **\_cleared**: `boolean`

Defined in: [source/html.ts:47](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L47)

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`_cleared`](HtmlElement.md#_cleared)

---

### \_is\_active

> `protected` **\_is\_active**: `boolean`

Defined in: [source/html.ts:45](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L45)

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`_is_active`](HtmlElement.md#_is_active)

---

### \_pre\_text

> `protected` **\_pre\_text**: `HTMLElement` \| `null`

Defined in: [source/html.ts:46](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L46)

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`_pre_text`](HtmlElement.md#_pre_text)

---

### container

> **container**: `HTMLElement`

Defined in: [source/html.ts:44](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L44)

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`container`](HtmlElement.md#container)

---

### element

> **element**: `HTMLElement`

Defined in: [source/html.ts:288](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L288)

---

### value

> `protected` **value**: `any`

Defined in: [source/html.ts:287](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L287)

## Methods

### \_createElement()

> `protected` **\_createElement**(): `HTMLElement`

Defined in: [source/html.ts:305](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L305)

Create the element that shows the value (a `<span>`).

#### Returns

`HTMLElement`

---

### \_labelWithPreText()

> `protected` **\_labelWithPreText**(`control`): `void`

Defined in: [source/html.ts:139](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L139)

Label a control with the pre text (when there's one), so screen readers name it after it.

#### Parameters

##### control

`HTMLElement`

#### Returns

`void`

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`_labelWithPreText`](HtmlElement.md#_labelwithpretext)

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

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`_setDisabled`](HtmlElement.md#_setdisabled)

---

### addEvents()

> **addEvents**(): `void`

Defined in: [source/html.ts:148](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L148)

Activates the element's event handlers.

#### Returns

`void`

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`addEvents`](HtmlElement.md#addevents)

---

### clear()

> **clear**(): `void`

Defined in: [source/html.ts:331](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L331)

Clear the object (don't use it after this).

#### Returns

`void`

#### Overrides

[`HtmlElement`](HtmlElement.md).[`clear`](HtmlElement.md#clear)

---

### getValue()

> **getValue**(): `any`

Defined in: [source/html.ts:324](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L324)

#### Returns

`any`

The current value set.

---

### isActive()

> **isActive**(): `boolean`

Defined in: [source/html.ts:125](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L125)

Check if the element is active or not currently.

#### Returns

`boolean`

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`isActive`](HtmlElement.md#isactive)

---

### isCleared()

> **isCleared**(): `boolean`

Defined in: [source/html.ts:175](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L175)

Tells if the element was cleared (with `clear()`).

#### Returns

`boolean`

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`isCleared`](HtmlElement.md#iscleared)

---

### removeEvents()

> **removeEvents**(): `void`

Defined in: [source/html.ts:155](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L155)

Deactivate the element's event handlers.

#### Returns

`void`

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`removeEvents`](HtmlElement.md#removeevents)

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

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`setActive`](HtmlElement.md#setactive)

---

### setValue()

> **setValue**(`value`): `void`

Defined in: [source/html.ts:312](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L312)

#### Parameters

##### value

`any`

New value to be displayed.

#### Returns

`void`
