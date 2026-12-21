import type { Container } from "./container.js";
import type { Element } from "./element.js";
import type { Renderer } from "./renderer/renderer.js";

/** Diagnostic overlays use current simulation positions, including invisible collision shapes. */
export interface DebugOptions {
    showCollisions: boolean;
    showBounds: boolean;
    showOrigins: boolean;
}

/** @internal */
export function drawDebug(
    renderer: Renderer,
    elements: readonly Element[],
    options: DebugOptions,
    inherited?: string,
) {
    for (const element of elements) {
        if (element.isDestroyed()) continue;
        if (options.showOrigins) {
            const { x, y } = element.getWorldOrigin();
            renderer.fillCircle(x, y, 3, "#ff4694");
        }
        if (options.showBounds) {
            const b = element.toAxisAligned();
            if (b)
                renderer.strokeRect(
                    b.minX,
                    b.minY,
                    b.maxX - b.minX,
                    b.maxY - b.minY,
                    "#ffd24a",
                );
        }

        const color =
            element.debugColor ??
            inherited ??
            (element.category || element.collidesWith ? "#5bffab" : undefined);
        if (
            "getAllChildren" in element &&
            typeof element.getAllChildren === "function"
        ) {
            drawDebug(
                renderer,
                (element as Container).getAllChildren(),
                options,
                color,
            );
        } else if (options.showCollisions && color) {
            for (const polygon of element.getVertices() ?? []) {
                for (let i = 0; i < polygon.length; i++) {
                    const a = polygon[i],
                        b = polygon[(i + 1) % polygon.length];
                    const dx = b.x - a.x,
                        dy = b.y - a.y;
                    if (dx === 0 && dy === 0) continue;
                    renderer.save();
                    renderer.translate(a.x, a.y);
                    renderer.rotate(Math.atan2(dy, dx));
                    renderer.fillRect(
                        -0.75,
                        -0.75,
                        Math.hypot(dx, dy) + 1.5,
                        1.5,
                        color,
                    );
                    renderer.restore();
                }
            }
        }
    }
}
