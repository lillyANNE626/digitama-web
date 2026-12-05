// Audio de la app (v1.6.2): un solo lugar para los tres canales y sus volúmenes.
//
//   BGM       world/farmMusic.js (Hometown de día / Where Time Stands Still de noche), con el volumen de acá.
//   SFX       sonidos cortos de eventos reales: elegir mascota, cuidados, encuentro completo,
//             evolución. Uno por evento; el mismo sonido no se repite dentro de COOLDOWN_MS.
//             (v1.7.1) Las actividades de la granja suman chapuzón, rebote y roce de vegetación.
//             Lo que la mascota hace sola es "autónomo" (play(name, { auto: true })): suena más
//             bajo, respeta una pausa global entre autónomos (AUTO.gapMs) y no repite el mismo antes
//             de AUTO.repeatMs. Como cada efecto tiene un solo reproductor y repeatMs es más largo
//             que el clip más largo (0.6 s), nunca suenan dos iguales a la vez.
//   Ambiente  loop de agua cuyo volumen sale de la distancia entre el centro de la cámara de la
//             granja y las cascadas (px del mapa), con transición suave. Fuera de la granja, calla.
//
// Preferencias en farm.world.audio = { on, master, bgm, sfx, ambient } (0 … 1), guardadas con la
// granja. Sin preferencia previa arranca silenciado (on: false); una partida que ya tenía volumen
// de música (v1.6.1, world.music) la conserva y queda con sonido (la migración está en state.js).
//
// Nada de esto corre en render(): la granja sólo informa dónde está la cámara (setListener) y el
// fundido del ambiente usa un intervalo corto que existe sólo mientras el volumen cambia. Con la
// ventana oculta o la app en pausa, todo calla y los loops retoman desde donde estaban.
(function () {
  const DEFAULTS = { on: false, master: 0.8, bgm: 0.35, sfx: 0.5, ambient: 0.4 };
  const CHANNELS = ['master', 'bgm', 'sfx', 'ambient'];
  // Archivos en assets/audio (créditos y licencias en assets/audio/CREDITS.md).
  // (v1.8) Ganancias niveladas por el pico de cada clip (RMS en ventanas de 50 ms): los cuidados y
  // el encuentro quedan parejos (≈ -14 dB), elegir un poco más bajo, la evolución por encima
  // (≈ -11 dB) y lo autónomo unos 8-10 dB por debajo de los cuidados.
  const SFX = {
    select: { src: 'audio/sfx/select_003.ogg', gain: 0.6 },
    feed: { src: 'audio/sfx/confirmation_001.ogg', gain: 0.4 },
    pet: { src: 'audio/sfx/glass_001.ogg', gain: 0.9 },
    play: { src: 'audio/sfx/threeTone1.ogg', gain: 0.35 },
    clean: { src: 'audio/sfx/drop_002.ogg', gain: 0.7 },
    social: { src: 'audio/sfx/twoTone1.ogg', gain: 0.4 },
    evolve: { src: 'audio/sfx/powerUp1.ogg', gain: 0.8 },
    // (v1.7.1) Actividades de la granja (síntesis propia, tools/audio/make-sfx.py).
    waterSplash: { src: 'audio/sfx/water_splash.ogg', gain: 0.55 },
    ballBounce: { src: 'audio/sfx/ball_bounce.ogg', gain: 0.6 },
    foliageRustle: { src: 'audio/sfx/foliage_rustle.ogg', gain: 0.4 },
    matSettle: { src: 'audio/sfx/mat_settle.ogg', gain: 0.45 }, // (v1.8) acomodarse en la manta
    groundLand: { src: 'audio/sfx/ground_land.ogg', gain: 0.35 }, // (v1.11) aterrizaje suave sobre tierra
    // (v1.14) Golpes al muñeco de entrenamiento: amortiguados, como contra tela acolchada. Reutilizan el "fump"
    // de tela de la manta (suave) y el "thud" de la tierra (fuerte), más bajos: autónomos y discretos.
    trainingHitSoft: { src: 'audio/sfx/mat_settle.ogg', gain: 0.3 },
    trainingHitHeavy: { src: 'audio/sfx/ground_land.ogg', gain: 0.4 },
    // (v1.16) Descubrir un juguete (la anomalía se reconstruye), guardarlo en la canasta y sacarlo. Síntesis propia
    // (tools/audio/make-sfx.py): un arpegio digital suave y dos "blips" cortos, por debajo de la evolución.
    discover: { src: 'audio/sfx/discover.ogg', gain: 0.55 },
    toyStore: { src: 'audio/sfx/toy_store.ogg', gain: 0.5 },
    toyRetrieve: { src: 'audio/sfx/toy_retrieve.ogg', gain: 0.5 }
  };
  const COOLDOWN_MS = 400;
  // Sonidos autónomos (lo que la mascota hace sola): más bajos que una acción del jugador y espaciados.
  const AUTO = { gain: 0.6, gapMs: 700, repeatMs: 1500 };
  const AMBIENT = {
    src: 'audio/ambient/waterfall.ogg',
    gain: 0.6,
    near: 70,    // px del mapa: a esta distancia (o menos) de una cascada, volumen pleno
    far: 300,    // desde acá, nada
    ease: 0.2,   // fracción que se acerca al objetivo en cada paso (≈ 1 s para casi llegar)
    stepMs: 100
  };

  const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
  const smooth = (t) => t * t * (3 - 2 * t);

  // Cuánto se oye la cascada desde (x, y) del mapa: 1 cerca, 0 lejos, suave entre medio.
  function proximity(x, y, sources) {
    if (x == null || !sources.length) return 0;
    const d = Math.min(...sources.map((s) => Math.hypot(s.x - x, s.y - y)));
    return 1 - smooth(clamp01((d - AMBIENT.near) / (AMBIENT.far - AMBIENT.near)));
  }

  // Puntos de agua: el centro de la caída de cada cascada de farmAmbient (donde rompe el agua).
  function fallSources() {
    const falls = (window.FarmAmbient && window.FarmAmbient.FALLS) || [];
    return falls.map((f) => ({ x: f.x + f.w / 2, y: f.y + f.h * 0.75 }));
  }

  // opts: { world: farm.world, light: () => luz del mundo, base: URL de assets/ }
  function createAudio(opts) {
    const world = opts.world;
    const prefs = () => Object.assign({}, DEFAULTS, world.audio || {});
    const gain = (ch) => { const p = prefs(); return p.on ? clamp01(p.master) * clamp01(p[ch]) : 0; };
    const url = (rel) => new URL(rel, opts.base).href;
    let paused = false, lastAuto = -Infinity;
    const stats = { sfx: {}, auto: {}, skipped: 0, skipReasons: {} };
    const quiet = () => paused || document.hidden;

    // ---- BGM ----
    const music = window.FarmMusic.createMusic({ light: opts.light, volume: () => gain('bgm'), base: opts.base });
    music.start();

    // ---- SFX ----
    const sfx = {}, lastAt = {};
    for (const [name, def] of Object.entries(SFX)) {
      const a = new Audio(url(def.src));
      a.preload = 'auto';
      a.addEventListener('error', () => console.warn(`[audio] no se pudo cargar ${def.src}`), { once: true });
      sfx[name] = a;
    }

    // Reproduce un efecto. false si no corresponde (silencio, pausa, oculta, repetido, sin archivo).
    // opts.auto: lo pidió la mascota sola (actividad): más bajo y con la pausa global entre autónomos.
    // Nunca tira: si falla, la actividad sigue igual.
    function play(name, opts) {
      const auto = !!(opts && opts.auto);
      const a = sfx[name], v = gain('sfx') * (SFX[name] ? SFX[name].gain : 1) * (auto ? AUTO.gain : 1);
      const now = performance.now();
      const why = !a || a.error ? 'missing' : v <= 0 ? 'muted' : quiet() ? 'quiet'
        : now - (lastAt[name] ?? -Infinity) < (auto ? AUTO.repeatMs : COOLDOWN_MS) ? 'repeat'
        : auto && now - lastAuto < AUTO.gapMs ? 'gap' : null;
      if (why) { stats.skipped++; stats.skipReasons[why] = (stats.skipReasons[why] || 0) + 1; return false; }
      lastAt[name] = now;
      if (auto) { lastAuto = now; stats.auto[name] = (stats.auto[name] || 0) + 1; }
      stats.sfx[name] = (stats.sfx[name] || 0) + 1;
      try {
        a.volume = clamp01(v);
        a.currentTime = 0;
        const p = a.play();
        if (p && p.catch) p.catch(() => { /* autoplay bloqueado o archivo inválido: se ignora */ });
      } catch { /* sin reproductor: se ignora */ }
      return true;
    }

    // ---- Ambiente (cascada) ----
    const amb = new Audio(url(AMBIENT.src));
    amb.loop = true;
    amb.preload = 'auto';
    amb.volume = 0;
    amb.addEventListener('error', () => console.warn(`[audio] no se pudo cargar ${AMBIENT.src}: sin ambiente`), { once: true });
    // Si el navegador bloqueó la reproducción automática al abrir, el primer click la habilita
    // (igual que la música): sin esto la cascada quedaba muda hasta que se moviera la cámara.
    window.addEventListener('pointerdown', () => applyAmbient(), { once: true, capture: true });
    const sources = fallSources();
    let near = 0, level = 0, timer = null;
    const target = () => (quiet() ? 0 : gain('ambient') * AMBIENT.gain * near);

    function applyAmbient() {
      amb.volume = clamp01(level);
      const audible = level > 0.001 && !quiet() && !amb.error;
      if (audible && amb.paused) amb.play().catch(() => {});
      if (!audible && !amb.paused) amb.pause();
    }
    function stepAmbient() {
      const t = target();
      level += (t - level) * AMBIENT.ease;
      if (Math.abs(t - level) < 0.002) level = t;
      applyAmbient();
      if (level === t) { clearInterval(timer); timer = null; }
    }
    // Arranca el fundido si hace falta (sin timers mientras el volumen no cambia).
    function updateAmbient() {
      if (quiet()) { clearInterval(timer); timer = null; applyAmbient(); return; } // calla ya; retoma con el mismo nivel
      const t = target();
      const resume = level > 0.001 && amb.paused && !amb.error;
      if (!timer && (Math.abs(t - level) >= 0.002 || resume)) timer = setInterval(stepAmbient, AMBIENT.stepMs);
    }

    // La granja informa el centro de su cámara (px del mapa); null = no hay granja a la vista.
    function setListener(x, y) {
      const n = proximity(x, y, sources);
      if (Math.abs(n - near) < 0.005) return;
      near = n;
      updateAmbient();
    }

    // ---- Preferencias, pausa y visibilidad ----

    // Cambia una preferencia (on: bool; canales: 0 … 1) y la aplica enseguida. Guardar es del llamador.
    function set(key, value) {
      const p = prefs();
      if (key === 'on') p.on = !!value;
      else if (CHANNELS.includes(key)) p[key] = clamp01(value);
      else return;
      world.audio = p;
      music.refresh();
      if (!p.on) {
        // Silenciar corta ya (sin fundido); al reactivar, la cascada vuelve con su fundido.
        for (const a of Object.values(sfx)) if (!a.paused) a.pause();
        clearInterval(timer); timer = null; level = 0; applyAmbient();
      }
      updateAmbient();
    }

    function setPaused(p) {
      paused = !!p;
      music.setPaused(paused);
      if (paused) for (const a of Object.values(sfx)) if (!a.paused) a.pause();
      updateAmbient();
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) for (const a of Object.values(sfx)) if (!a.paused) a.pause();
      updateAmbient();
    });

    return {
      play, set, setPaused, setListener, prefs, music,
      // Pruebas: estado de los reproductores.
      debug: () => ({ near, level, timer: !!timer, amb, sfx, stats })
    };
  }

  window.AudioManager = { DEFAULTS, CHANNELS, SFX, AUTO, AMBIENT, createAudio, proximity };
})();
