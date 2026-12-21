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
    ductos: { tipo: 'pvc40', filas: [{ n: 3, k: '8', tipo: 'thhn' }, { n: 1, k: '10', tipo: 'desnudo' }] },
    tierra: { prot: 60 },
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
    return `<div class="lab-nav">${SAL.map(([k, t, , c]) => `<button type="button" class="lab-nav-${c}" data-lab-ir="${k}">${t}</button>`).join('')}</div><div class="lab-dos">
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


  // ---------------------------------------------------------------- tabla 310-16 interactiva
  function vistaTabla() {
    const s = S.tabla;
    return `<div class="admin-card lab-tabla"><h2>Tabla 310-16</h2><p class="pa-sub">Capacidad de corriente (A) de conductores aislados de 0 a 2000 V, de 60 a 90 °C, no más de tres conductores portadores en canalización, cable o enterrados, a 30 °C. Con temperatura o agrupamiento distintos, la tabla muestra los valores ya corregidos.</p>
      <div class="lab-f lab-f-t">${campo('Ver', sel('ver', [['ambos', 'Cobre y aluminio'], ['cu', 'Solo cobre'], ['al', 'Solo aluminio']], s.ver))}${campo('Temperatura ambiente (°C)', inp('tamb', s.tamb, 'min="0" max="85"'))}
        ${campo('Conductores portadores', inp('n', s.n, 'min="1" step="1"'))}${campo('Buscar corriente (A)', inp('buscar', s.buscar, 'min="0" placeholder="Ej. 85"'), 'Marca en cada columna el menor calibre que lleva esa corriente.')}</div>
      <div id="lab-res"></div></div>`;
  }
  function calcTabla() {
    const s = S.tabla, tamb = num(s.tamb), n = Math.max(1, Math.round(num(s.n))), f2 = LAB.fa(n), b = num(s.buscar);
    const mats = s.ver === 'ambos' ? ['cu', 'al'] : [s.ver], cols = mats.flatMap((m) => LAB.TEMPS.map((t) => [m, t]));
    const val = (c, m, t) => { const a = LAB.amp(c, m, t), f1 = LAB.ft(tamb, t); return a == null || f1 == null ? null : a * f1 * f2; };
    const primero = {}; cols.forEach(([m, t]) => { if (b > 0) { const c = LAB.T.find((x) => (val(x, m, t) || 0) >= b - 1e-9); if (c) primero[`${m}${t}`] = c.k; } });
    const corr = tamb !== 30 || n > 3;
    const fac = `<div class="lab-facs"><div><h3>Corrección por temperatura ambiente</h3><table class="pa-tabla lab-mini"><thead><tr><th>Ambiente °C</th><th class="n">60 °C</th><th class="n">75 °C</th><th class="n">90 °C</th></tr></thead><tbody>${LAB.FT.map(([h, t, f]) => `<tr${LAB.FT.find((x) => tamb <= x[0]) && LAB.FT.find((x) => tamb <= x[0])[0] === h ? ' class="lab-on"' : ''}><td>${t}</td>${f.map((x) => `<td class="n">${x == null ? '—' : N(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div><h3>Ajuste por más de 3 conductores portadores</h3><table class="pa-tabla lab-mini"><thead><tr><th>Conductores</th><th class="n">Factor</th></tr></thead><tbody>${LAB.FA_TXT.map(([a, f], j) => `<tr${[3, 6, 9, 20, 30, 40, Infinity][j] >= n && (j === 0 || [3, 6, 9, 20, 30, 40][j - 1] < n) ? ' class="lab-on"' : ''}><td>${a}</td><td class="n">${f}</td></tr>`).join('')}</tbody></table>
      <h3 style="margin-top:14px">Tipos de aislamiento</h3><ul class="lab-ais">${LAB.TEMPS.map((t) => `<li><b>${t} °C:</b> ${LAB.AISL[t]}</li>`).join('')}</ul></div></div>`;
    return `${corr ? nota(`Valores corregidos: factor de temperatura según la columna × ${N(f2)} por ${n} conductores. Los valores de la tabla original están en gris debajo.`) : ''}
      ${b > 0 ? nota(`Resaltado: el menor calibre de cada columna que lleva ${A(b, 1)}${corr ? ' ya con los factores' : ''}.`) : ''}
      <div class="pa-scroll lab-scroll"><table class="pa-tabla lab-t"><thead><tr><th rowspan="2">Calibre</th><th rowspan="2" class="n">mm²</th>${mats.map((m) => `<th colspan="3" class="lab-mat">${m === 'cu' ? 'Cobre' : 'Aluminio o aluminio recubierto de cobre'}</th>`).join('')}</tr>
        <tr>${cols.map(([, t]) => `<th class="n" title="${E(LAB.AISL[t])}">${t} °C</th>`).join('')}</tr></thead>
        <tbody>${LAB.T.map((c) => `<tr><td><b>${cal(c.k)}</b></td><td class="n">${N(c.mm2, 2)}</td>${cols.map(([m, t]) => { const v0 = LAB.amp(c, m, t), v = val(c, m, t), on = primero[`${m}${t}`] === c.k; return `<td class="n${on ? ' lab-hit' : ''}">${v == null ? '—' : corr ? `${N(v, 1)}<small>${v0}</small>` : v0}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="lab-pie">240-4(d): salvo lo permitido en otras secciones, la protección no debe superar 15 A para 14 AWG, 20 A para 12 AWG y 30 A para 10 AWG de cobre; 15 A para 12 AWG y 25 A para 10 AWG de aluminio.</p>${fac}`;
  }

  // ---------------------------------------------------------------- ductos
  function vistaDuctos() {
    const s = S.ductos;
    return `<div class="lab-col"><div class="admin-card lab-form"><h2>Ductos</h2><p class="pa-sub">Ocupación de la canalización según el capítulo 9 (tablas 1, 4, 5 y 8): 53 % con un conductor, 31 % con dos y 40 % con más de dos.</p>
      <div class="lab-f">${campo('Tipo de ducto', sel('tipo', Object.entries(LAB.DUCTOS).map(([k, [t]]) => [k, t]), s.tipo))}</div>
      <div class="lab-grupo"><h3>Conductores</h3><table class="pa-tabla lab-cond"><thead><tr><th style="width:80px">Cantidad</th><th>Calibre</th><th>Aislamiento</th><th></th></tr></thead><tbody>
        ${s.filas.map((f, j) => `<tr><td>${inp(`filas.${j}.n`, f.n, 'min="0" step="1"')}</td><td>${sel(`filas.${j}.k`, LAB.CALIB_D.map((k) => [k, cal(k)]), f.k)}</td><td>${sel(`filas.${j}.tipo`, Object.entries(LAB.AREAS).map(([k, [t]]) => [k, t]), f.tipo)}</td><td><button type="button" class="pa-x" data-lab="quitar" data-j="${j}" title="Quitar">×</button></td></tr>`).join('')}
      </tbody></table><button type="button" class="btn btn-outline-dark btn-sm" data-lab="fila">Agregar conductores</button></div></div>
      <div class="admin-card lab-res" id="lab-res"></div></div>`;
  }
  function calcDuctos() {
    const s = S.ductos, d = LAB.ducto(s);
    if (!d.n) return nota('Agrega los conductores que van en el ducto.');
    return `${fila('Conductores', N(d.n, 0), `Ocupación máxima ${d.max} % (tabla 1)`)}${fila('Área de los conductores', `${N(d.area * LAB.IN2, 1)} mm²`, `${N(d.area, 4)} pulg²`)}
      ${d.elegido ? `<div class="lab-dest"><span>Ducto</span><strong>${d.elegido.t}" (${d.elegido.mm})</strong><small>${E(LAB.DUCTOS[s.tipo][0])} · ocupación ${N(d.elegido.pct, 1)} %</small></div>` : nota('Ningún tamaño de este ducto alcanza: divide los conductores en varios ductos.', true)}
      <table class="pa-tabla lab-mini"><thead><tr><th>Tamaño</th><th class="n">Área interior</th><th class="n">Área al ${d.max} %</th><th class="n">Ocupación</th><th></th></tr></thead><tbody>
      ${d.tamanos.map((x) => `<tr${d.elegido && d.elegido.t === x.t ? ' class="lab-on"' : ''}><td>${x.t}" (${x.mm})</td><td class="n">${N(x.total * LAB.IN2, 0)} mm²</td><td class="n">${N((x.total * LAB.IN2 * d.max) / 100, 0)} mm²</td><td class="n">${N(x.pct, 1)} %</td><td>${x.pct <= d.max + 1e-9 ? '<span class="pp-baja">Cumple</span>' : '<span class="pp-sube">No</span>'}</td></tr>`).join('')}</tbody></table>
      <p class="lab-pie">Niples de 600 mm o menos: se permite hasta 60 % (nota 4 del capítulo 9). Áreas de los conductores aproximadas de las tablas 5 y 8; si el fabricante da otro diámetro, manda ese.</p>`;
  }

  // ---------------------------------------------------------------- tierra de equipos
  function vistaTierra() {
    const s = S.tierra;
    return `<div class="lab-col"><div class="admin-card lab-form"><h2>Conductor de tierra de equipos</h2><p class="pa-sub">Calibre mínimo del conductor de puesta a tierra de equipos según la capacidad del dispositivo de protección contra sobrecorriente del circuito (tabla 250-122).</p>
      <div class="lab-f">${campo('Protección del circuito (A)', inp('prot', s.prot, 'min="1"'))}</div>
      <p class="lab-pie">Si los conductores de fase se aumentan por caída de tensión, el de tierra se aumenta en la misma proporción de área (250-122(b)). No se exige que sea mayor que los conductores de fase (250-122(a)).</p></div>
      <div class="admin-card lab-res" id="lab-res"></div></div>`;
  }
  function calcTierra() {
    const p = num(S.tierra.prot), t = p > 0 && LAB.tierraEquipos(p);
    if (!t) return nota(p > 6000 ? 'La tabla llega hasta 6000 A.' : 'Escribe la capacidad de la protección.');
    return `<div class="lab-dest"><span>Cobre</span><strong>${cal(t.cu)}</strong><small>${mm(t.cu)}</small></div><div class="lab-dest al"><span>Aluminio</span><strong>${cal(t.al)}</strong><small>${mm(t.al)}</small></div>
      <table class="pa-tabla lab-mini"><thead><tr><th>Protección hasta (A)</th><th>Cobre</th><th>Aluminio</th></tr></thead><tbody>${LAB.T250_122.map(([h, cu, al]) => `<tr${h === t.hasta ? ' class="lab-on"' : ''}><td>${h}</td><td>${cal(cu)}</td><td>${cal(al)}</td></tr>`).join('')}</tbody></table>`;
  }

  // ---------------------------------------------------------------- tierra de acometida
  function vistaAcometida() {
    const s = S.acometida;
    return `<div class="lab-col"><div class="admin-card lab-form"><h2>Conductor de puesta a tierra de la acometida</h2><p class="pa-sub">Conductor del electrodo de puesta a tierra según el calibre de los conductores de entrada de la acometida (tabla 250-66) y puente de unión del lado de la alimentación (250-102(c)).</p>
      <div class="lab-f">${campo('Calcular desde', sel('modo', [['conductor', 'El calibre de la acometida'], ['corriente', 'La corriente de la acometida']], s.modo))}
        ${s.modo === 'corriente' ? `${campo('Corriente (A)', inp('i', s.i, 'min="1"'))}${campo('Aislamiento', sel('aisl', OP.aisl, s.aisl))}${campo('Temperatura ambiente (°C)', inp('tamb', s.tamb, 'min="0" max="85"'))}` : campo('Calibre por fase', sel('k', LAB.T.filter((c) => LAB.T.indexOf(c) >= 2).map((c) => [c.k, cal(c.k)]), s.k))}
        ${campo('Material de la acometida', sel('mat', OP.mat, s.mat))}${campo('Conductores por fase en paralelo', inp('paralelo', s.paralelo, 'min="1" step="1"'))}</div></div>
      <div class="admin-card lab-res" id="lab-res"></div></div>`;
  }
  function calcAcometida() {
    const s = S.acometida, par = Math.max(1, Math.round(num(s.paralelo)));
    let k = s.k, extra = '';
    if (s.modo === 'corriente') {
      const i = num(s.i); if (!(i > 0)) return nota('Escribe la corriente.');
      const prot = LAB.estandarArriba(i), x = LAB.conductor({ i: i / par, prot: prot && prot / par, mat: s.mat, aisl: s.aisl, term: '75', tamb: num(s.tamb), n: 3 });
      if (!x) return nota('Ningún calibre lleva esa corriente: aumenta los conductores en paralelo.', true);
      k = x.c.k;
      extra = `${fila('Protección de la acometida', prot ? `${prot} A` : '—')}<div class="lab-dest"><span>Acometida</span><strong>${par > 1 ? `${par} × ` : ''}${cal(k)} por fase</strong><small>${s.mat === 'al' ? 'aluminio' : 'cobre'} ${s.aisl} °C, terminales a 75 °C · ${A(x.final)}${par > 1 ? ' cada uno' : ''}</small></div>`;
    }
    const r = LAB.tierraAcometida({ k, mat: s.mat, paralelo: par });
    if (!r) return nota('Escoge el calibre.');
    const f = r.fila;
    return `${extra}${fila('Área equivalente por fase', `${N(r.area / 1000, 1)} kcmil`, par > 1 ? `${par} conductores de ${cal(k)}` : cal(k))}
      <div class="lab-dest"><span>Electrodo de tierra · cobre</span><strong>${cal(f.tcu)}</strong><small>${mm(f.tcu)}</small></div><div class="lab-dest al"><span>Electrodo de tierra · aluminio</span><strong>${cal(f.tal)}</strong><small>${mm(f.tal)}</small></div>
      ${r.puente ? fila('Puente de unión del lado de la alimentación', r.puente.c ? cal(r.puente.c.k) : '—', `12,5 % del área: ${N(r.puente.area / 1000, 1)} kcmil (250-102(c))`) : fila('Puente de unión del lado de la alimentación', `${cal(s.mat === 'al' ? f.tal : f.tcu)}`, 'Igual a la tabla 250-66 (250-102(c))')}
      <ul class="lab-ais"><li>Si el conductor va solo a <b>varillas</b>, no se exige mayor que 6 AWG de cobre o 4 AWG de aluminio (250-66(a)).</li><li>Si va solo a un <b>electrodo embebido en concreto</b>, no se exige mayor que 4 AWG de cobre (250-66(b)).</li><li>Si va solo a un <b>anillo de tierra</b>, no se exige mayor que el conductor del anillo (250-66(c)).</li></ul>
      <table class="pa-tabla lab-mini"><thead><tr><th>Acometida de cobre</th><th>Acometida de aluminio</th><th>Electrodo Cu</th><th>Electrodo Al</th></tr></thead><tbody>${LAB.T250_66.map((x, j) => `<tr${j === r.i ? ' class="lab-on"' : ''}><td>${x.rcu}</td><td>${x.ral}</td><td>${cal(x.tcu)}</td><td>${cal(x.tal)}</td></tr>`).join('')}</tbody></table>`;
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
      guardar(); pintar();
    });
  }
  function marcarMenu() { document.querySelectorAll('.admin-sidebar-sublink[data-sub="laboratorio"]').forEach((l) => l.classList.toggle('active', l.dataset.subTab === tab)); }
  function irA(t) { if (t === 'carga' || t === 'motor') t = 'circuitos'; if (VISTA[t]) { tab = t; if (!$('modulo-laboratorio').hidden) pintar(); } }
  function mostrar() { enganchar(); pintar(); }
  return { mostrar, irA, tabActual: () => tab };
})();
