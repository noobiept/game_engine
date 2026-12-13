import { Game } from "../shared";
import { GEM_COLORS, GEMS, type GemColor } from "./gems";
import { WIDTH, world } from "./world";
import "./menu.css";

export function createMenu(
    choose: (action: GemColor | "merge") => void,
    startWave: () => void,
) {
    const canvas = Game.getCanvas();
    const menu = new Game.Html.HtmlContainer({ cssId: "GemTowerDefense-menu" });
    menu.container.style.maxWidth = `${WIDTH}px`;
    canvas.getHtmlCanvasElement().classList.add("GemTowerDefense-field");

    const mana = new Game.Html.Value({ preText: "Mana", value: 0 });
    const lives = new Game.Html.Value({ preText: "Lives", value: 0 });
    const wave = new Game.Html.Value({ preText: "Wave", value: 0 });
    const next = new Game.Html.Button({
        value: "Next wave",
        callback: startWave,
    });
    const countdown = document.createElement("span");
    next.element.appendChild(countdown);
    const stats = new Game.Html.HtmlContainer({
        cssClass: "stats",
        children: [mana, lives, wave, next],
    });

    const actions = new Game.Html.MultipleOptions({
        options: [...GEM_COLORS.map((color) => GEMS[color].name), "Merge"],
        callback: (_button, position) =>
            choose(GEM_COLORS[position] ?? "merge"),
    });
    actions.container.setAttribute("aria-label", "Place or merge gems");
    const buttons = actions.container.querySelectorAll("button");
    GEM_COLORS.forEach((color, index) => {
        const button = buttons[index];
        button.style.setProperty("--gem", GEMS[color].color);
        button.setAttribute("aria-label", GEMS[color].name);
        button.setAttribute("aria-description", GEMS[color].effect);
    });

    const help = document.createElement("div");
    help.className = "help";
    help.setAttribute("role", "status");
    const heading = document.createElement("strong");
    const detail = document.createElement("span");
    help.append(heading, detail);

    const sparks = new Game.Html.Range({
        preText: "Sparks per hit",
        min: 0,
        max: 40,
        step: 1,
        value: world.sparks,
        onChange: (button) => {
            world.sparks = button.getValue();
        },
    });
    const renderer = new Game.Html.Value({
        preText: "Renderer",
        value: canvas.getRenderer().type === "webgpu" ? "WebGPU" : "2D canvas",
    });
    const fps = new Game.Html.Value({ preText: "FPS", value: 0 });
    const lights = new Game.Html.Value({ preText: "Lights", value: 0 });
    const performanceRow = new Game.Html.HtmlContainer({
        cssClass: "performance",
        children: [sparks, renderer, fps, lights],
    });
    menu.addChild(stats, actions);
    menu.container.appendChild(help);
    menu.addChild(performanceRow);
    document.body.appendChild(menu.container);

    let frames = 0;
    let lastShown = performance.now();
    Game.addToGameLoop(function () {
        frames++;
        const now = performance.now();

        if (now - lastShown >= 500) {
            fps.setValue(Math.round((frames * 1000) / (now - lastShown)));
            lights.setValue(canvas.getRenderer().lightCount);
            frames = 0;
            lastShown = now;
        }
    });

    return {
        updateStats() {
            mana.setValue(Math.floor(world.mana));
            lives.setValue(Math.max(0, world.lives));
            wave.setValue(world.wave);
        },

        setCountdown(seconds: number) {
            const text = seconds > 0 ? `${seconds}s` : "›";
            if (countdown.textContent !== text) {
                countdown.textContent = text;
            }
        },

        show(action: GemColor | "merge", title: string, hint: string) {
            actions.select(
                action === "merge"
                    ? GEM_COLORS.length
                    : GEM_COLORS.indexOf(action),
            );
            heading.textContent = title;
            detail.textContent = hint;
        },
    };
}
