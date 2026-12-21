import { Game, exampleRenderer, runOnLoad } from "../shared";
import { Arena } from "./arena";
import {
    type Difficulty,
    FPS,
    HEIGHT,
    type Name,
    Round,
    WIDTH,
} from "./combat";
import { controls } from "./controls";
import { createSounds } from "./sound";
import menu from "./menu.html?raw";
import "./menu.css";

runOnLoad(async function () {
    const images = new Game.Preload();
    await images.loadManifest(
        [
            { id: "Kael", path: "kael.webp" },
            { id: "Lian", path: "lian.webp" },
            { id: "KaelMoves", path: "kael-moves.webp" },
            { id: "LianMoves", path: "lian-moves.webp" },
            { id: "rooftop", path: "rooftop.webp" },
        ],
        "../assets/iron_clash/",
    );

    const root = document.createElement("main");
    root.id = "iron-clash";
    document.body.append(root);
    await Game.init({
        container: root,
        width: WIDTH,
        height: HEIGHT,
        label: "Iron Clash, rooftop duel against the CPU",
        ambientLight: "#d7dded",
        renderer: exampleRenderer,
    });
    Game.setFixedTimestep(1 / FPS);

    const seed = new URLSearchParams(location.search).get("seed");
    const random = new Game.RandomStreams(
        seed && Number.isFinite(Number(seed)) ? Number(seed) : undefined,
    );
    root.dataset.seed = String(random.seed);
    const cpuRandom = random.get("cpu").next;
    const arena = new Arena(images, random);
    const sounds = createSounds(random.get("sound").next);
    const stage = Game.getCanvasContainer();
    stage.insertAdjacentHTML("beforeend", menu);
    function element(id: string) {
        const node = document.getElementById(id);
        if (!node) throw new Error("Missing Iron Clash control " + id);
        return node;
    }
    const controlsBar = element("controls");
    root.append(controlsBar);
    const pad = controls(element("pad"));
    const { keys } = pad;
    const hud = element("hud");
    const time = element("time");
    const call = element("call");
    const panel = element("menu");
    const settings = element("settings");
    const help = element("help");
    const guide = element("guide");
    const options = element("options");
    const select = element("select");
    root.append(panel);
    const pause = element("pause") as HTMLButtonElement;
    const boxes = element("boxes");
    const timed = element("timed");
    const level = element("level");
    const reset = element("reset");
    const change = element("change");
    const audio = element("sound");
    const resume = element("continue");
    const player = element("player");
    const cpu = element("cpu");
    const health = hud.getElementsByTagName("progress");

    let round = new Round("Kael", cpuRandom);
    let wins = 0;
    let losses = 0;
    let number = 0;
    let countdown = 0;
    let endTime = 0;
    let showBoxes = false;
    let timedRounds = false;
    let difficulty: Difficulty = "Normal";
    let paused = false;

    function showHelp(open: boolean) {
        guide.hidden = !open;
        options.hidden = open;
        help.setAttribute("aria-pressed", String(open));
        settings.setAttribute("aria-pressed", String(!open));
        if (options.contains(document.activeElement) && open) help.focus();
    }

    settings.onclick = () => showHelp(false);
    help.onclick = () => showHelp(true);

    function closeMenu() {
        pad.clear();
        paused = arena.camera.paused = arena.scene.paused = false;
        select.inert = controlsBar.inert = false;
        panel.hidden = true;
    }

    function showMenu(result: string, action: string) {
        pad.clear();
        select.inert = controlsBar.inert = true;
        showHelp(false);
        panel.hidden = false;
        change.hidden = !select.hidden;
        reset.hidden = !select.hidden || round.finished;
        element("result").textContent = result;
        resume.textContent = action;
        resume.focus({ preventScroll: true });
    }

    function choose() {
        closeMenu();
        hud.hidden = true;
        call.textContent = "";
        select.hidden = false;
        pause.disabled = false;
        round = new Round("Kael", cpuRandom);
        arena.enter(round, true);
    }

    function status() {
        const seconds = timedRounds ? String(Math.ceil(round.time / FPS)) : "∞";
        if (time.textContent !== seconds) time.textContent = seconds;
        if (health[0].value !== round.player.health)
            health[0].value = round.player.health;
        if (health[1].value !== round.cpu.health)
            health[1].value = round.cpu.health;
        if (player.dataset.wins !== String(wins))
            player.dataset.wins = String(wins);
        if (cpu.dataset.wins !== String(losses))
            cpu.dataset.wins = String(losses);
    }

    function start(name: Name, newMatch = true) {
        closeMenu();
        if (newMatch || !timedRounds) wins = losses = number = 0;
        number++;
        select.hidden = true;
        hud.hidden = pause.disabled = false;
        round = new Round(name, cpuRandom);
        round.difficulty = difficulty;
        round.timed = timedRounds;
        arena.enter(round);
        player.className = name.toLowerCase();
        cpu.className = round.cpu.name.toLowerCase();
        player.getElementsByTagName("b")[0].textContent = name;
        cpu.getElementsByTagName("b")[0].textContent = round.cpu.name;
        endTime = 0;
        countdown = timedRounds ? 72 : 28;
        call.textContent = timedRounds ? "Round " + number : "";
        status();
    }

    function togglePause() {
        if (pause.disabled) return;
        if (paused) {
            closeMenu();
        } else {
            paused = arena.camera.paused = arena.scene.paused = true;
            showMenu("Training", select.hidden ? "Resume" : "Back");
        }
    }

    const choices = element("difficulty");
    const levels = ["Idle", "Easy", "Normal", "Hard"] as const;
    const difficultyButtons = levels.map((value, i) => {
        const button = document.createElement("button");
        const label = document.createElement("span");
        label.textContent = value;
        const shortcut = document.createElement("kbd");
        shortcut.textContent = String(i + 1);
        shortcut.setAttribute("aria-hidden", "true");
        button.setAttribute("aria-keyshortcuts", String(i + 1));
        button.append(label, shortcut);
        button.setAttribute("aria-pressed", String(value === difficulty));
        button.onclick = () => {
            difficulty = value;
            round.difficulty = value;
            level.textContent = "CPU · " + value;
            for (const option of choices.querySelectorAll("button")) {
                option.setAttribute("aria-pressed", String(option === button));
            }
        };
        choices.append(button);
        return button;
    });
    level.textContent = "CPU · " + difficulty;
    timed.onclick = () => {
        timedRounds = !timedRounds;
        timed.setAttribute("aria-pressed", String(timedRounds));
        round.timed = timedRounds;
        hud.classList.toggle("timed", timedRounds);
        status();
    };
    function toggleBoxes() {
        showBoxes = !showBoxes;
        boxes.setAttribute("aria-pressed", String(showBoxes));
        arena.showBoxes(showBoxes && select.hidden && !round.finished);
    }

    element("kael").onclick = () => start("Kael");
    element("lian").onclick = () => start("Lian");
    change.onclick = choose;
    reset.onclick = () => start(round.player.name);
    resume.onclick = () => (paused ? togglePause() : start(round.player.name));
    pause.onclick = togglePause;
    boxes.onclick = toggleBoxes;
    audio.onclick = () => {
        const on = audio.getAttribute("aria-pressed") !== "true";
        audio.setAttribute("aria-pressed", String(on));
        Game.Sound.setGlobalGain(on ? 1 : 0);
    };
    window.addEventListener("blur", () => {
        if (!paused) togglePause();
    });

    choose();
    Game.addToGameLoop(() => {
        if (keys.wasPressed("boxes")) toggleBoxes();
        if (keys.wasPressed("pause")) {
            togglePause();
            return;
        }
        if (keys.wasPressed("help")) {
            if (panel.hidden) togglePause();
            if (!panel.hidden) showHelp(!!guide.hidden);
            return;
        }
        if (!panel.hidden) {
            if (!options.hidden) {
                const shortcuts = ["idle", "easy", "normal", "hard"] as const;
                shortcuts.forEach((key, i) => {
                    if (keys.wasPressed(key)) difficultyButtons[i].click();
                });
                if (keys.wasPressed("timed")) timed.click();
            }
            if (!reset.hidden && keys.wasPressed("reset")) reset.click();
            return;
        }
        if (!select.hidden) {
            if (keys.wasPressed("kael") || keys.wasPressed("confirm"))
                start("Kael");
            else if (keys.wasPressed("lian")) start("Lian");
            arena.update(round, 0, false);
            return;
        }

        if (keys.wasPressed("reset")) {
            start(round.player.name);
            return;
        }

        const input = pad.read();
        if (countdown > 0) {
            countdown--;
            if (countdown === 27) {
                call.textContent = "Fight!";
                sounds.bell();
            }
            if (!countdown) call.textContent = "";
        }
        if (countdown > 27) {
            arena.update(round, 0, showBoxes);
            return;
        }
        if (round.finished) {
            endTime++;
            if (endTime >= (timedRounds ? 100 : 55)) {
                if (timedRounds && (wins === 2 || losses === 2)) {
                    call.textContent = "";
                    showMenu(wins === 2 ? "You win!" : "CPU wins", "Rematch");
                } else start(round.player.name, false);
                return;
            }
        } else {
            const hits = round.step(input);
            for (const hit of hits) {
                arena.impact(hit);
                if (hit.blocked) sounds.block();
                else if (hit.kick) sounds.kick();
                else sounds.punch();
            }
            if (round.finished) {
                countdown = 0;
                if (timedRounds && round.winner === round.player) wins++;
                if (timedRounds && round.winner === round.cpu) losses++;
                call.textContent = !round.winner
                    ? "Draw"
                    : round.time
                      ? "K.O."
                      : "Time!";
                pause.disabled = true;
                sounds.finish();
            }
            status();
        }
        arena.update(round, endTime, showBoxes);
    });
});
