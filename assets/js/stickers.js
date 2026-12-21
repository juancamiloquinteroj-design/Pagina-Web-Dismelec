// DISMELEC -- emojis y stickers compartidos por los chats (equipo y clientes).
// Un sticker viaja como texto "[sticker:id]": así entra en las reglas de
// Firestore que ya existen (solo aceptan `texto`) y no hay que publicar nada.
const STK = (() => {
  const LISTA = [
    ['saludo', 'Hola'], ['pulgar-planos', 'Listo'], ['ok-checklist', 'Todo en orden'],
    ['pulgar-medidor', 'Medición OK'], ['celebrando', '¡Lo logramos!'], ['senalando', 'Cuento contigo'],
    ['pensando', 'Déjame pensar'], ['atento', 'Ojo con esto'], ['brazos-cruzados', 'Esperando'],
    ['idea', '¡Tengo una idea!'], ['explicando', 'Te explico'], ['doble-pulgar', '¡Excelente!'],
    ['confundido', 'No entiendo'], ['uy', '¡Uy, se me olvidó!'], ['paz', 'Paz y amor'],
    ['pinza', 'Midiendo corriente'], ['revisando-planos', 'Revisando planos'], ['peligro', '¡Cuidado, peligro eléctrico!'],
    ['caja-herramientas', 'Listo para la obra'], ['midiendo', 'Tomando medidas'], ['radio', 'En comunicación'],
  ];
  const NOMBRE = Object.fromEntries(LISTA);
  const EMOJIS = {
    'Caras': '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😜 🤪 🤗 🤭 🤔 🤐 😐 😑 😶 🙄 😏 😬 😌 😴 😷 🤒 🤯 🥳 😎 🤓 🧐 😕 😟 😮 😲 😳 🥺 😢 😭 😱 😩 😤 😡 🤬 👀',
    'Gestos': '👍 👎 👌 ✌️ 🤞 🤙 👋 👏 🙌 🙏 💪 🤝 ✍️ 👉 👈 👆 👇 ☝️ ✋ 🫡',
    'Trabajo': '⚡ 🔌 💡 🔋 🔧 🔨 🛠️ ⚙️ 🏗️ 👷 🦺 🚧 📐 📏 📊 📈 📉 📋 📌 📎 📁 📄 📝 📅 ⏰ ✅ ❌ ⚠️ ❗ ❓ 💰 🚚 🏭 🏠 ☀️ 🌧️',
    'Otros': '❤️ 🧡 💛 💚 💙 💜 🖤 🔥 ⭐ 🌟 ✨ 🎉 🎊 🏆 🥇 ☕ 🍕 🎂 🎁 💯 🆗 🆕 🔝',
  };
  const RE = /^\[sticker:([a-z-]+)\]$/;
  const de = (t) => { const m = RE.exec(String(t || '').trim()); return m && NOMBRE[m[1]] ? m[1] : ''; };
  const codigo = (id) => `[sticker:${id}]`;
  const img = (id) => `<img class="stk-img" src="assets/img/stickers/${id}.webp" alt="Sticker: ${NOMBRE[id]}" title="${NOMBRE[id]}" width="120" height="120" loading="lazy">`;
  const resumen = (t) => (de(t) ? '🖼️ Sticker' : t);

  const panelHtml = () => `<div class="stk-tabs" role="tablist"><button type="button" class="act" data-stk-tab="e" role="tab" aria-selected="true">😊 Emojis</button><button type="button" data-stk-tab="s" role="tab" aria-selected="false">Stickers</button></div>
    <div class="stk-e">${Object.entries(EMOJIS).map(([t, l]) => `<h4>${t}</h4><div>${l.split(' ').map((e) => `<button type="button" data-stk-e="${e}">${e}</button>`).join('')}</div>`).join('')}</div>
    <div class="stk-s" hidden>${LISTA.map(([id, n]) => `<button type="button" data-stk-s="${id}" title="Enviar «${n}»" aria-label="Enviar sticker ${n}"><img src="assets/img/stickers/${id}.webp" alt="" width="84" height="84" loading="lazy"></button>`).join('')}</div>`;

  // El panel lleva _stk = {campo: () => textarea, sticker: (id) => …}
  function poner(t, e) {
    if (!t) return;
    const a = t.selectionStart ?? t.value.length, b = t.selectionEnd ?? a;
    t.value = t.value.slice(0, a) + e + t.value.slice(b);
    t.focus(); t.selectionStart = t.selectionEnd = a + e.length;
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }
  document.addEventListener('click', (ev) => {
    const p = ev.target.closest('.stk-panel');
    if (!p) { // clic afuera: se cierran los paneles flotantes
      if (!ev.target.closest('.stk-btn')) document.querySelectorAll('.stk-flot:not([hidden])').forEach((x) => { x.hidden = true; });
      return;
    }
    const b = ev.target.closest('button'); if (!b || !p._stk) return;
    if (b.dataset.stkTab) {
      const s = b.dataset.stkTab === 's';
      p.querySelector('.stk-e').hidden = s; p.querySelector('.stk-s').hidden = !s;
      p.querySelectorAll('[data-stk-tab]').forEach((x) => { const si = x === b; x.classList.toggle('act', si); x.setAttribute('aria-selected', String(si)); });
    } else if (b.dataset.stkE) poner(p._stk.campo(), b.dataset.stkE);
    else if (b.dataset.stkS) { if (p.classList.contains('stk-flot')) p.hidden = true; p._stk.sticker(b.dataset.stkS); }
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') document.querySelectorAll('.stk-flot:not([hidden])').forEach((x) => { x.hidden = true; }); });

  function preparar(panel, campo, sticker) { panel.innerHTML = panelHtml(); panel._stk = { campo, sticker }; return panel; }

  // Botón 😊 + panel para un formulario de chat (.py-escribir).
  // enviar(texto) devuelve una promesa; el error se muestra en el .py-error vecino.
  function conectar(form, enviar) {
    if (!form || form.querySelector('.stk-btn')) return;
    const t = form.querySelector('textarea'), env = form.querySelector('button:not([type=button])');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'stk-btn'; btn.title = 'Emojis y stickers'; btn.setAttribute('aria-label', 'Emojis y stickers'); btn.textContent = '😊';
    const panel = preparar(document.createElement('div'), () => t, async (id) => {
      const err = form.parentNode.querySelector('.py-error');
      if (err) err.textContent = '';
      try { await enviar(codigo(id)); } catch (e) {
        console.error('Sticker no enviado:', e);
        if (err) err.textContent = `No se pudo enviar el sticker (${(e && (e.code || e.message)) || 'error'}). Inténtalo de nuevo.`;
      }
      t.focus();
    });
    panel.className = 'stk-panel stk-flot'; panel.hidden = true;
    btn.addEventListener('click', () => { panel.hidden = !panel.hidden; });
    form.insertBefore(btn, env); form.appendChild(panel);
  }

  return { LISTA, EMOJIS, de, codigo, img, resumen, preparar, conectar };
})();
