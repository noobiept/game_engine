// @vitest-environment jsdom
/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { resetGame, stubCanvasContext } from "../../source/testing";
import { Game } from "../shared";
import { Block } from "./block";
import { Play } from "./play";

let grid: Game.ElementGrid;
const motion = Object.assign(new EventTarget(), { matches: false });

beforeEach(async () => {
    stubCanvasContext();
    motion.matches = false;
    vi.stubGlobal("matchMedia", () => motion);
    const spawn = vi
        .spyOn(Game.ElementGrid.prototype, "getRandomEmptyPosition")
        .mockReturnValueOnce({ column: 0, line: 0 });
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        startPaused: true,
    });
    Game.setScene(new Play());
    grid = spawn.mock.contexts[0] as Game.ElementGrid;
});

afterEach(() => {
    resetGame();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const press = (key: string) =>
    document.body.dispatchEvent(
        new KeyboardEvent("keyup", { key, bubbles: true }),
    );

function place(values: readonly number[], vertical = false, row = 0) {
    values.forEach((value, index) => {
        const column = vertical ? row : index;
        const line = vertical ? index : row;
        grid.remove(column, line)?.destroy();
        if (!value) return;
        const block = new Block({ value });
        Game.getScene()?.addElement(block);
        grid.add(block, column, line);
    });
}

function read(vertical = false) {
    return [0, 1, 2, 3].map(
        (index) =>
            grid.get(vertical ? 0 : index, vertical ? index : 0)?.value ?? 0,
    );
}

test("trying to move against the edge doesn't add a block", () => {
    press("ArrowLeft");
    expect(grid.getEmptyPositions()).toHaveLength(15);
    press("ArrowDown");
    expect(grid.getEmptyPositions()).toHaveLength(14);
});

test.each([
    ["ArrowLeft", false, [2, 2, 2, 0], [4, 2, 0, 0]],
    ["ArrowRight", false, [2, 2, 2, 0], [0, 0, 2, 4]],
    ["w", true, [2, 2, 4, 4], [4, 8, 0, 0]],
    ["s", true, [4, 4, 4, 4], [0, 0, 8, 8]],
    ["a", false, [2, 0, 2, 4], [4, 4, 0, 0]],
    ["d", false, [4, 2, 0, 2], [0, 0, 4, 4]],
] as const)(
    "combines pairs from the edge for %s",
    (key, vertical, before, after) => {
        place(before, vertical);
        vi.mocked(grid.getRandomEmptyPosition).mockReturnValue({
            column: 3,
            line: 3,
        });
        press(key);
        expect(read(vertical)).toEqual(after);
        expect(grid.get(3, 3)).toBeInstanceOf(Block);
    },
);

const blocks = () =>
    Game.getCanvas()
        .getAllChildren()
        .filter((element) => element instanceof Block);
const messages = () =>
    Game.getCanvas()
        .getAllChildren()
        .filter((element) => element instanceof Game.Text)
        .map((element) => element.text);

function holdPad(...indices: number[]) {
    const buttons = Array.from({ length: 16 }, (_, index) => ({
        pressed: indices.includes(index),
    }));
    const pad = {
        index: 0,
        connected: true,
        mapping: "standard",
        buttons,
        axes: [],
    };
    vi.stubGlobal("navigator", { getGamepads: () => [pad] });
    Game.step(0);
    return () => {
        for (const button of buttons) button.pressed = false;
        Game.step(0);
    };
}

test("each D-pad release moves once, in order, even in the same update", () => {
    const first = grid.get(0, 0);
    vi.mocked(grid.getRandomEmptyPosition)
        .mockReturnValueOnce({ column: 1, line: 1 })
        .mockReturnValueOnce({ column: 0, line: 0 });
    const release = holdPad(13, 15); // down, right
    Game.step(0.1);
    expect(grid.get(0, 0)).toBe(first);
    release();
    expect(grid.get(3, 3)).toBe(first);
    expect(grid.get(3, 1)).toBeInstanceOf(Block);
    expect(grid.get(0, 0)).toBeInstanceOf(Block);
    expect(blocks()).toHaveLength(3);
});

test("disconnecting while holding the D-pad does not play a move", () => {
    const first = grid.get(0, 0);
    holdPad(15); // right
    // The engine can observe the missing pad before the browser sends a disconnect event.
    vi.stubGlobal("navigator", { getGamepads: () => [] });
    Game.step(0);
    expect(blocks()).toHaveLength(1);
    expect(grid.get(0, 0)).toBe(first);
    const release = holdPad(15);
    release();
    expect(grid.get(3, 0)).toBe(first);
    expect(blocks()).toHaveLength(2);
});

test("the remaining releases after a win cannot play another move", () => {
    place([1024, 1024, 0, 0]);
    const release = holdPad(14, 15); // left wins, right is ignored
    release();
    expect(messages()).toContain("Game has ended. Victory!");
    expect(grid.getRandomEmptyPosition).toHaveBeenCalledTimes(2); // once per game
    expect(blocks()).toHaveLength(1);
});

test("a second move before the first one finishes leaves each block in its cell", () => {
    place([2, 2, 4, 0]);
    vi.mocked(grid.getRandomEmptyPosition)
        .mockReturnValueOnce({ column: 3, line: 3 })
        .mockReturnValueOnce({ column: 2, line: 2 });
    press("ArrowLeft");
    Game.step(0.05);
    press("ArrowRight");
    Game.step(0.25);
    Game.step(0.25);
    expect(read()).toEqual([0, 0, 0, 8]);
    expect(messages()).toContain("Score 12");
    expect(blocks()).toHaveLength(3);
    for (const block of blocks()) {
        const { column, line } = block.grid_data;
        expect(grid.get(column, line)).toBe(block);
        expect(block).toMatchObject({
            ...grid.toCanvas(column, line),
            opacity: 1,
        });
    }
});

test("reduced motion places the merged block and the next one immediately", () => {
    motion.matches = true;
    place([0, 2, 2, 0]);
    vi.mocked(grid.getRandomEmptyPosition).mockReturnValue({
        column: 3,
        line: 3,
    });
    press("ArrowLeft");
    expect(grid.get(0, 0)).toMatchObject({
        ...grid.toCanvas(0, 0),
        value: 4,
        opacity: 1,
    });
    expect(grid.get(3, 3).opacity).toBe(1);
    Game.step(0);
    expect(blocks()).toHaveLength(2);
});

test("merging two 1024s starts one new game and leaves the result visible", () => {
    const first = Game.getScene();
    place([1024, 1024, 0, 0]);
    press("ArrowLeft");
    Game.step(0);
    expect(first?.active).toBe(false);
    expect(blocks()).toHaveLength(1);
    expect(messages()).toContain("Game has ended. Victory!");
    expect(messages()).toContain("Score 0");
});

test.each([true, false])(
    "checks for moves as soon as the last cell fills (can merge: %s)",
    (canMerge) => {
        const first = Game.getScene();
        place([0, 8, 16, 8]);
        place([16, 8, 16, 8], false, 1);
        place([8, 16, 8, 16], false, 2);
        place([canMerge ? 8 : 16, 32, 16, 8], false, 3);
        press("ArrowLeft");
        Game.step(0);
        expect(first?.active).toBe(canMerge);
        expect(blocks()).toHaveLength(canMerge ? 16 : 1);
        expect(messages().includes("Game has ended. Defeat!")).toBe(!canMerge);
    },
);

test("a swipe moves once, ignoring taps, cancellation and a second finger", () => {
    const pointer = (type: Game.PointerAction, x: number, y: number, id = 1) =>
        Game.getCanvas().dispatchEvent(type, {
            pointerId: id,
            canvasX: x,
            canvasY: y,
            event: new PointerEvent(type, { pointerId: id }),
        });
    pointer("pointerdown", 10, 10);
    pointer("pointerup", 12, 12);
    pointer("pointerdown", 10, 10);
    pointer("pointercancel", 10, 10);
    pointer("pointerup", 200, 10);
    expect(grid.getEmptyPositions()).toHaveLength(15);

    const block = grid.get(0, 0);
    pointer("pointerdown", 10, 10);
    pointer("pointerdown", 10, 10, 2);
    pointer("pointerup", 10, 200, 2);
    pointer("pointerup", 150, 20);
    expect(grid.get(3, 0)).toBe(block);
    expect(grid.getEmptyPositions()).toHaveLength(14);
});
