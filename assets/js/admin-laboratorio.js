// DISMELEC -- módulo "Laboratorio Eléctrico": calculadoras con las tablas de la
// NTC 2050 (lab-normas.js). No guarda nada en Firestore; lo último escrito en cada
// calculadora queda en el navegador (localStorage) para no volver a digitarlo.
const PLAB = (() => {
  const E = (s) => PY.esc(s), $ = (id) => document.getElementById(id);
  const TABS = [
    ['circuitos', 'Circuitos: carga y motores'], ['tabla', 'Tabla 310-16'], ['ductos', 'Ductos'],
    ['tierra', 'Tierra de equipos'], ['acometida', 'Tierra de acometida'],
  ];
  const GUARDA = 'dismelec-lab';
  const BASE = {
    cond: { mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, ducto: 'pvc40', caidaMax: 3 },
    carga: { p: 10, unidad: 'kW', fases: '3', v: 220, fp: 0.9, continua: true, neutro: true, largo: '', par: 'auto' },
    motor: { hp: '10', fases: '3', v: 220, prot: 'breaker', fs: true, largo: '', par: 'auto' },
    tabla: { ver: 'ambos', tamb: 30, n: 3, buscar: '' },
    ductos: { tipo: 'pvc40', filas: [{ n: 3, k: '8', tipo: 'thhn' }, { n: 1, k: '10', tipo: 'desnudo' }] },
    tierra: { prot: 60 },
    acometida: { modo: 'conductor', k: '2/0', mat: 'cu', paralelo: 1, i: 150, aisl: '75', tamb: 30 },
  };
  let tab = 'circuitos', S = leer();
  function leer() { try { const g = JSON.parse(localStorage.getItem(GUARDA) || '{}'); return Object.fromEntries(Object.entries(BASE).map(([k, v]) => [k, { ...v, ...(g[k] || {}) }])); } catch (e) { return JSON.parse(JSON.stringify(BASE)); } }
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
  const condiciones = () => { const c = S.cond; return `<div class="admin-card lab-cond-bar"><div class="lab-cond-t"><strong>Condiciones de instalación</strong><small>Aplican a la carga y al motor</small></div><div class="lab-f lab-f-c">
    ${campo('Material', sel('cond.mat', OP.mat, c.mat))}${campo('Aislamiento', sel('cond.aisl', [['60', '60 °C · TW'], ['75', '75 °C · THW, THWN'], ['90', '90 °C · THHN, XHHW-2']], c.aisl), 'Columna de la tabla 310-16.')}
    ${campo('Terminales', sel('cond.term', [['auto', 'Automático'], ['60', '60 °C'], ['75', '75 °C']], c.term), 'Automático: 60 °C hasta 100 A o calibres 14 a 1 AWG; 75 °C por encima (110-14(c)). Si el equipo está marcado 75 °C, escoge 75 °C.')}
    ${campo('T. ambiente °C', inp('cond.tamb', c.tamb, 'min="0" max="85"'))}${campo('Portadores en el ducto', inp('cond.n', c.n, 'min="1" step="1"'), 'Conductores que llevan corriente en la misma canalización. La tierra no cuenta.')}
    ${campo('Ducto', sel('cond.ducto', Object.keys(LAB.DUCTOS).map((k) => [k, DCORTO[k] || k]), c.ducto))}${campo('Caída máx. %', inp('cond.caidaMax', c.caidaMax, 'min="0.5" max="10"'), 'NTC 2050: 3 % en ramales, 5 % en total.')}</div></div>`; };

  // Conductor final: por capacidad y, si se da la longitud, por caída de tensión; tierra y ducto
  // par: 'auto' o número de conductores por fase. En paralelo: 1/0 o mayor (310-4), cada juego en su ducto.
  const MAX_UNO = LAB.T.findIndex((z) => z.k === '500');
  function uno({ id, ic, prot, fases, v, largo, excluir240, n, motor }) {
    if (motor) prot = undefined; // 430-52: la protección del motor puede ser mayor que la capacidad del conductor
    const c = S.cond, mat = c.mat, x = LAB.conductor({ i: id / n, prot: prot && n > 1 ? prot / n : prot, mat, aisl: c.aisl, term: c.term, tamb: num(c.tamb), n: Math.max(1, Math.round(num(c.n))), excluir240: excluir240 || n > 1, minimo: n > 1 ? '1/0' : '14' });
    if (!x) return null;
    let k = x.c.k, d = largo ? LAB.caida({ i: ic / n, v, fases, mat, k, largo }) : null, porCaida = false;
    if (d && d.pct > num(c.caidaMax) + 1e-9) { const o = LAB.porCaida({ i: ic / n, v, fases, mat, k, largo }, num(c.caidaMax) || 3); if (o) { k = o.c.k; d = o; porCaida = true; } else return null; }
    return { x, k, d, porCaida };
  }
  function resolver(p) {
    let par = p.par === 'auto' ? 0 : Math.max(1, Math.round(num(p.par))), u = null;
    if (par) u = uno({ ...p, n: par });
    else for (par = 1; par <= 12; par++) { u = uno({ ...p, n: par }); if (u && LAB.T.findIndex((z) => z.k === u.k) <= MAX_UNO) break; }
    if (!u) return null;
    const { prot, hilos } = p, c = S.cond, mat = c.mat;
    let { x, k, d, porCaida } = u;
    const ix = (q) => LAB.T.findIndex((z) => z.k === q), te = prot && LAB.tierraEquipos(prot);
    let tk = te && (mat === 'al' ? te.al : te.cu);
    if (tk && porCaida) { const need = LAB.T[ix(tk)].cmil * (LAB.T[ix(k)].cmil / x.c.cmil), t2 = LAB.T.find((z) => z.cmil >= need - 1); if (t2) tk = t2.k; } // 250-122(b)
    if (tk && ix(tk) > ix(k)) tk = k; // 250-122(a)
    const filas = [{ n: hilos, k, tipo: 'thhn' }, ...(tk ? [{ n: 1, k: tk, tipo: 'thhn' }] : [])].filter((f) => LAB.CALIB_D.includes(f.k));
    const du = LAB.ducto({ tipo: c.ducto, filas });
    return { x, k, d, porCaida, tk, du: du.elegido, par };
  }
  const mat = () => (S.cond.mat === 'al' ? 'Al' : 'Cu');
  const AISL = { 60: 'TW 60 °C', 75: 'THW 75 °C', 90: 'THHN 90 °C' };
  const u = (q) => `${q}${(LAB.T.find((z) => z.k === q) || {}).kcmil ? ' kcmil' : ' AWG'}`;
  // Cuadro de resultados: una fila por elemento, con el mismo color que en el unifilar
  const spec = (cls, t, v, sub = '') => `<div class="lab-sp lab-sp-${cls}"><i></i><span>${t}</span><strong>${v}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;

  // Diagrama unifilar vertical (símbolos IEC): tablero → Q1 → (KM1 + F1) → cable → carga
  function diagrama({ fuente, prot, polos, motor, rele, fase, neutro, tierra, hilos, par, ducto, largo, carga, sub }) {
    const X = 66, TX = 112, W = 340, t = (x, y, s, c = '', a = 'start') => `<text x="${x}" y="${y}" text-anchor="${a}" class="${c}">${E(s)}</text>`;
    const ln = (x1, y1, x2, y2, c = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${c ? ` class="${c}"` : ''}/>`;
    let s = `<rect x="14" y="22" width="120" height="7" rx="2" class="lab-d-bus"/>${t(14, 14, 'TABLERO', 'lab-d-tag')}${t(78, 14, fuente, 'lab-d-sub')}`;
    // Q1: interruptor automático
    s += ln(X, 29, X, 52) + `<g class="lab-d-q">${ln(X - 5, 47, X + 5, 57)}${ln(X + 5, 47, X - 5, 57)}${ln(X, 88, X + 15, 56)}</g>` + ln(X, 88, X, 104);
    s += t(TX, 62, 'Q1', 'lab-d-tag lab-c-q') + t(TX, 77, `Interruptor ${polos}P · ${prot} A`, 'lab-d-v') + t(TX, 90, motor ? 'Protección del circuito del motor' : 'Termomagnético', 'lab-d-sub');
    let y = 104;
    if (motor) {
      s += `<g class="lab-d-km"><path d="M${X - 5} ${y + 10} a5 5 0 0 0 10 0"/>${ln(X, y + 44, X + 15, y + 12)}</g>` + ln(X, y, X, y + 10) + ln(X, y + 44, X, y + 58);
      s += t(TX, y + 24, 'KM1', 'lab-d-tag lab-c-km') + t(TX, y + 38, 'Contactor', 'lab-d-v');
      y += 58;
      s += `<g class="lab-d-km"><rect x="${X - 13}" y="${y}" width="26" height="24" rx="3"/><path d="M${X - 8} ${y + 12} h4 v-6 h8 v12 h4" class="lab-d-fino"/></g>` + ln(X, y + 24, X, y + 38);
      s += t(TX, y + 9, 'F1', 'lab-d-tag lab-c-km') + t(TX, y + 23, `Relé térmico ${rele}`, 'lab-d-v');
      y += 38;
    }
    // cable: fases (+N) en azul con la marca de cuántos conductores, tierra verde aparte
    const y2 = y + 128;
    s += ln(X, y, X, y2, 'lab-d-cable') + ln(X - 7, y + 30, X + 7, y + 22, 'lab-d-cable-f') + t(X - 12, y + 30, String(hilos), 'lab-d-n', 'end');
    if (tierra) s += ln(30, y + 8, 30, y2 + 30, 'lab-d-tierra') + ln(30, y + 8, X, y + 8, 'lab-d-tierra') + `<g class="lab-d-gnd">${ln(20, y2 + 30, 40, y2 + 30)}${ln(24, y2 + 35, 36, y2 + 35)}${ln(28, y2 + 40, 32, y2 + 40)}</g>`;
    let ty = y + 18;
    const lin = (s2, c) => { s += t(TX, ty, s2, c); ty += 15; };
    if (par > 1) lin(`${par} juegos en paralelo, cada uno:`, 'lab-d-sub');
    lin(`${hilos - (neutro ? 1 : 0)}×${u(fase)}${neutro ? ` + N ${u(fase)}` : ''}`, 'lab-d-v lab-c-c');
    if (tierra) lin(`T ${u(tierra)}`, 'lab-d-v lab-c-t');
    lin(`${mat()} · ${AISL[S.cond.aisl] || ''}`, 'lab-d-sub');
    if (ducto) lin(ducto, 'lab-d-sub lab-c-du');
    if (largo) lin(largo, 'lab-d-sub');
    // carga
    if (motor) s += `<circle cx="${X}" cy="${y2 + 24}" r="22" class="lab-d-load"/>${t(X, y2 + 27, 'M', 'lab-d-m', 'middle')}${t(X, y2 + 39, polos === 3 ? '3~' : '1~', 'lab-d-sub', 'middle')}`;
    else s += `<rect x="${X - 24}" y="${y2}" width="48" height="40" rx="5" class="lab-d-load"/>${ln(X - 14, y2 + 30, X + 14, y2 + 10, 'lab-d-fino')}`;
    s += t(TX, y2 + 22, carga, 'lab-d-v') + t(TX, y2 + 36, sub, 'lab-d-sub');
    return `<svg class="lab-diag" viewBox="0 0 ${W} ${y2 + 52}" role="img" aria-label="Diagrama unifilar">${s}</svg>`;
  }
  const parOp = [['auto', 'Automático'], ...[1, 2, 3, 4, 5, 6, 8].map((n) => [String(n), String(n)])];
  const ductoTxt = (r) => (r.du ? `${r.par > 1 ? `${r.par} ductos de ` : 'Ducto '}${r.du.t}" ${DCORTO[S.cond.ducto] || ''}` : '');
  const resultado = (diag, filas) => `<div class="lab-sec">Resultado</div><div class="lab-res2"><div class="lab-diag-box">${diag}</div><div class="lab-sps">${filas}</div></div>`;
  const caidaSpec = (r) => (!r.d ? spec('no', 'Caída de tensión', '—', 'Escribe la longitud para revisarla')
    : spec(r.porCaida ? 'av' : 'ok', 'Caída de tensión', `${N(r.d.pct, 1)} %`, r.porCaida ? `Se subió el calibre para no pasar de ${N(num(S.cond.caidaMax), 1)} %` : `Cumple (máx. ${N(num(S.cond.caidaMax), 1)} %)`));
  const condSpec = (r) => spec('c', 'Conductor de fase', u(r.k), `${r.par > 1 ? `${r.par} por fase · ` : ''}${mm(r.k)} · ${mat()} ${AISL[S.cond.aisl] || ''}`);
  const ductoSpec = (r) => spec('du', 'Ducto', r.du ? `${r.du.t}"` : '—', r.du ? `${r.par > 1 ? `${r.par} ductos · ` : ''}${DCORTO[S.cond.ducto] || ''} · llenado ${N(r.du.pct, 0)} %${r.par > 1 ? ' c/u' : ''}` : 'No cabe en los tamaños de la tabla');

  const icono = (m) => (m ? '<span class="lab-ico lab-ico-m">M</span>' : '<span class="lab-ico lab-ico-c"><svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg></span>');
  function vistaCircuitos() {
    const a = S.carga, m = S.motor, hp = LAB.HP.filter(([k]) => (m.fases === '1' ? LAB.MONO[k] : LAB.TRI[k]));
    return `${condiciones()}<div class="lab-dos">
      <div class="admin-card lab-circ lab-circ-c"><div class="lab-hd">${icono(0)}<div><h2>Carga general</h2><small>Alimentador o ramal hacia una carga</small></div></div>
        <div class="lab-sec">Datos</div><div class="lab-f lab-f-c">
        ${campo('Potencia', `<div class="lab-par">${inp('carga.p', a.p, 'min="0"')}${sel('carga.unidad', [['W', 'W'], ['kW', 'kW'], ['VA', 'VA'], ['kVA', 'kVA'], ['HP', 'HP']], a.unidad)}</div>`)}
        ${campo('Sistema', sel('carga.fases', OP.fases, a.fases))}${campo('Tensión V', inp('carga.v', a.v, 'min="1"'))}${campo('FP', inp('carga.fp', a.fp, 'min="0.1" max="1" step="0.01"'))}${campo('Longitud m', inp('carga.largo', a.largo, 'min="0" placeholder="—"'))}${campo('Conductores por fase', sel('carga.par', parOp, a.par), 'Automático: un conductor por fase hasta 500 kcmil; si se necesita más, conductores en paralelo de 1/0 o mayor, cada juego en su ducto.')}</div>
        <div class="lab-chks">${chk('carga.continua', a.continua, 'Carga continua (× 125 %)')}${chk('carga.neutro', a.neutro, 'Con neutro')}</div>
        <div id="lab-res-carga"></div></div>
      <div class="admin-card lab-circ lab-circ-m"><div class="lab-hd">${icono(1)}<div><h2>Motor</h2><small>Circuito ramal de un motor (sección 430)</small></div></div>
        <div class="lab-sec">Datos</div><div class="lab-f lab-f-c">
        ${campo('Potencia', sel('motor.hp', hp.map(([k, , kw]) => [k, `${k} HP · ${N(kw, 2)} kW`]), m.hp))}${campo('Sistema', sel('motor.fases', OP.fases, m.fases))}${campo('Tensión V', inp('motor.v', m.v, 'min="1"'))}
        ${campo('Protección', sel('motor.prot', Object.entries(LAB.PROT).map(([k, [t, p]]) => [k, `${t.replace('Interruptor automático de tiempo inverso', 'Breaker').replace('Interruptor de disparo instantáneo', 'Disparo instantáneo').replace('Fusible de elemento dual (con retardo)', 'Fusible dual').replace('Fusible sin retardo de tiempo', 'Fusible sin retardo')} ${p} %`]), m.prot))}${campo('Longitud m', inp('motor.largo', m.largo, 'min="0" placeholder="—"'))}${campo('Conductores por fase', sel('motor.par', parOp, m.par), 'Automático: un conductor por fase hasta 500 kcmil; si se necesita más, conductores en paralelo de 1/0 o mayor.')}</div>
        <div class="lab-chks">${chk('motor.fs', m.fs, 'Factor de servicio ≥ 1,15')}</div>
        <div id="lab-res-motor"></div></div></div>`;
  }
  const noAlcanza = (s, txt) => nota(s.par && s.par !== 'auto' ? 'Con esos conductores por fase no alcanza: sube la cantidad o déjalo en Automático.' : txt, true);
  function calcCargaC() {
    const s = S.carga, fases = +s.fases, v = num(s.v), i = LAB.corriente({ p: num(s.p), unidad: s.unidad, v, fases, fp: num(s.fp) || 1 });
    if (!(i > 0)) return nota('Escribe la potencia y la tensión.');
    const id = s.continua ? i * 1.25 : i, prot = LAB.estandarArriba(id), hilos = fases === 3 ? 3 : 2, neutro = !!s.neutro && fases === 3;
    const r = resolver({ id, ic: i, prot, fases, v, largo: num(s.largo), hilos: hilos + (neutro ? 1 : 0), par: s.par || 'auto' });
    if (!r) return noAlcanza(s, 'Ningún calibre ni juego en paralelo lleva esa corriente con estas condiciones.');
    const polos = fases === 3 ? 3 : v > 150 ? 2 : 1, red = `${N(v, 0)} V · ${fases === 3 ? '3F' : '1F'}`;
    const diag = diagrama({ fuente: red, prot, polos, fase: r.k, neutro, tierra: r.tk, hilos: hilos + (neutro ? 1 : 0), par: r.par, ducto: ductoTxt(r), largo: num(s.largo) ? `${N(num(s.largo), 0)} m` : '', carga: `Carga ${N(num(s.p), 2)} ${s.unidad}`, sub: red });
    return resultado(diag, spec('i', 'Corriente', A(i), s.continua ? `De diseño ${A(id)} (× 125 %)` : 'Corriente de la carga')
      + spec('q', 'Protección · Q1', `${polos}P · ${prot} A`, 'Interruptor termomagnético')
      + condSpec(r) + (neutro ? spec('c2', 'Neutro', u(r.k), 'Igual a la fase') : '')
      + spec('t', 'Tierra', r.tk ? u(r.tk) : '—', r.tk ? `Según la protección de ${prot} A (250-122)${r.porCaida ? ', aumentada por caída' : ''}` : '') + ductoSpec(r) + caidaSpec(r));
  }
  function calcMotorC() {
    const s = S.motor, fases = +s.fases, v = num(s.v), m = LAB.corrienteMotor({ hp: s.hp, fases, v });
    if (!m) return nota('Esa potencia no está en la tabla para este sistema.');
    const [, pct] = LAB.PROT[s.prot], prot = LAB.estandarArriba((m.i * pct) / 100), rele = m.i * (s.fs ? 1.25 : 1.15), hilos = fases === 3 ? 3 : 2;
    const r = resolver({ id: m.i * 1.25, ic: m.i, prot, fases, v, largo: num(s.largo), excluir240: true, hilos, par: s.par || 'auto', motor: true });
    if (!r) return noAlcanza(s, 'Ningún calibre lleva esa corriente.');
    const polos = fases === 3 ? 3 : v > 150 ? 2 : 1, fus = s.prot === 'dual' || s.prot === 'fusible', red = `${N(v, 0)} V · ${fases === 3 ? '3F' : '1F'}`;
    const diag = diagrama({ fuente: red, prot, polos, motor: true, rele: A(rele), fase: r.k, tierra: r.tk, hilos, par: r.par, ducto: ductoTxt(r), largo: num(s.largo) ? `${N(num(s.largo), 0)} m` : '', carga: `Motor ${s.hp} HP`, sub: red });
    return resultado(diag, spec(m.estimada ? 'av' : 'i', 'Corriente', A(m.i), m.estimada ? 'Estimada: confirma con la placa' : `Tabla 430-150, ${m.vt} V`)
      + spec('q', `Protección · Q1`, `${polos}P · ${prot} A`, `${fus ? 'Fusible' : 'Breaker'}, máx. ${pct} % (430-52)`)
      + spec('km', 'Contactor y relé · KM1/F1', A(rele), `Relé al ${s.fs ? 125 : 115} % de la placa`)
      + condSpec(r) + spec('t', 'Tierra', r.tk ? u(r.tk) : '—', r.tk ? `Según la protección de ${prot} A (250-122)${r.porCaida ? ', aumentada por caída' : ''}` : '') + ductoSpec(r) + caidaSpec(r));
  }
  const calcCircuitos = () => { const a = $('lab-res-carga'), b = $('lab-res-motor'); if (a) a.innerHTML = calcCargaC(); if (b) b.innerHTML = calcMotorC(); return null; };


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
    try { const h = VISTA[tab][1](); if (r && h != null) r.innerHTML = h; } catch (e) { (r || $('lab-res-carga') || {}).innerHTML = nota(`No se pudo calcular: ${E(e.message)}`, true); }
  }
  function poner(ruta, v) { const p = ruta.split('.'); let o = tab === 'circuitos' ? S : S[tab]; while (p.length > 1) o = o[p.shift()]; o[p[0]] = v; }
  let listo = false;
  function enganchar() {
    const m = $('modulo-laboratorio'); if (!m || listo) return; listo = true;
    const cambio = (ev) => {
      const el = ev.target, k = el.dataset.k; if (!k) return;
      poner(k, el.type === 'checkbox' ? el.checked : el.value); guardar();
      // Cambios que cambian el formulario mismo
      if (k === 'motor.fases' || (tab === 'acometida' && k === 'modo')) {
        if (k === 'motor.fases' && !(S.motor.fases === '1' ? LAB.MONO : LAB.TRI)[S.motor.hp]) S.motor.hp = S.motor.fases === '1' ? '1' : '1/2';
        pintar(); return;
      }
      calcular();
    };
    m.addEventListener('input', cambio); m.addEventListener('change', cambio);
    m.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-lab-tab],[data-lab]'); if (!b) return;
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
