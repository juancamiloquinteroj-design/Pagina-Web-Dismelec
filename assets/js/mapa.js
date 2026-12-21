// DISMELEC -- elegir un punto en el mapa (Leaflet + OpenStreetMap, sin llaves).
// MAPA.elegir({lat, lng, titulo, buscar}) -> Promise<{lat, lng, direccion, municipio} | null>
// MAPA.mini(el, lat, lng) pinta un mapa pequeño de solo lectura.
// MAPA.enlace(lat, lng) -> URL de Google Maps (abre la navegación en el celular).
const MAPA = (() => {
  const BASE = 'assets/vendor/leaflet/';
  const NEIVA = [2.9273, -75.2819];
  let carga = null;
  function cargar() {
    if (window.L) return Promise.resolve();
    if (!carga) {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = `${BASE}leaflet.css`; document.head.append(css);
      carga = PY.libreria(`${BASE}leaflet.js`).then(() => { L.Icon.Default.imagePath = `${BASE}images/`; });
    }
    return carga;
  }
  const capa = () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
  // Satélite "híbrido": foto + vías + nombres de lugares encima (sin esto no hay cómo ubicarse)
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  const hibrido = () => L.layerGroup([
    L.tileLayer(`${ESRI}World_Imagery/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, attribution: '© Esri' }),
    L.tileLayer(`${ESRI}Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19 }),
    L.tileLayer(`${ESRI}Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19 }),
  ]);
  const vistaGuardada = () => { try { return localStorage.getItem('dismelec-mapa') === 'sat' ? 'sat' : 'mapa'; } catch (e) { return 'mapa'; } };
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const hay = (lat, lng) => num(lat) != null && num(lng) != null;
  const fmt = (v) => Number(v).toFixed(6);
  const enlace = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${fmt(lat)},${fmt(lng)}`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const NOM = 'https://nominatim.openstreetmap.org/';
  async function inversa(lat, lng) {
    try {
      const r = await fetch(`${NOM}reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=17&accept-language=es`);
      const j = await r.json(), a = j.address || {};
      return { direccion: [a.road, a.house_number].filter(Boolean).join(' ') || a.hamlet || a.village || a.suburb || '', municipio: a.city || a.town || a.village || a.municipality || a.county || '' };
    } catch (e) { return { direccion: '', municipio: '' }; }
  }

  async function elegir(o = {}) {
    await cargar();
    const d = document.createElement('dialog'); d.className = 'ch-dlg mapa-dlg';
    d.innerHTML = `<form method="dialog"><h3>${esc(o.titulo || 'Ubicación en el mapa')}</h3><p>Haz clic en el mapa para marcar el punto exacto. Puedes arrastrar el marcador.</p>
      <div class="mapa-buscar"><input type="search" placeholder="Buscar lugar, vereda o municipio" value="${esc(o.buscar || '')}" aria-label="Buscar lugar"><button type="button" class="ch-btn" data-m="buscar">Buscar</button><button type="button" class="ch-btn" data-m="yo" title="Usar mi ubicación actual">📍 Mi ubicación</button></div>
      <ul class="mapa-res" hidden></ul>
      <div class="mapa-caja"></div>
      <div class="mapa-pie"><span class="mapa-coord">Sin punto marcado</span><div class="mapa-vistas" role="group" aria-label="Tipo de mapa"><button type="button" data-v="mapa">Mapa</button><button type="button" data-v="sat">Satélite</button></div></div>
      <div class="ch-dlg-pie"><button value="quitar" class="ch-btn" formnovalidate${hay(o.lat, o.lng) ? '' : ' hidden'}>Quitar punto</button><button value="no" class="ch-btn" formnovalidate>Cancelar</button><button value="si" class="ch-btn prim" disabled>Usar este punto</button></div></form>`;
    document.body.append(d); d.showModal();
    const caja = d.querySelector('.mapa-caja'), coord = d.querySelector('.mapa-coord'), usar = d.querySelector('[value=si]'), q = d.querySelector('input[type=search]'), res = d.querySelector('.mapa-res');
    const ini = hay(o.lat, o.lng) ? [o.lat, o.lng] : NEIVA;
    const m = L.map(caja).setView(ini, hay(o.lat, o.lng) ? 16 : 9);
    const capas = { mapa: capa(), sat: hibrido() }; let vista = '', pin = null;
    const verVista = (v) => { if (vista === v) return; if (vista) m.removeLayer(capas[vista]); vista = v; capas[v].addTo(m); d.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('act', b.dataset.v === v)); try { localStorage.setItem('dismelec-mapa', v); } catch (e) { /* sin almacenamiento */ } };
    verVista(vistaGuardada());
    const poner = (ll, zoom) => {
      if (!pin) { pin = L.marker(ll, { draggable: true }).addTo(m); pin.on('dragend', () => poner(pin.getLatLng())); } else pin.setLatLng(ll);
      const p = pin.getLatLng(); coord.innerHTML = `${fmt(p.lat)}, ${fmt(p.lng)} · <a href="${enlace(p.lat, p.lng)}" target="_blank" rel="noopener">ver en Google Maps</a>`; usar.disabled = false;
      if (zoom) m.setView(ll, zoom);
    };
    if (hay(o.lat, o.lng)) poner(ini);
    m.on('click', (e) => poner(e.latlng));
    setTimeout(() => m.invalidateSize(), 60);
    const buscar = async () => {
      const t = q.value.trim(); if (!t) return;
      res.hidden = false; res.innerHTML = '<li>Buscando…</li>';
      try {
        const l = await (await fetch(`${NOM}search?format=jsonv2&countrycodes=co&limit=6&accept-language=es&q=${encodeURIComponent(t)}`)).json();
        res.innerHTML = l.length ? l.map((x, i) => `<li><button type="button" data-r="${i}">${esc(x.display_name)}</button></li>`).join('') : '<li>No se encontró. Prueba con el municipio o márcalo a mano en el mapa.</li>';
        res._l = l;
      } catch (e) { res.innerHTML = '<li>No se pudo buscar (¿sin internet?). Márcalo a mano en el mapa.</li>'; }
    };
    d.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.v) { verVista(b.dataset.v); return; }
      if (b.dataset.m === 'buscar') buscar();
      if (b.dataset.m === 'yo') { if (!navigator.geolocation) return; coord.textContent = 'Buscando tu ubicación…'; navigator.geolocation.getCurrentPosition((p) => poner([p.coords.latitude, p.coords.longitude], 17), () => { coord.textContent = 'No se pudo obtener tu ubicación (permiso del navegador).'; }, { enableHighAccuracy: true, timeout: 10000 }); }
      if (b.dataset.r != null) { const x = res._l[+b.dataset.r]; res.hidden = true; poner([+x.lat, +x.lon], 16); }
    });
    q.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); buscar(); } });
    const v = await new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue), { once: true }));
    const p = pin ? pin.getLatLng() : null;
    m.remove(); setTimeout(() => d.remove(), 0);
    if (v === 'quitar') return { quitar: true };
    if (v !== 'si' || !p) return null;
    const lat = +fmt(p.lat), lng = +fmt(p.lng);
    return { lat, lng, ...(await inversa(lat, lng)) };
  }

  async function mini(el, lat, lng) {
    if (!el || !hay(lat, lng)) return;
    await cargar();
    if (el._mapa) el._mapa.remove();
    const m = L.map(el, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false, attributionControl: false }).setView([lat, lng], 15);
    (vistaGuardada() === 'sat' ? hibrido() : capa()).addTo(m); L.marker([lat, lng]).addTo(m); el._mapa = m;
    setTimeout(() => m.invalidateSize(), 60);
  }
  return { elegir, mini, enlace, hay, fmt };
})();
