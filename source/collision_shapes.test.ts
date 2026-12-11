// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Container } from "./container";
import * as Game from "./game";
import { Rectangle } from "./rectangle";
import { stubCanvasContext } from "../tests/helpers";

const STEP = 1 / 60;
const SHIP = 1;
const BULLET = 2;

function rect(x: number, y: number, category = 0, collidesWith = 0) {
    return new Rectangle({
        x,
        y,
        width: 10,
        height: 10,
        color: "red",
        category,
        collidesWith,
    });
}

beforeEach(async function () {
    stubCanvasContext();
    await Game.init({ container: document.body, width: 100, height: 100 });
    Game.stopGameLoop();
});

afterEach(function () {
    Game.removeAllCallbacks();
    vi.restoreAllMocks();
});

describe("The vertices of the elements", function () {
    test("they're only calculated when they're needed (for the elements the collision detection compares)", function () {
        const wall = rect(10, 10, SHIP);
        const decoration = rect(30, 30);
        const ship = rect(80, 80, SHIP);
        const child = rect(0, 0);
        const bullet = new Container({
            x: 85,
            y: 80,
            category: BULLET,
            collidesWith: SHIP,
            children: child,
        });

        Game.addElement([wall, decoration, ship]);
        Game.step(STEP);

        expect(wall.vertices).toBeNull(); // nothing collides with it
        expect(decoration.vertices).toBeNull();
        expect(ship.vertices).toBeNull();

        Game.addElement(bullet);
        Game.step(STEP);

        expect(ship.vertices).not.toBeNull();
        expect(child.vertices).not.toBeNull(); // a container collides with the shapes of its children
        expect(wall.vertices).not.toBeNull(); // CheckAll compares it with the bullet (they can collide)
        expect(decoration.vertices).toBeNull(); // not in the collision detection
    });

    test("the collision detection uses where the elements are after the logic (where they're drawn)", function () {
        const events: string[] = [];
        const ship = rect(50, 50, SHIP);

        class Mover extends Rectangle {
            override logic() {
                this.x = 52;
            }
        }

        const mover = new Mover({
            x: 90,
            y: 50,
            width: 10,
            height: 10,
            color: "red",
            category: BULLET,
            collidesWith: SHIP,
        });

        mover._has_logic = true;
        mover.addEventListener("collision", () => events.push("hit"));
        Game.addElement([ship, mover]);
        Game.step(STEP);

        expect(events).toEqual(["hit"]);
    });

    test("the other elements calculate theirs when they're needed, from where they are", function () {
        const decoration = rect(30, 30);
        const container = new Container({ x: 50, y: 50 });
        const child = rect(10, 0);

        container.addChild(child);
        Game.addElement([decoration, container]);
        Game.step(STEP);

        expect(decoration.toAxisAligned()).toEqual({
            minX: 25,
            maxX: 35,
            minY: 25,
            maxY: 35,
        });
        expect(decoration.intersect(30, 30)).toEqual([decoration]);
        expect(Game.getCanvas().getChildrenIn(60, 50)).toEqual([child]);

        decoration.x = 70;
        container.rotateDegrees(90);
        Game.step(STEP);

        expect(decoration.getVertices()?.[0][0]).toEqual({ x: 65, y: 25 });
        expect(decoration.intersect(30, 30)).toEqual([]);
        expect(Game.getCanvas().getChildrenIn(50, 60)).toEqual([child]);
    });

    test("an element added during the logic collides in that update (from where it was added)", function () {
        const events: string[] = [];
        const ship = rect(50, 50, SHIP);

        class Spawner extends Rectangle {
            override logic() {
                const bullet = rect(52, 50, BULLET, SHIP);

                bullet.addEventListener("collision", () => events.push("hit"));
                Game.addElement(bullet);
                this._has_logic = false;
            }
        }

        const spawner = new Spawner({ width: 1, height: 1, color: "red" });

        spawner._has_logic = true;
        Game.addElement([ship, spawner]);
        Game.step(STEP);

        expect(events).toEqual(["hit"]);
    });

    test("an element that isn't in a canvas has none", function () {
        const decoration = rect(30, 30);

        expect(decoration.getVertices()).toBeNull();

        Game.addElement(decoration);
        expect(decoration.getVertices()).not.toBeNull();

        Game.removeElement(decoration);
        expect(decoration.getVertices()).toBeNull();
        expect(decoration.intersect(30, 30)).toEqual([]);
    });
});
