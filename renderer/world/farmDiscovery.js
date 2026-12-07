// Descubrimientos de la DigiFarm (v1.16, Little Discoveries): la granja crece con quienes viven en ella.
//
// Cada tanto aparece una anomalía de datos (información incompleta del Mundo Digital) en un lugar libre de la
// pradera. No se toca: una mascota la nota, se acerca, la investiga (world/petBehavior.js) y la anomalía se
// reconstruye en un juguete (world/farmToys.js) que queda ahí mismo y se usa como siempre. Los juguetes se
// descubren de a uno, en orden al azar y sin repetir; cuando están todos, no aparecen más anomalías.
//
// Este módulo tiene tres partes, sin DOM salvo al dibujar (lo demás se prueba con node):
//   · Ritmo: PACING (todo junto, fácil de ajustar), sobre el reloj de simulación activa de la granja
//     (farm.discovery.simMs; game.js lo avanza con el mismo timer y la misma velocidad que PetCore, así que
//     con la app cerrada no corre y reabrirla no lo reinicia).
//   · Estado: qué falta descubrir, programar la próxima, elegir el juguete y el lugar, confirmar el
//     descubrimiento (una sola vez por anomalía) y pasar juguetes a la canasta y de vuelta. Lo que se guarda
//     está en farm.props (estado de cada juguete) y farm.discovery (ver state.js); nada más.
//   · Dibujo: la anomalía (fragmentos de píxeles cian, blanco y violeta que flotan, pulso suave y un corte
//     horizontal de vez en cuando) y los efectos de materializar, sacar de la canasta y guardar. Píxeles del
//     mapa dibujados como cuadrados (nítidos, como el resto), sin hojas nuevas; el frame sale del `now`.
// Los efectos son reutilizables (fx: { type, kind, x, y, start, ms, from/to }), para lo que venga después.
(function () {
  // ---- Ritmo (minutos de simulación activa) ----
  const MIN = 60000;
  const PACING = {
    // (v1.19.1) Más seguido: antes 2–5 y 13–17 min.
    firstMs: [1 * MIN, 3 * MIN],     // primera anomalía de una granja nueva
    nextMs: [6 * MIN, 9 * MIN]       // después de cada descubrimiento (~7,5 min)
  };
  // Duraciones de los efectos (ms reales: a cualquier velocidad se leen igual). reveal: fracción en la que el
  // juguete ya se ve (el destello).
  const MATERIALIZE = { ms: 1700, reveal: 0.66 };
  const RETRIEVE = { ms: 900, reveal: 0.55 };
  const STORE = { ms: 650 };
  const ANOMALY = {
    appearMs: 700,       // aparece "glitcheando" un instante
    pulseMs: 1600,       // pulso suave
    glitchSlot: 700,     // cada tanto (en ranuras de esto)…
    glitchChance: 0.24,  // …con esta chance hay un corte horizontal…
    glitchMs: 140,       // …que dura esto
    fragments: 9, orbit: [3, 7], rise: 16,
    tries: 600
  };
  const COLORS = { cyan: '#7ff6ff', white: '#ffffff', violet: '#b48cff', deep: '#3fb8d8', ink: '#1c2456' };

  // (v1.18) Un objeto es de un solo lugar: los del Bosque de Datos (world/forestDiscovery.js) no aparecen en la granja.
  // También los que FarmToys marca como del bosque (por si este módulo corre sin el del bosque: nunca los ofrece la granja).
  const forestKind = (k) => !!((window.ForestDiscovery && window.ForestDiscovery.isForestKind(k))
    || (window.FarmToys && (window.FarmToys.FOREST_PLAY || []).concat(window.FarmToys.FOREST_DECOR || []).includes(k)));
  // allKinds: todo lo que puede estar en la canasta (el contador y el relleno). kinds: lo que aparece en la granja.
  const allKinds = () => (window.GameState && window.GameState.TOY_KINDS) || (window.FarmToys && window.FarmToys.DISCOVERABLE) || [];
  const kinds = () => allKinds().filter((k) => !forestKind(k));
  const span = (r, rnd) => r[0] + (rnd || Math.random)() * (r[1] - r[0]);
  const stateOf = (props, kind) => (props && props[kind] && props[kind].state) || 'undiscovered';

  // ---- Estado ----
  function ensure(farm) {
    if (!farm.discovery || typeof farm.discovery !== 'object') farm.discovery = { simMs: 0, nextAt: null, anomaly: null };
    if (!farm.props) farm.props = {};
    return farm.discovery;
  }
  const undiscovered = (props) => kinds().filter((k) => stateOf(props, k) === 'undiscovered');
  // { found, total, placed, stored }
  function counts(props) {
    const all = allKinds(), st = all.map((k) => stateOf(props, k));
    return { found: st.filter((s) => s !== 'undiscovered').length, total: all.length, placed: st.filter((s) => s === 'placed').length, stored: st.filter((s) => s === 'stored').length };
  }
  // Avanza el reloj de simulación activa (ms de simulación, ya con la velocidad aplicada).
  function advance(farm, ms) {
    const d = ensure(farm);
    if (Number.isFinite(ms) && ms > 0) d.simMs += ms;
    return d.simMs;
  }
  // Programa la próxima anomalía si hace falta (sin una programada ni en espera, y con algo por descubrir);
  // sin nada por descubrir, no queda ninguna programada. La primera de la granja usa firstMs. Devuelve nextAt.
  function schedule(farm, rnd) {
    const d = ensure(farm);
    if (!undiscovered(farm.props).length) { d.nextAt = null; return null; }
    if (d.anomaly || d.nextAt != null) return d.nextAt;
    const foundHere = kinds().some((k) => stateOf(farm.props, k) !== 'undiscovered'); // la primera de la granja: firstMs
    d.nextAt = Math.round(d.simMs + span(foundHere ? PACING.nextMs : PACING.firstMs, rnd));
    return d.nextAt;
  }
  // ¿Toca que aparezca una anomalía ahora? (como mucho una a la vez)
  function due(farm) {
    const d = ensure(farm);
    return !d.anomaly && d.nextAt != null && d.simMs >= d.nextAt && undiscovered(farm.props).length > 0;
  }
  function pickKind(props, rnd) {
    const left = undiscovered(props);
    return left.length ? left[Math.floor((rnd || Math.random)() * left.length) % left.length] : null;
  }
  // Lugar para una anomalía de `kind`: al azar en la pradera, donde después cabe ese juguete (las mismas reglas
  // que colocar un juguete: transitable, alcanzable, lejos de camas, juguetes, flores, lugares, rampas y el
  // nacimiento). ctx: { nav, map, mats, toys, reachable }. null si no hay.
  function placeAnomaly(kind, ctx, rnd) {
    const T = window.FarmToys, r = rnd || Math.random, poly = ctx.map.zones && ctx.map.zones.pradera && ctx.map.zones.pradera.poly;
    if (!T || !poly) return null;
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    for (let t = 0; t < ANOMALY.tries; t++) {
      const p = { x: Math.round(x0 + r() * w), y: Math.round(y0 + r() * h) };
      if (T.toyFits(kind, p, ctx)) return p;
    }
    return null;
  }
  // Confirma el descubrimiento de la anomalía `an` (la que está en espera, y sólo esa): el juguete queda en `pos`
  // (o en la canasta si no hay lugar), la anomalía se va y se programa la próxima. Una sola vez: una segunda
  // llamada con la misma anomalía (otra mascota, un evento repetido) no hace nada. Devuelve
  // { kind, placed, x, y } o null.
  function commit(farm, an, pos, rnd) {
    const d = ensure(farm), cur = d.anomaly;
    if (!an || !cur || cur.kind !== an.kind || cur.x !== an.x || cur.y !== an.y) return null;
    d.anomaly = null;
    if (stateOf(farm.props, cur.kind) !== 'undiscovered') { schedule(farm, rnd); return null; }
    farm.props[cur.kind] = pos ? { state: 'placed', x: Math.round(pos.x), y: Math.round(pos.y) } : { state: 'stored' };
    d.nextAt = null;
    schedule(farm, rnd);
    return pos ? { kind: cur.kind, placed: true, x: Math.round(pos.x), y: Math.round(pos.y) } : { kind: cur.kind, placed: false };
  }
  // Canasta: guardar (sólo uno que está en la granja) y sacar (sólo uno guardado). Nunca descubre ni duplica.
  function markStored(props, kind) {
    if (stateOf(props, kind) !== 'placed') return false;
    props[kind] = { state: 'stored' };
    return true;
  }
  // (v1.20) farmId: la granja donde queda (sin ella o 'home', la DigiFarm; 'frontier_farm' se guarda en el objeto).
  function markPlaced(props, kind, x, y, farmId) {
    if (stateOf(props, kind) !== 'stored') return false;
    props[kind] = { state: 'placed', x: Math.round(x), y: Math.round(y) };
    if (farmId === 'frontier_farm') props[kind].farm = farmId;
    return true;
  }
  // (v1.20) Dónde está uno colocado: 'home' o 'frontier_farm' (null si no está colocado). Uno solo, en una sola granja.
  const farmOf = (props, kind) => (stateOf(props, kind) !== 'placed' ? null : props[kind].farm === 'frontier_farm' ? 'frontier_farm' : 'home');

  // ---- Dibujo ----
  // Pseudoazar estable (los fragmentos no "saltan" entre frames).
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const ease = (t) => t * t * (3 - 2 * t);
  // Un píxel (o bloque) del mapa en pantalla.
  function px(ctx, view, x, y, color, alpha, size) {
    if (alpha <= 0.02) return;
    const s = view.scale, n = (size || 1) * s;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = color;
    ctx.fillRect(Math.round((x - view.camX) * s), Math.round((y - view.camY) * s), n, n);
  }
  // Núcleo: un racimo chico que pulsa (más grande con `boost`).
  function core(ctx, view, x, y, pulse, alpha, boost) {
    // Contorno oscuro detrás (para que se lea sobre el pasto claro), del tamaño del racimo.
    const R = pulse > 0.55 || boost ? 3 : 2;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > R) continue;
      px(ctx, view, x + dx, y + dy, COLORS.ink, alpha * 0.55);
    }
    px(ctx, view, x, y, COLORS.white, alpha);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) px(ctx, view, x + dx, y + dy, COLORS.cyan, alpha * (0.75 + 0.25 * pulse));
    if (pulse > 0.55 || boost) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) px(ctx, view, x + dx, y + dy, COLORS.cyan, alpha * 0.55 * (boost ? 1 : (pulse - 0.55) / 0.45));
    for (const [dx, dy] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) px(ctx, view, x + dx, y + dy, COLORS.violet, alpha * 0.5);
  }
  // Fragmentos que suben despacio alrededor del núcleo y se desvanecen arriba. k: 1 normal; < 1 se juntan (converge).
  function fragments(ctx, view, x, y, now, alpha, n, k) {
    const O = ANOMALY.orbit, H = ANOMALY.rise;
    for (let i = 0; i < n; i++) {
      const r = (O[0] + hash(i + 50) * (O[1] - O[0])) * k, speed = 4 + hash(i + 90) * 5;
      const up = ((now / 1000) * speed + hash(i + 7) * H) % H;
      const a = hash(i) * Math.PI * 2 + (now / 1000) * (0.6 + hash(i + 3) * 0.6);
      const fx = x + Math.cos(a) * r, fy = y - 2 - up * (0.4 + 0.6 * k);
      const color = i % 3 === 0 ? COLORS.white : i % 3 === 1 ? COLORS.cyan : COLORS.violet;
      const fa = alpha * (1 - up / H) * 0.95, big = hash(i + 21) > 0.82 ? 2 : 1;
      px(ctx, view, Math.round(fx), Math.round(fy) + 1, COLORS.ink, fa * 0.45, big);
      px(ctx, view, Math.round(fx), Math.round(fy), color, fa, big);
    }
  }
  // Suelo: un rombo chico de píxeles alternados, apenas visible (no es una sombra ni un portal).
  function ground(ctx, view, x, y, now, alpha) {
    const shift = Math.floor(now / 180);
    for (let dy = -2; dy <= 1; dy++) for (let dx = -6; dx <= 6; dx++) {
      if ((dx * dx) / 42 + (dy * dy) / 6 > 1 || (dx + dy + shift) % 2) continue;
      px(ctx, view, x + dx, y + dy, (dx + shift) % 5 ? COLORS.deep : COLORS.violet, alpha);
    }
  }
  // Corte horizontal: franjas de 1 px corridas a un costado, en ranuras al azar (estables por ranura).
  function glitch(ctx, view, x, y, now, alpha, force) {
    const slot = Math.floor(now / ANOMALY.glitchSlot);
    if (!force && (hash(slot * 3.7) >= ANOMALY.glitchChance || now % ANOMALY.glitchSlot >= ANOMALY.glitchMs)) return false;
    for (let j = 0; j < 3; j++) {
      const yy = Math.round(y - 2 - hash(slot * 7 + j) * 16), w = 4 + Math.round(hash(slot * 11 + j) * 8), sh = Math.round((hash(slot * 13 + j) - 0.5) * 8);
      for (let i = 0; i < w; i++) px(ctx, view, Math.round(x - w / 2 + sh + i), yy, j === 1 ? COLORS.violet : COLORS.cyan, alpha * 0.8);
    }
    return true;
  }

  // La anomalía como elemento ordenado con las mascotas ({ y, draw }). a: { x, y, bornAt }.
  function anomalyItem(a, now, view, info) {
    if (!a) return null;
    const s = view.scale, sx = (a.x - view.camX) * s, sy = (a.y - view.camY) * s;
    if (sx < -40 || sy < -60 || sx > view.width + 40 || sy > view.height + 40) return null;
    return { y: a.y, anomaly: true, draw: (ctx) => {
      const born = clamp01((now - (a.bornAt != null ? a.bornAt : -Infinity)) / ANOMALY.appearMs);
      // Al aparecer titila (on/off rápido) mientras sube; después, pulso suave.
      const flicker = born < 1 ? (Math.floor(now / 60) % 2 ? 0.35 : 1) * born : 1;
      const pulse = 0.5 + 0.5 * Math.sin((now / ANOMALY.pulseMs) * Math.PI * 2);
      // Investigándola (info.focus): pulsa más rápido.
      const fast = info && info.focus ? 0.5 + 0.5 * Math.sin((now / 380) * Math.PI * 2) : pulse;
      ctx.save();
      const al = flicker * (0.8 + 0.2 * fast);
      ground(ctx, view, a.x, a.y, now, al * (0.4 + 0.2 * fast));
      fragments(ctx, view, a.x, a.y, now, al, ANOMALY.fragments, 1);
      const cut = glitch(ctx, view, a.x, a.y, now, al, born < 1 && Math.floor(now / 90) % 3 === 0);
      core(ctx, view, a.x + (cut ? Math.round((hash(Math.floor(now / ANOMALY.glitchSlot)) - 0.5) * 6) : 0), a.y - 7, fast, al, info && info.focus);
      ctx.restore();
    } };
  }

  // (v1.17) Otras hojas que se materializan con los mismos efectos (la terminal: world/worldTerminals.js):
  // kind → { img, w, h, sx, sy, anchor }. Los juguetes salen de FarmToys (su primer frame de reposo).
  const sprites = {};
  function registerSprite(kind, def) { sprites[kind] = def; for (const k of Object.keys(silhouettes)) if (k.startsWith(kind + ':')) delete silhouettes[k]; }
  function spriteOf(kind) {
    if (sprites[kind]) return sprites[kind].img ? sprites[kind] : null;
    const T = window.FarmToys, img = T && T.images[kind], K = T && T.KINDS[kind];
    if (!img || !K) return null;
    // (v1.18) En una hoja compartida, su fila y su primera columna de reposo; a su escala (los del bosque, 0.5).
    const R0 = K.rows.rest || K.rows[Object.keys(K.rows)[0]], col = R0 && R0.cols ? R0.cols[0] : 0;
    return { img, w: K.cell, h: K.cell, sx: col * K.cell, sy: (R0 ? R0.row : 0) * K.cell, anchor: K.anchor, scale: K.scale || 1 };
  }
  // Silueta de un juguete (su primer frame, pintado de un color): una vez por tipo y color.
  const silhouettes = {};
  function silhouette(kind, color) {
    const key = `${kind}:${color}`;
    if (key in silhouettes) return silhouettes[key];
    const S = spriteOf(kind);
    if (!S || typeof document === 'undefined') return null;
    try {
      const c = document.createElement('canvas');
      c.width = S.w; c.height = S.h;
      const g = c.getContext('2d');
      g.drawImage(S.img, S.sx, S.sy, S.w, S.h, 0, 0, S.w, S.h);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, S.w, S.h);
      silhouettes[key] = c;
    } catch { silhouettes[key] = null; }
    return silhouettes[key];
  }
  // Silueta en (x, y) del mapa, revelada por renglones: `rows` de 0 a 1 desde abajo (o desde arriba con top).
  function drawSilhouette(ctx, view, kind, x, y, alpha, rows, color, top) {
    const S = spriteOf(kind), c = silhouette(kind, color);
    if (!S || !c || alpha <= 0.02 || rows <= 0) return;
    const s = view.scale, k = S.scale || 1, h = Math.max(1, Math.round(S.h * clamp01(rows)));
    const sy = top ? 0 : S.h - h;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(c, 0, sy, S.w, h, Math.round((x - S.anchor[0] * k - view.camX) * s), Math.round((y + (sy - S.anchor[1]) * k - view.camY) * s), S.w * k * s, h * k * s);
  }
  // Destello: un anillo de píxeles que se abre y se apaga (más grande con `big`).
  function flash(ctx, view, x, y, k, big) {
    const r = 3 + k * (big ? 22 : 13), n = big ? 24 : 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      px(ctx, view, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.6), i % 2 ? COLORS.white : COLORS.cyan, 1 - k, k < 0.3 ? 2 : 1);
    }
    if (k < 0.45) core(ctx, view, x, y, 1, 1 - k / 0.45, true);
  }
  // Fragmentos que salen del centro hacia afuera (dispersión) o viajan de `from` a `to` (canasta).
  function burst(ctx, view, x, y, k, n) {
    for (let i = 0; i < n; i++) {
      const a = hash(i + 200) * Math.PI * 2, d = 4 + k * (10 + hash(i + 300) * 10);
      px(ctx, view, Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * 0.7 - k * 6), i % 3 === 0 ? COLORS.white : i % 3 === 1 ? COLORS.cyan : COLORS.violet, 1 - k);
    }
  }
  function travel(ctx, view, from, to, k, n, alpha) {
    for (let i = 0; i < n; i++) {
      const lag = hash(i + 400) * 0.35, t = clamp01((k - lag) / (1 - lag));
      if (t <= 0 || t >= 1) continue;
      const e = ease(t), arc = Math.sin(t * Math.PI) * (10 + hash(i + 500) * 8);
      const x = from.x + (to.x - from.x) * e + (hash(i + 600) - 0.5) * 4, y = from.y + (to.y - from.y) * e - arc;
      px(ctx, view, Math.round(x), Math.round(y), i % 3 === 0 ? COLORS.white : i % 3 === 1 ? COLORS.cyan : COLORS.violet, alpha * (t < 0.85 ? 1 : (1 - t) / 0.15));
    }
  }

  // Efectos en curso como elementos ordenados ({ y, draw }). fx: { type, kind, x, y, start, ms, from, to }.
  //   materialize  la anomalía se junta, aparece la silueta, destello, el juguete ya está, los restos se dispersan
  //   retrieve     fragmentos que salen de la canasta, silueta corta y destello chico en el lugar
  //   store        la silueta se deshace en fragmentos que vuelan a la canasta
  function fxItems(list, now, view) {
    const out = [];
    for (const f of list || []) {
      const k = (now - f.start) / f.ms;
      if (k < 0 || k >= 1) continue;
      // Centro (a la altura del núcleo de la anomalía; en una terminal, a media altura). big: más fragmentos y un
      // destello más amplio (v1.17: la terminal se nota más que un juguete, sin exagerar).
      const big = !!f.big, cy = f.y - (big ? 14 : 7), n = big ? 2 : 1;
      out.push({ y: f.y + 0.5, fx: f, draw: (ctx) => {
        ctx.save();
        if (f.type === 'materialize') {
          const R = MATERIALIZE.reveal;
          if (k < 0.4) { // se junta y pulsa rápido
            const c = 1 - ease(k / 0.4);
            fragments(ctx, view, f.x, f.y, now, 1, 14 * n, (0.15 + 0.85 * c) * (big ? 1.6 : 1));
            core(ctx, view, f.x, cy, 0.5 + 0.5 * Math.sin((now / 140) * Math.PI * 2), 1, true);
            if (Math.floor(now / 110) % 4 === 0) glitch(ctx, view, f.x, f.y, now, 1, true);
            if (big && Math.floor(now / 110) % 4 === 2) glitch(ctx, view, f.x, f.y - 16, now, 1, true);
          }
          if (k >= 0.3 && k < R + 0.05) { // silueta, de abajo hacia arriba, titilando
            const rows = clamp01((k - 0.3) / (R - 0.3 - 0.06));
            drawSilhouette(ctx, view, f.kind, f.x, f.y, (Math.floor(now / 70) % 2 ? 0.55 : 0.85), rows, COLORS.cyan);
            if (k > R - 0.08) drawSilhouette(ctx, view, f.kind, f.x, f.y, 0.9, 1, COLORS.white);
          }
          if (k >= R - 0.03 && k < R + 0.14) flash(ctx, view, f.x, cy, (k - (R - 0.03)) / 0.17, big);
          if (k >= R) burst(ctx, view, f.x, cy, (k - R) / (1 - R), 12 * n);
        } else if (f.type === 'retrieve') {
          const R = RETRIEVE.reveal;
          if (f.from) travel(ctx, view, { x: f.from.x, y: f.from.y - 8 }, { x: f.x, y: cy }, clamp01(k / R), 10, 1);
          if (k >= 0.3 && k < R + 0.04) drawSilhouette(ctx, view, f.kind, f.x, f.y, Math.floor(now / 70) % 2 ? 0.5 : 0.8, clamp01((k - 0.3) / (R - 0.32)), COLORS.cyan);
          if (k >= R - 0.03 && k < R + 0.2) flash(ctx, view, f.x, cy, ((k - (R - 0.03)) / 0.23) * 0.8 + 0.2);
          if (k >= R) burst(ctx, view, f.x, cy, (k - R) / (1 - R), 6);
        } else if (f.type === 'store') {
          if (k < 0.45) drawSilhouette(ctx, view, f.kind, f.x, f.y, 0.9 * (1 - k / 0.45), 1 - k / 0.45, k < 0.12 ? COLORS.white : COLORS.cyan, true);
          if (f.to) travel(ctx, view, { x: f.x, y: cy }, { x: f.to.x, y: f.to.y - 10 }, clamp01((k - 0.1) / 0.9), 12, 1);
        }
        ctx.restore();
      } });
    }
    return out;
  }
  const fxBusy = (list, now) => (list || []).some((f) => now >= f.start - 50 && now < f.start + f.ms);
  const pruneFx = (list, now) => (list || []).filter((f) => now < f.start + f.ms);

  window.FarmDiscovery = {
    PACING, MATERIALIZE, RETRIEVE, STORE, ANOMALY, COLORS,
    kinds, stateOf, ensure, undiscovered, counts, advance, schedule, due, pickKind, placeAnomaly, commit, markStored, markPlaced, farmOf,
    anomalyItem, fxItems, fxBusy, pruneFx, silhouette,
    registerSprite, spriteOf, draw: { px, core, fragments, ground, glitch, flash, burst } // (v1.17) para las terminales
  };
})();
