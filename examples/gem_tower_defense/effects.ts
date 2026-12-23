import { Game } from "../shared";
import { world } from "./world";

// The effects that come and go: flashes (`Game.Flash`) and bursts of sparks (`Game.Sparks`), which destroy themselves
// once they fade, and the chains' lines, which a tween fades. A busy wave makes hundreds of lights at once.

/**
 * A light that flashes and fades, spreading a bit.
 */
export function flash(
    x: number,
    y: number,
    color: string,
    radius: number,
    duration = 0.3,
    intensity = 1.5,
) {
    world.effects.addChild(
        new Game.Flash({
            x,
            y,
            radius,
            color,
            intensity,
            falloff: 1.5,
            duration,
            spread: 1.4,
        }),
    );
}

/**
 * Sparks that fly out from a place and fade, each one with a small light of the given color.
 */
export function sparks(x: number, y: number, color: string, count: number) {
    world.effects.addChild(
        new Game.Sparks({
            x,
            y,
            count,
            color: "#fff7e0",
            lightColor: color,
            distance: 42,
        }),
    );
}

/**
 * Lightning that jumps from one place to the next: a line between each two, which fades, and a flash where it lands.
 */
export function chain(
    points: readonly { x: number; y: number }[],
    color: string,
) {
    for (let a = 1; a < points.length; a++) {
        const from = points[a - 1];
        const to = points[a];
        const line = new Game.Rectangle({
            x: (from.x + to.x) / 2,
            y: (from.y + to.y) / 2,
            width: Math.hypot(to.x - from.x, to.y - from.y),
            height: 2,
            color: "#fffbe0",
        });

        line.rotation = Math.atan2(to.y - from.y, to.x - from.x);
        world.effects.addChild(line);
        new Game.Tween(line, { reducedMotion: "skip" })
            .to({ opacity: 0 }, 0.3)
            .call(() => line.destroy())
            .start();
        flash(to.x, to.y, color, 40, 0.3);
    }
}
