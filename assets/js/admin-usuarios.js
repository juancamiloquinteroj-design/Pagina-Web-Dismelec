// DISMELEC -- Usuarios, roles y permisos (pantalla). El cálculo y el
// esquema están en permisos.js; la protección real, en firestore.rules.
// Pestañas: Equipo (tabla + editar permisos), Clientes (cuentas del portal),
// Roles y permisos (matriz por rol), Auditoría (quién cambió qué).
const PU = (() => {
  const $ = (id) => document.getElementById(id);
  const E = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const ahora = () => firebase.firestore.FieldValue.serverTimestamp();
  const error = (e) => (e && e.code === 'permission-denied' ? 'No tienes permiso para este cambio.' : (e && e.message) || 'No se pudo completar.');
  const copia = (x) => JSON.parse(JSON.stringify(x || {}));
  let tab = 'equipo', gente = [], soltar = [], rolSel = 'gerencia', M = null, sucio = false, listo = false;

  function iniciar() {
    detener();
    if (!listo) { listo = true; enganchar(); }
    soltar.push(dismelecDb.collection('usuarios').where('rol', '==', 'admin').onSnapshot((s) => {
      gente = s.docs.map((d) => ({ uid: d.id, ...d.data() })).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      if (tab === 'equipo') pintar();
    }, () => {}));
    PERM.alCambiar(() => { if (!sucio) M = null; pintarTabs(); if (tab !== 'clientes') pintar(); });
    pintarTabs(); pintar();
  }
  function detener() { soltar.forEach((f) => f()); soltar = []; gente = []; M = null; sucio = false; }
  const raiz = () => $('pu-raiz');
  const activos = () => gente.filter((u) => u.activo !== false && PERM.rolDe(u) === 'admin');
  const proyectos = () => (typeof PA !== 'undefined' ? PA.proyectos() : []);
  const chipRol = (u) => `<span class="py-chip pu-rol pu-rol-${E(PERM.rolDe(u))}">${E(PERM.nombreRol(PERM.rolDe(u)))}</span>`;
  const nExcepciones = (u) => Object.values(u.permisos || {}).reduce((n, m) => n + Object.values(m || {}).filter((v) => typeof v === 'boolean').length, 0);

  function pintarTabs() {
    const l = [['equipo', 'Equipo', 'usuarios.ver'], ['clientes', 'Clientes', 'portal.ver'], ['roles', 'Roles y permisos', 'usuarios.ver'], ['auditoria', 'Auditoría', 'usuarios.ver']].filter((x) => PERM.puede(x[2]));
    if (!l.some((x) => x[0] === tab) && l.length) tab = l[0][0];
    $('pu-tabs').innerHTML = l.map(([k, t]) => `<button type="button" class="admin-tab-btn${k === tab ? ' active' : ''}" data-pu-tab="${k}">${t}</button>`).join('');
    $('pu-clientes').hidden = tab !== 'clientes'; raiz().hidden = tab === 'clientes';
    // crear cuenta: equipo y/o cliente según permisos
    const sel = $('admin-nuevo-rol');
    if (sel) {
      [...sel.options].forEach((o) => { o.hidden = o.disabled = !PERM.puede(o.value === 'admin' ? 'usuarios.crear' : 'portal.crear'); });
      if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) { const o = [...sel.options].find((x) => !x.disabled); if (o) sel.value = o.value; }
      $('admin-crear-card').hidden = ![...sel.options].some((o) => !o.disabled);
      const re = $('admin-nuevo-rolequipo');
      if (re) { re.innerHTML = PERM.ROLES.filter(([k]) => k !== 'admin' || PERM.esAdmin()).map(([k, t]) => `<option value="${k}"${k === 'lectura' ? ' selected' : ''}>${t}</option>`).join(''); re.closest('.admin-field').hidden = sel.value !== 'admin'; }
    }
  }
  function pintar() {
    if (tab === 'clientes') { adminCargarUsuarios(); return; }
    ({ equipo: pintarEquipo, roles: pintarRoles, auditoria: pintarAuditoria })[tab]();
  }

  // ------------------------------------------------------------ Equipo
  function pintarEquipo() {
    const yo = PERM.yo() || {}, editar = PERM.puede('usuarios.editar'), quitar = PERM.puede('usuarios.eliminar');
    raiz().innerHTML = `<div class="admin-card"><div class="pu-cab"><h2>Personas del equipo</h2><span class="admin-status" id="pu-estado"></span></div>
      ${gente.length ? `<div class="pa-scroll"><table class="pa-tabla pu-tabla"><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Proyectos</th><th></th></tr></thead><tbody>${gente.map((u) => {
        const soyYo = u.uid === yo.uid, esAdm = PERM.rolDe(u) === 'admin', toca = editar && (PERM.esAdmin() || !esAdm);
        const ex = nExcepciones(u), al = PERM.rolDe(u) === 'admin' ? 'todos' : u.alcance || 'todos';
        const proy = al === 'todos' ? 'Todos' : al === 'propios' ? 'Solo lo suyo' : `${(u.proyectos || []).length} asignado${(u.proyectos || []).length === 1 ? '' : 's'}`;
        return `<tr><td><span class="admin-user-avatar" data-pu-av="${E(u.uid)}"></span><strong>${E(u.nombre || '(sin nombre)')}</strong>${soyYo ? ' <small>(tú)</small>' : ''}${u.cargo ? `<small>${E(u.cargo)}</small>` : ''}</td>
          <td>${E(u.email)}</td><td>${chipRol(u)}${ex ? ` <span class="pu-ex-chip" title="Tiene permisos distintos a los de su rol">● ${ex} excepción${ex === 1 ? '' : 'es'}</span>` : ''}</td>
          <td><span class="py-chip ${u.activo === false ? 'tarde' : 'ok'}">${u.activo === false ? 'Inactivo' : 'Activo'}</span></td><td>${proy}</td>
          <td class="n"><button type="button" class="pc-mini" data-pu-editar="${E(u.uid)}"${toca ? '' : ' disabled title="Solo un administrador puede cambiar a otro administrador"'}>${toca ? 'Editar permisos' : 'Ver permisos'}</button>${quitar && !soyYo && (PERM.esAdmin() || !esAdm) ? ` <button type="button" class="pc-mini py-borrar" data-pu-revocar="${E(u.uid)}">Revocar acceso</button>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>` : '<p class="pa-sub">Cargando…</p>'}</div>`;
    mostrarAviso();
    raiz().querySelectorAll('[data-pu-av]').forEach((a) => { const u = gente.find((x) => x.uid === a.dataset.puAv); if (u && typeof adminPerfil !== 'undefined') adminPerfil.avatar(a, u.nombre, u.foto); });
    // quien no puede editar igual ve el detalle
    raiz().querySelectorAll('[data-pu-editar][disabled]').forEach((b) => { if (PERM.puede('usuarios.ver')) { b.disabled = false; b.dataset.soloVer = '1'; } });
  }
  // el último aviso sobrevive a los repintados (los cambios llegan en vivo y repintan)
  let aviso = { t: '', malo: false, f: 0 };
  function estado(t, malo) { aviso = { t: t || '', malo: !!malo, f: Date.now() }; mostrarAviso(); }
  function mostrarAviso() { const s = $('pu-estado'); if (!s) return; const vivo = Date.now() - aviso.f < 8000; s.textContent = vivo ? aviso.t : ''; s.className = `admin-status ${aviso.malo ? 'err' : 'ok'}`; }

  // Matriz de switches (rol o usuario)
  function matrizHtml(valor, opts = {}) {
    const acc = Object.keys(PERM.A);
    return `<div class="pa-scroll"><table class="pa-tabla pu-matriz"><thead><tr><th>Módulo</th>${acc.map((a) => `<th class="c">${PERM.A[a]}</th>`).join('')}</tr></thead><tbody>${PERM.MODULOS.map((m) => `<tr><th scope="row">${E(m.nombre)}</th>${acc.map((a) => {
      if (!m.acc.includes(a)) return '<td class="c pu-na">—</td>';
      const v = valor(m.id, a), ex = opts.excepcion ? opts.excepcion(m.id, a) : false, ayuda = PERM.AYUDA[`${m.id}.${a}`] || '';
      return `<td class="c${ex ? ' pu-ex' : ''}"${ex ? ` title="Excepción: su rol dice ${opts.delRol(m.id, a) ? 'Sí' : 'No'}"` : ayuda ? ` title="${E(ayuda)}"` : ''}><label class="pu-sw"><input type="checkbox" data-m="${m.id}" data-a="${a}"${v ? ' checked' : ''}${opts.bloqueado ? ' disabled' : ''} aria-label="${E(m.nombre)}: ${PERM.A[a]}"><i></i></label></td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  // ------------------------------------------------------------ Editar una persona
  async function editar(uid, soloVer) {
    const u = gente.find((x) => x.uid === uid); if (!u) return;
    const yo = PERM.yo() || {}, soyYo = uid === yo.uid, mat = PERM.matriz();
    const x = { rolEquipo: PERM.rolDe(u), activo: u.activo !== false, alcance: u.alcance || 'todos', proyectos: (u.proyectos || []).slice(), topeAprobacion: Number(u.topeAprobacion) || 0, permisos: copia(u.permisos) };
    const ver = soloVer || !(PERM.puede('usuarios.editar') && (PERM.esAdmin() || PERM.rolDe(u) !== 'admin'));
    const d = document.createElement('dialog'); d.className = 'ch-dlg pu-dlg'; document.body.append(d);
    const efectivo = (m, a) => PERM.de({ ...u, ...x, rol: 'admin', activo: true }, m, a, mat);
    const exc = (m, a) => x.rolEquipo !== 'admin' && typeof ((x.permisos[m] || {})[a]) === 'boolean' && x.permisos[m][a] !== PERM.delRol(x.rolEquipo, m, a, mat);
    const pintarD = () => {
      const esAdm = x.rolEquipo === 'admin', nEx = PERM.MODULOS.reduce((n, m) => n + m.acc.filter((a) => exc(m.id, a)).length, 0);
      d.innerHTML = `<form method="dialog"><h3>${ver ? 'Permisos de' : 'Editar permisos de'} ${E(u.nombre || u.email)}</h3><p>${E(u.email)}</p>
        <div class="pa-campos pu-campos">
          <label>Rol<select data-x="rolEquipo"${ver || soyYo ? ' disabled' : ''}>${PERM.ROLES.filter(([k]) => k !== 'admin' || PERM.esAdmin() || x.rolEquipo === 'admin').map(([k, t]) => `<option value="${k}"${k === x.rolEquipo ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label>Estado<select data-x="activo"${ver || soyYo ? ' disabled' : ''}><option value="1"${x.activo ? ' selected' : ''}>Activo</option><option value="0"${x.activo ? '' : ' selected'}>Inactivo (no puede entrar)</option></select></label>
          ${esAdm ? '' : `<label>Alcance de datos<select data-x="alcance"${ver ? ' disabled' : ''}>${PERM.ALCANCES.map(([k, t]) => `<option value="${k}"${k === x.alcance ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label>Tope para aprobar órdenes (COP)<input data-x="topeAprobacion" inputmode="numeric" value="${x.topeAprobacion || ''}" placeholder="Sin límite"${ver ? ' disabled' : ''}></label>`}
        </div>
        ${soyYo ? '<p class="pu-nota">No puedes cambiar tu propio rol ni desactivarte: pídeselo a otro administrador.</p>' : ''}
        <p class="pu-nota">${E((PERM.ROLES.find((r) => r[0] === x.rolEquipo) || [])[2] || '')}</p>
        ${!esAdm && x.alcance === 'asignados' ? `<div class="pu-proy"><b>Proyectos asignados</b>${proyectos().map((p) => `<label><input type="checkbox" data-proy="${E(p.id)}"${x.proyectos.includes(p.id) ? ' checked' : ''}${ver ? ' disabled' : ''}> ${E(p.nombre)}</label>`).join('') || '<span class="pa-sub">No hay proyectos.</span>'}</div>` : ''}
        ${!esAdm && x.alcance === 'propios' ? '<p class="pu-nota">Solo ve las órdenes de compra que creó y los proyectos asignados.</p>' : ''}
        ${esAdm ? '<p class="pu-nota">El administrador tiene todos los permisos; no lleva excepciones.</p>' : `<div class="pu-cab"><b>Permisos</b><span class="pu-ley"><span class="pu-ex-chip">●</span> distinto a su rol (excepción)</span>${nEx && !ver ? '<button type="button" class="pc-mini" data-quitar-ex>Quitar excepciones</button>' : ''}</div>
          ${matrizHtml(efectivo, { excepcion: exc, delRol: (m, a) => PERM.delRol(x.rolEquipo, m, a, mat), bloqueado: ver })}`}
        <div class="ch-dlg-pie">${ver ? '<button value="no" class="ch-btn prim">Cerrar</button>' : '<button value="no" class="ch-btn" formnovalidate>Cancelar</button><button value="si" class="ch-btn prim">Guardar cambios</button>'}</div></form>`;
    };
    pintarD(); d.showModal();
    d.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.dataset.x) { const k = t.dataset.x; x[k] = k === 'activo' ? t.value === '1' : k === 'topeAprobacion' ? Math.max(0, Math.round(Number(String(t.value).replace(/[^\d]/g, '')) || 0)) : t.value; if (k !== 'topeAprobacion') pintarD(); return; }
      if (t.dataset.proy) { x.proyectos = t.checked ? [...new Set([...x.proyectos, t.dataset.proy])] : x.proyectos.filter((p) => p !== t.dataset.proy); return; }
      if (t.dataset.m) { // si queda igual que el rol, deja de ser excepción
        const m = t.dataset.m, a = t.dataset.a; x.permisos[m] = x.permisos[m] || {};
        if (t.checked === PERM.delRol(x.rolEquipo, m, a, mat)) delete x.permisos[m][a]; else x.permisos[m][a] = t.checked;
        if (!Object.keys(x.permisos[m]).length) delete x.permisos[m];
        pintarD();
      }
    });
    d.addEventListener('click', (ev) => { if (ev.target.closest('[data-quitar-ex]')) { x.permisos = {}; pintarD(); } });
    const r = await new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue), { once: true }));
    setTimeout(() => d.remove(), 0);
    if (r !== 'si' || ver) return;
    // limpia excepciones que ya coinciden con el rol nuevo
    Object.keys(x.permisos).forEach((m) => { Object.keys(x.permisos[m]).forEach((a) => { if (x.permisos[m][a] === PERM.delRol(x.rolEquipo, m, a, mat)) delete x.permisos[m][a]; }); if (!Object.keys(x.permisos[m]).length) delete x.permisos[m]; });
    // nunca quedarse sin administrador activo
    const eraAdm = PERM.rolDe(u) === 'admin' && u.activo !== false, siguePor = x.rolEquipo === 'admin' && x.activo;
    if (eraAdm && !siguePor && activos().filter((p) => p.uid !== uid).length === 0) { alert('Es el último administrador activo: no se le puede quitar el rol ni desactivar.'); return; }
    const nuevo = x.rolEquipo === 'admin' ? { rolEquipo: 'admin', activo: x.activo, alcance: 'todos', proyectos: [], topeAprobacion: 0, permisos: {} } : x;
    const antes = { rolEquipo: PERM.rolDe(u), activo: u.activo !== false, alcance: u.alcance || 'todos', proyectos: u.proyectos || [], topeAprobacion: Number(u.topeAprobacion) || 0, permisos: u.permisos || {} };
    const cambios = diferencias(antes, nuevo);
    if (!cambios.length) return;
    try {
      const lote = dismelecDb.batch();
      lote.update(dismelecDb.collection('usuarios').doc(uid), { ...nuevo, permisos_en: ahora(), permisos_por: yo.nombre || '' });
      PERM.auditar(lote, { tipo: 'usuario', objetivo: uid, objetivoNombre: u.nombre || u.email, cambios });
      await lote.commit(); estado(`Permisos de ${u.nombre || u.email} guardados`);
    } catch (e) { estado(error(e), true); alert(error(e)); }
  }
  const nombreProy = (id) => (proyectos().find((p) => p.id === id) || {}).nombre || id;
  function diferencias(a, b) {
    const l = [], nom = { rolEquipo: 'Rol', activo: 'Activo', alcance: 'Alcance', proyectos: 'Proyectos asignados', topeAprobacion: 'Tope de aprobación' };
    const txt = (k, v) => (k === 'rolEquipo' ? PERM.nombreRol(v) : k === 'alcance' ? (PERM.ALCANCES.find((z) => z[0] === v) || [v, v])[1] : k === 'proyectos' ? v.map(nombreProy) : k === 'topeAprobacion' ? (v ? `$ ${Number(v).toLocaleString('es-CO')}` : 'Sin límite') : v);
    Object.keys(nom).forEach((k) => { if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) l.push({ campo: nom[k], antes: PERM.texto(txt(k, a[k])), despues: PERM.texto(txt(k, b[k])) }); });
    PERM.MODULOS.forEach((m) => m.acc.forEach((ac) => {
      const x = ((a.permisos || {})[m.id] || {})[ac], y = ((b.permisos || {})[m.id] || {})[ac];
      if (x !== y) l.push({ campo: `Excepción ${m.nombre} › ${PERM.A[ac]}`, antes: typeof x === 'boolean' ? (x ? 'Permitido' : 'Negado') : 'Según rol', despues: typeof y === 'boolean' ? (y ? 'Permitido' : 'Negado') : 'Según rol' });
    }));
    return l;
  }

  async function revocar(uid) {
    const u = gente.find((x) => x.uid === uid); if (!u) return;
    if (PERM.rolDe(u) === 'admin' && u.activo !== false && activos().filter((p) => p.uid !== uid).length === 0) { alert('Es el último administrador activo: no se puede revocar.'); return; }
    if (!confirm(`¿Revocar el acceso de ${u.nombre || u.email}? Deja de poder entrar. Si la creas de nuevo con el mismo correo, se reactiva (con rol Solo lectura).`)) return;
    try {
      const lote = dismelecDb.batch();
      lote.delete(dismelecDb.collection('usuarios').doc(uid));
      lote.set(dismelecDb.collection('usuarios').doc(`revocado_${uid}`), { uid, nombre: u.nombre || '', email: u.email || '', rol: 'revocado' });
      PERM.auditar(lote, { tipo: 'usuario', objetivo: uid, objetivoNombre: u.nombre || u.email, cambios: [{ campo: 'Acceso', antes: 'Activo', despues: 'Revocado' }] });
      await lote.commit(); estado('Acceso revocado');
    } catch (e) { estado(error(e), true); }
  }

  // ------------------------------------------------------------ Roles
  function pintarRoles() {
    if (!M) { M = copia(PERM.matriz()); sucio = false; }
    const jefe = PERM.esAdmin(), bloq = !jefe || rolSel === 'admin';
    const val = (m, a) => (rolSel === 'admin' ? true : !!((M[rolSel] || {})[m] || {})[a]);
    raiz().innerHTML = `<div class="pu-roles"><div class="admin-card pu-lista-roles"><h2>Roles</h2>${PERM.ROLES.map(([k, t, d]) => `<button type="button" class="pu-rol-btn${k === rolSel ? ' active' : ''}" data-rol="${k}"><b>${E(t)}</b><small>${E(d)}</small><span>${gente.filter((u) => PERM.rolDe(u) === k).length}</span></button>`).join('')}</div>
      <div class="admin-card"><div class="pu-cab"><h2>${E(PERM.nombreRol(rolSel))}</h2><span class="admin-status" id="pu-estado">${sucio ? 'Cambios sin guardar' : ''}</span>
        ${jefe && rolSel !== 'admin' ? '<span class="der"><button type="button" class="pc-mini" data-pu="restablecer">Valores iniciales</button><button type="button" class="btn btn-primary btn-sm" data-pu="guardar-roles"' + (sucio ? '' : ' disabled') + '>Guardar cambios</button></span>' : ''}</div>
        <p class="pa-sub">${rolSel === 'admin' ? 'El administrador siempre tiene todos los permisos. No se puede limitar, para que nunca quede el sistema sin quien lo maneje.' : jefe ? 'Activa o apaga cada permiso. Aplica a todas las personas con este rol, salvo sus excepciones personales.' : 'Solo un administrador puede cambiar los roles.'}</p>
        ${matrizHtml(val, { bloqueado: bloq })}</div></div>`;
    if (!sucio) mostrarAviso();
  }
  async function guardarRoles() {
    const antes = PERM.matriz(), cambios = [];
    PERM.ROLES.forEach(([r]) => { if (r === 'admin') return; PERM.MODULOS.forEach((m) => m.acc.forEach((a) => { const x = !!(((antes[r] || {})[m.id] || {})[a]), y = !!(((M[r] || {})[m.id] || {})[a]); if (x !== y) cambios.push({ campo: `${PERM.nombreRol(r)}: ${m.nombre} › ${PERM.A[a]}`, antes: x ? 'Sí' : 'No', despues: y ? 'Sí' : 'No' }); })); });
    if (!cambios.length) { sucio = false; pintarRoles(); return; }
    try {
      const lote = dismelecDb.batch(), limpia = {};
      Object.keys(M).filter((r) => r !== 'admin').forEach((r) => { limpia[r] = {}; Object.keys(M[r] || {}).forEach((m) => { const o = {}; Object.keys(M[r][m] || {}).forEach((a) => { if (M[r][m][a]) o[a] = true; }); if (Object.keys(o).length) limpia[r][m] = o; }); });
      lote.set(dismelecDb.collection('config').doc('roles'), { matriz: limpia, modificado_en: ahora(), modificado_por: (PERM.yo() || {}).nombre || '' });
      PERM.auditar(lote, { tipo: 'rol', objetivo: 'matriz', objetivoNombre: 'Matriz de roles', cambios });
      await lote.commit(); sucio = false; M = null; pintarRoles(); estado(`Guardado: ${cambios.length} cambio${cambios.length === 1 ? '' : 's'}`);
    } catch (e) { estado(error(e), true); }
  }

  // ------------------------------------------------------------ Auditoría
  async function pintarAuditoria() {
    raiz().innerHTML = '<div class="admin-card"><h2>Auditoría de usuarios y permisos</h2><p class="pa-sub">Cada cambio de rol, permiso, estado o acceso queda aquí: quién, cuándo, a quién y qué cambió. No se puede editar ni borrar.</p><div id="pu-aud"><p class="pa-sub">Cargando…</p></div></div>';
    try {
      const s = await dismelecDb.collection('auditoria').orderBy('fecha', 'desc').limit(300).get();
      const l = s.docs.map((d) => d.data({ serverTimestamps: 'estimate' }));
      $('pu-aud').innerHTML = l.length ? `<div class="pa-scroll"><table class="pa-tabla pu-aud"><thead><tr><th>Fecha</th><th>Quién</th><th>A quién</th><th>Cambio</th></tr></thead><tbody>${l.map((x) => `<tr><td>${x.fecha && x.fecha.toDate ? x.fecha.toDate().toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</td><td>${E(x.porNombre)}</td><td>${E(x.objetivoNombre)}</td><td><ul>${(x.cambios || []).map((c) => `<li><b>${E(c.campo)}</b>: ${E(c.antes)} → ${E(c.despues)}</li>`).join('')}</ul></td></tr>`).join('')}</tbody></table></div>` : '<p class="py-vacio">Todavía no hay cambios registrados.</p>';
    } catch (e) { $('pu-aud').innerHTML = `<p class="pa-sub">${E(error(e))}</p>`; }
  }

  function enganchar() {
    $('pu-tabs').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-pu-tab]'); if (!b) return;
      if (sucio && tab === 'roles' && !confirm('Hay cambios sin guardar en los roles. ¿Salir de todas formas?')) return;
      if (tab === 'roles') { M = null; sucio = false; }
      tab = b.dataset.puTab; pintarTabs(); pintar();
    });
    raiz().addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.puEditar) { editar(b.dataset.puEditar, b.dataset.soloVer === '1'); return; }
      if (b.dataset.puRevocar) { revocar(b.dataset.puRevocar); return; }
      if (b.dataset.rol) { rolSel = b.dataset.rol; pintarRoles(); return; }
      if (b.dataset.pu === 'guardar-roles') { guardarRoles(); return; }
      if (b.dataset.pu === 'restablecer') { if (confirm(`¿Volver ${PERM.nombreRol(rolSel)} a los permisos iniciales? (Se aplica al guardar.)`)) { M[rolSel] = copia(PERM.BASE[rolSel]); sucio = true; pintarRoles(); } }
    });
    raiz().addEventListener('change', (ev) => {
      const t = ev.target; if (tab !== 'roles' || !t.dataset.m || !M) return;
      M[rolSel] = M[rolSel] || {}; M[rolSel][t.dataset.m] = M[rolSel][t.dataset.m] || {}; M[rolSel][t.dataset.m][t.dataset.a] = t.checked;
      sucio = true; const g = raiz().querySelector('[data-pu="guardar-roles"]'); if (g) g.disabled = false; estado('Cambios sin guardar');
    });
    const sel = $('admin-nuevo-rol'); if (sel) sel.addEventListener('change', pintarTabs);
  }
  return { iniciar, detener, mostrar: () => { pintarTabs(); pintar(); } };
})();
