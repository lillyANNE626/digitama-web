// Avisos de eventos del core (PetCore.tick / act / applyOffline) para mostrar en pantalla.
// Una sola fuente para la granja y el detalle: de cada tanda de eventos se muestra sólo
// el más importante, y un aviso nuevo reemplaza al actual sólo si es igual o más importante.
(function () {
  // priority: mayor = más importante. anim: animación de FRAME_MAP a reproducir (si la especie la tiene).
  // text() arma el texto al mostrarse, en el idioma de ese momento (i18n.js).
  const t = (k, p) => window.I18n.t(k, p);
  const NOTICES = {
    died:        { priority: 7, icon: 'tomb',    text: () => t('notice.died') },
    // Eclosión: llega junto con 'evolved' y, al empatar, gana por venir primero (ver PetCore).
    hatched:     { priority: 6, icon: 'egg',     text: (s) => t('notice.hatched', { name: displayName(s.species) }), anim: 'celebrate' },
    evolved:     { priority: 6, icon: 'star',    text: (s) => t('notice.evolved', { name: displayName(s.species) }), anim: 'celebrate' },
    bondUp:      { priority: 5, icon: 'heart',   text: (s) => t('notice.bondUp', { n: window.PetCore.bondLevel(s) }), anim: 'celebrate' },
    careMistake: { priority: 5, icon: 'mistake', text: () => t('notice.careMistake') },
    sick:        { priority: 4, icon: 'sick',    text: () => t('notice.sick') },
    call:        { priority: 3, icon: 'call',    text: () => t('notice.call') },
    fellAsleep:  { priority: 2, icon: 'zz',      text: () => t('notice.fellAsleep') },
    poop:        { priority: 2, icon: 'poop',    text: () => t('notice.poop') },
    woke:        { priority: 1, icon: 'wake',    text: () => t('notice.woke') }
  };
  const DURATION_MS = 2600;

  // Nombre visible: el `name` de su regla (ej. MetalGreymon), "Digitama <su baby>" para un huevo,
  // o el id con cada palabra en mayúscula (sakuyamon_miko → Sakuyamon Miko).
  function displayName(species) {
    const rule = (window.EVOLUTION_RULES || {})[species] || {};
    if (rule.name) return rule.name;
    if (rule.egg && rule.branches) return `Digitama ${displayName(rule.branches[0].to)}`;
    return species.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  // El evento más importante de la tanda, o null si ninguno tiene aviso.
  function pick(events) {
    let best = null;
    for (const name of events || []) {
      const n = NOTICES[name];
      if (n && (!best || n.priority > best.priority)) best = Object.assign({ name }, n);
    }
    return best;
  }

  // Nombre para identificar a una mascota en un aviso: la especie, y su número si hay otra
  // de la misma especie en la granja (ej. "Tsunomon 2").
  function label(pet, pets) {
    const twin = (pets || []).some((p) => p !== pet && p.species === pet.species);
    return displayName(pet.species) + (twin ? ` ${pet.num}` : '');
  }

  // De los eventos de todas las mascotas en una tanda ({ petId: [...] }), el aviso más
  // importante y de quién es: { pet, notice } o null. A igual prioridad gana `preferId`.
  function pickAcross(byPet, pets, preferId) {
    let best = null;
    for (const pet of pets) {
      const n = pick((byPet || {})[pet.id]);
      if (!n) continue;
      if (!best || n.priority > best.notice.priority || (n.priority === best.notice.priority && pet.id === preferId)) best = { pet, notice: n };
    }
    return best;
  }

  // ¿`next` puede reemplazar al aviso `current` que todavía se está mostrando?
  function canReplace(current, next, now) {
    return !current || now >= current.until || next.priority >= current.priority;
  }

  window.Notices = { pick, pickAcross, label, canReplace, displayName, DURATION_MS };
})();
