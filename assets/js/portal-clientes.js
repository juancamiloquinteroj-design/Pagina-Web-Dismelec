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
  let vista = 'ruta', sel = -1;

  function cerrarTodo() {
    if (soltarLista) soltarLista();
    soltar.forEach((f) => f());
    soltarLista = null; soltar = []; proyectos = []; pid = null; yo = null; d = {};
    cuerpo.innerHTML = '';
  }

  dismelecAuth.onAuthStateChanged(async (user) => {
    entrarBtn.disabled = false;
    entrarBtn.textContent = 'Ingresar';
    cerrarTodo();
    if (!user) {
      gate.hidden = false;
      dash.hidden = true;
      document.body.classList.remove('portal-on');
      return;
    }
    let perfil = null;
    try { perfil = await authObtenerPerfil(user.uid); } catch (e) { /* sin permiso o sin red: se trata como sin acceso */ }
    if (!perfil) {
      err.textContent = 'Tu cuenta no tiene acceso al Portal de Clientes -- contactanos.';
      err.classList.add('show');
      await authCerrarSesion();
      return;
    }
    passEl.value = '';
    yo = { uid: user.uid, nombre: perfil.nombre || user.email, rol: perfil.rol };
    $('portal-nombre').textContent = yo.nombre;
    gate.hidden = true;
    dash.hidden = false;
    document.body.classList.add('portal-on');
    PY.activarTips();
    aviso('Cargando tus proyectos…');
    try { const c = await dismelecDb.collection('config').doc('portal').get(); config = c.exists ? c.data() : {}; } catch (e) { config = {}; }
    if (!yo) return;
    const col = dismelecDb.collection('proyectos');
    const q = yo.rol === 'admin' ? col : col.where('clientes', 'array-contains', yo.uid).where('publicado', '==', true);
    soltarLista = q.onSnapshot((s) => {
      proyectos = s.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      alCambiarLista();
    }, (e) => aviso('No pudimos cargar tus proyectos', authMensajeError(e)));
  });

  function aviso(titulo, texto) {
    cuerpo.innerHTML = `<div class="pc-card pc-centro"><h2>${PY.esc(titulo)}</h2>${texto ? `<p class="py-vacio">${PY.esc(texto)}</p>` : ''}</div>`;
  }

  function alCambiarLista() {
    $('pc-sel').hidden = proyectos.length < 2;
    if (!proyectos.length) {
      soltar.forEach((f) => f()); soltar = []; pid = null;
      aviso('Todavía no hay proyectos para mostrar', 'Cuando DISMELEC publique tu proyecto aparecerá aquí.');
      return;
    }
    const pedido = new URLSearchParams(location.search).get('proyecto');
    const id = proyectos.some((p) => p.id === pid) ? pid : proyectos.some((p) => p.id === pedido) ? pedido : proyectos[0].id;
    $('pc-proyecto').innerHTML = proyectos.map((p) => `<option value="${PY.esc(p.id)}"${p.id === id ? ' selected' : ''}>${PY.esc(p.nombre)}</option>`).join('');
    if (id !== pid) abrir(id); else pintar(false);
  }
  $('pc-proyecto').addEventListener('change', (ev) => abrir(ev.target.value));

  const actual = () => proyectos.find((p) => p.id === pid);
  let firmaMostrar = '';

  function abrir(id) {
    pid = id; sel = -1; d = {};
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
    if (PY.ve(p, 'avances')) oir(r.collection('avances').orderBy('fecha', 'desc'), 'avances', lista, () => { pintarKpis(); pintarAvances(); });
    if (PY.ve(p, 'documentos')) oir(r.collection('documentos').orderBy('fecha', 'desc'), 'documentos', lista, pintarDocs);
    if (PY.ve(p, 'mensajes')) {
      oir(r.collection('mensajes').orderBy('fecha'), 'mensajes', lista, pintarMensajes);
      if (yo.rol !== 'admin') oir(dismelecDb.collection('buzon').doc(pid), 'buzon', (s) => s.data() || {}, marcarLeido);
    }
  }
  // "Leído" cuando el cliente tiene la pestaña a la vista
  function marcarLeido() {
    if (!d.buzon || !PY.sinLeerCliente(d.buzon) || document.hidden) return;
    dismelecDb.collection('buzon').doc(pid).set({ cl: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }).catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (yo && pid) marcarLeido(); });

  // ------------------------------------------------------------ tablero
  const BAJAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>';
  const ESTADOS = { ejecucion: ['curso', 'En ejecución'], pausa: ['tarde', 'En pausa'], finalizado: ['ok', 'Finalizado'], planeacion: ['', 'En planeación'] };

  function pintar(nuevo) {
    const p = actual();
    if (!nuevo && JSON.stringify(p.mostrar || {}) !== firmaMostrar) { d = {}; escuchar(); nuevo = true; }
    if (!nuevo) { pintarCabecera(); pintarKpis(); pintarRuta(); pintarCurva(); pintarFicha(); return; }
    const v = (s) => PY.ve(p, s);
    const lado = (v('documentos') || v('mensajes'));
    cuerpo.innerHTML = `
      ${yo.rol === 'admin' ? `<div class="pc-aviso"><span>Vista previa: así ve este proyecto el cliente.${p.publicado ? '' : ' <b>Todavía no está publicado.</b>'}</span><a href="admin.html">Volver al panel</a></div>`
        : config.bienvenida ? `<div class="pc-aviso"><span>${PY.esc(config.bienvenida)}</span></div>` : ''}
      <div class="pc-cab" id="pc-cab"></div>
      <div class="pc-kpis" id="pc-kpis"></div>
      <section class="pc-card">
        <header><h2>Línea de tiempo</h2>
          <div class="pc-acc"><div class="pc-seg"><button type="button" data-vista="ruta">Recorrido</button><button type="button" data-vista="gantt">Cronograma</button></div>
          <button type="button" class="pc-mini" data-png="gantt" title="Descargar el cronograma como imagen">${BAJAR}Imagen</button></div></header>
        <div id="pc-ruta" class="pc-graf anim"></div><div id="pc-detalle"></div>
      </section>
      <section class="pc-card ${v('presupuesto') ? 'pc-7' : ''}">
        <header><h2>Avance</h2><div class="ley"><span><i></i>Real</span><span><i class="p"></i>Planeado</span></div>
          <div class="pc-acc"><button type="button" class="pc-mini" data-png="curva">${BAJAR}Imagen</button></div></header>
        <div id="pc-curva" class="pc-graf anim"></div>
      </section>
      ${v('presupuesto') ? `<section class="pc-card pc-5">
        <header><h2>Presupuesto</h2><div class="ley"><span><i class="c"></i>Ejecutado</span><span><i class="c t"></i>Presupuestado</span></div>
          <div class="pc-acc"><button type="button" class="pc-mini" data-png="barras">${BAJAR}Imagen</button></div></header>
        <div id="pc-presu" class="pc-graf anim"></div><div id="pc-pagos"></div>
      </section>` : ''}
      ${v('avances') ? `<section class="pc-card pc-alto ${lado ? 'pc-7' : ''}"><header><h2>Avances y fotos</h2></header><div class="pc-scroll" id="pc-avances"></div></section>` : ''}
      ${lado ? `<div class="pc-lado pc-alto ${v('avances') ? 'pc-5' : ''}">
        ${v('documentos') ? '<section class="pc-card"><header><h2>Documentos</h2></header><div class="pc-scroll" id="pc-docs"></div></section>' : ''}
        ${v('mensajes') ? `<section class="pc-card"><header><h2>Mensajes con DISMELEC</h2></header><div class="py-chat" id="pc-chat"></div>
          <form class="py-escribir" id="pc-form"><textarea id="pc-texto" maxlength="2000" placeholder="Escribe tu mensaje" aria-label="Mensaje"></textarea><button class="btn btn-primary btn-sm">Enviar</button></form><p class="py-error" id="pc-msj-error"></p></section>` : ''}
      </div>` : ''}
      <section class="pc-card" id="pc-ficha-card"><header><h2>Datos del proyecto</h2></header><div id="pc-ficha"></div></section>`;
    pintarCabecera(); pintarKpis(); pintarRuta(); pintarCurva(); pintarPresupuesto(); pintarAvances(); pintarDocs(); pintarMensajes(); pintarFicha();
    const f = $('pc-form');
    if (f) f.addEventListener('submit', enviar);
    if ($('pc-texto')) $('pc-texto').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); f.requestSubmit(); } });
    setTimeout(() => document.querySelectorAll('.pc .anim').forEach((x) => x.classList.remove('anim')), 3500);
  }

  function pintarCabecera() {
    const p = actual(), e = ESTADOS[p.estado] || ESTADOS.ejecucion, x = p.datos || {};
    const sub = [x.cliente, x.municipio, x.potencia, x.tension].filter(Boolean).map(PY.esc).join(' · ');
    $('pc-cab').innerHTML = `<div><h1>${PY.esc(p.nombre)} <span class="py-chip ${e[0]}">${e[1]}</span></h1>${sub ? `<p>${sub}</p>` : ''}</div>
      <div class="pc-cab-btn"><button type="button" class="btn btn-outline-dark btn-sm" data-informe="excel">${BAJAR}Excel</button><button type="button" class="btn btn-primary btn-sm" data-informe="pdf">${BAJAR}Informe PDF</button></div>`;
  }

  function pintarKpis() {
    const p = actual(), r = PY.resumen(p), k = [];
    if (!$('pc-kpis')) return;
    const dif = Math.round(r.dif);
    k.push(`<div class="pc-kpi"><span>Avance del proyecto</span><strong>${PY.pct(r.real, 1)}</strong>
      <div class="pc-barra" data-tip="Real ${PY.pct(r.real, 1)}<br>Planeado a hoy ${PY.pct(r.plan, 1)}"><i style="width:${r.real}%"></i><b style="left:calc(${r.plan}% - 1px)"></b></div>
      <small class="${dif < -2 ? 'tarde' : dif >= 0 ? 'ok' : ''}">${!r.inicio ? 'Sin cronograma' : `Planeado a hoy: ${PY.pct(r.plan, 1)}`}</small></div>`);
    const e = r.etapa;
    k.push(`<div class="pc-kpi"><span>Etapa actual</span><strong title="${PY.esc(e ? e.nombre : '')}">${e ? PY.esc(e.nombre) : r.total ? 'Todo terminado' : '--'}</strong><small>${r.hechas} de ${PY.plural(r.total, 'etapa')} terminada${r.total === 1 ? '' : 's'}</small></div>`);
    const u = p.jornada === 'cal' ? 'día' : 'día', hab = p.jornada === 'cal' ? '' : ' hábiles';
    const rest = r.real >= 100 ? 'Proyecto terminado' : r.restan == null ? 'Por definir' : r.restan < 0 ? `${PY.plural(-r.restan, u)}${hab} de atraso` : `Faltan ${PY.plural(r.restan, u)}${hab}`;
    k.push(`<div class="pc-kpi"><span>Entrega estimada</span><strong>${PY.fLarga(r.fin)}</strong><small class="${r.real < 100 && r.restan < 0 ? 'tarde' : ''}">${rest}</small></div>`);
    if (PY.ve(p, 'presupuesto') && d.presupuesto) {
      const b = PY.presupuesto(d.presupuesto);
      k.push(`<div class="pc-kpi"><span>Presupuesto ejecutado</span><strong>${PY.pct(b.pct, 1)}</strong><small>${PY.plataM(b.ejec)} de ${PY.plataM(b.valor)}</small></div>`);
      if (b.pagos.length) k.push(`<div class="pc-kpi"><span>Pagado</span><strong>${PY.plataM(b.pagado)}</strong><small>Saldo: ${PY.plataM(b.saldo)}</small></div>`);
    }
    if (d.avances && d.avances.length) k.push(`<div class="pc-kpi"><span>Último avance</span><strong>${PY.fLarga(d.avances[0].fecha)}</strong><small>${PY.esc(d.avances[0].titulo)}</small></div>`);
    $('pc-kpis').innerHTML = k.join('');
  }

  const ancho = (el) => Math.max(260, Math.floor(el.clientWidth));
  const colIdx = () => { const r = PY.resumen(actual()); return sel >= 0 && sel < r.total ? sel : r.actual; };

  function pintarRuta() {
    const p = actual(), el = $('pc-ruta'), es = PY.etapasDe(p);
    document.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.vista === vista));
    if (!es.length) { el.innerHTML = '<p class="py-vacio">El cronograma todavía no está cargado.</p>'; $('pc-detalle').innerHTML = ''; return; }
    const i = colIdx(), e = es[i];
    el.innerHTML = vista === 'gantt' ? (PY.gantt(p, ancho(el), PY.colores()) || '<p class="py-vacio">Las etapas todavía no tienen fechas.</p>') : PY.recorrido(p, i);
    if (!e || vista === 'gantt') { $('pc-detalle').innerHTML = ''; return; }
    const st = PY.estadoEtapa(e, PY.hoy()), n = PY.dias(e.inicio, e.fin, p.jornada);
    $('pc-detalle').innerHTML = `<div class="pc-detalle"><strong>${PY.esc(e.nombre)}</strong><span class="py-chip ${st.k}">${st.t} · ${PY.pct(e.avance)}</span>
      ${PY.esIso(e.inicio) ? `<span>${PY.fLarga(e.inicio)} a ${PY.fLarga(e.fin)}</span><span>Tiempo estimado: <b>${PY.plural(n, 'día')}${p.jornada === 'cal' ? '' : ' hábiles'}</b></span>` : ''}
      ${e.responsable ? `<span>Responsable: ${PY.esc(e.responsable)}</span>` : ''}${e.nota ? `<p>${PY.esc(e.nota)}</p>` : ''}</div>`;
  }
  function pintarCurva() {
    const el = $('pc-curva');
    el.innerHTML = PY.curva(actual(), ancho(el), 230, PY.colores()) || '<p class="py-vacio">La curva aparece cuando las etapas tengan fechas.</p>';
  }
  function pintarPresupuesto() {
    const el = $('pc-presu');
    if (!el) return;
    const b = PY.presupuesto(d.presupuesto);
    el.innerHTML = PY.barras(d.presupuesto, ancho(el), PY.colores()) || '<p class="py-vacio">El presupuesto todavía no está cargado.</p>';
    $('pc-pagos').innerHTML = b.pagos.length ? `<table class="pc-tabla"><thead><tr><th>Pago</th><th>Fecha</th><th>Estado</th><th class="n">Valor</th></tr></thead><tbody>${[...b.pagos].sort((m, n) => String(m.fecha).localeCompare(String(n.fecha))).map((g) => `<tr><td>${PY.esc(g.concepto)}</td><td>${PY.fLarga(g.fecha)}</td><td><span class="py-chip ${g.estado === 'pagado' ? 'ok' : ''}">${g.estado === 'pagado' ? 'Pagado' : 'Pendiente'}</span></td><td class="n">${PY.plata(g.valor)}</td></tr>`).join('')}</tbody></table>` : '';
  }
  function pintarAvances() {
    const el = $('pc-avances');
    if (!el) return;
    const es = PY.etapasDe(actual());
    if (d.avances === undefined) { el.innerHTML = '<p class="py-vacio">Cargando…</p>'; return; }
    el.innerHTML = (d.avances || []).map((a) => {
      const e = es.find((x) => x.id === a.etapa);
      return `<article class="pc-av"><h3>${PY.esc(a.titulo)}</h3><time>${PY.fLarga(a.fecha)}${e ? ` · ${PY.esc(e.nombre)}` : ''}</time>${a.texto ? `<p>${PY.esc(a.texto)}</p>` : ''}
        ${(a.fotos || []).length ? `<div class="pc-fotos">${a.fotos.map((f, i) => `<button type="button" data-foto="${PY.esc(a.id)}|${i}" title="${PY.esc(f.pie || 'Ver foto')}"><img src="${PY.fotoSegura(f.mini)}" alt="${PY.esc(f.pie || a.titulo)}"></button>`).join('')}</div>` : ''}</article>`;
    }).join('') || '<p class="py-vacio">Todavía no hay avances publicados.</p>';
  }
  function pintarDocs() {
    const el = $('pc-docs');
    if (!el) return;
    if (d.documentos === undefined) { el.innerHTML = '<p class="py-vacio">Cargando…</p>'; return; }
    el.innerHTML = (d.documentos || []).length ? `<ul class="pc-docs">${d.documentos.map((x) => `<li><div><strong title="${PY.esc(x.nombre)}">${PY.esc(x.nombre)}</strong><small>${PY.esc(x.tipoDoc || 'Documento')} · ${PY.fLarga(x.fecha)}${x.tam ? ` · ${PY.tam(x.tam)}` : ''}</small></div>
      ${x.url ? `<a class="pc-mini" href="${PY.esc(PY.enlaceSeguro(x.url))}" target="_blank" rel="noopener noreferrer">Abrir</a>` : `<button type="button" class="pc-mini" data-doc="${PY.esc(x.id)}">${BAJAR}Descargar</button>`}</li>`).join('')}</ul>` : '<p class="py-vacio">Todavía no hay documentos.</p>';
  }
  function pintarMensajes() {
    const el = $('pc-chat');
    if (!el) return;
    if (d.mensajes === undefined) { el.innerHTML = '<p class="py-vacio">Cargando…</p>'; return; }
    el.innerHTML = (d.mensajes || []).length ? PY.mensajesHtml(d.mensajes, yo.rol === 'admin') : '<p class="py-vacio">¿Una duda o comentario sobre tu proyecto? Escríbelo aquí y el equipo de DISMELEC lo recibe.</p>';
    el.scrollTop = el.scrollHeight;
  }
  function pintarFicha() {
    const p = actual(), x = p.datos || {};
    const filas = PY.CAMPOS.filter(([k]) => x[k]).map(([k, t]) => `<div><dt>${t}</dt><dd>${PY.esc(x[k])}</dd></div>`).join('');
    $('pc-ficha').innerHTML = `<dl class="pc-ficha">${filas}${x.alcance ? `<div style="grid-column:1/-1"><dt>Alcance</dt><dd style="font-weight:400;white-space:pre-wrap">${PY.esc(x.alcance)}</dd></div>` : ''}</dl>`;
    $('pc-ficha-card').hidden = !filas && !x.alcance;
  }

  async function enviar(ev) {
    ev.preventDefault();
    const t = $('pc-texto'), texto = t.value.trim(), b = ev.target.querySelector('button'), m = $('pc-msj-error');
    if (!texto) return;
    b.disabled = true; m.textContent = '';
    try { await PY.enviarMensaje(pid, texto, yo); t.value = ''; } catch (e) { m.textContent = 'No se pudo enviar el mensaje. Inténtalo de nuevo.'; }
    b.disabled = false;
  }

  // ------------------------------------------------------------ clics
  cuerpo.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const x = b.dataset;
    if (x.etapa !== undefined) { sel = +x.etapa; pintarRuta(); return; }
    if (x.vista) { vista = x.vista; pintarRuta(); return; }
    if (x.foto) { const [id, i] = x.foto.split('|'); verFoto(d.avances.find((a) => a.id === id), +i); return; }
    const tarea = x.png ? () => descargarPng(x.png)
      : x.informe ? () => (x.informe === 'pdf' ? PYInforme.pdf : PYInforme.excel)(actual(), d)
      : x.doc ? () => PY.bajarDocumento(pid, d.documentos.find((q) => q.id === x.doc)) : null;
    if (!tarea) return;
    b.disabled = true;
    const antes = b.innerHTML;
    b.textContent = 'Preparando…';
    try { await tarea(); b.innerHTML = antes; } catch (e) {
      b.textContent = 'No se pudo, reintenta';
      setTimeout(() => { b.innerHTML = antes; }, 2500);
    }
    b.disabled = false;
  });

  async function descargarPng(cual) {
    const p = actual(), C = PY.CLARO, hoy = PY.fLarga(PY.hoy());
    const [s, t, l] = cual === 'gantt' ? [PY.gantt(p, 1100, C), 'Cronograma', ''] : cual === 'curva' ? [PY.curva(p, 900, 340, C), 'Avance', 'Línea continua: real · Línea punteada: planeado · '] : [PY.barras(d.presupuesto, 720, C), 'Presupuesto por rubro', 'Azul: ejecutado · Claro: presupuestado · '];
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

  let reloj = null;
  const redibujar = () => { if (yo && pid && $('pc-ruta')) { pintarRuta(); pintarCurva(); pintarPresupuesto(); } };
  addEventListener('resize', () => { clearTimeout(reloj); reloj = setTimeout(redibujar, 150); });
  document.querySelectorAll('#portal-dashboard [data-theme-toggle]').forEach((b) => b.addEventListener('click', () => setTimeout(redibujar, 0)));
});
