// DISMELEC -- "Compras realizadas" de cada proyecto (pestaña Materiales del panel).
// Hoja: Item, Nombre, Cantidad, Valor con IVA (unitario), Total, Tipo (Eléctrico o Civil), Observación.
// Se llena a mano, desde el PDF de cotización de Internacional de Eléctricos
// (propuestas-cotizacion.js: sus valores vienen SIN IVA y aquí se guardan CON IVA)
// o desde un Excel con esas columnas; también se descarga a Excel.
// Categoría: texto libre que escribe el equipo; en el portal sale como filtro.
// Datos: proyectos/{id}/secciones/materiales.compras = [{id,item,nombre,cant,valor,tipo,cat,obs}]
// Para el tablero del portal se copia sin la observación a secciones/presupuesto.compras
// (el cliente la lee si ve el presupuesto). Se guarda con el botón "Guardar" del proyecto.
const PCMP = (() => {
  const $ = (id) => document.getElementById(id);
  const E = PY.esc, N = PY.num;
  const uid = () => Math.random().toString(36).slice(2, 10);
  const TIPOS = { electrico: 'Eléctrico', civil: 'Civil' };
  let C = null, q = '', ft = '';  // ft: filtro por tipo

  const red = (v, d = 4) => { const f = 10 ** d; return Math.round((v + Number.EPSILON) * f) / f; };
  const lista = () => { const m = C.A.mat; if (!Array.isArray(m.compras)) m.compras = []; return m.compras; };
  const total = (f) => Math.round(N(f.cant) * N(f.valor));
  const plata = (v) => `$ ${Math.round(N(v)).toLocaleString('es-CO')}`;
  const verNum = (v, d = 2) => (N(v) ? N(v).toLocaleString('es-CO', { maximumFractionDigits: d }) : '');
  const norma = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const tipoDe = (t) => (/^civ/.test(norma(t)) ? 'civil' : 'electrico');
  const visibles = () => { const b = norma(q); return lista().map((f, i) => [f, i]).filter(([f]) => (!ft || f.tipo === ft) && (!b || norma(`${f.item} ${f.nombre} ${f.cat || ''} ${f.obs}`).includes(b))); };
  const sigItem = () => String(lista().reduce((m, f) => Math.max(m, parseInt(f.item, 10) || 0), 0) + 1);

  function pintar(ctx, el) {
    C = ctx;
    el.innerHTML = `<div class="pm pmc"><div class="pm-barra">
        <div class="pm-kpi"><span>Total comprado</span><strong id="pmc-total"></strong><small id="pmc-cuenta"></small></div>
        <div class="pm-kpi"><span>Eléctrico</span><strong id="pmc-ele"></strong></div>
        <div class="pm-kpi"><span>Civil</span><strong id="pmc-civ"></strong></div>
        <input type="search" id="pmc-q" placeholder="Buscar item, nombre, categoría u observación" value="${E(q)}" aria-label="Buscar">
        <div class="pm-seg" role="group" aria-label="Tipo">${[['', 'Todos'], ['electrico', 'Eléctrico'], ['civil', 'Civil']].map(([k, t]) => `<button type="button" data-ft="${k}" aria-pressed="${ft === k}">${t}</button>`).join('')}</div>
        <div class="pm-acc"><button type="button" class="btn btn-outline-dark btn-sm" data-c2="agregar">Agregar fila</button>
        <label class="btn btn-outline-dark btn-sm pm-cargar" title="Cotización de Internacional de Eléctricos en PDF">Cargar PDF<input type="file" id="pmc-pdf" accept=".pdf,application/pdf" hidden></label>
        <label class="btn btn-outline-dark btn-sm pm-cargar">Cargar Excel<input type="file" id="pmc-xls" accept=".xlsx" hidden></label>
        <button type="button" class="btn btn-outline-dark btn-sm" data-c2="excel">Descargar Excel</button></div></div>
        <p class="admin-status" id="pmc-aviso" role="status"></p>
        <div class="pa-scroll pm-hoja"><table class="pa-tabla pm-tabla"><thead><tr><th class="pm-it">Item</th><th>Nombre</th><th class="n pm-ca">Cantidad</th><th class="n pm-va">Valor con IVA</th><th class="n pm-to">Total</th><th class="pmc-ti">Tipo</th><th class="pmc-ca">Categoría</th><th class="pm-ob">Observación</th><th class="pm-x"></th></tr></thead>
        <tbody id="pmc-filas"></tbody><tfoot id="pmc-pie"></tfoot></table></div><datalist id="pmc-cats"></datalist></div>`;
    pintarFilas();
    const w = el.firstElementChild;
    w.addEventListener('click', clic);
    w.addEventListener('input', escribir);
    w.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.id === 'pmc-pdf' && t.files.length) { cargarPdf(t.files[0]); t.value = ''; }
      if (t.id === 'pmc-xls' && t.files.length) { cargarExcel(t.files[0]); t.value = ''; }
      if (t.dataset.c === 'tipo') { const f = lista()[+t.closest('tr').dataset.i]; f.tipo = t.value; C.ensuciar(); sumas(); }
    });
    w.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('#pmc-filas input')) { ev.preventDefault(); const tr = ev.target.closest('tr').nextElementSibling, x = tr && tr.querySelector(`[data-c="${ev.target.dataset.c}"]`); if (x) { x.focus(); x.select(); } else agregar(); } });
  }
  function pintarFilas() {
    const v = visibles();
    $('pmc-filas').innerHTML = v.length ? v.map(([f, i]) => `<tr data-i="${i}">
      <td><input type="text" data-c="item" value="${E(f.item)}" maxlength="12" aria-label="Item"></td>
      <td><input type="text" data-c="nombre" value="${E(f.nombre)}" maxlength="250" aria-label="Nombre" title="${E(f.nombre)}"></td>
      <td><input class="n" type="text" inputmode="decimal" data-c="cant" value="${verNum(f.cant, 4)}" aria-label="Cantidad"></td>
      <td><input class="n" type="text" inputmode="numeric" data-c="valor" value="${verNum(f.valor, 0)}" aria-label="Valor con IVA"></td>
      <td class="n" data-tot>${total(f) ? plata(total(f)) : ''}</td>
      <td><select data-c="tipo" aria-label="Tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}"${f.tipo === k ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
      <td><input type="text" data-c="cat" value="${E(f.cat)}" maxlength="60" list="pmc-cats" aria-label="Categoría"></td>
      <td><input type="text" data-c="obs" value="${E(f.obs)}" maxlength="300" aria-label="Observación"></td>
      <td><button type="button" class="pa-x" data-c2="quitar" aria-label="Eliminar fila">×</button></td></tr>`).join('')
      : `<tr><td colspan="9" class="py-vacio">${lista().length ? 'Ninguna compra coincide con el filtro.' : 'Sin compras. Cargue la cotización en PDF de Internacional de Eléctricos, un Excel, o agregue filas.'}</td></tr>`;
    sumas();
  }
  const categorias = () => [...new Set(lista().map((f) => texto(f.cat)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  function sumas() {
    const dl = $('pmc-cats'); if (dl) dl.innerHTML = categorias().map((c) => `<option value="${E(c)}">`).join('');
    const l = lista(), t = (k) => l.filter((f) => !k || f.tipo === k).reduce((s, f) => s + total(f), 0), v = visibles();
    $('pmc-total').textContent = plata(t()); $('pmc-ele').textContent = plata(t('electrico')); $('pmc-civ').textContent = plata(t('civil'));
    $('pmc-cuenta').textContent = `${l.length} ${l.length === 1 ? 'ítem' : 'ítems'}`;
    $('pmc-pie').innerHTML = `<tr><td></td><td>Total${q.trim() || ft ? ' de lo filtrado' : ''}</td><td></td><td></td><td class="n">${plata(v.reduce((s, [f]) => s + total(f), 0))}</td><td></td><td></td><td></td></tr>`;
  }
  function aviso(t, malo) { const a = $('pmc-aviso'); if (a) { a.textContent = t; a.className = `admin-status ${malo ? 'err' : 'ok'}`; } }
  function agregar() {
    lista().push({ id: uid(), item: sigItem(), nombre: '', cant: 1, valor: 0, tipo: ft || 'electrico', cat: '', obs: '' });
    C.ensuciar(); q = ''; $('pmc-q').value = ''; pintarFilas();
    const l = document.querySelectorAll('#pmc-filas [data-c="nombre"]'); if (l.length) l[l.length - 1].focus();
  }
  function clic(ev) {
    const s = ev.target.closest('[data-ft]');
    if (s) { ft = s.dataset.ft; document.querySelectorAll('.pmc [data-ft]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ft === ft)); pintarFilas(); return; }
    const b = ev.target.closest('button[data-c2]'); if (!b) return;
    const a = b.dataset.c2;
    if (a === 'agregar') agregar();
    else if (a === 'quitar') { const i = +b.closest('tr').dataset.i, f = lista()[i]; if ((f.nombre || total(f)) && !confirm(`¿Eliminar «${f.nombre || `item ${f.item}`}»?`)) return; lista().splice(i, 1); C.ensuciar(); pintarFilas(); }
    else if (a === 'excel') excel().catch((e) => aviso(`No se pudo crear el Excel: ${e.message || e}`, true));
  }
  const leerDec = (t) => { const s = t.value.replace(/[^\d,]/g, '').replace(/,(?=.*,)/g, ''); t.value = s; return red(Math.max(0, parseFloat(s.replace(',', '.')) || 0)); };
  function escribir(ev) {
    const t = ev.target;
    if (t.id === 'pmc-q') { q = t.value; pintarFilas(); return; }
    const c = t.dataset.c, tr = t.closest('tr[data-i]'); if (!c || !tr || c === 'tipo') return;
    const f = lista()[+tr.dataset.i];
    if (c === 'valor') { const n = t.value.split(',')[0].replace(/\D/g, '').slice(0, 14); f.valor = +n || 0; t.value = n ? (+n).toLocaleString('es-CO') : ''; }
    else if (c === 'cant') f.cant = leerDec(t);
    else f[c] = t.value;
    tr.querySelector('[data-tot]').textContent = total(f) ? plata(total(f)) : '';
    C.ensuciar(); sumas();
  }

  // ------------------------------------------------------------ PDF de Internacional de Eléctricos
  async function cargarPdf(arch) {
    aviso('Leyendo el PDF…');
    let r;
    try { if (typeof PPCotiz === 'undefined') await PY.libreria('assets/js/propuestas-cotizacion.js'); r = await PPCotiz.leer(arch); } catch (e) { aviso(`No se pudo leer el PDF: ${e.message || e}`, true); return; }
    if (!r.filas.length) { aviso(r.avisos[0] || 'El PDF no trae renglones con precio.', true); return; }
    if (!/internacional/i.test(r.proveedor) && !confirm(`El PDF parece ser de «${r.proveedor || 'otro proveedor'}», no de Internacional de Eléctricos. ¿Cargarlo de todas formas?`)) { aviso(''); return; }
    const ref = [r.numero, r.fecha ? PY.fLarga(r.fecha) : ''].filter(Boolean).join(' · ');
    if (r.numero && lista().some((f) => String(f.obs || '').includes(r.numero)) && !confirm(`La cotización ${r.numero} ya está cargada en este proyecto. ¿Cargarla otra vez?`)) { aviso(''); return; }
    const sug = r.iva != null ? r.iva : 19, txt = prompt(`Los precios del PDF vienen sin IVA. ¿Qué IVA (%) se les suma?${r.iva != null ? ` (según los totales del PDF: ${r.iva} %)` : ''}`, String(sug).replace('.', ','));
    if (txt == null) { aviso(''); return; }
    const iva = Math.max(0, N(txt));
    let n = parseInt(sigItem(), 10);
    const nuevas = r.filas.map((f) => ({ id: uid(), item: String(n++), nombre: f.nombre.slice(0, 250), cant: red(Math.max(0, N(f.cant) || 1)), valor: Math.round(N(f.vu) * (1 + iva / 100)), tipo: 'electrico', cat: '', obs: `Internacional de Eléctricos${ref ? ` · ${ref}` : ''}`.slice(0, 300) }));
    lista().push(...nuevas); C.ensuciar(); q = ''; pintarFilas();
    aviso(`Cargados ${nuevas.length} ítems de la cotización${r.numero ? ` ${r.numero}` : ''} con IVA de ${String(iva).replace('.', ',')} %: ${plata(nuevas.reduce((s, f) => s + total(f), 0))}.${r.avisos.length ? ` ${r.avisos.join(' ')}` : ''} Revise el tipo (Eléctrico o Civil) y pulse «Guardar».`, r.avisos.length > 0);
  }

  // ------------------------------------------------------------ Excel
  const COP = '"$" #,##0', F = { name: 'Arial', size: 10 }, fino = { style: 'thin', color: { argb: 'FFCDD6E0' } }, borde = { top: fino, left: fino, bottom: fino, right: fino };
  async function excel() {
    await PY.libreria('assets/vendor/exceljs.min.js');
    const p = C.A.p, wb = new window.ExcelJS.Workbook(), l = lista();
    wb.creator = 'DISMELEC Ingenieros SAS';
    // Encabezado como el de los informes: logo, título y proyecto, y el cuadro de control
    const FC = 7, x = p.datos || {}, MAR = 'FF1F4E79', GRIS = 'FFCDD6E0', hoy = PY.hoy();
    const h = wb.addWorksheet('COMPRAS', { views: [{ state: 'frozen', ySplit: FC, showGridLines: false }], pageSetup: { paperSize: 1, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `1:${FC}`, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 } }, headerFooter: { oddFooter: '&L&8DISMELEC INGENIEROS SAS&C&8Compras de materiales&R&8Página &P de &N' } });
    h.columns = [{ width: 8 }, { width: 56 }, { width: 11 }, { width: 17 }, { width: 18 }, { width: 12 }, { width: 22 }, { width: 46 }, { width: 2, hidden: true }];
    const linea = { style: 'thin', color: { argb: GRIS } }, caja = { top: linea, left: linea, bottom: linea, right: linea };
    for (let r = 1; r <= 4; r++) { h.getRow(r).height = 19; for (let c = 1; c <= 8; c++) h.getCell(r, c).border = caja; }
    h.mergeCells('A1:B4'); h.mergeCells('C1:G2'); h.mergeCells('C3:G4');
    const tit = h.getCell('C1'); tit.value = 'COMPRAS DE MATERIALES'; tit.font = { name: 'Arial', size: 15, bold: true, color: { argb: MAR } }; tit.alignment = { horizontal: 'center', vertical: 'middle' };
    const sub = h.getCell('C3'); sub.value = String(p.nombre || '').toUpperCase(); sub.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF0F1720' } }; sub.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    [['Documento', x.informe_codigo || '—'], ['Versión', x.informe_version || '1'], ['Fecha', PY.fLarga(hoy)], ['Estado', { planeacion: 'En planeación', ejecucion: 'En ejecución', pausa: 'En pausa', finalizado: 'Finalizado' }[p.estado] || 'En ejecución']].forEach(([k, v], i) => {
      const c = h.getCell(1 + i, 8); c.value = { richText: [{ text: `${k}: `, font: { name: 'Arial', size: 9, bold: true, color: { argb: MAR } } }, { text: String(v), font: { name: 'Arial', size: 9, color: { argb: 'FF0F1720' } } }] }; c.alignment = { vertical: 'middle', indent: 1 };
    });
    try {
      if (typeof PYInforme === 'undefined') await PY.libreria('assets/js/proyectos-informes.js');
      const lg = (await PYInforme.base.imagen('assets/img/logo-dismelec-pdf.jpg')) || (await PYInforme.base.imagen('assets/img/logo-dismelec.png'));
      if (lg) {
        // centrado en su recuadro (A1:B4): ancho de columna en px ≈ caracteres × 7 + 5; fila de 19 pt ≈ 25,3 px
        const pa = 8 * 7 + 5, pb = 56 * 7 + 5, caja = pa + pb, altoCaja = 4 * 19 * 96 / 72;
        const alto = Math.round(altoCaja * 0.8), ancho = Math.min(Math.round(alto * lg.w / lg.h), Math.round(caja * 0.8)), alto2 = Math.round(ancho * lg.h / lg.w);
        const izq = (caja - ancho) / 2, arr = (altoCaja - alto2) / 2, fila = 19 * 96 / 72;
        // anclaje en EMU (1 px = 9525): ExcelJS mide las fracciones de columna con otro ancho
        const E9 = (px) => Math.round(px * 9525), enA = izq < pa;
        const tl = { nativeCol: enA ? 0 : 1, nativeColOff: E9(enA ? izq : izq - pa), nativeRow: 0, nativeRowOff: E9(Math.min(arr, fila - 1)) };
        h.addImage(wb.addImage({ base64: lg.url, extension: 'png' }), { tl, ext: { width: ancho, height: alto2 }, editAs: 'oneCell' });
      }
    } catch (e) { /* sin logo si no carga */ }
    // línea de datos del proyecto (lo que no está en la ficha no sale)
    const dat = [['Cliente', x.cliente], ['Ubicación', [x.direccion, x.municipio].filter(Boolean).join(', ')], ['Operador de red', x.operador], ['Contrato', x.contrato], ['Elaborado por', 'DISMELEC INGENIEROS SAS']].filter(([, v]) => v);
    h.mergeCells('A5:H5'); h.getRow(5).height = 20;
    h.getCell('A5').value = { richText: dat.flatMap(([k, v], i) => [{ text: `${i ? '     ' : ''}${k}: `, font: { name: 'Arial', size: 9, bold: true, color: { argb: MAR } } }, { text: String(v), font: { name: 'Arial', size: 9, color: { argb: 'FF48525E' } } }]) };
    h.getCell('A5').alignment = { vertical: 'middle' };
    h.getRow(6).height = 6;
    for (let c = 1; c <= 8; c++) h.getCell(6, c).border = { top: { style: 'medium', color: { argb: MAR } } };
    ['Item', 'Nombre', 'Cantidad', 'Valor con IVA', 'Total', 'Tipo', 'Categoría', 'Observación'].forEach((t, k) => { const c = h.getCell(FC, k + 1); c.value = t; c.font = { ...F, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAR } }; c.border = borde; c.alignment = { horizontal: 'center', vertical: 'middle' }; });
    h.getRow(FC).height = 22;
    h.getCell(FC, 9).value = 'id';
    const n0 = FC + 1, ult = n0 + l.length + 29;
    for (let k = 0; n0 + k <= ult; k++) {
      const f = l[k], n = n0 + k, tf = { formula: `IF(OR(C${n}="",D${n}=""),"",ROUND(C${n}*D${n},0))`, result: f ? total(f) : '' };
      const vals = f ? [/^\d+$/.test(f.item) ? +f.item : f.item || null, f.nombre, N(f.cant) || null, N(f.valor) || null, tf, TIPOS[f.tipo] || TIPOS.electrico, f.cat || null, f.obs || null] : [null, null, null, null, tf, null, null, null];
      vals.forEach((v, j) => { const c = h.getCell(n, j + 1); c.value = v; c.font = j === 4 ? { ...F, bold: true } : j === 7 ? { ...F, size: 9, color: { argb: 'FF48525E' } } : F; c.border = borde; c.alignment = { vertical: 'middle', wrapText: j === 1 || j === 6 || j === 7, horizontal: j === 0 || j === 5 ? 'center' : undefined }; if (j === 3 || j === 4) c.numFmt = COP; });
      h.getCell(n, 6).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Eléctrico,Civil"'] };
      if (f) h.getCell(n, 9).value = f.id;
    }
    const nt = ult + 1;
    h.getCell(nt, 2).value = 'TOTAL'; h.getCell(nt, 2).font = { ...F, bold: true };
    { const c = h.getCell(nt, 5); c.value = { formula: `SUM(E${n0}:E${ult})`, result: l.reduce((s, f) => s + total(f), 0) }; c.numFmt = COP; c.font = { ...F, bold: true }; }
    [['Eléctrico', 'electrico'], ['Civil', 'civil']].forEach(([t, k], i) => { const r = nt + 1 + i; h.getCell(r, 4).value = t; h.getCell(r, 4).font = F; const c = h.getCell(r, 5); c.value = { formula: `SUMIF(F${n0}:F${ult},"${t}",E${n0}:E${ult})`, result: l.filter((f) => f.tipo === k).reduce((s, f) => s + total(f), 0) }; c.numFmt = COP; c.font = F; });
    for (let c = 1; c <= 8; c++) h.getCell(nt, c).border = { top: { style: 'medium' } };
    const buf = await wb.xlsx.writeBuffer();
    PY.bajar(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Compras-${PY.archivo(p.nombre)}.xlsx`);
  }
  function valor(c) {
    let v = c.value;
    if (v && typeof v === 'object' && !(v instanceof Date)) { if ('result' in v || 'formula' in v || 'sharedFormula' in v) v = v.result; else if (v.richText) v = v.richText.map((x) => x.text).join(''); else if ('text' in v) v = v.text; else if (v.error) v = ''; }
    return v == null ? '' : v;
  }
  const texto = (v) => String(v == null ? '' : v).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  // Excel con Item, Nombre (o Descripción), Cantidad, Valor con IVA, Total, Tipo, Observación:
  // la fila de títulos puede estar en cualquier parte de la hoja.
  async function cargarExcel(file) {
    try {
      await PY.libreria('assets/vendor/exceljs.min.js');
      const wb = new window.ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      let h = null, fc = 0, col = null;
      for (const w of wb.worksheets) {
        w.eachRow((r, n) => {
          if (fc) return;
          const c = {};
          r.eachCell((x, k) => {
            const t = norma(valor(x)); if (!t) return;
            if (t.startsWith('item') || t === 'no' || t === 'no.') c.item = c.item || k;
            else if (t.startsWith('nombre') || t.startsWith('descrip') || t === 'material') c.nombre = c.nombre || k;
            else if (t.startsWith('cant')) c.cant = c.cant || k;
            else if (t.startsWith('valor') && !t.includes('total') || t.startsWith('vr') && !t.includes('total') || t.startsWith('precio')) c.valor = c.valor || k;
            else if (t.startsWith('tipo')) c.tipo = c.tipo || k;
            else if (t.startsWith('categ')) c.cat = c.cat || k;
            else if (t.startsWith('obs')) c.obs = c.obs || k;
            else if (t === 'id') c.id = k;
          });
          if (c.nombre && c.cant && c.valor) { fc = n; col = c; }
        });
        if (fc) { h = w; break; }
      }
      if (!h) throw new Error('No encontré los títulos Nombre, Cantidad y Valor con IVA.');
      const previas = new Map(lista().map((f) => [f.id, f])), nuevas = [], num = (v) => (typeof v === 'number' ? v : N(v));
      h.eachRow((r, n) => {
        if (n <= fc) return;
        const g = (k) => (k ? valor(r.getCell(k)) : '');
        const nombre = texto(g(col.nombre)); if (!nombre || /^total\b/i.test(nombre)) return;
        const id = texto(g(col.id)), ant = id && previas.get(id);
        nuevas.push({ id: ant && !nuevas.some((x) => x.id === id) ? id : uid(), item: texto(g(col.item)).slice(0, 12), nombre: nombre.slice(0, 250), cant: red(Math.max(0, num(g(col.cant)))), valor: Math.round(Math.max(0, num(g(col.valor)))), tipo: col.tipo && texto(g(col.tipo)) ? tipoDe(g(col.tipo)) : (ant ? ant.tipo : 'electrico'), cat: col.cat ? texto(g(col.cat)).slice(0, 60) : (ant && ant.cat) || '', obs: col.obs ? texto(g(col.obs)).slice(0, 300) : (ant && ant.obs) || '' });
      });
      if (!nuevas.length) throw new Error('El archivo no trae filas con nombre.');
      if (lista().length && !confirm(`El archivo trae ${nuevas.length} compras y reemplaza las ${lista().length} actuales. ¿Cargarlo?`)) return;
      C.A.mat.compras = nuevas; C.ensuciar(); q = ''; ft = ''; pintar(C, $('pm-zona'));
      aviso(`Cargadas ${nuevas.length} compras: ${plata(nuevas.reduce((s, f) => s + total(f), 0))}. Pulse «Guardar» para dejarlas en el proyecto.`);
    } catch (e) { aviso(`No se pudo leer el Excel: ${e.message || e}`, true); }
  }

  // Para el tablero del portal (sin observaciones)
  const publico = (l) => (l || []).filter((f) => texto(f.nombre) && N(f.cant) * N(f.valor) > 0).map((f) => ({ i: String(f.item || ''), n: texto(f.nombre), c: N(f.cant), v: N(f.valor), t: f.tipo === 'civil' ? 'civil' : 'electrico', k: texto(f.cat).slice(0, 60) }));

  return { pintar, publico, TIPOS };
})();
