// Navegación sobre FARM_MAP (lógica pura: sin DOM ni canvas, testeable con node).
// Trabaja sobre "agentes" { x, y, zone, path } en píxeles del mapa (los pies de la mascota),
// así la misma lógica sirve para varias mascotas: cada una tiene su agente.
(function () {
  function inPoly(x, y, poly) {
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

    function blocked(x, y) {
      return map.obstacles.some((o) => inShape(x, y, o));
    }

    // ¿El punto pertenece a la zona? (su polígono o una rampa que la toca)
    function inZone(x, y, zone) {
      const z = map.zones[zone];
      if (z && inPoly(x, y, z.poly)) return true;
      return map.links.some((l) => l.zones.includes(zone) && inPoly(x, y, l.poly));
    }

    function walkable(x, y, zone) {
      return x >= 0 && y >= 0 && x < map.width && y < map.height && inZone(x, y, zone) && !blocked(x, y);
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
      return AROUND.every(([dx, dy]) => zones.some((z) => walkable(x + dx, y + dy, z)));
    }

    // Todo el segmento transitable (con margen) en alguna de las zonas dadas, muestreado cada
    // medio píxel. El arranque sólo tiene que ser transitable: el agente puede estar en un borde.
    function segmentClear(ax, ay, bx, by, zones) {
      const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(len * 2));
      for (let i = 1; i <= n; i++) {
        const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
        const nearStart = (len * i) / n < 1.5;
        if (nearStart ? !zones.some((z) => walkable(x, y, z)) : !clear(x, y, zones)) return false;
      }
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
