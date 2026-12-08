// (v1.20.2) Reloj para la ventana flotante de video (ui/floatWindow.js): con la pestaña de fondo, los setTimeout de la
// página se frenan a 1 por segundo; los de un worker no. Mensajes: ['set', id, ms] y ['clear', id]; avisa con el id.
const timers = new Map();
onmessage = (e) => {
  const [cmd, id, ms] = e.data;
  if (cmd === 'set') timers.set(id, setTimeout(() => { timers.delete(id); postMessage(id); }, ms));
  else { clearTimeout(timers.get(id)); timers.delete(id); }
};
