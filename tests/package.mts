// Resolve both public entries through the package's exports, after building dist/.
import * as Game from "@drk4/game-engine";
import { RecordingRenderer } from "@drk4/game-engine/testing";

const renderer: Game.Renderer = new RecordingRenderer("webgpu");
new Game.Light({ radius: 24 }).draw(renderer);

const canvas = Game.getCanvas();
const info: Game.RendererInfo = canvas.getRenderer();
canvas.draw((frame) => frame.fillRect(0, 0, 10, 10, "red"));
canvas.collectStats = true;
canvas.backgroundColor = "#162433";
canvas.draw((frame) => frame.strokeCircle(12, 10, 5, "red", 1.5));
const stats: Readonly<Game.FrameStats> | null = info.stats;
if (stats) {
    // @ts-expect-error The last frame's snapshot is read-only.
    info.stats!.drawCalls++;
}
const point = canvas.clientToCanvas(10, 15);
new Game.Text({
    ...point,
    text: "Score",
    strokeColor: "white",
    strokeWidth: 2,
});
const light: Game.BitmapLight = {
    radius: 16,
    offsetX: 12,
    offsetY: -4,
    scaleX: 1.6,
    scaleY: 0.8,
};
const bitmap = new Game.Bitmap({ image: new Image(), light });
const distance: number = Math.hypot(bitmap.deltaX, bitmap.deltaY);
// @ts-expect-error Movement deltas are read-only.
bitmap.deltaX = distance;
// @ts-expect-error Movement deltas are read-only.
bitmap.deltaY = distance;
const sprite = new Game.Sprite({
    image: new Image(),
    frameWidth: 2,
    frameHeight: 1,
});
const pose: Game.MaskedElement = {
    element: sprite,
    mask: new Uint8Array([1, 0]),
    mirrorX: true,
};
const hit: boolean = Game.overlapsPixels(pose, bitmap);
Game.overlapsPixels(bitmap, sprite);
new Game.Container({ paused: true }).paused = false;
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
