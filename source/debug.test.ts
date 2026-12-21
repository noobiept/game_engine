// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { Canvas } from "./canvas";
import { Rectangle } from "./rectangle";
import { Container } from "./container";
import { Circle } from "./circle";
import * as CollisionDetection from "./collision-detection/collision_detection";
import { stubCanvasContext } from "../tests/helpers";
import { RecordingRenderer } from "./testing";
import { drawDebug } from "./debug";

afterEach(() => vi.restoreAllMocks());
test("hidden nested attack boxes can be inspected without changing visibility or collision settings", () => {
    stubCanvasContext();
    CollisionDetection.init();
    const canvas = new Canvas({ width: 120, height: 80 });
    const box = new Rectangle({ x: 10, width: 20, height: 8, color: "red" });
    box.visible = false;
    box.debugColor = "pink";
    const actor = new Container({ x: 80, y: 24, children: box });
    actor.scaleX = -2;
    canvas.addChild(actor);
    const vertices = vi.spyOn(box, "getVertices");
    canvas.draw();
    expect(vertices).not.toHaveBeenCalled();
    canvas.debug.showCollisions = true;
    canvas.draw();
    expect(vertices).toHaveBeenCalledOnce();
    canvas.debug.showBounds = canvas.debug.showOrigins = true;
    const renderer = new RecordingRenderer();
    drawDebug(renderer, [actor], canvas.debug);
    expect(renderer.callsTo("fillRect")).toHaveLength(4);
    expect(renderer.callsTo("fillRect")[0][4]).toBe("pink");
    expect(renderer.callsTo("translate")[0]).toEqual([80, 20]);
    expect(renderer.callsTo("strokeRect")[1].slice(0, 4)).toEqual([
        40, 20, 40, 8,
    ]);
    expect(renderer.callsTo("fillCircle")[1].slice(0, 2)).toEqual([60, 24]);
    expect(box.visible).toBe(false);
    expect(box.category).toBe(0);
});

test("a container collider shows its children's polygons exactly once", () => {
    const circle = new Circle({ radius: 10, color: "gold", category: 2 });
    const actor = new Container({ category: 1, children: circle });
    actor.updateVertices();
    const renderer = new RecordingRenderer();
    drawDebug(renderer, [actor], {
        showCollisions: true,
        showBounds: false,
        showOrigins: false,
    });
    expect(renderer.callsTo("fillRect")).toHaveLength(
        circle.getVertices()?.[0].length ?? -1,
    );
});
