// DISMELEC -- pestaña "Materiales" de cada proyecto (panel privado).
// Hoja de materiales: Item, Descripción, Unidad, cantidad por estructura / apoyo
// (columnas libres, como la "Lista de materiales" de obra), Cantidad total,
// Valor unitario, Total y Observación. Se descarga a Excel, se edita y se vuelve
// a cargar; también lee la lista de materiales de obra tal como viene.
// Datos: proyectos/{id}/secciones/materiales
//   {enc:[rótulos de las filas de arriba, p. ej. 'NODO EH','TIPO DE ESTRUCTURA','GPS'],
//    cols:[{id, v:[valor de cada rótulo]}], filas:[{id,item,desc,und,q:{colId:cant},cant,valor,obs}]}
// Si hay columnas, la cantidad de la fila es la suma de q; si no, es cant.
// Solo el equipo lo lee (la regla de secciones deja al cliente leer únicamente 'presupuesto').
// Se guarda con el botón "Guardar" del proyecto, como el presupuesto.
const PMAT = (() => {
  const $ = (id) => document.getElementById(id);
  const E = PY.esc, N = PY.num;
  const uid = () => Math.random().toString(36).slice(2, 10);
  let C = null, q = '', verCols = false;  // C = {A, ensuciar}

  const red = (v, d = 4) => { const f = 10 ** d; return Math.round((v + Number.EPSILON) * f) / f; };
  const M = () => C.A.mat;
  const cols = () => M().cols || [];
  const filas = () => M().filas;
  const cantDe = (f, cs = cols()) => (cs.length ? red(cs.reduce((s, c) => s + N((f.q || {})[c.id]), 0)) : N(f.cant));
  const total = (f, cs) => Math.round(cantDe(f, cs) * N(f.valor));
  const plata = (v) => `$ ${Math.round(N(v)).toLocaleString('es-CO')}`;
  const verNum = (v, d = 2) => (N(v) ? N(v).toLocaleString('es-CO', { maximumFractionDigits: d }) : '');
  const norma = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const visibles = () => { const b = norma(q); return filas().map((f, i) => [f, i]).filter(([f]) => !b || norma(`${f.item} ${f.desc} ${f.obs}`).includes(b)); };
  const sigItem = () => String(filas().reduce((m, f) => Math.max(m, parseInt(f.item, 10) || 0), 0) + 1);
  const nomCol = (c) => (c.v || []).filter(Boolean)[0] || 'Cantidad';
  const tipCol = (c) => (M().enc || []).map((e, i) => (c.v[i] ? `${e ? `${e}: ` : ''}${c.v[i]}` : '')).filter(Boolean).join('\n');

  function pintar(ctx) { C = ctx; pintarLista($('pa-cuerpo')); }
  function pintarLista(el) {
    const m = M(); m.cols = m.cols || []; m.enc = m.enc || [];
    el.innerHTML = `<div class="pm"><div class="pm-barra">
        <div class="pm-kpi"><span>Total en materiales</span><strong id="pm-total"></strong><small id="pm-cuenta"></small></div>
        <input type="search" id="pm-q" placeholder="Buscar item, descripción u observación" value="${E(q)}" aria-label="Buscar">
        <div class="pm-acc">${cols().length ? `<button type="button" class="btn btn-sm ${verCols ? 'btn-primary' : 'btn-outline-dark'}" data-m="cols" aria-pressed="${verCols}">Cantidades por estructura (${cols().length})</button>` : ''}
        <button type="button" class="btn btn-outline-dark btn-sm" data-m="agregar">Agregar fila</button>
        <button type="button" class="btn btn-outline-dark btn-sm" data-m="excel">Descargar Excel</button>
        <label class="btn btn-outline-dark btn-sm pm-cargar">Cargar Excel<input type="file" id="pm-archivo" accept=".xlsx" hidden></label></div></div>
        <p class="admin-status" id="pm-aviso" role="status"></p>
        <div class="pa-scroll pm-hoja"><table class="pa-tabla pm-tabla${verCols ? ' con-cols' : ''}"><thead id="pm-cab"></thead><tbody id="pm-filas"></tbody><tfoot id="pm-pie"></tfoot></table></div></div>`;
    pintarFilas();
    const w = el.firstElementChild;
    w.addEventListener('click', clic);
    w.addEventListener('input', escribir);
    w.addEventListener('change', (ev) => { if (ev.target.id === 'pm-archivo' && ev.target.files.length) { cargar(ev.target.files[0]); ev.target.value = ''; } });
    w.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.closest('#pm-filas')) { ev.preventDefault(); bajarFoco(ev.target); } });
  }
  function pintarFilas() {
    const cs = verCols ? cols() : [], v = visibles(), auto = cols().length > 0;
    $('pm-cab').innerHTML = `<tr><th class="pm-it">Item</th><th class="pm-de">Descripción</th><th class="pm-un">Unidad</th>${cs.map((c) => `<th class="n pm-co" title="${E(tipCol(c))}">${E(nomCol(c))}${c.v[1] && c.v[1] !== c.v[0] ? `<small>${E(c.v[1])}</small>` : ''}</th>`).join('')}<th class="n pm-ca">${auto ? 'Cantidad total' : 'Cantidad'}</th><th class="n pm-va">Valor unitario</th><th class="n pm-to">Total</th><th class="pm-ob">Observación</th><th class="pm-x"></th></tr>`;
    $('pm-filas').innerHTML = v.length ? v.map(([f, i]) => `<tr data-i="${i}">
      <td><input type="text" data-c="item" value="${E(f.item)}" maxlength="12" aria-label="Item"></td>
      <td><input type="text" data-c="desc" value="${E(f.desc)}" maxlength="250" aria-label="Descripción" title="${E(f.desc)}"></td>
      <td><input type="text" data-c="und" value="${E(f.und)}" maxlength="12" aria-label="Unidad"></td>
      ${cs.map((c) => `<td><input class="n" type="text" inputmode="decimal" data-c="q" data-col="${E(c.id)}" value="${verNum((f.q || {})[c.id], 4)}" aria-label="${E(nomCol(c))}"></td>`).join('')}
      <td class="n">${auto ? `<span data-cant>${verNum(cantDe(f), 4)}</span>` : `<input class="n" type="text" inputmode="decimal" data-c="cant" value="${verNum(f.cant, 4)}" aria-label="Cantidad">`}</td>
      <td><input class="n" type="text" inputmode="numeric" data-c="valor" value="${verNum(f.valor, 0)}" aria-label="Valor unitario"></td>
      <td class="n" data-tot>${total(f) ? plata(total(f)) : ''}</td>
      <td><input type="text" data-c="obs" value="${E(f.obs)}" maxlength="300" aria-label="Observación"></td>
      <td><button type="button" class="pa-x" data-m="quitar" aria-label="Eliminar fila">×</button></td></tr>`).join('')
      : `<tr><td colspan="${8 + cs.length}" class="py-vacio">${filas().length ? 'Ninguna fila coincide con la búsqueda.' : 'Sin materiales. Agrega filas o carga el Excel de la lista de materiales.'}</td></tr>`;
    sumas();
  }
  function sumas() {
    const cs = verCols ? cols() : [], v = q.trim() ? visibles().map(([f]) => f) : filas();
    const t = filas().reduce((s, f) => s + total(f), 0), sinValor = filas().filter((f) => cantDe(f) > 0 && !N(f.valor)).length;
    $('pm-total').textContent = plata(t);
    $('pm-cuenta').textContent = `${filas().length} ${filas().length === 1 ? 'material' : 'materiales'}${sinValor ? ` · ${sinValor} sin valor unitario` : ''}`;
    $('pm-pie').innerHTML = `<tr><td></td><td>Total${q.trim() ? ' de lo filtrado' : ''}</td><td></td>${cs.map((c) => `<td class="n">${verNum(v.reduce((s, f) => s + N((f.q || {})[c.id]), 0), 2)}</td>`).join('')}<td></td><td></td><td class="n">${plata(v.reduce((s, f) => s + total(f), 0))}</td><td></td><td></td></tr>`;
  }
  function aviso(t, malo) { const a = $('pm-aviso'); if (a) { a.textContent = t; a.className = `admin-status ${malo ? 'err' : 'ok'}`; } }

  function agregar() {
    filas().push({ id: uid(), item: sigItem(), desc: '', und: 'UN', q: {}, cant: cols().length ? 0 : 1, valor: 0, obs: '' });
    C.ensuciar(); q = ''; $('pm-q').value = ''; pintarFilas();
    const l = document.querySelectorAll('#pm-filas [data-c="desc"]'); if (l.length) l[l.length - 1].focus();
  }
  function clic(ev) {
    const b = ev.target.closest('button[data-m]'); if (!b) return;
    const m = b.dataset.m;
    if (m === 'agregar') agregar();
    else if (m === 'cols') { verCols = !verCols; b.classList.toggle('btn-primary', verCols); b.classList.toggle('btn-outline-dark', !verCols); b.setAttribute('aria-pressed', verCols); document.querySelector('.pm-tabla').classList.toggle('con-cols', verCols); pintarFilas(); }
    else if (m === 'quitar') { const i = +b.closest('tr').dataset.i, f = filas()[i]; if ((f.desc || total(f)) && !confirm(`¿Eliminar «${f.desc || `item ${f.item}`}»?`)) return; filas().splice(i, 1); C.ensuciar(); pintarFilas(); }
    else if (m === 'excel') excel().catch((e) => aviso(`No se pudo crear el Excel: ${e.message || e}`, true));
  }
  const leerDec = (t) => { const s = t.value.replace(/[^\d,]/g, '').replace(/,(?=.*,)/g, ''); t.value = s; return red(Math.max(0, parseFloat(s.replace(',', '.')) || 0)); };
  function escribir(ev) {
    const t = ev.target;
    if (t.id === 'pm-q') { q = t.value; pintarFilas(); return; }
    const c = t.dataset.c, tr = t.closest('tr[data-i]'); if (!c || !tr) return;
    const f = filas()[+tr.dataset.i];
    if (c === 'valor') { const n = t.value.split(',')[0].replace(/\D/g, '').slice(0, 14); f.valor = +n || 0; t.value = n ? (+n).toLocaleString('es-CO') : ''; }
    else if (c === 'cant') f.cant = leerDec(t);
    else if (c === 'q') { f.q = f.q || {}; const v = leerDec(t); if (v) f.q[t.dataset.col] = v; else delete f.q[t.dataset.col]; const s = tr.querySelector('[data-cant]'); if (s) s.textContent = verNum(cantDe(f), 4); }
    else f[c] = t.value;
    tr.querySelector('[data-tot]').textContent = total(f) ? plata(total(f)) : '';
    C.ensuciar(); sumas();
  }
  // Enter baja a la misma columna de la fila siguiente (como una hoja de cálculo)
  function bajarFoco(t) {
    const tr = t.closest('tr').nextElementSibling, sel = t.dataset.col ? `[data-col="${t.dataset.col}"]` : `[data-c="${t.dataset.c}"]`;
    const x = tr && tr.querySelector(sel);
    if (x) { x.focus(); x.select(); } else agregar();
  }

  // ------------------------------------------------------------ Excel
  const COP = '"$" #,##0';
  const letra = (n) => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  async function excel() {
    await PY.libreria('assets/vendor/exceljs.min.js');
    const p = C.A.p, wb = new window.ExcelJS.Workbook(), cs = cols(), enc = M().enc || [], l = filas();
    wb.creator = 'DISMELEC Ingenieros SAS';
    // Mismo formato de la lista de materiales de obra: título a la izquierda, rótulos
    // (NODO EH, TIPO DE ESTRUCTURA, GPS) en la columna Unidad y cada estructura en su columna.
    const L = Math.max(enc.length, 2), fc = L + 1, k0 = 4, kC = k0 + cs.length, kV = kC + 1, kT = kV + 1, kO = kT + 1, kI = kO + 1;
    const h = wb.addWorksheet('MATERIALES', { views: [{ state: 'frozen', ySplit: fc }], pageSetup: { paperSize: 1, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `1:${fc}` } });
    h.columns = [{ width: 8 }, { width: 54 }, { width: 17 }, ...cs.map((c) => ({ width: Math.min(22, Math.max(14, ...String(c.v[0] || '').split(' ').map((w) => w.length + 3))) })), { width: 14 }, { width: 16 }, { width: 17 }, { width: 40 }, { width: 2, hidden: true }];
    const F = { name: 'Arial', size: 11 }, fino = { style: 'thin' }, borde = { top: fino, left: fino, bottom: fino, right: fino }, centro = { horizontal: 'center', vertical: 'middle', wrapText: true };
    const pon = (r, c, v, o = {}) => { const x = h.getCell(r, c); if (v !== undefined) x.value = v; x.font = { ...F, ...(o.font || {}) }; x.alignment = o.al || centro; x.border = borde; if (o.fmt) x.numFmt = o.fmt; return x; };
    const comoNum = (t) => (/^\d+([.,]\d+)?$/.test(String(t)) ? +String(t).replace(',', '.') : t);
    // título (filas de arriba menos la última, como en la lista de obra)
    const filT = L >= 3 ? L - 1 : L;
    pon(1, 1, M().titulo || `LISTA DE MATERIALES PROYECTO ${String(p.nombre || '').toUpperCase()}`, { font: { size: 12, bold: true } });
    for (let r = 1; r <= L; r++) { pon(r, 1); pon(r, 2); }
    h.mergeCells(1, 1, filT, 2);
    for (let r = 1; r <= L; r++) pon(r, 3, enc[r - 1] || null);
    cs.forEach((c, j) => {
      for (let r = 1; r <= L; r++) pon(r, k0 + j, c.v[r - 1] === '' || c.v[r - 1] == null ? null : comoNum(c.v[r - 1]));
      if (L >= 2 && c.v[0] && !c.v[1]) h.mergeCells(1, k0 + j, 2, k0 + j);  // nombre largo que ocupa las dos filas
    });
    for (let r = 1; r <= L; r++) [kC, kV, kT, kO].forEach((k) => pon(r, k, null));
    if (cs.length) { pon(1, kC, 'CANTIDAD TOTAL', { font: { size: 12, bold: true } }); h.mergeCells(1, kC, Math.min(2, L), kC); }
    h.getRow(1).height = 44.25; if (L >= 2) h.getRow(2).height = 77.25;
    ['ITEM', 'DESCRIPCIÓN', 'UNIDAD', ...cs.map(() => 'CANTIDAD'), 'CANTIDAD', 'VALOR UNITARIO', 'TOTAL', 'OBSERVACIÓN'].forEach((t, k) => pon(fc, k + 1, t, { font: { bold: true, size: k + 1 === kC ? 12 : 11 } }));
    h.getCell(fc, kI).value = 'id';
    const n0 = fc + 1, ult = n0 + l.length - 1, LC = letra(kC), LV = letra(kV);
    l.forEach((f, k) => {
      const n = n0 + k;
      pon(n, 1, /^\d+$/.test(f.item) ? +f.item : f.item || null);
      pon(n, 2, f.desc, { al: { horizontal: 'left', vertical: 'middle', wrapText: true } });
      pon(n, 3, f.und || null);
      cs.forEach((c, j) => { const v = N((f.q || {})[c.id]); pon(n, k0 + j, v || null); });
      pon(n, kC, cs.length ? { formula: `SUM(${letra(k0)}${n}:${letra(kC - 1)}${n})`, result: cantDe(f) } : N(f.cant) || null, { font: { size: 12, bold: true } });
      pon(n, kV, N(f.valor) || null, { fmt: COP });
      pon(n, kT, { formula: `IF(${LV}${n}="","",ROUND(${LC}${n}*${LV}${n},0))`, result: N(f.valor) ? total(f) : '' }, { fmt: COP, font: { bold: true } });
      pon(n, kO, f.obs || null, { al: { horizontal: 'left', vertical: 'middle', wrapText: true } });
      h.getCell(n, kI).value = f.id;
    });
    const nt = ult + 1;
    pon(nt, 1, null); pon(nt, 2, 'TOTAL', { font: { bold: true }, al: { horizontal: 'left', vertical: 'middle' } }); pon(nt, 3, null);
    if (l.length) {
      cs.forEach((c, j) => { const X = letra(k0 + j); pon(nt, k0 + j, { formula: `SUM(${X}${n0}:${X}${ult})`, result: l.reduce((s2, f) => s2 + N((f.q || {})[c.id]), 0) }, { font: { bold: true } }); });
      pon(nt, kC, null); pon(nt, kV, null);
      pon(nt, kT, { formula: `SUM(${letra(kT)}${n0}:${letra(kT)}${ult})`, result: l.reduce((s2, f) => s2 + total(f), 0) }, { fmt: COP, font: { bold: true } }); pon(nt, kO, null);
    }
    h.getCell(nt + 2, 1).value = 'Para actualizar: edite o agregue filas (copie la fórmula de la fila de arriba) y cárguelo en la pestaña Materiales del proyecto. Las filas que borre de aquí se quitan del proyecto.';
    h.getCell(nt + 2, 1).font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF6B7784' } };
    const buf = await wb.xlsx.writeBuffer();
    PY.bajar(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Materiales-${PY.archivo(p.nombre)}.xlsx`);
  }

  // Valor de una celda de ExcelJS (texto, número, fórmula o texto enriquecido)
  function valor(c) {
    let v = c.value;
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (v && typeof v === 'object') { if ('result' in v || 'formula' in v || 'sharedFormula' in v) v = v.result; else if (v.richText) v = v.richText.map((x) => x.text).join(''); else if ('text' in v) v = v.text; else if (v.error) v = ''; }
    return v == null ? '' : v;
  }
  const texto = (v) => String(v == null ? '' : v).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  // Lee la hoja: busca la fila de títulos (la que dice "Descripción") y reconoce las columnas.
  // Varias columnas "Cantidad" = una por estructura; sus nombres salen de las filas de arriba.
  async function cargar(file) {
    try {
      await PY.libreria('assets/vendor/exceljs.min.js');
      const wb = new window.ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      let h = null, fc = 0;
      for (const w of wb.worksheets) { w.eachRow((r, n) => { if (fc) return; r.eachCell((c) => { if (!fc && norma(valor(c)).startsWith('descrip')) fc = n; }); }); if (fc) { h = w; break; } }
      if (!h) throw new Error('No encontré la fila de títulos (la que dice «Descripción»).');
      const col = { qs: [] };
      h.getRow(fc).eachCell((c, k) => {
        const x = norma(valor(c)); if (!x) return;
        if (x.startsWith('item') || x === 'no' || x === 'n°' || x === 'nº') col.item = col.item || k;
        else if (x.startsWith('descrip')) col.desc = col.desc || k;
        else if (x.startsWith('unidad') || x === 'und' || x === 'un' || x === 'um' || x === 'u.m.') col.und = col.und || k;
        else if (x.includes('cant') && x.includes('total')) col.ctot = k;
        else if (x.startsWith('cant')) col.qs.push(k);
        else if (x.startsWith('valor unit') || x.startsWith('vr unit') || x.startsWith('vr. unit') || x.startsWith('precio') || x === 'valor' || x === 'vr') col.valor = col.valor || k;
        else if (x.startsWith('obs')) col.obs = col.obs || k;
        else if (x === 'id') col.id = k;
      });
      if (!col.desc || !(col.qs.length || col.ctot)) throw new Error('No encontré las columnas Descripción y Cantidad.');
      // Una sola columna de cantidad (o solo la total) = sin desglose por estructura
      const porCol = col.qs.length > 1 || (col.qs.length === 1 && col.ctot);
      const enc = [], cs = [];
      if (porCol) {
        const kr = col.und || col.qs[0] - 1;  // columna de rótulos (NODO EH, TIPO DE ESTRUCTURA, GPS...)
        for (let i = 1; i < fc; i++) enc.push(texto(valor(h.getCell(i, kr))).slice(0, 60));
        col.qs.forEach((k) => { const v = []; for (let i = 1; i < fc; i++) { const t = texto(valor(h.getCell(i, k))).slice(0, 120); v.push(i > 1 && t && t === v[i - 2] ? '' : t); } cs.push({ id: uid(), k, v }); });
        // una columna "Cantidad" cuyo rótulo de arriba dice "Cantidad total" es la suma, no una estructura
        for (let j = cs.length - 1; j >= 0; j--) if (cs[j].v.some((t) => /^(cantidad )?total\b/.test(norma(t)))) { col.ctot = col.ctot || cs[j].k; cs.splice(j, 1); }
        // quitar filas de rótulo que no tienen nada en ninguna estructura
        for (let i = enc.length - 1; i >= 0; i--) if (!cs.some((c) => c.v[i])) { enc.splice(i, 1); cs.forEach((c) => c.v.splice(i, 1)); }
      }
      const previas = filas(), porId = new Map(previas.map((f) => [f.id, f])), porDesc = new Map(previas.map((f) => [`${norma(f.desc)}|${norma(f.und)}`, f]));
      const num = (v) => (typeof v === 'number' ? v : N(v)), nuevas = [], usados = new Set();
      h.eachRow((r, n) => {
        if (n <= fc) return;
        const g = (k) => (k ? valor(r.getCell(k)) : '');
        const desc = texto(g(col.desc)); if (!desc || /^total\b/i.test(desc)) return;
        const und = texto(g(col.und)).slice(0, 12), id = texto(g(col.id));
        // la fila anterior con el mismo id (o misma descripción) conserva lo que el archivo no traiga
        const ant = (id && porId.get(id)) || porDesc.get(`${norma(desc)}|${norma(und)}`);
        const f = { id: ant && !usados.has(ant.id) ? ant.id : uid(), item: texto(g(col.item)).slice(0, 12), desc: desc.slice(0, 250), und, q: {}, cant: 0, valor: 0, obs: '' };
        usados.add(f.id);
        if (porCol) cs.forEach((c) => { const v = red(Math.max(0, num(g(c.k)))); if (v) f.q[c.id] = v; });
        else f.cant = red(Math.max(0, num(g(col.qs[0] || col.ctot))));
        f.valor = col.valor ? Math.round(Math.max(0, num(g(col.valor)))) : N(ant && ant.valor);
        f.obs = col.obs ? texto(g(col.obs)).slice(0, 300) : (ant && ant.obs) || '';
        nuevas.push(f);
      });
      if (!nuevas.length) throw new Error('El archivo no trae filas con descripción.');
      if (previas.length && !confirm(`El archivo trae ${nuevas.length} materiales y reemplaza los ${previas.length} actuales. ¿Cargarlo?`)) return;
      // título de arriba a la izquierda (p. ej. "LISTA DE MATERIALES PROYECTO ...")
      let titulo = '';
      for (let r = 1; r < fc && !titulo; r++) for (const k of [1, 2]) { const t = texto(valor(h.getCell(r, k))); if (t && !titulo) titulo = t.slice(0, 160); }
      const m = M(); m.titulo = titulo; m.enc = enc; m.cols = cs.map(({ id, v }) => ({ id, v })); m.filas = nuevas;
      C.ensuciar(); q = '';
      pintarLista($('pa-cuerpo'));
      const sinV = nuevas.filter((f) => !N(f.valor)).length;
      aviso(`Cargados ${nuevas.length} materiales${cs.length ? ` en ${cs.length} estructuras` : ''}.${sinV ? ` ${sinV} sin valor unitario: escríbalos aquí o en el Excel.` : ''} Pulse «Guardar» para dejarlos en el proyecto.`);
    } catch (e) { aviso(`No se pudo leer el Excel: ${e.message || e}`, true); }
  }

  // Resumen para el portal del cliente (va dentro de secciones/presupuesto, que el cliente
  // ya lee si ve el presupuesto): los 7 materiales de más valor y el resto en "Otros".
  function resumen(m) {
    const cs = (m && m.cols) || [];
    const g = ((m && m.filas) || []).map((f) => ({ n: texto(f.desc) || `Item ${f.item}`, v: total(f, cs) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
    const t = g.reduce((s, x) => s + x.v, 0), top = g.slice(0, 7), resto = g.slice(7).reduce((s, x) => s + x.v, 0);
    return { total: t, n: g.length, partes: [...top, ...(resto ? [{ n: `Otros (${g.length - 7})`, v: resto, otros: true }] : [])] };
  }

  return { pintar, resumen };
})();
