// DISMELEC -- panel privado (admin.html). Dos partes bien separadas:
//   1. QUIÉN entra -- Firebase Authentication + Firestore (colección
//      "usuarios", campo rol=='admin'). Ver assets/js/firebase-init.js y
//      assets/js/auth.js.
//   2. QUÉ publica -- el contenido del sitio (assets/data/content.json,
//      fotos) se sigue subiendo directo al repo de GitHub con un
//      Personal Access Token, sin backend propio (esto ES el backend,
//      corriendo en el navegador). El login de arriba NO tiene nada que
//      ver con esto -- son 2 sistemas distintos que conviven.
//
// EDITOR VISUAL (reemplaza al viejo sistema de formularios por pestaña --
// pedido explícito: "que exista la misma página pero cada letra editable,
// si doy clic sobre letras pueda cambiar el texto y clic sobre los
// espacios de imágenes pueda cambiar la imagen, clic derecho agregar
// nuevas tarjetas"). La página real de cada sección (Inicio/Servicios/
// Proyectos/Nosotros/Contacto) se pinta adentro de #admin-editor-canvas
// con las MISMAS funciones _dmRenderX(datos, root) de site-content.js que
// pintan el sitio real -- nunca se desalinea de cómo se ve publicado.
// Encima de ese HTML se engancha, por atributos data-*:
//   [data-c]        texto de un campo FIJO (no repetible) -- ruta = "<página>.<data-c>"
//   [data-c-item]   texto DENTRO de un elemento de una lista repetible
//                   -- ruta = "<data-lista del contenedor>.<data-item-idx>.<data-c-item>"
//   [data-foto-item]        ícono/foto de un elemento de lista (admite foto)
//   [data-foto-item-icono]  ídem pero solo ícono (stats/valores no admiten foto)
//   [data-lista]+[data-lista-tipo]  contenedor de una lista -- clic derecho: agregar
//   [data-item-idx] raíz de un elemento de lista -- clic derecho: subir/bajar/eliminar
// Estos atributos los agrega site-content.js al armar el HTML de cada
// lista -- un solo lugar sabe la "forma" de los datos, tanto para pintar
// el sitio real como para hacerlo editable acá.

const ADMIN_OWNER = 'juancamiloquinteroj-design';
const ADMIN_REPO = 'Pagina-Web-Dismelec';
const ADMIN_BRANCH = 'master';
const ADMIN_CONTENT_PATH = 'assets/data/content.json';

let ADMIN_STATE = { index: { hero: {}, cards: [] } };
let ADMIN_USER = null; // {uid, email, nombre, rol} del usuario logueado
let ADMIN_EDITOR_PAGINA = 'index';

function _adminRuta(obj, ruta) {
  return ruta.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), obj);
}
function _adminSetRuta(obj, ruta, valor) {
  const partes = ruta.split('.');
  let o = obj;
  for (let i = 0; i < partes.length - 1; i++) {
    if (typeof o[partes[i]] !== 'object' || o[partes[i]] === null) o[partes[i]] = {};
    o = o[partes[i]];
  }
  o[partes[partes.length - 1]] = valor;
}

// ---------------------------------------------------------------- login
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('admin-login-form');
  const emailEl = document.getElementById('admin-email');
  const passEl = document.getElementById('admin-password');
  const err = document.getElementById('admin-error');
  const ok = document.getElementById('admin-ok');
  const eye = document.getElementById('admin-eye');
  const entrarBtn = document.getElementById('admin-entrar');

  eye.addEventListener('click', () => authTogglePass(passEl, eye));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    err.classList.remove('show');
    entrarBtn.disabled = true;
    entrarBtn.textContent = 'Ingresando...';
    try {
      await authIniciarSesion(emailEl.value, passEl.value);
      // onAuthStateChanged (más abajo) se encarga de validar el rol y
      // mostrar el panel -- acá solo se maneja el error de credenciales.
    } catch (e) {
      err.textContent = authMensajeError(e);
      err.classList.add('show');
      entrarBtn.disabled = false;
      entrarBtn.textContent = 'Ingresar';
    }
  });

  document.getElementById('admin-olvide').addEventListener('click', async (ev) => {
    ev.preventDefault();
    err.classList.remove('show'); ok.classList.remove('show');
    const correo = (emailEl.value || '').trim();
    if (!correo) { err.textContent = 'Escribí tu correo arriba primero.'; err.classList.add('show'); return; }
    try {
      await authRecuperarClave(correo);
      ok.textContent = 'Te mandamos un correo para restablecer la clave.';
      ok.classList.add('show');
    } catch (e) {
      err.textContent = authMensajeError(e);
      err.classList.add('show');
    }
  });

  document.getElementById('admin-salir').addEventListener('click', () => authCerrarSesion());

  // ---- ¿ya hay sesión abierta / se cierra? -- único lugar que decide si
  // se ve el login o el panel. Corre también al cargar la página (por si
  // Firebase todavía tiene la sesión guardada de la visita anterior). ----
  dismelecAuth.onAuthStateChanged(async (user) => {
    const entrarBtnLocal = document.getElementById('admin-entrar');
    entrarBtnLocal.disabled = false;
    entrarBtnLocal.textContent = 'Ingresar';
    if (!user) {
      ADMIN_USER = null;
      PA.detener();
      PI.detener();
      PP.detener();
      PS.detener();
      PCO.detener();
      PCH.detener();
      PU.detener();
      PERM.detener();
      document.getElementById('admin-gate').hidden = false;
      document.getElementById('admin-panel').hidden = true;
      return;
    }
    const perfil = await authObtenerPerfil(user.uid);
    if (!perfil || perfil.rol !== 'admin') {
      // Se autenticó bien pero no es cuenta de equipo -- por ejemplo,
      // alguien probó su login de cliente acá por error.
      err.textContent = 'Tu cuenta no tiene acceso al Portal Privado.';
      err.classList.add('show');
      await authCerrarSesion();
      return;
    }
    if (perfil.activo === false) {
      err.textContent = 'Tu cuenta está desactivada. Pídele a un administrador que la active.';
      err.classList.add('show');
      await authCerrarSesion();
      return;
    }
    ADMIN_USER = { uid: user.uid, email: user.email, nombre: perfil.nombre || user.email, rol: perfil.rol, perfil };
    // Roles y permisos (permisos.js): oculta menú y botones; si un admin
    // desactiva la cuenta o le quita un módulo, se nota sin recargar.
    PERM.iniciar(ADMIN_USER, () => {
      const yo = PERM.yo();
      if (yo && yo.activo === false) { alert('Tu cuenta fue desactivada.'); authCerrarSesion(); return; }
      const actual = document.querySelector('.admin-sidebar-link.active');
      if (actual && !PERM.puedeModulo(actual.dataset.module)) adminIrAModulo('panel-principal');
    });
    adminPerfil.iniciar(); // foto, nombre y cargo arriba a la derecha (admin-perfil.js)
    document.getElementById('admin-gate').hidden = true;
    document.getElementById('admin-panel').hidden = false;
    adminIniciarPanel();
    PA.iniciar(ADMIN_USER); // módulo Proyectos (admin-proyectos.js)
    PP.iniciar(ADMIN_USER); // módulo Propuestas y presupuestos (admin-propuestas.js)
    PS.iniciar(ADMIN_USER); // módulo Dimensionamiento solar (admin-solar.js)
    PCO.iniciar(ADMIN_USER); // módulo Compras: órdenes de compra (admin-compras.js)
    PCH.iniciar(ADMIN_USER); // chat del equipo (admin-chat.js)
    PU.iniciar(); // usuarios, roles y permisos (admin-usuarios.js)
    PI.iniciar(); // tablero del Panel principal (admin-inicio.js)
  });

  // ---- token de GitHub (vive en el módulo Configuración) ----
  const tokenStatus = document.getElementById('admin-token-status');
  const tokenInput = document.getElementById('admin-token-input');
  const tokenGuardar = document.getElementById('admin-token-guardar');

  const refrescarTokenStatus = () => {
    const t = localStorage.getItem('dismelec_gh_token');
    tokenStatus.textContent = t ? 'Token de GitHub configurado ✓' : 'Sin token de GitHub configurado';
  };
  refrescarTokenStatus();
  tokenGuardar.addEventListener('click', () => {
    const v = tokenInput.value.trim();
    if (!v) return;
    localStorage.setItem('dismelec_gh_token', v);
    tokenInput.value = '';
    refrescarTokenStatus();
  });

  document.getElementById('admin-crear-usuario').addEventListener('click', adminCrearUsuario);

  // ---- accesos rápidos del Panel principal -- van al mismo módulo que
  // el botón correspondiente del menú lateral ----
  document.querySelectorAll('.admin-quicklink[data-ir]').forEach((btn) => {
    btn.addEventListener('click', () => adminIrAModulo(btn.dataset.ir));
  });

  // ---- campanita -- mensajes de clientes sin leer (la llena
  // admin-proyectos.js); se abre/cierra al clic y se cierra si se hace
  // clic afuera ----
  const notifBtn = document.getElementById('admin-notif-btn');
  const notifDrop = document.getElementById('admin-notif-drop');
  if (notifBtn && notifDrop) {
    notifBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      notifDrop.hidden = !notifDrop.hidden;
    });
    document.addEventListener('click', () => { notifDrop.hidden = true; });
  }

  adminSetupNav();
});

function _adminIniciales(nombre) {
  const partes = (nombre || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '--';
  return (partes[0][0] + (partes[1] ? partes[1][0] : '')).toUpperCase();
}

// ------------------------------------------------- módulos + pestañas
// Menú lateral ("módulos") y las pestañas de adentro de cada uno -- pedido
// explícito ("quiero que sean módulos laterales... y que tenga pestañas
// cada módulo"). Funciona por simple mostrar/ocultar, sin routing -- no
// hace falta más para 2 módulos.
function adminSetupNav() {
  // Menú compacto: solo íconos; al pasar el mouse (o con Tab) se despliega
  // encima del contenido. La elección queda guardada en este equipo.
  const menu = document.getElementById('admin-menu'), boton = document.getElementById('admin-compactar');
  const compactar = (si) => {
    menu.classList.toggle('mini', si);
    boton.setAttribute('aria-pressed', String(si));
    boton.title = si ? 'Dejar el menú fijo' : 'Compactar menú';
    boton.setAttribute('aria-label', boton.title);
  };
  let guardado = null;
  try { guardado = localStorage.getItem('dismelec-menu'); } catch (e) { /* sin almacenamiento */ }
  compactar(guardado === 'mini');
  boton.addEventListener('click', () => {
    const si = !menu.classList.contains('mini');
    compactar(si);
    boton.blur();
    // Al compactar se cierra ya, aunque el mouse siga encima
    menu.classList.toggle('cerrado', si);
    try { localStorage.setItem('dismelec-menu', si ? 'mini' : 'fijo'); } catch (e) { /* sin almacenamiento */ }
  });
  ['mouseenter', 'mouseleave', 'focusin'].forEach((e) => menu.addEventListener(e, () => menu.classList.remove('cerrado')));
  document.querySelectorAll('.admin-sidebar-link').forEach(link => {
    link.addEventListener('click', () => {
      // Grupo desplegable (Compras): abre/cierra la lista y va al primer submódulo
      if (link.classList.contains('admin-sidebar-grupo')) {
        const abierto = link.getAttribute('aria-expanded') === 'true', activo = link.classList.contains('active');
        if (activo && abierto) { adminGrupoMenu(link, false); return; }
        adminGrupoMenu(link, true);
        if (!activo) { const p = document.querySelector(`#${link.getAttribute('aria-controls')} .admin-sidebar-sublink:not([hidden])`); if (p) { p.click(); return; } }
      }
      adminIrAModulo(link.dataset.module);
    });
  });
  document.querySelectorAll('.admin-sidebar-sublink').forEach(sub => {
    sub.addEventListener('click', () => {
      adminIrAModulo(sub.dataset.sub, sub.dataset.subTab);
    });
  });
  document.querySelectorAll('.admin-sidebar-grupo').forEach((g) => {
    let abierto = false;
    try { abierto = localStorage.getItem(`dismelec-menu-${g.dataset.module}`) === '1'; } catch (e) { /* sin almacenamiento */ }
    adminGrupoMenu(g, abierto);
  });
  document.querySelectorAll('.admin-tab-btn').forEach(tab => {
    tab.addEventListener('click', () => {
      const modulo = tab.closest('.admin-module');
      modulo.querySelectorAll('.admin-tab-btn').forEach(t => t.classList.toggle('active', t === tab));
      modulo.querySelectorAll('.admin-tab-panel').forEach(p => p.hidden = p.id !== tab.dataset.tab);
    });
  });
}

function adminGrupoMenu(link, abrir) {
  link.setAttribute('aria-expanded', abrir ? 'true' : 'false');
  const sub = document.getElementById(link.getAttribute('aria-controls'));
  if (sub) sub.hidden = !abrir;
  try { localStorage.setItem(`dismelec-menu-${link.dataset.module}`, abrir ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
}

// subTab: submódulo dentro del módulo (p. ej. compras > ordenes)
function adminIrAModulo(nombre, subTab) {
  if (typeof PERM !== 'undefined' && PERM.yo() && !PERM.puedeModulo(nombre)) nombre = 'panel-principal';
  // Módulos que viven dentro del grupo de otro (Dimensionamiento solar está en Laboratorio Eléctrico)
  const padre = { solar: 'laboratorio' }[nombre] || nombre;
  document.querySelectorAll('.admin-sidebar-link').forEach(l => l.classList.toggle('active', l.dataset.module === padre));
  const grupo = document.querySelector(`.admin-sidebar-grupo[data-module="${padre}"]`);
  if (grupo && grupo.getAttribute('aria-expanded') !== 'true') adminGrupoMenu(grupo, true);
  const sub = subTab || (nombre === 'compras' && typeof PCO !== 'undefined' ? PCO.tabActual() : nombre === 'laboratorio' && typeof PLAB !== 'undefined' ? PLAB.tabActual() : '');
  document.querySelectorAll('.admin-sidebar-sublink').forEach(l => l.classList.toggle('active', l.dataset.sub === nombre && (l.dataset.subTab || '') === (sub || '')));
  document.querySelectorAll('.admin-module').forEach(m => m.hidden = m.id !== `modulo-${nombre}`);
  // "Publicar cambios" solo tiene sentido en Parametrización -- en el
  // resto de los módulos no hay nada de content.json para publicar.
  const barraPublicar = document.querySelector('.admin-publish-bar');
  if (barraPublicar) barraPublicar.hidden = nombre !== 'parametrizacion';
  if (nombre === 'proyectos-gestion') PA.mostrar();
  if (nombre === 'propuestas') PP.mostrar();
  if (nombre === 'solar') PS.mostrar();
  if (nombre === 'compras') { if (subTab) PCO.irA(subTab); PCO.mostrar(); }
  if (nombre === 'laboratorio') { if (subTab) PLAB.irA(subTab); PLAB.mostrar(); }
  if (nombre === 'usuarios') PU.mostrar();
}

// ---------------------------------------------------------------- panel
let _adminListenersListos = false; // evita duplicar listeners si onAuthStateChanged dispara más de una vez en la misma pestaña (logout + login sin recargar)

async function adminIniciarPanel() {
  // Sin token todavía -- arranca directo en Configuración en vez de
  // Parametrización, para no dejar a alguien editando 10 minutos y
  // recién ahí enterarse de que no puede publicar nada.
  if (!localStorage.getItem('dismelec_gh_token') && PERM.esAdmin()) adminIrAModulo('configuracion');

  try {
    const res = await fetch('assets/data/content.json', { cache: 'no-store' });
    ADMIN_STATE = await res.json();
  } catch (e) {
    ADMIN_STATE = {};
  }
  // Por si algún campo/página todavía no existe en el JSON (sitio viejo o
  // primera vez) -- evita reventar con "Cannot read properties of
  // undefined" al leer/escribir cualquiera de los campos de abajo.
  ['index', 'servicios', 'proyectos', 'nosotros', 'contacto'].forEach((p) => { if (!ADMIN_STATE[p]) ADMIN_STATE[p] = {}; });
  if (!ADMIN_STATE.index.hero) ADMIN_STATE.index.hero = {};
  if (!ADMIN_STATE.servicios.hero) ADMIN_STATE.servicios.hero = {};
  if (!ADMIN_STATE.proyectos.hero) ADMIN_STATE.proyectos.hero = {};
  if (!ADMIN_STATE.nosotros.hero) ADMIN_STATE.nosotros.hero = {};
  if (!ADMIN_STATE.contacto.hero) ADMIN_STATE.contacto.hero = {};
  if (!Array.isArray(ADMIN_STATE.index.cards)) ADMIN_STATE.index.cards = [];
  if (!Array.isArray(ADMIN_STATE.index.stats)) ADMIN_STATE.index.stats = [];
  if (!Array.isArray(ADMIN_STATE.index.proyectosDestacados)) ADMIN_STATE.index.proyectosDestacados = [];
  if (!Array.isArray(ADMIN_STATE.servicios.items)) ADMIN_STATE.servicios.items = [];
  if (!Array.isArray(ADMIN_STATE.proyectos.items)) ADMIN_STATE.proyectos.items = [];
  if (!Array.isArray(ADMIN_STATE.nosotros.valores)) ADMIN_STATE.nosotros.valores = [];
  if (!Array.isArray(ADMIN_STATE.nosotros.timeline)) ADMIN_STATE.nosotros.timeline = [];
  if (!Array.isArray(ADMIN_STATE.nosotros.stats)) ADMIN_STATE.nosotros.stats = [];

  if (!_adminListenersListos) {
    _adminListenersListos = true;
    document.getElementById('admin-publicar').addEventListener('click', adminPublicar);
    document.querySelectorAll('[data-editor-pagina]').forEach((btn) => {
      btn.addEventListener('click', () => adminMostrarPagina(btn.dataset.editorPagina));
    });
    document.getElementById('admin-editor-centrar').addEventListener('click', () => {
      const fotoEl = document.querySelector('#admin-editor-canvas .' + ADMIN_CLASE_FOTO_HERO[ADMIN_EDITOR_PAGINA]);
      if (!fotoEl) return;
      const pos = ADMIN_EDITOR_PAGINA === 'index' ? '50% 30%' : '50% 50%';
      ADMIN_STATE[ADMIN_EDITOR_PAGINA].hero.photoPos = pos;
      fotoEl.style.backgroundPosition = pos;
    });
    document.getElementById('admin-editor-elegir').addEventListener('click', adminElegirProyectos);
    document.getElementById('admin-contacto-whatsapp').addEventListener('input', (ev) => { ADMIN_STATE.contacto.whatsapp = ev.target.value.trim(); });
    document.getElementById('admin-contacto-whatsappmensaje').addEventListener('input', (ev) => { ADMIN_STATE.contacto.whatsappMensaje = ev.target.value; });
  }

  document.getElementById('admin-contacto-whatsapp').value = ADMIN_STATE.contacto.whatsapp || '';
  document.getElementById('admin-contacto-whatsappmensaje').value = ADMIN_STATE.contacto.whatsappMensaje || '';

  adminMostrarPagina(ADMIN_EDITOR_PAGINA);
  adminCargarUsuarios();
}

// ============================================================ EDITOR VISUAL

// Esqueletos con las MISMAS clases de style.css que el sitio real --
// _dmRenderX(datos, root) de site-content.js los llena, así el editor
// nunca se desalinea de cómo se ve publicado.
const ADMIN_ESQUELETOS = {
  index: `
    <section class="hero" style="min-height:340px">
      <div class="hero-photo"></div>
      <div class="hero-tag-corner"></div>
      <div class="container"><div class="hero-inner">
        <h1 data-c="hero.title"></h1>
        <p class="lead" data-c="hero.lead"></p>
      </div></div>
    </section>
    <div class="container" style="margin-top:24px"><div class="feature-strip"></div></div>
    <section class="stats-bar section-tight" style="margin-top:32px">
      <div class="container stats-grid" id="index-stats"></div>
    </section>
    <section class="section"><div class="container">
      <div class="projects-head"><div class="section-head">
        <span class="eyebrow" data-c="proyectosSeccion.eyebrow"></span>
        <h2 data-c="proyectosSeccion.title"></h2>
        <p data-c="proyectosSeccion.desc"></p>
      </div></div>
      <div class="project-grid" id="index-proyectos-destacados"></div>
    </div></section>
    <section class="section-tight"><div class="container">
      <div class="cta-band">
        <div><h3 data-c="cta.title"></h3><p data-c="cta.desc"></p></div>
        <div class="cta-actions"><a href="#" class="btn btn-primary" data-c="cta.ctaText"></a></div>
      </div>
    </div></section>`,
  servicios: `
    <section class="page-hero" style="min-height:260px">
      <div class="page-hero-photo"></div>
      <div class="container">
        <span class="eyebrow" data-c="hero.eyebrow"></span>
        <h1 data-c="hero.title"></h1>
        <p data-c="hero.lead"></p>
      </div>
    </section>
    <section class="section"><div class="container" id="servicios-items"></div></section>
    <section class="section-tight"><div class="container">
      <div class="cta-band">
        <div><h3 data-c="cta.title"></h3><p data-c="cta.desc"></p></div>
        <div class="cta-actions"><a href="#" class="btn btn-primary" data-c="cta.ctaText"></a></div>
      </div>
    </div></section>`,
  proyectos: `
    <section class="page-hero" style="min-height:260px">
      <div class="page-hero-photo"></div>
      <div class="container">
        <span class="eyebrow" data-c="hero.eyebrow"></span>
        <h1 data-c="hero.title"></h1>
        <p data-c="hero.lead"></p>
      </div>
    </section>
    <section class="section"><div class="container">
      <div class="project-grid" id="proyectos-items"></div>
    </div></section>
    <section class="section-tight"><div class="container">
      <div class="cta-band">
        <div><h3 data-c="cta.title"></h3><p data-c="cta.desc"></p></div>
        <div class="cta-actions"><a href="#" class="btn btn-primary" data-c="cta.ctaText"></a></div>
      </div>
    </div></section>`,
  nosotros: `
    <section class="page-hero" style="min-height:260px">
      <div class="page-hero-photo"></div>
      <div class="container">
        <span class="eyebrow" data-c="hero.eyebrow"></span>
        <h1 data-c="hero.title"></h1>
        <p data-c="hero.lead"></p>
      </div>
    </section>
    <section class="section"><div class="container">
      <div class="values-grid" style="grid-template-columns:1fr 1fr">
        <div class="value-card">
          <div class="feature-icon">${dismelecIconSvg('mapa')}</div>
          <h3 data-c="mision.title"></h3><p data-c="mision.desc"></p>
        </div>
        <div class="value-card">
          <div class="feature-icon">${dismelecIconSvg('rayo')}</div>
          <h3 data-c="vision.title"></h3><p data-c="vision.desc"></p>
        </div>
      </div>
    </div></section>
    <section class="section" style="background:var(--bg-soft)">
      <div class="container"><div class="values-grid" id="nosotros-valores"></div></div>
    </section>
    <section class="section"><div class="container"><div class="timeline" id="nosotros-timeline"></div></div></section>
    <section class="stats-bar section-tight"><div class="container stats-grid" id="nosotros-stats"></div></section>
    <section class="section-tight"><div class="container">
      <div class="cta-band">
        <div><h3 data-c="cta.title"></h3><p data-c="cta.desc"></p></div>
        <div class="cta-actions"><a href="#" class="btn btn-primary" data-c="cta.ctaText"></a></div>
      </div>
    </div></section>`,
  contacto: `
    <section class="page-hero" style="min-height:260px">
      <div class="page-hero-photo"></div>
      <div class="container">
        <span class="eyebrow" data-c="hero.eyebrow"></span>
        <h1 data-c="hero.title"></h1>
        <p data-c="hero.lead"></p>
      </div>
    </section>
    <section class="section"><div class="container">
      <div class="contact-card" style="max-width:420px">
        <div class="contact-item">
          <div class="feature-icon">${dismelecIconSvg('rayo')}</div>
          <div><strong>Teléfono / WhatsApp</strong><a href="#" data-c-tel data-c="telefono"></a></div>
        </div>
        <div class="contact-item">
          <div class="feature-icon">${dismelecIconSvg('check')}</div>
          <div><strong>Correo electrónico</strong><a href="#" data-c-correo data-c="correo"></a></div>
        </div>
        <div class="contact-item">
          <div class="feature-icon">${dismelecIconSvg('mapa')}</div>
          <div><strong>Oficina</strong><span data-c="info.oficina"></span></div>
        </div>
        <div class="contact-item">
          <div class="feature-icon">${dismelecIconSvg('reloj')}</div>
          <div><strong>Horario de atención</strong><span data-c="info.horario"></span></div>
        </div>
      </div>
    </div></section>`,
};

const ADMIN_CLASE_FOTO_HERO = {
  index: 'hero-photo',
  servicios: 'page-hero-photo',
  proyectos: 'page-hero-photo',
  nosotros: 'page-hero-photo',
  contacto: 'page-hero-photo',
};

const ADMIN_RENDER_POR_PAGINA = {
  index: _dmRenderIndex, servicios: _dmRenderServicios, proyectos: _dmRenderProyectos,
  nosotros: _dmRenderNosotros, contacto: _dmRenderContacto,
};

const ADMIN_NUEVO_ITEM_POR_TIPO = {
  cards: () => ({ icon: 'rayo', title: 'Nueva tarjeta', desc: '', link: '#' }),
  proyectosDestacados: () => ({ icon: 'rayo', title: 'Nuevo proyecto', sub: '', link: 'proyectos.html' }),
  servicios: () => ({ icon: 'rayo', numero: '0', title: 'Nuevo servicio', desc: '', checks: '', ctaText: 'Cotizar este servicio', anchor: '' }),
  proyectos: () => ({ icon: 'rayo', title: 'Nuevo proyecto', sectorLabel: '', ubicacion: '', filtro: 'todos', anchor: '' }),
  valores: () => ({ icon: 'rayo', title: 'Nuevo valor', desc: '' }),
  timeline: () => ({ numero: '0', title: 'Nuevo paso', desc: '' }),
  stats: () => ({ icon: 'rayo', valor: '', label: '' }),
};
const ADMIN_ETIQUETA_POR_TIPO = {
  cards: 'tarjeta', proyectosDestacados: 'proyecto destacado', servicios: 'servicio',
  proyectos: 'proyecto', valores: 'valor', timeline: 'paso', stats: 'estadística',
};

// Cambiar de página en el editor -- reconstruye el canvas desde cero (esqueleto
// vacío + datos + TODOS los listeners), a diferencia de adminActualizarListasEnCanvas
// (más abajo) que solo repinta las listas tras agregar/quitar/reordenar.
function adminMostrarPagina(pagina) {
  ADMIN_EDITOR_PAGINA = pagina;
  document.querySelectorAll('[data-editor-pagina]').forEach((b) => b.classList.toggle('active', b.dataset.editorPagina === pagina));
  document.getElementById('admin-editor-campos-extra').hidden = pagina !== 'contacto';
  document.getElementById('admin-editor-elegir').hidden = !['index', 'proyectos'].includes(pagina);

  const canvas = document.getElementById('admin-editor-canvas');
  canvas.innerHTML = ADMIN_ESQUELETOS[pagina];
  adminRenderContenido(pagina);
  adminActivarEdicionListas(canvas, pagina);

  // Elementos FIJOS (título, lead, CTA, etc.) y la foto de portada -- se
  // cablean una sola vez por cambio de página, porque estos nodos NO se
  // recrean cuando se agrega/quita un elemento de una lista (a diferencia
  // de los nodos de listas, que sí, y por eso se recablean en
  // adminActivarEdicionListas cada vez que hace falta).
  // Captura (true) -- NO en burbuja. Varios handlers de adentro (clic en
  // una foto, en un texto editable) hacen stopPropagation() para no
  // disparar otras cosas; si este bloqueo del link escuchara en burbuja,
  // ese stopPropagation lo dejaba sin correr nunca y el <a> navegaba
  // igual (bug real: "doy clic en la imagen... rápidamente me lleva a la
  // página web"). En captura corre ANTES de llegar al elemento donde se
  // hizo clic, así que ningún stopPropagation posterior lo puede frenar.
  canvas.addEventListener('click', (ev) => {
    const a = ev.target.closest('a');
    if (a) ev.preventDefault();
  }, true);
  canvas.querySelectorAll('[data-c]').forEach((el) => {
    adminHabilitarTextoEditable(el, () => `${pagina}.${el.dataset.c}`, () => adminPostGuardarTexto(el));
  });
  const tagEl = canvas.querySelector('.hero-tag-corner');
  if (tagEl) adminHabilitarEdicionMultilinea(tagEl, pagina);

  const fotoEl = canvas.querySelector('.' + ADMIN_CLASE_FOTO_HERO[pagina]);
  if (fotoEl) adminHabilitarFotoHeroInteractiva(fotoEl, pagina);
}

function adminRenderContenido(pagina) {
  const canvas = document.getElementById('admin-editor-canvas');
  ADMIN_RENDER_POR_PAGINA[pagina](ADMIN_STATE, canvas);
}

// Tras agregar/quitar/reordenar un elemento de lista, o cambiarle la
// foto/ícono -- vuelve a pintar (recrea los nodos de esa lista) y
// re-cablea SOLO los nodos de listas (los fijos ya están cableados y no
// se tocaron).
function adminActualizarListasEnCanvas() {
  const pagina = ADMIN_EDITOR_PAGINA;
  adminRenderContenido(pagina);
  const canvas = document.getElementById('admin-editor-canvas');
  adminActivarEdicionListas(canvas, pagina);
}

function adminActivarEdicionListas(canvas, pagina) {
  canvas.querySelectorAll('[data-c-item]').forEach((el) => {
    const itemEl = el.closest('[data-item-idx]');
    const listaEl = el.closest('[data-lista]');
    if (!itemEl || !listaEl) return;
    const ruta = `${listaEl.dataset.lista}.${itemEl.dataset.itemIdx}.${el.dataset.cItem}`;
    adminHabilitarTextoEditable(el, () => ruta, () => {});
  });
  canvas.querySelectorAll('[data-foto-item]').forEach((el) => adminHabilitarCambioFotoItem(el, true));
  canvas.querySelectorAll('[data-foto-item-icono]').forEach((el) => adminHabilitarCambioFotoItem(el, false));
  canvas.querySelectorAll('[data-lista]').forEach((el) => {
    adminHabilitarMenuLista(el, pagina);
    adminHabilitarDragReordenar(el);
  });
  canvas.querySelectorAll('[data-checks-lista]').forEach((el) => adminHabilitarEdicionChecks(el));
}

// ------------------------------------------- arrastrar para reordenar
// Pedido explícito ("¿hay forma de que yo pueda mover las tarjetas... y
// que se vea el cambio en la página?"). Arrastre nativo del navegador
// (draggable="true" en la raíz de cada elemento -- ver site-content.js);
// una franja azul marca ANTES/DESPUÉS de qué elemento va a quedar al
// soltar. "horizontal" (tarjetas/proyectos/valores/stats, en fila o
// grilla) parte el elemento por la mitad ancho; "vertical" (servicios,
// línea de tiempo, apilados) lo parte por la mitad alto.
const ADMIN_ORIENTACION_LISTA = {
  cards: 'horizontal', proyectosDestacados: 'horizontal', proyectos: 'horizontal',
  valores: 'horizontal', stats: 'horizontal',
  servicios: 'vertical', timeline: 'vertical',
};

function adminHabilitarDragReordenar(listaEl) {
  let idxArrastrado = null;

  const limpiarMarcas = () => {
    listaEl.querySelectorAll('.admin-drop-antes,.admin-drop-despues').forEach((el) => el.classList.remove('admin-drop-antes', 'admin-drop-despues'));
  };

  listaEl.addEventListener('dragstart', (ev) => {
    // Si se estaba escribiendo texto (contentEditable activo) el arrastre
    // es para seleccionar/mover texto, no para reordenar la tarjeta.
    if (ev.target.closest('.editando')) { ev.preventDefault(); return; }
    const itemEl = ev.target.closest('[data-item-idx]');
    if (!itemEl || !listaEl.contains(itemEl)) return;
    idxArrastrado = Number(itemEl.dataset.itemIdx);
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', String(idxArrastrado)); // Firefox exige algún dato para permitir el drop
    itemEl.classList.add('admin-arrastrando-item');
  });
  listaEl.addEventListener('dragend', () => {
    listaEl.querySelectorAll('.admin-arrastrando-item').forEach((el) => el.classList.remove('admin-arrastrando-item'));
    limpiarMarcas();
    idxArrastrado = null;
  });
  listaEl.addEventListener('dragover', (ev) => {
    if (idxArrastrado === null) return;
    const itemEl = ev.target.closest('[data-item-idx]');
    if (!itemEl || !listaEl.contains(itemEl)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    const rect = itemEl.getBoundingClientRect();
    const vertical = ADMIN_ORIENTACION_LISTA[listaEl.dataset.listaTipo] === 'vertical';
    const antes = vertical ? (ev.clientY - rect.top) < rect.height / 2 : (ev.clientX - rect.left) < rect.width / 2;
    limpiarMarcas();
    itemEl.classList.add(antes ? 'admin-drop-antes' : 'admin-drop-despues');
  });
  listaEl.addEventListener('drop', (ev) => {
    if (idxArrastrado === null) return;
    const itemEl = ev.target.closest('[data-item-idx]');
    if (!itemEl || !listaEl.contains(itemEl)) return;
    ev.preventDefault();
    const destino = Number(itemEl.dataset.itemIdx);
    const antes = itemEl.classList.contains('admin-drop-antes');
    limpiarMarcas();
    if (destino === idxArrastrado) return;

    const arr = _adminRuta(ADMIN_STATE, listaEl.dataset.lista);
    const [item] = arr.splice(idxArrastrado, 1);
    let nuevoIdx = destino > idxArrastrado ? destino - 1 : destino; // el splice de arriba corrió los índices posteriores un lugar
    if (!antes) nuevoIdx += 1;
    arr.splice(Math.max(0, Math.min(arr.length, nuevoIdx)), 0, item);
    adminActualizarListasEnCanvas();
  });
}

// ---------------------------------------------------- texto editable in-place
// Clic sobre cualquier letra -- pedido explícito ("si doy clic sobre
// letras pueda cambiar el texto"). contentEditable nativo del navegador;
// Enter/Escape confirman y sueltan el foco en vez de insertar un salto de
// línea real (los campos del JSON son de una sola línea -- ver hero.tag
// más abajo para el único caso que sí admite varias).
// "escritor", si se pasa, reemplaza el guardado por defecto
// (_adminSetRuta con la ruta de rutaFn()) -- lo usan los checks de
// servicios, que no son un campo simple sino una línea dentro de un
// string "a\nb\nc" (ver adminHabilitarEdicionChecks).
function adminHabilitarTextoEditable(el, rutaFn, alGuardar, escritor) {
  el.classList.add('admin-editable');
  el.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (el.isContentEditable) return;
    el.contentEditable = 'true';
    el.classList.add('editando');
    el.focus();
    _adminSeleccionarTodo(el);

    const soltar = () => {
      el.contentEditable = 'false';
      el.classList.remove('editando');
      const texto = el.textContent.trim();
      if (escritor) escritor(texto);
      else _adminSetRuta(ADMIN_STATE, rutaFn(), texto);
      el.removeEventListener('blur', soltar);
      el.removeEventListener('keydown', teclaAbajo);
      alGuardar();
    };
    const teclaAbajo = (kev) => {
      if (kev.key === 'Enter' || kev.key === 'Escape') { kev.preventDefault(); el.blur(); }
    };
    el.addEventListener('blur', soltar);
    el.addEventListener('keydown', teclaAbajo);
  });
}

function _adminSeleccionarTodo(el) {
  const seleccion = window.getSelection();
  const rango = document.createRange();
  rango.selectNodeContents(el);
  seleccion.removeAllRanges();
  seleccion.addRange(rango);
}

// El "tag" de la esquina de la portada (Inicio) es el único campo con
// varias líneas de verdad (se separan con <br> al pintarlo -- ver
// _dmRenderIndex en site-content.js), así que necesita su propio manejo
// en vez del genérico de arriba (que trata todo como una sola línea).
function adminHabilitarEdicionMultilinea(el, pagina) {
  el.classList.add('admin-editable');
  el.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (el.isContentEditable) return;
    el.contentEditable = 'true';
    el.classList.add('editando');
    el.focus();
    _adminSeleccionarTodo(el);
    const soltar = () => {
      el.contentEditable = 'false';
      el.classList.remove('editando');
      const texto = el.innerText.replace(/\n{3,}/g, '\n\n').trim();
      ADMIN_STATE[pagina].hero.tag = texto;
      el.innerHTML = texto.split('\n').map((l) => _dmEsc(l)).join('<br>');
      el.removeEventListener('blur', soltar);
    };
    el.addEventListener('blur', soltar, { once: true });
  });
}

// Teléfono/correo de Contacto también arman un href (tel:/mailto:) además
// del texto visible -- tras guardar el texto hay que recalcular ese href.
function adminPostGuardarTexto(el) {
  if (el.hasAttribute('data-c-tel')) {
    const href = 'tel:' + (ADMIN_STATE.contacto.telefono || '').replace(/[^\d+]/g, '');
    document.querySelectorAll('#admin-editor-canvas [data-c-tel], #admin-editor-canvas [data-c-tel-href]').forEach((a) => { a.href = href; });
  }
  if (el.hasAttribute('data-c-correo')) {
    document.querySelectorAll('#admin-editor-canvas [data-c-correo]').forEach((a) => { a.href = 'mailto:' + (ADMIN_STATE.contacto.correo || ''); });
  }
}

// ------------------------------------------------------- foto de portada
// Arrastrar reposiciona (pedido explícito: "poder mover las imágenes para
// acomodarlas bien en su rango de visión"); un clic SIN arrastre (menos de
// 4px de movimiento) abre el selector de archivo para cambiar la foto --
// mismo elemento, dos gestos distintos.
function adminHabilitarFotoHeroInteractiva(fotoEl, pagina) {
  fotoEl.classList.add('admin-foto-arrastrable');
  fotoEl.title = 'Arrastrá para reposicionar -- clic para cambiar la foto';
  let activo = false;
  let movido = false;
  let posOrigen = { x: 50, y: 30 };
  let puntoOrigen = { x: 0, y: 0 };

  fotoEl.addEventListener('pointerdown', (ev) => {
    // Solo el botón izquierdo -- un clic derecho SIN este chequeo también
    // contaba como "clic sin arrastre" y abría el selector de archivo de
    // golpe (bug real: "clic derecho en un ícono me saca", el selector
    // nativo de Windows tapa toda la página).
    if (ev.button !== 0) return;
    ev.preventDefault();
    activo = true;
    movido = false;
    const [xA, yA] = ((ADMIN_STATE[pagina].hero.photoPos) || '50% 30%').replace(/%/g, '').trim().split(/\s+/).map(Number);
    posOrigen = { x: isNaN(xA) ? 50 : xA, y: isNaN(yA) ? 30 : yA };
    puntoOrigen = { x: ev.clientX, y: ev.clientY };
    fotoEl.setPointerCapture(ev.pointerId);
    fotoEl.classList.add('arrastrando');
  });
  fotoEl.addEventListener('pointermove', (ev) => {
    if (!activo) return;
    const dxPx = ev.clientX - puntoOrigen.x;
    const dyPx = ev.clientY - puntoOrigen.y;
    if (!movido && Math.hypot(dxPx, dyPx) > 4) movido = true;
    if (!movido) return;
    const rect = fotoEl.getBoundingClientRect();
    const dx = (dxPx / rect.width) * 100;
    const dy = (dyPx / rect.height) * 100;
    const x = Math.max(0, Math.min(100, posOrigen.x - dx));
    const y = Math.max(0, Math.min(100, posOrigen.y - dy));
    const pos = `${x.toFixed(0)}% ${y.toFixed(0)}%`;
    ADMIN_STATE[pagina].hero.photoPos = pos;
    fotoEl.style.backgroundPosition = pos;
  });
  const soltar = () => {
    const fueClick = activo && !movido;
    activo = false;
    fotoEl.classList.remove('arrastrando');
    if (fueClick) {
      adminAbrirInputArchivo((dataUrl, file) => {
        ADMIN_STATE[pagina].hero._nuevaFoto = { file, dataUrl };
        fotoEl.style.backgroundImage = `url('${dataUrl}')`;
      });
    }
  };
  fotoEl.addEventListener('pointerup', soltar);
  fotoEl.addEventListener('pointercancel', () => { activo = false; fotoEl.classList.remove('arrastrando'); });
}

function adminAbrirInputArchivo(cb) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => cb(reader.result, file);
    reader.readAsDataURL(file);
  });
  input.click();
}

// ------------------------------------------------- foto/ícono de un ítem de lista
// Clic sobre el espacio de la foto -- pedido explícito ("clic sobre los
// espacios de imágenes pueda cambiar la imagen"). Abre un menú chico con
// "Subir foto" (si el tipo la admite) y la lista de íconos disponibles.
// Si YA hay una foto subida, además se puede ARRASTRAR para acomodar el
// encuadre -- pedido explícito ("las fotos de proyectos no las puedo
// acomodar"), mismo gesto que ya existía para la foto de portada (clic
// sin mover = cambiarla, arrastrar = reposicionarla).
function adminHabilitarCambioFotoItem(el, permiteFoto) {
  el.classList.add('admin-foto-editable');
  const imgEl = permiteFoto ? el.querySelector('img') : null;
  if (imgEl) {
    el.title = 'Arrastrá para acomodar la foto -- clic para cambiarla';
    adminHabilitarArrastreImgItem(el, imgEl);
  } else {
    el.title = permiteFoto ? 'Clic para subir una foto o elegir un ícono' : 'Clic para cambiar el ícono';
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      adminAbrirSelectorFoto(el, permiteFoto);
    });
  }
}

function adminHabilitarArrastreImgItem(el, imgEl) {
  let activo = false;
  let movido = false;
  let posOrigen = { x: 50, y: 50 };
  let puntoOrigen = { x: 0, y: 0 };

  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    activo = true;
    movido = false;
    const ruta = _adminRutaItem(el);
    const item = ruta ? _adminRuta(ADMIN_STATE, ruta) : null;
    const [xA, yA] = ((item && item.photoPos) || '50% 50%').replace(/%/g, '').trim().split(/\s+/).map(Number);
    posOrigen = { x: isNaN(xA) ? 50 : xA, y: isNaN(yA) ? 50 : yA };
    puntoOrigen = { x: ev.clientX, y: ev.clientY };
    el.setPointerCapture(ev.pointerId);
    el.classList.add('arrastrando');
  });
  el.addEventListener('pointermove', (ev) => {
    if (!activo) return;
    const dxPx = ev.clientX - puntoOrigen.x;
    const dyPx = ev.clientY - puntoOrigen.y;
    if (!movido && Math.hypot(dxPx, dyPx) > 4) movido = true;
    if (!movido) return;
    const rect = el.getBoundingClientRect();
    const dx = (dxPx / rect.width) * 100;
    const dy = (dyPx / rect.height) * 100;
    const x = Math.max(0, Math.min(100, posOrigen.x - dx));
    const y = Math.max(0, Math.min(100, posOrigen.y - dy));
    const pos = `${x.toFixed(0)}% ${y.toFixed(0)}%`;
    const ruta = _adminRutaItem(el);
    const item = ruta ? _adminRuta(ADMIN_STATE, ruta) : null;
    if (item) item.photoPos = pos;
    imgEl.style.objectPosition = pos;
  });
  const soltar = (ev) => {
    const fueClick = activo && !movido;
    activo = false;
    el.classList.remove('arrastrando');
    if (fueClick) {
      ev.stopPropagation();
      adminAbrirSelectorFoto(el, true);
    }
  };
  el.addEventListener('pointerup', soltar);
  el.addEventListener('pointercancel', () => { activo = false; el.classList.remove('arrastrando'); });
}

function _adminRutaItem(el) {
  const itemEl = el.closest('[data-item-idx]');
  const listaEl = el.closest('[data-lista]');
  if (!itemEl || !listaEl) return null;
  return `${listaEl.dataset.lista}.${itemEl.dataset.itemIdx}`;
}

function adminAbrirSelectorFoto(el, permiteFoto) {
  adminCerrarFlotantes();
  const ruta = _adminRutaItem(el);
  const item = ruta ? _adminRuta(ADMIN_STATE, ruta) : null;
  if (!item) return;

  const pop = document.createElement('div');
  pop.className = 'admin-popover-foto';
  const tieneFoto = !!(item.photo || item._nuevaFoto);
  const iconos = Object.entries(window.DISMELEC_ICONS).map(([id, info]) => `
    <button type="button" class="admin-popover-icono" data-icono="${id}" title="${_dmEsc(info.label)}">${dismelecIconSvg(id)}</button>`).join('');
  pop.innerHTML = `
    ${permiteFoto ? '<label class="btn btn-outline-dark btn-sm admin-popover-subir">Subir foto<input type="file" accept="image/*" hidden></label>' : ''}
    ${permiteFoto && tieneFoto ? '<button type="button" class="btn btn-outline-dark btn-sm" data-centrar-foto-item>Centrar foto</button>' : ''}
    ${permiteFoto && tieneFoto ? '<button type="button" class="btn btn-outline-dark btn-sm" data-quitar-foto>Quitar foto (usar ícono)</button>' : ''}
    <div class="hint" style="margin:8px 0 4px">O elegí un ícono:</div>
    <div class="admin-popover-iconos">${iconos}</div>`;
  document.body.appendChild(pop);
  _adminPosicionarFlotante(pop, el);

  if (permiteFoto) {
    pop.querySelector('input[type=file]').addEventListener('change', (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        item._nuevaFoto = { file, dataUrl: reader.result };
        adminCerrarFlotantes();
        adminActualizarListasEnCanvas();
      };
      reader.readAsDataURL(file);
    });
    const quitarBtn = pop.querySelector('[data-quitar-foto]');
    if (quitarBtn) quitarBtn.addEventListener('click', () => {
      delete item.photo; delete item._nuevaFoto;
      adminCerrarFlotantes();
      adminActualizarListasEnCanvas();
    });
    const centrarBtn = pop.querySelector('[data-centrar-foto-item]');
    if (centrarBtn) centrarBtn.addEventListener('click', () => {
      item.photoPos = '50% 50%';
      adminCerrarFlotantes();
      adminActualizarListasEnCanvas();
    });
  }
  pop.querySelectorAll('[data-icono]').forEach((btn) => {
    btn.addEventListener('click', () => {
      item.icon = btn.dataset.icono;
      delete item.photo; delete item._nuevaFoto;
      adminCerrarFlotantes();
      adminActualizarListasEnCanvas();
    });
  });
  setTimeout(() => document.addEventListener('click', adminCerrarFlotantes, { once: true }), 0);
}

function _adminPosicionarFlotante(flotante, elAncla) {
  const rect = elAncla.getBoundingClientRect();
  const top = window.scrollY + rect.bottom + 6;
  let left = window.scrollX + rect.left;
  document.body.appendChild(flotante); // asegura medidas correctas antes de leer su ancho
  const anchoFlotante = flotante.offsetWidth;
  if (left + anchoFlotante > window.scrollX + document.documentElement.clientWidth - 10) {
    left = window.scrollX + document.documentElement.clientWidth - anchoFlotante - 10;
  }
  flotante.style.top = `${top}px`;
  flotante.style.left = `${Math.max(10, left)}px`;
}

function adminCerrarFlotantes() {
  document.querySelectorAll('.admin-popover-foto, .admin-menu-contextual').forEach((n) => n.remove());
}

// -------------------------------------------------- checks de un servicio
// Pedido explícito ("en servicios no puedo cambiar los checks que hay
// debajo del texto"). El campo `checks` del JSON sigue siendo UN string
// con las líneas separadas por "\n" (no un arreglo -- así no hace falta
// migrar los servicios ya cargados); acá se lee/escribe ese string
// partiéndolo y uniéndolo con \n cada vez, tratando cada <li> como si
// fuera un elemento de lista aparte (clic para editar el texto, clic
// derecho para agregar/subir/bajar/eliminar una línea).
function _adminItemDeChecks(ulEl) {
  const itemEl = ulEl.closest('[data-item-idx]');
  const listaEl = ulEl.closest('[data-lista]');
  if (!itemEl || !listaEl) return null;
  return _adminRuta(ADMIN_STATE, `${listaEl.dataset.lista}.${itemEl.dataset.itemIdx}`);
}
function _adminLineasChecks(item) {
  return (item.checks || '').split('\n').filter(Boolean);
}

function adminHabilitarEdicionChecks(ulEl) {
  ulEl.querySelectorAll('[data-check-texto]').forEach((span) => {
    adminHabilitarTextoEditable(span, () => null, () => {}, (texto) => {
      const item = _adminItemDeChecks(ulEl);
      const liEl = span.closest('[data-check-idx]');
      if (!item || !liEl) return;
      const lineas = _adminLineasChecks(item);
      lineas[Number(liEl.dataset.checkIdx)] = texto;
      item.checks = lineas.join('\n');
    });
  });

  ulEl.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const item = _adminItemDeChecks(ulEl);
    if (!item) return;
    const liEl = ev.target.closest('[data-check-idx]');
    const agregar = { texto: '+ Agregar check', accion: () => {
      const lineas = _adminLineasChecks(item);
      lineas.push('Nuevo ítem');
      item.checks = lineas.join('\n');
      adminActualizarListasEnCanvas();
    } };
    if (!liEl || !ulEl.contains(liEl)) { _adminCrearMenu(ev, [agregar]); return; }
    const idx = Number(liEl.dataset.checkIdx);
    const total = _adminLineasChecks(item).length;
    _adminCrearMenu(ev, [
      agregar,
      { texto: '↑ Subir', deshabilitado: idx === 0, accion: () => {
        const lineas = _adminLineasChecks(item);
        [lineas[idx - 1], lineas[idx]] = [lineas[idx], lineas[idx - 1]];
        item.checks = lineas.join('\n');
        adminActualizarListasEnCanvas();
      } },
      { texto: '↓ Bajar', deshabilitado: idx === total - 1, accion: () => {
        const lineas = _adminLineasChecks(item);
        [lineas[idx + 1], lineas[idx]] = [lineas[idx], lineas[idx + 1]];
        item.checks = lineas.join('\n');
        adminActualizarListasEnCanvas();
      } },
      { texto: '🗑 Eliminar', clase: 'danger', accion: () => {
        const lineas = _adminLineasChecks(item);
        lineas.splice(idx, 1);
        item.checks = lineas.join('\n');
        adminActualizarListasEnCanvas();
      } },
    ]);
  });
}

// ----------------------------------------------------- listas: clic derecho
// Clic derecho sobre el contenedor de una lista (tarjetas, proyectos,
// servicios, valores, línea de tiempo, estadísticas) agrega un elemento
// nuevo -- pedido explícito ("clic derecho agregar nueva tarjetas"). Clic
// derecho sobre un elemento puntual, además, deja subirlo/bajarlo/
// eliminarlo.
function adminHabilitarMenuLista(listaEl, pagina) {
  listaEl.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const itemEl = ev.target.closest('[data-item-idx]');
    if (itemEl && listaEl.contains(itemEl)) adminMenuContextualItem(ev, listaEl, itemEl, pagina);
    else adminMenuContextualLista(ev, listaEl, pagina);
  });
}

function adminMenuContextualLista(ev, listaEl, pagina) {
  const tipo = listaEl.dataset.listaTipo;
  const ruta = listaEl.dataset.lista;
  const etiqueta = ADMIN_ETIQUETA_POR_TIPO[tipo] || 'elemento';
  _adminCrearMenu(ev, [
    { texto: `+ Agregar ${etiqueta}`, accion: () => {
      _adminRuta(ADMIN_STATE, ruta).push(ADMIN_NUEVO_ITEM_POR_TIPO[tipo]());
      adminActualizarListasEnCanvas();
    } },
    ...(/^proyectos/.test(tipo) ? [{ texto: 'Elegir proyectos creados', accion: adminElegirProyectos }] : []),
  ]);
}

function adminMenuContextualItem(ev, listaEl, itemEl, pagina) {
  const tipo = listaEl.dataset.listaTipo;
  const ruta = listaEl.dataset.lista;
  const arr = _adminRuta(ADMIN_STATE, ruta);
  const idx = Number(itemEl.dataset.itemIdx);
  const etiqueta = ADMIN_ETIQUETA_POR_TIPO[tipo] || 'elemento';
  _adminCrearMenu(ev, [
    { texto: `+ Agregar ${etiqueta}`, accion: () => { arr.push(ADMIN_NUEVO_ITEM_POR_TIPO[tipo]()); adminActualizarListasEnCanvas(); } },
    { texto: '↑ Subir', deshabilitado: idx === 0, accion: () => { [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]]; adminActualizarListasEnCanvas(); } },
    { texto: '↓ Bajar', deshabilitado: idx === arr.length - 1, accion: () => { [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]]; adminActualizarListasEnCanvas(); } },
    { texto: '🗑 Eliminar', clase: 'danger', accion: () => {
      if (!confirm(`¿Eliminar este ${etiqueta}?`)) return;
      arr.splice(idx, 1);
      adminActualizarListasEnCanvas();
    } },
  ]);
}

function _adminCrearMenu(ev, opciones) {
  adminCerrarFlotantes();
  const menu = document.createElement('div');
  menu.className = 'admin-menu-contextual';
  menu.innerHTML = opciones.map((o, i) => `<button type="button" class="${o.clase || ''}" data-i="${i}" ${o.deshabilitado ? 'disabled' : ''}>${o.texto}</button>`).join('');
  document.body.appendChild(menu);
  menu.style.top = `${window.scrollY + ev.clientY}px`;
  menu.style.left = `${window.scrollX + ev.clientX}px`;
  menu.querySelectorAll('button').forEach((btn, i) => {
    if (opciones[i].deshabilitado) return;
    btn.addEventListener('click', () => { adminCerrarFlotantes(); opciones[i].accion(); });
  });
  setTimeout(() => document.addEventListener('click', adminCerrarFlotantes, { once: true }), 0);
  return menu;
}

// ------------------------------------------- elegir proyectos ya creados
// Llena "Proyectos destacados" (Inicio) o la página Proyectos con proyectos
// que ya existen: los de la página Proyectos y los del módulo Proyectos del
// panel. Lo elegido se COPIA al contenido del sitio (nombre, sector, lugar y
// una foto): el sitio es público y no lee la base de datos de los clientes.
// Nada sale a internet hasta pulsar "Publicar cambios".
const ADMIN_SECTORES = { industrial: 'Sector industrial', infraestructura: 'Sector infraestructura', comercial: 'Sector comercial', institucional: 'Sector institucional' };

function adminElegirProyectos() {
  const enInicio = ADMIN_EDITOR_PAGINA === 'index';
  const actuales = enInicio ? ADMIN_STATE.index.proyectosDestacados : ADMIN_STATE.proyectos.items;
  const web = ADMIN_STATE.proyectos.items, usados = new Set(), filas = [];
  const enlace = (ancla) => `proyectos.html#${encodeURIComponent(ancla)}`;
  const buscar = (f) => { const x = actuales.find((i) => !usados.has(i) && f(i)); if (x) usados.add(x); return x; };
  const lugar = (p) => (p.datos || {}).municipio || '';

  PA.proyectos().forEach((p) => {
    const ya = buscar((i) => i.origen === p.id);
    filas.push({ g: 1, p, ya, titulo: p.nombre, sub: lugar(p), foto: ya && _dmFotoDe(ya) });
  });
  if (enInicio) web.forEach((w) => {
    if (!w.title || (w.origen && filas.some((f) => f.p && f.p.id === w.origen))) return;
    const ya = buscar((i) => i.link && w.anchor && (i.link === enlace(w.anchor) || i.link === `proyectos.html#${w.anchor}`));
    filas.push({ g: 2, w, ya, titulo: w.title, sub: [w.sectorLabel, w.ubicacion].filter(Boolean).join(' · '), foto: _dmFotoDe(w) });
  });
  actuales.filter((i) => !usados.has(i)).forEach((i) => filas.push({ g: 0, ya: i, titulo: i.title || '(sin título)', sub: i.sub || [i.sectorLabel, i.ubicacion].filter(Boolean).join(' · '), foto: _dmFotoDe(i) }));

  const dlg = document.createElement('dialog');
  dlg.className = 'admin-elegir';
  const grupo = (g, t, vacio) => { const l = filas.filter((f) => f.g === g); return l.length || vacio ? `<h3>${t}</h3>${l.map((f) => `<div class="admin-elegir-i" data-fila="${filas.indexOf(f)}"><label><input type="checkbox"${f.ya ? ' checked' : ''}>${f.foto ? `<img src="${_dmEsc(f.foto)}" alt="">` : '<i></i>'}<span><strong>${_dmEsc(f.titulo)}</strong><small>${_dmEsc(f.sub)}</small></span></label></div>`).join('') || `<p class="sub">${vacio}</p>`}` : ''; };
  dlg.innerHTML = `<form method="dialog"><header><h2>${enInicio ? 'Proyectos destacados de Inicio' : 'Proyectos de la página'}</h2><p>Marca los que quieres mostrar y desmarca los que quieras quitar.</p></header>
    <div class="admin-elegir-l">${grupo(1, 'Creados en el módulo Proyectos', 'Todavía no hay proyectos creados en el panel.')}${grupo(2, 'De la página Proyectos del sitio')}${grupo(0, 'Otras tarjetas que ya están aquí')}</div>
    <footer><p>Lo que marques será público: revisa el nombre y la foto. Sale al sitio cuando pulses «Publicar cambios».</p><button class="btn btn-outline-dark btn-sm" value="no">Cancelar</button><button type="button" class="btn btn-primary btn-sm" data-aplicar>Aplicar</button></footer></form>`;
  document.body.appendChild(dlg);

  // Proyecto del panel recién marcado: nombre público, lugar, sector y foto
  async function opciones(f, caja) {
    if (f.ya || f.o) return;
    f.o = { titulo: f.titulo, lugar: f.sub, sector: 'industrial', foto: null };
    const o = document.createElement('div');
    o.className = 'admin-elegir-o';
    o.innerHTML = `<label>Nombre que verá el público<input type="text" data-o="titulo" maxlength="120" value="${_dmEsc(f.o.titulo)}"></label><label>Lugar<input type="text" data-o="lugar" maxlength="80" value="${_dmEsc(f.o.lugar)}"></label><label>Sector<select data-o="sector">${Object.entries(ADMIN_SECTORES).map(([k, t]) => `<option value="${k}">${t.replace('Sector ', '')}</option>`).join('')}</select></label><div class="admin-elegir-f">Buscando fotos...</div>`;
    caja.appendChild(o);
    o.addEventListener('input', (ev) => { if (ev.target.dataset.o) f.o[ev.target.dataset.o] = ev.target.value.trim(); });
    const z = o.querySelector('.admin-elegir-f');
    try {
      const s = await PY.ref(f.p.id).collection('avances').orderBy('fecha', 'desc').get();
      const fotos = s.docs.flatMap((d) => d.data().fotos || []).slice(0, 24);
      z.innerHTML = fotos.length ? `<button type="button" data-foto="" aria-pressed="true">Sin foto</button>${fotos.map((x) => `<button type="button" data-foto="${_dmEsc(x.id)}" aria-pressed="false" title="${_dmEsc(x.pie || '')}"><img src="${PY.fotoSegura(x.mini)}" alt="${_dmEsc(x.pie || 'Foto del avance')}"></button>`).join('')}` : 'Este proyecto no tiene fotos de avance. Después puedes subir una haciendo clic sobre la tarjeta.';
      z.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-foto]');
        if (!b) return;
        z.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
        f.o.foto = b.dataset.foto || null;
      });
    } catch (e) { z.textContent = 'No se pudieron cargar las fotos.'; }
  }
  dlg.addEventListener('change', (ev) => {
    const caja = ev.target.closest('[data-fila]');
    if (!caja || ev.target.type !== 'checkbox') return;
    const f = filas[caja.dataset.fila];
    if (f.p && ev.target.checked) opciones(f, caja);
    const o = caja.querySelector('.admin-elegir-o');
    if (o) o.hidden = !ev.target.checked, o.style.display = ev.target.checked ? '' : 'none';
  });

  dlg.querySelector('[data-aplicar]').addEventListener('click', async (ev) => {
    ev.target.disabled = true;
    ev.target.textContent = 'Aplicando...';
    const marcada = (f) => dlg.querySelector(`[data-fila="${filas.indexOf(f)}"] input[type=checkbox]`).checked;
    try {
      const nuevos = [];
      for (const f of filas.filter((x) => marcada(x) && !x.ya)) {
        if (f.p) {
          const t = f.o.titulo || f.titulo, sector = ADMIN_SECTORES[f.o.sector];
          const item = { icon: 'subestaciones', title: t, origen: f.p.id };
          const enWeb = web.find((w) => w.origen === f.p.id);
          if (enInicio) Object.assign(item, { sub: [sector, f.o.lugar].filter(Boolean).join(' · '), link: enWeb ? enlace(enWeb.anchor) : 'proyectos.html' });
          else Object.assign(item, { sectorLabel: sector, ubicacion: f.o.lugar, filtro: f.o.sector, anchor: PY.archivo(`${t}-${f.p.id.slice(0, 4)}`).toLowerCase() });
          if (f.o.foto) {
            const s = await PY.ref(f.p.id).collection('fotos').doc(f.o.foto).get(), data = PY.fotoSegura((s.data() || {}).data);
            if (!data) throw new Error(`No se pudo cargar la foto de ${t}.`);
            item._nuevaFoto = { file: { name: 'foto.jpg' }, dataUrl: data };
          }
          nuevos.push(item);
        } else nuevos.push(f);
      }
      // a partir de aquí nada falla: se aplica todo o nada
      const quitar = new Set(filas.filter((x) => x.ya && !marcada(x)).map((x) => x.ya));
      const deWeb = (w) => {
        if (!w.anchor) w.anchor = PY.archivo(`${w.title}-${Math.random().toString(36).slice(2, 6)}`).toLowerCase();
        return { icon: w.icon || 'rayo', title: w.title, sub: [w.sectorLabel, w.ubicacion].filter(Boolean).join(' · '), link: enlace(w.anchor), deWeb: true,
          ...(w.photo ? { photo: w.photo } : {}), ...(w.photoPos ? { photoPos: w.photoPos } : {}), ...(w._nuevaFoto ? { _nuevaFoto: w._nuevaFoto } : {}) };
      };
      // tarjeta de ejemplo enlazada a un proyecto real: toma sus datos
      const porYa = new Map(filas.filter((x) => x.w && x.ya && !x.ya.deWeb).map((x) => [x.ya, x.w]));
      const final = actuales.filter((i) => !quitar.has(i)).map((i) => (porYa.has(i) ? deWeb(porYa.get(i)) : i)).concat(nuevos.map((x) => (x.w ? deWeb(x.w) : x)));
      actuales.splice(0, actuales.length, ...final);
      dlg.close();
      adminActualizarListasEnCanvas();
      document.querySelector(enInicio ? '#index-proyectos-destacados' : '#proyectos-items').scrollIntoView({ block: 'center' });
      const st = document.getElementById('admin-status');
      st.className = 'admin-status busy';
      st.textContent = 'Cambios sin publicar: revisa y pulsa «Publicar cambios».';
    } catch (e) {
      alert(authMensajeError(e));
      ev.target.disabled = false;
      ev.target.textContent = 'Aplicar';
    }
  });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

// ---------------------------------------------------------- GitHub API
function _ghHeaders(token) {
  return { Authorization: `token ${token}`, Accept: 'application/vnd.github+json' };
}

async function _ghObtenerSha(path, token) {
  const url = `https://api.github.com/repos/${ADMIN_OWNER}/${ADMIN_REPO}/contents/${path}?ref=${ADMIN_BRANCH}`;
  const res = await fetch(url, { headers: _ghHeaders(token) });
  if (res.status === 404) return null; // archivo nuevo, todavía no existe
  if (!res.ok) throw new Error(`No se pudo leer ${path} (HTTP ${res.status}) -- revisá el token.`);
  const datos = await res.json();
  return datos.sha;
}

async function _ghSubirArchivo(path, base64, mensaje, token) {
  const sha = await _ghObtenerSha(path, token);
  const url = `https://api.github.com/repos/${ADMIN_OWNER}/${ADMIN_REPO}/contents/${path}`;
  const body = { message: mensaje, content: base64, branch: ADMIN_BRANCH };
  if (sha) body.sha = sha;
  const res = await fetch(url, { method: 'PUT', headers: { ..._ghHeaders(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) {
    const detalle = await res.json().catch(() => ({}));
    throw new Error(detalle.message || `No se pudo publicar ${path} (HTTP ${res.status}).`);
  }
  return res.json();
}

function _dataUrlABase64(dataUrl) {
  return dataUrl.split(',')[1];
}

function _utf8ABase64(texto) {
  return btoa(unescape(encodeURIComponent(texto)));
}

// Sube la foto pendiente (item._nuevaFoto) de cada elemento de un
// arreglo que la tenga -- usado para tarjetas/proyectos/servicios y
// también para cada foto de portada (pasada como arreglo de 1 elemento).
// Deja el item.photo apuntando al archivo subido y borra el _nuevaFoto
// temporal para que no quede colgado en el JSON publicado.
async function adminSubirFotosPendientes(arr, prefijo, status, token) {
  if (!Array.isArray(arr)) return;
  for (const item of arr) {
    if (!item._nuevaFoto) continue;
    status.textContent = `Subiendo foto de ${prefijo}...`;
    const ext = (item._nuevaFoto.file.name.split('.').pop() || 'jpg').toLowerCase();
    const nombreArchivo = `assets/img/${prefijo}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    await _ghSubirArchivo(nombreArchivo, _dataUrlABase64(item._nuevaFoto.dataUrl), `Sube foto de ${prefijo} (panel privado)`, token);
    item.photo = nombreArchivo;
    delete item._nuevaFoto;
  }
}

async function adminPublicar() {
  const status = document.getElementById('admin-status');
  const token = localStorage.getItem('dismelec_gh_token');
  if (!token) {
    status.textContent = 'Primero configurá el token de GitHub -- módulo "Configuración" del menú.';
    status.className = 'admin-status err';
    return;
  }
  const boton = document.getElementById('admin-publicar');
  boton.disabled = true;
  status.textContent = 'Publicando...';
  status.className = 'admin-status busy';

  try {
    await adminSubirFotosPendientes(ADMIN_STATE.index.cards, 'tarjeta', status, token);
    await adminSubirFotosPendientes(ADMIN_STATE.index.proyectosDestacados, 'proyecto-destacado', status, token);
    await adminSubirFotosPendientes(ADMIN_STATE.proyectos.items, 'proyecto', status, token);
    await adminSubirFotosPendientes(ADMIN_STATE.servicios.items, 'servicio', status, token);
    await adminSubirFotosPendientes([ADMIN_STATE.index.hero], 'portada-inicio', status, token);
    await adminSubirFotosPendientes([ADMIN_STATE.servicios.hero], 'portada-servicios', status, token);
    await adminSubirFotosPendientes([ADMIN_STATE.proyectos.hero], 'portada-proyectos', status, token);
    await adminSubirFotosPendientes([ADMIN_STATE.nosotros.hero], 'portada-nosotros', status, token);
    await adminSubirFotosPendientes([ADMIN_STATE.contacto.hero], 'portada-contacto', status, token);

    status.textContent = 'Guardando cambios de contenido...';
    const contenido = JSON.stringify(ADMIN_STATE, null, 2);
    await _ghSubirArchivo(ADMIN_CONTENT_PATH, _utf8ABase64(contenido), 'Actualiza contenido del sitio (panel privado)', token);

    status.textContent = '✓ Publicado -- el sitio se actualiza solo en 30-60 segundos.';
    status.className = 'admin-status ok';
  } catch (e) {
    status.textContent = e.message || 'Algo falló al publicar.';
    status.className = 'admin-status err';
  } finally {
    boton.disabled = false;
  }
}

// -------------------------------------------------------------- Usuarios
// Crea cuentas para el equipo (rol admin, entran acá) o clientes (rol
// cliente, entran a portal-clientes.html). Usa dismelecAuthSecundaria
// (ver firebase-init.js) para que crear el usuario nuevo no cierre la
// sesión del admin logueado en esta pestaña.
// Firebase admite una sola cuenta por correo. Si ya existe, en vez de
// fallar se reutiliza: la misma persona puede estar en varios proyectos.
// Devuelve {uid, estado: 'nueva' | 'existente' | 'reactivada', rol}.
async function adminAltaCuenta(nombre, correo, clave, rol, extra = {}) {
  // Cuentas del equipo: siempre con rol explícito (sin rolEquipo serían Administrador)
  if (rol === 'admin') extra = { rolEquipo: 'lectura', activo: true, ...extra };
  let cred;
  try {
    cred = await dismelecAuthSecundaria.createUserWithEmailAndPassword(correo, clave);
  } catch (e) {
    if (e.code !== 'auth/email-already-in-use') throw e;
    const igual = (d) => String(d.data().email || '').trim().toLowerCase() === correo.toLowerCase();
    const docs = (await dismelecDb.collection('usuarios').get()).docs.filter(igual);
    const viva = docs.find((d) => d.data().rol !== 'revocado');
    if (viva) return { uid: viva.id, estado: 'existente', rol: viva.data().rol };
    if (docs[0]) { // se le había revocado el acceso: conserva su contraseña anterior
      const uid = docs[0].data().uid, lote = dismelecDb.batch();
      lote.set(dismelecDb.collection('usuarios').doc(uid), {
        nombre, email: correo, rol, ...extra,
        creado_en: firebase.firestore.FieldValue.serverTimestamp(),
        creado_por: ADMIN_USER ? ADMIN_USER.email : null,
      });
      lote.delete(docs[0].ref);
      if (rol === 'admin') PERM.auditar(lote, { tipo: 'usuario', objetivo: uid, objetivoNombre: nombre, cambios: [{ campo: 'Acceso', antes: 'Revocado', despues: `Reactivado como ${PERM.nombreRol(extra.rolEquipo)}` }] });
      await lote.commit();
      return { uid, estado: 'reactivada', rol };
    }
    // Está en Firebase pero sin ficha en el panel (revocada antes de guardar
    // esa ficha): solo se puede recuperar con su contraseña.
    try { cred = await dismelecAuthSecundaria.signInWithEmailAndPassword(correo, clave); } catch (e2) {
      throw new Error('Ese correo quedó registrado en Firebase de una cuenta anterior que ya no está en el panel. Escribe aquí la contraseña que tenía, o bórralo en Firebase > Authentication > Users y vuelve a crearlo.');
    }
  }
  const loteN = dismelecDb.batch();
  loteN.set(dismelecDb.collection('usuarios').doc(cred.user.uid), {
    nombre, email: correo, rol, ...extra,
    creado_en: firebase.firestore.FieldValue.serverTimestamp(),
    creado_por: ADMIN_USER ? ADMIN_USER.email : null,
  });
  if (rol === 'admin') PERM.auditar(loteN, { tipo: 'usuario', objetivo: cred.user.uid, objetivoNombre: nombre, cambios: [{ campo: 'Cuenta', antes: '—', despues: `Creada como ${PERM.nombreRol(extra.rolEquipo)}` }] });
  await loteN.commit();
  await dismelecAuthSecundaria.signOut(); // la app secundaria quedó logueada como el usuario nuevo -- no hace falta
  return { uid: cred.user.uid, estado: 'nueva', rol };
}

async function adminCrearUsuario() {
  const status = document.getElementById('admin-usuarios-status');
  const nombre = document.getElementById('admin-nuevo-nombre').value.trim();
  const correo = document.getElementById('admin-nuevo-correo').value.trim();
  const clave = document.getElementById('admin-nuevo-clave').value;
  const rol = document.getElementById('admin-nuevo-rol').value;

  if (!nombre || !correo || !clave) {
    status.textContent = 'Completá nombre, correo y contraseña.';
    status.className = 'admin-status err';
    return;
  }

  const boton = document.getElementById('admin-crear-usuario');
  boton.disabled = true;
  status.textContent = 'Creando cuenta...';
  status.className = 'admin-status busy';

  try {
    const rolEq = document.getElementById('admin-nuevo-rolequipo');
    const r = await adminAltaCuenta(nombre, correo, clave, rol, rol === 'admin' && rolEq && rolEq.value ? { rolEquipo: rolEq.value } : {}), tipo = r.rol === 'admin' ? 'equipo' : 'cliente';
    status.textContent = r.estado === 'existente' ? `${correo} ya tiene cuenta (${tipo}). No hace falta crearla otra vez: asígnale proyectos en Proyectos > Usuarios y visibilidad.`
      : r.estado === 'reactivada' ? `✓ Acceso reactivado para ${correo} (${tipo}). Entra con la contraseña que ya tenía.`
      : `✓ Cuenta creada para ${correo} (${tipo}).`;
    status.className = 'admin-status ok';
    document.getElementById('admin-nuevo-nombre').value = '';
    document.getElementById('admin-nuevo-correo').value = '';
    document.getElementById('admin-nuevo-clave').value = '';
    adminCargarUsuarios();
    if (r.estado !== 'existente' && r.rol === 'cliente') {
      const base = status.textContent;
      boton.disabled = false;
      status.textContent = `${base} Enviando el correo con los datos de acceso...`;
      const enviado = await authCorreoBienvenida({ nombre, correo, clave: r.estado === 'nueva' ? clave : '' });
      status.className = `admin-status ${enviado ? 'ok' : 'err'}`;
      status.textContent = enviado ? `${base} Le enviamos sus datos de acceso por correo.`
        : `${base} No se pudo enviar el correo: pásale tú los datos. Contraseña: ${r.estado === 'nueva' ? clave : 'la que ya tenía'}.`;
    }
  } catch (e) {
    status.textContent = authMensajeError(e);
    status.className = 'admin-status err';
  } finally {
    boton.disabled = false;
  }
}

async function adminCargarUsuarios() {
  const wrap = document.getElementById('admin-usuarios-lista');
  if (!wrap) return;
  wrap.innerHTML = '<p class="sub">Cargando...</p>';
  try {
    const snap = await dismelecDb.collection('usuarios').orderBy('creado_en', 'desc').get();
    if (snap.empty) {
      wrap.innerHTML = '<p class="sub">Todavía no hay cuentas creadas.</p>';
      return;
    }
    const docsCli = snap.docs.filter(doc => doc.data().rol === 'cliente');
    if (!docsCli.length) { wrap.innerHTML = '<p class="sub">Todavía no hay cuentas de clientes.</p>'; return; }
    const puedeRevocar = PERM.puede('portal.eliminar');
    wrap.innerHTML = docsCli.map(doc => {
      const u = doc.data();
      const etiquetaRol = u.rol === 'admin' ? 'Equipo DISMELEC' : 'Cliente';
      return `
        <div class="admin-card-item" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <span class="admin-user-avatar" data-avatar="${doc.id}"></span>
          <div style="flex:1;min-width:200px">
            <strong style="font-size:14px;color:var(--ink)">${_dmEsc(u.nombre || '(sin nombre)')}</strong>
            <div class="sub" style="margin:2px 0 0">${_dmEsc(u.email || '')} -- ${etiquetaRol}${u.cargo ? ` -- ${_dmEsc(u.cargo)}` : ''}${u.telefono ? ` -- ${_dmEsc(u.telefono)}` : ''}</div>
            ${u.rol === 'cliente' ? `<div class="sub" style="margin:2px 0 0" data-proyectos-de="${doc.id}"></div>` : ''}
          </div>
          ${puedeRevocar ? `<button type="button" class="btn btn-outline-dark btn-sm" data-revocar="${doc.id}">Revocar acceso</button>` : ''}
        </div>`;
    }).join('');
    snap.docs.forEach((d) => { const a = wrap.querySelector(`[data-avatar="${d.id}"]`); if (a) adminPerfil.avatar(a, d.data().nombre, d.data().foto); });
    PA.anotarUsuarios();
    wrap.querySelectorAll('[data-revocar]').forEach(btn => {
      btn.addEventListener('click', () => adminRevocarUsuario(btn.dataset.revocar, btn));
    });
  } catch (e) {
    wrap.innerHTML = `<p class="sub" style="color:#c0392b">No se pudo cargar la lista -- ${authMensajeError(e)}</p>`;
  }
}

async function adminRevocarUsuario(uid, boton) {
  if (!confirm('¿Revocar el acceso de esta cuenta? Deja de poder entrar a los portales y sale de sus proyectos. Si la creas de nuevo con el mismo correo, se reactiva.')) return;
  boton.disabled = true;
  try {
    // Sin usuarios/{uid} las reglas le niegan todo. Se guarda una ficha
    // aparte (solo la lee el equipo) para poder reactivarla después.
    const ref = dismelecDb.collection('usuarios').doc(uid), u = (await ref.get()).data() || {}, lote = dismelecDb.batch();
    lote.delete(ref);
    if (u.email) lote.set(dismelecDb.collection('usuarios').doc(`revocado_${uid}`), { uid, nombre: u.nombre || '', email: u.email, rol: 'revocado' });
    (await dismelecDb.collection('proyectos').where('clientes', 'array-contains', uid).get()).docs
      .forEach((d) => lote.update(d.ref, { clientes: firebase.firestore.FieldValue.arrayRemove(uid) }));
    await lote.commit();
    adminCargarUsuarios();
  } catch (e) {
    alert(authMensajeError(e));
    boton.disabled = false;
  }
}

function _dmEsc(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
