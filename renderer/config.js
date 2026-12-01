// Configuración de la app (v1.8): versión y enlaces externos opcionales (Ajustes → Acerca de y, en
// la web, el pie debajo del marco).
// Un enlace vacío no se muestra. Sólo se aceptan direcciones https:// (ver platform.js). No hay
// SDK, API, pagos ni recompensas: son enlaces comunes que se abren en el navegador.
window.APP_CONFIG = {
  name: 'DigitaMagochi',
  version: '1.14.0',
  music: true,       // música de fondo (CC0, va también en la web); false: el juego no pide las pistas
  developer: 'Kumoware', // firma del desarrollador (Acerca de y, en la web, el pie bajo el marco)
  // (v1.9) Dirección pública del sitio web, con / al final: build:web arma con ella las etiquetas
  // para compartir el enlace (og:url, og:image). Vacía: el build no las agrega.
  siteUrl: 'https://lillyanne626.github.io/digitama-web/',
  devTools: false,    // panel admin (Ctrl+Shift+A, botón en Ajustes) y Ctrl+Shift+S (acelerar el tiempo).
                     // build:web lo pone en false y además saca el panel del sitio publicado.
  links: {
    instagram: '',   // ej. 'https://www.instagram.com/tu_usuario'
    kofi: 'https://ko-fi.com/F2Y62BGZP6',
    feedback: ''     // ej. 'https://forms.gle/…' o la página de issues del repositorio
  }
};
