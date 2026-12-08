// Terminales digitales (v1.17, Digital Horizons): la puerta a cada destino del mundo.
//
// En la granja hay un lugar fijo para cada destino (FARM_MAP.terminals). Su terminal no existe hasta que el hito
// se desbloquea (core/horizons.js); la primera vez se materializa con los efectos de Little Discoveries, un poco
// más grandes: una anomalía que titila, los fragmentos que se juntan, la silueta de abajo hacia arriba, un destello
// y la terminal ya está. Desde ahí queda para siempre: no se agarra, no se arrastra, no va a la canasta ni se rompe.
// Las mascotas pueden ir a mirarla (un lugar más del cerebro: brain.setTerminals), pero nunca viajan solas.
// En el Bosque de Datos hay una sola, la de vuelta a casa (DATA_FOREST_MAP.terminals, area 'home').
//
// Acá sólo se dibuja y se calcula dónde está cada una; qué pasa al tocarla lo decide screens/farmScreen.js.
(function () {
  // Hoja: 6 frames de 32×48 en una fila (assets/sprites/world/digital_terminal.png). La base (el disco) está en
  // las filas 30–38; el anclaje es el centro del disco sobre el suelo. BOX: lo opaco (x0, y0, x1, y1) del frame.
  const SHEET = { src: 'sprites/world/digital_terminal.png', w: 32, h: 48, frames: 6, fps: 6, anchor: [16, 36], box: [8, 9, 25, 39] };
  // (v1.20.1) Dormida: la misma hoja con su luz cian apagada hacia un verde azulado (DORMANT.k de la luz original; el
  // poste y la forma no cambian), late despacio (fps) y deja ver un poco de su luz (pulse). Se enciende (glow 0 … 1, lo
  // decide la granja) al pasarle el mouse, cuando una mascota va a viajar por ella y al usarla. Sin partículas nuevas.
  const DORMANT = { k: 0.5, tint: [34, 92, 96], fps: 3, pulse: [0.08, 0.2], pulseMs: 4200 };
  // La primera vez: anomalía (sola) y después la materialización (world/farmDiscovery.js, tipo 'materialize').
  const SHOW = { anomalyMs: 2200, fxMs: 2800, reveal: 0.66, fadeMs: 160 };
  // Al tocarla: margen extra (px del mapa) alrededor de lo opaco; con el dedo, un poco más.
  const HIT_PAD = 3;
  // Lugares de las mascotas para mirarla: a los costados, un poco adelante.
  const SPOTS = [[-20, 6], [20, 6]];

  let img = null, dim = null, loading = null;
  // La hoja dormida, una sola vez (sin acceso a los píxeles: null, y se dibuja la de siempre más tenue).
  function dormantSheet(i) {
    try {
      const c = document.createElement('canvas');
      c.width = i.width; c.height = i.height;
      const g = c.getContext('2d');
      g.drawImage(i, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height), px = d.data, k = DORMANT.k, [tr, tg, tb] = DORMANT.tint;
      for (let j = 0; j < px.length; j += 4) {
        const r = px[j], gg = px[j + 1], b = px[j + 2];
        if (!px[j + 3] || Math.max(r, gg, b) <= 110 || !(gg > r + 25 || (r > 170 && gg > 200))) continue; // sólo la luz
        px[j] = r * k + tr * (1 - k); px[j + 1] = gg * k + tg * (1 - k); px[j + 2] = b * k + tb * (1 - k);
        if (px[j + 3] < 255) px[j + 3] *= 0.85;
      }
      g.putImageData(d, 0, 0);
      return c;
    } catch (e) { return null; }
  }
  function load(loadImage, base) {
    if (img || loading || !loadImage) return loading;
    loading = loadImage(new URL(`../assets/${SHEET.src}`, base).href).then((i) => {
      img = i;
      dim = dormantSheet(i);
      if (window.FarmDiscovery && window.FarmDiscovery.registerSprite) {
        window.FarmDiscovery.registerSprite('terminal', { img: i, w: SHEET.w, h: SHEET.h, sx: 0, sy: 0, anchor: SHEET.anchor });
      }
      return i;
    }).catch(() => null);
    return loading;
  }

  const hash = (n) => { const s = Math.sin(n * 91.3 + 17.1) * 43758.5453; return s - Math.floor(s); };

  // Terminal como elemento ordenado con las mascotas ({ y, draw }). t: { area, x, y, appear?: { reveal, until } }.
  // Cada una con su desfase, así dos en pantalla no laten iguales. (v1.20.1) glow: cuánto está encendida (0: dormida;
  // 1: la hoja de siempre). La que se materializa, encendida.
  function item(t, now, view, glow) {
    if (!img) return null;
    const s = view.scale, sx = (t.x - view.camX) * s, sy = (t.y - view.camY) * s;
    if (sx < -SHEET.w * s || sy < -10 || sx > view.width + SHEET.w * s || sy > view.height + SHEET.h * s) return null;
    let alpha = 1;
    if (t.appear) {
      if (now < t.appear.reveal) return null;
      alpha = Math.min(1, (now - t.appear.reveal) / SHOW.fadeMs);
    }
    const lit = t.appear ? 1 : Math.max(0, Math.min(1, glow || 0));
    const pulse = DORMANT.pulse[0] + (DORMANT.pulse[1] - DORMANT.pulse[0]) * (0.5 + 0.5 * Math.sin((now / DORMANT.pulseMs + hash(t.x + t.y)) * Math.PI * 2));
    const on = Math.max(lit, pulse), fps = DORMANT.fps + (SHEET.fps - DORMANT.fps) * lit;
    const frame = Math.floor(now / (1000 / fps) + hash(t.x + t.y) * SHEET.frames) % SHEET.frames;
    const dx = Math.round((t.x - SHEET.anchor[0] - view.camX) * s), dy = Math.round((t.y - SHEET.anchor[1] - view.camY) * s);
    return { y: t.y, terminal: t, glow: lit, draw: (ctx) => {
      ctx.save();
      if (dim && on < 1) { // la dormida debajo, la luz encima con lo que tenga encendido
        ctx.globalAlpha = alpha;
        ctx.drawImage(dim, frame * SHEET.w, 0, SHEET.w, SHEET.h, dx, dy, SHEET.w * s, SHEET.h * s);
      }
      ctx.globalAlpha = alpha * (dim ? on : 0.55 + 0.45 * on);
      ctx.drawImage(img, frame * SHEET.w, 0, SHEET.w, SHEET.h, dx, dy, SHEET.w * s, SHEET.h * s);
      ctx.restore();
    } };
  }

  // La anomalía previa (antes de que empiece la reconstrucción): la de Little Discoveries, en el lugar de la
  // terminal, con un segundo corte más arriba (es más alta). k: 0..1 del tramo.
  function anomalyItem(t, now, view, k) {
    const D = window.FarmDiscovery;
    if (!D) return null;
    const base = D.anomalyItem({ x: t.x, y: t.y, bornAt: t.bornAt }, now, view, { focus: k > 0.5 });
    if (!base) return null;
    const G = D.draw;
    return { y: t.y, draw: (ctx) => {
      base.draw(ctx);
      ctx.save();
      G.fragments(ctx, view, t.x, t.y - 10, now, 0.85, 8, 1.3);
      if (Math.floor(now / 130) % 5 === 1) G.glitch(ctx, view, t.x, t.y - 14, now, 0.9, true);
      ctx.restore();
    } };
  }

  // ¿Qué terminal está bajo (x, y) del mapa? La de más adelante primero.
  function at(list, x, y, pad) {
    const p = HIT_PAD + (pad || 0), [x0, y0, x1, y1] = SHEET.box, [ax, ay] = SHEET.anchor;
    return (list || []).slice().sort((a, b) => b.y - a.y)
      .find((t) => x >= t.x - ax + x0 - p && x <= t.x - ax + x1 + p && y >= t.y - ay + y0 - p && y <= t.y - ay + y1 + p) || null;
  }

  // Lugares para el cerebro (una mascota mira la terminal un rato): uno por terminal, con dos puntos a los costados
  // que sean transitables. tx: hacia dónde mira.
  function pois(list, nav) {
    return (list || []).map((t) => {
      const spots = SPOTS.map(([dx, dy]) => ({ x: t.x + dx, y: t.y + dy, tx: t.x }))
        .filter((p) => !nav || nav.walkable(p.x, p.y, t.zone));
      return spots.length ? { id: 'terminal', name: 'Terminal', x: spots[0].x, y: spots[0].y, zone: t.zone, activity: 'terminal', stayMs: [6000, 9000], spots, area: t.area } : null;
    }).filter(Boolean);
  }

  window.WorldTerminals = {
    SHEET, SHOW, DORMANT, load, item, anomalyItem, at, pois,
    get loaded() { return !!img; }
  };
})();
