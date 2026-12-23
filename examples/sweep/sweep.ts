import { showExampleMenu } from "../example_menu";
import { Game, exampleRenderer, runOnLoad } from "../shared";

const STEP = 1 / 20;
const TRAVEL = { x: 40, y: 0 };
const START = 20;
const STEPS = 14;
const INK = "#101622";
const READY = "#52647e";

runOnLoad(async () => {
    await Game.init({
        container: document.body,
        width: 600,
        height: 260,
        renderer: exampleRenderer,
        backgroundColor: INK,
        label: "Two piercing shots travel through the same six targets. Each target is numbered on its first hit.",
        startPaused: true,
    });
    Game.setTimeScale(0.2);
    const samples = lane(0, false);
    const swept = lane(130, true);
    const result = new Game.Html.Value({
        cssClass: "ExampleReading",
        value: "",
    });
    let step = 0;

    function display() {
        result.setValue(
            `Step ${Math.min(step, STEPS)} / ${STEPS} · Overlap ${samples.hits.size} · Sweep ${swept.hits.size}`,
        );
    }
    function restart() {
        Game.setFixedTimestep(STEP); // discard any fraction of the previous step
        step = 0;
        samples.reset();
        swept.reset();
        display();
    }
    Game.addToGameLoop(() => {
        if (++step > STEPS) {
            if (step >= STEPS + 5) restart(); // leave the result on screen
            return;
        }
        samples.advance();
        swept.advance();
        display();
    });

    const pause = new Game.Html.Button({
        value: "Pause",
        callback() {
            if (Game.isGameLoopRunning()) stop();
            else play();
        },
    });
    function stop() {
        Game.stopGameLoop();
        pause.setValue("Resume");
    }
    function play() {
        Game.startGameLoop();
        pause.setValue("Pause");
    }
    showExampleMenu(
        "Dots mark the shot’s position at each update. The sweep also checks the path between dots. Numbers show the order of hits.",
        result,
        pause,
        new Game.Html.Button({
            value: "Next step",
            callback() {
                stop();
                if (step >= STEPS) restart();
                Game.step(STEP);
            },
        }),
        new Game.Html.Button({
            value: "Replay",
            callback() {
                restart();
                play();
            },
        }),
    );
    restart();
    play();
});

function lane(top: number, swept: boolean) {
    const y = top + 83;
    const color = swept ? "#79ebce" : "#ffc368";
    const canvas = Game.getCanvas();
    canvas.addChild(
        new Game.Rectangle({
            x: 300,
            y: top + 20,
            width: 600,
            height: 40,
            color: "#1b263a",
        }),
        new Game.Text({
            x: START,
            y: top + 20,
            text: swept ? "Swept path" : "Overlap at each step",
            fontFamily: "system-ui",
            fontSize: 18,
            textBaseline: "middle",
            color,
        }),
        new Game.Rectangle({
            x: 300,
            y,
            width: 560,
            height: 1,
            color: "#35435c",
        }),
    );
    for (let i = 0; i <= STEPS; i++) {
        canvas.addChild(
            new Game.Circle({
                x: START + TRAVEL.x * i,
                y,
                radius: 2,
                color: "#a3b6cd",
            }),
        );
    }

    // The first target overlaps twice. Two grazes fall between samples, and one target is out of reach.
    const targets = [
        [80, 0],
        [200, 14],
        [350, 8],
        [325, -8],
        [440, -23],
        [520, -14],
    ].map(([x, offset]) => {
        const shape = new Game.Circle({
            x,
            y: y + offset,
            radius: 14,
            color: READY,
        });
        const label = new Game.Text({
            x,
            y: shape.y,
            textAlign: "center",
            textBaseline: "middle",
            color: INK,
            fontSize: 17,
        });
        canvas.addChild(shape, label);
        return { shape, label };
    });
    const shot = new Game.Rectangle({
        x: START,
        y,
        width: 20,
        height: 4,
        color: "#ffffff",
    });
    const trail = new Game.Rectangle({ y, width: TRAVEL.x, height: 2, color });
    canvas.addChild(trail, shot);

    // A piercing shot owns its hit history. Repeated overlap and re-entry both count just once.
    const hits = new Set<Game.Circle>();
    function advance() {
        trail.visible = swept;
        trail.x = shot.x + TRAVEL.x / 2;
        trail.resetInterpolation();
        if (!swept) shot.addToPosition(TRAVEL.x, TRAVEL.y);
        const contacts = [];
        for (const { shape, label } of targets) {
            if (hits.has(shape)) continue;
            const time = swept
                ? Game.CollisionDetection.sweep(shot, TRAVEL, shape)
                : shot.overlaps(shape)
                  ? 1
                  : null;
            if (time !== null) contacts.push({ shape, label, time });
        }
        if (swept) shot.addToPosition(TRAVEL.x, TRAVEL.y);
        shot.resetInterpolation(); // show the exact sampled pose
        for (const { shape, label } of contacts.sort(
            (a, b) => a.time - b.time,
        )) {
            hits.add(shape);
            shape.color = color;
            label.text = String(hits.size);
        }
    }
    function reset() {
        hits.clear();
        shot.x = START;
        shot.resetInterpolation();
        trail.visible = false;
        for (const { shape, label } of targets) {
            shape.color = READY;
            label.text = "";
        }
    }
    return { hits, advance, reset };
}
