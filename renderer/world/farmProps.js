// Props de la DigiFarm (v1.8): flores con idle continuo y mantas de descanso.
// Sólo datos, colocación y dibujo; qué hace una mascota con ellos lo decide world/petBehavior.js
// (las flores y las mantas son puntos de interés: FARM_MAP.pois 'flores' y el lugar 'manta' que la
// granja arma con las mantas de la sesión).
//
// Hojas en assets/sprites/world/ (ver su README): 4 frames de izquierda a derecha, alfa binaria.
//   Flores: cinco variantes de 32×32, anclaje (16, 28), cíclicas. Cada mata tiene su variante fija
//           (FARM_MAP.flowers) y su propio desfase, así no se mecen todas al mismo tiempo.
//   Manta:  48×32, anclaje (24, 27), una sola vez: 0 reposo, 1 cede, 2 compresión máxima, 3 vuelve.
//           Quieta en el frame 0 salvo cuando alguien se acomoda encima (pressAt). Punto para
//           apoyar a la mascota: (24, 17), o sea 10 px por encima del anclaje.
//
// Sin loop ni temporizadores: el frame sale del `now` del render. Las flores van a 250 ms por
// frame (múltiplo de los 125 ms del motor en reposo, como la bandera: parejo a 8 fps) y a la mitad
// mientras les pasa una ráfaga de viento (microevento, world/farmEvents.js).
//
// Colores de la manta: la hoja trae el cojín coral. Las variantes se arman una vez al cargar,
// girando el tono sólo de los píxeles coral (la costura crema queda igual), así siguen siendo los
// mismos píxeles, nítidos y con la misma luz. recolor() es puro (se prueba en node).
//
// Mantas: una por cada Digimon en la granja, en lugares al azar pero viables (placeMats). Se arman
// al entrar a la granja y cuando cambia la cantidad de mascotas, y duran toda la sesión: no se
// guardan (al reabrir la app aparecen en otros lugares).
(function () {
  const FRAMES = 4;
  const FLOWER = {
    cell: 32, anchor: [16, 28], frameMs: 250, gustFrameMs: 125,
    variants: {
      daisies: 'sprites/world/flowers_idle.png',
      poppies: 'sprites/world/flowers_poppies.png',
      bluebells: 'sprites/world/flowers_bluebells.png',
      buttercups: 'sprites/world/flowers_buttercups.png',
      lavender: 'sprites/world/flowers_lavender.png'
    }
  };
  const MAT = {
    src: 'sprites/world/rest_mat.png', w: 48, h: 32, anchor: [24, 27], seatDy: -10, fps: 9,
    // Lo que ocupa el cojín respecto del anclaje (frame 0: x 5-43, y 5-27 de la celda).
    foot: { x0: -20, x1: 20, y0: -22, y1: 1 },
    // Colocación: suelo transitable alrededor (margen), lejos de las otras mantas, de los puntos de
    // interacción, de las flores, de las rampas y del lugar donde aparecen las mascotas nuevas.
    margin: 5, minGap: 64, spotGap: 34, flowerGap: 34, linkGap: 34, spawnGap: 30, tries: 600
  };
  // Variantes de color: tono destino (grados) y saturación relativa. coral = la hoja tal cual.
  const MAT_COLORS = {
    coral: null,
    menta: { hue: 150, sat: 0.7 },
    celeste: { hue: 203, sat: 0.8 },
    lila: { hue: 272, sat: 0.6 },
    mostaza: { hue: 42, sat: 0.95 },
    rosa: { hue: 332, sat: 0.75 }
  };
  const MAT_BASE_HUE = 8; // tono medio del coral de la hoja

  // ---- Color ----

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (!d) return [0, 0, l];
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    if (!s) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => {
      t = (t + 1) % 1;
      return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
    };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
  }
  // ¿Es un píxel del coral (cuerpo y relleno), no la costura crema?
  const isCoral = (h, s) => s > 0.35 && (h < 30 || h > 340);

  // Recolorea en el lugar un buffer RGBA (ImageData.data o similar) hacia la variante `color`.
  function recolor(data, color) {
    const c = MAT_COLORS[color];
    if (!c) return data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      if (!isCoral(h, s)) continue;
      const dh = (h > 180 ? h - 360 : h) - MAT_BASE_HUE;
      const [r, g, b] = hslToRgb(c.hue + dh, Math.min(1, s * c.sat), l);
      data[i] = r; data[i + 1] = g; data[i + 2] = b;
    }
    return data;
  }

  // ---- Imágenes (una vez, compartidas) ----

  const images = { flowers: {}, mats: {} };
  let loading = null;
  function load(loadImage, base) {
    if (loading) return loading;
    const url = (src) => (base ? new URL(`../assets/${src}`, base).href : `../assets/${src}`);
    const warn = (src) => (e) => console.warn(`[farmProps] no se pudo cargar ${src}: no se dibuja`, e);
    const flowers = Object.entries(FLOWER.variants).map(([k, src]) => loadImage(url(src)).then((img) => { images.flowers[k] = img; }).catch(warn(src)));
    const mat = loadImage(url(MAT.src)).then((img) => {
      images.mats.coral = img;
      for (const color of Object.keys(MAT_COLORS)) {
        if (!MAT_COLORS[color]) continue;
        try {
          const c = document.createElement('canvas');
          c.width = img.width; c.height = img.height;
          const g = c.getContext('2d');
          g.drawImage(img, 0, 0);
          const d = g.getImageData(0, 0, c.width, c.height);
          recolor(d.data, color);
          g.putImageData(d, 0, 0);
          images.mats[color] = c;
        } catch (e) { console.warn('[farmProps] sin acceso a los píxeles de la manta: queda coral', e); }
      }
    }).catch(warn(MAT.src));
    loading = Promise.all(flowers.concat(mat));
    return loading;
  }

  // ---- Flores ----

  // Frame de una mata en `now`: cíclico, con su desfase; más rápido con viento.
  function flowerFrame(i, now, gusty) {
    const ms = gusty ? FLOWER.gustFrameMs : FLOWER.frameMs;
    return Math.floor((now + i * 370) / ms) % FRAMES;
  }

  // ---- Mantas ----

  // Una manta: anclaje (x, y) del cojín en el mapa, color, y su punto de apoyo como `slot` de un
  // punto de interés (el mismo objeto durante toda la sesión: la ocupación se compara por identidad).
  function makeMat(id, x, y, color) {
    const m = { id, x, y, color, pressAt: -Infinity };
    m.slot = { x, y: y + MAT.seatDy, mat: m, exact: true };
    return m;
  }
  const seatOf = (m) => m.slot;

  // Frame de la manta en `now`: 0 en reposo; 0-3 una vez desde que alguien se acomodó.
  function matFrame(m, now) {
    if (!(now >= m.pressAt)) return 0;
    const f = Math.floor(((now - m.pressAt) * MAT.fps) / 1000);
    return f < FRAMES ? f : 0;
  }

  // ¿Cabe una manta con anclaje en p? ctx: { nav, mats (las otras), spots, flowers, links, spawn, reachable }
  // De lo más barato a lo más caro: distancias, después el suelo píxel por píxel (cojín más un
  // margen) y por último que se llegue caminando.
  function matFits(p, ctx) {
    const { nav } = ctx, F = MAT.foot, m = MAT.margin;
    const c = { x: p.x, y: p.y - 10 }; // centro del cojín
    const far = (pts, gap) => pts.every((q) => Math.hypot(q.x - c.x, q.y - c.y) >= gap);
    if (!far((ctx.mats || []).map((o) => ({ x: o.x, y: o.y - 10 })), MAT.minGap)) return false;
    if (!far(ctx.spots || [], MAT.spotGap) || !far(ctx.flowers || [], MAT.flowerGap) || !far(ctx.links || [], MAT.linkGap)) return false;
    if (ctx.spawn && !far([ctx.spawn], MAT.spawnGap)) return false;
    for (let y = p.y + F.y0 - m; y <= p.y + F.y1 + m; y++) {
      for (let x = p.x + F.x0 - m; x <= p.x + F.x1 + m; x++) if (!nav.walkable(x, y, 'pradera')) return false;
    }
    return !ctx.reachable || ctx.reachable({ x: p.x, y: p.y + MAT.seatDy, zone: 'pradera' });
  }

  // Pone `n` mantas nuevas (además de `existing`) en lugares al azar de las áreas preferidas
  // (FARM_MAP.matAreas, con su peso), y si ahí no entran, en cualquier lugar de la pradera.
  // Colores distintos entre sí mientras alcancen. Devuelve las nuevas (puede ser menos de `n` si no
  // hay lugar). ctx: { nav, map, random, reachable }.
  function placeMats(n, existing, ctx) {
    const rnd = ctx.random || Math.random, map = ctx.map;
    // (v1.14) ctx.avoid: puntos que una manta tampoco puede tapar (los juguetes de la granja).
    const spots = (map.pois || []).flatMap((p) => (p.spots && p.spots.length ? p.spots : [p])).concat(ctx.avoid || []);
    const flowers = map.flowers || [];
    const links = (map.links || []).flatMap((l) => l.path.map(([x, y]) => ({ x, y })));
    const areas = map.matAreas || [];
    const all = existing.slice(), out = [];
    let seq = Math.max(0, ...existing.map((m) => Number(String(m.id).replace(/\D/g, '')) || 0));
    const pickArea = () => {
      const total = areas.reduce((s, a) => s + a.weight, 0);
      let r = rnd() * total;
      for (const a of areas) { r -= a.weight; if (r < 0) return a.rect; }
      return areas.length ? areas[areas.length - 1].rect : null;
    };
    const anywhere = [0, 190, map.width, 250];
    for (let k = 0; k < n; k++) {
      let got = null;
      for (let t = 0; t < MAT.tries && !got; t++) {
        const r = (t < MAT.tries * 0.75 && areas.length ? pickArea() : null) || anywhere;
        const p = { x: Math.round(r[0] + rnd() * r[2]), y: Math.round(r[1] + rnd() * r[3]) };
        if (matFits(p, { nav: ctx.nav, mats: all, spots, flowers, links, spawn: map.spawn, reachable: ctx.reachable })) got = p;
      }
      if (!got) break;
      const used = new Set(all.map((m) => m.color));
      const free = Object.keys(MAT_COLORS).filter((c) => !used.has(c));
      const pool = free.length ? free : Object.keys(MAT_COLORS);
      const mat = makeMat(`m${++seq}`, got.x, got.y, pool[Math.floor(rnd() * pool.length)]);
      all.push(mat); out.push(mat);
    }
    return out;
  }

  // ---- Camas personales (v1.11) ----

  // Cama guardada en una mascota: { x, y, color } con números finitos y un color conocido.
  function bedValid(b) {
    return !!b && Number.isFinite(b.x) && Number.isFinite(b.y) && typeof b.color === 'string' && Object.prototype.hasOwnProperty.call(MAT_COLORS, b.color);
  }

  // Mantas de las camas de cada mascota (pet.bed, persistente), en el orden de `pets`.
  // - Mascota sin cama (partida anterior o recién nacida): se le asigna una con placeMats.
  // - Cama guardada que ya no es válida (datos rotos, o no cabe / no hay camino): se descarta y se
  //   le asigna otra. Las que están bien no se mueven.
  // La manta de cada cama es la misma objeto mientras la cama no cambie (su `slot` tiene identidad).
  // Idempotente: una segunda pasada con las mismas mascotas no cambia nada.
  // ctx: { nav, map, random, reachable }. Devuelve { mats, changed }.
  // Contexto de colocación de una manta (lo que matFits necesita), con `others` como mantas vecinas.
  function fitContext(ctx, others) {
    const map = ctx.map, spots = (map.pois || []).flatMap((p) => (p.spots && p.spots.length ? p.spots : [p])).concat(ctx.avoid || []); // (v1.14) y los juguetes
    const flowers = map.flowers || [];
    const links = (map.links || []).flatMap((l) => l.path.map(([x, y]) => ({ x, y })));
    return { nav: ctx.nav, mats: others, spots, flowers, links, spawn: map.spawn, reachable: ctx.reachable };
  }

  // (v1.11) Destino válido para mover una cama: mismas reglas que al colocarla (matFits).
  function bedMoveOk(mat, p, mats, ctx) {
    return matFits(p, fitContext(ctx, mats.filter((o) => o !== mat)));
  }

  // (v1.11) Área para agarrar una cama: todo el dibujo (48×32 con su anclaje) más un margen, no sólo la
  // huella de los pies. Si se superponen varias, gana la de centro más cercano. `skip` la deja afuera.
  const GRAB = { left: 28, right: 28, up: 31, down: 9 };
  function matAt(mats, x, y, skip) {
    let best = null, bestD = Infinity;
    for (const m of mats) {
      if (m === skip) continue;
      if (x < m.x - GRAB.left || x > m.x + GRAB.right || y < m.y - GRAB.up || y > m.y + GRAB.down) continue;
      const d = Math.hypot(x - m.x, y - (m.y - 10)); // centro del cojín
      if (d < bestD) { bestD = d; best = m; }
    }
    return best;
  }

  // (v1.11) Punto donde soltar una cama: si `p` no es válido, el más cercano válido a menos de `radius`
  // px (48 por defecto: una suelta bastante torcida igual cuenta). null si no hay ninguno.
  // (v1.15) Permisivo: si no hay nada a `radius`, se busca más lejos (hasta WIDE, paso más grueso). Como gana el
  // más cercano, una suelta que pisa otra cama o un juguete queda justo al lado.
  function bedDropPoint(mat, p, mats, ctx, radius = 48, step = 4) {
    const r = nearestBedPoint(mat, p, mats, ctx, radius, step);
    return r || (radius >= 48 ? nearestBedPoint(mat, p, mats, ctx, DROP_WIDE, 6) : null);
  }
  const DROP_WIDE = 120;
  function nearestBedPoint(mat, p, mats, ctx, radius, step) {
    const cands = [];
    for (let dy = -radius; dy <= radius; dy += step) for (let dx = -radius; dx <= radius; dx += step) {
      const d = Math.hypot(dx, dy);
      if (d <= radius) cands.push({ x: Math.round(p.x + dx), y: Math.round(p.y + dy), d });
    }
    cands.sort((a, b) => a.d - b.d);
    for (const c of cands) if (bedMoveOk(mat, c, mats, ctx)) return { x: c.x, y: c.y };
    return null;
  }

  function assignBeds(pets, prev, ctx) {
    const fitCtx = (others) => fitContext(ctx, others);
    const idOf = (pet) => `bed-${pet.id}`;
    const mats = [];
    let changed = false;
    for (const pet of pets) {
      const b = pet.bed;
      if (!b) continue;
      const fits = bedValid(b) && matFits({ x: b.x, y: b.y }, fitCtx(mats));
      if (!fits) { pet.bed = null; changed = true; continue; }
      const old = (prev || []).find((m) => m.id === idOf(pet));
      mats.push(old && old.x === b.x && old.y === b.y && old.color === b.color ? old : makeMat(idOf(pet), b.x, b.y, b.color));
    }
    const missing = pets.filter((p) => !p.bed);
    if (missing.length) {
      // (v1.20.1) ctx.avoidNew: puntos que sólo las camas nuevas evitan (la canasta que todavía no se armó).
      const placed = placeMats(missing.length, mats, ctx.avoidNew && ctx.avoidNew.length ? Object.assign({}, ctx, { avoid: (ctx.avoid || []).concat(ctx.avoidNew) }) : ctx);
      missing.forEach((pet, i) => {
        const m = placed[i];
        if (!m) return;
        pet.bed = { x: m.x, y: m.y, color: m.color };
        mats.push(makeMat(idOf(pet), m.x, m.y, m.color));
        changed = true;
      });
    }
    return { mats, changed };
  }

  // ---- Dibujo ----

  // Mantas: debajo de todas las mascotas (son planas; quien se acomoda queda encima).
  function drawMats(ctx, mats, now, view) {
    for (const m of mats) {
      const img = images.mats[m.color] || images.mats.coral;
      if (!img) continue;
      // (v1.11) dx/dy: posición de dibujo mientras se mueve o vuelve (no la real).
      const mx = m.dx != null ? m.dx : m.x, my = m.dy != null ? m.dy : m.y;
      const x = (mx - MAT.anchor[0] - view.camX) * view.scale, y = (my - MAT.anchor[1] - view.camY) * view.scale;
      const w = MAT.w * view.scale, h = MAT.h * view.scale;
      if (x > view.width || y > view.height || x + w < 0 || y + h < 0) continue;
      ctx.drawImage(img, matFrame(m, now) * MAT.w, 0, MAT.w, MAT.h, Math.round(x), Math.round(y), w, h);
    }
  }

  // Flores: elementos ordenados por su base con las mascotas ({ y, draw }), para que una que pasa
  // por delante las tape y una que está detrás quede tapada.
  function flowerItems(flowers, now, view, gust) {
    const out = [];
    flowers.forEach((f, i) => {
      const img = images.flowers[f.variant];
      if (!img) return;
      const s = view.scale, x = (f.x - FLOWER.anchor[0] - view.camX) * s, y = (f.y - FLOWER.anchor[1] - view.camY) * s, w = FLOWER.cell * s;
      if (x > view.width || y > view.height || x + w < 0 || y + w < 0) return;
      const frame = flowerFrame(i, now, gust ? gust(f.x, f.y, now) : false);
      out.push({ y: f.y, draw: (ctx) => ctx.drawImage(img, frame * FLOWER.cell, 0, FLOWER.cell, FLOWER.cell, Math.round(x), Math.round(y), w, w) });
    });
    return out;
  }

  window.FarmProps = { FLOWER, MAT, MAT_COLORS, FRAMES, recolor, rgbToHsl, hslToRgb, load, images, flowerFrame, makeMat, seatOf, matFrame, matFits, placeMats, assignBeds, bedValid, fitContext, bedMoveOk, bedDropPoint, matAt, drawMats, flowerItems };
})();
