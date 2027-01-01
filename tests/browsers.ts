import { TestRunner } from "vitest";
import { server } from "vitest/browser";
import type { RendererType } from "../source/renderer/renderer";

const IS_SAFARI = server.browser === "webkit" && server.platform === "darwin";

// A headless Firefox has no WebGPU, and WebKit only has it on a Mac. In the others, a test that misses it has to fail
// instead of being skipped.
const HAS_WEBGPU = server.browser === "chromium" || IS_SAFARI;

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

/**
 * Wait for it between reading a canvas and drawing on it again: until the next task, WebKit gives the same picture
 * again with WebGPU. (To read a picture twice, don't wait: Chromium clears it after the task.)
 */
export function nextTask() {
    return new Promise<void>((resolve) => setTimeout(resolve));
}

/** What moves the focus to the next button. In Safari, Tab skips the buttons unless Option is held. */
export const TAB = IS_SAFARI ? "{Alt>}{Tab}{/Alt}" : "{Tab}";
