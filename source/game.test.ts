// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as Game from "./game";
import { CheckAll } from "./collision-detection/collision_check_all";
import { Container } from "./container";
import { Rectangle } from "./rectangle";
import { Tween } from "./tween";
import { advanceFrame } from "./testing";
import { Input } from "./keyboard";
import { getScene, Scene, setScene } from "./scene";
import { stubNavigatorGPU } from "../tests/fake_gpu";
import {
    createFrameDriver,
    flushMicrotasks,
    setDocumentHidden,
    stubCanvasContext,
} from "../tests/helpers";

let driver: ReturnType<typeof createFrameDriver>;

beforeEach(async function () {
    stubCanvasContext();
    driver = createFrameDriver();
    setDocumentHidden(false);

    await Game.init({ container: document.body, width: 100, height: 100 });
});

afterEach(function () {
    Game.stopGameLoop();
    Game.setFixedTimestep(null);
    Game.setFps(Infinity);
    Game.setMaxDeltaTime(0.25);
    Game.disableMouseMoveEvents();
    Game.removeAllCallbacks();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("local movement per logic step", () => {
    function makeChild() {
        const child = new Rectangle({ width: 4, height: 4, color: "red" });
        const parent = new Container({ children: [child] });
        Game.addElement(parent);
        return { child, parent };
    }

    test("variable updates include direct moves and tweens but ignore parent motion", () => {
        const { child, parent } = makeChild();
        child.x = 10;
        expect(child.deltaX).toBe(0);
        const seen: number[][] = [];
        child._has_logic = true;
        child.logic = () => seen.push([child.deltaX, child.deltaY]);
        Game.addToGameLoop(() => parent.addToPosition(2, 1));
        Game.addToGameLoop(() => child.addToPosition(-3, 0), {
            interval: false,
        });
        new Tween(child).to({ y: 8 }, 0.2).start();

        driver.frame(100);
        expect([child.deltaX, child.deltaY]).toEqual([-3, 4]);
        driver.frame(100);
        driver.frame(100);
        expect(seen).toEqual([
            [-3, 4],
            [0, 4],
            [0, 0],
        ]);
        expect([parent.deltaX, parent.deltaY]).toEqual([2, 1]);
    });

    test("manual steps start fresh and a teleport clears both axes", () => {
        const { child } = makeChild();
        Game.stopGameLoop();
        Game.addToGameLoop(
            () => {
                child.left += 3;
                expect(child.deltaX).toBe(3);
                child.addToPosition(1, -2);
            },
            { interval: false },
        );
        Game.step(0.1);
        expect([child.deltaX, child.deltaY]).toEqual([4, -2]);
        child.setPosition(200, 100);
        child.resetInterpolation();
        expect([child.deltaX, child.deltaY]).toEqual([0, 0]);
        Game.step(0.1);
        expect([child.deltaX, child.deltaY]).toEqual([0, 0]);
    });

    test("fixed updates keep only the last step across interpolated draws", () => {
        const { child } = makeChild();
        Game.setFixedTimestep(0.05);
        let step = 0;
        Game.addToGameLoop(() => child.addToPosition(++step, -1));
        driver.frame(110);
        expect([child.x, child.deltaX, child.deltaY]).toEqual([3, 2, -1]);
        driver.frame(10);
        expect([child.x, child.deltaX, child.deltaY]).toEqual([3, 2, -1]);
    });

    test("a manual display frame draws between steps and a manual logic step draws the latest pose", () => {
        Game.stopGameLoop();
        Game.setFixedTimestep(0.05);
        const { child } = makeChild();
        const frames: number[] = [];
        child.drawElement = () => frames.push(Game._getRenderAlpha());
        Game.addToGameLoop(() => child.addToPosition(10, 0));
        advanceFrame(0.125);
        expect(child.x).toBe(20);
        expect(frames[0]).toBeCloseTo(0.5);
        advanceFrame(0.01);
        expect(child.x).toBe(20);
        expect(frames[1]).toBeCloseTo(0.7);
        Game.step(0.05);
        expect(child.x).toBe(30);
        expect(frames[2]).toBe(1);
    });

    test("switching timing mid-step preserves that step and subsequent variable deltas", () => {
        const { child } = makeChild();
        Game.setFixedTimestep(0.01);
        Game.addToGameLoop(() => {
            child.x += 3;
            if (Game.getFixedTimestep()) Game.setFixedTimestep(null);
        });
        for (let i = 0; i < 3; i++) {
            driver.frame(10);
            expect(child.deltaX).toBe(3);
        }
    });
});

/**
 * Record the delta time of every update.
 */
function recordUpdates() {
    const deltas: number[] = [];

    Game.addToGameLoop((deltaTime) => deltas.push(deltaTime));

    return deltas;
}

describe("Game loop timing", function () {
    test("by default updates on every animation frame (at the display's refresh rate)", function () {
        const deltas = recordUpdates();

        driver.run(60, 60);
        expect(deltas).toHaveLength(60);

        driver.run(144, 144);
        expect(deltas).toHaveLength(60 + 144);
    });

    test("setFps(Infinity) removes the limit", function () {
        const deltas = recordUpdates();

        Game.setFps(30);
        driver.run(60);
        expect(deltas.length).toBeLessThanOrEqual(30);

        Game.setFps(Infinity);
        deltas.length = 0;
        driver.run(60);
        expect(deltas).toHaveLength(60);
    });

    test("updates at the set fps, on a 60Hz display", function () {
        for (const fps of [35, 50, 30]) {
            Game.setFps(fps);
            const deltas = recordUpdates();

            driver.run(600); // 10 seconds

            expect(deltas.length).toBeGreaterThanOrEqual(fps * 10 - 1);
            expect(deltas.length).toBeLessThanOrEqual(fps * 10);

            Game.removeAllCallbacks();
        }
    });

    test("the delta times add up to the time that passed", function () {
        const deltas = recordUpdates();

        driver.run(60);

        const total = deltas.reduce((sum, value) => sum + value, 0);

        // the last update was within a frame of the end
        expect(total).toBeGreaterThan(1 - 1 / 60 - 1e-9);
        expect(total).toBeLessThanOrEqual(1 + 1e-9);
    });

    test("the delta time is limited after a long pause", function () {
        const deltas = recordUpdates();

        driver.frame(5000);
        expect(deltas).toEqual([0.25]);

        Game.setMaxDeltaTime(0.1);
        driver.frame(5000);
        expect(deltas).toEqual([0.25, 0.1]);
    });

    test("setFps() and setMaxDeltaTime() validate the value", function () {
        expect(() => Game.setFps(0)).toThrow(RangeError);
        expect(() => Game.setFps(NaN)).toThrow(RangeError);
        expect(() => Game.setFps(Infinity)).not.toThrow();
        expect(() => Game.setMaxDeltaTime(-1)).toThrow(RangeError);
    });
});

describe("Game loop callbacks", function () {
    test("a callback with a delay keeps to its period", function () {
        let calls = 0;

        Game.addToGameLoop(() => calls++, { delay: 0.1 });
        driver.run(600); // 10 seconds

        expect(calls).toBeGreaterThanOrEqual(99);
        expect(calls).toBeLessThanOrEqual(100);
    });

    test("a timeout is only called once", function () {
        let calls = 0;

        Game.addToGameLoop(() => calls++, { delay: 0.1, interval: false });
        driver.run(60);

        expect(calls).toBe(1);
    });

    test("removing all the callbacks from a callback doesn't break the loop", function () {
        let otherCalls = 0;

        // the callbacks are called last to first, so the second one runs first
        Game.addToGameLoop(() => otherCalls++);
        Game.addToGameLoop(() => Game.removeAllCallbacks());

        expect(() => driver.run(10)).not.toThrow();
        expect(otherCalls).toBe(0);
    });

    test("removeFromGameLoop() removes every time the callback was added", function () {
        let calls = 0;
        const callback = () => calls++;

        Game.addToGameLoop(callback);
        Game.addToGameLoop(callback, { delay: 1 });

        expect(Game.removeFromGameLoop(callback)).toBe(true);
        driver.run(120);

        expect(calls).toBe(0);
        expect(Game.removeFromGameLoop(callback)).toBe(false);
    });
});

describe("Starting and stopping the game loop", function () {
    test("starting the loop again doesn't start a second loop", function () {
        const deltas = recordUpdates();

        Game.startGameLoop();
        Game.startGameLoop();

        expect(driver.pending).toBe(1);

        driver.run(60);
        expect(deltas).toHaveLength(60);
    });

    test("the loop pauses while the page is hidden, and resumes when it's visible", function () {
        setDocumentHidden(true);
        expect(Game.isGameLoopRunning()).toBe(false);
        expect(driver.pending).toBe(0);

        setDocumentHidden(false);
        expect(Game.isGameLoopRunning()).toBe(true);
        expect(driver.pending).toBe(1);
    });

    test("a loop stopped with stopGameLoop() isn't restarted when the page becomes visible", function () {
        Game.stopGameLoop();

        setDocumentHidden(true);
        setDocumentHidden(false);

        expect(Game.isGameLoopRunning()).toBe(false);
        expect(driver.pending).toBe(0);

        Game.startGameLoop();
        expect(Game.isGameLoopRunning()).toBe(true);
    });

    test("startPaused stays stopped across visibility changes and manual frames share the accumulator", async () => {
        await Game.init({
            container: document.body,
            width: 80,
            height: 80,
            startPaused: true,
        });
        const updates = recordUpdates();
        Game.setFixedTimestep(0.05);
        expect(driver.pending).toBe(0);
        setDocumentHidden(true);
        driver.frame(30000);
        setDocumentHidden(false);
        expect(driver.pending).toBe(0);
        advanceFrame(0.025);
        expect(updates).toEqual([]);
        Game.startGameLoop();
        driver.frame(50);
        expect(updates).toEqual([0.05]);
        Game.stopGameLoop();
        advanceFrame(0.025);
        expect(updates).toEqual([0.05, 0.05]);
        expect(driver.pending).toBe(0);
    });

    test("replacing a paused game starts a fresh frame interval and fixed step", async () => {
        const options = {
            container: document.body,
            width: 80,
            height: 80,
            startPaused: true,
        };
        await Game.init(options);
        Game.setFps(10);
        const updates = recordUpdates();
        advanceFrame(0.09);
        await Game.init(options);
        advanceFrame(0.01);
        expect(updates).toEqual([]);
        advanceFrame(0.09);
        expect(updates).toEqual([0.1]);

        Game.setFps(Infinity);
        Game.setFixedTimestep(0.05);
        advanceFrame(0.03);
        await Game.init(options);
        advanceFrame(0.02);
        expect(updates).toEqual([0.1]);
        advanceFrame(0.03);
        expect(updates).toEqual([0.1, 0.05]);
        expect(driver.pending).toBe(0);
    });

    test("elements destroyed while the loop is stopped are still taken out", async function () {
        const rect = new Rectangle({ width: 1, height: 1, color: "red" });
        Game.addElement(rect);
        Game.stopGameLoop();

        rect.destroy();
        await flushMicrotasks();

        expect(Game.getCanvas().getAllChildren()).toHaveLength(0);
    });

    test("elements destroyed during an update are taken out at the end of it", function () {
        const rect = new Rectangle({ width: 1, height: 1, color: "red" });
        let inCanvasDuringUpdate: boolean | null = null;

        Game.addElement(rect);
        Game.addToGameLoop(
            () => {
                rect.destroy();
                inCanvasDuringUpdate = Game.getCanvas()
                    .getAllChildren()
                    .includes(rect);
            },
            { interval: false },
        );

        driver.run(3);

        expect(inCanvasDuringUpdate).toBe(true);
        expect(Game.getCanvas().getAllChildren()).toHaveLength(0);
    });

    test("init() again replaces the previous game", async function () {
        const firstCanvas = Game.getCanvas();
        const rect = new Rectangle({ width: 1, height: 1, color: "red" });
        Game.addElement(rect);

        await Game.init({ container: document.body, width: 50, height: 50 });

        expect(Game.getCanvas()).not.toBe(firstCanvas);
        expect(Game.getCanvas().width).toBe(50);
        expect(document.querySelectorAll("#Game-canvasContainer")).toHaveLength(
            1,
        );
        expect(firstCanvas.getAllChildren()).toHaveLength(0);
        expect(driver.pending).toBe(1);

        // the detached element can be added to the new game
        Game.addElement(rect);
        expect(Game.getCanvas().getAllChildren()).toEqual([rect]);
    });

    test("init() again replaces a game that fails while it's taken down, and reports why", async function () {
        const reportError = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const collision = new CheckAll();
        const makeRect = () =>
            new Rectangle({ width: 1, height: 1, color: "red" });
        const [destroyed, first, last] = [makeRect(), makeRect(), makeRect()];
        await Game.init({
            container: document.body,
            width: 100,
            height: 100,
            collision,
        });
        const firstCanvas = Game.getCanvas();
        Game.addElement([destroyed, first, last]);
        destroyed.destroy();
        const onPause = () => {
            Game.removeEventListener("pause", onPause);
            throw new Error("from the pause event");
        };
        Game.addEventListener("pause", onPause);
        const names = new Map([
            [destroyed, "destroyed"],
            [first, "first"],
        ]);
        vi.spyOn(collision, "remove").mockImplementation((element) => {
            const name = names.get(element as Rectangle);
            if (name) throw new Error(`${name} not removed`);
        });

        await Game.init({ container: document.body, width: 50, height: 50 });

        expect(reportError.mock.calls).toEqual([
            [new Error("from the pause event")],
            [new Error("destroyed not removed")],
            [new Error("first not removed")],
        ]);
        expect(Game.getCanvas().width).toBe(50);
        expect(document.querySelectorAll("#Game-canvasContainer")).toHaveLength(
            1,
        );
        expect(firstCanvas.getAllChildren()).toHaveLength(0);
        expect(Game.isGameLoopRunning()).toBe(true);
        expect(driver.pending).toBe(1);

        Game.addElement([first, last]);
        expect(Game.getCanvas().getAllChildren()).toEqual([first, last]);
    });

    test("init() sets up the game once it resolves, not right away", async function () {
        const firstCanvas = Game.getCanvas();
        const ready = Game.init({
            container: document.body,
            width: 50,
            height: 50,
            renderer: "2d",
        });

        expect(Game.getCanvas()).toBe(firstCanvas);

        await ready;
        expect(Game.getCanvas()).not.toBe(firstCanvas);
        expect(Game.getCanvas().width).toBe(50);
    });

    test('init() with "auto" draws with the 2d context when the browser has no WebGPU, and "webgpu" rejects', async function () {
        const firstCanvas = Game.getCanvas();

        await expect(
            Game.init({
                container: document.body,
                width: 50,
                height: 50,
                renderer: "webgpu",
            }),
        ).rejects.toThrow("WebGPU isn't available in this browser.");
        expect(Game.getCanvas()).toBe(firstCanvas);

        await Game.init({
            container: document.body,
            width: 50,
            height: 50,
            renderer: "auto",
        });
        expect(Game.getCanvas().getRenderer().type).toBe("2d");
    });

    test("init() called again before it's ready: the last one sets up the game, and the others reject", async function () {
        const first = Game.init({
            container: document.body,
            width: 10,
            height: 10,
        });
        const second = Game.init({
            container: document.body,
            width: 20,
            height: 20,
        });

        await expect(first).rejects.toThrow("called again");
        await second;
        expect(Game.getCanvas().width).toBe(20);
    });

    test("an init() that's still waiting when the engine is reset doesn't set up its game", async function () {
        const pending = Game.init({
            container: document.body,
            width: 10,
            height: 10,
        });

        Game._reset();

        await expect(pending).rejects.toThrow("called again");
        expect(Game.getCanvas()).toBe(undefined);
    });

    test("init() rejects an unknown renderer, and keeps the previous game", async function () {
        const firstCanvas = Game.getCanvas();

        await expect(
            Game.init({
                container: document.body,
                width: 50,
                height: 50,
                renderer: "webgl" as any,
            }),
        ).rejects.toThrow(TypeError);

        expect(Game.getCanvas()).toBe(firstCanvas);
        expect(firstCanvas.getHtmlCanvasElement().isConnected).toBe(true);
    });

    test("init() names the game's canvas after the label, for screen readers", async function () {
        await Game.init({
            container: document.body,
            width: 50,
            height: 50,
            label: "Snake",
        });

        const element = Game.getCanvas().getHtmlCanvasElement();

        expect(element.getAttribute("role")).toBe("img");
        expect(element.getAttribute("aria-label")).toBe("Snake");
    });
});

describe("a host's lifetime", () => {
    const settings = { container: document.body, width: 30, height: 40 };

    afterEach(() => Game._reset());

    test("aborting a detached host during startup never appends and keeps the previous game", async () => {
        const previous = Game.getCanvas();
        const host = document.createElement("div");
        document.body.append(host);
        const append = vi.spyOn(host, "appendChild");
        const controller = new AbortController();
        const options = {
            ...settings,
            container: host,
            signal: controller.signal,
        };
        const ready = Game.init(options);
        host.remove();
        controller.abort();
        await expect(ready).rejects.toMatchObject({ name: "AbortError" });
        await expect(Game.init(options)).rejects.toBe(controller.signal.reason);
        expect(append).not.toHaveBeenCalled();
        expect(Game.getCanvas()).toBe(previous);
        expect(driver.pending).toBe(1);
    });

    test("abort rejects promptly even when the GPU request has not settled", async () => {
        let finish!: () => void;
        const device = new Promise<null>((resolve) => {
            finish = () => resolve(null);
        });
        const restore = stubNavigatorGPU([device]);
        const previous = Game.getCanvas();
        const controller = new AbortController();
        try {
            const pending = Game.init({
                ...settings,
                signal: controller.signal,
                renderer: "auto",
            });
            controller.abort(new Error("left the route"));
            await expect(pending).rejects.toThrow("left the route");
            finish();
            await Game.init({ ...settings, renderer: "auto", width: 50 });
            expect(Game.getCanvas()).not.toBe(previous);
            expect(Game.getCanvas().width).toBe(50);
            expect(driver.pending).toBe(1);
        } finally {
            finish();
            restore();
        }
    });

    test("abort closes a running game once, without removing the host's other content", async () => {
        const controller = new AbortController();
        const host = document.createElement("div");
        host.textContent = "Keep me";
        await Game.init({
            ...settings,
            container: host,
            pointerEvents: true,
            signal: controller.signal,
        });
        const scene = new Scene();
        setScene(scene);
        const exit = vi.fn();
        const heard = vi.fn();
        scene.onExit(exit);
        scene.listen(window, "keydown", heard);
        const input = new Input({ move: "KeyD" });
        const target = new Rectangle({ width: 2, height: 2, color: "red" });
        scene.addElement(target);
        const tween = new Tween({ x: 0 }).to({ x: 10 }, 1).start();
        const callback = vi.fn();
        Game.addToGameLoop(callback);
        Game.addEventListener("pause", heard);
        Game.addEventListener("resume", heard);
        controller.abort();
        controller.abort();
        expect(exit).toHaveBeenCalledOnce();
        expect(getScene()).toBeNull();
        expect(target.isDestroyed()).toBe(true);
        expect(tween.active).toBe(false);
        expect(host.innerHTML).toBe("Keep me");
        expect(Game.getCanvas()).toBeUndefined();
        expect(Game.getCanvasContainer()).toBeUndefined();
        setDocumentHidden(true);
        setDocumentHidden(false);
        Game.startGameLoop();
        expect(driver.pending).toBe(0);
        const key = new KeyboardEvent("keydown", {
            code: "KeyD",
            cancelable: true,
        });
        window.dispatchEvent(key);
        expect(key.defaultPrevented).toBe(false);
        expect(input.isHeld("move")).toBe(false);
        await Game.init(settings);
        driver.frame(20);
        expect(callback).not.toHaveBeenCalled();
        expect(heard).not.toHaveBeenCalled();
        expect(driver.pending).toBe(1);
    });

    test("a newer successful init takes ownership of the scene, controls and loop", async () => {
        const first = new AbortController();
        const second = new AbortController();
        await Game.init({ ...settings, signal: first.signal });
        const scene = new Scene();
        setScene(scene);
        const input = new Input({ go: "Space" });
        const update = vi.fn();
        scene.addToGameLoop(update);
        await Game.init({ ...settings, signal: second.signal });
        const canvas = Game.getCanvas();
        first.abort();
        expect(Game.getCanvas()).toBe(canvas);
        expect(getScene()).toBe(scene);
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
        expect(input.getPresses()).toEqual(["go"]);
        driver.frame(10);
        expect(update).toHaveBeenCalledOnce();
        expect(driver.pending).toBe(1);
        second.abort();
        expect(scene.active).toBe(false);
        expect(driver.pending).toBe(0);
    });

    test("an abort listener closing the scene waits for the draw to finish", async () => {
        const controller = new AbortController();
        await Game.init({ ...settings, signal: controller.signal });
        const scene = new Scene();
        setScene(scene);
        controller.signal.addEventListener("abort", () => setScene(null));
        Game.getCanvas().draw(() => {
            controller.abort();
            expect(scene.active).toBe(true);
        });
        await flushMicrotasks();
        expect(scene.active).toBe(false);
        expect(Game.getCanvas()).toBeUndefined();
    });

    test("a pause handler cannot start the outgoing loop or override startPaused", async () => {
        const resume = vi.fn();
        Game.addEventListener("pause", Game.startGameLoop);
        Game.addEventListener("resume", resume);
        await Game.init({ ...settings, startPaused: true });
        expect(resume).not.toHaveBeenCalled();
        expect(driver.pending).toBe(0);
        Game.startGameLoop();
        expect(resume).toHaveBeenCalledOnce();
        expect(driver.pending).toBe(1);
    });

    test.each(["abort", "replace"])(
        "a mouseout listener cannot restart hover tracking on the old canvas during %s",
        async (action) => {
            const controller = new AbortController();
            const options = { ...settings, width: 100, height: 100 };
            await Game.init({ ...options, signal: controller.signal });
            vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
            const { box, move } = makeTarget();
            const restart = vi.fn(() => Game.activateMouseMoveEvents(20));
            box.addEventListener("mouseout", restart);
            Game.activateMouseMoveEvents(10);
            const old = Game.getCanvasContainer();
            move(old);
            vi.advanceTimersByTime(10);

            if (action === "abort") controller.abort();
            await Game.init(options);
            expect(restart).toHaveBeenCalledOnce();
            expect(vi.getTimerCount()).toBe(0);
            Game.activateMouseMoveEvents(10);
            Game.getCanvasContainer().dispatchEvent(
                new MouseEvent("mousemove", { clientX: 12 }),
            );
            move(old);
            expect(Game.getMousePosition().x).toBe(12);
        },
    );

    test("a mouseout listener that throws cannot keep the game mounted", async () => {
        const controller = new AbortController();
        await Game.init({
            ...settings,
            width: 100,
            height: 100,
            signal: controller.signal,
        });
        const report = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        const { box, move } = makeTarget();
        box.addEventListener("mouseout", () => {
            throw new Error("mouseout failed");
        });
        Game.activateMouseMoveEvents(10);
        move(Game.getCanvasContainer());
        vi.advanceTimersByTime(10);
        controller.abort();
        expect(report).toHaveBeenCalledExactlyOnceWith(
            new Error("mouseout failed"),
        );
        expect(Game.getCanvas()).toBeUndefined();
        expect(driver.pending).toBe(0);
    });

    test("a control that fails to clean up cannot keep other controls bound", async () => {
        const controller = new AbortController();
        await Game.init({ ...settings, signal: controller.signal });
        const report = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const broken = new Input({ jump: "Space" });
        broken.destroy = () => {
            throw new Error("control failed");
        };
        const input = new Input({ jump: "Space" });
        const button = document.createElement("button");
        input.bindButton("jump", button);
        controller.abort();
        expect(report).toHaveBeenCalledExactlyOnceWith(
            new Error("control failed"),
        );
        button.click();
        expect(input.wasPressed("jump")).toBe(false);

        // The next game's keyboard listener must not revive the old bindings.
        new Input({ move: "KeyD" });
        const key = new KeyboardEvent("keydown", {
            code: "Space",
            cancelable: true,
        });
        window.dispatchEvent(key);
        expect(key.defaultPrevented).toBe(false);
    });

    test("leaving the old game does not cancel a replacement that is still starting", async () => {
        const controller = new AbortController();
        await Game.init({ ...settings, signal: controller.signal });
        const pending = Game.init({ ...settings, width: 50 });
        controller.abort();
        expect(driver.pending).toBe(0);
        await pending;
        expect(Game.getCanvas().width).toBe(50);
        expect(driver.pending).toBe(1);
    });

    test("an init that was already aborted does not cancel one that is still starting", async () => {
        const pending = Game.init({ ...settings, width: 50 });
        await expect(
            Game.init({ ...settings, signal: AbortSignal.abort() }),
        ).rejects.toMatchObject({ name: "AbortError" });
        await pending;
        expect(Game.getCanvas().width).toBe(50);
        expect(driver.pending).toBe(1);
    });

    test("a resume handler can cancel the visit that is starting", async () => {
        const controller = new AbortController();
        const host = document.createElement("div");
        Game.addEventListener("resume", () => controller.abort());
        await expect(
            Game.init({
                ...settings,
                container: host,
                signal: controller.signal,
            }),
        ).rejects.toMatchObject({ name: "AbortError" });
        expect(host.childElementCount).toBe(0);
        expect(driver.pending).toBe(0);
        expect(Game.getCanvas()).toBeUndefined();
    });

    test("a pause handler can cancel the incoming visit before its wrapper is attached", async () => {
        const controller = new AbortController();
        const host = document.createElement("div");
        const append = vi.spyOn(host, "appendChild");
        Game.addEventListener("pause", () => controller.abort());
        await expect(
            Game.init({
                ...settings,
                container: host,
                signal: controller.signal,
            }),
        ).rejects.toMatchObject({ name: "AbortError" });
        expect(append).not.toHaveBeenCalled();
        expect(driver.pending).toBe(0);
        expect(Game.getCanvas()).toBeUndefined();
    });

    test("aborting in a fixed step discards the backlog and leaves a pending replacement a fresh scene", async () => {
        const controller = new AbortController();
        await Game.init({ ...settings, signal: controller.signal });
        const scene = new Scene();
        setScene(scene);
        Game.setFixedTimestep(0.01);
        const queued = new Scene();
        const enter = vi.spyOn(queued, "enter");
        let next: Promise<void> | undefined;
        const update = vi.fn(() => {
            setScene(queued);
            next ??= Game.init(settings);
            controller.abort();
        });
        scene.addToGameLoop(update);
        driver.frame(100);
        await next;
        expect(update).toHaveBeenCalledOnce();
        expect(enter).not.toHaveBeenCalled();
        expect(scene.active).toBe(false);
        expect(getScene()).toBeNull();
        expect(Game.getCanvas().width).toBe(30);
        expect(driver.pending).toBe(1);
    });

    test("an exit() that aborts does not let the next scene in", async () => {
        const controller = new AbortController();
        await Game.init({ ...settings, signal: controller.signal });
        const scene = new Scene();
        const next = new Scene();
        const enter = vi.spyOn(next, "enter");
        scene.exit = () => controller.abort();
        setScene(scene);
        setScene(next);
        await flushMicrotasks();
        expect(enter).not.toHaveBeenCalled();
        expect(getScene()).toBeNull();
        expect(Game.getCanvas()).toBeUndefined();
    });

    test.each([
        ["Game.step", Game.step],
        ["advanceFrame", advanceFrame],
    ] as const)(
        "aborting in a manual update skips its draw and stops further synchronous calls to %s",
        async (_name, advance) => {
            const controller = new AbortController();
            await Game.init({
                ...settings,
                signal: controller.signal,
                startPaused: true,
            });
            const scene = new Scene();
            setScene(scene);
            const tick = vi.fn(() => controller.abort());
            scene.addToGameLoop(tick);
            const draw = vi.spyOn(Game.getCanvas(), "draw");
            // Replay drivers can advance many frames in the same task.
            for (let i = 0; i < 4 && scene.active; i++) advance(0.1);
            await flushMicrotasks();
            expect(tick).toHaveBeenCalledOnce();
            expect(draw).not.toHaveBeenCalled();
            expect(scene.elapsedMilliseconds).toBe(100);
            expect(scene.active).toBe(false);
        },
    );

    test("a failed or cancelled replacement does not take ownership", async () => {
        const first = new AbortController();
        const second = new AbortController();
        await Game.init({
            ...settings,
            signal: first.signal,
            startPaused: true,
        });
        const canvas = Game.getCanvas();
        await expect(
            Game.init({
                ...settings,
                renderer: "webgpu",
                signal: second.signal,
            }),
        ).rejects.toThrow(/WebGPU/);
        const pending = Game.init({ ...settings, signal: second.signal });
        second.abort();
        await expect(pending).rejects.toBe(second.signal.reason);
        expect(Game.getCanvas()).toBe(canvas);
        first.abort();
        expect(Game.getCanvas()).toBeUndefined();
    });

    test("abort in logic finishes the step and reports an exit error without leaving the game running", async () => {
        const controller = new AbortController();
        await Game.init({ ...settings, signal: controller.signal });
        const report = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const scene = new Scene();
        setScene(scene);
        scene.addToGameLoop(() => controller.abort());
        scene.exit = () => {
            throw new Error("exit failed");
        };
        driver.frame(10);
        await flushMicrotasks();
        expect(report).toHaveBeenCalledExactlyOnceWith(
            new Error("exit failed"),
        );
        expect(driver.pending).toBe(0);
        expect(getScene()).toBeNull();
        expect(Game.getCanvas()).toBeUndefined();
    });
});

describe("Game loop events (pause/resume)", function () {
    /**
     * Record the pause/resume events, with whether the loop was running when each was dispatched.
     */
    function recordEvents() {
        const events: string[] = [];
        const pause = () =>
            events.push(
                `pause:${Game.isGameLoopRunning() ? "running" : "stopped"}`,
            );
        const resume = () =>
            events.push(
                `resume:${Game.isGameLoopRunning() ? "running" : "stopped"}`,
            );

        Game.addEventListener("pause", pause);
        Game.addEventListener("resume", resume);

        return {
            events,
            remove() {
                Game.removeEventListener("pause", pause);
                Game.removeEventListener("resume", resume);
            },
        };
    }

    test("pause and resume when the page is hidden and visible again", function () {
        const { events, remove } = recordEvents();

        setDocumentHidden(true);
        setDocumentHidden(true);
        setDocumentHidden(false);

        expect(events).toEqual(["pause:stopped", "resume:running"]);
        remove();
    });

    test("pause and resume with stopGameLoop() and startGameLoop() (only when the state changes)", function () {
        const { events, remove } = recordEvents();

        Game.stopGameLoop();
        Game.stopGameLoop();
        setDocumentHidden(true);
        setDocumentHidden(false);
        Game.startGameLoop();
        Game.startGameLoop();

        expect(events).toEqual(["pause:stopped", "resume:running"]);
        remove();
    });

    test("init() resumes the loop, and the listeners are kept when it's called again", async function () {
        const { events, remove } = recordEvents();

        await Game.init({ container: document.body, width: 100, height: 100 });

        expect(events).toEqual(["pause:stopped", "resume:running"]);
        remove();
    });

    test("removeEventListener() stops the events", function () {
        const { events, remove } = recordEvents();

        remove();
        Game.stopGameLoop();
        Game.startGameLoop();

        expect(events).toEqual([]);
    });
});

describe("Game.step()", function () {
    test("initial canvas options and statistics apply at frame boundaries", async () => {
        await Game.init({
            container: document.body,
            width: 50,
            height: 50,
            collectStats: true,
            backgroundColor: "white",
            ambientLight: "black",
        });
        Game.stopGameLoop();
        const canvas = Game.getCanvas();
        const info = canvas.getRenderer();
        canvas.draw((r) => r.strokeCircle(4, 4, 4, "#ffffff"));
        expect(info.stats?.drawCalls).toBe(6);
        const previous = info.stats;
        expect(() =>
            canvas.draw(() => {
                throw new Error("stop");
            }),
        ).toThrow("stop");
        expect(info.stats).toBe(previous);
        canvas.draw(() => {
            canvas.collectStats = false;
        });
        expect(info.stats?.drawCalls).toBe(5);
        canvas.draw();
        expect(info.stats).toBeNull();
    });

    test("paused containers still participate in tweens and collision checks", () => {
        Game.stopGameLoop();
        const args = { width: 10, height: 10, color: "red", y: 25 };
        const child = new Rectangle({ ...args, category: 1, collidesWith: 2 });
        const wall = new Rectangle({ ...args, x: 50, category: 2 });
        const hit = vi.fn();
        child.addEventListener("collision", hit);
        Game.addElement([
            new Container({ paused: true, children: child }),
            wall,
        ]);
        new Tween(child).to({ x: 50 }, 1).start();
        Game.step(1);
        expect(child.x).toBe(50);
        expect(hit).toHaveBeenCalledOnce();
    });

    test("updates the game once by hand (the callbacks, tweens and logic)", function () {
        Game.stopGameLoop();

        const deltas: number[] = [];
        const rect = new Rectangle({ width: 10, height: 10, color: "red" });

        Game.addElement(rect);
        Game.addToGameLoop((deltaTime) => deltas.push(deltaTime));
        new Tween(rect).to({ x: 100 }, 1).start();

        Game.step(0.25);
        Game.step(0.25);

        expect(deltas).toEqual([0.25, 0.25]);
        expect(rect.x).toBeCloseTo(50);

        Tween.removeAll();
    });

    test("throws while the game loop is running, or for an invalid delta time", function () {
        Game.stopGameLoop();

        expect(() => Game.step(-1)).toThrow(RangeError);
        expect(() => Game.step(NaN)).toThrow(RangeError);

        Game.startGameLoop();
        expect(() => Game.step(0.1)).toThrow("The game loop is running");
    });
});

describe("Mouse move events", function () {
    test("activating them again doesn't leave an interval behind", function () {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });

        Game.activateMouseMoveEvents(10);
        Game.activateMouseMoveEvents(20);
        expect(vi.getTimerCount()).toBe(1);

        Game.disableMouseMoveEvents();
        expect(vi.getTimerCount()).toBe(0);
    });

    test("a modal message ends the hover until the mouse moves again, and keeps the mouse position", function () {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        const { box, move } = makeTarget();
        const log: string[] = [];
        for (const type of ["mouseover", "mouseout"] as const) {
            box.addEventListener(type, () => log.push(type));
        }
        Game.activateMouseMoveEvents(10);
        const surface = Game.getCanvas().getHtmlCanvasElement();
        move(surface);
        vi.advanceTimersByTime(10);

        Game._onModalOpen();
        vi.advanceTimersByTime(20);
        expect(log).toEqual(["mouseover", "mouseout"]);
        expect(Game.getMousePosition()).toEqual({ x: 50, y: 50 });

        move(surface);
        vi.advanceTimersByTime(10);
        expect(log).toEqual(["mouseover", "mouseout", "mouseover"]);
    });
});

describe("Mouse events from the page's elements in the game's container", function () {
    test.each(["a HUD over the canvas", "the container beside the canvas"])(
        "%s: clicks and hovering reach the elements at that point",
        function (from) {
            vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
            const { box, move } = makeTarget();
            const container = Game.getCanvasContainer();
            const target = from.startsWith("a HUD")
                ? container.appendChild(document.createElement("div"))
                : container;
            const clicked = vi.fn();
            const over = vi.fn();
            box.addEventListener("click", clicked);
            box.addEventListener("mouseover", over);
            Game.activateMouseMoveEvents(10);

            move(target);
            vi.advanceTimersByTime(10);
            expect(over).toHaveBeenCalledOnce();

            target.dispatchEvent(
                new MouseEvent("click", {
                    clientX: 50,
                    clientY: 50,
                    bubbles: true,
                }),
            );
            expect(clicked).toHaveBeenCalledOnce();
        },
    );
});

function makeTarget() {
    const box = new Rectangle({
        ...{ x: 50, y: 50, width: 20, height: 20 },
        color: "red",
    });
    Game.addElement(box);
    return {
        box,
        move: (target: EventTarget) =>
            target.dispatchEvent(
                new MouseEvent("mousemove", {
                    clientX: 50,
                    clientY: 50,
                    bubbles: true,
                }),
            ),
    };
}
