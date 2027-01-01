import { Game, exampleRenderer, runOnLoad } from "../shared";
import { Play } from "./play";
import "./2048.css";

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        pointerEvents: { elements: false, preventScroll: true },
        label: "2048. Slide the blocks with the arrow keys, WASD, the D-pad or a swipe.",
        renderer: exampleRenderer,
        sound: false,
    });

    Game.setScene(new Play());
});
