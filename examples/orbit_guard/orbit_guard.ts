import { Game, exampleRenderer, runOnLoad } from "../shared";
import { HEIGHT, WIDTH, Round, weapons } from "./round";
import { Scene } from "./scene";
import { mixer } from "./mixer";
import "./orbit_guard.css";

runOnLoad(async () => {
    const panel = document.createElement("main");
    panel.className = "OrbitGuard";
    panel.innerHTML = `
        <header>
            <strong><i></i>Orbit Guard</strong>
            <span>Hull <b class="hull"></b></span>
            <span>Score <b class="score"></b></span>
            <span>Time <b class="time"></b></span>
        </header>
        <div class="space"></div>
        <nav aria-label="Weapons"></nav>
        <p role="status"></p>
        <footer>
          <label>Music <input type="range" value="22" aria-label="Music volume"></label>
          <label>Effects <input type="range" value="42" aria-label="Effects volume"></label>
        </footer>`;
    document.body.append(panel);
    const field = panel.querySelector<HTMLElement>(".space");
    const toolbar = panel.querySelector("nav");
    const status = panel.querySelector("p");
    if (!field || !toolbar || !status) return;
    await Game.Keyboard.loadLayout();
    await Game.init({
        container: field,
        width: WIDTH,
        height: HEIGHT,
        renderer: exampleRenderer,
        label: "Defend the ship for 30 seconds. Use the arrow keys to move and hold Space to shoot.",
        pointerEvents: { preventScroll: true, elements: false },
    });
    const canvas = Game.getCanvas();
    const playfield = canvas.getHtmlCanvasElement();
    playfield.tabIndex = 0;
    const focusGame = () => playfield.focus({ preventScroll: true });
    // Leave Tab navigation alone. Once a control is activated, Space should fire
    // instead of activating the same button again or getting lost on a slider.
    panel.addEventListener("click", ({ target }) => {
        if (
            target instanceof HTMLButtonElement ||
            target instanceof HTMLInputElement
        )
            focusGame();
    });
    const scene = new Scene();
    canvas.addChild(scene);
    Game.addEventListener("reducedmotionchange", () => scene.flight.redraw());
    Game.setFixedTimestep(1 / 60);
    const sounds = mixer();
    panel.querySelectorAll("input").forEach((slider, index) => {
        slider.disabled = !sounds;
        const adjust = () =>
            Game.Sound.setGroupGain(
                index === 0 ? "music" : "effects",
                slider.valueAsNumber / 100,
            );
        slider.oninput = adjust;
        // The click can land outside the slider when a drag ends.
        slider.onpointerup = focusGame;
        slider.onkeydown = (event) => {
            if (event.key === "Escape" || event.key === "Enter") focusGame();
        };
        adjust();
    });

    // Keep physical directions through an in-game pause. A window blur still
    // releases them, and an actual key repeat can restore a held direction.
    const directions = new Game.Keyboard({
        up: ["KeyW", "ArrowUp", "GamepadUp"],
        down: ["KeyS", "ArrowDown", "GamepadDown"],
        left: ["KeyA", "ArrowLeft", "GamepadLeft"],
        right: ["KeyD", "ArrowRight", "GamepadRight"],
    });
    const controls = new Game.Input(
        {
            fire: ["Space", "GamepadA"],
            pause: ["KeyP", "Escape", "GamepadStart"],
            next: "GamepadRB",
            pulse: "Digit1",
            rail: "Digit2",
            burst: "Digit3",
        },
        { requireFreshPress: true },
    );

    // Reverse immediately even if the old key is still down. Letting go of
    // the new direction brings back the other one as long as it's held.
    function movementAxis(negative: "left" | "up", positive: "right" | "down") {
        let direction = 0;
        return () => {
            const minus =
                directions.isHeld(negative) || directions.wasPressed(negative);
            const plus =
                directions.isHeld(positive) || directions.wasPressed(positive);
            if (minus && plus) {
                for (const press of directions.getPresses()) {
                    if (press === negative) direction = -1;
                    if (press === positive) direction = 1;
                }
            } else {
                direction = Number(plus) - Number(minus);
            }
            return direction;
        };
    }
    const horizontal = movementAxis("left", "right");
    const vertical = movementAxis("up", "down");
    const label = Game.Keyboard.getKeyLabel;
    const steeringKeys = (["up", "left", "down", "right"] as const)
        .map((action) => label(directions.getKeys(action)[0]))
        .join("");
    const weaponActions = ["pulse", "rail", "burst"] as const;
    const weaponKeys = weaponActions
        .map((action) => label(controls.getKeys(action)[0]))
        .join(" / ");
    const buttons = weapons.map(({ name, color }, i) => {
        const button = document.createElement("button");
        button.textContent = name;
        button.style.setProperty("--accent", color);
        button.onclick = () => select(i);
        toolbar.append(button);
        return button;
    });
    function select(i: number) {
        scene.weapon = i;
        scene.flight.redraw();
        buttons.forEach((b, n) =>
            b.setAttribute("aria-pressed", String(i === n)),
        );
    }
    select(0);
    const toggle = document.createElement("button");
    toggle.className = "launch";
    toolbar.append(toggle);
    const hull = panel.querySelector(".hull");
    const score = panel.querySelector(".score");
    const time = panel.querySelector(".time");
    function reading(node: Element | null, text: string) {
        if (node && node.textContent !== text) node.textContent = text;
    }
    function showStats() {
        const r = scene.round;
        reading(hull, "▰".repeat(r.hull) + "▱".repeat(3 - r.hull));
        hull?.setAttribute("aria-label", r.hull + " of 3");
        reading(score, String(r.score).padStart(4, "0"));
        reading(time, Math.ceil(r.remaining) + "s");
    }
    let running = false;
    let held: number | undefined;
    let steering: Game.PointerData | undefined;
    let move = { x: 0, y: 0 };
    let tapped = false;
    function pause() {
        running = false;
        held = steering = scene.aim = undefined;
        scene.flight.redraw();
        move = { x: 0, y: 0 };
        tapped = false;
        controls.clear();
        sounds?.pause();
        const { finished, hull, score } = scene.round;
        toggle.textContent = finished ? "Replay" : "Resume";
        reading(
            status,
            finished
                ? (hull ? "Sector clear" : "Ship lost") +
                      " · " +
                      score +
                      " points"
                : `Paused · Press ${label(controls.getKeys("pause")[0])} or Resume to continue`,
        );
    }
    function resume() {
        if (scene.round.finished) scene.round = new Round();
        running = true;
        sounds?.play();
        toggle.textContent = "Pause";
        reading(
            status,
            `Drag to fire · Steer with ${steeringKeys} or a second finger · Space auto-aims`,
        );
        showStats();
    }
    toggle.onclick = () => (running ? pause() : resume());
    toggle.textContent = "Launch";
    reading(
        status,
        `Survive 30 seconds · Drag to fire or hold Space · Switch weapons with ${weaponKeys}`,
    );
    showStats();

    canvas.addEventListener("pointerdown", (data) => {
        if (data.event.button !== 0) return;
        if (!running) resume();
        if (held === undefined) {
            held = data.pointerId;
            scene.aim = { x: data.x, y: data.y };
            tapped = true;
        } else if (!steering) steering = data;
    });
    canvas.addEventListener("pointermove", (data) => {
        if (steering?.pointerId === data.pointerId) {
            move = {
                x: (data.x - steering.x) / 48,
                y: (data.y - steering.y) / 48,
            };
        } else if (
            data.pointerId === held ||
            (held === undefined && data.pointerType === "mouse")
        ) {
            scene.aim = { x: data.x, y: data.y };
            scene.flight.redraw();
        }
    });
    function release(data: Game.PointerData) {
        if (data.pointerId === held) {
            held = undefined;
            if (data.type === "pointercancel") tapped = false;
        }
        if (data.pointerId === steering?.pointerId) {
            steering = undefined;
            move = { x: 0, y: 0 };
        }
    }
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    window.addEventListener("blur", () => {
        if (running) pause();
    });

    Game.addToGameLoop((dt) => {
        // Track the order of direction changes during a pause as well.
        const x = horizontal();
        const y = vertical();
        if (controls.wasPressed("pause")) {
            if (running) pause();
            else resume();
            return;
        }
        if (controls.wasPressed("next"))
            select((scene.weapon + 1) % weapons.length);
        weaponActions.forEach((action, i) => {
            if (controls.wasPressed(action)) select(i);
        });
        if (!running && controls.wasPressed("fire")) resume();
        if (!running) return;
        const auto = controls.isHeld("fire") || controls.wasPressed("fire");
        const stick = controls.getStick("left");
        const velocity = {
            x: x || move.x + stick.x,
            y: y || move.y + stick.y,
        };
        const right = controls.getStick("right");
        const manual = Game.Vector.magnitude(right) > 0.25;
        if (manual)
            scene.aim = Game.Vector.add(
                scene.round.ship,
                Game.Vector.multiply(right, 130),
            );
        else if (auto) scene.aim = undefined;
        const shot = scene.round.step(
            dt,
            velocity,
            scene.aim,
            auto || tapped || manual || held !== undefined,
            scene.weapon,
        );
        scene.flight.redraw();
        tapped = false;
        if (shot) sounds?.fire(scene.weapon);
        showStats();
        if (scene.round.finished) pause();
    });
});
