/**
 * The shader that draws every quad: rectangles (with a white texture), images (or a part of them), and circles (a
 * quad whose pixels outside the circle are left out, with a smooth edge).
 *
 * The positions are in the canvas' pixels, from its top-left corner. The colors are premultiplied by their alpha, like
 * the textures, and blended the same way as the canvas' 2d context.
 */
export const SHADER = /* wgsl */ `
struct Uniforms {
    size: vec2<f32>, // the canvas' width and height, in pixels
};

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(1) @binding(0) var image: texture_2d<f32>;
@group(1) @binding(1) var imageSampler: sampler;

struct VertexInput {
    @location(0) position: vec2<f32>,
    @location(1) uv: vec2<f32>,
    @location(2) color: vec4<f32>,
    @location(3) local: vec2<f32>, // the position in the circle (1 is its edge)
    @location(4) inner: f32, // negative for a rectangle, zero for a disk, positive for a ring
};

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) color: vec4<f32>,
    @location(2) local: vec2<f32>,
    @location(3) @interpolate(flat) inner: f32,
};

@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    let clip = input.position / uniforms.size * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0);

    output.position = vec4<f32>(clip, 0.0, 1.0);
    output.uv = input.uv;
    output.color = input.color;
    output.local = input.local;
    output.inner = input.inner;

    return output;
}

@fragment
fn fragmentMain(input: VertexOutput) -> @location(0) vec4<f32> {
    let color = textureSample(image, imageSampler, input.uv) * input.color;

    // a circle's edge fades out over a pixel, like the 2d context's antialiasing
    let distance = length(input.local);
    let halfPixel = max(0.5 * fwidth(distance), 0.000001);
    if (input.inner < 0.0) {
        return color;
    }
    let outer = 1.0 - smoothstep(1.0 - halfPixel, 1.0 + halfPixel, distance);
    if (input.inner == 0.0) {
        return color * outer;
    }
    // Subtract coverage of the hole so even a subpixel ring fades at both edges.
    let hole = 1.0 - smoothstep(input.inner - halfPixel, input.inner + halfPixel, distance);
    return color * (outer - hole);
}
`;

/**
 * The shader of the lights: quads on the light map (which starts with the ambient light), each adding its color, which
 * fades from its center to its edge: `(1 - distance) ^ falloff`.
 */
export const LIGHT_SHADER = /* wgsl */ `
struct Uniforms {
    size: vec2<f32>, // the canvas' width and height, in pixels
};

@group(0) @binding(0) var<uniform> uniforms: Uniforms;

struct LightInput {
    @location(0) position: vec2<f32>,
    @location(1) local: vec2<f32>, // the position in the light (1 is its edge)
    @location(2) color: vec3<f32>, // multiplied by the intensity and the opacity
    @location(3) falloff: f32,
};

struct LightOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) local: vec2<f32>,
    @location(1) color: vec3<f32>,
    @location(2) falloff: f32,
};

@vertex
fn lightVertex(input: LightInput) -> LightOutput {
    var output: LightOutput;
    let clip = input.position / uniforms.size * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0);

    output.position = vec4<f32>(clip, 0.0, 1.0);
    output.local = input.local;
    output.color = input.color;
    output.falloff = input.falloff;

    return output;
}

@fragment
fn lightFragment(input: LightOutput) -> @location(0) vec4<f32> {
    let edge = max(1.0 - length(input.local), 0.0);
    let light = select(0.0, pow(edge, input.falloff), edge > 0.0);

    return vec4<f32>(min(input.color * light, vec3<f32>(1.0)), 0.0);
}
`;

const COVER_VERTEX = /* wgsl */ `
@vertex
fn coverVertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
    // a triangle that covers the canvas
    var corners = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));

    return vec4<f32>(corners[index], 0.0, 1.0);
}
`;

/**
 * Multiply what was drawn (on a texture) by the light map, with a triangle over the whole canvas. What isn't drawn is
 * dark too, as the colors are premultiplied by their alpha (they're over black).
 */
export const COMPOSITE_SHADER = /* wgsl */ `
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var lightMap: texture_2d<f32>;
${COVER_VERTEX}
@fragment
fn compositeFragment(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let pixel = vec2<i32>(position.xy);
    let color = textureLoad(scene, pixel, 0);
    let light = textureLoad(lightMap, pixel, 0);

    return vec4<f32>(color.rgb * light.rgb, 1.0);
}
`;

/**
 * The shader of the shockwaves: quads on a map of how far each pixel moves (in pixels), where they add up. It
 * calculates the same as `shiftAt()`.
 */
export const SHOCKWAVE_SHADER = /* wgsl */ `
struct Uniforms {
    size: vec2<f32>, // the canvas' width and height, in pixels
};

@group(0) @binding(0) var<uniform> uniforms: Uniforms;

struct WaveInput {
    @location(0) position: vec2<f32>,
    @location(1) local: vec2<f32>, // from its center, in the coordinate system it's drawn in
    @location(2) away: vec2<f32>, // from its center, on the canvas
    @location(3) ring: vec3<f32>, // its radius, half its thickness and its strength
};

struct WaveOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) local: vec2<f32>,
    @location(1) away: vec2<f32>,
    @location(2) @interpolate(flat) ring: vec3<f32>,
};

@vertex
fn waveVertex(input: WaveInput) -> WaveOutput {
    var output: WaveOutput;
    let clip = input.position / uniforms.size * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0);

    output.position = vec4<f32>(clip, 0.0, 1.0);
    output.local = input.local;
    output.away = input.away;
    output.ring = input.ring;

    return output;
}

@fragment
fn waveFragment(input: WaveOutput) -> @location(0) vec4<f32> {
    let distance = length(input.local);
    let fromRing = (distance - input.ring.x) / input.ring.y;
    let fade = max(1.0 - fromRing * fromRing, 0.0);
    let shift = clamp(input.ring.z * fade * fade, -distance / 2.0, distance / 2.0);

    return vec4<f32>(input.away * shift / max(distance, 0.0001), 0.0, 0.0);
}
`;

/**
 * Read the finished picture (a texture) through the map of how far its pixels moved, on the canvas.
 */
export const DISTORT_SHADER = /* wgsl */ `
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var moves: texture_2d<f32>;
@group(0) @binding(2) var smoothly: sampler;
${COVER_VERTEX}
@fragment
fn distortFragment(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let pixel = position.xy - textureLoad(moves, vec2<i32>(position.xy), 0).xy;

    return textureSampleLevel(picture, smoothly, pixel / vec2<f32>(textureDimensions(picture)), 0.0);
}
`;
