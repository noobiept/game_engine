import { showReplay } from "../example_menu";
import { Game, exampleRenderer, runOnLoad } from "../shared";

runOnLoad(function () {
    const preload = new Game.Preload({ saveGlobal: true });

    preload.addEventListener("complete", start);
    preload.load(
        "background",
        "../assets/scrolling_bitmap/parallax-forest.png",
    );
});

async function start() {
    const width = 272;
    const height = 160;

    await Game.init({
        container: document.body,
        width: width,
        height: height,
        renderer: exampleRenderer,
    });

    const canvas1 = Game.getCanvas();
    const canvas2 = new Game.Canvas({
        width: width,
        height: height,
    });

    // since we only need to draw the background once, no need to keep re-drawing it on the game loop
    canvas2.updateOnLoop = false;
    canvas2.eventsEnabled = false;

    // add this canvas in the 0 position, which is one most to the back
    Game.addCanvas(canvas2, 0);

    // add the background to canvas2
    const background = new Game.Bitmap({
        x: width / 2,
        y: height / 2,
        image: Game.Preload.get("background"),
    });
    canvas2.addChild(background);
    canvas2.draw();

    showReplay(
        canvas1,
        "The forest is drawn once. Only the foreground moves.",
        () => {
            const rect = new Game.Rectangle({
                x: 10,
                y: height - 20,
                width: 20,
                height: 20,
                color: "red",
            });
            canvas1.addChild(rect);

            // move it across the canvas
            const move = new Game.Tween(rect);

            move.to(
                {
                    x: width - 10,
                },
                2,
            ).start();
        },
    );
}
