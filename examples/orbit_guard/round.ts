import {
    Circle,
    CollisionDetection,
    Movement,
    RandomStreams,
    Rectangle,
    Vector,
} from "../../source/index";

export const WIDTH = 720;
export const HEIGHT = 390;
export const weapons = [
    { name: "Pulse", color: "#5ff4dd", delay: 0.145 },
    { name: "Rail", color: "#bd9cff", delay: 0.53 },
    { name: "Burst", color: "#ffbc69", delay: 0.68 },
];

type Point = Vector.Vector;

export interface Shot {
    end: Point;
    victims: Circle[];
    radius: number;
}

// Detached shapes double as the positions used for drawing. The game owns targeting and damage.
export function shoot(
    ship: Point,
    aim: Point,
    weapon: number,
    enemies: Circle[],
): Shot {
    const direction = Vector.normalize(Vector.subtract(aim, ship));
    const travel = Vector.multiply(direction, Math.hypot(WIDTH, HEIGHT));
    const end = Vector.add(ship, travel);
    if (weapon === 1) {
        const beam = new Rectangle({
            x: ship.x,
            y: ship.y,
            width: 2,
            height: 16,
            color: weapons[1].color,
        });
        beam.rotation = Math.atan2(direction.y, direction.x);
        const hits = CollisionDetection.sweepAll(beam, travel, enemies);
        return { end, victims: hits.map((h) => h.target), radius: 0 };
    }
    const hit = CollisionDetection.raycast(ship, end, enemies);
    if (weapon === 2) {
        const point = hit?.point ?? aim;
        const blast = new Circle({
            x: point.x,
            y: point.y,
            radius: 62,
            color: weapons[2].color,
        });
        return {
            end: point,
            victims: CollisionDetection.queryArea(blast, enemies),
            radius: blast.radius,
        };
    }
    return {
        end: hit?.point ?? end,
        victims: hit ? [hit.target] : [],
        radius: 0,
    };
}

function drone(x: number, y: number) {
    return new Circle({ x, y, radius: 13, color: "#ff847c" });
}

export class Round {
    readonly ship = new Circle({
        x: WIDTH / 2,
        y: HEIGHT / 2,
        radius: 13,
        color: "#5ff4dd",
    });
    private readonly movement = new Movement({
        element: this.ship,
        movementSpeed: 185,
        faceDirection: false,
    });
    readonly enemies = [
        drone(488, 131),
        drone(608, 71),
        drone(574, 280),
        drone(535, 297),
        drone(170, 85),
        drone(128, 230),
    ];
    readonly bursts: { x: number; y: number; life: number; color: string }[] =
        [];
    private readonly random = new RandomStreams(42).get("drones");
    private readonly initialTime = 30;
    remaining = this.initialTime;
    hull = 3;
    score = 0;
    cooldown = 0;
    grace = 0;
    untilNext = 1;
    trace?: { from: Point; shot: Shot; color: string; life: number };

    get finished() {
        return this.remaining <= 0 || this.hull <= 0;
    }

    closest(): Point {
        const distance = (target: Point) =>
            Math.hypot(target.x - this.ship.x, target.y - this.ship.y);
        return (
            this.enemies.reduce<Circle | undefined>(
                (best, e) => (!best || distance(e) < distance(best) ? e : best),
                undefined,
            ) ?? { x: this.ship.x + 120, y: this.ship.y - 60 }
        );
    }

    private spawn() {
        const edge = this.random.int(0, 3);
        const x =
            edge < 2
                ? edge === 0
                    ? -16
                    : WIDTH + 16
                : this.random.float(0, WIDTH);
        const y =
            edge < 2
                ? this.random.float(0, HEIGHT)
                : edge === 2
                  ? -16
                  : HEIGHT + 16;
        this.enemies.push(drone(x, y));
        this.untilNext = 0.29 + this.remaining * 0.019;
    }

    // Return the shot for the sound effect, even when it missed.
    step(
        dt: number,
        move: Point,
        aim: Point | undefined,
        firing: boolean,
        weapon: number,
    ) {
        if (this.finished) return;
        this.remaining -= dt;
        if (this.remaining < 1e-9) this.remaining = 0;
        this.cooldown = Math.max(0, this.cooldown - dt);
        this.grace = Math.max(0, this.grace - dt);
        if ((this.untilNext -= dt) <= 0) this.spawn();
        if (this.trace && (this.trace.life -= dt) <= 0) this.trace = undefined;
        for (let i = this.bursts.length - 1; i >= 0; i--) {
            if ((this.bursts[i].life -= dt) <= 0) this.bursts.splice(i, 1);
        }
        const { ship, enemies } = this;
        const speed =
            this.movement.movementSpeed / Math.max(1, Vector.magnitude(move));
        this.movement.moveVelocity(speed * move.x, speed * move.y);
        this.movement.logic(dt);
        ship.x = Math.max(22, Math.min(WIDTH - 22, ship.x));
        ship.y = Math.max(22, Math.min(HEIGHT - 22, ship.y));
        const target = aim ?? this.closest();
        ship.rotation = Math.atan2(target.y - ship.y, target.x - ship.x);
        let shot: Shot | undefined;
        if (
            firing &&
            !this.cooldown &&
            (target.x !== ship.x || target.y !== ship.y)
        ) {
            shot = shoot(ship, target, weapon, enemies);
            const { color, delay } = weapons[weapon];
            this.trace = {
                from: { x: ship.x, y: ship.y },
                shot,
                color,
                life: 0.14,
            };
            this.cooldown = delay;
            for (const victim of shot.victims) {
                this.bursts.push({
                    x: victim.x,
                    y: victim.y,
                    life: 0.32,
                    color,
                });
                enemies.splice(enemies.indexOf(victim), 1);
                this.score += 100;
            }
        }
        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            e.rotation = Math.atan2(ship.y - e.y, ship.x - e.x);
            const step = (72 - this.remaining) * dt;
            e.addToPosition(
                Math.cos(e.rotation) * step,
                Math.sin(e.rotation) * step,
            );
            if (!ship.overlaps(e)) continue;
            this.bursts.push({ x: e.x, y: e.y, life: 0.32, color: e.color });
            enemies.splice(i, 1);
            if (!this.grace) {
                this.hull--;
                this.grace = 0.9;
            }
        }
        return shot;
    }
}
