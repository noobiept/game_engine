import { Game } from "../shared";
import { MAX_RIPPLES, type Ripple } from "./ripples";

// A full-screen triangle. Each wave pushes the sample along its radius.
// Add the offsets before sampling so overlapping waves interfere.
const SHADER = /* wgsl */ `
    struct Pond {
        scene: vec4f, // width, height, seconds, wave count
        waves: array<vec4f, ${MAX_RIPPLES}>, // x, y, radius, strength
    }
    @group(0) @binding(0) var<uniform> pond: Pond;
    @group(0) @binding(1) var bed: texture_2d<f32>;
    @group(0) @binding(2) var linear: sampler;

    @vertex
    fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
        let corners = array(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
        return vec4f(corners[i], 0, 1);
    }

    @fragment
    fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
        let uv = position.xy / pond.scene.xy;
        let p = uv * vec2f(textureDimensions(bed));
        let t = pond.scene.z;
        let breeze = sin(p.y * 0.42 + t * 1.6) + sin(p.y * 0.19 + p.x * 0.04 - t);
        var offset = vec2f(breeze * 1.6, 0.55 * cos(p.x * 0.08 + t));
        var shine = 0.0;

        for (var i = 0u; i < u32(pond.scene.w); i++) {
            let wave = pond.waves[i];
            let delta = p - wave.xy;
            let r = length(delta);
            let d = wave.z - r;
            if (d > -12.0 && d < 48.0) {
                let envelope = smoothstep(-12.0, 0.0, d) * (1.0 - smoothstep(0.0, 48.0, d)) * wave.w;
                let phase = d * 0.33;
                offset += delta / max(1.0, r) * sin(phase) * 8.0 * envelope;
                shine += (pow(max(0.0, cos(phase)), 8.0) * 0.65 + 0.08) * envelope;
            }
        }
        let color = textureSample(bed, linear, uv + offset / vec2f(textureDimensions(bed))).rgb;
        return vec4f(color + shine * vec3f(0.56, 0.97, 1.0), 1.0);
    }
`;

export class Water extends Game.GPUDrawing {
    time = 0;
    waves: Ripple[] = [];
    private data = new Float32Array(4 * (1 + MAX_RIPPLES));
    private uniforms!: GPUBuffer;
    private group!: GPUBindGroup;
    private pipeline!: GPURenderPipeline;

    constructor(private bed: HTMLCanvasElement) {
        super();
    }

    override setUp(device: GPUDevice) {
        const module = device.createShaderModule({ code: SHADER });
        this.pipeline = device.createRenderPipeline({
            layout: "auto",
            vertex: { module, entryPoint: "vertex" },
            fragment: {
                module,
                entryPoint: "fragment",
                targets: [{ format: "rgba8unorm" }],
            },
        });
        this.uniforms = device.createBuffer({
            size: this.data.byteLength,
            usage: 0x40 | 0x08, // UNIFORM | COPY_DST
        });
        const size = [this.bed.width, this.bed.height];
        const texture = device.createTexture({
            size,
            format: "rgba8unorm",
            usage: 0x04 | 0x02 | 0x10, // TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT
        });
        device.queue.copyExternalImageToTexture(
            { source: this.bed },
            { texture },
            size,
        );
        this.group = device.createBindGroup({
            layout: this.pipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: this.uniforms } },
                { binding: 1, resource: texture.createView() },
                {
                    binding: 2,
                    resource: device.createSampler({
                        minFilter: "linear",
                        magFilter: "linear",
                    }),
                },
            ],
        });
    }

    override render(
        device: GPUDevice,
        encoder: GPUCommandEncoder,
        target: Game.GPUDrawingTarget,
    ) {
        this.data.set([
            target.width,
            target.height,
            this.time,
            this.waves.length,
        ]);
        this.waves.forEach(({ x, y, radius, strength }, i) => {
            this.data.set([x, y, radius, strength], 4 * (i + 1));
        });
        device.queue.writeBuffer(this.uniforms, 0, this.data);
        const pass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: target.view,
                    clearValue: [0, 0, 0, 1],
                    loadOp: "clear",
                    storeOp: "store",
                },
            ],
        });
        pass.setPipeline(this.pipeline);
        pass.setBindGroup(0, this.group);
        pass.draw(3);
        pass.end();
    }

    // Canvas 2D shows the crests on the same pond, without refraction.
    override fallback(
        renderer: Game.Renderer,
        x: number,
        y: number,
        width: number,
        height: number,
    ) {
        renderer.draw2D(x, y, width, height, (ctx) => {
            ctx.translate(x, y);
            ctx.scale(width / this.bed.width, height / this.bed.height);
            ctx.drawImage(this.bed, 0, 0);
            const opacity = ctx.globalAlpha;
            ctx.strokeStyle = "#adffff";
            for (const wave of this.waves) {
                for (let i = 0; i < 3; i++) {
                    const radius = wave.radius - 19 * i;
                    if (radius <= 0) break;
                    ctx.beginPath();
                    ctx.arc(wave.x, wave.y, radius, 0, 2 * Math.PI);
                    ctx.globalAlpha =
                        opacity * wave.strength * (0.75 - i * 0.32);
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.globalAlpha *= 0.16;
                    ctx.lineWidth = 10;
                    ctx.stroke();
                }
            }
        });
    }
}
