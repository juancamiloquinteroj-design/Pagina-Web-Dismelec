// DISMELEC -- resultados del dimensionamiento solar: KPIs, gráficas (SVG) y
// tablas. Los usan igual el panel privado (admin-solar.js) y el portal de
// clientes. Cálculo: solar-core.js (SOL).
const SOLV = (() => {
  const E = PY.esc;
  const n = (v, d = 0) => (Number.isFinite(v) ? v : 0).toLocaleString('es-CO', { maximumFractionDigits: d });
  const kwh = (v) => (Math.abs(v) >= 1e6 ? `${n(v / 1e6, 2)} GWh` : Math.abs(v) >= 1e5 ? `${n(v / 1e3, 1)} MWh` : `${n(v)} kWh`);
  const colores = () => { const C = PY.colores(), os = document.documentElement.dataset.theme === 'dark'; return { ...C, sol: os ? '#f0a13a' : '#e8890c', con: C.azul }; };
  const claro = () => ({ ...PY.CLARO, sol: '#e8890c', con: PY.CLARO.azul });
  const LEY = { mes: '<div class="ley"><span><i class="c"></i>Consumo</span><span class="so-est"><i class="c"></i>Consumo estimado</span><span class="so-sol"><i class="c"></i>Generación solar</span></div>', dia: '<div class="ley"><span><i></i>Consumo</span><span class="so-sol"><i></i>Generación solar</span></div>' };

  // ------------------------------------------------------------ tarjetas
  function kpis(r) {
    const c = r.consumo, k = (t, v, s, cl = '') => `<div class="pc-kpi"><span>${t}</span><strong class="${cl}">${v}</strong><small>${s}</small></div>`;
    const lec = r.entrada.consumo.modo !== 'meses' ? (r.entrada.consumo.modo === 'diario' ? 'Desde el consumo diario' : 'Desde el promedio mensual') : c.estimados ? `${c.leidos} ${c.leidos === 1 ? 'mes leído' : 'meses leídos'}, ${c.estimados} ${c.estimados === 1 ? 'estimado' : 'estimados'}` : '12 meses leídos';
    return k('Consumo promedio mensual', `${n(c.promedio)} kWh`, lec)
      + k('Potencia instalada', `${n(r.kwp, 2)} kWp`, `${n(r.inversor.ac, 1)} kW AC · DC/AC ${n(r.dcac, 2)}`)
      + k('Paneles', n(r.paneles), `${n(r.entrada.sistema.wp)} Wp cada uno`)
      + k('Área requerida', `${n(r.area, 1)} m²`, r.caben === null ? 'Con espacio entre filas' : `Disponible: ${n(Number(r.entrada.sistema.area), 1)} m²`, r.caben !== null && r.paneles > r.caben ? 'tarde' : '')
      + k('Generación mensual', `${n(r.genProm)} kWh`, `${kwh(r.genAnual)} al año`)
      + k('Cobertura del consumo', `${n(r.cobertura, 1)} %`, `${n(r.genAnual ? r.autoAnual / r.genAnual * 100 : 0)} % de lo generado se usa en el sitio`, r.cobertura ? 'ok' : '');
  }
  const alertas = (r) => r.alertas.map((a) => `<li class="${a.nivel}">${E(a.t)}</li>`).join('');

  // ------------------------------------------------------------ gráficas
  // Marcas "redondas" del eje: 0, 500, 1.000...
  function eje(max) {
    const b = 10 ** Math.floor(Math.log10(max || 1)), p = [0.2, 0.25, 0.5, 1, 2, 2.5, 5].map((x) => x * b).find((x) => max / x <= 5) || b;
    const l = []; for (let v = 0; v < max + p * 0.999; v += p) l.push(v);
    return l;
  }
  const marco = (W, H, C, max, uni) => {
    const L = 46, R = 6, T = 22, B = 22, t = eje(max), tope = t[t.length - 1] || 1, y = (v) => T + (H - T - B) * (1 - v / tope);
    let s = `<text x="${L - 6}" y="9" text-anchor="end" fill="${C.suave}">${uni}</text>`;
    t.forEach((v) => { s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${C.linea}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" fill="${C.suave}">${n(v, 2)}</text>`; });
    return { L, R, T, B, y, s, w: W - L - R };
  };
  // Barra con las puntas de arriba redondeadas y apoyada en la base
  const barra = (x, y, w, h, color, extra = '') => { const r = Math.min(4, w / 2, h); return h <= 0 ? '' : `<path d="M${x} ${y + h}V${y + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y + h}z" fill="${color}" ${extra}/>`; };

  function mensual(r, W, H, C) {
    const m = marco(W, H, C, Math.max(1, ...r.consumo.meses, ...r.gen), 'kWh'), a = m.w / 12, b = Math.min(26, (a - 10) / 2), y0 = m.y(0);
    let s = m.s;
    SOL.MESES.forEach((mes, i) => {
      const x = m.L + a * i + (a - 2 * b - 2) / 2, con = r.consumo.meses[i], g = r.gen[i], est = r.entrada.consumo.modo === 'meses' && !r.consumo.real[i];
      const tip = `<b>${mes}</b><br>Consumo ${n(con)} kWh${est ? ' (sin lectura, estimado)' : ''}<br>Generación ${n(g)} kWh<br>Cobertura ${n(con ? g / con * 100 : 0)} %<br>Radiación ${n(r.hsp[i], 2)} kWh/m² día`;
      s += `<g data-tip="${E(tip)}"><rect x="${m.L + a * i}" y="${m.T}" width="${a}" height="${H - m.T - m.B}" fill="transparent"/>${est ? barra(x + 0.5, m.y(con), b - 1, y0 - m.y(con), C.con, `fill-opacity=".22" stroke="${C.con}" stroke-dasharray="3 2"`) : barra(x, m.y(con), b, y0 - m.y(con), C.con)}${barra(x + b + 2, m.y(g), b, y0 - m.y(g), C.sol)}<text x="${m.L + a * (i + 0.5)}" y="${H - 7}" text-anchor="middle" fill="${C.suave}">${mes.slice(0, 3)}</text></g>`;
    });
    return PY.svg(W, H, C, s, 'Consumo y generación solar por mes');
  }
  function anual(r, W, H, C) {
    const l = r.anios, mil = Math.max(...l.map((x) => x.gen)) >= 1e5, f = mil ? 1000 : 1, m = marco(W, H, C, Math.max(1, ...l.map((x) => x.gen / f)), mil ? 'MWh' : 'kWh'), a = m.w / l.length, b = Math.min(24, a - 2), y0 = m.y(0);
    let s = m.s;
    l.forEach((x, i) => {
      const tip = `<b>Año ${x.anio}</b><br>Generación ${kwh(x.gen)} (${n(x.factor * 100, 1)} %)<br>Cobertura ${n(x.cobertura)} %<br>CO₂ evitado ${n(x.co2, 1)} t<br>Acumulado ${kwh(x.genAcum)} · ${n(x.co2Acum, 1)} t`;
      s += `<g data-tip="${E(tip)}"><rect x="${m.L + a * i}" y="${m.T}" width="${a}" height="${H - m.T - m.B}" fill="transparent"/>${barra(m.L + a * i + (a - b) / 2, m.y(x.gen / f), b, y0 - m.y(x.gen / f), C.sol)}${i === 0 || (i + 1) % 5 === 0 ? `<text x="${m.L + a * (i + 0.5)}" y="${H - 7}" text-anchor="middle" fill="${C.suave}">${x.anio}</text>` : ''}</g>`;
    });
    return PY.svg(W, H, C, s, 'Generación solar año a año');
  }
  function diaria(r, W, H, C) {
    const l = r.dia, m = marco(W, H, C, Math.max(0.1, ...l.map((x) => Math.max(x.gen, x.con))), 'kW'), a = m.w / 24, x = (h) => m.L + a * (h + 0.5);
    const ruta = (k) => l.map((q, h) => `${h ? 'L' : 'M'}${x(h).toFixed(1)} ${m.y(q[k]).toFixed(1)}`).join('');
    let s = `${m.s}<path d="${ruta('gen')}L${x(23)} ${m.y(0)}L${x(0)} ${m.y(0)}Z" fill="${C.sol}" opacity=".14"/><path d="${ruta('gen')}" fill="none" stroke="${C.sol}" stroke-width="2" stroke-linejoin="round"/><path d="${ruta('con')}" fill="none" stroke="${C.con}" stroke-width="2" stroke-linejoin="round"/>`;
    l.forEach((q, h) => { s += `<g class="py-franja" data-tip="${E(`<b>${h}:00 a ${h + 1}:00</b><br>Consumo ${n(q.con, 2)} kW<br>Generación ${n(q.gen, 2)} kW`)}"><rect x="${m.L + a * h}" y="${m.T}" width="${a}" height="${H - m.T - m.B}" fill="transparent"/><line x1="${x(h)}" x2="${x(h)}" y1="${m.T}" y2="${H - m.B}" stroke="${C.suave}" opacity="0"/>${h % 4 === 0 ? `<text x="${x(h)}" y="${H - 7}" text-anchor="middle" fill="${C.suave}">${h}:00</text>` : ''}</g>`; });
    return PY.svg(W, H, C, s, 'Día promedio: consumo y generación por hora');
  }

  // ------------------------------------------------------------ textos y tablas
  function sistema(r) {
    const e = r.entrada, s = e.sistema, a = r.arreglo, f = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
    const rumbo = SOL.RUMBOS[s.azimut] || `${n(Number(s.azimut))}° desde el norte`;
    return `<dl class="so-datos">${f('Ubicación', E(e.lugar.nombre) || `${n(e.lugar.lat, 3)}, ${n(e.lugar.lon, 3)}`)}${f('Horas solares pico', `${n(r.hspProm, 2)} kWh/m² día`)}${f('En el plano del panel', `${n(r.planoProm, 2)} kWh/m² día`)}
      ${f('Montaje', `${n(Number(s.inclinacion))}° hacia ${rumbo.toLowerCase()}`)}${f('Panel', `${n(Number(s.wp))} Wp, ${n(Number(s.largo), 2)} × ${n(Number(s.ancho), 2)} m (${n(r.eficiencia, 1)} %)`)}${f('Performance ratio', `${n(r.pr * 100, 1)} %`)}${f('Producción específica', `${n(r.rinde * (1 - r.clipping))} kWh por kWp al año`)}
      ${f('Inversores', r.inversor.n ? `${n(r.inversor.n)} × ${n(r.inversor.unidad, 1)} kW, ${SOL.TIPOS[e.inversor.tipo].toLowerCase()}` : '--')}${f('Arreglo sugerido', a ? E(a.texto) : '--')}${a && !a.micro ? f('Paneles por string', `mínimo ${a.min}, máximo ${a.max}`) : ''}${f('Recorte del inversor', r.clipping > 0.0005 ? `${n(r.clipping * 100, 1)} % al año` : 'Sin recorte')}</dl>`;
  }
  function balance(r) {
    const u = r.anios[r.anios.length - 1], f = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
    return `<dl class="so-datos">${f('Usada en el sitio', `${kwh(r.autoAnual)} al año`)}${f('Entregada a la red', `${kwh(r.excedente)} al año`)}${f('Tomada de la red', `${kwh(Math.max(0, r.red))} al año`)}${f(`Generada en ${u.anio} años`, kwh(u.genAcum))}${f(`CO₂ evitado en ${u.anio} años`, `${n(u.co2Acum, 1)} toneladas`)}</dl>`;
  }
  function tablaMeses(r) {
    const ms = r.entrada.consumo.modo === 'meses', t = (l) => n(l.reduce((s, x) => s + x, 0));
    return `<table class="pa-tabla"><thead><tr><th>Mes</th><th class="n">Consumo</th><th>Dato</th><th class="n">Generación</th><th class="n">Usada en el sitio</th><th class="n">A la red</th><th class="n">Cobertura</th></tr></thead><tbody>${SOL.MESES.map((m, i) => `<tr><td>${m}</td><td class="n">${n(r.consumo.meses[i])}</td><td>${ms && r.consumo.real[i] ? 'Lectura' : '<span class="so-gris">Sin lectura / Estimado</span>'}</td><td class="n">${n(r.gen[i])}</td><td class="n">${n(r.auto[i])}</td><td class="n">${n(r.gen[i] - r.auto[i])}</td><td class="n">${n(r.consumo.meses[i] ? r.gen[i] / r.consumo.meses[i] * 100 : 0)} %</td></tr>`).join('')}</tbody><tfoot><tr><td>Año, kWh</td><td class="n">${t(r.consumo.meses)}</td><td></td><td class="n">${t(r.gen)}</td><td class="n">${t(r.auto)}</td><td class="n">${n(r.excedente)}</td><td class="n">${n(r.cobertura, 1)} %</td></tr></tfoot></table>`;
  }
  const tablaAnios = (r) => `<table class="pa-tabla"><thead><tr><th>Año</th><th class="n">Rinde</th><th class="n">Generación, kWh</th><th class="n">Cobertura</th><th class="n">CO₂ evitado, t</th><th class="n">CO₂ acumulado, t</th></tr></thead><tbody>${r.anios.map((x) => `<tr><td>${x.anio}</td><td class="n">${n(x.factor * 100, 1)} %</td><td class="n">${n(x.gen)}</td><td class="n">${n(x.cobertura)} %</td><td class="n">${n(x.co2, 2)}</td><td class="n">${n(x.co2Acum, 1)}</td></tr>`).join('')}</tbody></table>`;

  // Pinta en los huecos [data-so] que encuentre dentro de el
  const PIEZAS = { kpis, alertas, sistema, balance, tablaMeses, tablaAnios }, GRAF = { mensual: [mensual, 250], anual: [anual, 210], diaria: [diaria, 210] };
  function pintar(el, r) {
    const C = colores();
    el.querySelectorAll('[data-so]').forEach((x) => {
      const k = x.dataset.so, g = GRAF[k], h = g ? (x.clientWidth ? g[0](r, Math.max(280, x.clientWidth), g[1], C) : '') : PIEZAS[k](r);
      if (x._h !== h) { x.innerHTML = h; x._h = h; }
    });
  }
  const imagen = (k, r, W) => PY.aPng(GRAF[k][0](r, W, 300, claro()));

  return { n, kwh, LEY, pintar, imagen };
})();
