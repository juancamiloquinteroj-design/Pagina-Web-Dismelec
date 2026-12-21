// DISMELEC -- módulo "Laboratorio Eléctrico": calculadoras con las tablas de la
// NTC 2050 (lab-normas.js). No guarda nada en Firestore; lo último escrito en cada
// calculadora queda en el navegador (localStorage) para no volver a digitarlo.
const PLAB = (() => {
  const E = (s) => PY.esc(s), $ = (id) => document.getElementById(id);
  const TABS = [
    ['carga', 'Conductor por carga'], ['motor', 'Motores'], ['tabla', 'Tabla 310-16'], ['ductos', 'Ductos'],
    ['tierra', 'Tierra de equipos'], ['acometida', 'Tierra de acometida'],
  ];
  const GUARDA = 'dismelec-lab';
  const BASE = {
    carga: { p: 10, unidad: 'kW', fases: '3', v: 220, fp: 0.9, continua: true, mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, largo: '', caidaMax: 3 },
    motor: { hp: '10', fases: '3', v: 220, prot: 'breaker', fs: true, mat: 'cu', aisl: '90', term: 'auto', tamb: 30, n: 3, largo: '', caidaMax: 3 },
    tabla: { ver: 'ambos', tamb: 30, n: 3, buscar: '' },
    ductos: { tipo: 'pvc40', filas: [{ n: 3, k: '8', tipo: 'thhn' }, { n: 1, k: '10', tipo: 'desnudo' }] },
    tierra: { prot: 60 },
    acometida: { modo: 'conductor', k: '2/0', mat: 'cu', paralelo: 1, i: 150, aisl: '75', tamb: 30 },
  };
  let tab = 'carga', S = leer();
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
  const campo = (t, h, ayuda = '') => `<label class="lab-c"><span>${t}${ayuda ? ` <i class="lab-ay" title="${E(ayuda)}">?</i>` : ''}</span>${h}</label>`;
  const chk = (k, v, t) => `<label class="lab-chk"><input type="checkbox" data-k="${k}"${v ? ' checked' : ''}> ${t}</label>`;
  const OP = {
    mat: [['cu', 'Cobre'], ['al', 'Aluminio']],
    aisl: [['60', '60 °C (TW, UF)'], ['75', '75 °C (THW, THWN, XHHW)'], ['90', '90 °C (THHN, THWN-2, XHHW-2)']],
    term: [['auto', 'Automático (110-14(c))'], ['60', '60 °C'], ['75', '75 °C']],
    fases: [['1', 'Monofásico'], ['3', 'Trifásico']],
  };
  const condiciones = (s) => `<div class="lab-grupo"><h3>Conductor e instalación</h3><div class="lab-f">
    ${campo('Material', sel('mat', OP.mat, s.mat))}${campo('Aislamiento', sel('aisl', OP.aisl, s.aisl), 'Columna de la tabla 310-16 desde la que se aplican los factores.')}
    ${campo('Terminales', sel('term', OP.term, s.term), 'Automático: 60 °C si el circuito es de 100 A o menos o el calibre está entre 14 y 1 AWG; 75 °C por encima. Si el equipo está marcado para 75 °C, escoge 75 °C.')}
    ${campo('Temperatura ambiente (°C)', inp('tamb', s.tamb, 'min="0" max="85"'))}${campo('Conductores portadores en el ducto', inp('n', s.n, 'min="1" step="1"'), 'Fases y neutros que llevan corriente en la misma canalización (310-15(b)(2)). El conductor de tierra no cuenta.')}
    ${campo('Longitud del circuito (m)', inp('largo', s.largo, 'min="0" placeholder="Opcional"'), 'Para la caída de tensión.')}${campo('Caída máxima (%)', inp('caidaMax', s.caidaMax, 'min="0.5" max="10"'), 'Recomendación de la NTC 2050: 3 % en circuitos ramales y 5 % en total.')}</div></div>`;

  // ---- piezas de resultado
  const fila = (t, v, sub = '') => `<div class="lab-r"><span>${t}</span><strong>${v}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const nota = (t, mala) => `<p class="lab-nota${mala ? ' mala' : ''}">${t}</p>`;
  function detalle(x, s) {
    return `<table class="pa-tabla lab-det"><tbody>
      <tr><td>Capacidad en tabla 310-16 (${s.aisl} °C, ${s.mat === 'al' ? 'aluminio' : 'cobre'})</td><td class="n">${A(x.base, 0)}</td></tr>
      <tr><td>Factor por temperatura ambiente (${N(s.tamb, 0)} °C)</td><td class="n">× ${N(x.f1)}</td></tr>
      <tr><td>Factor por ${N(s.n, 0)} conductores portadores</td><td class="n">× ${N(x.f2)}</td></tr>
      <tr><td>Capacidad corregida</td><td class="n">${A(x.corr)}</td></tr>
      <tr><td>Límite por los terminales (${x.tt} °C, 110-14(c))</td><td class="n">${A(x.lim, 0)}</td></tr>
      <tr class="tot"><td>Capacidad final del conductor</td><td class="n">${A(x.final)}</td></tr></tbody></table>`;
  }
  function bloqueCaida(s, i, fases, k) {
    const largo = num(s.largo);
    if (!largo) return '';
    const d = LAB.caida({ i, v: num(s.v), fases, mat: s.mat, k, largo }), max = num(s.caidaMax) || 3;
    if (!d) return nota('No hay resistencia en la tabla 8 para ese calibre.');
    const ok = d.pct <= max + 1e-9, otro = ok ? null : LAB.porCaida({ i, v: num(s.v), fases, mat: s.mat, k, largo }, max);
    return `<div class="lab-grupo"><h3>Caída de tensión</h3>${fila('Caída con ' + cal(k), `${N(d.pct)} %`, `${N(d.dv)} V en ${N(largo, 0)} m · R = ${N(d.r, 4)} Ω/km`)}
      ${ok ? nota(`Cumple con el ${N(max, 1)} %.`) : nota(`Pasa del ${N(max, 1)} %. ${otro ? `Por caída de tensión usa <b>${cal(otro.c.k)}</b> (${N(otro.pct)} %).` : 'Ningún calibre de la tabla 8 lo cumple: revisa la longitud o divide el circuito.'}`, true)}
      <p class="lab-pie">Aproximada con la resistencia en c.c. a 75 °C (capítulo 9, tabla 8); no incluye la reactancia.</p></div>`;
  }

  // ---------------------------------------------------------------- conductor por carga
  function vistaCarga() {
    const s = S.carga;
    return `<div class="lab-col"><div class="admin-card lab-form"><h2>Conductor por carga</h2><p class="pa-sub">Escribe la potencia y la tensión: calcula la corriente, aplica los factores de la NTC 2050 y te dice qué conductor, protección y tierra usar.</p>
      <div class="lab-grupo"><h3>Carga</h3><div class="lab-f">
        ${campo('Potencia', `<div class="lab-par">${inp('p', s.p, 'min="0"')}${sel('unidad', [['W', 'W'], ['kW', 'kW'], ['VA', 'VA'], ['kVA', 'kVA'], ['HP', 'HP']], s.unidad)}</div>`)}
        ${campo('Sistema', sel('fases', OP.fases, s.fases))}${campo('Tensión (V)', inp('v', s.v, 'min="1"'), 'Trifásico: tensión entre fases. Monofásico: la tensión a la que se conecta la carga.')}
        ${campo('Factor de potencia', inp('fp', s.fp, 'min="0.1" max="1" step="0.01"'), 'Solo para W, kW y HP.')}
        ${chk('continua', s.continua, 'Carga continua (3 horas o más): × 125 % (210-19, 215-2)')}</div></div>
      ${condiciones(s)}</div><div class="admin-card lab-res" id="lab-res"></div></div>`;
  }
  function calcCarga() {
    const s = S.carga, fases = +s.fases, v = num(s.v), i = LAB.corriente({ p: num(s.p), unidad: s.unidad, v, fases, fp: num(s.fp) || 1 });
    if (!(i > 0)) return nota('Escribe la potencia y la tensión.');
    const di = s.continua ? i * 1.25 : i, prot = LAB.estandarArriba(di);
    const x = LAB.conductor({ i: di, prot, mat: s.mat, aisl: s.aisl, term: s.term, tamb: num(s.tamb), n: Math.max(1, Math.round(num(s.n))) });
    const t = prot && LAB.tierraEquipos(prot);
    return `${fila('Corriente de la carga', A(i, 2), fases === 3 ? `I = P / (√3 · V${s.unidad === 'kVA' || s.unidad === 'VA' ? '' : ' · FP'})` : `I = P / (V${s.unidad === 'kVA' || s.unidad === 'VA' ? '' : ' · FP'})`)}
      ${s.continua ? fila('Corriente de diseño (× 125 %)', A(di, 2)) : ''}
      ${fila('Protección', prot ? `${prot} A` : '—', 'Capacidad normalizada inmediatamente superior (240-6)')}
      ${x ? `<div class="lab-dest"><span>Conductor</span><strong>${cal(x.c.k)}</strong><small>${mm(x.c.k)} · ${s.mat === 'al' ? 'aluminio' : 'cobre'} ${s.aisl} °C</small></div>${detalle(x, s)}` : nota('Ningún calibre de la tabla lleva esa corriente con estas condiciones: usa conductores en paralelo o cambia las condiciones.', true)}
      ${t ? fila('Conductor de tierra de equipos', `${cal(s.mat === 'al' ? t.al : t.cu)}`, `Tabla 250-122 para ${prot} A`) : ''}
      ${x ? bloqueCaida(s, i, fases, x.c.k) : ''}`;
  }

  // ---------------------------------------------------------------- motores
  function vistaMotor() {
    const s = S.motor, hp = LAB.HP.filter(([k]) => (s.fases === '1' ? LAB.MONO[k] : LAB.TRI[k]));
    return `<div class="lab-col"><div class="admin-card lab-form"><h2>Motores</h2><p class="pa-sub">Corriente de plena carga de las tablas 430-148 y 430-150, conductor al 125 % (430-22), protección (430-52), relé térmico (430-32) y tierra (250-122).</p>
      <div class="lab-grupo"><h3>Motor</h3><div class="lab-f">
        ${campo('Sistema', sel('fases', OP.fases, s.fases))}${campo('Potencia', sel('hp', hp.map(([k, , kw]) => [k, `${k} HP (${N(kw, 2)} kW)`]), s.hp))}
        ${campo('Tensión (V)', inp('v', s.v, 'min="1"'), 'Las tablas traen 115, 200, 208, 230, 460 y 575 V; 220–240 V usan la de 230 V y 440–480 V la de 460 V.')}
        ${campo('Protección contra cortocircuito', sel('prot', Object.entries(LAB.PROT).map(([k, [t, p]]) => [k, `${t} (${p} %)`]), s.prot))}
        ${chk('fs', s.fs, 'Factor de servicio ≥ 1,15 o elevación de temperatura ≤ 40 °C (relé al 125 %)')}</div></div>
      ${condiciones(s)}</div><div class="admin-card lab-res" id="lab-res"></div></div>`;
  }
  function calcMotor() {
    const s = S.motor, fases = +s.fases, v = num(s.v), m = LAB.corrienteMotor({ hp: s.hp, fases, v });
    if (!m) return nota('Esa potencia no está en la tabla para este sistema.');
    const ic = m.i * 1.25, [tp, pct] = LAB.PROT[s.prot], max = (m.i * pct) / 100, std = LAB.estandarArriba(max), rel = m.i * (s.fs ? 1.25 : 1.15);
    const x = LAB.conductor({ i: ic, mat: s.mat, aisl: s.aisl, term: s.term, tamb: num(s.tamb), n: Math.max(1, Math.round(num(s.n))), excluir240: true });
    let t = std && LAB.tierraEquipos(std), tk = t && (s.mat === 'al' ? t.al : t.cu);
    if (x && tk && LAB.T.findIndex((c) => c.k === tk) > LAB.T.indexOf(x.c)) tk = x.c.k; // 250-122(a): no mayor que los de fase
    return `${fila('Corriente de plena carga', A(m.i, 2), m.estimada ? `Estimada desde la columna de ${m.vt} V (la tabla no trae ${N(v, 0)} V)` : `Tabla ${fases === 3 ? '430-150' : '430-148'}, columna de ${m.vt} V`)}
      ${m.estimada ? nota('La tabla no trae esta tensión: el valor se escaló desde la columna más cercana. Confírmalo con la placa del motor.', true) : ''}
      ${fila('Corriente para el conductor (× 125 %)', A(ic, 2), '430-22')}
      ${x ? `<div class="lab-dest"><span>Conductor</span><strong>${cal(x.c.k)}</strong><small>${mm(x.c.k)} · ${s.mat === 'al' ? 'aluminio' : 'cobre'} ${s.aisl} °C</small></div>${detalle(x, s)}` : nota('Ningún calibre lleva esa corriente con estas condiciones.', true)}
      <div class="lab-grupo"><h3>Protección (430-52)</h3>${fila(tp, `máx. ${A(max)}`, `${pct} % de ${A(m.i, 2)}`)}${fila('Capacidad normalizada', std ? `${std} A` : '—', std && std !== max ? 'Si el máximo no es normalizado se permite el inmediatamente superior (430-52(c)(1) excepción 1)' : '')}</div>
      <div class="lab-grupo"><h3>Sobrecarga (430-32)</h3>${fila('Relé térmico', `máx. ${A(rel)}`, `${s.fs ? 125 : 115} % de la corriente de placa (aquí, la de tabla)`)}</div>
      ${tk ? fila('Conductor de tierra de equipos', cal(tk), `Tabla 250-122 para ${std} A`) : ''}
      ${x ? bloqueCaida({ ...s, v }, m.i, fases, x.c.k) : ''}
      <p class="lab-pie">Para el relé térmico usa la corriente de la placa del motor; para el conductor y la protección se usa la de tabla (430-6).</p>`;
  }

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
  const VISTA = { carga: [vistaCarga, calcCarga], motor: [vistaMotor, calcMotor], tabla: [vistaTabla, calcTabla], ductos: [vistaDuctos, calcDuctos], tierra: [vistaTierra, calcTierra], acometida: [vistaAcometida, calcAcometida] };
  function pintar() {
    const m = $('modulo-laboratorio'); if (!m) return;
    m.innerHTML = `<div class="lab"><div class="admin-tabs">${TABS.map(([k, t]) => `<button type="button" class="admin-tab-btn${k === tab ? ' active' : ''}" data-lab-tab="${k}">${t}</button>`).join('')}</div>
      <div class="lab-cuerpo">${VISTA[tab][0]()}</div><p class="lab-pie lab-aviso">Herramienta de apoyo basada en la NTC 2050. Verifica siempre con la norma vigente, el RETIE y los datos del fabricante.</p></div>`;
    calcular();
  }
  function calcular() { const r = $('lab-res'); if (r) { try { r.innerHTML = VISTA[tab][1](); } catch (e) { r.innerHTML = nota(`No se pudo calcular: ${E(e.message)}`, true); } } }
  function poner(ruta, v) { const p = ruta.split('.'); let o = S[tab]; while (p.length > 1) o = o[p.shift()]; o[p[0]] = v; }
  let listo = false;
  function enganchar() {
    const m = $('modulo-laboratorio'); if (!m || listo) return; listo = true;
    const cambio = (ev) => {
      const el = ev.target, k = el.dataset.k; if (!k) return;
      poner(k, el.type === 'checkbox' ? el.checked : el.value); guardar();
      // Cambios que cambian el formulario mismo
      if ((tab === 'motor' && k === 'fases') || (tab === 'acometida' && k === 'modo')) {
        if (tab === 'motor' && !(S.motor.fases === '1' ? LAB.MONO : LAB.TRI)[S.motor.hp]) S.motor.hp = S.motor.fases === '1' ? '1' : '1/2';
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
  function irA(t) { if (VISTA[t]) { tab = t; if (!$('modulo-laboratorio').hidden) pintar(); } }
  function mostrar() { enganchar(); pintar(); }
  return { mostrar, irA, tabActual: () => tab };
})();
