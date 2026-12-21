// DISMELEC -- chat interno del equipo (panel privado), estilo Teams.
// Se abre con el ícono de mensajes de la barra superior.
//   chat/{cid}                       conversación: general, directo o grupo
//                                    {tipo, nombre, miembros[], ultimo{texto, autor, nombre, fecha}}
//   chat/{cid}/mensajes/{mid}        {texto, autor, nombre, fecha, adj[], reac{emoji: [uid]}, editado}
//   chat/{cid}/archivos/{aid}        {nombre, tipo, tam, partes, autor} + partes/{n} {b: Blob}
//   chatLeido/{uid}                  {cid: hasta cuándo leyó}
// No hay Storage: los archivos van en partes de 900 KB (límite de 1 MB por documento).
const PCH = (() => {
  const $ = (id) => document.getElementById(id);
  const E = PY.esc, db = () => dismelecDb, ahora = () => firebase.firestore.FieldValue.serverTimestamp();
  const chats = () => db().collection('chat'), leidoRef = () => db().collection('chatLeido').doc(yo.uid);
  const TOPE = 25 * 1048576, PARTE = 9e5, POR_PAGINA = 60;
  const RAPIDAS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
  let yo = null, listo = false, abierto = false, soltar = [], soltarMsj = null;
  let lista = [], general = null, leido = {}, equipo = [], cid = '', msjs = [], limite = POR_PAGINA, filtro = '';
  let pendientes = [], editando = '';
  const archivosMem = new Map(), marcado = {};
  // En línea, estilo Teams: cada quien anota en la conversación general cuándo
  // lo vieron por última vez (cada minuto). Sin señal en 2,5 min = desconectado.
  let pulso = 0, reloj = 0, actividad = Date.now(), estadoYo = '';
  const ESTADOS = { activo: 'Disponible', ausente: 'Ausente', fuera: 'Desconectado' };

  // ------------------------------------------------------------ arranque
  // Sonido: lo último visto de cada conversación (al arrancar no suena)
  let ultimos = {}, inicio = 0;
  function iniciar(u) {
    detener(); yo = u; ultimos = {}; inicio = Date.now();
    if (!listo) { listo = true; montar(); }
    $('admin-chat-btn').hidden = false;
    // general existe siempre; el primero que entra lo crea
    soltar.push(chats().doc('general').onSnapshot({ includeMetadataChanges: true }, (d) => {
      if (d.metadata.hasPendingWrites) return; // espera a que el servidor la confirme
      if (!d.exists) { chats().doc('general').set({ tipo: 'general', nombre: 'Equipo DISMELEC', miembros: [], creado_en: ahora() }).catch(() => {}); return; }
      general = { ...d.data({ serverTimestamps: 'estimate' }), id: d.id };
      if (!(general.presencia || {})[yo.uid]) latir(true); // recién creada: anotarse ya
      refrescar();
    }, () => {}));
    soltar.push(chats().where('miembros', 'array-contains', yo.uid).onSnapshot((s) => {
      lista = s.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }));
      // "Mis notas": conversación solo mía para guardar mensajes y archivos
      if (!s.metadata.fromCache && !lista.some((c) => c.id === `n_${yo.uid}`)) chats().doc(`n_${yo.uid}`).set({ tipo: 'grupo', personal: true, nombre: 'Mis notas', miembros: [yo.uid], creado_en: ahora(), creado_por: yo.uid }, { merge: true }).catch(() => {});
      refrescar();
    }, () => {}));
    soltar.push(leidoRef().onSnapshot((d) => { leido = d.data({ serverTimestamps: 'estimate' }) || {}; refrescar(); }, () => {}));
    db().collection('usuarios').where('rol', '==', 'admin').get().then((s) => {
      equipo = s.docs.map((d) => { const x = d.data(); return { uid: d.id, nombre: x.nombre || x.email || 'Sin nombre', foto: x.foto || '', cargo: x.cargo || '', email: x.email || '', profesion: x.profesion || '', matricula: x.matricula || '', telefono: x.telefono || '', ciudad: x.ciudad || '', mensaje: x.mensaje || '', rolEquipo: x.rolEquipo || 'admin' }; }).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      refrescar();
    }).catch(() => {});
    estadoYo = ''; latir(true);
    pulso = setInterval(() => latir(true), 60000);
    reloj = setInterval(() => { if (abierto) { pintarLista(); pintarCab(); } }, 30000);
  }
  function latir(siempre = false) {
    if (!yo) return;
    const e = document.visibilityState === 'hidden' || Date.now() - actividad > 5 * 6e4 ? 'ausente' : 'activo';
    if (siempre || e !== estadoYo) anotar(e);
  }
  function anotar(e) {
    estadoYo = e;
    chats().doc('general').update(new firebase.firestore.FieldPath('presencia', yo.uid), { visto: ahora(), estado: e }).catch(() => {});
  }
  const estadoDe = (u) => {
    if (yo && u === yo.uid) return estadoYo === 'ausente' ? 'ausente' : 'activo';
    const p = ((general || {}).presencia || {})[u], t = p && p.visto && p.visto.toDate ? +p.visto.toDate() : 0;
    return !p || p.estado === 'fuera' || Date.now() - t > 150000 ? 'fuera' : p.estado === 'ausente' ? 'ausente' : 'activo';
  };
  const vistoDe = (u) => { const p = ((general || {}).presencia || {})[u]; return p && p.visto && p.visto.toDate ? p.visto.toDate() : null; };
  const hace = (d) => { const m = Math.round((Date.now() - d) / 6e4); return m < 60 ? `hace ${Math.max(1, m)} min` : d.toDateString() === new Date().toDateString() ? `hoy a las ${d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}` : `el ${d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`; };
  const estadoTxt = (u) => { const e = estadoDe(u), v = vistoDe(u); return e === 'fuera' && v ? `${ESTADOS.fuera} · visto ${hace(v)}` : ESTADOS[e]; };
  function detener() {
    if (yo) anotar('fuera');
    clearInterval(pulso); clearInterval(reloj);
    soltar.forEach((f) => f()); soltar = [];
    if (soltarMsj) soltarMsj(); soltarMsj = null;
    yo = null; lista = []; general = null; leido = {}; equipo = []; cid = ''; msjs = []; pendientes = []; editando = '';
    cerrar();
    const b = $('admin-chat-btn'); if (b) b.hidden = true;
  }
  // General y "Mis notas" quedan fijas arriba; el resto, por el último mensaje
  const fija = (c) => (c.tipo === 'general' ? 0 : c.personal ? 1 : 2);
  const todas = () => [...(general ? [general] : []), ...lista].sort((a, b) => fija(a) - fija(b) || fechaDe(b.ultimo) - fechaDe(a.ultimo));
  const fechaDe = (u) => (u && u.fecha && u.fecha.toDate ? +u.fecha.toDate() : 0);
  const sinLeer = (c) => !!(c.ultimo && c.ultimo.autor !== yo.uid && fechaDe(c.ultimo) > (leido[c.id] && leido[c.id].toDate ? +leido[c.id].toDate() : 0));
  const persona = (u) => equipo.find((x) => x.uid === u) || { uid: u, nombre: '', foto: '' };
  const nombreDe = (c) => (c.personal ? 'Mis notas' : c.tipo === 'directo' ? (persona(c.miembros.find((u) => u !== yo.uid) || yo.uid).nombre || c.nombres && c.nombres[c.miembros.find((u) => u !== yo.uid)] || 'Conversación') : c.nombre || 'Grupo');
  const fotoOk = (f) => typeof f === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f);
  const avatar = (u, cls = '', conEstado = true) => { const p = persona(u), e = conEstado ? estadoDe(u) : '', av = `<span class="ch-av ${cls}" data-perfil="${E(u)}">${fotoOk(p.foto) ? `<img src="${p.foto}" alt="">` : E(_adminIniciales(p.nombre || '?'))}</span>`; return e ? `<span class="ch-avw" title="${E(estadoTxt(u))}">${av}<i class="ch-est ${e}" aria-label="${ESTADOS[e]}"></i></span>` : av; };
  const avatarChat = (c) => (c.personal ? '<span class="ch-av grupo notas">📌</span>' : c.tipo === 'directo' ? avatar(c.miembros.find((u) => u !== yo.uid) || yo.uid) : `<span class="ch-av grupo">${c.tipo === 'general' ? '⚡' : E(_adminIniciales(c.nombre || 'G'))}</span>`);
  function refrescar() {
    if (!yo) return;
    const llegan = [];
    todas().forEach((c) => {
      const f = fechaDe(c.ultimo), a = ultimos[c.id], ajeno = c.ultimo && c.ultimo.autor !== yo.uid;
      const mirando = abierto && cid === c.id && document.visibilityState === 'visible';
      if (a === undefined) { ultimos[c.id] = f; if (ajeno && !mirando && Date.now() - inicio > 8000 && f > Date.now() - 6e4) llegan.push(c); return; }
      if (f > a) { ultimos[c.id] = f; if (ajeno && !mirando) llegan.push(c); }
    });
    if (llegan.length) { SONIDO.tocar(); llegan.forEach(avisar); }
    const n = todas().filter(sinLeer).length, b = $('admin-chat-n');
    b.hidden = !n; b.textContent = n > 9 ? '9+' : n;
    $('admin-chat-btn').setAttribute('aria-label', n ? `Chat del equipo, ${n} sin leer` : 'Chat del equipo');
    if (!abierto) return;
    pintarLista(); pintarCab();
    if (!cid && todas().length) elegir((todas().find(sinLeer) || todas()[0]).id);
    else if (cid && $('chat-msjs')) marcarLeido();
  }

  // Aviso temporal abajo a la derecha; al hacer clic abre esa conversación
  function avisar(c) {
    const u = c.ultimo || {}, quien = persona(u.autor).nombre || u.nombre || 'Alguien del equipo';
    AVISO.mostrar({
      clave: `chat-${c.id}`,
      etiqueta: c.tipo === 'directo' ? 'Mensaje privado' : c.tipo === 'grupo' ? 'Mensaje en grupo' : 'Chat del equipo',
      avatar: avatar(u.autor, '', false), titulo: quien, sub: c.tipo === 'directo' ? '' : nombreDe(c),
      texto: u.texto, sticker: u.stk,
      alClic: () => { cid = c.id; if (abierto) elegir(c.id); else abrir(); },
    });
  }

  // ------------------------------------------------------------ armado
  function montar() {
    const caja = document.createElement('div');
    caja.id = 'chat-panel'; caja.className = 'ch'; caja.hidden = true; caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-label', 'Chat del equipo');
    caja.innerHTML = `<aside class="ch-izq"><div class="ch-izq-cab"><strong>Chat</strong><span class="ch-izq-acc"><button type="button" class="ch-ic" data-c="sonido" id="chat-sonido" title="${SONIDO.titulo()}" aria-label="${SONIDO.titulo()}">${SONIDO.icono()}</button><button type="button" class="ch-ic" data-c="grupo" title="Nuevo grupo" aria-label="Nuevo grupo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0112 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2A4.8 4.8 0 0121 19"/></svg></button><button type="button" class="ch-ic" data-c="nuevo" title="Nuevo chat privado" aria-label="Nuevo chat privado"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg></button></span></div>
      <input type="search" class="ch-buscar" id="chat-buscar" placeholder="Buscar persona o grupo" aria-label="Buscar conversación"><div class="ch-lista" id="chat-lista"></div></aside>
      <section class="ch-der" id="chat-der"></section>
      <button type="button" class="ch-ampliar" data-c="ampliar" id="chat-ampliar"></button>
      <button type="button" class="ch-cerrar" data-c="cerrar" aria-label="Cerrar chat" title="Cerrar (Esc)">×</button>
      <div class="ch-visor" id="chat-visor" hidden></div>`;
    document.body.append(caja);
    pintarAmpliar();
    $('admin-chat-btn').addEventListener('click', () => (abierto ? cerrar() : abrir()));
    caja.addEventListener('click', clic);
    caja.addEventListener('input', (ev) => {
      if (ev.target.id === 'chat-buscar') { filtro = ev.target.value; pintarLista(); }
      if (ev.target.id === 'chat-texto') crecer(ev.target);
    });
    caja.addEventListener('keydown', (ev) => {
      if (ev.target.id === 'chat-texto' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); enviar(); }
      if (ev.target.id === 'chat-texto' && ev.key === 'ArrowUp' && !ev.target.value) { const m = [...msjs].reverse().find((x) => x.autor === yo.uid && x.texto && !STK.de(x.texto)); if (m) { ev.preventDefault(); editar(m.id); } }
    });
    caja.addEventListener('change', (ev) => { if (ev.target.id === 'chat-adjuntar') { agregar([...ev.target.files]); ev.target.value = ''; } });
    // Ctrl+V: imágenes y archivos copiados
    caja.addEventListener('paste', (ev) => {
      const f = [...(ev.clipboardData ? ev.clipboardData.files : [])];
      if (f.length && cid) { ev.preventDefault(); agregar(f.map((x, i) => (x.name && x.name !== 'image.png' ? x : new File([x], `Imagen pegada ${new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }).replace(/\W/g, '')}${i ? `-${i}` : ''}.png`, { type: x.type || 'image/png' })))); }
    });
    // arrastrar y soltar
    caja.addEventListener('dragover', (ev) => { if (cid && [...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); caja.classList.add('soltando'); } });
    caja.addEventListener('dragleave', (ev) => { if (!caja.contains(ev.relatedTarget)) caja.classList.remove('soltando'); });
    caja.addEventListener('drop', (ev) => { caja.classList.remove('soltando'); if (cid && ev.dataTransfer.files.length) { ev.preventDefault(); agregar([...ev.dataTransfer.files]); } });
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || !abierto) return;
      if (!$('chat-visor').hidden) { $('chat-visor').hidden = true; return; }
      if (document.querySelector('.ch-emojis:not([hidden])')) { document.querySelector('.ch-emojis').hidden = true; return; }
      if (editando) { editando = ''; pintarMensajes(); return; }
      cerrar();
    });
    document.addEventListener('mousedown', (ev) => { if (abierto && !caja.contains(ev.target) && !ev.target.closest('#admin-chat-btn') && !ev.target.closest('dialog')) cerrar(); });
  }
  // Pantalla completa (se recuerda en este navegador)
  const ICO_AMP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>', ICO_RED = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>';
  const completo = () => { try { return localStorage.getItem('dismelec-chat-completo') === 'si'; } catch { return false; } };
  function pintarAmpliar() {
    const si = completo(), b = $('chat-ampliar'); $('chat-panel').classList.toggle('completo', si);
    b.innerHTML = si ? ICO_RED : ICO_AMP; const t = si ? 'Salir de pantalla completa' : 'Pantalla completa';
    b.title = t; b.setAttribute('aria-label', t);
  }
  function abrir() {
    abierto = true; $('chat-panel').hidden = false; $('admin-chat-btn').setAttribute('aria-expanded', 'true');
    if (!cid) { const l = todas(); cid = (l.find(sinLeer) || l[0] || { id: '' }).id; }
    pintarLista(); if (cid) elegir(cid); else pintarVacio();
  }
  function cerrar() {
    abierto = false; const p = $('chat-panel'); if (p) p.hidden = true;
    const b = $('admin-chat-btn'); if (b) b.setAttribute('aria-expanded', 'false');
    if (soltarMsj) { soltarMsj(); soltarMsj = null; }
  }
  const corto = (f) => { const d = f && f.toDate ? f.toDate() : null; if (!d) return ''; const h = new Date(); return d.toDateString() === h.toDateString() ? d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }); };
  function pintarLista() {
    const q = PR_norma(filtro), l = todas().filter((c) => !q || PR_norma(nombreDe(c)).includes(q));
    const sinChat = q ? equipo.filter((p) => p.uid !== yo.uid && PR_norma(p.nombre).includes(q) && !lista.some((c) => c.tipo === 'directo' && c.miembros.includes(p.uid))) : [];
    $('chat-lista').innerHTML = l.map((c) => {
      const u = c.ultimo || {}, nl = sinLeer(c);
      return `<button type="button" class="ch-item${c.id === cid ? ' act' : ''}${nl ? ' nuevo' : ''}" data-chat="${E(c.id)}">${avatarChat(c)}<span class="ch-item-t"><b>${E(nombreDe(c))}</b><small>${u.texto ? `${u.autor === yo.uid ? 'Tú: ' : c.tipo !== 'directo' && u.nombre ? `${E(u.nombre.split(' ')[0])}: ` : ''}${E(u.texto)}` : c.personal ? 'Solo tú: guarda notas y archivos' : 'Sin mensajes'}</small></span><span class="ch-item-h">${corto(u.fecha)}${nl ? '<i></i>' : ''}</span></button>`;
    }).join('') + sinChat.map((p) => `<button type="button" class="ch-item" data-con="${E(p.uid)}">${avatar(p.uid)}<span class="ch-item-t"><b>${E(p.nombre)}</b><small>Iniciar conversación</small></span></button>`).join('') || '<p class="ch-vacio">Nada coincide.</p>';
  }
  const PR_norma = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function pintarVacio() { $('chat-der').innerHTML = '<div class="ch-bienvenida"><b>Chat del equipo</b><p>Escribe al equipo completo, inicia una conversación privada con el lápiz o arma un grupo con el botón de personas.</p></div>'; }

  // ------------------------------------------------------------ conversación
  function elegir(id) {
    if (soltarMsj) soltarMsj();
    if (id !== cid) { pendientes = []; editando = ''; limite = POR_PAGINA; }
    cid = id; msjs = [];
    const c = todas().find((x) => x.id === id);
    if (!c) { pintarVacio(); return; }
    $('chat-der').innerHTML = `${cabecera(c)}
      <div class="ch-msjs" id="chat-msjs"><p class="ch-vacio">Cargando…</p></div>
      <div class="ch-escribe"><div class="ch-pend" id="chat-pend"></div>
        <div class="ch-caja"><textarea id="chat-texto" rows="1" maxlength="4000" placeholder="Escribe un mensaje (Enter envía, Mayús+Enter salta de línea). Puedes pegar imágenes con Ctrl+V" aria-label="Mensaje"></textarea>
        <div class="ch-herr"><button type="button" class="ch-ic" data-c="emojis" title="Emojis y stickers" aria-label="Emojis y stickers">😊</button><label class="ch-ic" title="Adjuntar fotos o documentos" aria-label="Adjuntar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21.4 11.1l-9.2 9.2a6 6 0 01-8.5-8.5l9.2-9.2a4 4 0 015.7 5.7l-9.2 9.2a2 2 0 01-2.8-2.8l8.5-8.5"/></svg><input type="file" id="chat-adjuntar" multiple hidden></label><span class="ch-estado" id="chat-estado"></span><button type="button" class="ch-enviar" data-c="enviar" title="Enviar" aria-label="Enviar"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4l17.5-7.5a1 1 0 000-1.8L3.4 3.6a1 1 0 00-1.4 1.2L4.5 12l-2.5 7.2a1 1 0 001.4 1.2z"/></svg></button></div></div>
        <div class="ch-emojis stk-panel" id="chat-emojis" hidden></div></div>`;
    STK.preparar($('chat-emojis'), () => $('chat-texto'), (sid) => { $('chat-emojis').hidden = true; const c2 = cid; cola = cola.then(() => mandar(c2, STK.codigo(sid), [])); });
    pintarPend();
    pintarLista();
    escuchar();
    setTimeout(() => { const t = $('chat-texto'); if (t) t.focus(); }, 30);
  }
  // Cabecera: estado de la otra persona, o quiénes están en línea en el grupo
  function cabecera(c) {
    if (c.personal) return `<header class="ch-cab">${avatarChat(c)}<div class="ch-cab-t"><b>Mis notas</b><small>Solo tú la ves · guarda mensajes, fotos y documentos</small></div></header>`;
    const gente = c.tipo === 'general' ? equipo.map((p) => p.uid) : c.miembros, otro = c.tipo === 'directo' ? c.miembros.find((u) => u !== yo.uid) || yo.uid : '';
    const orden = { activo: 0, ausente: 1, fuera: 2 }, l = gente.slice().sort((a, b) => orden[estadoDe(a)] - orden[estadoDe(b)]), enLinea = gente.filter((u) => estadoDe(u) !== 'fuera').length;
    const sub = otro ? [estadoTxt(otro), persona(otro).cargo].filter(Boolean).join(' · ') : `${gente.length} personas · ${enLinea} en línea`;
    return `<header class="ch-cab">${avatarChat(c)}<div class="ch-cab-t"><b>${E(nombreDe(c))}</b><small>${otro ? `<i class="ch-est-txt ${estadoDe(otro)}"></i>` : ''}${E(sub)}</small></div>${otro ? '' : `<div class="ch-gente-cab">${l.slice(0, 10).map((u) => avatar(u, 'mini')).join('')}${l.length > 10 ? `<span class="ch-mas-n">+${l.length - 10}</span>` : ''}</div>`}${c.tipo === 'grupo' && !c.personal ? `<button type="button" class="ch-ic" data-c="miembros" title="Miembros del grupo" aria-label="Miembros del grupo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0112 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2A4.8 4.8 0 0121 19"/></svg></button>` : ''}</header>`;
  }
  function pintarCab() { const h = document.querySelector('#chat-der .ch-cab'), c = todas().find((x) => x.id === cid); if (h && c) h.outerHTML = cabecera(c); }
  function escuchar(otra = true) {
    const id = cid;
    soltarMsj = chats().doc(id).collection('mensajes').orderBy('fecha', 'desc').limit(limite).onSnapshot((s) => {
      if (id !== cid) return;
      msjs = s.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id })).reverse();
      pintarMensajes(s.size >= limite);
      marcarLeido();
    }, (e) => {
      // recién creada, el servidor puede tardar un instante en tenerla
      if (otra && e && e.code === 'permission-denied') { setTimeout(() => { if (id === cid && abierto) escuchar(false); }, 1500); return; }
      const m = $('chat-msjs'); if (m) m.innerHTML = `<p class="ch-vacio">${e && e.code === 'permission-denied' ? 'Falta publicar las reglas del chat en Firebase.' : 'No se pudieron cargar los mensajes.'}</p>`; });
  }
  function marcarLeido() {
    const c = todas().find((x) => x.id === cid);
    // una sola escritura por mensaje nuevo, aunque la confirmación tarde
    if (!c || !sinLeer(c) || !abierto || document.visibilityState !== 'visible' || marcado[cid] === fechaDe(c.ultimo)) return;
    marcado[cid] = fechaDe(c.ultimo);
    leidoRef().set({ [cid]: ahora() }, { merge: true }).catch(() => { delete marcado[cid]; });
  }
  document.addEventListener('visibilitychange', () => { if (yo && abierto && cid) marcarLeido(); latir(); });
  window.addEventListener('pagehide', () => { if (yo) anotar('fuera'); });
  ['mousemove', 'keydown', 'pointerdown', 'wheel'].forEach((t) => document.addEventListener(t, () => { actividad = Date.now(); if (estadoYo === 'ausente' && document.visibilityState === 'visible') latir(); }, { passive: true }));

  // Texto con enlaces y saltos de línea
  const texto = (s) => E(s).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`).replace(/\n/g, '<br>');
  const soloEmojis = (s) => /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s){1,12}$/u.test(s) && /\p{Extended_Pictographic}/u.test(s);
  const dia = (d) => { const h = new Date(), ay = new Date(Date.now() - 864e5); return d.toDateString() === h.toDateString() ? 'Hoy' : d.toDateString() === ay.toDateString() ? 'Ayer' : d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }); };
  const ICONOS = { pdf: ['PDF', '#c0392b'], doc: ['W', '#2b579a'], docx: ['W', '#2b579a'], xls: ['X', '#217346'], xlsx: ['X', '#217346'], xlsm: ['X', '#217346'], csv: ['X', '#217346'], ppt: ['P', '#d24726'], pptx: ['P', '#d24726'], zip: ['ZIP', '#6b7280'], rar: ['ZIP', '#6b7280'], dwg: ['DWG', '#0a74bb'], txt: ['TXT', '#6b7280'] };
  function adjHtml(a, mid) {
    if (a.mini) return `<button type="button" class="ch-img" data-ver="${E(a.id)}" data-mid="${E(mid)}" title="${E(a.nombre)}"><img src="${a.mini}" alt="${E(a.nombre)}"></button>`;
    const ext = (a.nombre.split('.').pop() || '').toLowerCase(), [t, col] = ICONOS[ext] || [ext.slice(0, 4).toUpperCase() || 'DOC', '#4b5563'];
    return `<button type="button" class="ch-doc" data-bajar="${E(a.id)}" title="Descargar"><span class="ch-doc-ic" style="background:${col}">${E(t)}</span><span><b>${E(a.nombre)}</b><small>${PY.tam(a.tam)}</small></span></button>`;
  }
  function pintarMensajes(hayMas) {
    const caja = $('chat-msjs'); if (!caja) return;
    const abajo = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 80, alto0 = caja.scrollHeight, arriba0 = caja.scrollTop;
    let h = hayMas ? '<button type="button" class="ch-mas" data-c="mas">Ver mensajes anteriores</button>' : '', ant = null, diaAnt = '';
    if (!msjs.length) h = '<div class="ch-bienvenida"><b>Todavía no hay mensajes</b><p>Escribe el primero. Puedes adjuntar fotos y documentos o pegarlos con Ctrl+V.</p></div>';
    msjs.forEach((m) => {
      const d = m.fecha && m.fecha.toDate ? m.fecha.toDate() : new Date(), dd = d.toDateString();
      if (dd !== diaAnt) { h += `<div class="ch-dia"><span>${E(dia(d))}</span></div>`; diaAnt = dd; ant = null; }
      const mio = m.autor === yo.uid, seguido = ant && ant.autor === m.autor && d - ant.d < 5 * 6e4, reac = Object.entries(m.reac || {}).filter(([, l]) => l && l.length);
      const hh = d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }), stk = STK.de(m.texto);
      const cuerpo = stk ? `<div class="ch-stk">${STK.img(stk)}</div>` : editando === m.id
        ? `<div class="ch-edit"><textarea id="chat-edit" rows="2" maxlength="4000">${E(m.texto)}</textarea><div><button type="button" class="ch-btn" data-c="edit-no">Cancelar</button><button type="button" class="ch-btn prim" data-c="edit-si">Guardar</button></div></div>`
        : `${m.texto ? `<div class="ch-texto${soloEmojis(m.texto) ? ' grande' : ''}">${texto(m.texto)}${m.editado ? ' <small class="ch-ed">(editado)</small>' : ''}</div>` : ''}${(m.adj || []).length ? `<div class="ch-adjs">${m.adj.map((a) => adjHtml(a, m.id)).join('')}</div>` : ''}`;
      h += `<div class="ch-m${mio ? ' mio' : ''}${seguido ? ' seg' : ''}${stk ? ' stk' : ''}" data-m="${E(m.id)}">${mio || seguido ? '<span class="ch-av-esp"></span>' : avatar(m.autor, '', false)}
        <div class="ch-burbuja">${seguido ? '' : `<div class="ch-quien">${mio ? '' : `<b>${E(persona(m.autor).nombre || m.nombre)}</b>`}<small>${hh}</small></div>`}${cuerpo}
        ${reac.length ? `<div class="ch-reacs">${reac.map(([e, l]) => `<button type="button" class="${l.includes(yo.uid) ? 'yo' : ''}" data-reac="${E(m.id)}|${e}" title="${E(l.map((u) => persona(u).nombre || '').filter(Boolean).join(', '))}">${e} ${l.length}</button>`).join('')}</div>` : ''}
        <div class="ch-acc">${RAPIDAS.map((e) => `<button type="button" data-reac="${E(m.id)}|${e}" aria-label="Reaccionar ${e}">${e}</button>`).join('')}${mio && m.texto && !stk ? `<button type="button" data-editar="${E(m.id)}" title="Editar" aria-label="Editar">✏️</button>` : ''}${mio ? `<button type="button" data-borrar="${E(m.id)}" title="Eliminar" aria-label="Eliminar">🗑️</button>` : ''}</div>
        ${seguido ? `<small class="ch-hora-seg">${hh}</small>` : ''}</div></div>`;
      ant = { autor: m.autor, d };
    });
    caja.innerHTML = h;
    if (editando) { const t = $('chat-edit'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }
    if (abajo || !alto0) caja.scrollTop = caja.scrollHeight; else if (arriba0 < 5) caja.scrollTop = caja.scrollHeight - alto0; else caja.scrollTop = arriba0;
    caja.querySelectorAll('.ch-img img,.stk-img').forEach((i) => { if (!i.complete) i.addEventListener('load', () => { if (abajo) caja.scrollTop = caja.scrollHeight; }, { once: true }); });
  }
  function crecer(t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 180)}px`; }

  // ------------------------------------------------------------ adjuntos
  function agregar(files) {
    const malos = files.filter((f) => f.size > TOPE);
    if (malos.length) aviso(`${malos.map((f) => f.name).join(', ')} pesa más de 25 MB.`, true);
    files.filter((f) => f.size <= TOPE && f.size > 0).forEach((f) => pendientes.push({ f, id: Math.random().toString(36).slice(2), url: /^image\//.test(f.type) ? URL.createObjectURL(f) : '' }));
    if (pendientes.length > 10) { aviso('Máximo 10 archivos por mensaje.', true); pendientes.splice(10).forEach((p) => p.url && URL.revokeObjectURL(p.url)); }
    pintarPend();
    const t = $('chat-texto'); if (t) t.focus();
  }
  function pintarPend() {
    const c = $('chat-pend'); if (!c) return;
    c.innerHTML = pendientes.map((p) => `<span class="ch-p">${p.url ? `<img src="${p.url}" alt="">` : '<span class="ch-p-ic">📄</span>'}<small>${E(p.f.name)}</small><button type="button" data-quitar="${p.id}" aria-label="Quitar ${E(p.f.name)}">×</button></span>`).join('');
  }
  const aviso = (t, mal) => { const s = $('chat-estado'); if (!s) return; s.textContent = t; s.classList.toggle('mal', !!mal); if (t && !/…$/.test(t)) setTimeout(() => { if (s.textContent === t) s.textContent = ''; }, 5000); };
  const cargarImg = (blob) => new Promise((ok, mal) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => ok({ i, u }); i.onerror = () => { URL.revokeObjectURL(u); mal(new Error('imagen')); }; i.src = u; });
  const lienzo = (i, lado, tipo, cal) => {
    const e = Math.min(1, lado / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(i.naturalWidth * e)); c.height = Math.max(1, Math.round(i.naturalHeight * e));
    const g = c.getContext('2d'); if (tipo === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(i, 0, 0, c.width, c.height);
    return c;
  };
  // Las fotos grandes se achican (2000 px); la miniatura va en el mismo mensaje
  async function preparar(f) {
    if (!/^image\/(jpeg|png|webp|bmp)$/.test(f.type)) return { blob: f, nombre: f.name, tipo: f.type || 'application/octet-stream' };
    try {
      const { i, u } = await cargarImg(f);
      try {
        const png = f.type === 'image/png' && f.size < 1.5e6, grande = Math.max(i.naturalWidth, i.naturalHeight) > 2000 || f.size > 1.5e6;
        let blob = f, tipo = f.type, nombre = f.name;
        if (grande || f.type === 'image/bmp' || f.type === 'image/webp') {
          const c = lienzo(i, 2000, 'image/jpeg');
          blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85)); tipo = 'image/jpeg'; nombre = nombre.replace(/\.\w+$/, '') + '.jpg';
        } else if (!png && f.type !== 'image/jpeg') tipo = f.type;
        const mini = lienzo(i, 480, 'image/jpeg').toDataURL('image/jpeg', 0.72);
        return { blob, nombre, tipo, mini };
      } finally { URL.revokeObjectURL(u); }
    } catch { return { blob: f, nombre: f.name, tipo: f.type }; }
  }
  async function subir(c, p, avisar) {
    const x = await preparar(p.f), ref = chats().doc(c).collection('archivos').doc(), bytes = new Uint8Array(await x.blob.arrayBuffer()), n = Math.max(1, Math.ceil(bytes.length / PARTE));
    for (let i = 0; i < n; i++) { avisar(i, n); await ref.collection('partes').doc(String(i)).set({ b: firebase.firestore.Blob.fromUint8Array(bytes.slice(i * PARTE, (i + 1) * PARTE)) }); }
    await ref.set({ nombre: x.nombre, tipo: x.tipo, tam: bytes.length, partes: n, autor: yo.uid, fecha: ahora() });
    return { id: ref.id, nombre: x.nombre, tipo: x.tipo, tam: bytes.length, ...(x.mini ? { mini: x.mini } : {}) };
  }
  async function traerArchivo(c, id) {
    const k = `${c}/${id}`;
    if (!archivosMem.has(k)) {
      archivosMem.set(k, (async () => {
        const ref = chats().doc(c).collection('archivos').doc(id), [a, s] = await Promise.all([ref.get(), ref.collection('partes').get()]);
        if (!a.exists) throw new Error('El archivo ya no existe.');
        const d = a.data(), partes = s.docs.sort((x, y) => +x.id - +y.id).map((x) => x.data().b.toUint8Array());
        return { ...d, blob: new Blob(partes, { type: d.tipo || 'application/octet-stream' }) };
      })());
      archivosMem.get(k).catch(() => archivosMem.delete(k));
    }
    return archivosMem.get(k);
  }

  // ------------------------------------------------------------ acciones
  // Los envíos van en fila: se puede seguir escribiendo mientras sube el anterior
  let cola = Promise.resolve();
  function enviar() {
    const t = $('chat-texto'); if (!t) return;
    const txt = t.value.replace(/\s+$/, '').replace(/^\s*\n/, ''), lote = pendientes.slice(), c = cid;
    if (!txt.trim() && !lote.length) return;
    t.value = ''; crecer(t); pendientes = []; pintarPend();
    cola = cola.then(() => mandar(c, txt, lote));
  }
  async function mandar(c, txt, lote) {
    try {
      const adj = [];
      for (const [k, p] of lote.entries()) { adj.push(await subir(c, p, (i, n) => aviso(`Subiendo ${k + 1} de ${lote.length}${n > 1 ? ` (${Math.round(100 * i / n)} %)` : ''}…`))); if (p.url) URL.revokeObjectURL(p.url); }
      const ref = chats().doc(c).collection('mensajes').doc(), resumen = txt.trim() ? STK.resumen(txt.trim()).slice(0, 120) : adj.length === 1 ? (adj[0].mini ? '📷 Foto' : `📎 ${adj[0].nombre}`) : `📎 ${adj.length} archivos`;
      const lote2 = db().batch();
      lote2.set(ref, { texto: txt.trim() ? txt : '', autor: yo.uid, nombre: yo.nombre, fecha: ahora(), adj, reac: {} });
      lote2.set(chats().doc(c), { ultimo: { texto: resumen, autor: yo.uid, nombre: yo.nombre, fecha: ahora(), stk: STK.de(txt) || '' } }, { merge: true });
      lote2.set(leidoRef(), { [c]: ahora() }, { merge: true });
      await lote2.commit();
      aviso('');
    } catch (e) {
      console.error(e);
      const t = $('chat-texto');
      if (cid === c && t && !t.value) { t.value = txt; crecer(t); pendientes = lote.concat(pendientes); pintarPend(); }
      aviso(e && e.code === 'permission-denied' ? 'Sin permiso: falta publicar las reglas del chat.' : 'No se pudo enviar. Intenta de nuevo.', true);
    }
  }
  function editar(id) { editando = id; pintarMensajes(); }
  async function guardarEdicion() {
    const t = $('chat-edit'), m = msjs.find((x) => x.id === editando); if (!t || !m) return;
    const v = t.value.trim(); editando = '';
    if (v && v !== m.texto) await chats().doc(cid).collection('mensajes').doc(m.id).update({ texto: v, editado: true });
    else pintarMensajes();
    const x = $('chat-texto'); if (x) x.focus();
  }
  async function borrar(id) {
    const m = msjs.find((x) => x.id === id); if (!m || !confirm('¿Eliminar este mensaje para todos?')) return;
    const r = chats().doc(cid);
    await r.collection('mensajes').doc(id).delete();
    for (const a of m.adj || []) { const ar = r.collection('archivos').doc(a.id); const s = await ar.collection('partes').get(); for (const d of s.docs) await d.ref.delete(); await ar.delete().catch(() => {}); }
  }
  async function reaccionar(id, e) {
    const m = msjs.find((x) => x.id === id); if (!m) return;
    const l = (m.reac || {})[e] || [], ya = l.includes(yo.uid);
    await chats().doc(cid).collection('mensajes').doc(id).update(new firebase.firestore.FieldPath('reac', e), ya ? firebase.firestore.FieldValue.arrayRemove(yo.uid) : firebase.firestore.FieldValue.arrayUnion(yo.uid));
  }
  async function verImagen(id, mid) {
    const v = $('chat-visor'), m = msjs.find((x) => x.id === mid), a = ((m && m.adj) || []).find((x) => x.id === id) || {};
    v.hidden = false;
    v.innerHTML = `<div class="ch-visor-cab"><b>${E(a.nombre || '')}</b><button type="button" class="ch-btn" data-bajar="${E(id)}">Descargar</button><button type="button" class="ch-btn" data-c="visor-cerrar">Cerrar</button></div><div class="ch-visor-img"><img src="${a.mini || ''}" alt=""></div>`;
    try { const f = await traerArchivo(cid, id), u = URL.createObjectURL(f.blob), i = v.querySelector('.ch-visor-img img'); if (i) { i.onload = () => setTimeout(() => URL.revokeObjectURL(u), 1000); i.src = u; } } catch (e) { aviso(e.message, true); }
  }
  async function bajar(id) {
    aviso('Descargando…');
    try { const f = await traerArchivo(cid, id); PY.bajar(f.blob, f.nombre); aviso(''); } catch (e) { aviso(e.message || 'No se pudo descargar.', true); }
  }
  async function conversar(uids, nombre = '', grupo = false) {
    uids = [...new Set([yo.uid, ...uids])];
    if (uids.length === 2 && !grupo) {
      const id = `d_${[...uids].sort().join('_')}`, r = chats().doc(id);
      if (!lista.some((c) => c.id === id)) await r.set({ tipo: 'directo', miembros: [...uids].sort(), nombres: Object.fromEntries(uids.map((u) => [u, persona(u).nombre || (u === yo.uid ? yo.nombre : '')])), creado_en: ahora(), creado_por: yo.uid }, { merge: true });
      return id;
    }
    const r = chats().doc();
    await r.set({ tipo: 'grupo', nombre: nombre || uids.filter((u) => u !== yo.uid).map((u) => persona(u).nombre.split(' ')[0]).join(', '), miembros: uids, creado_en: ahora(), creado_por: yo.uid });
    return r.id;
  }
  // Diálogo para elegir personas: chat privado, grupo nuevo o miembros de un grupo
  function elegirGente({ titulo, texto, grupo, nombre = '', marcados: ya = [], boton, salir = false }) {
    const otros = equipo.filter((p) => p.uid !== yo.uid);
    const d = document.createElement('dialog');
    d.className = 'ch-dlg';
    d.innerHTML = `<form method="dialog"><h3>${E(titulo)}</h3><p>${E(texto)}</p>
      ${grupo ? `<label class="ch-gnom">Nombre del grupo<input type="text" name="nombre" maxlength="60" placeholder="Ej.: Obra Planta Norte" value="${E(nombre)}"></label>` : ''}
      <input type="search" class="ch-buscar" placeholder="Buscar persona" aria-label="Buscar persona">
      <div class="ch-gente">${otros.map((p) => `<label data-n="${E(PR_norma(p.nombre))}"><input type="checkbox" value="${E(p.uid)}"${ya.includes(p.uid) ? ' checked' : ''}>${avatar(p.uid)}<span><b>${E(p.nombre)}</b><small>${E(p.cargo)}</small></span></label>`).join('')}</div>
      <small class="ch-cuenta"></small>
      <div class="ch-dlg-pie">${salir ? '<button value="salir" class="ch-btn peligro" formnovalidate>Salir del grupo</button>' : ''}<button value="no" class="ch-btn">Cancelar</button><button value="si" class="ch-btn prim" disabled>${E(boton)}</button></div></form>`;
    document.body.append(d);
    const marcados = () => [...d.querySelectorAll('.ch-gente input:checked')].map((x) => x.value);
    const revisar = () => {
      const n = marcados().length, si = d.querySelector('[value=si]');
      if (grupo) { d.querySelector('.ch-cuenta').textContent = `${n + 1} personas en el grupo (contándote)`; si.disabled = !n; }
      else { si.disabled = !n;d.querySelector('.ch-cuenta').textContent = n > 1 ? 'Con varias personas se crea un grupo.' : ''; }
    };
    d.addEventListener('change', revisar); revisar();
    d.querySelector('.ch-buscar').addEventListener('input', (ev) => { const q = PR_norma(ev.target.value); d.querySelectorAll('.ch-gente label').forEach((l) => { l.hidden = q && !l.dataset.n.includes(q); }); });
    d.showModal();
    setTimeout(() => { const f = d.querySelector(grupo ? '[name=nombre]' : '.ch-buscar'); if (f) f.focus(); }, 30);
    return new Promise((ok) => d.addEventListener('close', () => {
      const r = { accion: d.returnValue, sel: marcados(), nombre: ((d.querySelector('[name=nombre]') || {}).value || '').trim() };
      d.remove(); ok(r);
    }, { once: true }));
  }
  const sinEquipo = () => { if (equipo.some((p) => p.uid !== yo.uid)) return false; alert('Todavía no hay más personas del equipo. Créalas en Usuarios con el rol Equipo DISMELEC.'); return true; };
  async function nuevo(grupo = false) {
    if (sinEquipo()) return;
    const r = await elegirGente(grupo
      ? { titulo: 'Nuevo grupo', texto: 'Ponle un nombre y elige quiénes hacen parte. Tú quedas incluido.', grupo: true, boton: 'Crear grupo' }
      : { titulo: 'Nuevo chat', texto: 'Elige una persona para hablar en privado (o varias para un grupo).', boton: 'Iniciar chat' });
    if (r.accion !== 'si' || !r.sel.length) return;
    try { const id = await conversar(r.sel, r.nombre, grupo); await new Promise((ok) => setTimeout(ok, 250)); elegir(id); } catch (e) { console.error(e); alert('No se pudo crear el chat. ¿Ya se publicaron las reglas del chat en Firebase?'); }
  }
  // Cambiar nombre y miembros de un grupo, o salirse
  async function miembros() {
    const c = todas().find((x) => x.id === cid); if (!c || c.tipo !== 'grupo') return;
    const r = await elegirGente({ titulo: 'Miembros del grupo', texto: 'Marca quiénes hacen parte del grupo. Los que quites dejan de verlo.', grupo: true, nombre: c.nombre || '', marcados: c.miembros.filter((u) => u !== yo.uid), boton: 'Guardar', salir: true });
    if (r.accion === 'salir') {
      if (!confirm(`¿Salir del grupo «${c.nombre || 'Grupo'}»? Dejarás de ver sus mensajes.`)) return;
      const quedan = c.miembros.filter((u) => u !== yo.uid);
      await chats().doc(c.id).update(quedan.length ? { miembros: quedan } : { miembros: quedan, nombre: c.nombre || 'Grupo' });
      cid = ''; if (soltarMsj) { soltarMsj(); soltarMsj = null; } pintarVacio(); return;
    }
    if (r.accion !== 'si') return;
    const nuevos = [yo.uid, ...r.sel], nom = r.nombre || c.nombre || 'Grupo';
    const igual = nuevos.length === c.miembros.length && nuevos.every((u) => c.miembros.includes(u));
    if (igual && nom === c.nombre) return;
    await chats().doc(c.id).update(igual ? { nombre: nom } : { nombre: nom, miembros: nuevos });
    aviso('Grupo actualizado');
  }
  // Tarjeta de perfil: foto grande y lo que cada persona llenó en "Mi perfil"
  function verPerfil(uid) {
    const p = persona(uid); if (!p.nombre) return;
    const tel = String(p.telefono || '').replace(/[^\d+]/g, ''), wa = tel.replace(/^\+/, '').length === 10 ? `57${tel.replace(/^\+/, '')}` : tel.replace(/^\+/, '');
    const fila = (ic, t, v) => (v ? `<li><span aria-hidden="true">${ic}</span><div><small>${t}</small>${v}</div></li>` : '');
    const d = document.createElement('dialog'); d.className = 'ch-dlg ch-perfil';
    d.innerHTML = `<form method="dialog"><button value="x" class="ch-perfil-x" aria-label="Cerrar">×</button>
      <div class="ch-perfil-foto">${fotoOk(p.foto) ? `<img src="${p.foto}" alt="Foto de ${E(p.nombre)}">` : `<span>${E(_adminIniciales(p.nombre))}</span>`}<i class="ch-est ${estadoDe(uid)}"></i></div>
      <h3>${E(p.nombre)}${uid === yo.uid ? ' <small>(tú)</small>' : ''}</h3>
      <p class="ch-perfil-sub">${E([p.cargo, typeof PERM !== 'undefined' ? PERM.nombreRol(p.rolEquipo) : ''].filter(Boolean).join(' · '))}</p>
      <p class="ch-perfil-est"><i class="ch-est-txt ${estadoDe(uid)}"></i>${E(estadoTxt(uid))}</p>
      ${p.mensaje ? `<blockquote class="ch-perfil-msj">${E(p.mensaje)}</blockquote>` : ''}
      <ul class="ch-perfil-datos">${fila('🎓', 'Profesión', E(p.profesion))}${fila('🪪', 'Matrícula profesional', E(p.matricula))}${fila('✉️', 'Correo', p.email ? `<a href="mailto:${E(p.email)}">${E(p.email)}</a>` : '')}${fila('📱', 'Celular', tel ? `<a href="tel:${E(tel)}">${E(p.telefono)}</a> · <a href="https://wa.me/${E(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : '')}${fila('📍', 'Ciudad', E(p.ciudad))}</ul>
      <div class="ch-dlg-pie">${uid === yo.uid ? '<button value="editar" class="ch-btn">Editar mi perfil</button>' : '<button value="msj" class="ch-btn prim">Enviar mensaje</button>'}</div></form>`;
    document.body.append(d); d.showModal();
    d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); });
    d.addEventListener('close', () => {
      const v = d.returnValue; setTimeout(() => d.remove(), 0);
      if (v === 'msj') conversar([uid]).then((id) => setTimeout(() => { filtro = ''; $('chat-buscar').value = ''; elegir(id); }, 250)).catch((e) => { console.error(e); aviso('No se pudo abrir la conversación.', true); });
      if (v === 'editar') { const b = document.getElementById('admin-perfil-btn') || document.querySelector('[aria-controls="admin-perfil-caja"]'); if (b) b.click(); }
    }, { once: true });
  }
  function clic(ev) {
    const pf = ev.target.closest('[data-perfil]');
    if (pf && !pf.closest('.ch-gente')) { ev.preventDefault(); ev.stopPropagation(); verPerfil(pf.dataset.perfil); return; }
    const b = ev.target.closest('button,[data-chat]'); if (!b) { const em = $('chat-emojis'); if (em && !ev.target.closest('.ch-emojis')) em.hidden = true; return; }
    const x = b.dataset, fallo = (e) => { console.error(e); aviso(e && e.code === 'permission-denied' ? 'Sin permiso para esto.' : 'No se pudo completar.', true); };
    if (!x.c || x.c !== 'emojis') { const em = $('chat-emojis'); if (em && !b.closest('.ch-emojis')) em.hidden = true; }
    if (x.chat) { elegir(x.chat); return; }
    if (x.con) { conversar([x.con]).then((id) => setTimeout(() => { filtro = ''; $('chat-buscar').value = ''; elegir(id); }, 250)).catch(fallo); return; }
    if (x.quitar) { const k = pendientes.findIndex((p) => p.id === x.quitar); if (k >= 0) { const [p] = pendientes.splice(k, 1); if (p.url) URL.revokeObjectURL(p.url); } pintarPend(); return; }
    if (x.reac) { const [id, e] = x.reac.split('|'); reaccionar(id, e).catch(fallo); return; }
    if (x.editar) { editar(x.editar); return; }
    if (x.borrar) { borrar(x.borrar).catch(fallo); return; }
    if (x.ver) { verImagen(x.ver, x.mid); return; }
    if (x.bajar) { bajar(x.bajar); return; }
    ({
      sonido: () => { SONIDO.cambiar(); b.textContent = SONIDO.icono(); b.title = SONIDO.titulo(); b.setAttribute('aria-label', SONIDO.titulo()); },
      ampliar: () => { try { localStorage.setItem('dismelec-chat-completo', completo() ? 'no' : 'si'); } catch {} pintarAmpliar(); const t = $('chat-texto'); if (t) t.focus(); },
      cerrar, nuevo: () => nuevo().catch(fallo), grupo: () => nuevo(true).catch(fallo), enviar,
      miembros: () => miembros().catch((e) => { console.error(e); alert(e && e.code === 'permission-denied' ? 'Para cambiar los miembros falta publicar en Firebase la regla nueva del chat (firestore.rules).' : 'No se pudo actualizar el grupo.'); }),
      emojis: () => { const em = $('chat-emojis'); em.hidden = !em.hidden; },
      mas: () => { limite += POR_PAGINA; if (soltarMsj) soltarMsj(); escuchar(); },
      'edit-si': () => guardarEdicion().catch(fallo), 'edit-no': () => { editando = ''; pintarMensajes(); },
      'visor-cerrar': () => { $('chat-visor').hidden = true; },
    }[x.c] || (() => {}))();
  }

  return { iniciar, detener, abrir, cerrar };
})();
