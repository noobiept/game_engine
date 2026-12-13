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

    for (const width of [800, 375, 320]) {
        await page.setViewportSize({ width, height: 662 });
        await page.goto(
            base +
                "playground/examples/runner.html?module=/examples/gem_tower_defense/gem_tower_defense.ts",
        );
        await checkGemMenu(page);
    }
} finally {
    await browser?.close();
    await server.close();
}

// The menu must stay put while buying and merging gems and starting a wave.
async function checkGemMenu(page) {
    const menu = page.locator("#GemTowerDefense-menu");
    await menu.waitFor();
    const positions = () =>
        menu.locator("button, input, .Game-Value").evaluateAll((elements) =>
            elements.map((element) => {
                const { x, y, width, height } = element.getBoundingClientRect();
                return [x, y, width, height];
            }),
        );
    const initial = await positions();
    assert.ok(
        await menu.evaluate(
            (element) => element.scrollWidth <= element.clientWidth,
        ),
    );
    const board = page.locator("canvas");
    const { width } = await board.boundingBox();
    const tile = width / 20;
    const clickTile = (column) =>
        board.click({ position: { x: (column + 0.5) * tile, y: 1.5 * tile } });
    const blue = menu.getByRole("button", { name: "Blue" });

    await clickTile(1);
    await blue.click();
    await clickTile(3);
    await menu.getByRole("button", { name: "Merge" }).click();
    assert.deepEqual(await positions(), initial);
    await clickTile(1);
    await clickTile(3);
    assert.match(
        await menu.textContent(),
        /Merged into grade 2 · Splash \+ Slow/,
    );
    assert.match(await menu.textContent(), /Mana40/);
    assert.deepEqual(await positions(), initial);

    await clickTile(1); // The source tile is free again.
    assert.match(await menu.textContent(), /Mana0/);
    await clickTile(3);
    await clickTile(1);
    assert.match(await menu.textContent(), /Grades must match/);
    await page.keyboard.press("Escape");
    assert.equal(await blue.getAttribute("aria-pressed"), "true");
    await menu.getByRole("slider").press("End");
    await menu.getByRole("button", { name: /Next wave/ }).click();
    assert.deepEqual(await positions(), initial);
    console.log(
        `Checked gem merging and the menu at ${page.viewportSize().width}px.`,
    );
}
