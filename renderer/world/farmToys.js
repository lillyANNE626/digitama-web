// Juguetes de la DigiFarm (v1.14, Little Treasures): objetos que existen por sí mismos, con posición
// propia que se guarda, y que las mascotas descubren y usan (world/petBehavior.js decide qué hacen).
//
//   ball      pelota (ball_interactions.png: reposo = fila 0, columna 0; rodando = fila 0; rebote = fila 1)
//   plush     peluche (toy_plush.png: 0 reposo, 1 compresión, 2 empujón)
//   pinwheel  molinillo (toy_pinwheel.png: 0 brisa, 1 viento, 2 contacto)
//   dummy     muñeco de entrenamiento (toy_training_dummy.png: 0 reposo, 1 impacto leve, 2 fuerte, 3 balanceo)
//   basket    canasta (toy_basket.png: fila 0 vacía, 1 con una cosa adentro, 2 llena). Se agarra y se mueve como los
//             otros; los juguetes que tiene al lado la llenan (ver basketState). Una mascota puede ir a mirar adentro.
// Hojas en assets/sprites/world/ (ver su README y el manifiesto de Little-Treasures-rev2): celdas de 48 (64 el
// muñeco), anclaje en la base, cuatro columnas en orden temporal. Los impactos entran desde la izquierda:
// espejadas, la reacción va hacia el otro lado (el muñeco se inclina lejos de quien pega).
//
// Lo que se guarda es sólo la posición de cada uno, en farm.props = { ball: { x, y }, … } (ver state.js). Todo lo
// demás (rodando, golpe, viento, arrastre) es temporal, vive en el objeto y no se guarda. Sin loops ni timers:
// update(now) va con el render de la granja y los frames salen del `now`.
//
// Colocación (toyFits): sobre suelo transitable de la pradera con margen, lejos de las camas, las flores, los
// puntos de interacción de los lugares, las rampas, el lugar donde nacen y los otros juguetes, y con sus puntos de
// uso transitables y alcanzables. No bloquea nada: la navegación no cambia (las mascotas no chocan con objetos,
// como no chocan entre sí).
(function () {
  const FRAMES = 4;
  const KINDS = {
    ball: { src: 'sprites/world/ball_interactions.png', cell: 32, anchor: [16, 29], foot: 6, gap: 40, rows: { rest: { row: 0, fps: 1, still: true }, rolling: { row: 0, fps: 8, loop: true }, bounce: { row: 1, fps: 9, loop: true } } },
    plush: { src: 'sprites/world/toy_plush.png', cell: 48, anchor: [24, 40], foot: 11, gap: 44, rows: { rest: { row: 0, fps: 1, still: true }, squeeze: { row: 1, fps: 8 }, nudge: { row: 2, fps: 8 } } },
    pinwheel: { src: 'sprites/world/toy_pinwheel.png', cell: 48, anchor: [24, 40], foot: 6, gap: 44, rows: { breeze: { row: 0, fps: 4, loop: true }, wind: { row: 1, fps: 9, loop: true }, contact: { row: 2, fps: 8 } } },
    dummy: { src: 'sprites/world/toy_training_dummy.png', cell: 64, anchor: [32, 56], foot: 14, gap: 56, rows: { rest: { row: 0, fps: 1, still: true }, light: { row: 1, fps: 10 }, heavy: { row: 2, fps: 9 }, sway: { row: 3, fps: 8 } } },
    basket: { src: 'sprites/world/toy_basket.png', cell: 48, anchor: [24, 40], foot: 14, gap: 44, rows: { empty: { row: 0, fps: 1, still: true }, partial: { row: 1, fps: 1, still: true }, full: { row: 2, fps: 1, still: true } } }
  };
  const ORDER = ['ball', 'plush', 'pinwheel', 'dummy', 'basket'];
  // (v1.16) Los que se descubren (world/farmDiscovery.js) y se guardan en la canasta; la canasta está desde el principio.
  const DISCOVERABLE = ['ball', 'plush', 'pinwheel', 'dummy'];
  // Lo que se guarda de un juguete en la granja: con su estado (v1.16) salvo la canasta.
  const propOf = (kind, x, y) => (DISCOVERABLE.includes(kind) ? { state: 'placed', x: Math.round(x), y: Math.round(y) } : { x: Math.round(x), y: Math.round(y) });
  // Dónde aparecen por primera vez (px del mapa): lugares de la pradera y el patio verificados con la navegación
  // real (tools/sim/toys-check.js). Si alguno no es válido (por una cama o un cambio del mapa), se busca otro
  // cerca y, si no, en las áreas de abajo.
  const HOME = { ball: { x: 336, y: 352 }, plush: { x: 468, y: 356 }, pinwheel: { x: 300, y: 258 }, dummy: { x: 442, y: 304 }, basket: { x: 624, y: 368 } };
  const AREAS = [[300, 250, 180, 120], [440, 280, 160, 100], [86, 330, 150, 64]];
  const PLACE = { margin: 4, matGap: 42, flowerGap: 30, spotGap: 30, linkGap: 34, spawnGap: 36, tries: 400 };
  // Pelota: al rodar, el recorrido no pasa a menos de matGap de una cama, toyGap (+ su tamaño) de otro juguete ni
  // spotGap de un punto de los lugares; al detenerse (restOk), las distancias rest*.
  // Canasta: lo que está a menos de radius (desde su base) cuenta como adentro. 1 → "parcial", 2 o más → "llena".
  // Tiene que superar la separación mínima entre juguetes (gap 44 en toyFits): si no, nada puede quedar "adentro".
  const BASKET = { radius: 60 };
  // Rebote al soltar un juguete (como el de las mascotas, en farmScreen): ms y píxeles del mapa.
  const LAND = { ms: 300, px: 3 };
  const BALL = { speed: 45, bounceMs: 450, beside: 14, matGap: 20, toyGap: 16, spotGap: 18, restMat: 30, restToy: 12, restLink: 26, restSpawn: 20 };

  // ---- Imágenes ----
  const images = {};
  let loading = null;
  function load(loadImage, base) {
    if (loading) return loading;
    const url = (src) => (base ? new URL(`../assets/${src}`, base).href : `../assets/${src}`);
    loading = Promise.all(ORDER.map((k) => loadImage(url(KINDS[k].src)).then((img) => { images[k] = img; })
      .catch((e) => console.warn(`[farmToys] no se pudo cargar ${KINDS[k].src}: no se dibuja`, e))))
      .then(measureGrabs);
    return loading;
  }

  // ---- Colocación ----
  const near = (pts, p, gap) => pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < gap);
  // Puntos de uso alrededor de un juguete (donde se para una mascota): a los costados.
  function useSpots(kind, p) {
    const d = kind === 'dummy' ? 30 : kind === 'ball' ? 14 : 22;
    return [{ x: p.x - d, y: p.y + 1 }, { x: p.x + d, y: p.y + 1 }];
  }
  // ¿Cabe este juguete en p? ctx: { nav, map, mats, toys (los otros), reachable }
  function toyFits(kind, p, ctx) {
    const K = KINDS[kind], nav = ctx.nav, map = ctx.map, m = PLACE.margin;
    if (!K || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    for (let y = p.y - 6 - m; y <= p.y + 2 + m; y += 2) for (let x = p.x - K.foot - m; x <= p.x + K.foot + m; x += 2) if (!nav.walkable(x, y, 'pradera')) return false;
    if (near((ctx.mats || []).map((o) => ({ x: o.x, y: o.y - 10 })), p, PLACE.matGap)) return false;
    if (near(map.flowers || [], p, PLACE.flowerGap)) return false;
    const spots = (map.pois || []).flatMap((q) => (q.spots && q.spots.length ? q.spots : [q]));
    if (near(spots, p, PLACE.spotGap)) return false;
    if (near((map.links || []).flatMap((l) => l.path.map(([x, y]) => ({ x, y }))), p, PLACE.linkGap)) return false;
    if (map.spawn && Math.hypot(map.spawn.x - p.x, map.spawn.y - p.y) < PLACE.spawnGap) return false;
    for (const o of ctx.toys || []) if (Math.hypot(o.x - p.x, o.y - p.y) < Math.max(K.gap, KINDS[o.kind].gap)) return false;
    // Al menos un punto de uso transitable, con el paso libre hasta el juguete, y al que se llega caminando.
    return useSpots(kind, p).some((s) => nav.walkable(s.x, s.y, 'pradera') && nav.segmentClear(s.x, s.y, p.x, p.y, ['pradera'])
      && !near(spots, s, 18) && (!ctx.reachable || ctx.reachable({ x: s.x, y: s.y, zone: 'pradera' })));
  }
  // Un lugar válido cerca de `p` (a menos de `radius`), del más cercano al más lejano; null si no hay.
  function fitNear(kind, p, ctx, radius = 40, step = 4) {
    const cands = [];
    for (let dy = -radius; dy <= radius; dy += step) for (let dx = -radius; dx <= radius; dx += step) {
      const d = Math.hypot(dx, dy);
      if (d <= radius) cands.push({ x: Math.round(p.x + dx), y: Math.round(p.y + dy), d });
    }
    cands.sort((a, b) => a.d - b.d);
    return cands.find((c) => toyFits(kind, c, ctx)) || null;
  }
  function place(kind, ctx) {
    const home = fitNear(kind, HOME[kind], ctx, 60);
    if (home) return { x: home.x, y: home.y };
    const rnd = ctx.random || Math.random;
    for (let t = 0; t < PLACE.tries; t++) {
      const r = AREAS[t % AREAS.length], p = { x: Math.round(r[0] + rnd() * r[2]), y: Math.round(r[1] + rnd() * r[3]) };
      if (toyFits(kind, p, ctx)) return p;
    }
    return null;
  }
  function make(kind, x, y) {
    return { id: kind, kind, x, y, anim: null, roll: null, moving: false };
  }

  // Juguetes de la granja desde farm.props (lo guardado). Los que faltan (partidas anteriores) o no son válidos
  // (datos rotos, una cama encima, el mapa cambió) se colocan de nuevo; los que están bien no se mueven. Una
  // instancia de cada uno. `prev`: los objetos de antes (se conservan si no cambiaron, con su estado temporal).
  // ctx: { nav, map, mats, reachable, random }. Devuelve { toys, props, changed }. Idempotente.
  // (v1.16) Sólo están en la granja los descubiertos que no están en la canasta (state 'placed'); los demás
  // (sin descubrir o guardados) no tienen objeto y su entrada se copia tal cual. Uno colocado que no tiene lugar
  // válido ni encuentra otro pasa a la canasta (nunca se pierde). Sin entrada (props crudos de antes de v1.16,
  // pruebas): como siempre, se coloca. state.js completa las entradas de toda partida guardada.
  function assignToys(props, prev, ctx) {
    const toys = [], out = {};
    let changed = false;
    for (const kind of ORDER) {
      const saved = props && props[kind];
      const disc = DISCOVERABLE.includes(kind);
      if (disc && saved && (saved.state === 'stored' || saved.state === 'undiscovered')) { out[kind] = { state: saved.state }; continue; }
      const fctx = Object.assign({}, ctx, { toys });
      // El objeto vivo manda sobre lo guardado: una pelota rodando, un juguete que se arrastra o vuelve, o uno ya
      // colocado en un lugar válido, se conserva tal cual (nunca se reemplaza por otro: no se duplica ni "vuelve").
      const old = (prev || []).find((t) => t.kind === kind);
      // La pelota que rodó vale donde pudo quedar quieta (restOk, más permisivo que toyFits): si no, en la próxima
      // sincronización "volvía" sola a su lugar de inicio.
      const fits = (p, self) => toyFits(kind, p, fctx) || (kind === 'ball' && restOk(self || { kind }, p, fctx));
      if (old && (old.roll || old.moving || old.back || fits({ x: old.x, y: old.y }, old))) {
        toys.push(old);
        const at = old.roll ? old.roll.to : { x: old.x, y: old.y };
        out[kind] = propOf(kind, at.x, at.y);
        if (!saved || saved.x !== out[kind].x || saved.y !== out[kind].y) changed = true;
        continue;
      }
      let p = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && fits({ x: saved.x, y: saved.y }) ? { x: saved.x, y: saved.y } : null;
      if (!p) { p = place(kind, fctx); changed = true; }
      if (!p) { if (disc) out[kind] = { state: 'stored' }; continue; } // sin lugar: a la canasta (la canasta, no está)
      toys.push(make(kind, p.x, p.y));
      out[kind] = propOf(kind, p.x, p.y);
    }
    return { toys, props: out, changed };
  }
  const byKind = (toys, kind) => (toys || []).find((t) => t.kind === kind) || null;

  // ---- Pelota: rodar por suelo válido ----
  // ¿Puede rodar en línea recta de `from` a `to`? Suelo transitable de su zona todo el camino, sin pasar sobre
  // una cama, otro juguete, un punto de interacción de los lugares ni la entrada de una rampa.
  // ctx: { nav, map, mats, toys, zone }
  function rollClear(ball, to, ctx) {
    const nav = ctx.nav, zone = ctx.zone || 'pradera', from = { x: ball.x, y: ball.y };
    if (!nav.walkable(to.x, to.y, zone) || !nav.segmentClear(from.x, from.y, to.x, to.y, [zone])) return false;
    const segDist = (p) => { const dx = to.x - from.x, dy = to.y - from.y, L = dx * dx + dy * dy; const k = L ? Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.y - from.y) * dy) / L)) : 0; return Math.hypot(p.x - (from.x + k * dx), p.y - (from.y + k * dy)); };
    if ((ctx.mats || []).some((m) => segDist({ x: m.x, y: m.y - 10 }) < BALL.matGap)) return false;
    if ((ctx.toys || []).some((t) => t !== ball && segDist(t) < BALL.toyGap + KINDS[t.kind].foot)) return false;
    const spots = (ctx.map.pois || []).flatMap((q) => (q.spots && q.spots.length ? q.spots : [q]));
    // Ni el recorrido ni el final pasan cerca de un punto de interacción de los lugares (ahí puede haber otra).
    if (spots.some((s) => segDist(s) < BALL.spotGap)) return false;
    return restOk(ball, to, ctx);
  }
  // ¿Puede quedar quieta en `p` una pelota que rodó? Más permisivo que colocar un juguete (toyFits): suelo
  // transitable bajo ella, algún costado transitable para volver a usarla (nunca inaccesible), lejos de las camas,
  // sin tocar otro juguete y fuera de la entrada de una rampa y del lugar donde nacen.
  function restOk(ball, p, ctx) {
    const nav = ctx.nav, map = ctx.map;
    for (let y = p.y - 4; y <= p.y + 2; y += 2) for (let x = p.x - 6; x <= p.x + 6; x += 2) if (!nav.walkable(x, y, 'pradera')) return false;
    if (![-BALL.beside, BALL.beside].some((dx) => nav.walkable(p.x + dx, p.y + 1, 'pradera'))) return false;
    if ((ctx.mats || []).some((m) => Math.hypot(m.x - p.x, m.y - 10 - p.y) < BALL.restMat)) return false;
    if ((ctx.toys || []).some((t) => t !== ball && Math.hypot(t.x - p.x, t.y - p.y) < BALL.restToy + KINDS[t.kind].foot)) return false;
    if ((map.links || []).some((l) => l.path.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < BALL.restLink))) return false;
    return !(map.spawn && Math.hypot(map.spawn.x - p.x, map.spawn.y - p.y) < BALL.restSpawn);
  }
  // Empieza a rodar (desde ya, o desde `at`) hasta `to`. Al llegar, un rebote corto y queda en reposo ahí.
  function kick(ball, to, at) {
    const dur = (Math.hypot(to.x - ball.x, to.y - ball.y) / BALL.speed) * 1000;
    ball.roll = { from: { x: ball.x, y: ball.y }, to: { x: to.x, y: to.y }, start: at, dur, flip: to.x < ball.x };
    ball.anim = { name: 'rolling', start: at, flip: to.x < ball.x };
  }
  // Termina el rodar ya (al salir de la granja o si lo agarran): queda donde iba.
  function settleBall(ball) {
    if (!ball.roll) return false;
    ball.x = ball.roll.to.x; ball.y = ball.roll.to.y; ball.roll = null; ball.anim = null;
    return true;
  }

  // ---- Animaciones temporales ----
  // play(t, 'squeeze', now, { flip }) — una vez; los que tienen 'sway' (muñeco) siguen con el balanceo.
  function play(toy, name, at, o) { toy.anim = { name, start: at, flip: !!(o && o.flip) }; }
  // Avanza lo que se mueve (la pelota). Devuelve eventos de ahora: [{ toy, type: 'stopped' }].
  function update(toys, now) {
    const events = [];
    // (v1.16) La canasta se llena con lo que tiene guardado (t.stored, lo pone la granja); sin ese dato, como en
    // v1.15, con los juguetes que tiene al lado.
    for (const t of toys || []) if (t.kind === 'basket') t.fill = Number.isFinite(t.stored) ? t.stored : basketFill(toys, t);
    for (const t of toys || []) {
      if (t.appear && now >= t.appear.until) t.appear = null; // (v1.16) terminó de materializarse: ya se usa
      if (t.roll) {
        const r = t.roll, k = Math.max(0, Math.min(1, (now - r.start) / r.dur));
        if (now >= r.start) { t.x = r.from.x + (r.to.x - r.from.x) * k; t.y = r.from.y + (r.to.y - r.from.y) * k; }
        if (k >= 1) { t.x = r.to.x; t.y = r.to.y; t.roll = null; t.anim = { name: 'bounce', start: now, until: now + BALL.bounceMs, flip: r.flip }; events.push({ toy: t, type: 'stopped' }); }
      }
      const a = t.anim;
      if (!a) continue;
      if (a.until != null && now >= a.until) { t.anim = null; continue; }
      const row = KINDS[t.kind].rows[a.name];
      if (row && !row.loop && a.until == null && now >= a.start + (FRAMES * 1000) / row.fps) {
        // El muñeco, después de un golpe, se balancea una vez y vuelve al reposo.
        t.anim = t.kind === 'dummy' && (a.name === 'light' || a.name === 'heavy') ? { name: 'sway', start: a.start + (FRAMES * 1000) / row.fps, flip: a.flip } : null;
      }
    }
    return events;
  }
  // ¿Se está moviendo o animando algo? (para pedir más fps)
  const busy = (toys, now) => (toys || []).some((t) => t.roll || t.moving || t.back || t.appear || (t.anim && (t.anim.until == null || now < t.anim.until) && !KINDS[t.kind].rows[t.anim.name].still));

  // Frame en `now`: { row, col, flip }.
  function frameOf(t, now, gust) {
    const K = KINDS[t.kind];
    let a = t.anim;
    if (!a && t.kind === 'pinwheel') a = { name: gust ? 'wind' : 'breeze', start: 0 };
    if (!a && t.kind === 'basket') a = { name: basketState(t), start: 0 };
    if (!a) return { row: K.rows.rest ? K.rows.rest.row : 0, col: 0, flip: false };
    const R = K.rows[a.name];
    if (!R) return { row: 0, col: 0, flip: false };
    if (R.still) return { row: R.row, col: 0, flip: !!a.flip };
    const f = Math.floor(((now - a.start) * R.fps) / 1000);
    return { row: R.row, col: R.loop ? ((f % FRAMES) + FRAMES) % FRAMES : Math.max(0, Math.min(FRAMES - 1, f)), flip: !!a.flip };
  }

  // ---- Arrastre ----
  // Área para agarrar cada uno: todo el dibujo (celda alrededor del anclaje) recortada a lo que ocupa.
  // Respaldo si no se puede medir la hoja (sin canvas, p. ej. pruebas en Node): [izq, der, arriba, abajo] desde el anclaje.
  const GRAB_FALLBACK = { ball: [10, 10, 14, 6], plush: [16, 16, 28, 4], pinwheel: [12, 12, 34, 4], dummy: [18, 18, 44, 6], basket: [18, 18, 22, 4] };
  const GRAB = Object.assign({}, GRAB_FALLBACK);
  // Caja de agarre = lo que realmente dibuja la hoja: la unión de los píxeles opacos de todas sus celdas, medida
  // desde el anclaje (así el área de agarre coincide con el dibujo y no con números a ojo). Se hace una vez, al cargar.
  function measureGrab(kind) {
    const img = images[kind], K = KINDS[kind];
    if (!img || typeof document === 'undefined') return null;
    const W = img.width, H = img.height, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, W, H).data;
    let l = 0, r = 0, u = 0, d = 0, any = false;
    for (let cy = 0; cy + K.cell <= H; cy += K.cell) for (let cx = 0; cx + K.cell <= W; cx += K.cell) {
      let x0 = K.cell, x1 = -1, y0 = K.cell, y1 = -1;
      for (let y = 0; y < K.cell; y++) for (let x = 0; x < K.cell; x++) {
        if (px[((cy + y) * W + cx + x) * 4 + 3] === 0) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (x1 < 0) continue;
      any = true;
      l = Math.max(l, K.anchor[0] - x0); r = Math.max(r, x1 + 1 - K.anchor[0]);
      u = Math.max(u, K.anchor[1] - y0); d = Math.max(d, y1 + 1 - K.anchor[1]);
    }
    return any ? [l, r, u, d] : null;
  }
  function measureGrabs() {
    for (const k of ORDER) { const m = measureGrab(k); if (m) GRAB[k] = m; }
  }
  // Canasta: 0 = vacía, 1 = parcial, 2 = llena. Cuenta los otros juguetes que están a su alcance.
  const basketFill = (toys, b) => (toys || []).filter((o) => o !== b && o.kind !== 'basket' && Math.hypot(o.x - b.x, o.y - b.y) <= BASKET.radius).length;
  const basketState = (t) => (t.fill >= 2 ? 'full' : t.fill === 1 ? 'partial' : 'empty');
  // pad: margen extra en píxeles del mapa alrededor del dibujo (con el dedo, ver farmScreen.toyAtPoint).
  function toyAt(toys, x, y, pad = 0) {
    let best = null, bd = Infinity;
    for (const t of toys || []) {
      const [l, r, u, d] = GRAB[t.kind], tx = t.dx != null ? t.dx : t.x, ty = t.dy != null ? t.dy : t.y;
      if (x < tx - l - pad || x > tx + r + pad || y < ty - u - pad || y > ty + d + pad) continue;
      const dist = Math.hypot(x - tx, y - (ty - u / 2));
      if (dist < bd) { bd = dist; best = t; }
    }
    return best;
  }
  // Destino válido para soltarlo: el punto o el válido más cercano a menos de `radius`.
  // (v1.15) Permisivo: si no hay nada a `radius`, se busca hasta 120 px; gana el más cercano, así que si choca con
  // otro juguete o una cama queda justo al lado en vez de volver.
  function dropPoint(toy, p, ctx, radius = 36) {
    const c = Object.assign({}, ctx, { toys: (ctx.toys || []).filter((o) => o !== toy) });
    if (toyFits(toy.kind, p, c)) return { x: Math.round(p.x), y: Math.round(p.y) };
    return fitNear(toy.kind, p, c, radius) || (radius >= 36 ? fitNear(toy.kind, p, c, 120, 6) : null);
  }

  // ---- Dibujo ----
  // Elementos ordenados por su base con las mascotas ({ y, draw }): un juguete delante o detrás según dónde están.
  function items(toys, now, view, gust) {
    const out = [];
    for (const t of toys || []) {
      const img = images[t.kind];
      if (!img) continue;
      const K = KINDS[t.kind], s = view.scale, tx = t.dx != null ? t.dx : t.x, ty = t.dy != null ? t.dy : t.y;
      // (v1.16) Materializándose: no se ve hasta el destello (antes lo dibuja world/farmDiscovery.js) y aparece
      // en un instante corto.
      const ap = t.appear && now < t.appear.until ? t.appear : null;
      const alpha = ap ? Math.max(0, Math.min(1, (now - ap.reveal) / 120)) : 1;
      if (alpha <= 0) continue;
      const lift = t.moving ? 6 : 0; // levantado mientras se arrastra
      // Al soltarlo, rebota un instante (mismo tiempo y altura que las mascotas al aterrizar).
      const land = t.landAt != null && now >= t.landAt && now - t.landAt < LAND.ms ? Math.sin(((now - t.landAt) / LAND.ms) * Math.PI) * LAND.px : 0;
      const x = (tx - K.anchor[0] - view.camX) * s, y = (ty - K.anchor[1] - lift - view.camY + land) * s, w = K.cell * s;
      if (x > view.width || y > view.height || x + w < 0 || y + w < 0) continue;
      const fr = frameOf(t, now, gust ? gust(t.x, t.y, now) : false);
      const paint = (ctx) => {
        if (lift) { ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#0b1220'; ctx.beginPath(); ctx.ellipse(Math.round((tx - view.camX) * s), Math.round((ty - view.camY) * s), K.foot * s * 0.8, 3 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
        if (!fr.flip) { ctx.drawImage(img, fr.col * K.cell, fr.row * K.cell, K.cell, K.cell, Math.round(x), Math.round(y), w, w); return; }
        // Espejado alrededor del anclaje (la base queda en su lugar).
        ctx.save();
        ctx.translate(Math.round((tx - view.camX) * s), 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, fr.col * K.cell, fr.row * K.cell, K.cell, K.cell, Math.round(-K.anchor[0] * s), Math.round(y), w, w);
        ctx.restore();
      };
      out.push({ y: ty, toy: t, draw: (ctx) => {
        if (alpha >= 1) { paint(ctx); return; }
        ctx.save(); ctx.globalAlpha = alpha; paint(ctx); ctx.restore();
      } });
    }
    return out;
  }

  window.FarmToys = { DISCOVERABLE, propOf, make, KINDS, ORDER, HOME, BALL, BASKET, LAND, PLACE, GRAB, images, load, useSpots, toyFits, fitNear, assignToys, byKind, rollClear, kick, settleBall, play, update, busy, frameOf, toyAt, dropPoint, items, basketFill, basketState };
})();
