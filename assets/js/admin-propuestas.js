// DISMELEC -- módulo "Propuestas y presupuestos" del panel privado.
// Cálculos: propuestas-core.js (PR). Archivos: propuestas-archivos.js.
// En Firestore todo vive en "comercial" (solo equipo, ver firestore.rules):
//   comercial/config                        valores por defecto y consecutivo
//   comercial/insumos_{mat|mo|eq|epp|tra}   lista de precios (JSON en un texto)
//   comercial/base/apus/{id}                biblioteca de APUs
//   comercial/base/propuestas/{id}          ficha para el listado
//     .../contenido/actual y v1, v2...      capítulos y textos (JSON)
// Cada propuesta guarda su copia de los APUs y precios: cambiar un precio
// de la lista no mueve una propuesta hasta usar "Actualizar precios".
const PP = (() => {
  const $ = (id) => document.getElementById(id);
  const E = PY.esc, ahora = () => firebase.firestore.FieldValue.serverTimestamp();
  const uid = () => Math.random().toString(36).slice(2, 10);
  const com = () => dismelecDb.collection('comercial'), apusRef = () => com().doc('base').collection('apus'), propsRef = () => com().doc('base').collection('propuestas');
  const raiz = () => $('modulo-propuestas');
  const error = (e) => (e && e.code === 'permission-denied' ? 'La base de datos no dio permiso. Falta publicar las reglas nuevas (firestore.rules) en Firebase.' : e && e.code && window.authMensajeError ? authMensajeError(e) : (e && e.message) || 'No se pudo completar.');
  const TABS = [['props', 'Propuestas'], ['apus', 'Biblioteca de APUs'], ['ins', 'Materiales y personal'], ['ajustes', 'Ajustes']];
  const PTABS = [['presu', 'Presupuesto y APUs'], ['datos', 'Datos y cliente'], ['textos', 'Condiciones'], ['pres', 'Presentación'], ['versiones', 'Versiones']];
  const vacio = () => Object.fromEntries(PR.ORDEN.map((t) => [t, []]));
  let yo = null, soltar = [], listo = false, faltan = null, fallo = '';
  let cfg = {}, ins = vacio(), de = {}, apus = [], props = [];
  let tab = 'props', ptab = 'presu', tipo = 'mat', tope = 150, marcados = new Set(), verIns = [];
  const f = { props: '', apus: '', ins: '', estado: '', grupo: '', clase: '', mun: '' };
  // P: propuesta abierta; U: APU abierto de la biblioteca; G: ajustes en edición
  let P = null, U = null, G = null, sel = '', cerrados = new Set(), ocupado = false;

  // ------------------------------------------------------------ datos
  function iniciar(usuario) {
    detener();
    yo = usuario;
    if (!listo) { listo = true; enganchar(); }
    if (!raiz().hidden) mostrar();
  }
  function detener() { soltar.forEach((x) => x()); soltar = []; faltan = null; fallo = ''; yo = null; P = U = G = null; ins = vacio(); de = {}; apus = []; props = []; cfg = {}; cerrarSug(); raiz().innerHTML = ''; }
  function mostrar() {
    if (!yo || faltan) return; // solo lee la base la primera vez que se abre el módulo
    faltan = new Set(['cfg', 'apus', 'props', ...PR.ORDEN]);
    raiz().innerHTML = '<div class="pa pp"><p class="py-vacio">Cargando…</p></div>';
    const oir = (k, ref, fn) => soltar.push(ref.onSnapshot((s) => { fn(s); if (faltan.has(k)) { faltan.delete(k); if (!faltan.size) pintar(); } else if (!faltan.size) repintar(k); if (k === 'props') dispatchEvent(new Event('dismelec-propuestas')); }, (e) => { fallo = error(e); if (faltan && faltan.size) pintarFallo(); }));
    oir('cfg', com().doc('config'), (s) => { cfg = s.data() || {}; ['eq', 'epp'].forEach((t) => { ins[t] = ins[t].map(alDia); }); indexar(); });
    PR.ORDEN.forEach((t) => oir(t, com().doc(`insumos_${t}`), (s) => { ins[t] = abrirLista(s.data()); if (PR.conDesgaste(t)) ins[t] = ins[t].map(alDia); indexar(); }));
    const docs = (s) => s.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }));
    oir('apus', apusRef(), (s) => { apus = docs(s).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo), 'es', { numeric: true })); });
    oir('props', propsRef(), (s) => { props = docs(s).sort((a, b) => String(b.numero).localeCompare(String(a.numero), 'es', { numeric: true })); });
  }
  function pintarFallo() { raiz().innerHTML = `<div class="pa pp"><div class="admin-card"><h2>No se pudo abrir el módulo</h2><p class="pa-sub">${E(fallo)}</p></div></div>`; faltan = null; soltar.forEach((x) => x()); soltar = []; }
  // Lista de precios <-> texto compacto
  const CI = ['id', 'cod', 'nombre', 'unidad', 'precio', 'prov', 'fecha', 'ant', 'sal', 'compra', 'vida']; // sal: solo personal, en salarios mínimos; compra y vida (meses): equipos y EPP. Se guardan por posición: lo nuevo, al final
  function indexar() { de = {}; PR.ORDEN.forEach((q) => ins[q].forEach((x) => { de[x.id] = { ...x, t: q }; })); }
  // Con precio de compra y vida útil, el precio siempre es el calculado
  const alDia = (x) => { const v = porVida(x); return v == null || v === x.precio ? x : { ...x, precio: v }; };
  function abrirLista(d) { try { return JSON.parse((d && d.datos) || '[]').map((v) => Object.fromEntries(CI.map((k, i) => [k, v[i] == null ? '' : v[i]]))); } catch (e) { return []; } }
  async function cambiarLista(t, fn, extra) {
    const ref = com().doc(`insumos_${t}`);
    await dismelecDb.runTransaction(async (tx) => {
      const l = fn(abrirLista((await tx.get(ref)).data())) , datos = JSON.stringify(l.map((x) => CI.map((k) => x[k] == null ? '' : x[k])));
      if (new Blob([datos]).size > 950000) throw new Error(`La lista de ${PR.TIPOS[t].hoja} es demasiado grande (${l.length} filas). Deja solo los insumos que usas.`);
      tx.set(ref, { datos, modificado_en: ahora(), modificado_por: yo.nombre });
      if (extra) extra(tx);
    });
  }
  const ajustes = () => ({ ...PR.AJUSTES, ...cfg, textos: { ...PR.AJUSTES.textos, ...(cfg.textos || {}) }, pres: { ...PR.AJUSTES.pres, ...(cfg.pres || {}) } });
  const per = () => ({ ...PR.PERSONAL, ...(cfg.personal || {}) });
  // Línea de la biblioteca {t,id,cant,rend} -> línea completa con su precio actual
  const completa = (l) => { const x = de[l.id]; return { t: l.t, id: l.id, cod: x ? x.cod : '', nombre: x ? x.nombre : 'Insumo eliminado de la lista', unidad: x ? x.unidad : '', precio: x ? x.precio : 0, cant: l.cant, rend: l.rend, ...(l.t === 'mo' ? { ded: PR.dedicacion(l) } : {}) }; };
  const costoApu = (a) => PR.apu((a.lineas || []).map(completa));
  const usos = (id) => apus.filter((a) => (a.lineas || []).some((l) => l.id === id));

  // ------------------------------------------------------------ piezas
  const sucio = () => (P && P.sucio) || (U && U.sucio) || (G && G.sucio);
  const salir = () => !sucio() || confirm('Hay cambios sin guardar. ¿Salir de todas formas?');
  const opciones = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${E(k)}"${k === v ? ' selected' : ''}>${E(t)}</option>`).join('');
  const seguro = (s) => encodeURIComponent(s);
  // Campo numérico: $ con miles, cantidades sin miles. d = 'p' precio, 'c' cantidad
  const campoN = (k, v, d, extra = '') => `<input type="text" inputmode="decimal" class="pp-n" data-k="${k}" data-n="${d}" value="${v === '' || v == null ? '' : d === 'p' ? PR.ver(v, 2) : PR.verCant(v)}" ${extra}>`;
  function estado(txt, malo) {
    const s = $('pp-estado'), b = $('pp-guardar');
    if (s) { s.textContent = txt || (sucio() ? 'Cambios sin guardar' : ''); s.className = malo ? 'admin-status err' : !txt && sucio() ? 'pa-pend' : 'admin-status ok'; }
    if (b) b.disabled = !sucio() || ocupado;
  }
  function ensuciar() { const x = P || U || G; if (x) x.sucio = true; if (P) incNuevas(); estado(); }

  // Incremento de materiales de UNA propuesta (precios volátiles). Solo cambia el
  // precio de las líneas de material de esta propuesta; no toca la lista de insumos
  // ni los APU de la biblioteca, y no se nombra en ningún documento. Cada línea
  // guarda en «inc» el % que lleva, para poder cambiarlo o quitarlo sin acumular.
  const r2 = (v) => Math.round(v * 100) / 100;
  const matsDe = (p) => { const o = []; (p.caps || []).forEach((c) => (c.items || []).forEach((it) => (it.lineas || []).forEach((l) => { if (l.t === 'mat') o.push(l); }))); return o; };
  const incDe = (p) => matsDe(p).reduce((a, l) => Math.max(a, PR.n0(l.inc)), 0);
  const conInc = (l, pct) => { const base = PR.n0(l.precio) / (1 + PR.n0(l.inc) / 100); l.precio = r2(base * (1 + pct / 100)); if (pct) l.inc = pct; else delete l.inc; };
  function incNuevas() { const pct = incDe(P); if (pct) matsDe(P).forEach((l) => { if (PR.n0(l.inc) !== pct) conInc(l, pct); }); }
  async function incrementarMat() {
    const ls = matsDe(P);
    if (!ls.length) { estado('Esta propuesta no tiene materiales.'); return; }
    const act = incDe(P), suma = (p) => PR.propuesta(p).total;
    const prueba = (pct) => { const c = JSON.parse(JSON.stringify(P.caps)), q = { ...P, caps: c }; matsDe(q).forEach((l) => conInc(l, pct)); return suma(q); };
    const op = (v, t) => `<label class="pp-cz-op"><input type="radio" name="pct" value="${v}"${act === v || (v === 'otro' && act && ![20, 25].includes(act)) ? ' checked' : ''}> <span>${t}</span></label>`;
    const r = await dialogo({ titulo: 'Incrementar precios de materiales', sub: `Solo en esta propuesta · ${ls.length} ${ls.length === 1 ? 'línea' : 'líneas'} de material`, ancho: 520, ok: 'Aplicar',
      cuerpo: `<p class="pa-sub">Sube el precio de los materiales para cubrir la variación de precios. No cambia la lista de insumos ni los APU, y en el PDF o Excel solo se ven los precios ya incrementados.${act ? ` Ahora tiene <b>+${PR.ver(act)} %</b>.` : ''}</p>
        ${op(20, '<b>+20 %</b>')}${op(25, '<b>+25 %</b>')}${op('otro', `Otro: <input type="number" name="otro" min="1" max="300" step="0.5" value="${act && ![20, 25].includes(act) ? act : ''}" style="width:80px;display:inline-block"> %`)}${act ? op(0, 'Quitar el incremento (volver a los precios sin incremento)') : ''}
        <p class="pp-inc-tot">Valor total: <span data-inc-de>${PY.plata(suma(P))}</span> → <strong data-inc-a>${PY.plata(suma(P))}</strong></p>`,
      alAbrir: (d) => {
        const ver = () => { const v = (d.querySelector('[name=pct]:checked') || {}).value, pct = v === 'otro' ? PR.n0(d.querySelector('[name=otro]').value) : PR.n0(v); d.querySelector('[data-inc-a]').textContent = v == null ? '—' : PY.plata(prueba(pct)); };
        d.querySelector('[name=otro]').addEventListener('focus', () => { d.querySelector('[name=pct][value=otro]').checked = true; ver(); });
        d.addEventListener('input', ver); d.addEventListener('change', ver); if (!d.querySelector('[name=pct]:checked')) d.querySelector('[name=pct]').checked = true; ver();
      } });
    if (!r) return;
    const pct = r.pct === 'otro' ? PR.n0(r.otro) : PR.n0(r.pct);
    if (r.pct === 'otro' && !(pct > 0)) { estado('Escribe el porcentaje.', true); return; }
    ls.forEach((l) => conInc(l, pct));
    cerrados = new Set(); ensuciar(); pintar();
    estado(pct ? `Materiales con +${PR.ver(pct)} % en esta propuesta. Recuerda guardar.` : 'Se quitó el incremento de los materiales. Recuerda guardar.');
  }

  function dialogo({ titulo, sub = '', cuerpo, ok = 'Aceptar', ancho = 520, alAbrir }) {
    return new Promise((res) => {
      const d = document.createElement('dialog');
      d.className = 'admin-elegir pa pp pp-dlg'; d.style.width = `min(${ancho}px,94vw)`;
      d.innerHTML = `<form method="dialog"><header><h2>${titulo}</h2>${sub ? `<p>${sub}</p>` : ''}</header><div class="admin-elegir-l">${cuerpo}</div><footer><p></p><button class="btn btn-outline-dark btn-sm" value="no" formnovalidate>Cancelar</button>${ok ? `<button class="btn btn-primary btn-sm" value="si">${ok}</button>` : ''}</footer></form>`;
      document.body.append(d);
      d.addEventListener('close', () => { const r = d.returnValue === 'si' ? Object.fromEntries(new FormData(d.querySelector('form'))) : null; d.remove(); res(r); });
      if (ok) d.querySelector('form').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); d.querySelector('[value=si]').click(); } });
      d.returnValue = 'no'; d.showModal();
      const p = d.querySelector('.admin-elegir-l input,.admin-elegir-l select,.admin-elegir-l textarea');
      if (p) { p.focus(); if (p.select) p.select(); }
      if (alAbrir) alAbrir(d);
    });
  }
  const campo = (n, t, v = '', x = '') => `<label>${t}<input name="${n}" value="${E(v)}" ${x}></label>`;

  // Reparto del costo por grupo: barra y leyenda con valores
  function barra(s) {
    const g = PR.ORDEN.filter((t) => s[t] > 0);
    if (!g.length) return '';
    const tot = g.reduce((a, t) => a + s[t], 0);
    return `<div class="pp-mezcla" aria-hidden="true">${g.map((t) => `<i class="t-${t}" style="flex:${s[t] / tot}" title="${PR.TIPOS[t].t}: ${PY.plata(s[t])} (${PY.pct(100 * s[t] / tot, 1)})"></i>`).join('')}</div>
      <div class="pp-ley">${g.map((t) => `<span><i class="t-${t}"></i>${PR.TIPOS[t].corto} <b>${PY.pct(100 * s[t] / tot, s[t] / tot < 0.01 ? 1 : 0)}</b></span>`).join('')}</div>`;
  }

  // ------------------------------------------------------------ pintar
  function pintar() {
    cerrarSug();
    if (!faltan || faltan.size) return;
    if (P) { pintarPropuesta(); return; }
    const acc = { props: '<button type="button" class="btn btn-primary btn-sm" data-a="nueva">Nueva propuesta</button>',
      apus: '<button type="button" class="btn btn-primary btn-sm" data-a="apu-nuevo">Crear APU</button>',
      ins: '<button type="button" class="btn btn-outline-dark btn-sm" data-a="plantilla">Descargar plantilla</button><label class="btn btn-outline-dark btn-sm pp-subir">Cargar Excel<input type="file" id="pp-excel" accept=".xlsx,.xlsm" hidden></label><label class="btn btn-outline-dark btn-sm pp-subir" title="Solo para cotizaciones en PDF de Internacional de Eléctricos (valores sin IVA): actualiza precios y crea los materiales nuevos">Cotización Internacional de Eléctricos (PDF)<input type="file" id="pp-cotiz" accept=".pdf,application/pdf" hidden></label><button type="button" class="btn btn-primary btn-sm" data-a="ins-nuevo">Agregar</button>',
      ajustes: '<button type="button" class="btn btn-primary btn-sm" id="pp-guardar" data-a="ajustes-guardar">Guardar</button>' }[tab];
    raiz().innerHTML = `<div class="pa pp"><h1 class="solo-lector">Propuestas y presupuestos</h1>
      <div class="admin-tabs con-acc">${TABS.map(([k, t]) => `<button type="button" class="admin-tab-btn${k === tab ? ' active' : ''}" data-tab="${k}">${t}</button>`).join('')}<div class="der"><span id="pp-estado"></span>${acc}</div></div><div id="pp-cuerpo"></div></div>`;
    ({ props: pintarLista, apus: pintarApus, ins: pintarIns, ajustes: pintarAjustes })[tab]();
    estado();
  }
  const C = (h) => { $('pp-cuerpo').innerHTML = h; };
  // Llegó un cambio de la base: no tocar lo que se está escribiendo
  function repintar(k) {
    const a = document.activeElement, en = a && raiz().contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName);
    if (P) return;
    if (tab === 'props') { if (k === 'props') { if (en) { filasLista(); completarIndirectos(); } else pintarLista(); } } else if (tab === 'apus') { if (!U || !U.sucio) { if (U && U.id && !en) { const x = apus.find((q) => q.id === U.id); U = x ? abrirApu(x) : null; pintarPanelApu(); } } filasApus(); } else if (tab === 'ins') { if (en && a.closest('#pp-ins')) refrescarIns(); else pintarIns(); }
  }

  // ------------------------------------------------------------ listado de propuestas
  const vence = (p) => (p.estado === 'enviada' && PR.n0(p.vigencia) && PY.esIso(p.fecha) ? PY.iso(PY.ms(p.fecha) + PR.n0(p.vigencia) * 864e5) : '');
  // Tipo de propuesta: con APUs o con el precio escrito por actividad
  const CLASES = { completa: 'Presupuesto por APU', sencilla: 'Cotización por actividad' };
  const claseDe = (p) => (p.simple ? 'sencilla' : 'completa'), munDe = (p) => String((p.contacto || {}).municipio || '').trim();
  const municipios = (l) => [...new Map(l.filter(Boolean).map((m) => [PR.norma(m), m])).values()].sort((a, b) => a.localeCompare(b, 'es'));
  const pasa = (p) => (!f.clase || claseDe(p) === f.clase) && (!f.mun || (f.mun === '-' ? !munDe(p) : PR.norma(munDe(p)) === f.mun));
  function pintarLista() {
    const ms = municipios(props.map(munDe));
    if (f.mun && f.mun !== '-' && !ms.some((m) => PR.norma(m) === f.mun)) f.mun = '';
    const cuenta = (e) => props.filter((p) => p.estado === e && pasa(p));
    C(`<div class="pp-kpis">${Object.entries(PR.ESTADOS).map(([k, t]) => { const l = cuenta(k); return `<button type="button" data-estado="${k}" aria-pressed="${f.estado === k}"><span>${t}${k === 'borrador' ? '' : 's'}</span><strong>${l.length}</strong><small>${PY.plataM(l.reduce((s, p) => s + PR.n0(p.total), 0))}</small></button>`; }).join('').replace('Borrador</span>', 'Borradores</span>')}</div>
      <div class="admin-card pa-scroll"><div class="pp-filtros"><input type="search" class="pa-buscar" data-filtro="props" placeholder="Buscar número, título, cliente o municipio" value="${E(f.props)}"><select data-fsel="clase" aria-label="Tipo de propuesta"><option value="">Todos los tipos</option>${opciones(CLASES, f.clase)}</select><select data-fsel="mun" aria-label="Municipio"><option value="">Todos los municipios</option>${ms.map((m) => `<option value="${E(PR.norma(m))}"${PR.norma(m) === f.mun ? ' selected' : ''}>${E(m)}</option>`).join('')}${props.some((p) => !munDe(p)) ? `<option value="-"${f.mun === '-' ? ' selected' : ''}>Sin municipio</option>` : ''}</select></div><div id="pp-filas"></div></div>`);
    filasLista(); completarIndirectos();
  }
  // Borra la propuesta con todas sus versiones. Si ya se volvió proyecto, el proyecto queda
  async function borrarPropuesta(p) {
    if (!confirm(`¿Eliminar la propuesta ${p.numero}, «${p.titulo}», con todas sus versiones? No se puede deshacer. Si ya tiene un proyecto creado, el proyecto no se borra.`)) return false;
    const ref = propsRef().doc(p.id), lote = dismelecDb.batch();
    (await ref.collection('contenido').get()).docs.forEach((d) => lote.delete(d.ref));
    lote.delete(ref); await lote.commit(); return true;
  }
  // Costo indirecto (AIU). Las propuestas guardadas antes de tener este dato se
  // leen una vez y se calcula; no se modifica nada en la base.
  const indirectos = new Map(), claveInd = (p) => `${p.id}|${p.rev || 0}`;
  const indirecto = (p) => (p.indirecto != null ? p.indirecto : indirectos.get(claveInd(p)));
  async function completarIndirectos() {
    const l = props.filter((p) => p.indirecto == null && !indirectos.has(claveInd(p)));
    if (!l.length) return;
    l.forEach((p) => indirectos.set(claveInd(p), null));
    await Promise.all(l.map(async (p) => { try { const c = PR.propuesta({ caps: [], ...JSON.parse(((await propsRef().doc(p.id).collection('contenido').doc('actual').get()).data() || {}).datos || '{}') }); indirectos.set(claveInd(p), c.a + c.i + c.u); } catch (e) { console.error(e); indirectos.delete(claveInd(p)); } }));
    if (!P && tab === 'props') filasLista();
  }
  function filasLista() {
    const c = $('pp-filas'); if (!c) return;
    const ver = props.filter((p) => (!f.estado || p.estado === f.estado) && pasa(p) && PR.coincide(f.props, p.numero, p.titulo, p.cliente, munDe(p))), hoy = PY.hoy();
    c.innerHTML = ver.length ? `<table class="pa-tabla pa-lista"><thead><tr><th>Número</th><th>Propuesta</th><th>Tipo</th><th>Municipio</th><th>Fecha</th><th>Estado</th><th class="n">Costo directo</th><th class="n" title="Administración, imprevistos y utilidad">Costo indirecto</th><th class="n" title="Con descuento e IVA">Valor total</th><th></th></tr></thead><tbody>${ver.map((p) => {
      const v = vence(p), tarde = v && v < hoy;
      return `<tr data-abrir="${E(p.id)}"><td>${E(p.numero)}${p.version > 1 ? `<small>Versión ${E(p.version)}</small>` : ''}</td><td><strong>${E(p.titulo)}</strong><small>${E(p.cliente || 'Sin cliente')}</small></td><td>${CLASES[claseDe(p)]}</td><td>${E(munDe(p))}</td><td>${PY.fLarga(p.fecha)}${v ? `<small${tarde ? ' style="color:#c0392b"' : ''}>${tarde ? 'Venció' : 'Vence'} el ${PY.fCorta(v)}</small>` : ''}</td>
        <td><span class="py-chip pp-${p.estado}">${PR.ESTADOS[p.estado] || ''}</span></td><td class="n">${PY.plata(p.directo)}</td><td class="n">${indirecto(p) == null ? '' : PY.plata(indirecto(p))}</td><td class="n"><strong>${PY.plata(p.total)}</strong></td><td class="n"><button type="button" class="pc-mini" data-duplicar="${E(p.id)}">Duplicar</button> <button type="button" class="pc-mini py-borrar" data-prop-borrar="${E(p.id)}">Eliminar</button></td></tr>`;
    }).join('')}</tbody></table>` : `<p class="py-vacio">${props.length ? 'Ninguna propuesta coincide.' : 'Todavía no hay propuestas. Crea la primera con «Nueva propuesta».'}</p>`;
  }

  async function numeroNuevo() {
    const ref = com().doc('config'), anio = PY.hoy().slice(0, 4);
    return dismelecDb.runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data() || {}, n = PR.n0((d.consecutivo || {})[anio]) + 1;
      tx.set(ref, { consecutivo: { [anio]: n } }, { merge: true });
      return `${d.prefijo || PR.AJUSTES.prefijo}-${anio}-${String(n).padStart(3, '0')}`;
    });
  }
  const nombresClientes = () => [...new Set([...props.map((p) => p.cliente), ...PA.proyectos().map((p) => (p.datos || {}).cliente)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const listaClientes = () => `<datalist id="pp-clientes">${nombresClientes().map((n) => `<option value="${E(n)}">`).join('')}</datalist><datalist id="pp-municipios">${municipios([...props.map(munDe), ...PA.proyectos().map((p) => String((p.datos || {}).municipio || '').trim())]).map((n) => `<option value="${E(n)}">`).join('')}</datalist>`;
  const renglon = () => ({ id: uid(), apu: '', cod: '', nombre: '', unidad: 'und', cant: 1, precio: 0 });
  // simple: propuesta de renglones con valor escrito a mano, sin APUs
  async function nueva() {
    const clase = (v, t, s, x = '') => `<label><input type="radio" name="clase" value="${v}"${x}><span><strong>${t}</strong><small>${s}</small></span></label>`;
    const r = await dialogo({ titulo: 'Nueva propuesta', ok: 'Crear', alAbrir: (d) => d.querySelector('[name=titulo]').focus(), cuerpo: `<div class="pp-clase" role="radiogroup" aria-label="Tipo de propuesta">${clase('completa', 'Completa', `${CLASES.completa}. Incluye APUs.`, ' checked')}${clase('sencilla', 'Sencilla', `${CLASES.sencilla}. Digitas el precio de cada una.`)}</div><div class="pa-campos pp-uno">${campo('titulo', 'Nombre del proyecto u obra', '', 'required maxlength="200" placeholder="Subestación 112,5 kVA, Planta Norte"')}${campo('cliente', 'Cliente', '', 'maxlength="140" list="pp-clientes"')}${campo('municipio', 'Municipio', '', 'maxlength="80" list="pp-municipios"')}</div>${listaClientes()}` });
    if (!r || !r.titulo.trim()) return;
    const simple = r.clase === 'sencilla', a = ajustes(), ant = props.find((p) => p.cliente && p.cliente === r.cliente.trim());
    const p = { titulo: r.titulo.trim(), cliente: { ...((ant && ant.contacto) || {}), nombre: r.cliente.trim(), municipio: r.municipio.trim() || ((ant && ant.contacto) || {}).municipio || '' }, vigencia: a.vigencia, a: a.a, i: a.i, u: a.u, iva: a.iva, ivaSobre: a.ivaSobre, textos: { ...a.textos }, caps: [{ nombre: 'Obras eléctricas', items: [] }], descarga: {} };
    if (simple) Object.assign(p, { simple: true, a: 0, i: 0, u: 0, ivaSobre: 'no', caps: [{ nombre: '', items: [renglon()] }] });
    await crear(p);
    if (simple) foco('P.caps.0.items.0.nombre');
  }
  async function crear(p) {
    const ref = propsRef().doc();
    P = { ...p, id: ref.id, numero: await numeroNuevo(), version: 1, estado: 'borrador', fecha: PY.hoy(), rev: 0, proyecto: '', sucio: true };
    ptab = 'presu'; sel = ''; cerrados = new Set();
    await guardar(); pintar();
  }
  const CUERPO = ['cliente', 'subtitulo', 'ejecucion', 'equipo', 'a', 'i', 'u', 'desc', 'iva', 'ivaSobre', 'textos', 'caps', 'descarga', 'simple', 'pres'];
  const cuerpoDe = (p) => JSON.stringify(Object.fromEntries(CUERPO.map((k) => [k, p[k]])));
  async function traer(id) {
    const ref = propsRef().doc(id), [a, b] = await Promise.all([ref.get(), ref.collection('contenido').doc('actual').get()]);
    if (!a.exists) throw new Error('Esa propuesta ya no existe.');
    const d = a.data();
    return { vigencia: d.vigencia, textos: {}, caps: [], descarga: {}, cliente: {}, ...JSON.parse((b.data() || {}).datos || '{}'), id, titulo: d.titulo, numero: d.numero, version: d.version || 1, estado: d.estado, fecha: d.fecha, rev: d.rev || 0, proyecto: d.proyecto || '', sucio: false };
  }
  async function abrir(id) { if (!salir()) return; U = G = null; P = await traer(id); ptab = 'presu'; sel = ''; cerrados = new Set(); pintar(); raiz().scrollIntoView({ block: 'start' }); }
  async function guardar() {
    if (!String(P.titulo || '').trim()) { ptab = P.simple ? 'presu' : 'datos'; pintar(); estado('Escribe el nombre de la propuesta.', true); return false; }
    const p = P, c = PR.propuesta(p), datos = cuerpoDe(p), ref = propsRef().doc(p.id);
    if (new Blob([datos]).size > 950000) { estado('La propuesta es demasiado grande. Divídela en dos.', true); return false; }
    ocupado = true; p.sucio = false; estado('Guardando...');
    try {
      const rev = await dismelecDb.runTransaction(async (tx) => {
        const x = (await tx.get(ref)).data();
        if (x && (x.rev || 0) !== p.rev) throw new Error('Otra persona guardó cambios en esta propuesta. Ciérrala y vuelve a abrirla.');
        tx.set(ref, { numero: p.numero, titulo: p.titulo.trim(), cliente: (p.cliente.nombre || '').trim(), contacto: p.cliente, fecha: p.fecha, vigencia: PR.n0(p.vigencia), estado: p.estado, version: p.version, total: c.total, directo: c.directo, indirecto: c.a + c.i + c.u, proyecto: p.proyecto || '', simple: !!p.simple, rev: p.rev + 1, modificado_en: ahora(), modificado_por: yo.nombre });
        tx.set(ref.collection('contenido').doc('actual'), { datos });
        return p.rev + 1;
      });
      p.rev = rev; ocupado = false; if (P === p) estado(p.sucio ? '' : 'Guardado');
      return true;
    } catch (e) { ocupado = false; p.sucio = true; if (P === p) estado(error(e), true); return false; }
  }

  // ------------------------------------------------------------ propuesta abierta
  const item = (s = sel) => { const [i, j] = s.split('.').map(Number); return s && P && P.caps[i] ? P.caps[i].items[j] : null; };
  const lineas = () => (P ? (item() || {}).lineas : U && U.lineas);
  const rutaLineas = () => (P ? `P.caps.${sel.split('.').join('.items.')}.lineas` : 'U.lineas');
  function pintarPropuesta() {
    const e = P.estado;
    raiz().innerHTML = `<div class="pa pp"><div class="pa-cab"><button type="button" class="btn btn-outline-dark btn-sm" data-a="volver">Propuestas</button><h1 id="pp-titulo">${E(P.numero)} · ${E(P.titulo)}</h1><button type="button" class="py-chip pp-version" data-ptab="versiones" title="Estás trabajando en esta versión. Clic para ver las demás">Versión ${E(P.version)}</button>
      <div class="der"><span id="pp-estado"></span><button type="button" class="btn btn-outline-dark btn-sm" data-a="descargar">${P.simple ? 'Descargar PDF' : 'Descargar PDF o Excel'}</button><button type="button" class="btn btn-primary btn-sm" id="pp-guardar" data-a="guardar">Guardar</button></div></div>
      <div class="pp-franja"><div><span>Valor total</span><strong data-v="tot"></strong></div>${P.simple ? '<div><span>Subtotal</span><strong data-v="dir"></strong></div>' : '<div><span>Costo directo</span><strong data-v="dir"></strong></div><div><span data-v="aiut"></span><strong data-v="aiu"></strong></div>'}<div><span>IVA</span><strong data-v="iva"></strong></div><div><span>${P.simple ? 'Renglones' : 'Actividades'}</span><strong data-v="n"></strong></div>
        <div><label>Estado<select data-k="P.estado">${opciones(PR.ESTADOS, e)}</select></label></div></div>
      <div id="pp-nota"></div>
      <div class="admin-tabs">${(P.simple ? [['presu', 'Propuesta'], PTABS[3], PTABS[4]] : PTABS).map(([k, t]) => `<button type="button" class="admin-tab-btn${k === ptab ? ' active' : ''}" data-ptab="${k}">${t}</button>`).join('')}</div><div id="pp-cuerpo"></div></div>`;
    ({ presu: pintarPresu, datos: pintarDatos, textos: pintarTextos, pres: pintarPres, versiones: pintarVersiones })[ptab]();
    nota(); refrescar(); estado();
  }
  function nota() {
    const h = P.estado === 'aprobada' ? (P.proyecto ? '<span>Ya tiene su proyecto creado.</span><button type="button" class="btn btn-outline-dark btn-sm" data-a="ver-proyecto">Abrir el proyecto</button>' : '<span>Propuesta aprobada. Puedes pasarla a Proyectos con el cliente y el presupuesto ya cargados.</span><button type="button" class="btn btn-primary btn-sm" data-a="crear-proyecto">Crear proyecto</button>')
      : P.estado === 'enviada' ? '<span>Esta versión ya se envió. Si el cliente pide cambios, crea una versión nueva para conservar la enviada.</span><button type="button" class="btn btn-outline-dark btn-sm" data-a="version">Crear versión nueva</button>' : '';
    $('pp-nota').innerHTML = h && `<div class="pp-nota">${h}</div>`;
  }
  const totales = () => `<table class="pp-totales"><tbody>
        <tr><td>${P.simple ? 'Subtotal' : 'Costo directo'}</td><td></td><td class="n" data-v="dir"></td></tr>
        ${[['a', 'Administración'], ['i', 'Imprevistos'], ['u', 'Utilidad']].map(([k, t]) => `<tr><td>${t}</td><td>${campoN(`P.${k}`, P[k], 'c', `aria-label="${t}, porcentaje"`)} %</td><td class="n" data-v="x${k}"></td></tr>`).join('')}
        <tr><td>Descuento comercial</td><td>${campoN('P.desc', P.desc, 'c', 'aria-label="Descuento, porcentaje"')} %</td><td class="n" data-v="desc"></td></tr>
        <tr><td><select data-k="P.ivaSobre" aria-label="Cómo se calcula el IVA">${opciones({ utilidad: 'IVA sobre la utilidad', total: 'IVA sobre el total', no: 'Sin IVA' }, P.ivaSobre)}</select></td><td>${campoN('P.iva', P.iva, 'c', 'aria-label="IVA, porcentaje"')} %</td><td class="n" data-v="iva"></td></tr></tbody>
        <tfoot><tr><td colspan="2">Valor total</td><td class="n" data-v="tot"></td></tr></tfoot></table>`;
  // Propuesta sencilla: renglones y total a la izquierda; cliente y condiciones a la derecha
  function pintarSimple() {
    C(`<div class="pp-dos"><div class="admin-card pp-izq"><div id="pp-arbol"></div>
      <div class="pp-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="renglon">Agregar renglón</button></div>
      <div class="pp-cierre"><p class="pa-sub">Si el valor ya incluye todo, deja los porcentajes en cero. Lo que esté en cero no sale en el PDF.</p>${totales()}</div></div>
      <div class="admin-card pp-der">${camposDatos()}<h2 class="pp-tit">Cliente</h2>${camposCliente()}<h2 class="pp-tit">Condiciones</h2>${cajasTexto('P.textos', P.textos)}
      <div class="pp-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="duplicar">Duplicar</button><button type="button" class="btn btn-outline-dark btn-sm" data-a="completa" title="Conserva los renglones y permite armar sus APUs">Pasar a presupuesto con APUs</button><button type="button" class="btn btn-outline-dark btn-sm" style="color:#c0392b" data-a="eliminar">Eliminar</button></div></div></div>`);
    pintarArbol();
  }
  const tablaSimple = () => { const l = P.caps[0].items; return `<table class="pa-tabla pp-arbol"><thead><tr><th>Descripción</th><th style="width:60px">Unidad</th><th class="n" style="width:70px">Cantidad</th><th class="n" style="width:116px">Vr. unitario</th><th class="n" style="width:112px">Vr. total</th><th style="width:62px"></th></tr></thead><tbody>${l.map((it, j) => { const r = `P.caps.0.items.${j}`; return `<tr><td><div class="pp-cap"><b>${j + 1}</b><textarea rows="1" data-k="${r}.nombre" maxlength="300" placeholder="Qué se ofrece" aria-label="Descripción del renglón ${j + 1}">${E(it.nombre)}</textarea></div></td><td><input type="text" data-k="${r}.unidad" value="${E(it.unidad)}" maxlength="20" aria-label="Unidad"></td><td>${campoN(`${r}.cant`, it.cant, 'c', 'aria-label="Cantidad"')}</td><td>${campoN(`${r}.precio`, it.precio, 'p', 'aria-label="Valor unitario"')}</td><td class="n" data-v="v0.${j}"></td><td class="n pp-acc">${flechas(`it|0|${j}`, j > 0, j < l.length - 1)}</td></tr>`; }).join('')}</tbody></table>`; };
  // Estructura a la izquierda, desglose del APU a la derecha
  function pintarPresu() {
    if (P.simple) { pintarSimple(); return; }
    C(`<div class="pp-dos"><div class="admin-card pp-izq"><div id="pp-arbol"></div>
      <div class="pp-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="cap">Agregar capítulo</button><button type="button" class="btn btn-outline-dark btn-sm" data-a="subcap" title="Va en el capítulo de la actividad elegida, o en el último">Agregar subcapítulo</button><button type="button" class="btn btn-outline-dark btn-sm" data-a="precios">Actualizar precios</button><button type="button" class="btn btn-outline-dark btn-sm" data-a="inc-mat" title="Sube el precio de los materiales solo en esta propuesta">Incrementar materiales %</button></div>
      <div class="pp-cierre"><div id="pp-mezcla" data-h="mezcla"></div>${totales()}</div></div>
      <div class="admin-card pp-der" id="pp-panel"></div></div>`);
    pintarArbol(); pintarPanel();
  }
  function pintarArbol() {
    if (P.simple) { $('pp-arbol').innerHTML = tablaSimple(); refrescar(); return; }
    $('pp-arbol').innerHTML = `<table class="pa-tabla pp-arbol"><thead><tr><th>Actividad</th><th style="width:54px">Unidad</th><th class="n" style="width:66px">Cantidad</th><th class="n" style="width:94px">Vr. unitario</th><th class="n" style="width:106px">Vr. total</th><th style="width:62px"></th></tr></thead>
      ${P.caps.map((c, i) => { const cerrado = cerrados.has(c), e = PR.esquema(c, i), ult = P.caps.length - 1;
        const fila = ({ j, n }) => { const it = c.items[j]; return `<tr data-sel="${i}.${j}" class="it${sel === `${i}.${j}` ? ' sel' : ''}${it.sub && n.split('.').length > 2 ? ' hijo' : ''}"><td><div class="pp-cap"><b>${n}</b><textarea rows="1" data-k="P.caps.${i}.items.${j}.nombre" maxlength="300" aria-label="Actividad ${n}">${E(it.nombre)}</textarea></div></td><td><input type="text" data-k="P.caps.${i}.items.${j}.unidad" value="${E(it.unidad)}" maxlength="20" aria-label="Unidad"></td><td>${campoN(`P.caps.${i}.items.${j}.cant`, it.cant, 'c', 'aria-label="Cantidad"')}</td>
          <td class="n" data-v="u${i}.${j}"></td><td class="n" data-v="v${i}.${j}"></td><td class="n pp-acc">${flechas(`it|${i}|${j}`, i + j > 0, i < ult || j < c.items.length - 1 || (!!e.subs.length && n.split('.').length < 3))}</td></tr>`; };
        const mas = (id, n) => `<tr class="mas${id ? ' hijo' : ''}"><td colspan="6"><input type="text" class="pp-bus" data-busca="apu|${i}${id ? `|${E(id)}` : ''}" placeholder="Agregar actividad${id ? ` a ${n}` : ''}: busca un APU o escribe una nueva" autocomplete="off" aria-label="Agregar actividad a ${n}"></td></tr>`;
        const sub = (s) => { const ab = !cerrados.has(c.subs[s.k]); return `<tr class="sub"><td colspan="4"><div class="pp-cap"><button type="button" class="pp-flecha" data-plegar="${i}|${s.k}" aria-expanded="${ab}" title="${ab ? 'Cerrar' : 'Abrir'} subcapítulo"></button><b>${s.n}</b><textarea rows="1" data-k="P.caps.${i}.subs.${s.k}.nombre" maxlength="200" placeholder="Nombre del subcapítulo" aria-label="Nombre del subcapítulo ${s.n}">${E(s.nombre)}</textarea></div></td><td class="n" data-v="s${i}.${s.k}"></td><td class="n pp-acc">${flechas(`sub|${i}|${s.k}`, i + s.k > 0, i < ult || s.k < e.subs.length - 1)}</td></tr>${ab ? s.items.map(fila).join('') + mas(s.id, s.n) : ''}`; };
        return `<tbody data-cap="${i}"><tr class="cap"><td colspan="4"><div class="pp-cap"><button type="button" class="pp-flecha" data-plegar="${i}" aria-expanded="${!cerrado}" title="${cerrado ? 'Abrir' : 'Cerrar'} capítulo"></button><b>${i + 1}</b><textarea rows="1" data-k="P.caps.${i}.nombre" maxlength="200" placeholder="Nombre del capítulo" aria-label="Nombre del capítulo ${i + 1}">${E(c.nombre)}</textarea><button type="button" class="pp-mas-sub" data-subcap="${i}" title="Agregar un subcapítulo a este capítulo">+ Subcapítulo</button></div></td><td class="n" data-v="c${i}"></td><td class="n pp-acc">${flechas(`cap|${i}`, i > 0, i < P.caps.length - 1)}</td></tr>
        ${cerrado ? '' : e.sueltos.map(fila).join('') + mas('', i + 1) + e.subs.map(sub).join('')}</tbody>`; }).join('')}</table>`;
    refrescar();
  }
  const flechas = (k, sube, baja) => `<button type="button" class="pa-x mv" data-mover="${k}|-1" title="Subir"${sube ? '' : ' disabled'}>↑</button><button type="button" class="pa-x mv" data-mover="${k}|1" title="Bajar"${baja ? '' : ' disabled'}>↓</button><button type="button" class="pa-x" data-quitar="${k}" title="Quitar">×</button>`;
  function elegir(s) {
    if (s === sel) return;
    sel = s;
    document.querySelectorAll('#pp-arbol tr.it').forEach((r) => r.classList.toggle('sel', r.dataset.sel === s));
    pintarPanel();
  }
  function pintarPanel() {
    const it = item(), c = $('pp-panel');
    if (!c) return;
    if (!it) { c.innerHTML = `<div class="pp-vacio"><strong>Desglose del APU</strong><p>${P.caps.some((q) => q.items.length) ? 'Elige una actividad para ver y cambiar sus materiales, personal, equipos y rendimientos.' : 'Agrega la primera actividad: escribe en el campo del capítulo y elige un APU de la biblioteca, o escribe una nueva.'}</p></div>`; return; }
    const r = `P.caps.${sel.split('.').join('.items.')}`, [i, j] = sel.split('.').map(Number), bib = apus.find((a) => a.id === it.apu);
    const cab = `<div class="pp-dcab"><div><small>${PR.numeros(P.caps[i], i)[j]}${it.cod ? ` · ${E(it.cod)}` : ''}</small><strong data-v="nom"></strong></div><div><small>Por <span data-v="uni"></span></small><strong data-v="T"></strong></div></div>`;
    c.innerHTML = it.lineas ? `${cab}${tablaLineas(true)}<div class="pp-pie">${bib ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="apu-traer" title="Cambia esta copia por el APU de la biblioteca">Restaurar de la biblioteca</button>' : ''}<button type="button" class="btn btn-outline-dark btn-sm" data-a="apu-a-biblioteca">Guardar en la biblioteca</button></div><p class="pa-sub">Los cambios de aquí solo afectan esta propuesta.</p>`
      : `${cab}<div class="pa-campos"><label>Valor unitario, costo directo${campoN(`${r}.precio`, it.precio, 'p')}</label></div><p class="pa-sub" style="margin:8px 0">Esta actividad tiene el valor escrito a mano. Puedes armar su APU para calcularlo con materiales, personal y equipos.</p><button type="button" class="btn btn-primary btn-sm" data-a="armar">Armar el APU</button>`;
    refrescar();
  }
  // Tabla de insumos, la misma para una propuesta y para la biblioteca. En la
  // biblioteca el precio viene de la lista y no se edita aquí.
  let rendFila = null; // lista de líneas que se está editando con rendimiento por fila
  function tablaLineas(conPrecio) {
    const l = lineas(), r = rutaLineas(), porFila = rendFila === l || (comun(l) === '' && conRend(l).length > 0), c5 = porFila ? 5 : 4;
    return `<div data-h="barra"></div><div class="pp-rend"><label title="Cuántas unidades de esta actividad se hacen en un día. Vale para todo el personal, los equipos y el transporte">Rendimiento <input type="text" inputmode="decimal" class="pp-n" data-rend data-n="c"> <span data-v="uni"></span> por día</label><label class="der"><input type="checkbox" data-rendfila${porFila ? ' checked' : ''}> Distinto por fila</label></div><div class="pa-scroll"><table class="pa-tabla pp-apu"><thead><tr><th>Insumo</th><th style="width:54px">Und</th><th class="n" style="width:82px">Precio</th><th class="n" style="width:58px">Cantidad</th>${porFila ? '<th class="n" style="width:58px">Rend.</th>' : ''}<th class="n" style="width:82px">Valor</th><th style="width:22px"></th></tr></thead>
      ${PR.ORDEN.map((t) => { const T = PR.TIPOS[t]; return `<tbody><tr class="gr">${t === 'mo' ? `<td><i class="t-mo"></i>${T.t}</td><td class="n" title="Qué parte de su tiempo le dedica cada persona a esta actividad">Dedic. %</td><td class="n">Valor día</td><td class="n">Personas</td>${porFila ? '<td class="n">Rend.</td>' : ''}` : t === 'mat' ? `<td colspan="${c5}"><i class="t-mat"></i>${T.t}</td>` : `<td colspan="2"><i class="t-${t}"></i>${T.t}</td><td class="n" title="Valor mes dividido en los días del mes">Valor día</td><td class="n">Cantidad</td>${porFila ? '<td class="n">Rend.</td>' : ''}`}<td class="n" data-v="S${t}"></td><td></td></tr>${l.map((x, k) => { if (x.t !== t) return ''; const pc = PR.esPct(x); return `<tr><td title="${E([x.cod, x.nombre].filter(Boolean).join(' · '))}">${E(x.nombre)}</td><td${t === 'mo' ? ' class="n"' : ''}>${t === 'mo' ? campoN(`${r}.${k}.ded`, PR.dedicacion(x), 'c', 'aria-label="Dedicación, porcentaje"') : pc ? '%MO' : E(x.unidad)}</td>
          <td class="n">${conPrecio ? campoN(`${r}.${k}.precio`, x.precio, 'p', 'aria-label="Precio"') : pc ? `${PR.ver(x.precio)} %` : PY.plata(x.precio)}</td><td class="n">${campoN(`${r}.${k}.cant`, x.cant, 'c', 'aria-label="Cantidad"')}</td>${porFila ? `<td class="n">${PR.porDia(t) && !pc ? campoN(`${r}.${k}.rend`, x.rend, 'c', 'aria-label="Rendimiento por día"') : ''}</td>` : ''}<td class="n" data-v="L${k}"></td><td><button type="button" class="pa-x" data-sin-linea="${k}" title="Quitar">×</button></td></tr>`; }).join('')}
        <tr class="mas"><td colspan="${c5 + 2}"><input type="text" class="pp-bus" data-busca="ins|${t}" placeholder="Agregar ${{ mat: 'material', mo: 'personal', eq: 'equipo o herramienta', epp: 'EPP o dotación', tra: 'transporte o viáticos' }[t]}" autocomplete="off" aria-label="Agregar ${T.t}"></td></tr></tbody>`; }).join('')}
      ${conPrecio ? `<tfoot><tr><td colspan="${c5}">Costo directo unitario</td><td class="n" data-v="T"></td><td></td></tr>${['a', 'i', 'u', 's', 'v', 't'].map((q) => `<tr class="${q === 's' || q === 't' ? 'fuerte' : 'fin'}"><td colspan="${c5}" data-v="tz${q}"></td><td class="n" data-v="z${q}"></td><td></td></tr>`).join('')}</tfoot>` : ''}</table></div>`;
  }

  // Rendimiento común de las filas por día ('' si hay varios)
  // Sin filas por día todavía, el rendimiento se guarda en el APU (o la actividad)
  // y lo toman las filas que se agreguen después.
  const conRend = PR.conRend, comun = PR.rendimiento, dueno = () => (P ? item() : U) || {};
  const rendDe = (u) => (conRend(u.lineas).length ? comun(u.lineas) : u.rend || '');
  function rendTodo(v) {
    dueno().rend = v; conRend(lineas()).forEach((x) => { x.rend = v; });
    raiz().querySelectorAll('#pp-panel [data-k$=".rend"]').forEach((e) => { e.value = PR.verCant(v); });
    ensuciar(); refrescar();
  }
  // Recalcula y escribe solo los números: el cursor nunca se pierde
  function refrescar() {
    const v = {}, h = {}, l = lineas();
    if (l) {
      const s = PR.apu(l);
      l.forEach((x, k) => { v[`L${k}`] = PY.plata(PR.linea(x, s.mo)); });
      PR.ORDEN.forEach((t) => { v[`S${t}`] = s[t] ? PY.plata(s[t]) : ''; });
      v.T = PY.plata(s.total); h.barra = barra(s); if (U && !P) v.uni = U.unidad;
      const q = P || ajustes(), z = PR.cierre(s.total, q), pc = (n) => `${PR.ver(n, 2)} %`;
      Object.assign(v, { tza: `Administración ${pc(q.a)}`, za: PY.plata(z.a), tzi: `Imprevistos ${pc(q.i)}`, zi: PY.plata(z.i), tzu: `Utilidad ${pc(q.u)}`, zu: PY.plata(z.u), tzs: 'Total APU', zs: PY.plata(z.antes), tzv: q.ivaSobre === 'no' ? 'Sin IVA' : `IVA ${pc(q.iva)}${q.ivaSobre === 'utilidad' ? ' sobre la utilidad' : ''}`, zv: PY.plata(z.iva), tzt: 'Total con IVA', zt: PY.plata(z.total) });
      const r = raiz().querySelector('[data-rend]'), c = rendDe(dueno()); if (c !== '') dueno().rend = c; if (r && r !== document.activeElement) { r.value = c === '' ? '' : PR.verCant(c); r.placeholder = conRend(l).length ? 'varios' : ''; }
    }
    if (P) {
      const c = PR.propuesta(P), it = item(), m = Object.fromEntries(PR.ORDEN.map((t) => [t, 0]));
      c.caps.forEach((q, i) => { v[`c${i}`] = PY.plata(q.sub); if ((P.caps[i].subs || []).length) PR.esquema(P.caps[i], i).subs.forEach((s) => { v[`s${i}.${s.k}`] = PY.plata(s.items.reduce((a, x) => a + q.items[x.j].v, 0)); }); q.items.forEach((x, j) => { v[`u${i}.${j}`] = PY.plata(x.u); v[`v${i}.${j}`] = PY.plata(x.v); const y = P.caps[i].items[j]; if (y.lineas) { const s = PR.apu(y.lineas); PR.ORDEN.forEach((t) => { m[t] += s[t] * PR.n0(y.cant); }); } }); });
      const pct = PR.n0(P.a) + PR.n0(P.i) + PR.n0(P.u);
      Object.assign(v, { dir: PY.plata(c.directo), tot: PY.plata(c.total), xa: PY.plata(c.a), xi: PY.plata(c.i), xu: PY.plata(c.u), aiu: PY.plata(c.a + c.i + c.u), aiut: `AIU (${PR.ver(pct, 2)} %)`, desc: c.desc ? `-${PY.plata(c.desc)}` : PY.plata(0), iva: PY.plata(c.iva), n: String(P.caps.reduce((s, q) => s + q.items.length, 0)) });
      h.mezcla = barra(m) && `<p class="pa-sub">En qué se va el costo directo</p>${barra(m)}`;
      if (it) { const u = PR.unitario(it); v.T = PY.plata(u); v.nom = it.nombre || 'Sin descripción'; v.uni = it.unidad || 'unidad'; }
    }
    raiz().querySelectorAll('[data-v]').forEach((e) => { const x = v[e.dataset.v] || ''; if (e.textContent !== x) e.textContent = x; });
    raiz().querySelectorAll('[data-h]').forEach((e) => { const x = h[e.dataset.h] || ''; if (e._h !== x) { e.innerHTML = x; e._h = x; } });
  }

  const camposDatos = () => `<div class="pa-campos"><label style="grid-column:span 2">Nombre de la propuesta<input type="text" data-k="P.titulo" value="${E(P.titulo)}" maxlength="200"></label><label style="grid-column:span 2">Descripción corta (opcional)<input type="text" data-k="P.subtitulo" value="${E(P.subtitulo)}" maxlength="160" placeholder="Servicio de mano de obra especializada"></label><label>Número<input type="text" data-k="P.numero" value="${E(P.numero)}" maxlength="40"></label><label>Fecha<input type="date" data-k="P.fecha" value="${E(P.fecha)}"></label><label>Vigencia (días)${campoN('P.vigencia', P.vigencia, 'c')}</label><label>Ejecución (opcional)<input type="text" data-k="P.ejecucion" value="${E(P.ejecucion)}" maxlength="60" placeholder="1,5 jornadas"></label><label>Equipo de trabajo (opcional)<input type="text" data-k="P.equipo" value="${E(P.equipo)}" maxlength="80" placeholder="1 técnico + 1 ayudante"></label></div>`;
  const camposCliente = () => {
    const c = P.cliente, k = (n, t, x = 140) => `<label>${t}<input type="text" data-k="P.cliente.${n}" value="${E(c[n])}" maxlength="${x}"${n === 'nombre' ? ' list="pp-clientes"' : n === 'municipio' ? ' list="pp-municipios"' : ''}></label>`;
    return `<div class="pa-campos">${k('nombre', 'Cliente o empresa')}${k('nit', 'NIT o cédula', 40)}${k('contacto', 'Atención a')}${k('telefono', 'Teléfono', 40)}${k('correo', 'Correo')}${k('municipio', 'Municipio')}${k('direccion', 'Dirección')}</div>${listaClientes()}`;
  };
  function pintarDatos() {
    if (P.simple) { pintarPresu(); return; }
    C(`<div class="admin-card">${camposDatos()}</div>
      <div class="admin-card"><h2>Cliente</h2>${camposCliente()}</div>
      <div class="pa-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="duplicar">Duplicar propuesta</button><button type="button" class="btn btn-outline-dark btn-sm" style="color:#c0392b" data-a="eliminar">Eliminar propuesta</button></div>`);
  }
  const cajasTexto = (r, o) => `<div class="pp-textos">${PR.TEXTOS.map(([k, t]) => `<label class="pa-lab">${t}<textarea data-k="${r}.${k}" maxlength="6000" rows="4">${E(o[k])}</textarea></label>`).join('')}</div>`;
  function pintarTextos() { C(`<div class="admin-card">${cajasTexto('P.textos', P.textos)}<p class="pa-sub" style="margin-top:8px">Cada línea sale como una viñeta. Lo que dejes vacío no aparece en el documento.</p></div>`); }

  // ---- versiones
  async function pintarVersiones() {
    const id = P.id;
    C('<div class="admin-card" id="pp-vers"><p class="py-vacio">Cargando…</p></div>');
    const l = (await propsRef().doc(id).collection('contenido').get()).docs.filter((d) => d.id !== 'actual').map((d) => d.data()).sort((a, b) => b.version - a.version);
    if (!P || P.id !== id || !$('pp-vers')) return;
    P.vers = l;
    $('pp-vers').innerHTML = `<div class="pa-cab"><h2 style="margin:0">Estás trabajando en la versión ${E(P.version)}</h2><div class="der"><button type="button" class="btn btn-primary btn-sm" data-a="version">Crear versión nueva</button></div></div>
      ${l.length ? `<table class="pa-tabla pp-vers"><thead><tr><th>Versión</th><th>Fecha</th><th>Estado</th><th>Guardada por</th><th class="n">Valor total</th><th></th></tr></thead><tbody><tr class="sel"><td><strong>${E(P.version)}</strong> <span class="py-chip pp-version">Trabajando aquí</span></td><td>${PY.fLarga(P.fecha)}</td><td>${PR.ESTADOS[P.estado] || ''}</td><td></td><td class="n">${PY.plata(PR.propuesta(P).total)}</td><td class="n"><button type="button" class="pc-mini py-borrar" data-a="version-borrar" title="Se elimina y sigues en la versión ${E(l[0].version)}">Eliminar</button></td></tr>${l.map((v) => `<tr><td>${E(v.version)}</td><td>${PY.fLarga(v.fecha)}</td><td>${PR.ESTADOS[v.estado] || ''}</td><td>${E(v.por)}</td><td class="n">${PY.plata(v.total)}</td><td class="n"><button type="button" class="pc-mini" data-ver-bajar="${E(v.version)}">Descargar</button> <button type="button" class="pc-mini" data-ver-usar="${E(v.version)}">Volver a esta</button> <button type="button" class="pc-mini py-borrar" data-ver-borrar="${E(v.version)}">Eliminar</button></td></tr>`).join('')}</tbody></table>` : '<p class="pa-sub">Al crear una versión nueva, la actual queda guardada aquí tal como está.</p>'}`;
  }
  async function archivarVersion() {
    const c = PR.propuesta(P);
    await propsRef().doc(P.id).collection('contenido').doc(`v${P.version}`).set({ version: P.version, titulo: P.titulo, numero: P.numero, vigencia: PR.n0(P.vigencia), fecha: P.fecha, estado: P.estado, total: c.total, por: yo.nombre, datos: cuerpoDe(P), creado_en: ahora() });
  }
  const deVersion = (v) => ({ ...JSON.parse(v.datos), titulo: v.titulo, numero: v.numero, version: v.version, fecha: v.fecha, vigencia: v.vigencia });

  // ------------------------------------------------------------ biblioteca de APUs
  const abrirApu = (a) => ({ id: a.id, codigo: a.codigo, nombre: a.nombre, unidad: a.unidad, grupo: a.grupo || '', nota: a.nota || '', rend: a.rend || 0, lineas: (a.lineas || []).map(completa), sucio: false });
  const grupos = () => [...new Set(apus.map((a) => a.grupo).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  function pintarApus() {
    C(`<div class="pp-dos pp-bib"><div class="admin-card pp-izq"><div class="pp-filtros"><input type="search" class="pa-buscar" data-filtro="apus" placeholder="Buscar APU" value="${E(f.apus)}">${grupos().length ? `<select data-grupo aria-label="Grupo"><option value="">Todos los grupos</option>${grupos().map((g) => `<option${g === f.grupo ? ' selected' : ''}>${E(g)}</option>`).join('')}</select>` : ''}${apus.length ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="apus-pdf" title="Los APUs de la lista, uno por página">PDF</button><button type="button" class="btn btn-outline-dark btn-sm" data-a="apus-excel" title="Los APUs de la lista, uno por hoja, con fórmulas">Excel</button>' : ''}</div><div id="pp-filas" class="pp-alto"></div></div><div class="admin-card pp-der" id="pp-panel"></div></div>`);
    filasApus(); pintarPanelApu();
  }
  const verApus = () => apus.filter((a) => (!f.grupo || a.grupo === f.grupo) && PR.coincide(f.apus, a.codigo, a.nombre, a.grupo));
  function filasApus() {
    const c = $('pp-filas'); if (!c || tab !== 'apus') return;
    const ver = verApus();
    c.innerHTML = ver.length ? `<table class="pa-tabla pa-lista"><thead><tr><th>APU</th><th class="n">Costo directo</th></tr></thead><tbody>${ver.slice(0, 400).map((a) => `<tr data-apu="${E(a.id)}" class="${U && U.id === a.id ? 'sel' : ''}"><td><small>${E([a.codigo, a.grupo].filter(Boolean).join(' · '))}</small><strong>${E(a.nombre)}</strong></td><td class="n">${PY.plata(costoApu(a).total)}<small>${E(a.unidad)}</small></td></tr>`).join('')}</tbody></table>${ver.length > 400 ? `<p class="pa-sub">Se muestran 400 de ${ver.length}. Busca para ver los demás.</p>` : ''}`
      : `<p class="py-vacio">${apus.length ? 'Ningún APU coincide.' : 'La biblioteca está vacía. Crea un APU o cárgalos con la plantilla de Excel, en Materiales y personal.'}</p>`;
  }
  function pintarPanelApu() {
    const c = $('pp-panel'); if (!c) return;
    if (!U) { c.innerHTML = '<div class="pp-vacio"><strong>Desglose del APU</strong><p>Elige un APU de la lista o crea uno nuevo.</p></div>'; return; }
    const t = (k, n, m, x = '') => `<label${x}>${n}<input type="text" data-k="U.${k}" value="${E(U[k])}" maxlength="${m}"${k === 'grupo' ? ' list="pp-grupos"' : ''}></label>`;
    c.innerHTML = `<div class="pp-ficha">${t('nombre', 'Nombre', 300, ' class="ancho"')}${t('codigo', 'Código', 40)}${t('unidad', 'Unidad', 20)}${t('grupo', 'Grupo', 80)}</div><datalist id="pp-grupos">${grupos().map((g) => `<option value="${E(g)}">`).join('')}</datalist>
      ${tablaLineas(false)}<div class="pp-pie"><button type="button" class="btn btn-primary btn-sm" id="pp-guardar" data-a="apu-guardar">Guardar APU</button><button type="button" class="btn btn-outline-dark btn-sm" data-a="apu-pdf">Descargar PDF</button><button type="button" class="btn btn-outline-dark btn-sm" data-a="apu-excel">Descargar Excel</button>${U.id ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="apu-duplicar">Duplicar</button><button type="button" class="btn btn-outline-dark btn-sm" style="color:#c0392b" data-a="apu-eliminar">Eliminar</button>' : ''}</div>
      <p class="pa-sub">Los precios vienen de Materiales y personal. Al cambiarlos allá, este APU se actualiza.</p>
      <div class="pp-fin"><div><span>Costo directo</span><strong data-v="T"></strong></div>${['a', 'i', 'u', 'v', 't'].map((q) => `<div><span data-v="tz${q}"></span><strong data-v="z${q}"></strong></div>`).join('')}</div>`;
    // un cambio llegado de la base repinta el panel sin borrar el «Guardado»
    refrescar(); if (U.sucio) estado(); else $('pp-guardar').disabled = true;
  }
  const fichaApu = (u) => ({ codigo: String(u.codigo || '').trim() || PR.siguiente('APU', apus.map((a) => a.codigo)), nombre: String(u.nombre || '').trim(), unidad: String(u.unidad || '').trim() || 'und', grupo: String(u.grupo || '').trim(), nota: u.nota || '', rend: PR.n0(rendDe(u)), lineas: u.lineas.map((l) => ({ t: l.t, id: l.id, cant: PR.n0(l.cant), rend: PR.n0(l.rend), ...(l.t === 'mo' ? { ded: PR.dedicacion(l) } : {}) })), modificado_en: ahora(), modificado_por: yo.nombre });
  async function guardarApu() {
    const d = fichaApu(U);
    if (!d.nombre) { estado('Escribe el nombre del APU.', true); return; }
    const otro = apus.find((a) => a.id !== U.id && PR.norma(a.codigo) === PR.norma(d.codigo));
    if (otro) { estado(`El código ${d.codigo} ya es de «${otro.nombre}».`, true); return; }
    const ref = U.id ? apusRef().doc(U.id) : apusRef().doc();
    U.sucio = false;
    try { await ref.set(d); if (U) { U.id = ref.id; U.codigo = d.codigo; } pintarApus(); estado('Guardado'); } catch (e) { if (U) U.sucio = true; estado(error(e), true); }
  }
  // APU de la biblioteca -> actividad de una propuesta
  const aItem = (a, cant) => ({ id: uid(), apu: a.id, cod: a.codigo, nombre: a.nombre, unidad: a.unidad, cant, rend: a.rend || 0, lineas: (a.lineas || []).map(completa) });

  // ------------------------------------------------------------ materiales y personal
  // Equipos, EPP y transporte se pueden escribir por mes o por día
  const porMes = PR.porMes;
  const porVida = (x, p = per()) => PR.porVida(x, p.dias);
  const aMes = (x) => (porMes(x) ? PR.ver(PR.peso(x.precio * (PR.n0(per().dias) || 21)), 0) : '');
  // Lo que muestra cada celda que se edita: clave "id|campo"
  function celda(x, k) {
    if (k === 'precio') return PR.ver(x.precio, 2);
    if (k === 'mes') return aMes(x);
    if (k === 'compra') return x.compra ? PR.ver(x.compra, 0) : '';
    if (k === 'vida') return x.vida ? PR.verCant(x.vida) : '';
    if (k === 'sal') return x.sal ? PR.verCant(x.sal) : '';
    if (k === 'of') return x.sal ? PR.ver(PR.cargo(x.sal, per()).salario, 0) : '';
    return x[k];
  }
  // Y lo que solo se calcula: "id|campo" del cargo, o un total de los porcentajes
  function calculos() {
    const p = per(), o = { min: PY.plata(PR.minimo(p)), aux: PY.plata(PR.auxilio(p)), factor: `${PR.ver(PR.factor(p), 2)} %` };
    PR.APORTES.forEach(([, l], i) => { o[`sub${i}`] = `${PR.ver(PR.suma(p, l), 2)} %`; });
    ins.mo.forEach((x) => { const c = x.sal ? PR.cargo(x.sal, p) : null; ['aux', 'sueldo', 'prest', 'total'].forEach((k) => { o[`${x.id}|${k}`] = c ? PY.plata(c[k]) : ''; }); });
    return o;
  }
  const cambio = (x) => { const d = x.ant > 0 && x.precio !== x.ant ? (x.precio / x.ant - 1) * 100 : 0; return d ? `<span class="pp-${d > 0 ? 'sube' : 'baja'}">${d > 0 ? '▲' : '▼'} ${PY.pct(Math.abs(d), 1)}</span>` : ''; };
  // Pone al día la tabla sin rehacerla, para no interrumpir a quien escribe
  function refrescarIns() {
    const c = $('pp-ins');
    if (!c) return;
    c.querySelectorAll('[data-i]').forEach((e) => {
      const [id, k] = e.dataset.i.split('|'), x = de[id];
      if (!x || (e === document.activeElement && e.dataset.esc)) return; // no pisa lo que se está escribiendo
      const v = String(celda(x, k) || ''); if (e.value !== v) e.value = v;
      if (k === 'precio' && tipo === 'mo') e.readOnly = !!x.sal;
      if ((k === 'precio' || k === 'mes') && PR.conDesgaste(tipo)) e.readOnly = porVida(x) != null;
    });
    c.querySelectorAll('[data-d]').forEach((e) => { const x = de[e.dataset.d]; if (x) e.innerHTML = cambio(x); });
    if (tipo !== 'mo') return;
    const o = calculos(), p = per();
    c.querySelectorAll('[data-o]').forEach((e) => { e.textContent = o[e.dataset.o] || ''; });
    c.querySelectorAll('[data-p]').forEach((e) => { if (e === document.activeElement) return; if (e.type === 'checkbox') e.checked = !!p[e.dataset.p]; else e.value = verPer(e.dataset.p, p); });
  }
  const verPer = (k, p) => (k === 'smmlv' || k === 'auxilio' ? PR.ver(p[k], 0) : PR.verCant(p[k]));
  function parametros() {
    const p = per(), c = (k, t) => `<input type="text" inputmode="decimal" class="pp-n" data-p="${k}" value="${verPer(k, p)}" aria-label="${t}">`;
    const tabla = (titulo, filas, pie = '') => `<table><thead><tr><th colspan="2">${titulo}</th></tr></thead><tbody>${filas}</tbody>${pie}</table>`;
    return `<div class="pp-per">${tabla('Salario mínimo', `<tr><td>Año de referencia</td><td>${c('anio', 'Año de referencia')}</td></tr><tr><td>Salario mínimo (SMMLV)</td><td>${c('smmlv', 'Salario mínimo')}</td></tr><tr><td>Auxilio de transporte</td><td>${c('auxilio', 'Auxilio de transporte')}</td></tr><tr><td>Aumento proyectado (%)</td><td>${c('inc', 'Aumento proyectado')}</td></tr><tr><td>Días de trabajo al mes</td><td>${c('dias', 'Días de trabajo al mes')}</td></tr>`,
      '<tfoot><tr><td>Salario mínimo usado</td><td data-o="min"></td></tr><tr><td>Auxilio usado</td><td data-o="aux"></td></tr></tfoot>')}
      ${PR.APORTES.map(([t, l], i) => tabla(t, l.map(([k, n]) => `<tr><td>${n} (%)</td><td>${c(k, n)}</td></tr>`).join(''), `<tfoot><tr><td>Subtotal</td><td data-o="sub${i}"></td></tr>${i === 2 ? '<tr class="fin"><td>Factor total</td><td data-o="factor"></td></tr>' : ''}</tfoot>`)).join('')}</div>
      <label class="pp-aux"><input type="checkbox" data-p="conAux"${p.conAux ? ' checked' : ''}> Sumar el auxilio de transporte al valor día</label>
      <p class="pa-sub">Escribe el factor o el salario de cada cargo y lo demás se calcula. Los cargos de más de dos salarios mínimos no llevan auxilio. El valor día es el que usan los APUs.</p>`;
  }
  function pintarIns() {
    const T = PR.TIPOS[tipo], L = ins[tipo], mo = tipo === 'mo', mat = tipo === 'mat', ver = L.filter((x) => PR.coincide(f.ins, x.cod, x.nombre, x.prov)).sort((a, b) => String(a.cod).localeCompare(String(b.cod), 'es', { numeric: true }));
    const nUso = {}; apus.forEach((a) => new Set((a.lineas || []).map((l) => l.id)).forEach((id) => { nUso[id] = (nUso[id] || 0) + 1; }));
    const ROT = { cod: 'Código', nombre: mo ? 'Cargo' : 'Descripción', unidad: 'Unidad', precio: T.precio, prov: 'Proveedor', sal: 'Factor salarial', of: 'Salario ofertado', mes: 'Valor mes', compra: 'Precio de compra', vida: 'Vida útil en meses' }, des = PR.conDesgaste(tipo);
    const k = (x, n, m) => `<td><input type="text" data-i="${E(x.id)}|${n}" value="${E(celda(x, n))}" maxlength="${m}" aria-label="${ROT[n]}"></td>`;
    const num = (x, n, extra = '') => `<td><input type="text" inputmode="decimal" class="pp-n" data-i="${E(x.id)}|${n}" value="${E(celda(x, n))}" aria-label="${ROT[n]}" ${extra}></td>`;
    const th = (t, w, n = 'n', tit = '') => `<th${n ? ` class="${n}"` : ''}${w ? ` style="width:${w}px"` : ''}${tit ? ` title="${tit}"` : ''}>${t}</th>`;
    const cab = mo ? th('Factor', 74, 'n', 'Cuántos salarios mínimos gana') + th('Salario ofertado', 116) + th('Auxilio de transporte', 104) + th('Sueldo', 104) + th('Prestaciones', 104) + th('Total mes', 108) + th('Valor día', 112, 'n', T.precio)
      : mat ? th('Unidad', 74, '') + th(T.precio, 124) + th('Proveedor', 180, '') + th('Fecha del precio', 140, '') : th('Unidad', 84, '') + (des ? th('Precio de compra', 124) + th('Dura (meses)', 96, 'n', 'Cada cuántos meses se cambia') : '') + th('Valor mes', des ? 112 : 130) + th('Valor día', des ? 112 : 130);
    const fila = (x) => (mo ? num(x, 'sal') + num(x, 'of') + ['aux', 'sueldo', 'prest', 'total'].map((q) => `<td class="n" data-o="${E(x.id)}|${q}"></td>`).join('') + num(x, 'precio', x.sal ? 'readonly' : '')
      : mat ? k(x, 'unidad', 20) + num(x, 'precio') + k(x, 'prov', 120) + `<td><input type="date" data-i="${E(x.id)}|fecha" value="${E(x.fecha)}" aria-label="Fecha del precio"></td>` : k(x, 'unidad', 20) + (des ? num(x, 'compra') + num(x, 'vida') : '') + ['mes', 'precio'].map((q) => num(x, q, des && porVida(x) != null ? 'readonly' : '')).join(''));
    const cp = mat ? L.filter(codProv).length : 0;
    verIns = ver.map((x) => x.id);
    C(`<div class="admin-card" id="pp-ins">${cp ? `<div class="pp-cz-aviso pp-cz-banda"><span><b>${cp}</b> ${cp === 1 ? 'material tiene' : 'materiales tienen'} el código del proveedor en vez de M-XXX (vienen de una cotización cargada antes).</span><button type="button" class="btn btn-outline-dark btn-sm" data-a="cz-corregir">Corregir</button></div>` : ''}<div class="pp-filtros"><div class="pc-seg">${PR.ORDEN.map((t) => `<button type="button" data-tipo="${t}" aria-pressed="${t === tipo}">${PR.TIPOS[t].corto} (${ins[t].length})</button>`).join('')}</div><input type="search" class="pa-buscar" data-filtro="ins" placeholder="${mat ? 'Buscar código, descripción o proveedor' : 'Buscar código o descripción'}" value="${E(f.ins)}"></div>
      <div id="pp-sel" class="pp-sel" hidden></div>${ver.length ? `<div class="pa-scroll"><table class="pa-tabla pp-ins${mo ? ' mo' : ''}"><thead><tr><th class="pp-sel-c"><input type="checkbox" data-sel-todos aria-label="Seleccionar todos los que se ven"></th>${th('Código', 92, '')}${th(ROT.nombre, 0, '')}${cab}${th('Cambio', 74)}${th('APUs', 48, 'n', 'APUs de la biblioteca que lo usan')}<th style="width:26px"></th></tr></thead><tbody>${ver.slice(0, tope).map((x) => `<tr${marcados.has(x.id) ? ' class="pp-sel-on"' : ''}><td class="pp-sel-c"><input type="checkbox" data-sel="${E(x.id)}"${marcados.has(x.id) ? ' checked' : ''} aria-label="Seleccionar ${E(x.nombre)}"></td>${k(x, 'cod', 40)}${k(x, 'nombre', 300)}${fila(x)}
          <td class="n" data-d="${E(x.id)}" title="${x.ant > 0 ? `Antes: ${PY.plata(x.ant)}` : ''}">${cambio(x)}</td><td class="n">${nUso[x.id] || ''}</td><td><button type="button" class="pa-x" data-ins-borrar="${E(x.id)}" title="Eliminar">×</button></td></tr>`).join('')}</tbody></table></div>${ver.length > tope ? `<div class="pp-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="mas">Ver más (${ver.length - tope})</button></div>` : ''}`
        : `<div class="py-vacio">${L.length ? 'Nada coincide con la búsqueda.' : 'Esta lista está vacía. Descarga la plantilla, llena los precios y cárgala; también puedes arrastrar el Excel aquí o agregar uno por uno.'}</div>`}${mo ? parametros() : des && L.length ? `<p class="pa-sub" style="margin-top:8px">Escribe el precio de compra y cada cuántos meses se cambia: valor mes = precio de compra ÷ meses. Si ya tienes el valor mes, déjalos vacíos y escríbelo directo.</p>` : ''}</div>`);
    if (mo) refrescarIns();
    barraSel();
    setTimeout(unificarAuto, 0);
  }
  // Repetidos: mismo nombre (sin tildes ni mayúsculas) y misma unidad. Se unen
  // solos cada vez que se pinta la lista: queda el de fecha de precio más reciente
  // (empate: el que más APUs usan) y los APU que usaban los otros pasan a ese.
  let unificando = false;
  function repetidos(t) {
    const g = new Map(), nUso = (x) => usos(x.id).length;
    ins[t].forEach((x) => { const k = `${PR.norma(x.nombre)}|${PR.norma(x.unidad)}`; if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
    const cambia = new Map();
    g.forEach((l) => {
      if (l.length < 2) return;
      const q = l.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || nUso(b) - nUso(a) || String(a.cod).localeCompare(String(b.cod), 'es', { numeric: true }))[0];
      l.forEach((x) => { if (x.id !== q.id) cambia.set(x.id, q.id); });
    });
    return cambia;
  }
  async function unificarAuto() {
    const t = tipo;
    if (unificando || tab !== 'ins' || (typeof PERM !== 'undefined' && !PERM.puede('presupuestos.editar'))) return;
    const cambia = repetidos(t);
    if (!cambia.size) return;
    unificando = true;
    try {
      const afect = apus.filter((a) => (a.lineas || []).some((l) => cambia.has(l.id)));
      for (let i = 0; i < afect.length; i += 400) {
        const lote = dismelecDb.batch();
        afect.slice(i, i + 400).forEach((a) => lote.update(apusRef().doc(a.id), { lineas: a.lineas.map((l) => (cambia.has(l.id) ? { ...l, id: cambia.get(l.id) } : l)), modificado_en: ahora(), modificado_por: yo.nombre }));
        await lote.commit();
      }
      await cambiarLista(t, (lista) => lista.filter((x) => !cambia.has(x.id)));
      ins[t] = ins[t].filter((x) => !cambia.has(x.id)); // sin esperar al listener, para no repetir
      cambia.forEach((_, id) => marcados.delete(id));
      estado(`Se unieron ${cambia.size} ${cambia.size === 1 ? 'insumo repetido' : 'insumos repetidos'}; quedó el precio más reciente${afect.length ? ` (${afect.length} ${afect.length === 1 ? 'APU actualizado' : 'APUs actualizados'})` : ''}.`);
    } catch (e) { estado(error(e), true); } finally { unificando = false; }
    if (tab === 'ins' && tipo === t) pintarIns();
  }

  // Selección de varios insumos para borrarlos juntos
  function barraSel() {
    const b = $('pp-sel'); if (!b) return;
    const hay = new Set(ins[tipo].map((x) => x.id));
    [...marcados].forEach((id) => { if (!hay.has(id)) marcados.delete(id); });
    b.hidden = !marcados.size;
    b.innerHTML = marcados.size ? `<strong>${marcados.size} ${marcados.size === 1 ? 'seleccionado' : 'seleccionados'}</strong><button type="button" class="btn btn-sm pp-sel-borrar" data-a="sel-borrar">Eliminar seleccionados</button><button type="button" class="btn btn-outline-dark btn-sm" data-a="sel-limpiar">Quitar selección</button>` : '';
    const t = document.querySelector('#pp-ins [data-sel-todos]');
    if (t) { const n = verIns.filter((id) => marcados.has(id)).length; t.checked = !!n && n === verIns.length; t.indeterminate = !!n && n < verIns.length; }
    document.querySelectorAll('#pp-ins [data-sel]').forEach((c) => { c.checked = marcados.has(c.dataset.sel); c.closest('tr').classList.toggle('pp-sel-on', c.checked); });
  }
  async function borrarVarios() {
    const l = ins[tipo].filter((x) => marcados.has(x.id)); if (!l.length) return;
    const usados = l.filter((x) => usos(x.id).length), van = l.filter((x) => !usos(x.id).length);
    const r = await dialogo({ titulo: `Eliminar ${van.length} ${van.length === 1 ? 'insumo' : 'insumos'}`, ancho: 600, ok: van.length ? 'Eliminar' : '',
      cuerpo: `${van.length ? `<p>Se eliminan de la lista de ${E(PR.TIPOS[tipo].corto)}. Esto no se puede deshacer.</p>` : ''}${usados.length ? `<p class="pp-cz-aviso">${usados.length} ${usados.length === 1 ? 'está en APUs y no se borra' : 'están en APUs y no se borran'}: ${usados.slice(0, 5).map((x) => E(x.cod || x.nombre)).join(', ')}${usados.length > 5 ? '…' : ''}. Quítalos primero de esos APU.</p>` : ''}
        ${van.length ? `<div class="pa-scroll" style="max-height:300px;margin-top:8px"><table class="pa-tabla"><thead><tr><th>Código</th><th>Descripción</th></tr></thead><tbody>${van.map((x) => `<tr><td>${E(x.cod)}</td><td>${E(x.nombre)}</td></tr>`).join('')}</tbody></table></div>` : ''}` });
    if (!r) return;
    const fuera = new Set(van.map((x) => x.id));
    estado('Eliminando...');
    try {
      await cambiarLista(tipo, (lista) => lista.filter((x) => !fuera.has(x.id)));
      fuera.forEach((id) => marcados.delete(id));
      pintarIns(); estado(`Listo: ${fuera.size} ${fuera.size === 1 ? 'eliminado' : 'eliminados'}.`);
    } catch (e) { estado(error(e), true); }
  }
  // Precio nuevo: guarda el anterior y la fecha
  const conPrecio = (q, precio) => (precio === q.precio ? q : { ...q, precio, ant: q.precio, fecha: PY.hoy() });
  const conFactor = (q, p) => (q.sal ? conPrecio(q, PR.cargo(q.sal, p).dia) : q);
  const conVida = (q, p) => { const v = porVida(q, p); return v == null ? q : conPrecio(q, v); };
  async function guardarCelda(el) {
    const [id, k] = el.dataset.i.split('|'), t = tipo, x = de[id], p = per(), vuelve = () => { el.value = celda(de[id] || x, k); };
    if (!x) return;
    delete el.dataset.esc;
    const esN = ['precio', 'mes', 'sal', 'of', 'compra', 'vida'].includes(k), v = esN ? PR.numero(el.value, k === 'sal' || k === 'vida') : el.value.trim(), vacia = !el.value.trim();
    let fn;
    if (k === 'compra' || k === 'vida') { // vacío: el valor mes se escribe a mano
      if ((!vacia && (v == null || v < 0)) || PR.n0(v) === PR.n0(x[k]) || el.value === celda(x, k)) { vuelve(); return; }
      fn = (q) => conVida({ ...q, [k]: v || '' }, p);
    } else if (k === 'sal' || k === 'of') { // vacío: el valor día se escribe a mano
      if (!vacia && (v == null || v < 0)) { vuelve(); return; }
      const sal = k === 'sal' ? v || '' : v ? Math.round(v / (PR.minimo(p) || 1) * 1e9) / 1e9 : '';
      if (sal === x.sal || (k === 'of' && el.value === celda(x, k))) { vuelve(); return; }
      fn = (q) => conFactor({ ...q, sal }, p);
    } else if (esN) {
      if (v == null || v < 0) { vuelve(); return; }
      if (k === 'mes' && el.value === celda(x, k)) return;
      if ((k === 'mes' || k === 'precio') && PR.conDesgaste(t) && porVida(x, p) != null) { vuelve(); estado('Se calcula con el precio de compra y los meses que dura.'); return; }
      // Las dos columnas son el mismo precio: un 0 en el día no borra el del mes
      if (k === 'precio' && !v && x.precio && t !== 'mat' && t !== 'mo') { vuelve(); estado('El valor día sale solo del valor mes: no hace falta escribirlo.'); return; }
      const precio = k === 'mes' && porMes(x) ? PR.delMes(v, p.dias) : v;
      if (precio === x.precio) { vuelve(); return; }
      fn = (q) => conPrecio(q, precio);
    } else {
      if (v === x[k]) return;
      if (!v && (k === 'nombre' || k === 'cod')) { vuelve(); return; }
      if (k === 'cod' && ins[t].some((q) => q.id !== id && PR.norma(q.cod) === PR.norma(v))) { estado(`El código ${v} ya existe en la lista.`, true); vuelve(); return; }
      fn = (q) => ({ ...q, [k]: v });
    }
    if (esN && v != null) el.value = k === 'sal' || k === 'vida' ? PR.verCant(v) : PR.ver(v, k === 'precio' ? 2 : 0);
    estado('Guardando...');
    try { await cambiarLista(t, (l) => l.map((q) => (q.id !== id ? q : PR.conDesgaste(t) ? conVida(fn(q), p) : fn(q)))); refrescarIns(); const y = { ...x, [k]: v }; estado((k === 'compra' || k === 'vida') && !!PR.n0(y.compra) !== !!PR.n0(y.vida) ? `Guardado. Falta ${PR.n0(y.vida) ? 'el precio de compra' : 'cada cuántos meses se cambia'} para calcular el valor mes.` : 'Guardado'); } catch (e) { vuelve(); estado(error(e), true); }
  }
  // Salario mínimo y porcentajes: recalcula todos los cargos con factor
  async function guardarPersonal(el) {
    const k = el.dataset.p, antes = per(), v = el.type === 'checkbox' ? el.checked : PR.numero(el.value, k !== 'smmlv' && k !== 'auxilio');
    if (v == null || v < 0 || (k === 'dias' && !v) || v === antes[k]) { if (el.type !== 'checkbox') el.value = verPer(k, antes); return; }
    const p = { ...antes, [k]: v };
    cfg = { ...cfg, personal: p }; refrescarIns(); estado('Guardando...');
    try { await cambiarLista('mo', (l) => l.map((q) => conFactor(q, p)), (tx) => tx.set(com().doc('config'), { personal: { [k]: v } }, { merge: true })); if (k === 'dias') for (const q of ['eq', 'epp']) if (ins[q].some((x) => porVida(x, p) != null)) await cambiarLista(q, (l) => l.map((x) => conVida(x, p))); refrescarIns(); estado('Guardado'); } catch (e) { cfg = { ...cfg, personal: antes }; refrescarIns(); if (el.type === 'checkbox') el.checked = antes[k]; else el.value = verPer(k, antes); estado(error(e), true); }
  }
  async function insumoNuevo(t, nombre = '') {
    const T = PR.TIPOS[t], mo = t === 'mo', mat = t === 'mat', n = 'inputmode="decimal"', cod = campo('cod', 'Código', PR.siguiente(T.pre, ins[t].map((x) => x.cod)), 'maxlength="40"');
    const campos = mo ? campo('sal', 'Factor salarial (× salario mínimo)', '', n) + campo('precio', 'O el valor día', '', n) + cod
      : mat ? campo('unidad', 'Unidad', T.und, 'maxlength="20"') + campo('precio', T.precio, '', `${n} required`) + cod + campo('prov', 'Proveedor', '', 'maxlength="120"') : (PR.conDesgaste(t) ? campo('compra', 'Precio de compra', '', n) + campo('vida', 'Cada cuántos meses se cambia', '', n) : '') + campo('mes', PR.conDesgaste(t) ? 'O el valor mes' : 'Valor mes', '', n) + campo('precio', 'O el valor día', '', n) + campo('unidad', 'Unidad', T.und, 'maxlength="20"') + cod;
    const r = await dialogo({ titulo: `Agregar a ${T.t}`, ok: 'Agregar', cuerpo: `<div class="pa-campos pp-uno">${campo('nombre', mo ? 'Cargo' : 'Descripción', nombre, 'required maxlength="300"')}<div class="pa-campos">${campos}</div></div>${t === 'eq' ? '<p class="pa-sub" style="margin-top:8px">Para herramienta menor escribe %MO en Unidad y el porcentaje en el valor día (por ejemplo, 5).</p>' : ''}` });
    if (!r || !r.nombre.trim()) return null;
    const p = per(), unidad = (r.unidad || '').trim() || T.und, sal = mo ? PR.numero(r.sal, true) || '' : '', mes = PR.numero(r.mes);
    const uso = PR.conDesgaste(t) ? { compra: PR.numero(r.compra) || '', vida: PR.numero(r.vida, true) || '' } : {}, dv = porVida({ ...uso, unidad }, p);
    if (uso.compra && !uso.vida && !mes && !PR.numero(r.precio)) { alert('Escribe cada cuántos meses se cambia.'); return null; }
    const precio = sal ? PR.cargo(sal, p).dia : dv != null ? dv : !PR.numero(r.precio) && mes != null ? (porMes({ unidad }) ? PR.delMes(mes, p.dias) : mes) : PR.numero(r.precio);
    if (precio == null || precio < 0 || sal < 0) { alert(mo ? 'Escribe el factor salarial o el valor día.' : 'El precio no es un número válido.'); return null; }
    const x = { id: uid(), cod: r.cod.trim() || PR.siguiente(T.pre, ins[t].map((q) => q.cod)), nombre: r.nombre.trim(), unidad, precio, prov: (r.prov || '').trim(), fecha: PY.hoy(), ant: 0, sal, ...uso };
    estado('Guardando...');
    await cambiarLista(t, (l) => { if (l.some((q) => PR.norma(q.cod) === PR.norma(x.cod))) x.cod = PR.siguiente(T.pre, l.map((q) => q.cod)); return [...l, x]; });
    if (!de[x.id]) { ins[t].push(x); de[x.id] = { ...x, t }; }
    return x;
  }

  // ---- Excel de precios
  async function archivos() { if (typeof PYInforme === 'undefined') await PY.libreria('assets/js/proyectos-informes.js'); await PY.libreria('assets/js/propuestas-archivos.js'); return PPArchivos; }
  async function cargarExcel(arch) {
    estado('Leyendo el Excel...');
    let plan;
    try { plan = await (await archivos()).leer(arch, ins, apus, per()); } catch (e) { estado(error(e), true); return; }
    estado();
    const cam = PR.ORDEN.flatMap((t) => plan.ins[t].map((o) => ({ ...o, t }))), nv = cam.filter((o) => o.nuevo), pr = cam.filter((o) => !o.nuevo && o.x.precio !== o.antes.precio), ot = cam.filter((o) => !o.nuevo && o.x.precio === o.antes.precio), an = plan.apus.filter((a) => !a.id), ac = plan.apus.filter((a) => a.id);
    const vp = (x, t) => (['eq', 'epp', 'tra'].includes(t) && !PR.esPct({ ...x, t }) && porMes(x) ? `${PY.plata(PR.peso(x.precio * (PR.n0(per().dias) || 21)))} mes` : PY.plata(x.precio));
    const n = cam.length + plan.apus.length, tabla = (t, cab, l, fila) => (l.length ? `<h3>${t} (${l.length})</h3><div class="pa-scroll"><table class="pa-tabla"><thead><tr>${cab}</tr></thead><tbody>${l.slice(0, 200).map(fila).join('')}</tbody></table></div>${l.length > 200 ? `<p class="pa-sub">Y ${l.length - 200} más.</p>` : ''}` : '');
    const r = await dialogo({ titulo: 'Revisa antes de guardar', sub: E(arch.name), ancho: 820, ok: n ? 'Guardar cambios' : '', cuerpo: `<div class="pp-res"><span><b>${nv.length}</b> insumos nuevos</span><span><b>${pr.length}</b> cambian de precio</span><span><b>${plan.iguales}</b> quedan igual</span><span><b>${plan.apus.length}</b> APUs por cargar</span>${plan.errores.length ? `<span class="mal"><b>${plan.errores.length}</b> avisos</span>` : ''}</div>
      ${plan.notas.map((x) => `<p class="pa-sub">${E(x)}</p>`).join('')}${plan.errores.length ? `<h3>Filas que no se cargan</h3><ul class="pp-err">${plan.errores.slice(0, 100).map((x) => `<li>${E(x)}</li>`).join('')}</ul>` : ''}
      ${tabla('Cambian de precio', '<th>Insumo</th><th class="n">Antes</th><th class="n">Ahora</th><th class="n">Cambio</th>', pr, (o) => { const d = o.antes.precio ? (o.x.precio / o.antes.precio - 1) * 100 : 0; return `<tr><td>${E(o.x.cod)} · ${E(o.x.nombre)}</td><td class="n">${vp(o.antes, o.t)}</td><td class="n"><strong>${vp(o.x, o.t)}</strong></td><td class="n">${d ? `<span class="pp-${d > 0 ? 'sube' : 'baja'}">${d > 0 ? '▲' : '▼'} ${PY.pct(Math.abs(d), 1)}</span>` : ''}</td></tr>`; })}
      ${tabla('Nuevos', '<th>Lista</th><th>Insumo</th><th>Und</th><th class="n">Precio</th>', nv, (o) => `<tr><td>${PR.TIPOS[o.t].corto}</td><td>${E(o.x.cod)} · ${E(o.x.nombre)}</td><td>${E(o.x.unidad)}</td><td class="n">${PR.esPct({ ...o.x, t: o.t }) ? `${PR.ver(o.x.precio)} %` : vp(o.x, o.t)}</td></tr>`)}
      ${tabla('Cambian otros datos', '<th>Insumo</th><th>Und</th><th>Proveedor</th>', ot, (o) => `<tr><td>${E(o.x.cod)} · ${E(o.x.nombre)}</td><td>${E(o.x.unidad)}</td><td>${E(o.x.prov)}</td></tr>`)}
      ${tabla('APUs', '<th>APU</th><th>Und</th><th class="n">Insumos</th><th></th>', [...an, ...ac], (o) => `<tr><td>${E(o.a.codigo)} · ${E(o.a.nombre)}</td><td>${E(o.a.unidad)}</td><td class="n">${o.a.lineas.length}</td><td>${o.id ? 'Reemplaza el actual' : 'Nuevo'}</td></tr>`)}
      ${n ? '' : '<p class="pa-sub">El archivo no trae nada distinto a lo que ya está guardado.</p>'}` });
    if (!r) return;
    estado('Guardando...');
    try {
      for (const t of PR.ORDEN.filter((q) => plan.ins[q].length)) {
        await cambiarLista(t, (l) => { const m = new Map(l.map((x) => [x.id, x])); plan.ins[t].forEach((o) => m.set(o.x.id, o.x)); return [...m.values()]; });
        if (!nv.some((o) => o.t === tipo)) { const o = nv[0] || cam[0]; if (o) tipo = o.t; }
      }
      for (let i = 0; i < plan.apus.length; i += 400) { const lote = dismelecDb.batch(); plan.apus.slice(i, i + 400).forEach((o) => lote.set(o.id ? apusRef().doc(o.id) : apusRef().doc(), { ...o.a, modificado_en: ahora(), modificado_por: yo.nombre })); await lote.commit(); }
      if (tab === 'ins') pintarIns();
      estado(`Listo: ${PY.plural(cam.length, 'insumo')}${plan.apus.length ? ` y ${PY.plural(plan.apus.length, 'APU')}` : ''}.`);
    } catch (e) { estado(error(e), true); }
  }

  // Materiales que quedaron con el SKU del proveedor como código (carga anterior)
  const codProv = (x) => /^\d{8,}$/.test(String(x.cod || '').trim());
  async function corregirCodigos() {
    const l = ins.mat.filter(codProv);
    if (!l.length) return;
    const usados = l.filter((x) => usos(x.id).length);
    const r = await dialogo({ titulo: 'Materiales con código del proveedor', sub: `${l.length} ${l.length === 1 ? 'material' : 'materiales'}`, ancho: 620, ok: 'Aplicar',
      cuerpo: `<label class="pp-cz-op"><input type="radio" name="como" value="borrar" checked> <span><b>Eliminarlos</b> para volver a cargar la cotización${usados.length ? `. ${usados.length} ya ${usados.length === 1 ? 'está' : 'están'} en APUs: ${usados.length === 1 ? 'ese no se borra, se le' : 'esos no se borran, se les'} pone código M-XXX` : ''}.</span></label>
        <label class="pp-cz-op"><input type="radio" name="como" value="renumerar"> <span><b>Dejarlos</b> y cambiarles el código a M-XXX (conservan precio y nombre).</span></label>
        <div class="pa-scroll" style="max-height:300px;margin-top:10px"><table class="pa-tabla"><thead><tr><th>Código actual</th><th>Descripción</th><th class="n">APUs</th></tr></thead><tbody>${l.map((x) => `<tr><td>${E(x.cod)}</td><td>${E(x.nombre)}</td><td class="n">${usos(x.id).length || ''}</td></tr>`).join('')}</tbody></table></div>` });
    if (!r) return;
    const borrar = r.como === 'borrar';
    let b = 0, c = 0;
    estado('Guardando...');
    try {
      await cambiarLista('mat', (lista) => {
        b = 0; c = 0;
        const quedan = lista.filter((x) => { if (borrar && codProv(x) && !usos(x.id).length) { b++; return false; } return true; });
        const out = quedan.map((x) => ({ ...x }));
        out.filter(codProv).sort((x, y) => String(x.nombre).localeCompare(String(y.nombre), 'es')).forEach((x) => { x.cod = PR.siguiente(PR.TIPOS.mat.pre, out.map((q) => q.cod)); c++; });
        return out;
      });
      tipo = 'mat'; pintarIns();
      estado(`Listo: ${b ? `${b} ${b === 1 ? 'eliminado' : 'eliminados'}` : ''}${b && c ? ' y ' : ''}${c ? `${c} con código M-XXX` : ''}.`);
    } catch (e) { estado(error(e), true); }
  }

  // ---- Cotización de proveedor en PDF (valores sin IVA): actualiza y crea materiales
  async function cargarCotizacion(arch) {
    estado('Leyendo la cotización...');
    let q;
    try { await PY.libreria('assets/js/propuestas-cotizacion.js'); q = await PPCotiz.leer(arch); } catch (e) { estado(error(e), true); return; }
    estado();
    if (!/internacional\s+de\s+el[eé]ctricos/i.test(q.proveedor)) { estado('Este PDF no es una cotización de Internacional de Eléctricos. Por ahora solo se pueden cargar las de ese proveedor.', true); return; }
    if (!q.filas.length) { estado(q.avisos[0] || 'El PDF no trae renglones con precio.', true); return; }
    // El mismo producto dos veces en el PDF: un solo renglón con el último precio
    const unicos = new Map();
    q.filas.forEach((f) => { const k = `${PR.norma(f.nombre)}|${f.unidad}`, o = unicos.get(k); if (o) { o.veces++; o.vu = f.vu; } else unicos.set(k, { ...f, veces: 1 }); });
    const mats = ins.mat, cruce = PPCotiz.cruzar([...unicos.values()], mats, PR.norma);
    const masNuevo = (m) => !!(q.fecha && m && m.fecha && m.fecha > q.fecha), fch = (d) => String(d || '').split('-').reverse().join('/');
    const prov = /internacional\s+de\s+el/i.test(q.proveedor) ? 'Internacional de Eléctricos' : q.proveedor.replace(/\s+S\.?\s?A\.?\s?S\.?$/i, '').slice(0, 120);
    const ivaIni = q.iva != null ? q.iva : 19, cIva = (vu, iva) => Math.round(vu * (1 + iva / 100) * 100) / 100;
    const opc = (o, i) => {
      if (o.ex) return masNuevo(o.ex) ? `<option value="x">No cargar: tu precio es más reciente (${fch(o.ex.fecha)})</option><option value="u:${o.ex.id}">Actualizar precio de todos modos</option>` : `<option value="u:${o.ex.id}">Actualizar precio</option><option value="x">No cargar</option>`;
      const pre = o.sug[0] && o.sug[0].p >= 0.85 && o.sug[0].m.unidad === o.f.unidad && !masNuevo(o.sug[0].m) ? o.sug[0].m.id : '';
      return `<option value="n">Crear material nuevo</option>${o.sug.map((s) => `<option value="u:${s.m.id}"${s.m.id === pre ? ' selected' : ''}>Actualizar: ${E(s.m.cod)} · ${E(s.m.nombre.slice(0, 60))} (${Math.round(s.p * 100)} %)</option>`).join('')}<option value="x">No cargar</option>`;
    };
    const filas = cruce.map((o, i) => `<tr data-i="${i}"><td class="n">${o.f.n}</td><td>${E(o.f.nombre)}<div class="pa-sub">${[o.f.sku && `SKU ${E(o.f.sku)}`, o.f.ref && `Ref. ${E(o.f.ref)}`, o.f.marca && E(o.f.marca)].filter(Boolean).join(' · ')}</div>${o.f.veces > 1 ? `<div class="pp-cz-nota">Aparece ${o.f.veces} veces en el PDF: se toma el último precio.</div>` : ''}${o.ex && masNuevo(o.ex) ? `<div class="pp-cz-nota">Tu precio es del ${fch(o.ex.fecha)}, más reciente que esta cotización.</div>` : ''}</td>
      <td>${o.ex ? E(o.ex.unidad) : `<input name="u${i}" value="${E(o.f.unidad)}" maxlength="20" class="pp-cz-und${o.f.sinUnidad ? ' pp-cz-falta' : ''}" aria-label="Unidad"${o.f.sinUnidad ? ' title="El PDF no trae la unidad: revísala"' : ''}>`}</td>
      <td class="n">${PY.plata(o.f.vu)}</td><td class="n"><strong data-civa>${PY.plata(cIva(o.f.vu, ivaIni))}</strong></td><td class="n" data-act>${o.ex ? PY.plata(o.ex.precio) : '—'}</td>
      <td><select name="a${i}" aria-label="Qué hacer con ${E(o.f.nombre)}">${opc(o, i)}</select></td></tr>`).join('');
    const cuerpo = `<div class="pp-res"><span><b>${q.filas.length}</b> renglones${unicos.size < q.filas.length ? ` (${q.filas.length - unicos.size} repetidos)` : ''}</span><span><b data-cz="u">0</b> actualizan precio</span><span><b data-cz="n">0</b> materiales nuevos</span><span><b data-cz="i">0</b> quedan igual</span><span><b data-cz="x">0</b> no se cargan</span></div>
      ${q.avisos.map((x) => `<p class="pp-cz-aviso">${E(x)}</p>`).join('')}
      <div class="pp-cz-cab"><label>IVA que se suma al valor unitario (%)<input name="iva" type="number" min="0" max="100" step="0.01" value="${ivaIni}" required></label>
      <label>Proveedor<input name="prov" value="${E(prov)}" maxlength="120"></label><label>Fecha del precio<input name="fecha" type="date" value="${q.fecha || PY.hoy()}" required></label></div>
      <p class="pa-sub">Los valores de la cotización vienen sin IVA; en la lista queda el valor con IVA. Los APU toman el precio nuevo de una vez; las propuestas ya hechas cambian solo con «Actualizar precios».</p>
      <div class="pa-scroll pp-cz-tabla"><table class="pa-tabla"><thead><tr><th class="n">#</th><th>Descripción</th><th>Und</th><th class="n">Sin IVA</th><th class="n">Con IVA</th><th class="n">Precio actual</th><th>Qué hacer</th></tr></thead><tbody>${filas}</tbody></table></div>`;
    const cuenta = (d) => {
      const iva = PR.n0(d.querySelector('[name=iva]').value), k = { u: 0, n: 0, i: 0, x: 0 }, usados = new Set();
      cruce.forEach((o, i) => {
        const tr = d.querySelector(`tr[data-i="${i}"]`), v = d.querySelector(`[name=a${i}]`).value, p = cIva(o.f.vu, iva);
        tr.querySelector('[data-civa]').textContent = PY.plata(p);
        const m = v.startsWith('u:') ? mats.find((x) => x.id === v.slice(2)) : null;
        tr.querySelector('[data-act]').innerHTML = m ? `${PY.plata(m.precio)}${m.precio && m.precio !== p ? ` <span class="pp-${p > m.precio ? 'sube' : 'baja'}">${p > m.precio ? '+' : ''}${PY.pct((p / m.precio - 1) * 100, 1)}</span>` : ''}` : '—';
        const rep = m && usados.has(m.id); if (m) usados.add(m.id);
        tr.classList.toggle('pp-cz-rep', !!rep); tr.title = rep ? 'Otro renglón ya actualiza este material: este no se carga.' : '';
        k[v === 'x' || rep ? 'x' : v === 'n' ? 'n' : m && m.precio === p ? 'i' : 'u']++;
      });
      Object.entries(k).forEach(([c, n]) => { d.querySelector(`[data-cz="${c}"]`).textContent = n; });
    };
    const r = await dialogo({ titulo: 'Cargar cotización de Internacional de Eléctricos', sub: `${E(q.proveedor)}${q.numero ? ` · ${E(q.numero)}` : ''}${q.fecha ? ` · ${E(q.fecha.split('-').reverse().join('/'))}` : ''}`, ancho: 1080, ok: 'Guardar precios',
      cuerpo, alAbrir: (d) => { cuenta(d); d.addEventListener('input', () => cuenta(d)); d.addEventListener('change', () => cuenta(d)); } });
    if (!r) return;
    const iva = PR.n0(r.iva), fecha = r.fecha || PY.hoy(), proveedor = String(r.prov || '').trim().slice(0, 120);
    const act = new Map(), nuevos = [];
    cruce.forEach((o, i) => {
      const v = r[`a${i}`] || 'x', precio = cIva(o.f.vu, iva);
      if (v.startsWith('u:')) { if (!act.has(v.slice(2))) act.set(v.slice(2), precio); }
      else if (v === 'n') nuevos.push({ f: o.f, precio, unidad: String(r[`u${i}`] || o.f.unidad || 'und').trim().slice(0, 20) || 'und' });
    });
    if (!act.size && !nuevos.length) { estado('No se marcó nada para cargar.'); return; }
    estado('Guardando...');
    let cambian = 0, creados = 0;
    try {
      await cambiarLista('mat', (l) => {
        cambian = 0; creados = 0;
        const out = l.map((x) => {
          if (!act.has(x.id)) return x;
          const p = act.get(x.id);
          if (p === x.precio && (x.prov || '') === proveedor) return x;
          cambian++;
          return { ...x, ant: p !== x.precio ? x.precio : x.ant, precio: p, fecha, prov: proveedor || x.prov };
        });
        const cods = new Set(out.map((x) => PR.norma(x.cod)));
        const porNom = new Map(out.map((x) => [`${PR.norma(x.nombre)}|${x.unidad}`, x]));
        nuevos.forEach(({ f, precio, unidad }) => {
          const ya = porNom.get(`${PR.norma(f.nombre.slice(0, 300))}|${unidad}`);
          if (ya) { if (!(ya.fecha > fecha) && ya.precio !== precio) { if (!act.has(ya.id)) cambian++; Object.assign(ya, { ant: ya.precio, precio, fecha, prov: proveedor || ya.prov }); } return; }
          const cod = PR.siguiente(PR.TIPOS.mat.pre, out.map((x) => x.cod));
          cods.add(PR.norma(cod));
          out.push({ id: uid(), cod, nombre: f.nombre.slice(0, 300), unidad, precio, prov: proveedor, fecha, ant: 0, sal: '' });
          creados++;
        });
        return out;
      });
      tipo = 'mat';
      if (tab === 'ins') pintarIns();
      estado(`Listo: ${cambian} ${cambian === 1 ? 'precio actualizado' : 'precios actualizados'} y ${creados} ${creados === 1 ? 'material nuevo' : 'materiales nuevos'}.`);
    } catch (e) { estado(error(e), true); }
  }

  // ------------------------------------------------------------ presentación y PDF técnico-económico
  // Las fotos van en su propio documento (comercial/base/fotos/{id}) porque la
  // propuesta guarda su contenido en un solo documento de 1 MB como máximo.
  const fotosRef = () => com().doc('base').collection('fotos'), fotosMem = new Map();
  async function fotoDe(id) {
    if (!id) return null;
    if (!fotosMem.has(id)) fotosMem.set(id, fotosRef().doc(id).get().then((d) => (d.exists ? d.data() : null)).catch(() => null));
    return fotosMem.get(id);
  }
  async function subirFoto(file) {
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
      for (const [l, q] of [[1600, 0.8], [1400, 0.7], [1200, 0.62], [900, 0.55]]) { data = a(l, q); if (data.length < 7e5) break; }
      const id = uid() + uid(), d = { data, mini: a(320, 0.66), creado_en: ahora(), por: yo.nombre };
      await fotosRef().doc(id).set(d);
      fotosMem.set(id, Promise.resolve(d));
      return id;
    } finally { URL.revokeObjectURL(url); }
  }
  const PRES0 = { saludo: '', carta: '', destacados: '', fotosTitulo: 'Registro fotográfico', fotosSub: '', fotos: [], refs: [] };
  const presDe = (p) => ({ ...PRES0, notas: ajustes().pres.notas, ...(p.pres || {}) });
  const catalogo = () => cfg.referencias || [];
  const firma = () => { const u = (typeof ADMIN_USER !== 'undefined' && ADMIN_USER) || yo || {}, f = u.perfil || {}; return { nombre: u.nombre || '', cargo: f.cargo || '', profesion: f.profesion || '', matricula: f.matricula || '' }; };
  // Todo lo que el PDF técnico-económico necesita, con las fotos ya leídas
  async function datosTecnica(p) {
    const a = ajustes(), pr = presDe(p), em = { ...a, pres: { ...a.pres, ...(pr.emp || {}) } }, ids = [em.pres.foto, ...pr.fotos.map((f) => f.id)].filter((id) => id && id !== 'ninguna'), fotosData = {};
    await Promise.all(ids.map(async (id) => { const f = await fotoDe(id); if (f && f.data) fotosData[id] = f.data; }));
    return { ...p, descarga: { ...(p.descarga || {}), portada: true }, empresa: em, pres: pr, refs: pr.refs.map((id) => catalogo().find((r) => r.id === id)).filter(Boolean), fotosData, firma: firma() };
  }
  const miniatura = (id, cls) => `<img class="${cls}" data-mini="${E(id)}" alt="">`;
  async function ponerMiniaturas() {
    for (const el of raiz().querySelectorAll('img[data-mini]:not([src])')) { const f = await fotoDe(el.dataset.mini); if (f && f.mini && /^data:image\/jpeg;base64,/.test(f.mini)) el.src = f.mini; else el.classList.add('sin'); }
  }

  const saludoDe = (p) => { const c = p.cliente || {}; return c.contacto || c.nombre ? `Señor(a) ${c.contacto || c.nombre}:` : ''; };
  const cartaDe = (p) => `DISMELEC INGENIEROS S.A.S. presenta a su consideración la propuesta técnico-económica para ${p.titulo || 'el proyecto'}${(p.cliente || {}).municipio ? `, en ${p.cliente.municipio}` : ''}. En las páginas siguientes se describen el alcance, el cuadro de cantidades y las condiciones de la oferta.`;
  // Foto de la presentación: '' = la de montaje en campo, 'ninguna' = sin foto
  const fotoEmp = (id) => (id === 'ninguna' ? '<div class="pp-emp-foto sin">Sin foto</div>' : id ? miniatura(id, 'pp-emp-foto') : '<img class="pp-emp-foto" src="assets/img/presentacion-campo.jpg" alt="Montaje eléctrico en campo">');
  function editorEmp(pr) {
    if (!pr.emp) pr.emp = {};
    const ep = { ...ajustes().pres, ...pr.emp }, k = (n, t, x = '') => `<label>${t}<input type="text" data-k="P.pres.emp.${n}" value="${E(ep[n])}" ${x}></label>`, area = (n, t, f = 3) => `<label class="pa-lab">${t}<textarea data-k="P.pres.emp.${n}" rows="${f}" maxlength="3000">${E(ep[n])}</textarea></label>`;
    return `<div class="pp-emp-ed"><h2 class="pp-tit">Presentación de la empresa</h2>
      <div class="pp-emp"><div class="pp-emp-f">${fotoEmp(ep.foto)}<div><label class="btn btn-outline-dark btn-sm pp-subir">Cambiar<input type="file" id="pp-foto-prop" accept="image/jpeg,image/png" hidden></label>${ep.foto !== 'ninguna' ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="foto-prop-quitar">Sin foto</button>' : ''}${'foto' in pr.emp ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="foto-prop-def" title="Vuelve a la foto de Ajustes">La de Ajustes</button>' : ''}</div></div>
      <div class="pa-campos pp-uno">${k('titulo', 'Título', 'maxlength="80"')}${k('pie', 'Pie de la foto', 'maxlength="80"')}${k('lema', 'Lema', 'maxlength="120"')}</div></div>
      ${area('texto', 'Quiénes somos (un párrafo por línea)', 5)}${area('servicios', 'Soluciones y capacidades («Título: texto», una por línea)', 5)}</div>`;
  }
  // La pestaña arma cualquiera de los dos formatos con su vista previa
  const fmt = (p) => ((p.descarga || {}).tipo === 'tecnica' ? 'tecnica' : 'resumen');
  const FORMATOS = { resumen: ['Resumen de una página', 'Capítulos, valor y condiciones en una sola hoja.'], tecnica: ['Con presentación de la empresa', 'Presentación, carta, alcance, cuadro, fotos y oferta. Para clientes nuevos.'] };
  function pintarPres() {
    if (!P.pres) P.pres = presDe(P);
    const pr = P.pres, f = fmt(P), sel = new Set(pr.refs), area = (k, t, ph, filas = 3, def = '') => `<label class="pa-lab">${t}<textarea data-k="P.pres.${k}" rows="${filas}" maxlength="3000" placeholder="${E(ph)}">${E(pr[k] || def)}</textarea></label>`;
    const textos = `<h2 class="pp-tit">Alcance y condiciones</h2><p class="pa-sub">Son los mismos de la pestaña Condiciones. Lo que dejes vacío no sale.</p>${cajasTexto('P.textos', P.textos)}`;
    const resumen = `<h2 class="pp-tit">Datos</h2>${camposDatos()}${textos}`;
    const tecnica = `${editorEmp(pr)}
      <h2 class="pp-tit">Hoja de la propuesta</h2>
      <div class="pa-campos pp-uno"><label>Saludo<input type="text" data-k="P.pres.saludo" value="${E(pr.saludo || saludoDe(P))}" maxlength="120" placeholder="Señor(a) Nombre:"></label></div>
      ${area('carta', 'Carta de presentación', 'Texto de la carta', 5, cartaDe(P))}
      ${area('destacados', 'Datos destacados (hasta 3, uno por línea)', '75 kVA: Transformador trifásico\n90 m aprox.: Trazado de red MT\n3 postes: 12 m × 750 kgf cada uno')}
      ${area('notas', 'Notas debajo del valor total (una por línea, «Rótulo: texto»)', 'Modalidad: suministro, transporte, mano de obra…')}
      <h2 class="pp-tit">Proyectos de referencia</h2><p class="pa-sub">Salen en la presentación de la empresa. Marca los que quieras mostrar.</p>
      <div class="pp-refs">${catalogo().map((r) => `<label><input type="checkbox" data-ref="${E(r.id)}"${sel.has(r.id) ? ' checked' : ''}> <b>${E(r.cap)}</b> ${E(r.nombre)}</label>`).join('') || '<p class="pa-sub">Todavía no hay proyectos de referencia. Agrega el primero aquí abajo.</p>'}</div>
      <div class="pp-ref-nueva"><input type="text" id="pp-ref-cap" maxlength="20" placeholder="112 kVA" aria-label="Capacidad"><input type="text" id="pp-ref-nombre" maxlength="120" placeholder="Nombre del proyecto" aria-label="Nombre del proyecto"><input type="text" id="pp-ref-desc" maxlength="200" placeholder="Qué se hizo" aria-label="Qué se hizo"><button type="button" class="btn btn-outline-dark btn-sm" data-a="ref-nueva">Agregar</button></div>
      ${PA.proyectos().length ? `<select data-traer-proy aria-label="Traer un proyecto"><option value="">Traer de Proyectos…</option>${PA.proyectos().map((q) => `<option value="${E(q.id)}">${E(q.nombre)}</option>`).join('')}</select>` : ''}
      <h2 class="pp-tit">Registro fotográfico</h2>
      <div class="pa-campos"><label>Título<input type="text" data-k="P.pres.fotosTitulo" value="${E(pr.fotosTitulo)}" maxlength="80"></label><label>Subtítulo<input type="text" data-k="P.pres.fotosSub" value="${E(pr.fotosSub)}" maxlength="160" placeholder="17 de diciembre de 2026 · Visita técnica"></label></div>
      <div class="pp-fotos">${pr.fotos.map((x, j) => `<div class="pp-foto">${miniatura(x.id, 'pp-mini')}<div><input type="text" data-k="P.pres.fotos.${j}.titulo" value="${E(x.titulo)}" maxlength="80" placeholder="Título" aria-label="Título de la foto ${j + 1}"><input type="text" data-k="P.pres.fotos.${j}.texto" value="${E(x.texto)}" maxlength="160" placeholder="Descripción" aria-label="Descripción de la foto ${j + 1}"></div><div class="pp-acc"><button type="button" class="pa-x mv" data-foto-mover="${j}|-1" title="Subir"${j ? '' : ' disabled'}>↑</button><button type="button" class="pa-x mv" data-foto-mover="${j}|1" title="Bajar"${j < pr.fotos.length - 1 ? '' : ' disabled'}>↓</button><button type="button" class="pa-x" data-foto-quitar="${j}" title="Quitar">×</button></div></div>`).join('')}</div>
      <label class="btn btn-outline-dark btn-sm pp-subir">Agregar fotos<input type="file" id="pp-fotos" accept="image/jpeg,image/png" multiple hidden></label> <span class="pa-sub" id="pp-fotos-estado"></span>
      ${textos}`;
    C(`<div class="pp-dos pp-pres"><div class="admin-card pp-izq">
      <div class="pp-formatos" role="radiogroup" aria-label="Formato del PDF">${Object.entries(FORMATOS).map(([k, [t, s]]) => `<button type="button" role="radio" aria-checked="${k === f}" class="${k === f ? 'act' : ''}" data-formato="${k}"><b>${t}</b><small>${s}</small></button>`).join('')}</div>
      ${f === 'tecnica' ? tecnica : resumen}
    </div>
    <div class="admin-card pp-der pp-vista"><div class="pp-vista-cab"><strong>Así va quedando</strong><span class="pa-sub" id="pp-vista-estado"></span><button type="button" class="btn btn-outline-dark btn-sm" data-a="vista">Actualizar</button><button type="button" class="btn btn-primary btn-sm" data-a="bajar-vista">Descargar PDF</button></div><iframe id="pp-vista" title="Vista previa del PDF"></iframe></div></div>`);
    ponerMiniaturas(); vista();
  }
  // Lo que cada formato recibe para armar el PDF
  const datosResumen = (p) => ({ ...p, descarga: p.simple ? {} : { ...(p.descarga || {}), detalle: (p.descarga || {}).detalle === 'grupos' ? 'grupos' : 'caps' }, empresa: ajustes() });
  async function armarPdf(p, tipo, vista = false) {
    const a = await archivos();
    return tipo === 'tecnica' ? a.tecnica({ ...(await datosTecnica(p)), vista }) : a.resumen({ ...datosResumen(p), vista });
  }
  // Vista previa: se rehace un momento después del último cambio
  let vistaT = 0, vistaUrl = '', vistaN = 0;
  function vistaLuego() { clearTimeout(vistaT); vistaT = setTimeout(vista, 1100); const s = $('pp-vista-estado'); if (s) s.textContent = 'Actualizando…'; }
  async function vista() {
    clearTimeout(vistaT);
    const fr = $('pp-vista'); if (!fr || !P) return;
    const n = ++vistaN, s = $('pp-vista-estado');
    if (s) s.textContent = 'Actualizando…';
    try {
      const url = await armarPdf(P, fmt(P), true);
      if (n !== vistaN || !$('pp-vista')) { URL.revokeObjectURL(url); return; }
      if (vistaUrl) URL.revokeObjectURL(vistaUrl);
      vistaUrl = url; fr.src = `${url}#toolbar=0&navpanes=0&view=FitH`;
      if (s) s.textContent = '';
    } catch (e) { console.error(e); if (s) s.textContent = 'No se pudo armar la vista previa.'; }
  }
  async function agregarFotos(files, destino) {
    const s = $('pp-fotos-estado') || $('pp-estado'), l = [...files];
    for (let i = 0; i < l.length; i++) {
      if (s) s.textContent = `Subiendo ${i + 1} de ${l.length}…`;
      const id = await subirFoto(l[i]);
      destino(id, l[i].name.replace(/\.[^.]+$/, ''));
    }
    if (s) s.textContent = '';
  }
  // Proyecto de la pestaña Proyectos -> proyecto de referencia
  const desdeProyecto = (id) => { const q = PA.proyectos().find((x) => x.id === id), d = (q && q.datos) || {}; return q ? { id: uid(), cap: String(d.potencia || '').slice(0, 20), nombre: String(q.nombre || '').slice(0, 120), desc: String(d.alcance || '').split(/(?<=\.)\s/)[0].slice(0, 200) } : null; };
  async function agregarAlCatalogo(r) {
    const l = [...catalogo(), r];
    await com().doc('config').set({ referencias: l }, { merge: true });
    cfg.referencias = l;
    if (G) G.referencias = [...(G.referencias || []), { ...r }];
  }
  function cajaPresentacion() {
    const pr = G.pres, k = (n, t, x = '') => `<label>${t}<input type="text" data-k="G.pres.${n}" value="${E(pr[n])}" ${x}></label>`, area = (n, t, f = 3) => `<label class="pa-lab">${t}<textarea data-k="G.pres.${n}" rows="${f}" maxlength="3000">${E(pr[n])}</textarea></label>`;
    return `<div class="admin-card"><h2>Presentación de la empresa</h2><p class="pa-sub">Primera hoja del PDF técnico-económico, para clientes nuevos.</p>
      <div class="pp-emp"><div class="pp-emp-f">${fotoEmp(pr.foto)}<div><label class="btn btn-outline-dark btn-sm pp-subir">Cambiar foto<input type="file" id="pp-foto-emp" accept="image/jpeg,image/png" hidden></label>${pr.foto !== 'ninguna' ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="foto-emp-quitar">Sin foto</button>' : ''}${pr.foto ? '<button type="button" class="btn btn-outline-dark btn-sm" data-a="foto-emp-def">Predeterminada</button>' : ''}</div></div>
      <div class="pa-campos">${k('titulo', 'Título', 'maxlength="80"')}${k('pie', 'Pie de la foto', 'maxlength="80"')}${k('lema', 'Lema', 'maxlength="120"')}${k('telefono', 'Teléfono', 'maxlength="40"')}${k('correo', 'Correo', 'maxlength="80"')}${k('web', 'Sitio web', 'maxlength="80"')}</div></div>
      <div class="pp-textos">${area('texto', 'Quiénes somos (un párrafo por línea)', 4)}${area('servicios', 'Soluciones y capacidades («Título: texto», una por línea)', 4)}${area('notas', 'Notas debajo del valor total, por defecto («Rótulo: texto»)', 3)}</div></div>
      <div class="admin-card"><h2>Proyectos de referencia</h2><p class="pa-sub">En cada propuesta eliges cuáles salen.</p>
      <table class="pa-tabla pp-reft"><thead><tr><th style="width:110px">Capacidad</th><th>Proyecto</th><th>Qué se hizo</th><th style="width:30px"></th></tr></thead><tbody>${G.referencias.map((r, j) => `<tr><td><input type="text" data-k="G.referencias.${j}.cap" value="${E(r.cap)}" maxlength="20" aria-label="Capacidad"></td><td><input type="text" data-k="G.referencias.${j}.nombre" value="${E(r.nombre)}" maxlength="120" aria-label="Proyecto"></td><td><input type="text" data-k="G.referencias.${j}.desc" value="${E(r.desc)}" maxlength="200" aria-label="Qué se hizo"></td><td><button type="button" class="pa-x" data-ref-quitar="${j}" title="Quitar">×</button></td></tr>`).join('')}</tbody></table>
      <div class="pp-pie"><button type="button" class="btn btn-outline-dark btn-sm" data-a="ref-fila">Agregar proyecto</button>${PA.proyectos().length ? `<select data-traer-proy aria-label="Traer un proyecto"><option value="">Traer de Proyectos…</option>${PA.proyectos().map((q) => `<option value="${E(q.id)}">${E(q.nombre)}</option>`).join('')}</select>` : ''}</div></div>`;
  }

  // ------------------------------------------------------------ ajustes
  function pintarAjustes() {
    if (!G) { const a = ajustes(), anio = PY.hoy().slice(0, 4); G = { prefijo: a.prefijo, nit: a.nit, ciudad: a.ciudad, vigencia: a.vigencia, a: a.a, i: a.i, u: a.u, iva: a.iva, ivaSobre: a.ivaSobre, textos: { ...a.textos }, pres: { ...a.pres }, referencias: (a.referencias || []).map((r) => ({ ...r })), sigue: PR.n0((a.consecutivo || {})[anio]) + 1, sucio: false }; G.sigue0 = G.sigue; }
    C(`<div class="admin-card"><h2>Valores para las propuestas nuevas</h2><div class="pa-campos pp-chicos"><label>Prefijo del número<input type="text" data-k="G.prefijo" value="${E(G.prefijo)}" maxlength="12"></label><label>Siguiente número de ${PY.hoy().slice(0, 4)}${campoN('G.sigue', G.sigue, 'c')}</label><label>Vigencia (días)${campoN('G.vigencia', G.vigencia, 'c')}</label><label>Administración (%)${campoN('G.a', G.a, 'c')}</label><label>Imprevistos (%)${campoN('G.i', G.i, 'c')}</label><label>Utilidad (%)${campoN('G.u', G.u, 'c')}</label><label>IVA (%)${campoN('G.iva', G.iva, 'c')}</label><label>IVA<select data-k="G.ivaSobre">${opciones(PR.IVA, G.ivaSobre)}</select></label><label>NIT de DISMELEC<input type="text" data-k="G.nit" value="${E(G.nit)}" maxlength="20"></label><label>Ciudad<input type="text" data-k="G.ciudad" value="${E(G.ciudad)}" maxlength="60"></label></div></div>
      <div class="admin-card"><h2>Condiciones</h2>${cajasTexto('G.textos', G.textos)}</div>${cajaPresentacion()}`);
    ponerMiniaturas();
  }
  async function guardarAjustes() {
    const { sucio: _s, sigue, sigue0, ...d } = G, anio = PY.hoy().slice(0, 4);
    d.referencias = (d.referencias || []).filter((r) => String(r.nombre || '').trim());
    const prefijo = String(d.prefijo || '').trim() || PR.AJUSTES.prefijo;
    G.sucio = false;
    try { await com().doc('config').set({ ...d, prefijo, ...(PR.n0(sigue) !== sigue0 ? { consecutivo: { [anio]: Math.max(0, Math.round(PR.n0(sigue)) - 1) } } : {}) }, { merge: true }); G.sigue0 = PR.n0(sigue); cfg.pres = d.pres; cfg.referencias = d.referencias; G.referencias = d.referencias.map((r) => ({ ...r })); if (tab === 'ajustes') pintarAjustes(); estado('Guardado'); } catch (e) { G.sucio = true; estado(error(e), true); }
  }

  // ------------------------------------------------------------ buscador con sugerencias
  let sug = null; // {el, op: [{x, t}], i}
  function cerrarSug() { if (sug) { sug.caja.remove(); sug.el.removeAttribute('aria-expanded'); sug = null; } }
  function sugerir(el) {
    cerrarSug();
    const [que, k, sb = ''] = el.dataset.busca.split('|'), q = el.value.trim();
    const l = que === 'apu' ? apus.map((a) => ({ x: a, cod: a.codigo, t: a.nombre, g: a.grupo || '', u: a.unidad, v: null })) : ins[k].map((x) => ({ x, cod: x.cod, t: x.nombre, g: x.prov || '', u: x.unidad, v: x.precio }));
    const n = PR.norma(q), op = l.filter((o) => PR.coincide(q, o.cod, o.t, o.g)).sort((a, b) => (PR.norma(b.t).startsWith(n) - PR.norma(a.t).startsWith(n)) || a.t.localeCompare(b.t, 'es')).slice(0, 40);
    if (q) op.push({ nuevo: q });
    const caja = document.createElement('div');
    caja.className = 'pp-sug'; caja.setAttribute('role', 'listbox');
    caja.innerHTML = op.length ? op.map((o, i) => `<button type="button" role="option" tabindex="-1" data-op="${i}">${o.nuevo ? `<span>${que === 'apu' ? 'Crear la actividad' : 'Agregar a la lista'} «${E(o.nuevo)}»</span>` : `<span>${E(o.t)}<small>${E([o.cod, o.g].filter(Boolean).join(' · '))}</small></span><b>${que === 'apu' ? PY.plata(costoApu(o.x).total) : /%/.test(o.u) ? `${PR.ver(o.v)} %` : PY.plata(o.v)}<small>${E(o.u)}</small></b>`}</button>`).join('') : `<p>${que === 'apu' ? 'La biblioteca está vacía. Escribe el nombre de la actividad.' : 'La lista está vacía. Escribe el nombre para agregarlo.'}</p>`;
    document.body.append(caja);
    sug = { el, op, caja, i: -1, que, k, sb };
    ubicar();
    el.setAttribute('aria-expanded', 'true');
    caja.addEventListener('mousedown', (ev) => { ev.preventDefault(); const b = ev.target.closest('[data-op]'); if (b) tomar(+b.dataset.op).catch((e) => estado(error(e), true)); });
    marcar(q && op.length ? 0 : -1);
  }
  function ubicar() {
    const { el, caja } = sug, r = el.getBoundingClientRect(), bajo = innerHeight - r.bottom - 10, alto = Math.min(300, Math.max(bajo, r.top - 10));
    caja.style.cssText = `left:${Math.max(8, Math.min(r.left, innerWidth - Math.max(r.width, 340) - 8))}px;width:${Math.max(r.width, 340)}px;max-height:${alto}px;${bajo >= Math.min(220, caja.scrollHeight) || bajo > r.top ? `top:${r.bottom + 3}px` : `bottom:${innerHeight - r.top + 3}px`}`;
  }
  function marcar(i) { sug.i = i; [...sug.caja.querySelectorAll('[data-op]')].forEach((b, k) => { b.classList.toggle('act', k === i); if (k === i) b.scrollIntoView({ block: 'nearest' }); }); }
  async function tomar(i) {
    const { op, que, k, sb } = sug, o = op[i];
    cerrarSug();
    if (!o) return;
    if (que === 'apu') {
      const c = P.caps[+k];
      const y = { ...(o.nuevo ? { id: uid(), apu: '', cod: '', nombre: o.nuevo, unidad: 'und', cant: 1, precio: 0 } : aItem(o.x, 1)), ...(sb ? { sub: sb } : {}) };
      c.items.push(y); PR.ordenar(c);
      const j = c.items.indexOf(y);
      ensuciar(); sel = `${k}.${j}`; pintarArbol(); pintarPanel();
      foco(`P.caps.${k}.items.${j}.cant`);
      return;
    }
    const l = lineas(), x = o.nuevo ? await insumoNuevo(k, o.nuevo) : o.x;
    if (!x || lineas() !== l) return;
    if (l.some((q) => q.id === x.id && !PR.esPct(q)) && !confirm(`«${x.nombre}» ya está en este APU. ¿Agregarlo otra vez?`)) return;
    l.push({ ...completa({ t: k, id: x.id, cant: 1, rend: rendDe(dueno()) || 1 }), nombre: x.nombre, unidad: x.unidad, precio: x.precio, cod: x.cod });
    ensuciar(); if (P) pintarPanel(); else pintarPanelApu(); refrescar(); estado();
    foco(`${rutaLineas()}.${l.length - 1}.cant`);
  }
  function foco(k) { const e = raiz().querySelector(`[data-k="${k}"]`); if (e) { e.focus(); if (e.select) e.select(); } }

  // ------------------------------------------------------------ acciones
  async function bajarPropuesta(p) {
    const sim = !!p.simple, avisos = sim ? [] : PR.revisar(p), d = p.descarga || {};
    if (sim && !PR.propuesta(p).total && !confirm('La propuesta está en $ 0. ¿Descargar el PDF de todas formas?')) return;
    const radio = (n, v, t, s) => `<label><input type="radio" name="${n}" value="${v}"${s ? ' checked' : ''}> ${t}</label>`, t0 = d.tipo || 'resumen';
    const tarjeta = (v, [t, s]) => `<label class="pp-fmt"><input type="radio" name="tipo" value="${v}"${t0 === v ? ' checked' : ''}><span><b>${t}</b><small>${s}</small></span></label>`;
    const r = await dialogo({ titulo: 'Descargar propuesta', ok: 'Descargar', cuerpo: `<div class="pp-op"><div class="pp-fmts">${tarjeta('resumen', FORMATOS.resumen)}${tarjeta('tecnica', FORMATOS.tecnica)}</div>
      <p class="pa-sub">Los dos muestran solo capítulos y subcapítulos. Se ajustan en la pestaña Presentación.</p>
      ${sim ? '' : `<h3>Otros formatos</h3>${radio('tipo', 'pdf', 'PDF completo con actividades', t0 === 'pdf')}${radio('tipo', 'excel', 'Excel con fórmulas y resumen general', t0 === 'excel')}
      <h3>Presupuesto</h3>${radio('detalle', 'items', 'Capítulos, subcapítulos y actividades (PDF completo)', !d.detalle || d.detalle === 'items')}${radio('detalle', 'caps', 'Solo capítulos y subcapítulos', d.detalle === 'caps')}${radio('detalle', 'grupos', 'Por tipo de costo: materiales, mano de obra, equipos… (resumen)', d.detalle === 'grupos')}
      <h3>Costos</h3><label><input type="checkbox" name="apus"${d.apus ? ' checked' : ''}> Incluir los APUs (materiales, personal, equipos y precios)</label><p class="pa-sub">Sin esta opción, el cliente no ve cómo se compone cada valor unitario.</p>`}</div>
      ${avisos.length ? `<h3>Revisa antes de enviar</h3><ul class="pp-err">${avisos.slice(0, 12).map((x) => `<li>${E(x)}</li>`).join('')}${avisos.length > 12 ? `<li>Y ${avisos.length - 12} más.</li>` : ''}</ul>` : ''}`,
      alAbrir: (w) => { // solo se puede marcar lo que aplica a cada formato
        let auto = d.tipo === 'resumen' && d.detalle !== 'grupos'; // el resumido nunca lleva actividades
        const $$ = (s) => w.querySelector(s), ver = (ev) => {
          const t = $$('[name=tipo]:checked').value;
          if (sim) return;
          if (ev && ev.target.name === 'detalle') auto = false;
          const g = $$('[value=grupos]');
          g.disabled = t !== 'resumen'; if (g.disabled && g.checked) $$('[value=items]').checked = true;
          const it = $$('[value=items]');
          if (t === 'resumen' && it.checked) { $$('[value=caps]').checked = true; auto = true; } else if (t !== 'resumen' && auto) { it.checked = true; auto = false; }
          $$('[name=apus]').disabled = t === 'resumen' || t === 'tecnica';
          w.querySelectorAll('[name=detalle]').forEach((e) => { if (e !== g) e.disabled = t === 'excel' || t === 'tecnica' || (e === it && t === 'resumen'); });
        };
        w.addEventListener('change', ver); ver();
      } });
    if (!r) return;
    const op = sim ? { tipo: r.tipo } : { tipo: r.tipo, detalle: r.detalle || d.detalle || 'items', apus: ['resumen', 'tecnica'].includes(r.tipo) ? !!d.apus : !!r.apus };
    if (P && p === P && JSON.stringify(op) !== JSON.stringify(P.descarga)) { P.descarga = op; ensuciar(); }
    estado('Generando el archivo...');
    try {
      if (r.tipo === 'tecnica' || r.tipo === 'resumen') await armarPdf({ ...p, descarga: op }, r.tipo);
      else await (await archivos())[r.tipo]({ ...p, descarga: op, empresa: ajustes(), extra: extraApus() });
      estado();
    } catch (e) { estado(error(e), true); }
  }
  // Lo que los APUs en Excel necesitan y no va en cada línea
  const extraApus = () => ({ per: per(), sal: Object.fromEntries(Object.values(de).map((x) => [x.id, PR.n0(x.sal)])), cod: Object.fromEntries(Object.values(de).map((x) => [x.id, x.cod])), grupo: Object.fromEntries(apus.map((a) => [a.id, a.grupo || ''])) });
  async function bajarApus(l, tipo = 'apus') {
    l = l.filter((a) => a.lineas.length); if (!l.length) { estado('No hay APUs con insumos para descargar.', true); return; }
    estado('Generando el Excel...');
    try { await (await archivos())[tipo](l, ajustes(), extraApus()); estado(); } catch (e) { estado(error(e), true); }
  }
  async function actualizarPrecios() {
    const cambios = new Map(), nuevo = JSON.parse(JSON.stringify(P.caps));
    nuevo.forEach((c) => c.items.forEach((it) => (it.lineas || []).forEach((l) => { const x = de[l.id], obj = x && (l.t === 'mat' && PR.n0(l.inc) ? r2(x.precio * (1 + PR.n0(l.inc) / 100)) : x.precio); if (x && obj !== PR.n0(l.precio)) { cambios.set(`${l.id}|${l.precio}`, { x, antes: PR.n0(l.precio), obj }); l.precio = obj; } })));
    if (!cambios.size) { estado('Los precios ya están al día.'); return; }
    const a = PR.propuesta(P).total, b = PR.propuesta({ ...P, caps: nuevo }).total;
    const r = await dialogo({ titulo: 'Actualizar precios', ancho: 680, ok: 'Actualizar', sub: `El valor total pasa de ${PY.plata(a)} a <strong>${PY.plata(b)}</strong>.`, cuerpo: `<table class="pa-tabla"><thead><tr><th>Insumo</th><th class="n">En la propuesta</th><th class="n">En la lista</th></tr></thead><tbody>${[...cambios.values()].map((c) => `<tr><td>${E(c.x.nombre)}</td><td class="n">${PY.plata(c.antes)}</td><td class="n"><strong>${PY.plata(c.obj)}</strong></td></tr>`).join('')}</tbody></table>` });
    if (!r) return;
    P.caps = nuevo; cerrados = new Set(); ensuciar(); pintar();
  }
  async function crearProyecto() {
    if (P.sucio && !(await guardar())) return;
    const c = PR.propuesta(P), cl = P.cliente, aiu = c.a + c.i + c.u;
    // El descuento se reparte entre los rubros; el último se lleva el redondeo
    const base = [...(P.simple ? P.caps[0].items.map((x, j) => [x.nombre || `Renglón ${j + 1}`, c.caps[0].items[j].v]) : P.caps.map((q, i) => [q.nombre || `Capítulo ${i + 1}`, c.caps[i].sub])), ...(aiu ? [['Administración, imprevistos y utilidad', aiu]] : [])].map(([nombre, v]) => ({ nombre, valor: PR.peso(v * (1 - PR.n0(P.desc) / 100)), ejecutado: 0 }));
    if (base.length) base[base.length - 1].valor += c.base - base.reduce((s, x) => s + x.valor, 0);
    const rubros = [...base, ...(c.iva ? [{ nombre: 'IVA', valor: c.iva, ejecutado: 0 }] : [])];
    const datos = Object.fromEntries(Object.entries({ cliente: cl.nombre, municipio: cl.municipio, direccion: cl.direccion, contrato: `Propuesta ${P.numero}`, alcance: P.textos.alcance }).filter(([, v]) => v));
    const p = P, id = await PA.crearDesde({ nombre: P.titulo, datos, rubros });
    if (!id) return;
    p.proyecto = id; p.sucio = true; await guardar();
    if (P === p) nota();
    adminIrAModulo('proyectos-gestion');
  }
  const ACC = {
    nueva,
    renglon: () => { const l = P.caps[0].items; l.push(renglon()); ensuciar(); pintarArbol(); foco(`P.caps.0.items.${l.length - 1}.nombre`); },
    completa: () => { if (!confirm('Los renglones pasan a un presupuesto con capítulos y APUs. Los valores no cambian. ¿Continuar?')) return; P.simple = false; P.caps[0].nombre = P.caps[0].nombre || 'Obras eléctricas'; sel = ''; ensuciar(); pintar(); },
    guardar, 'inc-mat': incrementarMat, 'cz-corregir': corregirCodigos, 'sel-borrar': borrarVarios, 'sel-limpiar': () => { marcados.clear(); barraSel(); }, precios: actualizarPrecios, 'crear-proyecto': crearProyecto,
    'ver-proyecto': () => PA.irA(P.proyecto),
    volver: () => { if (!salir()) return; P = null; tab = 'props'; pintar(); },
    descargar: () => bajarPropuesta(P),
    subcap: () => { if (!P.caps.length) { estado('Agrega primero un capítulo.', true); return; } nuevoSub(sel ? +sel.split('.')[0] : P.caps.length - 1); },
    cap: () => { P.caps.push({ nombre: '', items: [] }); ensuciar(); pintarArbol(); foco(`P.caps.${P.caps.length - 1}.nombre`); },
    armar: () => { const it = item(); it.lineas = []; it.manual = it.precio; delete it.precio; ensuciar(); pintarPanel(); },
    'apu-traer': () => { const it = item(), a = apus.find((q) => q.id === it.apu); if (!a || !confirm('Se reemplazan los insumos, rendimientos y precios de esta actividad por los de la biblioteca. ¿Continuar?')) return; it.rend = a.rend || 0; it.lineas = a.lineas.map(completa); ensuciar(); pintarPanel(); },
    'apu-a-biblioteca': async () => {
      const it = item(), a = apus.find((q) => q.id === it.apu);
      const r = await dialogo({ titulo: 'Guardar en la biblioteca', sub: 'Los precios de la biblioteca son los de Materiales y personal.', ok: 'Guardar', cuerpo: `<div class="pa-campos pp-uno">${campo('nombre', 'Nombre', it.nombre, 'required maxlength="300"')}${campo('grupo', 'Grupo', a ? a.grupo : '', 'maxlength="80"')}${a ? `<div class="pp-op"><label><input type="radio" name="como" value="nuevo" checked> Guardar como APU nuevo</label><label><input type="radio" name="como" value="mismo"> Reemplazar ${E(a.codigo)}</label></div>` : ''}</div>` });
      if (!r) return;
      const mismo = a && r.como === 'mismo', ref = mismo ? apusRef().doc(a.id) : apusRef().doc(), d = fichaApu({ codigo: mismo ? a.codigo : '', nombre: r.nombre, unidad: it.unidad, grupo: r.grupo, nota: a ? a.nota : '', rend: it.rend, lineas: it.lineas.filter((l) => de[l.id]) });
      await ref.set(d); it.apu = ref.id; it.cod = d.codigo; ensuciar(); pintarPanel(); estado(`Guardado como ${d.codigo}.`);
    },
    version: async () => {
      if (!confirm(`La versión ${P.version} queda guardada como está y sigues trabajando en la ${P.version + 1}. ¿Crear la versión nueva?`)) return;
      if (!(await guardar())) return;
      await archivarVersion();
      P.version += 1; P.estado = 'borrador'; P.fecha = PY.hoy(); P.sucio = true;
      await guardar(); pintar(); estado(`Versión ${P.version} lista para editar.`);
    },
    // Borrar la versión en la que se trabaja: se sigue en la última guardada
    'version-borrar': async () => {
      const v = P.vers[0];
      if (!confirm(`¿Eliminar la versión ${P.version}, en la que estás trabajando? Sigues en la versión ${v.version}, tal como quedó guardada. No se puede deshacer.`)) return;
      Object.assign(P, JSON.parse(v.datos), { titulo: v.titulo, vigencia: v.vigencia, version: v.version, estado: v.estado || 'borrador', fecha: v.fecha, sucio: true });
      sel = ''; cerrados = new Set();
      if (!(await guardar())) return;
      await propsRef().doc(P.id).collection('contenido').doc(`v${v.version}`).delete();
      pintar(); estado(`Ahora trabajas en la versión ${P.version}.`);
    },
    duplicar: async () => { if (!salir()) return; P.sucio = false; await copiar(P); },
    eliminar: async () => { if (await borrarPropuesta(P)) { P = null; tab = 'props'; pintar(); } },
    'apu-nuevo': () => { if (!salir()) return; U = { id: '', codigo: PR.siguiente('APU', apus.map((a) => a.codigo)), nombre: '', unidad: 'und', grupo: f.grupo, nota: '', lineas: [], sucio: false }; filasApus(); pintarPanelApu(); foco('U.nombre'); },
    'apu-guardar': guardarApu,
    'apu-excel': () => bajarApus([U]),
    'apu-pdf': () => bajarApus([U], 'apusPdf'),
    'apus-pdf': () => bajarApus(verApus().map(abrirApu), 'apusPdf'),
    'apus-excel': () => bajarApus(verApus().map(abrirApu)),
    'apu-duplicar': () => { if (!salir()) return; U = { ...U, id: '', codigo: PR.siguiente('APU', apus.map((a) => a.codigo)), nombre: `${U.nombre} (copia)`, lineas: U.lineas.map((l) => ({ ...l })), sucio: true }; filasApus(); pintarPanelApu(); foco('U.nombre'); },
    'apu-eliminar': async () => { if (!confirm(`¿Eliminar ${U.codigo} de la biblioteca? Las propuestas que ya lo usan conservan su copia.`)) return; const id = U.id; U = null; await apusRef().doc(id).delete(); apus = apus.filter((a) => a.id !== id); pintarApus(); },
    plantilla: async () => { estado('Generando la plantilla...'); try { await (await archivos()).plantilla(ins, apus, per()); estado(); } catch (e) { estado(error(e), true); } },
    'ins-nuevo': async () => { if (await insumoNuevo(tipo)) { pintarIns(); estado('Guardado'); } },
    mas: () => { tope += 300; pintarIns(); },
    'ajustes-guardar': guardarAjustes,
    vista: () => vista(),
    'bajar-vista': async () => { estado('Generando el archivo...'); try { await armarPdf(P, fmt(P)); estado(); } catch (e) { estado(error(e), true); } },
    'ref-nueva': async () => {
      const v = (id) => $(id).value.trim(), r = { id: uid(), cap: v('pp-ref-cap'), nombre: v('pp-ref-nombre'), desc: v('pp-ref-desc') };
      if (!r.nombre) { estado('Escribe el nombre del proyecto de referencia.', true); $('pp-ref-nombre').focus(); return; }
      await agregarAlCatalogo(r); P.pres.refs.push(r.id); ensuciar(); pintarPres(); estado('Proyecto de referencia agregado.');
    },
    'ref-fila': () => { G.referencias.push({ id: uid(), cap: '', nombre: '', desc: '' }); ensuciar(); pintarAjustes(); foco(`G.referencias.${G.referencias.length - 1}.cap`); },
    'foto-emp-quitar': () => { G.pres.foto = 'ninguna'; ensuciar(); pintarAjustes(); },
    'foto-emp-def': () => { G.pres.foto = ''; ensuciar(); pintarAjustes(); },
    'foto-prop-quitar': () => { P.pres.emp.foto = 'ninguna'; ensuciar(); pintarPres(); },
    'foto-prop-def': () => { delete P.pres.emp.foto; ensuciar(); pintarPres(); },
  };
  async function copiar(p) { const { id: _i, numero: _n, ...d } = JSON.parse(JSON.stringify({ ...p, vers: undefined })); await crear({ ...d, titulo: `${p.titulo} (copia)` }); }
  function nuevoSub(i) { const c = P.caps[i]; c.subs = c.subs || []; c.subs.push({ id: uid(), nombre: '' }); cerrados.delete(c); ensuciar(); pintarArbol(); foco(`P.caps.${i}.subs.${c.subs.length - 1}.nombre`); }
  function mover(k) {
    const p = k.split('|'), n = +p.pop(), [que, i, j] = [p[0], +p[1], +p[2]], caps = P.caps, it = item(), c = caps[i];
    if (que === 'cap') { if (!caps[i + n]) return; [caps[i], caps[i + n]] = [caps[i + n], caps[i]]; } else if (que === 'sub') { // al llegar al borde pasa, con sus actividades, al capítulo vecino
      const l = c.subs, s = l[j], z = caps[i + n];
      if (l[j + n]) [l[j], l[j + n]] = [l[j + n], s]; else if (z) {
        l.splice(j, 1); z.subs = z.subs || []; if (n < 0) z.subs.push(s); else z.subs.unshift(s);
        z.items.push(...c.items.filter((x) => x.sub === s.id)); c.items = c.items.filter((x) => x.sub !== s.id); cerrados.delete(z);
      } else return;
    } else { // al llegar al borde pasa al subcapítulo o capítulo vecino
      const g = caps.flatMap((q) => ['', ...(q.subs || []).map((s) => s.id)].map((id) => ({ q, id }))), x = c.items[j], propio = (c.subs || []).some((s) => s.id === x.sub) ? x.sub : '';
      const l = c.items.filter((y) => ((c.subs || []).some((s) => s.id === y.sub) ? y.sub : '') === propio), otro = l[l.indexOf(x) + n];
      if (otro) { const b = c.items.indexOf(otro); [c.items[j], c.items[b]] = [otro, x]; } else {
        const z = g[g.findIndex((y) => y.q === c && y.id === propio) + n];
        if (!z) return;
        c.items.splice(j, 1); if (z.id) x.sub = z.id; else delete x.sub;
        if (n < 0) z.q.items.push(x); else z.q.items.unshift(x);
        cerrados.delete(z.q); cerrados.delete((z.q.subs || []).find((s) => s.id === z.id));
      }
    }
    caps.forEach(PR.ordenar);
    sel = ''; caps.forEach((c, a) => c.items.forEach((x, b) => { if (x === it) sel = `${a}.${b}`; }));
    ensuciar(); pintarArbol(); pintarPanel();
  }
  function quitar(k) {
    const [que, i, j] = k.split('|'), c = P.caps[+i], it = item();
    if (que === 'cap') { if (c.items.length && !confirm(`¿Quitar el capítulo «${c.nombre}» con ${PY.plural(c.items.length, 'actividad').replace('actividads', 'actividades')}?`)) return; P.caps.splice(+i, 1); } else if (que === 'sub') { const s = c.subs[+j], l = c.items.filter((x) => x.sub === s.id); if (l.length && !confirm(`¿Quitar el subcapítulo «${s.nombre}» con ${l.length === 1 ? '1 actividad' : `${l.length} actividades`}?`)) return; c.subs.splice(+j, 1); c.items = c.items.filter((x) => x.sub !== s.id); } else { if (c.items[+j].lineas && c.items[+j].lineas.length && !confirm(`¿Quitar «${c.items[+j].nombre}»?`)) return; c.items.splice(+j, 1); }
    sel = ''; P.caps.forEach((q, a) => q.items.forEach((x, b) => { if (x === it) sel = `${a}.${b}`; }));
    ensuciar(); pintarArbol(); pintarPanel();
  }

  function poner(ruta, v) { const k = ruta.split('.'), u = k.pop(); let o = { P, U, G }; for (const q of k) { o = o && o[q]; } if (o) o[u] = v; }
  function escribir(el) {
    const k = el.dataset.k;
    poner(k, el.dataset.n ? (PR.numero(el.value, el.dataset.n === 'c') == null ? 0 : Math.max(0, PR.numero(el.value, el.dataset.n === 'c'))) : el.value);
    ensuciar();
    if (k === 'P.estado') nota();
    if (k === 'P.titulo' || k === 'P.numero') $('pp-titulo').textContent = `${P.numero} · ${P.titulo}`;
    if (P || U) refrescar();
    if (P && ptab === 'pres') vistaLuego();
  }
  function enganchar() {
    const m = raiz();
    const mal = (e) => { console.error(e); estado(error(e), true); };
    m.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button'), tr = ev.target.closest('tr'), x = b ? b.dataset : {};
      try {
        if (b) {
          if (x.a) { if (b.disabled) return; b.disabled = true; try { await ACC[x.a](b); } finally { b.disabled = false; if (b.id === 'pp-guardar') estado($('pp-estado') && $('pp-estado').textContent, $('pp-estado') && $('pp-estado').classList.contains('err')); } return; }
          if (x.tab) { if (x.tab === tab || !salir()) return; U = G = null; tab = x.tab; tope = 150; pintar(); return; }
          if (x.ptab) { ptab = x.ptab; pintar(); return; }
          if (x.estado) { f.estado = f.estado === x.estado ? '' : x.estado; pintarLista(); return; }
          if (x.duplicar) { b.disabled = true; await copiar(await traer(x.duplicar)); return; }
          if (x.propBorrar) { if (await borrarPropuesta(props.find((q) => q.id === x.propBorrar))) estado('Propuesta eliminada'); return; }
          if (x.plegar) { const [a, b2] = x.plegar.split('|'), c = b2 ? P.caps[+a].subs[+b2] : P.caps[+a]; if (!cerrados.delete(c)) cerrados.add(c); pintarArbol(); return; }
          if (x.subcap) { nuevoSub(+x.subcap); return; }
          if (x.mover) { mover(x.mover); return; }
          if (x.quitar) { quitar(x.quitar); return; }
          if (x.sinLinea) { lineas().splice(+x.sinLinea, 1); ensuciar(); if (P) pintarPanel(); else pintarPanelApu(); return; }
          if (x.tipo) { if (x.tipo !== tipo) marcados.clear(); tipo = x.tipo; tope = 150; pintarIns(); return; }
          if (x.insBorrar) {
            const q = de[x.insBorrar], u = usos(q.id);
            if (u.length) { alert(`«${q.nombre}» está en ${PY.plural(u.length, 'APU')} (${u.slice(0, 4).map((a) => a.codigo).join(', ')}${u.length > 4 ? '…' : ''}). Quítalo de ahí primero.`); return; }
            if (!confirm(`¿Eliminar «${q.nombre}» de la lista?`)) return;
            await cambiarLista(q.t, (l) => l.filter((y) => y.id !== q.id)); pintarIns(); return;
          }
          if (x.formato) { if (fmt(P) !== x.formato) { P.descarga = { ...(P.descarga || {}), tipo: x.formato }; ensuciar(); pintarPres(); } return; }
          if (x.fotoMover) { const [j, n] = x.fotoMover.split('|').map(Number), l = P.pres.fotos; if (!l[j + n]) return; [l[j], l[j + n]] = [l[j + n], l[j]]; ensuciar(); pintarPres(); return; }
          if (x.fotoQuitar) { P.pres.fotos.splice(+x.fotoQuitar, 1); ensuciar(); pintarPres(); return; }
          if (x.refQuitar) { G.referencias.splice(+x.refQuitar, 1); ensuciar(); pintarAjustes(); return; }
          if (x.verBajar) { await bajarPropuesta(deVersion(P.vers.find((v) => String(v.version) === x.verBajar))); return; }
          if (x.verBorrar) {
            if (!confirm(`¿Eliminar la versión ${x.verBorrar} guardada? La versión ${P.version}, en la que estás trabajando, no cambia. No se puede deshacer.`)) return;
            await propsRef().doc(P.id).collection('contenido').doc(`v${x.verBorrar}`).delete();
            await pintarVersiones(); estado('Versión eliminada'); return;
          }
          if (x.verUsar) {
            const v = P.vers.find((q) => String(q.version) === x.verUsar);
            if (!confirm(`La versión ${P.version} queda guardada y la ${P.version + 1} empieza con el contenido de la ${v.version}. ¿Continuar?`) || !(await guardar())) return;
            await archivarVersion();
            Object.assign(P, JSON.parse(v.datos), { titulo: v.titulo, vigencia: v.vigencia, version: P.version + 1, estado: 'borrador', fecha: PY.hoy(), sucio: true });
            sel = ''; await guardar(); pintar();
          }
          return;
        }
        if (!tr || ev.target.closest('a')) return;
        if (tr.dataset.abrir) await abrir(tr.dataset.abrir);
        else if (tr.dataset.sel) elegir(tr.dataset.sel);
        else if (tr.dataset.apu) { if (U && U.id === tr.dataset.apu) return; if (!salir()) return; U = abrirApu(apus.find((a) => a.id === tr.dataset.apu)); filasApus(); pintarPanelApu(); estado(); }
      } catch (e) { mal(e); }
    });
    m.addEventListener('input', (ev) => {
      if (ev.target.dataset.i) ev.target.dataset.esc = '1';
      const el = ev.target, x = el.dataset;
      if (x.k) escribir(el);
      else if ('rend' in x) rendTodo(Math.max(0, PR.numero(el.value, true) || 0));
      else if (x.busca) sugerir(el);
      else if (x.filtro) { f[x.filtro] = el.value; if (x.filtro === 'props') filasLista(); else if (x.filtro === 'apus') filasApus(); else { tope = 150; pintarIns(); const n = m.querySelector('[data-filtro=ins]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }
    });
    m.addEventListener('change', (ev) => {
      if ('sel' in ev.target.dataset) { if (ev.target.checked) marcados.add(ev.target.dataset.sel); else marcados.delete(ev.target.dataset.sel); barraSel(); return; }
      if ('selTodos' in ev.target.dataset) { verIns.forEach((id) => (ev.target.checked ? marcados.add(id) : marcados.delete(id))); barraSel(); return; }
      if ('rendfila' in ev.target.dataset) { // un solo rendimiento, o uno por fila
        const l = lineas();
        if (ev.target.checked) rendFila = l; else { rendFila = null; if (comun(l) === '' && conRend(l).length) rendTodo(PR.n0(conRend(l)[0].rend)); }
        if (P) pintarPanel(); else pintarPanelApu();
        return;
      }
      const el = ev.target, x = el.dataset;
      if (x.n) el.value = x.n === 'p' ? PR.ver(PR.numero(el.value) || 0, 2) : PR.verCant(PR.numero(el.value, true) || 0);
      else if (x.p) guardarPersonal(el).catch(mal);
      else if (x.i) guardarCelda(el).catch(mal);
      else if (x.fsel) { f[x.fsel] = el.value; pintarLista(); const n = m.querySelector(`[data-fsel=${x.fsel}]`); if (n) n.focus(); }
      else if ('grupo' in x && el.tagName === 'SELECT') { f.grupo = el.value; filasApus(); }
      else if (x.k === 'P.cliente.nombre') { // cliente conocido: trae sus datos
        const a = props.find((p) => p.cliente === el.value.trim() && p.contacto), c = P.cliente;
        if (a && !['nit', 'contacto', 'telefono', 'correo'].some((k) => c[k])) { P.cliente = { ...a.contacto, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v)) }; pintarDatos(); }
      } else if (el.id === 'pp-excel' && el.files[0]) { const a = el.files[0]; el.value = ''; cargarExcel(a).catch(mal); }
      else if (el.id === 'pp-cotiz' && el.files[0]) { const a = el.files[0]; el.value = ''; cargarCotizacion(a).catch(mal); }
      else if ('portada' in x) { P.descarga = { ...(P.descarga || {}), portada: el.checked }; ensuciar(); pintarPres(); }
      else if (x.ref) { const l = P.pres.refs, k = l.indexOf(x.ref); if (el.checked && k < 0) l.push(x.ref); if (!el.checked && k >= 0) l.splice(k, 1); ensuciar(); vistaLuego(); }
      else if ('traerProy' in x && el.value) {
        const r = desdeProyecto(el.value); el.value = '';
        if (!r) return;
        if (G && tab === 'ajustes') { G.referencias.push(r); ensuciar(); pintarAjustes(); } else agregarAlCatalogo(r).then(() => { P.pres.refs.push(r.id); ensuciar(); pintarPres(); }).catch(mal);
      } else if (el.id === 'pp-fotos' && el.files.length) {
        const l = [...el.files], p = P; el.value = '';
        agregarFotos(l, (id, nombre) => { p.pres.fotos.push({ id, titulo: nombre, texto: '' }); }).then(() => { if (P === p) { ensuciar(); if (ptab === 'pres') pintarPres(); } }).catch(mal);
      } else if (el.id === 'pp-foto-prop' && el.files[0]) {
        const a = el.files[0], p = P; el.value = '';
        agregarFotos([a], (id) => { p.pres.emp.foto = id; }).then(() => { if (P === p) { ensuciar(); if (ptab === 'pres') pintarPres(); } }).catch(mal);
      } else if (el.id === 'pp-foto-emp' && el.files[0]) {
        const a = el.files[0]; el.value = '';
        agregarFotos([a], (id) => { G.pres.foto = id; }).then(() => { ensuciar(); pintarAjustes(); }).catch(mal);
      }
    });
    m.addEventListener('focusin', (ev) => {
      const el = ev.target, tr = el.closest('tr[data-sel]');
      if (el.dataset.busca) sugerir(el); else cerrarSug();
      if (tr && /INPUT|TEXTAREA/.test(el.tagName)) elegir(tr.dataset.sel);
      if (el.classList.contains('pp-n')) setTimeout(() => { if (document.activeElement === el) el.select(); }, 0);
    });
    m.addEventListener('focusout', (ev) => { if (sug && ev.target === sug.el) { ev.target.value = ''; cerrarSug(); } });
    m.addEventListener('keydown', (ev) => {
      const el = ev.target;
      if (!sug && el.dataset.busca && (ev.key === 'Enter' || ev.key === 'ArrowDown')) sugerir(el);
      if (sug && el === sug.el) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); const n = sug.op.length; if (n) marcar((sug.i + (ev.key === 'ArrowDown' ? 1 : -1) + n) % n); } else if (ev.key === 'Enter') { ev.preventDefault(); if (sug.i >= 0) tomar(sug.i).catch(mal); } else if (ev.key === 'Escape') { ev.preventDefault(); el.value = ''; cerrarSug(); }
        return;
      }
      // Enter y flechas bajan o suben por la misma columna, como en Excel
      if ((ev.key === 'Enter' || ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && (el.type === 'text' || (el.tagName === 'TEXTAREA' && ev.key === 'Enter')) && el.closest('.pa-tabla') && (el.dataset.k || el.dataset.i)) {
        const campoDe = (e) => (e.dataset.k || e.dataset.i).split(/[.|]/).pop(), l = [...el.closest('table').querySelectorAll('[data-k],[data-i]')].filter((e) => campoDe(e) === campoDe(el)), q = l[l.indexOf(el) + (ev.key === 'ArrowUp' ? -1 : 1)];
        ev.preventDefault(); if (q) q.focus(); else if (ev.key === 'Enter') el.blur();
      }
    });
    // Soltar el Excel sobre la pestaña de precios
    m.addEventListener('dragover', (ev) => { if (tab === 'ins' && !P && [...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); m.classList.add('pp-suelta'); } });
    m.addEventListener('dragleave', (ev) => { if (!m.contains(ev.relatedTarget)) m.classList.remove('pp-suelta'); });
    m.addEventListener('drop', (ev) => { m.classList.remove('pp-suelta'); if (tab !== 'ins' || P || !ev.dataTransfer.files[0]) return; ev.preventDefault(); const f = ev.dataTransfer.files[0]; (/\.pdf$/i.test(f.name) ? cargarCotizacion(f) : cargarExcel(f)).catch(mal); });
    addEventListener('scroll', (ev) => { if (sug && !sug.caja.contains(ev.target)) ubicar(); }, true);
    addEventListener('keydown', (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's' && !m.hidden && $('pp-guardar')) { ev.preventDefault(); if (document.activeElement) document.activeElement.blur(); $('pp-guardar').click(); } });
    addEventListener('beforeunload', (ev) => { if (sucio()) ev.preventDefault(); });
  }

  // Para el buscador general: la lista (null mientras carga) y abrir una propuesta
  async function irA(id) {
    adminIrAModulo('propuestas');
    if (P && P.id === id) return;
    await abrir(id);
  }
  return { iniciar, detener, mostrar, cargar: mostrar, irA, propuestas: () => (faltan && !faltan.has('props') ? props : null) };
})();
