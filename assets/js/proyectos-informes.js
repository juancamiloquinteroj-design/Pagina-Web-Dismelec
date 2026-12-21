// DISMELEC -- informes descargables del proyecto (PDF y Excel). Las
// librerías están en assets/vendor/ y solo se cargan al pedir el informe.
// Solo incluye las secciones que el cliente tiene visibles.
// Los PDF llevan portada y, en las demás páginas, el membrete oficial
// (assets/img/membrete-*.png, sacadas del Word del membrete).
const PYInforme = (() => {
  const JOR = (p) => (p.jornada === 'cal' ? 'días calendario' : p.jornada === 'ls' ? 'días, lunes a sábado' : 'días hábiles');
  // Colores del membrete
  const MARINO = [31, 78, 121], AZUL = [0, 132, 208], CELESTE = [189, 215, 238], TINTA = [15, 23, 32], TEXTO = [72, 82, 94], GRIS = [107, 119, 132];
  const ESTADOS = { planeacion: 'En planeación', ejecucion: 'En ejecución', pausa: 'En pausa', finalizado: 'Finalizado' };

  function imagen(ruta) { // imagen del sitio sobre blanco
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

  // ------------------------------------------------------------ PDF: base común
  // Medidas en mm. El contenido va entre ARR y ABA, libre del membrete.
  const M = 20, ARR = 33, ABA = 27;
  async function documento() {
    await PY.libreria('assets/vendor/jspdf.umd.min.js');
    await PY.libreria('assets/vendor/jspdf.plugin.autotable.min.js');
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'letter' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    // Estilo limpio (como la orden de compra): logo, textos y una línea; sin el membrete de ondas ni los círculos
    const logo = (await imagen('assets/img/logo-dismelec-pdf.jpg')) || (await imagen('assets/img/logo-dismelec.png'));
    const letra = (estilo, tam, color) => doc.setFont('helvetica', estilo).setFontSize(tam).setTextColor(...color);
    const pegar = (im, alias, x, y, w, h) => { if (im) doc.addImage(im.url, 'PNG', x, y, w, h || w * im.h / im.w, alias, 'FAST'); };
    const aj = typeof PR !== 'undefined' ? PR.AJUSTES : {}, em = aj.pres || {};
    const empresa = ['DISMELEC INGENIEROS S.A.S.', `NIT ${aj.nit || '901983717-8'}`, aj.ciudad || 'Neiva, Huila', em.telefono, em.correo].filter(Boolean).join('  ·  ');
    const pie = () => { doc.setDrawColor(...CELESTE).setLineWidth(0.3).line(M, H - 13, W - M, H - 13); letra('normal', 7.5, GRIS).text(empresa, M, H - 8.5); };

    // Portada: t1/t2 son las dos líneas del título; izq y der, las tablas de datos
    function portada({ ante, t1, t2, sub, nombre, izq, der }) {
      const A = W - 2 * M;
      doc.setFillColor(...MARINO).rect(0, 0, W, 2.2, 'F');
      if (logo) { const h = 26, w = Math.min(W - 2 * M, h * logo.w / logo.h); pegar(logo, 'logo', (W - w) / 2, 40, w, w * logo.h / logo.w); }
      doc.setDrawColor(...MARINO).setLineWidth(0.5).line(M, 82, W - M, 82);
      letra('bold', 9.5, AZUL).text(ante.toUpperCase(), M, 100, { charSpace: 1.1 });
      letra('bold', 28, MARINO).text(t1.toUpperCase(), M, 112.5);
      letra('bold', 28, [140, 150, 162]).text(t2.toUpperCase(), M, 124);
      letra('normal', 10.5, GRIS);
      const s = doc.splitTextToSize(sub, A);
      doc.text(s, M, 132.5);
      let y = 132.5 + s.length * 4.6 + 5, tam = 18, n;
      do { letra('bold', tam, TINTA); n = doc.splitTextToSize(mayus(nombre), A - 8); } while (n.length > 3 && (tam -= 1) > 9);
      const alto = n.length * tam * 0.42 + 5;
      doc.setFillColor(...AZUL).rect(M, y, 1.8, alto, 'F');
      doc.text(n, M + 6.5, y + 2.5 + tam * 0.29, { lineHeightFactor: 1.19 });
      y += alto + 11;
      const datos = (filas, x, ancho, rot) => {
        if (!filas.length) return;
        doc.setDrawColor(...MARINO).setLineWidth(0.5).line(x, y, x + ancho, y);
        doc.autoTable({ startY: y, margin: { left: x, right: W - x - ancho, bottom: 24 }, tableWidth: ancho, theme: 'plain', body: filas.map(([a, b]) => [a.toUpperCase(), b]),
          styles: { font: 'helvetica', fontSize: 9.5, cellPadding: { top: 2.3, bottom: 2.3, left: 1.5, right: 1 }, textColor: TINTA, fontStyle: 'bold', valign: 'middle', overflow: 'linebreak' },
          columnStyles: { 0: { cellWidth: rot, fontSize: 7, fontStyle: 'normal', textColor: GRIS } },
          didDrawCell: (c) => { doc.setDrawColor(190, 199, 209).setLineWidth(0.2).line(c.cell.x, c.cell.y + c.cell.height, c.cell.x + c.cell.width, c.cell.y + c.cell.height); } });
      };
      datos(izq, M, 102, 31);
      doc.setPage(1);
      datos(der, M + 110, A - 110, 24);
      pie();
    }
    // Membrete y número de página en todas menos la portada
    function cerrar(titulo, nombre, hasta) { // hasta: última página con membrete
      const n = doc.getNumberOfPages();
      for (let i = 2; i <= (hasta || n); i++) {
        doc.setPage(i);
        if (logo) { const h = 13, w = h * logo.w / logo.h; pegar(logo, 'logo', M, 9, w, h); }
        letra('bold', 9.5, MARINO).text(titulo.toUpperCase(), W - M, 14, { align: 'right' });
        letra('normal', 8, GRIS).text(doc.splitTextToSize(nombre, 100)[0], W - M, 18.5, { align: 'right' });
        doc.setDrawColor(...MARINO).setLineWidth(0.6).line(M, 25, W - M, 25);
        pie();
        letra('normal', 7.5, GRIS).text(`Página ${i} de ${n}`, W - M, H - 8.5, { align: 'right' });
      }
    }
    // Título de sección con su línea; devuelve dónde sigue el contenido
    function titulo(t, y) {
      letra('bold', 12, MARINO);
      const l = doc.splitTextToSize(mayus(t), W - 2 * M);
      doc.text(l, M, y + 4);
      const b = y + 6.3 + (l.length - 1) * 4.9;
      doc.setDrawColor(...AZUL).setLineWidth(0.5).line(M, b, W - M, b);
      return b + 4.7;
    }
    // Tabla de contenido en la página actual: reserva el espacio y, cuando ya
    // se sabe la página (filas[i].pag), llenar() la escribe con sus enlaces
    function indice(textos) {
      let y = ARR;
      letra('bold', 12, MARINO).text('TABLA DE CONTENIDO', M, y + 4); y += 11;
      const filas = textos.map((t) => { if (y + 6 > H - ABA) { doc.addPage(); y = ARR; } const q = { t, y, en: doc.getNumberOfPages() }; y += 6.2; return q; });
      const llenar = () => filas.forEach((q) => {
        doc.setPage(q.en); letra('normal', 10, TINTA);
        let t = doc.splitTextToSize(q.t, W - 2 * M - 16); t = t.length > 1 ? `${t[0]}...` : t[0];
        doc.text(t, M, q.y + 3).text(String(q.pag), W - M, q.y + 3, { align: 'right' });
        const a = M + doc.getTextWidth(t) + 2, b = W - M - doc.getTextWidth(String(q.pag)) - 2;
        doc.setDrawColor(150, 160, 170).setLineWidth(0.25).setLineDashPattern([0.3, 1.1], 0).line(a, q.y + 3, b, q.y + 3).setLineDashPattern([], 0);
        doc.link(M, q.y - 1, W - 2 * M, 6, { pageNumber: q.pag });
      });
      return { filas, llenar };
    }
    return { doc, W, H, AN: W - 2 * M, letra, portada, cerrar, titulo, indice };
  }
  // Tablas de la portada: lo que no está escrito en la ficha no sale
  function datosPortada(p, hoy) {
    const x = p.datos || {}, con = (l) => l.filter(([, v]) => v).map(([a, v]) => [a, String(v)]);
    return {
      izq: con([['Cliente', x.cliente], ['Elaborado por', 'DISMELEC INGENIEROS SAS'], ['Ubicación', [x.direccion, x.municipio].filter(Boolean).join(', ')], ['Contrato', x.contrato], ['Operador de red', x.operador], ['Potencia y tensión', [x.potencia, x.tension].filter(Boolean).join(' · ')]]),
      der: con([['Documento', x.informe_codigo], ['Versión', x.informe_version], ['Fecha', PY.fLarga(hoy)], ['Estado', ESTADOS[p.estado] || ESTADOS.ejecucion], ['Avance', PY.pct(PY.avanceReal(p), 1)]]),
    };
  }
  // Mayúsculas sin dañar las unidades (kV, kVA, kW, kWp, kWh)
  const mayus = (s) => s.toUpperCase().replace(/(^|[^A-ZÁÉÍÓÚÑ])K(VA|V|WP|WH|W)(?![A-ZÁÉÍÓÚÑ])/g, (_, a, u) => `${a}k${u.replace('WP', 'Wp').replace('WH', 'Wh')}`);
  const contar = (n, u) => (n === 0 ? `ninguna ${u}`.replace(/^ninguna (.*)o$/, 'ninguno $1o').replace(/^(ningun[oa]) /, '$1 está ') : `${n} ${n === 1 ? 'está' : 'están'} ${u}${n === 1 ? '' : 's'}`);
  const enumerar = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l[0] || '');

  // ------------------------------------------------------------ informe completo
  async function pdf(p, d) {
    const { doc, W, H, AN, letra, portada, cerrar, titulo, indice } = await documento();
    const r = PY.resumen(p), C = PY.CLARO, hoy = PY.hoy(), x = p.datos || {};
    const presu = PY.ve(p, 'presupuesto') && d.presupuesto ? PY.presupuesto(d.presupuesto) : null;
    const es = PY.etapasDe(p), lg = PY.legal(p), avances = PY.ve(p, 'avances') ? d.avances || [] : [];
    const cartas = PY.ve(p, 'documentos') ? (d.documentos || []).filter(PY.esCarta) : [];
    let y = ARR, nt = 0, nf = 0;
    const cabe = (h) => { if (y + h > H - ABA) { doc.addPage(); y = ARR; } };
    const tabla = (rotulo, head, body, cols, foot) => {
      const iEst = head.indexOf('Estado');
      cabe(24);
      letra('bold', 8.5, TINTA).text(`Tabla ${++nt}. ${rotulo}`, W / 2, y + 3, { align: 'center' }); y += 5;
      doc.autoTable({ startY: y, margin: { left: M, right: M, top: ARR, bottom: ABA }, head: [head], body, foot: foot ? [foot] : undefined, showFoot: 'lastPage', theme: 'grid', columnStyles: cols || {}, rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 8.2, cellPadding: 1.6, textColor: TEXTO, lineColor: [205, 214, 224], lineWidth: 0.2, valign: 'middle' },
        headStyles: { fillColor: MARINO, textColor: [255, 255, 255] }, footStyles: { fillColor: CELESTE, textColor: TINTA }, alternateRowStyles: { fillColor: [244, 248, 252] },
        didParseCell: (c) => {
          const k = cols && cols[c.column.index];
          if (c.section !== 'body') { if (k && k.halign) c.cell.styles.halign = k.halign; } else if (c.column.index === iEst) {
            const t = c.cell.raw, col = t === 'Terminada' || t === 'Pagado' ? [20, 118, 74] : t === 'Atrasada' || t === 'Sin iniciar' ? [176, 52, 39] : t === 'En curso' ? [15, 95, 194] : null;
            c.cell.styles.fontStyle = 'bold'; if (col) c.cell.styles.textColor = col;
          }
        } });
      y = doc.lastAutoTable.finalY + 6;
    };
    const grafica = async (svg, rotulo) => {
      const g = await PY.aPng(svg), h = AN * g.h / g.w;
      cabe(h + 7); doc.addImage(g.url, 'PNG', M, y, AN, h, undefined, 'FAST'); y += h + 2;
      letra('bold', 8.5, TINTA).text(`Figura ${++nf}. ${rotulo}`, W / 2, y + 1.5, { align: 'center' }); y += 8;
    };
    const parrafo = (t) => { letra('normal', 9.5, TEXTO); doc.splitTextToSize(t, AN).forEach((l) => { cabe(5); letra('normal', 9.5, TEXTO).text(l, M, y + 3); y += 4.7; }); y += 3; };
    const r2 = { halign: 'right' };

    const secciones = [];
    const campos = PY.CAMPOS.filter(([k]) => x[k]);
    if (campos.length || x.alcance) secciones.push(['Datos del proyecto', () => {
      parrafo(`A continuación se presentan los datos generales del proyecto ${p.nombre}${x.municipio ? `, ubicado en ${x.municipio}` : ''}${x.cliente ? `, desarrollado por DISMELEC INGENIEROS SAS para ${x.cliente}` : ''}.`);
      if (x.alcance) parrafo(`Alcance: ${x.alcance}`);
      const filas = [];
      for (let i = 0; i < campos.length; i += 2) filas.push([campos[i][1], String(x[campos[i][0]]), campos[i + 1] ? campos[i + 1][1] : '', campos[i + 1] ? String(x[campos[i + 1][0]]) : '']);
      const b = { fontStyle: 'bold', textColor: TINTA, cellWidth: 35 };
      if (filas.length) tabla('Datos generales del proyecto', ['Parámetro', 'Valor', 'Parámetro', 'Valor'], filas, { 0: b, 2: b });
    }]);
    secciones.push(['Resumen de avance', () => {
      const dif = Math.round((r.real - r.plan) * 10) / 10, pts = Math.abs(dif).toLocaleString('es-CO');
      parrafo(r.inicio ? `Con corte al ${PY.fLarga(hoy)}, el proyecto registra un avance real de ${PY.pct(r.real, 1)} frente a ${PY.pct(r.plan, 1)} planeado a la fecha${dif ? `, es decir, ${pts} ${pts === '1' ? 'punto' : 'puntos'} por ${dif > 0 ? 'encima' : 'debajo'} de lo planeado` : ', de acuerdo con lo planeado'}.${r.etapa ? ` La etapa actual es «${r.etapa.nombre}».` : ''}` : `Con corte al ${PY.fLarga(hoy)}, el proyecto registra un avance real de ${PY.pct(r.real, 1)}.`);
      const k = [['Avance real', PY.pct(r.real, 1)], ['Planeado a hoy', PY.pct(r.plan, 1)], ['Entrega estimada', PY.entrega(r)], presu && presu.valor ? ['Presupuesto ejecutado', PY.pct(presu.pct, 1)] : ['Etapas terminadas', `${r.hechas} de ${r.total}`]];
      const an = (AN - 9) / 4;
      cabe(45);
      k.forEach(([t, v], i) => {
        const cx = M + i * (an + 3);
        doc.setFillColor(238, 245, 251).rect(cx, y, an, 18, 'F').setFillColor(...AZUL).rect(cx, y, an, 0.9, 'F');
        letra('normal', 7.5, GRIS).text(t, cx + 3, y + 6); letra('bold', 13.5, MARINO).text(v, cx + 3, y + 13.5);
      });
      y += 24;
      const res = [['Etapa actual', r.etapa ? r.etapa.nombre : r.total ? 'Todo terminado' : '--'], ['Etapas terminadas', `${r.hechas} de ${r.total}`]];
      if (lg.etapas.length) res.push(['Avance de la legalización', PY.pct(PY.avanceReal(lg), 1)]);
      if (presu && presu.valor) res.push(['Presupuesto ejecutado', `${PY.plata(presu.ejec)} de ${PY.plata(presu.valor)}`]);
      if (presu && presu.pagos.length) res.push(['Pagado / saldo por pagar', `${PY.plata(presu.pagado)} / ${PY.plata(presu.saldo)}`]);
      tabla('Indicadores del proyecto', ['Indicador', 'Valor'], res, { 0: { cellWidth: 60, fontStyle: 'bold', textColor: TINTA } });
    }]);
    if (es.length) secciones.push(['Cronograma de obra', async () => {
      parrafo(`El cronograma de obra comprende ${PY.plural(r.total, 'etapa')}, de las cuales ${contar(r.hechas, 'terminada')}.${r.inicio ? ` El proyecto inicia el ${PY.fLarga(r.inicio)} y ${r.abierto ? 'la fecha de entrega está por definir' : `la entrega se estima para el ${PY.fLarga(r.fin)}`}.` : ''}`);
      tabla(`Etapas del proyecto (duración en ${JOR(p)})`, ['Etapa', 'Inicio', 'Fin', 'Duración', 'Avance', 'Estado'], es.map((e) => [e.nombre, PY.fechaDe(e, 'inicio'), PY.fechaDe(e, 'fin'), PY.diasEtapa(e, p.jornada) || '--', PY.pct(e.avance), PY.estadoEtapa(e, hoy).t]), { 3: r2, 4: r2 });
      const g = PY.gantt(p, 900, C), c = PY.curva(p, 900, 300, C);
      if (g) await grafica(g, 'Cronograma del proyecto');
      if (c) await grafica(c, 'Avance real (línea continua) y planeado (línea punteada)');
    }]);
    if (lg.etapas.length) secciones.push(['Legalización ante el operador de red', async () => {
      const rl = PY.resumen(lg), sin = lg.etapas.filter(PY.porDefinir).length;
      parrafo(`La legalización ante ${x.operador || 'el operador de red'} comprende ${PY.plural(rl.total, 'trámite')}, de los cuales ${contar(rl.hechas, 'terminado')}, para un avance de ${PY.pct(rl.real, 1)}.${sin ? ` ${sin === 1 ? 'Un trámite queda' : `${sin} trámites quedan`} por programar, sin fecha prevista por ahora.` : ''}`);
      const nota = lg.etapas.some((e) => e.nota);
      tabla('Trámites de legalización', ['Trámite', 'Radicado', 'Inicio', 'Fin', 'Avance', 'Estado', ...(nota ? ['Nota'] : [])], lg.etapas.map((e) => [e.nombre, e.radicado || '--', PY.fechaDe(e, 'inicio'), PY.fechaDe(e, 'fin'), PY.pct(e.avance), PY.estadoEtapa(e, hoy).t, ...(nota ? [e.nota || ''] : [])]),
        nota ? { 0: { cellWidth: 34 }, 1: { cellWidth: 33 }, 2: { cellWidth: 19 }, 3: { cellWidth: 19 }, 4: { ...r2, cellWidth: 14 }, 5: { cellWidth: 19 }, 6: { fontSize: 7.2 } } : { 4: r2 });
      const g = PY.gantt(lg, 900, C);
      if (g) await grafica(g, 'Cronograma de legalización');
      if (cartas.length) tabla('Cartas, radicados y aprobaciones', ['Fecha', 'Radicado', 'Tipo', 'Asunto', 'Cargado'], cartas.map((q) => [PY.fLarga(q.fecha), q.radicado || '--', PY.SENTIDOS[q.sentido] || '', q.nombre, PY.fLarga(PY.diaDe(q.creado_en))]), { 0: { cellWidth: 21 }, 4: { cellWidth: 21 } });
    }]);
    if (presu && (presu.rubros.length || presu.pagos.length)) secciones.push(['Presupuesto y pagos', async () => {
      parrafo([presu.valor ? `El presupuesto del proyecto es de ${PY.plata(presu.valor)}, del cual se han ejecutado ${PY.plata(presu.ejec)} (${PY.pct(presu.pct, 1)}).` : '', presu.pagos.length ? `A la fecha se registran pagos por ${PY.plata(presu.pagado)}${presu.valor ? ` y queda un saldo de ${PY.plata(presu.saldo)}` : ''}.` : ''].filter(Boolean).join(' ') || 'A continuación se presenta la distribución del presupuesto del proyecto.');
      if (presu.rubros.length) {
        tabla('Presupuesto por rubro', ['Rubro', 'Presupuestado', 'Ejecutado', '% ejecutado'], presu.rubros.map((q) => [q.nombre, PY.plata(q.valor), PY.plata(q.ejecutado), PY.num(q.valor) ? PY.pct(100 * PY.num(q.ejecutado) / PY.num(q.valor), 1) : '--']), { 1: r2, 2: r2, 3: r2 }, ['Total', PY.plata(presu.valor), PY.plata(presu.ejec), PY.pct(presu.pct, 1)]);
        const b = PY.barras(d.presupuesto, 720, C);
        if (b) await grafica(b, 'Ejecutado (oscuro) sobre presupuestado (claro) por rubro');
      }
      if (presu.pagos.length) tabla('Pagos del cliente', ['Concepto', 'Fecha', 'Estado', 'Valor'], presu.pagos.map((q) => [q.concepto, PY.fLarga(q.fecha), q.estado === 'pagado' ? 'Pagado' : 'Pendiente', PY.plata(q.valor)]), { 3: r2 });
    }]);
    if (avances.length) secciones.push(['Registro de avances', async () => {
      parrafo(avances.length > 1 ? `Se presentan ${avances.length > 15 ? `los 15 avances más recientes de ${avances.length} registrados` : `los ${avances.length} avances registrados`}, del más reciente al más antiguo.` : 'Se presenta el avance registrado a la fecha de corte.');
      let quedan = 12; // fotos completas como máximo, para no hacer un PDF gigante
      const an = (AN - 8) / 3, al = an * 0.72;
      // Numerados, del más reciente al más antiguo
      const lista = avances.slice(0, 15).map((a) => { const fotos = (a.fotos || []).slice(0, quedan); quedan -= fotos.length; return { a, fotos }; });
      const num = secciones.findIndex(([t]) => t === 'Registro de avances') + 1;
      for (let k = 0; k < lista.length; k++) {
        const { a, fotos } = lista[k];
        letra('normal', 9.5, TEXTO);
        const nl = Math.min(doc.splitTextToSize(textoAvance(p, a), AN).length, 10);
        cabe((fotos.length ? 22 + al : 16) + nl * 4.7); // título, texto y primera fila de fotos juntos
        letra('bold', 10, MARINO);
        const tl = doc.splitTextToSize(`${num}.${k + 1} ${a.titulo}`, AN);
        doc.text(tl, M, y + 3); y += 1 + tl.length * 4.1;
        letra('normal', 8.5, GRIS).text(fechaEtapa(p, a), M, y + 3); y += 5.5;
        parrafo(textoAvance(p, a));
        for (let i = 0; i < fotos.length; i += 3) {
          cabe(al + 7);
          const fila = await Promise.all(fotos.slice(i, i + 3).map((f) => foto(p, f)));
          fila.forEach((u, j) => {
            if (u) doc.addImage(u, 'JPEG', M + j * (an + 4), y + 1, an, al);
            const t = fotos[i + j].pie;
            if (t) letra('normal', 7.5, GRIS).text(doc.splitTextToSize(t, an)[0], M + j * (an + 4), y + al + 4.5);
          });
          y += al + 7;
        }
        y += 2;
      }
    }]);

    portada({ ante: 'Informe técnico', t1: 'Informe de avance', t2: 'del proyecto', nombre: p.nombre, ...datosPortada(p, hoy),
      sub: `Estado ${enumerar([es.length && 'del cronograma', lg.etapas.length && 'de la legalización ante el operador de red', presu && 'del presupuesto', avances.length && 'de los avances de obra'].filter(Boolean)) || 'del proyecto'}, con corte al ${PY.fLarga(hoy)}.` });

    doc.addPage();
    const ind = indice(secciones.map(([t], i) => `${i + 1}. ${t}`));
    doc.addPage(); y = ARR; // el contenido queda solo en su hoja
    for (let i = 0; i < secciones.length; i++) {
      cabe(56);
      ind.filas[i].pag = doc.getNumberOfPages();
      y = titulo(`${i + 1}. ${secciones[i][0]}`, y);
      await secciones[i][1]();
      y += 2;
    }
    ind.llenar();
    cerrar('Informe de avance', p.nombre);
    PY.bajar(doc.output('blob'), `${PY.archivo(`Informe ${p.nombre} ${hoy}`)}.pdf`);
  }

  // Texto corto bajo el título de un avance: la descripción escrita en el
  // panel o, si está vacía, uno armado con sus datos
  const textoAvance = (p, a) => {
    if (a.texto) return a.texto;
    const e = PY.todas(p).find((x) => x.id === a.etapa), n = (a.fotos || []).length;
    return `Actividad registrada el ${PY.fLarga(a.fecha)}${e ? `, correspondiente a la etapa «${e.nombre}»` : ''}.${n ? ` Se ${n === 1 ? 'presenta 1 foto' : `presentan ${n} fotos`} como soporte.` : ''}`;
  };
  const fechaEtapa = (p, a) => { const e = PY.todas(p).find((x) => x.id === a.etapa); return `${PY.fLarga(a.fecha)}${e ? ` · ${e.nombre}` : ''}`; };
  async function foto(p, f, W, H) {
    try { return await recorte((((await PY.ref(p.id).collection('fotos').doc(f.id).get()).data()) || {}).data || f.mini, W, H); } catch (e) { return recorte(f.mini, W, H); }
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
    const HOJA = { pageSetup: { paperSize: 1, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, headerFooter: { oddFooter: '&L&8DISMELEC INGENIEROS SAS&R&8Página &P de &N' } };
    const hoja = (nombre, cols, filas) => {
      const h = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }], ...HOJA });
      h.columns = cols.map(([header, width, numFmt]) => ({ header, width, style: { font: { name: 'Arial', size: 10 }, ...(numFmt ? { numFmt } : {}) } }));
      filas.forEach((f) => h.addRow(f));
      h.getRow(1).eachCell((c) => { c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
      h.eachRow((f) => f.eachCell((c) => { c.border = { bottom: { style: 'thin', color: { argb: 'FFE3E8EF' } } }; }));
      return h;
    };
    const total = (h, vals) => { const f = h.addRow(vals); f.font = { name: 'Arial', size: 10, bold: true }; };
    const COP = '"$" #,##0', PC = '0.0%', FE = 'dd/mm/yyyy', x = p.datos || {};
    // Primera hoja: membrete, título y ficha
    const h1 = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }], ...HOJA, pageSetup: { ...HOJA.pageSetup, orientation: 'portrait' } });
    h1.columns = [{ width: 32 }, { width: 62 }];
    const banda = (await imagen('assets/img/logo-dismelec-pdf.jpg')) || (await imagen('assets/img/logo-dismelec.png'));
    if (banda) h1.addImage(wb.addImage({ base64: banda.url, extension: 'png' }), { tl: { col: 0, row: 0.3 }, ext: { width: Math.round(58 * banda.w / banda.h), height: 58 } });
    const fila = (n, v, font, alto) => { h1.getRow(n).values = v; h1.getRow(n).font = { name: 'Arial', ...font }; if (alto) h1.getRow(n).height = alto; };
    fila(6, ['INFORME DE AVANCE DEL PROYECTO'], { size: 16, bold: true, color: { argb: 'FF1F4E79' } }, 24);
    fila(7, [p.nombre], { size: 12, bold: true }, 18);
    fila(8, [`Elaborado por DISMELEC INGENIEROS SAS · Corte al ${PY.fLarga(hoy)}`], { size: 9, color: { argb: 'FF6B7784' } });
    [...(x.informe_codigo ? [['Documento', `${x.informe_codigo}${x.informe_version ? ` · Versión ${x.informe_version}` : ''}`]] : []), ['Estado', ESTADOS[p.estado] || ESTADOS.ejecucion], ['Avance real', PY.pct(r.real, 1)], ['Avance planeado a hoy', PY.pct(r.plan, 1)], ['Etapa actual', r.etapa ? r.etapa.nombre : 'Todo terminado'], ['Entrega estimada', PY.entrega(r)],
      ...PY.CAMPOS.filter(([k]) => x[k]).map(([k, t]) => [t, String(x[k])]), ...(x.alcance ? [['Alcance', x.alcance]] : [])].forEach((v, i) => {
      fila(10 + i, v, { size: 10 });
      const a = h1.getCell(10 + i, 1), b = h1.getCell(10 + i, 2), borde = { bottom: { style: 'thin', color: { argb: 'FFCDD6E0' } } };
      a.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF1F4E79' } }; a.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF5FB' } };
      a.border = borde; b.border = borde; a.alignment = { vertical: 'top' }; b.alignment = { vertical: 'top', wrapText: true };
    });
    const w = PY.pesos(p), es = PY.etapasDe(p);
    if (es.length) {
      const h = hoja('Cronograma', [['Etapa', 30], ['Inicio', 12, FE], ['Fin', 12, FE], [`Duración (${JOR(p)})`, 16], ['Peso', 9, PC], ['Avance', 9, PC], ['Estado', 14], ['Responsable', 24], ['Nota', 44]],
        es.map((e, i) => [e.nombre, fecha(e.inicio), fecha(e.fin), PY.diasEtapa(e, p.jornada) || null, w[i], PY.num(e.avance) / 100, PY.estadoEtapa(e, hoy).t, e.responsable || '', e.nota || '']));
      const n = es.length + 1;
      total(h, ['Avance del proyecto', null, null, null, { formula: `SUM(E2:E${n})`, result: 1 }, { formula: `SUMPRODUCT(E2:E${n},F2:F${n})`, result: r.real / 100 }]);
    }
    const lg = PY.legal(p).etapas;
    if (lg.length) hoja('Legalización', [['Trámite', 32], ['Radicado', 18], ['Inicio', 12, FE], ['Fin', 12, FE], [`Duración (${JOR(p)})`, 16], ['Avance', 9, PC], ['Estado', 14], ['Responsable', 24], ['Nota', 44]],
      lg.map((e) => [e.nombre, e.radicado || '', fecha(e.inicio), fecha(e.fin), PY.diasEtapa(e, p.jornada) || null, PY.num(e.avance) / 100, PY.estadoEtapa(e, hoy).t, e.responsable || '', e.nota || '']));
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

  // Álbum: portada y un título numerado por avance, del más reciente al
  // más antiguo, con su fecha, etapa, descripción y fotos (dos por fila)
  async function album(p, d) {
    const fotos = (d.avances || []).flatMap((a) => (a.fotos || []).map((f) => ({ a, f })));
    if (!fotos.length) throw new Error('Sin datos');
    const { doc, H, AN, letra, portada, cerrar, titulo, indice } = await documento();
    const an = (AN - 6) / 2, al = 57, hoy = PY.hoy();
    portada({ ante: 'Avance de obra', t1: 'Registro', t2: 'fotográfico', sub: `${PY.plural(fotos.length, 'foto')} de ${PY.plural((d.avances || []).filter((a) => (a.fotos || []).length).length, 'avance')}, con corte al ${PY.fLarga(hoy)}.`, nombre: p.nombre, ...datosPortada(p, hoy) });
    const lista = d.avances.filter((a) => (a.fotos || []).length);
    doc.addPage();
    const ind = lista.length > 1 ? indice(lista.map((a, i) => `${i + 1}. ${a.titulo}`)) : null;
    if (ind) doc.addPage(); // el contenido queda solo en su hoja
    let y = ARR, nf = 0;
    const cabe = (h) => { if (y + h > H - ABA) { doc.addPage(); y = ARR; } };
    for (let k = 0; k < lista.length; k++) {
      const a = lista[k], texto = (letra('normal', 9.5, TEXTO), doc.splitTextToSize(textoAvance(p, a), AN));
      cabe(24 + Math.min(texto.length, 8) * 4.7 + al); // el título nunca queda solo al final de la hoja
      if (ind) ind.filas[k].pag = doc.getNumberOfPages();
      y = titulo(`${k + 1}. ${a.titulo}`, y);
      letra('bold', 8.5, GRIS).text(fechaEtapa(p, a), M, y + 1.5); y += 5;
      texto.forEach((l) => { cabe(5); letra('normal', 9.5, TEXTO).text(l, M, y + 2.5); y += 4.7; });
      if (texto.length) y += 1;
      for (let i = 0; i < a.fotos.length; i += 2) {
        cabe(al + 6);
        const par = a.fotos.slice(i, i + 2), us = await Promise.all(par.map((f) => foto(p, f, 1000, Math.round(1000 * al / an))));
        par.forEach((f, j) => {
          const x = M + j * (an + 6);
          if (us[j]) doc.addImage(us[j], 'JPEG', x, y, an, al);
          letra('normal', 8, GRIS).text(doc.splitTextToSize(`Foto ${++nf}${f.pie ? `. ${f.pie}` : ''}`, an)[0], x, y + al + 3.8);
        });
        y += al + 8;
      }
      y += 4;
    }
    if (ind) ind.llenar();
    cerrar('Registro fotográfico', p.nombre);
    PY.bajar(doc.output('blob'), `${PY.archivo(`Album ${p.nombre}`)}.pdf`);
  }

  // base: la misma portada y el mismo membrete para otros módulos (propuestas)
  return { pdf, excel, album, base: { documento, mayus, imagen, M, ARR, ABA, MARINO, CELESTE, TINTA, TEXTO, GRIS } };
})();
