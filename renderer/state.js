// Guardado de la granja (v1.4): varias mascotas en localStorage.dwdsFarm.
//
//   { version: 2, pets: [ { id, num, ...estado de la mascota } ], activePetId, nextNum, lastSaved,
//     world: { clock: { baseWorld, baseReal, speed }, lighting, audio: { on, master, bgm, sfx, ambient } } }
//   (world desde v1.6; audio desde v1.6.2, que reemplaza a music: { volume } de v1.6.1)
//   props: { basket: { x, y }, ball: { state, x?, y? }, … } (v1.14; estados desde v1.16, ver normalizeProps)
//          (v1.20.1) meadowBasket: { x, y }, el lugar de la canasta en la Granja Pradera (la misma colección)
//   discovery: { simMs, nextAt, anomaly } (v1.16, ver normalizeDiscovery)
//   horizons: { highest, unlocked, shown, travel } (v1.17, progreso del mundo: ver core/horizons.js)
//   forest: { simMs, nextAt, anomaly } (v1.18, descubrimientos del Bosque de Datos: ver world/forestDiscovery.js)
//
// `id` es estable ("p1", "p2"…) y `num` es el número visible para distinguir dos de la misma
// especie. El reloj offline es uno solo para toda la granja (lastSaved).
//
// Migración desde v1.3 (una mascota en localStorage.dwdsPet), segura y repetible:
//   1. se arma la granja con esa mascota como p1 y se escribe dwdsFarm;
//   2. se relee y se compara; recién si coincide se copia dwdsPet a dwdsPet_v1 (respaldo)
//      y se borra dwdsPet. Si algo falla, dwdsPet queda intacto y se reintenta en la próxima carga.
//   Si dwdsFarm ya existe no se vuelve a migrar (nunca duplica mascotas).
const FARM_KEY = "dwdsFarm";
const OLD_KEY = "dwdsPet";
const BACKUP_KEY = "dwdsPet_v1";
// Exportar / importar (v1.8 web): archivo JSON con la granja tal como se guarda. Al importar, la
// granja anterior queda en IMPORT_BACKUP_KEY (se puede volver a ella) y no se guarda nada más hasta
// recargar (así el autosave no pisa lo importado).
const IMPORT_BACKUP_KEY = "dwdsFarm_beforeImport";
const SAVE_FORMAT = "digitamagochi-save";
const SAVE_FORMAT_VERSION = 1;
const MAX_IMPORT_BYTES = 1024 * 1024;
const MAX_PETS = 4; // las residentes de la DigiFarm (v1.20: ver FARM_SLOTS)
// (v1.20, A Second Home) Lugar por granja residencial (igual que Horizons.FARM_SLOTS): la DigiFarm 4 y la Granja
// Pradera 2 (desde Ultimate). MAX_TOTAL: el total posible, el máximo de un guardado.
const FARM_SLOTS = { home: 4, frontier_farm: 2 };
const MAX_TOTAL = 6;
// Rasgo de personalidad (v1.5): sólo cambia qué hace cada una en la granja (world/petBehavior.js),
// no el balance. Es estable por mascota y se guarda con ella.
const PERSONALITIES = ["curioso", "sociable", "tranquilo", "jugueton"];

// Huevo de una línea al azar (los que tienen egg: true en rules.js). `random` se puede pasar
// para elegir una línea fija (pruebas).
function randomEgg(random) {
  const rules = window.EVOLUTION_RULES;
  const eggs = Object.keys(rules).filter((k) => rules[k].egg);
  return eggs[Math.floor((random ?? Math.random()) * eggs.length) % eggs.length];
}

// Huevo de cada especie: el de la línea que llega a ella siguiendo las ramas. Las que se alcanzan
// desde más de una línea (Numemon) o desde ninguna (las del panel admin) no tienen línea.
function eggOf(species) {
  const rules = window.EVOLUTION_RULES;
  const owner = {};
  for (const egg of Object.keys(rules).filter((k) => rules[k].egg)) {
    const seen = new Set([egg]);
    const todo = [egg];
    while (todo.length) {
      for (const b of (rules[todo.pop()] || {}).branches || []) {
        if (seen.has(b.to)) continue;
        seen.add(b.to);
        todo.push(b.to);
      }
    }
    for (const sp of seen) owner[sp] = sp in owner ? null : egg;
  }
  return owner[species] || null;
}

// Huevo para una mascota que nace en `farm`: al azar, prefiriendo una línea que no tenga otra
// de la granja (sin contar a `except`, la que renace). Si están todas, cualquiera.
function freshEgg(farm, except) {
  const rules = window.EVOLUTION_RULES;
  const eggs = Object.keys(rules).filter((k) => rules[k].egg);
  const used = new Set(((farm && farm.pets) || []).filter((p) => p !== except).map((p) => eggOf(p.species)));
  const free = eggs.filter((e) => !used.has(e));
  const pool = free.length ? free : eggs;
  return pool[Math.floor(Math.random() * pool.length) % pool.length];
}

// Etapas de una línea en orden, siguiendo la primera rama (la de buen cuidado).
function lineChain(egg) {
  const rules = window.EVOLUTION_RULES;
  const chain = [egg];
  for (let r = rules[egg]; r && r.branches && r.branches[0] && !chain.includes(r.branches[0].to); r = rules[r.branches[0].to]) {
    chain.push(r.branches[0].to);
  }
  return chain;
}

// Corrección de una sola vez (v1.8.1) para granjas que quedaron con líneas repetidas de antes de
// freshEgg: la primera de cada línea se queda como está; las otras pasan a la misma etapa de una
// línea libre, conservando edad, stats, errores y vínculo. Si no hay líneas libres, no cambia nada.
// Corre una vez por granja (farm.linesChecked), así no deshace cambios hechos a mano después.
function fixRepeatedLines(farm) {
  if (farm.linesChecked) return [];
  farm.linesChecked = true;
  const rules = window.EVOLUTION_RULES;
  const eggs = Object.keys(rules).filter((k) => rules[k].egg);
  const used = new Set();
  const repeated = [];
  for (const pet of [...farm.pets].sort((a, b) => a.num - b.num)) {
    const egg = eggOf(pet.species);
    if (!egg) continue;
    if (used.has(egg)) repeated.push(pet); else used.add(egg);
  }
  const changed = [];
  for (const pet of repeated) {
    const free = eggs.filter((e) => !used.has(e));
    if (!free.length) break;
    const egg = free[Math.floor(Math.random() * free.length) % free.length];
    const to = lineChain(egg)[lineChain(eggOf(pet.species)).indexOf(pet.species)];
    if (!to || !rules[to]) continue;
    used.add(egg);
    changed.push({ id: pet.id, from: pet.species, to });
    pet.species = to;
    pet.stage = rules[to].stage;
    // (v1.22) Es otra línea: su historia es la de la nueva, no la que tenía.
    window.PetCore.ensureEvolution(Object.assign(pet, { evolutionPath: null, discoveredForms: null, formCare: null }));
  }
  return changed;
}

const DEFAULT_STATE = (species = randomEgg()) => ({
  species,
  stage: window.EVOLUTION_RULES[species].stage,
  generation: 1,
  ageMinutes: 0,
  hunger: 80, happiness: 80, hygiene: 80, energy: 80,
  weight: 10,
  discipline: 50, careMistakes: 0,
  sick: false, sickMinutes: 0,
  poop: 0, poopTimer: 0,
  sleeping: false,
  dead: false, deathCause: null,
  evoLocked: false, // sólo desde el panel admin
  // (v1.22) Historia de evolución: ver PetCore.ensureEvolution, que completa lo que está en null
  evolutionMode: "auto", evolutionPath: null, discoveredForms: null, formCare: null, evoAfter: null,
  bond: 0, lastBondPetAt: null, // vínculo (ver PetCore.TUNING.bond)
  farmX: null, farmY: null, farmZone: null, // posición en la DigiFarm (px del mapa; ver world/farmMap.js)
  personality: null,   // uno de PERSONALITIES; se completa al cargar (ver ensurePersonality)
  lastSocialAt: null,  // ageMinutes del último bonus social (ver PetCore.socialBonus)
  lastDropPlayAt: null, // (v1.19.1) ageMinutes del último vínculo por jugar con un juguete soltado (PetCore.playBond)
  bed: null,           // (v1.11) cama personal {x, y, color}; la asigna FarmProps.assignBeds
  homeFarm: "home",    // (v1.20) su granja: "home" (la DigiFarm) o "frontier_farm" (la Granja Pradera)
  calls: {},
  lastSaved: Date.now()
});
function clamp(v) {
  return Math.max(0, Math.min(100, v));
}
// Completa campos que no existían en partidas guardadas con versiones viejas.
function migrate(s) {
  const merged = Object.assign(DEFAULT_STATE(), s);
  if (typeof merged.poop === "boolean") merged.poop = merged.poop ? 1 : 0;
  // Especie que ya no está en el árbol: pasa a la primera de la misma etapa.
  const rules = window.EVOLUTION_RULES;
  if (!rules[merged.species]) {
    merged.species = Object.keys(rules).find((k) => rules[k].stage === merged.stage) || randomEgg();
    merged.stage = rules[merged.species].stage;
  }
  return window.PetCore.ensureEvolution(merged);
}

// Mascotas sin rasgo (partidas de v1.4 o anteriores) o con uno desconocido: uno fijo según su id
// (p1 curioso, p2 sociable, p3 tranquilo, p4 juguetón…). Así es el mismo en cada carga aunque
// la app se cierre antes de guardar, y la migración no depende del azar.
function defaultPersonality(id) {
  const n = Number(String(id || "").replace(/^p/, ""));
  const i = Number.isInteger(n) && n > 0 ? n - 1 : [...String(id)].reduce((h, c) => h + c.charCodeAt(0), 0);
  return PERSONALITIES[i % PERSONALITIES.length];
}
function ensurePersonality(pet) {
  if (!PERSONALITIES.includes(pet.personality)) pet.personality = defaultPersonality(pet.id);
}
// Para una mascota nueva: al azar, prefiriendo un rasgo que no tenga otra de la granja.
function randomPersonality(farm) {
  const used = new Set(farm.pets.map((p) => p.personality));
  const free = PERSONALITIES.filter((t) => !used.has(t));
  const pool = free.length ? free : PERSONALITIES;
  return pool[Math.floor(Math.random() * pool.length)];
}

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
// Lectura que no tira si el navegador bloquea el almacenamiento (modo privado estricto, cookies off).
function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function newPet(farm) {
  let num = farm.nextNum || 1;
  while (farm.pets.some((p) => p.id === `p${num}`)) num++;
  farm.nextNum = num + 1;
  return window.PetCore.ensureEvolution(Object.assign(DEFAULT_STATE(freshEgg(farm)), { id: `p${num}`, num }));
}

// Ambiente compartido (v1.6): referencia del reloj del mundo y preferencias de luz, en
// dwdsFarm.world. Partidas anteriores no lo tienen y arrancan con {} (el reloj se crea solo).
// Acá sólo se copia lo que tiene forma válida; los valores los valida WorldClock.
function normalizeWorld(w) {
  const out = {};
  if (!w || typeof w !== "object") return out;
  const c = w.clock;
  if (c && typeof c === "object" && [c.baseWorld, c.baseReal, c.speed].every(Number.isFinite)) {
    out.clock = { baseWorld: c.baseWorld, baseReal: c.baseReal, speed: c.speed };
  }
  if (typeof w.lighting === "string") out.lighting = w.lighting;
  // Audio (v1.6.2): { on, master, bgm, sfx, ambient }; sólo lo que tiene forma válida (el resto
  // lo completa audio/audioManager.js). Sin nada guardado arranca silenciado.
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const a = w.audio, m = w.music;
  if (a && typeof a === "object") {
    out.audio = {};
    if (typeof a.on === "boolean") out.audio.on = a.on;
    for (const k of ["master", "bgm", "sfx", "ambient"]) if (Number.isFinite(a[k])) out.audio[k] = clamp01(a[k]);
  } else if (m && typeof m === "object" && Number.isFinite(m.volume)) {
    // v1.6.1 guardaba sólo el volumen de la música (y sonaba): se respeta, con sonido activado.
    out.audio = { on: true, bgm: clamp01(m.volume) };
  }
  return out;
}

// Juguetes (v1.14, world/farmToys.js): sólo la posición de cada uno, { ball: { x, y }, … }. Lo que no tiene
// forma válida se descarta (la granja lo vuelve a colocar al entrar). Partidas anteriores: {}.
//
// (v1.16, Little Discoveries) Los juguetes se descubren: cada uno tiene una sola identidad y un estado,
//   { state: "undiscovered" }            todavía no se materializó
//   { state: "stored" }                  descubierto, adentro de la canasta
//   { state: "placed", x, y }            descubierto, en la granja (sin x/y: la granja lo coloca al entrar)
// La canasta no se descubre: sigue siendo { x, y }. Lo que sólo vive en el juguete (rodar, golpe, arrastre)
// sigue sin guardarse. El progreso es de la granja, no de una mascota: renacer, evolucionar o la Jogress no lo
// tocan (sólo cambian farm.pets).
// (v1.18) Más los del Bosque de Datos (world/forestDiscovery.js: se encuentran allá y van a la canasta de casa): cuatro
// juguetes y cuatro adornos. Una partida de antes los recibe sin descubrir (nunca regalados).
const TOY_KINDS = ["ball", "plush", "pinwheel", "dummy",
  "rubberDuck", "bubbleMachine", "xylophone", "mushroomCushion", "wildMushrooms", "dataCrystals", "forestLantern", "windChimes"]; // los que se descubren (en orden de la canasta)
// Juguetes que toda granja de antes de v1.16 ya tenía: v1.14 y v1.15 colocaban los cuatro siempre, en
// cualquier partida, aunque su lugar no estuviera guardado (assignToys los ponía al entrar). Una partida
// vieja los conserva todos; un juguete que se agregue después no está en esta lista y queda sin descubrir.
const LEGACY_TOYS = ["ball", "plush", "pinwheel", "dummy"];
const TOY_STATES = ["undiscovered", "stored", "placed"];
// legacy: la partida es de antes de v1.16 (no tiene `discovery`).
function normalizeProps(p, legacy) {
  const out = {};
  const src = p && typeof p === "object" && !Array.isArray(p) ? p : {};
  const xy = (v) => v && typeof v === "object" && Number.isFinite(v.x) && Number.isFinite(v.y);
  // (v1.20.1) meadowBasket: el lugar de la canasta de la Granja Pradera ({ x, y }; sin él, la del mapa). La colección
  // es una sola: las dos canastas son dos lugares del mismo objeto, no dos inventarios.
  for (const k of TOY_KINDS.concat(["basket", "meadowBasket"])) {
    const v = src[k];
    if (!TOY_KINDS.includes(k)) { if (xy(v)) out[k] = { x: v.x, y: v.y }; continue; }
    if (legacy) {
      // Lo que ya tenía: en su lugar guardado si lo hay; si no, la granja lo coloca (o lo guarda en la canasta).
      if (LEGACY_TOYS.includes(k)) out[k] = xy(v) ? { state: "placed", x: v.x, y: v.y } : { state: "placed" };
      else out[k] = { state: "undiscovered" };
      continue;
    }
    // Sin estado pero con un lugar válido (datos editados a mano): estaba en la granja; nunca se "olvida".
    const st = v && typeof v === "object" && TOY_STATES.includes(v.state) ? v.state : xy(v) ? "placed" : "undiscovered";
    out[k] = st === "placed" ? (xy(v) ? { state: "placed", x: v.x, y: v.y } : { state: "placed" }) : { state: st };
    // (v1.20) Colocado en la Granja Pradera (sin farm: en la DigiFarm). Sin lugar guardado, la Pradera lo coloca al entrar.
    if (st === "placed" && v.farm === "frontier_farm") out[k].farm = "frontier_farm";
  }
  return out;
}
// Descubrimientos (v1.16, world/farmDiscovery.js): reloj de simulación activa de la granja (simMs, sólo avanza
// con la app abierta), cuándo aparece la próxima anomalía (nextAt, en ese reloj; null = sin programar) y la
// anomalía que espera ser investigada, si hay ({ kind, x, y }: quieta desde que aparece). Lo inválido se
// descarta: una anomalía de algo ya descubierto, o con datos rotos, no se conserva.
function normalizeDiscovery(d, props) {
  const src = d && typeof d === "object" && !Array.isArray(d) ? d : {};
  const out = {
    simMs: Number.isFinite(src.simMs) && src.simMs >= 0 ? src.simMs : 0,
    nextAt: Number.isFinite(src.nextAt) && src.nextAt >= 0 ? src.nextAt : null,
    anomaly: null
  };
  const a = src.anomaly;
  if (a && typeof a === "object" && TOY_KINDS.includes(a.kind) && props[a.kind] && props[a.kind].state === "undiscovered"
    && Number.isFinite(a.x) && Number.isFinite(a.y)) out.anomaly = { kind: a.kind, x: a.x, y: a.y };
  return out;
}
const isLegacyFarm = (raw) => !(raw && raw.discovery && typeof raw.discovery === "object" && !Array.isArray(raw.discovery));
// (v1.17) Horizontes: se normalizan en core/horizons.js (sin ese módulo, p. ej. en pruebas de Node que no lo
// cargan, se conserva tal cual: nunca se pierde lo desbloqueado).
function normalizeHorizons(h, raw) {
  if (window.Horizons) return window.Horizons.normalize(h, raw);
  return h && typeof h === "object" && !Array.isArray(h) ? h : undefined;
}
// (v1.18) Bosque de Datos: su reloj y su anomalía (world/forestDiscovery.js); sin el módulo, se conserva tal cual.
function normalizeForest(f, props) {
  if (window.ForestDiscovery) return window.ForestDiscovery.normalize(f, props);
  return f && typeof f === "object" && !Array.isArray(f) ? f : undefined;
}

// (v1.20) Lugar de una granja en esta partida: el de FARM_SLOTS si está abierta (la Pradera, desde Ultimate).
const farmOpen = (farm, id) => id === "home" || !!(farm && farm.horizons && Array.isArray(farm.horizons.unlocked) && farm.horizons.unlocked.includes(id));
const capacityOf = (farm, id) => (FARM_SLOTS[id] && farmOpen(farm, id) ? FARM_SLOTS[id] : 0);
const homeOf = (pet) => (pet && pet.homeFarm === "frontier_farm" ? "frontier_farm" : "home");
const residentsOf = (farm, id) => ((farm && farm.pets) || []).filter((p) => homeOf(p) === id);
const roomIn = (farm, id) => capacityOf(farm, id) - residentsOf(farm, id).length;

// Valida y completa una granja leída del guardado (ids únicos, lugar por granja, activa válida).
// (v1.20) Cada mascota con su granja (sin homeFarm o inválida: la DigiFarm). Si una granja tiene más de las que
// admite, las que sobran pasan a la otra si hay lugar; si no, se descartan (como antes, más de MAX_PETS).
function normalizeFarm(raw) {
  // jogressSeen (v1.10): parejas ya anunciadas como desbloqueadas (ver core/jogress.js). Ausente en
  // partidas anteriores: arranca vacío.
  const seen = raw.jogressSeen && typeof raw.jogressSeen === "object" && !Array.isArray(raw.jogressSeen) ? raw.jogressSeen : {};
  // (v1.16) Sin `discovery`: partida de antes de los descubrimientos (conserva sus juguetes, ver normalizeProps).
  const props = normalizeProps(raw.props, isLegacyFarm(raw));
  const farm = { version: 2, pets: [], activePetId: null, nextNum: 1, lastSaved: raw.lastSaved || Date.now(), world: normalizeWorld(raw.world), linesChecked: raw.linesChecked === true, jogressSeen: seen, props, discovery: normalizeDiscovery(raw.discovery, props) };
  const horizons = normalizeHorizons(raw.horizons, raw);
  if (horizons) farm.horizons = horizons;
  const forest = normalizeForest(raw.forest, props); // (v1.18)
  if (forest) farm.forest = forest;
  for (const p of (Array.isArray(raw.pets) ? raw.pets : []).slice(0, MAX_TOTAL)) {
    const pet = migrate(p);
    if (!pet.id || farm.pets.some((q) => q.id === pet.id)) pet.id = null;
    let home = homeOf(pet);
    if (roomIn(farm, home) <= 0) home = ["home", "frontier_farm"].find((f) => roomIn(farm, f) > 0);
    if (!home) continue;
    if (home !== homeOf(pet)) { pet.farmX = null; pet.farmY = null; pet.farmZone = null; pet.bed = null; }
    pet.homeFarm = home;
    farm.pets.push(pet);
  }
  const nums = farm.pets.map((p) => Number(p.num) || 0);
  farm.nextNum = Math.max(Number(raw.nextNum) || 1, ...nums.map((n) => n + 1), 1);
  for (const pet of farm.pets) {
    if (!pet.id) { const fresh = newPet(farm); pet.id = fresh.id; pet.num = fresh.num; }
    if (!pet.num) pet.num = Number(pet.id.slice(1)) || farm.nextNum++;
  }
  if (!farm.pets.length) farm.pets.push(newPet(farm));
  farm.pets.forEach(ensurePersonality);
  farm.activePetId = farm.pets.some((p) => p.id === raw.activePetId) ? raw.activePetId : farm.pets[0].id;
  // (v1.20) Una visita a la que ahora es su casa (o a un lugar cerrado) ya no es una visita.
  if (farm.horizons && window.Horizons) window.Horizons.checkTravel(farm);
  return farm;
}

function farmFromSinglePet(old) {
  const pet = Object.assign(migrate(old), { id: "p1", num: 1 });
  ensurePersonality(pet);
  const props = normalizeProps({}, true); // (v1.16) partida vieja: con sus juguetes
  const farm = { version: 2, pets: [pet], activePetId: "p1", nextNum: 2, lastSaved: old.lastSaved || Date.now(), world: {}, props, discovery: normalizeDiscovery(null, props) };
  const horizons = normalizeHorizons(null, farm); // (v1.17) la etapa de esa mascota
  if (horizons) farm.horizons = horizons;
  const forest = normalizeForest(null, props); // (v1.18)
  if (forest) farm.forest = forest;
  return farm;
}

// (v1.16) Granja nueva: la canasta (que la granja coloca al entrar) y ningún juguete descubierto.
function freshFarm() {
  return normalizeFarm({ pets: [], discovery: {} });
}

// Escribe la granja migrada y sólo si se puede releer igual retira el guardado viejo.
function persistMigration(farm, oldRaw) {
  const json = JSON.stringify(farm);
  try {
    localStorage.setItem(FARM_KEY, json);
    if (localStorage.getItem(FARM_KEY) !== json) return false;
    localStorage.setItem(BACKUP_KEY, oldRaw);
    if (localStorage.getItem(BACKUP_KEY) !== oldRaw) return false;
    localStorage.removeItem(OLD_KEY);
    return true;
  } catch {
    return false;
  }
}

let current = null; // la granja cargada (las pantallas comparten las mismas referencias)

// Guardado ilegible (v1.8): antes de arrancar con una granja nueva se aparta tal cual, así el
// autosave no lo pisa y se puede recuperar a mano. No se borra nada.
const CORRUPT_KEY = "dwdsFarm_unreadable";
function setAsideUnreadable() {
  try {
    const txt = localStorage.getItem(FARM_KEY);
    if (txt == null || readJSON(FARM_KEY)) return;
    localStorage.setItem(CORRUPT_KEY, txt);
    console.warn(`[state] el guardado no se pudo leer: quedó en localStorage.${CORRUPT_KEY}`);
  } catch { /* sin acceso al almacenamiento */ }
}

function loadFarm() {
  setAsideUnreadable();
  const raw = readJSON(FARM_KEY);
  let farm;
  if (raw && Array.isArray(raw.pets)) {
    farm = normalizeFarm(raw);
    // Migración interrumpida (dwdsFarm escrito pero dwdsPet sin retirar): termina de limpiar.
    const oldRaw = safeGet(OLD_KEY);
    if (oldRaw) persistMigration(farm, oldRaw);
  } else {
    const oldRaw = safeGet(OLD_KEY);
    const old = readJSON(OLD_KEY);
    farm = old ? farmFromSinglePet(old) : freshFarm();
    loadFarm.migrated = old ? persistMigration(farm, oldRaw) : null;
  }
  loadFarm.rerolled = fixRepeatedLines(farm);
  if (loadFarm.rerolled.length) console.info('[state] líneas repetidas corregidas:', loadFarm.rerolled);
  // Lo que pasó con la app cerrada, por mascota (ej. evolucionó): se muestra al abrir (game.js).
  const delta = Date.now() - (farm.lastSaved || Date.now());
  loadFarm.offlineEvents = {};
  for (const pet of farm.pets) loadFarm.offlineEvents[pet.id] = window.PetCore.applyOffline(pet, delta);
  // (v1.17) Lo que evolucionó con la app cerrada también cuenta; una visita que ya no vale vuelve a casa.
  if (window.Horizons) { window.Horizons.record(farm); window.Horizons.checkTravel(farm); }
  current = farm;
  return farm;
}

// Guarda la granja. Si el almacenamiento falla (lleno, bloqueado por el navegador) no corta el juego:
// avisa por consola, devuelve false y se reintenta en el próximo autosave. Nunca borra nada.
let saveLocked = false; // tras importar, hasta recargar
function saveFarm(farm) {
  farm = farm || current;
  if (!farm || saveLocked) return false;
  farm.lastSaved = Date.now();
  try {
    localStorage.setItem(FARM_KEY, JSON.stringify(farm));
    return true;
  } catch (e) {
    console.warn("[state] no se pudo guardar la granja (se reintenta en el próximo autosave)", e);
    return false;
  }
}

// ---- Exportar / importar (v1.8) ----

// Texto JSON para descargar: la granja actual (recién guardada) con un encabezado de formato.
function exportSave(farm) {
  farm = farm || current;
  saveFarm(farm);
  const version = (window.APP_CONFIG && window.APP_CONFIG.version) || null;
  return JSON.stringify({ format: SAVE_FORMAT, formatVersion: SAVE_FORMAT_VERSION, app: version, exportedAt: new Date().toISOString(), farm }, null, 2);
}

// Valida un archivo importado sin tocar nada. Acepta lo que exporta exportSave, el contenido crudo
// de dwdsFarm y el de dwdsPet (una mascota, v1.3). { ok: true, farm, pets } o { ok: false, error }.
// Los mensajes de error salen en el idioma actual (i18n.js); sin I18n (pruebas de node), la clave.
const saveError = (k, p) => (window.I18n ? window.I18n.t(k, p) : k);
const NUMERIC = ["ageMinutes", "hunger", "happiness", "hygiene", "energy", "weight", "discipline", "careMistakes", "poop", "bond", "generation"];
function parseSave(text) {
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: saveError("save.err.empty") };
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: saveError("save.err.tooBig") };
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, error: saveError("save.err.notJson") }; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: saveError("save.err.noSave") };
  let raw = data;
  if ("format" in data) {
    if (data.format !== SAVE_FORMAT) return { ok: false, error: saveError("save.err.otherGame") };
    if (!(Number(data.formatVersion) >= 1)) return { ok: false, error: saveError("save.err.noVersion") };
    if (data.formatVersion > SAVE_FORMAT_VERSION) return { ok: false, error: saveError("save.err.newer") };
    raw = data.farm;
  }
  if (!raw || typeof raw !== "object") return { ok: false, error: saveError("save.err.noSave") };
  let pets;
  if (Array.isArray(raw.pets)) pets = raw.pets;
  else if (typeof raw.species === "string") pets = [raw]; // dwdsPet (v1.3)
  else return { ok: false, error: saveError("save.err.noPetsInFile") };
  if (!pets.length) return { ok: false, error: saveError("save.err.noPets") };
  if (pets.length > MAX_TOTAL) return { ok: false, error: saveError("save.err.tooMany", { max: MAX_TOTAL }) };
  for (const [i, p] of pets.entries()) {
    if (!p || typeof p !== "object" || Array.isArray(p)) return { ok: false, error: saveError("save.err.badPet", { n: i + 1 }) };
    if (typeof p.species !== "string" || !p.species) return { ok: false, error: saveError("save.err.noSpecies", { n: i + 1 }) };
    for (const k of NUMERIC) if (k in p && p[k] !== null && !Number.isFinite(p[k])) return { ok: false, error: saveError("save.err.badValue", { n: i + 1, key: k }) };
    for (const k of ["id", "personality", "farmZone", "homeFarm"]) if (k in p && p[k] !== null && typeof p[k] !== "string") return { ok: false, error: saveError("save.err.badValue", { n: i + 1, key: k }) };
  }
  let farm;
  try {
    farm = Array.isArray(raw.pets) ? normalizeFarm(raw) : farmFromSinglePet(raw);
  } catch { return { ok: false, error: saveError("save.err.unreadable") }; }
  return { ok: true, farm, pets: farm.pets.map((p) => p.species) };
}

// Importa: valida, guarda la granja actual como respaldo y escribe la nueva. El tiempo fuera del
// juego no corre mientras la partida estuvo en un archivo (lastSaved = ahora). Hay que recargar
// para jugarla; hasta entonces no se guarda nada más. Si algo falla, todo queda como estaba.
function importSave(text) {
  const r = parseSave(text);
  if (!r.ok) return r;
  const farm = r.farm;
  farm.lastSaved = Date.now();
  const json = JSON.stringify(farm);
  let previous = null;
  try {
    if (current) saveFarm(current);
    previous = localStorage.getItem(FARM_KEY);
    if (previous) localStorage.setItem(IMPORT_BACKUP_KEY, JSON.stringify({ savedAt: Date.now(), farm: previous }));
    localStorage.setItem(FARM_KEY, json);
    if (localStorage.getItem(FARM_KEY) !== json) throw new Error("relectura distinta");
  } catch (e) {
    try { if (previous) localStorage.setItem(FARM_KEY, previous); } catch { /* queda lo que había */ }
    return { ok: false, error: saveError("save.err.storage") };
  }
  saveLocked = true;
  return { ok: true, pets: r.pets, backup: !!previous };
}

// Respaldo de antes de la última importación: { savedAt, pets } o null.
function importBackup() {
  const b = readJSON(IMPORT_BACKUP_KEY);
  if (!b || typeof b.farm !== "string") return null;
  try { const f = JSON.parse(b.farm); return { savedAt: b.savedAt, pets: (f.pets || []).map((p) => p.species) }; } catch { return null; }
}

// Vuelve a la granja de antes de importar (la importada pasa a ser el respaldo). Recargar después.
function restoreImportBackup() {
  const b = readJSON(IMPORT_BACKUP_KEY);
  if (!b || typeof b.farm !== "string") return { ok: false, error: saveError("save.err.noBackup") };
  try {
    const now = localStorage.getItem(FARM_KEY);
    let back = b.farm;
    try { const f = JSON.parse(back); f.lastSaved = Date.now(); back = JSON.stringify(f); } catch { /* tal cual */ }
    localStorage.setItem(FARM_KEY, back);
    if (now) localStorage.setItem(IMPORT_BACKUP_KEY, JSON.stringify({ savedAt: Date.now(), farm: now }));
  } catch { return { ok: false, error: saveError("save.err.restore") }; }
  saveLocked = true;
  return { ok: true };
}

function activePet(farm) {
  farm = farm || current;
  return farm.pets.find((p) => p.id === farm.activePetId) || farm.pets[0];
}

function setActivePet(id, farm) {
  farm = farm || current;
  if (farm.pets.some((p) => p.id === id)) farm.activePetId = id;
}

// Nueva mascota: un huevo de una línea al azar, residente de homeFarm (v1.20; sin ella, la DigiFarm). null si esa
// granja no tiene lugar (o todavía no está abierta).
function addPet(farm, homeFarm) {
  farm = farm || current;
  const home = homeFarm === "frontier_farm" ? "frontier_farm" : "home";
  if (roomIn(farm, home) <= 0) return null;
  const pet = newPet(farm);
  pet.homeFarm = home;
  pet.personality = randomPersonality(farm);
  farm.pets.push(pet);
  saveFarm(farm);
  return pet;
}

// Quita una mascota (sólo desde el panel admin). Siempre queda al menos una; si se quita
// la elegida, pasa a ser la primera. false si no se pudo.
function removePet(id, farm) {
  farm = farm || current;
  const i = farm.pets.findIndex((p) => p.id === id);
  if (i < 0 || farm.pets.length <= 1) return false;
  farm.pets.splice(i, 1);
  if (farm.activePetId === id) farm.activePetId = farm.pets[0].id;
  saveFarm(farm);
  return true;
}

// Cambia el rasgo de una mascota (panel admin). false si el rasgo no existe.
function setPersonality(pet, trait) {
  if (!PERSONALITIES.includes(trait)) return false;
  pet.personality = trait;
  saveFarm();
  return true;
}

// Reinicia una mascota en el mismo objeto (las pantallas comparten la referencia).
// Conserva su identidad (con su rasgo) y su lugar en la granja.
function newGame(s) {
  const keep = { id: s.id, num: s.num, generation: (s.generation || 1) + 1, farmX: s.farmX, farmY: s.farmY, farmZone: s.farmZone, evoLocked: s.evoLocked, personality: s.personality, bed: s.bed || null, homeFarm: homeOf(s) };
  const egg = freshEgg(current && current.pets.includes(s) ? current : null, s);
  for (const k of Object.keys(s)) delete s[k];
  window.PetCore.ensureEvolution(Object.assign(s, DEFAULT_STATE(egg), keep));
  saveFarm();
}

// Eventos offline de la última carga, { petId: [...] } (se consumen una vez).
function takeOfflineEventsByPet() {
  const byPet = loadFarm.offlineEvents || {};
  loadFarm.offlineEvents = {};
  return byPet;
}

// Compatibilidad con la API de una mascota (v1.3 y sus pruebas): operan sobre la activa.
function loadState() { return activePet(loadFarm()); }
function saveState() { saveFarm(); }
function takeOfflineEvents() { return [].concat(...Object.values(takeOfflineEventsByPet())); }

window.GameState = {
  MAX_PETS, MAX_TOTAL, FARM_SLOTS, capacityOf, residentsOf, roomIn, homeOf, PERSONALITIES, randomEgg, eggOf, freshEgg, lineChain, fixRepeatedLines, loadFarm, saveFarm, activePet, setActivePet, addPet, removePet, newGame, setPersonality, takeOfflineEventsByPet,
  loadState, saveState, takeOfflineEvents, clamp, farm: () => current,
  exportSave, parseSave, importSave, importBackup, restoreImportBackup, SAVE_FORMAT, IMPORT_BACKUP_KEY,
  TOY_KINDS, LEGACY_TOYS, TOY_STATES, normalizeFarm, freshFarm // (v1.16)
};
