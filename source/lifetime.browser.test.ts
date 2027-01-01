import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RENDERERS } from "../tests/browsers";
import * as Game from "./index";
import { advanceFrame, resetGame } from "./testing";

// A page with the game in one of its routes mounts it in the same place on every visit.
let host: HTMLDivElement;

beforeEach(() => {
    host = document.body.appendChild(document.createElement("div"));
});

afterEach(() => {
    resetGame();
    host.remove();
});

const box = (color: string) =>
    new Game.Rectangle({ x: 32, y: 32, width: 32, height: 32, color });

/** The color in the middle of the canvas. */
function middle() {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) throw new Error("Missing canvas context");
    ctx.drawImage(Game.getCanvas().getHtmlCanvasElement(), 0, 0);
    return Array.from(ctx.getImageData(32, 32, 1, 1).data);
}

test.each(RENDERERS)(
    "every visit to the same host draws in %s and leaves it empty",
    async (renderer) => {
        for (const [color, pixel] of [
            ["blue", [0, 0, 255, 255]],
            ["red", [255, 0, 0, 255]],
            ["lime", [0, 255, 0, 255]],
        ] as const) {
            const visit = new AbortController();
            await Game.init({
                container: host,
                width: 64,
                height: 64,
                renderer,
                startPaused: true,
                signal: visit.signal,
            });
            Game.addElement(box(color));
            advanceFrame(0.1);
            expect(middle()).toEqual(pixel);
            visit.abort();
            expect(host.childNodes).toHaveLength(0);
            expect(Game.getCanvas()).toBeUndefined();
        }
    },
);

test.each(RENDERERS)(
    "leaving in an update stops the browser's frames in %s",
    async (renderer) => {
        const visit = new AbortController();
        await Game.init({
            container: host,
            width: 64,
            height: 64,
            renderer,
            signal: visit.signal,
        });
        const scene = new Game.Scene();
        Game.setScene(scene);
        scene.addElement(box("blue"));
        const update = vi.fn(() => {
            if (update.mock.calls.length === 3) visit.abort();
        });
        scene.addToGameLoop(update);
        await expect.poll(() => host.childNodes.length).toBe(0);
        // time for a few more frames, in case the loop goes on
        await new Promise((done) => setTimeout(done, 100));
        expect(update).toHaveBeenCalledTimes(3);
        expect(scene.active).toBe(false);
        expect(Game.isGameLoopRunning()).toBe(false);
    },
);
