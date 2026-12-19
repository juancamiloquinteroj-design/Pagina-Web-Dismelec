// DISMELEC -- informes descargables del proyecto (PDF y Excel). Las
// librerías están en assets/vendor/ y solo se cargan al pedir el informe.
// Solo incluye las secciones que el cliente tiene visibles.
const PYInforme = (() => {
  const JOR = (p) => (p.jornada === 'cal' ? 'días calendario' : p.jornada === 'ls' ? 'días, lunes a sábado' : 'días hábiles');

  function imagen(ruta) { // logo sobre blanco
    return new Promise((ok) => {
      const i = new Image();
      i.onload = () => {
        const c = document.createElement('canvas');
        c.width = i.naturalWidth; c.height = i.naturalHeight;
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0);
        ok({ url: c.toDataURL('image/png'), w: c.width, h: c.height });
      };
      i.onerror = () => ok(null);
      i.src = ruta;
    });
  }

  async function pdf(p, d) {
    await PY.libreria('assets/vendor/jspdf.umd.min.js');
    await PY.libreria('assets/vendor/jspdf.plugin.autotable.min.js');
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'letter' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 15, AN = W - 2 * M;
    const r = PY.resumen(p), C = PY.CLARO, hoy = PY.hoy(), logo = await imagen('assets/img/logo-dismelec.png');
    const presu = PY.ve(p, 'presupuesto') && d.presupuesto ? PY.presupuesto(d.presupuesto) : null;
    let y = M;
    const cabe = (h) => { if (y + h > H - 16) { doc.addPage(); y = M; } };
    const titulo = (t, sigue = 24) => { cabe(8 + sigue); doc.setFont('helvetica', 'bold').setFontSize(11.5).setTextColor(15, 95, 194).text(t, M, y + 4); y += 7; };
    const tabla = (head, body, cols, foot) => {
      doc.autoTable({ startY: y, margin: { left: M, right: M, bottom: 16 }, head: [head], body, foot: foot ? [foot] : undefined, showFoot: 'lastPage', theme: 'grid', columnStyles: cols || {},
        styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.6, textColor: [72, 82, 94], lineColor: [227, 232, 239], lineWidth: 0.2 },
        headStyles: { fillColor: [232, 241, 253], textColor: [15, 23, 32] }, footStyles: { fillColor: [255, 255, 255], textColor: [15, 23, 32] },
        didParseCell: (c) => { if (c.section !== 'body' && cols && cols[c.column.index] && cols[c.column.index].halign) c.cell.styles.halign = cols[c.column.index].halign; } });
      y = doc.lastAutoTable.finalY + 6;
    };
    const grafica = async (svg) => { const g = await PY.aPng(svg); const h = AN * g.h / g.w; cabe(h); doc.addImage(g.url, 'PNG', M, y, AN, h, undefined, 'FAST'); y += h + 4; };

    if (logo) { const lh = 13; doc.addImage(logo.url, 'PNG', M, y, lh * logo.w / logo.h, lh); }
    doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(15, 23, 32).text('Informe de avance', W - M, y + 5, { align: 'right' });
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(107, 119, 132).text(PY.fLarga(hoy), W - M, y + 10.5, { align: 'right' });
    y += 19;
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(15, 23, 32);
    const tn = doc.splitTextToSize(p.nombre, AN);
    doc.text(tn, M, y); y += tn.length * 5.5 + 1;

    const x = p.datos || {}, campos = PY.CAMPOS.filter(([k]) => x[k]), filas = [];
    for (let i = 0; i < campos.length; i += 2) filas.push([campos[i][1], String(x[campos[i][0]]), campos[i + 1] ? campos[i + 1][1] : '', campos[i + 1] ? String(x[campos[i + 1][0]]) : '']);
    if (filas.length) {
      doc.autoTable({ startY: y, margin: { left: M, right: M }, body: filas, theme: 'plain', styles: { fontSize: 8.5, cellPadding: 1, textColor: [15, 23, 32] }, columnStyles: { 0: { textColor: [107, 119, 132], cellWidth: 38 }, 1: { cellWidth: AN / 2 - 38 }, 2: { textColor: [107, 119, 132], cellWidth: 38 } } });
      y = doc.lastAutoTable.finalY + 4;
    }
    if (x.alcance) { doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(72, 82, 94); const t = doc.splitTextToSize(`Alcance: ${x.alcance}`, AN); t.forEach((l) => { cabe(4.5); doc.text(l, M, y + 3); y += 4.3; }); y += 3; }

    titulo('Resumen');
    const res = [['Avance real', PY.pct(r.real, 1)], ['Avance planeado a hoy', PY.pct(r.plan, 1)], ['Etapa actual', r.etapa ? r.etapa.nombre : 'Todo terminado'], ['Entrega estimada', PY.fLarga(r.fin)]];
    if (presu) res.push(['Presupuesto ejecutado', `${PY.plata(presu.ejec)} de ${PY.plata(presu.valor)} (${PY.pct(presu.pct, 1)})`]);
    if (presu && presu.pagos.length) res.push(['Pagado / saldo', `${PY.plata(presu.pagado)} / ${PY.plata(presu.saldo)}`]);
    tabla(['Indicador', 'Valor'], res, { 0: { cellWidth: 60 } });

    const es = PY.etapasDe(p);
    if (es.length) {
      titulo('Cronograma');
      tabla(['Etapa', 'Inicio', 'Fin', 'Duración', 'Avance', 'Estado'], es.map((e) => [e.nombre, PY.fLarga(e.inicio), PY.fLarga(e.fin), PY.dias(e.inicio, e.fin, p.jornada) || '--', PY.pct(e.avance), PY.estadoEtapa(e, hoy).t]), { 3: { halign: 'right' }, 4: { halign: 'right' } });
      doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(107, 119, 132).text(`Duración en ${JOR(p)}.`, M, y - 3); y += 2;
      const g = PY.gantt(p, 900, C), c = PY.curva(p, 900, 300, C);
      if (g) await grafica(g);
      if (c) { titulo('Avance: real (línea continua) y planeado (punteada)', 62); await grafica(c); }
    }
    const lg = PY.legal(p);
    if (lg.etapas.length) {
      titulo('Legalización ante el operador de red');
      tabla(['Trámite', 'Radicado', 'Inicio', 'Fin', 'Avance', 'Estado'], lg.etapas.map((e) => [e.nombre, e.radicado || '--', PY.fLarga(e.inicio), PY.fLarga(e.fin), PY.pct(e.avance), PY.estadoEtapa(e, hoy).t]), { 4: { halign: 'right' } });
      const g = PY.gantt(lg, 900, C);
      if (g) await grafica(g);
      const ca = PY.ve(p, 'documentos') ? (d.documentos || []).filter(PY.esCarta) : [];
      if (ca.length) { titulo('Cartas y radicados'); tabla(['Fecha', 'Radicado', 'Tipo', 'Asunto', 'Cargado'], ca.map((x) => [PY.fLarga(x.fecha), x.radicado || '--', PY.SENTIDOS[x.sentido] || '', x.nombre, PY.fLarga(PY.diaDe(x.creado_en))])); }
    }
    if (presu && presu.rubros.length) {
      titulo('Presupuesto');
      tabla(['Rubro', 'Presupuestado', 'Ejecutado', '% ejecutado'], presu.rubros.map((q) => [q.nombre, PY.plata(q.valor), PY.plata(q.ejecutado), PY.num(q.valor) ? PY.pct(100 * PY.num(q.ejecutado) / PY.num(q.valor), 1) : '--']), { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } }, ['Total', PY.plata(presu.valor), PY.plata(presu.ejec), PY.pct(presu.pct, 1)]);
    }
    if (presu && presu.pagos.length) {
      titulo('Pagos');
      tabla(['Concepto', 'Fecha', 'Estado', 'Valor'], presu.pagos.map((q) => [q.concepto, PY.fLarga(q.fecha), q.estado === 'pagado' ? 'Pagado' : 'Pendiente', PY.plata(q.valor)]), { 3: { halign: 'right' } });
    }
    if (PY.ve(p, 'avances') && (d.avances || []).length) {
      titulo('Avances');
      let quedan = 12; // fotos completas como máximo, para no hacer un PDF gigante
      for (const a of d.avances.slice(0, 15)) {
        cabe(14);
        doc.setFont('helvetica', 'bold').setFontSize(9.5).setTextColor(15, 23, 32).text(doc.splitTextToSize(`${PY.fLarga(a.fecha)} · ${a.titulo}`, AN)[0], M, y + 3); y += 5.5;
        if (a.texto) { doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(72, 82, 94); doc.splitTextToSize(a.texto, AN).forEach((l) => { cabe(5); doc.text(l, M, y + 3); y += 4.3; }); y += 1; }
        const fotos = (a.fotos || []).slice(0, quedan);
        quedan -= fotos.length;
        const an = (AN - 8) / 3, al = an * 0.72;
        for (let i = 0; i < fotos.length; i += 3) {
          cabe(al + 7);
          const fila = await Promise.all(fotos.slice(i, i + 3).map(async (f) => {
            try { return await recorte((((await PY.ref(p.id).collection('fotos').doc(f.id).get()).data()) || {}).data || f.mini); } catch (e) { return null; }
          }));
          fila.forEach((u, j) => {
            if (u) doc.addImage(u, 'JPEG', M + j * (an + 4), y + 1, an, al);
            const pie = fotos[i + j].pie;
            if (pie) doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(107, 119, 132).text(doc.splitTextToSize(pie, an)[0], M + j * (an + 4), y + al + 4.5);
          });
          y += al + 7;
        }
        y += 2;
      }
    }
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(107, 119, 132).text('DISMELEC Ingenieros SAS · dismelec.com.co', M, H - 8).text(`Página ${i} de ${n}`, W - M, H - 8, { align: 'right' }); }
    PY.bajar(doc.output('blob'), `${PY.archivo(`Informe ${p.nombre} ${hoy}`)}.pdf`);
  }

  function recorte(u, W = 700, H = 504) { // centra y recorta a la proporción de la cuadrícula
    return new Promise((ok) => {
      if (!PY.fotoSegura(u)) { ok(null); return; }
      const i = new Image();
      i.onload = () => {
        const e = Math.max(W / i.naturalWidth, H / i.naturalHeight), c = document.createElement('canvas');
        c.width = W; c.height = H;
        c.getContext('2d').drawImage(i, (W - i.naturalWidth * e) / 2, (H - i.naturalHeight * e) / 2, i.naturalWidth * e, i.naturalHeight * e);
        ok(c.toDataURL('image/jpeg', 0.8));
      };
      i.onerror = () => ok(null);
      i.src = u;
    });
  }

  async function excel(p, d) {
    await PY.libreria('assets/vendor/exceljs.min.js');
    const wb = new window.ExcelJS.Workbook(), hoy = PY.hoy(), r = PY.resumen(p);
    wb.creator = 'DISMELEC Ingenieros SAS';
    const fecha = (s) => (PY.esIso(s) ? new Date(PY.ms(s)) : null);
    const hoja = (nombre, cols, filas) => {
      const h = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
      h.columns = cols.map(([header, width, numFmt]) => ({ header, width, style: { font: { name: 'Arial', size: 10 }, ...(numFmt ? { numFmt } : {}) } }));
      filas.forEach((f) => h.addRow(f));
      h.getRow(1).eachCell((c) => { c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F5FC2' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
      h.eachRow((f) => f.eachCell((c) => { c.border = { bottom: { style: 'thin', color: { argb: 'FFE3E8EF' } } }; }));
      return h;
    };
    const total = (h, vals) => { const f = h.addRow(vals); f.font = { name: 'Arial', size: 10, bold: true }; };
    const COP = '"$" #,##0', PC = '0.0%', FE = 'dd/mm/yyyy', x = p.datos || {};
    hoja('Resumen', [['Dato', 30], ['Valor', 60]], [['Proyecto', p.nombre], ['Fecha del informe', PY.fLarga(hoy)], ['Avance real', PY.pct(r.real, 1)], ['Avance planeado a hoy', PY.pct(r.plan, 1)], ['Etapa actual', r.etapa ? r.etapa.nombre : 'Todo terminado'], ['Entrega estimada', PY.fLarga(r.fin)],
      ...PY.CAMPOS.filter(([k]) => x[k]).map(([k, t]) => [t, String(x[k])]), ...(x.alcance ? [['Alcance', x.alcance]] : [])]).getColumn(2).alignment = { wrapText: true, vertical: 'top' };
    const w = PY.pesos(p), es = PY.etapasDe(p);
    if (es.length) {
      const h = hoja('Cronograma', [['Etapa', 30], ['Inicio', 12, FE], ['Fin', 12, FE], [`Duración (${JOR(p)})`, 16], ['Peso', 9, PC], ['Avance', 9, PC], ['Estado', 14], ['Responsable', 24], ['Nota', 44]],
        es.map((e, i) => [e.nombre, fecha(e.inicio), fecha(e.fin), PY.dias(e.inicio, e.fin, p.jornada) || null, w[i], PY.num(e.avance) / 100, PY.estadoEtapa(e, hoy).t, e.responsable || '', e.nota || '']));
      const n = es.length + 1;
      total(h, ['Avance del proyecto', null, null, null, { formula: `SUM(E2:E${n})`, result: 1 }, { formula: `SUMPRODUCT(E2:E${n},F2:F${n})`, result: r.real / 100 }]);
    }
    const lg = PY.legal(p).etapas;
    if (lg.length) hoja('Legalización', [['Trámite', 32], ['Radicado', 18], ['Inicio', 12, FE], ['Fin', 12, FE], [`Duración (${JOR(p)})`, 16], ['Avance', 9, PC], ['Estado', 14], ['Responsable', 24], ['Nota', 44]],
      lg.map((e) => [e.nombre, e.radicado || '', fecha(e.inicio), fecha(e.fin), PY.dias(e.inicio, e.fin, p.jornada) || null, PY.num(e.avance) / 100, PY.estadoEtapa(e, hoy).t, e.responsable || '', e.nota || '']));
    const ca = PY.ve(p, 'documentos') ? (d.documentos || []).filter(PY.esCarta) : [];
    if (ca.length) hoja('Cartas y radicados', [['Fecha', 12, FE], ['Radicado', 20], ['Tipo', 24], ['Asunto', 50], ['Trámite', 30], ['Cargado', 12, FE]], ca.map((x) => [fecha(x.fecha), x.radicado || '', PY.SENTIDOS[x.sentido] || '', x.nombre, (lg.find((e) => e.id === x.tramite) || {}).nombre || '', fecha(PY.diaDe(x.creado_en))]));
    if (PY.ve(p, 'presupuesto') && d.presupuesto) {
      const b = PY.presupuesto(d.presupuesto);
      if (b.rubros.length) {
        const n = b.rubros.length + 1;
        const h = hoja('Presupuesto', [['Rubro', 36], ['Presupuestado', 18, COP], ['Ejecutado', 18, COP], ['Disponible', 18, COP], ['% ejecutado', 12, PC]],
          b.rubros.map((q, i) => { const v = PY.num(q.valor), e = PY.num(q.ejecutado); return [q.nombre, v, e, { formula: `B${i + 2}-C${i + 2}`, result: v - e }, { formula: `IF(B${i + 2}=0,0,C${i + 2}/B${i + 2})`, result: v ? e / v : 0 }]; }));
        total(h, ['Total', { formula: `SUM(B2:B${n})`, result: b.valor }, { formula: `SUM(C2:C${n})`, result: b.ejec }, { formula: `B${n + 1}-C${n + 1}`, result: b.valor - b.ejec }, { formula: `IF(B${n + 1}=0,0,C${n + 1}/B${n + 1})`, result: b.valor ? b.ejec / b.valor : 0 }]);
      }
      if (b.pagos.length) hoja('Pagos', [['Concepto', 40], ['Fecha', 12, FE], ['Estado', 12], ['Valor', 18, COP]], b.pagos.map((q) => [q.concepto, fecha(q.fecha), q.estado === 'pagado' ? 'Pagado' : 'Pendiente', PY.num(q.valor)]));
    }
    if (PY.ve(p, 'avances') && (d.avances || []).length) hoja('Avances', [['Fecha', 12, FE], ['Etapa', 24], ['Título', 36], ['Descripción', 70], ['Fotos', 8]], d.avances.map((a) => [fecha(a.fecha), (PY.todas(p).find((e) => e.id === a.etapa) || {}).nombre || '', a.titulo, a.texto || '', (a.fotos || []).length])).getColumn(4).alignment = { wrapText: true, vertical: 'top' };
    PY.bajar(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${PY.archivo(`${p.nombre} ${hoy}`)}.xlsx`);
  }

  // Álbum: seis fotos por página, con pie y fecha
  async function album(p, d) {
    const fotos = (d.avances || []).flatMap((a) => (a.fotos || []).map((f) => ({ a, f })));
    if (!fotos.length) throw new Error('Sin datos');
    await PY.libreria('assets/vendor/jspdf.umd.min.js');
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'letter' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 15, an = (W - 2 * M - 6) / 2, al = 64, logo = await imagen('assets/img/logo-dismelec.png');
    const total = Math.ceil(fotos.length / 6);
    for (let i = 0; i < fotos.length; i++) {
      const n = i % 6, { a, f } = fotos[i];
      if (!n) {
        if (i) doc.addPage();
        if (logo) doc.addImage(logo.url, 'PNG', M, 10, 11 * logo.w / logo.h, 11);
        doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(15, 23, 32).text(doc.splitTextToSize(p.nombre, 130)[0], W - M, 15, { align: 'right' });
        doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(107, 119, 132).text('Registro fotográfico', W - M, 20, { align: 'right' }).text(`Página ${i / 6 + 1} de ${total}`, W - M, H - 8, { align: 'right' }).text('DISMELEC Ingenieros SAS · dismelec.com.co', M, H - 8);
      }
      const x = M + (n % 2) * (an + 6), y = 27 + Math.floor(n / 2) * (al + 14);
      let u = null;
      try { u = await recorte(((await PY.ref(p.id).collection('fotos').doc(f.id).get()).data() || {}).data || f.mini, 1000, Math.round(1000 * al / an)); } catch (e) { /* queda solo el pie */ }
      if (u) doc.addImage(u, 'JPEG', x, y, an, al);
      doc.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor(15, 23, 32).text(doc.splitTextToSize(f.pie || a.titulo, an)[0], x, y + al + 4);
      doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(107, 119, 132).text(PY.fLarga(a.fecha), x, y + al + 8);
    }
    PY.bajar(doc.output('blob'), `${PY.archivo(`Album ${p.nombre}`)}.pdf`);
  }

  return { pdf, excel, album };
})();
