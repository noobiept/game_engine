import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

// Exercise the built assets under the same project path as GitHub Pages.
const server = await preview({
    configFile: false,
    appType: "mpa",
    base: "/game_engine/",
    build: { outDir: "build/docs" },
    preview: { host: "127.0.0.1", port: 0 },
});
let browser;
try {
    browser = await chromium.launch();
    const page = await browser.newPage();
    const base = server.resolvedUrls.local[0];
    await page.goto(base + "playground/");
    const examples = await page.locator("nav button").all();
    assert.ok(examples.length > 0, "No examples in the playground");

    for (const button of examples) {
        const name = await button.innerText();
        await button.click();
        const status = page.locator("#status");
        await status.waitFor({ state: "visible", timeout: 10000 });
        assert.equal(
            await status.innerText(),
            "Drawn with the 2D canvas",
            name,
        );
        await page
            .frameLocator("#preview")
            .locator("canvas")
            .first()
            .waitFor({ timeout: 10000 });
    }
    console.log(`Started all ${examples.length} examples on the static site.`);
} finally {
    await browser?.close();
    await server.close();
}
