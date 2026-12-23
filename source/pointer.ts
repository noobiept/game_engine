import type { Canvas } from "./canvas.js";
import type { Element } from "./element.js";

export interface PointerOptions {
    /** Set to false for canvas-only aiming, avoiding hit tests against individual elements. */
    elements?: boolean;
    /** Keep receiving a drag after it leaves the pressed element or canvas. Defaults to true. */
    capture?: boolean;
    /** Disable browser panning and zooming over the game canvases. Defaults to false. */
    preventScroll?: boolean;
}

export type PointerAction =
    "pointerdown" | "pointermove" | "pointerup" | "pointercancel";
const ACTIONS: PointerAction[] = [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
];

export interface PointerData {
    type: PointerAction;
    pointerId: number;
    pointerType: string;
    /** World coordinates. Element listeners use the parallax of their layer. */
    x: number;
    y: number;
    /** Drawing coordinates before camera conversion. */
    canvasX: number;
    canvasY: number;
    canvas: Canvas;
    /** The front element handling this event, or null for input on the canvas alone. */
    target: Element | null;
    /** The browser event, or the last pointer event when the game cancels a drag. */
    event: PointerEvent;
}

interface Drag {
    surface: HTMLCanvasElement;
    last: PointerEvent;
    targets: Map<Canvas, Element | null>;
}

// A listener can detach or destroy the pressed element while a pointer is down.
function pathToCanvas(target: Element | null, canvas: Canvas) {
    const path: Element[] = [];
    for (let element = target; element; element = element._container) {
        if (element._destroyed) return [];
        path.push(element);
        if (element._parent_canvas === canvas) return path;
    }
    return [];
}

/** @internal */
export function listenForPointers(
    container: HTMLElement,
    canvases: Canvas[],
    options: PointerOptions,
) {
    const active = new Map<number, Drag>();
    const capture = options.capture ?? true;

    function dispatch(type: PointerAction, event: PointerEvent, drag?: Drag) {
        const { pointerId, pointerType, clientX, clientY } = event;
        const pressing = type === "pointerdown" && capture;
        // A release-only handler still needs to own its drag from the start.
        const listens = (element: Element) =>
            pressing
                ? ACTIONS.some((action) => element.hasListeners(action))
                : element.hasListeners(type);
        const interrupted = () =>
            drag &&
            (type === "pointerdown" || type === "pointermove") &&
            active.get(pointerId) !== drag;
        for (const canvas of canvases.slice().reverse()) {
            if (interrupted()) return;
            if (!canvas.eventsEnabled) continue;
            const point = canvas.clientToCanvas(clientX, clientY);
            const held = drag?.targets.get(canvas);
            const target =
                options.elements === false
                    ? null
                    : held === undefined
                      ? canvas._pointerTarget(point, listens)
                      : held;
            if (pressing) drag?.targets.set(canvas, target);
            const path = pathToCanvas(target, canvas);
            const world =
                canvas.camera?.screenToWorld(point.x, point.y) ?? point;
            const data: PointerData = {
                type,
                pointerId,
                pointerType,
                event,
                canvas,
                target: path[0] ?? null,
                canvasX: point.x,
                canvasY: point.y,
                x: world.x,
                y: world.y,
            };
            if (path.length) {
                const { parallax } = path[path.length - 1];
                const position =
                    canvas.camera && canvas.camera.zoomAt(parallax) > 0
                        ? canvas.camera.screenToWorld(
                              point.x,
                              point.y,
                              parallax,
                          )
                        : world;
                const local = { ...data, ...position };
                for (const element of path) {
                    if (interrupted()) return;
                    element.dispatchEvent(type, local);
                }
            }
            if (interrupted()) return;
            canvas.dispatchEvent(type, data);
        }
    }

    function finish(drag: Drag, type: "pointerup" | "pointercancel") {
        const { pointerId } = drag.last;
        if (active.get(pointerId) !== drag) return;
        active.delete(pointerId);
        if (capture && drag.surface.hasPointerCapture?.(pointerId)) {
            drag.surface.releasePointerCapture(pointerId);
        }
        dispatch(type, drag.last, drag);
    }

    function pointer(event: PointerEvent) {
        const surface = event.target;
        if (
            !(surface instanceof HTMLCanvasElement) ||
            surface.parentNode !== container
        )
            return;
        const { pointerId } = event;
        let drag = active.get(pointerId);
        switch (event.type) {
            case "pointerdown":
                if (drag) finish(drag, "pointercancel");
                drag = { surface, last: event, targets: new Map() };
                active.set(pointerId, drag);
                if (capture) {
                    try {
                        surface.setPointerCapture?.(pointerId);
                    } catch {
                        // Synthetic or already released pointers cannot be captured.
                    }
                }
                dispatch("pointerdown", event, drag);
                break;
            case "pointermove":
                if (drag) drag.last = event;
                dispatch("pointermove", event, drag);
                break;
            case "pointerup":
            case "pointercancel":
                if (drag) {
                    drag.last = event;
                    finish(drag, event.type);
                }
                break;
            case "lostpointercapture":
                if (drag && drag.surface === surface)
                    finish(drag, "pointercancel");
                break;
        }
    }

    function cancelAll() {
        for (const drag of [...active.values()]) finish(drag, "pointercancel");
    }

    // A release outside the game can still arrive at the window if capture was unavailable or disabled.
    function outside(event: PointerEvent) {
        if (
            event.target instanceof HTMLCanvasElement &&
            event.target.parentNode === container
        )
            return;
        const drag = active.get(event.pointerId);
        if (drag) finish(drag, "pointercancel");
    }

    for (const type of ACTIONS) container.addEventListener(type, pointer);
    container.addEventListener("lostpointercapture", pointer);
    window.addEventListener("pointerup", outside, true);
    window.addEventListener("pointercancel", outside, true);
    window.addEventListener("blur", cancelAll);
    return {
        preventScroll: options.preventScroll,
        cancelAll,
        destroy() {
            for (const type of ACTIONS)
                container.removeEventListener(type, pointer);
            container.removeEventListener("lostpointercapture", pointer);
            window.removeEventListener("pointerup", outside, true);
            window.removeEventListener("pointercancel", outside, true);
            window.removeEventListener("blur", cancelAll);
            cancelAll();
        },
    };
}
