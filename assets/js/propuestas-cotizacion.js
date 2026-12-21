// DISMELEC -- lee el PDF de una cotización de proveedor (formato de
// Internacional de Eléctricos: No. | Código Sku | Descripción | Marca |
// RefFabrica | TiempoEntrega | UM | Cant | Vlr Unitario | Valor Total).
//
// No depende de la plantilla exacta: busca en cada página la fila de títulos
// y usa la posición x de cada título para saber a qué columna va cada texto.
// Los valores de la cotización vienen SIN IVA; el IVA se calcula con los
// totales (Impuestos ÷ Subtotal) y quien carga lo puede cambiar.
//
// Se carga solo cuando hace falta (PY.libreria). Expone PPCotiz.
const PPCotiz = (() => {
  const PDFJS = 'assets/vendor/pdfjs/pdf.min.js', WORKER = 'assets/vendor/pdfjs/pdf.worker.min.js';
  const COLS = [
    ['n', /^no\.?$/], ['sku', /^c[oó]digo|sku/], ['nombre', /^descripci/], ['marca', /^marca/], ['ref', /^ref/],
    ['entrega', /^tiempo|entrega/], ['um', /^u\.?m\.?$|^unidad/], ['cant', /^cant/], ['vu', /^vlr|^valor unit|^precio/], ['vt', /^valor total|^total/],
  ];
  const UNIDADES = { und: 'und', un: 'und', unid: 'und', unidad: 'und', ml: 'm', m: 'm', mt: 'm', mts: 'm', metro: 'm', kg: 'kg', kgs: 'kg', rollo: 'rollo', par: 'par', jgo: 'jgo', juego: 'jgo', gl: 'gal', gal: 'gal', lt: 'l', l: 'l', caja: 'caja', paq: 'paq' };

  // "$35.339,04" -> 35339.04 ; "3.000" -> 3000 (formato colombiano)
  const num = (s) => {
    const t = String(s || '').replace(/[$\s]|COP/gi, '');
    if (!/^-?[\d.,]+$/.test(t)) return null;
    const n = Number(t.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };
  const unidad = (u) => { const k = String(u || '').trim().toLowerCase().replace(/\.$/, ''); return UNIDADES[k] || k; };
  const limpia = (s) => String(s || '').replace(/^\s*(\(\d+\)\s*)+/, '').replace(/\s+/g, ' ').trim();
  const aIso = (f) => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(f || ''); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };

  // Agrupa los textos de una página en renglones (misma altura, ±2.5 pt)
  function renglones(items) {
    const filas = [];
    items.filter((i) => i.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x).forEach((i) => {
      const f = filas.find((q) => Math.abs(q.y - i.y) <= 2.5);
      if (f) f.t.push(i); else filas.push({ y: i.y, t: [i] });
    });
    filas.forEach((f) => f.t.sort((a, b) => a.x - b.x));
    return filas;
  }

  // paginas: [[{x, y, s}]] -> lo que trae la cotización
  function armar(paginas) {
    const r = { proveedor: '', numero: '', fecha: '', subtotal: null, impuestos: null, iva: null, filas: [], avisos: [] };
    let cab = null;
    paginas.forEach((items, ip) => {
      const filas = renglones(items);
      const texto = filas.map((f) => f.t.map((i) => i.s).join(' '));
      if (!r.proveedor && texto[0]) r.proveedor = texto[0].trim().slice(0, 120);
      texto.forEach((l) => {
        if (!r.numero) { const m = /\b(COT[-\w]*\d)\b/i.exec(l); if (m) r.numero = m[1]; }
        if (!r.fecha) { const m = /fecha\s+(de\s+)?emisi[oó]n:?\s*(.*)$/i.exec(l); if (m) r.fecha = aIso(m[2]); }
      });
      // Totales: el último que traiga un número (las páginas intermedias dicen "CONTINUA")
      filas.forEach((f) => {
        const l = f.t.map((i) => i.s).join(' '), v = num(f.t[f.t.length - 1].s);
        if (v == null) return;
        if (/\bsubtotal\b/i.test(l)) r.subtotal = v;
        else if (/\b(impuestos|iva)\b/i.test(l) && !/responsable/i.test(l)) r.impuestos = v;
      });
      // Títulos de la tabla en esta página (o los de la anterior)
      const it = filas.findIndex((f) => { const l = f.t.map((i) => i.s).join(' ').toLowerCase(); return /descripci/.test(l) && /(vlr|valor|precio)/.test(l) && /cant/.test(l); });
      if (it >= 0) {
        cab = [];
        filas[it].t.forEach((i) => { const k = i.s.trim().toLowerCase(), c = COLS.find(([q, re]) => re.test(k) && !cab.some((z) => z.k === q)); if (c) cab.push({ k: c[0], x: i.x }); });
        cab.sort((a, b) => a.x - b.x);
        if (!cab.some((c) => c.k === 'vu') || !cab.some((c) => c.k === 'nombre')) cab = null;
      }
      if (!cab) return;
      const col = (x) => { let k = null; cab.forEach((c) => { if (c.x <= x + 4) k = c.k; }); return k; };
      let ult = null;
      for (const f of filas.slice(it >= 0 ? it + 1 : 0)) {
        const v = {};
        f.t.forEach((i) => { const k = col(i.x); if (k) v[k] = v[k] ? `${v[k]} ${i.s}` : i.s; });
        const n = String(v.n || '').trim(), vu = num(v.vu);
        if (/^\d{1,4}$/.test(n) && vu != null && v.nombre) {
          const sku = (v.sku || '').trim(), nombre = limpia(v.nombre);
          ult = { n: +n, sku: /cotiz/i.test(sku) ? '' : sku, nombre, marca: (v.marca || '').trim(), ref: (v.ref || '').trim(), um: (v.um || '').trim(), unidad: unidad(v.um) || (/^(cable|alambre|cinta|cordon|manguera)\b/i.test(nombre) ? 'm' : 'und'), sinUnidad: !String(v.um || '').trim(), cant: num(v.cant), vu, vt: num(v.vt), pagina: ip + 1 };
          r.filas.push(ult);
        } else if (ult && !n && v.nombre && !v.vu && Object.keys(v).every((k) => ['nombre', 'marca', 'ref', 'entrega'].includes(k))) {
          ult.nombre = limpia(`${ult.nombre} ${v.nombre}`); // descripción partida en dos renglones
        } else if (ult) ult = null;
        if (/^(observaciones|anotaciones|subtotal)/i.test(f.t[0].s.trim())) break;
      }
    });
    if (r.subtotal > 0 && r.impuestos != null) r.iva = Math.round((r.impuestos / r.subtotal) * 1000) / 10;
    if (!r.filas.length) r.avisos.push('No se encontraron renglones con precio. ¿Es una cotización en PDF con texto (no escaneada)?');
    const suma = r.filas.reduce((a, f) => a + (f.vt || 0), 0);
    if (r.subtotal > 0 && Math.abs(suma - r.subtotal) > Math.max(5, r.subtotal * 0.002)) r.avisos.push(`La suma de los renglones (${Math.round(suma).toLocaleString('es-CO')}) no cuadra con el subtotal del PDF (${Math.round(r.subtotal).toLocaleString('es-CO')}). Revisa que no falte ninguno.`);
    return r;
  }

  async function leer(archivo) {
    if (!/\.pdf$/i.test(archivo.name) && archivo.type !== 'application/pdf') throw new Error('El archivo debe ser un PDF.');
    if (archivo.size > 20e6) throw new Error('El PDF pesa más de 20 MB.');
    await PY.libreria(PDFJS);
    const lib = window.pdfjsLib;
    if (!lib) throw new Error('No se pudo cargar el lector de PDF.');
    lib.GlobalWorkerOptions.workerSrc = WORKER;
    let doc;
    try { doc = await lib.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise; } catch (e) { throw new Error('No se pudo abrir el PDF (¿tiene contraseña o está dañado?).'); }
    const paginas = [];
    for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      paginas.push(tc.items.map((i) => ({ x: i.transform[4], y: i.transform[5], s: i.str })));
    }
    doc.destroy();
    return armar(paginas);
  }

  // ---- cruce con la lista de materiales
  const palabras = (s) => new Set(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/(\d)\s*\/\s*(\d)/g, '$1/$2').replace(/(\d)\s+(kv|awg|mcm|mts|mm|ka|amp|a)\b/g, '$1$2').split(/[^a-z0-9/.]+/).filter((w) => w && !['de', 'x', 'y', 'con', 'para', 'c', 'en', 'tipo'].includes(w)));
  function parecido(a, b) {
    const A = palabras(a), B = palabras(b);
    if (!A.size || !B.size) return 0;
    let i = 0; A.forEach((w) => { if (B.has(w)) i++; });
    return (2 * i) / (A.size + B.size);
  }
  // Para cada renglón: el material que ya existe (por código, referencia o nombre) y parecidos
  function cruzar(filas, mats, norma) {
    const porCod = new Map(), porNom = new Map();
    mats.forEach((m) => { if (m.cod) porCod.set(norma(m.cod), m); porNom.set(norma(m.nombre), m); });
    return filas.map((f) => {
      const ex = (f.sku && porCod.get(norma(f.sku))) || (f.ref && porCod.get(norma(f.ref))) || porNom.get(norma(f.nombre)) || null;
      const sug = ex ? [] : mats.map((m) => ({ m, p: parecido(f.nombre, m.nombre) })).filter((o) => o.p >= 0.5).sort((a, b) => b.p - a.p).slice(0, 4);
      return { f, ex, sug };
    });
  }

  return { leer, armar, cruzar, parecido, num };
})();
if (typeof module !== 'undefined') module.exports = PPCotiz;
