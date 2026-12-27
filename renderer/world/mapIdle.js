// El fondo en reposo (v1.22.2): viento en los árboles, reflejos en el agua y sombras de nubes en los mapas al aire libre
// (el Nexo Digital tiene lo suyo: world/nexusAmbience.js).
//
// Dónde está cada cosa lo dice world/mapIdleSpots.js y las copas vienen recortadas en una hoja (tools/art/idle-spots.py).
// (v1.22.3) Todo es función continua del `now` del render y se mueve de a un píxel de pantalla. No se leen píxeles ni se
// arman máscaras acá: sólo drawImage de una hoja, de lo que está a la vista.
// Se dibuja encima del fondo y antes del tinte (de noche se oscurece igual). Con movimiento reducido, nada.
(function () {
  const SPOTS = { home: 'farm', data_forest: 'forest', data_forest_river: 'river', frontier_farm: 'meadow' };
  const CROWNS = 'sprites/world/idle_crowns.png';
  // Brisa constante y suave, más una ráfaga que cruza el mapa. px: cuánto se corre la punta, en px del mapa. La copa va en
  // tiras: la de arriba se corre todo y la de abajo casi nada.
  const WIND = { px: 1.1, swayMs: 2600, gustMs: 9000, gustPx: 900, strips: 5 };
  const GLINT = { lifeMs: 2600, len: 8, drift: 6 };
  const CLOUD = { w: 200, h: 92, speed: 7, alpha: 0.05, gap: 330 };
  const FPS = 20;

  const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const spotsOf = (map) => (window.MAP_IDLE_SPOTS && window.MAP_IDLE_SPOTS[SPOTS[map.id]]) || null;
  const reduced = () => !!(window.NexusAmbience && window.NexusAmbience.reduced());

  let crowns = null, asked = false;
  function load(map, loadImage, base) {
    if (asked || !loadImage || !spotsOf(map)) return;
    asked = true;
    loadImage(new URL(`../assets/${CROWNS}`, base).href).then((i) => { crowns = i; }).catch(() => { asked = false; });
  }

  // Tres siluetas, una dentro de otra: el borde de la sombra se va perdiendo.
  let cloud = null;
  function cloudShape() {
    if (cloud) return cloud;
    cloud = document.createElement('canvas');
    cloud.width = CLOUD.w; cloud.height = CLOUD.h;
    const g = cloud.getContext('2d');
    g.fillStyle = '#10244a';
    for (const k of [0, 4, 8]) {
      g.beginPath();
      for (const [cx, cy, rx, ry] of [[52, 52, 48, 26], [96, 38, 50, 32], [144, 50, 50, 26], [100, 62, 76, 25]]) { g.moveTo(cx + rx - k, cy); g.ellipse(cx, cy, rx - k, ry - k, 0, 0, Math.PI * 2); }
      g.fill();
    }
    return cloud;
  }

  // Cuántos cuadros por segundo pide el lugar para verse fluido (0: nada que mover).
  function fps(map) { return spotsOf(map) && !reduced() ? FPS : 0; }

  function draw(ctx, map, now, view, light) {
    const spots = spotsOf(map);
    if (!spots || reduced()) return;
    const { camX, camY, scale: s } = view, vw = view.width / s, vh = view.height / s;
    const seen = (x, y, w, h) => x < camX + vw && x + w > camX && y < camY + vh && y + h > camY;
    const px = (v) => Math.round(v * s);

    ctx.save();
    // Reflejos: nacen, se estiran mientras derivan y se apagan.
    ctx.fillStyle = map.waterColors ? map.waterColors[1] : '#90e0f8';
    spots.glints.forEach(([x, y], i) => {
      if (!seen(x - 9, y, 18, 3)) return;
      const k = ((now + hash(i) * 9000) % (4600 + 3800 * hash(i + 50))) / GLINT.lifeMs;
      if (k >= 1) return;
      const up = Math.sin(k * Math.PI), len = GLINT.len * up, x0 = x + GLINT.drift * (k - 0.5) - len / 2;
      if (px(len) < 1) return;
      ctx.globalAlpha = 0.85 * up;
      ctx.fillRect(px(x0 - camX), px(y - camY), px(len), s);
      if (len > 4) { ctx.globalAlpha = 0.45 * up; ctx.fillRect(px(x0 + 3 - camX), px(y + 2 - camY), px(len - 4), s); }
    });

    if (crowns) {
      ctx.globalAlpha = 1;
      for (const [x, y, w, h, ax, ay] of spots.sway) {
        if (!seen(x - 2, y, w + 4, h)) continue;
        const gust = Math.max(0, Math.sin((now / WIND.gustMs - x / WIND.gustPx) * Math.PI * 2));
        const bend = WIND.px * Math.sin((now / WIND.swayMs - x / 260 - y / 700) * Math.PI * 2) * (0.4 + 0.6 * gust * gust);
        const band = h * 0.7 / WIND.strips;
        for (let n = 0; n < WIND.strips; n++) {
          const dx = px(bend * (1 - n / WIND.strips));
          if (!dx) break; // de acá para abajo está quieta: ya la dibujó el fondo
          const a = Math.round(n * band), b = Math.round((n + 1) * band);
          ctx.drawImage(crowns, ax, ay + a, w, b - a, px(x - camX) + dx, px(y + a - camY), w * s, (b - a) * s);
        }
      }
    }

    // Nubes: dos o tres sombras que cruzan despacio. De noche casi no se notan.
    const span = map.width + CLOUD.w, n = Math.ceil(span / CLOUD.gap), loop = n * CLOUD.gap;
    ctx.globalAlpha = CLOUD.alpha * (1 - 0.8 * (light ? Math.min(1, light.night) : 0));
    for (let i = 0; i < n; i++) {
      const x = ((now / 1000) * CLOUD.speed + i * CLOUD.gap) % loop - CLOUD.w, y = Math.round(hash(i + 7) * (map.height - CLOUD.h));
      if (seen(x, y, CLOUD.w, CLOUD.h)) ctx.drawImage(cloudShape(), px(x - camX), px(y - camY), CLOUD.w * s, CLOUD.h * s);
    }
    ctx.restore();
  }

  window.MapIdle = { load, draw, fps };
})();
