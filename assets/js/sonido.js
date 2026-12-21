// DISMELEC -- sonido de notificación ("ding" de dos notas), sin archivos:
// se genera con Web Audio. Los navegadores solo dejan sonar después de que
// la persona haya hecho clic o tecleado algo en la página.
const SONIDO = (() => {
  const CLAVE = 'dismelec-sonido';
  let ctx = null, ultimo = 0;
  const activo = () => { try { return localStorage.getItem(CLAVE) !== 'no'; } catch { return true; } };
  function preparar() {
    if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, preparar, { passive: true }));
  function nota(c, f, t0, dur, vol) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  // Suena como máximo una vez cada 1,5 s aunque lleguen varios mensajes juntos
  function tocar(forzar = false) {
    if ((!activo() && !forzar) || Date.now() - ultimo < 1500) return;
    const c = preparar(); if (!c || c.state !== 'running') return;
    ultimo = Date.now();
    const t = c.currentTime + 0.01;
    nota(c, 880, t, 0.22, 0.16); nota(c, 1760, t, 0.12, 0.03);
    nota(c, 1318.5, t + 0.12, 0.38, 0.14); nota(c, 2637, t + 0.12, 0.18, 0.025);
  }
  function cambiar() {
    const si = !activo();
    try { localStorage.setItem(CLAVE, si ? 'si' : 'no'); } catch {}
    if (si) tocar(true);
    return si;
  }
  const icono = () => (activo() ? '🔔' : '🔕');
  const titulo = () => (activo() ? 'Sonido de mensajes activado (clic para silenciar)' : 'Sonido de mensajes silenciado (clic para activar)');
  return { tocar, activo, cambiar, icono, titulo };
})();
