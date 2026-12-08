// Música de fondo (BGM): "Hometown" de día y "Where Time Stands Still" de noche (Juhani Junkala,
// JRPG Pack 2 Towns, CC0: ver assets/audio/CREDITS.md), según la luz del mundo (world/worldClock.js,
// incluida la iluminación manual), con un fundido cruzado al cambiar. Suena en toda la app (granja y
// detalle) y se calla con la ventana oculta o el juego en pausa (bandeja). El volumen lo da
// audio/audioManager.js (general × música, con el interruptor de sonido). Si falta una pista, esa
// parte queda en silencio sin errores ni reintentos.
//
// Cada pista retoma desde donde quedó al volver a sonar. Sin timers mientras no hace falta: un
// intervalo corto sólo durante un fundido y uno lento (cada pocos segundos) para mirar la hora.
(function () {
  const TRACKS = {
    day: 'audio/bgm/hometown.mp3',
    night: 'audio/bgm/where-time-stands-still.mp3'
  };
  const CONFIG = {
    nightAt: 0.5,          // light.night desde el que suena la de noche (≈ 20:30 a 06:00)
    fadeMs: 4000,          // fundido cruzado completo
    stepMs: 100,           // paso del fundido
    checkMs: 3000,         // cada cuánto se mira la hora sin fundido en curso
  };

  // Qué pista corresponde a una luz ({ night: 0 … 1 }).
  const trackFor = (light) => (light && light.night >= CONFIG.nightAt ? 'night' : 'day');

  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  // opts: { light: () => luz actual, volume: () => 0 … 1, base: URL base de assets }
  function createMusic(opts) {
    const audios = {}, level = { day: 0, night: 0 }; // level: mezcla del fundido (0 … 1) de cada pista
    let current = null, timer = null, stopped = false, paused = false;

    // (v1.8) Con APP_CONFIG.music en false no se pide ninguna pista.
    const tracks = window.APP_CONFIG && window.APP_CONFIG.music === false ? {} : TRACKS;
    for (const [name, rel] of Object.entries(tracks)) {
      const a = new Audio(new URL(rel, opts.base).href);
      a.loop = true;
      a.preload = 'auto';
      a.volume = 0;
      a.addEventListener('error', () => console.warn(`[música] no se pudo cargar ${rel}: sin esa pista`), { once: true });
      audios[name] = a;
    }

    const hidden = () => (window.FloatWindow ? window.FloatWindow.hidden() : document.hidden); // (v1.20.2) ventana flotante
    const silent = () => stopped || paused || hidden() || opts.volume() <= 0;

    function apply() {
      const master = clamp01(opts.volume());
      for (const name of Object.keys(audios)) {
        const a = audios[name];
        a.volume = clamp01(level[name] * master);
        const audible = !silent() && level[name] > 0 && !a.error;
        if (audible && a.paused) a.play().catch(() => { /* autoplay bloqueado: reintenta con el primer click */ });
        if (!audible && !a.paused) a.pause();
      }
    }

    // Un paso: decide la pista y acerca la mezcla. Devuelve true si el fundido sigue.
    function step() {
      current = trackFor(opts.light());
      const d = CONFIG.stepMs / CONFIG.fadeMs;
      let fading = false;
      for (const name of Object.keys(level)) {
        const target = name === current ? 1 : 0;
        if (level[name] !== target) {
          level[name] = target > level[name] ? Math.min(target, level[name] + d) : Math.max(target, level[name] - d);
          fading = fading || level[name] !== target;
        }
      }
      apply();
      return fading;
    }

    function schedule() {
      clearTimeout(timer);
      timer = null;
      if (stopped) return;
      const fading = silent() ? false : step();
      timer = setTimeout(schedule, fading ? CONFIG.stepMs : CONFIG.checkMs);
    }

    // Al abrir, la pista que corresponde entra con el mismo fundido; al volver de oculta o de la
    // pausa, retoma con la mezcla que tenía.
    function start() {
      stopped = false;
      schedule();
    }

    document.addEventListener('visibilitychange', () => { apply(); if (!hidden()) schedule(); });
    // Si el sistema bloqueó la reproducción automática, el primer click la habilita.
    window.addEventListener('pointerdown', () => apply(), { once: true, capture: true });

    return {
      start,
      stop() { stopped = true; clearTimeout(timer); timer = null; apply(); },
      setPaused(p) { paused = !!p; apply(); if (!p) schedule(); },
      // El volumen cambió (slider): se aplica enseguida.
      refresh() { apply(); schedule(); },
      get current() { return current; },
      audios, level
    };
  }

  window.FarmMusic = { TRACKS, CONFIG, trackFor, createMusic };
})();
