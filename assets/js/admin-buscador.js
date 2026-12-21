/* Buscador de la barra superior: módulos, proyectos y propuestas.
   Los proyectos ya están cargados; las propuestas se leen la primera vez que
   se usa el buscador. Ctrl + K lo abre desde cualquier módulo. */
(() => {
  const campo = document.getElementById('admin-buscar-modulo');
  if (!campo) return;
  const E = PY.esc, TOPE = 6, caja = document.createElement('div');
  let op = [], i = -1;
  caja.className = 'admin-hallazgos'; caja.id = 'admin-hallazgos'; caja.hidden = true;
  caja.setAttribute('role', 'listbox'); caja.setAttribute('aria-label', 'Resultados');
  campo.closest('.admin-topbar-search').append(caja);

  const texto = (...l) => l.filter(Boolean).join(' · ');
  function grupos(q) {
    const mods = [...[...document.querySelectorAll('.admin-sidebar-link:not([hidden])')].map((b) => ({ t: b.textContent.trim(), ir: () => adminIrAModulo(b.dataset.module) })),
      ...[...document.querySelectorAll('.admin-sidebar-sublink:not([hidden])')].map((b) => ({ t: b.textContent.trim(), ir: () => adminIrAModulo(b.dataset.sub, b.dataset.subTab) }))].filter((x) => PR.coincide(q, x.t));
    const proys = PA.proyectos().filter((p) => { const d = p.datos || {}; return PR.coincide(q, p.nombre, d.cliente, d.municipio, d.contrato); })
      .map((p) => ({ t: p.nombre, s: texto((p.datos || {}).cliente, (p.datos || {}).municipio), ir: () => PA.irA(p.id) }));
    const l = PP.propuestas(), props = (l || []).filter((p) => PR.coincide(q, p.numero, p.titulo, p.cliente, (p.contacto || {}).municipio))
      .map((p) => ({ t: p.titulo, s: texto(p.numero, p.cliente, (p.contacto || {}).municipio), v: PY.plata(p.total), e: PR.ESTADOS[p.estado], ir: () => PP.irA(p.id) }));
    return [['Módulos', mods], ['Proyectos', proys], ['Propuestas y presupuestos', props, !l]];
  }
  function pintar() {
    const q = campo.value.trim();
    op = [];
    const tope = q ? TOPE : 4; // sin escribir nada, muestra unas pocas opciones de cada grupo
    const h = grupos(q).map(([t, l, cargando]) => {
      if (!l.length && !cargando) return '';
      const filas = l.slice(0, tope).map((x) => { op.push(x); const k = op.length - 1; return `<button type="button" role="option" id="hallazgo-${k}" tabindex="-1" data-k="${k}"><span><strong>${E(x.t)}</strong>${x.s ? `<small>${E(x.s)}</small>` : ''}</span>${x.v ? `<b>${E(x.v)}<small>${E(x.e || '')}</small></b>` : ''}</button>`; }).join('');
      return `<h3>${t}</h3>${filas}${cargando ? '<p>Cargando…</p>' : l.length > tope ? `<p>Y ${l.length - tope} más. ${q ? 'Escribe algo más para precisar' : 'Escribe para buscar'}.</p>` : ''}`;
    }).join('');
    caja.innerHTML = h || `<p>Nada coincide con «${E(q)}».</p>`;
    caja.hidden = false; campo.setAttribute('aria-expanded', 'true');
    marcar(q && op.length ? 0 : -1);
  }
  function cerrar() { caja.hidden = true; op = []; i = -1; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); }
  function marcar(k) {
    i = k;
    caja.querySelectorAll('[data-k]').forEach((b) => { const si = +b.dataset.k === k; b.classList.toggle('act', si); b.setAttribute('aria-selected', String(si)); if (si) b.scrollIntoView({ block: 'nearest' }); });
    if (k >= 0) campo.setAttribute('aria-activedescendant', `hallazgo-${k}`); else campo.removeAttribute('aria-activedescendant');
  }
  async function abrir(k) {
    const x = op[k]; if (!x) return;
    campo.value = ''; cerrar(); campo.blur();
    try { await x.ir(); } catch (e) { console.error(e); alert('No se pudo abrir. Revisa la conexión e intenta de nuevo.'); }
  }

  campo.addEventListener('focus', () => { PP.cargar(); pintar(); });
  campo.addEventListener('input', pintar);
  campo.addEventListener('click', () => { if (caja.hidden) pintar(); });
  campo.addEventListener('blur', cerrar);
  campo.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { campo.value = ''; cerrar(); campo.blur(); return; }
    if (!op.length) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); marcar(i < 0 ? (ev.key === 'ArrowDown' ? 0 : op.length - 1) : (i + (ev.key === 'ArrowDown' ? 1 : -1) + op.length) % op.length); } else if (ev.key === 'Enter') { ev.preventDefault(); abrir(i); }
  });
  // mousedown no le quita el foco al campo; si no, la lista se cerraría antes del clic
  caja.addEventListener('mousedown', (ev) => ev.preventDefault());
  caja.addEventListener('click', (ev) => { const b = ev.target.closest('[data-k]'); if (b) abrir(+b.dataset.k); });
  addEventListener('dismelec-propuestas', () => { if (!caja.hidden) pintar(); });
  addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k' && campo.offsetParent && !document.querySelector('dialog[open]')) { ev.preventDefault(); campo.focus(); campo.select(); }
  });
})();
