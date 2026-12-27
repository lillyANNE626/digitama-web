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
// v1.17: la pantalla muestra un lugar a la vez (this.map): la granja (FARM_MAP, residencial: camas, juguetes, canasta,
// descubrimientos) o el destino que se visita (DATA_FOREST_MAP, exploración: sólo la mascota de visita). Las
// terminales digitales (world/worldTerminals.js) se materializan en la granja con cada hito, abren el panel de viaje y
// en el destino la de vuelta lleva a casa. Las posiciones de casa (pet.farmX/Y, camas, juguetes) nunca se pisan con
// las del destino: la de la visita vive en farm.horizons.away (core/horizons.js).
// v1.19 (Free Spirits): dónde está cada mascota (horizons.away; sin registro, en casa) y el lugar que muestra la cámara
// (this.viewLoc) son cosas distintas: mirar otro lugar no mueve a nadie. La cámara de seguimiento muestra el lugar de la
// elegida (track) y la sigue si viaja; la automática visita a veces otro lugar ocupado. Al dejar un lugar, lo vivo de él
// (cerebro, vistas, juguetes, atracciones) queda guardado tal cual (stashLocation) y se retoma al volver; lo que pasa
// mientras tanto lo lleva world/excursions.js (fuera de cámara). Viajar (el jugador o ellas solas) es caminar a la
// terminal o al sendero, tocarla e irse con un efecto digital (leave → brain.forceGate → onGate → goNow).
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
  const CAMERA = { follow: 5, headOffset: 28, coreLift: 34 }; // coreLift (v1.22): en el Núcleo, para que el panel no la tape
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
  // (v1.20.1) Fuera de cámara: cada cuánto se avanza un lugar ocupado que no se mira, en pasos de stepMs, con un tope por
  // pasada (una pausa larga no se recupera de golpe).
  // gridMs: lo que se gasta por pasada en armar las grillas de rutas de un lugar nunca recorrido (mientras, espera).
  const OFFSCREEN = { everyMs: 250, stepMs: 100, maxCatchMs: 1000, gridMs: 4 };
  const OFF_SWAP = ['locId', 'locMap', 'nav', 'brain', 'events', 'views', 'mats', 'toys', 'attractions', 'checkedAnomaly', 'anomalyBorn', 'terms', 'digiFx', 'offscreen'];
  const SFX_VIEW_MARGIN = 24; // px del mapa: un sonido autónomo se oye si su efecto está en cuadro (o casi)
  // (v1.16) Canasta: margen (px del mapa) alrededor de su dibujo en el que soltar un juguete lo guarda; y hasta
  // dónde se busca lugar para sacar uno (primero cerca, después un poco más lejos).
  const BASKET_DROP_PAD = 6;
  const BASKET_PLACE = [[80, 4], [160, 8]];
  // Nombres de los juguetes (i18n.js): en la canasta y en el aviso ("¡Guilmon descubrió un peluche!").
  // (v1.18) Más los del Bosque de Datos: los juguetes y los adornos (world/farmToys.js).
  const TOY_KEYS = ['ball', 'plush', 'pinwheel', 'dummy', 'rubberDuck', 'bubbleMachine', 'xylophone', 'mushroomCushion', 'wildMushrooms', 'dataCrystals', 'forestLantern', 'windChimes'];
  const TOY_NAME = Object.fromEntries(TOY_KEYS.map((k) => [k, `farm.toy.${k}`]));
  const TOY_A = Object.fromEntries(TOY_KEYS.map((k) => [k, `farm.toyA.${k}`]));
  // (v1.17) Lugares que esta pantalla sabe mostrar, por id. Casa: la granja. (v1.18) Un destino puede tener varias
  // secciones (map.area + map.section): el Bosque de Datos, el claro y la ribera (farm.horizons.travel.section).
  // (v1.20) Y la Granja Pradera (frontier_farm): la segunda granja residencial.
  const LOCATIONS = () => ({ home: window.FARM_MAP, frontier_farm: window.MEADOW_FARM_MAP, data_forest: window.DATA_FOREST_MAP, data_forest_river: window.DATA_FOREST_RIVER_MAP, digital_nexus: window.DIGITAL_NEXUS_MAP }); // (v1.22) el Nexo Digital
  const nexusCore = () => window.EvolutionCore || null; // (v1.22) world/evolutionCore.js
  const FARM_IDS = ['home', 'frontier_farm']; // (v1.20) los lugares residenciales
  const TRAIL_PAD = 6; // px del mapa alrededor del sendero que también cuentan para el click
  // Viaje: transición digital (fundido de bloques), la cámara a la terminal que aparece y sus nombres.
  const TRAVEL_FX = { outMs: 650, inMs: 650, cell: 16 };
  const TERMINAL_SHOT_MS = 6000; // la cámara mira la terminal que se materializa (cualquier input la devuelve)
  // (v1.19) Irse o llegar en pantalla: la mascota se desarma (o se arma) en bloques digitales en esto.
  const WARP = { ms: 700, cell: 3 };
  const GATE_FAILS = 2; // (v1.19) intentos de llegar a la salida antes de irse desde donde está (nunca queda trabada)
  const GATE_STALL_MS = 6000; // (v1.19) yendo a una salida sin moverse tanto tiempo: trabada; cuenta como que no llegó
  // (v1.19) La cámara automática también visita otros lugares ocupados: no antes de minMs en este, ni más seguido que
  // cooldownMs; cada checkMs lo considera (con esta chance; un lugar con algo nuevo, siempre).
  const IDLE_PLACES = { minMs: 25000, cooldownMs: 60000, checkMs: 5000, chance: 0.35, hotMs: 90000 };
  const AREA_NAME = { home: 'farm.travel.area.home', data_forest: 'farm.travel.area.data_forest', frontier_farm: 'farm.travel.area.frontier_farm', special: 'farm.travel.area.special', digital_nexus: 'farm.travel.area.digital_nexus' };
  const TRAVEL_WHY = { missing: 'farm.travel.why.missing', dead: 'farm.travel.why.dead', egg: 'farm.travel.why.egg', sleeping: 'farm.travel.why.sleeping', away: 'farm.travel.why.away', elsewhere: 'farm.travel.why.elsewhere' };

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
    async enter(args) {
      const { engine, farm, GS, world } = args;
      this.args = args;
      this.active = true;
      this.ready = false; // (v1.17) hasta terminar de entrar: una terminal nueva espera (la cámara recién se acomoda)
      this.engine = engine; this.farm = farm; this.GS = GS; this.world = world || null;
      this.drag = null; this.pan = null;
      // (v1.17) El lugar que corresponde ahora. Si cambió, todo lo del lugar anterior (navegación, cerebro, vistas,
      // camas, juguetes, microeventos) se arma para este (v1.19: o se retoma como quedó, si ya se lo miró).
      const loc = this.wantedLocation();
      if (this.locId !== loc) this.resetLocation(loc);
      this.viewLoc = loc;
      this.departing = this.departing || new Map(); // (v1.19) las que caminan a una salida: petId → { gate, opts, id }
      this.gateFails = this.gateFails || {};
      this.ghosts = [];                               // (v1.19) las que se desarman al irse (ya no están en el lugar)
      this.placeSince = performance.now();
      this.nav = this.nav || window.FarmNav.createNav(this.map);
      this.views = this.views || new Map();
      this.effects = this.effects || window.FarmEffects.createEffects();
      window.FarmEffects.load(window.loadImage, window.location.href); // una vez; sin esperar: si falta, no se dibuja
      window.FarmProps.load(window.loadImage, window.location.href);   // (v1.8) flores y mantas, igual
      if (window.FarmToys) window.FarmToys.load(window.loadImage, window.location.href); // (v1.14) juguetes, igual
      if (window.ForestAttractions) window.ForestAttractions.load(window.loadImage, window.location.href); // (v1.18) igual
      if (!this.attractions) this.attractions = window.ForestAttractions ? window.ForestAttractions.instances(this.map) : [];
      this.mats = this.mats || []; // (v1.8) mantas de la sesión: sobreviven a salir y volver a la granja
      this.digiFx = []; // (v1.16) efectos de materializar, guardar y sacar (world/farmDiscovery.js)
      this.brain = this.brain || this.makeBrain();
      // (v1.8) Microeventos: las hojas del viento son efectos; cuando uno se nota, las mascotas libres
      // y cerca pueden reaccionar (brain.wonder).
      this.events = this.events || window.FarmEvents.createEvents({
        fx: this.effects,
        anchors: this.isMainFarm() ? window.FarmAmbient.FIREFLY_ANCHORS : (this.map.fireflies || []),
        flowers: this.map.flowers || [],
        onNotice: (ev, now) => this.brain.wonder([...this.views.values()].filter((v) => v.anim), ev, now)
      });
      const token = this.token = {};

      if (window.WorldTerminals) window.WorldTerminals.load(window.loadImage, window.location.href); // (v1.17) sin esperar
      if (window.audioManager && window.audioManager.setPlace) window.audioManager.setPlace(this.isMainFarm() ? null : (this.map.ambient || { water: [] })); // (v1.18; v1.20 la Pradera, su agua)
      if (window.NexusAmbience) window.NexusAmbience.load(this.map, window.loadImage, window.location.href, () => engine.requestRender()); // (v1.22)
      if (window.MapIdle) window.MapIdle.load(this.map, window.loadImage, window.location.href); // (v1.22.3)
      const bg = await window.loadImage(new URL(`../assets/${this.map.image}`, window.location.href).href);
      if (this.token !== token) return;
      this.bg = bg;
      if (this.isMainFarm()) window.FarmAmbient.prepare(bg); // bandera, cascadas y ventanas: sólo existen en la DigiFarm
      else this.loadFlag(); // (v1.20) la bandera de la Granja Pradera (map.flag), sin esperar

      await this.syncViews();
      if (this.token !== token) return;
      this.reconcile(); this.unstashed = false; // (v1.19) lo que cambió mientras no se miraba (fuera de cámara)
      if (this.follow == null) this.follow = true;
      this.cam = null; // se centra en el primer render
      this.shot = null; this.idleCamOn = false;
      this.touch();
      this.buildDom();
      this.ready = true;
      this.syncTerminals(performance.now()); // (v1.17) ahora sí: si hay una terminal nueva, se materializa a la vista
      engine.requestRender();
    },

    // El cerebro de un lugar (world/petBehavior.js). (v1.20.1) Lo usa también la simulación fuera de cámara (cada lugar
    // ocupado tiene el suyo): sus efectos y sonidos sólo salen en el lugar que se mira (fxProxy, this.offscreen).
    makeBrain(extra) {
      return window.PetBehavior.createBrain(this.nav, Object.assign({
        fx: this.fxProxy(),
        onMove: (v) => this.saveAgent(v.pet, v.agent),
        onSocial: (a, b) => { // una vez por encuentro completo (no por participante)
          if (this.offscreen) return; // (v1.20.1) fuera de cámara: sin sonido ni bonus (sólo sigue la vida; nada se gana)
          for (const v of [a, b]) window.PetCore.socialBonus(v.pet); // se guarda con el autosave
          sfx('social');
        },
        onSfx: (name, e) => this.activitySfx(name, e), // (v1.7.1) una vez por evento de actividad
        onToy: (t) => this.saveToy(t), // (v1.14) la pelota terminó de rodar: su lugar se guarda
        // (v1.19.1) Fue a jugar con un juguete que le soltaste: vínculo (con su pausa: PetCore.playBond). Si sube de
        // nivel, el aviso de siempre. Se guarda con el autosave.
        onDropPlay: (v) => {
          const r = window.PetCore.playBond(v.pet);
          if (r.events.length) this.onStateChange({ [v.pet.id]: r.events });
          return r.pts;
        },
        onDiscover: (v, a, now) => this.discover(v, a, now), // (v1.16) empieza la reconstrucción de la anomalía
        // (v1.18) Juguetes del bosque: una burbuja que revienta, las campanitas con el viento (sonido, si se ven).
        onToyEvent: (ev) => this.toyEvent(ev),
        gust: (x, y, t) => (this.events ? this.events.gustAt(x, y, t) : false),
        // (v1.18) Atracciones del bosque: despertar el monumento (si no está en su pausa), si se puede ahora, y la noche.
        onAttraction: (kind, v, at) => this.wakeAttraction(kind, at, v),
        attractionReady: (kind) => this.attractionReady(kind),
        onGate: (v, gate, at) => this.onGate(v, gate, at), // (v1.19) llegó a la salida y la tocó: se va
        night: () => { const l = this.world ? this.world.light() : null; return l ? l.night : 0; },
        // (v1.20.1) La memoria de la sesión (lugares recientes, atracciones hechas, parejas), la misma en todos los lugares.
        memory: this.brainMemory || (this.brainMemory = { pets: new Map(), pairs: new Map() })
      }, extra));
    },
    // Efectos del entorno para un cerebro: los de la granja, salvo mientras se simula un lugar que no se mira (ahí no
    // aparece nada: se verían en el lugar equivocado). Quitar o limpiar siempre pasa (no hace daño).
    fxProxy() {
      const E = () => this.effects;
      return {
        spawn: (...a) => (this.offscreen || !E() ? null : E().spawn(...a)),
        remove: (...a) => (E() ? E().remove(...a) : undefined),
        clear: (...a) => (E() ? E().clear(...a) : undefined)
      };
    },

    exit() {
      this.active = false; this.ready = false; // (v1.10) para mostrar avisos sólo cuando la granja está en pantalla
      if (this.drag) this.dropHeld(); // (v1.19) una mascota en brazos queda donde la soltaron (un lugar válido)
      if (nexusCore()) { nexusCore().cancel(); nexusCore().setHover(false); } // (v1.22) el núcleo queda libre
      // (v1.19) Su lugar, guardado como está: al volver se nota qué movió world/excursions.js mientras tanto (reconcile).
      for (const v of (this.views || new Map()).values()) if (this.farm) this.saveAgent(v.pet, v.agent);
      this.releaseBedDrag(); // (v1.11) una cama a medio mover vuelve a su lugar y nadie la tiene reservada
      this.releaseToyDrag(); // (v1.14) igual un juguete; y la pelota que rodaba queda donde iba (y se guarda)
      if (window.FarmToys) for (const t of this.toys || []) if (window.FarmToys.settleBall(t)) this.saveToy(t);
      this.token = null; this.fps = null; this.drag = null; this.pan = null;
      if (window.audioManager) window.audioManager.setListener(null); // fuera de la granja, sin cascada
      // (v1.12) sharedId: al volver, una acción compartida que siga en curso se vuelve a tomar (syncShared).
      for (const v of (this.views || new Map()).values()) { v.celebrating = false; v.held = false; v.sharedId = null; }
      // (v1.19) Al cambiar de lugar con la cámara, lo que hacían sigue como estaba (stashLocation); al salir de la granja
      // (el detalle), como siempre, nada queda a medias.
      if (this.brain && !this.stashing) this.brain.reset([...this.views.values()], performance.now());
      this.stashing = false;
      if (this.effects) this.effects.clearAll(); // nada queda a medias al volver
      if (this.events) this.events.clear();       // (v1.8) ni microeventos
      this.ghosts = [];
      for (const b of [this.followBtn, this.addBtn]) if (b) b.remove();
      this.followBtn = this.addBtn = null;
      this.closeBasket(); // (v1.16)
      this.closeTerminal(); // (v1.17)
      if (this.homeBtn) { this.homeBtn.remove(); this.homeBtn = null; }
      if (this.trailBtn) { this.trailBtn.remove(); this.trailBtn = null; } // (v1.18)
      for (const k of ['farmBtn', 'moveBtn']) if (this[k]) { this[k].remove(); this[k] = null; } // (v1.20)
      this.termShow = null; this.focusShot = null;
      this.digiFx = [];
      for (const t of this.toys || []) { t.appear = null; if (t.landAt > performance.now()) t.landAt = null; } // nada queda a medio aparecer
    },

    // ---- Vistas (una por mascota) ----

    // Crea las vistas que faltan, quita las de mascotas que ya no están y recarga el sprite
    // de las que cambiaron de especie (evolución, panel admin, nueva partida).
    async syncViews() {
      // (v1.17) El lugar que se mira quedó vacío (la última se fue, murió allá, se quitó): a donde está la elegida.
      if (this.locId && this.locId !== this.wantedLocation()) { if (!this.camWait) await this.relocate({ idle: true }); return; }
      // (v1.19) La elegida cambió (el panel admin, el detalle) y está en otro lugar: la cámara de seguimiento va.
      if (this.locId && this.seenActive !== this.farm.activePetId) {
        this.seenActive = this.farm.activePetId;
        if (this.follow && this.locOf(this.farm.activePetId) !== this.locId && this.track(this.farm.activePetId)) return;
      }
      const present = this.presentPets();
      const ids = new Set(present.map((p) => p.id));
      for (const [id, v] of [...this.views]) {
        if (ids.has(id)) continue;
        this.brain.forget(v, performance.now()); // si estaba en un encuentro, la otra queda libre
        this.views.delete(id);
      }
      if (window.SharedActions) window.SharedActions.prune(this.farm.pets.map((p) => p.id)); // (v1.12) ni sus acciones visuales
      const loads = [];
      present.forEach((pet, i) => {
        let v = this.views.get(pet.id);
        if (!v) {
          v = { pet, agent: this.loadAgent(pet, i), walking: false, nextWalkAt: performance.now() + rand(...PAUSE_MS), flip: false, celebrating: false, bobStart: performance.now() };
          this.views.set(pet.id, v);
          // (v1.19) Llegó a este lugar mientras se lo mira (de otro lugar, sola o por la cámara que la sigue): se arma.
          if (this.arrivals && this.arrivals.delete(pet.id)) v.warpIn = performance.now();
        }
        v.pet = pet; // nueva partida reemplaza campos pero no el objeto; por las dudas
        if (v.species !== pet.species) loads.push(this.loadSprite(v));
      });
      this.syncMats();
      this.syncToys(); // (v1.14) después de las camas: los juguetes nuevos las esquivan
      this.syncDiscovery(); // (v1.16) y la anomalía, a ambos
      this.syncTerminals(performance.now()); // (v1.17) y las terminales (las nuevas se materializan)
      await Promise.all(loads);
    },

    // ---- Lugares (v1.17) ----
    // El mapa del lugar que se ve. Sin lugar elegido (pruebas que arman la pantalla a mano), la granja.
    get map() { return this.locMap || window.FARM_MAP; },
    isHome() { return (this.map.type || 'residential') === 'residential'; },
    // (v1.20) La granja que se ve: 'home' (la DigiFarm) o 'frontier_farm' (la Granja Pradera); null fuera de las granjas.
    farmId() { return !this.isHome() ? null : this.map.area === 'frontier_farm' ? 'frontier_farm' : 'home'; },
    // La DigiFarm de siempre: su bandera, cascadas y ventanas, sus descubrimientos y la materialización de terminales.
    isMainFarm() { return this.isHome() && this.farmId() === 'home'; },
    // (v1.20) La granja donde vive (core/horizons.js; sin el módulo, la DigiFarm).
    homeOf(pet) { const H = window.Horizons; return H && H.homeOf ? H.homeOf(pet) : 'home'; },
    // (v1.19) Dónde está de verdad una mascota: el id del lugar (LOCATIONS) de su visita, o su granja (v1.20).
    locOf(petId) {
      const H = window.Horizons, t = H && this.farm ? H.awayOf(this.farm, petId) : null;
      if (!t) return this.homeOf(this.farm && this.farm.pets.find((p) => p.id === petId));
      // (v1.18) La sección de la visita; sin su mapa (o sin secciones), el lugar del destino.
      const locs = LOCATIONS(), sec = H.sectionOf(this.farm, petId);
      const id = sec && Object.keys(locs).find((k) => locs[k] && locs[k].area === t.area && locs[k].section === sec);
      return id || (locs[t.area] ? t.area : 'home');
    },
    petsAt(loc) { return this.farm.pets.filter((p) => this.locOf(p.id) === loc); },
    // (v1.20.1) El id del lugar (LOCATIONS) de un área y su sección (sin sección, la primera).
    locFor(area, section) {
      const locs = LOCATIONS();
      return Object.keys(locs).find((k) => locs[k] && locs[k].area === area && (!section || !locs[k].section || locs[k].section === section)) || area;
    },
    // (v1.19) El lugar que se muestra: el que mira la cámara (viewLoc) mientras haya alguien ahí; si no, el de la elegida.
    // (v1.20) Una granja elegida para mirar (observe, el botón de granjas) se muestra aunque esté vacía.
    wantedLocation() {
      const v = this.viewLoc;
      if (v && LOCATIONS()[v] && (this.petsAt(v).length || (this.observe === v && this.canObserve(v)))) return v;
      return this.locOf(this.farm.activePetId);
    },
    // (v1.20) Qué granjas se pueden mirar: la DigiFarm siempre, la Pradera desde que se abre.
    canObserve(loc) { const H = window.Horizons; return FARM_IDS.includes(loc) && !!LOCATIONS()[loc] && (!H || !H.reachable || H.reachable(this.farm, loc)); },
    // Quiénes están en el lugar que se ve (v1.19: los que están ahí de verdad).
    presentPets() { return this.petsAt(this.locId || 'home'); },
    // (v1.19) ¿Está en pantalla (en el lugar que se ve, con su vista)? La mueve la granja; si no, world/excursions.js.
    isLive(petId) { return !!(this.active && this.views && this.views.has(petId) && this.locOf(petId) === this.locId); },
    // Arma lo que depende del lugar (al entrar o al cambiar de lugar). Lo persistente (farm) no se toca. (v1.19) Si ese
    // lugar ya se miró, se retoma como quedó (stashLocation): las actividades siguen; reconcile corrige lo que cambió.
    resetLocation(loc) {
      this.locId = loc;
      this.locMap = LOCATIONS()[loc] || window.FARM_MAP;
      const s = this.stash && this.stash[loc];
      if (s) delete this.stash[loc];
      this.nav = s ? s.nav : null; this.brain = s ? s.brain : null; this.events = s ? s.events : null;
      this.views = s ? s.views : new Map();
      this.mats = s ? s.mats : []; this.toys = s ? s.toys : []; this.digiFx = []; this.terms = []; this.trailHover = null;
      // (v1.18) Las atracciones de este lugar (world/forestAttractions.js): nuevas en cada entrada (v1.19: o las de antes).
      this.attractions = s ? s.attractions : (window.ForestAttractions ? window.ForestAttractions.instances(this.locMap) : []);
      this.checkedAnomaly = s ? s.checkedAnomaly : null; this.anomalyBorn = null;
      this.unstashed = !!s;
      this.cam = null; this.bg = null; this.layers = this.layers || null;
    },
    // (v1.19) La cámara deja este lugar: lo vivo queda guardado como está (nada se corta; no se actualiza ni se dibuja
    // mientras no se lo mira). Los lugares guardados quedan en memoria (la sesión), no en el guardado.
    stashLocation() {
      if (!this.locId || !this.brain || !this.views) return;
      if (this.drag) this.dropHeld();
      for (const v of this.views.values()) this.saveAgent(v.pet, v.agent); // así se nota después si algo la movió
      if (window.FarmToys) for (const t of this.toys || []) if (window.FarmToys.settleBall(t)) this.saveToy(t);
      // Las que iban a salir por una terminal o un sendero, salen (nadie las ve caminar el resto).
      for (const [id, d] of [...this.deps()]) if (this.views.has(id)) { this.deps().delete(id); this.goNow(id, d.gate, Object.assign({}, d.opts, { quiet: true })); }
      this.stash = this.stash || {};
      this.stash[this.locId] = { nav: this.nav, brain: this.brain, events: this.events, views: this.views, mats: this.mats, toys: this.toys, attractions: this.attractions, checkedAnomaly: this.checkedAnomaly };
      this.stashing = true;
    },
    // (v1.19) Al retomar un lugar: la que cambió de lugar mientras tanto (fuera de cámara la movió world/excursions.js:
    // encontró la anomalía, volvió…) queda donde está guardada, quieta, y sigue desde ahí. Las demás, como estaban.
    reconcile() {
      const now = performance.now();
      for (const v of this.views.values()) {
        const s = this.savedPos(v.pet);
        if (!s || !Number.isFinite(s.x) || Math.hypot(s.x - v.agent.x, s.y - v.agent.y) <= 1) continue;
        const p = this.nav.walkable(s.x, s.y, s.zone) ? s : this.nav.snap(s.x, s.y);
        this.brain.interrupt(v, now);
        Object.assign(v.agent, { x: p.x, y: p.y, zone: p.zone, path: [] });
        v.walking = false;
        if (v.anim) v.anim.play(this.idleName(v));
      }
    },
    // ---- Fuera de cámara (v1.20.1, A Living World) ----
    // Los lugares ocupados que no se miran siguen vivos: cada uno con su cerebro (el de su stash, o uno nuevo si nunca se
    // miró), en pasos cortos y a poca frecuencia (OFFSCREEN). Nada se dibuja ni suena ni pide frames (inView y fxProxy
    // con this.offscreen); los encuentros no dan bonus y nadie investiga anomalías (las del bosque las encuentra
    // world/excursions.js, como siempre; la de casa espera a que se la mire): nada se gana dos veces. Las posiciones se
    // guardan como en pantalla (saveAgent); al mirar el lugar, se retoma tal cual (resetLocation con su stash).
    simulateOffscreen(now) {
      if (!this.farm || !this.locId || this.offscreen || this.transition) return;
      if (this.offAt != null && now - this.offAt < OFFSCREEN.everyMs) return;
      this.offAt = now;
      for (const loc of Object.keys(LOCATIONS())) {
        if (loc === this.locId || !LOCATIONS()[loc]) continue;
        const pets = this.petsAt(loc), s = this.stash && this.stash[loc];
        // Ocupado, o recién vaciado (las que se fueron se olvidan una vez: su encuentro, el bote).
        if (pets.length || (s && s.views && s.views.size)) this.runOffscreen(loc, pets, now);
      }
    },
    runOffscreen(loc, pets, now) {
      const keep = {};
      for (const k of OFF_SWAP) keep[k] = this[k];
      this.stash = this.stash || {};
      const s = this.stash[loc] || {};
      try {
        this.locId = loc; this.locMap = LOCATIONS()[loc]; this.offscreen = loc;
        this.nav = s.nav || window.FarmNav.createNav(this.locMap);
        this.views = s.views || new Map();
        this.mats = s.mats || []; this.toys = s.toys || [];
        this.attractions = s.attractions || (window.ForestAttractions ? window.ForestAttractions.instances(this.locMap) : []);
        this.events = s.events || null; this.checkedAnomaly = s.checkedAnomaly || null; this.anomalyBorn = null; this.digiFx = []; this.terms = [];
        this.brain = s.brain || this.makeBrain();
        if (this.brain.anomaly) this.brain.setAnomaly(null);
        // Quiénes están: las que se fueron se olvidan (su encuentro se cierra); las que llegaron, con una vista mínima.
        const ids = new Set(pets.map((p) => p.id));
        for (const [id, v] of [...this.views]) if (!ids.has(id)) { this.brain.forget(v, now); this.views.delete(id); }
        pets.forEach((pet, i) => { const v = this.views.get(pet.id); if (v) v.pet = pet; else this.views.set(pet.id, this.stubView(pet, i, now)); });
        // Un lugar que nunca se miró: sus juguetes y terminales, una vez. Las camas no se colocan fuera de cámara (cuesta:
        // caminos a cada lugar posible); las de un lugar ya mirado siguen en su stash.
        if (!s.brain) { this.brain.setMats(this.mats); this.syncToys(); this.syncTerminals(now); if (this.brain.anomaly) this.brain.setAnomaly(null); }
        this.reconcile(); // lo que movió world/excursions.js mientras tanto
        // Sus grillas de rutas, de a poco: hasta tenerlas, el lugar espera (quietas, como antes de la v1.20.1).
        if (!window.PetBehavior.warmGrids(this.nav, OFFSCREEN.gridMs)) { s.simAt = now; return this.keepStash(loc, s); }
        const views = [...this.views.values()].filter((v) => v.anim);
        let t = Math.max(s.simAt || now - OFFSCREEN.stepMs, now - OFFSCREEN.maxCatchMs);
        while (t + OFFSCREEN.stepMs <= now) {
          t += OFFSCREEN.stepMs;
          this.brain.update(views, t, OFFSCREEN.stepMs / 1000);
          this.updateBoat(views, t);
          for (const v of views) v.anim.update(t);
        }
        s.simAt = t;
        this.keepStash(loc, s);
      } catch (e) {
        console.warn('[farm] fuera de cámara', loc, e);
      } finally {
        for (const k of OFF_SWAP) this[k] = keep[k];
      }
    },
    keepStash(loc, s) {
      Object.assign(s, { nav: this.nav, brain: this.brain, events: this.events, views: this.views, mats: this.mats, toys: this.toys, attractions: this.attractions, checkedAnomaly: this.checkedAnomaly });
      this.stash[loc] = s;
    },
    // Una vista sin sprite para una que está en un lugar que no se mira: los cuadros de FRAME_MAP (sin la imagen) le dan
    // sus animaciones y tiempos al cerebro. Al mirar el lugar, syncViews le carga el sprite (species todavía no está).
    stubView(pet, i, now) {
      const fr = (window.FRAME_MAP && (window.FRAME_MAP[pet.species] || window.FRAME_MAP.tsunomon)) || {};
      const v = { pet, agent: this.loadAgent(pet, i), walking: false, nextWalkAt: now + rand(...PAUSE_MS), flip: false, celebrating: false, bobStart: now, frames: fr, scale: 1 };
      v.usable = new Set(Object.keys(fr).filter((k) => Array.isArray(fr[k]) && fr[k].length));
      v.anim = window.createAnimator(fr, 'idle');
      return v;
    },
    // (v1.19) Cámara de seguimiento: muestra el lugar donde está la mascota (no la mueve) y la sigue. Devuelve si cambió
    // de lugar. how: { idle } (la cámara automática: sigue siendo automática después).
    track(petId, how) {
      const loc = this.locOf(petId);
      this.seenActive = this.farm.activePetId;
      this.observe = null; // (v1.20) seguir a una mascota deja de mirar una granja elegida
      if (loc === this.locId || this.transition) return false;
      this.viewLoc = loc;
      this.runTransition(() => { const f = this.afterTrack; this.afterTrack = null; if (f) f(); }, how);
      return true;
    },
    // (v1.19) La mascota en brazos se suelta donde está (el punto transitable más cercano), sin aterrizaje.
    dropHeld() {
      const v = this.drag && this.drag.view;
      this.drag = null;
      if (!v || !this.nav) return;
      v.held = false;
      const p = this.nav.snap(v.agent.x, v.agent.y);
      Object.assign(v.agent, { x: p.x, y: p.y, zone: p.zone, path: [] });
      this.saveAgent(v.pet, v.agent);
    },
    // ---- Terminales (v1.17, world/worldTerminals.js) ----
    // En casa: las de los destinos ya desbloqueados y materializados (y la que se está materializando). En el destino:
    // la de vuelta. Una recién desbloqueada se materializa una sola vez, con la granja a la vista: se marca como vista
    // al empezar (recargar a mitad del efecto no la repite ni la pierde) y, si hay varias, de a una.
    syncTerminals(now) {
      const H = window.Horizons, W = window.WorldTerminals;
      if (!H || !W || !this.farm || !this.brain) return;
      const defs = this.map.terminals || [];
      if (!this.isHome()) this.terms = defs.map((d) => Object.assign({}, d));
      else {
        // (v1.20) En la Granja Pradera no se materializa nada: la de la DigiFarm siempre, la del bosque si está abierto.
        const h = H.ensure(this.farm), show = this.termShow, main = this.isMainFarm();
        const has = (d) => (main ? h.shown.includes(d.milestone || d.area) : d.area === 'home' || H.unlocked(this.farm, d.area));
        this.terms = defs.filter((d) => has(d) || (show && show.area === d.area))
          .map((d) => Object.assign({}, d, show && show.area === d.area ? { appear: show.appear, bornAt: show.start } : {}));
        if (main && !show && this.active && this.ready && this.bg && !this.offscreen) {
          const next = H.pendingShow(this.farm).find((a) => defs.some((d) => (d.milestone || d.area) === a));
          if (next) this.showTerminal(defs.find((d) => (d.milestone || d.area) === next), now);
        }
      }
      this.brain.setTerminals(W.pois(this.terms.filter((t) => !t.appear), this.nav));
      if (this.brain.setGates) this.brain.setGates(this.gates()); // (v1.19)
    },
    // (v1.19) Las salidas de este lugar para el cerebro: las terminales que llevan a algún lado (las de destinos que
    // todavía no existen, no) y el pie de cada sendero (su `arrive`: ahí llega quien viene por él, ahí se va).
    gates() {
      const H = window.Horizons, W = window.WorldTerminals, out = [];
      const terms = (this.terms || []).filter((tm) => !tm.appear && (tm.area === 'home' || (H && H.playable(tm.area))));
      for (const p of W ? W.pois(terms, this.nav) : []) out.push(Object.assign({}, p, { id: `gate:${p.area}`, name: 'Salida', gate: { kind: 'terminal', area: p.area } }));
      // (v1.22) El centro del Núcleo de Evolución: sólo se va a propósito, como a una salida (world/evolutionCore.js).
      if (this.map.core) { const c = this.map.core.center; out.push({ id: 'gate:core', name: 'Núcleo', x: c.x, y: c.y, zone: c.zone, spots: [{ x: c.x, y: c.y, exact: true, reserved: true }], gate: { kind: 'core' } }); }
      for (const tr of this.isHome() ? [] : this.map.trails || []) {
        const a = tr.arrive;
        if (a && this.nav && this.nav.walkable(a.x, a.y, a.zone)) out.push({ id: `gate:${tr.to}`, name: 'Sendero', x: a.x, y: a.y, zone: a.zone, spots: [{ x: a.x, y: a.y, tx: tr.x }], gate: { kind: 'trail', to: tr.to } });
      }
      return out;
    },
    gateId(gate) { return `gate:${gate.kind === 'trail' ? gate.to : gate.area}`; },
    // La primera vez: anomalía, reconstrucción (efecto 'materialize' grande), sonido, aviso y curiosidad de las que
    // están cerca. El hito ya está guardado; esto es sólo cómo se ve.
    showTerminal(def, now) {
      const H = window.Horizons, W = window.WorldTerminals, D = window.FarmDiscovery, S = W.SHOW;
      if (!H.markShown(this.farm, def.milestone || def.area)) return;
      if (this.GS) this.GS.saveFarm(this.farm);
      const fxAt = now + S.anomalyMs;
      this.termShow = { area: def.area, start: now, fxAt, appear: { start: fxAt, reveal: fxAt + S.fxMs * S.reveal, until: fxAt + S.fxMs } };
      this.focusShot = { key: `term:${def.area}`, x: def.x, y: def.y - 16, until: now + TERMINAL_SHOT_MS, calm: false, moving: true, since: now };
      if (D) this.digiFx.push({ type: 'materialize', kind: 'terminal', x: def.x, y: def.y, start: fxAt, ms: S.fxMs, big: true });
      const views = () => [...this.views.values()].filter((v) => v.anim);
      if (this.brain) this.brain.wonder(views(), { kind: 'terminal', x: def.x, y: def.y }, now);
      const area = def.area, token = this.token;
      setTimeout(() => { if (this.active && this.token === token) sfx('terminal'); }, S.anomalyMs);
      setTimeout(() => {
        if (!this.active || this.token !== token) return;
        const playable = H.playable(area);
        this.flashNotice(null, { icon: 'star', priority: 7, text: t(playable ? 'farm.terminal.appeared' : 'farm.terminal.appearedLocked', { area: t(AREA_NAME[area]) }) });
        if (this.brain) this.brain.wonder(views(), { kind: 'terminal', x: def.x, y: def.y }, performance.now());
      }, S.anomalyMs + S.fxMs * S.reveal);
      setTimeout(() => {
        if (this.termShow && this.termShow.area === area) this.termShow = null;
        if (this.active && this.token === token) this.syncTerminals(performance.now());
      }, S.anomalyMs + S.fxMs + 50);
      this.syncTerminals(now);
      if (this.engine) this.engine.requestRender();
    },
    terminalAtPoint(x, y, pad = 0) {
      const W = window.WorldTerminals, p = this.mapPoint(x, y);
      return W ? W.at((this.terms || []).filter((t) => !t.appear || performance.now() >= t.appear.reveal), p.x, p.y, pad) : null;
    },

    // ---- Panel de viaje (v1.17) ----
    // Terminal de casa: el destino, si se puede ir, quién viaja (la elegida, o otra que pueda) y Viajar / Cancelar.
    // Terminal de un destino sin contenido todavía: lo dice, sin botón de viaje. En el destino: volver a casa.
    openTerminal(term) {
      if (nexusCore()) nexusCore().cancel(); // (v1.22)
      this.closeBasket();
      this.closeTerminal();
      const el = document.createElement('div');
      el.id = 'terminal-panel';
      el.className = 'no-drag';
      el.setAttribute('role', 'dialog');
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      document.body.appendChild(el);
      this.termPanel = el;
      this.termArea = term.area;
      this.movePanel = null; // (v1.20)
      // (v1.19) Propone a la elegida si puede ir (o volver, en la terminal de vuelta); si no, la primera que pueda.
      const can = (p) => !this.whyNot(p, term.area);
      const active = this.farm.pets.find((p) => p.id === this.farm.activePetId);
      this.termPick = active && can(active) ? active.id : ((this.farm.pets.find(can) || {}).id || null);
      this.renderTerminal();
      sfx('select');
    },
    closeTerminal() {
      if (!this.termPanel) return;
      this.termPanel.remove();
      this.termPanel = null;
      this.movePanel = null; // (v1.20) el de mudanza usa el mismo lugar
    },
    renderTerminal() {
      const el = this.termPanel, H = window.Horizons, area = this.termArea;
      if (!el || !H) return;
      el.innerHTML = '';
      const mk = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; (parent || el).appendChild(e); return e; };
      // (v1.20) La de vuelta es la de 'home' afuera; en una granja, 'home' es la terminal a la DigiFarm.
      const home = area === 'home' && !this.isHome(), name = home ? t('farm.travel.home') : t(AREA_NAME[area]);
      el.dataset.area = area;
      el.setAttribute('aria-label', name);
      const head = mk('div', 'tm-head');
      mk('span', 'tm-title', head, name);
      const close = mk('button', 'tm-close', head, '×');
      close.title = t('farm.travel.close');
      close.setAttribute('aria-label', t('farm.travel.close'));
      close.onclick = () => this.closeTerminal();
      const pets = this.farm.pets;
      const actions = (primary, label, enabled) => {
        const row = mk('div', 'tm-actions');
        const cancel = mk('button', 'tm-cancel', row, t('farm.travel.cancel'));
        cancel.dataset.action = 'cancel';
        cancel.onclick = () => this.closeTerminal();
        if (!primary) return;
        const go = mk('button', 'tm-go', row, label);
        go.dataset.action = primary;
        go.disabled = !enabled;
        go.onclick = () => { if (primary === 'travel') this.travelTo(area, this.termPick); else this.returnHome(this.termPick); };
      };
      // (v1.19) Una lista de mascotas: cuál viaja (o vuelve), con por qué no puede y dónde está cada una.
      const who = (list) => {
        const ul = mk('ul', 'tm-pets');
        for (const p of list) {
          const why = this.whyNot(p, area), li = mk('li', null, ul);
          const b = mk('button', 'tm-pet' + (p.id === this.termPick ? ' on' : ''), li);
          b.dataset.pet = p.id;
          b.disabled = !!why;
          b.setAttribute('aria-pressed', String(p.id === this.termPick));
          mk('b', null, b, window.Notices.label(p, pets));
          const goesHome = !why && this.isHome() && this.homeOf(p) === area; // (v1.20) vive allá: vuelve a casa
          mk('small', null, b, why ? t(TRAVEL_WHY[why]) : goesHome ? t('farm.travel.homeHere') : (window.Horizons.stageOf(p) || ''));
          b.onclick = () => { this.termPick = p.id; this.renderTerminal(); };
        }
      };
      if (home) {
        const here = this.presentPets(), pick = here.find((p) => p.id === this.termPick);
        mk('div', 'tm-state ok', null, t('farm.travel.returnState'));
        if (here.length > 1) { mk('div', 'tm-label', null, t('farm.travel.whoBack')); who(here); }
        mk('div', 'tm-text', null, pick ? t('farm.travel.returnText', { name: window.Notices.label(pick, pets), area: t(AREA_NAME[this.homeOf(pick)]) }) : '');
        actions('return', t('farm.travel.return'), !!pick && !this.whyNot(pick, area));
        return;
      }
      if (!H.playable(area) && !(H.isFarm && H.isFarm(area))) { // (v1.20) la DigiFarm (desde la Pradera) siempre se puede
        mk('div', 'tm-state locked', null, t('farm.travel.notYet'));
        mk('div', 'tm-text', null, t('farm.travel.notYetText'));
        actions(null);
        return;
      }
      mk('div', 'tm-state ok', null, t('farm.travel.available'));
      mk('div', 'tm-label', null, t('farm.travel.who'));
      who(this.isHome() ? pets : this.presentPets()); // (v1.22) afuera, sólo las que están acá
      const pick = pets.find((p) => p.id === this.termPick);
      actions('travel', pick && this.homeOf(pick) === area ? t('farm.travel.goHome') : t('farm.travel.go'), !!pick && !this.whyNot(pick, area));
    },
    // (v1.19) Por qué esta mascota no puede usar esta terminal ahora (null: puede). En casa: viajar (no si ya está de
    // visita: 'away'). En la de vuelta: volver (sólo las que están acá).
    // (v1.20) En una granja, la terminal lleva a otro lugar; sólo la usan las que están acá ('elsewhere' si no). Una de
    // visita sólo vuelve a su casa (por la terminal que lleva a su granja); a otro lado, 'away'.
    whyNot(p, area) {
      const H = window.Horizons, here = this.locOf(p.id) === (this.locId || 'home'), t = H.awayOf(this.farm, p.id);
      if (!this.isHome() && area === 'home') return here ? null : 'missing';
      if (!this.isHome()) return !here ? 'elsewhere' : t && t.area === area ? 'away' : H.cannotTravel(p); // (v1.22) entre el bosque y el Nexo: las que están acá
      if (!here) return t ? 'away' : 'elsewhere';
      if (H.isFarm && H.isFarm(area) && this.homeOf(p) === area) return t ? null : 'missing';
      if (t) return 'away';
      return H.cannotTravel(p);
    },

    // ---- Viaje (v1.17; v1.19: caminando) ----
    // Viajar: la mascota elegida va al destino; las demás siguen en su lugar (su vida sigue igual: el timer de PetCore
    // cuida a todas, se vean o no). Nada de la mascota cambia por viajar. (v1.19) Si está en pantalla, camina a la
    // terminal, la toca y se va (leave); la cámara de seguimiento va con ella. Viajar no pasa por cambiar de cámara.
    // (v1.20) A la granja donde vive: vuelve a casa (returnHome).
    travelTo(area, petId) {
      const H = window.Horizons, pet = this.farm.pets.find((p) => p.id === petId);
      if (!H || this.transition || !pet || this.whyNot(pet, area)) return false;
      if (this.isHome() && H.isFarm && H.isFarm(area) && this.homeOf(pet) === area) return this.returnHome(petId);
      if (!(H.reachable ? H.reachable(this.farm, area) : H.playable(area) && H.unlocked(this.farm, area))) return false;
      this.closeTerminal();
      this.select(petId);
      return this.leave(petId, { kind: 'terminal', area }, { manual: true });
    },
    // Volver: la que está de visita (la elegida, o la que se indique) vuelve a casa y aparece junto a la terminal por la
    // que se fue (un lugar de casa, no del destino); si ahí no hay lugar, donde estaba antes de irse. (v1.19) Camina a la
    // terminal de vuelta (desde la ribera, primero al sendero: va a casa, homeward, y sigue sola).
    returnHome(petId) {
      const H = window.Horizons;
      if (!H || this.transition) return false;
      const id = petId || (H.awayOf(this.farm, this.farm.activePetId) ? this.farm.activePetId : (this.presentPets().find((p) => H.awayOf(this.farm, p.id)) || {}).id) || H.travellerId(this.farm);
      const tv = id && H.awayOf(this.farm, id);
      if (!tv) return false;
      this.closeTerminal();
      this.select(id);
      tv.homeward = true;
      return this.leave(id, this.homeGate(id), { manual: true });
    },
    // (v1.19) La salida hacia casa desde donde está: la terminal de vuelta, o el sendero hacia la sección que la tiene.
    // (v1.20) De visita en una granja: la terminal que lleva a la suya.
    homeGate(petId) {
      const H = window.Horizons, t = H.awayOf(this.farm, petId), first = t && H.sectionsOf(t.area)[0];
      if (t && H.isFarm && H.isFarm(t.area)) return { kind: 'terminal', area: this.homeOf(this.farm.pets.find((p) => p.id === petId)) };
      if (t && H.viaOf(t.area) !== t.area) return { kind: 'terminal', area: H.viaOf(t.area) }; // (v1.22) del Nexo, primero al bosque
      return first && H.sectionOf(this.farm, petId) !== first ? { kind: 'trail', to: first } : { kind: 'terminal', area: 'home' };
    },
    // (v1.20) ¿Esta salida la lleva a su casa? Afuera, la terminal de vuelta ('home'); en una granja, la que lleva a la suya.
    gateHome(petId, gate) {
      if (!gate || gate.kind !== 'terminal') return false;
      const H = window.Horizons, t = H.awayOf(this.farm, petId);
      if (t && !(H.isFarm && H.isFarm(t.area))) return gate.area === 'home';
      if (!H.isFarm) return gate.area === 'home';
      return H.isFarm(gate.area) && gate.area === this.homeOf(this.farm.pets.find((p) => p.id === petId));
    },
    // (v1.19) Elegirla y seguirla (lo que pide el jugador al hacerla viajar).
    select(petId) {
      if (this.farm.activePetId !== petId) this.GS.setActivePet(petId, this.farm);
      this.seenActive = petId;
      if (!this.follow) { if (this.engine && this.engine.requestRender && this.followBtn) this.setFollow(true); else this.follow = true; }
    },

    // ---- Irse de un lugar (v1.19) ----
    // La mascota sale por una terminal o un sendero. En pantalla (y con el juego corriendo) camina hasta la salida con
    // el comportamiento de siempre (brain.forceGate); al tocarla, onGate → goNow. Si no está en pantalla, o no hay
    // camino, se va desde donde está (goNow); salvo una que sale sola sin camino: no sale (lo intenta otro tick).
    // opts: { manual, auto, until, now }. Devuelve si salió (o va saliendo).
    leave(petId, gate, opts) {
      opts = opts || {};
      if (nexusCore() && !nexusCore().release(petId)) return false; // (v1.22) transformándose: no se va a ningún lado
      const v = this.views && this.views.get(petId), now = performance.now();
      if (v && this.brain && this.token != null && !opts.now && this.isLive(petId)) {
        // (v1.19.2) A casa: la terminal de vuelta, o el sendero de una que va volviendo (camina más rápido si lo pidió).
        const t = window.Horizons.awayOf(this.farm, petId), home = this.gateHome(petId, gate) || !!(t && t.homeward);
        const id = this.gateId(gate), plan = this.brain.forceGate && this.brain.forceGate(v, [...this.views.values()], now, id, !!opts.manual, home);
        if (plan) { this.deps().set(petId, { gate, opts, id, home, since: now }); if (this.engine) this.engine.requestRender(); return true; }
        const fails = this.gateFails = this.gateFails || {};
        fails[petId] = (fails[petId] || 0) + 1;
        if (!opts.manual && fails[petId] < GATE_FAILS) return false;
      }
      return this.goNow(petId, gate, opts);
    },
    deps() { return (this.departing = this.departing || new Map()); },
    // (v1.20.1) Camina a una salida (todavía no se fue): world/excursions.js la cuenta como ida.
    isGoing(petId) { return this.deps().has(petId); },
    // Llegó a la salida y la tocó (petBehavior: el guion 'gate', desde brain.update): se va apenas termina el update
    // (updateDepartures), no a mitad de él. Devuelve si se va.
    onGate(v) {
      const d = this.deps().get(v.pet.id);
      if (!d) return false;
      d.go = true;
      return true;
    },
    // Cada frame, después del cerebro: las que tocaron su salida se van. Una que iba a una salida y dejó de ir (la
    // levantaron, se durmió, no llegó a tiempo) ya no sale; si lo había pedido el jugador y no la cortó él (no llegó),
    // se va desde donde está: nunca queda a medio viaje. (v1.19.2) Antes, una vez, vuelve a intentar caminar a la misma
    // salida desde donde quedó (el camino de siempre); sólo si tampoco llega se va desde ahí.
    updateDepartures(now) {
      for (const [id, d] of [...this.deps()]) {
        const v = this.views.get(id), visit = v && v.behavior && v.behavior.visit;
        if (d.go) { this.deps().delete(id); this.goNow(id, d.gate, d.opts); continue; }
        if (visit && visit.poi && visit.poi.id === d.id) {
          // Que nunca quede trabada camino a la salida: si no avanza un rato (yendo, no tocándola), no llegó.
          const a = v.agent;
          if (d.mx == null || Math.hypot(a.x - d.mx, a.y - d.my) > 2 || visit.phase !== 'go') { d.mx = a.x; d.my = a.y; d.movedAt = now; }
          if (now - d.movedAt < GATE_STALL_MS) continue;
          this.brain.interrupt(v, now);
        }
        this.deps().delete(id);
        if (!v || v.held || v.pet.sleeping || v.pet.dead) continue;
        if (!d.retried && this.isLive(id) && this.brain.forceGate(v, [...this.views.values()], now, d.id, !!d.opts.manual, d.home)) {
          this.deps().set(id, Object.assign(d, { retried: true, mx: null }));
          continue;
        }
        const fails = this.gateFails = this.gateFails || {};
        fails[id] = (fails[id] || 0) + 1;
        if (d.opts.manual || fails[id] >= GATE_FAILS) this.goNow(id, d.gate, d.opts);
      }
    },
    // Se va ya: el cambio de lugar (world/excursions.js), el guardado, el efecto digital donde estaba (si se ve) y la
    // cámara (si la sigue, va con ella al lugar nuevo). opts.quiet: sin efecto ni cámara (la cámara ya se va de acá).
    goNow(petId, gate, opts) {
      opts = opts || {};
      const E = window.Excursions, H = window.Horizons, pet = this.farm.pets.find((p) => p.id === petId), from = this.locOf(petId);
      if (!E || !pet) return false;
      const t0 = H.awayOf(this.farm, petId), wasHomeward = !!(t0 && t0.homeward), home = this.gateHome(petId, gate);
      let ok = false;
      const crossing = gate.kind === 'terminal' && !home && !!t0 && !H.isFarm(t0.area); // (v1.22) del bosque al Nexo, o al revés
      if (crossing) ok = E.cross(this.farm, petId, gate.area, !!opts.manual);
      else if (gate.kind === 'terminal' && !home) ok = E.depart(this.farm, petId, gate.area, opts.auto ? { auto: true, until: opts.until } : null);
      else if (gate.kind === 'terminal') ok = E.goHome(this.farm, petId);
      else ok = E.hop(this.farm, petId, gate.to);
      if (!ok) return false;
      if (this.gateFails) delete this.gateFails[petId];
      this.deps().delete(petId);
      if (this.GS) this.GS.saveFarm(this.farm);
      const to = this.locOf(petId), v = this.views && this.views.get(petId), seen = !!v && from === this.locId && !opts.quiet;
      if (seen) this.warpOut(v);
      if (seen || opts.manual) sfx('travel', { auto: !opts.manual });
      // Avisos: viajar (el jugador), salir a explorar y volver (solas). Pasar del claro a la ribera, sin aviso (salvo
      // si lo pidió el jugador).
      const name = window.Notices.label(pet, this.farm.pets);
      let note = null;
      if (gate.kind === 'trail') note = opts.manual && !wasHomeward ? { icon: 'star', text: t(`farm.trail.arrived.${gate.to}`, { name }) } : null;
      else if (home) note = { icon: 'home', text: t('farm.travel.back', { name }) };
      else if (H.isFarm && H.isFarm(gate.area)) note = { icon: 'star', text: t(opts.manual ? 'farm.travel.arrivedFarm' : 'farm.trip.visit', { name, area: t(AREA_NAME[gate.area]) }) }; // (v1.20)
      else if (crossing && (wasHomeward || !opts.manual)) note = null; // de paso, o por su cuenta: sin aviso
      else note = opts.manual ? { icon: 'star', text: t('farm.travel.arrived', { name, area: t(AREA_NAME[gate.area]) }) } : { icon: 'star', text: t('farm.trip.left', { name }) };
      this.markHot(to);
      if (opts.quiet) { if (note) this.flashNotice(null, Object.assign({ priority: 5 }, note)); return true; }
      // ¿La cámara la sigue? (la elegida, con seguimiento y sin la cámara automática): va con ella.
      const tracked = this.follow && !this.idleCamOn && this.farm.activePetId === petId;
      // Ya no está en este lugar: su vista se va (lo que se ve es su efecto, warpOut).
      if (v && from === this.locId) { this.brain.forget(v, performance.now()); this.views.delete(petId); }
      const afterArrive = () => {
        if (note) this.flashNotice(petId, Object.assign({ priority: 6 }, note));
        // Iba a casa desde la ribera: llegó al claro y sigue hasta la terminal (si se la sigue viendo).
        const tv = H.awayOf(this.farm, petId);
        if (tv && tv.homeward && this.isLive(petId)) this.leave(petId, this.homeGate(petId), { manual: !!opts.manual, auto: !opts.manual });
      };
      if (tracked && to !== this.locId) {
        this.viewLoc = to;
        (this.arrivals = this.arrivals || new Set()).add(petId);
        this.camLater(seen, WARP.ms * 0.6, afterArrive);
        return true;
      }
      if (note) this.flashNotice(null, Object.assign({ priority: 5 }, note));
      // El lugar quedó vacío: la cámara va a donde está la elegida (después del efecto). (v1.20) Salvo una granja que se
      // eligió mirar: se sigue mirando.
      if (!this.presentPets().length && this.observe !== this.locId) {
        this.viewLoc = null;
        this.camLater(seen, WARP.ms, null);
      }
      return true;
    },
    // (v1.19.2) El cambio de lugar de la cámara después del efecto de salida (si se vio). Mientras espera, el tick del
    // juego (syncViews) no cambia de lugar de golpe: antes lo hacía y después venía un segundo fundido al mismo lugar.
    // Si igual ya está ahí (otro camino la llevó), sólo lo de después, sin fundido.
    camLater(seen, ms, after) {
      const go = () => {
        this.camWait = null;
        if (!this.active || this.transition) return;
        if (this.locId === this.wantedLocation()) { if (after) after(); return; }
        this.runTransition(after, { idle: true }); // la cámara automática sigue siéndolo (relocate: sólo si sigue encendida)
      };
      if (!seen || !this.engine || this.token == null) { this.runTransition(after, { idle: true }); return; }
      const w = this.camWait = setTimeout(() => { if (this.camWait === w) go(); }, ms);
    },
    // (v1.19) Lo que hizo world/excursions.js fuera de cámara (game.js → run): avisos y, si llegó al lugar que se mira,
    // que se arme ahí. Sin cortar nada ni mover la cámara.
    noteTrip(r) {
      const pet = this.farm.pets.find((p) => p.id === r.pet);
      if (!pet) return;
      const name = window.Notices.label(pet, this.farm.pets), to = this.locOf(r.pet);
      this.markHot(to);
      if (to === this.locId) (this.arrivals = this.arrivals || new Set()).add(r.pet);
      const H = window.Horizons, toFarm = r.type === 'depart' && H && H.isFarm && H.isFarm(r.area); // (v1.20) de visita a la otra granja
      // (v1.20.1) Avisos discretos: con más excursiones, una salida o una vuelta sola se avisa sólo si toca el lugar que se
      // mira (sale de acá o llega acá). Las que pidió el jugador y los hallazgos, siempre.
      const from = r.type === 'depart' ? this.homeOf(pet) : r.type === 'return' ? this.locFor(r.area, r.from) : null;
      if (r.auto && (r.type === 'depart' || r.type === 'return') && to !== this.locId && from !== this.locId) { if (this.engine) this.engine.requestRender(); return; }
      if (r.type === 'depart') this.flashNotice(toFarm && to === this.locId ? r.pet : null, { icon: 'star', priority: 5, text: toFarm ? t('farm.trip.visit', { name, area: t(AREA_NAME[r.area]) }) : t('farm.trip.left', { name }) });
      else if (r.type === 'return') this.flashNotice(to === this.locId ? r.pet : null, { icon: 'home', priority: 5, text: t('farm.travel.back', { name }) });
      else if (r.type === 'discover') {
        this.flashNotice(null, { icon: 'star', priority: 6, text: t('farm.forest.found', { name, toy: t(TOY_A[r.kind] || 'farm.forest.thing') }) });
        this.updateBasket();
      }
      if (this.engine) this.engine.requestRender();
    },
    // (v1.19) Una intención de world/excursions.js para una mascota: si está en pantalla, la hace la granja (camina a la
    // salida); 'busy' si ahora no (en brazos, un encuentro, algo importante: otro tick). null: no está acá (que la aplique
    // excursions, sin pantalla).
    takeIntent(it) {
      // (v1.20.1) Una de un lugar que no se mira, en algo que no se corta (el bote, el picnic, un encuentro): otro tick.
      // Si no, la aplica world/excursions.js como siempre.
      if (!this.isLive(it.pet)) return this.isBusy(it.pet) ? 'busy' : null;
      if (it.type === 'discover') return 'busy'; // en pantalla la investiga el cerebro, con la anomalía a la vista
      if (this.deps().has(it.pet) || this.transition) return 'busy';
      if (it.type !== 'return' && this.isBusy(it.pet)) return 'busy';
      const v = this.views.get(it.pet);
      if (it.type === 'return' && (v.held || this.isBusy(it.pet))) return 'busy';
      const gate = it.type === 'depart' ? { kind: 'terminal', area: it.area } : it.type === 'cross' ? { kind: 'terminal', area: it.to } : it.type === 'hop' ? { kind: 'trail', to: it.to } : this.homeGate(it.pet);
      // Una vuelta que pidió el jugador (le falta el tramo del claro a casa) sigue siendo suya: si no llega, se va igual.
      const opts = it.type === 'depart' ? { auto: true, until: it.until } : it.type === 'return' && !it.auto ? { manual: true } : { auto: true };
      return this.leave(it.pet, gate, opts) ? 'taken' : 'busy';
    },
    // (v1.19) ¿En algo que no se corta para irse? En brazos, celebrando, una acción del panel, un encuentro, o una
    // actividad importante (la anomalía, el bote, el monumento, el picnic, las luciérnagas). Sólo en pantalla.
    isBusy(petId) {
      // (v1.20.1) Las de un lugar que no se mira también (sigue vivo: no se las saca de un picnic o del bote).
      if (!this.isLive(petId)) { const s = this.stash && this.stash[this.locOf(petId)], o = s && s.views && s.views.get(petId); return !!(o && this.busyView(o)); }
      const v = this.views && this.views.get(petId);
      if (nexusCore() && nexusCore().using(petId)) return true; // (v1.22) en el Núcleo de Evolución
      return !!v && (this.busyView(v) || this.deps().has(petId));
    },
    busyView(v) {
      const st = v.behavior || {}, sc = st.visit && st.visit.phase === 'stay' && st.visit.script;
      return !!(v.held || v.celebrating || v.sharedId != null || st.encounter || st.invitedBy
        || (sc && ['anomaly', 'boat', 'boatWatch', 'monument', 'picnic', 'fireflies', 'gate'].includes(sc.kind))
        || (st.visit && st.visit.poi && st.visit.poi.anomaly));
    },
    // (v1.19) La sección del bosque que se muestra (para que world/excursions.js no haga aparecer la anomalía en otra).
    shownForestSection() { return this.active && !this.isHome() && this.map.area === 'data_forest' ? this.map.section : null; },
    // Un lugar con algo nuevo (alguien llegó, encontró algo): la cámara automática lo prefiere un rato.
    markHot(loc) { (this.hot = this.hot || {})[loc] = performance.now(); },
    // ---- Senderos (v1.18) ----
    // Entre las secciones de un destino (el claro y la ribera del bosque): un click en el sendero (o el botón del
    // sendero) y la mascota de visita aparece en la otra, al pie del sendero de vuelta. Es la misma visita: el destino,
    // el reloj de los descubrimientos y la anomalía no cambian. (v1.19) Va la elegida si está acá (si no, la primera de
    // acá), caminando hasta el sendero; la cámara la sigue.
    trailAtPoint(x, y, pad = 0) {
      if (this.isHome() || !this.cam) return null;
      const p = this.mapPoint(x, y), k = TRAIL_PAD + pad;
      return (this.map.trails || []).find((tr) => { const [rx, ry, rw, rh] = tr.rect; return p.x >= rx - k && p.x <= rx + rw + k && p.y >= ry - k && p.y <= ry + rh + k; }) || null;
    },
    sectionMap(section) {
      return this.isHome() ? null : Object.values(LOCATIONS()).find((m) => m && m.area === this.map.area && m.section === section) || null;
    },
    // La otra sección (para el botón): la del primer sendero de este lugar.
    otherSection() { const tr = !this.isHome() && (this.map.trails || [])[0]; return tr && this.sectionMap(tr.to) ? tr.to : null; },
    // (v1.19) La mascota de este lugar a la que se le pide algo (el sendero, el bote, volver): la elegida, o la primera.
    hereId() { const p = this.presentPets(); return (p.find((x) => x.id === this.farm.activePetId) || p[0] || {}).id || null; },
    goSection(to, petId) {
      const H = window.Horizons, id = petId || this.hereId();
      if (!id || !H || !H.awayOf(this.farm, id) || this.transition || this.isHome() || this.locOf(id) !== this.locId) return false;
      const dest = this.sectionMap(to);
      if (!dest || dest === this.map) return false;
      this.closeTerminal();
      this.closeBasket();
      this.select(id);
      delete H.awayOf(this.farm, id).homeward; // el jugador la manda a pasear: ya no iba a casa
      return this.leave(id, { kind: 'trail', to }, { manual: true });
    },
    // (v1.18) Juguetes del bosque: burbuja reventada (un destello chico y su sonido) y campanitas con una ráfaga. Como
    // lo que hacen las mascotas solas: suena sólo si se ve, más bajo (auto).
    toyEvent(ev) {
      if (!ev || !this.inView(ev.x, ev.y, SFX_VIEW_MARGIN)) return false;
      if (ev.type === 'pop') return !!sfx('bubblePop', { auto: true });
      if (ev.type === 'chime') return !!sfx('windChimes', { auto: true });
      return false;
    },
    // (v1.18) Atracciones: el monumento despierta (la mascota lo tocó: petBehavior → onAttraction) si no está en su
    // pausa. Devuelve si despertó (el acorde lo pide la mascota, con la misma regla de sonido que sus actividades).
    // (v1.18, H2) El bote: sube la mascota v (lo reserva) y devuelve el paseo (cuánto dura y sus sonidos), o null si
    // no está libre. A bordo una grande se achica un rato (rideScale), sólo al dibujarla.
    wakeAttraction(kind, at, v) {
      const A = window.ForestAttractions, a = (this.attractions || []).find((o) => o.kind === kind);
      if (kind === 'boat') {
        const calls = v && Object.keys(v.pet.calls || {}).length; // con un llamado de cuidados, no sube
        const ride = A && a && v && !calls ? A.board(a, v.pet.id, at, this.rideScale(v), v.agent) : null;
        if (ride) { a.ride.species = v.pet.species; if (this.engine && !this.offscreen) this.engine.requestRender(); }
        return ride;
      }
      const on = !!(A && a && A.activate(a, at));
      if (on && this.engine && !this.offscreen) this.engine.requestRender();
      return on;
    },
    // Escala a bordo (0 … 1): que su pose quieta y su paso entren en el bote (BOAT.passenger, px de pantalla).
    rideScale(v) {
      const P = window.ForestAttractions.BOAT.passenger, fr = v.frames || {}, s = v.scale || 1;
      const all = ['idle', 'walk', 'walkA', 'walkB'].flatMap((n) => fr[n] || []);
      const h = Math.max(1, ...all.map((r) => r.h)) * s, w = Math.max(1, ...all.map((r) => r.w)) * s;
      return Math.min(1, P.maxH / h, P.maxW / w);
    },
    // (v1.18, H2) Cada frame, antes de dibujar: la pasajera del bote (v.ridePose: dónde se la dibuja) y si el paseo
    // sigue. Se corta si ya no lo está haciendo (la levantaron, se durmió o enfermó, evolucionó, el cerebro la mandó a
    // otra cosa) o la llaman los cuidados: el bote vuelve solo y ella queda donde estuvo siempre, en la playa (su lugar
    // nunca dejó la tierra). Ondas detrás de la popa mientras navega (el efecto de agua de siempre).
    updateBoat(views, now) {
      const A = window.ForestAttractions, a = A && (this.attractions || []).find((o) => o.kind === 'boat');
      for (const v of views) {
        if (!v.ridePose) continue;
        v.ridePose = null;
        if (v.anim && v.anim.currentName === 'walk' && !v.walking) v.anim.play(this.idleName(v)); // bajó del muelle
      }
      if (!a) return;
      const r = a.ride;
      if (r) {
        const v = this.views.get(r.petId), sc = v && v.behavior && v.behavior.visit && v.behavior.visit.script;
        const urgent = !!(v && Object.keys(v.pet.calls || {}).length);
        const still = v && v.anim && sc && sc.kind === 'boat' && !v.held && !v.celebrating && !v.pet.sleeping && !v.pet.sick && !v.pet.dead && v.pet.species === r.species;
        if (!still || urgent) {
          const off = !!(v && A.passenger(a, now));
          A.endRide(a, now);
          if (v && sc && sc.kind === 'boat') this.brain.interrupt(v, now); // los cuidados: deja el paseo y queda libre
          if (v && off) { v.landAt = now; if (v.anim && !v.walking) v.anim.play(this.idleName(v)); } // de vuelta en la playa
        } else {
          const p = A.passenger(a, now);
          if (p) {
            v.ridePose = Object.assign(p, { scale: 1 + (r.k - 1) * p.k });
            if (p.walking) {
              if (v.anim.currentName !== 'walk') v.anim.play('walk');
              const d = this.facing(v);
              if (d) v.flip = (p.dir > 0) !== (d === 'right');
            } else if (v.anim.currentName === 'walk') v.anim.play(this.idleName(v));
          }
        }
      }
      const w = A.wakePoint(a, now);
      if (w && this.effects && now >= (this.wakeAt || 0) && this.inView(w.x, w.y, 30)) {
        this.effects.spawn('water.ripple', w.x, w.y, { at: now, layer: 'ground' });
        this.wakeAt = now + A.BOAT.wake.everyMs;
      }
      A.stepBoat(a, now);
    },
    // (v1.18, H2) El bote o el muelle bajo el puntero (click: un paseo para la que está de visita).
    boatAtPoint(x, y, pad = 0) {
      const A = window.ForestAttractions;
      if (!A || this.isHome() || !this.cam) return null;
      const p = this.mapPoint(x, y), now = performance.now(), k = pad / VIEW_SCALE;
      for (const a of this.attractions || []) {
        let r = null;
        if (a.kind === 'boat') r = A.boatRect(a, now);
        else if (a.kind === 'dock') { const s = A.KINDS.dock.scale; r = { x: a.x - 56 * s, y: a.y - 90 * s, w: 112 * s, h: 90 * s }; }
        if (r && p.x >= r.x - k && p.x <= r.x + r.w + k && p.y >= r.y - k && p.y <= r.y + r.h + k) return a;
      }
      return null;
    },
    // Invita a pasear en bote a la que está de visita (si el bote está libre y ella puede: como pedirle un lugar).
    rideBoat() {
      const now = performance.now(), v = this.views.get(this.hereId()) || this.activeView(); // (v1.19) la elegida, si está acá
      if (!v || !this.brain || !this.attractionReady('boat')) return null;
      return this.brain.forceVisit(v, [...this.views.values()], now, 'bote');
    },
    attractionReady(kind) {
      if (kind === 'core') return !(nexusCore() && nexusCore().active()); // (v1.22) en uso, nadie va a mirarlo
      const A = window.ForestAttractions, a = (this.attractions || []).find((o) => o.kind === kind);
      return !!(A && a && A.ready(a, performance.now()));
    },
    // (v1.22) ¿La plataforma del Núcleo de Evolución bajo el puntero?
    coreAtPoint(x, y) {
      if (!this.cam || !this.map.core || !nexusCore()) return false;
      const p = this.mapPoint(x, y);
      return nexusCore().contains(this.map, p.x, p.y);
    },
    // (v1.18) La anomalía del bosque espera en otra sección: ¿en la que lleva este sendero?
    anomalyBeyond(tr) {
      const F = window.ForestDiscovery, f = this.farm && this.farm.forest, a = f && f.anomaly;
      return !!(F && a && !this.isHome() && this.map.area === 'data_forest' && F.sectionOfAnomaly(a) === tr.to && tr.to !== this.map.section);
    },
    // Tres flechas que laten hacia donde sigue el sendero; con el mouse encima, a dónde lleva. Sin teñir (se leen de
    // noche), como las otras señales para el jugador. (v1.18) Si la anomalía del bosque espera del otro lado, un rombo
    // de datos titila sobre las flechas (discreto: no dice qué es ni dónde).
    drawTrails(ctx, now) {
      for (const tr of this.isHome() ? [] : this.map.trails || []) {
        if (!this.inView(tr.x, tr.y, 30)) continue;
        const f = this.toScreen(tr.x, tr.y), dir = tr.dir === 'w' ? -1 : 1, hover = this.trailHover === tr;
        ctx.save();
        if (this.anomalyBeyond(tr)) {
          const k = 0.5 + 0.5 * Math.sin(now / 420), cx = Math.round(f.x), cy = Math.round(f.y - 20 - 2 * k), r = 4;
          ctx.globalAlpha = 0.45 + 0.4 * k;
          ctx.fillStyle = '#0d1626';
          ctx.beginPath(); ctx.moveTo(cx, cy - r - 2); ctx.lineTo(cx + r + 2, cy); ctx.lineTo(cx, cy + r + 2); ctx.lineTo(cx - r - 2, cy); ctx.closePath(); ctx.fill();
          ctx.fillStyle = k > 0.5 ? '#b48cff' : '#7ff6ff';
          ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill();
        }
        ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // (v1.20.1) En reposo, más chicas y tenues, con un latido lento (se ven sin dominar el paisaje); encendidas (el
        // mouse, una mascota que se va por ahí), como siempre.
        const lit = hover || this.trailLit(tr), z = lit ? 1 : 0.7;
        for (let i = 0; i < 3; i++) {
          const k = lit ? 0.5 + 0.5 * Math.sin(now / 260 - i * 0.9) : 0.5 + 0.5 * Math.sin(now / 700 - i * 0.9), x = f.x + dir * (i - 1) * 9 * z;
          ctx.globalAlpha = lit ? (hover ? 0.75 : 0.6) + 0.25 * k : 0.3 + 0.2 * k;
          for (const [w, c] of [[5 * z, '#0d1626'], [2.5 * z, '#7ff6ff']]) {
            ctx.lineWidth = w; ctx.strokeStyle = c;
            ctx.beginPath(); ctx.moveTo(x - dir * 4 * z, f.y - 6 * z); ctx.lineTo(x + dir * 3 * z, f.y); ctx.lineTo(x - dir * 4 * z, f.y + 6 * z); ctx.stroke();
          }
        }
        if (hover) {
          const label = t(`farm.trail.go.${tr.to}`);
          ctx.globalAlpha = 1;
          ctx.font = NOTICE_FONT;
          const w = Math.ceil(ctx.measureText(label).width) + 10, x = Math.round(Math.min(Math.max(f.x - w / 2, 2), ctx.canvas.width - w - 2)), y = Math.round(f.y - 30);
          ctx.fillStyle = '#101b2be6'; ctx.fillRect(x, y, w, 16);
          ctx.fillStyle = '#7ff6ff'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + 5, y + 8);
        }
        ctx.restore();
      }
    },

    // Fundido de bloques: tapa la pantalla, cambia de lugar y destapa. Sin la pantalla (pruebas), cambia de una.
    runTransition(after, how) {
      const now = performance.now();
      this.transition = { start: now, swapAt: now + TRAVEL_FX.outMs, end: now + TRAVEL_FX.outMs + TRAVEL_FX.inMs, swapped: false };
      const token = this.token;
      const swap = async () => {
        if (!this.transition) return;
        this.transition.swapped = true;
        await this.relocate(how);
        if (this.transition) this.transition.swapAt = performance.now();
        if (this.transition) this.transition.end = this.transition.swapAt + TRAVEL_FX.inMs;
        if (after) after();
        setTimeout(() => { this.transition = null; if (this.engine) this.engine.requestRender(); }, TRAVEL_FX.inMs + 30);
      };
      if (!this.engine || token == null) { this.transition = null; return this.relocate(how).then(() => { if (after) after(); }); }
      setTimeout(swap, TRAVEL_FX.outMs);
      this.engine.requestRender();
      return null;
    },
    drawTransition(ctx, width, height, now) {
      const tr = this.transition;
      if (!tr) return false;
      const out = !tr.swapped, k = out ? Math.min(1, (now - tr.start) / TRAVEL_FX.outMs) : 1 - Math.min(1, (now - tr.swapAt) / TRAVEL_FX.inMs);
      const C = TRAVEL_FX.cell, cols = Math.ceil(width / C), rows = Math.ceil(height / C);
      const h = (i) => { const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
      ctx.save();
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const r = h(y * 97 + x), edge = k - r;
        if (edge < 0) continue;
        ctx.fillStyle = edge < 0.08 ? (r > 0.5 ? '#7ff6ff' : '#b48cff') : '#0b1220';
        ctx.globalAlpha = edge < 0.08 ? 0.9 : 1;
        ctx.fillRect(x * C, y * C, C, C);
      }
      ctx.restore();
      return true;
    },

    // Cambia de lugar sin salir de la pantalla: lo mismo que salir y volver a entrar. (v1.19) Lo del lugar que se deja
    // queda guardado (stashLocation: nada se corta). how: { idle } si la cambió la cámara automática (sigue automática).
    async relocate(how) {
      if (!this.args) return;
      const keepFollow = this.follow, idle = how && how.idle && this.idleCamOn ? this.lastInputAt : null;
      this.stashLocation();
      this.exit();
      await this.enter(this.args);
      if (keepFollow != null) this.setFollow(keepFollow);
      if (idle != null) {
        // La cámara automática sigue siéndolo en el lugar nuevo, mirando a una de las que están ahí.
        const now = performance.now(), v = [...this.views.values()].find((x) => x.anim) || [...this.views.values()][0];
        this.idleCamOn = true; this.lastInputAt = idle; this.placeSwitchAt = now; this.updateFollowBtn();
        if (v) this.shot = { key: v.pet.id, since: now, x: v.agent.x, y: v.agent.y, moving: true };
      }
    },
    // (v1.19) La cámara automática, cada tanto, va a mirar otro lugar donde hay alguien (sin mover a nadie): no antes de
    // IDLE_PLACES.minMs en este ni más seguido que cooldownMs, y no si acá pasa algo (un encuentro, algo que se arma).
    // Un lugar con algo nuevo (alguien llegó, encontró algo: markHot) va primero.
    visitPlace(now) {
      if (nexusCore() && nexusCore().active()) return false; // (v1.22) la cámara no se va con el núcleo en uso
      if (!this.idleCamOn || this.transition || this.focusShot || this.drag || !this.engine || this.token == null) return false;
      if (now - (this.placeSince || 0) < IDLE_PLACES.minMs || now - (this.placeSwitchAt || -Infinity) < IDLE_PLACES.cooldownMs) return false;
      if (now < (this.placeCheckAt || 0)) return false;
      this.placeCheckAt = now + IDLE_PLACES.checkMs;
      if (this.shot && !this.shot.calm && /^(enc|disc):/.test(this.shot.key)) return false;
      const others = Object.keys(LOCATIONS()).filter((l) => l !== this.locId && this.petsAt(l).length);
      if (!others.length) return false;
      const hot = others.filter((l) => this.hot && now - (this.hot[l] ?? -Infinity) < IDLE_PLACES.hotMs);
      const pick = hot.length ? hot[0] : Math.random() < IDLE_PLACES.chance ? others[Math.floor(Math.random() * others.length)] : null;
      if (!pick) return false;
      if (this.hot) delete this.hot[pick];
      this.viewLoc = pick;
      this.placeSwitchAt = now;
      this.runTransition(null, { idle: true });
      return true;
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
      const P = window.FarmProps, spawn = this.map.spawn, from = { x: spawn.x, y: spawn.y, zone: spawn.zone, path: [] };
      // Si la suelta cae cerca de un lugar válido (a menos de 32 px), se usa ese: no hace falta acertar al píxel.
      const near = { x: Math.round(m.dx), y: Math.round(m.dy) };
      const target = P.bedDropPoint(m, near, this.mats, { nav: this.nav, map: this.map, reachable: (p) => !!this.brain.route(from, p), avoid: this.toyPoints() });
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
      if (this.map.surface) return this.map.surface; // (v1.22) un lugar de un solo piso (el Nexo)
      for (const poly of (this.map.materials && this.map.materials.dirt) || []) {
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
        Object.assign(v.agent, { x: bed.slot.x, y: bed.slot.y, zone: this.map.mainZone || 'pradera', path: [] });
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
      if (this.surfaceAt(feet.x, feet.y) === 'floor') { sfx('groundLand'); return 'floor'; }
      if (this.effects) this.effects.spawn('foliage.grassMovement', feet.x + 6, feet.y + 6, { at: now });
      sfx('foliageRustle');
      return 'grass';
    },

    // Las que no tienen (partida anterior o mascota nueva) se asignan acá, y las inválidas se reparan.
    // Al quitar una mascota, su cama desaparece con ella.
    syncMats() {
      if (!this.isHome()) { this.mats = []; this.brain.setMats(this.mats); return; } // (v1.17) camas: sólo en casa
      const P = window.FarmProps, spawn = this.map.spawn, from = { x: spawn.x, y: spawn.y, zone: spawn.zone, path: [] };
      // Las camas son de todas las mascotas de la granja, aunque una esté de visita (su cama la espera). (v1.20) De las
      // que viven en esta granja: cada una tiene la suya en su casa.
      const r = P.assignBeds(this.farm.pets.filter((p) => this.homeOf(p) === this.farmId()), this.mats, {
        nav: this.nav, map: this.map, reachable: (p) => !!this.brain.route(from, p), avoid: this.toyPoints(), avoidNew: this.pendingToys()
      });
      this.mats = r.mats;
      this.brain.setMats(this.mats);
      if (r.changed && this.GS) this.GS.saveFarm(this.farm);
    },

    // ---- Juguetes (v1.14, world/farmToys.js) ----
    // Una instancia de cada uno, con su lugar guardado en farm.props. Los que faltan (partida anterior) o no son
    // válidos se colocan de nuevo y se guarda. El cerebro los usa como lugares (brain.setToys).
    // (v1.16) La anomalía en espera cuenta como un juguete más: nada se coloca ni se suelta encima.
    // (v1.18) La del lugar: la de la granja en casa, la del bosque en el bosque.
    anomaly() {
      if (!this.farm) return null;
      if (this.isHome()) return this.isMainFarm() ? (this.farm.discovery && this.farm.discovery.anomaly) || null : null; // (v1.20) la Pradera no tiene
      const a = this.map.area === 'data_forest' && this.farm.forest && this.farm.forest.anomaly, FD = window.ForestDiscovery;
      return a && (!FD || FD.sectionOfAnomaly(a) === this.map.section) ? a : null; // (v1.18) sólo en su sección
    },
    toyPoints() { const a = this.anomaly(); return (this.toys || []).map((t) => ({ x: t.x, y: t.y })).concat(a ? [{ x: a.x, y: a.y }] : []); },
    // (v1.20.1) Con los juguetes todavía sin armar (al entrar, syncMats va antes que syncToys), una cama nueva evita igual
    // sus lugares guardados (y el de la canasta, o el del mapa): así no desplaza ninguno. Sólo al colocar camas nuevas
    // (FarmProps.assignBeds, avoidNew): las que ya están no se mueven por eso.
    pendingToys() {
      const T = window.FarmToys;
      if (!T || !this.isHome() || (this.toys && this.toys.length)) return [];
      const props = (this.farm && this.farm.props) || {}, farmId = this.farmId() || 'home', pts = [];
      for (const kind of T.ORDER) {
        const s = props[T.propKey(kind, farmId)];
        if (kind === 'basket') { const at = s && Number.isFinite(s.x) ? s : this.map.basket; if (at) pts.push({ x: at.x, y: at.y }); continue; }
        if (s && Number.isFinite(s.x) && Number.isFinite(s.y) && (!s.state || s.state === 'placed') && (s.farm === 'frontier_farm' ? 'frontier_farm' : 'home') === farmId) pts.push({ x: s.x, y: s.y });
      }
      return pts;
    },
    toyContext(withAnomaly = true) {
      const spawn = this.map.spawn, from = { x: spawn.x, y: spawn.y, zone: spawn.zone, path: [] }, a = withAnomaly && this.anomaly();
      return { nav: this.nav, map: this.map, mats: this.mats, toys: a ? this.toys.concat([{ kind: a.kind, x: a.x, y: a.y, anomaly: true }]) : this.toys, reachable: (p) => !!this.brain.route(from, p), farmId: this.farmId() || 'home' };
    },
    syncToys() {
      const T = window.FarmToys;
      if (!T) return;
      if (!this.isHome()) { this.toys = []; this.brain.setToys(this.toys); return; } // (v1.17) juguetes: sólo en casa
      const r = T.assignToys(this.farm.props || {}, this.toys, this.toyContext());
      this.toys = r.toys;
      this.brain.setToys(this.toys);
      if (r.changed || JSON.stringify(this.farm.props || {}) !== JSON.stringify(r.props)) { this.farm.props = r.props; if (this.GS) this.GS.saveFarm(this.farm); }
      this.updateBasket();
    },
    saveToy(t) {
      this.farm.props = this.farm.props || {};
      // (v1.20.1) Cada granja guarda el lugar de su canasta (la de la Pradera, en props.meadowBasket).
      const T = window.FarmToys, farmId = this.farmId() || 'home';
      this.farm.props[T.propKey(t.kind, farmId)] = T.propOf(t.kind, t.x, t.y, farmId);
      if (this.GS) this.GS.saveFarm(this.farm);
    },
    // (v1.16) La canasta muestra lo que tiene guardado (vacía, uno, dos o más).
    updateBasket() {
      const b = window.FarmToys && window.FarmToys.byKind(this.toys, 'basket');
      if (b && window.FarmDiscovery) b.stored = window.FarmDiscovery.counts(this.farm.props).stored;
      if (this.basketPanel && !this.offscreen) this.renderBasket(); // (v1.20.1) el panel es el del lugar que se ve
    },

    // ---- Descubrimientos (v1.16, world/farmDiscovery.js) ----
    // Cada tick (y al entrar): programa la próxima anomalía, la hace aparecer cuando toca (un lugar al azar donde
    // después cabe su juguete) y se la pasa al cerebro. Una anomalía guardada se revisa una vez por sesión: si su
    // juguete ya no está sin descubrir se descarta; si ya no cabe ahí (el mapa o algo cambió), se reubica.
    syncDiscovery() {
      const D = window.FarmDiscovery, T = window.FarmToys;
      if (!D || !T || !this.toys || !this.brain) return;
      if (!this.isHome()) { this.syncForest(); return; } // (v1.17) la de casa, sólo en casa; (v1.18) en el bosque, la suya
      if (!this.isMainFarm()) { if (this.brain.anomaly) this.brain.setAnomaly(null); return; } // (v1.20) la Pradera no descubre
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
      if (!this.isHome()) return this.discoverForest(v, a, now); // (v1.18)
      if (!this.isMainFarm()) return 0; // (v1.20)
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

    // ---- Bosque de Datos (v1.18, world/forestDiscovery.js) ----
    // Igual que syncDiscovery, con el reloj y el área del bosque. Sólo en el bosque (su reloj sólo corre de visita).
    forestCtx() {
      const spawn = this.map.spawn, from = { x: spawn.x, y: spawn.y, zone: spawn.zone, path: [] };
      return { map: this.map, nav: this.nav, reachable: (p) => !!this.brain.route(from, p) };
    },
    syncForest() {
      const FD = window.ForestDiscovery;
      if (!FD || this.map.area !== 'data_forest' || !this.brain) { if (this.brain && this.brain.anomaly) this.brain.setAnomaly(null); return; }
      const farm = this.farm, f = FD.ensure(farm), key = (a) => (a ? `${a.kind}@${a.x},${a.y}` : null);
      // (v1.18) Una sola anomalía en todo el bosque: la de otra sección espera allá (no se revisa ni se ve acá, y
      // mientras esté no aparece otra). La nueva aparece en la sección que se visita.
      const section = this.map.section, here = (a) => !!a && FD.sectionOfAnomaly(a) === section;
      let changed = false;
      if (here(f.anomaly) && this.checkedAnomaly !== key(f.anomaly)) {
        const a = f.anomaly;
        if (!FD.isForestKind(a.kind) || FD.stateOf(farm.props, a.kind) !== 'undiscovered') { f.anomaly = null; changed = true; }
        else if (!FD.fits(a, this.forestCtx())) {
          const p = FD.placeAnomaly(this.forestCtx());
          f.anomaly = p ? { kind: a.kind, x: p.x, y: p.y, section } : null;
          if (!p) f.nextAt = f.simMs;
          changed = true;
        }
        this.checkedAnomaly = key(f.anomaly);
      }
      const before = f.nextAt;
      FD.schedule(farm);
      if (f.nextAt !== before) changed = true;
      if (FD.due(farm)) {
        const kind = FD.pickKind(farm.props), p = kind && FD.placeAnomaly(this.forestCtx());
        if (p) {
          f.anomaly = { kind, x: p.x, y: p.y, section };
          f.nextAt = null;
          this.checkedAnomaly = key(f.anomaly);
          this.anomalyBorn = { key: key(f.anomaly), at: performance.now() };
          changed = true;
          if (this.engine) this.engine.requestRender();
        }
      }
      const cur = this.brain.anomaly, mine = here(f.anomaly) ? f.anomaly : null;
      if ((cur && cur.id) !== key(mine)) this.brain.setAnomaly(mine ? Object.assign({ id: key(mine) }, mine) : null);
      if (changed && this.GS) this.GS.saveFarm(farm);
    },
    // Una mascota terminó de investigar la anomalía del bosque: el objeto se reconstruye un instante y viaja a la
    // canasta de casa (efecto de guardar, hacia arriba). Se guarda ya; una sola vez. Devuelve cuánto dura.
    discoverForest(v, a, now) {
      const FD = window.ForestDiscovery, D = window.FarmDiscovery, cur = this.anomaly();
      if (!FD || !D || !cur || !a || cur.kind !== a.kind || cur.x !== a.x || cur.y !== a.y) return 0;
      const r = FD.commit(this.farm, cur);
      if (!r) return 0;
      const ms = D.MATERIALIZE.ms;
      this.brain.setAnomaly(null);
      this.checkedAnomaly = null;
      this.digiFx.push({ type: 'materialize', kind: r.kind, x: cur.x, y: cur.y, start: now, ms });
      this.digiFx.push({ type: 'store', kind: r.kind, x: cur.x, y: cur.y, to: { x: cur.x, y: cur.y - 70 }, start: now + ms, ms: D.STORE.ms }); // sube y se va (a casa)
      if (this.GS) this.GS.saveFarm(this.farm);
      sfx('discover');
      const pet = v && v.pet, pets = this.farm.pets, token = this.token;
      setTimeout(() => { if (this.active && this.token === token) sfx('toyStore'); }, ms);
      setTimeout(() => {
        if (!this.active) return;
        const name = pet ? window.Notices.label(pet, pets) : '';
        this.flashNotice(pet ? pet.id : null, { icon: 'star', priority: 6, text: t('farm.forest.found', { name, toy: t(TOY_A[r.kind] || 'farm.forest.thing') }) });
      }, ms * D.MATERIALIZE.reveal);
      if (this.engine) this.engine.requestRender();
      return ms + D.STORE.ms;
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
      if (!p || !D.markPlaced(this.farm.props, kind, p.x, p.y, this.farmId() || 'home')) return { ok: false, why: 'room' }; // (v1.20) en esta granja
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
      // (v1.20) Colocado acá o en la otra granja (cada objeto está en una sola). Guardar todo / sacar todo: sólo acá.
      const here = this.farmId() || 'home', placedAt = (k) => (D.farmOf ? D.farmOf(props, k) : 'home');
      const placedHere = T.DISCOVERABLE.filter((k) => D.stateOf(props, k) === 'placed' && placedAt(k) === here).length;
      const twoFarms = !!(window.Horizons && window.Horizons.reachable && window.Horizons.reachable(this.farm, 'frontier_farm'));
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
      // (v1.18) Dos categorías: juguetes (los usan las mascotas) y adornos (sólo decoran). Una pestaña por categoría,
      // con su cuenta; la de arriba sigue contando todo.
      const cats = [['play', 'farm.basket.tab.play'], ['decor', 'farm.basket.tab.decor']], cat = this.basketCat === 'decor' ? 'decor' : 'play';
      const tabs = mk('div', 'bk-tabs');
      tabs.setAttribute('role', 'tablist');
      for (const [id, key] of cats) {
        const ks = T.DISCOVERABLE.filter((k) => T.categoryOf(k) === id), found = ks.filter((k) => D.stateOf(props, k) !== 'undiscovered').length;
        const b = mk('button', 'bk-tab' + (id === cat ? ' on' : ''), tabs, `${t(key)} ${found}/${ks.length}`);
        b.dataset.cat = id;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(id === cat));
        b.onclick = () => { this.basketCat = id; this.renderBasket(); };
      }
      const list = mk('ul', 'bk-list');
      for (const kind of T.DISCOVERABLE.filter((k) => T.categoryOf(k) === cat)) {
        const st0 = D.stateOf(props, kind), known = st0 !== 'undiscovered';
        const st = st0 === 'placed' && placedAt(kind) !== here ? 'elsewhere' : st0; // (v1.20)
        const li = mk('li', 'bk-row' + (known ? '' : ' unknown'), list);
        li.dataset.kind = kind;
        const thumb = mk('span', 'bk-thumb', li);
        if (known) thumb.appendChild(this.toyThumb(kind)); else thumb.innerHTML = window.Icons.svg('question', 14);
        const info = mk('span', 'bk-info', li);
        mk('b', null, info, known ? t(TOY_NAME[kind]) : t('farm.basket.unknown'));
        const stText = st === 'elsewhere' ? t('farm.basket.placedElsewhere', { area: t(AREA_NAME[placedAt(kind)]) })
          : st === 'placed' ? t(twoFarms ? 'farm.basket.placedHere' : 'farm.basket.placed') : st === 'stored' ? t('farm.basket.stored') : t('farm.basket.undiscovered');
        mk('small', 'bk-state ' + (st === 'elsewhere' ? 'placed elsewhere' : st), info, stText);
        const btn = mk('button', 'bk-act', li, st === 'placed' ? t('farm.basket.store') : st === 'stored' ? t('farm.basket.place') : '—');
        btn.disabled = !known || st === 'elsewhere' || (st === 'placed' && !!(T.byKind(this.toys, kind) || {}).appear);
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
      sa.disabled = !placedHere;
      sa.onclick = () => { this.basketMsg = ''; this.storeAll(performance.now()); this.renderBasket(); };
      const pa = mk('button', null, all, t('farm.basket.placeAll'));
      pa.dataset.action = 'placeAll';
      pa.disabled = !c.stored;
      pa.onclick = () => { const r = this.placeAll(performance.now()); this.basketMsg = r.failed ? t('farm.basket.noRoom') : ''; this.renderBasket(); };
      mk('div', 'bk-hint', null, t(c.found ? 'farm.basket.hint' : 'farm.basket.hintEmpty'));
    },
    // Miniatura de un juguete: su primer frame recortado a lo que dibuja, sin suavizar.
    // (v1.18) En la hoja de un tipo a escala (los del bosque), la caja de agarre está en px del mapa: se pasa a px de la hoja.
    toyThumb(kind) {
      const T = window.FarmToys, K = T.KINDS[kind], img = T.images[kind], c = document.createElement('canvas'), S = 28;
      c.width = S; c.height = S;
      const g = c.getContext('2d');
      if (!img || !g) return c;
      const sc = T.scaleOf(kind), [l, r, u, d] = T.GRAB[kind].map((v) => Math.round(v / sc)), w = l + r, h = u + d, k = Math.min(1, S / Math.max(w, h));
      g.imageSmoothingEnabled = k < 1;
      const R0 = K.rows.rest || K.rows[Object.keys(K.rows)[0]], row = R0 ? R0.row : 0, col = T.colsOf(R0)[0];
      g.drawImage(img, col * K.cell + K.anchor[0] - l, row * K.cell + K.anchor[1] - u, w, h, Math.round((S - w * k) / 2), Math.round((S - h * k) / 2), w * k, h * k);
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
      const av = this.activeView();
      if (!av) return null; // (v1.20) mirando una granja vacía
      const now = performance.now(), a = av.agent, side = Math.random() < 0.5 ? -1 : 1;
      const at = kind === 'butterfly' ? { x: a.x + side * 26, y: a.y - 20 } : kind === 'wind' ? { x: a.x + side * 40, y: a.y - 4 } : { x: a.x + side * 34, y: a.y - 8 };
      const ev = this.events.trigger(kind, now, at);
      this.engine.requestRender();
      return ev;
    },

    // Agente de navegación desde el guardado. Partidas viejas (sin farmX), mascotas nuevas o
    // posiciones que ya no son válidas aparecen en el punto transitable más cercano / el spawn.
    loadAgent(pet, index) {
      const spawn = this.map.spawn;
      // (v1.17) En el destino, el lugar guardado de la visita (o la llegada, junto a la terminal de vuelta).
      const saved = this.savedPos(pet) || {};
      let p;
      if (typeof saved.x === 'number' && typeof saved.y === 'number') {
        p = this.nav.walkable(saved.x, saved.y, saved.zone) ? { x: saved.x, y: saved.y, zone: saved.zone } : this.nav.snap(saved.x, saved.y);
      } else {
        const [dx, dy] = SPAWN_OFFSETS[index % SPAWN_OFFSETS.length];
        p = this.nav.snap(spawn.x + dx, spawn.y + dy);
      }
      const agent = { x: p.x, y: p.y, zone: p.zone, path: [] };
      this.saveAgent(pet, agent);
      return agent;
    },

    // (v1.19) Su lugar guardado donde está de verdad: el de casa, o el de su visita (sin pantalla de por medio).
    savedPos(pet) {
      const t = window.Horizons && this.farm && window.Horizons.awayOf(this.farm, pet.id);
      return t ? { x: t.x, y: t.y, zone: t.zone } : { x: pet.farmX, y: pet.farmY, zone: pet.farmZone };
    },
    saveAgent(pet, agent) {
      const x = Math.round(agent.x * 10) / 10, y = Math.round(agent.y * 10) / 10;
      // (v1.17) De visita: su lugar allá va en la visita; el de casa queda como estaba. (v1.19) Según dónde está ella.
      const t = window.Horizons && this.farm && window.Horizons.awayOf(this.farm, pet.id);
      if (t) { if (this.locOf(pet.id) === this.locId) Object.assign(t, { x, y, zone: agent.zone }); return; }
      if (this.locOf(pet.id) !== (this.locId || 'home')) return; // (una vista que quedó de otro lugar no pisa su lugar de casa)
      pet.farmX = x; pet.farmY = y; pet.farmZone = agent.zone;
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
      const hadBehavior = !!v.behavior && v.species != null; // (v1.20.1) una vista de fuera de cámara sigue con lo suyo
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
      // (v1.17) En el destino no se agregan mascotas: en su lugar, volver a casa. (v1.19) La elegida, si está acá.
      if (this.isHome()) this.addBtn = mk('add-pet-btn', 'egg', () => this.addPet());
      else { this.homeBtn = mk('home-btn', 'home', () => this.returnHome(this.hereId())); this.homeBtn.title = t('farm.travel.returnHome'); }
      // (v1.18) Y, si el destino tiene otra sección, el sendero a ella (además de su flecha en el mapa).
      const other = this.otherSection();
      if (other) { this.trailBtn = mk('trail-btn', 'trail', () => this.goSection(this.otherSection())); this.trailBtn.title = t(`farm.trail.go.${other}`); }
      // (v1.20) Con la Granja Pradera abierta: mirar la otra granja y cambiar de granja a la elegida (a la derecha).
      if (this.canObserve('frontier_farm')) {
        this.farmBtn = mk('farm-btn', 'farms', () => this.switchFarm());
        this.moveBtn = mk('move-btn', 'move', () => this.openMove());
        this.updateFarmBtns();
      }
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

    // Sin seguir: sigue a la elegida (v1.19: si está en otro lugar, la cámara va a ese lugar). Siguiendo: pasa a la
    // siguiente mascota (en ciclo, estén donde estén) y la elige; con una sola, deja de seguir. El aviso dice dónde está.
    cycleFollow() {
      const pets = this.farm.pets;
      if (this.follow && pets.length > 1) {
        const i = pets.findIndex((p) => p.id === this.farm.activePetId);
        const next = pets[(i + 1) % pets.length];
        this.GS.setActivePet(next.id, this.farm);
        this.GS.saveFarm(this.farm);
        sfx('select');
        if (window.adminPanel) window.adminPanel.refresh();
        this.setFollow(true);
        const note = { icon: 'follow', text: this.followText(next), priority: 6 };
        if (!this.track(next.id)) this.flashNotice(next.id, note);
        else this.afterTrack = () => this.flashNotice(next.id, note);
        return;
      }
      this.setFollow(!this.follow);
      if (this.follow && this.locOf(this.farm.activePetId) !== this.locId) this.track(this.farm.activePetId);
    },
    // (v1.19) "Siguiendo a Renamon · Bosque de Datos — Ribera": el nombre y dónde está (con todas en casa, sólo el nombre).
    followText(pet) {
      const pets = this.farm.pets, name = window.Notices.label(pet, pets);
      const anyAway = new Set(pets.map((p) => this.locOf(p.id))).size > 1; // (v1.20) repartidas en más de un lugar
      return anyAway ? t('farm.followingAt', { name, where: this.whereText(pet.id) }) : t('farm.following', { name });
    },
    whereText(petId) { return t(`farm.where.${this.locOf(petId)}`); },

    // Cambio de idioma (i18n.js): tooltips de los botones. Los avisos nuevos ya salen en el otro.
    onLangChange() {
      this.updateFollowBtn();
      this.updateAddBtn();
      if (nexusCore()) nexusCore().render(); // (v1.22)
      if (this.basketPanel) this.renderBasket(); // (v1.16)
      if (this.termPanel && !this.movePanel) this.renderTerminal(); // (v1.17)
      if (this.homeBtn) this.homeBtn.title = t('farm.travel.returnHome');
      if (this.trailBtn && this.otherSection()) this.trailBtn.title = t(`farm.trail.go.${this.otherSection()}`);
      this.updateFarmBtns(); // (v1.20)
      if (this.movePanel) this.renderMove();
    },

    // (v1.20) El lugar es por granja: el huevo nuevo vive en la que se ve.
    updateAddBtn() {
      if (!this.addBtn) return;
      const f = this.farmId() || 'home', GS = this.GS, two = this.canObserve('frontier_farm');
      const max = GS.capacityOf ? GS.capacityOf(this.farm, f) : GS.MAX_PETS;
      const full = GS.roomIn ? GS.roomIn(this.farm, f) <= 0 : this.farm.pets.length >= GS.MAX_PETS;
      this.addBtn.classList.toggle('blocked', full);
      const area = t(AREA_NAME[f]);
      this.addBtn.title = full ? (two ? t('farm.fullHere', { area, max }) : t('farm.full', { max })) : two ? t('farm.addHere', { area }) : t('farm.add');
    },

    // ---- Dos granjas (v1.20, A Second Home) ----
    // Botones: mirar la otra granja y cambiar de granja a la elegida (a la derecha de los de siempre).
    updateFarmBtns() {
      const other = this.locId === 'home' ? 'frontier_farm' : 'home';
      let left = 42 + 36 * ((this.addBtn || this.homeBtn ? 1 : 0) + (this.trailBtn ? 1 : 0));
      if (this.farmBtn) { this.farmBtn.style.left = `${left}px`; left += 36; this.farmBtn.title = t('farm.view.go', { area: t(AREA_NAME[other]) }); }
      if (this.moveBtn) { this.moveBtn.style.left = `${left}px`; this.moveBtn.title = t('farm.move.btn'); }
    },
    // Mirar la otra granja (o, desde afuera, la DigiFarm), aunque esté vacía: la cámara va sin mover a nadie y deja de
    // seguir a la elegida (seguirla otra vez la devuelve a donde está ella).
    switchFarm() {
      if (this.transition) return false;
      const to = this.locId === 'home' ? 'frontier_farm' : 'home';
      if (!this.canObserve(to)) return false;
      this.touch();
      this.closeTerminal();
      this.closeBasket();
      this.observe = to;
      this.viewLoc = to;
      if (this.follow) this.setFollow(false);
      sfx('select');
      const r = this.runTransition(() => this.flashNotice(null, { icon: 'farms', priority: 5, text: t('farm.view.at', { area: t(AREA_NAME[to]) }) }));
      return r || true;
    },
    // La bandera de la Granja Pradera (map.flag: una tira de cuadros enteros sobre su lugar del fondo).
    loadFlag() {
      const f = this.map.flag;
      if (!f || !window.loadImage) return;
      this.flagImgs = this.flagImgs || {};
      if (f.src in this.flagImgs) return;
      this.flagImgs[f.src] = null;
      window.loadImage(new URL(`../assets/${f.src}`, window.location.href).href)
        .then((img) => { this.flagImgs[f.src] = img; if (this.engine) this.engine.requestRender(); })
        .catch((e) => console.warn('[farm] sin la bandera de la Pradera: no se anima', e));
    },
    drawFlag(ctx, now, view) {
      const f = this.map.flag, img = f && this.flagImgs && this.flagImgs[f.src];
      if (!img) return;
      const s = view.scale, x = Math.round((f.x - view.camX) * s), y = Math.round((f.y - view.camY) * s);
      if (x > view.width || y > view.height || x + f.w * s < 0 || y + f.h * s < 0) return;
      const fr = Math.floor(now / f.frameMs) % f.frames;
      ctx.drawImage(img, fr * f.w, 0, f.w, f.h, x, y, f.w * s, f.h * s);
    },
    // Panel de mudanza: quién (la elegida), de qué granja a cuál, el lugar que queda allá y Mudarse / Cancelar.
    openMove() {
      this.closeBasket();
      this.closeTerminal();
      const el = document.createElement('div');
      el.id = 'terminal-panel';
      el.className = 'no-drag';
      el.dataset.mode = 'move';
      el.setAttribute('role', 'dialog');
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      document.body.appendChild(el);
      this.termPanel = el;
      this.movePanel = el;
      const active = this.farm.pets.find((p) => p.id === this.farm.activePetId);
      this.termPick = active && !active.dead ? active.id : ((this.farm.pets.find((p) => !p.dead) || {}).id || null);
      this.renderMove();
      sfx('select');
    },
    renderMove() {
      const el = this.movePanel, H = window.Horizons, GS = this.GS;
      if (!el || !H || !H.setHome) return;
      el.innerHTML = '';
      const mk = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; (parent || el).appendChild(e); return e; };
      const head = mk('div', 'tm-head');
      mk('span', 'tm-title', head, t('farm.move.title'));
      el.setAttribute('aria-label', t('farm.move.title'));
      const close = mk('button', 'tm-close', head, '×');
      close.title = t('farm.travel.close');
      close.setAttribute('aria-label', t('farm.travel.close'));
      close.onclick = () => this.closeTerminal();
      const pets = this.farm.pets, ul = mk('ul', 'tm-pets');
      for (const p of pets) {
        const li = mk('li', null, ul), b = mk('button', 'tm-pet' + (p.id === this.termPick ? ' on' : ''), li);
        b.dataset.pet = p.id;
        b.disabled = !!p.dead;
        b.setAttribute('aria-pressed', String(p.id === this.termPick));
        mk('b', null, b, window.Notices.label(p, pets));
        mk('small', null, b, p.dead ? t('farm.move.why.dead') : t(AREA_NAME[this.homeOf(p)]));
        b.onclick = () => { this.termPick = p.id; this.renderMove(); };
      }
      const pick = pets.find((p) => p.id === this.termPick);
      const from = pick ? this.homeOf(pick) : 'home', to = from === 'home' ? 'frontier_farm' : 'home';
      const open = H.reachable(this.farm, 'frontier_farm'), max = H.capacityOf(this.farm, to), room = H.roomIn(this.farm, to);
      const names = { from: t(AREA_NAME[from]), to: t(AREA_NAME[to]) };
      mk('div', 'tm-state ' + (open && room > 0 ? 'ok' : 'locked'), null, !open ? t('farm.move.locked') : room > 0 ? t('farm.move.room', Object.assign({ n: max - room, max }, names)) : t('farm.move.full', names));
      mk('div', 'tm-text', null, pick ? t('farm.move.text', Object.assign({ name: window.Notices.label(pick, pets) }, names)) : '');
      const row = mk('div', 'tm-actions');
      const cancel = mk('button', 'tm-cancel', row, t('farm.travel.cancel'));
      cancel.dataset.action = 'cancel';
      cancel.onclick = () => this.closeTerminal();
      const go = mk('button', 'tm-go', row, t('farm.move.confirm'));
      go.dataset.action = 'move';
      go.disabled = !pick || pick.dead || !open || room <= 0 || (GS && GS.roomIn && GS.roomIn(this.farm, to) <= 0);
      go.onclick = () => { if (pick) this.changeHome(pick.id, to); };
    },
    // Se muda: su granja cambia ya (Horizons.setHome; con lugar allá) y su cama se arma en la nueva. Si está en su casa
    // vieja, camina a la terminal que lleva a la nueva y se va (como volver a casa); de visita en otro lado, sigue allá
    // y después vuelve a la nueva. { ok, why }.
    changeHome(petId, to) {
      const H = window.Horizons, pet = this.farm.pets.find((p) => p.id === petId);
      if (!H || !H.setHome || !pet || pet.dead) return { ok: false, why: 'missing' };
      const r = H.setHome(this.farm, petId, to);
      if (!r.ok) { if (this.movePanel) this.renderMove(); return r; }
      this.closeTerminal();
      if (this.GS) this.GS.saveFarm(this.farm);
      this.syncMats(); // su cama deja esta granja (si es la vieja); en la nueva se arma al verla
      this.updateAddBtn();
      sfx('select');
      this.flashNotice(petId, { icon: 'home', priority: 6, text: t('farm.move.done', { name: window.Notices.label(pet, this.farm.pets), to: t(AREA_NAME[to]) }) });
      const tv = H.awayOf(this.farm, petId);
      if (tv && tv.homeward) this.returnHome(petId);
      else if (this.locOf(petId) !== this.locId || !this.views.has(petId)) this.syncViews();
      if (window.adminPanel) window.adminPanel.refresh();
      return r;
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
      const f = this.farmId() || 'home', pet = this.GS.addPet(this.farm, f); // (v1.20) en la granja que se ve
      // Respuesta a un click: se muestra aunque haya otro aviso.
      if (!pet) {
        const max = this.GS.capacityOf ? this.GS.capacityOf(this.farm, f) : this.GS.MAX_PETS;
        this.flashNotice(null, { icon: 'egg', text: this.canObserve('frontier_farm') ? t('farm.fullHere', { area: t(AREA_NAME[f]), max }) : t('farm.max', { max }), priority: 6 });
        return;
      }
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
      this.focusShot = null; // (v1.17) la cámara vuelve a quien la maneja
      if (this.idleCamOn) { this.idleCamOn = false; this.shot = null; this.updateFollowBtn(); }
    },

    // Lo que se puede mirar ahora y cuánto interesa: [{ key, score, x, y }] (px del mapa).
    // Encuentro (las dos en cuadro) > caminar o animarse > de visita > quieta (la elegida un poco más).
    candidates(now) {
      const out = [], inEnc = new Set();
      // (v1.16) Una anomalía que se reconstruye (o un juguete que sale de la canasta) es lo más interesante un rato.
      for (const f of this.digiFx || []) if (f.type === 'materialize' && now < f.start + f.ms + 1500) out.push({ key: `disc:${f.kind}`, score: f.big ? 4.5 : 3.5, x: f.x, y: f.big ? f.y - 16 : f.y });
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
      const viewW = width / VIEW_SCALE, viewH = height / VIEW_SCALE;
      // (v1.18) En el bote, al bote. (v1.19) Sin nadie en el lugar (la última acaba de irse), la cámara queda donde está.
      const core = nexusCore() ? nexusCore().framed() : null; // (v1.22) en el núcleo: a ella, arriba del panel
      const av = core || this.activeView(), map = this.map;
      const a = !av ? (this.cam ? { x: this.cam.x + viewW / 2, y: this.cam.y + CAMERA.headOffset + viewH / 2 } : map.spawn) : av.ridePose ? { x: av.ridePose.x, y: av.ridePose.y } : av.agent;
      if (!this.idleCamOn && !this.drag && !this.pan && now - this.lastInputAt >= IDLE_CAM.delayMs) {
        this.idleCamOn = true;
        this.updateFollowBtn();
      }
      // (v1.17) Una terminal que se materializa: la cámara va a mirarla un rato (cualquier input la devuelve).
      if (this.focusShot && now >= this.focusShot.until) this.focusShot = null;
      if (!core) this.visitPlace(now); // (v1.19) la automática, a veces, a otro lugar ocupado
      const shot = this.focusShot || (this.idleCamOn && !core ? this.pickShot(now) : null);
      const focus = shot || a;
      const target = { x: focus.x - viewW / 2, y: focus.y - CAMERA.headOffset - viewH / 2 + (core ? CAMERA.coreLift : 0) };
      const tx = Math.max(0, Math.min(map.width - viewW, target.x)), ty = Math.max(0, Math.min(map.height - viewH, target.y));
      const held = this.drag && this.drag.moved && this.drag.view === this.activeView();
      let chase = (this.follow || !!core) && !held;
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
      if (nexusCore()) nexusCore().refresh(); // (v1.22) su panel, al día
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
      if (this.offscreen) return false; // (v1.20.1) el lugar que se simula no es el que se ve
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
      const iconSize = window.Icons.SIZE * ICON_PX, pad = 6 + iconSize + 5 + 8;
      // (v1.18) Si no entra en una línea (nombre largo, aviso largo), se parte en dos líneas parejas.
      let lines = [n.text];
      if (pad + ctx.measureText(n.text).width > width - 8) {
        const words = n.text.split(' ');
        let best = null;
        for (let i = 1; i < words.length; i++) {
          const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), m = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
          if (!best || m < best.m) best = { a, b, m };
        }
        if (best) lines = [best.a, best.b];
      }
      const lineH = 13, textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const w = Math.ceil(pad + textW), h = Math.max(iconSize, lines.length * lineH) + 8;
      const x = Math.round(Math.max(4, Math.min(width - w - 4, cx - w / 2)));
      const y = Math.round(Math.max(36, headY - h - 8)); // debajo de los botones de arriba
      const tail = Math.max(x + 8, Math.min(x + w - 8, cx));
      ctx.fillStyle = '#101b2bea';
      ctx.strokeStyle = '#8bd4d6';
      ctx.beginPath();
      ctx.roundRect(x + 0.5, y + 0.5, w, h, 6);
      ctx.moveTo(tail - 5, y + h + 0.5); ctx.lineTo(tail, y + h + 6); ctx.lineTo(tail + 5, y + h + 0.5);
      ctx.fill(); ctx.stroke();
      window.Icons.draw(ctx, n.icon, x + 6, y + Math.round((h - iconSize) / 2), ICON_PX);
      ctx.fillStyle = '#e8fbfb';
      ctx.textBaseline = 'middle';
      lines.forEach((l, i) => ctx.fillText(l, x + 6 + iconSize + 5, y + h / 2 + 1 + (i - (lines.length - 1) / 2) * lineH));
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
      const map = this.map;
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
      const z = this.map.zones[zone], v = this.views && this.activeView();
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
      const depth = (v) => (v.ridePose ? v.ridePose.depth : v.agent.y); // (v1.18) a bordo: la del bote
      const front = [...this.views.values()].filter((v) => v.drawn).sort((a, b) => depth(b) - depth(a));
      for (const v of front) {
        const d = v.drawn;
        if (x < d.x || x >= d.x + d.w || y < d.y || y >= d.y + d.h) continue;
        const alpha = alphaOf(v.sheet);
        if (!alpha) return v;
        const k = d.w / d.rect.w; // la escala con que se dibujó (v1.18: a bordo, achicada)
        let sx = Math.floor((x - d.x) / k);
        const sy = Math.floor((y - d.y) / k);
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
      const v = e.button === 0 && !this.transition ? this.petAt(x, y) : null;
      if (v && nexusCore() && !nexusCore().release(v.pet.id)) return; // (v1.22) transformándose: no se la levanta
      if (v) {
        this.closeBasket(); // (v1.16)
        this.closeTerminal(); // (v1.17)
        this.stopWalking(v, performance.now()); // el arrastre manda: corta paseo, animación o encuentro
        v.held = true;
        const f = v.ridePose && v.drawn ? v.drawn.feet : this.toScreen(v.agent.x, v.agent.y); // (v1.18) en el bote: desde donde se la ve
        this.drag = { view: v, start: { x, y }, offset: { dx: x - f.x, dy: y - f.y }, moved: false };
        return;
      }
      if (this.transition) return; // (v1.17) viajando: nada se toca hasta que termina
      // (v1.17) Una terminal: no se agarra; un click (sin arrastrar) abre su panel. Arrastrar desde ella mueve la cámara.
      const term = e.button === 0 ? this.terminalAtPoint(x, y, e.pointerType === 'touch' ? TOUCH_PAD : 0) : null;
      if (term) {
        this.closeBasket();
        this.pan = { x, y, camX: this.cam.x, camY: this.cam.y, moved: false, terminal: term };
        return;
      }
      // (v1.18) Un sendero: igual, un click (sin arrastrar) lleva a la otra sección.
      const trail = e.button === 0 ? this.trailAtPoint(x, y, e.pointerType === 'touch' ? TOUCH_PAD : 0) : null;
      if (trail) {
        this.closeBasket();
        this.closeTerminal();
        this.pan = { x, y, camX: this.cam.x, camY: this.cam.y, moved: false, trail };
        return;
      }
      // (v1.22) El Núcleo de Evolución: un click (sin arrastrar) lleva ahí a la elegida y abre su panel.
      if (e.button === 0 && this.coreAtPoint(x, y)) {
        this.closeBasket();
        this.closeTerminal();
        this.pan = { x, y, camX: this.cam.x, camY: this.cam.y, moved: false, core: true };
        return;
      }
      // (v1.18, H2) El bote o el muelle: un click (sin arrastrar) invita a la que está de visita a dar una vuelta.
      const boat = e.button === 0 ? this.boatAtPoint(x, y, e.pointerType === 'touch' ? TOUCH_PAD : 0) : null;
      if (boat) {
        this.closeBasket();
        this.closeTerminal();
        this.pan = { x, y, camX: this.cam.x, camY: this.cam.y, moved: false, boat };
        return;
      }
      // (v1.14) Después de las mascotas, los juguetes (salvo la canasta, que es decoración).
      const toy = e.button === 0 ? this.toyAtPoint(x, y, e.pointerType === 'touch' ? TOUCH_PAD : 0) : null; // con el dedo, más margen
      if (toy && this.startToyDrag(toy, x, y)) return;
      this.closeBasket(); // (v1.16) tocar otra cosa cierra el panel de la canasta (agarrar un juguete no)
      this.closeTerminal(); // (v1.17) y el de viaje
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
      else if (e && e.pointerType === 'mouse' && e.target === c && this.cam && (this.terminalAtPoint(x, y) || this.trailAtPoint(x, y) || this.boatAtPoint(x, y) || this.coreAtPoint(x, y))) cur = 'pointer'; // (v1.17, v1.18)
      if (c.style.cursor !== cur) c.style.cursor = cur;
      // (v1.18) El sendero bajo el mouse muestra a dónde lleva.
      const mouse = e && e.pointerType === 'mouse' && e.target === c && !this.pan && !this.drag;
      const hover = mouse ? this.trailAtPoint(x, y) : null;
      if (hover !== (this.trailHover || null)) { this.trailHover = hover; if (this.engine) this.engine.requestRender(); }
      if (nexusCore() && nexusCore().setHover(mouse && this.cam && this.coreAtPoint(x, y)) && this.engine) this.engine.requestRender(); // (v1.22)
      // (v1.20.1) Y la terminal bajo el mouse se enciende un poco y dice a dónde lleva.
      const th = mouse && this.cam ? this.terminalAtPoint(x, y) : null, area = th ? th.area : null;
      if (area !== (this.termHover || null)) { this.termHover = area; if (this.engine) this.engine.requestRender(); }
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
      if (this.pan) {
        const term = !this.pan.moved && this.pan.terminal; // (v1.17) click en una terminal: su panel
        const trail = !this.pan.moved && this.pan.trail; // (v1.18) click en un sendero: a la otra sección
        const boat = !this.pan.moved && this.pan.boat; // (v1.18, H2) click en el bote o el muelle: un paseo
        const core = !this.pan.moved && this.pan.core; // (v1.22)
        this.pan = null;
        if (core) nexusCore().click(this);
        if (term) { if (this.termPanel && this.termArea === term.area) this.closeTerminal(); else this.openTerminal(term); }
        if (trail) this.goSection(trail.to);
        if (boat) this.rideBoat();
        return;
      }
      if (this.toyDrag) { this.endToyDrag(performance.now()); return; } // (v1.14)
      if (this.bedDrag) { this.endBedDrag(performance.now()); return; }
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      const v = d.view;
      v.held = false;
      if (d.moved) {
        const onCore = this.coreAtPoint((v.agent.x - this.camX) * VIEW_SCALE, (v.agent.y - this.camY) * VIEW_SCALE); // (v1.22)
        // Soltada sobre agua, roca, cabaña…: queda en el punto transitable más cercano.
        const p = this.nav.snap(v.agent.x, v.agent.y);
        Object.assign(v.agent, { x: p.x, y: p.y, zone: p.zone, path: [] });
        this.saveAgent(v.pet, v.agent);
        const now = performance.now();
        const land = this.landOn(v, now); // (v1.11) aterrizaje: cama, pasto o rebote (un solo evento)
        this.GS.saveFarm(this.farm);
        v.nextWalkAt = now + rand(...PAUSE_MS);
        // (v1.20.3) Soltada junto al monumento del bosque: va a tocarlo (petBehavior.petLanded).
        if (land !== 'bed' && this.brain && this.brain.petLanded) this.brain.petLanded(v, [...this.views.values()], now);
        if (onCore) nexusCore().request(this, v.pet.id); // (v1.22) soltarla en la plataforma abre el Núcleo de Evolución
      } else {
        // Click: la elige y abre su detalle.
        this.GS.setActivePet(v.pet.id, this.farm);
        sfx('select');
        this.engine.setScreen('detail');
      }
    },

    onKeyDown(e) {
      this.touch();
      if (e.code === 'Escape' && nexusCore() && nexusCore().escape()) return; // (v1.22)
      if (nexusCore() && (nexusCore().holdsFocus() || nexusCore().animating())) return; // Enter en su panel, o a mitad de la animación
      if (this.basketPanel && e.code === 'Escape') { this.closeBasket(); return; } // (v1.16)
      if (this.termPanel && e.code === 'Escape') { this.closeTerminal(); return; } // (v1.17)
      if (this.basketPanel && this.basketPanel.contains(document.activeElement)) return; // Enter en un botón del panel
      if (this.termPanel && this.termPanel.contains(document.activeElement)) return;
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
      if ((active && (!v.mapOnly || v.walking || v.acting || v.celebrating || (v.ridePose && v.ridePose.walking))) || sleepAnim) v.anim.update(now);
      // (v1.12) Una acción compartida en curso se dibuja desde su reloj (la misma que ve el panel).
      const rect = this.sharedRect(v, now) || v.anim.currentRect();
      if (!rect) return null;
      // El rebote sólo para sprites viejos de frente; los que tienen walkFacing ya traen el movimiento.
      // Los huevos tampoco: su idle ya es un bamboleo.
      const bob = active && !this.facing(v) && !window.PetCore.isEgg(s) ? Math.sin(((now - v.bobStart) / 1000) * Math.PI) * 3 : 0;
      // (v1.18, H2) En el muelle o el bote se dibuja donde va (su lugar sigue en la playa), a su escala de a bordo.
      const rp = v.ridePose, feet = rp ? this.toScreen(rp.x, rp.y) : this.toScreen(v.agent.x, v.agent.y);
      const w = rect.w * v.scale * (rp ? rp.scale : 1), h = rect.h * v.scale * (rp ? rp.scale : 1);
      // Altura sobre el suelo: la del arrastre o la del vuelo, la mayor (las dos usan la sombra de abajo).
      const fly = v.fly ? v.fly * (FLY_PX + Math.sin(((now - v.bobStart) / FLY_BOB_MS) * 2 * Math.PI) * FLY_BOB_PX) : 0;
      const lift = Math.round((Math.max((v.lift || 0) * LIFT_PX, fly) + (rp ? rp.lift : 0)) * VIEW_SCALE);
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
      if (!this.bg || !this.views) return; // (v1.19) un lugar puede quedar un instante sin nadie (la última se va)
      const dt = Math.min(0.1, (now - (this.lastRender || now)) / 1000);
      this.lastRender = now;
      const views = [...this.views.values()].filter((v) => v.anim && v.sheet); // (v1.20.1) una de fuera de cámara, con su sprite
      this.simulateOffscreen(now); // (v1.20.1) los otros lugares ocupados siguen vivos, sin dibujarse
      if (window.PetBehavior.warmGrids) window.PetBehavior.warmGrids(this.nav, 3); // (v1.20.1) las rutas de este lugar, de a poco
      this.updateLift(dt);
      this.updateBeds(now);
      this.updateToysBack(now); // (v1.14)
      this.syncShared(views, now); // (v1.12) antes del comportamiento: una acción en curso manda
      this.brain.update(views, now, dt);
      this.updateBoat(views, now); // (v1.18, H2) la pasajera del bote, después del cerebro y antes de la cámara
      if (nexusCore()) nexusCore().update(now); // (v1.22) la que usa el Núcleo de Evolución
      this.updateDepartures(now); // (v1.19) las que tocaron su salida se van
      this.ghosts = (this.ghosts || []).filter((g) => now < g.start + WARP.ms);
      const warping = this.ghosts.length > 0 || views.some((v) => v.warpIn != null && now - v.warpIn < WARP.ms);
      this.effects.prune(now);
      const camMoving = this.updateCamera(width, height, dt, now);
      // Cámara alineada a píxeles de pantalla para que el fondo no tiemble.
      this.camX = Math.round(this.cam.x * VIEW_SCALE) / VIEW_SCALE;
      this.camY = Math.round(this.cam.y * VIEW_SCALE) / VIEW_SCALE;
      this.viewW = width / VIEW_SCALE; this.viewH = height / VIEW_SCALE; // px del mapa a la vista
      const light = this.world ? this.world.light() : null;
      // (v1.8) Microeventos: con la cámara ya ubicada, para que aparezcan donde se está mirando.
      if (this.map.wildlife !== false) this.events.update(now, { night: light ? light.night : 0, view: { camX: this.camX, camY: this.camY, w: this.viewW, h: this.viewH }, pets: views.map((v) => v.agent) });
      // Sólo informa la posición: el volumen del agua lo ajusta el audio por su cuenta.
      // (v1.18) El agua es la del lugar (setPlace al entrar): las cascadas en casa, el río en el bosque.
      if (window.audioManager) window.audioManager.setListener(this.camX + width / VIEW_SCALE / 2, this.camY + height / VIEW_SCALE / 2);
      const pressing = this.mats.some((m) => now - m.pressAt < 600); // (v1.8) la manta cediendo
      const toysBusy = window.FarmToys && window.FarmToys.busy(this.toys, now); // (v1.14) pelota rodando, golpe, arrastre
      // (v1.16) Descubrimientos: una reconstrucción o la canasta a medio guardar piden fluidez; la anomalía, sólo efectos.
      const D = window.FarmDiscovery, anomaly = this.anomaly();
      if (D) this.digiFx = D.pruneFx(this.digiFx, now);
      const discBusy = D && (D.fxBusy(this.digiFx, now) || (this.toyDrag && this.toyDrag.over));
      // Fuera de cuadro, la anomalía no pide frames (en reposo quedan los del motor).
      const anomalySeen = anomaly && anomaly.x > this.camX - 20 && anomaly.x < this.camX + this.viewW + 20 && anomaly.y > this.camY - 10 && anomaly.y < this.camY + this.viewH + 30;
      const termBusy = !!(this.termShow || this.transition) || !!(window.ForestAttractions && window.ForestAttractions.busy(this.attractions, now)); // (v1.17; v1.18 el monumento encendido)
      const swarmSeen = !!(window.ForestAttractions && this.map.swarm && window.ForestAttractions.swarmVisible(this.map.swarm, { camX: this.camX, camY: this.camY, scale: VIEW_SCALE, width, height }, light)); // (v1.18)
      this.fps = views.some((v) => v.walking || v.acting || v.celebrating || v.fly) || camMoving || toysBusy || discBusy || termBusy || warping || (nexusCore() && nexusCore().animating()) ? MOVING_FPS
        : this.effects.list.length || this.events.list.length || pressing || anomalySeen || swarmSeen || this.termsSeen(now) ? EFFECTS_FPS : null;
      // (v1.22.3) El fondo en reposo pide lo justo para verse fluido.
      const idleFps = Math.max(window.NexusAmbience ? window.NexusAmbience.fps(this.map) : 0, window.MapIdle ? window.MapIdle.fps(this.map) : 0);
      if (idleFps > (this.fps || 0)) this.fps = idleFps;
      // Capas (v1.6): el mundo se tiñe con la luz del momento; las señales para el jugador (marca de
      // la elegida, popó, íconos, avisos) y las luces (ventanas, luciérnagas) van sin teñir.
      //   fondo + agua/bandera → mariposas → tinte → ventanas → suelo → mascotas (teñidas aparte)
      //   → luciérnagas → debug → íconos y avisos
      // (v1.18) anchors: el pasto del lugar para mariposas y luciérnagas (en casa, las de FarmAmbient).
      const A = window.FarmAmbient, view = { camX: this.camX, camY: this.camY, scale: VIEW_SCALE, width, height, anchors: this.isMainFarm() ? null : this.map.fireflies };
      const bk = this.map.imageScale || 1; // (v1.22) un fondo con más resolución que el mapa
      ctx.drawImage(this.bg, this.camX * bk, this.camY * bk, (width / VIEW_SCALE) * bk, (height / VIEW_SCALE) * bk, 0, 0, width, height);
      const N = this.map.fx ? window.NexusAmbience : null, core = N && nexusCore(); // (v1.22) el Nexo Digital
      if (window.MapIdle) window.MapIdle.draw(ctx, this.map, now, view, light); // (v1.22.2) viento, agua y nubes
      if (N) N.drawOverlay(ctx, this.map, view);
      const home = this.isMainFarm(); // (v1.20) la DigiFarm: sus cascadas, bandera y ventanas
      if (home) A.draw(ctx, now, view); // (v1.17) bandera y cascadas: sólo existen en la granja
      else { this.drawFlag(ctx, now, view); A.drawRipples(ctx, now, view, this.map.waterRipples, this.map.waterColors); } // (v1.20) la bandera de la Pradera; (v1.20.1) las ondas de su agua
      if (home || view.anchors) A.drawButterflies(ctx, now, view, light); // (v1.18) en el bosque, sobre su pasto
      const tinted = A.tint(ctx, width, height, light);
      if (home) A.drawWindows(ctx, view, light);
      if (N) N.draw(ctx, this.map, now, view, core ? core.power(now) : 0); // (v1.22) sus luces, sin teñir
      if (core) core.drawGround(ctx, this.map, now, view);

      // Profundidad: se dibuja de atrás (pies más arriba) hacia adelante.
      const sorted = views.slice().sort((a, b) => a.agent.y - b.agent.y);
      for (const v of sorted) v.drawn = this.layout(v, now);
      const size = window.Icons.SIZE * ICON_PX;
      const many = this.views.size > 1; // (v1.17) las que están en este lugar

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
      const FA = window.ForestAttractions; // (v1.18) la manta del picnic y el muelle: en el suelo, como las mantas
      if (FA) { FA.drawGround(sctx, this.attractions, now, view); FA.drawWake(sctx, this.attractions, now, view); } // (v1.18) y la estela del bote
      for (const it of fxItems) if (it.e.layer === 'ground') FX.draw(sctx, it, view);
      const items = sorted.map((v) => ({ y: v.ridePose ? v.ridePose.depth : v.agent.y, v })); // (v1.18) a bordo: entre el casco y su borda
      for (const it of fxItems) if (it.e.layer !== 'ground') items.push({ y: it.e.y, fx: it });
      for (const g of this.ghosts) items.push({ y: g.y, ghost: g }); // (v1.19) las que se están yendo
      for (const it of P.flowerItems(this.map.flowers || [], now, view, (x, y, t) => this.events.gustAt(x, y, t))) items.push({ y: it.y, prop: it });
      // (v1.14) Juguetes: por su base, delante o detrás de las mascotas; el molinillo gira más rápido con el viento.
      // La pelota se dibuja un poco "adelante": quien la patea se para justo detrás (y + 1) y un sprite grande la
      // tapaba. Un juguete que se está arrastrando, encima de todo (que no se pierda detrás de una mascota).
      if (window.FarmToys) for (const it of window.FarmToys.items(this.toys, now, view, (x, y, t) => this.events.gustAt(x, y, t), { night: light ? light.night : 0 })) {
        const t = it.toy, y = t && t.moving ? Infinity : it.y + (t && t.kind === 'ball' ? BALL_DEPTH : 0);
        items.push({ y, prop: it });
      }
      if (FA) for (const it of FA.items(this.attractions, now, view)) items.push({ y: it.y, prop: it }); // (v1.18) el monumento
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
      // (v1.17) Terminales (por su base, como un objeto más) y, mientras una aparece, su anomalía previa.
      const W = window.WorldTerminals;
      if (W) {
        for (const tm of this.terms || []) { const it = W.item(tm, now, view, this.termGlow(tm, now)); if (it) items.push({ y: it.y, prop: it }); }
        const sh = this.termShow, def = sh && (this.terms || []).find((tm) => tm.area === sh.area);
        if (def && now < sh.fxAt + 300) {
          const it = W.anomalyItem(Object.assign({ bornAt: sh.start }, def), now, view, Math.min(1, (now - sh.start) / (sh.fxAt - sh.start)));
          if (it) items.push({ y: it.y, prop: it });
        }
      }
      items.sort((p, q) => p.y - q.y || (p.v ? 0 : 1) - (q.v ? 0 : 1)); // estable: mascotas en su orden
      for (const it of items) {
        if (it.prop) { it.prop.draw(sctx); continue; }
        if (it.fx) { FX.draw(sctx, it.fx, view); continue; }
        if (it.ghost) { this.drawGhost(sctx, it.ghost, now, view); continue; }
        const v = it.v, d = v.drawn;
        if (!d) continue;
        // (v1.19) Recién llegada: se arma en franjas.
        if (v.warpIn != null) {
          const k = (now - v.warpIn) / WARP.ms;
          if (k < 1) { this.drawWarp(sctx, v.sheet, d, k, false, now, view, v.agent); continue; }
          v.warpIn = null;
        }
        if (core && core.morphing(v)) { core.drawPet(sctx, v, d, now); continue; } // (v1.22)
        sctx.save();
        if (v.pet.dead) { sctx.filter = 'grayscale(1)'; sctx.globalAlpha = 0.6; }
        if (d.flip) { sctx.translate(d.x * 2 + d.w, 0); sctx.scale(-1, 1); }
        sctx.drawImage(v.sheet, d.rect.x, d.rect.y, d.rect.w, d.rect.h, d.x, d.y, d.w, d.h);
        sctx.restore();
      }
      if (tinted) this.flushSpriteLayer(ctx, light);
      if (this.toyDrag && this.toyDrag.over) this.drawBasketTarget(ctx, now); // (v1.16) sin teñir: se lee de noche
      if (home || view.anchors) A.drawFireflies(ctx, now, view, light); // (v1.18) también en el bosque
      if (FA) { FA.drawLights(ctx, this.attractions, now, view); FA.drawSwarm(ctx, this.map.swarm, now, view, light); } // (v1.18) sin teñir
      if (window.FarmToys && window.FarmToys.drawLights) window.FarmToys.drawLights(ctx, this.toys, now, view, { night: light ? light.night : 0 }); // (v1.18) burbujas, chispas y la linterna
      this.events.draw(ctx, now, view, light); // (v1.8) mariposa curiosa (vuela por encima) y luciérnagas
      if (core) core.drawParticles(ctx, this.map, now, view); // (v1.22)
      this.drawTrails(ctx, now); // (v1.18)
      this.drawTermLabel(ctx); // (v1.20.1) a dónde lleva la terminal bajo el mouse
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
      this.drawTransition(ctx, width, height, now); // (v1.17) encima de todo
    },
    // (v1.19) Irse o llegar en pantalla: el sprite en franjas horizontales que se apagan (o encienden) de a una, al
    // azar, con un corrimiento y una raya cian en el borde de cada una, y fragmentos de datos alrededor (los de las
    // anomalías). k: 0 … 1. out: se va. d: dónde se dibuja (como layout). feet: sus pies (px del mapa).
    drawWarp(g, img, d, k, out, now, view, feet) {
      if (!img || !d) return;
      const S = WARP.cell * VIEW_SCALE, rows = Math.max(1, Math.ceil(d.h / S));
      const hash = (i) => { const x = Math.sin(i * 91.7 + 7.3) * 43758.5453; return x - Math.floor(x); };
      g.save();
      if (d.flip) { g.translate(d.x * 2 + d.w, 0); g.scale(-1, 1); }
      for (let i = 0; i < rows; i++) {
        const r = hash(i), edge = out ? r - k : k * 1.15 - r;
        if (edge < 0) continue;
        const sy = i * S, sh = Math.min(S, d.h - sy), sy0 = (sy / d.h) * d.rect.h, sh0 = (sh / d.h) * d.rect.h;
        const fresh = edge < 0.12, dx = fresh ? Math.round((hash(i + Math.floor(now / 60)) - 0.5) * 3) * VIEW_SCALE : 0;
        g.globalAlpha = fresh ? 0.75 : 1;
        g.drawImage(img, d.rect.x, d.rect.y + sy0, d.rect.w, sh0, d.x + dx, d.y + sy, d.w, sh);
        if (fresh) { g.globalAlpha = 0.45; g.fillStyle = '#7ff6ff'; g.fillRect(d.x + dx + d.w * 0.2, d.y + sy, d.w * 0.6, VIEW_SCALE); }
      }
      g.restore();
      const D = window.FarmDiscovery;
      if (D && D.draw && feet) {
        g.save();
        D.draw.fragments(g, view, feet.x, feet.y - d.h / VIEW_SCALE / 3, now, 1 - Math.abs(0.5 - k), 12, out ? 1.2 + 1.5 * k : 2.7 - 1.5 * k);
        g.restore();
      }
    },
    // (v1.19) Se va de este lugar a la vista: queda su imagen, que se desarma (las del lugar ya no la tienen).
    warpOut(v) {
      const d = v.drawn;
      if (!d || !v.sheet) return;
      const now = performance.now(), feet = v.ridePose ? { x: v.ridePose.x, y: v.ridePose.y } : { x: v.agent.x, y: v.agent.y };
      this.ghosts = this.ghosts || [];
      this.ghosts.push({ sheet: v.sheet, rect: d.rect, w: d.w, h: d.h, flip: d.flip, lift: d.lift, x: feet.x, y: feet.y, start: now });
      if (this.engine) this.engine.requestRender();
    },
    drawGhost(g, gh, now, view) {
      const f = this.toScreen(gh.x, gh.y), k = Math.min(1, (now - gh.start) / WARP.ms);
      const d = { rect: gh.rect, w: gh.w, h: gh.h, flip: gh.flip, x: Math.round(f.x - gh.w / 2), y: Math.round(f.y - gh.h - gh.lift) };
      this.drawWarp(g, gh.sheet, d, k, true, now, view, { x: gh.x, y: gh.y });
    },
    // (v1.17) ¿Hay una terminal en cuadro? Late a 6 fps: pide los frames de efectos (no los de movimiento).
    // (v1.18) Las flechas de un sendero también, sólo encendidas (el mouse, una que se va por ahí) o con la anomalía del
    // otro lado. (v1.20.2) Las terminales, siempre: a los ~8 fps del motor en reposo sus 6 fps se ven a los saltos.
    termsSeen(now) {
      return (this.terms || []).some((tm) => this.inView(tm.x, tm.y - 20, 24))
        || (this.isHome() ? [] : this.map.trails || []).some((tr) => this.inView(tr.x, tr.y, 30) && (this.trailLit(tr) || this.anomalyBeyond(tr)));
    },
    // (v1.20.1) Cuánto está encendida una terminal (0 … 1): lo que pide ahora (target) y, para que no salte, un acercamiento
    // suave a eso. Encendida por el mouse (hover), su panel abierto, una mascota que mira la terminal, una que camina a
    // viajar por ella (más cuanto más cerca) y del todo al tocarla (la activación de siempre).
    termGlow(tm, now) {
      let target = 0;
      if (this.termHover === tm.area) target = 0.55;
      if (this.termPanel && this.termArea === tm.area) target = Math.max(target, 0.6);
      for (const v of (this.views || new Map()).values()) {
        const vis = v.behavior && v.behavior.visit, poi = vis && vis.poi;
        if (!poi) continue;
        if (poi.gate && poi.gate.kind === 'terminal' && poi.gate.area === tm.area) {
          if (vis.phase === 'stay') { target = 1; break; }
          const d = Math.hypot(v.agent.x - tm.x, v.agent.y - tm.y);
          target = Math.max(target, 0.2 + 0.75 * Math.max(0, Math.min(1, 1 - (d - 16) / 110)));
        } else if (poi.activity === 'terminal' && poi.area === tm.area && vis.phase === 'stay') target = Math.max(target, 0.35);
      }
      const g = (this.termGlows = this.termGlows || {}), cur = g[tm.area] || { v: 0, at: now };
      const k = Math.min(1, Math.max(0, now - cur.at) / 1000 * 3); // ~1/3 s para acomodarse
      cur.v += (target - cur.v) * k; cur.at = now;
      if (Math.abs(cur.v - target) < 0.01) cur.v = target;
      g[tm.area] = cur;
      return cur.v;
    },
    // La terminal bajo el mouse: su destino en una etiqueta chica sobre ella (como la de los senderos; sin teñir).
    drawTermLabel(ctx) {
      const tm = this.termHover && (this.terms || []).find((x) => x.area === this.termHover && !x.appear);
      if (!tm || !this.inView(tm.x, tm.y - 20, 24)) return;
      // Afuera, la de vuelta lleva a la casa de cada una ("Volver a casa"); en una granja, el nombre del destino.
      const label = t(!this.isHome() && tm.area === 'home' ? 'farm.travel.home' : AREA_NAME[tm.area] || 'farm.travel.area.special'), f = this.toScreen(tm.x, tm.y - 34);
      ctx.save();
      ctx.font = NOTICE_FONT;
      const w = Math.ceil(ctx.measureText(label).width) + 10, x = Math.round(Math.min(Math.max(f.x - w / 2, 2), ctx.canvas.width - w - 2)), y = Math.round(f.y - 18);
      ctx.fillStyle = '#101b2be6'; ctx.fillRect(x, y, w, 16);
      ctx.fillStyle = '#7ff6ff'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + 5, y + 8);
      ctx.restore();
    },
    // (v1.20.1) Un sendero encendido: el mouse encima, o una mascota que camina a irse por él.
    trailLit(tr) {
      if (this.trailHover === tr) return true;
      for (const v of (this.views || new Map()).values()) {
        const poi = v.behavior && v.behavior.visit && v.behavior.visit.poi;
        if (poi && poi.gate && poi.gate.kind === 'trail' && poi.gate.to === tr.to) return true;
      }
      return false;
    }
  };

  window.farmScreen = screen;
})();
