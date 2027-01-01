import { Game } from "../shared";
import { scoreboard, showMenu } from "./display";
import { appleBursts, Food } from "./food";
import { Snake } from "./snake";

const CELLS = 25;
let best = 0; // longest snake this visit

function startControls(scene: Game.Scene) {
    const controls = scene.createInput({
        play: ["Space", "GamepadA", "GamepadStart"],
    });
    const play = () => Game.setScene(new Play());
    // A swipe can end on the same canvas after the game-over menu appears.
    const host = Game.getCanvasContainer();
    let pressed: number | undefined;
    scene.listen(host, "pointerdown", (event) => {
        if (event.button === 0 && event.isPrimary) pressed = event.pointerId;
    });
    scene.listen(host, "pointercancel", (event) => {
        if (event.pointerId === pressed) pressed = undefined;
    });
    // WebKit can give the following click a different ID from the touch.
    scene.listen(host, "pointerup", (event) => {
        if (event.button === 0 && event.pointerId === pressed) play();
    });
    scene.listen(host, "click", ({ detail }) => {
        if (detail === 0) play(); // keyboard or assistive technology
    });
    scene.addToGameLoop(() => {
        if (controls.wasPressed("play")) play();
    });
}

export class Start extends Game.Scene {
    override enter() {
        showMenu(this);
        startControls(this);
    }
}

export class GameOver extends Game.Scene {
    constructor(
        private readonly length: number,
        private readonly time: number,
    ) {
        super();
    }

    override enter() {
        best = Math.max(best, this.length);
        showMenu(this, { length: this.length, best, time: this.time });
        startControls(this);
    }
}

export class Play extends Game.Scene {
    override enter() {
        const grid = new Game.ElementGrid({
            squareSize: Game.getCanvas().width / CELLS,
            columns: CELLS,
            lines: CELLS,
        });
        const snake = new Snake(this, grid, { column: 7, line: 12, length: 4 });
        const burst = appleBursts(this);
        const { pause, paused, update } = scoreboard(this, best);
        update(snake.length);

        const feed = (column: number, line: number) => {
            const food = new Food(grid.squareSize);
            this.addElement(food);
            grid.add(food, column, line);
        };
        feed(15, 12); // a first apple in sight, straight ahead
        this.addToGameLoop(
            () => {
                const position = grid.getRandomEmptyPosition();
                if (position) feed(position.column, position.line);
            },
            { delay: 1 },
        );

        this.addToGameLoop(
            () => {
                const length = snake.length;
                if (!snake.move()) {
                    Game.setScene(
                        new GameOver(length, this.elapsedMilliseconds),
                    );
                    return;
                }
                if (snake.length > length) burst(snake.head);
                update(snake.length);
            },
            { delay: 0.1 },
        );

        // The most recently added callback runs first, before the next move.
        this.controls(snake, pause, paused);
    }

    private controls(
        snake: Snake,
        pause: HTMLButtonElement,
        paused: HTMLElement,
    ) {
        const steering = this.createInput({
            left: ["KeyA", "ArrowLeft", "GamepadLeft", "GamepadLeftStickLeft"],
            right: [
                "KeyD",
                "ArrowRight",
                "GamepadRight",
                "GamepadLeftStickRight",
            ],
            up: ["KeyW", "ArrowUp", "GamepadUp", "GamepadLeftStickUp"],
            down: ["KeyS", "ArrowDown", "GamepadDown", "GamepadLeftStickDown"],
        });
        const menu = this.createInput(
            { pause: ["KeyP", "GamepadStart"] },
            { whilePaused: true },
        );
        menu.bindButton("pause", pause);
        let start: Game.PointerData | undefined;
        this.addToGameLoop(
            () => {
                if (menu.wasPressed("pause")) {
                    this.paused = !this.paused;
                    // The scene clears steering. Drop turns and gestures already in progress too.
                    snake.clearTurns();
                    start = undefined;
                    pause.textContent = this.paused ? "Resume" : "Pause";
                    paused.hidden = !this.paused;
                }
                if (!this.paused) {
                    for (const direction of steering.getPresses())
                        snake.turn(direction);
                }
            },
            { whilePaused: true },
        );

        const canvas = Game.getCanvas();
        this.listen(canvas, "pointerdown", (event) => {
            if (!this.paused && !start && event.event.button === 0)
                start = event;
        });
        // Turn as soon as a swipe crosses a cell. Keep dragging to turn again.
        const swipe = (event: Game.PointerData) => {
            if (start?.pointerId !== event.pointerId) return;
            const dx = event.canvasX - start.canvasX;
            const dy = event.canvasY - start.canvasY;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < canvas.width / CELLS)
                return;
            if (Math.abs(dx) > Math.abs(dy))
                snake.turn(dx < 0 ? "left" : "right");
            else snake.turn(dy < 0 ? "up" : "down");
            start = event;
        };
        this.listen(canvas, "pointermove", swipe);
        this.listen(canvas, "pointerup", (event) => {
            swipe(event);
            if (event.pointerId === start?.pointerId) start = undefined;
        });
        this.listen(canvas, "pointercancel", (event) => {
            if (event.pointerId === start?.pointerId) start = undefined;
        });
    }
}
