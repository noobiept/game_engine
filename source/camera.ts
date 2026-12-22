import type { Renderer } from "./renderer/renderer.js";
import { hasReached } from "./time.js";
import type { Vector } from "./vector.js";

export interface CameraArgs {
    width: number;
    height: number;
    zoom?: number;
    bounds?: { x: number; y: number; width: number; height: number };
    random?: () => number;
}

export interface FollowOptions {
    /** Exponential response per second. Zero snaps to the target. */
    damping?: number;
    offsetX?: number;
    offsetY?: number;
    /** Supplying fit enables automatic zoom. Padding is in world units on each side. */
    fit?: { minZoom: number; maxZoom: number; padding?: number };
}

function positive(value: number) {
    if (!Number.isFinite(value) || value <= 0)
        throw new RangeError(
            "Expected a positive finite camera dimension or zoom",
        );
    return value;
}

function constrain(
    value: number,
    start: number,
    size: number,
    halfView: number,
) {
    if (size <= halfView * 2) return start + size / 2;
    return Math.max(start + halfView, Math.min(value, start + size - halfView));
}

/** A canvas view centered on (x, y) in world coordinates. */
export class Camera {
    x: number;
    y: number;
    width: number;
    height: number;
    paused = false;
    bounds?: CameraArgs["bounds"];
    private scale = 1;
    private targets: readonly Vector[] = [];
    private options: FollowOptions = {};
    private shakeX = 0;
    private shakeY = 0;
    private remaining = 0;
    private decay = 0;
    private readonly random: () => number;

    constructor(args: CameraArgs) {
        this.width = positive(args.width);
        this.height = positive(args.height);
        this.x = this.width / 2;
        this.y = this.height / 2;
        this.zoom = args.zoom ?? 1;
        this.bounds = args.bounds;
        this.random = args.random ?? Math.random;
        this.update(0);
    }

    get zoom() {
        return this.scale;
    }
    set zoom(value: number) {
        this.scale = positive(value);
    }

    /** Follow live world positions. Pass null to return to manual control. */
    follow(
        target: Vector | readonly Vector[] | null,
        options: FollowOptions = {},
    ) {
        const { fit, damping = 0 } = options;
        if (!(damping >= 0 && Number.isFinite(damping)))
            throw new RangeError("Invalid camera damping");
        if (
            fit &&
            (positive(fit.maxZoom) < positive(fit.minZoom) ||
                (fit.padding ?? 0) < 0)
        )
            throw new RangeError("Invalid camera fit");
        this.targets = target === null ? [] : "x" in target ? [target] : target;
        this.options = options;
    }

    /** Start a shake in screen pixels. A zero duration stops it immediately. */
    shake({ intensity, duration }: { intensity: number; duration: number }) {
        if (!(
            intensity >= 0 &&
            duration >= 0 &&
            Number.isFinite(intensity) &&
            Number.isFinite(duration)
        ))
            throw new RangeError("Invalid camera shake");
        this.remaining = duration;
        this.decay = duration ? intensity / duration : 0;
        this.shakeX = this.shakeY = 0;
    }

    /** Called after the attached canvas updates its children. */
    update(deltaTime: number) {
        if (this.paused) return;
        if (this.targets.length) {
            const { damping = 0, offsetX = 0, offsetY = 0, fit } = this.options;
            const amount = damping ? 1 - Math.exp(-damping * deltaTime) : 1;
            let minX = Infinity,
                maxX = -Infinity,
                minY = Infinity,
                maxY = -Infinity;
            for (const { x, y } of this.targets) {
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
            }
            if (fit) {
                const margin = 2 * (fit.padding ?? 0);
                const zoom = Math.min(
                    fit.maxZoom,
                    this.width / (maxX - minX + margin),
                    this.height / (maxY - minY + margin),
                );
                this.zoom += (Math.max(fit.minZoom, zoom) - this.zoom) * amount;
            }
            this.x += ((minX + maxX) / 2 + offsetX - this.x) * amount;
            this.y += ((minY + maxY) / 2 + offsetY - this.y) * amount;
        }
        if (this.bounds) {
            const b = this.bounds;
            this.x = constrain(
                this.x,
                b.x,
                b.width,
                this.width / (2 * this.zoom),
            );
            this.y = constrain(
                this.y,
                b.y,
                b.height,
                this.height / (2 * this.zoom),
            );
        }
        this.remaining = hasReached(deltaTime, this.remaining)
            ? 0
            : this.remaining - deltaTime;
        if (this.remaining > 0) {
            const strength = this.remaining * this.decay;
            this.shakeX = (this.random() * 2 - 1) * strength;
            this.shakeY = (this.random() * 2 - 1) * strength;
        } else this.shakeX = this.shakeY = 0;
    }

    /**
     * How much bigger things look at a depth (see `Element.parallax`). The camera zooms by moving closer: something
     * far away grows less. It's 0 for what the camera has passed.
     */
    zoomAt(parallax: number) {
        if (parallax === 1) return this.scale;
        const distance = 1 - parallax + parallax / this.scale; // 1 before moving closer
        return distance > 0 ? 1 / distance : 0;
    }

    private viewAt(parallax: number) {
        const { left, top } = this;
        const zoom = this.zoomAt(parallax);
        if (parallax === 1) return { left, top, zoom };
        // The layers line up at the center that the camera starts with.
        const x = this.width / 2;
        const y = this.height / 2;
        return {
            left: x + (left + x / this.scale - x) * parallax - x / zoom,
            top: y + (top + y / this.scale - y) * parallax - y / zoom,
            zoom,
        };
    }

    private get left() {
        const x = this.x - this.shakeX / this.zoom;
        const half = this.width / (2 * this.zoom);
        return (
            (this.bounds
                ? constrain(x, this.bounds.x, this.bounds.width, half)
                : x) - half
        );
    }

    private get top() {
        const y = this.y - this.shakeY / this.zoom;
        const half = this.height / (2 * this.zoom);
        return (
            (this.bounds
                ? constrain(y, this.bounds.y, this.bounds.height, half)
                : y) - half
        );
    }

    /** Where a position is drawn on the canvas, for an element with this `parallax`. */
    worldToScreen(x: number, y: number, parallax = 1) {
        const { left, top, zoom } = this.viewAt(parallax);
        return { x: (x - left) * zoom, y: (y - top) * zoom };
    }

    /** The position drawn at a point of the canvas, for an element with this `parallax`. */
    screenToWorld(x: number, y: number, parallax = 1) {
        const { left, top, zoom } = this.viewAt(parallax);
        return { x: x / zoom + left, y: y / zoom + top };
    }

    /** Test world bounds such as element.toAxisAligned(). Keep unknown bounds visible. */
    isVisible(
        box: { minX: number; minY: number; maxX: number; maxY: number } | null,
        parallax = 1,
    ) {
        const { left, top, zoom } = this.viewAt(parallax);
        return (
            zoom > 0 &&
            (!box ||
                (box.maxX >= left &&
                    box.minX <= left + this.width / zoom &&
                    box.maxY >= top &&
                    box.minY <= top + this.height / zoom))
        );
    }

    /** @internal */
    _apply(renderer: Renderer, parallax: number) {
        const { left, top, zoom } = this.viewAt(parallax);
        renderer.scale(zoom, zoom);
        renderer.translate(-left, -top);
    }
}
