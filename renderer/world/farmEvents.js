// Microeventos de la DigiFarm (v1.8): sucesos breves del mundo que no son de ninguna mascota.
//   wind       ráfaga de hojas (foliage.windLeaves) que cruza un trecho de pasto; las flores que
//              alcanza se mecen más rápido mientras pasa.
//   butterfly  mariposa curiosa (de día): entra volando, revolotea un rato sobre una flor o cerca de
//              una mascota y se va.
//   fireflies  luciérnagas destacadas (de noche): un grupito más brillante que las de siempre, que
//              se enciende, deriva y se apaga.
// Sólo decide cuándo y dónde, y dibuja lo suyo; las hojas del viento son efectos de
// world/farmEffects.js y cómo reaccionan las mascotas lo decide world/petBehavior.js (wonder),
// avisado una vez por evento con opts.onNotice. No toca necesidades, vínculo ni evolución.
//
// Sin loop ni temporizadores: update(now) va con el render, así que con la granja en pausa, la
// ventana oculta o fuera de la granja no pasa nada. Como mucho CONFIG.max a la vez (uno), con
// una pausa larga y al azar entre uno y otro, y sólo donde la cámara está mirando: un microevento
// fuera de cuadro no se programa (se reintenta en un rato).
(function () {
  const CONFIG = {
    firstMs: [25000, 45000],          // el primero, un rato después de entrar a la granja
    gapMs: [50000, 110000],           // entre uno y el siguiente (desde que termina)
    retryMs: 8000,                    // sin lugar en cuadro: vuelve a probar en esto
    max: 1,                           // a la vez (los forzados desde el panel pueden sumar uno más)
    maxForced: 2,
    noticeMs: 600,                    // las mascotas cerca lo notan un poco después de que empieza
    edge: 30,                         // px del mapa: lejos del borde de la vista
    kinds: {
      wind: { durMs: 2600, day: 1, night: 0.7 },
      butterfly: { durMs: 8000, day: 1.3, night: 0 },
      fireflies: { durMs: 9000, day: 0, night: 1.6 }
    },
    dayMaxNight: 0.2,                 // mariposa sólo con poca noche (como las del ambiente)
    nightMin: 0.45,                   // luciérnagas sólo bien de noche
    wind: { puffs: 5, stepPx: 26, stepMs: 190, grass: 3, reach: 70 },
    butterfly: { colors: [['#ffd84a', '#c88a12'], ['#9be7ff', '#3b8fd4'], ['#ffb2dc', '#d4589a']], flapMs: 140, inMs: 1800, outMs: 1800 },
    fireflies: { count: 7, spread: [22, 12], core: '#fbffc4', glow: '#c6f76a', halo: '#8fd84a' }
  };
  const UI_TOP = 40; // px de pantalla: fila de botones de arriba
  // Mariposa curiosa: W ala, E borde, B cuerpo (centro en la columna 3, la fila de abajo en y).
  const BUTTERFLY_OPEN = ['EE.B.EE', 'EWWBWWE', 'EWWBWWE', '.EWBWE.', '..E.E..'];
  const BUTTERFLY_CLOSED = ['..EBE..', '..WBW..', '..WBW..', '..EBE..', '...B...'];

  function createEvents(opts) {
    opts = opts || {};
    const rnd = opts.random || Math.random;
    const fx = opts.fx || null;
    const onNotice = opts.onNotice || (() => {});
    const anchors = opts.anchors || [];          // puntos de pasto para el viento y las luciérnagas
    const flowers = opts.flowers || [];          // matas (FARM_MAP.flowers): la mariposa las prefiere
    let list = [], seq = 0, nextAt = null;
    const stats = { started: 0, byKind: {}, skipped: 0, forced: 0 };
    const rand = (a, b) => a + rnd() * (b - a);
    const span = (r) => (Array.isArray(r) ? rand(r[0], r[1]) : r);

    // ¿Qué tipo toca a esta hora? (pesos de día y de noche, según cuánta noche hay)
    function pickKind(night) {
      const w = Object.entries(CONFIG.kinds).map(([k, c]) => {
        if (k === 'butterfly' && night > CONFIG.dayMaxNight) return [k, 0];
        if (k === 'fireflies' && night < CONFIG.nightMin) return [k, 0];
        return [k, c.day * (1 - night) + c.night * night];
      }).filter(([, x]) => x > 0);
      const total = w.reduce((s, [, x]) => s + x, 0);
      let r = rnd() * total;
      for (const [k, x] of w) { r -= x; if (r < 0) return k; }
      return w.length ? w[w.length - 1][0] : null;
    }

    // Un lugar en cuadro (lejos del borde) para el tipo: la mariposa, una flor o una mascota; el
    // viento y las luciérnagas, un ancla de pasto.
    function placeFor(kind, view, pets) {
      const e = CONFIG.edge, inside = (p) => !view || (p.x > view.camX + e && p.x < view.camX + view.w - e && p.y > view.camY + e + 20 && p.y < view.camY + view.h - e);
      let pool;
      if (kind === 'butterfly') {
        pool = flowers.filter(inside);
        if (!pool.length) pool = (pets || []).filter(inside).map((p) => ({ x: p.x, y: p.y - 18 }));
      }
      if (!pool || !pool.length) pool = anchors.map(([x, y]) => ({ x, y })).filter(inside);
      if (!pool.length) return null;
      const p = pool[Math.floor(rnd() * pool.length)];
      return { x: p.x, y: p.y };
    }

    function start(kind, at, now, forced) {
      const c = CONFIG.kinds[kind];
      const ev = { id: ++seq, kind, x: at.x, y: at.y, start: now, until: now + c.durMs, noticed: false, forced: !!forced, seed: Math.floor(rnd() * 1e9) };
      if (kind === 'wind') {
        // De izquierda a derecha: una hilera de hojas que avanza, y el pasto se mueve a su paso.
        const W = CONFIG.wind, x0 = at.x - ((W.puffs - 1) * W.stepPx) / 2;
        ev.x0 = x0; ev.x1 = x0 + (W.puffs - 1) * W.stepPx;
        for (let k = 0; k < W.puffs; k++) {
          const x = x0 + k * W.stepPx, y = at.y + Math.round(rand(-4, 4));
          if (fx) fx.spawn('foliage.windLeaves', x, y, { owner: `wonder:${ev.id}`, at: now + k * W.stepMs });
          if (fx && k % 2 === 0 && k / 2 < W.grass) fx.spawn('foliage.grassMovement', x + 6, y + 6, { owner: `wonder:${ev.id}`, at: now + k * W.stepMs + 90 });
        }
      } else if (kind === 'butterfly') {
        const side = rnd() < 0.5 ? -1 : 1;
        ev.color = CONFIG.butterfly.colors[Math.floor(rnd() * CONFIG.butterfly.colors.length)];
        ev.from = { x: at.x + side * 90, y: at.y - 40 };
        ev.to = { x: at.x - side * 90, y: at.y - 46 };
      } else if (kind === 'fireflies') {
        const [sx, sy] = CONFIG.fireflies.spread;
        ev.bugs = Array.from({ length: CONFIG.fireflies.count }, () => ({ dx: rand(-sx, sx), dy: rand(-sy, sy) - 6, ph: rand(0, 6.28), delay: rand(0, 1800), life: rand(5000, 7000) }));
      }
      list.push(ev);
      stats.started++;
      stats.byKind[kind] = (stats.byKind[kind] || 0) + 1;
      return ev;
    }

    // Avanza: termina los vencidos, avisa a las mascotas los que ya se notan y programa el próximo.
    // info: { night (0-1), view: { camX, camY, w, h } en px del mapa, pets: [{ x, y }] }
    function update(now, info) {
      info = info || {};
      // El que se programó solo terminó: el próximo, después de una pausa larga.
      const ended = list.filter((ev) => now >= ev.until);
      if (ended.length) list = list.filter((ev) => now < ev.until);
      if (ended.some((e) => !e.forced)) nextAt = now + span(CONFIG.gapMs);
      for (const ev of list) {
        if (!ev.noticed && now >= ev.start + CONFIG.noticeMs) {
          ev.noticed = true;
          try { onNotice(ev, now); } catch (e) { console.warn('[farmEvents] onNotice', e); }
        }
      }
      if (nextAt == null) nextAt = now + span(CONFIG.firstMs);
      if (now < nextAt || list.filter((e) => !e.forced).length >= CONFIG.max) return;
      const kind = pickKind(info.night || 0);
      const at = kind && placeFor(kind, info.view, info.pets);
      if (!at) { stats.skipped++; nextAt = now + CONFIG.retryMs; return; }
      start(kind, at, now, false);
      nextAt = Infinity; // el próximo se programa cuando termine éste
    }

    // Panel admin / pruebas: dispara uno ya, en `at` o en un lugar en cuadro. Devuelve el evento o null.
    function trigger(kind, now, at, info) {
      if (!CONFIG.kinds[kind] || list.length >= CONFIG.maxForced) return null;
      info = info || {};
      const p = at || placeFor(kind, info.view, info.pets);
      if (!p) return null;
      stats.forced++;
      return start(kind, p, now, true);
    }

    // ¿La ráfaga de viento pasa ahora por (x, y)? (las flores se mecen más rápido)
    function gustAt(x, y, now) {
      for (const ev of list) {
        if (ev.kind !== 'wind' || now < ev.start) continue;
        const W = CONFIG.wind, front = ev.x0 + ((now - ev.start) / W.stepMs) * W.stepPx;
        if (Math.abs(y - ev.y) < 24 && x > ev.x0 - 20 && x < front + 20 && x > front - W.reach) return true;
      }
      return false;
    }

    // Posición de la mariposa en `now` (px del mapa) o null si no está.
    function butterflyAt(ev, now) {
      const B = CONFIG.butterfly, t = now - ev.start, dur = ev.until - ev.start, ph = (ev.seed % 628) / 100;
      if (t < 0 || t >= dur) return null;
      const hover = { x: ev.x + Math.sin(t / 520 + ph) * 10, y: ev.y - 14 + Math.sin(t / 260 + ph) * 4 };
      const ease = (k) => k * k * (3 - 2 * k);
      if (t < B.inMs) { const k = ease(t / B.inMs); return { x: ev.from.x + (hover.x - ev.from.x) * k, y: ev.from.y + (hover.y - ev.from.y) * k + Math.sin(t / 200) * 3 }; }
      if (t > dur - B.outMs) { const k = ease((t - (dur - B.outMs)) / B.outMs); return { x: hover.x + (ev.to.x - hover.x) * k, y: hover.y + (ev.to.y - hover.y) * k + Math.sin(t / 200) * 3 }; }
      return hover;
    }

    // Dibuja la mariposa (encima de las mascotas: vuela) y las luciérnagas (sin teñir: dan luz).
    function draw(ctx, now, view, light) {
      if (!list.length) return;
      const s = view.scale, dot = (x, y, c, n) => { ctx.fillStyle = c; ctx.fillRect(Math.round((x - view.camX) * s), Math.round((y - view.camY) * s), s * (n || 1), s * (n || 1)); };
      const seen = (x, y) => { const sx = (x - view.camX) * s, sy = (y - view.camY) * s; return sx > -8 && sx < view.width + 8 && sy > UI_TOP && sy < view.height + 8; };
      ctx.save();
      for (const ev of list) {
        if (ev.kind === 'butterfly') {
          // 7×5 px del mapa (abierta) con borde oscuro, para que se lea sobre el pasto y sobre una
          // mascota; cerrada, las alas juntas hacia arriba. Aletea cada flapMs.
          const p = butterflyAt(ev, now);
          if (!p || !seen(p.x, p.y)) continue;
          const x = Math.round(p.x), y = Math.round(p.y), open = Math.floor(now / CONFIG.butterfly.flapMs) % 2 === 0, [wing, edge] = ev.color;
          const shape = open ? BUTTERFLY_OPEN : BUTTERFLY_CLOSED, pal = { W: wing, E: edge, B: '#3a2412' };
          ctx.globalAlpha = 1;
          shape.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (pal[row[i]]) dot(x - 3 + i, y - shape.length + 1 + j, pal[row[i]]); });
        } else if (ev.kind === 'fireflies') {
          const F = CONFIG.fireflies, strength = ev.forced ? 1 : Math.min(1, ((light && light.night) || 0) / 0.6);
          for (const b of ev.bugs) {
            const age = now - ev.start - b.delay;
            if (age < 0 || age >= b.life) continue;
            const k = age / b.life;
            const x = Math.round(ev.x + b.dx + Math.sin(age / 1500 + b.ph) * 6), y = Math.round(ev.y + b.dy - k * 8 + Math.cos(age / 950 + b.ph) * 3);
            if (!seen(x, y)) continue;
            const a = Math.min(1, Math.sin(Math.PI * k) * 1.4) * strength * (0.8 + 0.2 * Math.sin(age / 140 + b.ph));
            ctx.globalAlpha = a * 0.25;
            dot(x - 2, y, F.halo); dot(x + 2, y, F.halo); dot(x, y - 2, F.halo); dot(x, y + 2, F.halo);
            dot(x - 1, y - 1, F.halo); dot(x + 1, y - 1, F.halo); dot(x - 1, y + 1, F.halo); dot(x + 1, y + 1, F.halo);
            ctx.globalAlpha = a * 0.6;
            dot(x - 1, y, F.glow); dot(x + 1, y, F.glow); dot(x, y - 1, F.glow); dot(x, y + 1, F.glow);
            ctx.globalAlpha = a;
            dot(x, y, F.core);
          }
        }
      }
      ctx.restore();
    }

    // Al salir de la granja: nada queda a medias (las hojas del viento las limpia la granja).
    function clear() { list = []; nextAt = null; }

    return { update, trigger, gustAt, butterflyAt, draw, clear, stats, get list() { return list; }, get nextAt() { return nextAt; } };
  }

  window.FarmEvents = { CONFIG, createEvents };
})();
