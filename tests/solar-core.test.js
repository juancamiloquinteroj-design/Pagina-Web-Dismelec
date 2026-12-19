// Pruebas del cálculo solar:  node tests/solar-core.test.js
const assert = require('node:assert/strict');
const SOL = require('../assets/js/solar-core.js');
const suma = (l) => l.reduce((s, x) => s + x, 0);
const cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} no está cerca de ${b}`);
const NEIVA = [5.49, 5.3, 4.91, 5.07, 4.96, 4.79, 4.84, 4.79, 4.79, 5.12, 5.01, 5.16], TEMP = [25.6, 25.6, 25.1, 24.7, 24.8, 24.5, 24.4, 25.3, 26.4, 25.1, 24, 24.4];
const base = (f) => { const e = SOL.nueva(); Object.assign(e.lugar, { lat: 2.93, lon: -75.28, hsp: NEIVA, temp: TEMP }); if (f) f(e); return e; };
const pruebas = {
  'un solo mes basta y los demás quedan estimados': () => {
    const c = SOL.calcular(base((e) => { e.consumo.meses[2] = 620; })).consumo;
    assert.equal(c.leidos, 1); assert.equal(c.estimados, 11); assert.equal(c.meses[2], 620);
    cerca(c.anual, 20 * 365, 1e-6); cerca(c.meses[1], 20 * 28, 1e-6);
  },
  'con 12 meses no se estima nada': () => { const c = SOL.calcular(base((e) => { e.consumo.meses = Array(12).fill(500); })).consumo; assert.equal(c.estimados, 0); assert.equal(c.anual, 6000); },
  'un mes en cero es una lectura; vacío no': () => { const c = SOL.calcular(base((e) => { e.consumo.meses[0] = 0; e.consumo.meses[1] = 280; })).consumo; assert.equal(c.leidos, 2); assert.equal(c.meses[0], 0); },
  'promedio mensual y consumo diario': () => {
    cerca(SOL.calcular(base((e) => { e.consumo.modo = 'promedio'; e.consumo.promedio = 500; })).consumo.anual, 6000, 1e-6);
    cerca(SOL.calcular(base((e) => { e.consumo.modo = 'diario'; e.consumo.diario = 10; })).consumo.anual, 3650, 1e-6);
  },
  'la estacionalidad mueve los meses pero no el año': () => {
    const f = (x) => SOL.calcular(base((e) => { e.consumo.modo = 'promedio'; e.consumo.promedio = 500; e.consumo.estacional = x; })).consumo, a = f(false), b = f(true);
    cerca(a.anual, b.anual, 1e-6); assert.ok(b.meses[8] / 30 > a.meses[8] / 30); // septiembre, el más caliente
  },
  'sin consumo no falla: avisa': () => { const r = SOL.calcular(base()); assert.equal(r.paneles, 0); assert.ok(r.alertas.length); SOL.calcular({}); SOL.calcular(null); },
  'en plano horizontal la radiación es la misma': () => NEIVA.forEach((h, i) => cerca(suma(SOL.cielo(h, i, 2.93, 0, 180).horas), h, 1e-9)),
  'inclinación y rumbo: simetría y sentido físico': () => {
    const an = (lat, inc, az) => suma(SOL.DIAS.map((d, i) => d * suma(SOL.cielo(5, i, lat, inc, az).horas)));
    cerca(an(3, 20, 90), an(3, 20, 270), 1e-6, 'oriente = occidente'); assert.ok(an(40, 35, 180) > an(40, 35, 0)); assert.ok(an(-30, 30, 0) > an(-30, 30, 180)); assert.ok(an(3, 90, 180) < an(3, 5, 180));
    cerca(an(3, 10, 180) / an(3, 0, 180), 1, 0.03, 'a 10 grados cerca del ecuador cambia poco');
  },
  'PR = producto de las pérdidas, o directo': () => {
    cerca(SOL.performance({ temp: 10, cable: 2, suciedad: 3, mismatch: 2, inversor: 3, otras: 1 }), 0.9 * 0.98 * 0.97 * 0.98 * 0.97 * 0.99, 1e-12);
    assert.equal(SOL.performance({ directo: true, pr: 78, temp: 50 }), 0.78);
  },
  'los paneles alcanzan la cobertura pedida y no sobra uno': () => [50, 80, 100].forEach((k) => {
    const r = SOL.calcular(base((e) => { e.consumo.modo = 'promedio'; e.consumo.promedio = 3000; e.sistema.cobertura = k; }));
    assert.ok(r.cobertura >= k - 0.01, `${r.cobertura} < ${k}`); const m = SOL.calcular({ ...r.entrada, sistema: { ...r.entrada.sistema, auto: false, paneles: r.paneles - 1 } }); assert.ok(m.cobertura < k, `con un panel menos: ${m.cobertura}`); cerca(r.kwp, r.paneles * 0.55, 1e-9);
  }),
  'producción de Neiva en un rango conocido': () => { const r = SOL.calcular(base((e) => { e.consumo.modo = 'promedio'; e.consumo.promedio = 1000; })); assert.ok(r.rinde > 1300 && r.rinde < 1600, r.rinde); },
  'modo manual y área': () => {
    const f = (x) => SOL.calcular(base((e) => { e.consumo.modo = 'promedio'; e.consumo.promedio = 3000; e.sistema.area = 40; Object.assign(e.sistema, x); }));
    assert.equal(f({ auto: false, paneles: 12 }).paneles, 12); assert.ok(f({}).alertas.some((a) => /área no alcanza/.test(a.t)));
    const r = f({ limitar: true }); assert.equal(r.paneles, r.caben); assert.ok(r.area <= 40); assert.ok(r.recortado);
  },
  'clipping: aparece solo con el inversor pequeño': () => {
    const f = (kw) => SOL.calcular(base((e) => { e.sistema.auto = false; e.sistema.paneles = 20; e.consumo.modo = 'promedio'; e.consumo.promedio = 1000; e.inversor.kw = kw; e.inversor.cantidad = 1; }));
    assert.equal(f(11).clipping, 0); const r = f(6); assert.ok(r.clipping > 0.02 && r.clipping < 0.3, r.clipping); assert.ok(f(4).clipping > r.clipping); assert.ok(r.alertas.some((a) => /clipping/.test(a.t)));
  },
  'strings: suman todos los paneles y respetan el voltaje': () => [7, 20, 41, 137, 400].forEach((n) => {
    const r = SOL.calcular(base((e) => { e.sistema.auto = false; e.sistema.paneles = n; })), a = r.arreglo;
    assert.equal(suma(a.grupos.map((g) => g.paneles * g.strings)), n); assert.ok(a.grupos.every((g) => g.paneles * a.voc <= 1000)); assert.ok(r.dcac > 0.8 && r.dcac < 1.4, `${n}: ${r.dcac}`);
  }),
  'microinversores': () => { const r = SOL.calcular(base((e) => { e.sistema.auto = false; e.sistema.paneles = 10; e.inversor.tipo = 'micro'; })); assert.equal(r.inversor.n, 3); },
  'autoconsumo: nunca más que lo generado ni lo consumido': () => {
    const f = (d) => SOL.calcular(base((e) => { e.consumo.modo = 'promedio'; e.consumo.promedio = 2000; e.consumo.diurno = d; })), a = f(30), b = f(90);
    a.auto.forEach((x, i) => assert.ok(x <= a.gen[i] + 1e-9 && x <= a.consumo.meses[i] + 1e-9)); assert.ok(b.autoAnual > a.autoAnual); cerca(suma(a.dia.map((x) => x.gen)) * 365, a.genAnual, 1e-6);
  },
  'curva horaria': () => { const p = SOL.perfilConsumo({ curva: Array(24).fill(0).map((_, h) => (h === 12 ? 5 : 0)) }); assert.equal(p[12], 1); cerca(suma(SOL.perfilConsumo({ diurno: 70 })), 1, 1e-12); },
  'proyección a 25 años': () => {
    const r = SOL.calcular(base((e) => { e.consumo.modo = 'promedio'; e.consumo.promedio = 1000; })), a = r.anios;
    assert.equal(a.length, 25); cerca(a[0].gen, r.genAnual, 1e-9); cerca(a[1].gen, r.genAnual * 0.98, 1e-6); cerca(a[24].gen, r.genAnual * 0.98 * 0.995 ** 23, 1e-6);
    cerca(a[24].co2Acum, a[24].genAcum * 0.22 / 1000, 1e-9);
  },
  'municipio más cercano': () => { const r = SOL.cercano([['1', 'A', 'X', 2.9, -75.3], ['2', 'B', 'X', 4.6, -74.1]], 4.5, -74); assert.equal(r.lugar[0], '2'); },
};
let mal = 0;
Object.entries(pruebas).forEach(([n, f]) => { try { f(); console.log('ok   ', n); } catch (e) { mal++; console.log('FALLA', n, '->', e.message); } });
console.log(mal ? `${mal} fallas` : `Todo bien: ${Object.keys(pruebas).length} pruebas`);
process.exit(mal ? 1 : 0);
