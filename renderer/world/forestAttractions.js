// Atracciones del Bosque de Datos (v1.18, Into Data Forest, fase H): lo que está siempre en un lugar del bosque, no
// se descubre ni se guarda, y las mascotas usan como un punto de interés más (world/petBehavior.js).
//
//   picnic     rincón de picnic (claro): una manta con dos almohadones y una canasta. Plano: se dibuja en el suelo,
//              debajo de las mascotas, que se sientan encima.
//   monument   monumento de datos antiguo (ribera; hasta v1.19 en el claro): una piedra con marcas. Una mascota se acerca, la toca, las marcas
//              se encienden en cian, suben partículas de datos y suena un acorde; después vuelve al reposo y no se
//              puede volver a despertar hasta que pase su pausa (COOLDOWN).
//   dock       muelle (ribera): plano, como la manta, a la escala del bote (BOAT.scale).
//   boat       bote (ribera, fase H2): amarrado al pie del muelle. Una mascota sube (petBehavior → onAttraction →
//              board), camina por el muelle, salta adentro y el bote da una vuelta corta por waypoints fijos
//              (map.boat.route) con su vaivén y su estela; vuelve, baja y sigue con lo suyo. Ver "Bote" más abajo.
//
// Hoja: assets/sprites/world/forest_attractions.png (512 × 384, celdas de 128): fila 0 el muelle, 1 el picnic, 2 el
// monumento (columna 0 en reposo; 1 y 3 marcas a media luz; 2 marcas encendidas). Las tres con la base en y = 112 de
// la celda. Se dibuja a SCALE (0.5): 1 px de la hoja = 1 px de pantalla, como el resto del mundo a VIEW_SCALE 2.
//
// Y el enjambre de luciérnagas (ribera, map.swarm): procedural, en un solo lugar, aparece de a poco al caer la noche
// y no cuesta nada fuera de cuadro ni de día.
//
// Bote: assets/sprites/world/forest_boat.png (512 × 256, celdas de 128): columnas por rumbo (0 SO, 1 SE, 2 NE, 3 NO:
// hacia dónde va la proa en pantalla), fila 0 quieto y fila 1 el mismo rumbo escorado (el vaivén). El casco centrado
// en (64, 64) de la celda, que se apoya en su punto del mapa.
//
// Nada de esto se guarda: el estado de una atracción (encendida, en pausa, el paseo en curso) vive en su objeto, que
// la granja arma al entrar a la sección (instances) y descarta al salir. La mascota que pasea nunca deja la tierra:
// su lugar (agent) queda en la punta del muelle y sólo su dibujo va por el muelle y el bote (passenger), así que no
// hay nada que restaurar si el paseo se corta (volver a casa, cambiar de sección, recargar, evolucionar, cuidados).
(function () {
  const SHEET = { src: 'sprites/world/forest_attractions.png', cell: 128, anchor: [64, 112] };
  const SCALE = 0.5;
  const KINDS = {
    dock: { row: 0, ground: true, scale: 0.4 },  // a la escala del bote (ver BOAT): el río es angosto
    picnic: { row: 1, ground: true, scale: 0.6 }, // (v1.19.1) un poco más grande que el resto (SCALE)
    monument: { row: 2, ground: false },
    boat: { boat: true }                         // no está en map.attractions: sale de map.boat (instances)
  };
  // Monumento: cuánto dura encendido (ms), en qué orden se ven sus columnas, cuánto espera para volver a despertarse
  // y sus partículas. glow: dónde están las marcas, desde la base (px del mapa).
  const MONUMENT = {
    activeMs: 2600,
    frames: [[0, 1], [220, 2], [2000, 3], [2400, 0]],  // [desde ms, columna]
    cooldownMs: 45000,
    particles: 14, riseMs: 1600, rise: 26, glow: { dy: -24, rx: 11, ry: 17 }
  };
  // Luciérnagas del claro de la ribera: n bichos que derivan en una elipse (rx, ry) alrededor de (x, y).
  const SWARM = { minNight: 0.3, fullNight: 0.7, core: '#f2ffa0', glow: '#b6f05a', glowAlpha: 0.55 };

  // Bote. scale: el río de la ribera es angosto; a 0.4 el casco entero (cada rumbo, quieto y escorado) entra en el agua
  // en todo el recorrido (a 0.5 sólo cabía en un charco). Paseo: camina el muelle a walkSpeed (px del mapa/s), salta
  // (hopMs, hopLift px), se acomoda (settleMs), pasea rideMs (25–40 s con el resto), se acomoda, salta y vuelve.
  // rockMs: período del vaivén (alterna las filas) y bob, cuánto sube y baja (px del mapa). passenger: tamaño máximo
  // de la pasajera a bordo (px de pantalla; una grande se achica un rato, sólo al dibujarla) y sus pies bajo el centro
  // del casco (dy, px del mapa); front: desde qué fila de la celda el casco se vuelve a dibujar delante (la borda).
  // wake: una onda del agua detrás de la popa cada everyMs. Un paseo cortado vuelve solo al amarre por su recorrido, a
  // returnSpeed. cooldownMs: pausa entre paseos. waterEveryMs: el agua suena cada tanto mientras pasea.
  const BOAT = {
    src: 'sprites/world/forest_boat.png', cell: 128, anchor: [64, 64], scale: 0.4, restCol: 1,
    walkSpeed: 24, hopMs: 520, hopLift: 9, settleMs: 800, rideMs: 30000,
    rockMs: 1500, bob: 0.5,
    passenger: { maxH: 58, maxW: 66, dy: 4 }, front: 65,
    wake: { everyMs: 700, back: 13 }, returnSpeed: 36,
    cooldownMs: 20000, waterEveryMs: 7000
  };

  const images = {};
  let loading = null;
  function load(loadImage, base) {
    if (loading) return loading;
    const url = (src) => (base ? new URL(`../assets/${src}`, base).href : `../assets/${src}`);
    const one = (key, src) => loadImage(url(src)).then((img) => { images[key] = img; })
      .catch((e) => console.warn(`[forestAttractions] no se pudo cargar ${src}: no se dibuja`, e));
    loading = Promise.all([one('sheet', SHEET.src), one('boat', BOAT.src)]);
    return loading;
  }

  // Las atracciones de un mapa, listas para usar (una vez por entrada a la sección). El bote, si el mapa tiene uno,
  // amarrado y libre.
  function instances(map) {
    const out = ((map && map.attractions) || []).filter((a) => KINDS[a.kind]).map((a) => Object.assign({}, a, { activeAt: null, readyAt: 0 }));
    const b = map && map.boat;
    if (b) out.push({ kind: 'boat', x: b.moor.x, y: b.moor.y, def: b, route: routeOf(b.route), ride: null, back: null, readyAt: 0, restCol: BOAT.restCol });
    return out;
  }

  // ---- Monumento ----
  const isActive = (a, now) => a.activeAt != null && now >= a.activeAt && now < a.activeAt + MONUMENT.activeMs;
  // ¿Se puede usar ahora? (el monumento fuera de su pausa; el bote amarrado, libre y fuera de su pausa)
  const ready = (a, now) => (a.kind === 'boat' ? !a.ride && !a.back : !isActive(a, now)) && now >= (a.readyAt || 0);
  // Despierta (si puede): las marcas se encienden en `at`. Devuelve si se despertó.
  function activate(a, at) {
    if (!a || a.kind !== 'monument' || !ready(a, at)) return false;
    a.activeAt = at;
    a.readyAt = at + MONUMENT.activeMs + MONUMENT.cooldownMs;
    return true;
  }
  function columnOf(a, now) {
    if (a.kind !== 'monument' || a.activeAt == null || now < a.activeAt || now >= a.activeAt + MONUMENT.activeMs) return 0;
    const ms = now - a.activeAt;
    let col = 0;
    for (const [from, c] of MONUMENT.frames) if (ms >= from) col = c;
    return col;
  }
  // ¿Algo se está moviendo? (para pedir fps a la granja)
  const busy = (list, now) => (list || []).some((a) => isActive(a, now) || (a.kind === 'boat' && !!(a.ride || a.back)));

  // ---- Dibujo ----
  function placed(a, view) {
    const s = view.scale * (KINDS[a.kind].scale || SCALE), w = SHEET.cell * s;
    const x = Math.round((a.x - view.camX) * view.scale - SHEET.anchor[0] * s), y = Math.round((a.y - view.camY) * view.scale - SHEET.anchor[1] * s);
    const seen = !(x > view.width || y > view.height || x + w < 0 || y + w < 0);
    return { x, y, w, seen };
  }
  function paint(ctx, a, now, view) {
    const img = images.sheet, p = placed(a, view);
    if (!img || !p.seen) return;
    const K = KINDS[a.kind];
    ctx.drawImage(img, columnOf(a, now) * SHEET.cell, K.row * SHEET.cell, SHEET.cell, SHEET.cell, p.x, p.y, p.w, p.w);
  }
  // Las planas (manta, muelle): debajo de todo, como las mantas de la granja.
  function drawGround(ctx, list, now, view) {
    for (const a of list || []) if (KINDS[a.kind].ground) paint(ctx, a, now, view);
  }
  // Las que tienen alto (el monumento, el bote): por su base, delante o detrás de las mascotas ({ y, draw }). El bote
  // con pasajera: el casco detrás de ella y su borda delante (boatItems).
  function items(list, now, view) {
    const out = [];
    for (const a of list || []) {
      if (a.kind === 'boat') { out.push(...boatItems(a, now, view)); continue; }
      if (KINDS[a.kind].ground || !images.sheet || !placed(a, view).seen) continue;
      out.push({ y: a.y, attraction: a, draw: (ctx) => paint(ctx, a, now, view) });
    }
    return out;
  }

  // ---- Bote ----
  // El recorrido: sus puntos y la distancia acumulada hasta cada uno.
  function routeOf(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    return { pts, cum, len: cum[cum.length - 1] };
  }
  // Dónde está a s px del comienzo, y hacia dónde va (el tramo).
  function along(r, s) {
    const d = Math.max(0, Math.min(r.len, s));
    let i = 1;
    while (i < r.pts.length - 1 && r.cum[i] < d) i++;
    const p = r.pts[i - 1], q = r.pts[i], seg = r.cum[i] - r.cum[i - 1] || 1, k = (d - r.cum[i - 1]) / seg;
    return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, dx: q.x - p.x, dy: q.y - p.y };
  }
  // Columna de la hoja para un rumbo en pantalla (0 SO, 1 SE, 2 NE, 3 NO).
  const colOf = (dx, dy) => (dy >= 0 ? (dx < 0 ? 0 : 1) : (dx > 0 ? 2 : 3));
  const lastCol = (r) => { const n = r.pts.length; return colOf(r.pts[n - 1].x - r.pts[n - 2].x, r.pts[n - 1].y - r.pts[n - 2].y); };
  // Camino por el muelle: de la playa (board, o donde quedó parada al llegar: r.from) por la tabla (deck) hasta su
  // punta sobre el agua.
  const deckPath = (def, r) => [(r && r.from) || def.board, ...def.deck];
  const pathLen = (pts) => pts.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - pts[i].x, q.y - pts[i].y), 0);
  function pointOn(pts, k) {
    const total = pathLen(pts), r = routeOf(pts), p = along(r, total * Math.max(0, Math.min(1, k)));
    return p;
  }
  // Los tiempos de un paseo (ms desde que sube): t1 llega a la punta del muelle, t2 cae en el bote, t3 zarpa, t4
  // vuelve al amarre, t5 salta, t6 pisa el muelle, end en la playa.
  function timeline(def) {
    const walkMs = Math.round((pathLen(deckPath(def)) / BOAT.walkSpeed) * 1000);
    const t1 = walkMs, t2 = t1 + BOAT.hopMs, t3 = t2 + BOAT.settleMs, t4 = t3 + BOAT.rideMs, t5 = t4 + BOAT.settleMs, t6 = t5 + BOAT.hopMs;
    return { walkMs, t1, t2, t3, t4, t5, t6, end: t6 + walkMs };
  }
  // Avance por el recorrido (0 … 1 del paseo → 0 … 1 del camino): arranca y llega despacio, sin frenar del todo.
  const ease = (u) => u - (0.6 * Math.sin(2 * Math.PI * u)) / (2 * Math.PI);

  // Sube una mascota (petId) en `at`. k: su escala a bordo (1 = la de siempre; la calcula la granja con su sprite);
  // from: dónde está parada (su lugar, junto a la punta del muelle), de donde arranca a caminar.
  // Devuelve el paseo ({ ms, rideAt, rideEnd, cues: [{ name, at, x, y }] }: cuánto dura todo, cuándo zarpa y vuelve
  // y sus sonidos) o null si el bote no está libre.
  function board(a, petId, at, k, from) {
    if (!a || a.kind !== 'boat' || !ready(a, at)) return null;
    const T = timeline(a.def);
    a.ride = { petId, at, T, k: k > 0 ? Math.min(1, k) : 1, from: from ? { x: from.x, y: from.y } : null };
    const cues = [{ name: 'woodCreak', at: at + T.t2 }];
    for (let ms = T.t3; ms < T.t4 - 2000; ms += BOAT.waterEveryMs) cues.push({ name: 'boatWater', at: at + ms });
    cues.push({ name: 'boatWater', at: at + T.t4 - 600 }, { name: 'woodCreak', at: at + T.t6 });
    for (const c of cues) { const p = boatPose(a, c.at); c.x = Math.round(p.x); c.y = Math.round(p.y); }
    return { ms: T.end, rideAt: at + T.t3, rideEnd: at + T.t4, cues };
  }
  // Cuánto anduvo (px del recorrido) en `now`.
  function rideS(a, now) {
    const r = a.ride;
    if (r) {
      const ms = now - r.at, T = r.T;
      if (ms < T.t3) return 0;
      if (ms >= T.t4) return a.route.len;
      return a.route.len * ease((ms - T.t3) / BOAT.rideMs);
    }
    if (a.back) return Math.min(a.route.len, a.back.s + (BOAT.returnSpeed * (now - a.back.at)) / 1000);
    return 0;
  }
  // El bote en `now`: { x, y (con el vaivén), col, row, moving, dx, dy }.
  function boatPose(a, now) {
    const r = a.ride, s = rideS(a, now), p = along(a.route, s);
    const moving = (r ? now - r.at >= r.T.t3 && now - r.at < r.T.t4 : !!a.back) && s > 0 && s < a.route.len;
    let col = a.restCol;
    if (moving) col = colOf(p.dx, p.dy);
    else if (s >= a.route.len && (r || a.back)) col = lastCol(a.route);
    // Con alguien a bordo, se mece (filas 0 y 1) y sube y baja apenas; vacío y amarrado, quieto (no pide frames).
    const ms = r ? now - r.at : 0, aboard = r && ms >= r.T.t2 - BOAT.hopMs / 2 && ms < r.T.t5 + BOAT.hopMs / 2;
    const ph = aboard ? (ms / BOAT.rockMs) * Math.PI * 2 : 0;
    return { x: p.x, y: p.y + (aboard ? Math.sin(ph) * BOAT.bob : 0), col, row: aboard && Math.sin(ph) < -0.35 ? 1 : 0, moving, dx: p.dx, dy: p.dy };
  }
  // La pasajera en `now` (o null): dónde se dibujan sus pies { x, y, lift (px del mapa sobre ellos) }, k (0 … 1: de
  // su escala de siempre a la de a bordo), walking y dir (por el muelle: -1 hacia la izquierda, 1 a la derecha),
  // inBoat (se dibuja con el bote: detrás de la borda) y front (la borda la tapa ya).
  function passenger(a, now) {
    const r = a.ride;
    if (!r) return null;
    const ms = now - r.at, T = r.T, deck = deckPath(a.def, r), tip = deck[deck.length - 1];
    const seat = () => { const b = boatPose(a, now); return { x: b.x, y: b.y + BOAT.passenger.dy, depth: b.y }; };
    const walk = (k, back) => {
      const p = pointOn(deck, back ? 1 - k : k);
      return { x: p.x, y: p.y, lift: 0, k: back ? 1 - k : k, walking: true, dir: (back ? -p.dx : p.dx) < 0 ? -1 : 1, inBoat: false, front: false, depth: p.y };
    };
    if (ms < 0) return null;
    if (ms < T.t1) return walk(ms / T.walkMs, false);
    if (ms < T.t2 || (ms >= T.t5 && ms < T.t6)) {
      const out = ms >= T.t5, q = out ? (ms - T.t5) / BOAT.hopMs : (ms - T.t1) / BOAT.hopMs, s = seat();
      const from = out ? s : tip, to = out ? tip : s;
      return { x: from.x + (to.x - from.x) * q, y: from.y + (to.y - from.y) * q, lift: Math.sin(Math.PI * q) * BOAT.hopLift, k: 1, walking: false,
        dir: to.x < from.x ? -1 : 1, inBoat: true, front: out ? q < 0.4 : q > 0.6, depth: s.depth };
    }
    if (ms < T.t5) { const s = seat(); return { x: s.x, y: s.y, lift: 0, k: 1, walking: false, dir: 0, inBoat: true, front: true, depth: s.depth }; }
    if (ms < T.end) return walk((ms - T.t6) / T.walkMs, true);
    return null;
  }
  // Avanza el bote: termina un paseo cumplido (queda en el amarre con el rumbo de llegada) o la vuelta de uno cortado.
  // Devuelve 'done' o 'back' si alguno terminó ahora.
  function stepBoat(a, now) {
    if (!a || a.kind !== 'boat') return null;
    if (a.ride && now - a.ride.at >= a.ride.T.end) {
      a.restCol = lastCol(a.route); a.ride = null; a.readyAt = now + BOAT.cooldownMs;
      return 'done';
    }
    if (a.back && rideS(a, now) >= a.route.len) { a.restCol = lastCol(a.route); a.back = null; a.readyAt = Math.max(a.readyAt, now + BOAT.cooldownMs); return 'back'; }
    return null;
  }
  // Corta el paseo (la pasajera ya no está: la levantaron, se durmió, evolucionó, la llaman los cuidados…). Si el bote
  // estaba afuera, vuelve solo al amarre por su recorrido (sin pasajera).
  function endRide(a, now) {
    if (!a || !a.ride) return false;
    const s = rideS(a, now), ms = now - a.ride.at, out = ms >= a.ride.T.t3 && s < a.route.len;
    if (out && s > 0) a.back = { s, at: now };
    else if (s >= a.route.len) a.restCol = lastCol(a.route);
    a.ride = null;
    a.readyAt = now + BOAT.cooldownMs;
    return true;
  }
  // Una onda detrás de la popa (mientras navega): dónde, o null.
  function wakePoint(a, now) {
    if (!a || a.kind !== 'boat') return null;
    const p = boatPose(a, now);
    if (!p.moving) return null;
    const n = Math.hypot(p.dx, p.dy) || 1;
    return { x: p.x - (p.dx / n) * BOAT.wake.back, y: p.y - (p.dy / n) * BOAT.wake.back * 0.6 + 4 };
  }
  // ¿Dónde se ve el bote? (para la granja: click y cámara) { x, y, w, h } en px del mapa, el casco entero.
  function boatRect(a, now) {
    const p = boatPose(a, now), s = BOAT.scale;
    return { x: p.x - 54 * s, y: p.y - 50 * s, w: 108 * s, h: 100 * s };
  }
  function paintBoat(ctx, pose, view, front) {
    const img = images.boat;
    if (!img) return;
    const s = view.scale * BOAT.scale, w = Math.round(BOAT.cell * s);
    const x = Math.round((pose.x - view.camX) * view.scale - BOAT.anchor[0] * s), y = Math.round((pose.y - view.camY) * view.scale - BOAT.anchor[1] * s);
    if (x > view.width || y > view.height || x + w < 0 || y + w < 0) return;
    ctx.save();
    if (front) { // la borda: el mismo cuadro, sólo de la fila `front` para abajo (tapa los pies de la pasajera)
      const cut = Math.round(BOAT.front * s);
      ctx.beginPath();
      ctx.rect(x, y + cut, w, w - cut);
      ctx.clip();
    }
    ctx.drawImage(img, pose.col * BOAT.cell, pose.row * BOAT.cell, BOAT.cell, BOAT.cell, x, y, w, w);
    ctx.restore();
  }
  function boatItems(a, now, view) {
    if (!images.boat) return [];
    const pose = boatPose(a, now), p = passenger(a, now), out = [{ y: pose.y - 0.02, attraction: a, draw: (ctx) => paintBoat(ctx, pose, view, false) }];
    if (p && p.inBoat && p.front) out.push({ y: pose.y + 0.02, attraction: a, front: true, draw: (ctx) => paintBoat(ctx, pose, view, true) });
    return out;
  }
  // Estela: tres trazos de espuma que se abren detrás de la popa mientras navega (en el suelo, debajo de todo).
  function drawWake(ctx, list, now, view) {
    const s = view.scale;
    for (const a of list || []) {
      if (a.kind !== 'boat') continue;
      const p = boatPose(a, now);
      if (!p.moving) continue;
      const n = Math.hypot(p.dx, p.dy) || 1, ux = p.dx / n, uy = p.dy / n;
      ctx.save();
      ctx.fillStyle = '#e8f8ff';
      for (let i = 1; i <= 3; i++) {
        const back = 10 + i * 5, spread = i * 2.2, fl = Math.sin(now / 160 + i) * 0.5;
        for (const side of [-1, 1]) {
          const x = p.x - ux * back - uy * spread * side, y = p.y + 3 - uy * back * 0.6 + ux * spread * side * 0.5 + fl;
          ctx.globalAlpha = 0.55 - i * 0.14;
          ctx.fillRect(Math.round((x - view.camX) * s), Math.round((y - view.camY) * s), 2 * s, s);
        }
      }
      ctx.restore();
    }
  }
  // Pseudoazar estable (partículas y luciérnagas: el mismo recorrido en cada frame).
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return (h ^ (h >>> 16)) >>> 0; };
  // Luz del monumento encendido (sin teñir: se ve de noche): un halo cian sobre las marcas y partículas de datos que
  // suben y se apagan.
  function drawLights(ctx, list, now, view) {
    const s = view.scale;
    for (const a of list || []) {
      if (a.kind !== 'monument' || !isActive(a, now) || !placed(a, view).seen) continue;
      const ms = now - a.activeAt, k = ms / MONUMENT.activeMs, G = MONUMENT.glow;
      const level = Math.min(1, ms / 300) * Math.min(1, (MONUMENT.activeMs - ms) / 600);
      const cx = (a.x - view.camX) * s, cy = (a.y + G.dy - view.camY) * s;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, G.ry * s);
      g.addColorStop(0, 'rgba(120,255,255,0.55)');
      g.addColorStop(1, 'rgba(120,255,255,0)');
      ctx.globalAlpha = level * (0.75 + 0.25 * Math.sin(ms / 90));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, G.rx * s, G.ry * s, 0, 0, Math.PI * 2);
      ctx.fill();
      // Partículas: salen de las marcas a destiempo, suben derivando y se apagan.
      for (let i = 0; i < MONUMENT.particles; i++) {
        const h = hash(i, Math.round(a.x * 7 + a.y)), start = (h % 900), age = ms - start;
        if (age < 0 || age > MONUMENT.riseMs) continue;
        const q = age / MONUMENT.riseMs, ox = ((h >>> 8) % (G.rx * 2)) - G.rx, oy = ((h >>> 16) % 20) - 10;
        const x = Math.round((a.x + ox + Math.sin(q * 6 + i) * 2 - view.camX) * s), y = Math.round((a.y + G.dy + oy - q * MONUMENT.rise - view.camY) * s);
        ctx.globalAlpha = Math.sin(Math.PI * q) * (k < 0.85 ? 1 : (1 - k) / 0.15);
        ctx.fillStyle = i % 3 ? '#8ff8ff' : '#e8ffff';
        ctx.fillRect(x, y, s, s);
      }
      ctx.restore();
    }
  }

  // ---- Enjambre de luciérnagas ----
  // Cuánto se ve (0 de día … 1 de noche cerrada).
  function swarmStrength(light) {
    if (!light || light.night <= SWARM.minNight) return 0;
    return Math.min(1, (light.night - SWARM.minNight) / (SWARM.fullNight - SWARM.minNight));
  }
  const swarmSeen = (sw, view) => {
    const vw = view.width / view.scale, vh = view.height / view.scale;
    return sw.x + sw.rx + 4 >= view.camX && sw.x - sw.rx - 4 <= view.camX + vw && sw.y + sw.ry + 4 >= view.camY && sw.y - sw.ry - 12 <= view.camY + vh;
  };
  // ¿Se está viendo ahora? (para pedir los fps de efectos a la granja)
  const swarmVisible = (sw, view, light) => !!(sw && swarmStrength(light) > 0 && swarmSeen(sw, view));
  function drawSwarm(ctx, sw, now, view, light) {
    const strength = swarmStrength(light);
    if (!sw || strength <= 0 || !swarmSeen(sw, view)) return;
    const s = view.scale;
    ctx.save();
    for (let i = 0; i < sw.n; i++) {
      const h = hash(i, 31), ph = (h % 628) / 100, period = 5000 + (h % 4000);
      // Cada una deriva en una órbita propia dentro de la elipse y titila; algunas se apagan un rato.
      const t = (now + (h % period)) / period;
      const blink = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 3 + ph);
      if (blink < 0.15) continue;
      const rx = sw.rx * (0.35 + ((h >>> 8) % 65) / 100), ry = sw.ry * (0.35 + ((h >>> 16) % 65) / 100);
      const ang = t * Math.PI * 2 * (i % 2 ? 1 : -1) + ph;
      const x = Math.round((sw.x + Math.cos(ang) * rx + Math.sin(now / 900 + ph) * 3 - view.camX) * s);
      const y = Math.round((sw.y + Math.sin(ang) * ry - 6 + Math.cos(now / 1300 + ph) * 3 - view.camY) * s);
      const a = strength * blink;
      ctx.globalAlpha = a * SWARM.glowAlpha;
      ctx.fillStyle = SWARM.glow;
      ctx.fillRect(x - s, y, s, s); ctx.fillRect(x + s, y, s, s); ctx.fillRect(x, y - s, s, s); ctx.fillRect(x, y + s, s, s);
      ctx.globalAlpha = a;
      ctx.fillStyle = SWARM.core;
      ctx.fillRect(x, y, s, s);
    }
    ctx.restore();
  }

  window.ForestAttractions = { SHEET, SCALE, KINDS, MONUMENT, SWARM, BOAT, images, load, instances, isActive, ready, activate, columnOf, busy,
    drawGround, items, drawLights, swarmStrength, swarmVisible, drawSwarm,
    routeOf, along, colOf, timeline, board, boatPose, passenger, stepBoat, endRide, wakePoint, boatRect, drawWake };
})();
