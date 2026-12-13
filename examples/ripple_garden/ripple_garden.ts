import { Game, exampleRenderer, runOnLoad } from "../shared";
import { showLightingMenu } from "../lighting_menu";
import {
    flower,
    foliage,
    HEIGHT,
    MOON,
    PADS,
    pondBed,
    stillFlower,
    WIDTH,
} from "./pond";
import { MAX_RIPPLES, Ripple } from "./ripples";
import { Water } from "./water";
import "./menu.css";

// A ripple opens each lily it reaches. Both renderers draw the same lights,
// sparks and flowers. With WebGPU the waves also refract the pond bed.
class Lily {
    lit = false;
    open = 0;
    drawing = new Game.Drawing2D((ctx) => flower(ctx, this.open));

    constructor(
        readonly x: number,
        readonly y: number,
    ) {}

    update(dt: number) {
        const open = this.lit ? Math.min(this.open + dt * 2, 1) : 0;
        if (open !== this.open) {
            this.open = open;
            this.drawing.redraw();
        }
    }
}

class Pond extends Game.Rectangle {
    readonly water = new Water(pondBed());
    readonly plants = foliage();
    readonly bud = stillFlower(0);
    readonly bloom = stillFlower(1);
    readonly lilies = PADS.map(([x, y]) => new Lily(x, y));

    constructor() {
        super({
            x: WIDTH / 2,
            y: HEIGHT / 2,
            width: WIDTH,
            height: HEIGHT,
            color: "#09132f",
        });
    }

    override drawElement(renderer: Game.Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        renderer.translate(-WIDTH / 2, -HEIGHT / 2);
        renderer.drawGPU(0, 0, WIDTH, HEIGHT, this.water);
        renderer.draw2D(0, 0, WIDTH, HEIGHT, this.plants);

        const t = this.water.time;
        for (const lily of this.lilies) {
            renderer.save();
            renderer.translate(lily.x, lily.y + 1.5 * Math.sin(t * 2 + lily.x));
            const petals =
                lily.open === 0
                    ? this.bud
                    : lily.open === 1
                      ? this.bloom
                      : lily.drawing;
            renderer.draw2D(-50, -50, 100, 100, petals);
            if (lily.lit) {
                renderer.drawLight(
                    0,
                    0,
                    105,
                    "#ffbc65",
                    1.6 + 0.3 * Math.sin(t * 3 + lily.y),
                    1.7,
                );
            }
            renderer.restore();
        }

        // Fireflies drift just above the water.
        for (let i = 0; i < 18; i++) {
            const x = 30 + ((i * 173) % 580) + 25 * Math.sin(t * 0.6 + i);
            const y = 32 + ((i * 79) % 405) + 14 * Math.cos(t + i * 5);
            const pulse = 0.5 + 0.5 * Math.sin(t * 2 + i * 9);
            renderer.fillCircle(x, y, 1 + pulse, "#fffac8");
            renderer.drawLight(x, y, 28, "#ffed77", pulse * 2, 2);
        }
        renderer.restore();
    }
}

const DEFAULT_REACH = 160;
const DEFAULT_SPARKS = 16;
const HINT = "Tap or drag to open the lilies";

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: WIDTH,
        height: HEIGHT,
        label: "Ripple Garden. Tap the pond or use the Ripple button to open the lilies.",
        renderer: exampleRenderer,
    });
    const canvas = Game.getCanvas();
    canvas.ambientLight = "#a0c1ee";
    const pond = new Pond();
    const { water, lilies } = pond;
    const effects = new Game.Container();
    Game.addElement([
        pond,
        new Game.Light({
            ...MOON,
            radius: 220,
            color: "#fffbdf",
            intensity: 0.9,
        }),
        effects,
    ]);

    const blooms = new Game.Html.Value({
        preText: "Blooms",
        value: `0 / ${lilies.length}`,
    });
    blooms.container.setAttribute("role", "status");
    const hint = new Game.Html.Value({ value: HINT });
    const ripple = new Game.Html.Button({
        cssClass: "ripple",
        value: "Ripple",
        callback() {
            // The keyboard can reach every lily, even with a short ripple.
            const pad =
                lilies.find((lily) => !lily.lit) ??
                lilies[Math.floor(Math.random() * lilies.length)];
            drop(pad.x, pad.y);
        },
    });
    const rain = new Game.Html.Boolean({ preText: "Rain", value: false });
    const reach = new Game.Html.Range({
        preText: "Ripple reach",
        min: 60,
        max: 240,
        step: 10,
        value: DEFAULT_REACH,
    });
    const sparks = new Game.Html.Range({
        preText: "Sparks",
        min: 0,
        max: 48,
        value: DEFAULT_SPARKS,
    });
    let untilRain = 0;
    const reset = new Game.Html.Button({
        value: "Reset",
        callback() {
            rain.setValue(false);
            reach.setValue(DEFAULT_REACH);
            sparks.setValue(DEFAULT_SPARKS);
            hint.setValue(HINT);
            untilRain = 0;
            water.waves.length = 0;
            effects.destroyAllChildren();
            for (const lily of lilies) {
                lily.lit = false;
            }
            blooms.setValue(`0 / ${lilies.length}`);
        },
    });
    showLightingMenu(
        "RippleGarden-menu",
        [
            new Game.Html.HtmlContainer({
                cssClass: "controls",
                children: [blooms, rain, ripple, reset],
            }),
            new Game.Html.HtmlContainer({
                cssClass: "sliders",
                children: [reach, sparks],
            }),
        ],
        hint,
    );

    function drop(x: number, y: number) {
        // The shader reserves a fixed number of wave slots.
        if (water.waves.length === MAX_RIPPLES) {
            water.waves.shift();
        }
        water.waves.push(new Ripple(x, y, reach.getValue()));
        effects.addChild(
            new Game.Flash({
                x,
                y,
                radius: 46,
                color: "#72faff",
                intensity: 2,
                duration: 0.6,
                spread: 3,
            }),
        );
    }

    function hit(lily: Lily) {
        const { x, y } = lily;
        if (!lily.lit) {
            lily.lit = true;
            const count = lilies.filter((pad) => pad.lit).length;
            blooms.setValue(`${count} / ${lilies.length}`);
            if (count === lilies.length) {
                hint.setValue("All the lilies are in bloom!");
            }
        }
        effects.addChild(
            new Game.Flash({
                x,
                y,
                radius: 76,
                color: "#ffd99d",
                intensity: 3,
                duration: 0.8,
                spread: 1.8,
            }),
        );
        if (sparks.getValue() > 0) {
            effects.addChild(
                new Game.Sparks({
                    x,
                    y,
                    count: sparks.getValue(),
                    color: "#fff5b8",
                    lightColor: "#ffb054",
                    distance: 79,
                    duration: 1.2,
                    size: 2,
                    light: 22,
                }),
            );
        }
    }

    const field = canvas.getHtmlCanvasElement();
    field.style.touchAction = "none";
    field.style.cursor = "crosshair";
    let lastDrop = 0;
    function touch(event: PointerEvent) {
        const rect = field.getBoundingClientRect();
        const x = ((event.clientX - rect.left) * WIDTH) / rect.width;
        const y = ((event.clientY - rect.top) * HEIGHT) / rect.height;
        if (canvas.isInCanvas(x, y)) {
            drop(x, y);
            lastDrop = water.time;
        }
    }
    field.addEventListener("pointerdown", (event) => {
        if (event.button === 0) {
            field.setPointerCapture(event.pointerId);
            touch(event);
        }
    });
    field.addEventListener("pointermove", (event) => {
        if (
            field.hasPointerCapture(event.pointerId) &&
            water.time - lastDrop > 0.16
        ) {
            touch(event);
        }
    });

    Game.addToGameLoop((dt) => {
        water.time += dt;
        if (rain.getValue()) {
            untilRain -= dt;
            if (untilRain <= 0) {
                drop(Math.random() * WIDTH, Math.random() * HEIGHT);
                untilRain = 0.32;
            }
        }
        for (const wave of water.waves) {
            wave.advance(dt, lilies, hit);
        }
        water.waves = water.waves.filter((wave) => wave.strength > 0);
        for (const lily of lilies) {
            lily.update(dt);
        }
    });
});
