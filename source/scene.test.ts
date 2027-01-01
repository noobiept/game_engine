// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as Game from "./index";
import { advanceFrame, resetGame, stubCanvasContext } from "./testing";

const { Scene, setScene, getScene } = Game;
const settings = {
    container: document.body,
    width: 100,
    height: 100,
    startPaused: true,
};

beforeEach(async () => {
    stubCanvasContext();
    await Game.init(settings);
});

afterEach(() => {
    resetGame();
    vi.restoreAllMocks();
});

const box = () => new Game.Rectangle({ width: 10, height: 10, color: "red" });
const onCanvas = () => Game.getCanvas().getAllChildren();
const run = (steps: number) => {
    for (let step = 0; step < steps; step++) Game.step(0.1);
};

/** A scene that's set up by a function. */
class Test extends Scene {
    left = 0;
    constructor(private readonly setUp: (scene: Test) => void = () => {}) {
        super();
    }
    override enter() {
        this.setUp(this);
    }
    override exit() {
        this.left++;
    }
}

describe("changing the scene", () => {
    test("scene controls clear on both pause transitions and are destroyed on exit", () => {
        const scene = new Scene();
        expect(() => scene.createInput({ turn: "KeyD" })).toThrow(/active/);
        setScene(scene);
        const play = scene.createInput({
            turn: ["ArrowUp", "KeyD"],
            drop: "Space",
        });
        const menu = scene.createInput(
            { resume: "Escape" },
            { whilePaused: true },
        );
        const button = document.createElement("button");
        play.bindButton("drop", button);
        const key = (type: string, code: string, repeat = false) => {
            const event = new KeyboardEvent(type, {
                code,
                repeat,
                cancelable: true,
            });
            window.dispatchEvent(event);
            return event.defaultPrevented;
        };
        key("keydown", "ArrowUp");
        scene.paused = true;
        expect(play.isHeld("turn")).toBe(false);
        expect(play.consumePress("turn")).toBe(false);
        key("keydown", "Space");
        key("keydown", "Escape");
        button.click();
        scene.paused = false;
        expect(menu.isHeld("resume")).toBe(true);
        expect(menu.getPresses()).toEqual(["resume"]);
        expect(play.getPresses()).toEqual([]);
        key("keydown", "ArrowUp", true);
        key("keydown", "KeyD");
        key("keyup", "KeyD");
        key("keyup", "ArrowUp");
        key("keyup", "Space");
        scene.paused = false; // assigning the same value keeps pending input
        expect(play.getReleases()).toEqual(["turn"]);

        setScene(null);
        button.click();
        expect(key("keydown", "KeyD")).toBe(false);
        expect(play.getPresses()).toEqual([]);
        expect(menu.isHeld("resume")).toBe(false);
    });

    test("scene controls can keep a key held over a pause", () => {
        const scene = new Scene();
        setScene(scene);
        const input = scene.createInput(
            { go: "KeyD" },
            { requireFreshPress: false },
        );
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyD" }));
        scene.paused = true;
        scene.paused = false;
        expect(input.isHeld("go")).toBe(true);
    });

    test("a paused scene keeps its tweens active until it exits", () => {
        const scene = new Scene();
        setScene(scene);
        const element = box();
        scene.addElement(element);
        const move = new Game.Tween(element).to({ x: 50 }, 0.1).start();
        scene.paused = true;
        Game.step(1);
        expect(move.active).toBe(true);
        expect(element.x).toBe(0);
        setScene(null);
        expect(move.active).toBe(false);
    });

    test("removes what was added to the scene before, and nothing else", () => {
        const stays = box();
        const everywhere = vi.fn();
        Game.addElement(stays);
        Game.addToGameLoop(everywhere);
        const element = box();
        const child = box();
        const group = new Game.Container({ children: child });
        const loop = vi.fn();
        const key = vi.fn();
        const first = new Test((scene) => {
            scene.addElement([element, group]);
            scene.addToGameLoop(loop);
            scene.listen(window, "keydown", key);
        });

        setScene(first);
        expect(getScene()).toBe(first);
        expect(first.active).toBe(true);
        expect(onCanvas()).toEqual([stays, element, group]);
        run(1);
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
        expect(loop).toHaveBeenCalledTimes(1);
        expect(key.mock.lastCall?.[0].key).toBe("a");

        const second = new Test();
        setScene(second);
        expect(getScene()).toBe(second);
        expect([first.active, first.left]).toEqual([false, 1]);
        expect(onCanvas()).toEqual([stays]);
        expect([element, group].every((one) => one.isDestroyed())).toBe(true);
        run(1);
        window.dispatchEvent(new KeyboardEvent("keydown"));
        expect(child.isDestroyed()).toBe(true);
        expect(loop).toHaveBeenCalledTimes(1);
        expect(key).toHaveBeenCalledTimes(1);
        expect(everywhere).toHaveBeenCalledTimes(2);

        setScene(null);
        expect(getScene()).toBeNull();
        expect(second.left).toBe(1);
    });

    test("during an update waits for its end", () => {
        const next = new Test((scene) => scene.addElement(box()));
        const order: string[] = [];
        const first = new Test((scene) => {
            const element = box();
            element.logicEnabled = true;
            element.logic = () => order.push("logic");
            scene.addElement(element);
            scene.addToGameLoop(() => {
                setScene(next);
                order.push(getScene() === scene ? "still here" : "gone");
                scene.addElement(box()); // it can still go on
            });
        });
        setScene(first);
        run(1);
        expect(order).toEqual(["still here", "logic"]);
        expect(getScene()).toBe(next);
        expect(onCanvas()).toHaveLength(1);
    });

    test("during drawing waits until all the children on all the canvases have drawn", () => {
        const layer = Game.addCanvas(
            new Game.Canvas({ width: 100, height: 100 }),
        );
        const order: string[] = [];
        const first = new Test();
        const next = new Test(() => order.push("enter"));
        const [panel, sibling, top] = [box(), box(), box()];
        panel.drawElement = () => {
            setScene(next);
            expect(getScene()).toBe(first);
        };
        sibling.drawElement = () => order.push("sibling");
        top.drawElement = () => order.push("top");
        setScene(first);
        first.addElement([panel, sibling]);
        first.addElement(top, layer);
        run(1);
        expect(order).toEqual(["sibling", "top", "enter"]);
        expect(getScene()).toBe(next);
        expect(onCanvas()).toEqual([]);
    });

    test("waits for a manual drawing pass too, and recovers from a drawing error", () => {
        const canvas = Game.getCanvas();
        const first = new Test();
        const next = new Test();
        const panel = box();
        panel.drawElement = () => setScene(next);
        setScene(first);
        first.addElement([panel, box()]);
        canvas.draw(() => expect(getScene()).toBe(first));
        expect(getScene()).toBe(next);
        expect(() =>
            canvas.draw(() => {
                throw new Error("drawing failed");
            }),
        ).toThrow("drawing failed");
        setScene(null);
        expect(getScene()).toBeNull();
    });

    test("in the last call of an update wins", () => {
        const skipped = new Test();
        const enter = vi.spyOn(skipped, "enter");
        const last = new Test();
        setScene(
            new Test((scene) =>
                scene.addToGameLoop(() => {
                    setScene(skipped);
                    setScene(last);
                }),
            ),
        );
        run(1);
        expect(getScene()).toBe(last);
        expect(enter).not.toHaveBeenCalled();
        expect(skipped.left).toBe(0);
    });

    test("happens between two steps of the same frame", () => {
        Game.setFixedTimestep(0.1);
        const steps: string[] = [];
        const second = new Test((scene) =>
            scene.addToGameLoop(() => steps.push("second")),
        );
        setScene(
            new Test((scene) =>
                scene.addToGameLoop(() => {
                    steps.push("first");
                    setScene(second);
                }),
            ),
        );
        advanceFrame(0.1);
        advanceFrame(0.2);
        expect(steps).toEqual(["first", "second", "second"]);
    });

    test("from enter() or exit() waits for the change under way", () => {
        const order: string[] = [];
        const last = new Test(() => order.push("last"));
        const loader = new Test((scene) => {
            setScene(last);
            order.push(getScene() === scene ? "loader" : "wrong");
            scene.addElement(box());
        });
        setScene(loader);
        expect(order).toEqual(["loader", "last"]);
        expect(getScene()).toBe(last);
        expect(loader.left).toBe(1);
        expect(onCanvas()).toEqual([]);

        const other = new Test(() => order.push("other"));
        last.exit = () => setScene(other);
        const skipped = new Test(() => order.push("next"));
        setScene(skipped);
        expect(order.slice(2)).toEqual(["next", "other"]);
        expect(getScene()).toBe(other);
    });

    test("to the same one leaves it and enters it again", () => {
        const loop = vi.fn();
        const scene = new Test((self) => {
            self.addElement(box());
            self.addToGameLoop(loop);
        });
        setScene(scene);
        const [before] = onCanvas();
        scene.paused = true;
        setScene(scene);
        expect(scene.left).toBe(1);
        expect(scene.paused).toBe(false);
        expect(onCanvas()).toHaveLength(1);
        expect(onCanvas()[0]).not.toBe(before);
        run(1);
        expect(loop).toHaveBeenCalledTimes(1);
    });

    test("to one that doesn't exist leaves it", () => {
        const levels = [new Test()];
        setScene(levels[0]);
        setScene(levels[1]); // the compiler allows it
        expect(getScene()).toBeNull();
        expect(levels[0].left).toBe(1);
    });

    test("from a click on an element, a tween and a collision", () => {
        const end = () =>
            setScene(new Test((scene) => scene.addElement(box())));
        setScene(
            new Test((scene) => {
                const button = box();
                button.addEventListener("click", end);
                scene.addElement(button);
                button.dispatchEvent("click");
            }),
        );
        expect(onCanvas()).toHaveLength(1);

        setScene(
            new Test((scene) => {
                const element = box();
                scene.addElement([element, box()]);
                new Game.Tween(element).wait(0.1).call(end).start();
            }),
        );
        run(1);
        expect(onCanvas()).toHaveLength(1);
        expect(Game.Tween._tweens).toEqual([]);

        const hits = vi.fn(end);
        setScene(
            new Test((scene) => {
                const all = Array.from({ length: 4 }, box);
                for (const element of all) {
                    element.category = element.collidesWith = 1;
                    element.addEventListener("collision", hits);
                }
                scene.addElement(all);
            }),
        );
        run(3);
        expect(hits).toHaveBeenCalledTimes(12); // each with the 3 others, in the first step only
        expect(onCanvas()).toHaveLength(1);
    });

    test("a key press that ended a scene isn't seen by the next one", () => {
        const keys = new Game.Keyboard({ next: "Space" });
        const press = (scene: Test) =>
            scene.addToGameLoop(() => {
                if (keys.wasPressed("next")) setScene(new Test(press));
            });
        const first = new Test(press);
        setScene(first);
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
        run(1);
        const second = getScene();
        expect(second).not.toBe(first);
        run(3);
        expect(getScene()).toBe(second);
        keys.destroy();
    });

    test("many times doesn't leave anything behind", () => {
        const target = new Game.EventDispatcher();
        const heard = vi.fn();
        const loop = vi.fn();
        for (let round = 0; round < 50; round++) {
            setScene(
                new Test((scene) => {
                    const element = box();
                    scene.addElement(element);
                    scene.addToGameLoop(loop);
                    scene.listen(target, "hit", heard);
                    scene.listen(document, "click", heard);
                    new Game.Tween(element).to({ x: 50 }, 9).start();
                }),
            );
            Game.step(0.1);
        }
        loop.mockClear();
        run(1);
        target.dispatchEvent("hit");
        document.dispatchEvent(new MouseEvent("click"));
        expect(loop).toHaveBeenCalledTimes(1);
        expect(heard).toHaveBeenCalledTimes(2);
        expect(onCanvas()).toHaveLength(1);
        expect(Game.Tween._tweens).toHaveLength(1);
    });
});

describe("the input that led to a scene isn't for it", () => {
    const space = (type = "keydown") =>
        document.body.dispatchEvent(
            new KeyboardEvent(type, { code: "Space", key: " ", bubbles: true }),
        );
    // the scene can hear the key before or after the engine's own listener on the window
    for (const target of [document.body, window]) {
        const name = target === window ? "the window" : "the body";

        test(`a key heard on ${name}`, () => {
            const before = new Game.Keyboard({ jump: "Space" });
            const fresh = new Game.Input(
                { jump: "Space" },
                { requireFreshPress: true },
            );
            let inside: Game.Input<"jump"> | undefined;
            const heard = vi.fn();
            const level = new Test((scene) => {
                inside = new Game.Input({ jump: "Space" });
                scene.listen(window, "keydown", heard);
            });
            setScene(
                new Test((scene) =>
                    scene.listen(target, "keydown", () => setScene(level)),
                ),
            );
            space();
            expect(getScene()).toBe(level);
            expect(heard).not.toHaveBeenCalled();
            const pressed = () =>
                [before, fresh, inside].map((keys) => [
                    keys?.wasPressed("jump"),
                    keys?.getPresses().length,
                ]);
            expect(pressed()).toEqual(Array(3).fill([false, 0]));
            expect(fresh.wasPressedWithin("jump", 1)).toBe(false);
            expect(inside?.wasPressedWithin("jump", 1)).toBe(false);
            // it's still down
            expect(before.isHeld("jump")).toBe(true);
            expect(fresh.isHeld("jump")).toBe(true);
            run(1);

            space("keyup");
            space();
            expect(heard).toHaveBeenCalledTimes(1);
            expect(pressed()).toEqual(Array(3).fill([true, 1]));
        });
    }

    test("and its key is still held, also for the page's first keyboard", async () => {
        vi.resetModules();
        const Engine = await import("./index"); // it doesn't listen to the keyboard yet
        const testing = await import("./testing");
        let keys: Game.Input<"jump"> | undefined;
        const level = new Engine.Scene();
        level.enter = () => {
            keys = new Engine.Input({ jump: "Space" });
        };
        const menu = new Engine.Scene();
        menu.enter = () =>
            menu.listen(window, "keydown", () => Engine.setScene(level));
        try {
            Engine.setScene(menu);
            space();
            expect(Engine.getScene()).toBe(level);
            expect(keys?.isHeld("jump")).toBe(true);
            expect(keys?.wasPressed("jump")).toBe(false);
            space("keyup");
            expect(keys?.isHeld("jump")).toBe(false);
        } finally {
            testing.resetGame();
        }
    });

    test("a native keydown that activates a menu before the canvas is ready", () => {
        resetGame();
        const keys = new Game.Input({ jump: "Space" });
        const button = document.createElement("button");
        const heard = vi.fn();
        const level = new Test((scene) =>
            scene.listen(window, "keydown", heard),
        );
        setScene(
            new Test((scene) =>
                scene.listen(button, "click", () => setScene(level)),
            ),
        );
        document.addEventListener("keydown", () => button.click(), {
            once: true,
        });
        space();
        expect(getScene()).toBe(level);
        expect(heard).not.toHaveBeenCalled();
        expect(keys.wasPressed("jump")).toBe(false);
        expect(keys.isHeld("jump")).toBe(true);
        space("keyup");
        space();
        expect(heard).toHaveBeenCalledTimes(1);
    });

    test("a completed click in the same turn doesn't count as the cause", () => {
        const click = new MouseEvent("click", { bubbles: true });
        document.body.dispatchEvent(click);
        const heard = vi.fn();
        setScene(new Test((scene) => scene.listen(window, "click", heard)));
        document.body.dispatchEvent(click);
        expect(heard).toHaveBeenCalledTimes(1);
    });

    test("one that comes in after setScene(), but before the scene starts", () => {
        const heard = vi.fn();
        const level = new Test((scene) =>
            scene.listen(window, "keydown", heard),
        );
        setScene(
            new Test((scene) => {
                scene.addToGameLoop(() => {
                    setScene(level);
                    throw new Error("update failed");
                });
                scene.listen(document.body, "keydown", () =>
                    Game.getCanvas().draw(),
                );
            }),
        );
        expect(() => run(1)).toThrow("update failed");
        expect(getScene()).not.toBe(level); // it waits for the next frame
        space();
        expect(getScene()).toBe(level);
        expect(heard).not.toHaveBeenCalled();
        space("keyup");
        space();
        expect(heard).toHaveBeenCalledTimes(1);
    });

    test("a buffered press, when the scene changes in an update", () => {
        const keys = new Game.Input({ jump: "Space" });
        setScene(
            new Test((scene) =>
                scene.addToGameLoop(() => {
                    if (keys.wasPressed("jump")) setScene(new Test());
                }),
            ),
        );
        space();
        run(1);
        expect(keys.wasPressedWithin("jump", 1)).toBe(false);
    });

    test("a click that goes on to the window, or to another canvas", () => {
        const layer = new Game.Canvas({ width: 100, height: 100 });
        const id = Game.addCanvas(layer);
        const heard = vi.fn();
        const once = vi.fn();
        const clicked = vi.fn();
        const level = new Test((scene) => {
            const child = box();
            const below = new Game.Container({ children: child });
            below.setPosition(50, 50);
            child.addEventListener("click", clicked);
            below.addEventListener("click", clicked);
            scene.addElement(below);
            scene.listen(window, "click", heard);
            scene.listen(window, "click", once, { once: true });
        });
        setScene(
            new Test((scene) => {
                const button = box();
                button.setPosition(50, 50);
                button.addEventListener("click", () => setScene(level));
                scene.addElement(button, id);
            }),
        );
        const click = () =>
            layer.getHtmlCanvasElement().dispatchEvent(
                new MouseEvent("click", {
                    clientX: 50,
                    clientY: 50,
                    bubbles: true,
                }),
            );
        click();
        expect(getScene()).toBe(level);
        for (const listener of [heard, once, clicked]) {
            expect(listener).not.toHaveBeenCalled();
        }
        click();
        click();
        expect(heard).toHaveBeenCalledTimes(2);
        expect(once).toHaveBeenCalledTimes(1);
        expect(clicked).toHaveBeenCalledTimes(4); // the child and its container
    });

    test("a press of a touch button, heard before the button", () => {
        const input = new Game.Input({ jump: "Space" });
        const button = document.body.appendChild(
            document.createElement("button"),
        );
        button.setPointerCapture = () => {}; // there's no real pointer to capture
        input.bindButton("jump", button);
        setScene(
            new Test((scene) =>
                scene.listen(window, "pointerdown", () => setScene(null), {
                    capture: true,
                }),
            ),
        );
        const press = () =>
            button.dispatchEvent(
                new PointerEvent("pointerdown", { bubbles: true }),
            );
        press();
        expect(getScene()).toBeNull();
        expect(input.wasPressed("jump")).toBe(false);
        expect(input.isHeld("jump")).toBe(true);
        press();
        expect(input.wasPressed("jump")).toBe(true);
        button.remove();
    });

    test("a pointer press on the canvas", async () => {
        await Game.init({
            container: document.body,
            width: 100,
            height: 100,
            startPaused: true,
            pointerEvents: true,
        });
        const layer = new Game.Canvas({ width: 100, height: 100 });
        const id = Game.addCanvas(layer);
        const shoot = vi.fn();
        const drag = vi.fn();
        const level = new Test((scene) => {
            const below = box();
            below.setPosition(50, 50);
            below.addEventListener("pointerdown", drag);
            scene.addElement(below);
            scene.listen(layer, "pointerdown", shoot);
        });
        setScene(
            new Test((scene) => {
                const button = box();
                button.setPosition(50, 50);
                button.addEventListener("pointerdown", () => setScene(level));
                scene.addElement(button, id);
            }),
        );
        const press = () =>
            layer.getHtmlCanvasElement().dispatchEvent(
                new PointerEvent("pointerdown", {
                    clientX: 50,
                    clientY: 50,
                    bubbles: true,
                }),
            );
        press();
        expect(getScene()).toBe(level);
        expect(shoot).not.toHaveBeenCalled();
        expect(drag).not.toHaveBeenCalled();
        press();
        expect(shoot).toHaveBeenCalledTimes(1);
        expect(drag).toHaveBeenCalledTimes(1);
    });

    test("but the engine's own events while it's set up are", () => {
        const collided = vi.fn();
        const level = new Test((scene) => {
            const grid = new Game.ElementGrid({
                squareSize: 10,
                columns: 2,
                lines: 2,
            });
            scene.listen(grid.events, "collision", collided);
            grid.add(box(), 0, 0);
            grid.add(box(), 0, 0);
        });
        setScene(
            new Test((scene) =>
                scene.listen(window, "keydown", () => setScene(level)),
            ),
        );
        space();
        expect(collided).toHaveBeenCalledTimes(1);
    });
});

describe("what belongs to a scene", () => {
    test("elements on any canvas, but not the ones that were taken out", () => {
        const layer = new Game.Canvas({ width: 100, height: 100 });
        const id = Game.addCanvas(layer);
        const kept = box();
        const moved = box();
        const group = new Game.Container();
        Game.addElement(group);
        setScene(
            new Test((scene) => {
                scene.addElement(box(), id);
                scene.addElement([kept, moved]);
            }),
        );
        Game.removeElement(kept);
        group.addChild(moved);
        setScene(null);
        run(1);
        expect(layer.getAllChildren()).toEqual([]);
        expect([kept, moved].some((one) => one.isDestroyed())).toBe(false);
        expect(group.getAllChildren()).toEqual([moved]);
    });

    test("the elements before one that can't be added", () => {
        const [first, destroyed, last] = [box(), box(), box()];
        destroyed.destroy();
        Game.addElement(last); // it was there before, and isn't reached
        const scene = new Test();
        setScene(scene);
        expect(() => scene.addElement([first, destroyed, last])).toThrow(
            /destroyed/,
        );
        expect(onCanvas()).toContain(first);
        setScene(null);
        expect(first.isDestroyed()).toBe(true);
        expect(onCanvas()).toEqual([last]);
    });

    test("a failed collision registration rolls back even a partly attached container", async () => {
        const child = box();
        const group = new Game.Container({ children: [box(), child, box()] });
        class Detector extends Game.CheckAll {
            fail = true;
            override add(element: Game.Element) {
                super.add(element);
                if (this.fail && element === child)
                    throw new Error("registration failed");
            }
        }
        const collision = new Detector();
        await Game.init({ ...settings, collision });
        const first = new Test();
        setScene(first);
        const earlier = box();
        expect(() => first.addElement([earlier, group])).toThrow(
            "registration failed",
        );
        expect(onCanvas()).toEqual([earlier]);
        expect([...collision._elements]).toEqual([earlier]);
        setScene(new Test());
        expect(onCanvas()).toEqual([]);
        expect(collision._elements.size).toBe(0);
        collision.fail = false;
        Game.addElement(group);
        expect(collision._elements.size).toBe(4);
    });

    test("callbacks with a delay, and ones that are called once", () => {
        const often = vi.fn();
        const once = vi.fn();
        setScene(
            new Test((scene) => {
                scene.addToGameLoop(often, { delay: 0.2 });
                scene.addToGameLoop(once, { delay: 0.3, interval: false });
            }),
        );
        run(6);
        expect([often, once].map((call) => call.mock.calls.length)).toEqual([
            3, 1,
        ]);
    });

    test("what onExit() destroys isn't drawn with the next scene", async () => {
        const outlined = () =>
            new Test((scene) => {
                const grid = new Game.ElementGrid({
                    squareSize: 10,
                    columns: 2,
                    lines: 2,
                    background: { color: "gray", fill: false },
                });
                scene.onExit(() => grid.clear());
            });
        setScene(outlined());
        Game.addToGameLoop(() => setScene(new Test()), { interval: false });
        run(1); // the change at the end of an update
        expect(onCanvas()).toEqual([]);

        Game.startGameLoop();
        setScene(outlined());
        setScene(new Test()); // any other change, before the next frame
        await Promise.resolve();
        expect(onCanvas()).toEqual([]);
        Game.stopGameLoop();
    });

    test("onExit() runs the newest first, while everything is still there", () => {
        const order: string[] = [];
        const element = box();
        setScene(
            new Test((scene) => {
                scene.addElement(element);
                scene.onExit(() => order.push("first"));
                scene.onExit(() =>
                    order.push(element.isDestroyed() ? "late" : "second"),
                );
            }),
        );
        setScene(null);
        expect(order).toEqual(["second", "first"]);
        setScene(null);
        expect(order).toHaveLength(2);
    });

    test("nothing can be added before it's entered or after it's left", () => {
        const scene = new Test();
        const adding = [
            () => scene.addElement(box()),
            () => scene.addToGameLoop(() => {}),
            () => scene.listen(window, "keydown", () => {}),
            () => scene.onExit(() => {}),
        ];
        for (const add of adding) expect(add).toThrow(/isn't active/);
        setScene(scene);
        for (const add of adding) expect(add).not.toThrow();
        setScene(null);
        for (const add of adding) expect(add).toThrow(/isn't active/);
        expect(onCanvas()).toEqual([]);
    });
});

describe("an error", () => {
    test("in enter() leaves a scene that can be left", () => {
        const loop = vi.fn();
        const broken = new Test((scene) => {
            scene.addElement(box());
            scene.addToGameLoop(loop);
            throw new Error("no level");
        });
        expect(() => setScene(broken)).toThrow("no level");
        expect(getScene()).toBe(broken);
        const next = new Test();
        setScene(next);
        run(1);
        expect(getScene()).toBe(next);
        expect(onCanvas()).toEqual([]);
        expect(loop).not.toHaveBeenCalled();
    });

    test("in every update after setScene() doesn't keep the game in the old scene", () => {
        const next = new Test();
        const logic = vi.fn(() => {
            throw new Error("no player");
        });
        setScene(
            new Test((scene) => {
                const enemy = box();
                enemy.logicEnabled = true;
                enemy.logic = logic;
                scene.addElement(enemy);
                scene.addToGameLoop(() => setScene(next), { interval: false });
            }),
        );
        expect(() => run(1)).toThrow("no player");
        expect(() => run(1)).not.toThrow();
        expect(getScene()).toBe(next);
        expect(logic).toHaveBeenCalledTimes(1);
    });

    test("while leaving still cleans up and enters the next one", () => {
        const reportError = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const others = vi.fn();
        const loop = vi.fn();
        const broken = new Test((scene) => {
            scene.addElement(box());
            scene.addToGameLoop(loop);
            scene.onExit(others);
            scene.onExit(() => {
                throw new Error("from onExit");
            });
        });
        broken.exit = () => {
            throw new Error("from exit");
        };
        setScene(broken);
        const next = new Test();
        expect(() => setScene(next)).toThrow("from exit");
        expect(reportError).toHaveBeenCalledExactlyOnceWith(
            new Error("from onExit"),
        );
        expect(getScene()).toBe(next);
        expect(next.active).toBe(true);
        expect(others).toHaveBeenCalledTimes(1);
        expect(onCanvas()).toEqual([]);
        run(1);
        expect(loop).not.toHaveBeenCalled();
    });

    test("is reported when it isn't the first one of a change", () => {
        const reportError = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const [first, second, third] = ["exit", "onExit", "enter"].map(
            (name) => new Error(name),
        );
        const leaving = new Test((scene) =>
            scene.onExit(() => {
                throw second;
            }),
        );
        leaving.exit = () => {
            throw first;
        };
        setScene(leaving);
        expect(() =>
            setScene(
                new Test(() => {
                    throw third;
                }),
            ),
        ).toThrow(first);
        expect(reportError.mock.calls).toEqual([[second], [third]]);
    });

    test("in enter() isn't hidden by one in collision removal", async () => {
        const report = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const element = box();
        const collision = new Game.CheckAll();
        await Game.init({ ...settings, collision });
        Game.addElement(element);
        vi.spyOn(collision, "remove").mockImplementation(() => {
            throw new Error("not removed");
        });
        const first = new Test();
        first.exit = () => element.destroy();
        setScene(first);
        first.addToGameLoop(() =>
            setScene(
                new Test(() => {
                    throw new Error("no level");
                }),
            ),
        );
        expect(() => run(1)).toThrow("no level");
        expect(report).toHaveBeenCalledExactlyOnceWith(
            new Error("not removed"),
        );
        expect(onCanvas()).toEqual([]);
    });

    test("in collision removal leaves no siblings behind and doesn't block later changes", async () => {
        const report = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const child = box();
        const sibling = box();
        const group = new Game.Container({ children: [child, sibling] });
        const other = box();
        const onTop = box();
        class Detector extends Game.CheckAll {
            override remove(element: Game.Element) {
                super.remove(element);
                if (element === group) throw new Error("removing group");
                if (element === child) throw new Error("removing child");
            }
        }
        const collision = new Detector();
        await Game.init({ ...settings, collision });
        const layer = new Game.Canvas({ width: 100, height: 100 });
        const id = Game.addCanvas(layer);
        const first = new Test();
        setScene(first);
        first.addElement([group, other]);
        first.addElement(onTop, id);
        const second = new Test();
        expect(() => setScene(second)).toThrow("removing group");
        expect(report).toHaveBeenCalledExactlyOnceWith(
            new Error("removing child"),
        );
        expect(second.active).toBe(true);
        expect(onCanvas()).toEqual([]);
        expect(layer.getAllChildren()).toEqual([]);
        expect(collision._elements.size).toBe(0);
        for (const element of [group, child, sibling, other, onTop]) {
            expect(element.isDestroyed()).toBe(true);
        }
        const third = new Test();
        setScene(third);
        run(1);
        expect(third.active).toBe(true);
    });

    test("during deferred removal still finishes the batch before the next scene", async () => {
        const report = vi
            .spyOn(window, "reportError")
            .mockImplementation(() => {});
        const [first, second, child, sibling] = [box(), box(), box(), box()];
        const group = new Game.Container({ children: [child, sibling] });
        const finish = vi.spyOn(sibling, "_destroyNow");
        class Detector extends Game.CheckAll {
            override remove(element: Game.Element) {
                super.remove(element);
                if (element === first) throw new Error("removing first");
                if (element === child) throw new Error("removing child");
            }
        }
        const collision = new Detector();
        await Game.init({ ...settings, collision });
        const scene = new Test();
        const next = new Test();
        setScene(scene);
        scene.addElement([first, second, group]);
        scene.addToGameLoop(() => {
            for (const item of [first, second, child, sibling]) item.destroy();
            setScene(next);
        });

        expect(() => run(1)).toThrow("removing first");
        expect(report).toHaveBeenCalledExactlyOnceWith(
            new Error("removing child"),
        );
        expect([...collision._elements]).toEqual([group]);
        expect(onCanvas()).toEqual([group]);
        expect(group.getAllChildren()).toEqual([]);
        expect(finish).toHaveBeenCalledOnce();
        run(1);
        expect(next.active).toBe(true);
        expect(collision._elements.size).toBe(0);
    });

    test("in destroy() doesn't keep the others on the screen", () => {
        class Fragile extends Game.Rectangle {
            override destroy() {
                super.destroy();
                throw new Error("from destroy");
            }
        }
        const layer = new Game.Canvas({ width: 100, height: 100 });
        const id = Game.addCanvas(layer);
        const late = vi.fn();
        const others = [box(), box(), box(), box()];
        setScene(
            new Test((scene) => {
                scene.addElement([
                    others[0],
                    new Game.Container({
                        children: [
                            new Fragile({ width: 1, height: 1, color: "red" }),
                            others[3],
                        ],
                    }),
                    others[1],
                ]);
                scene.addElement(others[2], id);
                for (const element of others) {
                    new Game.Tween(element).wait(0.1).call(late).start();
                }
            }),
        );
        const next = new Test();
        expect(() => setScene(next)).toThrow("from destroy");
        expect(getScene()).toBe(next);
        run(3);
        expect(onCanvas()).toEqual([]);
        expect(layer.getAllChildren()).toEqual([]);
        expect(others.every((one) => one.isDestroyed())).toBe(true);
        expect(late).not.toHaveBeenCalled();
    });

    test("in a bullet's destroy listener doesn't leave its children's tweens running", () => {
        const child = box();
        const bullet = new Game.Bullet({ movementSpeed: 1, children: child });
        const late = vi.fn();
        bullet.addEventListener("destroy", () => {
            throw new Error("destroy listener");
        });
        setScene(new Test((scene) => scene.addElement(bullet)));
        new Game.Tween(child).wait(0.1).call(late).start();
        expect(() => setScene(new Test())).toThrow("destroy listener");
        run(1);
        expect(late).not.toHaveBeenCalled();
        expect(child.isDestroyed()).toBe(true);
    });

    test("in an update doesn't keep the scene from changing right away", () => {
        Game.addToGameLoop(
            () => {
                throw new Error("in the loop");
            },
            { interval: false },
        );
        expect(() => Game.step(0.1)).toThrow("in the loop");
        const next = new Test();
        setScene(next);
        expect(getScene()).toBe(next);
    });

    test("in an update doesn't keep the scene from changing later", () => {
        setScene(new Test());
        const next = new Test();
        Game.addToGameLoop(
            () => {
                setScene(next);
                throw new Error("in the loop");
            },
            { interval: false },
        );
        expect(() => Game.step(0.1)).toThrow("in the loop");
        run(1);
        expect(getScene()).toBe(next);
        setScene(null);
        expect(getScene()).toBeNull();
    });
});

describe("paused", () => {
    test("stops callbacks, logic and tweens, and goes on where it was", () => {
        const loop = vi.fn();
        const late = vi.fn();
        const outside = vi.fn();
        const always = vi.fn();
        const mover = box();
        const inner = box();
        for (const element of [mover, inner]) {
            element.logicEnabled = true;
            element.logic = (deltaTime) => {
                element.y += deltaTime;
            };
        }
        const other = box();
        Game.addElement(other);
        const scene = new Test((self) => {
            self.addElement([mover, new Game.Container({ children: inner })]);
            self.addToGameLoop(loop);
            self.addToGameLoop(late, { delay: 0.5 });
            self.addToGameLoop(always, { whilePaused: true });
            new Game.Tween(mover).to({ x: 10 }, 1).start();
            new Game.Tween(inner).to({ x: 10 }, 1).start();
        });
        Game.addToGameLoop(outside);
        new Game.Tween(other).to({ x: 10 }, 1).start();
        setScene(scene);
        run(4);
        scene.paused = true;
        run(20);
        expect(loop).toHaveBeenCalledTimes(4);
        expect(late).not.toHaveBeenCalled();
        expect(outside).toHaveBeenCalledTimes(24);
        expect(always).toHaveBeenCalledTimes(24);
        expect(other.x).toBe(10);
        for (const element of [mover, inner]) {
            expect(element.x).toBeCloseTo(4);
            expect(element.y).toBeCloseTo(0.4);
        }
        scene.paused = false;
        run(1);
        expect(late).toHaveBeenCalledTimes(1);
        for (const element of [mover, inner]) {
            expect(element.x).toBeCloseTo(5);
            expect(element.y).toBeCloseTo(0.5);
        }
    });

    test("in a callback stops the rest of that update", () => {
        const element = box();
        element.logicEnabled = true;
        element.logic = vi.fn();
        const scene = new Test((self) => {
            self.addElement(element);
            self.addToGameLoop(() => {
                self.paused = true;
            });
        });
        setScene(scene);
        run(1);
        expect(element.logic).not.toHaveBeenCalled();
    });

    test("pausing in child logic stops later siblings at every level of the scene", () => {
        const scene = new Test();
        const [sibling, pausing, outer, outside] = [box(), box(), box(), box()];
        for (const child of [sibling, pausing, outer, outside])
            child.logicEnabled = true;
        const logic = vi.fn();
        const globalLogic = vi.fn();
        sibling.logic = outer.logic = logic;
        outside.logic = globalLogic;
        pausing.logic = () => {
            scene.paused = true;
        };
        const nested = new Game.Container({ children: [sibling, pausing] });
        Game.addElement(outside);
        setScene(scene);
        scene.addElement(new Game.Container({ children: [outer, nested] }));
        run(1);
        expect(scene.paused).toBe(true);
        expect(logic).not.toHaveBeenCalled();
        expect(globalLogic).toHaveBeenCalledTimes(1);
        pausing.logicEnabled = false;
        scene.paused = false;
        run(1);
        expect(logic).toHaveBeenCalledTimes(2);
    });

    test("stops collision events, and listeners still work", () => {
        const [one, two, outside] = [box(), box(), box()];
        const hits = vi.fn();
        for (const element of [one, two, outside]) {
            element.category = element.collidesWith = 1;
            element.addEventListener("collision", hits);
        }
        const key = vi.fn();
        const scene = new Test((self) => {
            self.addElement([one, new Game.Container({ children: two })]);
            self.listen(window, "keydown", key);
        });
        setScene(scene);
        run(1);
        expect(hits).toHaveBeenCalledTimes(2);
        Game.addElement(outside);
        scene.paused = true;
        run(3);
        window.dispatchEvent(new KeyboardEvent("keydown"));
        expect(hits).toHaveBeenCalledTimes(2);
        expect(key).toHaveBeenCalledTimes(1);
        scene.paused = false;
        run(1);
        expect(hits).toHaveBeenCalledTimes(8);
    });

    test("stops collision events with an element that was there before", () => {
        const [outside, inside] = [box(), box()];
        const hits = vi.fn();
        for (const element of [outside, inside]) {
            element.category = element.collidesWith = 1;
            element.addEventListener("collision", hits);
        }
        Game.addElement(outside);
        const scene = new Test((self) => self.addElement(inside));
        setScene(scene);
        scene.paused = true;
        run(1);
        expect(hits).not.toHaveBeenCalled();
        scene.paused = false;
        run(1);
        expect(hits).toHaveBeenCalledTimes(2);
    });

    test("is still drawn", () => {
        const element = box();
        const draw = vi.spyOn(element, "draw");
        const scene = new Test((self) => self.addElement(element));
        setScene(scene);
        scene.paused = true;
        run(1);
        expect(draw).toHaveBeenCalled();
    });
});

describe("a game can have members of its own named", () => {
    test("_start() and _end() in a scene", () => {
        const calls: string[] = [];
        const loop = vi.fn();
        class Level extends Scene {
            override enter() {
                this.addElement(box());
                this.addToGameLoop(loop);
                this._start();
            }
            override exit() {
                this._end();
            }
            private _start() {
                calls.push("start");
            }
            private _end() {
                calls.push("end");
            }
        }
        const level = new Level();
        setScene(level);
        expect([level.active, calls]).toEqual([true, ["start"]]);
        setScene(null);
        run(1);
        expect(calls).toEqual(["start", "end"]);
        expect(onCanvas()).toEqual([]);
        expect(loop).not.toHaveBeenCalled();
    });

    test("_scene and _getScene() in an element", () => {
        const own = { paused: true, clicks: 0 };
        class Button extends Game.Rectangle {
            updates = 0;
            constructor(readonly _scene: typeof own) {
                super({ width: 10, height: 10, color: "red" });
                this.logicEnabled = true;
                this.addEventListener("click", () => this._getScene().clicks++);
            }
            override logic() {
                this.updates++;
            }
            private _getScene() {
                return this._scene;
            }
        }
        const button = new Button(own);
        Game.addElement(button);
        button.dispatchMouseClickEvent(new MouseEvent("click"));
        run(1);
        Game.removeElement(button);
        expect([own.clicks, button.updates]).toEqual([1, 1]);
        expect(button._scene).toBe(own);
    });
});

test("listeners keep their options", () => {
    const button = document.createElement("button");
    const once = vi.fn();
    setScene(
        new Test((scene) =>
            scene.listen(button, "click", once, { once: true }),
        ),
    );
    button.click();
    button.click();
    expect(once).toHaveBeenCalledTimes(1);
});

test("resetting the game leaves the scene", async () => {
    const heard = vi.fn();
    const scene = new Test((self) => self.listen(window, "keydown", heard));
    setScene(scene);
    resetGame();
    window.dispatchEvent(new KeyboardEvent("keydown"));
    expect(getScene()).toBeNull();
    expect(scene.left).toBe(1);
    expect(heard).not.toHaveBeenCalled();
    stubCanvasContext();
});

test("resetting the game doesn't go to the scene that exit() asks for", () => {
    const other = new Test();
    const enter = vi.spyOn(other, "enter");
    const scene = new Test();
    scene.exit = () => setScene(other);
    setScene(scene);
    resetGame();
    expect(getScene()).toBeNull();
    expect(enter).not.toHaveBeenCalled();
    stubCanvasContext();
});

test("initializing the game again keeps the scene and its callbacks", async () => {
    const loop = vi.fn();
    const scene = new Test((self) => self.addToGameLoop(loop));
    setScene(scene);
    await Game.init({
        container: document.body,
        width: 50,
        height: 50,
        startPaused: true,
    });
    run(1);
    expect(getScene()).toBe(scene);
    expect(loop).toHaveBeenCalledTimes(1);
});

test("initializing the game again leaves the scene's elements for it to destroy", async () => {
    const element = box();
    const child = box();
    const group = new Game.Container({ children: child });
    const elements = [element, group, child];
    setScene(new Test((scene) => scene.addElement([element, group])));
    await Game.init(settings);
    expect(onCanvas()).toEqual([]);
    expect(elements.some((one) => one.isDestroyed())).toBe(false);
    setScene(new Test());
    expect(elements.every((one) => one.isDestroyed())).toBe(true);
});

test("initializing the game again still pauses the tweens of the scene's elements", async () => {
    const element = box();
    const scene = new Test((self) => self.addElement(element));
    setScene(scene);
    new Game.Tween(element).to({ x: 100 }, 1).start();
    await Game.init(settings);
    scene.paused = true;
    run(5);
    expect(element.x).toBe(0);
    scene.paused = false;
    run(5);
    expect(element.x).toBeCloseTo(50);
});

test.each(["canvas", "container"])(
    "after another init, a failed addition to a %s leaves the element in its scene",
    async (destination) => {
        const item = box();
        const scene = new Test((self) => self.addElement(item));
        setScene(scene);
        new Game.Tween(item).to({ x: 100 }, 1).start();
        class Detector extends Game.CheckAll {
            override add(element: Game.Element) {
                super.add(element);
                if (element === item) throw new Error("registration failed");
            }
        }
        const collision = new Detector();
        await Game.init({ ...settings, collision });
        const group = new Game.Container();
        scene.addElement(group);
        scene.paused = true;

        expect(() =>
            destination === "canvas"
                ? scene.addElement(item)
                : group.addChild(item),
        ).toThrow("registration failed");
        expect(onCanvas()).toEqual([group]);
        expect(group.getAllChildren()).toEqual([]);
        expect([...collision._elements]).toEqual([group]);
        run(1);
        expect(item.x).toBe(0);
        setScene(null);
        run(1);
        expect(item.isDestroyed()).toBe(true);
        expect(item.x).toBe(0);
    },
);

test("after initializing the game again, the game can add the scene's elements somewhere else", async () => {
    const [alone, inGroup, taken, back] = [box(), box(), box(), box()];
    const scene = new Test((self) =>
        self.addElement([alone, inGroup, taken, back]),
    );
    setScene(scene);
    await Game.init(settings);
    const group = new Game.Container({ children: inGroup });
    Game.addElement([alone, group]);
    Game.removeElement(taken);
    scene.addElement(back);
    setScene(new Test());
    expect(onCanvas()).toEqual([alone, group]);
    expect(
        [alone, inGroup, taken, back].map((one) => one.isDestroyed()),
    ).toEqual([false, false, false, true]);
});

test("initializing the game twice more still destroys an element of the scene once", async () => {
    const element = box();
    const destroy = vi.spyOn(element, "destroy");
    const scene = new Test((self) => self.addElement(element));
    setScene(scene);
    await Game.init(settings);
    scene.addElement(element);
    await Game.init(settings);
    setScene(new Test());
    expect(destroy).toHaveBeenCalledTimes(1);
});
