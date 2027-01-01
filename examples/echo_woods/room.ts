import * as Game from "../../source/index";

/** What somebody does in a step. */
export interface Keys {
    readonly left: boolean;
    readonly right: boolean;
    readonly jump: boolean;
    readonly down: boolean;
}

export const IDLE: Keys = Object.freeze({
    left: false,
    right: false,
    jump: false,
    down: false,
});

/** The size of the player, and of the echo. */
export const BODY = { width: 20, height: 44 };

/** The player, or the echo. Its x/y is its center. */
export interface Body {
    x: number;
    y: number;
    speedY: number;
    facing: 1 | -1;
    ground: "none" | "tile" | "slope" | "echo";
    standing: number; // steps in a row on a tile or a slope
    ledge: number; // steps left to still jump after walking off a ledge
    buffered: number; // steps left in which an early press of jump works
    held: Keys; // in the last step
}

export interface RoomState {
    player: Body;
    echo: Body | null;
    open: Record<string, boolean>;
    held: Record<string, boolean>;
    finished: boolean;
}

export type RoomEvent =
    | "jump"
    | "land"
    | "plate"
    | "open"
    | "close"
    | "fall"
    | "echoFall"
    | "gate";

interface Door {
    readonly name: string;
    readonly plates: readonly string[];
    readonly area: Game.Box;
    readonly tiles: readonly { column: number; line: number; number: number }[];
}

const LAYER = "ground";

// in pixels, and in steps of 1/60 seconds
const RUN = 3.2;
const GRAVITY = 0.5;
const JUMP = 9.25; // 81 pixels high
const RELEASED = 4; // the fastest it still rises when jump is let go
const MAX_FALL = 12;
const LATE_JUMP = 6;
const EARLY_JUMP = 6;
const SNAP = 4; // a bit more than a step down the steepest slope

const TOUCH = 1 / 1024; // less than this isn't in a door, as positions aren't exact

/**
 * The rules of a room, one step at a time: the player, their echo, and the plates and doors. It knows nothing about
 * rewinding (see `Run`), and draws nothing.
 *
 * The map has the layer `ground`, and objects of the types `start`, `gate`, `plate` and `door`. The property `door` of a
 * plate is the name of the door that it opens.
 */
export class Room implements Game.Simulation<
    readonly [Keys, Keys],
    RoomState,
    RoomEvent[]
> {
    readonly plates: readonly Game.TileMapObject[];
    readonly doors: readonly Game.TileMapObject[];
    readonly gate: Game.TileMapObject;
    private readonly doorways: readonly Door[];
    private state: RoomState;

    /** Throws an error if the map has no start or gate, or a plate opens nothing. */
    constructor(readonly map: Game.TileMap) {
        const start = this.find("start");

        this.gate = this.find("gate");
        this.plates = this.findAll("plate");
        this.doors = this.findAll("door");

        for (const { name, properties } of this.plates) {
            if (!this.doors.some((door) => door.name === properties.door)) {
                throw new Error(
                    `The plate "${name}" opens the door "${String(properties.door)}", which isn't in the map.`,
                );
            }
        }

        this.doorways = this.doors.map((door) => this.makeDoor(door));
        this.state = {
            player: {
                x: start.x,
                y: start.y - BODY.height / 2,
                speedY: 0,
                facing: 1,
                ground: "tile",
                standing: 0,
                ledge: 0,
                buffered: 0,
                held: IDLE,
            },
            echo: null,
            open: Object.fromEntries(
                this.doors.map(({ name }) => [name, false]),
            ),
            held: Object.fromEntries(
                this.plates.map(({ name }) => [name, false]),
            ),
            finished: false,
        };
    }

    private find(type: string) {
        const found = this.map.objects.find((object) => object.type === type);

        if (!found) {
            throw new Error(`The map has no object of the type "${type}".`);
        }

        return found;
    }

    private findAll(type: string) {
        const objects = this.map.objects.filter(
            (object) => object.type === type,
        );
        const names = new Set<string>();

        for (const { name } of objects) {
            if (names.has(name)) {
                throw new Error(
                    `There's more than one ${type} named "${name}".`,
                );
            }
            names.add(name);
        }

        return objects;
    }

    private makeDoor({ name, x, y, width, height }: Game.TileMapObject): Door {
        const { map } = this;
        const first = map.toGrid(x - width / 2 + TOUCH, y - height / 2 + TOUCH);
        const last = map.toGrid(x + width / 2 - TOUCH, y + height / 2 - TOUCH);
        const tiles = [];

        for (let line = first.line; line <= last.line; line++) {
            for (let column = first.column; column <= last.column; column++) {
                const tile = map.getTile(LAYER, column, line);

                if (tile) tiles.push({ column, line, number: tile.number });
            }
        }

        const columns = last.column - first.column + 1;
        const lines = last.line - first.line + 1;

        return {
            name,
            plates: this.plates
                .filter(({ properties }) => properties.door === name)
                .map((plate) => plate.name),
            area: {
                x: (first.column + columns / 2) * map.tileWidth,
                y: (first.line + lines / 2) * map.tileHeight,
                width: columns * map.tileWidth,
                height: lines * map.tileHeight,
            },
            tiles,
        };
    }

    get player(): Readonly<Body> {
        return this.state.player;
    }

    get echo(): Readonly<Body> | null {
        return this.state.echo;
    }

    get finished() {
        return this.state.finished;
    }

    isHeld(plate: string) {
        return this.state.held[plate] ?? false;
    }

    isOpen(door: string) {
        return this.state.open[door] ?? false;
    }

    /** Move everything by a step, with the keys of the player and of the echo. It returns what happened. */
    step([keys, echoKeys]: readonly [Keys, Keys]): RoomEvent[] {
        const { state } = this;
        const { player } = state;
        const events: RoomEvent[] = [];
        const boxes: Game.ObstacleBox[] = [];

        if (state.echo) {
            const { x, y } = state.echo;

            this.moveBody(state.echo, echoKeys);

            const dx = state.echo.x - x;
            const dy = state.echo.y - y;

            if (player.ground === "echo") {
                const carried = Game.moveBox({
                    map: this.map,
                    layers: LAYER,
                    box: { ...BODY, x: player.x, y: player.y },
                    dx,
                    dy,
                });

                player.x = carried.x;
                player.y = carried.y;
            }

            boxes.push({
                ...BODY,
                x: state.echo.x,
                y: state.echo.y,
                oneWay: true,
                dy,
            });

            if (this.hasFallen(state.echo)) {
                state.echo = null;
                events.push("echoFall");
            }
        }

        if (!this.hasFallen(player)) {
            events.push(...this.moveBody(player, keys, boxes));
            if (this.hasFallen(player)) events.push("fall");
        }

        this.updatePlates(events);
        this.updateDoors(events);

        if (!state.finished && isTouching(player, this.gate)) {
            state.finished = true;
            events.push("gate");
        }

        return events;
    }

    private moveBody(
        body: Body,
        keys: Keys,
        boxes: readonly Game.ObstacleBox[] = [],
    ) {
        const events: RoomEvent[] = [];
        const wasOnGround = body.ground !== "none";
        const pressed = keys.jump && !body.held.jump;
        const direction = Number(keys.right) - Number(keys.left);

        if (direction > 0) body.facing = 1;
        else if (direction < 0) body.facing = -1;

        if (!keys.jump) body.speedY = Math.max(body.speedY, -RELEASED);
        if (pressed) body.buffered = EARLY_JUMP;

        const jumps = body.buffered > 0 && (wasOnGround || body.ledge > 0);

        if (jumps) {
            body.speedY = -JUMP;
            body.buffered = 0;
            body.ledge = 0;
            events.push("jump");
        } else if (!pressed) {
            body.buffered = Math.max(0, body.buffered - 1);
        }

        body.speedY = Math.min(MAX_FALL, body.speedY + GRAVITY);

        const moved = Game.moveBox({
            map: this.map,
            layers: LAYER,
            box: { ...BODY, x: body.x, y: body.y },
            dx: direction * RUN,
            dy: body.speedY,
            boxes,
            dropThrough: keys.down,
            snap: wasOnGround && !jumps ? SNAP : 0,
        });
        const { ground } = moved;

        body.x = moved.x;
        body.y = moved.y;
        body.held = { ...keys };
        body.ground =
            ground === null
                ? "none"
                : typeof ground === "string"
                  ? ground
                  : "echo";

        if (ground !== null) {
            if (!wasOnGround) events.push("land");
            body.speedY = 0;
            body.ledge = LATE_JUMP;
        } else {
            if (moved.top) body.speedY = Math.max(0, body.speedY);
            // In the step that leaves the ledge, it was still standing.
            if (!wasOnGround) body.ledge = Math.max(0, body.ledge - 1);
        }

        body.standing =
            ground === "tile" || ground === "slope" ? body.standing + 1 : 0;

        return events;
    }

    private hasFallen({ y }: Body) {
        return y - BODY.height / 2 > this.map.height;
    }

    /** If the player or the echo touches it. */
    private isTouched(box: Game.Box) {
        const { player, echo } = this.state;

        return (
            isTouching(player, box) || (echo !== null && isTouching(echo, box))
        );
    }

    private updatePlates(events: RoomEvent[]) {
        const { held } = this.state;

        for (const plate of this.plates) {
            const touched = this.isTouched(plate);

            if (touched && !held[plate.name]) events.push("plate");
            held[plate.name] = touched;
        }
    }

    private updateDoors(events: RoomEvent[]) {
        const { held, open } = this.state;

        for (const door of this.doorways) {
            const wanted =
                door.plates.length > 0 &&
                door.plates.every((plate) => held[plate]);

            if (wanted && !open[door.name]) {
                this.setDoor(door, true);
                events.push("open");
            } else if (
                !wanted &&
                open[door.name] &&
                !this.isTouched(door.area)
            ) {
                this.setDoor(door, false);
                events.push("close");
            }
        }
    }

    private setDoor({ name, tiles }: Door, open: boolean) {
        this.state.open[name] = open;

        for (const { column, line, number } of tiles) {
            this.map.setTile(LAYER, column, line, open ? 0 : number);
        }
    }

    getState() {
        return copyState(this.state);
    }

    setState(state: RoomState) {
        this.state = copyState(state);

        for (const door of this.doorways) {
            this.setDoor(door, this.isOpen(door.name));
        }
    }

    /** Put an echo where the player is. It replaces the one there was. */
    spawnEcho() {
        this.state.echo = copyBody(this.state.player);
    }
}

function isTouching(body: Body, { x, y, width, height }: Game.Box) {
    return (
        Math.abs(body.x - x) < (BODY.width + width) / 2 - TOUCH &&
        Math.abs(body.y - y) < (BODY.height + height) / 2 - TOUCH
    );
}

function copyBody(body: Body): Body {
    return { ...body, held: { ...body.held } };
}

function copyState({ player, echo, open, held, finished }: RoomState) {
    return {
        player: copyBody(player),
        echo: echo && copyBody(echo),
        open: { ...open },
        held: { ...held },
        finished,
    };
}
