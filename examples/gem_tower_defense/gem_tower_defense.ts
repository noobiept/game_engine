import { Game, exampleRenderer, runOnLoad } from "../shared";
import { flash } from "./effects";
import { GEMS, type GemColor, Tower } from "./gems";
import { EXIT, Field, isBuildable, SPAWN } from "./map";
import { createMenu } from "./menu";
import { Monster, type MonsterKind } from "./monster";
import {
    COLUMNS,
    GEM_COST,
    HEIGHT,
    ROWS,
    START_LIVES,
    START_MANA,
    TILE,
    WIDTH,
    tileCenter,
    world,
} from "./world";

// A tower defense at night: the field is dark (the canvas' ambient light), and the monsters that walk the path are only
// seen where the gems light them. Place gems on the grass, and merge two of the same grade to keep both effects.
// The next grade hits harder, reaches further and shines brighter. Each color has its effect: red hits the monsters
// around its target, blue slows them, green poisons them, and yellow jumps from one to the next.
//
// Every bolt, hit, spark and chain is a light that comes and goes (`Game.Flash` and `Game.Sparks`, which fade and
// destroy themselves): a busy wave has hundreds of them (the renderer's `lightCount`). Change the sparks, and switch
// the renderer on the examples page, to compare how the renderers keep up. The bolts are `Game.Weapon` bullets, compared with the monsters by `SpatialPartition`, and the monsters
// follow the path that `PathFinding` found.

const AMBIENT = "rgb(34, 38, 62)"; // a moonless night: the field is barely seen, but for the gems' light
const SPAWN_INTERVAL = 0.7; // seconds between the monsters of a wave
const FIRST_BREAK = 10; // seconds before the first wave (to place the first gems)
const WAVE_BREAK = 5; // seconds between a wave that's gone and the next one

let towers: (Tower | null)[][]; // the gems' towers, by line and column
// Build on grass by default, select a pair with Merge, or pick a source gem directly.
type Selection = Tower | "merge" | null;
let selection: Selection = null;
let gem: GemColor = "red"; // the color of the next gem to place
let toSpawn: MonsterKind[] = []; // the monsters of the wave that didn't come in yet
let spawnTimer = 0;
let breakTimer = 0; // until the next wave
let over = false;

let menu: ReturnType<typeof createMenu>;
let portals: Game.Light[] = [];

runOnLoad(async function () {
    await Game.init({
        container: document.body,
        width: WIDTH,
        height: HEIGHT,
        renderer: exampleRenderer,
        // only the bolts and monsters near each other are compared
        collision: new Game.CollisionDetection.SpatialPartition({
            canvasWidth: WIDTH,
            canvasHeight: HEIGHT,
            partitions: 10,
        }),
    });

    const canvas = Game.getCanvas();

    canvas.ambientLight = AMBIENT;

    // where the monsters come from, and where they go (a light that pulses at each end of the path)
    const spawn = tileCenter(SPAWN.column, SPAWN.line);
    const exit = tileCenter(EXIT.column, EXIT.line);

    portals = [
        new Game.Light({
            x: spawn.x - TILE / 2,
            y: spawn.y,
            radius: 70,
            color: "#b46cff",
        }),
        new Game.Light({
            x: exit.x + TILE / 2,
            y: exit.y,
            radius: 70,
            color: "#ff4646",
        }),
    ];

    // drawn in this order
    Game.addElement(new Field());
    Game.addElement(portals);
    Game.addElement([world.towers, world.monsters, world.bolts, world.effects]);

    for (const portal of portals) {
        pulse(portal);
    }

    menu = createMenu((action) => {
        if (over) {
            return;
        }
        if (action === "merge") {
            select("merge");
        } else {
            gem = action;
            select(null);
        }
    }, startWave);
    world.changed = () => {
        menu.updateStats();
        if (world.lives <= 0) {
            gameOver();
        }
    };
    start();

    Game.getCanvasContainer().addEventListener("click", onClick);
    window.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            select(null);
        }
    });
    Game.addToGameLoop(update);
});

/**
 * Start a game: an empty field, and a while before the first wave.
 */
function start() {
    // the last game's elements (their tweens stop with them)
    for (const container of [
        world.towers,
        world.monsters,
        world.bolts,
        world.effects,
    ]) {
        container.destroyAllChildren();
    }

    towers = Array.from({ length: ROWS }, () => new Array(COLUMNS).fill(null));
    select(null);
    toSpawn = [];
    spawnTimer = 0;
    breakTimer = FIRST_BREAK;
    menu.setCountdown(breakTimer);
    over = false;
    world.mana = START_MANA;
    world.lives = START_LIVES;
    world.wave = 0;
    world.changed();
}

/**
 * Make a light brighter and dimmer, slowly, over and over.
 */
function pulse(light: Game.Light) {
    new Game.Tween(light)
        .to({ intensity: 0.5 }, 1.2, Game.Tween.Ease.sineInOut)
        .to({ intensity: 1.3 }, 1.2, Game.Tween.Ease.sineInOut)
        .call(() => pulse(light))
        .start();
}

/**
 * The monsters of a wave: more of them, and tougher, in each one. Each 3rd wave is fast, and each 5th has a big one
 * in every 4.
 */
function waveMonsters(wave: number) {
    const health = 22 * Math.pow(1.3, wave - 1);
    const worth = 3 + wave;
    const monsters: MonsterKind[] = [];

    for (let a = 0; a < 8 + 2 * wave; a++) {
        if (wave % 5 === 0 && a % 4 === 0) {
            monsters.push({
                health: health * 3,
                speed: 32,
                worth: worth * 3,
                radius: 12,
                color: "#7a4fc9",
            });
        } else if (wave % 3 === 0) {
            monsters.push({
                health: health * 0.6,
                speed: 72,
                worth,
                radius: 7,
                color: "#d08a3a",
            });
        } else {
            monsters.push({
                health,
                speed: 46,
                worth,
                radius: 9,
                color: "#c0405f",
            });
        }
    }

    return monsters;
}

/**
 * Send the next wave (the ones that didn't come in yet still come).
 */
function startWave() {
    if (over) {
        return;
    }

    world.wave++;
    toSpawn.push(...waveMonsters(world.wave));
    breakTimer = WAVE_BREAK;
    menu.setCountdown(0);
    world.changed();
}

function update(deltaTime: number) {
    if (over) {
        return;
    }

    if (toSpawn.length > 0) {
        spawnTimer -= deltaTime;

        if (spawnTimer <= 0) {
            const kind = toSpawn.shift();

            if (kind !== undefined) {
                world.monsters.addChild(new Monster(kind));
            }

            spawnTimer = SPAWN_INTERVAL;
        }
    }
    // the wave is gone: the next one comes after a break (or when the button is clicked)
    else if (world.monsters.getAllChildren().length === 0) {
        breakTimer -= deltaTime;

        if (breakTimer <= 0) {
            startWave();
        } else {
            menu.setCountdown(Math.ceil(breakTimer));
        }
    }
}

/**
 * A click on a gem starts a merge even when a build color is active.
 */
function onClick(event: MouseEvent) {
    if (over) {
        return;
    }

    // The board scales down with the example's iframe.
    const bounds = Game.getCanvas()
        .getHtmlCanvasElement()
        .getBoundingClientRect();
    const column = Math.floor(
        ((event.clientX - bounds.left) / bounds.width) * COLUMNS,
    );
    const line = Math.floor(
        ((event.clientY - bounds.top) / bounds.height) * ROWS,
    );

    if (column < 0 || column >= COLUMNS || line < 0 || line >= ROWS) {
        return;
    }

    const tower = towers[line][column];
    if (tower !== null) {
        if (selection === tower) {
            select(null);
        } else if (selection instanceof Tower) {
            const source = selection;
            if (tower.combine(source)) {
                towers[source.line][source.column] = null;
                select(null);
                menu.show(
                    gem,
                    `Merged into grade ${tower.grade} · ${effects(tower)}`,
                    buildHint(),
                );
            } else {
                menu.show(
                    "merge",
                    `Grades must match. Selected grade ${source.grade}.`,
                    "Choose another gem of that grade or press Esc to cancel.",
                );
            }
        } else {
            select(tower);
        }
        return;
    }

    if (selection !== null) {
        select(null);
    } else if (!isBuildable(column, line)) {
        menu.show(gem, "That tile is blocked.", buildHint());
    } else if (world.mana < GEM_COST) {
        menu.show(
            gem,
            `You need ${GEM_COST} mana to place a gem.`,
            "Earn mana by defeating monsters or merge existing gems for free.",
        );
    } else {
        const placed = new Tower(column, line, gem);
        world.mana -= GEM_COST;
        world.changed();
        towers[line][column] = placed;
        world.towers.addChild(placed);
        flash(placed.x, placed.y, GEMS[gem].color, 60, 0.4, 2);
        select(null);
    }
}

function effects(tower: Tower) {
    return tower.colors.map((color) => GEMS[color].effect).join(" + ");
}

function buildHint() {
    return `Place a ${gem} gem on grass for ${GEM_COST} mana.`;
}

/** Show the source and its legal destinations. Only a matching grade is required. */
function select(next: Selection) {
    selection = next;
    const placed = towers.flat().filter((tower) => tower !== null);
    let matches = false;
    for (const tower of placed) {
        const target =
            next === "merge"
                ? placed.some((other) => tower.canCombine(other))
                : next?.canCombine(tower);
        tower.highlight(tower === next ? "selected" : target ? "target" : null);
        if (target) {
            matches = true;
        }
    }

    if (next === null) {
        menu.show(
            gem,
            buildHint(),
            "Click two gems of the same grade to merge their effects for free.",
        );
    } else if (next === "merge") {
        menu.show(
            "merge",
            matches
                ? "Select a marked gem, then a matching grade."
                : "No matching grades yet.",
            matches
                ? "The second gem keeps both effects. Press Esc to cancel."
                : "Choose a color to build another gem or press Esc to cancel.",
        );
    } else {
        menu.show(
            "merge",
            `Selected grade ${next.grade} · ${effects(next)}`,
            matches
                ? `Pick a marked gem to reach grade ${next.grade + 1}, or press Esc to cancel.`
                : "No other gem of this grade. Choose a color or press Esc to cancel.",
        );
    }
}

/**
 * The lives ran out: stop the game, and offer another one.
 */
function gameOver() {
    if (over) {
        return;
    }

    over = true;
    select(null);
    Game.stopGameLoop();

    const again = new Game.Html.Button({
        value: "Play again",
        callback: function () {
            message.clear();
            start();
            Game.startGameLoop();
        },
    });
    const message = new Game.Message({
        body: `The monsters got through on wave ${world.wave}.`,
        container: Game.getCanvasContainer(),
        background: true,
        buttons: again,
    });
}
