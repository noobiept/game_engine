import { Container, ContainerArgs } from "./container.js";
import { Movement } from "./movement.js";
import { Element } from "./element.js";

export interface BulletArgs extends ContainerArgs {
    // bullet moves in a fixed direction if an angle is given, until its out of the canvas (in radians)
    // or follows a target, if an Element is given instead
    angleOrTarget?: number | Element;
    damage?: number;
    movementSpeed: number;
}

/**
 * Basic Usage:
 *
 *     const bulletShape = new Game.Rectangle({
 *             width: 10,
 *             height: 2,
 *             color: 'blue'
 *         });
 *     const bullet = new Game.Bullet({
 *             x: 10,
 *             y: 10,
 *             angleOrTarget: 0,
 *             movementSpeed: 100
 *         });
 *     bullet.addChild( bulletShape );
 *     bullet.addEventListener( 'destroy', function( data )
 *         {
 *         console.log( 'Bullet destroyed!' );
 *         });
 *
 *     Game.addElement( bullet );
 *
 * Events:
 *
 * - `destroy` -- `listener( data: { element: Bullet; };` (when the bullet is destroyed)
 */
export class Bullet extends Container {
    movement: Movement | null;
    damage: number;
    element: Element | null;

    constructor(args: BulletArgs) {
        super(args);

        this.damage = args.damage ?? 1;
        this.movement = new Movement({
            element: this,
            movementSpeed: args.movementSpeed,
        });
        this.element = null;

        // angle or target argument
        const angleOrTarget = args.angleOrTarget ?? 0;

        // its an angle
        if (typeof angleOrTarget === "number") {
            this.setAngle(angleOrTarget);
        }

        // an Element as the target
        else {
            this.setTarget(angleOrTarget);
        }
    }

    /**
     * The bullet will travel in a set direction, based on the angle given.
     *
     * @param angle In radians.
     */
    setAngle(angle: number) {
        this.movement?.moveAngle(angle, false, () => {
            this.destroy();
        });
    }

    /**
     * The bullet will follow the target, until it hits.
     *
     * @param target The element to go to.
     */
    setTarget(target: Element) {
        this.movement?.follow(target, () => {
            this.destroy();
        });
    }

    /**
     * @param deltaTime Time elapsed since the last update.
     */
    override logic(deltaTime: number) {
        this.movement?.logic(deltaTime);
    }

    /**
     * Clear the target reference, before removing.
     * Dispatch the `destroy` event as well.
     */
    override destroy() {
        if (!this._destroyed) {
            this.movement?.destroy();
            this.movement = null;
            this.dispatchEvent("destroy", { element: this });

            super.destroy();
        }
    }

    /**
     * Create a clone of this element.
     */
    override clone() {
        const children = [];
        const length = this._children.length;

        for (let a = 0; a < length; a++) {
            children.push(this._children[a].clone());
        }

        const bullet = new Bullet({
            x: this.x,
            y: this.y,
            children: children,
            paused: this.paused,
            movementSpeed: this.movement?.movementSpeed ?? 0,
            damage: this.damage,
        });
        this._copyPropertiesTo(bullet);

        return bullet;
    }
}
