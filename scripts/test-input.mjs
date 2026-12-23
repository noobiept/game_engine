// Exercise the actual package entry with trusted mouse, touchscreen and keyboard events.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const files = new Map([
    [
        "/",
        '<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0} button{display:block;height:40px;margin:0} canvas{display:block;width:200px;height:100px}</style><button>Test</button>',
    ],
]);
for (const file of ["game_engine.js", "engine.js"]) {
    files.set(
        "/" + file,
        await readFile(new URL("../dist/" + file, import.meta.url)),
    );
}

for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
        const page = await browser.newPage({
            hasTouch: true,
            viewport: { width: 500, height: 400 },
        });
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route("http://localhost/**", (route) => {
            const path = new URL(route.request().url()).pathname;
            return route.fulfill({
                status: files.has(path) ? 200 : 404,
                contentType: path === "/" ? "text/html" : "text/javascript",
                body: files.get(path) ?? "",
            });
        });
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.goto("http://localhost/");
        await page.evaluate(async () => {
            const Game = await import("/game_engine.js");
            await Game.init({
                container: document.body,
                width: 400,
                height: 200,
                startPaused: true,
                pointerEvents: { preventScroll: true },
            });
            const canvas = Game.getCanvas();
            const box = new Game.Rectangle({
                x: 100,
                y: 100,
                width: 80,
                height: 80,
                color: "red",
            });
            canvas.addChild(box);
            canvas.draw();
            window.canvas = canvas;
            window.events = [];
            window.mouseEvents = [];
            for (const type of ["mousedown", "mouseup", "click"]) {
                box.addEventListener(type, () => window.mouseEvents.push(type));
            }
            window.gameOver = () => {
                Game.stopGameLoop();
                const message = new Game.Message({
                    container: Game.getCanvasContainer(),
                    background: true,
                    body: "Game over",
                    buttons: new Game.Html.Button({
                        value: "Restart",
                        callback: () => {
                            message.clear();
                            Game.startGameLoop();
                        },
                    }),
                });
            };
            window.motion = [];
            Game.addEventListener("reducedmotionchange", (reduce) => {
                window.motion.push([reduce, Game.prefersReducedMotion()]);
            });
            for (const type of [
                "pointerdown",
                "pointermove",
                "pointerup",
                "pointercancel",
            ]) {
                box.addEventListener(type, ({ pointerType, x, y }) => {
                    if (type !== "pointermove" || x > 400)
                        window.events.push([
                            type,
                            pointerType,
                            Math.round(x),
                            Math.round(y),
                        ]);
                });
            }
            window.controls = new Game.Input(
                { right: "KeyD" },
                { requireFreshPress: true },
            );
            document
                .querySelector("button")
                .addEventListener("keyup", (event) => event.stopPropagation());
        });
        const field = await page.locator("canvas").boundingBox();
        const x = field.x + 50;
        const y = field.y + 50;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 240, y);
        await page.mouse.up();
        const mouse = await page.evaluate(() => window.events.splice(0));
        assert.deepEqual(mouse[0], ["pointerdown", "mouse", 100, 100]);
        assert.ok(
            mouse.some(([type, , x]) => type === "pointermove" && x > 400),
            JSON.stringify(mouse),
        );
        assert.deepEqual(mouse.at(-1), ["pointerup", "mouse", 580, 100]);
        await page.touchscreen.tap(x, y);
        assert.deepEqual(await page.evaluate(() => window.events.splice(0)), [
            ["pointerdown", "touch", 100, 100],
            ["pointerup", "touch", 100, 100],
        ]);
        await checkInterruptedDrags(page, x, y);
        await page.keyboard.down("d");
        assert.equal(
            await page.evaluate(() => window.controls.isHeld("right")),
            true,
        );
        await page.locator("button").focus();
        await page.keyboard.up("d");
        assert.equal(
            await page.evaluate(() => window.controls.isHeld("right")),
            false,
        );
        for (const reducedMotion of ["reduce", "no-preference"]) {
            await page.emulateMedia({ reducedMotion });
            await page.waitForFunction(
                () => window.motion.length > 0,
                undefined,
                { timeout: 5000 },
            );
            const expected = reducedMotion === "reduce";
            assert.deepEqual(
                await page.evaluate(() => window.motion.splice(0)),
                [[expected, expected]],
            );
        }
        assert.deepEqual(errors, []);
        console.log(
            "Checked packaged input in " +
                engine.name() +
                " with drag capture, modal and disabled canvas input, touch, scaling, a stopped key release and live motion preferences.",
        );
    } finally {
        await browser.close();
    }
}

async function checkInterruptedDrags(page, x, y) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.evaluate(() => {
        window.canvas.eventsEnabled = false;
    });
    await page.mouse.up();
    await page.evaluate(() => {
        window.canvas.eventsEnabled = true;
    });
    const interrupted = [
        ["pointerdown", "mouse", 100, 100],
        ["pointercancel", "mouse", 100, 100],
    ];
    assert.deepEqual(
        await page.evaluate(() => window.events.splice(0)),
        interrupted,
    );

    // Open a modal during live play. Only the dialog can consume the release and the next click.
    await page.mouse.down();
    await page.evaluate(async () => {
        const Game = await import("/game_engine.js");
        Game.startGameLoop();
        window.mouseEvents.length = 0;
        new Game.Message({
            container: Game.getCanvasContainer(),
            background: true,
            body: "Controls",
            closeOnEscape: true,
            buttons: new Game.Html.Button({ value: "Close" }),
        });
        if (!Game.isGameLoopRunning())
            throw new Error("Modal stopped the game");
    });
    await page.mouse.move(x + 240, y);
    await page.mouse.up();
    await page.mouse.click(x, y);
    assert.deepEqual(
        await page.evaluate(() => window.events.splice(0)),
        interrupted,
    );
    assert.deepEqual(
        await page.evaluate(() => window.mouseEvents.splice(0)),
        [],
    );
    await page.keyboard.press("Escape");
    const dialog = page.getByRole("dialog");
    assert.ok(await dialog.isHidden());
    await page.mouse.click(x, y);
    assert.deepEqual(await page.evaluate(() => window.mouseEvents.splice(0)), [
        "mousedown",
        "mouseup",
        "click",
    ]);

    // A 5.2 game can rely on the restart callback as its only way back into the game.
    await page.evaluate(() => window.gameOver());
    await page.keyboard.press("Escape");
    assert.ok(await dialog.isVisible());
    await page.keyboard.press("Enter");
    assert.ok(await dialog.isHidden());
    assert.ok(
        await page.evaluate(async () =>
            (await import("/game_engine.js")).isGameLoopRunning(),
        ),
    );
}
