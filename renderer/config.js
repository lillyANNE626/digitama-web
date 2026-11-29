// Configuración de la app (v1.8): versión y enlaces externos opcionales del panel "Acerca de".
// Un enlace vacío no se muestra. Sólo se aceptan direcciones https:// (ver platform.js). No hay
// SDK, API, pagos ni recompensas: son enlaces comunes que se abren en el navegador.
window.APP_CONFIG = {
  name: 'DigitaMagochi',
  version: '1.8.0',
  music: false,       // música de fondo; build:web la pone en false (la web no incluye el OST)
  devTools: false,    // panel admin (Ctrl+Shift+A, botón en Ajustes) y Ctrl+Shift+S (acelerar el tiempo).
                     // build:web lo pone en false y además saca el panel del sitio publicado.
  links: {
    instagram: '',   // ej. 'https://www.instagram.com/tu_usuario'
    kofi: '',        // ej. 'https://ko-fi.com/tu_usuario'
    feedback: ''     // ej. 'https://forms.gle/…' o la página de issues del repositorio
  }
};
