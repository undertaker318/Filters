(function(){
  // Background shader loader: picks one at random on startup and applies to #global-shader
  const SHADERS = [
    { id: 'nebula', name: 'Nebula Octa', path: 'background%20shaders/nebula.glsl', aspect: [768,432] },
    { id: 'hexagon-x5', name: 'Hexagon X5', path: 'background%20shaders/hexagon-x5.glsl', aspect: [768,432] },
    { id: 'letsreflect', name: 'Lets Reflect', path: 'background%20shaders/letsreflect.glsl', aspect: [768,432] },
    { id: 'amistake', name: 'A mistake', path: 'background%20shaders/amistake.glsl', aspect: [768,432] },
    { id: 'fireandice', name: 'fireandice', path: 'background%20shaders/fireandice.glsl', aspect: [768,432] }

  ];

  const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

  async function fetchText(url){
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to load shader: ' + url);
    return await res.text();
  }

  function install(el, source){
    if (!el || !el.webgl) return false;
    try{ el.webgl.setFragmentShader(source); return true; } catch(e){ return false; }
  }

  async function applyById(id){
    const el = document.getElementById('global-shader');
    if (!el) return false;
    const meta = SHADERS.find(s => s.id === id) || SHADERS[0];
    let source = null;
    try { source = await fetchText(meta.path); } catch(_) { try { source = await fetchText(SHADERS[0].path); } catch(_) {} }
    if (!source) return false;
    const ok = install(el, source);
    if (ok) {
      window.__bgShader = { id: meta.id, name: meta.name };
      document.dispatchEvent(new CustomEvent('bg:changed', { detail: { id: meta.id } }));
    }
    return ok;
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const el = document.getElementById('global-shader');
    if (!el) return;

    const chosen = pickRandom(SHADERS);
    let source = null;
    try {
      source = await fetchText(chosen.path);
    } catch (err){
      console.warn('Background shader load failed, falling back to first.', err);
      try{ source = await fetchText(SHADERS[0].path); } catch(_){ /* ignore */ }
    }
    if (!source) return;

    const apply = () => install(el, source);
    // Try now and also on backend switches/inits
    apply();
    el.addEventListener('sdiv:switched', apply);
    document.addEventListener('sdiv:init', (e) => { if (e.detail && e.detail.element === el) apply(); });

    // Expose for debugging
    window.__bgShader = { id: chosen.id, name: chosen.name };
    window.applyBackgroundById = applyById;
    // Notify listeners that background is ready/selected
    document.dispatchEvent(new CustomEvent('bg:changed', { detail: { id: chosen.id } }));
  });
})();
