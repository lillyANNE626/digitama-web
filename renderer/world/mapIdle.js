// El fondo en reposo (v1.22.2): viento en los árboles, reflejos en el agua y sombras de nubes en los mapas al aire libre
// (el Nexo Digital tiene lo suyo: world/nexusAmbience.js).
//
// Dónde está cada cosa lo dice world/mapIdleSpots.js (generado: tools/art/idle-spots.py). Todo sale del propio dibujo y del
// `now` del render, sin loop ni frames extra: los pasos son de 1 px del mapa y se ven parejos a los ~8 fps del reposo.
// Se dibuja encima del fondo y antes del tinte (de noche se oscurece igual). Con movimiento reducido, nada.
(function () {
  const SPOTS = { home: 'farm', data_forest: 'forest', data_forest_river: 'river', frontier_farm: 'meadow' };
  // Ráfaga: cruza el mapa de izquierda a derecha y cada copa se mece cuando le llega. bend: px que se corre la punta.
  const WIND = { periodMs: 6800, msPerPx: 6, stepMs: 250, bend: [1, 2, 1, 0, -1, -1, 0, 1, 1, 0, -1, 0] };
  const GLINT = { stepMs: 250, len: [2, 4, 6, 8, 8, 6, 4, 2] };
  const CLOUD = { w: 190, h: 84, speed: 7, alpha: 0.13, gap: 330 };

  const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const crowns = new WeakMap(); // fondo → [canvas | null]: cada copa recortada

  // La copa: en cada fila, lo que hay entre su primer y su último píxel de contorno (verde oscuro).
  function cut(bg, [x, y, w, h]) {
    try {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bg, x, y, w, h, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h), p = d.data;
      const leaf = (i) => p[i + 1] > p[i] + 12 && p[i + 1] > p[i + 2] && p[i + 1] < 150;
      for (let r = 0; r < h; r++) {
        let a = w, b = -1;
        for (let q = 0; q < w; q++) if (leaf((r * w + q) * 4)) { if (q < a) a = q; b = q; }
        for (let q = 0; q < w; q++) if (q < a || q > b) p[(r * w + q) * 4 + 3] = 0;
      }
      g.putImageData(d, 0, 0);
      return c;
    } catch { return null; } // sin acceso a los píxeles: ese árbol queda quieto
  }

  let cloud = null;
  function cloudShape() {
    if (cloud) return cloud;
    cloud = document.createElement('canvas');
    cloud.width = CLOUD.w; cloud.height = CLOUD.h;
    const g = cloud.getContext('2d');
    g.fillStyle = '#10244a';
    const puffs = [[48, 48, 44, 22], [92, 34, 46, 27], [138, 46, 46, 22], [96, 58, 70, 20]];
    for (let y = 0; y < CLOUD.h; y += 2) for (let x = 0; x < CLOUD.w; x += 2) { // borde en escalones, como el arte
      if (puffs.some(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1)) g.fillRect(x, y, 2, 2);
    }
    return cloud;
  }

  function draw(ctx, map, bg, now, view, light) {
    const spots = window.MAP_IDLE_SPOTS && window.MAP_IDLE_SPOTS[SPOTS[map.id]];
    if (!spots || !bg || (window.NexusAmbience && window.NexusAmbience.reduced())) return;
    const { camX, camY, scale: s } = view, vw = view.width / s, vh = view.height / s;
    const seen = (x, y, w, h) => x < camX + vw && x + w > camX && y < camY + vh && y + h > camY;

    const color = map.waterColors ? map.waterColors[1] : '#90e0f8';
    ctx.save();
    ctx.fillStyle = color;
    spots.glints.forEach(([x, y], i) => {
      if (!seen(x - 9, y, 18, 3)) return;
      const step = Math.floor((now + hash(i) * 9000) % (4200 + 3800 * hash(i + 50)) / GLINT.stepMs), len = GLINT.len[step];
      if (!len) return;
      const x0 = x - 4 + (step >> 1) - len / 2;
      ctx.globalAlpha = 0.85;
      ctx.fillRect((x0 - camX) * s, (y - camY) * s, len * s, s);
      if (len > 4) { ctx.globalAlpha = 0.5; ctx.fillRect((x0 + 3 - camX) * s, (y + 2 - camY) * s, (len - 4) * s, s); }
    });
    ctx.globalAlpha = 1;

    let list = crowns.get(bg);
    if (!list) crowns.set(bg, (list = spots.sway.map((r) => cut(bg, r))));
    spots.sway.forEach(([x, y, w, h], i) => {
      const c = list[i];
      if (!c || !seen(x - 2, y, w + 4, h)) return;
      const t = now - x * WIND.msPerPx - hash(i) * 500, step = Math.floor((((t % WIND.periodMs) + WIND.periodMs) % WIND.periodMs) / WIND.stepMs);
      const bend = WIND.bend[step] || 0;
      if (!bend) return;
      // La punta se corre todo; el medio, la mitad; el pie, nada.
      const top = Math.round(h * 0.34), mid = Math.round(h * 0.3), half = Math.trunc(bend / 2);
      if (half) ctx.drawImage(c, 0, top, w, mid, (x + half - camX) * s, (y + top - camY) * s, w * s, mid * s);
      ctx.drawImage(c, 0, 0, w, top, (x + bend - camX) * s, (y - camY) * s, w * s, top * s);
    });

    // Nubes: dos o tres sombras que cruzan despacio. De noche casi no se notan.
    const span = map.width + CLOUD.w, n = Math.ceil(span / CLOUD.gap), loop = n * CLOUD.gap;
    ctx.globalAlpha = CLOUD.alpha * (1 - 0.8 * (light ? Math.min(1, light.night) : 0));
    for (let i = 0; i < n; i++) {
      const x = Math.floor((now / 1000) * CLOUD.speed + i * CLOUD.gap) % loop - CLOUD.w, y = Math.round(hash(i + 7) * (map.height - CLOUD.h));
      if (seen(x, y, CLOUD.w, CLOUD.h)) ctx.drawImage(cloudShape(), (x - camX) * s, (y - camY) * s, CLOUD.w * s, CLOUD.h * s);
    }
    ctx.restore();
  }

  window.MapIdle = { draw };
})();
