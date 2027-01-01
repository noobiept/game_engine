/// <reference types="vite/client" />
import { afterEach, expect, test } from "vitest";
import { Ripple } from "./ripples";
import { Water } from "./water";
import * as Game from "../../source/index";
import { resetGame } from "../../source/testing";
import { nextTask, RENDERERS } from "../../tests/browsers";

afterEach(() => resetGame());

test.each(RENDERERS)(
    "Ripple Garden draws the crest on %s and refracts only on WebGPU",
    async (renderer) => {
        await Game.init({
            container: document.body,
            width: 64,
            height: 64,
            renderer,
        });
        Game.stopGameLoop();

        // Paint a blue strip on a red pond bed. Just inside the
        // crest, the shader pulls the blue edge into the red area.
        const bed = document.createElement("canvas");
        bed.width = bed.height = 64;
        const ctx = bed.getContext("2d");
        if (!ctx) throw new Error("Missing drawing context");
        ctx.fillStyle = "red";
        ctx.fillRect(0, 0, 53, 64);
        ctx.fillStyle = "blue";
        ctx.fillRect(53, 0, 11, 64);
        const water = new Water(bed);
        const surface = new Game.Rectangle({
            width: 64,
            height: 64,
            color: "black",
        });
        surface.drawElement = (r) => r.drawGPU(0, 0, 64, 64, water);
        Game.addElement(surface);

        const canvas = Game.getCanvas();
        const readback = document.createElement("canvas").getContext("2d");
        if (!readback) throw new Error("Missing readback context");
        const sample = () => {
            canvas.draw();
            readback.drawImage(canvas.getHtmlCanvasElement(), 0, 0);
            return readback.getImageData(47, 32, 1, 1).data;
        };
        expect(Array.from(sample())).toEqual([255, 0, 0, 255]);
        await nextTask();
        const wave = new Ripple(16.5, 32.5, 160);
        wave.radius = 36;
        water.waves.push(wave);
        const [red, , blue] = sample();
        if (renderer === "webgpu") {
            expect(blue).toBeGreaterThan(red);
        } else {
            expect(red).toBeGreaterThan(blue);
        }
        // The same crest runs through this pixel on both renderers.
        await nextTask();
        wave.radius = 31;
        expect(sample()[1]).toBeGreaterThan(75);
    },
);
