// DISMELEC -- módulo "Dimensionamiento solar" del panel privado.
// Cálculo: solar-core.js (SOL). Resultados: solar-vista.js (SOLV).
//   comercial/base/solar/{id}   estudio: ficha + datos (JSON con escenarios)
//   comercial/config.solar      valores por defecto de los estudios nuevos
//   proyectos/{pid}.solar       copia de los escenarios visibles para el
//                               cliente; es lo único que él puede leer
const PS = (() => {
  const $ = (id) => document.getElementById(id);
  const E = PY.esc, n = SOLV.n, ahora = () => firebase.firestore.FieldValue.serverTimestamp(), uid = () => Math.random().toString(36).slice(2, 10);
  const com = () => dismelecDb.collection('comercial'), base = () => com().doc('base').collection('solar'), raiz = () => $('modulo-solar');
  const error = (e) => (e && e.code === 'permission-denied' ? 'La base de datos no dio permiso para guardar.' : (e && e.message) || 'No se pudo completar.');
  const copia = (x) => JSON.parse(JSON.stringify(x));
  let yo = null, listo = false, soltar = null, estudios = null, cfg = {}, filtro = '', ocupado = false;
  let A = null, R = null, k0 = 0; // A: estudio abierto; R: resultado del escenario k0
  const esc0 = () => A.escenarios[k0], ent = () => esc0().e;

  // ------------------------------------------------------------ datos
  function iniciar(u) { detener(); yo = u; if (!listo) { listo = true; enganchar(); } if (!raiz().hidden) mostrar(); }
  function detener() { if (soltar) soltar(); soltar = null; yo = null; A = R = null; estudios = null; raiz().innerHTML = ''; }
  async function mostrar() {
    if (!yo) return;
    if (A) { pintarResultado(); return; }
    if (soltar) return;
    raiz().innerHTML = '<div class="pa so"><p class="py-vacio">Cargando…</p></div>';
    const hora = (x) => (x.modificado_en ? +x.modificado_en.toDate() : 0);
    soltar = base().onSnapshot((s) => {
      estudios = s.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id })).sort((a, b) => hora(b) - hora(a));
      if (!A) pintarLista();
    }, (e) => { raiz().innerHTML = `<div class="pa so"><div class="admin-card"><p class="pa-sub">${E(error(e))}</p></div></div>`; soltar = null; });
    com().doc('config').get().then((d) => { cfg = (d.data() || {}).solar || {}; }).catch(() => {});
    PY.libreria('assets/js/solar-datos.js').then(() => { if (A) pintarEntradas(); }).catch(() => {});
  }
  const lugares = () => (typeof SOL_LUGARES === 'undefined' ? [] : SOL_LUGARES);
  const nuevaEntrada = () => {
    const e = SOL.completar(copia(cfg)), l = lugares().find((x) => x[0] === '41001'); // Neiva
    if (l) e.lugar = SOL.lugarDe(l);
    return e;
  };
  const sucio = () => !!(A && A.sucio);
  const salir = () => !sucio() || confirm('Hay cambios sin guardar en este estudio. ¿Salir de todas formas?');
  function estado(txt, malo) {
    const s = $('so-estado'), b = $('so-guardar');
    if (s) { s.textContent = txt || (sucio() ? 'Cambios sin guardar' : ''); s.className = malo ? 'admin-status err' : !txt && sucio() ? 'pa-pend' : 'admin-status ok'; }
    if (b) b.disabled = !sucio() || ocupado;
  }
  const ensuciar = () => { A.sucio = true; estado(); };

  // ------------------------------------------------------------ listado
  function pintarLista() {
    const nomP = Object.fromEntries(PA.proyectos().map((p) => [p.id, p.nombre]));
    const l = (estudios || []).filter((x) => !PR.norma(filtro) || PR.coincide(filtro, x.nombre, x.cliente, x.lugar, nomP[x.proyecto]));
    const fila = (x) => {
      const r = x.resumen || {};
      return `<tr data-abrir="${E(x.id)}"><td><strong>${E(x.nombre)}</strong>${x.cliente ? `<small>${E(x.cliente)}</small>` : ''}</td><td>${E(x.lugar)}</td><td>${E(nomP[x.proyecto] || '')}</td><td class="n">${n(r.kwp, 2)} kWp</td><td class="n">${n(r.paneles)}</td><td class="n">${n(r.gen)} kWh</td><td class="n">${n(r.cobertura, 1)} %</td><td>${r.publicados ? `<span class="py-chip ok">${PY.plural(r.publicados, 'escenario')}</span>` : ''}</td><td class="n"><button type="button" class="pc-mini" data-duplicar="${E(x.id)}">Duplicar</button> <button type="button" class="pc-mini py-borrar" data-borrar="${E(x.id)}">Eliminar</button></td></tr>`;
    };
    raiz().innerHTML = `<div class="pa so"><div class="pa-cab"><h1 class="solo-lector">Dimensionamiento solar</h1><div class="der"><span id="so-estado"></span><input type="search" class="pa-buscar" id="so-filtro" placeholder="Buscar estudio" value="${E(filtro)}"><button type="button" class="btn btn-primary btn-sm" data-a="nuevo">Nuevo estudio</button></div></div>
      <div class="admin-card">${l.length ? `<div class="pa-scroll"><table class="pa-tabla pa-lista"><thead><tr><th>Estudio</th><th>Ubicación</th><th>Proyecto del portal</th><th class="n">Potencia</th><th class="n">Paneles</th><th class="n">Generación al mes</th><th class="n">Cobertura</th><th>Cliente ve</th><th></th></tr></thead><tbody>${l.map(fila).join('')}</tbody></table></div>` : `<div class="py-vacio">${(estudios || []).length ? 'Nada coincide con la búsqueda.' : 'Crea el primer estudio: con un solo recibo de energía ya se puede dimensionar.'}</div>`}</div></div>`;
  }
  function crear(datos) {
    A = { id: base().doc().id, nombre: 'Estudio solar', cliente: '', proyecto: '', rev: 0, sucio: true, escenarios: [{ id: uid(), nombre: 'Escenario 1', publicado: false, version: 1, hist: [], e: nuevaEntrada() }], ...datos };
    k0 = 0; pintar();
  }
  function abrir(id, otro) {
    const d = estudios.find((x) => x.id === id);
    const l = JSON.parse(d.datos).escenarios.map((x) => ({ ...x, e: SOL.completar(x.e) }));
    if (otro) { crear({ nombre: `${d.nombre} (copia)`, cliente: d.cliente, escenarios: l.map((x) => ({ ...x, id: uid(), publicado: false, hist: [], version: 1 })) }); return; }
    A = { id, nombre: d.nombre, cliente: d.cliente || '', proyecto: d.proyecto || '', rev: d.rev || 0, sucio: false, escenarios: l };
    k0 = 0; pintar();
  }
  // Guarda el estudio y, en la misma operación, lo que ve el cliente
  async function guardar() {
    if (!A.nombre.trim()) { estado('Escribe el nombre del estudio.', true); return false; }
    const a = A, r = SOL.calcular(a.escenarios[0].e), pub = a.escenarios.filter((x) => x.publicado), datos = JSON.stringify({ escenarios: a.escenarios });
    if (pub.length && !a.proyecto) { estado('Elige el proyecto del portal donde el cliente verá los escenarios.', true); return false; }
    ocupado = true; a.sucio = false; estado('Guardando...');
    try {
      a.rev = await dismelecDb.runTransaction(async (tx) => {
        const ref = base().doc(a.id), x = (await tx.get(ref)).data();
        if (x && (x.rev || 0) !== a.rev) throw new Error('Otra persona guardó cambios en este estudio. Ciérralo y vuelve a abrirlo.');
        const ids = [...new Set([x && x.proyecto, a.proyecto].filter(Boolean))], ps = await Promise.all(ids.map((p) => tx.get(PY.ref(p))));
        ps.forEach((p) => {
          if (!p.exists) { if (p.id === a.proyecto) throw new Error('El proyecto elegido ya no existe. Elige otro.'); return; }
          const antes = p.data().solar || [], otros = antes.filter((q) => q.estudio !== a.id);
          const mios = p.id === a.proyecto ? pub.map((q) => ({ estudio: a.id, id: q.id, nombre: q.nombre, version: q.version, fecha: PY.hoy(), datos: JSON.stringify(q.e) })) : [];
          if (mios.length || otros.length !== antes.length) tx.update(p.ref, { solar: [...otros, ...mios] });
        });
        tx.set(ref, { nombre: a.nombre.trim(), cliente: a.cliente.trim(), proyecto: a.proyecto, lugar: a.escenarios[0].e.lugar.nombre || '', datos, resumen: { kwp: r.kwp, paneles: r.paneles, gen: r.genProm, cobertura: r.cobertura, publicados: pub.length }, rev: a.rev + 1, modificado_en: ahora(), modificado_por: yo.nombre || '' });
        return a.rev + 1;
      });
      ocupado = false; if (A === a) estado(a.sucio ? '' : 'Guardado');
      return true;
    } catch (e) { ocupado = false; a.sucio = true; if (A === a) estado(error(e), true); return false; }
  }

  // Borra el estudio y lo que el cliente veía de él
  async function borrar(id) {
    const d = estudios.find((x) => x.id === id), pub = (d.resumen || {}).publicados;
    if (!confirm(`¿Eliminar el estudio «${d.nombre}» con sus escenarios y versiones? No se puede deshacer.${pub ? ' El cliente dejará de verlo en su portal.' : ''}`)) return;
    await dismelecDb.runTransaction(async (tx) => {
      const ref = base().doc(id), x = (await tx.get(ref)).data() || {}, p = x.proyecto ? await tx.get(PY.ref(x.proyecto)) : null;
      const antes = (p && p.exists && p.data().solar) || [], otros = antes.filter((q) => q.estudio !== id);
      if (otros.length !== antes.length) tx.update(p.ref, { solar: otros });
      tx.delete(ref);
    });
    estado('Estudio eliminado');
  }

  // ------------------------------------------------------------ estudio abierto
  function pintar() {
    const ps = PA.proyectos(), car = (t, q, o = {}) => `<section class="pc-card"><header><h2>${t}</h2>${o.ley || ''}</header><div data-so="${q}"></div>${o.mas || ''}</section>`;
    raiz().innerHTML = `<div class="pa so"><div class="pa-cab"><button type="button" class="btn btn-outline-dark btn-sm" data-a="volver">Estudios</button><input type="text" class="so-titulo" data-s="nombre" value="${E(A.nombre)}" maxlength="140" aria-label="Nombre del estudio"><div class="der"><span id="so-estado"></span><button type="button" class="btn btn-outline-dark btn-sm" data-a="excel">Descargar Excel</button><button type="button" class="btn btn-primary btn-sm" id="so-guardar" data-a="guardar">Guardar</button></div></div>
      <div class="so-barra"><label>Cliente <input type="text" data-s="cliente" value="${E(A.cliente)}" maxlength="140"></label><label>Proyecto del portal <select data-s="proyecto"><option value="">Sin asignar</option>${ps.map((p) => `<option value="${E(p.id)}"${p.id === A.proyecto ? ' selected' : ''}>${E(p.nombre)}</option>`).join('')}</select></label><div id="so-esc"></div></div>
      <div class="pc-kpis so-kpis" data-so="kpis"></div>
      <div class="so-dos"><div class="so-izq so-f" id="so-ent"></div><div class="so-der" id="so-res"><ul class="so-alertas" data-so="alertas"></ul>
        ${car('Consumo y generación por mes', 'mensual', { ley: SOLV.LEY.mes, mas: '<details><summary>Ver la tabla mes a mes</summary><div class="pa-scroll" data-so="tablaMeses"></div></details>' })}
        ${car('Sistema sugerido', 'sistema')}
        <div class="so-par so-f" id="so-ent2"></div>
        <div class="so-par">${car('Día promedio', 'diaria', { ley: SOLV.LEY.dia })}${car('Generación a <span data-v="anios"></span> años', 'anual')}</div>
        ${car('Balance de energía', 'balance', { mas: '<details><summary>Ver la tabla año a año</summary><div class="pa-scroll" data-so="tablaAnios"></div></details>' })}
        <div id="so-comp"></div></div></div></div>`;
    pintarEscenarios(); pintarEntradas(); estado();
  }
  function pintarEscenarios() {
    const x = esc0();
    $('so-esc').innerHTML = `<div class="pc-seg so-tabs">${A.escenarios.map((q, i) => `<button type="button" data-esc="${i}" aria-pressed="${i === k0}">${E(q.nombre)}${q.publicado ? ' <i title="El cliente lo ve"></i>' : ''}</button>`).join('')}</div><button type="button" class="pc-mini" data-a="esc-nuevo" title="Copia este escenario para comparar">Nuevo escenario</button>
      <label>Nombre <input type="text" data-x="nombre" value="${E(x.nombre)}" maxlength="60"></label><label class="so-ver"><input type="checkbox" data-x="publicado"${x.publicado ? ' checked' : ''}> El cliente lo ve</label>
      <span class="so-version">Versión ${x.version}</span><button type="button" class="pc-mini" data-a="version" title="Guarda cómo está ahora para poder volver">Guardar versión</button>${x.hist.length ? `<select data-hist aria-label="Volver a una versión"><option value="">Volver a…</option>${x.hist.map((h, i) => `<option value="${i}">Versión ${h.v} (${PY.fLarga(h.fecha)})</option>`).reverse().join('')}</select>` : ''}${A.escenarios.length > 1 ? '<button type="button" class="pc-mini" data-a="esc-quitar">Quitar</button>' : ''}`;
  }

  // ---- entradas
  const val = (k) => k.split('.').reduce((o, q) => (o === null || o === undefined ? o : o[q]), ent());
  const mostrarN = (v, mil) => (v === null || v === undefined || v === '' ? '' : mil ? PR.ver(v, 2) : PR.verCant(v));
  const campo = (k, t, uni = '', o = {}) => `<label${o.tit ? ` title="${o.tit}"` : ''}>${t}<span class="so-in u${!uni ? 0 : uni.length < 2 ? 1 : uni.length < 4 ? 2 : 3}"><input type="text" inputmode="decimal" class="pp-n" data-e="${k}"${o.mil ? ' data-mil' : ''}${o.vacio ? ` data-vacio placeholder="${o.vacio}"` : ''} value="${o.cero && !val(k) ? '' : mostrarN(val(k), o.mil)}">${uni ? `<em>${uni}</em>` : ''}</span></label>`;
  const elegir = (k, op) => `<select data-e="${k}" data-txt>${Object.entries(op).map(([a, b]) => `<option value="${a}"${String(val(k)) === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
  const seg = (k, op) => `<div class="pc-seg">${op.map(([a, b]) => `<button type="button" data-seg="${k}|${a}" aria-pressed="${String(val(k)) === String(a)}">${b}</button>`).join('')}</div>`;
  const marca = (k, t) => `<label class="so-ver"><input type="checkbox" data-e="${k}"${val(k) ? ' checked' : ''}> ${t}</label>`;
  const doce = (k, o = {}) => `<div class="so-doce">${SOL.MESES.map((m, i) => `<label>${m.slice(0, 3)}<input type="text" inputmode="decimal" class="pp-n" data-e="${k}.${i}"${o.mil ? ' data-mil' : ''}${o.vacio ? ' data-vacio' : ''} value="${mostrarN(val(`${k}.${i}`), o.mil)}" aria-label="${o.rot} ${m}"></label>`).join('')}</div>`;
  const abiertas = new Set();
  const mas = (k, t, h) => `<details data-mas="${k}"${abiertas.has(k) ? ' open' : ''}><summary>${t}</summary>${h}</details>`;
  function pintarEntradas() {
    if (!$('so-ent')) return;
    const e = ent(), c = e.consumo, s = e.sistema, p = e.perdidas, micro = e.inversor.tipo === 'micro';
    $('so-ent').innerHTML = `
      <section class="pc-card"><header><h2>Consumo</h2><div class="pc-acc">${seg('consumo.modo', [['meses', 'Por meses'], ['promedio', 'Promedio'], ['diario', 'Diario']])}</div></header>
        ${c.modo === 'meses' ? `${doce('consumo.meses', { mil: 1, vacio: 1, rot: 'Consumo de' })}<p class="pa-sub">Llena los kWh de los recibos que tengas. Los meses vacíos se estiman (en gris). <span data-v="lectura"></span></p>` : `<div class="so-campos">${c.modo === 'promedio' ? campo('consumo.promedio', 'Promedio mensual', 'kWh/mes', { mil: 1, vacio: '0' }) : campo('consumo.diario', 'Consumo diario', 'kWh/día', { mil: 1, vacio: '0' })}<label>Proyección del año<output data-v="anualc"></output></label></div>`}
        <div class="so-campos">${campo('consumo.diurno', 'Consumo de 6:00 a 18:00', '%')}<label>Consumo de noche<output data-v="noche"></output></label></div>
        ${marca('consumo.estacional', 'Ajustar los meses estimados por estacionalidad')}
        ${mas('est', 'Índice estacional y curva horaria', `<p class="pa-sub">Índice de cada mes (1 = promedio). Vacío: se estima con la temperatura del lugar, 2 % por grado.</p>${doce('consumo.indice', { vacio: 1, rot: 'Índice de' })}<label class="pa-lab">Curva horaria: 24 valores de 0:00 a 23:00, en kWh o en %<textarea data-curva rows="2" placeholder="Pega aquí los 24 valores. Vacío usa el porcentaje de día y noche.">${Array.isArray(c.curva) ? c.curva.map((x) => PR.verCant(x)).join('  ') : ''}</textarea></label><p class="pa-sub" data-v="curva"></p>`)}
      </section>
      <section class="pc-card"><header><h2>Ubicación</h2></header>
        <label class="pa-lab">Municipio<input type="text" data-lugar list="so-lugares" value="${E(e.lugar.nombre)}" placeholder="Escribe el municipio"></label><datalist id="so-lugares">${lugares().map((l) => `<option value="${E(`${l[1]}, ${l[2]}`)}">`).join('')}</datalist>
        <div class="so-campos tres">${campo('lugar.lat', 'Latitud')}${campo('lugar.lon', 'Longitud')}<label>HSP promedio<output data-v="hsp"></output></label></div>
        <p class="pa-sub" data-v="fuente"></p>
        ${mas('hsp', 'Horas solares pico mes a mes (kWh/m² día)', `${doce('lugar.hsp', { rot: 'HSP de' })}<button type="button" class="pc-mini" data-a="hsp">Volver a los valores del lugar</button>`)}
      </section>
      <section class="pc-card"><header><h2>Sistema</h2></header>
        <label class="pa-lab">Cobertura objetivo: <b data-v="cob"></b><input type="range" min="10" max="150" step="5" data-e="sistema.cobertura" value="${Number(s.cobertura) || 0}"></label>
        <div class="so-campos tres">${campo('sistema.wp', 'Panel', 'Wp')}${campo('sistema.largo', 'Largo', 'm')}${campo('sistema.ancho', 'Ancho', 'm')}</div>
        <div class="so-campos"><div class="pa-lab">Cantidad de paneles${seg('sistema.auto', [[true, 'Automática'], [false, 'Manual']])}</div>${s.auto ? '<label>Paneles<output data-v="paneles"></output></label>' : campo('sistema.paneles', 'Paneles')}</div>
        <div class="so-campos">${campo('sistema.inclinacion', 'Inclinación', '°')}<label>Orientación${elegir('sistema.azimut', SOL.RUMBOS)}</label>${campo('sistema.area', 'Área disponible', 'm²', { mil: 1, vacio: 'Sin dato' })}${campo('sistema.ocupacion', 'Factor de espacio', '×', { tit: 'Área de los paneles más pasillos y separación entre filas: 1,15 en techo, 1,5 o más en suelo' })}</div>
        ${marca('sistema.limitar', 'No pasar del área disponible')}<p class="pa-sub">Eficiencia del panel: <b data-v="efi"></b></p>
      </section>
      <section class="pc-card"><header><h2>Pérdidas: PR <span data-v="pr"></span></h2><div class="pc-acc">${seg('perdidas.directo', [[false, 'Desglosadas'], [true, 'PR directo']])}</div></header>
        <div class="so-campos tres">${p.directo ? campo('perdidas.pr', 'Performance ratio', '%') : SOL.PERDIDAS.map(([k, t]) => campo(`perdidas.${k}`, t, '%')).join('')}</div>
      </section>
      <button type="button" class="pc-mini" data-a="defecto" title="Panel, pérdidas, inversor y proyección">Usar estos parámetros en los estudios nuevos</button>`;
    $('so-ent2').innerHTML = `<section class="pc-card"><header><h2>Inversor</h2></header>
        <div class="so-campos"><label>Tipo${elegir('inversor.tipo', SOL.TIPOS)}</label>${micro ? campo('inversor.porMicro', 'Paneles por microinversor') : campo('inversor.relacion', 'DC/AC objetivo')}${campo('inversor.kw', 'Potencia por inversor', 'kW', { vacio: 'Auto', cero: 1 })}${campo('inversor.cantidad', 'Cantidad', '', { vacio: 'Auto', cero: 1 })}</div>
        <p class="pa-sub" data-v="inv"></p>
        ${micro ? '' : mas('inv', 'Datos eléctricos para armar los strings', `<div class="so-campos tres">${campo('inversor.voc', 'Voc del panel', 'V')}${campo('inversor.vmp', 'Vmp del panel', 'V')}${campo('inversor.coef', 'Coef. de voltaje', '%/°C')}${campo('inversor.vmax', 'Voltaje máx. DC', 'V')}${campo('inversor.vmin', 'MPPT mínimo', 'V')}${campo('inversor.tmin', 'Temp. mínima', '°C')}</div>`)}
      </section>
      <section class="pc-card"><header><h2>Proyección</h2></header>
        <div class="so-campos tres">${campo('proyeccion.inicial', 'Caída primer año', '%')}${campo('proyeccion.anual', 'Degradación anual', '%')}${campo('proyeccion.crecimiento', 'Aumento consumo', '%/año')}${campo('proyeccion.anios', 'Años')}${campo('proyeccion.co2', 'Factor de CO₂', 't/MWh', { tit: 'Factor de emisión del SIN publicado por la UPME para inventarios' })}</div>
      </section>`;
    pintarResultado();
  }

  // Recalcula y escribe solo lo que cambió: el cursor nunca se pierde
  function pintarResultado() {
    if (!A || !$('so-res')) return;
    const e = ent(), r = SOL.calcular(e), c = r.consumo, cv = Array.isArray(e.consumo.curva), m = raiz();
    R = r;
    const v = {
      cob: `${n(Number(e.sistema.cobertura))} %`, anualc: `${n(c.anual)} kWh`, noche: cv ? 'Según la curva' : `${n(100 - Math.min(100, Number(e.consumo.diurno) || 0))} %`, hsp: n(r.hspProm, 2), paneles: n(r.paneles), efi: `${n(r.eficiencia, 1)} %`, pr: `${n(r.pr * 100, 1)} %`, anios: n(r.anios.length),
      lectura: c.leidos ? `Promedio ${n(c.promedio)} kWh, año ${n(c.anual)} kWh${c.estimados ? `, ${c.estimados} sin lectura` : ''}.` : '',
      fuente: e.lugar.fuente ? `Radiación: ${e.lugar.fuente}.` : '', curva: cv ? 'Se usa esta curva.' : '',
      inv: r.inversor.n ? `${n(r.inversor.n)} × ${n(r.inversor.unidad, 1)} kW = ${n(r.inversor.ac, 1)} kW AC. Relación DC/AC ${n(r.dcac, 2)}.` : '',
    };
    m.querySelectorAll('[data-v]').forEach((x) => { const t = v[x.dataset.v] || ''; if (x.textContent !== t) x.textContent = t; });
    m.querySelectorAll('[data-e^="consumo.meses."]').forEach((x) => { const i = +x.dataset.e.split('.')[2]; x.placeholder = c.anual ? n(c.meses[i]) : ''; x.title = c.real[i] ? 'Lectura' : 'Sin lectura / Estimado'; });
    m.querySelectorAll('[data-e^="consumo.indice."]').forEach((x) => { x.placeholder = n(c.indices[+x.dataset.e.split('.')[2]], 3); });
    SOLV.pintar(m, r);
    const comp = (x, i) => { const q = i === k0 ? r : SOL.calcular(x.e); return `<tr data-esc="${i}" class="${i === k0 ? 'sel' : ''}"><td><strong>${E(x.nombre)}</strong></td><td class="n">${n(q.kwp, 2)}</td><td class="n">${n(q.paneles)}</td><td class="n">${n(q.area, 1)}</td><td class="n">${n(q.inversor.ac, 1)}</td><td class="n">${n(q.genProm)}</td><td class="n">${n(q.cobertura, 1)} %</td><td class="n">${n(q.genAnual ? q.autoAnual / q.genAnual * 100 : 0)} %</td></tr>`; };
    $('so-comp').innerHTML = A.escenarios.length < 2 ? '' : `<section class="pc-card"><header><h2>Comparar escenarios</h2></header><div class="pa-scroll"><table class="pa-tabla pa-lista"><thead><tr><th>Escenario</th><th class="n">kWp</th><th class="n">Paneles</th><th class="n">Área, m²</th><th class="n">kW AC</th><th class="n">Generación al mes, kWh</th><th class="n">Cobertura</th><th class="n">Se usa en el sitio</th></tr></thead><tbody>${A.escenarios.map(comp).join('')}</tbody></table></div></section>`;
  }

  // ------------------------------------------------------------ acciones
  const ver = (i) => { k0 = i; pintarEscenarios(); pintarEntradas(); };
  function ponerLugar(l, nombre) { ent().lugar = { ...SOL.lugarDe(l), ...(nombre ? { nombre } : {}) }; ensuciar(); pintarEntradas(); }
  // Coordenadas escritas a mano: se toma la radiación del municipio más cercano
  function porCoordenadas() {
    const { lat, lon } = ent().lugar, c = SOL.cercano(lugares(), Number(lat), Number(lon));
    if (!c) return;
    const nom = `${c.lugar[1]}, ${c.lugar[2]}`;
    ent().lugar = { ...SOL.lugarDe(c.lugar), lat, lon, nombre: c.km < 3 ? nom : `A ${n(c.km)} km de ${nom}`, fuente: c.km > 150 ? 'punto lejos de cualquier municipio, revisa las HSP' : 'PVGIS-NSRDB, del municipio más cercano' };
    ensuciar();
    setTimeout(() => { // después de que el foco pase al campo siguiente
      const k = (document.activeElement.dataset || {}).e; pintarEntradas();
      const z = k && raiz().querySelector(`[data-e="${k}"]`); if (z) z.focus();
    }, 0);
  }
  const ACC = {
    nuevo: () => crear({}),
    volver: () => { if (!salir()) return; A = R = null; pintarLista(); },
    guardar,
    'esc-nuevo': () => { A.escenarios.push({ id: uid(), nombre: `Escenario ${A.escenarios.length + 1}`, publicado: false, version: 1, hist: [], e: copia(ent()) }); ensuciar(); ver(A.escenarios.length - 1); },
    'esc-quitar': () => { if (!confirm(`¿Quitar «${esc0().nombre}» y sus versiones?`)) return; A.escenarios.splice(k0, 1); ensuciar(); ver(0); },
    version: async () => { const x = esc0(); x.hist.push({ v: x.version, fecha: PY.hoy(), por: yo.nombre || '', e: copia(x.e) }); x.hist = x.hist.slice(-20); x.version += 1; ensuciar(); pintarEscenarios(); if (await guardar()) estado(`Versión ${x.version - 1} guardada`); },
    hsp: () => { const g = ent().lugar, l = lugares().find((x) => x[0] === g.cod) || (SOL.cercano(lugares(), Number(g.lat), Number(g.lon)) || {}).lugar; if (l) ponerLugar(l, g.nombre); },
    defecto: async () => {
      const e = ent(); cfg = copia({ sistema: { ...e.sistema, auto: true, paneles: 0, area: null, limitar: false }, perdidas: e.perdidas, inversor: { ...e.inversor, kw: null, cantidad: null }, proyeccion: e.proyeccion });
      await com().doc('config').set({ solar: cfg }, { merge: true }); estado('Los estudios nuevos empezarán con estos parámetros.');
    },
    excel: async () => { estado('Generando el Excel...'); await PY.libreria('assets/js/solar-archivos.js'); await SOLX.excel(R, { titulo: A.nombre, cliente: A.cliente, escenario: esc0().nombre, version: esc0().version }); estado(); },
  };
  const CON_SIGNO = ['lat', 'lon', 'coef', 'tmin', 'crecimiento'];
  function escribir(el) { // [data-e] = "grupo.campo" o "grupo.lista.i"
    const [g, k, i] = el.dataset.e.split('.'), o = ent()[g];
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'range') v = Number(el.value);
    else if ('txt' in el.dataset) v = k === 'azimut' ? Number(el.value) : el.value;
    else { v = PR.numero(el.value, !('mil' in el.dataset)); if (v === null) v = 'vacio' in el.dataset ? null : 0; if (v < 0 && !CON_SIGNO.includes(k)) v = 0; }
    if (i === undefined) o[k] = v;
    else {
      if (!Array.isArray(o[k])) o[k] = Array(12).fill(null);
      o[k][+i] = v;
      if (k === 'indice' && o[k].every((x) => !x)) o[k] = null;
      if (k === 'hsp') o.fuente = 'valores editados a mano';
    }
    ensuciar(); pintarResultado();
  }
  function enganchar() {
    const m = raiz();
    m.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button'), tr = ev.target.closest('tr'), x = b ? b.dataset : {};
      try {
        if (x.a) await ACC[x.a]();
        else if (x.duplicar) abrir(x.duplicar, true);
        else if (x.borrar) await borrar(x.borrar);
        else if (x.esc) ver(+x.esc);
        else if (x.seg) {
          const [k, v] = x.seg.split('|'), [g, q] = k.split('.'), e = ent();
          if (k === 'sistema.auto' && v === 'false' && !e.sistema.paneles) e.sistema.paneles = R.paneles;
          e[g][q] = v === 'true' ? true : v === 'false' ? false : v; ensuciar(); pintarEntradas();
        } else if (!b && tr && tr.dataset.abrir) abrir(tr.dataset.abrir);
        else if (!b && tr && tr.dataset.esc) ver(+tr.dataset.esc);
      } catch (e) { console.error(e); estado(error(e), true); }
    });
    m.addEventListener('input', (ev) => {
      const el = ev.target, x = el.dataset;
      if (x.e && el.type !== 'checkbox' && el.tagName !== 'SELECT') escribir(el);
      else if (x.s && el.tagName !== 'SELECT') { A[x.s] = el.value; ensuciar(); }
      else if (x.x === 'nombre') { esc0().nombre = el.value; m.querySelector(`.so-tabs [data-esc="${k0}"]`).firstChild.textContent = el.value || ' '; ensuciar(); pintarResultado(); }
      else if ('curva' in x) {
        const l = el.value.split(/[\s;]+/).map((q) => PR.numero(q, true)).filter((q) => q !== null);
        ent().consumo.curva = l.length === 24 ? l : null; ensuciar(); pintarResultado();
        if (l.length && l.length !== 24) m.querySelector('[data-v=curva]').textContent = `Van ${l.length} de 24 valores.`;
      } else if (el.id === 'so-filtro') { filtro = el.value; pintarLista(); const q = $('so-filtro'); q.focus(); q.setSelectionRange(filtro.length, filtro.length); }
    });
    m.addEventListener('change', (ev) => {
      const el = ev.target, x = el.dataset;
      if (x.e && (el.type === 'checkbox' || el.tagName === 'SELECT')) { escribir(el); if (x.e === 'inversor.tipo') pintarEntradas(); }
      else if (x.e === 'lugar.lat' || x.e === 'lugar.lon') porCoordenadas();
      else if (x.e && el.type === 'text') { const v = PR.numero(el.value, !('mil' in x)); if (v !== null) el.value = mostrarN(v, 'mil' in x); }
      else if ('lugar' in x) {
        const q = PR.norma(el.value), l = lugares().find((z) => PR.norma(`${z[1]}, ${z[2]}`) === q) || lugares().find((z) => PR.norma(z[1]) === q);
        if (l) ponerLugar(l); else { estado('No encontramos ese municipio. Elígelo de la lista o escribe las coordenadas.', true); el.value = ent().lugar.nombre; }
      } else if (x.s === 'proyecto') {
        A.proyecto = el.value; const p = PA.proyectos().find((q) => q.id === el.value), c = p && (p.datos || {}).cliente;
        if (c && !A.cliente) { A.cliente = c; m.querySelector('[data-s=cliente]').value = c; }
        ensuciar();
      } else if (x.x === 'publicado') { esc0().publicado = el.checked; ensuciar(); pintarEscenarios(); if (el.checked && !A.proyecto) estado('Elige el proyecto del portal donde el cliente lo verá.', true); }
      else if ('hist' in x && el.value) {
        const h = esc0().hist[+el.value]; el.value = '';
        if (confirm(`El escenario vuelve a como estaba en la versión ${h.v}. ¿Continuar?`)) { esc0().e = SOL.completar(copia(h.e)); ensuciar(); pintarEntradas(); }
      }
    });
    m.addEventListener('focusin', (ev) => { const el = ev.target; if (el.classList.contains('pp-n')) setTimeout(() => { if (document.activeElement === el) el.select(); }, 0); });
    m.addEventListener('toggle', (ev) => { const k = ev.target.dataset.mas; if (k) abiertas[ev.target.open ? 'add' : 'delete'](k); }, true);
    let t = null;
    addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (A && !m.hidden) pintarResultado(); }, 150); });
    addEventListener('keydown', (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's' && !m.hidden && A) { ev.preventDefault(); if (sucio()) guardar(); } });
    addEventListener('beforeunload', (ev) => { if (sucio()) ev.preventDefault(); });
  }
  return { iniciar, detener, mostrar };
})();
