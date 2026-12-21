// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import {
    Input,
    _endUpdate,
    _onLoopPause,
    _onLoopResume,
    _reset,
} from "./keyboard";

afterEach(_reset);

test("a press is consumed once, expires in game time and is discarded on pause", () => {
    const input = new Input({ jump: "Space" });
    const button = document.createElement("button");
    input.bindButton("jump", button);
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    _endUpdate(0.1);
    expect(input.wasPressed("jump")).toBe(false);
    expect(input.wasPressedWithin("jump", 0.15)).toBe(true);
    expect(input.consumePress("jump")).toBe(true);
    expect(input.consumePress("jump")).toBe(false);
    button.click();
    for (let i = 0; i < 9; i++) _endUpdate(1 / 60);
    expect(input.consumePress("jump")).toBe(false);
    expect(input.consumePress("jump", 0.2)).toBe(true);
    button.click();
    _onLoopPause();
    expect(input.consumePress("jump")).toBe(false);
});

function pointer(button: HTMLElement, type: string, pointerId: number) {
    button.setPointerCapture = () => {};
    button.dispatchEvent(Object.assign(new MouseEvent(type), { pointerId }));
}

test("mixed presses retain order, including quick taps and keyboard clicks", () => {
    const input = new Input({ left: "KeyA", punch: "KeyJ" });
    const button = document.createElement("button");
    input.bindButton("punch", button);
    pointer(button, "pointerdown", 1);
    pointer(button, "pointerup", 1);
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
    button.click();
    expect(input.getPresses()).toEqual(["punch", "left", "punch"]);
    expect(input.wasPressed("punch")).toBe(true);
    expect(input.wasReleased("punch")).toBe(true);
    _endUpdate();
    expect(input.getPresses()).toEqual([]);
    expect(input.isHeld("left")).toBe(true);
    expect(input.isHeld("punch")).toBe(false);
    expect(input.wasReleased("punch")).toBe(false);
});

test("multiple fingers and a keyboard hold are independent", () => {
    const input = new Input({ run: "KeyA" });
    const button = document.createElement("button");
    input.bindButton("run", button);
    pointer(button, "pointerdown", 1);
    pointer(button, "pointerdown", 2);
    pointer(button, "pointercancel", 1);
    _endUpdate();
    expect(input.isHeld("run")).toBe(true);
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
    pointer(button, "lostpointercapture", 2);
    expect(input.isHeld("run")).toBe(true);
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyA" }));
    expect(input.isHeld("run")).toBe(false);
});

test("blur, pause, unbinding and destruction clear button state", () => {
    const input = new Input({ jump: [] });
    const button = document.createElement("button");
    const unbind = input.bindButton("jump", button);
    for (const reset of [
        () => window.dispatchEvent(new Event("blur")),
        _onLoopPause,
        _onLoopResume,
    ]) {
        pointer(button, "pointerdown", 1);
        expect(input.isHeld("jump")).toBe(true);
        reset();
        expect(input.isHeld("jump")).toBe(false);
        expect(input.wasPressed("jump")).toBe(false);
    }
    unbind();
    button.click();
    expect(input.getPresses()).toEqual([]);
    input.bindButton("jump", button);
    input.destroy();
    button.click();
    expect(input.getPresses()).toEqual([]);
});
