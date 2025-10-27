const DEFAULT_FRAGMENT_SHADER_300 = `#version 300 es
precision mediump float;
uniform float u_time;
uniform vec2 u_resolution;
out vec4 fragColor;

void main() {
  vec2 st = gl_FragCoord.xy / u_resolution;
  float pct = 0.5 + 0.5 * sin(u_time + st.xyx * 10.0).r;
  vec3 color = mix(
    vec3(0.0, 0.2, 0.5),
    vec3(0.8, 0.4, 1.0),
    pct
  );
  fragColor = vec4(color, 1.0);
}
`;

const DEFAULT_VERTEX_SHADER_300 = `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);

  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Unknown program link error';
    gl.deleteProgram(program);
    throw new Error(info);
  }

  return program;
}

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
  if (canvas.style.width !== styleWidth) {
    canvas.style.width = styleWidth;
  }
  if (canvas.style.height !== styleHeight) {
    canvas.style.height = styleHeight;
  }
}

function upgradeFragmentSourceTo300(source) {
  if (typeof source !== 'string') return null;
  const hasVersion = /#version\s+\d+\s+es/.test(source);
  if (hasVersion) return source; // assume author provided a valid 300 es shader

  let upgraded = source;
  const hasPrecision = /precision\s+\w+\s+float\s*;/.test(upgraded);
  const hasOut = /\bout\s+vec4\s+fragColor\s*;/.test(upgraded);

  upgraded = upgraded
    // remove any existing default precision lines to control ordering
    .replace(/\n?\s*precision\s+(lowp|mediump|highp)\s+float\s*;\s*/g, '\n')
    .replace(/\bgl_FragColor\b/g, 'fragColor');

  // Prepend version and any required declarations
  let header = '#version 300 es\n';
  // Always set default float precision first in the header to avoid driver ordering issues
  header += 'precision mediump float;\n';
  if (!hasOut) header += 'out vec4 fragColor;\n';

  // Avoid duplicating precision/out if they already exist at top
  return header + upgraded;
}

export function createWebGL2Interface(hostElement, { fragmentShader: initialFragmentShader } = {}) {
  const canvas = document.createElement('canvas');
  canvas.classList.add('sdiv-canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.tabIndex = -1;

  // Try to get a WebGL2 context
  const gl = canvas.getContext('webgl2');
  if (!gl) {
    return null;
  }

  // Try to obtain the lose context extension so we can proactively free contexts
  const loseCtxExt = gl.getExtension('WEBGL_lose_context') || null;

  hostElement.prepend(canvas);

  let program = null;
  let positionLocation = null;
  let uniforms = {};
  let mouse = { x: 0, y: 0, z: 0, w: 0 };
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
  // Loop mode (e.g., low-power visuals)
  let loopEnabled = false;
  let loopDurationSec = 15;
  let currentFragmentSource = (typeof initialFragmentShader === 'string' && initialFragmentShader.trim() !== '')
    ? initialFragmentShader
    : null;

  const positionBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
       1,  1,
    ]),
    gl.STATIC_DRAW
  );

  let resizeObserver = null;
  const useObserver = typeof ResizeObserver === 'function';
  if (useObserver) {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(hostElement);
  } else {
    window.addEventListener('resize', resize);
  }

  function resize() {
    const rect = hostElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    setCanvasSize(canvas, width, height, dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // Pointer handling to populate u_mouse (pixels, gl-style origin bottom-left)
  function updateMouseFromClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const py = Math.max(0, Math.min(rect.height, clientY - rect.top));
    const x = (px / rect.width) * canvas.width;
    const y = (py / rect.height) * canvas.height;
    mouse.x = x;
    mouse.y = canvas.height - y;
  }
  function onPointerMove(e){ updateMouseFromClient(e.clientX, e.clientY); }
  function onPointerDown(e){ mouse.z = 1; updateMouseFromClient(e.clientX, e.clientY); }
  function onPointerUp(){ mouse.z = 0; }
  hostElement.addEventListener('mousemove', onPointerMove, { passive: true });
  hostElement.addEventListener('mousedown', onPointerDown, { passive: true });
  window.addEventListener('mouseup', onPointerUp, { passive: true });

  function useProgram(newProgram) {
    if (program) {
      gl.deleteProgram(program);
    }
    program = newProgram;
    gl.useProgram(program);

    positionLocation = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(positionLocation);
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    uniforms = {
      time: gl.getUniformLocation(program, 'u_time'),
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      mouse: gl.getUniformLocation(program, 'u_mouse'),
    };
  }

  function setFragmentShader(source) {
    if (typeof source === 'string' && source.trim() !== '') {
      currentFragmentSource = source;
    } else if (typeof source === 'string' && source.trim() === '') {
      currentFragmentSource = null;
    }

    const rawSource = currentFragmentSource || DEFAULT_FRAGMENT_SHADER_300;
    const fragSource = upgradeFragmentSourceTo300(rawSource) || DEFAULT_FRAGMENT_SHADER_300;
    try {
      const newProgram = createProgram(gl, DEFAULT_VERTEX_SHADER_300, fragSource);
      useProgram(newProgram);
      return true;
    } catch (error) {
      console.error('[sdiv] Failed to compile WebGL2 shader:', error.message);
      if (typeof fragSource === 'string') {
        console.error('[sdiv] Shader snippet:', `${fragSource.slice(0, 200)}${fragSource.length > 200 ? '…' : ''}`);
        window.__lastSdivShaderErrorSource = fragSource;
        try {
          const id = '__sdivShaderErrorSnippet';
          let pre = document.getElementById(id);
          if (!pre) {
            pre = document.createElement('pre');
            pre.id = id;
            pre.style.cssText = 'position:fixed;bottom:1rem;right:1rem;max-width:30vw;max-height:40vh;overflow:auto;background:#fff;color:#222;padding:0.75rem;border:1px solid rgba(0,0,0,0.2);box-shadow:0 8px 20px rgba(0,0,0,0.2);z-index:10000;font-size:0.75rem;white-space:pre-wrap;';
            pre.textContent = 'Last shader error source:\n';
            document.body.appendChild(pre);
          }
          pre.textContent = `Last shader error source:\n${fragSource}`;
        } catch (err) {
          // ignore DOM append errors
        }
      }
      return false;
    }
  }

  function render(timestamp) {
    if (!program) return;
    if (!playing) return;

    // Throttle to target FPS after warm-up frames
    if (warmUpLeft <= 0) {
      if (lastDrawTs && (timestamp - lastDrawTs) < minIntervalMs) {
        animationId = requestAnimationFrame(render);
        return;
      }
      lastDrawTs = timestamp;
    } else {
      warmUpLeft--;
      lastDrawTs = timestamp; // roughly align
    }

  // Accumulate time with adjustable scale (stable speeds regardless of FPS)
  const nowSec = timestamp * 0.001;
  if (!lastTimeSec) lastTimeSec = nowSec;
  const dt = Math.max(0, nowSec - lastTimeSec);
  lastTimeSec = nowSec;
    accTimeSec += dt * Math.max(0, timeScale);
    let time = accTimeSec;
    if (loopEnabled) {
      const d = Math.max(0.001, loopDurationSec);
      time = accTimeSec % d;
    }
    const width = canvas.width;
    const height = canvas.height;

    gl.useProgram(program);

    if (uniforms.resolution) {
      gl.uniform2f(uniforms.resolution, width, height);
    }
    if (uniforms.time) {
      gl.uniform1f(uniforms.time, time);
    }
    if (uniforms.mouse) {
      gl.uniform4f(uniforms.mouse, mouse.x, mouse.y, mouse.z, mouse.w);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    try {
      hostElement.dispatchEvent(new CustomEvent('sdiv:frame', { detail: { ts: timestamp, time } }));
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

  function destroy() {
    pause();
    if (program) {
      gl.deleteProgram(program);
      program = null;
    }
    if (positionBuffer) {
      gl.deleteBuffer(positionBuffer);
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
    } else {
      window.removeEventListener('resize', resize);
    }
    try {
      hostElement.removeEventListener('mousemove', onPointerMove);
      hostElement.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('mouseup', onPointerUp);
    } catch(_) {}
    try {
      if (loseCtxExt && gl) {
        // Proactively release this WebGL2 context to avoid hitting browser limits
        loseCtxExt.loseContext();
      }
    } catch (_) { /* ignore */ }
    canvas.remove();
  }

  resize();
  let compiled = setFragmentShader(currentFragmentSource);
  if (!compiled && currentFragmentSource) {
    console.warn('[sdiv] Falling back to default WebGL2 fragment shader due to compilation error.');
    currentFragmentSource = null;
    compiled = setFragmentShader(currentFragmentSource);
  }
  if (compiled) {
    resume();
  }

  return {
    canvas,
    gl,
    setFragmentShader,
    pause,
    resume,
    destroy,
    isRunning: () => playing,
    getFragmentShader: () => currentFragmentSource,
    setTargetFPS,
    setTimeScale,
    getTimeScale,
    boostTimeScale,
    setLoopMode,
    getLoopMode,
  };
}
