// Vida ambiental de la DigiFarm: bandera, cascadas (con espuma al pie) y ondulaciones del lago;
// desde v1.6 también la luz del día (tinte), las ventanas de la cabaña de noche, luciérnagas y
// mariposas. Qué hora es lo dice world/worldClock.js; acá sólo se dibuja.
//
// Todo está en px de assets/backgrounds/farm.png y se dibuja encima del fondo y debajo de las
// mascotas. No tiene loop propio: el frame sale del `now` que recibe render(), y cada paso dura un
// múltiplo de 125 ms para verse parejo a los ~8 fps del motor en reposo. Con la ventana oculta o el
// juego en pausa el motor no llama a render(), así que tampoco hay trabajo extra.
// Los recursos se arman una sola vez por imagen (prepare); dibujar es un par de drawImage y unos
// pocos fillRect de 1 px del mapa. Sólo se usan píxeles y colores del propio escenario.
(function () {
  // Agua de farm.png: fondo del lago y los dos tonos claros de las cascadas.
  const BASE = 0x1868e8, MID = 0x50a8f8, LIGHT = 0x90e0f8;
  const WATER = new Set([BASE, MID, LIGHT]);
  const M = '#50a8f8', L = '#90e0f8';

  // Bandera: la hoja original trae 4 frames (fila "Flag": x 2/67/132/197, y 495, 62×53). El 2º
  // coincide píxel a píxel con el mapa en (602,175), y entre frames sólo cambia la tela: se copia
  // nada más ese rectángulo (x 625-653, y 184-210). El mástil (x 622-624) queda afuera.
  const FLAG = { x: 625, y: 184, w: 29, h: 27, sx: [25, 90, 155, 220], sy: 504, frameMs: 250 };

  // Cascadas: el zigzag se repite exacto cada 12 px en vertical. Cada frame lo corre 3 px hacia
  // abajo, así 4 frames son un período y el ciclo cierra sin salto. Sólo se mueven los tramos de cada
  // columna donde el patrón se repite (ver flowSegments): bordes, roca, estela y espuma quedan fijos.
  const FALL = { period: 12, step: 3, frames: 4, frameMs: 250, gap: 2 };
  // foam: puntos de agua lisa (2×2) justo debajo del final de la cascada.
  const FALLS = [
    { x: 304, y: 36, w: 44, h: 74, foam: [[308, 108], [315, 99], [328, 92], [337, 92]] },   // izquierda
    { x: 436, y: 4, w: 46, h: 88, foam: [[453, 80], [463, 80], [469, 84], [474, 86]] }      // derecha
  ];
  // Espuma: destellos de 1-2 px que se encienden por turnos; el resto del ciclo, apagados.
  const FOAM = { stepMs: 250, steps: 8, shapes: [
    [[0, 0, M]],
    [[0, 0, L], [1, 0, M]],
    [[1, 0, L], [0, 1, M]],
    [[1, 1, M]]
  ] };

  // Lago: un destello diagonal como los que ya trae el arte, que nace, se abre y se disuelve.
  // [x, y, período ms, desfase ms]: cada lugar con su ritmo, así casi nunca hay más de uno o dos.
  // Los lugares tienen agua lisa en toda la caja de 9×4 y 3 px alrededor (lejos de orillas y rocas).
  const RIPPLE = { stepMs: 375, shapes: [
    [[5, 1, M], [6, 1, M]],
    [[4, 1, L], [5, 1, L], [6, 1, M], [7, 1, M], [1, 3, M]],
    [[8, 0, M], [4, 1, L], [5, 1, L], [6, 1, M], [7, 1, M], [8, 1, M], [0, 3, L], [1, 3, L], [2, 3, L]],
    [[8, 0, M], [4, 1, M], [7, 1, M], [8, 1, M], [0, 3, M], [2, 3, L]],
    [[8, 0, M], [0, 3, M]]
  ] };
  const RIPPLES = [
    [336, 112, 7300, 0], [408, 98, 9100, 2600], [464, 112, 8300, 5200], [384, 140, 10700, 1300],
    [504, 126, 9700, 6900], [310, 154, 11300, 4100], [390, 56, 12100, 8200]
  ];
  // (v1.20.1) La misma onda en el agua de otros lugares (map.waterRipples, con map.waterColors: el tono medio y el claro
  // de su agua). Una variante chica (4×2) para charcos donde no entra la de 9×4 (ancla con un 5.º valor: 1).
  const RIPPLE_SMALL = { stepMs: 375, shapes: [
    [[1, 0, M], [2, 0, M]],
    [[0, 0, L], [1, 0, L], [2, 0, M], [3, 1, M]],
    [[0, 0, M], [3, 0, M], [1, 1, L]],
    [[3, 0, M]]
  ] };
  const recolored = new Map(); // "medio|claro" → { big, small }: las formas con los colores de ese lugar
  function shapesFor(colors) {
    const key = colors.join('|');
    if (!recolored.has(key)) {
      const map = (shapes) => shapes.map((sh) => sh.map(([dx, dy, c]) => [dx, dy, c === M ? colors[0] : colors[1]]));
      recolored.set(key, { big: map(RIPPLE.shapes), small: map(RIPPLE_SMALL.shapes) });
    }
    return recolored.get(key);
  }

  // ---- Luz del día (v1.6, ver world/worldClock.js) ----

  // Ventanas de la cabaña: los vidrios (3 tonos de celeste) en estos rectángulos de farm.png. De
  // noche se pintan encima en tonos cálidos (cada tono de vidrio a uno de luz), sin tocar marcos ni
  // troncos y sin halos.
  const WINDOWS = [
    { x: 612, y: 241, w: 41, h: 23 },   // ala izquierda (detrás del mástil)
    { x: 689, y: 293, w: 76, h: 30 }    // frente derecho
  ];
  const GLASS_TO_LIGHT = new Map([[0x4898d8, [214, 128, 40]], [0x68b8f8, [248, 190, 84]], [0x90e0f8, [255, 230, 146]]]);
  const WINDOW_MAX_ALPHA = 0.92;

  // Luciérnagas: puntos con vegetación alrededor (pasto o bosque, 13×11 px), repartidos por el mapa.
  // Cada "lugar" de luciérnaga se enciende un rato cada tanto en una de estas anclas (de las que se
  // ven en ese momento) y deriva despacio; el recorrido sale de `now`. Pocas a la vez (~2).
  const FIREFLY_ANCHORS = [
    [516, 14], [10, 32], [604, 32], [76, 50], [142, 50], [230, 50], [10, 86], [32, 104], [626, 122], [648, 122], [758, 122],
    [142, 140], [54, 158], [76, 158], [274, 158], [538, 158], [582, 158], [648, 158], [186, 176], [450, 176], [384, 194],
    [120, 212], [142, 212], [230, 212], [296, 212], [406, 212], [428, 212], [692, 212], [714, 212], [10, 230], [54, 266],
    [76, 266], [142, 266], [296, 266], [362, 266], [494, 266], [274, 284], [274, 302], [340, 302], [362, 302], [450, 302],
    [164, 320], [54, 338], [340, 356], [10, 374], [362, 374], [274, 392], [428, 392], [758, 392], [10, 410], [76, 410],
    [296, 410], [428, 410], [538, 410], [560, 410], [648, 410], [208, 428], [736, 428], [252, 446], [10, 464], [208, 464],
    [274, 464], [296, 464], [362, 464], [538, 464], [736, 464]
  ];
  const FIREFLY = { slots: 5, periodMs: 7000, periodStepMs: 1300, lifeMs: 4200, minNight: 0.25, core: '#f2ffa0', glow: '#b6f05a', glowAlpha: 0.5 };
  // Mariposas (de día): dos, sobre las mismas anclas de pasto, poco frecuentes.
  const BUTTERFLY = { slots: 2, periods: [23000, 31000], lifeMs: 9000, maxNight: 0.2, colors: ['#fff2a8', '#ffd2ea'], body: '#5a3a20', flapMs: 160 };
  const UI_TOP = 40; // px de pantalla: fila de botones de arriba; ahí no se dibujan bichos

  // Pseudoazar estable para (lugar, ciclo): forma del recorrido y elección de ancla.
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return (h ^ (h >>> 16)) >>> 0; };
  // Ancla de cada bicho durante un ciclo: se elige al empezar entre las que se ven (así aparecen
  // donde mira el jugador) y no cambia hasta que se apaga, aunque la cámara se mueva.
  // (v1.18) view.anchors: las de otro lugar (el Bosque de Datos); sin eso, las de la granja.
  const anchorMemo = new Map(); // "tipo:lugar" → { cycle, anchor, list }
  function anchorFor(kind, slot, cycle, h, t) {
    const list = t.anchors || FIREFLY_ANCHORS, key = `${kind}:${slot}`, m = anchorMemo.get(key);
    if (m && m.cycle === cycle && m.list === list) return m.anchor;
    const near = list.filter(([x, y]) => t.seen(x - 10, y - 10, 20, 20));
    const pool = near.length ? near : list;
    const anchor = pool[h % pool.length];
    anchorMemo.set(key, { cycle, anchor, list });
    return anchor;
  }

  let prepared = null; // { img, falls: [canvas con los frames uno al lado del otro] | null, windows: [canvas] | null }

  // Tramos [x, desde, hasta] (px de la región) donde la columna repite el patrón cada `period`,
  // tolerando `gap` filas sueltas distintas (el arte está a mano), recortados al primer y último
  // píxel claro: el agua lisa de arriba y del lago no se toca.
  function flowSegments(rgb, w, h) {
    const P = FALL.period, segs = [];
    for (let x = 0; x < w; x++) {
      let run = -1, last = -1, miss = 0;
      for (let y = P; y <= h; y++) {
        const c = y < h ? rgb[y * w + x] : -1;
        const water = WATER.has(c);
        if (water && c === rgb[(y - P) * w + x]) {
          if (run < 0) run = y;
          last = y; miss = 0;
          continue;
        }
        if (run >= 0 && water && miss < FALL.gap) { miss++; continue; }
        if (run >= 0) {
          let a = -1, b = -1;
          for (let yy = run - P; yy <= last; yy++) {
            const v = rgb[yy * w + x];
            if (v === MID || v === LIGHT) { if (a < 0) a = yy; b = yy; }
          }
          if (a >= 0 && b - a + 1 >= 2 * P) segs.push([x, a, b]);
          run = -1; miss = 0;
        }
      }
    }
    return segs;
  }

  // Los frames de una cascada en un canvas (frame k en x = k*w), transparentes salvo el agua que
  // se mueve. El frame 0 es el fondo tal cual: no se dibuja.
  function fallFrames(img, f) {
    const c = document.createElement('canvas');
    c.width = f.w; c.height = f.h;
    const g = c.getContext('2d');
    g.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    const d = g.getImageData(0, 0, f.w, f.h).data; // tira si el canvas quedó "tainted"
    const rgb = new Int32Array(f.w * f.h);
    for (let i = 0; i < rgb.length; i++) rgb[i] = (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
    const segs = flowSegments(rgb, f.w, f.h);

    const out = document.createElement('canvas');
    out.width = f.w * FALL.frames; out.height = f.h;
    const o = out.getContext('2d');
    const od = o.createImageData(out.width, out.height);
    for (let k = 1; k < FALL.frames; k++) {
      for (const [x, a, b] of segs) {
        for (let y = a; y <= b; y++) {
          let s = y - k * FALL.step;
          while (s < a) s += FALL.period;
          let v = rgb[s * f.w + x];
          if (!WATER.has(v)) v = rgb[y * f.w + x]; // nunca arrastrar algo que no sea agua
          const i = (y * out.width + k * f.w + x) * 4;
          od.data[i] = v >> 16; od.data[i + 1] = (v >> 8) & 255; od.data[i + 2] = v & 255; od.data[i + 3] = 255;
        }
      }
    }
    o.putImageData(od, 0, 0);
    return out;
  }

  // Ventana encendida: sólo los vidrios, cada tono a su luz cálida; el resto transparente.
  function windowLight(img, r) {
    const c = document.createElement('canvas');
    c.width = r.w; c.height = r.h;
    const g = c.getContext('2d');
    g.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    const d = g.getImageData(0, 0, r.w, r.h);
    for (let i = 0; i < d.data.length; i += 4) {
      const warm = GLASS_TO_LIGHT.get((d.data[i] << 16) | (d.data[i + 1] << 8) | d.data[i + 2]);
      if (warm) { d.data[i] = warm[0]; d.data[i + 1] = warm[1]; d.data[i + 2] = warm[2]; d.data[i + 3] = 255; }
      else d.data[i + 3] = 0;
    }
    g.putImageData(d, 0, 0);
    return c;
  }

  function prepare(img) {
    if (prepared && prepared.img === img) return;
    let falls = null, windows = null;
    try {
      falls = FALLS.map((f) => fallFrames(img, f));
      windows = WINDOWS.map((r) => windowLight(img, r));
    } catch (e) { console.warn('[farmAmbient] sin acceso a los píxeles del fondo: cascadas quietas y ventanas apagadas', e); }
    prepared = { img, falls, windows };
  }

  // Helpers de dibujo en coordenadas del mapa para una vista { camX, camY, scale, width, height }.
  function viewTools(ctx, view) {
    const { camX, camY, scale } = view;
    const vw = view.width / scale, vh = view.height / scale;
    return {
      anchors: view.anchors && view.anchors.length ? view.anchors : null,
      seen: (x, y, w, h) => x < camX + vw && x + w > camX && y < camY + vh && y + h > camY,
      sx: (x) => (x - camX) * scale,
      sy: (y) => (y - camY) * scale,
      dot: (x, y, color) => { ctx.fillStyle = color; ctx.fillRect((x - camX) * scale, (y - camY) * scale, scale, scale); }
    };
  }

  // Tiñe todo lo dibujado hasta ahora con la luz del momento (multiplicar: el píxel sigue nítido,
  // sólo cambia de color). De día no hace nada.
  function tint(ctx, width, height, light) {
    if (!light || light.mul.every((c) => c >= 255)) return false;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgb(${light.mul.join(',')})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return true;
  }

  // Ventanas de la cabaña, encendiéndose y apagándose con la noche.
  function drawWindows(ctx, view, light) {
    if (!prepared || !prepared.windows || !light || light.night <= 0.02) return;
    const t = viewTools(ctx, view);
    ctx.save();
    ctx.globalAlpha = Math.min(1, light.night) * WINDOW_MAX_ALPHA;
    WINDOWS.forEach((r, i) => {
      if (t.seen(r.x, r.y, r.w, r.h)) ctx.drawImage(prepared.windows[i], 0, 0, r.w, r.h, t.sx(r.x), t.sy(r.y), r.w * view.scale, r.h * view.scale);
    });
    ctx.restore();
  }

  // Luciérnagas: un punto de 1 px del mapa con un brillo en cruz más tenue; aparecen y se apagan
  // de a poco, titilan y derivan unos píxeles.
  function drawFireflies(ctx, now, view, light) {
    if (!light || light.night < FIREFLY.minNight) return;
    const t = viewTools(ctx, view);
    const strength = Math.min(1, (light.night - FIREFLY.minNight) / (1 - FIREFLY.minNight));
    ctx.save();
    for (let i = 0; i < FIREFLY.slots; i++) {
      const period = FIREFLY.periodMs + i * FIREFLY.periodStepMs, off = hash(i, 7) % period;
      const cycle = Math.floor((now + off) / period), age = (now + off) % period;
      if (age >= FIREFLY.lifeMs) continue;
      const h = hash(i, cycle), [ax, ay] = anchorFor('firefly', i, cycle, h, t);
      const k = age / FIREFLY.lifeMs, ph = (h % 628) / 100;
      const x = Math.round(ax + Math.sin(age / 1700 + ph) * 7), y = Math.round(ay - k * 6 + Math.cos(age / 1100 + ph) * 3);
      if (!t.seen(x - 1, y - 1, 3, 3) || t.sy(y) < UI_TOP) continue;
      const a = Math.min(1, Math.sin(Math.PI * k) * 1.3) * strength * (0.75 + 0.25 * Math.sin(age / 170 + ph));
      ctx.globalAlpha = a * FIREFLY.glowAlpha;
      t.dot(x - 1, y, FIREFLY.glow); t.dot(x + 1, y, FIREFLY.glow); t.dot(x, y - 1, FIREFLY.glow); t.dot(x, y + 1, FIREFLY.glow);
      ctx.globalAlpha = a;
      t.dot(x, y, FIREFLY.core);
    }
    ctx.restore();
  }

  // Mariposas de día: vuelan en lazos cortos alrededor de un ancla de pasto, aleteando.
  function drawButterflies(ctx, now, view, light) {
    if (light && light.night > BUTTERFLY.maxNight) return;
    const t = viewTools(ctx, view);
    ctx.save();
    for (let i = 0; i < BUTTERFLY.slots; i++) {
      const period = BUTTERFLY.periods[i], off = hash(i, 11) % period;
      const cycle = Math.floor((now + off) / period), age = (now + off) % period;
      if (age >= BUTTERFLY.lifeMs) continue;
      const h = hash(i + 100, cycle), [ax, ay] = anchorFor('butterfly', i, cycle, h, t);
      const k = age / BUTTERFLY.lifeMs, ph = (h % 628) / 100;
      const x = Math.round(ax + Math.sin(age / 900 + ph) * 14), y = Math.round(ay - 4 + Math.sin(age / 450 + ph) * 6);
      if (!t.seen(x - 2, y - 2, 5, 4) || t.sy(y - 2) < UI_TOP) continue;
      ctx.globalAlpha = Math.min(1, Math.sin(Math.PI * k) * 3);
      const open = Math.floor(age / BUTTERFLY.flapMs) % 2 === 0, wing = BUTTERFLY.colors[i % BUTTERFLY.colors.length];
      if (open) { t.dot(x - 1, y - 1, wing); t.dot(x + 1, y - 1, wing); t.dot(x - 1, y, wing); t.dot(x + 1, y, wing); }
      else { t.dot(x, y - 2, wing); t.dot(x, y - 1, wing); }
      t.dot(x, y, BUTTERFLY.body);
    }
    ctx.restore();
  }

  // view: { camX, camY, scale, width, height } (cámara en px del mapa, alineada a píxeles de pantalla).
  function draw(ctx, now, view) {
    if (!prepared) return;
    const { camX, camY, scale } = view;
    const vw = view.width / scale, vh = view.height / scale;
    const seen = (x, y, w, h) => x < camX + vw && x + w > camX && y < camY + vh && y + h > camY;
    const blit = (src, sx, sy, w, h, x, y) => ctx.drawImage(src, sx, sy, w, h, (x - camX) * scale, (y - camY) * scale, w * scale, h * scale);
    const dots = (shape, x, y) => {
      for (const [dx, dy, color] of shape) {
        ctx.fillStyle = color;
        ctx.fillRect((x + dx - camX) * scale, (y + dy - camY) * scale, scale, scale);
      }
    };
    const step = (ms, n) => Math.floor(now / ms) % n;

    if (seen(FLAG.x, FLAG.y, FLAG.w, FLAG.h)) {
      blit(prepared.img, FLAG.sx[step(FLAG.frameMs, FLAG.sx.length)], FLAG.sy, FLAG.w, FLAG.h, FLAG.x, FLAG.y);
    }

    const k = step(FALL.frameMs, FALL.frames);
    FALLS.forEach((f, i) => {
      if (!seen(f.x, f.y, f.w, f.h)) return;
      if (k && prepared.falls) blit(prepared.falls[i], k * f.w, 0, f.w, f.h, f.x, f.y);
      f.foam.forEach(([x, y], j) => {
        const s = (Math.floor(now / FOAM.stepMs) + j * 3) % FOAM.steps;
        if (s < FOAM.shapes.length) dots(FOAM.shapes[s], x, y);
      });
    });

    for (const [x, y, period, offset] of RIPPLES) {
      if (!seen(x, y, 9, 4)) continue;
      const s = Math.floor(((now + offset) % period) / RIPPLE.stepMs);
      if (s < RIPPLE.shapes.length) dots(RIPPLE.shapes[s], x, y);
    }
  }

  // (v1.20.1) Ondas del agua de un lugar que no es la DigiFarm: list = map.waterRipples ([x, y, período ms, desfase ms,
  // chica?]), colors = map.waterColors. Como las del lago: sólo las que se ven, del `now` del render (sin pedir frames:
  // cada paso dura 375 ms, parejo a los ~8 fps del motor en reposo) y antes del tinte (de noche se oscurecen igual).
  function drawRipples(ctx, now, view, list, colors) {
    if (!list || !list.length || !colors) return;
    const { camX, camY, scale } = view, vw = view.width / scale, vh = view.height / scale, S = shapesFor(colors);
    for (const [x, y, period, offset, small] of list) {
      if (!(x < camX + vw && x + 9 > camX && y < camY + vh && y + 4 > camY)) continue;
      const shapes = small ? S.small : S.big, s = Math.floor(((now + offset) % period) / RIPPLE.stepMs);
      if (s >= shapes.length) continue;
      for (const [dx, dy, color] of shapes[s]) {
        ctx.fillStyle = color;
        ctx.fillRect((x + dx - camX) * scale, (y + dy - camY) * scale, scale, scale);
      }
    }
  }

  window.FarmAmbient = { FALLS, RIPPLES, prepare, draw, drawRipples, tint, drawWindows, drawFireflies, drawButterflies, WINDOWS, FIREFLY, FIREFLY_ANCHORS };
})();
