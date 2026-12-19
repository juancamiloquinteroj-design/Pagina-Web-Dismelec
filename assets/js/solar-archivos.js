// DISMELEC -- Excel del dimensionamiento solar. Se carga solo al pedirlo, en
// el panel y en el portal. Las cuentas van con fórmulas: al cambiar un dato
// de entrada (en azul) se recalcula el libro. Van como valor la radiación en
// el plano del panel, el recorte y el autoconsumo, que se calculan hora a hora.
const SOLX = (() => {
  const AZ = 'FF1F4E79', CEL = 'FFBDD7EE', SUAVE = 'FFEEF5FB', GRIS = 'FF6B7784', NARANJA = 'FFFDECD6';
  const F = (x) => ({ name: 'Arial', size: 10, ...x });
  const fondo = (c, argb) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; };
  const N = (d) => (d ? `#,##0.${'0'.repeat(d)}` : '#,##0'), PCT = '0.0%';
  const RE = 'Resumen_y_Entradas', DI = 'Dimensionamiento', PE = 'Proyeccion_Energia_25A';
  const pon = (h, dir, x, fmt, font) => { const c = h.getCell(dir); c.value = x; c.font = F(font); if (fmt) c.numFmt = fmt; return c; };
  const linea = (h, f, cols) => { for (let k = 1; k <= cols; k++) h.getCell(f, k).border = { bottom: { style: 'thin', color: { argb: 'FFD5DCE4' } } }; };
  const fx = (formula, result) => ({ formula, result }), AZUL = { color: { argb: 'FF0000FF' } }, TENUE = { color: { argb: GRIS } };
  function barra(h, f, textos, cols, izq = []) {
    for (let k = 1; k <= cols; k++) {
      const c = h.getCell(f, k); c.value = textos[k - 1] || null; c.font = F({ bold: true, color: { argb: 'FFFFFFFF' } }); fondo(c, AZ);
      c.alignment = { vertical: 'middle', horizontal: k > 1 && !izq.includes(k) ? 'right' : 'left', wrapText: true };
    }
  }
  const leerLogo = () => new Promise((ok) => {
    const i = new Image();
    i.onload = () => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0); ok({ url: c.toDataURL('image/png'), w: c.width, h: c.height }); };
    i.onerror = () => ok(null); i.src = 'assets/img/logo-dismelec.png';
  });

  async function excel(r, { titulo, cliente, escenario, version }) {
    await PY.libreria('assets/vendor/exceljs.min.js');
    const wb = new window.ExcelJS.Workbook(); wb.creator = 'DISMELEC Ingenieros SAS';
    const e = r.entrada, s = e.sistema, v = e.inversor, y = e.proyeccion, c0 = r.consumo, num = (x) => Number(x) || 0;
    const real = (i) => e.consumo.modo === 'meses' && c0.real[i];
    const pag = () => ({ views: [{ showGridLines: false }], pageSetup: { paperSize: 1, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.5, right: 0.5, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 } }, headerFooter: { oddFooter: '&L&8DISMELEC INGENIEROS SAS&R&8Página &P de &N' } });
    const H = wb.addWorksheet(RE, pag()), D = wb.addWorksheet(DI, pag()), P = wb.addWorksheet(PE, pag());
    const logo = await leerLogo(), idLogo = logo && wb.addImage({ base64: logo.url, extension: 'png' });
    const cabeza = (h, t, cols) => {
      if (logo) h.addImage(idLogo, { tl: { col: 0.1, row: 0.2 }, ext: { width: 60 * logo.w / logo.h, height: 60 } });
      [[1, t, { size: 14, bold: true, color: { argb: AZ } }], [2, titulo, { size: 11, bold: true }], [3, [cliente, `${escenario}, versión ${version}`, PY.fLarga(PY.hoy())].filter(Boolean).join(' · '), TENUE]].forEach(([f, x, l]) => {
        h.mergeCells(f, 3, f, cols); const c = h.getCell(f, 3); c.value = x; c.font = F(l); c.alignment = { horizontal: 'right', vertical: 'middle' }; h.getRow(f).height = 19;
      });
    };

    // ------------------------------------------------ 1. Resumen y entradas
    H.columns = [38, 15, 12, 15, 18, 24].map((width) => ({ width }));
    cabeza(H, 'DIMENSIONAMIENTO SOLAR FOTOVOLTAICO', 6);
    const K = {}; // celda de cada entrada: K.wp = "Resumen_y_Entradas!$B$40"
    const filaKpi = 5; // los resultados se llenan al final, cuando ya hay celdas a las cuales apuntar
    let f = 14;
    const bloque = (t, filas) => {
      barra(H, f, [t, 'Valor', 'Unidad'], 6, [3]); f++;
      filas.forEach(([k, rot, x, fmt, uni, nota]) => {
        pon(H, `A${f}`, rot); pon(H, `B${f}`, x, fmt, typeof x === 'number' ? AZUL : {}).alignment = { horizontal: 'right' }; pon(H, `C${f}`, uni || '');
        if (nota) { H.mergeCells(f, 4, f, 6); pon(H, `D${f}`, nota, null, TENUE); }
        linea(H, f, 6); K[k] = `${RE}!$B$${f}`; f++;
      });
      f++;
    };
    bloque('Ubicación', [['lat', 'Latitud', num(e.lugar.lat), '0.000', '°', e.lugar.nombre], ['lon', 'Longitud', num(e.lugar.lon), '0.000', '°', e.lugar.fuente ? `Radiación: ${e.lugar.fuente}` : '']]);
    barra(H, f, ['Mes', 'Consumo (kWh)', 'Días', 'HSP (kWh/m² día)', 'HSP en el panel', 'Dato'], 6); H.getRow(f).height = 27; f++;
    const m1 = f;
    SOL.MESES.forEach((m, i) => {
      pon(H, `A${f}`, m); pon(H, `B${f}`, c0.meses[i], N(0), real(i) ? AZUL : { italic: true, ...TENUE }); pon(H, `C${f}`, SOL.DIAS[i]); pon(H, `D${f}`, r.hsp[i], '0.00', AZUL); pon(H, `E${f}`, r.plano[i], '0.00');
      pon(H, `F${f}`, real(i) ? 'Lectura' : 'Sin lectura / Estimado', null, real(i) ? {} : TENUE).alignment = { horizontal: 'right' };
      if (!real(i)) for (let k = 1; k <= 6; k++) fondo(H.getCell(f, k), SUAVE);
      linea(H, f, 6); f++;
    });
    const m2 = f - 1, NEG = { bold: true };
    pon(H, `A${f}`, 'Año', null, NEG); pon(H, `B${f}`, fx(`SUM(B${m1}:B${m2})`, c0.anual), N(0), NEG); pon(H, `C${f}`, fx(`SUM(C${m1}:C${m2})`, 365), null, NEG);
    pon(H, `D${f}`, fx(`SUMPRODUCT(C${m1}:C${m2},D${m1}:D${m2})/C${f}`, r.hspProm), '0.00', NEG); pon(H, `E${f}`, fx(`SUMPRODUCT(C${m1}:C${m2},E${m1}:E${m2})/C${f}`, r.planoProm), '0.00', NEG);
    for (let k = 1; k <= 6; k++) fondo(H.getCell(f, k), CEL);
    const T = { con: `${RE}!$B$${f}`, dias: `${RE}!$C$${f}`, plano: `${RE}!$E$${f}` }; f++;
    const modo = { meses: `lecturas mes a mes (${c0.leidos} de 12)`, promedio: 'promedio mensual', diario: 'consumo diario' }[e.consumo.modo];
    pon(H, `A${f}`, `Origen del consumo: ${modo}. Los meses estimados van ${e.consumo.estacional ? 'con' : 'sin'} ajuste por estacionalidad.`, null, TENUE); f += 2;
    bloque('Sistema', [
      ['cob', 'Cobertura objetivo', num(s.cobertura) / 100, PCT], ['wp', 'Potencia del panel', num(s.wp), N(0), 'Wp'], ['largo', 'Largo del panel', num(s.largo), '0.000', 'm'], ['ancho', 'Ancho del panel', num(s.ancho), '0.000', 'm'],
      ['manual', 'Paneles escritos a mano', s.auto ? null : r.paneles, N(0), 'und', s.auto ? 'Vacío: cantidad automática' : ''], ['inc', 'Inclinación', num(s.inclinacion), '0', '°', 'Ya incluida en la HSP en el panel'], ['rumbo', 'Orientación', SOL.RUMBOS[s.azimut] || `${num(s.azimut)}°`],
      ['area', 'Área disponible', s.area ? num(s.area) : null, N(1), 'm²', s.area ? '' : 'Sin dato'], ['ocup', 'Factor de espacio', num(s.ocupacion), '0.00', '×', 'Pasillos y separación entre filas'], ['limitar', 'Limitar al área disponible', s.limitar ? 'Sí' : 'No'],
    ]);
    bloque('Pérdidas', e.perdidas.directo ? [['pr', 'Performance ratio', num(e.perdidas.pr) / 100, PCT]] : SOL.PERDIDAS.map(([k, t]) => [k, t, num(e.perdidas[k]) / 100, PCT]));
    bloque('Inversor', [['tipo', 'Tipo', SOL.TIPOS[v.tipo]], ['kw', 'Potencia por inversor', r.inversor.unidad, N(1), 'kW AC'], ['ninv', 'Cantidad', r.inversor.n, N(0), 'und']]);
    bloque('Proyección', [['ini', 'Caída del primer año', num(y.inicial) / 100, '0.00%'], ['anual', 'Degradación anual', num(y.anual) / 100, '0.00%'], ['crec', 'Aumento anual del consumo', num(y.crecimiento) / 100, '0.00%'], ['co2', 'Factor de emisión de CO₂', num(y.co2), '0.000', 't/MWh']]);

    // ------------------------------------------------ 2. Dimensionamiento
    D.columns = [6, 34, 14, 14, 62].map((width) => ({ width }));
    cabeza(D, 'CÁLCULO PASO A PASO', 5);
    barra(D, 5, ['', 'Paso', 'Resultado', 'Unidad', 'Cómo se calcula'], 5, [2, 4, 5]);
    let d = 6, paso = 0; const Z = {};
    const p = (k, t, formula, res, fmt, uni, como) => {
      pon(D, `A${d}`, ++paso, null, TENUE).alignment = { horizontal: 'left', vertical: 'top' }; pon(D, `B${d}`, t).alignment = { vertical: 'top', wrapText: true }; pon(D, `C${d}`, formula ? fx(formula, res) : res, fmt, NEG).alignment = { horizontal: 'right', vertical: 'top' }; pon(D, `D${d}`, uni).alignment = { vertical: 'top' };
      pon(D, `E${d}`, como, null, TENUE).alignment = { wrapText: true, vertical: 'top' }; D.getRow(d).height = 14 * Math.ceil(como.length / 66); linea(D, d, 5); Z[k] = `C${d}`; d++;
    };
    const grupo = (t) => { pon(D, `A${d}`, t, null, { bold: true, color: { argb: AZ } }); for (let k = 1; k <= 5; k++) fondo(D.getCell(d, k), CEL); d++; };
    grupo('Energía');
    p('con', 'Consumo del año', T.con, c0.anual, N(0), 'kWh/año', 'Suma de los doce meses, con lectura y estimados');
    p('prom', 'Consumo promedio mensual', `${Z.con}/12`, c0.promedio, N(0), 'kWh/mes', 'Consumo del año / 12');
    p('meta', 'Energía que debe dar el sistema', `${Z.con}*${K.cob}`, c0.anual * num(s.cobertura) / 100, N(0), 'kWh/año', 'Consumo del año × cobertura objetivo');
    grupo('Rendimiento');
    p('pr', 'Performance ratio (PR)', e.perdidas.directo ? K.pr : SOL.PERDIDAS.map(([k]) => `(1-${K[k]})`).join('*'), r.pr, PCT, '', e.perdidas.directo ? 'Escrito directamente' : 'Producto de (1 - pérdida) de cada causa');
    p('rinde', 'Producción por kWp', `${T.plano}*${T.dias}*${Z.pr}`, r.rinde, N(0), 'kWh/kWp año', 'HSP en el plano del panel × 365 × PR');
    grupo('Paneles');
    p('nec', 'Potencia necesaria', `IF(${Z.rinde}=0,0,${Z.meta}/${Z.rinde})`, r.kwpNec, N(2), 'kWp', 'Energía que debe dar / producción por kWp');
    const directos = num(s.wp) ? Math.ceil(Number((r.kwpNec * 1000 / num(s.wp)).toFixed(6))) : 0, extra = r.necesarios - directos;
    p('req', 'Paneles para esa potencia', `IF(${K.wp}=0,0,ROUNDUP(ROUND(${Z.nec}*1000/${K.wp},6),0))${extra > 0 ? `+${extra}` : ''}`, r.necesarios, N(0), 'und', `Potencia / potencia del panel, hacia arriba${extra > 0 ? `. Se ${extra === 1 ? "suma" : "suman"} ${extra} para compensar el recorte del inversor` : ''}`);
    p('uno', 'Área por panel', `${K.largo}*${K.ancho}*${K.ocup}`, r.areaUno, N(2), 'm²', 'Largo × ancho × factor de espacio');
    p('caben', 'Paneles que caben', `IF(N(${K.area})=0,"Sin dato",ROUNDDOWN(ROUND(${K.area}/${Z.uno},6),0))`, r.caben === null ? 'Sin dato' : r.caben, N(0), 'und', 'Área disponible / área por panel');
    p('pan', 'Paneles instalados', `IF(N(${K.manual})>0,${K.manual},IF(AND(${K.limitar}="Sí",ISNUMBER(${Z.caben})),MIN(${Z.req},${Z.caben}),${Z.req}))`, r.paneles, N(0), 'und', 'Cantidad escrita a mano o automática (con el límite del área si aplica)');
    p('kwp', 'Potencia instalada', `${Z.pan}*${K.wp}/1000`, r.kwp, N(2), 'kWp DC', 'Paneles × potencia del panel');
    p('area', 'Área requerida', `${Z.pan}*${Z.uno}`, r.area, N(1), 'm²', 'Paneles × área por panel');
    p('efi', 'Eficiencia del panel', `IF(${K.largo}*${K.ancho}=0,0,${K.wp}/(${K.largo}*${K.ancho}*1000))`, r.eficiencia / 100, PCT, '', 'Potencia / (área del panel × 1.000 W/m²)');
    grupo('Inversor');
    p('ac', 'Potencia AC', `${K.ninv}*${K.kw}`, r.inversor.ac, N(1), 'kW AC', `${SOL.TIPOS[v.tipo]}: cantidad × potencia de cada uno`);
    p('dcac', 'Relación DC/AC', `IF(${Z.ac}=0,0,${Z.kwp}/${Z.ac})`, r.dcac, '0.00', '', 'Potencia de paneles / potencia AC');
    p('rec', 'Recorte del inversor (clipping)', null, r.clipping, '0.00%', '', 'Estimado hora a hora en días despejados y nublados. Se recalcula en la aplicación');
    if (r.arreglo) p('arr', 'Arreglo sugerido', null, r.arreglo.micro ? r.inversor.n : r.arreglo.strings || 0, N(0), r.arreglo.micro ? 'equipos' : 'strings', `${r.arreglo.texto}${r.arreglo.micro ? '' : ` Cada string admite entre ${r.arreglo.min} y ${r.arreglo.max} paneles.`}`);
    grupo('Generación');
    p('gen', 'Generación del año 1', `SUM(${PE}!C6:C17)`, r.genAnual, N(0), 'kWh/año', 'Suma de los doce meses de la hoja de proyección');
    p('cobr', 'Cobertura del consumo', `IF(${Z.con}=0,0,${Z.gen}/${Z.con})`, r.cobertura / 100, PCT, '', 'Generación / consumo del año');
    grupo('Alertas');
    const al = (valor) => { D.mergeCells(d, 2, d, 5); pon(D, `B${d}`, valor).alignment = { wrapText: true, vertical: 'top' }; linea(D, d, 5); d++; };
    if (r.caben !== null) { const si = 'El área disponible alcanza.', no = 'El área disponible no alcanza para los paneles instalados.'; al(fx(`IF(${Z.pan}>${Z.caben},"${no}","${si}")`, r.paneles > r.caben ? no : si)); }
    r.alertas.forEach((a) => al(a.t));
    if (r.caben === null && !r.alertas.length) al('Sin alertas.');
    D.views = [{ showGridLines: false, state: 'frozen', ySplit: 5 }];

    // ------------------------------------------------ 3. Proyección
    P.columns = [12, 16, 16, 12, 17, 17, 15, 15].map((width) => ({ width }));
    cabeza(P, 'PROYECCIÓN DE ENERGÍA', 8);
    barra(P, 5, ['Año 1', 'Consumo (kWh)', 'Generación (kWh)', 'Cobertura', 'Usada en el sitio (kWh)', 'A la red (kWh)', 'Rendimiento (kWh/kWp)', 'Consumo'], 8); P.getRow(5).height = 28;
    const dd = (k) => `${DI}!$C$${Z[k].slice(1)}`;
    SOL.MESES.forEach((m, i) => {
      const q = 6 + i, h = m1 + i, u = c0.meses[i];
      pon(P, `A${q}`, m); pon(P, `B${q}`, fx(`${RE}!B${h}`, u), N(0)); pon(P, `C${q}`, fx(`${dd('kwp')}*G${q}`, r.gen[i]), N(0)); pon(P, `D${q}`, fx(`IF(B${q}=0,0,C${q}/B${q})`, u ? r.gen[i] / u : 0), PCT);
      pon(P, `E${q}`, r.auto[i], N(0)); pon(P, `F${q}`, fx(`C${q}-E${q}`, r.gen[i] - r.auto[i]), N(0));
      pon(P, `G${q}`, fx(`${RE}!C${h}*${RE}!E${h}*${dd('pr')}*(1-${r.recorte[i]})`, r.plano[i] * SOL.DIAS[i] * r.pr * (1 - r.recorte[i])), '0.0'); pon(P, `H${q}`, real(i) ? 'Lectura' : 'Estimado', null, real(i) ? {} : TENUE).alignment = { horizontal: 'right' }; linea(P, q, 8);
    });
    pon(P, 'A18', 'Total', null, NEG);
    Object.entries({ B: c0.anual, C: r.genAnual, E: r.autoAnual, F: r.excedente, G: r.kwp ? r.genAnual / r.kwp : 0 }).forEach(([c, res]) => pon(P, `${c}18`, fx(`SUM(${c}6:${c}17)`, res), N(0), NEG));
    pon(P, 'D18', fx('IF(B18=0,0,C18/B18)', r.cobertura / 100), PCT, NEG);
    for (let k = 1; k <= 8; k++) fondo(P.getCell(18, k), CEL);
    pon(P, 'A19', 'El rendimiento ya descuenta el PR y el recorte. La energía usada en el sitio sale del cálculo hora a hora de la aplicación.', null, { size: 9, ...TENUE });
    const grafica = async (k, fila, t) => {
      pon(P, `A${fila}`, t, null, { bold: true, color: { argb: AZ } });
      const g = await SOLV.imagen(k, r, 900), alto = 850 * g.h / g.w;
      P.addImage(wb.addImage({ base64: g.url, extension: 'png' }), { tl: { col: 0, row: fila }, ext: { width: 850, height: alto } });
      return fila + Math.ceil(alto / 20) + 2;
    };
    let q = await grafica('mensual', 21, 'Consumo (azul) y generación solar (naranja), kWh por mes');
    barra(P, q, ['Año', 'Rendimiento', 'Generación (kWh)', 'Consumo (kWh)', 'Cobertura', 'CO₂ evitado (t)', 'Generación acum. (kWh)', 'CO₂ acum. (t)'], 8); P.getRow(q).height = 28; q++;
    r.anios.forEach((x) => {
      const uno = x.anio === 1, a = q - 1;
      pon(P, `A${q}`, x.anio).alignment = { horizontal: 'left' }; pon(P, `B${q}`, uno ? 1 : fx(x.anio === 2 ? `1-${K.ini}` : `B${a}*(1-${K.anual})`, x.factor), PCT); pon(P, `C${q}`, fx(`$C$18*B${q}`, x.gen), N(0)); pon(P, `D${q}`, fx(uno ? '$B$18' : `D${a}*(1+${K.crec})`, x.consumo), N(0)); pon(P, `E${q}`, fx(`IF(D${q}=0,0,C${q}/D${q})`, x.cobertura / 100), PCT);
      pon(P, `F${q}`, fx(`C${q}*${K.co2}/1000`, x.co2), N(2)); pon(P, `G${q}`, fx(uno ? `C${q}` : `G${a}+C${q}`, x.genAcum), N(0)); pon(P, `H${q}`, fx(uno ? `F${q}` : `H${a}+F${q}`, x.co2Acum), N(2));
      linea(P, q, 8); if (x.anio % 5 === 0) for (let k = 1; k <= 8; k++) fondo(P.getCell(q, k), SUAVE); q++;
    });
    const ultima = q - 1, ult = r.anios[r.anios.length - 1];
    await grafica('anual', q + 1, 'Generación solar año a año');

    // ---- resultados, arriba en la primera hoja
    barra(H, filaKpi, ['Resultado', 'Valor', 'Unidad'], 6, [3]);
    [['Consumo promedio mensual', dd('prom'), c0.promedio, N(0), 'kWh/mes'], ['Potencia instalada', dd('kwp'), r.kwp, N(2), 'kWp DC', `${SOLV.n(r.inversor.ac, 1)} kW AC`], ['Paneles', dd('pan'), r.paneles, N(0), 'und', `${SOLV.n(num(s.wp))} Wp cada uno`], ['Área requerida', dd('area'), r.area, N(1), 'm²'], ['Generación mensual estimada', `${dd('gen')}/12`, r.genProm, N(0), 'kWh/mes'], ['Cobertura del consumo', dd('cobr'), r.cobertura / 100, PCT, ''], [`CO₂ evitado en ${ult.anio} años`, `${PE}!$H$${ultima}`, ult.co2Acum, N(1), 't']].forEach(([t, fo, res, fmt, uni, nota], i) => {
      const w = filaKpi + 1 + i; pon(H, `A${w}`, t, null, NEG); pon(H, `B${w}`, fx(fo, res), fmt, { bold: true, size: 11 }); pon(H, `C${w}`, uni); pon(H, `D${w}`, nota || ''); for (let k = 1; k <= 6; k++) fondo(H.getCell(w, k), NARANJA); linea(H, w, 6);
    });
    await PY.bajar(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${PY.archivo(`Solar ${titulo} ${escenario}`)}.xlsx`);
  }
  return { excel };
})();
