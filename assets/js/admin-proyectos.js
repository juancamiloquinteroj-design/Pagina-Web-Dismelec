// DISMELEC -- módulo "Proyectos" del panel privado (admin.html). Acá se
// configura TODO lo que el cliente ve en portal-clientes.html: ficha,
// cronograma, presupuesto, avances con fotos, documentos, mensajes, qué
// usuarios entran a cada proyecto y qué secciones ven.
// Cálculos y gráficas: proyectos-core.js (PY). Permisos: firestore.rules.
// Ficha, cronograma, presupuesto y usuarios se guardan con "Guardar";
// avances, documentos y mensajes se guardan apenas se agregan.
const PA = (() => {
  const $ = (id) => document.getElementById(id);
  const E = PY.esc, db = () => dismelecDb, ahora = () => firebase.firestore.FieldValue.serverTimestamp();
  const uid = () => Math.random().toString(36).slice(2, 10);
  let yo = null, lista = [], clientes = [], buzon = {}, config = {}, soltar = [], soltarProy = [];
  let A = null; // proyecto abierto: {id, p, q, interno, sucio, avances, documentos, mensajes}
  let vista = 'lista', tab = 'datos', filtro = '', fEstado = '', form = null, listo = false, ocupado = false;
  const raiz = () => $('modulo-proyectos-gestion');
  const error = (e) => (e && e.code === 'permission-denied' ? 'La base de datos no dio permiso. Falta publicar las reglas (firestore.rules) en Firebase.' : authMensajeError(e));
  const ESTADOS = { planeacion: 'En planeación', ejecucion: 'En ejecución', pausa: 'En pausa', finalizado: 'Finalizado' };
  const TIPOS = ['Informe', 'Plano', 'Memoria de cálculo', 'Certificado', 'Acta', 'Propuesta', 'Radicado', 'Factura', 'Otro'];
  const TABS = [['datos', 'Datos'], ['cronograma', 'Cronograma'], ['presupuesto', 'Presupuesto'], ['materiales', 'Materiales'], ['avances', 'Avances y fotos'], ['documentos', 'Documentos'], ['mensajes', 'Mensajes'], ['acceso', 'Usuarios y visibilidad']];
  // pista: qué línea de tiempo se edita, 'etapas' (obra) o 'legal'
  let pista = 'etapas';
  const plantillas = (tipo) => { const x = (config.plantillas || []).filter((q) => (q.tipo || 'obra') === tipo); return x.length ? x : [tipo === 'legal' ? PY.PLANTILLA_LEGAL : PY.PLANTILLA]; };
  const tipoPista = () => (pista === 'legal' ? 'legal' : 'obra');
  const enPista = () => (pista === 'legal' ? PY.legal(A.p) : A.p);

  // ------------------------------------------------------------ inicio
  function iniciar(usuario) {
    detener();
    yo = usuario;
    if (!listo) { listo = true; enganchar(); PY.activarTips(); }
    const malo = (e) => { if (vista === 'lista') raiz().innerHTML = `<div class="pa"><div class="admin-card"><h2>No se pudieron cargar los proyectos</h2><p class="pa-sub">${E(error(e))}</p></div></div>`; };
    const alDia = (l) => {
      lista = l.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      avisos(); // también repinta la lista
      anotarUsuarios();
    };
    // Alcance (permisos.js): con "proyectos asignados" se escucha cada proyecto suyo
    if (typeof PERM === 'undefined' || PERM.alcance() === 'todos') soltar.push(db().collection('proyectos').onSnapshot((s) => alDia(s.docs.map((d) => ({ id: d.id, ...d.data() }))), malo));
    else {
      const mios = PERM.misProyectos(), m = {};
      if (!mios.length) alDia([]);
      mios.forEach((pid) => soltar.push(db().collection('proyectos').doc(pid).onSnapshot((d) => { if (d.exists) m[pid] = { id: d.id, ...d.data() }; else delete m[pid]; alDia(Object.values(m)); }, () => { delete m[pid]; alDia(Object.values(m)); })));
    }
    soltar.push(db().collection('usuarios').onSnapshot((s) => {
      clientes = s.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((u) => u.rol === 'cliente').sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      if (vista === 'proyecto' && tab === 'acceso') pintarAcceso(); else if (vista === 'lista') pintar();
    }, () => {}));
    soltar.push(db().collection('buzon').onSnapshot((s) => { buzon = {}; s.docs.forEach((d) => { buzon[d.id] = d.data({ serverTimestamps: 'estimate' }); }); traerNuevos(); leer(); }, () => {}));
    soltar.push(db().collection('config').doc('portal').onSnapshot((s) => { config = s.data() || {}; }, () => {}));
    vista = 'lista'; A = null; pintar();
  }
  function detener() { soltar.forEach((f) => f()); soltarProy.forEach((f) => f()); soltar = []; soltarProy = []; yo = null; lista = []; buzon = {}; nuevos = {}; vistos = null; document.title = document.title.replace(/^\(\d+\) /, ''); document.querySelectorAll('#avisos-flotantes .av-toast').forEach((x) => x.remove()); A = null; vista = 'lista'; if (raiz()) raiz().innerHTML = ''; }

  // Campanita, número en el menú y en la pestaña del navegador, y aviso
  // emergente: mensajes de clientes sin leer, con proyecto, quién y cuándo.
  let nuevos = {}, vistos = null; // nuevos[proyecto] = {f: firma, l: mensajes sin leer, el último primero}
  const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
  const nombreDe = (k) => (lista.find((p) => p.id === k) || {}).nombre || 'Proyecto';
  const firma = (k) => `${ms(buzon[k].cu)}|${ms(buzon[k].al)}|${buzon[k].ct}`;
  // sin leer, salvo que el cliente ya haya borrado esos mensajes
  const sinLeer = (k) => !!buzon[k] && PY.sinLeerEquipo(buzon[k]) && !(nuevos[k] && nuevos[k].f === firma(k) && !nuevos[k].l.length);
  async function traerNuevos() {
    await Promise.all(Object.keys(buzon).filter((k) => PY.sinLeerEquipo(buzon[k]) && (nuevos[k] || {}).f !== firma(k)).map(async (k) => {
      const f = firma(k), al = ms(buzon[k].al);
      const s = await PY.ref(k).collection('mensajes').orderBy('fecha', 'desc').limit(30).get();
      nuevos[k] = { f, l: s.docs.map((x) => x.data()).filter((x) => x.rol !== 'admin' && ms(x.fecha) > al) };
    })).catch(() => {});
    if (!yo) return;
    const antes = vistos; vistos = {};
    Object.keys(buzon).forEach((k) => { vistos[k] = ms(buzon[k].cu); });
    avisos();
    if (antes) {
      const llegan = Object.keys(buzon).filter((k) => vistos[k] > (antes[k] || 0) && sinLeer(k) && !(A && A.id === k && tab === 'mensajes' && !raiz().hidden));
      llegan.forEach(emergente);
      if (llegan.length) SONIDO.tocar();
    }
  }
  function filaAviso(k) {
    const l = (nuevos[k] || {}).l || [], u = l[0] || { texto: (buzon[k].ct || '').trim() || 'Mensaje nuevo', fecha: buzon[k].cu };
    return `<button type="button" class="pa-notif" data-buzon="${E(k)}"><strong>${E(nombreDe(k))}${l.length > 1 ? ` <em>${l.length}</em>` : ''}</strong><span>${u.nombre ? `<b>${E(u.nombre)}:</b> ` : ''}${E(STK.resumen(u.texto))}</span><small>${PY.hora(u.fecha)}</small></button>`;
  }
  function emergente(k) {
    const l = (nuevos[k] || {}).l || [], u = l[0] || { texto: (buzon[k].ct || '').trim() || 'Mensaje nuevo', nombre: '' };
    AVISO.mostrar({
      clave: `cli-${k}`, etiqueta: 'Mensaje de cliente',
      avatar: `<span class="av-ini">${E(_adminIniciales(u.nombre || 'Cliente'))}</span>`,
      titulo: u.nombre || 'Cliente', sub: nombreDe(k) + (l.length > 1 ? ` · ${l.length} mensajes sin leer` : ''),
      texto: u.texto, alClic: () => irAMensajes(k),
    });
  }
  function irAMensajes(id) {
    adminIrAModulo('proyectos-gestion');
    tab = 'mensajes';
    if (A && A.id === id) pintar(); else abrir(id).catch((e) => alert(error(e)));
  }
  function avisos() {
    const n = Object.keys(buzon).filter(sinLeer).sort((a, b) => ms(buzon[b].cu) - ms(buzon[a].cu));
    const total = n.reduce((t, k) => t + Math.max(1, ((nuevos[k] || {}).l || []).length), 0);
    const btn = $('admin-notif-btn'), drop = $('admin-notif-drop'), lat = document.querySelector('[data-module="proyectos-gestion"]');
    document.querySelectorAll('.pa-globo').forEach((g) => g.remove());
    if (total) {
      btn.style.position = 'relative';
      btn.insertAdjacentHTML('beforeend', `<span class="pa-globo">${total}</span>`);
      lat.insertAdjacentHTML('beforeend', `<span class="pa-globo lin">${total}</span>`);
    }
    document.title = (total ? `(${total}) ` : '') + document.title.replace(/^\(\d+\) /, '');
    drop.innerHTML = n.length ? `<p class="pa-notif-t">Mensajes de clientes sin leer</p>${n.map(filaAviso).join('')}` : 'No hay mensajes nuevos.';
    if (vista === 'lista') pintar();
    dispatchEvent(new Event('dismelec-proyectos')); // tablero del Panel principal (admin-inicio.js)
  }
  function leer() { // abrir la pestaña Mensajes marca el proyecto como leído
    if (!A || tab !== 'mensajes' || raiz().hidden || document.hidden || !PY.sinLeerEquipo(buzon[A.id] || {})) return;
    db().collection('buzon').doc(A.id).set({ al: buzon[A.id].cu }, { merge: true }).catch(() => {});
  }

  // En el módulo Usuarios: a qué proyectos entra cada cuenta
  function anotarUsuarios() {
    document.querySelectorAll('[data-proyectos-de]').forEach((el) => {
      const n = lista.filter((p) => (p.clientes || []).includes(el.dataset.proyectosDe)).map((p) => p.nombre);
      el.textContent = n.length ? `Proyectos: ${n.join(', ')}` : 'Sin proyectos asignados';
    });
  }

  // ------------------------------------------------------------ lista
  function pintar() {
    if (!yo) return;
    if (vista === 'proyecto') return pintarProyecto();
    if (vista === 'ajustes') return pintarAjustes();
    const foco = document.activeElement && document.activeElement.id === 'pa-filtro';
    const q = filtro.trim().toLowerCase();
    const est = (p) => (ESTADOS[p.estado] ? p.estado : 'ejecucion');
    const ver = lista.filter((p) => (!fEstado || est(p) === fEstado) && (!q || `${p.nombre} ${Object.values(p.datos || {}).join(' ')}`.toLowerCase().includes(q)));
    const pp = (k) => (typeof PERM === 'undefined' || PERM.puede(k));
    const chips = [['', 'Todos', lista.length], ...Object.entries(ESTADOS).map(([k, t]) => [k, t, lista.filter((p) => est(p) === k).length])];
    raiz().innerHTML = `<div class="pa"><div class="pa-cab"><h1 class="solo-lector">Proyectos</h1><span class="pa-sub">${PY.plural(lista.length, 'proyecto')}</span>
      <div class="der"><input type="search" class="pa-buscar" id="pa-filtro" placeholder="Buscar proyecto o cliente" value="${E(filtro)}">${pp('proyectos.editar') ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="ajustes">Plantillas y bienvenida</button>' : ''}${pp('proyectos.crear') ? '<button type="button" class="btn btn-primary btn-sm" data-a="nuevo">Nuevo proyecto</button>' : ''}</div></div>
      <div class="pa-estados" role="group" aria-label="Filtrar por estado">${chips.map(([k, t, n]) => `<button type="button" class="pa-estado${fEstado === k ? ' active' : ''}" data-fest="${k}" aria-pressed="${fEstado === k}">${E(t)} <b>${n}</b></button>`).join('')}</div>
      <div class="admin-card pa-scroll">${ver.length ? `<table class="pa-tabla pa-lista"><thead><tr><th>Proyecto</th><th>Estado</th><th>Etapa actual</th><th style="width:150px">Avance</th><th>Entrega</th><th>Usuarios</th><th>Portal</th>${pp('proyectos.eliminar') ? '<th></th>' : ''}</tr></thead><tbody>${ver.map(fila).join('')}</tbody></table>`
        : `<p class="py-vacio">${lista.length ? (fEstado ? `No hay proyectos «${E(ESTADOS[fEstado])}»${q ? ' que coincidan con la búsqueda' : ''}.` : 'Ningún proyecto coincide con la búsqueda.') : 'Todavía no hay proyectos. Crea el primero con «Nuevo proyecto».'}</p>`}</div></div>`;
    if (foco) { const f = $('pa-filtro'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
  }
  function fila(p) {
    const r = PY.resumen(p), x = p.datos || {}, us = (p.clientes || []).map((u) => (clientes.find((c) => c.uid === u) || {}).nombre).filter(Boolean);
    const dif = Math.round(r.dif);
    return `<tr data-abrir="${E(p.id)}"><td><strong>${E(p.nombre)}</strong>${sinLeer(p.id) ? ' <span class="pa-globo lin" style="margin-left:4px">mensaje</span>' : ''}<small>${E([x.cliente, x.municipio].filter(Boolean).join(' · '))}</small></td>
      <td>${E(ESTADOS[p.estado] || ESTADOS.ejecucion)}</td><td>${r.etapa ? E(r.etapa.nombre) : r.total ? 'Terminado' : '--'}</td>
      <td data-tip="Real ${PY.pct(r.real, 1)}<br>Planeado a hoy ${PY.pct(r.plan, 1)}">${PY.pct(r.real)}<div class="pc-barra"><i style="width:${r.real}%"></i><b style="left:${r.plan}%"></b></div></td>
      <td>${PY.entrega(r)}${r.total && dif < -2 ? `<small style="color:#c0392b">${Math.abs(dif)} puntos por debajo de lo planeado</small>` : ''}</td>
      <td>${us.length ? E(us.join(', ')) : '<span class="pa-sub">Sin asignar</span>'}</td><td><span class="py-chip ${p.publicado ? 'ok' : ''}">${p.publicado ? 'Publicado' : 'Borrador'}</span></td>${typeof PERM === 'undefined' || PERM.puede('proyectos.eliminar') ? `<td class="n"><button type="button" class="pa-borrar-proy" data-borrar-proy="${E(p.id)}" title="Eliminar proyecto" aria-label="Eliminar ${E(p.nombre)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg></button></td>` : ''}</tr>`;
  }

  // semilla: {nombre, datos, rubros} de una propuesta aprobada
  async function nuevo(base, semilla) {
    const ref = db().collection('proyectos').doc();
    const jornada = base ? base.jornada || 'lv' : 'lv';
    const etapas = base ? PY.etapasDe(base).map((e) => ({ ...e, id: uid(), avance: 0 })) : deplantilla(plantillas('obra')[0], PY.hoy(), jornada);
    const legal = base ? PY.legal(base).etapas.map((e) => ({ ...e, id: uid(), avance: 0, radicado: '' })) : deplantilla(plantillas('legal')[0], PY.hoy(), jornada);
    const p = { nombre: base ? `${base.nombre} (copia)` : semilla ? semilla.nombre : 'Proyecto nuevo', estado: 'planeacion', publicado: false, clientes: [], jornada, etapas, legal, historial: {}, mostrar: { presupuesto: true, avances: true, documentos: true, mensajes: true },
      datos: base ? { ...(base.datos || {}) } : semilla ? semilla.datos : {}, creado_en: ahora(), creado_por: yo.nombre };
    p.actividades = base && Array.isArray(base.actividades) && base.actividades.length ? base.actividades.map(({ antes, ...a }) => ({ ...a, id: uid(), avance: 0 })) : PACT.desdeEtapas(p);
    const rubros = semilla ? semilla.rubros : base && A && A.q ? A.q.rubros.map((r) => ({ ...r, ejecutado: 0 })) : ['Diseño y trámites', 'Materiales', 'Mano de obra', 'Equipos y transporte'].map((nombre) => ({ nombre, valor: 0, ejecutado: 0 }));
    const lote = db().batch();
    lote.set(ref, p);
    lote.set(ref.collection('secciones').doc('presupuesto'), { rubros, pagos: [] });
    await lote.commit();
    tab = 'datos';
    await abrir(ref.id);
    return ref.id;
  }
  async function crearDesde(semilla) {
    if (!salirSinGuardar()) return null;
    if (A) A.sucio = false;
    form = null;
    return nuevo(null, semilla);
  }
  async function irA(id) { adminIrAModulo('proyectos-gestion'); if (!A || A.id !== id) { tab = 'datos'; await abrir(id); } }
  function deplantilla(pl, ini, jor) {
    let d = PY.ajustar(ini, jor);
    return pl.etapas.map((e) => {
      const r = { id: uid(), nombre: e.nombre, inicio: '', fin: '', peso: 0, avance: 0, responsable: e.responsable || '', nota: e.nota || '', ...(e.tareas ? { tareas: e.tareas } : {}) };
      if (e.sinFecha) return { ...r, sinFecha: true, dias: e.dias };
      r.inicio = d; r.fin = PY.finDesde(d, e.dias, jor); d = PY.siguiente(r.fin, jor);
      return r;
    });
  }

  // ------------------------------------------------------------ abrir / guardar
  async function abrir(id) {
    if (!salirSinGuardar()) return;
    soltarProy.forEach((f) => f()); soltarProy = [];
    const ref = PY.ref(id);
    const [a, b, c, m] = await Promise.all([ref.get(), ref.collection('secciones').doc('presupuesto').get(), ref.collection('secciones').doc('interno').get(), ref.collection('secciones').doc('materiales').get().catch(() => null)]);
    if (!a.exists) { alert('Ese proyecto ya no existe.'); return; }
    const p = a.data(), q = b.data() || {};
    p.legal = PY.legal(p).etapas.map((e) => ({ ...e, id: e.id || uid() }));
    p.datos = p.datos || {}; p.etapas = PY.etapasDe(p).map((e) => ({ ...e, id: e.id || uid() })); p.mostrar = p.mostrar || {}; p.clientes = p.clientes || []; p.jornada = p.jornada || 'lv'; p.historial = p.historial || {};
    // Cronograma de construcción: proyectos de antes pasan a actividades (solo Construcción)
    const firmaAct = JSON.stringify([p.actividades, p.etapas.map((e) => [e.nombre, e.inicio, e.fin, PY.num(e.avance)])]);
    if (!Array.isArray(p.actividades) || (!p.actividades.length && p.etapas.length)) p.actividades = PACT.desdeEtapas(p);
    else p.actividades = PACT.limpiarMigradas(p.actividades);
    p.etapas = PACT.etapas(p);
    const ajustado = firmaAct !== JSON.stringify([p.actividades, p.etapas.map((e) => [e.nombre, e.inicio, e.fin, PY.num(e.avance)])]);
    A = { id, p, q: { rubros: q.rubros || [], pagos: q.pagos || [] }, interno: (c.data() || {}).notas || '', mat: { enc: [], cols: [], filas: [], ...((m && m.data()) || {}) }, sucio: ajustado };
    form = null; vista = 'proyecto'; pista = 'etapas';
    const oir = (col, orden, sentido, campo, pinta) => soltarProy.push(ref.collection(col).orderBy(orden, sentido).onSnapshot((s) => { if (!A || A.id !== id) return; A[campo] = s.docs.map((x) => ({ ...x.data({ serverTimestamps: 'estimate' }), id: x.id })); if (tab === campo || campo === 'documentos') pinta(); }, () => {}));
    oir('avances', 'fecha', 'desc', 'avances', pintarListaAvances);
    oir('documentos', 'fecha', 'desc', 'documentos', pintarListaDocs);
    oir('mensajes', 'fecha', 'asc', 'mensajes', pintarChat);
    pintar();
  }
  function salirSinGuardar() {
    if (form && form.tocado && !confirm('Hay un avance sin guardar. ¿Salir de todas formas?')) return false;
    return !(A && A.sucio) || confirm('Hay cambios sin guardar en este proyecto. ¿Salir de todas formas?');
  }
  function ensuciar() { if (!A.sucio) { A.sucio = true; estadoGuardar(); } }
  function estadoGuardar(txt, malo) {
    const s = $('pa-estado'), b = $('pa-guardar');
    if (!s) return;
    s.textContent = txt || (A.sucio ? 'Cambios sin guardar' : ''); s.className = malo ? 'admin-status err' : A.sucio ? 'pa-pend' : 'admin-status ok';
    b.disabled = !A.sucio || ocupado;
  }
  async function guardar() {
    const p = A.p;
    p.etapas = PACT.etapas(p);
    if (!String(p.nombre || '').trim()) { tab = 'datos'; pintar(); estadoGuardar('Escribe el nombre del proyecto.', true); return; }
    const mala = PY.todas(p).find((e) => PY.esIso(e.inicio) && PY.esIso(e.fin) && e.fin < e.inicio);
    if (mala) { tab = 'cronograma'; pista = p.legal.includes(mala) ? 'legal' : 'etapas'; pintar(); estadoGuardar(`«${mala.nombre}» termina antes de empezar.`, true); return; }
    ocupado = true; estadoGuardar('Guardando...');
    const hoy = PY.hoy(), ref = PY.ref(A.id), abierto = A, lote = db().batch();
    // punto diario de la curva de avance real
    if (p.etapas.length) p.historial[hoy] = Math.round(PY.avanceReal(p) * 10) / 10;
    lote.set(ref, { nombre: p.nombre.trim(), estado: p.estado || 'ejecucion', publicado: !!p.publicado, clientes: p.clientes, jornada: p.jornada, etapas: p.etapas, actividades: p.actividades || [], legal: p.legal, mostrar: p.mostrar, datos: p.datos, ...(p.etapas.length ? { historial: { [hoy]: p.historial[hoy] } } : {}), modificado_en: ahora(), modificado_por: yo.nombre }, { merge: true });
    lote.set(ref.collection('secciones').doc('presupuesto'), { ...A.q, mat: PMAT.resumen(A.mat), compras: PCMP.publico(A.mat.compras) });
    lote.set(ref.collection('secciones').doc('materiales'), { titulo: A.mat.titulo || '', enc: A.mat.enc || [], cols: A.mat.cols || [], filas: A.mat.filas, compras: A.mat.compras || [] });
    lote.set(ref.collection('secciones').doc('interno'), { notas: A.interno });
    A.sucio = false;
    try { await lote.commit(); ocupado = false; if (A === abierto) { estadoGuardar(A.sucio ? '' : 'Guardado'); if ($('pa-titulo')) $('pa-titulo').textContent = p.nombre; } } catch (e) { ocupado = false; abierto.sucio = true; if (A === abierto) estadoGuardar(error(e), true); }
  }

  // ------------------------------------------------------------ editor
  function pintarProyecto() {
    raiz().innerHTML = `<div class="pa"><div class="pa-cab"><button type="button" class="btn btn-outline-dark btn-sm" data-a="volver">Proyectos</button><h1 id="pa-titulo">${E(A.p.nombre)}</h1>
      <div class="der"><span id="pa-estado"></span><a class="btn btn-outline-dark btn-sm" href="portal-clientes.html?proyecto=${encodeURIComponent(A.id)}" target="_blank" title="Muestra lo último guardado">Ver como cliente</a><button type="button" class="btn btn-primary btn-sm" id="pa-guardar" data-a="guardar">Guardar</button></div></div>
      <div class="admin-tabs">${TABS.map(([k, t]) => `<button type="button" class="admin-tab-btn${k === tab ? ' active' : ''}" data-tab="${k}">${t}</button>`).join('')}</div><div id="pa-cuerpo"></div></div>`;
    ({ datos: pintarDatos, cronograma: pintarCron, presupuesto: pintarPresu, materiales: () => PMAT.pintar({ A, ensuciar }), avances: pintarAvances, documentos: pintarDocs, mensajes: pintarMensajes, acceso: pintarAcceso })[tab]();
    estadoGuardar();
    leer();
  }
  const C = (h) => { $('pa-cuerpo').innerHTML = h; };
  const opciones = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${E(k)}"${k === v ? ' selected' : ''}>${E(t)}</option>`).join('');

  function pintarDatos() {
    const p = A.p;
    C(`<div class="admin-card"><div class="pa-campos">
      <label style="grid-column:span 2">Nombre del proyecto<input type="text" data-k="p.nombre" value="${E(p.nombre)}" maxlength="140"></label>
      <label>Estado<select data-k="p.estado">${opciones(ESTADOS, p.estado || 'ejecucion')}</select></label>
      <label title="El portal del cliente cuenta el tiempo de obra desde esta fecha. Si se deja vacía, usa el inicio del cronograma.">Inicio de obra<input type="date" data-k="p.datos.inicio_obra" value="${E(p.datos.inicio_obra || '')}"></label>
      ${PY.CAMPOS.map(([k, t]) => `<label>${t}<input type="text" data-k="p.datos.${k}" value="${E(p.datos[k])}" maxlength="200"></label>`).join('')}
      <label>Código del informe (portada)<input type="text" data-k="p.datos.informe_codigo" value="${E(p.datos.informe_codigo)}" maxlength="40"></label><label>Versión del informe<input type="text" data-k="p.datos.informe_version" value="${E(p.datos.informe_version)}" maxlength="10"></label>
      <label class="ancho">Alcance (lo ve el cliente)<textarea data-k="p.datos.alcance" maxlength="4000">${E(p.datos.alcance)}</textarea></label>
      <label class="ancho">Notas internas (el cliente no las ve)<textarea data-k="interno" maxlength="8000">${E(A.interno)}</textarea></label></div></div>
      <div class="pa-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="duplicar">Duplicar proyecto</button><button type="button" class="btn btn-outline-dark btn-sm" style="color:#c0392b" data-a="eliminar">Eliminar proyecto</button><span class="pa-sub">Los campos vacíos no aparecen en el portal.</span></div>`);
  }

  // ---- cronograma
  // En legalización el peso solo aparece si alguien ya lo había usado
  const conPeso = () => pista !== 'legal' || A.p.legal.some((e) => PY.num(e.peso) > 0);
  function pintarCron() {
    const p = A.p, ini = PY.resumen(enPista()).inicio || PY.hoy(), esLegal = pista === 'legal';
    if (!esLegal) {
      C(`<div class="admin-card" style="padding-bottom:10px"><div class="pa-cab" style="margin-bottom:0">
          <div class="pc-seg" style="align-self:flex-end"><button type="button" data-pista="etapas" aria-pressed="true">Obra</button><button type="button" data-pista="legal" aria-pressed="false">Legalización</button></div>
          <label class="pa-lab">Contar en<select data-k="p.jornada" data-cron>${opciones(PY.JORNADAS, p.jornada)}</select></label>
          <span class="pa-sub" id="pa-cron-nota" style="align-self:flex-end"></span></div></div>
        <div class="admin-card" id="pa-act"></div>`);
      pintarAct();
      return;
    }
    C(`<div class="admin-card"><div class="pa-cab" style="margin-bottom:8px">
        <div class="pc-seg" style="align-self:flex-end"><button type="button" data-pista="etapas" aria-pressed="${!esLegal}">Obra</button><button type="button" data-pista="legal" aria-pressed="${esLegal}">Legalización</button></div>
        <label class="pa-lab">Contar en<select data-k="p.jornada" data-cron>${opciones(PY.JORNADAS, p.jornada)}</select></label>
        <label class="pa-lab">${esLegal ? 'Inicio de los trámites' : 'Inicio del proyecto'}<input type="date" max="2099-12-31" id="pa-ini" value="${ini}"></label>
        <button type="button" class="btn btn-outline-dark btn-sm" data-a="encadenar" style="align-self:flex-end" title="Cada etapa empieza el día siguiente de terminar la anterior; se conservan las duraciones">Encadenar fechas</button>
        <label class="pa-lab der">Plantilla<select id="pa-plantilla">${plantillas(tipoPista()).map((x, i) => `<option value="${i}">${E(x.nombre)}</option>`).join('')}</select></label>
        <button type="button" class="btn btn-outline-dark btn-sm" data-a="plantilla" style="align-self:flex-end">Aplicar</button>
        <button type="button" class="btn btn-outline-dark btn-sm" data-a="plantilla-guardar" style="align-self:flex-end" title="Deja esta lista por defecto para los proyectos nuevos">Guardar plantilla</button></div>
      <div class="pa-scroll"><table class="pa-tabla pa-cron${esLegal ? ' leg' : ''}"><thead><tr><th></th><th>${esLegal ? 'Trámite' : 'Etapa'}</th><th>Inicio</th><th>Días</th><th>Fin</th><th title="Márcalo si depende de otra cosa, por ejemplo del avance de la construcción">Sin fecha</th>${conPeso() ? '<th title="Cuánto pesa la etapa en el avance total. Si todos quedan en 0, pesa según su duración.">Peso</th>' : ''}<th>Avance %</th>${esLegal ? '<th>Responsable y radicado</th>' : '<th>Responsable</th>'}${esLegal ? '' : '<th title="Separadas por punto y coma. El cliente las ve al tocar la etapa.">Actividades</th>'}<th>Nota para el cliente</th>${esLegal ? '<th>Aprobaciones (PDF)</th>' : ''}<th></th></tr></thead>
        <tbody id="pa-cron"></tbody></table></div>
      <div class="pa-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="etapa">${esLegal ? 'Agregar trámite' : 'Agregar etapa'}</button><span class="pa-sub" id="pa-cron-nota"></span></div></div>
      <div class="admin-card"><h2 style="margin-bottom:8px">Así se ve la línea de tiempo${esLegal ? ' de legalización' : ''}</h2><div id="pa-prev" class="pc-graf anim"></div></div>
      ${esLegal ? `<div class="admin-card"><h2>Cartas, radicados y aprobaciones${p.datos.operador ? ` · ${E(p.datos.operador)}` : ''}</h2><p class="pa-sub" style="margin-bottom:8px">La fecha de cargue se guarda sola. El cliente las ve en Legalización y puede descargar el PDF.${PY.ve(p, 'documentos') ? '' : ' <b>Ahora están ocultos: activa Documentos en «Usuarios y visibilidad».</b>'}</p>
        <form id="pa-carta" class="pa-campos"><label>Tipo<select name="sentido">${opciones(PY.SENTIDOS, 'enviada')}</select></label><label>Número de radicado<input type="text" name="radicado" maxlength="80"></label><label>Fecha de la carta<input type="date" max="2099-12-31" name="fecha" value="${PY.hoy()}" required></label>
        <label>Trámite<select name="tramite"><option value="">General</option>${p.legal.map((e) => `<option value="${E(e.id)}">${E(e.nombre)}</option>`).join('')}</select></label><label style="grid-column:span 2">Asunto<input type="text" name="nombre" maxlength="140" required></label><label>Carta en PDF (hasta 10 MB)<input type="file" name="archivo" accept=".pdf,application/pdf"></label></form>
        <div class="pa-pie"><button class="btn btn-primary btn-sm" form="pa-carta">Cargar carta</button><span class="admin-status" id="pa-carta-estado"></span></div><div id="pa-cartas" class="pa-scroll"></div></div>` : ''}`);
    pintarListaDocs();
    pintarFilasCron();
    setTimeout(() => { const x = $('pa-prev'); if (x) x.classList.remove('anim'); }, 3500);
  }
  // Cronograma de obra por actividades (proyectos-actividades.js). Cada
  // cambio rehace las etapas (una por frente) para el avance y el portal.
  function pintarAct() {
    const el = $('pa-act');
    if (!el) return;
    const nota = () => { const r = PY.resumen(A.p), x = $('pa-cron-nota'); if (x) x.textContent = A.p.etapas.length ? `Avance de la obra ${PY.pct(r.real, 1)} · ${PY.plural(A.p.etapas.length, 'frente')} · planeado a hoy ${PY.pct(r.plan, 1)}` : ''; };
    PACT.editor(el, { A, ensuciar, alCambiar: () => { A.p.etapas = PACT.etapas(A.p); nota(); } });
    nota();
  }
  function pintarFilasCron() {
    if (!$('pa-cron')) return;
    const p = enPista(), n = p.etapas.length;
    $('pa-cron').innerHTML = p.etapas.map((e, i) => `<tr><td><button type="button" class="pa-x mv" data-mover="${i}|-1" ${i ? '' : 'disabled'} aria-label="Subir">↑</button><button type="button" class="pa-x mv" data-mover="${i}|1" ${i < n - 1 ? '' : 'disabled'} aria-label="Bajar">↓</button></td>
      <td class="c-n">${pista === 'legal' ? `<textarea rows="2" data-k="p.legal.${i}.nombre" data-prev maxlength="120" aria-label="Trámite">${E(e.nombre)}</textarea>` : `<input type="text" data-k="p.etapas.${i}.nombre" data-prev value="${E(e.nombre)}" title="${E(e.nombre)}" maxlength="120" aria-label="Etapa">`}</td>
      <td><input type="date" max="2099-12-31" data-f="${i}|inicio" value="${E(e.inicio)}" aria-label="Inicio"></td>
      <td class="c-d"><input type="number" min="1" max="3000" data-f="${i}|dias" value="${PY.diasEtapa(e, p.jornada) || ''}" aria-label="Días"></td>
      <td><input type="date" max="2099-12-31" data-f="${i}|fin" value="${E(e.fin)}" ${e.sinFecha ? 'disabled' : ''} aria-label="Fin"></td>
      <td class="c-s"><input type="checkbox" data-f="${i}|sin" ${e.sinFecha ? 'checked' : ''} aria-label="Sin fecha prevista"></td>
      ${conPeso() ? `<td class="c-d"><input type="number" min="0" step="any" data-k="p.${pista}.${i}.peso" data-n data-prev value="${PY.num(e.peso)}" aria-label="Peso"></td>` : ''}
      <td class="c-a" style="white-space:nowrap">${pista === 'legal' ? '' : `<input type="range" min="0" max="100" step="5" data-k="p.etapas.${i}.avance" data-n data-prev data-par value="${PY.num(e.avance)}" aria-label="Avance"> `}<input type="number" min="0" max="100" data-k="p.${pista}.${i}.avance" data-n data-prev data-par value="${PY.num(e.avance)}" aria-label="Avance en porcentaje"></td>
      <td class="c-r"><input type="text" data-k="p.${pista}.${i}.responsable" value="${E(e.responsable)}" maxlength="80" ${pista === 'legal' ? 'placeholder="Responsable"' : ''} aria-label="Responsable">
      ${pista === 'legal' ? `<input type="text" data-k="p.legal.${i}.radicado" value="${E(e.radicado)}" maxlength="80" placeholder="N.º de radicado" aria-label="Radicado">` : `</td><td class="c-nota"><input type="text" data-k="p.etapas.${i}.tareas" value="${E(e.tareas)}" maxlength="400" placeholder="Una; otra" aria-label="Actividades">`}</td>
      <td class="c-nota">${pista === 'legal' ? `<textarea rows="2" data-k="p.legal.${i}.nota"  maxlength="500" aria-label="Nota">${E(e.nota)}</textarea>` : `<input type="text" data-k="p.etapas.${i}.nota" value="${E(e.nota)}" maxlength="500" aria-label="Nota">`}</td>
      ${pista === 'legal' ? `<td><span class="pa-pdfs" data-pdfs="${E(e.id)}"></span></td>` : ''}
      <td><button type="button" class="pa-x" data-quitar="p.${pista}.${i}" aria-label="Eliminar etapa">×</button></td></tr>`).join('');
    pintarPdfs(); previo();
  }
  // PDF de aprobación de cada trámite: se guardan apenas se adjuntan
  const subiendo = {};
  function pintarPdfs() {
    document.querySelectorAll('#pa-cron [data-pdfs]').forEach((el) => {
      const id = el.dataset.pdfs, l = (A.documentos || []).filter((x) => x.sentido === 'aprobacion' && x.partes && x.tramite === id);
      el.innerHTML = `${l.map((x) => `<span><button type="button" class="pc-mini" data-doc-bajar="${E(x.id)}" title="Descargar ${E(x.nombre)}">${E(x.nombre)}</button><button type="button" class="pa-x" data-doc-borrar="${E(x.id)}" aria-label="Eliminar ${E(x.nombre)}">×</button></span>`).join('')}
        ${subiendo[id] ? `<small${subiendo[id].malo ? ' class="err"' : ''}>${E(subiendo[id].t)}</small>` : ''}${subiendo[id] && !subiendo[id].malo ? '' : `<label class="pc-mini" title="Adjuntar PDF">${l.length ? '+' : 'Adjuntar PDF'}<input type="file" accept=".pdf,application/pdf" multiple hidden data-adjuntar="${E(id)}"></label>`}`;
    });
  }
  async function adjuntar(id, files) {
    const pid = A.id, e = A.p.legal.find((x) => x.id === id), malos = [];
    const decir = (t, malo) => { if (t) subiendo[id] = { t, malo }; else delete subiendo[id]; if (A && A.id === pid) pintarPdfs(); };
    for (const f of files) {
      if (!/\.pdf$/i.test(f.name)) { malos.push(`${f.name}: no es PDF`); continue; }
      if (f.size > 10485760) { malos.push(`${f.name}: pasa de 10 MB`); continue; }
      try {
        const ref = PY.ref(pid).collection('documentos').doc();
        const x = await subirPartes(ref, f, (n) => decir(`Subiendo ${n}%...`));
        await ref.set({ nombre: f.name.replace(/\.pdf$/i, '').slice(0, 140), tipoDoc: 'Carta', carta: true, sentido: 'aprobacion', tramite: id, radicado: String(e.radicado || '').trim(), fecha: PY.hoy(), creado_en: ahora(), autor: yo.nombre, ...x });
      } catch (er) { malos.push(`${f.name}: ${error(er)}`); }
    }
    decir(malos.join(' · '), true);
  }
  function previo() {
    const el = $('pa-prev'), p = A && enPista();
    if (!el) return;
    const r = PY.resumen(p), suma = p.etapas.reduce((a, e) => a + PY.num(e.peso), 0);
    $('pa-cron-nota').textContent = `${pista === 'legal' ? 'Avance de la legalización' : 'Avance total'} ${PY.pct(r.real, 1)} · planeado a hoy ${PY.pct(r.plan, 1)} · ${suma ? `los pesos suman ${suma.toLocaleString('es-CO')}${p.etapas.some((e) => !PY.num(e.peso)) ? ' (las etapas con peso 0 no cuentan)' : ''}` : 'cada etapa pesa según su duración'}${pista === 'legal' ? ' · no suma al avance de la obra' : ''}`;
    el.innerHTML = p.etapas.length ? `${PY.recorrido(p, -1)}<div style="margin-top:10px">${PY.gantt(p, Math.max(300, el.clientWidth), PY.colores())}</div>` : '<p class="py-vacio">Agrega una etapa o aplica una plantilla.</p>';
  }
  function cambiarFecha(i, que, v) {
    const e = A.p[pista][i], j = A.p.jornada, n = PY.diasEtapa(e, j) || 1;
    const fijar = (d, k) => { e.inicio = d; e.fin = PY.finDesde(d, k, j); delete e.sinFecha; delete e.dias; };
    if (que === 'sin') { if (v) Object.assign(e, { sinFecha: true, dias: n, inicio: '', fin: '' }); else fijar(trasAnterior(i), n); }
    else if (que === 'inicio') { if (PY.esIso(v)) fijar(v, n); else Object.assign(e, { inicio: '', dias: n }); }
    else if (que === 'dias' && e.sinFecha) e.dias = Math.max(1, Math.round(PY.num(v)));
    else if (que === 'dias') { if (!PY.esIso(e.inicio)) e.inicio = PY.ajustar(PY.hoy(), j); e.fin = PY.finDesde(e.inicio, v, j); }
    else { if (v) delete e.dias; else e.dias = n; e.fin = v; }
    ensuciar(); sincFila(i); previo();
  }
  // Refresca las casillas de una fila SIN redibujar la tabla ni tocar la que
  // se está escribiendo: redibujar borraba la fecha a medio teclear.
  function sincFila(i) {
    const e = A.p[pista][i], v = { inicio: e.inicio || '', fin: e.fin || '', dias: String(PY.diasEtapa(e, A.p.jornada) || '') };
    document.querySelectorAll(`#pa-cron [data-f^="${i}|"]`).forEach((t) => {
      const q = t.dataset.f.split('|')[1];
      if (q === 'sin') { t.checked = !!e.sinFecha; return; }
      if (q === 'fin') t.disabled = !!e.sinFecha;
      if (t !== document.activeElement && (t.value !== v[q] || (t.validity && t.validity.badInput))) { t.value = ''; t.value = v[q]; }
    });
  }
  // Mientras se teclea solo se toman fechas completas; al salir de la casilla
  // se resuelve lo demás (año de dos cifras, vacía o a medias).
  function teclearFecha(t, sale) {
    const [i, q] = t.dataset.f.split('|'), e = A.p[pista][+i];
    if (!e) return;
    if (q === 'sin') { if (!sale) cambiarFecha(+i, q, t.checked); return; }
    if (q === 'dias') { if (PY.num(t.value) > 0 && Math.round(PY.num(t.value)) !== PY.diasEtapa(e, A.p.jornada)) cambiarFecha(+i, q, t.value); else if (sale) sincFila(+i); return; }
    let v = t.value;
    if (sale && /^00\d\d-/.test(v)) v = `20${v.slice(2)}`;
    const completa = PY.esIso(v) && v >= '2000' && v < '2100', vacia = sale && !v && !t.validity.badInput;
    if ((completa || vacia) && v !== (e[q] || '')) cambiarFecha(+i, q, v); else if (sale) sincFila(+i);
  }
  // Día siguiente al fin de la última etapa con fecha antes de la posición i
  function trasAnterior(i) {
    const u = A.p[pista].slice(0, i).reverse().find((e) => PY.esIso(e.fin)), j = A.p.jornada;
    return u ? PY.siguiente(u.fin, j) : PY.ajustar(PY.hoy(), j);
  }
  function encadenar(desde) {
    let d = PY.ajustar(desde, A.p.jornada);
    A.p[pista].forEach((e) => { if (e.sinFecha) return; const n = PY.diasEtapa(e, A.p.jornada) || 1; e.inicio = d; e.fin = PY.finDesde(d, n, A.p.jornada); d = PY.siguiente(e.fin, A.p.jornada); });
  }

  // ---- presupuesto
  const verPlata = (v) => (PY.num(v) ? PY.num(v).toLocaleString('es-CO') : '');
  // Presupuesto: rubros y pagos, o las compras realizadas (proyectos-compras.js)
  let subPresu = 'rubros';
  function pintarPresu() {
    const q = A.q, sub = `<div class="pm-sub" role="tablist">${[['rubros', 'Rubros y pagos'], ['compras', 'Compras realizadas']].map(([k, t]) => `<button type="button" role="tab" class="pm-sub-b${k === subPresu ? ' active' : ''}" aria-selected="${k === subPresu}" data-sub-presu="${k}">${t}</button>`).join('')}</div>`;
    if (subPresu === 'compras') { C(`${sub}<div id="pm-zona"></div>`); PCMP.pintar({ A, ensuciar }, $('pm-zona')); return; }
    C(`${sub}<div class="pa-dos"><div class="admin-card"><h2>Rubros</h2><div class="pa-scroll"><table class="pa-tabla"><thead><tr><th>Rubro</th><th class="n" style="width:130px">Presupuestado</th><th class="n" style="width:130px">Ejecutado</th><th class="n">%</th><th></th></tr></thead><tbody>
      ${q.rubros.map((r, i) => `<tr><td><input type="text" data-k="q.rubros.${i}.nombre" data-tot value="${E(r.nombre)}" maxlength="80" aria-label="Rubro"></td><td><input class="n" type="text" inputmode="numeric" data-k="q.rubros.${i}.valor" data-plata data-tot value="${verPlata(r.valor)}" aria-label="Presupuestado"></td><td><input class="n" type="text" inputmode="numeric" data-k="q.rubros.${i}.ejecutado" data-plata data-tot value="${verPlata(r.ejecutado)}" aria-label="Ejecutado"></td><td class="n" data-pct="${i}"></td><td><button type="button" class="pa-x" data-quitar="q.rubros.${i}" aria-label="Eliminar rubro">×</button></td></tr>`).join('')}
      </tbody><tfoot><tr><td>Total</td><td class="n" id="pa-t1"></td><td class="n" id="pa-t2"></td><td class="n" id="pa-t3"></td><td></td></tr></tfoot></table></div><div class="pa-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="rubro">Agregar rubro</button></div></div>
      <div><div class="admin-card"><h2>Pagos del cliente</h2><div class="pa-scroll"><table class="pa-tabla"><thead><tr><th>Concepto</th><th style="width:132px">Fecha</th><th class="n" style="width:120px">Valor</th><th style="width:122px">Estado</th><th></th></tr></thead><tbody>
      ${q.pagos.map((g, i) => `<tr><td><input type="text" data-k="q.pagos.${i}.concepto" value="${E(g.concepto)}" maxlength="100" aria-label="Concepto"></td><td><input type="date" max="2099-12-31" data-k="q.pagos.${i}.fecha" value="${E(g.fecha)}" aria-label="Fecha"></td><td><input class="n" type="text" inputmode="numeric" data-k="q.pagos.${i}.valor" data-plata data-tot value="${verPlata(g.valor)}" aria-label="Valor"></td><td><select data-k="q.pagos.${i}.estado" data-tot aria-label="Estado">${opciones({ pendiente: 'Pendiente', pagado: 'Pagado' }, g.estado)}</select></td><td><button type="button" class="pa-x" data-quitar="q.pagos.${i}" aria-label="Eliminar pago">×</button></td></tr>`).join('')}
      </tbody></table></div><div class="pa-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="pago">Agregar pago</button><span class="pa-sub" id="pa-t4"></span></div></div>
      <div class="admin-card"><h2 style="margin-bottom:8px">Así se ve la gráfica</h2><div id="pa-bar" class="pc-graf"></div></div></div></div>`);
    totales();
  }
  function totales() {
    if (!$('pa-t1')) return;
    const b = PY.presupuesto(A.q);
    $('pa-t1').textContent = PY.plata(b.valor); $('pa-t2').textContent = PY.plata(b.ejec); $('pa-t3').textContent = PY.pct(b.pct, 1);
    $('pa-t4').textContent = `Pagado ${PY.plata(b.pagado)} · saldo ${PY.plata(b.saldo)}`;
    b.rubros.forEach((r, i) => { const c = document.querySelector(`[data-pct="${i}"]`); if (c) c.textContent = PY.num(r.valor) ? PY.pct(100 * PY.num(r.ejecutado) / PY.num(r.valor)) : '--'; });
    const el = $('pa-bar');
    el.innerHTML = PY.barras(A.q, Math.max(300, Math.min(640, el.clientWidth)), PY.colores()) || '<p class="py-vacio">Agrega un rubro.</p>';
  }

  // ---- avances y fotos
  const formNuevo = () => ({ id: null, fecha: PY.hoy(), titulo: '', etapa: (PY.resumen(A.p).etapa || {}).id || '', texto: '', fotos: [], tocado: false });
  function pintarAvances() {
    if (!form) form = formNuevo();
    C(`<div class="pa-dos"><div class="admin-card" id="pa-form"></div><div class="admin-card"><h2 style="margin-bottom:8px">Publicados</h2><div id="pa-avances" class="pc-scroll" style="max-height:62vh"></div></div></div>`);
    pintarFormAvance(); pintarListaAvances();
  }
  function pintarFormAvance() {
    const f = form;
    $('pa-form').innerHTML = `<h2 style="margin-bottom:8px">${f.id ? 'Editar avance' : 'Nuevo avance'}</h2><div class="pa-campos">
      <label>Fecha<input type="date" max="2099-12-31" data-fm="fecha" value="${E(f.fecha)}"></label><label>Etapa<select data-fm="etapa"><option value="">General</option>${PY.todas(A.p).map((e) => `<option value="${E(e.id)}"${e.id === f.etapa ? ' selected' : ''}>${E(e.nombre)}</option>`).join('')}</select></label>
      <label class="ancho">Título<input type="text" data-fm="titulo" value="${E(f.titulo)}" maxlength="120"></label>
      <label class="ancho">Descripción<textarea data-fm="texto" maxlength="4000" placeholder="Texto corto que sale debajo del título en el portal y en los informes">${E(f.texto)}</textarea></label></div>
      <div class="pa-minis">${f.fotos.map((x, i) => `<div class="pa-foto"><div><img src="${PY.fotoSegura(x.mini)}" alt=""><button type="button" class="pa-x" data-sacar="${i}" aria-label="Quitar foto">×</button></div><input type="text" data-pie="${i}" value="${E(x.pie)}" placeholder="Pie de foto" maxlength="120"></div>`).join('')}</div>
      <div class="pa-pie"><label class="btn btn-outline-dark btn-sm">Agregar fotos<input type="file" id="pa-fotos" accept="image/*" multiple hidden></label><button type="button" class="btn btn-primary btn-sm" data-a="avance">${f.id ? 'Guardar avance' : 'Publicar avance'}</button>${f.id ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="avance-cancelar">Cancelar</button>' : ''}<span class="admin-status" id="pa-av-estado"></span></div>`;
  }
  function pintarListaAvances() {
    const el = $('pa-avances');
    if (!el) return;
    el.innerHTML = (A.avances || []).map((a) => `<article class="pc-av"><h3>${E(a.titulo)}</h3><time>${PY.fLarga(a.fecha)} · ${E((PY.todas(A.p).find((e) => e.id === a.etapa) || {}).nombre || 'General')}</time>${a.texto ? `<p>${E(a.texto)}</p>` : ''}
      ${(a.fotos || []).length ? `<div class="pc-fotos">${a.fotos.map((f) => `<img style="width:64px;height:48px;border-radius:6px" src="${PY.fotoSegura(f.mini)}" alt="${E(f.pie)}">`).join('')}</div>` : ''}
      <div class="pa-pie" style="margin-top:6px"><button type="button" class="pc-mini" data-av-editar="${E(a.id)}">Editar</button><button type="button" class="pc-mini" data-av-borrar="${E(a.id)}">Eliminar</button></div></article>`).join('') || '<p class="py-vacio">Todavía no hay avances.</p>';
  }
  // Las fotos se achican en el navegador: cada documento de Firestore
  // admite 1 MB como máximo.
  async function achicar(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error(`No se pudo leer ${file.name}. Usa JPG o PNG.`)); i.src = url; });
      const a = (lado, cal) => {
        const e = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * e)); c.height = Math.max(1, Math.round(im.naturalHeight * e));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', cal);
      };
      let data = '';
      for (const [l, q] of [[1600, 0.82], [1600, 0.7], [1280, 0.7], [1024, 0.6], [800, 0.5]]) { data = a(l, q); if (data.length < 7e5) break; }
      return { id: uid() + uid(), data, mini: a(260, 0.62), pie: '', nueva: true };
    } finally { URL.revokeObjectURL(url); }
  }
  async function agregarFotos(files) {
    const s = $('pa-av-estado'), f = form;
    for (const x of files) {
      if (f.fotos.length >= 24) { pintarFormAvance(); $('pa-av-estado').textContent = 'Máximo 24 fotos por avance. Publica las demás en otro avance.'; return; }
      s.className = 'admin-status busy'; s.textContent = `Preparando ${x.name}...`;
      try { f.fotos.push(await achicar(x)); f.tocado = true; } catch (e) { alert(e.message); }
    }
    if (form === f && $('pa-form')) pintarFormAvance();
  }
  async function guardarAvance(b) {
    const f = form, s = $('pa-av-estado'), malo = (t) => { s.className = 'admin-status err'; s.textContent = t; }, pid = A.id;
    if (!f.titulo.trim() || !PY.esIso(f.fecha)) return malo('Faltan la fecha o el título.');
    b.disabled = true; s.className = 'admin-status busy'; s.textContent = 'Publicando...';
    const ref = PY.ref(pid);
    try {
      const nuevas = f.fotos.filter((x) => x.nueva);
      for (let i = 0; i < nuevas.length; i++) {
        s.textContent = `Subiendo foto ${i + 1} de ${nuevas.length}...`;
        await ref.collection('fotos').doc(nuevas[i].id).set({ data: nuevas[i].data });
        nuevas[i].nueva = false;
      }
      const doc = f.id ? ref.collection('avances').doc(f.id) : ref.collection('avances').doc();
      await doc.set({ fecha: f.fecha, titulo: f.titulo.trim(), etapa: f.etapa, texto: f.texto.trim(), fotos: f.fotos.map(({ id, mini, pie }) => ({ id, mini, pie })), autor: yo.nombre, creado_en: ahora() });
      for (const x of (f.viejas || []).filter((v) => !f.fotos.some((y) => y.id === v))) await ref.collection('fotos').doc(x).delete();
      if (form === f) { form = A && A.id === pid ? formNuevo() : null; if ($('pa-form')) { pintarFormAvance(); const t = $('pa-av-estado'); t.className = 'admin-status ok'; t.textContent = 'Publicado'; } }
    } catch (e) { malo(error(e)); b.disabled = false; }
  }

  // ---- documentos
  function pintarDocs() {
    C(`<div class="pa-dos"><div class="admin-card"><h2 style="margin-bottom:8px">Agregar documento</h2><form id="pa-doc" class="pa-campos">
      <label class="ancho">Nombre<input type="text" name="nombre" maxlength="140" required></label><label>Tipo<select name="tipoDoc">${TIPOS.map((t) => `<option>${t}</option>`).join('')}</select></label><label>Fecha<input type="date" max="2099-12-31" name="fecha" value="${PY.hoy()}" required></label>
      <label class="ancho">Archivo (hasta 10 MB)<input type="file" name="archivo"></label><label class="ancho">O un enlace (Drive, OneDrive)<input type="url" name="url" placeholder="https://"></label></form>
      <div class="pa-pie"><button class="btn btn-primary btn-sm" form="pa-doc">Agregar</button><span class="admin-status" id="pa-doc-estado"></span></div></div>
      <div class="admin-card"><h2 style="margin-bottom:8px">Publicados</h2><div id="pa-docs"></div></div></div>`);
    pintarListaDocs();
  }
  function pintarListaDocs() {
    const el = $('pa-docs'), ca = $('pa-cartas'), docs = (A.documentos || []).filter((x) => !PY.esCarta(x));
    pintarPdfs();
    if (ca) ca.innerHTML = PY.cartasHtml(A.p, A.documentos, (x) => `${x.partes ? `<button type="button" class="pc-mini" data-doc-bajar="${E(x.id)}">PDF</button>` : ''}<button type="button" class="pa-x" data-doc-borrar="${E(x.id)}" aria-label="Eliminar documento">×</button>`);
    if (!el) return;
    el.innerHTML = docs.length ? `<ul class="pc-docs">${docs.map((x) => `<li><div><strong>${E(x.nombre)}</strong><small>${E(x.tipoDoc)} · ${PY.fLarga(x.fecha)} · ${x.url ? 'Enlace' : PY.tam(x.tam)}</small></div>${x.url ? `<a class="pc-mini" href="${E(PY.enlaceSeguro(x.url))}" target="_blank" rel="noopener noreferrer">Abrir</a>` : `<button type="button" class="pc-mini" data-doc-bajar="${E(x.id)}">Descargar</button>`}<button type="button" class="pa-x" data-doc-borrar="${E(x.id)}" aria-label="Eliminar documento">×</button></li>`).join('')}</ul>` : '<p class="py-vacio">Todavía no hay documentos.</p>';
  }
  // Firestore admite 1 MB por documento: el archivo va en partes
  async function subirPartes(ref, f, avisar) {
    const T = 9e5, n = Math.max(1, Math.ceil(f.size / T)), bytes = new Uint8Array(await f.arrayBuffer());
    for (let i = 0; i < n; i++) { avisar(Math.round(100 * i / n)); await ref.collection('partes').doc(String(i)).set({ b: firebase.firestore.Blob.fromUint8Array(bytes.slice(i * T, (i + 1) * T)) }); }
    return { archivo: f.name, tipo: f.type, tam: f.size, partes: n };
  }
  async function guardarDoc(fm) {
    const carta = fm.id === 'pa-carta', s = $(`${fm.id}-estado`), v = new FormData(fm), f = fm.elements.archivo.files[0], url = String(v.get('url') || '').trim(), malo = (t) => { s.className = 'admin-status err'; s.textContent = t; };
    const b = document.querySelector(`button[form="${fm.id}"]`);
    if (carta && f && !/\.pdf$/i.test(f.name)) return malo('La carta debe estar en PDF.');
    if (carta && !f && !String(v.get('radicado')).trim()) return malo('Escribe el radicado o elige el PDF.');
    if (!carta && !f && !url) return malo('Elige un archivo o pega un enlace.');
    if (!carta && !f && !PY.enlaceSeguro(url)) return malo('El enlace debe empezar por https://');
    if (f && f.size > 10485760) return malo(carta ? 'El PDF pasa de 10 MB. Comprímelo e inténtalo de nuevo.' : 'El archivo pasa de 10 MB. Súbelo a Drive y pega el enlace.');
    const ref = PY.ref(A.id).collection('documentos').doc(), d = { nombre: String(v.get('nombre')).trim(), tipoDoc: v.get('tipoDoc'), fecha: v.get('fecha'), creado_en: ahora(), autor: yo.nombre, ...(carta ? { carta: true, tipoDoc: 'Carta', sentido: v.get('sentido'), radicado: String(v.get('radicado')).trim(), tramite: v.get('tramite') } : {}) };
    b.disabled = true; s.className = 'admin-status busy';
    try {
      if (f) Object.assign(d, await subirPartes(ref, f, (n) => { s.textContent = `Subiendo ${n}%...`; }));
      else if (!carta) d.url = url;
      await ref.set(d);
      fm.reset(); s.className = 'admin-status ok'; s.textContent = 'Agregado';
    } catch (e) { malo(error(e)); }
    b.disabled = false;
  }
  async function borrarCol(col) { const s = await col.get(); for (const x of s.docs) await x.ref.delete(); }

  // ---- mensajes
  function pintarMensajes() {
    C(`<div class="admin-card pa-mensajes"><div class="py-chat" id="pa-chat"></div><form class="py-escribir" id="pa-msj"><textarea id="pa-texto" maxlength="2000" placeholder="Responder al cliente" aria-label="Mensaje"></textarea><button class="btn btn-primary btn-sm">Enviar</button></form><p class="py-error" id="pa-msj-error"></p></div>`);
    STK.conectar($('pa-msj'), (txt) => PY.enviarMensaje(A.id, txt, yo));
    pintarChat();
  }
  function pintarChat() { const el = $('pa-chat'); if (!el) return; el.innerHTML = PY.mensajesHtml(A.mensajes || [], true, () => true); el.scrollTop = el.scrollHeight; leer(); }

  // ---- usuarios y visibilidad
  const clave = () => { const L = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', r = new Uint32Array(10); crypto.getRandomValues(r); return [...r].map((x) => L[x % L.length]).join(''); };
  let cuenta = null; // datos de acceso recién creados, para copiarlos una vez
  const textoCuenta = () => `Cuenta creada para ${E(cuenta.correo)}. ${{ enviando: 'Enviando el correo con los datos de acceso...', si: 'Le enviamos los datos de acceso por correo.', no: 'No se pudo enviar el correo: usa «Copiar datos de acceso» y envíaselos tú.' }[cuenta.envio]}${A.p.publicado ? '' : ' Publica el proyecto para que pueda verlo.'}`;
  async function enviarDatos(c, clave, proyecto, abierto) {
    const bien = await authCorreoBienvenida({ nombre: c.nombre, correo: c.correo, clave, proyecto });
    c.envio = bien ? 'si' : 'no';
    const s = $('pa-cta-estado');
    if (!s || A !== abierto) return;
    s.className = `admin-status ${bien ? 'ok' : 'err'}`;
    if (cuenta === c) s.innerHTML = textoCuenta();
    else if (!cuenta) s.textContent = bien ? `${c.correo} quedó con acceso de nuevo y le avisamos por correo. Entra con la contraseña que ya tenía.` : `${c.correo} quedó con acceso de nuevo, pero no se pudo enviar el correo. Entra con la contraseña que ya tenía.`;
  }
  function pintarAcceso() {
    const p = A.p, escrito = {};
    document.querySelectorAll('#pa-cta input').forEach((i) => { escrito[i.name] = i.value; });
    C(`<div class="pa-dos"><div><div class="admin-card"><h2 style="margin-bottom:8px">Usuarios con acceso a este proyecto</h2><p class="pa-sub" style="margin-bottom:8px">Marca quién entra y pulsa Guardar. Una persona puede estar en varios proyectos.</p><div class="pa-checks">${clientes.map((c) => `<label><input type="checkbox" data-cliente="${E(c.uid)}"${p.clientes.includes(c.uid) ? ' checked' : ''}><span>${E(c.nombre)} <small>${E(c.email)}</small></span></label>`).join('') || '<p class="py-vacio">No hay cuentas de cliente. Crea la primera aquí abajo.</p>'}</div></div>
      <div class="admin-card"><h2 style="margin-bottom:8px">Crear usuario y asignarlo</h2><form id="pa-cta" class="pa-campos"><label>Nombre<input type="text" name="nombre" maxlength="80" required></label><label>Correo<input type="email" name="correo" required></label><label>Contraseña<input type="text" name="clave" minlength="6" autocomplete="off" value="${clave()}" required></label></form>
        <div class="pa-pie"><button class="btn btn-primary btn-sm" form="pa-cta">Crear y asignar</button>${cuenta && cuenta.pid === A.id ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="copiar">Copiar datos de acceso</button>' : ''}<span class="admin-status" id="pa-cta-estado">${cuenta && cuenta.pid === A.id ? textoCuenta() : ''}</span></div></div></div>
      <div class="admin-card"><h2 style="margin-bottom:8px">Qué ve el cliente</h2><div class="pa-checks"><label><input type="checkbox" data-k="p.publicado"${p.publicado ? ' checked' : ''}><span><b>Proyecto publicado</b> <small>Si está apagado, nadie lo ve en el portal</small></span></label>
        ${PY.SECCIONES.map(([k, t]) => `<label><input type="checkbox" data-k="p.mostrar.${k}"${PY.ve(p, k) ? ' checked' : ''}><span>${t}</span></label>`).join('')}<label><input type="checkbox" data-k="p.mostrar.borrarMensajes"${PY.ve(p, 'borrarMensajes') ? ' checked' : ''}><span>Puede borrar sus propios mensajes</span></label></div><p class="pa-sub" style="margin-top:10px">El avance, la línea de tiempo y los datos del proyecto siempre se muestran. Los cambios aplican al guardar.</p></div></div>`);
    Object.entries(escrito).forEach(([k, v]) => { const i = document.querySelector(`#pa-cta [name="${k}"]`); if (i && v) i.value = v; });
  }
  async function crearCuenta(fm) {
    const v = new FormData(fm), s = $('pa-cta-estado'), b = document.querySelector('button[form="pa-cta"]'), abierto = A;
    const x = { nombre: String(v.get('nombre')).trim(), correo: String(v.get('correo')).trim(), clave: String(v.get('clave')) };
    b.disabled = true; s.className = 'admin-status busy'; s.textContent = 'Creando cuenta...';
    try {
      const r = await adminAltaCuenta(x.nombre, x.correo, x.clave, 'cliente'), id = r.uid;
      if (r.rol === 'admin') throw new Error('Ese correo es de una cuenta del equipo DISMELEC, que ya ve todos los proyectos. Para entrar como cliente usa otro correo.');
      await PY.ref(abierto.id).update({ clientes: firebase.firestore.FieldValue.arrayUnion(id) });
      if (!abierto.p.clientes.includes(id)) abierto.p.clientes.push(id);
      const c = { ...x, pid: abierto.id, envio: 'enviando' };
      cuenta = r.estado === 'nueva' ? c : null;
      if (r.estado !== 'existente') enviarDatos(c, r.estado === 'nueva' ? x.clave : '', abierto.p.nombre, abierto);
      adminCargarUsuarios();
      if (A === abierto && tab === 'acceso') { fm.reset(); document.querySelectorAll('#pa-cta input').forEach((i) => { i.value = ''; }); pintarAcceso(); $('pa-cta-estado').className = 'admin-status ok'; if (!cuenta) $('pa-cta-estado').textContent = `${x.correo} ya tenía cuenta y quedó asignado a este proyecto. Entra con la contraseña que ya tenía; si no la recuerda, con «¿Olvidaste tu contraseña?».`; }
    } catch (e) { s.className = 'admin-status err'; s.textContent = error(e); b.disabled = false; }
  }

  // ------------------------------------------------------------ ajustes del portal
  function pintarAjustes() {
    raiz().innerHTML = `<div class="pa"><div class="pa-cab"><button type="button" class="btn btn-outline-dark btn-sm" data-a="volver">Proyectos</button><h1>Plantillas y bienvenida</h1><div class="der"><span class="admin-status" id="pa-aj-estado"></span><button type="button" class="btn btn-primary btn-sm" data-a="ajustes-guardar">Guardar</button></div></div>
      <div class="admin-card"><label class="pa-lab">Mensaje de bienvenida del portal (opcional)<input type="text" id="pa-bienv" maxlength="240" value="${E(config.bienvenida)}"></label></div>
      <div class="admin-card"><h2>Plantillas de etapas</h2><p class="pa-sub" style="margin-bottom:10px">Una etapa por línea: nombre; días estimados. Si depende del avance de la obra, escribe «sin fecha» después de los días. La primera de cada tipo se usa en los proyectos nuevos.</p><div class="pa-campos" id="pa-pls" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))"></div><div class="pa-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="pl-mas">Agregar plantilla</button></div></div></div>`;
    ['obra', 'legal'].forEach((t) => plantillas(t).forEach((x) => cajaPlantilla(x.nombre, x.etapas, t)));
  }
  const cajaPlantilla = (n, es, t) => $('pa-pls').insertAdjacentHTML('beforeend', `<div class="pa-pl"><div style="display:flex;gap:4px"><input type="text" class="pl-n" value="${E(n)}" placeholder="Nombre de la plantilla" maxlength="80" aria-label="Nombre de la plantilla"><button type="button" class="pa-x" data-pl-quitar aria-label="Eliminar plantilla">×</button></div><select class="pl-t" style="margin-top:6px" aria-label="Tipo">${opciones({ obra: 'Obra', legal: 'Legalización' }, t)}</select><textarea class="pl-e" rows="10" style="margin-top:6px" aria-label="Etapas">${E(es.map((e) => `${e.nombre}; ${e.dias}${e.sinFecha ? ' sin fecha' : ''}`).join('\n'))}</textarea></div>`);
  async function guardarAjustes(b) {
    const s = $('pa-aj-estado');
    const pl = [...document.querySelectorAll('.pa-pl')].map((c) => {
      const nombre = c.querySelector('.pl-n').value.trim() || 'Plantilla', tipo = c.querySelector('.pl-t').value;
      const antes = (plantillas(tipo).find((x) => x.nombre === nombre) || { etapas: [] }).etapas; // responsable, nota y actividades no se ven aquí: se conservan
      return { nombre, tipo, etapas: c.querySelector('.pl-e').value.split('\n').map((l) => {
        const m = l.trim().match(/^(.*?)(?:\s*;\s*(\d+)(\D*))?$/), n = m[1].trim().slice(0, 120), { sinFecha, ...v } = antes.find((e) => e.nombre === n) || {};
        return { ...v, nombre: n, dias: Math.max(1, +(m[2] || 5)), ...(/sin fecha/i.test(m[3] || '') ? { sinFecha: true } : {}) };
      }).filter((e) => e.nombre) };
    }).filter((x) => x.etapas.length);
    if (!pl.length) { s.className = 'admin-status err'; s.textContent = 'Deja al menos una plantilla con etapas.'; return; }
    b.disabled = true;
    try { config = { ...config, bienvenida: $('pa-bienv').value.trim(), plantillas: pl }; await db().collection('config').doc('portal').set(config); s.className = 'admin-status ok'; s.textContent = 'Guardado'; } catch (e) { s.className = 'admin-status err'; s.textContent = error(e); }
    b.disabled = false;
  }

  // ------------------------------------------------------------ eventos
  function poner(ruta, v) {
    const k = ruta.split('.'), u = k.pop();
    const o = k.reduce((a, x) => a[x], A);
    o[u] = v;
    ensuciar();
  }
  const ACC = {
    ajustes: () => { vista = 'ajustes'; pintar(); },
    nuevo: () => nuevo(),
    duplicar: () => { if (salirSinGuardar()) { const b = A.p; A.sucio = false; return nuevo(b); } },
    volver: () => { if (vista === 'proyecto' && !salirSinGuardar()) return; soltarProy.forEach((f) => f()); soltarProy = []; A = null; form = null; vista = 'lista'; pintar(); },
    guardar,
    eliminar: () => borrarProyecto(A.id, A.p.nombre),
  };
  // Elimina el proyecto con todo lo que tiene (desde la lista o desde adentro)
  async function borrarProyecto(id, nombre) {
      if (!confirm(`¿Eliminar «${nombre}» con sus avances, fotos, documentos y mensajes? No se puede deshacer.`)) return;
      if (A && A.id === id) { soltarProy.forEach((f) => f()); soltarProy = []; }
      const r = PY.ref(id);
      for (const x of (await r.collection('documentos').get()).docs) { await borrarCol(x.ref.collection('partes')); await x.ref.delete(); }
      for (const c of ['secciones', 'avances', 'fotos', 'mensajes']) await borrarCol(r.collection(c));
      await db().collection('buzon').doc(id).delete();
      await r.delete();
      if (!A || A.id === id) { A = null; form = null; vista = 'lista'; }
      pintar();
  }
  Object.assign(ACC, {
    etapa: () => { const j = A.p.jornada, i = trasAnterior(A.p[pista].length); A.p[pista].push({ id: uid(), nombre: pista === 'legal' ? 'Trámite nuevo' : 'Etapa nueva', inicio: i, fin: PY.finDesde(i, 5, j), peso: 0, avance: 0, responsable: '', nota: '' }); ensuciar(); pintarFilasCron(); },
    encadenar: () => { const v = $('pa-ini').value; if (PY.esIso(v)) { encadenar(v); ensuciar(); pintarFilasCron(); } },
    plantilla: () => { if (A.p[pista].length && !confirm('La plantilla reemplaza las etapas actuales y sus avances. ¿Aplicarla?')) return; A.p[pista] = deplantilla(plantillas(tipoPista())[+$('pa-plantilla').value], PY.esIso($('pa-ini').value) ? $('pa-ini').value : PY.hoy(), A.p.jornada); ensuciar(); pintarFilasCron(); },
    'plantilla-guardar': async (b) => {
      const tipo = tipoPista(), es = A.p[pista].filter((e) => String(e.nombre || '').trim());
      if (!es.length) return;
      const nombre = (prompt(`Nombre de la plantilla. ${tipo === 'legal' ? 'Estos trámites quedarán' : 'Estas etapas quedarán'} por defecto en los proyectos nuevos.`, plantillas(tipo)[0].nombre) || '').trim().slice(0, 80);
      if (!nombre) return;
      const nueva = { nombre, tipo, etapas: es.map((e) => ({ nombre: e.nombre.trim(), dias: PY.diasEtapa(e, A.p.jornada) || 1, ...(e.sinFecha ? { sinFecha: true } : {}), ...(e.responsable ? { responsable: e.responsable } : {}), ...(e.nota ? { nota: e.nota } : {}), ...(e.tareas ? { tareas: e.tareas } : {}) })) };
      const otro = tipo === 'legal' ? 'obra' : 'legal';
      const pl = [nueva, ...plantillas(tipo).filter((x) => x.nombre !== nombre), ...plantillas(otro)];
      await db().collection('config').doc('portal').set({ plantillas: pl }, { merge: true });
      config = { ...config, plantillas: pl };
      if ($('pa-plantilla')) $('pa-plantilla').innerHTML = plantillas(tipoPista()).map((x, i) => `<option value="${i}">${E(x.nombre)}</option>`).join('');
      b.textContent = 'Plantilla guardada'; setTimeout(() => { b.textContent = 'Guardar plantilla'; }, 2500);
    },
    rubro: () => { A.q.rubros.push({ nombre: '', valor: 0, ejecutado: 0 }); ensuciar(); pintarPresu(); },
    pago: () => { A.q.pagos.push({ concepto: '', fecha: PY.hoy(), valor: 0, estado: 'pendiente' }); ensuciar(); pintarPresu(); },
    avance: guardarAvance,
    'avance-cancelar': () => { form = formNuevo(); pintarFormAvance(); },
    copiar: async (b) => { await navigator.clipboard.writeText(`Portal de clientes DISMELEC\nhttps://dismelec.com.co/portal-clientes.html\nUsuario: ${cuenta.correo}\nContraseña: ${cuenta.clave}`); b.textContent = 'Copiado'; },
    'ajustes-guardar': guardarAjustes,
    'pl-mas': () => cajaPlantilla('', [], 'obra'),
  });
  function enganchar() {
    const m = raiz();
    m.addEventListener('click', async (ev) => {
      const tr = ev.target.closest('tr[data-abrir]'), b = ev.target.closest('button'), x = b ? b.dataset : {};
      try {
        if (b && b.dataset.borrarProy) { const p = lista.find((y) => y.id === b.dataset.borrarProy); if (p) { b.disabled = true; try { await borrarProyecto(p.id, p.nombre); } catch (e) { alert(error(e)); } finally { b.disabled = false; } } return; }
        if (b && b.dataset.fest != null) { fEstado = b.dataset.fest; pintar(); return; }
        if (tr) { tab = 'datos'; await abrir(tr.dataset.abrir); return; }
        if (!b) return;
        if (x.a) { if (['nuevo', 'duplicar', 'eliminar'].includes(x.a)) { b.disabled = true; try { await ACC[x.a](b); } finally { b.disabled = false; } } else await ACC[x.a](b); return; }
        if (x.tab) { tab = x.tab; pintar(); return; }
        if (x.pista) { pista = x.pista; pintarCron(); return; }
        if (x.subPresu) { subPresu = x.subPresu; pintarPresu(); return; }
        if (x.mover) { const [i, n] = x.mover.split('|').map(Number), e = A.p[pista]; [e[i], e[i + n]] = [e[i + n], e[i]]; ensuciar(); pintarFilasCron(); return; }
        if (x.quitar) { const k = x.quitar.split('.'), o = A[k[0]][k[1]]; const et = k[1] === 'etapas' || k[1] === 'legal'; if (et && PY.num(o[+k[2]].avance) > 0 && !confirm(`¿Quitar la etapa «${o[+k[2]].nombre}»?`)) return; o.splice(+k[2], 1); ensuciar(); if (et) pintarFilasCron(); else pintarPresu(); return; }
        if (x.sacar) { form.fotos.splice(+x.sacar, 1); form.tocado = true; pintarFormAvance(); return; }
        if (x.avEditar) { if (form && form.tocado && !confirm('Hay un avance sin guardar. ¿Descartarlo?')) return; const a = A.avances.find((q) => q.id === x.avEditar); form = { id: a.id, fecha: a.fecha, titulo: a.titulo, etapa: a.etapa || '', texto: a.texto || '', fotos: (a.fotos || []).map((f) => ({ ...f })), viejas: (a.fotos || []).map((f) => f.id), tocado: false }; pintarFormAvance(); return; }
        if (x.avBorrar) { const a = A.avances.find((q) => q.id === x.avBorrar); if (!confirm(`¿Eliminar el avance «${a.titulo}» y sus fotos?`)) return; const r = PY.ref(A.id); await r.collection('avances').doc(a.id).delete(); for (const f of a.fotos || []) await r.collection('fotos').doc(f.id).delete(); if (form && form.id === a.id) { form = formNuevo(); pintarFormAvance(); } return; }
        if (x.docBajar) { b.disabled = true; try { await PY.bajarDocumento(A.id, A.documentos.find((q) => q.id === x.docBajar)); } finally { b.disabled = false; } return; }
        if (x.msjBorrar) { if (confirm('¿Borrar este mensaje? También se borra para el cliente.')) await PY.borrarMensaje(A.id, x.msjBorrar, buzon[A.id]); return; }
        if (x.docBorrar) { const d = A.documentos.find((q) => q.id === x.docBorrar); if (!confirm(`¿Eliminar «${d.nombre}»?`)) return; const r = PY.ref(A.id).collection('documentos').doc(d.id); await r.delete(); await borrarCol(r.collection('partes')); return; }
        if ('plQuitar' in x) b.closest('.pa-pl').remove();
      } catch (e) { alert(error(e)); }
    });
    m.addEventListener('input', (ev) => {
      const t = ev.target, x = t.dataset;
      if (t.id === 'pa-filtro') { filtro = t.value; pintar(); return; }
      if (x.fm) { form[x.fm] = t.value; form.tocado = true; return; }
      if (x.pie) { form.fotos[+x.pie].pie = t.value; form.tocado = true; return; }
      if (x.cliente) { const c = A.p.clientes.filter((u) => u !== x.cliente); if (t.checked) c.push(x.cliente); A.p.clientes = c; ensuciar(); return; }
      if (x.f && x.f.endsWith('|dias')) { teclearFecha(t, false); return; }
      if (!x.k) return;
      if ('plata' in x) { const n = t.value.split(',')[0].replace(/\D/g, '').slice(0, 14); poner(x.k, +n || 0); t.value = n ? (+n).toLocaleString('es-CO') : ''; }
      else if ('n' in x) poner(x.k, x.k.endsWith('avance') ? PY.lim(PY.num(t.value), 0, 100) : Math.max(0, PY.num(t.value)));
      else poner(x.k, t.type === 'checkbox' ? t.checked : t.value);
      if ('par' in x) t.closest('td').querySelectorAll('[data-par]').forEach((o) => { if (o !== t) o.value = t.value; });
      if ('prev' in x) previo();
      if ('tot' in x) totales();
      if ('cron' in x) { A.p.etapas = PACT.etapas(A.p); if (pista === 'legal') pintarFilasCron(); else pintarAct(); }
    });
    m.addEventListener('focusout', (ev) => { if (ev.target.dataset.f && A) teclearFecha(ev.target, true); });
    m.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.dataset.f) teclearFecha(t, false);
      if (t.dataset.adjuntar && t.files.length) adjuntar(t.dataset.adjuntar, [...t.files]);
      if (t.id === 'pa-fotos') agregarFotos([...t.files]);
    });
    m.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (ev.target.id === 'pa-doc' || ev.target.id === 'pa-carta') guardarDoc(ev.target);
      if (ev.target.id === 'pa-cta') crearCuenta(ev.target);
      if (ev.target.id === 'pa-msj') {
        const t = $('pa-texto'), b = ev.target.querySelector('button:not([type=button])'), x = t.value.trim();
        if (!x) return;
        b.disabled = true; $('pa-msj-error').textContent = '';
        try { await PY.enviarMensaje(A.id, x, yo); t.value = ''; } catch (e) { $('pa-msj-error').textContent = error(e); }
        b.disabled = false;
      }
    });
    m.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('.pa-cron textarea')) ev.preventDefault(); if (ev.target.id === 'pa-texto' && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); $('pa-msj').requestSubmit(); } });
    $('admin-notif-drop').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-buzon]');
      if (b) irAMensajes(b.dataset.buzon);
    });
    addEventListener('beforeunload', (ev) => { if ((A && A.sucio) || (form && form.tocado)) ev.preventDefault(); });
    let r = null;
    addEventListener('resize', () => { clearTimeout(r); r = setTimeout(() => { if (!A) return; if (tab === 'cronograma') previo(); if (tab === 'presupuesto') totales(); }, 150); });
    document.querySelectorAll('#admin-panel [data-theme-toggle]').forEach((b) => b.addEventListener('click', () => setTimeout(() => { if (A) { previo(); totales(); } }, 0)));
  }
  // Al entrar al módulo las gráficas ya tienen ancho real
  function mostrar() { if (yo) { if (A) { if (tab === 'cronograma') previo(); if (tab === 'presupuesto') totales(); leer(); } } }

  return { iniciar, detener, mostrar, anotarUsuarios, crearDesde, irA, irAMensajes, proyectos: () => lista,
    mensajesSinLeer: () => Object.keys(buzon).filter(sinLeer).sort((a, b) => ms(buzon[b].cu) - ms(buzon[a].cu)).map((k) => { const l = (nuevos[k] || {}).l || []; return { id: k, nombre: nombreDe(k), n: Math.max(1, l.length), ultimo: l[0] || null }; }) };
})();
