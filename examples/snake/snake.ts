import { Game } from "../shared";
import { Food } from "./food";

const STEPS = {
    left: { column: -1, line: 0 },
    right: { column: 1, line: 0 },
    up: { column: 0, line: -1 },
    down: { column: 0, line: 1 },
};

export type Direction = keyof typeof STEPS;

export function segment(size: number) {
    return new Game.Rectangle({
        width: size * 0.94,
        height: size * 0.94,
        cornerRadius: size * 0.29,
        color: "#89e66b",
    });
}

/** The face turns with the head, independently of the squares on the grid. */
export function face(size: number) {
    const head = segment(size);
    head.color = "#d3ff65";
    const eye = (y: number) =>
        new Game.Circle({
            x: size * 0.15,
            y,
            radius: size * 0.1,
            color: "#162036",
        });
    return new Game.Container({
        children: [head, eye(-size * 0.2), eye(size * 0.2)],
    });
}

/** The snake's squares, which belong to a scene. It starts to the right. */
export class Snake {
    readonly head: Game.Container;
    private readonly parts: Game.Rectangle[] = []; // from the head to the end
    private readonly turns: Direction[] = []; // the next ones, so that two quick key presses both count
    private direction: Direction = "right";

    constructor(
        private readonly scene: Game.Scene,
        private readonly grid: Game.ElementGrid,
        start: { column: number; line: number; length: number },
    ) {
        for (let a = 0; a < start.length; a++) {
            this.parts.push(this.makePart(start.column - a, start.line));
        }
        this.head = face(grid.squareSize);
        this.head.setPosition(this.parts[0].x, this.parts[0].y);
        scene.addElement(this.head);
    }

    get length() {
        return this.parts.length;
    }

    clearTurns() {
        this.turns.length = 0;
    }

    /** Turn at the next move. Only to the sides, since the snake can't turn around. */
    turn(direction: Direction) {
        const last = this.turns[this.turns.length - 1] ?? this.direction;
        const isSide =
            (STEPS[last].column === 0) !== (STEPS[direction].column === 0);

        if (isSide && this.turns.length < 2) {
            this.turns.push(direction);
        }
    }

    /**
     * Go one square ahead, and eat what's there.
     *
     * @return `false` if it can't, because there's a wall or the snake itself.
     */
    move() {
        this.direction = this.turns.shift() ?? this.direction;

        const step = STEPS[this.direction];
        const head = this.parts[0].grid_data;
        const end = this.parts[this.parts.length - 1];
        const column = head.column + step.column;
        const line = head.line + step.line;

        if (!this.grid.isInGrid(column, line)) {
            return false;
        }

        const ahead = this.grid.get(column, line);

        if (ahead instanceof Food) {
            this.grid.remove(column, line);
            ahead.destroy();
            this.parts.unshift(this.makePart(column, line));
            Game.getCanvas().bringToFront(this.head);
        } else {
            // The tail moves away, so the head can go there.
            if (ahead !== null && ahead !== end) return false;
            this.grid.move(
                end.grid_data.column,
                end.grid_data.line,
                column,
                line,
            );
            this.parts.pop();
            this.parts.unshift(end);
        }

        this.head.setPosition(this.parts[0].x, this.parts[0].y);
        this.head.rotation = Math.atan2(step.line, step.column);
        return true;
    }

    private makePart(column: number, line: number) {
        const part = segment(this.grid.squareSize);

        this.scene.addElement(part);
        this.grid.add(part, column, line);

        return part;
    }
}
