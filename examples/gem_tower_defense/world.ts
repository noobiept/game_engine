import { Game } from "../shared";

// What the parts of the game share: the containers of the elements (drawn in the order they're added), the player's
// mana and lives, and the settings.

export const TILE = 32;
export const COLUMNS = 20;
export const ROWS = 15;
export const WIDTH = COLUMNS * TILE;
export const HEIGHT = ROWS * TILE;

// the collision categories: the bolts only hit the monsters
export const MONSTER = 1;
export const BOLT = 2;

export const GEM_COST = 40; // the mana to place a gem (combining them is free)
export const START_MANA = 120;
export const START_LIVES = 20;

export interface World {
    towers: Game.Container;
    monsters: Game.Container;
    bolts: Game.Container;
    effects: Game.Container; // the flashes, sparks and chains, which come and go

    mana: number;
    lives: number;
    wave: number;

    sparks: number; // the sparks of a hit (a monster that dies bursts into twice as many)
    changed: () => void; // shows the mana, lives and wave in the menu
}

export const world: World = {
    towers: new Game.Container(),
    monsters: new Game.Container(),
    bolts: new Game.Container(),
    effects: new Game.Container(),
    mana: START_MANA,
    lives: START_LIVES,
    wave: 0,
    sparks: 6,
    changed: () => {},
};

export function addMana(amount: number) {
    world.mana += amount;
    world.changed();
}

/**
 * The center of a tile, on the canvas.
 */
export function tileCenter(column: number, line: number) {
    return { x: (column + 0.5) * TILE, y: (line + 0.5) * TILE };
}
