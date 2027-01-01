let query: MediaQueryList | undefined;

/** Only engine elements need to bypass draw interpolation after a reduced-motion step. @internal */
export const SNAP_TWEEN_PROPERTY = Symbol("snapTweenProperty");

// Keep the subscription separate. In Chromium a read of .matches after a DOM
// change can consume the pending change event on that MediaQueryList.
/** @internal */
export function motionQuery() {
    if (typeof window !== "undefined")
        return window.matchMedia?.("(prefers-reduced-motion: reduce)");
}

/**
 * Whether the player has asked the system to reduce motion. Safe to read before
 * Game.init(). Returns false when the browser has no media query support.
 * Listen for the game's `reducedmotionchange` event to update an existing scene.
 */
export function prefersReducedMotion() {
    query ??= motionQuery();
    return query?.matches ?? false;
}

/** @internal */
export function resetMotionQuery() {
    query = undefined;
}
