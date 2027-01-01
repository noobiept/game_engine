import { TestRunner } from "vitest";
import { server } from "vitest/browser";
import type { RendererType } from "../source/renderer/renderer";

// A headless Firefox has no WebGPU. In the other browsers, a test that misses it has to fail instead of being skipped.
const HAS_WEBGPU = server.browser !== "firefox";

/** The renderers that the browser of the tests can draw with. */
export const RENDERERS: readonly ("2d" | "webgpu")[] = HAS_WEBGPU
    ? ["2d", "webgpu"]
    : ["2d"];

/** Skip the test that's running if it gets to a renderer that the browser doesn't have. */
export function needRenderer(renderer: RendererType) {
    if (renderer === "webgpu" && !HAS_WEBGPU) {
        TestRunner.getCurrentTest()?.context.skip("It needs WebGPU");
    }
}
