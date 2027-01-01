// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as Game from "./game";
import * as CollisionDetection from "./collision-detection/collision_detection";
import { Camera } from "./camera";
import { Canvas } from "./canvas";
import { Circle } from "./circle";
import { Container } from "./container";
import { Light } from "./light";
import * as Motion from "./motion";
import { Rectangle } from "./rectangle";
import type { Renderer } from "./renderer/renderer";
import { Tween } from "./tween";
import {
    createFrameDriver,
    setDocumentHidden,
    stubCanvasContext,
} from "../tests/helpers";
import { resetGame, stubAnimationFrames } from "./testing";

const dimensions = { width: 200, height: 100 };
afterEach(() => vi.restoreAllMocks());

test("follow fits a changing group, clamps at the edge and respects pause", () => {
    const camera = new Camera({
        ...dimensions,
        bounds: { x: 0, y: 0, ...dimensions },
    });
    const a = { x: 25, y: 10 },
        b = { x: 75, y: 10 };
    camera.follow([a, b], { fit: { minZoom: 1, maxZoom: 3, padding: 25 } });
    camera.update(1);
    expect(camera.zoom).toBe(2);
    expect(camera.y).toBe(25);
    expect(camera.worldToScreen(0, 0)).toEqual({ x: 0, y: 0 });
    b.x = 195;
    camera.paused = true;
    camera.update(1);
    expect(camera.zoom).toBe(2);
    camera.paused = false;
    camera.update(1);
    expect(camera.zoom).toBe(1);
    expect(camera.x).toBe(100);
    expect(() => (camera.zoom = 0)).toThrow(RangeError);
});

test("damping has the same response at different step rates", () => {
    function center(steps: number) {
        const camera = new Camera(dimensions);
        camera.follow({ x: 40, y: 60 }, { damping: 3 });
        for (let i = 0; i < steps; i++) camera.update(1 / steps);
        return camera.x;
    }
    expect(center(1)).toBeCloseTo(center(60));
    expect(center(1)).toBeGreaterThan(40);
});

test("a custom layer projects the interpolated view and can snap to a new one", async () => {
    stubCanvasContext();
    const driver = createFrameDriver();
    setDocumentHidden(false);
    try {
        await Game.init({ container: document.body, ...dimensions });
        const canvas = Game.getCanvas();
        const camera = (canvas.camera = new Camera(dimensions));
        const layer = new Rectangle({ width: 1, height: 1, color: "red" });
        layer.parallax = 0;
        canvas.addChild(layer);
        const views: number[] = [];
        layer.drawElement = () => {
            const point = camera.worldToScreen(100, 50, 0.5);
            views.push(point.x);
            expect(camera.screenToWorld(point.x, point.y, 0.5).x).toBeCloseTo(
                100,
            );
        };
        Game.setFixedTimestep(0.1);
        Game.addToGameLoop(() => {
            camera.x += 40;
        });
        driver.frame(100);
        driver.frame(50);
        expect(views).toEqual([100, 90]);
        expect(camera.x).toBe(140);
        camera.resetInterpolation();
        driver.frame(10);
        expect(views[2]).toBe(80);
        canvas.draw();
        expect(views[3]).toBe(80);
    } finally {
        resetGame();
        vi.unstubAllGlobals();
    }
});

test("camera affects drawing, culling and picking while world coordinates stay fixed", () => {
    stubCanvasContext();
    CollisionDetection.init();
    const canvas = new Canvas(dimensions);
    const camera = (canvas.camera = new Camera({
        ...dimensions,
        zoom: 2,
        random: () => 1,
    }));
    const box = new Rectangle({
        x: 140,
        y: 42,
        width: 10,
        height: 10,
        color: "red",
    });
    const far = new Rectangle({
        x: 190,
        y: 40,
        width: 10,
        height: 10,
        color: "red",
    });
    far.cullable = true;
    far.logicEnabled = true;
    const click = vi.fn();
    box.addEventListener("click", click);
    canvas.addChild(box, far);
    const farDraw = vi.spyOn(far, "draw");
    const farUpdate = vi.spyOn(far, "logic");
    const paint = vi.spyOn(box, "draw");
    camera.shake({ duration: 0.2, intensity: 8 });
    canvas.logic(0.1);
    canvas.draw();
    expect(farDraw).not.toHaveBeenCalled();
    expect(farUpdate).toHaveBeenCalledOnce();
    expect(paint).toHaveBeenCalledOnce();
    const point = camera.worldToScreen(box.x, box.y);
    expect(point).toEqual({ x: 184, y: 38 });
    expect(canvas.clientToWorld(184, 38)).toEqual({ x: 140, y: 42 });
    canvas.mouseClickEvents(
        new MouseEvent("click", { clientX: 184, clientY: 38 }),
    );
    expect(click).toHaveBeenCalledOnce();
    canvas.logic(0.1);
    expect(camera.screenToWorld(180, 34)).toEqual({ x: 140, y: 42 });
    expect(box.x).toBe(140);
});

describe("the camera between fixed steps", () => {
    let driver: ReturnType<typeof createFrameDriver>;
    let canvas: Canvas;
    let camera: Camera;

    beforeEach(async () => {
        stubCanvasContext();
        driver = createFrameDriver();
        setDocumentHidden(false);
        await Game.init({ container: document.body, ...dimensions });
        canvas = Game.getCanvas();
        camera = canvas.camera = new Camera(dimensions);
        Game.setFixedTimestep(0.1);
    });

    afterEach(() => {
        resetGame();
        vi.unstubAllGlobals();
    });

    test.each(["skip", "hold"] as const)(
        "reduced motion (%s) snaps the tweened position and zoom while the other axis interpolates",
        (reducedMotion) => {
            vi.spyOn(Motion, "prefersReducedMotion").mockReturnValue(true);
            const layer = new Rectangle({ width: 1, height: 1, color: "red" });
            const views: number[][] = [];
            layer.drawElement = () => {
                const { x, y } = camera.screenToWorld(100, 50);
                views.push([x, y, camera.zoomAt(1)]);
            };
            canvas.addChild(layer);
            Game.addToGameLoop(
                () => {
                    camera.y += 20;
                    new Tween(camera, { reducedMotion })
                        .to({ x: 140, zoom: 2 }, 0.1)
                        .start();
                },
                { interval: false },
            );
            driver.frame(100);
            driver.frame(50);
            expect(views).toEqual([
                [140, 50, 2],
                [140, 60, 2],
            ]);
        },
    );

    test("culling goes by where the elements are drawn between the steps", () => {
        const drawn: string[] = [];
        const add = (name: string, x: number, y: number) => {
            const box = new Rectangle({
                ...{ x, y, width: 20, height: 20, color: "red" },
            });
            box.cullable = true;
            box.drawElement = () => void drawn.push(name);
            canvas.addChild(box);
            return box;
        };
        // They run along with the camera. Half of them reach 5 pixels into the picture, and the others miss it by 5.
        const moving = [
            add("left", -5, 50),
            add("right", 205, 50),
            add("top", 100, -5),
            add("bottom", 100, 105),
            add("too far left", -15, 50),
            add("too far right", 215, 50),
            add("too far up", 100, -15),
            add("too far down", 100, 115),
        ];
        Game.addToGameLoop(() => {
            for (const it of [camera, ...moving]) {
                it.x += 30;
                it.y += 30;
            }
        });
        driver.frame(100);
        for (let i = 0; i < 8; i++) {
            drawn.length = 0;
            driver.frame(25);
            expect(drawn).toEqual(["left", "right", "top", "bottom"]);
        }
    });

    test("an interpolated turn can enter the view even when both endpoints are outside", () => {
        const bar = new Rectangle({
            x: 210,
            y: 50,
            width: 40,
            height: 4,
            color: "red",
        });
        bar.rotation = -1.5;
        bar.cullable = true;
        canvas.addChild(bar);
        const draw = vi.spyOn(bar, "draw");
        Game.addToGameLoop(() => {
            bar.rotation = 1.5;
        });
        driver.frame(100);
        expect(draw).not.toHaveBeenCalled();
        const bounds = bar.toAxisAligned();
        expect(bounds?.minX).toBeGreaterThan(200);
        driver.frame(50);
        expect(draw).toHaveBeenCalledOnce();
        expect(bar.toAxisAligned()).toEqual(bounds);
        expect(bar.intersect(195, 50)).toHaveLength(0);
        bar.resetInterpolation();
        driver.frame(10);
        expect(draw).toHaveBeenCalledOnce();
    });

    test("culling follows a child through rotated, scaled and mirrored parents and skips it once outside", () => {
        const dot = new Circle({ y: -5, radius: 2, color: "blue" });
        const inner = new Container({ children: dot });
        inner.scaleY = -1;
        const group = new Container({ x: 200, y: 50, children: inner });
        group.rotation = Math.PI / 2;
        group.scaleY = 2;
        group.cullable = true;
        canvas.addChild(group);
        // Spy on the child so the group still uses the default drawing methods.
        const draw = vi.spyOn(dot, "drawElement");
        Game.addToGameLoop(() => {
            dot.y = 15;
        });
        driver.frame(100); // drawn at x = 190, simulation already at x = 230
        expect(draw).toHaveBeenCalledOnce();
        expect(group.toAxisAligned()?.minX).toBeCloseTo(226);
        driver.frame(25);
        expect(draw).toHaveBeenCalledTimes(2);
        driver.frame(25); // even the left edge is outside
        expect(draw).toHaveBeenCalledTimes(2);
        expect(dot.deltaY).toBe(20);
    });

    test("custom bounds can move with a group, and an uncertain shape keeps the group visible", () => {
        const box = new Rectangle({ width: 20, height: 8, color: "blue" });
        // An off-center shape whose own bounds differ from the usual rectangle.
        box.toAxisAligned = () => {
            const { x, y } = box.getWorldOrigin();
            return { minX: x - 25, maxX: x, minY: y - 4, maxY: y + 4 };
        };
        const group = new Container({ x: 220, y: 50, children: box });
        group.cullable = true;
        canvas.addChild(group);
        const draw = vi.spyOn(box, "drawElement");
        Game.addToGameLoop(() => {
            group.x = 240;
        });
        driver.frame(100);
        expect(draw).toHaveBeenCalledOnce();
        driver.frame(50);
        expect(draw).toHaveBeenCalledOnce();
        box.scaleX = 0;
        driver.frame(10);
        expect(draw).toHaveBeenCalledTimes(2);
    });

    test("a group with its own bounds stays visible while something inside it moves", () => {
        class Glow extends Container {
            override toAxisAligned() {
                const box = super.toAxisAligned();
                return (
                    box && {
                        minX: box.minX - 3,
                        maxX: box.maxX + 3,
                        minY: box.minY - 3,
                        maxY: box.maxY + 3,
                    }
                );
            }
        }
        const dot = new Circle({ radius: 5, color: "blue" });
        const inner = new Container({ children: dot });
        const group = new Glow({ x: 190, y: 50, children: inner });
        group.cullable = true;
        canvas.addChild(group);
        const draw = vi.spyOn(group, "draw");
        Game.addToGameLoop(() => {
            dot.x = 40;
        });
        driver.frame(100); // drawn at x = 190, but the bounds are already around x = 230
        expect(draw).toHaveBeenCalledOnce();
        driver.frame(50);
        expect(draw).toHaveBeenCalledTimes(2);
        driver.frame(50); // it stopped, so the bounds are right again
        expect(draw).toHaveBeenCalledTimes(2);
    });

    test("children that aren't drawn don't keep a group visible", () => {
        const box = new Rectangle({ width: 10, height: 10, color: "blue" });
        const light = new Light({ radius: 20 }); // it has no bounds
        light.visible = false;
        const inside = new Rectangle({
            x: -300,
            width: 10,
            height: 10,
            color: "blue",
        });
        inside.visible = false;
        const empty = new Container();
        const allHidden = new Container({ children: light });
        const group = new Container({
            x: 400,
            y: 50,
            children: [box, inside, empty, allHidden],
        });
        group.cullable = true;
        canvas.addChild(group);
        const draw = vi.spyOn(box, "drawElement");
        canvas.draw();
        expect(draw).not.toHaveBeenCalled();
        inside.visible = true;
        canvas.draw();
        expect(draw).toHaveBeenCalledOnce();
        inside.visible = false;
        light.visible = true;
        canvas.draw();
        expect(draw).toHaveBeenCalledTimes(2);
    });

    test("a nested custom drawing stays visible with no children or only offscreen children", () => {
        class Banner extends Container {
            override drawElement(renderer: Renderer) {
                renderer.fillRect(0, 0, 10, 10, "blue");
            }
        }
        const banner = new Banner();
        const group = new Container({ x: 10, y: 50, children: banner });
        group.cullable = true;
        canvas.addChild(group);
        const draw = vi.spyOn(banner, "drawElement");
        canvas.draw();
        expect(draw).toHaveBeenCalledOnce();
        banner.addChild(
            new Rectangle({ x: 400, width: 10, height: 10, color: "red" }),
        );
        canvas.draw();
        expect(draw).toHaveBeenCalledTimes(2);
    });

    test("a custom drawing with explicit bounds can still be culled", () => {
        class Badge extends Container {
            override draw(renderer: Renderer) {
                renderer.fillRect(this.x, this.y, 10, 10, "red");
            }
            override toAxisAligned() {
                return {
                    minX: this.x,
                    minY: this.y,
                    maxX: this.x + 10,
                    maxY: this.y + 10,
                };
            }
        }
        const badge = new Badge({ x: 201, y: 20 });
        badge.cullable = true;
        canvas.addChild(badge);
        const draw = vi.spyOn(badge, "draw");
        canvas.draw();
        expect(draw).not.toHaveBeenCalled();
        badge.x = 199;
        canvas.draw();
        expect(draw).toHaveBeenCalledOnce();
    });

    test("the outline of a rectangle counts, in its own scale", () => {
        const box = new Rectangle({
            y: 50,
            width: 20,
            height: 20,
            color: "blue",
            fill: false,
        });
        box.scaleX = 6;
        box.cullable = true;
        canvas.addChild(box);
        const draw = vi.spyOn(box, "draw");
        box.x = 262.9; // the box starts at 202.9, and half of the line is 3 pixels wide
        canvas.draw();
        expect(draw).toHaveBeenCalledOnce();
        box.x = 263.1;
        canvas.draw();
        expect(draw).toHaveBeenCalledOnce();
        box.x = 262.9;
        box.fill = true;
        canvas.draw();
        expect(draw).toHaveBeenCalledOnce();
    });
});

describe("parallax", () => {
    const world = { x: 0, y: 0, ...dimensions };

    test("moves and zooms what's far away less, and what's close more", () => {
        const camera = new Camera(dimensions);
        const point = (parallax: number) =>
            camera.worldToScreen(100, 50, parallax);
        // Everything lines up where the camera starts.
        for (const parallax of [0, 0.3, 1, 2])
            expect(point(parallax)).toEqual({ x: 100, y: 50 });
        camera.x += 20;
        camera.y -= 10;
        expect(point(0)).toEqual({ x: 100, y: 50 });
        expect(point(0.5)).toEqual({ x: 90, y: 55 });
        expect(point(1)).toEqual(camera.worldToScreen(100, 50));
        expect(point(2)).toEqual({ x: 60, y: 70 });

        camera.x -= 20;
        camera.y += 10;
        camera.zoom = 1.5;
        const size = (parallax: number) =>
            camera.worldToScreen(101, 50, parallax).x - point(parallax).x;
        // Like moving closer: it's half as far from the middle distance as the zoom says.
        expect(size(0)).toBe(1);
        expect(size(0.5)).toBeCloseTo(1.2);
        expect(size(1)).toBeCloseTo(1.5);
        expect(size(2)).toBeCloseTo(3);
        // Straight lines through the depth stay straight: these three points are on one.
        camera.x += 10;
        const [far, middle, near] = [0.5, 1, 1.5].map((parallax) =>
            camera.worldToScreen(100 + 40 * parallax, 40 * parallax, parallax),
        );
        const slope = (a: typeof far, b: typeof far) =>
            (b.y - a.y) / (b.x - a.x);
        expect(slope(far, middle)).toBeCloseTo(slope(middle, near));
    });

    test("a layer as big as the camera's bounds always covers the view, and only just", () => {
        const camera = new Camera({ ...dimensions, bounds: world, zoom: 1.6 });
        camera.x = 9999;
        camera.y = -9999;
        camera.update(0);
        for (const parallax of [0, 0.25, 1, 1.5, 2.5]) {
            const { x, y } = camera.worldToScreen(200, 0, parallax);
            expect(x).toBeCloseTo(200);
            expect(y).toBeCloseTo(0);
            const other = camera.worldToScreen(0, 100, parallax);
            expect(other.x).toBeLessThanOrEqual(1e-9);
            expect(other.y).toBeGreaterThanOrEqual(100 - 1e-9);
        }
    });

    test("converts back from the screen, and shakes with the distance", () => {
        const camera = new Camera({
            ...dimensions,
            zoom: 2,
            random: () => 1,
        });
        camera.x = 70;
        camera.shake({ duration: 2, intensity: 8 });
        camera.update(1);
        for (const parallax of [0, 0.4, 1, 1.3]) {
            const { x, y } = camera.worldToScreen(33, 44, parallax);
            const back = camera.screenToWorld(x, y, parallax);
            expect(back.x).toBeCloseTo(33);
            expect(back.y).toBeCloseTo(44);
        }
        expect(camera.worldToScreen(33, 44, 0)).toEqual({ x: 33, y: 44 });
    });

    test("elements are drawn, culled, outlined and clicked where their layer is", () => {
        stubCanvasContext();
        CollisionDetection.init();
        const canvas = new Canvas(dimensions);
        const camera = (canvas.camera = new Camera({
            ...dimensions,
            zoom: 2,
        }));
        camera.x = 150;
        const make = (parallax: number, color: string) => {
            const box = new Rectangle({
                x: 60,
                y: 50,
                width: 10,
                height: 10,
                color,
            });
            box.parallax = parallax;
            box.cullable = true;
            const click = vi.fn();
            box.addEventListener("click", click);
            canvas.addChild(box);
            return { box, click, draw: vi.spyOn(box, "draw") };
        };
        // It's off the screen on the left, unless the camera doesn't move it.
        const player = make(1, "red");
        const score = make(0, "blue");
        const cloud = make(0.1, "white");

        // Where each one is drawn, from its own transform.
        const { _renderer: renderer } = canvas as unknown as {
            _renderer: Renderer;
        };
        const scale = vi.spyOn(renderer, "scale");
        const translate = vi.spyOn(renderer, "translate");
        const place = (box: Rectangle) => {
            const [zoom] = scale.mock.lastCall ?? [NaN];
            const [x, y] = translate.mock.lastCall ?? [NaN, NaN];
            return { x: (box.x + x) * zoom, y: (box.y + y) * zoom };
        };
        const drawn = new Map<Rectangle, { x: number; y: number }>();
        for (const { box, draw } of [player, score, cloud])
            draw.mockImplementation(() => void drawn.set(box, place(box)));
        canvas.draw();
        expect(player.draw).not.toHaveBeenCalled();
        expect(score.draw).toHaveBeenCalledOnce();
        expect(cloud.draw).toHaveBeenCalledOnce();
        expect(drawn.get(score.box)).toEqual({ x: 60, y: 50 });
        const at = camera.worldToScreen(60, 50, 0.1);
        expect(at.x).toBeCloseTo(50 / 0.95);
        expect(drawn.get(cloud.box)?.x).toBeCloseTo(at.x);
        expect(drawn.get(cloud.box)?.y).toBeCloseTo(at.y);

        canvas.debug.showOrigins = true;
        const origins = vi.spyOn(renderer, "fillCircle");
        canvas.draw();
        expect(origins).toHaveBeenCalledTimes(3);
        expect(place(cloud.box).x).toBeCloseTo(at.x);

        const click = (x: number, y: number) =>
            canvas.mouseClickEvents(
                new MouseEvent("click", { clientX: x, clientY: y }),
            );
        click(60, 50);
        expect(score.click).toHaveBeenCalledOnce();
        expect(cloud.click).not.toHaveBeenCalled();
        click(at.x, at.y);
        expect(cloud.click).toHaveBeenCalledOnce();
        expect(player.click).not.toHaveBeenCalled();
        expect(canvas.clientToWorld(at.x, at.y, 0.1).x).toBeCloseTo(60);
    });

    test("what the camera has passed isn't there anymore", () => {
        stubCanvasContext();
        CollisionDetection.init();
        const canvas = new Canvas(dimensions);
        const camera = (canvas.camera = new Camera(dimensions));
        const leaf = new Rectangle({
            ...{ x: 100, y: 50, width: 10, height: 10 },
            color: "green",
        });
        leaf.parallax = 3;
        const click = vi.fn();
        leaf.addEventListener("click", click);
        canvas.addChild(leaf);
        const draw = vi.spyOn(leaf, "draw");
        camera.zoom = 1.4;
        canvas.draw();
        expect(draw).toHaveBeenCalledOnce();
        camera.zoom = 1.5; // It's as close as the camera.
        canvas.draw();
        camera.zoom = 2;
        canvas.draw();
        expect(draw).toHaveBeenCalledOnce();
        canvas.mouseClickEvents(
            new MouseEvent("click", { clientX: 100, clientY: 50 }),
        );
        expect(click).not.toHaveBeenCalled();
    });
});

test("hovering finds the elements of each layer where they're drawn", async () => {
    stubCanvasContext();
    stubAnimationFrames();
    await Game.init({ container: document.body, ...dimensions });
    const canvas = Game.getCanvas();
    canvas.eventsEnabled = true;
    const camera = (canvas.camera = new Camera({ ...dimensions, zoom: 2 }));
    camera.x = 150;
    const box = new Rectangle({
        ...{ x: 60, y: 50, width: 10, height: 10 },
        color: "red",
    });
    box.parallax = 0;
    const over = vi.fn();
    box.addEventListener("mouseover", over);
    canvas.addChild(box);

    vi.useFakeTimers();
    Game.activateMouseMoveEvents(10);
    const move = (clientX: number, clientY: number) => {
        canvas.getHtmlCanvasElement().dispatchEvent(
            new MouseEvent("mousemove", {
                clientX,
                clientY,
                bubbles: true,
            }),
        );
        vi.advanceTimersByTime(20);
    };
    move(120, 50);
    expect(over).not.toHaveBeenCalled();
    move(60, 50);
    expect(over).toHaveBeenCalledOnce();
    vi.useRealTimers();
    resetGame();
});
