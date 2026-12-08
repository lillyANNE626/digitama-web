// Ventana flotante (v1.20.2, sólo en el navegador): el juego en una ventanita que queda encima de todo, como el
// "picture-in-picture" de los videos. Un solo botón (Ajustes) elige la mejor forma que tenga el navegador:
//   - interactiva (Document Picture-in-Picture: Chrome, Edge, Opera de escritorio): el juego entero se muda a la
//     ventanita y se juega igual. Al cerrarla vuelve a la pestaña.
//   - de video (Picture-in-Picture de <video>: Safari, navegadores sin la anterior): el canvas como video en vivo;
//     sólo se mira (para el navegador es un video).
// Sin ninguna de las dos, el botón no aparece. En Electron no se carga nada de esto (ya es una ventana flotante).
//
// Va justo después de platform.js, antes que el resto: registra las escuchas de teclado y puntero de window y document
// para repetirlas en la ventanita. Mientras está abierta, document.getElementById / querySelector(All) / body también
// encuentran lo que se mudó, así el resto del juego no cambia. hidden(): la pestaña oculta ya no pausa el dibujo ni el
// sonido si la ventanita está abierta. timer(): dónde programar los cuadros (la pestaña de fondo los frena).
(function () {
  const P = window.Platform;
  const api = { mode: null, active: () => !!api.mode, hidden: () => document.hidden && !api.mode, timer: () => null, win: () => null, toggle: () => {}, supported: () => null };
  window.FloatWindow = api;
  if (!P || !P.isWeb) return;

  const TYPES = new Set(['pointermove', 'pointerup', 'pointercancel', 'pointerdown', 'keydown', 'keyup']);
  const tracked = []; // { on: 'window' | 'document', type, fn, opts }
  let pip = null; // la ventanita interactiva (Document PiP)
  const mirror = (t) => (t.on === 'window' ? pip : pip && pip.document);
  for (const [obj, on] of [[window, 'window'], [document, 'document']]) {
    const add = obj.addEventListener, remove = obj.removeEventListener;
    obj.addEventListener = function (type, fn, opts) {
      if (TYPES.has(type) && fn) { const t = { on, type, fn, opts }; tracked.push(t); if (pip) mirror(t).addEventListener(type, fn, opts); }
      return add.call(this, type, fn, opts);
    };
    obj.removeEventListener = function (type, fn, opts) {
      const i = tracked.findIndex((t) => t.on === on && t.type === type && t.fn === fn);
      if (i >= 0) { const [t] = tracked.splice(i, 1); if (pip) mirror(t).removeEventListener(type, fn, t.opts); }
      return remove.call(this, type, fn, opts);
    };
  }

  const supported = () => ('documentPictureInPicture' in window ? 'doc'
    : document.pictureInPictureEnabled && HTMLCanvasElement.prototype.captureStream ? 'video' : null);
  api.supported = supported;
  const changed = () => {
    document.dispatchEvent(new Event('visibilitychange')); // el motor y el audio vuelven a mirar hidden()
    syncButton();
  };

  // ---- Interactiva: el juego se muda a la ventanita ----
  const mainBody = document.body, mainRoot = document.documentElement;
  const own = {}; // lo que se pisa de document mientras está abierta
  let placeholder = null, rootObs = null, watch = null;
  function patchDocument(doc) {
    const get = Document.prototype.getElementById, qs = Document.prototype.querySelector, qsa = Document.prototype.querySelectorAll;
    own.getElementById = (id) => get.call(document, id) || get.call(doc, id);
    own.querySelector = (sel) => qs.call(document, sel) || qs.call(doc, sel);
    own.querySelectorAll = (sel) => [...qsa.call(document, sel), ...qsa.call(doc, sel)];
    for (const k of ['getElementById', 'querySelector', 'querySelectorAll']) Object.defineProperty(document, k, { value: own[k], configurable: true, writable: true });
    Object.defineProperty(document, 'body', { get: () => doc.body, configurable: true });
  }
  function unpatchDocument() {
    for (const k of ['getElementById', 'querySelector', 'querySelectorAll', 'body']) delete document[k];
  }
  const fitPip = () => {
    if (!pip) return;
    const s = Math.max(0.5, Math.min(pip.innerWidth, pip.innerHeight) / 400);
    pip.document.documentElement.style.setProperty('--stage-scale', String(s));
  };
  function copyRoot() {
    const r = pip && pip.document.documentElement;
    if (!r) return;
    for (const a of [...r.attributes]) if (a.name !== 'style' && !mainRoot.hasAttribute(a.name)) r.removeAttribute(a.name);
    for (const a of [...mainRoot.attributes]) if (a.name !== 'style') r.setAttribute(a.name, a.value);
    r.classList.add('pip');
  }
  async function openDoc() {
    const w = await window.documentPictureInPicture.requestWindow({ width: 400, height: 400 });
    pip = w;
    const d = w.document;
    d.title = document.title;
    for (const n of document.head.querySelectorAll('link[rel="stylesheet"], style')) {
      const c = d.importNode(n, true);
      if (c.tagName === 'LINK') c.href = n.href; // absoluta
      d.head.appendChild(c);
    }
    copyRoot();
    rootObs = new MutationObserver(copyRoot);
    rootObs.observe(mainRoot, { attributes: true });
    fitPip();
    w.addEventListener('resize', fitPip);
    w.setTimeout(fitPip, 60); // algunos navegadores dan el tamaño un instante después de abrirla
    for (const t of tracked) mirror(t).addEventListener(t.type, t.fn, t.opts);
    patchDocument(d);
    for (const n of [...mainBody.childNodes]) if (n.nodeName !== 'SCRIPT') d.body.appendChild(n);
    placeholder = document.createElement('div');
    placeholder.id = 'float-placeholder';
    placeholder.innerHTML = `<p></p><button type="button"></button>`;
    placeholder.querySelector('p').textContent = t('float.playing');
    const back = placeholder.querySelector('button');
    back.textContent = t('float.back');
    back.onclick = () => close();
    mainBody.appendChild(placeholder);
    api.mode = 'doc';
    api.win = () => pip;
    api.timer = () => pip;
    // Al cerrarse (su botón, volver a la pestaña o cerrar la pestaña). Algunos navegadores mandan un pagehide al
    // abrirla sin cerrarla: sólo cuenta si quedó cerrada (y por las dudas se mira cada medio segundo).
    const gone = () => { if (pip === w && w.closed) restoreDoc(); };
    w.addEventListener('pagehide', () => setTimeout(gone, 0));
    watch = setInterval(gone, 500);
    changed();
  }
  function restoreDoc() {
    if (!pip) return;
    const w = pip, d = w.document;
    clearInterval(watch);
    for (const t of tracked) mirror(t).removeEventListener(t.type, t.fn, t.opts);
    pip = null;
    if (rootObs) { rootObs.disconnect(); rootObs = null; }
    unpatchDocument();
    if (placeholder) { placeholder.remove(); placeholder = null; }
    const first = mainBody.querySelector('script');
    for (const n of [...d.body.childNodes]) mainBody.insertBefore(document.adoptNode(n), first);
    api.mode = null; api.win = () => null; api.timer = () => null;
    changed();
  }

  // ---- De video: el canvas como video en vivo ----
  let video = null, stream = null, ticker = null;
  // Reloj en un worker: con la pestaña de fondo, los setTimeout de la página se frenan a 1 por segundo.
  function workerTimer() {
    try {
      const wk = new Worker(new URL('./ui/tickWorker.js', document.baseURI));
      const cbs = new Map();
      let n = 0;
      wk.onmessage = (e) => { const fn = cbs.get(e.data); cbs.delete(e.data); if (fn) fn(); };
      return {
        setTimeout(fn, ms) { const id = ++n; cbs.set(id, fn); wk.postMessage(['set', id, ms || 0]); return id; },
        clearTimeout(id) { cbs.delete(id); wk.postMessage(['clear', id]); },
        stop() { wk.terminate(); cbs.clear(); }
      };
    } catch (e) { return null; }
  }
  async function openVideo() {
    const canvas = document.getElementById('game-canvas');
    stream = canvas.captureStream(30);
    video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.autoplay = true;
    video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0;';
    video.srcObject = stream;
    mainBody.appendChild(video);
    await video.play();
    await video.requestPictureInPicture();
    ticker = workerTimer();
    api.mode = 'video';
    api.timer = () => ticker;
    video.addEventListener('leavepictureinpicture', () => restoreVideo(), { once: true });
    changed();
  }
  function restoreVideo() {
    if (ticker) { ticker.stop(); ticker = null; }
    if (stream) { for (const tr of stream.getTracks()) tr.stop(); stream = null; }
    if (video) { video.remove(); video = null; }
    api.mode = null; api.timer = () => null;
    changed();
  }

  function close() {
    if (api.mode === 'doc' && pip) pip.close();
    else if (api.mode === 'video' && document.pictureInPictureElement) document.exitPictureInPicture().catch(() => restoreVideo());
  }
  async function open(force) {
    const how = force || supported();
    try {
      if (how === 'doc') await openDoc();
      else if (how === 'video') await openVideo();
    } catch (e) {
      console.warn('[float] no se pudo abrir', e);
      if (pip) restoreDoc(); else if (video) restoreVideo();
    }
  }
  api.toggle = () => (api.mode ? close() : open());
  api.open = open; api.close = close; // (pruebas: open('video') fuerza la de video)

  // ---- El botón (Ajustes) ----
  const t = (k) => (window.I18n ? window.I18n.t(k) : k);
  let btn = null;
  function syncButton() {
    if (!btn) return;
    btn.dataset.i18n = api.mode ? 'float.back' : 'float.open';
    btn.dataset.i18nTitle = api.mode ? 'float.backTitle' : supported() === 'doc' ? 'float.titleDoc' : 'float.titleVideo';
    btn.textContent = t(btn.dataset.i18n);
    btn.title = t(btn.dataset.i18nTitle);
  }
  function mount() {
    btn = mainBody.querySelector('#btn-float');
    const row = mainBody.querySelector('.float-set');
    if (!btn || !row) return;
    if (!supported()) { row.remove(); btn = null; return; }
    row.hidden = false;
    btn.onclick = () => api.toggle();
    syncButton();
    if (window.I18n) window.I18n.onChange(() => { syncButton(); if (placeholder) { placeholder.querySelector('p').textContent = t('float.playing'); placeholder.querySelector('button').textContent = t('float.back'); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
