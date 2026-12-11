import { Game, exampleRenderer, runOnLoad } from "../shared";

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        renderer: exampleRenderer,
    });

    const time = new Game.Text({
        x: 200,
        y: 300,
        textAlign: "center",
    });
    const frame = new Game.Text({
        x: 200,
        y: 100,
        textAlign: "center",
    });

    Game.addElement(time);
    Game.addElement(frame);

    let countTime = 0;
    let countFrames = 0;

    // called every tick/frame
    Game.addToGameLoop(
        function () {
            countFrames++;

            frame.text = countFrames + " frames";
        },
        { delay: 0 },
    );

    // called every second
    Game.addToGameLoop(
        function () {
            console.log(countFrames);
            countTime++;
            countFrames = 0;

            time.text = countTime + " seconds";
        },
        { delay: 1 },
    );
});
