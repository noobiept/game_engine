import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";
import { preview } from "vite";
import { canConnect } from "../tests/connection.ts";

// The browser to check the site in: Chromium, or Firefox with `node scripts/test-site.mjs firefox`.
const engine = process.argv[2] === "firefox" ? firefox : chromium;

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
    browser = await engine.launch();
    const page = await browser.newPage();
    // A real gamepad on this computer would play along, and vibrate.
    await page.addInitScript(() => {
        navigator.getGamepads = () => [];
    });
    const base = server.resolvedUrls.local[0];
    await page.goto(base + "playground/");
    const games = page.getByRole("region", { name: "Games & Showcases" });
    const features = page.getByRole("region", { name: "Feature Examples" });
    const current = 'button[aria-current="page"]';
    assert.equal(await games.locator(current).innerText(), "Ripple Garden");
    const names = await features.getByRole("button").allTextContents();
    assert.equal(names[0], "Basic");
    assert.deepEqual(names, [...names].sort());

    const examples = await page.locator("nav button").all();
    for (const button of examples) {
        const name = await button.innerText();
        await button.click();
        assert.equal(await page.locator(current).innerText(), name);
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
    console.log(
        `Started all ${examples.length} examples on the static site in ${engine.name()}.`,
    );
    await checkPlaygroundFocus(page);

    await page.setViewportSize({ width: 320, height: 568 });
    const path = "/examples/collision_detection2/collision_detection2.ts";
    await page.goto(`${base}playground/?renderer=auto#${path}`);
    const selected = features.locator(current);
    assert.equal(await selected.innerText(), "Transformed Collisions");
    const nav = await page.locator("nav").boundingBox();
    const button = await selected.boundingBox();
    assert.ok(
        button.y >= nav.y && button.y + button.height <= nav.y + nav.height + 1,
    );
    assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    const open = new URL(await page.locator("#open").evaluate((el) => el.href));
    assert.equal(open.searchParams.get("module"), path);
    assert.equal(open.searchParams.get("renderer"), "auto");

    const run = (name, entry = name) =>
        page.goto(
            `${base}playground/examples/runner.html?module=/examples/${name}/${entry}.ts`,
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
    await run("orbit_guard");
    await checkOrbitGuard(page);
    await run("orbit_guard");
    await checkOrbitGuardKeyboard(page);
    await run("culling");
    await checkCulling(page);
    await run("snake", "main");
    await checkSnake(page);
    if (engine === chromium) await checkSnakeTouch(page.url()); // in WebKit, so once is enough
    await checkLog(page);
    await run("2048", "main");
    await check2048(page);
    await run("minesweeper", "main");
    await checkMinesweeper(page);
    await run("echo_woods");
    await checkEchoWoods(page);
    if (engine === chromium) await checkEchoWoodsTouch(browser, base);
    await run("iron_clash");
    await checkIronClash(page);
    await page.goto(
        base +
            "playground/examples/runner.html?module=/examples/iron_clash/iron_clash.ts&seed=42",
    );
    await checkIronClashRewind(page);
    await run("iron_clash");
    await checkIronClashGamepad(page);
    await run("iron_clash");
    await checkIronClashVersus(page);
    await checkIronClashOnline(browser, base);
    await run("tween_override");
    await checkTweenOverride(page);
    await checkInteractiveExamples(page, run);
    await checkReplay(page, run);
    await page.setViewportSize({ width: 800, height: 662 });
    await run("message");
    await checkMessage(page);
    await run("grid");
    await checkGrid(page);
    await run("tween");
    await checkEasing(page);
} finally {
    await browser?.close();
    await server.close();
}

// The keys go to the example without a click on it first.
async function checkPlaygroundFocus(page) {
    const frame = page.frameLocator("#preview");
    const pressInGame = async () => {
        await frame.locator("#select").waitFor();
        await page.keyboard.press("v");
        await frame.locator('#versus[aria-pressed="true"]').waitFor({
            timeout: 5000,
        });
    };
    await page.getByRole("button", { name: "Iron Clash" }).click();
    await pressInGame();
    await page.reload();
    await pressInGame();

    // Someone who walks through the list with the keyboard stays there.
    const snake = page.getByRole("button", { name: "Snake" });
    await snake.press("Enter");
    await page.locator("#status").getByText("Drawn with").waitFor();
    assert.ok(await snake.evaluate((el) => el === document.activeElement));
    console.log("Checked that the playground gives the keys to the example.");
}

async function checkMessage(page) {
    const open = page.getByRole("button", { name: "With buttons" });
    await open.waitFor();
    await page.evaluate(() => {
        document.body.style.height = "1400px";
        const host = document.getElementById("Game-canvasContainer");
        host.style.width = "400px";
        host.style.margin = "80px 0 0 24px";
    });
    await open.press("Enter");
    const dialog = page.getByRole("dialog", { name: /Nice message/ });
    await dialog.waitFor();
    for (const offset of [0, 65]) {
        await page.evaluate(async (top) => {
            if (window.scrollY === top) return;
            const scrolled = new Promise((resolve) =>
                window.addEventListener("scroll", () => resolve(), {
                    once: true,
                }),
            );
            window.scrollTo(0, top);
            await scrolled;
        }, offset);
        await page.clock.runFor(16); // the message follows the game in every frame
        const canvas = await page.locator("canvas").boundingBox();
        const box = await dialog
            .locator(".Game-Message-container")
            .boundingBox();
        assert.ok(
            Math.abs(box.x + box.width / 2 - canvas.x - canvas.width / 2) < 2,
        );
        assert.ok(
            Math.abs(box.y + box.height / 2 - canvas.y - canvas.height / 2) < 4,
        );
    }
    await page.keyboard.press("Escape");
    assert.ok(await dialog.isHidden());
    assert.ok(
        await open.evaluate((button) => document.activeElement === button),
    );
    console.log(
        "Checked keyboard dismissal and placement of messages over a scrolling game.",
    );
}

async function checkOrbitGuard(page) {
    await page.getByRole("button", { name: "Launch" }).waitFor();
    await page.clock.runFor(64);
    assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await page.keyboard.press("2");
    await page.clock.runFor(48);
    assert.equal(
        await page.locator('button[aria-pressed="true"]').innerText(),
        "Rail",
    );

    // The first two drones line up diagonally from the ship, even on a scaled canvas.
    const box = await page.locator("canvas").boundingBox();
    await page.mouse.click(box.x + box.width * 0.83, box.y + box.height * 0.19);
    await page.clock.runFor(96);
    assert.equal(await page.locator(".score").textContent(), "0200");
    await page.keyboard.press("p");
    await page.clock.runFor(1200);
    assert.equal(await page.locator(".launch").textContent(), "Resume");
    assert.equal(await page.locator(".time").textContent(), "30s");
    await page.keyboard.down("Space");
    await page.clock.runFor(1350);
    await page.keyboard.up("Space");
    assert.equal(await page.locator(".score").textContent(), "0400");
    assert.equal(await page.locator(".time").textContent(), "29s");
    console.log(
        "Checked Orbit Guard aiming, pause and auto-fire at phone width.",
    );
}

async function checkOrbitGuardKeyboard(page) {
    const canvas = page.locator("canvas");
    const launch = page.locator(".launch");
    const music = page.getByRole("slider", { name: "Music volume" });
    const focused = (locator) =>
        locator.evaluate((el) => el === document.activeElement);
    await launch.waitFor();
    await page.clock.runFor(64);

    // Reach Launch by keyboard. Space must fire rather than click Pause on release.
    await page.getByRole("button", { name: "Burst" }).focus();
    await page.keyboard.press("Tab");
    assert.ok(await focused(launch));
    await page.keyboard.press("Enter");
    await page.keyboard.down("Space");
    await page.clock.runFor(200);
    await page.keyboard.up("Space");
    await page.clock.runFor(64);
    assert.equal(await launch.textContent(), "Pause");
    assert.equal(await page.locator(".score").textContent(), "0200");

    // A mouse adjustment should leave movement and weapon keys available.
    const slider = await music.boundingBox();
    await page.mouse.click(
        slider.x + slider.width / 2,
        slider.y + slider.height / 2,
    );
    await page.keyboard.press("2");
    const cockpit = await pixel(canvas, 360, 195);
    // The ship turns as it tracks enemies, and each input can straddle a
    // physics step. Look for the cockpit near the expected position.
    async function checkShipAt(x) {
        const row = await canvas.evaluate(
            (el, x) =>
                Array.from(
                    el.getContext("2d").getImageData(x - 12, 195, 25, 1).data,
                ),
            x,
        );
        assert.ok(
            row.some(
                (_, i) =>
                    i % 4 === 0 && cockpit.every((v, c) => row[i + c] === v),
            ),
            `Expected the ship near x = ${x}`,
        );
    }
    await page.keyboard.down("d");
    await page.clock.runFor(250);
    await music.focus();
    await page.keyboard.up("d");
    assert.equal(
        await page.locator('[aria-pressed="true"]').innerText(),
        "Rail",
    );
    await checkShipAt(406);

    // Keyboard adjustments keep their native arrow keys. Escape returns to the game.
    const volume = Number(await music.inputValue());
    await page.keyboard.press("ArrowRight");
    assert.equal(Number(await music.inputValue()), volume + 1);
    assert.ok(await focused(music));
    await page.keyboard.press("Escape");
    await page.clock.runFor(300);
    assert.ok(await focused(canvas));
    assert.equal(await launch.textContent(), "Pause");
    await checkShipAt(406);
    assert.equal(await page.locator(".score").textContent(), "0200");

    // At 185 px/s a quarter second moves the ship about 46 pixels. Hold
    // ArrowLeft throughout a reversal and a pause, without pressing it again.
    await page.keyboard.down("ArrowLeft");
    await page.clock.runFor(250);
    await checkShipAt(360);
    await page.keyboard.down("d");
    await page.clock.runFor(250);
    await checkShipAt(406);
    await page.keyboard.up("d");
    await page.keyboard.press("p");
    await page.clock.runFor(120);
    assert.equal(await launch.textContent(), "Resume");
    await checkShipAt(406);
    await page.keyboard.press("p");
    await page.clock.runFor(266);
    await page.keyboard.up("ArrowLeft");
    await checkShipAt(360);
    console.log(
        "Checked Orbit Guard keyboard play, focus, reversals and held movement across pause.",
    );
}

// The playground's navigation can leave a short frame on a phone.
async function checkShortBoard(page) {
    const size = page.viewportSize();
    await page.setViewportSize({ width: 375, height: 255 });
    const fits = await page.evaluate(() => {
        const root = document.documentElement;
        return (
            root.scrollWidth <= innerWidth && root.scrollHeight <= innerHeight
        );
    });
    assert.ok(fits, "The game should fit in the playground without scrolling");
    const hint = page.locator(".Snake small");
    if (await hint.isVisible()) {
        const play = await page.locator(".menu button").boundingBox();
        assert.ok(play.y + play.height <= (await hint.boundingBox()).y);
    }
    await page.setViewportSize(size);
}

async function checkSnake(page) {
    const board = page.locator("canvas");
    const title = page.getByRole("heading");
    const time = page.locator("time");
    await board.waitFor();
    await checkShortBoard(page);
    const box = await board.boundingBox();
    assert.ok(box.width <= page.viewportSize().width);
    await page.clock.runFor(3000);
    assert.equal(await title.textContent(), "Snake");
    await page.keyboard.press("Space");
    await page.clock.runFor(900);
    assert.equal(await page.locator(".length").textContent(), "5");
    await page.clock.runFor(300);
    await page.keyboard.press("p");
    await page.clock.runFor(48);
    await page.keyboard.press("ArrowUp");
    await page.clock.runFor(5000);
    assert.equal(await time.textContent(), "0:01");
    await page.getByRole("button", { name: "Resume" }).click();
    // The existing player gesture ends after the wall collision.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
    await page.clock.runFor(1000);
    assert.equal(await title.textContent(), "Game over");
    await page.mouse.up();
    await page.clock.runFor(64);
    assert.equal(
        await title.count(),
        1,
        "Releasing a drag from the previous round must not start another",
    );
    assert.match(await page.locator(".menu [role=status]").innerText(), /0:01/);

    // On the next run, swipe up and then steer left with the D-pad.
    const { press } = await virtualGamepad(page);
    await press("A");
    assert.equal(await time.textContent(), "0:00");
    const { x, y, width } = await board.boundingBox();
    await page.mouse.move(x + width / 2, y + width / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2, y + width / 4);
    await page.mouse.up();
    await page.clock.runFor(240);
    const head = () =>
        board.evaluate((canvas) => {
            const { data } = canvas
                .getContext("2d")
                .getImageData(0, 0, canvas.width, canvas.height);
            const size = canvas.width / 25;
            for (let row = 0; row < 25; row++) {
                for (let col = 0; col < 25; col++) {
                    const x = size * (col + 0.5);
                    const y = size * (row + 0.5);
                    const i = (y * canvas.width + x) * 4;
                    if (
                        data[i] === 211 &&
                        data[i + 1] === 255 &&
                        data[i + 2] === 101
                    )
                        return [col, row];
                }
            }
            throw new Error("Missing snake head");
        });
    const [col, row] = await head();
    assert.ok(row < 12);
    await press("Left");
    await page.clock.runFor(120);
    const [left, up] = await head();
    assert.ok(left < col);
    assert.equal(up, row);
    await press("Start");
    const paused = await head();
    await page.clock.runFor(2000);
    assert.deepEqual(await head(), paused);
    await press("Start");
    await page.clock.runFor(1000);
    await board.click();
    await page.clock.runFor(200);
    assert.equal(await page.locator(".length").textContent(), "4");
    console.log("Checked Snake's clock, pause, swipe, gamepad and restart.");
}

// WebKit can assign different pointer IDs to the touch and its resulting click.
async function checkSnakeTouch(url) {
    const phone = await webkit.launch();
    try {
        const page = await phone.newPage({
            viewport: { width: 375, height: 667 },
            hasTouch: true,
            isMobile: true,
        });
        await page.addInitScript(() => {
            navigator.getGamepads = () => [];
        });
        await page.clock.install({ time: new Date(0) });
        await page.clock.pauseAt(new Date(1000));
        await page.goto(url);
        await page.locator("canvas").tap();
        await page.clock.runFor(100);
        assert.equal(await page.locator(".length").count(), 1);
        await page.clock.runFor(2000);
        await page.getByRole("button", { name: "Play again" }).tap();
        await page.clock.runFor(100);
        assert.equal(await page.locator(".length").textContent(), "4");
        console.log(
            "Checked tapping the Snake board and Play again in WebKit.",
        );
    } finally {
        await phone.close();
    }
}

async function check2048(page) {
    const board = page.locator("canvas");
    await board.waitFor();
    await checkShortBoard(page);
    const box = await board.boundingBox();
    assert.ok(box.width <= page.viewportSize().width);

    // Sample the corner of each cell, clear of the numbers.
    const tiles = async () => {
        await page.clock.runFor(650);
        return board.evaluate((canvas) => {
            const ctx = canvas.getContext("2d");
            const occupied = [];
            for (let row = 0; row < 4; row++) {
                for (let col = 0; col < 4; col++) {
                    const x = 73 + col * 70;
                    const y = 73 + row * 70;
                    const [red] = ctx.getImageData(x, y, 1, 1).data;
                    if (red !== 225) occupied.push([col, row, red]); // empty cell is #e1e8ee
                }
            }
            return occupied;
        });
    };
    const initial = await tiles();
    assert.equal(initial.length, 1);
    const [[col, row]] = initial;
    const right = col === 0;
    const x = (fraction) => box.x + box.width * fraction;
    const y = box.y + box.height / 2;
    await page.mouse.click(x(0.5), y);
    assert.deepEqual(await tiles(), initial, "A tap doesn't spawn a block");
    await page.mouse.move(x(right ? 0.25 : 0.75), y);
    await page.mouse.down();
    await page.mouse.move(x(right ? 0.75 : 0.25), y);
    await page.mouse.up();
    const after = await tiles();
    assert.equal(after.length, 2);
    assert.ok(after.some(([c, r]) => c === (right ? 3 : 0) && r === row));
    // A new block in the top row could pin the first one against that edge.
    const fromTop = after.some(([, r]) => r === 0);
    await page.keyboard.press(fromTop ? "ArrowDown" : "ArrowUp");
    const keyboard = await tiles();
    assert.notDeepEqual(keyboard, after);
    const { set } = await virtualGamepad(page);
    const direction = keyboard.some(([c]) => c === 3) ? "Left" : "Right";
    await set(direction, true);
    assert.deepEqual(await tiles(), keyboard);
    await page.evaluate(() => (globalThis.pad.connected = false));
    assert.deepEqual(
        await tiles(),
        keyboard,
        "A disconnect leaves the board alone",
    );
    await page.evaluate(() => (globalThis.pad.connected = true));
    await page.clock.runFor(48); // read the held direction again
    await set(direction, false);
    assert.notDeepEqual(await tiles(), keyboard);
    console.log(
        "Checked taps, swipes, arrow keys, D-pad releases and controller disconnects in 2048.",
    );
}

async function checkMinesweeper(page) {
    const board = page.locator("canvas");
    const scores = page.getByRole("button", { name: "Highscore" });
    await scores.waitFor();
    const image = async () => {
        await scores.hover(); // leave the board so no square is highlighted
        await page.clock.runFor(50);
        return board.evaluate((canvas) => canvas.toDataURL());
    };
    const hidden = await image();
    const position = { x: 15, y: 15 };
    await board.hover({ position });
    await scores.click();
    await page.getByRole("button", { name: "Close" }).click();
    assert.ok((await image()) === hidden, "Closing scores changed the board");

    const mark = () => board.click({ position, button: "right" });
    await mark();
    const question = await image();
    assert.ok(question !== hidden, "Expected a question mark");
    await mark();
    const flag = await image();
    assert.ok(flag !== question && flag !== hidden, "Expected a flag");
    await board.click({ position });
    assert.ok((await image()) === flag, "A left click removed the flag");
    await mark();
    assert.ok((await image()) === hidden, "Expected a hidden square again");

    const mode = page.getByRole("switch", { name: "Flag mode" });
    await mode.click();
    await board.click({ position });
    assert.ok((await image()) === flag, "Flag mode should mark in one click");
    await board.click({ position });
    assert.ok((await image()) === hidden, "A second click clears the flag");
    for (const name of ["intermediate", "advanced"]) {
        await page.getByRole("button", { name }).click();
        assert.equal(await mode.getAttribute("aria-checked"), "false");
        assert.ok(
            await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        );
    }

    // Pick mines from the end of the list, leaving a blank area in the top left.
    await page.getByRole("button", { name: "beginner" }).evaluate((button) => {
        const random = Math.random;
        try {
            Math.random = () => 0.999;
            button.click();
        } finally {
            Math.random = random;
        }
    });
    const corner = async () => {
        await scores.hover();
        await page.clock.runFor(50);
        return board.evaluate((canvas) => {
            const ctx = canvas.getContext("2d");
            return [0, 60].map((x) =>
                ctx.getImageData(x, 0, 30, 30).data.join(),
            );
        });
    };
    await mark();
    await mark();
    const [marked, covered] = await corner();
    await board.click({ position: { x: 45, y: 15 } });
    const [left, right] = await corner();
    assert.ok(
        left === marked && right !== covered,
        "Opening a blank must skip the flag and open its other neighbor",
    );
    console.log(
        "Checked the Minesweeper dialog, hover, flags and board sizes.",
    );
}

// Safari and Firefox leave the message out of the stack.
async function checkLog(page) {
    const text = await page.evaluate(() => {
        const error = new Error("The reason");
        error.stack = Array(50).fill("somewhere@example.js:1:1").join("\n");
        console.error(error);
        const log = document.querySelector(".ExampleLog-messages");
        const { top, bottom } = log.getBoundingClientRect();
        const start = log.lastChild.getBoundingClientRect().top;
        return start >= top && start < bottom ? log.innerText : "out of view";
    });
    assert.match(text, /The reason\s+somewhere@example/);
    console.log("Checked that the log starts with the reason of an error.");
}

async function checkEchoWoods(page) {
    const canvas = page.locator("canvas");
    const title = page.locator(".EchoWoods header strong");
    const hold = async (key, time, wait) => {
        await page.keyboard.down(key);
        await page.clock.runFor(time);
        await page.keyboard.up(key);
        await page.clock.runFor(wait);
    };
    // The echo is the only thing that's this blue.
    const countEcho = () =>
        canvas.evaluate((el) => {
            const { data } = el
                .getContext("2d")
                .getImageData(0, 0, el.width, el.height);
            let count = 0;
            for (let i = 0; i < data.length; i += 4)
                if (data[i] < 90 && data[i + 2] > 130) count++;
            return count;
        });
    await page.getByRole("button", { name: "Room 2" }).click();
    await page.clock.runFor(100);
    assert.equal(await title.innerText(), "Hold");
    assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await hold("d", 833, 500); // onto the plate that opens the door
    assert.equal(await countEcho(), 0);
    await hold("r", 700, 100);
    assert.ok((await countEcho()) > 100, "Expected an echo after the rewind");
    await hold("d", 3700, 100); // through the door that the echo keeps open
    assert.equal(await title.innerText(), "Step up");
    console.log("Checked the rewind and the echo of Echo Woods.");
}

// On a phone, held upright and sideways, the game and its buttons fit on the screen. Only Chromium can move a finger
// from a script.
async function checkEchoWoodsTouch(browser, base) {
    const context = await browser.newContext({
        viewport: { width: 375, height: 667 },
        hasTouch: true,
        isMobile: true,
    });
    const page = await context.newPage();
    await page.clock.install({ time: new Date(0) });
    await page.goto(
        `${base}playground/examples/runner.html?module=/examples/echo_woods/echo_woods.ts`,
    );
    const canvas = page.locator("canvas");
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Room 5").waitFor();
    await page.clock.pauseAt(new Date(60000));
    const center = async (locator) => {
        const { x, y, width, height } = await locator.boundingBox();
        return { x: x + width / 2, y: y + height / 2 };
    };
    // The player is the only thing that's this light.
    const findPlayer = () =>
        canvas.evaluate((el) => {
            const { data } = el
                .getContext("2d")
                .getImageData(0, 0, el.width, el.height);
            const found = [];
            for (let i = 0; i < data.length; i += 4)
                if (data[i] > 230 && data[i + 1] > 220 && data[i + 2] > 190)
                    found.push((i / 4) % el.width);
            return found.reduce((sum, x) => sum + x, 0) / found.length;
        });
    const cdp = await context.newCDPSession(page);
    const touch = async (type, ...touchPoints) => {
        await cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
        await page.clock.runFor(200);
        return findPlayer();
    };
    for (const [width, height] of [
        [375, 667],
        [667, 375],
        [568, 320],
    ]) {
        await page.setViewportSize({ width, height });
        await button("Room 2").tap();
        await page.clock.runFor(100);
        for (const locator of [
            canvas,
            ...["Left", "Right", "Rewind", "Drop", "Jump"].map(button),
        ]) {
            const box = await locator.boundingBox();
            assert.ok(
                box.x >= 0 &&
                    box.y >= 0 &&
                    box.x + box.width <= width + 0.5 &&
                    box.y + box.height <= height + 0.5,
                `${JSON.stringify(box)} doesn't fit in ${width} x ${height}`,
            );
        }
        const start = await findPlayer();
        const right = await touch("touchStart", await center(button("Right")));
        assert.ok(right > start + 20, "Expected to walk to the right");
        const left = await touch("touchMove", await center(button("Left")));
        assert.ok(left < right - 10, "Expected to turn when the thumb slides");
        const end = await touch("touchEnd");
        await page.clock.runFor(200);
        assert.equal(await findPlayer(), end);
    }
    await context.close();
    console.log("Checked the touch buttons of Echo Woods on a phone.");
}

async function checkCulling(page) {
    const canvas = page.locator("canvas");
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Pause").waitFor();
    const frame = () => canvas.evaluate((el) => el.toDataURL());
    await page.clock.runFor(32);
    const start = await frame();
    for (let i = 0; i < 12; i++) {
        await page.clock.runFor(112);
        const counts = await page
            .locator(".Culling-label span:last-child")
            .allTextContents();
        assert.equal(counts[1], "45 / 45 drawn");
        const drawn = Number.parseInt(counts[0], 10);
        assert.ok(drawn > 0 && drawn < 45);
        // The same shapes should reach the edges in both halves. Allow for subpixel antialiasing.
        const difference = await canvas.evaluate((el) => {
            const { width, height } = el;
            const { data } = el
                .getContext("2d")
                .getImageData(0, 0, width, height);
            const half = data.length / 2;
            let delta = 0;
            for (let i = 3; i < half; i += 4)
                delta += Math.abs(data[i] - data[i + half]);
            return delta / 255;
        });
        assert.ok(difference < 16, `Culling changed ${difference} pixels`);
    }
    await button("Pause").press("Enter");
    const paused = await frame();
    assert.ok(paused !== start);
    await page.clock.runFor(480);
    assert.ok((await frame()) === paused);
    await button("Restart").press("Enter");
    await page.clock.runFor(32);
    assert.ok((await frame()) === start);
    await button("Slow motion").press("Enter");
    await button("Resume").press("Enter");
    await page.clock.runFor(480);
    assert.ok((await frame()) === start);
    await page.clock.runFor(800);
    assert.ok((await frame()) !== start);
    console.log(
        "Checked camera culling, matched views, slow motion, pause and restart.",
    );
}

async function checkIronClash(page) {
    const press = async (key) => {
        await page.keyboard.press(key);
        await page.clock.runFor(48);
    };
    await page.locator("#select").waitFor();
    const option = (name) =>
        page
            .getByRole("dialog")
            .getByRole("button", { name, exact: true })
            .press("Enter");
    await press("m");
    await press("5");
    assert.equal(await page.locator("#level").textContent(), "CPU · Master");
    await press("4");
    assert.equal(await page.locator("#level").textContent(), "CPU · Hard");
    assert.ok(await page.locator("#select").isVisible());
    await press("t");
    assert.equal(
        await page.locator("#timed").getAttribute("aria-pressed"),
        "true",
    );
    await press("t");
    await option("Idle");
    await option("Back");
    await press("2");
    assert.equal(await page.locator("#player b").textContent(), "Lian");
    assert.equal(await page.locator("#cpu b").textContent(), "Kael");
    await page.clock.runFor(1200);
    const timer = page.locator("#time");
    assert.equal(await timer.innerText(), "∞");
    assert.equal(await page.locator("#level").textContent(), "CPU · Idle");
    await press("/");
    assert.ok(await page.locator("#guide").isVisible());
    assert.ok(
        await page
            .locator("#guide")
            .innerText()
            .then((text) => text.includes("Leg sweep")),
    );
    await option("Settings");
    assert.ok(await page.locator("#options").isVisible());
    await press("m");

    await page.keyboard.down("d");
    await page.clock.runFor(1000);
    await page.keyboard.up("d");
    await page.keyboard.down("ArrowDown");
    await press("k");
    await page.keyboard.up("ArrowDown");
    const health = page.locator("#cpu progress");
    await page.clock.runFor(1000);
    assert.equal(await health.getAttribute("value"), "88");
    await press("l");
    await page.clock.runFor(600);
    assert.equal(await health.getAttribute("value"), "68");
    // Rewind to before the special, then freeze and step through a kick.
    const tape = page.locator("#tape");
    await page.keyboard.down("z");
    await page.clock.runFor(500);
    assert.match(await tape.innerText(), /Rewind/);
    await page.keyboard.up("z");
    await page.clock.runFor(32);
    assert.equal(await health.getAttribute("value"), "88");
    assert.ok(await tape.isHidden());
    await page.clock.runFor(500); // Finish the sweep that came before it.
    await press("f");
    await press("k");
    for (let i = 0; i < 3; i++) await press(".");
    assert.match(await tape.innerText(), /Lian: kick windup 2\/18/);
    await press(",");
    assert.match(await tape.innerText(), /Lian: kick windup 1\/18/);
    await press("f");
    const call = page.locator("#call");
    const knockOut = async () => {
        for (let i = 0; i < 12 && (await call.innerText()) !== "K.O."; i++) {
            await press("l");
            await page.clock.runFor(650);
        }
        assert.equal(await health.getAttribute("value"), "0");
    };
    // Rewinding after a knockout first lifts the loser up, then goes back into the fight.
    await knockOut();
    await page.keyboard.down("z");
    await page.clock.runFor(150);
    assert.match(await tape.innerText(), /Rewind/);
    assert.equal(await health.getAttribute("value"), "0");
    await page.clock.runFor(1000);
    assert.notEqual(await health.getAttribute("value"), "0");
    await page.keyboard.up("z");
    await page.clock.runFor(1000);
    assert.ok(await tape.isHidden());
    // A knockout rewinds, repeats the last attack in slow motion and moves on.
    await knockOut();
    const seen = [];
    for (let i = 0; i < 40; i++) {
        await page.clock.runFor(250);
        const label = (await tape.isVisible())
            ? (await tape.innerText()).match(/Rewind|Replay/)[0]
            : null;
        if (label && seen.at(-1) !== label) seen.push(label);
        if (seen.length === 2 && !label) break;
    }
    assert.deepEqual(seen, ["Rewind", "Replay"]);
    assert.equal(await health.getAttribute("value"), "100");
    await press("r");
    assert.equal(await health.getAttribute("value"), "100");
    // The list of key presses goes back in time too.
    const presses = page.locator("#presses");
    const lines = async () =>
        (await presses.locator("li:visible").allInnerTexts()).map((line) =>
            line
                .replace(/\uFE0E/g, "")
                .split(/\s+/)
                .slice(1)
                .join(" "),
        );
    assert.ok(await presses.isHidden());
    await press("i");
    await press("k");
    await page.keyboard.down("w");
    await page.clock.runFor(300);
    await page.keyboard.up("w");
    await page.clock.runFor(32);
    assert.deepEqual(await lines(), ["↑", "Kick"]);
    await page.keyboard.down("z");
    await page.clock.runFor(1000);
    await page.keyboard.up("z");
    assert.deepEqual(await lines(), []);
    await press("i");
    assert.ok(await presses.isHidden());
    await press("h");
    assert.equal(
        await page.locator("#boxes").getAttribute("aria-pressed"),
        "true",
    );
    await press("p");
    await page.locator("#boxes").press("Enter");
    assert.equal(
        await page.locator("#boxes").getAttribute("aria-pressed"),
        "false",
    );
    await option("Hard");
    await page.locator("#timed").press("Enter");
    const pausedAt = await timer.innerText();
    assert.equal(pausedAt, "60");
    await page.clock.runFor(1200);
    assert.equal(await timer.innerText(), pausedAt);
    await press("p");
    await page.clock.runFor(1200);
    assert.ok(Number(await timer.innerText()) < Number(pausedAt));
    await press("r");
    assert.equal(await timer.innerText(), "60");
    await press("Escape");
    await page.getByRole("button", { name: "Change fighter" }).press("Enter");
    await press("1");
    assert.equal(await page.locator("#player b").textContent(), "Kael");
    assert.equal(await page.locator("#level").textContent(), "CPU · Hard");
    assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    console.log(
        "Checked Iron Clash moves, training shortcuts, help, fighter selection, pause and reset.",
    );
}

async function checkIronClashRewind(page) {
    const press = async (key) => {
        await page.keyboard.press(key);
        await page.clock.runFor(48);
    };
    await page.locator("#select").waitFor();
    await press("m");
    await press("t"); // Start a timed round on Normal.
    await press("m");
    await press("1");
    await page.clock.runFor(1100);
    await press("m");
    await press("1"); // Switch to Idle with no time limit.
    await press("t");
    await press("m");
    await page.clock.runFor(200);

    const level = page.locator("#level");
    const time = page.locator("#time");
    await page.keyboard.down("z");
    await page.clock.runFor(1000);
    assert.equal(await level.textContent(), "CPU · Normal");
    assert.equal(await time.textContent(), "60");
    await page.keyboard.up("z");
    await page.clock.runFor(3300);
    assert.equal(await level.textContent(), "CPU · Idle");
    assert.equal(await time.textContent(), "∞");
    assert.equal(
        await page.locator("#player progress").getAttribute("value"),
        "100",
    );
    console.log("Checked recorded and live training settings across a rewind.");
}

// Play with a gamepad that only exists in the page.
async function virtualGamepad(page) {
    await page.evaluate(() => {
        globalThis.vibrations = 0;
        globalThis.pad = {
            index: 0,
            connected: true,
            mapping: "standard",
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
            vibrationActuator: {
                playEffect: async () => globalThis.vibrations++,
            },
        };
        navigator.getGamepads = () => [globalThis.pad];
    });
    // By their place in the standard layout.
    const layout = {
        ...{ A: 0, B: 1, X: 2, LB: 4, Back: 8, Start: 9 },
        ...{ Up: 12, Down: 13, Left: 14, Right: 15 },
    };
    const set = (name, pressed) =>
        page.evaluate(
            ([index, pressed]) => {
                globalThis.pad.buttons[index].pressed = pressed;
            },
            [layout[name], pressed],
        );
    const press = async (name) => {
        await set(name, true);
        await page.clock.runFor(48);
        await set(name, false);
        await page.clock.runFor(48);
    };
    return { set, press };
}

async function checkIronClashGamepad(page) {
    await page.locator("#select").waitFor();
    const { set, press } = await virtualGamepad(page);
    const focused = () =>
        page.evaluate(() =>
            document.activeElement === document.body
                ? "nothing"
                : document.activeElement.textContent.trim(),
        );
    const ring = () =>
        page.evaluate(
            () => getComputedStyle(document.activeElement).boxShadow !== "none",
        );
    const level = page.locator("#level");
    const menu = page.locator("#menu");

    await press("A");
    assert.match(await focused(), /Kael/);
    await press("Right");
    assert.match(await focused(), /Lian/);
    await press("Right");
    assert.match(await focused(), /Lian/);
    await press("A");
    assert.equal(await page.locator("#player b").textContent(), "Lian");
    // The buttons in the page are named after the device in use.
    const punch = page.getByRole("button", { name: "Punch" }).locator("kbd");
    assert.equal(await punch.innerText(), "X");

    await press("Start");
    assert.equal(await focused(), "Resume");
    assert.ok(await ring());
    for (let i = 0; i < 3; i++) await press("Up");
    for (let i = 0; i < 4; i++) await press("Left");
    assert.match(await focused(), /^Idle/);
    await press("A");
    assert.equal(await level.textContent(), "CPU · Idle");
    // Walk past every button of the menu.
    const walk = [
        ...["Right Easy", "Right Normal", "Right Hard", "Right Master"],
        ...["Down Show key", "Left Show hit", "Left Show hit", "Down Timed"],
        ...["Down Resume", "Right Reset", "Right Change", "Up Show key"],
        ...["Up Hard"],
        ...["Up Help", "Left Settings", "Up Settings", "Down Easy"],
    ];
    for (const stop of walk) {
        const [way, ...name] = stop.split(" ");
        await press(way);
        assert.ok((await focused()).startsWith(name.join(" ")), stop);
    }
    await press("B");
    assert.ok(await menu.isHidden());

    // Walk up to the CPU with the stick, and sweep.
    await page.clock.runFor(600);
    await page.evaluate(() => {
        globalThis.pad.axes[0] = 0.9;
    });
    await page.clock.runFor(1000);
    await page.evaluate(() => {
        globalThis.pad.axes[0] = 0;
    });
    await set("Down", true);
    await press("A");
    await set("Down", false);
    await page.clock.runFor(1000);
    const health = page.locator("#cpu progress");
    assert.equal(await health.getAttribute("value"), "88");
    assert.equal(await page.evaluate(() => globalThis.vibrations), 1);
    await set("LB", true);
    await page.clock.runFor(700);
    assert.match(await page.locator("#tape").innerText(), /Rewind/);
    await set("LB", false);
    await page.clock.runFor(48);
    assert.equal(await health.getAttribute("value"), "100");

    await press("Back");
    const guide = page.locator("#guide");
    assert.match(await guide.innerText(), /X Punch\s+A Kick/);
    assert.match(await guide.innerText(), /Hold LB/);
    await press("Back");
    await press("B");
    // The fight waits for a gamepad that ran out of battery.
    await page.evaluate(() => {
        navigator.getGamepads = () => [null];
        window.dispatchEvent(new Event("gamepaddisconnected"));
    });
    assert.ok(await menu.isVisible());
    await page.keyboard.press("m");
    await page.clock.runFor(48);
    assert.ok(await menu.isHidden());
    assert.equal(await punch.innerText(), "J");
    console.log(
        "Checked Iron Clash with a gamepad: menus, moves, rewind, vibration and its button names.",
    );
}

// Two players on one keyboard, and then with the gamepads that join.
async function checkIronClashVersus(page) {
    await page.locator("#select").waitFor();
    await page.evaluate(() => {
        globalThis.pads = [0, 1, 2].map((index) => ({
            index,
            connected: true,
            mapping: "standard",
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
            vibrations: 0,
            vibrationActuator: {
                async playEffect() {
                    globalThis.pads[index].vibrations++;
                },
            },
        }));
        navigator.getGamepads = () => globalThis.pads;
    });
    const wait = (ms) => page.clock.runFor(ms);
    const press = async (key) => {
        await page.keyboard.press(key);
        await wait(48);
    };
    const hold = async (keys, ms) => {
        for (const key of keys) await page.keyboard.down(key);
        await wait(ms);
        for (const key of keys) await page.keyboard.up(key);
    };
    const X = 2;
    const pressPad = async (pad, button) => {
        for (const pressed of [true, false]) {
            await page.evaluate(
                ([pad, button, pressed]) => {
                    globalThis.pads[pad].buttons[button].pressed = pressed;
                },
                [pad, button, pressed],
            );
            await wait(48);
        }
    };
    const healths = async () => [
        Number(await page.locator("#player progress").getAttribute("value")),
        Number(await page.locator("#cpu progress").getAttribute("value")),
    ];
    const menu = page.locator("#menu");
    const punch = (player) =>
        page
            .getByRole("button", { name: `Player ${player}: Punch` })
            .locator("kbd");
    // How much health each player loses.
    const damage = async (attack) => {
        await hold(["d", "ArrowLeft"], 400);
        const before = await healths();
        await attack();
        await wait(700);
        const after = await healths();
        return before.map((health, i) => health - after[i]);
    };

    await press("v");
    assert.match(await page.locator("#mode").innerText(), /Player 1/i);
    await press("1");
    assert.equal(await page.locator("#you").textContent(), "Player 1");
    assert.equal(await page.locator("#level").textContent(), "Player 2");
    assert.ok(await page.locator("#rewind").isHidden());
    await wait(1200);
    await hold(["d", "ArrowLeft"], 600);
    assert.deepEqual(await damage(() => press("f")), [0, 7]);
    assert.deepEqual(await damage(() => press(",")), [9, 0]);
    // These shortcuts are too close to the players' keys (the last one is an attack here).
    for (const key of ["r", "m", "t", "/"]) await press(key);
    assert.ok(await menu.isHidden());
    await wait(900);
    assert.ok((await healths())[0] < 100);
    await press("Escape");
    assert.equal(await page.locator("#result").textContent(), "Paused");
    assert.ok(await page.locator("#difficulty").isHidden());
    await press("Escape");

    // The first player uses the keyboard, so the first gamepad is for the second one. There's no place for a third one.
    assert.equal(await punch(2).textContent(), ",");
    await pressPad(1, X);
    assert.equal(await punch(2).textContent(), "X");
    assert.equal(await punch(1).textContent(), "F");
    await pressPad(0, X);
    assert.equal(await punch(1).textContent(), "X");
    await pressPad(2, X);
    await press("Escape");
    await press("r");
    await wait(1200);
    await hold(["d", "ArrowLeft"], 600);
    assert.deepEqual(await damage(() => pressPad(2, X)), [0, 0]);
    assert.deepEqual(await damage(() => pressPad(0, X)), [0, 7]);
    assert.deepEqual(await damage(() => pressPad(1, X)), [9, 0]);
    assert.deepEqual(
        await page.evaluate(() =>
            globalThis.pads.map((pad) => pad.vibrations > 0),
        ),
        [true, true, false],
    );

    const call = page.locator("#call");
    for (let i = 0; i < 60 && (await menu.isHidden()); i++) {
        // An attack also skips the replay of a knockout.
        if ((await call.innerText()) === "K.O.") await wait(900);
        await hold(["ArrowLeft"], 200);
        await press("/");
        await wait(700);
    }
    assert.equal(await page.locator("#result").textContent(), "Player 2 wins!");
    await press("Enter");
    assert.deepEqual(await healths(), [100, 100]);
    await press("Escape");
    await page.getByRole("button", { name: "Change fighter" }).press("Enter");
    // Back to one player, against the CPU.
    await press("v");
    assert.match(await page.locator("#mode").innerText(), /Training/i);
    await press("2");
    assert.match(await page.locator("#level").textContent(), /^CPU/);
    console.log(
        "Checked Iron Clash with two players: on one keyboard, joining with gamepads, and a whole match.",
    );
}

// Two browsers that connect with the invite and the answer, in real time.
async function checkIronClashOnline(browser, base) {
    const open = async (address) => {
        const context = await browser.newContext({
            // Otherwise Chromium hides its local address, which not every network can handle. Firefox doesn't know
            // these permissions.
            permissions: engine === chromium ? ["camera", "microphone"] : [],
        });
        await context.addInitScript(() => {
            navigator.getGamepads = () => [];
            // Both are on this computer, so don't ask a public server for its address.
            const Connection = globalThis.RTCPeerConnection;
            globalThis.RTCPeerConnection = class extends Connection {
                constructor() {
                    super();
                }
            };
        });
        const page = await context.newPage();
        page.on("pageerror", (error) => {
            throw error;
        });
        await page.goto(address);
        await page.locator("#select").waitFor();
        return page;
    };
    const host = await open(
        base +
            "playground/examples/runner.html?module=/examples/iron_clash/iron_clash.ts",
    );
    // On CI it always has to connect, as nobody would notice that it's skipped.
    if (!process.env.CI && !(await host.evaluate(canConnect))) {
        await host.context().close();
        console.warn(
            `Skipped Iron Clash online: ${engine.name()} can't connect to itself on this computer. Is a VPN on?`,
        );
        return;
    }
    await host.keyboard.press("o");
    await host.getByRole("button", { name: "Invite a friend" }).click();
    const invite = host.getByLabel("Send this link to your friend");
    await invite.waitFor();
    const guest = await open(await invite.inputValue());
    const answer = guest.getByLabel("Send this answer back");
    await answer.waitFor();
    await host.getByLabel("Paste the answer").fill(await answer.inputValue());
    await host.getByRole("button", { name: "Connect" }).click();
    const players = [host, guest];
    for (const page of players)
        await page.getByRole("button", { name: "Leave online" }).waitFor();

    // Whoever chooses gets that fighter. The host is on the left.
    await guest.keyboard.press("2");
    for (const page of players) {
        await page.locator("#hud").waitFor();
        assert.equal(await page.locator("#player b").textContent(), "Kael");
    }
    assert.equal(await host.locator("#you").textContent(), "You");
    assert.equal(await guest.locator("#level").textContent(), "You");

    // They walk to each other, and the guest kicks. Both see the same damage, in the page of each of them.
    await host.keyboard.down("d");
    await guest.keyboard.down("a");
    const health = (page) =>
        page.locator("#player progress").getAttribute("value");
    for (let i = 0; i < 40 && (await health(guest)) === "100"; i++)
        await guest.keyboard.press("k", { delay: 100 });
    await host.keyboard.up("d");
    await guest.keyboard.up("a");
    await guest.waitForTimeout(1000);
    assert.notEqual(await health(guest), "100");
    assert.equal(await health(host), await health(guest));

    await guest.keyboard.press("m");
    await guest.getByRole("button", { name: "Leave", exact: true }).click();
    await host.getByRole("heading", { name: "Friend left" }).waitFor();
    for (const page of players) await page.context().close();
    console.log(
        "Checked Iron Clash online: two browsers connected, fought and left.",
    );
}

// The canvas may be scaled by CSS. Sample its original drawing coordinates.
async function pixel(canvas, x, y) {
    return canvas.evaluate(
        (el, [x, y]) =>
            Array.from(el.getContext("2d").getImageData(x, y, 1, 1).data),
        [x, y],
    );
}

async function checkInteractiveExamples(page, run) {
    const canvas = page.locator("canvas");
    const reading = page.locator(".ExampleReading");
    const button = (name) => page.getByRole("button", { name, exact: true });
    const press = async (name) => {
        await button(name).press("Enter");
        await page.clock.runFor(64);
    };

    // Pause during contact in a corner. Both algorithms must report the
    // same hit, while the spatial partition only visits four cells.
    await run("collision_spatial_partition", "collision_spatial_partititon");
    await button("Pause").waitFor();
    await page.clock.runFor(270);
    await press("Pause");
    assert.match(await reading.innerText(), /checked 4 \/ 16 · Hits 1/);
    await press("CheckAll");
    assert.match(await reading.innerText(), /checked 16 \/ 16 · Hits 1/);
    await press("SpatialPartition");
    assert.match(await reading.innerText(), /checked 4 \/ 16 · Hits 1/);
    await press("Resume");
    await page.clock.runFor(1000);
    assert.match(await reading.innerText(), /checked 6 \/ 16/);

    await run("collision_detection2");
    await button("Rotate").waitFor();
    await page.clock.runFor(64);
    assert.ok(
        (await pixel(canvas, 200, 200))[3],
        "Player is visible before moving",
    );
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + 0.75 * box.width, box.y + box.height / 2);
    await page.keyboard.press("r");
    await page.keyboard.press("ArrowRight");
    await page.clock.runFor(64);
    assert.match(await reading.innerText(), /Overlap · 30° · Scale 1\.25 × 1/);
    await press("Reset");
    assert.match(await reading.innerText(), /Clear · 0° · Scale 1 × 1/);

    await run("sweep");
    await button("Pause").waitFor();
    await press("Pause");
    for (let i = 0; i < 5; i++) await press("Next step");
    assert.match(
        await reading.innerText(),
        /Step 5 \/ 14 · Overlap 1 · Sweep 2/,
    );
    await press("Resume");
    await page.clock.runFor(2500);
    assert.match(
        await reading.innerText(),
        /Step 14 \/ 14 · Overlap 3 · Sweep 5/,
    );
    await press("Replay");
    assert.match(
        await reading.innerText(),
        /Step 0 \/ 14 · Overlap 0 · Sweep 0/,
    );

    await run("mouse_move");
    await canvas.hover({ position: { x: 90, y: 90 } });
    await page.clock.runFor(80);
    const active = await pixel(canvas, 60, 90);
    await canvas.hover({ position: { x: 230, y: 90 } });
    await page.clock.runFor(80);
    assert.notDeepEqual(await pixel(canvas, 60, 90), active);
    const events = page.locator(".ExampleEvent");
    assert.match(await events.first().innerText(), /Red/);
    assert.match(await events.last().innerText(), /Blue/);

    await run("game_of_life", "main");
    await press("Step");
    assert.match(await reading.innerText(), /Generation 1 · 3 live cells/);
    assert.ok(
        (await pixel(canvas, 210, 190))[3],
        "The blinker turned vertical",
    );
    assert.equal((await pixel(canvas, 190, 210))[3], 0);
    await press("Glider");
    await press("Start");
    await page.clock.runFor(2000);
    await press("Pause");
    await page.clock.runFor(600);
    assert.match(await reading.innerText(), /Generation 4 · 5 live cells/);
    await press("Clear");
    assert.ok(await button("Start").isDisabled());
    const board = await canvas.boundingBox();
    await canvas.click({
        position: {
            x: (board.width * 210) / 400,
            y: (board.height * 210) / 400,
        },
    });
    await page.clock.runFor(64);
    assert.ok(
        (await pixel(canvas, 210, 210))[3],
        "Edit a cell on the scaled board",
    );
    await press("Start");
    await page.clock.runFor(500);
    assert.ok(await button("Start").isDisabled(), "Stop on extinction");
    await press("Blinker");
    assert.match(await reading.innerText(), /Generation 0 · 3 live cells/);
    console.log(
        "Checked spatial, transformed and swept collisions, hover events and Game of Life.",
    );
}

async function checkReplay(page, run) {
    for (const [name, x, y] of [
        ["bullets", 5, 7],
        ["clone", 30, 85],
        ["multiple_canvas", 16, 140],
    ]) {
        await run(name);
        const replay = page.getByRole("button", { name: "Replay" });
        await replay.waitFor();
        const layers = page.locator("canvas");
        if (name === "multiple_canvas") {
            assert.equal(await layers.count(), 2);
            assert.deepEqual(
                await layers.first().boundingBox(),
                await layers.last().boundingBox(),
            );
        }
        // The moving object leaves its starting area, then returns on Replay.
        for (let attempt = 0; attempt < 2; attempt++) {
            await page.clock.runFor(900);
            assert.equal((await pixel(layers.last(), x, y))[3], 0, name);
            await replay.press("Enter");
            await page.clock.runFor(48);
            assert.ok((await pixel(layers.last(), x, y))[3], name);
        }
        if (name === "clone") {
            await page.clock.runFor(1200);
            assert.equal(
                (await pixel(layers.last(), 380, 85))[3],
                0,
                "Canceled copies stayed gone",
            );
        }
    }
    console.log(
        "Checked repeated replay in Bullets, Clone and Multiple Canvas.",
    );
}

async function checkGrid(page) {
    const canvas = page.locator("canvas");
    await canvas.waitFor();
    await page.setViewportSize({ width: 600, height: 662 });
    await canvas.click({ position: { x: 150, y: 150 } });
    await page.clock.runFor(50);
    assert.equal(
        (await pixel(canvas, 150, 150))[2],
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
    await check();
    await page.keyboard.press("Escape");
    assert.equal(await blue.getAttribute("aria-pressed"), "true");
    await menu.getByRole("slider").press("End");
    await menu.getByRole("button", { name: /Next wave/ }).click();
    await check();
    console.log(
        `Checked gem merging and the menu at ${page.viewportSize().width}px.`,
    );
}
