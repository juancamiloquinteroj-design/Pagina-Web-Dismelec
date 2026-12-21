// DISMELEC -- lógica compartida de los proyectos de clientes. La usan el
// panel privado (admin-proyectos.js) y el portal (portal-clientes.js), así
// los dos calculan y dibujan EXACTAMENTE lo mismo.
//
// Datos en Firestore (permisos en firestore.rules):
//   proyectos/{id}                     ficha, etapas (obra), legal (trámites de legalización),
//                                      historial, clientes, mostrar
//   proyectos/{id}/secciones/presupuesto   rubros y pagos
//   proyectos/{id}/secciones/interno       notas del equipo (el cliente no las lee)
//   proyectos/{id}/avances/{id}        fecha, título, texto, miniaturas
//   proyectos/{id}/fotos/{id}          foto completa comprimida
//   proyectos/{id}/documentos/{id}[/partes/{n}]   enlace o archivo en partes
//                                      (con `carta:true` son cartas/radicados de legalización)
//   proyectos/{id}/mensajes/{id}       conversación con el cliente
//   buzon/{id}                         avisos de mensajes sin leer
//   config/portal                      bienvenida y plantillas de etapas
const PY = (() => {
  const DIA = 864e5;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const lim = (v, a, b) => Math.min(b, Math.max(a, v));

  // ------------------------------------------------------------ fechas
  const ms = (iso) => { const [a, m, d] = iso.split('-').map(Number); return Date.UTC(a, m - 1, d); };
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const esIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const hoy = () => { const d = new Date(); return iso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); };
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fCorta = (s) => esIso(s) ? `${+s.slice(8)} ${MES[+s.slice(5, 7) - 1]}` : '--';
  const fLarga = (s) => esIso(s) ? `${fCorta(s)} ${s.slice(0, 4)}` : '--';

  // Festivos de Colombia (Ley Emiliani + los que dependen de Pascua)
  const _fest = {};
  function festivos(anio) {
    if (_fest[anio]) return _fest[anio];
    const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4;
    const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433);
    const mesP = Math.floor((h + l - 7 * m + 90) / 25), diaP = (h + l - 7 * m + 33 * mesP + 19) % 32;
    const pascua = Date.UTC(anio, mesP - 1, diaP);
    const lunes = (t) => t + ((8 - new Date(t).getUTCDay()) % 7) * DIA;
    const s = new Set();
    [[1, 1], [5, 1], [7, 20], [8, 7], [12, 8], [12, 25]].forEach(([mm, dd]) => s.add(Date.UTC(anio, mm - 1, dd)));
    [[1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11]].forEach(([mm, dd]) => s.add(lunes(Date.UTC(anio, mm - 1, dd))));
    [-3, -2, 43, 64, 71].forEach((x) => s.add(pascua + x * DIA));
    return (_fest[anio] = s);
  }
  // jornada: 'lv' lunes a viernes, 'ls' lunes a sábado, 'cal' calendario
  const JORNADAS = { lv: 'Días hábiles (lunes a viernes)', ls: 'Lunes a sábado', cal: 'Días calendario' };
  function laborable(t, jor) {
    if (jor === 'cal') return true;
    const d = new Date(t);
    const w = d.getUTCDay();
    if (w === 0 || (w === 6 && jor !== 'ls')) return false;
    return !festivos(d.getUTCFullYear()).has(t);
  }
  const ajustar = (s, jor) => { let t = ms(s); while (!laborable(t, jor)) t += DIA; return iso(t); };
  const siguiente = (s, jor) => ajustar(iso(ms(s) + DIA), jor);
  function finDesde(ini, dias, jor) {
    let t = ms(ajustar(ini, jor)), n = Math.max(1, Math.round(num(dias)) || 1);
    n = Math.min(n, 5000);
    while (n > 1) { t += DIA; if (laborable(t, jor)) n--; }
    return iso(t);
  }
  function dias(ini, fin, jor) { // contando los dos extremos
    if (!esIso(ini) || !esIso(fin) || fin < ini) return 0;
    let n = 0;
    for (let t = ms(ini), f = Math.min(ms(fin), ms(ini) + 20000 * DIA); t <= f; t += DIA) if (laborable(t, jor)) n++;
    return n;
  }

  // ------------------------------------------------------------ avance
  const etapasDe = (p) => (Array.isArray(p.etapas) ? p.etapas : []);
  // Legalización: segunda línea de tiempo, con las mismas reglas que la de
  // obra. No suma al avance físico. `legal(p)` la presenta como un proyecto
  // para reutilizar recorrido, gantt y resumen tal cual.
  const legal = (p) => ({ ...p, etapas: Array.isArray(p.legal) ? p.legal : [], historial: {} });
  const todas = (p) => [...etapasDe(p), ...legal(p).etapas];
  const conFechas = (p) => etapasDe(p).filter((e) => esIso(e.inicio) && esIso(e.fin));
  // Etapa `sinFecha`: depende de otra cosa (p. ej. del avance de la obra). No
  // tiene inicio ni fin; conserva en `dias` su duración estimada.
  const diasEtapa = (e, jor) => dias(e.inicio, e.fin, jor) || Math.max(0, Math.round(num(e.dias)));
  const porDefinir = (e) => !!e.sinFecha && num(e.avance) < 100;
  const fechaDe = (e, campo) => (porDefinir(e) ? 'Por definir' : fLarga(e[campo]));
  const entrega = (r) => (r.abierto ? 'Por definir' : fLarga(r.fin));
  // Peso de cada etapa: el que se escribió; si nadie escribió pesos, la duración.
  function pesos(p) {
    const es = etapasDe(p);
    const hay = es.some((e) => num(e.peso) > 0);
    const v = es.map((e) => hay ? Math.max(0, num(e.peso)) : Math.max(1, diasEtapa(e, p.jornada)));
    const t = v.reduce((a, b) => a + b, 0) || 1;
    return v.map((x) => x / t);
  }
  function avanceReal(p) {
    const w = pesos(p);
    return etapasDe(p).reduce((a, e, i) => a + w[i] * lim(num(e.avance), 0, 100), 0);
  }
  function planEtapa(e, f, jor) {
    if (!esIso(e.inicio) || !esIso(e.fin) || f < e.inicio) return 0;
    if (f >= e.fin) return 100;
    return 100 * dias(e.inicio, f, jor) / Math.max(1, dias(e.inicio, e.fin, jor));
  }
  function avancePlan(p, f) {
    const w = pesos(p);
    return etapasDe(p).reduce((a, e, i) => a + w[i] * planEtapa(e, f, p.jornada), 0);
  }
  function estadoEtapa(e, f) {
    const a = num(e.avance);
    if (a >= 100) return { k: 'ok', t: 'Terminada' };
    if (esIso(e.fin) && f > e.fin) return { k: 'tarde', t: 'Atrasada' };
    if (a > 0) return { k: 'curso', t: 'En curso' };
    if (esIso(e.inicio) && f > e.inicio) return { k: 'tarde', t: 'Sin iniciar' };
    return { k: 'pend', t: e.sinFecha ? 'Por programar' : 'Pendiente' };
  }
  function resumen(p) {
    const f = hoy(), es = etapasDe(p), cf = conFechas(p);
    const real = avanceReal(p), plan = avancePlan(p, f);
    const inicio = cf.length ? cf.map((e) => e.inicio).sort()[0] : null;
    const fin = cf.length ? cf.map((e) => e.fin).sort().pop() : null;
    let i = es.findIndex((e) => num(e.avance) > 0 && num(e.avance) < 100);
    if (i < 0) i = es.findIndex((e) => num(e.avance) < 100);
    // falta programar algo: no hay fecha de entrega ni se puede hablar de atraso
    const abierto = es.some((e) => num(e.avance) < 100 && (!esIso(e.inicio) || !esIso(e.fin)));
    const restan = fin && !abierto ? (f > fin ? -dias(siguiente(fin, p.jornada), f, p.jornada) : dias(f, fin, p.jornada)) : null;
    return { real, plan, dif: real - plan, inicio, fin, abierto, actual: i, etapa: i >= 0 ? es[i] : null, restan, hoy: f,
      hechas: es.filter((e) => num(e.avance) >= 100).length, total: es.length };
  }
  function presupuesto(q) {
    const r = (q && q.rubros) || [], g = (q && q.pagos) || [];
    const valor = r.reduce((a, x) => a + num(x.valor), 0), ejec = r.reduce((a, x) => a + num(x.ejecutado), 0);
    const pagado = g.filter((x) => x.estado === 'pagado').reduce((a, x) => a + num(x.valor), 0);
    return { rubros: r, pagos: g, valor, ejec, pagado, saldo: valor - pagado, pct: valor ? 100 * ejec / valor : 0 };
  }

  const pct = (v, d = 0) => `${num(v).toLocaleString('es-CO', { maximumFractionDigits: d })}%`;
  const plata = (v) => `${num(v) < 0 ? '-' : ''}$ ${Math.abs(Math.round(num(v))).toLocaleString('es-CO')}`;
  const plataM = (v) => Math.abs(num(v)) >= 1e6 ? `$ ${(num(v) / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M` : plata(v);
  const plural = (n, u) => `${n.toLocaleString('es-CO')} ${u}${n === 1 ? '' : 's'}`;

  // Campos de la ficha del proyecto (informe conceptual, sección 8)
  const CAMPOS = [
    ['cliente', 'Cliente / empresa'], ['contrato', 'Contrato u orden'], ['municipio', 'Municipio'],
    ['direccion', 'Dirección'], ['coordenadas', 'Coordenadas'], ['operador', 'Operador de red'],
    ['nodo', 'Nodo / punto de conexión'], ['potencia', 'Potencia'], ['tension', 'Nivel de tensión'],
    ['medicion', 'Tipo de medición'], ['radicado', 'Radicado'], ['retie', 'Estado RETIE'],
    ['responsable', 'Responsable DISMELEC'], ['telefono', 'Teléfono del responsable'],
  ];
  const SECCIONES = [['presupuesto', 'Presupuesto y pagos'], ['avances', 'Avances y fotos'], ['documentos', 'Documentos'], ['mensajes', 'Mensajes']];
  const ve = (p, s) => !p.mostrar || p.mostrar[s] !== false;
  const PLANTILLA = { nombre: 'Proyecto eléctrico completo', etapas: [
    ['Estudios', 10], ['Diseño', 15], ['Aprobación', 20], ['Compras', 20], ['Construcción', 40],
    ['Pruebas', 5], ['Certificación RETIE', 10], ['Energización', 3], ['Cierre', 5],
  ].map(([nombre, d]) => ({ nombre, dias: d })) };

  const PLANTILLA_LEGAL = { nombre: 'Legalización ante el operador de red', tipo: 'legal', etapas: [
    ['Solicitud de factibilidad', 2], ['Respuesta de factibilidad', 10], ['Radicación de diseños', 3], ['Aprobación de diseños', 15],
    ['Inspección y dictamen RETIE', 10], ['Solicitud de conexión', 3], ['Visita del operador de red', 7], ['Instalación de medida', 5], ['Matrícula y cierre', 5],
  ].map(([nombre, d]) => ({ nombre, dias: d })) };

  // ------------------------------------------------------------ gráficas
  // SVG con colores ya resueltos (no variables CSS) para poder
  // descargarlas como PNG y ponerlas en el PDF tal cual.
  const CLARO = { fondo: '#ffffff', tinta: '#0f1720', texto: '#48525e', suave: '#6b7784', linea: '#e3e8ef', pista: '#dbe7f6', azul: '#1976d8', ok: '#1c9a5b', tarde: '#c0392b' };
  const OSCURO = { fondo: '#16202c', tinta: '#eef2f8', texto: '#c3ccd6', suave: '#93a0ae', linea: '#2a3644', pista: '#24405f', azul: '#4a9af0', ok: '#35b877', tarde: '#f08478' };
  const colores = () => document.documentElement.dataset.theme === 'dark' ? OSCURO : CLARO;
  const FUENTE = 'Inter,system-ui,Segoe UI,Arial,sans-serif';
  const svg = (W, H, C, cuerpo, rot) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(rot)}" font-family="${FUENTE}" font-size="11">${cuerpo}</svg>`;
  const corto = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

  function marcasMes(a, b, max) {
    const r = [], A = new Date(a);
    const meses = (new Date(b).getUTCFullYear() - A.getUTCFullYear()) * 12 + new Date(b).getUTCMonth() - A.getUTCMonth() + 1;
    const paso = [1, 2, 3, 6, 12, 24].find((s) => meses / s <= max) || 24;
    for (let y = A.getUTCFullYear(), m = A.getUTCMonth(), i = 0; i < 600; i++, m += paso) {
      const t = Date.UTC(y, m, 1);
      if (t > b) break;
      const d = new Date(t);
      r.push({ t: Math.max(t, a), txt: MES[d.getUTCMonth()] + (d.getUTCMonth() === 0 || !i ? ` ${String(d.getUTCFullYear()).slice(2)}` : '') });
    }
    return r;
  }

  // Avance real en el tiempo: [[ms, %]…] hasta hoy. Desde que el panel empezó a
  // guardar avances manda ese historial; lo anterior se reconstruye con las
  // fechas de las etapas (terminada: de su inicio a su fin; en curso: de su
  // inicio a hoy). Una etapa terminada cuenta desde su fecha aunque el
  // proyecto se haya cargado después.
  function serieReal(p, r) {
    if (!r.inicio || r.hoy < r.inicio) return [];
    const w = pesos(p), es = etapasDe(p);
    const hecho = (f, soloTerminadas) => es.reduce((s, e, i) => {
      const av = lim(num(e.avance), 0, 100);
      if (!av || !esIso(e.inicio) || f < e.inicio || (soloTerminadas && av < 100)) return s;
      const fin = av >= 100 && esIso(e.fin) && e.fin < r.hoy ? e.fin : r.hoy;
      return s + w[i] * (f >= fin ? av : av * dias(e.inicio, f, p.jornada) / Math.max(1, dias(e.inicio, fin, p.jornada)));
    }, 0);
    const h = Object.entries(p.historial || {}).filter(([f]) => esIso(f) && f >= r.inicio && f < r.hoy).sort((m, n) => m[0].localeCompare(n[0]))
      .map(([f, v]) => [f, Math.max(num(v), hecho(f, true))]);
    const hasta = h.length ? h[0][0] : r.hoy, tope = h.length ? h[0][1] : r.real;
    const a = ms(r.inicio), nd = Math.round((ms(hasta) - a) / DIA), paso = Math.max(1, Math.round(nd / 60)), q = nd > 0 ? [[a, 0]] : [];
    for (let d = paso; d < nd; d += paso) q.push([a + d * DIA, Math.min(tope, hecho(iso(a + d * DIA)))]);
    return q.concat(h.map(([f, v]) => [ms(f), v]), [[ms(r.hoy), r.real]]);
  }

  // Curva planeado vs real
  function curva(p, W, H, C) {
    const r = resumen(p);
    if (!r.inicio) return '';
    const L = 34, R = 14, T = 12, B = 24;
    const a = ms(r.inicio), b = Math.max(ms(r.fin), a + DIA, Math.min(ms(r.hoy), ms(r.fin) + 400 * DIA));
    const x = (t) => L + (W - L - R) * (t - a) / (b - a), y = (v) => T + (H - T - B) * (1 - v / 100);
    let s = '';
    [0, 25, 50, 75, 100].forEach((v) => { s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${C.linea}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" fill="${C.suave}">${v}%</text>`; });
    let ult = -99;
    marcasMes(a, b, Math.max(3, Math.floor((W - 60) / 48))).forEach((m) => { if (x(m.t) - ult < 40 || x(m.t) > W - 26) return; ult = x(m.t); s += `<text x="${x(m.t)}" y="${H - 7}" fill="${C.suave}">${m.txt}</text>`; });
    const nd = Math.round((b - a) / DIA), paso = Math.max(1, Math.round(nd / 48)), pts = [];
    for (let d = 0; d < nd; d += paso) pts.push(a + d * DIA);
    pts.push(b);
    const plan = pts.map((t) => [t, avancePlan(p, iso(t))]);
    const reales = serieReal(p, r).map(([t, v]) => [Math.min(t, b), v]);
    const ruta = (q) => q.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    const xh = x(ms(r.hoy));
    if (ms(r.hoy) >= a && ms(r.hoy) <= b) s += `<line x1="${xh}" x2="${xh}" y1="${T}" y2="${H - B}" stroke="${C.suave}" stroke-dasharray="2 3"/>`;
    s += `<path d="${ruta(plan)}" fill="none" stroke="${C.suave}" stroke-width="2" stroke-dasharray="5 4"/>`;
    if (reales.length > 1) s += `<path class="py-traza" pathLength="1" d="${ruta(reales)}" fill="none" stroke="${C.azul}" stroke-width="2.5" stroke-linejoin="round"/>`;
    if (reales.length) {
      const [t, v] = reales[reales.length - 1];
      s += `<circle cx="${x(t)}" cy="${y(v)}" r="4.5" fill="${C.azul}" stroke="${C.fondo}" stroke-width="2"/>`;
    }
    // franjas invisibles para el detalle al pasar el mouse
    const an = (W - L - R) / Math.max(1, pts.length - 1);
    plan.forEach(([t, v]) => {
      const rv = reales.filter((q) => q[0] <= t).pop();
      const tip = `<b>${fLarga(iso(t))}</b><br>Planeado ${pct(v)}${rv && t <= ms(r.hoy) ? `<br>Real ${pct(rv[1])}` : ''}`;
      s += `<g class="py-franja" data-tip="${esc(tip)}"><rect x="${x(t) - an / 2}" y="${T}" width="${an}" height="${H - T - B}" fill="transparent"/><line x1="${x(t)}" x2="${x(t)}" y1="${T}" y2="${H - B}" stroke="${C.azul}" opacity="0"/></g>`;
    });
    return svg(W, H, C, s, 'Avance planeado y real en el tiempo');
  }

  // Ejecutado sobre presupuestado, por rubro
  function barras(q, W, C) {
    const b = presupuesto(q);
    if (!b.rubros.length) return '';
    const alto = 34, H = b.rubros.length * alto + 2, max = Math.max(1, ...b.rubros.map((r) => Math.max(num(r.valor), num(r.ejecutado))));
    let s = '';
    b.rubros.forEach((r, i) => {
      const y = i * alto, v = num(r.valor), e = num(r.ejecutado), pasa = e > v;
      const av = Math.max(2, W * v / max), ae = W * e / max, pc = v ? 100 * e / v : 0;
      const tip = `<b>${esc(r.nombre)}</b><br>Presupuestado ${plata(v)}<br>Ejecutado ${plata(e)}${v ? ` (${pct(pc)})` : ''}<br>${pasa ? 'Excedido' : 'Disponible'} ${plata(Math.abs(v - e))}`;
      s += `<g data-tip="${esc(tip)}"><rect x="0" y="${y}" width="${W}" height="${alto}" fill="transparent"/>
        <text x="0" y="${y + 12}" fill="${C.texto}">${esc(corto(r.nombre, Math.floor((W - 170) / 6)))}</text>
        <text x="${W}" y="${y + 12}" text-anchor="end" fill="${pasa ? C.tarde : C.suave}">${plataM(e)} de ${plataM(v)}${v ? ` · ${pct(pc)}` : ''}${pasa ? ' ▲' : ''}</text>
        <rect x="0" y="${y + 18}" width="${av}" height="9" rx="4" fill="${C.pista}"/>
        ${e > 0 ? `<rect class="py-barra" x="0" y="${y + 18}" width="${Math.max(3, ae)}" height="9" rx="4" fill="${pasa ? C.tarde : C.azul}"/>` : ''}</g>`;
    });
    return svg(W, H, C, s, 'Presupuesto ejecutado por rubro');
  }

  // Cronograma tipo Gantt
  function gantt(p, W, C) {
    const r = resumen(p);
    if (!r.inicio) return '';
    const es = etapasDe(p), alto = 28, T = 22, H = T + es.length * alto + 6;
    const L = W < 560 ? 108 : 190, R = W < 560 ? 8 : 78;
    // en curso y sin fecha final: la barra va de su inicio a hoy
    const abierta = (e) => esIso(e.inicio) && !esIso(e.fin) && num(e.avance) > 0 && e.inicio <= r.hoy, ab = es.filter(abierta);
    const a = Math.min(ms(r.inicio), ...ab.map((e) => ms(e.inicio))), b = Math.max(ms(r.fin), ab.length ? ms(r.hoy) : 0) + DIA, x = (t) => L + (W - L - R) * (t - a) / (b - a);
    let s = '', ult = -99;
    marcasMes(a, b, Math.max(3, Math.floor((W - L - R) / 48))).forEach((m) => {
      s += `<line x1="${x(m.t)}" x2="${x(m.t)}" y1="${T}" y2="${H}" stroke="${C.linea}"/>`;
      if (x(m.t) - ult >= 38 && x(m.t) < W - R - 24) { ult = x(m.t); s += `<text x="${x(m.t) + 3}" y="14" fill="${C.suave}">${m.txt}</text>`; }
    });
    es.forEach((e, i) => {
      const y = T + i * alto, st = estadoEtapa(e, r.hoy), col = st.k === 'ok' ? C.ok : st.k === 'tarde' ? C.tarde : C.azul;
      s += `<text x="0" y="${y + 18}" fill="${C.texto}">${esc(corto(e.nombre, Math.floor(L / 6.4)))}</text>`;
      const abi = abierta(e), fin = abi ? r.hoy : e.fin;
      if (!esIso(e.inicio) || !esIso(fin)) { s += `<text x="${L + 4}" y="${y + 18}" fill="${C.suave}" font-style="italic">${porDefinir(e) ? 'Sin fecha prevista' : st.t}</text>`; return; }
      const x0 = x(ms(e.inicio)), an = Math.max(4, x(ms(fin) + DIA) - x0), av = lim(num(e.avance), 0, 100), d = dias(e.inicio, fin, p.jornada);
      const tip = `<b>${esc(e.nombre)}</b><br>${abi ? `Desde ${fLarga(e.inicio)}, sin fecha final<br>Lleva ${plural(d, 'día')}` : `${fLarga(e.inicio)} a ${fLarga(e.fin)}<br>Tiempo estimado: ${plural(d, 'día')}`}<br>${st.t} · ${pct(av)}`;
      s += `<g data-tip="${esc(tip)}"><rect x="${L}" y="${y}" width="${W - L}" height="${alto}" fill="transparent"/>
        <rect x="${x0}" y="${y + 7}" width="${an}" height="14" rx="4" fill="${C.pista}"/>
        ${av > 0 ? `<rect class="py-barra" x="${x0}" y="${y + 7}" width="${Math.max(3, an * av / 100)}" height="14" rx="4" fill="${col}"/>` : ''}
        ${R > 40 ? `<text x="${W}" y="${y + 18}" text-anchor="end" fill="${C.suave}">${d} d · ${pct(av)}</text>` : ''}</g>`;
    });
    const t = ms(r.hoy);
    if (t >= a && t <= b) s += `<line x1="${x(t)}" x2="${x(t)}" y1="${T - 4}" y2="${H}" stroke="${C.tinta}" stroke-width="1.5"/><text x="${x(t)}" y="${T - 8}" text-anchor="middle" fill="${C.tinta}" font-weight="700" stroke="${C.fondo}" stroke-width="4" paint-order="stroke">Hoy</text>`;
    return svg(W, H, C, s, 'Cronograma del proyecto');
  }

  // Recorrido animado: un punto por etapa, la línea se llena según el avance
  function recorrido(p, sel) {
    const r = resumen(p);
    const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    return `<ol class="py-ruta" style="--n:${r.total}">${etapasDe(p).map((e, i) => {
      const st = estadoEtapa(e, r.hoy), av = lim(num(e.avance), 0, 100), d = diasEtapa(e, p.jornada);
      return `<li class="py-paso ${st.k}${i === r.actual || (av > 0 && av < 100) ? ' actual' : ''}${i === sel ? ' sel' : ''}" style="--i:${i};--av:${av / 100}">
        <button type="button" data-etapa="${i}" aria-pressed="${i === sel}">
          <span class="py-punto"><i>${av >= 100 ? CHECK : av > 0 ? `${Math.round(av)}%` : i + 1}</i></span>
          <strong>${esc(e.nombre)}</strong>
          <small>${esIso(e.inicio) ? (esIso(e.fin) ? `${fCorta(e.inicio)} – ${fCorta(e.fin)}` : `Desde ${fCorta(e.inicio)}`) : porDefinir(e) ? 'Sin fecha prevista' : 'Por definir'}</small>
          <small class="py-est">${st.t}${d ? ` · ${plural(d, 'día')}` : ''}</small>
        </button></li>`;
    }).join('')}</ol>`;
  }

  // ------------------------------------------------------------ utilidades de pantalla
  let tipEl = null;
  function activarTips() {
    if (tipEl) return;
    tipEl = document.createElement('div');
    tipEl.className = 'py-tip';
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
    const mover = (ev) => {
      const g = ev.target.closest && ev.target.closest('[data-tip]');
      if (!g) { tipEl.hidden = true; return; }
      tipEl.innerHTML = g.dataset.tip;
      tipEl.hidden = false;
      const c = tipEl.getBoundingClientRect();
      tipEl.style.left = `${lim(ev.clientX + 14, 6, innerWidth - c.width - 6)}px`;
      tipEl.style.top = `${ev.clientY + 16 + c.height > innerHeight ? ev.clientY - c.height - 10 : ev.clientY + 16}px`;
    };
    document.addEventListener('pointermove', mover);
    document.addEventListener('pointerdown', mover);
    document.addEventListener('scroll', () => { tipEl.hidden = true; }, true);
  }

  function bajar(blob, nombre) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const archivo = (s) => String(s || 'proyecto').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'proyecto';

  // SVG -> PNG (fondo claro, listo para un informe). Con título lleva el logo.
  async function aPng(svgTxt, titulo, leyenda) {
    const logo = titulo ? await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = 'assets/img/logo-dismelec.png'; }) : null;
    return new Promise((ok, mal) => {
      const m = svgTxt.match(/width="([\d.]+)" height="([\d.]+)"/), W = +m[1], H = +m[2], M = 20, E = titulo ? 56 : 0, LW = logo ? 104 : 0, LH = logo ? LW * logo.naturalHeight / logo.naturalWidth : 0, k = 2;
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas');
        c.width = (W + 2 * M) * k; c.height = (H + 2 * M + E) * k;
        const g = c.getContext('2d');
        g.scale(k, k);
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        if (titulo) { g.fillStyle = CLARO.tinta; g.font = `700 15px ${FUENTE}`; g.fillText(titulo, M, M + 12, W - LW - 16); }
        if (leyenda) { g.fillStyle = CLARO.suave; g.font = `12px ${FUENTE}`; g.fillText(leyenda, M, M + 31, W - LW - 16); }
        if (logo) { g.imageSmoothingQuality = 'high'; g.drawImage(logo, M + W - LW, M - 6, LW, LH); g.fillStyle = '#1f4e79'; g.fillRect(M, M + 40, W, 1.5); }
        g.drawImage(im, M, M + E, W, H);
        c.toBlob((b) => b ? ok({ blob: b, url: c.toDataURL('image/png'), w: W + 2 * M, h: H + 2 * M + E }) : mal(new Error('No se pudo crear la imagen.')), 'image/png');
      };
      im.onerror = () => mal(new Error('No se pudo crear la imagen.'));
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgTxt);
    });
  }

  // La versión (?v=) con que el HTML pidió este archivo va también en los que se cargan después
  const VER = ((document.currentScript && document.currentScript.src) || '').split('?')[1] || '';
  const _libs = {};
  const libreria = (ruta) => _libs[ruta] || (_libs[ruta] = new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = VER ? `${ruta}?${VER}` : ruta; s.onload = ok;
    s.onerror = () => { delete _libs[ruta]; mal(new Error('No se pudo cargar el generador. Revisa tu conexión.')); };
    document.head.appendChild(s);
  }));

  const fotoSegura = (u) => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u || '') ? u : '';
  const enlaceSeguro = (u) => /^https:\/\//i.test(u || '') ? u : '';
  const tam = (b) => b >= 1048576 ? `${(b / 1048576).toLocaleString('es-CO', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

  // ------------------------------------------------------------ cartas y radicados
  const SENTIDOS = { enviada: 'Enviada al operador', recibida: 'Respuesta del operador', aprobacion: 'Documento de aprobación' };
  const esCarta = (x) => x.carta === true;
  const diaDe = (f) => { const d = f && f.toDate ? f.toDate() : null; return d ? iso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) : ''; };
  // `acciones(carta)` devuelve los botones de cada fila (cambian entre panel y portal)
  const cartasHtml = (p, docs, acciones) => {
    const l = (docs || []).filter(esCarta), t = legal(p).etapas;
    return l.length ? `<table class="pc-tabla"><thead><tr><th>Fecha</th><th>Radicado</th><th>Tipo</th><th>Asunto</th><th>Trámite</th><th>Cargado</th><th></th></tr></thead><tbody>${l.map((x) => `<tr><td>${fLarga(x.fecha)}</td><td><b>${esc(x.radicado || '--')}</b></td><td><span class="py-chip ${x.sentido === 'recibida' || x.sentido === 'aprobacion' ? 'ok' : 'curso'}">${SENTIDOS[x.sentido] || SENTIDOS.enviada}</span></td><td>${esc(x.nombre)}</td><td>${esc((t.find((e) => e.id === x.tramite) || {}).nombre || '--')}</td><td>${fLarga(diaDe(x.creado_en))}</td><td class="n">${acciones(x)}</td></tr>`).join('')}</tbody></table>` : '<p class="py-vacio">Todavía no hay cartas ni radicados cargados.</p>';
  };

  // ------------------------------------------------------------ mensajes
  const ref = (id) => dismelecDb.collection('proyectos').doc(id);
  const hora = (f) => {
    const d = f && f.toDate ? f.toDate() : new Date();
    return `${d.getDate()} ${MES[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}, ${d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}`;
  };
  // puedeBorrar(m): si ese mensaje lleva el botón Borrar
  const mensajesHtml = (lista, soyEquipo, puedeBorrar = () => false) => lista.length ? lista.map((m) => {
    const equipo = m.rol === 'admin';
    const stk = typeof STK !== 'undefined' && STK.de(m.texto);
    return `<div class="py-msj${equipo === soyEquipo ? ' mio' : ''}">${stk ? `<div class="py-msj-c stk">${STK.img(stk)}</div>` : `<div class="py-msj-c">${esc(m.texto)}</div>`}<small>${esc(equipo ? `${m.nombre} · DISMELEC` : m.nombre)} · ${hora(m.fecha)}${puedeBorrar(m) ? ` · <button type="button" class="py-borrar" data-msj-borrar="${esc(m.id)}">Borrar</button>` : ''}</small></div>`;
  }).join('') : '<p class="py-vacio">Todavía no hay mensajes.</p>';
  async function enviarMensaje(pid, texto, yo) {
    const ahora = firebase.firestore.FieldValue.serverTimestamp(), lote = dismelecDb.batch();
    lote.set(ref(pid).collection('mensajes').doc(), { texto, autor: yo.uid, nombre: yo.nombre, rol: yo.rol, fecha: ahora });
    lote.set(dismelecDb.collection('buzon').doc(pid), yo.rol === 'admin' ? { au: ahora } : { cu: ahora, ct: (typeof STK !== 'undefined' ? STK.resumen(texto) : texto).slice(0, 120) }, { merge: true });
    await lote.commit();
  }
  // Quita también el extracto del aviso. `ct` alterna entre '' y ' ' para que
  // cada borrado sea un cambio y el panel vuelva a contar los mensajes.
  async function borrarMensaje(pid, id, buzon) {
    const lote = dismelecDb.batch();
    lote.delete(ref(pid).collection('mensajes').doc(id));
    lote.set(dismelecDb.collection('buzon').doc(pid), { ct: buzon && buzon.ct === '' ? ' ' : '' }, { merge: true });
    await lote.commit();
  }
  const marca = (t) => t && t.toMillis ? t.toMillis() : 0;
  // "Leído" guarda la hora del último mensaje visto (no la hora actual):
  // así un mensaje que llegue mientras se guarda la marca no queda tapado.
  const sinLeerEquipo = (b) => marca(b.cu) > marca(b.al);
  const sinLeerCliente = (b) => marca(b.au) > marca(b.cl);

  async function bajarDocumento(pid, d) {
    const s = await ref(pid).collection('documentos').doc(d.id).collection('partes').get();
    const partes = s.docs.sort((a, b) => +a.id - +b.id).map((x) => x.data().b.toUint8Array());
    if (partes.length !== d.partes) throw new Error('El archivo está incompleto.');
    bajar(new Blob(partes, { type: d.tipo || 'application/octet-stream' }), d.archivo || d.nombre);
  }

  return { esc, num, lim, ms, iso, esIso, hoy, fCorta, fLarga, JORNADAS, ajustar, siguiente, finDesde, dias, diasEtapa, porDefinir, fechaDe, entrega, festivos, pesos, avanceReal, avancePlan,
    estadoEtapa, resumen, presupuesto, pct, plata, plataM, plural, CAMPOS, SECCIONES, ve, PLANTILLA, PLANTILLA_LEGAL, legal, todas, CLARO, colores, serieReal, curva, barras, gantt, recorrido,
    svg, activarTips, bajar, archivo, aPng, libreria, fotoSegura, enlaceSeguro, tam, ref, hora, mensajesHtml, enviarMensaje, borrarMensaje, sinLeerEquipo, sinLeerCliente, bajarDocumento, SENTIDOS, esCarta, diaDe, cartasHtml, etapasDe };
})();
