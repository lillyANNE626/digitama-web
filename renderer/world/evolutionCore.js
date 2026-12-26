// El Núcleo de Evolución (v1.22): la plataforma del Nexo Digital donde el jugador cambia de forma a una mascota.
//
// Acá está la interacción (reservar la plataforma, llevarla al centro, el panel, la confirmación y la animación). Qué
// formas puede tomar y el cambio en sí son de core/petCore.js (canTransitionEvolution, applyEvolutionTransition). Nada
// de esto empieza solo: sólo con un click en la plataforma o soltando a una mascota encima.
//
// Una sesión a la vez (session). Fases:
//   pick     varias mascotas y la elegida no está acá: el panel pregunta cuál
//   walk     camina al centro (la salida 'gate:core' del cerebro: brain.forceGate)
//   open     quieta en el centro, con el panel
//   confirm  el panel pide confirmar { type: 'form', to } o { type: 'resume' }
//   load     confirmado: se carga la imagen de la forma nueva (sin ella no se hace nada)
//   morph    la animación; en COMMIT se hace el cambio, una sola vez y ya guardado
// Todo lo que la corta (salir del lugar, abrir el detalle, levantarla, que se la lleven) pasa por cancel(): antes del
// cambio queda como estaba; después, con su forma nueva. La sesión no se guarda: recargar siempre deja todo libre.
(function () {
  const FULL = { commit: 2250, resolve: 2500, cheer: 3400, end: 4200 };
  const CALM = { commit: 350, resolve: 450, cheer: 700, end: 900 }; // con movimiento reducido
  const WALK_MAX_MS = 30000;
  const AT_CENTER = 3; // px del mapa
  const COLORS = { up: { glow: '#7ff6ff', edge: '#56f0b4', body: '#e6fff8' }, down: { glow: '#8fa2ff', edge: '#b48cff', body: '#ece4ff' } };
  const t = (k, p) => window.I18n.t(k, p);
  const sfx = (n) => window.audioManager && window.audioManager.play(n);
  const C = () => window.PetCore;
  const nameOf = (sp) => window.Notices.displayName(sp);

  let session = null, panel = null, hover = false;

  // ---- Estado ----
  const active = () => !!session;
  const using = (id) => !!session && session.petId === id && session.phase !== 'pick';
  // La que está en la plataforma, para el encuadre (la cámara la mira a ella, arriba del panel), o null.
  const framed = () => (session && !['pick', 'walk'].includes(session.phase) ? viewOf() || null : null);
  // En plena transformación: no se la levanta ni se la manda a ningún lado.
  const locked = (id) => using(id) && (session.phase === 'load' || session.phase === 'morph');
  const petOf = () => session && session.fs.farm.pets.find((p) => p.id === session.petId);
  const viewOf = () => session && session.fs.views && session.fs.views.get(session.petId);
  const centerOf = (fs) => fs.map.core.center;
  const atCenter = (v, c) => Math.hypot(v.agent.x - c.x, v.agent.y - c.y) <= AT_CENTER;

  function contains(map, x, y) { return !!(map.core && window.FarmNav.inPoly(x, y, map.core.face)); }

  function say(fs, petId, text) { fs.flashNotice(petId, { icon: 'star', priority: 6, text }); }

  // Por qué no puede usar el núcleo ahora (texto), o null.
  function whyNot(pet) {
    if (!pet || pet.dead) return t('farm.core.why.dead');
    if (C().isEgg(pet)) return t('farm.core.why.egg');
    if (pet.sleeping) return t('farm.core.why.sleeping');
    if (pet.sick) return t('farm.core.why.sick');
    return null;
  }

  // ---- Empezar ----
  // Click en la plataforma: la elegida si está acá; si no, la única que haya; con varias, pregunta.
  function click(fs) {
    if (session) { if (!locked(session.petId)) cancel(); return false; }
    const here = fs.presentPets(), chosen = here.find((p) => p.id === fs.farm.activePetId) || (here.length === 1 ? here[0] : null);
    if (chosen) return request(fs, chosen.id);
    if (!here.length) return false;
    session = { fs, petId: null, phase: 'pick' };
    openPanel();
    return true;
  }

  // Reserva la plataforma para esta mascota y la lleva al centro. Devuelve si va.
  function request(fs, petId) {
    if (session && session.phase !== 'pick') { say(fs, petId, t('farm.core.busy')); return false; }
    const v = fs.views && fs.views.get(petId), why = whyNot(v && v.pet);
    if (why || !v.anim) { cancel(); if (why) say(fs, petId, why); return false; }
    closePanel();
    fs.closeTerminal();
    fs.closeBasket();
    session = { fs, petId, phase: 'walk', since: performance.now() };
    fs.select(petId);
    if (!atCenter(v, centerOf(fs)) && !fs.brain.forceGate(v, [...fs.views.values()], performance.now(), 'gate:core', true)) {
      session = null;
      say(fs, petId, t('farm.core.noPath'));
      return false;
    }
    clearPlatform();
    fs.engine.requestRender();
    return true;
  }

  // Las demás que estén sobre la plataforma le hacen lugar: van caminando a la plaza (sin cortar algo importante).
  function clearPlatform() {
    const { fs, petId } = session, zone = fs.map.core.zone, now = performance.now();
    for (const o of fs.views.values()) {
      if (o.pet.id === petId || o.agent.zone !== zone || o.walking || o.held || o.pet.sleeping || fs.isBusy(o.pet.id)) continue;
      fs.brain.forceVisit(o, [...fs.views.values()], now, 'nucleoVista');
    }
  }

  function settle(v) {
    const { fs } = session, c = centerOf(fs);
    fs.brain.interrupt(v, performance.now());
    Object.assign(v.agent, { x: c.x, y: c.y, zone: c.zone, path: [] });
    v.walking = false;
    v.held = true; // el cerebro la deja quieta mientras dure
    v.anim.play(fs.idleName(v));
    fs.saveAgent(v.pet, v.agent);
    session.phase = 'open';
    openPanel();
    sfx('select');
  }

  // ---- Terminar ----
  // Suelta la plataforma y a la mascota, en cualquier fase. Lo ya confirmado y guardado no se deshace.
  function cancel() {
    const s = session;
    closePanel();
    session = null;
    if (!s || !s.petId) return;
    C().holdEvolution(s.petId, false);
    const v = s.fs.views && s.fs.views.get(s.petId);
    if (!v) return;
    if (s.phase === 'walk') { if (s.fs.brain) s.fs.brain.interrupt(v, performance.now()); } else { v.held = false; v.nextWalkAt = performance.now() + 1500; }
    if (s.fs.engine) s.fs.engine.requestRender();
  }
  // La granja va a hacer algo con esta mascota: suelta la plataforma si la usa. false: no se puede (transformándose).
  function release(petId) {
    if (!using(petId)) return true;
    if (locked(petId)) return false;
    cancel();
    return true;
  }

  // ---- Cada frame (después del cerebro) ----
  function update(now) {
    if (!session || session.phase === 'pick') return;
    const s = session, v = viewOf(), pet = petOf();
    if (!v || !pet || pet.dead || !v.anim) { cancel(); return; }
    if (s.phase === 'walk') {
      const visit = v.behavior && v.behavior.visit, going = visit && visit.poi && visit.poi.id === 'gate:core';
      if (atCenter(v, centerOf(s.fs))) { settle(v); return; }
      if (!going || now - s.since > WALK_MAX_MS) { cancel(); say(s.fs, pet.id, t('farm.core.noPath')); }
      return;
    }
    if (s.phase !== 'morph') return;
    const at = now - s.start, T = s.times;
    if (!s.done && at >= T.commit) {
      s.done = true; // una sola vez, salga como salga
      const r = C().applyEvolutionTransition(pet, s.to, { from: s.from, save: () => s.fs.GS.saveFarm(s.fs.farm) });
      if (!r.ok) { cancel(); say(s.fs, pet.id, t(r.reason === 'save' ? 'farm.core.fail.save' : 'farm.core.fail.changed')); return; }
      s.result = r;
      sfx('evolve');
      s.fs.engine.notify('onStateChange', {}); // registra hitos y cambia el sprite, como cualquier evolución
    }
    if (s.done && !s.cheered && at >= T.cheer) {
      s.cheered = true;
      s.fs.celebrate(v, 'celebrate', 'star');
      say(s.fs, pet.id, t(s.result.kind === 'back' ? 'farm.core.done.back' : 'farm.core.done.up', { name: nameOf(s.to) }));
    }
    if (at >= T.end) {
      C().holdEvolution(pet.id, false);
      s.phase = 'open';
      openPanel(); // para seguir a otra forma, o cerrar
    }
  }

  // ---- Confirmar ----
  function ask(what) { if (session && session.phase === 'open') { session.phase = 'confirm'; session.ask = what; render(); } }
  function back() { if (session && session.phase === 'confirm') { session.phase = 'open'; session.ask = null; render(); } }
  async function accept() {
    const s = session;
    if (!s || s.phase !== 'confirm') return; // un segundo click ya no encuentra nada que confirmar
    const pet = petOf(), what = s.ask;
    s.ask = null;
    if (!pet) { cancel(); return; }
    if (what.type === 'resume') { resume(pet); return; }
    const fail = (key) => { if (session === s) { cancel(); say(s.fs, s.petId, t(key)); } };
    s.phase = 'load';
    s.from = pet.species; s.to = what.to;
    closePanel();
    const check = C().canTransitionEvolution(pet, what.to);
    if (!check.ok) { fail(check.reason === 'assets' ? 'farm.core.fail.assets' : 'farm.core.fail.changed'); return; }
    C().holdEvolution(pet.id, true);
    // La imagen de verdad de esa forma: loadSpeciesSprite cae a otra especie si falta, y eso acá no sirve.
    let art = null;
    try { art = await window.loadSpeciesSprite(what.to); } catch { /* sin imagen */ }
    if (session !== s) return; // la cortaron mientras cargaba
    if (!art || !art.sheet || art.frames !== window.FRAME_MAP[what.to]) { fail('farm.core.fail.assets'); return; }
    s.phase = 'morph';
    s.dir = check.kind === 'back' ? 'down' : 'up';
    s.start = performance.now();
    s.times = window.NexusAmbience.reduced() ? CALM : FULL;
    s.done = s.cheered = false; // la sesión puede traer otra transformación ya terminada
    sfx('discover');
    s.fs.engine.requestRender();
  }
  function resume(pet) {
    C().setEvolutionMode(pet, 'auto');
    session.fs.GS.saveFarm(session.fs.farm);
    session.phase = 'open';
    render();
    say(session.fs, pet.id, t('farm.core.resumed'));
  }

  // ---- Panel ----
  function openPanel() {
    closePanel();
    panel = document.createElement('div');
    panel.id = 'core-panel';
    panel.className = 'no-drag';
    panel.setAttribute('role', 'dialog');
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(panel);
    render();
  }
  function closePanel() { if (panel) { panel.remove(); panel = null; } }

  const mk = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; parent.appendChild(e); return e; };
  const duration = (min) => {
    const m = Math.max(1, Math.ceil(min)), h = Math.floor(m / 60);
    return h ? t('farm.core.time.h', { h, m: m % 60 }) : t('farm.core.time.m', { m });
  };
  const missingText = (missing) => t('farm.core.missing', { list: missing.map((q) => (q.kind === 'age'
    ? t('farm.core.need.age', { time: duration(q.minutes) }) : t('farm.core.need.care', { n: q.have, max: q.max }))).join(' · ') });

  // La primera pose quieta de la especie; secret: sólo su silueta.
  function portrait(parent, species, size, secret) {
    const c = mk('canvas', null, parent);
    c.width = c.height = size;
    window.loadSpeciesSprite(species).then(({ sheet, frames }) => {
      const r = frames.idle[0], g = c.getContext('2d'), k = Math.min(1, size / r.w, size / r.h), w = Math.round(r.w * k), h = Math.round(r.h * k);
      g.imageSmoothingEnabled = false;
      g.drawImage(sheet, r.x, r.y, r.w, r.h, Math.round((size - w) / 2), size - h, w, h);
      if (secret) { g.globalCompositeOperation = 'source-in'; g.fillStyle = '#2c4a63'; g.fillRect(0, 0, size, size); }
    }).catch(() => { /* sin imagen: queda el nombre */ });
  }
  function card(parent, arrow, species, o) {
    const b = mk('button', 'nx-card', parent);
    b.disabled = !!o.disabled;
    if (species) { b.dataset.to = species; portrait(b, species, 44, o.secret); } else mk('span', 'nx-none', b, '—');
    const name = !species ? '' : o.secret ? '???' : nameOf(species);
    mk('span', 'nx-name', b, arrow === 'back' ? `‹ ${name}` : `${name} ›`);
    b.setAttribute('aria-label', !species ? t('farm.core.none') : t(arrow === 'back' ? 'farm.core.goBack' : 'farm.core.goNext', { name: o.secret ? t('farm.core.unknown') : name }));
    b.title = b.getAttribute('aria-label');
    if (species) b.onclick = () => ask({ type: 'form', to: species, back: arrow === 'back', secret: !!o.secret });
  }

  // Lo que muestra el panel, en un texto (para saber si hay que rearmarlo).
  let shown = '';
  function looks() {
    const pet = petOf();
    if (!pet) return JSON.stringify(session.fs.presentPets().map((p) => [p.id, whyNot(p)]));
    return JSON.stringify([pet.species, !!pet.sleeping, C().evolutionPaused(pet), C().getPreviousEvolution(pet), C().getEvolutionOptions(pet).map((o) => [o.to, o.discovered, missingText(o.missing)])]);
  }
  function render() {
    if (!panel || !session) return;
    shown = looks();
    const { fs } = session, pet = petOf(), pets = fs.farm.pets;
    panel.innerHTML = '';
    panel.dataset.phase = session.phase;
    panel.setAttribute('aria-label', t('farm.core.title'));
    const head = mk('div', 'nx-head', panel);
    mk('span', 'nx-title', head, t('farm.core.title'));
    const x = mk('button', 'nx-close', head, '×');
    x.title = t('farm.core.close');
    x.setAttribute('aria-label', t('farm.core.close'));
    x.onclick = cancel;
    if (session.phase === 'pick') {
      mk('div', 'nx-text', panel, t('farm.core.pick'));
      const row = mk('div', 'nx-row', panel);
      for (const p of fs.presentPets()) {
        const b = mk('button', 'nx-pick', row, window.Notices.label(p, pets)), why = whyNot(p);
        b.dataset.pet = p.id;
        b.disabled = !!why;
        if (why) b.title = why;
        b.onclick = () => request(fs, p.id);
      }
      return;
    }
    if (!pet) return;
    if (session.phase === 'confirm') { renderConfirm(pet); return; }
    const row = mk('div', 'nx-forms', panel);
    const prev = C().getPreviousEvolution(pet), next = C().getEvolutionOptions(pet), asleep = !!pet.sleeping;
    card(row, 'back', prev.to, { disabled: asleep || !prev.to });
    const mid = mk('div', 'nx-now', row);
    portrait(mid, pet.species, 56);
    mk('b', null, mid, nameOf(pet.species));
    mk('small', null, mid, window.Horizons.stageOf(pet) || '');
    const nexts = mk('div', 'nx-nexts', row);
    if (!next.length) card(nexts, 'next', null, { disabled: true });
    for (const o of next) card(nexts, 'next', o.to, { secret: !o.discovered, disabled: asleep || o.missing.length > 0 });
    // Lo que no se puede, por qué: una línea por cosa.
    const notes = [];
    if (asleep) notes.push(t('farm.core.why.sleeping'));
    else {
      const special = window.Jogress && (window.Jogress.awakeningFor(pet.species) || window.Jogress.RECIPES.some((r) => r.a === pet.species || r.b === pet.species));
      for (const o of next) if (o.missing.length) notes.push(missingText(o.missing));
      if (!next.length) notes.push(t(special ? 'farm.core.why.specialNext' : 'farm.core.why.last'));
      if (!prev.to) notes.push(t(prev.why === 'special' ? 'farm.core.why.special' : prev.why === 'first' ? 'farm.core.why.first' : 'farm.core.why.unknown'));
    }
    for (const n of notes) mk('div', 'nx-note', panel, n);
    const paused = C().evolutionPaused(pet), foot = mk('div', 'nx-foot', panel);
    mk('span', 'nx-mode', foot, t(paused ? 'farm.core.mode.manual' : 'farm.core.mode.auto'));
    if (paused) {
      const b = mk('button', 'nx-resume', foot, t('farm.core.resume'));
      b.dataset.action = 'resume';
      b.onclick = () => ask({ type: 'resume' });
    }
  }
  function renderConfirm(pet) {
    const a = session.ask, name = window.Notices.label(pet, session.fs.farm.pets);
    let lines;
    if (a.type === 'resume') lines = [t(C().resumeTarget(pet) ? 'farm.core.confirm.resumeNow' : 'farm.core.confirm.resume', { name })];
    else {
      lines = [t(a.back ? 'farm.core.confirm.back' : a.secret ? 'farm.core.confirm.discover' : 'farm.core.confirm.next', { name, to: nameOf(a.to) })];
      if (pet.evolutionMode !== 'manual') lines.push(t('farm.core.confirm.warn')); // sólo la primera vez: ya en manual no se repite
    }
    for (const l of lines) mk('div', 'nx-text', panel, l);
    const row = mk('div', 'nx-actions', panel);
    const no = mk('button', null, row, t('farm.core.cancel'));
    no.dataset.action = 'cancel';
    no.onclick = back;
    const yes = mk('button', 'nx-go', row, t('farm.core.confirm'));
    yes.dataset.action = 'confirm';
    yes.onclick = accept;
  }
  // Escape: de la confirmación al panel; del panel, afuera. Devuelve si hizo algo.
  function escape() {
    if (!panel) return false;
    if (session.phase === 'confirm') back(); else cancel();
    return true;
  }
  const holdsFocus = () => !!panel && panel.contains(document.activeElement);
  // Algo de la mascota cambió con el panel abierto (se durmió, evolucionó sola): al día. Una confirmación a medias, afuera.
  function refresh() {
    if (!panel || !session) return;
    if (session.phase === 'confirm' && session.ask.type === 'form') {
      const pet = petOf();
      if (pet && !C().canTransitionEvolution(pet, session.ask.to).ok) { back(); return; }
      return;
    }
    // Sólo si cambió algo de lo que muestra: rearmarlo entre apretar y soltar un botón perdería el click.
    if (session.phase !== 'confirm' && looks() !== shown) render();
  }

  // ---- Dibujo ----
  // Cuánto está encendido el núcleo (0 … 1), para las luces del lugar.
  function power(now) {
    if (!session) return hover ? 0.35 : 0;
    if (session.phase !== 'morph') return session.phase === 'pick' ? 0.35 : 0.5;
    const at = now - session.start, T = session.times;
    if (T === CALM) return 0.6;
    return at < T.cheer ? 0.6 + 0.4 * Math.abs(Math.sin(at / 190)) : Math.max(0, 0.6 * (1 - (at - T.cheer) / (T.end - T.cheer)));
  }
  const morphing = (v) => !!session && session.phase === 'morph' && session.petId === v.pet.id;

  // En el suelo, debajo de la mascota: el borde de la plataforma late y se cierra hacia ella (o se abre, al volver).
  function drawGround(ctx, map, now, view) {
    if (!session || session.phase !== 'morph' || session.times === CALM) return;
    const at = now - session.start, c = COLORS[session.dir], z = map.zones[map.core.zone].poly, o = map.core.center;
    if (at < 400 || at > 3400) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = view.scale;
    for (let i = 0; i < 3; i++) {
      const u = ((at - 400) / 700 + i / 3) % 1, k = session.dir === 'up' ? 1 - 0.75 * u : 0.25 + 0.75 * u;
      ctx.globalAlpha = 0.6 * Math.sin(u * Math.PI) * Math.min(1, (3400 - at) / 500);
      ctx.strokeStyle = i % 2 ? c.glow : c.edge;
      ctx.beginPath();
      z.forEach(([x, y], n) => { const px = (o.x + (x - o.x) * k - view.camX) * view.scale, py = (o.y + (y - o.y) * k - view.camY) * view.scale; if (n) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }
  // Los datos alrededor: suben al evolucionar, bajan al volver a una forma anterior.
  function drawParticles(ctx, map, now, view) {
    if (!session || session.phase !== 'morph' || session.times === CALM) return;
    const at = now - session.start, c = COLORS[session.dir], o = map.core.center, s = view.scale;
    if (at < 1000 || at > 3400) return;
    const fade = Math.min(1, (at - 1000) / 300, (3400 - at) / 700);
    ctx.save();
    for (let i = 0; i < 18; i++) {
      const h = Math.sin(i * 91.7 + 3.1) * 43758.5453, r = h - Math.floor(h), t0 = (at / (900 + 500 * r) + r * 7) % 1, u = session.dir === 'up' ? t0 : 1 - t0;
      const a = (i / 18) * Math.PI * 2, x = o.x + Math.cos(a) * (14 + 14 * r), y = o.y + Math.sin(a) * (6 + 6 * r) - 46 * u;
      ctx.globalAlpha = fade * Math.sin(t0 * Math.PI);
      ctx.fillStyle = i % 3 ? c.glow : c.edge;
      ctx.fillRect(Math.round((x - view.camX) * s), Math.round((y - view.camY) * s), i % 4 ? s : s * 2, i % 4 ? s : s * 2);
    }
    ctx.restore();
  }
  // La mascota durante la animación: se vuelve una silueta de luz, cambia ahí adentro y se resuelve.
  let layer = null;
  function drawPet(ctx, v, d, now) {
    const at = now - session.start, T = session.times;
    const k = at < T.commit ? Math.max(0, Math.min(1, (at - T.commit * 0.45) / (T.commit * 0.35))) : at < T.resolve ? 1 : Math.max(0, 1 - (at - T.resolve) / ((T.cheer - T.resolve) * 0.8));
    layer = layer || document.createElement('canvas');
    const w = Math.max(1, Math.ceil(d.w)), h = Math.max(1, Math.ceil(d.h));
    layer.width = w; layer.height = h;
    const g = layer.getContext('2d');
    g.imageSmoothingEnabled = false;
    if (d.flip) { g.translate(w, 0); g.scale(-1, 1); }
    g.drawImage(v.sheet, d.rect.x, d.rect.y, d.rect.w, d.rect.h, 0, 0, w, h);
    if (k > 0) { g.globalCompositeOperation = 'source-atop'; g.globalAlpha = k; g.fillStyle = COLORS[session.dir].body; g.fillRect(0, 0, w, h); }
    ctx.drawImage(layer, d.x, d.y);
  }

  window.EvolutionCore = {
    FULL, click, request, cancel, release, update, active, using, locked, framed, contains, escape, holdsFocus, refresh, render,
    power, morphing, drawGround, drawParticles, drawPet, animating: () => !!session && (session.phase === 'morph' || session.phase === 'load'),
    setHover(on) { const ch = hover !== !!on; hover = !!on; return ch; },
    get phase() { return session ? session.phase : null; }, get petId() { return session ? session.petId : null; }
  };
})();
