// Idioma de la interfaz (v1.9): español o inglés, con el selector ES | EN de Ajustes.
//
// t('clave', { param }) devuelve el texto en el idioma actual ({param} se reemplaza); si falta en
// ese idioma usa el español, y si tampoco existe, la clave. El HTML marca sus textos con
// data-i18n (textContent), data-i18n-title (title) y data-i18n-aria (aria-label); apply() los
// rellena al arrancar y en cada cambio.
//
// El idioma es una preferencia de este navegador o de esta app, no de la partida: se guarda aparte
// (localStorage 'dwdsLang') y no viaja al exportar. Sin preferencia guardada, el del sistema:
// español si empieza con "es", si no inglés.
// Carga en node (pruebas) sin DOM: apply() no hace nada si no hay document.
(function () {
  const LANGS = ['es', 'en'];
  const KEY = 'dwdsLang';

  const STRINGS = {
    es: {
      'app.description': 'DigitaMagochi: hacé nacer, cuidá y hacé evolucionar Digimon en una granja viva en pixel art. Gratis, en tu navegador.',

      // Ajustes
      'set.title': 'Ajustes',
      'set.lang': 'Idioma',
      'set.langTitle': 'Idioma de los textos',
      'set.opacity': 'Opacidad',
      'float.open': 'Ventana flotante',
      'float.back': 'Volver a la pestaña',
      'float.titleDoc': 'Abre el juego en una ventanita que queda encima de las demás (se juega igual)',
      'float.titleVideo': 'Abre el juego en una ventanita de video encima de las demás (sólo para mirar)',
      'float.backTitle': 'Cierra la ventanita y vuelve a mostrar el juego acá',
      'float.playing': 'El juego está en la ventana flotante.',
      'set.world': 'Mundo',
      'set.worldSpeedTitle': 'Duración de un día del mundo (sólo luz y ambiente)',
      'set.speed1': '1× · día de 24 h',
      'set.speed4': '4× · día de 6 h',
      'set.speed12': '12× · día de 2 h',
      'set.speed72': '72× · día de 20 min',
      'set.light': 'Luz',
      'set.lightTitle': 'Automática sigue la hora del mundo; las demás sólo cambian lo que se ve',
      'set.light.auto': 'Automática',
      'set.light.dawn': 'Amanecer',
      'set.light.day': 'Día',
      'set.light.dusk': 'Atardecer',
      'set.light.night': 'Noche',
      'set.sound': 'Sonido',
      'set.soundTitle': 'Activar o silenciar todo el audio (conserva los volúmenes)',
      'set.master': 'General',
      'set.music': 'Música',
      'set.musicTitle': 'Música de fondo',
      'set.sfx': 'Efectos',
      'set.sfxTitle': 'Cuidados, elegir mascota, encuentros y evolución',
      'set.ambient': 'Ambiente',
      'set.ambientTitle': 'Cascadas: más fuerte con la cámara cerca',

      // Hora del mundo (Ajustes)
      'phase.dawn': 'amanecer',
      'phase.day': 'día',
      'phase.dusk': 'atardecer',
      'phase.night': 'noche',
      'world.manualLight': 'luz: {phase}',

      // Partida
      'save.title': 'Partida',
      'save.export': 'Exportar',
      'save.exportTitle': 'Descargar la partida como archivo JSON',
      'save.import': 'Importar',
      'save.importTitle': 'Cargar una partida desde un archivo JSON (la actual queda como respaldo)',
      'save.restore': 'Volver a la anterior',
      'save.restoreTitle': 'Volver a la partida que había antes de la última importación',
      'save.exported': 'Partida exportada.',
      'save.readError': 'No se pudo leer el archivo.',
      'save.confirmImport': '¿Cargar esta partida ({pets})? La actual queda como respaldo.',
      'save.imported': 'Partida importada. Recargando…',
      'save.confirmRestore': '¿Volver a la partida anterior ({pets})? La actual queda como respaldo.',
      'save.restored': 'Partida anterior restaurada. Recargando…',
      'save.err.empty': 'El archivo está vacío.',
      'save.err.tooBig': 'El archivo es demasiado grande para ser una partida.',
      'save.err.notJson': 'No es un archivo JSON válido.',
      'save.err.noSave': 'El archivo no contiene una partida.',
      'save.err.otherGame': 'No es una partida de DigitaMagochi.',
      'save.err.noVersion': 'La partida no indica su versión.',
      'save.err.newer': 'La partida es de una versión más nueva del juego.',
      'save.err.noPetsInFile': 'El archivo no contiene mascotas.',
      'save.err.noPets': 'La partida no tiene mascotas.',
      'save.err.tooMany': 'La partida tiene más de {max} mascotas.',
      'save.err.badPet': 'La mascota {n} no es válida.',
      'save.err.noSpecies': 'La mascota {n} no tiene especie.',
      'save.err.badValue': 'La mascota {n} tiene un valor inválido ({key}).',
      'save.err.unreadable': 'La partida tiene datos que no se pueden leer.',
      'save.err.storage': 'No se pudo guardar la partida importada (¿almacenamiento lleno o bloqueado?).',
      'save.err.noBackup': 'No hay respaldo.',
      'save.err.restore': 'No se pudo restaurar el respaldo.',

      // Acerca de y pie de la web
      'about.disclaimer': 'DigiTamaGochi es un proyecto fan no oficial y gratuito, desarrollado por Kumoware. Digimon y sus personajes pertenecen a sus respectivos dueños. Este proyecto no está afiliado a Bandai ni a Toei Animation, ni cuenta con su respaldo.',
      'about.support': 'Apoyar al desarrollador es totalmente opcional y no desbloquea contenido ni beneficios en el juego.',
      'about.audio': 'Música: Juhani Junkala (CC0). Efectos de sonido: Kenney (CC0) y originales. Ver assets/audio/CREDITS.md.',
      'about.developedBy': 'Desarrollado por {dev} ☁',
      'link.instagram': 'Instagram',
      'link.kofi': 'Ko-fi',
      'link.feedback': 'Comentarios',
      'link.kofiFooter': 'Apóyame en Ko-fi',

      // Granja
      'farm.followAuto': 'Cámara automática: mirando lo que pasa (tocá cualquier cosa para tomar el control)',
      'farm.followOff': 'Seguir a la mascota elegida',
      'farm.followMany': 'Siguiendo a la mascota elegida (click: la siguiente; arrastrá el fondo para mirar)',
      'farm.followOne': 'Siguiendo a la mascota (arrastrá el fondo para mirar)',
      'farm.following': 'Siguiendo a {name}',
      // (v1.19) Free Spirits: dónde está cada una (al elegirla) y las excursiones por su cuenta.
      'farm.followingAt': 'Siguiendo a {name} · {where}',
      'farm.where.home': 'en la DigiFarm',
      'farm.where.frontier_farm': 'en la Granja Pradera', // (v1.20)
      'farm.where.data_forest': 'en el Bosque de Datos (claro)',
      'farm.where.data_forest_river': 'en el Bosque de Datos (ribera)',
      'farm.trip.left': '{name} salió a explorar',
      'farm.trip.visit': '{name} fue de visita a la {area}', // (v1.20)
      'detail.where': 'Dónde está',
      'farm.full': 'La granja ya tiene {max} Digimon',
      // (v1.20) A Second Home: la Granja Pradera, mirar otra granja y mudarse.
      'farm.fullHere': 'La {area} ya tiene sus {max} residentes',
      'farm.addHere': 'Agregar un Digimon a la {area} (nace de un huevo)',
      'farm.view.go': 'Mirar la {area}',
      'farm.view.at': 'Mirando la {area}',
      'farm.move.title': 'Cambiar de granja',
      'farm.move.btn': 'Cambiar de granja a la elegida',
      'farm.move.text': '{name} vive en la {from}. ¿Se muda a la {to}?',
      'farm.move.room': 'Lugar en la {to}: {n} de {max}',
      'farm.move.full': 'La {to} no tiene lugar',
      'farm.move.locked': 'Todavía no hay otra granja',
      'farm.move.confirm': 'Mudarse',
      'farm.move.done': '{name} ahora vive en la {to}',
      'farm.move.why.dead': 'Ya no está',
      'farm.add': 'Agregar un Digimon (nace de un huevo)',
      'farm.max': 'Máximo {max} Digimon',
      'farm.newborn': '¡Nació un nuevo Digimon!',
      // (v1.16) Descubrimientos y canasta de juguetes
      'farm.discovered': '¡{name} descubrió {toy}!',
      'farm.discoveredStored': '¡{name} descubrió {toy}! Quedó en la canasta',
      'farm.forest.found': '¡{name} encontró {toy}! Se guardó en tu canasta',
      'farm.forest.thing': 'algo',
      'farm.toy.ball': 'Pelota',
      'farm.toy.plush': 'Peluche',
      'farm.toy.pinwheel': 'Molinillo',
      'farm.toy.dummy': 'Muñeco de entrenamiento',
      'farm.toyA.ball': 'una pelota',
      'farm.toyA.plush': 'un peluche',
      'farm.toyA.pinwheel': 'un molinillo',
      'farm.toyA.dummy': 'un muñeco de entrenamiento',
      'farm.toy.rubberDuck': 'Pato de goma',
      'farm.toy.bubbleMachine': 'Máquina de burbujas',
      'farm.toy.xylophone': 'Xilófono',
      'farm.toy.mushroomCushion': 'Almohadón hongo',
      'farm.toy.wildMushrooms': 'Hongos silvestres',
      'farm.toy.dataCrystals': 'Cristales de datos',
      'farm.toy.forestLantern': 'Farol del bosque',
      'farm.toy.windChimes': 'Campanitas de viento',
      'farm.toyA.rubberDuck': 'un pato de goma',
      'farm.toyA.bubbleMachine': 'una máquina de burbujas',
      'farm.toyA.xylophone': 'un xilófono',
      'farm.toyA.mushroomCushion': 'un almohadón hongo',
      'farm.toyA.wildMushrooms': 'unos hongos silvestres',
      'farm.toyA.dataCrystals': 'unos cristales de datos',
      'farm.toyA.forestLantern': 'un farol del bosque',
      'farm.toyA.windChimes': 'unas campanitas de viento',
      'farm.basket.tab.play': 'Juguetes',
      'farm.basket.tab.decor': 'Adornos',
      'farm.basket.title': 'Canasta de juguetes',
      'farm.basket.count': '{n} / {total} descubiertos',
      'farm.basket.close': 'Cerrar',
      'farm.basket.unknown': 'Objeto desconocido',
      'farm.basket.placed': 'En la granja',
      'farm.basket.placedHere': 'En esta granja', // (v1.20)
      'farm.basket.placedElsewhere': 'En la {area}',
      'farm.basket.stored': 'En la canasta',
      'farm.basket.undiscovered': 'Sin descubrir',
      'farm.basket.store': 'Guardar',
      'farm.basket.place': 'Sacar',
      'farm.basket.storeAll': 'Guardar todo',
      'farm.basket.placeAll': 'Sacar todo',
      'farm.basket.noRoom': 'No hay lugar cerca de la canasta',
      'farm.basket.hint': 'También podés soltar un juguete sobre la canasta para guardarlo.',
      'farm.basket.hintEmpty': 'Tus Digimon van a ir encontrando cosas en la granja.',
      // (v1.17) Terminales digitales y viajes
      'farm.terminal.appeared': '¡Apareció una terminal hacia el {area}!',
      'farm.terminal.appearedLocked': 'Apareció una terminal misteriosa… su destino todavía no está listo',
      'farm.travel.area.data_forest': 'Bosque de Datos',
      'farm.travel.area.frontier_farm': 'Granja Pradera',
      'farm.travel.area.home': 'DigiFarm', // (v1.20)
      'farm.travel.area.special': 'Destino especial',
      'farm.travel.home': 'Volver a casa',
      'farm.travel.close': 'Cerrar',
      'farm.travel.cancel': 'Cancelar',
      'farm.travel.available': 'Disponible',
      'farm.travel.notYet': 'Todavía no disponible',
      'farm.travel.notYetText': 'La terminal está activa, pero su destino no se puede alcanzar en esta versión.',
      'farm.travel.who': '¿Quién viaja?',
      'farm.travel.why.missing': 'No está',
      'farm.travel.why.dead': 'Ya no está',
      'farm.travel.why.egg': 'Todavía es un huevo',
      'farm.travel.why.sleeping': 'Está durmiendo',
      'farm.travel.why.away': 'Está de visita', // (v1.19)
      'farm.travel.why.elsewhere': 'Está en otro lugar', // (v1.20)
      'farm.travel.arrivedFarm': '{name} llegó de visita a la {area}',
      'farm.travel.goHome': 'Volver a casa',
      'farm.travel.homeHere': 'Vive acá: vuelve a casa',
      'farm.travel.whoBack': '¿Quién vuelve?',
      'farm.travel.go': 'Viajar',
      'farm.travel.arrived': '{name} llegó al {area}',
      'farm.travel.returnState': 'Terminal de vuelta',
      'farm.travel.returnText': '{name} vuelve a la {area}.',
      'farm.travel.return': 'Volver',
      'farm.travel.returnHome': 'Volver a casa',
      'farm.trail.go.clearing': 'Ir al claro',
      'farm.trail.go.riverside': 'Ir a la ribera',
      'farm.trail.arrived.clearing': '{name} llegó al claro',
      'farm.trail.arrived.riverside': '{name} llegó a la ribera',
      'farm.travel.back': '{name} volvió a casa',

      // Detalle
      'stat.hunger': 'Comida',
      'stat.happiness': 'Felicidad',
      'stat.energy': 'Energía',
      'stat.hygiene': 'Higiene',
      'btn.feed': 'Comer',
      'btn.play': 'Jugar',
      'btn.sleep': 'Dormir',
      'btn.wake': 'Despertar',
      'btn.clean': 'Limpiar',
      'btn.medicine': 'Medicina',
      'btn.pet': 'Acariciar',
      'btn.restartTitle': 'Empezar de nuevo',
      'btn.restart': 'Nueva partida',
      'detail.generation': 'Generación {n}',

      // Jogress Evolution (v1.10): WarGreymon + MetalGarurumon → Omnimon (ver core/jogress.js)
      'jogress.button': 'Jogress Evolution — Omnimon',
      'jogress.title': 'Jogress Evolution — Omnimon',
      'jogress.body': 'Las vidas digitales de WarGreymon y MetalGarurumon se van a unir en un único Digimon nuevo: Omnimon.\n\nAmbos dejarán de existir como individuos separados. Su vínculo va a seguir vivo en Omnimon.\n\nEsta evolución es permanente. Cuando Omnimon complete su ciclo de vida, dejará un solo DigiEgg.\n\nTu granja va a tener un Digimon menos después de la fusión.\n\n¿Querés continuar?',
      'jogress.pick': 'Elegí con cuál fusionarlo',
      'jogress.friendMax': 'Amistad máxima',
      'jogress.countBefore': 'Antes: {n} Digimon',
      'jogress.countAfter': 'Después: {n} Digimon',
      'jogress.cancel': 'Cancelar',
      'jogress.begin': 'Comenzar Jogress Evolution',
      'jogress.unlocked': 'Un vínculo digital poderoso despertó. ¡WarGreymon y MetalGarurumon ya pueden hacer Jogress Evolution!',
      'jogress.intro': 'Dos corazones. Un alma digital.',
      'jogress.done': '¡{a} y {b} se convirtieron en Omnimon!',
      'jogress.fail.state': 'Ahora mismo no pueden fusionarse. No cambió nada.',
      'jogress.fail.friendship': 'La amistad ya no está al máximo. No cambió nada.',
      'jogress.fail.missing': 'Ya no están los dos. No cambió nada.',
      'jogress.fail.save': 'No se pudo guardar. No cambió nada.',
      'jogress.fail.busy': 'Una fusión ya está en curso.',
      'jogress.fail.default': 'No se pudo completar la Jogress. No cambió nada.',
      // Despertar (v1.15): Sakuyamon con amistad máxima → Sakuyamon Modo Miko (ver core/jogress.js)
      'miko.button': 'Despertar — Modo Miko',
      'miko.title': 'Despertar — Sakuyamon Modo Miko',
      'miko.body': 'Tu amistad con Sakuyamon llegó al máximo. Ese vínculo puede despertar su forma sagrada: Sakuyamon Modo Miko.\n\nSigue siendo el mismo Digimon: conserva su amistad, su generación y todo lo que vivieron juntos.\n\nEste cambio es permanente.\n\n¿Querés continuar?',
      'miko.begin': 'Despertar',
      'miko.unlocked': 'La amistad con Sakuyamon llegó al máximo. ¡Ya puede despertar el Modo Miko!',
      'miko.intro': 'Un vínculo puro. Un poder sagrado.',
      'miko.done': '¡{a} despertó el Modo Miko!',
      'miko.fail.state': 'Ahora mismo no puede despertar. No cambió nada.',
      'detail.bondLevel': 'Nv.{n}',
      'detail.bondTitle': 'Vínculo: {n} puntos. Sube cuidándolo; responder un llamado a tiempo da extra.',
      'detail.evoFinal': 'etapa final',
      'detail.evoLocked': 'bloqueada',
      'detail.evoSoon': '¡pronto!',
      'detail.evoFinalTitle': 'Ya no evoluciona',
      'detail.evoTitle': 'Evoluciona por edad. Cuántos errores de cuidado tenga en esta etapa decide en qué.',

      // Rasgos de personalidad
      'trait.curioso': 'Curioso',
      'trait.curioso.hint': 'explora la granja más que las demás',
      'trait.sociable': 'Sociable',
      'trait.sociable.hint': 'busca a las demás más seguido',
      'trait.tranquilo': 'Tranquilo',
      'trait.tranquilo.hint': 'descansa más y camina menos',
      'trait.jugueton': 'Juguetón',
      'trait.jugueton.hint': 'se entusiasma y juega más seguido',

      // Avisos de eventos
      'notice.died': 'Se fue…',
      'notice.hatched': '¡Nació {name}!',
      'notice.evolved': '¡Evolucionó a {name}!',
      'notice.bondUp': '¡Vínculo nivel {n}!',
      'notice.careMistake': 'Error de cuidado',
      'notice.sick': 'Se enfermó',
      'notice.call': 'Te está llamando',
      'notice.fellAsleep': 'Se quedó dormido',
      'notice.poop': 'Hizo popó',
      'notice.woke': '¡Se despertó!',

      // Respuestas a las acciones
      'act.sleeping': 'Está durmiendo',
      'act.full': 'Está lleno…',
      'act.yum': '¡Ñam!',
      'act.sick': 'Está enfermo',
      'act.tired': 'Está muy cansado, hazlo dormir',
      'act.fun': '¡Qué divertido!',
      'act.goodNight': 'Buenas noches',
      'act.goodMorning': '¡Buen día!',
      'act.clean': '¡Limpio!',
      'act.notSick': 'No está enfermo',
      'act.better': 'Se siente mejor',
      'act.gone': 'Ya no está…',
      'act.egg': 'Todavía no nació',
      'act.unknown': 'Acción desconocida: {name}',
      'act.onTime': '¡Llegaste a tiempo!',

      // Bandeja (Electron)
      'tray.toggle': 'Mostrar/Ocultar',
      'tray.clickThrough': 'Bloquear clics',
      'tray.pause': 'Pausar',
      'tray.resume': 'Continuar',
      'tray.quit': 'Salir'
    },

    en: {
      'app.description': 'DigitaMagochi: hatch, raise and evolve Digimon in a living pixel-art farm. Free, in your browser.',

      'set.title': 'Settings',
      'set.lang': 'Language',
      'set.langTitle': 'Text language',
      'set.opacity': 'Opacity',
      'float.open': 'Floating window',
      'float.back': 'Back to the tab',
      'float.titleDoc': 'Opens the game in a small window that stays on top of the others (fully playable)',
      'float.titleVideo': 'Opens the game in a small video window on top of the others (watch only)',
      'float.backTitle': 'Closes the small window and shows the game here again',
      'float.playing': 'The game is in the floating window.',
      'set.world': 'World',
      'set.worldSpeedTitle': 'Length of a world day (light and ambience only)',
      'set.speed1': '1× · 24 h day',
      'set.speed4': '4× · 6 h day',
      'set.speed12': '12× · 2 h day',
      'set.speed72': '72× · 20 min day',
      'set.light': 'Light',
      'set.lightTitle': 'Auto follows the world clock; the others only change what you see',
      'set.light.auto': 'Auto',
      'set.light.dawn': 'Dawn',
      'set.light.day': 'Day',
      'set.light.dusk': 'Dusk',
      'set.light.night': 'Night',
      'set.sound': 'Sound',
      'set.soundTitle': 'Turn all audio on or off (keeps the volumes)',
      'set.master': 'Master',
      'set.music': 'Music',
      'set.musicTitle': 'Background music',
      'set.sfx': 'Effects',
      'set.sfxTitle': 'Care, picking a pet, encounters and evolution',
      'set.ambient': 'Ambience',
      'set.ambientTitle': 'Waterfalls: louder when the camera is close',

      'phase.dawn': 'dawn',
      'phase.day': 'day',
      'phase.dusk': 'dusk',
      'phase.night': 'night',
      'world.manualLight': 'light: {phase}',

      'save.title': 'Save',
      'save.export': 'Export',
      'save.exportTitle': 'Download your save as a JSON file',
      'save.import': 'Import',
      'save.importTitle': 'Load a save from a JSON file (the current one is kept as a backup)',
      'save.restore': 'Restore previous',
      'save.restoreTitle': 'Go back to the save you had before the last import',
      'save.exported': 'Save exported.',
      'save.readError': "Couldn't read the file.",
      'save.confirmImport': 'Load this save ({pets})? The current one is kept as a backup.',
      'save.imported': 'Save imported. Reloading…',
      'save.confirmRestore': 'Go back to the previous save ({pets})? The current one is kept as a backup.',
      'save.restored': 'Previous save restored. Reloading…',
      'save.err.empty': 'The file is empty.',
      'save.err.tooBig': 'The file is too big to be a save.',
      'save.err.notJson': "It isn't a valid JSON file.",
      'save.err.noSave': "The file doesn't contain a save.",
      'save.err.otherGame': "It isn't a DigitaMagochi save.",
      'save.err.noVersion': "The save doesn't say which version it is.",
      'save.err.newer': 'The save is from a newer version of the game.',
      'save.err.noPetsInFile': "The file doesn't contain any pets.",
      'save.err.noPets': 'The save has no pets.',
      'save.err.tooMany': 'The save has more than {max} pets.',
      'save.err.badPet': 'Pet {n} is not valid.',
      'save.err.noSpecies': 'Pet {n} has no species.',
      'save.err.badValue': 'Pet {n} has an invalid value ({key}).',
      'save.err.unreadable': 'The save has data that cannot be read.',
      'save.err.storage': "Couldn't store the imported save (is storage full or blocked?).",
      'save.err.noBackup': 'There is no backup.',
      'save.err.restore': "Couldn't restore the backup.",

      'about.disclaimer': 'DigiTamaGochi is an unofficial, free-to-play fan project developed by Kumoware. Digimon and its related characters belong to their respective rights holders. This project is not affiliated with or endorsed by Bandai or Toei Animation.',
      'about.support': 'Supporting the developer is entirely optional and does not unlock any game content or benefits.',
      'about.audio': 'Music: Juhani Junkala (CC0). Sound effects: Kenney (CC0) and original. See assets/audio/CREDITS.md.',
      'about.developedBy': 'Developed by {dev} ☁',
      'link.instagram': 'Instagram',
      'link.kofi': 'Ko-fi',
      'link.feedback': 'Feedback',
      'link.kofiFooter': 'Support me on Ko-fi',

      'farm.followAuto': 'Auto camera: watching what happens (touch anything to take control)',
      'farm.followOff': 'Follow the selected pet',
      'farm.followMany': 'Following the selected pet (click: next one; drag the background to look around)',
      'farm.followOne': 'Following the pet (drag the background to look around)',
      'farm.following': 'Following {name}',
      // (v1.19) Free Spirits
      'farm.followingAt': 'Following {name} · {where}',
      'farm.where.home': 'at the DigiFarm',
      'farm.where.frontier_farm': 'at the Meadow DigiFarm', // (v1.20)
      'farm.where.data_forest': 'in the Data Forest (Clearing)',
      'farm.where.data_forest_river': 'in the Data Forest (Riverside)',
      'farm.trip.left': '{name} went exploring',
      'farm.trip.visit': '{name} went to visit the {area}', // (v1.20)
      'detail.where': 'Where',
      'farm.full': 'The farm already has {max} Digimon',
      // (v1.20) A Second Home
      'farm.fullHere': 'The {area} already has its {max} residents',
      'farm.addHere': 'Add a Digimon to the {area} (hatches from an egg)',
      'farm.view.go': 'Look at the {area}',
      'farm.view.at': 'Looking at the {area}',
      'farm.move.title': 'Change home farm',
      'farm.move.btn': 'Move the selected Digimon to the other farm',
      'farm.move.text': '{name} lives at the {from}. Move to the {to}?',
      'farm.move.room': 'Room at the {to}: {n} of {max}',
      'farm.move.full': 'The {to} has no room',
      'farm.move.locked': 'There is no other farm yet',
      'farm.move.confirm': 'Move',
      'farm.move.done': '{name} now lives at the {to}',
      'farm.move.why.dead': 'No longer here',
      'farm.add': 'Add a Digimon (hatches from an egg)',
      'farm.max': 'Max {max} Digimon',
      'farm.newborn': 'A new Digimon hatched!',
      // (v1.16) Discoveries and toy basket
      'farm.discovered': '{name} discovered {toy}!',
      'farm.discoveredStored': '{name} discovered {toy}! It went into the basket',
      'farm.forest.found': '{name} found {toy}! It was added to your Toy Basket',
      'farm.forest.thing': 'something',
      'farm.toy.ball': 'Ball',
      'farm.toy.plush': 'Teddy bear',
      'farm.toy.pinwheel': 'Pinwheel',
      'farm.toy.dummy': 'Training dummy',
      'farm.toyA.ball': 'a Ball',
      'farm.toyA.plush': 'a Teddy Bear',
      'farm.toyA.pinwheel': 'a Pinwheel',
      'farm.toyA.dummy': 'a Training Dummy',
      'farm.toy.rubberDuck': 'Rubber duck',
      'farm.toy.bubbleMachine': 'Bubble machine',
      'farm.toy.xylophone': 'Xylophone',
      'farm.toy.mushroomCushion': 'Mushroom cushion',
      'farm.toy.wildMushrooms': 'Wild mushrooms',
      'farm.toy.dataCrystals': 'Data crystals',
      'farm.toy.forestLantern': 'Forest lantern',
      'farm.toy.windChimes': 'Wind chimes',
      'farm.toyA.rubberDuck': 'a Rubber Duck',
      'farm.toyA.bubbleMachine': 'a Bubble Machine',
      'farm.toyA.xylophone': 'a Xylophone',
      'farm.toyA.mushroomCushion': 'a Mushroom Cushion',
      'farm.toyA.wildMushrooms': 'some Wild Mushrooms',
      'farm.toyA.dataCrystals': 'some Data Crystals',
      'farm.toyA.forestLantern': 'a Forest Lantern',
      'farm.toyA.windChimes': 'some Wind Chimes',
      'farm.basket.tab.play': 'Toys',
      'farm.basket.tab.decor': 'Decorations',
      'farm.basket.title': 'Toy basket',
      'farm.basket.count': '{n} / {total} discovered',
      'farm.basket.close': 'Close',
      'farm.basket.unknown': 'Unknown object',
      'farm.basket.placed': 'In the farm',
      'farm.basket.placedHere': 'In this farm', // (v1.20)
      'farm.basket.placedElsewhere': 'At the {area}',
      'farm.basket.stored': 'In the basket',
      'farm.basket.undiscovered': 'Undiscovered',
      'farm.basket.store': 'Store',
      'farm.basket.place': 'Place',
      'farm.basket.storeAll': 'Store all',
      'farm.basket.placeAll': 'Place all',
      'farm.basket.noRoom': 'No room near the basket',
      'farm.basket.hint': 'You can also drop a toy onto the basket to store it.',
      'farm.basket.hintEmpty': 'Your Digimon will find things around the farm over time.',
      // (v1.17) Digital terminals and travel
      'farm.terminal.appeared': 'A terminal to the {area} appeared!',
      'farm.terminal.appearedLocked': 'A mysterious terminal appeared… its destination isn\'t ready yet',
      'farm.travel.area.data_forest': 'Data Forest',
      'farm.travel.area.frontier_farm': 'Meadow DigiFarm',
      'farm.travel.area.home': 'DigiFarm', // (v1.20)
      'farm.travel.area.special': 'Special destination',
      'farm.travel.home': 'Return home',
      'farm.travel.close': 'Close',
      'farm.travel.cancel': 'Cancel',
      'farm.travel.available': 'Available',
      'farm.travel.notYet': 'Not available yet',
      'farm.travel.notYetText': 'The terminal is active, but its destination can\'t be reached in this version.',
      'farm.travel.who': 'Who travels?',
      'farm.travel.why.missing': 'Not here',
      'farm.travel.why.dead': 'No longer here',
      'farm.travel.why.egg': 'Still an egg',
      'farm.travel.why.sleeping': 'Sleeping',
      'farm.travel.why.away': 'Away on a trip', // (v1.19)
      'farm.travel.why.elsewhere': 'Somewhere else', // (v1.20)
      'farm.travel.arrivedFarm': '{name} came to visit the {area}',
      'farm.travel.goHome': 'Go home',
      'farm.travel.homeHere': 'Lives there: goes home',
      'farm.travel.whoBack': 'Who goes back?',
      'farm.travel.go': 'Travel',
      'farm.travel.arrived': '{name} arrived at the {area}',
      'farm.travel.returnState': 'Return terminal',
      'farm.travel.returnText': '{name} goes back to the {area}.',
      'farm.travel.return': 'Return',
      'farm.travel.returnHome': 'Return home',
      'farm.trail.go.clearing': 'Go to the Clearing',
      'farm.trail.go.riverside': 'Go to the Riverside',
      'farm.trail.arrived.clearing': '{name} reached the Clearing',
      'farm.trail.arrived.riverside': '{name} reached the Riverside',
      'farm.travel.back': '{name} is back home',

      'stat.hunger': 'Food',
      'stat.happiness': 'Happiness',
      'stat.energy': 'Energy',
      'stat.hygiene': 'Hygiene',
      'btn.feed': 'Feed',
      'btn.play': 'Play',
      'btn.sleep': 'Sleep',
      'btn.wake': 'Wake up',
      'btn.clean': 'Clean',
      'btn.medicine': 'Medicine',
      'btn.pet': 'Pet',
      'btn.restartTitle': 'Start over',
      'btn.restart': 'New game',
      'detail.generation': 'Generation {n}',

      // Jogress Evolution (v1.10): WarGreymon + MetalGarurumon → Omnimon (ver core/jogress.js)
      'jogress.button': 'Jogress Evolution — Omnimon',
      'jogress.title': 'Jogress Evolution — Omnimon',
      'jogress.body': "WarGreymon and MetalGarurumon's digital lives will merge into a single new Digimon: Omnimon.\n\nBoth Digimon will cease to exist as separate individuals. Their bond will live on through Omnimon.\n\nThis evolution is permanent. When Omnimon completes its life cycle, it will leave behind only one DigiEgg.\n\nYour farm will have one fewer Digimon after the fusion.\n\nDo you wish to continue?",
      'jogress.pick': 'Choose which one to fuse with',
      'jogress.friendMax': 'Max friendship',
      'jogress.countBefore': 'Before: {n} Digimon',
      'jogress.countAfter': 'After: {n} Digimon',
      'jogress.cancel': 'Cancel',
      'jogress.begin': 'Begin Jogress Evolution',
      'jogress.unlocked': 'A powerful digital bond has awakened. WarGreymon and MetalGarurumon can now undergo Jogress Evolution!',
      'jogress.intro': 'Two hearts. One digital soul.',
      'jogress.done': '{a} and {b} have become Omnimon!',
      'jogress.fail.state': 'They cannot fuse right now. Nothing changed.',
      'jogress.fail.friendship': 'Friendship is no longer at its maximum. Nothing changed.',
      'jogress.fail.missing': 'They are no longer both here. Nothing changed.',
      'jogress.fail.save': 'The farm could not be saved. Nothing changed.',
      'jogress.fail.busy': 'A fusion is already in progress.',
      'jogress.fail.default': 'The Jogress could not be completed. Nothing changed.',
      // Awakening (v1.15): Sakuyamon with max friendship → Sakuyamon Miko Mode (see core/jogress.js)
      'miko.button': 'Awaken — Miko Mode',
      'miko.title': 'Awaken — Sakuyamon Miko Mode',
      'miko.body': 'Your friendship with Sakuyamon has reached its peak. That bond can awaken its sacred form: Sakuyamon Miko Mode.\n\nIt is still the same Digimon: it keeps its friendship, its generation and everything you lived through together.\n\nThis change is permanent.\n\nDo you wish to continue?',
      'miko.begin': 'Awaken',
      'miko.unlocked': 'Your friendship with Sakuyamon is at its peak. It can now awaken Miko Mode!',
      'miko.intro': 'A pure bond. A sacred power.',
      'miko.done': '{a} has awakened Miko Mode!',
      'miko.fail.state': 'It cannot awaken right now. Nothing changed.',
      'detail.bondLevel': 'Lv.{n}',
      'detail.bondTitle': 'Bond: {n} points. It grows as you care for it; answering a call in time gives extra.',
      'detail.evoFinal': 'final stage',
      'detail.evoLocked': 'locked',
      'detail.evoSoon': 'soon!',
      'detail.evoFinalTitle': 'No more evolutions',
      'detail.evoTitle': 'Evolves with age. How many care mistakes it makes in this stage decides into what.',

      'trait.curioso': 'Curious',
      'trait.curioso.hint': 'explores the farm more than the others',
      'trait.sociable': 'Sociable',
      'trait.sociable.hint': 'seeks out the others more often',
      'trait.tranquilo': 'Calm',
      'trait.tranquilo.hint': 'rests more and walks less',
      'trait.jugueton': 'Playful',
      'trait.jugueton.hint': 'gets excited and plays more often',

      'notice.died': 'It passed away…',
      'notice.hatched': '{name} hatched!',
      'notice.evolved': 'Evolved into {name}!',
      'notice.bondUp': 'Bond level {n}!',
      'notice.careMistake': 'Care mistake',
      'notice.sick': 'Got sick',
      'notice.call': "It's calling you",
      'notice.fellAsleep': 'Fell asleep',
      'notice.poop': 'Pooped',
      'notice.woke': 'Woke up!',

      'act.sleeping': "It's asleep",
      'act.full': "It's full…",
      'act.yum': 'Yum!',
      'act.sick': "It's sick",
      'act.tired': "It's too tired, let it sleep",
      'act.fun': 'So much fun!',
      'act.goodNight': 'Good night',
      'act.goodMorning': 'Good morning!',
      'act.clean': 'Squeaky clean!',
      'act.notSick': "It isn't sick",
      'act.better': 'Feeling better',
      'act.gone': "It's gone…",
      'act.egg': "It hasn't hatched yet",
      'act.unknown': 'Unknown action: {name}',
      'act.onTime': 'Just in time!',

      'tray.toggle': 'Show/Hide',
      'tray.clickThrough': 'Click-through',
      'tray.pause': 'Pause',
      'tray.resume': 'Resume',
      'tray.quit': 'Quit'
    }
  };

  const store = {
    get() { try { return localStorage.getItem(KEY); } catch { return null; } },
    set(v) { try { localStorage.setItem(KEY, v); } catch {} }
  };

  function systemLang() {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const list = nav ? [...(nav.languages || []), nav.language] : [];
    const first = list.find((l) => typeof l === 'string' && l);
    return first && /^es\b/i.test(first) ? 'es' : 'en';
  }

  const saved = store.get();
  let lang = LANGS.includes(saved) ? saved : systemLang();
  const listeners = [];

  function t(key, params) {
    let s = STRINGS[lang][key];
    if (s == null) s = STRINGS.es[key];
    if (s == null) return key;
    if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
    return s;
  }

  // Rellena los textos marcados del documento (o de `root`).
  function apply(root) {
    if (typeof document === 'undefined') return;
    root = root || document;
    if (root === document) {
      document.documentElement.lang = lang;
      const desc = document.querySelector('meta[name="description"]');
      if (desc) desc.setAttribute('content', t('app.description'));
    }
    for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
    for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  }

  // Cambia el idioma, lo guarda y avisa (la app rearma lo que muestra). Devuelve false si no es válido.
  function setLang(next) {
    if (!LANGS.includes(next)) return false;
    store.set(next);
    if (next === lang) return true;
    lang = next;
    apply();
    for (const fn of listeners) { try { fn(lang); } catch (e) { console.warn('[i18n] oyente', e); } }
    return true;
  }

  function onChange(fn) { listeners.push(fn); }

  // Textos de la bandeja de Electron, para mandarlos al proceso principal.
  const trayLabels = () => Object.fromEntries(Object.keys(STRINGS.es).filter((k) => k.startsWith('tray.')).map((k) => [k.slice(5), t(k)]));

  window.I18n = { LANGS, STRINGS, t, apply, setLang, onChange, trayLabels, get lang() { return lang; } };
})();
