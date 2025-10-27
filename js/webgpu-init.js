const DEFAULT_WGSL_FRAGMENT = `
struct Uniforms {
    time: f32,
    resolution: vec2<f32>,
    pad: f32,
};

@group(0) @binding(0) var<uniform> uni : Uniforms;

// 2D rotation
fn rot2D(a: f32) -> mat2x2<f32> {
    let c = cos(a);
    let s = sin(a);
    return mat2x2<f32>(c, -s, s, c);
}

// Palette function
fn palette(t: f32) -> vec3<f32> {
    let v = vec3<f32>(0.3, 0.416, 0.557);
    return 0.5 + 0.5 * cos(6.28318 * (t + v));
}

// Octahedron SDF
fn sdOctahedron(p_in: vec3<f32>, s: f32) -> f32 {
    let p = abs(p_in);
    return (p.x + p.y + p.z - s) * 0.57735027;
}

// Scene distance
fn map(p_in: vec3<f32>, time: f32) -> f32 {
    var p = p_in;
    p.z = p.z + time * 0.4;

    let tempXY = fract(p.xy) - vec2<f32>(0.5, 0.5);
    p = vec3<f32>(tempXY, p.z);

    p.z = (p.z % 0.25) - 0.125;

    return sdOctahedron(p, 0.15);
}

@fragment
fn fs_main(@builtin(position) coord: vec4<f32>) -> @location(0) vec4<f32> {
    let res = uni.resolution;
    let time = uni.time;

    let uv = (coord.xy * 2.0 - res) / res.y;
    let m = vec2<f32>(cos(time * 0.2), sin(time * 0.2));

    var ro = vec3<f32>(0.0, 0.0, -3.0);
    let rd = normalize(vec3<f32>(uv, 1.0));
    var col = vec3<f32>(0.0);
    var t = 0.0;

    // Raymarching
    for (var i = 0; i < 80; i = i + 1) {
        var p = ro + rd * t;

        let rotatedXY = rot2D(t * 0.15 * m.x) * p.xy;
        p = vec3<f32>(rotatedXY, p.z);

        p.y = p.y + sin(t * (m.y + 1.0) * 0.5) * 0.35;

        let d = map(p, time);
        t = t + d;

        if (d < 0.001 || t > 100.0) {
            break;
        }
    }

    col = palette(t * 0.04);
    return vec4<f32>(col, 1.0);
}


`;

const DEFAULT_WGSL_VERTEX = `
@vertex
fn vs_main(@builtin(vertex_index) vtx_idx: u32) -> @builtin(position) vec4<f32> {
  var pos = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -3.0),
    vec2<f32>( 3.0,  1.0),
    vec2<f32>(-1.0,  1.0)
  );
  let p = pos[vtx_idx];
  return vec4<f32>(p, 0.0, 1.0);
}
`;

function setCanvasSize(canvas, width, height, pixelRatio = 1) {
  const displayWidth = Math.max(1, Math.floor(width));
  const displayHeight = Math.max(1, Math.floor(height));
  const scaledWidth = Math.max(1, Math.floor(displayWidth * pixelRatio));
  const scaledHeight = Math.max(1, Math.floor(displayHeight * pixelRatio));

  if (canvas.width !== scaledWidth || canvas.height !== scaledHeight) {
    canvas.width = scaledWidth;
    canvas.height = scaledHeight;
  }

  const styleWidth = `${displayWidth}px`;
  const styleHeight = `${displayHeight}px`;
  if (canvas.style.width !== styleWidth) canvas.style.width = styleWidth;
  if (canvas.style.height !== styleHeight) canvas.style.height = styleHeight;
}

function isLikelyGLSL(src) {
  if (typeof src !== 'string') return false;
  const s = src.trim();
  return s.includes('gl_FragColor') || s.includes('precision') || s.includes('void main(');
}

export function createWebGPUInterface(hostElement, { fragmentShader } = {}) {
  if (!('gpu' in navigator)) return null;

  const canvas = document.createElement('canvas');
  canvas.classList.add('sdiv-canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.tabIndex = -1;
  hostElement.prepend(canvas);

  let device = null;
  let context = null;
  let format = null;
  let pipeline = null;
  let bindGroup = null;
  let uniformBuffer = null;
  let uniformArray = new Float32Array(4); // time, res.x, res.y, pad
  let animationId = null;
  let playing = false;
  let targetFPS = 30;
  let minIntervalMs = 1000 / targetFPS;
  let lastDrawTs = 0;
  let warmUpFrames = 30;
  let warmUpLeft = warmUpFrames;
  // Time accumulation with scale support
  let lastTimeSec = 0;
  let accTimeSec = 0;
  let timeScale = 1;
  let boostTimer = null;
  // Loop mode (low-power visuals)
  let loopEnabled = false;
  let loopDurationSec = 15;
  let ready = false;
  let fatalInitError = false;
  let currentFragmentSource = (typeof fragmentShader === 'string' && fragmentShader.trim() !== '') ? fragmentShader : null;
  let lastError = null;

  const state = {
    canvas,
    device: null,
    gpu: true,
    setFragmentShader,
    pause,
    resume,
    destroy,
    isRunning: () => playing,
    getFragmentShader: () => currentFragmentSource,
    isReady: () => ready,
  };

  let resizeObserver = null;
  const useObserver = typeof ResizeObserver === 'function';
  if (useObserver) {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(hostElement);
  } else {
    window.addEventListener('resize', resize);
  }

  async function init() {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) throw new Error('No GPU adapter available');
      device = await adapter.requestDevice();
      state.device = device;
      context = canvas.getContext('webgpu');
      if (!context) throw new Error('Failed to get webgpu context');
      format = navigator.gpu.getPreferredCanvasFormat();
      resize(); // also configures the context
      const ok = await compile(currentFragmentSource);
      if (ok) resume();
      ready = true;
      try {
        hostElement.dispatchEvent(new CustomEvent('sdiv:webgpu-ready', { bubbles: true, detail: { device } }));
      } catch(_) {}
    } catch (err) {
      console.error('[sdiv] WebGPU init failed:', err?.message || err);
      lastError = err;
      ready = false;
      fatalInitError = true;
      try {
        hostElement.dispatchEvent(new CustomEvent('sdiv:webgpu-failed', { bubbles: true, detail: { error: err } }));
      } catch(_) {}
    }
  }

  function configure() {
    if (!context || !device) return;
    context.configure({ device, format, alphaMode: 'premultiplied' });
  }

  function resize() {
    const rect = hostElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    setCanvasSize(canvas, width, height, dpr);
    configure();
  }

  function normalizeWgsl(src) {
    if (typeof src !== 'string') return src;
    let out = src;
    // Normalize deprecated builtin names
    out = out.replace(/@builtin\(\s*frag_coord\s*\)/g, '@builtin(position)');
    return out;
  }

  function getFragmentEntry(src) {
    if (typeof src !== 'string') return 'fs_main';
    const re = /@fragment[^\n]*?\bfn\s+([A-Za-z_]\w*)\s*\(/m;
    const m = src.match(re);
    return m ? m[1] : 'fs_main';
  }

  async function compile(source) {
      let fragSource = source;
    if (!fragSource || typeof fragSource !== 'string' || fragSource.trim() === '') {
      fragSource = DEFAULT_WGSL_FRAGMENT;
      } else if (isLikelyGLSL(fragSource) && !fragSource.trim().startsWith('@fragment')) {
      // Looks like GLSL; WGSL required. Keep info for diagnostics and use default WGSL.
      try {
        if (!window.__sdivWgslWarnedGLSLFallback) {
          console.warn('[sdiv] WGSL shader required for WebGPU. Using default WGSL fragment.');
          window.__sdivWgslWarnedGLSLFallback = true;
        }
      } catch(_) {}
      window.__lastSdivShaderErrorSource = fragSource;
      fragSource = DEFAULT_WGSL_FRAGMENT;
    }
      fragSource = normalizeWgsl(fragSource);
      const fragEntry = getFragmentEntry(fragSource);

    try {
      const shaderModuleVert = device.createShaderModule({ code: DEFAULT_WGSL_VERTEX });
      const shaderModuleFrag = device.createShaderModule({ code: fragSource });

      const bindGroupLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        ],
      });
      const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] });

      pipeline = device.createRenderPipeline({
        layout: pipelineLayout,
        vertex: { module: shaderModuleVert, entryPoint: 'vs_main' },
        fragment: {
          module: shaderModuleFrag,
          entryPoint: fragEntry,
          targets: [{ format }],
        },
        primitive: { topology: 'triangle-list' },
      });

      if (!uniformBuffer) {
        // Struct size is 24 bytes due to WGSL std layout rules:
        // f32 (4) + padding (4) + vec2<f32> (8) + f32 (4) => rounded up to 24
        uniformBuffer = device.createBuffer({
          size: 24,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });
      }
      bindGroup = device.createBindGroup({
        layout: bindGroupLayout,
        entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
        ],
      });
      return true;
    } catch (error) {
      console.error('[sdiv] WebGPU shader compile/link failed:', error?.message || error);
      if (typeof source === 'string') {
        window.__lastSdivShaderErrorSource = source;
      }
      return false;
    }
  }

  function encodeCommands() {
    if (!device || !context || !pipeline) return;
    const encoder = device.createCommandEncoder();
    const view = context.getCurrentTexture().createView();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view,
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3, 1, 0, 0);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  function render(ts) {
    if (!playing) return;
    if (!device) { animationId = requestAnimationFrame(render); return; }
    // Throttle to target FPS after warm-up frames
    if (warmUpLeft <= 0) {
      if (lastDrawTs && (ts - lastDrawTs) < minIntervalMs) {
        animationId = requestAnimationFrame(render);
        return;
      }
      lastDrawTs = ts;
    } else {
      warmUpLeft--;
      lastDrawTs = ts;
    }
  const nowSec = ts * 0.001;
  if (!lastTimeSec) lastTimeSec = nowSec;
  const dt = Math.max(0, nowSec - lastTimeSec);
  lastTimeSec = nowSec;
  accTimeSec += dt * Math.max(0, timeScale);
  let time = accTimeSec;
  if (loopEnabled) {
    const d = Math.max(0.001, loopDurationSec);
    time = accTimeSec % d;
  }
    uniformArray[0] = time;
    uniformArray[1] = canvas.width;
    uniformArray[2] = canvas.height;
    uniformArray[3] = 0;
    device.queue.writeBuffer(uniformBuffer, 0, uniformArray.buffer);
    encodeCommands();
    try {
      hostElement.dispatchEvent(new CustomEvent('sdiv:frame', { detail: { ts, time } }));
    } catch(_) {}
    animationId = requestAnimationFrame(render);
  }

  function pause() {
    playing = false;
    if (animationId !== null) {
      cancelAnimationFrame(animationId);
      animationId = null;
    }
  }

  function resume() {
    if (playing) return;
    playing = true;
    animationId = requestAnimationFrame(render);
  }

  function destroy() {
    try { pause(); } catch(_) {}
    try { if (resizeObserver) resizeObserver.disconnect(); else window.removeEventListener('resize', resize); } catch(_) {}
    try { canvas.remove(); } catch(_) {}
  }

  function setFragmentShader(source) {
    currentFragmentSource = source;
    // If device isn't ready yet, only report success when init is still in-flight.
    // If init already failed, surface a failure so callers can react (e.g., disable UI).
    if (!device) return !fatalInitError;
    return compile(source);
  }

  function setTargetFPS(fps){
    const n = Math.max(1, Math.min(240, Math.floor(fps||30)));
    targetFPS = n;
    minIntervalMs = 1000 / targetFPS;
  }

  function setTimeScale(scale){
    const s = Number(scale);
    if (!isFinite(s)) return;
    timeScale = Math.max(0, s);
  }

  function getTimeScale(){ return timeScale; }

  function boostTimeScale(scale, durationMs){
    const d = Math.max(0, Math.floor(durationMs || 400));
    setTimeScale(scale);
    if (boostTimer) clearTimeout(boostTimer);
    boostTimer = setTimeout(() => setTimeScale(1), d);
  }

  function setLoopMode(enabled, durationSec, fpsOverride){
    loopEnabled = !!enabled;
    if (durationSec != null) {
      const v = Number(durationSec);
      if (isFinite(v) && v > 0) loopDurationSec = v;
    }
    if (fpsOverride != null) setTargetFPS(fpsOverride);
  }
  function getLoopMode(){ return { enabled: loopEnabled, durationSec: loopDurationSec }; }

  // kick off async init
  init();

  return {
    ...state,
    setTargetFPS,
    setTimeScale,
    getTimeScale,
    boostTimeScale,
    setLoopMode,
    getLoopMode,
  };
}
