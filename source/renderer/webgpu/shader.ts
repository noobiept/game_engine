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
    @location(4) circle: u32, // 1 for a circle
};

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) color: vec4<f32>,
    @location(2) local: vec2<f32>,
    @location(3) @interpolate(flat) circle: u32,
};

@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    let clip = input.position / uniforms.size * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0);

    output.position = vec4<f32>(clip, 0.0, 1.0);
    output.uv = input.uv;
    output.color = input.color;
    output.local = input.local;
    output.circle = input.circle;

    return output;
}

@fragment
fn fragmentMain(input: VertexOutput) -> @location(0) vec4<f32> {
    let color = textureSample(image, imageSampler, input.uv) * input.color;

    // a circle's edge fades out over a pixel, like the 2d context's antialiasing
    let distance = length(input.local);
    let pixel = fwidth(distance);
    let inside = 1.0 - smoothstep(1.0 - pixel * 0.5, 1.0 + pixel * 0.5, distance);

    return color * select(1.0, inside, input.circle == 1u);
}
`;
