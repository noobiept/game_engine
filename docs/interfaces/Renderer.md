[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Renderer

# Interface: Renderer

Defined in: [source/renderer/renderer.ts:62](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L62)

What the elements draw themselves with. Each canvas has its own (`Canvas.getRenderer()`), and the canvas gives it
to the elements' `drawElement()`.

It works like the canvas' 2d context: the positions are in the current coordinate system, which `translate()`,
`scale()` and `rotate()` change, and `save()`/`restore()` keep and bring back the coordinate system and the
opacity. The colors are CSS colors (`"red"`, `"#fff"`, `"rgba(0, 0, 0, 0.5)"`).

A custom element draws itself in its own coordinate system, centered on its position:

    class Coin extends Game.Circle {
        override drawElement(renderer: Game.Renderer) {
            renderer.save();
            this._applyTransform(renderer); // the element's opacity, position, scale and rotation

            renderer.fillCircle(0, 0, this.radius, "gold");
            renderer.fillRect(-2, -6, 4, 12, "darkgoldenrod");

            renderer.restore();
        }
    }

For what the renderer doesn't draw (paths, gradients), see `draw2D()`. For what the game renders on the GPU itself,
see `drawGPU()`.

Examples -- `custom_element`

## Properties

### lightCount

> `readonly` **lightCount**: `number`

Defined in: [source/renderer/renderer.ts:72](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L72)

How many lights the last frame drew: the `drawLight()` calls that lit it (none on a canvas without an ambient
light, nor the lights without a radius or any light). To see how many lights a game has on the screen.

---

### type

> `readonly` **type**: [`RendererType`](../type-aliases/RendererType.md)

Defined in: [source/renderer/renderer.ts:66](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L66)

Which renderer it is.

## Methods

### beginFrame()

> **beginFrame**(): `void`

Defined in: [source/renderer/renderer.ts:77](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L77)

Start a new frame: clear the canvas. Called by the canvas, before it draws its elements.

#### Returns

`void`

---

### draw2D()

> **draw2D**(`x`, `y`, `width`, `height`, `draw`): `void`

Defined in: [source/renderer/renderer.ts:181](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L181)

Draw with the canvas' 2d context, for what the renderer doesn't draw itself (paths, gradients, shadows). The
`draw` function gets the context in the current coordinate system and opacity, and draws in the given box (from
its top-left corner). What it draws outside the box is cut off: a renderer that doesn't use the 2d context draws
the box on a separate canvas first. The context is restored after it, so `draw` can change its settings.

A function is called in each frame. With WebGPU, what it draws is copied to the GPU each time, so for a drawing
that doesn't change in each frame, give a `Drawing2D`: WebGPU keeps it until its `redraw()` is called.

#### Parameters

##### x

`number`

##### y

`number`

##### width

`number`

##### height

`number`

##### draw

[`Drawing2D`](../classes/Drawing2D.md) \| ((`ctx`) => `void`)

#### Returns

`void`

---

### drawGPU()

> **drawGPU**(`x`, `y`, `width`, `height`, `drawing`): `void`

Defined in: [source/renderer/renderer.ts:197](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L197)

Draw what the game renders on the GPU itself (with its own pipelines, like a 3D background) in the given box
(from its top-left corner), in the current coordinate system and opacity.

With WebGPU, the drawing renders on a texture of the size the box covers on the canvas, before the frame is
drawn, and the texture is drawn in the box like an image. It's rendered once in each frame it's drawn in (if it's
drawn twice, the second one shows the same texture). With the 2d context, its `fallback()` draws it instead.

#### Parameters

##### x

`number`

##### y

`number`

##### width

`number`

##### height

`number`

##### drawing

[`GPUDrawing`](../classes/GPUDrawing.md)

#### Returns

`void`

---

### drawImage()

> **drawImage**(`image`, `sourceX`, `sourceY`, `sourceWidth`, `sourceHeight`, `x`, `y`, `width`, `height`): `void`

Defined in: [source/renderer/renderer.ts:149](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L149)

Draw a part of an image (the source rectangle) in the destination rectangle, scaled to fit it.

#### Parameters

##### image

[`RendererImage`](../type-aliases/RendererImage.md)

##### sourceX

`number`

##### sourceY

`number`

##### sourceWidth

`number`

##### sourceHeight

`number`

##### x

`number`

##### y

`number`

##### width

`number`

##### height

`number`

#### Returns

`void`

---

### drawLight()

> **drawLight**(`x`, `y`, `radius`, `color`, `intensity`, `falloff`): `void`

Defined in: [source/renderer/renderer.ts:217](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L217)

Light the canvas with a round light, centered on the given position in the current coordinate system (its scale
makes it an ellipse). It only lights a canvas that has an ambient light (see `setAmbientLight()`), and does
nothing otherwise. The lights of a frame add up, on top of the ambient light, and what's drawn in the frame (before
or after them) is multiplied by them.

#### Parameters

##### x

`number`

##### y

`number`

##### radius

`number`

##### color

`string`

A CSS color, multiplied by the `intensity` and the current opacity.

##### intensity

`number`

How bright it is: `1` is the color at its center, and more stays at the color further out.

##### falloff

`number`

How it fades from its center to its edge (`radius`): its light is `(1 - distance / radius) ^
       falloff`, so `1` fades evenly, more fades sooner, and less stays bright until close to the edge (`0` is
a disc).

#### Returns

`void`

---

### drawText()

> **drawText**(`x`, `y`, `lines`, `style`): `void`

Defined in: [source/renderer/renderer.ts:165](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L165)

Draw lines of text, the first one at the given position, and each one below the other (`style.lineHeight`
apart).

#### Parameters

##### x

`number`

##### y

`number`

##### lines

readonly `string`[]

##### style

[`TextStyle`](TextStyle.md)

#### Returns

`void`

---

### endFrame()

> **endFrame**(): `void`

Defined in: [source/renderer/renderer.ts:82](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L82)

Finish the frame. Called by the canvas, after it draws its elements.

#### Returns

`void`

---

### fillCircle()

> **fillCircle**(`x`, `y`, `radius`, `color`): `void`

Defined in: [source/renderer/renderer.ts:144](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L144)

Fill a circle, from its center.

#### Parameters

##### x

`number`

##### y

`number`

##### radius

`number`

##### color

`string`

#### Returns

`void`

---

### fillRect()

> **fillRect**(`x`, `y`, `width`, `height`, `color`): `void`

Defined in: [source/renderer/renderer.ts:119](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L119)

Fill a rectangle, from its top-left corner.

#### Parameters

##### x

`number`

##### y

`number`

##### width

`number`

##### height

`number`

##### color

`string`

#### Returns

`void`

---

### multiplyOpacity()

> **multiplyOpacity**(`opacity`): `void`

Defined in: [source/renderer/renderer.ts:114](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L114)

Multiply the opacity of what's drawn next by this value (between `0` and `1`).

#### Parameters

##### opacity

`number`

#### Returns

`void`

---

### restore()

> **restore**(): `void`

Defined in: [source/renderer/renderer.ts:92](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L92)

Bring back the coordinate system and opacity of the last `save()`.

#### Returns

`void`

---

### rotate()

> **rotate**(`angle`): `void`

Defined in: [source/renderer/renderer.ts:109](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L109)

Rotate the coordinate system, clockwise.

#### Parameters

##### angle

`number`

In radians.

#### Returns

`void`

---

### save()

> **save**(): `void`

Defined in: [source/renderer/renderer.ts:87](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L87)

Keep the current coordinate system and opacity, to bring them back with `restore()`.

#### Returns

`void`

---

### scale()

> **scale**(`x`, `y`): `void`

Defined in: [source/renderer/renderer.ts:102](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L102)

Scale the coordinate system (a negative scale flips it).

#### Parameters

##### x

`number`

##### y

`number`

#### Returns

`void`

---

### setAmbientLight()

> **setAmbientLight**(`color`): `void`

Defined in: [source/renderer/renderer.ts:231](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L231)

Light the canvas: what's drawn on it is multiplied by this color (the light that reaches everything), and by the
lights drawn with `drawLight()`. Where nothing is drawn is dark too, so the canvas is no longer transparent.
`null` (the default) doesn't light it.

#### Parameters

##### color

`string` \| `null`

#### Returns

`void`

---

### strokeRect()

> **strokeRect**(`x`, `y`, `width`, `height`, `color`, `lineWidth?`): `void`

Defined in: [source/renderer/renderer.ts:132](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L132)

Draw the outline of a rectangle, from its top-left corner. The line is centered on the rectangle's edges.

#### Parameters

##### x

`number`

##### y

`number`

##### width

`number`

##### height

`number`

##### color

`string`

##### lineWidth?

`number`

The line's width, in pixels (`1` by default).

#### Returns

`void`

---

### translate()

> **translate**(`x`, `y`): `void`

Defined in: [source/renderer/renderer.ts:97](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/renderer.ts#L97)

Move the coordinate system.

#### Parameters

##### x

`number`

##### y

`number`

#### Returns

`void`
