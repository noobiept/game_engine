import { showExampleMenu } from "../example_menu";
import { Game, eventPosition, exampleRenderer, runOnLoad } from "../shared";

const BLUE = "#77beff";

const CATEGORIES = {
    player: 1,
    enemy: 2,
};

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        renderer: exampleRenderer,
        label: "Move the blue block over the red shapes to test their transformed bounds.",
    });

    // container for the enemy units
    const enemiesContainer = new Game.Container({
        x: 100,
        y: 100,
    });
    enemiesContainer.scaleX = 2;
    Game.addElement(enemiesContainer);

    const enemy1 = new Enemy(110, 130);
    enemy1.scaleX = 0.7;
    Game.addElement(enemy1);

    const enemy2 = new Enemy(100, 100);
    enemy2.rotation = -Math.PI / 4;
    enemy2.scaleY = 2;
    enemiesContainer.addChild(enemy2);

    const label = {
        color: "#c7d3e7",
        fontFamily: "system-ui",
        fontSize: 15,
        textAlign: "center",
    } as const;
    Game.addElement([
        new Game.Text({ ...label, x: 110, y: 76, text: "Scaled to 70% width" }),
        new Game.Text({
            ...label,
            x: 278,
            y: 264,
            text: "Rotated in a scaled group",
        }),
    ]);

    const player = new Player(200, 200);
    Game.addElement(player);
    const canvas = Game.getCanvas().getHtmlCanvasElement();
    canvas.classList.add("Interactive");

    // Keep the initial position until the pointer actually enters the board.
    function move(event: PointerEvent) {
        const { x, y } = eventPosition(event);
        player.setPosition(x, y);
    }
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerdown", move);

    const transform = new Game.Html.Value({
        cssClass: "ExampleReading",
        value: "",
    });
    let degrees = 0;
    function rotate() {
        degrees = (degrees + 30) % 360;
        player.rotateDegrees(degrees);
    }
    function reset() {
        player.setPosition(200, 200);
        player.scaleX = player.scaleY = 1;
        degrees = 0;
        player.rotateDegrees(0);
    }
    showExampleMenu(
        "Click or tap the board. Gold marks contact. Press R to rotate or use the arrows to resize.",
        transform,
        new Game.Html.Button({ value: "Rotate", callback: rotate }),
        new Game.Html.Button({ value: "Reset", callback: reset }),
    );

    const keys = new Game.Keyboard({
        narrower: "ArrowLeft",
        wider: "ArrowRight",
        shorter: "ArrowUp",
        taller: "ArrowDown",
        rotate: "KeyR",
        fire: "Space",
    });
    let touching = false;
    player.addEventListener("collision", ({ bullet }) => {
        if (!bullet) {
            touching = true;
            player.color = "#ffda8b";
        }
    });

    function showTransform() {
        transform.setValue(
            `${touching ? "Overlap" : "Clear"} · ${degrees}° · Scale ${player.scaleX} × ${player.scaleY}`,
        );
    }

    Game.addToGameLoop(() => {
        if (keys.wasPressed("rotate")) rotate();
        if (keys.wasPressed("narrower"))
            player.scaleX = Math.max(0.25, player.scaleX - 0.25);
        if (keys.wasPressed("wider"))
            player.scaleX = Math.min(4, player.scaleX + 0.25);
        if (keys.wasPressed("shorter"))
            player.scaleY = Math.max(0.25, player.scaleY - 0.25);
        if (keys.wasPressed("taller"))
            player.scaleY = Math.min(4, player.scaleY + 0.25);
        if (keys.wasPressed("fire")) player.weapon.forceFire();

        // The game loop runs collision detection after these callbacks.
        touching = false;
        player.color = BLUE;
        queueMicrotask(showTransform);
    });
});

class Player extends Game.Rectangle {
    weapon: Game.Weapon;

    constructor(x: number, y: number) {
        super({
            x: x,
            y: y,
            width: 36,
            height: 20,
            color: BLUE,
            category: CATEGORIES.player,
            collidesWith: CATEGORIES.enemy,
        });

        this.logicEnabled = true;
        this.weapon = new Game.Weapon({
            element: this,
            bulletContainer: Game.getCanvas(),
        });
    }

    override logic(deltaTime: number) {
        this.weapon.logic(deltaTime);
    }
}

class Enemy extends Game.Rectangle {
    constructor(x: number, y: number) {
        super({
            x: x,
            y: y,
            width: 38,
            height: 38,
            color: "#ff8585",
            category: CATEGORIES.enemy,
        });
    }
}
