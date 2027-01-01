import { Game, exampleRenderer, runOnLoad } from "../shared";
import { Start } from "./scenes";
import "./snake.css";

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 500,
        height: 500,
        renderer: exampleRenderer,
        sound: false,
        pointerEvents: { elements: false, preventScroll: true },
        label: "Snake. Swipe, use the arrow keys, WASD or a gamepad to steer. P pauses.",
    });
    const host = Game.getCanvasContainer();
    host.classList.add("Snake");
    const hint = document.createElement("footer");
    hint.textContent = "Swipe, arrows, WASD or D-pad · P pauses";
    host.append(hint);
    Game.setScene(new Start());
});
