// DISMELEC -- portal de clientes (portal-clientes.html): login y tablero
// de SOLO LECTURA de los proyectos asignados. Lo único que el cliente
// escribe son mensajes. Todo lo demás se configura en el panel privado
// (admin.html > Proyectos, assets/js/admin-proyectos.js). Quién puede leer
// qué lo deciden las reglas de Firestore (firestore.rules), no este archivo.
// Las cuentas de equipo (rol "admin") también entran: ven todos los
// proyectos como los vería el cliente (vista previa, ?proyecto=<id>).

document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const gate = $('portal-gate'), dash = $('portal-dashboard'), form = $('portal-login-form');
  const emailEl = $('portal-email'), passEl = $('portal-password'), err = $('portal-error'), ok = $('portal-ok');
  const eye = $('portal-eye'), entrarBtn = $('portal-entrar'), cuerpo = $('pc-cuerpo');

  eye.addEventListener('click', () => authTogglePass(passEl, eye));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    err.classList.remove('show');
    entrarBtn.disabled = true;
    entrarBtn.textContent = 'Ingresando...';
    try {
      await authIniciarSesion(emailEl.value, passEl.value);
    } catch (e) {
      err.textContent = authMensajeError(e);
      err.classList.add('show');
      entrarBtn.disabled = false;
      entrarBtn.textContent = 'Ingresar';
    }
  });

  $('portal-olvide').addEventListener('click', async (ev) => {
    ev.preventDefault();
    err.classList.remove('show'); ok.classList.remove('show');
    const correo = (emailEl.value || '').trim();
    if (!correo) { err.textContent = 'Escribí tu correo arriba primero.'; err.classList.add('show'); return; }
    try {
      await authRecuperarClave(correo);
      ok.textContent = 'Te mandamos un correo para restablecer la clave.';
      ok.classList.add('show');
    } catch (e) {
      err.textContent = authMensajeError(e);
      err.classList.add('show');
    }
  });

  $('portal-salir').addEventListener('click', () => authCerrarSesion());

  // ------------------------------------------------------------ sesión
  let yo = null, proyectos = [], pid = null, soltarLista = null, soltar = [], config = {};
  let d = {}; // datos del proyecto abierto: presupuesto, avances, documentos, mensajes, buzon
  // Página de entrada cuando hay varios proyectos (pid === null)
  let soltarBuzones = [], buzones = {}, presus = {}, idsInicio = '', pedido = null;
  let pagina = 'resumen', sel = -1, selLegal = -1, actZoom = 'dia';

  function cerrarTodo() {
    if (soltarLista) soltarLista();
    soltar.forEach((f) => f());
    soltarBuzones.forEach((f) => f()); soltarBuzones = []; buzones = {}; presus = {}; idsInicio = '';
    pedido = new URLSearchParams(location.search).get('proyecto');
    soltarLista = null; soltar = []; proyectos = []; pid = null; yo = null; d = {};
    cuerpo.innerHTML = ''; $('pc-menu').innerHTML = ''; pagina = 'resumen';
    flota(false); $('pc-flota').hidden = true; $('pc-flota-form').reset(); quitarAviso();
    document.title = document.title.replace(/^\(\d+\) /, '');
  }

  // El tablero solo aparece cuando ya se sabe que la cuenta tiene acceso y
  // proyectos. Si no, se queda en el login con el motivo.
  let turno = 0;
  const boton = (espera) => { entrarBtn.disabled = espera; entrarBtn.textContent = espera ? 'Ingresando...' : 'Ingresar'; };
  function verLogin() {
    cerrarTodo();
    boton(false);
    gate.hidden = false;
    dash.hidden = true;
    document.body.classList.remove('portal-on');
  }
  async function negar(motivo, salir = true) {
    turno++;
    verLogin();
    ok.classList.remove('show');
    err.textContent = motivo;
    err.classList.add('show');
    if (salir) await authCerrarSesion();
  }
  const SIN_ACCESO = 'Tu cuenta no tiene acceso al Portal de Clientes. Comunícate con DISMELEC.';
  const SIN_PROYECTOS = 'Tu cuenta no tiene proyectos activos en este momento. Comunícate con DISMELEC.';
  const SIN_RED = 'No pudimos conectar con el servidor. Revisa tu internet o desactiva el bloqueador de anuncios para esta página y vuelve a intentar.';

  dismelecAuth.onAuthStateChanged(async (user) => {
    const t = ++turno;
    if (!user) {
      if (DISMELEC_VISTA_PREVIA) { location.replace('portal-clientes.html'); return; }
      verLogin();
      return;
    }
    cerrarTodo();
    boton(true);
    let perfil, primera, q;
    try {
      perfil = await authObtenerPerfil(user.uid);
      if (t !== turno) return;
      if (DISMELEC_VISTA_PREVIA && (!perfil || perfil.rol !== 'admin')) { location.replace('portal-clientes.html'); return; }
      if (!perfil) { negar(SIN_ACCESO); return; }
      const col = dismelecDb.collection('proyectos');
      q = perfil.rol === 'admin' ? col : col.where('clientes', 'array-contains', user.uid).where('publicado', '==', true);
      [primera, config] = await Promise.all([q.get({ source: 'server' }),
        dismelecDb.collection('config').doc('portal').get().then((c) => (c.exists ? c.data() : {}), () => ({}))]);
      if (t !== turno) return;
    } catch (e) {
      if (t === turno) negar(e.code === 'permission-denied' ? SIN_ACCESO : SIN_RED, e.code === 'permission-denied');
      return;
    }
    const cliente = perfil.rol !== 'admin';
    if (cliente && primera.empty) { negar(SIN_PROYECTOS); return; }
    passEl.value = '';
    err.classList.remove('show');
    yo = { uid: user.uid, nombre: perfil.nombre || user.email, rol: perfil.rol };
    $('portal-nombre').textContent = yo.nombre;
    gate.hidden = true;
    dash.hidden = false;
    document.body.classList.add('portal-on');
    PY.activarTips();
    soltarLista = q.onSnapshot((s) => {
      if (cliente && s.empty) { if (!s.metadata.fromCache) negar(SIN_PROYECTOS); return; }
      proyectos = s.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      alCambiarLista();
    }, () => negar(SIN_ACCESO));
  });

  function aviso(titulo, texto) {
    cuerpo.innerHTML = `<div class="pc-card pc-centro"><h2>${PY.esc(titulo)}</h2>${texto ? `<p class="py-vacio">${PY.esc(texto)}</p>` : ''}</div>`;
  }

  function alCambiarLista() {
    $('pc-sel').hidden = true;
    vigilarBuzones();
    if (!proyectos.length) {
      soltar.forEach((f) => f()); soltar = []; pid = null; pintarMenu();
      aviso('Todavía no hay proyectos para mostrar', 'Cuando DISMELEC publique tu proyecto aparecerá aquí.');
      return;
    }
    const esta = (x) => proyectos.some((p) => p.id === x);
    const id = esta(pid) ? pid : esta(pedido) ? pedido : proyectos.length > 1 ? null : proyectos[0].id;
    pedido = null;
    if (!id) { abrirInicio(); return; }
    $('pc-sel').hidden = proyectos.length < 2;
    $('pc-proyecto').innerHTML = opcionesProy(id);
    if (id !== pid) abrir(id); else pintar(false);
  }
  const opcionesProy = (id) => proyectos.map((p) => `<option value="${PY.esc(p.id)}"${p.id === id ? ' selected' : ''}>${PY.esc(p.nombre)}</option>`).join('');
  $('pc-proyecto').addEventListener('change', (ev) => abrir(ev.target.value));

  const actual = () => proyectos.find((p) => p.id === pid);

  // ------------------------------------------------------------ Mis proyectos
  function vigilarBuzones() { // mensajes nuevos de cada proyecto
    if (yo.rol === 'admin') return;
    const ids = proyectos.filter((p) => PY.ve(p, 'mensajes')).map((p) => p.id), firma = ids.join();
    if (firma === idsInicio) return;
    idsInicio = firma;
    soltarBuzones.forEach((f) => f()); buzones = {};
    soltarBuzones = ids.map((id) => dismelecDb.collection('buzon').doc(id).onSnapshot((s) => { buzones[id] = s.data() || {}; if (!pid) pintarInicio(); else pintarMenu(); }, () => {}));
  }
  function abrirInicio() {
    soltar.forEach((f) => f()); soltar = [];
    pid = null; d = {}; pagina = 'resumen';
    flota(false); quitarAviso();
    $('pc-sel').hidden = true;
    pintarMenu(); pintarInicio();
    proyectos.filter((p) => PY.ve(p, 'presupuesto')).forEach((p) => PY.ref(p.id).collection('secciones').doc('presupuesto').get()
      .then((s) => { presus[p.id] = s.data(); if (!pid && yo) pintarInicio(); }).catch(() => {}));
  }
  function pintarInicio() {
    const l = proyectos.map((p) => ({ p, r: PY.resumen(p) })), hoy = PY.hoy();
    const enObra = l.filter((x) => (x.p.estado || 'ejecucion') === 'ejecucion').length, atras = l.filter((x) => x.r.dif < -2 && x.r.real < 100).length;
    // un "cronograma de cronogramas": cada proyecto es una barra
    const conjunto = { jornada: 'lv', etapas: l.filter((x) => x.r.inicio).map((x) => ({ nombre: x.p.nombre, inicio: x.r.inicio, fin: x.r.fin, avance: x.r.real })) };
    const g = `<div id="pc-gantt-todos" class="pc-graf"></div>`;
    cuerpo.innerHTML = `<div class="pc-cab"><div><h1>Mis proyectos</h1><p>${PY.plural(l.length, 'proyecto')} · ${enObra} en ejecución${atras ? ` · ${atras} por debajo de lo planeado` : ''}</p></div></div>
      ${config.bienvenida && yo.rol !== 'admin' ? `<div class="pc-aviso"><span>${PY.esc(config.bienvenida)}</span></div>` : ''}
      <div class="pc-proys">${l.map(({ p, r }) => {
        const e = ESTADOS[p.estado] || ESTADOS.ejecucion, x = p.datos || {}, lg = PY.legal(p), b = PY.ve(p, 'presupuesto') && presus[p.id] ? PY.presupuesto(presus[p.id]) : null;
        const dif = Math.round(r.dif), dato = (t, v, c) => `<span><small>${t}</small><b class="${c || ''}">${v}</b></span>`;
        return `<button type="button" class="pc-proy" data-proyecto="${PY.esc(p.id)}"><span class="pc-proy-t"><strong>${PY.esc(p.nombre)}</strong><em class="py-chip ${e[0]}">${e[1]}</em>${buzones[p.id] && PY.sinLeerCliente(buzones[p.id]) ? '<em class="py-chip curso">Mensaje nuevo</em>' : ''}</span>
          <span class="pc-proy-s">${[x.cliente, x.municipio, x.potencia].filter(Boolean).map(PY.esc).join(' · ') || '&nbsp;'}</span>
          <span class="pc-proy-a"><b>${PY.pct(r.real, 1)}</b><small class="${dif < -2 ? 'tarde' : ''}">Planeado a hoy: ${PY.pct(r.plan, 1)}</small></span>
          <span class="pc-barra g2"><i style="width:${r.real}%"></i><b style="left:calc(${r.plan}% - 1px)"></b></span>
          <span class="pc-proy-d">${dato('Etapa actual', r.etapa ? PY.esc(r.etapa.nombre) : r.total ? 'Terminado' : '--')}${dato('Entrega estimada', PY.entrega(r), !r.abierto && r.fin && r.fin < hoy && r.real < 100 ? 'tarde' : '')}${lg.etapas.length ? dato('Legalización', PY.pct(PY.avanceReal(lg))) : ''}${b && b.valor ? dato('Presupuesto ejecutado', PY.pct(b.pct), b.pct > 100 ? 'tarde' : '') : ''}</span></button>`;
      }).join('')}</div>
      ${conjunto.etapas.length ? tarjeta('Cronograma de todos los proyectos', g) : ''}`;
    const el = $('pc-gantt-todos');
    if (el) el.innerHTML = PY.gantt(conjunto, ancho(el), PY.colores());
  }
  let firmaMostrar = '';

  function abrir(id) {
    pid = id; sel = -1; selLegal = -1; d = {};
    flota(false); quitarAviso(); $('pc-flota-form').reset();
    escuchar();
    pintar(true);
    scrollTo(0, 0);
  }
  function escuchar() {
    soltar.forEach((f) => f()); soltar = [];
    const p = actual(), r = PY.ref(pid), mio = pid;
    firmaMostrar = JSON.stringify(p.mostrar || {});
    const oir = (q, campo, sacar, pinta) => soltar.push(q.onSnapshot((s) => { if (mio !== pid) return; d[campo] = sacar(s); pinta(); }, () => { if (mio === pid) { d[campo] = null; pinta(); } }));
    const lista = (s) => s.docs.map((x) => ({ ...x.data({ serverTimestamps: 'estimate' }), id: x.id }));
    if (PY.ve(p, 'presupuesto')) oir(r.collection('secciones').doc('presupuesto'), 'presupuesto', (s) => (s.exists ? s.data() : null), () => { pintarKpis(); pintarPresupuesto(); });
    if (PY.ve(p, 'presupuesto')) oir(r.collection('resumen').doc('compras'), 'compras', (s) => (s.exists ? s.data() : null), pintarKpis);
    if (PY.ve(p, 'avances')) oir(r.collection('avances').orderBy('fecha', 'desc'), 'avances', lista, pintarAvances);
    if (PY.ve(p, 'documentos')) oir(r.collection('documentos').orderBy('fecha', 'desc'), 'documentos', lista, pintarDocs);
    if (PY.ve(p, 'mensajes')) {
      let vistos = null; // avisa solo de lo que llega después de abrir
      oir(r.collection('mensajes').orderBy('fecha'), 'mensajes', lista, () => {
        const l = d.mensajes || [], nuevo = vistos && l.filter((m) => m.rol === 'admin' && !vistos.has(m.id)).pop();
        vistos = new Set(l.map((m) => m.id));
        pintarMensajes();
        if (nuevo && yo.rol !== 'admin') { SONIDO.tocar(); AVISO.sistema({ clave: `pc-${pid}`, titulo: 'DISMELEC', sub: nuevo.nombre, texto: nuevo.texto, alClic: () => flota(true) }); }
        if (nuevo && yo.rol !== 'admin' && !leyendo()) avisarRespuesta(nuevo);
      });
      if (yo.rol !== 'admin') oir(dismelecDb.collection('buzon').doc(pid), 'buzon', (s) => s.data({ serverTimestamps: 'estimate' }) || {}, () => { marcarLeido(); pintarMenu(); });
    }
  }
  // "Leído" cuando el cliente tiene a la vista la conversación
  const leyendo = () => (pagina === 'mensajes' || !$('pc-flota-caja').hidden) && !document.hidden;
  function marcarLeido() {
    if (!leyendo() || yo.rol === 'admin' || !d.buzon || !PY.sinLeerCliente(d.buzon)) return;
    dismelecDb.collection('buzon').doc(pid).set({ cl: d.buzon.au }, { merge: true }).catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (yo && pid) marcarLeido(); });

  // ------------------------------------------------------------ tablero
  // Menú lateral + páginas. "Resumen" es la hoja general; las demás
  // amplían cada tema. Las secciones apagadas en el panel no aparecen.
  const ico = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const BAJAR = ico('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>');
  const PAGINAS = [
    ['resumen', 'Resumen general', '<rect x="3" y="3" width="8" height="10" rx="1.5"/><rect x="13" y="3" width="8" height="6" rx="1.5"/><rect x="3" y="15" width="8" height="6" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/>'],
    ['tiempo', 'Línea de tiempo', '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
    ['legal', 'Legalización', '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>'],
    ['presupuesto', 'Presupuesto', '<rect x="2" y="6" width="20" height="13" rx="2"/><circle cx="12" cy="12.5" r="3"/><path d="M6 10v.01M18 15v.01"/>', 'presupuesto'],
    ['avances', 'Avance de obra', '<path d="M3 8a2 2 0 012-2h2l2-2.5h6L17 6h2a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><circle cx="12" cy="13" r="3.8"/>', 'avances'],
    ['solar', 'Sistema solar', '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'],
    ['documentos', 'Documentos', '<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6M8 14h8M8 17.5h5"/>', 'documentos'],
    ['mensajes', 'Mensajes', '<path d="M21 15a2 2 0 01-2 2H8l-5 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>', 'mensajes'],
    ['informes', 'Descargar informes', '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'],
  ];
  const ESTADOS = { ejecucion: ['curso', 'En ejecución'], pausa: ['tarde', 'En pausa'], finalizado: ['ok', 'Finalizado'], planeacion: ['', 'En planeación'] };
  const hayLegal = () => PY.legal(actual()).etapas.length > 0;
  const solares = () => actual().solar || []; // escenarios publicados en el panel
  const paginas = () => PAGINAS.filter((x) => (x[0] === 'legal' ? hayLegal() : x[0] === 'solar' ? solares().length : !x[3] || PY.ve(actual(), x[3])));
  const tarjeta = (titulo, cuerpoHtml, o = {}) => `<section class="pc-card ${o.clase || ''}"${o.id ? ` id="${o.id}"` : ''}><header><h2>${titulo}</h2>${o.ley || ''}${o.acc ? `<div class="pc-acc">${o.acc}</div>` : ''}</header>${cuerpoHtml}</section>`;
  const png = (c, t) => `<button type="button" class="pc-mini" data-png="${c}">${BAJAR}${t || 'Imagen'}</button>`;
  const ir = (p, t) => `<button type="button" class="pc-mini" data-ir="${p}">${t}</button>`;
  const ALBUM = `<button type="button" class="pc-mini" data-informe="album">${BAJAR}Álbum PDF</button>`;
  const LEY_CURVA = '<div class="ley"><span><i></i>Real</span><span><i class="p"></i>Planeado</span></div>';
  const LEY_BARRAS = '<div class="ley"><span><i class="c"></i>Ejecutado</span><span><i class="c t"></i>Presupuestado</span></div>';
  const RUTA = '<div id="pc-ruta" class="pc-graf anim"></div><div id="pc-detalle"></div>';
  const LEGAL = '<div id="pc-legal" class="pc-graf anim"></div><div id="pc-legal-detalle"></div>';
  const CURVA = '<div id="pc-curva" class="pc-graf anim"></div>';
  const PRESU = '<div class="pc-presu"><div id="pc-dona"></div><div id="pc-presu" class="pc-graf anim"></div></div>';

  const CUERPOS = {
    resumen: (v) => `<div class="pc-kpis" id="pc-kpis"></div>
      <div class="pc-par">${tarjeta('Línea de tiempo y estado del proyecto', RUTA, { acc: ir('tiempo', 'Ver cronograma') })}
      ${hayLegal() ? tarjeta('Legalización ante el operador de red', LEGAL, { acc: ir('legal', 'Ver trámites') }) : ''}</div>
      ${v('presupuesto') ? tarjeta('Materiales de obra', '<div id="pc-mat-res" class="pc-mat"></div>', { clase: 'pc-6', acc: ir('presupuesto', 'Ver detalle') }) : ''}
      ${v('avances') ? tarjeta('Galería de avances', '<div id="pc-galeria"></div>', { clase: 'pc-6', acc: ir('avances', 'Ver todo') + ALBUM }) : ''}
      ${v('presupuesto') && v('avances') ? '' : tarjeta('Avance planeado y real', CURVA, { clase: v('presupuesto') || v('avances') ? 'pc-6' : '', ley: LEY_CURVA, acc: png('curva') })}
      ${tarjeta('Datos del proyecto', '<div id="pc-ficha"></div>', { id: 'pc-ficha-card' })}`,
    tiempo: () => `${tarjeta('Recorrido', RUTA)}
      ${tarjeta('Cronograma', '<div id="pc-gantt" class="pc-graf anim"></div>', { clase: 'pc-7', acc: png('gantt') })}
      ${tarjeta('Avance', CURVA, { clase: 'pc-5', ley: LEY_CURVA, acc: png('curva') })}
      ${hayAct() ? tarjeta('Cronograma detallado por actividades', '<div id="pc-act"></div>') : ''}`,
    legal: (v) => `${tarjeta(`Legalización ante el operador de red${(actual().datos || {}).operador ? `: ${PY.esc(actual().datos.operador)}` : ''}`, LEGAL)}
      ${v('documentos') ? tarjeta('Cartas, radicados y aprobaciones', '<div id="pc-cartas" class="pa-scroll"></div>') : ''}
      ${tarjeta('Trámites', '<div id="pc-tramites" class="pa-scroll"></div>')}
      ${tarjeta('Cronograma de legalización', '<div id="pc-gantt-legal" class="pc-graf anim"></div>', { acc: png('legal') })}`,
    presupuesto: () => `${tarjeta('Estado del presupuesto', PRESU, { clase: 'pc-6', ley: LEY_BARRAS, acc: png('barras') })}
      ${tarjeta('Pagos', '<div id="pc-pagos"></div>', { clase: 'pc-6' })}${tarjeta('Materiales de obra', '<div id="pc-mat" class="pc-mat"></div>')}`,
    avances: () => tarjeta('Avances y registro fotográfico', '<div id="pc-avances"></div>', { acc: ALBUM }),
    solar: () => `<div class="so-pc">${solares().length > 1 ? `<div class="pc-seg">${solares().map((x) => `<button type="button" data-solar="${PY.esc(x.id)}" aria-pressed="${x.id === solarDe().id}">${PY.esc(x.nombre)}</button>`).join('')}</div>` : ''}<p>${PY.esc(solarDe().nombre)}, versión ${PY.esc(solarDe().version)}, publicado el ${PY.fLarga(solarDe().fecha)}</p><button type="button" class="pc-mini" data-solar-excel>Descargar Excel</button></div>
      <div class="pc-kpis so-kpis" data-so="kpis"></div>
      ${tarjeta('Consumo y generación por mes', '<div data-so="mensual"></div><details><summary>Ver la tabla mes a mes</summary><div class="pa-scroll" data-so="tablaMeses"></div></details>', { ley: SOLV.LEY.mes })}
      ${tarjeta('Sistema propuesto', '<div data-so="sistema"></div>')}
      ${tarjeta('Día promedio', '<div data-so="diaria"></div>', { clase: 'pc-6', ley: SOLV.LEY.dia })}
      ${tarjeta('Generación año a año', '<div data-so="anual"></div>', { clase: 'pc-6' })}
      ${tarjeta('Balance de energía', '<div data-so="balance"></div><details><summary>Ver la tabla año a año</summary><div class="pa-scroll" data-so="tablaAnios"></div></details><p class="so-gris" style="font-size:12px;margin:6px 0 0">Valores estimados con la radiación promedio de varios años. La producción real cambia con el clima, las sombras y el mantenimiento.</p>')}`,
    documentos: () => tarjeta('Documentos del proyecto', '<div id="pc-docs"></div>'),
    mensajes: () => tarjeta('Mensajes con DISMELEC', '<div class="py-chat" id="pc-chat"></div><form class="py-escribir" id="pc-form"><textarea id="pc-texto" maxlength="2000" placeholder="Escribe tu mensaje" aria-label="Mensaje"></textarea><button class="btn btn-primary btn-sm">Enviar</button></form><p class="py-error" id="pc-msj-error"></p>', { clase: 'pc-chat-card' }),
    informes: (v) => tarjeta('Descargar informes y gráficas', `<ul class="pc-docs">${[
      ['Informe completo', 'Todo lo que ves en el portal, con gráficas y fotos', 'PDF', 'data-informe="pdf"'],
      ['Datos del proyecto', 'La misma información en hojas de cálculo', 'Excel', 'data-informe="excel"'],
      v('avances') && ['Álbum de fotos', 'Todas las fotos con su fecha y descripción', 'PDF', 'data-informe="album"'],
      ['Gráfica del cronograma', 'Etapas con fechas y avance', 'Imagen', 'data-png="gantt"'],
      hayLegal() && ['Gráfica de legalización', 'Trámites con fechas y avance', 'Imagen', 'data-png="legal"'],
      ['Gráfica de avance', 'Planeado y real en el tiempo', 'Imagen', 'data-png="curva"'],
      v('presupuesto') && ['Gráfica del presupuesto', 'Ejecutado y presupuestado por rubro', 'Imagen', 'data-png="barras"'],
    ].filter(Boolean).map(([t, s, f, a]) => `<li><div><strong>${t}</strong><small>${s}</small></div><button type="button" class="pc-mini" ${a}>${BAJAR}${f}</button></li>`).join('')}</ul>`),
  };

  // ---- dimensionamiento solar: se calcula aquí con los datos publicados
  let solarId = '', solarFirma = '', solarR = null;
  const solarDe = () => solares().find((x) => x.id === solarId) || solares()[0];
  function pintarSolar() {
    if (pagina !== 'solar') return;
    solarR = SOL.calcular(JSON.parse(solarDe().datos));
    SOLV.pintar(cuerpo, solarR);
  }
  cuerpo.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-solar],[data-solar-excel]');
    if (!b) return;
    if (b.dataset.solar) { solarId = b.dataset.solar; pintar(true); return; }
    b.disabled = true;
    try { await PY.libreria('assets/js/solar-archivos.js'); const x = solarDe(); await SOLX.excel(solarR, { titulo: actual().nombre, cliente: (actual().datos || {}).cliente || '', escenario: x.nombre, version: x.version }); } catch (e) { alert(e.message || 'No se pudo generar el Excel.'); }
    b.disabled = false;
  });

  function pintar(nuevo) {
    const p = actual(), fs = JSON.stringify(p.solar || []);
    if (fs !== solarFirma) { solarFirma = fs; nuevo = true; }
    if (!nuevo && JSON.stringify(p.mostrar || {}) !== firmaMostrar) { d = {}; escuchar(); nuevo = true; }
    if (!paginas().some((x) => x[0] === pagina)) { pagina = 'resumen'; nuevo = true; }
    if (hayLegal() !== !!document.querySelector('#pc-menu [data-ir=legal]')) nuevo = true;
    if (pagina === 'tiempo' && hayAct() !== !!$('pc-act')) nuevo = true;
    if (!nuevo) { pintarCabecera(); pintarDatos(); return; }
    cuerpo.innerHTML = `
      ${yo.rol === 'admin' ? `<div class="pc-aviso"><span>Vista previa: así ve este proyecto el cliente.${p.publicado ? '' : ' <b>Todavía no está publicado.</b>'}</span><a href="admin.html">Volver al panel</a></div>`
        : config.bienvenida && pagina === 'resumen' ? `<div class="pc-aviso"><span>${PY.esc(config.bienvenida)}</span></div>` : ''}
      <div class="pc-cab" id="pc-cab"></div>${CUERPOS[pagina]((s) => PY.ve(p, s))}`;
    pintarMenu(); pintarCabecera(); pintarDatos(); pintarMensajes();
    const f = $('pc-form');
    if (f) {
      f.addEventListener('submit', enviar);
      STK.conectar(f, (txt) => PY.enviarMensaje(pid, txt, yo));
      $('pc-texto').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); f.requestSubmit(); } });
    }
    marcarLeido();
    const animados = [...cuerpo.querySelectorAll('.anim')];
    setTimeout(() => animados.forEach((x) => x.classList.remove('anim')), 3500);
  }
  function pintarDatos() { pintarKpis(); pintarRuta(); pintarCurva(); pintarPresupuesto(); pintarAvances(); pintarDocs(); pintarFicha(); pintarSolar(); }

  function pintarMenu() {
    const varios = proyectos.length > 1;
    const otros = varios && pid && proyectos.some((p) => p.id !== pid && buzones[p.id] && PY.sinLeerCliente(buzones[p.id]));
    const inicio = varios ? `<button type="button" data-inicio${pid ? '' : ' aria-current="page"'}>${ico('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2M3 12h18"/>')}<span>Mis proyectos</span>${otros ? '<b class="pc-nuevo">Nuevo</b>' : ''}</button>${pid ? '<hr>' : ''}` : '';
    pintarFlota();
    if (!pid) { $('pc-menu').innerHTML = inicio; return; }
    const nuevoMsj = pagina !== 'mensajes' && d.buzon && PY.sinLeerCliente(d.buzon);
    $('pc-menu').innerHTML = inicio + paginas().map(([k, t, i]) => `<button type="button" data-ir="${k}"${k === pagina ? ' aria-current="page"' : ''}>${ico(i)}<span>${t}</span>${k === 'mensajes' && nuevoMsj ? '<b class="pc-nuevo">Nuevo</b>' : ''}</button>`).join('');
  }

  function pintarCabecera() {
    const p = actual(), e = ESTADOS[p.estado] || ESTADOS.ejecucion, x = p.datos || {};
    const sub = [x.contrato, x.cliente, x.municipio, x.potencia, x.tension].filter(Boolean).map(PY.esc).join(' · ');
    $('pc-cab').innerHTML = `<div><h1>${PY.esc(p.nombre)} <span class="py-chip ${e[0]}">${e[1]} (${PY.pct(PY.avanceReal(p))})</span></h1>${sub ? `<p>${sub}</p>` : ''}</div>
      ${pagina === 'informes' ? '' : `<div class="pc-cab-btn"><button type="button" class="pc-mini" data-informe="pdf">${BAJAR}Informe completo (PDF)</button><button type="button" class="pc-mini" data-informe="excel">${BAJAR}Excel</button></div>`}`;
  }

  // ---- tarjetas del resumen, cada una con su minigráfica
  function pintarKpis() {
    if (!$('pc-kpis')) return;
    const p = actual(), r = PY.resumen(p), C = PY.colores(), k = [], W = 240, H = 28;
    const mini = (s) => `<svg class="pc-mg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${s}</svg>`;
    const barra = (pct, rojo) => `<div class="pc-barra g"><i style="width:${Math.max(0, Math.min(100, pct))}%${rojo ? ';background:#c0392b' : ''}"></i></div>`;
    const hab = p.jornada === 'cal' ? '' : ' hábiles';
    // 1) Tiempo de construcción: fechas, días y avance de la etapa "Construcción" del cronograma
    const ec = (p.etapas || []).find((e) => /construcc/i.test(String(e.nombre || '')));
    const T = '<span>Tiempo de construcción</span>';
    if (ec) {
      const st = PY.estadoEtapa(ec, r.hoy), av = Math.max(0, Math.min(100, PY.num(ec.avance)));
      const ci = PY.esIso(ec.inicio) ? ec.inicio : '', cf = PY.esIso(ec.fin) ? ec.fin : '';
      const total = (ci && cf ? PY.dias(ci, cf, p.jornada) : 0) || Math.max(0, Math.round(PY.num(ec.dias)));
      const van = ci && r.hoy >= ci ? Math.min(total || Infinity, PY.dias(ci, cf && r.hoy > cf ? cf : r.hoy, p.jornada)) : 0;
      const fechas = ci ? (cf ? `Del ${PY.fLarga(ci)} al ${PY.fLarga(cf)}` : `Desde el ${PY.fLarga(ci)}`) : 'Fechas por definir';
      const dur = total ? `Duración: ${PY.plural(total, 'día')}${hab}` : '';
      let fuerte;
      if (av >= 100) fuerte = 'Terminada';
      else if (av > 0 || (ci && r.hoy >= ci)) fuerte = total ? `Día ${van} de ${total}` : `${PY.plural(van, 'día')}${hab}`;
      else fuerte = 'Por iniciar';
      k.push(`<div class="pc-kpi">${T}<strong>${fuerte}</strong><small>${fechas}</small>${barra(av)}<small>Avance ${PY.pct(av, 1)} · ${st.t}${dur ? ` · ${dur}` : ''}</small></div>`);
    } else k.push(`<div class="pc-kpi">${T}<strong>Por definir</strong><small>La etapa de construcción aún no está programada</small></div>`);
    // 2) Materiales de obra: lo que ya llegó a la obra según las órdenes de compra
    if (PY.ve(p, 'presupuesto')) {
      const g = d.compras;
      if (g && (g.comprometido || g.recibido)) {
        const pct = g.comprometido ? (100 * g.recibido) / g.comprometido : 0;
        k.push(`<div class="pc-kpi"><span>Materiales de obra</span><strong title="${PY.plata(g.recibido)}">${PY.plata(g.recibido)}</strong><small>Material recibido en obra</small>${barra(pct)}<small>Comprometido en ${(g.ordenes || 0) === 1 ? '1 orden' : `${g.ordenes || 0} órdenes`}: <b>${PY.plata(g.comprometido)}</b></small></div>`);
      } else {
        const lc = ((d.presupuesto || {}).compras) || [], tc = lc.reduce((s2, x) => s2 + Math.round(PY.num(x.c) * PY.num(x.v)), 0);
        k.push(tc ? `<div class="pc-kpi"><span>Materiales de obra</span><strong title="${PY.plata(tc)}">${PY.plata(tc)}</strong><small>Total comprado · ${lc.length} ${lc.length === 1 ? 'ítem' : 'ítems'}</small></div>`
          : `<div class="pc-kpi"><span>Materiales de obra</span><strong>${PY.plata(0)}</strong><small>Aún no hay compras de material registradas</small></div>`);
      }
    }
    // 3) Avance físico en obra y lo que falta para terminar
    const falta = Math.max(0, 100 - r.real);
    k.push(`<div class="pc-kpi"><span>Avance físico en obra</span><strong>${PY.pct(r.real, 1)}</strong>${barra(r.real)}<small class="${falta ? '' : 'ok'}">${falta ? `Falta ${PY.pct(falta, 1)} para terminar` : 'Obra terminada'}</small></div>`);
    $('pc-kpis').innerHTML = k.join('');
  }

  const ancho = (el) => Math.max(230, Math.floor(el.clientWidth));

  function pintarRuta() {
    const p = actual(), l = PY.legal(p);
    pintarPista(p, 'pc-ruta', 'pc-detalle', 'pc-gantt', sel);
    pintarPista(l, 'pc-legal', 'pc-legal-detalle', 'pc-gantt-legal', selLegal);
    pintarAct();
    const t = $('pc-tramites'), docs = PY.ve(p, 'documentos');
    if (t) t.innerHTML = `<table class="pc-tabla"><thead><tr><th>Trámite</th><th>Radicado</th><th>Inicio</th><th>Fin estimado</th><th>Estado</th><th>Nota</th>${docs ? '<th>Documentos</th>' : ''}<th class="n">Avance</th></tr></thead><tbody>${l.etapas.map((e) => { const st = PY.estadoEtapa(e, PY.hoy()); return `<tr><td>${PY.esc(e.nombre)}</td><td>${PY.esc(e.radicado || '--')}</td><td>${PY.fechaDe(e, 'inicio')}</td><td>${PY.fechaDe(e, 'fin')}</td><td><span class="py-chip ${st.k}">${st.t}</span></td><td>${PY.esc(e.nota)}</td>${docs ? `<td><span class="pc-pdfs" data-tdocs="${PY.esc(e.id)}"></span></td>` : ''}<td class="n">${PY.pct(e.avance)}</td></tr>`; }).join('')}</tbody></table>`;
    pintarAdjuntos();
  }
  // PDF de cada trámite (tabla y detalle). Aparte, para no reiniciar la
  // animación del recorrido cuando llegan los documentos.
  function pintarAdjuntos() {
    document.querySelectorAll('#pc-cuerpo [data-tdocs]').forEach((el) => {
      el.innerHTML = (d.documentos || []).filter((x) => PY.esCarta(x) && x.partes && x.tramite === el.dataset.tdocs)
        .map((x) => `<button type="button" class="pc-mini" data-doc="${PY.esc(x.id)}" title="${PY.esc(x.nombre)}">${BAJAR}<span>${PY.esc(x.nombre)}</span></button>`).join('');
    });
  }
  // Cronograma detallado (proyectos-actividades.js): sigue a la etapa elegida
  // en el recorrido si tiene actividades; si no, a la etapa en curso.
  const hayAct = () => PY.etapasDe(actual()).some((e) => PACT.lista(e).length);
  function pintarAct() {
    const el = $('pc-act');
    if (!el) return;
    const p = actual(), es = PY.etapasDe(p), con = es.map((e, i) => i).filter((i) => PACT.lista(es[i]).length);
    if (!con.length) { el.innerHTML = ''; return; }
    const r = PY.resumen(p), i = con.includes(sel) ? sel : con.includes(r.actual) ? r.actual : con[0], l = PACT.lista(es[i]);
    const sc = el.querySelector('.gx-sc'), x = sc && el.dataset.et === String(i) ? sc.scrollLeft : null;
    el.dataset.et = i;
    el.innerHTML = `<div class="pc-act-cab">${con.length > 1 ? `<label class="pa-lab">Etapa<select data-act-et>${con.map((k) => `<option value="${k}"${k === i ? ' selected' : ''}>${PY.esc(es[k].nombre)}</option>`).join('')}</select></label>` : `<strong>${PY.esc(es[i].nombre)}</strong>`}
      <div class="pc-seg"><button type="button" data-act-zoom="dia" aria-pressed="${actZoom === 'dia'}">Días</button><button type="button" data-act-zoom="semana" aria-pressed="${actZoom === 'semana'}">Semanas</button></div></div>
      ${PACT.kpis(l, p.jornada)}${PACT.gantt(l, p.jornada, { zoom: actZoom, ancho: el.clientWidth })}`;
    const s2 = el.querySelector('.gx-sc');
    if (s2) { if (x != null) s2.scrollLeft = x; else PACT.aHoy(s2); }
  }
  cuerpo.addEventListener('change', (ev) => { if ('actEt' in ev.target.dataset) { sel = +ev.target.value; pintarRuta(); } });
  cuerpo.addEventListener('click', (ev) => { const b = ev.target.closest('[data-act-zoom]'); if (b) { actZoom = b.dataset.actZoom; pintarAct(); } });
  // Una línea de tiempo: recorrido, detalle de la etapa elegida y gantt.
  function pintarPista(p, idRuta, idDetalle, idGantt, elegida) {
    const el = $(idRuta), es = PY.etapasDe(p), g = $(idGantt), det = $(idDetalle);
    if (g) g.innerHTML = PY.gantt(p, ancho(g), PY.colores()) || '<p class="py-vacio">Las etapas todavía no tienen fechas.</p>';
    if (!el) return;
    if (!es.length) { el.innerHTML = '<p class="py-vacio">El cronograma todavía no está cargado.</p>'; det.innerHTML = ''; return; }
    const i = elegida >= 0 && elegida < es.length ? elegida : PY.resumen(p).actual, e = es[i];
    el.innerHTML = PY.recorrido(p, i);
    if (!e) { det.innerHTML = ''; return; }
    const st = PY.estadoEtapa(e, PY.hoy()), n = PY.diasEtapa(e, p.jornada), esLegal = idRuta === 'pc-legal';
    const tareas = PACT.lista(e).length ? [] : String(e.tareas || '').split(';').map((x) => x.trim()).filter(Boolean), ca = PACT.lista(e).length ? PACT.cifras(PACT.lista(e), p.jornada) : null;
    det.innerHTML = `<div class="pc-detalle"><strong>${PY.esc(e.nombre)}</strong><span class="py-chip ${st.k}">${st.t} · ${PY.pct(e.avance)}</span>
      ${PY.esIso(e.inicio) ? `<span>${PY.esIso(e.fin) ? `${PY.fLarga(e.inicio)} a ${PY.fLarga(e.fin)}` : `Desde ${PY.fLarga(e.inicio)}`}</span>` : PY.porDefinir(e) ? `<span>Fecha por definir${esLegal ? ' según el avance de la construcción' : ''}</span>` : ''}${n ? `<span>Tiempo estimado: <b>${PY.plural(n, 'día')}${p.jornada === 'cal' ? '' : n === 1 ? ' hábil' : ' hábiles'}</b></span>` : ''}
      ${e.radicado ? `<span>Radicado: <b>${PY.esc(e.radicado)}</b></span>` : ''}${e.responsable ? `<span>Responsable: ${PY.esc(e.responsable)}</span>` : ''}${ca ? `<span>${ca.n} ${ca.n === 1 ? 'actividad' : 'actividades'}: <b>${ca.ok} terminadas</b>${ca.curso ? `, ${ca.curso} en curso` : ''}${ca.tarde ? `, ${ca.tarde} atrasadas` : ''}</span>` : ''}${tareas.length ? `<span class="pc-tareas">${tareas.map((x) => `<em>${PY.esc(x)}</em>`).join('')}</span>` : ''}${e.nota ? `<p title="${PY.esc(e.nota)}">${PY.esc(e.nota)}</p>` : ''}${esLegal ? `<span class="pc-pdfs" data-tdocs="${PY.esc(e.id)}"></span>` : ''}</div>`;
  }
  function pintarCurva() {
    const el = $('pc-curva');
    if (el) el.innerHTML = PY.curva(actual(), ancho(el), pagina === 'tiempo' ? Math.max(230, 28 + 28 * PY.etapasDe(actual()).length) : 230, PY.colores()) || '<p class="py-vacio">La curva aparece cuando las etapas tengan fechas.</p>';
  }
  function pintarPresupuesto() {
    const el = $('pc-presu'), b = PY.presupuesto(d.presupuesto);
    if (el) {
      const C = PY.colores(), R = 46, L = 2 * Math.PI * R, pasa = b.ejec > b.valor;
      $('pc-dona').innerHTML = b.valor ? `<svg viewBox="0 0 120 120" width="132" height="132" role="img" aria-label="${PY.pct(b.pct)} del presupuesto ejecutado"><circle cx="60" cy="60" r="${R}" fill="none" stroke="${C.pista}" stroke-width="13"/><circle cx="60" cy="60" r="${R}" fill="none" stroke="${pasa ? C.tarde : C.azul}" stroke-width="13" stroke-dasharray="${L * Math.min(1, b.pct / 100)} ${L}" transform="rotate(-90 60 60)"/><text x="60" y="62" text-anchor="middle" font-size="21" font-weight="700" font-family="Poppins,Inter,sans-serif" fill="${C.tinta}">${PY.pct(b.pct)}</text><text x="60" y="77" text-anchor="middle" font-size="10" fill="${C.suave}">ejecutado</text></svg>` : '';
      el.innerHTML = PY.barras(d.presupuesto, ancho(el), C) || '<p class="py-vacio">El presupuesto todavía no está cargado.</p>';
    }
    const saldos = `<dl class="pc-tot"><div><dt>Pagado</dt><dd>${PY.plata(b.pagado)}</dd></div><div><dt>Saldo por pagar</dt><dd>${PY.plata(b.saldo)}</dd></div></dl>`;
    const fila = (n, v, e, f) => `<tr${f ? ' class="t"' : ''}><td>${PY.esc(n)}</td><td class="n">${PY.plata(v)}</td><td class="n">${PY.plata(e)}</td><td class="n">${PY.plata(v - e)}</td><td class="n">${v ? PY.pct(100 * e / v, 1) : '--'}</td></tr>`;
    if ($('pc-totales')) $('pc-totales').innerHTML = b.pagos.length ? saldos : '';
    if ($('pc-rubros')) $('pc-rubros').innerHTML = b.rubros.length ? `<table class="pc-tabla"><thead><tr><th>Rubro</th><th class="n">Presupuestado</th><th class="n">Ejecutado</th><th class="n">Disponible</th><th class="n">% ejecutado</th></tr></thead><tbody>${b.rubros.map((r) => fila(r.nombre, PY.num(r.valor), PY.num(r.ejecutado))).join('')}${fila('Total', b.valor, b.ejec, true)}</tbody></table>` : '<p class="py-vacio">Sin rubros.</p>';
    if ($('pc-mat-res')) { const pq = d.presupuesto || {}; if ((pq.compras || []).length) resumenCompras($('pc-mat-res'), pq.compras); else pintarMateriales($('pc-mat-res'), pq.mat); }
    if ($('pc-mat')) { const pq = d.presupuesto || {}; if ((pq.compras || []).length) pintarCompras($('pc-mat'), pq.compras); else pintarMateriales($('pc-mat'), pq.mat); }
    if ($('pc-pagos')) $('pc-pagos').innerHTML = b.pagos.length ? `${saldos}<table class="pc-tabla"><thead><tr><th>Concepto</th><th>Fecha</th><th>Estado</th><th class="n">Valor</th></tr></thead><tbody>${[...b.pagos].sort((m, n) => String(m.fecha).localeCompare(String(n.fecha))).map((g) => `<tr><td>${PY.esc(g.concepto)}</td><td>${PY.fLarga(g.fecha)}</td><td><span class="py-chip ${g.estado === 'pagado' ? 'ok' : ''}">${g.estado === 'pagado' ? 'Pagado' : 'Pendiente'}</span></td><td class="n">${PY.plata(g.valor)}</td></tr>`).join('')}</tbody></table>` : '<p class="py-vacio">Todavía no hay pagos registrados.</p>';
  }
  // Torta de los materiales de más valor (el resto va en "Otros"). Colores fijos por
  // posición; cada porción tiene su nombre y % en la lista, no solo el color.
  const MAT_CLARO = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'], MAT_OSCURO = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'];
  // Tablero de compras realizadas: totales por tipo, filtro, torta y detalle
  const cmp = { t: '', q: '', k: '' };
  function dona(partes, tot, etiqueta) {
    const C = PY.colores(), R = 54, L = 2 * Math.PI * R; let ac = 0;
    const arcos = partes.map((x) => { const f = tot ? x.v / tot : 0, largo = Math.max(0, L * f - (partes.length > 1 ? 1.5 : 0)); const s = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${x.col}" stroke-width="20" stroke-dasharray="${largo} ${L}" stroke-dashoffset="${-ac}" transform="rotate(-90 70 70)"><title>${PY.esc(x.n)}: ${PY.plata(x.v)} (${PY.pct(100 * f, 1)})</title></circle>`; ac += L * f; return s; }).join('');
    return `<svg viewBox="0 0 140 140" width="240" height="240" role="img" aria-label="${PY.esc(etiqueta)}: ${PY.plata(tot)}">${arcos}<text x="70" y="64" text-anchor="middle" font-size="8.5" fill="${C.suave}">${PY.esc(etiqueta)}</text><text x="70" y="80" text-anchor="middle" font-size="13" font-weight="700" font-family="Poppins,Inter,sans-serif" fill="${C.tinta}">${PY.plataM(tot)}</text></svg>`;
  }
  // Tablero de compras: cifras en una franja, filtros desplegables (tipo y categoría) y buscador,
  // torta con lo filtrado y el detalle.
  function pintarCompras(el, l) {
    const osc = document.documentElement.dataset.theme === 'dark', pal = osc ? MAT_OSCURO : MAT_CLARO, gris = osc ? '#6f7a86' : '#9aa5b1';
    const TT = { electrico: 'Eléctrico', civil: 'Civil' }, COLT = { electrico: pal[0], civil: pal[1] }, E = PY.esc;
    const tot = (x) => Math.round(PY.num(x.c) * PY.num(x.v)), suma = (a) => a.reduce((s, x) => s + tot(x), 0);
    const sin = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const cats = [...new Set(l.map((x) => x.k || '').filter(Boolean))].sort((a, z) => a.localeCompare(z, 'es')), sinCat = l.some((x) => !x.k);
    if (cmp.k && cmp.k !== '~' && !cats.includes(cmp.k)) cmp.k = '';
    const enCat = (x, k = cmp.k) => !k || (k === '~' ? !x.k : x.k === k), enTipo = (x, t = cmp.t) => !t || x.t === t;
    const sel = l.filter((x) => enTipo(x) && enCat(x)), b = sin(cmp.q), det = sel.filter((x) => !b || sin(`${x.i} ${x.n} ${x.k || ''}`).includes(b));
    const todo = suma(l), porT = { electrico: suma(l.filter((x) => x.t === 'electrico')), civil: suma(l.filter((x) => x.t === 'civil')) }, totSel = suma(sel);
    let partes;
    if (!cmp.t && !cmp.k) partes = Object.keys(TT).filter((k) => porT[k]).map((k) => ({ n: TT[k], v: porT[k], col: COLT[k] }));
    else { const g = [...sel].sort((x, y) => tot(y) - tot(x)), r = g.slice(7).reduce((s, x) => s + tot(x), 0); partes = [...g.slice(0, 7).map((x, i) => ({ n: x.n, v: tot(x), col: pal[i % pal.length] })), ...(r ? [{ n: `Otros (${g.length - 7})`, v: r, col: gris }] : [])]; }
    const nomFiltro = [cmp.t ? TT[cmp.t] : '', cmp.k ? (cmp.k === '~' ? 'Sin categoría' : cmp.k) : ''].filter(Boolean).join(' · ');
    const op = (v, t, actual) => `<option value="${E(v)}"${v === actual ? ' selected' : ''}>${E(t)}</option>`;
    el.className = 'pc-cmp';
    el.innerHTML = `<div class="pc-cmp-barra">
        <dl class="pc-cmp-cifras"><div><dt>Total comprado</dt><dd>${PY.plata(todo)}</dd><small>${l.length} ${l.length === 1 ? 'ítem' : 'ítems'}</small></div>
        ${Object.keys(TT).map((k) => `<div><dt><i style="background:${COLT[k]}"></i>${TT[k]}</dt><dd>${PY.plata(porT[k])}</dd><small>${todo ? PY.pct(100 * porT[k] / todo, 1) : '--'}</small></div>`).join('')}
        ${cmp.t || cmp.k ? `<div class="sel"><dt>Filtrado</dt><dd>${PY.plata(totSel)}</dd><small>${sel.length} ${sel.length === 1 ? 'ítem' : 'ítems'}</small></div>` : ''}</dl>
        <div class="pc-cmp-filtros">
          <label>Tipo<select data-cmp-sel="t">${op('', 'Todos', cmp.t)}${Object.keys(TT).map((k) => op(k, `${TT[k]} (${PY.plataM(suma(l.filter((x) => x.t === k && enCat(x))))})`, cmp.t)).join('')}</select></label>
          ${cats.length ? `<label>Categoría<select data-cmp-sel="k">${op('', 'Todas', cmp.k)}${cats.map((c) => op(c, `${c} (${PY.plataM(suma(l.filter((x) => x.k === c && enTipo(x))))})`, cmp.k)).join('')}${sinCat ? op('~', `Sin categoría (${PY.plataM(suma(l.filter((x) => !x.k && enTipo(x))))})`, cmp.k) : ''}</select></label>` : ''}
          <label>Buscar<input type="search" placeholder="Nombre o ítem" value="${E(cmp.q)}" data-cmp-q></label>
          ${cmp.t || cmp.k || cmp.q ? '<button type="button" class="pc-mini" data-cmp-limpiar>Quitar filtros</button>' : ''}
        </div></div>
      <div class="pc-cmp-graf">${partes.length ? `<div class="pc-mat-dona">${dona(partes, totSel, (nomFiltro || 'Total').slice(0, 22))}</div>` : '<p class="py-vacio">Sin compras con estos filtros.</p>'}
      <table class="pc-tabla"><thead><tr><th>${cmp.t || cmp.k ? 'Lo de más valor' : 'Tipo'}</th><th class="n">Valor</th><th class="n">%</th></tr></thead><tbody>${partes.map((x) => `<tr><td><i class="pc-mat-c" style="background:${x.col}"></i>${E(x.n)}</td><td class="n">${PY.plata(x.v)}</td><td class="n">${PY.pct(totSel ? 100 * x.v / totSel : 0, 1)}</td></tr>`).join('')}<tr class="t"><td>Total${nomFiltro ? ` · ${E(nomFiltro)}` : ''}</td><td class="n">${PY.plata(totSel)}</td><td class="n">100 %</td></tr></tbody></table></div>
      <div class="pc-cmp-det pa-scroll"><table class="pc-tabla"><thead><tr><th>Item</th><th>Nombre</th><th class="n">Cantidad</th><th class="n">Valor con IVA</th><th class="n">Total</th><th>Tipo</th>${cats.length ? '<th>Categoría</th>' : ''}</tr></thead><tbody>${det.map((x) => `<tr><td>${E(x.i)}</td><td>${E(x.n)}</td><td class="n">${PY.num(x.c).toLocaleString('es-CO', { maximumFractionDigits: 2 })}</td><td class="n">${PY.plata(x.v)}</td><td class="n">${PY.plata(tot(x))}</td><td><i class="pc-mat-c" style="background:${COLT[x.t]}"></i>${TT[x.t]}</td>${cats.length ? `<td>${E(x.k || '—')}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${cats.length ? 7 : 6}" class="py-vacio">Nada coincide con la búsqueda.</td></tr>`}
      <tr class="t"><td></td><td>Total${b || nomFiltro ? ' de lo filtrado' : ''}</td><td></td><td></td><td class="n">${PY.plata(suma(det))}</td><td></td>${cats.length ? '<td></td>' : ''}</tr></tbody></table></div>`;
    if (!el.dataset.oye) {
      el.dataset.oye = '1';
      const otra = () => pintarCompras(el, ((d.presupuesto || {}).compras) || []);
      el.addEventListener('change', (ev) => { const s2 = ev.target.closest('[data-cmp-sel]'); if (s2) { cmp[s2.dataset.cmpSel] = s2.value; otra(); } });
      el.addEventListener('click', (ev) => { if (ev.target.closest('[data-cmp-limpiar]')) { cmp.t = ''; cmp.k = ''; cmp.q = ''; otra(); } });
      el.addEventListener('input', (ev) => { if (ev.target.matches('[data-cmp-q]')) { cmp.q = ev.target.value; const pos = ev.target.selectionStart; otra(); const i2 = el.querySelector('[data-cmp-q]'); i2.focus(); i2.setSelectionRange(pos, pos); } });
    }
  }
  // Versión corta para el resumen general: torta por categoría (o por tipo si no hay categorías).
  function resumenCompras(el, l) {
    const osc = document.documentElement.dataset.theme === 'dark', pal = osc ? MAT_OSCURO : MAT_CLARO, gris = osc ? '#6f7a86' : '#9aa5b1';
    const tot = (x) => Math.round(PY.num(x.c) * PY.num(x.v)), todo = l.reduce((s2, x) => s2 + tot(x), 0), E = PY.esc;
    const hayCat = l.some((x) => x.k), g = new Map();
    l.forEach((x) => { const n = hayCat ? (x.k || 'Sin categoría') : (x.t === 'civil' ? 'Civil' : 'Eléctrico'); g.set(n, (g.get(n) || 0) + tot(x)); });
    const o = [...g].map(([n, v]) => ({ n, v })).sort((a, z) => z.v - a.v), resto = o.slice(6).reduce((s2, x) => s2 + x.v, 0);
    const partes = [...o.slice(0, 6).map((x, i) => ({ ...x, col: x.n === 'Sin categoría' ? gris : pal[i % pal.length] })), ...(resto ? [{ n: `Otras (${o.length - 6})`, v: resto, col: gris }] : [])];
    el.className = 'pc-mat pc-mat-res';
    el.innerHTML = `<div class="pc-mat-dona">${dona(partes, todo, 'Total comprado')}</div>
      <table class="pc-tabla"><thead><tr><th>${hayCat ? 'Categoría' : 'Tipo'}</th><th class="n">Valor</th><th class="n">%</th></tr></thead><tbody>${partes.map((x) => `<tr><td><i class="pc-mat-c" style="background:${x.col}"></i>${E(x.n)}</td><td class="n">${PY.plata(x.v)}</td><td class="n">${PY.pct(todo ? 100 * x.v / todo : 0, 1)}</td></tr>`).join('')}
      <tr class="t"><td>Total · ${l.length} ${l.length === 1 ? 'ítem' : 'ítems'}</td><td class="n">${PY.plata(todo)}</td><td class="n">100 %</td></tr></tbody></table>`;
  }
  function pintarMateriales(el, m) {
    if (!m || !m.total) { el.innerHTML = '<p class="py-vacio">Todavía no hay materiales registrados.</p>'; return; }
    const C = PY.colores(), osc = document.documentElement.dataset.theme === 'dark', pal = osc ? MAT_OSCURO : MAT_CLARO, gris = osc ? '#6f7a86' : '#9aa5b1';
    const R = 52, L = 2 * Math.PI * R, partes = m.partes || [];
    let ac = 0;
    const arcos = partes.map((x, i) => {
      const f = x.v / m.total, col = x.otros ? gris : pal[i % pal.length], largo = Math.max(0, L * f - (partes.length > 1 ? 2 : 0));
      const s = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${col}" stroke-width="22" stroke-dasharray="${largo} ${L}" stroke-dashoffset="${-ac}" transform="rotate(-90 70 70)"><title>${PY.esc(x.n)}: ${PY.plata(x.v)} (${PY.pct(100 * f, 1)})</title></circle>`;
      ac += L * f; x.col = col; return s;
    }).join('');
    el.innerHTML = `<div class="pc-mat-dona"><svg viewBox="0 0 140 140" width="170" height="170" role="img" aria-label="Materiales de obra: ${PY.plata(m.total)}">${arcos}<text x="70" y="66" text-anchor="middle" font-size="10" fill="${C.suave}">Total</text><text x="70" y="82" text-anchor="middle" font-size="13" font-weight="700" font-family="Poppins,Inter,sans-serif" fill="${C.tinta}">${PY.plataM(m.total)}</text></svg></div>
      <table class="pc-tabla"><thead><tr><th>Material</th><th class="n">Valor</th><th class="n">%</th></tr></thead><tbody>${partes.map((x) => `<tr><td><i class="pc-mat-c" style="background:${x.col}"></i>${PY.esc(x.n)}</td><td class="n">${PY.plata(x.v)}</td><td class="n">${PY.pct(100 * x.v / m.total, 1)}</td></tr>`).join('')}
      <tr class="t"><td>Total</td><td class="n">${PY.plata(m.total)}</td><td class="n">100 %</td></tr></tbody></table>`;
  }
  function pintarAvances() {
    const g = $('pc-galeria'), el = $('pc-avances'), es = PY.todas(actual()), cargando = '<p class="py-vacio">Cargando…</p>';
    if (g) {
      const f = (d.avances || []).flatMap((a) => (a.fotos || []).map((x, i) => ({ a, x, i }))).slice(0, 4), u = (d.avances || [])[0];
      g.innerHTML = d.avances === undefined ? cargando : `${f.length ? `<div class="pc-gal">${f.map(({ a, x, i }) => `<button type="button" data-foto="${PY.esc(a.id)}|${i}"><img src="${PY.fotoSegura(x.mini)}" alt=""><strong>${PY.esc(x.pie || a.titulo)}</strong><small>${PY.fLarga(a.fecha)}</small></button>`).join('')}</div>` : ''}
        ${u ? `<div class="pc-ultimo"><strong>Último avance: ${PY.esc(u.titulo)}</strong> <small>${PY.fLarga(u.fecha)}</small>${u.texto ? `<p>${PY.esc(u.texto)}</p>` : ''}</div>` : '<p class="py-vacio">Todavía no hay avances publicados.</p>'}`;
    }
    if (!el) return;
    if (d.avances === undefined) { el.innerHTML = cargando; return; }
    el.innerHTML = (d.avances || []).map((a, i) => { // del más reciente al más antiguo, como en el álbum
      const e = es.find((x) => x.id === a.etapa);
      return `<article class="pc-av"><h3>${i + 1}. ${PY.esc(a.titulo)}</h3><time>${PY.fLarga(a.fecha)}${e ? ` · ${PY.esc(e.nombre)}` : ''}</time>${a.texto ? `<p>${PY.esc(a.texto)}</p>` : ''}
        ${(a.fotos || []).length ? `<div class="pc-gal g">${a.fotos.map((f, i) => `<button type="button" data-foto="${PY.esc(a.id)}|${i}"><img src="${PY.fotoSegura(f.mini)}" alt="${PY.esc(f.pie || a.titulo)}">${f.pie ? `<strong>${PY.esc(f.pie)}</strong>` : ''}</button>`).join('')}</div>` : ''}</article>`;
    }).join('') || '<p class="py-vacio">Todavía no hay avances publicados.</p>';
  }
  function pintarDocs() {
    const el = $('pc-docs'), ca = $('pc-cartas');
    pintarAdjuntos();
    if (ca) ca.innerHTML = d.documentos === undefined ? '<p class="py-vacio">Cargando…</p>' : PY.cartasHtml(actual(), d.documentos, (x) => (x.partes ? `<button type="button" class="pc-mini" data-doc="${PY.esc(x.id)}">${BAJAR}PDF</button>` : ''));
    if (!el) return;
    if (d.documentos === undefined) { el.innerHTML = '<p class="py-vacio">Cargando…</p>'; return; }
    const docs = (d.documentos || []).filter((x) => !PY.esCarta(x));
    el.innerHTML = docs.length ? `<ul class="pc-docs">${docs.map((x) => `<li><div><strong title="${PY.esc(x.nombre)}">${PY.esc(x.nombre)}</strong><small>${PY.esc(x.tipoDoc || 'Documento')} · ${PY.fLarga(x.fecha)}${x.tam ? ` · ${PY.tam(x.tam)}` : ''}</small></div>
      ${x.url ? `<a class="pc-mini" href="${PY.esc(PY.enlaceSeguro(x.url))}" target="_blank" rel="noopener noreferrer">Abrir</a>` : `<button type="button" class="pc-mini" data-doc="${PY.esc(x.id)}">${BAJAR}Descargar</button>`}</li>`).join('')}</ul>` : '<p class="py-vacio">Todavía no hay documentos.</p>';
  }
  function pintarMensajes() {
    [$('pc-chat'), $('pc-flota-chat')].forEach(pintarChatEn);
    pintarFlota();
  }
  function pintarChatEn(el) {
    if (!el) return;
    if (d.mensajes === undefined) { el.innerHTML = '<p class="py-vacio">Cargando…</p>'; return; }
    el.innerHTML = (d.mensajes || []).length ? PY.mensajesHtml(d.mensajes, yo.rol === 'admin', (m) => yo.rol === 'admin' || (m.autor === yo.uid && PY.ve(actual(), 'borrarMensajes'))) : '<p class="py-vacio">¿Una duda o comentario sobre tu proyecto? Escríbelo aquí y el equipo de DISMELEC lo recibe.</p>';
    el.scrollTop = el.scrollHeight;
  }
  function pintarFicha() {
    if (!$('pc-ficha')) return;
    const p = actual(), x = p.datos || {};
    const filas = PY.CAMPOS.filter(([k]) => x[k]).map(([k, t]) => `<div><dt>${t}</dt><dd>${PY.esc(x[k])}</dd></div>`).join('');
    $('pc-ficha').innerHTML = `<dl class="pc-ficha">${filas}${x.alcance ? `<div style="grid-column:1/-1"><dt>Alcance</dt><dd style="font-weight:400;white-space:pre-wrap">${PY.esc(x.alcance)}</dd></div>` : ''}</dl>`;
    $('pc-ficha-card').hidden = !filas && !x.alcance;
  }

  async function enviar(ev) {
    ev.preventDefault();
    const t = ev.target.querySelector('textarea'), texto = t.value.trim(), b = ev.target.querySelector('button:not([type=button])'), m = ev.target.parentNode.querySelector('.py-error');
    if (!texto) return;
    b.disabled = true; m.textContent = '';
    try { await PY.enviarMensaje(pid, texto, yo); t.value = ''; } catch (e) { m.textContent = 'No se pudo enviar el mensaje. Inténtalo de nuevo.'; }
    b.disabled = false;
  }

  async function borrarMsj(b) {
    if (!confirm('¿Borrar este mensaje? No se puede recuperar.')) return;
    const m = b.closest('section').querySelector('.py-error');
    m.textContent = '';
    try { await PY.borrarMensaje(pid, b.dataset.msjBorrar, d.buzon); } catch (e) { m.textContent = 'No se pudo borrar el mensaje.'; }
  }

  // ------------------------------------------------------------ chat flotante
  function flota(abrir) {
    $('pc-flota-caja').hidden = !abrir;
    $('pc-flota-btn').setAttribute('aria-expanded', abrir);
    if (!abrir) return;
    quitarAviso(); pintarMensajes(); marcarLeido();
    $('pc-flota-form').querySelector('textarea').focus();
  }
  function pintarFlota() {
    const hay = !!pid && !!actual() && PY.ve(actual(), 'mensajes');
    if (!hay || pagina === 'mensajes') $('pc-flota-caja').hidden = true;
    $('pc-flota').hidden = !hay || pagina === 'mensajes';
    const ms = (t) => (t && t.toMillis ? t.toMillis() : 0), nuevos = hay && yo.rol !== 'admin' && d.buzon && PY.sinLeerCliente(d.buzon) && !leyendo();
    const n = nuevos ? Math.max(1, (d.mensajes || []).filter((m) => m.rol === 'admin' && ms(m.fecha) > ms(d.buzon.cl)).length) : 0;
    $('pc-flota-n').hidden = !n;
    $('pc-flota-n').textContent = n;
    $('pc-flota-btn').classList.toggle('nuevo', n > 0);
    $('pc-flota-btn').setAttribute('aria-label', n ? `Abrir chat con DISMELEC: ${PY.plural(n, 'respuesta')} sin leer` : 'Abrir chat con DISMELEC');
    document.title = (n ? `(${n}) ` : '') + document.title.replace(/^\(\d+\) /, '');
  }
  function quitarAviso() { document.querySelectorAll('.pc-respuesta').forEach((x) => x.remove()); }
  function avisarRespuesta(m) {
    quitarAviso();
    const v = document.createElement('button');
    v.type = 'button';
    v.className = 'pc-respuesta';
    v.innerHTML = `<strong>DISMELEC te respondió</strong><span>${PY.esc(STK.resumen(m.texto))}</span>`;
    v.addEventListener('click', () => flota(true));
    $('pc-flota').appendChild(v);
    setTimeout(() => v.remove(), 15000);
  }
  $('pc-flota-btn').addEventListener('click', () => flota($('pc-flota-caja').hidden));
  const btnSon = $('pc-flota-son'), pintarSon = () => { btnSon.textContent = SONIDO.icono(); btnSon.title = SONIDO.titulo(); btnSon.setAttribute('aria-label', SONIDO.titulo()); };
  pintarSon(); btnSon.addEventListener('click', () => { SONIDO.cambiar(); pintarSon(); });
  $('pc-flota-x').addEventListener('click', () => { flota(false); $('pc-flota-btn').focus(); });
  $('pc-flota-form').addEventListener('submit', enviar);
  STK.conectar($('pc-flota-form'), (txt) => PY.enviarMensaje(pid, txt, yo));
  $('pc-flota-caja').addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !ev.target.closest('.stk-panel') && !document.querySelector('.stk-flot:not([hidden])')) flota(false);
    else if (ev.key === 'Enter' && !ev.shiftKey && ev.target.matches('textarea')) { ev.preventDefault(); $('pc-flota-form').requestSubmit(); }
  });
  $('pc-flota-chat').addEventListener('click', (ev) => { const b = ev.target.closest('[data-msj-borrar]'); if (b) borrarMsj(b); });

  // ------------------------------------------------------------ clics
  function irA(k) { if (!pid) return; pagina = k; pintar(true); scrollTo(0, 0); }
  $('pc-menu').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; if ('inicio' in b.dataset) { abrirInicio(); scrollTo(0, 0); } else irA(b.dataset.ir); });

  cuerpo.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const x = b.dataset;
    if (x.etapa !== undefined) { if (b.closest('#pc-legal')) selLegal = +x.etapa; else sel = +x.etapa; pintarRuta(); return; }
    if (x.msjBorrar) { borrarMsj(b); return; }
    if (x.ir) { irA(x.ir); return; }
    if (x.proyecto) { $('pc-proyecto').innerHTML = opcionesProy(x.proyecto); $('pc-sel').hidden = false; abrir(x.proyecto); return; }
    if (x.foto) { const [id, i] = x.foto.split('|'); verFoto(d.avances.find((a) => a.id === id), +i); return; }
    const tarea = x.png ? () => descargarPng(x.png)
      : x.informe ? () => PYInforme[x.informe](actual(), d)
      : x.doc ? () => PY.bajarDocumento(pid, d.documentos.find((q) => q.id === x.doc)) : null;
    if (!tarea) return;
    b.disabled = true;
    const antes = b.innerHTML;
    b.textContent = 'Preparando…';
    try { await tarea(); b.innerHTML = antes; } catch (e) {
      b.textContent = e.message === 'Sin datos' ? 'Todavía sin datos' : 'No se pudo, reintenta';
      setTimeout(() => { b.innerHTML = antes; }, 2500);
    }
    b.disabled = false;
  });

  async function descargarPng(cual) {
    const p = actual(), C = PY.CLARO, hoy = PY.fLarga(PY.hoy());
    const [s, t, l] = cual === 'legal' ? [PY.gantt(PY.legal(p), 1100, C), 'Legalización', ''] : cual === 'gantt' ? [PY.gantt(p, 1100, C), 'Cronograma', ''] : cual === 'curva' ? [PY.curva(p, 900, 340, C), 'Avance', 'Línea continua: real · Línea punteada: planeado · '] : [PY.barras(d.presupuesto, 720, C), 'Presupuesto por rubro', 'Azul: ejecutado · Claro: presupuestado · '];
    if (!s) throw new Error('Sin datos');
    const r = await PY.aPng(s, `${t} · ${p.nombre}`, `${l}Al ${hoy}`);
    PY.bajar(r.blob, `${PY.archivo(`${t} ${p.nombre}`)}.png`);
  }

  // ------------------------------------------------------------ visor de fotos
  function verFoto(a, i) {
    const v = document.createElement('div');
    v.className = 'py-visor';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-label', 'Foto del avance');
    const cargadas = {}, id = pid;
    const tecla = (ev) => { if (ev.key === 'Escape') cerrar(); else if (ev.key === 'ArrowRight') mover(1); else if (ev.key === 'ArrowLeft') mover(-1); };
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla); };
    const mover = (n) => { i = (i + n + a.fotos.length) % a.fotos.length; ver(); };
    async function ver() {
      const f = a.fotos[i], yoI = i;
      v.innerHTML = `<img src="${cargadas[f.id] || PY.fotoSegura(f.mini)}" alt="${PY.esc(f.pie || a.titulo)}" style="${cargadas[f.id] ? '' : 'width:min(80vw,700px);filter:blur(6px)'}"><p>${PY.esc(f.pie || a.titulo)} · ${PY.fLarga(a.fecha)}${a.fotos.length > 1 ? ` · ${i + 1} de ${a.fotos.length}` : ''}</p>
        <nav>${a.fotos.length > 1 ? '<button type="button" data-n="-1">Anterior</button><button type="button" data-n="1">Siguiente</button>' : ''}<button type="button" data-b>Descargar</button><button type="button" data-c>Cerrar</button></nav>`;
      if (!cargadas[f.id]) {
        try {
          const s = await PY.ref(id).collection('fotos').doc(f.id).get();
          cargadas[f.id] = PY.fotoSegura((s.data() || {}).data);
        } catch (e) { return; }
        if (v.isConnected && i === yoI && cargadas[f.id]) { const im = v.querySelector('img'); im.src = cargadas[f.id]; im.style = ''; }
      }
    }
    v.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button');
      if (!b) { if (ev.target === v) cerrar(); return; }
      if (b.dataset.n) mover(+b.dataset.n);
      else if ('c' in b.dataset) cerrar();
      else { const u = v.querySelector('img').src; PY.bajar(await (await fetch(u)).blob(), `${PY.archivo(a.fotos[i].pie || a.titulo)}-${i + 1}.jpg`); }
    });
    document.addEventListener('keydown', tecla);
    document.body.appendChild(v);
    ver();
  }

  // La hoja se diseña a 1760 px de ancho y se escala completa a la pantalla:
  // se ve igual en un portátil que en un monitor grande. Usa el ancho de la
  // ventana (no el útil) para que Ctrl + siga ampliando. En celular no aplica.
  function escalar() {
    const z = innerWidth < 1000 ? 1 : Math.min(1.5, Math.max(0.68, (outerWidth || innerWidth) / 1760));
    dash.style.zoom = z;
    dash.style.setProperty('--z', z);
  }
  escalar();
  let reloj = null;
  const redibujar = () => { if (yo && !pid && proyectos.length > 1) pintarInicio(); else if (yo && pid) { pintarKpis(); pintarRuta(); pintarCurva(); pintarPresupuesto(); pintarSolar(); } };
  addEventListener('resize', () => { escalar(); clearTimeout(reloj); reloj = setTimeout(redibujar, 150); });
  document.querySelectorAll('#portal-dashboard [data-theme-toggle]').forEach((b) => b.addEventListener('click', () => setTimeout(redibujar, 0)));
});
