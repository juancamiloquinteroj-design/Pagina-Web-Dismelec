// DISMELEC -- cuentas y reglas de las órdenes de compra (sin pantalla ni base de datos).
// Datos en Firestore (solo el equipo, regla comercial/**):
//   comercial/compras                      ajustes: prefijo, consecutivo, tope de aprobación,
//                                          aprobadores, destinos frecuentes, textos por defecto
//   comercial/compras/proveedores/{id}     {nombre, nit, contacto, telefono, correo, direccion, ciudad, pago}
//   comercial/compras/ordenes/{id}         orden: cabecera, proveedor, destino, lineas[],
//                                          recepciones[], facturas[], bitacora[], resumen (para el listado)
//   comercial/compras/ordenes/{id}/versiones/v{n}   copia de cada versión anterior
const OC = (() => {
  const ESTADOS = {
    borrador: ['Borrador', ''], pendiente: ['Pendiente de aprobación', 'curso'], aprobada: ['Aprobada', 'ok'],
    rechazada: ['Rechazada', 'tarde'], enviada: ['Enviada al proveedor', 'curso'], parcial: ['Recepción parcial', 'curso'],
    recibida: ['Recibida completa', 'ok'], cerrada: ['Cerrada', ''], cancelada: ['Cancelada', 'tarde'],
  };
  const TIPOS = { material: 'Materiales', equipo: 'Equipos', servicio: 'Servicio', alquiler: 'Alquiler', herramienta: 'Herramienta / dotación' };
  const ABIERTAS = ['aprobada', 'enviada', 'parcial'];
  const EDITABLE = ['borrador', 'rechazada'];
  const AJUSTES = { prefijo: 'OC', consecutivo: 0, tope: 0, aprobadores: [], destinos: [], pago: 'Crédito 30 días', iva: 19,
    notas: 'Favor citar el número de esta orden en la remisión y en la factura.\nEl material debe entregarse en el lugar indicado, con la remisión firmada por quien recibe.' };

  const num = (v) => { if (typeof v === 'number') return Number.isFinite(v) ? v : 0; const s = String(v == null ? '' : v).trim().replace(/\s|\$/g, ''); if (!s) return 0; const t = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''); const n = parseFloat(t); return Number.isFinite(n) ? n : 0; };
  const red = (v, dec) => { const f = 10 ** dec; return Math.round((v + Number.EPSILON) * f) / f; };
  const dec = (o) => (o.moneda === 'USD' ? 2 : 0);

  // Cantidad recibida por línea (las devoluciones restan)
  function recibido(o) {
    const r = {};
    (o.recepciones || []).forEach((x) => Object.entries(x.items || {}).forEach(([id, c]) => { r[id] = (r[id] || 0) + (x.devol ? -1 : 1) * num(c); }));
    return r;
  }
  // Cada línea se redondea por separado, como en la factura del proveedor
  function linea(l, d) {
    const cant = num(l.cant), precio = num(l.precio), bruto = red(cant * precio, d), dcto = red(bruto * num(l.dcto) / 100, d), base = bruto - dcto, iva = red(base * num(l.iva) / 100, d);
    return { cant, precio, bruto, dcto, base, iva, total: base + iva, unit: cant ? (base + iva) / cant : 0 };
  }
  function totales(o) {
    const d = dec(o), rec = recibido(o), t = { bruto: 0, dcto: 0, base: 0, iva: 0, rete: 0, total: 0, anticipo: 0, recibidoValor: 0, facturado: 0, lineas: [], pedidas: 0, recibidas: 0 };
    (o.lineas || []).forEach((l) => {
      const c = linea(l, d), r = rec[l.id] || 0, pend = Math.max(0, c.cant - r);
      t.lineas.push({ ...c, id: l.id, recibido: r, pendiente: pend });
      t.bruto += c.bruto; t.dcto += c.dcto; t.base += c.base; t.iva += c.iva;
      t.recibidoValor += red(Math.min(r, c.cant) * c.unit, d);
      t.pedidas += c.cant; t.recibidas += Math.min(Math.max(r, 0), c.cant);
    });
    t.rete = red(t.base * num(o.rete) / 100, d);
    t.total = t.base + t.iva - t.rete;
    t.anticipo = red(t.total * num(o.anticipo) / 100, d);
    t.facturado = (o.facturas || []).reduce((s, f) => s + (f.tipo === 'credito' ? -1 : 1) * num(f.valor), 0);
    t.pctRecibido = t.pedidas ? 100 * t.recibidas / t.pedidas : 0;
    t.completa = (o.lineas || []).length > 0 && t.lineas.every((x) => x.pendiente <= 1e-9);
    // conciliación (3 vías): pedido vs recibido vs facturado
    t.difFactura = t.facturado - (t.recibidoValor - red(t.recibidoValor / (t.base + t.iva || 1) * t.rete, d));
    return t;
  }
  const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const vencida = (o, t = totales(o)) => !!o.entrega && o.entrega < hoyISO() && ['aprobada', 'enviada', 'parcial'].includes(o.estado) && !t.completa;
  // Resumen que se guarda junto a la orden para pintar el listado sin recalcular
  function resumen(o) {
    const t = totales(o);
    return { total: t.total, pct: red(t.pctRecibido, 1), completa: t.completa, lineas: (o.lineas || []).length, facturado: t.facturado };
  }
  const numero = (pref, n) => `${pref || 'OC'}-${String(n).padStart(4, '0')}`;
  function dinero(v, o = {}) {
    const d = dec(o), s = (Math.round(num(v) * 10 ** d) / 10 ** d).toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
    const neg = num(v) < 0 && s.replace(/[0.,]/g, '') !== '', a = neg ? s.replace('-', '') : s;
    return `${neg ? '−' : ''}${o.moneda === 'USD' ? 'US$' : '$'} ${a}`;
  }
  const cant = (v, d = 3) => num(v).toLocaleString('es-CO', { maximumFractionDigits: d });
  // ---- Amarre con el presupuesto (propuesta con APUs)
  // Clave de un material: el id del insumo de la biblioteca; si no tiene, nombre + unidad.
  const normal = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const claveMat = (x) => (x.id ? `i:${x.id}` : `n:${normal(x.nombre || x.desc)}|${normal(x.unidad || x.und)}`);
  // Materiales del presupuesto: cantidad de la actividad × cantidad del material en su APU.
  function materiales(p) {
    const m = new Map();
    (p.caps || []).forEach((c) => (c.items || []).forEach((it) => (it.lineas || []).forEach((l) => {
      if (l.t !== 'mat') return;
      const q = num(it.cant) * num(l.cant); if (!(q > 0)) return;
      const k = claveMat(l), x = m.get(k) || { ref: k, cod: l.cod || '', nombre: l.nombre || '', und: l.unidad || 'und', cant: 0, precio: num(l.precio), usos: [] };
      x.cant += q; if (!x.precio && num(l.precio)) x.precio = num(l.precio);
      x.usos.push(it.nombre || it.desc || ''); m.set(k, x);
    })));
    return [...m.values()].map((x) => ({ ...x, cant: red(x.cant, 4) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }
  // Cuánto de cada material ya se pidió en órdenes de ese presupuesto (sin rechazadas ni canceladas)
  function pedido(ordenes, presId, sinOrden) {
    const m = new Map();
    ordenes.filter((o) => o.id !== sinOrden && (o.presupuesto || {}).id === presId && !['rechazada', 'cancelada'].includes(o.estado))
      .forEach((o) => (o.lineas || []).forEach((l) => { if (l.ref) m.set(l.ref, (m.get(l.ref) || 0) + num(l.cant)); }));
    return m;
  }

  return { ESTADOS, TIPOS, ABIERTAS, EDITABLE, AJUSTES, num, red, linea, totales, recibido, vencida, resumen, numero, dinero, cant, hoyISO, materiales, pedido, claveMat };
})();
