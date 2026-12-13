import { showExampleMenu } from "../example_menu";
import { Game, eventPosition, exampleRenderer, runOnLoad } from "../shared";
import { Square } from "./square";

const SIZE = 20;
const BLINKER = [
    [9, 10],
    [10, 10],
    [11, 10],
];
const GLIDER = [
    [5, 4],
    [6, 5],
    [4, 6],
    [5, 6],
    [6, 6],
];

runOnLoad(async function () {
    const width = SIZE * Square.SIZE;
    await Game.init({
        container: document.body,
        width,
        height: width,
        renderer: exampleRenderer,
        label: "Game of Life. Choose a pattern or tap cells to edit it while paused.",
    });

    const grid = new Game.ElementGrid({
        squareSize: Square.SIZE,
        columns: SIZE,
        lines: SIZE,
    });
    const canvas = Game.getCanvas().getHtmlCanvasElement();
    canvas.classList.add("Interactive");
    for (let i = 1; i < SIZE; i++) {
        const position = i * Square.SIZE;
        const color = "#29354a";
        Game.addElement([
            new Game.Rectangle({
                x: position,
                y: width / 2,
                width: 1,
                height: width,
                color,
            }),
            new Game.Rectangle({
                x: width / 2,
                y: position,
                width,
                height: 1,
                color,
            }),
        ]);
    }

    let running = false;
    let generation = 0;
    let population = 0;
    const reading = new Game.Html.Value({
        cssClass: "ExampleReading",
        value: "",
    });
    const start = new Game.Html.Button({
        value: "Start",
        callback: () => setRunning(!running),
    });
    const step = new Game.Html.Button({ value: "Step", callback: advance });
    showExampleMenu(
        "Tap cells while paused, or try a pattern. Step advances one generation.",
        reading,
        start,
        step,
        new Game.Html.Button({ value: "Clear", callback: () => load([]) }),
        new Game.Html.HtmlContainer({
            cssClass: "ExampleRow",
            children: [
                new Game.Html.Button({
                    value: "Blinker",
                    callback: () => load(BLINKER),
                }),
                new Game.Html.Button({
                    value: "Glider",
                    callback: () => load(GLIDER),
                }),
            ],
        }),
    );

    function refresh() {
        reading.setValue(
            `Generation ${generation} · ${population} live ${population === 1 ? "cell" : "cells"}`,
        );
        start.setActive(population > 0);
        step.setActive(population > 0 && !running);
    }

    function setRunning(play: boolean) {
        running = play;
        start.setValue(play ? "Pause" : "Start");
        if (play) {
            Game.addToGameLoop(advance, { delay: 0.5 });
        } else {
            Game.removeFromGameLoop(advance);
        }
        refresh();
    }

    function toggle(column: number, line: number) {
        if (grid.isEmpty(column, line)) {
            grid.add(new Square(), column, line);
            population++;
        } else {
            grid.remove(column, line).destroy();
            population--;
        }
    }

    canvas.addEventListener("click", (event) => {
        if (running) return;
        const { x, y } = eventPosition(event);
        const { column, line } = grid.toGrid(x, y);
        if (grid.isInGrid(column, line)) {
            toggle(column, line);
            generation = 0;
            refresh();
        }
    });

    function load(pattern: number[][]) {
        for (let x = 0; x < SIZE; x++) {
            for (let y = 0; y < SIZE; y++) {
                if (!grid.isEmpty(x, y)) toggle(x, y);
            }
        }
        for (const [x, y] of pattern) toggle(x, y);
        generation = 0;
        setRunning(false);
    }

    function advance() {
        // Decide every change against the same generation before applying any.
        const changes = [];
        for (let x = 0; x < SIZE; x++) {
            for (let y = 0; y < SIZE; y++) {
                const alive = !grid.isEmpty(x, y);
                const neighbors = grid.getNeighbors(x, y).length;
                const survive = neighbors === 3 || (alive && neighbors === 2);
                if (survive !== alive) changes.push({ x, y });
            }
        }
        for (const { x, y } of changes) toggle(x, y);
        generation++;
        if (population === 0) {
            setRunning(false);
        } else {
            refresh();
        }
    }

    load(BLINKER);
});
