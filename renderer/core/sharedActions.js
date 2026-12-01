// Acciones visuales compartidas (v1.12, Shared Moments): una mascota, un mundo.
//
// El panel de cuidados (screens/detailScreen.js) y la granja (screens/farmScreen.js) dibujan la misma
// mascota con animadores distintos. Una acción de cuidado (comer, jugar, acariciar…) o una reacción
// (evolución, nivel de vínculo) se anota acá una sola vez, por pet.id, con su hora de inicio y sus
// segmentos (animación × repeticiones). Las dos pantallas calculan el frame a mostrar desde ese mismo
// reloj, así que al cambiar de pantalla la animación sigue desde donde iba, y al volver tampoco se
// reinicia. La pantalla que no se ve no hace nada: lo que pasó mientras tanto sale del tiempo transcurrido.
//
// Es sólo la representación. La acción fisiológica (PetCore.act), el vínculo y el sonido inicial
// ocurren una vez, en quien la pidió; nada de acá los repite. No se guarda: vive en memoria y una
// recarga la olvida (como cualquier animación).
//
// Duración: la de la animación real elegida para esta especie: frames × (1000 / fps) × repeticiones,
// con los mismos frames y fps que usa el animador (engine/spriteAnimator.js, SpriteTiming). Si la
// especie no tiene la animación pedida usa celebrate, y si tampoco, idle (como el panel).
//
// Prioridades: una acción se descarta sola si la mascota murió, se durmió o cambió de especie
// (evolución, Jogress, nueva partida). Quitar la mascota o arrastrarla la corta (prune / cancel).
(function () {
  const actions = new Map(); // pet.id → acción
  let seq = 0;

  const timing = () => window.SpriteTiming;
  const has = (frames, name) => Array.isArray(frames && frames[name]) && frames[name].length > 0;
  // La que se va a mostrar: la pedida, o celebrate, o idle (nunca una que la especie no tiene).
  function pick(frames, name) {
    if (has(frames, name)) return name;
    return has(frames, 'celebrate') ? 'celebrate' : 'idle';
  }
  // Frames y duración de cada frame (ms) de una animación de esta especie, como el animador.
  function frameTiming(frames, anim) {
    const T = timing();
    return { n: Math.max(1, T.resolveFrames(frames, anim).length), frameMs: 1000 / T.fpsFor(frames, anim) };
  }

  // Anota una acción y reemplaza la que hubiera (una acción nueva del jugador empieza de cero).
  // steps: [{ anim, times }] en orden (ej. comer ×2 y, si subió el vínculo, celebrate ×2).
  // info: { icon } para mostrar su significado donde la animación no se puede (sheets viejos en la granja).
  function start(pet, kind, steps, frames, now, info) {
    if (!pet || pet.id == null || !frames) return null;
    const segments = [];
    let t = 0;
    for (const s of steps || []) {
      const times = Math.max(1, Math.round(s.times || 1));
      const anim = pick(frames, s.anim);
      const { n, frameMs } = frameTiming(frames, anim);
      const ms = n * frameMs * times;
      segments.push({ anim, asked: s.anim, times, n, frameMs, from: t, ms });
      t += ms;
    }
    if (!segments.length) return null;
    const rec = { id: ++seq, petId: pet.id, species: pet.species, kind, icon: (info && info.icon) || null, startedAt: now, endsAt: now + t, segments };
    actions.set(pet.id, rec);
    return rec;
  }

  // La acción en curso de esta mascota, o null. Se descarta (y no vuelve) si ya terminó o si la
  // mascota dejó de poder mostrarla: murió, se durmió o es otra especie (evolucionó, Jogress…).
  function current(pet, now) {
    const rec = pet && actions.get(pet.id);
    if (!rec) return null;
    if (now >= rec.endsAt || pet.dead || pet.sleeping || pet.species !== rec.species) {
      actions.delete(pet.id);
      return null;
    }
    return rec;
  }

  // Dónde va la acción en `now`: segmento, frame dentro de su animación y cuánto lleva el segmento.
  function progress(rec, now) {
    const e = Math.max(0, Math.min(now, rec.endsAt - 0.001) - rec.startedAt);
    let i = rec.segments.findIndex((s) => e < s.from + s.ms);
    if (i < 0) i = rec.segments.length - 1;
    const seg = rec.segments[i], inSeg = e - seg.from;
    return { index: i, seg, anim: seg.anim, inSeg, frame: Math.floor(inSeg / seg.frameMs) % seg.n };
  }

  // Rectángulo del sheet en `now`. `anim` cambia la animación (la granja, cuando no puede mostrar la de
  // la acción): sigue el mismo reloj, con sus propios frames y fps.
  function rectAt(rec, frames, now, anim) {
    const p = progress(rec, now);
    const name = anim || p.anim;
    const list = timing().resolveFrames(frames, name);
    if (!list.length) return null;
    if (name === p.anim) return list[p.frame % list.length] || null;
    const { frameMs } = frameTiming(frames, name);
    return list[Math.floor(p.inSeg / frameMs) % list.length] || null;
  }

  // La granja, una vez por render y por mascota: mientras haya una acción, la vista queda ocupada
  // (celebrating: el comportamiento autónomo no decide ni la eligen para un encuentro). hooks.onStart
  // corre una vez al empezar cada acción (la granja corta su paseo, visita o encuentro) y hooks.onEnd
  // una vez al terminar (vuelve a su rutina). Devuelve la acción en curso o null.
  // Arrastrarla corta la acción (cancel, desde la granja cuando el arrastre se mueve; un click que sólo
  // abre el panel no la corta).
  function syncView(v, now, hooks) {
    hooks = hooks || {};
    const rec = current(v.pet, now);
    if (rec) {
      if (v.sharedId !== rec.id) {
        v.sharedId = rec.id;
        v.celebrating = true;
        if (hooks.onStart) hooks.onStart(v, rec);
      }
      return rec;
    }
    if (v.sharedId != null) {
      v.sharedId = null;
      v.celebrating = false;
      if (hooks.onEnd) hooks.onEnd(v);
    }
    return null;
  }

  function cancel(petId) { return actions.delete(petId); }
  // Quita las de mascotas que ya no están (eliminadas, Jogress, granja importada).
  function prune(ids) {
    const keep = new Set(ids);
    for (const id of [...actions.keys()]) if (!keep.has(id)) actions.delete(id);
  }
  function clear() { actions.clear(); }

  window.SharedActions = { start, current, progress, rectAt, syncView, cancel, prune, clear, pick, frameTiming, get size() { return actions.size; }, ids: () => [...actions.keys()] };
})();
