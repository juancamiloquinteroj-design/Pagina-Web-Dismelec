// DISMELEC -- archivos del módulo "Propuestas y presupuestos": plantilla de
// precios en Excel (descargar y leer), y la propuesta en PDF y en Excel.
// Se carga solo cuando se pide un archivo. Cálculos: propuestas-core.js (PR).
const PPArchivos = (() => {
  const B = PYInforme.base, COP = '"$" #,##0', XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const AZ = 'FF1F4E79', CEL = 'FFBDD7EE', SUAVE = 'FFEEF5FB', GRIS = 'FF6B7784';
  const uid = () => Math.random().toString(36).slice(2, 10);
  const F = (x) => ({ name: 'Arial', size: 10, ...x });
  const relleno = (c, argb) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; };
  const fechaX = (s) => (PY.esIso(s) ? new Date(PY.ms(s)) : null);

  async function libro() {
    await PY.libreria('assets/vendor/exceljs.min.js');
    const wb = new window.ExcelJS.Workbook();
    wb.creator = 'DISMELEC Ingenieros SAS';
    return wb;
  }
  const bajar = async (wb, nombre) => PY.bajar(new Blob([await wb.xlsx.writeBuffer()], { type: XLSX }), `${PY.archivo(nombre)}.xlsx`);
  function encabezar(fila) {
    fila.height = 22;
    fila.eachCell((c) => { c.font = F({ bold: true, color: { argb: 'FFFFFFFF' } }); relleno(c, AZ); c.alignment = { vertical: 'middle', wrapText: true }; });
  }

  // ------------------------------------------------------------ plantilla de precios
  const TIPO_TXT = { mat: 'Material', mo: 'Personal', eq: 'Equipo', epp: 'EPP', tra: 'Transporte' };
  const COLS = (t) => [['Código', 13], ['Descripción', 62], ['Unidad', 11], [PR.TIPOS[t].precio, 20, COP], ['Proveedor', 28], ['Fecha del precio', 16, 'dd/mm/yyyy']];
  const COLS_APU = [['Código APU', 13], ['Nombre del APU', 52], ['Unidad del APU', 12], ['Grupo', 18], ['Tipo', 13], ['Código del insumo', 14], ['Insumo', 48], ['Cantidad', 11], ['Rendimiento por día', 14]];
  async function plantilla(ins, apus) {
    const wb = await libro();
    const g = wb.addWorksheet('Instrucciones', { views: [{ showGridLines: false }] });
    g.columns = [{ width: 24 }, { width: 100 }];
    const t = g.addRow(['Plantilla de precios y APUs']); t.font = F({ size: 15, bold: true, color: { argb: AZ } }); t.height = 26;
    g.addRow(['DISMELEC INGENIEROS SAS']).font = F({ color: { argb: GRIS } });
    g.addRow([]);
    const sec = (titulo, filas) => {
      const c = g.addRow([titulo]); g.mergeCells(c.number, 1, c.number, 2); encabezar(c);
      filas.forEach((f) => { const r = g.addRow(f); r.font = F(); r.getCell(1).font = F({ bold: true }); r.alignment = { vertical: 'top', wrapText: true }; });
      g.addRow([]);
    };
    sec('Cómo se usa', [
      ['1. Precios', 'Escribe o pega los precios en Materiales, Personal, Equipos, EPP y dotación y Transporte. No cambies los títulos de las columnas.'],
      ['2. APUs (opcional)', 'En la hoja APUs va una fila por cada insumo. Repite el código y el nombre del APU, o déjalos vacíos para seguir con el de la fila anterior.'],
      ['3. Subir', 'En el panel: Propuestas y presupuestos > Materiales y personal > Cargar Excel. Antes de guardar verás qué es nuevo y qué precios cambian.'],
    ]);
    sec('Qué va en cada columna', [
      ['Código', 'Si ya existe, actualiza ese insumo. Si lo dejas vacío, se busca por la descripción; si tampoco está, se crea con un código nuevo.'],
      ['Materiales', 'Precio por unidad puesto en obra.'],
      ['Personal', 'Valor de un día de trabajo con prestaciones.'],
      ['Equipos', 'Tarifa por día. Para la herramienta menor escribe %MO en Unidad y el porcentaje en la tarifa (5 = 5 % de la mano de obra).'],
      ['EPP y dotación', 'Precio por unidad, igual que los materiales.'],
      ['Transporte', 'Tarifa por día o por viaje. Los viáticos también van aquí.'],
      ['Fecha del precio', 'Si la dejas vacía y el precio cambió, queda la fecha de hoy.'],
      ['Rendimiento por día', 'Solo en APUs, para personal, equipos y transporte: cuántas unidades del APU se hacen en un día. En materiales y EPP se deja vacío.'],
      ['Lo que no está en el Excel', 'No se borra. Solo se actualiza o se agrega lo que venga en el archivo.'],
    ]);
    sec('Ejemplo de filas (no se cargan)', [
      ['Materiales', 'M-001  |  Cable de cobre THHN N.º 12 AWG  |  m  |  3.200  |  Proveedor  |  15/01/2026'],
      ['Personal', 'MO-001  |  Técnico electricista  |  día  |  150.000'],
      ['APUs', 'APU-001  |  Salida de tomacorriente  |  und  |  Instalaciones  |  Material  |  M-001  |  Cable de cobre THHN N.º 12 AWG  |  12'],
      ['', 'APU-001  |  Salida de tomacorriente  |  und  |  Instalaciones  |  Personal  |  MO-001  |  Técnico electricista  |  1  |  8'],
    ]);
    const tabla = (nombre, cols, filas) => {
      const h = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
      h.columns = cols.map(([header, width, numFmt]) => ({ header, width, style: { font: F(), ...(numFmt ? { numFmt } : {}) } }));
      encabezar(h.getRow(1));
      filas.forEach((f) => h.addRow(f));
      h.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
      return h;
    };
    PR.ORDEN.forEach((k) => {
      const h = tabla(PR.TIPOS[k].hoja, COLS(k), ins[k].map((x) => [x.cod, x.nombre, x.unidad, x.precio, x.prov, fechaX(x.fecha)]));
      if (k === 'eq') ins.eq.forEach((x, i) => { if (PR.esPct({ ...x, t: 'eq' })) h.getCell(i + 2, 4).numFmt = 'General'; });
    });
    const de = {}; PR.ORDEN.forEach((k) => ins[k].forEach((x) => { de[x.id] = x; }));
    const h = tabla('APUs', COLS_APU, apus.flatMap((a) => a.lineas.map((l) => [a.codigo, a.nombre, a.unidad, a.grupo, TIPO_TXT[l.t], (de[l.id] || {}).cod, (de[l.id] || {}).nombre, l.cant, PR.porDia(l.t) ? l.rend : null])));
    for (let i = 2, n = h.rowCount + 300; i <= n; i++) h.getCell(i, 5).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${Object.values(TIPO_TXT).join(',')}"`] };
    await bajar(wb, `Plantilla precios DISMELEC ${PY.hoy()}`);
  }

  // ------------------------------------------------------------ leer el Excel
  function valor(c) {
    let v = c && c.value;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if (v.richText) v = v.richText.map((x) => x.text).join('');
      else if ('result' in v) v = v.result;
      else if ('text' in v) v = v.text && v.text.richText ? v.text.richText.map((x) => x.text).join('') : v.text;
      else v = '';
    }
    return v == null || (typeof v === 'object' && !(v instanceof Date)) ? '' : v;
  }
  const texto = (v) => (v instanceof Date ? '' : String(v).replace(/\s+/g, ' ').trim());
  function aIso(v) {
    if (v instanceof Date) return Number.isNaN(+v) ? '' : v.toISOString().slice(0, 10);
    const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(texto(v)), s = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : texto(v);
    return PY.esIso(s) ? s : '';
  }
  const HOJAS = [[/^apus?$/, 'apu'], [/material/, 'mat'], [/\bepp\b|dotacion|proteccion/, 'epp'], [/equip|herramient/, 'eq'], [/transport|viatic/, 'tra'], [/personal|mano de obra|cuadrilla/, 'mo']];
  const tipoDe = (s, l) => { const x = PR.norma(s); return (l.find(([re]) => re.test(x)) || [])[1]; };
  const CAMPOS = { cod: /^(codigo|cod\b|item|ref)/, nombre: /descripcion|nombre|insumo|material|cargo|recurso/, unidad: /^(unidad|und|un|u m)\b/, precio: /precio|tarifa|valor|salario|costo|jornal/, prov: /proveedor|marca/ };
  const CAMPOS_P = { fecha: /fecha/, ...CAMPOS }; // "Fecha del precio" antes que "precio"
  const CAMPOS_APU = { acod: /^codigo (del )?apu|^apu$/, anom: /^nombre|^actividad/, auni: /^unidad/, grupo: /^grupo|^capitulo/, tipo: /^tipo/, cod: /^codigo (del )?insumo/, nombre: /^insumo|^descripcion/, cant: /^cantidad/, rend: /^rendimiento/ };
  // Busca la fila de títulos en las primeras 20 y dice en qué columna va cada campo
  function titulos(h, campos, minimos) {
    for (let i = 1; i <= Math.min(20, h.rowCount); i++) {
      const c = {}, f = h.getRow(i);
      for (let j = 1; j <= Math.min(40, h.columnCount); j++) {
        const s = PR.norma(texto(valor(f.getCell(j)))), k = s && Object.keys(campos).find((q) => campos[q].test(s));
        if (k && !c[k]) c[k] = j;
      }
      if (minimos.every((k) => c[k])) return { fila: i, c };
    }
    return null;
  }

  // No guarda nada: devuelve el plan de cambios para mostrarlo antes
  async function leer(archivo, ins, apus) {
    if (/\.xls$/i.test(archivo.name)) throw new Error('Ese archivo es del Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx.');
    if (archivo.size > 25e6) throw new Error('El archivo pesa más de 25 MB.');
    const wb = await libro();
    try { await wb.xlsx.load(await archivo.arrayBuffer()); } catch (e) { throw new Error('No se pudo abrir el archivo. Debe ser un Excel .xlsx sin contraseña.'); }
    const plan = { ins: { mat: [], mo: [], eq: [], epp: [], tra: [] }, apus: [], errores: [], notas: [], iguales: 0, apusIguales: 0 };
    const hojas = wb.worksheets.filter((h) => h.rowCount).map((h) => ({ h, t: tipoDe(h.name, HOJAS), p: titulos(h, CAMPOS_P, ['nombre', 'precio']) }));
    const ha = hojas.find((x) => x.t === 'apu');
    let precios = hojas.filter((x) => x.p && x.t && x.t !== 'apu');
    if (!precios.length && !ha) { // lista suelta de un proveedor
      precios = hojas.filter((x) => x.p).map((x) => ({ ...x, t: 'mat' }));
      precios.forEach((x) => plan.notas.push(`La hoja «${x.h.name}» se tomó como Materiales.`));
    }
    const hoy = PY.hoy(), queda = {}; // cómo queda cada lista, para enlazar los APUs
    PR.ORDEN.forEach((t) => { queda[t] = ins[t].map((x) => ({ ...x })); });
    for (const { h, t, p: { fila, c } } of precios) {
      const L = queda[t], vistos = new Set();
      const porCod = new Map(L.filter((x) => x.cod).map((x) => [PR.norma(x.cod), x])), porNom = new Map(L.map((x) => [PR.norma(x.nombre), x]));
      for (let i = fila + 1; i <= h.rowCount; i++) {
        const f = h.getRow(i), v = (k) => (c[k] ? valor(f.getCell(c[k])) : '');
        const cod = texto(v('cod')).slice(0, 40), nombre = texto(v('nombre')).slice(0, 300), crudo = v('precio');
        if (!cod && !nombre) continue;
        const mal = (m) => plan.errores.push(`${h.name}, fila ${i}${nombre ? ` (${nombre.slice(0, 50)})` : ''}: ${m}`);
        const ex = (cod && porCod.get(PR.norma(cod))) || (nombre && porNom.get(PR.norma(nombre)));
        const precio = crudo === '' && ex ? ex.precio : PR.numero(crudo);
        if (!nombre && !ex) { mal('falta la descripción.'); continue; }
        if (precio == null ? crudo !== '' : precio < 0) { mal('el precio no es un número válido.'); continue; }
        if (!precio && !ex) { mal('falta el precio.'); continue; }
        if (ex && vistos.has(ex.id)) { mal('está repetido en el archivo; se usó la primera fila.'); continue; }
        const nv = ex ? { ...ex } : { id: uid(), cod: cod || PR.siguiente(PR.TIPOS[t].pre, L.map((x) => x.cod)), prov: '', fecha: '', ant: 0 };
        if (nombre) nv.nombre = nombre;
        nv.unidad = texto(v('unidad')).slice(0, 20) || nv.unidad || PR.TIPOS[t].und;
        nv.prov = texto(v('prov')).slice(0, 120) || nv.prov;
        nv.precio = Math.round(precio * 100) / 100;
        const cambia = !!ex && nv.precio !== ex.precio, fecha = aIso(v('fecha'));
        // la plantilla sale con la fecha vieja: si el precio cambió y la fecha no, es de hoy
        nv.fecha = cambia && (!fecha || fecha === ex.fecha) ? hoy : fecha || nv.fecha || hoy;
        if (cambia) nv.ant = ex.precio;
        vistos.add(nv.id);
        if (!ex) { L.push(nv); porCod.set(PR.norma(nv.cod), nv); porNom.set(PR.norma(nv.nombre), nv); plan.ins[t].push({ nuevo: true, x: { ...nv } }); continue; }
        if (['nombre', 'unidad', 'prov', 'precio', 'fecha'].every((k) => nv[k] === ex[k])) { plan.iguales++; continue; }
        plan.ins[t].push({ x: nv, antes: { ...ex } });
        Object.assign(ex, nv);
      }
    }
    const ta = ha && titulos(ha.h, CAMPOS_APU, ['anom', 'cant', 'tipo']);
    if (ha && !ta && ha.h.rowCount > 1) plan.errores.push(`${ha.h.name}: no se encontraron los títulos de la plantilla (Nombre del APU, Tipo, Cantidad).`);
    if (ta) {
      const { fila, c } = ta, grupos = new Map();
      let ult = null;
      for (let i = fila + 1; i <= ha.h.rowCount; i++) {
        const f = ha.h.getRow(i), v = (k) => (c[k] ? valor(f.getCell(c[k])) : ''), acod = texto(v('acod')), anom = texto(v('anom')), icod = texto(v('cod')), inom = texto(v('nombre'));
        if (!icod && !inom && !acod && !anom) continue;
        if (acod || anom) {
          const k = PR.norma(acod || anom);
          ult = grupos.get(k);
          if (!ult) grupos.set(k, ult = { codigo: acod.slice(0, 40), nombre: anom.slice(0, 300), unidad: texto(v('auni')).slice(0, 20), grupo: texto(v('grupo')).slice(0, 80), lineas: [], mal: false });
          if (!ult.nombre) ult.nombre = anom;
        }
        if (!icod && !inom) continue;
        const mal = (m) => { plan.errores.push(`${ha.h.name}, fila ${i}: ${m}`); if (ult) ult.mal = true; };
        if (!ult) { mal('falta el nombre del APU.'); continue; }
        const busca = (t) => (icod && queda[t].find((x) => PR.norma(x.cod) === PR.norma(icod))) || (inom && queda[t].find((x) => PR.norma(x.nombre) === PR.norma(inom)));
        const t = tipoDe(texto(v('tipo')), HOJAS) || PR.ORDEN.find(busca), x = t && t !== 'apu' && busca(t);
        if (!x) { mal(`«${inom || icod}» no está en la lista${PR.TIPOS[t] ? ` de ${PR.TIPOS[t].hoja}` : ' de insumos'}.`); continue; }
        const cant = PR.numero(v('cant'), true), rend = PR.numero(v('rend'), true);
        if (!(cant > 0)) { mal(`falta la cantidad de «${x.nombre}».`); continue; }
        if (PR.porDia(t) && !PR.esPct({ ...x, t }) && !(rend > 0)) { mal(`falta el rendimiento de «${x.nombre}».`); continue; }
        ult.lineas.push({ t, id: x.id, cant, rend: PR.porDia(t) ? rend || 1 : 1 });
      }
      const cods = apus.map((a) => a.codigo);
      const firma = (a) => JSON.stringify([a.nombre, a.unidad, a.grupo, a.lineas.map((l) => [l.t, l.id, l.cant, l.rend].join('|')).sort()]);
      grupos.forEach((g) => {
        if (g.mal || !g.lineas.length || !g.nombre) { plan.errores.push(`APU «${g.nombre || g.codigo}»: no se carga hasta corregir sus filas.`); return; }
        const ex = apus.find((a) => g.codigo && PR.norma(a.codigo) === PR.norma(g.codigo)) || apus.find((a) => PR.norma(a.nombre) === PR.norma(g.nombre));
        const a = { nombre: g.nombre, unidad: g.unidad || (ex && ex.unidad) || 'und', grupo: g.grupo || (ex && ex.grupo) || '', nota: (ex && ex.nota) || '', lineas: g.lineas };
        if (ex && firma(ex) === firma(a)) { plan.apusIguales++; return; }
        a.codigo = ex ? ex.codigo : g.codigo || PR.siguiente('APU', cods); cods.push(a.codigo);
        plan.apus.push({ id: ex ? ex.id : null, a });
      });
    }
    if (!precios.length && !ta) throw new Error('No se encontraron precios en el archivo. Descarga la plantilla y copia ahí tus datos.');
    return plan;
  }

  // ------------------------------------------------------------ propuesta: datos comunes
  const pctTxt = (v) => `${PR.ver(v, 2)} %`;
  const ivaTxt = (p) => `IVA ${pctTxt(p.iva)}${p.ivaSobre === 'utilidad' ? ' sobre la utilidad' : ''}`;
  const nombreArchivo = (p) => `${p.numero} v${p.version} ${p.titulo}`;
  const aiuDe = (p, c) => [['Administración', p.a, c.a], ['Imprevistos', p.i, c.i], ['Utilidad', p.u, c.u]].filter(([, k]) => PR.n0(k));
  const tieneApu = (it) => !!(it.lineas && it.lineas.length);

  // ------------------------------------------------------------ PDF
  async function pdf(p) {
    const { doc, W, H, AN, letra, portada, cerrar, titulo, indice } = await B.documento();
    const { M, ARR, ABA, MARINO, CELESTE, TINTA, TEXTO } = B, op = p.descarga || {}, c = PR.propuesta(p), cl = p.cliente || {}, tx = p.textos || {};
    const con = (l) => l.filter(([, v]) => v).map(([a, v]) => [a, String(v)]);
    portada({ ante: 'Oferta de obras y servicios', t1: 'Propuesta', t2: 'económica', sub: cl.nombre ? `Presentada a ${cl.nombre}.` : 'DISMELEC INGENIEROS SAS.', nombre: p.titulo,
      izq: con([['Cliente', cl.nombre], ['NIT o cédula', cl.nit], ['Atención', cl.contacto], ['Ubicación', [cl.direccion, cl.municipio].filter(Boolean).join(', ')], ['Elaborado por', 'DISMELEC INGENIEROS SAS']]),
      der: con([['Propuesta', p.numero], ['Versión', String(p.version).padStart(2, '0')], ['Fecha', PY.fLarga(p.fecha)], ['Vigencia', PR.n0(p.vigencia) ? `${p.vigencia} días` : '']]) });
    let y = ARR;
    const cabe = (h) => { if (y + h > H - ABA) { doc.addPage(); y = ARR; } };
    const parrafo = (t, vineta) => {
      letra('normal', 9.5, TEXTO);
      const x = vineta ? 5 : 0;
      doc.splitTextToSize(t, AN - x).forEach((l, i) => {
        cabe(5); letra('normal', 9.5, TEXTO);
        if (vineta && !i) doc.setFillColor(...MARINO).circle(M + 1.3, y + 1.9, 0.65, 'F');
        doc.text(l, M + x, y + 3); y += 4.7;
      });
      y += vineta ? 1 : 2;
    };
    const escrito = (k) => {
      const l = String(tx[k] || '').split('\n').map((s) => s.trim()).filter(Boolean), lista = l.length > 1 && k !== 'alcance' && k !== 'notas';
      l.forEach((s) => { const v = /^[-•*]\s*/.test(s); parrafo(s.replace(/^[-•*]\s*/, ''), v || lista); });
      y += 2;
    };
    const der = { halign: 'right' }, fuerte = { fontStyle: 'bold', fillColor: CELESTE, textColor: TINTA }, grupo = { fontStyle: 'bold', fillColor: [238, 245, 251], textColor: TINTA };
    const est = { font: 'helvetica', fontSize: 8.2, cellPadding: 1.6, textColor: TEXTO, lineColor: [205, 214, 224], lineWidth: 0.2, valign: 'middle' };
    const tabla = (o) => { doc.autoTable({ startY: y, margin: { left: M, right: M, top: ARR, bottom: ABA }, theme: 'grid', rowPageBreak: 'avoid', styles: est, headStyles: { fillColor: MARINO, textColor: [255, 255, 255] }, ...o }); y = doc.lastAutoTable.finalY; };
    const presupuesto = () => {
      parrafo('Valores en pesos colombianos (COP).');
      if (op.detalle === 'caps') {
        tabla({ head: [['Ítem', 'Descripción', { content: 'Valor', styles: der }]], body: p.caps.map((q, i) => [i + 1, q.nombre, PY.plata(c.caps[i].sub)]), columnStyles: { 0: { cellWidth: 14 }, 2: { ...der, cellWidth: 38 } }, alternateRowStyles: { fillColor: [244, 248, 252] } });
      } else {
        tabla({ head: [['Ítem', 'Descripción', 'Und', { content: 'Cant.', styles: der }, { content: 'Valor unitario', styles: der }, { content: 'Valor total', styles: der }]],
          body: p.caps.flatMap((q, i) => [[{ content: i + 1, styles: fuerte }, { content: q.nombre, colSpan: 4, styles: { ...fuerte, halign: 'left' } }, { content: PY.plata(c.caps[i].sub), styles: { ...fuerte, ...der } }],
            ...q.items.map((it, j) => [`${i + 1}.${j + 1}`, it.nombre, it.unidad, PR.verCant(it.cant), PY.plata(c.caps[i].items[j].u), PY.plata(c.caps[i].items[j].v)])]),
          columnStyles: { 0: { cellWidth: 12 }, 2: { cellWidth: 15 }, 3: { ...der, cellWidth: 17 }, 4: { ...der, cellWidth: 27 }, 5: { ...der, cellWidth: 29 } } });
      }
      const filas = [...aiuDe(p, c).map(([a, k, v]) => [`${a} ${pctTxt(k)}`, PY.plata(v)]), ...(p.ivaSobre === 'no' ? [] : [[ivaTxt(p), PY.plata(c.iva)]])];
      if (filas.length) filas.unshift([aiuDe(p, c).length ? 'Costo directo' : 'Subtotal', PY.plata(c.directo)]);
      const t = { fontStyle: 'bold', fillColor: MARINO, textColor: [255, 255, 255] };
      y += 3; cabe(filas.length * 6.8 + 20);
      tabla({ body: [...filas, [{ content: 'VALOR TOTAL', styles: t }, { content: PY.plata(c.total), styles: { ...t, fontSize: 9.5 } }]], margin: { left: W - M - 98, right: M, top: ARR, bottom: ABA }, columnStyles: { 0: { cellWidth: 60 }, 1: { ...der, cellWidth: 38 } } });
      y += 3;
      const l = PR.letras(c.total);
      if (l) { letra('bold', 8.5, TINTA); doc.splitTextToSize(`Son: ${l}${p.ivaSobre === 'no' ? '' : ', IVA incluido'}.`, AN).forEach((s) => { cabe(5); letra('bold', 8.5, TINTA).text(s, W - M, y + 3, { align: 'right' }); y += 4.4; }); }
      y += 4;
    };
    const secs = [], hay = (k) => String(tx[k] || '').trim();
    if (hay('alcance')) secs.push(['Alcance', () => escrito('alcance')]);
    secs.push(['Presupuesto', presupuesto]);
    PR.TEXTOS.slice(1).forEach(([k, t]) => { if (hay(k)) secs.push([t, () => escrito(k)]); });
    const anexo = op.apus ? p.caps.flatMap((q, i) => q.items.map((it, j) => ({ it, n: `${i + 1}.${j + 1}` }))).filter((x) => tieneApu(x.it)) : [];
    const nombres = secs.map(([t], i) => `${i + 1}. ${t}`);
    if (anexo.length) nombres.push('Anexo. Análisis de precios unitarios');
    doc.addPage();
    // Con el anexo la propuesta es larga: lleva tabla de contenido en su propia hoja
    const ind = anexo.length ? indice(nombres) : null;
    if (ind) doc.addPage();
    secs.forEach(([, pinta], i) => { if (i) cabe(26); if (ind) ind.filas[i].pag = doc.getNumberOfPages(); y = titulo(nombres[i], y); pinta(); });
    if (anexo.length) {
      doc.addPage(); y = ARR; ind.filas[secs.length].pag = doc.getNumberOfPages();
      y = titulo(nombres[secs.length], y);
      anexo.forEach(({ it, n }) => {
        const s = PR.apu(it.lineas);
        const body = PR.ORDEN.flatMap((t) => {
          const l = it.lineas.filter((x) => x.t === t);
          if (!l.length) return [];
          return [[{ content: PR.TIPOS[t].t, colSpan: 5, styles: { ...grupo, halign: 'left' } }, { content: PY.plata(s[t]), styles: { ...grupo, ...der } }],
            ...l.map((x) => { const pc = PR.esPct(x); return [x.nombre, pc ? '% M. de obra' : x.unidad, pc ? `${PR.ver(x.precio)} %` : PY.plata(x.precio), PR.verCant(x.cant), !PR.porDia(t) || pc ? '' : PR.verCant(x.rend), PY.plata(PR.linea(x, s.mo))]; })];
        });
        tabla({ head: [[{ content: `${n}  ${it.nombre}`, colSpan: 5 }, { content: it.unidad, styles: der }], ['Insumo', 'Und', ...['Precio', 'Cant.', 'Rend./día', 'Valor'].map((x) => ({ content: x, styles: der }))]], body,
          foot: [[{ content: 'Costo directo unitario', colSpan: 5 }, { content: PY.plata(s.total), styles: der }]], pageBreak: 'avoid', showFoot: 'lastPage', footStyles: { fillColor: CELESTE, textColor: TINTA },
          columnStyles: { 1: { cellWidth: 20 }, 2: { ...der, cellWidth: 25 }, 3: { ...der, cellWidth: 16 }, 4: { ...der, cellWidth: 18 }, 5: { ...der, cellWidth: 27 } } });
        y += 6;
      });
    }
    if (ind) ind.llenar();
    cerrar(`Propuesta ${p.numero}`, p.titulo);
    PY.bajar(doc.output('blob'), `${PY.archivo(nombreArchivo(p))}.pdf`);
  }

  // ------------------------------------------------------------ Excel con fórmulas
  // Insumos -> APUs -> Presupuesto: al cambiar un precio en Insumos se
  // recalcula toda la propuesta. Sin el anexo de APUs, los unitarios van fijos.
  async function excel(p) {
    const wb = await libro(), banda = await B.imagen('assets/img/membrete-arriba.png'), logo = await B.imagen('assets/img/logo-dismelec.png');
    const R = wb.addWorksheet('Resumen general', { views: [{ showGridLines: false }] }); // se llena al final
    const c = PR.propuesta(p), op = p.descarga || {}, cl = p.cliente || {}, tx = p.textos || {};
    const HOJA = { views: [{ showGridLines: false }], pageSetup: { paperSize: 1, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, headerFooter: { oddFooter: '&L&8DISMELEC INGENIEROS SAS&R&8Página &P de &N' } };
    const COLS6 = [1, 2, 3, 4, 5, 6];
    const borde = (r) => COLS6.forEach((k) => { r.getCell(k).border = { bottom: { style: 'thin', color: { argb: 'FFD5DCE4' } } }; });
    const pintar = (r, argb) => COLS6.forEach((k) => relleno(r.getCell(k), argb));
    const h = wb.addWorksheet('Presupuesto', HOJA);
    h.columns = [{ width: 8 }, { width: 62 }, { width: 9 }, { width: 11 }, { width: 18 }, { width: 20 }];
    if (banda) h.addImage(wb.addImage({ base64: banda.url, extension: 'png' }), { tl: { col: 0, row: 0 }, ext: { width: 926, height: Math.min(118, 926 * banda.h / banda.w) } });
    const poner = (n, v, font) => { const r = h.getRow(n); r.values = v; r.font = F(font); return r; };
    poner(7, [`PROPUESTA ${p.numero}`], { size: 15, bold: true, color: { argb: AZ } }).height = 22;
    poner(8, [p.titulo], { size: 12, bold: true });
    poner(9, [[cl.nombre, [cl.direccion, cl.municipio].filter(Boolean).join(', ')].filter(Boolean).join(' · ')], {});
    poner(10, [`Versión ${p.version} · ${PY.fLarga(p.fecha)}${PR.n0(p.vigencia) ? ` · Vigencia ${p.vigencia} días` : ''}`], { color: { argb: GRIS } });
    let n = 12;
    const aDerecha = (r, cs) => cs.forEach((k) => { r.getCell(k).alignment = { vertical: 'middle', horizontal: 'right', wrapText: true }; });
    encabezar(poner(n, ['Ítem', 'Descripción', 'Unidad', 'Cantidad', 'Valor unitario', 'Valor total'], {})); aDerecha(h.getRow(n), [4, 5, 6]);
    h.views = [{ showGridLines: false, state: 'frozen', ySplit: n }];
    h.pageSetup.printTitlesRow = `${n}:${n}`;
    // Primero, en qué fila de la hoja APUs quedará el total de cada uno
    const uso = new Map(), celda = {}, clave = (l) => JSON.stringify([l.t, l.nombre, l.unidad, PR.n0(l.precio)]);
    const tiposDe = (it) => PR.ORDEN.filter((t) => it.lineas.some((l) => l.t === t));
    let fA = 3;
    if (op.apus) p.caps.forEach((q, i) => q.items.forEach((it, j) => {
      if (!tieneApu(it)) return;
      it.lineas.forEach((l) => { if (!uso.has(clave(l))) uso.set(clave(l), { l }); });
      celda[`${i}.${j}`] = fA + 2 + tiposDe(it).length + it.lineas.length;
      fA = celda[`${i}.${j}`] + 2;
    }));
    // Columnas H en adelante (fuera de lo que se imprime): el costo de cada
    // ítem repartido por grupo. El último grupo se lleva el redondeo.
    const items = p.caps.flatMap((q) => q.items), grupos = uso.size ? [...PR.ORDEN.filter((t) => [...uso.values()].some((x) => x.l.t === t)), ...(items.some((it) => !tieneApu(it)) ? ['otros'] : [])] : [];
    const GT = { ...Object.fromEntries(PR.ORDEN.map((t) => [t, PR.TIPOS[t].t])), otros: 'Otros costos' }, cg = {}; // cg[i] = reparto del capítulo
    const L = (k) => String.fromCharCode(64 + k), colG = (g) => 8 + grupos.indexOf(g), capFila = [];
    grupos.forEach((g) => { const k = colG(g), x = h.getCell(12, k); h.getColumn(k).width = 18; x.value = GT[g]; x.font = F({ bold: true, color: { argb: 'FFFFFFFF' } }); relleno(x, AZ); x.alignment = { vertical: 'middle', wrapText: true }; });
    if (grupos.length) { h.getCell(11, 8).value = 'Costo directo por grupo'; h.getCell(11, 8).font = F({ bold: true, color: { argb: AZ } }); }
    const repartir = (it, u, v, fila, filaApu) => {
      const r = {};
      if (!tieneApu(it)) { r.otros = { formula: `F${fila}`, result: v }; return r; }
      const s = PR.apu(it.lineas), ts = tiposDe(it), tipos = ts.slice(0, -1);
      let queda = v, g = filaApu - ts.length - it.lineas.length;
      const fs = {}; ts.forEach((t) => { fs[t] = g; g += 1 + it.lineas.filter((l) => l.t === t).length; });
      tipos.forEach((t) => { const x = PR.peso(s[t] * PR.n0(it.cant)); queda -= x; r[t] = { formula: `ROUND(D${fila}*APUs!F${fs[t]},0)`, result: x }; });
      r[ts[ts.length - 1]] = { formula: [`F${fila}`, ...tipos.map((t) => `${L(colG(t))}${fila}`)].join('-'), result: queda };
      return r;
    };
    const subs = [];
    p.caps.forEach((q, i) => {
      const r = poner(++n, [i + 1, q.nombre, '', '', '', q.items.length ? { formula: `SUM(F${n + 1}:F${n + q.items.length})`, result: c.caps[i].sub } : 0], { bold: true });
      pintar(r, CEL); r.getCell(1).alignment = { horizontal: 'left' }; r.getCell(6).numFmt = COP; subs.push(`F${n}`); capFila[i] = n; cg[i] = {};
      grupos.forEach((g) => { cg[i][g] = 0; });
      q.items.forEach((it, j) => {
        const { u, v } = c.caps[i].items[j], fa = celda[`${i}.${j}`];
        const f = poner(++n, [`${i + 1}.${j + 1}`, it.nombre, it.unidad, PR.n0(it.cant), fa ? { formula: `APUs!F${fa}`, result: u } : u, { formula: `ROUND(D${n}*E${n},0)`, result: v }], {});
        f.getCell(2).alignment = { wrapText: true, vertical: 'top' }; f.getCell(4).numFmt = 'General'; f.getCell(5).numFmt = COP; f.getCell(6).numFmt = COP; borde(f);
        if (grupos.length) Object.entries(repartir(it, u, v, n, fa)).forEach(([g, x]) => { const z = f.getCell(colG(g)); z.value = x; z.numFmt = COP; z.font = F({ color: { argb: GRIS } }); cg[i][g] += x.result; });
      });
      grupos.forEach((g) => { const z = r.getCell(colG(g)), k = L(colG(g)); z.value = q.items.length ? { formula: `SUM(${k}${r.number + 1}:${k}${r.number + q.items.length})`, result: cg[i][g] } : 0; z.numFmt = COP; z.font = F({ bold: true }); relleno(z, CEL); });
    });
    const pie = (t, k, v, font) => { const r = poner(++n, ['', t, '', '', k, v], font); r.getCell(6).numFmt = COP; if (k !== '') r.getCell(5).numFmt = '0.0%'; borde(r); return n; };
    n++;
    const dir = pie('Costo directo', '', { formula: subs.join('+') || '0', result: c.directo }, { bold: true }), fa = {};
    [['a', 'Administración'], ['i', 'Imprevistos'], ['u', 'Utilidad']].forEach(([k, t]) => { fa[k] = pie(t, PR.n0(p[k]) / 100, { formula: `ROUND(F${dir}*E${n + 1},0)`, result: c[k] }); });
    if (p.ivaSobre !== 'no') fa.iva = pie(p.ivaSobre === 'total' ? 'IVA' : 'IVA sobre la utilidad', PR.n0(p.iva) / 100, { formula: `ROUND(${p.ivaSobre === 'total' ? `SUM(F${dir}:F${fa.u})` : `F${fa.u}`}*E${n + 1},0)`, result: c.iva });
    fa.tot = n + 1;
    pintar(h.getRow(pie('VALOR TOTAL', '', { formula: `SUM(F${dir}:F${n})`, result: c.total }, { bold: true, size: 12, color: { argb: 'FFFFFFFF' } })), AZ);
    n++;
    resumenGeneral(wb, R, p, c, { logo, grupos, GT, cg, capFila, dir, fa, L, colG });
    PR.TEXTOS.filter(([k]) => String(tx[k] || '').trim()).forEach(([k, t]) => {
      poner(++n, [t], { bold: true, color: { argb: AZ } });
      String(tx[k]).split('\n').filter((s) => s.trim()).forEach((s) => { const r = poner(++n, [s.trim()], {}); h.mergeCells(n, 1, n, 6); r.getCell(1).alignment = { wrapText: true, vertical: 'top' }; r.height = 13.5 * Math.max(1, Math.ceil(s.length / 120)); });
      n++;
    });
    if (uso.size) {
      const a = wb.addWorksheet('APUs', HOJA), s = wb.addWorksheet('Insumos', { ...HOJA, views: [{ state: 'frozen', ySplit: 3 }] });
      s.columns = [{ width: 14 }, { width: 60 }, { width: 12 }, { width: 18 }];
      s.getRow(1).values = ['Insumos de la propuesta']; s.getRow(1).font = F({ size: 13, bold: true, color: { argb: AZ } });
      s.getRow(2).values = ['Cambia un precio (números en azul) y se recalculan los APUs y el presupuesto.']; s.getRow(2).font = F({ color: { argb: GRIS } });
      s.getRow(3).values = ['Tipo', 'Insumo', 'Unidad', 'Precio']; encabezar(s.getRow(3)); aDerecha(s.getRow(3), [4]);
      let k = 3;
      PR.ORDEN.forEach((t) => [...uso.values()].filter((x) => x.l.t === t).sort((x, z) => x.l.nombre.localeCompare(z.l.nombre, 'es')).forEach((x) => {
        x.f = ++k;
        const r = s.getRow(k); r.values = [TIPO_TXT[t], x.l.nombre, x.l.unidad, PR.n0(x.l.precio)]; r.font = F();
        r.getCell(4).font = F({ color: { argb: 'FF0000FF' } }); r.getCell(4).numFmt = PR.esPct(x.l) ? 'General' : COP;
      }));
      a.columns = [{ width: 58 }, { width: 12 }, { width: 16 }, { width: 11 }, { width: 13 }, { width: 18 }];
      a.getRow(1).values = ['Análisis de precios unitarios']; a.getRow(1).font = F({ size: 13, bold: true, color: { argb: AZ } });
      p.caps.forEach((q, i) => q.items.forEach((it, j) => {
        const fin = celda[`${i}.${j}`];
        if (!fin) return;
        const z = PR.apu(it.lineas), tipos = tiposDe(it), f = fin - 2 - tipos.length - it.lineas.length, fs = {}; // fs: fila del subtotal de cada tipo
        let g = f + 2; tipos.forEach((t) => { fs[t] = g; g += 1 + it.lineas.filter((l) => l.t === t).length; });
        a.getRow(f).values = [`${i + 1}.${j + 1}  ${it.nombre}`, it.unidad, '', '', '', '']; encabezar(a.getRow(f));
        a.getRow(f + 1).values = ['Insumo', 'Unidad', 'Precio', 'Cantidad', 'Rendimiento', 'Valor']; a.getRow(f + 1).font = F({ bold: true, color: { argb: GRIS } }); aDerecha(a.getRow(f + 1), [3, 4, 5, 6]);
        tipos.forEach((t) => {
          const l = it.lineas.filter((x) => x.t === t);
          let r = a.getRow(fs[t]);
          r.values = [PR.TIPOS[t].t, '', '', '', '', { formula: `SUM(F${fs[t] + 1}:F${fs[t] + l.length})`, result: z[t] }]; r.font = F({ bold: true }); pintar(r, SUAVE); r.getCell(6).numFmt = COP;
          l.forEach((x, w) => {
            const m = fs[t] + 1 + w, pc = PR.esPct(x);
            const formula = pc ? (fs.mo ? `ROUND(F${fs.mo}*C${m}*D${m}/100,0)` : '0') : !PR.porDia(t) ? `ROUND(C${m}*D${m},0)` : `IF(E${m}=0,0,ROUND(C${m}*D${m}/E${m},0))`;
            r = a.getRow(m);
            r.values = [x.nombre, x.unidad, { formula: `Insumos!D${uso.get(clave(x)).f}`, result: PR.n0(x.precio) }, PR.n0(x.cant), !PR.porDia(t) || pc ? '' : PR.n0(x.rend), { formula, result: PR.linea(x, z.mo) }];
            r.font = F(); r.getCell(1).alignment = { wrapText: true }; r.getCell(3).numFmt = pc ? 'General' : COP; r.getCell(6).numFmt = COP; borde(r);
          });
        });
        const r = a.getRow(fin); r.values = ['Costo directo unitario', '', '', '', '', { formula: tipos.map((t) => `F${fs[t]}`).join('+'), result: z.total }]; r.font = F({ bold: true }); r.getCell(6).numFmt = COP; pintar(r, CEL);
      }));
    }
    h.pageSetup.printArea = `A1:F${n}`;
    await bajar(wb, nombreArchivo(p));
  }

  // Hoja "Resumen general": un renglón por capítulo, con el costo directo por
  // grupo y el indirecto (AIU e IVA). Todo sale por fórmula de Presupuesto.
  function resumenGeneral(wb, h, p, c, { logo, grupos, GT, cg, capFila, dir, fa, L, colG }) {
    const cl = p.cliente || {}, conIva = p.ivaSobre !== 'no', C = { argb: 'FF0F1720' };
    const gs = grupos.length > 1 ? grupos : [], ini = 5, jD = ini + gs.length; // jD: columna Total costo directo
    const ind = [['a', 'Administración'], ['i', 'Imprevistos'], ['u', 'Utilidad'], ...(conIva ? [['iva', p.ivaSobre === 'total' ? 'IVA' : 'IVA sobre utilidad']] : [])];
    const jI = jD + ind.length + 1, jT = jI + 1; // total indirecto y total del ítem
    h.columns = Array.from({ length: jT }, (_, k) => ({ width: k === 0 ? 22 : k === 1 ? 50 : k === 2 ? 9 : k === 3 ? 12 : 18 }));
    h.pageSetup = { paperSize: 1, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.25 } };
    h.headerFooter = { oddFooter: '&L&8DISMELEC INGENIEROS SAS&R&8Página &P de &N' };
    // Las celdas unidas comparten un solo borde: se calcula con todo su rango
    const uni = {}, unir = (a, b, c2, d2) => { h.mergeCells(a, b, c2, d2); for (let r = a; r <= c2; r++) for (let k = b; k <= d2; k++) uni[`${r}|${k}`] = [a, b, c2, d2]; };
    const caja = (f1, f2) => {
      const d = { style: 'dashed', color: { argb: 'FF7F93A8' } }, m = { style: 'medium', color: { argb: AZ } };
      for (let r = f1; r <= f2; r++) for (let k = 1; k <= jT; k++) { const [a, b, c2, d2] = uni[`${r}|${k}`] || [r, k, r, k]; h.getCell(r, k).border = { top: a === f1 ? m : d, bottom: c2 === f2 ? m : d, left: b === 1 ? m : d, right: d2 === jT ? m : d }; }
    };
    const pon = (r, k, v, font, al) => { const x = h.getCell(r, k); x.value = v; x.font = F({ color: C, ...font }); x.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true, ...al }; return x; };
    // Encabezado: logo a la izquierda y datos del proyecto
    unir(2, 1, 6, 1);
    unir(2, 2, 2, jT); pon(2, 2, 'PRESUPUESTO GENERAL', { size: 14, bold: true, color: { argb: AZ } });
    const kR = jT - 1, dato = (r, t, v, t2, v2) => {
      pon(r, 2, t, { bold: true, color: { argb: AZ } }, { horizontal: 'left', indent: 1 });
      if (kR - 1 > 3) unir(r, 3, r, kR - 1);
      pon(r, 3, v, { size: 11 }, { horizontal: 'left', indent: 1 });
      pon(r, kR, t2, { bold: true, color: { argb: AZ } }); pon(r, jT, v2);
    };
    dato(3, 'PROYECTO', p.titulo, 'PROPUESTA', p.numero);
    dato(4, 'CLIENTE', cl.nombre || '', 'VERSIÓN', p.version);
    dato(5, 'UBICACIÓN', [cl.direccion, cl.municipio].filter(Boolean).join(', '), 'FECHA', fechaX(p.fecha));
    h.getCell(5, jT).numFmt = 'dd/mm/yyyy';
    dato(6, 'ELABORADO POR', 'DISMELEC INGENIEROS SAS', 'VIGENCIA', PR.n0(p.vigencia) ? `${p.vigencia} días` : '');
    [2, 3, 4, 5, 6].forEach((r) => { h.getRow(r).height = r === 2 ? 24 : 21; for (let k = 1; k <= jT; k++) relleno(h.getCell(r, k), 'FFFFFFFF'); });
    caja(2, 6);
    if (logo) { const q = Math.min(134 / logo.w, 120 / logo.h), an = logo.w * q, al = logo.h * q; h.addImage(wb.addImage({ base64: logo.url, extension: 'png' }), { tl: { nativeCol: 0, nativeColOff: Math.round((159 - an) / 2 * 9525), nativeRow: 1, nativeRowOff: Math.round((144 - al) / 2 * 9525) }, ext: { width: an, height: al } }); }
    // Títulos en tres filas, como el formato de presupuesto general
    const t = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
    [[1, 'ÍTEM'], [2, 'COMPONENTES'], [3, 'UN.'], [4, 'CANTIDAD'], [jT, 'TOTAL ÍTEM']].forEach(([k, v]) => { unir(8, k, 10, k); pon(8, k, v, t); });
    if (gs.length) { unir(8, ini, 8, jD); pon(8, ini, 'COSTO DIRECTO', t); gs.forEach((g, k) => { unir(9, ini + k, 10, ini + k); pon(9, ini + k, GT[g].toUpperCase(), t); }); unir(9, jD, 10, jD); pon(9, jD, 'TOTAL COSTO DIRECTO', t); }
    else { unir(8, jD, 10, jD); pon(8, jD, 'COSTO DIRECTO', t); }
    unir(8, jD + 1, 8, jI); pon(8, jD + 1, 'COSTO INDIRECTO', t);
    ind.forEach(([k, v], i) => { pon(9, jD + 1 + i, v, t); const x = pon(10, jD + 1 + i, { formula: `Presupuesto!E${fa[k]}`, result: PR.n0(p[k]) / 100 }, t); x.numFmt = '0.0%'; });
    unir(9, jI, 10, jI); pon(9, jI, 'TOTAL COSTO INDIRECTO', t);
    [8, 9, 10].forEach((r) => { h.getRow(r).height = r === 9 ? 27 : 18; for (let k = 1; k <= jT; k++) relleno(h.getCell(r, k), r === 8 ? AZ : 'FF2E6DA4'); });
    [1, 2, 3, 4, jT].forEach((k) => relleno(h.getCell(8, k), AZ));
    const num = (r, k, formula, result, font) => { pon(r, k, { formula, result }, font).numFmt = COP; };
    p.caps.forEach((q, i) => {
      const r = 11 + i, d = c.caps[i].sub, par = {};
      pon(r, 1, i + 1, { bold: true }); pon(r, 2, q.nombre, {}, { horizontal: 'left' }); pon(r, 3, 'GL'); pon(r, 4, 1);
      gs.forEach((g, k) => num(r, ini + k, `Presupuesto!${L(colG(g))}${capFila[i]}`, cg[i][g]));
      num(r, jD, gs.length ? `SUM(${L(ini)}${r}:${L(jD - 1)}${r})` : `Presupuesto!F${capFila[i]}`, d, { bold: true });
      ind.forEach(([k], w) => {
        const col = jD + 1 + w;
        par[k] = k === 'iva' ? (p.ivaSobre === 'total' ? d + par.a + par.i + par.u : par.u) * PR.n0(p.iva) / 100 : d * PR.n0(p[k]) / 100;
        num(r, col, k === 'iva' ? `${p.ivaSobre === 'total' ? `SUM(${L(jD)}${r}:${L(col - 1)}${r})` : `${L(col - 1)}${r}`}*${L(col)}$10` : `$${L(jD)}${r}*${L(col)}$10`, par[k]);
      });
      const s = Object.values(par).reduce((x, z) => x + z, 0);
      num(r, jI, `SUM(${L(jD + 1)}${r}:${L(jI - 1)}${r})`, s); num(r, jT, `${L(jD)}${r}+${L(jI)}${r}`, d + s, { bold: true });
      h.getRow(r).height = q.nombre.length > 48 ? 32 : 21;
      if (i % 2) for (let k = 1; k <= jT; k++) relleno(h.getCell(r, k), 'FFF4F8FC');
    });
    // El total toma los valores ya redondeados de Presupuesto: da exactamente
    // lo mismo que la propuesta
    const f = 11 + p.caps.length, b = { bold: true, size: 11 }, S = (k) => `SUM(${L(k)}11:${L(k)}${f - 1})`;
    unir(f, 1, f, 4); pon(f, 1, 'TOTAL', b);
    gs.forEach((g, k) => num(f, ini + k, S(ini + k), p.caps.reduce((s, _, i) => s + cg[i][g], 0), b));
    num(f, jD, S(jD), c.directo, b);
    ind.forEach(([k], w) => num(f, jD + 1 + w, `Presupuesto!F${fa[k]}`, c[k], b));
    num(f, jI, `SUM(${L(jD + 1)}${f}:${L(jI - 1)}${f})`, c.total - c.directo, b); num(f, jT, `Presupuesto!F${fa.tot}`, c.total, b);
    h.getRow(f).height = 25; for (let k = 1; k <= jT; k++) relleno(h.getCell(f, k), CEL);
    caja(8, f);
    h.views = [{ showGridLines: false, state: 'frozen', ySplit: 10, xSplit: 2 }];
    h.pageSetup.printArea = `A1:${L(jT)}${f}`;
  }

  return { plantilla, leer, pdf, excel };
})();
