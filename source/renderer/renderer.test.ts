// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import {
    createFakeDevice,
    createFakeGPUContext,
    stubNavigatorGPU,
} from "../../tests/fake_gpu";

/**
 * Load the renderer module anew (the WebGPU device is kept for the next calls, so each test starts without one).
 */
async function load() {
    vi.resetModules();

    return await import("./renderer");
}

/**
 * A canvas with a pretend webgpu context (and a 2d one, as jsdom has none).
 */
function makeCanvas() {
    const canvas = document.createElement("canvas");

    canvas.getContext = ((type: string) =>
        type === "webgpu" ? createFakeGPUContext(canvas) : {}) as any;

    return canvas;
}

let removeGPU = () => {};

afterEach(function () {
    removeGPU();
    removeGPU = () => {};
    vi.restoreAllMocks();
});

describe("choosing the renderer", function () {
    test('"2d" is the canvas\' 2d context, and an unknown one is an error', async function () {
        const Renderer = await load();

        expect(await Renderer._setUp("2d")).toEqual({ type: "2d" });
        await expect(Renderer._setUp("webgl" as any)).rejects.toThrow(
            TypeError,
        );
    });

    test('without WebGPU, "auto" is the 2d context, and "webgpu" is an error', async function () {
        const Renderer = await load();

        expect(await Renderer._setUp("auto")).toEqual({ type: "2d" });
        await expect(Renderer._setUp("webgpu")).rejects.toThrow(
            "WebGPU isn't available in this browser.",
        );
    });

    test("without an adapter (or a device) it's the same, and it asks again the next time", async function () {
        const device = createFakeDevice().device;
        const failing = {
            requestDevice: async () => {
                throw new Error("no device");
            },
        };

        removeGPU = stubNavigatorGPU([null, device]);
        const Renderer = await load();

        expect(await Renderer._setUp("auto")).toEqual({ type: "2d" });
        expect((await Renderer._setUp("webgpu")).type).toBe("webgpu");

        // an adapter whose device fails
        removeGPU();
        removeGPU = stubNavigatorGPU([]);
        vi.spyOn(navigator.gpu, "requestAdapter").mockResolvedValue(
            failing as any,
        );
        const Again = await load();

        expect(await Again._setUp("auto")).toEqual({ type: "2d" });
    });

    test("with WebGPU, all the canvases share one device, and get a WebGPU renderer once it's used", async function () {
        removeGPU = stubNavigatorGPU([
            createFakeDevice().device,
            createFakeDevice().device,
        ]);
        const Renderer = await load();
        const auto = await Renderer._setUp("auto");
        const webgpu = await Renderer._setUp("webgpu");

        expect(auto.type).toBe("webgpu");
        expect(webgpu).toEqual(auto);
        expect(navigator.gpu.requestAdapter).toHaveBeenCalledTimes(1);

        // setting it up doesn't change the new canvases' renderer, until it's used
        expect(Renderer._createRenderer(makeCanvas()).type).toBe("2d");

        Renderer._use(webgpu);
        expect(Renderer._createRenderer(makeCanvas()).type).toBe("webgpu");

        Renderer._reset();
        expect(Renderer._createRenderer(makeCanvas()).type).toBe("2d");
    });
});
