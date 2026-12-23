import { Game, exampleRenderer, runOnLoad } from "../shared";
import { Arena } from "./arena";
import {
    type Difficulty,
    type Fighter,
    FPS,
    HEIGHT,
    type Hit,
    type Input,
    type Inputs,
    type Name,
    Round,
    WIDTH,
} from "./combat";
import { controls, join, type Player, shortcuts } from "./controls";
import type { Duel } from "./duel";
import { createLobby } from "./lobby";
import { moveFocus } from "./navigation";
import { Presses } from "./presses";
import { Replay, Rewind, type RoundTimeline } from "./replay";
import { Session } from "./session";
import { createSounds } from "./sound";
import menu from "./menu.html?raw";
import "./menu.css";

/** What a fighter is doing, for frame by frame training. */
function describe(f: Fighter) {
    if (f.move) {
        const { windup, recovery } = f.stats[f.move];
        const part = f.active
            ? "active"
            : f.frame < windup
              ? `windup ${f.frame}/${windup}`
              : `recovery ${f.recoveryFrame}/${recovery}`;
        return `${f.name}: ${f.move} ${part}`;
    }
    const state = f.stun
        ? "hit " + f.stun
        : f.blockstun
          ? "block " + f.blockstun
          : f.guarding
            ? "guard"
            : "ready";
    return `${f.name}: ${state}`;
}

runOnLoad(async function () {
    const layout = Game.Keyboard.loadLayout();
    const assets = "../assets/iron_clash/";
    const images = new Game.Preload();
    await images.loadManifest(
        [
            { id: "Kael", path: "kael.webp" },
            { id: "Lian", path: "lian.webp" },
            { id: "KaelMoves", path: "kael-moves.webp" },
            { id: "LianMoves", path: "lian-moves.webp" },
            { id: "rooftop", path: "rooftop.webp" },
            { id: "gate", path: "rooftop-gate.webp" },
        ],
        assets,
    );

    await layout;
    const root = document.createElement("main");
    root.id = "iron-clash";
    document.body.append(root);
    await Game.init({
        container: root,
        width: WIDTH,
        height: HEIGHT,
        label: "Iron Clash, rooftop duel",
        renderer: exampleRenderer,
    });
    Game.setFixedTimestep(1 / FPS);

    const seed = new URLSearchParams(location.search).get("seed");
    const random = new Game.RandomStreams(
        seed && Number.isFinite(Number(seed)) ? Number(seed) : undefined,
    );
    root.dataset.seed = String(random.seed);
    const cpuRandom = random.get("cpu");
    const arena = new Arena(images, random);
    // Sounds can only be decoded after `Game.init()`. The game doesn't wait for this one.
    void images.loadManifest(
        [{ id: "gong", path: "gong.flac", optional: true }],
        assets,
    );
    const sounds = createSounds(random.get("sound").next, () =>
        images.getAudio("gong"),
    );
    const stage = Game.getCanvasContainer();
    stage.insertAdjacentHTML("beforeend", menu);
    function element(id: string) {
        const node = document.getElementById(id);
        if (!node) throw new Error("Missing Iron Clash control " + id);
        return node;
    }
    const controlsBar = element("controls");
    root.append(controlsBar);
    const keys = shortcuts();
    let players: Player[] = [controls(element("pad"), "solo")];
    const hud = element("hud");
    const time = element("time");
    const call = element("call");
    const tape = element("tape");
    const [tapeLabel, tapeInfo] = tape.children;
    const panel = element("menu");
    const settings = element("settings");
    const help = element("help");
    const guide = element("guide");
    const options = element("options");
    const select = element("select");
    root.append(panel);
    const pause = element("pause") as HTMLButtonElement;
    const boxes = element("boxes");
    const pressesButton = element("show-presses");
    const pressList = element("presses");
    const timed = element("timed");
    const level = element("level");
    const reset = element("reset");
    const change = element("change");
    const leave = element("leave");
    const audio = element("sound");
    const rewind = element("rewind");
    keys.bindButton("rewind", rewind);
    const resume = element("continue") as HTMLButtonElement;
    const player = element("player");
    const cpu = element("cpu");
    const health = hud.getElementsByTagName("progress");

    let round = new Round("Kael", cpuRandom);
    let timeline: RoundTimeline = new Game.Timeline(round);
    let replay: Replay | null = null;
    let rewinding: Rewind | null = null; // By hand, while the button is held.
    let frozen = false;
    let queued: Input["attack"];
    let wins = 0;
    let losses = 0;
    let number = 0;
    let countdown = 0;
    let endTime = 0;
    let showBoxes = false;
    let showsPresses = false;
    let presses = new Presses();
    let timedRounds = false;
    let difficulty: Difficulty = "Normal";
    let paused = false;
    let versus = false; // Two players, instead of one against the CPU.
    let usesGamepad = false;
    let online: Session | null = null; // With someone on another computer.
    let expecting = false; // The next round starts when they're ready too.
    let waited = 0;

    function showHelp(open: boolean) {
        guide.hidden = !open;
        options.hidden = open;
        help.setAttribute("aria-pressed", String(open));
        settings.setAttribute("aria-pressed", String(!open));
        if (options.contains(document.activeElement) && open) help.focus();
    }

    settings.onclick = () => showHelp(false);
    help.onclick = () => showHelp(true);

    function showTape(label: string | null, info = "") {
        tape.hidden = label === null;
        if (tapeLabel.textContent !== label) tapeLabel.textContent = label;
        if (tapeInfo.textContent !== info) tapeInfo.textContent = info;
    }

    function setFrozen(value: boolean) {
        frozen = value;
        queued = undefined;
        arena.scene.paused = arena.camera.paused = value;
        if (!value) showTape(null);
    }

    function stopReplay() {
        replay?.skip();
        replay = rewinding = null;
        setFrozen(false);
    }

    // Name the buttons of the device in use. Each name waits in the attribute while the other one is shown.
    function nameButtons(area: HTMLElement, onGamepad: boolean) {
        if (area.classList.contains("gamepad") === onGamepad) return;
        area.classList.toggle("gamepad");
        for (const key of area.querySelectorAll<HTMLElement>("[data-pad]")) {
            if (area === root && key.closest(".pad")) continue;
            const { textContent, dataset } = key;
            key.textContent = dataset.pad ?? "";
            dataset.pad = textContent;
        }
    }

    function showDevice() {
        if (keys.getPresses().length) usesGamepad = keys.usesGamepad;
        for (const player of players) {
            if (!player.keys.getPresses().length) continue;
            usesGamepad = player.onGamepad = player.keys.usesGamepad;
        }
        nameButtons(root, usesGamepad);
        for (const { parent, onGamepad } of players)
            nameButtons(parent, versus ? onGamepad : usesGamepad);
    }

    function clearInput() {
        keys.clear();
        for (const player of players) player.clear();
    }
    window.addEventListener("blur", clearInput);
    Game.addEventListener("pause", clearInput);

    // Walk through a menu's buttons with the arrows or a gamepad.
    function navigate(area: HTMLElement) {
        const pressed = (action: "left" | "right" | "up" | "down") =>
            Number(keys.wasPressed(action));
        const x = pressed("right") - pressed("left");
        const y = pressed("down") - pressed("up");
        const { activeElement } = document;
        if (x || y) moveFocus(area, x, x ? 0 : y);
        else if (keys.wasPressed("choose")) {
            if (
                activeElement instanceof HTMLElement &&
                area.contains(activeElement)
            )
                activeElement.click();
            else moveFocus(area);
        }
    }

    function closeMenu() {
        clearInput();
        paused = arena.camera.paused = arena.scene.paused = false;
        select.inert = controlsBar.inert = false;
        panel.hidden = true;
    }

    function showMenu(result: string, action: string) {
        clearInput();
        select.inert = controlsBar.inert = true;
        showHelp(false);
        panel.hidden = false;
        // An online match goes on behind the menu, so only leaving ends it.
        change.hidden = !select.hidden || (!!online && paused);
        reset.hidden = !select.hidden || round.finished || !!online;
        leave.hidden = !online;
        element("result").textContent = result;
        resume.textContent = action;
        resume.disabled = false;
        resume.focus({ preventScroll: true });
    }

    function choose() {
        closeMenu();
        hud.hidden = true;
        call.textContent = "";
        select.hidden = false;
        pause.disabled = false;
        rewind.hidden = true;
        expecting = false;
        pressList.hidden = true;
        stopReplay();
        round = new Round("Kael", cpuRandom);
        arena.enter(round, true);
    }

    // It goes back and forth with the fight, also in a replay.
    function updatePresses() {
        pressList.hidden = !showsPresses || !select.hidden;
        if (pressList.hidden) return;
        const lines = presses.list(timeline.position);
        while (pressList.children.length < lines.length) {
            const line = document.createElement("li");
            line.append(
                document.createElement("i"),
                document.createElement("span"),
            );
            pressList.append(line);
        }
        [...pressList.children].forEach((line, i) => {
            const { label = "", frames = 0 } = lines[i] ?? {};
            // Some browsers would draw an arrow as an emoji.
            const texts = [String(frames), label.replace(/[←-↙]/, "$&\uFE0E")];
            texts.forEach((text, j) => {
                const part = line.children[j];
                if (part.textContent !== text) part.textContent = text;
            });
            (line as HTMLElement).hidden = !label;
        });
    }

    function status() {
        updatePresses();
        // During rewind and replay, show the settings of the recorded frame.
        if (!versus && !online) {
            const name = "CPU · " + round.difficulty;
            if (level.textContent !== name) level.textContent = name;
        }
        hud.classList.toggle("timed", round.timed);
        const seconds = round.timed ? String(Math.ceil(round.time / FPS)) : "∞";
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

    function start(name: Name, newMatch = true, duel?: Duel) {
        closeMenu();
        if (newMatch || !timedRounds) wins = losses = number = 0;
        number++;
        select.hidden = true;
        hud.hidden = pause.disabled = false;
        rewind.hidden = timedRounds || versus;
        expecting = false;
        waited = 0;
        stopReplay();
        round = duel?.round ?? new Round(name, cpuRandom);
        if (!duel) {
            round.difficulty = difficulty;
            round.timed = timedRounds;
        }
        timeline = new Game.Timeline(round, { interval: 30 });
        presses = new Presses();
        arena.enter(round);
        player.className = name.toLowerCase();
        cpu.className = round.cpu.name.toLowerCase();
        player.getElementsByTagName("b")[0].textContent = name;
        cpu.getElementsByTagName("b")[0].textContent = round.cpu.name;
        endTime = 0;
        countdown = timedRounds ? 72 : 28;
        call.textContent = timedRounds ? "Round " + number : "";
        if (timedRounds) sounds.drum();
        status();
    }

    function togglePause() {
        if (pause.disabled) return;
        if (paused) {
            closeMenu();
        } else {
            setFrozen(false);
            paused = true;
            arena.camera.paused = arena.scene.paused = !online;
            showMenu(
                online ? "Online match" : versus ? "Paused" : "Training",
                select.hidden ? "Resume" : "Back",
            );
        }
    }

    function applySettings() {
        if (!select.hidden || online) return;
        if (round.difficulty === difficulty && round.timed === timedRounds)
            return;
        if (round.difficulty !== difficulty) round.difficulty = difficulty;
        round.timed = timedRounds;
        timeline.capture();
        status();
    }

    const choices = element("difficulty");
    const levels = ["Idle", "Easy", "Normal", "Hard", "Master"] as const;
    const difficultyButtons = levels.map((value, i) => {
        const button = document.createElement("button");
        const label = document.createElement("span");
        label.textContent = value;
        const shortcut = document.createElement("kbd");
        shortcut.textContent = String(i + 1);
        shortcut.dataset.pad = "";
        shortcut.setAttribute("aria-hidden", "true");
        button.setAttribute("aria-keyshortcuts", String(i + 1));
        button.append(label, shortcut);
        button.setAttribute("aria-pressed", String(value === difficulty));
        button.onclick = () => {
            difficulty = value;
            applySettings();
            showNames();
            for (const option of choices.querySelectorAll("button")) {
                option.setAttribute("aria-pressed", String(option === button));
            }
        };
        choices.append(button);
        return button;
    });
    timed.onclick = () => {
        timedRounds = !timedRounds;
        timed.setAttribute("aria-pressed", String(timedRounds));
        rewind.hidden = timedRounds || versus || !select.hidden;
        applySettings();
    };

    function showNames() {
        const [first, second] = versus
            ? ["Player 1", "Player 2"]
            : !online
              ? ["You", "CPU · " + difficulty]
              : online.side
                ? ["Friend", "You"]
                : ["You", "Friend"];
        element("you").textContent = first;
        level.textContent = second;
        [first, second].forEach((name, i) =>
            health[i].setAttribute(
                "aria-label",
                name === "You"
                    ? "Your health"
                    : versus || online
                      ? name + "'s health"
                      : "CPU health",
            ),
        );
        element("mode").textContent =
            (versus ? first : online ? "Online" : "Training") +
            " · Choose your fighter";
    }
    showNames();

    // A match between two players is timed, and training isn't. Both can be changed in the settings.
    const twoPlayers = element("versus");
    twoPlayers.onclick = () => {
        versus = !versus;
        twoPlayers.setAttribute("aria-pressed", String(versus));
        root.classList.toggle("versus", versus);
        for (const player of players) player.destroy();
        players = versus
            ? [
                  controls(element("pad"), "first"),
                  controls(element("rival-pad"), "second"),
              ]
            : [controls(element("pad"), "solo")];
        if (timedRounds !== versus) timed.click();
        showNames();
    };

    // Both see the same match, which is always timed.
    const onlineButton = element("online");
    function setOnline(session: Session | null) {
        online = session;
        root.classList.toggle("online", !!session);
        onlineButton.setAttribute("aria-pressed", String(!!session));
        onlineButton.firstChild?.replaceWith(
            session ? "Leave online " : "Play online ",
        );
        choose();
        if (timedRounds !== !!session) timed.click();
        showNames();
    }

    const lobby = createLobby(
        element("lobby") as HTMLDialogElement,
        (peer, side) => {
            if (versus) twoPlayers.click();
            const session = new Session(peer, side, {
                start: (duel, first) =>
                    start(
                        duel.round.player.name,
                        first || wins === 2 || losses === 2,
                        duel,
                    ),
                choose,
                apart() {
                    expecting = true;
                    showMenu("Out of sync", "Next round");
                },
                end() {
                    if (online !== session) return;
                    setOnline(null);
                    paused = true;
                    showMenu("Friend left", "Back");
                },
            });
            setOnline(session);
        },
    );

    function leaveOnline() {
        const session = online;
        setOnline(null);
        session?.leave();
    }
    onlineButton.onclick = () => (online ? leaveOnline() : lobby.open());
    leave.onclick = leaveOnline;
    window.addEventListener("pagehide", () => online?.leave());

    // An invite is a link to this page.
    function openInvite() {
        const [, code] = /^#join=(.+)/.exec(location.hash) ?? [];
        if (!code || online) return;
        history.replaceState(null, "", location.pathname + location.search);
        lobby.open(code);
    }
    window.addEventListener("hashchange", openInvite);

    function readyForNext() {
        expecting = true;
        online?.next(); // This starts it if the other player was waiting.
    }

    // The gamepad that chooses the fighter is the first player's.
    function pick(name: Name) {
        if (online) {
            online.pick(name);
            return;
        }
        if (versus && keys.lastGamepad !== undefined)
            join(players, keys.lastGamepad);
        start(name);
    }

    function toggleBoxes() {
        showBoxes = !showBoxes;
        boxes.setAttribute("aria-pressed", String(showBoxes));
        arena.showBoxes(showBoxes && select.hidden && !round.finished);
    }

    function togglePresses() {
        showsPresses = !showsPresses;
        pressesButton.setAttribute("aria-pressed", String(showsPresses));
        updatePresses();
    }
    pressesButton.onclick = togglePresses;

    /** Advance the fight against the CPU or a second player. */
    function step(input: Inputs) {
        // A new branch uses the menu choices, even before the frame that changed them.
        if (timeline.position < timeline.end) applySettings();
        presses.record(timeline.position, input);
        return timeline.step(input);
    }

    element("kael").onclick = () => pick("Kael");
    element("lian").onclick = () => pick("Lian");
    change.onclick = () => (online ? online.choose() : choose());
    reset.onclick = () => start(round.player.name);
    resume.onclick = () => {
        if (paused) togglePause();
        else if (!online) start(round.player.name);
        else {
            readyForNext();
            if (!expecting) return;
            resume.disabled = true;
            resume.textContent = "Waiting for your friend";
        }
    };
    pause.onclick = togglePause;
    boxes.onclick = toggleBoxes;
    audio.onclick = () => {
        const on = audio.getAttribute("aria-pressed") !== "true";
        audio.setAttribute("aria-pressed", String(on));
        Game.Sound.setGlobalGain(on ? 1 : 0);
    };
    window.addEventListener("blur", () => {
        if (!paused && !online && !lobby.isOpen) togglePause();
    });
    window.addEventListener("gamepaddisconnected", () => {
        const used = players.some((player) => player.onGamepad);
        if (!paused && (usesGamepad || used)) togglePause();
    });

    function vibrate(seconds: number, strength?: number) {
        for (const player of players) player.keys.vibrate(seconds, strength);
    }

    function show(hits: readonly Hit[]) {
        for (const hit of hits) {
            arena.impact(hit);
            if (!replay) {
                if (hit.blocked) vibrate(0.08, 0.3);
                else vibrate(0.16, 0.8);
            }
            // It's heard from where it lands on the screen, but never on one side only.
            const { x } = arena.camera.worldToScreen(hit.x, hit.y);
            const pan = 0.6 * ((2 * x) / WIDTH - 1);
            // A block sounds heavier when it still costs health.
            if (hit.blocked) sounds.block(hit.damage > 0, pan);
            else if (hit.kick) sounds.kick(pan);
            else sounds.punch(pan);
        }
    }

    function finishRound() {
        if (paused) closeMenu();
        setFrozen(false);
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
        vibrate(0.4);
    }

    function nextRound() {
        if (timedRounds && (wins === 2 || losses === 2)) {
            call.textContent = "";
            const result = versus
                ? `Player ${wins === 2 ? 1 : 2} wins!`
                : (online?.side ? losses : wins) === 2
                  ? "You win!"
                  : online
                    ? "You lose"
                    : "CPU wins";
            showMenu(result, "Rematch");
        } else if (online) readyForNext();
        else start(round.player.name, false);
    }

    // Let the loser fall, then rewind to the last attack. A round that ran out
    // of time has no final hit to show.
    function updateEnd() {
        const knockout = !round.player.health || !round.cpu.health;
        if (!replay) {
            endTime++;
            if (!knockout) {
                if (endTime >= (timedRounds ? 100 : 55)) nextRound();
                return 1;
            }
            if (endTime < 45) return 1;
            replay = new Replay(online?.duel?.recording ?? timeline, endTime);
            arena.clearEffects();
            arena.closeUp(true);
            call.textContent = "";
        }
        const hits = replay.update();
        const { direction } = replay;
        endTime = replay.endTime;
        show(hits);
        if (hits.length && round.finished) sounds.finish();
        showTape(
            replay.rewinding ? "◀◀ Rewind" : "▶ Replay",
            "Attack or Enter to skip",
        );
        const skip = players.some((player) =>
            (["punch", "kick", "special"] as const).some((attack) =>
                player.keys.wasPressed(attack),
            ),
        );
        if (skip || keys.wasPressed("confirm") || replay.done) {
            stopReplay();
            nextRound();
        }
        return direction;
    }

    // Go back in time and play on from there, even after a knockout.
    function updateRewind() {
        if (!rewinding) {
            rewinding = new Rewind(timeline, endTime, 2);
            if (replay) arena.closeUp(false);
            replay?.leave();
            replay = null;
            setFrozen(false);
        }
        rewinding.update();
        endTime = rewinding.endTime;
        arena.clearEffects();
        countdown = 0;
        if (!round.finished) call.textContent = "";
        pause.disabled = round.finished;
        const left = (timeline.position - timeline.start) / FPS;
        showTape("◀◀ Rewind", `${left.toFixed(1)} s left`);
        return -rewinding.moved;
    }

    function updateFrozen(input: Input) {
        queued = input.attack ?? queued;
        if (keys.wasPressed("previous")) {
            timeline.seek(timeline.position - 1);
            arena.clearEffects();
        } else if (keys.wasPressed("next")) {
            const recorded = timeline.position < timeline.end;
            show(
                recorded && !queued
                    ? (timeline.replay() ?? [])
                    : step({ ...input, attack: queued }),
            );
            queued = undefined;
        }
        showTape(
            "❚❚ Frame " + timeline.position,
            describe(round.player) + "  ·  " + describe(round.cpu),
        );
    }

    /** Online, a knockout only counts when it can't change anymore. */
    const isOver = () => online?.duel?.over ?? round.finished;

    choose();
    openInvite();
    Game.addToGameLoop(() => {
        showDevice();
        if (lobby.isOpen) {
            arena.update(round, 0, false);
            return;
        }
        // Two players need the keys around these shortcuts for the fight.
        const crowded = versus && panel.hidden && !!select.hidden;
        const { lastGamepad } = keys;
        // When the first player is on the keyboard, a gamepad is for the second one.
        if (crowded && keys.getPresses().length && lastGamepad !== undefined)
            join([players[1], players[0]], lastGamepad);
        if (!crowded && keys.wasPressed("boxes")) toggleBoxes();
        if (!versus && !online && keys.wasPressed("presses")) togglePresses();
        if (keys.wasPressed("pause") || (!crowded && keys.wasPressed("menu"))) {
            togglePause();
            return;
        }
        if (keys.wasPressed("help") && (!crowded || keys.usesGamepad)) {
            if (panel.hidden) togglePause();
            if (!panel.hidden) showHelp(!!guide.hidden);
            return;
        }
        if (!panel.hidden) {
            if (!options.hidden) {
                const choice = [
                    "idle",
                    "easy",
                    "normal",
                    "hard",
                    "master",
                ] as const;
                choice.forEach((key, i) => {
                    if (!versus && !online && keys.wasPressed(key))
                        difficultyButtons[i].click();
                });
                if (!online && keys.wasPressed("timed")) timed.click();
            }
            if (!reset.hidden && keys.wasPressed("reset")) reset.click();
            else if (paused && keys.wasPressed("back")) togglePause();
            else navigate(panel);
            if (!online || !select.hidden || expecting || isOver()) return;
        }
        if (!select.hidden) {
            if (keys.wasPressed("kael") || keys.wasPressed("confirm"))
                pick("Kael");
            else if (keys.wasPressed("lian")) pick("Lian");
            else if (!online && keys.wasPressed("versus")) twoPlayers.click();
            else if (keys.wasPressed("online")) onlineButton.click();
            else navigate(select);
            arena.update(round, 0, false);
            return;
        }

        if (expecting) {
            showTape("Waiting for your friend");
            arena.update(round, endTime, showBoxes);
            return;
        }
        if (!crowded && !online && keys.wasPressed("reset")) {
            start(round.player.name);
            return;
        }

        // Without a second player, the CPU decides what the rival does.
        const [input, rival] = players.map((player) =>
            panel.hidden ? player.read() : {},
        );
        if (countdown > 0) {
            countdown--;
            if (countdown === 27) {
                call.textContent = "Fight!";
                sounds.gong();
            }
            if (!countdown) call.textContent = "";
        }
        if (countdown > 27) {
            arena.update(round, 0, showBoxes);
            return;
        }
        let direction = 1;
        const training = !timedRounds && !versus;
        const held = training && keys.isHeld("rewind");
        if (!held) rewinding = null;
        if (held) {
            direction = updateRewind();
        } else if (replay || isOver()) {
            direction = updateEnd();
        } else if (online?.duel) {
            const { duel } = online;
            show(duel.update(input));
            waited = duel.waiting ? waited + 1 : 0;
            showTape(waited > 20 ? "Waiting for your friend" : null);
            if (duel.over) finishRound();
        } else {
            if (training && keys.wasPressed("freeze")) setFrozen(!frozen);
            if (frozen) {
                const before = timeline.position;
                updateFrozen(input);
                direction = timeline.position - before;
            } else {
                showTape(null);
                show(step({ ...input, rival }));
            }
            if (round.finished) finishRound();
        }
        status();
        arena.update(round, endTime, showBoxes, direction);
    });
});
