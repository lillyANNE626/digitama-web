// Bosque de Datos — la ribera (v1.18): la segunda sección del mismo destino que el claro (world/forestMap.js).
// Mismo formato, en px de assets/backgrounds/data_forest_03_river.png (768 × 384).
//
// Del claro se llega por el sendero del este; acá se entra por el oeste, sobre la terraza de arena. Lo transitable
// es la arena: la terraza, el sendero en diagonal, la playa larga sobre el río y el pie del pasillo que sube hacia
// el noreste, hasta el bolsillo de pasto entre los árboles (el claro de luciérnagas). Afuera: el río (todas sus
// orillas son barrancas), la isla, la otra orilla, las mesetas, el bosque y el camino de arriba (se llega sólo por
// un paso en diagonal demasiado angosto para caminar con soltura: queda como fondo). El contorno sale de los píxeles de
// arena del fondo (sin cruzar barrancas ni agua) y se retocó a mano: el bolsillo de pasto, y el pasillo, que no
// deja quedar a una mascota justo detrás del árbol de (575,127) (el fondo es plano: lo dibujado encima taparía mal).
//
// Sin terminal: se vuelve a casa con el botón de casa (o por el sendero, a la terminal del claro).
// Para revisar o ajustar: panel admin → "Ver navegación" (con la mascota de visita en la ribera).
(function () {
  window.DATA_FOREST_RIVER_MAP = {
    id: 'data_forest_river',
    area: 'data_forest',
    section: 'riverside',
    type: 'wilderness',
    image: 'backgrounds/data_forest_03_river.png',
    width: 768,
    height: 384,
    mainZone: 'ribera',

    zones: {
      ribera: { level: 0, poly: [
        [580, 146], [594, 150], [604, 131], [630, 126], [654, 132],
        [662, 146], [652, 153], [614, 156], [611, 162], [613, 172], [631, 187], [629, 196], [661, 217], [630, 233], [605, 229],
        [591, 235], [546, 213], [514, 226], [520, 220], [517, 209], [507, 209], [500, 220], [502, 224], [468, 206], [455, 208],
        [459, 201], [453, 191], [444, 191], [435, 205], [367, 170], [349, 165], [320, 183], [326, 193], [319, 195], [296, 182],
        [278, 182], [221, 214], [207, 218], [183, 214], [173, 222], [144, 231], [141, 238], [133, 241], [135, 254], [117, 265],
        [117, 276], [133, 290], [124, 300], [110, 294], [100, 306], [82, 301],
        [65, 306], [45, 301], [30, 306], [6, 296], [9, 275], [19, 268], [13, 257], [6, 257], [6, 242], [17, 247],
        [32, 238], [49, 247], [75, 232], [78, 223], [74, 218], [80, 215], [111, 230], [158, 207], [166, 198], [165, 190],
        [177, 196], [199, 188], [228, 169], [287, 142], [304, 148], [319, 142], [338, 148], [368, 134], [403, 151], [407, 155],
        [406, 166], [430, 180], [448, 174], [494, 196], [511, 190], [529, 196], [543, 190], [560, 196], [573, 192], [587, 176],
        [586, 169], [574, 160], [566, 150]
      ] }
    },
    links: [],
    // (v1.19.1) La base del monumento (se mudó del claro: la ribera estaba más vacía).
    obstacles: [{ rect: [318, 140, 24, 10], attraction: 'monument' }],

    // Llegada desde el claro: la terraza del oeste, al pie del sendero.
    spawn: { x: 40, y: 268, zone: 'ribera' },
    terminals: [],
    // Senderos a las otras secciones del bosque (click: ir). arrive: dónde aparece la mascota al llegar por acá.
    trails: [{ to: 'clearing', x: 14, y: 262, rect: [0, 238, 26, 56], dir: 'w', arrive: { x: 40, y: 268, zone: 'ribera' } }],

    materials: {
      // Todo lo transitable es arena (polvo al aterrizar), salvo el bolsillo de pasto.
      dirt: [
        [[6, 240], [80, 214], [160, 204], [290, 140], [370, 132], [450, 172], [560, 194], [630, 188], [662, 216], [630, 234],
          [546, 214], [440, 206], [300, 184], [150, 232], [134, 305], [6, 298]],
        [[566, 148], [600, 150], [612, 170], [586, 176], [562, 158]]
      ]
    },

    // Puntos de interés: miradores y descansos de la ribera, el claro de luciérnagas, matas para olfatear y sombra.
    // (Ninguno es para tomar agua: todas las orillas son barrancas.)
    pois: [
      // (v1.18) Miradores del río: miran el agua (ondas en `water`, sobre el río de verdad) sin meterse nunca (watchOnly:
      // las orillas son barrancas).
      { id: 'mirador', name: 'Mirador del río', x: 600, y: 224, zone: 'ribera', activity: 'water', watchOnly: true, stayMs: [10000, 16000],
        spots: [
          { x: 600, y: 224, water: [[594, 266], [608, 264], [584, 270]] },
          { x: 536, y: 206, water: [[540, 250], [552, 248]] },
          { x: 470, y: 200, water: [[476, 242], [478, 240]] }
        ] },
      { id: 'terraza', name: 'Terraza del oeste', x: 64, y: 282, zone: 'ribera', activity: 'water', watchOnly: true, stayMs: [9000, 14000],
        spots: [{ x: 64, y: 282, water: [[52, 336], [72, 338]] }, { x: 96, y: 290, water: [[84, 338], [92, 336]] }] },
      // (v1.18) Paseo en bote: se sube desde la punta del muelle que da a la playa (map.boat.board, en tierra). La
      // estadía se alarga sola al subir (lo que dura el paseo: world/forestAttractions.js); si el bote no está libre,
      // mira el río un rato.
      { id: 'bote', name: 'Paseo en bote', x: 578, y: 224, zone: 'ribera', activity: 'boat', attraction: 'boat', single: true, stayMs: [7000, 9000],
        spots: [{ x: 578, y: 224, tx: 550, water: [[584, 270], [600, 280]] }] },
      { id: 'descanso', name: 'Descanso de la playa', x: 640, y: 214, zone: 'ribera', activity: 'rest', stayMs: [12000, 18000],
        spots: [{ x: 640, y: 214 }, { x: 372, y: 158 }] },
      // (v1.18) El claro de luciérnagas: de día, un descanso a la sombra; de noche (night), el lugar de las luciérnagas
      // (map.swarm), que tira más (sobre todo a las curiosas y las juguetonas: PERSONALITIES.places).
      { id: 'luciernagas', name: 'Claro de luciérnagas', x: 630, y: 142, zone: 'ribera', activity: 'fireflies', night: true, stayMs: [14000, 22000],
        spots: [{ x: 630, y: 142, tx: 632 }, { x: 612, y: 146, tx: 632 }] },
      // (v1.19.1) El monumento de datos, en el borde de arriba del tramo más ancho del sendero, contra los árboles: de a
      // una, a un costado de la piedra (tx: hacia dónde mira); lo despierta si no está en su pausa.
      { id: 'monumento', name: 'Monumento de datos', x: 330, y: 150, zone: 'ribera', activity: 'monument', attraction: 'monument', single: true, stayMs: [8000, 11000],
        spots: [{ x: 354, y: 156, tx: 330 }, { x: 306, y: 158, tx: 330 }] },
      // (v1.19.1) La sombra, corrida al oeste: el monumento ocupa su lugar de antes.
      { id: 'sombra', name: 'Sombra del sendero', x: 272, y: 168, zone: 'ribera', activity: 'shade', stayMs: [12000, 20000],
        spots: [
          { x: 272, y: 168, leaves: [[260, 158], [284, 158]] },
          { x: 234, y: 186, leaves: [[222, 176], [246, 176]] }
        ] },
      { id: 'matas', name: 'Matas de la orilla', x: 240, y: 188, zone: 'ribera', activity: 'sniff', stayMs: [6000, 10000],
        spots: [{ x: 240, y: 188 }, { x: 420, y: 186 }, { x: 90, y: 270 }] }
    ],
    flowers: [],

    // (v1.18) Las anomalías del bosque también pueden aparecer acá: en el medio del sendero, donde es más ancho (una
    // sola a la vez en todo el bosque; ver world/forestDiscovery.js). La playa es angosta y su borde, mellado.
    anomalyArea: [[236, 176], [270, 160], [300, 157], [330, 155], [340, 160], [320, 172], [296, 174], [270, 186], [244, 196]],

    // (v1.18) Ambiente: pasto y matas alrededor de lo transitable, matitas sobre la arena y, más juntas, las del claro
    // de luciérnagas (de noche se nota: ahí se juntan).
    fireflies: [
      [60, 225], [20, 232], [150, 248], [110, 250], [180, 200], [240, 160], [330, 132], [420, 160], [470, 185], [520, 180],
      [560, 140], [470, 110], [400, 60], [520, 60], [700, 200], [740, 180], [300, 232], [240, 236], [60, 290], [380, 180],
      [200, 200], [500, 210], [600, 210], [340, 165],
      [618, 138], [636, 134], [648, 146], [628, 150], [606, 140], [660, 140]
    ],
    // (v1.18) Enjambre de luciérnagas del claro de pasto (world/forestAttractions.js): aparece al caer la noche.
    swarm: { x: 632, y: 136, rx: 34, ry: 14, n: 16 },
    // (v1.20.1) Ondas del río (FarmAmbient.drawRipples): sobre agua abierta (caja de 9×4 y 3 px alrededor), lejos del
    // muelle y del recorrido del bote (su estela es otra cosa: world/forestAttractions.js), del islote y de las rocas.
    waterColors: ['#91fcff', '#b7ffff'],
    waterRipples: [
      [366, 227, 8000, 5500], [401, 240, 9375, 7100], [746, 246, 6750, 1400], [706, 262, 8125, 7900], [356, 263, 9500, 5400], [668, 266, 6875, 1800],
      [320, 283, 8250, 4900], [251, 291, 9625, 3000], [289, 302, 7000, 6900], [190, 319, 8375, 3500], [153, 323, 9750, 400], [555, 323, 7125, 2200],
      [320, 329, 8500, 3600], [498, 329, 9875, 700], [229, 331, 7250, 200], [270, 339, 8625, 2200], [406, 343, 10000, 7700], [16, 351, 7375, 6000],
      [154, 359, 8750, 100], [298, 368, 10125, 4400]
    ],
    // El río corre a lo largo de toda la sección: se oye bastante más que en el claro.
    ambient: { gain: 0.5, near: 60, far: 220, water: [[30, 340], [160, 330], [260, 320], [330, 330], [380, 220], [470, 340], [560, 280], [660, 262], [740, 240]] },

    // (v1.18) Muelle y paseo en bote (world/forestAttractions.js). El muelle (attractions) sale de la playa sobre la
    // barranca, en la curva del este: el tramo de agua abierta más ancho junto a lo transitable. Se sube por `board` (en
    // tierra, la punta del muelle), se camina por `deck` (la tabla, de la playa al agua) y se salta al bote, amarrado en
    // `moor`. El paseo es una vuelta corta por waypoints fijos (route: sale y vuelve al amarre). Las pruebas verifican,
    // con la máscara alfa de cada cuadro de la hoja a la escala del bote, que todo el casco queda sobre el agua.
    attractions: [{ kind: 'dock', x: 556, y: 256 }, { kind: 'monument', x: 330, y: 150 }],
    boat: {
      board: { x: 578, y: 224 },
      deck: [{ x: 572, y: 229 }, { x: 542, y: 240 }],
      moor: { x: 550, y: 269 },
      route: [{ x: 550, y: 269 }, { x: 582, y: 288 }, { x: 614, y: 280 }, { x: 638, y: 272 }, { x: 620, y: 280 }, { x: 570, y: 282 }, { x: 550, y: 269 }]
    }
  };
})();
