// Resolve both public entries through the package's exports, after building dist/.
import * as Game from "@drk4/game-engine";
import { RecordingRenderer } from "@drk4/game-engine/testing";

const renderer: Game.Renderer = new RecordingRenderer("webgpu");
new Game.Light({ radius: 24 }).draw(renderer);

new Game.Html.Range({
    min: 0,
    max: 100,
    value: 50,
    onInput: (slider, value) => slider.setValue(value),
});
