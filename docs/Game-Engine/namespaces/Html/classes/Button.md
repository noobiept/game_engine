[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Html](../README.md) / Button

# Class: Button

Defined in: [source/html.ts:347](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L347)

An html button (a `<button>` element, with the value as its text).

## Extends

- [`Value`](Value.md)

## Extended by

- [`Boolean`](Boolean.md)
- [`TwoState`](TwoState.md)

## Constructors

### Constructor

> **new Button**(`args`): `Button`

Defined in: [source/html.ts:351](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L351)

#### Parameters

##### args

[`ButtonArgs`](../interfaces/ButtonArgs.md)

#### Returns

`Button`

#### Overrides

[`Value`](Value.md).[`constructor`](Value.md#constructor)

## Properties

### \_cleared

> `protected` **\_cleared**: `boolean`

Defined in: [source/html.ts:47](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L47)

#### Inherited from

[`Value`](Value.md).[`_cleared`](Value.md#_cleared)

---

### \_is\_active

> `protected` **\_is\_active**: `boolean`

Defined in: [source/html.ts:45](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L45)

#### Inherited from

[`Value`](Value.md).[`_is_active`](Value.md#_is_active)

---

### \_pre\_text

> `protected` **\_pre\_text**: `HTMLElement` \| `null`

Defined in: [source/html.ts:46](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L46)

#### Inherited from

[`Value`](Value.md).[`_pre_text`](Value.md#_pre_text)

---

### click\_ref

> `protected` **click\_ref**: ((`event`) => `any`) \| `null`

Defined in: [source/html.ts:349](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L349)

---

### container

> **container**: `HTMLElement`

Defined in: [source/html.ts:44](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L44)

#### Inherited from

[`Value`](Value.md).[`container`](Value.md#container)

---

### element

> **element**: `HTMLButtonElement`

Defined in: [source/html.ts:348](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L348)

#### Overrides

[`Value`](Value.md).[`element`](Value.md#element)

---

### value

> `protected` **value**: `any`

Defined in: [source/html.ts:287](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L287)

#### Inherited from

[`Value`](Value.md).[`value`](Value.md#value)

## Methods

### \_createElement()

> `protected` **\_createElement**(): `HTMLButtonElement`

Defined in: [source/html.ts:375](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L375)

Create the element that shows the value: a `<button>`, so the player can go to it with `Tab` and click it with
`Enter` and `Space`, and screen readers announce it as a button.

#### Returns

`HTMLButtonElement`

#### Overrides

[`Value`](Value.md).[`_createElement`](Value.md#_createelement)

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

[`Value`](Value.md).[`_labelWithPreText`](Value.md#_labelwithpretext)

---

### \_setDisabled()

> `protected` **\_setDisabled**(`disabled`): `void`

Defined in: [source/html.ts:383](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L383)

Disable (or enable) the element's controls, when it's set inactive (or active).

#### Parameters

##### disabled

`boolean`

#### Returns

`void`

#### Overrides

[`Value`](Value.md).[`_setDisabled`](Value.md#_setdisabled)

---

### addEvents()

> **addEvents**(): `void`

Defined in: [source/html.ts:390](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L390)

Add the click event handler.

#### Returns

`void`

#### Overrides

[`Value`](Value.md).[`addEvents`](Value.md#addevents)

---

### clear()

> **clear**(): `void`

Defined in: [source/html.ts:408](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L408)

Clear the object (don't use it after this).

#### Returns

`void`

#### Overrides

[`Value`](Value.md).[`clear`](Value.md#clear)

---

### getValue()

> **getValue**(): `any`

Defined in: [source/html.ts:324](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L324)

#### Returns

`any`

The current value set.

#### Inherited from

[`Value`](Value.md).[`getValue`](Value.md#getvalue)

---

### isActive()

> **isActive**(): `boolean`

Defined in: [source/html.ts:125](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L125)

Check if the element is active or not currently.

#### Returns

`boolean`

#### Inherited from

[`Value`](Value.md).[`isActive`](Value.md#isactive)

---

### isCleared()

> **isCleared**(): `boolean`

Defined in: [source/html.ts:175](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L175)

Tells if the element was cleared (with `clear()`).

#### Returns

`boolean`

#### Inherited from

[`Value`](Value.md).[`isCleared`](Value.md#iscleared)

---

### removeEvents()

> **removeEvents**(): `void`

Defined in: [source/html.ts:399](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L399)

Remove the click event handler.

#### Returns

`void`

#### Overrides

[`Value`](Value.md).[`removeEvents`](Value.md#removeevents)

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

[`Value`](Value.md).[`setActive`](Value.md#setactive)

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

#### Inherited from

[`Value`](Value.md).[`setValue`](Value.md#setvalue)
