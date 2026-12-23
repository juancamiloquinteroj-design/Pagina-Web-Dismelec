// DISMELEC -- módulo Compras del panel privado. Submódulo: Órdenes de compra.
// Cuentas y estados: compras-core.js (OC). Datos: ver encabezado de compras-core.js.
// Flujo: borrador → pendiente de aprobación → aprobada → enviada → recepción
// parcial → recibida completa → cerrada (o rechazada / cancelada, con motivo).
// Cada cambio queda en la bitácora con quién, cuándo y por qué.
const PCO = (() => {
  const $ = (id) => document.getElementById(id);
  const E = PY.esc, N = OC.num, ahora = () => firebase.firestore.FieldValue.serverTimestamp(), uid = () => Math.random().toString(36).slice(2, 10);
  const com = () => dismelecDb.collection('comercial'), cfgRef = () => com().doc('compras');
  const ordRef = () => cfgRef().collection('ordenes'), provRef = () => cfgRef().collection('proveedores');
  const raiz = () => $('modulo-compras');
  const error = (e) => (e && e.code === 'permission-denied' ? 'La base de datos no dio permiso para guardar.' : (e && e.message) || 'No se pudo completar.');
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const TABS = [['ordenes', 'Órdenes de compra'], ['proveedores', 'Proveedores'], ['destinos', 'Destinos de entrega'], ['ajustes', 'Ajustes']];
  let yo = null, listo = false, soltar = [], faltan = null, cfg = { ...OC.AJUSTES }, ords = [], provs = [], mats = null, equipo = [];
  let tab = 'ordenes', O = null, ocupado = false, G = null;
  const f = { q: '', estado: '', proyecto: '', prov: '', desde: '', hasta: '' };

  // ------------------------------------------------------------ datos
  function iniciar(u) { detener(); yo = u; if (!listo) { listo = true; enganchar(); } if (!raiz().hidden) mostrar(); }
  function detener() { soltar.forEach((x) => x()); soltar = []; faltan = null; yo = null; O = G = null; ords = []; provs = []; mats = null; raiz().innerHTML = ''; }
  function mostrar() {
    if (!yo) return;
    if (faltan) { if (!faltan.size) pintar(); return; }
    faltan = new Set(['cfg', 'ords', 'provs']);
    raiz().innerHTML = '<div class="pa oc"><p class="py-vacio">Cargando…</p></div>';
    const listo1 = (k) => { if (k === 'ords') dispatchEvent(new Event('dismelec-ordenes')); if (faltan.has(k)) { faltan.delete(k); if (!faltan.size) pintar(); } else if (!faltan.size && !O && !G) pintar(); else if (O && k === 'ords') refrescarCab(); };
    const docs = (s) => s.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }));
    const malo = (e) => { raiz().innerHTML = `<div class="pa oc"><div class="admin-card"><h2>No se pudo abrir Compras</h2><p class="pa-sub">${E(error(e))}</p></div></div>`; };
    soltar.push(cfgRef().onSnapshot((d) => { cfg = { ...OC.AJUSTES, ...(d.data() || {}) }; listo1('cfg'); }, malo));
    // Alcance de datos: todo, solo proyectos asignados (una consulta por proyecto) o solo lo propio
    const ordenar = (l) => l.sort((a, b) => String(b.numero || '').localeCompare(String(a.numero || ''), 'es', { numeric: true }));
    const al = PERM.alcance();
    if (al === 'todos') soltar.push(ordRef().onSnapshot((s) => { ords = ordenar(docs(s)); listo1('ords'); publicarMateriales(); }, malo));
    else if (al === 'propios') soltar.push(ordRef().where('creado_uid', '==', yo.uid).onSnapshot((s) => { ords = ordenar(docs(s)); listo1('ords'); }, malo));
    else {
      const partes = {}, mios = PERM.misProyectos();
      if (!mios.length) { ords = []; listo1('ords'); }
      mios.forEach((pid) => soltar.push(ordRef().where('proyecto', '==', pid).onSnapshot((s) => { partes[pid] = docs(s); ords = ordenar([].concat(...Object.values(partes))); if (Object.keys(partes).length === mios.length) listo1('ords'); }, malo)));
    }
    soltar.push(provRef().onSnapshot((s) => { provs = docs(s).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es')); listo1('provs'); }, (e) => { provs = []; listo1('provs'); console.warn(e); }));
    // materiales de la biblioteca de APUs, para llenar las líneas
    com().doc('insumos_mat').get().then((d) => { try { mats = JSON.parse((d.data() || {}).datos || '[]').map((v) => ({ cod: v[1] || '', nombre: v[2] || '', und: v[3] || '', precio: N(v[4]) })).filter((x) => x.nombre); } catch { mats = []; } if (O) pintarMats(); }).catch(() => { mats = []; });
    dismelecDb.collection('usuarios').where('rol', '==', 'admin').get().then((s) => { equipo = s.docs.map((d) => ({ uid: d.id, nombre: d.data().nombre || d.data().email || '' })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')); }).catch(() => {});
  }
  const proyectos = () => (typeof PA !== 'undefined' ? PA.proyectos() : []);
  // Resumen por proyecto para el portal del cliente ("Gastos en materiales en obra"):
  // órdenes aprobadas en adelante de materiales, equipos y herramienta. Solo lo publica quien ve todas las órdenes.
  const pubPrev = {};
  function publicarMateriales() {
    if (!(puede('oc.crear') || puede('oc.editar') || puede('recepciones.crear'))) return;
    const FIS = ['material', 'equipo', 'herramienta'], VALE = ['aprobada', 'enviada', 'parcial', 'recibida', 'cerrada'];
    const cop = (o, v) => (o.moneda === 'USD' ? v * (N(o.trm) || 0) : v);
    proyectos().forEach((p) => {
      const l = ords.filter((o) => o.proyecto === p.id && VALE.includes(o.estado) && FIS.includes(o.tipo || 'material'));
      const r = { comprometido: Math.round(l.reduce((s2, o) => s2 + cop(o, OC.totales(o).total || 0), 0)), recibido: Math.round(l.reduce((s2, o) => s2 + cop(o, OC.totales(o).recibidoValor || 0), 0)), ordenes: l.length };
      const k = JSON.stringify(r); if (pubPrev[p.id] === k) return; pubPrev[p.id] = k;
      dismelecDb.collection('proyectos').doc(p.id).collection('resumen').doc('compras').set({ ...r, actualizado: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => { delete pubPrev[p.id]; });
    });
  }
  const nomProy = (id) => (proyectos().find((p) => p.id === id) || {}).nombre || '';
  // Permisos (permisos.js). Aprobar: permiso + tope personal (en pesos; las órdenes en dólares necesitan a alguien sin tope).
  const puede = (k) => PERM.puede(k);
  // Menú de descarga del PDF: con valores o solo materiales y cantidades
  const menuPdf = (id, enOrden) => `<details class="oc-pdfm"><summary class="pc-mini">PDF ▾</summary><div>${[['0', 'Con valores'], ['1', 'Solo materiales y cantidades']].map(([v, t]) => `<button type="button" ${enOrden ? 'data-a="pdf"' : `data-pdf="${E(id)}"`} data-sv="${v}">${t}</button>`).join('')}</div></details>`;
  // Borrar órdenes es un permiso especial: solo el perfil Administrador (no se delega en la matriz de roles)
  const borraOC = () => PERM.esAdmin();
  const sel = new Set();
  // Filtro que se escribe, con sugerencias (datalist)
  const escribe = (k, ph, l) => `<input type="text" class="oc-fx" data-f="${k}" list="oc-dl-${k}" placeholder="${E(ph)}" value="${E(f[k])}" autocomplete="off"><datalist id="oc-dl-${k}">${[...new Set(l.filter(Boolean))].map((t) => `<option value="${E(t)}">`).join('')}</datalist>`;
  // Borra la orden y sus versiones guardadas
  async function borrarOrdenes(ids) {
    for (const id of ids) {
      const vs = await ordRef().doc(id).collection('versiones').get();
      const lote = dismelecDb.batch(); vs.docs.forEach((d) => lote.delete(d.ref)); lote.delete(ordRef().doc(id)); await lote.commit();
      sel.delete(id);
    }
  }
  const puedeAprobar = (o = O) => { if (!puede('oc.aprobar')) return false; const t = PERM.tope(); return !t || (o.moneda !== 'USD' && OC.totales(o).total <= t); };
  const propia = (o) => !!o && (o.nuevo || o.creado_uid === yo.uid);
  const puedeEditar = (o = O) => puede('oc.editar') || (puede('oc.crear') && propia(o));
  const editable = () => O && OC.EDITABLE.includes(O.estado || 'borrador') && puedeEditar();

  // ------------------------------------------------------------ pantalla
  // pestañas según permisos: Ajustes solo administrador; destinos quien hace órdenes
  const tabsVisibles = () => TABS.filter(([k]) => (k === 'ordenes' ? puede('oc.ver') : k === 'proveedores' ? puede('proveedores.ver') || puede('oc.ver') : k === 'destinos' ? puede('oc.crear') || puede('oc.editar') : PERM.esAdmin()));
  function pintar() {
    if (!yo || (faltan && faltan.size)) return;
    const vis = tabsVisibles(); if (!vis.some((x) => x[0] === tab) && vis.length) tab = vis[0][0];
    if (O) { pintarOrden(); return; }
    raiz().innerHTML = `<div class="pa oc"><h1 class="solo-lector">Compras</h1>
      <div class="admin-tabs con-acc">${tabsVisibles().map(([k, t]) => `<button type="button" class="admin-tab-btn${k === tab ? ' active' : ''}" data-tab="${k}">${t}</button>`).join('')}<div class="der"><span id="oc-estado"></span></div></div>
      <div id="oc-cuerpo"></div></div>`;
    ({ ordenes: pintarOrdenes, proveedores: pintarProveedores, destinos: pintarDestinos, ajustes: pintarAjustes })[tab]();
  }
  function estado(txt, malo) { const s = $('oc-estado'); if (s) { s.textContent = txt || ''; s.className = malo ? 'admin-status err' : 'admin-status ok'; } }
  const chip = (e) => { const [t, c] = OC.ESTADOS[e] || OC.ESTADOS.borrador; return `<span class="py-chip ${c}">${t}</span>`; };
  const fecha = (s) => (s ? new Date(`${s}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const opciones = (l, v, vacio) => `${vacio != null ? `<option value="">${E(vacio)}</option>` : ''}${l.map(([k, t]) => `<option value="${E(k)}"${k === v ? ' selected' : ''}>${E(t)}</option>`).join('')}`;

  // ---- listado y KPIs
  const enMes = (s) => { const h = OC.hoyISO(); return !!s && s.slice(0, 7) === h.slice(0, 7); };
  const enCop = (o) => (o.moneda === 'USD' ? N((o.resumen || {}).total) * (N(o.trm) || 0) : N((o.resumen || {}).total));
  function filtradas() {
    const est = PR.norma(f.estado);
    return ords.filter((o) => (!est || (est === 'abiertas' ? OC.ABIERTAS.includes(o.estado) : est === 'atrasadas' ? OC.vencida(o) : PR.coincide(f.estado, (OC.ESTADOS[o.estado] || [''])[0])))
      && (!PR.norma(f.proyecto) || PR.coincide(f.proyecto, nomProy(o.proyecto), o.centro)) && (!PR.norma(f.prov) || PR.coincide(f.prov, (o.proveedor || {}).nombre, (o.proveedor || {}).nit))
      && (!f.desde || (o.fecha || '') >= f.desde) && (!f.hasta || (o.fecha || '') <= f.hasta)
      && (!PR.norma(f.q) || PR.coincide(f.q, o.numero, (o.proveedor || {}).nombre, (o.proveedor || {}).nit, nomProy(o.proyecto), o.centro, (o.destino || {}).nombre, (o.destino || {}).municipio, ...(o.lineas || []).map((l) => l.desc))));
  }
  function pintarOrdenes(soloLista) {
    const venc = ords.filter((o) => OC.vencida(o)), adm = borraOC();
    const l = filtradas();
    [...sel].forEach((id) => { if (!ords.some((o) => o.id === id)) sel.delete(id); });
    const todas = adm && l.length && l.every((o) => sel.has(o.id));
    const fila = (o) => {
      const r = o.resumen || {}, v = OC.vencida(o), p = o.proveedor || {}, d = o.destino || {};
      return `<tr data-abrir="${E(o.id)}" class="${v ? 'oc-venc' : ''}">${adm ? `<td class="oc-sel"><input type="checkbox" data-ocsel="${E(o.id)}"${sel.has(o.id) ? ' checked' : ''} aria-label="Seleccionar ${E(o.numero || 'orden')}"></td>` : ''}<td><strong>${E(o.numero || 'Sin número')}</strong>${N(o.version) > 1 ? `<small>Versión ${N(o.version)}</small>` : ''}</td><td>${fecha(o.fecha)}</td><td>${E(p.nombre || '—')}${p.nit ? `<small>NIT ${E(p.nit)}</small>` : ''}</td><td>${E(nomProy(o.proyecto) || o.centro || '')}</td><td>${E(d.nombre || '')}${d.municipio ? `<small>${E(d.municipio)}</small>` : ''}</td><td>${fecha(o.entrega)}${v ? '<small class="oc-rojo">Atrasada</small>' : ''}</td><td>${chip(o.estado)}</td><td class="n">${OC.dinero(r.total, o)}</td><td class="n">${r.lineas ? `<span class="oc-barra" title="${OC.cant(r.pct, 0)} % recibido"><i style="width:${Math.min(100, N(r.pct))}%"></i></span><small>${OC.cant(r.pct, 0)} %</small>` : ''}</td><td class="n oc-acc">${puede('oc.exportar') ? menuPdf(o.id) : ''}${adm ? `<button type="button" class="pc-mini py-borrar" data-oc-borrar="${E(o.id)}" title="Eliminar la orden">Eliminar</button>` : ''}</td></tr>`;
    };
    const html = `${venc.length ? `<div class="oc-alerta"><b>⚠ ${PY.plural(venc.length, 'entrega atrasada', 'entregas atrasadas')}:</b> ${venc.slice(0, 4).map((o) => `<button type="button" class="oc-link" data-abrir="${E(o.id)}">${E(o.numero)} · ${E((o.proveedor || {}).nombre || '')} (${fecha(o.entrega)})</button>`).join(' ')}${venc.length > 4 ? ` y ${venc.length - 4} más` : ''}</div>` : ''}
      <div class="admin-card"><div class="oc-filtros">
        <input type="search" class="pa-buscar" data-f="q" placeholder="Buscar número, proveedor, material, destino…" value="${E(f.q)}">
        ${escribe('estado', 'Estado', ['Abiertas', 'Atrasadas', ...Object.values(OC.ESTADOS).map(([t]) => t)])}
        ${escribe('proyecto', 'Proyecto', proyectos().map((p) => p.nombre))}
        ${escribe('prov', 'Proveedor', provs.map((p) => p.nombre))}
        <label class="oc-fecha">Desde<input type="date" data-f="desde" value="${E(f.desde)}"></label><label class="oc-fecha">Hasta<input type="date" data-f="hasta" value="${E(f.hasta)}"></label>
        <span class="der">${adm && sel.size ? `<button type="button" class="pc-mini py-borrar" data-a="borrar-sel">Eliminar ${sel.size === 1 ? '1 orden' : `${sel.size} órdenes`}</button>` : ''}${puede('oc.exportar') ? '<button type="button" class="pc-mini" data-a="excel-lista">Excel</button>' : ''}${puede('oc.crear') ? '<button type="button" class="btn btn-primary btn-sm" data-a="nueva">Nueva orden</button>' : ''}</span></div>
        <div id="oc-lista">${l.length ? `<div class="pa-scroll"><table class="pa-tabla pa-lista oc-tabla"><thead><tr>${adm ? `<th class="oc-sel"><input type="checkbox" data-ocsel="*"${todas ? ' checked' : ''} aria-label="Seleccionar todas"></th>` : ''}<th>Orden</th><th>Fecha</th><th>Proveedor</th><th>Proyecto</th><th>Destino</th><th>Entrega</th><th>Estado</th><th class="n">Total</th><th class="n">Recibido</th><th></th></tr></thead><tbody>${l.map(fila).join('')}</tbody></table></div>`
        : `<div class="py-vacio">${ords.length ? 'Ninguna orden coincide con los filtros.' : 'Crea la primera orden de compra: elige el proveedor, el destino donde debe llegar el material y agrega las líneas.'}</div>`}</div></div>`;
    const vieja = soloLista && $('oc-lista');
    if (vieja) { const t = document.createElement('div'); t.innerHTML = html; vieja.replaceWith(t.querySelector('#oc-lista')); } else $('oc-cuerpo').innerHTML = html;
  }

  // ---- orden: crear, abrir, guardar
  function nueva(datos = {}) {
    const p = provs.length === 1 ? provs[0] : null;
    O = { id: ordRef().doc().id, nuevo: true, numero: '', version: 1, estado: 'borrador', fecha: OC.hoyISO(), entrega: '', tipo: 'material', proyecto: '', centro: '', pago: cfg.pago || '', anticipo: 0, rete: 0, moneda: 'COP', trm: '',
      proveedor: p ? provDe(p) : { id: '', nombre: '', nit: '', contacto: '', telefono: '', correo: '', direccion: '' },
      destino: { nombre: '', direccion: '', municipio: '', contacto: '', telefono: '', indicaciones: '' },
      lineas: [lineaNueva()], recepciones: [], facturas: [], bitacora: [], notas: cfg.notas || '', rev: 0, sucio: true, ...datos };
    pintar();
  }
  const lineaNueva = () => ({ id: uid(), cod: '', desc: '', und: 'und', cant: 1, precio: 0, dcto: 0, iva: N(cfg.iva) || 0, ficha: '' });
  const provDe = (p) => ({ id: p.id, nombre: p.nombre || '', nit: p.nit || '', contacto: p.contacto || '', telefono: p.telefono || '', correo: p.correo || '', direccion: [p.direccion, p.ciudad].filter(Boolean).join(', ') });
  function abrir(id) { const o = ords.find((x) => x.id === id); if (!o) return; O = { ...copia(o), sucio: false }; delete O.modificado_en; pintar(); }
  const nota = (acc, motivo = '') => ({ f: Date.now(), uid: yo.uid, por: yo.nombre, acc, motivo });
  const cuerpo = (o) => { const x = copia(o); ['sucio', 'nuevo', 'id'].forEach((k) => delete x[k]); return x; };
  // Guarda la orden (y el consecutivo si es nueva); cambio = {estado, acc, motivo, ...}
  async function guardar(cambio) {
    if (ocupado) return false;
    const o = O;
    if (cambio && cambio.validar !== false) { const m = validar(o); if (m) { estado(m, true); return false; } }
    ocupado = true; estado('Guardando…');
    try {
      const prev = { estado: o.estado, bitacora: o.bitacora.slice() };
      if (cambio) { if (cambio.estado) o.estado = cambio.estado; o.bitacora.push(nota(cambio.acc, cambio.motivo)); }
      else if (o.nuevo) o.bitacora.push(nota('Creó la orden'));
      try {
        await dismelecDb.runTransaction(async (tx) => {
          const ref = ordRef().doc(o.id), [x, c] = await Promise.all([tx.get(ref), o.numero ? null : tx.get(cfgRef())]);
          if (x.exists && (x.data().rev || 0) !== (o.rev || 0)) throw new Error('Otra persona cambió esta orden. Ciérrala y vuelve a abrirla.');
          if (!o.numero) { const n = (N((c.data() || {}).consecutivo) || 0) + 1; o.numero = OC.numero(cfg.prefijo, n); tx.set(cfgRef(), { consecutivo: n }, { merge: true }); }
          tx.set(ref, { ...cuerpo(o), rev: (o.rev || 0) + 1, resumen: OC.resumen(o), modificado_en: ahora(), modificado_por: yo.nombre, ...(o.nuevo ? { creado_en: ahora(), creado_por: yo.nombre, creado_uid: yo.uid } : {}) });
        });
      } catch (e) { o.estado = prev.estado; o.bitacora = prev.bitacora; if (o.nuevo && !x0(o)) o.numero = ''; throw e; }
      o.rev = (o.rev || 0) + 1; o.nuevo = false; o.sucio = false;
      ocupado = false; pintarOrden(); estado('Guardado');
      return true;
    } catch (e) { console.error(e); ocupado = false; estado(error(e), true); return false; }
  }
  const x0 = (o) => ords.some((x) => x.id === o.id);
  function validar(o) {
    if (!(o.proveedor || {}).nombre) return 'Falta el proveedor.';
    if (!(o.destino || {}).direccion && !MAPA.hay((o.destino || {}).lat, (o.destino || {}).lng)) return 'Falta el destino: escribe la dirección o márcalo en el mapa.';
    if (!o.lineas.some((l) => l.desc && N(l.cant) > 0)) return 'Agrega al menos una línea con descripción y cantidad.';
    if (o.moneda === 'USD' && !N(o.trm)) return 'Escribe la TRM para la orden en dólares.';
    return '';
  }
  const salir = () => !(O && O.sucio) || confirm('Hay cambios sin guardar en esta orden. ¿Salir de todas formas?');

  // ---- editor
  const campo = (k, v, attrs = '') => `<input data-k="${k}" value="${E(v == null ? '' : v)}"${editable() ? '' : ' disabled'} ${attrs}>`;
  function pintarOrden() {
    const o = O, ed = editable(), t = OC.totales(o), aprobando = o.estado === 'pendiente';
    const acc = [];
    if (ed) acc.push('<button type="button" class="btn btn-primary btn-sm" data-a="guardar" id="oc-guardar">Guardar</button>', `<button type="button" class="pc-mini" data-a="solicitar">${cfg.tope && t.total <= N(cfg.tope) ? 'Aprobar (monto bajo el tope)' : 'Enviar a aprobación'}</button>`);
    if (aprobando && puedeAprobar(o)) acc.push('<button type="button" class="btn btn-primary btn-sm" data-a="aprobar">Aprobar</button>', '<button type="button" class="pc-mini" data-a="rechazar">Rechazar</button>');
    const ed2 = puede('oc.editar');
    if (o.estado === 'aprobada' && ed2) acc.push('<button type="button" class="btn btn-primary btn-sm" data-a="enviar">Marcar enviada al proveedor</button>');
    if (['aprobada', 'enviada', 'parcial', 'recibida'].includes(o.estado)) {
      if (puede('recepciones.crear')) acc.push(`<button type="button" class="${['enviada', 'parcial'].includes(o.estado) ? 'btn btn-primary btn-sm' : 'pc-mini'}" data-a="recibir">Registrar recepción</button>`);
      if (puede('facturas.crear')) acc.push('<button type="button" class="pc-mini" data-a="factura">Registrar factura</button>');
    }
    if (['parcial', 'recibida'].includes(o.estado) && ed2) acc.push('<button type="button" class="pc-mini" data-a="cerrar">Cerrar orden</button>');
    if (['pendiente', 'aprobada', 'enviada'].includes(o.estado) && ed2) acc.push('<button type="button" class="pc-mini" data-a="version">Modificar (nueva versión)</button>');
    if (!['cerrada', 'cancelada'].includes(o.estado) && !o.nuevo && (ed2 || (OC.EDITABLE.includes(o.estado) && puedeEditar(o)))) acc.push('<button type="button" class="pc-mini py-borrar" data-a="cancelar">Cancelar orden</button>');
    if (!acc.length && !o.nuevo) acc.push('<span class="pa-sub">Solo consulta: no tienes permisos para cambiar esta orden.</span>');
    const exp = puede('oc.exportar') ? `${menuPdf('', true)}<button type="button" class="pc-mini" data-a="excel">Excel</button>` : '';
    const mas = `${o.nuevo ? '' : `${exp}${puede('oc.crear') ? '<button type="button" class="pc-mini" data-a="duplicar">Duplicar</button>' : ''}`}${!o.nuevo && borraOC() ? '<button type="button" class="pc-mini py-borrar" data-a="eliminar">Eliminar</button>' : ''}`;
    const provOps = provs.map((p) => [p.id, `${p.nombre}${p.nit ? ` · NIT ${p.nit}` : ''}`]);
    const proyOps = proyectos().map((p) => [p.id, p.nombre]);
    const destOps = [...(o.proyecto && datosProy(o.proyecto).direccion ? [['__obra', `Obra del proyecto: ${nomProy(o.proyecto)}`]] : []), ...(cfg.destinos || []).map((d) => [d.id, d.nombre])];
    const lin = o.lineas.map((l, i) => {
      const c = t.lineas[i], k = (n) => `l.${i}.${n}`, cel = (n, v, cls = '', extra = '') => `<td class="${cls}"><input data-k="${k(n)}" value="${E(v == null ? '' : v)}"${ed ? '' : ' disabled'} ${extra}></td>`;
      return `<tr>${`<td class="oc-i">${i + 1}</td>`}${cel('cod', l.cod, 'oc-cod')}${cel('desc', l.desc, 'oc-desc', 'list="oc-mats" placeholder="Material o servicio"')}${cel('und', l.und, 'oc-und')}${cel('cant', l.cant, 'n', 'inputmode="decimal"')}${cel('precio', l.precio, 'n', 'inputmode="decimal"')}${cel('dcto', l.dcto, 'n oc-pct', 'inputmode="decimal"')}${cel('iva', l.iva, 'n oc-pct', 'inputmode="decimal"')}<td class="n" data-sub="${i}">${OC.dinero(c.total, o)}</td>${o.estado !== 'borrador' ? `<td class="n">${OC.cant(c.recibido)}</td><td class="n${c.pendiente > 0 ? ' oc-rojo' : ''}">${OC.cant(c.pendiente)}</td>` : ''}<td>${ed && o.lineas.length > 1 ? `<button type="button" class="pc-mini py-borrar" data-quitar="${i}" aria-label="Quitar línea ${i + 1}">×</button>` : ''}</td></tr>`;
    }).join('');
    raiz().innerHTML = `<div class="pa oc"><div class="pa-cab oc-cab"><button type="button" class="pc-mini" data-a="volver">← Órdenes</button><h2>${E(o.numero || 'Orden nueva')}${N(o.version) > 1 ? ` <small>versión ${N(o.version)}</small>` : ''}</h2>${chip(o.estado)}<div class="der"><span id="oc-estado"></span>${mas}</div></div>
      ${o.estado === 'pendiente' && !puedeAprobar(o) ? `<div class="oc-alerta suave">${puede('oc.aprobar') ? 'El total de esta orden supera tu tope de aprobación: debe aprobarla alguien con un tope mayor.' : 'Esta orden espera aprobación de una persona autorizada (Usuarios y permisos › Aprobar órdenes).'}</div>` : ''}
      ${o.estado === 'rechazada' ? `<div class="oc-alerta">Rechazada: ${E((o.bitacora.slice().reverse().find((b) => b.motivo) || {}).motivo || '')}. Corrígela y envíala de nuevo a aprobación.</div>` : ''}
      <div class="oc-acciones">${acc.join('')}</div>
      <div class="oc-grid">
        <div class="admin-card"><h3>Datos de la orden</h3><div class="pa-campos">
          <label>Fecha de la orden<input type="date" data-k="fecha" value="${E(o.fecha)}"${ed ? '' : ' disabled'}></label>
          <label>Entrega requerida<input type="date" data-k="entrega" value="${E(o.entrega)}"${ed ? '' : ' disabled'}></label>
          <label>Tipo de compra<select data-k="tipo"${ed ? '' : ' disabled'}>${opciones(Object.entries(OC.TIPOS), o.tipo)}</select></label>
          <label>Proyecto / obra<select data-k="proyecto"${ed ? '' : ' disabled'}>${opciones(proyOps, o.proyecto, 'Sin proyecto')}</select></label>
          <label>Centro de costos${campo('centro', o.centro, 'placeholder="Ej.: Obra, administración"')}</label>
          <label>Condiciones de pago${campo('pago', o.pago)}</label>
          <label>Anticipo (%)${campo('anticipo', o.anticipo, 'inputmode="decimal"')}</label>
          <label>Retención en la fuente (%)${campo('rete', o.rete, 'inputmode="decimal" placeholder="0"')}</label>
          <label>Moneda<select data-k="moneda"${ed ? '' : ' disabled'}>${opciones([['COP', 'Pesos (COP)'], ['USD', 'Dólares (USD)']], o.moneda)}</select></label>
          ${o.moneda === 'USD' ? `<label>TRM (COP por dólar)${campo('trm', o.trm, 'inputmode="decimal"')}</label>` : ''}
        </div></div>
        <div class="admin-card"><h3>Proveedor</h3>${ed ? `<label class="oc-sel">Elegir de la lista<select data-sel="prov">${opciones(provOps, o.proveedor.id, provs.length ? '— Escribir a mano —' : 'Todavía no hay proveedores guardados')}</select></label>` : ''}<div class="pa-campos">
          <label>Razón social${campo('proveedor.nombre', o.proveedor.nombre)}</label><label>NIT${campo('proveedor.nit', o.proveedor.nit, 'placeholder="900123456-7"')}</label>
          <label>Contacto${campo('proveedor.contacto', o.proveedor.contacto)}</label><label>Teléfono${campo('proveedor.telefono', o.proveedor.telefono)}</label>
          <label>Correo${campo('proveedor.correo', o.proveedor.correo)}</label><label>Dirección${campo('proveedor.direccion', o.proveedor.direccion)}</label>
        </div>${ed && !o.proveedor.id && o.proveedor.nombre && puede('proveedores.crear') ? '<button type="button" class="pc-mini" data-a="guardar-prov">Guardar en la lista de proveedores</button>' : ''}</div>
        <div class="admin-card oc-destino"><h3>📍 Destino: ¿a dónde llega el material?</h3>${ed ? `<label class="oc-sel">Destino frecuente<select data-sel="dest">${opciones(destOps, '', destOps.length ? '— Elegir para llenar —' : 'Guarda destinos en la pestaña Destinos de entrega')}</select></label>` : ''}<div class="pa-campos">
          <label>Lugar (obra, bodega, subestación)${campo('destino.nombre', o.destino.nombre, 'placeholder="Ej.: Obra Ladrillera Andina"')}</label><label>Dirección${campo('destino.direccion', o.destino.direccion, 'placeholder="Vereda, km, dirección"')}</label>
          <label>Municipio${campo('destino.municipio', o.destino.municipio)}</label><label>Recibe en sitio${campo('destino.contacto', o.destino.contacto, 'placeholder="Residente / almacenista"')}</label>
          <label>Teléfono de quien recibe${campo('destino.telefono', o.destino.telefono)}</label><label class="ancho">Indicaciones de entrega${campo('destino.indicaciones', o.destino.indicaciones, 'placeholder="Horario, acceso, descargue…"')}</label>
        </div>
        <div class="oc-ubic">${MAPA.hay(o.destino.lat, o.destino.lng) ? `<div class="oc-mapa-mini" id="oc-mapa-mini" role="img" aria-label="Ubicación del destino en el mapa"></div><div class="oc-ubic-t"><b>📌 Punto de entrega marcado</b><small>${MAPA.fmt(o.destino.lat)}, ${MAPA.fmt(o.destino.lng)}</small><a href="${MAPA.enlace(o.destino.lat, o.destino.lng)}" target="_blank" rel="noopener">Abrir en Google Maps</a>${ed ? '<button type="button" class="pc-mini" data-a="mapa">Cambiar punto</button>' : ''}</div>`
          : ed ? '<button type="button" class="oc-ubic-btn" data-a="mapa">🗺️ <span><b>Marcar el punto en el mapa</b><small>El proveedor recibe la ubicación exacta (enlace de Google Maps en el PDF)</small></span></button>' : ''}</div>${ed && o.destino.nombre && (o.destino.direccion || MAPA.hay(o.destino.lat, o.destino.lng)) && !(cfg.destinos || []).some((d) => d.nombre === o.destino.nombre) ? '<button type="button" class="pc-mini" data-a="guardar-dest">Guardar como destino frecuente</button>' : ''}</div>
      </div>
      <div class="admin-card"><h3>Detalle de la compra</h3><div class="pa-scroll"><table class="pa-tabla oc-lineas"><thead><tr><th>#</th><th>Código</th><th>Descripción</th><th>Und</th><th class="n">Cantidad</th><th class="n">Vr. unitario</th><th class="n">Dcto %</th><th class="n">IVA %</th><th class="n">Total</th>${o.estado !== 'borrador' ? '<th class="n">Recibido</th><th class="n">Pendiente</th>' : ''}<th></th></tr></thead><tbody>${lin}</tbody></table></div>
        ${ed ? `<div class="oc-lin-acc"><button type="button" class="pc-mini" data-a="linea">+ Agregar línea</button>${puede('presupuestos.ver') ? '<button type="button" class="pc-mini oc-pres-btn" data-a="presupuesto">📋 Cargar materiales del presupuesto</button>' : ''}</div>` : ''}<datalist id="oc-mats"></datalist>
        <div class="oc-pie"><label class="oc-notas">Condiciones y observaciones<textarea data-k="notas" rows="4"${ed ? '' : ' disabled'}>${E(o.notas)}</textarea></label><div class="oc-tot" id="oc-tot">${totHtml(t)}</div></div></div>
      ${o.presupuesto ? `<div class="admin-card oc-pres" id="oc-pres"><h3>📋 Control contra el presupuesto ${E(o.presupuesto.numero || '')}</h3><p class="pa-sub">Cargando materiales del presupuesto…</p></div>` : ''}
      ${o.estado !== 'borrador' || o.recepciones.length ? recepcionesHtml(t) : ''}
      <div class="admin-card"><h3>Bitácora</h3><ul class="oc-bit">${o.bitacora.slice().reverse().map((b) => `<li><b>${E(b.acc)}</b>${b.motivo ? ` — ${E(b.motivo)}` : ''}<small>${E(b.por)} · ${new Date(b.f).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</small></li>`).join('') || '<li class="py-vacio">Se llena sola con cada cambio de estado.</li>'}</ul>${N(o.version) > 1 ? '<button type="button" class="pc-mini" data-a="versiones">Ver versiones anteriores</button><div id="oc-versiones"></div>' : ''}</div></div>`;
    pintarMats();
    if (o.presupuesto) pintarControl();
    if (MAPA.hay(o.destino.lat, o.destino.lng)) MAPA.mini($('oc-mapa-mini'), o.destino.lat, o.destino.lng).catch(() => {});
    estado(o.sucio ? 'Cambios sin guardar' : '');
  }
  function pintarMats() { const d = $('oc-mats'); if (d && mats) d.innerHTML = mats.slice(0, 2000).map((m) => `<option value="${E(m.nombre)}">${E([m.cod, m.und, m.precio ? OC.dinero(m.precio) : ''].filter(Boolean).join(' · '))}</option>`).join(''); }
  function totHtml(t) {
    const o = O, r = (k, v, cls = '') => `<div class="${cls}"><span>${k}</span><b>${OC.dinero(v, o)}</b></div>`;
    return `${r('Subtotal', t.bruto)}${t.dcto ? r('Descuentos', -t.dcto) : ''}${r('Base gravable', t.base)}${r('IVA', t.iva)}${t.rete ? r(`Retención en la fuente (${OC.cant(o.rete)} %)`, -t.rete) : ''}${r('Total de la orden', t.total, 'grande')}${t.anticipo ? r(`Anticipo (${OC.cant(o.anticipo)} %)`, t.anticipo, 'suave') : ''}${o.moneda === 'USD' && N(o.trm) ? `<div class="suave"><span>Equivale a (TRM ${OC.cant(o.trm)})</span><b>${OC.dinero(t.total * N(o.trm))}</b></div>` : ''}`;
  }
  function recepcionesHtml(t) {
    const o = O, dif = t.difFactura, okF = !o.facturas.length || Math.abs(dif) < 1;
    return `<div class="admin-card"><h3>Recepciones y facturas</h3>
      <div class="oc-match"><div><span>Pedido</span><b>${OC.dinero(t.total, o)}</b></div><div><span>Recibido (${OC.cant(t.pctRecibido, 0)} %)</span><b>${OC.dinero(t.recibidoValor, o)}</b></div><div><span>Facturado</span><b>${OC.dinero(t.facturado, o)}</b></div><div class="${okF ? 'ok' : 'malo'}"><span>Cruce factura vs. recibido</span><b>${o.facturas.length ? (okF ? '✓ Cuadra' : `Diferencia ${OC.dinero(dif, o)}`) : 'Sin facturas'}</b></div></div>
      <div class="oc-dos"><div><h4>Remisiones / actas de recibo</h4>${o.recepciones.length ? `<table class="pa-tabla"><thead><tr><th>Fecha</th><th>Remisión</th><th>Recibió</th><th class="n">Ítems</th><th></th></tr></thead><tbody>${o.recepciones.map((x) => `<tr><td>${fecha(x.fecha)}</td><td>${x.devol ? '<span class="py-chip tarde">Devolución</span> ' : ''}${E(x.remision || '—')}</td><td>${E(x.recibio)}${x.nota ? `<small>${E(x.nota)}</small>` : ''}</td><td class="n">${Object.values(x.items || {}).reduce((s, c) => s + N(c), 0).toLocaleString('es-CO')}</td><td></td></tr>`).join('')}</tbody></table>` : '<p class="pa-sub">Todavía no se ha recibido material.</p>'}</div>
      <div><h4>Facturas y notas</h4>${o.facturas.length ? `<table class="pa-tabla"><thead><tr><th>Fecha</th><th>Documento</th><th class="n">Valor</th></tr></thead><tbody>${o.facturas.map((x) => `<tr><td>${fecha(x.fecha)}</td><td>${{ factura: 'Factura', credito: 'Nota crédito', debito: 'Nota débito' }[x.tipo || 'factura']} ${E(x.numero)}${x.nota ? `<small>${E(x.nota)}</small>` : ''}</td><td class="n">${x.tipo === 'credito' ? '−' : ''}${OC.dinero(x.valor, o)}</td></tr>`).join('')}</tbody></table>` : '<p class="pa-sub">Registra aquí la factura del proveedor para cruzarla con lo recibido.</p>'}</div></div></div>`;
  }
  function refrescarTotales() {
    if (O && O.presupuesto) { clearTimeout(refrescarTotales.t); refrescarTotales.t = setTimeout(pintarControl, 400); }
    const t = OC.totales(O), tot = $('oc-tot'); if (tot) tot.innerHTML = totHtml(t);
    t.lineas.forEach((c, i) => { const td = raiz().querySelector(`[data-sub="${i}"]`); if (td) td.textContent = OC.dinero(c.total, O); });
    estado('Cambios sin guardar'); const g = $('oc-guardar'); if (g) g.disabled = false;
  }
  function refrescarCab() { /* otra persona cambió una orden: si es la abierta y no hay cambios locales, recargarla */
    if (!O || O.sucio || O.nuevo) return; const x = ords.find((o) => o.id === O.id);
    if (x && (x.rev || 0) !== (O.rev || 0)) { O = { ...copia(x), sucio: false }; delete O.modificado_en; pintarOrden(); estado('Actualizada: otra persona hizo cambios'); }
  }
  const datosProy = (id) => (proyectos().find((p) => p.id === id) || {}).datos || {};

  // ---- escribir en la orden
  function poner(ruta, v) {
    const p = ruta.split('.');
    if (p[0] === 'l') { const l = O.lineas[+p[1]]; l[p[2]] = ['cant', 'precio', 'dcto', 'iva'].includes(p[2]) ? v : v; if (p[2] === 'desc' && mats) { const m = mats.find((x) => x.nombre === v); if (m) { l.cod = m.cod; l.und = m.und || l.und; if (m.precio) l.precio = m.precio; return true; } } return false; }
    if (p.length === 2) O[p[0]][p[1]] = v; else O[p[0]] = v;
    return ['moneda'].includes(p[0]);
  }

  // ---- acciones de estado
  async function motivo(titulo, obligatorio = true) {
    const m = prompt(titulo); if (m === null) return null;
    if (obligatorio && !m.trim()) { alert('Escribe el motivo: queda en la bitácora.'); return null; }
    return m.trim();
  }
  async function accion(a, b) {
    const o = O;
    if (a === 'guardar') { const m = validarMin(o); if (m) { estado(m, true); return; } await guardar(); return; }
    if (a === 'solicitar') {
      const t = OC.totales(o), auto = N(cfg.tope) > 0 && t.total <= N(cfg.tope) && o.moneda !== 'USD';
      await guardar(auto ? { estado: 'aprobada', acc: `Aprobada automáticamente (total ${OC.dinero(t.total)} no supera el tope de ${OC.dinero(cfg.tope)})` } : { estado: 'pendiente', acc: 'Envió a aprobación' });
      return;
    }
    if (a === 'aprobar') { if (!puedeAprobar(o)) return; await guardar({ estado: 'aprobada', acc: 'Aprobó la orden', validar: false }); return; }
    if (a === 'rechazar') { const m = await motivo('¿Por qué se rechaza? (lo verá quien hizo la orden)'); if (m != null) await guardar({ estado: 'rechazada', acc: 'Rechazó la orden', motivo: m, validar: false }); return; }
    if (a === 'enviar') { const m = await motivo('¿Cómo se envió? (correo, WhatsApp, entregada en mano…)', false); if (m != null) await guardar({ estado: 'enviada', acc: 'Envió la orden al proveedor', motivo: m, validar: false }); return; }
    if (a === 'cerrar') { const t = OC.totales(o); const m = await motivo(t.completa ? 'Nota de cierre (opcional)' : 'Falta material por recibir. ¿Por qué se cierra así?', !t.completa); if (m != null) await guardar({ estado: 'cerrada', acc: 'Cerró la orden', motivo: m, validar: false }); return; }
    if (a === 'cancelar') { const m = await motivo('¿Por qué se cancela la orden?'); if (m != null) await guardar({ estado: 'cancelada', acc: 'Canceló la orden', motivo: m, validar: false }); return; }
    if (a === 'version') {
      const m = await motivo('¿Qué se va a cambiar? La orden vuelve a borrador como una versión nueva y deberá aprobarse otra vez.'); if (m == null) return;
      try { await ordRef().doc(o.id).collection('versiones').doc(`v${N(o.version)}`).set({ version: N(o.version), datos: JSON.stringify(cuerpo(o)), total: OC.totales(o).total, estado: o.estado, por: yo.nombre, motivo: m, creado_en: ahora() }); } catch (e) { estado(error(e), true); return; }
      o.version = N(o.version) + 1; await guardar({ estado: 'borrador', acc: `Abrió la versión ${o.version}`, motivo: m, validar: false }); return;
    }
    if (a === 'recibir') { recepcion(); return; }
    if (a === 'factura') { factura(); return; }
    if (a === 'linea') { o.lineas.push(lineaNueva()); o.sucio = true; pintarOrden(); const l = raiz().querySelectorAll('[data-k$=".desc"]'); if (l.length) l[l.length - 1].focus(); return; }
    if (a === 'duplicar') { if (!salir()) return; const x = cuerpo(o); nueva({ ...x, id: ordRef().doc().id, nuevo: true, numero: '', version: 1, estado: 'borrador', fecha: OC.hoyISO(), entrega: '', recepciones: [], facturas: [], bitacora: [], rev: 0, sucio: true, lineas: x.lineas.map((l) => ({ ...l, id: uid() })) }); estado('Copia lista: revisa y guarda'); return; }
    if (a === 'eliminar') { if (!borraOC()) return; const extra = (o.recepciones || []).length || (o.facturas || []).length ? ' Tiene recepciones o facturas registradas: también se borran.' : ''; if (!confirm(`¿Eliminar la orden ${o.numero || ''}? No se puede recuperar.${extra}`)) return; try { await borrarOrdenes([o.id]); O = null; pintar(); estado('Orden eliminada'); } catch (e) { estado(error(e), true); } return; }
    if (a === 'guardar-prov') { try { const r = provRef().doc(); await r.set({ ...provSin(o.proveedor), creado_en: ahora() }); o.proveedor.id = r.id; o.sucio = true; pintarOrden(); estado('Proveedor guardado en la lista'); } catch (e) { estado(error(e), true); } return; }
    if (a === 'guardar-dest') { try { await cfgRef().set({ destinos: [...(cfg.destinos || []), { id: uid(), ...o.destino }] }, { merge: true }); estado('Destino guardado'); pintarOrden(); } catch (e) { estado(error(e), true); } return; }
    if (a === 'versiones') { verVersiones(); return; }
    if (a === 'presupuesto') { desdePresupuesto().catch((e) => estado(error(e), true)); return; }
    if (a === 'pres-quitar') { if (!confirm('¿Desvincular esta orden del presupuesto? Las líneas se quedan, pero ya no se controlan contra él.')) return; delete o.presupuesto; o.lineas.forEach((l) => { delete l.ref; }); o.sucio = true; pintarOrden(); return; }
    if (a === 'mapa') {
      const d = o.destino, r = await MAPA.elegir({ lat: d.lat, lng: d.lng, titulo: `¿Dónde se entrega el material${d.nombre ? ` en ${d.nombre}` : ''}?`, buscar: [d.direccion, d.municipio].filter(Boolean).join(', ') || d.municipio || '' }).catch((e) => { estado(error(e), true); return null; });
      if (!r) return;
      if (r.quitar) { delete d.lat; delete d.lng; } else { d.lat = r.lat; d.lng = r.lng; if (!d.direccion && r.direccion) d.direccion = r.direccion; if (!d.municipio && r.municipio) d.municipio = r.municipio; }
      o.sucio = true; pintarOrden(); return;
    }
    if (a === 'pdf') { pdf(o, '', b.dataset.sv === '1').catch((e) => estado(error(e), true)); b.closest('details') && b.closest('details').removeAttribute('open'); return; }
    if (a === 'excel') { excel([o], true).catch((e) => estado(error(e), true)); return; }
  }
  const validarMin = (o) => (!(o.proveedor || {}).nombre && !o.lineas.some((l) => l.desc) ? 'Escribe al menos el proveedor o una línea antes de guardar.' : '');
  const provSin = (p) => ({ nombre: p.nombre || '', nit: p.nit || '', contacto: p.contacto || '', telefono: p.telefono || '', correo: p.correo || '', direccion: p.direccion || '', ciudad: p.ciudad || '' });

  // ---- recepción de material (parcial, total o devolución)
  function dialogo(html) {
    const d = document.createElement('dialog'); d.className = 'ch-dlg oc-dlg'; d.innerHTML = `<form method="dialog">${html}</form>`; document.body.append(d); d.showModal();
    return new Promise((ok) => d.addEventListener('close', () => { const r = { v: d.returnValue, d }; ok(r); setTimeout(() => d.remove(), 0); }, { once: true }));
  }
  async function recepcion() {
    const o = O, t = OC.totales(o);
    const filas = o.lineas.map((l, i) => { const c = t.lineas[i]; return `<tr><td>${E(l.desc)}<small>${E(l.und)}</small></td><td class="n">${OC.cant(c.cant)}</td><td class="n">${OC.cant(c.recibido)}</td><td class="n"><input data-r="${E(l.id)}" inputmode="decimal" value="${c.pendiente ? OC.cant(c.pendiente) : ''}" data-pend="${c.pendiente}"></td></tr>`; }).join('');
    const r = await dialogo(`<h3>Registrar recepción · ${E(o.numero)}</h3><p>Material que llegó a <b>${E(o.destino.nombre || o.destino.direccion)}</b>. Deja en blanco lo que no llegó.</p>
      <div class="pa-campos"><label>Fecha<input type="date" name="fecha" value="${OC.hoyISO()}"></label><label>N.º de remisión<input name="remision" maxlength="60"></label><label>Recibió<input name="recibio" value="${E(yo.nombre)}" maxlength="80"></label></div>
      <div class="pa-scroll oc-dlg-tabla"><table class="pa-tabla"><thead><tr><th>Ítem</th><th class="n">Pedido</th><th class="n">Ya recibido</th><th class="n">Llega ahora</th></tr></thead><tbody>${filas}</tbody></table></div>
      <label class="oc-check"><input type="checkbox" name="devol"> Es una <b>devolución</b> al proveedor (resta lo recibido)</label>
      <label>Observaciones<input name="nota" maxlength="200" placeholder="Estado del material, faltantes, novedades"></label>
      <div class="ch-dlg-pie"><button value="no" class="ch-btn">Cancelar</button><button value="si" class="ch-btn prim">Registrar</button></div>`);
    if (r.v !== 'si') return;
    const d = r.d, items = {};
    d.querySelectorAll('[data-r]').forEach((x) => { const v = N(x.value); if (v > 0) items[x.dataset.r] = v; });
    if (!Object.keys(items).length) { estado('No se registró nada: ninguna cantidad.', true); return; }
    const devol = d.querySelector('[name=devol]').checked;
    o.recepciones.push({ id: uid(), fecha: d.querySelector('[name=fecha]').value || OC.hoyISO(), remision: d.querySelector('[name=remision]').value.trim(), recibio: d.querySelector('[name=recibio]').value.trim(), nota: d.querySelector('[name=nota]').value.trim(), devol, items, por: yo.nombre });
    const t2 = OC.totales(o), nuevoEstado = t2.completa ? 'recibida' : (t2.recibidas > 0 ? 'parcial' : o.estado);
    const ok = await guardar({ estado: nuevoEstado, acc: devol ? 'Registró una devolución' : t2.completa ? 'Recibió el material completo' : 'Registró una recepción parcial', motivo: [d.querySelector('[name=remision]').value.trim() && `Remisión ${d.querySelector('[name=remision]').value.trim()}`].filter(Boolean).join(''), validar: false });
    if (!ok) o.recepciones.pop();
  }
  async function factura() {
    const o = O, t = OC.totales(o);
    const r = await dialogo(`<h3>Registrar factura · ${E(o.numero)}</h3><p>Se cruza con lo recibido: ${OC.dinero(t.recibidoValor, o)} (con IVA${t.rete ? ', antes de retención' : ''}).</p>
      <div class="pa-campos"><label>Documento<select name="tipo"><option value="factura">Factura</option><option value="credito">Nota crédito</option><option value="debito">Nota débito</option></select></label><label>Número<input name="numero" maxlength="40" required></label><label>Fecha<input type="date" name="fecha" value="${OC.hoyISO()}"></label><label>Valor total<input name="valor" inputmode="decimal" value="${OC.red(t.recibidoValor - t.facturado, o.moneda === 'USD' ? 2 : 0) > 0 ? OC.red(t.recibidoValor - t.facturado, o.moneda === 'USD' ? 2 : 0) : ''}" required></label></div>
      <label>Observaciones<input name="nota" maxlength="200"></label>
      <div class="ch-dlg-pie"><button value="no" class="ch-btn" formnovalidate>Cancelar</button><button value="si" class="ch-btn prim">Registrar</button></div>`);
    if (r.v !== 'si') return;
    const d = r.d, x = { id: uid(), tipo: d.querySelector('[name=tipo]').value, numero: d.querySelector('[name=numero]').value.trim(), fecha: d.querySelector('[name=fecha]').value, valor: N(d.querySelector('[name=valor]').value), nota: d.querySelector('[name=nota]').value.trim(), por: yo.nombre };
    if (!x.numero || !x.valor) { estado('Falta el número o el valor del documento.', true); return; }
    o.facturas.push(x);
    const ok = await guardar({ acc: `Registró ${{ factura: 'la factura', credito: 'la nota crédito', debito: 'la nota débito' }[x.tipo]} ${x.numero}`, motivo: OC.dinero(x.valor, o), validar: false });
    if (!ok) o.facturas.pop();
  }
  async function verVersiones() {
    const el = $('oc-versiones'); if (!el) return; el.innerHTML = '<p class="pa-sub">Cargando…</p>';
    try {
      const l = (await ordRef().doc(O.id).collection('versiones').get()).docs.map((d) => d.data()).sort((a, b) => b.version - a.version);
      el.innerHTML = `<table class="pa-tabla"><thead><tr><th>Versión</th><th>Estado que tenía</th><th>Motivo del cambio</th><th>Por</th><th class="n">Total</th><th></th></tr></thead><tbody>${l.map((v) => `<tr><td>${v.version}</td><td>${chip(v.estado)}</td><td>${E(v.motivo)}</td><td>${E(v.por)}</td><td class="n">${OC.dinero(v.total, JSON.parse(v.datos))}</td><td><button type="button" class="pc-mini" data-pdfv="${v.version}">PDF</button></td></tr>`).join('')}</tbody></table>`;
      el._l = l;
    } catch (e) { el.innerHTML = `<p class="pa-sub">${E(error(e))}</p>`; }
  }

  // ---- amarre con el presupuesto
  const propsRef = () => com().doc('base').collection('propuestas'), presCache = new Map();
  function materialesPres(id) {
    if (!presCache.has(id)) presCache.set(id, propsRef().doc(id).collection('contenido').doc('actual').get().then((d) => OC.materiales(JSON.parse((d.data() || {}).datos || '{}'))).catch((e) => { presCache.delete(id); throw e; }));
    return presCache.get(id);
  }
  async function desdePresupuesto() {
    const o = O;
    estado('Buscando presupuestos…');
    const l = (await propsRef().get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.estado !== 'rechazada')
      .sort((a, b) => ((b.proyecto === o.proyecto && o.proyecto) - (a.proyecto === o.proyecto && o.proyecto)) || ((b.estado === 'aprobada') - (a.estado === 'aprobada')) || String(b.numero || '').localeCompare(String(a.numero || ''), 'es', { numeric: true }));
    estado('');
    if (!l.length) { alert('No hay presupuestos guardados en Propuestas y presupuestos.'); return; }
    let pid = (o.presupuesto || {}).id || l[0].id;
    const d = document.createElement('dialog'); d.className = 'ch-dlg oc-dlg oc-dlg-pres'; document.body.append(d);
    const fila = (m, ya, i) => { const pend = Math.max(0, OC.red(m.cant - ya, 4)), enEsta = o.lineas.filter((x) => x.ref === m.ref).reduce((s, x) => s + N(x.cant), 0);
      return `<tr class="${pend <= 0 && !enEsta ? 'oc-pres-ok' : ''}"><td><input type="checkbox" data-i="${i}"${enEsta || pend > 0 ? ' checked' : ''}></td><td>${E(m.nombre)}<small>${E(m.cod)}${m.usos.length ? ` · ${E([...new Set(m.usos)].slice(0, 2).join(', '))}${new Set(m.usos).size > 2 ? '…' : ''}` : ''}</small></td><td>${E(m.und)}</td><td class="n">${OC.cant(m.cant)}</td><td class="n">${OC.cant(ya)}</td><td class="n${pend <= 0 ? ' oc-verde' : ''}">${pend <= 0 ? 'Completo' : OC.cant(pend)}</td><td class="n"><input data-q="${i}" inputmode="decimal" value="${enEsta ? OC.cant(enEsta) : pend > 0 ? OC.cant(pend) : ''}"></td></tr>`; };
    let mats = [];
    const pintarD = async () => {
      d.innerHTML = `<form method="dialog"><h3>Cargar materiales del presupuesto</h3><p>Elige el presupuesto; se proponen las cantidades que faltan por pedir. Quita la marca o baja la cantidad de lo que no vas a comprar ahora.</p>
        <label>Presupuesto<select data-pres>${l.map((p) => `<option value="${E(p.id)}"${p.id === pid ? ' selected' : ''}>${E([p.numero, p.titulo, p.cliente].filter(Boolean).join(' · '))}${p.estado === 'aprobada' ? ' ✓ aprobado' : ''}${o.proyecto && p.proyecto === o.proyecto ? ' (de este proyecto)' : ''}</option>`).join('')}</select></label>
        <div class="pa-scroll oc-dlg-tabla" id="oc-pres-tabla"><p class="pa-sub">Cargando…</p></div>
        <div class="ch-dlg-pie"><label class="oc-check" style="margin-right:auto"><input type="checkbox" data-todos checked> Marcar todo</label><button value="no" class="ch-btn" formnovalidate>Cancelar</button><button value="si" class="ch-btn prim">Pasar a la orden</button></div></form>`;
      if (!d.open) d.showModal();
      try {
        mats = await materialesPres(pid); const ya = OC.pedido(ords, pid, o.id);
        $('oc-pres-tabla').innerHTML = mats.length ? `<table class="pa-tabla"><thead><tr><th></th><th>Material</th><th>Und</th><th class="n">Presupuestado</th><th class="n">Ya pedido</th><th class="n">Falta</th><th class="n">Pedir ahora</th></tr></thead><tbody>${mats.map((m, i) => fila(m, ya.get(m.ref) || 0, i)).join('')}</tbody></table>` : '<p class="py-vacio">Este presupuesto no tiene materiales en sus APUs (las actividades con precio escrito a mano no traen materiales).</p>';
      } catch (e) { $('oc-pres-tabla').innerHTML = `<p class="pa-sub">${E(error(e))}</p>`; }
    };
    d.addEventListener('change', (ev) => {
      if (ev.target.dataset.pres != null) { pid = ev.target.value; pintarD(); }
      if (ev.target.dataset.todos != null) d.querySelectorAll('[data-i]').forEach((x) => { x.checked = ev.target.checked; });
    });
    d.addEventListener('input', (ev) => { const q = ev.target.dataset.q; if (q != null) { const c = d.querySelector(`[data-i="${q}"]`); if (c) c.checked = N(ev.target.value) > 0; } });
    await pintarD();
    const v = await new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue), { once: true }));
    const elegidos = [...d.querySelectorAll('[data-i]:checked')].map((x) => ({ m: mats[+x.dataset.i], q: N(d.querySelector(`[data-q="${x.dataset.i}"]`).value) })).filter((x) => x.q > 0);
    const quitados = [...d.querySelectorAll('[data-i]:not(:checked)')].map((x) => mats[+x.dataset.i].ref);
    setTimeout(() => d.remove(), 0);
    if (v !== 'si') return;
    const p = l.find((x) => x.id === pid);
    if (o.presupuesto && o.presupuesto.id !== pid) o.lineas.forEach((x) => { delete x.ref; });
    o.presupuesto = { id: pid, numero: p.numero || '', titulo: p.titulo || '' };
    if (!o.proyecto && p.proyecto) o.proyecto = p.proyecto;
    // las líneas de ese presupuesto se reemplazan por lo elegido; lo que se desmarcó, sale
    o.lineas = o.lineas.filter((x) => !(x.ref && (quitados.includes(x.ref) || elegidos.some((e) => e.m.ref === x.ref))));
    o.lineas = o.lineas.filter((x) => x.desc || N(x.cant) !== 1 || N(x.precio));
    elegidos.forEach(({ m, q }) => o.lineas.push({ ...lineaNueva(), cod: m.cod, desc: m.nombre, und: m.und, cant: q, precio: m.precio, ref: m.ref }));
    if (!o.lineas.length) o.lineas.push(lineaNueva());
    o.sucio = true; pintarOrden(); estado(`${elegidos.length} material${elegidos.length === 1 ? '' : 'es'} del presupuesto en la orden`);
  }
  async function pintarControl() {
    const o = O, el = $('oc-pres'); if (!el || !o.presupuesto) return;
    const pid = o.presupuesto.id;
    let mats; try { mats = await materialesPres(pid); } catch (e) { el.querySelector('.pa-sub').textContent = puede('presupuestos.ver') ? error(e) : 'No tienes permiso para ver el presupuesto.'; return; }
    if (O !== o) return;
    const ya = OC.pedido(ords, pid, o.id), esta = new Map();
    o.lineas.forEach((l) => { if (l.ref) esta.set(l.ref, (esta.get(l.ref) || 0) + N(l.cant)); });
    const usados = mats.filter((m) => esta.has(m.ref) || ya.has(m.ref));
    const fuera = o.lineas.filter((l) => l.desc && !l.ref);
    const ed = editable();
    el.innerHTML = `<div class="oc-pres-cab"><h3>📋 Control contra el presupuesto ${E(o.presupuesto.numero || '')}</h3><span class="pa-sub">${E(o.presupuesto.titulo || '')}</span>${ed ? '<span class="der"><button type="button" class="pc-mini" data-a="presupuesto">Cambiar cantidades</button><button type="button" class="pc-mini py-borrar" data-a="pres-quitar">Desvincular</button></span>' : ''}</div>
      ${usados.length ? `<div class="pa-scroll"><table class="pa-tabla"><thead><tr><th>Material</th><th>Und</th><th class="n">Presupuestado</th><th class="n">Otras órdenes</th><th class="n">Esta orden</th><th class="n">Saldo</th></tr></thead><tbody>${usados.map((m) => { const a = ya.get(m.ref) || 0, b = esta.get(m.ref) || 0, saldo = OC.red(m.cant - a - b, 4);
        return `<tr><td>${E(m.nombre)}</td><td>${E(m.und)}</td><td class="n">${OC.cant(m.cant)}</td><td class="n">${OC.cant(a)}</td><td class="n"><b>${OC.cant(b)}</b></td><td class="n ${saldo < 0 ? 'oc-rojo' : saldo === 0 ? 'oc-verde' : ''}">${saldo < 0 ? `Se pasa ${OC.cant(-saldo)}` : saldo === 0 ? 'Completo' : OC.cant(saldo)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="pa-sub">Ninguna línea de esta orden viene del presupuesto todavía.</p>'}
      <p class="pa-sub">${mats.length - usados.length > 0 ? `${mats.length - usados.length} material${mats.length - usados.length === 1 ? '' : 'es'} del presupuesto sin pedir todavía. ` : 'Todos los materiales del presupuesto tienen pedido. '}${fuera.length ? `<b>${fuera.length} línea${fuera.length === 1 ? '' : 's'} fuera del presupuesto:</b> ${fuera.map((l) => E(l.desc)).join(', ')}.` : ''}</p>`;
  }

  // ---- proveedores
  function pintarProveedores() {
    $('oc-cuerpo').innerHTML = `<div class="admin-card"><div class="oc-filtros"><input type="search" class="pa-buscar" data-f="q" placeholder="Buscar proveedor o NIT" value="${E(f.q)}"><span class="der">${puede('proveedores.crear') ? '<button type="button" class="btn btn-primary btn-sm" data-a="prov-nuevo">Nuevo proveedor</button>' : ''}</span></div>
      ${provs.length ? `<div class="pa-scroll"><table class="pa-tabla pa-lista"><thead><tr><th>Proveedor</th><th>NIT</th><th>Contacto</th><th>Teléfono</th><th>Correo</th><th>Ciudad</th><th class="n">Órdenes</th><th></th></tr></thead><tbody>${provs.filter((p) => PR.coincide(f.q, p.nombre, p.nit, p.contacto, p.ciudad)).map((p) => `<tr data-prov="${E(p.id)}"><td><strong>${E(p.nombre)}</strong></td><td>${E(p.nit)}</td><td>${E(p.contacto)}</td><td>${E(p.telefono)}</td><td>${E(p.correo)}</td><td>${E(p.ciudad)}</td><td class="n">${ords.filter((o) => (o.proveedor || {}).id === p.id).length}</td><td class="n">${puede('proveedores.eliminar') ? `<button type="button" class="pc-mini py-borrar" data-prov-borrar="${E(p.id)}">Eliminar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="py-vacio">Guarda aquí a tus proveedores para llenarlos en las órdenes con un clic.</div>'}</div>`;
  }
  async function editarProv(id) {
    const p = provs.find((x) => x.id === id) || {}, c = (n, t, extra = '') => `<label>${t}<input name="${n}" value="${E(p[n] || '')}" ${extra}></label>`;
    const r = await dialogo(`<h3>${id ? 'Editar proveedor' : 'Nuevo proveedor'}</h3><div class="pa-campos">${c('nombre', 'Razón social', 'required maxlength="120"')}${c('nit', 'NIT', 'placeholder="900123456-7" maxlength="20"')}${c('contacto', 'Contacto')}${c('telefono', 'Teléfono')}${c('correo', 'Correo', 'type="email"')}${c('direccion', 'Dirección')}${c('ciudad', 'Ciudad')}${c('pago', 'Condiciones de pago habituales')}</div>
      <div class="ch-dlg-pie"><button value="no" class="ch-btn" formnovalidate>Cancelar</button><button value="si" class="ch-btn prim">Guardar</button></div>`);
    if (r.v !== 'si') return;
    const x = Object.fromEntries(['nombre', 'nit', 'contacto', 'telefono', 'correo', 'direccion', 'ciudad', 'pago'].map((k) => [k, r.d.querySelector(`[name=${k}]`).value.trim()]));
    if (!x.nombre) return;
    try { await (id ? provRef().doc(id).set({ ...x, modificado_en: ahora() }, { merge: true }) : provRef().add({ ...x, creado_en: ahora() })); estado('Proveedor guardado'); } catch (e) { estado(error(e), true); }
  }

  // ---- destinos frecuentes
  function pintarDestinos() {
    G = G || { destinos: copia(cfg.destinos || []) };
    const c = (i, k, ph = '') => `<td><input data-d="${i}.${k}" value="${E(G.destinos[i][k] || '')}" placeholder="${ph}"></td>`;
    $('oc-cuerpo').innerHTML = `<div class="admin-card"><p class="pa-sub">Bodegas, obras y sitios a donde se suele pedir material. En cada orden se eligen con un clic y quedan impresos en el PDF para el proveedor.</p>
      <div class="pa-scroll"><table class="pa-tabla oc-dest"><thead><tr><th>Lugar</th><th>Dirección</th><th>Municipio</th><th>Recibe</th><th>Teléfono</th><th>Indicaciones</th><th></th></tr></thead><tbody>${G.destinos.map((d, i) => `<tr>${c(i, 'nombre', 'Bodega principal')}${c(i, 'direccion')}${c(i, 'municipio')}${c(i, 'contacto')}${c(i, 'telefono')}${c(i, 'indicaciones', 'Horario, acceso…')}<td><button type="button" class="pc-mini py-borrar" data-dest-quitar="${i}">×</button></td></tr>`).join('')}</tbody></table></div>
      <div class="oc-acciones"><button type="button" class="pc-mini" data-a="dest-nuevo">+ Agregar destino</button><button type="button" class="btn btn-primary btn-sm" data-a="dest-guardar">Guardar destinos</button></div></div>`;
  }
  // ---- ajustes
  function pintarAjustes() {
    const a = cfg;
    $('oc-cuerpo').innerHTML = `<div class="admin-card"><div class="pa-campos">
      <label>Prefijo del consecutivo<input data-g="prefijo" value="${E(a.prefijo)}" maxlength="8"></label>
      <label>Última orden numerada<input value="${E(OC.numero(a.prefijo, N(a.consecutivo)))}" disabled></label>
      <label>Tope sin aprobación (COP)<input data-g="tope" value="${E(a.tope || '')}" inputmode="decimal" placeholder="0 = todas se aprueban"></label>
      <label>IVA por defecto de las líneas (%)<input data-g="iva" value="${E(a.iva)}" inputmode="decimal"></label>
      <label class="ancho">Condiciones de pago por defecto<input data-g="pago" value="${E(a.pago)}"></label>
      <label class="ancho">Observaciones que salen en cada orden<textarea data-g="notas" rows="3">${E(a.notas)}</textarea></label></div>
      <p class="pa-sub" style="margin-top:12px">Quién aprueba y hasta qué monto se define en <b>Usuarios y permisos</b> (permiso "Aprobar" de Órdenes de compra y tope por persona). Las órdenes cuyo total no supere el tope sin aprobación se aprueban solas al enviarlas.</p>
      <div class="oc-acciones"><button type="button" class="btn btn-primary btn-sm" data-a="ajustes-guardar">Guardar ajustes</button></div></div>`;
  }

  // ------------------------------------------------------------ PDF corporativo
  // Mapa pequeño del lugar de entrega: teselas de OpenStreetMap compuestas en un canvas, con el punto marcado
  async function mapaImg(lat, lng, z = 15, w = 400, h = 300) {
    try {
      const n = 2 ** z, lr = (lat * Math.PI) / 180, px = ((lng + 180) / 360) * n * 256, py = ((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2) * n * 256;
      const x0 = px - w / 2, y0 = py - h / 2, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
      const carga = (u) => new Promise((ok, mal) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = mal; im.src = u; });
      const tareas = [];
      for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + w) / 256); tx++) for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + h) / 256); ty++) tareas.push(carga(`https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`).then((im) => g.drawImage(im, tx * 256 - x0, ty * 256 - y0)));
      await Promise.race([Promise.all(tareas), new Promise((_, mal) => setTimeout(() => mal(new Error('tiempo')), 6000))]);
      const cx = w / 2, cy = h / 2;
      g.fillStyle = '#c62828'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy - 18, 12, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(cx, cy); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy - 18, 4.5, 0, Math.PI * 2); g.fill();
      g.font = '12px sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(w - 118, h - 17, 118, 17); g.fillStyle = '#333'; g.fillText('© OpenStreetMap', w - 112, h - 5);
      return cv.toDataURL('image/jpeg', 0.85);
    } catch (e) { return null; }
  }
  async function pdf(o, etiqueta = '', sinValores = false) {
    if (sinValores) etiqueta = [etiqueta, 'Solo materiales y cantidades'].filter(Boolean).join(' · ');
    const dineroPdf = (v, x) => OC.dinero(v, x).replace('\u2212', '-');
    estado('Preparando PDF…');
    if (typeof PYInforme === 'undefined') await PY.libreria('assets/js/proyectos-informes.js');
    await PY.libreria('assets/vendor/jspdf.umd.min.js'); await PY.libreria('assets/vendor/jspdf.plugin.autotable.min.js');
    const B = PYInforme.base, logo = (await B.imagen('assets/img/logo-dismelec-pdf.jpg')) || (await B.imagen('assets/img/logo-dismelec.png'));
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'letter' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14, A = W - 2 * M;
    const MAR = B.MARINO, AZ = [0, 132, 208], TX = B.TEXTO, GR = B.GRIS, t = OC.totales(o), aj = PR.AJUSTES, emp = aj.pres || {};
    const letra = (e, s, c) => doc.setFont('helvetica', e).setFontSize(s).setTextColor(...c);
    if (logo) { const h = 15, w = h * logo.w / logo.h; doc.addImage(logo.url, 'PNG', M, 10, w, h, 'logo', 'FAST'); }
    letra('bold', 15, MAR).text('ORDEN DE COMPRA', W - M, 15, { align: 'right' });
    letra('bold', 13, AZ).text(o.numero || 'BORRADOR', W - M, 21.5, { align: 'right' });
    letra('normal', 8.5, GR).text(`${N(o.version) > 1 ? `Versión ${N(o.version)} · ` : ''}${fecha(o.fecha)}${etiqueta ? ` · ${etiqueta}` : ''}${['borrador', 'pendiente', 'rechazada'].includes(o.estado) ? ' · SIN APROBAR' : ''}`, W - M, 26.5, { align: 'right' });
    letra('normal', 7.8, TX).text(`DISMELEC INGENIEROS S.A.S.  ·  NIT ${aj.nit}  ·  ${aj.ciudad}  ·  ${emp.telefono || ''}  ·  ${emp.correo || ''}`, M, 31);
    doc.setDrawColor(...MAR).setLineWidth(0.6).line(M, 33, W - M, 33);
    const p = o.proveedor || {}, d = o.destino || {}, OSC = [55, 65, 81], LIN = [222, 227, 234];
    // Franja con los datos de la orden: el proyecto primero y en grande
    const proy = nomProy(o.proyecto) || o.centro || 'Sin proyecto';
    const subP = [o.presupuesto ? [o.presupuesto.numero, o.presupuesto.titulo].filter(Boolean).join(' · ') : '', nomProy(o.proyecto) && o.centro ? `Centro de costos: ${o.centro}` : ''].filter(Boolean).join('   ·   ');
    const corta = (s2) => (s2 && /^\d{4}-\d\d-\d\d/.test(s2) ? s2.split('-').reverse().join('/') : s2);
    const datos = [['Fecha', corta(o.fecha)], ['Entrega', corta(o.entrega) || 'A convenir'], ['Tipo', OC.TIPOS[o.tipo] || ''], ['Pago', o.pago || '—'], ['Moneda', o.moneda === 'USD' ? `USD · TRM ${OC.cant(o.trm)}` : 'COP'], ...(N(o.anticipo) ? [['Anticipo', `${OC.cant(o.anticipo)} %`]] : [])];
    let y = 37; const hF = 18, wP = A * 0.34;
    doc.setFillColor(246, 247, 249).setDrawColor(...LIN).setLineWidth(0.25).roundedRect(M, y, A, hF, 1.5, 1.5, 'FD');
    letra('bold', 6.8, GR).text('PROYECTO', M + 3, y + 4.6);
    letra('bold', 10.5, B.TINTA); const pl = doc.splitTextToSize(proy, wP - 6); doc.text(pl[0], M + 3, y + 9.6);
    if (subP) { letra('normal', 7, GR); doc.text(doc.splitTextToSize(subP, wP - 6)[0], M + 3, y + 13.8); }
    const wc = (A - wP) / datos.length;
    datos.forEach(([k, v], i) => { const x = M + wP + i * wc; doc.setDrawColor(...LIN).line(x, y + 3, x, y + hF - 3); letra('bold', 6.8, GR).text(k.toUpperCase(), x + 2.5, y + 6.2); letra('normal', 8, B.TINTA); doc.splitTextToSize(String(v || '—'), wc - 4).slice(0, 2).forEach((s2, j) => doc.text(s2, x + 2.5, y + 10.8 + j * 3.6)); });
    y += hF + 4;
    // Proveedor y lugar de entrega lado a lado; el lugar lleva el mapa a todo lo ancho y debajo la dirección
    const w2 = (A - 4) / 2, pad = 3, mapW = w2 - 2 * pad, mapH = 38;
    const lineas = (w, filas) => { const l = []; filas.filter(([, v]) => v).forEach(([k, v]) => { doc.setFont('helvetica', 'normal').setFontSize(8.3); doc.splitTextToSize(`${k ? `${k}: ` : ''}${v}`, w - 2 * pad - (k ? 2 : 0)).forEach((s2, i) => l.push([s2, i === 0 && !!k, k])); }); return l; };
    const fP = [['', p.nombre], ['NIT', p.nit], ['Contacto', p.contacto], ['Teléfono', p.telefono], ['Correo', p.correo], ['Dirección', p.direccion]];
    const hayMapa = typeof MAPA !== 'undefined' && MAPA.hay(d.lat, d.lng), img = hayMapa ? await mapaImg(+d.lat, +d.lng, 16, 660, 300) : null;
    const fE = [['', d.nombre || ''], ['Dirección', [d.direccion, d.municipio].filter(Boolean).join(', ')], ['Coordenadas', hayMapa ? `${MAPA.fmt(d.lat)}, ${MAPA.fmt(d.lng)}` : ''], ['Recibe', [d.contacto, d.telefono].filter(Boolean).join(' · ')], ['Indicaciones', d.indicaciones]];
    const lP = lineas(w2, fP), lE = lineas(w2, fE), yTxtE = img ? mapH + 4 : 0;
    const hC = Math.max(9 + lP.length * 4 + 2, 9 + yTxtE + lE.length * 4 + 2 + (img ? 3 : 0));
    const caja = (x, titulo, l, dy = 0) => {
      doc.setDrawColor(...LIN).setLineWidth(0.25).roundedRect(x, y, w2, hC, 1.5, 1.5, 'S');
      letra('bold', 7.5, MAR).text(titulo, x + pad, y + 5);
      l.forEach(([s2, rot, k], i) => { const yy = y + 10 + dy + i * 4; if (rot) { letra('bold', 8.3, OSC); const an = doc.getTextWidth(`${k}: `); doc.text(`${k}:`, x + pad, yy); letra('normal', 8.3, B.TINTA).text(s2.slice(k.length + 1).trim(), x + pad + an + 0.4, yy); } else letra(i === 0 ? 'bold' : 'normal', 8.3, B.TINTA).text(s2, x + pad, yy); });
    };
    caja(M, 'PROVEEDOR', lP); caja(M + w2 + 4, 'LUGAR DE ENTREGA', lE, yTxtE);
    if (img) {
      const xm = M + w2 + 4 + pad, ym = y + 7.5;
      doc.addImage(img, 'JPEG', xm, ym, mapW, mapH, 'mapa', 'FAST'); doc.setDrawColor(...LIN).roundedRect(xm, ym, mapW, mapH, 1, 1, 'S'); doc.link(xm, ym, mapW, mapH, { url: MAPA.enlace(d.lat, d.lng) });
      letra('normal', 7, AZ).text('Abrir en Google Maps', M + w2 + 4 + w2 - pad, y + hC - 2.5, { align: 'right' }); doc.link(M + w2 + 4 + w2 - pad - 28, y + hC - 5.5, 28, 4, { url: MAPA.enlace(d.lat, d.lng) });
    }
    y += hC + 5;
    // Tabla de materiales: sobria, sin rejilla ni encabezado de color. Sin valores: solo material y cantidad.
    const filas = o.lineas.filter((l) => l.desc || N(l.cant));
    const alin = sinValores ? { 0: 'center', 3: 'center', 4: 'right' } : { 0: 'center', 3: 'center', 4: 'right', 5: 'right', 6: 'right', 7: 'right', 8: 'right' };
    doc.autoTable({
      startY: y, margin: { left: M, right: M, bottom: 18 }, theme: 'plain',
      head: [sinValores ? ['#', 'Código', 'Descripción', 'Und', 'Cantidad'] : ['#', 'Código', 'Descripción', 'Und', 'Cant.', 'Vr. unitario', 'Dcto', 'IVA', 'Total']],
      body: filas.map((l, i) => { const c = t.lineas[o.lineas.indexOf(l)]; return sinValores ? [i + 1, l.cod || '', l.desc, l.und, OC.cant(c.cant)] : [i + 1, l.cod || '', l.desc, l.und, OC.cant(c.cant), dineroPdf(c.precio, o), N(l.dcto) ? `${OC.cant(l.dcto)} %` : '', `${OC.cant(l.iva)} %`, dineroPdf(c.total, o)]; }),
      styles: { font: 'helvetica', fontSize: 7.6, cellPadding: { top: 1.25, bottom: 1.25, left: 1.4, right: 1.4 }, textColor: B.TINTA, valign: 'middle' },
      headStyles: { fillColor: [241, 243, 246], textColor: OSC, fontStyle: 'bold', fontSize: 7 },
      columnStyles: sinValores ? { 0: { halign: 'center', cellWidth: 8, textColor: GR }, 1: { cellWidth: 18, textColor: OSC }, 3: { halign: 'center', cellWidth: 14 }, 4: { halign: 'right', cellWidth: 22, fontStyle: 'bold' } }
        : { 0: { halign: 'center', cellWidth: 7, textColor: GR }, 1: { cellWidth: 15, textColor: OSC }, 3: { halign: 'center', cellWidth: 10 }, 4: { halign: 'right', cellWidth: 12 }, 5: { halign: 'right', cellWidth: 22 }, 6: { halign: 'right', cellWidth: 11 }, 7: { halign: 'right', cellWidth: 11 }, 8: { halign: 'right', cellWidth: 24, fontStyle: 'bold' } },
      didParseCell: (q) => { if (q.section === 'head') q.cell.styles.halign = alin[q.column.index] || 'left'; },
      didDrawCell: (q) => { doc.setDrawColor(...(q.section === 'head' ? [200, 206, 214] : [232, 235, 240])).setLineWidth(q.section === 'head' ? 0.3 : 0.2).line(q.cell.x, q.cell.y + q.cell.height, q.cell.x + q.cell.width, q.cell.y + q.cell.height); },
    });
    y = doc.lastAutoTable.finalY + 4;
    const filasT = sinValores ? [] : [['Subtotal', t.bruto], ...(t.dcto ? [['Descuentos', -t.dcto]] : []), ['IVA', t.iva], ...(t.rete ? [[`Retención (${OC.cant(o.rete)} %)`, -t.rete]] : []), ['TOTAL', t.total], ...(t.anticipo ? [[`Anticipo (${OC.cant(o.anticipo)} %)`, t.anticipo]] : [])];
    if (y + filasT.length * 5.5 + 30 > H - 18) { doc.addPage(); y = 18; }
    const xT = sinValores ? W - M : W - M - 72;
    filasT.forEach(([k, v], i) => { const fin = k === 'TOTAL'; if (fin) doc.setDrawColor(...B.TINTA).setLineWidth(0.4).line(xT, y + i * 5.5 - 4, W - M, y + i * 5.5 - 4); letra(fin ? 'bold' : 'normal', fin ? 10 : 8.3, fin ? B.TINTA : TX).text(k, xT + 2, y + i * 5.5); doc.text(dineroPdf(v, o), W - M - 2, y + i * 5.5, { align: 'right' }); });
    letra('bold', 7.5, MAR).text('CONDICIONES Y OBSERVACIONES', M, y);
    letra('normal', 8, TX); const nt = doc.splitTextToSize(o.notas || '', xT - M - 6); doc.text(nt, M, y + 4.5);
    y = Math.max(y + filasT.length * 5.5, y + 4.5 + nt.length * 3.6) + 6;
    const ap = o.bitacora.slice().reverse().find((b) => /^Aprob/.test(b.acc));
    const elab = (o.bitacora[0] || {}).por || yo.nombre;
    if (y > H - 26) { doc.addPage(); y = 18; }
    letra('normal', 8, GR).text(`Elaboró: ${elab}${ap ? `     ·     Aprobó: ${ap.por} (${new Date(ap.f).toLocaleDateString('es-CO')})` : ''}`, M, y);
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setDrawColor(...AZ).setLineWidth(0.4).line(M, H - 12, W - M, H - 12); letra('normal', 7.5, GR).text(`${o.numero || 'Orden de compra'} · Cite este número en la remisión y la factura`, M, H - 8); doc.text(`Página ${i} de ${n}`, W - M, H - 8, { align: 'right' }); }
    PY.bajar(doc.output('blob'), `${o.numero || 'Orden de compra'}${N(o.version) > 1 ? ` v${N(o.version)}` : ''}${sinValores ? ' (cantidades)' : ''} - ${(p.nombre || '').slice(0, 40)}.pdf`.replace(/[\\/:*?"<>|]/g, ''));
    estado('');
  }

  // ------------------------------------------------------------ Excel
  async function excel(lista, detalle) {
    estado('Preparando Excel…');
    await PY.libreria('assets/vendor/exceljs.min.js');
    const wb = new window.ExcelJS.Workbook(), azul = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } }, fuente = { name: 'Arial', size: 10 };
    const COP = '"$" #,##0', cab = (ws, r) => { ws.getRow(r).eachCell((c) => { c.font = { ...fuente, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = azul; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; }); };
    if (detalle) {
      const o = lista[0], t = OC.totales(o), ws = wb.addWorksheet(o.numero || 'Orden'), p = o.proveedor || {}, d = o.destino || {};
      ws.columns = [{ width: 5 }, { width: 12 }, { width: 46 }, { width: 8 }, { width: 11 }, { width: 15 }, { width: 9 }, { width: 9 }, { width: 17 }, { width: 11 }, { width: 11 }];
      ws.addRow([`ORDEN DE COMPRA ${o.numero || ''}${N(o.version) > 1 ? ` · versión ${N(o.version)}` : ''}`]).font = { ...fuente, bold: true, size: 14, color: { argb: 'FF1F4E79' } };
      [['Estado', OC.ESTADOS[o.estado][0]], ['Fecha', o.fecha], ['Entrega requerida', o.entrega], ['Proveedor', `${p.nombre}${p.nit ? ` · NIT ${p.nit}` : ''}`], ['Contacto proveedor', [p.contacto, p.telefono, p.correo].filter(Boolean).join(' · ')], ['Proyecto / centro de costos', [nomProy(o.proyecto), o.centro].filter(Boolean).join(' · ')], ['Destino del material', [d.nombre, d.direccion, d.municipio].filter(Boolean).join(' · ')], ['Recibe', [d.contacto, d.telefono].filter(Boolean).join(' · ')], ['Indicaciones', d.indicaciones], ['Condiciones de pago', o.pago], ['Moneda', o.moneda === 'USD' ? `USD (TRM ${o.trm})` : 'COP']].forEach(([k, v]) => { const r = ws.addRow([k, '', v || '']); r.getCell(1).font = { ...fuente, bold: true }; ws.mergeCells(r.number, 1, r.number, 2); r.getCell(3).font = fuente; });
      ws.addRow([]);
      const h = ws.addRow(['#', 'Código', 'Descripción', 'Und', 'Cantidad', 'Vr. unitario', 'Dcto %', 'IVA %', 'Total', 'Recibido', 'Pendiente']); cab(ws, h.number);
      const fmt = o.moneda === 'USD' ? '"US$" #,##0.00' : COP, f0 = h.number + 1;
      o.lineas.forEach((l, i) => {
        const c = t.lineas[i], r = ws.addRow([i + 1, l.cod, l.desc, l.und, c.cant, c.precio, N(l.dcto) / 100, N(l.iva) / 100, null, c.recibido, null]), n = r.number;
        r.getCell(9).value = { formula: `ROUND(E${n}*F${n}*(1-G${n})*(1+H${n}),${o.moneda === 'USD' ? 2 : 0})`, result: c.total };
        r.getCell(11).value = { formula: `MAX(0,E${n}-J${n})`, result: c.pendiente };
        r.eachCell((x) => { x.font = fuente; }); r.getCell(6).numFmt = fmt; r.getCell(9).numFmt = fmt; r.getCell(7).numFmt = '0%'; r.getCell(8).numFmt = '0%';
      });
      const fN = ws.lastRow.number, tot = (k, formula, result) => { const r = ws.addRow(['', '', '', '', '', '', '', k, { formula, result }]); r.getCell(8).font = { ...fuente, bold: true }; r.getCell(9).font = { ...fuente, bold: true }; r.getCell(9).numFmt = fmt; ws.mergeCells(r.number, 6, r.number, 8); r.getCell(6).value = k; r.getCell(6).alignment = { horizontal: 'right' }; r.getCell(6).font = { ...fuente, bold: true }; return r.number; };
      const rs = tot('Subtotal con IVA', `SUM(I${f0}:I${fN})`, t.base + t.iva);
      const rr = tot(`Retención (${OC.cant(o.rete)} %)`, `-ROUND(SUMPRODUCT(E${f0}:E${fN},F${f0}:F${fN},1-G${f0}:G${fN})*${N(o.rete) / 100},${o.moneda === 'USD' ? 2 : 0})`, -t.rete);
      tot('TOTAL', `I${rs}+I${rr}`, t.total);
      ws.addRow([]); ws.addRow(['Observaciones', '', o.notas || '']).getCell(1).font = { ...fuente, bold: true };
    } else {
      const ws = wb.addWorksheet('Órdenes de compra');
      ws.columns = [12, 12, 22, 34, 14, 28, 30, 12, 16, 16, 11, 16].map((w) => ({ width: w }));
      const h = ws.addRow(['Orden', 'Fecha', 'Estado', 'Proveedor', 'NIT', 'Proyecto', 'Destino', 'Entrega', 'Total', 'Facturado', '% recibido', 'Atrasada']); cab(ws, 1);
      lista.forEach((o) => { const r = o.resumen || {}, row = ws.addRow([o.numero, o.fecha, OC.ESTADOS[o.estado][0], (o.proveedor || {}).nombre, (o.proveedor || {}).nit, nomProy(o.proyecto) || o.centro || '', [(o.destino || {}).nombre, (o.destino || {}).municipio].filter(Boolean).join(' · '), o.entrega, N(r.total), N(r.facturado), N(r.pct) / 100, OC.vencida(o) ? 'Sí' : '']); row.eachCell((c) => { c.font = fuente; }); row.getCell(9).numFmt = o.moneda === 'USD' ? '"US$" #,##0.00' : COP; row.getCell(10).numFmt = row.getCell(9).numFmt; row.getCell(11).numFmt = '0%'; });
      ws.autoFilter = { from: 'A1', to: `L${ws.lastRow.number}` }; ws.views = [{ state: 'frozen', ySplit: 1 }];
    }
    const buf = await wb.xlsx.writeBuffer();
    PY.bajar(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), detalle ? `${lista[0].numero || 'Orden de compra'}.xlsx` : `Ordenes de compra ${OC.hoyISO()}.xlsx`);
    estado('');
  }

  // ------------------------------------------------------------ eventos
  function enganchar() {
    const r = raiz();
    r.addEventListener('click', async (ev) => {
      const ck = ev.target.closest('[data-ocsel]');
      if (ck) { ev.stopPropagation(); const id = ck.dataset.ocsel; if (id === '*') { const l = filtradas(); if (ck.checked) l.forEach((o) => sel.add(o.id)); else l.forEach((o) => sel.delete(o.id)); } else if (ck.checked) sel.add(id); else sel.delete(id); pintar(); return; }
      if (ev.target.closest('td.oc-sel')) return;
      if (ev.target.closest('details.oc-pdfm') && !ev.target.closest('button')) return; // abrir el menú sin abrir la orden
      const b = ev.target.closest('button,[data-abrir],[data-prov]'); if (!b) return;
      const x = b.dataset;
      if (x.ocBorrar) { if (!borraOC()) return; const o = ords.find((y) => y.id === x.ocBorrar); if (!o || !confirm(`¿Eliminar la orden ${o.numero || ''}? No se puede recuperar.`)) return; try { await borrarOrdenes([o.id]); estado('Orden eliminada'); pintar(); } catch (e) { estado(error(e), true); } return; }
      if (x.a === 'borrar-sel') { if (!borraOC() || !sel.size) return; const n = sel.size; if (!confirm(`¿Eliminar ${n === 1 ? '1 orden' : `${n} órdenes`} de compra? No se pueden recuperar.`)) return; try { await borrarOrdenes([...sel]); estado(n === 1 ? 'Orden eliminada' : `${n} órdenes eliminadas`); pintar(); } catch (e) { estado(error(e), true); pintar(); } return; }
      if (x.tab) { tab = x.tab; G = null; f.q = ''; pintar(); document.querySelectorAll('.admin-sidebar-sublink[data-sub=compras]').forEach((l) => l.classList.toggle('active', l.dataset.subTab === tab)); return; }
      if (x.kpi != null) { f.estado = f.estado === x.kpi ? '' : x.kpi; pintar(); return; }
      if (x.pdf) { const o = ords.find((y) => y.id === x.pdf); if (o) pdf(o, '', x.sv === '1').catch((e) => estado(error(e), true)); const dm = b.closest('details'); if (dm) dm.removeAttribute('open'); return; }
      if (x.pdfv) { const el = $('oc-versiones'), v = (el._l || []).find((y) => String(y.version) === x.pdfv); if (v) pdf({ ...JSON.parse(v.datos) }, `versión anterior ${v.version}`).catch((e) => estado(error(e), true)); return; }
      if (x.abrir) { if (O && !salir()) return; abrir(x.abrir); return; }
      if (x.provBorrar) { const p = provs.find((y) => y.id === x.provBorrar); if (p && confirm(`¿Eliminar a ${p.nombre} de la lista? Las órdenes ya hechas conservan sus datos.`)) provRef().doc(p.id).delete().catch((e) => estado(error(e), true)); return; }
      if (x.prov) { if (puede('proveedores.editar')) editarProv(x.prov); return; }
      if (x.quitar != null) { O.lineas.splice(+x.quitar, 1); O.sucio = true; pintarOrden(); return; }
      if (x.destQuitar != null) { G.destinos.splice(+x.destQuitar, 1); pintarDestinos(); return; }
      const a = x.a; if (!a) return;
      if (a === 'nueva') { nueva(); return; }
      if (a === 'volver') { if (!salir()) return; O = null; pintar(); return; }
      if (a === 'excel-lista') { excel(filtradas(), false).catch((e) => estado(error(e), true)); return; }
      if (a === 'prov-nuevo') { editarProv(''); return; }
      if (a === 'dest-nuevo') { G.destinos.push({ id: uid(), nombre: '', direccion: '', municipio: '', contacto: '', telefono: '', indicaciones: '' }); pintarDestinos(); return; }
      if (a === 'dest-guardar') { try { await cfgRef().set({ destinos: G.destinos.filter((d) => d.nombre || d.direccion) }, { merge: true }); G = null; estado('Destinos guardados'); } catch (e) { estado(error(e), true); } return; }
      if (a === 'ajustes-guardar') {
        const g = (k) => r.querySelector(`[data-g=${k}]`).value;
        try { await cfgRef().set({ prefijo: g('prefijo').trim() || 'OC', tope: N(g('tope')), iva: N(g('iva')), pago: g('pago').trim(), notas: g('notas') }, { merge: true }); estado('Ajustes guardados'); } catch (e) { estado(error(e), true); }
        return;
      }
      if (O) accion(a, b);
    });
    r.addEventListener('input', (ev) => {
      const t = ev.target;
      if (t.dataset.f != null) { f[t.dataset.f] = t.value; if (tab === 'ordenes' && !O && $('oc-lista')) { pintarOrdenes(true); return; } if (t.tagName === 'INPUT' && (t.type === 'search' || t.type === 'text')) { const pos = t.selectionStart; pintar(); const n = r.querySelector(`[data-f="${t.dataset.f}"]`); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } else pintar(); return; }
      if (t.dataset.d) { const [i, k] = t.dataset.d.split('.'); G.destinos[+i][k] = t.value; return; }
      if (t.dataset.k && O) { const repinta = poner(t.dataset.k, t.value); O.sucio = true; if (repinta || t.tagName === 'SELECT') pintarOrden(); else refrescarTotales(); }
    });
    r.addEventListener('change', (ev) => {
      const t = ev.target; if (!O || !t.dataset.sel) return;
      if (t.dataset.sel === 'prov') { const p = provs.find((y) => y.id === t.value); O.proveedor = p ? provDe(p) : { ...O.proveedor, id: '' }; if (p && p.pago && !O.pago) O.pago = p.pago; }
      if (t.dataset.sel === 'dest') {
        if (t.value === '__obra') { const d = datosProy(O.proyecto); O.destino = { ...O.destino, nombre: nomProy(O.proyecto), direccion: d.direccion || '', municipio: d.municipio || '', contacto: d.responsable || O.destino.contacto, telefono: d.telefono || O.destino.telefono }; }
        else { const d = (cfg.destinos || []).find((y) => y.id === t.value); if (d) O.destino = { nombre: d.nombre || '', direccion: d.direccion || '', municipio: d.municipio || '', contacto: d.contacto || '', telefono: d.telefono || '', indicaciones: d.indicaciones || '', ...(MAPA.hay(d.lat, d.lng) ? { lat: d.lat, lng: d.lng } : {}) }; }
      }
      O.sucio = true; pintarOrden();
    });
  }
  // para el buscador del panel
  // desde el menú lateral (Compras › Órdenes de compra…)
  function irA(t) {
    if (!TABS.some((x) => x[0] === t)) return;
    if (O) { if (!salir()) return; O = null; }
    tab = t; G = null; if (yo && faltan && !faltan.size) pintar();
  }
  return { iniciar, detener, mostrar, irA, tabActual: () => tab, ordenes: () => ords, abrirOrden: (id) => { adminIrAModulo('compras'); const ir = () => { if (faltan && !faltan.size) abrir(id); else setTimeout(ir, 200); }; ir(); } };
})();
