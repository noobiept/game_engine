/** @module Game */

import * as CollisionDetection from "./collision-detection/collision_detection.js";
import * as HighScore from "./highscore.js";
import * as Html from "./html.js";
import * as PathFinding from "./path_finding.js";
import * as Sound from "./sound.js";
import * as Transform from "./transform.js";
import * as Vector from "./vector.js";

export {
    type GameEvents,
    type GameLoopOptions,
    type InitArgs,
    activateMouseMoveEvents,
    addCanvas,
    addElement,
    addEventListener,
    addToGameLoop,
    disableMouseMoveEvents,
    getCanvas,
    getCanvasContainer,
    getFixedTimestep,
    getMousePosition,
    getTimeScale,
    init,
    isGameLoopRunning,
    removeAllCallbacks,
    removeElement,
    removeEventListener,
    removeFromGameLoop,
    setFixedTimestep,
    setFps,
    setMaxDeltaTime,
    setTimeScale,
    startGameLoop,
    step,
    stopGameLoop,
} from "./game.js";
export * from "./event_dispatcher.js";
export * from "./element.js";
export * from "./canvas.js";
export type { PointerAction, PointerData, PointerOptions } from "./pointer.js";
export * from "./camera.js";
export type { DebugOptions } from "./debug.js";
export { Drawing2D } from "./renderer/drawing_2d.js";
export { GPUDrawing, type GPUDrawingTarget } from "./renderer/gpu_drawing.js";
export type {
    BlendMode,
    FrameStats,
    Renderer,
    RendererImage,
    RendererInfo,
    RendererOption,
    RendererType,
    TextStyle,
} from "./renderer/renderer.js";
export * from "./container.js";
export * from "./bitmap.js";
export * from "./circle.js";
export * from "./light.js";
export * from "./flash.js";
export * from "./sparks.js";
export * from "./shockwave.js";
export * from "./particle_emitter.js";
export * from "./rectangle.js";
export * from "./grid.js";
export * from "./element_grid.js";
export * from "./movement.js";
export { prefersReducedMotion } from "./motion.js";
export * from "./preload.js";
export * from "./scrolling_bitmap.js";
export * from "./sprite.js";
export * from "./text.js";
export * from "./tilemap/move_box.js";
export * from "./tilemap/tile_layer.js";
export * from "./tilemap/tile_map.js";
export * from "./tilemap/tile_set.js";
export * from "./tilemap/tile_set_image.js";
export * from "./tilemap/tiled.js";
export * from "./tween.js";
export {
    getScene,
    Scene,
    type SceneInputOptions,
    type SceneListenOptions,
    type SceneLoopOptions,
    setScene,
} from "./scene.js";
export * from "./bullet.js";
export * from "./collision-detection/pixel_mask.js";
export * from "./weapon.js";
export * from "./cooldown.js";
export * from "./game_time.js";
export * from "./clock.js";
export * from "./random.js";
export * from "./input_buffer.js";
export * from "./rollback.js";
export * from "./peer.js";
export * from "./timeline.js";
export type { GamepadCode, GamepadStick } from "./gamepad.js";
export {
    Input,
    Keyboard,
    type KeyboardKey,
    type KeyboardKeys,
    type KeyboardOptions,
} from "./keyboard.js";
export * from "./message.js";
export { CheckAll } from "./collision-detection/collision_check_all.js";
export {
    SpatialPartition,
    type SpatialPartitionArgs,
} from "./collision-detection/collision_spatial_partition.js";
export {
    CollisionDetection,
    HighScore,
    Html,
    PathFinding,
    Sound,
    Transform,
    Vector,
};
