// Navegación sobre FARM_MAP (lógica pura: sin DOM ni canvas, testeable con node).
// Trabaja sobre "agentes" { x, y, zone, path } en píxeles del mapa (los pies de la mascota),
// así la misma lógica sirve para varias mascotas: cada una tiene su agente.
(function () {
  // (v1.20.1) Caja de cada polígono (una vez): un punto fuera de ella está fuera del polígono, sin recorrerlo. Mismo
  // resultado que antes (sólo se descarta lo que estrictamente queda afuera); las rutas lo consultan miles de veces.
  // Se guardan en el mismo arreglo con un Symbol (invisible para JSON y para recorrerlo): más rápido que un WeakMap.
  const BOX = Symbol('box'), CELLS = Symbol('cells');
  function boxOf(poly) {
    let b = poly[BOX];
    if (!b) {
      b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [px, py] of poly) { if (px < b[0]) b[0] = px; if (py < b[1]) b[1] = py; if (px > b[2]) b[2] = px; if (py > b[3]) b[3] = py; }
      Object.defineProperty(poly, BOX, { value: b });
    }
    return b;
  }
  // (v1.20.1) Polígonos grandes (la pradera de la Granja Pradera tiene 374 vértices): una grilla de celdas de CELL_PX.
  // Una celda que ningún borde toca (con 1 px de margen) queda toda adentro o toda afuera: se sabe por su centro, una
  // vez. Las que tocan un borde, el cálculo exacto de siempre. El resultado es el mismo; sólo se evita recorrer el
  // polígono en casi todos los puntos.
  const CELL_PX = 8, BIG_POLY = 24;
  function cellsOf(poly) {
    let c = poly[CELLS];
    if (c) return c;
    const b = boxOf(poly), x0 = Math.floor(b[0]), y0 = Math.floor(b[1]);
    const cw = Math.floor((b[2] - x0) / CELL_PX) + 1, ch = Math.floor((b[3] - y0) / CELL_PX) + 1;
    const g = new Uint8Array(cw * ch); // 0: toca un borde (exacto) · 1: adentro · 2: afuera
    const edge = new Uint8Array(cw * ch);
    const cx = (x) => Math.max(0, Math.min(cw - 1, Math.floor((x - x0) / CELL_PX))), cy = (y) => Math.max(0, Math.min(ch - 1, Math.floor((y - y0) / CELL_PX)));
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      for (let gy = cy(Math.min(yi, yj) - 1); gy <= cy(Math.max(yi, yj) + 1); gy++) {
        for (let gx = cx(Math.min(xi, xj) - 1); gx <= cx(Math.max(xi, xj) + 1); gx++) edge[gy * cw + gx] = 1;
      }
    }
    for (let k = 0; k < g.length; k++) {
      if (edge[k]) continue;
      g[k] = rawInPoly(x0 + (k % cw) * CELL_PX + CELL_PX / 2, y0 + Math.floor(k / cw) * CELL_PX + CELL_PX / 2, poly) ? 1 : 2;
    }
    Object.defineProperty(poly, CELLS, { value: (c = { g, x0, y0, cw }) });
    return c;
  }
  function inPoly(x, y, poly) {
    const b = boxOf(poly);
    if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return false;
    if (poly.length >= BIG_POLY) {
      const c = cellsOf(poly), k = c.g[Math.floor((y - c.y0) / CELL_PX) * c.cw + Math.floor((x - c.x0) / CELL_PX)];
      if (k === 1) return true;
      if (k === 2) return false;
    }
    return rawInPoly(x, y, poly);
  }
  function rawInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function inShape(x, y, s) {
    if (s.rect) {
      const [rx, ry, rw, rh] = s.rect;
      return x > rx && x < rx + rw && y > ry && y < ry + rh; // el borde no bloquea
    }
    return inPoly(x, y, s.poly);
  }

  function createNav(map) {
    const zoneIds = Object.keys(map.zones);

    // (v1.20.1) Los obstáculos de cada celda de 16 px (los que la tocan, con 1 px de margen): cada punto prueba sólo esos,
    // en el mismo orden. Fuera del mapa, todos (como antes).
    const OB_PX = 16, obW = Math.ceil(map.width / OB_PX) + 1, obH = Math.ceil(map.height / OB_PX) + 1;
    const obCells = Array.from({ length: obW * obH }, () => []);
    for (const o of map.obstacles) {
      const [bx0, by0, bx1, by1] = o.rect ? [o.rect[0], o.rect[1], o.rect[0] + o.rect[2], o.rect[1] + o.rect[3]] : boxOf(o.poly);
      for (let gy = Math.max(0, Math.floor((by0 - 1) / OB_PX)); gy <= Math.min(obH - 1, Math.floor((by1 + 1) / OB_PX)); gy++) {
        for (let gx = Math.max(0, Math.floor((bx0 - 1) / OB_PX)); gx <= Math.min(obW - 1, Math.floor((bx1 + 1) / OB_PX)); gx++) obCells[gy * obW + gx].push(o);
      }
    }
    function blocked(x, y) {
      if (!(x >= 0 && y >= 0 && x < map.width && y < map.height)) return map.obstacles.some((o) => inShape(x, y, o));
      const list = obCells[Math.floor(y / OB_PX) * obW + Math.floor(x / OB_PX)];
      for (let i = 0; i < list.length; i++) if (inShape(x, y, list[i])) return true;
      return false;
    }

    // ¿El punto pertenece a la zona? (su polígono o una rampa que la toca)
    function inZone(x, y, zone) {
      const z = map.zones[zone];
      if (z && inPoly(x, y, z.poly)) return true;
      return map.links.some((l) => l.zones.includes(zone) && inPoly(x, y, l.poly));
    }

    function rawWalkable(x, y, zone) {
      return x >= 0 && y >= 0 && x < map.width && y < map.height && inZone(x, y, zone) && !blocked(x, y);
    }
    // (v1.20.1) Celdas libres de cada zona (FREE_PX): ni un borde de su polígono, ni un obstáculo, ni el borde del mapa a
    // menos de 2 px de la celda, y su centro dentro de su polígono y sin obstáculo. Todo punto de una celda libre, y todo lo que está a 1 px de él (el
    // margen de clear), es transitable en esa zona: se responde sin recorrer nada. El resto, como siempre (rawWalkable).
    const FREE_PX = 8, fW = Math.ceil(map.width / FREE_PX), fH = Math.ceil(map.height / FREE_PX), FREE = {};
    function freeOf(zone) {
      if (FREE[zone]) return FREE[zone];
      const g = new Uint8Array(fW * fH), z = map.zones[zone];
      FREE[zone] = g;
      if (!z) return g;
      const mark = new Uint8Array(fW * fH), M = 2;
      const box = (x0, y0, x1, y1) => {
        for (let gy = Math.max(0, Math.floor((y0 - M) / FREE_PX)); gy <= Math.min(fH - 1, Math.floor((y1 + M) / FREE_PX)); gy++) {
          for (let gx = Math.max(0, Math.floor((x0 - M) / FREE_PX)); gx <= Math.min(fW - 1, Math.floor((x1 + M) / FREE_PX)); gx++) mark[gy * fW + gx] = 1;
        }
      };
      const poly = z.poly;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) box(Math.min(poly[i][0], poly[j][0]), Math.min(poly[i][1], poly[j][1]), Math.max(poly[i][0], poly[j][0]), Math.max(poly[i][1], poly[j][1]));
      for (const o of map.obstacles) { const b = o.rect ? [o.rect[0], o.rect[1], o.rect[0] + o.rect[2], o.rect[1] + o.rect[3]] : boxOf(o.poly); box(b[0], b[1], b[2], b[3]); }
      box(0, 0, map.width, 0); box(0, map.height, map.width, map.height); box(0, 0, 0, map.height); box(map.width, 0, map.width, map.height);
      for (let k = 0; k < g.length; k++) {
        if (mark[k]) continue;
        const cx = (k % fW) * FREE_PX + FREE_PX / 2, cy = Math.floor(k / fW) * FREE_PX + FREE_PX / 2;
        if (inPoly(cx, cy, poly) && !blocked(cx, cy)) g[k] = 1; // en su polígono (no por una rampa: sus bordes no se marcan)
      }
      return g;
    }
    const isFree = (x, y, zone) => x >= 0 && y >= 0 && x < map.width && y < map.height && (FREE[zone] || freeOf(zone))[Math.floor(y / FREE_PX) * fW + Math.floor(x / FREE_PX)] === 1;
    function walkable(x, y, zone) {
      return isFree(x, y, zone) || rawWalkable(x, y, zone);
    }

    // Zona transitable bajo el punto, o null (agua, acantilado, obstáculo, fuera del mapa).
    function zoneAt(x, y) {
      if (blocked(x, y)) return null;
      for (const id of zoneIds) if (inPoly(x, y, map.zones[id].poly)) return id;
      const link = map.links.find((l) => inPoly(x, y, l.poly));
      return link ? link.zones[0] : null;
    }

    // Margen de 1 px alrededor del punto (incluye diagonales): así un paso del agente entre
    // dos muestras del camino nunca roza un obstáculo ni el borde de una zona.
    const AROUND = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
    function clear(x, y, zones) {
      if (zones.some((z) => isFree(x, y, z))) return true; // (v1.20.1) su celda libre: los 9 puntos lo son
      return AROUND.every(([dx, dy]) => zones.some((z) => walkable(x + dx, y + dy, z)));
    }

    // Todo el segmento transitable (con margen) en alguna de las zonas dadas, muestreado cada
    // medio píxel. El arranque sólo tiene que ser transitable: el agente puede estar en un borde.
    function segmentClear(ax, ay, bx, by, zones) {
      const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(len * 2));
      const ok = (i) => {
        const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
        return (len * i) / n < 1.5 ? zones.some((z) => walkable(x, y, z)) : clear(x, y, zones);
      };
      // (v1.20.1) Primero una de cada 16 muestras (del mismo recorrido): si alguna falla, el segmento no pasa (como antes,
      // pero sin recorrer todo hasta ahí); si pasan, las demás. Mismo resultado: las rutas descartan muchos segmentos largos.
      for (let i = 16; i <= n; i += 16) if (!ok(i)) return false;
      for (let i = 1; i <= n; i++) if (i % 16 && !ok(i)) return false;
      return true;
    }

    // Punto transitable más cercano (para soltar la mascota en un lugar inválido).
    function snap(x, y) {
      const here = zoneAt(x, y);
      if (here) return { x, y, zone: here };
      for (let r = 2; r <= 200; r += 2) {
        let best = null;
        const steps = Math.max(12, Math.round(r));
        for (let k = 0; k < steps; k++) {
          const a = (k / steps) * Math.PI * 2;
          const px = Math.round(x + Math.cos(a) * r), py = Math.round(y + Math.sin(a) * r);
          const zone = zoneAt(px, py);
          if (zone) { best = { x: px, y: py, zone }; break; }
        }
        if (best) return best;
      }
      return Object.assign({}, map.spawn);
    }

    // Arma la próxima caminata del agente. Devuelve el camino (puede ser vacío si no encontró).
    // opts: { range, linkChance, linkReach, random }
    function planWander(agent, opts) {
      const rnd = opts.random || Math.random;
      // A veces intenta cambiar de altura por una rampa cercana.
      if (rnd() < opts.linkChance) {
        const near = map.links.filter((l) => l.zones.includes(agent.zone)).map((l) => {
          const forward = l.zones[0] === agent.zone;
          const pts = forward ? l.path : l.path.slice().reverse();
          const to = forward ? l.zones[1] : l.zones[0];
          return { pts, to, d: Math.hypot(pts[0][0] - agent.x, pts[0][1] - agent.y) };
        }).filter((c) => c.d <= opts.linkReach);
        // En orden al azar, la primera rampa a la que se llega en línea recta (en una zona
        // cóncava, como la terraza, puede que una no se vea y la otra sí).
        for (let i = near.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [near[i], near[j]] = [near[j], near[i]]; }
        for (const pick of near) {
          if (!segmentClear(agent.x, agent.y, pick.pts[0][0], pick.pts[0][1], [agent.zone])) continue;
          const zones = [agent.zone, pick.to];
          let ok = true;
          for (let i = 1; i < pick.pts.length && ok; i++) {
            ok = segmentClear(pick.pts[i - 1][0], pick.pts[i - 1][1], pick.pts[i][0], pick.pts[i][1], zones);
          }
          if (ok) return pick.pts.map(([x, y], i) => ({ x, y, zone: i === pick.pts.length - 1 ? pick.to : agent.zone }));
        }
      }
      // Paseo local dentro de la zona actual, en línea recta y sin chocar.
      for (let tries = 0; tries < 12; tries++) {
        const a = rnd() * Math.PI * 2, d = opts.range * (0.35 + 0.65 * rnd());
        const x = agent.x + Math.cos(a) * d, y = agent.y + Math.sin(a) * d * 0.6; // menos vertical: suelo isométrico
        if (walkable(x, y, agent.zone) && segmentClear(agent.x, agent.y, x, y, [agent.zone])) {
          return [{ x, y, zone: agent.zone }];
        }
      }
      return [];
    }

    // Avanza `dist` píxeles por el camino. Devuelve el desplazamiento horizontal (para espejar).
    function step(agent, dist) {
      const x0 = agent.x;
      while (dist > 0 && agent.path && agent.path.length) {
        const t = agent.path[0];
        const d = Math.hypot(t.x - agent.x, t.y - agent.y);
        if (d <= dist) {
          agent.x = t.x; agent.y = t.y; agent.zone = t.zone;
          agent.path.shift();
          dist -= d;
        } else {
          agent.x += ((t.x - agent.x) / d) * dist;
          agent.y += ((t.y - agent.y) / d) * dist;
          dist = 0;
        }
      }
      return agent.x - x0;
    }

    return { map, walkable, zoneAt, segmentClear, snap, planWander, step };
  }

  window.FarmNav = { createNav, inPoly };
})();
