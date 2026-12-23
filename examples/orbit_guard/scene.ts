import { Game } from "../shared";
import { HEIGHT, WIDTH, Round, weapons } from "./round";

type Context = CanvasRenderingContext2D;
type Point = Game.Vector.Vector;
const TAU = Math.PI * 2;

function ring(
    ctx: Context,
    x: number,
    y: number,
    r: number,
    color: string,
    width = 1,
) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
}

function sky(ctx: Context) {
    const rng = new Game.RandomStreams(233).get("stars");
    const haze = ctx.createLinearGradient(0, HEIGHT, WIDTH, 0);
    haze.addColorStop(0, "#152c50");
    haze.addColorStop(0.42, "#091525");
    haze.addColorStop(1, "#201c42");
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (let i = 0; i < 580; i++) {
        ctx.globalAlpha = rng.float(0.12, 0.84);
        ctx.fillStyle = i % 3 ? "#d9eeff" : "#89bcfc";
        const x = rng.int(0, WIDTH),
            y = rng.int(0, HEIGHT);
        ctx.fillRect(x, y, 1.25, 1.25);
        if (i % 36 === 0) {
            ctx.fillRect(x - 2, y, 5, 1);
            ctx.fillRect(x, y - 2, 1, 5);
        }
    }
    ctx.globalAlpha = 1;
    // A gas giant crossing the bottom edge, and distant orbital tracks.
    const x = 47,
        y = HEIGHT + 123;
    const globe = ctx.createRadialGradient(x, y, 110, x, y, 236);
    globe.addColorStop(0, "#101634");
    globe.addColorStop(0.56, "#1c3261");
    globe.addColorStop(0.72, "#3c7ba5");
    globe.addColorStop(0.74, "#9ffaff");
    globe.addColorStop(0.75, "#3eabef66");
    globe.addColorStop(1, "#3075ea00");
    ctx.fillStyle = globe;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (const radius of [241, 370, 540]) ring(ctx, x, y, radius, "#9db9fb24");
    ctx.setLineDash([2, 8]);
    ring(ctx, WIDTH / 2, HEIGHT / 2, 142, "#b5f7ff36");
    ctx.setLineDash([]);
}

function craft(ctx: Context, body: Game.Circle, player: boolean) {
    ctx.save();
    ctx.translate(body.x, body.y);
    ctx.rotate(body.rotation);
    ctx.shadowColor = body.color;
    ctx.shadowBlur = 12;
    ctx.lineJoin = "round";
    ctx.lineWidth = 1.5;
    ctx.fillStyle = player ? "#b6fff4" : "#602137";
    ctx.strokeStyle = body.color;
    const hull = new Path2D(
        player
            ? "M22 0 L-15 -15 L-9 -4 L-13 0 L-9 4 L-15 15 Z"
            : "M13 -10 L8 0 L13 10 L-6 8 L-14 0 L-6 -8 Z",
    );
    ctx.fill(hull);
    ctx.stroke(hull);
    ctx.shadowBlur = 0;
    if (player) {
        ctx.fillStyle = "#0d4964";
        ctx.fill(new Path2D("M12 0 L-8 -5 L-4 0 L-8 5 Z"));
        ctx.fillStyle = "#27dcee";
        ctx.fill(new Path2D("M-13 -3 L-25 0 L-13 3 Z"));
    } else {
        ctx.fillStyle = "#ffe0c7";
        ctx.fillRect(-3, -2, 8, 4);
        ctx.fillStyle = body.color;
        ctx.fillRect(-9, -2, 3, 4);
    }
    ctx.restore();
}

function line(ctx: Context, a: Point, b: Point, color: string, width: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
}

// This small example draws its vector art in one layer on either renderer.
export class Scene extends Game.Element {
    private readonly sky = new Game.Drawing2D(sky);
    readonly flight = new Game.Drawing2D((ctx) => this.drawFlight(ctx));
    round = new Round();
    weapon = 0;
    aim?: Point;

    override clone() {
        return new Scene();
    }

    override drawElement(renderer: Game.Renderer) {
        renderer.draw2D(0, 0, WIDTH, HEIGHT, this.sky);
        renderer.draw2D(0, 0, WIDTH, HEIGHT, this.flight);
    }

    private drawFlight(ctx: Context) {
        const { enemies, ship, grace } = this.round;
        const reticle = this.aim ?? this.round.closest();
        const { color } = weapons[this.weapon];
        ctx.setLineDash([3, 5]);
        line(ctx, ship, reticle, color + "95", 1.5);
        ctx.setLineDash([]);
        for (const enemy of enemies) craft(ctx, enemy, false);
        if (!Game.prefersReducedMotion()) this.drawEffects(ctx);
        ring(
            ctx,
            ship.x,
            ship.y,
            28,
            grace ? "#ffe9ab" : "#75f4e955",
            grace ? 3 : 1,
        );
        craft(ctx, ship, true);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
            const start = (i * TAU) / 4 - 0.38;
            ctx.moveTo(
                reticle.x + 21 * Math.cos(start),
                reticle.y + 21 * Math.sin(start),
            );
            ctx.arc(reticle.x, reticle.y, 21, start, start + 0.76);
        }
        ctx.stroke();
    }

    private drawEffects(ctx: Context) {
        const { trace, bursts } = this.round;
        if (trace) {
            ctx.save();
            ctx.globalAlpha = Math.min(1, trace.life * 12);
            const { end, radius } = trace.shot;
            line(ctx, trace.from, end, trace.color + "66", 8);
            line(ctx, trace.from, end, "#ffffff", 2);
            if (radius) ring(ctx, end.x, end.y, radius, trace.color, 2);
            ctx.restore();
        }
        for (const burst of bursts) {
            const age = 1 - burst.life / 0.32;
            ctx.globalAlpha = 1 - age;
            for (let i = 0; i < 9; i++) {
                const at = (r: number) => ({
                    x: burst.x + Math.cos((i * TAU) / 9) * r,
                    y: burst.y + Math.sin((i * TAU) / 9) * r,
                });
                line(ctx, at(age * 34), at(age * 34 + 7), burst.color, 2);
            }
        }
        ctx.globalAlpha = 1;
    }
}
