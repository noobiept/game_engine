// Exercise the actual package entry with trusted mouse, touchscreen and keyboard events.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright";

const files = new Map([
    [
        "/",
        '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/game_engine.css"><style>body{margin:0} button{display:block;height:40px;margin:0} canvas{display:block;width:200px;height:100px} #Cover{left:0;top:0;transform:none;padding:0} #Cover button{width:200px;height:100px}</style><button>Test</button>',
    ],
]);
for (const file of ["game_engine.js", "engine.js", "game_engine.css"]) {
    files.set(
        "/" + file,
        await readFile(new URL("../dist/" + file, import.meta.url)),
    );
}

const contentTypes = { js: "text/javascript", css: "text/css" };

for (const engine of [chromium, firefox, webkit]) {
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
                contentType:
                    contentTypes[path.split(".").at(-1)] ?? "text/html",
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
                sound: false,
                pointerEvents: { preventScroll: true },
            });
            document.addEventListener("pointerdown", Game.Sound.init, {
                once: true,
            });
            window.hasSound = Game.Sound.isAvailable;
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
                    modal: true,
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
            // A message with its button over the whole game, right away or on an event of the box.
            window.cover = (type) => {
                if (type) {
                    box.addEventListener(type, function open() {
                        box.removeEventListener(type, open);
                        window.cover();
                    });
                    return;
                }
                window.answers = 0;
                window.message = new Game.Message({
                    container: Game.getCanvasContainer(),
                    cssId: "Cover",
                    background: true,
                    modal: true,
                    body: "",
                    buttons: new Game.Html.Button({
                        value: "Restart",
                        callback: () => window.answers++,
                    }),
                });
            };
            window.motion = [];
            window.readMotion = Game.prefersReducedMotion;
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
        assert.equal(await page.evaluate(() => window.hasSound()), false);
        await page.mouse.down();
        assert.equal(await page.evaluate(() => window.hasSound()), true);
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
        await checkEarlierInput(page, x, y);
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
            // Reading .matches with a pending layout change can swallow that query's change event in Chromium.
            await page.evaluate((text) => {
                document.querySelector("button").textContent = text;
            }, reducedMotion);
            await page.emulateMedia({ reducedMotion });
            const expected = reducedMotion === "reduce";
            await page.waitForFunction(
                (value) => window.readMotion() === value,
                expected,
                { timeout: 5000 },
            );
            await page.waitForFunction(
                () => window.motion.length > 0,
                undefined,
                { timeout: 5000 },
            );
            assert.deepEqual(
                await page.evaluate(() => window.motion.splice(0)),
                [[expected, expected]],
            );
        }
        if (engine === chromium) await checkTouchDrags(page, x, y);
        assert.deepEqual(errors, []);
        console.log(
            "Checked packaged input in " +
                engine.name() +
                " with first-press audio, drag capture, modal and disabled canvas input, presses that open a message, touch, scaling, a stopped key release and live motion preferences.",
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
            modal: true,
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

// The press that opens a modal message doesn't answer it. The next one does.
async function checkEarlierInput(page, x, y) {
    const answers = async (expected, when) => {
        await page.waitForTimeout(100); // a browser can take its time for the click of a tap
        assert.deepEqual(
            await page.evaluate(() => ({
                answers: window.answers,
                shown: window.message.container.getClientRects().length > 0,
            })),
            { answers: expected, shown: true },
            when,
        );
    };
    const clear = () =>
        page.evaluate(() => {
            window.message.clear();
            window.events.length = window.mouseEvents.length = 0;
        });
    const presses = {
        touch: () => page.touchscreen.tap(x, y),
        mouse: () => page.mouse.click(x, y),
    };
    for (const [kind, press] of Object.entries(presses)) {
        for (const type of ["pointerdown", "pointerup", "mousedown", "click"]) {
            await page.evaluate((type) => window.cover(type), type);
            await press();
            await answers(0, `opened on ${type} with a ${kind}`);
            await press();
            await answers(1, `answered with a ${kind}`);
            await clear();
        }
    }
    for (const key of ["Enter", "Space"]) {
        await page.keyboard.down(key);
        await page.evaluate(() => window.cover());
        for (let repeat = 0; repeat < 3; repeat++) {
            await page.keyboard.down(key);
        }
        await page.keyboard.up(key);
        await answers(0, `opened with ${key} held down`);
        await page.keyboard.press(key);
        await answers(1, `answered with ${key}`);
        await clear();
    }

    // When nothing has the focus, Escape goes to the browser and not to the message.
    await page.evaluate(() => window.cover());
    await answers(0, "opened from the page's code");
    for (let press = 0; press < 4; press++) {
        await page.evaluate(() => document.activeElement.blur());
        await page.keyboard.press("Escape");
        await answers(0, "Escape without the focus");
    }
    await clear();
}

// Only Chromium can move a finger from a script.
async function checkTouchDrags(page, x, y) {
    const cdp = await page.context().newCDPSession(page);
    const start = (pointerEvents) =>
        page.evaluate(async (pointerEvents) => {
            const Game = await import("/game_engine.js");
            await Game.init({
                container: document.body,
                width: 400,
                height: 200,
                startPaused: true,
                pointerEvents,
            });
            window.drag = [];
            for (const type of [
                "pointerdown",
                "pointermove",
                "pointerup",
                "pointercancel",
            ]) {
                Game.getCanvas().addEventListener(type, ({ canvasY }) =>
                    window.drag.push([type, Math.round(canvasY)]),
                );
            }
        }, pointerEvents);
    const drag = async (firstMove, lastMove) => {
        for (const [type, move] of [
            ["touchStart", 0],
            ["touchMove", firstMove],
            ["touchMove", lastMove],
        ]) {
            await cdp.send("Input.dispatchTouchEvent", {
                type,
                touchPoints: [{ x, y: y + move }],
            });
        }
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
        });
        return page.evaluate(() => window.drag);
    };

    // With `capture: false` a finger that leaves the game ends the drag, like a mouse.
    for (const [capture, end] of [
        [true, ["pointerup", 400]],
        [false, ["pointercancel", 140]],
    ]) {
        await start({ capture, preventScroll: true });
        const events = await drag(20, 150);
        assert.deepEqual(events.slice(0, 2), [
            ["pointerdown", 100],
            ["pointermove", 140],
        ]);
        assert.deepEqual(events.at(-1), end);
    }

    // On Linux, Input.synthesizeScrollGesture can send a full drag without scrolling the page.
    // Swipe up with touch events so Chromium takes over and cancels the drag at its last position.
    await start(true);
    await page.evaluate(() => (document.body.style.height = "3000px"));
    const scrolled = await drag(-20, -60);
    assert.deepEqual(scrolled[0], ["pointerdown", 100]);
    assert.equal(scrolled.at(-2)?.[0], "pointermove");
    assert.deepEqual(scrolled.at(-1), ["pointercancel", scrolled.at(-2)[1]]);
    await page.waitForFunction(() => window.scrollY > 0, undefined, {
        timeout: 5000,
    });
}
