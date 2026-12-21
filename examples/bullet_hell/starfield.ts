import { Game } from "../shared";

// A 3D background, rendered on the GPU by the game itself (the engine stays 2D): stars that fly towards the camera, and
// a low-poly planet that turns, with a depth buffer (the stars go behind the planet) and 4 samples per pixel. The
// engine draws it like an image, in its place among the elements. With the 2d context, its fallback draws a part of
// the stars, and the planet as a circle.

const STAR_COUNT = 2000;
const FALLBACK_STEP = 4; // the 2d context draws every 4th star
const SAMPLES = 4;
const DEPTH_FORMAT: GPUTextureFormat = "depth24plus";
const BACKGROUND = "#050814";
const BACKGROUND_GPU = { r: 5 / 255, g: 8 / 255, b: 20 / 255, a: 1 };

// the camera looks along -z, at what's between NEAR and FAR in front of it, in a field of view of FOV (in radians)
const NEAR = 0.1;
const FAR = 20;
const FOV = 1.2;
const FOCAL = 1 / Math.tan(FOV / 2);

const STAR_SPEED = 0.08; // the part of the way from FAR to CLOSEST that a star goes in a second
const CLOSEST = 0.6; // where a star starts again far away
const SPREAD = 6; // how far from the middle the stars are (in x and y)
const STAR_SIZE = 0.03; // a star's radius

const PLANET = { x: 1.9, y: 1.7, z: -8, radius: 1.4 };
const PLANET_COLOR = "#2c5aa0";

// WebGPU's flags (`GPUBufferUsage`, `GPUTextureUsage` and `GPUShaderStage`), which TypeScript doesn't declare
const VERTEX_BUFFER = 0x20 | 0x8; // VERTEX | COPY_DST
const UNIFORM_BUFFER = 0x40 | 0x8; // UNIFORM | COPY_DST
const RENDER_ATTACHMENT = 0x10;
const VERTEX_STAGE = 0x1;

const f32 = (value: number) => value.toFixed(6);

const SHADER = /* wgsl */ `
    struct Uniforms {
        time: f32,
        aspect: f32, // the width divided by the height
    };

    @group(0) @binding(0) var<uniform> u: Uniforms;

    // a point in front of the camera, on the screen (with its depth, from 0 at NEAR to 1 at FAR)
    fn project(p: vec3f) -> vec4f {
        let a = ${f32(FAR)} / (${f32(NEAR)} - ${f32(FAR)});

        return vec4f(p.x * ${f32(FOCAL)} / u.aspect, p.y * ${f32(FOCAL)}, p.z * a + ${f32(NEAR)} * a, -p.z);
    }

    fn rotateY(p: vec3f, angle: f32) -> vec3f {
        let c = cos(angle);
        let s = sin(angle);

        return vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
    }

    fn rotateX(p: vec3f, angle: f32) -> vec3f {
        let c = cos(angle);
        let s = sin(angle);

        return vec3f(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
    }

    struct PlanetOut {
        @builtin(position) position: vec4f,
        @location(0) world: vec3f,
        @location(1) color: vec3f,
    };

    @vertex
    fn planetVertex(@location(0) local: vec3f, @location(1) color: vec3f) -> PlanetOut {
        let center = vec3f(${f32(PLANET.x)}, ${f32(PLANET.y)}, ${f32(PLANET.z)});
        let world = rotateX(rotateY(local, u.time * 0.25), 0.45) * ${f32(PLANET.radius)} + center;

        return PlanetOut(project(world), world, color);
    }

    @fragment
    fn planetFragment(in: PlanetOut) -> @location(0) vec4f {
        // each face is flat: its normal is how its position changes across the screen
        let normal = normalize(cross(dpdy(in.world), dpdx(in.world)));
        let light = max(dot(normal, normalize(vec3f(-0.6, 0.5, 0.7))), 0.0);

        return vec4f(in.color * (0.1 + 0.9 * light), 1.0);
    }

    struct StarOut {
        @builtin(position) position: vec4f,
        @location(0) corner: vec2f,
        @location(1) color: vec3f,
    };

    // a star is a square facing the camera: x and y are its place, z where it starts, and w its tint
    @vertex
    fn starVertex(@builtin(vertex_index) index: u32, @location(0) star: vec4f) -> StarOut {
        let corners = array(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
        let corner = corners[index];

        // it comes closer, and starts again far away (where it fades in)
        let way = fract(star.z + u.time * ${f32(STAR_SPEED)});
        let z = -mix(${f32(FAR)}, ${f32(CLOSEST)}, way);
        let world = vec3f(star.xy * ${f32(SPREAD)} + corner * ${f32(STAR_SIZE)}, z);
        let tint = mix(vec3f(0.7, 0.8, 1.0), vec3f(1.0, 0.9, 0.7), star.w);

        return StarOut(project(world), corner, tint * smoothstep(0.0, 0.3, way));
    }

    @fragment
    fn starFragment(in: StarOut) -> @location(0) vec4f {
        let glow = clamp(1.0 - length(in.corner), 0.0, 1.0);

        // added to what's behind it (the background is opaque)
        return vec4f(in.color * glow * glow, 0.0);
    }
`;

/**
 * The stars: for each one, its place (x and y, from -1 to 1), where it starts (from 0, far away, to 1, close), and its
 * tint (from 0, blue, to 1, yellow).
 */
function makeStars() {
    const stars = new Float32Array(STAR_COUNT * 4);

    for (let a = 0; a < stars.length; a++) {
        stars[a] = a % 4 < 2 ? Math.random() * 2 - 1 : Math.random();
    }

    return stars;
}

type Point = [number, number, number];

function normalize([x, y, z]: Point): Point {
    const length = Math.hypot(x, y, z);

    return [x / length, y / length, z / length];
}

function middle(a: Point, b: Point) {
    return normalize([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
}

/**
 * The planet's triangles: an icosahedron with each face split in 4, twice, on a sphere of radius 1. Each vertex is its
 * position and its face's color: ice near the poles, land or sea elsewhere.
 */
function makePlanet() {
    const t = (1 + Math.sqrt(5)) / 2;
    const corners = (
        [
            [-1, t, 0],
            [1, t, 0],
            [-1, -t, 0],
            [1, -t, 0],
            [0, -1, t],
            [0, 1, t],
            [0, -1, -t],
            [0, 1, -t],
            [t, 0, -1],
            [t, 0, 1],
            [-t, 0, -1],
            [-t, 0, 1],
        ] as Point[]
    ).map(normalize);
    const faces = [
        [0, 11, 5],
        [0, 5, 1],
        [0, 1, 7],
        [0, 7, 10],
        [0, 10, 11],
        [1, 5, 9],
        [5, 11, 4],
        [11, 10, 2],
        [10, 7, 6],
        [7, 1, 8],
        [3, 9, 4],
        [3, 4, 2],
        [3, 2, 6],
        [3, 6, 8],
        [3, 8, 9],
        [4, 9, 5],
        [2, 4, 11],
        [6, 2, 10],
        [8, 6, 7],
        [9, 8, 1],
    ];
    let triangles = faces.map((face) => face.map((index) => corners[index]));

    for (let level = 0; level < 2; level++) {
        triangles = triangles.flatMap(([a, b, c]) => {
            const ab = middle(a, b);
            const bc = middle(b, c);
            const ca = middle(c, a);

            return [
                [a, ab, ca],
                [b, bc, ab],
                [c, ca, bc],
                [ab, bc, ca],
            ];
        });
    }

    const data: number[] = [];

    for (const triangle of triangles) {
        const [x, y, z] = [0, 1, 2].map(
            (axis) => triangle.reduce((sum, point) => sum + point[axis], 0) / 3,
        );
        const land =
            Math.sin(x * 4 + 1) + 0.7 * Math.sin(y * 5) + Math.sin(z * 3 + 2) >
            0.5;
        const color =
            Math.abs(y) > 0.8
                ? [0.9, 0.95, 1]
                : land
                  ? [0.25, 0.6, 0.3]
                  : [0.15, 0.35, 0.75];

        for (const point of triangle) {
            data.push(...point, ...color);
        }
    }

    return new Float32Array(data);
}

/**
 * Renders the stars and the planet on the GPU, at the time it's given (in seconds).
 */
class StarfieldDrawing extends Game.GPUDrawing {
    time = 0;

    readonly stars = makeStars();
    protected _planet = makePlanet();

    protected _uniforms: GPUBuffer | null = null;
    protected _group: GPUBindGroup | null = null;
    protected _star_buffer: GPUBuffer | null = null;
    protected _planet_buffer: GPUBuffer | null = null;
    protected _star_pipeline: GPURenderPipeline | null = null;
    protected _planet_pipeline: GPURenderPipeline | null = null;
    protected _samples: GPUTexture | null = null; // the colors, with 4 samples per pixel (averaged on the target)
    protected _depth: GPUTexture | null = null;

    override setUp(device: GPUDevice) {
        const module = device.createShaderModule({ code: SHADER });
        const groupLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: VERTEX_STAGE,
                    buffer: { type: "uniform" },
                },
            ],
        });
        const layout = device.createPipelineLayout({
            bindGroupLayouts: [groupLayout],
        });

        this._uniforms = device.createBuffer({
            size: 16,
            usage: UNIFORM_BUFFER,
        });
        this._group = device.createBindGroup({
            layout: groupLayout,
            entries: [{ binding: 0, resource: { buffer: this._uniforms } }],
        });
        this._star_buffer = this._buffer(device, this.stars);
        this._planet_buffer = this._buffer(device, this._planet);

        // the planet hides what's behind it
        this._planet_pipeline = device.createRenderPipeline({
            layout,
            vertex: {
                module,
                entryPoint: "planetVertex",
                buffers: [
                    {
                        arrayStride: 24,
                        attributes: [
                            {
                                shaderLocation: 0,
                                offset: 0,
                                format: "float32x3",
                            },
                            {
                                shaderLocation: 1,
                                offset: 12,
                                format: "float32x3",
                            },
                        ],
                    },
                ],
            },
            fragment: {
                module,
                entryPoint: "planetFragment",
                targets: [{ format: "rgba8unorm" }],
            },
            depthStencil: {
                format: DEPTH_FORMAT,
                depthWriteEnabled: true,
                depthCompare: "less",
            },
            multisample: { count: SAMPLES },
        });

        // the stars add their light, where nothing is in front of them
        this._star_pipeline = device.createRenderPipeline({
            layout,
            vertex: {
                module,
                entryPoint: "starVertex",
                buffers: [
                    {
                        arrayStride: 16,
                        stepMode: "instance",
                        attributes: [
                            {
                                shaderLocation: 0,
                                offset: 0,
                                format: "float32x4",
                            },
                        ],
                    },
                ],
            },
            fragment: {
                module,
                entryPoint: "starFragment",
                targets: [
                    {
                        format: "rgba8unorm",
                        blend: {
                            color: {
                                srcFactor: "one",
                                dstFactor: "one",
                                operation: "add",
                            },
                            alpha: {
                                srcFactor: "zero",
                                dstFactor: "one",
                                operation: "add",
                            },
                        },
                    },
                ],
            },
            depthStencil: {
                format: DEPTH_FORMAT,
                depthWriteEnabled: false,
                depthCompare: "less",
            },
            multisample: { count: SAMPLES },
        });

        // the textures were the last device's
        this._samples = null;
        this._depth = null;
    }

    override render(
        device: GPUDevice,
        encoder: GPUCommandEncoder,
        target: Game.GPUDrawingTarget,
    ) {
        if (
            this._uniforms === null ||
            this._group === null ||
            this._star_buffer === null ||
            this._planet_buffer === null ||
            this._star_pipeline === null ||
            this._planet_pipeline === null
        ) {
            return;
        }

        const { samples, depth } = this._textures(device, target);

        device.queue.writeBuffer(
            this._uniforms,
            0,
            new Float32Array([this.time, target.width / target.height, 0, 0]),
        );

        const pass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: samples.createView(),
                    resolveTarget: target.view,
                    clearValue: BACKGROUND_GPU,
                    loadOp: "clear",
                    storeOp: "discard",
                },
            ],
            depthStencilAttachment: {
                view: depth.createView(),
                depthClearValue: 1,
                depthLoadOp: "clear",
                depthStoreOp: "discard",
            },
        });

        pass.setBindGroup(0, this._group);
        pass.setPipeline(this._planet_pipeline);
        pass.setVertexBuffer(0, this._planet_buffer);
        pass.draw(this._planet.length / 6);
        pass.setPipeline(this._star_pipeline);
        pass.setVertexBuffer(0, this._star_buffer);
        pass.draw(6, STAR_COUNT);
        pass.end();
    }

    /**
     * With the 2d context: a part of the stars, where the GPU puts them, and the planet as a circle (in front of the
     * stars that are further away).
     */
    override fallback(
        renderer: Game.Renderer,
        x: number,
        y: number,
        width: number,
        height: number,
    ) {
        const aspect = width / height;
        const project = (pointX: number, pointY: number, z: number) => ({
            x: x + ((1 + (pointX * FOCAL) / aspect / -z) / 2) * width,
            y: y + ((1 - (pointY * FOCAL) / -z) / 2) * height,
            scale: ((FOCAL / -z) * height) / 2, // pixels per unit, at that depth
        });
        const near: (() => void)[] = [];

        renderer.fillRect(x, y, width, height, BACKGROUND);

        for (let a = 0; a < STAR_COUNT; a += FALLBACK_STEP) {
            const index = a * 4;
            const way = (this.stars[index + 2] + this.time * STAR_SPEED) % 1;
            const z = -(FAR + (CLOSEST - FAR) * way);
            const star = project(
                this.stars[index] * SPREAD,
                this.stars[index + 1] * SPREAD,
                z,
            );
            const tint = this.stars[index + 3];
            const fade = Math.min(1, way / 0.3);
            const color = `rgba(${Math.round(180 + 75 * tint)}, ${Math.round(205 + 25 * tint)}, ${Math.round(255 - 75 * tint)}, ${fade})`;
            const draw = () =>
                renderer.fillCircle(
                    star.x,
                    star.y,
                    Math.max(0.5, STAR_SIZE * star.scale * 0.6),
                    color,
                );

            if (z < PLANET.z) {
                draw();
            } else {
                near.push(draw);
            }
        }

        const planet = project(PLANET.x, PLANET.y, PLANET.z);

        renderer.fillCircle(
            planet.x,
            planet.y,
            PLANET.radius * planet.scale,
            PLANET_COLOR,
        );

        for (const draw of near) {
            draw();
        }
    }

    /**
     * Make a vertex buffer with the given data.
     */
    protected _buffer(device: GPUDevice, data: Float32Array) {
        const buffer = device.createBuffer({
            size: data.byteLength,
            usage: VERTEX_BUFFER,
        });

        device.queue.writeBuffer(buffer, 0, data);

        return buffer;
    }

    /**
     * The textures with 4 samples per pixel (the colors and the depth), of the target's size.
     */
    protected _textures(device: GPUDevice, target: Game.GPUDrawingTarget) {
        let samples = this._samples;
        let depth = this._depth;

        if (
            samples === null ||
            depth === null ||
            samples.width !== target.width ||
            samples.height !== target.height
        ) {
            samples?.destroy();
            depth?.destroy();

            const size = [target.width, target.height];

            samples = device.createTexture({
                size,
                format: target.format,
                sampleCount: SAMPLES,
                usage: RENDER_ATTACHMENT,
            });
            depth = device.createTexture({
                size,
                format: DEPTH_FORMAT,
                sampleCount: SAMPLES,
                usage: RENDER_ATTACHMENT,
            });
            this._samples = samples;
            this._depth = depth;
        }

        return { samples, depth };
    }
}

/**
 * The 3D background, as an element: it covers its box (`width` by `height`, centered on its position), and moves the
 * stars and turns the planet in each update.
 */
export class Starfield extends Game.Rectangle {
    readonly drawing = new StarfieldDrawing();

    constructor(x: number, y: number, width: number, height: number) {
        super({ x, y, width, height, color: BACKGROUND });
        this.logicEnabled = true;
    }

    override logic(deltaTime: number) {
        this.drawing.time += deltaTime;
    }

    override drawElement(renderer: Game.Renderer) {
        renderer.save();
        this._applyTransform(renderer);
        renderer.drawGPU(
            -this._half_width,
            -this._half_height,
            this._width,
            this._height,
            this.drawing,
        );
        renderer.restore();
    }
}
