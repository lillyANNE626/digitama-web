// Descubrimientos del Bosque de Datos (v1.18, Into Data Forest, fase F): lo mismo que Little Discoveries
// (world/farmDiscovery.js), con su propio reloj y su propio conjunto de objetos.
//
// Mientras una mascota está de visita en el bosque, cada tanto aparece una anomalía en el claro (en
// DATA_FOREST_MAP.anomalyArea). La mascota la nota y la investiga con el mismo comportamiento de siempre
// (petBehavior: ANOMALY_POI). Al reconstruirse, el objeto no queda en el bosque: va a la canasta de casa
// (farm.props[kind] = { state: 'stored' }) y desde ahí se saca como cualquier juguete.
//
//   · Reloj: farm.forest.simMs avanza sólo mientras haya al menos una mascota en el bosque (tick(), desde game.js,
//     con el mismo timer y la misma velocidad que PetCore). (v1.19) Depende de dónde están las mascotas, no de lo que
//     muestra la cámara: mirar el bosque vacío no lo adelanta, mirar la granja no lo frena, y dos visitantes no lo
//     aceleran (avanza una vez por tick). Con la app cerrada o en pausa, no corre.
//   · Una anomalía por lugar: la de la granja (farm.discovery) y la del bosque (farm.forest) son independientes.
//     Un objeto es de un solo lugar: lo que está en POOL no lo ofrece la granja (FarmDiscovery lo excluye).
//   · Sin duplicados: cada objeto se encuentra una vez (undiscovered → stored); commit confirma una sola vez.
//   · (v1.18) Dos secciones, un bosque: el claro y la ribera comparten el reloj, los objetos y el progreso, y hay a
//     lo sumo una anomalía en todo el bosque. La anomalía es de la sección donde apareció (anomaly.section) y se queda
//     ahí hasta que se encuentra: cambiar de sección no la mueve, no la duplica y no reinicia el reloj.
//
// POOL: los objetos del bosque (v1.18, fases I y J; sus hojas: forest_toys.png y forest_decor.png, ver world/farmToys.js).
// Se encuentran en cualquiera de las dos secciones, al azar entre los que faltan (sin repetir), y al terminar no se
// programa ninguna anomalía más. register()/unregister() quedan para las pruebas.
//
// Lógica pura (sin DOM): la usan state.js, game.js, screens/farmScreen.js y las pruebas de Node.
(function () {
  const MIN = 60000;
  // Minutos de visita (simulación activa en el bosque).
  const PACING = {
    // (v1.19.1) Más seguido: antes 1–3 y 6–10 min.
    firstMs: [0.5 * MIN, 1.5 * MIN], // la primera de todas
    nextMs: [3 * MIN, 5 * MIN]       // después de cada hallazgo
  };
  const PLACE = {
    tries: 400,
    terminal: 50,   // px: lejos de la terminal de vuelta y de los senderos a otra sección…
    spawn: 30,      // …y de la llegada
    side: 20,       // la mascota la mira desde un costado (como en la granja): ese lugar tiene que ser transitable
    attraction: 44  // (v1.18) lejos de las atracciones (el monumento, la manta del picnic, el muelle)
  };
  // (v1.18) Los ocho objetos del bosque, de las dos secciones (en el orden de la canasta; se encuentran al azar, cada uno
  // una sola vez: pickKind elige entre los que faltan).
  const POOL = ['rubberDuck', 'bubbleMachine', 'xylophone', 'mushroomCushion', 'wildMushrooms', 'dataCrystals', 'forestLantern', 'windChimes'];
  // (v1.18) Las secciones del bosque (Horizons.AREAS.data_forest.sections); la primera, la de las partidas de antes.
  const SECTIONS = () => (window.Horizons && window.Horizons.sectionsOf('data_forest').length ? window.Horizons.sectionsOf('data_forest') : ['clearing']);
  const sectionOfAnomaly = (a) => (a && SECTIONS().includes(a.section) ? a.section : SECTIONS()[0]);

  const stateOf = (props, kind) => (props && props[kind] && props[kind].state) || 'undiscovered';
  const isForestKind = (kind) => POOL.includes(kind);
  function register(kind) { if (typeof kind === 'string' && !POOL.includes(kind)) POOL.push(kind); return POOL.slice(); }
  function unregister(kind) { const i = POOL.indexOf(kind); if (i >= 0) POOL.splice(i, 1); return POOL.slice(); }
  const left = (props) => POOL.filter((k) => stateOf(props, k) === 'undiscovered');
  const span = (r, rnd) => r[0] + (rnd || Math.random)() * (r[1] - r[0]);

  function blank() { return { simMs: 0, nextAt: null, anomaly: null }; }
  function ensure(farm) {
    if (!farm.forest || typeof farm.forest !== 'object' || Array.isArray(farm.forest)) farm.forest = blank();
    if (!farm.props) farm.props = {};
    return farm.forest;
  }
  // Del guardado (state.js): lo inválido se descarta. Una anomalía de algo que ya no es del bosque o ya se
  // encontró no se conserva (la próxima se programa de nuevo).
  function normalize(raw, props) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = {
      simMs: Number.isFinite(src.simMs) && src.simMs >= 0 ? src.simMs : 0,
      nextAt: Number.isFinite(src.nextAt) && src.nextAt >= 0 ? src.nextAt : null,
      anomaly: null
    };
    const a = src.anomaly;
    if (a && typeof a === 'object' && isForestKind(a.kind) && stateOf(props, a.kind) === 'undiscovered' && Number.isFinite(a.x) && Number.isFinite(a.y)) {
      out.anomaly = { kind: a.kind, x: a.x, y: a.y, section: sectionOfAnomaly(a) };
    }
    return out;
  }

  // ¿Hay alguien de visita en el bosque ahora? (v1.19) Cualquiera, en cualquier sección.
  function visiting(farm) { return occupied(farm).length > 0; }
  // (v1.19) Las secciones con alguien adentro (sin repetir, en el orden de SECTIONS).
  function occupied(farm) {
    const H = window.Horizons;
    if (!H || !farm) return [];
    const here = new Set(H.awayIds(farm).filter((id) => { const t = H.awayOf(farm, id); return t && t.area === 'data_forest' && (farm.pets || []).some((p) => p.id === id); })
      .map((id) => H.sectionOf(farm, id)));
    return SECTIONS().filter((s) => here.has(s));
  }
  // El tick de game.js: el reloj sólo avanza de visita. Devuelve si avanzó.
  function tick(farm, ms) {
    if (!visiting(farm) || !(Number.isFinite(ms) && ms > 0)) return false;
    ensure(farm).simMs += ms;
    return true;
  }
  function schedule(farm, rnd) {
    const f = ensure(farm);
    if (!left(farm.props).length) { f.nextAt = null; return null; }
    if (f.anomaly || f.nextAt != null) return f.nextAt;
    const found = POOL.length - left(farm.props).length;
    f.nextAt = Math.round(f.simMs + span(found ? PACING.nextMs : PACING.firstMs, rnd));
    return f.nextAt;
  }
  function due(farm) {
    const f = ensure(farm);
    return !f.anomaly && f.nextAt != null && f.simMs >= f.nextAt && left(farm.props).length > 0;
  }
  function pickKind(props, rnd) {
    const l = left(props);
    return l.length ? l[Math.floor((rnd || Math.random)() * l.length) % l.length] : null;
  }

  const inPoly = (poly, x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  // ¿Sirve (x, y) para una anomalía del bosque? Dentro del área, transitable, con al menos un costado desde donde
  // mirarla, lejos de la terminal y de la llegada, y alcanzable. ctx: { map, nav, reachable }.
  function fits(p, ctx) {
    const m = ctx.map, zone = m.mainZone, area = m.anomalyArea;
    if (!area || !inPoly(area, p.x, p.y) || !ctx.nav.walkable(p.x, p.y, zone)) return false;
    if ((m.terminals || []).concat(m.trails || []).some((t) => Math.hypot(t.x - p.x, t.y - p.y) < PLACE.terminal)) return false;
    if (m.spawn && Math.hypot(m.spawn.x - p.x, m.spawn.y - p.y) < PLACE.spawn) return false;
    if ((m.attractions || []).some((a) => Math.hypot(a.x - p.x, a.y - 12 - p.y) < PLACE.attraction)) return false;
    const sides = [-1, 1].map((s) => ({ x: p.x + s * PLACE.side, y: p.y + 1 })).filter((s) => ctx.nav.walkable(s.x, s.y, zone) && ctx.nav.segmentClear(s.x, s.y, p.x, p.y, [zone]));
    return sides.length > 0 && (!ctx.reachable || sides.some((s) => ctx.reachable(Object.assign({ zone }, s))));
  }
  function placeAnomaly(ctx, rnd) {
    const area = ctx.map.anomalyArea, r = rnd || Math.random;
    if (!area) return null;
    const xs = area.map((q) => q[0]), ys = area.map((q) => q[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    for (let t = 0; t < PLACE.tries; t++) {
      const p = { x: Math.round(x0 + r() * w), y: Math.round(y0 + r() * h) };
      if (fits(p, ctx)) return p;
    }
    return null;
  }
  // Confirma el hallazgo de la anomalía en espera (sólo esa, una sola vez): el objeto va a la canasta de casa y se
  // programa la próxima. Devuelve { kind } o null.
  function commit(farm, an, rnd) {
    const f = ensure(farm), cur = f.anomaly;
    if (!an || !cur || cur.kind !== an.kind || cur.x !== an.x || cur.y !== an.y) return null;
    if (an.section && sectionOfAnomaly(cur) !== an.section) return null; // (v1.18) sólo en su sección
    f.anomaly = null;
    f.nextAt = null;
    if (stateOf(farm.props, cur.kind) !== 'undiscovered') { schedule(farm, rnd); return null; }
    farm.props[cur.kind] = { state: 'stored' };
    schedule(farm, rnd);
    return { kind: cur.kind };
  }
  // { found, total }
  function counts(props) { return { found: POOL.length - left(props).length, total: POOL.length }; }
  // (v1.19) Hace aparecer la anomalía que toca en una sección (la que sea con alguien adentro: la granja la elige). La
  // usa también lo que pasa fuera de cámara (world/excursions.js), sin cerebro: ctx { map, nav, reachable? }.
  // Devuelve la anomalía nueva o null (sin lugar ahora: queda vencida y se reintenta).
  function spawn(farm, section, ctx, rnd) {
    const f = ensure(farm);
    if (!due(farm)) return null;
    const kind = pickKind(farm.props, rnd), p = kind && placeAnomaly(ctx, rnd);
    if (!p) return null;
    f.anomaly = { kind, x: p.x, y: p.y, section };
    f.nextAt = null;
    return f.anomaly;
  }
  const keyOf = (a) => (a ? `${a.kind}@${a.x},${a.y}` : null);

  window.ForestDiscovery = {
    PACING, PLACE, get POOL() { return POOL.slice(); },
    register, unregister, isForestKind, stateOf, ensure, normalize, visiting, tick, schedule, due, pickKind, fits, placeAnomaly, commit, counts,
    sectionOfAnomaly, occupied, spawn, keyOf
  };
})();
