import { showExampleMenu } from "../example_menu";
import { Game, exampleRenderer, runOnLoad } from "../shared";
import "./culling.css";

const WIDTH = 672;
const HALF = 224;
const COLUMNS = 15;
const STEP = 0.2; // Make the motion between logic steps easy to see.

runOnLoad(async () => {
    await Game.init({
        container: document.body,
        width: WIDTH,
        height: HALF * 2,
        renderer: exampleRenderer,
        label: "Two identical views of scaling bars, rotating arms and moving diamonds. Only the upper view skips offscreen objects.",
    });
    const canvas = Game.getCanvas();
    const camera = (canvas.camera = new Game.Camera({
        width: WIDTH,
        height: HALF * 2,
    }));
    const field = Game.getCanvasContainer();
    field.classList.add("Culling");
    const animate: ((seconds: number) => void)[] = [];

    for (const cull of [true, false]) {
        const top = cull ? 0 : HALF;
        const counter = new Counter(cull);
        field.appendChild(counter.label.container);
        for (let i = 0; i < COLUMNS; i++) {
            const x = WIDTH / 2 + (i - (COLUMNS - 1) / 2) * 96;
            const bar = new Marker(counter, "bar", 76, 16, "#63e4bd");
            bar.setPosition(x, top + 72);
            const arm = new Marker(counter, "arm", 64, 14, "#ffc368");
            arm.setPosition(x, top + 131);
            const diamond = new Marker(counter, "diamond", 23, 23, "#b29bff");
            diamond.rotation = Math.PI / 4;
            const group = new Game.Container({
                x,
                y: top + 191,
                children: diamond,
            });

            // Culling is an option on direct canvas children, including entire containers.
            bar.cullable = arm.cullable = group.cullable = cull;
            canvas.addChild(bar, arm, group);
            animate.push((seconds) => {
                const phase = seconds * 3 + i;
                bar.scaleX = 0.6 + 0.4 * Math.cos(phase);
                arm.rotation = phase;
                diamond.x = 28 * Math.sin(phase);
            });
        }
        canvas.addChild(counter);
    }

    function position(seconds: number) {
        camera.x = WIDTH / 2 + 320 * Math.sin(seconds * 0.5);
        for (const move of animate) move(seconds);
    }

    let time = 0;
    function restart() {
        time = 0;
        Game.setFixedTimestep(STEP);
        position(time);
    }
    restart();
    Game.addToGameLoop((dt) => {
        time += dt;
        position(time);
    });

    // The HTML controls keep working even while the simulation is frozen.
    let paused = false;
    let slow = false;
    const speed = () => Game.setTimeScale(paused ? 0 : slow ? 0.2 : 1);
    const pause = new Game.Html.Button({
        value: "Pause",
        callback(button) {
            paused = !paused;
            button.setValue(paused ? "Resume" : "Pause");
            speed();
        },
    });
    const motion = new Game.Html.Button({
        value: "Slow motion",
        callback(button) {
            slow = !slow;
            button.element.setAttribute("aria-pressed", String(slow));
            speed();
        },
    });
    motion.element.setAttribute("aria-pressed", "false");
    showExampleMenu(
        "Watch the edges. Both views should match as the bars change size, the arms turn and the diamonds move inside their groups.",
        pause,
        motion,
        new Game.Html.Button({ value: "Restart", callback: restart }),
    );
});

// Count the objects that actually drew, including the ones outside the lower view.
class Counter extends Game.Element {
    readonly label: Game.Html.Value;
    drawn = 0;

    constructor(private readonly cull: boolean) {
        super();
        this.label = new Game.Html.Value({
            cssClass: "Culling-label",
            preText: cull ? "Culling on" : "Culling off",
            value: "",
        });
    }

    drawElement() {
        this.label.setValue(this.drawn + " / " + COLUMNS * 3 + " drawn");
        this.drawn = 0;
    }

    clone() {
        return new Counter(this.cull);
    }
}

class Marker extends Game.Rectangle {
    constructor(
        private readonly counter: Counter,
        private readonly kind: "bar" | "arm" | "diamond",
        width: number,
        height: number,
        color: string,
    ) {
        super({ width, height, color });
    }

    override drawElement(renderer: Game.Renderer) {
        this.counter.drawn++;
        renderer.save();
        this._applyTransform(renderer);
        const ink = "#101622";
        if (this.kind === "arm") {
            renderer.fillRect(-25, -3, 50, 6, this.color);
            for (const x of [-25, 25]) renderer.fillCircle(x, 0, 7, this.color);
            renderer.fillCircle(0, 0, 6, this.color);
            renderer.fillCircle(0, 0, 3, ink);
        } else {
            renderer.fillRect(
                -this.halfWidth,
                -this.halfHeight,
                this.width,
                this.height,
                this.color,
            );
            if (this.kind === "bar") {
                for (const x of [-19, 0, 19])
                    renderer.fillRect(x - 1, -8, 2, 16, ink);
            } else renderer.fillRect(-5, -5, 10, 10, ink);
        }
        renderer.restore();
    }
}
