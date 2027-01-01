import { Game } from "../shared";
import { Food } from "./food";
import { face, segment } from "./snake";

function clock(milliseconds: number) {
    const seconds = Math.floor(milliseconds / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Both menus use the same pieces as the game, enlarged for the title screen. */
export function showMenu(
    scene: Game.Scene,
    result?: { length: number; best: number; time: number },
) {
    const size = Game.getCanvas().width / 16;
    const path = [
        [1.5, 8],
        [2.5, 8],
        [3.5, 8],
        [3.5, 7],
        [4.5, 7],
        [5.5, 7],
        [5.5, 8],
        [5.5, 9],
        [6.5, 9],
        [7.5, 9],
        [8.5, 9],
        [8.5, 8],
        [8.5, 7],
        [9.5, 7],
        [10.5, 7],
    ];
    for (const [index, [x, y]] of path.entries()) {
        const part = segment(size);
        part.setPosition(x * size, y * size);
        part.opacity = 0.45 + (0.55 * index) / path.length;
        scene.addElement(part);
    }
    const head = face(size);
    head.setPosition(11.5 * size, 7 * size);
    const apple = new Food(size * 1.2);
    apple.setPosition(14 * size, 7 * size);
    scene.addElement([head, apple]);

    const host = Game.getCanvasContainer();
    const screen = document.createElement("section");
    screen.className = result ? "menu over" : "menu";
    screen.innerHTML = `
        <h1>${result ? "Game over" : "Snake"}</h1>
        <p role="status">${
            result
                ? `Length ${result.length} · Best ${result.best} · ${clock(result.time)}`
                : "Eat the apples. Keep growing."
        }</p>
        <button type="button">${result ? "Play again" : "Play"}</button>
        <small>Space, tap or gamepad A</small>`;
    host.append(screen);
    scene.onExit(() => screen.remove());
}

export function scoreboard(scene: Game.Scene, best: number) {
    const header = document.createElement("header");
    header.innerHTML = `
        <span>Length <b class="length"></b></span>
        <span>Best <b class="best"></b></span>
        <span>Time <time></time></span>
        <button type="button" aria-keyshortcuts="P" title="P or gamepad Start">Pause</button>`;
    const length = header.querySelector(".length");
    const record = header.querySelector(".best");
    const time = header.querySelector("time");
    const pause = header.querySelector("button");
    if (!length || !record || !time || !pause)
        throw new Error("Missing scoreboard control");

    const paused = document.createElement("div");
    paused.className = "paused";
    paused.setAttribute("role", "status");
    paused.textContent = "Paused";
    paused.hidden = true;
    Game.getCanvasContainer().append(header, paused);
    scene.onExit(() => {
        header.remove();
        paused.remove();
    });
    const update = (size: number) => {
        if (length.textContent !== String(size)) {
            length.textContent = String(size);
            record.textContent = String(Math.max(best, size));
        }
        const elapsed = clock(scene.elapsedMilliseconds);
        if (time.textContent !== elapsed) {
            time.textContent = elapsed;
            time.dateTime = `PT${Math.floor(scene.elapsedMilliseconds / 1000)}S`;
        }
    };
    return { pause, paused, update };
}
