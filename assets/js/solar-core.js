// DISMELEC -- dimensionamiento solar fotovoltaico: solo cálculo. No toca la
// pantalla ni la base de datos; se prueba con "node tests/solar-core.test.js".
//   SOL.nueva()      entrada con los valores por defecto
//   SOL.calcular(e)  resultado completo; nunca falla por datos que falten
// Método: radiación mensual en plano horizontal -> plano del panel (Erbs +
// cielo isotrópico, perfil horario de Collares-Pereira y Rabl) x kWp x PR.
const SOL = (() => {
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const DIAS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], ANIO = 365;
  const TIPICO = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344]; // día del año que representa a cada mes
  const PERDIDAS = [['temp', 'Temperatura'], ['cable', 'Cableado'], ['suciedad', 'Suciedad'], ['mismatch', 'Mismatch'], ['inversor', 'Inversor'], ['otras', 'Otras (sombras, paradas)']];
  const TIPOS = { string: 'De cadena (string)', hibrido: 'Híbrido', central: 'Central', micro: 'Microinversores' };
  const RUMBOS = { 0: 'Norte', 45: 'Nororiente', 90: 'Oriente', 135: 'Suroriente', 180: 'Sur', 225: 'Suroccidente', 270: 'Occidente', 315: 'Noroccidente' };
  const COMERCIALES = [3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 36, 40, 50, 60, 75, 100, 110, 125]; // kW AC por inversor

  const num = (v) => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? 0 : n; };
  const pos = (v) => Math.max(0, num(v));
  const lim = (v, a, b) => Math.min(b, Math.max(a, v));
  const suma = (l) => l.reduce((s, x) => s + x, 0);
  const rad = (g) => g * Math.PI / 180;

  const nueva = () => ({
    consumo: { modo: 'meses', meses: Array(12).fill(null), promedio: null, diario: null, estacional: false, indice: null, diurno: 60, curva: null },
    lugar: { cod: '', nombre: '', lat: 2.93, lon: -75.28, hsp: Array(12).fill(4.5), temp: Array(12).fill(25), fuente: '' },
    sistema: { cobertura: 90, wp: 550, largo: 2.278, ancho: 1.134, auto: true, paneles: 0, inclinacion: 10, azimut: 180, area: null, ocupacion: 1.15, limitar: false },
    perdidas: { directo: false, pr: 80, temp: 10, cable: 2, suciedad: 3, mismatch: 2, inversor: 3, otras: 1 },
    inversor: { tipo: 'string', kw: null, cantidad: null, relacion: 1.2, porMicro: 4, voc: 49.9, vmp: 41.9, coef: -0.27, vmax: 1000, vmin: 200, tmin: 10 },
    proyeccion: { anios: 25, inicial: 2, anual: 0.5, crecimiento: 0, co2: 0.22 },
  });
  // Completa una entrada vieja o incompleta con los valores por defecto
  const completar = (e) => { const b = nueva(); Object.keys(b).forEach((k) => { b[k] = { ...b[k], ...((e || {})[k] || {}) }; }); return b; };

  // ---------------------------------------------------------------- consumo
  // Índice de cada mes frente al año (promedio 1). Si no se escribe uno, sale
  // de la temperatura del lugar: 2 % más de consumo por cada grado de más.
  function indices(e) {
    const c = e.consumo;
    if (!c.estacional) return Array(12).fill(1);
    let l = Array.isArray(c.indice) && c.indice.some((x) => pos(x)) ? c.indice.map((x) => pos(x) || 1) : null;
    if (!l) { const t = e.lugar.temp || [], p = suma(t.map(num)) / 12; l = Array.from({ length: 12 }, (_, i) => Math.max(0.5, 1 + 0.02 * (num(t[i]) - p))); }
    const m = suma(l.map((x, i) => x * DIAS[i])) / ANIO;
    return l.map((x) => x / m);
  }
  function consumo(e) {
    const c = e.consumo, ix = indices(e), real = Array(12).fill(false);
    let base = 0; // kWh por día de un mes con índice 1
    if (c.modo === 'diario') base = pos(c.diario);
    else if (c.modo === 'promedio') base = pos(c.promedio) * 12 / ANIO;
    else {
      (c.meses || []).forEach((v, i) => { if (v !== null && v !== '' && v !== undefined && num(v) >= 0 && Number.isFinite(Number(v))) real[i] = true; });
      const s = suma(real.map((r, i) => (r ? pos(c.meses[i]) : 0))), d = suma(real.map((r, i) => (r ? DIAS[i] * ix[i] : 0)));
      base = d ? s / d : 0;
    }
    const meses = DIAS.map((d, i) => (c.modo === 'meses' && real[i] ? pos(c.meses[i]) : base * d * ix[i]));
    const anual = suma(meses), leidos = real.filter(Boolean).length;
    return { meses, real, leidos, estimados: 12 - leidos, anual, promedio: anual / 12, diario: anual / ANIO, indices: ix };
  }
  // Reparto del consumo en las 24 horas (suma 1)
  function perfilConsumo(c) {
    if (Array.isArray(c.curva) && c.curva.length === 24 && suma(c.curva.map(pos)) > 0) { const s = suma(c.curva.map(pos)); return c.curva.map((x) => pos(x) / s); }
    const d = lim(num(c.diurno), 0, 100) / 100;
    return Array.from({ length: 24 }, (_, h) => (h >= 6 && h < 18 ? d / 12 : (1 - d) / 12));
  }

  // ---------------------------------------------------------------- radiación
  // H: kWh/m2 día en plano horizontal del mes i -> kWh/m2 por hora en el panel
  function cielo(H, i, lat, inclinacion, azimut) {
    const f = rad(lim(lat, -60, 60)), n = TIPICO[i], dec = rad(23.45 * Math.sin(rad(360 * (284 + n) / 365))), b = rad(lim(inclinacion, 0, 90)), g = rad(azimut - 180);
    const ws = Math.acos(lim(-Math.tan(f) * Math.tan(dec), -1, 1));
    const H0 = 24 / Math.PI * 1.367 * (1 + 0.033 * Math.cos(rad(360 * n / 365))) * (Math.cos(f) * Math.cos(dec) * Math.sin(ws) + ws * Math.sin(f) * Math.sin(dec));
    const horas = Array(24).fill(0);
    if (!(H > 0) || !(H0 > 0)) return { H0, horas };
    const K = lim(H / H0, 0.3, 0.8), dif = ws <= rad(81.4) ? 1.391 - 3.56 * K + 4.189 * K ** 2 - 2.137 * K ** 3 : 1.311 - 3.022 * K + 3.427 * K ** 2 - 1.821 * K ** 3;
    const A = 0.409 + 0.5016 * Math.sin(ws - rad(60)), B = 0.6609 - 0.4767 * Math.sin(ws - rad(60)), den = Math.sin(ws) - ws * Math.cos(ws), P = 6; // pasos por hora
    let tot = 0;
    for (let q = 0; q < 24 * P; q++) {
      const w = rad(15 * ((q + 0.5) / P - 12));
      if (Math.abs(w) >= ws) continue;
      const rd = Math.PI / 24 * (Math.cos(w) - Math.cos(ws)) / den, G = Math.max(0, H * (A + B * Math.cos(w)) * rd) / P, D = Math.min(G, H * dif * rd / P);
      const cz = Math.cos(f) * Math.cos(dec) * Math.cos(w) + Math.sin(f) * Math.sin(dec);
      const ct = Math.sin(dec) * Math.sin(f) * Math.cos(b) - Math.sin(dec) * Math.cos(f) * Math.sin(b) * Math.cos(g) + Math.cos(dec) * Math.cos(f) * Math.cos(b) * Math.cos(w) + Math.cos(dec) * Math.sin(f) * Math.sin(b) * Math.cos(g) * Math.cos(w) + Math.cos(dec) * Math.sin(b) * Math.sin(g) * Math.sin(w);
      tot += G;
      horas[Math.floor(q / P)] += (G - D) * Math.min(5, Math.max(0, ct) / Math.max(1e-6, cz)) + D * (1 + Math.cos(b)) / 2 + G * 0.2 * (1 - Math.cos(b)) / 2;
    }
    return { H0, horas: horas.map((x) => x * H / tot) }; // ajustado para que en horizontal sume exactamente H
  }

  // ---------------------------------------------------------------- pérdidas
  const performance = (p) => (p.directo ? lim(num(p.pr), 0, 100) / 100 : PERDIDAS.reduce((s, [k]) => s * (1 - lim(num(p[k]), 0, 100) / 100), 1));

  // ---------------------------------------------------------------- inversores y strings
  function inversores(v, kwp, paneles) {
    if (v.tipo === 'micro') {
      const por = Math.max(1, Math.round(pos(v.porMicro)) || 4), n = pos(v.cantidad) ? Math.round(v.cantidad) : Math.ceil(paneles / por), kw = pos(v.kw) || 2;
      return { unidad: kw, n, ac: kw * n, por };
    }
    const nec = kwp / (pos(v.relacion) || 1.2);
    let n = pos(v.cantidad) ? Math.round(v.cantidad) : 0, kw = pos(v.kw);
    if (!kw) { const cada = nec / (n || Math.max(1, Math.ceil(nec / 125 - 1e-9))); kw = nec ? COMERCIALES.find((x) => x >= cada * 0.93) || 125 : 0; }
    if (!n) n = nec && kw ? Math.max(1, Math.round(nec / kw + 0.35)) : 0; // deja el DC/AC cerca del objetivo
    return { unidad: kw, n, ac: kw * n };
  }
  function arreglo(v, paneles, inv, tmaxAmb) {
    if (!paneles || !inv.n) return null;
    if (v.tipo === 'micro') return { micro: true, por: inv.por, texto: `${inv.n} microinversores, hasta ${inv.por} paneles en cada uno.` };
    const voc = pos(v.voc) * (1 + num(v.coef) / 100 * (num(v.tmin) - 25)), vmp = pos(v.vmp) * (1 + num(v.coef) / 100 * (tmaxAmb + 35 - 25));
    const max = voc ? Math.floor(pos(v.vmax) / voc) : 0, min = vmp ? Math.max(1, Math.ceil(pos(v.vmin) / vmp)) : 1;
    if (max < 1) return { max, min, grupos: [], ok: false, texto: 'El voltaje máximo del inversor no alcanza para un panel. Revisa los datos eléctricos.' };
    // Cada inversor recibe casi los mismos paneles, y sus strings quedan parejos
    const grupos = {};
    for (let k = 0; k < inv.n; k++) {
      const p = Math.floor(paneles / inv.n) + (k < paneles % inv.n ? 1 : 0);
      if (!p) continue;
      const s = Math.ceil(p / max), q = Math.floor(p / s), r = p % s;
      if (r) grupos[q + 1] = (grupos[q + 1] || 0) + r;
      grupos[q] = (grupos[q] || 0) + s - r;
    }
    const l = Object.entries(grupos).map(([p, n]) => ({ paneles: +p, strings: n })).sort((a, b) => b.paneles - a.paneles);
    const ok = l.every((g) => g.paneles >= min);
    return { max, min, voc, vmp, grupos: l, strings: suma(l.map((g) => g.strings)), ok, texto: `${l.map((g) => `${g.strings} ${g.strings === 1 ? 'string' : 'strings'} de ${g.paneles} paneles`).join(' y ')}.` };
  }

  // ---------------------------------------------------------------- cálculo completo
  function calcular(entrada) {
    const e = completar(entrada), s = e.sistema, c = consumo(e), pr = performance(e.perdidas), lat = num(e.lugar.lat);
    const hsp = Array.from({ length: 12 }, (_, i) => pos((e.lugar.hsp || [])[i]));
    const sol = hsp.map((h, i) => cielo(h, i, lat, num(s.inclinacion), num(s.azimut))), plano = sol.map((x) => suma(x.horas));
    const hspProm = suma(hsp.map((h, i) => h * DIAS[i])) / ANIO, planoProm = suma(plano.map((h, i) => h * DIAS[i])) / ANIO;
    const rinde = planoProm * ANIO * pr; // kWh al año por kWp

    // Potencia y paneles
    const areaPanel = pos(s.largo) * pos(s.ancho), areaUno = areaPanel * (pos(s.ocupacion) || 1), wp = pos(s.wp);
    const meta = c.anual * pos(s.cobertura) / 100, kwpNec = rinde ? meta / rinde : 0;
    const caben = pos(s.area) && areaUno ? Math.floor(pos(s.area) / areaUno + 1e-9) : null;
    // Recorte del inversor (clipping). El promedio del mes esconde las horas de
    // pleno sol: se separa en días despejados y nublados que dan ese promedio.
    const extremos = hsp.map((H, i) => {
      const alto = 0.75 * sol[i].H0, bajo = 0.25 * sol[i].H0, horas = (x) => cielo(x, i, lat, num(s.inclinacion), num(s.azimut)).horas;
      return H ? { f: lim((H - bajo) / (alto - bajo), 0, 1), alto: horas(alto), bajo: horas(bajo) } : null;
    });
    const energia = (n) => {
      const kwp = n * wp / 1000, inv = inversores(e.inversor, kwp, n);
      const recorte = extremos.map((x) => {
        if (!x || !inv.ac || !kwp) return 0;
        const dia = (l) => [suma(l) * kwp * pr, suma(l.map((g) => Math.max(0, kwp * g * pr - inv.ac)))], [ea, ra] = dia(x.alto), [eb, rb] = dia(x.bajo), en = x.f * ea + (1 - x.f) * eb;
        return en ? (x.f * ra + (1 - x.f) * rb) / en : 0;
      });
      const gen = plano.map((h, i) => kwp * h * DIAS[i] * pr * (1 - recorte[i]));
      return { n, kwp, inv, recorte, gen, genAnual: suma(gen) };
    };
    let necesarios = wp ? Math.ceil(Math.round(kwpNec * 1000 / wp * 1e6) / 1e6) : 0, x = energia(necesarios);
    // Si el recorte deja la energía por debajo de lo pedido, se agregan paneles
    for (let k = 0; k < 30 && necesarios && x.genAnual < meta - 1e-6 && e.inversor.tipo !== 'micro' && !pos(e.inversor.cantidad * e.inversor.kw); k++) x = energia(++necesarios);
    let paneles = s.auto ? necesarios : Math.round(pos(s.paneles));
    const recortado = !!(s.auto && s.limitar && caben !== null && paneles > caben);
    if (recortado) paneles = caben;
    if (paneles !== x.n) x = energia(paneles);
    const { kwp, inv, recorte, gen, genAnual } = x, area = paneles * areaUno, eficiencia = areaPanel ? wp / (areaPanel * 1000) * 100 : 0, dcac = inv.ac ? kwp / inv.ac : 0;
    const sinRecorte = suma(plano.map((h, i) => kwp * h * DIAS[i] * pr)), clipping = sinRecorte ? Math.max(0, 1 - genAnual / sinRecorte) : 0;

    // Autoconsumo hora a hora en el día promedio de cada mes
    const perfil = perfilConsumo(e.consumo);
    const autoMes = (i, fg, fc) => { const g = plano[i] ? gen[i] / DIAS[i] / plano[i] : 0; return DIAS[i] * suma(sol[i].horas.map((x, h) => Math.min(x * g * fg, c.meses[i] / DIAS[i] * perfil[h] * fc))); };
    const auto = DIAS.map((_, i) => autoMes(i, 1, 1)), autoAnual = suma(auto);
    const dia = Array.from({ length: 24 }, (_, h) => ({ gen: suma(sol.map((x, i) => (plano[i] ? x.horas[h] / plano[i] * gen[i] : 0))) / ANIO, con: c.diario * perfil[h] }));

    // Proyección: el primer año sin degradar, el segundo con la caída inicial
    const y = e.proyeccion, anios = [];
    let ag = 0, ac = 0;
    for (let k = 1; k <= lim(Math.round(pos(y.anios)) || 25, 1, 40); k++) {
      const f = k === 1 ? 1 : (1 - lim(num(y.inicial), 0, 100) / 100) * (1 - lim(num(y.anual), 0, 100) / 100) ** (k - 2), fc = (1 + num(y.crecimiento) / 100) ** (k - 1);
      const g = genAnual * f, con = c.anual * fc, co2 = g * pos(y.co2) / 1000;
      ag += g; ac += co2;
      anios.push({ anio: k, factor: f, gen: g, consumo: con, cobertura: con ? g / con * 100 : 0, auto: suma(DIAS.map((_, i) => autoMes(i, f, fc))), co2, genAcum: ag, co2Acum: ac });
    }

    const tmax = Math.max(...(e.lugar.temp || [25]).map(num)), arr = arreglo(e.inversor, paneles, inv, tmax), cobertura = c.anual ? genAnual / c.anual * 100 : 0;
    const av = [], n1 = (v, d = 1) => v.toLocaleString('es-CO', { maximumFractionDigits: d });
    const pon = (nivel, t) => av.push({ nivel, t });
    if (!c.anual) pon('aviso', 'Escribe al menos un mes de consumo, un promedio o un consumo diario para dimensionar.');
    else if (e.consumo.modo === 'meses' && c.leidos < 12) pon('aviso', `${c.estimados} ${c.estimados === 1 ? 'mes estimado' : 'meses estimados'} a partir de ${c.leidos} con lectura. El resultado mejora con más recibos.`);
    if (!hspProm) pon('alerta', 'Faltan las horas solares pico del lugar.');
    if (caben !== null && paneles > caben) pon('alerta', `El área no alcanza: se necesitan ${n1(area)} m² y hay ${n1(pos(s.area))} m². Caben ${caben} paneles (${n1(caben * wp / 1000, 2)} kWp).`);
    if (recortado) pon('alerta', `El sistema se limitó al área disponible: caben ${paneles} de los ${necesarios} paneles que pide la cobertura.`);
    if (eficiencia > 25) pon('alerta', `La eficiencia del panel da ${n1(eficiencia)} %. Revisa la potencia y las dimensiones.`);
    if (clipping > 0.0005) pon(clipping > 0.02 ? 'alerta' : 'aviso', `El inversor recorta cerca del ${n1(clipping * 100)} % de la energía al año (clipping).`);
    if (dcac > 1.35) pon('alerta', `La relación DC/AC es ${n1(dcac, 2)}. Por encima de 1,35 conviene más potencia de inversor.`);
    else if (dcac && dcac < 0.9) pon('aviso', `La relación DC/AC es ${n1(dcac, 2)}: el inversor queda grande para los paneles.`);
    if (arr && !arr.micro && !arr.ok) pon('alerta', arr.grupos.length ? `Hay strings con menos de ${arr.min} paneles, el mínimo para que el inversor arranque. Cambia la cantidad de paneles o el inversor.` : arr.texto);
    if (cobertura > 110) pon('aviso', `El sistema genera más de lo que se consume al año (${n1(cobertura)} %).`);
    return { entrada: e, consumo: c, pr, hsp, hspProm, plano, planoProm, rinde, kwpNec, necesarios, paneles, kwp, area, areaPanel, areaUno, caben, recortado, eficiencia, inversor: inv, dcac, clipping, recorte, arreglo: arr,
      gen, genAnual, genProm: genAnual / 12, cobertura, perfil, dia, auto, autoAnual, excedente: genAnual - autoAnual, red: c.anual - autoAnual, anios, alertas: av };
  }

  // ---------------------------------------------------------------- lugares
  // l: [cod, municipio, departamento, lat, lon, altura, [hsp x 12], [temp x 12]]
  const lugarDe = (l) => ({ cod: l[0], nombre: `${l[1]}, ${l[2]}`, lat: l[3], lon: l[4], hsp: [...l[6]], temp: [...l[7]], fuente: 'PVGIS-NSRDB' });
  function cercano(lista, lat, lon) {
    let m = null, d0 = Infinity;
    lista.forEach((l) => { const d = Math.hypot(l[3] - lat, (l[4] - lon) * Math.cos(rad(lat))) * 111.2; if (d < d0) { d0 = d; m = l; } });
    return m && { lugar: m, km: d0 };
  }

  return { MESES, DIAS, PERDIDAS, TIPOS, RUMBOS, nueva, completar, consumo, perfilConsumo, performance, cielo, calcular, lugarDe, cercano };
})();
if (typeof module !== 'undefined') module.exports = SOL;
