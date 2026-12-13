import { cpSync } from "node:fs";
import { build } from "vite";

// Build the example browser and its iframe independently of the npm library.
const outDir = "build/docs/playground";
await build({
    configFile: false,
    base: "./",
    build: {
        outDir,
        rolldownOptions: {
            input: ["index.html", "examples/runner.html"],
            // Examples start on import. The library's sideEffects setting would drop them.
            treeshake: false,
        },
    },
});

// The examples load their images, sounds and manifests by relative URL.
cpSync("examples/assets", `${outDir}/examples/assets`, { recursive: true });
