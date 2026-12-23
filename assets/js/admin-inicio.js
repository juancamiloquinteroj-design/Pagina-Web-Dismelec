// DISMELEC -- Panel principal: tablero de "qué hay para hoy".
// No consulta la base de datos: usa lo que ya cargaron los módulos al entrar
// (PA proyectos + mensajes, PCO órdenes, PP propuestas) y se repinta cuando
// ellos avisan con un evento. Cada bloque sale solo si hay permiso (PERM).
const PI = (() => {
  const $ = (id) => document.getElementById(id);
  const E = PY.esc, N = PY.num;
  const raiz = () => $('pi-tablero');
  const puede = (k) => typeof PERM === 'undefined' || PERM.puede(k);
  const ACTIVOS = ['planeacion', 'ejecucion', undefined, ''];
  let listo = false, cola = 0, props = null, soltar = null;

  const fechaHoy = () => new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  const flecha = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  const ICO = {
    oc: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h6"/>',
    msg: '<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>',
    prop: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6"/><path d="M9 15l2 2 4-4"/>',
    proy: '<rect x="4" y="9" width="4" height="10"/><rect x="10" y="5" width="4" height="14"/><rect x="16" y="9" width="4" height="10"/>',
    reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  };
  const ico = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k]}</svg>`;

  // ---------------------------------------------------------- datos
  function datos() {
    const d = { proy: null, msgs: null, ords: null, props: null };
    if (puede('proyectos.ver') && typeof PA !== 'undefined') {
      d.proy = PA.proyectos().filter((p) => ACTIVOS.includes(p.estado)).map((p) => ({ p, r: PY.resumen(p) }));
      d.msgs = PA.mensajesSinLeer ? PA.mensajesSinLeer() : [];
    }
    if (puede('oc.ver') && typeof PCO !== 'undefined') d.ords = PCO.ordenes() || [];
    if (puede('presupuestos.ver')) d.props = props;
    return d;
  }
  const atrasado = (x) => x.r.total && ((x.r.restan != null && x.r.restan < 0 && x.r.real < 100) || Math.round(x.r.dif) < -2);
  const puedoAprobar = (o) => { if (!puede('oc.aprobar')) return false; const t = PERM.tope(); return !t || (o.moneda !== 'USD' && OC.totales(o).total <= t); };
  const venceProp = (p) => (p.estado === 'enviada' && N(p.vigencia) > 0 && PY.esIso(p.fecha) ? PY.iso(PY.ms(p.fecha) + N(p.vigencia) * 864e5) : '');

  // Lo que pide acción, lo más urgente primero
  function pendientes(d) {
    const l = [], hoy = PY.hoy();
    (d.ords || []).filter((o) => o.estado === 'pendiente' && puedoAprobar(o)).forEach((o) => l.push({ k: 'oc', peso: 1, ir: `oc:${o.id}`,
      t: `Aprobar ${o.numero || 'orden de compra'}`, s: [(o.proveedor || {}).nombre, OC.dinero((o.resumen || {}).total, o)].filter(Boolean).join(' · ') }));
    (d.msgs || []).forEach((m) => l.push({ k: 'msg', peso: 2, ir: `msg:${m.id}`,
      t: `${m.n > 1 ? `${m.n} mensajes` : 'Mensaje'} de ${m.nombre}`, s: m.ultimo ? `${m.ultimo.nombre ? `${m.ultimo.nombre}: ` : ''}${STK.resumen(m.ultimo.texto)}` : 'Cliente del portal' }));
    (d.ords || []).filter((o) => OC.vencida(o)).forEach((o) => l.push({ k: 'reloj', peso: 3, ir: `oc:${o.id}`, tarde: true,
      t: `${o.numero || 'Orden'}: entrega atrasada`, s: `${(o.proveedor || {}).nombre || ''} · debía llegar el ${PY.fLarga(o.entrega)}` }));
    (d.props || []).forEach((p) => { const v = venceProp(p); if (v && v < hoy) l.push({ k: 'prop', peso: 4, ir: `prop:${p.id}`,
      t: `Propuesta ${p.numero || ''} vencida sin respuesta`, s: `${p.titulo || ''}${p.cliente ? ` · ${p.cliente}` : ''} · venció el ${PY.fLarga(v)}` }); });
    (d.proy || []).filter(atrasado).forEach((x) => { const dif = Math.abs(Math.round(x.r.dif)); l.push({ k: 'proy', peso: 5, ir: `proy:${x.p.id}`, tarde: true,
      t: `${x.p.nombre}: atrasado`, s: x.r.restan != null && x.r.restan < 0 ? `La entrega era el ${PY.fLarga(x.r.fin)} y va en ${PY.pct(x.r.real)}` : `${dif} puntos por debajo de lo planeado` }); });
    return l.sort((a, b) => a.peso - b.peso);
  }

  // ---------------------------------------------------------- pintar
  function kpi(ir, n, t, s, alerta) {
    return `<button type="button" class="pi-kpi${alerta ? ' alerta' : ''}" data-pi="${ir}"><strong>${n}</strong><span>${t}</span>${s ? `<small>${s}</small>` : ''}</button>`;
  }
  function pintar() {
    cola = 0;
    const r = raiz(); if (!r || !listo) return;
    const d = datos(), pend = pendientes(d), k = [];
    if (d.proy) { const at = d.proy.filter(atrasado).length; k.push(kpi('mod:proyectos-gestion', d.proy.length, 'Proyectos en curso', at ? `${at} con atraso` : 'Todos al día', at)); }
    if (d.msgs) { const n = d.msgs.reduce((s, m) => s + m.n, 0); k.push(kpi('mod:proyectos-gestion', n, 'Mensajes sin leer', 'De clientes del portal', n)); }
    if (d.ords) {
      if (puede('oc.aprobar')) { const l = d.ords.filter((o) => o.estado === 'pendiente' && puedoAprobar(o)); k.push(kpi('mod:compras', l.length, 'Órdenes por aprobar', l.length ? PY.plataM(l.reduce((s, o) => s + N((o.resumen || {}).total), 0)) : 'Nada pendiente', l.length)); }
      else { const l = d.ords.filter((o) => OC.ABIERTAS.includes(o.estado)); k.push(kpi('mod:compras', l.length, 'Órdenes abiertas', 'Aprobadas o en recepción')); }
    }
    if (d.props) { const l = d.props.filter((p) => p.estado === 'enviada'); k.push(kpi('mod:propuestas', l.length, 'Propuestas enviadas', l.length ? `${PY.plataM(l.reduce((s, p) => s + N(p.total), 0))} esperando respuesta` : 'Ninguna esperando respuesta')); }

    const lista = pend.length
      ? `<ul class="pi-lista">${pend.slice(0, 8).map((x) => `<li><button type="button" data-pi="${E(x.ir)}" class="${x.tarde ? 'tarde' : ''}"><span class="pi-ico ${x.k}">${ico(x.k)}</span><span class="pi-txt"><b>${E(x.t)}</b><small>${E(x.s)}</small></span>${flecha}</button></li>`).join('')}</ul>${pend.length > 8 ? `<p class="pi-mas">Y ${pend.length - 8} más.</p>` : ''}`
      : '<p class="pi-ok"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>Todo al día. No hay nada pendiente.</p>';

    const proys = (d.proy || []).slice().sort((a, b) => (atrasado(b) - atrasado(a)) || (a.r.dif - b.r.dif));
    const tarjetas = proys.slice(0, 6).map(({ p, r: x }) => {
      const lg = Array.isArray(p.legal) && p.legal.length ? PY.resumen(PY.legal(p)) : null, at = atrasado({ p, r: x });
      return `<button type="button" class="pi-proy" data-pi="proy:${E(p.id)}"><span class="pi-proy-t"><b>${E(p.nombre)}</b>${at ? '<span class="py-chip tarde">Atrasado</span>' : ''}</span>
        <small>${E([(p.datos || {}).cliente, (p.datos || {}).municipio].filter(Boolean).join(' · ') || ' ')}</small>
        <span class="pi-proy-a"><strong>${PY.pct(x.real)}</strong><small>${x.etapa ? `Etapa: ${E(x.etapa.nombre)}` : x.total ? 'Terminado' : 'Sin cronograma'}</small></span>
        <span class="pc-barra" title="Real ${PY.pct(x.real, 1)} · planeado a hoy ${PY.pct(x.plan, 1)}"><i style="width:${Math.min(100, x.real)}%"></i>${x.total ? `<b style="left:${Math.min(100, x.plan)}%"></b>` : ''}</span>
        <small>Entrega: ${PY.entrega(x)}${lg && lg.total ? ` · Legalización ${PY.pct(lg.real)}` : ''}</small></button>`;
    }).join('');

    r.innerHTML = `${k.length ? `<div class="pi-kpis">${k.join('')}</div>` : ''}
      <div class="pi-cols${d.proy ? '' : ' uno'}">
        <div class="admin-card pi-card"><h2>Requiere tu atención${pend.length ? ` <em>${pend.length}</em>` : ''}</h2>${lista}</div>
        ${d.proy ? `<div class="admin-card pi-card"><h2>Proyectos en curso</h2>${tarjetas ? `<div class="pi-proys">${tarjetas}</div>${proys.length > 6 ? `<button type="button" class="pi-vertodo" data-pi="mod:proyectos-gestion">Ver los ${proys.length} proyectos</button>` : ''}` : '<p class="pi-vacio">No hay proyectos en planeación ni en ejecución.</p>'}</div>` : ''}
      </div>`;
  }
  // varios módulos avisan casi a la vez al entrar: un solo repintado
  const repintar = () => { if (!cola) cola = requestAnimationFrame(pintar); };

  function ir(v) {
    const [t, id] = v.split(/:(.*)/s);
    if (t === 'mod') adminIrAModulo(id);
    else if (t === 'oc') PCO.abrirOrden(id);
    else if (t === 'msg') PA.irAMensajes(id);
    else if (t === 'prop') PP.irA(id);
    else if (t === 'proy') PA.irA(id);
  }

  function iniciar() {
    listo = true;
    const h = $('pi-fecha'); if (h) { const f = fechaHoy(); h.textContent = f.charAt(0).toUpperCase() + f.slice(1); }
    if (!iniciar.ok) {
      iniciar.ok = true;
      ['dismelec-proyectos', 'dismelec-ordenes', 'dismelec-propuestas'].forEach((e) => addEventListener(e, repintar));
      if (typeof PERM !== 'undefined') PERM.alCambiar(repintar);
      raiz().addEventListener('click', (ev) => { const b = ev.target.closest('[data-pi]'); if (b) ir(b.dataset.pi); });
    } else if (typeof PERM !== 'undefined') PERM.alCambiar(repintar); // PERM.iniciar borra los avisos al volver a entrar
    // Compras carga sus órdenes al abrirse: se abre por debajo (es liviano y respeta el alcance).
    if (puede('oc.ver') && typeof PCO !== 'undefined') PCO.mostrar();
    // De las propuestas basta el resumen (número, estado, fecha, vigencia, total); el
    // módulo completo trae además APUs e insumos, que aquí no hacen falta.
    if (puede('presupuestos.ver') && !soltar) soltar = dismelecDb.collection('comercial').doc('base').collection('propuestas')
      .onSnapshot((s) => { props = s.docs.map((x) => ({ ...x.data(), id: x.id })); repintar(); }, () => { props = null; repintar(); });
    pintar();
  }
  function detener() { listo = false; if (soltar) soltar(); soltar = null; props = null; if (raiz()) raiz().innerHTML = ''; }

  return { iniciar, detener, pintar: repintar };
})();
