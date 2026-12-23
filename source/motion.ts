let query: MediaQueryList | undefined;

/** @internal */
export function motionQuery() {
    if (!query && typeof window !== "undefined") {
        query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    }
    return query;
}

/**
 * Whether the player has asked the system to reduce motion. Safe to read before
 * Game.init(). Returns false when the browser has no media query support.
 * Listen for the game's `reducedmotionchange` event to update an existing scene.
 */
export function prefersReducedMotion() {
    return motionQuery()?.matches ?? false;
}

/** @internal */
export function resetMotionQuery() {
    query = undefined;
}
