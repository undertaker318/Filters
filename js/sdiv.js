import { createWebGLInterface } from './webgl-init.js';
import { createWebGL2Interface } from './webgl2-init.js';
import { createWebGPUInterface } from './webgpu-init.js';

// Establish a sane default preferred backend before any elements initialize
try {
  const savedPref = localStorage.getItem('sdivPreferredBackend');
  if (!window.__sdivPreferredBackend) {
    window.__sdivPreferredBackend = savedPref || 'webgl2';
  }
} catch (_) {
  if (!window.__sdivPreferredBackend) {
    window.__sdivPreferredBackend = 'webgl2';
  }
}

const CUSTOM_ELEMENT_NAME = 'shader-div';
const LEGACY_TAG = 'sdiv';

class SDiv extends HTMLElement {
  constructor() {
    super();
    this._initialized = false;
    this._overlay = null;
    this._fragmentSource = null;
    this._wgslSource = null;
    this._isStatic = false;
    this.webgl = null;
    this._backend = 'auto'; // auto | webgl2 | webgl1
  }

  connectedCallback() {
    if (!this.hasAttribute('role')) {
      this.setAttribute('role', 'group');
    }
    if (!this._initialized) {
      this._initialize();
    }
  }

  disconnectedCallback() {
    this._teardown();
  }

  _initialize() {
    this._initialized = true;
    this._isStatic = this.hasAttribute('data-static');

    const shaderAttribute = this.getAttribute('data-fragment');
    const shaderScript = this.querySelector('script[type="x-shader/x-fragment"]');
    const wgslScript = this.querySelector('script[type="x-shader/x-wgsl"]');
    if (shaderScript) {
      const content = shaderScript.textContent.trim();
      this._fragmentSource = content.startsWith('<') ? null : content;
      if (content.startsWith('<')) {
        console.warn('[sdiv] Script content appears to contain HTML and was ignored.');
      }
      shaderScript.remove();
    } else if (shaderAttribute) {
      const attrContent = shaderAttribute.trim();
      this._fragmentSource = attrContent.startsWith('<') ? null : attrContent;
      if (attrContent.startsWith('<')) {
        console.warn('[sdiv] data-fragment attribute appears to contain HTML and was ignored.');
      }
    }

    if (wgslScript) {
      const content = wgslScript.textContent.trim();
      this._wgslSource = content.startsWith('<') ? null : content;
      if (content.startsWith('<')) {
        console.warn('[sdiv] WGSL script content appears to contain HTML and was ignored.');
      }
      wgslScript.remove();
    } else if (this.hasAttribute('data-wgsl')) {
      const wgslAttr = this.getAttribute('data-wgsl')?.trim() || '';
      this._wgslSource = wgslAttr.startsWith('<') ? null : wgslAttr;
      if (wgslAttr.startsWith('<')) {
        console.warn('[sdiv] data-wgsl attribute appears to contain HTML and was ignored.');
      }
    }

    const overlay = document.createElement('div');
    overlay.className = 'sdiv-overlay';
    while (this.firstChild) {
      overlay.appendChild(this.firstChild);
    }
    this.appendChild(overlay);
    this._overlay = overlay;

    // Support per-element backend switching via custom event (register early)
    this.addEventListener('sdiv:switch-backend', (e) => {
      const mode = e?.detail?.mode || 'auto';
      this.switchBackend(mode);
    });

    // Support global/per-element FPS setting via custom event
    this.addEventListener('sdiv:set-fps', (e) => {
      const fps = e?.detail?.fps;
      if (this.webgl && typeof this.webgl.setTargetFPS === 'function' && fps) {
        this.webgl.setTargetFPS(fps);
        this.setAttribute('data-fps', String(fps));
      }
    });

    // Support time scale control for temporary animation boosts
    this.addEventListener('sdiv:set-time-scale', (e) => {
      const scale = e?.detail?.scale;
      if (this.webgl && typeof this.webgl.setTimeScale === 'function' && (scale != null)) {
        this.webgl.setTimeScale(scale);
        this.setAttribute('data-timescale', String(scale));
      }
    });

    this.addEventListener('sdiv:boost-time-scale', (e) => {
      const scale = e?.detail?.scale;
      const durationMs = e?.detail?.durationMs;
      if (this.webgl && typeof this.webgl.boostTimeScale === 'function' && (scale != null)) {
        this.webgl.boostTimeScale(scale, durationMs);
        // Do not set persistent attribute; it's transient
      } else if (this.webgl && typeof this.webgl.setTimeScale === 'function' && (scale != null)) {
        // Fallback: set scale then revert after duration
        const prev = (typeof this.webgl.getTimeScale === 'function') ? this.webgl.getTimeScale() : 1;
        this.webgl.setTimeScale(scale);
        setTimeout(() => this.webgl.setTimeScale(prev), Math.max(0, Math.floor(durationMs || 400)));
      }
    });

    // Enable or disable loop mode (e.g., low-power visuals that repeat)
    this.addEventListener('sdiv:set-loop', (e) => {
      const enabled = !!(e?.detail?.enabled);
      const durationSec = e?.detail?.durationSec;
      const fps = e?.detail?.fps;
      if (this.webgl && typeof this.webgl.setLoopMode === 'function') {
        this.webgl.setLoopMode(enabled, durationSec, fps);
        this.setAttribute('data-loop', enabled ? '1' : '0');
        if (durationSec != null) this.setAttribute('data-loop-duration', String(durationSec));
      } else if (this.webgl) {
        // Fallback: pause when requesting loop, resume otherwise
        const running = typeof this.webgl.isRunning === 'function' ? this.webgl.isRunning() : true;
        if (enabled) { if (running && typeof this.webgl.pause === 'function') this.webgl.pause(); }
        else { if (!running && typeof this.webgl.resume === 'function') this.webgl.resume(); }
      }
    });

    // Auto-fallback if WebGPU fails to initialize on this element (register early)
    this.addEventListener('sdiv:webgpu-failed', () => {
      if (this._backend === 'webgpu') {
        const ok = this._initOrSwitch('webgl2');
        if (!ok) this._initOrSwitch('webgl1');
      }
    });

    // Re-emit switched signal when WebGPU becomes ready to update UI status
    this.addEventListener('sdiv:webgpu-ready', () => {
      try {
        this.dispatchEvent(new CustomEvent('sdiv:switched', { bubbles: true, detail: { element: this, webgl: this.webgl, backend: this._backend } }));
      } catch(_) {}
    });

    if (!this._isStatic) {
      const preferred = window.__sdivPreferredBackend || 'auto';
      this._initOrSwitch(preferred);
      // Apply preferred FPS if present
      try {
        const prefFps = window.__sdivTargetFPS || null;
        if (prefFps && this.webgl && typeof this.webgl.setTargetFPS === 'function') {
          this.webgl.setTargetFPS(prefFps);
          this.setAttribute('data-fps', String(prefFps));
        }
      } catch(_) {}
      if (!this._fragmentSource) {
        console.info('[sdiv] Using default fragment shader for element:', this);
      }
    }

    this.dispatchEvent(new CustomEvent('sdiv:init', {
      bubbles: true,
      detail: {
        element: this,
        webgl: this.webgl,
        isStatic: this._isStatic,
      },
    }));
  }

  _teardown() {
    if (this.webgl) {
      this.webgl.destroy();
      this.webgl = null;
    }

    if (this._overlay) {
      while (this._overlay.firstChild) {
        this.appendChild(this._overlay.firstChild);
      }
      this._overlay.remove();
      this._overlay = null;
    }

    this._initialized = false;
  }

  set fragmentShader(source) {
    if (this._isStatic) {
      if (typeof source === 'string') {
        const trimmed = source.trim();
        if (trimmed.startsWith('<')) {
          console.warn('[sdiv] Ignoring fragment shader source that appears to contain HTML markup.');
          return;
        }
        this._fragmentSource = trimmed;
      } else {
        this._fragmentSource = source;
      }
      return;
    }

    if (typeof source === 'string') {
      const trimmed = source.trim();
      if (trimmed.startsWith('<')) {
        console.warn('[sdiv] Ignoring fragment shader source that appears to contain HTML markup.');
        return;
      }
      this._fragmentSource = trimmed;
      source = trimmed;
    } else {
      this._fragmentSource = source;
    }
    if (this.webgl) {
      const ok = this.webgl.setFragmentShader(source);
      if (ok && !this.webgl.isRunning()) {
        this.webgl.resume();
      }
    }
  }

  get fragmentShader() {
    return this._fragmentSource;
  }

  _createWebgl(preferred) {
    // preferred: 'webgpu' | 'webgl2' | 'webgl1' | 'auto'
    if (preferred === 'webgpu' || preferred === 'auto') {
      // Only try WebGPU when we actually have WGSL. If we only have GLSL,
      // skip WebGPU to avoid noisy fallbacks and warnings.
      const hasWGSL = typeof this._wgslSource === 'string' && this._wgslSource.trim() !== '';
      if (!hasWGSL) {
        if (preferred === 'webgpu') {
          // Explicit request for WebGPU but no WGSL available: fall through to WebGL2/1.
        } else {
          // In 'auto' mode, prefer WebGL when no WGSL is present.
          // Skip WebGPU attempt entirely.
          // continue to WebGL2/WebGL1
          // (no return here)
        }
      } else {
        try {
          const wg = createWebGPUInterface(this, { fragmentShader: this._wgslSource });
          if (wg && (wg.device || wg.gpu)) {
            this._backend = 'webgpu';
            return wg;
          }
        } catch (_) { /* ignore */ }
        if (preferred === 'webgpu') return null;
      }
    }
    if (preferred === 'webgl2' || preferred === 'auto') {
      try {
        const w2 = createWebGL2Interface(this, { fragmentShader: this._fragmentSource });
        if (w2 && w2.gl) {
          this._backend = 'webgl2';
          return w2;
        }
      } catch (_) { /* ignore */ }
      if (preferred === 'webgl2') return null;
    }
    try {
      const w1 = createWebGLInterface(this, { fragmentShader: this._fragmentSource });
      if (w1 && w1.gl) {
        this._backend = 'webgl1';
        return w1;
      }
    } catch (_) { /* ignore */ }
    this._backend = 'none';
    return null;
  }

  _initOrSwitch(preferred = 'auto') {
    // Destroy existing webgl if any
    if (this.webgl) {
      try { this.webgl.destroy(); } catch (_) {}
      this.webgl = null;
    }
    const webgl = this._createWebgl(preferred);
    if (webgl) {
      this.webgl = webgl;
      this.setAttribute('data-backend', this._backend);
      try {
        this.dispatchEvent(new CustomEvent('sdiv:switched', {
          bubbles: true,
          detail: { element: this, webgl: this.webgl, backend: this._backend }
        }));
      } catch (_) { /* ignore */ }
      return true;
    } else {
      this.setAttribute('data-backend', 'none');
      return false;
    }
  }

  switchBackend(mode = 'auto') {
    return this._initOrSwitch(mode);
  }
}

if (!customElements.get(CUSTOM_ELEMENT_NAME)) {
  customElements.define(CUSTOM_ELEMENT_NAME, SDiv);
}

function upgradeLegacyElement(node) {
  if (!(node instanceof Element)) return;
  if (node.localName !== LEGACY_TAG) return;

  const replacement = document.createElement(CUSTOM_ELEMENT_NAME);
  for (const attr of Array.from(node.attributes)) {
    replacement.setAttribute(attr.name, attr.value);
  }

  while (node.firstChild) {
    replacement.appendChild(node.firstChild);
  }

  node.replaceWith(replacement);
}

function upgradeLegacyElements(root = document) {
  const legacyNodes = root.querySelectorAll(LEGACY_TAG);
  legacyNodes.forEach(upgradeLegacyElement);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    upgradeLegacyElements(document);
  });
} else {
  upgradeLegacyElements(document);
}

const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    mutation.addedNodes.forEach((node) => {
      if (!(node instanceof Element)) return;
      if (node.localName === LEGACY_TAG) {
        upgradeLegacyElement(node);
      } else if (node.querySelector) {
        upgradeLegacyElements(node);
      }
    });
  }
});

observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
});

window.addEventListener('beforeunload', () => observer.disconnect());
