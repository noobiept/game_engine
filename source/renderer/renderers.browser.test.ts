import { afterEach, describe, expect, test, vi } from "vitest";
import { server } from "vitest/browser";
import { needRenderer, nextTask, RENDERERS } from "../../tests/browsers";
import * as Game from "../index";
import { resetGame } from "../testing";
import type { RendererType } from "./renderer";
import { WebGPUBackend } from "./webgpu/webgpu_backend";

// These tests draw the same scenes with the 2d context and with WebGPU, and compare the pixels, so that the renderers
// don't drift apart (`pnpm run test:browser`). A browser without WebGPU only runs what doesn't need it.

const WIDTH = 200;
const HEIGHT = 150;

/**
 * Get a canvas' 2d context (and fail the test without it).
 */
function context2D(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");

    if (ctx === null) {
        throw new Error("No 2d context.");
    }

    return ctx;
}

/**
 * Make an image, drawn with the 2d context.
 */
async function makeImage(
    width: number,
    height: number,
    paint: (ctx: CanvasRenderingContext2D) => void,
) {
    const canvas = document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;
    paint(context2D(canvas));

    const image = new Image();

    image.src = canvas.toDataURL();
    await image.decode();

    return image;
}

/**
 * An image of 40x20 in 4 colors (a quarter each), with a transparent hole in the middle.
 */
function quarters() {
    return makeImage(40, 20, (ctx) => {
        const colors = ["crimson", "royalblue", "gold", "seagreen"];

        colors.forEach((color, index) => {
            ctx.fillStyle = color;
            ctx.fillRect(index * 10, 0, 10, 20);
        });
        ctx.clearRect(16, 6, 8, 8);
    });
}

/**
 * Get a canvas' pixels, on a white background (so that the transparent ones are compared by what's seen).
 */
function pixels(canvas: HTMLCanvasElement) {
    const copy = document.createElement("canvas");
    const ctx = context2D(copy);

    copy.width = canvas.width;
    copy.height = canvas.height;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, copy.width, copy.height);
    ctx.drawImage(canvas, 0, 0);

    return ctx.getImageData(0, 0, copy.width, copy.height);
}

/**
 * An element drawn with `draw2D()`, in a square box around its position.
 */
class Drawn extends Game.Circle {
    protected _size: number;
    protected _draw: ((ctx: CanvasRenderingContext2D) => void) | Game.Drawing2D;

    constructor(
        x: number,
        y: number,
        size: number,
        draw: ((ctx: CanvasRenderingContext2D) => void) | Game.Drawing2D,
    ) {
        super({ x, y, radius: size / 2, color: "black" });
        this._size = size;
        this._draw = draw;
    }

    override drawElement(renderer: Game.Renderer) {
        const half = this._size / 2;

        renderer.save();
        this._applyTransform(renderer);
        renderer.draw2D(-half, -half, this._size, this._size, this._draw);
        renderer.restore();
    }
}

/**
 * A `GPUDrawing` that renders its top half in one color and its bottom half in another, with a pipeline of its own,
 * and draws the same with the 2d context. The colors are `[red, green, blue, alpha]`, from 0 to 255 (the alpha from 0
 * to 1).
 */
class Halves extends Game.GPUDrawing {
    protected _pipeline: GPURenderPipeline | null = null;

    constructor(
        readonly top: number[],
        readonly bottom: number[],
    ) {
        super();
    }

    override setUp(device: GPUDevice) {
        // premultiplied by its alpha
        const wgsl = ([red, green, blue, alpha]: number[]) =>
            `vec4f(${[red, green, blue]
                .map((value) => ((value / 255) * alpha).toFixed(6))
                .join(", ")}, ${alpha.toFixed(6)})`;
        const module = device.createShaderModule({
            code: `
                struct Out {
                    @builtin(position) position: vec4f,
                    @location(0) y: f32,
                };

                @vertex
                fn vertexMain(@builtin(vertex_index) index: u32) -> Out {
                    let corners = array(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));

                    return Out(vec4f(corners[index], 0, 1), corners[index].y);
                }

                @fragment
                fn fragmentMain(in: Out) -> @location(0) vec4f {
                    return select(${wgsl(this.bottom)}, ${wgsl(this.top)}, in.y > 0);
                }
            `,
        });

        this._pipeline = device.createRenderPipeline({
            layout: "auto",
            vertex: { module, entryPoint: "vertexMain" },
            fragment: {
                module,
                entryPoint: "fragmentMain",
                targets: [{ format: "rgba8unorm" }],
            },
        });
    }

    override render(
        _device: GPUDevice,
        encoder: GPUCommandEncoder,
        target: Game.GPUDrawingTarget,
    ) {
        const pass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: target.view,
                    clearValue: [0, 0, 0, 0],
                    loadOp: "clear",
                    storeOp: "store",
                },
            ],
        });

        if (this._pipeline !== null) {
            pass.setPipeline(this._pipeline);
            pass.draw(3);
        }

        pass.end();
    }

    override fallback(
        renderer: Game.Renderer,
        x: number,
        y: number,
        width: number,
        height: number,
    ) {
        const css = ([red, green, blue, alpha]: number[]) =>
            `rgba(${red}, ${green}, ${blue}, ${alpha})`;

        renderer.fillRect(x, y, width, height / 2, css(this.top));
        renderer.fillRect(
            x,
            y + height / 2,
            width,
            height / 2,
            css(this.bottom),
        );
    }
}

/**
 * An element drawn with `drawGPU()`, in a box around its position.
 */
class GPUDrawn extends Game.Circle {
    protected _box_width: number;
    protected _box_height: number;
    protected _drawing: Game.GPUDrawing;

    constructor(
        x: number,
        y: number,
        width: number,
        height: number,
        drawing: Game.GPUDrawing,
    ) {
        super({ x, y, radius: width / 2, color: "black" });
        this._box_width = width;
        this._box_height = height;
        this._drawing = drawing;
    }

    override drawElement(renderer: Game.Renderer) {
        const width = this._box_width;
        const height = this._box_height;

        renderer.save();
        this._applyTransform(renderer);
        renderer.drawGPU(-width / 2, -height / 2, width, height, this._drawing);
        renderer.restore();
    }
}

/**
 * A scene: it adds its elements, and can return a function that changes them after the first frame (to draw a second
 * one).
 */
type Scene = () => void | (() => void) | Promise<void | (() => void)>;

/**
 * Draw a scene with a renderer.
 *
 * @return Its pixels.
 */
async function render(renderer: RendererType, scene: Scene) {
    needRenderer(renderer);
    resetGame();
    await Game.init({
        container: document.body,
        width: WIDTH,
        height: HEIGHT,
        renderer,
    });
    Game.stopGameLoop();

    const canvas = Game.getCanvas();

    expect(canvas.getRenderer().type).toBe(renderer);

    const change = await scene();

    canvas.draw();

    if (change !== undefined) {
        change();
        canvas.draw();
    }

    return pixels(canvas.getHtmlCanvasElement());
}

/**
 * The distance from a color to the colors between two others (a blend of them), in RGB.
 */
function distanceToBlend(
    color: number[],
    from: number[],
    to: number[],
): number {
    let dot = 0;
    let length = 0;

    for (let channel = 0; channel < 3; channel++) {
        const segment = to[channel] - from[channel];

        dot += (color[channel] - from[channel]) * segment;
        length += segment * segment;
    }

    const t = length === 0 ? 0 : Math.min(1, Math.max(0, dot / length));
    let distance = 0;

    for (let channel = 0; channel < 3; channel++) {
        const blend = from[channel] + (to[channel] - from[channel]) * t;

        distance += (color[channel] - blend) ** 2;
    }

    return Math.sqrt(distance);
}

/**
 * How two images are compared.
 */
interface CompareOptions {
    /** How far apart (in RGB) two colors can be, and still be the same. */
    tolerance?: number;

    /**
     * How many pixels around a pixel the other image can have its color (1 for shapes whose edges are smoothed: the
     * renderers do it a bit differently, and they can be a fraction of a pixel apart; 0 for the scenes that have to
     * match exactly).
     */
    around?: number;

    /** The most pixels that can differ, as a part of the ones drawn on. */
    maxDifferent?: number;
}

/**
 * The pixels of an image that the other doesn't have: those that aren't close (in RGB) to a pixel of the other at
 * the same place (or `around` it), or to a blend of two of those. A pixel on the edge of a shape is a blend of the
 * colors on each side (a different one in each renderer), but a wrong color or opacity is different everywhere.
 *
 * @return How many pixels differ (in either image), where (the box around them), and how many are drawn on (not white
 *         in either).
 */
function compare(
    a: ImageData,
    b: ImageData,
    tolerance: number,
    around: number,
) {
    const { width, height } = a;
    const box = { left: width, top: height, right: -1, bottom: -1 };
    let different = 0;
    let drawn = 0;

    const color = (image: ImageData, x: number, y: number) => {
        const index = (y * width + x) * 4;

        return [
            image.data[index],
            image.data[index + 1],
            image.data[index + 2],
        ];
    };
    const near = (from: ImageData, to: ImageData, x: number, y: number) => {
        const pixel = color(from, x, y);
        const colors: number[][] = [];

        for (let dy = -around; dy <= around; dy++) {
            for (let dx = -around; dx <= around; dx++) {
                const nx = x + dx;
                const ny = y + dy;

                if (nx >= 0 && ny >= 0 && nx < width && ny < height) {
                    colors.push(color(to, nx, ny));
                }
            }
        }

        for (let first = 0; first < colors.length; first++) {
            for (let second = first; second < colors.length; second++) {
                if (
                    distanceToBlend(pixel, colors[first], colors[second]) <=
                    tolerance
                ) {
                    return true;
                }
            }
        }

        return false;
    };

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const index = (y * width + x) * 4;
            const white = (data: Uint8ClampedArray) =>
                data[index] === 255 &&
                data[index + 1] === 255 &&
                data[index + 2] === 255;

            if (white(a.data) && white(b.data)) {
                continue;
            }

            drawn++;

            if (!near(a, b, x, y) || !near(b, a, x, y)) {
                different++;
                box.left = Math.min(box.left, x);
                box.top = Math.min(box.top, y);
                box.right = Math.max(box.right, x);
                box.bottom = Math.max(box.bottom, y);
            }
        }
    }

    const where =
        different === 0
            ? "nowhere"
            : `from (${box.left}, ${box.top}) to (${box.right}, ${box.bottom})`;

    return { different, drawn, where };
}

/**
 * Check that two images look the same.
 */
function expectSame(
    a: ImageData,
    b: ImageData,
    { tolerance = 24, around = 1, maxDifferent = 0.01 }: CompareOptions = {},
) {
    const { different, drawn, where } = compare(a, b, tolerance, around);

    expect(drawn, "nothing was drawn").toBeGreaterThan(100);
    expect(
        different / drawn,
        `${different} of the ${drawn} pixels drawn differ (${where})`,
    ).toBeLessThanOrEqual(maxDifferent);
}

/**
 * Draw a scene with both renderers, and check that they look the same.
 */
async function expectSameWithBoth(scene: Scene, options?: CompareOptions) {
    const a = await render("2d", scene);
    const b = await render("webgpu", scene);

    expectSame(a, b, options);
}

// what's drawn on the canvas' pixels (the texts, the draw2D() functions, and the Drawing2D that aren't turned) and the
// images that are only moved and scaled are the same in both renderers: they can't be a pixel apart
const EXACT: CompareOptions = { around: 0 };

afterEach(function () {
    resetGame();
});

describe("the 2d context and WebGPU draw the same", function () {
    test("rectangles: filled, outlined, turned and see-through", async function () {
        await expectSameWithBoth(function () {
            const turned = new Game.Rectangle({
                x: 60,
                y: 100,
                width: 60,
                height: 40,
                color: "rgba(0, 128, 0, 0.5)",
            });
            const faded = new Game.Rectangle({
                x: 150,
                y: 100,
                width: 50,
                height: 50,
                color: "#ff00ff",
            });

            turned.rotation = 0.4;
            faded.opacity = 0.3;
            Game.addElement([
                new Game.Rectangle({
                    x: 40,
                    y: 30,
                    width: 50,
                    height: 30,
                    color: "tomato",
                }),
                new Game.Rectangle({
                    x: 110,
                    y: 30,
                    width: 50,
                    height: 30,
                    color: "navy",
                    fill: false,
                }),
                turned,
                faded,
            ]);
        });
    });

    test("circles: big and small, stretched and see-through, in any CSS color", async function () {
        await expectSameWithBoth(function () {
            const stretched = new Game.Circle({
                x: 150,
                y: 50,
                radius: 25,
                color: "oklch(0.7 0.2 150)",
            });

            stretched.scaleX = 1.5;
            stretched.opacity = 0.6;
            Game.addElement([
                new Game.Circle({ x: 40, y: 40, radius: 30, color: "#3a6ea5" }),
                new Game.Circle({
                    x: 100,
                    y: 40,
                    radius: 4,
                    color: "hsl(50, 100%, 50%)",
                }),
                stretched,
                new Game.Circle({
                    x: 60,
                    y: 110,
                    radius: 35,
                    color: "rgba(200, 0, 0, 0.4)",
                }),
            ]);
        });
    });

    test("images and sprites: flipped, turned, scaled, and a part of them", async function () {
        const image = await quarters();
        // the edges of a scaled sprite have some of the frames next to it, but not with WebKit's 2d context
        const maxDifferent = server.browser === "webkit" ? 0.02 : 0.01;

        await expectSameWithBoth(
            function () {
                const flipped = new Game.Bitmap({ x: 40, y: 30, image });
                const turned = new Game.Bitmap({ x: 120, y: 30, image });
                const sprite = new Game.Sprite({
                    x: 60,
                    y: 100,
                    image,
                    frameWidth: 10,
                    frameHeight: 20,
                });

                flipped.scaleX = -1;
                turned.rotation = 0.5;
                turned.scaleX = 2;
                turned.scaleY = 2;
                sprite.setFrame(2);
                sprite.scaleX = 3;
                sprite.scaleY = 2;
                Game.addElement([flipped, turned, sprite]);
            },
            { maxDifferent },
        );
    });

    test("a scrolling bitmap, wrapped around", async function () {
        const image = await quarters();

        await expectSameWithBoth(function () {
            const scrolling = new Game.ScrollingBitmap({
                x: 100,
                y: 75,
                image,
                direction: Game.ScrollingBitmapArgs.Direction.left,
                step: 13,
            });

            scrolling.scaleX = 3;
            scrolling.scaleY = 3;
            scrolling.scroll_left();
            Game.addElement(scrolling);
        }, EXACT);
    });

    test("containers in containers: their positions, scales, turns and opacities add up", async function () {
        await expectSameWithBoth(function () {
            const outer = new Game.Container({ x: 100, y: 75 });
            const inner = new Game.Container({ x: 20, y: -10 });

            outer.rotation = -0.3;
            outer.opacity = 0.7;
            outer.scaleX = 1.5;
            inner.rotation = 0.8;
            inner.scaleY = 2;
            inner.opacity = 0.8;
            inner.addChild(
                new Game.Rectangle({
                    x: 0,
                    y: 0,
                    width: 30,
                    height: 15,
                    color: "purple",
                }),
                new Game.Circle({ x: 20, y: 0, radius: 8, color: "orange" }),
            );
            outer.addChild(
                new Game.Rectangle({
                    x: -40,
                    y: 0,
                    width: 40,
                    height: 20,
                    color: "teal",
                }),
                inner,
            );
            Game.addElement(outer);
        });
    });

    test("additive elements brighten what's behind them, with their children and opacity", async function () {
        const image = await quarters();

        await expectSameWithBoth(() => {
            const canvas = Game.getCanvas();
            canvas.backgroundColor = "#203040";
            const glow = new Game.Container({ x: 120, y: 80, blend: "add" });
            glow.opacity = 0.7;
            glow.addChild(
                new Game.Rectangle({ width: 60, height: 30, color: "#804020" }),
                new Game.Circle({ x: 25, radius: 24, color: "#2060a0" }),
                new Game.Bitmap({ x: -20, y: 20, image }),
            );
            Game.addElement([
                new Game.Rectangle({
                    x: 60,
                    y: 60,
                    width: 80,
                    height: 50,
                    color: "rgb(100, 40, 60)",
                }),
                new Game.Bitmap({ x: 50, y: 50, image, blend: "add" }),
                new Game.Text({
                    x: 20,
                    y: 100,
                    text: "Glow",
                    color: "#506070",
                    blend: "add",
                }),
                glow,
                new Game.Circle({ x: 170, y: 30, radius: 15, color: "navy" }),
            ]);
        });
    });

    test.each(RENDERERS)(
        "additive colors add up and stop at white, and restore() ends them (%s)",
        async (renderer) => {
            await Game.init({
                container: document.body,
                width: 60,
                height: 10,
                renderer,
                backgroundColor: "rgb(100, 50, 200)",
            });
            Game.stopGameLoop();
            const canvas = Game.getCanvas();
            const paint = (ctx: CanvasRenderingContext2D) => {
                ctx.fillStyle = "rgb(20, 30, 40)";
                ctx.fillRect(0, 0, 100, 10);
            };
            canvas.draw((r) => {
                r.save();
                r.setBlend("add");
                r.draw2D(40, 0, 10, 10, paint);
                r.draw2D(50, 0, 10, 10, new Game.Drawing2D(paint));
                r.fillRect(0, 0, 10, 10, "rgb(20, 30, 40)");
                r.multiplyOpacity(0.5);
                r.fillRect(10, 0, 10, 10, "rgb(200, 100, 200)");
                r.setBlend("normal");
                r.fillRect(20, 0, 10, 10, "rgb(200, 100, 100)");
                r.restore();
                r.fillRect(30, 0, 10, 10, "rgb(1, 2, 3)");
            });
            const { data } = pixels(canvas.getHtmlCanvasElement());
            const colors = [5, 15, 25, 35, 45, 55].map((x) =>
                Array.from(data.slice(4 * x, 4 * x + 3)),
            );
            const expected = [
                [120, 80, 240],
                [200, 100, 255],
                [150, 75, 150],
                [1, 2, 3],
                [120, 80, 240],
                [120, 80, 240],
            ];
            for (const [i, color] of expected.entries())
                for (const [j, value] of color.entries())
                    expect(Math.abs(colors[i][j] - value)).toBeLessThanOrEqual(
                        1,
                    );
        },
    );

    test("texts: filled and outlined, in lines, aligned, and scaled", async function () {
        await expectSameWithBoth(function () {
            const scaled = new Game.Text({
                x: 10,
                y: 120,
                text: "Scaled",
                fontSize: 14,
                color: "navy",
            });

            scaled.scaleX = 2.5;
            scaled.scaleY = 2.5;
            Game.addElement([
                new Game.Text({
                    x: 10,
                    y: 20,
                    text: "Hello\nWebGPU",
                    fontSize: 18,
                    color: "black",
                }),
                new Game.Text({
                    x: 150,
                    y: 40,
                    text: "Outline",
                    fontSize: 22,
                    color: "crimson",
                    fill: false,
                    textAlign: "center",
                    textBaseline: "middle",
                }),
                scaled,
            ]);
        }, EXACT);
    });

    test("multiline text and outline-only text redraw after stroke width and color changes", async () => {
        await expectSameWithBoth(() => {
            const text = new Game.Text({
                x: 100,
                y: 52,
                text: "Score\n100",
                textAlign: "center",
                textBaseline: "middle",
                fontSize: 28,
                color: "gold",
                strokeColor: "red",
                strokeWidth: 2,
            });
            text.scaleX = 1.5;
            text.opacity = 0.6;
            Game.addElement(text);
            return () => {
                text.strokeWidth = 14;
            };
        }, EXACT);

        await expectSameWithBoth(() => {
            const text = new Game.Text({
                x: 20,
                y: 40,
                text: "Score",
                fontSize: 32,
                fill: false,
                strokeColor: "red",
                strokeWidth: 5,
            });
            Game.addElement(text);
            return () => {
                text.strokeColor = "blue";
            };
        }, EXACT);
    });

    test("texts: in the font of the page's language, which can change", async function () {
        const page = document.documentElement;
        const { lang } = page;

        try {
            await expectSameWithBoth(function () {
                page.lang = "en";
                Game.addElement([
                    new Game.Text({ x: 10, y: 20, text: "Good day!" }),
                    new Game.Text({
                        x: 10,
                        y: 70,
                        text: "Good day!",
                        fontFamily: "serif",
                    }),
                ]);

                return () => {
                    page.lang = "ja";
                };
            }, EXACT);
        } finally {
            page.lang = lang;
        }
    });

    test("texts: turned", async function () {
        await expectSameWithBoth(function () {
            const turned = new Game.Text({
                x: 100,
                y: 75,
                text: "Turned text",
                fontSize: 20,
                color: "teal",
                textAlign: "center",
            });

            turned.rotation = -0.4;
            Game.addElement(turned);
        });
    });

    test("draw2D(): a function, and a Drawing2D", async function () {
        const star = (ctx: CanvasRenderingContext2D) => {
            ctx.beginPath();

            for (let point = 0; point < 10; point++) {
                const radius = point % 2 ? 8 : 20;
                const angle = -Math.PI / 2 + (point * Math.PI) / 5;

                ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
            }

            ctx.closePath();
            ctx.fillStyle = "gold";
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.lineJoin = "round";
            ctx.stroke();
        };

        await expectSameWithBoth(function () {
            const turned = new Drawn(150, 40, 46, star);
            const scaled = new Drawn(60, 105, 46, new Game.Drawing2D(star));

            turned.rotation = 0.5;
            turned.scaleX = 1.5;
            turned.scaleY = 1.5;
            scaled.scaleX = 1.5;
            scaled.scaleY = 1.5;
            Game.addElement([
                new Drawn(40, 40, 46, new Game.Drawing2D(star)),
                turned,
                scaled,
            ]);
        }, EXACT);
    });

    test("drawGPU(): what a GPUDrawing renders (upright, turned, scaled and see-through, between other elements), and its fallback", async function () {
        await expectSameWithBoth(function () {
            const turned = new GPUDrawn(
                140,
                60,
                40,
                40,
                new Halves([255, 215, 0, 1], [46, 139, 87, 0.5]),
            );

            turned.rotation = 0.5;
            turned.scaleX = 1.5;
            turned.opacity = 0.8;
            Game.addElement([
                new Game.Rectangle({
                    x: 60,
                    y: 60,
                    width: 90,
                    height: 20,
                    color: "navy",
                }),
                new GPUDrawn(
                    60,
                    60,
                    60,
                    40,
                    new Halves([220, 20, 60, 1], [65, 105, 225, 1]),
                ),
                turned,
                new Game.Rectangle({
                    x: 100,
                    y: 110,
                    width: 150,
                    height: 40,
                    color: "rgba(0, 0, 0, 0.5)",
                }),
                new GPUDrawn(
                    100,
                    110,
                    40,
                    20,
                    new Halves([255, 255, 255, 1], [255, 0, 255, 1]),
                ),
            ]);
        });
    });

    test("a text that changes, and a Drawing2D that's redrawn, are drawn again", async function () {
        await expectSameWithBoth(function () {
            let color = "crimson";
            const text = new Game.Text({
                x: 10,
                y: 30,
                text: "Score: 1",
                fontSize: 20,
            });
            const drawing = new Game.Drawing2D((ctx) => {
                ctx.fillStyle = color;
                ctx.fillRect(-20, -20, 40, 40);
            });

            Game.addElement([text, new Drawn(100, 100, 40, drawing)]);

            return function () {
                text.text = "Score: 2";
                color = "seagreen";
                drawing.redraw();
            };
        }, EXACT);
    });
});

describe("a Text's box (its collisions and mouse events)", function () {
    /**
     * The box of the pixels a scene drew (that aren't white): `[left, top, right, bottom]`.
     */
    function drawnBox(image: ImageData) {
        let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];

        for (let y = 0; y < image.height; y++) {
            for (let x = 0; x < image.width; x++) {
                const index = (y * image.width + x) * 4;

                if (image.data[index] < 200) {
                    left = Math.min(left, x);
                    right = Math.max(right, x + 1);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y + 1);
                }
            }
        }

        return [left, top, right, bottom];
    }

    /**
     * Draw a text with a renderer.
     *
     * @return The pixels, the text's box (`toAxisAligned()`), and where each was, to show when they differ.
     */
    async function drawText(renderer: RendererType, make: () => Game.Text) {
        const made: { text?: Game.Text } = {};
        const image = await render(renderer, function () {
            made.text = make();
            Game.addElement(made.text);
        });
        const box = made.text?.toAxisAligned();

        if (!box) {
            throw new Error("The text has no box.");
        }

        const drawn = drawnBox(image);
        const where = `${renderer}: drawn in [${drawn.join(", ")}], box [${box.minX}, ${box.minY}, ${box.maxX}, ${box.maxY}]`;

        return { box, drawn, where };
    }

    test.each([
        ["Play Play", "Play", "Play\nPlay"],
        ["你好你好", "你好", "你好\n你好"],
        ["Play now!", "Play now", "Play\nnow!"],
        ["你好，世界！", "你好，世界", "你好，\n世界！"],
        ["Buy 10\u00a0kg", "Buy 10", "Buy\n10\u00a0kg"],
        ["Pay $50", "Pay $", "Pay\n$50"],
        ["Pay $50-$60", "Pay $", "Pay\n$50-\n$60"],
        ["Pay -$19.99", "$19.99", "Pay -\n$19.99"],
        ["HP 20%-30%", "HP 20%", "HP\n20%-\n30%"],
        ["At 9am-5pm", "At 9am", "At\n9am-\n5pm"],
        ["20％-30％", "20％-", "20％-\n30％"],
        ["20℃-30℃", "20℃-", "20℃-\n30℃"],
        ["-10℃–-５℃", "-10℃–-", "-10℃–\n-５℃"],
        ["-10°C–-5°C", "-10°C–-5°", "-10°C–\n-5°C"],
        ["10時〜12時", "10時〜", "10時〜\n12時"],
        ["得分——100", "得分——", "得分——\n100"],
        ["Go Boss——100", "Go Boss—", "Go\nBoss——\n100"],
    ])(
        "wrapping %s draws and measures the same as an explicit break",
        async (text, widthOf, expected) => {
            const args = {
                x: 20,
                y: 10,
                fontSize: 24,
                fontFamily: "monospace",
            };
            const maxWidth = new Game.Text({ ...args, text: widthOf }).width;
            for (const renderer of RENDERERS) {
                const wrapped = await drawText(
                    renderer,
                    () => new Game.Text({ ...args, text, maxWidth }),
                );
                const explicit = await drawText(
                    renderer,
                    () => new Game.Text({ ...args, text: expected }),
                );
                expect(wrapped.box, wrapped.where).toEqual(explicit.box);
                expect(wrapped.drawn, wrapped.where).toEqual(explicit.drawn);
            }
        },
    );

    // Small enough for the texts to fit on the canvas on any side of their position, also in a wide font: in Firefox and
    // WebKit on GitHub's Linux machines, `serif` is DejaVu Serif.
    const fontSize = 16;

    const cases: [string, Partial<Game.TextArgs>][] = [
        ["the defaults (start, top)", {}],
        ["center, middle", { textAlign: "center", textBaseline: "middle" }],
        ["right, bottom", { textAlign: "right", textBaseline: "bottom" }],
        ["left, alphabetic", { textAlign: "left", textBaseline: "alphabetic" }],
        ["end, hanging", { textAlign: "end", textBaseline: "hanging" }],
        [
            "center, ideographic",
            { textAlign: "center", textBaseline: "ideographic" },
        ],
        [
            "lines, right, middle",
            {
                text: "Hey,\ngood day",
                textAlign: "right",
                textBaseline: "middle",
            },
        ],
    ];

    for (const [name, args] of cases) {
        test(`covers what's drawn: ${name}`, async function () {
            for (const renderer of RENDERERS) {
                const { box, drawn, where } = await drawText(
                    renderer,
                    () =>
                        new Game.Text({
                            x: 100,
                            y: 75,
                            text: "Good day!",
                            fontFamily: "serif",
                            fontSize,
                            ...args,
                        }),
                );
                const [left, top, right, bottom] = drawn;

                // inside the box (but for the smoothed edges of the letters), and across most of it
                expect(left, where).toBeGreaterThanOrEqual(box.minX - 1);
                expect(right, where).toBeLessThanOrEqual(box.maxX + 1);
                expect(top, where).toBeGreaterThanOrEqual(box.minY - 1);
                expect(bottom, where).toBeLessThanOrEqual(box.maxY + 1);
                expect(right - left, where).toBeGreaterThan(
                    (box.maxX - box.minX) * 0.9,
                );
                expect(bottom - top, where).toBeGreaterThan(
                    (box.maxY - box.minY) * 0.6,
                );
            }
        });
    }

    test("covers what's drawn: scaled and turned around its position", async function () {
        for (const renderer of RENDERERS) {
            const { box, drawn, where } = await drawText(renderer, function () {
                const text = new Game.Text({
                    x: 60,
                    y: 30,
                    text: "Turned",
                    fontFamily: "serif",
                    fontSize,
                });

                text.scaleX = 1.5;
                text.scaleY = 1.5;
                text.rotation = Math.PI / 2;
                return text;
            });
            const [left, top, right, bottom] = drawn;

            // turned a quarter (clockwise), it goes down from its position, and its top is to the right of it (the font
            // starts a bit above the "top" baseline)
            expect(box.minY, where).toBeCloseTo(30);
            expect(box.maxX, where).toBeGreaterThan(60);
            expect(box.maxX, where).toBeLessThan(70);
            expect(left, where).toBeGreaterThanOrEqual(box.minX - 1);
            expect(right, where).toBeLessThanOrEqual(box.maxX + 1);
            expect(top, where).toBeGreaterThanOrEqual(box.minY - 1);
            expect(bottom, where).toBeLessThanOrEqual(box.maxY + 1);
            expect(bottom - top, where).toBeGreaterThan(
                (box.maxY - box.minY) * 0.9,
            );
        }
    });

    test('covers what\'s drawn on a right-to-left page, where "start" is to the left of its position', async function () {
        document.dir = "rtl";

        try {
            for (const renderer of RENDERERS) {
                const { box, drawn, where } = await drawText(
                    renderer,
                    () =>
                        new Game.Text({
                            x: 150,
                            y: 75,
                            text: "Hey!",
                            fontFamily: "serif",
                            fontSize: 24,
                        }),
                );
                const [left, , right] = drawn;

                expect(box.maxX, where).toBeCloseTo(150);
                expect(left, where).toBeGreaterThanOrEqual(box.minX - 1);
                expect(right, where).toBeLessThanOrEqual(box.maxX + 1);
                expect(right - left, where).toBeGreaterThan(
                    (box.maxX - box.minX) * 0.9,
                );
            }
        } finally {
            document.dir = "";
        }
    });

    test("changing the page language wraps and draws like a new label in that language", async () => {
        const page = document.documentElement;
        const { lang } = page;
        const args = {
            x: 10,
            y: 10,
            text: "Good day!",
            fontFamily: "serif",
            fontSize: 24,
        };
        try {
            for (const renderer of RENDERERS) {
                page.lang = "en";
                const maxWidth = new Game.Text(args).width;
                const changed = await drawText(renderer, () => {
                    const label = new Game.Text({ ...args, maxWidth });
                    page.lang = "ja";
                    return label;
                });
                const fresh = await drawText(
                    renderer,
                    () => new Game.Text({ ...args, maxWidth }),
                );
                expect(changed.box, changed.where).toEqual(fresh.box);
                expect(changed.drawn, changed.where).toEqual(fresh.drawn);
            }
        } finally {
            page.lang = lang;
        }
    });

    test("covers what's drawn on a page in Japanese, which can have other fonts", async function () {
        const page = document.documentElement;
        const { lang } = page;

        page.lang = "ja";

        try {
            for (const renderer of RENDERERS) {
                const { box, drawn, where } = await drawText(
                    renderer,
                    () =>
                        new Game.Text({
                            x: 10,
                            y: 75,
                            text: "Good day!",
                            fontFamily: "serif",
                            fontSize: 24,
                        }),
                );
                const [left, , right] = drawn;

                expect(left, where).toBeGreaterThanOrEqual(box.minX - 1);
                expect(right, where).toBeLessThanOrEqual(box.maxX + 1);
                expect(right - left, where).toBeGreaterThan(
                    (box.maxX - box.minX) * 0.9,
                );
            }
        } finally {
            page.lang = lang;
        }
    });
});

describe("an element's shape (its collisions and mouse events) is where it's drawn", function () {
    /**
     * Draw an element (in black, on white) with each renderer, and check that the pixels it covers are the ones in
     * its shape (`intersect()`): a pixel that's dark (all covered) is inside it, and one that's white (not covered) is
     * outside. The pixels on its edges are a blend, and aren't checked.
     *
     * @param make Adds the elements, and gives the one whose shape is checked.
     */
    async function expectShapeDrawn(make: () => Game.Element) {
        for (const renderer of RENDERERS) {
            const made: { element?: Game.Element } = {};
            const image = await render(renderer, function () {
                made.element = make();
            });
            const element = made.element;

            if (element === undefined) {
                throw new Error("No element.");
            }

            let inside = 0;
            const wrong: string[] = [];

            for (let y = 0; y < HEIGHT; y++) {
                for (let x = 0; x < WIDTH; x++) {
                    const red = image.data[(y * WIDTH + x) * 4];
                    const isInside =
                        element.intersect(x + 0.5, y + 0.5).length > 0;

                    if (isInside) {
                        inside++;
                    }

                    if ((red < 50 && !isInside) || (red > 205 && isInside)) {
                        wrong.push(`(${x}, ${y})`);
                    }
                }
            }

            expect(inside, renderer).toBeGreaterThan(200);
            expect(
                wrong.length,
                `${renderer}: drawn differently from its shape at ${wrong.slice(0, 10).join(", ")}`,
            ).toBeLessThanOrEqual(3);
        }
    }

    test("scaled differently in x and y, and turned: it's stretched along its own sides", async function () {
        await expectShapeDrawn(function () {
            const rectangle = new Game.Rectangle({
                x: 100,
                y: 75,
                width: 40,
                height: 15,
                color: "black",
            });

            rectangle.scaleX = 3;
            rectangle.rotation = Math.PI / 6;
            Game.addElement(rectangle);
            return rectangle;
        });
    });

    test("turned in a container that's scaled differently in x and y: it's slanted", async function () {
        await expectShapeDrawn(function () {
            const container = new Game.Container({ x: 100, y: 75 });
            const rectangle = new Game.Rectangle({
                x: 5,
                y: 0,
                width: 30,
                height: 30,
                color: "black",
            });

            container.scaleX = 2.5;
            container.rotation = -0.3;
            rectangle.rotation = Math.PI / 4;
            container.addChild(rectangle);
            Game.addElement(container);
            return rectangle;
        });
    });

    test("in containers in containers, each one turned, scaled and moved", async function () {
        await expectShapeDrawn(function () {
            const outer = new Game.Container({ x: 60, y: 40 });
            const inner = new Game.Container({ x: 50, y: 10 });
            // a rectangle (a circle's shape is a polygon, a bit inside it)
            const rectangle = new Game.Rectangle({
                x: 10,
                y: -20,
                width: 30,
                height: 16,
                color: "black",
            });

            outer.rotation = 0.6;
            outer.scaleY = 1.5;
            inner.rotation = -1.1;
            inner.scaleX = 0.8;
            rectangle.scaleX = 2;
            rectangle.rotation = 0.4;
            inner.addChild(rectangle);
            outer.addChild(inner);
            Game.addElement(outer);
            return rectangle;
        });
    });

    test("a flipped element turns the same way as the others (clockwise)", async function () {
        // red on the left (its back), blue on the right (its front)
        const image = await makeImage(40, 20, (ctx) => {
            ctx.fillStyle = "red";
            ctx.fillRect(0, 0, 20, 20);
            ctx.fillStyle = "blue";
            ctx.fillRect(20, 0, 20, 20);
        });

        for (const renderer of RENDERERS) {
            const pixels = await render(renderer, function () {
                const bitmap = new Game.Bitmap({ x: 100, y: 75, image });

                // facing left, and turned a quarter clockwise: facing up
                bitmap.scaleX = -1;
                bitmap.rotation = Math.PI / 2;
                Game.addElement(bitmap);
            });
            const at = (x: number, y: number) => {
                const index = (y * WIDTH + x) * 4;

                return [...pixels.data.slice(index, index + 3)];
            };

            expect(at(100, 65), renderer).toEqual([0, 0, 255]);
            expect(at(100, 85), renderer).toEqual([255, 0, 0]);
        }
    });
});

describe("the shockwaves", function () {
    /**
     * An image over the whole canvas, whose red goes up and down in x and whose green does in y, by 10 for each pixel:
     * a color tells how far it was moved.
     */
    async function pattern() {
        const ramp = (at: number) => 10 * Math.abs((at % 40) - 20) + 28;
        const image = await makeImage(WIDTH, HEIGHT, (ctx) => {
            const colors = ctx.createImageData(WIDTH, HEIGHT);

            for (let y = 0; y < HEIGHT; y++) {
                for (let x = 0; x < WIDTH; x++) {
                    colors.data.set(
                        [ramp(x), ramp(y), 90, 255],
                        (y * WIDTH + x) * 4,
                    );
                }
            }

            ctx.putImageData(colors, 0, 0);
        });

        return new Game.Bitmap({ x: WIDTH / 2, y: HEIGHT / 2, image });
    }

    /**
     * An element that draws one shockwave around its position.
     */
    class Ring extends Game.Light {
        ring: [radius: number, width: number, strength: number];

        constructor(
            x: number,
            y: number,
            ...ring: [radius: number, width: number, strength: number]
        ) {
            super({ x, y, radius: 1 });
            this.ring = ring;
        }

        override drawElement(renderer: Game.Renderer) {
            renderer.save();
            this._applyTransform(renderer);
            renderer.drawShockwave?.(0, 0, ...this.ring);
            renderer.restore();
        }
    }

    // moved as far, to about a pixel
    const MOVED: CompareOptions = {
        tolerance: 12,
        around: 0,
        maxDifferent: 0.01,
    };

    test("outwards and inwards, from its center, and see-through", async function () {
        const rings: Ring["ring"][] = [
            [45, 40, 10],
            [45, 40, -10],
            [5, 60, 12],
        ];

        for (const values of rings) {
            await expectSameWithBoth(async function () {
                const ring = new Ring(100, 75, ...values);

                ring.opacity = 0.8;
                Game.addElement([await pattern(), ring]);
            }, MOVED);
        }
    });

    test("stretched and turned in a container, and over the canvas' edges", async function () {
        await expectSameWithBoth(async function () {
            const container = new Game.Container({ x: 60, y: 60 });

            container.scaleX = 1.6;
            container.rotation = 0.5;
            container.addChild(new Ring(0, 0, 25, 30, 6));
            Game.addElement([
                await pattern(),
                container,
                new Ring(205, 155, 30, 40, 9),
            ]);
        }, MOVED);
    });

    test("over a lit canvas", async function () {
        await expectSameWithBoth(async function () {
            Game.getCanvas().ambientLight = "#506070";
            Game.addElement([
                await pattern(),
                new Game.Light({ x: 70, y: 60, radius: 70, color: "orange" }),
                new Ring(100, 75, 45, 40, 10),
            ]);
        }, MOVED);
    });

    test.each(RENDERERS)(
        "the picture is moved away from the center by the strength at the ring, and only there (%s)",
        async function (renderer) {
            const red = [255, 0, 0];
            const blue = [0, 0, 255];
            let wave = true;

            await Game.init({
                container: document.body,
                width: 200,
                height: 150,
                renderer,
                backgroundColor: "blue",
            });
            Game.stopGameLoop();

            const canvas = Game.getCanvas();
            const row = () => {
                canvas.draw((r) => {
                    // drawn before what it moves: it moves the whole picture
                    if (wave) r.drawShockwave(100, 75, 50, 60, 10);
                    r.fillRect(0, 0, 140, 150, "red"); // 40 pixels to the right of the center
                });

                const { data } = pixels(canvas.getHtmlCanvasElement());

                return (x: number) => {
                    const index = (75 * 200 + x) * 4;
                    return Array.from(data.slice(index, index + 3));
                };
            };
            const moved = row();

            expect(moved(147)).toEqual(red);
            expect(moved(152)).toEqual(blue);
            expect(moved(100)).toEqual(red);
            expect(moved(190)).toEqual(blue);

            wave = false;

            await nextTask();

            const still = row();

            expect(still(138)).toEqual(red);
            expect(still(141)).toEqual(blue);
        },
    );

    test("a canvas that the processor draws stays as opaque where it's moved", async function () {
        const getContext = HTMLCanvasElement.prototype.getContext;
        const spy = vi
            .spyOn(HTMLCanvasElement.prototype, "getContext")
            .mockImplementation(function (this: HTMLCanvasElement, type) {
                // what's read often isn't drawn by the graphics card
                return getContext.call(this, type, {
                    willReadFrequently: true,
                });
            } as typeof getContext);

        try {
            await Game.init({
                container: document.body,
                width: 200,
                height: 150,
                renderer: "2d",
            });
            Game.stopGameLoop();

            const canvas = Game.getCanvas();

            canvas.draw((r) => {
                r.fillRect(0, 0, 200, 150, "rgb(120, 120, 120)");
                r.drawShockwave(100, 75, 60, 130, 20);
                r.drawShockwave(220, 170, 40, 60, 15);
            });

            const { data } = pixels(canvas.getHtmlCanvasElement());
            const wrong = data.filter(
                (value, index) =>
                    Math.abs(value - (index % 4 === 3 ? 255 : 120)) > 2,
            );

            expect(wrong.length).toBe(0);
        } finally {
            spy.mockRestore();
        }
    });

    test.each(RENDERERS)(
        "what's see-through stays as see-through where it's moved (%s)",
        async function (renderer) {
            await Game.init({
                container: document.body,
                width: 200,
                height: 150,
                renderer,
            });
            Game.stopGameLoop();

            const canvas = Game.getCanvas();

            canvas.draw((r) => {
                r.fillRect(0, 0, 200, 150, "rgba(255, 0, 0, 0.5)");
                // up to the corners, and with its center outside of the canvas
                r.drawShockwave(100, 75, 60, 130, 20);
                r.drawShockwave(220, 170, 40, 60, 15);
            });

            const copy = context2D(document.createElement("canvas"));

            copy.canvas.width = 200;
            copy.canvas.height = 150;
            copy.drawImage(canvas.getHtmlCanvasElement(), 0, 0);

            const { data } = copy.getImageData(0, 0, 200, 150);
            const alphas = data.filter((_, index) => index % 4 === 3);

            expect(Math.min(...alphas)).toBeGreaterThanOrEqual(126);
            expect(Math.max(...alphas)).toBeLessThanOrEqual(130);
        },
    );
});

describe("the lights", function () {
    test("the ambient light, and lights in colors, falloffs, intensities, scales and opacities", async function () {
        await expectSameWithBoth(async function () {
            const image = await quarters();
            const canvas = Game.getCanvas();
            const stretched = new Game.Container({ x: 60, y: 110 });

            canvas.ambientLight = "#203040";
            stretched.scaleX = 2;
            stretched.rotation = 0.5;
            stretched.opacity = 0.5;
            stretched.addChild(
                new Game.Light({ radius: 40, color: "lime", falloff: 0.5 }),
            );

            // the bottom right corner is left empty (it's dark too)
            Game.addElement([
                new Game.Rectangle({
                    x: 70,
                    y: 60,
                    width: 140,
                    height: 120,
                    color: "#e8e0d0",
                }),
                new Game.Rectangle({
                    x: 170,
                    y: 40,
                    width: 60,
                    height: 80,
                    color: "steelblue",
                }),
                new Game.Circle({ x: 60, y: 50, radius: 25, color: "crimson" }),
                new Game.Bitmap({ x: 150, y: 110, image }),
                new Game.Light({ x: 50, y: 50, radius: 60 }),
                new Game.Light({
                    x: 150,
                    y: 60,
                    radius: 50,
                    color: "orange",
                    intensity: 1.5,
                    falloff: 1,
                }),
                new Game.Light({
                    x: 190,
                    y: 140,
                    radius: 30,
                    color: "royalblue",
                    falloff: 0,
                }),
                new Game.Light({
                    x: -10,
                    y: 140,
                    radius: 40,
                    color: "rgba(255, 0, 255, 0.5)",
                }),
                stretched,
            ]);
        });
    });

    test("the ambient light multiplies the colors (what isn't drawn is black), and the lights add to it", async function () {
        for (const renderer of RENDERERS) {
            const image = await render(renderer, function () {
                Game.getCanvas().ambientLight = "rgb(128, 128, 128)";
                Game.addElement([
                    new Game.Rectangle({
                        x: 50,
                        y: 75,
                        width: 100,
                        height: 150,
                        color: "white",
                    }),
                    new Game.Rectangle({
                        x: 125,
                        y: 75,
                        width: 50,
                        height: 150,
                        color: "red",
                    }),
                    new Game.Light({ x: 50, y: 75, radius: 20, falloff: 1 }),
                ]);
            });
            const at = (x: number, y: number) => {
                const index = (y * WIDTH + x) * 4;

                return [...image.data.slice(index, index + 3)];
            };
            const near = (color: number[], expected: number[]) =>
                color.every(
                    (value, channel) =>
                        Math.abs(value - expected[channel]) <= 2,
                );

            expect(near(at(10, 10), [128, 128, 128]), renderer).toBe(true);
            expect(near(at(125, 10), [128, 0, 0]), renderer).toBe(true);
            expect(near(at(180, 10), [0, 0, 0]), renderer).toBe(true);

            // the light adds its color, which fades evenly to its edge (from the pixels' centers): white at its
            // center (and more is white too)
            for (const x of [50, 60, 65, 69, 70]) {
                const distance = x + 0.5 - 50;
                const light = 128 + Math.max(1 - distance / 20, 0) * 255;
                const value = Math.min(Math.round(light), 255);

                expect(at(x, 75), `${renderer} at ${x}`).toSatisfy(
                    (color: number[]) => near(color, [value, value, value]),
                );
            }
        }
    });

    test("the lights don't light a canvas without an ambient light (until it has one, or after it's taken away)", async function () {
        const scene = function (lit: boolean) {
            return function () {
                const canvas = Game.getCanvas();

                Game.addElement([
                    new Game.Rectangle({
                        x: 100,
                        y: 75,
                        width: 120,
                        height: 90,
                        color: "seagreen",
                    }),
                    new Game.Light({ x: 100, y: 75, radius: 50 }),
                ]);

                // the second frame is lit, or not lit anymore
                canvas.ambientLight = lit ? null : "black";

                return function () {
                    canvas.ambientLight = lit ? "black" : null;
                };
            };
        };
        const plain = await render("2d", function () {
            Game.addElement(
                new Game.Rectangle({
                    x: 100,
                    y: 75,
                    width: 120,
                    height: 90,
                    color: "seagreen",
                }),
            );
        });

        for (const renderer of RENDERERS) {
            expectSame(await render(renderer, scene(false)), plain, EXACT);
        }

        await expectSameWithBoth(scene(true));
    });
});

describe("WebGPU", function () {
    test('"auto" is WebGPU in a browser that has it, and the 2d context in another one', async function () {
        await Game.init({
            container: document.body,
            width: 10,
            height: 10,
            renderer: "auto",
        });

        expect(Game.getCanvas().getRenderer().type).toBe(RENDERERS.at(-1));
    });

    test("draws again once its device is lost (and replaced)", async function () {
        const scene = function () {
            Game.addElement([
                new Game.Rectangle({
                    x: 50,
                    y: 50,
                    width: 60,
                    height: 40,
                    color: "tomato",
                }),
                new Game.Text({ x: 100, y: 110, text: "Again", fontSize: 20 }),
            ]);
        };
        const expected = await render("2d", scene);

        await render("webgpu", scene);

        const backend = await WebGPUBackend.get();
        const device = backend?.device;
        const generation = backend?.generation;

        if (!backend || !device) {
            throw new Error("No WebGPU device.");
        }

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        try {
            device.destroy();
            await vi.waitFor(
                () => {
                    expect(backend.generation).toBe((generation ?? 0) + 1);
                    expect(backend.device).not.toBe(null);
                },
                { timeout: 5000 },
            );
            expect(warn).toHaveBeenCalledWith(
                expect.stringContaining("The GPU device was lost"),
            );
        } finally {
            warn.mockRestore();
        }

        const canvas = Game.getCanvas();

        canvas.draw();
        expectSame(expected, pixels(canvas.getHtmlCanvasElement()), EXACT);
    });
});
