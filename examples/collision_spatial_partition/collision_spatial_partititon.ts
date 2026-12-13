import { showExampleMenu } from "../example_menu";
import { Game, exampleRenderer, runOnLoad } from "../shared";

const SIZE = 400;
const PARTITIONS = 4;
const CELL = SIZE / PARTITIONS;
const IDLE = "#1c283c";
const CHECKED = "#165663";
const HIT = "#956427";

runOnLoad(async function () {
    const spatial = new Game.SpatialPartition({
        canvasWidth: SIZE,
        canvasHeight: SIZE,
        partitions: PARTITIONS,
    });
    const all = new Game.CheckAll();
    await Game.init({
        container: document.body,
        width: SIZE,
        height: SIZE,
        collision: spatial,
        renderer: exampleRenderer,
        label: "A blue square moves through 16 cells. Teal cells are checked for collisions. Gold indicates contact.",
    });

    Game.getCanvas().getHtmlCanvasElement().classList.add("Partitions");
    let checks = 0;
    let hits = 0;

    // Each cell holds one target. Mark the pairs the engine actually tests,
    // including misses. Either block may be first in a comparison.
    class Block extends Game.Rectangle {
        cell?: Game.Rectangle;

        override checkCollision(other: Game.Element) {
            const hit = super.checkCollision(other);
            const cell =
                this.cell ?? (other instanceof Block ? other.cell : undefined);
            if (cell) {
                cell.color = hit ? HIT : CHECKED;
                checks++;
                if (hit) hits++;
            }
            return hit;
        }
    }

    const cells: Game.Rectangle[] = [];
    for (let row = 0; row < PARTITIONS; row++) {
        for (let column = 0; column < PARTITIONS; column++) {
            const x = (column + 0.5) * CELL;
            const y = (row + 0.5) * CELL;
            const cell = new Game.Rectangle({
                x,
                y,
                width: CELL - 2,
                height: CELL - 2,
                color: IDLE,
            });
            const target = new Block({
                x,
                y,
                width: 16,
                height: 16,
                color: "#ff9595",
                category: 1,
            });
            target.cell = cell;
            cells.push(cell);
            Game.addElement([cell, target]);
        }
    }

    const player = new Block({
        x: 20,
        y: 50,
        width: 26,
        height: 26,
        color: "#77beff",
        category: 2,
        collidesWith: 1,
    });
    Game.addElement(player);
    const movement = new Game.Movement({ element: player, movementSpeed: 105 });
    movement.moveLoop([
        { x: 350, y: 50 },
        { x: 350, y: 150 },
        { x: 50, y: 150 },
        { x: 50, y: 250 },
        { x: 350, y: 250 },
        { x: 350, y: 350 },
        { x: 50, y: 350 },
        { x: 50, y: 50 },
    ]);

    const reading = new Game.Html.Value({
        cssClass: "ExampleReading",
        value: "",
    });
    const mode = new Game.Html.MultipleOptions({
        options: ["SpatialPartition", "CheckAll"],
        callback: (_, index) => {
            // Preserve the scene and position. Only the collision index changes.
            Game.CollisionDetection.clear();
            Game.CollisionDetection.init(index === 0 ? spatial : all);
            for (const element of Game.getCanvas().getAllChildren()) {
                Game.CollisionDetection.addElement(element);
            }
        },
    });
    mode.container.setAttribute("aria-label", "Collision algorithm");
    let paused = false;
    const pause = new Game.Html.TwoState({
        value: "Pause",
        value2: "Resume",
        callback: () => {
            paused = true;
        },
        callback2: () => {
            paused = false;
        },
    });
    showExampleMenu(
        "Teal cells are checked. Gold means contact. Pause and switch algorithms to compare.",
        reading,
        mode,
        pause,
    );

    function showCounts() {
        reading.setValue(
            `Pairs checked ${checks} / ${cells.length} · Hits ${hits}`,
        );
    }

    Game.addToGameLoop((delta) => {
        if (!paused) movement.logic(delta);
        checks = hits = 0;
        for (const cell of cells) cell.color = IDLE;
        // Display the counts after this frame's collision pass.
        queueMicrotask(showCounts);
    });
});
