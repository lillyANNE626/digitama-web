// Efectos temporales de la DigiFarm (v1.7): salpicaduras, ondas, hojas, pasto, polvo y la pelota.
// Sólo registra, avanza y dibuja efectos; quién los pide y cuándo lo decide world/petBehavior.js.
//
// Hojas en assets/sprites/world/ (ver su README): 4 frames por fila, de izquierda a derecha, alfa
// binaria. Cada animación tiene celda, fila, FPS, si es cíclica y su anclaje: el punto de la celda
// que se apoya en las coordenadas del mapa (pies de la pelota, base de la salpicadura…).
//
// Sin loop ni temporizadores propios: el frame sale del `now` del render. Los de una sola vez se
// quitan solos al terminar (prune); los cíclicos, cuando su dueño los limpia (clear). Las imágenes
// se cargan una vez (load); si falta alguna, sus efectos simplemente no se dibujan.
(function () {
  const FRAMES = 4;
  const SHEETS = {
    water: { src: 'sprites/world/water_interactions.png', cell: 48, anims: {
      ripple: { row: 0, fps: 8, loop: false, anchor: [24, 32] },
      splash: { row: 1, fps: 12, loop: false, anchor: [24, 32] },
      droplets: { row: 2, fps: 10, loop: false, anchor: [24, 32] },
      foam: { row: 3, fps: 6, loop: true, anchor: [24, 32] }
    } },
    foliage: { src: 'sprites/world/foliage_interactions.png', cell: 48, anims: {
      fallingLeaves: { row: 0, fps: 6, loop: false, anchor: [24, 32] },
      grassMovement: { row: 1, fps: 9, loop: false, anchor: [24, 32] },
      bushShake: { row: 2, fps: 9, loop: false, anchor: [24, 32] },
      windLeaves: { row: 3, fps: 10, loop: false, anchor: [24, 32] }
    } },
    ball: { src: 'sprites/world/ball_interactions.png', cell: 32, anims: {
      rolling: { row: 0, fps: 8, loop: true, anchor: [16, 29] },
      bouncing: { row: 1, fps: 9, loop: true, anchor: [16, 29] }
    } },
    ground: { src: 'sprites/world/ground_interactions.png', cell: 48, anims: {
      dustPuff: { row: 0, fps: 10, loop: false, anchor: [24, 32] },
      dirtParticles: { row: 1, fps: 12, loop: false, anchor: [24, 32] },
      groundReaction: { row: 2, fps: 12, loop: false, anchor: [24, 32] }
    } },
    // (v1.14) Destello chico del golpe al muñeco de entrenamiento (tres frames; el cuarto es vacío).
    training: { src: 'sprites/world/toy_training_impact.png', cell: 48, anims: {
      light: { row: 0, fps: 12, loop: false, anchor: [24, 40] },
      heavy: { row: 1, fps: 12, loop: false, anchor: [24, 40] }
    } }
  };
  const MAX_EFFECTS = 16; // entre todas las mascotas; el más viejo de una sola vez deja lugar

  // 'water.splash' → { sheet, cell, row, fps, loop, anchor } (o null si no existe).
  function anim(name) {
    const [sheet, key] = String(name).split('.');
    const s = SHEETS[sheet], a = s && s.anims[key];
    return a ? Object.assign({ sheet, cell: s.cell }, a) : null;
  }
  const durationMs = (a) => (FRAMES * 1000) / a.fps;

  // Frame a mostrar en `now` (0..3), o -1 si todavía no empezó o (una sola vez) ya terminó.
  function frameAt(a, start, now) {
    if (now < start) return -1;
    const f = Math.floor(((now - start) * a.fps) / 1000);
    if (a.loop) return f % FRAMES;
    return f < FRAMES ? f : -1;
  }

  // Imágenes compartidas por todas las granjas (una por hoja, cargadas una vez).
  const images = {};
  let loading = null;
  function load(loadImage, base) {
    if (loading) return loading;
    const url = (src) => (base ? new URL(`../assets/${src}`, base).href : `../assets/${src}`);
    loading = Promise.all(Object.entries(SHEETS).map(([k, s]) => loadImage(url(s.src))
      .then((img) => { images[k] = img; })
      .catch((e) => console.warn(`[farmEffects] no se pudo cargar ${s.src}: sus efectos no se dibujan`, e))));
    return loading;
  }

  // Un registro de efectos. spawn devuelve el efecto: un objeto cuyo x/y (px del mapa) se puede
  // mover después (la pelota rodando) y que se quita con remove o con clear(dueño).
  //   opts.owner: quién lo pidió (id de mascota) · opts.at: cuándo empieza (ms, por defecto now)
  //   opts.flip: espejado horizontal · opts.layer: 'ground' (debajo de todas las mascotas) o
  //   'sorted' (por defecto: ordenado con las mascotas por su y, como un objeto más del suelo).
  function createEffects(options) {
    const max = (options && options.max) || MAX_EFFECTS;
    let list = [], seq = 0;
    function spawn(name, x, y, opts) {
      opts = opts || {};
      const a = anim(name);
      if (!a) return null;
      if (list.length >= max) {
        const i = list.findIndex((e) => !e.anim.loop);
        list.splice(i >= 0 ? i : 0, 1);
      }
      const e = { id: ++seq, name, anim: a, x, y, start: opts.at != null ? opts.at : (opts.now || 0), owner: opts.owner || null, flip: !!opts.flip, layer: opts.layer || 'sorted' };
      list.push(e);
      return e;
    }
    const remove = (e) => { list = list.filter((x) => x !== e); };
    const clear = (owner) => { list = list.filter((e) => e.owner !== owner); };
    const clearAll = () => { list = []; };
    // Quita los de una sola vez que ya terminaron.
    function prune(now) { list = list.filter((e) => e.anim.loop || now < e.start + durationMs(e.anim)); }
    // Los que se ven ahora, con su frame: [{ e, frame }].
    function visible(now) {
      const out = [];
      for (const e of list) { const frame = frameAt(e.anim, e.start, now); if (frame >= 0) out.push({ e, frame }); }
      return out;
    }
    return { spawn, remove, clear, clearAll, prune, visible, get list() { return list; } };
  }

  // Rectángulo en pantalla de un efecto (para dibujar y para las pruebas de cámara).
  function screenRect(e, view) {
    const a = e.anim, ax = e.flip ? a.cell - a.anchor[0] : a.anchor[0];
    return { x: (e.x - ax - view.camX) * view.scale, y: (e.y - a.anchor[1] - view.camY) * view.scale, w: a.cell * view.scale, h: a.cell * view.scale };
  }

  // Dibuja un efecto en su frame (nearest-neighbor: el contexto ya lo tiene desactivado).
  function draw(ctx, item, view) {
    const { e, frame } = item, a = e.anim, img = images[a.sheet];
    if (!img) return false;
    const r = screenRect(e, view);
    if (r.x > view.width || r.y > view.height || r.x + r.w < 0 || r.y + r.h < 0) return false;
    const sx = frame * a.cell, sy = a.row * a.cell;
    if (!e.flip) { ctx.drawImage(img, sx, sy, a.cell, a.cell, Math.round(r.x), Math.round(r.y), r.w, r.h); return true; }
    ctx.save();
    ctx.translate(Math.round(r.x) + r.w, Math.round(r.y));
    ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, a.cell, a.cell, 0, 0, r.w, r.h);
    ctx.restore();
    return true;
  }

  window.FarmEffects = { SHEETS, FRAMES, MAX_EFFECTS, anim, durationMs, frameAt, load, createEffects, screenRect, draw, images };
})();
