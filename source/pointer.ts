import { trackEvent } from "./browser_event.js";
import type { Canvas } from "./canvas.js";
import { Cleanup } from "./cleanup.js";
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
    | "pointerdown"
    | "pointermove"
    | "pointerup"
    | "pointercancel";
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
    /** The browser event. For a cancelled drag, the last one with a position. */
    event: PointerEvent;
}

interface Drag {
    surface: HTMLCanvasElement;
    last: PointerEvent;
    /**
     * The canvases that were enabled when it started. For each one that got the press, the pressed element and the
     * containers it was in.
     */
    targets: Map<Canvas, readonly Element[] | null>;
}

/** Only the game's own canvas surfaces receive gameplay input. @internal */
export function isCanvasSurface(
    target: EventTarget | null,
    container: HTMLElement,
): target is HTMLCanvasElement {
    return (
        target instanceof HTMLCanvasElement && target.parentNode === container
    );
}

function pathOf(target: Element | null) {
    const path: Element[] = [];
    for (let element = target; element; element = element._container) {
        path.push(element);
    }
    return path;
}

// The canvas and layer an element is in now. A listener can move, detach or destroy it while a pointer is down.
function placeOf(element: Element) {
    let top = element;
    while (top._container && !top._destroyed) top = top._container;
    return top._destroyed || !top._parent_canvas
        ? null
        : { canvas: top._parent_canvas, parallax: top.parallax };
}

/** @internal */
export function listenForPointers(
    container: HTMLElement,
    canvases: Canvas[],
    options: PointerOptions,
) {
    const active = new Map<number, Drag>();
    const capture = options.capture ?? true;

    function dispatch(
        type: PointerAction,
        event: PointerEvent,
        drag?: Drag,
        layers = canvases.slice().reverse(),
    ) {
        const { pointerId, pointerType, clientX, clientY } = event;
        const at = (canvas: Canvas, parallax = 1) => {
            const point = canvas.clientToCanvas(clientX, clientY);
            const { camera } = canvas;
            // A layer that the camera has passed uses the position on the canvas.
            const layer = camera && camera.zoomAt(parallax) > 0 ? parallax : 1;
            const { x, y } =
                camera?.screenToWorld(point.x, point.y, layer) ?? point;
            return { canvas, canvasX: point.x, canvasY: point.y, x, y };
        };
        const pressing = type === "pointerdown";
        const ending = type === "pointerup" || type === "pointercancel";
        // A listener can move an element to the next canvas, where it doesn't get the same event again.
        const received = new Set<Element>();
        // A release-only handler still needs to own its drag from the start.
        const listens = (element: Element) =>
            (pressing && capture
                ? ACTIONS.some((action) => element.hasListeners(action))
                : element.hasListeners(type)) &&
            !element._getOwnerScene()?._isCause(event) &&
            !pathOf(element).some((parent) => received.has(parent));
        for (const canvas of layers) {
            if (drag && !ending && active.get(pointerId) !== drag) return;
            const held = drag?.targets.get(canvas);
            const position = at(canvas);
            const point = { x: position.canvasX, y: position.canvasY };
            // The canvases can have different sizes, and only one of them is the browser's target.
            const inside =
                event.target === canvas._canvas ||
                canvas.isInCanvas(point.x, point.y);
            if (drag && !pressing) {
                // A canvas that a press enables doesn't get the rest of it, even without capture.
                if (held === undefined) continue;
                if (ending) drag.targets.delete(canvas);
                // It started on another canvas. Without capture, it's also for the ones that it's moved onto.
                if (held === null && (capture || !inside)) continue;
            } else {
                if (!canvas.eventsEnabled) continue;
                if (!inside) {
                    drag?.targets.set(canvas, null);
                    continue;
                }
            }
            const path =
                options.elements === false
                    ? []
                    : capture && held
                      ? held
                      : pathOf(canvas._pointerTarget(point, listens));
            for (const element of path) received.add(element);
            if (pressing) drag?.targets.set(canvas, path);
            const interrupted = () =>
                drag && !ending && !drag.targets.has(canvas);
            const receivers = path.flatMap((element) => {
                const place = placeOf(element);
                return place
                    ? { element, position: at(place.canvas, place.parallax) }
                    : [];
            });
            const data: PointerData = {
                type,
                pointerId,
                pointerType,
                event,
                target: receivers[0]?.element ?? null,
                ...position,
            };
            for (const { element, position } of receivers) {
                if (interrupted()) break;
                element.dispatchEvent(type, { ...data, ...position });
            }
            if (!interrupted()) canvas.dispatchEvent(type, data);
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

    const pointer = trackEvent((event: PointerEvent) => {
        const surface = event.target;
        if (!isCanvasSurface(surface, container)) return;
        const { pointerId } = event;
        let drag = active.get(pointerId);
        switch (event.type) {
            case "pointerdown":
                if (drag) finish(drag, "pointercancel");
                if (!canvases.some((canvas) => canvas.eventsEnabled)) return;
                drag = { surface, last: event, targets: new Map() };
                active.set(pointerId, drag);
                if (capture) {
                    try {
                        surface.setPointerCapture?.(pointerId);
                    } catch {
                        // Synthetic or already released pointers cannot be captured.
                    }
                } else if (surface.hasPointerCapture?.(pointerId)) {
                    // The browser captures a touch by itself, unlike a mouse.
                    surface.releasePointerCapture(pointerId);
                }
                dispatch("pointerdown", event, drag);
                break;
            case "pointermove":
                // The page can miss a release, like the one of a right click that opens the browser's menu.
                if (
                    drag &&
                    event.pointerType === "mouse" &&
                    event.buttons === 0
                ) {
                    finish(drag, "pointercancel");
                    drag = undefined;
                }
                if (drag) drag.last = event;
                dispatch("pointermove", event, drag);
                break;
            case "pointerup":
            case "pointercancel":
                if (drag) {
                    // The browser's pointercancel has no position.
                    if (event.type === "pointerup") drag.last = event;
                    finish(drag, event.type);
                }
                break;
            case "lostpointercapture":
                if (capture && drag && drag.surface === surface)
                    finish(drag, "pointercancel");
                break;
        }
    });

    function cancelAll() {
        cancelDrags();
    }

    function cancelDrags(canvas?: Canvas) {
        if (!active.size) return;
        // Native capture is shared by all layers on the same surface.
        const all = !canvas || !canvases.some((layer) => layer.eventsEnabled);
        const cleanup = new Cleanup();
        for (const drag of [...active.values()]) {
            if (all) {
                cleanup.attempt(() => finish(drag, "pointercancel"));
            } else if (drag.targets.has(canvas)) {
                cleanup.attempt(() =>
                    dispatch("pointercancel", drag.last, drag, [canvas]),
                );
            }
        }
        cleanup.finish();
    }

    // Keep eventsEnabled a public field that subclasses can initialize. Observe
    // it only after construction, while this game has pointer input enabled.
    function attach(canvas: Canvas) {
        if (options.preventScroll) canvas._canvas.style.touchAction = "none";
        let enabled = canvas.eventsEnabled;
        Object.defineProperty(canvas, "eventsEnabled", {
            configurable: true,
            enumerable: true,
            get: () => enabled,
            set(value: boolean) {
                if (value === enabled) return;
                enabled = value;
                if (!enabled) cancelDrags(canvas);
            },
        });
    }

    // Catch a release outside the game before another control can stop propagation.
    const releases = new AbortController();
    function outside(event: Event) {
        if (!(event instanceof PointerEvent)) return;
        const drag = active.get(event.pointerId);
        if (!drag || isCanvasSurface(event.target, container)) return;

        // Outside a shadow root the browser reports its host as the target. Continue capturing this event
        // inside the root, where we can tell a release on the game from one on a neighbouring control.
        if (event.eventPhase === Event.CAPTURING_PHASE) {
            let root = container.getRootNode();
            while (root instanceof ShadowRoot) {
                if (root.host === event.target) {
                    root.addEventListener(event.type, outside, {
                        capture: true,
                        once: true,
                        signal: releases.signal,
                    });
                    return;
                }
                root = root.host.getRootNode();
            }
        }
        finish(drag, "pointercancel");
    }

    for (const type of ACTIONS) container.addEventListener(type, pointer);
    container.addEventListener("lostpointercapture", pointer);
    for (const type of ["pointerup", "pointercancel"]) {
        window.addEventListener(type, outside, {
            capture: true,
            signal: releases.signal,
        });
        // A release on the host itself never enters its shadow root.
        window.addEventListener(type, outside, { signal: releases.signal });
    }
    window.addEventListener("blur", cancelAll);
    return {
        attach,
        cancelAll,
        destroy() {
            for (const type of ACTIONS)
                container.removeEventListener(type, pointer);
            container.removeEventListener("lostpointercapture", pointer);
            releases.abort();
            window.removeEventListener("blur", cancelAll);
            try {
                cancelAll();
            } finally {
                for (const canvas of canvases) {
                    Object.defineProperty(canvas, "eventsEnabled", {
                        value: canvas.eventsEnabled,
                        writable: true,
                    });
                }
            }
        },
    };
}
