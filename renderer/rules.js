// Árbol de evolución. ageMin en minutos de juego (edad total).
// Las ramas se evalúan en orden: gana la primera cuyo `if` es verdadero;
// una rama sin `if` es la de por defecto. Si ninguna aplica, no evoluciona.
// careMistakes se cuenta por etapa (se reinicia al evolucionar).
// Especies sin sprite propio se dibujan con el de tsunomon (ver spriteAnimator).
// name: cómo se muestra, cuando no alcanza con poner en mayúscula la primera letra del id
// (ver Notices.displayName).
//
// Cada mascota nueva es un huevo (egg: true) de una línea al azar (state.js). El huevo sólo
// cumple años: no tiene necesidades, llamados ni acciones (ver PetCore), y a los pocos minutos
// eclosiona en el Baby I de su línea. Los umbrales de edad son los de siempre, así que el tiempo
// hasta Rookie no cambia: 0-3 huevo, 3-60 Baby I, 60-120 Baby II.
//   Línea de Gabumon:   Punimon → Tsunomon → Gabumon → Garurumon → WereGarurumon → MetalGarurumon
//   Línea de Renamon:   Relemon → Viximon → Renamon → Kyubimon → Taomon → Sakuyamon
//   Línea de Agumon:    Botamon → Koromon → Agumon → Greymon → MetalGreymon → WarGreymon
//   Línea de Lilithmon: YukimiBotamon → Nyaromon → Salamon → BlackGatomon → LadyDevimon → Lilithmon
//   Línea de Patamon (v1.10): Poyomon → Tokomon → Patamon → Angemon → MagnaAngemon → Seraphimon
//   Línea de Guilmon (v1.10): Jyarimon → Gigimon → Guilmon → Growlmon → WarGrowlmon → Gallantmon
//   Línea de Minervamon (v1.10): Conomon → Kokomon → Lopmon → Turuiemon → Monzaemon → Minervamon
// Omnimon no tiene rama de entrada: sólo nace de la Jogress (ver renderer/core/jogress.js).
// Sakuyamon Modo Miko tampoco: Sakuyamon despierta en ella con la amistad al máximo (v1.15, mismo archivo).
// De Rookie en adelante todas usan los mismos umbrales de errores; con muchos errores un Rookie
// pasa a Numemon.
(function () {
  const egg = (baby) => ({ stage: "Digitama", egg: true, ageMin: 3, branches: [{ to: baby }] });
  const babyI = (next) => ({ stage: "Baby I", ageMin: 60, branches: [{ to: next }] });
  const babyII = (next) => ({ stage: "Baby II", ageMin: 120, branches: [{ to: next }] });
  // Rama con un máximo de errores de cuidado. maxMistakes lo deja a la vista (v1.22: el Nexo Digital dice qué falta).
  const care = (to, max) => ({ to, maxMistakes: max, if: (s) => s.careMistakes <= max });
  const rookie = (next) => ({
    stage: "Rookie",
    ageMin: 1440,
    branches: [care(next, 3), { to: "numemon" }],
  });
  const champion = (next) => ({ stage: "Champion", ageMin: 2880, branches: [care(next, 2)] });
  const ultimate = (next) => ({ stage: "Ultimate", ageMin: 4320, branches: [care(next, 1)] });
  const mega = () => ({ stage: "Mega" });
  const named = (rule, name) => Object.assign(rule, { name });

  window.EVOLUTION_RULES = {
    digitama_punimon: egg("punimon"),
    digitama_relemon: egg("relemon"),
    digitama_botamon: egg("botamon"),
    digitama_yukimibotamon: egg("yukimibotamon"),
    digitama_poyomon: egg("poyomon"),
    digitama_jyarimon: egg("jyarimon"),
    digitama_conomon: egg("conomon"),

    // ---- Línea de Gabumon ----
    punimon: babyI("tsunomon"),
    tsunomon: babyII("gabumon"),
    gabumon: rookie("garurumon"),
    garurumon: champion("weregarurumon"),
    weregarurumon: named(ultimate("metalgarurumon"), "WereGarurumon"),
    metalgarurumon: named(mega(), "MetalGarurumon"),

    // ---- Línea de Renamon ----
    relemon: babyI("viximon"),
    viximon: babyII("renamon"),
    renamon: rookie("kyubimon"),
    kyubimon: champion("taomon"),
    taomon: ultimate("sakuyamon"),
    sakuyamon: mega(),

    // ---- Línea de Agumon ----
    botamon: babyI("koromon"),
    koromon: babyII("agumon"),
    agumon: rookie("greymon"),
    greymon: champion("metalgreymon"),
    metalgreymon: named(ultimate("wargreymon"), "MetalGreymon"),
    wargreymon: named(mega(), "WarGreymon"),

    // ---- Línea de Lilithmon ----
    yukimibotamon: named(babyI("nyaromon"), "YukimiBotamon"),
    nyaromon: babyII("salamon"),
    salamon: rookie("blackgatomon"),
    blackgatomon: named(champion("ladydevimon"), "BlackGatomon"),
    ladydevimon: named(ultimate("lilithmon"), "LadyDevimon"),
    lilithmon: mega(),

    // ---- Línea de Patamon (v1.10) ----
    poyomon: babyI("tokomon"),
    tokomon: babyII("patamon"),
    patamon: rookie("angemon"),
    angemon: champion("magnaangemon"),
    magnaangemon: named(ultimate("seraphimon"), "MagnaAngemon"),
    seraphimon: mega(),

    // ---- Línea de Guilmon (v1.10) ----
    jyarimon: babyI("gigimon"),
    gigimon: babyII("guilmon"),
    guilmon: rookie("growlmon"),
    growlmon: champion("wargrowlmon"),
    wargrowlmon: named(ultimate("gallantmon"), "WarGrowlmon"),
    gallantmon: mega(),

    // ---- Línea de Minervamon (v1.10) ----
    conomon: babyI("kokomon"),
    kokomon: babyII("lopmon"),
    lopmon: rookie("turuiemon"),
    turuiemon: champion("monzaemon"),
    monzaemon: ultimate("minervamon"),
    minervamon: mega(),

    // Sin rama que lleve a ellas: Jogress / despertar (core/jogress.js) o el panel admin.
    sakuyamon_miko: mega(),
    omnimon: mega(),
    // Rookie con muchos errores (cualquier línea).
    numemon: { stage: "Champion" },
  };
})();
