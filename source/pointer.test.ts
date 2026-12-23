// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as Game from "./index";
import { resetGame, stubCanvasContext } from "./testing";
import { setDocumentHidden } from "../tests/helpers";

const dimensions = { width: 200, height: 100 };
async function start(pointerEvents?: Game.InitArgs["pointerEvents"]) {
    await Game.init({
        ...dimensions,
        container: document.body,
        pointerEvents,
        startPaused: true,
    });
    return Game.getCanvas();
}
function fire(
    type: string,
    id: number,
    x = 50,
    y = 50,
    target: EventTarget = Game.getCanvas().getHtmlCanvasElement(),
) {
    const event = new PointerEvent(type, {
        pointerId: id,
        pointerType: id === 1 ? "pen" : "touch",
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
    });
    target.dispatchEvent(event);
    return event;
}
function box(x: number) {
    return new Game.Rectangle({
        x,
        y: 50,
        width: 20,
        height: 20,
        color: "red",
    });
}
let restore: () => void;
beforeEach(() => {
    restore = stubCanvasContext();
    setDocumentHidden(false);
});
afterEach(() => {
    resetGame();
    restore();
    vi.restoreAllMocks();
});

test("pointer input is opt-in and preserves the existing mouse path", async () => {
    for (const enabled of [false, true]) {
        const canvas = await start(enabled);
        const surface = canvas.getHtmlCanvasElement();
        const pointer = vi.fn();
        const mouse = vi.fn();
        const target = box(50);
        canvas.addChild(target);
        target.addEventListener("pointerdown", pointer);
        target.addEventListener("mousedown", mouse);
        expect(fire("pointerdown", 1).defaultPrevented).toBe(false);
        expect(pointer).toHaveBeenCalledTimes(Number(enabled));
        expect(mouse).not.toHaveBeenCalled();
        surface.dispatchEvent(
            new MouseEvent("mousedown", {
                clientX: 50,
                clientY: 50,
                bubbles: true,
            }),
        );
        expect(mouse).toHaveBeenCalledOnce();
        expect(surface.style.touchAction).not.toBe("none");
    }
});

test("two captured pointers stay with their own targets and bubble through the pressed layer", async () => {
    const canvas = await start({ preventScroll: true });
    const surface = canvas.getHtmlCanvasElement();
    expect(surface.style.touchAction).toBe("none");
    const capture = vi.fn();
    surface.setPointerCapture = capture;
    const left = box(50),
        behind = box(50),
        right = box(150);
    const group = new Game.Container({ children: [behind, left, right] });
    canvas.addChild(group);
    const log: string[] = [];
    for (const [name, element] of [
        ["back", behind],
        ["left", left],
        ["right", right],
        ["group", group],
        ["canvas", canvas],
    ] as const) {
        for (const type of [
            "pointerdown",
            "pointermove",
            "pointerup",
            "pointercancel",
        ] as const) {
            element.addEventListener(
                type,
                ({ pointerId, type, x }: Game.PointerData) =>
                    log.push([name, pointerId, type, x].join(" ")),
            );
        }
    }
    fire("pointerdown", 1);
    fire("pointerdown", 2, 150);
    expect(capture.mock.calls).toEqual([[1], [2]]);
    expect(log.slice(0, 3)).toEqual([
        "left 1 pointerdown 50",
        "group 1 pointerdown 50",
        "canvas 1 pointerdown 50",
    ]);
    log.length = 0;
    fire("pointermove", 1, 150);
    fire("pointerup", 2, -30);
    fire("lostpointercapture", 2);
    fire("pointercancel", 1, 230);
    expect(log).toEqual([
        "left 1 pointermove 150",
        "group 1 pointermove 150",
        "canvas 1 pointermove 150",
        "right 2 pointerup -30",
        "group 2 pointerup -30",
        "canvas 2 pointerup -30",
        "left 1 pointercancel 230",
        "group 1 pointercancel 230",
        "canvas 1 pointercancel 230",
    ]);
});

test("CSS scaling, the camera and a parallax layer have independent coordinates", async () => {
    const canvas = await start(true);
    const surface = canvas.getHtmlCanvasElement();
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({
        left: 10,
        top: 20,
        width: 100,
        height: 200,
    } as DOMRect);
    const camera = (canvas.camera = new Game.Camera({
        ...dimensions,
        zoom: 2,
    }));
    camera.x = 145;
    const hud = box(50);
    hud.parallax = 0;
    canvas.addChild(hud);
    const onHud = vi.fn();
    const onCanvas = vi.fn();
    hud.addEventListener("pointerdown", onHud);
    canvas.addEventListener("pointerdown", onCanvas);
    fire("pointerdown", 1, 35, 120);
    expect(onHud.mock.calls[0][0]).toMatchObject({
        x: 50,
        y: 50,
        canvasX: 50,
        canvasY: 50,
        pointerType: "pen",
    });
    expect(onCanvas.mock.calls[0][0]).toMatchObject({
        ...camera.screenToWorld(50, 50),
        canvasX: 50,
        canvasY: 50,
    });
    expect(onCanvas.mock.calls[0][0].target).toBe(hud);
    canvas.removeEventListener("pointerdown", onCanvas);
    fire("pointerdown", 2, 35, 120);
    expect(onCanvas).toHaveBeenCalledOnce();
});

test.each([
    "blur",
    "pause",
    "hidden",
    "lostpointercapture",
    "outside",
    "reinit",
])("ends a drag once on %s", async (reason) => {
    const canvas = await start(true);
    const stop = vi.fn();
    canvas.addEventListener("pointercancel", stop);
    const surface = canvas.getHtmlCanvasElement();
    fire("pointerdown", 7);
    fire("pointermove", 7, 70);
    if (reason === "blur") window.dispatchEvent(new Event("blur"));
    if (reason === "pause") Game.stopGameLoop();
    if (reason === "hidden") setDocumentHidden(true);
    if (reason === "lostpointercapture") fire(reason, 7);
    if (reason === "outside") fire("pointerup", 7, 900, 0, document.body);
    if (reason === "reinit") await start();
    fire("pointerup", 7, 5, 5, surface);
    window.dispatchEvent(new Event("blur"));
    expect(stop).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ type: "pointercancel", pointerId: 7, x: 70 }),
    );
});

test("only visible children give a container a hit and release-only listeners can capture", async () => {
    const canvas = await start(true);
    const child = box(50);
    const group = new Game.Container({ children: child });
    canvas.addChild(group);
    const up = vi.fn();
    group.addEventListener("pointerup", up);
    child.visible = false;
    fire("pointerdown", 1);
    child.visible = true;
    fire("pointerup", 1);
    expect(up).not.toHaveBeenCalled();
    fire("pointerdown", 2);
    fire("pointerup", 2, 170);
    expect(up).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ target: group, x: 170 }),
    );
});

test("stopping the loop from a drag or cancellation handler ends both presses once", async () => {
    const canvas = await start(true);
    const child = box(50);
    canvas.addChild(child);
    const ended: number[] = [];
    const moved = vi.fn();
    child.addEventListener("pointermove", Game.stopGameLoop);
    canvas.addEventListener("pointermove", moved);
    canvas.addEventListener("pointercancel", ({ pointerId }) => {
        ended.push(pointerId);
        Game.stopGameLoop();
    });
    fire("pointerdown", 1);
    fire("pointerdown", 2);
    fire("pointermove", 1);
    expect(ended).toEqual([1, 2]);
    expect(moved).not.toHaveBeenCalled();
});

test("a detached drag target does not send the release to another target", async () => {
    const canvas = await start(true);
    const a = box(50),
        b = box(50);
    const up = vi.fn();
    canvas.addChild(b, a);
    a.addEventListener("pointerdown", () => canvas.removeChild(a));
    a.addEventListener("pointerup", up);
    b.addEventListener("pointerup", up);
    fire("pointerdown", 1);
    fire("pointerup", 1);
    expect(up).not.toHaveBeenCalled();
});

test.each([true, false])(
    "disabling one canvas cancels only its own presses with capture %s",
    async (capture) => {
        const base = await start({ capture });
        const overlay = new Game.Canvas(dimensions);
        Game.addCanvas(overlay);
        const child = box(50);
        overlay.addChild(child);
        const cancelled = vi.fn();
        child.addEventListener("pointercancel", cancelled);
        const events: string[] = [];
        for (const type of ["pointerup", "pointercancel"] as const) {
            base.addEventListener(type, ({ pointerId }) =>
                events.push(`base ${type} ${pointerId}`),
            );
            overlay.addEventListener(type, ({ pointerId }) =>
                events.push(`overlay ${type} ${pointerId}`),
            );
        }
        fire("pointerdown", 1);
        fire("pointerdown", 2);
        overlay.eventsEnabled = false;
        expect(cancelled).toHaveBeenCalledTimes(2);
        expect(events).toEqual([
            "overlay pointercancel 1",
            "overlay pointercancel 2",
        ]);
        fire("pointerup", 1);
        fire("pointerdown", 3);
        overlay.eventsEnabled = true;
        fire("pointerup", 2);
        fire("pointerup", 3);
        expect(events.slice(2)).toEqual([
            "base pointerup 1",
            "base pointerup 2",
            "base pointerup 3",
        ]);
        fire("pointerdown", 4);
        fire("pointerup", 4);
        expect(events.slice(-2)).toEqual([
            "overlay pointerup 4",
            "base pointerup 4",
        ]);
    },
);

test("a child disabling its canvas interrupts the press before it bubbles", async () => {
    const canvas = await start(true);
    const child = box(50);
    canvas.addChild(child);
    const down = vi.fn();
    const cancel = vi.fn();
    child.addEventListener("pointerdown", () => {
        canvas.eventsEnabled = false;
    });
    child.addEventListener("pointercancel", cancel);
    canvas.addEventListener("pointerdown", down);
    fire("pointerdown", 1);
    canvas.eventsEnabled = true;
    fire("pointerup", 1);
    expect(down).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
});

test("disabling the last canvas releases browser capture and teardown restores the field", async () => {
    const canvas = await start({ elements: false });
    const surface = canvas.getHtmlCanvasElement();
    surface.setPointerCapture = vi.fn();
    surface.hasPointerCapture = () => true;
    surface.releasePointerCapture = vi.fn();
    fire("pointerdown", 1);
    canvas.eventsEnabled = false;
    expect(surface.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    fire("pointerdown", 2);
    expect(surface.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);

    await start();
    expect(
        Object.getOwnPropertyDescriptor(canvas, "eventsEnabled"),
    ).toMatchObject({
        value: false,
        writable: true,
    });
});

test("canvas-only input skips hit testing and disabled canvases in a stack", async () => {
    const canvas = await start({ elements: false, preventScroll: true });
    const overlay = new Game.Canvas(dimensions);
    Game.addCanvas(overlay);
    overlay.eventsEnabled = false;
    const down = vi.fn();
    const other = vi.fn();
    const target = box(50);
    canvas.addChild(target);
    target.addEventListener("pointerdown", other);
    overlay.addEventListener("pointerdown", other);
    canvas.addEventListener("pointerdown", down);
    fire("pointerdown", 3, 50, 50, overlay.getHtmlCanvasElement());
    expect(other).not.toHaveBeenCalled();
    expect(down).toHaveBeenCalledOnce();
    expect(overlay.getHtmlCanvasElement().style.touchAction).toBe("none");
});
