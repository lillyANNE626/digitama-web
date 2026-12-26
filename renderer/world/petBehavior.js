// Comportamiento autónomo de las mascotas en la DigiFarm (v1.5): qué hace cada una cuando nadie
// la toca y los encuentros entre dos. Lógica sin DOM ni canvas (se prueba con node): trabaja sobre
// las vistas de farmScreen ({ pet, agent, anim, usable, mapOnly, frames, walking, flip, held,
// celebrating, nextWalkAt }) y se mueve con farmNav, sin modificarlo.
// No toca necesidades: lo único que cambia del estado es la posición (onMove) y, al completar un
// encuentro, lo que haga onSocial (la granja aplica PetCore.socialBonus).
//
// Modos de cada mascota (sólo se decide cuando vence `nextWalkAt`, cada pocos segundos):
//   idle     quieta; a veces mira para el otro lado.               → decide al vencer
//   wander   camina por su zona o por una rampa (planWander).       → idle al llegar
//   rest     quieta un rato largo, con "…" al empezar.             → decide al vencer
//   express  animación corta o mirar alrededor, con un ícono.      → decide al vencer
//   social   encuentro con otra (abajo).                           → idle (completo o cancelado)
//   visit    (v1.6) camina a un punto de interés del mapa (FARM_MAP.pois) por una ruta válida, se
//            queda un rato con su actividad y sigue.               → decide al vencer la estadía
//            Si no llega a tiempo o la interrumpen, se cancela y queda en idle.
//            (v1.7) la estadía puede tener un guion (ver "Actividades"): pasos con hora que piden
//            efectos del entorno (opts.fx, world/farmEffects.js) y animaciones del cuerpo. Al
//            terminar la estadía o cortarse por cualquier motivo, se limpian sus efectos.
//            (v1.8) dos lugares más: las flores (FARM_MAP.flowers, 'flores') y las mantas de la
//            sesión ('manta', setMats). Y los microeventos (world/farmEvents.js): wonder() hace que
//            alguna libre y cercana mire, a veces se acerque unos pasos, y vuelva a lo suyo.
// Dormida, enferma, muerta, arrastrada (held) o celebrando: queda quieta, sin decidir, y si estaba
// en un encuentro se cancela.
//
// Encuentro, como mucho uno por mascota: A elige una B quieta y libre a la que llega por un camino
// válido (tramos rectos en su zona, con un desvío como mucho, y las rampas del mapa entre zonas).
// B deja lo que hace y mira a A, que camina hasta un punto al lado de B (approach). Al llegar se
// miran y reaccionan según el tipo (meet), y las dos vuelven a idle con cooldown por mascota y por
// pareja. Se cancela si A no llega a tiempo, si alguna deja de estar disponible o si B se movió.
(function () {
  const CONFIG = {
    speed: 11,                      // px del mapa por segundo
    idleMs: [2500, 6000],           // pausa entre decisiones
    restMs: [12000, 22000],
    wander: { range: 60, linkChance: 0.2, linkReach: 200 },
    actMaxMs: 4000,                 // tope por repetición de una animación (por si no termina)
    reactionMs: 1700,               // cuánto dura un ícono de reacción
    social: {
      firstMs: [15000, 30000],      // nadie busca a otra apenas abre la granja
      reach: 240,                   // largo máximo del camino hasta la otra (px del mapa)
      gap: 32,                      // distancia entre las dos al encontrarse (los sprites miden ~30 px del mapa)
      cooldownMs: [60000, 120000],  // por mascota, después de un encuentro
      cancelCooldownMs: 20000,      // después de uno cancelado
      pairCooldownMs: 150000,       // la misma pareja no se vuelve a buscar enseguida
      approachExtraMs: 4000,        // margen sobre el tiempo de caminata esperado
      meetMs: { greet: 3000, play: 5000, company: [7000, 11000] },
      meetMaxExtraMs: 5000,         // tope si una animación no termina
      // (v1.13) Invitación: al llegar, A invita (ícono del tipo) y B responde un poco después.
      inviteMs: 900,
      retargetReach: 90,            // B se corrió un poco mientras A venía: A se reubica una vez si está a menos de esto
      waitMs: 3000,                 // B todavía camina cerca cuando A llega: A la espera hasta esto antes de desistir
      rejectCooldownMs: 45000,      // A, después de un rechazo (la misma pareja ya tiene pairCooldownMs)
      softenChance: 0.5,            // (v1.14) tras un "no" a algo intenso, A propone algo tranquilo (una vez)
      walkMs: [8000, 20000],        // paseo acompañado aceptado
      // (v1.19.1) Picnic de a dos: aceptado, van juntas a la manta del bosque y se sientan en los almohadones, una
      // frente a la otra (sólo donde hay una manta con dos lugares libres). Se quedan stayFactor × lo de siempre.
      picnic: { stayFactor: 1.4 }
    },
    // (v1.13) Saludo al pasar: dos que caminan se cruzan cerca, se saludan y siguen (sin cortar sus rutas).
    greet: { dist: 30, checkMs: 400, pairCooldownMs: 90000, cooldownMs: 25000, pauseMs: 800, pauseChance: 0.6 },
    // (v1.13) Compañía silenciosa: ir a quedarse junto a otra que descansa, contempla o duerme, sin tocarla.
    company: {
      reach: 300, stayMs: [10000, 25000], leaveDist: 70, bedGap: 26, spacing: 22,
      ring: [[36, 6], [-36, 6], [30, 26], [-30, 26], [0, 32], [38, -10], [-38, -10]],
      calm: ['rest', 'shade', 'view', 'mat', 'watch', 'picnic', 'fireflies', 'cushion'], // actividades tranquilas junto a las que se puede estar
      afterReject: { curioso: 0.15, sociable: 0.55, tranquilo: 0.45, jugueton: 0.15 } // tras un rechazo, quedarse igual al lado
    },
    // (v1.13) Paseo acompañado: seguir un rato a otra que explora, a una distancia natural.
    follow: { reach: 220, minLeft: 50, durMs: [8000, 20000], behind: 24, near: 20, replanMs: 1200, replanDist: 16, lost: 160, waitMs: 2000 },
    // (v1.13) Curiosidad contagiosa: otra cercana ve que una descubrió algo y se interesa (una sola por descubrimiento).
    curiosity: { reach: 110, cooldownMs: 30000, watchMs: [2000, 3200], approach: 0.5, approachPx: 16, approachMin: 30,
      chance: { curioso: 0.65, sociable: 0.45, tranquilo: 0.2, jugueton: 0.45 } },
    // (v1.13) Temperamento: modificadores de los pesos según las estadísticas de ahora, acotados.
    temper: { min: 0.5, max: 1.5, wokeMs: 45000 },
    // (v1.14) Juguetes (world/farmToys.js). Cuántas veces patea / ataca cada rasgo, cuánto mira antes, cuándo
    // llega el golpe dentro de la animación (fracción de su duración; excepciones por especie en hitFracBy), a
    // qué distancia del muñeco se para según su etapa y qué etapas pegan fuerte. Todo sólo visual.
    toys: {
      ball: { kicks: { curioso: [1, 2], sociable: [1, 2], tranquilo: [1, 1], jugueton: [2, 3] }, watchOnly: { curioso: 0.2, sociable: 0.1, tranquilo: 0.55, jugueton: 0 },
        push: { curioso: true }, roll: [56, 44, 32], pushRoll: [24, 18], behind: 14, gameTurns: [2, 4], /* redondeado a impar: 3 o 5 (startGame) */ gameRoll: [52, 44, 36, 30, 24], gameWaitMs: 20000 },
      training: { attacks: { curioso: [1, 2], sociable: [2, 3], tranquilo: [1, 2], jugueton: [3, 4] }, tryChance: { curioso: 0.5, sociable: 0.8, tranquilo: 0.35, jugueton: 1 },
        hitFrac: 0.55, hitFracBy: {}, gapMs: 1700, observeMs: 700,
        reach: { 'Baby I': 22, 'Baby II': 24, Rookie: 28, Champion: 32, Ultimate: 34, Mega: 38 }, heavyStages: ['Champion', 'Ultimate', 'Mega'],
        tryMs: 30000, tryChanceAfterWatch: { curioso: 0.5, sociable: 0.7, tranquilo: 0.3, jugueton: 0.8 } },
      plush: { nudge: { jugueton: true } },
      pinwheel: { touch: { curioso: 0.5, sociable: 0.25, tranquilo: 0.1, jugueton: 0.5 } },
      basket: { stir: { curioso: 0.5, sociable: 0.4, tranquilo: 0.2, jugueton: 0.6 } },
      // (v1.18) Los del Bosque de Datos. Pato: lo empuja y se bambolea (la juguetona dos veces). Máquina de burbujas: la
      // prende y mira las burbujas (las juguetonas cerca las revientan: FarmToys.update). Xilófono: como el muñeco, unas
      // notas según el rasgo (barras 1–4), con pausa entre golpes y una pausa del instrumento después (nadie lo elige).
      // Almohadón: descanso compartido (de cualquiera, nunca una cama): se hunde mientras alguien está encima.
      duck: { twice: { jugueton: true, sociable: false, curioso: false, tranquilo: false } },
      bubbles: { watchMs: 5200 },
      xylophone: { strikes: { curioso: [2, 3], sociable: [3, 4], tranquilo: [1, 2], jugueton: [3, 5] }, gapMs: 520, contactMs: 250, cooldownMs: 20000,
        tunes: { curioso: [1, 2, 3, 4, 3], sociable: [1, 3, 2, 4, 1], tranquilo: [2, 1, 2] } }
    },
    // (v1.15) Juguete soltado cerca de una mascota libre (ver toyDropped). interest[juguete][rasgo] = [use, react]:
    // use = lo usa (va a su lugar y ejecuta su actividad real), react = reacción pasiva (mira, expresión, se detiene
    // un instante si estaba quieta, sin ir hacia él), el resto = la ignora. Pesos por rasgo: juguetona → pelota y
    // muñeco (energía); curiosa → observar (canasta, molinillo, peluche); tranquila → peluche y canasta (descanso);
    // sociable → pelota (juego compartido) y peluche. El temperamento (energía, felicidad, hambre) ajusta sólo "use".
    // (v1.15, ajuste tras feedback) Más fácil de gatillar: alcance 150 (antes 90), cooldown 6 s (antes 12), hasta 3 respuestas por
    // soltada (antes 2), y más usos/reacciones en la tabla (casi todo se responde; "ignorar" queda para algunas).
    drop: { reach: 150, cooldownMs: 6000, max: 3, useReach: 220, reactDelayMs: [250, 900], watchMs: [1400, 2400],
      stopChance: 0.6, boredChance: 0.25,
      // (v1.15) La primera suelta después de un rato (freshMs sin soltar nada): la mascota libre más cercana lo
      // usa con esta probabilidad como mínimo. Después, lo normal. Vale para los juguetes de freshKinds, cada uno
      // con su propio reloj (soltar la pelota no gasta el refuerzo del muñeco).
      freshMs: 60000, freshUse: 0.85, freshKinds: ['ball', 'plush', 'pinwheel', 'dummy', 'basket', 'rubberDuck', 'bubbleMachine', 'xylophone', 'mushroomCushion'],
      interest: {
        ball:    { curioso: [0.3, 0.45], sociable: [0.5, 0.35], tranquilo: [0.15, 0.35], jugueton: [0.75, 0.2] },
        plush:   { curioso: [0.25, 0.45], sociable: [0.4, 0.4], tranquilo: [0.5, 0.35], jugueton: [0.2, 0.3] },
        pinwheel:{ curioso: [0.35, 0.5], sociable: [0.15, 0.4], tranquilo: [0.3, 0.4], jugueton: [0.3, 0.4] },
        dummy:   { curioso: [0.4, 0.45], sociable: [0.5, 0.35], tranquilo: [0.25, 0.35], jugueton: [0.72, 0.2] },
        basket:  { curioso: [0.4, 0.45], sociable: [0.3, 0.35], tranquilo: [0.35, 0.4], jugueton: [0.2, 0.3] },
        // (v1.18) Los juguetes del bosque (los adornos no: ninguna mascota los usa ni reacciona a soltarlos).
        rubberDuck:      { curioso: [0.35, 0.45], sociable: [0.45, 0.35], tranquilo: [0.3, 0.4], jugueton: [0.7, 0.2] },
        bubbleMachine:   { curioso: [0.55, 0.35], sociable: [0.45, 0.35], tranquilo: [0.25, 0.4], jugueton: [0.75, 0.2] },
        xylophone:       { curioso: [0.5, 0.4], sociable: [0.5, 0.35], tranquilo: [0.3, 0.4], jugueton: [0.65, 0.25] },
        mushroomCushion: { curioso: [0.25, 0.4], sociable: [0.4, 0.35], tranquilo: [0.65, 0.25], jugueton: [0.15, 0.3] }
      } },

    // (v1.16) Descubrimientos (world/farmDiscovery.js): una anomalía de datos en la pradera. Cada una la nota un
    // rato después de que aparece (noticeMs según el rasgo, más si está lejos: ×(1 + distancia/farPx)); desde
    // ahí, cada vez que decide qué hacer va a investigarla con chance[rasgo] × temperamento (visit), que sube
    // ramp por cada vez que no fue: siempre termina yendo, sin cortar nada (sólo se decide estando libre:
    // dormida, enferma, en un encuentro, en una visita o arrastrada no). Una sola la investiga a la vez.
    // with[rasgo]: chance de que otra libre y cercana la acompañe en el camino (paseo acompañado de v1.13).
    // En la estadía: la mira (anticipación), la toca (touchMs), la reconstrucción empieza en commitMs (la granja
    // confirma el descubrimiento una sola vez), y cuando el juguete aparece reacciona según su rasgo
    // (cheer: celebra o sólo un ícono) y con useChance va a usarlo enseguida. Ninguna etapa queda afuera.
    discovery: {
      noticeMs: { curioso: [2000, 8000], jugueton: [5000, 15000], sociable: [7000, 20000], tranquilo: [12000, 35000] }, farPx: 400,
      chance: { curioso: 0.85, jugueton: 0.7, sociable: 0.6, tranquilo: 0.45 }, ramp: 0.12,
      with: { curioso: 0.25, sociable: 0.6, tranquilo: 0.15, jugueton: 0.4 }, withReach: 150,
      stayMs: [9000, 11000], touchMs: 900, commitMs: 1500, useChance: 0.85,
      cheer: { curioso: 0.6, sociable: 0.9, tranquilo: 0.4, jugueton: 1 },
      icon: { curioso: 'question', sociable: 'love', tranquilo: 'love', jugueton: 'note' }
    },

    // (v1.11) Camas personales: al elegir una cama para descansar, la propia es la primera opción con
    // esta probabilidad (si está libre); si no, el orden de siempre (la más cercana).
    // Convivencia (ver planInspect): cuánto tarda en volver a mirar la cama de la que se ocupó, y cuánto
    // se queda mirando (curiosa más, tranquila menos).
    bed: { ownPreference: 0.8, inspectCooldownMs: 90000, observeMs: 2600 },
    visit: {
      reach: 800,                   // largo máximo del camino (de la pradera a la cima por las rampas ~700)
      approachExtraMs: 5000,        // margen sobre el tiempo de caminata esperado
      here: 40,                     // a menos de esto ya está ahí: elige otro
      jitter: [8, 4],               // no todas paran en el mismo píxel
      company: 50,                  // "hay otra ahí" si está a menos de esto de alguno de sus puntos
      spotTaken: 24,                // (v1.7.2) un punto está ocupado si otra está parada a menos de esto
      spreadDist: 150,              // (v1.8) distancia que cuenta para la preferencia en un lugar repartido
      // Cuánto pesa la distancia al elegir: las que prefieren lejos (far) suman d/farPx; las demás, ÷(1 + d/nearPx).
      farPx: 300, nearPx: 300
    },
    // (v1.7) Actividades con efectos en los puntos de interés.
    activity: {
      splash: { curioso: 0.4, sociable: 0.4, tranquilo: 0.15, jugueton: 0.8 }, // chance de chapotear en el lago (si no, mira el agua)
      footGap: 12,                  // px del mapa entre los pies y donde aparece la pelota / se mueve el pasto
      ballRoll: [56, 44, 32],       // largos de tiro que prueba, del más largo al más corto
      ballSpeed: 45,                // px del mapa por segundo rodando
      ballBeside: 14,               // al alcanzarla queda a esto de la pelota
      ballByeMs: 1600,              // la pelota se va un rato después de alcanzarla
      ballSpotGap: 24,              // (v1.7.2) el tiro no pasa a menos de esto de otro punto de interacción
      // (v1.7.1) Timing fino
      anticipateMs: 300,            // al llegar: quieta y orientada hacia el agua / la pelota / el pasto antes de actuar
      splashContactMs: 250,         // del salto (celebrate) al contacto con el agua: salpicadura y su sonido
      kickContactMs: 250,           // de la patada (celebrate) al contacto con la pelota: polvo y arranque
      cueLateMs: 200,               // un sonido que llega más tarde que esto (pausa, ventana oculta) no suena
      finaleMarginMs: 800,          // la reacción final queda al menos esto antes del fin de la estadía
      // Reacción final por actividad: peso de cada tono (íconos de siempre: alegre note/love,
      // curiosa question, tranquila dots). El rasgo de la mascota suma a su tono (finaleBias).
      finale: {
        splash: { alegre: 3, curiosa: 1, tranquila: 0.5 },
        watch: { alegre: 0.5, curiosa: 2, tranquila: 2 },
        shade: { alegre: 1, curiosa: 0.5, tranquila: 3 },
        sniff: { alegre: 1, curiosa: 3, tranquila: 0.5 },
        ball: { alegre: 3, curiosa: 1, tranquila: 0 },
        flowers: { alegre: 2, curiosa: 2, tranquila: 1 },  // (v1.8)
        mat: { alegre: 0.5, curiosa: 0, tranquila: 3 },    // (v1.8)
        ballWatch: { alegre: 0.5, curiosa: 2, tranquila: 2 }, // (v1.14)
        training: { alegre: 3, curiosa: 1, tranquila: 0.5 },
        trainingWatch: { alegre: 0.5, curiosa: 2, tranquila: 2 },
        plush: { alegre: 1, curiosa: 0.5, tranquila: 2.5 },
        pinwheel: { alegre: 0.5, curiosa: 2, tranquila: 2 },
        basket: { alegre: 1, curiosa: 2, tranquila: 1 },    // (v1.15)
        picnic: { alegre: 2, curiosa: 0.5, tranquila: 2 },  // (v1.18) atracciones del bosque
        monument: { alegre: 2, curiosa: 2.5, tranquila: 0.5 },
        monumentWatch: { alegre: 0.3, curiosa: 2, tranquila: 1.5 },
        fireflies: { alegre: 2.5, curiosa: 2, tranquila: 1 },
        duck: { alegre: 3, curiosa: 1, tranquila: 0.5 },     // (v1.18) juguetes del bosque
        bubbles: { alegre: 2.5, curiosa: 2, tranquila: 0.5 },
        xylophone: { alegre: 3, curiosa: 1.5, tranquila: 0.5 },
        cushion: { alegre: 0.5, curiosa: 0, tranquila: 3 },
        boat: { alegre: 3, curiosa: 1, tranquila: 2 },       // (v1.18) paseo en bote
        boatWatch: { alegre: 0.3, curiosa: 2, tranquila: 2 }
      },
      finaleBias: { jugueton: 'alegre', sociable: 'alegre', curioso: 'curiosa', tranquilo: 'tranquila' }
    },
    // (v1.18) Atracciones del bosque (world/forestAttractions.js). Monumento: cuándo lo toca (tras la anticipación)
    // y cuándo llega la mano (contacto: ahí se encienden las marcas). Luciérnagas: desde qué noche (light.night) es
    // el lugar de las luciérnagas y cuánto más (o menos, de día) tira; las juguetonas saltan hacia ellas (hops).
    attraction: {
      monumentTouchMs: 1100, monumentContactMs: 300,
      // (v1.20.3) Soltada por el jugador a menos de reach del monumento (px del mapa, desde la piedra): si nadie lo
      // despertó en freshMs, va a tocarlo (freshUse); si sí, con chance use. En su pausa sólo lo mira (un "¿?").
      monumentDrop: { reach: 80, freshMs: 60000, freshUse: 1, use: 0.5, reactDelayMs: [250, 700] },
      fireflies: { minNight: 0.4, nightBoost: 2.5, dayFactor: 0.5, hops: { jugueton: 2, curioso: 0, sociable: 1, tranquilo: 0 } },
      // Bote: a bordo, cuándo se expresa (ms desde que zarpa: la primera alegría, mirar el agua, la segunda) y, si no
      // estaba libre, cuánto mira el río antes de seguir (watchMs). afterMs: un respiro en la playa al bajar.
      boat: { cheerMs: 3500, lookMs: 13000, cheer2Ms: 23000, watchMs: 5000, afterMs: 600 }
    },
    // (v1.19) Salir por una terminal o un sendero: la toca a touchMs (desde que llega) y se va a leaveMs; stayMs: lo que
    // dura la estadía si no se pudo ir (sigue con lo suyo).
    gate: { touchMs: 700, leaveMs: 1500, stayMs: 3200 },
    // (v1.19.2) Velocidad camino a una salida (× CONFIG.speed), sólo mientras va (phase 'go'): al llegar, cortarse o
    // cambiar de plan vuelve a la de siempre. Pasear y las excursiones solas, ×1. Lo que pide el jugador, más rápido.
    travelSpeed: { auto: 1, manual: 1.5, manualHome: 1.75 },
    // (v1.20.1, A Living World) Variedad, inquietud, exploración y contexto. Sólo cambian pesos al decidir; nada se guarda
    // en la partida (la memoria es de la sesión: opts.memory, compartida por los cerebros de todos los lugares).
    living: {
      recentPenalty: [0.2, 0.45, 0.7], // un lugar hecho hace poco (el último, el anterior, el de antes) tira menos
      // Inquietud: tiempo libre sin nada que cuente (descansar, dormir, enferma, en brazos o en una actividad no suman).
      // Desde afterMs, visitar, buscar a otra y acompañar suben hasta max× en fullMs; vuelve a 0 al hacer algo.
      restless: { afterMs: 40000, fullMs: 150000, max: 1.8 },
      explore: { afterMs: 150000, boost: 1.8 }, // en la misma zona hace rato: los lugares de otra zona tiran más
      // Recién llegada a un lugar: su atracción tienta más (el bote de la ribera sobre todo), si no la hizo hace poco.
      arrival: { ms: 120000, recentMs: 20 * 60000, boost: { boat: 4, picnic: 2.5, monument: 2.5 } }, // (v1.20.3) monumento 1,5 → 2,5
      // (v1.20.3) Una atracción que nadie despierta hace afterMs (o nunca, en esta sesión) tienta boost× más a todas.
      lonely: { monument: { afterMs: 120000, boost: 2.5 } },
      picnicFree: 1.6,              // la manta del picnic libre: ir (sola o de a dos) tienta más
      picnicJoin: 2.2,              // otra ya está en el picnic y queda un lugar: sumarse tienta (sea cual sea el rasgo)
      rejectPairMs: 360000,         // a la que le dijo que no hace poco no la vuelve a invitar
      together: 0.15, togetherMax: 4, // con la que ya compartió encuentros en la sesión, un poco más cerca (+15 % c/u, hasta 4)
      redraw: 3                     // lo sorteado no se puede (nadie con quién, ningún lugar): se sortea otra vez sin eso
    },
    // (v1.8) Reacción a un microevento (world/farmEvents.js): sólo las libres (quietas, sin encuentro,
    // visita ni animación), cerca, con probabilidad según el rasgo y con cooldown propio.
    wonder: {
      reach: 120,                   // px del mapa hasta el evento
      chance: 0.5,                  // por mascota (× wonder del rasgo)
      max: 2,                       // como mucho tantas por evento
      cooldownMs: 40000,            // por mascota
      approach: 0.45,               // chance de acercarse unos pasos (si está a más de approachMin)
      approachMin: 36, approachPx: 18,
      watchMs: [2200, 3600]         // queda mirando esto antes de volver a lo suyo
    }
  };
  // Actividad en cada punto de interés: ícono al llegar, animación (o null) y si mira alrededor.
  // v1.7: water/shade/sniff/ball y el polvo de rest tienen guion (ver "Actividades" en createBrain).
  const ACTIVITY = {
    watch: { icon: 'question', anim: null, look: true },  // mirar el agua
    view: { icon: 'dots', anim: null, look: false },      // contemplar el paisaje
    play: { icon: 'note', anim: 'play', look: false },    // jugar (sin pelota del entorno)
    rest: { icon: 'dots', anim: null, look: false },      // descansar (patio)
    water: { icon: 'question', anim: null, look: false }, // lago: chapotear u observar
    shade: { icon: 'dots', anim: null, look: false },     // descansar bajo el árbol
    sniff: { icon: 'question', anim: null, look: false }, // investigar el pasto
    ball: { icon: 'note', anim: null, look: false },      // jugar con la pelota
    flowers: { icon: 'question', anim: null, look: false }, // (v1.8) investigar las flores
    mat: { icon: 'dots', anim: null, look: false },       // (v1.8) descansar en una manta
    company: { icon: 'dots', anim: null, look: false },   // (v1.13) quedarse junto a otra (compañía silenciosa)
    training: { icon: 'question', anim: null, look: false }, // (v1.14) muñeco de entrenamiento
    plush: { icon: 'love', anim: null, look: false },     // (v1.14) peluche
    pinwheel: { icon: 'question', anim: null, look: false }, // (v1.14) molinillo
    basket: { icon: 'question', anim: null, look: false },  // (v1.15) mirar adentro de la canasta
    anomaly: { icon: 'question', anim: null, look: false }, // (v1.16) investigar una anomalía de datos
    terminal: { icon: 'question', anim: null, look: false }, // (v1.17) mirar una terminal digital (mirarla no es viajar)
    gate: { icon: 'star', anim: null, look: false },     // (v1.19) salir por una terminal o un sendero (sólo si se lo pide)
    picnic: { icon: 'love', anim: null, look: false },    // (v1.18) sentarse en el picnic del claro
    monument: { icon: 'question', anim: null, look: false }, // (v1.18) despertar el monumento de datos
    fireflies: { icon: 'dots', anim: null, look: false }, // (v1.18) el claro de luciérnagas (de noche, mirarlas)
    duck: { icon: 'note', anim: null, look: false },      // (v1.18) pato de goma
    bubbles: { icon: 'note', anim: null, look: false },   // (v1.18) máquina de burbujas
    xylophone: { icon: 'note', anim: null, look: false }, // (v1.18) xilófono
    cushion: { icon: 'dots', anim: null, look: false },   // (v1.18) almohadón hongo (descanso compartido)
    boat: { icon: 'note', anim: null, look: false }       // (v1.18) paseo en bote (ribera)
  };
  // (v1.15) Ícono de interés por juguete (sin interés: "...").
  const DROP_ICON = { ball: 'note', plush: 'love', pinwheel: 'question', dummy: 'note', basket: 'question', rubberDuck: 'note', bubbleMachine: 'note', xylophone: 'note', mushroomCushion: 'love' };

  // Rasgos (ids en GameState.PERSONALITIES). weights: probabilidad relativa de cada modo al decidir.
  // express: [qué hace, ícono, peso]; 'look' es mirar a los dos lados, el resto animaciones de
  // FRAME_MAP (si la especie no la puede mostrar en la granja, usa celebrate o mira alrededor).
  // kinds: preferencia de tipo de encuentro (se suman las de las dos).
  // places (v1.6): preferencia por cada punto de interés; far: prefiere los lejanos (si no, los
  // cercanos); company: prefiere un lugar donde ya hay otra mascota (si no, lo evita un poco).
  // v1.7: curioso → pastizal, juguetón → pelota y lago (chapotea más), tranquilo → árbol y patio.
  // v1.8: curioso → flores, tranquilo → mantas; wonder: cuánto le llaman la atención los microeventos.
  // v1.20.1 (A Living World): visit sube (0,7/0,45/0,35/0,5 → 1,6/1,2/1/1,65): con los pesos de antes elegían un lugar en
  // 1 de cada 20 decisiones y pasaban más de la mitad del tiempo quietas (tools/sim/living-sim.js). La propuesta inicial
  // (2,4/1,8/1,5/2,5) las tenía 35–45 % del tiempo caminando hacia algún lugar y con menos encuentros: quedó en ~⅔.
  // v1.13: kinds suma 'walk' (paseo juntos) y ya no se suman entre las dos: se combinan por media
  // geométrica (ver chooseKind), así gana lo que les gusta a las dos. weights suma 'company' (ir a
  // quedarse junto a otra que descansa) y 'follow' (acompañar un rato a otra que explora). greet:
  // chance de saludar al cruzarse con otra.
  const PERSONALITIES = {
    curioso: {
      label: 'Curioso', hint: 'explora la granja más que las demás',
      weights: { wander: 4, idle: 1.5, rest: 1, express: 1.2, visit: 1.6, company: 0.25, follow: 0.5, social: 1.2 },
      range: 1.2, linkChance: 0.35, restFactor: 1, socialCooldown: 1,
      express: [['look', 'question', 3], ['celebrate', 'question', 1]],
      kinds: { greet: 3, play: 1, company: 1, walk: 2.5, ball: 1, picnic: 1.2 }, greet: 0.5,
      places: { lago: 1, cima: 1.3, pradera: 1, patio: 0.8, arbol: 0.8, pasto: 1.6, flores: 1.6, manta: 0.6, pelota: 0.9, peluche: 0.9, molinillo: 1.5, muneco: 0.7, canasta: 1.2, terminal: 1.5,
        picnic: 0.8, monumento: 1.8, luciernagas: 1.6, patito: 1, burbujas: 1.6, xilofono: 1.4, almohadon: 0.6, bote: 1.1 }, far: true, company: false, wonder: 1.4
    },
    sociable: {
      label: 'Sociable', hint: 'busca a las demás más seguido',
      weights: { wander: 2.5, idle: 2, rest: 1, express: 1, visit: 1.2, company: 0.9, follow: 0.9, social: 3.5 },
      range: 1, linkChance: 0.2, restFactor: 1, socialCooldown: 0.6,
      express: [['pet', 'love', 2], ['celebrate', 'love', 1]],
      kinds: { greet: 3, play: 2, company: 2, walk: 2, ball: 2, picnic: 2.5 }, greet: 0.85,
      places: { lago: 1, cima: 0.7, pradera: 1, patio: 1.2, arbol: 0.8, pasto: 0.8, flores: 1, manta: 0.9, pelota: 1.2, peluche: 1.3, molinillo: 0.8, muneco: 0.8, canasta: 1, terminal: 1,
        picnic: 1.6, monumento: 1, luciernagas: 1, patito: 1.2, burbujas: 1.2, xilofono: 1.4, almohadon: 1, bote: 1 }, far: false, company: true, wonder: 1
    },
    tranquilo: {
      label: 'Tranquilo', hint: 'descansa más y camina menos',
      weights: { wander: 2.2, idle: 3, rest: 2.2, express: 0.5, visit: 1, company: 1.1, follow: 0.2, social: 1.2 },
      range: 0.85, linkChance: 0.1, restFactor: 1.15, socialCooldown: 1,
      express: [['pet', 'love', 1], ['look', 'dots', 1]],
      kinds: { greet: 2, play: 0.5, company: 3, walk: 0.6, ball: 0.4, picnic: 2 }, greet: 0.35,
      places: { lago: 1.4, cima: 1, pradera: 0.6, patio: 1.4, arbol: 1.6, pasto: 0.7, flores: 1, manta: 1.8, pelota: 0.5, peluche: 1.6, molinillo: 1.3, muneco: 0.5, canasta: 1.3, terminal: 0.7,
        picnic: 1.5, monumento: 0.7, luciernagas: 0.9, patito: 0.8, burbujas: 0.7, xilofono: 0.7, almohadon: 1.8, bote: 1.2 }, far: false, company: false, wonder: 0.6
    },
    jugueton: {
      label: 'Juguetón', hint: 'se entusiasma y juega más seguido',
      weights: { wander: 3, idle: 2, rest: 0.5, express: 1.4, visit: 1.65, company: 0.2, follow: 0.7, social: 2 },
      range: 1, linkChance: 0.2, restFactor: 0.8, socialCooldown: 0.8,
      express: [['play', 'note', 2], ['celebrate', 'note', 2]],
      kinds: { greet: 1.5, play: 3, company: 0.5, walk: 2, ball: 3, picnic: 1.5 }, greet: 0.6,
      places: { lago: 1.2, cima: 0.6, pradera: 1.8, patio: 0.8, arbol: 0.6, pasto: 1, flores: 0.7, manta: 0.5, pelota: 2.2, peluche: 0.6, molinillo: 0.7, muneco: 1.6, canasta: 0.6, terminal: 0.9,
        picnic: 1, monumento: 1.2, luciernagas: 1.6, patito: 1.8, burbujas: 2, xilofono: 1.5, almohadon: 0.5, bote: 1.3 }, far: false, company: false, wonder: 1.1
    }
  };
  const KIND_ICON = { greet: 'love', play: 'note', company: 'love', walk: 'question', ball: 'note', picnic: 'love' };
  const KIND_ANIM = { greet: 'pet', play: 'play', company: null, walk: null, ball: null, picnic: null };
  // (v1.14) 'ball': jugar a pasarse la pelota de la granja (sólo si la pelota está libre y hay un tiro posible).
  // (v1.19.1) 'picnic': ir juntas a la manta del picnic (sólo donde hay una, con dos lugares libres: picnicPlan).
  const KINDS = ['greet', 'play', 'company', 'walk', 'ball', 'picnic'];

  const traitOf = (v) => PERSONALITIES[v.pet.personality] || PERSONALITIES.curioso;
  // Quieta: idle, o el walk detenido en sheets que sólo tienen sprites de mapa (sheets viejos de DS).
  const idleName = (v) => (v.mapOnly ? 'walk' : 'idle');
  const facingOf = (v) => v.frames && v.frames.walkFacing; // 'left'/'right'; sin él, de frente

  // (v1.20.1) Grillas de rutas (A*, ver route) por navegación, no por cerebro: armarla cuesta (cientos de ms en la Pradera)
  // y se hace una vez. warmGrids la arma de a poco, con un presupuesto por llamada (fuera de cámara, sin trabar un frame).
  const GRID_CELL = 6;
  const GRIDS = new WeakMap(); // nav → { zona: { g, next, done } }
  function gridDims(nav) {
    return { gw: Math.ceil(((nav.map && nav.map.width) || 767) / GRID_CELL), gh: Math.ceil(((nav.map && nav.map.height) || 480) / GRID_CELL) };
  }
  function gridEntry(nav, zone, budgetMs) {
    let all = GRIDS.get(nav);
    if (!all) GRIDS.set(nav, (all = {}));
    const { gw, gh } = gridDims(nav);
    const e = all[zone] || (all[zone] = { g: new Uint8Array(gw * gh), next: 0, done: false });
    const t0 = budgetMs === Infinity ? 0 : Date.now();
    for (let i = e.next; i < e.g.length; i++) {
      const x = (i % gw) * GRID_CELL + GRID_CELL / 2, y = Math.floor(i / gw) * GRID_CELL + GRID_CELL / 2;
      e.g[i] = [[0, 0], [-2, -2], [2, -2], [-2, 2], [2, 2]].every(([dx, dy]) => nav.walkable(x + dx, y + dy, zone)) ? 1 : 0;
      e.next = i + 1;
      if (budgetMs !== Infinity && (i & 63) === 63 && Date.now() - t0 >= budgetMs) break;
    }
    e.done = e.next >= e.g.length;
    return e;
  }
  // ¿Están listas las grillas de todas las zonas de esta navegación? Avanza las que faltan, hasta budgetMs en total.
  function warmGrids(nav, budgetMs) {
    const zones = Object.keys((nav.map && nav.map.zones) || {});
    const t0 = Date.now();
    for (const z of zones) {
      const left = budgetMs - (Date.now() - t0);
      if (left <= 0) return false;
      if (!gridEntry(nav, z, left).done) return false;
    }
    return true;
  }

  function createBrain(nav, opts) {
    opts = opts || {};
    const rnd = opts.random || Math.random;
    const onMove = opts.onMove || (() => {});
    const onSocial = opts.onSocial || (() => {});
    // (v1.7) Efectos del entorno: { spawn(name, x, y, opts) → efecto, remove(efecto), clear(dueño) }
    // (world/farmEffects.js). Sin él las actividades igual corren, sólo que sin efectos.
    const fx = opts.fx || null;
    // (v1.7.1) Sonidos de las actividades: onSfx(nombre, { x, y, manual, pet, kind }) una sola vez
    // por evento, cuando su efecto visual empieza (ver "Actividades"). Sin él, todo igual en silencio.
    const onSfx = opts.onSfx || null;
    // (v1.18) Atracciones del bosque: onAttraction(tipo, mascota, a) la despierta (el monumento) y dice si pudo;
    // attractionReady(tipo) si ahora se puede (si no, nadie elige ese lugar); night() la noche de ahora (0 … 1).
    const onAttraction = opts.onAttraction || null;
    const attractionReady = opts.attractionReady || (() => true);
    const nightNow = () => { try { return opts.night ? Number(opts.night()) || 0 : 0; } catch { return 0; } };
    const encounters = new Set();
    const pairAt = new Map(); // "p1|p2" → cuándo terminó su último encuentro
    const stats = { decisions: 0, started: 0, completed: 0, cancelled: 0, cancelReasons: {}, visits: { started: 0, arrived: 0, cancelled: 0, full: 0, byPoi: {} }, activities: {}, sfx: {}, sfxLate: 0, finales: {},
      modes: {}, fallbacks: {} }; // (v1.20.1) qué modo sale del sorteo y cuál no se pudo (sólo para pruebas y auditoría)
    const basePois = (nav.map && nav.map.pois) || [];
    let pois = basePois; // (v1.8) más el lugar 'manta' cuando la granja tiene mantas (setMats)
    const wonderStats = { notices: 0, reactions: 0, approaches: 0 };
    stats.wonders = wonderStats;
    // (v1.13) Little Bonds.
    Object.assign(stats, {
      invites: { sent: 0, accepted: 0, rejected: 0, retargets: 0, byKind: {} },
      greetings: 0, greetPauses: 0,
      company: { started: 0, arrived: 0, early: 0, afterReject: 0, sleeping: 0 },
      follows: { started: 0, together: 0, ended: {} },
      contagion: { triggered: 0, approaches: 0 },
      toys: { kicks: 0, ballWatch: 0, games: 0, gameKicks: 0, sessions: 0, attacks: 0, light: 0, heavy: 0, soft: 0, watchers: 0, tries: 0, plush: 0, pinwheel: 0, pinwheelTouch: 0, // (v1.14)
        basket: 0, basketStirs: 0, drops: 0, dropUse: 0, dropReact: 0, dropIgnore: 0, dropPlays: 0, dropBond: 0, // (v1.15; v1.19.1 vínculo al llegar)
        duck: 0, bubbles: 0, pops: 0, xylophone: 0, notes: 0, cushion: 0, chimes: 0 }, // (v1.18)
      discovery: { noticed: 0, declined: 0, investigations: 0, arrived: 0, commits: 0, failed: 0, companions: 0, uses: 0 }, // (v1.16)
      attractions: { picnic: 0, picnicPairs: 0, picnicJoins: 0, monument: 0, monumentWatch: 0, fireflies: 0, firefliesDay: 0, riverWatch: 0, boat: 0, boatWatch: 0 } // (v1.18)
    });
    const greetAt = new Map(); // "p1|p2" → último saludo (o intento) al cruzarse
    let nextGreetCheck = 0;
    let allViews = [];         // las de este update (para reacciones que nacen dentro de una mascota)

    const rand = (a, b) => a + rnd() * (b - a);
    const span = (r) => (Array.isArray(r) ? rand(r[0], r[1]) : r);
    const pairKey = (a, b) => [a.pet.id, b.pet.id].sort().join('|');
    // (v1.20.1) Memoria de la sesión, compartida entre los lugares (la granja pasa la suya; sin ella, la de este cerebro):
    // los últimos lugares de cada una (recent), cuándo hizo cada atracción (did) y, por pareja, cuántos encuentros
    // compartieron y cuándo una le dijo que no a la otra. Nunca va al guardado.
    const memory = opts.memory || { pets: new Map(), pairs: new Map() };
    const memOf = (v) => { let m = memory.pets.get(v.pet.id); if (!m) memory.pets.set(v.pet.id, (m = { recent: [], did: {} })); return m; };
    const pairMem = (a, b) => { const k = pairKey(a, b); let m = memory.pairs.get(k); if (!m) memory.pairs.set(k, (m = { together: 0, rejectedAt: null })); return m; };
    const placeKey = (poi) => `${(nav.map && (nav.map.section || nav.map.id)) || ''}:${poi.id}`;
    const attractionOf = (poi) => poi.attraction || (poi.activity === 'picnic' ? 'picnic' : null);
    function pickWeighted(entries) { // [[valor, peso], ...]
      const total = entries.reduce((n, e) => n + Math.max(0, e[1]), 0);
      if (total <= 0) return null;
      let r = rnd() * total;
      for (const e of entries) { r -= Math.max(0, e[1]); if (r < 0) return e[0]; }
      return entries[entries.length - 1][0];
    }

    function state(v, now) {
      if (!v.behavior) v.behavior = { mode: 'idle', last: null, encounter: null, visit: null, lookAt: null, reaction: null, socialReadyAt: now + span(CONFIG.social.firstMs),
        bornAt: now, quietMs: 0, zone: v.agent ? v.agent.zone : null, zoneAt: now }; // (v1.20.1) llegada, inquietud y zona
      return v.behavior;
    }

    function available(v) {
      const s = v.pet;
      return !!v.anim && !s.dead && !s.sleeping && !s.sick && !(window.PetCore && window.PetCore.isEgg(s)) && !v.held && !v.celebrating;
    }

    // ---- Temperamento (v1.13) ----
    // Cómo está ahora, sólo desde las estadísticas que ya existen: energía, felicidad, saciedad (en PetCore
    // `hunger` alto = satisfecha: comer lo sube y el llamado de hambre salta en 0) y si recién despertó.
    // Devuelve multiplicadores para los pesos de cada modo y de cada tipo de encuentro, todos dentro de
    // CONFIG.temper [min, max]: ninguna estadística anula la personalidad. No guarda nada.
    function temper(v, now) {
      const s = v.pet, T = CONFIG.temper, st = v.behavior;
      const c01 = (x) => Math.max(0, Math.min(1, x));
      const e = Number.isFinite(s.energy) ? s.energy : 50, h = Number.isFinite(s.happiness) ? s.happiness : 50, f = Number.isFinite(s.hunger) ? s.hunger : 50;
      const lively = c01((e - 60) / 40), tired = c01((40 - e) / 40);
      const glad = c01((h - 60) / 40), low = c01((40 - h) / 40), peckish = c01((35 - f) / 35);
      const woke = st && st.wokeAt != null && now - st.wokeAt < T.wokeMs ? 1 - (now - st.wokeAt) / T.wokeMs : 0;
      const b = (x) => Math.max(T.min, Math.min(T.max, x));
      return {
        wander: b(1 + 0.3 * lively - 0.35 * tired - 0.3 * woke),
        rest: b(1 + 0.5 * tired - 0.2 * lively + 0.4 * woke),
        idle: b(1 + 0.2 * tired + 0.2 * woke),
        express: b(1 + 0.3 * glad - 0.25 * low),
        visit: b(1 + 0.15 * lively - 0.3 * peckish - 0.2 * tired),
        social: b(1 + 0.15 * glad - 0.2 * peckish - 0.2 * woke),
        company: b(1 + 0.3 * tired),
        follow: b(1 + 0.25 * lively - 0.4 * tired - 0.3 * peckish),
        kinds: {
          greet: b(1 + 0.15 * glad),
          play: b(1 + 0.3 * lively - 0.5 * tired - 0.3 * peckish - 0.3 * woke),
          company: b(1 + 0.3 * tired),
          walk: b(1 + 0.2 * lively - 0.4 * tired - 0.3 * peckish),
          ball: b(1 + 0.3 * lively - 0.5 * tired - 0.3 * peckish - 0.3 * woke), // (v1.14) como jugar
          picnic: b(1 + 0.2 * glad + 0.2 * peckish + 0.15 * tired) // (v1.19.1) con hambre o cansada, un picnic tienta
        }
      };
    }
    // Cuánto le gusta ahora un tipo de encuentro: rasgo × temperamento.
    // (Un tipo sin multiplicador de temperamento vale 1: un tipo nuevo nunca deja el sorteo en NaN.)
    const kindPref = (v, kind, now) => (traitOf(v).kinds[kind] || 0) * (temper(v, now).kinds[kind] ?? 1);
    // (v1.13) Compatibilidad: el tipo se elige por la media geométrica de lo que le gusta a cada una, así
    // gana lo que les gusta a las dos (dos juguetonas juegan, dos tranquilas se hacen compañía) y una
    // actividad que una de las dos casi no quiere pesa poco aunque a la otra le encante.
    function chooseKind(a, b, now) {
      // (v1.14) Pasarse la pelota sólo si la pelota existe y está libre (quieta, sin nadie usándola ni agarrada).
      const ball = toyOf('ball'), ballFree = !!(ball && !ball.roll && !ball.moving && !ball.back && !ballInGame() && !toyInUse('ball', allViews));
      // (v1.19.1) El picnic de a dos, sólo si hay una manta con dos lugares libres (sin calcular caminos todavía).
      const picnicFree = picnicSlots(a, b).length >= 2;
      return pickWeighted(KINDS.map((k) => [k, (k === 'ball' && !ballFree) || (k === 'picnic' && !picnicFree) ? 0
        : Math.sqrt(kindPref(a, k, now) * kindPref(b, k, now)) * (k === 'picnic' ? CONFIG.living.picnicFree : 1)])); // (v1.20.1) manta libre: tienta
    }
    // (v1.19.1) Picnic de a dos: la manta de este mapa (o null) y sus lugares libres para a y b (los almohadones
    // primero). Ninguna de las dos puede estar ya sentada ahí: sería invitar a donde ya está.
    const picnicPoi = () => pois.find((p) => p.activity === 'picnic') || null;
    function picnicSlots(a, b) {
      const poi = picnicPoi();
      if (!poi) return [];
      const others = allViews.filter((o) => o !== a && o !== b);
      if ([a, b].some((v) => v.behavior && v.behavior.visit && v.behavior.visit.poi === poi)) return [];
      return spotsOf(poi).filter((s) => !spotTaken(s, poi, a, others)).sort((p, q) => (q.cushion ? 1 : 0) - (p.cushion ? 1 : 0));
    }
    // Un lugar para cada una (los dos almohadones si se puede; si no, el par más corto de caminar). Devuelve
    // { pa, pb } (planes de visita) o null.
    function picnicPlan(a, b) {
      const poi = picnicPoi(), slots = picnicSlots(a, b), reach = CONFIG.visit.reach;
      const go = (v, slot) => {
        const spot = { x: slot.x, y: slot.y, zone: poi.zone }, path = route(v.agent, spot);
        return path && path.length && segLen(path, v.agent) <= reach ? { poi, slot, spot, path, len: segLen(path, v.agent) } : null;
      };
      let best = null;
      for (let i = 0; i < slots.length; i++) for (let j = 0; j < slots.length; j++) {
        if (i === j) continue;
        const cush = (slots[i].cushion ? 1 : 0) + (slots[j].cushion ? 1 : 0);
        if (best && cush < best.cush) continue;
        const pa = go(a, slots[i]), pb = pa && go(b, slots[j]);
        if (!pb) continue;
        const len = pa.len + pb.len;
        if (!best || cush > best.cush || len < best.len) best = { pa, pb, cush, len };
      }
      return best && { pa: best.pa, pb: best.pb };
    }
    // Probabilidad de que B acepte una invitación: su gusto por la actividad (relativo a lo que más le
    // gusta), su temperamento, lo que está haciendo y la compatibilidad con A. Siempre entre 0,08 y 0,95.
    function acceptChance(a, b, kind, now) {
      const tb = traitOf(b), max = Math.max(...KINDS.map((k) => tb.kinds[k] || 0)) || 1;
      const pref = Math.min(1, kindPref(b, kind, now) / max);
      const compat = Math.sqrt(kindPref(a, kind, now) * kindPref(b, kind, now)) / max;
      let p = (0.2 + 0.7 * pref) * (0.75 + 0.25 * Math.min(1, compat));
      const sb = state(b, now);
      if ((sb.mode === 'rest' || (sb.visit && sb.visit.phase === 'stay')) && (kind === 'play' || kind === 'walk')) p *= 0.75; // descansando: menos ganas de moverse
      return Math.max(0.08, Math.min(0.95, p));
    }

    function react(v, icon, now, delay) {
      const start = now + (delay || 0);
      state(v, now).reaction = { icon, start, until: start + CONFIG.reactionMs };
    }

    function face(v, other) {
      const dir = facingOf(v), dx = other.agent.x - v.agent.x;
      if (dir && Math.abs(dx) >= 1) v.flip = (dx > 0) !== (dir === 'right');
    }

    function move(v, dt) {
      const go = v.behavior && v.behavior.visit;
      const k = go && go.phase === 'go' && go.speedMul > 1 ? go.speedMul : 1;
      const dx = nav.step(v.agent, CONFIG.speed * k * dt);
      const dir = facingOf(v);
      if (dx && dir) v.flip = (dx > 0) !== (dir === 'right');
      onMove(v);
    }

    // Animación de una vez. Si la especie no la puede mostrar en la granja usa celebrate; si
    // tampoco, no hace nada (false). `done` se llama al terminar o al cortarse.
    function act(v, name, times, now, done) {
      const anim = v.usable && v.usable.has(name) ? name : (v.usable && v.usable.has('celebrate') ? 'celebrate' : null);
      if (!anim || !v.anim) return false;
      const token = v.actToken = {};
      v.acting = true;
      v.actUntil = now + CONFIG.actMaxMs * times;
      if (v.anim.currentName === anim) v.anim.play(idleName(v)); // reinicia si ya estaba sonando
      v.anim.play(anim, { once: true, times, onDone: () => { if (v.actToken === token) endAct(v); if (done) done(); } });
      return true;
    }
    function endAct(v) {
      v.actToken = null;
      v.acting = false;
      if (v.anim) v.anim.play(idleName(v));
    }

    // Deja de caminar y queda quieta hasta la próxima decisión.
    function settle(v, now, pauseMs) {
      const st = state(v, now);
      // Cortada en medio de una rampa (interrupción, evolución, un cuidado desde el panel…): sin ruta
      // quedaría fuera de lo transitable. Se apoya en el punto transitable más cercano, como al soltarla.
      if (v.agent.path.length && !nav.walkable(v.agent.x, v.agent.y, v.agent.zone) && nav.snap) {
        const p = nav.snap(v.agent.x, v.agent.y);
        Object.assign(v.agent, { x: p.x, y: p.y, zone: p.zone });
        onMove(v);
      }
      v.agent.path = [];
      v.walking = false;
      if (v.acting) endAct(v);
      else if (v.anim) v.anim.play(idleName(v));
      st.mode = 'idle';
      if (st.visit && st.visit.phase === 'go') stats.visits.cancelled++; // cortada en el camino
      endActivity(v, st);
      st.visit = null;
      // (v1.13) Cortar a una que acompañaba a otra termina el paseo; y nada de pausas de saludo pendientes.
      if (st.follow) { st.follow = null; stats.follows.ended.interrupted = (stats.follows.ended.interrupted || 0) + 1; }
      st.pauseUntil = null;
      v.nextWalkAt = now + (pauseMs != null ? pauseMs : span(CONFIG.idleMs));
      st.lookAt = facingOf(v) && rnd() < 0.5 ? now + rand(800, 2500) : null;
    }

    // ---- Rutas hacia un punto (para acercarse a otra) ----

    function segLen(path, from) {
      let n = 0, p = from;
      for (const q of path) { n += Math.hypot(q.x - p.x, q.y - p.y); p = q; }
      return n;
    }

    // Camino dentro de `zone` de p a q: en línea recta si se puede; si no, A* sobre una grilla de la
    // zona (v1.6: con cercas y rocas de por medio, un desvío no alcanzaba para cruzar la pradera).
    // La grilla se arma una vez por zona con nav.walkable; el camino se suaviza por línea de vista y
    // cada tramo final se verifica con nav.segmentClear, como cualquier paseo. null si no hay.
    // (v1.20.1) La grilla es de la navegación (gridEntry, arriba): la comparten los cerebros del mismo lugar.
    const CELL = GRID_CELL;
    const { gw, gh } = gridDims(nav);
    const center = (i) => ({ x: (i % gw) * CELL + CELL / 2, y: Math.floor(i / gw) * CELL + CELL / 2 });
    const gridFor = (zone) => gridEntry(nav, zone, Infinity).g;
    // ¿Todas las celdas que cruza el segmento entre dos centros están libres?
    function lineClear(g, a, b) {
      const A = center(a), Bc = center(b), n = Math.ceil(Math.hypot(Bc.x - A.x, Bc.y - A.y) / (CELL / 3));
      for (let k = 1; k < n; k++) {
        const x = A.x + ((Bc.x - A.x) * k) / n, y = A.y + ((Bc.y - A.y) * k) / n;
        if (!g[Math.floor(y / CELL) * gw + Math.floor(x / CELL)]) return false;
      }
      return true;
    }
    // Celda libre cercana a la que se llega en línea recta desde (o hasta) el punto.
    // (v1.20.1) De la más cercana a la más lejana (empates en el orden de recorrido), la primera con el paso libre: el
    // mismo resultado que probarlas todas, con muchos menos segmentClear.
    function cellNear(g, p, zone) {
      const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL), cands = [];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const x = cx + dx, y = cy + dy, i = y * gw + x;
        if (x < 0 || y < 0 || x >= gw || y >= gh || !g[i]) continue;
        const c = center(i);
        cands.push({ i, c, d: Math.hypot(c.x - p.x, c.y - p.y) });
      }
      cands.sort((a, b) => a.d - b.d);
      for (const k of cands) if (nav.segmentClear(p.x, p.y, k.c.x, k.c.y, [zone])) return k.i;
      return -1;
    }
    function astar(g, s, t) {
      const open = [s], cost = new Map([[s, 0]]), from = new Map(), done = new Set();
      const h = (i) => { const a = center(i), b = center(t); const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
      const f = new Map([[s, h(s)]]);
      while (open.length) {
        let k = 0;
        for (let j = 1; j < open.length; j++) if (f.get(open[j]) < f.get(open[k])) k = j;
        const cur = open[k]; open[k] = open[open.length - 1]; open.pop();
        if (cur === t) { const out = [t]; for (let c = t; from.has(c); c = from.get(c)) out.unshift(from.get(c)); return out; }
        done.add(cur);
        const x = cur % gw, y = Math.floor(cur / gw);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy, ni = ny * gw + nx;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh || !g[ni] || done.has(ni)) continue;
          if (dx && dy && (!g[y * gw + nx] || !g[ny * gw + x])) continue; // sin cortar esquinas
          const c = cost.get(cur) + (dx && dy ? 1.414 : 1) * CELL;
          if (c >= (cost.get(ni) ?? Infinity)) continue;
          cost.set(ni, c); from.set(ni, cur); f.set(ni, c + h(ni));
          if (!open.includes(ni)) open.push(ni);
        }
      }
      return null;
    }
    const pathCache = new Map(); // "zona:desde:hasta" → celdas del camino suavizado
    function straight(p, q, zone) {
      if (nav.segmentClear(p.x, p.y, q.x, q.y, [zone])) return [{ x: q.x, y: q.y, zone }];
      const g = gridFor(zone), s = cellNear(g, p, zone), t = cellNear(g, q, zone);
      if (s < 0 || t < 0) return null;
      const key = `${zone}:${s}:${t}`;
      let cells = pathCache.get(key);
      if (cells === undefined) {
        const raw = astar(g, s, t);
        if (raw) { // suavizado: de cada punto, al más lejano que se ve en línea recta
          // (v1.7) el atajo también tiene que pasar nav.segmentClear: la grilla sola a veces deja
          // pasar uno que roza un obstáculo, y entonces se descartaba la ruta entera (el claro del
          // bosque quedaba inalcanzable aunque la grilla lo conectaba).
          // Para no pagar un segmentClear por cada candidato: el más lejano según la grilla y, sólo
          // si ese no pasa, se retrocede de a una celda (dos vecinas siempre están libres).
          const fine = (a, b) => { const A = center(a), Bc = center(b); return nav.segmentClear(A.x, A.y, Bc.x, Bc.y, [zone]); };
          cells = [raw[0]];
          for (let i = 0; i < raw.length - 1;) {
            let j = i + 1;
            while (j + 1 < raw.length && lineClear(g, raw[i], raw[j + 1])) j++;
            while (j > i + 1 && !fine(raw[i], raw[j])) j--;
            cells.push(raw[j]); i = j;
          }
        } else cells = null;
        if (pathCache.size > 300) pathCache.clear();
        pathCache.set(key, cells);
      }
      if (!cells) return null;
      const pts = [p, ...cells.map(center), q];
      for (let i = 1; i < pts.length; i++) if (!nav.segmentClear(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, [zone])) return null;
      return pts.slice(1).map((c) => ({ x: c.x, y: c.y, zone }));
    }

    // Zonas a recorrer de `from` a `to` por las rampas del mapa (BFS): [{ link, forward }].
    function rampsBetween(from, to) {
      if (from === to) return [];
      const prev = { [from]: null }, queue = [from];
      while (queue.length) {
        const z = queue.shift();
        for (const link of nav.map.links) {
          const i = link.zones.indexOf(z);
          if (i < 0) continue;
          const next = link.zones[1 - i];
          if (next in prev) continue;
          prev[next] = { z, link, forward: i === 0 };
          if (next === to) {
            const out = [];
            for (let k = to; prev[k]; k = prev[k].z) out.unshift({ link: prev[k].link, forward: prev[k].forward });
            return out;
          }
          queue.push(next);
        }
      }
      return null;
    }

    // Camino del agente a `goal` ({x, y, zone}) en el formato de farmNav, o null.
    function route(agent, goal) {
      const ramps = rampsBetween(agent.zone, goal.zone);
      if (!ramps) return null;
      const path = [];
      let pos = { x: agent.x, y: agent.y, zone: agent.zone };
      for (const { link, forward } of ramps) {
        const pts = forward ? link.path : link.path.slice().reverse();
        const to = link.zones[forward ? 1 : 0];
        const leg = straight(pos, { x: pts[0][0], y: pts[0][1] }, pos.zone);
        if (!leg) return null;
        path.push(...leg);
        for (let i = 1; i < pts.length; i++) {
          if (!nav.segmentClear(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], [pos.zone, to])) return null;
          path.push({ x: pts[i][0], y: pts[i][1], zone: i === pts.length - 1 ? to : pos.zone });
        }
        pos = { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], zone: to };
      }
      const leg = straight(pos, goal, pos.zone);
      if (!leg) return null;
      path.push(...leg);
      return path;
    }

    // Punto al lado de B (del lado de A si se puede), en su zona y con el paso libre entre las dos.
    function meetSpot(a, b) {
      const B = b.agent, side = Math.sign(a.agent.x - B.x) || 1, g = CONFIG.social.gap;
      for (const [dx, dy] of [[side * g, 0], [side * g, 4], [side * g, -4], [-side * g, 0], [-side * g, 4], [-side * g, -4]]) {
        const p = { x: B.x + dx, y: B.y + dy, zone: B.zone };
        if (nav.walkable(p.x, p.y, p.zone) && nav.segmentClear(B.x, B.y, p.x, p.y, [B.zone])) return p;
      }
      return null;
    }

    // ¿B puede recibir un encuentro ahora? Quieta, libre, sin cooldown, no la misma pareja recién.
    function canMeet(a, b, now) {
      const sb = state(b, now);
      return b !== a && available(b) && !sb.encounter && !sb.invitedBy && !b.walking && !b.acting && now >= sb.socialReadyAt
        && now - (pairAt.get(pairKey(a, b)) ?? -Infinity) >= CONFIG.social.pairCooldownMs
        && !rejectedLately(a, b, now);
    }
    // (v1.20.1) Una de las dos le dijo que no a la otra hace poco (en cualquier lugar): no se buscan.
    function rejectedLately(a, b, now) {
      const m = memory.pairs.get(pairKey(a, b));
      return !!(m && m.rejectedAt != null && now - m.rejectedAt < CONFIG.living.rejectPairMs);
    }
    // (v1.20.1) Distancia "sentida": con la que ya compartió encuentros en la sesión queda un poco más cerca.
    function feltDist(a, b) {
      const m = memory.pairs.get(pairKey(a, b)), L = CONFIG.living;
      return Math.hypot(b.agent.x - a.agent.x, b.agent.y - a.agent.y) / (1 + L.together * Math.min(L.togetherMax, (m && m.together) || 0));
    }

    // La más cercana a la que se llega por un camino válido y no muy largo.
    function findPartner(a, views, now) {
      const cands = views.filter((b) => canMeet(a, b, now)).sort((p, q) => feltDist(a, p) - feltDist(a, q));
      for (const b of cands.slice(0, 2)) {
        const spot = meetSpot(a, b);
        // (v1.20.1) Como en pickSpot: más lejos en línea recta que reach, ningún camino alcanza (mismo resultado).
        const path = spot && Math.hypot(spot.x - a.agent.x, spot.y - a.agent.y) <= CONFIG.social.reach && route(a.agent, spot);
        if (path && segLen(path, a.agent) <= CONFIG.social.reach) return { b, spot, path };
      }
      return null;
    }

    // ---- Puntos de interés (v1.6) ----

    // (v1.7.2) Puntos de interacción de un lugar (FARM_MAP: poi.spots; uno solo si no tiene).
    const spotsOf = (poi) => (poi.spots && poi.spots.length ? poi.spots : [poi]);
    // Distancia de p al segmento a-b.
    function segDist(p, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      const k = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
      return Math.hypot(p.x - (a.x + k * dx), p.y - (a.y + k * dy));
    }

    // ¿Otra mascota tiene tomado este punto? Lo tiene si va hacia él o ya está en él (su visita lo
    // nombra), o si está parada encima por otro motivo (descansando, en un encuentro). Sale de las
    // visitas de las demás: no hay reservas que liberar, se suelta solo al terminar o cortarse.
    function spotTaken(slot, poi, v, views) {
      // (v1.11) Una cama que alguien está moviendo no se elige como destino (ver farmScreen: bed drag).
      if (slot.mat && slot.mat.moving) return true;
      if (slot.reserved) return false; // (v1.22) el núcleo: lo reserva su sesión (world/evolutionCore.js), que corre a las demás
      // (v1.16) La anomalía: una sola mascota la investiga; desaparecida o ya reconstruyéndose, no se elige.
      if (poi.anomaly && (!anomaly || anomaly.busy || views.some((o) => o !== v && o.behavior && o.behavior.visit && o.behavior.visit.poi === poi))) return true;
      // (v1.14) Un juguete agarrado, rodando o (pelota, muñeco) en uso por otra no se elige.
      if (poi.toy) {
        const t = toyOf(poi.toy);
        if (!t || t.moving || t.back || t.roll || t.appear) return true;
        if (poi.single && (views.some((o) => o !== v && o.behavior && o.behavior.visit && o.behavior.visit.poi === poi) || (poi.toy === 'ball' && ballInGame()))) return true;
      }
      return views.some((o) => o !== v && (
        (o.behavior && o.behavior.visit && o.behavior.visit.slot === slot)
        || (!o.walking && o.agent.zone === poi.zone && Math.hypot(o.agent.x - slot.x, o.agent.y - slot.y) < CONFIG.visit.spotTaken)));
    }

    // Primero la distancia, después la disponibilidad: los puntos del lugar del más cercano al más
    // lejano, y de ésos el primero libre al que hay camino. Devuelve { slot, spot, path } o null
    // (el lugar está lleno o no se llega).
    // (v1.8) skipHere: en un lugar repartido (flores, mantas) se saltea el punto donde ya está.
    // noPref: visita pedida (panel admin, pruebas): va al punto más cercano, sin preferir la cama propia.
    function pickSpot(v, poi, views, reach, skipHere, forceOwn, noPref) {
      const a = v.agent;
      const byDistance = spotsOf(poi).slice().sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y));
      // (v1.11) La cama propia primero, con CONFIG.bed.ownPreference (si la mascota tiene una y está libre).
      // forceOwn: después de mirarla, si quedó libre, se va directo. Sin cama propia no se consume azar.
      const own = poi === MAT_POI && v.pet && !noPref ? byDistance.find((s) => s.mat && s.mat.id === `bed-${v.pet.id}`) : null;
      if (own && (forceOwn || rand(0, 1) < CONFIG.bed.ownPreference)) byDistance.unshift(byDistance.splice(byDistance.indexOf(own), 1)[0]);
      const [jx, jy] = CONFIG.visit.jitter;
      for (const slot of byDistance) {
        if (spotTaken(slot, poi, v, views)) continue;
        if (skipHere && Math.hypot(slot.x - a.x, slot.y - a.y) < CONFIG.visit.here) continue;
        let spot = slot.exact ? { x: slot.x, y: slot.y, zone: poi.zone } : { x: slot.x + rand(-jx, jx), y: slot.y + rand(-jy, jy), zone: poi.zone };
        if (!nav.walkable(spot.x, spot.y, spot.zone) || !nav.segmentClear(slot.x, slot.y, spot.x, spot.y, [poi.zone])) spot = { x: slot.x, y: slot.y, zone: poi.zone };
        if (poi.spotFor) spot = poi.spotFor(v, slot) || spot; // (v1.14) el muñeco: a la distancia de su tamaño
        // (v1.20.1) Un camino nunca es más corto que la línea recta: más lejos que reach, ni se calcula (mismo resultado).
        if (Math.hypot(spot.x - a.x, spot.y - a.y) > reach) continue;
        const path = route(a, spot);
        if (path && path.length && segLen(path, a) <= reach) return { slot, spot, path };
      }
      return null;
    }

    // Lugares ordenados por preferencia (rasgo, distancia, compañía) y al azar según eso; en el
    // elegido, su punto libre más cercano (pickSpot). Si está lleno, prueba el siguiente lugar.
    // Estando ya en un lugar no lo vuelve a elegir; (v1.8) salvo los repartidos por el mapa
    // (spread: flores, mantas), donde sólo se saltea el punto en el que está. Devuelve
    // { poi, slot, spot, path } o null.
    function planVisit(v, views, now, only, reach = CONFIG.visit.reach) {
      const t = traitOf(v), a = v.agent;
      const others = views.filter((o) => o !== v);
      const near = (p, o) => spotsOf(p).some((s) => Math.hypot(o.agent.x - s.x, o.agent.y - s.y) < CONFIG.visit.company);
      const all = only === ANOMALY_POI.id ? (anomaly ? [ANOMALY_POI] : []) : allPois(); // (v1.16) sólo si se pide
      const scored = (only ? all.filter((p) => p.id === only) : all).map((p) => {
        // (v1.8) Un lugar repartido por el mapa está "a media distancia" desde cualquier lado.
        const d = p.spread ? CONFIG.visit.spreadDist : Math.hypot(p.x - a.x, p.y - a.y);
        if (!only && !p.spread && spotsOf(p).some((s) => Math.hypot(s.x - a.x, s.y - a.y) < CONFIG.visit.here)) return [p, 0];
        let w = (t.places[p.id] || 1) * (t.far ? 0.6 + d / CONFIG.visit.farPx : 1 / (1 + d / CONFIG.visit.nearPx));
        // (v1.18) Una atracción en su pausa (el monumento recién despertado) no se elige; el claro de luciérnagas
        // tira más de noche y menos de día.
        if (p.attraction && !only && !attractionReady(p.attraction)) return [p, 0];
        if (p.gate && !only) return [p, 0]; // (v1.19) por una salida sólo se va a propósito (forceGate)
        if (p.night) { const F = CONFIG.attraction.fireflies; w *= nightNow() >= F.minNight ? F.nightBoost : F.dayFactor; }
        // (v1.20.1) Al picnic con otra ya sentada (y un lugar libre) cualquiera se suma: es un rincón para compartir.
        if (others.some((o) => near(p, o))) w *= p.activity === 'picnic' && !only && spotsOf(p).some((s) => !spotTaken(s, p, v, views)) ? CONFIG.living.picnicJoin : t.company ? 2.5 : 0.4;
        if (!only) w *= context(v, p, now); // (v1.20.1)
        return [p, w];
      }).filter(([, w]) => w > 0);
      while (scored.length) {
        const poi = pickWeighted(scored);
        scored.splice(scored.findIndex(([p]) => p === poi), 1);
        // (v1.11) Su cama está ocupada: antes de elegir otra, mira desde cerca (planInspect).
        if (poi === MAT_POI && !only) { const insp = planInspect(v, views, now, reach); if (insp) return insp; }
        // Después de mirarla, si quedó libre, va a la suya (forceOwn).
        const forceOwn = !only && poi === MAT_POI && !!state(v, now).inspectedBed;
        const got = pickSpot(v, poi, views, reach, !only && poi.spread, forceOwn, !!only);
        if (got) { if (poi === MAT_POI) state(v, now).inspectedBed = false; return Object.assign({ poi }, got); }
        if (spotsOf(poi).every((s) => spotTaken(s, poi, v, views))) stats.visits.full++;
      }
      return null;
    }

    // (v1.20.1) Cuánto suma el contexto a un lugar: lo hecho hace poco tira menos (variedad), otra zona tira más si hace
    // rato que está en la misma (exploración), la atracción del lugar recién llegada (si no la hizo hace poco) y el picnic
    // con la manta libre.
    function context(v, p, now) {
      const L = CONFIG.living, m = memOf(v), st = state(v, now);
      let k = 1;
      const i = m.recent.indexOf(placeKey(p));
      if (i >= 0) k *= L.recentPenalty[i] ?? 1;
      if (p.zone && v.agent.zone && p.zone !== v.agent.zone && now - (st.zoneAt ?? now) >= L.explore.afterMs) k *= L.explore.boost;
      const att = attractionOf(p);
      if (att && L.arrival.boost[att] && now - (st.bornAt ?? now) < L.arrival.ms && !(now - (m.did[att] ?? -Infinity) < L.arrival.recentMs)) k *= L.arrival.boost[att];
      if (att && L.lonely[att] && !(now - (lastWake[att] ?? -Infinity) < L.lonely[att].afterMs)) k *= L.lonely[att].boost; // (v1.20.3)
      if (p.activity === 'picnic' && spotsOf(p).every((s) => !spotTaken(s, p, v, allViews))) k *= L.picnicFree;
      return k;
    }
    // (v1.20.1) Llegó a un lugar: lo anota (los últimos tres) y, si es una atracción, cuándo la hizo.
    function remember(v, poi, now) {
      if (!v.pet || poi.gate) return;
      const m = memOf(v), key = placeKey(poi);
      m.recent = [key].concat(m.recent.filter((k) => k !== key)).slice(0, CONFIG.living.recentPenalty.length);
      const att = attractionOf(poi);
      if (att) m.did[att] = now;
    }

    function startVisit(v, plan, now) {
      const st = state(v, now);
      st.mode = 'visit';
      st.lookAt = null;
      st.visit = { poi: plan.poi, slot: plan.slot || plan.poi, spot: plan.spot, variant: plan.variant || null, manual: !!plan.manual, speedMul: plan.speedMul || 1, inspect: plan.inspect || null, company: plan.company || null, together: plan.together || null, dropped: !!plan.dropped, phase: 'go', deadline: now + (segLen(plan.path, v.agent) / CONFIG.speed) * 1000 * 1.4 + CONFIG.visit.approachExtraMs };
      stats.visits.started++;
      v.agent.path = plan.path;
      v.walking = true;
      v.anim.play('walk');
    }

    // (v1.11) Convivencia. Su cama está ocupada (por alguien que descansa, o porque otra va hacia ella)
    // y decide descansar ahí: antes de buscar otra, va a un punto cercano y la mira. No ocupa la cama
    // ni despierta a nadie; el cooldown (CONFIG.bed.inspectCooldownMs, reloj del cerebro) evita que
    // repita la secuencia. Devuelve un plan de visita con `inspect`, o null.
    const OBSERVE_OFFSETS = [[0, 44], [44, 0], [-44, 0], [0, -44], [34, 30], [-34, 30], [34, -30], [-34, -30]];
    function planInspect(v, views, now, reach) {
      const st = state(v, now);
      if (!v.pet || now < (st.inspectReadyAt || 0)) return null;
      const bed = MAT_POI.spots.find((s) => s.mat && s.mat.id === `bed-${v.pet.id}`);
      if (!bed || bed.mat.moving || !spotTaken(bed, MAT_POI, v, views)) return null;
      if (rand(0, 1) >= CONFIG.bed.ownPreference) return null;
      // Quién está ahí: ocupante físico o la mascota que va hacia la cama (para no pisarla).
      const occupant = views.find((o) => o !== v && ((o.behavior && o.behavior.visit && o.behavior.visit.slot === bed)
        || (!o.walking && Math.hypot(o.agent.x - bed.x, o.agent.y - bed.y) < CONFIG.visit.spotTaken)));
      for (const [dx, dy] of OBSERVE_OFFSETS) {
        const spot = { x: bed.x + dx, y: bed.y + dy, zone: MAT_POI.zone };
        if (!nav.walkable(spot.x, spot.y, spot.zone)) continue;
        if (views.some((o) => o !== v && Math.hypot(o.agent.x - spot.x, o.agent.y - spot.y) < 22)) continue; // no superponer
        const path = route(v.agent, spot);
        if (path && path.length && segLen(path, v.agent) <= reach) {
          return { poi: MAT_POI, slot: spot, spot, path, inspect: { bed, occupant: occupant ? occupant.pet.id : null } };
        }
      }
      return null;
    }

    // Llegó a mirar la cama: se queda quieta mirándola, se muestra la interrogación y, al terminar la
    // estadía, decide de nuevo (con forceOwn si la cama quedó libre; si no, busca otra cama o sigue su
    // rutina). No cambia ninguna estadística fisiológica.
    function inspectArrive(v, now) {
      const st = state(v, now), ins = st.visit.inspect, poi = st.visit.poi, slot = st.visit.slot;
      const p = v.pet.personality;
      const mood = p === 'curioso' ? 1.5 : p === 'tranquilo' ? 0.6 : 1; // curiosa mira más; tranquila busca otra antes
      const observe = CONFIG.bed.observeMs * mood;
      st.visit = null;
      settle(v, now, observe);
      st.mode = 'visit';
      st.visit = { poi, slot, phase: 'stay', until: now + observe, inspect: ins };
      st.inspectReadyAt = now + CONFIG.bed.inspectCooldownMs;
      st.inspectedBed = true;
      faceToward(v, ins.bed.x);
      st.lookAt = null;
      react(v, 'question', now, 300);
    }

    // ---- Compañía silenciosa (v1.13) ----
    // Va a quedarse un rato junto a otra que descansa, contempla, está bajo el árbol, en su cama o
    // durmiendo. No la despierta, no corta lo que hace, no ocupa su cama ni se le pone encima: se para a
    // un costado (CONFIG.company.ring), mirándola, y se va cuando termina su rato o cuando la otra se va.
    // Es una visita a un lugar propio ('compania') que nombra a la otra en visit.company.target.
    const companyPoi = (zone) => ({ id: 'compania', name: 'Compañía', zone, activity: 'company', stayMs: CONFIG.company.stayMs });
    // ¿Está tranquila (para hacerle compañía)? Durmiendo, descansando o en una actividad tranquila.
    function calm(o, now) {
      const so = state(o, now);
      if (o.pet.dead || o.walking || so.encounter || o.celebrating || o.held || !o.anim) return false;
      if (o.pet.sleeping) return true;
      if (so.mode === 'rest') return true;
      const vis = so.visit;
      return !!(vis && vis.phase === 'stay' && !vis.company && CONFIG.company.calm.includes(vis.poi.activity));
    }
    const companionOf = (o, views, except) => views.find((x) => x !== except && x.behavior && x.behavior.visit && x.behavior.visit.company && x.behavior.visit.company.target === o);
    // Punto junto a `o`: transitable, con el paso libre desde ella, lejos de las otras mascotas y de las camas.
    function besideSpot(v, o, views, ring, reach) {
      const C = CONFIG.company, O = o.agent;
      const beds = MAT_POI.spots || [];
      for (const [dx, dy] of ring) {
        const side = Math.sign(v.agent.x - O.x) || 1;
        const p = { x: O.x + dx * side, y: O.y + dy, zone: O.zone };
        if (!nav.walkable(p.x, p.y, p.zone) || !nav.segmentClear(O.x, O.y, p.x, p.y, [O.zone])) continue;
        if (views.some((x) => x !== v && x !== o && Math.hypot(x.agent.x - p.x, x.agent.y - p.y) < C.spacing)) continue;
        if (beds.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < C.bedGap)) continue;
        const path = route(v.agent, p);
        if (path && path.length && segLen(path, v.agent) <= reach) return { spot: p, path };
      }
      return null;
    }
    function planCompany(v, views, now, only) {
      const cands = (only ? [only] : views).filter((o) => o !== v && calm(o, now) && !companionOf(o, views, v))
        .sort((p, q) => Math.hypot(p.agent.x - v.agent.x, p.agent.y - v.agent.y) - Math.hypot(q.agent.x - v.agent.x, q.agent.y - v.agent.y));
      for (const o of cands.slice(0, 2)) {
        const got = besideSpot(v, o, views, CONFIG.company.ring, only ? Infinity : CONFIG.company.reach);
        if (got) return { poi: companyPoi(o.agent.zone), slot: got.spot, spot: got.spot, path: got.path, company: { target: o } };
      }
      return null;
    }
    // Llegó junto a la otra (o se queda donde está, tras un rechazo): quieta, mirándola, un rato.
    function companyStay(v, target, now, slot) {
      const st = state(v, now), poi = companyPoi(v.agent.zone);
      const stay = span(CONFIG.company.stayMs);
      st.visit = null;
      settle(v, now, stay);
      st.mode = 'visit';
      st.visit = { poi, slot: slot || { x: v.agent.x, y: v.agent.y }, phase: 'stay', until: now + stay, company: { target } };
      st.lookAt = null;
      faceToward(v, target.agent.x);
      react(v, v.pet.personality === 'sociable' ? 'love' : 'dots', now, 600);
      stats.company.arrived++;
      if (target.pet.sleeping) stats.company.sleeping++;
    }
    // Durante la estadía: si la otra se fue (camina, se alejó, ya no está), se va al rato.
    function checkCompany(v, now, views) {
      const st = state(v, now), vis = st.visit;
      if (!vis || !vis.company || vis.phase !== 'stay' || vis.leaving) return;
      const o = vis.company.target;
      const gone = !views.includes(o) || o.pet.dead || o.walking || Math.hypot(o.agent.x - v.agent.x, o.agent.y - v.agent.y) > CONFIG.company.leaveDist;
      if (!gone) return;
      vis.leaving = true;
      vis.until = Math.min(vis.until, now + 1200);
      v.nextWalkAt = vis.until;
      stats.company.early++;
    }

    // ---- Curiosidad contagiosa (v1.13) ----
    // Una descubrió algo (un microevento, las flores, el pasto, el agua): otra cercana y libre puede verla
    // y acercarse a mirar también. Una sola por descubrimiento y la que se contagia no contagia a nadie
    // (no hay cadenas). Respeta distancia, rasgo, temperamento, disponibilidad y cooldowns.
    function contagion(src, at, views, now, exclude) {
      const C = CONFIG.curiosity, ss = state(src, now);
      if (now < (ss.contagionReadyAt || 0)) return null;
      ss.contagionReadyAt = now + C.cooldownMs;
      const dist = (o) => Math.hypot(o.agent.x - src.agent.x, o.agent.y - src.agent.y);
      const cands = views.filter((o) => {
        if (o === src || (exclude && exclude.includes(o)) || !available(o) || o.walking || o.acting) return false;
        const so = state(o, now);
        return !so.encounter && !so.invitedBy && !so.visit && !so.follow && (so.mode === 'idle' || so.mode === 'rest' || so.mode === 'express')
          && now >= (so.wonderReadyAt || 0) && dist(o) <= C.reach;
      }).sort((p, q) => dist(p) - dist(q));
      for (const o of cands) {
        const t = temper(o, now), p = (C.chance[o.pet.personality] ?? 0.4) * Math.min(1.3, (t.wander + t.express) / 2);
        if (rnd() >= p) continue;
        const so = state(o, now);
        settle(o, now, span(C.watchMs) + 400);
        so.mode = 'express';
        so.lookAt = null;
        so.wonderReadyAt = now + CONFIG.wonder.cooldownMs; // la que se contagió no vuelve a reaccionar enseguida
        so.contagionReadyAt = now + C.cooldownMs;           // ni contagia a otra (sin cadenas)
        faceToward(o, at.x);
        react(o, 'question', now, 400);
        stats.contagion.triggered++;
        const d = Math.hypot(at.x - o.agent.x, at.y - o.agent.y);
        if (d > C.approachMin && rnd() < C.approach) {
          const k = Math.min(C.approachPx, d - C.approachMin + 6) / d;
          const q = { x: o.agent.x + (at.x - o.agent.x) * k, y: o.agent.y + (at.y - o.agent.y) * k * 0.6 };
          if (nav.walkable(q.x, q.y, o.agent.zone) && nav.segmentClear(o.agent.x, o.agent.y, q.x, q.y, [o.agent.zone])) {
            o.agent.path = [{ x: q.x, y: q.y, zone: o.agent.zone }];
            o.walking = true;
            so.mode = 'wander'; // al llegar queda quieta mirando (settle)
            o.anim.play('walk');
            stats.contagion.approaches++;
          }
        }
        return o;
      }
      return null;
    }

    // Llegó: se queda su rato con la actividad del lugar.
    function arrive(v, now) {
      if (state(v, now).visit && state(v, now).visit.inspect) return inspectArrive(v, now);
      if (state(v, now).visit && state(v, now).visit.company) {
        stats.visits.arrived++; // (no es un lugar del mapa: no va en byPoi; ver stats.company)
        return companyStay(v, state(v, now).visit.company.target, now, state(v, now).visit.slot);
      }
      const st = state(v, now), poi = st.visit.poi, slot = st.visit.slot || poi, variant = st.visit.variant, manual = st.visit.manual, act0 = ACTIVITY[poi.activity] || ACTIVITY.watch;
      const together = st.visit.together || null; // (v1.19.1) picnic de a dos: con quién vino
      const dropped = !!st.visit.dropped; // (v1.19.1) vino a jugar con un juguete que le soltó el jugador
      const stay = span(poi.stayMs) * (poi.activity === 'rest' || poi.activity === 'mat' || poi.activity === 'picnic' || poi.activity === 'cushion' ? traitOf(v).restFactor : 1)
        * (together ? CONFIG.social.picnic.stayFactor : 1);
      st.visit = null;      // (llegó: no cuenta como cancelada)
      settle(v, now, stay); // queda quieta; se vuelve a anotar como estadía
      st.mode = 'visit';
      st.visit = { poi, slot, phase: 'stay', until: now + stay, together }; // sigue nombrando su punto: ocupado mientras dure
      stats.visits.arrived++;
      stats.visits.byPoi[poi.id] = (stats.visits.byPoi[poi.id] || 0) + 1;
      remember(v, poi, now); // (v1.20.1)
      const dir = facingOf(v);
      if (dir && poi.face) v.flip = poi.face !== dir;
      st.lookAt = act0.look && dir ? now + rand(1500, 3500) : null;
      react(v, act0.icon, now);
      if (act0.anim) act(v, act0.anim, 2, now);
      st.visit.script = scriptFor(v, poi, now, { variant, manual, until: st.visit.until, slot });
      if (st.visit.script) stats.activities[st.visit.script.kind] = (stats.activities[st.visit.script.kind] || 0) + 1;
      // (v1.13) Descubrir algo (el pasto, las flores, el agua) puede despertar la curiosidad de otra cercana.
      const curious = { monument: () => (st.visit.script && st.visit.script.kind === 'monument' ? { x: poi.x, y: poi.y - 10 } : null), bubbles: () => toyOf('bubbleMachine'), xylophone: () => toyOf('xylophone'), anomaly: () => anomaly && { x: anomaly.x, y: anomaly.y }, pinwheel: () => toyOf('pinwheel'), basket: () => toyOf('basket'), sniff: () => v.agent, flowers: () => (nav.map.flowers || [])[slot.flower], water: () => { const w = (slot.water || poi.water || [])[0]; return w && { x: w[0], y: w[1] }; } };
      const at = curious[poi.activity] && curious[poi.activity]();
      if (at && !manual) contagion(v, at, allViews, now);
      // (v1.19.1) Juguete soltado: la granja le da vínculo (una vez, al llegar; con su pausa) y, si sumó, un corazón
      // después del ícono de la actividad.
      if (dropped && opts.onDropPlay) {
        stats.toys.dropPlays = (stats.toys.dropPlays || 0) + 1;
        let pts = 0;
        try { pts = opts.onDropPlay(v, poi, now) || 0; } catch (e) { console.warn('[petBehavior] onDropPlay', e); }
        if (pts > 0) { stats.toys.dropBond = (stats.toys.dropBond || 0) + pts; react(v, 'love', now, CONFIG.reactionMs + 200); }
      }
    }

    // ---- Actividades (v1.7) ----
    // Guion de la estadía en un punto de interés: pasos { at, run(now) } que corren una sola vez, en
    // orden, cuando el render llega a su hora (varios renders seguidos no los repiten), y un tick
    // opcional para lo que se mueve (la pelota). Los efectos llevan como dueño a la mascota: al
    // cortarse la actividad (settle, decide, interrupt, forget, reset) se limpian todos juntos.
    // Animaciones del cuerpo: celebrate para el salto del chapuzón y la patada, porque `play` trae
    // su propio accesorio en muchas especies (pelota, manzana) y se vería doble; si la especie no lo
    // tiene, act() no hace nada y el efecto igual aparece. `sleep` no sirve despierta (la granja la
    // devuelve a idle), así que bajo el árbol descansa en idle.

    // (v1.7.1) Juice, sin estados nuevos: todo vive en el mismo guion.
    //   · Anticipación: al llegar queda quieta y orientada hacia el agua, la pelota o el pasto, y la
    //     primera acción espera ~anticipateMs para que se lea como intención y no como reflejo.
    //   · Sonido: cada evento significativo deja un cue con la hora exacta en que empieza su efecto
    //     visual (contacto con el agua, rebote de la pelota, pasto u hojas). stepActivity lo entrega
    //     una sola vez (opts.onSfx) en el primer update en que ese efecto ya se ve; si llega tarde (el
    //     render estuvo detenido: pausa, ventana oculta) se descarta en vez de sonar fuera de tiempo.
    //     Cortar la actividad descarta los cues pendientes junto con el guion.
    //   · Reacción final: un ícono de los de siempre (alegre, curiosa o tranquila) al terminar la
    //     parte visible, según la actividad y el rasgo, evitando repetir la última de la mascota.
    //     Sólo es una expresión: no toca ninguna estadística.

    function spawnFx(v, name, x, y, at, o) {
      return fx ? fx.spawn(name, x, y, Object.assign({ owner: v.pet.id, at }, o)) : null;
    }
    function removeFx(e) { if (fx && e) fx.remove(e); }
    function endActivity(v, st) {
      // (v1.14) Si su pelota iba rodando, queda donde iba (no se duplica ni desaparece) y se guarda.
      const sc = st && st.visit && st.visit.script, ball = sc && sc.kind === 'ball' ? toyOf('ball') : null;
      if (ball && TOYS().settleBall(ball)) toyMoved(ball);
      if (st && st.visit && st.visit.script && fx) fx.clear(v.pet.id);
      if (st && st.visit) st.visit.script = null; // con él se van sus pasos y sus sonidos pendientes
    }
    // Hacia dónde mira: -1 izquierda, 1 derecha (de frente: según el espejado).
    function facingSign(v) {
      const d = facingOf(v), base = d === 'right' ? 1 : -1;
      return v.flip ? -base : base;
    }
    function faceToward(v, x) {
      const d = facingOf(v), dx = x - v.agent.x;
      if (d && Math.abs(dx) >= 1) v.flip = (dx > 0) !== (d === 'right');
    }

    // Sonido de un evento, para la hora `at` en que empieza su efecto visual (en x, y del mapa).
    function cue(sc, name, at, x, y) { if (onSfx) sc.cues.push({ name, at, x, y }); }
    function flushCues(v, sc, now) {
      if (!sc.cues.length || !sc.cues.some((c) => now >= c.at)) return;
      const due = sc.cues.filter((c) => now >= c.at);
      sc.cues = sc.cues.filter((c) => now < c.at);
      for (const c of due) {
        if (now - c.at > CONFIG.activity.cueLateMs) { stats.sfxLate++; continue; }
        stats.sfx[c.name] = (stats.sfx[c.name] || 0) + 1;
        try { onSfx(c.name, { x: c.x, y: c.y, manual: sc.manual, pet: v.pet.id, kind: sc.kind }); } catch { /* el audio nunca corta la actividad */ }
      }
    }

    // Reacción final: un tono compatible con la actividad, el del rasgo pesa más y el último de esta
    // mascota mucho menos (no siempre la misma).
    const FINALE_ICON = { alegre: 'note', curiosa: 'question', tranquila: 'dots' };
    function finale(v, sc, now) {
      const st = state(v, now), C = CONFIG.activity, w = Object.assign({}, C.finale[sc.kind] || {});
      const bias = C.finaleBias[v.pet.personality];
      if (bias && w[bias]) w[bias] *= 1.5;
      if (st.lastFinale && w[st.lastFinale] && Object.values(w).filter((x) => x > 0).length > 1) w[st.lastFinale] *= 0.25;
      const tone = pickWeighted(Object.entries(w));
      if (!tone) return;
      st.lastFinale = tone;
      stats.finales[tone] = (stats.finales[tone] || 0) + 1;
      react(v, tone === 'alegre' && v.pet.personality === 'sociable' ? 'love' : FINALE_ICON[tone], now);
      // Curiosa: además mira un momento al otro lado (la misma mirada de siempre: st.lookAt la devuelve).
      if (tone === 'curiosa' && facingOf(v) && !v.walking && !v.acting) { v.flip = !v.flip; st.lookAt = now + rand(700, 1200); }
    }

    // info: { variant: forzar una variante (panel admin): 'splash' o 'watch' en el lago;
    //         manual: la pidió el jugador (sus sonidos van a volumen pleno); until: fin de la estadía;
    //         slot: (v1.7.2) su punto del lugar, con sus anclajes (water, leaves) }
    function scriptFor(v, poi, now, info) {
      info = info || {};
      const a = v.agent, steps = [], C = CONFIG.activity, A = C.anticipateMs;
      const slot = info.slot || poi, water = slot.water || poi.water || [], leaves = slot.leaves || poi.leaves || [];
      const sc = { kind: null, steps, i: 0, cues: [], manual: !!info.manual };
      const step = (ms, run) => steps.push({ at: now + ms, run });
      // La reacción final, a su hora pero siempre dentro de la estadía.
      const fin = (ms) => step(info.until ? Math.min(ms, info.until - now - C.finaleMarginMs) : ms, (t) => finale(v, sc, t));
      const done = (kind) => { sc.kind = kind; steps.sort((p, q) => p.at - q.at); return sc; };
      if (poi.activity === 'water' && water.length) {
        // (v1.18) Un mirador (watchOnly): sólo mira el agua, nunca se mete.
        const splash = !poi.watchOnly && (info.variant ? info.variant === 'splash' : rnd() < (C.splash[v.pet.personality] ?? 0.4));
        if (poi.watchOnly) stats.attractions.riverWatch++;
        const [wx, wy] = water[Math.floor(rnd() * water.length)];
        faceToward(v, wx); // anticipación: mira al agua donde va a salpicar
        if (splash) {
          // Salto (celebrate) → contacto: salpicadura y su sonido a la vez → gotas → ondas cuando
          // termina la salpicadura. Dos veces, y la reacción cuando se calman las ondas.
          for (const t0 of [A, A + 3600]) {
            step(t0, (t) => {
              act(v, 'celebrate', 1, t);
              const hit = t + C.splashContactMs;
              spawnFx(v, 'water.splash', wx, wy, hit);
              cue(sc, 'waterSplash', hit, wx, wy);
              spawnFx(v, 'water.droplets', wx, wy - 2, hit + 170);
              spawnFx(v, 'water.ripple', wx, wy, hit + 350);
            });
          }
          fin(A + 3600 + C.splashContactMs + 350 + 500 + 300);
          return done('splash');
        }
        // Observar: alguna ondulación de vez en cuando, en distintos puntos del agua (sin sonido).
        for (const t0 of [1500, 5000, 9000]) {
          step(t0, (t) => { const [x, y] = water[Math.floor(rnd() * water.length)]; spawnFx(v, 'water.ripple', x, y, t); });
        }
        fin(9000 + 500 + 400);
        return done('watch');
      }
      if (poi.activity === 'shade' && leaves.length) {
        // Hojas que caen cada tanto junto al pie del árbol (emisores en FARM_MAP: sobre la copa verde
        // no se veían). Sólo las primeras, al acomodarse bajo el árbol, suenan (un roce discreto).
        [A + 400, A + 4400, A + 8400, A + 12400].forEach((t0, k) => step(t0, (t) => {
          const [x, y] = leaves[k % leaves.length];
          spawnFx(v, 'foliage.fallingLeaves', x, y, t);
          if (k === 0) cue(sc, 'foliageRustle', t, x, y);
        }));
        fin(A + 8400 + 667 + 300);
        return done('shade');
      }
      if (poi.activity === 'sniff') {
        // Investiga el pasto del lado al que mira, mira al otro y lo revuelve también, y vuelve al primero.
        const s0 = facingSign(v), g = C.footGap;
        const side = (sg) => ({ x: a.x + sg * g, y: a.y + 1 });
        const rustle = (sg) => (t) => {
          const p = side(sg);
          faceToward(v, p.x);
          spawnFx(v, 'foliage.grassMovement', p.x, p.y, t);
          cue(sc, 'foliageRustle', t, p.x, p.y);
        };
        step(A + 50, rustle(s0));
        step(2000, () => { if (facingOf(v)) v.flip = !v.flip; }); // anticipación del segundo: mira al otro lado
        step(2450, rustle(-s0));
        step(4300, rustle(s0));
        fin(4300 + 444 + 300);
        return done('sniff');
      }
      if (poi.activity === 'rest') {
        // Se acomoda: un poco de polvo a sus pies al llegar (después, el descanso y los encuentros de
        // siempre). Sin sonido ni reacción nuevos: el patio es para descansar.
        step(150, (t) => spawnFx(v, 'ground.dustPuff', a.x, a.y + 1, t));
        return done('rest');
      }
      if (poi.activity === 'ball') return ballScript(v, now, sc, slot);
      if (poi.activity === 'training') return trainingScript(v, now, sc);   // (v1.14)
      if (poi.activity === 'plush') return plushScript(v, now, sc);
      if (poi.activity === 'pinwheel') return pinwheelScript(v, now, sc);
      if (poi.activity === 'basket') return basketScript(v, now, sc);      // (v1.15)
      if (poi.activity === 'anomaly') return anomalyScript(v, now, sc);    // (v1.16)
      if (poi.activity === 'picnic') return picnicScript(v, now, sc, poi, slot, fin, done); // (v1.18)
      if (poi.activity === 'duck') return duckScript(v, now, sc);
      if (poi.activity === 'bubbles') return bubblesScript(v, now, sc);
      if (poi.activity === 'xylophone') return xylophoneScript(v, now, sc);
      if (poi.activity === 'cushion') return cushionScript(v, now, sc);
      if (poi.activity === 'monument') return monumentScript(v, now, sc, poi, slot, fin, done);
      if (poi.activity === 'fireflies') return firefliesScript(v, now, sc, poi, slot, fin, done);
      if (poi.activity === 'boat') return boatScript(v, now, sc, poi, slot, done);
      if (poi.activity === 'gate') {
        // (v1.19) Salir: llega a la terminal (o al pie del sendero), la mira, la toca y se va: la granja hace el viaje
        // (opts.onGate: el efecto digital y el cambio de lugar). Si no se pudo (onGate devuelve false), sigue acá.
        const C = CONFIG.gate, tx = slot.tx != null ? slot.tx : poi.x;
        faceToward(v, tx);
        step(C.touchMs, (t) => { faceToward(v, tx); if (poi.gate.kind === 'terminal') act(v, 'pet', 1, t); });
        step(C.leaveMs, (t) => {
          let went = false;
          try { went = !!(opts.onGate && opts.onGate(v, poi.gate, t)); } catch (e) { console.warn('[petBehavior] onGate', e); }
          if (!went) finale(v, sc, t + 300);
        });
        return done('gate');
      }
      if (poi.activity === 'terminal') {
        // (v1.17) Se acerca a una terminal, la mira con curiosidad, la toca y sigue. Mirar no es viajar: el viaje
        // sólo lo empieza el jugador (screens/farmScreen.js).
        const tx = slot.tx != null ? slot.tx : poi.x;
        faceToward(v, tx);
        step(A + 300, (t) => react(v, 'question', t));
        step(2600, (t) => { faceToward(v, tx); act(v, 'pet', 1, t); });
        fin(4600);
        return done('terminal');
      }
      if (poi.activity === 'flowers') {
        // (v1.8) Llega al lado de la mata mirándola (anticipación), la investiga (el pasto de la mata
        // se mueve con un roce suave) y después la "huele" contenta: pet, o celebrate si la especie
        // no lo tiene. Las flores siguen con su idle todo el tiempo: no se tocan.
        const f = (nav.map.flowers || [])[slot.flower];
        if (!f) return null;
        faceToward(v, f.x);
        step(A + 350, (t) => { spawnFx(v, 'foliage.grassMovement', f.x, f.y + 2, t); cue(sc, 'foliageRustle', t, f.x, f.y); });
        step(2600, (t) => { faceToward(v, f.x); act(v, 'pet', 1, t); });
        fin(4300);
        return done('flowers');
      }
      if (poi.activity === 'mat' && slot.mat) {
        // (v1.8) Se acomoda en la manta: el cojín cede y vuelve (su animación de una vez) con un
        // sonido suave de tela, y descansa quieta (idle: `sleep` no sirve despierta).
        const m = slot.mat;
        step(A, (t) => { m.pressAt = t; cue(sc, 'matSettle', t, m.x, m.y); });
        fin(A + 450 + 3000);
        return done('mat');
      }
      return null;
    }

    // (v1.14) Pelota de la granja: existe siempre (world/farmToys.js). La mascota llega a un costado (el punto
    // de uso desde donde hay un tiro), la mira (preparación) y la patea: en el contacto, polvo y la pelota sale
    // rodando en línea recta por suelo válido (sin agua, obstáculos, camas, otros juguetes ni la entrada de una
    // rampa: FarmToys.rollClear). Al detenerse rebota con polvo y su sonido y queda ahí, donde se guarda. La
    // mascota la alcanza y, según su rasgo, la vuelve a patear (juguetona), la empuja apenas (curiosa) o sólo la
    // mira (tranquila). Si no hay tiro posible, la observa y sigue. Sin aparecer ni desaparecer.
    function ballScript(v, now, sc, slot) {
      const ball = toyOf('ball'), C = CONFIG.toys.ball, A = CONFIG.activity.anticipateMs, KC = CONFIG.activity.kickContactMs;
      if (!ball || ball.roll || !slot || !TOYS()) return null;
      const p = v.pet.personality;
      faceToward(v, ball.x);
      if (!slot.dir || rnd() < (C.watchOnly[p] || 0)) { // sin tiro posible desde acá, o sólo quiere mirarla
        // Sólo la mira un rato, quieta a su lado.
        sc.steps.push({ at: now + A + 300, run: (t) => react(v, p === 'tranquilo' ? 'dots' : 'question', t) });
        sc.steps.push({ at: now + 3200, run: (t) => finale(v, sc, t) });
        sc.kind = 'ballWatch';
        stats.toys.ballWatch++;
        return sc;
      }
      const lens = C.push[p] ? C.pushRoll : C.roll.concat(C.pushRoll); // si no hay tiro largo, uno corto
      Object.assign(sc, { kind: 'ball', kicks: 0, max: Math.round(span(C.kicks[p] || [1, 2])), phase: 'prep', at: now + 1100, dir: slot.dir });
      const shoot = (t) => {
        // (v1.20.1) Sin el corrimiento al azar si con él no hay línea (como la consulta de "¿otro tiro?").
        const to = ballTarget(ball, sc.dir, lens, { by: v }) || ballTarget(ball, sc.dir, lens, { dy: 0, by: v });
        if (!to) { sc.phase = 'end'; finale(v, sc, t); return; }
        faceToward(v, ball.x);
        act(v, 'celebrate', 1, t);
        const hit = t + KC;
        spawnFx(v, 'ground.dustPuff', ball.x, ball.y, hit);
        TOYS().kick(ball, to, hit);
        sc.kicks++; sc.phase = 'roll';
        stats.toys.kicks++;
      };
      sc.tick = (t) => {
        if (sc.phase === 'prep' && t >= sc.at) shoot(t);
        else if (sc.phase === 'roll' && !ball.roll) {
          // Se detuvo: rebote con polvo y sonido en el mismo instante. La alcanza caminando.
          spawnFx(v, 'ground.dustPuff', ball.x, ball.y, t);
          cue(sc, 'ballBounce', t, ball.x, ball.y);
          // ¿Otro tiro? Si para el mismo lado ya no hay, la rodea y patea hacia el otro; si no hay ninguno, termina.
          let again = sc.kicks < sc.max;
          if (again && !ballTarget(ball, sc.dir, lens, { dy: 0, by: v })) {
            if (ballTarget(ball, -sc.dir, lens, { dy: 0, by: v })) sc.dir = -sc.dir; else again = false;
          }
          const goal = { x: ball.x - sc.dir * (again ? C.behind : C.behind + 2), y: ball.y + 1, zone: v.agent.zone };
          // Del otro lado de la pelota: la rodea por abajo (sin pasarle por encima) si ese desvío es transitable.
          const around = { x: ball.x, y: ball.y + 12, zone: goal.zone };
          const crosses = Math.sign(v.agent.x - ball.x) !== Math.sign(goal.x - ball.x);
          const clear = (p, q) => nav.walkable(q.x, q.y, q.zone) && nav.segmentClear(p.x, p.y, q.x, q.y, [q.zone]);
          if (crosses && clear(v.agent, around) && clear(around, goal)) { v.agent.path = [around, goal]; v.walking = true; v.anim.play('walk'); }
          else if (clear(v.agent, goal)) { v.agent.path = [goal]; v.walking = true; v.anim.play('walk'); }
          sc.phase = again ? 'chase' : 'chaseEnd';
        } else if ((sc.phase === 'chase' || sc.phase === 'chaseEnd') && !v.walking) {
          faceToward(v, ball.x);
          if (sc.phase === 'chase') { sc.phase = 'prep'; sc.at = t + A + 400; }
          else { sc.phase = 'end'; act(v, 'celebrate', 1, t); finale(v, sc, t); }
        }
      };
      return sc;
    }

    // (v1.14) Muñeco de entrenamiento: llega a la distancia de su tamaño, mira el blanco y ataca con su
    // animación `attack` 1–4 veces (según el rasgo), con pausas. Cada ataque produce un único impacto, en el
    // momento del golpe dentro de la animación (attackHitMs), no al empezar: el muñeco se inclina lejos de quien
    // pega (hoja espejada si pega desde la derecha), un destello chico y un golpe amortiguado (suave hasta Rookie,
    // fuerte desde Champion). Después se balancea y vuelve solo a su lugar. Sin attack usable (o si no le dan
    // ganas), lo observa y a veces lo empuja suave. No toca ninguna estadística.
    function attackHitMs(v) {
      const C = CONFIG.toys.training, f = v.frames || {};
      const n = Array.isArray(f.attack) && f.attack.length ? f.attack.length : 4;
      const fps = (f.fps && f.fps.attack) || (window.SpriteTiming ? window.SpriteTiming.fpsFor(f, 'attack') : 8);
      return ((n * 1000) / fps) * (C.hitFracBy[v.pet.species] ?? C.hitFrac);
    }
    function trainingScript(v, now, sc) {
      const d = toyOf('dummy'), C = CONFIG.toys.training, A = CONFIG.activity.anticipateMs;
      if (!d || !TOYS()) return null;
      const p = v.pet.personality, canAttack = !!(v.usable && v.usable.has('attack'));
      faceToward(v, d.x);
      const fromRight = v.agent.x > d.x; // los impactos de la hoja entran desde la izquierda: desde la derecha, espejados
      const heavy = C.heavyStages.includes(v.pet.stage);
      const n = canAttack && rnd() < (C.tryChance[p] ?? 0.5) ? Math.round(span(C.attacks[p] || [1, 2])) : 0;
      const step = (ms, run) => sc.steps.push({ at: now + ms, run });
      sc.hits = [];
      step(A, (t) => react(v, n ? (p === 'jugueton' ? 'note' : 'question') : (p === 'tranquilo' ? 'dots' : 'question'), t));
      const hitMs = attackHitMs(v);
      for (let i = 0; i < n; i++) {
        step(A + C.observeMs + i * C.gapMs, (t) => {
          faceToward(v, d.x);
          act(v, 'attack', 1, t);
          const hit = t + hitMs;
          sc.hits.push({ start: t, hit });
          TOYS().play(d, heavy ? 'heavy' : 'light', hit, { flip: fromRight });
          spawnFx(v, heavy ? 'training.heavy' : 'training.light', d.x + (fromRight ? 9 : -9), d.y - 26, hit, { flip: fromRight });
          cue(sc, heavy ? 'trainingHitHeavy' : 'trainingHitSoft', hit, d.x, d.y);
          stats.toys.attacks++; stats.toys[heavy ? 'heavy' : 'light']++;
          if (i === 0) watchTraining(v, d, t); // otra cercana puede mirar (y probar después)
        });
      }
      if (!n) {
        // Lo observa; a veces lo empuja suave (con la mano) y el muñeco se balancea un poco.
        if (v.usable && v.usable.has('pet') && rnd() < 0.5) step(A + 1200, (t) => { faceToward(v, d.x); act(v, 'pet', 1, t); TOYS().play(d, 'sway', t + 300, { flip: fromRight }); stats.toys.soft++; });
        step(A + 3200, (t) => finale(v, sc, t));
        sc.kind = 'trainingWatch';
      } else {
        step(A + C.observeMs + (n - 1) * C.gapMs + 1200, (t) => finale(v, sc, t));
        sc.kind = 'training';
      }
      sc.steps.sort((x, y) => x.at - y.at);
      stats.toys.sessions++;
      return sc;
    }
    // Una que mira entrenar puede querer probar cuando quede libre (st.tryToy, ver decide).
    function watchTraining(v, d, now) {
      const o = contagion(v, d, allViews, now);
      if (!o) return;
      state(o, now).tryToy = { id: 'muneco', until: now + CONFIG.toys.training.tryMs };
      stats.toys.watchers++;
    }
    // (v1.14) Peluche: lo mira, lo acaricia (el peluche se comprime) o, juguetona, lo empuja (se mece); un sonido
    // suave de tela. Tranquila y sociable lo vuelven a abrazar y se quedan cerca. No está vivo: no respira ni parpadea.
    function plushScript(v, now, sc) {
      const t0 = toyOf('plush'), A = CONFIG.activity.anticipateMs, p = v.pet.personality;
      if (!t0 || !TOYS()) return null;
      faceToward(v, t0.x);
      const right = v.agent.x > t0.x, nudge = !!CONFIG.toys.plush.nudge[p];
      const touch = (snd) => (t) => {
        faceToward(v, t0.x);
        act(v, 'pet', 1, t);
        const c = t + 250;
        TOYS().play(t0, nudge ? 'nudge' : 'squeeze', c, { flip: right });
        if (snd) cue(sc, 'matSettle', c, t0.x, t0.y);
        stats.toys.plush++;
      };
      sc.steps.push({ at: now + A + 300, run: touch(true) });
      if (p === 'tranquilo' || p === 'sociable') sc.steps.push({ at: now + A + 4200, run: touch(false) });
      sc.steps.push({ at: now + A + 2600, run: (t) => finale(v, sc, t) });
      sc.steps.sort((x, y) => x.at - y.at);
      sc.kind = 'plush';
      return sc;
    }
    // (v1.14) Molinillo: lo contempla (gira solo, más rápido con el viento: farmEvents.gustAt) y, a veces, lo toca
    // y el molinillo se sacude y vuelve a su giro. Sin sonido propio.
    function pinwheelScript(v, now, sc) {
      const w = toyOf('pinwheel'), A = CONFIG.activity.anticipateMs, p = v.pet.personality;
      if (!w || !TOYS()) return null;
      faceToward(v, w.x);
      const right = v.agent.x > w.x;
      if (rnd() < (CONFIG.toys.pinwheel.touch[p] ?? 0.2)) {
        sc.steps.push({ at: now + A + 1200, run: (t) => { faceToward(v, w.x); act(v, 'pet', 1, t); TOYS().play(w, 'contact', t + 250, { flip: right }); stats.toys.pinwheelTouch++; } });
      }
      sc.steps.push({ at: now + A + 3500, run: (t) => finale(v, sc, t) });
      sc.steps.sort((x, y) => x.at - y.at);
      sc.kind = 'pinwheel';
      stats.toys.pinwheel++;
      return sc;
    }

    // ---- Atracciones del bosque (v1.18) ----
    // Picnic: se sienta en un almohadón o al borde de la manta mirando la canasta, se pone contenta (sociable: el
    // corazón), a veces se asoma a la canasta (pet) y se queda descansando. Sin sonido: es un rincón tranquilo.
    function picnicScript(v, now, sc, poi, slot, fin, done) {
      const A = CONFIG.activity.anticipateMs, p = v.pet.personality, tx = slot.tx != null ? slot.tx : poi.x;
      const step = (ms, run) => sc.steps.push({ at: now + ms, run });
      // (v1.19.1) De a dos: contentas de estar juntas (el corazón, sea cual sea el rasgo).
      const together = !!(state(v, now).visit && state(v, now).visit.together);
      // (v1.20.1) Se sumó al picnic de otra (sin invitación): también contenta de estar acompañada.
      const joined = !together && allViews.some((o) => o !== v && o.behavior && o.behavior.visit && o.behavior.visit.poi === poi && o.behavior.visit.phase === 'stay');
      if (joined) stats.attractions.picnicJoins++;
      faceToward(v, tx);
      step(A + 400, (t) => react(v, together || joined || p === 'sociable' ? 'love' : p === 'tranquilo' ? 'dots' : 'note', t));
      if (p !== 'tranquilo' || rnd() < 0.4) step(A + 2600, (t) => { faceToward(v, tx); act(v, 'pet', 1, t); });
      fin(A + 5200);
      stats.attractions.picnic++;
      return done('picnic');
    }
    // Monumento: lo mira (anticipación), lo toca y, si no está en su pausa, se despierta (la granja lo enciende:
    // onAttraction) con su acorde en el momento del contacto. Si otra lo acaba de despertar, sólo lo mira.
    function monumentScript(v, now, sc, poi, slot, fin, done) {
      const A = CONFIG.activity.anticipateMs, C = CONFIG.attraction, tx = slot.tx != null ? slot.tx : poi.x;
      const step = (ms, run) => sc.steps.push({ at: now + ms, run });
      faceToward(v, tx);
      step(A + 200, (t) => react(v, 'question', t));
      step(A + C.monumentTouchMs, (t) => {
        faceToward(v, tx);
        act(v, 'pet', 1, t);
        const hit = t + C.monumentContactMs;
        let on = false;
        if (onAttraction) { try { on = !!onAttraction(poi.attraction, v, hit); } catch (e) { console.warn('[petBehavior] onAttraction', e); } }
        if (on) { cue(sc, 'monumentChord', hit, poi.x, poi.y); stats.attractions.monument++; lastWake[poi.attraction] = hit; }
        else { sc.kind = 'monumentWatch'; stats.attractions.monumentWatch++; }
      });
      fin(A + C.monumentTouchMs + C.monumentContactMs + 2600 + 300);
      return done('monument');
    }
    // Claro de luciérnagas: de noche mira el enjambre (curiosa: de un lado y del otro; juguetona: salta hacia ellas);
    // de día es un descanso a la sombra, sin nada más.
    function firefliesScript(v, now, sc, poi, slot, fin, done) {
      const A = CONFIG.activity.anticipateMs, F = CONFIG.attraction.fireflies, p = v.pet.personality, tx = slot.tx != null ? slot.tx : poi.x;
      if (nightNow() < F.minNight) { stats.attractions.firefliesDay++; return done('firefliesDay'); }
      const step = (ms, run) => sc.steps.push({ at: now + ms, run });
      faceToward(v, tx);
      step(A + 400, (t) => react(v, 'question', t));
      if (p === 'curioso') { step(2600, () => { if (facingOf(v)) v.flip = !v.flip; }); step(4200, () => faceToward(v, tx)); }
      const hops = F.hops[p] || 0;
      for (let i = 0; i < hops; i++) step(A + 1800 + i * 2200, (t) => { faceToward(v, tx); act(v, 'celebrate', 1, t); });
      fin(A + 1800 + Math.max(hops, 1) * 2200 + 800);
      stats.attractions.fireflies++;
      return done('fireflies');
    }

    // Paseo en bote (ribera): en la punta del muelle mira el bote y sube (onAttraction → la granja lo reserva y dice
    // cuánto dura todo: caminar el muelle, saltar, la vuelta, bajar). La estadía se alarga a ese tiempo: mientras
    // tanto el lugar de la mascota (agent) queda en la playa y sólo su dibujo va en el bote (la granja). A bordo: se
    // alegra al zarpar, mira el agua (la curiosa, de un lado y del otro; la juguetona salta) y se alegra otra vez; los
    // sonidos (el crujido al subir y bajar, el agua) llegan con la hora de cada uno. Si el bote no estaba libre (otra
    // lo acaba de tomar), mira el río un rato y sigue.
    function boatScript(v, now, sc, poi, slot, done) {
      const A = CONFIG.activity.anticipateMs, C = CONFIG.attraction.boat, p = v.pet.personality, tx = slot.tx != null ? slot.tx : poi.x;
      const at = (ms, run) => sc.steps.push({ at: ms, run });
      faceToward(v, tx);
      at(now + A, (t) => {
        let ride = null;
        if (onAttraction) { try { ride = onAttraction(poi.attraction, v, t); } catch (e) { console.warn('[petBehavior] onAttraction', e); } }
        const st = state(v, t);
        if (!ride || !(ride.ms > 0)) {
          // Ocupado: mira el agua (una onda donde mira) y se va antes.
          sc.kind = 'boatWatch';
          stats.attractions.boatWatch++;
          const w = (slot.water || [])[0];
          if (w) spawnFx(v, 'water.ripple', w[0], w[1], t + 400);
          v.nextWalkAt = Math.min(v.nextWalkAt, t + C.watchMs);
          if (st.visit) st.visit.until = Math.min(st.visit.until, v.nextWalkAt);
          at(t + C.watchMs - 300, (t2) => finale(v, sc, t2));
          return;
        }
        stats.attractions.boat++;
        v.nextWalkAt = t + ride.ms + C.afterMs; // la estadía dura todo el paseo (y un respiro)
        if (st.visit) st.visit.until = v.nextWalkAt;
        for (const c of ride.cues || []) cue(sc, c.name, c.at, c.x, c.y);
        at(ride.rideAt + C.cheerMs, (t2) => react(v, p === 'sociable' ? 'love' : 'note', t2));
        at(ride.rideAt + C.lookMs, (t2) => {
          if (p === 'jugueton') act(v, 'celebrate', 1, t2);
          else { react(v, p === 'tranquilo' ? 'dots' : 'question', t2); if (p === 'curioso' && facingOf(v)) v.flip = !v.flip; }
        });
        if (ride.rideAt + C.cheer2Ms < ride.rideEnd) at(ride.rideAt + C.cheer2Ms, (t2) => react(v, p === 'tranquilo' ? 'dots' : 'note', t2));
        at(t + ride.ms - 200, (t2) => finale(v, sc, t2));
      });
      return done('boat');
    }

    // ---- Juguetes del bosque (v1.18) ----
    // Pato de goma: como el peluche (lo mira y lo toca con la mano), pero se bambolea y chilla. La juguetona, dos veces.
    function duckScript(v, now, sc) {
      const d = toyOf('rubberDuck'), A = CONFIG.activity.anticipateMs, p = v.pet.personality;
      if (!d || !TOYS()) return null;
      faceToward(v, d.x);
      const right = v.agent.x > d.x;
      const nudge = (t) => {
        faceToward(v, d.x);
        act(v, 'pet', 1, t);
        const c = t + 250;
        TOYS().play(d, 'wobble', c, { flip: right });
        cue(sc, 'duckSqueak', c, d.x, d.y);
        stats.toys.duck++;
      };
      sc.steps.push({ at: now + A + 300, run: nudge });
      if (CONFIG.toys.duck.twice[p]) sc.steps.push({ at: now + A + 2000, run: nudge });
      sc.steps.push({ at: now + A + (CONFIG.toys.duck.twice[p] ? 3600 : 2400), run: (t) => finale(v, sc, t) });
      sc.steps.sort((x, y) => x.at - y.at);
      sc.kind = 'duck';
      return sc;
    }
    // Máquina de burbujas: la prende (con la mano) y mira las burbujas subir. Se apaga sola (FarmToys.BUBBLES.activeMs).
    // Las juguetonas que están cerca (ésta incluida) revientan las que les pasan por delante.
    function bubblesScript(v, now, sc) {
      const m = toyOf('bubbleMachine'), A = CONFIG.activity.anticipateMs, p = v.pet.personality;
      if (!m || !TOYS()) return null;
      faceToward(v, m.x);
      sc.steps.push({ at: now + A + 300, run: (t) => { faceToward(v, m.x); act(v, 'pet', 1, t); TOYS().startBubbles(m, t + 250); stats.toys.bubbles++; } });
      if (p === 'jugueton') sc.steps.push({ at: now + A + 2400, run: (t) => act(v, 'celebrate', 1, t) });
      sc.steps.push({ at: now + A + CONFIG.toys.bubbles.watchMs, run: (t) => finale(v, sc, t) });
      sc.steps.sort((x, y) => x.at - y.at);
      sc.kind = 'bubbles';
      return sc;
    }
    // Xilófono: como el muñeco de entrenamiento (mismos pasos: anticipación, golpes con pausa, reacción), pero cada golpe
    // enciende una barra y suena su nota. La juguetona toca al azar; las demás, un pedacito de melodía. Al terminar,
    // el instrumento descansa (cooldownMs): mientras tanto nadie lo elige.
    function xylophoneScript(v, now, sc) {
      const x = toyOf('xylophone'), C = CONFIG.toys.xylophone, A = CONFIG.activity.anticipateMs, p = v.pet.personality;
      if (!x || !TOYS()) return null;
      faceToward(v, x.x);
      const n = Math.round(span(C.strikes[p] || [2, 3])), tune = C.tunes[p], start = Math.floor(rnd() * 4);
      const step = (ms, run) => sc.steps.push({ at: now + ms, run });
      step(A, (t) => react(v, 'note', t));
      for (let i = 0; i < n; i++) {
        step(A + 600 + i * C.gapMs, (t) => {
          faceToward(v, x.x);
          act(v, 'pet', 1, t);
          const hit = t + C.contactMs, bar = tune ? tune[i % tune.length] : 1 + ((start + Math.floor(rnd() * 4)) % 4);
          TOYS().strike(x, bar, hit);
          cue(sc, `xylophone${bar}`, hit, x.x, x.y);
          stats.toys.notes++;
        });
      }
      const end = A + 600 + (n - 1) * C.gapMs + 900;
      x.readyAt = now + end + C.cooldownMs; // la pausa del instrumento (la ve allPois)
      step(end, (t) => finale(v, sc, t));
      sc.steps.sort((a, b) => a.at - b.at);
      sc.kind = 'xylophone';
      stats.toys.xylophone++;
      return sc;
    }
    // Almohadón hongo: se acomoda encima (se hunde mientras está: la ocupación la lleva update) y descansa, con el mismo
    // sonido suave de tela que la manta. Es de todas: no es la cama de nadie.
    function cushionScript(v, now, sc) {
      const c = toyOf('mushroomCushion'), A = CONFIG.activity.anticipateMs;
      if (!c || !TOYS()) return null;
      sc.steps.push({ at: now + A, run: (t) => cue(sc, 'matSettle', t, c.x, c.y) });
      sc.steps.push({ at: now + A + 3400, run: (t) => finale(v, sc, t) });
      sc.kind = 'cushion';
      stats.toys.cushion++;
      return sc;
    }

    // Avanza el guion de una estadía: los pasos vencidos (una vez cada uno), el tick y los sonidos
    // cuyo efecto ya empezó.
    function stepActivity(v, sc, now) {
      while (sc.i < sc.steps.length && now >= sc.steps[sc.i].at) sc.steps[sc.i++].run(now);
      if (sc.tick) sc.tick(now);
      flushCues(v, sc, now);
    }

    // ---- Encuentros ----

    // (v1.13) Invitación: A elige a B y una actividad que les guste a las dos (chooseKind) y camina hasta
    // ella. B NO deja lo que hace mientras A viene: sólo queda reservada (st.encounter) para que nadie más
    // la elija ni ella busque a otra. Al llegar, A revalida: si B sigue ahí, la invita (phase 'invite');
    // si B se corrió un poco y está quieta, A se reubica una vez; si no, se cancela. B responde según su
    // gusto, temperamento y la compatibilidad (acceptChance): acepta (se encuentran como siempre, o salen a
    // pasear juntas) o rechaza (puntos suspensivos y cada una sigue; sin penalidad, con cooldown).
    // forced: encuentros pedidos desde el panel admin o las pruebas (answer: 'accept' por defecto).
    function begin(a, found, now, kind, answer) {
      const { b, spot, path } = found;
      kind = kind || chooseKind(a, b, now) || 'greet';
      const enc = {
        a, b, kind, phase: 'approach', spot, startedAt: now, answer: answer || null, retargets: 0,
        deadline: now + (segLen(path, a.agent) / CONFIG.speed) * 1000 * 1.4 + CONFIG.social.approachExtraMs,
        bPos: { x: b.agent.x, y: b.agent.y }
      };
      encounters.add(enc);
      stats.started++;
      const sa = state(a, now);
      sa.encounter = enc; sa.mode = 'social'; sa.lookAt = null;
      state(b, now).invitedBy = enc; // reservada (no es parte del encuentro todavía): sigue con lo suyo
      a.agent.path = path;
      a.walking = true;
      a.anim.play('walk');
      return enc;
    }

    // A participa desde el principio; B, desde que acepta (phase 'meet'). Mientras A se acerca y mientras
    // la invita, B sólo está reservada (invitedBy): al cortarse no se la toca (sigue con lo suyo).
    const engaged = (enc, v) => v === enc.a || enc.phase === 'meet' || enc.phase === 'game';

    function finish(enc, now, completed, reason) {
      if (!encounters.delete(enc)) return;
      if (enc.game) { const ball = toyOf('ball'); if (ball && TOYS().settleBall(ball)) toyMoved(ball); if (fx) fx.clear(enc.game.owner); } // (v1.14)
      pairAt.set(pairKey(enc.a, enc.b), now);
      if (completed) stats.completed++;
      else { stats.cancelled++; stats.cancelReasons[reason] = (stats.cancelReasons[reason] || 0) + 1; }
      [enc.a, enc.b].forEach((v, i) => {
        const st = state(v, now);
        if (st.encounter === enc) st.encounter = null;
        if (st.invitedBy === enc) st.invitedBy = null;
        if (!engaged(enc, v)) return; // B reservada: no se la mueve ni se le da cooldown
        // Las dos no arrancan a la vez; la que no podía seguir (dormida, arrastrada…) queda como está.
        if (available(v)) settle(v, now, span(CONFIG.idleMs) + i * 900);
        else { v.agent.path = []; v.walking = false; if (v.acting) { v.actToken = null; v.acting = false; } st.mode = 'idle'; }
        const cd = completed ? span(CONFIG.social.cooldownMs) * traitOf(v).socialCooldown : CONFIG.social.cancelCooldownMs;
        st.socialReadyAt = Math.max(st.socialReadyAt, now + cd);
      });
      if (completed) { onSocial(enc.a, enc.b, enc.kind); pairMem(enc.a, enc.b).together++; } // (v1.20.1)
    }

    // B respondió que no: puntos suspensivos y cada una sigue con lo suyo. B no se mueve ni pierde su
    // actividad; A, a veces (según su rasgo), se queda igual a su lado en silencio si B está tranquila.
    function reject(enc, now) {
      const { a, b } = enc;
      encounters.delete(enc);
      pairAt.set(pairKey(a, b), now);
      pairMem(a, b).rejectedAt = now; // (v1.20.1) no la vuelve a invitar enseguida (en ningún lugar)
      stats.invites.rejected++;
      const sa = state(a, now), sb = state(b, now);
      sa.encounter = null; sb.encounter = null; sb.invitedBy = null;
      react(b, 'dots', now);
      sb.socialReadyAt = Math.max(sb.socialReadyAt, now + CONFIG.social.cancelCooldownMs);
      sa.socialReadyAt = Math.max(sa.socialReadyAt, now + CONFIG.social.rejectCooldownMs);
      // B vuelve a lo suyo: si estaba de visita, la sigue; si no, decide en un rato.
      if (!sb.visit) { sb.mode = sb.mode === 'social' ? 'idle' : sb.mode; b.nextWalkAt = Math.max(b.nextWalkAt, now + 1500); }
      const onBed = (MAT_POI.spots || []).some((sl) => Math.hypot(sl.x - a.agent.x, sl.y - a.agent.y) < CONFIG.company.bedGap);
      if (!onBed && calm(b, now) && rnd() < (CONFIG.company.afterReject[a.pet.personality] ?? 0.2)) {
        stats.company.afterReject++;
        companyStay(a, b, now);
        react(a, 'dots', now, 900);
      } else {
        settle(a, now, span(CONFIG.idleMs));
        react(a, 'dots', now, 500);
      }
    }

    // Aceptó: se encuentran como siempre (meet), o (walk) salen a pasear: A guía y B la acompaña.
    // (v1.14) Pasarse la pelota: A queda detrás de la pelota y B a un largo de tiro sobre la misma línea, del
    // otro lado. A la patea hacia B; al detenerse frente a B, B la devuelve hacia A. Tres o cinco pases, con
    // la misma pelota (nunca otra), un solo golpe a la vez y cada tiro validado antes. Termina solo.
    // (v1.15) Siempre un número impar de pases: la pelota queda del lado de B, donde terminó el juego. Con uno par
    // terminaba justo en el punto de partida, como si "volviera" sola a su lugar.
    function gamePlan(a, b) {
      const ball = toyOf('ball'), C = CONFIG.toys.ball;
      if (!ball || ball.roll || ball.moving || ball.back) return null;
      const others = toys.filter((t) => t !== ball);
      // Además del tiro recto, uno apenas inclinado (dy): en un rincón suele quedar sólo una línea así.
      for (const dir of [1, -1]) for (const dy of [0, -4, 4]) {
        for (const L of C.gameRoll) {
          const far = { x: Math.round(ball.x + dir * L), y: Math.round(ball.y + dy) }, home = { x: ball.x, y: ball.y };
          const pA = { x: ball.x - dir * C.behind, y: ball.y + 1, zone: 'pradera' }, pB = { x: far.x + dir * C.behind, y: far.y + 1, zone: 'pradera' };
          if (!nav.walkable(pA.x, pA.y, 'pradera') || !nav.walkable(pB.x, pB.y, 'pradera')) continue;
          if (!TOYS().rollClear(ball, far, toyCtx())) continue;
          if (!TOYS().rollClear(Object.assign({}, ball, far), home, toyCtx({ toys: others }))) continue;
          const ra = route(a.agent, pA), rb = route(b.agent, pB);
          if (ra && rb) return { dir, far, home, pA, pB, ra, rb };
        }
      }
      return null;
    }
    function startGame(enc, now, plan) {
      const { a, b } = enc;
      enc.phase = 'game';
      enc.game = { plan, owner: `game:${a.pet.id}|${b.pet.id}`, stage: 'position', turns: Math.round(span(CONFIG.toys.ball.gameTurns)) | 1, kicks: 0, kicker: a, at: 0, deadline: now + CONFIG.toys.ball.gameWaitMs };
      for (const [v, path] of [[a, plan.ra], [b, plan.rb]]) {
        const st = state(v, now);
        if (v === b) { st.invitedBy = null; st.encounter = enc; }
        settle(v, now, 0);
        st.mode = 'social';
        v.agent.path = path; v.walking = !!path.length; if (path.length) v.anim.play('walk');
      }
      stats.toys.games++;
    }
    // Un sonido de la granja ya, sin guion (el juego de a dos no tiene uno).
    function sfxNow(name, x, y, v, now) {
      if (!onSfx) return;
      stats.sfx[name] = (stats.sfx[name] || 0) + 1;
      try { onSfx(name, { x, y, manual: false, pet: v.pet.id, kind: 'ballGame' }); } catch { /* el audio nunca corta el juego */ }
    }
    function stepGame(enc, now, dt) {
      const { a, b } = enc, g = enc.game, ball = toyOf('ball'), KC = CONFIG.activity.kickContactMs;
      if (!ball || ball.moving) return finish(enc, now, g.kicks > 0, 'toy');
      for (const v of [a, b]) {
        if (!v.walking) continue;
        if (v.agent.path.length) move(v, dt);
        if (!v.agent.path.length) { v.walking = false; v.anim.play(idleName(v)); }
      }
      if (g.stage === 'position') {
        if (!a.walking && !b.walking) { face(a, b); face(b, a); react(a, 'note', now); g.stage = 'ready'; g.at = now + 700; }
        else if (now > g.deadline) return finish(enc, now, false, 'timeout');
        return;
      }
      if (g.stage === 'ready' && now >= g.at) {
        const kicker = g.kicker, to = kicker === a ? g.plan.far : g.plan.home;
        if (!TOYS().rollClear(ball, to, toyCtx())) return finish(enc, now, g.kicks > 0, 'blocked');
        faceToward(kicker, ball.x);
        act(kicker, 'celebrate', 1, now);
        const hit = now + KC;
        if (fx) fx.spawn('ground.dustPuff', ball.x, ball.y, { owner: g.owner, at: hit });
        TOYS().kick(ball, to, hit);
        g.kicks++; g.stage = 'rolling';
        stats.toys.gameKicks++;
        return;
      }
      if (g.stage === 'rolling' && !ball.roll) {
        const other = g.kicker === a ? b : a;
        if (fx) fx.spawn('ground.dustPuff', ball.x, ball.y, { owner: g.owner, at: now });
        sfxNow('ballBounce', ball.x, ball.y, other, now);
        if (g.kicks >= g.turns) {
          react(a, 'note', now); react(b, b.pet.personality === 'sociable' ? 'love' : 'note', now, 300);
          return finish(enc, now, true);
        }
        g.kicker = other; g.stage = 'ready'; g.at = now + 700;
        faceToward(other, ball.x);
      }
    }

    function accept(enc, now) {
      const { a, b } = enc;
      stats.invites.accepted++;
      if (enc.kind === 'picnic') {
        // (v1.19.1) Van juntas a la manta: cada una a su lugar (los almohadones, frente a frente). Como el paseo, el
        // encuentro termina acá (cuenta como completo) y lo demás son dos visitas que se nombran (together).
        const plan = picnicPlan(a, b);
        if (plan) {
          const sb = state(b, now);
          sb.invitedBy = null; sb.encounter = enc; enc.phase = 'meet';
          react(b, 'love', now);
          finish(enc, now, true);
          startVisit(a, Object.assign(plan.pa, { together: b.pet.id }), now);
          startVisit(b, Object.assign(plan.pb, { together: a.pet.id }), now);
          stats.attractions.picnicPairs++;
          return;
        }
        enc.kind = 'company'; // la manta se llenó o no hay camino: se hacen compañía ahí mismo
      }
      if (enc.kind === 'ball') {
        const plan = gamePlan(a, b);
        if (plan) { react(b, 'note', now); return startGame(enc, now, plan); }
        enc.kind = 'play'; // la pelota ya no está libre o no hay tiro: juegan igual, sin ella
      }
      if (enc.kind === 'walk') {
        // B participa (su visita, si tenía, termina limpia en finish) y salen: A guía, B acompaña.
        const sb = state(b, now);
        sb.invitedBy = null; sb.encounter = enc; enc.phase = 'meet';
        react(b, 'note', now); // contenta de salir

        finish(enc, now, true);
        const path = nav.planWander(a.agent, { range: CONFIG.wander.range * 1.8, linkChance: 0.3, linkReach: CONFIG.wander.linkReach, random: rnd });
        if (path.length) {
          const sa = state(a, now);
          a.agent.path = path; a.walking = true; sa.mode = 'wander'; a.anim.play('walk');
          if (startFollow(b, a, now, span(CONFIG.social.walkMs))) stats.follows.together++;
        }
        return;
      }
      const sb = state(b, now);
      sb.invitedBy = null; sb.encounter = enc; // recién al aceptar participa (su visita termina limpia)
      settle(b, now, 0);
      sb.mode = 'social';
      enc.phase = 'meet';
      enc.until = now + span(CONFIG.social.meetMs[enc.kind]);
      face(a, b); face(b, a);
      const anim = KIND_ANIM[enc.kind], icon = KIND_ICON[enc.kind];
      const times = enc.kind === 'play' ? 2 : 1;
      react(b, icon, now, enc.kind === 'company' ? 1500 : 0);
      if (anim) { act(a, anim, times, now); enc.bActAt = now + 400; }
    }

    function stepEncounter(enc, now, dt) {
      const { a, b } = enc;
      if (!available(a) || !available(b)) {
        // (v1.14) En el juego de la pelota, si queda una, puede seguir jugando sola.
        const rest = enc.game ? [a, b].find(available) : null;
        finish(enc, now, false, 'unavailable');
        if (rest && rnd() < 0.6) { const plan = planVisit(rest, allViews, now, 'pelota'); if (plan) startVisit(rest, plan, now); }
        return;
      }
      if (enc.phase === 'game') return stepGame(enc, now, dt);
      if (enc.phase === 'approach') {
        if (now > enc.deadline) return finish(enc, now, false, 'timeout');
        // B no queda inmovilizada mientras A viene, pero si se movió sin caminar (la llevaron) se cancela.
        if (b.walking) enc.bWalked = true;
        else if (!enc.bWalked && Math.hypot(b.agent.x - enc.bPos.x, b.agent.y - enc.bPos.y) > 1) return finish(enc, now, false, 'moved');
        if (a.walking && a.agent.path.length) { move(a, dt); if (a.agent.path.length) return; }
        a.walking = false;
        if (Math.hypot(a.agent.x - enc.spot.x, a.agent.y - enc.spot.y) > 2) return finish(enc, now, false, 'lost');
        // Llegó: ¿B sigue disponible y donde estaba?
        const still = !b.walking && !b.acting;
        if (still && Math.hypot(b.agent.x - enc.bPos.x, b.agent.y - enc.bPos.y) <= 3) {
          enc.phase = 'invite';
          enc.respondAt = now + CONFIG.social.inviteMs;
          a.anim.play(idleName(a));
          face(a, b); face(b, a);
          react(a, KIND_ICON[enc.kind], now);
          stats.invites.sent++;
          stats.invites.byKind[enc.kind] = (stats.invites.byKind[enc.kind] || 0) + 1;
          return;
        }
        const near = Math.hypot(a.agent.x - b.agent.x, a.agent.y - b.agent.y) <= CONFIG.social.retargetReach;
        // B salió a caminar pero está cerca: A la espera un momento mirándola (sin seguirla) a ver si para.
        if (b.walking && near && enc.retargets < 1) {
          if (enc.waitUntil == null) { enc.waitUntil = now + CONFIG.social.waitMs; a.anim.play(idleName(a)); }
          face(a, b);
          if (now < enc.waitUntil) return;
          return finish(enc, now, false, 'moved');
        }
        // Se corrió un poco y está quieta: A se reubica una vez.
        if (still && enc.retargets < 1 && near) {
          const spot = meetSpot(a, b), path = spot && route(a.agent, spot);
          if (path) {
            enc.retargets++; stats.invites.retargets++; enc.waitUntil = null;
            enc.spot = spot; enc.bPos = { x: b.agent.x, y: b.agent.y }; enc.bWalked = false;
            enc.deadline = now + (segLen(path, a.agent) / CONFIG.speed) * 1000 * 1.4 + CONFIG.social.approachExtraMs;
            a.agent.path = path; a.walking = true; a.anim.play('walk');
            return;
          }
        }
        return finish(enc, now, false, 'moved');
      }
      if (enc.phase === 'invite') {
        if (b.walking || b.acting) return finish(enc, now, false, 'moved');
        if (now < enc.respondAt) return;
        const yes = enc.answer ? enc.answer === 'accept' : rnd() < acceptChance(a, b, enc.kind, now);
        if (yes) return accept(enc, now);
        // (v1.14) Rechazó algo intenso (jugar, pasear, la pelota): a veces A propone, una sola vez, algo
        // tranquilo (saludo o compañía: lo que mejor les quede a las dos). B ya dijo que no con sus puntos.
        if (!enc.answer && !enc.softened && ['play', 'walk', 'ball'].includes(enc.kind) && rnd() < CONFIG.social.softenChance) {
          enc.softened = true;
          enc.kind = Math.sqrt(kindPref(a, 'company', now) * kindPref(b, 'company', now)) > Math.sqrt(kindPref(a, 'greet', now) * kindPref(b, 'greet', now)) ? 'company' : 'greet';
          enc.respondAt = now + CONFIG.social.inviteMs + 700;
          react(b, 'dots', now);
          react(a, KIND_ICON[enc.kind], now, 700);
          stats.invites.softened = (stats.invites.softened || 0) + 1;
          stats.invites.byKind[enc.kind] = (stats.invites.byKind[enc.kind] || 0) + 1;
          return;
        }
        return reject(enc, now);
      }
      // meet: B reacciona un poco después que A, así se lee como respuesta.
      if (enc.bActAt && now >= enc.bActAt) { enc.bActAt = null; act(b, KIND_ANIM[enc.kind], enc.kind === 'play' ? 2 : 1, now); }
      const busy = a.acting || b.acting || enc.bActAt;
      if (now >= enc.until && !busy) return finish(enc, now, true);
      if (now >= enc.until + CONFIG.social.meetMaxExtraMs) return finish(enc, now, true);
    }

    // ---- Paseo acompañado (v1.13) ----
    // Acompaña un rato a otra que explora: camina hacia un punto a una distancia natural detrás de ella (o
    // a un costado) con las rutas de siempre, y recalcula como mucho cada replanMs y sólo si la otra se
    // movió. Si la alcanza, espera; si la otra se detiene, se queda a su lado. Termina al vencer su tiempo,
    // si la otra deja de estar disponible, si se aleja demasiado o si no encuentra camino. Sólo de a dos:
    // nadie sigue a una que ya sigue a otra ni a una que ya tiene acompañante (sin cadenas).
    const followerOf = (o, views, except) => views.find((x) => x !== except && x.behavior && x.behavior.follow && x.behavior.follow.target === o);
    function canFollow(v, o, views, now) {
      if (o === v || !available(o) || !o.walking) return false;
      const so = state(o, now);
      if (so.encounter || so.follow || followerOf(o, views, v)) return false;
      if (!(so.mode === 'wander' || (so.visit && so.visit.phase === 'go'))) return false;
      return segLen(o.agent.path, o.agent) >= CONFIG.follow.minLeft;
    }
    function startFollow(v, o, now, dur) {
      const st = state(v, now);
      if (!available(v) || !available(o) || state(o, now).follow) return false;
      st.mode = 'follow';
      st.lookAt = null;
      st.follow = { target: o, until: now + dur, replanAt: now, goal: null, misses: 0, stillSince: null };
      stats.follows.started++;
      return true;
    }
    function endFollow(v, now, reason) {
      const st = state(v, now);
      if (!st.follow) return;
      const o = st.follow.target;
      st.follow = null;
      stats.follows.ended[reason] = (stats.follows.ended[reason] || 0) + 1;
      settle(v, now);
      if (reason === 'arrived' && o) { faceToward(v, o.agent.x); react(v, v.pet.personality === 'jugueton' ? 'note' : 'love', now); }
    }
    // Punto a donde ir: detrás de la otra según hacia dónde camina, o a un costado; transitable y con el
    // paso libre desde ella.
    // Sin ruta (la otra está quieta), "detrás" es del lado de donde viene la que acompaña.
    function followGoal(o, v) {
      const O = o.agent, F = CONFIG.follow, nx = O.path[0];
      let dx = nx ? nx.x - O.x : 0, dy = nx ? nx.y - O.y : 0;
      if (!nx || Math.hypot(dx, dy) < 1) { dx = v ? O.x - v.agent.x : 1; dy = v ? O.y - v.agent.y : 0; }
      const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      for (const [bx, by] of [[-dx * F.behind, -dy * F.behind], [-dy * F.behind, dx * F.behind], [dy * F.behind, -dx * F.behind], [F.behind, 0], [-F.behind, 0]]) {
        const p = { x: O.x + bx, y: O.y + by, zone: O.zone };
        if (nav.walkable(p.x, p.y, p.zone) && nav.segmentClear(O.x, O.y, p.x, p.y, [O.zone])) return p;
      }
      // La otra va por una rampa (alrededor no hay suelo de su zona): hacia el próximo punto firme de su ruta.
      const q = O.path.find((w) => nav.walkable(w.x, w.y, w.zone));
      return q ? { x: q.x, y: q.y, zone: q.zone } : null;
    }
    // Una vez por update mientras sigue a otra. true: ya se ocupó de esta mascota en este update.
    // Cruzando una rampa (no está sobre el suelo de su zona) no se detiene, no termina ni recalcula: sigue el
    // tramo hasta pisar una zona (parar en medio de una rampa la dejaría fuera de lo transitable).
    function stepFollow(v, views, now) {
      const st = state(v, now), f = st.follow, o = f.target, F = CONFIG.follow;
      if (v.walking && v.agent.path.length && !nav.walkable(v.agent.x, v.agent.y, v.agent.zone)) return false;
      if (!views.includes(o) || !available(o) || state(o, now).encounter) { endFollow(v, now, 'target'); return true; }
      if (now > f.until) { endFollow(v, now, 'time'); return true; }
      const d = Math.hypot(o.agent.x - v.agent.x, o.agent.y - v.agent.y);
      if (d > F.lost) { endFollow(v, now, 'far'); return true; }
      if (!o.walking) {
        if (f.stillSince == null) f.stillSince = now;
        if (now - f.stillSince > F.waitMs && d < F.behind * 2.5) { endFollow(v, now, 'arrived'); return true; }
      } else f.stillSince = null;
      if (d < F.near && !(f.stepAside > now)) { // la alcanzó: espera sin encimarse
        // Muy encima (la otra le pasó por arriba y se quedó): se corre una vez a su lugar detrás o al costado.
        if (d < 12) {
          const g = followGoal(o, v), p = g && Math.hypot(g.x - v.agent.x, g.y - v.agent.y) > 6 && route(v.agent, g);
          if (p && p.length) { f.stepAside = now + 1500; v.agent.path = p; if (!v.walking) { v.walking = true; v.anim.play('walk'); } return false; }
        }
        if (v.walking) { v.agent.path = []; v.walking = false; v.anim.play(idleName(v)); }
        face(v, o);
        return true;
      }
      // Con una ruta que cruza a otra zona (va por una rampa), no recalcula hasta terminar el cruce: una
      // ruta nueva desde el medio de la rampa la haría bajar a buscar la entrada y volver a subir.
      const crossing = v.walking && v.agent.path.some((w) => w.zone !== v.agent.zone);
      if (now >= f.replanAt && !crossing) {
        f.replanAt = now + F.replanMs;
        const goal = followGoal(o, v);
        if (goal && (!v.walking || !f.goal || Math.hypot(goal.x - f.goal.x, goal.y - f.goal.y) > F.replanDist)) {
          const path = route(v.agent, goal);
          if (path && path.length) {
            f.goal = goal; f.misses = 0;
            v.agent.path = path;
            if (!v.walking) { v.walking = true; v.anim.play('walk'); }
          } else if (++f.misses >= 2) { endFollow(v, now, 'lost'); return true; }
        }
      }
      return false;
    }
    // ---- Saludo al pasar (v1.13) ----
    // Dos que caminan se cruzan cerca (misma zona): a veces se saludan con un ícono y, a veces, se frenan
    // un instante mirándose. Siguen sus rutas sin cambios. Cooldown por pareja y por mascota; no da
    // felicidad (es sólo visual). Se revisa cada checkMs, no en cada render.
    function passingGreetings(views, now) {
      if (now < nextGreetCheck) return;
      const G = CONFIG.greet;
      nextGreetCheck = now + G.checkMs;
      const movers = views.filter((v) => v.walking && available(v) && !state(v, now).encounter && !(state(v, now).pauseUntil > now));
      for (let i = 0; i < movers.length; i++) {
        for (let j = i + 1; j < movers.length; j++) {
          const a = movers[i], b = movers[j];
          if (a.agent.zone !== b.agent.zone || Math.hypot(a.agent.x - b.agent.x, a.agent.y - b.agent.y) > G.dist) continue;
          const key = pairKey(a, b), sa = state(a, now), sb = state(b, now);
          if (now - (greetAt.get(key) ?? -Infinity) < G.pairCooldownMs || now < (sa.greetReadyAt || 0) || now < (sb.greetReadyAt || 0)) continue;
          greetAt.set(key, now); // se cruzaron: no se vuelve a probar con esta pareja enseguida (salude o no)
          const p = Math.max(traitOf(a).greet || 0.4, traitOf(b).greet || 0.4) * temper(a, now).kinds.greet;
          if (rnd() >= p) continue;
          stats.greetings++;
          sa.greetReadyAt = sb.greetReadyAt = now + G.cooldownMs;
          react(a, a.pet.personality === 'jugueton' ? 'note' : 'love', now);
          react(b, b.pet.personality === 'jugueton' ? 'note' : 'love', now, 250);
          if (rnd() < G.pauseChance) {
            stats.greetPauses++;
            for (const v of [a, b]) {
              const st = state(v, now);
              st.pauseUntil = now + G.pauseMs;
              if (st.visit && st.visit.phase === 'go') st.visit.deadline += G.pauseMs; // la pausa no la hace llegar tarde
              v.anim.play(idleName(v));
            }
            face(a, b); face(b, a);
          }
        }
      }
    }

    // ---- Decisiones ----

    function decide(v, views, now) {
      const st = state(v, now), t = traitOf(v);
      stats.decisions++;
      endActivity(v, st);
      st.visit = null; // terminó su estadía (si estaba visitando un lugar)
      // (v1.14) Vio entrenar a otra: cuando el muñeco quede libre, a veces va a probar.
      if (st.tryToy) {
        if (now > st.tryToy.until) st.tryToy = null;
        else if (rnd() < (CONFIG.toys.training.tryChanceAfterWatch[v.pet.personality] ?? 0.4)) {
          const plan = planVisit(v, views, now, st.tryToy.id);
          if (plan) { st.tryToy = null; st.last = 'visit'; stats.toys.tries++; startVisit(v, plan, now); return; }
        }
      }
      // (v1.16) Una anomalía que ya notó: va a investigarla (o no esta vez; la próxima, más probable).
      if (anomaly && investigate(v, views, now)) return;
      const w = Object.assign({}, t.weights);
      // (v1.13) Temperamento: cómo está ahora mueve un poco cada peso (acotado, ver temper).
      const tm = temper(v, now);
      for (const k of Object.keys(w)) if (tm[k]) w[k] *= tm[k];
      // Descansar, expresarse, visitar o acompañar dos veces seguidas se ve repetido: baja su chance.
      if (['rest', 'express', 'visit', 'company', 'follow'].includes(st.last)) w[st.last] *= 0.3;
      if (now < st.socialReadyAt || views.length < 2) w.social = 0;
      // Reservada para una invitación (otra viene hacia ella): sigue con lo suyo, pero no busca a nadie y
      // tiende a quedarse cerca (sin congelarla: puede igual salir a pasear o irse a otro lugar).
      if (st.invitedBy || views.length < 2) w.social = w.company = w.follow = 0;
      if (st.invitedBy) { w.wander *= 0.6; w.visit *= 0.4; }
      if (!allPois().length) w.visit = 0;
      // (v1.20.1) Inquietud acotada: un rato largo libre sin nada que cuente sube visitar, buscar a otra y acompañar.
      const R = CONFIG.living.restless, k = Math.max(0, Math.min(1, ((st.quietMs || 0) - R.afterMs) / (R.fullMs - R.afterMs)));
      if (k > 0) for (const m of ['visit', 'social', 'follow']) w[m] *= 1 + (R.max - 1) * k;
      // Lo que necesita a otra o un lugar puede no poderse ahora (nadie libre cerca, ningún lugar alcanzable). (v1.20.1)
      // En vez de pasear o descansar sin más, se vuelve a sortear sin eso: gana otra cosa que sí se puede.
      let mode = null;
      for (let i = 0; i <= CONFIG.living.redraw && !mode; i++) {
        const pick = pickWeighted(Object.entries(w)) || 'wander';
        stats.modes[pick] = (stats.modes[pick] || 0) + 1;
        if (pick === 'social') {
          const found = findPartner(v, views, now);
          if (found) { st.last = 'social'; begin(v, found, now); return; }
        } else if (pick === 'follow') {
          const o = views.filter((x) => canFollow(v, x, views, now))
            .sort((p, q) => Math.hypot(p.agent.x - v.agent.x, p.agent.y - v.agent.y) - Math.hypot(q.agent.x - v.agent.x, q.agent.y - v.agent.y))
            .find((x) => { const r = route(v.agent, followGoal(x, v) || x.agent); return r && segLen(r, v.agent) <= CONFIG.follow.reach; });
          if (o && startFollow(v, o, now, span(CONFIG.follow.durMs))) { st.last = 'follow'; return; }
        } else if (pick === 'company') {
          const plan = planCompany(v, views, now);
          if (plan) { st.last = 'company'; stats.company.started++; startVisit(v, plan, now); return; }
        } else if (pick === 'visit') {
          const plan = planVisit(v, views, now);
          if (plan) { st.last = 'visit'; startVisit(v, plan, now); return; }
        } else { mode = pick; break; }
        stats.fallbacks[pick] = (stats.fallbacks[pick] || 0) + 1; // no se pudo: otra vez, sin eso
        w[pick] = 0;
      }
      mode = mode || 'wander'; // nada se pudo en todas las vueltas: pasea
      st.last = mode;
      if (mode === 'wander') {
        const path = nav.planWander(v.agent, {
          range: CONFIG.wander.range * t.range, linkChance: t.linkChance, linkReach: CONFIG.wander.linkReach, random: rnd
        });
        if (!path.length) { v.nextWalkAt = now + 1000; return; }
        v.agent.path = path;
        v.walking = true;
        st.mode = 'wander';
        v.anim.play('walk');
        return;
      }
      if (mode === 'rest') {
        settle(v, now, span(CONFIG.restMs) * t.restFactor);
        st.mode = 'rest';
        st.lookAt = null;
        react(v, 'dots', now);
        return;
      }
      if (mode === 'express') {
        const opts = t.express.filter(([what]) => what === 'look' || (v.usable && (v.usable.has(what) || v.usable.has('celebrate'))));
        const [what, icon] = pickWeighted(opts.map((o) => [o, o[2]])) || ['look', 'question'];
        settle(v, now);
        st.mode = 'express';
        react(v, icon, now);
        if (what === 'look' || !act(v, what, 1, now)) {
          if (facingOf(v)) { v.flip = !v.flip; st.lookAt = now + rand(900, 1600); }
        }
        return;
      }
      settle(v, now); // idle
    }

    // Avanza a todas las mascotas (una vez por render, con el `now` y `dt` del render).
    function update(views, now, dt) {
      allViews = views;
      clock = now;
      // (v1.18) El almohadón: ocupado mientras alguien está quieta encima (se hunde; al irse, agarrarlo o guardarlo, vuelve).
      const cushion = toyOf('mushroomCushion');
      if (cushion) cushion.occupied = views.some((o) => o.behavior && o.behavior.visit && o.behavior.visit.poi === TOY_POIS.mushroomCushion && o.behavior.visit.phase === 'stay');
      // (v1.14) Lo que se mueve solo (la pelota rodando) avanza con el mismo reloj; al detenerse se guarda.
      // (v1.18) También las burbujas (las juguetonas cerca las revientan) y las campanitas con el viento: la granja suena.
      if (toys.length && TOYS()) {
        const env = { pets: views.map((o) => ({ id: o.pet.id, x: o.agent.x, y: o.agent.y, playful: o.pet.personality === 'jugueton' && !o.held })), gust: opts.gust || null };
        for (const ev of TOYS().update(toys, now, env)) {
          if (ev.type === 'stopped') { toyMoved(ev.toy); continue; }
          if (ev.type === 'pop') stats.toys.pops++;
          if (ev.type === 'chime') stats.toys.chimes++;
          if (opts.onToyEvent) { try { opts.onToyEvent(ev); } catch { /* el sonido nunca corta el juego */ } }
        }
      }
      for (const v of views) {
        const st = state(v, now);
        // (v1.13) Recién despierta: el temperamento la deja un rato más tranquila.
        if (v.pet.sleeping) st.wasAsleep = true;
        else if (st.wasAsleep) { st.wasAsleep = false; st.wokeAt = now; }
        if (v.acting && now > v.actUntil) endAct(v);
        if (st.reaction && now >= st.reaction.until) st.reaction = null;
        // Las de un encuentro las avanza stepEncounter. (v1.13) B mientras A se acerca sólo está reservada
        // (invitedBy) y sigue con lo suyo.
        if (st.encounter) { st.quietMs = 0; continue; }
        if (!available(v)) {
          // (arrastre y celebrate ya pasaron por interrupt; acá llegan dormirse, enfermarse o morir)
          if (st.follow) endFollow(v, now, 'interrupted');
          if (v.walking || v.acting || st.visit) settle(v, now);
          st.mode = 'idle';
          continue;
        }
        // (v1.20.1) Inquietud: suma el tiempo libre sin nada que cuente; una estadía o acompañar a otra la vuelven a 0.
        // Descansar no suma (ni dormir, enferma o en brazos: ésas ni llegan acá).
        if ((st.visit && st.visit.phase === 'stay') || st.follow) st.quietMs = 0;
        else if (!st.visit && st.mode !== 'rest') st.quietMs = (st.quietMs || 0) + dt * 1000;
        if (st.zone !== v.agent.zone) { st.zone = v.agent.zone; st.zoneAt = now; }
        if (st.visit && st.visit.phase === 'stay') {
          if (st.visit.script) stepActivity(v, st.visit.script, now);
          if (st.visit.company) checkCompany(v, now, views); // (v1.13) la otra se fue: se va al rato
        }
        if (st.follow && stepFollow(v, views, now)) continue; // (v1.13) acompañando a otra
        if (v.walking) {
          // (v1.13) Pausa de un saludo al pasar: quieta un instante, con su ruta intacta.
          if (st.pauseUntil) { if (now < st.pauseUntil) continue; st.pauseUntil = null; v.anim.play('walk'); }
          move(v, dt);
          const go = st.visit && st.visit.phase === 'go' ? st.visit : null;
          if (go && now > go.deadline) { settle(v, now); continue; } // no llegó a tiempo: cancela
          if (!v.agent.path.length) {
            if (go && Math.hypot(v.agent.x - go.spot.x, v.agent.y - go.spot.y) <= 2) arrive(v, now);
            else if (st.visit && st.visit.phase === 'stay') { v.walking = false; v.anim.play(idleName(v)); } // (v1.7) alcanzó la pelota
            else if (st.follow) { v.walking = false; v.anim.play(idleName(v)); } // llegó detrás de la otra: espera
            else settle(v, now);
          }
          continue;
        }
        if (st.follow) continue; // acompañando: decide stepFollow, no decide()
        if (v.acting) continue;
        if (st.lookAt && now >= st.lookAt) { if (facingOf(v)) v.flip = !v.flip; st.lookAt = null; }
        if (now >= v.nextWalkAt) decide(v, views, now);
      }
      passingGreetings(views, now); // (v1.13)
      for (const enc of [...encounters]) stepEncounter(enc, now, dt);
    }

    // Corta lo que esté haciendo (arrastre, evolución, panel admin): cancela su encuentro y la
    // deja quieta. La otra del encuentro vuelve a su rutina.
    function interrupt(v, now) {
      const st = state(v, now);
      if (st.encounter) finish(st.encounter, now, false, 'interrupted');
      if (st.invitedBy) finish(st.invitedBy, now, false, 'interrupted'); // (v1.13) la que venía a invitarla sigue con lo suyo
      settle(v, now);
    }

    // La mascota ya no está en la granja (quitada desde el panel admin).
    function forget(v, now) {
      const st = v.behavior;
      if (st && st.encounter) finish(st.encounter, now, false, 'removed');
      if (st && st.invitedBy) finish(st.invitedBy, now, false, 'removed');
      if (st) endActivity(v, st);
      if (fx) fx.clear(v.pet.id);
    }

    // Al salir de la granja: nada queda a medias.
    function reset(views, now) {
      for (const enc of [...encounters]) finish(enc, now, false, 'reset');
      for (const v of views) { if (v.acting) endAct(v); if (v.behavior) endActivity(v, v.behavior); if (fx) fx.clear(v.pet.id); }
    }

    // Ícono de reacción visible ahora (o null).
    function reactionOf(v, now) {
      const r = v.behavior && v.behavior.reaction;
      return r && now >= r.start && now < r.until ? r : null;
    }

    // Panel admin / pruebas: que `a` busque ya a otra (o a `b`). Devuelve el encuentro o null.
    // (v1.13) answer: 'accept' (por defecto: lo pidió el jugador, la invitación se acepta) o 'reject'.
    function forceSocial(a, views, now, b, kind, answer) {
      if (!available(a) || state(a, now).encounter || state(a, now).invitedBy || a.walking || a.acting) return null;
      const pool = b ? [b] : views;
      const cands = pool.filter((x) => x !== a && available(x) && !state(x, now).encounter && !state(x, now).invitedBy && !x.walking && !x.acting);
      for (const c of cands.sort((p, q) => Math.hypot(p.agent.x - a.agent.x, p.agent.y - a.agent.y) - Math.hypot(q.agent.x - a.agent.x, q.agent.y - a.agent.y))) {
        const spot = meetSpot(a, c);
        const path = spot && route(a.agent, spot);
        if (path) return begin(a, { b: c, spot, path }, now, kind, answer || 'accept');
      }
      return null;
    }

    // (v1.13) Panel admin / pruebas: que `v` acompañe ya a `o` (que tiene que estar caminando) o vaya a
    // hacerle compañía (que tiene que estar tranquila). Devuelven true / el plan, o null.
    function forceFollow(v, views, now, o, dur) {
      if (!available(v) || state(v, now).encounter || !canFollow(v, o, views, now)) return null;
      settle(v, now);
      return startFollow(v, o, now, dur || span(CONFIG.follow.durMs)) || null;
    }
    function forceCompany(v, views, now, o) {
      if (!available(v) || state(v, now).encounter) return null;
      const plan = planCompany(v, views, now, o);
      if (!plan) return null;
      settle(v, now);
      stats.company.started++;
      startVisit(v, plan, now);
      return plan;
    }

    // Panel admin / pruebas: que `v` vaya ya a un punto de interés (o al que elija). Ignora el
    // largo máximo del camino, no la validez de la ruta. variant (v1.7): 'splash' o 'watch' en el
    // lago. Devuelve el plan o null.
    function forceVisit(v, views, now, poiId, variant) {
      if (!available(v) || state(v, now).encounter) return null;
      settle(v, now);
      const plan = planVisit(v, views, now, poiId, Infinity);
      if (plan) { plan.variant = variant || null; plan.manual = true; startVisit(v, plan, now); } // (v1.7.1) la pidió el jugador
      return plan;
    }

    // ---- Props y microeventos (v1.8) ----

    // Las mantas de la sesión (world/farmProps.js) como un lugar más: 'manta', un punto por manta
    // (su punto de apoyo, el mismo objeto siempre: la ocupación se compara por identidad). Sin
    // mantas, el lugar no existe.
    const MAT_POI = { id: 'manta', name: 'Manta de descanso', zone: 'pradera', activity: 'mat', stayMs: [12000, 20000], spread: true, spots: [] };
    function setMats(m) {
      matList = m || [];
      MAT_POI.spots = matList.map((x) => x.slot);
      if (MAT_POI.spots.length) { MAT_POI.x = MAT_POI.spots[0].x; MAT_POI.y = MAT_POI.spots[0].y; }
      rebuildPois();
    }
    // (v1.17) Terminales digitales (world/worldTerminals.js): un lugar por terminal ya materializada, para mirarla.
    let terminalPois = [], gatePois = [];
    function setTerminals(list) { terminalPois = list || []; rebuildPois(); }
    // (v1.19) Salidas del lugar (las terminales y los senderos): { id: 'gate:…', gate: { kind, area | to }, spots… }. No
    // entran en las visitas al azar: sólo se va con forceGate (la granja decide el viaje).
    function setGates(list) { gatePois = (list || []).map((g) => Object.assign({}, g, { activity: 'gate', stayMs: [CONFIG.gate.stayMs, CONFIG.gate.stayMs] })); rebuildPois(); }
    function rebuildPois() { pois = basePois.concat(MAT_POI.spots.length ? [MAT_POI] : [], terminalPois, gatePois); }
    // Camina a una salida y sale (ver el guion 'gate'). manual: la pidió el jugador; home: va a casa (v1.19.2: las dos
    // eligen la velocidad, CONFIG.travelSpeed). Devuelve el plan, o null si no puede ahora o no hay camino (quien la
    // manda decide qué hacer).
    function forceGate(v, views, now, gateId, manual, home) {
      if (!available(v) || state(v, now).encounter || !gatePois.some((g) => g.id === gateId)) return null;
      const st = state(v, now);
      if (st.invitedBy) finish(st.invitedBy, now, false, 'interrupted');
      settle(v, now);
      const plan = planVisit(v, views, now, gateId, Infinity);
      if (plan) {
        const T = CONFIG.travelSpeed;
        plan.manual = !!manual;
        plan.speedMul = manual ? (home ? T.manualHome : T.manual) : T.auto;
        startVisit(v, plan, now);
      }
      return plan;
    }

    // ---- Juguetes (v1.14) ----
    // Cada juguete de la granja (world/farmToys.js) es un lugar más, con sus puntos de uso calculados desde
    // su posición de ahora: la pelota, uno a cada lado desde donde hay un tiro posible; el muñeco, a la
    // distancia que pide la etapa de la mascota; el peluche y el molinillo, a los costados. La pelota y el
    // muñeco los usa una sola mascota a la vez (single). La canasta es decoración (no es un lugar).
    let toys = [], matList = [];
    let clock = 0; // (v1.18) la hora del último update (la pausa del xilófono)
    const TOYS = () => window.FarmToys;
    const toyOf = (kind) => toys.find((t) => t.kind === kind) || null;
    // (v1.16) La anomalía en espera cuenta como un juguete más para la pelota (no rueda ni para encima).
    const toyCtx = (extra) => Object.assign({ nav, map: nav.map, mats: matList, toys: anomaly ? toys.concat([{ kind: anomaly.kind, x: anomaly.x, y: anomaly.y, anomaly: true }]) : toys, zone: 'pradera' }, extra);
    // Un lugar por juguete; x, y y los puntos salen del juguete en cada consulta (Object.assign copiaría los
    // getters como valores: se definen aparte).
    function toyPoi(kind, def) {
      const p = Object.assign({ zone: 'pradera', toy: kind, spotFor: (v, slot) => toySpotFor(kind, v, slot) }, def);
      Object.defineProperty(p, 'x', { get: () => { const t = toyOf(kind); return t ? t.x : 0; } });
      Object.defineProperty(p, 'y', { get: () => { const t = toyOf(kind); return t ? t.y : 0; } });
      Object.defineProperty(p, 'spots', { get: () => toySpots(kind) });
      return p;
    }
    const TOY_POIS = {
      ball: toyPoi('ball', { id: 'pelota', name: 'Pelota', activity: 'ball', stayMs: [12000, 20000], single: true }),
      plush: toyPoi('plush', { id: 'peluche', name: 'Peluche', activity: 'plush', stayMs: [9000, 16000] }),
      pinwheel: toyPoi('pinwheel', { id: 'molinillo', name: 'Molinillo', activity: 'pinwheel', stayMs: [7000, 12000] }),
      basket: toyPoi('basket', { id: 'canasta', name: 'Canasta', activity: 'basket', stayMs: [7000, 12000] }), // (v1.15)
      dummy: toyPoi('dummy', { id: 'muneco', name: 'Muñeco de entrenamiento', activity: 'training', stayMs: [10000, 16000], single: true }),
      // (v1.18) Los juguetes del Bosque de Datos (los adornos no tienen lugar: nadie los usa). El xilófono, en su pausa,
      // no se elige (ready).
      rubberDuck: toyPoi('rubberDuck', { id: 'patito', name: 'Pato de goma', activity: 'duck', stayMs: [7000, 11000] }),
      bubbleMachine: toyPoi('bubbleMachine', { id: 'burbujas', name: 'Máquina de burbujas', activity: 'bubbles', stayMs: [8000, 12000], single: true }),
      xylophone: toyPoi('xylophone', { id: 'xilofono', name: 'Xilófono', activity: 'xylophone', stayMs: [7000, 10000], single: true,
        ready: () => { const t = toyOf('xylophone'); return !t || !(t.readyAt > clock); } }),
      mushroomCushion: toyPoi('mushroomCushion', { id: 'almohadon', name: 'Almohadón hongo', activity: 'cushion', stayMs: [12000, 20000], single: true })
    };
    // La pelota está en un juego de a dos (encuentro 'ball').
    const ballInGame = () => [...encounters].some((e) => e.game);
    // Hacia dónde puede patear la pelota desde `dir` (-1 izquierda, 1 derecha): el primer largo con un tiro válido.
    // Prefiere un destino desde el que después haya otro tiro (para que la pelota no quede donde ya no se puede
    // jugar); si no hay ninguno así, el primero válido. extra.dy: sin el corrimiento al azar (para consultas).
    function ballTarget(ball, dir, lens, extra) {
      const dy = extra && extra.dy != null ? extra.dy : Math.round(rand(-4, 4));
      // (v1.20.1) extra.by: la que patea; la pelota no rueda junto a las demás que están quietas (ver FarmToys.rollClear).
      const by = extra && extra.by, ctx = toyCtx(by ? { avoid: allViews.filter((o) => o !== by && !o.walking).map((o) => o.agent) } : undefined);
      const valid = lens.map((len) => ({ x: Math.round(ball.x + dir * len), y: Math.round(ball.y + dy) })).filter((to) => TOYS().rollClear(ball, to, ctx));
      if (!valid.length || (extra && extra.any)) return valid[0] || null;
      const others = toys.filter((t) => t !== ball), C = CONFIG.toys.ball, all = C.roll.concat(C.pushRoll);
      const playable = (to) => [1, -1].some((d) => nav.walkable(to.x - d * C.behind, to.y + 1, 'pradera')
        && all.some((len) => TOYS().rollClear(Object.assign({}, ball, to), { x: Math.round(to.x + d * len), y: to.y }, toyCtx({ toys: others }))));
      return valid.find(playable) || valid[0];
    }
    const spotCache = {};
    function toySpots(kind) {
      const t = toyOf(kind);
      if (!t || !TOYS() || t.moving || t.back || t.roll || t.appear) return []; // (v1.16) materializándose: todavía no
      const key = `${t.x},${t.y},${matList.length},${toys.map((o) => o.x + ':' + o.y).join(',')}`;
      if (spotCache[kind] && spotCache[kind].key === key) return spotCache[kind].spots;
      let spots;
      if (kind === 'ball') {
        const B = CONFIG.toys.ball;
        // A cada lado: con tiro (dir) si desde ahí se puede patear; si no, para mirarla (dir 0). Una pelota que quedó
        // donde no hay tiro sigue siendo un lugar: se la puede ir a ver (y arrastrar a otro lado).
        spots = [1, -1].map((dir) => ({ x: t.x - dir * B.behind, y: t.y + 1, dir, toy: kind, exact: true }))
          .filter((s) => nav.walkable(s.x, s.y, 'pradera') && nav.segmentClear(s.x, s.y, t.x, t.y, ['pradera']))
          .map((s) => (ballTarget(t, s.dir, B.roll.concat(B.pushRoll), { dy: 0, any: true }) ? s : Object.assign(s, { dir: 0 })));
        // Si algún lado tiene tiro, sólo ése (nadie llega por el otro lado sólo para mirarla); si no, para mirarla.
        if (spots.some((s) => s.dir)) spots = spots.filter((s) => s.dir);
      } else {
        spots = TOYS().useSpots(kind, t).map((s, i) => ({ x: s.x, y: s.y, side: i ? 1 : -1, toy: kind, exact: true }))
          .filter((s) => nav.walkable(s.x, s.y, 'pradera') && nav.segmentClear(s.x, s.y, t.x, t.y, ['pradera']));
      }
      spotCache[kind] = { key, spots };
      return spots;
    }
    // El muñeco: se para a la distancia de su tamaño (etapa), del lado del punto elegido.
    function toySpotFor(kind, v, slot) {
      if (kind !== 'dummy' || !v.pet) return null;
      const t = toyOf('dummy'), reach = CONFIG.toys.training.reach[v.pet.stage] || 28;
      const p = { x: t.x + slot.side * reach, y: t.y + 1, zone: 'pradera' };
      return nav.walkable(p.x, p.y, p.zone) && nav.segmentClear(p.x, p.y, t.x, t.y, ['pradera']) ? p : null;
    }
    // Todos los lugares: los del mapa, las mantas y los juguetes que se pueden usar ahora.
    function allPois() {
      if (!toys.length || !TOYS()) return pois;
      return pois.concat(Object.values(TOY_POIS).filter((p) => toyOf(p.toy) && (!p.ready || p.ready()) && p.spots.length));
    }
    function setToys(list) { toys = list || []; for (const k of Object.keys(spotCache)) delete spotCache[k]; }
    // La pelota se movió sola (terminó de rodar): la granja guarda su lugar.
    function toyMoved(t) { if (opts.onToy) { try { opts.onToy(t); } catch { /* guardar nunca corta el juego */ } } }
    // El jugador agarra un juguete: lo que lo estaba usando (o iba hacia él) se corta y libera; la pelota
    // que rodaba queda donde iba (no se duplica ni desaparece). Devuelve cuántas se cortaron.
    function toyGrabbed(kind, views, now) {
      let n = 0;
      const poi = TOY_POIS[kind];
      for (const v of views) {
        const st = v.behavior;
        if (st && st.visit && st.visit.poi === poi) { interrupt(v, now); n++; }
      }
      for (const enc of [...encounters]) if (enc.game && kind === 'ball') { finish(enc, now, enc.game.kicks > 0, 'toy'); n++; }
      const t = toyOf(kind);
      if (t && TOYS().settleBall(t)) toyMoved(t);
      return n;
    }
    // ¿Alguna mascota está usando el juguete (o va hacia él)? (la granja no lo mueve sin cortarlo antes)
    const toyInUse = (kind, views) => views.some((o) => o.behavior && o.behavior.visit && o.behavior.visit.poi === TOY_POIS[kind]) || (kind === 'ball' && ballInGame());
    // ¿Alguna mascota va hacia ese punto o está en él? (la granja no quita una manta en uso)
    const slotInUse = (slot, views) => views.some((o) => o.behavior && o.behavior.visit && o.behavior.visit.slot === slot);
    // (v1.11) Ocupación física: alguien descansando encima (estadía en el punto) o dormido cerca. A
    // diferencia de slotInUse, no cuenta a quien sólo va hacia él (esa visita se corta al mover la cama).
    const physicallyOn = (slot, views) => views.some((o) => o.pet && (
      (o.behavior && o.behavior.visit && o.behavior.visit.phase === 'stay' && o.behavior.visit.slot === slot)
      || (o.pet.sleeping && Math.hypot(o.agent.x - slot.x, o.agent.y - slot.y) < CONFIG.visit.spotTaken)));

    // Un microevento ({ kind, x, y }) se nota: algunas de las que están libres y cerca reaccionan.
    // Libre = disponible, quieta, sin encuentro, sin visita y sin animación (no corta nada en curso).
    // Miran hacia el evento con un ícono, a veces se acercan unos pasos, y vuelven a lo suyo.
    // Devuelve cuántas reaccionaron.
    const WONDER_ICON = { wind: 'question', butterfly: 'love', fireflies: 'note' };
    function wonder(views, ev, now) {
      const W = CONFIG.wonder, dist = (v) => Math.hypot(v.agent.x - ev.x, v.agent.y - ev.y);
      wonderStats.notices++;
      const free = views.filter((v) => {
        const st = state(v, now);
        return available(v) && !st.encounter && !st.invitedBy && !st.visit && !v.walking && !v.acting && (st.mode === 'idle' || st.mode === 'rest' || st.mode === 'express')
          && now >= (st.wonderReadyAt || 0) && dist(v) <= W.reach;
      }).sort((p, q) => dist(p) - dist(q));
      let n = 0;
      const reacted = [];
      for (const v of free) {
        if (n >= W.max) break;
        if (rnd() >= W.chance * (traitOf(v).wonder || 1)) continue;
        const st = state(v, now), delay = n * 450;
        settle(v, now, span(W.watchMs) + delay);
        st.mode = 'express';
        st.lookAt = null;
        faceToward(v, ev.x);
        react(v, WONDER_ICON[ev.kind] || 'question', now, delay);
        st.wonderReadyAt = now + W.cooldownMs;
        n++;
        reacted.push(v);
        wonderStats.reactions++;
        // Acercarse unos pasos (en línea recta, por suelo libre), sin llegar encima.
        const d = dist(v);
        if (d > W.approachMin && rnd() < W.approach) {
          const k = Math.min(W.approachPx, d - W.approachMin + 8) / d;
          const p = { x: v.agent.x + (ev.x - v.agent.x) * k, y: v.agent.y + (ev.y - v.agent.y) * k * 0.6 };
          if (nav.walkable(p.x, p.y, v.agent.zone) && nav.segmentClear(v.agent.x, v.agent.y, p.x, p.y, [v.agent.zone])) {
            v.agent.path = [{ x: p.x, y: p.y, zone: v.agent.zone }];
            v.walking = true;
            st.mode = 'wander'; // al llegar queda quieta mirando (settle), como al final de un paseo
            v.anim.play('walk');
            wonderStats.approaches++;
          }
        }
      }
      // (v1.13) Curiosidad contagiosa: otra que no lo notó pero ve a la primera reaccionar puede acercarse.
      if (reacted.length) contagion(reacted[0], ev, views, now, reacted);
      return n;
    }

    // (v1.15) Un juguete que se suelta cerca de una mascota libre (CONFIG.drop) tiene tres resultados:
    //  · use: va a su lugar con el sistema de visitas (planVisit con el lugar del juguete, camino, puntos ocupados,
    //    cancelación si lo agarran o deja de estar) y ejecuta su actividad real; no duplica nada aquí.
    //  · react: reacción pasiva: mira hacia él con su ícono, sin ir hacia él (sólo se detiene si estaba quieta).
    //  · ignore: sigue con lo suyo; a veces un "..." y se da vuelta.
    // Si quiere usarlo pero no hay camino ni lugar libre, reacciona. Cooldown por mascota (también para las que
    // ignora) y tope de respuestas visibles (use + react) por evento. Devuelve cuántas hubo de cada una.
    const lastDropAt = {}; // por tipo de juguete

    // (v1.20.3) Cuándo se despertó por última vez cada atracción que se toca (el monumento), en este lugar.
    const lastWake = {};
    // (v1.20.3) El jugador la soltó junto al monumento (CONFIG.attraction.monumentDrop): va a tocarlo, con el sistema de
    // visitas de siempre (camino, punto libre, cancelación). Si nadie lo despertó hace rato, siempre; si no, a veces. En
    // su pausa, lo mira y sigue. Devuelve 'use', 'watch' o null (no había monumento cerca o no pudo).
    function petLanded(v, views, now) {
      const M = CONFIG.attraction.monumentDrop;
      if (!available(v) || state(v, now).encounter) return null;
      const poi = allPois().find((p) => p.activity === 'monument' && Math.hypot(p.x - v.agent.x, p.y - v.agent.y) <= M.reach);
      if (!poi) return null;
      if (!attractionReady(poi.attraction)) {
        faceToward(v, poi.x);
        react(v, 'question', now, span(M.reactDelayMs));
        return 'watch';
      }
      const fresh = !(now - (lastWake[poi.attraction] ?? -Infinity) < M.freshMs);
      if (rnd() >= (fresh ? M.freshUse : M.use)) return null;
      const plan = planVisit(v, views, now, poi.id, CONFIG.drop.useReach);
      if (!plan) return null;
      settle(v, now);
      startVisit(v, plan, now);
      stats.attractions.monumentDrops = (stats.attractions.monumentDrops || 0) + 1;
      return 'use';
    }
    const DROP_POI = { ball: 'pelota', plush: 'peluche', pinwheel: 'molinillo', dummy: 'muneco', basket: 'canasta',
      rubberDuck: 'patito', bubbleMachine: 'burbujas', xylophone: 'xilofono', mushroomCushion: 'almohadon' }; // (v1.18)
    function toyDropped(t, views, now) {
      const D = CONFIG.drop, dist = (v) => Math.hypot(v.agent.x - t.x, v.agent.y - t.y);
      const out = { use: 0, react: 0, ignore: 0 };
      if (!t || !TOYS()) return out;
      if (TOYS().categoryOf && TOYS().categoryOf(t.kind) === 'decor') return out; // (v1.18) un adorno: nadie reacciona
      stats.toys.drops++;
      const near = views.filter((v) => {
        const st = state(v, now);
        return available(v) && !v.acting && !st.encounter && !st.invitedBy && !st.visit && !st.follow && dist(v) <= D.reach
          && now >= (st.toyReadyAt || 0);
      }).sort((p, q) => dist(p) - dist(q));
      let shown = 0;
      const boosts = D.freshKinds.includes(t.kind);
      const last = lastDropAt[t.kind];
      const fresh = boosts && (last == null || now - last >= D.freshMs);
      if (boosts) lastDropAt[t.kind] = now;
      for (const v of near) {
        const st = state(v, now);
        st.toyReadyAt = now + D.cooldownMs;
        const tm = temper(v, now), row = (D.interest[t.kind] || {})[v.pet.personality] || [0, 0];
        let useP = row[0] * (t.kind === 'ball' ? tm.kinds.ball : tm.kinds.play);
        if (fresh && v === near[0]) useP = Math.max(useP, D.freshUse);
        const r = rnd();
        if (shown < D.max && r < useP) {
          const plan = planVisit(v, views, now, DROP_POI[t.kind], D.useReach);
          if (plan) {
            settle(v, now); // cambia su destino: lo que hacía (paseo, descanso) se corta
            plan.dropped = true; // (v1.19.1) al llegar a jugar, la granja le da vínculo (opts.onDropPlay)
            startVisit(v, plan, now);
            stats.toys.dropUse++; out.use++; shown++;
            continue;
          }
        }
        if (shown < D.max && r < useP + row[1]) {
          faceToward(v, t.x);
          const delay = span(D.reactDelayMs);
          if (!v.walking && rnd() < D.stopChance) { settle(v, now, span(D.watchMs) + delay); st.mode = 'express'; st.lookAt = null; }
          react(v, DROP_ICON[t.kind] || 'question', now, delay);
          stats.toys.dropReact++; out.react++; shown++;
          continue;
        }
        out.ignore++; stats.toys.dropIgnore++;
        if (rnd() < D.boredChance) {
          faceToward(v, t.x);
          if (facingOf(v)) v.flip = !v.flip; // se da vuelta, como quien no le interesa
          react(v, 'dots', now, span(D.reactDelayMs));
        }
      }
      return out;
    }

    // ---- Descubrimientos (v1.16) ----
    // La anomalía en espera (world/farmDiscovery.js) como un lugar propio: un punto a cada lado, donde hay
    // suelo, con el paso libre hasta ella. No entra en las visitas al azar: sólo se va a investigar (investigate).
    // anomaly: { id, kind, x, y, busy } o null (la pone la granja con setAnomaly). busy: ya se reconstruye.
    let anomaly = null;
    const MAIN_ZONE = (nav.map && nav.map.mainZone) || 'pradera'; // (v1.17) el suelo principal del lugar
    const ANOMALY_POI = { id: 'anomalia', name: 'Anomalía', zone: MAIN_ZONE, activity: 'anomaly', stayMs: CONFIG.discovery.stayMs, single: true, anomaly: true };
    Object.defineProperty(ANOMALY_POI, 'x', { get: () => (anomaly ? anomaly.x : 0) });
    Object.defineProperty(ANOMALY_POI, 'y', { get: () => (anomaly ? anomaly.y : 0) });
    Object.defineProperty(ANOMALY_POI, 'spots', { get: () => {
      if (!anomaly) return [];
      return [-1, 1].map((side) => ({ x: anomaly.x + side * 20, y: anomaly.y + 1, side, exact: true }))
        .filter((s) => nav.walkable(s.x, s.y, MAIN_ZONE) && nav.segmentClear(s.x, s.y, anomaly.x, anomaly.y, [MAIN_ZONE]));
    } });
    function setAnomaly(a) {
      const prev = anomaly;
      anomaly = a ? { id: a.id || `${a.kind}@${a.x},${a.y}`, kind: a.kind, x: a.x, y: a.y, busy: !!a.busy } : null;
      for (const k of Object.keys(spotCache)) delete spotCache[k]; // la pelota tiene otro obstáculo (o uno menos)
      return prev;
    }
    // ¿Ya la notó? La primera vez que la ve en espera, se anota cuándo la va a notar (según su rasgo y lo lejos).
    function noticed(v, now) {
      const st = state(v, now), D = CONFIG.discovery;
      if (st.anomalyId !== anomaly.id) {
        const d = Math.hypot(v.agent.x - anomaly.x, v.agent.y - anomaly.y);
        st.anomalyId = anomaly.id;
        st.anomalyAt = now + span(D.noticeMs[v.pet.personality] || [5000, 15000]) * (1 + d / D.farPx);
        st.anomalyTries = 0;
        st.anomalySeen = false;
      }
      if (now < st.anomalyAt) return false;
      if (!st.anomalySeen) { st.anomalySeen = true; stats.discovery.noticed++; }
      return true;
    }
    // Al decidir (libre, sin nada en curso): ir a investigarla. true si salió hacia ella.
    function investigate(v, views, now) {
      const st = state(v, now), D = CONFIG.discovery;
      if (anomaly.busy || !noticed(v, now)) return false;
      if (ANOMALY_POI.spots.every((sl) => spotTaken(sl, ANOMALY_POI, v, views))) return false; // otra ya va
      const p = Math.min(1, ((D.chance[v.pet.personality] ?? 0.6) + D.ramp * (st.anomalyTries || 0)) * temper(v, now).visit);
      if (rnd() >= p) { st.anomalyTries = (st.anomalyTries || 0) + 1; stats.discovery.declined++; return false; }
      const plan = planVisit(v, views, now, ANOMALY_POI.id);
      if (!plan) { st.anomalyTries = (st.anomalyTries || 0) + 1; return false; }
      st.last = 'visit';
      startVisit(v, plan, now);
      react(v, 'question', now, 150); // "¿y eso?"
      stats.discovery.investigations++;
      // A veces otra libre y cercana la acompaña (la sigue un rato, como en un paseo juntas).
      const others = views.filter((o) => o !== v && available(o) && !o.walking && !o.acting && Math.hypot(o.agent.x - v.agent.x, o.agent.y - v.agent.y) <= D.withReach)
        .filter((o) => { const so = state(o, now); return !so.encounter && !so.invitedBy && !so.visit && !so.follow && (so.mode === 'idle' || so.mode === 'rest' || so.mode === 'express'); });
      for (const o of others) {
        if (rnd() >= (D.with[o.pet.personality] ?? 0.3) || !canFollow(o, v, views, now)) continue;
        settle(o, now, 0);
        if (startFollow(o, v, now, segLen(v.agent.path, v.agent) / CONFIG.speed * 1000 + 4000)) { react(o, 'question', now, 500); stats.discovery.companions++; }
        break;
      }
      return true;
    }
    // Estadía en la anomalía: la mira, la toca, la reconstrucción empieza (la granja confirma: opts.onDiscover
    // devuelve cuánto dura, o 0 si ya no estaba), y cuando el juguete aparece reacciona contenta y a veces va a
    // usarlo. Si la cortan antes de commitMs, la anomalía queda donde estaba (nada se pierde).
    function anomalyScript(v, now, sc) {
      const D = CONFIG.discovery, A = CONFIG.activity.anticipateMs, p = v.pet.personality, a = anomaly;
      if (!a) return null;
      stats.discovery.arrived++;
      faceToward(v, a.x);
      const step = (ms, run) => sc.steps.push({ at: now + ms, run });
      step(A + 200, (t) => react(v, 'question', t));
      step(A + D.touchMs, (t) => { faceToward(v, a.x); act(v, 'pet', 1, t); });
      step(D.commitMs, (t) => {
        const ms = anomaly && anomaly.id === a.id && opts.onDiscover ? (() => { try { return opts.onDiscover(v, a, t) || 0; } catch (e) { console.warn('[petBehavior] onDiscover', e); return 0; } })() : 0;
        if (!ms) { stats.discovery.failed++; sc.steps.push({ at: t + 600, run: (u) => finale(v, sc, u) }); return; }
        stats.discovery.commits++;
        const at = t + ms * 0.7; // el juguete ya se ve: reacción
        sc.steps.push({ at, run: (u) => {
          faceToward(v, a.x);
          if (rnd() < (D.cheer[p] ?? 0.6)) act(v, 'celebrate', 1, u);
          react(v, D.icon[p] || 'note', u);
        } });
        sc.steps.push({ at: at + 2200, run: (u) => {
          if (rnd() >= D.useChance) { finale(v, sc, u); return; }
          const poi = TOY_POIS[a.kind], plan = poi && planVisit(v, allViews, u, poi.id, CONFIG.drop.useReach);
          if (plan) { stats.discovery.uses++; startVisit(v, plan, u); } else finale(v, sc, u);
        } });
        sc.steps.sort((x, y) => x.at - y.at);
      });
      sc.steps.sort((x, y) => x.at - y.at);
      sc.kind = 'anomaly';
      return sc;
    }

    // (v1.15) Canasta: se acerca, mira adentro (ícono de curiosidad) y, si hay algo, lo revuelve con el sonido de
    // hojas (a veces). El resto de las veces sólo mira. Sin animación propia: 'pet' si la especie la tiene.
    function basketScript(v, now, sc) {
      const b = toyOf('basket'), A = CONFIG.activity.anticipateMs;
      if (!b || !TOYS()) return null;
      faceToward(v, b.x);
      if (b.fill > 0 && rnd() < (CONFIG.toys.basket.stir[v.pet.personality] ?? 0.4)) {
        sc.steps.push({ at: now + A + 500, run: (t) => { faceToward(v, b.x); act(v, 'pet', 1, t); cue(sc, 'foliageRustle', t + 200, b.x, b.y); stats.toys.basketStirs++; } });
      }
      sc.steps.push({ at: now + A + 2400, run: (t) => finale(v, sc, t) });
      sc.steps.sort((x, y) => x.at - y.at);
      sc.kind = 'basket';
      stats.toys.basket++;
      return sc;
    }

    return { update, interrupt, forget, reset, reactionOf, forceSocial, forceVisit, planVisit, startVisit, route, setMats, setTerminals, slotInUse, physicallyOn, wonder, toyDropped, petLanded, encounters, stats, memory, canMeet,
      setGates, forceGate, gatePois: () => gatePois, // (v1.19)
      temper, chooseKind, acceptChance, forceFollow, forceCompany, contagion, calm, // (v1.13)
      setToys, toyGrabbed, toyInUse, allPois, ballTarget, toyPois: TOY_POIS, // (v1.14)
      setAnomaly, anomalyPoi: ANOMALY_POI, get anomaly() { return anomaly; } }; // (v1.16)
  }

  window.PetBehavior = { CONFIG, PERSONALITIES, createBrain, idleName, warmGrids };
})();
