// Pantalla de granja: la DigiFarm completa con cámara y hasta tres mascotas paseando por zonas
// transitables (world/farmMap.js + world/farmNav.js), drag & drop y click para el detalle.
// Muestra el estado de un vistazo: popó en el piso y un ícono sobre la cabeza de cada una.
//
// Coordenadas: las mascotas viven en px del mapa (farm.png); la pantalla ve VIEW_SCALE px por
// cada px del mapa, desde la esquina `cam`. Pantalla = (mapa - cam) * VIEW_SCALE.
//
// Cada mascota tiene una "vista" propia (agente de navegación, animador, sprite); el mapa, la
// navegación y la cámara son uno solo para todas. Qué hace cada una por su cuenta (pasear,
// descansar, encontrarse con otra…) lo decide world/petBehavior.js; esta pantalla dibuja, elige,
// arrastra y mueve la cámara. Los efectos del entorno que piden sus actividades (v1.7: agua,
// hojas, pasto, polvo, pelota) viven en world/farmEffects.js y se dibujan acá con las mascotas.
// v1.8: flores y mantas de descanso (world/farmProps.js; una manta por mascota, en lugares al azar
// viables, durante la sesión) y microeventos (world/farmEvents.js: viento, mariposa, luciérnagas).
// v1.16: descubrimientos (world/farmDiscovery.js): la anomalía en espera, su reconstrucción en un juguete y la
// canasta como lugar donde se guardan (click: su panel; soltar un juguete encima: se guarda).
(function () {
  const VIEW_SCALE = 2;      // mapa a ×2: píxeles parejos y la mascota en proporción al mundo
  const SPRITE_HEIGHT = 128; // sheets viejos (DS, walkA/walkB): alto objetivo del walk en pantalla
  const DRAG_THRESHOLD = 4;
  const BALL_DEPTH = 4; // la pelota, delante de quien está pegado a ella (ver render)
  const TOUCH_PAD = 8; // margen extra (px del mapa) para agarrar un juguete con el dedo
  // (v1.11) Levantar una mascota: elevación sólo visual (la posición lógica no cambia), sombra en el
  // suelo y un rebote corto al aterrizar.
  const LIFT_PX = 11;   // px del mapa (×VIEW_SCALE en pantalla); dentro de 8–14
  const LIFT_RATE = 9;  // 1/s: la transición dura ~120 ms
  const LAND_MS = 300;  // duración del rebote de aterrizaje
  // Especies que vuelan (FRAME_MAP.flies, ej. Seraphimon y MagnaAngemon): al desplazarse se elevan
  // FLY_PX px del mapa y se mecen ±FLY_BOB_PX con un período de FLY_BOB_MS; al parar, bajan. Sólo visual.
  const FLY_PX = 9;
  const FLY_BOB_PX = 2;
  const FLY_BOB_MS = 1400;
  const FLY_RATE = 5;   // 1/s: sube o baja en ~0,4 s
  const BED_RETURN_MS = 220; // (v1.11) una cama que no puede quedar en el destino vuelve en esta transición
  const MOVING_FPS = 30;     // render mientras algo se mueve o anima (en reposo, los 8fps del motor)
  const EFFECTS_FPS = 15;    // sólo efectos (6-12 fps cada uno): alcanza sin forzar 30
  const PAUSE_MS = window.PetBehavior.CONFIG.idleMs;
  // Sheets viejos (DS): una animación se muestra en la granja sólo si es del tamaño del walk.
  const MAP_SIZE_TOLERANCE = 1.3;
  // Cámara: con "seguir" activo centra a la mascota seleccionada (un poco por encima de los pies).
  const CAMERA = { follow: 5, headOffset: 28 };
  // Cámara automática ("idle cam"): sin tocar nada un rato, la cámara va sola a lo que está pasando
  // (un encuentro, una que camina o hace una animación) con un seguimiento más lento, de documental.
  // Cualquier click, arrastre o tecla devuelve el control enseguida.
  const IDLE_CAM = {
    delayMs: 15000,   // sin input durante esto → arranca
    ease: 1.4,        // más suave que el seguimiento normal
    minShotMs: 4000,  // mantiene un sujeto al menos esto antes de cambiar a otro más interesante
    maxShotMs: 14000, // y como mucho esto si hay otra cosa pasando
    deadZone: 10,     // px del mapa: no corrige por movimientos chicos del sujeto
    calmSettle: 2,    // px del mapa: hacia una quieta, la toma se da por hecha a esta distancia
    calmBox: 0.6      // una quieta a menos de esto del centro (fracción de media pantalla) no se recentra
  };
  // Dónde aparecen las mascotas nuevas, alrededor del spawn del mapa (px del mapa).
  const SPAWN_OFFSETS = [[0, 0], [-44, 10], [44, 14], [0, 30]];
  const HIT_ALPHA = 40; // un píxel del sprite cuenta para el click si es al menos así de opaco
  const rand = (a, b) => a + Math.random() * (b - a);
  const sfx = (name, opts) => window.audioManager && window.audioManager.play(name, opts); // audio/audioManager.js
  const t = (k, p) => window.I18n.t(k, p); // textos en el idioma actual (i18n.js)
  const SFX_VIEW_MARGIN = 24; // px del mapa: un sonido autónomo se oye si su efecto está en cuadro (o casi)
  // (v1.16) Canasta: margen (px del mapa) alrededor de su dibujo en el que soltar un juguete lo guarda; y hasta
  // dónde se busca lugar para sacar uno (primero cerca, después un poco más lejos).
  const BASKET_DROP_PAD = 6;
  const BASKET_PLACE = [[80, 4], [160, 8]];
  // Nombres de los juguetes (i18n.js): en la canasta y en el aviso ("¡Guilmon descubrió un peluche!").
  const TOY_NAME = { ball: 'farm.toy.ball', plush: 'farm.toy.plush', pinwheel: 'farm.toy.pinwheel', dummy: 'farm.toy.dummy' };
  const TOY_A = { ball: 'farm.toyA.ball', plush: 'farm.toyA.plush', pinwheel: 'farm.toyA.pinwheel', dummy: 'farm.toyA.dummy' };

  const ICON_PX = 2; // íconos pixel de 9x9 a 2px por celda = 18px
  const NOTICE_FONT = '11px ui-monospace, Consolas, monospace';
  const NOTICE_FADE_MS = 300;
  const REACTION_FADE_MS = 200;
  const REACTION_DX = 8; // px de pantalla a la derecha del centro de la cabeza

  function headIcon(s) {
    if (s.dead) return 'tomb';
    if (s.sleeping) return 'zz';
    if (Object.keys(s.calls || {}).length) return 'call';
    if (s.sick) return 'sick';
    return null;
  }

  // Alfa de cada sheet (para elegir con precisión la mascota que está delante al hacer click).
  const alphaCache = new WeakMap();
  function alphaOf(img) {
    if (!alphaCache.has(img)) {
      let alpha = null;
      try {
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, img.width, img.height).data;
        alpha = new Uint8Array(img.width * img.height);
        for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
      } catch { /* sin acceso a píxeles: se usa sólo el rectángulo */ }
      alphaCache.set(img, alpha);
    }
    return alphaCache.get(img);
  }

  const screen = {
    async enter({ engine, farm, GS, world }) {
      this.active = true;
      this.engine = engine; this.farm = farm; this.GS = GS; this.world = world || null;
      this.drag = null; this.pan = null;
      this.nav = this.nav || window.FarmNav.createNav(window.FARM_MAP);
      this.views = this.views || new Map();
      this.effects = this.effects || window.FarmEffects.createEffects();
      window.FarmEffects.load(window.loadImage, window.location.href); // una vez; sin esperar: si falta, no se dibuja
      window.FarmProps.load(window.loadImage, window.location.href);   // (v1.8) flores y mantas, igual
      if (window.FarmToys) window.FarmToys.load(window.loadImage, window.location.href); // (v1.14) juguetes, igual
      this.mats = this.mats || []; // (v1.8) mantas de la sesión: sobreviven a salir y volver a la granja
      this.digiFx = []; // (v1.16) efectos de materializar, guardar y sacar (world/farmDiscovery.js)
      this.brain = this.brain || window.PetBehavior.createBrain(this.nav, {
        fx: this.effects,
        onMove: (v) => this.saveAgent(v.pet, v.agent),
        onSocial: (a, b) => { // una vez por encuentro completo (no por participante)
          for (const v of [a, b]) window.PetCore.socialBonus(v.pet); // se guarda con el autosave
          sfx('social');
        },
        onSfx: (name, e) => this.activitySfx(name, e), // (v1.7.1) una vez por evento de actividad
        onToy: (t) => this.saveToy(t), // (v1.14) la pelota terminó de rodar: su lugar se guarda
        onDiscover: (v, a, now) => this.discover(v, a, now) // (v1.16) empieza la reconstrucción de la anomalía
      });
      // (v1.8) Microeventos: las hojas del viento son efectos; cuando uno se nota, las mascotas libres
      // y cerca pueden reaccionar (brain.wonder).
      this.events = this.events || window.FarmEvents.createEvents({
        fx: this.effects,
        anchors: window.FarmAmbient.FIREFLY_ANCHORS,
        flowers: window.FARM_MAP.flowers || [],
        onNotice: (ev, now) => this.brain.wonder([...this.views.values()].filter((v) => v.anim), ev, now)
      });
      const token = this.token = {};

      const bg = await window.loadImage(new URL(`../assets/${window.FARM_MAP.image}`, window.location.href).href);
      if (this.token !== token) return;
      this.bg = bg;
      window.FarmAmbient.prepare(bg);

      await this.syncViews();
      if (this.token !== token) return;
      if (this.follow == null) this.follow = true;
      this.cam = null; // se centra en el primer render
      this.shot = null; this.idleCamOn = false;
      this.touch();
      this.buildDom();
      engine.requestRender();
    },

    exit() {
      this.active = false; // (v1.10) para mostrar avisos sólo cuando la granja está en pantalla
      this.releaseBedDrag(); // (v1.11) una cama a medio mover vuelve a su lugar y nadie la tiene reservada
      this.releaseToyDrag(); // (v1.14) igual un juguete; y la pelota que rodaba queda donde iba (y se guarda)
      if (window.FarmToys) for (const t of this.toys || []) if (window.FarmToys.settleBall(t)) this.saveToy(t);
      this.token = null; this.fps = null; this.drag = null; this.pan = null;
      if (window.audioManager) window.audioManager.setListener(null); // fuera de la granja, sin cascada
      // (v1.12) sharedId: al volver, una acción compartida que siga en curso se vuelve a tomar (syncShared).
      for (const v of (this.views || new Map()).values()) { v.celebrating = false; v.held = false; v.sharedId = null; }
      if (this.brain) this.brain.reset([...this.views.values()], performance.now());
      if (this.effects) this.effects.clearAll(); // nada queda a medias al volver
      if (this.events) this.events.clear();       // (v1.8) ni microeventos
      for (const b of [this.followBtn, this.addBtn]) if (b) b.remove();
      this.followBtn = this.addBtn = null;
      this.closeBasket(); // (v1.16)
      this.digiFx = [];
      for (const t of this.toys || []) { t.appear = null; if (t.landAt > performance.now()) t.landAt = null; } // nada queda a medio aparecer
    },

    // ---- Vistas (una por mascota) ----

    // Crea las vistas que faltan, quita las de mascotas que ya no están y recarga el sprite
    // de las que cambiaron de especie (evolución, panel admin, nueva partida).
    async syncViews() {
      const ids = new Set(this.farm.pets.map((p) => p.id));
      for (const [id, v] of [...this.views]) {
        if (ids.has(id)) continue;
        this.brain.forget(v, performance.now()); // si estaba en un encuentro, la otra queda libre
        this.views.delete(id);
      }
      if (window.SharedActions) window.SharedActions.prune([...ids]); // (v1.12) ni sus acciones visuales
      const loads = [];
      this.farm.pets.forEach((pet, i) => {
        let v = this.views.get(pet.id);
        if (!v) {
          v = { pet, agent: this.loadAgent(pet, i), walking: false, nextWalkAt: performance.now() + rand(...PAUSE_MS), flip: false, celebrating: false, bobStart: performance.now() };
          this.views.set(pet.id, v);
        }
        v.pet = pet; // nueva partida reemplaza campos pero no el objeto; por las dudas
        if (v.species !== pet.species) loads.push(this.loadSprite(v));
      });
      this.syncMats();
      this.syncToys(); // (v1.14) después de las camas: los juguetes nuevos las esquivan
      this.syncDiscovery(); // (v1.16) y la anomalía, a ambos
      await Promise.all(loads);
    },

    // (v1.8) Una manta por cada Digimon en la granja. Faltan: se agregan en lugares al azar viables
    // (FarmProps.placeMats: suelo libre, lejos de todo y con camino). Sobran: se quita una que nadie
    // esté usando. Las que quedan no se mueven: las posiciones se calculan sólo acá.
    // (v1.11) Las camas son personales: cada mascota guarda la suya en pet.bed (ver FarmProps.assignBeds).
    // ---- Camas desplazables (v1.11) ----
    // Una cama se toca por su cojín (FarmProps.matAt). Sólo se mueven las desocupadas: si alguien
    // descansa en ella o va hacia ella, no se toca. Mientras se arrastra, `moving` la saca de los
    // destinos de todas las mascotas y sus visitas hacia ella se cortan. La posición real sólo cambia
    // al soltarla en un lugar válido (matFits, las mismas reglas que al colocarla); si no, vuelve con
    // una transición corta. Lo que se guarda es pet.bed de su dueña, nada más.
    mapPoint(x, y) { return { x: this.camX + x / VIEW_SCALE, y: this.camY + y / VIEW_SCALE }; },

    bedAtPoint(x, y) {
      const p = this.mapPoint(x, y);
      return window.FarmProps.matAt(this.mats, p.x, p.y, null);
    },

    startBedDrag(m, x, y, now) {
      const views = [...this.views.values()];
      if (m.back || this.brain.physicallyOn(m.slot, views)) return false; // descansando encima o volviendo: no se toca
      for (const v of views) {
        if (v.behavior && v.behavior.visit && v.behavior.visit.slot === m.slot) this.brain.interrupt(v, now);
      }
      m.moving = true;
      m.dx = m.x; m.dy = m.y;
      const p = this.mapPoint(x, y);
      this.bedDrag = { mat: m, offset: { dx: p.x - m.x, dy: p.y - m.y }, start: { x, y }, moved: false };
      return true;
    },

    endBedDrag(now) {
      const bd = this.bedDrag;
      this.bedDrag = null;
      const m = bd.mat;
      if (!bd.moved) { this.clearBedDrag(m); return; } // un click: nada cambia
      const P = window.FarmProps, spawn = window.FARM_MAP.spawn, from = { x: spawn.x, y: spawn.y, zone: spawn.zone, path: [] };
      // Si la suelta cae cerca de un lugar válido (a menos de 32 px), se usa ese: no hace falta acertar al píxel.
      const near = { x: Math.round(m.dx), y: Math.round(m.dy) };
      const target = P.bedDropPoint(m, near, this.mats, { nav: this.nav, map: window.FARM_MAP, reachable: (p) => !!this.brain.route(from, p), avoid: this.toyPoints() });
      const ok = !!target;
      if (ok) {
        m.x = target.x; m.y = target.y;
        m.slot.x = m.x; m.slot.y = m.y + P.MAT.seatDy; // mismo objeto slot: las visitas lo siguen
        this.clearBedDrag(m);
        const pet = this.farm.pets.find((p) => `bed-${p.id}` === m.id);
        if (pet) pet.bed = { x: m.x, y: m.y, color: m.color };
        this.GS.saveFarm(this.farm);
        sfx('matSettle');
      } else {
        m.back = { fromX: m.dx, fromY: m.dy, start: now }; // vuelve a su lugar (updateBeds)
      }
    },

    // Suelta la cama sin guardar nada (al salir de la granja o si el arrastre se corta).
    releaseBedDrag() {
      if (this.bedDrag) { this.clearBedDrag(this.bedDrag.mat); this.bedDrag = null; }
    },

    clearBedDrag(m) {
      m.moving = false; delete m.dx; delete m.dy; delete m.back;
    },

    // Transición de vuelta de una cama que no quedó en un lugar válido.
    updateBeds(now) {
      for (const m of this.mats) {
        if (!m.back) continue;
        const t = Math.min(1, (now - m.back.start) / BED_RETURN_MS), k = 1 - (1 - t) * (1 - t);
        m.dx = m.back.fromX + (m.x - m.back.fromX) * k;
        m.dy = m.back.fromY + (m.y - m.back.fromY) * k;
        if (t >= 1) this.clearBedDrag(m);
      }
    },

    // (v1.11) Elevación de la mascota arrastrada: sube cuando el arrastre ya se movió y baja al soltarla
    // (o al cancelarse: exit() la suelta). Sólo es visual.
    updateLift(dt) {
      for (const v of this.views.values()) {
        const target = this.drag && this.drag.moved && this.drag.view === v ? 1 : 0;
        const cur = v.lift || 0;
        v.lift = Math.abs(target - cur) < 0.01 ? target : cur + (target - cur) * Math.min(1, dt * LIFT_RATE);
        // Vuelo: arriba mientras se desplaza (despierta y sin que la arrastren; el arrastre ya la eleva).
        const flyTarget = this.flies(v) && v.walking && !v.held && !v.pet.sleeping && !v.pet.dead ? 1 : 0;
        const fly = v.fly || 0;
        v.fly = Math.abs(flyTarget - fly) < 0.01 ? flyTarget : fly + (flyTarget - fly) * Math.min(1, dt * FLY_RATE);
      }
    },

    // (v1.11) Aterrizaje: sobre una cama libre, la mascota se acomoda en su punto de descanso y la
    // cama se comprime (sonido matSettle). En cualquier otro lugar, pasto (material predeterminado,
    // hasta que farmMap tenga materiales): hojas y un rebote corto. Un solo evento por arrastre.
    // Material del suelo en un punto del mapa: 'dirt' si cae en una región de tierra (FARM_MAP.materials),
    // si no 'grass'. Punto en polígono (ray casting); las regiones son pocas.
    surfaceAt(x, y) {
      for (const poly of (window.FARM_MAP.materials && window.FARM_MAP.materials.dirt) || []) {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, yi] = poly[i], [xj, yj] = poly[j];
          if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        }
        if (inside) return 'dirt';
      }
      return 'grass';
    },

    landOn(v, now) {
      v.landAt = now;
      const feet = v.agent;
      const others = [...this.views.values()].filter((o) => o !== v);
      const bed = this.mats.find((m) => Math.abs(m.slot.x - feet.x) <= 24 && Math.abs(m.slot.y - feet.y) <= 14
        && !this.brain.slotInUse(m.slot, others));
      if (bed) {
        Object.assign(v.agent, { x: bed.slot.x, y: bed.slot.y, zone: 'pradera', path: [] });
        bed.pressAt = now;
        this.saveAgent(v.pet, v.agent);
        sfx('matSettle');
        return 'bed';
      }
      // Tierra: polvo chico y un thud suave (no una caída). Pasto (lo demás): hojas y roce.
      if (this.surfaceAt(feet.x, feet.y) === 'dirt') {
        if (this.effects) this.effects.spawn('ground.dustPuff', feet.x, feet.y, { at: now });
        sfx('groundLand');
        return 'dirt';
      }
      if (this.effects) this.effects.spawn('foliage.grassMovement', feet.x + 6, feet.y + 6, { at: now });
      sfx('foliageRustle');
      return 'grass';
    },

    // Las que no tienen (partida anterior o mascota nueva) se asignan acá, y las inválidas se reparan.
    // Al quitar una mascota, su cama desaparece con ella.
    syncMats() {
      const P = window.FarmProps, spawn = window.FARM_MAP.spawn, from = { x: spawn.x, y: spawn.y, zone: spawn.zone, path: [] };
      const r = P.assignBeds(this.farm.pets, this.mats, {
        nav: this.nav, map: window.FARM_MAP, reachable: (p) => !!this.brain.route(from, p), avoid: this.toyPoints()
      });
      this.mats = r.mats;
      this.brain.setMats(this.mats);
      if (r.changed && this.GS) this.GS.saveFarm(this.farm);
    },

    // ---- Juguetes (v1.14, world/farmToys.js) ----
    // Una instancia de cada uno, con su lugar guardado en farm.props. Los que faltan (partida anterior) o no son
    // válidos se colocan de nuevo y se guarda. El cerebro los usa como lugares (brain.setToys).
    // (v1.16) La anomalía en espera cuenta como un juguete más: nada se coloca ni se suelta encima.
    anomaly() { return (this.farm && this.farm.discovery && this.farm.discovery.anomaly) || null; },
    toyPoints() { const a = this.anomaly(); return (this.toys || []).map((t) => ({ x: t.x, y: t.y })).concat(a ? [{ x: a.x, y: a.y }] : []); },
    toyContext(withAnomaly = true) {
      const spawn = window.FARM_MAP.spawn, from = { x: spawn.x, y: spawn.y, zone: spawn.zone, path: [] }, a = withAnomaly && this.anomaly();
      return { nav: this.nav, map: window.FARM_MAP, mats: this.mats, toys: a ? this.toys.concat([{ kind: a.kind, x: a.x, y: a.y, anomaly: true }]) : this.toys, reachable: (p) => !!this.brain.route(from, p) };
    },
    syncToys() {
      const T = window.FarmToys;
      if (!T) return;
      const r = T.assignToys(this.farm.props || {}, this.toys, this.toyContext());
      this.toys = r.toys;
      this.brain.setToys(this.toys);
      if (r.changed || JSON.stringify(this.farm.props || {}) !== JSON.stringify(r.props)) { this.farm.props = r.props; if (this.GS) this.GS.saveFarm(this.farm); }
      this.updateBasket();
    },
    saveToy(t) {
      this.farm.props = this.farm.props || {};
      this.farm.props[t.kind] = window.FarmToys.propOf(t.kind, t.x, t.y);
      if (this.GS) this.GS.saveFarm(this.farm);
    },
    // (v1.16) La canasta muestra lo que tiene guardado (vacía, uno, dos o más).
    updateBasket() {
      const b = window.FarmToys && window.FarmToys.byKind(this.toys, 'basket');
      if (b && window.FarmDiscovery) b.stored = window.FarmDiscovery.counts(this.farm.props).stored;
      if (this.basketPanel) this.renderBasket();
    },

    // ---- Descubrimientos (v1.16, world/farmDiscovery.js) ----
    // Cada tick (y al entrar): programa la próxima anomalía, la hace aparecer cuando toca (un lugar al azar donde
    // después cabe su juguete) y se la pasa al cerebro. Una anomalía guardada se revisa una vez por sesión: si su
    // juguete ya no está sin descubrir se descarta; si ya no cabe ahí (el mapa o algo cambió), se reubica.
    syncDiscovery() {
      const D = window.FarmDiscovery, T = window.FarmToys;
      if (!D || !T || !this.toys || !this.brain) return;
      const farm = this.farm, d = D.ensure(farm), key = (a) => (a ? `${a.kind}@${a.x},${a.y}` : null);
      let changed = false;
      if (d.anomaly && this.checkedAnomaly !== key(d.anomaly)) {
        const a = d.anomaly;
        if (D.stateOf(farm.props, a.kind) !== 'undiscovered') { d.anomaly = null; changed = true; }
        else if (!T.toyFits(a.kind, a, this.toyContext(false))) {
          const p = D.placeAnomaly(a.kind, this.toyContext(false));
          d.anomaly = p ? { kind: a.kind, x: p.x, y: p.y } : null;
          if (!p) d.nextAt = d.simMs; // sin lugar ahora: se reintenta en el próximo tick
          changed = true;
        }
        this.checkedAnomaly = key(d.anomaly);
      }
      const before = d.nextAt;
      D.schedule(farm);
      if (d.nextAt !== before) changed = true;
      if (D.due(farm)) {
        const kind = D.pickKind(farm.props), p = kind && D.placeAnomaly(kind, this.toyContext(false));
        if (p) { // (sin lugar: queda vencida y se reintenta en el próximo tick)
          d.anomaly = { kind, x: p.x, y: p.y };
          d.nextAt = null;
          this.checkedAnomaly = key(d.anomaly);
          this.anomalyBorn = { key: key(d.anomaly), at: performance.now() };
          changed = true;
          if (this.engine) this.engine.requestRender();
        }
      }
      const cur = this.brain.anomaly;
      if ((cur && cur.id) !== key(d.anomaly)) this.brain.setAnomaly(d.anomaly ? Object.assign({ id: key(d.anomaly) }, d.anomaly) : null);
      if (changed && this.GS) this.GS.saveFarm(farm);
    },
    // Una mascota terminó de investigar la anomalía (petBehavior → onDiscover): se confirma una sola vez. El
    // juguete queda donde estaba la anomalía (o al lado; sin lugar, en la canasta), aparece con su efecto y se
    // guarda ya, así recargar a mitad del efecto no pierde ni duplica nada. Devuelve cuánto dura (0: no hubo).
    discover(v, a, now) {
      const D = window.FarmDiscovery, T = window.FarmToys, cur = this.anomaly();
      if (!D || !T || !cur || !a || cur.kind !== a.kind || cur.x !== a.x || cur.y !== a.y) return 0;
      const ctx = this.toyContext(false);
      const pos = T.toyFits(cur.kind, cur, ctx) ? { x: cur.x, y: cur.y } : T.fitNear(cur.kind, cur, ctx, 40);
      const r = D.commit(this.farm, cur, pos);
      if (!r) return 0;
      const ms = D.MATERIALIZE.ms, at = r.placed ? { x: r.x, y: r.y } : { x: cur.x, y: cur.y };
      this.brain.setAnomaly(null);
      this.checkedAnomaly = null;
      let toy = null;
      if (r.placed) {
        toy = T.make(r.kind, r.x, r.y);
        toy.appear = { start: now, until: now + ms, reveal: now + ms * D.MATERIALIZE.reveal };
        this.toys.push(toy);
        this.brain.setToys(this.toys);
      }
      this.digiFx.push({ type: 'materialize', kind: r.kind, x: at.x, y: at.y, start: now, ms });
      this.updateBasket();
      if (this.GS) this.GS.saveFarm(this.farm);
      sfx('discover');
      // Cuando el juguete ya se ve: el aviso (sin cortar nada) y, cerca, otras pueden reaccionar (como al soltarlo).
      const pet = v && v.pet, pets = this.farm.pets;
      setTimeout(() => {
        if (!this.active) return;
        const name = pet ? window.Notices.label(pet, pets) : '';
        this.flashNotice(pet ? pet.id : null, { icon: 'star', priority: 6, text: t(r.placed ? 'farm.discovered' : 'farm.discoveredStored', { name, toy: t(TOY_A[r.kind]) }) });
        if (toy && this.toys.includes(toy)) this.brain.toyDropped(toy, [...this.views.values()], performance.now());
      }, ms * D.MATERIALIZE.reveal);
      if (this.engine) this.engine.requestRender();
      return ms;
    },

    // ---- Canasta (v1.16) ----
    // Guardar: el juguete deja de existir en la granja (sin objeto, sin lugar, sin destino para nadie): lo que lo
    // usaba se corta antes (brain.toyGrabbed), la pelota que rodaba queda quieta. Su estado pasa a "stored".
    storeToy(kind, now) {
      const D = window.FarmDiscovery, T = window.FarmToys, t = T && T.byKind(this.toys, kind);
      if (!D || !t || !T.DISCOVERABLE.includes(kind) || t.appear) return false;
      if (this.toyDrag && this.toyDrag.toy === t) this.toyDrag = null;
      this.brain.toyGrabbed(kind, [...this.views.values()], now); // (puede guardar el lugar de la pelota: antes de marcarla)
      const from = { x: t.dx != null ? t.dx : t.x, y: t.dy != null ? t.dy : t.y };
      this.toys = this.toys.filter((o) => o !== t);
      this.brain.setToys(this.toys);
      if (!D.markStored(this.farm.props, kind)) this.farm.props[kind] = { state: 'stored' };
      const b = T.byKind(this.toys, 'basket');
      this.digiFx.push({ type: 'store', kind, x: from.x, y: from.y, to: b ? { x: b.x, y: b.y } : null, start: now, ms: D.STORE.ms });
      if (b) b.landAt = now + D.STORE.ms * 0.8; // la canasta rebota cuando le llega
      this.updateBasket();
      if (this.GS) this.GS.saveFarm(this.farm);
      sfx('toyStore');
      if (this.engine) this.engine.requestRender();
      return true;
    },
    // Sacar: aparece en un lugar válido cerca de la canasta (las mismas reglas que colocar un juguete; si el
    // primero no sirve, el válido más cercano). Sin lugar, queda guardado. { ok, why }.
    placeToy(kind, now) {
      const D = window.FarmDiscovery, T = window.FarmToys;
      if (!D || !T || D.stateOf(this.farm.props, kind) !== 'stored') return { ok: false, why: 'state' };
      const b = T.byKind(this.toys, 'basket'), origin = b ? { x: b.x, y: b.y + 4 } : T.HOME[kind], ctx = this.toyContext(true);
      let p = null;
      for (const [r, st] of BASKET_PLACE) if (!p) p = T.fitNear(kind, origin, ctx, r, st);
      if (!p || !D.markPlaced(this.farm.props, kind, p.x, p.y)) return { ok: false, why: 'room' };
      const ms = D.RETRIEVE.ms, toy = T.make(kind, p.x, p.y);
      toy.appear = { start: now, until: now + ms, reveal: now + ms * D.RETRIEVE.reveal };
      this.toys.push(toy);
      this.brain.setToys(this.toys);
      this.digiFx.push({ type: 'retrieve', kind, x: p.x, y: p.y, from: b ? { x: b.x, y: b.y } : null, start: now, ms });
      this.updateBasket();
      if (this.GS) this.GS.saveFarm(this.farm);
      sfx('toyRetrieve');
      setTimeout(() => { if (this.active && this.toys.includes(toy)) this.brain.toyDropped(toy, [...this.views.values()], performance.now()); }, ms);
      if (this.engine) this.engine.requestRender();
      return { ok: true, x: p.x, y: p.y };
    },
    storeAll(now) { return window.FarmToys.DISCOVERABLE.filter((k) => this.storeToy(k, now)).length; },
    placeAll(now) {
      const D = window.FarmDiscovery, kinds = window.FarmToys.DISCOVERABLE.filter((k) => D.stateOf(this.farm.props, k) === 'stored');
      const r = kinds.map((k) => this.placeToy(k, now));
      return { placed: r.filter((x) => x.ok).length, failed: r.filter((x) => !x.ok).length };
    },
    // ¿El punto (mapa) está sobre la canasta? (su dibujo y un margen)
    overBasket(p) {
      const T = window.FarmToys, b = T && T.byKind(this.toys, 'basket');
      if (!b || !p || b.moving) return false;
      const [l, r, u, d] = T.GRAB.basket, m = BASKET_DROP_PAD;
      return p.x >= b.x - l - m && p.x <= b.x + r + m && p.y >= b.y - u - m && p.y <= b.y + d + m;
    },

    // Panel de la canasta: qué se descubrió, dónde está cada uno y qué se puede hacer. Liviano, sin pausar nada.
    openBasket() {
      if (this.basketPanel) return;
      const el = document.createElement('div');
      el.id = 'basket-panel';
      el.className = 'no-drag';
      el.setAttribute('role', 'dialog');
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      document.body.appendChild(el);
      this.basketPanel = el;
      this.basketMsg = '';
      this.renderBasket();
      sfx('select');
    },
    closeBasket() {
      if (!this.basketPanel) return;
      this.basketPanel.remove();
      this.basketPanel = null;
    },
    renderBasket() {
      const el = this.basketPanel, D = window.FarmDiscovery, T = window.FarmToys;
      if (!el || !D || !T) return;
      const props = this.farm.props, c = D.counts(props);
      el.setAttribute('aria-label', t('farm.basket.title'));
      el.innerHTML = '';
      const mk = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; (parent || el).appendChild(e); return e; };
      const head = mk('div', 'bk-head');
      mk('span', 'bk-title', head, t('farm.basket.title'));
      mk('span', 'bk-count', head, t('farm.basket.count', { n: c.found, total: c.total }));
      const close = mk('button', 'bk-close', head, '×');
      close.title = t('farm.basket.close');
      close.setAttribute('aria-label', t('farm.basket.close'));
      close.onclick = () => this.closeBasket();
      const list = mk('ul', 'bk-list');
      for (const kind of T.DISCOVERABLE) {
        const st = D.stateOf(props, kind), known = st !== 'undiscovered';
        const li = mk('li', 'bk-row' + (known ? '' : ' unknown'), list);
        li.dataset.kind = kind;
        const thumb = mk('span', 'bk-thumb', li);
        if (known) thumb.appendChild(this.toyThumb(kind)); else thumb.innerHTML = window.Icons.svg('question', 14);
        const info = mk('span', 'bk-info', li);
        mk('b', null, info, known ? t(TOY_NAME[kind]) : t('farm.basket.unknown'));
        mk('small', 'bk-state ' + st, info, t(st === 'placed' ? 'farm.basket.placed' : st === 'stored' ? 'farm.basket.stored' : 'farm.basket.undiscovered'));
        const btn = mk('button', 'bk-act', li, st === 'placed' ? t('farm.basket.store') : st === 'stored' ? t('farm.basket.place') : '—');
        btn.disabled = !known || (st === 'placed' && !!(T.byKind(this.toys, kind) || {}).appear);
        btn.dataset.action = st === 'placed' ? 'store' : st === 'stored' ? 'place' : '';
        btn.onclick = () => {
          const now = performance.now();
          if (st === 'placed') { this.basketMsg = ''; this.storeToy(kind, now); }
          else if (st === 'stored') { const r = this.placeToy(kind, now); this.basketMsg = r.ok ? '' : t('farm.basket.noRoom'); }
          this.renderBasket();
        };
      }
      mk('div', 'bk-msg', null, this.basketMsg || '').setAttribute('role', 'status');
      const all = mk('div', 'bk-all');
      const sa = mk('button', null, all, t('farm.basket.storeAll'));
      sa.dataset.action = 'storeAll';
      sa.disabled = !c.placed;
      sa.onclick = () => { this.basketMsg = ''; this.storeAll(performance.now()); this.renderBasket(); };
      const pa = mk('button', null, all, t('farm.basket.placeAll'));
      pa.dataset.action = 'placeAll';
      pa.disabled = !c.stored;
      pa.onclick = () => { const r = this.placeAll(performance.now()); this.basketMsg = r.failed ? t('farm.basket.noRoom') : ''; this.renderBasket(); };
      mk('div', 'bk-hint', null, t(c.found ? 'farm.basket.hint' : 'farm.basket.hintEmpty'));
    },
    // Miniatura de un juguete: su primer frame recortado a lo que dibuja, sin suavizar.
    toyThumb(kind) {
      const T = window.FarmToys, K = T.KINDS[kind], img = T.images[kind], c = document.createElement('canvas'), S = 28;
      c.width = S; c.height = S;
      const g = c.getContext('2d');
      if (!img || !g) return c;
      const [l, r, u, d] = T.GRAB[kind], w = l + r, h = u + d, k = Math.min(1, S / Math.max(w, h));
      g.imageSmoothingEnabled = k < 1;
      const row = K.rows.rest ? K.rows.rest.row : 0;
      g.drawImage(img, K.anchor[0] - l, row * K.cell + K.anchor[1] - u, w, h, Math.round((S - w * k) / 2), Math.round((S - h * k) / 2), w * k, h * k);
      return c;
    },
    toyAtPoint(x, y, pad = 0) { const p = this.mapPoint(x, y); return window.FarmToys ? window.FarmToys.toyAt(this.toys, p.x, p.y, pad) : null; },
    // Arrastre como el de las camas: la posición real sólo cambia al soltarlo en un lugar válido (o el válido más
    // cercano); si no, vuelve. Al empezar a moverlo, lo que lo estaba usando se corta (brain.toyGrabbed).
    startToyDrag(t, x, y) {
      if (t.back || t.appear) return false; // (v1.16) materializándose: todavía no se agarra
      const p = this.mapPoint(x, y);
      this.toyDrag = { toy: t, offset: { dx: p.x - t.x, dy: p.y - t.y }, start: { x, y }, moved: false };
      return true;
    },
    endToyDrag(now) {
      const td = this.toyDrag, t = td.toy;
      this.toyDrag = null;
      if (!td.moved) { // un click: nada cambia (v1.16: en la canasta, abre su panel)
        this.clearToyDrag(t);
        if (t.kind === 'basket') { if (this.basketPanel) this.closeBasket(); else this.openBasket(); }
        return;
      }
      // (v1.16) Soltado sobre la canasta (con el puntero encima, ver onPointerMove): se guarda ahí.
      if (td.over && t.kind !== 'basket' && this.storeToy(t.kind, now)) { this.clearToyDrag(t); return; }
      const target = window.FarmToys.dropPoint(t, { x: t.dx, y: t.dy }, this.toyContext());
      if (target) {
        t.x = target.x; t.y = target.y;
        this.clearToyDrag(t);
        this.saveToy(t);
        this.brain.setToys(this.toys);
        this.landToy(t, now);                                   // (v1.15) mismo aterrizaje que las mascotas
        this.brain.toyDropped(t, [...this.views.values()], now); // (v1.15) cerca, una mascota lo usa, reacciona o lo ignora
      } else t.back = { fromX: t.dx, fromY: t.dy, start: now };
    },
    // (v1.15) Aterrizaje de un juguete, igual que el de una mascota (landOn): sobre tierra, polvo y un thud; sobre
    // pasto, hojas y roce. La pelota y el peluche conservan su sonido. Rebota un instante (FarmToys.LAND, en items()).
    landToy(t, now) {
      t.landAt = now;
      const dirt = this.surfaceAt(t.x, t.y) === 'dirt';
      if (this.effects) {
        if (dirt) this.effects.spawn('ground.dustPuff', t.x, t.y, { at: now });
        else this.effects.spawn('foliage.grassMovement', t.x + 6, t.y + 6, { at: now });
      }
      sfx(t.kind === 'ball' ? 'ballBounce' : t.kind === 'plush' ? 'matSettle' : dirt ? 'groundLand' : 'foliageRustle');
    },
    releaseToyDrag() { if (this.toyDrag) { this.clearToyDrag(this.toyDrag.toy); this.toyDrag = null; } },
    clearToyDrag(t) { t.moving = false; delete t.dx; delete t.dy; delete t.back; },
    updateToysBack(now) {
      for (const t of this.toys || []) {
        if (!t.back) continue;
        const k0 = Math.min(1, (now - t.back.start) / BED_RETURN_MS), k = 1 - (1 - k0) * (1 - k0);
        t.dx = t.back.fromX + (t.x - t.back.fromX) * k; t.dy = t.back.fromY + (t.y - t.back.fromY) * k;
        if (k0 >= 1) this.clearToyDrag(t);
      }
    },

    // (v1.8) Panel admin: un microevento ya, cerca de la mascota elegida (así se ve y puede reaccionar).
    triggerWonder(kind) {
      const now = performance.now(), a = this.activeView().agent, side = Math.random() < 0.5 ? -1 : 1;
      const at = kind === 'butterfly' ? { x: a.x + side * 26, y: a.y - 20 } : kind === 'wind' ? { x: a.x + side * 40, y: a.y - 4 } : { x: a.x + side * 34, y: a.y - 8 };
      const ev = this.events.trigger(kind, now, at);
      this.engine.requestRender();
      return ev;
    },

    // Agente de navegación desde el guardado. Partidas viejas (sin farmX), mascotas nuevas o
    // posiciones que ya no son válidas aparecen en el punto transitable más cercano / el spawn.
    loadAgent(pet, index) {
      const spawn = window.FARM_MAP.spawn;
      let p;
      if (typeof pet.farmX === 'number' && typeof pet.farmY === 'number') {
        p = this.nav.walkable(pet.farmX, pet.farmY, pet.farmZone) ? { x: pet.farmX, y: pet.farmY, zone: pet.farmZone } : this.nav.snap(pet.farmX, pet.farmY);
      } else {
        const [dx, dy] = SPAWN_OFFSETS[index % SPAWN_OFFSETS.length];
        p = this.nav.snap(spawn.x + dx, spawn.y + dy);
      }
      const agent = { x: p.x, y: p.y, zone: p.zone, path: [] };
      this.saveAgent(pet, agent);
      return agent;
    },

    saveAgent(pet, agent) {
      pet.farmX = Math.round(agent.x * 10) / 10;
      pet.farmY = Math.round(agent.y * 10) / 10;
      pet.farmZone = agent.zone;
    },

    async loadSprite(v) {
      const species = v.pet.species;
      const { sheet, frames } = await window.loadSpeciesSprite(species);
      v.sheet = sheet;
      v.frames = frames;
      v.species = species;
      // Remasters a escala 1: el tamaño entre especies ya viene en el sheet (TAMAÑOS en frameMap.js).
      // Sólo los sheets viejos de DS, con sprites de mapa chicos, se agrandan hasta SPRITE_HEIGHT.
      v.scale = frames.walkA ? window.spriteScale(frames, 'walk', SPRITE_HEIGHT) : 1;
      // Sheets viejos (DS): idle/celebrate son los sprites grandes del detalle y walk los del mapa.
      // A la escala del walk, el idle quedaría gigante: en la granja sólo se usan los del mapa.
      const maxH = (name) => Math.max(0, ...(frames[name] || []).map((r) => r.h));
      const walkH = Math.max(maxH('walk'), maxH('walkA'), maxH('walkB')); // walk, o walkA/walkB (sheets DS)
      v.mapOnly = walkH > 0 && maxH('idle') > walkH * MAP_SIZE_TOLERANCE;
      // Animaciones que se pueden mostrar en la granja: todas, o en esos sheets sólo las del tamaño
      // del walk (ej. celebrate: un giro con los sprites de mapa).
      v.usable = new Set(Object.keys(frames).filter((k) => Array.isArray(frames[k]) && frames[k].length
        && (!v.mapOnly || maxH(k) <= walkH * MAP_SIZE_TOLERANCE)));
      const hadBehavior = !!v.behavior;
      v.anim = window.createAnimator(frames, v.walking ? 'walk' : this.idleName(v));
      v.acting = false; v.actToken = null;
      // Cambió de especie (evolución, admin): lo que estaba haciendo usaba el animador anterior.
      if (hadBehavior) this.brain.interrupt(v, performance.now());
    },

    // Animación de "quieta": idle, o el walk detenido en los sheets que sólo tienen sprites de mapa.
    idleName(v) { return window.PetBehavior.idleName(v); },

    activeView() {
      return this.views.get(this.farm.activePetId) || this.views.values().next().value;
    },

    // walkFacing en FRAME_MAP: hacia dónde mira el walk ('left'/'right'); sin él es de frente.
    facing(v) { return v.frames && v.frames.walkFacing; },
    // flies en FRAME_MAP: se desplaza volando (ver FLY_PX).
    flies(v) { return !!(v.frames && v.frames.flies); },

    // ---- Botones de la granja ----

    buildDom() {
      if (this.followBtn) return;
      const mk = (id, icon, onClick) => {
        const b = document.createElement('button');
        b.id = id;
        b.innerHTML = window.Icons.svg(icon, 14);
        b.addEventListener('click', onClick);
        document.body.appendChild(b);
        return b;
      };
      this.followBtn = mk('follow-btn', 'follow', () => this.cycleFollow());
      this.addBtn = mk('add-pet-btn', 'egg', () => this.addPet());
      this.setFollow(this.follow);
      this.updateAddBtn();
    },

    setFollow(on) {
      this.follow = on;
      this.touch();
      if (this.followBtn) this.followBtn.classList.toggle('on', on);
      this.updateFollowBtn();
      this.engine.requestRender();
    },

    updateFollowBtn() {
      const b = this.followBtn;
      if (!b) return;
      b.classList.toggle('auto', !!this.idleCamOn);
      const many = this.farm.pets.length > 1;
      b.title = t(this.idleCamOn ? 'farm.followAuto' : !this.follow ? 'farm.followOff' : many ? 'farm.followMany' : 'farm.followOne');
    },

    // Sin seguir: sigue a la elegida. Siguiendo: pasa a la siguiente mascota (en ciclo) y la elige;
    // con una sola, deja de seguir.
    cycleFollow() {
      const pets = this.farm.pets;
      if (this.follow && pets.length > 1) {
        const i = pets.findIndex((p) => p.id === this.farm.activePetId);
        const next = pets[(i + 1) % pets.length];
        this.GS.setActivePet(next.id, this.farm);
        this.GS.saveFarm(this.farm);
        sfx('select');
        this.flashNotice(next.id, { icon: 'follow', text: t('farm.following', { name: window.Notices.label(next, pets) }), priority: 6 });
        if (window.adminPanel) window.adminPanel.refresh();
        this.setFollow(true);
        return;
      }
      this.setFollow(!this.follow);
    },

    // Cambio de idioma (i18n.js): tooltips de los botones. Los avisos nuevos ya salen en el otro.
    onLangChange() {
      this.updateFollowBtn();
      this.updateAddBtn();
      if (this.basketPanel) this.renderBasket(); // (v1.16)
    },

    updateAddBtn() {
      if (!this.addBtn) return;
      const full = this.farm.pets.length >= this.GS.MAX_PETS;
      this.addBtn.classList.toggle('blocked', full);
      this.addBtn.title = full ? t('farm.full', { max: this.GS.MAX_PETS }) : t('farm.add');
    },

    // (v1.10) Después de una Jogress: la granja ya cambió en el core. Acá sólo se sincronizan las
    // vistas (sale uno, entra el Omnimon), queda elegido y la cámara lo sigue, y se avisa en dos
    // tiempos. Ningún paso de esta animación cambia el resultado.
    async afterJogress(r) {
      const omni = r.omnimon || r.pet; // (v1.15) el despertar devuelve `pet`
      this.GS.setActivePet(omni.id, this.farm);
      await this.syncViews();
      this.updateAddBtn();
      this.setFollow(true);
      if (window.audioManager) window.audioManager.play('evolve');
      if (r.recipe && r.recipe.key) {
        const k = r.recipe.key, name = window.Notices.displayName(r.from);
        this.flashNotice(omni.id, { icon: 'star', text: t(k + '.intro'), priority: 7, anim: 'celebrate' });
        setTimeout(() => this.flashNotice(omni.id, { icon: 'star', text: t(k + '.done', { a: name }), priority: 7, anim: 'celebrate' }), 2800);
        if (window.adminPanel) window.adminPanel.refresh();
        return;
      }
      const [keepSp, goneSp] = r.species;
      const a = window.Notices.displayName(keepSp), b = window.Notices.displayName(goneSp);
      this.flashNotice(omni.id, { icon: 'star', text: t('jogress.intro'), priority: 7, anim: 'celebrate' });
      setTimeout(() => this.flashNotice(omni.id, { icon: 'star', text: t('jogress.done', { a, b }), priority: 7, anim: 'celebrate' }), 2800);
      if (window.adminPanel) window.adminPanel.refresh();
    },

    // Si la granja es lo que se ve ahora (no el detalle ni un diálogo).
    isActive() { return !!this.active; },

    // Nueva mascota: un huevo (máximo MAX_PETS); queda elegida y la cámara va a buscarla.
    async addPet() {
      const pet = this.GS.addPet(this.farm);
      // Respuesta a un click: se muestra aunque haya otro aviso.
      if (!pet) { this.flashNotice(null, { icon: 'egg', text: t('farm.max', { max: this.GS.MAX_PETS }), priority: 6 }); return; }
      this.GS.setActivePet(pet.id, this.farm);
      await this.syncViews();
      this.saveAgent(pet, this.views.get(pet.id).agent);
      this.GS.saveFarm(this.farm);
      this.updateAddBtn();
      this.setFollow(true);
      this.flashNotice(pet.id, { icon: 'egg', text: t('farm.newborn'), priority: 6 });
      if (window.adminPanel) window.adminPanel.refresh();
    },

    // ---- Comportamiento ----

    // Corta lo que esté haciendo (paseo, animación, encuentro) y la deja quieta un rato.
    stopWalking(v, now) {
      this.brain.interrupt(v, now);
    },

    // ---- Cámara automática ----

    // El usuario hizo algo: la cámara automática se apaga y vuelve a contar.
    touch() {
      this.lastInputAt = performance.now();
      if (this.idleCamOn) { this.idleCamOn = false; this.shot = null; this.updateFollowBtn(); }
    },

    // Lo que se puede mirar ahora y cuánto interesa: [{ key, score, x, y }] (px del mapa).
    // Encuentro (las dos en cuadro) > caminar o animarse > de visita > quieta (la elegida un poco más).
    candidates(now) {
      const out = [], inEnc = new Set();
      // (v1.16) Una anomalía que se reconstruye (o un juguete que sale de la canasta) es lo más interesante un rato.
      for (const f of this.digiFx || []) if (f.type === 'materialize' && now < f.start + f.ms + 1500) out.push({ key: `disc:${f.kind}`, score: 3.5, x: f.x, y: f.y });
      for (const enc of this.brain.encounters) {
        inEnc.add(enc.a); inEnc.add(enc.b);
        const A = enc.a.agent, B = enc.b.agent;
        out.push({ key: `enc:${enc.a.pet.id}|${enc.b.pet.id}`, score: enc.phase === 'meet' ? 4 : 3, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 });
      }
      for (const v of this.views.values()) {
        if (!v.anim || inEnc.has(v)) continue;
        const busy = v.walking || v.acting || v.celebrating || !!this.brain.reactionOf(v, now);
        // Quedarse en un punto de interés (v1.6: lago, cima…) se mira más que una quieta cualquiera.
        const visiting = v.behavior && v.behavior.mode === 'visit';
        const score = busy ? 2 : visiting ? 1.5 : (v.pet.id === this.farm.activePetId ? 1 : 0.5);
        out.push({ key: v.pet.id, score, x: v.agent.x, y: v.agent.y });
      }
      return out;
    },

    // Sujeto de la toma: sigue con el actual mientras tenga algo que ver. Cambia si aparece algo
    // más interesante (un encuentro, enseguida; lo demás pasado el mínimo) o si la toma ya duró
    // mucho y hay otra cosa pasando.
    pickShot(now) {
      const cands = this.candidates(now);
      if (!cands.length) return null;
      const cur = this.shot && cands.find((c) => c.key === this.shot.key);
      const age = cur ? now - this.shot.since : Infinity;
      const best = cands.filter((c) => c !== cur).sort((p, q) => q.score - p.score)[0];
      // Sin toma, sólo arranca por algo que pase: con todo en calma la cámara queda donde la dejaron
      // (o sigue a la elegida, si "seguir" está activo).
      if (!cur && (!best || best.score < 2)) { this.shot = null; return null; }
      let next = cur || best;
      if (cur && best) {
        // Con todo en calma no salta de una quieta a otra: sólo cambia por algo que pase.
        if (best.score >= 2 && best.score > cur.score && (age >= IDLE_CAM.minShotMs || best.score >= 3)) next = best;
        else if (best.score >= 2 && cur.score < 2 && age >= IDLE_CAM.minShotMs) next = best;
        else if (best.score >= 2 && age >= IDLE_CAM.maxShotMs) next = best;
      }
      if (!cur || next !== cur) this.shot = { key: next.key, since: now, x: next.x, y: next.y, moving: false };
      this.shot.calm = next.score < 2;
      // Zona muerta: el punto de la toma sólo se corre cuando el sujeto se aleja un poco.
      const s = this.shot, d = Math.hypot(next.x - s.x, next.y - s.y);
      if (d > IDLE_CAM.deadZone) {
        const k = (d - IDLE_CAM.deadZone) / d;
        s.x += (next.x - s.x) * k; s.y += (next.y - s.y) * k;
      }
      return s;
    },

    // Mueve la cámara hacia la mascota elegida (si sigue) o hacia lo que está pasando (cámara
    // automática) y la mantiene dentro del mapa.
    updateCamera(width, height, dt, now) {
      const map = window.FARM_MAP, a = this.activeView().agent;
      const viewW = width / VIEW_SCALE, viewH = height / VIEW_SCALE;
      if (!this.idleCamOn && !this.drag && !this.pan && now - this.lastInputAt >= IDLE_CAM.delayMs) {
        this.idleCamOn = true;
        this.updateFollowBtn();
      }
      const shot = this.idleCamOn ? this.pickShot(now) : null;
      const focus = shot || a;
      const target = { x: focus.x - viewW / 2, y: focus.y - CAMERA.headOffset - viewH / 2 };
      const tx = Math.max(0, Math.min(map.width - viewW, target.x)), ty = Math.max(0, Math.min(map.height - viewH, target.y));
      const held = this.drag && this.drag.moved && this.drag.view === this.activeView();
      let chase = this.follow && !held;
      if (shot) {
        // Una quieta que ya se ve bien (en el centro de la pantalla) no necesita recentrarse: la
        // cámara queda quieta y el motor vuelve a sus 8 fps. Si arranca a moverse, llega hasta el final.
        const off = this.cam ? Math.max(Math.abs(tx - this.cam.x) / (viewW / 2), Math.abs(ty - this.cam.y) / (viewH / 2)) : 1;
        if (!shot.calm || off > IDLE_CAM.calmBox) shot.moving = true;
        chase = shot.moving;
      }
      if (!this.cam) this.cam = Object.assign({}, target);
      else if (chase) {
        const k = Math.min(1, dt * (shot ? IDLE_CAM.ease : CAMERA.follow));
        this.cam.x += (target.x - this.cam.x) * k;
        this.cam.y += (target.y - this.cam.y) * k;
      }
      this.cam.x = Math.max(0, Math.min(map.width - viewW, this.cam.x));
      this.cam.y = Math.max(0, Math.min(map.height - viewH, this.cam.y));
      // ¿La cámara todavía se está acomodando? (para pedir más fps)
      // Hacia una quieta alcanza con llegar cerca (no hace falta seguir a 30 fps los últimos píxeles).
      const settling = chase && Math.hypot(tx - this.cam.x, ty - this.cam.y) > (shot && shot.calm ? IDLE_CAM.calmSettle : 0.25);
      if (shot && shot.calm && !settling) shot.moving = false;
      return settling;
    },

    toScreen(x, y) {
      return { x: (x - this.camX) * VIEW_SCALE, y: (y - this.camY) * VIEW_SCALE };
    },

    // ---- Avisos ----

    // Un solo aviso a la vez en toda la granja: el más importante de la tanda, sobre la cabeza
    // de la mascota que lo produjo (con su nombre si hay más de una). Las animaciones (celebrate
    // al evolucionar) sí las hace cada mascota por su cuenta. Ver ui/notices.js.
    async onStateChange(byPet) {
      byPet = byPet || {};
      const pets = this.farm.pets;
      const best = window.Notices.pickAcross(byPet, pets, this.farm.activePetId);
      if (best) {
        const text = best.notice.text(best.pet);
        this.flashNotice(best.pet.id, Object.assign({}, best.notice, { text: pets.length > 1 ? `${window.Notices.label(best.pet, pets)}: ${text}` : text }));
      }
      if (!this.views) return;
      await this.syncViews();
      this.updateAddBtn();
      for (const pet of pets) {
        const n = window.Notices.pick(byPet[pet.id]);
        const v = this.views.get(pet.id);
        if (n && n.anim && v) this.celebrate(v, n.anim, n.icon);
      }
    },

    flashNotice(petId, n) {
      const now = performance.now();
      if (!window.Notices.canReplace(this.notice, n, now)) return;
      this.notice = Object.assign({}, n, { petId, start: now, until: now + window.Notices.DURATION_MS });
      this.engine.requestRender();
    },

    // (v1.7.1) Sonido de una actividad (chapuzón, rebote, vegetación), pedido por el comportamiento
    // una sola vez cuando su efecto empieza a verse. Lo que la mascota hace sola suena más bajo y sólo
    // si pasa en cuadro; lo pedido desde el panel suena siempre. Silencio, volumen, pausa y ventana
    // oculta los resuelve el audio. Devuelve si sonó.
    activitySfx(name, e) {
      if (!e.manual && !this.inView(e.x, e.y, SFX_VIEW_MARGIN)) return false;
      return !!sfx(name, { auto: !e.manual });
    },

    // ¿(x, y) del mapa está dentro de lo que muestra la cámara (más un margen)?
    inView(x, y, margin) {
      const vw = this.viewW, vh = this.viewH;
      if (vw == null || this.camX == null) return false;
      const m = margin || 0;
      return x >= this.camX - m && x <= this.camX + vw + m && y >= this.camY - m && y <= this.camY + vh + m;
    },

    // Reproduce una animación de la especie dos veces, quieta, y vuelve a idle. (v1.12) Como acción
    // compartida (core/sharedActions.js): si el jugador abre el panel, sigue ahí desde donde iba.
    celebrate(v, name, icon) {
      const s = v.pet;
      if (!v.anim || !v.frames || s.dead || s.sleeping || !window.SharedActions) return;
      window.SharedActions.start(s, 'notice', [{ anim: name, times: 2 }], v.frames, performance.now(), { icon });
      this.engine.requestRender();
    },

    // (v1.12) Acciones compartidas, una vez por render y antes del comportamiento: mientras una mascota
    // tiene una en curso (empezada en el panel o acá) no hace nada propio; al empezar se corta lo que
    // estaba haciendo (paseo, visita, encuentro) y al terminar retoma su rutina.
    syncShared(views, now) {
      const SA = window.SharedActions;
      if (!SA) return;
      const hooks = {
        onStart: (v) => this.brain.interrupt(v, now),
        onEnd: (v) => { if (v.anim) v.anim.play(this.idleName(v)); v.nextWalkAt = now + rand(...PAUSE_MS); }
      };
      for (const v of views) SA.syncView(v, now, hooks);
    },

    // Rectángulo de una acción compartida en curso (o null). Si la granja no puede mostrar esa animación
    // (sheets viejos: sólo los sprites de mapa), usa celebrate o la pose quieta con el mismo reloj y la
    // misma duración, y marca el ícono de la acción para que se entienda qué está haciendo.
    sharedRect(v, now) {
      const SA = window.SharedActions, rec = v.sharedId != null && SA ? SA.current(v.pet, now) : null;
      v.sharedIcon = null;
      if (!rec) return null;
      const anim = SA.progress(rec, now).anim;
      if (v.usable && v.usable.has(anim)) return SA.rectAt(rec, v.frames, now);
      v.sharedIcon = rec.icon || null;
      const fallback = v.usable && v.usable.has('celebrate') ? 'celebrate' : this.idleName(v);
      return SA.rectAt(rec, v.frames, now, fallback);
    },

    drawNotice(ctx, n, cx, headY, width, now) {
      const age = now - n.start, left = n.until - now;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, age / 150, left / NOTICE_FADE_MS));
      ctx.font = NOTICE_FONT;
      const iconSize = window.Icons.SIZE * ICON_PX;
      const w = Math.ceil(6 + iconSize + 5 + ctx.measureText(n.text).width + 8), h = iconSize + 8;
      const x = Math.round(Math.max(4, Math.min(width - w - 4, cx - w / 2)));
      const y = Math.round(Math.max(36, headY - h - 8)); // debajo de los botones de arriba
      const tail = Math.max(x + 8, Math.min(x + w - 8, cx));
      ctx.fillStyle = '#101b2bea';
      ctx.strokeStyle = '#8bd4d6';
      ctx.beginPath();
      ctx.roundRect(x + 0.5, y + 0.5, w, h, 6);
      ctx.moveTo(tail - 5, y + h + 0.5); ctx.lineTo(tail, y + h + 6); ctx.lineTo(tail + 5, y + h + 0.5);
      ctx.fill(); ctx.stroke();
      window.Icons.draw(ctx, n.icon, x + 6, y + 4, ICON_PX);
      ctx.fillStyle = '#e8fbfb';
      ctx.textBaseline = 'middle';
      ctx.fillText(n.text, x + 6 + iconSize + 5, y + h / 2 + 1);
      ctx.restore();
    },

    // (v1.16) Un juguete arrastrado sobre la canasta: anillo cian que respira en su base y una flecha encima
    // (soltar acá lo guarda).
    drawBasketTarget(ctx, now) {
      const T = window.FarmToys, b = T && T.byKind(this.toys, 'basket');
      if (!b) return;
      const f = this.toScreen(b.x, b.y), k = 0.5 + 0.5 * Math.sin((now / 420) * Math.PI * 2), up = T.GRAB.basket[2] * VIEW_SCALE;
      ctx.save();
      ctx.strokeStyle = '#7ff6ff';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.55 + 0.4 * k;
      ctx.beginPath();
      ctx.ellipse(Math.round(f.x), Math.round(f.y - 1), 26 + 3 * k, 8 + k, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#7ff6ff';
      const ax = Math.round(f.x), ay = Math.round(f.y - up - 10 - 3 * k);
      ctx.fillRect(ax - 2, ay - 8, 4, 6);
      ctx.beginPath(); ctx.moveTo(ax - 6, ay - 2); ctx.lineTo(ax + 6, ay - 2); ctx.lineTo(ax, ay + 4); ctx.closePath(); ctx.fill();
      ctx.restore();
    },

    // Debug (panel admin → "Ver navegación"): zonas, rampas con su recorrido, obstáculos y agentes.
    drawNavDebug(ctx) {
      const map = window.FARM_MAP;
      const path = (pts) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => { const p = this.toScreen(x, y); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
      };
      ctx.save();
      ctx.lineWidth = 1;
      for (const z of Object.values(map.zones)) {
        path(z.poly); ctx.closePath(); ctx.fillStyle = '#00a0ff30'; ctx.fill(); ctx.strokeStyle = '#00a0ff'; ctx.stroke();
      }
      for (const l of map.links) {
        path(l.poly); ctx.closePath(); ctx.fillStyle = '#00ff7840'; ctx.fill(); ctx.strokeStyle = '#00ff78'; ctx.stroke();
        path(l.path); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
      }
      ctx.fillStyle = '#ff000050'; ctx.strokeStyle = '#ff3030';
      for (const o of map.obstacles) {
        if (o.rect) {
          const p = this.toScreen(o.rect[0], o.rect[1]);
          ctx.fillRect(p.x, p.y, o.rect[2] * VIEW_SCALE, o.rect[3] * VIEW_SCALE);
          ctx.strokeRect(p.x + 0.5, p.y + 0.5, o.rect[2] * VIEW_SCALE, o.rect[3] * VIEW_SCALE);
        } else { path(o.poly); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      }
      ctx.font = '10px ui-monospace, Consolas, monospace';
      for (const v of this.views.values()) {
        const a = v.agent;
        if (a.path.length) { path([[a.x, a.y]].concat(a.path.map((p) => [p.x, p.y]))); ctx.strokeStyle = '#ff00ff'; ctx.stroke(); }
        const f = this.toScreen(a.x, a.y);
        ctx.fillStyle = '#ff00ff'; ctx.fillRect(f.x - 2, f.y - 2, 4, 4);
        ctx.fillStyle = '#fff';
        ctx.fillText(`${v.pet.id} ${a.zone} ${Math.round(a.x)},${Math.round(a.y)}`, f.x + 6, f.y + 12);
      }
      ctx.restore();
    },

    // Admin: lleva la mascota elegida a una zona (al punto transitable más cercano a su centro).
    teleport(zone) {
      const z = window.FARM_MAP.zones[zone], v = this.views && this.activeView();
      if (!z || !v) return;
      const xs = z.poly.map((p) => p[0]), ys = z.poly.map((p) => p[1]);
      const p = this.nav.snap((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
      Object.assign(v.agent, { x: p.x, y: p.y, zone: p.zone, path: [] });
      this.saveAgent(v.pet, v.agent);
      this.stopWalking(v, performance.now());
      this.setFollow(true);
    },

    // ---- Interacción ----

    // La mascota visible bajo el punto (pantalla): la de más adelante primero, y sólo si el
    // píxel del sprite no es transparente (la caja de un sprite no tapa a la que está detrás).
    petAt(x, y) {
      const front = [...this.views.values()].filter((v) => v.drawn).sort((a, b) => b.agent.y - a.agent.y);
      for (const v of front) {
        const d = v.drawn;
        if (x < d.x || x >= d.x + d.w || y < d.y || y >= d.y + d.h) continue;
        const alpha = alphaOf(v.sheet);
        if (!alpha) return v;
        let sx = Math.floor((x - d.x) / v.scale);
        const sy = Math.floor((y - d.y) / v.scale);
        if (d.flip) sx = d.rect.w - 1 - sx;
        if (alpha[(d.rect.y + sy) * v.sheet.width + d.rect.x + sx] >= HIT_ALPHA) return v;
      }
      return null;
    },

    // Izquierdo sobre una mascota: arrastrarla o elegirla y abrir su detalle. Izquierdo sobre el
    // fondo o derecho en cualquier lado: mover la cámara (y dejar de seguir).
    onPointerDown(e, { toCanvasXY }) {
      this.touch();
      if (!this.cam) return;
      const { x, y } = toCanvasXY(e);
      const v = e.button === 0 ? this.petAt(x, y) : null;
      if (v) {
        this.closeBasket(); // (v1.16)
        this.stopWalking(v, performance.now()); // el arrastre manda: corta paseo, animación o encuentro
        v.held = true;
        const f = this.toScreen(v.agent.x, v.agent.y);
        this.drag = { view: v, start: { x, y }, offset: { dx: x - f.x, dy: y - f.y }, moved: false };
        return;
      }
      // (v1.14) Después de las mascotas, los juguetes (salvo la canasta, que es decoración).
      const toy = e.button === 0 ? this.toyAtPoint(x, y, e.pointerType === 'touch' ? TOUCH_PAD : 0) : null; // con el dedo, más margen
      if (toy && this.startToyDrag(toy, x, y)) return;
      this.closeBasket(); // (v1.16) tocar otra cosa cierra el panel de la canasta (agarrar un juguete no)
      // (v1.11) Prioridad: mascota (arriba), después cama desocupada, después cámara.
      const m = e.button === 0 ? this.bedAtPoint(x, y) : null;
      if (m && this.startBedDrag(m, x, y, performance.now())) return;
      if (e.button === 0 || e.button === 2) {
        this.pan = { x, y, camX: this.cam.x, camY: this.cam.y, moved: false };
      }
    },

    // Cursor: "grab" sobre lo que se puede agarrar (mascota, juguete, cama libre), "grabbing" mientras se arrastra.
    // Sólo con mouse; en pantallas táctiles no hay hover.
    updateCursor(e, x, y) {
      const c = document.getElementById('game-canvas');
      if (!c) return;
      let cur = '';
      if (this.drag || this.toyDrag || this.bedDrag) cur = 'grabbing';
      else if (this.pan) cur = this.pan.moved ? 'move' : '';
      else if (e && e.pointerType === 'mouse' && e.target === c && this.cam
        && (this.petAt(x, y) || this.toyAtPoint(x, y) || this.bedAtPoint(x, y))) cur = 'grab';
      if (c.style.cursor !== cur) c.style.cursor = cur;
    },
    onPointerMove(e, { toCanvasXY }) {
      if (this.pan || this.drag) this.touch(); // pasar el mouse por encima no cuenta
      const { x, y } = toCanvasXY(e);
      this.updateCursor(e, x, y);
      if (this.pan) {
        if (!this.pan.moved && Math.hypot(x - this.pan.x, y - this.pan.y) > DRAG_THRESHOLD) {
          this.pan.moved = true;
          this.setFollow(false);
        }
        if (this.pan.moved) {
          this.cam.x = this.pan.camX - (x - this.pan.x) / VIEW_SCALE;
          this.cam.y = this.pan.camY - (y - this.pan.y) / VIEW_SCALE;
        }
        return;
      }
      const td = this.toyDrag;
      if (td) { // (v1.14) el juguete sigue al puntero (sólo visual hasta soltarlo)
        if (!td.moved && Math.hypot(x - td.start.x, y - td.start.y) > DRAG_THRESHOLD) {
          td.moved = true;
          this.brain.toyGrabbed(td.toy.kind, [...this.views.values()], performance.now()); // lo que lo usaba se corta
          td.toy.moving = true;
        }
        if (td.moved) {
          td.toy.dx = this.camX + x / VIEW_SCALE - td.offset.dx;
          td.toy.dy = this.camY + y / VIEW_SCALE - td.offset.dy;
          // (v1.16) ¿Con el puntero sobre la canasta? Sólo soltarlo ahí lo guarda (pasar cerca no hace nada).
          td.over = td.toy.kind !== 'basket' && window.FarmToys.DISCOVERABLE.includes(td.toy.kind) && this.overBasket(this.mapPoint(x, y));
        }
        return;
      }
      const bd = this.bedDrag;
      if (bd) { // (v1.11) la cama sigue al puntero (sólo visual hasta soltarla)
        if (!bd.moved && Math.hypot(x - bd.start.x, y - bd.start.y) > DRAG_THRESHOLD) bd.moved = true;
        if (bd.moved) {
          bd.mat.dx = this.camX + x / VIEW_SCALE - bd.offset.dx;
          bd.mat.dy = this.camY + y / VIEW_SCALE - bd.offset.dy;
        }
        return;
      }
      const d = this.drag;
      if (!d) return;
      if (!d.moved && Math.hypot(x - d.start.x, y - d.start.y) > DRAG_THRESHOLD) {
        d.moved = true;
        // (v1.12) La interacción manual manda: arrastrarla corta su acción visual (los beneficios ya
        // se aplicaron). Un click que sólo abre el panel no la corta.
        if (window.SharedActions) window.SharedActions.cancel(d.view.pet.id);
      }
      if (d.moved) {
        // Mientras se arrastra, los pies siguen al puntero aunque pase por lugares no transitables.
        d.view.agent.x = this.camX + (x - d.offset.dx) / VIEW_SCALE;
        d.view.agent.y = this.camY + (y - d.offset.dy) / VIEW_SCALE;
      }
    },

    onPointerUp() {
      const c = document.getElementById('game-canvas');
      if (c) c.style.cursor = ''; // el próximo movimiento del mouse lo recalcula
      if (this.pan) { this.pan = null; return; }
      if (this.toyDrag) { this.endToyDrag(performance.now()); return; } // (v1.14)
      if (this.bedDrag) { this.endBedDrag(performance.now()); return; }
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      const v = d.view;
      v.held = false;
      if (d.moved) {
        // Soltada sobre agua, roca, cabaña…: queda en el punto transitable más cercano.
        const p = this.nav.snap(v.agent.x, v.agent.y);
        Object.assign(v.agent, { x: p.x, y: p.y, zone: p.zone, path: [] });
        this.saveAgent(v.pet, v.agent);
        this.landOn(v, performance.now()); // (v1.11) aterrizaje: cama, pasto o rebote (un solo evento)
        this.GS.saveFarm(this.farm);
        v.nextWalkAt = performance.now() + rand(...PAUSE_MS);
      } else {
        // Click: la elige y abre su detalle.
        this.GS.setActivePet(v.pet.id, this.farm);
        sfx('select');
        this.engine.setScreen('detail');
      }
    },

    onKeyDown(e) {
      this.touch();
      if (this.basketPanel && e.code === 'Escape') { this.closeBasket(); return; } // (v1.16)
      if (this.basketPanel && this.basketPanel.contains(document.activeElement)) return; // Enter en un botón del panel
      if (e.code === 'Enter') this.engine.setScreen('detail');
    },

    // ---- Dibujo ----

    // Actualiza la animación y calcula dónde se dibuja una mascota (pantalla).
    layout(v, now) {
      const s = v.pet;
      const active = !s.dead && !s.sleeping;
      // Dormida: usa "sleep" si la especie lo tiene (si no, queda quieta con el ícono zz).
      const sleepAnim = s.sleeping && !s.dead && !v.mapOnly && v.anim.has('sleep');
      if (sleepAnim && v.anim.currentName !== 'sleep') v.anim.play('sleep');
      if (!s.sleeping && v.anim.currentName === 'sleep') v.anim.play(this.idleName(v));
      // Con sprites de mapa, quieta = primer frame del walk (sin pasos en el lugar); sí anima
      // caminando o haciendo una animación de una vez (reacción, celebrate).
      if ((active && (!v.mapOnly || v.walking || v.acting || v.celebrating)) || sleepAnim) v.anim.update(now);
      // (v1.12) Una acción compartida en curso se dibuja desde su reloj (la misma que ve el panel).
      const rect = this.sharedRect(v, now) || v.anim.currentRect();
      if (!rect) return null;
      // El rebote sólo para sprites viejos de frente; los que tienen walkFacing ya traen el movimiento.
      // Los huevos tampoco: su idle ya es un bamboleo.
      const bob = active && !this.facing(v) && !window.PetCore.isEgg(s) ? Math.sin(((now - v.bobStart) / 1000) * Math.PI) * 3 : 0;
      const feet = this.toScreen(v.agent.x, v.agent.y);
      const w = rect.w * v.scale, h = rect.h * v.scale;
      // Altura sobre el suelo: la del arrastre o la del vuelo, la mayor (las dos usan la sombra de abajo).
      const fly = v.fly ? v.fly * (FLY_PX + Math.sin(((now - v.bobStart) / FLY_BOB_MS) * 2 * Math.PI) * FLY_BOB_PX) : 0;
      const lift = Math.round(Math.max((v.lift || 0) * LIFT_PX, fly) * VIEW_SCALE);
      const land = v.landAt != null && now - v.landAt < LAND_MS ? Math.sin(((now - v.landAt) / LAND_MS) * Math.PI) * 3 : 0;
      return { rect, feet, w, h, lift, x: Math.round(feet.x - w / 2), y: Math.round(feet.y - h + bob - lift + land), flip: !!v.flip };
    },

    // Capa de sprites (dos canvas del tamaño del principal, creados una vez y reusados): se
    // dibujan ahí, se multiplican por la luz y se restaura su alfa con la copia.
    spriteLayer(ctx, width, height) {
      const W = ctx.canvas.width, H = ctx.canvas.height;
      if (!this.layers) this.layers = [document.createElement('canvas'), document.createElement('canvas')];
      for (const c of this.layers) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const g = this.layers[0].getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.setTransform(W / width, 0, 0, H / height, 0, 0); // mismo dpr que el principal
      g.imageSmoothingEnabled = false;
      return g;
    },

    flushSpriteLayer(ctx, light) {
      const [layer, copy] = this.layers, W = layer.width, H = layer.height;
      const g = layer.getContext('2d'), c = copy.getContext('2d');
      c.clearRect(0, 0, W, H);
      c.drawImage(layer, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `rgb(${light.mul.join(',')})`;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(copy, 0, 0);
      g.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
    },

    render(ctx, { width, height, now }) {
      if (!this.bg || !this.views || !this.views.size) return;
      const dt = Math.min(0.1, (now - (this.lastRender || now)) / 1000);
      this.lastRender = now;
      const views = [...this.views.values()].filter((v) => v.anim);
      this.updateLift(dt);
      this.updateBeds(now);
      this.updateToysBack(now); // (v1.14)
      this.syncShared(views, now); // (v1.12) antes del comportamiento: una acción en curso manda
      this.brain.update(views, now, dt);
      this.effects.prune(now);
      const camMoving = this.updateCamera(width, height, dt, now);
      // Cámara alineada a píxeles de pantalla para que el fondo no tiemble.
      this.camX = Math.round(this.cam.x * VIEW_SCALE) / VIEW_SCALE;
      this.camY = Math.round(this.cam.y * VIEW_SCALE) / VIEW_SCALE;
      this.viewW = width / VIEW_SCALE; this.viewH = height / VIEW_SCALE; // px del mapa a la vista
      const light = this.world ? this.world.light() : null;
      // (v1.8) Microeventos: con la cámara ya ubicada, para que aparezcan donde se está mirando.
      this.events.update(now, { night: light ? light.night : 0, view: { camX: this.camX, camY: this.camY, w: this.viewW, h: this.viewH }, pets: views.map((v) => v.agent) });
      // Sólo informa la posición: el volumen del agua lo ajusta el audio por su cuenta.
      if (window.audioManager) window.audioManager.setListener(this.camX + width / VIEW_SCALE / 2, this.camY + height / VIEW_SCALE / 2);
      const pressing = this.mats.some((m) => now - m.pressAt < 600); // (v1.8) la manta cediendo
      const toysBusy = window.FarmToys && window.FarmToys.busy(this.toys, now); // (v1.14) pelota rodando, golpe, arrastre
      // (v1.16) Descubrimientos: una reconstrucción o la canasta a medio guardar piden fluidez; la anomalía, sólo efectos.
      const D = window.FarmDiscovery, anomaly = this.anomaly();
      if (D) this.digiFx = D.pruneFx(this.digiFx, now);
      const discBusy = D && (D.fxBusy(this.digiFx, now) || (this.toyDrag && this.toyDrag.over));
      // Fuera de cuadro, la anomalía no pide frames (en reposo quedan los del motor).
      const anomalySeen = anomaly && anomaly.x > this.camX - 20 && anomaly.x < this.camX + this.viewW + 20 && anomaly.y > this.camY - 10 && anomaly.y < this.camY + this.viewH + 30;
      this.fps = views.some((v) => v.walking || v.acting || v.celebrating || v.fly) || camMoving || toysBusy || discBusy ? MOVING_FPS
        : this.effects.list.length || this.events.list.length || pressing || anomalySeen ? EFFECTS_FPS : null;
      // Capas (v1.6): el mundo se tiñe con la luz del momento; las señales para el jugador (marca de
      // la elegida, popó, íconos, avisos) y las luces (ventanas, luciérnagas) van sin teñir.
      //   fondo + agua/bandera → mariposas → tinte → ventanas → suelo → mascotas (teñidas aparte)
      //   → luciérnagas → debug → íconos y avisos
      const A = window.FarmAmbient, view = { camX: this.camX, camY: this.camY, scale: VIEW_SCALE, width, height };
      ctx.drawImage(this.bg, this.camX, this.camY, width / VIEW_SCALE, height / VIEW_SCALE, 0, 0, width, height);
      A.draw(ctx, now, view);
      A.drawButterflies(ctx, now, view, light);
      const tinted = A.tint(ctx, width, height, light);
      A.drawWindows(ctx, view, light);

      // Profundidad: se dibuja de atrás (pies más arriba) hacia adelante.
      const sorted = views.slice().sort((a, b) => a.agent.y - b.agent.y);
      for (const v of sorted) v.drawn = this.layout(v, now);
      const size = window.Icons.SIZE * ICON_PX;
      const many = this.farm.pets.length > 1;

      // Suelo: marca de la mascota elegida y popó de cada una.
      for (const v of sorted) {
        const d = v.drawn;
        if (!d) continue;
        if (d.lift > 0.5) { // (v1.11) sombra en el suelo mientras está levantada: más tenue y chica a más altura
          const k = Math.min(1, d.lift / (LIFT_PX * VIEW_SCALE));
          ctx.save();
          ctx.globalAlpha = 0.45 * (1 - 0.35 * k);
          ctx.fillStyle = '#0b1220';
          ctx.beginPath();
          ctx.ellipse(d.feet.x, d.feet.y - 1, 15 + 4 * (1 - k), 5 + 2 * (1 - k), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        if (many && v.pet.id === this.farm.activePetId) {
          ctx.save();
          ctx.strokeStyle = '#8bd4d6';
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(d.feet.x, d.feet.y - 1, 22, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        for (let i = 0; i < v.pet.poop; i++) {
          const px = Math.round(d.feet.x + d.w / 2 + 5 + (i % 2) * 22), py = Math.round(d.feet.y - size - Math.floor(i / 2) * 22);
          window.Icons.draw(ctx, 'poop', px, py, ICON_PX);
        }
      }
      // Sprites. Con luz teñida se dibujan en una capa aparte que se tiñe igual que el mundo, así una
      // mascota delante de una ventana encendida no queda pintada por la luz.
      // Efectos (v1.7) en la misma capa (se tiñen como el mundo): los 'ground' debajo de todas las
      // mascotas; el resto intercalados por su y con las mascotas, sin cambiar el orden entre ellas.
      const sctx = tinted ? this.spriteLayer(ctx, width, height) : ctx;
      // (v1.8) Mantas: planas, debajo de todo lo demás. Flores: por su base, como un objeto más.
      const FX = window.FarmEffects, P = window.FarmProps, fxItems = this.effects.visible(now);
      P.drawMats(sctx, this.mats, now, view);
      for (const it of fxItems) if (it.e.layer === 'ground') FX.draw(sctx, it, view);
      const items = sorted.map((v) => ({ y: v.agent.y, v }));
      for (const it of fxItems) if (it.e.layer !== 'ground') items.push({ y: it.e.y, fx: it });
      for (const it of P.flowerItems(window.FARM_MAP.flowers || [], now, view, (x, y, t) => this.events.gustAt(x, y, t))) items.push({ y: it.y, prop: it });
      // (v1.14) Juguetes: por su base, delante o detrás de las mascotas; el molinillo gira más rápido con el viento.
      // La pelota se dibuja un poco "adelante": quien la patea se para justo detrás (y + 1) y un sprite grande la
      // tapaba. Un juguete que se está arrastrando, encima de todo (que no se pierda detrás de una mascota).
      if (window.FarmToys) for (const it of window.FarmToys.items(this.toys, now, view, (x, y, t) => this.events.gustAt(x, y, t))) {
        const t = it.toy, y = t && t.moving ? Infinity : it.y + (t && t.kind === 'ball' ? BALL_DEPTH : 0);
        items.push({ y, prop: it });
      }
      // (v1.16) La anomalía (pulsa más rápido mientras la investigan) y los efectos de descubrir, guardar y sacar.
      if (D) {
        if (anomaly) {
          const key = `${anomaly.kind}@${anomaly.x},${anomaly.y}`, born = this.anomalyBorn && this.anomalyBorn.key === key ? this.anomalyBorn.at : null;
          const focus = views.some((v) => v.behavior && v.behavior.visit && v.behavior.visit.poi === this.brain.anomalyPoi && v.behavior.visit.phase === 'stay');
          const it = D.anomalyItem({ x: anomaly.x, y: anomaly.y, bornAt: born }, now, view, { focus });
          if (it) items.push({ y: it.y, prop: it });
        }
        for (const it of D.fxItems(this.digiFx, now, view)) items.push({ y: it.y, prop: it });
      }
      items.sort((p, q) => p.y - q.y || (p.v ? 0 : 1) - (q.v ? 0 : 1)); // estable: mascotas en su orden
      for (const it of items) {
        if (it.prop) { it.prop.draw(sctx); continue; }
        if (it.fx) { FX.draw(sctx, it.fx, view); continue; }
        const v = it.v, d = v.drawn;
        if (!d) continue;
        sctx.save();
        if (v.pet.dead) { sctx.filter = 'grayscale(1)'; sctx.globalAlpha = 0.6; }
        if (d.flip) { sctx.translate(d.x * 2 + d.w, 0); sctx.scale(-1, 1); }
        sctx.drawImage(v.sheet, d.rect.x, d.rect.y, d.rect.w, d.rect.h, d.x, d.y, d.w, d.h);
        sctx.restore();
      }
      if (tinted) this.flushSpriteLayer(ctx, light);
      if (this.toyDrag && this.toyDrag.over) this.drawBasketTarget(ctx, now); // (v1.16) sin teñir: se lee de noche
      A.drawFireflies(ctx, now, view, light);
      this.events.draw(ctx, now, view, light); // (v1.8) mariposa curiosa (vuela por encima) y luciérnagas
      if (window.farmDebug) this.drawNavDebug(ctx);
      // Encima de todo: íconos de cabeza y el aviso (que reemplaza un rato al ícono de su mascota).
      const notice = this.notice && now < this.notice.until ? this.notice : null;
      if (!notice) this.notice = null;
      for (const v of sorted) {
        const d = v.drawn;
        if (!d || (notice && notice.petId === v.pet.id)) continue;
        const icon = headIcon(v.pet);
        if (icon) { window.Icons.draw(ctx, icon, Math.round(d.feet.x - size / 2), d.y - 6 - size, ICON_PX); continue; }
        // (v1.12) Acción compartida que la granja no puede animar: su ícono, en el lugar de la reacción.
        if (v.sharedIcon) { window.Icons.draw(ctx, v.sharedIcon, Math.round(d.feet.x + REACTION_DX), d.y - 2 - size, ICON_PX); continue; }
        // Reacción (saludo, juego, descanso…): sólo si no hay nada de cuidados que mostrar, a un
        // costado de la cabeza y con un fundido corto, para no competir con los avisos.
        const r = this.brain.reactionOf(v, now);
        if (r) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, (now - r.start) / REACTION_FADE_MS, (r.until - now) / REACTION_FADE_MS));
          window.Icons.draw(ctx, r.icon, Math.round(d.feet.x + REACTION_DX), d.y - 2 - size, ICON_PX);
          ctx.restore();
        }
      }
      if (notice) {
        const v = this.views.get(notice.petId);
        const d = v ? v.drawn : null;
        if (d) this.drawNotice(ctx, notice, d.feet.x, d.y, width, now);
        else this.drawNotice(ctx, notice, width / 2, 60, width, now); // aviso general (ej. granja llena)
      }
    }
  };

  window.farmScreen = screen;
})();
