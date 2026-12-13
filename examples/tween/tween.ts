import type { EasingName } from "@drk4/utilities";
import { Game, exampleRenderer, runOnLoad } from "../shared";

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        renderer: exampleRenderer,
    });

    const canvas = Game.getCanvas();

    // example 1
    const rect1 = new Game.Rectangle({
        x: 5,
        y: 170,
        width: 10,
        height: 10,
        color: "green",
    });
    canvas.addChild(rect1);

    const tween1 = new Game.Tween(rect1);

    tween1
        .to(
            {
                x: 395,
            },
            2,
        )
        .wait(1)
        .to(
            {
                x: 200,
                y: 395,
            },
            2,
            Game.Tween.Ease.quadIn,
        )
        .call(function () {
            console.log("Finished!");
        });
    tween1.start();

    // Mark both endpoints and leave room for backOut and elasticOut to
    // overshoot in either direction without hitting the labels or the edge.
    const from = 155;
    const to = 325;
    for (const x of [from, to]) {
        canvas.addChild(
            new Game.Rectangle({
                x,
                y: 75,
                width: 1,
                height: 140,
                color: "#bbc7d6",
            }),
        );
    }

    const eases: EasingName[] = [
        "linear",
        "quadIn",
        "quadOut",
        "cubicInOut",
        "backOut",
        "elasticOut",
        "bounceOut",
    ];

    eases.forEach(function (name, index) {
        const y = 15 + index * 20;
        const label = new Game.Text({
            x: 5,
            y: y,
            text: name,
            fontSize: 12,
            textBaseline: "middle",
        });
        const rect = new Game.Rectangle({
            x: from,
            y: y,
            width: 10,
            height: 10,
            color: "blue",
        });
        canvas.addChild(label, rect);

        // back and forth
        const race = function () {
            const ease = Game.Tween.Ease[name];

            new Game.Tween(rect)
                .to({ x: to }, 2, ease)
                .wait(1)
                .to({ x: from }, 2, ease)
                .wait(1)
                .call(race)
                .start();
        };
        race();
    });
});
