// DISMELEC -- roles y permisos del equipo (RBAC + excepciones por usuario).
//
// Esquema (Firestore):
//   config/roles            { matriz: { <rol>: { <modulo>: { <accion>: bool } } }, modificado_en, modificado_por }
//                           (el rol "admin" no se guarda: siempre lo puede todo)
//   usuarios/{uid}          rol: 'admin' (= cuenta del equipo) | 'cliente' | 'revocado'
//                           rolEquipo: 'admin' | 'gerencia' | 'compras' | 'ingeniero' | 'contabilidad' | 'lectura'
//                             (si falta, la cuenta es de antes de este módulo y cuenta como Administrador)
//                           activo: bool (false = no entra a nada)
//                           permisos: { <modulo>: { <accion>: bool } }   excepciones sobre su rol
//                           alcance: 'todos' | 'asignados' | 'propios'
//                           proyectos: [pid]                             para alcance 'asignados'
//                           topeAprobacion: número COP (0 = sin límite)  para aprobar órdenes de compra
//   auditoria/{id}          { fecha, por, porNombre, tipo, objetivo, objetivoNombre, cambios: [{campo, antes, despues}] }
//
// Lo que se oculta aquí en pantalla es comodidad: la protección real está en
// firestore.rules (función puede(modulo, accion)), que replica este cálculo.
const PERM = (() => {
  const A = { ver: 'Ver', crear: 'Crear', editar: 'Editar', eliminar: 'Eliminar', aprobar: 'Aprobar', exportar: 'Exportar' };
  const MODULOS = [
    { id: 'oc', nombre: 'Órdenes de compra', acc: ['ver', 'crear', 'editar', 'aprobar', 'exportar'] }, // borrar órdenes: solo Administrador
    { id: 'proveedores', nombre: 'Proveedores', acc: ['ver', 'crear', 'editar', 'eliminar', 'exportar'] },
    { id: 'recepciones', nombre: 'Recepciones / Almacén', acc: ['ver', 'crear'] },
    { id: 'facturas', nombre: 'Facturas de proveedor', acc: ['ver', 'crear'] },
    { id: 'presupuestos', nombre: 'Presupuestos / APU', acc: ['ver', 'crear', 'editar', 'eliminar', 'exportar'] },
    { id: 'proyectos', nombre: 'Proyectos', acc: ['ver', 'crear', 'editar', 'eliminar', 'exportar'] },
    { id: 'solar', nombre: 'Dimensionamiento solar', acc: ['ver', 'crear', 'editar', 'eliminar', 'exportar'] },
    { id: 'portal', nombre: 'Portal de clientes', acc: ['ver', 'crear', 'editar', 'eliminar'] },
    { id: 'usuarios', nombre: 'Configuración / Usuarios', acc: ['ver', 'crear', 'editar', 'eliminar'] },
  ];
  const AYUDA = {
    'recepciones.crear': 'Registrar material recibido o devuelto en una orden',
    'facturas.crear': 'Registrar facturas y notas del proveedor en una orden',
    'portal.crear': 'Crear cuentas de clientes y responder sus mensajes',
    'portal.editar': 'Cambiar la configuración del portal y los accesos de clientes',
    'usuarios.editar': 'Cambiar rol, permisos y estado de otras personas (no de administradores)',
    'oc.aprobar': 'Aprobar o rechazar órdenes (hasta su tope, si tiene)',
  };
  const ROLES = [
    ['admin', 'Administrador', 'Todo, incluida la gestión de usuarios y roles.'],
    ['gerencia', 'Gerencia / Aprobador', 'Ve todo y aprueba órdenes de compra.'],
    ['compras', 'Compras', 'Hace órdenes de compra y maneja proveedores.'],
    ['ingeniero', 'Ingeniero / Residente', 'Proyectos, presupuestos, solar; recibe material en obra.'],
    ['contabilidad', 'Contabilidad', 'Consulta y registra facturas de proveedores.'],
    ['lectura', 'Solo lectura', 'Solo consulta.'],
  ];
  const ALCANCES = [['todos', 'Todo'], ['asignados', 'Solo proyectos asignados'], ['propios', 'Solo sus propios registros']];
  // Matriz inicial (se puede cambiar en Usuarios › Roles y permisos)
  const t = (...l) => Object.fromEntries(l.map((a) => [a, true]));
  const VER = t('ver');
  const BASE = {
    gerencia: { oc: t('ver', 'aprobar', 'exportar'), proveedores: t('ver', 'exportar'), recepciones: VER, facturas: VER, presupuestos: t('ver', 'exportar'), proyectos: t('ver', 'exportar'), solar: t('ver', 'exportar'), portal: VER, usuarios: VER },
    compras: { oc: t('ver', 'crear', 'editar', 'exportar'), proveedores: t('ver', 'crear', 'editar', 'exportar'), recepciones: t('ver', 'crear'), facturas: VER, presupuestos: VER, proyectos: VER },
    ingeniero: { oc: t('ver', 'crear'), proveedores: VER, recepciones: t('ver', 'crear'), presupuestos: t('ver', 'crear', 'editar', 'exportar'), proyectos: t('ver', 'crear', 'editar', 'exportar'), solar: t('ver', 'crear', 'editar', 'exportar'), portal: t('ver', 'crear') },
    contabilidad: { oc: t('ver', 'exportar'), proveedores: t('ver', 'editar', 'exportar'), recepciones: VER, facturas: t('ver', 'crear'), presupuestos: t('ver', 'exportar'), proyectos: VER },
    lectura: { oc: VER, proveedores: VER, recepciones: VER, facturas: VER, presupuestos: VER, proyectos: VER, solar: VER, portal: VER },
  };
  // Qué permiso abre cada botón del menú lateral
  const MENU = {
    'proyectos-gestion': ['proyectos.ver'], propuestas: ['presupuestos.ver'], solar: ['solar.ver'],
    compras: ['oc.ver', 'proveedores.ver', 'recepciones.ver', 'facturas.ver'],
    usuarios: ['usuarios.ver', 'portal.ver'], parametrizacion: ['admin'], configuracion: ['admin'],
  };

  let yo = null, matriz = copia(BASE), soltar = [], avisar = [];
  function copia(x) { return JSON.parse(JSON.stringify(x)); }
  const rolDe = (u) => (u && u.rolEquipo) || 'admin';
  const nombreRol = (r) => (ROLES.find((x) => x[0] === r) || [r, r])[1];
  const delRol = (rol, m, a, mat = matriz) => rol === 'admin' || !!(((mat[rol] || {})[m] || {})[a]);
  // Permiso efectivo: excepción del usuario si la hay; si no, la del rol.
  function de(u, m, a, mat = matriz) {
    if (!u || u.rol !== 'admin' || u.activo === false) return false;
    const r = rolDe(u); if (r === 'admin') return true;
    const ex = ((u.permisos || {})[m] || {})[a];
    return typeof ex === 'boolean' ? ex : delRol(r, m, a, mat);
  }
  const excepcion = (u, m, a) => { const ex = (((u || {}).permisos || {})[m] || {})[a]; return typeof ex === 'boolean' ? ex : null; };
  function puede(clave, a) {
    if (!yo) return false;
    const [m, x] = a ? [clave, a] : clave.split('.');
    if (m === 'admin') return esAdmin();
    return de(yo, m, x);
  }
  const algun = (l) => l.some((k) => puede(k));
  const esAdmin = () => !!yo && rolDe(yo) === 'admin' && yo.activo !== false;
  const alcance = () => (esAdmin() ? 'todos' : (yo && yo.alcance) || 'todos');
  const misProyectos = () => (yo && Array.isArray(yo.proyectos) ? yo.proyectos : []);
  const tope = () => (esAdmin() ? 0 : Number((yo || {}).topeAprobacion) || 0);
  // ¿Puede ver este proyecto? (alcance)
  const veProyecto = (pid) => alcance() === 'todos' || misProyectos().includes(pid);

  // Oculta o deshabilita lo que no se puede: data-perm="oc.crear" (o varios
  // separados por "|": basta uno). data-perm-modo="deshabilitar" lo deja visible pero apagado.
  function aplicar(raiz = document) {
    if (!yo) return;
    document.querySelectorAll('.admin-sidebar-link[data-module]').forEach((b) => { const l = MENU[b.dataset.module]; if (l) b.hidden = !algun(l); });
    raiz.querySelectorAll('[data-perm]').forEach((el) => {
      const si = algun(el.dataset.perm.split('|'));
      if (el.dataset.permModo === 'deshabilitar') { el.disabled = !si; if (!si) el.title = 'No tienes permiso para esto'; } else el.hidden = !si;
    });
  }
  const puedeModulo = (mod) => { const l = MENU[mod]; return !l || algun(l); };

  // Lee el perfil propio y la matriz, y los sigue en vivo (si un admin
  // cambia el rol o desactiva la cuenta, se nota sin recargar).
  function iniciar(u, alCambiar) {
    detener();
    yo = { uid: u.uid, ...u.perfil };
    if (alCambiar) avisar.push(alCambiar);
    const db = dismelecDb, aviso = () => { aplicar(); avisar.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); };
    soltar.push(db.collection('config').doc('roles').onSnapshot((d) => {
      const m = (d.data() || {}).matriz;
      matriz = m ? { ...copia(BASE), ...m } : copia(BASE);
      if (!d.exists && esAdmin()) db.collection('config').doc('roles').set({ matriz: copia(BASE), modificado_en: firebase.firestore.FieldValue.serverTimestamp(), modificado_por: yo.nombre || '' }).catch(() => {});
      aviso();
    }, () => aviso()));
    soltar.push(db.collection('usuarios').doc(u.uid).onSnapshot((d) => { if (d.exists) { yo = { uid: u.uid, ...d.data() }; aviso(); } }, () => {}));
    aplicar();
  }
  function detener() { soltar.forEach((f) => f()); soltar = []; avisar = []; yo = null; }
  const alCambiar = (f) => avisar.push(f);

  // Escribe una entrada de auditoría en el mismo lote que el cambio.
  function auditar(lote, o) {
    lote.set(dismelecDb.collection('auditoria').doc(), {
      fecha: firebase.firestore.FieldValue.serverTimestamp(), por: yo.uid, porNombre: yo.nombre || yo.email || '',
      tipo: o.tipo, objetivo: o.objetivo || '', objetivoNombre: o.objetivoNombre || '', cambios: (o.cambios || []).slice(0, 80),
    });
  }
  const texto = (v) => (v === true ? 'Sí' : v === false ? 'No' : v == null || v === '' ? '—' : Array.isArray(v) ? (v.join(', ') || '—') : String(v));

  return {
    A, MODULOS, ROLES, ALCANCES, BASE, AYUDA, MENU,
    iniciar, detener, alCambiar, aplicar, puede, algun, puedeModulo, esAdmin, alcance, misProyectos, tope, veProyecto,
    de, delRol, excepcion, rolDe, nombreRol, auditar, texto,
    matriz: () => matriz, yo: () => yo,
  };
})();
