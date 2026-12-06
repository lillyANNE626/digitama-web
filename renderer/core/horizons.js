// Horizontes digitales (v1.17): el progreso del mundo de la granja, no de una mascota.
//
// La etapa más alta que alcanzó alguna vez cualquier Digimon del jugador desbloquea, para siempre, un destino:
//   Champion → Bosque de Datos (data_forest): se puede visitar.
//   Ultimate → Granja de la Frontera (frontier_farm): queda registrado; todavía no existe (versión futura).
//   Mega     → destino especial (special): igual, registrado y sin contenido todavía.
// Alcanzar una etapa más alta cumple también las anteriores. Nada lo deshace: renacer, morir, evolucionar, la
// Jogress o quitar una mascota sólo cambian farm.pets; farm.horizons sólo crece.
//
// farm.horizons = {
//   highest: 'Rookie' | … | null,     etapa más alta registrada (null: ninguna todavía, ej. sólo huevos)
//   unlocked: ['data_forest', …],      destinos desbloqueados, en el orden de MILESTONES
//   shown: ['data_forest', …],         terminales que ya se materializaron en la granja (el efecto sale una vez)
//   travel: null | { pet, area, section, x, y, zone }   la mascota que está de visita y dónde (v1.17, ver farmScreen)
//     section (v1.18): la sección del destino en la que está (el Bosque de Datos tiene dos: el claro y la ribera; sin
//     section, la primera). Moverse entre secciones sólo cambia esto y el lugar: el destino es el mismo.
// }
//
// Migración (partidas sin `horizons`): la etapa de cada mascota actual y, como único historial confiable, una
// Jogress o un despertar ya anunciados (farm.jogressSeen: sólo se marcan con mascotas en Mega). No se inventa
// nada más: con una mascota que renació, lo que alcanzó la anterior no se puede saber y no cuenta.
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
    frontier_farm: { milestone: 'ultimate', playable: false },
    special: { milestone: 'mega', playable: false }
  };
  const AREA_IDS = MILESTONES.map((m) => m.area);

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
    const out = { highest, unlocked: all, shown: sortAreas([...new Set(shown)].filter((a) => all.includes(a))), travel: null };
    const t = src && src.travel;
    if (t && typeof t === 'object' && typeof t.pet === 'string' && AREAS[t.area] && AREAS[t.area].playable && all.includes(t.area)) {
      out.travel = { pet: t.pet, area: t.area };
      if (sectionsOf(t.area).includes(t.section) && t.section !== sectionsOf(t.area)[0]) out.travel.section = t.section; // (v1.18)
      if (Number.isFinite(t.x) && Number.isFinite(t.y)) { out.travel.x = t.x; out.travel.y = t.y; if (typeof t.zone === 'string') out.travel.zone = t.zone; }
    }
    return out;
  }

  function ensure(farm) {
    if (!farm.horizons || typeof farm.horizons !== 'object') farm.horizons = normalize(null, farm);
    return farm.horizons;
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

  const unlocked = (farm, area) => !!(farm && farm.horizons && farm.horizons.unlocked.includes(area));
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
  function sectionOf(farm) {
    const t = travel(farm);
    if (!t) return null;
    return sectionsOf(t.area).includes(t.section) ? t.section : (sectionsOf(t.area)[0] || null);
  }
  // Cambia la sección de la visita en curso. pos: dónde aparece la mascota en la nueva ({ x, y, zone }); sin pos,
  // en la llegada de la sección. Devuelve si cambió.
  function moveSection(farm, section, pos) {
    const t = travel(farm);
    if (!t || !sectionsOf(t.area).includes(section) || sectionOf(farm) === section) return false;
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
  function startTravel(farm, petId, area) {
    const h = ensure(farm), pet = (farm.pets || []).find((p) => p.id === petId);
    if (!playable(area) || !h.unlocked.includes(area)) return { ok: false, why: 'area' };
    const why = cannotTravel(pet);
    if (why) return { ok: false, why };
    h.travel = { pet: petId, area };
    return { ok: true };
  }
  function endTravel(farm) {
    const h = ensure(farm);
    if (!h.travel) return false;
    h.travel = null;
    return true;
  }
  // La visita sigue siendo válida (la mascota existe, no murió ni volvió a ser huevo, y el destino sigue). Si no,
  // vuelve a casa sola. Dormirse durante la visita no la corta (duerme allá). Devuelve si cambió algo.
  function checkTravel(farm) {
    const h = ensure(farm), t = h.travel;
    if (!t) return false;
    const pet = (farm.pets || []).find((p) => p.id === t.pet);
    const why = cannotTravel(pet);
    if (!pet || (why && why !== 'sleeping') || !playable(t.area) || !h.unlocked.includes(t.area)) { h.travel = null; return true; }
    return false;
  }
  const travel = (farm) => (farm && farm.horizons && farm.horizons.travel) || null;
  const travellerId = (farm) => { const t = travel(farm); return t ? t.pet : null; };

  window.Horizons = {
    STAGES, MILESTONES, AREAS, AREA_IDS, rank, stageOf, highestOf, areasFor,
    normalize, ensure, record, unlocked, playable, pendingShow, markShown,
    cannotTravel, startTravel, endTravel, checkTravel, travel, travellerId, sectionsOf, sectionOf, moveSection
  };
})();
