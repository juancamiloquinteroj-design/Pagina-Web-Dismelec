// DISMELEC -- cálculo de APUs y propuestas. Solo cuentas: no toca la
// pantalla ni la base de datos (eso es admin-propuestas.js).
// Todo se redondea al peso línea por línea, igual que las fórmulas del
// Excel que se descarga, para que las dos cuentas den lo mismo.
const PR = (() => {
  // Orden en que se muestra un APU
  const TIPOS = {
    mat: { t: 'Materiales', corto: 'Materiales', hoja: 'Materiales', pre: 'M', precio: 'Precio unitario', und: 'und' },
    mo: { t: 'Mano de obra', corto: 'Personal', hoja: 'Personal', pre: 'MO', precio: 'Valor día con prestaciones', und: 'día' },
    eq: { t: 'Equipos y herramientas', corto: 'Equipos', hoja: 'Equipos', pre: 'EYH', precio: 'Tarifa por día', und: 'día' },
    epp: { t: 'EPP y dotación', corto: 'EPP y dotación', hoja: 'EPP y dotación', pre: 'EPP', precio: 'Precio unitario', und: 'und' },
    tra: { t: 'Transporte y viáticos', corto: 'Transporte', hoja: 'Transporte', pre: 'T', precio: 'Tarifa por día', und: 'día' },
  };
  const ESTADOS = { borrador: 'Borrador', enviada: 'Enviada', aprobada: 'Aprobada', rechazada: 'No aceptada' };
  const TEXTOS = [['alcance', 'Alcance'], ['incluye', 'La propuesta incluye'], ['exclusiones', 'No incluye'], ['plazo', 'Plazo de ejecución'], ['pago', 'Forma de pago'], ['garantia', 'Garantía'], ['notas', 'Observaciones']];
  const IVA = { utilidad: 'Sobre la utilidad', total: 'Sobre el total', no: 'Sin IVA' };
  const AJUSTES = {
    prefijo: 'DIS', vigencia: 30, a: 15, i: 3, u: 7, iva: 19, ivaSobre: 'utilidad',
    textos: {
      pago: '50 % de anticipo con la firma del contrato u orden de servicio.\n50 % contra entrega y recibo a satisfacción.',
      garantia: 'Un (1) año sobre la mano de obra, contado desde la entrega. Los equipos y materiales tienen la garantía de su fabricante.',
      exclusiones: 'Obras civiles, permisos y trámites que no estén descritos en el presupuesto.',
    },
  };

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

  // Materiales y EPP van por cantidad; lo demás, por día y rendimiento
  const porDia = (t) => t !== 'mat' && t !== 'epp';
  // Unidad %MO: porcentaje de la mano de obra (herramienta menor)
  const esPct = (l) => l.t === 'eq' && /^%\s*(mo|m\.o\.?|mano de obra)?$/i.test(String(l.unidad || '').trim());
  function linea(l, mo) {
    const p = n0(l.precio), c = n0(l.cant), r = n0(l.rend);
    if (esPct(l)) return peso(mo * p * c / 100);
    if (!porDia(l.t)) return peso(p * c);
    return r > 0 ? peso(p * c / r) : 0;
  }
  function apu(lineas) {
    const s = { mat: 0, mo: 0, eq: 0, epp: 0, tra: 0 }, l = lineas || [];
    l.forEach((x) => { if (x.t === 'mo') s.mo += linea(x, 0); });
    l.forEach((x) => { if (x.t !== 'mo') s[x.t] += linea(x, s.mo); });
    return { ...s, total: s.mat + s.mo + s.eq + s.epp + s.tra };
  }
  // Un ítem trae su APU (lineas) o un precio escrito a mano
  const unitario = (it) => (it.lineas ? apu(it.lineas).total : peso(n0(it.precio)));
  function propuesta(p) {
    const caps = (p.caps || []).map((c) => {
      const items = c.items.map((it) => { const u = unitario(it); return { u, v: peso(u * n0(it.cant)) }; });
      return { items, sub: items.reduce((s, x) => s + x.v, 0) };
    });
    const directo = caps.reduce((s, c) => s + c.sub, 0), k = (x) => peso(directo * n0(p[x]) / 100);
    const a = k('a'), i = k('i'), u = k('u'), antes = directo + a + i + u;
    const iva = p.ivaSobre === 'no' ? 0 : peso((p.ivaSobre === 'total' ? antes : u) * n0(p.iva) / 100);
    return { caps, directo, a, i, u, antes, iva, total: antes + iva };
  }
  // Lo que falta o no cuadra, para avisarlo antes de enviar
  function revisar(p) {
    const m = [];
    (p.caps || []).forEach((c, i) => c.items.forEach((it, j) => {
      const q = `${i + 1}.${j + 1} ${it.nombre || 'sin descripción'}`;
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

  return { TIPOS, ORDEN: Object.keys(TIPOS), ESTADOS, TEXTOS, IVA, AJUSTES, numero, n0, ver, verCant, norma, coincide, peso, porDia, esPct, linea, apu, unitario, propuesta, revisar, letras, siguiente };
})();
