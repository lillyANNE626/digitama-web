// Bootstrap: crea el canvas engine, registra pantallas, arranca en 'farm'.
// La simulación (PetCore.tick) y el autosave viven en su propio timer,
// independiente del loop de render, así sigue progresando aunque el render esté pausado.
// Un solo timer para toda la granja: cada mascota se simula por separado y sus eventos
// viajan a las pantallas como { [petId]: [eventos] }.
(function () {
  const GS = window.GameState;
  const Core = window.PetCore;
  const I18n = window.I18n, t = I18n.t;
  I18n.apply(); // textos del HTML en el idioma elegido, antes de que se vea nada
  const farm = GS.loadFarm();
  const TICK_SECONDS = 5;
  const SPEEDS = [1, 10, 60]; // Ctrl+Shift+S: acelerar el tiempo para probar
  const sim = { speed: 1 };

  // Reloj del mundo (luz y ambiente, ver world/worldClock.js). Independiente de `sim` y del timer
  // de PetCore: no acelera edad ni necesidades. Sólo se guarda al crearse o cambiar de velocidad.
  const WC = window.WorldClock;
  const clock = WC.createClock(farm.world.clock);
  if (!farm.world.clock) farm.world.clock = clock.serialize();
  if (!WC.LIGHTING.includes(farm.world.lighting)) farm.world.lighting = 'auto';
  const world = {
    clock,
    get lighting() { return farm.world.lighting; },
    setSpeed(s) {
      if (!clock.setSpeed(s)) return;
      farm.world.clock = clock.serialize();
      GS.saveFarm();
    },
    setLighting(l) {
      if (!WC.LIGHTING.includes(l) || l === farm.world.lighting) return;
      farm.world.lighting = l; // sólo presentación: el reloj sigue igual
      GS.saveFarm();
      engine.requestRender();
    },
    light: () => WC.lightFor(clock, farm.world.lighting)
  };

  // Audio (audio/audioManager.js): música de día/noche, efectos y ambiente de la cascada.
  const audio = window.AudioManager.createAudio({
    world: farm.world,
    light: () => world.light(),
    base: new URL('../assets/', window.location.href).href
  });
  window.audioManager = audio;      // pantallas (efectos) y pruebas
  window.farmMusic = audio.music;   // pruebas

  const canvas = document.getElementById('game-canvas');
  const engine = window.createEngine(canvas);
  engine.setContext({ farm, GS, Core, sim, world });

  engine.registerScreen('farm', window.farmScreen);
  engine.registerScreen('detail', window.detailScreen);

  window.overlay && window.overlay.onPause && window.overlay.onPause((paused) => { engine.setPaused(paused); audio.setPaused(paused); });
  // Evolución: un solo jingle por tanda de eventos (aunque evolucionen dos a la vez), venga del
  // timer, de lo que pasó con la app cerrada o del panel admin.
  engine.onNotify((handler, byPet) => {
    if (handler === 'onStateChange' && byPet && Object.values(byPet).some((e) => Array.isArray(e) && e.includes('evolved'))) audio.play('evolve');
    // (v1.17) Hitos del mundo: en cada cambio de estado (timer, panel admin, lo que pasó con la app cerrada) se
    // registra la etapa más alta; un destino nuevo se guarda ya. La granja materializa su terminal cuando la ve.
    if (handler === 'onStateChange' && window.Horizons) {
      const fresh = window.Horizons.record(farm), back = window.Horizons.checkTravel(farm);
      if (fresh.length || back) GS.saveFarm();
    }
  });

  engine.setScreen('farm');
  engine.start();

  // Lo que pasó con la app cerrada (ej. evolucionó): se avisa en la granja apenas carga el sprite.
  const offline = GS.takeOfflineEventsByPet();
  for (const id of Object.keys(offline)) if (!offline[id].length) delete offline[id];
  if (Object.keys(offline).length) setTimeout(() => engine.notify('onStateChange', offline), 1500);

  setInterval(() => {
    if (engine.isPaused()) return;
    const byPet = Core.tickPets(farm.pets, TICK_SECONDS * sim.speed);
    // (v1.16) Descubrimientos: el reloj de simulación activa avanza con el mismo timer y la misma velocidad que
    // PetCore (con la app cerrada o en pausa, no). La granja hace aparecer la anomalía cuando toca (onStateChange).
    if (window.FarmDiscovery) window.FarmDiscovery.advance(farm, TICK_SECONDS * 1000 * sim.speed);
    // (v1.18) El reloj del Bosque de Datos: sólo mientras una mascota está de visita allá. (v1.19) Alguna, de verdad
    // (no lo que muestra la cámara); con dos, avanza igual.
    if (window.ForestDiscovery) window.ForestDiscovery.tick(farm, TICK_SECONDS * 1000 * sim.speed);
    // (v1.19) Excursiones (world/excursions.js): las que quieren salir, volver o seguir por el sendero. Si se ven, la
    // granja las hace caminar a la salida; si no, pasa ya (fuera de cámara, donde también se investiga la anomalía del
    // bosque). Con la granja tapada por el detalle, todo es fuera de cámara.
    if (window.Excursions) {
      const fsx = window.farmScreen, shown = fsx && fsx.isActive && fsx.isActive() ? fsx : null;
      if (window.Excursions.run(farm, TICK_SECONDS * 1000 * sim.speed, { screen: shown }).changed) GS.saveFarm();
    }
    // (v1.12) Acciones visuales de mascotas que ya no están (quitadas, Jogress): fuera del registro.
    if (window.SharedActions) window.SharedActions.prune(farm.pets.map((p) => p.id));
    for (const [id, events] of Object.entries(byPet)) console.log(`[pet ${id}]`, events.join(', '));
    if (Object.values(byPet).some((e) => e.includes('evolved') || e.includes('died'))) GS.saveFarm();
    // (v1.10) Jogress: el aviso de cada pareja sale una sola vez, con la granja a la vista (si está el
    // detalle abierto, espera a la próxima vuelta sin marcarse). Ver core/jogress.js.
    if (window.Jogress && window.farmScreen && window.farmScreen.isActive && window.farmScreen.isActive()) {
      const fresh = window.Jogress.markUnlocked(farm);
      if (fresh.length) {
        GS.saveFarm();
        window.farmScreen.flashNotice(fresh[0].a.id, { icon: 'star', text: window.I18n.t('jogress.unlocked'), priority: 7 });
      }
      // (v1.15) Despertar (Sakuyamon → Modo Miko): mismo aviso único, por mascota.
      const woke = window.Jogress.markAwakenUnlocked(farm);
      if (woke.length) {
        GS.saveFarm();
        window.farmScreen.flashNotice(woke[0].pet.id, { icon: 'star', text: window.I18n.t(woke[0].recipe.key + '.unlocked'), priority: 7 });
      }
    }
    engine.notify('onStateChange', byPet);
    if (window.adminPanel) window.adminPanel.refresh();
  }, TICK_SECONDS * 1000);

  // Herramientas de desarrollo (v1.8): en el sitio web publicado no existen (config.devTools false,
  // y build:web no incluye el panel). En Electron y en dev:web siguen como siempre.
  const devTools = !(window.APP_CONFIG && window.APP_CONFIG.devTools === false) && !!window.adminPanel;
  window.addEventListener('keydown', (e) => {
    if (devTools && e.ctrlKey && e.shiftKey && e.code === 'KeyS') {
      sim.speed = SPEEDS[(SPEEDS.indexOf(sim.speed) + 1) % SPEEDS.length];
      console.log('[pet] velocidad ×' + sim.speed);
      engine.notify('onStateChange', {});
    }
  });

  // (v1.9) Fondo de la web con el color del momento del día (ver updateBackdrop, más abajo).
  updateBackdrop();
  if (window.Platform.isWeb) {
    setInterval(updateBackdrop, 1000);
    engine.onNotify((handler) => { if (handler === 'onStateChange') updateBackdrop(); });
  }

  setInterval(() => GS.saveFarm(), 60000);
  window.addEventListener('beforeunload', () => GS.saveFarm());
  // En el celular beforeunload muchas veces no llega (cambiar de app, cerrar la pestaña): guardar al ocultarse.
  window.addEventListener('pagehide', () => GS.saveFarm());
  document.addEventListener('visibilitychange', () => { if (document.hidden) GS.saveFarm(); });

  bindSettingsPanel();
  bindSavePanel();
  bindAbout();
  bindLanguage();
  const adminBtn = document.getElementById('btn-admin');
  if (!devTools) { if (adminBtn) adminBtn.remove(); }
  else {
    window.adminPanel.init({ farm, engine, Core, GS, sim });
    adminBtn.addEventListener('click', () => {
      document.getElementById('panel').style.display = 'none';
      bindWorldTime(false);
      window.adminPanel.toggle();
    });
  }

  // Hora del mundo en el panel de ajustes: sólo se actualiza mientras el panel está abierto.
  let worldTimeTimer = null;
  function showWorldTime() {
    const el = document.getElementById('world-time');
    if (!el) return;
    const h = clock.hour();
    const manual = world.lighting !== 'auto' ? ` · ${t('world.manualLight', { phase: t('phase.' + world.lighting) })}` : '';
    el.textContent = `${WC.format(h)} · ${t('phase.' + WC.phaseAt(h))}${manual}`;
  }
  // (v1.9) Fondo de la web: el brillo detrás del marco toma el color del momento del día (la luz
  // elegida o, en automática, la hora del mundo). Ver html.web[data-phase] en styles.css.
  // (v1.15) El borde del marco también sigue el estado de la granja, en vivo: 'alert' si alguna
  // mascota está enferma o tiene un llamado que ya pasó el tiempo (error de cuidado), 'warn' si
  // tiene un llamado sin atender, y 'ok' (sin data-farm: el color del momento del día) si no.
  // Se recalcula cada segundo, así baja de nivel o vuelve al original apenas se atiende.
  function farmMood() {
    let mood = 'ok';
    for (const s of farm.pets) {
      if (s.dead) continue;
      const calls = Object.values(s.calls || {});
      if (s.sick || calls.some((c) => c.missed)) return 'alert';
      if (calls.length) mood = 'warn';
    }
    return mood;
  }
  function updateBackdrop() {
    if (!window.Platform.isWeb) return;
    const root = document.documentElement;
    const phase = world.lighting !== 'auto' ? world.lighting : WC.phaseAt(clock.hour());
    if (root.dataset.phase !== phase) root.dataset.phase = phase;
    const mood = farmMood();
    if (mood === 'ok') { if ('farm' in root.dataset) delete root.dataset.farm; }
    else if (root.dataset.farm !== mood) root.dataset.farm = mood;
  }
  function bindWorldTime(open) {
    clearInterval(worldTimeTimer);
    worldTimeTimer = null;
    if (!open) return;
    showWorldTime();
    worldTimeTimer = setInterval(showWorldTime, 1000);
  }

  // Partida (v1.8): exportar descarga un JSON; importar lo valida, deja la actual como respaldo y
  // recarga para jugar la importada. Un archivo inválido no toca nada.
  function bindSavePanel() {
    const msg = document.getElementById('save-msg');
    const say = (text, err) => { if (msg) { msg.textContent = text; msg.classList.toggle('err', !!err); } };
    const restoreBtn = document.getElementById('btn-restore');
    if (restoreBtn) restoreBtn.hidden = !GS.importBackup();
    const exp = document.getElementById('btn-export');
    if (exp) exp.onclick = () => {
      const blob = new Blob([GS.exportSave(farm)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `digitamagochi-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      say(t('save.exported'));
    };
    const input = document.getElementById('import-file');
    const imp = document.getElementById('btn-import');
    if (imp && input) {
      imp.onclick = () => { input.value = ''; input.click(); };
      input.onchange = async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        let text;
        try { text = await file.text(); } catch { say(t('save.readError'), true); return; }
        const check = GS.parseSave(text);
        if (!check.ok) { say(check.error, true); return; }
        if (!confirm(t('save.confirmImport', { pets: check.pets.join(', ') }))) return;
        const r = GS.importSave(text);
        if (!r.ok) { say(r.error, true); return; }
        say(t('save.imported'));
        setTimeout(() => window.location.reload(), 600);
      };
    }
    if (restoreBtn) restoreBtn.onclick = () => {
      const b = GS.importBackup();
      if (!b || !confirm(t('save.confirmRestore', { pets: b.pets.join(', ') }))) return;
      const r = GS.restoreImportBackup();
      if (!r.ok) { say(r.error, true); return; }
      say(t('save.restored'));
      setTimeout(() => window.location.reload(), 600);
    };
  }

  // Acerca de (v1.8): versión y los enlaces configurados en config.js (sólo https; los vacíos no se
  // muestran). Se abren aparte: en el navegador, otra pestaña; en Electron, el navegador del sistema.
  // (v1.8) En la web, además, el pie debajo del marco: "Developed by Kumoware ☁ · Instagram ·
  // Ko-fi · Feedback", con Ko-fi como botón. Mismos enlaces y mismas reglas.
  function linkEl(key, href, label) {
    const a = document.createElement('a');
    a.href = href; a.textContent = label; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.dataset.link = key;
    return a;
  }
  function bindAbout() {
    const KOFI_CUP = '<svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true"><path fill="currentColor" d="M1 1h9v1h2a2 2 0 0 1 0 6h-2.2A4.5 4.5 0 0 1 5.5 11 4.5 4.5 0 0 1 1 6.5zm9 2.5v3h1.8a1.5 1.5 0 0 0 0-3z"/><path fill="#ed325e" d="M5.5 4.2c.5-.9 2-.6 2 .5 0 1-1.3 1.8-2 2.4-.7-.6-2-1.4-2-2.4 0-1.1 1.5-1.4 2-.5z"/></svg>';
    const cfg = window.APP_CONFIG || {};
    const title = document.getElementById('about-title');
    if (title) title.textContent = `${cfg.name || 'DigitaMagochi'} v${cfg.version || ''}`;
    const dev = cfg.developer ? t('about.developedBy', { dev: cfg.developer }) : '';
    const devLine = document.getElementById('about-dev');
    if (devLine) { devLine.textContent = dev; devLine.hidden = !dev; }
    const links = ['instagram', 'kofi', 'feedback']
      .map((key) => ({ key, label: t('link.' + key), href: window.Platform.safeUrl(cfg.links && cfg.links[key]) }))
      .filter((l) => l.href);

    const box = document.getElementById('about-links');
    if (box) {
      box.innerHTML = '';
      for (const l of links) box.appendChild(linkEl(l.key, l.href, l.label));
      box.hidden = !box.children.length;
    }

    const foot = document.getElementById('web-footer');
    if (foot) {
      foot.innerHTML = '';
      const items = [];
      if (dev) { const s = document.createElement('span'); s.className = 'dev'; s.textContent = dev; items.push(s); }
      for (const l of links) {
        const a = linkEl(l.key, l.href, l.key === 'kofi' ? t('link.kofiFooter') : l.label);
        if (l.key === 'kofi') { a.className = 'kofi'; a.insertAdjacentHTML('afterbegin', KOFI_CUP); }
        items.push(a);
      }
      items.forEach((el, i) => {
        if (i) { const sep = document.createElement('span'); sep.className = 'sep'; sep.setAttribute('aria-hidden', 'true'); sep.textContent = '·'; foot.appendChild(sep); }
        foot.appendChild(el);
      });
      foot.hidden = !items.length;
    }
  }
  window.bindAbout = bindAbout; // pruebas: volver a armar los enlaces con otra configuración

  // Idioma (v1.9, i18n.js): el selector ES | EN de Ajustes cambia todo sin recargar. Los textos del
  // HTML los rellena I18n.apply(); acá se rearma lo que arma el código (hora del mundo, Acerca de y
  // el pie, y lo que muestra la pantalla activa vía onLangChange). En Electron, también la bandeja.
  function bindLanguage() {
    const btns = [...document.querySelectorAll('.lang-switch [data-lang]')];
    const mark = () => btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === I18n.lang)));
    const tray = () => {
      if (!(window.overlay && window.overlay.setLang)) return;
      Promise.resolve().then(() => window.overlay.setLang(I18n.lang, I18n.trayLabels())).catch(() => {}); // sin proceso principal (pruebas): nada
    };
    btns.forEach((b) => { b.onclick = () => I18n.setLang(b.dataset.lang); });
    mark();
    tray();
    I18n.onChange(() => {
      mark();
      tray();
      if (worldTimeTimer) showWorldTime();
      bindAbout();
      engine.notify('onLangChange');
    });
  }

  function bindSettingsPanel() {
    const panel = document.getElementById('panel');
    const btn = document.getElementById('btn-settings');
    const rng = document.getElementById('opacityRange');
    if (btn) btn.innerHTML = window.Icons.svg('gear', 14);
    // (v1.9) Relleno de los deslizadores (--fill, ver styles.css): al moverlos y al abrir el panel,
    // así también refleja valores puestos por código.
    const ranges = panel ? [...panel.querySelectorAll('input[type=range]')] : [];
    const fill = (r) => r.style.setProperty('--fill', `${((Number(r.value) - Number(r.min)) / ((Number(r.max) - Number(r.min)) || 1)) * 100}%`);
    ranges.forEach((r) => r.addEventListener('input', () => fill(r)));
    if (btn && panel) {
      btn.onclick = () => {
        const open = panel.style.display === 'none' || !panel.style.display;
        panel.style.display = open ? 'block' : 'none';
        if (open) ranges.forEach(fill);
        bindWorldTime(open);
      };
    }
    // Mundo: velocidad e iluminación (se guardan con la granja).
    const speedSel = document.getElementById('world-speed');
    const lightSel = document.getElementById('world-light');
    if (speedSel) { speedSel.value = String(clock.speed); speedSel.onchange = () => { world.setSpeed(Number(speedSel.value)); showWorldTime(); }; }
    if (lightSel) { lightSel.value = world.lighting; lightSel.onchange = () => { world.setLighting(lightSel.value); showWorldTime(); audio.music.refresh(); updateBackdrop(); }; }
    // Audio: se aplica al mover el control y se guarda al soltarlo. Efectos: una muestra al soltar.
    const p = audio.prefs();
    const onBox = document.getElementById('audio-on');
    if (onBox) {
      onBox.checked = p.on;
      onBox.onchange = () => { audio.set('on', onBox.checked); GS.saveFarm(); if (onBox.checked) audio.play('select'); };
    }
    for (const ch of window.AudioManager.CHANNELS) {
      const r = document.getElementById('vol-' + ch);
      if (!r) continue;
      r.value = String(p[ch]);
      r.oninput = () => audio.set(ch, Number(r.value));
      r.onchange = () => { GS.saveFarm(); if (ch === 'sfx' || ch === 'master') audio.play('select'); };
    }
    (async () => {
      try {
        const prefs = window.overlay && window.overlay.getPrefs && await window.overlay.getPrefs();
        if (prefs && typeof prefs.opacity === 'number' && rng) rng.value = String(prefs.opacity);
      } catch {}
    })();
    if (rng) rng.oninput = () => window.overlay && window.overlay.setOpacity && window.overlay.setOpacity(parseFloat(rng.value));
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyO') {
        const vals = [1.0, 0.85, 0.7];
        const cur = parseFloat((rng && rng.value) || '1') || 1;
        const idx = vals.indexOf(cur);
        const next = vals[(idx + 1) % vals.length];
        if (rng) rng.value = String(next);
        window.overlay && window.overlay.setOpacity && window.overlay.setOpacity(next);
      }
    });
  }
})();
