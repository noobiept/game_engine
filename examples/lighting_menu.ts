import { Game } from "./shared";
import "./lighting_menu.css";

// All three lighting examples show the same readings in the same place.
export function showLightingMenu(
    cssId: string,
    controls: Game.Html.HtmlElement[],
    footer: Game.Html.HtmlElement,
) {
    const canvas = Game.getCanvas();
    const renderer = new Game.Html.Value({
        preText: "Renderer",
        value: canvas.getRenderer().type === "webgpu" ? "WebGPU" : "2D canvas",
    });
    const fps = new Game.Html.Value({ preText: "FPS", value: 0 });
    const lights = new Game.Html.Value({ preText: "Lights", value: 0 });
    const performanceRow = new Game.Html.HtmlContainer({
        cssClass: "performance",
        children: [footer, renderer, fps, lights],
    });
    const menu = new Game.Html.HtmlContainer({
        cssClass: "LightingMenu",
        cssId,
        children: [...controls, performanceRow],
    });
    menu.container.style.maxWidth = `${canvas.width}px`;
    canvas.getHtmlCanvasElement().classList.add("LightingField");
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
}
