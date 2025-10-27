(function(){
  function isRenderableImageLike(src){
    return src && ((src instanceof HTMLVideoElement) || (src instanceof HTMLImageElement) || (src instanceof HTMLCanvasElement));
  }

  function currentProgram(gl){
    try { return gl.getParameter(gl.CURRENT_PROGRAM); } catch(_) { return null; }
  }

  function ensureUniformLocations(gl, cache, program, names){
    if (!program) return null;
    let entry = cache.get(program);
    if (!entry){
      entry = {};
      cache.set(program, entry);
    }
    for (const key of Object.keys(names)){
      if (!entry[key]){
        entry[key] = gl.getUniformLocation(program, names[key]);
      }
    }
    return entry;
  }

  function attachSdivTexture(element, opts={}){
    if (!element || !element.webgl || !element.webgl.gl){
      console.warn('[sdiv-texture] Element has no WebGL context yet.');
      return null;
    }
    const gl = element.webgl.gl;
    const unit = (opts.unit|0) || 0;
    const uniformName = opts.uniformName || 'u_tex';
    const sizeUniform = opts.sizeUniform || 'u_texSize';

    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    let src = null; // HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
    let running = true;

    const uniformCache = new Map(); // program -> { texLoc, sizeLoc }

    function dimensions(){
      if (!src) return { w: 1, h: 1 };
      if (src instanceof HTMLVideoElement) return { w: src.videoWidth||1, h: src.videoHeight||1 };
      if (src instanceof HTMLImageElement) return { w: src.naturalWidth||1, h: src.naturalHeight||1 };
      return { w: src.width||1, h: src.height||1 };
    }

    function updateTexture(){
      if (!src) return;
      const { w, h } = dimensions();
      if (!w || !h) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // Flip Y for typical image/video coordinates to match shader uv expectations
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

      const program = currentProgram(gl);
      const locs = ensureUniformLocations(gl, uniformCache, program, { texLoc: uniformName, sizeLoc: sizeUniform });
      if (locs){
        if (locs.texLoc) gl.uniform1i(locs.texLoc, unit);
        if (locs.sizeLoc) gl.uniform2f(locs.sizeLoc, w, h);
      }
    }

    let rafId = 0;
    function tick(){
      if (!running) return;
      try {
        if (src){
          if (!(src instanceof HTMLVideoElement) || src.readyState >= 2){
            updateTexture();
          }
        }
      } catch(_){}
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    function setSource(newSrc){
      if (newSrc && !isRenderableImageLike(newSrc)){
        console.warn('[sdiv-texture] Unsupported source:', newSrc);
        return;
      }
      src = newSrc || null;
    }

    function setImageUrl(url){
      const img = new Image();
      img.onload = () => { setSource(img); };
      img.onerror = () => { /* ignore */ };
      img.src = url;
      return img;
    }

    function destroy(){
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      try { gl.deleteTexture(tex); } catch(_){}
      uniformCache.clear();
    }

    // React to backend switches or shader changes by refreshing uniform cache
    const onSwitched = () => {
      uniformCache.clear();
    };
    element.addEventListener('sdiv:switched', onSwitched);

    return {
      gl,
      texture: tex,
      unit,
      setSource,
      setImageUrl,
      destroy,
    };
  }

  // Expose globally (non-module)
  window.SDivTexture = { attachSdivTexture };
})();
