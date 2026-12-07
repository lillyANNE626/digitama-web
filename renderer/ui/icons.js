// Íconos pixel 9x9 (reemplazan a los emoji: se ven igual en cualquier sistema y combinan
// con el pixel art). Cada ícono es una grilla de texto:
//   '#' color principal, 'o' color secundario, '.' transparente.
// En el DOM, sin `colors` se pinta con currentColor ('o' a media opacidad).
// En canvas se dibuja con un contorno oscuro de 1 píxel para que se lea sobre cualquier fondo.
(function () {
  const ICONS = {
    feed: [ // manzana
      '....#oo..',
      '....#o...',
      '.###.###.',
      '#########',
      '#########',
      '#########',
      '#########',
      '.#######.',
      '..##.##..'
    ],
    heart: [
      '.##...##.',
      '####.####',
      '#########',
      '#########',
      '.#######.',
      '..#####..',
      '...###...',
      '....#....',
      '.........'
    ],
    energy: [
      '.....###.',
      '....###..',
      '...###...',
      '..#######',
      '....###..',
      '...###...',
      '..###....',
      '.##......',
      '.#.......'
    ],
    drop: [
      '....#....',
      '...###...',
      '...###...',
      '..#####..',
      '.###o###.',
      '.##o####.',
      '.#######.',
      '..#####..',
      '...###...'
    ],
    play: [
      '..#####..',
      '.##o####.',
      '##o######',
      '#o#######',
      '#########',
      '#######o#',
      '######o##',
      '.####o##.',
      '..#####..'
    ],
    sleep: [
      '..####...',
      '.###.....',
      '###......',
      '###......',
      '###......',
      '###.....#',
      '.###...##',
      '..######.',
      '...####..'
    ],
    wake: [
      '....#....',
      '.#.....#.',
      '...###...',
      '..#####..',
      '#.#####.#',
      '..#####..',
      '...###...',
      '.#.....#.',
      '....#....'
    ],
    clean: [
      '...#.....',
      '...#.....',
      '..###....',
      '#######..',
      '..###....',
      '...#..#..',
      '...#.###.',
      '......#..',
      '.........'
    ],
    medicine: [
      '...###...',
      '...###...',
      '...###...',
      '#########',
      '#########',
      '#########',
      '...###...',
      '...###...',
      '...###...'
    ],
    pet: [
      '..#.#.#..',
      '..#.#.#.#',
      '#.#.#.#.#',
      '#.#######',
      '#########',
      '#########',
      '.#######.',
      '..#####..',
      '...###...'
    ],
    egg: [
      '...###...',
      '..#####..',
      '.#######.',
      '.##o####.',
      '#########',
      '#########',
      '#########',
      '.#######.',
      '..#####..'
    ],
    follow: [ // mira: seguir a la mascota con la cámara
      '....#....',
      '..##o##..',
      '.#.....#.',
      '.#..#..#.',
      '#o.###.o#',
      '.#..#..#.',
      '.#.....#.',
      '..##o##..',
      '....#....'
    ],
    star: [
      '....#....',
      '....#....',
      '...###...',
      '#########',
      '.#######.',
      '..#####..',
      '..##.##..',
      '.##...##.',
      '#.......#'
    ],
    gear: [
      '....#....',
      '.#.###.#.',
      '..#####..',
      '.###.###.',
      '###...###',
      '.###.###.',
      '..#####..',
      '.#.###.#.',
      '....#....'
    ],
    poop: { colors: { '#': '#6e4220', o: '#b07a45' }, rows: [
      '...##....',
      '....##...',
      '..#####..',
      '..ooooo..',
      '.#######.',
      '.ooooooo.',
      '#########',
      '#########',
      '.........'
    ] },
    zz: { colors: { '#': '#e8fbfb' }, rows: [
      '....#####',
      '.......#.',
      '......#..',
      '.....#...',
      '....#####',
      '####.....',
      '..#......',
      '.#.......',
      '####.....'
    ] },
    sick: { colors: { '#': '#a8e05f' }, rows: [
      '..#####..',
      '.#######.',
      '#..###..#',
      '#..###..#',
      '####.####',
      '.#######.',
      '..#.#.#..',
      '..#####..',
      '.........'
    ] },
    call: { colors: { '#': '#ffd23f' }, rows: [
      '...###...',
      '...###...',
      '...###...',
      '...###...',
      '...###...',
      '....#....',
      '.........',
      '...###...',
      '...###...'
    ] },
    mistake: { colors: { '#': '#ed325e' }, rows: [
      '##.....##',
      '.##...##.',
      '..##.##..',
      '...###...',
      '..##.##..',
      '.##...##.',
      '##.....##',
      '.........',
      '.........'
    ] },
    // Reacciones de la granja (v1.5): chicas y a un costado de la cabeza, ver world/petBehavior.js.
    love: { colors: { '#': '#ff7aa8', o: '#ffc2d6' }, rows: [
      '.........',
      '.##...##.',
      '#o##.####',
      '#########',
      '.#######.',
      '..#####..',
      '...###...',
      '....#....',
      '.........'
    ] },
    note: { colors: { '#': '#ffc857' }, rows: [
      '...#####.',
      '...#...#.',
      '...#...#.',
      '...#...#.',
      '...#...#.',
      '.###.###.',
      '####.###.',
      '.##......',
      '.........'
    ] },
    question: { colors: { '#': '#8bd4d6' }, rows: [
      '..####...',
      '.##..##..',
      '.....##..',
      '....##...',
      '...##....',
      '...##....',
      '.........',
      '...##....',
      '...##....'
    ] },
    dots: { colors: { '#': '#e8fbfb' }, rows: [
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
      '##.##.##.',
      '##.##.##.',
      '.........',
      '.........'
    ] },
    // (v1.17) Volver a casa (la granja).
    home: [
      '....#....',
      '...###...',
      '..#####..',
      '.#######.',
      '#########',
      '.##ooo##.',
      '.##ooo##.',
      '.##ooo##.',
      '.#######.'
    ],
    // (v1.20) Granjas: dos casitas (mirar la otra granja).
    farms: [
      '..#......',
      '.###.....',
      '#####.#..',
      '.#o#.###.',
      '.#o######',
      '.....#o#.',
      '.....#o#.',
      '.........',
      '#########'
    ],
    // (v1.20) Mudanza: una casa con una flecha (cambiar de granja).
    move: [
      '...#.....',
      '..###....',
      '.#####...',
      '.#ooo#.#.',
      '.#ooo#.##',
      '.#ooo####',
      '.......##',
      '.......#.',
      '.........'
    ],
    // (v1.18) Sendero: un cartel con dos flechas (ir a la otra sección del bosque).
    trail: [
      '..#####..',
      '..######.',
      '..#####..',
      '....#....',
      '.#####...',
      '######...',
      '.#####...',
      '....#....',
      '....#....'
    ],
    tomb: { colors: { '#': '#9aa4b1', o: '#5d6876' }, rows: [
      '..#####..',
      '.#######.',
      '.###o###.',
      '.##ooo##.',
      '.###o###.',
      '.###o###.',
      '.#######.',
      '#########',
      '#########'
    ] }
  };
  const SIZE = 9;
  const OUTLINE = '#0d1626';

  function def(name) {
    const d = ICONS[name];
    if (!d) throw new Error(`ícono desconocido: ${name}`);
    return Array.isArray(d) ? { rows: d } : d;
  }

  // Tramos horizontales por carácter → menos rects/paths que un píxel por celda.
  function runs(rows, ch) {
    const out = [];
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== ch) continue;
        let n = 1;
        while (row[x + n] === ch) n++;
        out.push([x, y, n]);
        x += n - 1;
      }
    });
    return out;
  }

  function svg(name, size) {
    const { rows, colors } = def(name);
    size = size || 18;
    const path = (ch) => runs(rows, ch).map(([x, y, n]) => `M${x} ${y}h${n}v1h-${n}z`).join('');
    const main = colors ? colors['#'] : 'currentColor';
    const alt = colors && colors.o ? `fill="${colors.o}"` : `fill="currentColor" fill-opacity=".45"`;
    return `<svg class="px-icon" width="${size}" height="${size}" viewBox="0 0 ${SIZE} ${SIZE}" shape-rendering="crispEdges" aria-hidden="true">`
      + `<path fill="${main}" d="${path('#')}"/><path ${alt} d="${path('o')}"/></svg>`;
  }

  // Dibuja el ícono con la esquina superior izquierda en (x, y), `px` píxeles de pantalla por celda.
  function draw(ctx, name, x, y, px) {
    const { rows, colors } = def(name);
    const fill = (ch, color, dx, dy) => {
      ctx.fillStyle = color;
      for (const [cx, cy, n] of runs(rows, ch)) ctx.fillRect(x + (cx + dx) * px, y + (cy + dy) * px, n * px, px);
    };
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { fill('#', OUTLINE, dx, dy); fill('o', OUTLINE, dx, dy); }
    fill('#', (colors && colors['#']) || '#e8fbfb', 0, 0);
    fill('o', (colors && colors.o) || '#8bd4d6', 0, 0);
  }

  window.Icons = { svg, draw, SIZE, names: Object.keys(ICONS) };
})();
