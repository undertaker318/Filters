(function(){
  const MODE = {
    PASSTHROUGH: 0,
    GRAY: 1,
    INVERT: 2,
    SOBEL: 3,
    LAPLACE: 4,
    DOG: 5,
    TOON: 6,
    OUTLINE_OVERLAY: 7,
    BOXBLUR3: 8,
    GAUSS5: 9,
    SHARPEN: 10,
    EMBOSS: 11,
    POSTERIZE: 12,
    THRESHOLD: 13,
    SEPIA: 14,
    PIXELATE: 15,
    VIGNETTE: 16,
  };

  // Fragment shader tailored for sdiv (no v_uv; uses gl_FragCoord and u_resolution)
  const EFFECTS_FRAG = `#version 300 es
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_resolution;   // canvas size in pixels
uniform vec2 u_texSize;      // source texture size in pixels
uniform float u_time;
uniform int u_mode;
uniform float u_amount;      // [0..1]
uniform float u_scale;       // e.g., pixel size
out vec4 fragColor;

// Helpers
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 texSample(vec2 uv){ return texture(u_tex, uv).rgb; }
vec2 texel(){ return 1.0 / u_texSize; }

// Fit: map screen pixel to [0,1] uv with contain (letterbox if needed)
bool mapToUV(out vec2 uv){
  float texAspect = u_texSize.x / max(1.0, u_texSize.y);
  float viewAspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 size = u_resolution;
  vec2 origin = vec2(0.0);
  if (viewAspect > texAspect) {
    size.x = u_resolution.y * texAspect;
    origin.x = 0.5 * (u_resolution.x - size.x);
  } else {
    size.y = u_resolution.x / texAspect;
    origin.y = 0.5 * (u_resolution.y - size.y);
  }
  uv = (gl_FragCoord.xy - origin) / size; // 0..1 inside fitted rect
  return all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
}

float g(vec2 uv){ return luma(texSample(uv)); }

vec3 sobel(vec2 uv){
  vec2 t = texel();
  float tl = g(uv + vec2(-t.x, -t.y));
  float  l = g(uv + vec2(-t.x,  0.0));
  float bl = g(uv + vec2(-t.x,  t.y));
  float  t0 = g(uv + vec2(0.0, -t.y));
  float  c0 = g(uv);
  float  b0 = g(uv + vec2(0.0,  t.y));
  float tr = g(uv + vec2( t.x, -t.y));
  float  r = g(uv + vec2( t.x,  0.0));
  float br = g(uv + vec2( t.x,  t.y));
  float gx = -tl - 2.0*l - bl + tr + 2.0*r + br;
  float gy = -tl - 2.0*t0 - tr + bl + 2.0*b0 + br;
  float mag = sqrt(gx*gx + gy*gy);
  return vec3(mag);
}

float laplace(vec2 uv){
  vec2 t = texel();
  float c = g(uv);
  float s = g(uv + vec2(0.0,  t.y));
  float n = g(uv + vec2(0.0, -t.y));
  float e = g(uv + vec2( t.x, 0.0));
  float w = g(uv + vec2(-t.x, 0.0));
  float val = (n + s + e + w - 4.0*c);
  return abs(val);
}

vec3 gaussian3(vec2 uv){
  vec2 t = texel();
  float k[9];
  k[0]=1.0; k[1]=2.0; k[2]=1.0;
  k[3]=2.0; k[4]=4.0; k[5]=2.0;
  k[6]=1.0; k[7]=2.0; k[8]=1.0;
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  int idx = 0;
  for(int j=-1;j<=1;j++){
    for(int i=-1;i<=1;i++){
      float w = k[idx++];
      acc += texSample(uv + vec2(float(i)*t.x, float(j)*t.y)) * w;
      wsum += w;
    }
  }
  return acc / wsum;
}

vec3 gaussian5(vec2 uv){
  vec2 t = texel();
  float w1 = 1.0; float w2 = 4.0; float w3 = 6.0; float w4 = 4.0; float w5 = 1.0;
  float sum = (w1+w2+w3+w4+w5);
  vec3 acc = vec3(0.0);
  for(int j=-2;j<=2;j++){
    for(int i=-2;i<=2;i++){
      float wx = (i==-2? w1 : i==-1? w2 : i==0? w3 : i==1? w4 : w5);
      float wy = (j==-2? w1 : j==-1? w2 : j==0? w3 : j==1? w4 : w5);
      float w = wx*wy;
      acc += texSample(uv + vec2(float(i)*t.x, float(j)*t.y)) * w;
    }
  }
  return acc / (sum*sum);
}

vec3 box3(vec2 uv){
  vec2 t = texel();
  vec3 acc = vec3(0.0);
  for(int j=-1;j<=1;j++){
    for(int i=-1;i<=1;i++){
      acc += texSample(uv + vec2(float(i)*t.x, float(j)*t.y));
    }
  }
  return acc / 9.0;
}

vec3 dogOutline(vec2 uv){
  vec3 b1 = gaussian3(uv);
  vec3 b2 = gaussian5(uv);
  vec3 d = b1 - b2;
  float m = luma(abs(d));
  m = smoothstep(0.08, 0.2, m);
  return vec3(m);
}

vec3 toon(vec2 uv){
  vec3 c = texSample(uv);
  float levels = 6.0;
  c = floor(c * levels) / levels;
  float e = sobel(uv).r;
  float edge = step(0.25, e);
  c *= 1.0 - edge;
  return c;
}

vec3 sharpen(vec2 uv, float amt){
  vec3 c = texSample(uv);
  vec3 b = gaussian3(uv);
  return clamp(c + amt * (c - b), 0.0, 1.0);
}

vec3 emboss(vec2 uv, float amt){
  vec2 t = texel();
  vec3 tl = texSample(uv + vec2(-t.x, -t.y));
  vec3 br = texSample(uv + vec2( t.x,  t.y));
  vec3 val = (br - tl) * (1.0 + amt*2.0) + vec3(0.5);
  return clamp(val, 0.0, 1.0);
}

vec3 posterize(vec3 c, float steps){
  steps = max(2.0, steps);
  return floor(c * steps) / steps;
}

vec3 sepia(vec3 c){
  return clamp(vec3(
    dot(c, vec3(0.393, 0.769, 0.189)),
    dot(c, vec3(0.349, 0.686, 0.168)),
    dot(c, vec3(0.272, 0.534, 0.131))
  ), 0.0, 1.0);
}

vec2 pixelateUV(vec2 uv, float px){
  vec2 grid = max(vec2(1.0), vec2(px) / u_texSize);
  return (floor(uv / grid) + 0.5) * grid;
}

float vignette(vec2 uv, float amt){
  vec2 d = uv - 0.5;
  float r = length(d) * 1.4142;
  float v = smoothstep(1.0 - amt, 1.0, r);
  return v;
}



vec3 averageAreaColor(vec2 uv, float diagonal,float scale)
{
    float radius = diagonal/2.;
    vec3[4] pixels;
    pixels[0] = texSample(floor((uv + vec2(diagonal,diagonal))*scale)/scale);
    pixels[1] = texSample(floor((uv + vec2(-diagonal,-diagonal))*scale)/scale);
    pixels[2] = texSample(floor((uv + vec2(-diagonal,diagonal))*scale)/scale);
    pixels[3] = texSample(floor((uv + vec2(diagonal,-diagonal)*scale))/scale);

    vec3 sum = vec3(0.,0.,0.);
    for(int i = 0; i < 4; i++)
    {
      sum += pixels[i];
    }
    return floor(scale*(sum/4.))/scale;
}

void main(){
  vec2 uv;
  bool inside = mapToUV(uv);
  if (!inside) { fragColor = vec4(0.0,0.0,0.0,1.0); return; }
  vec3 color = texSample(uv);
  if (u_mode == ${MODE.PASSTHROUGH}) {
    // no-op
  } else if (u_mode == ${MODE.GRAY}) {
    float y = luma(color);
    color = vec3(y);
  } else if (u_mode == ${MODE.INVERT}) {
    color = 1.0 - color;
  } else if (u_mode == ${MODE.SOBEL}) {
    float m = sobel(uv).r;
    color = vec3(m);
  } else if (u_mode == ${MODE.LAPLACE}) {
    float m = laplace(uv);
    color = vec3(m);
  } else if (u_mode == ${MODE.DOG}) {
    float m = dogOutline(uv).r;
    color = vec3(m);
  } else if (u_mode == ${MODE.TOON}) {
    color = toon(uv);
  } else if (u_mode == ${MODE.OUTLINE_OVERLAY}) {
    float m = sobel(uv).r;
    float edge = step(0.25, m);
    color = mix(color, vec3(0.05), 0.25) * (1.0 - edge) + vec3(1.0) * edge;
  } else if (u_mode == ${MODE.BOXBLUR3}) {
    color = box3(uv);
  } else if (u_mode == ${MODE.GAUSS5}) {
    color = gaussian5(uv);
  } else if (u_mode == ${MODE.SHARPEN}) {
    color = sharpen(uv, u_amount);
  } else if (u_mode == ${MODE.EMBOSS}) {
    color = emboss(uv, u_amount);
  } else if (u_mode == ${MODE.POSTERIZE}) {
    color = posterize(color, mix(3.0, 12.0, u_amount));
  } else if (u_mode == ${MODE.THRESHOLD}) {
    float y = luma(color);
    float t = mix(0.2, 0.8, u_amount);
    color = vec3(y > t ? 1.0 : 0.0);
  } else if (u_mode == ${MODE.SEPIA}) {
    color = sepia(color);
  } else if (u_mode == ${MODE.PIXELATE}) {
    color = averageAreaColor(uv,u_amount,u_scale);
  } else if (u_mode == ${MODE.VIGNETTE}) {
    float v = vignette(uv, u_amount);
    color = mix(color, color*0.1, v);
  }
  fragColor = vec4(color, 1.0);
}`;

  // Cache GL program and uniform locations for performance
  const GLState = {
    program: null,
    loc: { mode: null, amount: null, scale: null }
  };
  function setUniforms(el, values){
    if (!el || !el.webgl || !el.webgl.gl) return;
    const gl = el.webgl.gl;
    if (!GLState.program) {
      const prog = gl.getParameter(gl.CURRENT_PROGRAM);
      if (!prog) return;
      GLState.program = prog;
      GLState.loc.mode = gl.getUniformLocation(prog, 'u_mode');
      GLState.loc.amount = gl.getUniformLocation(prog, 'u_amount');
      GLState.loc.scale = gl.getUniformLocation(prog, 'u_scale');
    }
    gl.useProgram(GLState.program);
    if (values.mode != null && GLState.loc.mode) gl.uniform1i(GLState.loc.mode, values.mode|0);
    if (values.amount != null && GLState.loc.amount) gl.uniform1f(GLState.loc.amount, +values.amount);
    if (values.scale != null && GLState.loc.scale) gl.uniform1f(GLState.loc.scale, +values.scale);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('fx-sdiv');
    const video = document.getElementById('fx-video');
    const startBtn = document.getElementById('fx-start');
    const stopBtn = document.getElementById('fx-stop');
    const photoInput = document.getElementById('fx-photo');
    const modeSel = document.getElementById('fx-mode');
  const amountSl = document.getElementById('fx-amount');
  const amountVal = document.getElementById('fx-amount-val');
  const scaleSl = document.getElementById('fx-scale');
  const scaleVal = document.getElementById('fx-scale-val');
    const stageWidthSl = document.getElementById('fx-stage-width');
    const stageWidthVal = document.getElementById('fx-stage-width-val');
    if (!el || !startBtn || !stopBtn || !photoInput || !modeSel) return;

    const state = {
      usingVideo: false,
      mode: MODE.TOON,
      amount: 0.5,
      scale: 8.0,
      stream: null,
      tex: null,
    };

    let shaderInstalled = false;
    function ensureReadyAndSetup(){
      if (!(el && el.webgl && el.webgl.gl)) return false;
      // Install shader if not already ours
      if (!shaderInstalled) {
        try { el.webgl.setFragmentShader(EFFECTS_FRAG); shaderInstalled = true; } catch(_) {}
        // Reset cached GL program/locations after (re)install
        GLState.program = null; GLState.loc = { mode:null, amount:null, scale:null };
      }
      // Attach texture updater
      if (!state.tex && window.SDivTexture && typeof window.SDivTexture.attachSdivTexture === 'function'){
        state.tex = window.SDivTexture.attachSdivTexture(el, { unit: 0, uniformName: 'u_tex', sizeUniform: 'u_texSize' });
      }
      // Apply current uniforms
      setUniforms(el, { mode: state.mode, amount: state.amount, scale: state.scale });
      return true;
    }

    // On sdiv init/switch, reapply shader and uniforms
    el.addEventListener('sdiv:switched', () => { shaderInstalled = false; ensureReadyAndSetup(); });
    document.addEventListener('sdiv:init', (e) => {
      if (e.detail && e.detail.element === el) ensureReadyAndSetup();
    });

    // Try setup now (if sdiv already initialized)
    ensureReadyAndSetup();

    function setMode(m){ state.mode = m|0; ensureReadyAndSetup(); }
    function setAmount(v){ state.amount = Math.max(0, Math.min(1, v)); ensureReadyAndSetup(); }
    function setScale(v){ state.scale = Math.max(1, v); ensureReadyAndSetup(); }
    modeSel.addEventListener('change', () => setMode(parseInt(modeSel.value,10)||0));
    const fmtAmount = (v)=> (Math.round((v + Number.EPSILON)*100)/100).toFixed(2);
    const updateRangeFill = (rng) => {
      if (!rng) return;
      const min = parseFloat(rng.min||'0');
      const max = parseFloat(rng.max||'100');
      const val = parseFloat(rng.value||'0');
      const pct = ((val - min) / (max - min)) * 100;
      rng.style.setProperty('--p', pct + '%');
    };
    const updateAmountUi = ()=> { if (amountVal && amountSl) amountVal.textContent = fmtAmount(parseFloat(amountSl.value)||0); };
    const updateScaleUi = ()=> { if (scaleVal && scaleSl) scaleVal.textContent = String(parseInt(scaleSl.value,10)||0); };
    if (amountSl){
      updateAmountUi(); updateRangeFill(amountSl);
      amountSl.addEventListener('input', ()=> { updateAmountUi(); setAmount(parseFloat(amountSl.value)||0); updateRangeFill(amountSl); });
    }
    if (scaleSl){
      updateScaleUi(); updateRangeFill(scaleSl);
      scaleSl.addEventListener('input', ()=> { updateScaleUi(); setScale(parseFloat(scaleSl.value)||8); updateRangeFill(scaleSl); });
    }

    function applyStageWidth(px){
      const w = Math.max(1, Math.floor(px||0));
      el.style.width = w + 'px';
      if (stageWidthVal) stageWidthVal.textContent = w + ' px';
    }
    if (stageWidthSl){
      // Initialize from current slider value
      applyStageWidth(parseInt(stageWidthSl.value, 10) || 640);
      updateRangeFill(stageWidthSl);
      stageWidthSl.addEventListener('input', () => { applyStageWidth(parseInt(stageWidthSl.value, 10) || 640); updateRangeFill(stageWidthSl); });
    }

    async function startCamera(){
      try {
        state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        video.srcObject = state.stream;
        await video.play();
        state.usingVideo = true;
        if (state.tex) state.tex.setSource(video);
        startBtn.disabled = true; stopBtn.disabled = false;
      } catch (err){
        console.warn('Camera start failed', err);
      }
    }
    function stopCamera(){
      try { if (state.stream) state.stream.getTracks().forEach(t=>t.stop()); } catch(_){ }
      video.pause(); video.srcObject = null; state.stream = null; state.usingVideo = false;
      if (state.tex) state.tex.setSource(null);
      startBtn.disabled = false; stopBtn.disabled = true;
    }

    startBtn.addEventListener('click', startCamera);
    stopBtn.addEventListener('click', stopCamera);

    photoInput.addEventListener('change', () => {
      const file = photoInput.files && photoInput.files[0];
      if (!file) return;
      const img = new Image();
      img.onload = () => {
        state.usingVideo = false;
        if (state.tex) state.tex.setSource(img);
        try { URL.revokeObjectURL(img.src); } catch(_){}
      };
      const url = URL.createObjectURL(file);
      img.onerror = () => { try { URL.revokeObjectURL(url); } catch(_){} };
      img.src = url;
    });

    // Preload example.png as default image (ignore if missing)
    (function preloadDefault(){
      const trySet = () => { if (state.tex) state.tex.setImageUrl('example.png'); };
      if (ensureReadyAndSetup()) trySet(); else setTimeout(trySet, 100);
    })();
  });
})();
