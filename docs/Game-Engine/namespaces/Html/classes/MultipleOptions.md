[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Html](../README.md) / MultipleOptions

# Class: MultipleOptions

Defined in: [source/html.ts:549](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L549)

Multiple options button. The options are `<button>` elements (the selected one is pressed, `aria-pressed`), in a
group named after the `preText`.

## Extends

- [`HtmlElement`](HtmlElement.md)

## Constructors

### Constructor

> **new MultipleOptions**(`args`): `MultipleOptions`

Defined in: [source/html.ts:554](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L554)

#### Parameters

##### args

[`MultipleOptionsArgs`](../interfaces/MultipleOptionsArgs.md)

#### Returns

`MultipleOptions`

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

### click\_ref

> `protected` **click\_ref**: ((`event`) => `any`) \| `null`

Defined in: [source/html.ts:551](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L551)

---

### container

> **container**: `HTMLElement`

Defined in: [source/html.ts:44](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L44)

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`container`](HtmlElement.md#container)

---

### elements

> `protected` **elements**: `HTMLButtonElement`[]

Defined in: [source/html.ts:550](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L550)

---

### selected

> `protected` **selected**: `HTMLButtonElement` \| `null`

Defined in: [source/html.ts:552](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L552)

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

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`_labelWithPreText`](HtmlElement.md#_labelwithpretext)

---

### \_setDisabled()

> `protected` **\_setDisabled**(`disabled`): `void`

Defined in: [source/html.ts:627](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L627)

Disable (or enable) the element's controls, when it's set inactive (or active).

#### Parameters

##### disabled

`boolean`

#### Returns

`void`

#### Overrides

[`HtmlElement`](HtmlElement.md).[`_setDisabled`](HtmlElement.md#_setdisabled)

---

### addEvents()

> **addEvents**(): `void`

Defined in: [source/html.ts:636](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L636)

add the click event handler on the options.

#### Returns

`void`

#### Overrides

[`HtmlElement`](HtmlElement.md).[`addEvents`](HtmlElement.md#addevents)

---

### clear()

> **clear**(): `void`

Defined in: [source/html.ts:662](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L662)

Clear the object.

#### Returns

`void`

#### Overrides

[`HtmlElement`](HtmlElement.md).[`clear`](HtmlElement.md#clear)

---

### getValue()

> **getValue**(): `string` \| `undefined`

Defined in: [source/html.ts:623](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L623)

Get the string value of the currently selected option.

#### Returns

`string` \| `undefined`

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

Defined in: [source/html.ts:649](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L649)

Remove the click event handlers from the options elements.

#### Returns

`void`

#### Overrides

[`HtmlElement`](HtmlElement.md).[`removeEvents`](HtmlElement.md#removeevents)

---

### select()

> **select**(`position`): `void`

Defined in: [source/html.ts:603](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/html.ts#L603)

Select the active option by position.

#### Parameters

##### position

`number`

The position to select.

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

#### Inherited from

[`HtmlElement`](HtmlElement.md).[`setActive`](HtmlElement.md#setactive)
