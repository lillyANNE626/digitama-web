// Ambiente del Nexo Digital (v1.22): lo que late en el fondo, sin animar el fondo.
//
// Cada luz es el propio dibujo: se recorta del fondo una sola vez, dejando sólo sus píxeles de color (mint, el violeta de
// los cristales, los leds de los servidores), y se suma encima con un brillo que va y viene. Así siempre queda alineada
// píxel a píxel y no hay resplandores ajenos al arte. Más unos pocos cuadraditos: datos que suben de los cristales, un
// pulso que corre por las líneas del piso y datos flotando en el vacío.
//
// Sólo se llama mientras se mira el lugar (screens/farmScreen.js). Con movimiento reducido no se dibuja nada de esto.
(function () {
  const TESTS = {
    mint: (r, g, b) => g > 120 && g - r > 60 && g - b > -30,
    violet: (r, g, b) => r - g > 25 && b - g > 50 && r > 120,
    led: (r, g, b) => (g > 120 && g - r > 60) || (r > 170 && g < 100 && b < 100),
    cyan: (r, g, b) => g > 170 && b > 170 && r < 200,
    circuit: (r, g, b) => b > 140 && r < 120 && g > 60 && b > g,
    gem: (r, g, b) => Math.max(r, g, b) > 140 && Math.max(r, g, b) - Math.min(r, g, b) > 85
  };
  const cache = new WeakMap(); // fondo → { clave del rectángulo → canvas con sólo sus píxeles de luz }

  const reducedQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(reducedQuery && reducedQuery.matches);

  function glowOf(bg, k, rect, test) {
    let m = cache.get(bg);
    if (!m) cache.set(bg, (m = {}));
    const key = test + rect.join();
    if (key in m) return m[key];
    m[key] = null;
    try {
      const [x, y, w, h] = rect.map((n) => n * k), c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bg, x, y, w, h, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h), p = d.data;
      for (let i = 0; i < p.length; i += 4) if (!TESTS[test](p[i], p[i + 1], p[i + 2])) p[i + 3] = 0;
      g.putImageData(d, 0, 0);
      m[key] = c;
    } catch { /* sin acceso a los píxeles: esa luz queda quieta */ }
    return m[key];
  }

  // (v1.22.2) El vacío: sólo las líneas de sus hexágonos y sus circuitos (lo que tiene fondo oscuro a los dos lados), y unos
  // lugares libres por donde suben datos.
  const voids = new WeakMap();
  function voidOf(bg, k) {
    if (voids.has(bg)) return voids.get(bg);
    let v = null;
    try {
      const w = bg.width, h = bg.height, c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bg, 0, 0);
      const d = g.getImageData(0, 0, w, h), p = d.data, dark = new Uint8Array(w * h), free = [];
      for (let i = 0; i < dark.length; i++) dark[i] = p[i * 4] < 45 && p[i * 4 + 1] < 35 && p[i * 4 + 2] > 45 && p[i * 4 + 2] < 130 ? 1 : 0;
      const at = (x, y) => x < 0 || y < 0 || x >= w || y >= h || dark[y * w + x];
      const R = 4 * k;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (dark[i] || !((at(x - R, y) && at(x + R, y)) || (at(x, y - R) && at(x, y + R)))) p[i * 4 + 3] = 0;
        else { p[i * 4] = 70; p[i * 4 + 1] = 250; p[i * 4 + 2] = 255; } // el pulso es cian: las líneas ya son casi blancas
      }
      g.putImageData(d, 0, 0);
      for (let n = 0; n < 900 && free.length < 26; n++) {
        const x = Math.floor(hash(n) * w), y = Math.floor(hash(n + 0.5) * h);
        let ok = true;
        for (let q = 0; q <= 34 && ok; q += 2) ok = !!at(x, y - q * k);
        if (ok) free.push([x / k, y / k]);
      }
      v = { mask: c, free };
    } catch { /* sin acceso a los píxeles: el vacío queda quieto */ }
    voids.set(bg, v);
    return v;
  }

  const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const wave = (now, ms, phase) => 0.5 + 0.5 * Math.sin((now / ms + phase) * Math.PI * 2);

  // Lo que se agregó al arte (los escalones): parte del fondo, se tiñe con él.
  const imgs = {};
  function load(map, loadImage, base, done) {
    const src = map.overlay && map.overlay.src;
    if (!src || src in imgs || !loadImage) return;
    imgs[src] = null;
    loadImage(new URL(`../assets/${src}`, base).href).then((i) => { imgs[src] = i; if (done) done(); }).catch(() => { delete imgs[src]; });
  }
  function drawOverlay(ctx, map, view) {
    const o = map.overlay, img = o && imgs[o.src];
    if (!img) return;
    const k = view.scale / map.imageScale;
    for (const p of o.parts) ctx.drawImage(img, p.sx, p.sy, p.w, p.h, Math.round((p.x - view.camX) * view.scale), Math.round((p.y - view.camY) * view.scale), p.w * k, p.h * k);
  }

  // power: 0 … 1, cuánto está encendido el núcleo (el mouse encima, en uso, una transformación).
  function draw(ctx, map, bg, now, view, power) {
    const F = map.fx;
    if (!F || reduced()) return;
    const s = view.scale, k = map.imageScale || 1;
    const sx = (x) => Math.round((x - view.camX) * s), sy = (y) => Math.round((y - view.camY) * s);
    const seen = (x, y, w, h) => sx(x) < view.width && sy(y) < view.height && sx(x + w) > 0 && sy(y + h) > 0;
    const light = (rect, test, alpha) => {
      if (alpha <= 0.02 || !seen(...rect)) return;
      const c = glowOf(bg, k, rect, test);
      if (!c) return;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(c, sx(rect[0]), sy(rect[1]), rect[2] * s, rect[3] * s);
    };
    const dot = (x, y, px, color, alpha) => { if (alpha > 0.02 && seen(x, y, 2, 2)) { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillRect(sx(x), sy(y), px, px); } };
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    F.mint.forEach((r, i) => light(r, 'mint', 0.6 * wave(now, 4200, hash(i))));
    F.servers.forEach((r, i) => light(r, 'led', hash(Math.floor(now / 450 + hash(i) * 9) * 7 + i) > 0.5 ? 0.7 : 0));
    // Un árbol destella cada tanto, un momento.
    F.trees.forEach((r, i) => { const t = (now / 5000 + hash(i + 40)) % 1; light(r, 'mint', t < 0.3 ? 0.8 * Math.sin((t / 0.3) * Math.PI) : 0); });
    F.crystals.forEach((r, i) => light(r, 'violet', 0.55 * wave(now, 4600, hash(i + 80))));
    // (v1.22.2) Las gemas del núcleo se encienden por turnos; los circuitos del vacío laten.
    F.gems.forEach((r, i) => { const t = (now / 1100 - i + 4000) % 4; light(r, 'gem', 0.9 * power + (t < 1.4 ? 0.8 * Math.sin((t / 1.4) * Math.PI) : 0)); });
    F.circuits.forEach((r, i) => light(r, 'circuit', 0.75 * wave(now, 3800, hash(i + 30))));
    // Un pulso sale del núcleo cada tanto y recorre los hexágonos hacia afuera.
    const V = voidOf(bg, k), c0 = map.core.center;
    if (V) {
      const R = ((now / 6500) % 1) * 580 + 100; // el más chico de los cuatro anillos no baja de 0
      for (let n = 0; n < 4; n++) {
        const r = R - n * 22;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath();
        ctx.ellipse(sx(c0.x), sy(c0.y), r * s, r * 0.75 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(sx(c0.x), sy(c0.y), (r - 22) * s, (r - 22) * 0.75 * s, 0, 0, Math.PI * 2);
        ctx.clip('evenodd');
        ctx.globalAlpha = [0.95, 0.65, 0.4, 0.2][n];
        ctx.drawImage(V.mask, view.camX * k, view.camY * k, (view.width / s) * k, (view.height / s) * k, 0, 0, view.width, view.height);
        ctx.restore();
      }
    }
    F.core.forEach((r, i) => light(r, 'mint', 0.12 + 0.18 * wave(now, 4200, i * 0.5) + 0.5 * power));
    light(F.screen, 'cyan', 0.1 + 0.2 * wave(now, 2600, 0) + 0.4 * power);
    ctx.globalCompositeOperation = 'source-over';
    F.crystals.forEach(([x, y, w], i) => {
      for (let n = 0; n < 2; n++) {
        const t = (now / 4800 + hash(i * 5 + n)) % 1;
        dot(x + 4 + (w - 8) * hash(i * 9 + n + Math.floor(now / 4800 + hash(i * 5 + n))), y + 6 - 20 * t, s, n ? '#f3d9ff' : '#c78bff', 0.8 * Math.sin(t * Math.PI));
      }
    });
    F.lines.forEach(([a, b], i) => {
      const t = ((now / 7000 + hash(i + 20)) % 1) / 0.25;
      for (let n = 0; n < 4 && t <= 1.1; n++) {
        const u = t - n * 0.03;
        if (u >= 0 && u <= 1) dot(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, s, '#5ff0ff', 0.9 - n * 0.22);
      }
    });
    // (v1.22.2) Datos que suben por el vacío, con su estela.
    if (V) V.free.forEach(([x, y], i) => {
      const t = (now / (3200 + 2600 * hash(i + 5)) + hash(i + 9)) % 1;
      for (let n = 0; n < 4; n++) dot(x, y - Math.round(30 * t) + n * 3, n > 1 ? s : s * 2, i % 3 ? '#4fb4ff' : '#5ff0d0', Math.sin(t * Math.PI) * (0.9 - n * 0.22));
    });
    F.motes.forEach(([x, y], i) => {
      const p = hash(i + 60), px = x + 7 * Math.sin(now / 5200 + p * 9), py = y + 5 * Math.cos(now / 4300 + p * 7);
      dot(px, py, s * (p > 0.5 ? 2 : 1), p > 0.5 ? '#3aa0ff' : '#7ff6ff', 0.25 + 0.45 * wave(now, 5000, p));
    });
    ctx.restore();
  }

  window.NexusAmbience = { load, draw, drawOverlay, reduced };
})();
