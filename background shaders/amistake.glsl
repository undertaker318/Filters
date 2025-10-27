#version 300 es
precision mediump float;

uniform float u_time;
uniform vec2 u_resolution;

out vec4 fragColor;

void main() {
    vec2 C = gl_FragCoord.xy;

    int i = 0;
    float d;
    float z = fract(dot(C, sin(C))) - 0.5;

    vec4 O = vec4(0.0);
    vec4 p = vec4(0.0);
    vec4 o = vec4(0.0); // accumulated color

    vec2 r = u_resolution.xy;

    for(i = 0; i < 50; i++) {
        // convert 2D pixel to 3D ray direction
        vec3 dir = normalize(vec3(C - 0.5 * r, r.y));
        p = vec4(z * dir, 0.1 * u_time);
        p.z += u_time;

        // save position
        O = p;

        // rotation / "happy accident" fractal
        float angle0 = cos(2.0 + O.z);
        float angle1 = cos(O.z);
        mat2 rot0 = mat2(angle0, -angle0, angle1, angle1);
        p.xy *= rot0;
        
        // chaotic extra rotation to mimic original bug
        mat2 rot1 = mat2(cos(O.x + O.y), -cos(O.z + O.w), cos(O.y + O.z), cos(O.x + O.w));
        p.xy *= rot1;

        // compute color contribution
        vec4 col = vec4(1.0) + sin(0.5 * O.z + length(p.xyz - O.xyz));
        col /= vec4(0.5 + 2.0 * dot(O.xy, O.xy));

        // domain repetition
        p = abs(fract(p) - 0.5);

        // distance to surfaces
        d = abs(min(length(p.xy) - 0.125, min(p.x, p.y) + 1e-3)) + 1e-3;

        // accumulate color
        o += col.w / d * col;

        // advance ray
        z += 0.6 * d;
    }

    // tone mapping / HDR compression
    fragColor = vec4(tanh(o.xyz / 2e4), 1.0);
}
