// DISMELEC -- Cronograma detallado por actividades (PACT).
// Cada etapa del proyecto puede tener actividades (ítem, frente, actividad,
// inicio, fin, responsable, predecesora, entregable, condición, avance). Si las
// tiene, la etapa toma sola sus fechas (la primera y la última) y su avance
// (promedio de las actividades, pesado por sus días). Así, chulear una
// actividad mueve el avance de la etapa, del proyecto y del portal del cliente.
// Lo usan el panel (editor, Excel) y el portal (Gantt de solo lectura).
window.PACT = (() => {
  const E = (s) => PY.esc(s == null ? '' : String(s));
  const DIA = 86400000;
  const DSEM = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const uid = () => Math.random().toString(36).slice(2, 10);
  const esIso = (s) => PY.esIso(s);
  const lista = (e) => (Array.isArray(e && e.actividades) ? e.actividades : []);
  const laborable = (s, jor) => PY.dias(s, s, jor) === 1;
  const finDe = (a) => (esIso(a.fin) ? a.fin : a.inicio);
  const diasDe = (a, jor) => (esIso(a.inicio) ? Math.max(1, PY.dias(a.inicio, finDe(a), jor)) : 1);
  const av = (a) => PY.lim(PY.num(a.avance), 0, 100);

  // ------------------------------------------------------------ cálculo
  function avance(l, jor) {
    let s = 0, w = 0;
    l.forEach((a) => { const d = diasDe(a, jor); s += d * av(a); w += d; });
    return w ? s / w : 0;
  }
  // La etapa toma fechas y avance de sus actividades. Devuelve true si tiene actividades.
  function sync(e, jor) {
    const l = lista(e);
    if (!l.length) return false;
    const con = l.filter((a) => esIso(a.inicio));
    if (con.length) {
      e.inicio = con.map((a) => a.inicio).sort()[0];
      e.fin = con.map(finDe).sort().pop();
      delete e.sinFecha; delete e.dias;
    }
    e.avance = Math.round(avance(l, jor) * 10) / 10;
    return true;
  }
  function estado(a, hoy) {
    const x = av(a);
    if (x >= 100) return { k: 'ok', t: 'Terminada' };
    if (esIso(finDe(a)) && hoy > finDe(a)) return { k: 'tarde', t: 'Atrasada' };
    if (x > 0) return { k: 'curso', t: 'En curso' };
    if (esIso(a.inicio) && hoy > a.inicio) return { k: 'tarde', t: 'Sin iniciar' };
    return { k: 'pend', t: 'Programada' };
  }
  function cifras(l, jor) {
    const hoy = PY.hoy(), c = { n: l.length, ok: 0, curso: 0, tarde: 0, pend: 0 };
    l.forEach((a) => { c[estado(a, hoy).k] += 1; });
    c.avance = avance(l, jor);
    return c;
  }
  // Frentes en el orden en que aparecen
  function grupos(l) {
    const m = new Map();
    l.forEach((a, i) => { const f = String(a.frente || '').trim() || 'Sin frente'; if (!m.has(f)) m.set(f, []); m.get(f).push({ a, i }); });
    return [...m.entries()];
  }

  // ------------------------------------------------------------ Gantt
  // Estilo de programa de cronogramas: frentes como resumen, barras con el
  // avance pintado, días no laborables sombreados y línea de hoy.
  function gantt(l, jor, o = {}) {
    const con = l.filter((a) => esIso(a.inicio));
    if (!con.length) return '<p class="py-vacio">Las actividades todavía no tienen fechas.</p>';
    const hoy = PY.hoy(), dw = o.zoom === 'semana' ? 11 : 26;
    let a0 = con.map((a) => a.inicio).sort()[0], a1 = con.map(finDe).sort().pop();
    const t0 = PY.ms(a0) - DIA, n = Math.max(Math.round((PY.ms(a1) + 3 * DIA - t0) / DIA) + 1, o.ancho ? Math.ceil((o.ancho - 332) / dw) : 0);
    const dia = (s) => Math.round((PY.ms(s) - t0) / DIA);
    const W = n * dw, iso = (k) => PY.iso(t0 + k * DIA);
    // encabezado: meses y días
    let meses = '', dias = '', capa = '';
    for (let k = 0; k < n;) {
      const d = new Date(t0 + k * DIA), m = d.getUTCMonth(), y = d.getUTCFullYear();
      let j = k; while (j < n && new Date(t0 + j * DIA).getUTCMonth() === m) j++;
      meses += `<div style="width:${(j - k) * dw}px">${(j - k) * dw >= 90 ? `${MESES[m]} ${y}` : (j - k) * dw >= 36 ? MESES[m].slice(0, 3) : ''}</div>`;
      k = j;
    }
    for (let k = 0; k < n; k++) {
      const s = iso(k), d = new Date(t0 + k * DIA), nl = !laborable(s, jor), es = s === hoy;
      if (o.zoom === 'semana') dias += `<div class="${nl ? 'nl' : ''}${es ? ' hoy' : ''}" title="${PY.fLarga(s)}">${d.getUTCDay() === 1 ? d.getUTCDate() : ''}</div>`;
      else dias += `<div class="${nl ? 'nl' : ''}${es ? ' hoy' : ''}" title="${PY.fLarga(s)}${nl ? ' · no laborable' : ''}"><b>${d.getUTCDate()}</b><i>${DSEM[d.getUTCDay()]}</i></div>`;
      if (nl) capa += `<i style="left:${k * dw}px;width:${dw}px"></i>`;
    }
    const xh = dia(hoy);
    if (xh >= 0 && xh < n) capa += `<b class="gx-hoy" style="left:${xh * dw + dw / 2}px" title="Hoy ${PY.fLarga(hoy)}"></b>`;
    const barra = (a, i) => {
      if (!esIso(a.inicio)) return '';
      const x = dia(a.inicio) * dw, w = (dia(finDe(a)) - dia(a.inicio) + 1) * dw, st = estado(a, hoy), p = av(a);
      const tip = `${a.item ? `${a.item} · ` : ''}${a.nombre || ''}\n${PY.fLarga(a.inicio)} a ${PY.fLarga(finDe(a))} · ${PY.plural(diasDe(a, jor), 'día')}\n${st.t} · ${Math.round(p)} %${a.resp ? `\nResponsable: ${a.resp}` : ''}${a.pred ? `\nPredecesora: ${a.pred}` : ''}${a.entregable ? `\nEntregable: ${a.entregable}` : ''}`;
      const hito = a.inicio === finDe(a) && /hito/i.test(`${a.frente} ${a.nombre}`);
      if (hito) return `<div class="gx-hito ${st.k}" style="left:${x + dw / 2 - 8}px" title="${E(tip)}"></div><span class="gx-lbl" style="left:${x + dw / 2 + 12}px">${E(a.nombre || '')}</span>`;
      return `<div class="gx-bar ${st.k}" style="left:${x + 2}px;width:${Math.max(6, w - 4)}px" title="${E(tip)}"><i style="width:${p}%"></i></div><span class="gx-lbl" style="left:${x + w + 4}px">${Math.round(p)} %</span>`;
    };
    let filas = '';
    grupos(l).forEach(([f, xs]) => {
      const l2 = xs.map((y) => y.a), c2 = l2.filter((a) => esIso(a.inicio)), pg = avance(l2, jor);
      let res = '';
      if (c2.length) {
        const g0 = dia(c2.map((a) => a.inicio).sort()[0]), g1 = dia(c2.map(finDe).sort().pop());
        res = `<div class="gx-sum" style="left:${g0 * dw}px;width:${(g1 - g0 + 1) * dw}px"><i style="width:${pg}%"></i></div>`;
      }
      filas += `<div class="gx-f gx-g"><div class="gx-l"><span class="gx-gn">${E(f)}</span><small>${l2.length}</small><b>${Math.round(pg)} %</b></div><div class="gx-t" style="width:${W}px">${res}</div></div>`;
      xs.forEach(({ a, i }) => {
        const st = estado(a, hoy);
        filas += `<div class="gx-f${o.sel === i ? ' sel' : ''}"><div class="gx-l"><span class="gx-ck ${st.k}">${av(a) >= 100 ? '✓' : ''}</span><span class="gx-it">${E(a.item || '')}</span><span class="gx-n" title="${E(a.nombre || '')}">${E(a.nombre || '')}</span><b>${Math.round(av(a))} %</b></div><div class="gx-t" style="width:${W}px">${barra(a, i)}</div></div>`;
      });
    });
    return `<div class="gx" style="--dw:${dw}px"><div class="gx-sc"><div class="gx-in" style="width:calc(var(--gx-l) + ${W}px)">
      <div class="gx-f gx-h1"><div class="gx-l"></div><div class="gx-mes" style="width:${W}px">${meses}</div></div>
      <div class="gx-f gx-h2"><div class="gx-l"><span class="gx-it">Ítem</span><span class="gx-n">Actividad</span><b>Avance</b></div><div class="gx-dias${o.zoom === 'semana' ? ' sem' : ''}" style="width:${W}px">${dias}</div></div>
      <div class="gx-cuerpo"><div class="gx-capa" style="width:${W}px">${capa}</div>${filas}</div></div></div>
      <div class="gx-ley"><span><i class="ok"></i>Terminada</span><span><i class="curso"></i>En curso</span><span><i class="pend"></i>Programada</span><span><i class="tarde"></i>Atrasada o sin iniciar</span><span><i class="hoy"></i>Hoy</span><span><i class="nl"></i>No laborable</span></div></div>`;
  }
  // Deja la línea de hoy a la vista (al 70 % del ancho) solo si no se ve de entrada
  function aHoy(sc) {
    const h = sc && sc.querySelector('.gx-hoy'), L = 330;
    if (!h) return;
    const vis = sc.clientWidth - L;
    if (h.offsetLeft > vis - 20) sc.scrollLeft = Math.max(0, h.offsetLeft - vis * 0.7);
  }
  function kpis(l, jor) {
    const c = cifras(l, jor);
    return `<dl class="gx-kpis"><div><dt>Avance</dt><dd>${PY.pct(c.avance, 1)}</dd><span class="gx-pb"><i style="width:${c.avance}%"></i></span></div><div><dt>Actividades</dt><dd>${c.n}</dd></div><div class="ok"><dt>Terminadas</dt><dd>${c.ok}</dd></div><div class="curso"><dt>En curso</dt><dd>${c.curso}</dd></div><div class="tarde"><dt>Atrasadas / sin iniciar</dt><dd>${c.tarde}</dd></div><div><dt>Programadas</dt><dd>${c.pend}</dd></div></dl>`;
  }

  // ------------------------------------------------------------ editor (panel)
  const ST = { filtro: '', zoom: 'dia' };
  let C = null, gT = null;
  const et = () => C.A.p.etapas[C.i];
  const jor = () => C.A.p.jornada;
  function editor(el, ctx) {
    C = { ...ctx, el };
    const es = C.A.p.etapas;
    if (!es.length) { el.innerHTML = '<p class="py-vacio">Primero agrega las etapas del proyecto.</p>'; return; }
    if (!(C.i >= 0 && C.i < es.length)) C.i = 0;
    const e = et(), l = e.actividades || (e.actividades = []), fr = [...new Set(l.map((a) => String(a.frente || '').trim()).filter(Boolean))];
    el.innerHTML = `<div class="pa-cab" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
        <h2 style="margin:0">Cronograma detallado por actividades</h2>
        <label class="pa-lab">Etapa<select data-ac-et>${es.map((x, k) => `<option value="${k}"${k === C.i ? ' selected' : ''}>${E(x.nombre)}${lista(x).length ? ` (${lista(x).length})` : ''}</option>`).join('')}</select></label>
        <div class="der" style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-outline-dark btn-sm" data-ac="nueva">Agregar actividad</button>
          <label class="btn btn-outline-dark btn-sm" style="margin:0">Cargar Excel<input type="file" accept=".xlsx" hidden data-ac-xls></label>
          <button type="button" class="btn btn-outline-dark btn-sm" data-ac="excel" ${l.length ? '' : 'disabled'}>Descargar Excel</button>
          ${l.length ? '<button type="button" class="btn btn-outline-dark btn-sm" style="color:#c0392b" data-ac="vaciar">Quitar todas</button>' : ''}</div></div>
      <p class="pa-sub" style="margin:0 0 10px">${l.length ? 'Chulee la actividad terminada o escriba su avance: la etapa toma sola sus fechas y su avance (pesado por los días de cada actividad), y con ella el avance del proyecto y el portal del cliente.' : 'Esta etapa no tiene actividades. Cárguelas desde Excel (columnas Ítem, Frente, Actividad, Inicio, Fin, Responsable, Predecesora, Entregable, Condición, Avance %) o agréguelas una por una.'}</p>
      <div id="pact-kpis">${l.length ? kpis(l, jor()) : ''}</div>
      ${l.length ? `<div class="pact-bar"><label class="pa-lab">Frente<select data-ac-filtro><option value="">Todos</option>${fr.map((f) => `<option${f === ST.filtro ? ' selected' : ''}>${E(f)}</option>`).join('')}</select></label><span class="pa-sub" id="pact-msg"></span></div>
      <div class="pa-scroll pact-tw"><table class="pa-tabla pact-t"><thead><tr><th title="Terminada">✓</th><th>Ítem</th><th>Frente</th><th>Actividad técnica / alcance</th><th>Inicio</th><th>Fin</th><th>Días</th><th>Responsable</th><th>Predecesora</th><th>Entregable / control</th><th>Condición de ejecución</th><th>Avance %</th><th>Estado</th><th></th></tr></thead><tbody id="pact-filas"></tbody></table></div>
      <datalist id="pact-frentes">${fr.map((f) => `<option value="${E(f)}">`).join('')}</datalist>
      <div class="pact-gh"><h3>Diagrama de Gantt</h3><div class="pc-seg"><button type="button" data-ac-zoom="dia" aria-pressed="${ST.zoom === 'dia'}">Días</button><button type="button" data-ac-zoom="semana" aria-pressed="${ST.zoom === 'semana'}">Semanas</button></div></div>
      <div id="pact-gantt"></div>` : `<div class="pa-pie"><button type="button" class="btn btn-primary btn-sm" data-ac="nueva">Agregar la primera actividad</button></div>`}`;
    if (l.length) { filas(); dibujar(); }
    if (!el.dataset.oye) oir(el);
  }
  function fila(a, k) {
    const st = estado(a, PY.hoy()), j = jor();
    const t = (c, w, ph) => `<input type="text" data-ak="${k}|${c}" value="${E(a[c])}" maxlength="${w}"${ph ? ` placeholder="${ph}"` : ''}>`;
    return `<tr data-k="${k}" class="${av(a) >= 100 ? 'hecha' : ''}"><td class="c-ck"><input type="checkbox" data-ack="${k}" ${av(a) >= 100 ? 'checked' : ''} aria-label="Terminada"></td>
      <td class="c-it">${t('item', 10)}</td><td class="c-fr"><input type="text" data-ak="${k}|frente" value="${E(a.frente)}" list="pact-frentes" maxlength="60"></td>
      <td class="c-act"><textarea rows="1" data-ak="${k}|nombre" maxlength="300">${E(a.nombre)}</textarea></td>
      <td><input type="date" max="2099-12-31" data-ak="${k}|inicio" value="${E(a.inicio)}"></td><td><input type="date" max="2099-12-31" data-ak="${k}|fin" value="${E(a.fin)}"></td>
      <td class="n" data-dias>${esIso(a.inicio) ? diasDe(a, j) : ''}</td>
      <td class="c-rs">${t('resp', 80)}</td><td class="c-pr">${t('pred', 40)}</td><td class="c-tx">${t('entregable', 200)}</td><td class="c-tx">${t('condicion', 200)}</td>
      <td class="c-av"><input type="number" min="0" max="100" step="5" data-ak="${k}|avance" value="${av(a)}"></td>
      <td data-est><span class="py-chip ${st.k}">${st.t}</span></td>
      <td class="c-bt"><button type="button" class="pa-x mv" data-amv="${k}|-1" aria-label="Subir">↑</button><button type="button" class="pa-x mv" data-amv="${k}|1" aria-label="Bajar">↓</button><button type="button" class="pa-x" data-aqx="${k}" aria-label="Quitar">×</button></td></tr>`;
  }
  function filas() {
    const l = lista(et()), b = document.getElementById('pact-filas');
    if (!b) return;
    b.innerHTML = l.map((a, k) => (!ST.filtro || String(a.frente || '').trim() === ST.filtro ? fila(a, k) : '')).join('');
  }
  function dibujar(ya) {
    clearTimeout(gT);
    const go = () => {
      const g = document.getElementById('pact-gantt'), kp = document.getElementById('pact-kpis'), l = lista(et());
      if (kp) kp.innerHTML = kpis(l, jor());
      if (!g) return;
      const sc = g.querySelector('.gx-sc'), x = sc ? sc.scrollLeft : null;
      g.innerHTML = gantt(ST.filtro ? l.filter((a) => String(a.frente || '').trim() === ST.filtro) : l, jor(), { zoom: ST.zoom, ancho: g.clientWidth });
      const s2 = g.querySelector('.gx-sc');
      if (s2) { if (x != null) s2.scrollLeft = x; else aHoy(s2); }
    };
    if (ya) go(); else gT = setTimeout(go, 150);
  }
  function cambio(k) {
    const e = et(), a = lista(e)[k];
    sync(e, jor()); C.ensuciar(); C.alCambiar();
    const tr = C.el.querySelector(`tr[data-k="${k}"]`);
    if (tr && a) {
      const st = estado(a, PY.hoy());
      tr.querySelector('[data-est]').innerHTML = `<span class="py-chip ${st.k}">${st.t}</span>`;
      tr.querySelector('[data-dias]').textContent = esIso(a.inicio) ? diasDe(a, jor()) : '';
      tr.querySelector('[data-ack]').checked = av(a) >= 100; tr.classList.toggle('hecha', av(a) >= 100);
    }
    dibujar();
  }
  function estructura() { sync(et(), jor()); C.ensuciar(); C.alCambiar(); editor(C.el, C); }
  const msg = (t, malo) => { const m = document.getElementById('pact-msg'); if (m) { m.textContent = t || ''; m.className = malo ? 'admin-status err' : 'pa-sub'; } };
  function oir(el) {
    el.dataset.oye = '1';
    el.addEventListener('input', (ev) => {
      const t = ev.target, x = t.dataset;
      if (x.ak) {
        const [k, c] = x.ak.split('|'), a = lista(et())[+k];
        if (c === 'avance') a.avance = PY.lim(Math.round(PY.num(t.value)), 0, 100);
        else if (c === 'inicio' || c === 'fin') { if (!esIso(t.value) && t.value) return; a[c] = t.value; if (esIso(a.inicio) && esIso(a.fin) && a.fin < a.inicio) { if (c === 'inicio') a.fin = a.inicio; else a.inicio = a.fin; filas(); } }
        else a[c] = t.value;
        if (c === 'nombre') { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }
        cambio(+k); return;
      }
      if (x.ack != null) {
        const k = +x.ack, a = lista(et())[k];
        if (t.checked) { a.antes = av(a) < 100 ? av(a) : 0; a.avance = 100; } else { a.avance = PY.lim(PY.num(a.antes), 0, 99); delete a.antes; }
        const n = C.el.querySelector(`[data-ak="${k}|avance"]`); if (n) n.value = a.avance;
        cambio(k);
      }
    });
    el.addEventListener('change', async (ev) => {
      const t = ev.target, x = t.dataset;
      if ('acEt' in x) { C.i = +t.value; ST.filtro = ''; if (C.elegir) C.elegir(C.i); editor(C.el, C); return; }
      if ('acFiltro' in x) { ST.filtro = t.value; filas(); dibujar(true); return; }
      if ('acXls' in x && t.files[0]) { const f = t.files[0]; t.value = ''; try { await cargarExcel(f); } catch (e) { alert(`No se pudo leer el Excel: ${e.message || e}`); } }
    });
    el.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      const x = b.dataset, l = lista(et());
      if (x.acZoom) { ST.zoom = x.acZoom; b.parentNode.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', y === b)); dibujar(true); return; }
      if (x.ac === 'nueva') {
        const u = l[l.length - 1], j = jor(), ini = u && esIso(finDe(u)) ? finDe(u) : (esIso(et().inicio) ? et().inicio : PY.ajustar(PY.hoy(), j));
        const nmax = l.reduce((m, a) => Math.max(m, parseInt(a.item, 10) || 0), 0);
        l.push({ id: uid(), item: String(nmax + 1).padStart(2, '0'), frente: ST.filtro || (u ? u.frente : ''), nombre: '', inicio: ini, fin: ini, resp: '', pred: '', entregable: '', condicion: '', avance: 0 });
        et().actividades = l; estructura();
        const ult = C.el.querySelector(`[data-ak="${l.length - 1}|nombre"]`); if (ult) ult.focus();
        return;
      }
      if (x.ac === 'vaciar') { if (confirm(`¿Quitar las ${l.length} actividades de «${et().nombre}»? La etapa vuelve a manejar sus fechas y avance a mano.`)) { et().actividades = []; estructura(); } return; }
      if (x.ac === 'excel') { b.disabled = true; try { await bajarExcel(); } catch (e) { alert(e.message || e); } finally { b.disabled = false; } return; }
      if (x.amv) { const [k, n] = x.amv.split('|').map(Number); if (l[k + n]) { [l[k], l[k + n]] = [l[k + n], l[k]]; estructura(); } return; }
      if (x.aqx) { const k = +x.aqx; if (av(l[k]) > 0 && !confirm(`¿Quitar «${l[k].nombre}»?`)) return; l.splice(k, 1); estructura(); }
    });
  }

  // ------------------------------------------------------------ Excel
  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const valor = (c) => { let v = c && c.value; if (v && typeof v === 'object') { if (v.result != null) v = v.result; else if (v.richText) v = v.richText.map((r) => r.text).join(''); else if (v.text != null) v = v.text; } return v; };
  const fecha = (v) => {
    if (v instanceof Date && !isNaN(v)) return PY.iso(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
    if (typeof v === 'number' && v > 20000) return PY.iso(Math.round((v - 25569) * DIA));
    const s = String(v || '').trim(); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  };
  async function cargarExcel(f) {
    await PY.libreria('assets/vendor/exceljs.min.js');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
    let ws = null, hr = 0, col = {};
    const claves = { item: /^(item|n\.?o?|#)$/, frente: /^frente/, nombre: /^actividad/, inicio: /^inicio/, fin: /^fin/, resp: /^responsable/, pred: /^predecesora/, entregable: /^entregable/, condicion: /^condicion/, avance: /^(avance|% avance|avance %)/ };
    wb.eachSheet((s) => {
      if (ws) return;
      for (let r = 1; r <= Math.min(40, s.rowCount); r++) {
        const m = {};
        s.getRow(r).eachCell((c, j) => { const t = norm(valor(c)); Object.entries(claves).forEach(([k, re]) => { if (m[k] == null && re.test(t)) m[k] = j; }); });
        if (m.nombre && m.inicio) { ws = s; hr = r; col = m; break; }
      }
    });
    if (!ws) throw new Error('no encontré la fila de encabezados (debe tener al menos «Actividad» e «Inicio»).');
    const l = [];
    for (let r = hr + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r), g = (k) => (col[k] ? valor(row.getCell(col[k])) : '');
      const nombre = String(g('nombre') || '').trim();
      // filas de título (frente) combinadas sobre varias columnas: no son actividades
      if (!nombre || row.getCell(col.nombre).isMerged) continue;
      let pav = g('avance'), cav = col.avance ? row.getCell(col.avance) : null;
      pav = typeof pav === 'number' ? (pav <= 1 && (String((cav && cav.numFmt) || '').includes('%') || (pav > 0 && pav < 1)) ? pav * 100 : pav) : PY.num(String(pav || '').replace('%', '').replace(',', '.'));
      const it = g('item');
      l.push({ id: uid(), item: String(it == null ? '' : it).trim(), frente: String(g('frente') || '').trim(), nombre: nombre.slice(0, 300), inicio: fecha(g('inicio')), fin: fecha(g('fin')),
        resp: String(g('resp') || '').trim(), pred: String(g('pred') || '').replace(/[—–-]+/g, '').trim(), entregable: String(g('entregable') || '').trim(), condicion: String(g('condicion') || '').trim(), avance: PY.lim(Math.round(PY.num(pav)), 0, 100) });
    }
    if (!l.length) throw new Error('el archivo no trae actividades debajo de los encabezados.');
    const ya = lista(et());
    if (ya.length && !confirm(`El Excel trae ${l.length} actividades. ¿Reemplazar las ${ya.length} que tiene «${et().nombre}»?`)) return;
    et().actividades = l; estructura();
    msg(`Se cargaron ${l.length} actividades${l.some((a) => !a.inicio) ? '; algunas no traen fecha de inicio' : ''}.`);
  }
  async function bajarExcel() {
    await PY.libreria('assets/vendor/exceljs.min.js');
    const p = C.A.p, e = et(), l = lista(e), j = jor(), hoy = PY.hoy();
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Cronograma', { views: [{ state: 'frozen', xSplit: 3, ySplit: 6, showGridLines: false }] });
    const con = l.filter((a) => esIso(a.inicio)), t0 = con.length ? PY.ms(con.map((a) => a.inicio).sort()[0]) : PY.ms(hoy), t1 = con.length ? PY.ms(con.map(finDe).sort().pop()) : t0;
    const nd = Math.round((t1 - t0) / DIA) + 1, BASE = 13, ult = BASE + nd;
    const navy = 'FF1F3864', azul = 'FF257DE0', verde = 'FF2E9E5B', rojo = 'FFD64545', gris = 'FFF2F2F2', borde = { style: 'thin', color: { argb: 'FFD9D9D9' } };
    const bd = { top: borde, left: borde, bottom: borde, right: borde }, F = 'Arial';
    ws.mergeCells(1, 1, 1, Math.max(12, ult)); Object.assign(ws.getCell(1, 1), { value: `DISMELEC INGENIEROS S.A.S. | CRONOGRAMA DE EJECUCIÓN · ${String(p.nombre || '').toUpperCase()}` });
    ws.getCell(1, 1).font = { name: F, size: 14, bold: true, color: { argb: 'FFFFFFFF' } }; ws.getCell(1, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } }; ws.getRow(1).height = 30; ws.getCell(1, 1).alignment = { vertical: 'middle', indent: 1 };
    ws.mergeCells(2, 1, 2, Math.max(12, ult)); ws.getCell(2, 1).value = `${e.nombre} · ${con.length ? `${PY.fLarga(PY.iso(t0))} a ${PY.fLarga(PY.iso(t1))}` : ''}`;
    ws.getCell(2, 1).font = { name: F, size: 11, bold: true, color: { argb: navy } }; ws.getCell(2, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEBF7' } };
    const c = cifras(l, j);
    ws.getCell(3, 1).value = `Avance de la etapa: ${PY.pct(c.avance, 1)} · ${c.n} actividades · ${c.ok} terminadas · ${c.curso} en curso · ${c.tarde} atrasadas o sin iniciar · Corte: ${PY.fLarga(hoy)}`; ws.getCell(3, 1).font = { name: F, size: 10 };
    const cab = ['Ítem', 'Frente', 'Actividad técnica / alcance', 'Inicio', 'Fin', 'Días háb.', 'Responsable', 'Predecesora', 'Entregable / control', 'Condición de ejecución', 'Estado', 'Avance %'];
    const h = 6;
    cab.forEach((t, k) => { const x = ws.getCell(h, k + 1); x.value = t; });
    for (let d = 0; d < nd; d++) { const x = ws.getCell(h, BASE + 1 + d); x.value = new Date(t0 + d * DIA); x.numFmt = 'dd'; const y = ws.getCell(h - 1, BASE + 1 + d); y.value = DSEM[new Date(t0 + d * DIA).getUTCDay()]; y.alignment = { horizontal: 'center' }; y.font = { name: F, size: 8, color: { argb: 'FF7F7F7F' } }; }
    for (let k = 1; k <= ult; k++) { const x = ws.getCell(h, k); x.font = { name: F, size: 9, bold: true, color: { argb: 'FFFFFFFF' } }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } }; x.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; x.border = bd; }
    ws.getRow(h).height = 32;
    // meses arriba de los días
    for (let d = 0; d < nd;) { const m = new Date(t0 + d * DIA).getUTCMonth(); let q = d; while (q < nd && new Date(t0 + q * DIA).getUTCMonth() === m) q++; ws.mergeCells(4, BASE + 1 + d, 4, BASE + q); const x = ws.getCell(4, BASE + 1 + d); x.value = `${MESES[m]} ${new Date(t0 + d * DIA).getUTCFullYear()}`; x.font = { name: F, size: 9, bold: true, color: { argb: navy } }; x.alignment = { horizontal: 'center' }; d = q; }
    let r = h + 1;
    grupos(l).forEach(([fr, xs]) => {
      ws.mergeCells(r, 1, r, 3); const g = ws.getCell(r, 1); g.value = `${fr} · ${PY.pct(avance(xs.map((y) => y.a), j), 0)}`;
      for (let k = 1; k <= ult; k++) { const x = ws.getCell(r, k); x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } }; x.font = { name: F, size: 10, bold: true, color: { argb: navy } }; }
      r++;
      xs.forEach(({ a }) => {
        const st = estado(a, hoy), dd = esIso(a.inicio) ? diasDe(a, j) : '';
        const v = [a.item, a.frente, a.nombre, esIso(a.inicio) ? new Date(PY.ms(a.inicio)) : null, esIso(finDe(a)) ? new Date(PY.ms(finDe(a))) : null, dd, a.resp, a.pred, a.entregable, a.condicion, st.t, av(a) / 100];
        v.forEach((x, k) => { const z = ws.getCell(r, k + 1); z.value = x === '' ? null : x; z.font = { name: F, size: 9 }; z.border = bd; z.alignment = { vertical: 'middle', wrapText: k === 2 || k >= 8, horizontal: [0, 3, 4, 5, 7, 10, 11].includes(k) ? 'center' : 'left' }; });
        ws.getCell(r, 4).numFmt = 'dd/mm/yyyy'; ws.getCell(r, 5).numFmt = 'dd/mm/yyyy'; ws.getCell(r, 12).numFmt = '0%';
        ws.getCell(r, 11).font = { name: F, size: 9, bold: true, color: { argb: st.k === 'ok' ? verde : st.k === 'tarde' ? rojo : st.k === 'curso' ? azul : 'FF7F7F7F' } };
        if (esIso(a.inicio)) {
          const i0 = Math.round((PY.ms(a.inicio) - t0) / DIA), i1 = Math.round((PY.ms(finDe(a)) - t0) / DIA), hechos = Math.round((i1 - i0 + 1) * av(a) / 100);
          for (let d = 0; d < nd; d++) {
            const z = ws.getCell(r, BASE + 1 + d), s = PY.iso(t0 + d * DIA); z.border = { left: { style: 'hair', color: { argb: 'FFE7E6E6' } }, right: { style: 'hair', color: { argb: 'FFE7E6E6' } } };
            if (d >= i0 && d <= i1) z.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: d - i0 < hechos ? verde : st.k === 'tarde' ? rojo : azul } };
            else if (!laborable(s, j)) z.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: gris } };
          }
        }
        ws.getRow(r).height = 30; r++;
      });
    });
    [6, 16, 46, 11, 11, 8, 20, 11, 28, 28, 12, 9].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    ws.getColumn(BASE).width = 2;
    for (let d = 0; d < nd; d++) ws.getColumn(BASE + 1 + d).width = 3.6;
    ws.getCell(r + 1, 1).value = 'Barras: azul = programado, verde = avance ejecutado, rojo = atrasado; gris = día no laborable. Para volver a cargarlo en la página use «Cargar Excel» (lee las columnas Ítem a Avance %).';
    ws.getCell(r + 1, 1).font = { name: F, size: 8, italic: true, color: { argb: 'FF7F7F7F' } };
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    const buf = await wb.xlsx.writeBuffer();
    PY.bajar(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Cronograma ${p.nombre} - ${e.nombre}.xlsx`.replace(/[\\/:*?"<>|]/g, ' '));
  }

  return { sync, estado, cifras, avance, gantt, kpis, editor, lista, aHoy };
})();
