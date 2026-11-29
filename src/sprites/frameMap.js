// src/sprites/frameMap.js
// Solo datos. Un único FRAME_MAP para todos los bichos.

// TAMAÑOS: la granja dibuja los remasters a escala 1, así que el alto en el sheet ES el tamaño en
// pantalla. H = alto del idle (parado) según la etapa; las demás filas quedan en proporción.
// Los baby toman como referencia a Tsunomon (56); la Mega, a Sakuyamon tal cual (111). En el medio
// se escalona sin agrandar nada por encima de su tamaño real (el pixel art agrandado se ensucia):
//   Baby I   Punimon 46       Relemon 46       Botamon 46       YukimiBotamon 46
//   Baby II  Tsunomon 56      Viximon 56       Koromon 56       Nyaromon 56
//   Rookie   Gabumon 84       Renamon 84       Agumon 84        Salamon 72 (macizo)
//   Champion Garurumon 88     Kyubimon 90      Greymon 97       BlackGatomon 101
//   Ultimate WereGarurumon 104  Taomon 102     MetalGreymon 97  LadyDevimon 101
//   Mega     MetalGarurumon 108  Sakuyamon 111  WarGreymon 101  Lilithmon 109
//            Sakuyamon Miko 111 y Omnimon 111 (sólo admin / sólo dev)
// Cuadrúpedos (Garurumon, Kyubimon, MetalGarurumon): más bajos pero mucho más anchos.
// Greymon, MetalGreymon, WarGreymon, BlackGatomon y LadyDevimon van a su tamaño real de píxel
// (~100): más grandes se ensuciarían y más chicos perderían detalle.
// La pantalla de detalle no depende de esto: ajusta cada especie a su recuadro (fitScale).
//
// Línea de Gabumon (Punimon, Gabumon, Garurumon, WereGarurumon, MetalGarurumon) y baby de Renamon
// (Relemon, Viximon): remaster_hd.png es el original de 4×8 celdas de 256px con los pies alineados.
// Cada celda se reduce con un solo factor por especie (el primer frame del idle, la pose quieta sin
// marcas de efecto, mide el alto de la tabla), centrada en el contenido de toda la hoja
// (desplazamiento fijo, sin temblor) y con los pies abajo; `hd` hace eso en memoria y sigue como
// grid, así que estas especies no tienen remaster.png: sólo el original y el sheet.
//   Gabumon en adelante: original HD de verdad (~200px de alto, detalle fino), reducido como
//   Lilithmon: `npm run sheet -- hd <especie> --height H --filter smooth` (MetalGarurumon con
//   --cell 160: es muy ancho).
//   Baby (Punimon, Relemon, Viximon): su original es pixel art chico ampliado ~3×; se reduce con
//   moda: `npm run sheet -- hd <especie> --height H --filter mode` (celdas de 128).

window.FRAME_MAP = {

  // Huevos (etapa Digitama, ver rules.js): una hoja compartida, assets/sprites/eggs/sheet.png,
  // hecha desde source.png (huevos de DW DS: 6 bloques × 3 frames × 8 filas). Fondo y grilla
  // quitados, cada huevo a ×2 (vecino más cercano) en celdas de 64px, centrado y apoyado abajo.
  // Celda del frame f del huevo (bloque b, fila r), contando desde 0: x = (b*3 + f) * 64, y = r * 64.
  // Sólo tienen idle: las demás animaciones caen en idle (spriteAnimator) y en la granja no caminan.
  digitama_punimon: { // blanco con espiral roja: bloque 2, fila 1
    sheet: 'eggs/sheet.png',
    fps: { idle: 3 },
    idle: [ // bamboleo: normal, estirado, normal, aplastado
      { x: 192, y:   6, w:64, h: 58 },
      { x: 256, y:   6, w:64, h: 58 },
      { x: 192, y:   6, w:64, h: 58 },
      { x: 320, y:   6, w:64, h: 58 }
    ]
  },

  digitama_relemon: { // amarillo con corazón: bloque 4, fila 5
    sheet: 'eggs/sheet.png',
    fps: { idle: 3 },
    idle: [ // bamboleo: normal, estirado, normal, aplastado
      { x: 576, y: 262, w:64, h: 58 },
      { x: 640, y: 262, w:64, h: 58 },
      { x: 576, y: 262, w:64, h: 58 },
      { x: 704, y: 262, w:64, h: 58 }
    ]
  },

  digitama_botamon: { // naranja con vetas: bloque 3, fila 2
    sheet: 'eggs/sheet.png',
    fps: { idle: 3 },
    idle: [ // bamboleo: normal, estirado, normal, aplastado
      { x: 384, y:  70, w:64, h: 58 },
      { x: 448, y:  70, w:64, h: 58 },
      { x: 384, y:  70, w:64, h: 58 },
      { x: 512, y:  70, w:64, h: 58 }
    ]
  },

  digitama_yukimibotamon: { // violeta con vetas oscuras: bloque 3, fila 6
    sheet: 'eggs/sheet.png',
    fps: { idle: 3 },
    idle: [ // bamboleo: normal, estirado, normal, aplastado
      { x: 384, y: 326, w:64, h: 58 },
      { x: 448, y: 326, w:64, h: 58 },
      { x: 384, y: 326, w:64, h: 58 },
      { x: 512, y: 326, w:64, h: 58 }
    ]
  },

  // Punimon (Baby I): `hd punimon --height 46 --filter mode` (ver arriba).
  punimon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  75, w:128, h: 53 },
      { x:128, y:  75, w:128, h: 53 },
      { x:256, y:  75, w:128, h: 53 },
      { x:384, y:  75, w:128, h: 53 }
    ],
    walk: [ // saltitos
      { x:  0, y: 207, w:128, h: 49 },
      { x:128, y: 207, w:128, h: 49 },
      { x:256, y: 207, w:128, h: 49 },
      { x:384, y: 207, w:128, h: 49 }
    ],
    attack: [ // burbuja (sin usar todavía)
      { x:  0, y: 336, w:128, h: 48 },
      { x:128, y: 336, w:128, h: 48 },
      { x:256, y: 336, w:128, h: 48 },
      { x:384, y: 336, w:128, h: 48 }
    ],
    celebrate: [
      { x:  0, y: 453, w:128, h: 59 },
      { x:128, y: 453, w:128, h: 59 },
      { x:256, y: 453, w:128, h: 59 },
      { x:384, y: 453, w:128, h: 59 }
    ],
    eat: [
      { x:  0, y: 591, w:128, h: 49 },
      { x:128, y: 591, w:128, h: 49 },
      { x:256, y: 591, w:128, h: 49 },
      { x:384, y: 591, w:128, h: 49 }
    ],
    sleep: [
      { x:  0, y: 728, w:128, h: 40 },
      { x:128, y: 728, w:128, h: 40 },
      { x:256, y: 728, w:128, h: 40 },
      { x:384, y: 728, w:128, h: 40 }
    ],
    play: [ // pelota
      { x:  0, y: 850, w:128, h: 46 },
      { x:128, y: 850, w:128, h: 46 },
      { x:256, y: 850, w:128, h: 46 },
      { x:384, y: 850, w:128, h: 46 }
    ],
    pet: [ // corazón
      { x:  0, y: 971, w:128, h: 53 },
      { x:128, y: 971, w:128, h: 53 },
      { x:256, y: 971, w:128, h: 53 },
      { x:384, y: 971, w:128, h: 53 }
    ]
  },

  // Relemon (Baby I) y Viximon (Baby II), los baby de Renamon: `hd relemon --height 46 --filter mode`
  // y `hd viximon --height 56 --filter mode` (ver arriba).
  relemon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  63, w:128, h: 65 },
      { x:128, y:  63, w:128, h: 65 },
      { x:256, y:  63, w:128, h: 65 },
      { x:384, y:  63, w:128, h: 65 }
    ],
    walk: [ // saltitos
      { x:  0, y: 186, w:128, h: 70 },
      { x:128, y: 186, w:128, h: 70 },
      { x:256, y: 186, w:128, h: 70 },
      { x:384, y: 186, w:128, h: 70 }
    ],
    attack: [ // se hace piedra (sin usar todavía)
      { x:  0, y: 329, w:128, h: 55 },
      { x:128, y: 329, w:128, h: 55 },
      { x:256, y: 329, w:128, h: 55 },
      { x:384, y: 329, w:128, h: 55 }
    ],
    celebrate: [
      { x:  0, y: 456, w:128, h: 56 },
      { x:128, y: 456, w:128, h: 56 },
      { x:256, y: 456, w:128, h: 56 },
      { x:384, y: 456, w:128, h: 56 }
    ],
    eat: [
      { x:  0, y: 590, w:128, h: 50 },
      { x:128, y: 590, w:128, h: 50 },
      { x:256, y: 590, w:128, h: 50 },
      { x:384, y: 590, w:128, h: 50 }
    ],
    sleep: [
      { x:  0, y: 721, w:128, h: 47 },
      { x:128, y: 721, w:128, h: 47 },
      { x:256, y: 721, w:128, h: 47 },
      { x:384, y: 721, w:128, h: 47 }
    ],
    play: [ // pelota
      { x:  0, y: 835, w:128, h: 61 },
      { x:128, y: 835, w:128, h: 61 },
      { x:256, y: 835, w:128, h: 61 },
      { x:384, y: 835, w:128, h: 61 }
    ],
    pet: [ // corazón
      { x:  0, y: 961, w:128, h: 63 },
      { x:128, y: 961, w:128, h: 63 },
      { x:256, y: 961, w:128, h: 63 },
      { x:384, y: 961, w:128, h: 63 }
    ]
  },

  viximon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  69, w:128, h: 59 },
      { x:128, y:  69, w:128, h: 59 },
      { x:256, y:  69, w:128, h: 59 },
      { x:384, y:  69, w:128, h: 59 }
    ],
    walk: [
      { x:  0, y: 200, w:128, h: 56 },
      { x:128, y: 200, w:128, h: 56 },
      { x:256, y: 200, w:128, h: 56 },
      { x:384, y: 200, w:128, h: 56 }
    ],
    attack: [ // sin usar todavía
      { x:  0, y: 326, w:128, h: 58 },
      { x:128, y: 326, w:128, h: 58 },
      { x:256, y: 326, w:128, h: 58 },
      { x:384, y: 326, w:128, h: 58 }
    ],
    celebrate: [
      { x:  0, y: 448, w:128, h: 64 },
      { x:128, y: 448, w:128, h: 64 },
      { x:256, y: 448, w:128, h: 64 },
      { x:384, y: 448, w:128, h: 64 }
    ],
    eat: [
      { x:  0, y: 582, w:128, h: 58 },
      { x:128, y: 582, w:128, h: 58 },
      { x:256, y: 582, w:128, h: 58 },
      { x:384, y: 582, w:128, h: 58 }
    ],
    sleep: [
      { x:  0, y: 729, w:128, h: 39 },
      { x:128, y: 729, w:128, h: 39 },
      { x:256, y: 729, w:128, h: 39 },
      { x:384, y: 729, w:128, h: 39 }
    ],
    play: [ // pelota
      { x:  0, y: 839, w:128, h: 57 },
      { x:128, y: 839, w:128, h: 57 },
      { x:256, y: 839, w:128, h: 57 },
      { x:384, y: 839, w:128, h: 57 }
    ],
    pet: [ // corazón
      { x:  0, y: 969, w:128, h: 55 },
      { x:128, y: 969, w:128, h: 55 },
      { x:256, y: 969, w:128, h: 55 },
      { x:384, y: 969, w:128, h: 55 }
    ]
  },

  // Tsunomon remaster: `npm run sheet -- grid tsunomon --height 56`.
  // remaster.png = original 1024×2048 reducido a la mitad (pixel art 2×2, sin pérdida).
  tsunomon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  72, w:128, h: 56 },
      { x:128, y:  72, w:128, h: 56 },
      { x:256, y:  72, w:128, h: 56 },
      { x:384, y:  72, w:128, h: 56 }
    ],
    walk: [ // saltitos
      { x:  0, y: 201, w:128, h: 55 },
      { x:128, y: 201, w:128, h: 55 },
      { x:256, y: 201, w:128, h: 55 },
      { x:384, y: 201, w:128, h: 55 }
    ],
    attack: [ // embestida con el cuerno (sin usar todavía)
      { x:  0, y: 330, w:128, h: 54 },
      { x:128, y: 330, w:128, h: 54 },
      { x:256, y: 330, w:128, h: 54 },
      { x:384, y: 330, w:128, h: 54 }
    ],
    celebrate: [
      { x:  0, y: 456, w:128, h: 56 },
      { x:128, y: 456, w:128, h: 56 },
      { x:256, y: 456, w:128, h: 56 },
      { x:384, y: 456, w:128, h: 56 }
    ],
    eat: [
      { x:  0, y: 586, w:128, h: 54 },
      { x:128, y: 586, w:128, h: 54 },
      { x:256, y: 586, w:128, h: 54 },
      { x:384, y: 586, w:128, h: 54 }
    ],
    sleep: [
      { x:  0, y: 736, w:128, h: 32 },
      { x:128, y: 736, w:128, h: 32 },
      { x:256, y: 736, w:128, h: 32 },
      { x:384, y: 736, w:128, h: 32 }
    ],
    play: [ // pelota
      { x:  0, y: 842, w:128, h: 54 },
      { x:128, y: 842, w:128, h: 54 },
      { x:256, y: 842, w:128, h: 54 },
      { x:384, y: 842, w:128, h: 54 }
    ],
    pet: [ // corazón
      { x:  0, y: 969, w:128, h: 55 },
      { x:128, y: 969, w:128, h: 55 },
      { x:256, y: 969, w:128, h: 55 },
      { x:384, y: 969, w:128, h: 55 }
    ]
  },

  // Renamon remaster: sheet.png ya transparente, grilla de 128px (4 columnas × 8 filas),
  // cada fila alineada abajo (pies en la misma línea). Original sin reordenar: remaster.png.
  // `npm run sheet -- grid renamon --height 84`.
  renamon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [ // parado
      { x:  0, y:  44, w:128, h: 84 },
      { x:128, y:  44, w:128, h: 84 },
      { x:256, y:  44, w:128, h: 84 },
      { x:384, y:  44, w:128, h: 84 }
    ],
    walk: [ // caminando de frente
      { x:  0, y: 176, w:128, h: 80 },
      { x:128, y: 176, w:128, h: 80 },
      { x:256, y: 176, w:128, h: 80 },
      { x:384, y: 176, w:128, h: 80 }
    ],
    attack: [ // Koyousetsu (sin usar todavía)
      { x:  0, y: 306, w:128, h: 78 },
      { x:128, y: 306, w:128, h: 78 },
      { x:256, y: 306, w:128, h: 78 },
      { x:384, y: 306, w:128, h: 78 }
    ],
    celebrate: [
      { x:  0, y: 431, w:128, h: 81 },
      { x:128, y: 431, w:128, h: 81 },
      { x:256, y: 431, w:128, h: 81 },
      { x:384, y: 431, w:128, h: 81 }
    ],
    eat: [
      { x:  0, y: 580, w:128, h: 60 },
      { x:128, y: 580, w:128, h: 60 },
      { x:256, y: 580, w:128, h: 60 },
      { x:384, y: 580, w:128, h: 60 }
    ],
    sleep: [
      { x:  0, y: 737, w:128, h: 31 },
      { x:128, y: 737, w:128, h: 31 },
      { x:256, y: 737, w:128, h: 31 },
      { x:384, y: 737, w:128, h: 31 }
    ],
    play: [ // lanza una manzana
      { x:  0, y: 836, w:128, h: 60 },
      { x:128, y: 836, w:128, h: 60 },
      { x:256, y: 836, w:128, h: 60 },
      { x:384, y: 836, w:128, h: 60 }
    ],
    pet: [ // corazón
      { x:  0, y: 962, w:128, h: 62 },
      { x:128, y: 962, w:128, h: 62 },
      { x:256, y: 962, w:128, h: 62 },
      { x:384, y: 962, w:128, h: 62 }
    ]
  },

  // Kyubimon y Taomon remaster: mismo formato que Renamon.
  // `npm run sheet -- grid kyubimon --height 90` y `npm run sheet -- grid taomon --height 102`.
  kyubimon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  38, w:128, h: 90 },
      { x:128, y:  38, w:128, h: 90 },
      { x:256, y:  38, w:128, h: 90 },
      { x:384, y:  38, w:128, h: 90 }
    ],
    walk: [
      { x:  0, y: 174, w:128, h: 82 },
      { x:128, y: 174, w:128, h: 82 },
      { x:256, y: 174, w:128, h: 82 },
      { x:384, y: 174, w:128, h: 82 }
    ],
    attack: [ // Kitsune-bi
      { x:  0, y: 287, w:128, h: 97 },
      { x:128, y: 287, w:128, h: 97 },
      { x:256, y: 287, w:128, h: 97 },
      { x:384, y: 287, w:128, h: 97 }
    ],
    celebrate: [
      { x:  0, y: 419, w:128, h: 93 },
      { x:128, y: 419, w:128, h: 93 },
      { x:256, y: 419, w:128, h: 93 },
      { x:384, y: 419, w:128, h: 93 }
    ],
    eat: [
      { x:  0, y: 551, w:128, h: 89 },
      { x:128, y: 551, w:128, h: 89 },
      { x:256, y: 551, w:128, h: 89 },
      { x:384, y: 551, w:128, h: 89 }
    ],
    sleep: [
      { x:  0, y: 689, w:128, h: 79 },
      { x:128, y: 689, w:128, h: 79 },
      { x:256, y: 689, w:128, h: 79 },
      { x:384, y: 689, w:128, h: 79 }
    ],
    play: [
      { x:  0, y: 813, w:128, h: 83 },
      { x:128, y: 813, w:128, h: 83 },
      { x:256, y: 813, w:128, h: 83 },
      { x:384, y: 813, w:128, h: 83 }
    ],
    pet: [
      { x:  0, y: 934, w:128, h: 90 },
      { x:128, y: 934, w:128, h: 90 },
      { x:256, y: 934, w:128, h: 90 },
      { x:384, y: 934, w:128, h: 90 }
    ]
  },

  taomon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  26, w:128, h:102 },
      { x:128, y:  26, w:128, h:102 },
      { x:256, y:  26, w:128, h:102 },
      { x:384, y:  26, w:128, h:102 }
    ],
    walk: [
      { x:  0, y: 160, w:128, h: 96 },
      { x:128, y: 160, w:128, h: 96 },
      { x:256, y: 160, w:128, h: 96 },
      { x:384, y: 160, w:128, h: 96 }
    ],
    attack: [ // Bonhitsusen
      { x:  0, y: 282, w:128, h:102 },
      { x:128, y: 282, w:128, h:102 },
      { x:256, y: 282, w:128, h:102 },
      { x:384, y: 282, w:128, h:102 }
    ],
    celebrate: [
      { x:  0, y: 415, w:128, h: 97 },
      { x:128, y: 415, w:128, h: 97 },
      { x:256, y: 415, w:128, h: 97 },
      { x:384, y: 415, w:128, h: 97 }
    ],
    eat: [
      { x:  0, y: 538, w:128, h:102 },
      { x:128, y: 538, w:128, h:102 },
      { x:256, y: 538, w:128, h:102 },
      { x:384, y: 538, w:128, h:102 }
    ],
    sleep: [
      { x:  0, y: 667, w:128, h:101 },
      { x:128, y: 667, w:128, h:101 },
      { x:256, y: 667, w:128, h:101 },
      { x:384, y: 667, w:128, h:101 }
    ],
    play: [
      { x:  0, y: 795, w:128, h:101 },
      { x:128, y: 795, w:128, h:101 },
      { x:256, y: 795, w:128, h:101 },
      { x:384, y: 795, w:128, h:101 }
    ],
    pet: [
      { x:  0, y: 923, w:128, h:101 },
      { x:128, y: 923, w:128, h:101 },
      { x:256, y: 923, w:128, h:101 },
      { x:384, y: 923, w:128, h:101 }
    ]
  },

  // Sakuyamon remaster: mismo formato que Renamon (`npm run sheet -- grid sakuyamon --height 111`,
  // que es su alto original: es la referencia de tamaños).
  sakuyamon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  17, w:128, h:111 },
      { x:128, y:  17, w:128, h:111 },
      { x:256, y:  17, w:128, h:111 },
      { x:384, y:  17, w:128, h:111 }
    ],
    walk: [
      { x:  0, y: 152, w:128, h:104 },
      { x:128, y: 152, w:128, h:104 },
      { x:256, y: 152, w:128, h:104 },
      { x:384, y: 152, w:128, h:104 }
    ],
    attack: [
      { x:  0, y: 267, w:128, h:117 },
      { x:128, y: 267, w:128, h:117 },
      { x:256, y: 267, w:128, h:117 },
      { x:384, y: 267, w:128, h:117 }
    ],
    celebrate: [
      { x:  0, y: 401, w:128, h:111 },
      { x:128, y: 401, w:128, h:111 },
      { x:256, y: 401, w:128, h:111 },
      { x:384, y: 401, w:128, h:111 }
    ],
    eat: [
      { x:  0, y: 543, w:128, h: 97 },
      { x:128, y: 543, w:128, h: 97 },
      { x:256, y: 543, w:128, h: 97 },
      { x:384, y: 543, w:128, h: 97 }
    ],
    sleep: [
      { x:  0, y: 670, w:128, h: 98 },
      { x:128, y: 670, w:128, h: 98 },
      { x:256, y: 670, w:128, h: 98 },
      { x:384, y: 670, w:128, h: 98 }
    ],
    play: [
      { x:  0, y: 803, w:128, h: 93 },
      { x:128, y: 803, w:128, h: 93 },
      { x:256, y: 803, w:128, h: 93 },
      { x:384, y: 803, w:128, h: 93 }
    ],
    pet: [
      { x:  0, y: 919, w:128, h:105 },
      { x:128, y: 919, w:128, h:105 },
      { x:256, y: 919, w:128, h:105 },
      { x:384, y: 919, w:128, h:105 }
    ]
  },

  // Sakuyamon Modo Miko y Lilithmon: por ahora sólo se eligen desde el panel admin.
  // Miko trae las filas 5-8 dibujadas más grandes; se igualan con
  // `npm run sheet -- grid sakuyamon_miko --height 111 --scale eat=0.71,sleep=0.71,play=0.71,pet=0.71 --filter palette`
  // (avisa que attack se recorta: sólo unos pétalos sueltos en los bordes del frame 3).
  // Ojo: su idle en remaster.png mide 91px, así que a 111 se agranda ×1.22 (las filas 5-8 quedan ×0.87).
  sakuyamon_miko: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  17, w:128, h:111 },
      { x:128, y:  17, w:128, h:111 },
      { x:256, y:  17, w:128, h:111 },
      { x:384, y:  17, w:128, h:111 }
    ],
    walk: [
      { x:  0, y: 149, w:128, h:107 },
      { x:128, y: 149, w:128, h:107 },
      { x:256, y: 149, w:128, h:107 },
      { x:384, y: 149, w:128, h:107 }
    ],
    attack: [
      { x:  0, y: 274, w:128, h:110 },
      { x:128, y: 274, w:128, h:110 },
      { x:256, y: 274, w:128, h:110 },
      { x:384, y: 274, w:128, h:110 }
    ],
    celebrate: [
      { x:  0, y: 401, w:128, h:111 },
      { x:128, y: 401, w:128, h:111 },
      { x:256, y: 401, w:128, h:111 },
      { x:384, y: 401, w:128, h:111 }
    ],
    eat: [
      { x:  0, y: 558, w:128, h: 82 },
      { x:128, y: 558, w:128, h: 82 },
      { x:256, y: 558, w:128, h: 82 },
      { x:384, y: 558, w:128, h: 82 }
    ],
    sleep: [
      { x:  0, y: 699, w:128, h: 69 },
      { x:128, y: 699, w:128, h: 69 },
      { x:256, y: 699, w:128, h: 69 },
      { x:384, y: 699, w:128, h: 69 }
    ],
    play: [ // juega con un kudagitsune
      { x:  0, y: 822, w:128, h: 74 },
      { x:128, y: 822, w:128, h: 74 },
      { x:256, y: 822, w:128, h: 74 },
      { x:384, y: 822, w:128, h: 74 }
    ],
    pet: [
      { x:  0, y: 913, w:128, h:111 },
      { x:128, y: 913, w:128, h:111 },
      { x:256, y: 913, w:128, h:111 },
      { x:384, y: 913, w:128, h:111 }
    ]
  },

  // Lilithmon remaster desde dos HD: remaster_hd.png (idle, walk, attack, celebrate) y
  // remaster_hd_ext.png (eat, sleep, play, pet), dibujada más alta. Se limpia el alfa, cada celda
  // se reduce (×0.43 y ×0.364, misma altura de pie) a la grilla de 128px en remaster.png, luego
  // `npm run sheet -- grid lilithmon` (109px tal cual, ya en el rango de las Mega).
  lilithmon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  19, w:128, h:109 },
      { x:128, y:  19, w:128, h:109 },
      { x:256, y:  19, w:128, h:109 },
      { x:384, y:  19, w:128, h:109 }
    ],
    walk: [
      { x:  0, y: 149, w:128, h:107 },
      { x:128, y: 149, w:128, h:107 },
      { x:256, y: 149, w:128, h:107 },
      { x:384, y: 149, w:128, h:107 }
    ],
    attack: [ // Nazar Nail
      { x:  0, y: 276, w:128, h:108 },
      { x:128, y: 276, w:128, h:108 },
      { x:256, y: 276, w:128, h:108 },
      { x:384, y: 276, w:128, h:108 }
    ],
    celebrate: [
      { x:  0, y: 405, w:128, h:107 },
      { x:128, y: 405, w:128, h:107 },
      { x:256, y: 405, w:128, h:107 },
      { x:384, y: 405, w:128, h:107 }
    ],
    eat: [
      { x:  0, y: 532, w:128, h:108 },
      { x:128, y: 532, w:128, h:108 },
      { x:256, y: 532, w:128, h:108 },
      { x:384, y: 532, w:128, h:108 }
    ],
    sleep: [
      { x:  0, y: 705, w:128, h: 63 },
      { x:128, y: 705, w:128, h: 63 },
      { x:256, y: 705, w:128, h: 63 },
      { x:384, y: 705, w:128, h: 63 }
    ],
    play: [
      { x:  0, y: 788, w:128, h:108 },
      { x:128, y: 788, w:128, h:108 },
      { x:256, y: 788, w:128, h:108 },
      { x:384, y: 788, w:128, h:108 }
    ],
    pet: [
      { x:  0, y: 914, w:128, h:110 },
      { x:128, y: 914, w:128, h:110 },
      { x:256, y: 914, w:128, h:110 },
      { x:384, y: 914, w:128, h:110 }
    ]
  },

  // Línea de Gabumon (Punimon → Tsunomon → Gabumon…, ver rules.js).
  // `npm run sheet -- hd gabumon --height 84 --filter smooth`; garurumon 88, weregarurumon 104 y
  // metalgarurumon 108 (este con --cell 160), con el mismo comando (ver arriba).
  gabumon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  40, w:128, h: 88 },
      { x:128, y:  40, w:128, h: 88 },
      { x:256, y:  40, w:128, h: 88 },
      { x:384, y:  40, w:128, h: 88 }
    ],
    walk: [
      { x:  0, y: 173, w:128, h: 83 },
      { x:128, y: 173, w:128, h: 83 },
      { x:256, y: 173, w:128, h: 83 },
      { x:384, y: 173, w:128, h: 83 }
    ],
    attack: [ // Petit Fire
      { x:  0, y: 298, w:128, h: 86 },
      { x:128, y: 298, w:128, h: 86 },
      { x:256, y: 298, w:128, h: 86 },
      { x:384, y: 298, w:128, h: 86 }
    ],
    celebrate: [
      { x:  0, y: 433, w:128, h: 79 },
      { x:128, y: 433, w:128, h: 79 },
      { x:256, y: 433, w:128, h: 79 },
      { x:384, y: 433, w:128, h: 79 }
    ],
    eat: [
      { x:  0, y: 553, w:128, h: 87 },
      { x:128, y: 553, w:128, h: 87 },
      { x:256, y: 553, w:128, h: 87 },
      { x:384, y: 553, w:128, h: 87 }
    ],
    sleep: [
      { x:  0, y: 710, w:128, h: 58 },
      { x:128, y: 710, w:128, h: 58 },
      { x:256, y: 710, w:128, h: 58 },
      { x:384, y: 710, w:128, h: 58 }
    ],
    play: [ // pelota
      { x:  0, y: 815, w:128, h: 81 },
      { x:128, y: 815, w:128, h: 81 },
      { x:256, y: 815, w:128, h: 81 },
      { x:384, y: 815, w:128, h: 81 }
    ],
    pet: [ // corazón
      { x:  0, y: 934, w:128, h: 90 },
      { x:128, y: 934, w:128, h: 90 },
      { x:256, y: 934, w:128, h: 90 },
      { x:384, y: 934, w:128, h: 90 }
    ]
  },

  garurumon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  36, w:128, h: 92 },
      { x:128, y:  36, w:128, h: 92 },
      { x:256, y:  36, w:128, h: 92 },
      { x:384, y:  36, w:128, h: 92 }
    ],
    walk: [
      { x:  0, y: 166, w:128, h: 90 },
      { x:128, y: 166, w:128, h: 90 },
      { x:256, y: 166, w:128, h: 90 },
      { x:384, y: 166, w:128, h: 90 }
    ],
    attack: [ // Fox Fire
      { x:  0, y: 287, w:128, h: 97 },
      { x:128, y: 287, w:128, h: 97 },
      { x:256, y: 287, w:128, h: 97 },
      { x:384, y: 287, w:128, h: 97 }
    ],
    celebrate: [
      { x:  0, y: 409, w:128, h:103 },
      { x:128, y: 409, w:128, h:103 },
      { x:256, y: 409, w:128, h:103 },
      { x:384, y: 409, w:128, h:103 }
    ],
    eat: [
      { x:  0, y: 549, w:128, h: 91 },
      { x:128, y: 549, w:128, h: 91 },
      { x:256, y: 549, w:128, h: 91 },
      { x:384, y: 549, w:128, h: 91 }
    ],
    sleep: [
      { x:  0, y: 698, w:128, h: 70 },
      { x:128, y: 698, w:128, h: 70 },
      { x:256, y: 698, w:128, h: 70 },
      { x:384, y: 698, w:128, h: 70 }
    ],
    play: [ // pelota
      { x:  0, y: 807, w:128, h: 89 },
      { x:128, y: 807, w:128, h: 89 },
      { x:256, y: 807, w:128, h: 89 },
      { x:384, y: 807, w:128, h: 89 }
    ],
    pet: [ // corazón
      { x:  0, y: 914, w:128, h:110 },
      { x:128, y: 914, w:128, h:110 },
      { x:256, y: 914, w:128, h:110 },
      { x:384, y: 914, w:128, h:110 }
    ]
  },

  weregarurumon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  22, w:128, h:106 },
      { x:128, y:  22, w:128, h:106 },
      { x:256, y:  22, w:128, h:106 },
      { x:384, y:  22, w:128, h:106 }
    ],
    walk: [
      { x:  0, y: 153, w:128, h:103 },
      { x:128, y: 153, w:128, h:103 },
      { x:256, y: 153, w:128, h:103 },
      { x:384, y: 153, w:128, h:103 }
    ],
    attack: [ // Kaiser Nail
      { x:  0, y: 285, w:128, h: 99 },
      { x:128, y: 285, w:128, h: 99 },
      { x:256, y: 285, w:128, h: 99 },
      { x:384, y: 285, w:128, h: 99 }
    ],
    celebrate: [
      { x:  0, y: 407, w:128, h:105 },
      { x:128, y: 407, w:128, h:105 },
      { x:256, y: 407, w:128, h:105 },
      { x:384, y: 407, w:128, h:105 }
    ],
    eat: [
      { x:  0, y: 533, w:128, h:107 },
      { x:128, y: 533, w:128, h:107 },
      { x:256, y: 533, w:128, h:107 },
      { x:384, y: 533, w:128, h:107 }
    ],
    sleep: [
      { x:  0, y: 705, w:128, h: 63 },
      { x:128, y: 705, w:128, h: 63 },
      { x:256, y: 705, w:128, h: 63 },
      { x:384, y: 705, w:128, h: 63 }
    ],
    play: [ // pelota
      { x:  0, y: 800, w:128, h: 96 },
      { x:128, y: 800, w:128, h: 96 },
      { x:256, y: 800, w:128, h: 96 },
      { x:384, y: 800, w:128, h: 96 }
    ],
    pet: [ // corazón
      { x:  0, y: 920, w:128, h:104 },
      { x:128, y: 920, w:128, h:104 },
      { x:256, y: 920, w:128, h:104 },
      { x:384, y: 920, w:128, h:104 }
    ]
  },

  metalgarurumon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  50, w:160, h:110 },
      { x:160, y:  50, w:160, h:110 },
      { x:320, y:  50, w:160, h:110 },
      { x:480, y:  50, w:160, h:110 }
    ],
    walk: [
      { x:  0, y: 216, w:160, h:104 },
      { x:160, y: 216, w:160, h:104 },
      { x:320, y: 216, w:160, h:104 },
      { x:480, y: 216, w:160, h:104 }
    ],
    attack: [ // Cocytus Breath
      { x:  0, y: 368, w:160, h:112 },
      { x:160, y: 368, w:160, h:112 },
      { x:320, y: 368, w:160, h:112 },
      { x:480, y: 368, w:160, h:112 }
    ],
    celebrate: [
      { x:  0, y: 539, w:160, h:101 },
      { x:160, y: 539, w:160, h:101 },
      { x:320, y: 539, w:160, h:101 },
      { x:480, y: 539, w:160, h:101 }
    ],
    eat: [
      { x:  0, y: 698, w:160, h:102 },
      { x:160, y: 698, w:160, h:102 },
      { x:320, y: 698, w:160, h:102 },
      { x:480, y: 698, w:160, h:102 }
    ],
    sleep: [
      { x:  0, y: 883, w:160, h: 77 },
      { x:160, y: 883, w:160, h: 77 },
      { x:320, y: 883, w:160, h: 77 },
      { x:480, y: 883, w:160, h: 77 }
    ],
    play: [ // pelota
      { x:  0, y:1008, w:160, h:112 },
      { x:160, y:1008, w:160, h:112 },
      { x:320, y:1008, w:160, h:112 },
      { x:480, y:1008, w:160, h:112 }
    ],
    pet: [ // corazón
      { x:  0, y:1168, w:160, h:112 },
      { x:160, y:1168, w:160, h:112 },
      { x:320, y:1168, w:160, h:112 },
      { x:480, y:1168, w:160, h:112 }
    ]
  },

  // Línea de Agumon (Botamon → Koromon → Agumon → Greymon → MetalGreymon → WarGreymon) y línea de
  // Lilithmon (YukimiBotamon → Nyaromon → Salamon → BlackGatomon → LadyDevimon → Lilithmon):
  // remaster_hd.png es pixel art en una grilla exacta de 2×2. Champion en adelante a su tamaño real
  // (sin pérdida): `npm run sheet -- hd <especie> --factor 0.5 --filter mode`. Rookie y baby, a su
  // alto de la tabla: `hd <especie> --height H --filter mode` (Agumon 84, Salamon 72, baby 46/56).
  // Correcciones (DigiFarm-correcciones.zip): MetalGreymon y BlackGatomon se reemplazaron por
  // originales HD de verdad (no 2×2), reducidos como la línea de Gabumon:
  // `hd metalgreymon --height 97 --filter smooth` y `hd blackgatomon --height 101 --filter smooth`.
  // En Greymon sólo cambió el idle (el resto sigue en 2×2): mismo `--factor 0.5 --filter mode`.
  botamon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  81, w:128, h: 47 },
      { x:128, y:  81, w:128, h: 47 },
      { x:256, y:  81, w:128, h: 47 },
      { x:384, y:  81, w:128, h: 47 }
    ],
    walk: [
      { x:  0, y: 205, w:128, h: 51 },
      { x:128, y: 205, w:128, h: 51 },
      { x:256, y: 205, w:128, h: 51 },
      { x:384, y: 205, w:128, h: 51 }
    ],
    attack: [ // burbujas (sin usar todavía)
      { x:  0, y: 337, w:128, h: 47 },
      { x:128, y: 337, w:128, h: 47 },
      { x:256, y: 337, w:128, h: 47 },
      { x:384, y: 337, w:128, h: 47 }
    ],
    celebrate: [
      { x:  0, y: 461, w:128, h: 51 },
      { x:128, y: 461, w:128, h: 51 },
      { x:256, y: 461, w:128, h: 51 },
      { x:384, y: 461, w:128, h: 51 }
    ],
    eat: [ // manzana
      { x:  0, y: 592, w:128, h: 48 },
      { x:128, y: 592, w:128, h: 48 },
      { x:256, y: 592, w:128, h: 48 },
      { x:384, y: 592, w:128, h: 48 }
    ],
    sleep: [
      { x:  0, y: 730, w:128, h: 38 },
      { x:128, y: 730, w:128, h: 38 },
      { x:256, y: 730, w:128, h: 38 },
      { x:384, y: 730, w:128, h: 38 }
    ],
    play: [ // pelota
      { x:  0, y: 849, w:128, h: 47 },
      { x:128, y: 849, w:128, h: 47 },
      { x:256, y: 849, w:128, h: 47 },
      { x:384, y: 849, w:128, h: 47 }
    ],
    pet: [ // corazón
      { x:  0, y: 970, w:128, h: 54 },
      { x:128, y: 970, w:128, h: 54 },
      { x:256, y: 970, w:128, h: 54 },
      { x:384, y: 970, w:128, h: 54 }
    ]
  },

  koromon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  71, w:128, h: 57 },
      { x:128, y:  71, w:128, h: 57 },
      { x:256, y:  71, w:128, h: 57 },
      { x:384, y:  71, w:128, h: 57 }
    ],
    walk: [
      { x:  0, y: 194, w:128, h: 62 },
      { x:128, y: 194, w:128, h: 62 },
      { x:256, y: 194, w:128, h: 62 },
      { x:384, y: 194, w:128, h: 62 }
    ],
    attack: [ // burbujas (sin usar todavía)
      { x:  0, y: 326, w:128, h: 58 },
      { x:128, y: 326, w:128, h: 58 },
      { x:256, y: 326, w:128, h: 58 },
      { x:384, y: 326, w:128, h: 58 }
    ],
    celebrate: [
      { x:  0, y: 450, w:128, h: 62 },
      { x:128, y: 450, w:128, h: 62 },
      { x:256, y: 450, w:128, h: 62 },
      { x:384, y: 450, w:128, h: 62 }
    ],
    eat: [ // manzana
      { x:  0, y: 579, w:128, h: 61 },
      { x:128, y: 579, w:128, h: 61 },
      { x:256, y: 579, w:128, h: 61 },
      { x:384, y: 579, w:128, h: 61 }
    ],
    sleep: [
      { x:  0, y: 720, w:128, h: 48 },
      { x:128, y: 720, w:128, h: 48 },
      { x:256, y: 720, w:128, h: 48 },
      { x:384, y: 720, w:128, h: 48 }
    ],
    play: [ // pelota
      { x:  0, y: 836, w:128, h: 60 },
      { x:128, y: 836, w:128, h: 60 },
      { x:256, y: 836, w:128, h: 60 },
      { x:384, y: 836, w:128, h: 60 }
    ],
    pet: [ // corazón
      { x:  0, y: 966, w:128, h: 58 },
      { x:128, y: 966, w:128, h: 58 },
      { x:256, y: 966, w:128, h: 58 },
      { x:384, y: 966, w:128, h: 58 }
    ]
  },

  agumon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  45, w:128, h: 83 },
      { x:128, y:  45, w:128, h: 83 },
      { x:256, y:  45, w:128, h: 83 },
      { x:384, y:  45, w:128, h: 83 }
    ],
    walk: [
      { x:  0, y: 175, w:128, h: 81 },
      { x:128, y: 175, w:128, h: 81 },
      { x:256, y: 175, w:128, h: 81 },
      { x:384, y: 175, w:128, h: 81 }
    ],
    attack: [ // Baby Flame
      { x:  0, y: 302, w:128, h: 82 },
      { x:128, y: 302, w:128, h: 82 },
      { x:256, y: 302, w:128, h: 82 },
      { x:384, y: 302, w:128, h: 82 }
    ],
    celebrate: [
      { x:  0, y: 432, w:128, h: 80 },
      { x:128, y: 432, w:128, h: 80 },
      { x:256, y: 432, w:128, h: 80 },
      { x:384, y: 432, w:128, h: 80 }
    ],
    eat: [ // manzana
      { x:  0, y: 560, w:128, h: 80 },
      { x:128, y: 560, w:128, h: 80 },
      { x:256, y: 560, w:128, h: 80 },
      { x:384, y: 560, w:128, h: 80 }
    ],
    sleep: [
      { x:  0, y: 719, w:128, h: 49 },
      { x:128, y: 719, w:128, h: 49 },
      { x:256, y: 719, w:128, h: 49 },
      { x:384, y: 719, w:128, h: 49 }
    ],
    play: [ // pelota
      { x:  0, y: 818, w:128, h: 78 },
      { x:128, y: 818, w:128, h: 78 },
      { x:256, y: 818, w:128, h: 78 },
      { x:384, y: 818, w:128, h: 78 }
    ],
    pet: [ // corazón
      { x:  0, y: 937, w:128, h: 87 },
      { x:128, y: 937, w:128, h: 87 },
      { x:256, y: 937, w:128, h: 87 },
      { x:384, y: 937, w:128, h: 87 }
    ]
  },

  greymon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  31, w:128, h: 97 },
      { x:128, y:  31, w:128, h: 97 },
      { x:256, y:  31, w:128, h: 97 },
      { x:384, y:  31, w:128, h: 97 }
    ],
    walk: [
      { x:  0, y: 153, w:128, h:103 },
      { x:128, y: 153, w:128, h:103 },
      { x:256, y: 153, w:128, h:103 },
      { x:384, y: 153, w:128, h:103 }
    ],
    attack: [ // Mega Flame
      { x:  0, y: 269, w:128, h:115 },
      { x:128, y: 269, w:128, h:115 },
      { x:256, y: 269, w:128, h:115 },
      { x:384, y: 269, w:128, h:115 }
    ],
    celebrate: [
      { x:  0, y: 406, w:128, h:106 },
      { x:128, y: 406, w:128, h:106 },
      { x:256, y: 406, w:128, h:106 },
      { x:384, y: 406, w:128, h:106 }
    ],
    eat: [ // manzana
      { x:  0, y: 537, w:128, h:103 },
      { x:128, y: 537, w:128, h:103 },
      { x:256, y: 537, w:128, h:103 },
      { x:384, y: 537, w:128, h:103 }
    ],
    sleep: [
      { x:  0, y: 705, w:128, h: 63 },
      { x:128, y: 705, w:128, h: 63 },
      { x:256, y: 705, w:128, h: 63 },
      { x:384, y: 705, w:128, h: 63 }
    ],
    play: [ // pelota
      { x:  0, y: 797, w:128, h: 99 },
      { x:128, y: 797, w:128, h: 99 },
      { x:256, y: 797, w:128, h: 99 },
      { x:384, y: 797, w:128, h: 99 }
    ],
    pet: [ // corazón
      { x:  0, y: 918, w:128, h:106 },
      { x:128, y: 918, w:128, h:106 },
      { x:256, y: 918, w:128, h:106 },
      { x:384, y: 918, w:128, h:106 }
    ]
  },

  metalgreymon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  29, w:128, h: 99 },
      { x:128, y:  29, w:128, h: 99 },
      { x:256, y:  29, w:128, h: 99 },
      { x:384, y:  29, w:128, h: 99 }
    ],
    walk: [
      { x:  0, y: 159, w:128, h: 97 },
      { x:128, y: 159, w:128, h: 97 },
      { x:256, y: 159, w:128, h: 97 },
      { x:384, y: 159, w:128, h: 97 }
    ],
    attack: [ // Giga Destroyer
      { x:  0, y: 285, w:128, h: 99 },
      { x:128, y: 285, w:128, h: 99 },
      { x:256, y: 285, w:128, h: 99 },
      { x:384, y: 285, w:128, h: 99 }
    ],
    celebrate: [
      { x:  0, y: 410, w:128, h:102 },
      { x:128, y: 410, w:128, h:102 },
      { x:256, y: 410, w:128, h:102 },
      { x:384, y: 410, w:128, h:102 }
    ],
    eat: [ // manzana
      { x:  0, y: 542, w:128, h: 98 },
      { x:128, y: 542, w:128, h: 98 },
      { x:256, y: 542, w:128, h: 98 },
      { x:384, y: 542, w:128, h: 98 }
    ],
    sleep: [
      { x:  0, y: 687, w:128, h: 81 },
      { x:128, y: 687, w:128, h: 81 },
      { x:256, y: 687, w:128, h: 81 },
      { x:384, y: 687, w:128, h: 81 }
    ],
    play: [ // pelota
      { x:  0, y: 799, w:128, h: 97 },
      { x:128, y: 799, w:128, h: 97 },
      { x:256, y: 799, w:128, h: 97 },
      { x:384, y: 799, w:128, h: 97 }
    ],
    pet: [ // corazón
      { x:  0, y: 917, w:128, h:107 },
      { x:128, y: 917, w:128, h:107 },
      { x:256, y: 917, w:128, h:107 },
      { x:384, y: 917, w:128, h:107 }
    ]
  },

  wargreymon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  27, w:128, h:101 },
      { x:128, y:  27, w:128, h:101 },
      { x:256, y:  27, w:128, h:101 },
      { x:384, y:  27, w:128, h:101 }
    ],
    walk: [
      { x:  0, y: 157, w:128, h: 99 },
      { x:128, y: 157, w:128, h: 99 },
      { x:256, y: 157, w:128, h: 99 },
      { x:384, y: 157, w:128, h: 99 }
    ],
    attack: [ // Gaia Force
      { x:  0, y: 284, w:128, h:100 },
      { x:128, y: 284, w:128, h:100 },
      { x:256, y: 284, w:128, h:100 },
      { x:384, y: 284, w:128, h:100 }
    ],
    celebrate: [
      { x:  0, y: 414, w:128, h: 98 },
      { x:128, y: 414, w:128, h: 98 },
      { x:256, y: 414, w:128, h: 98 },
      { x:384, y: 414, w:128, h: 98 }
    ],
    eat: [ // manzana
      { x:  0, y: 540, w:128, h:100 },
      { x:128, y: 540, w:128, h:100 },
      { x:256, y: 540, w:128, h:100 },
      { x:384, y: 540, w:128, h:100 }
    ],
    sleep: [
      { x:  0, y: 693, w:128, h: 75 },
      { x:128, y: 693, w:128, h: 75 },
      { x:256, y: 693, w:128, h: 75 },
      { x:384, y: 693, w:128, h: 75 }
    ],
    play: [ // pelota
      { x:  0, y: 796, w:128, h:100 },
      { x:128, y: 796, w:128, h:100 },
      { x:256, y: 796, w:128, h:100 },
      { x:384, y: 796, w:128, h:100 }
    ],
    pet: [ // corazón
      { x:  0, y: 920, w:128, h:104 },
      { x:128, y: 920, w:128, h:104 },
      { x:256, y: 920, w:128, h:104 },
      { x:384, y: 920, w:128, h:104 }
    ]
  },

  yukimibotamon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  81, w:128, h: 47 },
      { x:128, y:  81, w:128, h: 47 },
      { x:256, y:  81, w:128, h: 47 },
      { x:384, y:  81, w:128, h: 47 }
    ],
    walk: [
      { x:  0, y: 200, w:128, h: 56 },
      { x:128, y: 200, w:128, h: 56 },
      { x:256, y: 200, w:128, h: 56 },
      { x:384, y: 200, w:128, h: 56 }
    ],
    attack: [ // burbujas (sin usar todavía)
      { x:  0, y: 337, w:128, h: 47 },
      { x:128, y: 337, w:128, h: 47 },
      { x:256, y: 337, w:128, h: 47 },
      { x:384, y: 337, w:128, h: 47 }
    ],
    celebrate: [
      { x:  0, y: 460, w:128, h: 52 },
      { x:128, y: 460, w:128, h: 52 },
      { x:256, y: 460, w:128, h: 52 },
      { x:384, y: 460, w:128, h: 52 }
    ],
    eat: [ // manzana
      { x:  0, y: 591, w:128, h: 49 },
      { x:128, y: 591, w:128, h: 49 },
      { x:256, y: 591, w:128, h: 49 },
      { x:384, y: 591, w:128, h: 49 }
    ],
    sleep: [
      { x:  0, y: 712, w:128, h: 56 },
      { x:128, y: 712, w:128, h: 56 },
      { x:256, y: 712, w:128, h: 56 },
      { x:384, y: 712, w:128, h: 56 }
    ],
    play: [ // pelota
      { x:  0, y: 848, w:128, h: 48 },
      { x:128, y: 848, w:128, h: 48 },
      { x:256, y: 848, w:128, h: 48 },
      { x:384, y: 848, w:128, h: 48 }
    ],
    pet: [ // corazón
      { x:  0, y: 968, w:128, h: 56 },
      { x:128, y: 968, w:128, h: 56 },
      { x:256, y: 968, w:128, h: 56 },
      { x:384, y: 968, w:128, h: 56 }
    ]
  },

  nyaromon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  64, w:128, h: 64 },
      { x:128, y:  64, w:128, h: 64 },
      { x:256, y:  64, w:128, h: 64 },
      { x:384, y:  64, w:128, h: 64 }
    ],
    walk: [
      { x:  0, y: 188, w:128, h: 68 },
      { x:128, y: 188, w:128, h: 68 },
      { x:256, y: 188, w:128, h: 68 },
      { x:384, y: 188, w:128, h: 68 }
    ],
    attack: [ // burbujas (sin usar todavía)
      { x:  0, y: 326, w:128, h: 58 },
      { x:128, y: 326, w:128, h: 58 },
      { x:256, y: 326, w:128, h: 58 },
      { x:384, y: 326, w:128, h: 58 }
    ],
    celebrate: [
      { x:  0, y: 447, w:128, h: 65 },
      { x:128, y: 447, w:128, h: 65 },
      { x:256, y: 447, w:128, h: 65 },
      { x:384, y: 447, w:128, h: 65 }
    ],
    eat: [ // manzana
      { x:  0, y: 584, w:128, h: 56 },
      { x:128, y: 584, w:128, h: 56 },
      { x:256, y: 584, w:128, h: 56 },
      { x:384, y: 584, w:128, h: 56 }
    ],
    sleep: [
      { x:  0, y: 717, w:128, h: 51 },
      { x:128, y: 717, w:128, h: 51 },
      { x:256, y: 717, w:128, h: 51 },
      { x:384, y: 717, w:128, h: 51 }
    ],
    play: [ // pelota
      { x:  0, y: 840, w:128, h: 56 },
      { x:128, y: 840, w:128, h: 56 },
      { x:256, y: 840, w:128, h: 56 },
      { x:384, y: 840, w:128, h: 56 }
    ],
    pet: [ // corazón
      { x:  0, y: 965, w:128, h: 59 },
      { x:128, y: 965, w:128, h: 59 },
      { x:256, y: 965, w:128, h: 59 },
      { x:384, y: 965, w:128, h: 59 }
    ]
  },

  salamon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  56, w:128, h: 72 },
      { x:128, y:  56, w:128, h: 72 },
      { x:256, y:  56, w:128, h: 72 },
      { x:384, y:  56, w:128, h: 72 }
    ],
    walk: [
      { x:  0, y: 189, w:128, h: 67 },
      { x:128, y: 189, w:128, h: 67 },
      { x:256, y: 189, w:128, h: 67 },
      { x:384, y: 189, w:128, h: 67 }
    ],
    attack: [ // Puppy Howling
      { x:  0, y: 313, w:128, h: 71 },
      { x:128, y: 313, w:128, h: 71 },
      { x:256, y: 313, w:128, h: 71 },
      { x:384, y: 313, w:128, h: 71 }
    ],
    celebrate: [
      { x:  0, y: 429, w:128, h: 83 },
      { x:128, y: 429, w:128, h: 83 },
      { x:256, y: 429, w:128, h: 83 },
      { x:384, y: 429, w:128, h: 83 }
    ],
    eat: [ // manzana
      { x:  0, y: 570, w:128, h: 70 },
      { x:128, y: 570, w:128, h: 70 },
      { x:256, y: 570, w:128, h: 70 },
      { x:384, y: 570, w:128, h: 70 }
    ],
    sleep: [
      { x:  0, y: 712, w:128, h: 56 },
      { x:128, y: 712, w:128, h: 56 },
      { x:256, y: 712, w:128, h: 56 },
      { x:384, y: 712, w:128, h: 56 }
    ],
    play: [ // pelota
      { x:  0, y: 824, w:128, h: 72 },
      { x:128, y: 824, w:128, h: 72 },
      { x:256, y: 824, w:128, h: 72 },
      { x:384, y: 824, w:128, h: 72 }
    ],
    pet: [ // corazón
      { x:  0, y: 951, w:128, h: 73 },
      { x:128, y: 951, w:128, h: 73 },
      { x:256, y: 951, w:128, h: 73 },
      { x:384, y: 951, w:128, h: 73 }
    ]
  },

  blackgatomon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  25, w:128, h:103 },
      { x:128, y:  25, w:128, h:103 },
      { x:256, y:  25, w:128, h:103 },
      { x:384, y:  25, w:128, h:103 }
    ],
    walk: [
      { x:  0, y: 162, w:128, h: 94 },
      { x:128, y: 162, w:128, h: 94 },
      { x:256, y: 162, w:128, h: 94 },
      { x:384, y: 162, w:128, h: 94 }
    ],
    attack: [ // Neko Punch
      { x:  0, y: 289, w:128, h: 95 },
      { x:128, y: 289, w:128, h: 95 },
      { x:256, y: 289, w:128, h: 95 },
      { x:384, y: 289, w:128, h: 95 }
    ],
    celebrate: [
      { x:  0, y: 402, w:128, h:110 },
      { x:128, y: 402, w:128, h:110 },
      { x:256, y: 402, w:128, h:110 },
      { x:384, y: 402, w:128, h:110 }
    ],
    eat: [ // manzana
      { x:  0, y: 538, w:128, h:102 },
      { x:128, y: 538, w:128, h:102 },
      { x:256, y: 538, w:128, h:102 },
      { x:384, y: 538, w:128, h:102 }
    ],
    sleep: [
      { x:  0, y: 690, w:128, h: 78 },
      { x:128, y: 690, w:128, h: 78 },
      { x:256, y: 690, w:128, h: 78 },
      { x:384, y: 690, w:128, h: 78 }
    ],
    play: [ // pelota
      { x:  0, y: 801, w:128, h: 95 },
      { x:128, y: 801, w:128, h: 95 },
      { x:256, y: 801, w:128, h: 95 },
      { x:384, y: 801, w:128, h: 95 }
    ],
    pet: [ // corazón
      { x:  0, y: 924, w:128, h:100 },
      { x:128, y: 924, w:128, h:100 },
      { x:256, y: 924, w:128, h:100 },
      { x:384, y: 924, w:128, h:100 }
    ]
  },

  ladydevimon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  26, w:128, h:102 },
      { x:128, y:  26, w:128, h:102 },
      { x:256, y:  26, w:128, h:102 },
      { x:384, y:  26, w:128, h:102 }
    ],
    walk: [
      { x:  0, y: 153, w:128, h:103 },
      { x:128, y: 153, w:128, h:103 },
      { x:256, y: 153, w:128, h:103 },
      { x:384, y: 153, w:128, h:103 }
    ],
    attack: [ // Darkness Wave
      { x:  0, y: 283, w:128, h:101 },
      { x:128, y: 283, w:128, h:101 },
      { x:256, y: 283, w:128, h:101 },
      { x:384, y: 283, w:128, h:101 }
    ],
    celebrate: [
      { x:  0, y: 404, w:128, h:108 },
      { x:128, y: 404, w:128, h:108 },
      { x:256, y: 404, w:128, h:108 },
      { x:384, y: 404, w:128, h:108 }
    ],
    eat: [ // manzana
      { x:  0, y: 538, w:128, h:102 },
      { x:128, y: 538, w:128, h:102 },
      { x:256, y: 538, w:128, h:102 },
      { x:384, y: 538, w:128, h:102 }
    ],
    sleep: [
      { x:  0, y: 701, w:128, h: 67 },
      { x:128, y: 701, w:128, h: 67 },
      { x:256, y: 701, w:128, h: 67 },
      { x:384, y: 701, w:128, h: 67 }
    ],
    play: [ // pelota
      { x:  0, y: 799, w:128, h: 97 },
      { x:128, y: 799, w:128, h: 97 },
      { x:256, y: 799, w:128, h: 97 },
      { x:384, y: 799, w:128, h: 97 }
    ],
    pet: [ // corazón
      { x:  0, y: 923, w:128, h:101 },
      { x:128, y: 923, w:128, h:101 },
      { x:256, y: 923, w:128, h:101 },
      { x:384, y: 923, w:128, h:101 }
    ]
  },

  // Omnimon (sólo dev, ver rules.js): original HD (Descargas/Omnimon-4x8.png, no el del zip),
  // `npm run sheet -- hd omnimon --height 111 --cell 160 --filter smooth`.
  omnimon: {
    walkFacing: 'left', // la granja lo espeja al caminar a la derecha
    fps: { walk: 6 },
    idle: [
      { x:  0, y:  45, w:160, h:115 },
      { x:160, y:  45, w:160, h:115 },
      { x:320, y:  45, w:160, h:115 },
      { x:480, y:  45, w:160, h:115 }
    ],
    walk: [
      { x:  0, y: 208, w:160, h:112 },
      { x:160, y: 208, w:160, h:112 },
      { x:320, y: 208, w:160, h:112 },
      { x:480, y: 208, w:160, h:112 }
    ],
    attack: [ // Grey Sword
      { x:  0, y: 364, w:160, h:116 },
      { x:160, y: 364, w:160, h:116 },
      { x:320, y: 364, w:160, h:116 },
      { x:480, y: 364, w:160, h:116 }
    ],
    celebrate: [
      { x:  0, y: 509, w:160, h:131 },
      { x:160, y: 509, w:160, h:131 },
      { x:320, y: 509, w:160, h:131 },
      { x:480, y: 509, w:160, h:131 }
    ],
    eat: [ // manzana
      { x:  0, y: 678, w:160, h:122 },
      { x:160, y: 678, w:160, h:122 },
      { x:320, y: 678, w:160, h:122 },
      { x:480, y: 678, w:160, h:122 }
    ],
    sleep: [
      { x:  0, y: 875, w:160, h: 85 },
      { x:160, y: 875, w:160, h: 85 },
      { x:320, y: 875, w:160, h: 85 },
      { x:480, y: 875, w:160, h: 85 }
    ],
    play: [ // pelota
      { x:  0, y:1003, w:160, h:117 },
      { x:160, y:1003, w:160, h:117 },
      { x:320, y:1003, w:160, h:117 },
      { x:480, y:1003, w:160, h:117 }
    ],
    pet: [ // corazón
      { x:  0, y:1155, w:160, h:125 },
      { x:160, y:1155, w:160, h:125 },
      { x:320, y:1155, w:160, h:125 },
      { x:480, y:1155, w:160, h:125 }
    ]
  }
};
