// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as Game from "./index";
import { resetGame } from "./testing";
import { stubCanvasContext } from "../tests/helpers";

beforeEach(() => {
    stubCanvasContext();
});
afterEach(() => {
    resetGame();
    vi.restoreAllMocks();
});

async function setup(
    collision?: Game.CollisionDetection.CollisionDetectionAlgorithm,
) {
    await Game.init({
        container: document.body,
        width: 400,
        height: 400,
        collision,
    });
    Game.stopGameLoop();
}

function rect(x: number, y: number, category = 1, collidesWith = 2) {
    return new Game.Rectangle({
        x,
        y,
        width: 10,
        height: 10,
        color: "red",
        category,
        collidesWith,
    });
}

function partition() {
    return new Game.SpatialPartition({
        canvasWidth: 400,
        canvasHeight: 400,
        partitions: 10,
    });
}

test("a child moved by its parent collides in the new cell", async () => {
    await setup(partition());
    const child = rect(5, 5);
    const parent = new Game.Container({ children: child });
    const target = rect(205, 205, 2, 0);
    const hit = vi.fn();
    child.addEventListener("collision", hit);
    Game.addElement([parent, target]);
    Game.step(1 / 60);
    expect(hit).not.toHaveBeenCalled();
    parent.setPosition(200, 200);
    Game.step(1 / 60);
    expect(child.overlaps(target)).toBe(true);
    expect(hit).toHaveBeenCalledTimes(1);
});

test.each(["element", "container"])(
    "an offset custom shape locates its %s in the right cell",
    async (kind) => {
        class OffsetShape extends Game.Rectangle {
            offset = 160;

            moveShape(offset: number) {
                this.offset = offset;
                this._shapeChanged();
            }

            override updateVertices(parent = Game.Transform.IDENTITY) {
                const matrix = this._transformIn(parent);
                this.vertices = [
                    [0, 0],
                    [10, 0],
                    [10, 10],
                    [0, 10],
                ].map(([x, y]) =>
                    Game.Transform.apply(matrix, x + this.offset, y),
                );
            }
        }

        await setup(partition());
        const shape = new OffsetShape({ width: 10, height: 10, color: "red" });
        const collider =
            kind === "element"
                ? shape
                : new Game.Container({ children: shape });
        collider.category = 1;
        collider.collidesWith = 2;
        const parent = new Game.Container({
            x: 200,
            y: 10,
            children: collider,
        });
        parent.rotateDegrees(90);
        const first = rect(195, 175, 2, 0);
        const second = rect(195, 295, 2, 0);
        const hits: Game.Element[] = [];
        collider.addEventListener("collision", ({ collidedWith }) =>
            hits.push(collidedWith),
        );
        Game.addElement([parent, first, second]);
        Game.step(1 / 60);
        expect(hits).toEqual([first]);
        shape.moveShape(280);
        expect(shape.intersect(195, 295)).toContain(shape);
        Game.step(1 / 60);
        expect(hits).toEqual([first, second]);
    },
);

test("a left-aligned text collides across cell boundaries", async () => {
    await setup(partition());
    // Both boxes are under 40px across. Their centers are in adjacent cells, their anchors two cells apart.
    const label = new Game.Text({
        x: 39,
        y: 50,
        text: "abc",
        textAlign: "left",
        category: 1,
        collidesWith: 2,
    });
    const target = new Game.Rectangle({
        x: 82,
        y: 60,
        width: 36,
        height: 10,
        color: "red",
        category: 2,
    });
    const hit = vi.fn();
    label.addEventListener("collision", hit);
    Game.addElement([label, target]);
    Game.step(1 / 60);
    expect(label.overlaps(target)).toBe(true);
    expect(hit).toHaveBeenCalledTimes(1);
});

test("manually redrawing a moved element updates the hit area", async () => {
    await setup();
    const element = rect(10, 10);
    const canvas = Game.getCanvas();
    canvas.updateOnLoop = false;
    canvas.addChild(element);
    canvas.draw();
    expect(canvas.getChildrenIn(10, 10)).toContain(element);
    element.x = 210;
    canvas.draw();
    expect(canvas.getChildrenIn(210, 10).length).toBe(1);
    expect(canvas.getChildrenIn(10, 10)).toHaveLength(0);
});

test.each(["width", "height"] as const)(
    "setting only the %s preserves the other dimension before the first read",
    (axis) => {
        const container = new Game.Container({ children: rect(0, 0) });
        container[axis] = 23;
        expect(container[axis === "width" ? "height" : "width"]).toBe(10);
    },
);

test("a nested collider follows rotation and scaling without waiting for another draw", async () => {
    await setup(partition());
    const child = rect(100, 0);
    const parent = new Game.Container({ children: child });
    const root = new Game.Container({ x: 100, y: 100, children: parent });
    const target = rect(100, 300, 2, 0);
    const hit = vi.fn();
    child.addEventListener("collision", hit);
    Game.addElement([root, target]);
    expect(child.intersect(200, 100)).toContain(child);
    root.rotateDegrees(90);
    expect(child.intersect(100, 200)).toContain(child);
    parent.scaleX = 2;
    expect(child.intersect(100, 300)).toContain(child);
    Game.step(1 / 60);
    expect(hit).toHaveBeenCalledTimes(1);
});

test.each(["CheckAll", "SpatialPartition"])(
    "%s excludes destroyed children from compound collisions before detachment",
    async (algorithm) => {
        await setup(
            algorithm === "CheckAll" ? new Game.CheckAll() : partition(),
        );
        const child = rect(50, 50, 0, 0);
        const sibling = rect(70, 50, 0, 0);
        const parent = new Game.Container({
            children: [child, sibling],
            category: 1,
            collidesWith: 2,
        });
        const target = rect(50, 50, 2, 0);
        const hit = vi.fn();
        parent.addEventListener("collision", hit);
        Game.addElement([parent, target]);
        Game.step(1 / 60);
        expect(hit).toHaveBeenCalledTimes(1);
        hit.mockClear();
        Game.addToGameLoop(
            () => {
                child.destroy();
                expect(parent.getAllChildren()).toContain(child);
                expect(parent.overlaps(target)).toBe(false);
                expect(parent.toAxisAligned()?.minX).toBe(65);
            },
            { interval: false },
        );
        Game.step(1 / 60);
        expect(hit).not.toHaveBeenCalled();
        target.x = 70;
        Game.step(1 / 60);
        expect(hit).toHaveBeenCalledTimes(1);
    },
);

test("a compound collider follows its children even when its origin is far away", async () => {
    await setup(partition());
    const first = rect(0, 0, 0, 0);
    const second = rect(10, 0, 0, 0);
    const group = new Game.Container({
        category: 1,
        collidesWith: 2,
        children: [first, second],
    });
    const target = rect(210, 200, 2, 0);
    const hit = vi.fn();
    group.addEventListener("collision", hit);
    Game.addElement([group, target]);
    Game.step(1 / 60);
    expect(hit).not.toHaveBeenCalled();
    first.setPosition(200, 200);
    second.setPosition(210, 200);
    Game.step(1 / 60);
    expect(hit).toHaveBeenCalledTimes(1);
    second.width = 30;
    expect(group.toAxisAligned()?.maxX).toBe(225);
});

test("a change of page language moves the text to its new cell before collision checks", async () => {
    await setup(partition());
    const page = document.documentElement;
    const { lang } = page;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
        measureText: () => ({ width: page.lang === "ja" ? 36 : 10 }),
    } as any);
    try {
        page.lang = "en";
        const label = new Game.Text({
            x: 33,
            y: 50,
            text: "a",
            category: 1,
            collidesWith: 2,
        });
        const target = rect(82, 60, 2, 0);
        target.width = 38;
        const hit = vi.fn();
        label.addEventListener("collision", hit);
        Game.addElement([label, target]);
        Game.step(0);
        expect(hit).not.toHaveBeenCalled();
        page.lang = "ja";
        Game.step(0);
        expect(hit).toHaveBeenCalledOnce();
    } finally {
        page.lang = lang;
    }
});

test("text metrics, alignment and page direction move the hit box and its cell", async () => {
    await setup(partition());
    const label = new Game.Text({
        x: 39,
        y: 50,
        text: "a",
        textAlign: "right",
        category: 1,
        collidesWith: 2,
    });
    const target = rect(82, 60, 2, 0);
    target.width = 36;
    const hit = vi.fn();
    label.addEventListener("collision", hit);
    const direction = document.dir;
    try {
        document.dir = "rtl";
        Game.addElement([label, target]);
        expect(label.intersect(60, 60)).toHaveLength(0);
        label.text = "abc";
        label.textAlign = "left";
        expect(label.intersect(60, 60)).toContain(label);
        Game.step(1 / 60);
        expect(hit).toHaveBeenCalledTimes(1);
        label.textAlign = "start";
        Game.step(1 / 60);
        expect(hit).toHaveBeenCalledTimes(1);
        expect(label.intersect(60, 60)).toHaveLength(0);
        document.dir = "ltr";
        expect(label.intersect(60, 60)).toContain(label);
        Game.step(1 / 60);
        expect(hit).toHaveBeenCalledTimes(2);
    } finally {
        document.dir = direction;
    }
});
