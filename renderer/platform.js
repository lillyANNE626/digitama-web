// Plataforma (v1.8): el mismo renderer corre en Electron (ventana flotante de 400×400 con preload)
// y en un navegador desde un servidor estático. Acá se decide cuál es y se ajusta lo de afuera del
// juego; la lógica es una sola.
//   Electron: window.overlay existe (preload.js) → clase "desktop" en <html>.
//   Navegador: sin overlay → clase "web": la ventana se centra sobre un fondo oscuro y se escala
//   para entrar en la pantalla (en saltos parejos para que el pixel art no se deforme); los
//   controles de escritorio (opacidad de la ventana) se ocultan con .desktop-only. Debajo del marco va
//   el pie con la firma y los enlaces (.web-only), a tamaño de pantalla: no se escala con el juego.
(function () {
  const isElectron = !!(window.overlay && typeof window.overlay.getPrefs === 'function');
  const root = document.documentElement;
  root.classList.add(isElectron ? 'desktop' : 'web');

  const STAGE = 400; // px: ventana con su marco
  const FOOTER = 30; // px de pantalla (sin escalar) reservados debajo del marco para el pie de enlaces
  // Escala de la ventana en el navegador: entera o media cuando entra (1, 1.5, 2, 2.5, 3), y si la
  // pantalla es más chica que 400 px (celular), lo justo para entrar.
  function fitScale(w, h) {
    const room = Math.min(w - 16, h - 16 - FOOTER);
    if (room < STAGE) return Math.max(0.5, room / STAGE);
    return Math.min(3, Math.floor((room / STAGE) * 2) / 2);
  }
  function applyScale() {
    if (isElectron) return;
    root.style.setProperty('--stage-scale', String(fitScale(window.innerWidth, window.innerHeight)));
  }
  applyScale();
  window.addEventListener('resize', applyScale);

  // Enlace externo seguro: sólo https y sin acceso a esta ventana. En Electron, main.js los abre en
  // el navegador del sistema (setWindowOpenHandler).
  function safeUrl(u) {
    try { const url = new URL(String(u || '')); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
  }

  window.Platform = { isElectron, isWeb: !isElectron, fitScale, FOOTER, safeUrl, scale: () => Number(getComputedStyle(root).getPropertyValue('--stage-scale')) || 1 };
})();
