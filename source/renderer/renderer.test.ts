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

test.each(["auto", "webgpu"] as const)(
    "a new %s request after device loss respects availability",
    async (option) => {
        const { _setUp } = await load();
        const fake = createFakeDevice();
        // First startup succeeds. Both the automatic replacement and the next request fail.
        removeGPU = stubNavigatorGPU([fake.device, null, null]);
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        expect((await _setUp("webgpu")).type).toBe("webgpu");
        fake.lose();
        await vi.waitFor(() => expect(error).toHaveBeenCalled());
        if (option === "auto") {
            expect((await _setUp(option)).type).toBe("2d");
        } else {
            await expect(_setUp(option)).rejects.toThrow(/WebGPU/);
        }
    },
);

test("concurrent requests share a retry after a failed replacement", async () => {
    const { _setUp } = await load();
    const first = createFakeDevice();
    const replacement = createFakeDevice();
    removeGPU = stubNavigatorGPU([first.device, null, replacement.device]);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const original = await _setUp("webgpu");
    first.lose();
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    const [a, b] = await Promise.all([_setUp("auto"), _setUp("webgpu")]);
    expect(a).toEqual(original);
    expect(b).toEqual(original);
    expect(navigator.gpu.requestAdapter).toHaveBeenCalledTimes(3);
});

test.each([
    "unavailable",
    "already lost",
    "setup error",
    "recovered",
    "switched to 2d",
] as const)(
    "the active game hears about failed WebGPU recovery once, replacement %s",
    async (scenario) => {
        vi.resetModules();
        const Game = await import("../index");
        const { resetGame } = await import("../testing");
        const first = createFakeDevice();
        const next = createFakeDevice();
        if (scenario === "already lost") next.lose();
        if (scenario === "setup error") {
            next.device.createRenderPipeline.mockImplementation(() => {
                throw new Error("pipeline failed");
            });
        }
        const replacement =
            scenario === "recovered" ||
            scenario === "already lost" ||
            scenario === "setup error";
        removeGPU = stubNavigatorGPU([
            first.device,
            replacement ? next.device : null,
        ]);
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
            function (this: HTMLCanvasElement, type: string) {
                return (
                    type === "webgpu" ? createFakeGPUContext(this) : {}
                ) as any;
            },
        );
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const failed = vi.fn();
        const options = {
            container: document.body,
            width: 40,
            height: 40,
            startPaused: true,
        };
        try {
            Game.addEventListener("webgpuerror", failed);
            await Game.init({ ...options, renderer: "auto" });
            Game.addCanvas(new Game.Canvas(options));
            if (scenario === "switched to 2d") await Game.init(options);
            first.lose();
            if (scenario === "recovered") {
                await vi.waitFor(() =>
                    expect(next.device.createRenderPipeline).toHaveBeenCalled(),
                );
                expect(error).not.toHaveBeenCalled();
            } else {
                await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
            }
            if (scenario === "recovered" || scenario === "switched to 2d") {
                expect(failed).not.toHaveBeenCalled();
            } else {
                expect(failed).toHaveBeenCalledExactlyOnceWith({
                    reason: "unknown",
                    message: "the driver restarted",
                });
                expect(Game.getCanvas().getRenderer().type).toBe("webgpu");
                await Game.init(options);
                expect(Game.getCanvas().getRenderer().type).toBe("2d");
            }
            expect(navigator.gpu.requestAdapter).toHaveBeenCalledTimes(2);
        } finally {
            resetGame();
        }
    },
);

test("a failed canvas context preserves the running game and auto retries on a fresh canvas", async () => {
    vi.resetModules();
    const Game = await import("../index");
    removeGPU = stubNavigatorGPU([createFakeDevice().device]);
    const failed = new Set<HTMLCanvasElement>();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        function (this: HTMLCanvasElement, type: string) {
            if (type === "webgpu") {
                failed.add(this);
                return null;
            }
            return {} as CanvasRenderingContext2D;
        },
    );
    const options = { container: document.body, width: 40, height: 40 };
    try {
        await Game.init(options);
        const canvas = Game.getCanvas();
        const child = new Game.Circle({ radius: 3, color: "red" });
        canvas.addChild(child);
        await expect(
            Game.init({ ...options, renderer: "webgpu" }),
        ).rejects.toThrow(/WebGPU canvas context/);
        expect(Game.getCanvas()).toBe(canvas);
        expect(canvas.getHtmlCanvasElement().isConnected).toBe(true);
        expect(canvas.getAllChildren()).toContain(child);
        expect(Game.isGameLoopRunning()).toBe(true);
        expect(new Game.Canvas(options).getRenderer().type).toBe("2d");
        await Game.init({ ...options, renderer: "auto" });
        expect(failed.size).toBe(2);
        expect(failed.has(Game.getCanvas().getHtmlCanvasElement())).toBe(false);
        expect(Game.getCanvas().getRenderer().type).toBe("2d");
        expect(canvas.getHtmlCanvasElement().isConnected).toBe(false);
    } finally {
        const { resetGame } = await import("../testing");
        resetGame();
    }
});
