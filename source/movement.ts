import * as Utilities from "@drk4/utilities";
import { Element } from "./element.js";
import * as Game from "./game.js";

export interface MovementArgs {
    element: Element;
    movementSpeed: number;
    /** Turn the element when using moveAngle(), moveVelocity() or follow(). Defaults to true. */
    faceDirection?: boolean;
}

export enum MovementState {
    stop, // element isn't moving
    angle, // move in a specific direction/angle
    destination, // move to a x/y position
    loop, // move between some x/y positions
    follow, // move towards an element position
}

/**
 * Basic Usage:
 *
 *     class Unit extends Game.Rectangle
 *         {
 *         constructor( args )
 *             {
 *             super( args );
 *
 *             this.logicEnabled = true;
 *             this.movement = new Game.Movement({
 *                     element: this,
 *                     movementSpeed: 100
 *                 });
 *             }
 *         logic( deltaTime )
 *             {
 *             this.movement.logic( deltaTime );
 *             }
 *         }
 *
 *     const unit = new Unit({
 *             width: 10,
 *             height: 10,
 *             color: 'red'
 *         });
 *     Game.addElement( unit );
 *
 *     unit.movement.moveAngle( Math.PI / 4 );
 *
 * Examples -- `basic_example`, `bullets`, `collision_detection`, `collision_spatial_partition`, `tower_defense`
 */
export class Movement {
    movementSpeed: number;
    /** Set to false to aim or spin independently of movement. */
    faceDirection: boolean;

    protected _element: Element | null;
    protected _movement_state: MovementState;
    protected _is_moving: boolean;
    protected _move_x: number;
    protected _move_y: number;
    protected _move_callback: (() => any) | null;
    protected _destination_x: number;
    protected _destination_y: number;
    protected _path: { x: number; y: number; callback: (() => any) | null }[];
    protected _loop_path_position: number; // when looping a path, to know what is the current position the element is going for (the path array position)
    protected _follow_target: Element | null;

    constructor(args: MovementArgs) {
        this.movementSpeed = args.movementSpeed;
        this.faceDirection = args.faceDirection ?? true;
        this._element = args.element;
        this._movement_state = MovementState.stop;
        this._is_moving = false;
        this._move_x = 0;
        this._move_y = 0;
        this._move_callback = null;
        this._destination_x = 0;
        this._destination_y = 0;
        this._path = [];
        this._loop_path_position = 0;
        this._follow_target = null;
    }

    /**
     * Clears any previous path, and forces the element to move to the specified position.
     */
    moveTo(x: number, y: number, callback?: () => any) {
        let moveCallback: (() => any) | null = callback ?? null;

        if (!Utilities.isFunction(callback)) {
            moveCallback = null;
        }

        this._movement_state = MovementState.destination;
        this._path.length = 0;
        this._path.push({
            x: x,
            y: y,
            callback: moveCallback,
        });

        this.logic = this.movementPathLogic;
        this.moveToNext();
    }

    /**
     * Move to the next position in the path.
     */
    moveToNext() {
        let next;

        if (this._movement_state === MovementState.loop) {
            this._loop_path_position++;

            if (this._loop_path_position >= this._path.length) {
                this._loop_path_position = 0;
            }

            next = this._path[this._loop_path_position];
        } else {
            next = this._path.shift();
        }

        if (next) {
            if (this._element === null) {
                return false;
            }

            this._is_moving = true;
            this._destination_x = next.x;
            this._destination_y = next.y;
            this._move_callback = next.callback;

            return true;
        } else {
            this._is_moving = false;
        }

        return false;
    }

    /**
     * Stop moving.
     */
    stop() {
        this._movement_state = MovementState.stop;
        this._path.length = 0;
        this._move_callback = null;
        this._is_moving = false;
        this._follow_target = null;
    }

    /**
     * Add a x/y position to the movement queue.
     *
     * @param x The x position.
     * @param y The y position.
     * @param callback Optional function to be called when it reaches this position.
     */
    queueMoveTo(x: number, y: number, callback?: () => any) {
        let moveCallback: (() => any) | null = callback ?? null;

        if (!Utilities.isFunction(callback)) {
            moveCallback = null;
        }

        if (!this._is_moving) {
            this.moveTo(x, y, moveCallback ?? undefined);
            return;
        }

        this._path.push({
            x: x,
            y: y,
            callback: moveCallback,
        });
    }

    /**
     * Move continuously between the positions in the path.
     *
     * @param path The path of the movement.
     */
    moveLoop(path: { x: number; y: number; callback?: () => any }[]) {
        this._movement_state = MovementState.loop;
        this._path = path.map(function (step) {
            return {
                x: step.x,
                y: step.y,
                callback: step.callback ?? null,
            };
        });
        this._loop_path_position = -1; // will be added in .moveToNext() and so will start at the 0 position

        this.logic = this.movementPathLogic;
        this.moveToNext();
    }

    /**
     * Move continuously in a specific angle.
     *
     * @param angle The angle of the direction. Positive clockwise.
     * @param degrees If the `angle` value is in degrees or radians.
     * @param callback To be called when it reaches the end of the canvas.
     */
    moveAngle(angle: number, degrees?: boolean, callback?: () => any) {
        if (degrees === true) {
            angle = (Math.PI / 180) * angle;
        }

        this.startVelocity(
            Math.cos(angle) * this.movementSpeed,
            Math.sin(angle) * this.movementSpeed,
            angle,
            callback,
        );
    }

    /**
     * Move at (x, y) pixels per second in the element's parent coordinates.
     * Zero velocity stops without turning. The configured movementSpeed is
     * kept for the next moveAngle(), path or follow(). As with moveAngle(),
     * the optional callback runs when the element is outside the canvas.
     */
    moveVelocity(x: number, y: number, callback?: () => any) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            throw new RangeError("Velocity components must be finite.");
        }
        if (x === 0 && y === 0) {
            this.stop();
            return;
        }
        if (this._movement_state !== MovementState.angle) this.stop();
        this.startVelocity(
            x,
            y,
            this.faceDirection ? Math.atan2(y, x) : 0,
            callback,
        );
    }

    private startVelocity(
        x: number,
        y: number,
        angle: number,
        callback?: () => any,
    ) {
        this._movement_state = MovementState.angle;
        this._is_moving = true;
        this._move_x = x;
        this._move_y = y;

        if (this.faceDirection && this._element !== null) {
            this._element.rotation = angle;
        }
        this._move_callback = callback ?? null;

        this.logic = this.movementAngleLogic;
    }

    /**
     * Move constantly towards the element's position.
     *
     * @param element The element to follow.
     * @param callback Called when the element that we're following is destroyed.
     */
    follow(element: Element, callback?: () => any) {
        this._movement_state = MovementState.follow;
        this._follow_target = element;
        this.logic = this.movementFollowLogic;
        this._move_callback = callback ?? null;
    }

    /**
     * Keep moving towards the target element's position.
     */
    protected movementFollowLogic(delta: number) {
        const target = this._follow_target;

        if (!target) {
            return;
        }

        if (target._destroyed) {
            if (this._move_callback) {
                this._move_callback();
            } else {
                this.stop();
            }

            return;
        }

        const element = this._element;

        if (element === null) {
            return;
        }

        // face the target (keeps the current rotation once it's on top of it)
        if (
            this.faceDirection &&
            (element.x !== target.x || element.y !== target.y)
        ) {
            element.rotation = Math.atan2(
                target.y - element.y,
                target.x - element.x,
            );
        }

        this._moveTowards(
            element,
            target.x,
            target.y,
            this.movementSpeed * delta,
        );
    }

    /**
     * Deals with movement in a certain direction/angle.
     * Calls the function callback when it reaches the end of the canvas.
     *
     * @param delta Time elapsed since the last update.
     */
    protected movementAngleLogic(delta: number) {
        if (this._is_moving) {
            const element = this._element;

            if (element === null) {
                return;
            }

            element.addToPosition(this._move_x * delta, this._move_y * delta);

            if (
                this._move_callback &&
                !Game.getCanvas().isInCanvas(element.x, element.y)
            ) {
                this._move_callback();
            }
        }
    }

    /**
     * Deals with movement to a x/y position.
     * Calls the function callback when it reaches the destination.
     *
     * @param delta Time elapsed since the last update.
     */
    protected movementPathLogic(delta: number) {
        const element = this._element;

        if (!this._is_moving || element === null) {
            return;
        }

        const reached = this._moveTowards(
            element,
            this._destination_x,
            this._destination_y,
            this.movementSpeed * delta,
        );

        if (reached) {
            // save the callback, since its going to be changed in the method below
            const moveCallback = this._move_callback;
            this.moveToNext();

            // this function is called after the '.moveToNext()', to allow it to cancel the movement, if needed
            if (moveCallback) {
                moveCallback();
            }
        }
    }

    /**
     * Move the element a distance towards a position (the direction is calculated every time, so it doesn't drift away).
     *
     * @return If it reached the position (it's placed exactly on it, instead of going past it).
     */
    protected _moveTowards(
        element: Element,
        x: number,
        y: number,
        distance: number,
    ) {
        const diffX = x - element.x;
        const diffY = y - element.y;
        const remaining = Math.sqrt(diffX * diffX + diffY * diffY);

        if (remaining <= distance) {
            element.setPosition(x, y);
            return true;
        }

        element.addToPosition(
            (diffX / remaining) * distance,
            (diffY / remaining) * distance,
        );

        return false;
    }

    /**
     * Its called in every update. This is going to be assigned to a different movement logic method, depending on the current movement type.
     *
     * @param _delta Time elapsed since the last update.
     */
    logic(_delta: number) {
        // empty
    }

    /**
     * Destroy the movement object (it stops, and lets go of the element).
     */
    destroy() {
        this.stop();
        this._element = null;
    }
}
