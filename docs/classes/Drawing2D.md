[**Game Engine**](../README.md)

---

[Game Engine](../README.md) / Drawing2D

# Class: Drawing2D

Defined in: [source/renderer/drawing\_2d.ts:30](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/drawing_2d.ts#L30)

A drawing with the 2d context, for `Renderer.draw2D()`, which the renderer can keep instead of drawing it in each
frame: WebGPU keeps it as a texture, until `redraw()` is called (or it's drawn in another box, or at another scale).
The 2d context draws it in each frame, like a function.

Keep it in the element, and call `redraw()` when what it draws changes:

    class Star extends Game.Element {
        protected _drawing = new Game.Drawing2D((ctx) => {
            ctx.fillStyle = this.color;
            // ...the star's path
            ctx.fill();
        });

        setColor(color: string) {
            this.color = color;
            this._drawing.redraw();
        }

        override drawElement(renderer: Game.Renderer) {
            renderer.save();
            this._applyTransform(renderer);
            renderer.draw2D(-10, -10, 20, 20, this._drawing);
            renderer.restore();
        }
    }

Examples -- `custom_element`

## Constructors

### Constructor

> **new Drawing2D**(`draw`): `Drawing2D`

Defined in: [source/renderer/drawing\_2d.ts:37](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/drawing_2d.ts#L37)

#### Parameters

##### draw

(`ctx`) => `void`

Draws it, like the function of `draw2D()`.

#### Returns

`Drawing2D`

## Properties

### \_version

> `protected` **\_version**: `number` = `0`

Defined in: [source/renderer/drawing\_2d.ts:32](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/drawing_2d.ts#L32)

---

### draw

> `readonly` **draw**: (`ctx`) => `void`

Defined in: [source/renderer/drawing\_2d.ts:31](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/drawing_2d.ts#L31)

#### Parameters

##### ctx

`CanvasRenderingContext2D`

#### Returns

`void`

## Accessors

### version

#### Get Signature

> **get** **version**(): `number`

Defined in: [source/renderer/drawing\_2d.ts:44](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/drawing_2d.ts#L44)

Changes each time `redraw()` is called.

##### Returns

`number`

## Methods

### redraw()

> **redraw**(): `void`

Defined in: [source/renderer/drawing\_2d.ts:51](https://github.com/noobiept/game_engine/blob/39b9eb93739f601ca63cea4738305e74420024bb/source/renderer/drawing_2d.ts#L51)

What it draws changed: draw it again, the next time it's drawn.

#### Returns

`void`
