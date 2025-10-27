precision mediump float;

uniform float u_time;
uniform vec2 u_resolution;
uniform vec4 u_mouse;

// Target aspect 768x432 (~16:9) with slight crop when needed (cover)
const float TARGET_W = 768.0;
const float TARGET_H = 432.0;

mat2 rot2D(float a){ return mat2(cos(a), -sin(a), sin(a), cos(a)); }
vec3 palette(float t){ return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.3, 0.416, 0.557))); }
float sdOctahedron(vec3 p, float s){ p = abs(p); return (p.x + p.y + p.z - s) * 0.57735027; }

float map(vec3 p){
  p.z += u_time * 0.4;
  p.xy = fract(p.xy) - 0.5;
  p.z  = mod(p.z, 0.25) - 0.125;
  return sdOctahedron(p, 0.15);
}

void main(){
  // Compute a cover rectangle with TARGET_W:TARGET_H inside the screen
  float targetAspect = TARGET_W / TARGET_H;
  float viewAspect = u_resolution.x / u_resolution.y;
  vec2 size = u_resolution;
  vec2 origin = vec2(0.0);
  if (viewAspect > targetAspect) {
    size.x = u_resolution.y * targetAspect;
    origin.x = 0.5 * (u_resolution.x - size.x);
  } else if (viewAspect < targetAspect) {
    size.y = u_resolution.x / targetAspect;
    origin.y = 0.5 * (u_resolution.y - size.y);
  }

  // Normalized view-space with preserved aspect (cover)
  vec2 uv = ((gl_FragCoord.xy - origin) * 2.0 - size) / size.y; // y-normalized

  vec2 m = (u_mouse.xy * 2.0 - u_resolution.xy) / u_resolution.y;
  if (u_mouse.z <= 0.0) {
    m = vec2(cos(u_time * 0.2), sin(u_time * 0.2));
  }

  vec3 ro = vec3(0.0, 0.0, -3.0);
  vec3 rd = normalize(vec3(uv, 1.0));
  vec3 col = vec3(0.0);
  float t = 0.0;

  for (int i = 0; i < 80; i++) {
    vec3 p = ro + rd * t;
    p.xy *= rot2D(t * 0.15 * m.x);
    p.y += sin(t * (m.y + 1.0) * 0.5) * 0.35;
    float d = map(p);
    t += d;
    if (d < 0.001 || t > 100.0) break;
  }

  col = palette(t * 0.04);
  gl_FragColor = vec4(col, 1.0);
}
