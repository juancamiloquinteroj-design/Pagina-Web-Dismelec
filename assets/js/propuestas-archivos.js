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
  const COLS = (t) => (t === 'mo' ? [['Código', 13], ['Cargo', 50], ['Factor salarial (× SMMLV)', 18], [PR.TIPOS.mo.precio, 22, COP]]
    : t === 'mat' ? [['Código', 13], ['Descripción', 62], ['Unidad', 11], [PR.TIPOS.mat.precio, 20, COP], ['Proveedor', 28], ['Fecha del precio', 16, 'dd/mm/yyyy']]
      : [['Código', 13], ['Descripción', 62], ['Unidad', 11], ...(PR.conDesgaste(t) ? [['Precio de compra', 20, COP], ['Vida útil (meses)', 18]] : []), ['Valor mes', 20, COP], ['Valor día', 20, COP]]);
  const esDia = (u) => PR.porMes({ unidad: u });
  const COLS_APU = [['Código APU', 13], ['Nombre del APU', 52], ['Unidad del APU', 12], ['Grupo', 18], ['Tipo', 13], ['Código del insumo', 14], ['Insumo', 48], ['Cantidad', 11], ['Rendimiento por día', 14], ['Dedicación % (personal)', 14]];
  async function plantilla(ins, apus, per) {
    const dias = PR.n0(per.dias) || 21;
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
      ['Personal', 'Escribe el factor salarial (cuántos salarios mínimos gana) y el valor día se calcula al cargar con los porcentajes del panel. Si dejas el factor vacío, escribe el valor día con prestaciones.'],
      ['Equipos', `Escribe el precio de compra y la vida útil (cada cuántos meses se cambia): valor mes = compra ÷ meses. Si ya tienes el valor mes o el valor día (mes ÷ ${dias}), deja vacíos esos dos y escríbelo directo; si escribes mes y día, manda el mes. Para la herramienta menor escribe %MO en Unidad y el porcentaje en Valor día (5 = 5 % de la mano de obra).`],
      ['EPP y dotación', 'Lo mismo: precio de compra y vida útil, o el valor mes directo. Ejemplo: botas de $ 180.000 que se cambian cada 3 meses = $ 60.000 al mes por persona.'],
      ['Transporte', 'Valor mes o valor día. Si se paga por viaje, escribe viaje en Unidad y el precio en Valor día. Los viáticos también van aquí.'],
      ['Fecha del precio', 'Si la dejas vacía y el precio cambió, queda la fecha de hoy.'],
      ['Rendimiento por día', 'Solo en APUs, para personal, equipos, EPP y transporte: cuántas unidades del APU se hacen en un día. Es uno por actividad: basta escribirlo en la primera fila que lo use. En materiales se deja vacío.'],
      ['Dedicación %', 'Solo en APUs, para personal: qué parte de su tiempo le dedica la persona a la actividad (100 = todo, 6,25 = un dieciseisavo). Vacío es 100. Valor = valor día x personas x dedicación / rendimiento.'],
      ['Lo que no está en el Excel', 'No se borra. Solo se actualiza o se agrega lo que venga en el archivo.'],
    ]);
    sec('Ejemplo de filas (no se cargan)', [
      ['Materiales', 'M-001  |  Cable de cobre THHN N.º 12 AWG  |  m  |  3.200  |  Proveedor  |  15/01/2026'],
      ['Personal', 'MO-001  |  Técnico electricista  |  2  |  (se calcula)'],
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
      const h = tabla(PR.TIPOS[k].hoja, COLS(k), ins[k].map((x, i) => (k === 'mat' ? [x.cod, x.nombre, x.unidad, x.precio, x.prov, fechaX(x.fecha)]
        : k === 'mo' ? [x.cod, x.nombre, x.sal || null, x.precio]
          : [x.cod, x.nombre, x.unidad, ...(PR.conDesgaste(k) ? [PR.n0(x.compra) || null, PR.n0(x.vida) || null] : []), ...(esDia(x.unidad) ? [PR.porVida(x, dias) != null ? { formula: `D${i + 2}/E${i + 2}`, result: x.compra / x.vida } : PR.peso(x.precio * dias), Math.abs(PR.peso(x.precio * dias) / dias - x.precio) < 0.03 ? { formula: `ROUND(${PR.conDesgaste(k) ? 'F' : 'D'}${i + 2}/${dias},2)`, result: PR.cent(PR.peso(x.precio * dias) / dias) } : x.precio] : [null, x.precio])])));
      if (k === 'eq') ins.eq.forEach((x, i) => { if (PR.esPct({ ...x, t: 'eq' })) h.getCell(i + 2, 7).numFmt = 'General'; });
    });
    const de = {}; PR.ORDEN.forEach((k) => ins[k].forEach((x) => { de[x.id] = x; }));
    const h = tabla('APUs', COLS_APU, apus.flatMap((a) => a.lineas.map((l) => [a.codigo, a.nombre, a.unidad, a.grupo, TIPO_TXT[l.t], (de[l.id] || {}).cod, (de[l.id] || {}).nombre, l.cant, PR.porDia(l.t) ? l.rend : null, l.t === 'mo' ? PR.dedicacion(l) : null])));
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
  const CAMPOS_P = { fecha: /fecha/, sal: /factor|smmlv/, mes: /\bmes\b|mensual/, ...CAMPOS }; // los más específicos, antes que "precio"
  const CAMPOS_V = { compra: /compra|adquisicion/, vida: /vida|duracion|\bdura\b/, ...CAMPOS_P }; // equipos y EPP
  const CAMPOS_APU = { acod: /^codigo (del )?apu|^apu$/, anom: /^nombre|^actividad/, auni: /^unidad/, grupo: /^grupo|^capitulo/, tipo: /^tipo/, cod: /^codigo (del )?insumo/, nombre: /^insumo|^descripcion/, cant: /^cantidad/, rend: /^rend/, ded: /^dedicacion/ };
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
  async function leer(archivo, ins, apus, per) {
    if (/\.xls$/i.test(archivo.name)) throw new Error('Ese archivo es del Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx.');
    if (archivo.size > 25e6) throw new Error('El archivo pesa más de 25 MB.');
    const wb = await libro();
    try { await wb.xlsx.load(await archivo.arrayBuffer()); } catch (e) { throw new Error('No se pudo abrir el archivo. Debe ser un Excel .xlsx sin contraseña.'); }
    const plan = { ins: { mat: [], mo: [], eq: [], epp: [], tra: [] }, apus: [], errores: [], notas: [], iguales: 0, apusIguales: 0 };
    const hojas = wb.worksheets.filter((h) => h.rowCount).map((h) => { const t = tipoDe(h.name, HOJAS), q = PR.conDesgaste(t) ? CAMPOS_V : CAMPOS_P; return { h, t, p: titulos(h, q, ['nombre', 'precio']) || titulos(h, q, ['nombre', 'mes']) || (q === CAMPOS_V && titulos(h, q, ['nombre', 'compra'])) }; });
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
        const cod = texto(v('cod')).slice(0, 40), nombre = texto(v('nombre')).slice(0, 300);
        let crudo = v('precio');
        if (!cod && !nombre) continue;
        const mal = (m) => plan.errores.push(`${h.name}, fila ${i}${nombre ? ` (${nombre.slice(0, 50)})` : ''}: ${m}`);
        // Con código nuevo, el mismo nombre solo enlaza si no salió ya en el archivo
        const otro = nombre && porNom.get(PR.norma(nombre)), ex = (cod && porCod.get(PR.norma(cod))) || (otro && !(cod && vistos.has(otro.id)) ? otro : null);
        const unidad = texto(v('unidad')).slice(0, 20) || (ex && ex.unidad) || PR.TIPOS[t].und;
        // Equipos y EPP: precio de compra y vida útil mandan sobre el valor mes
        const uso = PR.conDesgaste(t) ? { compra: PR.numero(v('compra')) || '', vida: PR.numero(v('vida'), true) || '' } : {}, dv = PR.porVida({ ...uso, unidad }, per.dias);
        if (uso.compra > 0 && !(uso.vida > 0) && esDia(unidad)) { mal('falta la vida útil en meses (cada cuánto se cambia).'); continue; }
        // Personal: el factor manda sobre el valor día
        let sal = ex ? ex.sal || '' : '';
        if (dv != null) crudo = dv;
        else if (t === 'mo' && c.sal) {
          const x = PR.numero(v('sal'), true);
          if (x > 0) { sal = Math.abs(x - PR.n0(sal)) < 5e-5 ? sal : x; crudo = PR.cargo(sal, per).dia; } else if (crudo !== '') sal = '';
        } else if (t !== 'mat' && t !== 'mo' && c.mes && PR.numero(v('mes')) > 0) {
          // El valor mes manda, salvo que en el archivo solo se haya cambiado el día
          const mes = PR.numero(v('mes')), dias = PR.n0(per.dias) || 21, vacio = crudo === '' || PR.numero(crudo) === 0;
          if (esDia(unidad) && (vacio || !ex || Math.abs(mes - ex.precio * dias) > 1)) crudo = PR.delMes(mes, dias);
          else if (esDia(unidad) && Math.abs(PR.numero(crudo) - ex.precio) < 0.03) crudo = ex.precio;
          else if (vacio) crudo = mes;
        }
        const precio = crudo === '' && ex ? ex.precio : PR.numero(crudo);
        if (!nombre && !ex) { mal('falta la descripción.'); continue; }
        if (precio == null ? crudo !== '' : precio < 0) { mal('el precio no es un número válido.'); continue; }
        if (!precio && !ex) { mal('falta el precio.'); continue; }
        if (ex && vistos.has(ex.id)) { mal('está repetido en el archivo; se usó la primera fila.'); continue; }
        const nv = ex ? { ...ex } : { id: uid(), cod: cod || PR.siguiente(PR.TIPOS[t].pre, L.map((x) => x.cod)), prov: '', fecha: '', ant: 0 };
        if (nombre) nv.nombre = nombre;
        nv.unidad = unidad; nv.sal = sal;
        nv.prov = texto(v('prov')).slice(0, 120) || nv.prov;
        nv.precio = t === 'mat' || t === 'mo' ? Math.round(precio * 100) / 100 : Math.round(precio * 1e4) / 1e4;
        if (ex && t !== 'mat' && t !== 'mo' && Math.abs(nv.precio - ex.precio) < 0.01) nv.precio = ex.precio; // solo redondeo
        if (dv != null) Object.assign(nv, uso);
        else if (PR.conDesgaste(t) && (!ex || nv.precio !== ex.precio)) { nv.compra = ''; nv.vida = ''; } // precio escrito a mano
        const cambia = !!ex && nv.precio !== ex.precio, fecha = aIso(v('fecha'));
        // la plantilla sale con la fecha vieja: si el precio cambió y la fecha no, es de hoy
        nv.fecha = cambia && (!fecha || fecha === ex.fecha) ? hoy : fecha || nv.fecha || hoy;
        if (cambia) nv.ant = ex.precio;
        vistos.add(nv.id);
        if (!ex) { L.push(nv); porCod.set(PR.norma(nv.cod), nv); porNom.set(PR.norma(nv.nombre), nv); plan.ins[t].push({ nuevo: true, x: { ...nv } }); continue; }
        if (['nombre', 'unidad', 'prov', 'precio', 'fecha', 'sal', 'compra', 'vida'].every((k) => (nv[k] || '') === (ex[k] || ''))) { plan.iguales++; continue; }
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
        if (ult && PR.numero(v('rend'), true) > 0) ult.rend = PR.numero(v('rend'), true);
        if (!icod && !inom) continue;
        const mal = (m) => { plan.errores.push(`${ha.h.name}, fila ${i}: ${m}`); if (ult) ult.mal = true; };
        if (!ult) { mal('falta el nombre del APU.'); continue; }
        const busca = (t) => (icod && queda[t].find((x) => PR.norma(x.cod) === PR.norma(icod))) || (inom && queda[t].find((x) => PR.norma(x.nombre) === PR.norma(inom)));
        const t = tipoDe(texto(v('tipo')), HOJAS) || PR.ORDEN.find(busca), x = t && t !== 'apu' && busca(t);
        if (!x) { mal(`«${inom || icod}» no está en la lista${PR.TIPOS[t] ? ` de ${PR.TIPOS[t].hoja}` : ' de insumos'}.`); continue; }
        const cant = PR.numero(v('cant'), true), rend = PR.numero(v('rend'), true) || PR.rendimiento(ult.lineas.slice(-1)) || ult.rend;
        // 6,25 o una celda con formato de porcentaje (0,0625)
        const cd = c.ded && f.getCell(c.ded), nd = cd ? PR.numero(valor(cd), true) : null, ded = nd > 0 ? (/%/.test(cd.numFmt || '') && typeof valor(cd) === 'number' ? Math.round(nd * 1e8) / 1e6 : nd) : 100;
        if (!(cant > 0)) { mal(`falta la cantidad de «${x.nombre}».`); continue; }
        if (PR.porDia(t) && !PR.esPct({ ...x, t }) && !(rend > 0)) { mal(`falta el rendimiento de «${x.nombre}».`); continue; }
        ult.lineas.push({ t, id: x.id, cant, rend: PR.porDia(t) ? rend || 1 : 1, ...(t === 'mo' ? { ded } : {}) });
      }
      const cods = apus.map((a) => a.codigo);
      const firma = (a) => JSON.stringify([a.nombre, a.unidad, a.grupo, a.lineas.map((l) => [l.t, l.id, l.cant, l.rend, PR.dedicacion(l)].join('|')).sort()]);
      grupos.forEach((g) => {
        if (g.mal || !g.lineas.length || !g.nombre) { plan.errores.push(`APU «${g.nombre || g.codigo}»: no se carga hasta corregir sus filas.`); return; }
        const ex = apus.find((a) => g.codigo && PR.norma(a.codigo) === PR.norma(g.codigo)) || apus.find((a) => !g.codigo && PR.norma(a.nombre) === PR.norma(g.nombre));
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
  // Subcapítulos con actividades, y cuánto suman (z: el capítulo ya calculado)
  const subsDe = (q, i) => PR.esquema(q, i).subs.filter((s) => s.items.length);
  const sumaSub = (s, z) => s.items.reduce((a, x) => a + z.items[x.j].v, 0);
  const sumaSueltas = (q, i, z) => PR.esquema(q, i).sueltos.reduce((a, x) => a + z.items[x.j].v, 0);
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
    const liso = { fontStyle: 'normal', fillColor: [255, 255, 255], textColor: TEXTO };
    const filaItem = (q, z, { j, n }) => { const it = q.items[j]; return [n, it.nombre, it.unidad, PR.verCant(it.cant), PY.plata(z.items[j].u), PY.plata(z.items[j].v)]; };
    const presupuesto = () => {
      parrafo('Valores en pesos colombianos (COP).');
      if (op.detalle === 'caps') {
        tabla({ head: [['Ítem', 'Descripción', { content: 'Valor', styles: der }]], body: p.caps.flatMap((q, i) => { const e = subsDe(q, i), b = e.length ? { fontStyle: 'bold' } : {}; return [[{ content: i + 1, styles: b }, { content: q.nombre, styles: b }, { content: PY.plata(c.caps[i].sub), styles: { ...der, ...b } }], ...e.map((s) => [s.n, s.nombre, PY.plata(sumaSub(s, c.caps[i]))]), ...(e.length && sumaSueltas(q, i, c.caps[i]) ? [['', 'Otras actividades', PY.plata(sumaSueltas(q, i, c.caps[i]))]] : [])]; }), columnStyles: { 0: { cellWidth: 14 }, 2: { ...der, cellWidth: 38 } }, alternateRowStyles: { fillColor: [244, 248, 252] } });
      } else {
        tabla({ head: [['Ítem', 'Descripción', 'Und', { content: 'Cant.', styles: der }, { content: 'Valor unitario', styles: der }, { content: 'Valor total', styles: der }]],
          body: p.caps.flatMap((q, i) => [[{ content: i + 1, styles: fuerte }, { content: q.nombre, colSpan: 4, styles: { ...fuerte, halign: 'left' } }, { content: PY.plata(c.caps[i].sub), styles: { ...fuerte, ...der } }],
            ...PR.esquema(q, i).sueltos.map((x) => filaItem(q, c.caps[i], x)),
            ...subsDe(q, i).flatMap((s) => [[{ content: s.n, styles: grupo }, { content: s.nombre, colSpan: 4, styles: { ...grupo, halign: 'left' } }, { content: PY.plata(sumaSub(s, c.caps[i])), styles: { ...grupo, ...der } }], ...s.items.map((x) => filaItem(q, c.caps[i], x))])]),
          columnStyles: { 0: { cellWidth: 12 }, 2: { cellWidth: 15 }, 3: { ...der, cellWidth: 17 }, 4: { ...der, cellWidth: 27 }, 5: { ...der, cellWidth: 29 } } });
      }
      const filas = [...aiuDe(p, c).map(([a, k, v]) => [`${a} ${pctTxt(k)}`, PY.plata(v)]), ...(c.desc ? [[`Descuento comercial ${pctTxt(p.desc)}`, `-${PY.plata(c.desc)}`]] : []), ...(p.ivaSobre === 'no' ? [] : [[ivaTxt(p), PY.plata(c.iva)]])];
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
    const anexo = op.apus ? p.caps.flatMap((q, i) => q.items.map((it, j) => ({ it, n: PR.numeros(q, i)[j], cap: q.nombre }))).filter((x) => tieneApu(x.it)) : [];
    let conMembrete = 0; // 0: todas las páginas
    const nombres = secs.map(([t], i) => `${i + 1}. ${t}`);
    if (anexo.length) nombres.push('Anexo. Análisis de precios unitarios');
    doc.addPage();
    // Con el anexo la propuesta es larga: lleva tabla de contenido en su propia hoja
    const ind = anexo.length ? indice(nombres) : null;
    if (ind) doc.addPage();
    secs.forEach(([, pinta], i) => { if (i) cabe(26); if (ind) ind.filas[i].pag = doc.getNumberOfPages(); y = titulo(nombres[i], y); pinta(); });
    if (anexo.length) {
      conMembrete = doc.getNumberOfPages(); ind.filas[secs.length].pag = conMembrete + 1;
      const gr = (p.extra || {}).grupo || {}, logo = await B.imagen('assets/img/logo-dismelec.png');
      anexo.forEach(({ it, n, cap }) => { doc.addPage(); dibujarApu(doc, logo, { n, it, tipo: gr[it.apu] || cap }, p, { codigo: p.numero, nombre: p.titulo }, p.extra); });
      pieApus(doc, conMembrete + 1, `Propuesta ${p.numero}`);
    }
    if (ind) ind.llenar();
    cerrar(`Propuesta ${p.numero}`, p.titulo, conMembrete);
    PY.bajar(doc.output('blob'), `${PY.archivo(nombreArchivo(p))}.pdf`);
  }

  // ------------------------------------------------------------ PDF resumido
  // Una hoja: encabezado, alcance, oferta económica y condiciones. Si no cabe,
  // se compacta un poco; si aún así no cabe, sigue en otra hoja.
  // Filas [número, concepto, valor, nivel]: capítulo, subcapítulo, actividad y,
  // al final, el costo directo con administración, imprevistos y utilidad.
  function conceptos(p, c) {
    const op = p.descarga || {}, l = [];
    if (p.simple) { // renglones escritos a mano; los que quedaron vacíos no salen
      p.caps.forEach((q, i) => q.items.forEach((it, j) => { const z = c.caps[i].items[j], n = String(it.nombre || '').trim(); if (n || z.v) l.push([l.length + 1, n || 'Sin descripción', z.v, 'it', it, z.u]); }));
    } else if (op.detalle === 'grupos') {
      const s = {}; let otros = 0;
      p.caps.forEach((q, i) => q.items.forEach((it, j) => {
        const v = c.caps[i].items[j].v;
        if (!tieneApu(it)) { otros += v; return; }
        const a = PR.apu(it.lineas), ts = PR.ORDEN.filter((t) => a[t]);
        let queda = v; // el último grupo se lleva el redondeo
        ts.forEach((t, k) => { const x = k === ts.length - 1 ? queda : PR.peso(a[t] * PR.n0(it.cant)); queda -= x; s[t] = (s[t] || 0) + x; });
      }));
      PR.ORDEN.forEach((t) => { if (s[t]) l.push([l.length + 1, PR.TIPOS[t].t, s[t], 'it']); });
      if (otros) l.push([l.length + 1, 'Otros servicios', otros, 'it']);
    } else {
      // Solo capítulos y subcapítulos, nunca los APUs. Lo que no está en un
      // subcapítulo se junta en una fila para que la suma cuadre.
      p.caps.forEach((q, i) => {
        if (!q.items.length) return;
        const z = c.caps[i], subs = subsDe(q, i), otras = subs.length ? sumaSueltas(q, i, z) : 0;
        l.push([i + 1, String(q.nombre || '').trim() || `Capítulo ${i + 1}`, z.sub, 'cap']);
        subs.forEach((s) => l.push([s.n, String(s.nombre || '').trim(), sumaSub(s, z), 'sub']));
        if (otras) l.push(['', 'Otras actividades', otras, 'sub']);
      });
    }
    const aiu = aiuDe(p, c);
    if (aiu.length) l.push(['', 'Costo directo', c.directo, 'tot'], ...aiu.map(([a, k, v]) => ['', `${a} (${pctTxt(k)})`, v, 'aiu']));
    return l;
  }
  async function resumen(p) {
    const logo = await B.imagen('assets/img/logo-dismelec.png');
    let doc = await hojaResumen(p, logo, 1);
    for (const k of [0.93, 0.86]) { if (doc.getNumberOfPages() === 1) break; const d = await hojaResumen(p, logo, k); if (d.getNumberOfPages() === 1) doc = d; }
    PY.bajar(doc.output('blob'), `${PY.archivo(`${p.numero} v${p.version} resumida ${p.titulo}`)}.pdf`);
  }
  async function hojaResumen(p, logo, z) { // z: escala de letra y espacios
    const { doc, W, H, letra } = await B.documento();
    const AZUL = [10, 116, 187], NEGRO = [15, 23, 32], TINTA = [22, 42, 66], TEXTO = [62, 74, 88], GRIS = [104, 118, 134], CLARO = [239, 245, 250], RAYA = [216, 224, 232];
    const M = 15, AN = W - 2 * M, ABA = 17, c = PR.propuesta(p), cl = p.cliente || {}, tx = p.textos || {}, em = p.empresa || {};
    const der = { align: 'right' }, e = (n) => n * z;
    const franja = () => { doc.setFillColor(...NEGRO).rect(0, 0, W, 3.4, 'F'); doc.setFillColor(...AZUL).rect(0, 3.4, W, 0.9, 'F'); doc.triangle(W - 74, 0, W - 67, 0, W - 74, 3.4, 'F'); doc.rect(0, 0, W - 74, 3.4, 'F'); };
    const cabe = (h) => { if (y + h > H - ABA) { doc.addPage(); franja(); y = 13; } };
    franja();

    // Encabezado: logo, título y número en la misma franja
    let y = 8.5, xt = M;
    if (logo) { const h = 12, w = h * logo.w / logo.h; doc.addImage(logo.url, 'PNG', M, y, w, h, 'logo', 'FAST'); xt = M + w + 6; doc.setDrawColor(...RAYA).setLineWidth(0.3).line(xt - 3, y + 0.5, xt - 3, y + 11.5); }
    letra('bold', 8.5, AZUL).text('PROPUESTA COMERCIAL', W - M, y + 3, der);
    letra('bold', 8.5, TINTA).text(String(p.numero), W - M, y + 7, der);
    letra('normal', 8, GRIS).text([PY.fLarga(p.fecha), em.nit && `NIT ${em.nit}`].filter(Boolean).join('  |  '), W - M, y + 11, der);
    const at = W - M - 50 - xt;
    let tam = 14, t;
    do { letra('bold', tam, TINTA); t = doc.splitTextToSize(p.titulo, at); } while (t.length > 2 && (tam -= 0.5) > 8);
    const sub = p.subtitulo ? letra('normal', 8.5, GRIS).splitTextToSize(p.subtitulo, at)[0] : '', it = tam * 0.4, alto = t.length * it + (sub ? 4 : 0);
    letra('bold', tam, TINTA);
    let yt = y + Math.max(0, (12 - alto) / 2) + it * 0.8;
    t.forEach((q) => { doc.text(q, xt, yt); yt += it; });
    if (sub) { letra('normal', 8.5, GRIS).text(sub, xt, yt); yt += 4; }
    y = Math.max(y + 12, yt - it * 0.8) + 3;

    // Datos del cliente: una sola franja delgada
    const datos = [['CLIENTE', cl.nombre], ['UBICACIÓN', [cl.direccion, cl.municipio].filter(Boolean).join(', ')], ['EJECUCIÓN', [p.ejecucion, p.equipo].filter(Boolean).join(' · ')], ['VIGENCIA', PR.n0(p.vigencia) ? `${p.vigencia} días` : '']].filter(([, v]) => v);
    if (datos.length) {
      const util = AN - 9, sep = 7, medir = () => datos.map(([r, v]) => Math.max(letra('bold', 9, TINTA).getTextWidth(v), letra('bold', 6.5, GRIS).getTextWidth(r)));
      const anchos = medir(), libre = util - sep * (datos.length - 1), total = anchos.reduce((q, v) => q + v, 0);
      // Si no caben, los largos ceden espacio y se parten en dos líneas
      if (total > libre) { const tope = libre / datos.length, cortos = anchos.filter((v) => v <= tope), resto = (libre - cortos.reduce((q, v) => q + v, 0)) / (datos.length - cortos.length); anchos.forEach((v, i) => { if (v > tope) anchos[i] = resto; }); }
      const l = datos.map(([, v], i) => letra('bold', 9, TINTA).splitTextToSize(v, anchos[i] + 0.2).slice(0, 2)), h = Math.max(...l.map((q) => q.length)) > 1 ? 13.2 : 9.6;
      doc.setFillColor(...CLARO).rect(M, y, AN, h, 'F'); doc.setFillColor(...AZUL).rect(M, y, 1, h, 'F');
      const hueco = datos.length > 1 && total <= libre ? (util - total) / (datos.length - 1) : sep;
      let x = M + 5;
      datos.forEach(([r], i) => {
        const fin = i && i === datos.length - 1 && total <= libre, xx = fin ? W - M - 4 : x, al = fin ? der : {};
        letra('bold', 6.5, GRIS).text(r, xx, y + 3.6, al);
        letra('bold', 9, TINTA).text(l[i], xx, y + 7.5, { ...al, lineHeightFactor: 1.15 });
        x += anchos[i] + hueco;
      });
      y += h + e(5.5);
    } else y += 2;

    let ns = 0;
    const seccion = (s) => { cabe(14); letra('bold', 9.8 * z, AZUL).text(String(++ns).padStart(2, '0'), M, y); letra('bold', 9.8 * z, TINTA).text(s, M + 7, y); y += e(4.9); };
    const TP = 8.3 * z, IL = e(3.65);
    const parrafo = (s, rot) => {
      letra('bold', TP, TINTA); const sangra = rot ? doc.getTextWidth(`${rot}: `) : 0;
      letra('normal', TP, TEXTO);
      // La primera línea empieza después del rótulo en negrilla
      const pal = s.split(' '); let prim = '';
      while (pal.length && doc.getTextWidth(`${prim} ${pal[0]}`.trim()) <= AN - sangra) prim = `${prim} ${pal.shift()}`.trim();
      const l = [prim, ...(pal.length ? doc.splitTextToSize(pal.join(' '), AN) : [])];
      l.forEach((q, i) => { cabe(IL); if (!i && rot) letra('bold', TP, TINTA).text(`${rot}:`, M, y); letra('normal', TP, TEXTO).text(q, M + (i ? 0 : sangra), y); y += IL; });
      y += e(1.2);
    };
    const juntar = (k) => String(tx[k] || '').split('\n').map((s) => s.replace(/^[-•*]\s*/, '').trim()).filter(Boolean).map((s, i, a) => (i < a.length - 1 && !/[.;:,]$/.test(s) ? `${s}.` : s)).join(' ');
    if (juntar('alcance')) { seccion('Alcance técnico'); parrafo(juntar('alcance')); y += e(3.4); }

    seccion('Oferta económica'); y -= e(2.2);
    const filas = conceptos(p, c), tabla = filas.filter((q) => !/^(tot|aiu)$/.test(q[3])), suma = filas.filter((q) => /^(tot|aiu)$/.test(q[3]));
    const cel = { top: e(1.05), bottom: e(1.05), left: 3, right: 3.5 }, num = { ...cel, left: 3.5 };
    const est = { cap: { fontStyle: 'bold', textColor: TINTA, fillColor: [222, 235, 246] }, sub: {}, it: {} };
    // En la propuesta sencilla, cantidad y valor unitario solo si alguna cantidad no es 1
    const conCant = p.simple && tabla.some((x) => PR.n0(x[4].cant) !== 1), dr = { halign: 'right' };
    doc.autoTable({ startY: y, margin: { left: M, right: M, top: 11, bottom: ABA }, theme: 'plain', rowPageBreak: 'avoid', head: [[{ content: 'Ítem', styles: { cellPadding: num } }, 'Concepto', ...(conCant ? [{ content: 'Cantidad', styles: dr }, { content: 'Vr. unitario', styles: dr }] : []), { content: 'Valor (COP)', styles: { halign: 'right' } }]],
      body: tabla.map(([n, q, v, k, it, u]) => [{ content: n, styles: { ...est[k], cellPadding: num } }, { content: q, styles: { ...est[k], cellPadding: k === 'sub' ? { ...cel, left: 5.5 } : cel } }, ...(conCant ? [{ content: `${PR.verCant(it.cant)} ${it.unidad || ''}`.trim(), styles: dr }, { content: PY.plata(u), styles: dr }] : []), { content: PY.plata(v), styles: est[k] }]),
      styles: { font: 'helvetica', fontSize: 8.4 * z, cellPadding: cel, textColor: TEXTO, valign: 'middle', lineColor: RAYA, lineWidth: { bottom: 0.15 } }, headStyles: { fillColor: NEGRO, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8 * z },
      columnStyles: { 0: { cellWidth: 13 }, ...(conCant ? { 2: { cellWidth: 24 }, 3: { cellWidth: 30 } } : {}), [conCant ? 4 : 2]: { halign: 'right', textColor: TINTA, cellWidth: 36 } }, didDrawPage: (d) => { if (d.pageNumber > 1) franja(); } });
    y = doc.lastAutoTable.finalY + e(2.5);

    // Abajo: cómo se llega al total y, cerrando, el valor en una franja a todo el ancho
    const conIva = p.ivaSobre !== 'no', cuentas = suma.map(([, q, v, k]) => [q, v, k === 'tot']);
    if (c.desc) cuentas.push(['Subtotal antes de descuento', c.antes, true], [`Descuento comercial (${pctTxt(p.desc)})`, -c.desc, false], ['Subtotal con descuento', c.base, true]);
    if (conIva) cuentas.push([ivaTxt(p).replace(/^IVA (.+? %)/, 'IVA ($1)'), c.iva, false]);
    if (cuentas.length && !suma.length && !c.desc) cuentas.unshift(['Subtotal', c.directo, true]);
    const IF = e(4.6), pie = suma.length ? e(5) : 0, hp = cuentas.length ? cuentas.length * IF + e(2) + pie : 0; // pie: renglón pequeño con directos + indirectos
    const son = PR.letras(c.total), tv = PY.plata(c.total), av = letra('bold', 18, [255, 255, 255]).getTextWidth(tv);
    const ls = son ? letra('normal', 7.6, [226, 240, 250]).splitTextToSize(`Son: ${son}.`, AN - av - 18).slice(0, 2) : [], hc = 10.5 + ls.length * 3.2;
    cabe(hp + hc + 2);
    if (hp) doc.setFillColor(...CLARO).rect(M, y, AN, hp, 'F');
    let yc = y + e(1) + IF * 0.68;
    cuentas.forEach(([q, v, f]) => { letra(f ? 'bold' : 'normal', 8.4 * z, f ? TINTA : TEXTO).text(q, M + 16, yc); doc.text(`${v < 0 ? '-' : ''}${PY.plata(Math.abs(v))}`, W - M - 3.5, yc, der); yc += IF; });
    if (pie) {
      const yl = y + hp - pie;
      doc.setDrawColor(...RAYA).setLineWidth(0.2).line(M + 16, yl, W - M - 3.5, yl);
      letra('normal', 7.2 * z, GRIS).text('Total costos directos + costos indirectos', M + 16, yl + e(3.3)); doc.text(PY.plata(c.antes), W - M - 3.5, yl + e(3.3), der);
    }
    y += hp;
    doc.setFillColor(...AZUL).rect(M, y, AN, hc, 'F'); doc.setFillColor(...NEGRO).rect(M, y, 1.4, hc, 'F');
    const yv = y + 6.6;
    letra('bold', 11, [255, 255, 255]).text('VALOR TOTAL', M + 6, yv); const xv = M + 8.5 + doc.getTextWidth('VALOR TOTAL');
    letra('normal', 7.6, [226, 240, 250]).text(conIva ? 'IVA incluido' : 'Pesos colombianos', xv, yv);
    if (ls.length) doc.text(ls, M + 6, yv + 4.4, { lineHeightFactor: 1.2 });
    letra('bold', 18, [255, 255, 255]).text(tv, W - M - 3.5, y + hc / 2 + 2.25, der);
    y += hc + e(7);

    // Condiciones en dos columnas; las muy largas, a todo el ancho
    const cond = [['incluye', 'Incluye'], ['exclusiones', 'No incluye'], ['plazo', 'Plazo'], ['pago', 'Forma de pago'], ['garantia', 'Garantía'], ['notas', 'Observaciones']].map(([k, r]) => [r, juntar(k)]).filter(([, q]) => q);
    if (PR.n0(p.vigencia)) cond.push(['Validez', `${p.vigencia} días calendario a partir de la fecha de la oferta.`]);
    if (cond.length) {
      seccion('Condiciones comerciales');
      const ac = (AN - 8) / 2; let par = [];
      const soltar = () => {
        if (!par.length) return;
        const h = IL * (1 + Math.max(...par.map((q) => q.l.length)));
        cabe(h);
        par.forEach((q, i) => { const x = M + i * (ac + 8); letra('bold', TP, TINTA).text(q.r, x, y); letra('normal', TP, TEXTO); q.l.forEach((w, k) => doc.text(w, x, y + IL * (k + 1))); });
        y += h + e(2); par = [];
      };
      cond.forEach(([r, q]) => {
        const l = letra('normal', TP, TEXTO).splitTextToSize(q, ac);
        if (l.length > 8) { soltar(); parrafo(q, r); return; }
        par.push({ r, l }); if (par.length === 2) soltar();
      });
      soltar();
    }
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setDrawColor(...RAYA).setLineWidth(0.3).line(M, H - 12, W - M, H - 12);
      letra('bold', 7.5, TINTA).text(`DISMELEC INGENIEROS S.A.S.${em.ciudad ? `  |  ${em.ciudad}` : ''}`, M, H - 8);
      letra('normal', 7.5, GRIS).text(`Propuesta comercial  •  ${i} / ${n}`, W - M, H - 8, der);
    }
    return doc;
  }

  // ------------------------------------------------------------ APUs en Excel
  // Un APU por página: encabezado, secciones A a E (referencia, descripción,
  // cantidad y valores), costos directos, AIU e IVA. Los precios salen de la
  // hoja Insumos. Los equipos, EPP y transporte se muestran por mes.
  const SECC = { mat: 'MATERIAL', mo: 'MANO DE OBRA', eq: 'EQUIPOS Y HERRAMIENTAS', epp: 'EPP Y DOTACIÓN', tra: 'TRANSPORTE Y VIÁTICOS' };
  // En transporte, la unidad «día» es una tarifa diaria: se muestra así y no por mes
  const mensual = (t, y) => PR.porMes(y) && !(t === 'tra' && /^(d[ií]as?|jornal|jornada)$/i.test(String(y.unidad || '').trim()));
  const claveIns = (l) => JSON.stringify([l.t, l.nombre, l.unidad, PR.n0(l.precio)]);
  const conIvaP = (p) => p.ivaSobre !== 'no';
  // Dice en qué hoja y fila quedará todo, antes de escribir: Presupuesto lo necesita
  function planApus(lista, p, proyecto) {
    const uso = new Map(), pos = {}, usados = new Set(['insumos', 'presupuesto', 'resumen general', 'lista de apus']);
    lista.forEach(({ k, n, it }) => {
      // Nombre de la pestaña: sin los signos que Excel no acepta, 31 letras y sin repetir
      const base = ([proyecto && n, it.cod || (!proyecto && it.nombre)].filter(Boolean).join(' ').replace(/[\\/*?:[\]']+/g, ' ').trim() || 'APU').slice(0, 26).trim();
      let hoja = base;
      for (let i = 2; usados.has(hoja.toLowerCase()); i++) hoja = `${base} (${i})`;
      usados.add(hoja.toLowerCase());
      const x = { hoja, ref: `'${hoja}'!`, ini: 1, apu: proyecto ? 5 : 3, t: {} };
      it.lineas.forEach((l) => { if (!uso.has(claveIns(l))) uso.set(claveIns(l), { l }); });
      let g = x.apu + 3;
      PR.ORDEN.forEach((t) => { const n = it.lineas.filter((l) => l.t === t).length; x.t[t] = { ini: g, n, sub: g + 2 + Math.max(1, n) }; g = x.t[t].sub + 2; });
      x.cd = g; x.a = g + 2; x.i = g + 3; x.u = g + 4; x.s = g + 6;
      if (conIvaP(p)) { x.iva = g + 8; x.tot = g + 10; } else x.tot = x.s;
      x.nota = x.tot + 1; pos[k] = x;
    });
    return { uso, pos };
  }
  // ref(k): celda con el porcentaje a, i, u o iva. extra: { sal, cod, grupo, per }
  function hojasApus(wb, logo, lista, { uso, pos }, p, proyecto, ref, extra) {
    const per = { ...PR.PERSONAL, ...((extra && extra.per) || {}) }, sal = (extra && extra.sal) || {}, cod = (extra && extra.cod) || {}, dias = PR.n0(per.dias) || 21, fac = PR.factor(per) / 100;
    const DE_HOJA = '&L&8DISMELEC INGENIEROS SAS&R&8Página &P de &N';
    let a, nf = 3; // a: la hoja del APU que se está escribiendo
    PR.ORDEN.forEach((t) => [...uso.values()].filter((x) => x.l.t === t).sort((x, z) => x.l.nombre.localeCompare(z.l.nombre, 'es')).forEach((x) => { x.f = ++nf; }));
    const hojaInsumos = () => {
    const s = wb.addWorksheet('Insumos', { views: [{ showGridLines: false, state: 'frozen', ySplit: 3 }], pageSetup: { paperSize: 1, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    // ---- Insumos: aquí se cambian los precios
    s.columns = [{ width: 14 }, { width: 60 }, { width: 14 }, { width: 18 }, { width: 14 }];
    s.getRow(1).values = ['Insumos de los APUs', '', 'Días del mes', dias]; s.getRow(1).font = F({ size: 13, bold: true, color: { argb: AZ } });
    s.getCell('C1').font = F({ color: { argb: GRIS } }); s.getCell('D1').font = F({ color: { argb: 'FF0000FF' } });
    s.getRow(2).values = ['Cambia un precio (números en azul) y se recalcula todo. Personal, equipos, EPP y transporte van por día.']; s.getRow(2).font = F({ color: { argb: GRIS } });
    s.getRow(3).values = ['Tipo', 'Insumo', 'Unidad', 'Precio', 'Prestaciones']; encabezar(s.getRow(3)); s.getCell('D3').alignment = { horizontal: 'right', vertical: 'middle' };
    PR.ORDEN.forEach((t) => [...uso.values()].filter((x) => x.l.t === t).forEach((x) => {
      const r = s.getRow(x.f); r.values = [TIPO_TXT[t], x.l.nombre, x.l.unidad, PR.n0(x.l.precio), t === 'mo' ? fac : '']; r.font = F();
      [4, 5].forEach((k) => { r.getCell(k).font = F({ color: { argb: 'FF0000FF' } }); }); r.getCell(4).numFmt = PR.esPct(x.l) ? 'General' : COP; r.getCell(5).numFmt = '0.00%';
    }));
    };
    if (proyecto) hojaInsumos();
    else if (lista.length > 1) listaApus(wb, lista, pos, p);
    // ---- APUs: una hoja cada uno, que se imprime completa en una página
    const L = (k) => String.fromCharCode(64 + k), raya = { style: 'thin', color: { argb: 'FF44546A' } }, caja = { top: raya, bottom: raya, left: raya, right: raya };
    const pon = (f, k, v, o = {}) => {
      if (o.hasta) a.mergeCells(f, k, f, o.hasta);
      const x = a.getCell(f, k); x.value = v; x.font = F({ bold: !!o.b, color: { argb: o.blanco ? 'FFFFFFFF' : 'FF0F1720' }, ...(o.size ? { size: o.size } : {}) });
      x.alignment = { vertical: 'middle', horizontal: o.al || 'center', wrapText: true }; if (o.fmt) x.numFmt = o.fmt;
      for (let q = k; q <= (o.hasta || k); q++) { const y = a.getCell(f, q); y.border = caja; if (o.fondo) relleno(y, o.fondo); }
      return x;
    };
    const tit = (f, k, v, hasta) => pon(f, k, v, { b: 1, fondo: CEL, hasta }), barra = (f, v, hasta = 7) => { pon(f, 1, v, { b: 1, blanco: 1, fondo: AZ, hasta }); a.getRow(f).height = 17; };
    const aire = (f) => { a.getRow(f).height = 7; };
    lista.forEach(({ k, n: num, it, tipo }) => {
      const x = pos[k], z = PR.apu(it.lineas), cz = PR.cierre(z.total, p), re = PR.rendimiento(it.lineas), dist = re === '' && PR.conRend(it.lineas).length > 0, cRend = `E$${x.apu + 1}`;
      a = wb.addWorksheet(x.hoja, { views: [{ showGridLines: false }], pageSetup: { paperSize: 1, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, printArea: `A1:${dist ? 'H' : 'G'}${x.nota}`, margins: { left: 0.4, right: 0.4, top: 0.45, bottom: 0.55, header: 0.2, footer: 0.3 } }, headerFooter: { oddFooter: DE_HOJA } });
      a.columns = [16, 50, 11, 12, 14, 18, 19, ...(dist ? [10] : [])].map((width) => ({ width }));
      // encabezado
      a.getRow(x.ini).height = 58; pon(x.ini, 1, ''); pon(x.ini, 2, proyecto ? 'REPORTE APU POR PROYECTO' : 'ANÁLISIS DE PRECIOS UNITARIOS', { b: 1, size: 15, hasta: 7 });
      if (logo) { const an = Math.min(104, 66 * logo.w / logo.h), al = an * logo.h / logo.w, emu = (v) => Math.round(v * 9525); // centrado en la celda de 117 x 77 px
        a.addImage(logo.id, { tl: { nativeCol: 0, nativeColOff: emu((117 - an) / 2), nativeRow: x.ini - 1, nativeRowOff: emu((77 - al) / 2) }, ext: { width: an, height: al } }); }
      aire(x.ini + 1);
      if (proyecto) { tit(x.ini + 2, 1, 'Código Proyecto'); tit(x.ini + 2, 2, 'Nombre Proyecto', 7); pon(x.ini + 3, 1, proyecto.codigo); pon(x.ini + 3, 2, proyecto.nombre, { hasta: 7 }); }
      tit(x.apu, 1, 'Código APU'); tit(x.apu, 2, 'Nombre APU', 3); ['Unidad APU', 'Rendimiento', 'Tipo APU', 'Valor APU'].forEach((v, i) => tit(x.apu, 4 + i, v));
      const nom = [num, it.nombre].filter(Boolean).join('  ');
      pon(x.apu + 1, 1, it.cod || num || ''); pon(x.apu + 1, 2, nom, { al: 'left', hasta: 3 }); pon(x.apu + 1, 4, it.unidad); pon(x.apu + 1, 5, dist ? 'Por fila' : re, { fmt: 'General' }); pon(x.apu + 1, 6, tipo || ''); pon(x.apu + 1, 7, { formula: `G${x.tot}`, result: cz.total }, { b: 1, fmt: COP });
      a.getRow(x.apu + 1).height = 15 * Math.max(1, Math.ceil(nom.length / 58), Math.ceil(String(tipo || '').length / 17)); aire(x.apu + 2);
      // secciones
      PR.ORDEN.forEach((t, i) => {
        const q = x.t[t], l = it.lineas.filter((y) => y.t === t), mo = t === 'mo';
        barra(q.ini, `${L(i + 1)}. ${SECC[t]}`);
        if (mo) ['Referencia', 'Descripción', 'Cantidad', 'Fac. Sal', 'Jornal ($)', 'Prestaciones ($)', 'Vr. Total ($)'].forEach((v, j) => tit(q.ini + 1, j + 1, v));
        else { tit(q.ini + 1, 1, 'Referencia'); tit(q.ini + 1, 2, 'Descripción', 3); ['Unidad', 'Cantidad', t === 'mat' || (l.length && !l.some((y) => mensual(t, y))) ? 'Vr. Unitario ($)' : 'Vr. Mes ($)', 'Vr. Total ($)'].forEach((v, j) => tit(q.ini + 1, 4 + j, v)); }
        if (dist && t !== 'mat') tit(q.ini + 1, 8, 'Rend.');
        if (!l.length) { pon(q.ini + 2, 1, ''); pon(q.ini + 2, 2, '', { hasta: 3 }); [4, 5, 6, 7].forEach((j) => pon(q.ini + 2, j, '')); }
        l.forEach((y, w) => {
          const m = q.ini + 2 + w, pc = PR.esPct(y), pr = PR.n0(y.precio), cel = `Insumos!$D$${uso.get(claveIns(y)).f}`, r = dist ? `H${m}` : cRend, v = PR.linea(y, z.mo), men = t !== 'mat' && !pc && mensual(t, y);
          pon(m, 1, y.cod || cod[y.id] || '');
          if (dist && PR.porDia(t) && !pc) pon(m, 8, PR.n0(y.rend), { fmt: 'General' });
          if (mo) {
            pon(m, 2, y.nombre, { al: 'left' }); pon(m, 3, PR.n0(y.cant) * PR.dedicacion(y) / 100, { fmt: 'General' }); pon(m, 4, sal[y.id] || '', { fmt: 'General' });
            const fp = `Insumos!$E$${uso.get(claveIns(y)).f}`; pon(m, 5, { formula: `${cel}/(1+${fp})`, result: pr / (1 + fac) }, { fmt: COP }); pon(m, 6, { formula: `${cel}-E${m}`, result: pr - pr / (1 + fac) }, { fmt: COP });
            pon(m, 7, { formula: `IF(${r}=0,0,ROUND(C${m}*(E${m}+F${m})/${r},0))`, result: v }, { fmt: COP });
          } else {
            pon(m, 2, y.nombre, { al: 'left', hasta: 3 }); pon(m, 4, pc ? '% M.O.' : y.unidad); pon(m, 5, PR.n0(y.cant), { fmt: 'General' });
            pon(m, 6, !men ? { formula: cel, result: pr } : { formula: `${cel}*Insumos!$D$1`, result: pr * dias }, { fmt: pc ? 'General" %"' : COP });
            pon(m, 7, { formula: pc ? `ROUND(G${x.t.mo.sub}*E${m}*F${m}/100,0)` : t === 'mat' ? `ROUND(E${m}*F${m},0)` : `IF(${r}=0,0,ROUND(E${m}*F${m}${men ? '/Insumos!$D$1' : ''}/${r},0))`, result: v }, { fmt: COP });
          }
          const largo = mo ? 50 : 60; if (y.nombre.length > largo) a.getRow(m).height = 14 * Math.ceil(y.nombre.length / largo);
        });
        pon(q.sub, 1, `Subtotal ${L(i + 1)}`, { b: 1, fondo: CEL, hasta: 6 }); pon(q.sub, 7, { formula: `SUM(G${q.ini + 2}:G${q.sub - 1})`, result: z[t] }, { b: 1, fondo: CEL, fmt: COP }); aire(q.sub + 1);
      });
      // cierre
      const total = (f, v, formula, result, o = { fondo: CEL }) => { pon(f, 1, v, { b: 1, hasta: 6, ...o }); pon(f, 7, { formula, result }, { b: 1, fmt: COP, ...o }); };
      const pct = (f, c, v, formula, result) => { pon(f, 2, v, { b: 1, fondo: SUAVE }); const pv = PR.n0(p[c]); pon(f, 3, ref(c), { b: 1, fondo: SUAVE, fmt: Number.isInteger(pv) ? '0%' : '0.00%' }); pon(f, 7, { formula, result }, { fmt: COP }); };
      total(x.cd, 'SUBTOTAL COSTOS DIRECTOS (C.D)', PR.ORDEN.map((t) => `G${x.t[t].sub}`).join('+'), z.total); aire(x.cd + 1);
      [['a', 'ADMINISTRACIÓN'], ['i', 'IMPREVISTOS'], ['u', 'UTILIDAD']].forEach(([c, v]) => pct(x[c], c, v, `ROUND(G${x.cd}*C${x[c]},0)`, cz[c])); aire(x.u + 1);
      const FIN = { blanco: 1, fondo: AZ };
      if (x.iva) {
        total(x.s, 'SUBTOTAL COSTOS DIRECTOS (C.D) + COSTOS INDIRECTOS (C.I)', `G${x.cd}+SUM(G${x.a}:G${x.u})`, cz.antes); aire(x.s + 1);
        pct(x.iva, 'iva', p.ivaSobre === 'total' ? 'IVA' : 'IVA (SOBRE LA UTILIDAD)', `ROUND(G${p.ivaSobre === 'total' ? x.s : x.u}*C${x.iva},0)`, cz.iva); aire(x.iva + 1);
        total(x.tot, 'TOTAL APU', `G${x.s}+G${x.iva}`, cz.total, FIN);
      } else total(x.tot, 'TOTAL APU', `G${x.cd}+SUM(G${x.a}:G${x.u})`, cz.total, FIN);
      a.getRow(x.tot).height = 18;
      const nt = a.getCell(x.nota, 1); a.mergeCells(x.nota, 1, x.nota, 7); nt.font = F({ size: 8, color: { argb: GRIS } });
      nt.value = `Rendimiento: ${it.unidad || 'unidades'} por día. Mano de obra = cantidad x (jornal + prestaciones) / rendimiento. Equipos, EPP y transporte = cantidad x valor día (mes / ${dias}) / rendimiento.`;
    });
    if (!proyecto) hojaInsumos();
  }
  const enlace = (x, text) => ({ text, hyperlink: `#${x.ref}A1` });
  // Portada de la biblioteca: un renglón por APU, con enlace a su hoja
  function listaApus(wb, lista, pos, p) {
    const h = wb.addWorksheet('Lista de APUs', { views: [{ showGridLines: false, state: 'frozen', ySplit: 2 }], pageSetup: { paperSize: 1, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '2:2' } });
    h.columns = [{ width: 14 }, { width: 70 }, { width: 10 }, { width: 24 }, { width: 18 }];
    h.getRow(1).values = ['Lista de APUs']; h.getRow(1).font = F({ size: 13, bold: true, color: { argb: AZ } }); h.getRow(1).height = 24;
    h.getRow(2).values = ['Código', 'APU', 'Unidad', 'Tipo', 'Valor APU']; encabezar(h.getRow(2));
    lista.forEach(({ k, it, tipo }, i) => {
      const r = h.getRow(i + 3), x = pos[k];
      r.values = [enlace(x, it.cod || x.hoja), it.nombre, it.unidad, tipo || '', { formula: `${x.ref}G${x.tot}`, result: PR.cierre(PR.apu(it.lineas).total, p).total }]; r.font = F();
      r.getCell(1).font = F({ color: { argb: AZ }, underline: true }); r.getCell(2).alignment = { wrapText: true, vertical: 'top' }; r.getCell(5).numFmt = COP;
    });
  }
  const nombreApus = (lista) => (lista.length === 1 ? `${lista[0].codigo} ${lista[0].nombre}` : `APUs DISMELEC ${PY.hoy()}`);
  // Los APUs de la biblioteca, sin propuesta: los porcentajes salen de Ajustes
  async function apus(lista, aj, extra) {
    const wb = await libro(), logo = await B.imagen('assets/img/logo-dismelec.png'), l = lista.map((x, i) => ({ k: String(i), it: { ...x, cod: x.codigo }, tipo: x.grupo }));
    hojasApus(wb, logo && { id: wb.addImage({ base64: logo.url, extension: 'png' }), w: logo.w, h: logo.h }, l, planApus(l, aj), aj, null, (k) => PR.n0(aj[k]) / 100, extra);
    await bajar(wb, nombreApus(lista));
  }

  // ------------------------------------------------------------ APUs en PDF
  // La misma hoja del Excel (hojasApus), un APU por página: si no cabe se achica
  // la letra y, si aun así no cabe, sigue en otra página.
  function dibujarApu(doc, logo, { n, it, tipo }, p, proyecto, extra) {
    const per = { ...PR.PERSONAL, ...((extra && extra.per) || {}) }, sal = (extra && extra.sal) || {}, cod = (extra && extra.cod) || {}, dias = PR.n0(per.dias) || 21, fac = PR.factor(per) / 100;
    const z = PR.apu(it.lineas), cz = PR.cierre(z.total, p), re = PR.rendimiento(it.lineas), dist = re === '' && PR.conRend(it.lineas).length > 0, K = dist ? 8 : 7;
    const AZUL = B.MARINO, CLARO = B.CELESTE, SUAVE_ = [238, 245, 251], W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), MX = 10, MY = 10, PIE = 13;
    const anchos = [16, 50, 11, 12, 14, 18, 19, ...(dist ? [10] : [])], suma = anchos.reduce((x, y) => x + y, 0);
    const pintar = (d, s) => {
      const filas = [], borde = 0.2;
      const cel = (v, o = {}) => ({ content: v === null || v === undefined ? '' : String(v), colSpan: o.c || 1, styles: { halign: o.al || 'center', fontStyle: o.b ? 'bold' : 'normal', lineWidth: borde, ...(o.fondo ? { fillColor: o.fondo } : {}), ...(o.blanco ? { textColor: 255 } : {}), ...(o.tam ? { fontSize: o.tam * s } : {}), ...(o.alto ? { minCellHeight: o.alto * s } : {}) } });
      const nada = (cuantas) => ({ content: '', colSpan: cuantas, styles: { lineWidth: 0 } });
      const fila = (l, ocho) => filas.push(dist ? [...l, ocho || nada(1)] : l);
      const tit = (v, k) => cel(v, { b: 1, fondo: CLARO, c: k });
      const aire = () => filas.push([{ content: '', colSpan: K, styles: { lineWidth: 0, fontSize: 1, cellPadding: 0, minCellHeight: 1.9 * s } }]);
      fila([cel('', { alto: 19 }), cel(proyecto ? 'REPORTE APU POR PROYECTO' : 'ANÁLISIS DE PRECIOS UNITARIOS', { b: 1, tam: 14, c: 6 })]);
      aire();
      if (proyecto) { fila([tit('Código Proyecto'), tit('Nombre Proyecto', 6)]); fila([cel(proyecto.codigo), cel(proyecto.nombre, { c: 6 })]); }
      fila([tit('Código APU'), tit('Nombre APU', 2), ...['Unidad APU', 'Rendimiento', 'Tipo APU', 'Valor APU'].map((v) => tit(v))]);
      fila([cel(it.cod || n), cel([n, it.nombre].filter(Boolean).join('  '), { al: 'left', c: 2 }), cel(it.unidad), cel(dist ? 'Por fila' : re === '' ? '' : PR.verCant(re)), cel(tipo), cel(PY.plata(cz.total), { b: 1 })]);
      aire();
      PR.ORDEN.forEach((t, i) => {
        const l = it.lineas.filter((y) => y.t === t), mo = t === 'mo', letra = String.fromCharCode(65 + i);
        fila([cel(`${letra}. ${SECC[t]}`, { b: 1, blanco: 1, fondo: AZUL, c: 7 })]);
        const r8 = dist && t !== 'mat' ? tit('Rend.') : null;
        if (mo) fila(['Referencia', 'Descripción', 'Cantidad', 'Fac. Sal', 'Jornal ($)', 'Prestaciones ($)', 'Vr. Total ($)'].map((v) => tit(v)), r8);
        else fila([tit('Referencia'), tit('Descripción', 2), ...['Unidad', 'Cantidad', t === 'mat' || (l.length && !l.some((y) => mensual(t, y))) ? 'Vr. Unitario ($)' : 'Vr. Mes ($)', 'Vr. Total ($)'].map((v) => tit(v))], r8);
        if (!l.length) fila([cel(''), cel('', { c: 2 }), cel(''), cel(''), cel(''), cel('')]);
        l.forEach((y) => {
          const pc = PR.esPct(y), pr = PR.n0(y.precio), v = PY.plata(PR.linea(y, z.mo)), ref = cel(y.cod || cod[y.id]), jor = pr / (1 + fac), men = t !== 'mat' && !pc && mensual(t, y);
          const r = dist && PR.porDia(t) && !pc ? cel(PR.verCant(y.rend)) : null;
          if (mo) fila([ref, cel(y.nombre, { al: 'left' }), cel(PR.ver(PR.n0(y.cant) * PR.dedicacion(y) / 100)), cel(sal[y.id] ? PR.ver(sal[y.id]) : ''), cel(PY.plata(jor)), cel(PY.plata(pr - jor)), cel(v)], r);
          else fila([ref, cel(y.nombre, { al: 'left', c: 2 }), cel(pc ? '% M.O.' : y.unidad), cel(PR.verCant(y.cant)), cel(pc ? `${PR.ver(pr)} %` : PY.plata(men ? pr * dias : pr)), cel(v)], r);
        });
        fila([tit(`Subtotal ${letra}`, 6), tit(PY.plata(z[t]))]); aire();
      });
      const total = (a, v, fin) => { const o = { b: 1, fondo: fin ? AZUL : CLARO, blanco: fin }; fila([cel(a, { ...o, c: 6 }), cel(PY.plata(v), o)]); };
      const pct = (k, a, v) => { const o = { b: 1, fondo: SUAVE_ }; fila([nada(1), cel(a, o), cel(`${PR.ver(p[k], 2)} %`, o), nada(3), cel(PY.plata(v))]); };
      total('SUBTOTAL COSTOS DIRECTOS (C.D)', z.total); aire();
      pct('a', 'ADMINISTRACIÓN', cz.a); pct('i', 'IMPREVISTOS', cz.i); pct('u', 'UTILIDAD', cz.u); aire();
      if (conIvaP(p)) {
        total('SUBTOTAL COSTOS DIRECTOS (C.D) + COSTOS INDIRECTOS (C.I)', cz.antes); aire();
        pct('iva', p.ivaSobre === 'total' ? 'IVA' : 'IVA (SOBRE LA UTILIDAD)', cz.iva); aire();
      }
      total('TOTAL APU', cz.total, 1);
      filas.push([{ content: `Rendimiento: ${it.unidad || 'unidades'} por día. Mano de obra = cantidad x (jornal + prestaciones) / rendimiento. Equipos, EPP y transporte = cantidad x valor día (mes / ${dias}) / rendimiento.`, colSpan: K, styles: { lineWidth: 0, fontSize: 6.3 * s, textColor: B.GRIS, halign: 'left' } }]);
      d.autoTable({ startY: MY, margin: { left: MX, right: MX, top: MY, bottom: PIE }, theme: 'plain', rowPageBreak: 'avoid', body: filas,
        styles: { font: 'helvetica', fontSize: 8 * s, cellPadding: { top: 0.95 * s, bottom: 0.95 * s, left: 1, right: 1 }, textColor: B.TINTA, lineColor: [68, 84, 106], valign: 'middle', overflow: 'linebreak' },
        columnStyles: Object.fromEntries(anchos.map((a, i) => [i, { cellWidth: a * (W - 2 * MX) / suma }])),
        didDrawCell: ({ row, column, cell }) => {
          if (!logo || row.index || column.index) return;
          const an = Math.min(cell.width - 2, (cell.height - 2) * logo.w / logo.h), al = an * logo.h / logo.w;
          d.addImage(logo.url, 'PNG', cell.x + (cell.width - an) / 2, cell.y + (cell.height - al) / 2, an, al, 'logo', 'FAST');
        } });
    };
    // La medida se ensaya en un documento aparte
    const cabe = (s) => { const d = new window.jspdf.jsPDF({ unit: 'mm', format: [W, H] }), l = logo; logo = null; pintar(d, s); logo = l; return d.getNumberOfPages() === 1; };
    pintar(doc, [1, 0.94, 0.88, 0.82, 0.76, 0.7].find(cabe) || 0.9);
  }
  function pieApus(doc, desde, texto) {
    const n = doc.getNumberOfPages(), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    for (let i = desde; i <= n; i++) {
      doc.setPage(i); doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...B.GRIS);
      doc.text(['DISMELEC INGENIEROS SAS', texto].filter(Boolean).join(' · '), 10, H - 6).text(`Página ${i} de ${n}`, W - 10, H - 6, { align: 'right' });
    }
  }
  async function apusPdf(lista, aj, extra) {
    const [{ doc }, logo] = await Promise.all([B.documento(), B.imagen('assets/img/logo-dismelec.png')]);
    lista.forEach((x, i) => { if (i) doc.addPage(); dibujarApu(doc, logo, { n: '', it: { ...x, cod: x.codigo }, tipo: x.grupo }, aj, null, extra); });
    pieApus(doc, 1);
    PY.bajar(doc.output('blob'), `${PY.archivo(nombreApus(lista))}.pdf`);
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
    const tiposDe = (it) => PR.ORDEN.filter((t) => it.lineas.some((l) => l.t === t)), ex = p.extra || {};
    const lista = op.apus ? p.caps.flatMap((q, i) => q.items.map((it, j) => ({ k: `${i}.${j}`, n: PR.numeros(q, i)[j], it, tipo: (ex.grupo || {})[it.apu] || q.nombre }))).filter((x) => tieneApu(x.it)) : [];
    const plan = planApus(lista, p, true), { uso, pos } = plan;
    // Columnas H en adelante (fuera de lo que se imprime): el costo de cada
    // ítem repartido por grupo. El último grupo se lleva el redondeo.
    const items = p.caps.flatMap((q) => q.items), grupos = uso.size ? [...PR.ORDEN.filter((t) => [...uso.values()].some((x) => x.l.t === t)), ...(items.some((it) => !tieneApu(it)) ? ['otros'] : [])] : [];
    const GT = { ...Object.fromEntries(PR.ORDEN.map((t) => [t, PR.TIPOS[t].t])), otros: 'Otros costos' }, cg = {}; // cg[i] = reparto del capítulo
    const L = (k) => String.fromCharCode(64 + k), colG = (g) => 8 + grupos.indexOf(g), capFila = [];
    grupos.forEach((g) => { const k = colG(g), x = h.getCell(12, k); h.getColumn(k).width = 18; x.value = GT[g]; x.font = F({ bold: true, color: { argb: 'FFFFFFFF' } }); relleno(x, AZ); x.alignment = { vertical: 'middle', wrapText: true }; });
    if (grupos.length) { h.getCell(11, 8).value = 'Costo directo por grupo'; h.getCell(11, 8).font = F({ bold: true, color: { argb: AZ } }); }
    const repartir = (it, u, v, fila, apu) => {
      const r = {};
      if (!tieneApu(it)) { r.otros = { formula: `F${fila}`, result: v }; return r; }
      const s = PR.apu(it.lineas), ts = tiposDe(it), tipos = ts.slice(0, -1);
      let queda = v;
      tipos.forEach((t) => { const x = PR.peso(s[t] * PR.n0(it.cant)); queda -= x; r[t] = { formula: `ROUND(D${fila}*${apu.ref}G${apu.t[t].sub},0)`, result: x }; });
      r[ts[ts.length - 1]] = { formula: [`F${fila}`, ...tipos.map((t) => `${L(colG(t))}${fila}`)].join('-'), result: queda };
      return r;
    };
    const subs = [];
    // Fórmula del capítulo (fila f): sus actividades sueltas más el total de cada subcapítulo
    const sumaCap = (q, i, f, k) => {
      const d = PR.esquema(q, i).sueltos.length, l = d ? [`SUM(${k}${f + 1}:${k}${f + d})`] : [];
      let g = f + d + 1;
      subsDe(q, i).forEach((s) => { l.push(`${k}${g}`); g += s.items.length + 1; });
      return l.join('+');
    };
    p.caps.forEach((q, i) => {
      const r = poner(++n, [i + 1, q.nombre, '', '', '', q.items.length ? { formula: sumaCap(q, i, n, 'F'), result: c.caps[i].sub } : 0], { bold: true });
      pintar(r, CEL); r.getCell(1).alignment = { horizontal: 'left' }; r.getCell(6).numFmt = COP; subs.push(`F${n}`); capFila[i] = n; cg[i] = {};
      grupos.forEach((g) => { cg[i][g] = 0; });
      const escribirItem = ({ j, n: num }) => {
        const it = q.items[j], { u, v } = c.caps[i].items[j], fa = pos[`${i}.${j}`];
        const f = poner(++n, [fa ? enlace(fa, num) : num, it.nombre, it.unidad, PR.n0(it.cant), fa ? { formula: `${fa.ref}G${fa.cd}`, result: u } : u, { formula: `ROUND(D${n}*E${n},0)`, result: v }], {});
        if (fa) f.getCell(1).font = F({ color: { argb: AZ }, underline: true });
        f.getCell(2).alignment = { wrapText: true, vertical: 'top' }; f.getCell(4).numFmt = 'General'; f.getCell(5).numFmt = COP; f.getCell(6).numFmt = COP; borde(f);
        if (grupos.length) Object.entries(repartir(it, u, v, n, fa)).forEach(([g, x]) => { const z = f.getCell(colG(g)); z.value = x; z.numFmt = COP; z.font = F({ color: { argb: GRIS } }); cg[i][g] += x.result; });
      };
      const e = PR.esquema(q, i);
      e.sueltos.forEach(escribirItem);
      subsDe(q, i).forEach((s) => {
        const w = poner(++n, [s.n, s.nombre, '', '', '', { formula: `SUM(F${n + 1}:F${n + s.items.length})`, result: sumaSub(s, c.caps[i]) }], { bold: true }), f0 = n, antes = { ...cg[i] };
        pintar(w, SUAVE); w.getCell(6).numFmt = COP; s.items.forEach(escribirItem);
        grupos.forEach((g) => { const k = L(colG(g)), z = w.getCell(colG(g)); z.value = { formula: `SUM(${k}${f0 + 1}:${k}${f0 + s.items.length})`, result: cg[i][g] - antes[g] }; z.numFmt = COP; z.font = F({ bold: true }); relleno(z, SUAVE); });
      });
      grupos.forEach((g) => { const z = r.getCell(colG(g)), k = L(colG(g)); z.value = q.items.length ? { formula: sumaCap(q, i, r.number, k), result: cg[i][g] } : 0; z.numFmt = COP; z.font = F({ bold: true }); relleno(z, CEL); });
    });
    const pie = (t, k, v, font) => { const r = poner(++n, ['', t, '', '', k, v], font); r.getCell(6).numFmt = COP; if (k !== '') r.getCell(5).numFmt = '0.0%'; borde(r); return n; };
    n++;
    const dir = pie('Costo directo', '', { formula: subs.join('+') || '0', result: c.directo }, { bold: true }), fa = {};
    [['a', 'Administración'], ['i', 'Imprevistos'], ['u', 'Utilidad']].forEach(([k, t]) => { fa[k] = pie(t, PR.n0(p[k]) / 100, { formula: `ROUND(F${dir}*E${n + 1},0)`, result: c[k] }); });
    if (c.desc) fa.desc = pie('Descuento comercial', PR.n0(p.desc) / 100, { formula: `-ROUND(SUM(F${dir}:F${fa.u})*E${n + 1},0)`, result: -c.desc });
    if (p.ivaSobre !== 'no') fa.iva = pie(p.ivaSobre === 'total' ? 'IVA' : 'IVA sobre la utilidad', PR.n0(p.iva) / 100, { formula: `ROUND(${p.ivaSobre === 'total' ? `SUM(F${dir}:F${fa.desc || fa.u})` : `F${fa.u}${fa.desc ? `*(1-E${fa.desc})` : ''}`}*E${n + 1},0)`, result: c.iva });
    fa.tot = n + 1;
    pintar(h.getRow(pie('VALOR TOTAL', '', { formula: `SUM(F${dir}:F${n})`, result: c.total }, { bold: true, size: 12, color: { argb: 'FFFFFFFF' } })), AZ);
    n++;
    resumenGeneral(wb, R, p, c, { logo, grupos, GT, cg, capFila, dir, fa, L, colG });
    PR.TEXTOS.filter(([k]) => String(tx[k] || '').trim()).forEach(([k, t]) => {
      poner(++n, [t], { bold: true, color: { argb: AZ } });
      String(tx[k]).split('\n').filter((s) => s.trim()).forEach((s) => { const r = poner(++n, [s.trim()], {}); h.mergeCells(n, 1, n, 6); r.getCell(1).alignment = { wrapText: true, vertical: 'top' }; r.height = 13.5 * Math.max(1, Math.ceil(s.length / 120)); });
      n++;
    });
    if (uso.size) hojasApus(wb, logo && { id: wb.addImage({ base64: logo.url, extension: 'png' }), w: logo.w, h: logo.h }, lista, plan, p, { codigo: p.numero, nombre: p.titulo }, (k) => ({ formula: `Presupuesto!$E$${fa[k]}`, result: PR.n0(p[k]) / 100 }), ex);
    h.pageSetup.printArea = `A1:F${n}`;
    await bajar(wb, nombreArchivo(p));
  }

  // Hoja "Resumen general": un renglón por capítulo, con el costo directo por
  // grupo y el indirecto (AIU e IVA). Todo sale por fórmula de Presupuesto.
  function resumenGeneral(wb, h, p, c, { logo, grupos, GT, cg, capFila, dir, fa, L, colG }) {
    const cl = p.cliente || {}, conIva = p.ivaSobre !== 'no', C = { argb: 'FF0F1720' };
    const gs = grupos.length > 1 ? grupos : [], ini = 5, jD = ini + gs.length; // jD: columna Total costo directo
    const ind = [['a', 'Administración'], ['i', 'Imprevistos'], ['u', 'Utilidad'], ...(c.desc ? [['desc', 'Descuento']] : []), ...(conIva ? [['iva', p.ivaSobre === 'total' ? 'IVA' : 'IVA sobre utilidad']] : [])];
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
        par[k] = k === 'desc' ? -(d + par.a + par.i + par.u) * PR.n0(p.desc) / 100 : k === 'iva' ? (p.ivaSobre === 'total' ? d + par.a + par.i + par.u + (par.desc || 0) : par.u * (1 - PR.n0(p.desc) / 100)) * PR.n0(p.iva) / 100 : d * PR.n0(p[k]) / 100;
        num(r, col, k === 'desc' ? `-SUM(${L(jD)}${r}:${L(col - 1)}${r})*${L(col)}$10` : k === 'iva' ? `${p.ivaSobre === 'total' ? `SUM(${L(jD)}${r}:${L(col - 1)}${r})` : c.desc ? `${L(col - 2)}${r}*(1-${L(col - 1)}$10)` : `${L(col - 1)}${r}`}*${L(col)}$10` : `$${L(jD)}${r}*${L(col)}$10`, par[k]);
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
    ind.forEach(([k], w) => num(f, jD + 1 + w, `Presupuesto!F${fa[k]}`, k === 'desc' ? -c.desc : c[k], b));
    num(f, jI, `SUM(${L(jD + 1)}${f}:${L(jI - 1)}${f})`, c.total - c.directo, b); num(f, jT, `Presupuesto!F${fa.tot}`, c.total, b);
    h.getRow(f).height = 25; for (let k = 1; k <= jT; k++) relleno(h.getCell(f, k), CEL);
    caja(8, f);
    h.views = [{ showGridLines: false, state: 'frozen', ySplit: 10, xSplit: 2 }];
    h.pageSetup.printArea = `A1:${L(jT)}${f}`;
  }

  return { plantilla, leer, pdf, resumen, excel, apus, apusPdf };
})();
