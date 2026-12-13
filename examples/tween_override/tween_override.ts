import { Game, exampleRenderer, runOnLoad } from "../shared";
import "./tween_override.css";

const WIDTH = 520;
const HEIGHT = 300;
const LEFT = 36;
const RIGHT = WIDTH - LEFT;

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: WIDTH,
        height: HEIGHT,
        renderer: exampleRenderer,
        label: "Three pulsing squares slide to the right. Click a track or press Interrupt to give them a new destination.",
    });

    const canvas = Game.getCanvas().getHtmlCanvasElement();
    canvas.classList.add("TweenOverride-field");
    const green = track(
        68,
        "#6ee4ab",
        "override: true",
        "Holds position, pulse stops",
    );
    const blue = track(
        168,
        "#77beff",
        'override: "properties"',
        "Holds position, pulse continues",
    );
    const red = track(
        268,
        "#ff8585",
        "No override",
        "Resumes the original slide",
    );
    const tracks = [green, blue, red];
    const hint = new Game.Html.Value({ value: "" });
    hint.container.setAttribute("role", "status");

    function replay() {
        hint.setValue("Click a track to redirect the 4-second slide.");
        for (const { square, marker } of tracks) {
            Game.Tween.removeTweens(square);
            marker.visible = false;
            square.x = LEFT;
            square.opacity = 1;
            pulse(square);
            new Game.Tween(square).to({ x: RIGHT }, 4).start();
        }
    }

    function interrupt(x: number) {
        // Leave time for the old slide to take over again after the short
        // move, even if the player waited to read the labels or tries again.
        if (red.marker.visible || red.square.x > RIGHT - (RIGHT - LEFT) / 4) {
            replay();
        }
        for (const { marker } of tracks) {
            marker.x = x;
            marker.visible = true;
        }
        hint.setValue("Watch red after the half-second move.");

        // Cancel everything on green, including its independent pulse.
        new Game.Tween(green.square, { override: true }).to({ x }, 0.5).start();
        // Take x away from the original slide, leaving the pulse alone.
        new Game.Tween(blue.square, { override: "properties" })
            .to({ x }, 0.5)
            .start();
        // Both moves still write x. The newer one wins only while it runs.
        new Game.Tween(red.square)
            .to({ x }, 0.5)
            .call(() => {
                hint.setValue("Red resumes its slide. Click to try again.");
            })
            .start();
    }

    canvas.addEventListener("click", (event) => {
        const bounds = canvas.getBoundingClientRect();
        const x = ((event.clientX - bounds.left) * WIDTH) / bounds.width;
        interrupt(Math.max(LEFT, Math.min(RIGHT, x)));
    });

    const menu = new Game.Html.HtmlContainer({
        cssId: "TweenOverride-menu",
        children: [
            hint,
            new Game.Html.Button({
                value: "Interrupt",
                callback: () => interrupt(WIDTH * 0.7),
            }),
            new Game.Html.Button({ value: "Replay", callback: replay }),
        ],
    });
    menu.container.style.maxWidth = `${WIDTH}px`;
    document.body.appendChild(menu.container);
    replay();
});

function pulse(square: Game.Rectangle) {
    new Game.Tween(square)
        .to({ opacity: 0.3 }, 0.6)
        .to({ opacity: 1 }, 0.6)
        .call(() => pulse(square))
        .start();
}

function track(y: number, color: string, name: string, outcome: string) {
    const label = { y: y - 42, textBaseline: "middle", fontSize: 16 } as const;
    const square = new Game.Rectangle({
        x: LEFT,
        y,
        width: 26,
        height: 26,
        color,
    });
    const marker = new Game.Rectangle({
        y,
        width: 36,
        height: 36,
        color: "#ffda8b",
        fill: false,
    });
    Game.addElement([
        new Game.Text({
            ...label,
            x: 18,
            fontFamily: "monospace",
            color,
            text: name,
        }),
        new Game.Text({
            ...label,
            x: WIDTH - 18,
            fontFamily: "system-ui",
            textAlign: "right",
            color: "#d4dded",
            text: outcome,
        }),
        new Game.Rectangle({
            x: WIDTH / 2,
            y,
            width: RIGHT - LEFT,
            height: 2,
            color: "#38465c",
        }),
        new Game.Rectangle({
            x: RIGHT,
            y,
            width: 2,
            height: 30,
            color: "#8293ab",
        }),
        marker,
        square,
    ]);
    return { square, marker };
}
