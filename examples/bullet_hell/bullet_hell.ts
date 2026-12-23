import { Game, exampleRenderer, runOnLoad } from "../shared";
import { Starfield } from "./starfield";

// A stress test: 3 ships fire spirals of bullets, keeping up to 50,000 of them on the screen, and the player (which
// follows the mouse) is hit by them. Switch the renderer on the examples page to compare how fast each one draws them.
// Behind them, a 3D starfield that the game renders on the GPU itself (`Game.GPUDrawing`), which the 2d context draws
// more simply (switch it off to compare the renderers with the bullets only).

const WIDTH = 600;
const HEIGHT = 600;

// the collision categories: the bullets only collide with the player (not with each other, nor the ships)
const PLAYER = 1;
const BULLET = 2;

const ARMS = 6; // the arms of each ship's spiral
const SPEEDS = [90, 130, 170]; // the bullets' speeds (pixels per second), one type of bullet for each

runOnLoad(function () {
    const preload = new Game.Preload({ saveGlobal: true });

    preload.addEventListener("complete", start);
    preload.loadManifest(
        [
            { id: "ship_one", path: "ship_one_1.png" },
            { id: "ship_two", path: "ship_two_1.png" },
            { id: "ship_three", path: "ship_three_1.png" },
        ],
        "../assets/images/",
    );
});

async function start() {
    await Game.init({
        container: document.body,
        width: WIDTH,
        height: HEIGHT,
        renderer: exampleRenderer,
        pointerEvents: { preventScroll: true, elements: false },
        // only the bullets near the player are compared with it
        collision: new Game.CollisionDetection.SpatialPartition({
            canvasWidth: WIDTH,
            canvasHeight: HEIGHT,
            partitions: 20,
        }),
    });

    const canvas = Game.getCanvas();
    const background = new Game.Rectangle({
        x: WIDTH / 2,
        y: HEIGHT / 2,
        width: WIDTH,
        height: HEIGHT,
        color: "#0b0f1e",
    });
    const starfield = new Starfield(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT);
    const bullets = new Game.Container(); // the bullets of all the ships (to count them)
    const ships = [
        new Ship("ship_one", 150, 90, "#ff5d8f", 1, bullets),
        new Ship("ship_two", 300, 150, "#5ee7ff", -1, bullets),
        new Ship("ship_three", 450, 90, "#ffd84d", 1, bullets),
    ];
    const player = new Game.Circle({
        x: WIDTH / 2,
        y: HEIGHT - 80,
        radius: 5,
        color: "white",
        category: PLAYER,
        collidesWith: BULLET,
    });

    // drawn in this order (the ships on top of their bullets)
    Game.addElement(background);
    Game.addElement(starfield);
    Game.addElement(bullets);
    Game.addElement(ships);
    Game.addElement(player);

    // the player follows the mouse (or a finger), and the bullets that hit it are gone
    let hits = 0;

    function aim({ x, y, event }: Game.PointerData) {
        if (!event.isPrimary) return;
        player.x = Math.min(Math.max(x, 0), WIDTH);
        player.y = Math.min(Math.max(y, 0), HEIGHT);
    }
    canvas.addEventListener("pointerdown", aim);
    canvas.addEventListener("pointermove", aim);
    player.addEventListener("collision", function (data) {
        hits++;
        data.collidedWith.destroy();
    });

    // the controls, and what each update costs
    const menu = new Game.Html.HtmlContainer({ cssId: "BulletHell-menu" });
    let target = 5000;

    const range = new Game.Html.Range({
        preText: "Bullets",
        min: 1000,
        max: 50000,
        step: 1000,
        value: target,
        onChange: function (button) {
            target = button.getValue();
        },
    });
    const starfieldButton = new Game.Html.Boolean({
        preText: "3D background",
        value: true,
        callback: function (button) {
            starfield.visible = (button as Game.Html.Boolean).getValue();
        },
    });
    const rendererValue = new Game.Html.Value({
        preText: "Renderer:",
        value: canvas.getRenderer().type === "webgpu" ? "WebGPU" : "2D canvas",
    });
    const countValue = new Game.Html.Value({ preText: "On screen:", value: 0 });
    const fpsValue = new Game.Html.Value({ preText: "FPS:", value: 0 });
    const logicValue = new Game.Html.Value({ preText: "Logic:", value: "-" });
    const drawValue = new Game.Html.Value({ preText: "Draw:", value: "-" });
    const hitsValue = new Game.Html.Value({ preText: "Hits:", value: 0 });

    menu.addChild(range, starfieldButton, rendererValue, countValue, fpsValue);
    menu.addChild(logicValue, drawValue, hitsValue);
    Object.assign(menu.container.style, {
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: "4px 18px",
        padding: "8px",
        fontFamily: "system-ui, sans-serif",
    });
    document.body.appendChild(menu.container);

    // time the logic (from the start of each update) and the drawing (on the CPU: the GPU draws after it, which the
    // FPS shows), and show their averages twice a second
    let logicStart = 0;
    let logicTime = 0;
    let drawTime = 0;
    let frames = 0;
    let lastShown = performance.now();
    const drawCanvas = canvas.draw.bind(canvas);

    canvas.draw = function () {
        const drawStart = performance.now();

        logicTime += drawStart - logicStart;
        drawCanvas();
        drawTime += performance.now() - drawStart;
        frames++;
    };

    Game.addToGameLoop(
        function () {
            const now = performance.now();

            if (frames > 0) {
                fpsValue.setValue(
                    Math.round((frames * 1000) / (now - lastShown)),
                );
                logicValue.setValue((logicTime / frames).toFixed(1) + " ms");
                drawValue.setValue((drawTime / frames).toFixed(1) + " ms");
            }

            countValue.setValue(bullets.getAllChildren().length);
            hitsValue.setValue(hits);

            lastShown = now;
            logicTime = 0;
            drawTime = 0;
            frames = 0;
        },
        { delay: 0.5 },
    );

    // the game loop calls the last one added first, so this one starts each update
    Game.addToGameLoop(function (deltaTime) {
        logicStart = performance.now();

        // fire the bullets that are missing (the others left the screen), up to the target in about a second, so a
        // bigger target comes in waves
        const missing = target - bullets.getAllChildren().length;
        const count = Math.min(missing, Math.ceil(target * deltaTime));

        for (let a = 0; a < count; a++) {
            ships[a % ships.length].fire();
        }

        for (const ship of ships) {
            ship.turn(deltaTime);
        }
    });
}

/**
 * An enemy ship, which goes from side to side, firing bullets in a spiral.
 */
class Ship extends Game.Bitmap {
    movement: Game.Movement;
    weapon: Game.Weapon;
    bulletTypes: number[] = []; // a type of bullet for each speed
    spin = 0; // the angle of the spiral
    direction: number; // which way the spiral turns (1 or -1)
    shots = 0; // in this update

    /**
     * @param bulletContainer Where the weapon adds the bullets.
     */
    constructor(
        image: string,
        x: number,
        y: number,
        color: string,
        direction: number,
        bulletContainer: Game.Container,
    ) {
        super({ x: x, y: y, image: Game.Preload.get(image) });

        this.scaleX = 3;
        this.scaleY = 3;
        this.direction = direction;
        this.logicEnabled = true;
        this.movement = new Game.Movement({ element: this, movementSpeed: 40 });
        this.movement.moveLoop([
            { x: x - 60, y: y },
            { x: x + 60, y: y },
        ]);
        this.weapon = new Game.Weapon({
            element: this,
            bulletContainer: bulletContainer,
            category: BULLET,
            collidesWith: PLAYER,
        });

        for (const speed of SPEEDS) {
            const bullet = new Game.Bullet({
                movementSpeed: speed,
                children: new Game.Circle({ radius: 3, color: color }),
            });

            this.bulletTypes.push(this.weapon.addBulletType(bullet));
        }
    }

    /**
     * Fire the next bullet of the spiral: each one on the next arm, and a bit to the side of the ones before it on
     * that arm in this update (so many bullets in an update fan out), with the speeds in turn.
     */
    fire() {
        const arm = this.shots % ARMS;
        const fan = Math.floor(this.shots / ARMS);
        const angle =
            this.spin + (arm * 2 * Math.PI) / ARMS + (fan % 24) * 0.02;
        const type = this.bulletTypes[fan % this.bulletTypes.length];

        this.weapon.forceFire(angle, type);
        this.shots++;
    }

    /**
     * Turn the spiral (and start a new fan).
     */
    turn(deltaTime: number) {
        this.spin += this.direction * 0.8 * deltaTime;
        this.shots = 0;
    }

    override logic(deltaTime: number) {
        this.movement.logic(deltaTime);
    }
}
