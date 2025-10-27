precision mediump float;
uniform float u_time;
uniform vec2 u_resolution;
uniform vec4 u_mouse;

// Preserve a 768x432 (~16:9) composition (cover)
const float TARGET_W = 768.0;
const float TARGET_H = 432.0;

#define PI    3.141592653
#define PI2   6.283185307

const float N = 3.0;
const float s4 = 0.577350; // ~1/sqrt(3)
const float s3 = 0.288683;
const float s2 = 0.866025; // sqrt(3)/2

vec3 clr, trm;
float tk, ln;
mat2 r2, r3;

mat2 rot(float g) { return mat2(cos(g), sin(g), -sin(g), cos(g)); }
float hash21(vec2 p) {
  p.x = mod(p.x, 3.0 * N);
  return fract(sin(dot(p, vec2(26.37, 45.93))) * 4374.23);
}

// Hexagon grid system: returns vec2 uv (cell coords) and vec2 id
vec4 hexgrid(vec2 uv){
  vec2 p1 = floor(uv/vec2(1.732,1.0)) + 0.5;
  vec2 p2 = floor((uv-vec2(1.0,0.5))/vec2(1.732,1.0)) + 0.5;
  vec2 h1 = uv - p1 * vec2(1.732, 1.0);
  vec2 h2 = uv - (p2 + 0.5) * vec2(1.732, 1.0);
  return dot(h1,h1) < dot(h2,h2) ? vec4(h1,p1) : vec4(h2,p2+0.5);
}

void draw(float d, float px, inout vec3 C){
  float b = abs(d) - tk;
  C = mix(C, C * 0.25, smoothstep(0.1 + px, -px, b - 0.01));
  C = mix(C, clr,       smoothstep(px, -px, b));
  C = mix(C, clamp(C + 0.2, C, vec3(0.95)), smoothstep(0.01 + px, -px, b + 0.1));
  C = mix(C, trm,       smoothstep(px, -px, abs(b) - ln));
}

void main(){
  // Compute cover rectangle for target aspect
  float targetAspect = TARGET_W / TARGET_H;
  float viewAspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 size = u_resolution;
  vec2 origin = vec2(0.0);
  if (viewAspect > targetAspect) {
    size.x = u_resolution.y * targetAspect;
    origin.x = 0.5 * (u_resolution.x - size.x);
  } else if (viewAspect < targetAspect) {
    size.y = u_resolution.x / targetAspect;
    origin.y = 0.5 * (u_resolution.y - size.y);
  }
  vec2 R = size;
  vec2 F = gl_FragCoord.xy - origin; // fragCoord in the fitted rect
  float T = u_time;
  vec2 M = (u_mouse.z > 0.0) ? u_mouse.xy : 0.5 * u_resolution;

  r2 = rot(1.047);
  r3 = rot(-1.047);

  // Screen to centered, aspect-corrected coords
  vec2 uv = (2.0 * F - R.xy) / max(R.x, R.y);

  // Polar transform and mouse offset
  uv = -vec2(log(length(uv)), atan(uv.y, uv.x)) - ((2.0 * M - R.xy) / R.xy);
  uv /= 3.628;
  uv *= N;

  uv.y += T * 0.05;
  uv.x += T * 0.15;
  float sc = 3.0;
  float px = fwidth(uv.x * sc);

  vec4 H = hexgrid(uv.yx * sc);
  vec2 p = H.xy, id = H.zw;
  float hs = hash21(id);

  if (hs < 0.5) p *= (hs < 0.25 ? r3 : r2);

  vec2 p0 = p - vec2(-s3, 0.5);
  vec2 p1 = p - vec2( s4,  0.0);
  vec2 p2 = p - vec2(-s3,-0.5);

  vec3 d3 = vec3(length(p0), length(p1), length(p2));
  vec2 pp = vec2(0.0);

  if (d3.x > d3.y) pp = p1;
  if (d3.y > d3.z) pp = p2;
  if (d3.z > d3.x && d3.y > d3.x) pp = p0;

  ln = 0.015;
  tk = 0.14 + 0.1 * sin(uv.x * 5.0 + T);

  vec3 C = vec3(0.0);

  // tile background (removed iChannel0; approximate solid mix)
  float d = max(abs(p.x) * 0.866025 + abs(p.y) / 2.0, abs(p.y)) - (0.5 - ln);
  C = mix(vec3(0.0125), vec3(0.906, 0.282, 0.075), smoothstep(px, -px, d));
  C = mix(C, C + 0.1, mix(smoothstep(px, -px, d + 0.035), 0.0, clamp(1.0 - (H.y + 0.15), 0.0, 1.0)));
  C = mix(C, C * 0.1, mix(smoothstep(px, -px, d + 0.025), 0.0, clamp(1.0 - (H.x + 0.5), 0.0, 1.0)));

  // base tile and empty vars
  float b = length(pp) - s3;
  float t = 1e5, g = 1e5;
  float tg = 1.0;

  hs = fract(hs * 53.71);

  // alternate tiles
  if (hs > 0.95) {
    vec2 p4 = p * r3, p5 = p * r2;
    b = length(vec2(p.x, abs(p.y) - 0.5));
    g = length(p5.x);
    t = length(p4.x);
    tg = 0.0;
  } else if (hs > 0.65) {
    b = length(p.x);
    g = min(length(p1) - s3, length(p1 + vec2(1.155, 0.0)) - s3);
    tg = 0.0;
  } else if (hs < 0.15) {
    vec2 p4 = p * r3, p5 = p * r2;
    t = length(p.x);
    b = length(p5.x);
    g = length(p4.x);
    tg = 0.0;
  } else if (hs < 0.22) {
    b = length(vec2(p.x, abs(p.y) - 0.5));
    g = min(length(p1) - s3, length(p1 + vec2(1.155, 0.0)) - s3);
  }

  clr = vec3(0.420, 0.278, 0.043);
  trm = vec3(0.0);

  // draw segments
  draw(t, px, C);
  draw(g, px, C);
  draw(b, px, C);

  // solid balls
  if (tg > 0.0){
    float v = length(p) - 0.25;
    C = mix(C, C * 0.25, smoothstep(0.1 + px, -px, v - 0.01));
    C = mix(C, clr,       smoothstep(px, -px, v));
    C = mix(C, clamp(C + 0.2, C, vec3(0.95)), smoothstep(0.01 + px, -px, v + 0.1));
    C = mix(C, trm,       smoothstep(px, -px, abs(v) - ln));
  }

  C = pow(C, vec3(0.4545));
  gl_FragColor = vec4(C, 1.0);
}
