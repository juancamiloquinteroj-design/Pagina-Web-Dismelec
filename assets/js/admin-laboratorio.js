// DISMELEC -- módulo "Laboratorio Eléctrico": calculadoras con las tablas de la
// NTC 2050 (lab-normas.js). No guarda nada en Firestore; lo último escrito en cada
// calculadora queda en el navegador (localStorage) para no volver a digitarlo.
const PLAB = (() => {
  const E = (s) => PY.esc(s), $ = (id) => document.getElementById(id);
  const TABS = [
    ['circuitos', 'Salidas y circuitos'], ['tabla', 'Tabla 310-16'], ['ductos', 'Ductos'],
    ['tierra', 'Tierra de equipos'], ['acometida', 'Tierra de acometida'],
  ];
  const GUARDA = 'dismelec-lab';
  const BASE = {
    cond: { mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, ducto: 'pvc40', caidaMax: 3 },
    carga: { p: 10, unidad: 'kW', fases: '3', v: 220, fp: 0.9, continua: true, neutro: true, largo: '', par: 'auto' , cond: { mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, ducto: 'pvc40', caidaMax: 3 }},
    motor: { hp: '10', fases: '3', v: 220, prot: 'breaker', fs: true, largo: '', par: 'auto' , cond: { mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, ducto: 'pvc40', caidaMax: 3 }},
    acom: { p: 100, unidad: 'kVA', fases: '3', v: 220, fp: 0.9, neutro: true, largo: '', par: 'auto' , cond: { mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, ducto: 'pvc40', caidaMax: 3 }},
    trafo: { kva: 112.5, kv1: 13.2, v2: 220, fases: '3', z: 4, largo: '', par: 'auto' , cond: { mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, ducto: 'pvc40', caidaMax: 3 }},
    motores: { lista: '10, 5, 3', fases: '3', v: 220, prot: 'breaker', otras: 0, largo: '', par: 'auto' , cond: { mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, ducto: 'pvc40', caidaMax: 3 }},
    capac: { modo: 'dim', pkw: 100, fp1: 0.8, fp2: 0.95, pasos: 4, kvar: 30, fases: '3', v: 220, largo: '', par: 'auto' , cond: { mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, ducto: 'pvc40', caidaMax: 3 }},
    mt: { kva: 500, kv: 13.2, mat: 'cu', largo: 300, icc: 8, t: 0.5, fp: 0.9, caidaMax: 2 },
    tabla: { ver: 'ambos', tamb: 30, n: 3, buscar: '' },
    ductos: { tipo: 'pvc40', filas: [{ n: 3, k: '8', tipo: 'thhn' }, { n: 1, k: '10', tipo: 'desnudo' }], ban: { tipo: 'escalera', cable: 'mono', alto: 100, filas: [{ n: 6, k: '500', tipo: 'thhn', fn: 'fase', d: '' }, { n: 2, k: '4/0', tipo: 'thhn', fn: 'tierra', d: '' }] } },
    tierra: { prot: 60, mat: 'cu' },
    acometida: { modo: 'conductor', k: '2/0', mat: 'cu', paralelo: 1, i: 150, aisl: '75', tamb: 30 },
  };
  let tab = 'circuitos', S = leer();
  function leer() { try { const g = JSON.parse(localStorage.getItem(GUARDA) || '{}'); return Object.fromEntries(Object.entries(BASE).map(([k, v]) => { const o = { ...JSON.parse(JSON.stringify(v)), ...(g[k] || {}) }; if (v.cond) o.cond = { ...v.cond, ...(g.cond || {}), ...((g[k] || {}).cond || {}) }; return [k, o]; })); } catch (e) { return JSON.parse(JSON.stringify(BASE)); } }
  const guardar = () => { try { localStorage.setItem(GUARDA, JSON.stringify(S)); } catch (e) { /* sin espacio: no importa */ } };

  // ---- formato
  const N = (v, d = 2) => (v == null || !Number.isFinite(+v) ? '—' : (+v).toLocaleString('es-CO', { maximumFractionDigits: d }));
  const A = (v, d = 1) => `${N(v, d)} A`;
  const cal = (k) => LAB.etiqueta(k);
  const mm = (k) => { const c = LAB.T.find((x) => x.k === k); return c ? `${N(c.mm2, 2)} mm²` : ''; };
  const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

  // ---- controles
  const sel = (k, op, v) => `<select data-k="${k}">${op.map(([a, b]) => `<option value="${E(a)}"${String(a) === String(v) ? ' selected' : ''}>${E(b)}</option>`).join('')}</select>`;
  const inp = (k, v, x = '') => `<input type="number" data-k="${k}" value="${E(v)}" step="any" ${x}>`;
  const campo = (t, h, ayuda = '') => `<label class="lab-c"${ayuda ? ` title="${E(ayuda)}"` : ''}><span>${t}</span>${h}</label>`;
  const chk = (k, v, t) => `<label class="lab-chk"><input type="checkbox" data-k="${k}"${v ? ' checked' : ''}> ${t}</label>`;
  const OP = {
    mat: [['cu', 'Cobre'], ['al', 'Aluminio']],
    aisl: [['60', '60 °C (TW, UF)'], ['75', '75 °C (THW, THWN, XHHW)'], ['90', '90 °C (THHN, THWN-2, XHHW-2)']],
    term: [['auto', 'Automático (110-14(c))'], ['60', '60 °C'], ['75', '75 °C']],
    fases: [['1', 'Monofásico'], ['3', 'Trifásico']],
  };
  const fila = (t, v, sub = '') => `<div class="lab-r"><span>${t}</span><strong>${v}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const nota = (t, mala) => `<p class="lab-nota${mala ? ' mala' : ''}">${t}</p>`;

  // ---------------------------------------------------------------- circuitos: carga general y motor lado a lado
  const DCORTO = { pvc40: 'PVC Sch 40', pvc80: 'PVC Sch 80', emt: 'EMT', imc: 'IMC', rmc: 'RMC galvanizado' };
  let CUR = null; const CC = () => CUR || BASE.carga.cond;
  const condiciones = (k) => { const c = S[k].cond, q = (x) => `${k}.cond.${x}`; return `<div class="lab-sec lab-sec-2">Instalación</div><div class="lab-f lab-f-c">
    ${campo('Material', sel(q('mat'), OP.mat, c.mat))}${campo('Aislamiento', sel(q('aisl'), [['60', '60 °C · TW'], ['75', '75 °C · THW, THWN'], ['90', '90 °C · THHN, XHHW-2']], c.aisl), 'Columna de la tabla 310-16.')}
    ${campo('Terminales', sel(q('term'), [['auto', 'Automático'], ['60', '60 °C'], ['75', '75 °C']], c.term), 'Automático: 60 °C hasta 100 A o calibres 14 a 1 AWG; 75 °C por encima (110-14(c)). Si el equipo está marcado 75 °C, escoge 75 °C.')}
    ${campo('T. ambiente °C', inp(q('tamb'), c.tamb, 'min="0" max="85"'))}${campo('Portadores en ducto', inp(q('n'), c.n, 'min="1" step="1"'), 'Conductores que llevan corriente en la misma canalización. La tierra no cuenta.')}
    ${campo('Ducto', sel(q('ducto'), Object.keys(LAB.DUCTOS).map((x) => [x, DCORTO[x] || x]), c.ducto))}${campo('Caída máx. %', inp(q('caidaMax'), c.caidaMax, 'min="0.5" max="10"'), 'NTC 2050: 3 % en ramales, 5 % en total.')}</div>`; };

  // Conductor final: por capacidad y, si se da la longitud, por caída de tensión; tierra y ducto
  // par: 'auto' o número de conductores por fase. En paralelo: 1/0 o mayor (310-4), cada juego en su ducto.
  const MAX_UNO = LAB.T.findIndex((z) => z.k === '500');
  function uno({ id, ic, prot, fases, v, largo, excluir240, n, motor, fp }) {
    if (motor) prot = undefined; // 430-52: la protección del motor puede ser mayor que la capacidad del conductor
    const c = CC(), mat = c.mat, x = LAB.conductor({ i: id / n, prot: prot && n > 1 ? prot / n : prot, mat, aisl: c.aisl, term: c.term, tamb: num(c.tamb), n: Math.max(1, Math.round(num(c.n))), excluir240: excluir240 || n > 1, minimo: n > 1 ? '1/0' : '14' });
    if (!x) return null;
    const q = { i: ic / n, v, fases, mat, largo, fp: fp || 0.85, ducto: c.ducto };
    let k = x.c.k, d = largo ? LAB.caida({ ...q, k }) : null, porCaida = false;
    if (d && d.pct > num(c.caidaMax) + 1e-9) { const o = LAB.porCaida({ ...q, k }, num(c.caidaMax) || 3); if (o) { k = o.c.k; d = o; porCaida = true; } else return null; }
    return { x, k, d, porCaida, cst: LAB.caida({ ...q, k, largo: 0 }) };
  }
  function resolver(p) {
    let par = p.par === 'auto' ? 0 : Math.max(1, Math.round(num(p.par))), u = null;
    if (par) u = uno({ ...p, n: par });
    else for (par = 1; par <= 12; par++) { u = uno({ ...p, n: par }); if (u && LAB.T.findIndex((z) => z.k === u.k) <= MAX_UNO) break; }
    if (!u) return null;
    const { hilos } = p, prot = p.sinTierra ? null : p.prot, c = CC(), mat = c.mat;
    let { x, k, d, porCaida, cst } = u;
    const ix = (q) => LAB.T.findIndex((z) => z.k === q), te = prot && LAB.tierraEquipos(prot);
    let tk = te && (mat === 'al' ? te.al : te.cu);
    if (tk && porCaida) { const need = LAB.T[ix(tk)].cmil * (LAB.T[ix(k)].cmil / x.c.cmil), t2 = LAB.T.find((z) => z.cmil >= need - 1); if (t2) tk = t2.k; } // 250-122(b)
    if (tk && ix(tk) > ix(k)) tk = k; // 250-122(a)
    const filas = [{ n: hilos, k, tipo: 'thhn' }, ...(tk ? [{ n: 1, k: tk, tipo: 'thhn' }] : [])].filter((f) => LAB.CALIB_D.includes(f.k));
    const du = LAB.ducto({ tipo: c.ducto, filas });
    // Capacidad del calibre final con sus factores de corrección (temperatura y agrupamiento)
    const cap = LAB.capacidad(LAB.T[ix(k)], { mat, aisl: c.aisl, term: c.term, tamb: num(c.tamb), n: Math.max(1, Math.round(num(c.n))), i: (p.motor ? p.id : p.prot || p.id) / par });
    // Potencia que lleva el circuito (para el % de pérdidas)
    const pw = (p.fases === 3 ? Math.sqrt(3) : 1) * p.v * p.ic * (p.fp || 0.85);
    return { x, k, d, porCaida, tk, du: du.elegido, par, cap, cst, pw, fp: p.fp || 0.85 };
  }
  const mat = () => (CC().mat === 'al' ? 'Al' : 'Cu');
  const AISL = { 60: 'TW 60 °C', 75: 'THW 75 °C', 90: 'THHN 90 °C' };
  const u = (q) => `${q}${(LAB.T.find((z) => z.k === q) || {}).kcmil ? ' kcmil' : ' AWG'}`;
  const ixT = (q) => LAB.T.findIndex((z) => z.k === q);
  // Cuadro de resultados: una fila por elemento, con el mismo color que en el unifilar
  const spec = (cls, t, v, sub = '') => `<div class="lab-sp lab-sp-${cls}"><i></i><span>${t}</span><strong>${v}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;

  // Diagrama unifilar vertical (símbolos IEC), armado por pasos de arriba hacia abajo:
  // bus · q (interruptor) · fus (fusible) · km (contactor) · f1 (relé) · trafo · med (medidor) · cable · fin (carga, motor, tablero, ccm, banco, trafo) · electrodo
  function unifilar(pasos) {
    const X = 66, TX = 112, W = 340, t = (x, y, s, c = '', a = 'start') => `<text x="${x}" y="${y}" text-anchor="${a}" class="${c}">${E(s)}</text>`;
    const ln = (x1, y1, x2, y2, c = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${c ? ` class="${c}"` : ''}/>`;
    const gnd = (x, y) => `<g class="lab-d-gnd">${ln(x - 10, y, x + 10, y)}${ln(x - 6, y + 5, x + 6, y + 5)}${ln(x - 2, y + 10, x + 2, y + 10)}</g>`;
    const rot = (y, p, c) => t(TX, y, p.tag || '', `lab-d-tag ${c}`) + t(TX, y + 14, p.v || '', 'lab-d-v') + (p.sub ? t(TX, y + 27, p.sub, 'lab-d-sub') : '');
    let s = '', y = 0, tierra = null;
    for (const p of pasos) {
      if (p.t === 'bus') { s += `<rect x="14" y="22" width="120" height="7" rx="2" class="lab-d-bus"/>${t(14, 14, p.tag, 'lab-d-tag')}${t(14 + p.tag.length * 8 + 6, 14, p.sub || '', 'lab-d-sub')}`; y = 29; }
      else if (p.t === 'q') { s += ln(X, y, X, y + 23) + `<g class="lab-d-q">${ln(X - 5, y + 18, X + 5, y + 28)}${ln(X + 5, y + 18, X - 5, y + 28)}${ln(X, y + 59, X + 15, y + 27)}</g>` + ln(X, y + 59, X, y + 75) + rot(y + 33, p, 'lab-c-q'); y += 75; }
      else if (p.t === 'fus') { s += ln(X, y, X, y + 12) + `<g class="lab-d-q"><rect x="${X - 6}" y="${y + 12}" width="12" height="32" rx="2"/>${ln(X, y + 12, X, y + 44)}</g>` + ln(X, y + 44, X, y + 58) + rot(y + 22, p, 'lab-c-q'); y += 58; }
      else if (p.t === 'km') { s += `<g class="lab-d-km"><path d="M${X - 5} ${y + 10} a5 5 0 0 0 10 0"/>${ln(X, y + 44, X + 15, y + 12)}</g>` + ln(X, y, X, y + 10) + ln(X, y + 44, X, y + 58) + rot(y + 24, p, 'lab-c-km'); y += 58; }
      else if (p.t === 'f1') { s += `<g class="lab-d-km"><rect x="${X - 13}" y="${y}" width="26" height="24" rx="3"/><path d="M${X - 8} ${y + 12} h4 v-6 h8 v12 h4" class="lab-d-fino"/></g>` + ln(X, y + 24, X, y + 38) + rot(y + 9, p, 'lab-c-km'); y += 38; }
      else if (p.t === 'trafo') { s += ln(X, y, X, y + 6) + `<g class="lab-d-tr"><circle cx="${X}" cy="${y + 20}" r="14"/><circle cx="${X}" cy="${y + 40}" r="14"/></g>` + ln(X, y + 54, X, y + 64) + rot(y + 22, p, 'lab-c-tr'); y += 64; }
      else if (p.t === 'med') { s += ln(X, y, X, y + 8) + `<circle cx="${X}" cy="${y + 22}" r="14" class="lab-d-med"/>${t(X, y + 25, 'kWh', 'lab-d-kwh', 'middle')}` + ln(X, y + 36, X, y + 46) + rot(y + 14, p, 'lab-c-med'); y += 46; }
      else if (p.t === 'cable') {
        const h = Math.max(96, p.lineas.length * 15 + 26), y2 = y + h;
        s += ln(X, y, X, y2, p.mt ? 'lab-d-cable lab-d-mt' : 'lab-d-cable') + ln(X - 7, y + 30, X + 7, y + 22, 'lab-d-cable-f') + t(X - 12, y + 30, String(p.n), 'lab-d-n', 'end');
        if (p.tierra) { s += ln(30, y + 8, X, y + 8, 'lab-d-tierra'); tierra = y + 8; }
        p.lineas.forEach(([s2, c], j) => { s += t(TX, y + 18 + j * 15, s2, c); });
        y = y2;
      } else if (p.t === 'fin') {
        const k = p.forma;
        if (k === 'motor') s += `<circle cx="${X}" cy="${y + 24}" r="22" class="lab-d-load"/>${t(X, y + 27, 'M', 'lab-d-m', 'middle')}${t(X, y + 39, p.fases === 3 ? '3~' : '1~', 'lab-d-sub', 'middle')}`;
        else if (k === 'trafo') s += `<g class="lab-d-tr"><circle cx="${X}" cy="${y + 14}" r="14"/><circle cx="${X}" cy="${y + 34}" r="14"/></g>`;
        else if (k === 'banco') s += `<g class="lab-d-cap">${ln(X - 16, y + 10, X + 16, y + 10)}${ln(X - 16, y + 18, X + 16, y + 18)}${ln(X, y + 18, X, y + 34)}</g>${gnd(X, y + 34)}`;
        else if (k === 'tablero' || k === 'ccm') s += `<rect x="${X - 26}" y="${y}" width="52" height="44" rx="5" class="lab-d-load"/>${k === 'ccm' ? t(X, y + 27, 'CCM', 'lab-d-tag', 'middle') : `${ln(X - 16, y + 14, X + 16, y + 14, 'lab-d-gruesa')}${ln(X - 10, y + 14, X - 10, y + 32)}${ln(X, y + 14, X, y + 32)}${ln(X + 10, y + 14, X + 10, y + 32)}`}`;
        else s += `<rect x="${X - 24}" y="${y}" width="48" height="40" rx="5" class="lab-d-load"/>${ln(X - 14, y + 30, X + 14, y + 10, 'lab-d-fino')}`;
        s += t(TX, y + 20, p.v, 'lab-d-v') + t(TX, y + 34, p.sub || '', 'lab-d-sub');
        if (tierra != null) s += ln(30, tierra, 30, y + 30, 'lab-d-tierra') + gnd(30, y + 30);
        y += 50;
      } else if (p.t === 'electrodo') {
        s += ln(X, y - 6, X, y + 14, 'lab-d-gec') + gnd(X, y + 14) + t(TX, y + 8, p.tag, 'lab-d-tag lab-c-t') + t(TX, y + 22, p.v, 'lab-d-v lab-c-t') + (p.sub ? t(TX, y + 35, p.sub, 'lab-d-sub') : '');
        y += 44;
      }
    }
    return `<svg class="lab-diag" viewBox="0 0 ${W} ${y + 8}" role="img" aria-label="Diagrama unifilar">${s}</svg>`;
  }
  // Líneas del cable de baja tensión para el diagrama
  // Designación corta del cable, como en los planos: 3x2/0 F+1x2/0 N+1x2 T (en paralelo: 2x(...))
  const cableCorto = (r, hilos, neutro, tierra) => { const j = `${hilos}x${r.k} F${neutro ? `+1x${r.k} N` : ''}${tierra ? `+1x${tierra} T` : ''}`; return r.par > 1 ? `${r.par}x(${j})` : j; };
  function lineasCable(r, hilos, neutro, tierra, largo, prot) {
    return [[cableCorto(r, hilos, neutro, tierra), 'lab-d-v'],
      ...(r.du ? [[`Tubería ${r.par > 1 ? `${r.par}x` : ''}${r.du.t}" ${DCORTO[CC().ducto] || ''}`, 'lab-d-sub']] : []),
      ...(prot ? [[`Protección ${prot}`, 'lab-d-sub']] : []),
      ...(largo ? [[`${N(largo, 0)} m`, 'lab-d-sub']] : [])];
  }
  const parOp = [['auto', 'Automático'], ...[1, 2, 3, 4, 5, 6, 8].map((n) => [String(n), String(n)])];
  const ductoTxt = (r) => (r.du ? `${r.par > 1 ? `${r.par} ductos de ` : 'Ducto '}${r.du.t}" ${DCORTO[CC().ducto] || ''}` : '');
  const resultado = (diag, filas) => `<div class="lab-sec">Resultado</div><div class="lab-res2"><div class="lab-diag-box">${diag}</div><div class="lab-sps">${filas}</div></div>`;
  // Resultado sencillo: tabla de una fila (potencia, corriente...) y debajo el calibre en notación de plano
  const tablaR = (cols) => `<table class="lab-tb"><thead><tr>${cols.map(([t]) => `<th>${t}</th>`).join('')}</tr></thead><tbody><tr>${cols.map(([, v, sub, av]) => `<td${av ? ' class="av"' : ''}>${v}${sub ? `<small>${sub}</small>` : ''}</td>`).join('')}</tr></tbody></table>`;
  const calibre = (txt, sub, filas, pie = '') => `<div class="lab-cal"><span class="lab-cal-t">Calibre</span><strong>${E(txt)}</strong><small>${sub}</small><dl>${filas.filter(Boolean).map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}${c ? `<small>${c}</small>` : ''}</dd></div>`).join('')}</dl>${pie}</div>`;
  const salida = (diag, tabla, cal) => `<div class="lab-sec">Resultado</div><div class="lab-res3">${tabla}<div class="lab-diag-box">${diag}</div>${cal}</div>`;
  const caidaCol = (r, max = num(CC().caidaMax)) => ['Caída', r.d && r.d.pct != null ? `${N(r.d.pct, 2)} %` : '—', r.d ? (r.porCaida ? 'calibre subido' : `máx. ${N(max, 1)} %`) : 'sin longitud', r.porCaida];
  // Pérdidas I²R del juego completo (R c.a. de la tabla 9) y su % frente a la potencia que lleva
  const perdCol = (r) => (r.d && r.d.w != null ? ['Pérdidas', `${N((r.d.w * r.par) / 1000, 2)} kW`, r.pw > 0 ? `${N((r.d.w * r.par * 100) / r.pw, 2)} % · I²R` : 'I²R'] : ['Pérdidas', '—', 'sin longitud']);
  // Capacidad del calibre con sus factores: 310-16 × temperatura × agrupamiento (y el tope de los terminales)
  const factores = (r) => { const c = r.cap; if (!c) return null; const tope = c.lim < c.corr - 1e-9;
    return ['Capacidad', `${A(c.final * r.par, 1)}${r.par > 1 ? ` (${r.par}x${A(c.final, 1)})` : ''}`, `${c.base} A × ${c.f1.toFixed(2).replace(".", ",")} temp. ${N(num(CC().tamb), 0)} °C × ${c.f2.toFixed(2).replace(".", ",")} agrup. ${Math.max(1, Math.round(num(CC().n)))} cond.${tope ? ` · limitada a ${c.lim} A por terminales de ${c.tt} °C` : ''}`]; };
  // Constantes del conductor que usa el cálculo
  const constRow = (r) => (r.cst ? ['Constantes', `R ${N(r.cst.r, 3)} · X ${N(r.cst.x, 3)} Ω/km`, `Zef ${N(r.cst.zef, 3)} Ω/km a FP ${N(r.fp, 2)} · K ${N(r.cst.kReg / Math.max(1, r.par), 6)} %/kVA·m · tabla ${r.cst.tabla}${/emt|imc|rmc/.test(CC().ducto) ? ' (ducto de acero)' : ' (ducto PVC)'}`] : null);
  const extras = (r) => [factores(r), constRow(r)];
  const tuberia = (r) => ['Tubería', r.du ? `${r.par > 1 ? `${r.par}x` : ''}${r.du.t}" ${DCORTO[CC().ducto] || ''}` : 'No cabe en la tabla', r.du ? `llenado ${N(r.du.pct, 0)} %${r.par > 1 ? ' c/u' : ''}` : ''];
  const subCal = (r) => `${mat()} ${AISL[CC().aisl] || ''} · ${mm(r.k)}${r.par > 1 ? ' por conductor' : ''}${r.porCaida ? ' · subido por caída de tensión' : ''}`;
  const caidaSpec = (r, max = num(CC().caidaMax)) => (!r.d ? spec('no', 'Caída de tensión', '—', 'Escribe la longitud para revisarla')
    : spec(r.porCaida ? 'av' : 'ok', 'Caída de tensión', `${N(r.d.pct, 2)} %`, r.porCaida ? `Se subió el calibre para no pasar de ${N(max, 1)} %` : `Cumple (máx. ${N(max, 1)} %)`));
  const condSpec = (r, t = 'Conductor de fase') => spec('c', t, u(r.k), `${r.par > 1 ? `${r.par} por fase · ` : ''}${mm(r.k)} · ${mat()} ${AISL[CC().aisl] || ''}`);
  const ductoSpec = (r) => spec('du', 'Ducto', r.du ? `${r.du.t}"` : '—', r.du ? `${r.par > 1 ? `${r.par} ductos · ` : ''}${DCORTO[CC().ducto] || ''} · llenado ${N(r.du.pct, 0)} %${r.par > 1 ? ' c/u' : ''}` : 'No cabe en los tamaños de la tabla');
  const tierraSpec = (r, prot) => spec('t', 'Tierra de equipos', r.tk ? u(r.tk) : '—', r.tk ? `Según la protección de ${prot} A (250-122)${r.porCaida ? ', aumentada por caída' : ''}` : '');
  const sist = (v, f) => `${N(v, 0)} V · ${f === 3 ? '3F' : '1F'}`;
  const polosDe = (f, v) => (f === 3 ? 3 : v > 150 ? 2 : 1);
  const noAlcanza = (s, txt) => nota(s.par && s.par !== 'auto' ? 'Con esos conductores por fase no alcanza: sube la cantidad o déjalo en Automático.' : txt, true);
  // Conductor del electrodo de puesta a tierra (250-66): por el área equivalente de los conductores de entrada
  function electrodo(r) {
    const g = LAB.tierraAcometida({ k: r.k, mat: CC().mat, paralelo: r.par }); if (!g) return null;
    const k = CC().mat === 'al' ? g.fila.tal : g.fila.tcu;
    return { g, k, area: `${N(g.area / 1000, 1)} kcmil`, puente: g.puente ? (g.puente.c ? g.puente.c.k : null) : k };
  }

  // ---- tarjetas
  const SAL = [
    ['carga', 'Carga general', 'Alimentador o ramal hacia una carga', 'c', '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>'],
    ['motor', 'Salida de motor', 'Circuito ramal de un motor (sección 430)', 'm', 'M'],
    ['acom', 'Acometida principal', 'Acometida, totalizador y puesta a tierra (230 y 250)', 'a', 'AC'],
    ['trafo', 'Transformador', 'Protecciones y salida en baja tensión (450-3)', 'tr', 'T'],
    ['motores', 'Alimentador de varios motores', 'Conductor y protección del alimentador (430-24 y 430-62)', 'mm', 'CCM'],
    ['capac', 'Banco de condensadores', 'Dimensionamiento del banco, conductor y protección (460-8)', 'cp', 'C'],
    ['mt', 'Media tensión', 'Cable y protección de una red o acometida en MT', 'mt', 'MT'],
  ];
  const hpOp = (f) => LAB.HP.filter(([k]) => (f === '1' ? LAB.MONO[k] : LAB.TRI[k])).map(([k, , kw]) => [k, `${k} HP · ${N(kw, 2)} kW`]);
  const protOp = Object.entries(LAB.PROT).map(([k, [t, p]]) => [k, `${t.replace('Interruptor automático de tiempo inverso', 'Breaker').replace('Interruptor de disparo instantáneo', 'Disparo instantáneo').replace('Fusible de elemento dual (con retardo)', 'Fusible dual').replace('Fusible sin retardo de tiempo', 'Fusible sin retardo')} ${p} %`]);
  const txtIn = (k, v, ph = '') => `<input type="text" data-k="${k}" value="${E(v)}" placeholder="${E(ph)}">`;
  const DATOS = {
    carga: (a) => `<div class="lab-f lab-f-c">${campo('Potencia', `<div class="lab-par">${inp('carga.p', a.p, 'min="0"')}${sel('carga.unidad', [['W', 'W'], ['kW', 'kW'], ['VA', 'VA'], ['kVA', 'kVA'], ['HP', 'HP']], a.unidad)}</div>`)}
      ${campo('Sistema', sel('carga.fases', OP.fases, a.fases))}${campo('Tensión V', inp('carga.v', a.v, 'min="1"'))}${campo('FP', inp('carga.fp', a.fp, 'min="0.1" max="1" step="0.01"'))}${campo('Longitud m', inp('carga.largo', a.largo, 'min="0" placeholder="—"'))}${campo('Conductores por fase', sel('carga.par', parOp, a.par), 'Automático: un conductor por fase hasta 500 kcmil; si se necesita más, conductores en paralelo de 1/0 o mayor, cada juego en su ducto.')}</div>
      <div class="lab-chks">${chk('carga.continua', a.continua, 'Carga continua (× 125 %)')}${chk('carga.neutro', a.neutro, 'Con neutro')}</div>`,
    motor: (m) => `<div class="lab-f lab-f-c">${campo('Potencia', sel('motor.hp', hpOp(m.fases), m.hp))}${campo('Sistema', sel('motor.fases', OP.fases, m.fases))}${campo('Tensión V', inp('motor.v', m.v, 'min="1"'))}
      ${campo('Protección', sel('motor.prot', protOp, m.prot))}${campo('Longitud m', inp('motor.largo', m.largo, 'min="0" placeholder="—"'))}${campo('Conductores por fase', sel('motor.par', parOp, m.par))}</div>
      <div class="lab-chks">${chk('motor.fs', m.fs, 'Factor de servicio ≥ 1,15')}</div>`,
    acom: (a) => `<div class="lab-f lab-f-c">${campo('Demanda', `<div class="lab-par">${inp('acom.p', a.p, 'min="0"')}${sel('acom.unidad', [['kVA', 'kVA'], ['kW', 'kW'], ['A', 'A']], a.unidad)}</div>`, 'Demanda máxima de la instalación (sección 220).')}
      ${campo('Sistema', sel('acom.fases', OP.fases, a.fases))}${campo('Tensión V', inp('acom.v', a.v, 'min="1"'))}${campo('FP', inp('acom.fp', a.fp, 'min="0.1" max="1" step="0.01"'))}${campo('Longitud m', inp('acom.largo', a.largo, 'min="0" placeholder="—"'))}${campo('Conductores por fase', sel('acom.par', parOp, a.par))}</div>
      <div class="lab-chks">${chk('acom.neutro', a.neutro, 'Con neutro')}</div>`,
    trafo: (a) => `<div class="lab-f lab-f-c">${campo('Potencia kVA', inp('trafo.kva', a.kva, 'min="1"'))}${campo('Primario kV', inp('trafo.kv1', a.kv1, 'min="0.1"'))}${campo('Secundario V', inp('trafo.v2', a.v2, 'min="1"'))}
      ${campo('Sistema', sel('trafo.fases', OP.fases, a.fases))}${campo('Impedancia Z %', inp('trafo.z', a.z, 'min="1" max="15"'), 'De la placa del transformador.')}${campo('Longitud salida m', inp('trafo.largo', a.largo, 'min="0" placeholder="—"'))}${campo('Conductores por fase', sel('trafo.par', parOp, a.par))}</div>`,
    motores: (a) => `<div class="lab-f lab-f-c">${campo('Motores (HP)', txtIn('motores.lista', a.lista, 'Ej: 10, 5, 3'), 'Potencia de cada motor separada por comas. Ej: 10, 7.5, 3')}${campo('Sistema', sel('motores.fases', OP.fases, a.fases))}${campo('Tensión V', inp('motores.v', a.v, 'min="1"'))}
      ${campo('Protección de ramales', sel('motores.prot', protOp, a.prot))}${campo('Otras cargas A', inp('motores.otras', a.otras, 'min="0"'), 'Otras cargas que alimenta el mismo alimentador.')}${campo('Longitud m', inp('motores.largo', a.largo, 'min="0" placeholder="—"'))}${campo('Conductores por fase', sel('motores.par', parOp, a.par))}</div>`,
    capac: (a) => `<div class="lab-f lab-f-c">${campo('Calcular', sel('capac.modo', [['dim', 'Dimensionar'], ['kvar', 'Ya sé los kVAr']], a.modo))}
      ${a.modo === 'kvar' ? campo('Potencia kVAr', inp('capac.kvar', a.kvar, 'min="0"'))
        : `${campo('Potencia activa kW', inp('capac.pkw', a.pkw, 'min="0"'), 'Demanda máxima de la carga a compensar.')}${campo('FP actual', inp('capac.fp1', a.fp1, 'min="0.3" max="0.999" step="0.01"'), 'Factor de potencia medido (factura o analizador de redes).')}${campo('FP deseado', inp('capac.fp2', a.fp2, 'min="0.5" max="1" step="0.01"'), 'Lo usual es 0,95.')}${campo('Pasos', inp('capac.pasos', a.pasos, 'min="1" max="12" step="1"'), '1 = banco fijo. Más de 1 = banco automático con regulador y pasos iguales.')}`}
      ${campo('Sistema', sel('capac.fases', OP.fases, a.fases))}${campo('Tensión V', inp('capac.v', a.v, 'min="1"'))}${campo('Longitud m', inp('capac.largo', a.largo, 'min="0" placeholder="—"'))}${campo('Conductores por fase', sel('capac.par', parOp, a.par))}</div>`,
    mt: (a) => `<div class="lab-f lab-f-c">${campo('Potencia kVA', inp('mt.kva', a.kva, 'min="1"'))}${campo('Tensión kV', inp('mt.kv', a.kv, 'min="1" max="35"'))}${campo('Material', sel('mt.mat', OP.mat, a.mat))}${campo('Longitud m', inp('mt.largo', a.largo, 'min="0" placeholder="—"'))}
      ${campo('Cortocircuito kA', inp('mt.icc', a.icc, 'min="0"'), 'Corriente de cortocircuito disponible en el punto de conexión (la da el operador de red).')}${campo('Tiempo de despeje s', inp('mt.t', a.t, 'min="0.01" step="0.01"'), 'Tiempo en que la protección aguas arriba despeja la falla.')}${campo('FP', inp('mt.fp', a.fp, 'min="0.1" max="1" step="0.01"'))}${campo('Caída máx. %', inp('mt.caidaMax', a.caidaMax, 'min="0.1" max="10"'))}</div>`,
  };
  function vistaCircuitos() {
    return `<div class="lab-dos">
      ${SAL.map(([k, t, d, c, ic]) => `<div class="admin-card lab-circ lab-circ-${c}" id="lab-s-${k}"><div class="lab-hd"><span class="lab-ico">${ic}</span><div><h2>${t}</h2><small>${d}</small></div></div>
        <div class="lab-sec">Datos</div>${DATOS[k](S[k])}${S[k].cond ? condiciones(k) : ''}<div id="lab-res-${k}"></div></div>`).join('')}</div>`;
  }

  // ---- cálculos
  function calcCargaC() {
    const s = S.carga, fases = +s.fases, v = num(s.v), i = LAB.corriente({ p: num(s.p), unidad: s.unidad, v, fases, fp: num(s.fp) || 1 });
    if (!(i > 0)) return nota('Escribe la potencia y la tensión.');
    const id = s.continua ? i * 1.25 : i, prot = LAB.estandarArriba(id), hilos = fases === 3 ? 3 : 2, neutro = !!s.neutro && fases === 3;
    const r = resolver({ id, ic: i, prot, fases, v, largo: num(s.largo), hilos: hilos + (neutro ? 1 : 0), par: s.par || 'auto', fp: num(s.fp) || 1 });
    if (!r) return noAlcanza(s, 'Ningún calibre ni juego en paralelo lleva esa corriente con estas condiciones.');
    const polos = polosDe(fases, v);
    const diag = unifilar([{ t: 'bus', tag: 'TABLERO', sub: sist(v, fases) }, { t: 'q', tag: 'Q1', v: `Interruptor ${polos}P · ${prot} A`, sub: 'Termomagnético' },
      { t: 'cable', n: hilos + (neutro ? 1 : 0), tierra: !!r.tk, lineas: lineasCable(r, hilos, neutro, r.tk, num(s.largo), `${polos}x${prot} A`) }, { t: 'fin', forma: 'carga', v: `Carga ${N(num(s.p), 2)} ${s.unidad}`, sub: sist(v, fases) }]);
    return salida(diag, tablaR([['Potencia', `${N(num(s.p), 2)} ${s.unidad}`], ['Corriente', A(i)], ...(s.continua ? [['Diseño', A(id), '× 125 %']] : []), caidaCol(r), perdCol(r)]),
      calibre(cableCorto(r, hilos, neutro, r.tk), subCal(r), [tuberia(r), ...extras(r), ['Protección', `${polos}x${prot} A`, 'termomagnético']]));
  }
  function calcMotorC() {
    const s = S.motor, fases = +s.fases, v = num(s.v), m = LAB.corrienteMotor({ hp: s.hp, fases, v });
    if (!m) return nota('Esa potencia no está en la tabla para este sistema.');
    const [, pct] = LAB.PROT[s.prot], prot = LAB.estandarArriba((m.i * pct) / 100), rele = m.i * (s.fs ? 1.25 : 1.15), hilos = fases === 3 ? 3 : 2;
    const r = resolver({ id: m.i * 1.25, ic: m.i, prot, fases, v, largo: num(s.largo), excluir240: true, hilos, par: s.par || 'auto', motor: true, fp: 0.85 });
    if (!r) return noAlcanza(s, 'Ningún calibre lleva esa corriente.');
    const polos = polosDe(fases, v), fus = s.prot === 'dual' || s.prot === 'fusible';
    const diag = unifilar([{ t: 'bus', tag: 'TABLERO', sub: sist(v, fases) }, { t: 'q', tag: 'Q1', v: `${fus ? 'Fusibles' : 'Interruptor'} ${polos}P · ${prot} A`, sub: 'Protección del circuito del motor' },
      { t: 'km', tag: 'KM1', v: 'Contactor' }, { t: 'f1', tag: 'F1', v: `Relé térmico ${A(rele)}` },
      { t: 'cable', n: hilos, tierra: !!r.tk, lineas: lineasCable(r, hilos, false, r.tk, num(s.largo), `${polos}x${prot} A`) }, { t: 'fin', forma: 'motor', fases, v: `Motor ${s.hp} HP`, sub: sist(v, fases) }]);
    return salida(diag, tablaR([['Potencia', `${s.hp} HP`], ['Corriente', A(m.i), m.estimada ? 'estimada' : 'tabla 430-150', m.estimada], ['Relé', A(rele), `${s.fs ? 125 : 115} %`], caidaCol(r), perdCol(r)]),
      calibre(cableCorto(r, hilos, false, r.tk), subCal(r), [tuberia(r), ...extras(r), ['Protección', `${polos}x${prot} A`, `${fus ? 'fusible' : 'breaker'} · máx. ${pct} % (430-52)`], ['Arranque', 'Contactor + relé', A(rele)]]));
  }
  function calcAcom() {
    const s = S.acom, fases = +s.fases, v = num(s.v), i = s.unidad === 'A' ? num(s.p) : LAB.corriente({ p: num(s.p), unidad: s.unidad, v, fases, fp: num(s.fp) || 1 });
    if (!(i > 0)) return nota('Escribe la demanda y la tensión.');
    const prot = LAB.estandarArriba(i), hilos = fases === 3 ? 3 : 2, neutro = !!s.neutro;
    const r = resolver({ id: i, ic: i, prot, fases, v, largo: num(s.largo), hilos: hilos + (neutro ? 1 : 0), par: s.par || 'auto', sinTierra: true, fp: num(s.fp) || 1 });
    if (!r) return noAlcanza(s, 'Ningún calibre ni juego en paralelo lleva esa corriente.');
    const g = electrodo(r), polos = polosDe(fases, v), mt = CC().mat === 'al' ? 'Al' : 'Cu';
    const diag = unifilar([{ t: 'bus', tag: 'RED', sub: `Operador de red · ${sist(v, fases)}` },
      { t: 'cable', n: hilos + (neutro ? 1 : 0), lineas: [['Acometida', 'lab-d-sub'], ...lineasCable(r, hilos, neutro, null, num(s.largo), `${polos}x${prot} A`)] },
      { t: 'med', tag: 'MED', v: 'Medidor de energía' }, { t: 'q', tag: 'Q1', v: `Totalizador ${polos}P · ${prot} A`, sub: 'Protección principal' },
      { t: 'fin', forma: 'tablero', v: 'Tablero general', sub: sist(v, fases) },
      ...(g ? [{ t: 'electrodo', tag: 'PUESTA A TIERRA', v: `Electrodo ${u(g.k)} ${mt}`, sub: `Por área: ${g.area} (250-66)` }] : [])]);
    return salida(diag, tablaR([['Demanda', s.unidad === 'A' ? A(num(s.p)) : `${N(num(s.p), 2)} ${s.unidad}`], ['Corriente', A(i)], caidaCol(r), perdCol(r)]),
      calibre(cableCorto(r, hilos, neutro, null), subCal(r), [tuberia(r), ...extras(r), ['Totalizador', `${polos}x${prot} A`],
        g && ['Electrodo', `${u(g.k)} ${mt}`, `por área ${g.area} (250-66)`], g && ['Puente de unión', g.puente ? u(g.puente) : '—', g.g.puente ? '12,5 % del área (250-102(c))' : '250-102(c)']]));
  }
  function calcTrafo() {
    const s = S.trafo, fases = +s.fases, kva = num(s.kva), kv1 = num(s.kv1), v2 = num(s.v2), z = num(s.z);
    if (!(kva > 0 && kv1 > 0 && v2 > 0)) return nota('Escribe la potencia y las tensiones.');
    const k3 = fases === 3 ? Math.sqrt(3) : 1, i1 = kva / (k3 * kv1), i2 = (kva * 1000) / (k3 * v2), icc = z > 0 ? i2 / (z / 100) : null;
    const fk = LAB.fusibleK(i1), prot = LAB.estandarArriba(i2 * 1.25), hilos = fases === 3 ? 3 : 2;
    const r = resolver({ id: i2 * 1.25, ic: i2, prot, fases, v: v2, largo: num(s.largo), hilos: hilos + 1, par: s.par || 'auto', fp: 0.9 });
    if (!r) return noAlcanza(s, 'Ningún calibre ni juego en paralelo lleva esa corriente.');
    const g = electrodo(r), polos = polosDe(fases, v2), mt = CC().mat === 'al' ? 'Al' : 'Cu', bmax = z <= 6 ? 600 : 400;
    const diag = unifilar([{ t: 'bus', tag: 'RED MT', sub: `${N(kv1, 2)} kV` }, { t: 'fus', tag: 'F1', v: `Cortacircuitos ${fk ? `${fk}K` : '—'}`, sub: 'Protección primaria' },
      { t: 'trafo', tag: 'T1', v: `${N(kva, 1)} kVA`, sub: `${N(kv1, 2)} kV / ${N(v2, 0)} V · Z ${N(z, 1)} %` },
      { t: 'q', tag: 'Q1', v: `Interruptor ${polos}P · ${prot} A`, sub: 'Protección secundaria' },
      { t: 'cable', n: hilos + 1, tierra: !!r.tk, lineas: lineasCable(r, hilos, true, r.tk, num(s.largo), `${polos}x${prot} A`) }, { t: 'fin', forma: 'tablero', v: 'Tablero general', sub: sist(v2, fases) },
      ...(g ? [{ t: 'electrodo', tag: 'PUESTA A TIERRA', v: `Electrodo ${u(g.k)} ${mt}`, sub: 'Sistema derivado separadamente (250-30)' }] : [])]);
    return salida(diag, tablaR([['Potencia', `${N(kva, 1)} kVA`], ['I primaria', A(i1, 2)], ['I secundaria', A(i2)], ['Icc', icc ? `${N(icc / 1000, 1)} kA` : '—', 'en bornes'], caidaCol(r), perdCol(r)]),
      calibre(cableCorto(r, hilos, true, r.tk), subCal(r), [tuberia(r), ...extras(r), ['Protección', `${polos}x${prot} A`, '125 % (450-3)'], ['Fusible primario', fk ? `${fk}K` : '—', `tipo K · con interruptor máx. ${bmax} %`],
        g && ['Electrodo', `${u(g.k)} ${mt}`, `por área ${g.area} (250-66)`]]));
  }
  const hpDe = (txt) => { const n = parseFloat(String(txt).trim().replace(',', '.')); const f = LAB.HP.find(([k, h]) => Math.abs(h - n) < 1e-6 || k === String(txt).trim()); return f ? f[0] : null; };
  function calcMotores() {
    const s = S.motores, fases = +s.fases, v = num(s.v), partes = String(s.lista || '').split(/[;,\s]+/).filter(Boolean);
    if (!partes.length) return nota('Escribe la potencia de los motores, separadas por comas.');
    const ms = []; for (const p of partes) { const k = hpDe(p), m = k && LAB.corrienteMotor({ hp: k, fases, v }); if (!m) return nota(`No encuentro ${E(p)} HP en la tabla para este sistema.`, true); ms.push({ k, ...m }); }
    ms.sort((a, b) => b.i - a.i);
    const [, pct] = LAB.PROT[s.prot], otras = num(s.otras), suma = ms.reduce((a, m) => a + m.i, 0), hilos = fases === 3 ? 3 : 2;
    const id = ms[0].i * 1.25 + (suma - ms[0].i) + otras, mayor = LAB.estandarArriba((ms[0].i * pct) / 100);
    const prot = LAB.estandarAbajo(mayor + (suma - ms[0].i) + otras) || mayor;
    const r = resolver({ id, ic: suma + otras, prot, fases, v, largo: num(s.largo), excluir240: true, hilos, par: s.par || 'auto', motor: true, fp: 0.85 });
    if (!r) return noAlcanza(s, 'Ningún calibre lleva esa corriente.');
    const polos = polosDe(fases, v), lista = ms.map((m) => m.k).join(' + ');
    const diag = unifilar([{ t: 'bus', tag: 'TABLERO', sub: sist(v, fases) }, { t: 'q', tag: 'Q1', v: `Interruptor ${polos}P · ${prot} A`, sub: 'Protección del alimentador' },
      { t: 'cable', n: hilos, tierra: !!r.tk, lineas: lineasCable(r, hilos, false, r.tk, num(s.largo), `${polos}x${prot} A`) }, { t: 'fin', forma: 'ccm', v: `${ms.length} motores: ${lista} HP`, sub: sist(v, fases) }]);
    return salida(diag, tablaR([['Motores', `${lista} HP`], ['Corriente', A(id), '430-24'], caidaCol(r), perdCol(r)]),
      calibre(cableCorto(r, hilos, false, r.tk), subCal(r), [tuberia(r), ...extras(r), ['Protección', `${polos}x${prot} A`, `ramal mayor ${mayor} A + los demás (430-62)`]]));
  }
  // Tamaños comerciales de condensadores de baja tensión (kVAr)
  const KVAR = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50, 60, 75, 100];
  function calcCapac() {
    const s = S.capac, fases = +s.fases, v = num(s.v), dim = s.modo !== 'kvar';
    let kvar = num(s.kvar), dimCols = null, libera = null, sobre = false, banco = `Banco ${N(kvar, 1)} kVAr`, sub = sist(v, fases);
    if (dim) {
      const pk = num(s.pkw), f1 = num(s.fp1), f2 = num(s.fp2), n = Math.max(1, Math.min(12, Math.round(num(s.pasos)) || 1));
      if (!(pk > 0 && v > 0)) return nota('Escribe la potencia activa y la tensión.');
      if (!(f1 > 0 && f1 < 1 && f2 > 0 && f2 <= 1)) return nota('El factor de potencia va entre 0 y 1.', true);
      if (f2 <= f1) return nota('El FP actual ya es igual o mejor que el deseado: no hace falta compensar.');
      const tg = (f) => Math.tan(Math.acos(f)), q1 = pk * tg(f1), qc = pk * (tg(f1) - tg(f2));
      const paso = KVAR.find((x) => x * n >= qc - 1e-9) || Math.ceil(qc / n / 5) * 5;
      kvar = paso * n;
      const q2 = q1 - kvar, s1 = pk / f1, s2 = Math.hypot(pk, q2), fpR = pk / s2, k3 = (fases === 3 ? Math.sqrt(3) : 1) * v / 1000;
      banco = n > 1 ? `Banco ${N(kvar, 1)} kVAr` : `Banco fijo ${N(kvar, 1)} kVAr`; sub = n > 1 ? `${n} pasos de ${N(paso, 1)} kVAr · ${sist(v, fases)}` : sist(v, fases);
      sobre = q2 < -1e-9;
      dimCols = [['A compensar', `${N(qc, 1)} kVAr`, `FP ${N(f1, 2)} → ${N(f2, 2)}`], ['Banco', `${N(kvar, 1)} kVAr`, n > 1 ? `${n}x${N(paso, 1)} kVAr` : 'fijo'], ['FP final', sobre ? `${N(fpR, 3)} cap.` : N(fpR, 3), sobre ? 'sobrecompensa' : '', sobre]];
      libera = ['Potencia liberada', `${N(s1 - s2, 1)} kVA`, `${N(s1, 1)} → ${N(s2, 1)} kVA · ${A(s1 / k3)} → ${A(s2 / k3)}`];
    } else if (!(kvar > 0 && v > 0)) return nota('Escribe la potencia y la tensión.');
    const i = (kvar * 1000) / ((fases === 3 ? Math.sqrt(3) : 1) * v), prot = LAB.estandarArriba(i * 1.35), hilos = fases === 3 ? 3 : 2;
    const r = resolver({ id: i * 1.35, ic: i, prot, fases, v, largo: num(s.largo), hilos, par: s.par || 'auto', fp: 1 });
    if (!r) return noAlcanza(s, 'Ningún calibre lleva esa corriente.');
    const polos = polosDe(fases, v);
    const diag = unifilar([{ t: 'bus', tag: 'TABLERO', sub: sist(v, fases) }, { t: 'q', tag: 'Q1', v: `Interruptor ${polos}P · ${prot} A`, sub: 'Protección del banco' },
      { t: 'cable', n: hilos, tierra: !!r.tk, lineas: lineasCable(r, hilos, false, r.tk, num(s.largo), `${polos}x${prot} A`) }, { t: 'fin', forma: 'banco', v: banco, sub }]);
    return salida(diag, tablaR([...(dimCols || [['Banco', `${N(kvar, 1)} kVAr`]]), ['Corriente', A(i), `diseño ${A(i * 1.35)}`], caidaCol(r), perdCol(r)]),
      calibre(cableCorto(r, hilos, false, r.tk), `${subCal(r)} · 135 % de la nominal (460-8)`, [tuberia(r), ...extras(r), ['Protección', `${polos}x${prot} A`, '460-8(b)'], libera,
        sobre && ['Ojo', 'Sobrecompensa a plena carga', 'usa más pasos o pasos más pequeños']],
        dim ? '<p class="lab-pie">El operador cobra la reactiva que pase del 50 % de la activa (CREG 015 de 2018). Con variadores o cargas no lineales, revisa armónicos (puede necesitar reactancias de rechazo).</p>' : ''));
  }
  function calcMT() {
    const s = S.mt, kv = num(s.kv), kva = num(s.kva), m = s.mat === 'al' ? 'al' : 'cu', largo = num(s.largo), max = num(s.caidaMax) || 2;
    if (!(kv > 0 && kva > 0)) return nota('Escribe la potencia y la tensión.');
    if (kv > 35) return nota('Hasta 35 kV.', true);
    const i = kva / (Math.sqrt(3) * kv), nivel = LAB.nivelMT(kv), fk = LAB.fusibleK(i);
    const acc = LAB.areaCorto({ icc: num(s.icc) * 1000, t: num(s.t), mat: m }), kMin = LAB.mtMinimo(kv * 1000);
    const kCc = LAB.T.find((c) => c.cmil >= acc - 1) || null;
    let j = Math.max(ixT(kMin), kCc ? ixT(kCc.k) : 0), motivo = kCc && ixT(kCc.k) > ixT(kMin) ? 'cortocircuito' : 'tensión';
    let d = largo ? LAB.caidaMT({ i, kv, largo, mat: m, k: LAB.T[j].k, fp: num(s.fp) || 0.9 }) : null;
    while (d && d.pct > max + 1e-9 && j < LAB.T.length - 1) { j++; d = LAB.caidaMT({ i, kv, largo, mat: m, k: LAB.T[j].k, fp: num(s.fp) || 0.9 }); motivo = 'caída'; }
    const k = LAB.T[j].k, mt = m === 'al' ? 'Al' : 'Cu';
    const diag = unifilar([{ t: 'bus', tag: 'RED MT', sub: `${N(kv, 2)} kV · ${N(num(s.icc), 1)} kA` }, { t: 'fus', tag: 'F1', v: `Cortacircuitos ${fk ? `${fk}K` : '—'}`, sub: `${nivel || ''} kV · con pararrayos` },
      { t: 'cable', n: 3, mt: true, lineas: [[`3x1x${k} F ${mt}`, 'lab-d-v'], [`XLPE/EPR ${nivel} kV · pantalla`, 'lab-d-sub'], ...(fk ? [[`Protección fusible ${fk}K`, 'lab-d-sub']] : []), ...(largo ? [[`${N(largo, 0)} m`, 'lab-d-sub']] : [])] },
      { t: 'fin', forma: 'trafo', v: `Carga ${N(kva, 1)} kVA`, sub: `${N(kv, 2)} kV` }]);
    const porq = { tensión: `Mínimo para ${nivel} kV (tabla 310-5)`, cortocircuito: `Aguanta ${N(num(s.icc), 1)} kA por ${N(num(s.t), 2)} s (mín. ${N(acc / 1000, 1)} kcmil)`, caída: `Se subió para no pasar de ${N(max, 1)} % de caída` }[motivo];
    return salida(diag, tablaR([['Potencia', `${N(kva, 1)} kVA`], ['Corriente', A(i, 2)], ['Icc', `${N(num(s.icc), 1)} kA`, `${N(num(s.t), 2)} s`], d ? ['Caída', `${N(d.pct, 2)} %`, `máx. ${N(max, 1)} %`, motivo === 'caída'] : ['Caída', '—', 'sin longitud'], d ? ['Pérdidas', `${N(d.w / 1000, 2)} kW`, `${N(d.w / (kva * 10 * (num(s.fp) || 0.9)), 2)} % · I²R`] : ['Pérdidas', '—', 'sin longitud']]),
      calibre(`3x1x${k} F`, `${mt} XLPE/EPR ${nivel} kV · pantalla · ${porq}`, [['Protección', fk ? `Fusible ${fk}K` : '—', '150 a 300 % de In (450-3)'], ['Por cortocircuito', kCc ? u(kCc.k) : '—', `mín. ${N(acc / 1000, 1)} kcmil`], ['Capacidad', `≥ ${A(i, 1)}`, 'confírmala con la ficha del fabricante'], ['Constantes', `R ${N((LAB.R[m] || {})[k] || 0, 3)} · X 0,150 Ω/km`, 'R c.c. 75 °C (tabla 8) · X típica de cable monopolar MT']]));
  }
  const CALC = { carga: calcCargaC, motor: calcMotorC, acom: calcAcom, trafo: calcTrafo, motores: calcMotores, capac: calcCapac, mt: calcMT };
  const calcCircuitos = () => {
    SAL.forEach(([k]) => { const el = $(`lab-res-${k}`); if (!el) return; CUR = S[k].cond || null; try { el.innerHTML = CALC[k](); } catch (e) { el.innerHTML = nota(`No se pudo calcular: ${E(e.message)}`, true); } CUR = null; });
    return null;
  };


  // ---------------------------------------------------------------- tarjetas de las demás pestañas
  // Mismo estilo que "Salidas y circuitos": encabezado de color, Datos a la izquierda y Resultado a la derecha
  const tarjeta = (c, ico, t, d, izq, der = '<div id="lab-res"></div>') => `<div class="lab-dos lab-uno"><div class="admin-card lab-circ lab-circ-${c}"><div class="lab-hd"><span class="lab-ico">${ico}</span><div><h2>${t}</h2><small>${d}</small></div></div>
    <div class="lab-2c"><div><div class="lab-sec">Datos</div>${izq}</div><div>${der}</div></div></div></div>`;

  // ---------------------------------------------------------------- tabla 310-16 interactiva
  function vistaTabla() {
    const s = S.tabla;
    return `<div class="lab-dos lab-uno"><div class="admin-card lab-circ lab-circ-c lab-tabla"><div class="lab-hd"><span class="lab-ico">A</span><div><h2>Tabla 310-16</h2><small>Capacidad de corriente (A), 0 a 2000 V, de 60 a 90 °C, hasta 3 portadores, a 30 °C. Con otra temperatura o más conductores muestra los valores corregidos.</small></div></div>
      <div class="lab-sec">Datos</div><div class="lab-f lab-f-c">${campo('Ver', sel('ver', [['ambos', 'Cobre y aluminio'], ['cu', 'Solo cobre'], ['al', 'Solo aluminio']], s.ver))}${campo('T. ambiente °C', inp('tamb', s.tamb, 'min="0" max="85"'))}
        ${campo('Portadores', inp('n', s.n, 'min="1" step="1"'))}${campo('Buscar corriente A', inp('buscar', s.buscar, 'min="0" placeholder="Ej. 85"'), 'Marca en cada columna el menor calibre que lleva esa corriente.')}</div>
      <div id="lab-res"></div></div></div>`;
  }
  function calcTabla() {
    const s = S.tabla, tamb = num(s.tamb), n = Math.max(1, Math.round(num(s.n))), f2 = LAB.fa(n), b = num(s.buscar);
    const mats = s.ver === 'ambos' ? ['cu', 'al'] : [s.ver], cols = mats.flatMap((m) => LAB.TEMPS.map((t) => [m, t]));
    const val = (c, m, t) => { const a = LAB.amp(c, m, t), f1 = LAB.ft(tamb, t); return a == null || f1 == null ? null : a * f1 * f2; };
    const primero = {}; cols.forEach(([m, t]) => { if (b > 0) { const c = LAB.T.find((x) => (val(x, m, t) || 0) >= b - 1e-9); if (c) primero[`${m}${t}`] = c.k; } });
    const corr = tamb !== 30 || n > 3, fts = LAB.TEMPS.map((t) => LAB.ft(tamb, t));
    const resumen = tablaR([['Temperatura', `${N(tamb, 0)} °C`, `factor ${fts.map((f) => (f == null ? '—' : f.toFixed(2).replace('.', ','))).join(' / ')} (60/75/90)`], ['Agrupamiento', `${n} cond.`, `factor ${f2.toFixed(2).replace('.', ',')}`],
      ...(b > 0 ? cols.slice(0, 3).map(([m, t]) => [`${m === 'cu' ? 'Cu' : 'Al'} ${t} °C`, primero[`${m}${t}`] ? u(primero[`${m}${t}`]) : '—', `para ${A(b, 1)}`]) : [])]);
    const fac = `<div class="lab-facs"><div><h3>Corrección por temperatura ambiente</h3><table class="pa-tabla lab-mini"><thead><tr><th>Ambiente °C</th><th class="n">60 °C</th><th class="n">75 °C</th><th class="n">90 °C</th></tr></thead><tbody>${LAB.FT.map(([h, t, f]) => `<tr${LAB.FT.find((x) => tamb <= x[0]) && LAB.FT.find((x) => tamb <= x[0])[0] === h ? ' class="lab-on"' : ''}><td>${t}</td>${f.map((x) => `<td class="n">${x == null ? '—' : N(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div><h3>Ajuste por más de 3 conductores portadores</h3><table class="pa-tabla lab-mini"><thead><tr><th>Conductores</th><th class="n">Factor</th></tr></thead><tbody>${LAB.FA_TXT.map(([a, f], j) => `<tr${[3, 6, 9, 20, 30, 40, Infinity][j] >= n && (j === 0 || [3, 6, 9, 20, 30, 40][j - 1] < n) ? ' class="lab-on"' : ''}><td>${a}</td><td class="n">${f}</td></tr>`).join('')}</tbody></table>
      <h3 style="margin-top:14px">Tipos de aislamiento</h3><ul class="lab-ais">${LAB.TEMPS.map((t) => `<li><b>${t} °C:</b> ${LAB.AISL[t]}</li>`).join('')}</ul></div></div>`;
    return `<div class="lab-sec">Resultado</div>${resumen}
      ${corr ? nota(`Valores corregidos (arriba) y de la tabla original (gris, abajo).`) : ''}
      <div class="pa-scroll lab-scroll"><table class="pa-tabla lab-t"><thead><tr><th rowspan="2">Calibre</th><th rowspan="2" class="n">mm²</th>${mats.map((m) => `<th colspan="3" class="lab-mat">${m === 'cu' ? 'Cobre' : 'Aluminio o aluminio recubierto de cobre'}</th>`).join('')}</tr>
        <tr>${cols.map(([, t]) => `<th class="n" title="${E(LAB.AISL[t])}">${t} °C</th>`).join('')}</tr></thead>
        <tbody>${LAB.T.map((c) => `<tr><td><b>${cal(c.k)}</b></td><td class="n">${N(c.mm2, 2)}</td>${cols.map(([m, t]) => { const v0 = LAB.amp(c, m, t), v = val(c, m, t), on = primero[`${m}${t}`] === c.k; return `<td class="n${on ? ' lab-hit' : ''}">${v == null ? '—' : corr ? `${N(v, 1)}<small>${v0}</small>` : v0}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="lab-pie">240-4(d): salvo lo permitido en otras secciones, la protección no debe superar 15 A para 14 AWG, 20 A para 12 AWG y 30 A para 10 AWG de cobre; 15 A para 12 AWG y 25 A para 10 AWG de aluminio.</p>${fac}`;
  }

  // ---------------------------------------------------------------- ductos: corte del tubo con los cables adentro
  const FN = [['fase', 'Fase'], ['neutro', 'Neutro'], ['tierra', 'Tierra']];
  const fnDe = (f) => f.fn || (f.tipo === 'desnudo' ? 'tierra' : 'fase');
  // Tarjeta apilada (datos arriba, resultado abajo) para poner dos lado a lado
  const tarjetaA = (c, ico, t, d, datos, id) => `<div class="admin-card lab-circ lab-circ-${c}"><div class="lab-hd"><span class="lab-ico">${ico}</span><div><h2>${t}</h2><small>${d}</small></div></div><div class="lab-sec">Datos</div>${datos}<div id="${id}"></div></div>`;
  const tablaCables = (pre, filas, conD) => `<table class="pa-tabla lab-cond lab-cond-c"><thead><tr><th style="width:54px">Cant.</th><th>Calibre</th><th>Aislamiento</th><th style="width:84px">Función</th>${conD ? '<th style="width:70px" title="Diámetro exterior del cable si lo da el fabricante (obligatorio en multiconductor)">Ø mm</th>' : ''}<th style="width:26px"></th></tr></thead><tbody>
    ${filas.map((f, j) => `<tr><td>${inp(`${pre}filas.${j}.n`, f.n, 'min="0" step="1"')}</td><td>${sel(`${pre}filas.${j}.k`, LAB.CALIB_D.map((k) => [k, cal(k)]), f.k)}</td><td>${sel(`${pre}filas.${j}.tipo`, Object.entries(LAB.AREAS).map(([k, [t]]) => [k, t.replace(' (cableado)', '')]), f.tipo)}</td><td>${sel(`${pre}filas.${j}.fn`, FN, fnDe(f))}</td>${conD ? `<td>${inp(`${pre}filas.${j}.d`, f.d || '', 'min="0" placeholder="auto"')}</td>` : ''}<td><button type="button" class="pa-x" data-lab="${pre ? 'ban-quitar' : 'quitar'}" data-j="${j}" title="Quitar">×</button></td></tr>`).join('')}
    </tbody></table><button type="button" class="btn btn-outline-dark btn-sm lab-mas" data-lab="${pre ? 'ban-fila' : 'fila'}">+ Agregar cables</button>`;
  function vistaDuctos() {
    const s = S.ductos, bn = s.ban;
    const duc = `<div class="lab-f lab-f-c">${campo('Tipo de tubería', sel('tipo', Object.keys(LAB.DUCTOS).map((k) => [k, DCORTO[k] || k]), s.tipo))}${campo('¿Es un niple?', sel('niple', [['no', 'No'], ['si', 'Sí (≤ 600 mm)']], s.niple === 'si' ? 'si' : 'no'), 'Niples de 600 mm o menos: hasta 60 % (nota 4 del capítulo 9).')}</div>
      <div class="lab-sec lab-sec-2">Cables</div>${tablaCables('', s.filas, false)}`;
    const ban = `<div class="lab-f lab-f-c">${campo('Tipo de bandeja', sel('ban.tipo', [['escalera', 'Escalera / canal ventilado'], ['solida', 'Fondo sólido']], bn.tipo))}${campo('Cables', sel('ban.cable', [['mono', 'Monoconductores'], ['multi', 'Multiconductores']], bn.cable), 'Monoconductores: 318-10. Multiconductores: 318-9.')}${campo('Altura útil mm', inp('ban.alto', bn.alto, 'min="50" step="5"'), 'Solo para el dibujo.')}</div>
      <div class="lab-sec lab-sec-2">Cables</div>${tablaCables('ban.', bn.filas, true)}`;
    return `<div class="lab-dos">${tarjetaA('du', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="9.5" cy="14" r="2.4"/><circle cx="14.5" cy="14" r="2.4"/><circle cx="12" cy="9.8" r="2.4"/></svg>', 'Ductos', 'Ocupación de la tubería (capítulo 9, tablas 1, 4, 5 y 8)', duc, 'lab-res-duc')}
      ${tarjetaA('ba', '<svg viewBox="0 0 24 24"><path d="M3 7v10h18V7" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="7.5" cy="14" r="2.3"/><circle cx="12" cy="14" r="2.3"/><circle cx="16.5" cy="14" r="2.3"/></svg>', 'Bandejas portacables', 'Ancho de la bandeja (sección 318)', ban, 'lab-res-ban')}</div>`;
  }
  // Dibujo de un cable en corte: aislamiento del color de su función y conductor con hilos
  const hilosSvg = (x, y, rc) => { const a = rc / 5, pts = [[0, 0]]; for (let k = 0; k < 6; k++) pts.push([2 * a * Math.cos(k * Math.PI / 3), 2 * a * Math.sin(k * Math.PI / 3)]); for (let k = 0; k < 12; k++) pts.push([3.9 * a * Math.cos(k * Math.PI / 6 + Math.PI / 12), 3.9 * a * Math.sin(k * Math.PI / 6 + Math.PI / 12)]);
    return pts.map(([dx, dy]) => `<circle cx="${(x + dx).toFixed(1)}" cy="${(y + dy).toFixed(1)}" r="${(a * 0.95).toFixed(2)}" class="lab-tu-hilo"/>`).join(''); };
  const cableSvg = (x, y, r, rc, fn, desnudo) => `<g>${desnudo ? '' : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" class="lab-tu-ais lab-tu-${fn}"/>`}<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rc.toFixed(1)}" class="lab-tu-cu"/>${rc > 5 ? hilosSvg(x, y, rc) : ''}</g>`;
  const leyenda = (cables) => cables.map((c) => `<li><i class="lab-tu-dot lab-tu-${c.desnudo ? 'cu' : c.fn}"></i><div><b>${c.n} × ${cal(c.k)} · ${FN.find((x) => x[0] === c.fn)[1]}</b><small>${E(LAB.AREAS[c.tipo][0])} · Ø ext ${N(c.dExt, 2)} mm${c.manual ? ' (fabricante)' : ''} · ${N(c.a * c.n, 1)} mm²</small></div></li>`).join('');
  const barraOcu = (pct, max, txt = 'Ocupación') => `<div class="lab-ocu"><div class="lab-ocu-t">${txt} <b>${N(pct, 1)} %</b>${max ? ` (máx. ${max} %)` : ''}</div><div class="lab-ocu-b"><span style="width:${Math.min(100, pct)}%" class="${pct > (max || 100) ? 'mal' : ''}"></span>${max ? `<i style="left:${max}%"></i>` : ''}</div></div>`;
  const cablesDe = (filas) => filas.filter((f) => +f.n > 0 && LAB.areaConductor(f.tipo, f.k)).map((f) => {
    const dm = num(f.d), a0 = LAB.areaConductor(f.tipo, f.k) * LAB.IN2, c = LAB.T.find((z) => z.k === f.k), a = dm > 0 ? Math.PI * dm * dm / 4 : a0;
    return { n: +f.n, k: f.k, tipo: f.tipo, fn: fnDe(f), desnudo: f.tipo === 'desnudo', dExt: dm > 0 ? dm : 2 * Math.sqrt(a0 / Math.PI), dCu: 2 * Math.sqrt(((c && c.mm2) || a0) / Math.PI), a, manual: dm > 0, cmil: c ? c.cmil : 0 };
  });
  // Acomoda los cables dentro del tubo "por gravedad": cada uno en el punto libre más bajo
  function acomodar(radios, R) {
    const st = R / 55, puestos = [];
    for (const c of radios) {
      let mejor = null;
      for (let x = -R; x <= R; x += st) for (let y = -R; y <= R; y += st) {
        if (Math.hypot(x, y) > R - c.r - 0.4) continue;
        if (puestos.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + c.r + 0.3)) continue;
        const sc = y - Math.abs(x) * 0.04;
        if (!mejor || sc > mejor.sc) mejor = { x, y, sc };
      }
      puestos.push({ ...c, x: mejor ? mejor.x : 0, y: mejor ? mejor.y : 0, fuera: !mejor });
    }
    return puestos;
  }
  function tuboSvg(cables, dInt, etiqueta) {
    const CX = 150, CY = 156, RI = 112, RO = 128, s = RI / (dInt / 2);
    const lista = [];
    cables.forEach((c) => { for (let q = 0; q < c.n; q++) lista.push({ r: (c.dExt / 2) * s, rc: Math.min((c.dCu / 2) * s, (c.dExt / 2) * s * (c.desnudo ? 1 : 0.78)), fn: c.fn, desnudo: c.desnudo }); });
    lista.sort((a, b) => b.r - a.r);
    const ps = acomodar(lista, RI);
    const cab = ps.map((p) => cableSvg(CX + p.x, CY + p.y, p.r, p.rc, p.fn, p.desnudo)).join('');
    return `<svg class="lab-tubo-svg" viewBox="0 0 300 300" role="img" aria-label="Corte del tubo">
      <defs><radialGradient id="labTuG" cx="45%" cy="40%" r="65%"><stop offset="0%" stop-color="#f1f5f9"/><stop offset="100%" stop-color="#cbd5e1"/></radialGradient></defs>
      <line x1="${CX - RI}" y1="14" x2="${CX + RI}" y2="14" class="lab-tu-cota"/><path d="M${CX - RI} 10 v8 M${CX + RI} 10 v8" class="lab-tu-cota"/>
      <text x="${CX}" y="10" text-anchor="middle" class="lab-tu-txt">Ø interior ${N(dInt, 1)} mm</text>
      <circle cx="${CX}" cy="${CY}" r="${RO}" class="lab-tu-pared"/><circle cx="${CX}" cy="${CY}" r="${RI}" fill="url(#labTuG)" class="lab-tu-int"/>
      ${cab}<text x="${CX}" y="${CY + RO + 13}" text-anchor="middle" class="lab-tu-txt">${E(etiqueta)}</text></svg>`;
  }
  function calcDuctos() {
    const pon = (id, f) => { const el = $(id); if (!el) return; try { el.innerHTML = f(); } catch (e) { el.innerHTML = nota(`No se pudo calcular: ${E(e.message)}`, true); } };
    pon('lab-res-duc', calcTubo); pon('lab-res-ban', calcBandeja);
    return null;
  }
  function calcTubo() {
    const s = S.ductos, d = LAB.ducto(s);
    if (!d.n) return nota('Agrega los cables que van en la tubería.');
    const max = s.niple === 'si' ? 60 : d.max, el = d.tamanos.find((x) => x.pct <= max + 1e-9) || null, tu = el || d.tamanos[d.tamanos.length - 1];
    const dInt = 2 * Math.sqrt((tu.total * LAB.IN2) / Math.PI);
    const cables = cablesDe(s.filas), ley = leyenda(cables), pct = tu.pct, barra = barraOcu(pct, max);
    const tabla = tablaR([['Cables', N(d.n, 0), `máx. ${max} %${s.niple === 'si' ? ' (niple)' : ' (tabla 1)'}`], ['Área cables', `${N(d.area * LAB.IN2, 1)} mm²`, `${N(d.area, 4)} pulg²`], ['Tubería', el ? `${el.t}"` : '—', el ? DCORTO[s.tipo] : 'no cabe en uno', !el], ['Ocupación', `${N(pct, 1)} %`, el ? 'cumple' : `con ${tu.t}" no cumple`, !el]]);
    return `<div class="lab-sec">Resultado</div>${tabla}
      <div class="lab-tubo"><div class="lab-diag-box">${tuboSvg(cables, dInt, `Tubo ${tu.t}" ${DCORTO[s.tipo]}`)}</div>
        <div><ul class="lab-tu-ley">${ley}</ul>${barra}
          <div class="lab-tu-info">Tubo ${tu.t}" (${tu.mm}) ${E(LAB.DUCTOS[s.tipo][0])} · área ${N(tu.total * LAB.IN2, 0)} mm²<br>Cables ${N(d.area * LAB.IN2, 1)} mm² · área permitida ${N((tu.total * LAB.IN2 * max) / 100, 0)} mm² · holgura ${N((tu.total * LAB.IN2 * max) / 100 - d.area * LAB.IN2, 0)} mm²</div></div></div>
      ${el ? '' : nota('Ningún tamaño de esta tubería alcanza: divide los cables en varios tubos.', true)}
      <details class="lab-det"><summary>Ver todos los tamaños</summary><table class="pa-tabla lab-mini"><thead><tr><th>Tamaño</th><th class="n">Área interior</th><th class="n">Área al ${max} %</th><th class="n">Ocupación</th><th></th></tr></thead><tbody>
      ${d.tamanos.map((x) => `<tr${el && el.t === x.t ? ' class="lab-on"' : ''}><td>${x.t}" (${x.mm})</td><td class="n">${N(x.total * LAB.IN2, 0)} mm²</td><td class="n">${N((x.total * LAB.IN2 * max) / 100, 0)} mm²</td><td class="n">${N(x.pct, 1)} %</td><td>${x.pct <= max + 1e-9 ? '<span class="pp-baja">Cumple</span>' : '<span class="pp-sube">No</span>'}</td></tr>`).join('')}</tbody></table></details>
      <p class="lab-pie">Áreas aproximadas de las tablas 5 y 8; si el fabricante da otro diámetro, manda ese. El dibujo es ilustrativo: acomoda los cables al fondo del tubo.</p>`;
  }

  // ---------------------------------------------------------------- bandejas portacables (sección 318 = NEC 392)
  // Anchos comerciales (pulgadas → mm)
  const BAN_W = [[6, 150], [9, 225], [12, 300], [18, 450], [24, 600], [30, 750], [36, 900]];
  function calcBandeja() {
    const bn = S.ductos.ban, cables = cablesDe(bn.filas), mono = bn.cable !== 'multi', sol = bn.tipo === 'solida';
    if (!cables.length) return nota('Agrega los cables que van en la bandeja.');
    if (mono && sol) return nota('Los monoconductores van en bandeja tipo escalera o canal ventilado (318-3(b)): cambia el tipo de bandeja.', true);
    const IN = 25.4, avisos = [];
    // Reglas de llenado: suma de diámetros (una sola capa) o suma de áreas según el calibre
    let sD = 0, sA = 0, sDs = 0, kA, kD = 1, kMix;
    const grupos = { d: [], a: [], s: [] };
    cables.forEach((c) => {
      const dIn = c.dExt / IN, aIn = c.a / (IN * IN);
      if (mono) {
        if (c.cmil < 105600) avisos.push(`${cal(c.k)}: en escalera solo se permiten monoconductores de 1/0 AWG o mayores (318-3(b)(1)).`);
        if (c.cmil >= 1000000) { sD += c.n * dIn; grupos.d.push(c); } else if (c.cmil >= 250000) { sA += c.n * aIn; grupos.a.push(c); } else { sDs += c.n * dIn; grupos.s.push(c); }
      } else if (c.cmil >= 211600) { sD += c.n * dIn; grupos.d.push(c); } else { sA += c.n * aIn; grupos.a.push(c); }
    });
    if (mono) { kA = 13 / 12; kMix = 1.1; } else if (sol) { kA = 5.5 / 6; kMix = 1; kD = 0.9; } else { kA = 7 / 6; kMix = 1.2; }
    // Ancho necesario (pulgadas)
    const wReq = mono ? sDs + (sA > 0 ? (sA + kMix * sD) / kA : sD) : (sA > 0 ? (sA + kMix * sD) / kA : sD / kD);
    const elegido = BAN_W.find(([w]) => w >= wReq - 1e-9) || null, wIn = elegido ? elegido[0] : BAN_W[BAN_W.length - 1][0], wMm = elegido ? elegido[1] : BAN_W[BAN_W.length - 1][1];
    const pct = (wReq / wIn) * 100;
    const regla = mono ? '318-10: 1000 kcmil o más y 1/0–4/0 por suma de diámetros (una capa); 250–900 kcmil por área (1,083 pulg² por pulgada de ancho)'
      : sol ? '318-9(c): 4/0 o más por diámetros hasta el 90 % del ancho; menores por área (0,917 pulg² por pulgada)'
        : '318-9(a): 4/0 o más por suma de diámetros (una capa); menores por área (1,167 pulg² por pulgada)';
    const tabla = tablaR([['Cables', N(cables.reduce((t, c) => t + c.n, 0), 0), mono ? 'monoconductores' : 'multiconductores'], ['Ancho necesario', `${N(wReq * IN, 0)} mm`, `${N(wReq, 2)}"`], ['Bandeja', elegido ? `${wMm} mm` : '—', elegido ? `${wIn}" · ${sol ? 'fondo sólido' : 'escalera'}` : 'ninguna alcanza', !elegido], ['Ocupación', `${N(pct, 1)} %`, elegido ? 'del ancho permitido' : 'divide en dos bandejas', !elegido]]);
    return `<div class="lab-sec">Resultado</div>${tabla}
      <div class="lab-tubo lab-ban"><div class="lab-diag-box">${bandejaSvg(cables, wMm, num(bn.alto) || 100, sol, mono)}</div>
        <div><ul class="lab-tu-ley">${leyenda(cables)}</ul>${barraOcu(pct, 100, 'Ocupación del ancho')}
          <div class="lab-tu-info">${grupos.d.length ? `Por diámetro: ${N(sD * IN, 0)} mm${sDs ? '' : ''}<br>` : ''}${grupos.s.length ? `1/0 a 4/0 en una capa: ${N(sDs * IN, 0)} mm<br>` : ''}${grupos.a.length ? `Por área: ${N(sA * IN * IN, 0)} mm² · permitido ${N(kA * wIn * IN * IN - kMix * sD * IN * IN, 0)} mm²<br>` : ''}${regla}</div></div></div>
      ${avisos.map((t) => nota(t, true)).join('')}${elegido ? '' : nota('Ni la bandeja de 900 mm alcanza: reparte los cables en dos bandejas.', true)}
      <p class="lab-pie">Capacidad de corriente en bandeja: 318-11 (monoconductores sin cubierta en una capa con separación, o en trébol). El dibujo acomoda los cables en una capa por orden de tamaño.</p>`;
  }
  function bandejaSvg(cables, wMm, alto, sol, mono) {
    const X0 = 24, WP = 292, s = Math.min(WP / wMm, 130 / alto), wp = wMm * s, hp = alto * s, x0 = X0 + (WP - wp) / 2, yB = 176;
    const lista = []; cables.forEach((c) => { for (let q = 0; q < c.n; q++) lista.push({ r: (c.dExt / 2) * s, rc: Math.min((c.dCu / 2) * s, (c.dExt / 2) * s * (c.desnudo ? 1 : 0.78)), fn: c.fn, desnudo: c.desnudo }); });
    lista.sort((a, b) => b.r - a.r);
    // Una capa de izquierda a derecha; si no cabe, sigue en otra capa encima
    let x = x0 + 1.5, y = yB, alto0 = 0, cab = '';
    lista.forEach((c) => { if (x + 2 * c.r > x0 + wp - 1 && x > x0 + 2) { x = x0 + 1.5; y -= alto0 + 1; alto0 = 0; } cab += cableSvg(x + c.r, y - c.r, c.r, c.rc, c.fn, c.desnudo); x += 2 * c.r + (mono ? 0.6 : 0.4); alto0 = Math.max(alto0, 2 * c.r); });
    return `<svg class="lab-tubo-svg" viewBox="0 0 340 210" role="img" aria-label="Corte de la bandeja">
      <line x1="${x0}" y1="12" x2="${x0 + wp}" y2="12" class="lab-tu-cota"/><path d="M${x0} 8 v8 M${x0 + wp} 8 v8" class="lab-tu-cota"/><text x="${x0 + wp / 2}" y="8" text-anchor="middle" class="lab-tu-txt">Ancho ${wMm} mm</text>
      <path d="M${x0 - 5} ${yB - hp} V${yB + 5} H${x0 + wp + 5} V${yB - hp}" class="lab-ba-riel"/>
      ${sol ? `<rect x="${x0}" y="${yB}" width="${wp}" height="3" class="lab-ba-fondo"/>` : `<rect x="${x0}" y="${yB}" width="${wp}" height="5" class="lab-ba-trav"/>`}
      ${cab}<text x="${x0 + wp / 2}" y="${yB + 20}" text-anchor="middle" class="lab-tu-txt">Bandeja ${sol ? 'fondo sólido' : 'tipo escalera'} ${wMm} × ${N(alto, 0)} mm</text></svg>`;
  }

  // ---------------------------------------------------------------- tierra de equipos
  function vistaTierra() {
    const s = S.tierra;
    const izq = `<div class="lab-f lab-f-c">${campo('Protección A', inp('prot', s.prot, 'min="1"'))}${campo('Material', sel('mat', OP.mat, s.mat || 'cu'))}</div>
      <p class="lab-pie">Calibre mínimo del conductor de puesta a tierra de equipos según la protección del circuito (tabla 250-122). Si las fases se aumentan por caída de tensión, la tierra se aumenta en la misma proporción de área (250-122(b)); no se exige mayor que las fases (250-122(a)).</p>`;
    return tarjeta('te', 'T', 'Tierra de equipos', 'Conductor de puesta a tierra de equipos (250-122)', izq);
  }
  function calcTierra() {
    const s = S.tierra, p = num(s.prot), t = p > 0 && LAB.tierraEquipos(p), al = s.mat === 'al';
    if (!t) return nota(p > 6000 ? 'La tabla llega hasta 6000 A.' : 'Escribe la capacidad de la protección.');
    const k = al ? t.al : t.cu, mt = al ? 'Al' : 'Cu';
    const diag = unifilar([{ t: 'bus', tag: 'TABLERO', sub: '' }, { t: 'q', tag: 'Q1', v: `Protección ${N(p, 0)} A`, sub: `Fila hasta ${t.hasta} A` },
      { t: 'cable', n: '', tierra: true, lineas: [['Tierra de equipos', 'lab-d-sub'], [`1x${k} T ${mt}`, 'lab-d-v'], [mm(k), 'lab-d-sub'], ['Verde o desnudo', 'lab-d-sub']] }, { t: 'fin', forma: 'carga', v: 'Equipo', sub: 'Partes metálicas a tierra' }]);
    return salida(diag, tablaR([['Protección', `${N(p, 0)} A`, `fila hasta ${t.hasta} A`], ['Cobre', u(t.cu), mm(t.cu)], ['Aluminio', u(t.al), mm(t.al)]]),
      calibre(`1x${k} T`, `${mt} · ${mm(k)} · tabla 250-122`, [['Cobre', u(t.cu), mm(t.cu)], ['Aluminio', u(t.al), mm(t.al)], ['Si sube por caída', 'Misma proporción de área', '250-122(b)'], ['En paralelo', 'Una tierra por cada ducto', 'calculada con la protección total (250-122(f))']]))
      + `<details class="lab-det"><summary>Ver tabla 250-122</summary><table class="pa-tabla lab-mini"><thead><tr><th>Protección hasta (A)</th><th>Cobre</th><th>Aluminio</th></tr></thead><tbody>${LAB.T250_122.map(([h, cu, a]) => `<tr${h === t.hasta ? ' class="lab-on"' : ''}><td>${h}</td><td>${cal(cu)}</td><td>${cal(a)}</td></tr>`).join('')}</tbody></table></details>`;
  }

  // ---------------------------------------------------------------- tierra de acometida
  function vistaAcometida() {
    const s = S.acometida;
    const izq = `<div class="lab-f lab-f-c">${campo('Calcular desde', sel('modo', [['conductor', 'El calibre'], ['corriente', 'La corriente']], s.modo))}
        ${s.modo === 'corriente' ? `${campo('Corriente A', inp('i', s.i, 'min="1"'))}${campo('Aislamiento', sel('aisl', [['60', '60 °C · TW'], ['75', '75 °C · THW'], ['90', '90 °C · THHN']], s.aisl))}${campo('T. ambiente °C', inp('tamb', s.tamb, 'min="0" max="85"'))}` : campo('Calibre por fase', sel('k', LAB.T.filter((c) => LAB.T.indexOf(c) >= 2).map((c) => [c.k, cal(c.k)]), s.k))}
        ${campo('Material', sel('mat', OP.mat, s.mat))}${campo('En paralelo', inp('paralelo', s.paralelo, 'min="1" step="1"'), 'Conductores por fase.')}</div>
      <p class="lab-pie">Conductor del electrodo de puesta a tierra por el área de los conductores de entrada (tabla 250-66) y puente de unión del lado de la alimentación (250-102(c)).</p>`;
    return tarjeta('a', 'AC', 'Tierra de acometida', 'Electrodo de puesta a tierra y puente de unión (250-66)', izq);
  }
  function calcAcometida() {
    const s = S.acometida, par = Math.max(1, Math.round(num(s.paralelo))), mt = s.mat === 'al' ? 'Al' : 'Cu';
    let k = s.k, prot = null, x = null;
    if (s.modo === 'corriente') {
      const i = num(s.i); if (!(i > 0)) return nota('Escribe la corriente.');
      prot = LAB.estandarArriba(i); x = LAB.conductor({ i: i / par, prot: prot && prot / par, mat: s.mat, aisl: s.aisl, term: '75', tamb: num(s.tamb), n: 3 });
      if (!x) return nota('Ningún calibre lleva esa corriente: aumenta los conductores en paralelo.', true);
      k = x.c.k;
    }
    const r = LAB.tierraAcometida({ k, mat: s.mat, paralelo: par });
    if (!r) return nota('Escoge el calibre.');
    const f = r.fila, ek = s.mat === 'al' ? f.tal : f.tcu, pk = r.puente ? (r.puente.c ? r.puente.c.k : null) : ek;
    const fase = `${par > 1 ? `${par}x(` : ''}3x${k} F${par > 1 ? ')' : ''}`;
    const diag = unifilar([{ t: 'bus', tag: 'RED', sub: 'Operador de red' }, { t: 'cable', n: 3, lineas: [['Acometida', 'lab-d-sub'], [fase, 'lab-d-v'], [`${mt} · área ${N(r.area / 1000, 1)} kcmil`, 'lab-d-sub']] },
      { t: 'med', tag: 'MED', v: 'Medidor de energía' }, ...(prot ? [{ t: 'q', tag: 'Q1', v: `Totalizador ${prot} A` }] : []), { t: 'fin', forma: 'tablero', v: 'Tablero general', sub: `Puente de unión ${pk ? u(pk) : '—'}` },
      { t: 'electrodo', tag: 'PUESTA A TIERRA', v: `Electrodo ${u(ek)} ${mt}`, sub: 'Tabla 250-66' }]);
    return salida(diag, tablaR([['Acometida', fase, x ? `${A(x.final)}${par > 1 ? ' c/u' : ''}` : mt], ['Área', `${N(r.area / 1000, 1)} kcmil`, 'equivalente por fase'], ['Electrodo Cu', u(f.tcu), mm(f.tcu)], ['Electrodo Al', u(f.tal), mm(f.tal)]]),
      calibre(`1x${ek} ${mt}`, `Conductor del electrodo de puesta a tierra · ${mm(ek)}`, [['Puente de unión', pk ? u(pk) : '—', r.puente ? `12,5 % del área: ${N(r.puente.area / 1000, 1)} kcmil (250-102(c))` : 'igual a la tabla 250-66 (250-102(c))'],
        prot && ['Totalizador', `${prot} A`, 'siguiente estándar'], ['Solo a varillas', 'Máx. 6 AWG Cu / 4 AWG Al', '250-66(a)'], ['Solo a concreto', 'Máx. 4 AWG Cu', '250-66(b)'], ['Solo a anillo', 'No mayor que el anillo', '250-66(c)']]))
      + `<details class="lab-det"><summary>Ver tabla 250-66</summary><table class="pa-tabla lab-mini"><thead><tr><th>Acometida de cobre</th><th>Acometida de aluminio</th><th>Electrodo Cu</th><th>Electrodo Al</th></tr></thead><tbody>${LAB.T250_66.map((z, j) => `<tr${j === r.i ? ' class="lab-on"' : ''}><td>${z.rcu}</td><td>${z.ral}</td><td>${cal(z.tcu)}</td><td>${cal(z.tal)}</td></tr>`).join('')}</tbody></table></details>`;
  }

  // ---------------------------------------------------------------- armado
  const VISTA = { circuitos: [vistaCircuitos, calcCircuitos], tabla: [vistaTabla, calcTabla], ductos: [vistaDuctos, calcDuctos], tierra: [vistaTierra, calcTierra], acometida: [vistaAcometida, calcAcometida] };
  function pintar() {
    const m = $('modulo-laboratorio'); if (!m) return;
    m.innerHTML = `<div class="lab"><div class="admin-tabs">${TABS.map(([k, t]) => `<button type="button" class="admin-tab-btn${k === tab ? ' active' : ''}" data-lab-tab="${k}">${t}</button>`).join('')}</div>
      <div class="lab-cuerpo">${VISTA[tab][0]()}</div><p class="lab-pie lab-aviso">Herramienta de apoyo basada en la NTC 2050. Verifica siempre con la norma vigente, el RETIE y los datos del fabricante.</p></div>`;
    calcular();
  }
  function calcular() {
    const r = $('lab-res');
    try { const h = VISTA[tab][1](); if (r && h != null) r.innerHTML = h; } catch (e) { (r || {}).innerHTML = nota(`No se pudo calcular: ${E(e.message)}`, true); }
  }
  function poner(ruta, v) { const p = ruta.split('.'); let o = tab === 'circuitos' ? S : S[tab]; while (p.length > 1) o = o[p.shift()]; o[p[0]] = v; }
  let listo = false;
  function enganchar() {
    const m = $('modulo-laboratorio'); if (!m || listo) return; listo = true;
    const cambio = (ev) => {
      const el = ev.target, k = el.dataset.k; if (!k) return;
      poner(k, el.type === 'checkbox' ? el.checked : el.value); guardar();
      // Cambios que cambian el formulario mismo
      if (k === 'motor.fases' || k === 'capac.modo' || (tab === 'acometida' && k === 'modo')) {
        if (k === 'motor.fases' && !(S.motor.fases === '1' ? LAB.MONO : LAB.TRI)[S.motor.hp]) S.motor.hp = S.motor.fases === '1' ? '1' : '1/2';
        pintar(); return;
      }
      calcular();
    };
    m.addEventListener('input', cambio); m.addEventListener('change', cambio);
    m.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-lab-tab],[data-lab],[data-lab-ir]'); if (!b) return;
      if (b.dataset.labIr) { ev.preventDefault(); const c = $(`lab-s-${b.dataset.labIr}`); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (b.dataset.labTab) { irA(b.dataset.labTab); marcarMenu(); return; }
      if (b.dataset.lab === 'fila') { const u = S.ductos.filas[S.ductos.filas.length - 1] || { k: '12', tipo: 'thhn' }; S.ductos.filas.push({ n: 1, k: u.k, tipo: u.tipo }); }
      if (b.dataset.lab === 'quitar') S.ductos.filas.splice(+b.dataset.j, 1);
      if (b.dataset.lab === 'ban-fila') { const l = S.ductos.ban.filas, u = l[l.length - 1] || { k: '1/0', tipo: 'thhn', fn: 'fase' }; l.push({ n: 1, k: u.k, tipo: u.tipo, fn: u.fn, d: '' }); }
      if (b.dataset.lab === 'ban-quitar') S.ductos.ban.filas.splice(+b.dataset.j, 1);
      guardar(); pintar();
    });
  }
  function marcarMenu() { document.querySelectorAll('.admin-sidebar-sublink[data-sub="laboratorio"]').forEach((l) => l.classList.toggle('active', l.dataset.subTab === tab)); }
  function irA(t) { if (t === 'carga' || t === 'motor') t = 'circuitos'; if (VISTA[t]) { tab = t; if (!$('modulo-laboratorio').hidden) pintar(); } }
  function mostrar() { enganchar(); pintar(); }
  return { mostrar, irA, tabActual: () => tab };
})();
