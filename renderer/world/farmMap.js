// Mapa de navegación de la DigiFarm, en píxeles de assets/backgrounds/farm.png
// (sólo el mapa: las filas y >= 480 son material de la hoja original y no se muestran).
//
// zones:     superficies transitables (polígonos). `level` es sólo informativo: la altura
//            ya está dibujada en el arte, no hay z real.
// links:     rampas. Su polígono es transitable para las dos zonas que une; `path` son los
//            puntos que se recorren para pasar de zones[0] a zones[1] (al revés para volver).
// obstacles: no transitables. Cubren el dibujo completo de los elementos altos (árboles,
//            cabaña, mástil), así la mascota nunca queda "detrás" de uno y no hace falta
//            enmascarar el fondo para la profundidad.
//            { rect: [x, y, w, h] } o { poly: [[x, y], ...] }
// spawn:     dónde aparece una mascota sin posición guardada (o si quedó en un lugar inválido).
// Para revisar o ajustar: panel admin → "Ver navegación".
// (v1.17) Es la casa (id 'home'): el lugar residencial, con camas, juguetes, canasta y descubrimientos. El Bosque
// de Datos (world/forestMap.js) es otro lugar con el mismo formato. mainZone: la zona del suelo principal.
// terminals: dónde se materializa la terminal de cada destino (ver world/worldTerminals.js); su pie es un
// obstáculo chico siempre (antes de aparecer no se nota), así nadie la atraviesa y nada se coloca encima.
(function () {
  const TERMINALS = [
    // Bosque de Datos (Champion): el claro del bosque, al sur (la marca de referencia, corrida a la arena libre).
    { area: 'data_forest', x: 92, y: 400, zone: 'pradera' },
    // Granja de la Frontera (Ultimate): detrás de la cabaña, sobre el pasto entre el acantilado y la cerca.
    { area: 'frontier_farm', x: 694, y: 158, zone: 'pradera' },
    // Destino especial (Mega): la cima, lejos de la llegada de la rampa R1.
    // (v1.22.1) Lleva directo al Nexo Digital. milestone: el hito guardado con el que aparece (el del Mega, 'special').
    { area: 'digital_nexus', milestone: 'special', x: 98, y: 56, zone: 'cima' }
  ];
  const TERMINAL_FOOT = [10, 5]; // ancho y alto del pie (px del mapa), centrado en x y con la base en y
  window.FARM_MAP = {
    id: 'home',
    type: 'residential',
    image: 'backgrounds/farm.png',
    width: 767,
    height: 480,
    mainZone: 'pradera',
    terminals: TERMINALS,

    zones: {
      cima: { level: 2, poly: [[78, 42], [170, 42], [240, 28], [296, 42], [296, 52], [232, 70], [176, 74], [122, 82], [80, 76]] },
      terraza: { level: 1, poly: [
        [0, 124], [42, 121], [55, 146], [98, 149], [150, 131], [186, 122], [215, 104], [262, 100], [292, 112],
        [292, 150], [262, 168], [240, 168], [205, 150], [150, 160], [100, 172], [40, 170], [20, 150], [0, 145]
      ] },
      pradera: { level: 0, poly: [
        [0, 205], [30, 215], [100, 220], [200, 218], [232, 196], [262, 192], [290, 188], [430, 190],
        [440, 176], [455, 160], [480, 154], [520, 150], [548, 162], [575, 136], [600, 110], [690, 104],
        [700, 140], [712, 192], [735, 232], [767, 240], [767, 440], [640, 440], [640, 416], [330, 416],
        [330, 440], [0, 440]
      ] }
    },

    links: [
      { id: 'R1', zones: ['cima', 'terraza'], poly: [[80, 76], [122, 82], [98, 149], [55, 146]],
        path: [[100, 66], [86, 112], [74, 160]] },
      { id: 'R2', zones: ['terraza', 'pradera'], poly: [[186, 122], [215, 132], [256, 176], [252, 186], [252, 200], [230, 214], [220, 206], [234, 190], [232, 182], [190, 132]], // pie: paso entre la cara de la terraza y la roca; se solapa con la pradera
        path: [[200, 132], [228, 162], [244, 190], [222, 212]] }
    ],

    obstacles: [
      // cabaña con su porche, y el mástil de la bandera
      { poly: [[596, 212], [640, 196], [767, 250], [767, 356], [700, 354], [645, 352], [596, 338], [596, 280]] },
      { rect: [612, 176, 22, 110] },

      // bosque (izquierda)
      { poly: [[48, 280], [140, 276], [148, 262], [208, 262], [212, 300], [140, 316], [50, 314]] },
      { poly: [[172, 270], [232, 266], [272, 294], [262, 324], [176, 326]] },
      { poly: [[0, 248], [16, 248], [52, 290], [56, 348], [16, 352], [0, 352]] },
      { poly: [[8, 360], [62, 368], [72, 424], [40, 428], [8, 412]] },
      { rect: [108, 298, 64, 54] },                     // dos árboles sobre el claro
      { rect: [196, 368, 32, 40] }, { rect: [254, 384, 34, 40] }, { rect: [192, 408, 30, 32] },
      { rect: [92, 428, 36, 12] }, { rect: [226, 414, 26, 24] },
      { rect: [24, 292, 34, 24] },                      // tronco
      { rect: [118, 422, 34, 18] },                     // tronco
      { rect: [28, 224, 30, 28] }, { rect: [14, 262, 32, 30] }, { rect: [40, 424, 36, 16] },  // rocas

      // cara de roca al pie de R2 (borde del lóbulo de la terraza)
      { rect: [254, 182, 24, 28] },
      // pradera central: caras de roca de las esquinas y rocas grandes
      { rect: [204, 258, 34, 30] }, { rect: [274, 302, 28, 40] }, { rect: [426, 336, 26, 30] }, { rect: [452, 252, 22, 30] },
      { rect: [288, 174, 24, 22] }, { rect: [380, 214, 30, 30] }, { rect: [334, 314, 28, 28] },
      { rect: [286, 224, 20, 18] }, { rect: [348, 230, 18, 18] },
      // cercas y troncos alrededor de la pradera
      { rect: [236, 204, 24, 24] }, { rect: [438, 194, 30, 24] }, { rect: [462, 262, 36, 40] },
      { rect: [386, 270, 36, 34] }, { rect: [414, 362, 30, 28] }, { rect: [436, 362, 36, 24] }, { rect: [382, 378, 38, 24] },

      // franja norte (entre el lago y el patio)
      { rect: [444, 178, 32, 28] }, { rect: [532, 184, 30, 30] }, { rect: [688, 178, 30, 30] },
      // cercas del borde norte del patio (con huecos para pasar)
      { rect: [446, 198, 26, 24] }, { rect: [476, 192, 26, 24] }, { rect: [514, 194, 22, 24] }, { rect: [558, 198, 20, 24] },

      // patio: rocas y cercas del borde
      { rect: [504, 284, 32, 28] }, { rect: [730, 332, 37, 30] }, { rect: [716, 360, 28, 40] },
      { rect: [498, 396, 22, 26] }, { rect: [540, 400, 22, 18] }, { rect: [586, 396, 22, 20] }, { rect: [630, 392, 26, 24] },
      { rect: [674, 400, 24, 22] },

      // (v1.17) pie de cada terminal
      ...TERMINALS.map((t) => ({ rect: [t.x - TERMINAL_FOOT[0] / 2, t.y - TERMINAL_FOOT[1], TERMINAL_FOOT[0], TERMINAL_FOOT[1] + 1], terminal: t.area }))
    ],

    spawn: { x: 520, y: 340, zone: 'pradera' },

    // (v1.11) Materiales del suelo: sólo las regiones de tierra (arena clara del fondo). Todo lo demás
    // transitable es pasto (el predeterminado). Verificadas sobre assets/backgrounds/farm.png. Las
    // camas tienen prioridad sobre el material (ver FarmScreen.landOn). Sin análisis de píxeles.
    materials: {
      dirt: [
        [[70, 330], [110, 320], [150, 326], [190, 338], [206, 356], [196, 378], [160, 392], [116, 400], [78, 392], [58, 372], [56, 350]],
        [[470, 250], [520, 232], [580, 228], [610, 240], [650, 262], [676, 300], [690, 340], [676, 372], [640, 384], [590, 394], [540, 384], [496, 360], [470, 330], [462, 290]],
        [[214, 334], [250, 326], [290, 338], [296, 358], [266, 368], [226, 364], [210, 350]],
        [[300, 198], [340, 190], [372, 200], [360, 212], [318, 218], [296, 210]],
        [[330, 366], [352, 362], [366, 372], [344, 380], [326, 378]],
        [[424, 168], [444, 166], [452, 176], [438, 184], [420, 180]]
      ]
    },

    // Puntos de interés (v1.6): lugares que las mascotas visitan solas (world/petBehavior.js).
    // Coordenadas transitables verificadas sobre el arte (test:world). activity: qué hacen al
    // llegar · stayMs: cuánto se quedan · face: hacia dónde miran (si la especie puede).
    // v1.7: puntos de efecto (world/farmEffects.js) verificados sobre farm.png, separados de donde
    // está la mascota: water = agua lisa del lago junto a la orilla (salpicadura, ondas);
    // leaves = emisor de hojas junto al pie del árbol; la pelota y el pasto salen de los pies.
    // v1.7.2: cada lugar tiene varios puntos de interacción (spots), así dos mascotas que van al
    // mismo lugar no se paran una encima de la otra: cada una toma el punto libre más cercano
    // (petBehavior.pickSpot). x, y del lugar = su primer punto (para la preferencia por distancia).
    // Los anclajes de efecto van por punto. Puntos buscados sobre farm.png con la navegación real:
    // transitables y alcanzables, ≥ 45 px de los de otro lugar, agua lisa en una caja de 11×7, hojas
    // sobre pasto, y en la pradera un tiro posible que no pasa cerca de otro punto (ballScript).
    pois: [
      { id: 'lago', name: 'Orilla del lago', x: 370, y: 197, zone: 'pradera', activity: 'water', stayMs: [8000, 14000],
        spots: [ // agua a 26-34 px a la izquierda de cada una, sin taparla ni pisar la de las otras
          { x: 370, y: 197, water: [[340, 168], [344, 170], [336, 166]] },
          { x: 438, y: 193, water: [[408, 164], [404, 166], [412, 162]] },
          { x: 506, y: 168, water: [[476, 139], [472, 141], [480, 137]] }
        ] },
      { id: 'cima', name: 'Cima', x: 258, y: 45, zone: 'cima', activity: 'view', stayMs: [9000, 15000], face: 'right',
        spots: [{ x: 258, y: 45 }, { x: 216, y: 45 }, { x: 182, y: 71 }] },
      // v1.14: la pradera es para jugar (play); la pelota es un juguete propio de la granja (world/farmToys.js).
      { id: 'pradera', name: 'Pradera', x: 340, y: 280, zone: 'pradera', activity: 'play', stayMs: [9000, 13000],
        spots: [{ x: 340, y: 280 }, { x: 400, y: 258 }, { x: 271, y: 327 }] },
      { id: 'patio', name: 'Patio de la cabaña', x: 560, y: 330, zone: 'pradera', activity: 'rest', stayMs: [10000, 18000],
        spots: [{ x: 560, y: 330 }, { x: 512, y: 330 }, { x: 606, y: 344 }] },
      // v1.7: el árbol del claro del bosque (tronco en 125,352) y un pastizal entre el lago y el bosque.
      // v1.7.2: dos árboles más del claro, cada uno con sus hojas a los costados del tronco.
      { id: 'arbol', name: 'Sombra del árbol', x: 125, y: 356, zone: 'pradera', activity: 'shade', stayMs: [12000, 20000],
        spots: [ // hojas sobre pasto claro: sobre la copa no se distinguían
          { x: 125, y: 356, leaves: [[104, 360], [146, 360]] },
          { x: 190, y: 327, leaves: [[169, 331], [211, 331]] },
          { x: 224, y: 409, leaves: [[203, 413], [245, 413]] }
        ] },
      { id: 'pasto', name: 'Pastizal', x: 232, y: 246, zone: 'pradera', activity: 'sniff', stayMs: [6000, 10000],
        spots: [{ x: 232, y: 246 }, { x: 268, y: 273 }, { x: 192, y: 225 }] },
      // v1.8: las flores (FARM_MAP.flowers). Un punto por mata, al costado y 3 px más atrás: así la
      // mata se dibuja delante de los pies y no la tapa el sprite (una mascota grande la ocultaba).
      // exact: sin el corrimiento al azar de los demás lugares (queda justo al lado de la flor).
      // spread: repartido por el mapa (estando en una mata, puede ir a otra).
      { id: 'flores', name: 'Flores', x: 411, y: 343, zone: 'pradera', activity: 'flowers', stayMs: [7000, 11000], spread: true,
        spots: [
          { x: 411, y: 343, flower: 0, exact: true }, { x: 366, y: 385, flower: 1, exact: true },
          { x: 132, y: 259, flower: 2, exact: true }, { x: 582, y: 196, flower: 3, exact: true },
          { x: 672, y: 193, flower: 4, exact: true }, { x: 618, y: 403, flower: 5, exact: true }
        ] }
    ],

    // v1.8: matas de flores (world/farmProps.js), base de la mata en px del mapa. Sobre pasto, fuera
    // de lo transitable (nadie se para encima ni las patea), lejos de las rampas, a ≥ 45 px de los
    // puntos de otros lugares y fuera de los tiros de la pelota. variant: cuál de las cinco hojas.
    flowers: [
      { x: 429, y: 346, variant: 'bluebells' },   // pradera sur
      { x: 384, y: 388, variant: 'poppies' },     // pradera sur, junto a la cerca
      { x: 150, y: 262, variant: 'lavender' },    // borde del bosque
      { x: 564, y: 199, variant: 'poppies' },     // franja entre el lago y el patio
      { x: 690, y: 196, variant: 'daisies' },     // detrás de la cabaña
      { x: 600, y: 406, variant: 'buttercups' }   // borde sur del patio
    ],

    // v1.8: dónde se prefieren las mantas de descanso (world/farmProps.js placeMats), [x, y, w, h]
    // con su peso. Cada lugar al azar se valida igual (suelo libre alrededor, lejos de todo); si en
    // ninguna entra, se prueba en cualquier parte de la pradera.
    matAreas: [
      { rect: [480, 236, 116, 150], weight: 3 },  // patio, al costado de la cabaña
      { rect: [600, 352, 110, 44], weight: 1 },   // patio, frente a la cabaña
      { rect: [290, 196, 150, 64], weight: 2 },   // pradera, al pie del lago
      { rect: [296, 300, 130, 90], weight: 1.5 }, // pradera sur
      { rect: [86, 330, 150, 64], weight: 1 }     // claro del bosque
    ]
  };
})();
