// Resolve both public entries through the package's exports, after building dist/.
import * as Game from "@drk4/game-engine";
import { advanceFrame, RecordingRenderer } from "@drk4/game-engine/testing";

const renderer: Game.Renderer = new RecordingRenderer("webgpu");
new Game.Light({ radius: 24 }).draw(renderer);

// Keep the 5.1 surface fixed so adding a required method fails this check.
class LegacyRenderer implements Game.Renderer {
    type = "2d" as const;
    stats = null;
    lightCount = 0;
    save() {}
    restore() {}
    translate() {}
    scale() {}
    rotate() {}
    multiplyOpacity() {}
    fillRect() {}
    strokeRect() {}
    fillCircle() {}
    strokeCircle() {}
    drawImage() {}
    drawText() {}
    draw2D() {}
    drawGPU() {}
    drawLight() {}
}
const legacy = new LegacyRenderer();
new Game.Shockwave({ radius: 30 }).draw(legacy);
new Game.Circle({ radius: 10, color: "red", blend: "add" }).draw(legacy);
const recording = new RecordingRenderer();
const modes: [Game.BlendMode][] = recording.callsTo("setBlend");
const rings: [number, number, number, number, number][] =
    recording.callsTo("drawShockwave");

// A 5.1 keyboard subclass can match its own set of keys.
class Controls extends Game.Keyboard<"jump"> {
    matches(keys: Set<string>): boolean {
        return this._some("jump", keys);
    }
}

// A 5.2 overlay can initialize the public field with input disabled.
class Overlay extends Game.Canvas {
    override eventsEnabled = false;
}

const controls = new Game.Input({ left: "KeyA" }, { requireFreshPress: true });
const releases: "left"[] = controls.getReleases();
const reduced: boolean = Game.prefersReducedMotion();
Game.addEventListener("reducedmotionchange", (reduce: boolean) => {});
new Game.Tween({ x: 0 }, { reducedMotion: "skip" }).to({ x: 1 }, 2);
const loadedLayout: Promise<boolean> = Game.Keyboard.loadLayout();
const fireLabel: string = Game.Keyboard.getKeyLabel("Space", {
    Space: "Espace",
});
new Game.Movement({
    element: new Game.Container(),
    movementSpeed: 100,
    faceDirection: false,
}).moveVelocity(-80, 60);
controls.clear();
const initArgs: Game.InitArgs = {
    container: document.body,
    width: 320,
    height: 200,
    startPaused: true,
    signal: new AbortController().signal,
    sound: false,
    pointerEvents: { preventScroll: true, elements: false },
};
// Existing loop listeners can take optional arguments when called by the game.
const pause = (mute = false) => mute;
Game.addEventListener("pause", pause);
Game.removeEventListener("pause", pause);
Game.addEventListener("webgpuerror", (info) => console.warn(info.reason));
// @ts-expect-error Only webgpuerror receives device loss information.
Game.addEventListener("resume", (info: GPUDeviceLostInfo) =>
    console.warn(info.reason),
);
advanceFrame(1 / 60);
// @ts-expect-error The manual display clock is only on the testing entry.
Game.advanceFrame(1 / 60);
const shot = new Game.Rectangle({ width: 10, height: 2, color: "blue" });
const target = new Game.Circle({ radius: 7, color: "red" });
const options: Game.CollisionDetection.QueryOptions = { respectFilters: true };
const contact: number | null = Game.CollisionDetection.sweep(
    shot,
    { x: 20, y: 0 },
    target,
    { x: 1, y: 0 },
    options,
);
const overlap: boolean = shot.overlaps(target, options);
const anyOverlap: boolean = [target].some(shot.overlaps, shot);
new Game.Movement({ element: target, movementSpeed: 30, faceDirection: false });
new Game.Message({
    container: Game.getCanvasContainer(),
    body: "Paused",
    modal: true,
    label: "Pause menu",
    closeOnEscape: true,
});

const canvas = Game.getCanvas();
const move = new Game.Tween({ x: 0 }, { reducedMotion: "hold" }).to(
    { x: 5 },
    1,
);
const active: boolean = move.active;
// @ts-expect-error A tween is controlled with start() and remove().
move.active = false;
const sparks = new Game.ParticleEmitter();
[1, 2].forEach(sparks.burst, sparks);
sparks.burst(5, (random) => ({
    x: random(),
    color: "red",
}));
canvas.addEventListener("pointermove", (data) => {
    const p: Game.PointerData = data;
    const input: PointerEvent = p.event;
    shot.setPosition(p.x, p.y);
});
const targets = new Set([target]);
const path = { x: 12, y: 0 };
const ray: Game.CollisionDetection.CastHit<Game.Circle> | null =
    Game.CollisionDetection.raycast(shot, target, targets);
const hits = Game.CollisionDetection.sweepAll(shot, path, targets, {
    fromEnd: true,
    targetDisplacement: (enemy) => ({ x: enemy.deltaX, y: enemy.deltaY }),
});
const radius: number = hits[0].target.radius;
const nearby: Game.Circle[] = Game.CollisionDetection.queryArea(
    shot,
    targets,
    options,
);
document.addEventListener("pointerdown", Game.Sound.init, { once: true });
Game.addToGameLoop(Game.Sound.init, { interval: false });
Game.Sound.init(new AbortController().signal);
Game.Sound.setGroupGain("music", 0.5);
Game.Sound.setGroupGain("effects", document.createElement("input").value);
Game.Sound.setGlobalGain(document.createElement("input").checked);
const level: number = Game.Sound.getGroupGain("music");
Game.Sound.play(Game.Preload.requireAudio("laser"), { group: "effects" });
Game.Sound.connectMedia(document.createElement("audio"), "music");
const info: Game.RendererInfo = canvas.getRenderer();
canvas.draw((frame) => frame.fillRect(0, 0, 10, 10, "red"));
canvas.collectStats = true;
canvas.backgroundColor = "#162433";
canvas.draw((frame) => frame.strokeCircle(12, 10, 5, "red", 1.5));
canvas.draw((frame) => {
    frame.setBlend("add");
    frame.drawShockwave(12, 10, 5, 2, 1);
});
const stats: Readonly<Game.FrameStats> | null = info.stats;
if (stats) {
    // @ts-expect-error The last frame's snapshot is read-only.
    info.stats!.drawCalls++;
}
const point = canvas.clientToCanvas(10, 15);
new Game.Text({
    ...point,
    text: "Score",
    strokeColor: "white",
    strokeWidth: 2,
});
const light: Game.BitmapLight = {
    radius: 16,
    offsetX: 12,
    offsetY: -4,
    scaleX: 1.6,
    scaleY: 0.8,
};
const bitmap = new Game.Bitmap({ image: new Image(), light });
const distance: number = Math.hypot(bitmap.deltaX, bitmap.deltaY);
// @ts-expect-error Movement deltas are read-only.
bitmap.deltaX = distance;
// @ts-expect-error Movement deltas are read-only.
bitmap.deltaY = distance;
// Games can still build a numeric animation incrementally through SpriteArgs.
const spriteArgs: Game.SpriteArgs = {
    image: new Image(),
    frameWidth: 2,
    frameHeight: 1,
    animations: { idle: [0] },
};
spriteArgs.animations!.idle.push(1);
const first: number = spriteArgs.animations!.idle[0];
const sprite = new Game.Sprite(spriteArgs);
const timed: Game.SpriteArgs<Game.SpriteAnimations> = {
    ...spriteArgs,
    animations: { jump: [first, { frame: 1, duration: 0.1 }] as const },
};
new Game.Sprite(timed);
new Game.Sprite({
    ...spriteArgs,
    animations: { land: [{ frame: 2, event: "impact" }] },
});
const pose: Game.MaskedElement = {
    element: sprite,
    mask: new Uint8Array([1, 0]),
    mirrorX: true,
};
const hit: boolean = Game.overlapsPixels(pose, bitmap);
Game.overlapsPixels(bitmap, sprite);
new Game.Container({ paused: true }).paused = false;
// @ts-expect-error Only draw within a frame.
info.fillRect(0, 0, 10, 10, "red");
// @ts-expect-error Destruction is managed by the game loop.
canvas._removeChildren(new Set());
// @ts-expect-error Internal collision state.
Game._getCheckNumber();
// @ts-expect-error Tests use resetGame() from the testing entry.
Game._reset();
// @ts-expect-error Sound reset is part of resetGame().
Game.Sound._reset();

new Game.Html.Range({
    min: 0,
    max: 100,
    value: 50,
    onInput: (slider, value) => slider.setValue(value),
});

const tileSet = new Game.TileSet({
    name: "tiles",
    image: "tiles.png",
    tileWidth: 32,
    tileHeight: 32,
    count: 2,
    columns: 2,
    tiles: {
        0: { collision: "solid" },
        1: { collision: { left: 0, right: 1 } },
    },
});
const map = new Game.TileMap({
    columns: 2,
    lines: 1,
    tileWidth: 32,
    tileHeight: 32,
    tileSets: [{ first: 1, tileSet }],
    layers: [{ name: "ground", data: [1, 2] }],
});
const tile: Game.Tile | null = map.getTile("ground", 1, 0);
const lift: Game.ObstacleBox = { x: 1, y: 2, width: 3, height: 4, dy: -1 };
const moved: Game.MoveBoxResult = Game.moveBox({
    map,
    layers: ["ground"],
    box: shot,
    dx: 1,
    dy: 2,
    boxes: [lift],
});
const onLift: boolean = moved.ground === lift || moved.ground === "slope";
const tiled: Game.TileMap = Game.parseTiledMap(JSON.parse("{}"), {
    tileSets: { "tiles.json": {} },
});
const picture: Promise<Game.TileSetImage> = Game.prepareTileSet(
    tileSet,
    new Image(),
);
picture.then((image) =>
    Game.addElement(
        new Game.TileLayer({ map, layer: "ground", images: [image] }),
    ),
);
// @ts-expect-error A layer is drawn with the images of its tilesets.
new Game.TileLayer({ map, layer: "ground" });

// Existing subclasses can have their own reduced-motion state.
class LegacyTween extends Game.Tween {
    private reducedMotion = false;
}

// Generic helpers for custom events still accept names outside the DOM and pointer maps.
function watchHit<T extends Game.Element>(scene: Game.Scene, target: T) {
    scene.listen(target, "hit", (event: { damage: number }) => event.damage);
}
function watchLevel<T extends HTMLElement>(scene: Game.Scene, host: T) {
    scene.listen(host, "levelend", (event) => event.detail);
}
function watchCustom<T extends Game.EventDispatcher, Name extends string>(
    scene: Game.Scene,
    target: T,
    name: Name,
) {
    scene.listen(target, name, () => {});
}
function watchCanvas<T extends Game.Canvas>(scene: Game.Scene, target: T) {
    scene.listen(target, "pointerup", (event) => {
        // @ts-expect-error Generic canvas listeners still receive PointerData.
        event.canavsX;
    });
    // @ts-expect-error Even a generic canvas requires a valid pointer action.
    scene.listen(target, "pointerpu", () => {});
}

// A scene and the types of its listeners.
class Level extends Game.Scene {
    override paused = false;
    override enter() {
        const elapsed: number = this.elapsedMilliseconds;
        const play = this.createInput({ turn: ["KeyA", "ArrowUp"] });
        const turns: "turn"[] = play.getReleases();
        const menuOptions: Game.SceneInputOptions = { whilePaused: true };
        this.createInput({ resume: "Escape" }, menuOptions);
        // @ts-expect-error Unknown action name.
        play.wasReleased("trun");
        this.listen(window, "keydown", ({ code }) => code.length);
        this.listen(document.body, "click", ({ clientX }) => clientX);
        this.listen(new Game.EventDispatcher(), "hit", (data) => data);
        this.listen(canvas, "pointerup", (event) => {
            const x: number = event.canvasX;
            // @ts-expect-error PointerData has canvasX.
            event.canavsX;
        });
        // TypeScript widens names from a mutable array to string.
        for (const name of ["pointerdown", "pointerup"]) {
            this.listen(canvas, name, (event) => {
                const x: number = event.canvasX;
                // @ts-expect-error The callback still receives PointerData.
                event.canavsX;
            });
        }
        // @ts-expect-error An engine canvas only dispatches pointer actions.
        this.listen(canvas, "pointerpu", () => {});
        const options: Game.SceneLoopOptions = { delay: 1, whilePaused: true };
        this.addToGameLoop((deltaTime) => deltaTime * 2, options);
        this._start();
    }
    private _start() {}
}
Game.setScene(new Level());
const scene: Game.Scene | null = Game.getScene();

// @ts-expect-error The engine calls this one to enter the scene, so the compiler reports it. A `_start()` is fine.
class Clash extends Game.Scene {
    protected _startScene() {}
}
