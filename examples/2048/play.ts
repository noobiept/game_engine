import * as Utilities from "@drk4/utilities";
import { Game } from "../shared";
import { Block } from "./block";

const SPAWN_VALUES = [2, 4];
const GRID_SIZE = 4;
const MOVE_DURATION = 0.1;
const ADD_DURATION = 0.5;

type Direction = "left" | "right" | "up" | "down";
const MOVES: Partial<Record<string, Direction>> = {
    ArrowLeft: "left",
    a: "left",
    ArrowRight: "right",
    d: "right",
    ArrowUp: "up",
    w: "up",
    ArrowDown: "down",
    s: "down",
};

/** One game, from the first block to the victory or the defeat. */
export class Play extends Game.Scene {
    override enter() {
        const canvas = Game.getCanvas();
        const gridLength = Block.size * GRID_SIZE;
        const left = (canvas.width - gridLength) / 2;
        const top = (canvas.height - gridLength) / 2;
        const grid = new Game.ElementGrid({
            refX: left + Block.size / 2,
            refY: top + Block.size / 2,
            squareSize: Block.size,
            columns: GRID_SIZE,
            lines: GRID_SIZE,
            background: { color: "#bac8d5", fill: true },
        });

        this.onExit(() => grid.clear()); // the grid adds its background itself
        for (const { column, line } of grid.getEmptyPositions()) {
            this.addElement(
                new Game.Rectangle({
                    ...grid.toCanvas(column, line),
                    width: Block.size - 4,
                    height: Block.size - 4,
                    cornerRadius: Block.radius,
                    color: "#e1e8ee",
                }),
            );
        }

        let score = 0;
        const points = new Game.Text({
            x: left + gridLength,
            y: top / 2,
            text: "Score 0",
            textAlign: "right",
            textBaseline: "middle",
        });
        this.addElement([
            new Game.Text({
                x: left,
                y: top / 2,
                text: "2048",
                fontSize: 28,
                textBaseline: "middle",
            }),
            points,
            new Game.Text({
                x: canvas.width / 2,
                y: top + gridLength + 10,
                text: "Arrow keys, WASD, D-pad or swipe",
                fontSize: 16,
                textAlign: "center",
                color: "#465769",
            }),
        ]);

        this.addRandomBlock(grid);
        this.controls((direction) => {
            const result = slide(grid, direction);
            if (!result.moved) return true;
            score += result.points;
            points.text = `Score ${score}`;

            if (!result.won) {
                this.addRandomBlock(grid);
                // The new block can take the last empty square.
                if (hasMove(grid)) return true;
            }
            this.finish(result.won);
            return false;
        });
    }

    private controls(move: (direction: Direction) => boolean) {
        const pad = this.createInput(
            {
                left: "GamepadLeft",
                right: "GamepadRight",
                up: "GamepadUp",
                down: "GamepadDown",
            },
            { releaseOnDisconnect: false },
        );
        this.addToGameLoop(() => {
            // The scene changes at the end of the update. Stop at the winning or losing move.
            for (const direction of pad.getReleases()) {
                if (!move(direction)) break;
            }
        });

        // Keep the printed letters on different keyboard layouts and ignore shortcuts.
        this.listen(document.body, "keydown", (event) => {
            if (
                event.key.startsWith("Arrow") &&
                !event.metaKey &&
                !event.ctrlKey &&
                !event.altKey
            ) {
                event.preventDefault();
            }
        });
        this.listen(document.body, "keyup", (event) => {
            if (event.metaKey || event.ctrlKey || event.altKey) return;
            const direction =
                MOVES[event.key] ?? MOVES[event.key.toLowerCase()];
            if (direction) move(direction);
        });

        const canvas = Game.getCanvas();
        let start: Game.PointerData | undefined;
        this.listen(canvas, "pointerdown", (data) => {
            if (!start && data.event.button === 0) start = data;
        });
        this.listen(canvas, "pointercancel", (data) => {
            if (start?.pointerId === data.pointerId) start = undefined;
        });
        this.listen(canvas, "pointerup", (data) => {
            if (start?.pointerId !== data.pointerId) return;
            const dx = data.canvasX - start.canvasX;
            const dy = data.canvasY - start.canvasY;
            start = undefined;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < Block.size / 3) return;
            if (Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? "left" : "right");
            else move(dy < 0 ? "up" : "down");
        });
    }

    private addRandomBlock(grid: Game.ElementGrid) {
        const position = grid.getRandomEmptyPosition();
        if (!position) return;

        const valueIndex = Utilities.getRandomInt(0, SPAWN_VALUES.length - 1);
        const block = new Block({ value: SPAWN_VALUES[valueIndex] });

        block.opacity = 0;
        this.addElement(block);
        grid.add(block, position.column, position.line);

        new Game.Tween(block, { reducedMotion: "skip" })
            .to({ opacity: 1 }, ADD_DURATION)
            .start();
    }

    private finish(won: boolean) {
        const canvas = Game.getCanvas();
        // The message stays on the canvas as the next game starts.
        Game.addElement(
            new Game.Text({
                x: canvas.width / 2,
                y: canvas.height,
                text: `Game has ended. ${won ? "Victory!" : "Defeat!"}`,
                textAlign: "center",
                textBaseline: "bottom",
                timeout: 2,
            }),
        );
        Game.setScene(new Play());
    }
}

/** Read each row or column from the edge the blocks are moving towards. */
function slide(grid: Game.ElementGrid, direction: Direction) {
    const duration = Game.prefersReducedMotion() ? 0 : MOVE_DURATION;
    const horizontal = direction === "left" || direction === "right";
    const reverse = direction === "right" || direction === "down";
    const cell = (row: number, index: number) => {
        const position = reverse ? GRID_SIZE - 1 - index : index;
        return horizontal ? [position, row] : [row, position];
    };
    let moved = false;
    let won = false;
    let points = 0;

    for (let row = 0; row < GRID_SIZE; row++) {
        let next = 0;
        let previous: Block | null = null;

        for (let index = 0; index < GRID_SIZE; index++) {
            const [column, line] = cell(row, index);
            const block: Block | null = grid.get(column, line);
            if (!block) continue;

            if (previous && previous.value === block.value) {
                previous.setValue(block.value * 2);
                points += previous.value;
                if (previous.value >= 2048) won = true;
                grid.remove(column, line);
                const target = previous.grid_data;
                new Game.Tween(block, {
                    override: "properties",
                    reducedMotion: "skip",
                })
                    .to(
                        {
                            ...grid.toCanvas(target.column, target.line),
                            opacity: 0,
                        },
                        MOVE_DURATION,
                    )
                    .call(() => block.destroy())
                    .start();
                previous = null; // the result can't merge again in this move
                moved = true;
                continue;
            }

            if (index !== next) {
                const [toColumn, toLine] = cell(row, next);
                grid.move(column, line, toColumn, toLine, duration);
                moved = true;
            }
            previous = block;
            next++;
        }
    }
    return { moved, won, points };
}

/** There is room to slide, or two equal neighbors can merge. */
function hasMove(grid: Game.ElementGrid) {
    for (let column = 0; column < GRID_SIZE; column++) {
        for (let line = 0; line < GRID_SIZE; line++) {
            const block = grid.get(column, line);
            if (
                !block ||
                (column > 0 &&
                    grid.get(column - 1, line)?.value === block.value) ||
                (line > 0 && grid.get(column, line - 1)?.value === block.value)
            ) {
                return true;
            }
        }
    }
    return false;
}
