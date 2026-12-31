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
        composed: true,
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
// "who pointerId type x", for each event an element or canvas gets
function record(listeners: Record<string, Game.Element | Game.Canvas>) {
    const log: string[] = [];
    for (const [name, listener] of Object.entries(listeners)) {
        for (const type of [
            "pointerdown",
            "pointermove",
            "pointerup",
            "pointercancel",
        ] as const) {
            listener.addEventListener(
                type,
                ({ pointerId, type, x }: Game.PointerData) =>
                    log.push([name, pointerId, type, x].join(" ")),
            );
        }
    }
    return log;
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
    const log = record({ back: behind, left, right, group, canvas });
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
    fire("pointercancel", 1, 0, 0); // a browser doesn't tell where it cancelled a touch
    expect(log).toEqual([
        "left 1 pointermove 150",
        "group 1 pointermove 150",
        "canvas 1 pointermove 150",
        "right 2 pointerup -30",
        "group 2 pointerup -30",
        "canvas 2 pointerup -30",
        "left 1 pointercancel 150",
        "group 1 pointercancel 150",
        "canvas 1 pointercancel 150",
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
    "an element that stops the event",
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
    if (reason === "an element that stops the event") {
        const hud = document.createElement("div");
        hud.addEventListener("pointerup", (event) => event.stopPropagation());
        Game.getCanvasContainer().append(hud);
        fire("pointerup", 7, 900, 0, hud);
    }
    if (reason === "reinit") await start();
    fire("pointerup", 7, 5, 5, surface);
    window.dispatchEvent(new Event("blur"));
    expect(stop).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ type: "pointercancel", pointerId: 7, x: 70 }),
    );
});

test("a listener that fails at the end of a drag doesn't keep init() from replacing the game", async () => {
    const reportError = vi
        .spyOn(window, "reportError")
        .mockImplementation(() => {});
    const canvas = await start(true);
    const error = new Error("no drag");
    const cancelled: number[] = [];
    canvas.addEventListener(
        "pointercancel",
        ({ pointerId }: Game.PointerData) => {
            cancelled.push(pointerId);
            if (pointerId === 7) throw error;
        },
    );
    fire("pointerdown", 7);
    fire("pointerdown", 8);

    const next = await start();

    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
    expect(cancelled).toEqual([7, 8]);
    expect(
        Object.getOwnPropertyDescriptor(canvas, "eventsEnabled"),
    ).toMatchObject({
        value: true,
        writable: true,
    });
    expect(next).not.toBe(canvas);
    expect(document.querySelectorAll("#Game-canvasContainer")).toHaveLength(1);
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

test("disabling one canvas cancels both drags even if the first listener throws", async () => {
    const base = await start(true);
    const overlay = new Game.Canvas(dimensions);
    Game.addCanvas(overlay);
    const log = record({ base, overlay });
    overlay.addEventListener("pointercancel", ({ pointerId }) => {
        if (pointerId === 1) throw new Error("drag failed");
    });
    fire("pointerdown", 1);
    fire("pointerdown", 2);
    log.length = 0;

    expect(() => {
        overlay.eventsEnabled = false;
    }).toThrow("drag failed");
    fire("pointerup", 1);
    fire("pointerup", 2);
    expect(log).toEqual([
        "overlay 1 pointercancel 50",
        "overlay 2 pointercancel 50",
        "base 1 pointerup 50",
        "base 2 pointerup 50",
    ]);
});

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

test("a cancelled drag cannot reopen a scene or leave listeners behind on unmount", async () => {
    const controller = new AbortController();
    await Game.init({
        ...dimensions,
        container: document.body,
        pointerEvents: true,
        startPaused: true,
        signal: controller.signal,
    });
    const next = new Game.Scene();
    const enter = vi.spyOn(next, "enter");
    const resume = vi.fn();
    const cancelled = vi.fn(() => {
        Game.setScene(next);
        Game.addEventListener("resume", resume);
    });
    Game.getCanvas().addEventListener("pointercancel", cancelled);
    fire("pointerdown", 1);
    controller.abort();
    expect(cancelled).toHaveBeenCalledOnce();
    expect(enter).not.toHaveBeenCalled();
    expect(Game.getScene()).toBeNull();
    expect(Game.removeEventListener("resume", resume)).toBe(false);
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

test("a child that listens gets the press under a sibling that doesn't, before their container", async () => {
    const canvas = await start(true);
    const button = box(50);
    const icon = box(60); // drawn over a part of the button
    const panel = new Game.Container({ children: [button, icon] });
    canvas.addChild(panel);
    const log = record({ button, panel });
    fire("pointerdown", 1, 55);
    fire("pointerdown", 2, 67); // only the icon is there
    expect(log).toEqual([
        "button 1 pointerdown 55",
        "panel 1 pointerdown 55",
        "panel 2 pointerdown 67",
    ]);
});

test("a container keeps the drag of a child that is moved to another canvas, and then destroyed", async () => {
    const canvas = await start(true);
    const front = new Game.Canvas(dimensions);
    front.camera = new Game.Camera({ ...dimensions, zoom: 2 });
    Game.addCanvas(front);
    const card = box(50);
    const hand = new Game.Container({ children: card });
    canvas.addChild(hand);
    const log = record({ card, hand });
    hand.addEventListener("pointerdown", () => front.addChild(card));
    fire("pointerdown", 1);
    fire("pointermove", 1, 70);
    card.destroy();
    fire("pointerup", 1, 90);
    expect(log).toEqual([
        "card 1 pointerdown 50",
        "hand 1 pointerdown 50",
        "card 1 pointermove 85", // where the front canvas' camera draws x 70
        "hand 1 pointermove 70",
        "hand 1 pointerup 90",
    ]);
});

test.each(["pointerdown", "pointermove"] as const)(
    "an element that is moved to the canvas behind on a %s gets it once",
    async (type) => {
        const game = await start(true);
        const shop = new Game.Canvas(dimensions);
        Game.addCanvas(shop);
        const slot = box(50);
        const label = box(50);
        const icon = box(50);
        const tower = new Game.Container({ children: [label, icon] });
        game.addChild(slot);
        shop.addChild(tower);
        const log = record({ icon, label, tower, slot });
        icon.addEventListener(type, () => game.addChild(tower));
        fire(type, 1);
        expect(log).toEqual([
            `icon 1 ${type} 50`,
            `tower 1 ${type} 50`,
            `slot 1 ${type} 50`,
        ]);
        if (type === "pointermove") return;
        log.length = 0;
        fire("pointerup", 1, 90);
        expect(log).toEqual([
            "icon 1 pointerup 90",
            "tower 1 pointerup 90",
            "slot 1 pointerup 90",
        ]);
    },
);

test("a smaller canvas over the game only gets the input on it, and the rest of a drag that starts there", async () => {
    const game = await start(true);
    const minimap = new Game.Canvas({ width: 50, height: 40 });
    Game.addCanvas(minimap);
    const log = record({ minimap, game });
    fire("pointermove", 1, 150);
    fire("pointerdown", 1, 150);
    fire("pointerup", 1, 30, 30);
    expect(log).toEqual([
        "game 1 pointermove 150",
        "game 1 pointerdown 150",
        "game 1 pointerup 30",
    ]);
    log.length = 0;
    fire("pointerdown", 2, 30, 30);
    fire("pointerup", 2, 150);
    expect(log).toEqual([
        "minimap 2 pointerdown 30",
        "game 2 pointerdown 30",
        "minimap 2 pointerup 150",
        "game 2 pointerup 150",
    ]);
    log.length = 0;
    fire("pointerdown", 3, -0.5); // on the game's edge, where the browser rounds the position down
    expect(log).toEqual(["game 3 pointerdown -0.5"]);
});

test.each(["open", "closed"] as const)(
    "a game in a shadow root (%s) tells a release on it from one beside it",
    async (mode) => {
        const host = document.createElement("div");
        const root = host.attachShadow({ mode });
        const container = document.createElement("div");
        const aside = document.createElement("div");
        root.append(container, aside);
        document.body.append(host);
        try {
            await Game.init({
                ...dimensions,
                container,
                pointerEvents: true,
                startPaused: true,
            });
            const log = record({ canvas: Game.getCanvas() });
            fire("pointerdown", 1);
            fire("pointerup", 1, 60);
            fire("pointerdown", 2);
            fire("pointerup", 2, 900, 0, aside);
            expect(log).toEqual([
                "canvas 1 pointerdown 50",
                "canvas 1 pointerup 60",
                "canvas 2 pointerdown 50",
                "canvas 2 pointercancel 50",
            ]);
        } finally {
            host.remove();
        }
    },
);

test.each(["open", "closed"] as const)(
    "a release stopped beside the game still cancels the drag (%s shadow root)",
    async (mode) => {
        const host = document.createElement("div");
        const root = host.attachShadow({ mode });
        const container = document.createElement("div");
        const inside = document.createElement("button");
        const outside = document.createElement("button");
        document.body.append(host, outside);
        try {
            await Game.init({
                ...dimensions,
                container,
                pointerEvents: { capture: false },
                startPaused: true,
            });
            // The page can put the game in a shadow tree after initialization.
            root.append(container, inside);
            const log = record({ canvas: Game.getCanvas() });
            fire("pointerdown", 1);
            fire("pointerup", 1);
            expect(log.splice(0)).toEqual([
                "canvas 1 pointerdown 50",
                "canvas 1 pointerup 50",
            ]);
            for (const target of [outside, inside]) {
                for (const type of ["pointerup", "pointercancel"]) {
                    target.addEventListener(type, (event) =>
                        event.stopPropagation(),
                    );
                    fire("pointerdown", 2);
                    fire(type, 2, 900, 0, target);
                    expect(log.splice(0)).toEqual([
                        "canvas 2 pointerdown 50",
                        "canvas 2 pointercancel 50",
                    ]);
                }
            }
            Game.stopGameLoop();
            expect(log).toEqual([]);
        } finally {
            host.remove();
            outside.remove();
        }
    },
);

test("without capture, a touch is let go of when it starts, so it ends like a mouse", async () => {
    const canvas = await start({ capture: false });
    const surface = canvas.getHtmlCanvasElement();
    let captured = true; // a browser captures every touch on its own
    surface.hasPointerCapture = () => captured;
    surface.releasePointerCapture = () => {
        captured = false;
    };
    const log = record({ canvas });
    fire("pointerdown", 2);
    expect(captured).toBe(false);
    fire("lostpointercapture", 2);
    fire("pointermove", 2, 70);
    fire("pointerup", 2, 900, 0, document.body);
    expect(log).toEqual([
        "canvas 2 pointerdown 50",
        "canvas 2 pointermove 70",
        "canvas 2 pointercancel 70",
    ]);
});

test("without capture, a smaller canvas over the game gets what is dragged onto it", async () => {
    const game = await start({ capture: false });
    const trash = new Game.Canvas({ width: 60, height: 60 });
    Game.addCanvas(trash);
    const bin = box(30);
    trash.addChild(bin);
    const log = record({ bin, trash, game });
    fire("pointerdown", 1, 150);
    fire("pointermove", 1, 140);
    fire("pointermove", 1, 30);
    fire("pointerup", 1, 30);
    fire("pointerup", 1, 30);
    expect(log).toEqual([
        "game 1 pointerdown 150",
        "game 1 pointermove 140",
        "bin 1 pointermove 30",
        "trash 1 pointermove 30",
        "game 1 pointermove 30",
        "bin 1 pointerup 30",
        "trash 1 pointerup 30",
        "game 1 pointerup 30",
    ]);

    log.length = 0;
    fire("pointerdown", 2, 150);
    fire("pointermove", 2, 30);
    window.dispatchEvent(new Event("blur"));
    expect(log.slice(4)).toEqual([
        "bin 2 pointercancel 30",
        "trash 2 pointercancel 30",
        "game 2 pointercancel 30",
    ]);

    // like for the drags that started on it, enabling it again is for the next one
    log.length = 0;
    fire("pointerdown", 3, 150);
    trash.eventsEnabled = false;
    trash.eventsEnabled = true;
    fire("pointerup", 3, 30);
    expect(log).toEqual(["game 3 pointerdown 150", "game 3 pointerup 30"]);
});

test("a mouse that moves without a button ends the drag whose release was lost", async () => {
    const canvas = await start(true);
    const log = record({ canvas });
    const mouse = (type: string, clientX: number, buttons: number) =>
        canvas.getHtmlCanvasElement().dispatchEvent(
            new PointerEvent(type, {
                pointerId: 9,
                pointerType: "mouse",
                clientX,
                clientY: 50,
                buttons,
                bubbles: true,
            }),
        );
    mouse("pointerdown", 50, 2);
    mouse("pointermove", 70, 2);
    // the browser's context menu took the release
    mouse("pointermove", 150, 0);
    mouse("pointermove", 160, 0);
    expect(log).toEqual([
        "canvas 9 pointerdown 50",
        "canvas 9 pointermove 70",
        "canvas 9 pointercancel 70",
        "canvas 9 pointermove 150",
        "canvas 9 pointermove 160",
    ]);
});
