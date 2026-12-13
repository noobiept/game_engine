import { seededRandom } from "@drk4/utilities";
import { Game } from "../shared";

type Context = CanvasRenderingContext2D;
export const WIDTH = 640;
export const HEIGHT = 480;
export const MOON = { x: 322, y: 78 };
const TURN = Math.PI * 2;

// x, y, radius. The smaller leaves around each flower are decorative.
export const PADS = [
    [109, 85, 35],
    [215, 166, 29],
    [515, 87, 40],
    [425, 193, 33],
    [75, 244, 30],
    [230, 289, 41],
    [552, 267, 36],
    [130, 395, 37],
    [357, 381, 43],
    [498, 403, 29],
];

function layer(width = WIDTH, height = HEIGHT) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Missing pond drawing context");
    return ctx;
}

function glow(
    ctx: Context,
    x: number,
    y: number,
    radius: number,
    color: string,
) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color);
    light.addColorStop(1, color.slice(0, 7) + "00");
    ctx.fillStyle = light;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function oval(
    ctx: Context,
    x: number,
    y: number,
    rx: number,
    ry: number,
    color: string | CanvasGradient,
) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TURN);
    ctx.fill();
}

// Paint the submerged layer once. The shader refracts this, including
// the moon's reflection, while the pads float above it.
export function pondBed() {
    const ctx = layer();
    const random = seededRandom(26).next;
    const { x, y } = MOON;
    ctx.fillStyle = "#09132f";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    glow(ctx, 304, 256, 398, "#13659c");
    glow(ctx, 148, 314, 210, "#0a9c9fa6");
    glow(ctx, 498, 272, 235, "#10b7ad99");

    // River stones, clearer in the shallows.
    for (let i = 0; i < 540; i++) {
        const sx = random() * WIDTH;
        const sy = random() * HEIGHT;
        const r = 2 + random() ** 3 * 20;
        ctx.globalAlpha =
            0.32 * (1 - Math.min(sx, WIDTH - sx, sy, HEIGHT - sy) / 260);
        oval(ctx, sx, sy, r, r * 0.72, "#061436");
        oval(ctx, sx, sy - 2, r * 0.92, r * 0.67, "#4f96b5");
    }
    ctx.globalAlpha = 1;
    glow(ctx, x, y, 230, "#657aff");
    glow(ctx, x, y, 123, "#93e4ff");
    glow(ctx, x, y, 65, "#fff6cf");
    oval(ctx, x, y, 34, 33, "#fffdea");

    // The broken path of moonlight and small glints across the surface.
    for (let i = 0; i < 420; i++) {
        const t = random();
        const dx = (random() - random()) * (54 + t * 115);
        const dy = 12 + t * 316;
        ctx.globalAlpha = (1 - t) ** 2 * random();
        oval(
            ctx,
            x + dx,
            y + dy,
            1 + random() * 19,
            0.4 + random() * 1.1,
            dy < 31 && i % 3 === 0 ? "#4b96db" : "#dbffff",
        );
    }
    for (let i = 0; i < 530; i++) {
        const sx = random() * WIDTH;
        const sy = random() * HEIGHT;
        ctx.globalAlpha = random() * 0.48;
        oval(
            ctx,
            sx,
            sy,
            1 + 12 * random() ** 4,
            0.3 + random() * 0.8,
            "#9dfaff",
        );
    }
    return ctx.canvas;
}

// In local coordinates a pad spans -1 to 1. Leave a notch, and trace
// the veins from the centre to the rim.
function leaf(ctx: Context, x: number, y: number, r: number, angle: number) {
    oval(ctx, x, y + 6, r * 1.08, r * 0.91, "#02142696");
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r, r * 0.86);
    ctx.rotate(angle);
    const green = ctx.createRadialGradient(-0.1, 0.1, 0, 0, 0, 1);
    green.addColorStop(0, "#115161");
    green.addColorStop(0.78, r > 25 ? "#28aa86" : "#147373");
    green.addColorStop(1, r > 25 ? "#95df86" : "#53b27e");
    ctx.fillStyle = green;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 1, 0.23, TURN - 0.23);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#beffba57";
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    for (let i = 1; i <= 11; i++) {
        const a = (i * TURN) / 12;
        ctx.moveTo(0, 0);
        ctx.lineTo(0.96 * Math.cos(a), 0.96 * Math.sin(a));
    }
    ctx.stroke();
    for (const [dx, dy, size] of [
        [-0.6, -0.32, 0.09],
        [-0.48, -0.51, 0.04],
        [0.29, 0.72, 0.05],
    ]) {
        oval(ctx, dx, dy, size, size, "#095166");
        oval(ctx, dx, dy - 0.03, size * 0.7, size * 0.7, "#c4fff6");
    }
    ctx.restore();
}

export function foliage() {
    const ctx = layer();
    const random = seededRandom(12).next;
    for (const [x, y, r] of PADS) {
        const a = random() * TURN;
        for (let i = 0; i < 3; i++) {
            const angle = a + i * 0.74;
            leaf(
                ctx,
                x + Math.cos(angle) * r * 1.36,
                y + Math.sin(angle) * r * 1.19,
                r * (0.64 - 0.14 * i),
                random() * TURN,
            );
        }
    }
    for (const [x, y, r] of PADS) {
        leaf(ctx, x, y, r, random() * TURN);
    }

    // Narrow blades of grass fan out from the bank.
    for (let i = 0; i < 90; i++) {
        ctx.save();
        const x = random() * WIDTH;
        ctx.translate(x, i % 2 ? HEIGHT + 5 : -5);
        if (i % 2 === 0) ctx.rotate(Math.PI);
        for (let j = 0; j < 5; j++) {
            const h =
                (12 + 64 * random()) *
                (0.14 + Math.abs(x - WIDTH / 2) / (WIDTH / 2));
            const dx = (random() - 0.5) * 2 * h;
            ctx.fillStyle = ["#021627", "#043344", "#0d5e60", "#14816c"][j % 4];
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(0, -h * 0.6, dx, -h);
            ctx.quadraticCurveTo(8, -h * 0.55, 9, 0);
            ctx.fill();
        }
        ctx.restore();
    }
    return new Game.Drawing2D((context) => context.drawImage(ctx.canvas, 0, 0));
}

// Cache the petals while still. Canvas 2D can blit the same image for
// every lily, and WebGPU keeps each drawing as a texture.
export function stillFlower(open: number) {
    const ctx = layer(100, 100);
    ctx.translate(50, 50);
    flower(ctx, open);
    return new Game.Drawing2D((target) =>
        target.drawImage(ctx.canvas, -50, -50),
    );
}

// The petals fan out and lift from a bud to a rosette.
export function flower(ctx: Context, open: number) {
    if (open > 0) {
        glow(ctx, 0, 0, 50 * open, "#ffc56e94");
    }
    ctx.save();
    ctx.scale(1, 0.78);
    for (let row = 0; row < 3; row++) {
        const count = 9 - row * 2;
        const length = 21 - row * 3 + 10 * open;
        const paint = ctx.createLinearGradient(0, 0, 0, -length);
        paint.addColorStop(0, "#bd2d70");
        paint.addColorStop(
            0.48,
            `rgb(255, ${103 + open * 72}, ${167 + open * 16})`,
        );
        paint.addColorStop(1, "#fff4db");
        ctx.fillStyle = paint;
        ctx.strokeStyle = "#ffebd9aa";
        ctx.lineWidth = 0.7;
        for (let i = 0; i < count; i++) {
            const angle = ((i + 0.5) / count - 0.5) * TURN;
            ctx.save();
            ctx.rotate(angle * (0.22 + open * 0.78) + row * open * 0.35);
            ctx.scale(1, 1 - (1 - open) * Math.abs(angle) * 0.1);
            ctx.beginPath();
            ctx.moveTo(0, 3);
            ctx.bezierCurveTo(-9, -3, -6, -length * 0.6, 0, -length);
            ctx.bezierCurveTo(6, -length * 0.6, 9, -3, 0, 3);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
    }
    ctx.restore();
    glow(ctx, 0, 0, 5 + 14 * open, "#ffb52e");
    oval(ctx, 0, 0, 2 + 5 * open, 2 + 4 * open, "#ffdc64");
    oval(ctx, 0, -1, 1 + 3 * open, 1 + 2 * open, "#ffffea");
}
