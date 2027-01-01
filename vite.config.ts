import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vite";

export default defineConfig({
    server: {
        host: "127.0.0.1",
        hmr: {
            host: "127.0.0.1",
        },
    },
    test: {
        projects: [
            // in Node, with jsdom where a test needs the page (`// @vitest-environment jsdom`)
            {
                extends: true,
                test: {
                    name: "unit",
                    include: ["{source,examples}/**/*.test.ts"],
                    exclude: ["**/*.browser.test.ts", "**/*.webkit.test.ts"],
                },
            },
            // in WebKit, for Safari's 2d rendering and browser behavior shared with Chromium
            {
                extends: true,
                test: {
                    name: "webkit",
                    include: [
                        "{source,examples}/**/*.webkit.test.ts",
                        "{source,examples}/**/*.shared.browser.test.ts",
                    ],
                    browser: {
                        enabled: true,
                        headless: true,
                        provider: playwright(),
                        instances: [{ browser: "webkit" }],
                    },
                },
            },
            // in Firefox, the same as in Chromium, except for WebGPU, which a headless Firefox doesn't have
            {
                extends: true,
                test: {
                    name: "firefox",
                    include: ["{source,examples}/**/*.browser.test.ts"],
                    browser: {
                        enabled: true,
                        headless: true,
                        provider: playwright(),
                        instances: [{ browser: "firefox" }],
                    },
                },
            },
            // in Chromium, to check what the renderers draw (`pnpm run test:browser`)
            {
                extends: true,
                test: {
                    name: "browser",
                    include: ["{source,examples}/**/*.browser.test.ts"],
                    browser: {
                        enabled: true,
                        headless: true,
                        // WebGPU on SwiftShader (on the processor), the same on every computer: without these, the
                        // headless Chromium has WebGPU but its canvas stays blank
                        provider: playwright({
                            launchOptions: {
                                args: [
                                    "--enable-unsafe-webgpu",
                                    "--enable-features=Vulkan",
                                    "--use-vulkan=swiftshader",
                                    "--use-angle=swiftshader",
                                ],
                            },
                            // otherwise `Peer` hides its local addresses, and two pages on a computer with a VPN
                            // can't connect
                            contextOptions: {
                                permissions: ["camera", "microphone"],
                            },
                        }),
                        instances: [{ browser: "chromium" }],
                    },
                },
            },
        ],
        coverage: {
            provider: "v8",
            include: ["source/**/*.ts"],
            exclude: ["source/**/*.test.ts", "source/index.ts"],
            thresholds: {
                statements: 80,
                branches: 70,
                functions: 80,
                lines: 80,
            },
        },
    },
    build: {
        lib: {
            // `testing` is a separate entry (so its helpers aren't in a game's bundle), but it shares the engine's
            // modules with the main one (its `resetGame()` resets the engine that the game uses)
            entry: {
                game_engine: "source/index.ts",
                testing: "source/testing.ts",
            },
            fileName: (_format, entryName) => `${entryName}.js`,
            formats: ["es"],
        },
        outDir: "dist",
        rollupOptions: {
            output: {
                // the engine's modules go in one file, which both entries use
                manualChunks: (id) =>
                    /source[\\/](index|testing)\.ts$/.test(id)
                        ? undefined
                        : "engine",
                chunkFileNames: "[name].js",
            },
        },
    },
});
