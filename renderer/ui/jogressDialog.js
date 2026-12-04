// Ventana de confirmación de la Jogress Evolution (v1.10). Sólo muestra y espera: NO cambia la
// granja. Cancelar, Esc o tocar el fondo la cierran sin llamar a Jogress.perform. Sólo el botón
// "Comenzar" ejecuta la fusión, y perform() vuelve a validar todo en ese momento.
//
//   JogressDialog.open({ farm, pet, partners, onDone })
//     onDone(resultado) se llama después de confirmar (ver Jogress.perform) con { ok, reason, … }.
//   JogressDialog.open({ farm, pet, awaken: recipe, onDone })   (v1.15, despertar de una mascota)
//     Mismo diálogo para Jogress.performAwaken: sin pareja ni contador; los textos salen de
//     `<recipe.key>.*` en i18n (ej. miko.title).
(function () {
  const t = (k, p) => window.I18n.t(k, p);
  const nameOf = (species) => window.Notices.displayName(species);
  let root = null;
  let opened = null; // { farm, pet, partners, chosen, awaken, onDone }

  // Dibuja el primer frame del parado de una especie en un canvas (sin esperar a la granja).
  function drawSprite(canvas, species) {
    if (!canvas || !window.loadSpeciesSprite) return;
    window.loadSpeciesSprite(species).then(({ sheet, frames }) => {
      const r = frames.idle[0];
      const g = canvas.getContext('2d');
      const k = Math.min(canvas.width / r.w, canvas.height / r.h);
      const w = r.w * k, h = r.h * k;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(sheet, r.x, r.y, r.w, r.h, (canvas.width - w) / 2, canvas.height - h, w, h);
    }).catch(() => { /* sin imagen: el nombre alcanza */ });
  }

  function side(extraClass) {
    const f = document.createElement('figure');
    f.className = 'jog-side' + (extraClass ? ' ' + extraClass : '');
    const c = document.createElement('canvas');
    c.width = 96; c.height = 96;
    const cap = document.createElement('figcaption');
    const tag = document.createElement('span');
    tag.className = 'jog-tag';
    f.append(c, cap, tag);
    return { f, c, cap, tag };
  }

  function build() {
    root = document.createElement('div');
    root.id = 'jogress-dialog';
    root.className = 'jogress-dialog';
    root.hidden = true;
    root.innerHTML = '<div class="jogress-card" role="dialog" aria-modal="true" aria-labelledby="jog-title">'
      + '<h2 id="jog-title"></h2><p class="jog-body"></p><div class="jog-pick"></div>'
      + '<div class="jog-visual"></div><p class="jog-counts"><span class="jog-before"></span><span class="jog-after"></span></p>'
      + '<div class="jog-actions"><button type="button" class="jog-cancel"></button><button type="button" class="jog-begin"></button></div>'
      + '</div>';
    document.body.appendChild(root);
    root.addEventListener('click', (e) => { if (e.target === root) close(); });
    root.querySelector('.jog-cancel').addEventListener('click', close);
    root.querySelector('.jog-begin').addEventListener('click', confirm);
  }

  function renderContent() {
    const { farm, chosen, partners, awaken } = opened;
    const k = awaken ? awaken.key : 'jogress';
    root.querySelector('#jog-title').textContent = t(k + '.title');
    root.querySelector('.jog-body').textContent = t(k + '.body');
    root.querySelector('.jog-cancel').textContent = t('jogress.cancel');
    root.querySelector('.jog-begin').textContent = t(k + '.begin');

    // Varias parejas posibles: se elige con cuál (no se consume a nadie más).
    const pick = root.querySelector('.jog-pick');
    pick.innerHTML = '';
    if (partners.length > 1) {
      const title = document.createElement('div');
      title.textContent = t('jogress.pick');
      pick.appendChild(title);
      for (const p of partners) {
        const lab = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'radio'; input.name = 'jog-partner'; input.checked = p === chosen;
        input.addEventListener('change', () => { opened.chosen = p; renderVisual(); });
        lab.append(input, ` ${nameOf(p.species)} #${p.num}`);
        pick.appendChild(lab);
      }
    }
    pick.hidden = partners.length <= 1;

    renderVisual();

    // El despertar no cambia cuántos hay en la granja: sin contador.
    root.querySelector('.jog-counts').hidden = !!awaken;
    const before = farm.pets.length;
    root.querySelector('.jog-before').textContent = t('jogress.countBefore', { n: before });
    root.querySelector('.jog-after').textContent = t('jogress.countAfter', { n: before - 1 });
  }

  // Los dos participantes, el resultado y su amistad máxima.
  function renderVisual() {
    const { pet, chosen, awaken } = opened;
    const max = window.Jogress.maxBond();
    const visual = root.querySelector('.jog-visual');
    visual.innerHTML = '';
    const a = side(), b = side(), res = side('jog-result');
    const put = (s, p) => {
      s.cap.textContent = `${nameOf(p.species)}`;
      s.tag.textContent = (p.bond || 0) >= max ? t('jogress.friendMax') : '';
      drawSprite(s.c, p.species);
    };
    const to = awaken ? awaken.to : window.Jogress.recipeFor(pet.species, chosen.species).to;
    res.cap.textContent = nameOf(to);
    drawSprite(res.c, to);
    const arrow = (txt) => { const s = document.createElement('span'); s.className = 'jog-arrow'; s.textContent = txt; return s; };
    put(a, pet);
    if (awaken) { visual.append(a.f, arrow('→'), res.f); return; }
    put(b, chosen);
    visual.append(a.f, arrow('+'), b.f, arrow('→'), res.f);
  }

  function confirm() {
    if (!opened) return;
    const { farm, pet, chosen, awaken, onDone } = opened;
    const begin = root.querySelector('.jog-begin');
    begin.disabled = true; // un solo clic ejecuta; el resto lo cubre el guard de Jogress.perform
    const save = { save: (f) => window.GameState.saveFarm(f) };
    const r = awaken ? window.Jogress.performAwaken(farm, pet.id, save) : window.Jogress.perform(farm, pet.id, chosen.id, save);
    close();
    if (onDone) onDone(r);
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  }

  function open({ farm, pet, partners, awaken, onDone }) {
    if (!awaken && (!partners || !partners.length)) return false;
    if (!root) build();
    partners = awaken ? [] : partners.slice();
    opened = { farm, pet, partners, chosen: partners[0] || null, awaken: awaken || null, onDone };
    root.querySelector('.jog-begin').disabled = false;
    renderContent();
    root.hidden = false;
    root.querySelector('.jog-cancel').focus();
    document.addEventListener('keydown', onKey, true);
    return true;
  }

  function close() {
    if (root) root.hidden = true;
    opened = null;
    document.removeEventListener('keydown', onKey, true);
  }

  window.JogressDialog = { open, close, isOpen: () => !!opened };
})();
