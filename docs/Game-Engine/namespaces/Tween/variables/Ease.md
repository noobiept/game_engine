[**Game Engine**](../../../../README.md)

---

[Game Engine](../../../../README.md) / [Tween](../README.md) / Ease

# Variable: Ease

> `const` **Ease**: `object`

Defined in: [source/tween.ts:449](https://github.com/noobiept/game_engine/blob/002ab7e9f1d7dcefcf4bc408221cf540f9dee537/source/tween.ts#L449)

Ease functions, which describe how the value of the properties progresses during the animation: the `Easing`
functions of `@drk4/utilities` (see https://easings.net/ for how each one moves). The `In` ones start slow, the
`Out` ones end slow, and the `InOut` ones do both. Some go a bit past the start or end value on the way
(`backOut`, `elasticOut`), the tween still ends on the end value.

    new Game.Tween( coin ).to( { y: 50 }, 0.5, Game.Tween.Ease.bounceOut ).start();

## Type Declaration

### backIn

> **backIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### backInOut

> **backInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### backOut

> **backOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### bounceIn

> **bounceIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### bounceInOut

> **bounceInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### bounceOut

> **bounceOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### circIn

> **circIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### circInOut

> **circInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### circOut

> **circOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### cubicIn

> **cubicIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### cubicInOut

> **cubicInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### cubicOut

> **cubicOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### elasticIn

> **elasticIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### elasticInOut

> **elasticInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### elasticOut

> **elasticOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### expoIn

> **expoIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### expoInOut

> **expoInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### expoOut

> **expoOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### linear

> **linear**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### quadIn

> **quadIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### quadInOut

> **quadInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### quadOut

> **quadOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### ~~quadraticIn~~

> **quadraticIn**: (`t`) => `number` = `Utilities.Easing.quadIn`

#### Parameters

##### t

`number`

#### Returns

`number`

#### Deprecated

The same as `quadIn`, its name before the other ease functions were added.

### quartIn

> **quartIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### quartInOut

> **quartInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### quartOut

> **quartOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### quintIn

> **quintIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### quintInOut

> **quintInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### quintOut

> **quintOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### sineIn

> **sineIn**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### sineInOut

> **sineInOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`

### sineOut

> **sineOut**: (`t`) => `number`

#### Parameters

##### t

`number`

#### Returns

`number`
