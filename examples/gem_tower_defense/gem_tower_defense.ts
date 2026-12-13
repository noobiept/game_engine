import { Game, eventPosition, exampleRenderer, runOnLoad } from "../shared";
import { flash } from "./effects";
import { GEM_COLORS, GEMS, type GemColor, Tower } from "./gems";
import { EXIT, Field, isBuildable, SPAWN } from "./map";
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
// seen where the gems light them. Place gems on the grass, and combine two of the same color and grade into one of the
// next grade, which hits harder, reaches further and shines brighter. Each color has its effect: red hits the monsters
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
let selected: Tower | null = null; // the gem to combine with another one
let gem: GemColor = "red"; // the color of the next gem to place
let toSpawn: MonsterKind[] = []; // the monsters of the wave that didn't come in yet
let spawnTimer = 0;
let breakTimer = 0; // until the next wave
let over = false;

let nextWaveButton: Game.Html.Button;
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

    createMenu();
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
 * The controls, the player's mana, lives and wave, and how the renderer keeps up.
 */
function createMenu() {
    const canvas = Game.getCanvas();
    const menu = new Game.Html.HtmlContainer({ cssId: "GemTowerDefense-menu" });
    const help = document.createElement("p");
    const showHelp = function () {
        help.textContent = `A ${GEMS[gem].name.toLowerCase()} gem ${GEMS[gem].effect}. Click the grass to place one (${GEM_COST} mana). Click a gem, then another one of the same color and grade, to combine them. Escape lets go of the selected gem.`;
    };

    const gems = new Game.Html.MultipleOptions({
        preText: "Gem",
        options: GEM_COLORS.map((color) => GEMS[color].name),
        callback: function (_button, position) {
            gem = GEM_COLORS[position];
            showHelp();
        },
    });
    const mana = new Game.Html.Value({ preText: "Mana:", value: 0 });
    const lives = new Game.Html.Value({ preText: "Lives:", value: 0 });
    const wave = new Game.Html.Value({ preText: "Wave:", value: 0 });

    nextWaveButton = new Game.Html.Button({
        value: "Next wave",
        callback: () => startWave(),
    });

    const sparks = new Game.Html.Range({
        preText: "Sparks per hit",
        min: 0,
        max: 40,
        step: 1,
        value: world.sparks,
        onChange: function (button) {
            world.sparks = button.getValue();
        },
    });
    const renderer = new Game.Html.Value({
        preText: "Renderer:",
        value: canvas.getRenderer().type === "webgpu" ? "WebGPU" : "2D canvas",
    });
    const fps = new Game.Html.Value({ preText: "FPS:", value: 0 });
    const lights = new Game.Html.Value({ preText: "Lights:", value: 0 });

    menu.addChild(gems, mana, lives, wave, nextWaveButton);
    menu.addChild(sparks, renderer, fps, lights);
    Object.assign(menu.container.style, {
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "center",
        gap: "4px 18px",
        padding: "8px",
        maxWidth: `${WIDTH}px`,
        fontFamily: "system-ui, sans-serif",
    });
    Object.assign(help.style, {
        maxWidth: `${WIDTH}px`,
        margin: "0 8px",
        fontFamily: "system-ui, sans-serif",
        fontSize: "14px",
        color: "#d8dce8",
    });
    document.body.appendChild(menu.container);
    document.body.appendChild(help);
    showHelp();

    world.changed = function () {
        mana.setValue(Math.floor(world.mana));
        lives.setValue(Math.max(0, world.lives));
        wave.setValue(world.wave);

        if (world.lives <= 0) {
            gameOver();
        }
    };

    // the FPS and the lights, twice a second
    let frames = 0;
    let lastShown = performance.now();

    Game.addToGameLoop(function () {
        frames++;

        const now = performance.now();

        if (now - lastShown >= 500) {
            fps.setValue(Math.round((frames * 1000) / (now - lastShown)));
            lights.setValue(canvas.getRenderer().lightCount);
            frames = 0;
            lastShown = now;
        }
    });
}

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
    selected = null;
    toSpawn = [];
    spawnTimer = 0;
    breakTimer = FIRST_BREAK;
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
    nextWaveButton.setValue("Next wave");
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
        const seconds = Math.ceil(breakTimer);

        breakTimer -= deltaTime;

        if (breakTimer <= 0) {
            startWave();
        } else if (
            Math.ceil(breakTimer) !== seconds ||
            nextWaveButton.getValue() === "Next wave"
        ) {
            nextWaveButton.setValue(`Next wave (${Math.ceil(breakTimer)})`);
        }
    }
}

/**
 * Place a gem on the grass, or select a gem and combine it with another one.
 */
function onClick(event: MouseEvent) {
    if (over) {
        return;
    }

    const position = eventPosition(event);
    const column = Math.floor(position.x / TILE);
    const line = Math.floor(position.y / TILE);

    if (column < 0 || column >= COLUMNS || line < 0 || line >= ROWS) {
        return;
    }

    const tower = towers[line][column];

    if (tower !== null) {
        if (selected === tower) {
            select(null);
        } else if (selected !== null && selected.canCombine(tower)) {
            // the selected gem goes into the clicked one
            const other = selected;

            select(null);
            towers[other.line][other.column] = null;
            other.destroy();
            tower.upgrade();
        } else {
            select(tower);
        }

        return;
    }

    if (selected !== null) {
        select(null);
    } else if (isBuildable(column, line) && world.mana >= GEM_COST) {
        const placed = new Tower(column, line, gem);

        world.mana -= GEM_COST;
        world.changed();
        towers[line][column] = placed;
        world.towers.addChild(placed);
        flash(placed.x, placed.y, GEMS[gem].color, 60, 0.4, 2);
    }
}

function select(tower: Tower | null) {
    selected?.select(false);
    selected = tower;
    selected?.select(true);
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
