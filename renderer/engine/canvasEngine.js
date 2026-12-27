// Motor de render mínimo: un <canvas> 2D, sin motor de juego externo.
// Loop adaptativo: ~8fps en reposo (alcanza para 3-5 frames de sprite),
// sube a ~60fps sólo durante interacción (drag/click) o a lo que pida la
// pantalla mientras hay movimiento (screen.fps), y se detiene por
// completo si la ventana está oculta o el juego está pausado.
(function () {
  const IDLE_FPS = 8;
  const IDLE_DELAY = Math.round(1000 / IDLE_FPS);
  const INTERACTION_WINDOW_MS = 300;
  const INTERACTION_DELAY = 16;
  // (v1.20.2) Con la ventana flotante abierta (ui/floatWindow.js), la pestaña oculta no detiene el dibujo, y los cuadros
  // se programan con el reloj de la ventanita (el de una pestaña de fondo va a 1 por segundo).
  const hidden = () => (window.FloatWindow ? window.FloatWindow.hidden() : document.hidden);
  const clock = () => (window.FloatWindow && window.FloatWindow.timer()) || window;

  function loadImage(url) {
    loadImage._cache = loadImage._cache || new Map();
    if (loadImage._cache.has(url)) return loadImage._cache.get(url);
    const p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
    loadImage._cache.set(url, p);
    return p;
  }

  function createEngine(canvas) {
    const ctx = canvas.getContext('2d', { alpha: true });
    const screens = new Map();
    let current = null;
    let context = {};
    let running = false;
    let paused = false;
    let timerId = null, timerHost = window, due = 0;
    let lastInteraction = 0;

    // Coordenadas del canvas en px de CSS. En el navegador la ventana puede estar escalada
    // (platform.js): el rectángulo en pantalla mide distinto que el canvas, y se corrige.
    function toCanvasXY(e) {
      const rect = canvas.getBoundingClientRect();
      const kx = canvas.clientWidth && rect.width ? canvas.clientWidth / rect.width : 1;
      const ky = canvas.clientHeight && rect.height ? canvas.clientHeight / rect.height : 1;
      return { x: (e.clientX - rect.left) * kx, y: (e.clientY - rect.top) * ky };
    }

    function resize() {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth || canvas.width;
      const h = canvas.clientHeight || canvas.height;
      const targetW = Math.round(w * dpr), targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      return { width: w, height: h };
    }

    // La pantalla puede pedir más fps mientras algo se mueve (screen.fps), ej. la mascota caminando.
    function nextDelay() {
      if ((performance.now() - lastInteraction) < INTERACTION_WINDOW_MS) return INTERACTION_DELAY;
      return current && current.fps ? Math.round(1000 / current.fps) : IDLE_DELAY;
    }

    function frame() {
      timerId = null;
      if (!running || hidden()) return;
      const { width, height } = resize();
      ctx.clearRect(0, 0, width, height);
      if (!paused && current && current.render) {
        current.render(ctx, { width, height, now: performance.now() });
      }
      // (v1.22.3) El próximo cuadro se cuenta desde cuándo tocaba éste, no desde cuándo salió: lo que se atrasa el reloj del
      // sistema (en Windows, hasta 16 ms) no se acumula y el ritmo es el pedido.
      const at = performance.now(), delay = nextDelay();
      due = (at >= due && at - due < delay ? due : at) + delay;
      timerHost = clock();
      timerId = timerHost.setTimeout(frame, Math.max(0, due - at));
    }

    function requestRender() {
      if (!running || hidden()) return;
      // Un cuadro pendiente en otro reloj (se abrió o cerró la ventana flotante): se reprograma en el de ahora.
      if (timerId != null) { if (timerHost === clock()) return; timerHost.clearTimeout(timerId); }
      timerHost = clock();
      timerId = timerHost.setTimeout(frame, 0);
    }

    function markInteraction() {
      lastInteraction = performance.now();
      requestRender();
    }

    function start() {
      if (running) return;
      running = true;
      requestRender();
    }

    function stop() {
      running = false;
      if (timerId != null) { timerHost.clearTimeout(timerId); timerId = null; }
    }

    function setContext(extra) {
      context = Object.assign({ engine: api }, extra);
    }

    function registerScreen(name, screen) {
      screens.set(name, screen);
    }

    function setScreen(name, data) {
      const next = screens.get(name);
      if (!next) throw new Error(`[engine] pantalla desconocida: ${name}`);
      if (current && current.exit) current.exit();
      current = next;
      if (current.enter) current.enter(Object.assign({}, context, data));
      requestRender();
    }

    // Reenvía un evento a la pantalla activa si lo implementa (ej. onStateChange), y antes a los
    // oyentes globales (onNotify: el audio, que no depende de qué pantalla está abierta).
    const listeners = [];
    function onNotify(fn) { listeners.push(fn); }
    function notify(handler, payload) {
      for (const fn of listeners) { try { fn(handler, payload); } catch (e) { console.warn('[engine] oyente de notify', e); } }
      if (current && current[handler]) current[handler](payload);
      requestRender();
    }

    function setPaused(p) {
      paused = p;
      if (!p) requestRender();
    }

    // Click derecho = mover la cámara en la granja: sin menú contextual.
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => { markInteraction(); current && current.onPointerDown && current.onPointerDown(e, { toCanvasXY }); });
    window.addEventListener('pointermove', (e) => { if (!running) return; markInteraction(); current && current.onPointerMove && current.onPointerMove(e, { toCanvasXY }); });
    window.addEventListener('pointerup', (e) => { if (!running) return; markInteraction(); current && current.onPointerUp && current.onPointerUp(e, { toCanvasXY }); });
    // El sistema puede cortar un gesto táctil (notificación, gesto del navegador): se suelta como un pointerup,
    // así nada queda agarrado.
    window.addEventListener('pointercancel', (e) => { if (!running) return; current && current.onPointerUp && current.onPointerUp(e, { toCanvasXY }); });
    window.addEventListener('keydown', (e) => {
      if (e.target.closest && e.target.closest('input, select, textarea')) return; // no robar teclas a formularios
      current && current.onKeyDown && current.onKeyDown(e);
    });
    document.addEventListener('visibilitychange', () => { if (!hidden()) requestRender(); });

    const api = { registerScreen, setScreen, setContext, start, stop, requestRender, setPaused, notify, onNotify, isPaused: () => paused, canvas, ctx };
    return api;
  }

  window.createEngine = createEngine;
  window.loadImage = loadImage;
})();
