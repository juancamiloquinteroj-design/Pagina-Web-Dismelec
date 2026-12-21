// DISMELEC -- sonido de notificación ("ding" de dos notas), sin archivos:
// se genera con Web Audio. Los navegadores solo dejan sonar después de que
// la persona haya hecho clic o tecleado algo en la página.
const SONIDO = (() => {
  const CLAVE = 'dismelec-sonido';
  let ctx = null, ultimo = 0, salida = null;
  const activo = () => { try { return localStorage.getItem(CLAVE) !== 'no'; } catch { return true; } };
  function preparar() {
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A();
      // compresor + ganancia: suena fuerte sin distorsionar
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 6; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.15;
      salida = ctx.createGain(); salida.gain.value = 1.6; comp.connect(salida).connect(ctx.destination); salida = comp;
    }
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
    o.connect(g).connect(salida || c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  // Suena como máximo una vez cada 1,5 s aunque lleguen varios mensajes juntos
  function tocar(forzar = false) {
    if ((!activo() && !forzar) || Date.now() - ultimo < 1500) return;
    const c = preparar(); if (!c || c.state !== 'running') return;
    ultimo = Date.now();
    const t = c.currentTime + 0.01;
    nota(c, 880, t, 0.26, 0.55); nota(c, 1760, t, 0.14, 0.12);
    nota(c, 1318.5, t + 0.13, 0.45, 0.5); nota(c, 2637, t + 0.13, 0.2, 0.1);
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

// Avisos temporales abajo a la derecha (mensajes del equipo y de clientes).
// AVISO.mostrar({clave, etiqueta, avatar (html), titulo, sub, texto, alClic})
const AVISO = (() => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DURA = 8000, MAX = 3;
  function caja() {
    let c = document.getElementById('avisos-flotantes');
    if (!c) { c = document.createElement('div'); c.id = 'avisos-flotantes'; c.className = 'av-pila'; c.setAttribute('aria-live', 'polite'); document.body.appendChild(c); }
    return c;
  }
  function cerrar(t) { if (!t.isConnected || t.classList.contains('sale')) return; t.classList.add('sale'); setTimeout(() => t.remove(), 220); }
  // El mensaje tal cual: sticker como imagen, solo emojis en grande, texto en 2 líneas
  const soloEmojis = (s) => /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s){1,12}$/u.test(s) && /\p{Extended_Pictographic}/u.test(s);
  function cuerpo(o) {
    const stk = o.sticker || (typeof STK !== 'undefined' && STK.de(o.texto));
    if (stk) return `<span class="av-stk">${STK.img(stk)}</span>`;
    const t = String(o.texto || '').trim();
    return `<em${soloEmojis(t) ? ' class="grande"' : ''}>${esc(t.length > 160 ? `${t.slice(0, 160)}…` : t)}</em>`;
  }
  // Notificación de Windows/sistema cuando la página no está a la vista.
  // El permiso se pide una sola vez, con el primer clic en la página.
  const puede = () => 'Notification' in window && Notification.permission === 'granted';
  function pedir() {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    try { Notification.requestPermission().catch(() => {}); } catch {}
  }
  document.addEventListener('pointerdown', pedir, { once: true, passive: true });
  function sistema(o) {
    if (!puede() || (document.visibilityState === 'visible' && document.hasFocus())) return;
    const stk = o.sticker || (typeof STK !== 'undefined' && STK.de(o.texto));
    const base = location.href.replace(/[^/]*([?#].*)?$/, '');
    try {
      const n = new Notification(`${o.titulo}${o.sub ? ` · ${o.sub}` : ''}`, {
        body: stk ? '🖼️ Sticker' : String(o.texto || '').slice(0, 180), tag: o.clave || undefined, renotify: true,
        icon: stk ? `${base}assets/img/stickers/${stk}.webp` : `${base}assets/img/favicon-192.png`,
      });
      n.onclick = () => { window.focus(); n.close(); if (o.alClic) o.alClic(); };
    } catch {}
  }
  function mostrar(o) {
    sistema(o);
    const c = caja();
    if (o.clave) c.querySelectorAll('.av-toast').forEach((x) => { if (x.dataset.clave === o.clave) x.remove(); });
    const t = document.createElement('div');
    t.className = 'av-toast'; t.setAttribute('role', 'status'); if (o.clave) t.dataset.clave = o.clave;
    t.innerHTML = `<div class="av-cab"><span>${esc(o.etiqueta || 'Mensaje nuevo')}</span><button type="button" class="av-x" aria-label="Cerrar aviso">×</button></div>
      <button type="button" class="av-cuerpo">${o.avatar || ''}<span class="av-t"><b>${esc(o.titulo)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}${cuerpo(o)}</span></button><i class="av-barra" style="animation-duration:${DURA}ms"></i>`;
    t.querySelector('.av-x').addEventListener('click', () => cerrar(t));
    t.querySelector('.av-cuerpo').addEventListener('click', () => { cerrar(t); if (o.alClic) o.alClic(); });
    // se pausa mientras el mouse está encima
    let resta = DURA, desde = Date.now(), reloj = setTimeout(() => cerrar(t), resta);
    t.addEventListener('mouseenter', () => { clearTimeout(reloj); resta -= Date.now() - desde; t.classList.add('quieto'); });
    t.addEventListener('mouseleave', () => { desde = Date.now(); reloj = setTimeout(() => cerrar(t), Math.max(1500, resta)); t.classList.remove('quieto'); });
    c.appendChild(t);
    const l = c.querySelectorAll('.av-toast:not(.sale)'); if (l.length > MAX) cerrar(l[0]);
  }
  return { mostrar, sistema };
})();
