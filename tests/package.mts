// Resolve both public entries through the package's exports, after building dist/.
import * as Game from "@drk4/game-engine";
import { RecordingRenderer } from "@drk4/game-engine/testing";

const renderer: Game.Renderer = new RecordingRenderer("webgpu");
new Game.Light({ radius: 24 }).draw(renderer);

const canvas = Game.getCanvas();
const info: Game.RendererInfo = canvas.getRenderer();
canvas.draw((frame) => frame.fillRect(0, 0, 10, 10, "red"));
// @ts-expect-error Only draw within a frame.
info.fillRect(0, 0, 10, 10, "red");
// @ts-expect-error Destruction is managed by the game loop.
canvas._removeChildren(new Set());
// @ts-expect-error Internal collision state.
Game._getCheckNumber();
// @ts-expect-error Tests use resetGame() from the testing entry.
Game._reset();
// @ts-expect-error Sound reset is part of resetGame().
Game.Sound._reset();

new Game.Html.Range({
    min: 0,
    max: 100,
    value: 50,
    onInput: (slider, value) => slider.setValue(value),
});
