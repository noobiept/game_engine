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

    const run = (name) =>
        page.goto(
            `${base}playground/examples/runner.html?module=/examples/${name}/${name}.ts`,
        );
    for (const width of [800, 375, 320]) {
        await page.setViewportSize({ width, height: 662 });
        await run("gem_tower_defense");
        await checkGemMenu(page);
        await run("dungeon");
        await checkDungeonMenu(page);
        await run("ripple_garden");
        await checkGardenMenu(page);
    }
    // Advance the examples explicitly so that slow frames don't affect the checks.
    await page.clock.install({ time: new Date(0) });
    await page.clock.pauseAt(new Date(1000));
    await run("tween_override");
    await checkTweenOverride(page);
    await page.setViewportSize({ width: 800, height: 662 });
    await run("grid");
    await checkGrid(page);
    await run("tween");
    await checkEasing(page);
} finally {
    await browser?.close();
    await server.close();
}

async function checkGrid(page) {
    const canvas = page.locator("canvas");
    await canvas.waitFor();
    await page.setViewportSize({ width: 600, height: 662 });
    await canvas.click({ position: { x: 150, y: 150 } });
    await page.clock.runFor(50);
    assert.equal(
        await canvas.evaluate(
            (el) => el.getContext("2d").getImageData(150, 150, 1, 1).data[2],
        ),
        255,
        "Grid places the blue cell under the pointer after resizing",
    );
}

async function checkEasing(page) {
    const canvas = page.locator("canvas");
    await canvas.waitFor();
    // At each peak the whole square should be visible beyond the endpoint.
    const checkPeak = async (ms, y, left, right) => {
        await page.clock.runFor(ms);
        const blue = await canvas.evaluate(
            (el, { y, left, right }) => {
                const row = el
                    .getContext("2d")
                    .getImageData(left, y, right - left, 1);
                return row.data.filter(
                    (value, i) => i % 4 === 2 && value === 255,
                ).length;
            },
            { y, left, right },
        );
        assert.ok(blue >= 10, `Clipped easing square on row ${y}`);
    };
    await checkPeak(270, 115, 330, 400); // elasticOut
    await checkPeak(890, 95, 330, 400); // backOut
    await checkPeak(2110, 115, 80, 150); // elasticOut, returning
    await checkPeak(890, 95, 80, 150); // backOut, returning
}

// Sample the squares just above the track lines on a scaled canvas.
async function checkTweenOverride(page) {
    const canvas = page.locator("canvas");
    const interrupt = page.getByRole("button", { name: "Interrupt" });
    await interrupt.waitFor();
    const opacity = (x) =>
        canvas.evaluate((el, x) => {
            const ctx = el.getContext("2d");
            return [63, 163, 263].map(
                (y) => ctx.getImageData(x, y, 1, 1).data[3],
            );
        }, x);

    await page.clock.runFor(1000);
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height / 2);
    await page.clock.runFor(400);
    assert.ok(
        (await opacity(320)).every((value) => value > 0),
        "All three move toward the click",
    );
    await page.clock.runFor(400);
    const [green, blue, red] = await opacity(364);
    assert.ok(green > 0 && blue > 0);
    assert.equal(red, 0);
    assert.ok(
        (await opacity(238))[2] > 0,
        "Red resumed its original four-second slide",
    );
    await page.clock.runFor(600);
    const [still, pulsing] = await opacity(364);
    assert.equal(still, green);
    assert.ok(pulsing > blue);

    await page.getByRole("button", { name: "Replay" }).press("Enter");
    await page.clock.runFor(4100);
    assert.ok((await opacity(484)).every((value) => value > 0));
    await interrupt.press("Space");
    await page.clock.runFor(1000);
    assert.ok(
        (await opacity(148))[2] > 0,
        "Late interruptions start a fresh slide",
    );
    console.log("Checked Tween Override with pointer and keyboard input.");
}

// Keep each control and counter in its place when values change.
async function checkLayout(menu) {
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
    return async () => assert.deepEqual(await positions(), initial);
}

async function checkGardenMenu(page) {
    const menu = page.locator("#RippleGarden-menu");
    const check = await checkLayout(menu);
    const blooms = menu.getByRole("status");
    const ripple = menu.getByRole("button", { name: "Ripple" });
    const rain = menu.getByRole("switch", { name: "Rain" });
    const reach = menu.getByRole("slider", { name: "Ripple reach" });
    const sparks = menu.getByRole("slider", { name: "Sparks" });
    await reach.press("Home");
    await sparks.press("Home");

    // A short wave centered on the last pad must hit it even on a scaled canvas.
    const pond = page.locator("canvas");
    const { width, height } = await pond.boundingBox();
    await pond.click({
        position: { x: (498 * width) / 640, y: (403 * height) / 480 },
    });
    await blooms
        .getByText("1 / 10", { exact: true })
        .waitFor({ timeout: 5000 });
    for (let count = 2; count <= 10; count++) {
        await ripple.press("Enter");
        await blooms
            .getByText(`${count} / 10`, { exact: true })
            .waitFor({ timeout: 5000 });
    }
    await rain.click();
    assert.equal(await rain.getAttribute("aria-checked"), "true");
    await check();

    await menu.getByRole("button", { name: "Reset" }).click();
    assert.equal(await rain.getAttribute("aria-checked"), "false");
    assert.equal(await reach.inputValue(), "160");
    assert.equal(await sparks.inputValue(), "16");
    await blooms
        .getByText("0 / 10", { exact: true })
        .waitFor({ timeout: 5000 });
    await check();
    console.log(
        `Checked Ripple Garden and the menu at ${page.viewportSize().width}px.`,
    );
}

async function checkDungeonMenu(page) {
    const menu = page.locator("#Dungeon-menu");
    const check = await checkLayout(menu);
    const lights = menu
        .locator(".performance .Game-Value")
        .filter({ hasText: "Lights" });
    const expectLights = (count) =>
        lights
            .getByText(String(count), { exact: true })
            .waitFor({ timeout: 5000 });
    const lighting = menu.getByRole("switch", { name: "Lighting" });
    await expectLights(12);
    await menu.getByRole("button", { name: "Frost" }).click();
    await menu.getByRole("slider", { name: "Radius" }).press("Home");
    const wisps = menu.getByRole("slider", { name: "Wisps" });
    await wisps.press("ArrowRight");
    await wisps.press("ArrowRight");
    await expectLights(112);
    await check();
    await lighting.click();
    await expectLights(0);
    await check();
    await menu.getByRole("button", { name: "Reset" }).click();
    assert.equal(await lighting.getAttribute("aria-checked"), "true");
    assert.equal(
        await menu
            .getByRole("button", { name: "Fire" })
            .getAttribute("aria-pressed"),
        "true",
    );
    assert.equal(await wisps.inputValue(), "0");
    assert.equal(
        await menu.getByRole("slider", { name: "Radius" }).inputValue(),
        "150",
    );
    await expectLights(12);
    await check();
    console.log(
        `Checked Dungeon lighting and the menu at ${page.viewportSize().width}px.`,
    );
}

async function checkGemMenu(page) {
    const menu = page.locator("#GemTowerDefense-menu");
    const check = await checkLayout(menu);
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
    await check();
    await clickTile(1);
    await clickTile(3);
    assert.match(
        await menu.textContent(),
        /Merged into grade 2 · Splash \+ Slow/,
    );
    assert.match(await menu.textContent(), /Mana40/);
    await check();

    await clickTile(1); // The source tile is free again.
    assert.match(await menu.textContent(), /Mana0/);
    await clickTile(3);
    await clickTile(1);
    assert.match(await menu.textContent(), /Grades must match/);
    await page.keyboard.press("Escape");
    assert.equal(await blue.getAttribute("aria-pressed"), "true");
    await menu.getByRole("slider").press("End");
    await menu.getByRole("button", { name: /Next wave/ }).click();
    await check();
    console.log(
        `Checked gem merging and the menu at ${page.viewportSize().width}px.`,
    );
}
