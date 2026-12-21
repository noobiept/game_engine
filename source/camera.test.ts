// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import * as CollisionDetection from "./collision-detection/collision_detection";
import { Camera } from "./camera";
import { Canvas } from "./canvas";
import { Rectangle } from "./rectangle";
import { stubCanvasContext } from "../tests/helpers";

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
