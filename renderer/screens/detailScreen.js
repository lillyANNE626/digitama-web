// Pantalla de detalle (digivice): stats + acciones. HUD y botones son DOM real
// (más liviano que dibujarlos a mano en canvas), el sprite se sigue pintando en canvas.
(function () {
  const SPRITE_BOTTOM = 54; // espacio para la fila de botones
  const HUD_MARGIN = 6;     // separación entre el HUD y la cabeza del sprite
  const BG_BOTTOM_CUT = 60; // recorta franja negra del asset original

  // Escala para que la animación más alta de la especie entre entre el HUD y los botones.
  // Sprites chicos: escala entera (pixel art nítido). Si no entra ni ×2, escala fraccional
  // en pasos de ¼ de píxel físico, así el patrón de píxeles repetidos es regular.
  function fitScale(frames, boxH) {
    const maxH = Math.max(1, ...Object.entries(frames).filter(([k, v]) => k !== 'erase' && Array.isArray(v)).map(([, v]) => v).flat().map((f) => f.h));
    const fit = boxH / maxH;
    if (fit >= 2) return Math.floor(fit);
    const dpr = window.devicePixelRatio || 1;
    return Math.max(1 / dpr, Math.floor(fit * dpr * 4) / 4 / dpr);
  }
  const BUBBLE_MS = 1800;
  // Textos en el idioma actual (i18n.js): las etiquetas se piden al mostrarlas, no se guardan.
  const t = (k, p) => window.I18n.t(k, p);
  const BARS = [
    { key: 'hunger', icon: 'feed' },
    { key: 'happiness', icon: 'heart' },
    { key: 'energy', icon: 'energy' },
    { key: 'hygiene', icon: 'drop' }
  ];
  const BUTTONS = [
    { action: 'feed', icon: 'feed', key: 'Digit1' },
    { action: 'play', icon: 'play', key: 'Digit2' },
    { action: 'sleep', icon: 'sleep', key: 'Digit3' },
    { action: 'clean', icon: 'clean', key: 'Digit4' },
    { action: 'medicine', icon: 'medicine', key: 'Digit5' },
    { action: 'pet', icon: 'pet', key: 'Digit6' }
  ];
  const label = (action) => t('btn.' + action);
  const OTHER_PET_MIN_PRIORITY = 4; // avisos de otras mascotas en el detalle: desde "se enfermó"
  const ACTION_LOOPS = 2; // las animaciones de acción se repiten para que se lleguen a ver
  // (v1.12) Ícono de cada cuidado (ui/icons.js): lo muestra la granja si no puede dibujar la animación.
  const ACTION_ICON = { feed: 'feed', play: 'play', clean: 'clean', medicine: 'medicine', pet: 'heart' };

  function el(tag, id, parent) {
    const e = document.createElement(tag);
    if (id) e.id = id;
    if (parent) parent.appendChild(e);
    return e;
  }

  function levelFor(v) {
    if (v >= 70) return 'ok';
    if (v >= 40) return 'mid';
    return 'low';
  }

  const displayName = (species) => window.Notices.displayName(species);

  function formatAge(min) {
    const h = Math.floor(min / 60);
    if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
    return `${h}h ${Math.floor(min % 60)}m`;
  }

  const screen = {
    // Muestra la mascota elegida en la granja (farm.activePetId); las acciones se aplican sólo a ella.
    async enter({ engine, farm, GS, Core, sim }) {
      this.engine = engine; this.farm = farm; this.GS = GS; this.Core = Core; this.sim = sim;
      this.state = GS.activePet(farm);
      this.shownNotice = null;
      const token = this.token = {};

      const bg = await window.loadImage(new URL('../assets/backgrounds/detail_digivice.png', window.location.href).href);
      if (this.token !== token) return;
      this.bg = bg;
      await this.loadSprite();
      if (this.token !== token) return;

      this.buildDom();
      engine.requestRender();
    },

    exit() {
      this.token = null;
      if (window.JogressDialog) window.JogressDialog.close(); // (v1.10) no deja la ventana colgada al salir
      [this.hud, this.buttons, this.bubble].forEach((e) => e && e.remove());
      this.hud = this.buttons = this.bubble = this.bars = null;
      clearTimeout(this.bubbleTimer);
    },

    async loadSprite() {
      const token = this.token;
      const { sheet, frames } = await window.loadSpeciesSprite(this.state.species);
      if (this.token !== token) return;
      this.sheet = sheet;
      this.frames = frames;
      this.scale = null; // se calcula en render, cuando el HUD ya está en el DOM
      this.anim = window.createAnimator(frames, 'idle');
    },

    // HUD mínimo: nombre/etapa + estados + edad en una línea, y 4 barras finas con ícono.
    buildDom() {
      const hud = el('div', 'hud', document.body);
      const status = el('div', 'status', hud);
      this.statusName = el('span', 'status-name', status);
      this.statusStage = el('span', 'status-stage', status);
      this.statusTrait = el('span', 'status-trait', status);
      this.statusFlags = el('span', 'status-flags', status);
      this.statusAge = el('span', 'status-age', status);
      // Progreso: vínculo (izquierda) y próxima evolución (derecha).
      const prog = el('div', 'progress', hud);
      this.bondEl = el('div', 'bond', prog);
      this.bondEl.innerHTML = window.Icons.svg('heart', 10);
      this.bondLevel = el('span', null, this.bondEl);
      this.bondBar = el('span', null, Object.assign(el('div', null, this.bondEl), { className: 'bar' }));
      this.evoEl = el('div', 'evo', prog);
      el('span', null, this.evoEl).textContent = 'EVO';
      this.evoBar = el('span', null, Object.assign(el('div', null, this.evoEl), { className: 'bar' }));
      this.evoText = el('span', null, this.evoEl);
      // (v1.22) En evolución manual, un click reanuda el crecimiento natural (sin botones nuevos).
      this.evoEl.onclick = () => this.resumeGrowth();
      const stats = el('div', 'stats', hud);
      hud.insertBefore(stats, prog);
      this.bars = {};
      this.statEls = {};
      BARS.forEach(({ key, icon }) => {
        const stat = this.statEls[key] = el('div', null, stats);
        stat.className = 'stat';
        stat.title = t('stat.' + key);
        stat.innerHTML = window.Icons.svg(icon, 14);
        const bar = el('div', null, stat);
        bar.className = 'bar';
        this.bars[key] = el('span', null, bar);
      });
      this.hud = hud;
      this.buttons = el('div', 'buttons', document.body);
      this.bubble = el('div', 'bubble', document.body);
      this.renderButtons();
      this.updateHud();
    },

    renderButtons() {
      if (!this.buttons) return;
      this.buttons.innerHTML = '';
      this.buttonEls = {};
      this.shownDead = this.state.dead;
      const mk = (icon, title, fn, text) => {
        const b = el('button', null, this.buttons);
        b.innerHTML = window.Icons.svg(icon, 18);
        if (text) el('span', null, b).textContent = text;
        b.title = title;
        b.onclick = () => { fn(); if (!b.classList.contains('blocked')) this.sparkle(b); };
        return b;
      };
      if (this.state.dead) {
        mk('egg', t('btn.restartTitle'), () => this.restart(), t('btn.restart'));
        this.jogressKey = ''; // (v1.10) una mascota muerta no tiene Jogress
        return;
      }
      BUTTONS.forEach(({ action, icon, key }) => {
        this.buttonEls[action] = mk(icon, `${label(action)} (${key.slice(-1)})`, () => this.doAction(action));
      });
      // (v1.10) Jogress: el botón sólo existe mientras haya una pareja lista (ver core/jogress.js).
      const partners = this.jogressPartners();
      const awaken = this.awakenRecipe();
      this.jogressKey = this.jogressKeyNow(partners, awaken);
      if (partners.length) mk('star', t('jogress.button'), () => this.openJogress());
      // (v1.15) Despertar (Sakuyamon → Modo Miko): igual, sólo con la amistad al máximo.
      if (awaken) mk('star', t(awaken.key + '.button'), () => this.openAwaken());
    },

    // Receta de despertar disponible ahora para esta mascota (null si ninguna).
    awakenRecipe() {
      if (!window.Jogress || !this.farm || !this.state) return null;
      const c = window.Jogress.canAwaken(this.farm, this.state.id);
      return c.ok ? c.recipe : null;
    },
    jogressKeyNow(partners, awaken) {
      return this.keyOf(partners || this.jogressPartners()) + '|' + ((awaken === undefined ? this.awakenRecipe() : awaken) || { to: '' }).to;
    },

    openAwaken() {
      const awaken = this.awakenRecipe();
      if (!awaken || !window.JogressDialog) return;
      window.JogressDialog.open({ farm: this.farm, pet: this.state, awaken, onDone: (r) => this.afterJogress(r) });
    },

    // Parejas con las que esta mascota puede hacer Jogress ahora (vacío si ninguna).
    jogressPartners() {
      return window.Jogress && this.farm && this.state ? window.Jogress.partnersOf(this.farm, this.state) : [];
    },
    keyOf(partners) { return partners.map((p) => p.id).join(','); },

    openJogress() {
      const partners = this.jogressPartners();
      if (!partners.length || !window.JogressDialog) return;
      window.JogressDialog.open({ farm: this.farm, pet: this.state, partners, onDone: (r) => this.afterJogress(r) });
    },

    // Resultado de la confirmación. Si falló, nada cambió: se avisa y se revisa el botón.
    afterJogress(r) {
      if (!r || !r.ok) {
        const FAIL = { state: 'jogress.fail.state', friendship: 'jogress.fail.friendship', missing: 'jogress.fail.missing', save: 'jogress.fail.save', busy: 'jogress.fail.busy' };
        // (v1.15) El despertar usa el mismo aviso salvo "missing" y "state", que hablan de dos.
        const solo = { state: 'miko.fail.state', missing: 'miko.fail.state' };
        this.toast(t((r && r.awaken && solo[r.reason]) || FAIL[r && r.reason] || 'jogress.fail.default'));
        this.renderButtons();
        return;
      }
      // La granja ya cambió (ver Jogress.perform): se vuelve a ella, que sincroniza las vistas y
      // sigue al Omnimon.
      this.engine.setScreen('farm');
      if (window.farmScreen && window.farmScreen.afterJogress) window.farmScreen.afterJogress(r);
    },

    sparkle(target) {
      target.classList.remove('sparkle');
      void target.offsetWidth;
      target.classList.add('sparkle');
    },

    // Globo de diálogo junto a la cabeza del Digimon (la posición se ajusta en render).
    toast(msg) {
      if (!this.bubble || !msg) return;
      this.bubble.textContent = msg;
      this.bubble.classList.add('show');
      clearTimeout(this.bubbleTimer);
      this.bubbleTimer = setTimeout(() => this.bubble && this.bubble.classList.remove('show'), BUBBLE_MS);
      this.engine.requestRender();
    },

    placeBubble(spriteX, spriteY, spriteW, hudBottom, width) {
      const b = this.bubble;
      if (!b || !b.classList.contains('show')) return;
      const bw = b.offsetWidth, bh = b.offsetHeight;
      const left = Math.max(4, Math.min(width - bw - 4, spriteX + spriteW / 2 + 16));
      const top = Math.max(hudBottom + 4, spriteY + 8 - bh);
      b.style.left = `${left}px`;
      b.style.top = `${top}px`;
    },

    updateHud() {
      if (!this.bars) return;
      const s = this.state;
      // Cambió la amistad, la especie o la granja: el botón de Jogress se reevalúa (v1.10).
      if (this.shownDead !== s.dead || this.jogressKey !== this.jogressKeyNow()) this.renderButtons();

      BARS.forEach(({ key }) => {
        const v = Math.max(0, Math.min(100, s[key] ?? 0));
        this.bars[key].style.width = `${v}%`;
        this.bars[key].className = levelFor(v);
      });

      this.statusName.textContent = window.Notices.label(s, this.farm.pets);
      this.statusStage.textContent = s.stage;
      // Rasgo de personalidad: discreto, con la explicación en el tooltip.
      const trait = window.PetBehavior.PERSONALITIES[s.personality] && s.personality;
      this.statusTrait.textContent = trait ? t('trait.' + trait) : '';
      this.statusTrait.title = trait ? `${t('trait.' + trait)}: ${t('trait.' + trait + '.hint')}` : '';
      const flags = [];
      if (s.dead) flags.push(['tomb']);
      if (s.sleeping) flags.push(['zz']);
      if (s.sick) flags.push(['sick']);
      if (s.poop) flags.push(['poop', s.poop]);
      if (Object.keys(s.calls || {}).length) flags.push(['call']);
      if (s.careMistakes) flags.push(['mistake', s.careMistakes]);
      // (v1.19) De visita: el sendero, y dónde está en el tooltip (los cuidados llegan igual, esté donde esté).
      // (v1.20) El sendero sólo si está de visita (no si vive en la Granja Pradera); dónde está, si no es la DigiFarm.
      const fsx = window.farmScreen, loc = fsx && fsx.locOf && this.farm ? fsx.locOf(s.id) : 'home';
      if (window.Horizons && this.farm && window.Horizons.awayOf(this.farm, s.id)) flags.unshift(['trail']);
      this.statusFlags.innerHTML = flags.map(([icon, n]) => window.Icons.svg(icon, 12) + (n > 1 ? `<b>${n}</b>` : '')).join('');
      this.statusFlags.title = loc !== 'home' ? `${t('detail.where')}: ${t(`farm.where.${loc}`)}` : '';
      const speed = this.sim.speed > 1 ? ` ×${this.sim.speed}` : '';
      this.statusAge.textContent = formatAge(s.ageMinutes) + speed;
      this.statusAge.title = `${s.weight}g · ${t('detail.generation', { n: s.generation })}`;

      const level = this.Core.bondLevel(s);
      this.bondLevel.textContent = t('detail.bondLevel', { n: level });
      this.bondBar.style.width = `${Math.round(this.Core.bondProgress(s) * 100)}%`;
      this.bondEl.title = t('detail.bondTitle', { n: s.bond || 0 });
      const evo = this.Core.evolutionInfo(s);
      this.evoEl.classList.toggle('final', !!evo.final);
      this.evoBar.style.width = evo.final ? '100%' : `${Math.round(evo.progress * 100)}%`;
      this.evoText.textContent = evo.final ? t('detail.evoFinal')
        : evo.manual ? t('detail.evoManual')
        : evo.locked ? t('detail.evoLocked')
        : evo.minutesLeft > 0 ? formatAge(evo.minutesLeft) : t('detail.evoSoon');
      this.evoEl.title = evo.final ? t('detail.evoFinalTitle') : evo.manual ? t('detail.evoManualTitle') : t('detail.evoTitle');
      this.evoEl.style.cursor = evo.manual ? 'pointer' : '';

      if (!s.dead) {
        // Bloqueado = atenuado pero clickeable, para que el click muestre el motivo.
        BUTTONS.forEach(({ action, key }) => {
          const b = this.buttonEls[action];
          const reason = this.Core.blockedReason(s, action);
          b.classList.toggle('blocked', !!reason);
          b.title = reason ? `${label(action)}: ${reason}` : `${label(action)} (${key.slice(-1)})`;
        });
        if (this.buttonEls.sleep.dataset.icon !== String(s.sleeping)) {
          this.buttonEls.sleep.innerHTML = window.Icons.svg(s.sleeping ? 'wake' : 'sleep', 18);
          this.buttonEls.sleep.dataset.icon = String(s.sleeping);
        }
        this.buttonEls.sleep.title = `${t(s.sleeping ? 'btn.wake' : 'btn.sleep')} (3)`;
      }
    },

    // (v1.12) Anota la animación de una acción en el registro compartido (core/sharedActions.js): la
    // misma que sigue la granja. steps: [{ anim, times }] en orden; la especie sin esa animación usa
    // celebrate (o idle). icon: su significado, para donde la animación no se puede mostrar.
    share(kind, steps, icon) {
      if (!this.frames || !window.SharedActions) return null;
      return window.SharedActions.start(this.state, kind, steps, this.frames, performance.now(), { icon });
    },

    doAction(name) {
      const r = this.Core.act(this.state, name);
      this.toast(r.ok ? r.msg : r.reason);
      // Sonido sólo si la acción se hizo (comer, jugar, limpiar, acariciar: audio/audioManager.js).
      if (r.ok && window.audioManager && window.AudioManager.SFX[name]) window.audioManager.play(name);
      // La respuesta a una acción del jugador no la pisa un evento menor (popó, sueño) un segundo después.
      this.shownNotice = { priority: 3, until: performance.now() + BUBBLE_MS };
      if (r.anim) {
        // Jugar alterna con "attack" en las especies que lo tienen (no se inventa ninguna animación).
        const anim = r.anim === 'play' && this.anim.has('attack') && Math.random() < 0.5 ? 'attack' : r.anim;
        const bondUp = (r.events || []).includes('bondUp');
        // (v1.12) Una sola acción visual, compartida con la granja: la animación del cuidado y, si subió
        // el vínculo, la celebración a continuación (la cadena completa sigue al cambiar de pantalla).
        const steps = [{ anim, times: ACTION_LOOPS }];
        if (bondUp) steps.push({ anim: 'celebrate', times: 2 });
        this.share(name, steps, ACTION_ICON[name] || 'heart');
      }
      this.updateHud();
      this.GS.saveState(this.state);
    },

    async restart() {
      this.GS.newGame(this.state);
      await this.loadSprite();
      this.renderButtons();
      this.updateHud();
      this.toast(t('farm.newborn'));
    },

    // (v1.22) Reanudar el crecimiento natural de una en evolución manual, con confirmación (y si va a evolucionar ya, lo
    // dice). Lo mismo que el botón del Núcleo de Evolución.
    resumeGrowth() {
      const s = this.state, info = this.Core.evolutionInfo(s);
      if (info.final || !info.manual || s.dead) return;
      const name = window.Notices.label(s, this.farm.pets);
      if (!confirm(this.Core.resumeTarget(s) ? t('detail.evoResumeNow', { name }) : t('detail.evoResume', { name }))) return;
      this.Core.setEvolutionMode(s, 'auto');
      this.GS.saveFarm(this.farm);
      this.updateHud();
    },

    // Mismo criterio que la granja (ui/notices.js): un aviso a la vez, el más importante.
    // Los de esta mascota se muestran como siempre; de las otras sólo los importantes
    // (enfermó, error, evolución, muerte…) y con su nombre, para saber de quién son.
    async onStateChange(byPet) {
      byPet = byPet || {};
      // Se eligió otra o se quitó esta desde el panel admin: pasa a mostrar la elegida.
      const active = this.GS.activePet(this.farm);
      if (active !== this.state) {
        this.state = active;
        this.shownNotice = null;
        await this.loadSprite();
        this.renderButtons();
      }
      const events = byPet[this.state.id] || [];
      this.updateHud();
      const now = performance.now();
      const others = {};
      for (const id of Object.keys(byPet)) if (id !== this.state.id) others[id] = byPet[id];
      const other = window.Notices.pickAcross(others, this.farm.pets);
      const own = window.Notices.pick(events);
      const show = own && (!other || own.priority >= other.notice.priority) ? { n: own, text: own.text(this.state) }
        : other && other.notice.priority >= OTHER_PET_MIN_PRIORITY ? { n: other.notice, text: `${window.Notices.label(other.pet, this.farm.pets)}: ${other.notice.text(other.pet)}` }
        : null;
      if (show && window.Notices.canReplace(this.shownNotice, show.n, now)) {
        this.shownNotice = Object.assign({}, show.n, { until: now + BUBBLE_MS });
        this.toast(show.text);
      }
      if (events.includes('evolved')) await this.loadSprite();
      // (v1.12) La reacción (evolución, eclosión) también es compartida: con la especie nueva ya cargada.
      if (own && own.anim) this.share('notice', [{ anim: own.anim, times: 2 }], own.icon);
    },

    // Cambio de idioma (i18n.js): rearma botones y tooltips. El globo que ya está a la vista queda.
    onLangChange() {
      if (!this.bars) return;
      for (const { key } of BARS) this.statEls[key].title = t('stat.' + key);
      this.renderButtons();
      this.updateHud();
    },

    onPointerDown() { this.engine.setScreen('farm'); },

    onKeyDown(e) {
      if (e.code === 'Escape') { this.engine.setScreen('farm'); return; }
      const btn = BUTTONS.find((b) => b.key === e.code);
      if (btn && !this.state.dead) this.doAction(btn.action);
    },

    render(ctx, { width, height, now }) {
      if (this.bg) {
        const cropH = Math.max(1, this.bg.height - BG_BOTTOM_CUT);
        const s = Math.max(width / this.bg.width, height / cropH);
        const dw = this.bg.width * s, dh = cropH * s;
        ctx.drawImage(this.bg, 0, 0, this.bg.width, cropH, (width - dw) / 2, (height - dh) / 2, dw, dh);
      }
      if (!this.sheet || !this.anim) return;
      const { dead, sleeping } = this.state;
      // Dormido: anima "sleep" si la especie lo tiene; si no, congela el frame y dibuja zz.
      const sleepAnim = sleeping && this.anim.has('sleep');
      if (sleepAnim && this.anim.currentName !== 'sleep') this.anim.play('sleep');
      if (!sleeping && this.anim.currentName === 'sleep') this.anim.play('idle');
      if (!dead && (!sleeping || sleepAnim)) this.anim.update(now);
      // (v1.12) Una acción en curso (empezada acá o en la granja) se dibuja desde el reloj compartido:
      // sigue desde donde iba al volver de la granja, y termina a la misma hora en las dos pantallas.
      const shared = window.SharedActions && window.SharedActions.current(this.state, now);
      const rect = (shared && window.SharedActions.rectAt(shared, this.frames, now)) || this.anim.currentRect();
      if (!rect) return;
      // En coordenadas del canvas (la ventana tiene el marco alrededor).
      const hudBottom = this.hud ? this.hud.getBoundingClientRect().bottom - ctx.canvas.getBoundingClientRect().top : 0;
      if (!this.scale || this.scaleFor !== `${height}:${hudBottom}`) {
        this.scale = fitScale(this.frames, height - SPRITE_BOTTOM - hudBottom - HUD_MARGIN);
        this.scaleFor = `${height}:${hudBottom}`;
      }
      const w = rect.w * this.scale, h = rect.h * this.scale;
      const x = Math.round((width - w) / 2), y = Math.round(height - h - SPRITE_BOTTOM);
      ctx.save();
      if (dead) { ctx.filter = 'grayscale(1)'; ctx.globalAlpha = 0.6; }
      ctx.drawImage(this.sheet, rect.x, rect.y, rect.w, rect.h, x, y, w, h);
      ctx.restore();
      if (sleeping && !sleepAnim) window.Icons.draw(ctx, 'zz', Math.round(x + w / 2 + 20), y, 3);
      this.placeBubble(x, y, w, hudBottom, width);
    }
  };

  window.detailScreen = screen;
})();
