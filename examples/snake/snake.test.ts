// @vitest-environment jsdom
/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resetGame, stubCanvasContext } from "../../source/testing";
import { Game } from "../shared";
import { Food } from "./food";
import { GameOver, Play, Start } from "./scenes";
import { Snake } from "./snake";

beforeEach(async () => {
    stubCanvasContext();
    await Game.init({
        container: document.body,
        width: 500,
        height: 500,
        startPaused: true,
    });
});

afterEach(() => {
    resetGame();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const elements = () => Game.getCanvas().getAllChildren();
const parts = () =>
    elements().filter((element) => element instanceof Game.Rectangle);
const positions = () => parts().map(({ x, y }) => [x, y]);
const apples = () => elements().filter((element) => element instanceof Food);
const sparks = () =>
    elements().find((element) => element instanceof Game.ParticleEmitter);
const text = (selector: string) =>
    Game.getCanvasContainer().querySelector(selector)?.textContent;

function key(code: string, type = "keydown", repeat = false) {
    window.dispatchEvent(new KeyboardEvent(type, { code, repeat }));
}

function press(code: string) {
    key(code);
    key(code, "keyup");
}

function pointer(type: Game.PointerAction, x: number, y: number, id = 1) {
    Game.getCanvas().dispatchEvent(type, {
        pointerId: id,
        canvasX: x,
        canvasY: y,
        event: new PointerEvent(type, { pointerId: id }),
    });
}

function run(seconds: number) {
    for (let step = 0; step < Math.round(seconds * 20); step++) Game.step(0.05);
}

describe("the screens", () => {
    test("the game waits for Space or a click, then replaces the menu", () => {
        Game.setScene(new Start());
        run(5);
        expect(text("h1")).toBe("Snake");
        press("Space");
        Game.step(0);
        expect(Game.getScene()).toBeInstanceOf(Play);
        expect(text("h1")).toBeUndefined();
        expect(text(".length")).toBe("4");
        expect(text("time")).toBe("0:00");

        Game.setScene(new Start());
        Game.getCanvasContainer().click();
        expect(Game.getScene()).toBeInstanceOf(Play);
    });

    test("a pointer click needs a matching press in the current menu", () => {
        const host = Game.getCanvasContainer();
        const send = (type: string, pointerId: number) =>
            host.dispatchEvent(
                new PointerEvent(type, {
                    pointerId,
                    isPrimary: true,
                    detail: 1,
                }),
            );
        Game.setScene(new GameOver(5, 1800));
        send("pointerup", 1);
        send("click", 1);
        send("pointerdown", 2);
        send("pointerup", 1);
        send("click", 1);
        send("pointercancel", 2);
        send("pointerup", 2);
        send("click", 2);
        expect(Game.getScene()).toBeInstanceOf(GameOver);
        send("pointerdown", 0);
        send("pointerup", 0);
        send("click", 1); // WebKit can send a click with a different pointer ID.
        expect(Game.getScene()).toBeInstanceOf(Play);
    });

    test("a wall ends the game, which waits for a new press", () => {
        Game.setScene(new Play());
        run(1.7);
        expect(Game.getScene()).toBeInstanceOf(Play);
        run(0.1);
        expect(Game.getScene()).toBeInstanceOf(GameOver);
        expect(text("h1")).toBe("Game over");
        expect(text("p")).toContain("0:01");
        expect(text("time")).toBeUndefined();
        key("Space", "keydown", true);
        run(5);
        expect(Game.getScene()).toBeInstanceOf(GameOver);
        key("Space", "keyup");
        press("Space");
        Game.step(0);
        expect(Game.getScene()).toBeInstanceOf(Play);
    });

    test("the end shows the length, record and round time", () => {
        Game.setScene(new GameOver(9, 60000));
        expect(text("p")).toBe("Length 9 · Best 9 · 1:00");
        Game.setScene(new GameOver(5, 65123));
        expect(text("p")).toBe("Length 5 · Best 9 · 1:05");
    });

    test("P pauses the clock and drops queued turns, swipes and keys held through resume", () => {
        Game.setScene(new Play());
        run(1);
        const before = positions();
        const food = apples();
        press("ArrowUp");
        Game.step(0); // a turn has already reached the snake's queue
        pointer("pointerdown", 50, 50);
        press("KeyP");
        Game.step(0);
        key("KeyW");
        run(5);
        expect(text("button")).toBe("Resume");
        expect(text("time")).toBe("0:01");
        expect(positions()).toEqual(before);
        expect(apples()).toEqual(food);

        Game.getCanvasContainer().querySelector("button")?.click();
        Game.step(0);
        expect(text("button")).toBe("Pause");
        pointer("pointerup", 50, 100);
        key("KeyW", "keydown", true);
        run(0.1);
        expect(positions()).toContainEqual([370, 250]);
        key("KeyW", "keyup");
        press("KeyW");
        run(0.1);
        expect(positions()).toContainEqual([370, 230]);
    });

    test("two different turns between updates both count", () => {
        Game.setScene(new Play());
        press("ArrowUp");
        press("KeyA");
        run(0.2);
        expect(positions()).toContainEqual([150, 230]);
        expect(positions()).toContainEqual([130, 230]);
    });

    test("dragging can turn twice, ignoring taps, cancellation and a second finger", () => {
        Game.setScene(new Play());
        pointer("pointerdown", 60, 60);
        pointer("pointerup", 60, 65);
        pointer("pointerdown", 20, 20);
        pointer("pointercancel", 20, 20);
        pointer("pointerup", 20, 100);
        pointer("pointerdown", 90, 90);
        pointer("pointerdown", 150, 90, 2);
        pointer("pointerup", 150, 130, 2);
        pointer("pointermove", 90, 50);
        run(0.1);
        expect(positions()).toContainEqual([150, 230]);
        pointer("pointerup", 10, 50);
        run(0.1);
        expect(positions()).toContainEqual([130, 230]);
    });

    test.each([true, false])(
        "eating with reduced motion set to %s",
        (matches) => {
            const media = Object.assign(new EventTarget(), { matches });
            vi.stubGlobal("matchMedia", () => media);
            Game.setScene(new Play());
            const random = vi.spyOn(Math, "random");
            expect(apples()).toHaveLength(1);
            run(0.8);
            expect(apples()).toHaveLength(0);
            expect(parts()).toHaveLength(5);
            expect(text(".length")).toBe("5");
            expect(sparks()?.count).toBe(matches ? 0 : 12);
            expect(random).not.toHaveBeenCalled();
            run(0.3);
            expect(sparks()?.count).toBe(0);
            expect(apples()).toHaveLength(1);
        },
    );

    test("changing the motion preference clears a burst even during a pause", () => {
        const media = Object.assign(new EventTarget(), { matches: false });
        vi.stubGlobal("matchMedia", () => media);
        Game.setScene(new Play());
        run(0.8);
        press("KeyP");
        Game.step(0);
        const emitter = sparks();
        expect(emitter?.count).toBe(12);
        media.matches = true;
        media.dispatchEvent(
            Object.assign(new Event("change"), { matches: true }),
        );
        expect(emitter?.count).toBe(0);
        expect(text(".length")).toBe("5");

        const clear = vi.spyOn(Game.ParticleEmitter.prototype, "clear");
        Game.setScene(new Start());
        media.dispatchEvent(
            Object.assign(new Event("change"), { matches: true }),
        );
        expect(clear).not.toHaveBeenCalled();
    });

    test("many games in a row leave only the current controls, effects and scoreboard", () => {
        Game.setScene(new Play());
        const count = elements().length;
        for (let game = 0; game < 20; game++) {
            run(2);
            expect(Game.getScene()).toBeInstanceOf(GameOver);
            press("Space");
            Game.step(0);
        }
        expect(elements()).toHaveLength(count);
        expect(parts()).toHaveLength(4);
        expect(
            Game.getCanvasContainer().querySelectorAll("button"),
        ).toHaveLength(1);
        expect(text("time")).toBe("0:00");
        press("KeyP");
        run(0.1);
        expect(Game.getScene()?.paused).toBe(true);
    });
});

describe("the snake", () => {
    let grid: Game.ElementGrid;
    let scene: Game.Scene;

    beforeEach(() => {
        grid = new Game.ElementGrid({ squareSize: 10, columns: 8, lines: 8 });
        scene = new Game.Scene();
        Game.setScene(scene);
    });

    /** The squares of the grid, `#` for the snake and `o` for food. */
    const draw = (line: number) =>
        Array.from({ length: 8 }, (_, column) => {
            const element = grid.get(column, line);
            return element === null ? "." : element instanceof Food ? "o" : "#";
        }).join("");

    test("goes ahead, and turns to the sides only", () => {
        const snake = new Snake(scene, grid, { column: 3, line: 3, length: 3 });
        expect(draw(3)).toBe(".###....");
        snake.turn("left");
        snake.move();
        expect(draw(3)).toBe("..###...");
        snake.turn("up");
        snake.move();
        expect([draw(2), draw(3)]).toEqual(["....#...", "...##..."]);
    });

    test("two quick turns both count", () => {
        const snake = new Snake(scene, grid, { column: 3, line: 3, length: 3 });
        snake.turn("up");
        snake.turn("left");
        snake.move();
        snake.move();
        expect([draw(2), draw(3)]).toEqual(["..##....", "...#...."]);
    });

    test("food makes it longer by one", () => {
        const snake = new Snake(scene, grid, { column: 2, line: 3, length: 3 });
        const food = new Food(grid.squareSize);
        scene.addElement(food);
        grid.add(food, 3, 3);
        expect(snake.move()).toBe(true);
        expect(draw(3)).toBe("####....");
        expect(snake.length).toBe(4);
        expect(food.isDestroyed()).toBe(true);
        snake.move();
        expect(draw(3)).toBe(".####...");
    });

    test("it can't leave the grid or cross itself, but can follow its end", () => {
        const wall = new Snake(scene, grid, { column: 7, line: 0, length: 2 });
        expect(wall.move()).toBe(false);

        const circle = new Snake(scene, grid, {
            column: 4,
            line: 3,
            length: 4,
        });
        for (const direction of ["down", "left", "up", "right"] as const) {
            circle.turn(direction);
            expect(circle.move()).toBe(true);
        }
        expect([draw(3), draw(4)]).toEqual(["...##...", "...##..."]);

        const crossed = new Snake(scene, grid, {
            column: 5,
            line: 6,
            length: 5,
        });
        crossed.turn("down");
        crossed.move();
        crossed.turn("left");
        crossed.move();
        crossed.turn("up");
        expect(crossed.move()).toBe(false);
    });
});
