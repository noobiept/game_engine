// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { BUTTONS, type GamepadCode } from "./gamepad";
import * as Game from "./game";
import { Input, Keyboard } from "./keyboard";
import { Message } from "./message";
import { Scene, setScene } from "./scene";
import { resetGame, stubAnimationFrames, stubCanvasContext } from "./testing";

/** A gamepad whose buttons and sticks the test moves. */
function makePad(index = 0) {
    const pad = {
        index,
        connected: true,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons: BUTTONS.map(() => ({ pressed: false })),
        vibrationActuator: { playEffect: vi.fn(async () => "complete") },
    };
    return {
        pad,
        set(code: GamepadCode, pressed: boolean) {
            pad.buttons[BUTTONS.indexOf(code)].pressed = pressed;
        },
    };
}

let pads: (ReturnType<typeof makePad>["pad"] | null)[] = [];
let reader: { destroy(): void };
const update = () => Game.step(1 / 60);

/** What the game sees in an update. */
function during<Value>(look: () => Value) {
    let value: Value | undefined;
    const callback = () => {
        value = look();
    };
    Game.addToGameLoop(callback);
    update();
    Game.removeFromGameLoop(callback);
    return value as Value;
}

beforeEach(async () => {
    stubCanvasContext();
    stubAnimationFrames();
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => pads,
    });
    await Game.init({ container: document.body, width: 100, height: 100 });
    Game.stopGameLoop();
    // the gamepads are read from here on, so what the tests press isn't held from before the game was stopped
    reader = new Keyboard({});
    update();
});

afterEach(() => {
    pads = [];
    resetGame();
    Reflect.deleteProperty(navigator, "getGamepads");
});

describe("a gamepad's buttons", () => {
    test("are bound to actions like keys", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const input = new Input({ jump: ["Space", "GamepadA"] });
        const state = () => [
            input.isHeld("jump"),
            input.wasPressed("jump"),
            input.wasReleased("jump"),
        ];
        expect(during(state)).toEqual([false, false, false]);
        set("GamepadA", true);
        expect(during(state)).toEqual([true, true, false]);
        expect(during(state)).toEqual([true, false, false]);
        set("GamepadA", false);
        expect(during(state)).toEqual([false, false, true]);
        expect(during(state)).toEqual([false, false, false]);
    });

    test("work with Keyboard too, and in the order of the presses", () => {
        const { pad, set } = makePad();
        pads = [pad];
        for (const Type of [Keyboard, Input]) {
            const input = new Type({ jump: "GamepadA", left: "KeyA" });
            window.dispatchEvent(
                new KeyboardEvent("keydown", { code: "KeyA" }),
            );
            set("GamepadA", true);
            expect(during(() => input.getPresses())).toEqual(["left", "jump"]);
            expect(during(() => input.getPresses())).toEqual([]);
            window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyA" }));
            set("GamepadA", false);
            expect(during(() => input.getReleases())).toEqual(["left", "jump"]);
            expect(during(() => input.getReleases())).toEqual([]);
        }
    });

    test("clearing one input leaves the other input's gamepad releases intact", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const play = new Input({ jump: "GamepadA" });
        const menu = new Input({ select: "GamepadA" });
        set("GamepadA", true);
        update();
        set("GamepadA", false);
        during(() => {
            expect(play.wasReleased("jump")).toBe(true);
            play.clear();
            expect(play.wasReleased("jump")).toBe(false);
            expect(play.getReleases()).toEqual([]);
            expect(menu.getReleases()).toEqual(["select"]);
        });
    });

    test("fill the buffer of recent presses", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const input = new Input({ jump: "GamepadA" });
        set("GamepadA", true);
        update();
        set("GamepadA", false);
        update();
        expect(input.consumePress("jump")).toBe(true);
        expect(input.consumePress("jump")).toBe(false);
    });

    test("held through a pause or a lost focus aren't pressed again", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const input = new Input({ jump: "GamepadA" });
        const state = () => [input.isHeld("jump"), input.wasPressed("jump")];
        set("GamepadA", true);
        update();

        Game.startGameLoop();
        Game.stopGameLoop();
        expect(input.isHeld("jump")).toBe(false);
        expect(during(state)).toEqual([true, false]);

        window.dispatchEvent(new Event("blur"));
        expect(during(state)).toEqual([false, false]);
        window.dispatchEvent(new Event("focus"));
        expect(during(state)).toEqual([true, false]);
    });

    test("count when their press is what shows the gamepad to the page", () => {
        const { pad, set } = makePad();
        const input = new Input({ start: "GamepadStart" });
        update();
        set("GamepadStart", true);
        pads = [pad];
        expect(during(() => input.wasPressed("start"))).toBe(true);
    });

    test("tapped between two updates of the game loop still count", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const input = new Input({ jump: "GamepadA" });
        const frames: FrameRequestCallback[] = [];
        const request = vi
            .spyOn(window, "requestAnimationFrame")
            .mockImplementation((callback) => frames.push(callback));
        let presses = 0;
        const count = () => {
            presses += input.getPresses().length;
        };
        Game.addToGameLoop(count);
        Game.setFps(10);
        Game.startGameLoop();
        const start = performance.now();
        // 60 animation frames per second, and the button is only down for two of them
        for (let i = 0; i < 24; i++) {
            set("GamepadA", i === 8 || i === 9);
            frames[i](start + (i * 1000) / 60);
        }
        expect(presses).toBe(1);
        Game.setFps(Infinity);
        Game.removeFromGameLoop(count);
        request.mockRestore();
    });

    test("are let go when the gamepad is disconnected", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const input = new Input({ jump: "GamepadA" });
        set("GamepadA", true);
        update();
        pads = [null];
        expect(
            during(() => [
                input.isHeld("jump"),
                input.wasReleased("jump"),
                input.getReleases(),
            ]),
        ).toEqual([false, true, ["jump"]]);
    });

    test("ignoring a disconnect preserves other releases and other controls", () => {
        const first = makePad(0);
        const second = makePad(1);
        pads = [first.pad, second.pad];
        const bindings = { left: "GamepadLeft", right: "GamepadRight" };
        const defaults = new Input(bindings);
        const inputs = [Keyboard, Input].map(
            (Type) => new Type(bindings, { releaseOnDisconnect: false }),
        );
        first.set("GamepadLeft", true);
        second.set("GamepadRight", true);
        update();
        pads[0] = null;
        second.set("GamepadRight", false);
        during(() => {
            expect(defaults.getReleases()).toEqual(["left", "right"]);
            for (const input of inputs) {
                expect(input.isHeld("left")).toBe(false);
                expect(input.wasReleased("left")).toBe(false);
                expect(input.wasReleased("right")).toBe(true);
                expect(input.getReleases()).toEqual(["right"]);
            }
        });
    });

    describe("in a scene without controls", () => {
        const { pad, set } = makePad();

        /** Go to a scene with its own controls, which end with it. */
        function level() {
            const scene = new Scene();
            setScene(scene);
            return scene.createInput({ right: "GamepadRight" });
        }

        beforeEach(() => {
            reader.destroy();
            set("GamepadRight", false);
            pads = [pad];
        });

        test("let go there isn't a release in the next scene", () => {
            level();
            set("GamepadRight", true);
            update();
            setScene(new Scene());
            update();
            set("GamepadRight", false);
            update();
            const input = level();
            expect(during(() => input.getReleases())).toEqual([]);
        });

        test("pressed there is held in the next scene, but not pressed again", () => {
            setScene(new Scene());
            update();
            set("GamepadRight", true);
            update();
            const input = level();
            expect(
                during(() => [input.isHeld("right"), input.getPresses()]),
            ).toEqual([true, []]);
        });

        test("a press after creating the controls counts even before the first update", () => {
            setScene(new Scene());
            update();
            const input = level();
            set("GamepadRight", true);
            expect(during(() => input.getPresses())).toEqual(["right"]);
            expect(during(() => input.getPresses())).toEqual([]);
        });

        test("the first press can also make the gamepad visible to the browser", () => {
            pads = [];
            setScene(new Scene());
            update();
            const input = level();
            pads = [pad];
            set("GamepadRight", true);
            expect(during(() => input.wasPressed("right"))).toBe(true);
        });
    });

    test("aren't for the game while a modal dialog is open", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const input = new Input({ jump: "GamepadA" });
        const dialog = document.createElement("dialog");
        dialog.setAttribute("open", "");
        vi.spyOn(dialog, "matches").mockReturnValue(true); // jsdom doesn't know `:modal`
        document.body.append(dialog);
        set("GamepadA", true);
        expect(during(() => input.wasPressed("jump"))).toBe(false);
        dialog.remove();
        expect(
            during(() => [input.isHeld("jump"), input.wasPressed("jump")]),
        ).toEqual([true, false]);
    });

    test("stay blocked until the last modal message in a shadow root is cleared", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const input = new Input({ jump: "GamepadA" });
        const root = Game.getCanvasContainer().attachShadow({ mode: "closed" });
        const container = document.createElement("div");
        root.append(container);
        const args = { container, body: "Paused", modal: true };
        const first = new Message(args);
        const second = new Message(args);
        set("GamepadA", true);
        second.clear();
        expect(during(() => input.isHeld("jump"))).toBe(false);
        first.clear();
        expect(during(() => input.isHeld("jump"))).toBe(true);
    });

    test("an unknown layout, a missing or a forbidden API are ignored", () => {
        const { pad, set } = makePad();
        const input = new Input({ jump: "GamepadA" });
        pad.mapping = "";
        pads = [pad];
        set("GamepadA", true);
        expect(during(() => input.isHeld("jump"))).toBe(false);
        for (const value of [
            undefined,
            () => {
                throw new DOMException("Not allowed here", "SecurityError");
            },
        ]) {
            Object.defineProperty(navigator, "getGamepads", {
                configurable: true,
                value,
            });
            expect(during(() => input.isHeld("jump"))).toBe(false);
        }
    });
});

describe("a gamepad's sticks", () => {
    test("press a direction once, without flickering around its edge", () => {
        const { pad } = makePad();
        pads = [pad];
        const input = new Input({
            left: "GamepadLeftStickLeft",
            down: "GamepadLeftStickDown",
            aim: "GamepadRightStickUp",
        });
        const presses = [];
        for (const x of [-0.3, -0.55, -0.45, -0.55, -0.45, -0.2, -0.55]) {
            pad.axes[0] = x;
            presses.push(during(() => input.getPresses().length));
        }
        expect(presses).toEqual([0, 1, 0, 0, 0, 0, 1]);

        pad.axes = [-0.7, 0.7, 0, -1];
        expect(
            during(() => [
                input.isHeld("left"),
                input.isHeld("down"),
                input.isHeld("aim"),
            ]),
        ).toEqual([true, true, true]);
    });

    test("give how far they're pushed, from 0 to 1 in any direction", () => {
        const { pad } = makePad();
        pads = [pad];
        const input = new Input({});
        const stick = (x: number, y: number) => {
            pad.axes = [0, 0, x, y];
            return during(() => input.getStick("right"));
        };
        expect(stick(0.1, -0.1)).toEqual({ x: 0, y: 0 }); // it never rests exactly in the middle
        expect(stick(1, 0)).toEqual({ x: 1, y: 0 });
        expect(stick(0, -0.6).y).toBeCloseTo(-0.5);
        const corner = stick(1, 1);
        expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(1);
        expect(during(() => input.getStick("left"))).toEqual({ x: 0, y: 0 });
        window.dispatchEvent(new Event("blur"));
        expect(stick(1, 0)).toEqual({ x: 0, y: 0 });
        window.dispatchEvent(new Event("focus"));
    });
});

describe("several gamepads", () => {
    test("all control the game, or only the chosen one", () => {
        const [one, two] = [makePad(0), makePad(1)];
        pads = [one.pad, two.pad];
        const anyone = new Input({ jump: "GamepadA" });
        const first = new Input({ jump: "GamepadA" }, { gamepad: 0 });
        const second = new Input(
            { jump: ["KeyW", "GamepadA"] },
            { gamepad: 1 },
        );
        two.set("GamepadA", true);
        two.pad.axes[0] = 1;
        const state = () =>
            [anyone, first, second].map((input) => [
                input.isHeld("jump"),
                input.wasPressed("jump"),
                input.getPresses().length,
                input.getStick("left").x,
            ]);
        expect(during(state)).toEqual([
            [true, true, 1, 1],
            [false, false, 0, 0],
            [true, true, 1, 1],
        ]);
        two.set("GamepadA", false);
        expect(
            during(() =>
                [anyone, first, second].map((i) => [
                    i.wasReleased("jump"),
                    i.getReleases(),
                ]),
            ),
        ).toEqual([
            [true, ["jump"]],
            [false, []],
            [true, ["jump"]],
        ]);
        // the keys aren't any gamepad's
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
        expect(during(() => second.isHeld("jump"))).toBe(true);
    });
});

describe("players joining with a gamepad", () => {
    test("an input can listen to none of them, and change to another one", () => {
        const [one, two] = [makePad(0), makePad(1)];
        pads = [one.pad, two.pad];
        const input = new Input(
            { jump: ["KeyW", "GamepadA"] },
            { gamepad: null },
        );
        const state = () => [input.isHeld("jump"), input.wasPressed("jump")];
        one.set("GamepadA", true);
        expect(during(state)).toEqual([false, false]);
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
        expect(during(state)).toEqual([true, true]);
        window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW" }));
        update();

        // what it holds already counts as held, but not as a new press
        input.gamepad = 0;
        expect(during(state)).toEqual([true, false]);
        input.gamepad = 1;
        expect(during(state)).toEqual([false, false]);
        two.set("GamepadA", true);
        expect(during(state)).toEqual([true, true]);
        one.set("GamepadA", false);
        input.gamepad = undefined;
        expect(during(state)).toEqual([true, false]);
    });

    test("the one that was pressed last is known", () => {
        const [one, two] = [makePad(0), makePad(1)];
        pads = [one.pad, two.pad];
        const input = new Input({ join: ["Enter", "GamepadA"] });
        expect(input.lastGamepad).toBeUndefined();
        one.set("GamepadA", true);
        update();
        expect(input.lastGamepad).toBe(0);
        two.set("GamepadA", true);
        update();
        expect(input.lastGamepad).toBe(1);
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Enter" }));
        expect(input.lastGamepad).toBeUndefined();
    });
});

describe("the gamepad in use", () => {
    test("is known, and the only one that vibrates", () => {
        const [one, two] = [makePad(0), makePad(1)];
        pads = [one.pad, two.pad];
        const input = new Input({ jump: ["Space", "GamepadA"] });
        input.vibrate(0.2);
        expect(input.usesGamepad).toBe(false);

        two.set("GamepadA", true);
        update();
        expect(input.usesGamepad).toBe(true);
        input.vibrate(0.2, 0.5);
        expect(one.pad.vibrationActuator.playEffect).not.toHaveBeenCalled();
        expect(two.pad.vibrationActuator.playEffect.mock.calls).toMatchObject([
            [
                "dual-rumble",
                { duration: 200, strongMagnitude: 0.5, weakMagnitude: 0.5 },
            ],
        ]);

        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
        expect(input.usesGamepad).toBe(false);
        input.vibrate(0.2);
        expect(two.pad.vibrationActuator.playEffect).toHaveBeenCalledTimes(1);
    });

    test("doesn't have to be able to vibrate", () => {
        const { pad, set } = makePad();
        pads = [pad];
        const input = new Input({ jump: "GamepadA" });
        set("GamepadA", true);
        update();
        for (const actuator of [null, undefined, {}]) {
            Object.assign(pad, { vibrationActuator: actuator });
            expect(() => input.vibrate(0.1)).not.toThrow();
        }
    });
});
