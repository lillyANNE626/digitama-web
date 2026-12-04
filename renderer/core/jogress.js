// Jogress Evolution (v1.10): WarGreymon + MetalGarurumon se unen en un único Omnimon.
//
// Lógica pura, sin DOM (la usan la pantalla de detalle, la granja y las pruebas de Node).
// Reglas:
//   - Las dos mascotas tienen que estar vivas, no ser huevos, estar en Mega, sin bloqueo de
//     evolución (evoLocked) y con el vínculo individual en el máximo (último nivel de
//     PetCore.TUNING.bond.levels, no un 100 fijo).
//   - Nunca se ejecuta sola: la llama la UI después de una confirmación explícita, y vuelve a
//     validar todo en perform(), porque el estado pudo cambiar con la ventana abierta.
//   - perform() es una sola transición: arma la granja nueva en memoria, la valida, la guarda y
//     recién entonces reemplaza la granja. Si la validación o el guardado fallan, no cambia nada.
//   - Omnimon hereda el id, el número, el rasgo y la posición del participante que está antes
//     en la granja (ocupa ese mismo lugar). El otro participante desaparece. No hay un segundo
//     Omnimon ni se recupera a nadie: el ciclo de vida de Omnimon es el normal (al morir, newGame
//     deja un único huevo).
//
// Para agregar otra combinación más adelante: una línea en RECIPES.
//
// Despertar (v1.15): la misma idea con una sola mascota. Sakuyamon con la amistad al máximo puede
// pasar a Sakuyamon Modo Miko. Mismas condiciones (viva, Mega, sin bloqueo, vínculo máximo), misma
// confirmación explícita y misma transición segura (valida, guarda, y si falla no cambia nada).
// La mascota conserva todo (id, número, vínculo, stats); sólo cambia la especie, como una evolución.
// Para agregar otro despertar: una línea en AWAKENINGS.
(function () {
  // a y b en cualquier orden; `to` es la especie resultante (ya registrada en rules.js).
  const RECIPES = [{ a: "wargreymon", b: "metalgarurumon", to: "omnimon" }];
  const AWAKENINGS = [{ from: "sakuyamon", to: "sakuyamon_miko", key: "miko" }];

  let busy = false; // evita dos ejecuciones superpuestas (doble clic, dos llamadas seguidas)

  const core = () => window.PetCore;
  const rules = () => window.EVOLUTION_RULES || {};

  // Vínculo máximo: el último umbral de la tabla de vínculo.
  function maxBond() {
    const lv = core().TUNING.bond.levels;
    return lv[lv.length - 1];
  }

  function recipeFor(speciesA, speciesB) {
    return RECIPES.find((r) => (r.a === speciesA && r.b === speciesB) || (r.a === speciesB && r.b === speciesA)) || null;
  }

  // Estado válido para evolucionar: viva, no huevo, en Mega y sin bloqueo de evolución.
  function readyToFuse(p) {
    const rule = rules()[p.species];
    return !p.dead && !core().isEgg(p) && !p.evoLocked && !!rule && rule.stage === "Mega" && p.stage === "Mega";
  }

  function fail(reason) { return { ok: false, reason }; }

  // Evalúa si dos mascotas de la granja pueden fusionarse ahora. Devuelve { ok, reason, a, b, recipe }.
  function canJogress(farm, aId, bId) {
    const pets = (farm && farm.pets) || [];
    if (!aId || !bId || aId === bId) return fail("same");
    const a = pets.find((p) => p.id === aId);
    const b = pets.find((p) => p.id === bId);
    if (!a || !b) return fail("missing");
    const recipe = recipeFor(a.species, b.species);
    if (!recipe) return fail("species");
    if (!readyToFuse(a) || !readyToFuse(b)) return fail("state");
    if ((a.bond || 0) < maxBond() || (b.bond || 0) < maxBond()) return fail("friendship");
    return { ok: true, a, b, recipe };
  }

  // Compañeras con las que `pet` puede fusionarse ahora (vacío si ninguna).
  function partnersOf(farm, pet) {
    if (!pet) return [];
    return ((farm && farm.pets) || []).filter((q) => q !== pet && canJogress(farm, pet.id, q.id).ok);
  }

  // Todas las parejas elegibles de la granja, como [a, b] (una vez cada una).
  function eligiblePairs(farm) {
    const pets = (farm && farm.pets) || [];
    const pairs = [];
    for (let i = 0; i < pets.length; i++) {
      for (let j = i + 1; j < pets.length; j++) {
        if (canJogress(farm, pets[i].id, pets[j].id).ok) pairs.push([pets[i], pets[j]]);
      }
    }
    return pairs;
  }

  function pairKey(a, b) { return [a.id, b.id].sort().join("+"); }

  // Parejas que se desbloquearon y todavía no se anunciaron. Las marca como anunciadas en
  // farm.jogressSeen (así el aviso aparece una sola vez por pareja, aunque la app se recargue).
  function markUnlocked(farm) {
    if (!farm) return [];
    farm.jogressSeen = farm.jogressSeen || {};
    const fresh = [];
    for (const [a, b] of eligiblePairs(farm)) {
      const key = pairKey(a, b);
      if (farm.jogressSeen[key]) continue;
      farm.jogressSeen[key] = true;
      fresh.push({ a, b });
    }
    return fresh;
  }

  const avg = (x, y) => Math.round(((x || 0) + (y || 0)) / 2);

  // Omnimon nuevo a partir de `keep` (el que se conserva) y `gone` (el que se va). Sólo toca los
  // campos de la fusión: identidad y posición vienen de `keep`, y la especie cambia con el mismo
  // mecanismo que una evolución (setSpecies: reinicia errores y llamados).
  function buildOmnimon(keep, gone, to) {
    const C = core();
    const next = Object.assign({}, keep, {
      bond: Math.max(keep.bond || 0, gone.bond || 0),
      happiness: C.clamp(avg(keep.happiness, gone.happiness)),
      hunger: C.clamp(avg(keep.hunger, gone.hunger)),
      hygiene: C.clamp(avg(keep.hygiene, gone.hygiene)),
      energy: C.clamp(avg(keep.energy, gone.energy)),
      weight: Math.max(0, avg(keep.weight, gone.weight)),
      discipline: C.clamp(avg(keep.discipline, gone.discipline)),
      poop: Math.min(keep.poop || 0, gone.poop || 0),
      sick: !!(keep.sick || gone.sick),
      sickMinutes: keep.sick || gone.sick ? Math.max(keep.sickMinutes || 0, gone.sickMinutes || 0) : 0,
      sleeping: false,
      dead: false,
      deathCause: null,
      evoLocked: false,
      generation: Math.max(keep.generation || 1, gone.generation || 1),
    });
    C.setSpecies(next, to);
    return next;
  }

  // La granja nueva es válida si tiene una mascota menos, el Omnimon nuevo está una sola vez y
  // el participante que se va ya no está.
  function validNext(pets, before, next, gone) {
    if (pets.length !== before.length - 1) return false;
    if (pets.includes(gone) || pets.filter((p) => p === next).length !== 1) return false;
    if (new Set(pets.map((p) => p.id)).size !== pets.length) return false;
    const omnisBefore = before.filter((p) => p.species === next.species).length;
    return pets.filter((p) => p.species === next.species).length === omnisBefore + 1;
  }

  // Ejecuta la fusión. opts.save(farm) debe devolver true si guardó (GameState.saveFarm); si
  // devuelve false o lanza, la granja vuelve a como estaba.
  // Devuelve { ok, reason, omnimon, removed, before, after }.
  function perform(farm, aId, bId, opts) {
    if (busy) return fail("busy");
    busy = true;
    try {
      const check = canJogress(farm, aId, bId);
      if (!check.ok) return check;
      const { a, b, recipe } = check;
      const keep = farm.pets.indexOf(a) < farm.pets.indexOf(b) ? a : b;
      const gone = keep === a ? b : a;

      const next = buildOmnimon(keep, gone, recipe.to);
      const before = farm.pets.slice();
      const pets = before.filter((p) => p !== gone).map((p) => (p === keep ? next : p));
      if (!validNext(pets, before, next, gone)) return fail("invalid");

      const prev = { pets: farm.pets, activePetId: farm.activePetId };
      farm.pets = pets;
      if (farm.activePetId === gone.id || !pets.some((p) => p.id === farm.activePetId)) farm.activePetId = next.id;

      if (opts && typeof opts.save === "function") {
        let saved = false;
        try { saved = opts.save(farm) !== false; } catch { saved = false; }
        if (!saved) {
          farm.pets = prev.pets;
          farm.activePetId = prev.activePetId;
          return fail("save");
        }
      }
      return { ok: true, omnimon: next, removed: gone.id, species: [keep.species, gone.species], before: before.length, after: pets.length };
    } finally {
      busy = false;
    }
  }

  // ---- Despertar (una sola mascota) ----
  function awakeningFor(species) {
    return AWAKENINGS.find((r) => r.from === species) || null;
  }

  // Evalúa si la mascota `id` puede despertar ahora. Devuelve { ok, reason, pet, recipe }.
  function canAwaken(farm, id) {
    const pet = ((farm && farm.pets) || []).find((p) => p.id === id);
    if (!pet) return fail("missing");
    const recipe = awakeningFor(pet.species);
    if (!recipe) return fail("species");
    if (!readyToFuse(pet)) return fail("state");
    if ((pet.bond || 0) < maxBond()) return fail("friendship");
    return { ok: true, pet, recipe };
  }

  // Mascotas que se desbloquearon para despertar y todavía no se anunciaron (una vez por mascota).
  function markAwakenUnlocked(farm) {
    if (!farm) return [];
    farm.jogressSeen = farm.jogressSeen || {};
    const fresh = [];
    for (const p of farm.pets || []) {
      const check = canAwaken(farm, p.id);
      const key = "awaken:" + p.id + ">" + (check.ok ? check.recipe.to : "");
      if (!check.ok || farm.jogressSeen[key]) continue;
      farm.jogressSeen[key] = true;
      fresh.push({ pet: p, recipe: check.recipe });
    }
    return fresh;
  }

  // Ejecuta el despertar. Igual que perform(): opts.save(farm) debe devolver true si guardó; si
  // devuelve false o lanza, la granja vuelve a como estaba. Devuelve { ok, reason, pet, recipe }.
  function performAwaken(farm, id, opts) {
    const no = (reason) => ({ ok: false, reason, awaken: true });
    if (busy) return no("busy");
    busy = true;
    try {
      const check = canAwaken(farm, id);
      if (!check.ok) return no(check.reason);
      const { pet, recipe } = check;
      const next = Object.assign({}, pet, { sleeping: false, evoLocked: false });
      core().setSpecies(next, recipe.to);
      const before = farm.pets.slice();
      const pets = before.map((p) => (p === pet ? next : p));
      if (pets.length !== before.length || pets.includes(pet) || new Set(pets.map((p) => p.id)).size !== pets.length) return no("invalid");

      const prev = farm.pets;
      farm.pets = pets;
      if (opts && typeof opts.save === "function") {
        let saved = false;
        try { saved = opts.save(farm) !== false; } catch { saved = false; }
        if (!saved) { farm.pets = prev; return no("save"); }
      }
      return { ok: true, pet: next, recipe, from: pet.species };
    } finally {
      busy = false;
    }
  }

  window.Jogress = {
    RECIPES, maxBond, recipeFor, canJogress, partnersOf, eligiblePairs, pairKey, markUnlocked, perform,
    AWAKENINGS, awakeningFor, canAwaken, markAwakenUnlocked, performAwaken,
  };
})();
