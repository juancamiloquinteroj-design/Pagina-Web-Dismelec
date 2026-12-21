// DISMELEC -- "Mi perfil": el desplegable del nombre, arriba a la derecha del
// panel privado. Guarda en usuarios/{uid} (la misma ficha del módulo Usuarios)
// foto, nombre, cargo, profesión, matrícula, celular y ciudad.
// La foto se recorta cuadrada y se achica en el navegador: pesa unos 15 KB.
const adminPerfil = (() => {
  const $ = (id) => document.getElementById(id);
  const CAMPOS = { nombre: 120, cargo: 80, profesion: 80, matricula: 40, telefono: 30, ciudad: 60, mensaje: 200 };
  const LADO = 240;
  let foto = '', sucio = false, listo = false;

  const esFoto = (f) => typeof f === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f);
  // Foto o iniciales dentro de un círculo
  function avatar(el, nombre, f) {
    el.textContent = '';
    if (esFoto(f)) { const i = new Image(); i.alt = ''; i.src = f; el.append(i); } else el.textContent = _adminIniciales(nombre);
  }
  function estado(t, tipo) { const e = $('perfil-estado'); e.textContent = t || ''; e.className = `admin-status${tipo ? ` ${tipo}` : ''}`; }

  function pintar() {
    const u = ADMIN_USER, rol = u.rol === 'admin' ? 'Administrador' : u.rol;
    $('admin-quien').textContent = u.nombre;
    $('admin-rol-label').textContent = u.perfil.cargo || rol;
    $('admin-saludo-nombre').textContent = u.nombre;
    avatar($('admin-avatar'), u.nombre, u.perfil.foto);
  }
  function llenar() {
    const u = ADMIN_USER;
    Object.keys(CAMPOS).forEach((k) => { $(`perfil-${k}`).value = k === 'nombre' ? u.nombre : u.perfil[k] || ''; });
    $('perfil-correo').textContent = u.email;
    foto = esFoto(u.perfil.foto) ? u.perfil.foto : '';
    sucio = false; verFoto(); estado('');
  }
  function verFoto() { avatar($('perfil-avatar'), $('perfil-nombre').value, foto); $('perfil-quitar').hidden = !foto; }
  function cambio() { sucio = true; estado('Cambios sin guardar', 'busy'); }

  async function recortar(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo leer la foto. Usa JPG o PNG.')); i.src = url; });
      const l = Math.min(im.naturalWidth, im.naturalHeight), c = document.createElement('canvas');
      c.width = c.height = LADO;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, LADO, LADO);
      // En una foto vertical la cara suele estar arriba: se recorta un poco más abajo que arriba
      g.drawImage(im, (im.naturalWidth - l) / 2, (im.naturalHeight - l) * 0.3, l, l, 0, 0, LADO, LADO);
      return c.toDataURL('image/jpeg', 0.85);
    } finally { URL.revokeObjectURL(url); }
  }

  async function guardar(ev) {
    ev.preventDefault();
    const u = ADMIN_USER, d = { foto };
    Object.entries(CAMPOS).forEach(([k, n]) => { d[k] = $(`perfil-${k}`).value.trim().slice(0, n); });
    if (!d.nombre) { estado('Escribe tu nombre.', 'err'); $('perfil-nombre').focus(); return; }
    const b = $('perfil-guardar'); b.disabled = true; estado('Guardando...', 'busy');
    try {
      await dismelecDb.collection('usuarios').doc(u.uid).update(d);
      if (ADMIN_USER !== u) return; // cerró sesión mientras guardaba
      // Mismo objeto: los demás módulos lo usan para firmar mensajes y cambios
      u.nombre = d.nombre; u.perfil = { ...u.perfil, ...d };
      pintar(); llenar(); estado('Guardado', 'ok');
      adminCargarUsuarios();
    } catch (e) { estado(authMensajeError(e), 'err'); } finally { b.disabled = false; }
  }
  async function clave() {
    const b = $('perfil-clave'); b.disabled = true; estado('Enviando el correo...', 'busy');
    try { await authRecuperarClave(ADMIN_USER.email); estado('Te enviamos un correo para cambiarla.', 'ok'); } catch (e) { estado(authMensajeError(e), 'err'); } finally { b.disabled = false; }
  }

  function abrir(si) {
    if (si && !sucio) llenar();
    $('admin-perfil').hidden = !si;
    $('admin-perfil-btn').setAttribute('aria-expanded', String(si));
  }
  function enganchar() {
    const caja = $('admin-perfil'), btn = $('admin-perfil-btn');
    btn.addEventListener('click', () => abrir(caja.hidden));
    document.addEventListener('pointerdown', (ev) => { if (!caja.hidden && !caja.contains(ev.target) && !btn.contains(ev.target)) abrir(false); });
    caja.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { abrir(false); btn.focus(); } });
    caja.addEventListener('input', (ev) => { if (ev.target.type === 'file') return; cambio(); if (ev.target.id === 'perfil-nombre' && !foto) verFoto(); });
    caja.addEventListener('submit', guardar);
    $('perfil-foto').addEventListener('change', async (ev) => {
      const f = ev.target.files[0]; ev.target.value = '';
      if (!f) return;
      try { foto = await recortar(f); verFoto(); cambio(); } catch (e) { estado(e.message, 'err'); }
    });
    $('perfil-quitar').addEventListener('click', () => { foto = ''; verFoto(); cambio(); });
    $('perfil-clave').addEventListener('click', clave);
  }
  function iniciar() { if (!listo) { listo = true; enganchar(); } sucio = false; abrir(false); pintar(); }
  return { iniciar, avatar };
})();
