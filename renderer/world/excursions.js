// Excursiones (v1.19, Free Spirits): las mascotas salen solas, cada tanto, al Bosque de Datos, lo recorren (el claro y
// la ribera), investigan lo que encuentran y vuelven a casa. El jugador mira; no tiene que decidir dónde está cada una.
//
// Dónde está cada una vive en farm.horizons.away (core/horizons.js); lo que muestra la cámara no cuenta. Acá:
//   · CONFIG: el ritmo, en un solo lugar (minutos de simulación: el timer de PetCore, con su velocidad).
//   · tick(farm, ms, env): cada TICK de game.js (no en cada frame) decide qué quiere hacer cada una y devuelve
//     intenciones: { type: 'depart' | 'return' | 'hop' | 'discover', pet, … }. No cambia lugares.
//   · Quien las ejecuta: si la mascota está en pantalla, la granja (camina a la terminal o al sendero, la toca y se va
//     con el efecto digital: screens/farmScreen.js takeIntent); si no, apply() acá mismo, ya (sin nadie mirando, no
//     hace falta caminar). run() hace las dos cosas para game.js.
//   · Fuera de cámara (v1.19, fase C): una que está en la sección de la anomalía del bosque la investiga después de un
//     rato (trips.inv) y la encuentra de verdad (ForestDiscovery.commit: una sola vez, a la canasta de casa); si nadie
//     mira el bosque, la anomalía que toca aparece igual en una sección con alguien adentro. Nada se regala: no hay
//     premios por estar afuera, sólo lo que pasa con una anomalía real.
// Las posiciones que se guardan son siempre lugares transitables de su mapa (la llegada, el pie de un sendero, al lado
// de la anomalía, junto a la terminal de casa); nunca el río ni el bote.
//
// (v1.20, A Second Home) Con la Granja Pradera abierta, algunas salidas son una visita a la otra granja en vez del
// bosque (v1.20.1: según el contexto, CONFIG.dest; sin nada en particular, una de cada cuatro, como en la v1.20): llega junto a la terminal que lleva a la suya y vuelve a su casa igual que del bosque.
// Cada mascota vuelve a su granja (pet.homeFarm), junto a la terminal que lleva a donde estaba. keepHome cuenta por
// granja. Los senderos y la anomalía son sólo del bosque.
//
// Lógica sin DOM: la usan game.js, screens/farmScreen.js, el panel admin y las pruebas de Node.
(function () {
  const MIN = 60000;
  const CONFIG = {
    restMs: [15 * MIN, 30 * MIN],  // en casa entre una excursión y la siguiente (y antes de la primera)
    tripMs: [4 * MIN, 12 * MIN],   // lo que dura una excursión (después vuelve; la urgencia la acorta)
    maxAuto: 1,                    // a la vez, como mucho tantas de excursión por su cuenta (las que manda el jugador no cuentan)
    quietMs: [15 * MIN, 30 * MIN], // después de que una vuelve, nadie más sale sola por un rato (no salen de a turnos, una tras otra)
    departPerMin: 0.1,             // pasada la pausa, la chance de salir (por minuto, × el rasgo): no sale justo al terminar
    keepHome: 1,                   // por su cuenta no sale si dejaría su granja con menos de tantas (salvo que viva sola ahí)
    // (v1.20.1, A Living World) Con la Granja Pradera abierta hay más lugares y más mascotas: hasta dos de excursión a la
    // vez, pausas más cortas y el destino según el contexto (destFor). Antes de abrirla, todo como en la v1.19.
    meadow: { maxAuto: 2, restMs: [10 * MIN, 20 * MIN], quietMs: [5 * MIN, 12 * MIN] },
    // Pesos del destino (destFor): el bosque (1) y la otra granja (farm: sin nada en particular, 1 de cada 4 salidas, la
    // parte de la v1.20), cada uno × lo que pasa allá y × su rasgo.
    dest: { farm: 1 / 3, empty: 0.3, toys: 1.4, sociable: 1.8, curious: 1.5, anomaly: 2, again: 0.4 },
    // Por rasgo: go (ganas de salir), rest (la pausa en casa) y trip (lo largo de la excursión). Ninguno queda afuera.
    trait: {
      curioso: { go: 1.6, rest: 0.85, trip: 1.15 },
      sociable: { go: 1, rest: 1, trip: 1 },
      jugueton: { go: 1.15, rest: 1, trip: 0.95 },
      tranquilo: { go: 0.6, rest: 1.25, trip: 0.7 }
    },
    ready: { hunger: 40, energy: 35 },   // para salir: saciedad y energía de al menos esto (y sana, despierta, sin llamados)
    urgent: { hunger: 20, energy: 15 },  // de excursión, con menos que esto (o enferma, o con un llamado) vuelve antes
    hopPerMin: 0.15,               // en el bosque, la chance (por minuto) de seguir por el sendero a la otra sección…
    hopToAnomaly: 4,               // …mucho más si la anomalía del bosque espera allá
    // (v1.22) El Nexo Digital: la chance (por minuto) de pasar del claro al Nexo y de volver al bosque, en una excursión
    // por su cuenta (× go del rasgo a la ida); como mucho max a la vez allá, que nunca se llene.
    nexus: { goPerMin: 0.06, backPerMin: 0.1, max: 2 },
    investigateMs: [45000, 120000], // fuera de cámara: desde que está en la sección de la anomalía hasta encontrarla
    sideGap: 20                    // px del mapa: de qué lado de la anomalía queda la que la encontró (como en pantalla)
  };
  const span = (r, rnd) => r[0] + (rnd || Math.random)() * (r[1] - r[0]);
  const H = () => window.Horizons;
  const FD = () => window.ForestDiscovery;
  const traitOf = (pet) => CONFIG.trait[pet && pet.personality] || CONFIG.trait.sociable;
  const petOf = (farm, id) => (farm.pets || []).find((p) => p.id === id) || null;
  const calls = (pet) => Object.keys((pet && pet.calls) || {}).length;
  const num = (x, d) => (Number.isFinite(x) ? x : d);

  // ---- Quién puede ----
  // Salir por su cuenta: viva, no huevo, despierta, sana, sin llamados y con hambre y energía de sobra.
  function canDepart(pet) {
    const h = H();
    if (!pet || (h && h.cannotTravel(pet)) || pet.sleeping || pet.sick || calls(pet)) return false;
    return num(pet.hunger, 50) >= CONFIG.ready.hunger && num(pet.energy, 50) >= CONFIG.ready.energy;
  }
  // De excursión: algo urgente la hace volver antes.
  function urgent(pet) {
    return !!pet && (!!pet.sick || calls(pet) > 0 || num(pet.hunger, 50) < CONFIG.urgent.hunger || num(pet.energy, 50) < CONFIG.urgent.energy);
  }
  // (v1.20.1) open: la Granja Pradera abierta (pausas de CONFIG.meadow).
  const restFor = (pet, rnd, open) => Math.round(span(open ? CONFIG.meadow.restMs : CONFIG.restMs, rnd) * traitOf(pet).rest);
  const meadowOpen = (farm) => { const h = H(); return !!(h && h.reachable && h.reachable(farm, 'frontier_farm')); };
  const tripFor = (pet, rnd) => Math.round(Math.max(CONFIG.tripMs[0], Math.min(CONFIG.tripMs[1], span(CONFIG.tripMs, rnd) * traitOf(pet).trip)));

  // ---- Lugares (mapas y navegación, sin pantalla) ----
  const navs = new Map();
  function navOf(map) {
    if (!map || !window.FarmNav) return null;
    if (!navs.has(map)) navs.set(map, window.FarmNav.createNav(map));
    return navs.get(map);
  }
  const forestMaps = () => [window.DATA_FOREST_MAP, window.DATA_FOREST_RIVER_MAP].filter((m) => m && m.area === 'data_forest');
  const sectionMap = (section) => forestMaps().find((m) => m.section === section) || null;
  const sectionNow = (farm, id) => H().sectionOf(farm, id);
  // Un lugar transitable en `map` cerca de p (p mismo si se puede), o null.
  function walkableNear(map, p) {
    const nav = navOf(map);
    if (!nav || !p) return null;
    const zone = p.zone || map.mainZone;
    if (nav.walkable(p.x, p.y, zone)) return { x: p.x, y: p.y, zone };
    const s = nav.snap(p.x, p.y);
    return s && Math.hypot(s.x - p.x, s.y - p.y) <= 40 ? { x: s.x, y: s.y, zone: s.zone } : null;
  }
  // La llegada a una sección (al pie del sendero por el que llega, o el spawn), corrida un poco si ya hay alguien ahí.
  const ARRIVE_OFFSETS = [[0, 0], [-16, 8], [16, 8], [0, 16], [-24, -6], [24, -6]];
  function arrivalIn(farm, section, from, petId) {
    const map = sectionMap(section);
    if (!map) return null;
    const back = from && (map.trails || []).find((tr) => tr.to === from);
    const base = back ? back.arrive : map.spawn;
    const others = H().awayIds(farm).filter((id) => id !== petId && sectionNow(farm, id) === section).map((id) => H().awayOf(farm, id)).filter((t) => Number.isFinite(t.x));
    for (const [dx, dy] of ARRIVE_OFFSETS) {
      const p = walkableNear(map, { x: base.x + dx, y: base.y + dy, zone: base.zone });
      if (p && !others.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 10)) return p;
    }
    return walkableNear(map, base);
  }
  // (v1.20) El mapa de cada granja residencial.
  const farmMap = (id) => (id === 'frontier_farm' ? window.MEADOW_FARM_MAP : window.FARM_MAP) || null;
  // (v1.22) El mapa donde está la terminal que une el bosque con el Nexo, de cada lado.
  const crossMap = (area) => (area === 'digital_nexus' ? window.DIGITAL_NEXUS_MAP : area === 'data_forest' ? sectionMap(H().sectionsOf(area)[0]) : null) || null;
  // Junto a la terminal de `map` que lleva a `area`, lejos de `others` ([{ x, y }]); null si no hay lugar.
  function termSpot(map, area, others) {
    const term = map && (map.terminals || []).find((d) => d.area === area), nav = term && navOf(map);
    if (!nav) return null;
    for (const [dx, dy] of ARRIVE_OFFSETS) {
      const p = { x: term.x + 18 + dx, y: term.y + 8 + dy };
      if (nav.walkable(p.x, p.y, term.zone) && !others.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 10)) return Object.assign({ zone: term.zone }, p);
    }
    const p = { x: term.x + 18, y: term.y + 8 };
    return nav.walkable(p.x, p.y, term.zone) ? Object.assign({ zone: term.zone }, p) : null;
  }
  // En una granja (la DigiFarm sin farmId), junto a la terminal que lleva a `area` (por la que vuelve o llega); si ahí no
  // hay lugar, null (vuelve a donde estaba antes de irse). Corrida un poco si ya hay alguien ahí (petId: quien llega).
  function homeSpot(area, farmId, farm, petId) {
    const h = H(), here = farm ? (farm.pets || []).filter((p) => p.id !== petId && h && h.placeOf(farm, p.id).area === (farmId || 'home')) : [];
    const pos = (p) => { const t = h && h.awayOf(farm, p.id); return t ? (Number.isFinite(t.x) ? t : null) : (Number.isFinite(p.farmX) ? { x: p.farmX, y: p.farmY } : null); };
    return termSpot(farmMap(farmId), area, here.map(pos).filter(Boolean));
  }

  // ---- Cambios de lugar (los usan la granja y apply) ----
  // Sale al destino (llega a su primera sección). opts: { auto, until }. Devuelve true si salió.
  // (v1.20) A la otra granja: llega junto a su terminal que lleva a la granja de la que viene (su casa).
  function depart(farm, petId, area, opts) {
    const h = H(), from = h.homeOf(petOf(farm, petId)), r = h.startTravel(farm, petId, area, opts);
    if (!r.ok) return false;
    const t = h.awayOf(farm, petId);
    const cm = !h.isFarm(area) && h.viaOf(area) !== area ? crossMap(area) : null; // (v1.22.1) directo al Nexo: al puente
    const there = cm ? h.awayIds(farm).filter((id) => id !== petId).map((id) => h.awayOf(farm, id)).filter((o) => o.area === area && Number.isFinite(o.x)) : [];
    const first = h.sectionsOf(area)[0], p = cm ? termSpot(cm, h.viaOf(area), there) : h.isFarm(area) ? homeSpot(from, area, farm, petId) : first ? arrivalIn(farm, first, null, petId) : null;
    if (p) Object.assign(t, { x: p.x, y: p.y, zone: p.zone });
    return true;
  }
  // (v1.22) Cruza entre el bosque y el Nexo: aparece junto a la terminal que lleva de donde viene. manual: la mandó el
  // jugador; se queda allá hasta que la traiga (deja de ser una excursión que termina sola).
  function cross(farm, petId, area, manual) {
    const h = H(), t = h.awayOf(farm, petId), from = t && t.area, map = crossMap(area);
    if (!t || !map) return false;
    const others = h.awayIds(farm).filter((id) => id !== petId).map((id) => h.awayOf(farm, id)).filter((o) => o.area === area && (h.sectionOf(farm, o.pet) || null) === (map.section || null) && Number.isFinite(o.x));
    if (!h.crossTo(farm, petId, area, termSpot(map, from, others))) return false;
    if (manual && !t.homeward) { delete t.auto; delete t.until; }
    const tr = h.ensure(farm).trips;
    if (tr.inv && tr.inv.pet === petId) tr.inv = null;
    return true;
  }
  // Vuelve a casa (junto a la terminal de su destino) y empieza su pausa antes de poder salir otra vez. (v1.20) A su
  // granja: junto a la terminal que lleva a donde estaba (el bosque o la otra granja).
  function goHome(farm, petId, rnd) {
    const h = H(), t = h.awayOf(farm, petId), pet = petOf(farm, petId);
    if (!t || !h.endTravel(farm, petId)) return false;
    const area = h.viaOf(t.area), p = homeSpot(area, h.homeOf(pet), farm, petId); // (v1.22) del Nexo, por el bosque
    if (pet && p) { pet.farmX = p.x; pet.farmY = p.y; pet.farmZone = p.zone; }
    const tr = h.ensure(farm).trips;
    const open = meadowOpen(farm);
    tr.rest[petId] = tr.clock + restFor(pet, rnd, open);
    if (t.auto) tr.quiet = tr.clock + Math.round(span(open ? CONFIG.meadow.quietMs : CONFIG.quietMs, rnd)); // la próxima excursión de cualquiera, más tarde
    recentOf(farm).set(petId, area); // (v1.20.1) a dónde fue (la sesión): la próxima, mejor otro lugar
    if (tr.inv && tr.inv.pet === petId) tr.inv = null;
    return true;
  }
  // Sigue por el sendero a otra sección del destino: aparece al pie del sendero de vuelta.
  function hop(farm, petId, to) {
    const h = H(), from = sectionNow(farm, petId), t = h.awayOf(farm, petId);
    if (!t || !h.sectionsOf(t.area).includes(to) || from === to) return false;
    const p = arrivalIn(farm, to, from, petId);
    const homeward = !!t.homeward;
    if (!h.moveSection(farm, petId, to, p)) return false;
    if (homeward) h.awayOf(farm, petId).homeward = true;
    const tr = h.ensure(farm).trips;
    if (tr.inv && tr.inv.pet === petId) tr.inv = null;
    return true;
  }
  // Fuera de cámara: encuentra la anomalía en espera (la de la clave `key`, si sigue ahí y en su sección). El objeto va
  // a la canasta de casa (ForestDiscovery.commit, una sola vez) y la mascota queda al lado, mirándola.
  function discover(farm, petId, key) {
    const F = FD(), h = H(), f = farm.forest, a = f && f.anomaly, tr = h.ensure(farm).trips;
    if (!F || !a || F.keyOf(a) !== key || !h.awayOf(farm, petId) || sectionNow(farm, petId) !== F.sectionOfAnomaly(a)) return null;
    const map = sectionMap(F.sectionOfAnomaly(a)), nav = navOf(map), zone = map && map.mainZone;
    const r = F.commit(farm, a);
    tr.inv = null;
    if (!r) return null;
    const side = nav && [-1, 1].map((s) => ({ x: a.x + s * CONFIG.sideGap, y: a.y + 1, zone })).find((s) => nav.walkable(s.x, s.y, zone) && nav.segmentClear(s.x, s.y, a.x, a.y, [zone]));
    if (side) Object.assign(h.awayOf(farm, petId), side);
    return { kind: r.kind, x: a.x, y: a.y, section: F.sectionOfAnomaly(a) };
  }

  // ---- Decidir (cada tick de game.js) ----
  // env: { rnd, live(id): está en pantalla (la granja la mueve), busy(id): en algo importante (en brazos, un encuentro,
  // una actividad que no se corta) }. Devuelve las intenciones de este tick (casi siempre ninguna).
  function tick(farm, ms, env) {
    const h = H(), out = [];
    if (!h || !farm || !(ms > 0)) return out;
    env = env || {};
    const rnd = env.rnd || Math.random, live = env.live || (() => false), busy = env.busy || (() => false);
    const going = env.going || (() => false); // (v1.20.1) en pantalla, caminando ya a una salida (todavía en casa)
    const open = meadowOpen(farm);
    const hz = h.ensure(farm), tr = hz.trips, pets = farm.pets || [];
    tr.clock += ms;
    const now = tr.clock;
    // Una pausa por mascota: la que no tiene (nueva, o recién cargada de una versión anterior) empieza con una entera.
    for (const p of pets) if (!Number.isFinite(tr.rest[p.id])) tr.rest[p.id] = now + restFor(p, rnd, open);
    for (const id of Object.keys(tr.rest)) if (!pets.some((p) => p.id === id)) delete tr.rest[id];
    const leaving = new Set();
    // De visita: volver (terminó, algo urgente, o ya iba a casa) o seguir por el sendero. Sólo las que salieron solas
    // cambian de sección por su cuenta: la que mandó el jugador se queda donde la dejó (como en la v1.18).
    for (const id of h.awayIds(farm)) {
      const pet = petOf(farm, id), t = h.awayOf(farm, id);
      if (!pet || pet.dead || pet.sleeping) continue; // dormida, sigue allá; al despertar, retoma
      const done = t.auto && Number.isFinite(t.until) && now >= t.until, need = t.auto && urgent(pet);
      if (t.homeward || done || need) { out.push({ type: 'return', pet: id, why: t.homeward ? 'home' : need ? 'needs' : 'done', auto: !!t.auto }); leaving.add(id); continue; }
      // (v1.22) A veces, del claro al Nexo o de vuelta al bosque (sin su mapa, no hay a dónde). Sólo pasea: nada de lo que
      // hace allá sola cambia su evolución.
      if (t.auto && crossMap('digital_nexus') && !(live(id) && busy(id))) {
        const N = CONFIG.nexus, inNexus = t.area === 'digital_nexus';
        const go = !inNexus && t.area === 'data_forest' && sectionNow(farm, id) === h.sectionsOf('data_forest')[0]
          && h.awayIds(farm).filter((o) => h.awayOf(farm, o).area === 'digital_nexus').length < N.max;
        const rate = inNexus ? N.backPerMin : go ? N.goPerMin * traitOf(pet).go : 0;
        if (rate && rnd() < 1 - Math.exp(-rate * ms / MIN)) { out.push({ type: 'cross', pet: id, to: inNexus ? 'data_forest' : 'digital_nexus', auto: true }); leaving.add(id); continue; }
      }
      const sections = h.sectionsOf(t.area);
      if (t.auto && sections.length > 1) {
        const from = sectionNow(farm, id), F = FD(), a = farm.forest && farm.forest.anomaly;
        const to = sections.find((s) => s !== from);
        const pull = a && F && F.sectionOfAnomaly(a) === to ? CONFIG.hopToAnomaly : 1;
        if (to && !(live(id) && busy(id)) && rnd() < 1 - Math.exp(-CONFIG.hopPerMin * pull * ms / MIN)) { out.push({ type: 'hop', pet: id, to }); leaving.add(id); }
      }
    }
    // La anomalía del bosque, fuera de cámara: una de las que están en su sección la investiga (y la encuentra).
    const F = FD(), a = farm.forest && farm.forest.anomaly;
    if (F && a) {
      const sec = F.sectionOfAnomaly(a), key = F.keyOf(a);
      const there = (id) => { const p = petOf(farm, id); return !!p && !p.dead && !p.sleeping && !live(id) && !leaving.has(id) && h.awayOf(farm, id) && h.awayOf(farm, id).area === 'data_forest' && sectionNow(farm, id) === sec; };
      if (tr.inv && (tr.inv.key !== key || !there(tr.inv.pet))) tr.inv = null;
      if (!tr.inv) {
        const cands = h.awayIds(farm).filter(there);
        if (cands.length) tr.inv = { pet: cands[Math.floor(rnd() * cands.length) % cands.length], key, at: now + Math.round(span(CONFIG.investigateMs, rnd)) };
      } else if (now >= tr.inv.at) out.push({ type: 'discover', pet: tr.inv.pet, key });
    } else tr.inv = null;
    // Salir: de a una, si nadie más está de excursión por su cuenta y el bosque está desbloqueado. (v1.20) Sin dejar su
    // granja con menos de keepHome (salvo que viva sola ahí); a veces, de visita a la otra granja.
    // (v1.20.1) Con la Granja Pradera abierta, hasta CONFIG.meadow.maxAuto a la vez; las que ya caminan a una salida (en
    // pantalla) cuentan como idas, y dos que salen en el mismo tick nunca dejan su granja con menos de keepHome.
    const autos = h.awayIds(farm).filter((id) => h.awayOf(farm, id).auto).length + pets.filter((p) => !h.awayOf(farm, p.id) && going(p.id)).length;
    const maxAuto = open ? CONFIG.meadow.maxAuto : CONFIG.maxAuto;
    if (autos < maxAuto && now >= (tr.quiet || 0) && h.unlocked(farm, 'data_forest') && h.playable('data_forest')) {
      const home = pets.filter((p) => !h.awayOf(farm, p.id) && !going(p.id));
      const out0 = new Set();
      const atHome = (f) => home.filter((p) => h.homeOf(p) === f && !out0.has(p.id)).length;
      const may = (p) => atHome(h.homeOf(p)) > CONFIG.keepHome || h.residentsOf(farm, h.homeOf(p)).length === 1;
      const order = home.filter(may).sort(() => rnd() - 0.5);
      for (const p of order) {
        if (autos + out0.size >= maxAuto) break;
        if (out0.size && !may(p)) continue; // la otra que sale en este tick ya dejó su granja justa
        if (now < tr.rest[p.id] || !canDepart(p) || busy(p.id)) continue;
        if (rnd() < 1 - Math.exp(-CONFIG.departPerMin * traitOf(p).go * ms / MIN)) {
          out.push({ type: 'depart', pet: p.id, area: destFor(farm, p, rnd), until: now + tripFor(p, rnd) });
          out0.add(p.id);
          if (!open) break; // antes de la Pradera, de a una (como en la v1.19)
        }
      }
    }
    return out;
  }

  // (v1.20) A dónde sale por su cuenta: el bosque, o la otra granja (con la Granja Pradera abierta).
  // (v1.20.1) Según el contexto (CONFIG.dest): la otra granja tira más si hay alguien allá (y menos si está vacía), si
  // tiene juguetes puestos y para una sociable; el bosque, para una curiosa o con una anomalía esperando. El lugar al que
  // fue la última vez (en la sesión) tira menos: van variando.
  const recents = new WeakMap(); // farm → (petId → área de su última excursión): la sesión, no se guarda
  const recentOf = (farm) => { let m = recents.get(farm); if (!m) recents.set(farm, (m = new Map())); return m; };
  function destFor(farm, pet, rnd) {
    const h = H(), other = h.FARMS.find((f) => f !== h.homeOf(pet));
    if (!other || !h.reachable(farm, other) || !h.reachable(farm, 'frontier_farm')) return 'data_forest';
    const D = CONFIG.dest, last = recentOf(farm).get(pet.id);
    const there = (farm.pets || []).filter((p) => p.id !== pet.id && h.placeOf(farm, p.id).area === other).length;
    const toys = Object.values(farm.props || {}).filter((t) => t && t.state === 'placed' && (t.farm || 'home') === other).length;
    let farmW = D.farm * (there ? 1 : D.empty) * (toys >= 2 ? D.toys : 1) * (pet.personality === 'sociable' ? D.sociable : 1);
    let forestW = (pet.personality === 'curioso' ? D.curious : 1) * (farm.forest && farm.forest.anomaly ? D.anomaly : 1);
    if (last === other) farmW *= D.again;
    if (last === 'data_forest') forestW *= D.again;
    return (rnd || Math.random)() * (farmW + forestW) < farmW ? other : 'data_forest';
  }

  // Ejecuta una intención ya, sin pantalla (nadie la ve). Devuelve qué pasó ({ type, pet, … }) o null.
  function apply(farm, it, rnd) {
    if (!it) return null;
    if (it.type === 'depart') return depart(farm, it.pet, it.area, { auto: true, until: it.until }) ? { type: 'depart', pet: it.pet, area: it.area, auto: true } : null;
    // (v1.20.1) from: la sección de la que vuelve (para que la granja sepa si lo vio).
    if (it.type === 'return') { const t = H().awayOf(farm, it.pet), area = t && t.area, from = t && sectionNow(farm, it.pet); return goHome(farm, it.pet, rnd) ? { type: 'return', pet: it.pet, area, from, auto: it.auto, why: it.why } : null; }
    if (it.type === 'hop') { const from = sectionNow(farm, it.pet); return hop(farm, it.pet, it.to) ? { type: 'hop', pet: it.pet, from, to: it.to } : null; }
    if (it.type === 'cross') { const t = H().awayOf(farm, it.pet), from = t && t.area; return cross(farm, it.pet, it.to, !it.auto) ? { type: 'cross', pet: it.pet, from, to: it.to, auto: !!it.auto } : null; } // (v1.22)
    if (it.type === 'discover') { const r = discover(farm, it.pet, it.key); return r ? Object.assign({ type: 'discover', pet: it.pet }, r) : null; }
    return null;
  }

  // Fuera de cámara: la anomalía del bosque que ya toca aparece en una sección con alguien adentro (si la granja muestra
  // una sección ocupada del bosque, la hace aparecer ella: ver farmScreen.syncForest). Devuelve la anomalía o null.
  function spawnForest(farm, shownSection, rnd) {
    const F = FD();
    if (!F) return null;
    F.schedule(farm, rnd);
    if (!F.due(farm)) return null;
    const occ = F.occupied(farm);
    if (!occ.length || (shownSection && occ.includes(shownSection))) return null;
    const section = occ[Math.floor((rnd || Math.random)() * occ.length) % occ.length], map = sectionMap(section);
    return map ? F.spawn(farm, section, { map, nav: navOf(map) }, rnd) : null;
  }

  // El tick de game.js: decide, y cada intención la hace la granja (si la mascota está en pantalla) o apply. screen: la
  // granja si está a la vista (takeIntent, noteTrip, shownForestSection), o null. Devuelve { changed, done: [...] }.
  function run(farm, ms, env) {
    env = env || {};
    const sc = env.screen || null, rnd = env.rnd;
    const intents = tick(farm, ms, {
      rnd,
      live: (id) => !!(sc && sc.isLive && sc.isLive(id)),
      busy: (id) => !!(sc && sc.isBusy && sc.isBusy(id)),
      going: (id) => !!(sc && sc.isGoing && sc.isGoing(id)) // (v1.20.1)
    });
    const done = [];
    let changed = false;
    for (const it of intents) {
      const r = dispatch(farm, it, sc, rnd);
      if (r === 'taken') changed = true;
      else if (r && typeof r === 'object') { done.push(r); changed = true; }
    }
    const born = spawnForest(farm, sc && sc.shownForestSection ? sc.shownForestSection() : null, rnd);
    if (born) changed = true;
    return { changed, done, intents, born };
  }
  // Una intención: la granja si la mascota está en pantalla ('taken': camina a la salida; 'busy': otro tick), si no
  // apply ya (y la granja avisa: noteTrip). Devuelve 'taken', 'busy', lo que pasó ({ type, … }) o null. (run, panel admin)
  function dispatch(farm, it, sc, rnd) {
    const took = sc && sc.takeIntent ? sc.takeIntent(it) : null;
    if (took) return took;
    const r = apply(farm, it, rnd);
    if (r && sc && sc.noteTrip) { try { sc.noteTrip(r); } catch (e) { console.warn('[excursions] noteTrip', e); } }
    return r;
  }
  // Panel admin / pruebas: la intención que tocaría para esta mascota, ya (sin esperar pausas ni sorteos): salir si
  // está en casa, volver si está de visita (o seguir por el sendero: kind 'hop'). Devuelve la intención o null.
  // (v1.20) kind 'visit': de visita a la otra granja (si está abierta).
  function intentFor(farm, petId, kind, rnd) {
    const h = H(), pet = petOf(farm, petId), t = pet && h.awayOf(farm, petId), clock = h.ensure(farm).trips.clock;
    if (!pet) return null;
    if (!t && kind === 'visit') {
      const other = h.FARMS.find((f) => f !== h.homeOf(pet));
      return h.reachable(farm, other) && h.reachable(farm, 'frontier_farm') ? { type: 'depart', pet: petId, area: other, until: clock + tripFor(pet, rnd) } : null;
    }
    if (kind === 'visit') return null;
    if (kind === 'nexus') return t && !h.isFarm(t.area) ? { type: 'cross', pet: petId, to: t.area === 'digital_nexus' ? 'data_forest' : 'digital_nexus', auto: !!t.auto } : null; // (v1.22)
    if (!t) return kind === 'return' || kind === 'hop' ? null : { type: 'depart', pet: petId, area: 'data_forest', until: clock + tripFor(pet, rnd) };
    if (kind === 'hop') { const to = h.sectionsOf(t.area).find((s) => s !== sectionNow(farm, petId)); return to ? { type: 'hop', pet: petId, to } : null; }
    return kind === 'depart' ? null : { type: 'return', pet: petId, why: 'admin', auto: !!t.auto };
  }

  window.Excursions = { CONFIG, canDepart, urgent, restFor, tripFor, tick, apply, run, dispatch, intentFor, spawnForest, depart, goHome, hop, cross, discover, arrivalIn, homeSpot, sectionMap, navOf, farmMap, destFor };
})();
