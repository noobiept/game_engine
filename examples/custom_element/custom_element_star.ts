import { Game } from "../shared";

interface StarArgs extends Omit<Game.CircleArgs, "color" | "radius"> {
    fillColor: string;
    strokeColor: string;
    outerRadius: number;
    innerRadius: number;
    spikes: number;
}

export class Star extends Game.Circle {
    fill_color: string;
    stroke_color: string;
    outer_radius: number;
    inner_radius: number;
    spikes: number;

    constructor(args: StarArgs) {
        super({
            ...args,
            color: args.fillColor,
            radius: args.outerRadius,
        });

        this.fill_color = args.fillColor;
        this.stroke_color = args.strokeColor;
        this.outer_radius = args.outerRadius;
        this.inner_radius = args.innerRadius;
        this.spikes = args.spikes;
    }

    override drawElement(renderer: Game.Renderer) {
        renderer.save();

        // the opacity, position, scale and rotation (between the last two steps, with `Game.setFixedTimestep()`)
        this._applyTransform(renderer);

        // the renderer has no paths, so draw the star with the 2d context, in a box around it (the outline is half
        // outside the points)
        const lineWidth = 2;
        const size = this.outer_radius + lineWidth;

        renderer.draw2D(-size, -size, size * 2, size * 2, (ctx) => {
            const step = Math.PI / this.spikes;
            let rotation = -Math.PI / 2;

            ctx.beginPath();
            ctx.moveTo(0, -this.outer_radius);

            let x, y;

            for (let a = 0; a < this.spikes; a++) {
                x = Math.cos(rotation) * this.outer_radius;
                y = Math.sin(rotation) * this.outer_radius;

                ctx.lineTo(x, y);

                rotation += step;

                x = Math.cos(rotation) * this.inner_radius;
                y = Math.sin(rotation) * this.inner_radius;

                ctx.lineTo(x, y);

                rotation += step;
            }

            ctx.closePath();

            ctx.lineWidth = lineWidth;
            ctx.lineJoin = "round"; // a sharp corner would go further out than the box
            ctx.strokeStyle = this.stroke_color;
            ctx.stroke();
            ctx.fillStyle = this.fill_color;
            ctx.fill();
        });

        renderer.restore();
    }

    override clone() {
        return new Star({
            fillColor: this.fill_color,
            strokeColor: this.stroke_color,
            outerRadius: this.outer_radius,
            innerRadius: this.inner_radius,
            spikes: this.spikes,
        });
    }
}
