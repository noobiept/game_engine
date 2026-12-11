import { Game, exampleRenderer, runOnLoad } from "../shared";
import { Food } from "./food";
import { Snake } from "./snake";
import { Tail } from "./tail";
import { Direction, setGameOver, setGrid } from "./state";

let GRID: Game.ElementGrid;
let SNAKE: Snake;
const ALL_FOOD: Food[] = [];
let TAIL_SIZE: Game.Text;
const COLLISION_CALLBACKS: (() => void)[] = [];

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        renderer: exampleRenderer,
    });
    setGameOver(gameOver);
    start();
});

export function start() {
    const canvas = Game.getCanvas().getHtmlCanvasElement();
    const squareSize = 10;
    const columns = 25;
    const lines = 25;

    // center the grid
    const refX = (canvas.width - squareSize * columns) / 2;
    const refY = (canvas.height - squareSize * lines) / 2;

    GRID = new Game.ElementGrid({
        squareSize: squareSize,
        columns: columns,
        lines: lines,
        refX: refX,
        refY: refY,
        background: { color: "gray", fill: false },
    });
    setGrid(GRID);

    SNAKE = new Snake({
        column: Math.round(columns / 2),
        line: Math.round(lines / 2),
        direction: Direction.right,
    });

    const fontSize = 20;

    TAIL_SIZE = new Game.Text({
        x: 0,
        y: canvas.height - fontSize,
        fontSize: fontSize,
    });
    Game.addElement(TAIL_SIZE);

    document.body.addEventListener("keydown", keyDown);

    SNAKE.addTail();
    SNAKE.addTail();
    SNAKE.addTail();

    updateTailSize();

    GRID.events.addEventListener("collision", function (data) {
        const elementA = data.element;
        const elementB = data.collidedWith;

        const constructorA = elementA.constructor;
        const constructorB = elementB.constructor;

        if (constructorA === Tail) {
            // collision between tails
            if (constructorB === Tail) {
                // this isn't executed right away since the listener will trigger during the tail's tick movement, so its better to wait for the update to finish, and then execute these functions
                // look at the functions added to the game loop
                COLLISION_CALLBACKS.push(function () {
                    gameOver();
                });
            }

            // collision between a tail and food
            else if (constructorB === Food) {
                COLLISION_CALLBACKS.push(function () {
                    SNAKE.addTail();
                    elementB.destroy();
                    updateTailSize();
                });
            }
        }

        // means A is Food, and B is Tail
        else {
            COLLISION_CALLBACKS.push(function () {
                SNAKE.addTail();
                elementA.destroy();
                updateTailSize();
            });
        }
    });

    Game.addToGameLoop(
        function () {
            SNAKE.tick();

            // one at a time, since a callback can restart the game (which clears the list)
            let callback = COLLISION_CALLBACKS.pop();

            while (callback) {
                callback();
                callback = COLLISION_CALLBACKS.pop();
            }
        },
        { delay: 0.1 },
    );

    Game.addToGameLoop(
        function () {
            const position = GRID.getRandomEmptyPosition();

            if (position !== null) {
                const food = new Food({
                    column: position.column,
                    line: position.line,
                });

                ALL_FOOD.push(food);
            }
        },
        { delay: 1 },
    );
}

export function keyDown(event: KeyboardEvent) {
    if (event.key === "a") {
        SNAKE.changeDirection(Direction.left);
    } else if (event.key === "d") {
        SNAKE.changeDirection(Direction.right);
    } else if (event.key === "w") {
        SNAKE.changeDirection(Direction.up);
    } else if (event.key === "s") {
        SNAKE.changeDirection(Direction.down);
    }
}

export function clear() {
    SNAKE.destroy();
    GRID.clear();
    setGrid(null);
    TAIL_SIZE.destroy();

    COLLISION_CALLBACKS.length = 0;

    for (let a = ALL_FOOD.length - 1; a >= 0; a--) {
        ALL_FOOD[a].destroy();
    }

    ALL_FOOD.length = 0;

    document.body.removeEventListener("keydown", keyDown);
    Game.removeAllCallbacks();
}

export function restart() {
    clear();
    start();
}

export function gameOver() {
    const canvas = Game.getCanvas().getHtmlCanvasElement();
    const fontSize = 20;

    const message = new Game.Text({
        x: canvas.width / 2,
        y: canvas.height - fontSize,
        fontSize: fontSize,
        text: "Game Over!",
        timeout: 1,
        textAlign: "center",
    });
    Game.addElement(message);

    restart();
}

function updateTailSize() {
    TAIL_SIZE.text = "Tails: " + SNAKE.getTailSize();
}
