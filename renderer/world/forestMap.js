// Bosque de Datos (v1.17–v1.18): el claro, primer destino fuera de la granja. Mismo formato que world/farmMap.js
// (zones, links, obstacles, spawn, materials, pois), en px de assets/backgrounds/data_forest_01_clearing.png.
//
// Es un lugar de exploración (type: 'wilderness'), no una casa: sin camas, sin juguetes, sin canasta ni mantas.
// Sólo la mascota de visita camina por acá (ver screens/farmScreen.js, ubicación actual).
//
// Lo transitable es el claro de arena y un margen de pasto. Afuera: el río (arriba a la izquierda), las tres
// mesetas con su cara de roca y el bosque. Como el fondo es plano, el borde de abajo sigue las copas de los árboles
// de adelante (no los troncos): así una mascota nunca queda "detrás" de una copa dibujada encima de ella.
// Para revisar o ajustar: panel admin → "Ver navegación" (con la mascota de visita en el bosque).
(function () {
  window.DATA_FOREST_MAP = {
    id: 'data_forest',
    area: 'data_forest',   // (v1.18) el destino (farm.horizons.travel.area)…
    section: 'clearing',   // …y su sección: el claro (la otra, la ribera: world/forestRiverMap.js)
    type: 'wilderness',
    image: 'backgrounds/data_forest_01_clearing.png',
    width: 512,
    height: 384,
    mainZone: 'claro',

    zones: {
      claro: { level: 0, poly: [
        [104, 150], [128, 144], [176, 150], [224, 150], [262, 138], [300, 126], [336, 122], [372, 132], [404, 150],
        [436, 172], [470, 186], [512, 192], [512, 226], [470, 224], [436, 218], [408, 212], [378, 214], [348, 222],
        [318, 240], [284, 262], [246, 262], [208, 256], [170, 248], [136, 236], [112, 222], [104, 208], [96, 182]
      ] }
    },
    links: [],
    // El pie de la terminal de vuelta (como las de la granja). (v1.19.1) El monumento se mudó a la ribera.
    obstacles: [
      { rect: [119, 173, 10, 6], terminal: 'home' }, // = pie de la terminal (x - 5, y - 5, 10, 6)
      { rect: [443, 179, 10, 6], terminal: 'digital_nexus' } // (v1.22)
    ],

    // Llegada: junto a la terminal de vuelta (oeste, al pie de la playa del río).
    spawn: { x: 152, y: 190, zone: 'claro' },
    // La terminal de vuelta a casa (la misma hoja que las de la granja; click: volver). Su pie, un obstáculo.
    terminals: [{ area: 'home', x: 124, y: 178, zone: 'claro' },
      { area: 'digital_nexus', x: 448, y: 184, zone: 'claro' }], // (v1.22) más adentro: el Nexo Digital
    // (v1.18) El sendero del este lleva a la ribera (click: ir). arrive: dónde aparece la mascota al volver por acá.
    trails: [{ to: 'riverside', x: 500, y: 208, rect: [488, 186, 24, 42], dir: 'e', arrive: { x: 474, y: 206, zone: 'claro' } }],
    // (v1.18) Atracciones (world/forestAttractions.js): siempre están, no se guardan. x, y: la base del dibujo.
    // El picnic, sobre la arena al sur del centro. (v1.19.1) La manta, un poco más grande (forestAttractions: KINDS) y
    // corrida 4 px al sur; el monumento, a la ribera (world/forestRiverMap.js), que estaba más vacía.
    attractions: [{ kind: 'picnic', x: 262, y: 250 }],

    materials: {
      // Casi todo el claro es arena: tierra (polvo al aterrizar). El margen de pasto queda como pasto.
      dirt: [
        [[112, 160], [176, 156], [262, 146], [330, 130], [372, 140], [410, 162], [470, 196], [512, 200], [512, 220],
          [430, 218], [360, 232], [300, 252], [246, 258], [176, 244], [120, 218]]
      ]
    },

    // Puntos de interés del bosque (mismas actividades que la granja, otro escenario).
    pois: [
      { id: 'orilla', name: 'Orilla del río', x: 150, y: 150, zone: 'claro', activity: 'water', stayMs: [8000, 14000],
        spots: [{ x: 150, y: 150, water: [[126, 127], [122, 125], [130, 129]] }] },
      { id: 'claroCentro', name: 'Centro del claro', x: 260, y: 196, zone: 'claro', activity: 'view', stayMs: [9000, 14000],
        spots: [{ x: 260, y: 196 }, { x: 318, y: 186 }, { x: 214, y: 210 }] },
      { id: 'sombra', name: 'Sombra de los árboles', x: 242, y: 152, zone: 'claro', activity: 'shade', stayMs: [12000, 20000],
        spots: [
          { x: 242, y: 152, leaves: [[226, 146], [258, 146]] },
          { x: 358, y: 136, leaves: [[342, 130], [374, 130]] }
        ] },
      { id: 'matorral', name: 'Matorral', x: 196, y: 240, zone: 'claro', activity: 'sniff', stayMs: [6000, 10000],
        spots: [{ x: 196, y: 238 }, { x: 300, y: 246 }, { x: 392, y: 206 }] },
      { id: 'sendero', name: 'Sendero del este', x: 480, y: 208, zone: 'claro', activity: 'rest', stayMs: [10000, 16000],
        spots: [{ x: 480, y: 208 }, { x: 440, y: 204 }] },
      // (v1.18) El picnic: sentarse en un almohadón o al borde de la manta (a mirar la canasta). Los dos almohadones
      // primero (cushion): ahí se sientan las dos de un picnic de a dos (petBehavior: encuentro 'picnic').
      { id: 'picnic', name: 'Rincón de picnic', x: 262, y: 233, zone: 'claro', activity: 'picnic', stayMs: [12000, 20000],
        spots: [{ x: 243, y: 226, tx: 269, cushion: true }, { x: 285, y: 228, tx: 269, cushion: true }, { x: 262, y: 243, tx: 269 }] }
    ],
    flowers: [],

    // (v1.18) Dónde puede aparecer una anomalía del bosque: la arena de adentro, lejos de los bordes, de la terminal
    // de vuelta y de la llegada (así una mascota grande también la rodea y la mira de frente).
    // (v1.18) Sin la manta del picnic (abajo): el borde se corrió. (v1.19.1) Sin el monumento, vuelve a llegar un poco
    // más al noroeste (lejos igual de la terminal y de la llegada).
    anomalyArea: [[204, 168], [262, 156], [330, 138], [374, 150], [404, 172], [428, 186], [416, 200], [382, 200], [330, 214], [300, 216], [262, 198], [222, 210], [184, 214], [190, 186]],

    // (v1.18) Ambiente. Pasto y matas alrededor del claro, y las matitas sueltas sobre su arena (así también pasa algo
    // donde está la mascota): el viento, las mariposas y las luciérnagas salen de acá (world/farmEvents.js y
    // FarmAmbient con estas anclas, no las de la granja).
    fireflies: [
      [165, 115], [210, 125], [300, 108], [380, 125], [440, 160], [480, 165], [475, 125], [430, 235], [350, 235],
      [250, 280], [150, 262], [80, 230], [70, 200], [100, 262], [310, 300], [430, 280], [200, 290], [380, 262],
      [270, 128], [330, 112], [300, 268], [230, 272],
      [168, 182], [328, 168], [280, 150], [182, 230], [248, 262], [150, 248], [246, 256]
    ],
    // (v1.20.1) Ondas del río del norte (FarmAmbient.drawRipples): sobre agua abierta, entre las rocas, la isla y la
    // orilla (caja de 9×4 y 3 px alrededor de agua lisa), con los tonos de los destellos que ya trae el fondo.
    waterColors: ['#91fcff', '#b7ffff'],
    waterRipples: [
      [477, 10, 10250, 8800], [142, 11, 7625, 1600], [366, 27, 9000, 4500], [432, 27, 10375, 6400], [329, 29, 7750, 3200], [39, 43, 9125, 1200],
      [5, 58, 10500, 1000], [367, 64, 7875, 3600], [98, 67, 9250, 300], [312, 71, 10625, 500], [42, 79, 8000, 1200], [135, 79, 9375, 8500],
      [220, 83, 10750, 7700], [79, 99, 8125, 1000]
    ],
    // El río: se oye el agua cerca de la orilla (el loop de la cascada, más bajo y de más corto alcance).
    ambient: { gain: 0.35, near: 50, far: 200, water: [[40, 60], [120, 70], [126, 126], [220, 85], [340, 85], [420, 40], [490, 20]] }
  };
})();
