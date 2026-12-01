// Comportamiento autónomo de las mascotas en la DigiFarm (v1.5): qué hace cada una cuando nadie
// la toca y los encuentros entre dos. Lógica sin DOM ni canvas (se prueba con node): trabaja sobre
// las vistas de farmScreen ({ pet, agent, anim, usable, mapOnly, frames, walking, flip, held,
// celebrating, nextWalkAt }) y se mueve con farmNav, sin modificarlo.
// No toca necesidades: lo único que cambia del estado es la posición (onMove) y, al completar un
// encuentro, lo que haga onSocial (la granja aplica PetCore.socialBonus).
//
// Modos de cada mascota (sólo se decide cuando vence `nextWalkAt`, cada pocos segundos):
//   idle     quieta; a veces mira para el otro lado.               → decide al vencer
//   wander   camina por su zona o por una rampa (planWander).       → idle al llegar
//   rest     quieta un rato largo, con "…" al empezar.             → decide al vencer
//   express  animación corta o mirar alrededor, con un ícono.      → decide al vencer
//   social   encuentro con otra (abajo).                           → idle (completo o cancelado)
//   visit    (v1.6) camina a un punto de interés del mapa (FARM_MAP.pois) por una ruta válida, se
//            queda un rato con su actividad y sigue.               → decide al vencer la estadía
//            Si no llega a tiempo o la interrumpen, se cancela y queda en idle.
//            (v1.7) la estadía puede tener un guion (ver "Actividades"): pasos con hora que piden
//            efectos del entorno (opts.fx, world/farmEffects.js) y animaciones del cuerpo. Al
//            terminar la estadía o cortarse por cualquier motivo, se limpian sus efectos.
//            (v1.8) dos lugares más: las flores (FARM_MAP.flowers, 'flores') y las mantas de la
//            sesión ('manta', setMats). Y los microeventos (world/farmEvents.js): wonder() hace que
//            alguna libre y cercana mire, a veces se acerque unos pasos, y vuelva a lo suyo.
// Dormida, enferma, muerta, arrastrada (held) o celebrando: queda quieta, sin decidir, y si estaba
// en un encuentro se cancela.
//
// Encuentro, como mucho uno por mascota: A elige una B quieta y libre a la que llega por un camino
// válido (tramos rectos en su zona, con un desvío como mucho, y las rampas del mapa entre zonas).
// B deja lo que hace y mira a A, que camina hasta un punto al lado de B (approach). Al llegar se
// miran y reaccionan según el tipo (meet), y las dos vuelven a idle con cooldown por mascota y por
// pareja. Se cancela si A no llega a tiempo, si alguna deja de estar disponible o si B se movió.
(function () {
  const CONFIG = {
    speed: 11,                      // px del mapa por segundo
    idleMs: [2500, 6000],           // pausa entre decisiones
    restMs: [12000, 22000],
    wander: { range: 60, linkChance: 0.2, linkReach: 200 },
    actMaxMs: 4000,                 // tope por repetición de una animación (por si no termina)
    reactionMs: 1700,               // cuánto dura un ícono de reacción
    social: {
      firstMs: [15000, 30000],      // nadie busca a otra apenas abre la granja
      reach: 240,                   // largo máximo del camino hasta la otra (px del mapa)
      gap: 32,                      // distancia entre las dos al encontrarse (los sprites miden ~30 px del mapa)
      cooldownMs: [60000, 120000],  // por mascota, después de un encuentro
      cancelCooldownMs: 20000,      // después de uno cancelado
      pairCooldownMs: 150000,       // la misma pareja no se vuelve a buscar enseguida
      approachExtraMs: 4000,        // margen sobre el tiempo de caminata esperado
      meetMs: { greet: 3000, play: 5000, company: [7000, 11000] },
      meetMaxExtraMs: 5000          // tope si una animación no termina
    },
    // (v1.11) Camas personales: al elegir una cama para descansar, la propia es la primera opción con
    // esta probabilidad (si está libre); si no, el orden de siempre (la más cercana).
    // Convivencia (ver planInspect): cuánto tarda en volver a mirar la cama de la que se ocupó, y cuánto
    // se queda mirando (curiosa más, tranquila menos).
    bed: { ownPreference: 0.8, inspectCooldownMs: 90000, observeMs: 2600 },
    visit: {
      reach: 800,                   // largo máximo del camino (de la pradera a la cima por las rampas ~700)
      approachExtraMs: 5000,        // margen sobre el tiempo de caminata esperado
      here: 40,                     // a menos de esto ya está ahí: elige otro
      jitter: [8, 4],               // no todas paran en el mismo píxel
      company: 50,                  // "hay otra ahí" si está a menos de esto de alguno de sus puntos
      spotTaken: 24,                // (v1.7.2) un punto está ocupado si otra está parada a menos de esto
      spreadDist: 150               // (v1.8) distancia que cuenta para la preferencia en un lugar repartido
    },
    // (v1.7) Actividades con efectos en los puntos de interés.
    activity: {
      splash: { curioso: 0.4, sociable: 0.4, tranquilo: 0.15, jugueton: 0.8 }, // chance de chapotear en el lago (si no, mira el agua)
      footGap: 12,                  // px del mapa entre los pies y donde aparece la pelota / se mueve el pasto
      ballRoll: [56, 44, 32],       // largos de tiro que prueba, del más largo al más corto
      ballSpeed: 45,                // px del mapa por segundo rodando
      ballBeside: 14,               // al alcanzarla queda a esto de la pelota
      ballByeMs: 1600,              // la pelota se va un rato después de alcanzarla
      ballSpotGap: 24,              // (v1.7.2) el tiro no pasa a menos de esto de otro punto de interacción
      // (v1.7.1) Timing fino
      anticipateMs: 300,            // al llegar: quieta y orientada hacia el agua / la pelota / el pasto antes de actuar
      splashContactMs: 250,         // del salto (celebrate) al contacto con el agua: salpicadura y su sonido
      kickContactMs: 250,           // de la patada (celebrate) al contacto con la pelota: polvo y arranque
      cueLateMs: 200,               // un sonido que llega más tarde que esto (pausa, ventana oculta) no suena
      finaleMarginMs: 800,          // la reacción final queda al menos esto antes del fin de la estadía
      // Reacción final por actividad: peso de cada tono (íconos de siempre: alegre note/love,
      // curiosa question, tranquila dots). El rasgo de la mascota suma a su tono (finaleBias).
      finale: {
        splash: { alegre: 3, curiosa: 1, tranquila: 0.5 },
        watch: { alegre: 0.5, curiosa: 2, tranquila: 2 },
        shade: { alegre: 1, curiosa: 0.5, tranquila: 3 },
        sniff: { alegre: 1, curiosa: 3, tranquila: 0.5 },
        ball: { alegre: 3, curiosa: 1, tranquila: 0 },
        flowers: { alegre: 2, curiosa: 2, tranquila: 1 },  // (v1.8)
        mat: { alegre: 0.5, curiosa: 0, tranquila: 3 }     // (v1.8)
      },
      finaleBias: { jugueton: 'alegre', sociable: 'alegre', curioso: 'curiosa', tranquilo: 'tranquila' }
    },
    // (v1.8) Reacción a un microevento (world/farmEvents.js): sólo las libres (quietas, sin encuentro,
    // visita ni animación), cerca, con probabilidad según el rasgo y con cooldown propio.
    wonder: {
      reach: 120,                   // px del mapa hasta el evento
      chance: 0.5,                  // por mascota (× wonder del rasgo)
      max: 2,                       // como mucho tantas por evento
      cooldownMs: 40000,            // por mascota
      approach: 0.45,               // chance de acercarse unos pasos (si está a más de approachMin)
      approachMin: 36, approachPx: 18,
      watchMs: [2200, 3600]         // queda mirando esto antes de volver a lo suyo
    }
  };
  // Actividad en cada punto de interés: ícono al llegar, animación (o null) y si mira alrededor.
  // v1.7: water/shade/sniff/ball y el polvo de rest tienen guion (ver "Actividades" en createBrain).
  const ACTIVITY = {
    watch: { icon: 'question', anim: null, look: true },  // mirar el agua
    view: { icon: 'dots', anim: null, look: false },      // contemplar el paisaje
    play: { icon: 'note', anim: 'play', look: false },    // jugar (sin pelota del entorno)
    rest: { icon: 'dots', anim: null, look: false },      // descansar (patio)
    water: { icon: 'question', anim: null, look: false }, // lago: chapotear u observar
    shade: { icon: 'dots', anim: null, look: false },     // descansar bajo el árbol
    sniff: { icon: 'question', anim: null, look: false }, // investigar el pasto
    ball: { icon: 'note', anim: null, look: false },      // jugar con la pelota
    flowers: { icon: 'question', anim: null, look: false }, // (v1.8) investigar las flores
    mat: { icon: 'dots', anim: null, look: false }        // (v1.8) descansar en una manta
  };

  // Rasgos (ids en GameState.PERSONALITIES). weights: probabilidad relativa de cada modo al decidir.
  // express: [qué hace, ícono, peso]; 'look' es mirar a los dos lados, el resto animaciones de
  // FRAME_MAP (si la especie no la puede mostrar en la granja, usa celebrate o mira alrededor).
  // kinds: preferencia de tipo de encuentro (se suman las de las dos).
  // places (v1.6): preferencia por cada punto de interés; far: prefiere los lejanos (si no, los
  // cercanos); company: prefiere un lugar donde ya hay otra mascota (si no, lo evita un poco).
  // v1.7: curioso → pastizal, juguetón → pelota y lago (chapotea más), tranquilo → árbol y patio.
  // v1.8: curioso → flores, tranquilo → mantas; wonder: cuánto le llaman la atención los microeventos.
  const PERSONALITIES = {
    curioso: {
      label: 'Curioso', hint: 'explora la granja más que las demás',
      weights: { wander: 4, idle: 1.5, rest: 1, express: 1.2, visit: 0.7, social: 1.2 },
      range: 1.2, linkChance: 0.35, restFactor: 1, socialCooldown: 1,
      express: [['look', 'question', 3], ['celebrate', 'question', 1]],
      kinds: { greet: 3, play: 1, company: 1 },
      places: { lago: 1, cima: 1.3, pradera: 1, patio: 0.8, arbol: 0.8, pasto: 1.6, flores: 1.6, manta: 0.6 }, far: true, company: false, wonder: 1.4
    },
    sociable: {
      label: 'Sociable', hint: 'busca a las demás más seguido',
      weights: { wander: 2.5, idle: 2, rest: 1, express: 1, visit: 0.45, social: 3.5 },
      range: 1, linkChance: 0.2, restFactor: 1, socialCooldown: 0.6,
      express: [['pet', 'love', 2], ['celebrate', 'love', 1]],
      kinds: { greet: 3, play: 2, company: 2 },
      places: { lago: 1, cima: 0.7, pradera: 1, patio: 1.2, arbol: 0.8, pasto: 0.8, flores: 1, manta: 0.9 }, far: false, company: true, wonder: 1
    },
    tranquilo: {
      label: 'Tranquilo', hint: 'descansa más y camina menos',
      weights: { wander: 2.2, idle: 3, rest: 2.2, express: 0.5, visit: 0.35, social: 1.2 },
      range: 0.85, linkChance: 0.1, restFactor: 1.15, socialCooldown: 1,
      express: [['pet', 'love', 1], ['look', 'dots', 1]],
      kinds: { greet: 2, play: 0.5, company: 3 },
      places: { lago: 1.4, cima: 1, pradera: 0.6, patio: 1.4, arbol: 1.6, pasto: 0.7, flores: 1, manta: 1.8 }, far: false, company: false, wonder: 0.6
    },
    jugueton: {
      label: 'Juguetón', hint: 'se entusiasma y juega más seguido',
      weights: { wander: 3, idle: 2, rest: 0.5, express: 1.4, visit: 0.5, social: 2 },
      range: 1, linkChance: 0.2, restFactor: 0.8, socialCooldown: 0.8,
      express: [['play', 'note', 2], ['celebrate', 'note', 2]],
      kinds: { greet: 1.5, play: 3, company: 0.5 },
      places: { lago: 1.2, cima: 0.6, pradera: 1.8, patio: 0.8, arbol: 0.6, pasto: 1, flores: 0.7, manta: 0.5 }, far: false, company: false, wonder: 1.1
    }
  };
  const KIND_ICON = { greet: 'love', play: 'note', company: 'love' };
  const KIND_ANIM = { greet: 'pet', play: 'play', company: null };

  const traitOf = (v) => PERSONALITIES[v.pet.personality] || PERSONALITIES.curioso;
  // Quieta: idle, o el walk detenido en sheets que sólo tienen sprites de mapa (sheets viejos de DS).
  const idleName = (v) => (v.mapOnly ? 'walk' : 'idle');
  const facingOf = (v) => v.frames && v.frames.walkFacing; // 'left'/'right'; sin él, de frente

  function createBrain(nav, opts) {
    opts = opts || {};
    const rnd = opts.random || Math.random;
    const onMove = opts.onMove || (() => {});
    const onSocial = opts.onSocial || (() => {});
    // (v1.7) Efectos del entorno: { spawn(name, x, y, opts) → efecto, remove(efecto), clear(dueño) }
    // (world/farmEffects.js). Sin él las actividades igual corren, sólo que sin efectos.
    const fx = opts.fx || null;
    // (v1.7.1) Sonidos de las actividades: onSfx(nombre, { x, y, manual, pet, kind }) una sola vez
    // por evento, cuando su efecto visual empieza (ver "Actividades"). Sin él, todo igual en silencio.
    const onSfx = opts.onSfx || null;
    const encounters = new Set();
    const pairAt = new Map(); // "p1|p2" → cuándo terminó su último encuentro
    const stats = { decisions: 0, started: 0, completed: 0, cancelled: 0, cancelReasons: {}, visits: { started: 0, arrived: 0, cancelled: 0, full: 0, byPoi: {} }, activities: {}, sfx: {}, sfxLate: 0, finales: {} };
    const basePois = (nav.map && nav.map.pois) || [];
    let pois = basePois; // (v1.8) más el lugar 'manta' cuando la granja tiene mantas (setMats)
    const wonderStats = { notices: 0, reactions: 0, approaches: 0 };
    stats.wonders = wonderStats;

    const rand = (a, b) => a + rnd() * (b - a);
    const span = (r) => (Array.isArray(r) ? rand(r[0], r[1]) : r);
    const pairKey = (a, b) => [a.pet.id, b.pet.id].sort().join('|');
    function pickWeighted(entries) { // [[valor, peso], ...]
      const total = entries.reduce((n, e) => n + Math.max(0, e[1]), 0);
      if (total <= 0) return null;
      let r = rnd() * total;
      for (const e of entries) { r -= Math.max(0, e[1]); if (r < 0) return e[0]; }
      return entries[entries.length - 1][0];
    }

    function state(v, now) {
      if (!v.behavior) v.behavior = { mode: 'idle', last: null, encounter: null, visit: null, lookAt: null, reaction: null, socialReadyAt: now + span(CONFIG.social.firstMs) };
      return v.behavior;
    }

    function available(v) {
      const s = v.pet;
      return !!v.anim && !s.dead && !s.sleeping && !s.sick && !(window.PetCore && window.PetCore.isEgg(s)) && !v.held && !v.celebrating;
    }

    function react(v, icon, now, delay) {
      const start = now + (delay || 0);
      state(v, now).reaction = { icon, start, until: start + CONFIG.reactionMs };
    }

    function face(v, other) {
      const dir = facingOf(v), dx = other.agent.x - v.agent.x;
      if (dir && Math.abs(dx) >= 1) v.flip = (dx > 0) !== (dir === 'right');
    }

    function move(v, dt) {
      const dx = nav.step(v.agent, CONFIG.speed * dt);
      const dir = facingOf(v);
      if (dx && dir) v.flip = (dx > 0) !== (dir === 'right');
      onMove(v);
    }

    // Animación de una vez. Si la especie no la puede mostrar en la granja usa celebrate; si
    // tampoco, no hace nada (false). `done` se llama al terminar o al cortarse.
    function act(v, name, times, now, done) {
      const anim = v.usable && v.usable.has(name) ? name : (v.usable && v.usable.has('celebrate') ? 'celebrate' : null);
      if (!anim || !v.anim) return false;
      const token = v.actToken = {};
      v.acting = true;
      v.actUntil = now + CONFIG.actMaxMs * times;
      if (v.anim.currentName === anim) v.anim.play(idleName(v)); // reinicia si ya estaba sonando
      v.anim.play(anim, { once: true, times, onDone: () => { if (v.actToken === token) endAct(v); if (done) done(); } });
      return true;
    }
    function endAct(v) {
      v.actToken = null;
      v.acting = false;
      if (v.anim) v.anim.play(idleName(v));
    }

    // Deja de caminar y queda quieta hasta la próxima decisión.
    function settle(v, now, pauseMs) {
      const st = state(v, now);
      v.agent.path = [];
      v.walking = false;
      if (v.acting) endAct(v);
      else if (v.anim) v.anim.play(idleName(v));
      st.mode = 'idle';
      if (st.visit && st.visit.phase === 'go') stats.visits.cancelled++; // cortada en el camino
      endActivity(v, st);
      st.visit = null;
      v.nextWalkAt = now + (pauseMs != null ? pauseMs : span(CONFIG.idleMs));
      st.lookAt = facingOf(v) && rnd() < 0.5 ? now + rand(800, 2500) : null;
    }

    // ---- Rutas hacia un punto (para acercarse a otra) ----

    function segLen(path, from) {
      let n = 0, p = from;
      for (const q of path) { n += Math.hypot(q.x - p.x, q.y - p.y); p = q; }
      return n;
    }

    // Camino dentro de `zone` de p a q: en línea recta si se puede; si no, A* sobre una grilla de la
    // zona (v1.6: con cercas y rocas de por medio, un desvío no alcanzaba para cruzar la pradera).
    // La grilla se arma una vez por zona con nav.walkable; el camino se suaviza por línea de vista y
    // cada tramo final se verifica con nav.segmentClear, como cualquier paseo. null si no hay.
    const CELL = 6;
    const grids = {};
    const gw = Math.ceil(((nav.map && nav.map.width) || 767) / CELL), gh = Math.ceil(((nav.map && nav.map.height) || 480) / CELL);
    const center = (i) => ({ x: (i % gw) * CELL + CELL / 2, y: Math.floor(i / gw) * CELL + CELL / 2 });
    function gridFor(zone) {
      if (grids[zone]) return grids[zone];
      const g = new Uint8Array(gw * gh);
      for (let i = 0; i < g.length; i++) {
        const { x, y } = center(i);
        g[i] = [[0, 0], [-2, -2], [2, -2], [-2, 2], [2, 2]].every(([dx, dy]) => nav.walkable(x + dx, y + dy, zone)) ? 1 : 0;
      }
      return (grids[zone] = g);
    }
    // ¿Todas las celdas que cruza el segmento entre dos centros están libres?
    function lineClear(g, a, b) {
      const A = center(a), Bc = center(b), n = Math.ceil(Math.hypot(Bc.x - A.x, Bc.y - A.y) / (CELL / 3));
      for (let k = 1; k < n; k++) {
        const x = A.x + ((Bc.x - A.x) * k) / n, y = A.y + ((Bc.y - A.y) * k) / n;
        if (!g[Math.floor(y / CELL) * gw + Math.floor(x / CELL)]) return false;
      }
      return true;
    }
    // Celda libre cercana a la que se llega en línea recta desde (o hasta) el punto.
    function cellNear(g, p, zone) {
      const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
      let best = -1, bd = Infinity;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const x = cx + dx, y = cy + dy, i = y * gw + x;
        if (x < 0 || y < 0 || x >= gw || y >= gh || !g[i]) continue;
        const c = center(i), d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d < bd && nav.segmentClear(p.x, p.y, c.x, c.y, [zone])) { best = i; bd = d; }
      }
      return best;
    }
    function astar(g, s, t) {
      const open = [s], cost = new Map([[s, 0]]), from = new Map(), done = new Set();
      const h = (i) => { const a = center(i), b = center(t); const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
      const f = new Map([[s, h(s)]]);
      while (open.length) {
        let k = 0;
        for (let j = 1; j < open.length; j++) if (f.get(open[j]) < f.get(open[k])) k = j;
        const cur = open[k]; open[k] = open[open.length - 1]; open.pop();
        if (cur === t) { const out = [t]; for (let c = t; from.has(c); c = from.get(c)) out.unshift(from.get(c)); return out; }
        done.add(cur);
        const x = cur % gw, y = Math.floor(cur / gw);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy, ni = ny * gw + nx;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh || !g[ni] || done.has(ni)) continue;
          if (dx && dy && (!g[y * gw + nx] || !g[ny * gw + x])) continue; // sin cortar esquinas
          const c = cost.get(cur) + (dx && dy ? 1.414 : 1) * CELL;
          if (c >= (cost.get(ni) ?? Infinity)) continue;
          cost.set(ni, c); from.set(ni, cur); f.set(ni, c + h(ni));
          if (!open.includes(ni)) open.push(ni);
        }
      }
      return null;
    }
    const pathCache = new Map(); // "zona:desde:hasta" → celdas del camino suavizado
    function straight(p, q, zone) {
      if (nav.segmentClear(p.x, p.y, q.x, q.y, [zone])) return [{ x: q.x, y: q.y, zone }];
      const g = gridFor(zone), s = cellNear(g, p, zone), t = cellNear(g, q, zone);
      if (s < 0 || t < 0) return null;
      const key = `${zone}:${s}:${t}`;
      let cells = pathCache.get(key);
      if (cells === undefined) {
        const raw = astar(g, s, t);
        if (raw) { // suavizado: de cada punto, al más lejano que se ve en línea recta
          // (v1.7) el atajo también tiene que pasar nav.segmentClear: la grilla sola a veces deja
          // pasar uno que roza un obstáculo, y entonces se descartaba la ruta entera (el claro del
          // bosque quedaba inalcanzable aunque la grilla lo conectaba).
          // Para no pagar un segmentClear por cada candidato: el más lejano según la grilla y, sólo
          // si ese no pasa, se retrocede de a una celda (dos vecinas siempre están libres).
          const fine = (a, b) => { const A = center(a), Bc = center(b); return nav.segmentClear(A.x, A.y, Bc.x, Bc.y, [zone]); };
          cells = [raw[0]];
          for (let i = 0; i < raw.length - 1;) {
            let j = i + 1;
            while (j + 1 < raw.length && lineClear(g, raw[i], raw[j + 1])) j++;
            while (j > i + 1 && !fine(raw[i], raw[j])) j--;
            cells.push(raw[j]); i = j;
          }
        } else cells = null;
        if (pathCache.size > 300) pathCache.clear();
        pathCache.set(key, cells);
      }
      if (!cells) return null;
      const pts = [p, ...cells.map(center), q];
      for (let i = 1; i < pts.length; i++) if (!nav.segmentClear(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, [zone])) return null;
      return pts.slice(1).map((c) => ({ x: c.x, y: c.y, zone }));
    }

    // Zonas a recorrer de `from` a `to` por las rampas del mapa (BFS): [{ link, forward }].
    function rampsBetween(from, to) {
      if (from === to) return [];
      const prev = { [from]: null }, queue = [from];
      while (queue.length) {
        const z = queue.shift();
        for (const link of nav.map.links) {
          const i = link.zones.indexOf(z);
          if (i < 0) continue;
          const next = link.zones[1 - i];
          if (next in prev) continue;
          prev[next] = { z, link, forward: i === 0 };
          if (next === to) {
            const out = [];
            for (let k = to; prev[k]; k = prev[k].z) out.unshift({ link: prev[k].link, forward: prev[k].forward });
            return out;
          }
          queue.push(next);
        }
      }
      return null;
    }

    // Camino del agente a `goal` ({x, y, zone}) en el formato de farmNav, o null.
    function route(agent, goal) {
      const ramps = rampsBetween(agent.zone, goal.zone);
      if (!ramps) return null;
      const path = [];
      let pos = { x: agent.x, y: agent.y, zone: agent.zone };
      for (const { link, forward } of ramps) {
        const pts = forward ? link.path : link.path.slice().reverse();
        const to = link.zones[forward ? 1 : 0];
        const leg = straight(pos, { x: pts[0][0], y: pts[0][1] }, pos.zone);
        if (!leg) return null;
        path.push(...leg);
        for (let i = 1; i < pts.length; i++) {
          if (!nav.segmentClear(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], [pos.zone, to])) return null;
          path.push({ x: pts[i][0], y: pts[i][1], zone: i === pts.length - 1 ? to : pos.zone });
        }
        pos = { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], zone: to };
      }
      const leg = straight(pos, goal, pos.zone);
      if (!leg) return null;
      path.push(...leg);
      return path;
    }

    // Punto al lado de B (del lado de A si se puede), en su zona y con el paso libre entre las dos.
    function meetSpot(a, b) {
      const B = b.agent, side = Math.sign(a.agent.x - B.x) || 1, g = CONFIG.social.gap;
      for (const [dx, dy] of [[side * g, 0], [side * g, 4], [side * g, -4], [-side * g, 0], [-side * g, 4], [-side * g, -4]]) {
        const p = { x: B.x + dx, y: B.y + dy, zone: B.zone };
        if (nav.walkable(p.x, p.y, p.zone) && nav.segmentClear(B.x, B.y, p.x, p.y, [B.zone])) return p;
      }
      return null;
    }

    // ¿B puede recibir un encuentro ahora? Quieta, libre, sin cooldown, no la misma pareja recién.
    function canMeet(a, b, now) {
      const sb = state(b, now);
      return b !== a && available(b) && !sb.encounter && !b.walking && !b.acting && now >= sb.socialReadyAt
        && now - (pairAt.get(pairKey(a, b)) ?? -Infinity) >= CONFIG.social.pairCooldownMs;
    }

    // La más cercana a la que se llega por un camino válido y no muy largo.
    function findPartner(a, views, now) {
      const cands = views.filter((b) => canMeet(a, b, now))
        .sort((p, q) => Math.hypot(p.agent.x - a.agent.x, p.agent.y - a.agent.y) - Math.hypot(q.agent.x - a.agent.x, q.agent.y - a.agent.y));
      for (const b of cands.slice(0, 2)) {
        const spot = meetSpot(a, b);
        const path = spot && route(a.agent, spot);
        if (path && segLen(path, a.agent) <= CONFIG.social.reach) return { b, spot, path };
      }
      return null;
    }

    // ---- Puntos de interés (v1.6) ----

    // (v1.7.2) Puntos de interacción de un lugar (FARM_MAP: poi.spots; uno solo si no tiene).
    const spotsOf = (poi) => (poi.spots && poi.spots.length ? poi.spots : [poi]);
    // Distancia de p al segmento a-b.
    function segDist(p, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      const k = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
      return Math.hypot(p.x - (a.x + k * dx), p.y - (a.y + k * dy));
    }

    // ¿Otra mascota tiene tomado este punto? Lo tiene si va hacia él o ya está en él (su visita lo
    // nombra), o si está parada encima por otro motivo (descansando, en un encuentro). Sale de las
    // visitas de las demás: no hay reservas que liberar, se suelta solo al terminar o cortarse.
    function spotTaken(slot, poi, v, views) {
      // (v1.11) Una cama que alguien está moviendo no se elige como destino (ver farmScreen: bed drag).
      if (slot.mat && slot.mat.moving) return true;
      return views.some((o) => o !== v && (
        (o.behavior && o.behavior.visit && o.behavior.visit.slot === slot)
        || (!o.walking && o.agent.zone === poi.zone && Math.hypot(o.agent.x - slot.x, o.agent.y - slot.y) < CONFIG.visit.spotTaken)));
    }

    // Primero la distancia, después la disponibilidad: los puntos del lugar del más cercano al más
    // lejano, y de ésos el primero libre al que hay camino. Devuelve { slot, spot, path } o null
    // (el lugar está lleno o no se llega).
    // (v1.8) skipHere: en un lugar repartido (flores, mantas) se saltea el punto donde ya está.
    // noPref: visita pedida (panel admin, pruebas): va al punto más cercano, sin preferir la cama propia.
    function pickSpot(v, poi, views, reach, skipHere, forceOwn, noPref) {
      const a = v.agent;
      const byDistance = spotsOf(poi).slice().sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y));
      // (v1.11) La cama propia primero, con CONFIG.bed.ownPreference (si la mascota tiene una y está libre).
      // forceOwn: después de mirarla, si quedó libre, se va directo. Sin cama propia no se consume azar.
      const own = poi === MAT_POI && v.pet && !noPref ? byDistance.find((s) => s.mat && s.mat.id === `bed-${v.pet.id}`) : null;
      if (own && (forceOwn || rand(0, 1) < CONFIG.bed.ownPreference)) byDistance.unshift(byDistance.splice(byDistance.indexOf(own), 1)[0]);
      const [jx, jy] = CONFIG.visit.jitter;
      for (const slot of byDistance) {
        if (spotTaken(slot, poi, v, views)) continue;
        if (skipHere && Math.hypot(slot.x - a.x, slot.y - a.y) < CONFIG.visit.here) continue;
        let spot = slot.exact ? { x: slot.x, y: slot.y, zone: poi.zone } : { x: slot.x + rand(-jx, jx), y: slot.y + rand(-jy, jy), zone: poi.zone };
        if (!nav.walkable(spot.x, spot.y, spot.zone) || !nav.segmentClear(slot.x, slot.y, spot.x, spot.y, [poi.zone])) spot = { x: slot.x, y: slot.y, zone: poi.zone };
        const path = route(a, spot);
        if (path && path.length && segLen(path, a) <= reach) return { slot, spot, path };
      }
      return null;
    }

    // Lugares ordenados por preferencia (rasgo, distancia, compañía) y al azar según eso; en el
    // elegido, su punto libre más cercano (pickSpot). Si está lleno, prueba el siguiente lugar.
    // Estando ya en un lugar no lo vuelve a elegir; (v1.8) salvo los repartidos por el mapa
    // (spread: flores, mantas), donde sólo se saltea el punto en el que está. Devuelve
    // { poi, slot, spot, path } o null.
    function planVisit(v, views, now, only, reach = CONFIG.visit.reach) {
      const t = traitOf(v), a = v.agent;
      const others = views.filter((o) => o !== v);
      const near = (p, o) => spotsOf(p).some((s) => Math.hypot(o.agent.x - s.x, o.agent.y - s.y) < CONFIG.visit.company);
      const scored = (only ? pois.filter((p) => p.id === only) : pois).map((p) => {
        // (v1.8) Un lugar repartido por el mapa está "a media distancia" desde cualquier lado.
        const d = p.spread ? CONFIG.visit.spreadDist : Math.hypot(p.x - a.x, p.y - a.y);
        if (!only && !p.spread && spotsOf(p).some((s) => Math.hypot(s.x - a.x, s.y - a.y) < CONFIG.visit.here)) return [p, 0];
        let w = (t.places[p.id] || 1) * (t.far ? 0.6 + d / 300 : 1 / (1 + d / 300));
        if (others.some((o) => near(p, o))) w *= t.company ? 2.5 : 0.4;
        return [p, w];
      }).filter(([, w]) => w > 0);
      while (scored.length) {
        const poi = pickWeighted(scored);
        scored.splice(scored.findIndex(([p]) => p === poi), 1);
        // (v1.11) Su cama está ocupada: antes de elegir otra, mira desde cerca (planInspect).
        if (poi === MAT_POI && !only) { const insp = planInspect(v, views, now, reach); if (insp) return insp; }
        // Después de mirarla, si quedó libre, va a la suya (forceOwn).
        const forceOwn = !only && poi === MAT_POI && !!state(v, now).inspectedBed;
        const got = pickSpot(v, poi, views, reach, !only && poi.spread, forceOwn, !!only);
        if (got) { if (poi === MAT_POI) state(v, now).inspectedBed = false; return Object.assign({ poi }, got); }
        if (spotsOf(poi).every((s) => spotTaken(s, poi, v, views))) stats.visits.full++;
      }
      return null;
    }

    function startVisit(v, plan, now) {
      const st = state(v, now);
      st.mode = 'visit';
      st.lookAt = null;
      st.visit = { poi: plan.poi, slot: plan.slot || plan.poi, spot: plan.spot, variant: plan.variant || null, manual: !!plan.manual, inspect: plan.inspect || null, phase: 'go', deadline: now + (segLen(plan.path, v.agent) / CONFIG.speed) * 1000 * 1.4 + CONFIG.visit.approachExtraMs };
      stats.visits.started++;
      v.agent.path = plan.path;
      v.walking = true;
      v.anim.play('walk');
    }

    // (v1.11) Convivencia. Su cama está ocupada (por alguien que descansa, o porque otra va hacia ella)
    // y decide descansar ahí: antes de buscar otra, va a un punto cercano y la mira. No ocupa la cama
    // ni despierta a nadie; el cooldown (CONFIG.bed.inspectCooldownMs, reloj del cerebro) evita que
    // repita la secuencia. Devuelve un plan de visita con `inspect`, o null.
    const OBSERVE_OFFSETS = [[0, 44], [44, 0], [-44, 0], [0, -44], [34, 30], [-34, 30], [34, -30], [-34, -30]];
    function planInspect(v, views, now, reach) {
      const st = state(v, now);
      if (!v.pet || now < (st.inspectReadyAt || 0)) return null;
      const bed = MAT_POI.spots.find((s) => s.mat && s.mat.id === `bed-${v.pet.id}`);
      if (!bed || bed.mat.moving || !spotTaken(bed, MAT_POI, v, views)) return null;
      if (rand(0, 1) >= CONFIG.bed.ownPreference) return null;
      // Quién está ahí: ocupante físico o la mascota que va hacia la cama (para no pisarla).
      const occupant = views.find((o) => o !== v && ((o.behavior && o.behavior.visit && o.behavior.visit.slot === bed)
        || (!o.walking && Math.hypot(o.agent.x - bed.x, o.agent.y - bed.y) < CONFIG.visit.spotTaken)));
      for (const [dx, dy] of OBSERVE_OFFSETS) {
        const spot = { x: bed.x + dx, y: bed.y + dy, zone: MAT_POI.zone };
        if (!nav.walkable(spot.x, spot.y, spot.zone)) continue;
        if (views.some((o) => o !== v && Math.hypot(o.agent.x - spot.x, o.agent.y - spot.y) < 22)) continue; // no superponer
        const path = route(v.agent, spot);
        if (path && path.length && segLen(path, v.agent) <= reach) {
          return { poi: MAT_POI, slot: spot, spot, path, inspect: { bed, occupant: occupant ? occupant.pet.id : null } };
        }
      }
      return null;
    }

    // Llegó a mirar la cama: se queda quieta mirándola, se muestra la interrogación y, al terminar la
    // estadía, decide de nuevo (con forceOwn si la cama quedó libre; si no, busca otra cama o sigue su
    // rutina). No cambia ninguna estadística fisiológica.
    function inspectArrive(v, now) {
      const st = state(v, now), ins = st.visit.inspect, poi = st.visit.poi, slot = st.visit.slot;
      const p = v.pet.personality;
      const mood = p === 'curioso' ? 1.5 : p === 'tranquilo' ? 0.6 : 1; // curiosa mira más; tranquila busca otra antes
      const observe = CONFIG.bed.observeMs * mood;
      st.visit = null;
      settle(v, now, observe);
      st.mode = 'visit';
      st.visit = { poi, slot, phase: 'stay', until: now + observe, inspect: ins };
      st.inspectReadyAt = now + CONFIG.bed.inspectCooldownMs;
      st.inspectedBed = true;
      faceToward(v, ins.bed.x);
      st.lookAt = null;
      react(v, 'question', now, 300);
    }

    // Llegó: se queda su rato con la actividad del lugar.
    function arrive(v, now) {
      if (state(v, now).visit && state(v, now).visit.inspect) return inspectArrive(v, now);
      const st = state(v, now), poi = st.visit.poi, slot = st.visit.slot || poi, variant = st.visit.variant, manual = st.visit.manual, act0 = ACTIVITY[poi.activity] || ACTIVITY.watch;
      const stay = span(poi.stayMs) * (poi.activity === 'rest' || poi.activity === 'mat' ? traitOf(v).restFactor : 1);
      st.visit = null;      // (llegó: no cuenta como cancelada)
      settle(v, now, stay); // queda quieta; se vuelve a anotar como estadía
      st.mode = 'visit';
      st.visit = { poi, slot, phase: 'stay', until: now + stay }; // sigue nombrando su punto: ocupado mientras dure
      stats.visits.arrived++;
      stats.visits.byPoi[poi.id] = (stats.visits.byPoi[poi.id] || 0) + 1;
      const dir = facingOf(v);
      if (dir && poi.face) v.flip = poi.face !== dir;
      st.lookAt = act0.look && dir ? now + rand(1500, 3500) : null;
      react(v, act0.icon, now);
      if (act0.anim) act(v, act0.anim, 2, now);
      st.visit.script = scriptFor(v, poi, now, { variant, manual, until: st.visit.until, slot });
      if (st.visit.script) stats.activities[st.visit.script.kind] = (stats.activities[st.visit.script.kind] || 0) + 1;
    }

    // ---- Actividades (v1.7) ----
    // Guion de la estadía en un punto de interés: pasos { at, run(now) } que corren una sola vez, en
    // orden, cuando el render llega a su hora (varios renders seguidos no los repiten), y un tick
    // opcional para lo que se mueve (la pelota). Los efectos llevan como dueño a la mascota: al
    // cortarse la actividad (settle, decide, interrupt, forget, reset) se limpian todos juntos.
    // Animaciones del cuerpo: celebrate para el salto del chapuzón y la patada, porque `play` trae
    // su propio accesorio en muchas especies (pelota, manzana) y se vería doble; si la especie no lo
    // tiene, act() no hace nada y el efecto igual aparece. `sleep` no sirve despierta (la granja la
    // devuelve a idle), así que bajo el árbol descansa en idle.

    // (v1.7.1) Juice, sin estados nuevos: todo vive en el mismo guion.
    //   · Anticipación: al llegar queda quieta y orientada hacia el agua, la pelota o el pasto, y la
    //     primera acción espera ~anticipateMs para que se lea como intención y no como reflejo.
    //   · Sonido: cada evento significativo deja un cue con la hora exacta en que empieza su efecto
    //     visual (contacto con el agua, rebote de la pelota, pasto u hojas). stepActivity lo entrega
    //     una sola vez (opts.onSfx) en el primer update en que ese efecto ya se ve; si llega tarde (el
    //     render estuvo detenido: pausa, ventana oculta) se descarta en vez de sonar fuera de tiempo.
    //     Cortar la actividad descarta los cues pendientes junto con el guion.
    //   · Reacción final: un ícono de los de siempre (alegre, curiosa o tranquila) al terminar la
    //     parte visible, según la actividad y el rasgo, evitando repetir la última de la mascota.
    //     Sólo es una expresión: no toca ninguna estadística.

    function spawnFx(v, name, x, y, at, o) {
      return fx ? fx.spawn(name, x, y, Object.assign({ owner: v.pet.id, at }, o)) : null;
    }
    function removeFx(e) { if (fx && e) fx.remove(e); }
    function endActivity(v, st) {
      if (st && st.visit && st.visit.script && fx) fx.clear(v.pet.id);
      if (st && st.visit) st.visit.script = null; // con él se van sus pasos y sus sonidos pendientes
    }
    // Hacia dónde mira: -1 izquierda, 1 derecha (de frente: según el espejado).
    function facingSign(v) {
      const d = facingOf(v), base = d === 'right' ? 1 : -1;
      return v.flip ? -base : base;
    }
    function faceToward(v, x) {
      const d = facingOf(v), dx = x - v.agent.x;
      if (d && Math.abs(dx) >= 1) v.flip = (dx > 0) !== (d === 'right');
    }

    // Sonido de un evento, para la hora `at` en que empieza su efecto visual (en x, y del mapa).
    function cue(sc, name, at, x, y) { if (onSfx) sc.cues.push({ name, at, x, y }); }
    function flushCues(v, sc, now) {
      if (!sc.cues.length || !sc.cues.some((c) => now >= c.at)) return;
      const due = sc.cues.filter((c) => now >= c.at);
      sc.cues = sc.cues.filter((c) => now < c.at);
      for (const c of due) {
        if (now - c.at > CONFIG.activity.cueLateMs) { stats.sfxLate++; continue; }
        stats.sfx[c.name] = (stats.sfx[c.name] || 0) + 1;
        try { onSfx(c.name, { x: c.x, y: c.y, manual: sc.manual, pet: v.pet.id, kind: sc.kind }); } catch { /* el audio nunca corta la actividad */ }
      }
    }

    // Reacción final: un tono compatible con la actividad, el del rasgo pesa más y el último de esta
    // mascota mucho menos (no siempre la misma).
    const FINALE_ICON = { alegre: 'note', curiosa: 'question', tranquila: 'dots' };
    function finale(v, sc, now) {
      const st = state(v, now), C = CONFIG.activity, w = Object.assign({}, C.finale[sc.kind] || {});
      const bias = C.finaleBias[v.pet.personality];
      if (bias && w[bias]) w[bias] *= 1.5;
      if (st.lastFinale && w[st.lastFinale] && Object.values(w).filter((x) => x > 0).length > 1) w[st.lastFinale] *= 0.25;
      const tone = pickWeighted(Object.entries(w));
      if (!tone) return;
      st.lastFinale = tone;
      stats.finales[tone] = (stats.finales[tone] || 0) + 1;
      react(v, tone === 'alegre' && v.pet.personality === 'sociable' ? 'love' : FINALE_ICON[tone], now);
      // Curiosa: además mira un momento al otro lado (la misma mirada de siempre: st.lookAt la devuelve).
      if (tone === 'curiosa' && facingOf(v) && !v.walking && !v.acting) { v.flip = !v.flip; st.lookAt = now + rand(700, 1200); }
    }

    // info: { variant: forzar una variante (panel admin): 'splash' o 'watch' en el lago;
    //         manual: la pidió el jugador (sus sonidos van a volumen pleno); until: fin de la estadía;
    //         slot: (v1.7.2) su punto del lugar, con sus anclajes (water, leaves) }
    function scriptFor(v, poi, now, info) {
      info = info || {};
      const a = v.agent, steps = [], C = CONFIG.activity, A = C.anticipateMs;
      const slot = info.slot || poi, water = slot.water || poi.water || [], leaves = slot.leaves || poi.leaves || [];
      const sc = { kind: null, steps, i: 0, cues: [], manual: !!info.manual };
      const step = (ms, run) => steps.push({ at: now + ms, run });
      // La reacción final, a su hora pero siempre dentro de la estadía.
      const fin = (ms) => step(info.until ? Math.min(ms, info.until - now - C.finaleMarginMs) : ms, (t) => finale(v, sc, t));
      const done = (kind) => { sc.kind = kind; steps.sort((p, q) => p.at - q.at); return sc; };
      if (poi.activity === 'water' && water.length) {
        const splash = info.variant ? info.variant === 'splash' : rnd() < (C.splash[v.pet.personality] ?? 0.4);
        const [wx, wy] = water[Math.floor(rnd() * water.length)];
        faceToward(v, wx); // anticipación: mira al agua donde va a salpicar
        if (splash) {
          // Salto (celebrate) → contacto: salpicadura y su sonido a la vez → gotas → ondas cuando
          // termina la salpicadura. Dos veces, y la reacción cuando se calman las ondas.
          for (const t0 of [A, A + 3600]) {
            step(t0, (t) => {
              act(v, 'celebrate', 1, t);
              const hit = t + C.splashContactMs;
              spawnFx(v, 'water.splash', wx, wy, hit);
              cue(sc, 'waterSplash', hit, wx, wy);
              spawnFx(v, 'water.droplets', wx, wy - 2, hit + 170);
              spawnFx(v, 'water.ripple', wx, wy, hit + 350);
            });
          }
          fin(A + 3600 + C.splashContactMs + 350 + 500 + 300);
          return done('splash');
        }
        // Observar: alguna ondulación de vez en cuando, en distintos puntos del agua (sin sonido).
        for (const t0 of [1500, 5000, 9000]) {
          step(t0, (t) => { const [x, y] = water[Math.floor(rnd() * water.length)]; spawnFx(v, 'water.ripple', x, y, t); });
        }
        fin(9000 + 500 + 400);
        return done('watch');
      }
      if (poi.activity === 'shade' && leaves.length) {
        // Hojas que caen cada tanto junto al pie del árbol (emisores en FARM_MAP: sobre la copa verde
        // no se veían). Sólo las primeras, al acomodarse bajo el árbol, suenan (un roce discreto).
        [A + 400, A + 4400, A + 8400, A + 12400].forEach((t0, k) => step(t0, (t) => {
          const [x, y] = leaves[k % leaves.length];
          spawnFx(v, 'foliage.fallingLeaves', x, y, t);
          if (k === 0) cue(sc, 'foliageRustle', t, x, y);
        }));
        fin(A + 8400 + 667 + 300);
        return done('shade');
      }
      if (poi.activity === 'sniff') {
        // Investiga el pasto del lado al que mira, mira al otro y lo revuelve también, y vuelve al primero.
        const s0 = facingSign(v), g = C.footGap;
        const side = (sg) => ({ x: a.x + sg * g, y: a.y + 1 });
        const rustle = (sg) => (t) => {
          const p = side(sg);
          faceToward(v, p.x);
          spawnFx(v, 'foliage.grassMovement', p.x, p.y, t);
          cue(sc, 'foliageRustle', t, p.x, p.y);
        };
        step(A + 50, rustle(s0));
        step(2000, () => { if (facingOf(v)) v.flip = !v.flip; }); // anticipación del segundo: mira al otro lado
        step(2450, rustle(-s0));
        step(4300, rustle(s0));
        fin(4300 + 444 + 300);
        return done('sniff');
      }
      if (poi.activity === 'rest') {
        // Se acomoda: un poco de polvo a sus pies al llegar (después, el descanso y los encuentros de
        // siempre). Sin sonido ni reacción nuevos: el patio es para descansar.
        step(150, (t) => spawnFx(v, 'ground.dustPuff', a.x, a.y + 1, t));
        return done('rest');
      }
      if (poi.activity === 'ball') return ballScript(v, now, sc, slot);
      if (poi.activity === 'flowers') {
        // (v1.8) Llega al lado de la mata mirándola (anticipación), la investiga (el pasto de la mata
        // se mueve con un roce suave) y después la "huele" contenta: pet, o celebrate si la especie
        // no lo tiene. Las flores siguen con su idle todo el tiempo: no se tocan.
        const f = (nav.map.flowers || [])[slot.flower];
        if (!f) return null;
        faceToward(v, f.x);
        step(A + 350, (t) => { spawnFx(v, 'foliage.grassMovement', f.x, f.y + 2, t); cue(sc, 'foliageRustle', t, f.x, f.y); });
        step(2600, (t) => { faceToward(v, f.x); act(v, 'pet', 1, t); });
        fin(4300);
        return done('flowers');
      }
      if (poi.activity === 'mat' && slot.mat) {
        // (v1.8) Se acomoda en la manta: el cojín cede y vuelve (su animación de una vez) con un
        // sonido suave de tela, y descansa quieta (idle: `sleep` no sirve despierta).
        const m = slot.mat;
        step(A, (t) => { m.pressAt = t; cue(sc, 'matSettle', t, m.x, m.y); });
        fin(A + 450 + 3000);
        return done('mat');
      }
      return null;
    }

    // Pelota: aparece a sus pies, la mira (preparación) y la patea: en el contacto, polvo y arranca a
    // rodar en línea recta sobre suelo transitable (sin pasar por obstáculos, agua ni otras zonas).
    // Al detenerse rebota con polvo y su sonido, la alcanza caminando, festeja con la reacción final
    // y la pelota se va. Si no hay lugar para el tiro, la estadía queda sin pelota.
    // (v1.7.2) Ni el tiro ni el lugar donde queda pasan cerca de otro punto de interacción (de éste o
    // de otro lugar): ahí puede haber otra mascota. Primero hacia donde mira, del más largo al más corto.
    function ballScript(v, now, sc, slot) {
      const a = v.agent, C = CONFIG.activity, s0 = facingSign(v);
      const otherSpots = pois.flatMap(spotsOf).filter((s) => s !== slot);
      const clearOfSpots = (p, q) => otherSpots.every((s) => segDist(s, p, q) >= C.ballSpotGap);
      let plan = null;
      for (const sg of [s0, -s0]) {
        for (const len of C.ballRoll) {
          const b = { x: a.x + sg * C.footGap, y: a.y + 1 }, t = { x: b.x + sg * len, y: b.y + Math.round(rand(-5, 5)) };
          const beside = { x: t.x - sg * C.ballBeside, y: t.y };
          if ([b, t, beside].every((p) => nav.walkable(p.x, p.y, a.zone)) && nav.segmentClear(a.x, a.y, t.x, t.y, [a.zone])
            && nav.segmentClear(a.x, a.y, beside.x, beside.y, [a.zone]) && clearOfSpots(b, t)) { plan = { b, t, beside, sg }; break; }
        }
        if (plan) break;
      }
      if (!plan) return null;
      const { b, t: T, beside, sg } = plan;
      faceToward(v, b.x);
      Object.assign(sc, { kind: 'ball', ball: null, kickAt: null, roll: null, chase: false, byeAt: null });
      sc.ball = spawnFx(v, 'ball.bouncing', b.x, b.y, now + C.anticipateMs);
      // Preparación: quieta mirando la pelota y, ~800 ms después, la patada (celebrate).
      sc.steps.push({ at: now + 1100, run: (t) => {
        faceToward(v, b.x);
        act(v, 'celebrate', 1, t);
        sc.kickAt = t + C.kickContactMs;
        spawnFx(v, 'ground.dustPuff', b.x, b.y, sc.kickAt);
      } });
      sc.tick = (t) => {
        if (sc.kickAt != null && t >= sc.kickAt) {
          // Contacto: la pelota sale rodando desde el mismo instante que el polvo.
          const k0 = sc.kickAt;
          sc.kickAt = null;
          removeFx(sc.ball);
          sc.ball = spawnFx(v, 'ball.rolling', b.x, b.y, k0, { flip: sg < 0 });
          sc.roll = { start: k0, dur: (Math.hypot(T.x - b.x, T.y - b.y) / C.ballSpeed) * 1000 };
        }
        if (sc.roll) {
          const k = Math.min(1, (t - sc.roll.start) / sc.roll.dur);
          if (sc.ball) { sc.ball.x = b.x + (T.x - b.x) * k; sc.ball.y = b.y + (T.y - b.y) * k; }
          if (k < 1) return;
          sc.roll = null;
          // Rebote al detenerse: pelota, polvo y sonido en el mismo instante.
          removeFx(sc.ball);
          sc.ball = spawnFx(v, 'ball.bouncing', T.x, T.y, t);
          spawnFx(v, 'ground.dustPuff', T.x, T.y, t);
          cue(sc, 'ballBounce', t, T.x, T.y);
          // La alcanza caminando (un tramo recto ya verificado).
          v.agent.path = [{ x: beside.x, y: beside.y, zone: a.zone }];
          v.walking = true;
          v.anim.play('walk');
          sc.chase = true;
          return;
        }
        if (sc.chase && !v.walking) {
          sc.chase = false;
          faceToward(v, T.x);
          act(v, 'celebrate', 1, t);
          finale(v, sc, t);
          sc.byeAt = t + C.ballByeMs;
        }
        if (sc.byeAt && t >= sc.byeAt) {
          sc.byeAt = null;
          removeFx(sc.ball);
          sc.ball = null;
          spawnFx(v, 'ground.dustPuff', T.x, T.y, t);
        }
      };
      return sc;
    }

    // Avanza el guion de una estadía: los pasos vencidos (una vez cada uno), el tick y los sonidos
    // cuyo efecto ya empezó.
    function stepActivity(v, sc, now) {
      while (sc.i < sc.steps.length && now >= sc.steps[sc.i].at) sc.steps[sc.i++].run(now);
      if (sc.tick) sc.tick(now);
      flushCues(v, sc, now);
    }

    // ---- Encuentros ----

    function begin(a, found, now, kind) {
      const { b, spot, path } = found;
      const ta = traitOf(a), tb = traitOf(b);
      kind = kind || pickWeighted(['greet', 'play', 'company'].map((k) => [k, ta.kinds[k] + tb.kinds[k]]));
      const enc = {
        a, b, kind, phase: 'approach', spot, startedAt: now,
        deadline: now + (segLen(path, a.agent) / CONFIG.speed) * 1000 * 1.4 + CONFIG.social.approachExtraMs,
        bPos: { x: b.agent.x, y: b.agent.y }
      };
      encounters.add(enc);
      stats.started++;
      for (const v of [a, b]) { const st = state(v, now); st.encounter = enc; st.mode = 'social'; st.lookAt = null; }
      settle(b, now, 0);
      state(b, now).mode = 'social';
      face(b, a);
      a.agent.path = path;
      a.walking = true;
      a.anim.play('walk');
      return enc;
    }

    function finish(enc, now, completed, reason) {
      if (!encounters.delete(enc)) return;
      pairAt.set(pairKey(enc.a, enc.b), now);
      if (completed) stats.completed++;
      else { stats.cancelled++; stats.cancelReasons[reason] = (stats.cancelReasons[reason] || 0) + 1; }
      [enc.a, enc.b].forEach((v, i) => {
        const st = state(v, now);
        st.encounter = null;
        // Las dos no arrancan a la vez; la que no podía seguir (dormida, arrastrada…) queda como está.
        if (available(v)) settle(v, now, span(CONFIG.idleMs) + i * 900);
        else { v.agent.path = []; v.walking = false; if (v.acting) { v.actToken = null; v.acting = false; } st.mode = 'idle'; }
        const cd = completed ? span(CONFIG.social.cooldownMs) * traitOf(v).socialCooldown : CONFIG.social.cancelCooldownMs;
        st.socialReadyAt = Math.max(st.socialReadyAt, now + cd);
      });
      if (completed) onSocial(enc.a, enc.b, enc.kind);
    }

    function stepEncounter(enc, now, dt) {
      const { a, b } = enc;
      if (!available(a) || !available(b)) return finish(enc, now, false, 'unavailable');
      if (enc.phase === 'approach') {
        if (now > enc.deadline) return finish(enc, now, false, 'timeout');
        if (b.walking || Math.hypot(b.agent.x - enc.bPos.x, b.agent.y - enc.bPos.y) > 1) return finish(enc, now, false, 'moved');
        if (a.walking && a.agent.path.length) { move(a, dt); face(b, a); if (a.agent.path.length) return; }
        a.walking = false;
        if (Math.hypot(a.agent.x - enc.spot.x, a.agent.y - enc.spot.y) > 2) return finish(enc, now, false, 'lost');
        // Llegó: se miran y reaccionan.
        enc.phase = 'meet';
        enc.until = now + span(CONFIG.social.meetMs[enc.kind]);
        a.anim.play(idleName(a));
        face(a, b); face(b, a);
        const anim = KIND_ANIM[enc.kind], icon = KIND_ICON[enc.kind];
        const times = enc.kind === 'play' ? 2 : 1;
        react(a, icon, now);
        react(b, icon, now, enc.kind === 'company' ? 2500 : 400);
        if (anim) { act(a, anim, times, now); enc.bActAt = now + 400; }
        return;
      }
      // meet: B reacciona un poco después que A, así se lee como respuesta.
      if (enc.bActAt && now >= enc.bActAt) { enc.bActAt = null; act(b, KIND_ANIM[enc.kind], enc.kind === 'play' ? 2 : 1, now); }
      const busy = a.acting || b.acting || enc.bActAt;
      if (now >= enc.until && !busy) return finish(enc, now, true);
      if (now >= enc.until + CONFIG.social.meetMaxExtraMs) return finish(enc, now, true);
    }

    // ---- Decisiones ----

    function decide(v, views, now) {
      const st = state(v, now), t = traitOf(v);
      stats.decisions++;
      endActivity(v, st);
      st.visit = null; // terminó su estadía (si estaba visitando un lugar)
      const w = Object.assign({}, t.weights);
      // Descansar, expresarse o visitar dos veces seguidas se ve repetido: baja su chance.
      if (st.last === 'rest' || st.last === 'express' || st.last === 'visit') w[st.last] *= 0.3;
      if (now < st.socialReadyAt || views.length < 2) w.social = 0;
      if (!pois.length) w.visit = 0;
      let mode = pickWeighted(Object.entries(w));
      if (mode === 'social') {
        const found = findPartner(v, views, now);
        if (found) { st.last = 'social'; begin(v, found, now); return; }
        mode = 'wander';
      }
      if (mode === 'visit') {
        const plan = planVisit(v, views, now);
        if (plan) { st.last = 'visit'; startVisit(v, plan, now); return; }
        mode = 'wander'; // ningún lugar alcanzable desde acá: pasea
      }
      st.last = mode;
      if (mode === 'wander') {
        const path = nav.planWander(v.agent, {
          range: CONFIG.wander.range * t.range, linkChance: t.linkChance, linkReach: CONFIG.wander.linkReach, random: rnd
        });
        if (!path.length) { v.nextWalkAt = now + 1000; return; }
        v.agent.path = path;
        v.walking = true;
        st.mode = 'wander';
        v.anim.play('walk');
        return;
      }
      if (mode === 'rest') {
        settle(v, now, span(CONFIG.restMs) * t.restFactor);
        st.mode = 'rest';
        st.lookAt = null;
        react(v, 'dots', now);
        return;
      }
      if (mode === 'express') {
        const opts = t.express.filter(([what]) => what === 'look' || (v.usable && (v.usable.has(what) || v.usable.has('celebrate'))));
        const [what, icon] = pickWeighted(opts.map((o) => [o, o[2]])) || ['look', 'question'];
        settle(v, now);
        st.mode = 'express';
        react(v, icon, now);
        if (what === 'look' || !act(v, what, 1, now)) {
          if (facingOf(v)) { v.flip = !v.flip; st.lookAt = now + rand(900, 1600); }
        }
        return;
      }
      settle(v, now); // idle
    }

    // Avanza a todas las mascotas (una vez por render, con el `now` y `dt` del render).
    function update(views, now, dt) {
      for (const v of views) {
        const st = state(v, now);
        if (v.acting && now > v.actUntil) endAct(v);
        if (st.reaction && now >= st.reaction.until) st.reaction = null;
        if (st.encounter) continue; // las avanza stepEncounter
        if (!available(v)) {
          // (arrastre y celebrate ya pasaron por interrupt; acá llegan dormirse, enfermarse o morir)
          if (v.walking || v.acting || st.visit) settle(v, now);
          st.mode = 'idle';
          continue;
        }
        if (st.visit && st.visit.phase === 'stay' && st.visit.script) stepActivity(v, st.visit.script, now);
        if (v.walking) {
          move(v, dt);
          const go = st.visit && st.visit.phase === 'go' ? st.visit : null;
          if (go && now > go.deadline) { settle(v, now); continue; } // no llegó a tiempo: cancela
          if (!v.agent.path.length) {
            if (go && Math.hypot(v.agent.x - go.spot.x, v.agent.y - go.spot.y) <= 2) arrive(v, now);
            else if (st.visit && st.visit.phase === 'stay') { v.walking = false; v.anim.play(idleName(v)); } // (v1.7) alcanzó la pelota
            else settle(v, now);
          }
          continue;
        }
        if (v.acting) continue;
        if (st.lookAt && now >= st.lookAt) { if (facingOf(v)) v.flip = !v.flip; st.lookAt = null; }
        if (now >= v.nextWalkAt) decide(v, views, now);
      }
      for (const enc of [...encounters]) stepEncounter(enc, now, dt);
    }

    // Corta lo que esté haciendo (arrastre, evolución, panel admin): cancela su encuentro y la
    // deja quieta. La otra del encuentro vuelve a su rutina.
    function interrupt(v, now) {
      const st = state(v, now);
      if (st.encounter) finish(st.encounter, now, false, 'interrupted');
      settle(v, now);
    }

    // La mascota ya no está en la granja (quitada desde el panel admin).
    function forget(v, now) {
      const st = v.behavior;
      if (st && st.encounter) finish(st.encounter, now, false, 'removed');
      if (st) endActivity(v, st);
      if (fx) fx.clear(v.pet.id);
    }

    // Al salir de la granja: nada queda a medias.
    function reset(views, now) {
      for (const enc of [...encounters]) finish(enc, now, false, 'reset');
      for (const v of views) { if (v.acting) endAct(v); if (v.behavior) endActivity(v, v.behavior); if (fx) fx.clear(v.pet.id); }
    }

    // Ícono de reacción visible ahora (o null).
    function reactionOf(v, now) {
      const r = v.behavior && v.behavior.reaction;
      return r && now >= r.start && now < r.until ? r : null;
    }

    // Panel admin / pruebas: que `a` busque ya a otra (o a `b`). Devuelve el encuentro o null.
    function forceSocial(a, views, now, b, kind) {
      if (!available(a) || state(a, now).encounter || a.walking || a.acting) return null;
      const pool = b ? [b] : views;
      const cands = pool.filter((x) => x !== a && available(x) && !state(x, now).encounter && !x.walking && !x.acting);
      for (const c of cands.sort((p, q) => Math.hypot(p.agent.x - a.agent.x, p.agent.y - a.agent.y) - Math.hypot(q.agent.x - a.agent.x, q.agent.y - a.agent.y))) {
        const spot = meetSpot(a, c);
        const path = spot && route(a.agent, spot);
        if (path) return begin(a, { b: c, spot, path }, now, kind);
      }
      return null;
    }

    // Panel admin / pruebas: que `v` vaya ya a un punto de interés (o al que elija). Ignora el
    // largo máximo del camino, no la validez de la ruta. variant (v1.7): 'splash' o 'watch' en el
    // lago. Devuelve el plan o null.
    function forceVisit(v, views, now, poiId, variant) {
      if (!available(v) || state(v, now).encounter) return null;
      settle(v, now);
      const plan = planVisit(v, views, now, poiId, Infinity);
      if (plan) { plan.variant = variant || null; plan.manual = true; startVisit(v, plan, now); } // (v1.7.1) la pidió el jugador
      return plan;
    }

    // ---- Props y microeventos (v1.8) ----

    // Las mantas de la sesión (world/farmProps.js) como un lugar más: 'manta', un punto por manta
    // (su punto de apoyo, el mismo objeto siempre: la ocupación se compara por identidad). Sin
    // mantas, el lugar no existe.
    const MAT_POI = { id: 'manta', name: 'Manta de descanso', zone: 'pradera', activity: 'mat', stayMs: [12000, 20000], spread: true, spots: [] };
    function setMats(mats) {
      MAT_POI.spots = (mats || []).map((m) => m.slot);
      if (MAT_POI.spots.length) { MAT_POI.x = MAT_POI.spots[0].x; MAT_POI.y = MAT_POI.spots[0].y; }
      pois = MAT_POI.spots.length ? basePois.concat([MAT_POI]) : basePois;
    }
    // ¿Alguna mascota va hacia ese punto o está en él? (la granja no quita una manta en uso)
    const slotInUse = (slot, views) => views.some((o) => o.behavior && o.behavior.visit && o.behavior.visit.slot === slot);
    // (v1.11) Ocupación física: alguien descansando encima (estadía en el punto) o dormido cerca. A
    // diferencia de slotInUse, no cuenta a quien sólo va hacia él (esa visita se corta al mover la cama).
    const physicallyOn = (slot, views) => views.some((o) => o.pet && (
      (o.behavior && o.behavior.visit && o.behavior.visit.phase === 'stay' && o.behavior.visit.slot === slot)
      || (o.pet.sleeping && Math.hypot(o.agent.x - slot.x, o.agent.y - slot.y) < CONFIG.visit.spotTaken)));

    // Un microevento ({ kind, x, y }) se nota: algunas de las que están libres y cerca reaccionan.
    // Libre = disponible, quieta, sin encuentro, sin visita y sin animación (no corta nada en curso).
    // Miran hacia el evento con un ícono, a veces se acercan unos pasos, y vuelven a lo suyo.
    // Devuelve cuántas reaccionaron.
    const WONDER_ICON = { wind: 'question', butterfly: 'love', fireflies: 'note' };
    function wonder(views, ev, now) {
      const W = CONFIG.wonder, dist = (v) => Math.hypot(v.agent.x - ev.x, v.agent.y - ev.y);
      wonderStats.notices++;
      const free = views.filter((v) => {
        const st = state(v, now);
        return available(v) && !st.encounter && !st.visit && !v.walking && !v.acting && (st.mode === 'idle' || st.mode === 'rest' || st.mode === 'express')
          && now >= (st.wonderReadyAt || 0) && dist(v) <= W.reach;
      }).sort((p, q) => dist(p) - dist(q));
      let n = 0;
      for (const v of free) {
        if (n >= W.max) break;
        if (rnd() >= W.chance * (traitOf(v).wonder || 1)) continue;
        const st = state(v, now), delay = n * 450;
        settle(v, now, span(W.watchMs) + delay);
        st.mode = 'express';
        st.lookAt = null;
        faceToward(v, ev.x);
        react(v, WONDER_ICON[ev.kind] || 'question', now, delay);
        st.wonderReadyAt = now + W.cooldownMs;
        n++;
        wonderStats.reactions++;
        // Acercarse unos pasos (en línea recta, por suelo libre), sin llegar encima.
        const d = dist(v);
        if (d > W.approachMin && rnd() < W.approach) {
          const k = Math.min(W.approachPx, d - W.approachMin + 8) / d;
          const p = { x: v.agent.x + (ev.x - v.agent.x) * k, y: v.agent.y + (ev.y - v.agent.y) * k * 0.6 };
          if (nav.walkable(p.x, p.y, v.agent.zone) && nav.segmentClear(v.agent.x, v.agent.y, p.x, p.y, [v.agent.zone])) {
            v.agent.path = [{ x: p.x, y: p.y, zone: v.agent.zone }];
            v.walking = true;
            st.mode = 'wander'; // al llegar queda quieta mirando (settle), como al final de un paseo
            v.anim.play('walk');
            wonderStats.approaches++;
          }
        }
      }
      return n;
    }

    return { update, interrupt, forget, reset, reactionOf, forceSocial, forceVisit, planVisit, startVisit, route, setMats, slotInUse, physicallyOn, wonder, encounters, stats };
  }

  window.PetBehavior = { CONFIG, PERSONALITIES, createBrain, idleName };
})();
