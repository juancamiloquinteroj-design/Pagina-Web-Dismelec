// DISMELEC -- cálculo de APUs y propuestas. Solo cuentas: no toca la
// pantalla ni la base de datos (eso es admin-propuestas.js).
// Todo se redondea al peso línea por línea, igual que las fórmulas del
// Excel que se descarga, para que las dos cuentas den lo mismo.
const PR = (() => {
  // Orden en que se muestra un APU
  const TIPOS = {
    mat: { t: 'Materiales', corto: 'Materiales', hoja: 'Materiales', pre: 'M', precio: 'Precio unitario', und: 'und' },
    mo: { t: 'Mano de obra', corto: 'Personal', hoja: 'Personal', pre: 'MO', precio: 'Valor día con prestaciones', und: 'día' },
    eq: { t: 'Equipos y herramientas', corto: 'Equipos', hoja: 'Equipos', pre: 'EYH', precio: 'Valor día', und: 'día' },
    epp: { t: 'EPP y dotación', corto: 'EPP y dotación', hoja: 'EPP y dotación', pre: 'EPP', precio: 'Valor día', und: 'día' },
    tra: { t: 'Transporte y viáticos', corto: 'Transporte', hoja: 'Transporte', pre: 'T', precio: 'Valor día', und: 'día' },
  };
  const ESTADOS = { borrador: 'Borrador', enviada: 'Enviada', aprobada: 'Aprobada', rechazada: 'No aceptada' };
  const TEXTOS = [['alcance', 'Alcance'], ['incluye', 'La propuesta incluye'], ['exclusiones', 'No incluye'], ['plazo', 'Plazo de ejecución'], ['pago', 'Forma de pago'], ['garantia', 'Garantía'], ['notas', 'Observaciones']];
  const IVA = { utilidad: 'Sobre la utilidad', total: 'Sobre el total', no: 'Sin IVA' };
  const AJUSTES = {
    prefijo: 'DIS', nit: '901983717-8', ciudad: 'Neiva, Huila', vigencia: 30, a: 15, i: 3, u: 7, iva: 19, ivaSobre: 'utilidad',
    textos: {
      pago: '50 % de anticipo con la firma del contrato u orden de servicio.\n50 % contra entrega y recibo a satisfacción.',
      garantia: 'Un (1) año sobre la mano de obra, contado desde la entrega. Los equipos y materiales tienen la garantía de su fabricante.',
      exclusiones: 'Obras civiles, permisos y trámites que no estén descritos en el presupuesto.',
    },
    // Presentación de la empresa y datos del PDF técnico-económico. servicios y
    // notas van como «Rótulo: texto», uno por línea.
    pres: {
      titulo: 'Ingeniería eléctrica integral',
      texto: 'DISMELEC INGENIEROS S.A.S. es una empresa con sede en Neiva, Huila, dedicada al desarrollo de soluciones de ingeniería eléctrica para los sectores industrial, comercial y energético.\nIntegramos diseño, construcción, medición y gestión técnica para acompañar a nuestros clientes desde la evaluación inicial hasta la legalización y puesta en servicio de sus proyectos.\nTrabajamos con enfoque en seguridad eléctrica, calidad técnica y cumplimiento normativo.',
      servicios: 'Diseño e ingeniería eléctrica: Redes MT y BT, ampliaciones de carga, sistemas de protección y puesta a tierra.\nConstrucción y montaje: Suministro, montaje electromecánico y adecuación de redes y transformación.\nSistemas de medición: Medición directa, semidirecta e indirecta; equipos de medida y fronteras comerciales.\nGestión técnica y regulatoria: Trámites ante operadores de red y acompañamiento en inspección y certificación RETIE.',
      lema: 'Medimos, diseñamos y construimos energía confiable.',
      foto: '', pie: 'Montaje eléctrico en campo', telefono: '316 448 6452', correo: 'dismelecingenieros@gmail.com', web: 'www.dismelec.com.co',
      notas: 'Modalidad: suministro, transporte, mano de obra, herramientas, construcción e ingeniería, conforme a la delimitación de la presente oferta.',
    },
  };

  // Costo del personal: cada cargo es un factor del salario mínimo y los
  // porcentajes se suman en un factor único de prestaciones.
  const PERSONAL = { anio: 2026, smmlv: 1754000, auxilio: 249095, inc: 10, dias: 21, conAux: true,
    sena: 0, caja: 4, icbf: 0, seguro: 1, ces: 8.33, prima: 8.33, vac: 4.17, inter: 1, eps: 14.21, pension: 12, arl: 6.96 };
  const APORTES = [['Aportes parafiscales', [['sena', 'SENA'], ['caja', 'Caja de compensación'], ['icbf', 'ICBF'], ['seguro', 'Seguro de vida (opcional)']]],
    ['Prestaciones sociales', [['ces', 'Cesantías'], ['prima', 'Prima'], ['vac', 'Vacaciones'], ['inter', 'Intereses a las cesantías']]],
    ['Seguridad social', [['eps', 'EPS (salud) y otros'], ['pension', 'AFP (pensión)'], ['arl', 'ARL']]]];

  // "1.234.567,50", "$ 1,234.50", "12,5" o 1234.5 -> número; null si no lo es.
  // En cantidades y rendimientos (esCant) un punto solo siempre es decimal.
  function numero(v, esCant) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    let s = String(v == null ? '' : v).replace(/COP|\$|%|\s/gi, '');
    if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
    const p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
    if (p >= 0 && c >= 0) s = p > c ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (c >= 0) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
    // Con solo puntos: "1.234" son miles; "0.125" y "12.5", decimales
    else if (s.split('.').length > 2 || (!esCant && /^-?[1-9]\d{0,2}\.\d{3}$/.test(s))) s = s.replace(/\./g, '');
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  const n0 = (v) => numero(v) || 0;
  const ver = (v, d = 4) => n0(v).toLocaleString('es-CO', { maximumFractionDigits: d });
  // Las cantidades van sin separador de miles: así "1.125" nunca es ambiguo
  const verCant = (v) => n0(v).toLocaleString('es-CO', { maximumFractionDigits: 4, useGrouping: false });
  const norma = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%.,/+]+/g, ' ').trim();
  // Todas las palabras buscadas, en cualquier orden
  const coincide = (q, ...campos) => { const t = norma(campos.join(' ')); return norma(q).split(' ').every((w) => t.includes(w)); };
  // El redondeo de Excel (mitad hacia arriba), sin el error de 1.005
  const peso = (v) => Math.round(v + 1e-7);

  const suma = (p, l) => Math.round(l.reduce((s, [k]) => s + n0(p[k]), 0) * 1e6) / 1e6;
  const factor = (p) => suma(p, APORTES.flatMap(([, l]) => l));
  const minimo = (p) => peso(n0(p.smmlv) * (1 + n0(p.inc) / 100)), auxilio = (p) => peso(n0(p.auxilio) * (1 + n0(p.inc) / 100));
  // sal = cuántos salarios mínimos gana el cargo. Más de dos: sin auxilio
  function cargo(sal, p) {
    const S = minimo(p), F = factor(p) / 100, salario = peso(S * n0(sal)), aux = salario > 2 * S ? 0 : auxilio(p), sueldo = salario + aux, prest = peso(sueldo * F);
    return { salario, aux, sueldo, prest, total: sueldo + prest, dia: cent((p.conAux ? sueldo : salario) * (1 + F) / (n0(p.dias) || 21)) };
  }
  const cent = (v) => Math.round(v * 100 + 1e-7) / 100;
  // Del valor mes al valor día: con 4 decimales, el mes se vuelve a ver tal como se escribió
  const delMes = (mes, dias) => Math.round(mes / (n0(dias) || 21) * 1e4) / 1e4;

  // Materiales van por cantidad; lo demás, por día y rendimiento
  const porDia = (t) => t !== 'mat';
  // Unidad %MO: porcentaje de la mano de obra (herramienta menor)
  const esPct = (l) => l.t === 'eq' && /^%\s*(mo|m\.o\.?|mano de obra)?$/i.test(String(l.unidad || '').trim());
  // Equipos, EPP y transporte se pagan por mes (valor día = mes / días), salvo lo que se cobra por servicio
  const porMes = (x) => !/^(%.*|viajes?|km|kil[oó]metros?|h|hr|horas?|gl|gbl|global|serv(icio)?s?|noches?)$/i.test(String(x.unidad || '').trim());
  // Equipos y EPP se gastan: precio de compra / meses que dura = valor mes. Devuelve
  // el valor día, o null si falta un dato o la unidad no va por mes
  const conDesgaste = (t) => t === 'eq' || t === 'epp';
  const porVida = (x, dias) => (n0(x.compra) > 0 && n0(x.vida) > 0 && porMes(x) ? delMes(n0(x.compra) / n0(x.vida), dias) : null);
  // Del personal: qué parte de su tiempo le dedica a la actividad (100 = todo)
  const dedicacion = (l) => (l.t !== 'mo' || l.ded == null || l.ded === '' ? 100 : n0(l.ded));
  // Rendimiento de la actividad: uno para todas sus filas ('' si alguna va distinta)
  const conRend = (l) => (l || []).filter((x) => porDia(x.t) && !esPct(x));
  const rendimiento = (l) => { const r = [...new Set(conRend(l).map((x) => n0(x.rend)))]; return r.length === 1 ? r[0] : ''; };
  function linea(l, mo) {
    const p = n0(l.precio), c = n0(l.cant), r = n0(l.rend);
    if (esPct(l)) return peso(mo * p * c / 100);
    if (!porDia(l.t)) return peso(p * c);
    return r > 0 ? peso(p * c * dedicacion(l) / 100 / r) : 0;
  }
  function apu(lineas) {
    const s = { mat: 0, mo: 0, eq: 0, epp: 0, tra: 0 }, l = lineas || [];
    l.forEach((x) => { if (x.t === 'mo') s.mo += linea(x, 0); });
    l.forEach((x) => { if (x.t !== 'mo') s[x.t] += linea(x, s.mo); });
    return { ...s, total: s.mat + s.mo + s.eq + s.epp + s.tra };
  }
  // Cierre de un APU: del costo directo al valor con AIU e IVA
  function cierre(d, p) {
    const k = (x) => peso(d * n0(p[x]) / 100), a = k('a'), i = k('i'), u = k('u'), antes = d + a + i + u, iva = p.ivaSobre === 'no' ? 0 : peso((p.ivaSobre === 'total' ? antes : u) * n0(p.iva) / 100);
    return { a, i, u, antes, iva, total: antes + iva };
  }
  // Un ítem trae su APU (lineas) o un precio escrito a mano
  const unitario = (it) => (it.lineas ? apu(it.lineas).total : peso(n0(it.precio)));
  // Un capítulo puede tener subcapítulos: c.subs = [{ id, nombre }] y cada ítem dice
  // el suyo en it.sub. Los ítems sueltos van primero. Devuelve el orden y la numeración
  function esquema(c, i) {
    const subs = c.subs || [], ids = new Set(subs.map((s) => s.id)), de = (id) => c.items.map((it, j) => ({ it, j })).filter(({ it }) => (ids.has(it.sub) ? it.sub : '') === id).map(({ j }) => j);
    const sueltos = de('').map((j, k) => ({ j, n: `${i + 1}.${k + 1}` }));
    return { sueltos, subs: subs.map((s, k) => { const n = `${i + 1}.${sueltos.length + k + 1}`; return { k, id: s.id, nombre: s.nombre, n, items: de(s.id).map((j, q) => ({ j, n: `${n}.${q + 1}` })) }; }) };
  }
  const numeros = (c, i) => { const e = esquema(c, i), n = []; [...e.sueltos, ...e.subs.flatMap((s) => s.items)].forEach((x) => { n[x.j] = x.n; }); return n; };
  const ordenar = (c) => { const e = esquema(c, 0); c.items = [...e.sueltos, ...e.subs.flatMap((s) => s.items)].map((x) => c.items[x.j]); };
  function propuesta(p) {
    const caps = (p.caps || []).map((c) => {
      const items = c.items.map((it) => { const u = unitario(it); return { u, v: peso(u * n0(it.cant)) }; });
      return { items, sub: items.reduce((s, x) => s + x.v, 0) };
    });
    const directo = caps.reduce((s, c) => s + c.sub, 0), k = (x) => peso(directo * n0(p[x]) / 100);
    const a = k('a'), i = k('i'), u = k('u'), antes = directo + a + i + u;
    const desc = peso(antes * n0(p.desc) / 100), base = antes - desc;
    const iva = p.ivaSobre === 'no' ? 0 : peso((p.ivaSobre === 'total' ? base : u * (1 - n0(p.desc) / 100)) * n0(p.iva) / 100);
    return { caps, directo, a, i, u, antes, desc, base, iva, total: base + iva };
  }
  // Lo que falta o no cuadra, para avisarlo antes de enviar
  function revisar(p) {
    const m = [];
    (p.caps || []).forEach((c, i) => c.items.forEach((it, j) => {
      const q = `${numeros(c, i)[j]} ${it.nombre || 'sin descripción'}`;
      if (!n0(it.cant)) m.push(`${q}: falta la cantidad.`);
      if (!unitario(it)) m.push(`${q}: el valor unitario está en cero.`);
      (it.lineas || []).forEach((l) => { if (!n0(l.precio)) m.push(`${q}: «${l.nombre}» no tiene precio.`); else if (porDia(l.t) && !esPct(l) && !n0(l.rend)) m.push(`${q}: «${l.nombre}» no tiene rendimiento.`); });
    }));
    return m;
  }

  // 1250000 -> "un millón doscientos cincuenta mil"
  function letras(n) {
    const U = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
    const D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'], C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
    const tres = (x) => { if (x === 100) return 'cien'; const r = x % 100; return [C[Math.floor(x / 100)], r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ` y ${U[r % 10]}` : '')].filter(Boolean).join(' '); };
    const seis = (x) => { const m = Math.floor(x / 1000); return [m === 1 ? 'mil' : m ? `${tres(m)} mil` : '', tres(x % 1000)].filter(Boolean).join(' '); };
    n = Math.round(n0(n));
    if (n <= 0 || n >= 1e12) return '';
    const M = Math.floor(n / 1e6), r = n % 1e6;
    return [M === 1 ? 'un millón' : M ? `${seis(M)} millones` : '', seis(r)].filter(Boolean).join(' ') + (M && !r ? ' de pesos' : n === 1 ? ' peso' : ' pesos');
  }

  // Siguiente código libre: M-001, APU-014...
  function siguiente(pre, usados) {
    const re = new RegExp(`^${pre}-?0*(\\d+)$`, 'i');
    const m = usados.reduce((a, c) => { const x = re.exec(String(c || '').trim()); return x ? Math.max(a, +x[1]) : a; }, 0);
    return `${pre}-${String(m + 1).padStart(3, '0')}`;
  }

  return { TIPOS, ORDEN: Object.keys(TIPOS), ESTADOS, TEXTOS, IVA, AJUSTES, PERSONAL, APORTES, suma, factor, minimo, auxilio, cargo, cent, delMes, numero, n0, ver, verCant, norma, coincide, peso, porDia, esPct, porMes, conDesgaste, porVida, dedicacion, conRend, rendimiento, linea, apu, cierre, unitario, esquema, numeros, ordenar, propuesta, revisar, letras, siguiente };
})();
