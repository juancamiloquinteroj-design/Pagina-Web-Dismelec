// DISMELEC -- Laboratorio Eléctrico: tablas de la NTC 2050 (equivalentes a las del
// NEC: 310-16 = 310.15(B)(16), 430-148/150 = 430.248/250, 250-122, 250-66 y
// capítulo 9) y los cálculos que las usan. Sin pantalla: la UI está en
// admin-laboratorio.js. Global LAB.
const LAB = (() => {
  // ---------------------------------------------------------------- conductores
  // Tabla 310-16: capacidad de corriente (A), no más de 3 conductores portadores
  // en canalización, cable o directamente enterrados, temperatura ambiente 30 °C.
  // [Cu 60, Cu 75, Cu 90, Al 60, Al 75, Al 90]; mm² y área en circular mils.
  const T = [
    ['18', 0.823, 1620, [null, null, 14, null, null, null]],
    ['16', 1.31, 2580, [null, null, 18, null, null, null]],
    ['14', 2.08, 4110, [15, 20, 25, null, null, null]],
    ['12', 3.31, 6530, [20, 25, 30, 15, 20, 25]],
    ['10', 5.26, 10380, [30, 35, 40, 25, 30, 35]],
    ['8', 8.37, 16510, [40, 50, 55, 35, 40, 45]],
    ['6', 13.3, 26240, [55, 65, 75, 40, 50, 55]],
    ['4', 21.2, 41740, [70, 85, 95, 55, 65, 75]],
    ['3', 26.7, 52620, [85, 100, 115, 65, 75, 85]],
    ['2', 33.6, 66360, [95, 115, 130, 75, 90, 100]],
    ['1', 42.4, 83690, [110, 130, 145, 85, 100, 115]],
    ['1/0', 53.5, 105600, [125, 150, 170, 100, 120, 135]],
    ['2/0', 67.4, 133100, [145, 175, 195, 115, 135, 150]],
    ['3/0', 85.0, 167800, [165, 200, 225, 130, 155, 175]],
    ['4/0', 107, 211600, [195, 230, 260, 150, 180, 205]],
    ['250', 127, 250000, [215, 255, 290, 170, 205, 230]],
    ['300', 152, 300000, [240, 285, 320, 195, 230, 260]],
    ['350', 177, 350000, [260, 310, 350, 210, 250, 280]],
    ['400', 203, 400000, [280, 335, 380, 225, 270, 305]],
    ['500', 253, 500000, [320, 380, 430, 260, 310, 350]],
    ['600', 304, 600000, [350, 420, 475, 285, 340, 385]],
    ['700', 355, 700000, [385, 460, 520, 315, 375, 425]],
    ['750', 380, 750000, [400, 475, 535, 320, 385, 435]],
    ['800', 405, 800000, [410, 490, 555, 330, 395, 445]],
    ['900', 456, 900000, [435, 520, 585, 355, 425, 480]],
    ['1000', 507, 1000000, [455, 545, 615, 375, 445, 500]],
    ['1250', 633, 1250000, [495, 590, 665, 405, 485, 545]],
    ['1500', 760, 1500000, [525, 625, 705, 435, 520, 585]],
    ['1750', 887, 1750000, [545, 650, 735, 455, 545, 615]],
    ['2000', 1013, 2000000, [555, 665, 750, 470, 560, 630]],
  ].map(([k, mm2, cmil, a]) => ({ k, mm2, cmil, a, kcmil: !/\//.test(k) && +k >= 250 }));
  const TEMPS = [60, 75, 90];
  const etiqueta = (k) => { const c = T.find((x) => x.k === k); return c ? (c.kcmil ? `${k} kcmil` : `${k} AWG`) : k; };
  const amp = (c, mat, t) => c.a[(mat === 'al' ? 3 : 0) + TEMPS.indexOf(+t)];
  const AISL = {
    60: 'TW, UF',
    75: 'RHW, THHW, THW, THWN, XHHW, USE, ZW',
    90: 'THHN, THWN-2, THW-2, XHHW-2, RHH, RHW-2, USE-2, XHH, FEP, MI, SIS, TBS, ZW-2',
  };

  // Factores de corrección por temperatura ambiente (base 30 °C) para 60/75/90 °C
  const FT = [
    [10, '10 o menos', [1.29, 1.20, 1.15]], [15, '11–15', [1.22, 1.15, 1.12]], [20, '16–20', [1.15, 1.11, 1.08]], [25, '21–25', [1.08, 1.05, 1.04]],
    [30, '26–30', [1.00, 1.00, 1.00]], [35, '31–35', [0.91, 0.94, 0.96]], [40, '36–40', [0.82, 0.88, 0.91]], [45, '41–45', [0.71, 0.82, 0.87]],
    [50, '46–50', [0.58, 0.75, 0.82]], [55, '51–55', [0.41, 0.67, 0.76]], [60, '56–60', [null, 0.58, 0.71]], [65, '61–65', [null, 0.47, 0.65]],
    [70, '66–70', [null, 0.33, 0.58]], [75, '71–75', [null, null, 0.50]], [80, '76–80', [null, null, 0.41]], [85, '81–85', [null, null, 0.29]],
  ];
  const ft = (tamb, t) => { const f = FT.find((x) => tamb <= x[0]); return f ? f[2][TEMPS.indexOf(+t)] : null; };
  // Ajuste por más de 3 conductores portadores de corriente en la misma canalización
  const FA = [[3, 1], [6, 0.8], [9, 0.7], [20, 0.5], [30, 0.45], [40, 0.4], [Infinity, 0.35]];
  const fa = (n) => FA.find((x) => n <= x[0])[1];
  const FA_TXT = [['1 a 3', '100 %'], ['4 a 6', '80 %'], ['7 a 9', '70 %'], ['10 a 20', '50 %'], ['21 a 30', '45 %'], ['31 a 40', '40 %'], ['41 o más', '35 %']];

  // 240-4(d): protección máxima de conductores pequeños
  const P240 = { cu: { 14: 15, 12: 20, 10: 30 }, al: { 12: 15, 10: 25 } };
  // 240-6(a): capacidades nominales normalizadas de interruptores y fusibles (A)
  const ESTANDAR = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500, 600, 700, 800, 1000, 1200, 1600, 2000, 2500, 3000, 4000, 5000, 6000];
  const estandarArriba = (i) => ESTANDAR.find((x) => x >= i - 1e-9) || null;
  const estandarAbajo = (i) => [...ESTANDAR].reverse().find((x) => x <= i + 1e-9) || null;

  // Resistencia c.c. a 75 °C (capítulo 9, tabla 8), ohm/km, conductor cableado sin recubrir
  const R = {
    cu: { 14: 10.1, 12: 6.33, 10: 3.97, 8: 2.51, 6: 1.61, 4: 1.01, 3: 0.804, 2: 0.636, 1: 0.505, '1/0': 0.400, '2/0': 0.317, '3/0': 0.252, '4/0': 0.199, 250: 0.169, 300: 0.141, 350: 0.120, 400: 0.105, 500: 0.0846, 600: 0.0702, 700: 0.0604, 750: 0.0561, 800: 0.0528, 900: 0.0469, 1000: 0.0423 },
    al: { 12: 10.4, 10: 6.56, 8: 4.13, 6: 2.65, 4: 1.67, 3: 1.32, 2: 1.05, 1: 0.830, '1/0': 0.659, '2/0': 0.522, '3/0': 0.413, '4/0': 0.328, 250: 0.278, 300: 0.232, 350: 0.198, 400: 0.174, 500: 0.139, 600: 0.116, 700: 0.0994, 750: 0.0925, 800: 0.0869, 900: 0.0771, 1000: 0.0695 },
  };

  // Temperatura de los terminales (110-14(c)): 'auto' = 60 °C hasta 100 A o calibres 14 a 1 AWG; 75 °C por encima
  const termDe = (term, c, i) => (term === 'auto' ? (i <= 100 || T.indexOf(c) <= T.findIndex((x) => x.k === '1') ? 60 : 75) : +term);

  // Capacidad corregida de un calibre para las condiciones dadas
  function capacidad(c, { mat, aisl, term, tamb, n, i }) {
    const base = amp(c, mat, aisl);
    if (base == null) return null;
    const f1 = ft(tamb, aisl), f2 = fa(n);
    if (f1 == null) return null;
    const corr = base * f1 * f2, tt = termDe(term, c, i), lim = amp(c, mat, Math.min(tt, +aisl));
    if (lim == null) return null;
    return { base, f1, f2, corr, tt, lim, final: Math.min(corr, lim) };
  }

  // Elige el menor calibre que lleve la corriente de diseño y quede protegido
  // por el dispositivo (240-3(b): siguiente estándar si no coincide, hasta 800 A).
  function conductor({ i, mat = 'cu', aisl = 75, term = 'auto', tamb = 30, n = 3, prot, minimo = '14', excluir240 = false }) {
    const desde = Math.max(0, T.findIndex((x) => x.k === minimo));
    for (const c of T.slice(desde)) {
      const cap = capacidad(c, { mat, aisl, term, tamb, n, i: prot || i });
      if (!cap || cap.final + 1e-9 < i) continue;
      if (prot) {
        const p240 = !excluir240 && P240[mat][c.k];
        if (p240 && prot > p240) continue;
        const tope = prot <= 800 ? estandarArriba(cap.final) : cap.final;
        if (prot > tope + 1e-9) continue;
      }
      return { c, ...cap };
    }
    return null;
  }

  // Capítulo 9, tabla 9: resistencia c.a. y reactancia (ohm/km) a 75 °C, 60 Hz, 3 conductores
  // monopolares en ducto. [PVC, acero]: el ducto de acero (EMT, IMC, RMC) sube R y X.
  const T9_K = ['14', '12', '10', '8', '6', '4', '3', '2', '1', '1/0', '2/0', '3/0', '4/0', '250', '300', '350', '400', '500', '600', '750', '1000'];
  const T9 = {
    x: [[0.190, 0.240], [0.177, 0.223], [0.164, 0.207], [0.171, 0.213], [0.167, 0.210], [0.157, 0.197], [0.154, 0.194], [0.148, 0.187], [0.151, 0.187], [0.144, 0.180], [0.141, 0.177], [0.138, 0.171], [0.135, 0.167], [0.135, 0.171], [0.135, 0.167], [0.131, 0.164], [0.131, 0.161], [0.128, 0.157], [0.128, 0.157], [0.125, 0.157], [0.121, 0.151]],
    cu: [[10.2, 10.2], [6.6, 6.6], [3.9, 3.9], [2.56, 2.56], [1.61, 1.61], [1.02, 1.02], [0.82, 0.82], [0.62, 0.66], [0.49, 0.52], [0.39, 0.39], [0.33, 0.33], [0.253, 0.259], [0.203, 0.207], [0.171, 0.177], [0.144, 0.148], [0.125, 0.128], [0.108, 0.115], [0.089, 0.095], [0.075, 0.082], [0.062, 0.069], [0.049, 0.059]],
    al: [null, [10.5, 10.5], [6.6, 6.6], [4.3, 4.3], [2.66, 2.66], [1.67, 1.67], [1.31, 1.31], [1.05, 1.05], [0.82, 0.82], [0.66, 0.66], [0.52, 0.52], [0.43, 0.43], [0.33, 0.33], [0.282, 0.282], [0.236, 0.236], [0.207, 0.207], [0.180, 0.180], [0.148, 0.148], [0.125, 0.125], [0.102, 0.102], [0.082, 0.082]],
  };
  const ACERO = { emt: 1, imc: 1, rmc: 1 };
  // Constantes del conductor: R c.a. y X de la tabla 9; si el calibre no está, R c.c. (tabla 8) y la X del calibre anterior
  function constantes({ mat = 'cu', k, ducto = 'pvc40' }) {
    const a = ACERO[ducto] ? 1 : 0, j = T9_K.indexOf(k);
    if (j >= 0 && T9[mat][j]) return { r: T9[mat][j][a], x: T9.x[j][a], tabla: 9 };
    const r = (R[mat] || {})[k]; if (!r) return null;
    const ti = T.findIndex((z) => z.k === k), jx = T9_K.reduce((b, q, n) => (T.findIndex((z) => z.k === q) <= ti ? n : b), 0);
    return { r, x: T9.x[jx][a], tabla: 8 };
  }
  // Caída de tensión con impedancia eficaz Zef = R·cosφ + X·senφ (nota 2 de la tabla 9).
  // También da la constante de regulación K (% por kVA·m) y las pérdidas I²R del juego de conductores (W).
  function caida({ i, v, fases, mat, k, largo, fp = 0.85, ducto }) {
    const c = constantes({ mat, k, ducto });
    if (!c || !v) return null;
    const f = Math.min(1, Math.max(0, fp)), zef = c.r * f + c.x * Math.sqrt(1 - f * f), m = fases === 3 ? Math.sqrt(3) : 2;
    const kReg = (fases === 3 ? 100 : 200) * zef / (v * v); // % por kVA·m
    if (!largo) return { sinLargo: true, ...c, zef, kReg };
    const dv = m * i * zef * largo / 1000;
    return { dv, pct: (dv / v) * 100, ...c, zef, kReg, w: (fases === 3 ? 3 : 2) * i * i * c.r * largo / 1000 };
  }
  function porCaida(p, maxPct) { // menor calibre con caída ≤ maxPct, desde el elegido
    const desde = T.findIndex((x) => x.k === p.k);
    for (const c of T.slice(Math.max(desde, 0))) { const d = caida({ ...p, k: c.k }); if (d && d.pct <= maxPct + 1e-9) return { c, ...d }; }
    return null;
  }

  // ---------------------------------------------------------------- tierra
  // Tabla 250-122: conductor de puesta a tierra de equipos según el dispositivo (A)
  const T250_122 = [[15, '14', '12'], [20, '12', '10'], [60, '10', '8'], [100, '8', '6'], [200, '6', '4'], [300, '4', '2'], [400, '3', '1'], [500, '2', '1/0'], [600, '1', '2/0'], [800, '1/0', '3/0'], [1000, '2/0', '4/0'], [1200, '3/0', '250'], [1600, '4/0', '350'], [2000, '250', '400'], [2500, '350', '600'], [3000, '400', '600'], [4000, '500', '750'], [5000, '700', '1200'], [6000, '800', '1200']];
  const tierraEquipos = (a) => { const f = T250_122.find((x) => a <= x[0]); return f ? { hasta: f[0], cu: f[1], al: f[2] } : null; };
  // Tabla 250-66: conductor del electrodo de puesta a tierra según el conductor de acometida mayor
  // (o el área equivalente de los conductores en paralelo), en circular mils
  const T250_66 = [
    { cu: 66360, al: 105600, tcu: '8', tal: '6', rcu: '2 AWG o menor', ral: '1/0 AWG o menor' },
    { cu: 105600, al: 167800, tcu: '6', tal: '4', rcu: '1 o 1/0 AWG', ral: '2/0 o 3/0 AWG' },
    { cu: 167800, al: 250000, tcu: '4', tal: '2', rcu: '2/0 o 3/0 AWG', ral: '4/0 AWG o 250 kcmil' },
    { cu: 350000, al: 500000, tcu: '2', tal: '1/0', rcu: 'más de 3/0 AWG hasta 350 kcmil', ral: 'más de 250 hasta 500 kcmil' },
    { cu: 600000, al: 900000, tcu: '1/0', tal: '3/0', rcu: 'más de 350 hasta 600 kcmil', ral: 'más de 500 hasta 900 kcmil' },
    { cu: 1100000, al: 1750000, tcu: '2/0', tal: '4/0', rcu: 'más de 600 hasta 1100 kcmil', ral: 'más de 900 hasta 1750 kcmil' },
    { cu: Infinity, al: Infinity, tcu: '3/0', tal: '250', rcu: 'más de 1100 kcmil', ral: 'más de 1750 kcmil' },
  ];
  function tierraAcometida({ k, mat = 'cu', paralelo = 1 }) {
    const c = T.find((x) => x.k === k); if (!c) return null;
    const area = c.cmil * Math.max(1, paralelo), i = T250_66.findIndex((f) => area <= f[mat]);
    // Puente de unión del lado de la alimentación (250-102(c)): tabla 250-66 hasta 1100 kcmil Cu / 1750 Al; encima, 12,5 % del área
    const grande = area > (mat === 'al' ? 1750000 : 1100000), area125 = area * 0.125;
    const puente = grande ? T.find((x) => x.cmil >= area125) : null;
    return { fila: T250_66[i], i, area, puente: grande ? { area: area125, c: puente } : null };
  }

  // ---------------------------------------------------------------- motores
  const HP = [['1/6', 1 / 6, 0.12], ['1/4', 0.25, 0.19], ['1/3', 1 / 3, 0.25], ['1/2', 0.5, 0.37], ['3/4', 0.75, 0.56], ['1', 1, 0.75], ['1-1/2', 1.5, 1.1], ['2', 2, 1.5], ['3', 3, 2.2], ['5', 5, 3.7], ['7-1/2', 7.5, 5.6], ['10', 10, 7.5], ['15', 15, 11], ['20', 20, 15], ['25', 25, 18.5], ['30', 30, 22], ['40', 40, 30], ['50', 50, 37], ['60', 60, 45], ['75', 75, 56], ['100', 100, 75], ['125', 125, 93], ['150', 150, 112], ['200', 200, 150], ['250', 250, 187], ['300', 300, 224], ['350', 350, 261], ['400', 400, 298], ['450', 450, 336], ['500', 500, 373]];
  // Tabla 430-148 (monofásicos c.a.): 115, 200, 208, 230 V
  const MONO = { '1/6': [4.4, 2.5, 2.4, 2.2], '1/4': [5.8, 3.3, 3.2, 2.9], '1/3': [7.2, 4.1, 4.0, 3.6], '1/2': [9.8, 5.6, 5.4, 4.9], '3/4': [13.8, 7.9, 7.6, 6.9], 1: [16, 9.2, 8.8, 8.0], '1-1/2': [20, 11.5, 11, 10], 2: [24, 13.8, 13.2, 12], 3: [34, 19.6, 18.7, 17], 5: [56, 32.2, 30.8, 28], '7-1/2': [80, 46, 44, 40], 10: [100, 57.5, 55, 50] };
  const MONO_V = [115, 200, 208, 230];
  // Tabla 430-150 (trifásicos de inducción jaula de ardilla y rotor devanado): 115, 200, 208, 230, 460, 575 V
  const TRI = { '1/2': [4.4, 2.5, 2.4, 2.2, 1.1, 0.9], '3/4': [6.4, 3.7, 3.5, 3.2, 1.6, 1.3], 1: [8.4, 4.8, 4.6, 4.2, 2.1, 1.7], '1-1/2': [12, 6.9, 6.6, 6.0, 3.0, 2.4], 2: [13.6, 7.8, 7.5, 6.8, 3.4, 2.7],
    3: [null, 11, 10.6, 9.6, 4.8, 3.9], 5: [null, 17.5, 16.7, 15.2, 7.6, 6.1], '7-1/2': [null, 25.3, 24.2, 22, 11, 9], 10: [null, 32.2, 30.8, 28, 14, 11], 15: [null, 48.3, 46.2, 42, 21, 17], 20: [null, 62.1, 59.4, 54, 27, 22],
    25: [null, 78.2, 74.8, 68, 34, 27], 30: [null, 92, 88, 80, 40, 32], 40: [null, 120, 114, 104, 52, 41], 50: [null, 150, 143, 130, 65, 52], 60: [null, 177, 169, 154, 77, 62], 75: [null, 221, 211, 192, 96, 77],
    100: [null, 285, 273, 248, 124, 99], 125: [null, 359, 343, 312, 156, 125], 150: [null, 414, 396, 360, 180, 144], 200: [null, 552, 528, 480, 240, 192],
    250: [null, null, null, null, 302, 242], 300: [null, null, null, null, 361, 289], 350: [null, null, null, null, 414, 336], 400: [null, null, null, null, 477, 382], 450: [null, null, null, null, 515, 412], 500: [null, null, null, null, 590, 472] };
  const TRI_V = [115, 200, 208, 230, 460, 575];
  // Columna de la tabla que corresponde a la tensión del sistema (nota de las tablas: 110–120, 220–240, 440–480, 550–600 V)
  function columnaV(v, fases) {
    const L = fases === 3 ? TRI_V : MONO_V;
    const m = v >= 110 && v <= 127 ? 115 : v >= 199 && v <= 202 ? 200 : v >= 203 && v <= 214 ? 208 : v >= 215 && v <= 240 ? 230 : v >= 440 && v <= 480 ? 460 : v >= 550 && v <= 600 ? 575 : null;
    return m && L.includes(m) ? L.indexOf(m) : -1;
  }
  // Corriente a plena carga de la tabla; si la tensión no está, se escala desde la columna más cercana
  function corrienteMotor({ hp, fases, v }) {
    const tab = fases === 3 ? TRI : MONO, L = fases === 3 ? TRI_V : MONO_V, fila = tab[hp];
    if (!fila) return null;
    const col = columnaV(v, fases);
    if (col >= 0 && fila[col] != null) return { i: fila[col], vt: L[col], estimada: false };
    const ok = L.map((x, j) => [x, fila[j]]).filter(([, a]) => a != null);
    if (!ok.length) return null;
    const [vt, a] = ok.reduce((b, x) => (Math.abs(x[0] - v) < Math.abs(b[0] - v) ? x : b));
    return { i: (a * vt) / v, vt, estimada: true };
  }
  // Tabla 430-52: porcentaje máximo del dispositivo de protección contra cortocircuito y falla a tierra
  const PROT = { breaker: ['Interruptor automático de tiempo inverso', 250], dual: ['Fusible de elemento dual (con retardo)', 175], fusible: ['Fusible sin retardo de tiempo', 300], instantaneo: ['Interruptor de disparo instantáneo', 800] };

  // ---------------------------------------------------------------- ductos (capítulo 9)
  const DUCTO_T = [['1/2', 16], ['3/4', 21], ['1', 27], ['1-1/4', 35], ['1-1/2', 41], ['2', 53], ['2-1/2', 63], ['3', 78], ['3-1/2', 91], ['4', 103], ['5', 129], ['6', 155]];
  // Tabla 4: área interior total (100 %) en pulgadas²
  const DUCTOS = {
    pvc40: ['PVC Schedule 40 (conduit PVC)', [0.285, 0.508, 0.832, 1.453, 1.986, 3.291, 4.695, 7.268, 9.737, 12.554, 19.761, 28.567]],
    pvc80: ['PVC Schedule 80', [0.217, 0.409, 0.688, 1.237, 1.711, 2.874, 4.119, 6.442, 8.688, 11.258, 17.855, 25.598]],
    emt: ['EMT (tubo metálico eléctrico)', [0.304, 0.533, 0.864, 1.496, 2.036, 3.356, 5.858, 8.846, 11.545, 14.753, null, null]],
    imc: ['IMC (metálico intermedio)', [0.342, 0.586, 0.959, 1.647, 2.225, 3.630, 5.135, 7.922, 10.584, 13.631, null, null]],
    rmc: ['RMC (metálico rígido / galvanizado)', [0.314, 0.549, 0.887, 1.526, 2.071, 3.408, 4.866, 7.499, 10.010, 12.882, 20.212, 29.158]],
  };
  // Tabla 5 (con aislamiento) y tabla 8 (desnudo, cableado): área aproximada en pulgadas²
  const CALIB_D = ['14', '12', '10', '8', '6', '4', '3', '2', '1', '1/0', '2/0', '3/0', '4/0', '250', '300', '350', '400', '500', '600', '700', '750', '800', '900', '1000'];
  const AREAS = {
    thhn: ['THHN / THWN-2', [0.0097, 0.0133, 0.0211, 0.0366, 0.0507, 0.0824, 0.0973, 0.1158, 0.1562, 0.1855, 0.2223, 0.2679, 0.3237, 0.3970, 0.4608, 0.5242, 0.5863, 0.7073, 0.8676, 0.9887, 1.0496, 1.1085, 1.2311, 1.3478]],
    thw: ['THW / THHW / TW', [0.0209, 0.0260, 0.0333, 0.0556, 0.0726, 0.0973, 0.1134, 0.1333, 0.1901, 0.2223, 0.2624, 0.3117, 0.3718, 0.4596, 0.5281, 0.5958, 0.6619, 0.7901, 0.9729, 1.1010, 1.1652, 1.2272, 1.3561, 1.4784]],
    xhhw: ['XHHW / XHHW-2', [0.0139, 0.0181, 0.0243, 0.0437, 0.0590, 0.0814, 0.0962, 0.1146, 0.1534, 0.1825, 0.2190, 0.2642, 0.3197, 0.3904, 0.4536, 0.5166, 0.5782, 0.6984, 0.8709, 0.9923, 1.0532, 1.1122, 1.2351, 1.3519]],
    desnudo: ['Desnudo (cableado)', [0.004, 0.006, 0.011, 0.017, 0.027, 0.042, 0.053, 0.067, 0.087, 0.109, 0.137, 0.173, 0.219, 0.260, 0.312, 0.364, 0.415, 0.519, 0.622, 0.726, 0.778, 0.830, 0.933, 1.037]],
  };
  const IN2 = 645.16; // mm² por pulgada²
  const areaConductor = (tipo, k) => { const j = CALIB_D.indexOf(k); return j >= 0 ? AREAS[tipo][1][j] : null; };
  // Tabla 1: 1 conductor 53 %, 2 conductores 31 %, más de 2: 40 %
  const llenadoMax = (n) => (n <= 1 ? 53 : n === 2 ? 31 : 40);
  function ducto({ tipo, filas }) {
    const n = filas.reduce((a, f) => a + (+f.n || 0), 0);
    const area = filas.reduce((a, f) => a + (+f.n || 0) * (areaConductor(f.tipo, f.k) || 0), 0);
    const max = llenadoMax(n), D = DUCTOS[tipo][1];
    const tamanos = DUCTO_T.map(([t, mm], j) => (D[j] == null ? null : { t, mm, total: D[j], pct: (area / D[j]) * 100 })).filter(Boolean);
    return { n, area, max, tamanos, elegido: n ? tamanos.find((x) => x.pct <= max + 1e-9) || null : null };
  }

  // ---------------------------------------------------------------- corriente desde la potencia
  function corriente({ p, unidad, v, fases, fp = 1, ef = 1 }) {
    const w = unidad === 'kW' ? p * 1000 : unidad === 'W' ? p : unidad === 'kVA' ? p * 1000 : unidad === 'VA' ? p : unidad === 'HP' ? p * 746 : p;
    const aparente = unidad === 'kVA' || unidad === 'VA', s = aparente ? w : w / ((fp || 1) * (unidad === 'HP' ? ef || 1 : 1));
    return s / ((fases === 3 ? Math.sqrt(3) : 1) * v);
  }

  // ---------------------------------------------------------------- media tensión
  // Calibre mínimo según la tensión del cable (tabla 310-5): voltios entre fases → calibre
  const MT_MIN = [[8000, '8'], [15000, '2'], [28000, '1'], [35000, '1/0']];
  const mtMinimo = (v) => (MT_MIN.find((x) => v <= x[0]) || [0, null])[1];
  const nivelMT = (kv) => [5, 8, 15, 25, 35].find((x) => kv <= x + 1e-9) || null;
  // Área mínima por cortocircuito (ICEA P-32-382), aislamiento XLPE/EPR: 90 °C → 250 °C. Resultado en cmil.
  function areaCorto({ icc, t, mat = 'cu' }) {
    const K = mat === 'al' ? 0.0125 * Math.log10((250 + 228) / (90 + 228)) : 0.0297 * Math.log10((250 + 234) / (90 + 234));
    return icc > 0 && t > 0 ? icc / Math.sqrt(K / t) : 0;
  }
  // Caída trifásica con resistencia c.c. 75 °C y reactancia típica de cable monopolar de MT
  function caidaMT({ i, kv, largo, mat, k, fp = 0.9, x = 0.15 }) {
    const r = (R[mat] || {})[k]; if (!r || !largo || !kv) return null;
    const sen = Math.sqrt(Math.max(0, 1 - fp * fp)), dv = Math.sqrt(3) * i * (r * fp + x * sen) * largo / 1000;
    return { dv, pct: (dv / (kv * 1000)) * 100, r, x, w: 3 * i * i * r * largo / 1000 };
  }
  // Fusibles tipo K (cortacircuitos): el menor entre 150 % y 300 % de la corriente nominal (450-3)
  const FUS_K = [1, 2, 3, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 65, 80, 100, 140, 200];
  const fusibleK = (i) => FUS_K.find((f) => f >= 1.5 * i - 1e-9 && f <= 3 * i + 1e-9) || FUS_K.find((f) => f >= i) || null;

  return { T9_K, T9, constantes, MT_MIN, mtMinimo, nivelMT, areaCorto, caidaMT, FUS_K, fusibleK, T, TEMPS, AISL, FT, FA_TXT, ft, fa, amp, etiqueta, P240, ESTANDAR, estandarArriba, estandarAbajo, R, termDe, capacidad, conductor, caida, porCaida,
    T250_122, tierraEquipos, T250_66, tierraAcometida, HP, MONO, TRI, MONO_V, TRI_V, columnaV, corrienteMotor, PROT,
    DUCTO_T, DUCTOS, CALIB_D, AREAS, IN2, areaConductor, llenadoMax, ducto, corriente };
})();
if (typeof module !== 'undefined') module.exports = LAB;
