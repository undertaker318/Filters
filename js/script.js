document.addEventListener('DOMContentLoaded', async () => {
	const gridToggle = document.getElementById('grid-toggle');
	const glSwitch = document.getElementById('gl-switch');
	const fpsIndicator = document.getElementById('fps-indicator');
	const settingsOpen = document.getElementById('settings-open');
	const settingsModal = document.getElementById('settings-modal');
	const settingsClose = document.getElementById('settings-close');
	const settingsApply = document.getElementById('settings-apply');
	const settingsCancel = document.getElementById('settings-cancel');
	const inpFps = document.getElementById('setting-fps');
	const inpBackend = document.getElementById('setting-backend');
	const inpGrid = document.getElementById('setting-grid');
	const inpBg = document.getElementById('setting-bg');
	const body = document.body;
    const fab = document.getElementById('editor-fab');
    const modal = document.getElementById('editor-modal');
    const modalClose = document.getElementById('editor-close');

	const syncGridToggleLabel = () => {
		if (!gridToggle) return;
		const hidden = body.classList.contains('grid-hidden');
		gridToggle.textContent = hidden ? 'Show Grid' : 'Hide Grid';
		gridToggle.setAttribute('aria-pressed', hidden ? 'false' : 'true');
	};

	if (gridToggle) {
		gridToggle.addEventListener('click', () => {
			body.classList.toggle('grid-hidden');
			syncGridToggleLabel();
		});
		syncGridToggleLabel();
	}

	// Editor modal open/close
	const openModal = () => {
		if (!modal) return;
		modal.classList.add('open');
		modal.setAttribute('aria-hidden', 'false');
		body.style.overflow = 'hidden';
		const textarea = document.getElementById('shader-editor');
		if (textarea) setTimeout(() => textarea.focus({ preventScroll: true }), 0);
		if (fab) fab.setAttribute('aria-expanded', 'true');
	};
	const closeModal = () => {
		if (!modal) return;
		modal.classList.remove('open');
		modal.setAttribute('aria-hidden', 'true');
		body.style.overflow = '';
		if (fab) fab.setAttribute('aria-expanded', 'false');
		if (fab) fab.focus({ preventScroll: true });
	};
	if (fab) fab.addEventListener('click', openModal);
	if (modalClose) modalClose.addEventListener('click', closeModal);
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && modal && modal.classList.contains('open')) closeModal();
	});
	if (modal) modal.addEventListener('click', (e) => {
		// close when clicking the blurred backdrop (but not clicks inside the sheet)
		if (e.target === modal || (e.target instanceof Element && e.target.classList.contains('editor-modal'))) {
			closeModal();
		}
	});



	// WebGL backend switcher
	const getSupported = () => ({
		webgpu: typeof navigator !== 'undefined' && 'gpu' in navigator,
		webgl2: !!document.createElement('canvas').getContext('webgl2'),
		webgl1: !!document.createElement('canvas').getContext('webgl')
	});

	const getNextMode = (mode, supported) => {
		// Cycle order prefers WebGL first: webgl2 -> webgl1 -> webgpu -> auto
		const order = ['webgl2','webgl1','webgpu','auto'];
		let idx = order.indexOf(mode);
		if (idx === -1) idx = 0;
		for (let i = 1; i <= order.length; i++){
			const candidate = order[(idx + i) % order.length];
			if (candidate === 'auto') return 'auto';
			if (candidate === 'webgpu' && supported.webgpu) return 'webgpu';
			if (candidate === 'webgl2' && supported.webgl2) return 'webgl2';
			if (candidate === 'webgl1' && supported.webgl1) return 'webgl1';
		}
		return 'auto';
	};

	const labelFor = (mode) => {
		if (mode === 'auto') return 'GL: Auto';
		if (mode === 'webgpu') return 'GL: WebGPU';
		if (mode === 'webgl2') return 'GL: WebGL2';
		return 'GL: WebGL1';
	};

	const applyModeToAll = (mode) => {
		const nodes = document.querySelectorAll('shader-div:not([data-static]), sdiv:not([data-static])');
		nodes.forEach((el) => {
			// If legacy <sdiv> still exists the upgrader will replace it; dispatch to both
			el.dispatchEvent(new CustomEvent('sdiv:switch-backend', { detail: { mode } }));
		});
		window.__sdivPreferredBackend = mode;
		localStorage.setItem('sdivPreferredBackend', mode);
		if (glSwitch) glSwitch.textContent = labelFor(mode);
		if (inpBackend) inpBackend.value = mode;
	};

	// FPS indicator + settings-driven control (30 default, can increase)
	const fpsOptions = [30, 45, 60, 90];
	const labelForFps = (fps) => `FPS: ${fps}`;
	const applyFpsToAll = (fps) => {
		const nodes = document.querySelectorAll('shader-div:not([data-static]), sdiv:not([data-static])');
		nodes.forEach((el) => {
			el.dispatchEvent(new CustomEvent('sdiv:set-fps', { detail: { fps } }));
		});
		window.__sdivTargetFPS = fps;
		try { localStorage.setItem('sdivTargetFPS', String(fps)); } catch(_) {}
		if (fpsIndicator) fpsIndicator.textContent = labelForFps(fps);
		if (inpFps) inpFps.value = String(fps);
	};

	if (glSwitch) {
		const supported = getSupported();
		const saved = localStorage.getItem('sdivPreferredBackend') || (supported.webgl2 ? 'webgl2' : (supported.webgl1 ? 'webgl1' : 'auto'));
		if (!window.__sdivPreferredBackend) window.__sdivPreferredBackend = saved;
		glSwitch.textContent = labelFor(window.__sdivPreferredBackend);
		glSwitch.addEventListener('click', () => {
			const current = window.__sdivPreferredBackend || saved;
			const next = getNextMode(current, supported);
			applyModeToAll(next);
		});
	}

	// Initialize FPS indicator and apply saved FPS
	{
		let savedFps = 30;
		try {
			const s = parseInt(localStorage.getItem('sdivTargetFPS') || '30', 10);
			savedFps = fpsOptions.includes(s) ? s : 30;
		} catch(_) {}
		if (!window.__sdivTargetFPS) window.__sdivTargetFPS = savedFps;
		if (fpsIndicator) fpsIndicator.textContent = labelForFps(window.__sdivTargetFPS);
		applyFpsToAll(window.__sdivTargetFPS);
	}

	// Settings modal wiring
	const openSettings = () => {
		if (!settingsModal) return;
		settingsModal.classList.add('open');
		settingsModal.setAttribute('aria-hidden', 'false');
		body.style.overflow = 'hidden';
		// initialize fields from current state
		try {
			const sfps = parseInt(localStorage.getItem('sdivTargetFPS') || '30', 10);
			if (inpFps) inpFps.value = String(fpsOptions.includes(sfps) ? sfps : 30);
		} catch(_) {}
		try {
			const sb = localStorage.getItem('sdivPreferredBackend') || (getSupported().webgl2 ? 'webgl2' : (getSupported().webgl1 ? 'webgl1' : 'auto'));
			if (inpBackend) inpBackend.value = sb;
		} catch(_) {}
		try {
			const gh = localStorage.getItem('gridHidden');
			if (inpGrid) inpGrid.checked = !(gh === 'true');
		} catch(_) {}
		try {
			const bg = localStorage.getItem('bgShaderChoice') || 'random';
			if (inpBg) inpBg.value = bg;
		} catch(_) {}
	};
	const closeSettings = () => {
		if (!settingsModal) return;
		settingsModal.classList.remove('open');
		settingsModal.setAttribute('aria-hidden', 'true');
		body.style.overflow = '';
	};
	if (settingsOpen) settingsOpen.addEventListener('click', openSettings);
	if (settingsClose) settingsClose.addEventListener('click', closeSettings);
	if (settingsCancel) settingsCancel.addEventListener('click', closeSettings);

	// Background shader loader (simple override)
	const BG_MAP = {
		nebula: 'background%20shaders/nebula.glsl',
		'hexagon-x5': 'background%20shaders/hexagon-x5.glsl',
		letsreflect: 'background%20shaders/letsreflect.glsl',
		amistake: 'background%20shaders/amistake.glsl',
	};
	async function fetchText(url){
		const res = await fetch(url);
		if (!res.ok) throw new Error('Failed to load: ' + url);
		return await res.text();
	}
	async function applyBackgroundById(id){
		const el = document.getElementById('global-shader');
		if (!el || !el.webgl) return false;
		if (id === 'random') return true; // let bg-shaders.js pick it on load
		const path = BG_MAP[id];
		if (!path) return false;
		try{
			const src = await fetchText(path);
			el.webgl.setFragmentShader(src);
			window.__bgShader = { id, name: id };
			try { document.dispatchEvent(new CustomEvent('bg:changed', { detail: { id } })); } catch(_) {}
			return true;
		}catch(err){ console.warn('BG apply failed', err); return false; }
	}

	// Apply Settings
	if (settingsApply) settingsApply.addEventListener('click', async () => {
		if (inpFps) applyFpsToAll(parseInt(inpFps.value,10)||30);
		if (inpBackend) applyModeToAll(inpBackend.value || 'auto');
		if (inpGrid) {
			const show = inpGrid.checked;
			body.classList.toggle('grid-hidden', !show);
			try { localStorage.setItem('gridHidden', (!show).toString()); } catch(_) {}
		}
		if (inpBg) {
			const choice = inpBg.value || 'random';
			try { localStorage.setItem('bgShaderChoice', choice); } catch(_) {}
			await applyBackgroundById(choice);
		}
		closeSettings();
	});

	// Restore grid visibility on load
	try {
		const gh = localStorage.getItem('gridHidden');
		if (gh != null) body.classList.toggle('grid-hidden', gh === 'true');
		if (inpGrid) inpGrid.checked = !(gh === 'true');
	} catch(_) {}

	// Apply preferred background choice after load if not random
	try {
		const bg = localStorage.getItem('bgShaderChoice');
		if (bg && bg !== 'random') {
			// wait a tick to ensure sdiv is initialized
			setTimeout(() => { applyBackgroundById(bg); }, 150);
		}
	} catch(_) {}

	// RSVP hover: start high time scale, decay toward an asymptote > 1 while hovered
	try {
		const rsvp = document.querySelector('.rsvp-overlay');
		const nearest = rsvp ? rsvp.closest('shader-div, sdiv') : null;
		const dynamicNearest = (nearest && !nearest.hasAttribute('data-static')) ? nearest : null;
		const fallback = document.getElementById('global-shader');
		const target = dynamicNearest || fallback;
		if (rsvp && target) {
			let rafId = 0;
			let startTs = 0;
			let hovering = false;
			let lastScale = 1;
			const S0 = 8.0;       // initial high
			const A = 2.5;        // asymptote (> 1) — increased so it settles faster than normal
			const TAU = 0.9;      // decay seconds toward A while hovered
			const restoreMs = 400; // time to restore to 1 after leave

			const setScale = (s) => {
				lastScale = s;
				try { target.dispatchEvent(new CustomEvent('sdiv:set-time-scale', { detail: { scale: s } })); } catch(_) {}
			};

			const animateHover = (now) => {
				if (!hovering) return; if (!startTs) startTs = now;
				const t = (now - startTs) / 1000;
				const s = A + (S0 - A) * Math.exp(-t / TAU);
				setScale(s);
				rafId = requestAnimationFrame(animateHover);
			};

			const restore = () => {
				const start = performance.now();
				const s0 = lastScale;
				const step = (now) => {
					const p = Math.min(1, (now - start) / restoreMs);
					const s = s0 + (1 - s0) * p;
					setScale(s);
					if (p < 1) requestAnimationFrame(step);
				};
				requestAnimationFrame(step);
			};

			const onEnter = () => {
				hovering = true; startTs = 0; cancelAnimationFrame(rafId); rafId = requestAnimationFrame(animateHover);
			};
			const onLeave = () => {
				hovering = false; cancelAnimationFrame(rafId); restore();
			};

			rsvp.addEventListener('mouseenter', onEnter, { passive: true });
			rsvp.addEventListener('focus', onEnter, { passive: true });
			rsvp.addEventListener('mouseleave', onLeave, { passive: true });
			rsvp.addEventListener('blur', onLeave, { passive: true });

			// Confetti then open in new tab after a short wait
			rsvp.addEventListener('click', (e) => {
				e.preventDefault();
				const href = rsvp.getAttribute('href') || rsvp.href || '';

				// Delay before redirect
				const durationMs = 2500;

				// Top notice: inform user about upcoming redirect with a short countdown
				let toast = document.getElementById('redirect-toast');
				if (!toast) {
					toast = document.createElement('div');
					toast.id = 'redirect-toast';
					toast.setAttribute('role', 'status');
					toast.setAttribute('aria-live', 'polite');
					Object.assign(toast.style, {
						position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)',
						background: 'rgba(0,0,0,0.85)', color: '#fff', padding: '.5rem .75rem',
						borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)',
						boxShadow: '0 6px 18px rgba(0,0,0,0.35)', zIndex: '3100', pointerEvents: 'none',
						fontFamily: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial",
						fontSize: '.95rem', lineHeight: '1.1'
					});
					document.body.appendChild(toast);
				}
				const startedAt = performance.now();
				const updateToast = () => {
					const elapsed = performance.now() - startedAt;
					const remaining = Math.max(0, durationMs - elapsed);
					const secs = (Math.ceil(remaining / 100) / 10).toFixed(1);
					toast.textContent = `Redirecting in ${secs}s…`;
				};
				updateToast();
				const toastTimer = setInterval(updateToast, 100);
				// Confetti overlay
				const canvas = document.createElement('canvas');
				canvas.id = 'confetti-canvas';
				Object.assign(canvas.style, { position:'fixed', inset:'0', width:'100vw', height:'100vh', zIndex:'3000', pointerEvents:'none' });
				document.body.appendChild(canvas);
				const ctx = canvas.getContext('2d');
				const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
				resize(); window.addEventListener('resize', resize, { passive: true });
				const colors = ['#FFD400','#FF4D4D','#6EE7B7','#60A5FA','#F472B6'];
				const pieces = Array.from({length: 90}, () => ({
					x: Math.random()*canvas.width,
					y: -20 - Math.random()*60,
					vx: -1 + Math.random()*2,
					vy: 2 + Math.random()*3,
					s: 4 + Math.random()*5,
					c: colors[(Math.random()*colors.length)|0],
					rot: Math.random()*Math.PI,
					vr: -0.2 + Math.random()*0.4
				}));
				let running = true;
				const tick = () => {
					if (!running) return;
					ctx.clearRect(0,0,canvas.width,canvas.height);
					for (const p of pieces){
						p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.rot += p.vr;
						ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
						ctx.fillStyle = p.c; ctx.fillRect(-p.s*0.5, -p.s*0.5, p.s, p.s*0.6);
						ctx.restore();
					}
					requestAnimationFrame(tick);
				};
				requestAnimationFrame(tick);
				setTimeout(() => {
					running = false; window.removeEventListener('resize', resize);
					try { canvas.remove(); } catch(_) {}
					try { clearInterval(toastTimer); } catch(_) {}
					try { toast.remove(); } catch(_) {}
					let opened = false;
					try { const w = window.open(href, '_blank'); opened = !!w; } catch(_) { opened = false; }
					if (!opened) { try { window.location.href = href; } catch(_) {} }
				}, durationMs);
			}, { passive: false });
		}
	} catch(_) {}

	// Custom selector cursor that expands to fit hovered boxes
	try {
		// Enable only for fine pointers (mouse/trackpad), not touch
		const finePointer = window.matchMedia ? window.matchMedia('(pointer:fine)').matches : true;
		if (finePointer) {
			let box = document.getElementById('cursor-box');
			if (!box) {
				box = document.createElement('div');
				box.id = 'cursor-box';
				// Add corner handles
				const mk = (cls) => { const s = document.createElement('span'); s.className = `corner ${cls}`; return s; };
				box.appendChild(mk('tl'));
				box.appendChild(mk('tr'));
				box.appendChild(mk('bl'));
				box.appendChild(mk('br'));
				document.body.appendChild(box);
			}
			// Only show the selector box for square info cards
			const SNAP_SELECTOR = '.ysws-card';
			let snappedEl = null;
			let lastIsInput = false;
			const PADDING = 6; // px
			// Use system cursor; only show the selection overlay on eligible cards
			const showOverlay = () => { box.classList.add('active'); };
			const hideOverlay = () => { box.classList.remove('active'); };

			const snapTo = (el) => {
				if (!el) return;
				// Update selected class on elements for 3D hover effect
				if (snappedEl && snappedEl !== el) { try { snappedEl.classList.remove('selected-snap'); } catch(_) {} }
				try { el.classList.add('selected-snap'); } catch(_) {}
				const r = el.getBoundingClientRect();
				const w = Math.max(8, Math.floor(r.width) + PADDING * 2);
				const h = Math.max(8, Math.floor(r.height) + PADDING * 2);
				const cx = Math.floor(r.left + r.width / 2);
				const cy = Math.floor(r.top + r.height / 2);
				box.style.width = w + 'px';
				box.style.height = h + 'px';
				box.style.left = cx + 'px';
				box.style.top = cy + 'px';
				box.classList.add('snapped');
				showOverlay();
			};

			const follow = (x, y) => {
				// Not used now; we hide overlay when not over a snap target
				box.classList.remove('snapped');
			};

			const isFormField = (el) => {
				if (!el) return false;
				const tag = (el.tagName || '').toLowerCase();
				return el.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select';
			};

			window.addEventListener('pointermove', (e) => {
				const target = e.target instanceof Element ? e.target : null;
				const nowIsInput = isFormField(target);
				if (nowIsInput) {
					lastIsInput = true; hideOverlay();
					return;
				}
				lastIsInput = false;
				// Find nearest snap candidate under pointer
				const snapCandidate = target ? target.closest(SNAP_SELECTOR) : null;
				if (snapCandidate) {
					if (snapCandidate !== snappedEl) { snappedEl = snapCandidate; snapTo(snappedEl); }
				} else {
					if (snappedEl) { try { snappedEl.classList.remove('selected-snap'); } catch(_) {} }
					snappedEl = null; hideOverlay();
				}
			}, { passive: true });

			window.addEventListener('mouseleave', () => { hideOverlay(); }, { passive: true });
			window.addEventListener('blur', () => { hideOverlay(); });
		}
	} catch(_) {}

	// Background playback toggle (button + Space key)
	try {
		const btn = document.getElementById('bg-playback');
		const target = document.getElementById('global-shader');
		if (btn && target) {
			const setUi = (running) => {
				if (running) {
					btn.textContent = '⏸';
					btn.setAttribute('aria-label', 'Pause background');
					btn.setAttribute('title', 'Pause (Space)');
					btn.setAttribute('aria-pressed', 'false');
				} else {
					btn.textContent = '▶';
					btn.setAttribute('aria-label', 'Play background');
					btn.setAttribute('title', 'Play (Space)');
					btn.setAttribute('aria-pressed', 'true');
				}
			};

			const toggle = () => {
				const ctx = target.webgl;
				if (!ctx) return;
				const running = typeof ctx.isRunning === 'function' ? ctx.isRunning() : true;
				if (running && typeof ctx.pause === 'function') ctx.pause();
				else if (!running && typeof ctx.resume === 'function') ctx.resume();
				setUi(!running);
			};

			// Initialize UI based on current state if available
			const initUi = () => {
				const ctx = target.webgl;
				const running = ctx && typeof ctx.isRunning === 'function' ? ctx.isRunning() : true;
				setUi(running);
			};
			initUi();

			btn.addEventListener('click', (e) => { e.preventDefault(); toggle(); });

			// Keyboard: Space toggles when not typing in an input/textarea/select or contenteditable
			window.addEventListener('keydown', (e) => {
				const key = e.key || e.code;
				if (key !== ' ' && key !== 'Spacebar' && key !== 'Space') return;
				const t = e.target;
				const tag = (t && t.tagName) ? t.tagName.toLowerCase() : '';
				const editable = (t && (t.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select'));
				if (editable) return; // let forms use space
				e.preventDefault();
				toggle();
			}, { passive: false });

			// In case the renderer initializes after DOM ready, sync icon on init/switch
			document.addEventListener('sdiv:init', (event) => {
				const el = event.detail && event.detail.element;
				if (el && el.id === 'global-shader') initUi();
			});
			target.addEventListener('sdiv:switched', initUi);
		}
	} catch(_) {}

		// Performance selection: quick benchmark, then modal offering Pre-render (30s@60) or Real-time
		try {
			const PREF_KEY = 'bgMode'; // 'rt' | 'pr'
			const PR_URL_KEY = 'bgPrerenderUrl'; // legacy session-scoped only (kept for fallback)
			const existingPref = (() => { try { return localStorage.getItem(PREF_KEY); } catch(_) { return null; } })();

			const ensurePrVideo = () => {
				let v = document.getElementById('bg-prerender');
				if (!v) {
					v = document.createElement('video');
					v.id = 'bg-prerender';
					v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
					v.preload = 'metadata'; v.disablePictureInPicture = true;
					document.body.appendChild(v);
				}
				return v;
			};

			// Simple in-memory URL cache to avoid recreating object URLs repeatedly
			const prUrlCache = new Map(); // id -> objectURL

			// IndexedDB helpers for large binary video cache (persist across sessions)
			const idb = {
				db: null,
				async open(){
					if (this.db) return this.db;
					return new Promise((resolve, reject) => {
						const req = indexedDB.open('filters-prerenders', 1);
						req.onupgradeneeded = (e) => {
							const db = req.result;
							if (!db.objectStoreNames.contains('clips')){
								const store = db.createObjectStore('clips', { keyPath: 'id' });
								store.createIndex('id', 'id', { unique: true });
							}
						};
						req.onsuccess = () => { this.db = req.result; resolve(this.db); };
						req.onerror = () => reject(req.error);
					});
				},
				async get(id){
					try { await this.open(); } catch(_) { return null; }
					return new Promise((resolve) => {
						const tx = this.db.transaction('clips', 'readonly');
						const st = tx.objectStore('clips');
						const rq = st.get(id);
						rq.onsuccess = () => resolve(rq.result || null);
						rq.onerror = () => resolve(null);
					});
				},
				async set(id, blob, mime){
					try { await this.open(); } catch(_) { return false; }
					return new Promise((resolve) => {
						const tx = this.db.transaction('clips', 'readwrite');
						const st = tx.objectStore('clips');
						const rec = { id, mime: mime || blob.type || 'video/webm', created: Date.now(), blob };
						const rq = st.put(rec);
						rq.onsuccess = () => resolve(true);
						rq.onerror = () => resolve(false);
					});
				}
			};

			const getCurrentBgId = () => (window.__bgShader && window.__bgShader.id) ? window.__bgShader.id : 'current';

			const applyPreRendered = (url) => {
				const v = ensurePrVideo();
				v.src = url;
				document.body.classList.add('prerender-active');
				const target = document.getElementById('global-shader');
				if (target && target.webgl && typeof target.webgl.pause === 'function') target.webgl.pause();
				// Sync toggle to 'paused' icon because the shader is paused and video is independent
				const btn = document.getElementById('bg-playback');
				if (btn) {
					btn.textContent = '▶';
					btn.setAttribute('aria-label','Play background');
					btn.setAttribute('title','Play (Space)');
					btn.setAttribute('aria-pressed','true');
				}
			};

			const getPrUrlFromCache = async (id) => {
				if (prUrlCache.has(id)) return prUrlCache.get(id);
				// Try session legacy
				try { const legacy = sessionStorage.getItem(PR_URL_KEY); if (legacy) return legacy; } catch(_) {}
				// Try IDB
				try {
					const rec = await idb.get(id);
					if (rec && rec.blob) {
						const url = URL.createObjectURL(rec.blob);
						prUrlCache.set(id, url);
						return url;
					}
				} catch(_) {}
				return null;
			};

			const getPrSettings = () => {
				const def = { durationSec: 30, fps: 60, codec: 'auto', bitrateKbps: 12000 };
				try {
					const d = parseInt(localStorage.getItem('prDurationSec') || `${def.durationSec}`, 10);
					const f = parseInt(localStorage.getItem('prFps') || `${def.fps}`, 10);
					const c = localStorage.getItem('prCodec') || def.codec;
					const b = parseInt(localStorage.getItem('prBitrateKbps') || `${def.bitrateKbps}`, 10);
					return {
						durationSec: isFinite(d) && d >= 5 && d <= 300 ? d : def.durationSec,
						fps: (f === 30 || f === 60 || f === 90) ? f : def.fps,
						codec: (c === 'vp9' || c === 'vp8' || c === 'mp4' || c === 'auto') ? c : def.codec,
						bitrateKbps: isFinite(b) && b >= 1000 && b <= 50000 ? b : def.bitrateKbps,
					};
				} catch(_) { return def; }
			};

			const startPreRender = async (forId = null) => {
				const settings = getPrSettings();
				// Show a minimal preparing modal
				const modal = document.createElement('div');
				modal.className = 'swal-modal open';
				modal.innerHTML = `
				  <div class="swal-dialog">
					<div class="swal-head"><h3 class="swal-title">Preparing visuals</h3></div>
					<div class="swal-body">
						<p>Rendering ${settings.durationSec}s at ${settings.fps} fps${settings.codec !== 'auto' ? ` (${settings.codec.toUpperCase()})` : ''}…</p>
						<div class="swal-progress" aria-label="Rendering progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="bar" style="width:0%"></div></div>
						<div class="swal-meta"><span id="swal-progress-txt">0%</span><span>${Math.round(settings.bitrateKbps/100)/10} Mbps target</span></div>
					</div>
					<div class="swal-actions"><button type="button" class="btn-ghost" id="swal-cancel">Cancel</button></div>
				  </div>`;
				document.body.appendChild(modal);

				const target = document.getElementById('global-shader');
				const ctx = target && target.webgl;
				if (!ctx || !ctx.canvas || typeof ctx.resume !== 'function') { modal.remove(); return false; }
				try { target.dispatchEvent(new CustomEvent('sdiv:set-fps', { detail: { fps: settings.fps } })); } catch(_) {}
				try { ctx.resume(); } catch(_) {}

				const stream = ctx.canvas.captureStream(settings.fps);
				const mimeCandidates = [
					'video/webm;codecs=vp9',
					'video/webm;codecs=vp8',
					'video/webm',
					'video/mp4' // may fail without proper encoders
				];
				let mimeType = '';
				// Honor user-preferred codec if possible
				const pref = settings.codec;
				const pick = (want) => mimeCandidates.find(m => m.includes(want) && MediaRecorder.isTypeSupported(m));
				if (pref === 'vp9') mimeType = pick('vp9') || '';
				else if (pref === 'vp8') mimeType = pick('vp8') || '';
				else if (pref === 'mp4') mimeType = pick('mp4') || '';
				if (!mimeType) { for (const m of mimeCandidates){ if (MediaRecorder.isTypeSupported(m)) { mimeType = m; break; } } }
				const recorderOpts = mimeType ? { mimeType, videoBitsPerSecond: settings.bitrateKbps * 1000 } : { videoBitsPerSecond: settings.bitrateKbps * 1000 };
				let recorder;
				try { recorder = new MediaRecorder(stream, recorderOpts); }
				catch(_) { recorder = new MediaRecorder(stream); }
				const chunks = [];
				recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
				const done = new Promise((resolve) => { recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' })); });
				recorder.start(200);

				let cancelled = false;
				modal.querySelector('#swal-cancel')?.addEventListener('click', () => { cancelled = true; try { recorder.stop(); } catch(_) {} modal.remove(); });
				// Progress updater
				const bar = modal.querySelector('.swal-progress .bar');
				const barWrap = modal.querySelector('.swal-progress');
				const txt = modal.querySelector('#swal-progress-txt');
				const started = performance.now();
				const limitMs = settings.durationSec * 1000;
				let rafId = 0;
				const tick = () => {
					const now = performance.now();
					const p = Math.max(0, Math.min(1, (now - started) / limitMs));
					const pct = Math.round(p * 100);
					if (bar) bar.style.width = pct + '%';
					if (barWrap) barWrap.setAttribute('aria-valuenow', String(pct));
					if (txt) txt.textContent = pct + '%';
					if (p < 1 && !cancelled && recorder.state === 'recording') {
						rafId = requestAnimationFrame(tick);
					}
				};
				rafId = requestAnimationFrame(tick);
				// Stop after configured duration or if cancelled
				const timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, limitMs);
				const blob = await done;
				clearTimeout(timer);
				if (rafId) cancelAnimationFrame(rafId);
				if (cancelled) return false;
				const url = URL.createObjectURL(blob);
				const id = forId || getCurrentBgId();
				try { await idb.set(id, blob, mimeType); } catch(_) {}
				prUrlCache.set(id, url);
				modal.remove();
				applyPreRendered(url);
				try { stream.getTracks().forEach(t => t.stop()); } catch(_) {}
				return true;
			};

				const applyPref = (pref) => {
						const target = document.getElementById('global-shader');
						if (!target || !target.webgl) return;
						const ctx = target.webgl;
					const running = typeof ctx.isRunning === 'function' ? ctx.isRunning() : true;
					if (pref === 'pause') {
						// Low-power loop: 15s duration at reduced FPS
						if (typeof ctx.setLoopMode === 'function') {
							// Lower FPS to 12 for reduced load (tweakable)
							target.dispatchEvent(new CustomEvent('sdiv:set-loop', { detail: { enabled: true, durationSec: 15, fps: 12 } }));
						} else {
							// Fallback: hard pause
							if (running && typeof ctx.pause === 'function') ctx.pause();
						}
					} else if (pref === 'play') {
						if (typeof ctx.setLoopMode === 'function') {
							target.dispatchEvent(new CustomEvent('sdiv:set-loop', { detail: { enabled: false } }));
							// Restore FPS to preferred
							const prefFps = window.__sdivTargetFPS || 30;
							target.dispatchEvent(new CustomEvent('sdiv:set-fps', { detail: { fps: prefFps } }));
						} else {
							if (!running && typeof ctx.resume === 'function') ctx.resume();
						}
					}
						// Sync the bottom-right toggle icon
						const btn = document.getElementById('bg-playback');
						const setUi = (isRunning) => {
								if (!btn) return;
								if (isRunning) {
										btn.textContent = '⏸'; btn.setAttribute('aria-label','Pause background'); btn.setAttribute('title','Pause (Space)'); btn.setAttribute('aria-pressed','false');
								} else {
										btn.textContent = '▶'; btn.setAttribute('aria-label','Play background'); btn.setAttribute('title','Play (Space)'); btn.setAttribute('aria-pressed','true');
								}
						};
						const nowRunning = typeof ctx.isRunning === 'function' ? ctx.isRunning() : (pref !== 'pause');
						setUi(nowRunning);
				};

						const quickBenchmark = async () => {
								const target = document.getElementById('global-shader');
								if (!target) return { ok:false };
								const ctx = target.webgl;
								// If not ready yet, wait briefly
								if (!ctx) await new Promise((r) => setTimeout(r, 200));
								if (!target.webgl) return { ok:false };
								// Temporarily go 60 FPS
								target.dispatchEvent(new CustomEvent('sdiv:set-fps', { detail: { fps: 60 } }));
								let frames = 0;
								const onFrame = () => { frames++; };
								target.addEventListener('sdiv:frame', onFrame);
								// Warm up a bit, then measure ~800ms
								await new Promise((r)=>setTimeout(r, 200));
								frames = 0;
								await new Promise((r)=>setTimeout(r, 800));
								target.removeEventListener('sdiv:frame', onFrame);
								return { ok:true, fps: Math.round(frames / 0.8) };
						};

						const maybeShowPerfChoice = async () => {
								// If we already have a session prerendered URL and bgMode=pr, apply immediately
								const id = getCurrentBgId();
								const prUrl = (existingPref === 'pr') ? (await getPrUrlFromCache(id)) : null;
								if (existingPref === 'pr' && prUrl) { applyPreRendered(prUrl); return; }

								// If preference exists, honor it
								if (existingPref === 'rt') { return; }
								if (existingPref === 'pr') {
										// Pre-render again for this session, then apply
										await startPreRender(id);
										return;
								}

								// No pref — benchmark to decide whether to ask
								const res = await quickBenchmark();
								// Passing mark now 5/10 => 30 fps (since 60 fps maps to 10/10)
								const passFps = 30;
								const fastEnough = res.ok && res.fps >= passFps; // ~60fps
								if (res && res.ok) {
									const score10 = Math.max(0, Math.min(10, (res.fps / 60) * 10));
									const pass10 = (passFps / 60) * 10;
									try { console.info(`[Filters] Benchmark score: ${score10.toFixed(1)}/10 (~${res.fps} fps). Passing mark: ${pass10.toFixed(1)}/10 (~${passFps} fps).`); } catch(_) {}
								} else {
									try { console.info('[Filters] Benchmark could not run (renderer not ready). Defaulting to prompt.'); } catch(_) {}
								}
								if (fastEnough) {
										try { localStorage.setItem(PREF_KEY, 'rt'); } catch(_) {}
										return;
								}

								// Build modal DOM with choices
								const modal = document.createElement('div');
								modal.className = 'swal-modal open';
								modal.setAttribute('role','dialog'); modal.setAttribute('aria-modal','true');
								modal.setAttribute('aria-labelledby','swal-perf-title');
								modal.innerHTML = `
									<div class="swal-dialog">
										<div class="swal-head">
											<h3 id="swal-perf-title" class="swal-title">Performance & visuals</h3>
											<button class="swal-close" type="button" aria-label="Close">×</button>
										</div>
										<div class="swal-body">
											<p>This site uses real-time shaders. Your device may benefit from pre-rendered visuals.</p>
											<p>Choose real-time (higher GPU) or pre-rendered 30s loop at 60 fps.</p>
										</div>
										<div class="swal-actions">
											<button type="button" class="btn-ghost" id="choose-rt">Real-time</button>
											<button type="button" class="btn" id="choose-pr">Pre-render</button>
										</div>
									</div>`;
								document.body.appendChild(modal);

								const chooseRt = async () => { try { localStorage.setItem(PREF_KEY, 'rt'); } catch(_) {} modal.remove(); };
								const choosePr = async () => {
										try { localStorage.setItem(PREF_KEY, 'pr'); } catch(_) {}
										modal.remove();
									const id = getCurrentBgId();
									const cached = await getPrUrlFromCache(id);
									if (cached) applyPreRendered(cached); else await startPreRender(id);
								};
								modal.querySelector('#choose-rt')?.addEventListener('click', chooseRt);
								modal.querySelector('#choose-pr')?.addEventListener('click', choosePr);
								modal.querySelector('.swal-close')?.addEventListener('click', chooseRt);
								setTimeout(()=> modal.querySelector('#choose-pr')?.focus({ preventScroll: true }), 0);
						};

						if (!existingPref) {
						// Build modal DOM
								await maybeShowPerfChoice();
				} else {
								// Apply stored preference on load; if renderer isn't ready yet, sync when it initializes.
								const tryApply = async () => {
									if (existingPref === 'pr') {
										const id = getCurrentBgId();
										const url = await getPrUrlFromCache(id);
										if (url) applyPreRendered(url); else await startPreRender(id);
										} else if (existingPref === 'rt') {
												// Ensure no loop mode active and resume
												const target = document.getElementById('global-shader');
												if (target) {
														target.dispatchEvent(new CustomEvent('sdiv:set-loop', { detail: { enabled: false } }));
														const prefFps = window.__sdivTargetFPS || 30;
														target.dispatchEvent(new CustomEvent('sdiv:set-fps', { detail: { fps: prefFps } }));
												}
										}
								};
								await tryApply();
								document.addEventListener('sdiv:init', () => { tryApply(); });
				}

								// Helper to open performance mode chooser modal (reusable)
												const openPerfModeChooser = async () => {
										const modal = document.createElement('div');
										modal.className = 'swal-modal open';
										modal.setAttribute('role','dialog'); modal.setAttribute('aria-modal','true');
										modal.setAttribute('aria-labelledby','swal-perf-title');
													const s = getPrSettings();
													modal.innerHTML = `
											<div class="swal-dialog">
												<div class="swal-head">
													<h3 id="swal-perf-title" class="swal-title">Performance mode</h3>
													<button class="swal-close" type="button" aria-label="Close">×</button>
												</div>
												<div class="swal-body">
														  <p>Switch between real-time and pre-rendered visuals.</p>
														  <div class="soft-note">Pre-render settings</div>
														  <div class="fx-row" style="gap:.5rem 1rem; align-items: center; flex-wrap: wrap;">
														    <label for="pr-duration">Duration (sec)</label>
														    <input id="pr-duration" type="number" min="5" max="300" step="5" value="${s.durationSec}" style="width:90px" />
														    <label for="pr-fps">FPS</label>
														    <select id="pr-fps"><option value="30" ${s.fps===30?'selected':''}>30</option><option value="60" ${s.fps===60?'selected':''}>60</option><option value="90" ${s.fps===90?'selected':''}>90</option></select>
														    <label for="pr-codec">Codec</label>
														    <select id="pr-codec"><option value="auto" ${s.codec==='auto'?'selected':''}>Auto</option><option value="vp9" ${s.codec==='vp9'?'selected':''}>VP9 (WebM)</option><option value="vp8" ${s.codec==='vp8'?'selected':''}>VP8 (WebM)</option><option value="mp4" ${s.codec==='mp4'?'selected':''}>MP4 (H.264)</option></select>
														    <label for="pr-bitrate">Bitrate (kbps)</label>
														    <input id="pr-bitrate" type="number" min="2000" max="50000" step="500" value="${s.bitrateKbps}" style="width:110px" />
														  </div>
												</div>
												<div class="swal-actions">
													<button type="button" class="btn-ghost" id="chg-rt">Real-time</button>
														  <button type="button" class="btn" id="chg-pr">Pre-render</button>
														  <button type="button" class="btn" id="save-render">Save & Render</button>
												</div>
											</div>`;
										document.body.appendChild(modal);
										const close = () => modal.remove();
										modal.querySelector('.swal-close')?.addEventListener('click', close);
													modal.querySelector('#chg-rt')?.addEventListener('click', async ()=>{ try { localStorage.setItem(PREF_KEY, 'rt'); } catch(_) {}; close(); });
												modal.querySelector('#chg-pr')?.addEventListener('click', async ()=>{
														try { localStorage.setItem(PREF_KEY, 'pr'); } catch(_) {}
														close();
														const id = getCurrentBgId();
														const cached = await getPrUrlFromCache(id);
														if (cached) applyPreRendered(cached); else await startPreRender(id);
													});
													modal.querySelector('#save-render')?.addEventListener('click', async ()=>{
														// Save settings
														const d = Math.max(5, Math.min(300, parseInt(modal.querySelector('#pr-duration')?.value || '30', 10)));
														const f = parseInt(modal.querySelector('#pr-fps')?.value || '60', 10);
														const c = String(modal.querySelector('#pr-codec')?.value || 'auto');
														const b = Math.max(2000, Math.min(50000, parseInt(modal.querySelector('#pr-bitrate')?.value || '12000', 10)));
														try {
															localStorage.setItem('prDurationSec', String(d));
															localStorage.setItem('prFps', String(f));
															localStorage.setItem('prCodec', c);
															localStorage.setItem('prBitrateKbps', String(b));
															localStorage.setItem(PREF_KEY, 'pr');
														} catch(_) {}
														close();
														// Render immediately with saved settings and apply on completion
														const id = getCurrentBgId();
														const cached = await getPrUrlFromCache(id);
														if (cached) applyPreRendered(cached); else await startPreRender(id);
													});
								};

												// When background shader changes, if mode is pre-render try to swap to cached video or record one
												document.addEventListener('bg:changed', async (e) => {
														let pref = 'rt';
														try { pref = localStorage.getItem(PREF_KEY) || 'rt'; } catch(_) {}
														if (pref !== 'pr') return;
														const id = (e && e.detail && e.detail.id) ? e.detail.id : getCurrentBgId();
														const url = await getPrUrlFromCache(id);
														if (url) applyPreRendered(url); else await startPreRender(id);
												});

								// Allow changing later: right-click on playback OR click on settings gear
								try {
										const btn = document.getElementById('bg-playback');
										if (btn) btn.addEventListener('contextmenu', async (e) => { e.preventDefault(); await openPerfModeChooser(); });
										const settingsBtn = document.getElementById('bg-settings');
										if (settingsBtn) settingsBtn.addEventListener('click', async () => { await openPerfModeChooser(); });
								} catch(_) {}
		} catch(_) {}
});

// Background performance: pause/resume when tab visibility changes
document.addEventListener('DOMContentLoaded', () => {
	const manageVisibility = () => {
		const hidden = document.hidden;
		const target = document.getElementById('global-shader');
		const vid = document.getElementById('bg-prerender');
		if (hidden) {
			if (vid) { try { vid.pause(); } catch(_) {} }
			if (target && target.webgl) {
				const ctx = target.webgl;
				const running = typeof ctx.isRunning === 'function' ? ctx.isRunning() : true;
				window.__bgWasRunning = running;
				if (running) {
					if (typeof ctx.setLoopMode === 'function') {
						target.dispatchEvent(new CustomEvent('sdiv:set-loop', { detail: { enabled: true, durationSec: 15, fps: 6 } }));
					} else if (typeof ctx.pause === 'function') {
						ctx.pause();
					}
				}
			}
		} else {
			if (vid) { try { vid.play(); } catch(_) {} }
			if (target && target.webgl && window.__bgWasRunning) {
				const ctx = target.webgl;
				if (typeof ctx.setLoopMode === 'function') {
					target.dispatchEvent(new CustomEvent('sdiv:set-loop', { detail: { enabled: false } }));
					const prefFps = window.__sdivTargetFPS || 30;
					target.dispatchEvent(new CustomEvent('sdiv:set-fps', { detail: { fps: prefFps } }));
				} else if (typeof ctx.resume === 'function') {
					ctx.resume();
				}
			}
		}
	};
	document.addEventListener('visibilitychange', manageVisibility);
	window.addEventListener('focus', manageVisibility);
	window.addEventListener('blur', manageVisibility);
});

document.addEventListener('DOMContentLoaded', () => {
		const shaderEditor = document.getElementById('shader-editor');
		const shaderApply = document.getElementById('shader-apply');
		const shaderReset = document.getElementById('shader-reset');
		const shaderStatus = document.getElementById('shader-status');
		const defaultSource = shaderEditor ? shaderEditor.value : '';

		function setStatus(message, isError = false) {
			if (!shaderStatus) return;
			let fullMessage = message;
			if (isError && window.__lastSdivShaderErrorSource) {
				const snippet = window.__lastSdivShaderErrorSource.slice(0, 160);
				fullMessage = `${message} (snippet: ${snippet}${window.__lastSdivShaderErrorSource.length > 160 ? '…' : ''})`;
			}
			shaderStatus.textContent = fullMessage;
			shaderStatus.classList.toggle('error', isError);
		}

		const looksLikeWGSL = (src) => {
			if (typeof src !== 'string') return false;
			const s = src.trim();
			return s.startsWith('@fragment') || /@group\(0\)\s*@binding\(0\)/.test(s) || /fn\s+fs_main\s*\(/.test(s);
		};

		function generateRandomShader() {
			const colorA = [Math.random(), Math.random(), Math.random()];
			const colorB = [Math.random(), Math.random(), Math.random()];
			return `precision mediump float;
uniform float u_time;
uniform vec2 u_resolution;

vec3 palette(float t) {
  return mix(vec3(${colorA.map((c) => c.toFixed(2)).join(', ')}), vec3(${colorB.map((c) => c.toFixed(2)).join(', ')}), t);
}

void main(){
  vec2 st = gl_FragCoord.xy / u_resolution;
  float wave = sin(u_time + st.x * 6.2831) * 0.25 + st.y;
  vec3 color = palette(clamp(wave, 0.0, 1.0));
  gl_FragColor = vec4(color, 1.0);
}`;
		}

		function setupShaderInterface(element) {
			if (!shaderEditor || !shaderApply || !shaderReset) return;
			if (document.body.dataset.sharedShaderUi === '1') return;
			document.body.dataset.sharedShaderUi = '1';

			const targetSelector = 'sdiv.shared-shader, shader-div.shared-shader';
			const getTargets = () => Array.from(document.querySelectorAll(targetSelector));
			const randomButton = null; // no per-element random in shared mode
			const ctxOf = (el) => ({ webgl: el.webgl, backend: el.getAttribute('data-backend') || '' });
			const anyWebGPU = () => getTargets().some((el) => { const { webgl } = ctxOf(el); return Boolean(webgl && webgl.gpu && webgl.device); });

			const anyWebGL = () => getTargets().some((el) => { const { webgl, backend } = ctxOf(el); return Boolean(webgl && webgl.gl && backend !== 'webgpu'); });
			const webglAvailable = () => anyWebGL() || anyWebGPU();


			// Always listen for backend switches to re-evaluate availability,
			// even if currently unavailable (so we can enable later on fallback)
			const onSwitched = () => {
				if (webglAvailable()) {
					shaderApply.disabled = false;
					shaderReset.disabled = false;
					if (randomButton) randomButton.disabled = false;
					if (isWebGPU()) setStatus('WebGPU active. Paste WGSL (e.g., @fragment fs_main …) or switch backend to WebGL1/2 for GLSL.');
					else setStatus('Shader ready. Edit the GLSL code and press Apply.');
				} else {
					setStatus('Rendering backend unavailable. The shader editor is disabled.', true);
					shaderApply.disabled = true;
					shaderReset.disabled = true;
					if (randomButton) randomButton.disabled = true;
				}
			};
			getTargets().forEach((el) => {
				el.addEventListener('sdiv:switched', onSwitched);
				el.addEventListener('sdiv:webgpu-ready', onSwitched);
			});
			document.addEventListener('sdiv:init', (e) => {
				const el = e.detail?.element;
				if (el && el.matches && el.matches(targetSelector)) {
					el.addEventListener('sdiv:switched', onSwitched);
					el.addEventListener('sdiv:webgpu-ready', onSwitched);
					onSwitched();
				}
			});

			if (!webglAvailable()) {
				setStatus('Rendering backend unavailable. The shader editor is disabled.', true);
				shaderApply.disabled = true;
				shaderReset.disabled = true;
				if (randomButton) randomButton.disabled = true;
				// Do not return early; keep handlers wired so it can recover later
			}

			const applyShader = (source) => {
				const trimmed = typeof source === 'string' ? source.trim() : '';
				if (!anyWebGPU() && trimmed.startsWith('<')) {
					setStatus('Shader source appears to contain HTML markup. Please paste raw GLSL code.', true);
					return;
				}
				if (anyWebGPU() && !looksLikeWGSL(trimmed)) {
					setStatus('WebGPU mode requires WGSL. Switch backend to WebGL1/2 or paste WGSL (e.g., @fragment ...).', true);
					return;
				}
				const targets = getTargets();
				if (targets.length === 0) {
					setStatus('Renderer not ready yet. Try again in a moment.', true);
					return;
				}
				let okCount = 0;
				targets.forEach((el) => {
					const ctx = el.webgl;
					if (ctx && typeof ctx.setFragmentShader === 'function') {
						const ok = ctx.setFragmentShader(source);
						if (ok && typeof ctx.resume === 'function') ctx.resume();
						if (ok) okCount++;
					}
				});
				if (okCount > 0) {
					// Provide contextual status and highlight target area
					const first = targets[0];
					const rect = first.getBoundingClientRect();
					const backend = first.getAttribute('data-backend') || 'unknown';
					setStatus(`Shader updated on ${okCount} target${okCount>1?'s':''} (e.g., ${backend.toUpperCase()} ${Math.round(rect.width)}x${Math.round(rect.height)}).`);
					try {
						// Scroll into view and flash the target to make it obvious where the change appeared
						first.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
						first.classList.add('target-flash');
						setTimeout(() => first.classList.remove('target-flash'), 750);
					} catch(_) {}
				} else {
					setStatus('Shader compilation failed. Check the console for details.', true);
				}
			};

			shaderApply.addEventListener('click', () => applyShader(shaderEditor.value));
			shaderReset.addEventListener('click', () => {
				shaderEditor.value = defaultSource;
				applyShader(defaultSource);
			});

			// No randomize button in shared mode

			if (anyWebGPU()) setStatus('WebGPU active on at least one target. Paste WGSL (e.g., @fragment fs_main …) or switch backend to WebGL1/2 for GLSL.');
			else setStatus('Shader ready. Edit the GLSL code and press Apply.');
		}

		const shaderSelector = '#global-shader';
		const existingShaderDiv = document.querySelector(shaderSelector);
		if (existingShaderDiv) {
			setupShaderInterface(existingShaderDiv);
		}

		document.addEventListener('sdiv:init', (event) => {
			const { element, webgl } = event.detail;
			if (!(element instanceof HTMLElement)) return;
			if (element.matches(shaderSelector)) {
				setupShaderInterface(element);
			}
		});
	});

	// Reveal custom scrollbar when pointer is within the rightmost 5% of the viewport
	document.addEventListener('DOMContentLoaded', () => {
		const main = document.querySelector('main[role="main"]');
		const EDGE_THRESHOLD = 0.05; // 5% from right edge
		let rafPending = false;

		const isScrollable = () => {
			if (!main) return false;
			return main.scrollHeight > main.clientHeight + 1;
		};

		const addRevealClass = () => { if (main) main.classList.add('reveal-scrollbar'); };
		const removeRevealClass = () => { if (main) main.classList.remove('reveal-scrollbar'); };

		const onPointer = (clientX, clientY) => {
			if (!main) return;
			if (!isScrollable()) { removeRevealClass(); return; }
			const rect = main.getBoundingClientRect();
			const edgePx = Math.max(12, rect.width * EDGE_THRESHOLD);
			const nearRight = clientX >= rect.right - edgePx && clientX <= rect.right;
			// Reveal when near main's right edge regardless of vertical position,
			// so users hovering in the header still see the scrollbar (it stays confined to main).
			if (nearRight) addRevealClass(); else removeRevealClass();
		};

		const throttledMouseMove = (e) => {
			if (rafPending) return;
			rafPending = true;
			requestAnimationFrame(() => {
				onPointer(e.clientX, e.clientY);
				rafPending = false;
			});
		};

		// Only reveal while hovering near the scrollbar area; hide otherwise
		window.addEventListener('mousemove', throttledMouseMove, { passive: true });
		window.addEventListener('touchstart', (e) => {
			const x = e.touches && e.touches[0] ? e.touches[0].clientX : 0;
			const y = e.touches && e.touches[0] ? e.touches[0].clientY : 0;
			onPointer(x, y);
		}, { passive: true });
		window.addEventListener('touchmove', (e) => {
			const x = e.touches && e.touches[0] ? e.touches[0].clientX : 0;
			const y = e.touches && e.touches[0] ? e.touches[0].clientY : 0;
			onPointer(x, y);
		}, { passive: true });

		// When mouse leaves window, hide immediately
		window.addEventListener('mouseout', (e) => {
			if (!e.relatedTarget && !e.toElement) {
				removeRevealClass();
			}
		});

		// On resize, adjust reveal state based on scrollability
		window.addEventListener('resize', () => {
			if (!isScrollable()) removeRevealClass();
		});
	});
