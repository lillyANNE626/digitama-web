// Ambiente del Nexo Digital (v1.22): lo que late en el fondo, sin animar el fondo.
//
// (v1.22.3) Cada luz es un objeto entero del propio dibujo, con un halo suave, ya recortado en una hoja
// (sprites/world/nexus_lights.png, tools/art/nexus-lights.py) que se suma encima: alineada píxel a píxel y sin leer ni
// enmascarar nada acá. Las mueve un solo pulso, que sale del núcleo y cruza todo el lugar: cada luz sube cuando le llega y
// las líneas del vacío se encienden a su paso (nexus_lines.png). Todo es función continua del `now`.
//
// Sólo se llama mientras se mira el lugar (screens/farmScreen.js). Con movimiento reducido no se dibuja nada de esto.
(function () {
  const reducedQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(reducedQuery && reducedQuery.matches);
  const FPS = 30;

  // El pulso, en px del mapa: nace y muere fuera de alcance, así el ciclo cierra sin salto. flat: aplastado como el piso.
  const PULSE = { ms: 7500, from: -170, to: 760, wide: 85, flat: 0.75 };
  // Cada tipo: cuánto brilla siempre, cuánto respira y cuánto suma el pulso.
  const LIGHT = {
    lamp: [0.12, 0.2, 0.6], strip: [0.1, 0.25, 0.65], tree: [0.1, 0.25, 0.65], crystal: [0.15, 0.4, 0.4], circuit: [0.08, 0.3, 0.62],
    led: [0.1, 0.7, 0.2], core: [0.2, 0.25, 0.55], gem: [0, 0, 0.35]
  };

  const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const wave = (now, ms, phase) => 0.5 + 0.5 * Math.sin((now / ms + phase) * Math.PI * 2);
  const bell = (d) => Math.exp(-d * d);

  // Las hojas de luces y lo que se agregó al arte (los escalones: parte del fondo, se tiñen con él).
  const imgs = {};
  function load(map, loadImage, base, done) {
    if (!map.fx || !loadImage) return;
    const L = window.NEXUS_LIGHTS;
    for (const src of [map.overlay && map.overlay.src, L && L.sheet, L && L.lines]) {
      if (!src || src in imgs) continue;
      imgs[src] = null;
      loadImage(new URL(`../assets/${src}`, base).href).then((i) => { imgs[src] = i; if (done) done(); }).catch(() => { delete imgs[src]; });
    }
  }
  function drawOverlay(ctx, map, view) {
    const o = map.overlay, img = o && imgs[o.src];
    if (!img) return;
    const k = view.scale / map.imageScale;
    for (const p of o.parts) ctx.drawImage(img, p.sx, p.sy, p.w, p.h, Math.round((p.x - view.camX) * view.scale), Math.round((p.y - view.camY) * view.scale), p.w * k, p.h * k);
  }

  // Las líneas del vacío que toca el pulso: un anillo con bordes que se pierden, recortado por la máscara. Se arma en un
  // canvas del tamaño de la vista, reutilizado.
  let layer = null;
  function drawRing(ctx, img, map, view, k, R) {
    const { width: W, height: H, scale: s } = view, c = map.core.center, r1 = R + PULSE.wide * 1.7, r0 = Math.max(0, R - PULSE.wide * 1.7);
    if (r1 < 60) return; // todavía debajo de la plaza
    const cx = (c.x - view.camX) * s, cy = (c.y - view.camY) * s;
    // Ninguna esquina de la vista alcanza el borde de adentro: ya pasó.
    if (Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy) / PULSE.flat) < r0 * s) return;
    if (!layer) layer = document.createElement('canvas');
    if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
    const g = layer.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'copy';
    g.drawImage(img, view.camX * k, view.camY * k, (W / s) * k, (H / s) * k, 0, 0, W, H);
    g.globalCompositeOperation = 'destination-in';
    g.setTransform(1, 0, 0, PULSE.flat, cx, cy);
    const grad = g.createRadialGradient(0, 0, r0 * s, 0, 0, r1 * s);
    for (let i = 0; i <= 10; i++) { const r = r0 + (r1 - r0) * i / 10, edge = i === 10 || (i === 0 && r0 > 0); grad.addColorStop(i / 10, `rgba(0,0,0,${edge ? 0 : bell((r - R) / (PULSE.wide * 0.8)).toFixed(3)})`); }
    g.fillStyle = grad;
    g.fillRect(-cx, -cy / PULSE.flat, W, H / PULSE.flat);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(layer, 0, 0, W, H);
  }

  // power: 0 … 1, cuánto está encendido el núcleo (el mouse encima, en uso, una transformación).
  function draw(ctx, map, now, view, power) {
    const F = map.fx, L = window.NEXUS_LIGHTS, sheet = L && imgs[L.sheet], lines = L && imgs[L.lines];
    if (!F || !sheet || reduced()) return;
    const s = view.scale, k = map.imageScale || 1, q = s / k;
    const sx = (x) => Math.round((x - view.camX) * s), sy = (y) => Math.round((y - view.camY) * s);
    const dot = (x, y, px, color, alpha) => {
      const X = sx(x), Y = sy(y);
      if (alpha < 0.02 || X < -px || Y < -px || X > view.width || Y > view.height) return;
      ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillRect(X, Y, px, px);
    };
    const R = PULSE.from + (PULSE.to - PULSE.from) * ((now / PULSE.ms) % 1);
    ctx.save();
    if (lines) drawRing(ctx, lines, map, view, k, R);

    ctx.globalCompositeOperation = 'lighter';
    let gem = 0;
    for (let i = 0; i < L.items.length; i++) {
      const [kind, ax, ay, w, h, x, y, far] = L.items[i];
      // Las gemas, por turnos, cada una fundida con la que sigue.
      const turn = kind === 'gem' ? wave(now, 5600, gem++ / 4) : 0;
      const X = sx(x / k), Y = sy(y / k);
      if (X >= view.width || Y >= view.height || X + w * q <= 0 || Y + h * q <= 0) continue;
      const [base, breath, pulse] = LIGHT[kind];
      let a = base + breath * wave(now, 3600 + 2600 * hash(i), hash(i + 30)) + pulse * bell((far / k - R) / PULSE.wide) + 0.6 * turn * turn;
      if (kind === 'core' || kind === 'gem') a += 0.6 * power;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(sheet, ax, ay, w, h, X, Y, w * q, h * q);
    }

    ctx.globalCompositeOperation = 'source-over';
    // Chispas de los cristales.
    F.crystals.forEach(([x, y, w], i) => {
      for (let n = 0; n < 2; n++) {
        const u = now / 4800 + hash(i * 5 + n), t = u % 1;
        dot(x + 4 + (w - 8) * hash(i * 9 + n + Math.floor(u)), y + 6 - 20 * t, s, n ? '#f3d9ff' : '#c78bff', 0.8 * Math.sin(t * Math.PI));
      }
    });
    // Datos por las líneas del piso.
    F.lines.forEach(([a, b], i) => {
      const t = ((now / 7000 + hash(i + 20)) % 1) / 0.3;
      for (let n = 0; n < 6; n++) {
        const u = t - n * 0.02;
        if (u > 0 && u < 1) dot(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, s, '#5ff0ff', Math.sin(u * Math.PI) * (0.9 - n * 0.15));
      }
    });
    // Datos que suben por el vacío, con su estela, y otros a la deriva.
    L.free.forEach(([x, y], i) => {
      const t = (now / (3600 + 2600 * hash(i + 5)) + hash(i + 9)) % 1, up = Math.sin(t * Math.PI);
      for (let n = 0; n < 4; n++) dot(x / k, y / k - 30 * t + n * 3, n > 1 ? s : s * 2, i % 3 ? '#4fb4ff' : '#5ff0d0', up * (0.9 - n * 0.22));
    });
    F.motes.forEach(([x, y], i) => {
      const p = hash(i + 60);
      dot(x + 7 * Math.sin(now / 5200 + p * 9), y + 5 * Math.cos(now / 4300 + p * 7), s * (p > 0.5 ? 2 : 1), p > 0.5 ? '#3aa0ff' : '#7ff6ff', 0.25 + 0.45 * wave(now, 5000, p));
    });
    ctx.restore();
  }

  window.NexusAmbience = { load, draw, drawOverlay, reduced, fps: (map) => (map.fx && !reduced() ? FPS : 0) };
})();
