import { Game } from "../shared";
import { GEM_COLORS, GEMS, type GemColor } from "./gems";
import { showLightingMenu } from "../lighting_menu";
import { world } from "./world";
import "./menu.css";

export function createMenu(
    choose: (action: GemColor | "merge") => void,
    startWave: () => void,
) {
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
        button.style.setProperty("--tint", GEMS[color].color);
        button.setAttribute("aria-label", GEMS[color].name);
        button.setAttribute("aria-description", GEMS[color].effect);
    });

    const heading = new Game.Html.Value({ value: "" });
    const detail = new Game.Html.Value({ value: "" });
    const help = new Game.Html.HtmlContainer({
        cssClass: "help",
        children: [heading, detail],
    });
    help.container.setAttribute("role", "status");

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
    showLightingMenu("GemTowerDefense-menu", [stats, actions, help], sparks);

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
            heading.setValue(title);
            detail.setValue(hint);
        },
    };
}
