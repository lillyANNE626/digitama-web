// Horizontes digitales (v1.17): el progreso del mundo de la granja, no de una mascota.
//
// La etapa más alta que alcanzó alguna vez cualquier Digimon del jugador desbloquea, para siempre, un destino:
//   Champion → Bosque de Datos (data_forest): se puede visitar.
//   Ultimate → Granja Pradera (frontier_farm): (v1.20) una segunda granja residencial, con lugar para dos más.
//   Mega     → destino especial (special): igual, registrado y sin contenido todavía.
// Alcanzar una etapa más alta cumple también las anteriores. Nada lo deshace: renacer, morir, evolucionar, la
// Jogress o quitar una mascota sólo cambian farm.pets; farm.horizons sólo crece.
//
// farm.horizons = {
//   highest: 'Rookie' | … | null,     etapa más alta registrada (null: ninguna todavía, ej. sólo huevos)
//   unlocked: ['data_forest', …],      destinos desbloqueados, en el orden de MILESTONES
//   shown: ['data_forest', …],         terminales que ya se materializaron en la granja (el efecto sale una vez)
//   away: { [petId]: { pet, area, section?, x?, y?, zone?, auto?, until?, homeward? } }   (v1.19, Free Spirits)
//     Dónde está de verdad cada mascota que no está en casa (sin registro: en casa, en pet.farmX/Y). Reemplaza a
//     `travel` (v1.17–v1.18: una sola visitante), que se migra al cargar. section (v1.18): la sección del destino (el
//     Bosque de Datos tiene dos: el claro y la ribera; sin section, la primera). x/y/zone: su lugar allá (sin ellos,
//     la llegada). auto: salió sola (world/excursions.js), y until es cuándo (reloj de trips) quiere volver; homeward:
//     ya va camino a casa. Lo que se ve en pantalla (la cámara) no está acá: mirar un lugar no mueve a nadie.
//   trips: { clock, rest: { [petId]: ms }, quiet?, inv }   (v1.19) el reloj de las excursiones (corre con la app
//     abierta), desde cuándo cada una puede volver a salir sola (rest) y cualquiera (quiet); inv: la investigación de
//     una anomalía fuera de cámara.
// }
//
// Migración (partidas sin `horizons`): la etapa de cada mascota actual y, como único historial confiable, una
// Jogress o un despertar ya anunciados (farm.jogressSeen: sólo se marcan con mascotas en Mega). No se inventa
// nada más: con una mascota que renació, lo que alcanzó la anterior no se puede saber y no cuenta.
//
// (v1.20, A Second Home) Granjas residenciales: 'home' (la DigiFarm, siempre) y 'frontier_farm' (la Granja Pradera,
// desde Ultimate). Cada mascota vive en una (pet.homeFarm; sin él, la DigiFarm) y ese es su hogar: allí tiene su cama
// y allí vuelve. `away` sigue diciendo "no está en su casa": una de la Pradera que visita la DigiFarm tiene
// { area: 'home' }. Lugar por granja (FARM_SLOTS): 4 en la DigiFarm y 2 en la Pradera; cuentan sus residentes, estén
// donde estén (de visita no libera su lugar).
//
// Lógica pura (sin DOM): la usan state.js al cargar, game.js en cada cambio de estado y las pruebas de Node.
(function () {
  const STAGES = ['Digitama', 'Baby I', 'Baby II', 'Rookie', 'Champion', 'Ultimate', 'Mega'];
  const MILESTONES = [
    { id: 'champion', stage: 'Champion', area: 'data_forest' },
    { id: 'ultimate', stage: 'Ultimate', area: 'frontier_farm' },
    { id: 'mega', stage: 'Mega', area: 'special' }
  ];
  // playable: se puede viajar en esta versión. Los otros dos tienen su terminal, pero avisan que no están listos.
  const AREAS = {
    data_forest: { milestone: 'champion', playable: true, sections: ['clearing', 'riverside'] },
    frontier_farm: { milestone: 'ultimate', playable: true, residential: true }, // (v1.20) la Granja Pradera
    special: { milestone: 'mega', playable: false },
    // (v1.22) El Nexo Digital: más adentro del Bosque de Datos (via). No es otro hito ni se guarda aparte: está abierto
    // siempre que el bosque lo esté (Champion alguna vez), así que tampoco se vuelve a cerrar.
    digital_nexus: { via: 'data_forest', playable: true }
  };
  // De qué destino desbloqueado depende un lugar (casi siempre, él mismo).
  const viaOf = (area) => (AREAS[area] && AREAS[area].via) || area;
  const AREA_IDS = MILESTONES.map((m) => m.area);
  // (v1.20) Las granjas donde se puede vivir, y cuántas residentes admite cada una.
  const FARMS = ['home', 'frontier_farm'];
  const FARM_SLOTS = { home: 4, frontier_farm: 2 };
  const homeOf = (pet) => (pet && pet.homeFarm === 'frontier_farm' ? 'frontier_farm' : 'home');
  const isFarm = (area) => FARMS.includes(area);
  // Si se puede estar en un lugar con lo desbloqueado: la DigiFarm siempre; el resto, si se juega y está abierto.
  const reach = (area, unlockedList) => area === 'home' || (!!AREAS[area] && AREAS[area].playable && unlockedList.includes(viaOf(area)));

  const rank = (stage) => STAGES.indexOf(stage);
  // La etapa de una mascota: la de su especie en el árbol (la que manda), o la guardada si la especie no está.
  function stageOf(pet) {
    if (!pet || typeof pet !== 'object') return null;
    const rule = window.EVOLUTION_RULES && window.EVOLUTION_RULES[pet.species];
    const st = rule && rule.stage ? rule.stage : pet.stage;
    return rank(st) >= 0 ? st : null;
  }
  const higher = (a, b) => (rank(b) > rank(a) ? b : a);
  function highestOf(pets) {
    let best = null;
    for (const p of pets || []) { const st = stageOf(p); if (st) best = best ? higher(best, st) : st; }
    return best;
  }
  // Destinos que corresponden a una etapa (todas las de menor o igual rango).
  const areasFor = (stage) => (stage ? MILESTONES.filter((m) => rank(stage) >= rank(m.stage)).map((m) => m.area) : []);
  const sortAreas = (list) => AREA_IDS.filter((a) => list.includes(a));

  // Lee farm.horizons de un guardado (lo inválido se descarta). Sin `horizons` (partida anterior a v1.17) se
  // reconstruye con lo que la partida ya prueba (ver arriba). Idempotente: normalizar dos veces da lo mismo.
  function normalize(rawH, rawFarm) {
    const src = rawH && typeof rawH === 'object' && !Array.isArray(rawH) ? rawH : null;
    let highest = src && rank(src.highest) >= 0 ? src.highest : null;
    const unlocked = src && Array.isArray(src.unlocked) ? src.unlocked.filter((a) => AREA_IDS.includes(a)) : [];
    const shown = src && Array.isArray(src.shown) ? src.shown.filter((a) => AREA_IDS.includes(a)) : [];
    if (!src) {
      // Migración: las mascotas de ahora y las Jogress / despertares anunciados (sólo pasan en Mega).
      const pets = rawFarm && Array.isArray(rawFarm.pets) ? rawFarm.pets : [];
      highest = highestOf(pets);
      const seen = rawFarm && rawFarm.jogressSeen && typeof rawFarm.jogressSeen === 'object' ? rawFarm.jogressSeen : {};
      if (Object.values(seen).some(Boolean)) highest = highest ? higher(highest, 'Mega') : 'Mega';
    }
    // Lo desbloqueado nunca se pierde; y la etapa registrada siempre cubre lo desbloqueado (y al revés).
    for (const a of unlocked) { const m = MILESTONES.find((x) => x.area === a); highest = highest ? higher(highest, m.stage) : m.stage; }
    const all = sortAreas([...new Set(unlocked.concat(areasFor(highest)))]);
    const out = { highest, unlocked: all, shown: sortAreas([...new Set(shown)].filter((a) => all.includes(a))), away: {}, trips: normalizeTrips(src && src.trips) };
    // (v1.19) Dónde está cada una. Lo inválido se descarta (esa mascota queda en casa, en su lugar de siempre).
    const rawPets = rawFarm && Array.isArray(rawFarm.pets) ? rawFarm.pets : [];
    const add = (t, id) => {
      const pet = typeof id === 'string' ? id : t && t.pet;
      if (!t || typeof t !== 'object' || typeof pet !== 'string' || out.away[pet] || !reach(t.area, all)) return;
      // (v1.20) "De visita" en su propia casa no es una visita: queda en casa.
      const rp = rawPets.find((p) => p && p.id === pet);
      if (rp && homeOf(rp) === t.area) return;
      const r = { pet, area: t.area };
      if (sectionsOf(t.area).includes(t.section) && t.section !== sectionsOf(t.area)[0]) r.section = t.section; // (v1.18)
      if (Number.isFinite(t.x) && Number.isFinite(t.y)) { r.x = t.x; r.y = t.y; if (typeof t.zone === 'string') r.zone = t.zone; }
      if (t.auto === true) { r.auto = true; if (Number.isFinite(t.until)) r.until = t.until; }
      if (t.homeward === true) r.homeward = true;
      out.away[pet] = r;
    };
    const aw = src && src.away;
    if (aw && typeof aw === 'object' && !Array.isArray(aw)) for (const [id, t] of Object.entries(aw)) add(t, id);
    add(src && src.travel); // (v1.17–v1.18) la visitante de antes: sigue de visita, donde estaba
    return out;
  }
  // (v1.19) El reloj de las excursiones y sus pausas (world/excursions.js). Números inválidos: se descartan.
  function normalizeTrips(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const rest = {};
    if (src.rest && typeof src.rest === 'object' && !Array.isArray(src.rest)) for (const [id, ms] of Object.entries(src.rest)) if (Number.isFinite(ms) && ms >= 0) rest[id] = ms;
    const i = src.inv;
    const inv = i && typeof i === 'object' && typeof i.pet === 'string' && typeof i.key === 'string' && Number.isFinite(i.at) ? { pet: i.pet, key: i.key, at: i.at } : null;
    const out = { clock: Number.isFinite(src.clock) && src.clock >= 0 ? src.clock : 0, rest, inv };
    if (Number.isFinite(src.quiet) && src.quiet >= 0) out.quiet = src.quiet;
    return out;
  }

  function ensure(farm) {
    if (!farm.horizons || typeof farm.horizons !== 'object') farm.horizons = normalize(null, farm);
    const h = farm.horizons;
    if (!h.away || typeof h.away !== 'object' || Array.isArray(h.away)) h.away = {}; // (v1.19) una granja armada a mano
    if (!h.trips || typeof h.trips !== 'object') h.trips = normalizeTrips(null);
    return h;
  }

  // Registra la etapa de las mascotas actuales. Devuelve los destinos recién desbloqueados ([] casi siempre):
  // sin efecto si nada subió, y nunca dos veces el mismo (aunque dos mascotas lleguen a la vez).
  function record(farm) {
    if (!farm) return [];
    const h = ensure(farm), now = highestOf(farm.pets);
    if (now && (!h.highest || rank(now) > rank(h.highest))) h.highest = now;
    const fresh = areasFor(h.highest).filter((a) => !h.unlocked.includes(a));
    if (fresh.length) h.unlocked = sortAreas(h.unlocked.concat(fresh));
    return fresh;
  }

  const unlocked = (farm, area) => !!(farm && farm.horizons && farm.horizons.unlocked.includes(viaOf(area)));
  // (v1.20) Si se puede ir a un lugar ahora (la DigiFarm siempre).
  const reachable = (farm, area) => reach(area, (farm && farm.horizons && farm.horizons.unlocked) || []);
  // ---- Residencia (v1.20) ----
  // Lugar de una granja: el suyo si está abierta (la Pradera, desde Ultimate), 0 si no.
  const capacityOf = (farm, id) => (isFarm(id) && reachable(farm, id) ? FARM_SLOTS[id] : 0);
  const residentsOf = (farm, id) => ((farm && farm.pets) || []).filter((p) => homeOf(p) === id);
  const roomIn = (farm, id) => capacityOf(farm, id) - residentsOf(farm, id).length;
  // Muda a una mascota a otra granja (sólo el registro; quien la mueve en pantalla es farmScreen). Su lugar de ahora
  // no cambia: si estaba en su casa vieja, queda "de visita" allí, camino a la nueva (homeward); si estaba de visita en
  // la nueva, ya está en casa (su lugar de la visita pasa a ser su lugar de casa). La cama se reasigna en la nueva.
  // { ok, why }: why 'same' | 'area' | 'full' | 'missing'.
  function setHome(farm, petId, to) {
    const h = ensure(farm), pet = (farm.pets || []).find((p) => p.id === petId);
    if (!pet) return { ok: false, why: 'missing' };
    const from = homeOf(pet);
    if (!isFarm(to) || !reachable(farm, to)) return { ok: false, why: 'area' };
    if (from === to) return { ok: false, why: 'same' };
    if (roomIn(farm, to) <= 0) return { ok: false, why: 'full' };
    const t = h.away[petId];
    if (!t) {
      // En su casa vieja: queda allá de visita, en su lugar de siempre, y vuelve caminando a la nueva.
      const r = { pet: petId, area: from, homeward: true };
      if (Number.isFinite(pet.farmX) && Number.isFinite(pet.farmY)) { r.x = pet.farmX; r.y = pet.farmY; if (typeof pet.farmZone === 'string') r.zone = pet.farmZone; }
      h.away[petId] = r;
      pet.farmX = null; pet.farmY = null; pet.farmZone = null;
    } else if (t.area === to) {
      // Ya estaba de visita en la nueva: ahí se queda, ya en su casa.
      pet.farmX = Number.isFinite(t.x) ? t.x : null; pet.farmY = Number.isFinite(t.y) ? t.y : null; pet.farmZone = typeof t.zone === 'string' ? t.zone : null;
      delete h.away[petId];
    } else {
      // De visita en otro lado: sigue allá; cuando vuelva, vuelve a la nueva. Su lugar de casa viejo no sirve.
      pet.farmX = null; pet.farmY = null; pet.farmZone = null;
    }
    pet.homeFarm = to;
    pet.bed = null;
    return { ok: true, from };
  }
  const playable = (area) => !!(AREAS[area] && AREAS[area].playable);
  // Terminales desbloqueadas que todavía no se materializaron (en orden).
  const pendingShow = (farm) => { const h = ensure(farm); return h.unlocked.filter((a) => !h.shown.includes(a)); };
  function markShown(farm, area) {
    const h = ensure(farm);
    if (!h.unlocked.includes(area) || h.shown.includes(area)) return false;
    h.shown = sortAreas(h.shown.concat([area]));
    return true;
  }

  // ---- Secciones de un destino (v1.18) ----
  // Todas se desbloquean juntas con el destino. Se llega siempre a la primera (la de la terminal de vuelta).
  const sectionsOf = (area) => (AREAS[area] && AREAS[area].sections) || [];
  const ALL_SECTIONS = () => Object.values(AREAS).flatMap((a) => a.sections || []);
  const secOf = (t) => (t ? (sectionsOf(t.area).includes(t.section) ? t.section : (sectionsOf(t.area)[0] || null)) : null);
  // La sección en la que está una mascota de visita (null: en casa). (Sin petId: la primera de visita, como antes.)
  function sectionOf(farm, petId) { return secOf(petId == null ? travel(farm) : awayOf(farm, petId)); }
  // Cambia de sección a una mascota de visita. pos: dónde aparece en la nueva ({ x, y, zone }); sin pos, en la llegada
  // de la sección. Devuelve si cambió. (Compatibilidad: moveSection(farm, section, pos) mueve a la primera de visita.)
  function moveSection(farm, petId, section, pos) {
    if (ALL_SECTIONS().includes(petId) && (section == null || typeof section === 'object')) { pos = section; section = petId; petId = travellerId(farm); }
    const t = awayOf(farm, petId);
    if (!t || !sectionsOf(t.area).includes(section) || secOf(t) === section) return false;
    for (const k of ['x', 'y', 'zone']) delete t[k];
    if (section === sectionsOf(t.area)[0]) delete t.section; else t.section = section;
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) { t.x = pos.x; t.y = pos.y; if (typeof pos.zone === 'string') t.zone = pos.zone; }
    return true;
  }

  // ---- Viaje (una mascota de visita) ----
  // Quién puede viajar: viva, no huevo y despierta. Devuelve null si puede, o el motivo.
  function cannotTravel(pet) {
    if (!pet) return 'missing';
    if (pet.dead) return 'dead';
    if (window.PetCore && window.PetCore.isEgg ? window.PetCore.isEgg(pet) : stageOf(pet) === 'Digitama') return 'egg';
    if (pet.sleeping) return 'sleeping';
    return null;
  }
  // (v1.19) Varias pueden estar de visita a la vez, cada una con su registro. opts: { auto, until } si sale sola
  // (world/excursions.js). Una que ya está de visita no vuelve a salir: why 'away'.
  function startTravel(farm, petId, area, opts) {
    const h = ensure(farm), pet = (farm.pets || []).find((p) => p.id === petId);
    if (!reach(area, h.unlocked)) return { ok: false, why: 'area' };
    const why = cannotTravel(pet);
    if (why) return { ok: false, why };
    if (homeOf(pet) === area) return { ok: false, why: 'home' }; // (v1.20) a su propia casa no se "va de visita"
    if (h.away[petId]) return { ok: false, why: 'away' };
    const r = { pet: petId, area };
    if (opts && opts.auto) { r.auto = true; if (Number.isFinite(opts.until)) r.until = opts.until; }
    h.away[petId] = r;
    return { ok: true };
  }
  // (v1.22) De un destino al de al lado (el bosque y el Nexo) sin pasar por casa: es la misma visita (auto, until y
  // homeward siguen). pos: dónde aparece; sin pos, en la llegada. Devuelve si cambió.
  function crossTo(farm, petId, area, pos) {
    const h = ensure(farm), t = h.away[petId];
    if (!t || isFarm(area) || isFarm(t.area) || t.area === area || viaOf(t.area) !== viaOf(area) || !reach(area, h.unlocked)) return false;
    for (const k of ['x', 'y', 'zone', 'section']) delete t[k];
    t.area = area;
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) { t.x = pos.x; t.y = pos.y; if (typeof pos.zone === 'string') t.zone = pos.zone; }
    return true;
  }
  // Vuelve a casa (su lugar de casa lo pone quien la trae). Sin petId: la primera de visita (como antes).
  function endTravel(farm, petId) {
    const h = ensure(farm), id = petId == null ? travellerId(farm) : petId;
    if (id == null || !h.away[id]) return false;
    delete h.away[id];
    return true;
  }
  // Cada visita sigue siendo válida (la mascota existe, no murió ni volvió a ser huevo, y el destino sigue). Si no,
  // vuelve a casa sola. Dormirse durante la visita no la corta (duerme allá). Devuelve si cambió algo.
  function checkTravel(farm) {
    const h = ensure(farm);
    let changed = false;
    for (const [id, t] of Object.entries(h.away)) {
      const pet = (farm.pets || []).find((p) => p.id === id);
      const why = cannotTravel(pet);
      if (!pet || (why && why !== 'sleeping') || !reach(t.area, h.unlocked) || homeOf(pet) === t.area) { delete h.away[id]; changed = true; }
    }
    return changed;
  }
  const awayMap = (farm) => (farm && farm.horizons && farm.horizons.away) || {};
  const awayOf = (farm, petId) => awayMap(farm)[petId] || null;
  const awayIds = (farm) => Object.keys(awayMap(farm));
  // (Compatibilidad v1.17–v1.18) travel(farm): la primera de visita; travel(farm, petId): la visita de esa.
  function travel(farm, petId) {
    if (petId != null) return awayOf(farm, petId);
    const ids = awayIds(farm);
    return ids.length ? awayMap(farm)[ids[0]] : null;
  }
  const travellerId = (farm) => { const t = travel(farm); return t ? t.pet : null; };
  // Dónde está de verdad: { area, section } (en casa: su granja, section null).
  function placeOf(farm, petId) {
    const t = awayOf(farm, petId);
    if (t) return { area: t.area, section: secOf(t) };
    return { area: homeOf(((farm && farm.pets) || []).find((p) => p.id === petId)), section: null };
  }

  window.Horizons = {
    STAGES, MILESTONES, AREAS, AREA_IDS, rank, stageOf, highestOf, areasFor,
    normalize, normalizeTrips, ensure, record, unlocked, playable, pendingShow, markShown,
    cannotTravel, startTravel, endTravel, checkTravel, travel, travellerId, sectionsOf, sectionOf, moveSection,
    awayOf, awayIds, placeOf,
    FARMS, FARM_SLOTS, homeOf, isFarm, reachable, capacityOf, residentsOf, roomIn, setHome, // (v1.20)
    viaOf, crossTo // (v1.22)
  };
})();
