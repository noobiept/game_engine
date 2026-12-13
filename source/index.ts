/** @module Game */

import * as CollisionDetection from "./collision-detection/collision_detection";
import * as HighScore from "./highscore";
import * as Html from "./html";
import * as PathFinding from "./path_finding";
import * as Sound from "./sound";
import * as Transform from "./transform";
import * as Vector from "./vector";

export * from "./game";
export * from "./event_dispatcher";
export * from "./element";
export * from "./canvas";
export { Drawing2D } from "./renderer/drawing_2d";
export { GPUDrawing, type GPUDrawingTarget } from "./renderer/gpu_drawing";
export type {
    Renderer,
    RendererImage,
    RendererOption,
    RendererType,
    TextStyle,
} from "./renderer/renderer";
export * from "./container";
export * from "./bitmap";
export * from "./circle";
export * from "./light";
export * from "./flash";
export * from "./sparks";
export * from "./rectangle";
export * from "./grid";
export * from "./element_grid";
export * from "./movement";
export * from "./preload";
export * from "./scrolling_bitmap";
export * from "./sprite";
export * from "./text";
export * from "./tween";
export * from "./bullet";
export * from "./weapon";
export * from "./cooldown";
export * from "./game_time";
export { Keyboard, type KeyboardKeys, type KeyboardOptions } from "./keyboard";
export * from "./message";
export { CheckAll } from "./collision-detection/collision_check_all";
export {
    SpatialPartition,
    type SpatialPartitionArgs,
} from "./collision-detection/collision_spatial_partition";
export {
    CollisionDetection,
    HighScore,
    Html,
    PathFinding,
    Sound,
    Transform,
    Vector,
};
