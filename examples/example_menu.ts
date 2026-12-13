import { Game } from "./shared";
import "./example_menu.css";

// Keep the instructions and controls outside the drawing area.
export function showExampleMenu(
    hint: string,
    ...controls: Game.Html.HtmlElement[]
) {
    const menu = new Game.Html.HtmlContainer({
        cssClass: "ExampleMenu",
        children: [
            new Game.Html.Value({ cssClass: "ExampleHint", value: hint }),
            ...controls,
        ],
    });
    menu.container.style.maxWidth = `${Game.getCanvas().width}px`;
    Game.getCanvasContainer().classList.add("ExampleField");
    document.body.appendChild(menu.container);
}

// Restart just the moving layer. Destroying the old elements also cancels
// their tweens, including callbacks that would create more elements.
export function showReplay(layer: Game.Canvas, hint: string, play: () => void) {
    showExampleMenu(
        hint,
        new Game.Html.Button({
            value: "Replay",
            callback() {
                for (const element of layer.getAllChildren()) {
                    element.destroy();
                }
                play();
            },
        }),
    );
    play();
}
