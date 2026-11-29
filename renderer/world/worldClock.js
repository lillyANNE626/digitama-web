// Reloj del mundo (v1.6): la hora de la DigiFarm para la luz y el ambiente. Lógica pura (se
// prueba con node inyectando `now`).
//
// No es tiempo biológico: edad, necesidades, evolución, enfermedad y vínculo siguen con su
// propio timer (game.js / PetCore) y nunca leen este reloj.
//
//   hora del mundo = baseWorld + (ahora real − baseReal) × speed      (módulo 24 h)
//
// Sólo se guardan esas referencias y la velocidad, así sigue avanzando con la app cerrada y no
// acumula error. Al cambiar de velocidad se re-ancla en la hora actual: el día no se reinicia.
// Si el reloj del sistema vuelve hacia atrás, el mundo no retrocede: se re-ancla en la hora
// que tenía. Un salto hacia adelante sólo avanza la hora (es un módulo, no se simula nada).
(function () {
  const HOUR_MS = 3600000;
  const DAY_MS = 24 * HOUR_MS;
  const SPEEDS = [1, 4, 12, 72];     // 1 día = 24 h, 6 h, 2 h, 20 min reales
  const DEFAULT_SPEED = 4;
  const LIGHTING = ['auto', 'dawn', 'day', 'dusk', 'night'];
  // Hora que muestra cada iluminación manual (sólo presentación; el reloj sigue).
  const MANUAL_HOUR = { dawn: 7.5, day: 13, dusk: 19.5, night: 1 };

  const mod = (v, m) => ((v % m) + m) % m;

  // saved: { baseWorld, baseReal, speed } o nada (primera vez: arranca en la hora local).
  function createClock(saved, opts) {
    opts = opts || {};
    const now = opts.now || (() => Date.now());
    let baseWorld, baseReal, speed;

    function reset() {
      const d = new Date(now());
      baseWorld = ((d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds()) * 1000;
      baseReal = now();
      speed = DEFAULT_SPEED;
    }
    const ok = saved && Number.isFinite(saved.baseWorld) && Number.isFinite(saved.baseReal) && SPEEDS.includes(saved.speed);
    if (ok) { baseWorld = mod(saved.baseWorld, DAY_MS); baseReal = saved.baseReal; speed = saved.speed; }
    else reset();

    let last = null; // última hora calculada
    // ms del día del mundo (0 … 24 h).
    function time() {
      const t = now();
      if (!Number.isFinite(t)) return last != null ? last : baseWorld;
      // El reloj del sistema volvió atrás: el mundo se queda en la última hora y sigue desde ahí.
      if (t < baseReal) { baseWorld = last != null ? last : baseWorld; baseReal = t; }
      last = mod(baseWorld + (t - baseReal) * speed, DAY_MS);
      return last;
    }

    function setSpeed(s) {
      if (!SPEEDS.includes(s) || s === speed) return false;
      baseWorld = time();
      baseReal = now();
      speed = s;
      return true;
    }

    // Para guardar: re-ancla primero (números chicos, mismo resultado).
    function serialize() {
      baseWorld = time();
      baseReal = now();
      return { baseWorld: Math.round(baseWorld), baseReal, speed };
    }

    return {
      time, setSpeed, serialize,
      hour: () => time() / HOUR_MS,
      get speed() { return speed; }
    };
  }

  // ---- Luz ----

  // Color con el que se multiplica la escena (255 = sin cambio) a lo largo del día, y cuánto
  // "es de noche" (0 … 1) para las luces de la cabaña y las luciérnagas. Entre puntos se
  // interpola suave: no hay saltos al pasar una hora exacta.
  //   amanecer 06–10 · día 10–18 · atardecer 18–22 · noche 22–06
  const KEYS = [
    [0, [122, 138, 208], 1],     // noche: azulada, todavía legible
    [4.5, [122, 138, 208], 1],
    [6, [176, 160, 206], 0.75],  // primera luz, violácea
    [7.5, [255, 222, 196], 0.15],// amanecer: claro y apenas cálido
    [10, [255, 255, 255], 0],    // día: colores originales
    [17, [255, 255, 255], 0],
    [19, [246, 168, 112], 0.1],  // atardecer: naranja más profundo y más oscuro
    [21, [168, 128, 172], 0.6],
    [22.5, [122, 138, 208], 1],
    [24, [122, 138, 208], 1]
  ];
  const smooth = (t) => t * t * (3 - 2 * t);

  function phaseAt(hour) {
    const h = mod(hour, 24);
    return h >= 6 && h < 10 ? 'dawn' : h >= 10 && h < 18 ? 'day' : h >= 18 && h < 22 ? 'dusk' : 'night';
  }

  function lightAt(hour) {
    const h = mod(hour, 24);
    let i = 0;
    while (i < KEYS.length - 2 && h >= KEYS[i + 1][0]) i++;
    const [h0, c0, n0] = KEYS[i], [h1, c1, n1] = KEYS[i + 1];
    const t = smooth(h1 > h0 ? (h - h0) / (h1 - h0) : 0);
    const mul = c0.map((v, k) => Math.round(v + (c1[k] - v) * t));
    return { hour: h, phase: phaseAt(h), mul, night: n0 + (n1 - n0) * t };
  }

  // Luz a mostrar: la del reloj, o la de la iluminación manual elegida (sólo presentación).
  function lightFor(clock, lighting) {
    return lightAt(MANUAL_HOUR[lighting] != null ? MANUAL_HOUR[lighting] : clock.hour());
  }

  function format(hour) {
    const m = Math.floor(mod(hour, 24) * 60);
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  window.WorldClock = { HOUR_MS, DAY_MS, SPEEDS, DEFAULT_SPEED, LIGHTING, MANUAL_HOUR, createClock, lightAt, lightFor, phaseAt, format };
})();
