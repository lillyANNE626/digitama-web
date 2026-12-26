// Núcleo de mecánicas tipo V-pet. Lógica pura sobre el objeto de estado:
// no toca DOM ni canvas, así se puede ajustar/testear sin el render.
// Todos los números de balance viven en TUNING.
(function () {
  // Balance v1.2: pensado para una mascota de escritorio que se atiende cada 1-2 h
  // mientras se trabaja (cada stat dura ~5-7 h, los llamados esperan 1 h).
  const TUNING = {
    decayPerSec: { hunger: 0.005, happiness: 0.004, hygiene: 0.003, energy: 0.004 },
    sleepDecayFactor: 0.3,      // durmiendo, hambre/felicidad/higiene bajan más lento
    sleepEnergyPerSec: 0.05,    // ~33 min de 0 a 100
    offlineDecayFactor: 0.25,   // app cerrada = como dormido, sin errores ni muerte
    sickDecayFactor: 1.5,
    hygienePerPoopPerSec: 0.002,
    poopEveryMin: 90,
    maxPoop: 4,
    sickChancePerMin: 0.01,     // sólo si hay mucha popó o higiene baja
    sickPoopThreshold: 3,
    sickHygieneThreshold: 20,
    sickDeathMin: 1440,
    overfeedSickChance: 0.25,
    callTimeoutMin: 60,         // un llamado sin atender por este tiempo = error de cuidado
    maxCareMistakes: 8,         // por etapa; se reinicia al evolucionar
    feedHunger: 25,
    playEnergyCost: 10,
    petHappiness: 8,
    minWeight: 5,
    // Vínculo: puntos por cuidarlo; responder un llamado a tiempo da extra.
    bond: {
      points: { feed: 1, play: 2, pet: 1, clean: 1, medicine: 1 },
      callAnswered: 2,
      petCooldownMin: 1,        // acariciar seguido no suma más
      // (v1.19.1) Le soltaste un juguete y fue a jugar con él: +dropPlay, como mucho una vez cada
      // dropPlayCooldownMin minutos de su edad (soltar y soltar no suma más). Ver playBond.
      dropPlay: 5, dropPlayCooldownMin: 15,
      // Puntos para cada nivel. v1.15: un 10 % menos que antes ([0, 10, 25, 50, 90, 150, 230, 330]),
      // redondeado hacia abajo, para que subir de nivel (y llegar al máximo) sea un poco más fácil.
      levels: [0, 9, 22, 45, 81, 135, 207, 297]
    },
    // Encuentro completo entre dos mascotas en la granja (v1.5): un poco de felicidad para
    // cada una, como mucho una vez cada `cooldownMin` minutos de su edad. No toca el vínculo.
    // happiness: 0 lo desactiva. Con el cooldown, como mucho +6/h contra ~14/h que baja sola.
    social: { happiness: 3, cooldownMin: 30 }
  };

  // Llamados (!): condiciones que el jugador debe atender.
  // Sin energía no llama: se duerme solo (ver tick).
  const CALLS = {
    hunger: (s) => s.hunger <= 0,
    happiness: (s) => s.happiness <= 0,
    sick: (s) => s.sick,
    poop: (s) => s.poop >= TUNING.maxPoop
  };
  // Qué acción resuelve cada llamado (para el bonus de vínculo).
  const CALL_FIX = { hunger: ['feed'], happiness: ['play', 'pet'], sick: ['medicine'], poop: ['clean'] };

  function clamp(v) {
    return Math.max(0, Math.min(100, v));
  }

  function makeSick(s, events) {
    if (s.sick) return;
    s.sick = true;
    s.sickMinutes = 0;
    if (events) events.push('sick');
  }

  function die(s, cause, events) {
    s.dead = true;
    s.deathCause = cause;
    s.sleeping = false;
    s.calls = {};
    events.push('died');
  }

  function updateCalls(s, events) {
    s.calls = s.calls || {};
    for (const key of Object.keys(CALLS)) {
      const active = CALLS[key](s);
      const call = s.calls[key];
      if (!active) { delete s.calls[key]; continue; }
      if (!call) {
        s.calls[key] = { since: s.ageMinutes, missed: false };
        events.push('call');
      } else if (!call.missed && s.ageMinutes - call.since >= TUNING.callTimeoutMin) {
        call.missed = true;
        s.careMistakes++;
        events.push('careMistake');
      }
    }
  }

  // Huevo (egg: true en rules.js): sólo cumple años hasta eclosionar.
  function isEgg(s) {
    return !!(window.EVOLUTION_RULES[s.species] || {}).egg;
  }

  // ---- Historia de evolución (v1.22, Digital Nexus) ----
  // Por mascota, guardada con ella:
  //   evolutionMode    'auto' (crece sola, como siempre) | 'manual' (sólo cambia de forma en el Nexo)
  //   evolutionPath    linaje activo, en orden: termina siempre en la especie actual
  //   discoveredForms  especies a las que llegó de verdad esta mascota (no se pierden al volver atrás)
  //   formCare         errores de cuidado con los que dejó cada forma: al volver a ella siguen siendo esos, así ir y
  //                    venir no los borra
  //   evoAfter         edad (min) antes de la cual no evoluciona sola; sólo tras reanudar el crecimiento natural
  // evoLocked es otra cosa: el bloqueo del panel admin (también corta la Jogress).
  const rulesOf = () => window.EVOLUTION_RULES || {};
  const isSpecies = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(rulesOf(), id);
  const branchesOf = (species) => (isSpecies(species) && rulesOf()[species].branches) || [];

  // Cómo se une una especie con otra: 'ordinary' (rama de rules.js), 'special' (Jogress / despertar) o null.
  function linkKind(from, to) {
    if (branchesOf(from).some((b) => b.to === to)) return 'ordinary';
    const J = window.Jogress;
    if (J && (J.RECIPES.some((r) => r.to === to && (r.a === from || r.b === from)) || J.AWAKENINGS.some((r) => r.from === from && r.to === to))) return 'special';
    return null;
  }

  // Linaje de una mascota sin historia guardada: sube mientras haya una sola especie que lleve a la actual y su edad
  // alcance para haberla dejado. Con más de un origen posible (Numemon) o ninguno (Omnimon, Modo Miko) no se inventa.
  function guessPath(s) {
    const path = [s.species], rules = rulesOf();
    for (;;) {
      const parents = Object.keys(rules).filter((k) => branchesOf(k).some((b) => b.to === path[0]));
      if (parents.length !== 1 || path.includes(parents[0]) || !(s.ageMinutes >= rules[parents[0]].ageMin)) return path;
      path.unshift(parents[0]);
    }
  }

  // Completa y corrige la historia (partidas anteriores, datos rotos). Repetible. Siempre deja arreglos nuevos: la
  // Jogress trabaja sobre copias superficiales de la mascota y puede tener que volver atrás.
  function ensureEvolution(s) {
    s.evolutionMode = s.evolutionMode === 'manual' ? 'manual' : 'auto';
    if (!Number.isFinite(s.evoAfter)) s.evoAfter = null;
    let path = Array.isArray(s.evolutionPath) ? s.evolutionPath.filter(isSpecies) : [];
    path = path.slice(0, path.lastIndexOf(s.species) + 1);
    for (let i = path.length - 1; i > 0; i--) if (!linkKind(path[i - 1], path[i])) { path = path.slice(i); break; }
    s.evolutionPath = path.length ? path : guessPath(s);
    const forms = Array.isArray(s.discoveredForms) ? s.discoveredForms.filter(isSpecies) : [];
    s.discoveredForms = [...new Set(forms.concat(s.evolutionPath))];
    const care = {}, src = s.formCare && typeof s.formCare === 'object' ? s.formCare : {};
    for (const k of Object.keys(src)) if (isSpecies(k) && Number.isFinite(src[k]) && src[k] >= 0) care[k] = src[k];
    s.formCare = care;
    return s;
  }

  // El único lugar donde una mascota cambia de especie. Una forma nueva empieza sin errores ni llamados; una a la que
  // vuelve conserva los suyos (y los llamados pendientes siguen).
  function setSpecies(s, species) {
    ensureEvolution(s);
    const from = s.species, path = s.evolutionPath;
    const back = path.length > 1 && path[path.length - 2] === species, link = back || !!linkKind(from, species);
    const again = link && s.discoveredForms.includes(species);
    s.formCare[from] = s.careMistakes || 0;
    s.evolutionPath = back ? path.slice(0, -1) : link ? path.concat(species) : [species];
    if (!s.discoveredForms.includes(species)) s.discoveredForms = s.discoveredForms.concat(species);
    s.species = species;
    s.stage = (window.EVOLUTION_RULES[species] || {}).stage || s.stage;
    s.careMistakes = again ? s.formCare[species] || 0 : 0;
    if (!again) s.calls = {};
  }

  const hasArt = (species) => !window.FRAME_MAP || !!window.FRAME_MAP[species];
  const hasDiscoveredForm = (s, species) => (Array.isArray(s.discoveredForms) ? s.discoveredForms : [s.species]).includes(species);
  // No evoluciona sola: en modo manual, o con el bloqueo del panel admin.
  const evolutionPaused = (s) => s.evolutionMode === 'manual' || !!s.evoLocked;
  // Mascotas en plena transformación (Nexo): no evolucionan solas hasta que termine. Sólo de la sesión, no se guarda.
  const held = new Set();
  const holdEvolution = (id, on) => { if (on) held.add(id); else held.delete(id); };

  // Forma anterior: { to } si se puede volver a ella; { to: null, why } si no ('first' | 'egg' | 'special' | 'unknown').
  function getPreviousEvolution(s) {
    if (isEgg(s)) return { to: null, why: 'egg' };
    ensureEvolution(s);
    const to = s.evolutionPath[s.evolutionPath.length - 2];
    if (!to) {
      const special = window.Jogress && [].concat(window.Jogress.RECIPES, window.Jogress.AWAKENINGS).some((r) => r.to === s.species);
      return { to: null, why: special ? 'special' : 'unknown' };
    }
    if (isEgg({ species: to })) return { to: null, why: 'first' };
    if (linkKind(to, s.species) !== 'ordinary') return { to: null, why: 'special' };
    return { to };
  }

  // Formas siguientes (una lista, aunque hoy casi siempre haya una): las contiguas que ya descubrió y la que le toca
  // según las reglas de siempre. { to, discovered, missing }: missing es lo que falta para una nueva ([] = ya puede):
  // { kind: 'age', minutes } y { kind: 'care', have, max }.
  function getEvolutionOptions(s) {
    const rule = rulesOf()[s.species];
    if (!rule || rule.egg || !rule.branches) return [];
    ensureEvolution(s);
    // Una forma sin imagen propia (Numemon) no se ofrece: en su lugar se ve la de siempre, con lo que le falta.
    const shown = rule.branches.filter((b) => hasArt(b.to)), natural = shown.find((b) => !b.if || b.if(s)) || shown[0];
    return shown.filter((b) => b === natural || hasDiscoveredForm(s, b.to)).map((b) => {
      const discovered = hasDiscoveredForm(s, b.to), missing = [];
      if (!discovered) {
        if (s.ageMinutes < rule.ageMin) missing.push({ kind: 'age', minutes: rule.ageMin - s.ageMinutes });
        if (b.if && !b.if(s)) missing.push({ kind: 'care', have: s.careMistakes, max: b.maxMistakes });
      }
      return { to: b.to, discovered, missing };
    }).sort((a, b) => b.discovered - a.discovered);
  }

  // ¿Puede pasar ahora a `to`? { ok, kind: 'back' | 'restore' | 'discover' } o { ok: false, reason, missing? }.
  function canTransitionEvolution(s, to) {
    const no = (reason, more) => Object.assign({ ok: false, reason }, more);
    if (!s || !isSpecies(to)) return no('missing');
    if (s.dead) return no('dead');
    if (isEgg(s) || isEgg({ species: to })) return no('egg');
    if (s.sleeping) return no('sleeping');
    if (!hasArt(to)) return no('assets');
    if (getPreviousEvolution(s).to === to) return { ok: true, kind: 'back' };
    const opt = getEvolutionOptions(s).find((o) => o.to === to);
    if (!opt) return no(linkKind(s.species, to) === 'special' || linkKind(to, s.species) === 'special' ? 'special' : 'path');
    if (opt.missing.length) return no('locked', { missing: opt.missing });
    return { ok: true, kind: opt.discovered ? 'restore' : 'discover' };
  }

  // Cambio de forma pedido por el jugador: valida, cambia y guarda, o no toca nada. Deja a la mascota en modo manual.
  // opts.from: la especie que se confirmó (si mientras tanto cambió, no se hace); opts.save(): false o error = se deshace.
  const EVO_FIELDS = ['species', 'stage', 'careMistakes', 'calls', 'evolutionMode', 'evolutionPath', 'discoveredForms', 'formCare', 'evoAfter'];
  function applyEvolutionTransition(s, to, opts) {
    const o = opts || {};
    if (o.from && s && s.species !== o.from) return { ok: false, reason: 'changed' };
    const check = canTransitionEvolution(s, to);
    if (!check.ok) return check;
    const before = {}, from = s.species;
    for (const k of EVO_FIELDS) before[k] = s[k];
    setSpecies(s, to);
    s.evolutionMode = 'manual';
    s.evoAfter = null;
    let saved = true;
    if (o.save) { try { saved = o.save() !== false; } catch { saved = false; } }
    if (!saved) { Object.assign(s, before); return { ok: false, reason: 'save' }; }
    return { ok: true, kind: check.kind, from, to };
  }

  // Al reanudar el crecimiento natural: la especie a la que pasaría enseguida (ya cumple todo), o null.
  function resumeTarget(s) {
    const rule = rulesOf()[s.species];
    if (!rule || rule.ageMin == null || !rule.branches || s.ageMinutes < rule.ageMin) return null;
    const b = rule.branches.find((x) => !x.if || x.if(s));
    return b ? b.to : null;
  }
  // Reanudar suelta también el bloqueo del panel. evoAfter: desde acá evoluciona de a una etapa por vez, con el tiempo
  // que separa a una de otra, aunque por edad ya le correspondan varias (ver checkEvolution).
  function setEvolutionMode(s, mode) {
    if (mode !== 'auto' && mode !== 'manual') return false;
    ensureEvolution(s);
    if (mode === 'auto') { if (evolutionPaused(s)) s.evoAfter = s.ageMinutes; s.evoLocked = false; } else s.evoAfter = null;
    s.evolutionMode = mode;
    return true;
  }

  // force: ignora la edad mínima y el bloqueo (panel admin). Las condiciones de rama sí aplican.
  function checkEvolution(s, events, force) {
    const rule = window.EVOLUTION_RULES[s.species];
    if (!rule || rule.ageMin == null || !rule.branches) return false;
    if (!force && (evolutionPaused(s) || held.has(s.id))) return false;
    if (!force && s.ageMinutes < Math.max(rule.ageMin, s.evoAfter || 0)) return false;
    const branch = rule.branches.find((b) => !b.if || b.if(s));
    if (!branch) return false;
    setSpecies(s, branch.to);
    if (s.evoAfter != null) {
      // Tras reanudar: si la que sigue también está cumplida por edad, espera lo que dura esta etapa.
      const next = window.EVOLUTION_RULES[s.species];
      s.evoAfter = next && next.ageMin != null && s.ageMinutes >= next.ageMin ? s.ageMinutes + (next.ageMin - rule.ageMin) : null;
    }
    // Eclosión: 'hatched' primero (su aviso gana el empate) y 'evolved' igual, para todo lo que
    // ya reacciona a un cambio de especie (sprite, sonido, guardado).
    if (rule.egg) events.push('hatched');
    events.push('evolved');
    return true;
  }

  // Avanza la simulación `seconds` segundos de juego. Devuelve eventos
  // ('poop', 'sick', 'call', 'careMistake', 'woke', 'hatched', 'evolved', 'died').
  function tick(s, seconds, opts) {
    opts = opts || {};
    const events = [];
    if (s.dead || seconds <= 0) return events;
    const minutes = seconds / 60;
    const d = TUNING.decayPerSec;

    s.ageMinutes += minutes;
    if (isEgg(s)) { checkEvolution(s, events); return events; } // sin necesidades ni llamados

    let f = opts.offline ? TUNING.offlineDecayFactor : (s.sleeping ? TUNING.sleepDecayFactor : 1);
    if (s.sick) f *= TUNING.sickDecayFactor;
    s.hunger = clamp(s.hunger - d.hunger * seconds * f);
    s.happiness = clamp(s.happiness - d.happiness * seconds * f);
    s.hygiene = clamp(s.hygiene - (d.hygiene + s.poop * TUNING.hygienePerPoopPerSec) * seconds * f);

    if (s.sleeping) {
      s.energy = clamp(s.energy + TUNING.sleepEnergyPerSec * seconds);
      if (s.energy >= 100) { s.sleeping = false; events.push('woke'); }
    } else if (!opts.offline) {
      s.energy = clamp(s.energy - d.energy * seconds * f);
      // Agotado: se duerme solo en vez de pedir que lo acuesten.
      if (s.energy <= 0) { s.sleeping = true; events.push('fellAsleep'); }
    }

    // Dormido o con la app cerrada, los llamados pendientes no corren: su espera se pausa
    // (antes se borraban y al despertar volvían a contar otro error).
    if (opts.offline || s.sleeping) {
      for (const call of Object.values(s.calls || {})) call.since += minutes;
    }

    if (opts.offline) {
      checkEvolution(s, events);
      return events;
    }

    if (!s.sleeping) {
      s.poopTimer += minutes;
      while (s.poopTimer >= TUNING.poopEveryMin) {
        s.poopTimer -= TUNING.poopEveryMin;
        if (s.poop < TUNING.maxPoop) { s.poop++; events.push('poop'); }
      }
      const dirty = s.poop >= TUNING.sickPoopThreshold || s.hygiene < TUNING.sickHygieneThreshold;
      if (dirty && Math.random() < 1 - Math.pow(1 - TUNING.sickChancePerMin, minutes)) makeSick(s, events);
      updateCalls(s, events);
    }

    if (s.sick) {
      s.sickMinutes += minutes;
      if (s.sickMinutes >= TUNING.sickDeathMin) { die(s, 'sickness', events); return events; }
    }
    if (s.careMistakes >= TUNING.maxCareMistakes) { die(s, 'careMistakes', events); return events; }

    checkEvolution(s, events);
    return events;
  }

  // Acciones del jugador. check() devuelve el motivo de bloqueo o null.
  // anim: animación sugerida; la pantalla usa celebrate si la especie no la tiene.
  // Los textos (motivo y msg) salen en el idioma actual (i18n.js); sin I18n (alguna prueba de
  // node que no lo carga), la clave.
  const tr = (k, p) => (window.I18n ? window.I18n.t(k, p) : k);
  const ACTIONS = {
    feed: {
      check: (s) => (s.sleeping ? tr('act.sleeping') : null),
      apply(s) {
        if (s.hunger >= 95) {
          s.weight += 2;
          s.happiness = clamp(s.happiness - 5);
          if (Math.random() < TUNING.overfeedSickChance) makeSick(s);
          return { msg: tr('act.full') };
        }
        s.hunger = clamp(s.hunger + TUNING.feedHunger);
        s.weight += 1;
        return { msg: tr('act.yum'), anim: 'eat' };
      }
    },
    play: {
      check: (s) => (s.sleeping ? tr('act.sleeping')
        : s.sick ? tr('act.sick')
        : s.energy < TUNING.playEnergyCost ? tr('act.tired') : null),
      apply(s) {
        s.happiness = clamp(s.happiness + 20);
        s.energy = clamp(s.energy - TUNING.playEnergyCost);
        s.hunger = clamp(s.hunger - 5);
        s.weight = Math.max(TUNING.minWeight, s.weight - 1);
        return { msg: tr('act.fun'), anim: 'play' };
      }
    },
    sleep: {
      check: () => null,
      apply(s) {
        s.sleeping = !s.sleeping;
        return { msg: s.sleeping ? tr('act.goodNight') : tr('act.goodMorning') };
      }
    },
    clean: {
      check: (s) => (s.sleeping ? tr('act.sleeping') : null),
      apply(s) {
        s.poop = 0;
        s.hygiene = 100; // limpiar deja limpio (antes +50: con poca atención se enfermaba seguido)
        return { msg: tr('act.clean'), anim: 'celebrate' };
      }
    },
    pet: {
      check: (s) => (s.sleeping ? tr('act.sleeping') : null),
      apply(s) {
        s.happiness = clamp(s.happiness + TUNING.petHappiness);
        return { msg: '♥', anim: 'pet' };
      }
    },
    medicine: {
      check: (s) => (!s.sick ? tr('act.notSick') : null),
      apply(s) {
        s.sick = false;
        s.sickMinutes = 0;
        s.happiness = clamp(s.happiness - 10);
        return { msg: tr('act.better'), anim: 'celebrate' };
      }
    }
  };

  function blockedReason(s, name) {
    if (s.dead) return tr('act.gone');
    if (isEgg(s)) return tr('act.egg');
    const a = ACTIONS[name];
    if (!a) return tr('act.unknown', { name });
    return a.check(s);
  }

  function act(s, name) {
    const reason = blockedReason(s, name);
    if (reason) return { ok: false, reason };
    const before = { calls: Object.keys(s.calls || {}).filter((k) => !s.calls[k].missed), hunger: s.hunger, poop: s.poop, hygiene: s.hygiene };
    const result = Object.assign({ ok: true, events: [] }, ACTIONS[name].apply(s));
    addBond(s, name, before, result);
    return result;
  }

  // ---- Vínculo ----
  function bondLevel(s) {
    const lv = TUNING.bond.levels;
    let level = 0;
    while (level + 1 < lv.length && (s.bond || 0) >= lv[level + 1]) level++;
    return level;
  }

  // Progreso dentro del nivel actual (0..1); 1 en el nivel máximo.
  function bondProgress(s) {
    const lv = TUNING.bond.levels, level = bondLevel(s);
    if (level + 1 >= lv.length) return 1;
    return ((s.bond || 0) - lv[level]) / (lv[level + 1] - lv[level]);
  }

  // Suma puntos sólo por cuidado útil (no por comer lleno, ni limpiar algo limpio, ni acariciar sin parar).
  function addBond(s, name, before, result) {
    const B = TUNING.bond;
    let pts = B.points[name] || 0;
    if (name === 'feed' && !result.anim) pts = 0; // estaba lleno
    if (name === 'clean' && !before.poop && before.hygiene >= 80) pts = 0;
    if (name === 'pet') {
      if (s.ageMinutes - (s.lastBondPetAt ?? -Infinity) < B.petCooldownMin) pts = 0;
      else s.lastBondPetAt = s.ageMinutes;
    }
    const answered = before.calls.find((k) => (CALL_FIX[k] || []).includes(name) && !CALLS[k](s));
    if (answered && pts) { pts += B.callAnswered; result.msg = tr('act.onTime'); }
    if (!pts) return;
    const prev = bondLevel(s);
    s.bond = (s.bond || 0) + pts;
    if (bondLevel(s) > prev) {
      result.events.push('bondUp');
      result.msg = tr('notice.bondUp', { n: bondLevel(s) });
    }
  }

  // ---- Evolución visible ----
  // { final } en la última etapa; si no, minutos que faltan por edad y si está bloqueada.
  // Las condiciones de rama (errores) no se resumen acá: dependen de cada regla.
  function evolutionInfo(s) {
    const rule = window.EVOLUTION_RULES[s.species];
    if (!rule || rule.ageMin == null || !rule.branches) return { final: true };
    const at = Math.max(rule.ageMin, s.evoAfter || 0);
    return {
      final: false,
      locked: evolutionPaused(s),
      manual: s.evolutionMode === 'manual', // (v1.22)
      minutesLeft: Math.max(0, at - s.ageMinutes),
      progress: Math.min(1, s.ageMinutes / at)
    };
  }

  // Progreso mientras la app estuvo cerrada (máx. 12h, en pasos de 10s). Devuelve los eventos.
  function applyOffline(s, deltaMs) {
    const events = [];
    let remaining = Math.min(Math.max(0, deltaMs), 1000 * 60 * 60 * 12);
    while (remaining > 0) {
      const step = Math.min(remaining, 10000);
      events.push(...tick(s, step / 1000, { offline: true }));
      remaining -= step;
    }
    return events;
  }

  // Varias mascotas con el mismo reloj: cada una se simula por separado (sus eventos no se
  // mezclan). Devuelve { [id]: eventos } sólo de las que tuvieron alguno.
  function tickPets(pets, seconds) {
    const byPet = {};
    for (const pet of pets) {
      const events = tick(pet, seconds);
      if (events.length) byPet[pet.id] = events;
    }
    return byPet;
  }

  // Bonus de un encuentro completo (ver TUNING.social). Devuelve cuánto subió la felicidad (0 si
  // está en cooldown, dormida, enferma o muerta). Sólo cambia happiness y lastSocialAt.
  function socialBonus(s) {
    const T = TUNING.social;
    if (!T.happiness || s.dead || s.sleeping || s.sick || isEgg(s)) return 0;
    if (s.lastSocialAt != null && s.ageMinutes - s.lastSocialAt < T.cooldownMin) return 0;
    s.lastSocialAt = s.ageMinutes;
    const before = s.happiness;
    s.happiness = clamp(s.happiness + T.happiness);
    return s.happiness - before;
  }

  // (v1.19.1) Jugó con un juguete que le soltó el jugador (la granja lo llama al llegar a jugar). Devuelve
  // { pts, events } (events: ['bondUp'] si subió de nivel); 0 puntos si no corresponde o está en su pausa.
  function playBond(s) {
    const B = TUNING.bond, out = { pts: 0, events: [] };
    if (!B.dropPlay || !s || s.dead || s.sleeping || s.sick || isEgg(s)) return out;
    if (s.lastDropPlayAt != null && s.ageMinutes - s.lastDropPlayAt < B.dropPlayCooldownMin) return out;
    s.lastDropPlayAt = s.ageMinutes;
    const prev = bondLevel(s);
    s.bond = (s.bond || 0) + B.dropPlay;
    out.pts = B.dropPlay;
    if (bondLevel(s) > prev) out.events.push('bondUp');
    return out;
  }

  function evolveNow(s) {
    const events = [];
    if (!s.dead) checkEvolution(s, events, true);
    return events;
  }

  window.PetCore = { TUNING, clamp, tick, tickPets, act, blockedReason, applyOffline, setSpecies, isEgg, evolveNow, socialBonus, playBond, bondLevel, bondProgress, evolutionInfo,
    // (v1.22) Historia y navegación de evolución
    ensureEvolution, linkKind, hasDiscoveredForm, getPreviousEvolution, getEvolutionOptions, canTransitionEvolution, applyEvolutionTransition, evolutionPaused, setEvolutionMode, resumeTarget, holdEvolution };
})();
