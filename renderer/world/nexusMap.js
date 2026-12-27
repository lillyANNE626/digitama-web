// Mapa del Nexo Digital (v1.22): un santuario tecnológico más adentro del Mundo Digital. Se llega desde el claro del
// Bosque de Datos, por su terminal; acá está el Núcleo de Evolución (world/evolutionCore.js).
//
// El fondo (assets/backgrounds/digital_nexus.png, 1448×1086) tiene el doble de resolución que los demás: el mapa lógico
// mide la mitad (724×543, como la DigiFarm) y cada píxel del archivo es uno de pantalla. imageScale lo dice.
//
// Zonas: cada plataforma es una, y sólo se cambia de una a otra por su acceso (links). La plaza tiene un hueco donde
// está el núcleo (el contorno entra y sale por el mismo borde: ver HOLE). El núcleo y el mirador no tenían por dónde
// subir en el arte: sus escalones son un agregado mínimo (assets/sprites/world/nexus_steps.png, tools/art/nexus-steps.py).
(function () {
  // El hueco del núcleo: su frente, sus costados y sus escalones. Empieza y termina en el mismo punto.
  const HOLE = [[332, 186], [283, 214], [283, 266], [279, 281], [303, 293], [324, 293], [398, 293], [441, 266], [441, 214], [392, 186], [332, 186]];
  window.DIGITAL_NEXUS_MAP = {
    id: 'digital_nexus',
    area: 'digital_nexus',
    type: 'destination',
    image: 'backgrounds/digital_nexus.png',
    imageScale: 2,
    width: 724, height: 543,
    mainZone: 'plaza',
    surface: 'floor',   // piso firme: ni pasto ni polvo al aterrizar
    wildlife: false,    // sin viento con hojas ni mariposas

    zones: {
      plaza: { level: 1, poly: [[280, 122], [328, 122], [332, 124]].concat(HOLE, [
        [332, 124], [346, 129], [350, 136], [376, 136], [382, 129], [396, 122], [440, 122], [450, 128], [468, 130], [484, 140],
        [492, 143], [490, 162], [503, 170], [540, 187], [546, 194], [572, 182], [580, 188], [575, 203], [604, 212], [615, 222], [633, 232],
        [636, 246], [662, 254], [632, 262], [630, 272], [634, 283], [608, 289], [586, 300], [573, 308], [558, 324], [518, 324],
        [508, 321], [478, 332], [474, 342], [452, 364], [428, 363], [412, 362], [396, 371], [394, 380], [368, 386], [340, 388],
        [334, 399], [314, 399], [312, 389], [284, 388], [267, 385], [263, 376], [250, 374], [246, 362], [234, 360], [220, 362], [194, 364],
        [158, 346], [179, 328], [166, 313], [150, 311], [123, 301], [122, 292], [94, 276], [92, 270], [79, 261], [78, 243],
        [89, 232], [87, 216], [94, 214], [109, 206], [110, 194], [132, 193], [152, 199], [171, 194], [191, 186], [213, 166],
        [212, 152], [244, 138], [264, 140], [280, 132]
      ]) },
      nucleo: { level: 2, poly: [[334, 193], [390, 193], [434, 218], [434, 246], [394, 269], [331, 269], [290, 246], [290, 218]] },
      servidores: { level: 1, poly: [[176, 149], [188, 142], [202, 133], [217, 125], [231, 116], [246, 127], [244, 140], [212, 152], [194, 150], [180, 156]] },
      mirador: { level: 2, poly: [[346, 67], [384, 67], [384, 80], [402, 81], [404, 92], [395, 98], [380, 105], [347, 105], [331, 98], [323, 92], [325, 81], [344, 80]] },
      cristales: { level: 3, poly: [[514, 126], [540, 112], [575, 96], [626, 96], [650, 108], [650, 127], [614, 147], [602, 148], [586, 156], [566, 150], [536, 135]] },
      jardin: { level: 0, poly: [[496, 404], [541, 377], [576, 369], [626, 369], [655, 384], [657, 397], [672, 409], [676, 423], [652, 429], [632, 431], [624, 447],
        [597, 447], [590, 442], [566, 442], [560, 447], [534, 447], [528, 433], [510, 429], [491, 424], [490, 417]] },
      puente: { level: 0, poly: [[2, 490], [14, 481], [46, 470], [82, 452], [92, 429], [142, 451], [114, 457], [108, 470], [70, 483], [66, 496], [34, 512], [2, 528]] }
    },
    links: [
      { zones: ['puente', 'plaza'], poly: [[98, 436], [139, 457], [150, 444], [196, 372], [198, 362], [158, 342], [152, 352], [108, 422]], path: [[117, 446], [128, 434], [175, 359], [184, 350]] },
      { zones: ['plaza', 'servidores'], poly: [[200, 146], [242, 132], [262, 146], [220, 166]], path: [[232, 156], [222, 137]] },
      { zones: ['plaza', 'nucleo'], poly: [[301, 249], [321, 260], [302, 297], [274, 285]], path: [[286, 294], [290, 285], [309, 260], [313, 251]] },
      { zones: ['plaza', 'mirador'], poly: [[353, 100], [373, 100], [373, 142], [353, 142]], path: [[363, 145], [363, 98]] },
      { zones: ['plaza', 'cristales'], poly: [[535, 137], [562, 151], [570, 144], [544, 130], [535, 137], [508, 169], [500, 178], [530, 192], [537, 183], [562, 151]], path: [[514, 186], [522, 176], [549, 145], [556, 137]] },
      { zones: ['plaza', 'jardin'], poly: [[446, 360], [474, 336], [486, 348], [492, 363], [518, 367], [542, 379], [500, 408], [471, 396], [460, 382], [456, 368]], path: [[456, 350], [476, 372], [508, 392], [516, 398]] }
    ],
    // Lo sólido dentro de una zona: macetas y cristales (las lámparas y los bloques de los bordes ya quedan afuera) y el
    // pie de la terminal.
    obstacles: [
      { rect: [25, 475, 10, 6], terminal: 'data_forest' },
      { rect: [560, 111, 24, 11] }, { rect: [613, 105, 40, 19] }, { rect: [593, 134, 26, 12] }, { rect: [580, 88, 22, 12] },
      { rect: [558, 372, 20, 20] }, { rect: [530, 403, 20, 21] }, { rect: [607, 403, 20, 21] }
    ],

    spawn: { x: 58, y: 478, zone: 'puente' },
    // La única salida: la terminal del puente, de vuelta al claro del bosque.
    terminals: [{ area: 'data_forest', x: 30, y: 480, zone: 'puente' }],

    // El Núcleo de Evolución: center es donde se para la que lo usa; face, lo que se toca (toda la plataforma, con su frente).
    core: { center: { x: 362, y: 233, zone: 'nucleo' }, zone: 'nucleo', face: [[332, 188], [392, 188], [439, 215], [439, 264], [396, 291], [328, 291], [285, 264], [285, 215]] },

    pois: [
      { id: 'nucleoVista', name: 'Núcleo de Evolución', x: 268, y: 236, zone: 'plaza', activity: 'terminal', attraction: 'core', stayMs: [8000, 13000],
        spots: [{ x: 268, y: 236, tx: 362 }, { x: 456, y: 240, tx: 362 }] },
      { id: 'servidores', name: 'Sala de servidores', x: 214, y: 138, zone: 'servidores', activity: 'terminal', stayMs: [8000, 13000],
        spots: [{ x: 200, y: 142, tx: 180 }, { x: 230, y: 128, tx: 250 }] },
      { id: 'cristalesMemoria', name: 'Cristales de memoria', x: 590, y: 124, zone: 'cristales', activity: 'terminal', stayMs: [9000, 14000],
        spots: [{ x: 592, y: 124, tx: 572 }, { x: 602, y: 112, tx: 633 }, { x: 582, y: 142, tx: 606 }] },
      { id: 'jardinDigital', name: 'Jardín digital', x: 578, y: 418, zone: 'jardin', activity: 'view', stayMs: [16000, 28000],
        spots: [{ x: 566, y: 412 }, { x: 592, y: 424 }, { x: 640, y: 410 }] },
      { id: 'mirador', name: 'Mirador', x: 363, y: 78, zone: 'mirador', activity: 'view', stayMs: [10000, 16000],
        spots: [{ x: 354, y: 76 }, { x: 376, y: 78 }] },
      { id: 'datosPlaza', name: 'Datos a la deriva', x: 500, y: 240, zone: 'plaza', activity: 'watch', stayMs: [6000, 10000],
        spots: [{ x: 500, y: 240 }, { x: 160, y: 250 }, { x: 430, y: 330 }, { x: 250, y: 330 }] }
    ],
    flowers: [],
    ambient: { water: [] },

    overlay: { src: 'sprites/world/nexus_steps.png', parts: [
      { sx: 0, sy: 0, w: 80, h: 76, x: 280, y: 255 },   // escalones del núcleo
      { sx: 80, sy: 0, w: 48, h: 46, x: 351, y: 113 }   // escalones del mirador
    ] },

    // Luces del lugar (world/nexusAmbience.js). Los rectángulos (px del mapa) son dibujos del propio fondo: sólo brillan
    // sus píxeles de color. lines: por dónde corre un pulso de datos. motes: datos flotando en el vacío.
    fx: {
      mint: [[247, 112, 32, 24], [470, 114, 31, 23], [135, 170, 34, 27], [90, 161, 30, 22], [43, 229, 33, 24], [104, 309, 33, 24], [617, 201, 30, 27],
        [635, 263, 32, 25], [575, 302, 33, 23], [397, 364, 32, 25], [233, 376, 33, 25], [467, 395, 28, 25], [659, 381, 28, 23], [564, 444, 29, 22],
        [304, 86, 26, 24], [399, 86, 27, 24], [585, 150, 30, 24], [34, 500, 32, 27],
        [60, 266, 32, 18], [82, 286, 39, 19], [148, 316, 29, 20], [219, 363, 30, 21], [282, 388, 32, 18], [340, 388, 26, 16], [427, 368, 31, 18],
        [479, 324, 34, 19], [576, 190, 30, 15], [634, 228, 32, 17], [629, 258, 28, 14], [80, 195, 28, 18], [184, 152, 26, 17]],
      servers: [[240, 82, 17, 17], [139, 137, 18, 16], [99, 72, 36, 48], [150, 48, 34, 42]],
      trees: [[325, 35, 21, 24], [383, 35, 21, 24], [555, 348, 24, 26], [528, 379, 24, 26], [606, 379, 24, 26], [126, 294, 28, 44], [191, 320, 28, 44]],
      crystals: [[560, 101, 24, 21], [613, 89, 40, 34], [594, 125, 24, 20]],
      core: [[284, 246, 45, 26], [396, 246, 44, 26]],
      screen: [340, 276, 46, 10],
      // (v1.22.2) Las gemas del núcleo, por turnos, y los circuitos del vacío.
      gems: [[354, 200, 20, 20], [383, 224, 22, 15], [353, 239, 18, 19], [316, 219, 24, 17]],
      circuits: [[17, 27, 62, 37], [172, 0, 82, 32], [433, 3, 62, 34], [615, 28, 90, 43], [5, 122, 61, 58], [663, 167, 58, 45], [24, 333, 57, 46],
        [658, 315, 46, 43], [222, 454, 86, 50], [361, 453, 109, 78], [639, 486, 71, 49]],
      lines: [[[176, 153], [238, 119]], [[452, 372], [500, 346]], [[498, 403], [540, 380]], [[404, 118], [452, 118]]],
      motes: [[40, 380], [120, 60], [230, 470], [430, 470], [470, 60], [690, 160], [690, 300], [270, 60], [20, 200], [440, 520], [700, 490], [555, 40]]
    }
  };
})();
