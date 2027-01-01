import { Game } from "../shared";

export class Food extends Game.Container {
    constructor(size: number) {
        super();
        const leaf = new Game.Rectangle({
            x: size * 0.14,
            y: -size * 0.38,
            width: size * 0.42,
            height: size * 0.19,
            cornerRadius: size * 0.09,
            color: "#abed72",
        });
        leaf.rotateDegrees(-30);
        this.addChild(
            leaf,
            new Game.Rectangle({
                y: size * 0.09,
                width: size * 0.92,
                height: size * 0.8,
                cornerRadius: size * 0.36,
                color: "#ff6375",
            }),
            new Game.Circle({
                x: -size * 0.18,
                y: -size * 0.07,
                radius: size * 0.09,
                color: "#ffdfbc",
            }),
        );
    }
}

/** One emitter per game, with a different origin for each apple. */
export function appleBursts(scene: Game.Scene) {
    const sparks = new Game.ParticleEmitter({
        capacity: 36,
        random: Game.seededRandom(42), // effects never affect where food appears
    });
    scene.addElement(sparks);

    const onMotionChange = (reduce: boolean) => {
        if (reduce) sparks.clear();
    };
    Game.addEventListener("reducedmotionchange", onMotionChange);
    scene.onExit(() =>
        Game.removeEventListener("reducedmotionchange", onMotionChange),
    );

    return ({ x, y }: Game.Element) => {
        if (Game.prefersReducedMotion()) return;
        sparks.burst(12, (random) => {
            const angle = random() * Math.PI * 2;
            const speed = 80 + random() * 100;
            return {
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                color: random() < 0.5 ? "#ff6375" : "#ffe992",
                size: 2 + random() * 2,
                lifetime: 0.28,
            };
        });
    };
}
