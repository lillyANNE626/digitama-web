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
// (v1.18, Into Data Forest) Lo que se descubre en el Bosque de Datos y vive en casa, en dos hojas compartidas (celdas
// de 64, base en y = 54, dibujadas a scale 0.5: 1 px de la hoja = 1 px de pantalla). Cada tipo dice su fila y, si no
// son las cuatro de siempre, sus columnas (cols):
//   forest_toys.png   juguetes (category 'play'): rubberDuck (fila 0: 0 reposo, 1–5 bamboleo), bubbleMachine (fila 1:
//                     0 apagada, 1–4 encendida), xylophone (fila 2: 0 reposo, 1–4 una barra encendida cada una),
//                     mushroomCushion (fila 3: 0 neutro, 1–4 se hunde y vuelve, 2–3 lo más hundido)
//   forest_decor.png  adornos (category 'decor': ninguna mascota los usa): wildMushrooms (fila 0, quietos),
//                     dataCrystals (fila 1, brillo que sube y baja), forestLantern (fila 2: 0 apagada de día, 1–3 la
//                     llama de noche), windChimes (fila 3: 0 quietas, 1–3 se mecen con una ráfaga)
// Lo temporal nuevo también vive en el objeto: las burbujas de la máquina (t.bubbles), si el almohadón está ocupado
// (t.occupied, lo pone la granja) y la pausa de las campanitas.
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
  const FT = 'sprites/world/forest_toys.png', FDc = 'sprites/world/forest_decor.png'; // (v1.18) hojas compartidas
  const forest = (o) => Object.assign({ cell: 64, scale: 0.5, anchor: [32, 54] }, o);
  const KINDS = {
    ball: { src: 'sprites/world/ball_interactions.png', cell: 32, anchor: [16, 29], foot: 6, gap: 40, rows: { rest: { row: 0, fps: 1, still: true }, rolling: { row: 0, fps: 8, loop: true }, bounce: { row: 1, fps: 9, loop: true } } },
    plush: { src: 'sprites/world/toy_plush.png', cell: 48, anchor: [24, 40], foot: 11, gap: 44, rows: { rest: { row: 0, fps: 1, still: true }, squeeze: { row: 1, fps: 8 }, nudge: { row: 2, fps: 8 } } },
    pinwheel: { src: 'sprites/world/toy_pinwheel.png', cell: 48, anchor: [24, 40], foot: 6, gap: 44, rows: { breeze: { row: 0, fps: 4, loop: true }, wind: { row: 1, fps: 9, loop: true }, contact: { row: 2, fps: 8 } } },
    dummy: { src: 'sprites/world/toy_training_dummy.png', cell: 64, anchor: [32, 56], foot: 14, gap: 56, rows: { rest: { row: 0, fps: 1, still: true }, light: { row: 1, fps: 10 }, heavy: { row: 2, fps: 9 }, sway: { row: 3, fps: 8 } } },
    basket: { src: 'sprites/world/toy_basket.png', cell: 48, anchor: [24, 40], foot: 14, gap: 44, rows: { empty: { row: 0, fps: 1, still: true }, partial: { row: 1, fps: 1, still: true }, full: { row: 2, fps: 1, still: true } } },
    // (v1.18) Del Bosque de Datos. cols: las columnas de cada animación, en orden; hold: queda en la última hasta que
    // otra la reemplace (el almohadón hundido mientras alguien está encima; la barra del xilófono, con su `until`).
    rubberDuck: forest({ src: FT, foot: 9, gap: 40, rows: { rest: { row: 0, cols: [0], still: true }, wobble: { row: 0, cols: [1, 2, 3, 4, 5, 0], fps: 10 } } }),
    bubbleMachine: forest({ src: FT, foot: 11, gap: 44, rows: { rest: { row: 1, cols: [0], still: true }, active: { row: 1, cols: [1, 2, 3, 4], fps: 6, loop: true } } }),
    xylophone: forest({ src: FT, foot: 13, gap: 48, rows: { rest: { row: 2, cols: [0], still: true }, bar: { row: 2, cols: [1, 2, 3, 4], hold: true } } }),
    mushroomCushion: forest({ src: FT, foot: 13, gap: 44, rows: { rest: { row: 3, cols: [0], still: true }, press: { row: 3, cols: [1, 2], fps: 9, hold: true }, release: { row: 3, cols: [3, 4, 5], fps: 9 } } }),
    wildMushrooms: forest({ src: FDc, foot: 10, gap: 36, category: 'decor', rows: { rest: { row: 0, cols: [0], still: true } } }),
    dataCrystals: forest({ src: FDc, foot: 10, gap: 36, category: 'decor', rows: { rest: { row: 1, cols: [0, 1, 2, 3, 2, 1], fps: 2, loop: true } } }),
    forestLantern: forest({ src: FDc, foot: 9, gap: 36, category: 'decor', rows: { rest: { row: 2, cols: [0], still: true }, lit: { row: 2, cols: [1, 2, 3, 2], fps: 5, loop: true } } }),
    windChimes: forest({ src: FDc, foot: 12, gap: 40, category: 'decor', rows: { rest: { row: 3, cols: [0], still: true }, swing: { row: 3, cols: [1, 2, 3, 2, 1, 0], fps: 7, loop: true } } })
  };
  const FOREST_PLAY = ['rubberDuck', 'bubbleMachine', 'xylophone', 'mushroomCushion'], FOREST_DECOR = ['wildMushrooms', 'dataCrystals', 'forestLantern', 'windChimes'];
  const ORDER = ['ball', 'plush', 'pinwheel', 'dummy', 'basket'].concat(FOREST_PLAY, FOREST_DECOR);
  // (v1.16) Los que se descubren (world/farmDiscovery.js) y se guardan en la canasta; la canasta está desde el principio.
  // (v1.18) En el orden de la canasta: los juguetes (los de casa y los del bosque) y después los adornos.
  const DISCOVERABLE = ['ball', 'plush', 'pinwheel', 'dummy'].concat(FOREST_PLAY, FOREST_DECOR);
  // Los que una partida sin entradas (de antes de v1.16) ya tenía: se colocan como siempre. Los demás, sin descubrir.
  const LEGACY = ['ball', 'plush', 'pinwheel', 'dummy'];
  // (v1.18) 'play': juguetes, una mascota los usa; 'decor': adornos, sólo se miran (y se mueven, se guardan, se sacan).
  const categoryOf = (kind) => (KINDS[kind] && KINDS[kind].category) || 'play';
  const scaleOf = (kind) => (KINDS[kind] && KINDS[kind].scale) || 1;
  const colsOf = (R) => (R && R.cols) || [0, 1, 2, 3];
  // Lo que se guarda de un juguete en la granja: con su estado (v1.16) salvo la canasta.
  // (v1.20) farmId: la granja donde está ('frontier_farm' se guarda; la DigiFarm, sin marca, como antes).
  function propOf(kind, x, y, farmId) {
    if (!DISCOVERABLE.includes(kind)) return { x: Math.round(x), y: Math.round(y) };
    const o = { state: 'placed', x: Math.round(x), y: Math.round(y) };
    if (farmId === 'frontier_farm') o.farm = farmId;
    return o;
  }
  const farmOfProp = (saved) => (saved && saved.farm === 'frontier_farm' ? 'frontier_farm' : 'home');
  // (v1.20.1) Dónde se guarda el lugar de un juguete en farm.props: el de su tipo, salvo la canasta de la Granja Pradera
  // (meadowBasket: cada granja tiene su canasta, las dos con la misma colección).
  const propKey = (kind, farmId) => (kind === 'basket' && farmId === 'frontier_farm' ? 'meadowBasket' : kind);
  // Dónde aparecen por primera vez (px del mapa): lugares de la pradera y el patio verificados con la navegación
  // real (tools/sim/toys-check.js). Si alguno no es válido (por una cama o un cambio del mapa), se busca otro
  // cerca y, si no, en las áreas de abajo.
  const HOME = { ball: { x: 336, y: 352 }, plush: { x: 468, y: 356 }, pinwheel: { x: 300, y: 258 }, dummy: { x: 442, y: 304 }, basket: { x: 624, y: 368 },
    // (v1.18) Los del bosque, la primera vez que se sacan de la canasta sin canasta a mano (verificados con toyFits).
    rubberDuck: { x: 356, y: 224 }, bubbleMachine: { x: 520, y: 270 }, xylophone: { x: 578, y: 306 }, mushroomCushion: { x: 250, y: 362 },
    wildMushrooms: { x: 138, y: 384 }, dataCrystals: { x: 384, y: 358 }, forestLantern: { x: 534, y: 392 }, windChimes: { x: 320, y: 308 } };
  const AREAS = [[300, 250, 180, 120], [440, 280, 160, 100], [86, 330, 150, 64]];
  const PLACE = { margin: 4, matGap: 42, flowerGap: 30, spotGap: 30, linkGap: 34, spawnGap: 36, tries: 400 };
  // Pelota: al rodar, el recorrido no pasa a menos de matGap de una cama, toyGap (+ su tamaño) de otro juguete ni
  // spotGap de un punto de los lugares; al detenerse (restOk), las distancias rest*.
  // Canasta: lo que está a menos de radius (desde su base) cuenta como adentro. 1 → "parcial", 2 o más → "llena".
  // Tiene que superar la separación mínima entre juguetes (gap 44 en toyFits): si no, nada puede quedar "adentro".
  const BASKET = { radius: 60 };
  // Rebote al soltar un juguete (como el de las mascotas, en farmScreen): ms y píxeles del mapa.
  const LAND = { ms: 300, px: 3 };
  const BALL = { speed: 45, bounceMs: 450, beside: 14, matGap: 20, toyGap: 16, spotGap: 18, restMat: 30, restToy: 12, restLink: 26, restSpawn: 20, petGap: 32 }; // (v1.20.1) petGap: ctx.avoid
  // (v1.18) Máquina de burbujas: encendida activeMs y se apaga sola; suelta una burbuja cada everyMs (como mucho max a
  // la vez), que sube rise px en lifeMs derivando y se desvanece. Una juguetona a menos de popReach de una la revienta
  // (como mucho una cada popGapMs por máquina: el sonido no se amontona).
  // popReach: { x, y } alrededor de la cabeza (head px sobre los pies): la que está al lado de la máquina la alcanza.
  const BUBBLES = { activeMs: 7000, everyMs: 420, max: 6, lifeMs: [2200, 3200], rise: [26, 40], drift: 6, popReach: { x: 28, y: 20 }, head: 16, popGapMs: 250, nozzle: [4, -18] };
  // (v1.18) Campanitas: suenan cuando empieza una ráfaga sobre ellas, como mucho una vez cada gapMs. Linterna: se
  // enciende con la noche (light.night) desde litNight.
  const CHIMES = { gapMs: 12000 };
  const LANTERN = { litNight: 0.35, glow: { dy: -16, r: 14 } };
  // (v1.18) Cristales: de vez en cuando una chispa sube de uno (procedural, sin hoja).
  const SPARK = { everyMs: 2600, lifeMs: 900, rise: 10 };

  // ---- Imágenes ----
  // images[kind] (como siempre); (v1.18) una hoja compartida se carga una vez y la usan todos sus tipos.
  const images = {};
  let loading = null;
  function load(loadImage, base) {
    if (loading) return loading;
    const url = (src) => (base ? new URL(`../assets/${src}`, base).href : `../assets/${src}`);
    const srcs = [...new Set(ORDER.map((k) => KINDS[k].src))];
    loading = Promise.all(srcs.map((src) => loadImage(url(src)).then((img) => { for (const k of ORDER) if (KINDS[k].src === src) images[k] = img; })
      .catch((e) => console.warn(`[farmToys] no se pudo cargar ${src}: no se dibuja`, e))))
      .then(measureGrabs);
    return loading;
  }

  // ---- Colocación ----
  const near = (pts, p, gap) => pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < gap);
  // Puntos de uso alrededor de un juguete (donde se para una mascota): a los costados.
  // (v1.18) El almohadón se usa encima (su punto es él mismo); los adornos, desde el costado (sólo se miran).
  const SPOT_D = { dummy: 30, ball: 14, rubberDuck: 18, xylophone: 24, bubbleMachine: 22 };
  function useSpots(kind, p) {
    if (kind === 'mushroomCushion') return [{ x: p.x, y: p.y + 1 }];
    const d = SPOT_D[kind] || 22;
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
  // (v1.20) Otra granja (map.toyAreas: la Granja Pradera) usa sus áreas; los lugares de HOME son de la DigiFarm.
  // (v1.20.1) La canasta de un mapa con map.basket (la Granja Pradera) empieza ahí (o lo más cerca que se pueda).
  function place(kind, ctx) {
    const areas = (ctx.map && ctx.map.toyAreas) || AREAS;
    const first = kind === 'basket' && ctx.map && ctx.map.basket ? ctx.map.basket : areas === AREAS ? HOME[kind] : null;
    const home = first ? fitNear(kind, first, ctx, 60) : null;
    if (home) return { x: home.x, y: home.y };
    const rnd = ctx.random || Math.random;
    for (let t = 0; t < PLACE.tries; t++) {
      const r = areas[t % areas.length], p = { x: Math.round(r[0] + rnd() * r[2]), y: Math.round(r[1] + rnd() * r[3]) };
      if (toyFits(kind, p, ctx)) return p;
    }
    return null;
  }
  function make(kind, x, y) {
    return { id: kind, kind, x, y, anim: null, roll: null, moving: false };
  }
  // (v1.18) Enciende la máquina de burbujas (desde `at`; si ya estaba encendida, la deja encendida más tiempo).
  function startBubbles(t, at) {
    if (!t || t.kind !== 'bubbleMachine') return false;
    const on = t.anim && t.anim.name === 'active' && at < t.anim.until;
    t.anim = { name: 'active', start: on ? t.anim.start : at, until: at + BUBBLES.activeMs };
    if (!on) { t.bubbles = t.bubbles || []; t.nextBubble = at + 250; t.bubbleSeq = t.bubbleSeq || 0; }
    return true;
  }
  // (v1.18) Golpea una barra del xilófono (1–4): se enciende un instante.
  function strike(t, bar, at, ms = 280) {
    if (!t || t.kind !== 'xylophone' || !(bar >= 1 && bar <= 4)) return false;
    t.anim = { name: 'bar', col: bar, start: at, until: at + ms };
    return true;
  }

  // Juguetes de la granja desde farm.props (lo guardado). Los que faltan (partidas anteriores) o no son válidos
  // (datos rotos, una cama encima, el mapa cambió) se colocan de nuevo; los que están bien no se mueven. Una
  // instancia de cada uno. `prev`: los objetos de antes (se conservan si no cambiaron, con su estado temporal).
  // ctx: { nav, map, mats, reachable, random }. Devuelve { toys, props, changed }. Idempotente.
  // (v1.16) Sólo están en la granja los descubiertos que no están en la canasta (state 'placed'); los demás
  // (sin descubrir o guardados) no tienen objeto y su entrada se copia tal cual. Uno colocado que no tiene lugar
  // válido ni encuentra otro pasa a la canasta (nunca se pierde). Sin entrada (props crudos de antes de v1.16,
  // pruebas): como siempre, se coloca. state.js completa las entradas de toda partida guardada.
  // (v1.20) ctx.farmId: la granja que se arma ('home' sin él). Cada objeto colocado es de una sola granja (su `farm`):
  // el de la otra no tiene objeto acá y su entrada se copia tal cual. (v1.20.1) Cada granja tiene su canasta, que se
  // mueve y se guarda como cualquier juguete: la de la DigiFarm en props.basket, la de la Pradera en props.meadowBasket
  // (sin él, en map.basket). Las dos son la misma colección: nada más que su lugar es de cada granja.
  function assignToys(props, prev, ctx) {
    const toys = [], out = {}, farmId = ctx.farmId === 'frontier_farm' ? 'frontier_farm' : 'home';
    let changed = false;
    // La canasta de la otra granja: su lugar se copia tal cual (no tiene objeto acá).
    const otherBasket = propKey('basket', farmId === 'home' ? 'frontier_farm' : 'home');
    if (props && props[otherBasket]) out[otherBasket] = Object.assign({}, props[otherBasket]);
    for (const kind of ORDER) {
      const key = propKey(kind, farmId), saved = props && props[key];
      const disc = DISCOVERABLE.includes(kind);
      if (disc && saved && (saved.state === 'stored' || saved.state === 'undiscovered')) { out[kind] = { state: saved.state }; continue; }
      if (disc && saved && saved.state === 'placed' && farmOfProp(saved) !== farmId) { out[kind] = Object.assign({}, saved); continue; }
      // (v1.18) Uno que se agregó después (los del bosque) y no tiene entrada: sin descubrir, nunca regalado.
      if (disc && !saved && !LEGACY.includes(kind)) { out[kind] = { state: 'undiscovered' }; continue; }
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
        out[key] = propOf(kind, at.x, at.y, farmId);
        if (!saved || saved.x !== out[key].x || saved.y !== out[key].y) changed = true;
        continue;
      }
      let p = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && fits({ x: saved.x, y: saved.y }) ? { x: saved.x, y: saved.y } : null;
      if (!p) { p = place(kind, fctx); changed = true; }
      if (!p) { if (disc) out[kind] = { state: 'stored' }; continue; } // sin lugar: a la canasta (la canasta, no está)
      toys.push(make(kind, p.x, p.y));
      out[key] = propOf(kind, p.x, p.y, farmId);
    }
    // (v1.18) En el mismo orden que el guardado (state.js: los que se descubren y la canasta al final).
    const ordered = {};
    for (const k of DISCOVERABLE.concat(['basket', 'meadowBasket'])) if (k in out) ordered[k] = out[k];
    return { toys, props: ordered, changed };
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
    // (v1.20.1) Ni junto a otra que está quieta (descansando, mirando): la que la patea la corre por esa línea.
    if ((ctx.avoid || []).some((p) => segDist(p) < BALL.petGap)) return false;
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
  // (v1.18) env (opcional): { pets: [{ x, y, playful }], gust(x, y, now) } → también burbujas que nacen, suben y
  // revientan ({ type: 'pop', x, y, by }), el almohadón que se hunde o se recupera, y las campanitas ({ type: 'chime' }).
  function update(toys, now, env) {
    const events = [];
    for (const t of toys || []) {
      if (t.kind === 'bubbleMachine') updateBubbles(t, now, env, events);
      else if (t.kind === 'mushroomCushion') {
        // Ocupado (t.occupied, de la granja): se hunde y queda hundido; libre: vuelve a su forma.
        const occ = !!t.occupied, pressed = t.anim && t.anim.name === 'press';
        if (occ && !pressed) t.anim = { name: 'press', start: now };
        else if (!occ && pressed) t.anim = { name: 'release', start: now };
      } else if (t.kind === 'windChimes' && env && env.gust) {
        const g = !!env.gust(t.x, t.y, now);
        if (g && !t.gusting && !t.moving && now >= (t.chimeReady || 0)) { t.chimeReady = now + CHIMES.gapMs; events.push({ toy: t, type: 'chime', x: t.x, y: t.y }); }
        t.gusting = g;
      }
    }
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
      const row = KINDS[t.kind].rows[a.name], n = colsOf(row).length;
      if (row && !row.loop && !row.hold && a.until == null && now >= a.start + (n * 1000) / row.fps) {
        // El muñeco, después de un golpe, se balancea una vez y vuelve al reposo.
        t.anim = t.kind === 'dummy' && (a.name === 'light' || a.name === 'heavy') ? { name: 'sway', start: a.start + (n * 1000) / row.fps, flip: a.flip } : null;
      }
    }
    return events;
  }
  // (v1.18) Burbujas: nacen de la boquilla mientras la máquina está encendida; suben y se desvanecen. Una juguetona
  // cerca de una la revienta. Sin la máquina encendida, las que quedan terminan su vida y no nacen más.
  function updateBubbles(t, now, env, events) {
    const B = BUBBLES, list = t.bubbles || (t.bubbles = []);
    const on = t.anim && t.anim.name === 'active' && now >= t.anim.start && now < t.anim.until && !t.moving && !t.appear;
    for (let i = list.length - 1; i >= 0; i--) if (now >= list[i].born + list[i].life) list.splice(i, 1);
    if (on && now >= (t.nextBubble || 0)) {
      if (list.length < B.max) {
        const seq = (t.bubbleSeq = (t.bubbleSeq || 0) + 1), h = ((seq * 2654435761) >>> 0) % 1000;
        list.push({ id: seq, born: now, life: B.lifeMs[0] + (h / 1000) * (B.lifeMs[1] - B.lifeMs[0]), rise: B.rise[0] + ((h * 7) % 1000) / 1000 * (B.rise[1] - B.rise[0]), ph: h / 159, size: 1 + (h % 3 === 0 ? 1 : 0) });
      }
      t.nextBubble = now + B.everyMs;
    }
    if (!env || !env.pets || !list.length || now < (t.popReady || 0)) return;
    for (const p of env.pets) {
      if (!p.playful) continue;
      const hit = list.find((b) => { const q = bubbleAt(t, b, now); return Math.abs(q.x - p.x) < B.popReach.x && Math.abs(q.y - (p.y - B.head)) < B.popReach.y; });
      if (!hit) continue;
      const q = bubbleAt(t, hit, now);
      list.splice(list.indexOf(hit), 1);
      t.popReady = now + B.popGapMs;
      events.push({ toy: t, type: 'pop', x: q.x, y: q.y, by: p.id });
      return;
    }
  }
  // Dónde está una burbuja ahora (px del mapa).
  function bubbleAt(t, b, now) {
    const k = Math.max(0, Math.min(1, (now - b.born) / b.life)), B = BUBBLES;
    return { x: t.x + B.nozzle[0] + Math.sin(k * 5 + b.ph) * B.drift * k, y: t.y + B.nozzle[1] - k * b.rise, k };
  }
  // ¿Se está moviendo o animando algo? (para pedir más fps)
  // (v1.18) Un almohadón que ya se hundió (hold, sin `until`) no pide fps; las burbujas sí.
  function animBusy(t, now) {
    const a = t.anim, R = a && KINDS[t.kind].rows[a.name];
    if (!R || R.still) return false;
    if (a.until != null) return now < a.until;
    return !R.hold || now < a.start + (colsOf(R).length * 1000) / (R.fps || 1);
  }
  const busy = (toys, now) => (toys || []).some((t) => t.roll || t.moving || t.back || t.appear || (t.bubbles && t.bubbles.length) || animBusy(t, now));

  // Frame en `now`: { row, col, flip }. (v1.18) env: { night } para la linterna.
  function frameOf(t, now, gust, env) {
    const K = KINDS[t.kind];
    let a = t.anim;
    if (!a && t.kind === 'pinwheel') a = { name: gust ? 'wind' : 'breeze', start: 0 };
    if (!a && t.kind === 'basket') a = { name: basketState(t), start: 0 };
    if (!a && t.kind === 'forestLantern' && env && env.night >= LANTERN.litNight) a = { name: 'lit', start: 0 };
    if (!a && t.kind === 'windChimes' && gust) a = { name: 'swing', start: 0 };
    if (!a && K.rows.rest && !K.rows.rest.still) a = { name: 'rest', start: 0 }; // (v1.18) los cristales: su brillo
    if (!a) { const R0 = K.rows.rest; return { row: R0 ? R0.row : 0, col: colsOf(R0)[0], flip: false }; }
    const R = K.rows[a.name];
    if (!R) return { row: 0, col: 0, flip: false };
    const cols = colsOf(R), n = cols.length;
    if (a.col != null) return { row: R.row, col: a.col, flip: !!a.flip }; // (v1.18) un frame elegido (la barra del xilófono)
    if (R.still) return { row: R.row, col: cols[0], flip: !!a.flip };
    const f = Math.floor(((now - a.start) * R.fps) / 1000);
    return { row: R.row, col: cols[R.loop ? ((f % n) + n) % n : Math.max(0, Math.min(n - 1, f))], flip: !!a.flip };
  }

  // ---- Arrastre ----
  // Área para agarrar cada uno: todo el dibujo (celda alrededor del anclaje) recortada a lo que ocupa.
  // Respaldo si no se puede medir la hoja (sin canvas, p. ej. pruebas en Node): [izq, der, arriba, abajo] desde el anclaje.
  const GRAB_FALLBACK = { ball: [10, 10, 14, 6], plush: [16, 16, 28, 4], pinwheel: [12, 12, 34, 4], dummy: [18, 18, 44, 6], basket: [18, 18, 22, 4],
    // (v1.18) Medidos en las hojas del bosque (a escala 0.5).
    rubberDuck: [11, 10, 20, 1], bubbleMachine: [11, 11, 22, 1], xylophone: [13, 13, 17, 1], mushroomCushion: [13, 13, 19, 1],
    wildMushrooms: [11, 10, 21, 1], dataCrystals: [10, 10, 23, 1], forestLantern: [10, 10, 25, 1], windChimes: [13, 12, 23, 1] };
  const GRAB = Object.assign({}, GRAB_FALLBACK);
  // Caja de agarre = lo que realmente dibuja la hoja: la unión de los píxeles opacos de todas sus celdas, medida
  // desde el anclaje (así el área de agarre coincide con el dibujo y no con números a ojo). Se hace una vez, al cargar.
  // (v1.18) En una hoja compartida, sólo las filas de ese tipo; y a su escala (px del mapa).
  function measureGrab(kind) {
    const img = images[kind], K = KINDS[kind];
    if (!img || typeof document === 'undefined') return null;
    const W = img.width, H = img.height, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, W, H).data;
    const rows = K.scale ? new Set(Object.values(K.rows).map((R) => R.row)) : null;
    let l = 0, r = 0, u = 0, d = 0, any = false;
    for (let cy = 0; cy + K.cell <= H; cy += K.cell) for (let cx = 0; cx + K.cell <= W; cx += K.cell) {
      if (rows && !rows.has(cy / K.cell)) continue;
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
    const s = scaleOf(kind);
    return any ? [l, r, u, d].map((v) => Math.ceil(v * s)) : null;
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
  // (v1.18) env: { night } (la linterna). Las burbujas y las chispas de los cristales van aparte (lights): sin teñir.
  function items(toys, now, view, gust, env) {
    const out = [];
    for (const t of toys || []) {
      const img = images[t.kind];
      if (!img) continue;
      const K = KINDS[t.kind], sc = scaleOf(t.kind), s = view.scale, tx = t.dx != null ? t.dx : t.x, ty = t.dy != null ? t.dy : t.y;
      // (v1.16) Materializándose: no se ve hasta el destello (antes lo dibuja world/farmDiscovery.js) y aparece
      // en un instante corto.
      const ap = t.appear && now < t.appear.until ? t.appear : null;
      const alpha = ap ? Math.max(0, Math.min(1, (now - ap.reveal) / 120)) : 1;
      if (alpha <= 0) continue;
      const lift = t.moving ? 6 : 0; // levantado mientras se arrastra
      // Al soltarlo, rebota un instante (mismo tiempo y altura que las mascotas al aterrizar).
      const land = t.landAt != null && now >= t.landAt && now - t.landAt < LAND.ms ? Math.sin(((now - t.landAt) / LAND.ms) * Math.PI) * LAND.px : 0;
      const x = (tx - K.anchor[0] * sc - view.camX) * s, y = (ty - K.anchor[1] * sc - lift - view.camY + land) * s, w = K.cell * sc * s;
      if (x > view.width || y > view.height || x + w < 0 || y + w < 0) continue;
      const fr = frameOf(t, now, gust ? gust(t.x, t.y, now) : false, env);
      const paint = (ctx) => {
        if (lift) { ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#0b1220'; ctx.beginPath(); ctx.ellipse(Math.round((tx - view.camX) * s), Math.round((ty - view.camY) * s), K.foot * s * 0.8, 3 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
        if (!fr.flip) { ctx.drawImage(img, fr.col * K.cell, fr.row * K.cell, K.cell, K.cell, Math.round(x), Math.round(y), w, w); return; }
        // Espejado alrededor del anclaje (la base queda en su lugar).
        ctx.save();
        ctx.translate(Math.round((tx - view.camX) * s), 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, fr.col * K.cell, fr.row * K.cell, K.cell, K.cell, Math.round(-K.anchor[0] * sc * s), Math.round(y), w, w);
        ctx.restore();
      };
      out.push({ y: ty, toy: t, draw: (ctx) => {
        if (alpha >= 1) { paint(ctx); return; }
        ctx.save(); ctx.globalAlpha = alpha; paint(ctx); ctx.restore();
      } });
    }
    return out;
  }
  // (v1.18) Luces sin teñir (se ven de noche): las burbujas de la máquina (un aro celeste con un brillo) y, de vez en
  // cuando, una chispa que sube de los cristales. Sólo lo que está en cuadro.
  // env: { night } (el halo de la linterna, como las ventanas de la casa: la llama se ve de noche aunque el mundo se tiña).
  function drawLights(ctx, toys, now, view, env) {
    const s = view.scale, vw = view.width / s, vh = view.height / s;
    const seen = (x, y) => x > view.camX - 4 && x < view.camX + vw + 4 && y > view.camY - 4 && y < view.camY + vh + 4;
    const night = env && Number.isFinite(env.night) ? env.night : 0;
    for (const t of toys || []) {
      if (t.kind === 'forestLantern' && night >= LANTERN.litNight && !t.moving && !t.appear) {
        const x = t.dx != null ? t.dx : t.x, y = (t.dy != null ? t.dy : t.y) + LANTERN.glow.dy;
        if (!seen(x, y)) continue;
        const k = Math.min(1, (night - LANTERN.litNight) / 0.3), fl = 0.85 + 0.15 * Math.sin(now / 130) * Math.sin(now / 370 + 1);
        const X = (x - view.camX) * s, Y = (y - view.camY) * s, r = LANTERN.glow.r * s;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, r);
        g.addColorStop(0, 'rgba(255,196,110,0.55)'); g.addColorStop(0.4, 'rgba(255,170,80,0.22)'); g.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.globalAlpha = k * fl;
        ctx.fillStyle = g;
        ctx.fillRect(X - r, Y - r, r * 2, r * 2);
        ctx.restore();
        continue;
      }
      if (t.kind === 'bubbleMachine' && t.bubbles && t.bubbles.length) {
        ctx.save();
        for (const b of t.bubbles) {
          const q = bubbleAt(t, b, now);
          if (!seen(q.x, q.y)) continue;
          const r = (2 + b.size) * s, X = Math.round((q.x - view.camX) * s), Y = Math.round((q.y - view.camY) * s);
          ctx.globalAlpha = Math.min(1, q.k * 6, (1 - q.k) * 3) * 0.85;
          ctx.strokeStyle = '#bff4ff'; ctx.lineWidth = Math.max(1, s * 0.6);
          ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#ffffff'; ctx.fillRect(X - Math.round(r / 2), Y - Math.round(r / 2), Math.max(1, s / 2), Math.max(1, s / 2));
        }
        ctx.restore();
      } else if (t.kind === 'dataCrystals' && !t.moving && !t.appear) {
        const cyc = Math.floor(now / SPARK.everyMs), age = now - cyc * SPARK.everyMs;
        if (age > SPARK.lifeMs) continue;
        const h = ((cyc * 2654435761) >>> 0) % 1000, k = age / SPARK.lifeMs;
        const x = t.x - 6 + (h % 13), y = t.y - 14 - (h % 7) - k * SPARK.rise;
        if (!seen(x, y)) continue;
        ctx.save();
        ctx.globalAlpha = Math.sin(Math.PI * k) * 0.9;
        ctx.fillStyle = h % 2 ? '#b48cff' : '#7ff6ff';
        ctx.fillRect(Math.round((x - view.camX) * s), Math.round((y - view.camY) * s), s, s);
        ctx.restore();
      }
    }
  }

  window.FarmToys = { propKey, DISCOVERABLE, FOREST_PLAY, FOREST_DECOR, categoryOf, scaleOf, colsOf, propOf, make, KINDS, ORDER, HOME, BALL, BASKET, BUBBLES, CHIMES, LANTERN, LAND, PLACE, GRAB, images, load, useSpots, toyFits, fitNear, assignToys, byKind, rollClear, kick, settleBall, play, startBubbles, strike, bubbleAt, update, busy, frameOf, toyAt, dropPoint, items, drawLights, basketFill, basketState };
})();
