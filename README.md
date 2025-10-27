# Filters — Shader backgrounds and GPU filter lab

A small, performance‑minded site that showcases real‑time GPU visuals and a camera/photo filter lab. It uses a custom shader surface element (`sdiv` / `shader-div`) to run fragment shaders across WebGL 1/2 or WebGPU, with a smart performance mode that can pre‑render the background as a video on slower devices.

## Overview

- Background shaders with play/pause controls and a performance chooser (real‑time vs pre‑rendered).
- Filters Lab that applies fragment-shader effects to your camera or a chosen image in real time.
- Preferences and prerendered clips persist across sessions (localStorage + IndexedDB).
- Lightweight UI with keyboard shortcuts and accessible defaults.

## Project structure

```
index.html
filters.html
faq.html
PROGRAM.md
TODO.md
background shaders/
  amistake.glsl
  hexagon-x5.glsl
  letsreflect.glsl
  nebula.glsl
css/
  style.css
js/
  bg-shaders.js
  effects.js
  script.js
  sdiv-texture.js
  sdiv.js
  webgl-init.js
  webgl2-init.js
  webgpu-init.js
```

## sdiv in a nutshell

`sdiv` (aka `shader-div`) is a small abstraction that gives you a ready‑to‑use shader canvas with:

- Backends: WebGL1, WebGL2, or WebGPU (auto‑detect or force a mode).
- Uniforms: time (`u_time`), resolution (`u_resolution`), and optional input uniforms.
- Lifecycle: it exposes a minimal JS API on the element and dispatches events so you don’t manage raw contexts.

Typical interactions (dispatch events to the element):

- Switch backend: `sdiv:switch-backend` with `{ mode: 'webgl2'|'webgl1'|'webgpu'|'auto' }`
- Set FPS: `sdiv:set-fps` with `{ fps: 30|60|90 }`
- Loop mode: `sdiv:set-loop` with `{ enabled, durationSec, fps }` (low‑power loop or disable)
- Time scale: `sdiv:set-time-scale` with `{ scale }` (for playful speed changes)
- Frame event: `sdiv:frame` (fires every frame; used by the benchmark)

Direct methods available via the element (if initialized):

- `el.webgl.setFragmentShader(source: string): boolean`
- `el.webgl.pause()` / `el.webgl.resume()` / `el.webgl.isRunning(): boolean`

Texture helper (for camera/photo):

- `SDivTexture.attachSdivTexture(el, { unit, uniformName: 'u_tex', sizeUniform: 'u_texSize' })`
  - Then use `texture.setSource(video|image)` to update the sampler.

## Background system

- On first visit, a quick benchmark (≈0.8s) estimates your device performance.
- If slower, a modal offers Real‑time vs Pre‑render:
  - Real‑time runs the fragment shader live.
  - Pre‑render captures a video (duration/FPS/codec/bitrate configurable) and reuses it across sessions for that shader.
- Clips are stored in IndexedDB keyed by shader id; we reuse them when the background changes.
- Bottom‑right dock: Play/Pause button and a settings gear (right‑click play/pause to open performance chooser).
- Spacebar toggles background play/pause.
- When the tab is hidden, background work is paused or throttled and video is paused; it resumes on return.

## Filters Lab

Open `filters.html`:

- Start Camera: grants access to your camera and feeds the shader a live video texture.
- Choose Photo: loads an image into the shader texture (overrides camera until changed).
- Effect dropdown: choose among several modes (toon, edges, blur, sharpen, posterize, pixelate, vignette, etc.).
- Amount / Size sliders: adjust `u_amount` and `u_scale` uniforms for the current effect.
- Stage width: resize the shader view to match the layout you want.

Under the hood:
- A single fragment shader branches by `u_mode`.
- Uniform locations are cached for fast updates.
- `sdiv-texture.js` binds the texture and `u_texSize` for you.

### Add a new filter mode

1. In `js/effects.js`, add a constant to the `MODE` enum and handle it in `main()` inside the shader string.
2. Optionally add a new `<option>` in `filters.html`’s effect `<select>`.
3. If it needs more uniforms, add them both in the shader and in `setUniforms` host code.

## Development

- This is a static site. You can open `index.html` directly or serve the folder with any static file server (recommended for camera/video and cross‑origin rules).
- Edit background shaders in `background shaders/` and switch them via the settings gear or programmatically with `applyBackgroundById(id)` (see `js/bg-shaders.js`).
- Edit the Filters Lab shader in `js/effects.js`. Changes to the fragment shader are applied through `el.webgl.setFragmentShader(...)`.

Optional local serving approaches (pick any):

- VS Code Live Server extension
- A simple Python or Node static server

## Persistence

- Preferences (backend, FPS, grid visibility, background choice, perf mode, prerender settings) are stored in `localStorage`.
- Prerendered video clips are stored in IndexedDB (`clips` object store), keyed by background shader id.

## Accessibility & performance

- Keyboard: Space toggles background play/pause.
- Prefers‑reduced‑motion can be respected for decorative animations (trivial to apply to confetti if desired).
- When the tab is hidden, background work and prerender video are paused or throttled.
- Sliders use native rendering with accent color for lower paint cost.

## Troubleshooting

- WebGPU not available: sdiv will fall back to WebGL2/WebGL1 automatically.
- Camera blocked: allow camera permission in the browser; reload the page after changing permissions.
- Pre‑render encode fails: the browser might lack an encoder (e.g., H.264). The app tries `video/webm;codecs=vp9`, `vp8`, `webm`, then `mp4`.
- Background video doesn’t play: ensure autoplay for muted video is allowed (the prerender video is muted and plays inline).


