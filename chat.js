/* Chat en vivo · DYLAN HACK */
(function () {
  'use strict';

  var API = '/api';
  var COLL = 'chat';
  var K_KEY = 'gh_key_v1';
  var K_ADMIN = 'gh_admin_v1';
  var MAX = 400;
  var CADA = 2500;

  var activo = false, soyAdmin = false, miUid = '';
  var abierto = false, enviando = false;
  var msgs = [], vistos = {}, noLeidos = 0;
  var timer = null, refrescando = false;
  var fab, unread, box, lista, form, input, sendBtn, vacio;

  function limpiar(v) { return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function uidDe(k) {
    var h = 0x811c9dc5;
    for (var i = 0; i < k.length; i++) {
      h ^= k.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  function fechaDe(iso) {
    var d = new Date(String(iso || '').replace(' ', 'T'));
    return isNaN(d.getTime()) ? null : d;
  }
  function horaDe(iso) {
    var d = fechaDe(iso);
    return d ? (pad(d.getHours()) + ':' + pad(d.getMinutes())) : '';
  }

  function token() { return localStorage.getItem(K_ADMIN) || ''; }

  /* ── construir interfaz ───────────────────────────── */
  function construir() {
    fab = document.createElement('button');
    fab.type = 'button';
    fab.id = 'chat-fab';
    fab.className = 'chat-fab';
    fab.setAttribute('aria-label', 'Abrir chat');
    var ico = document.createElement('span');
    ico.className = 'chat-fab-ico';
    ico.textContent = '💬';
    var dot = document.createElement('span');
    dot.className = 'chat-fab-dot';
    var txt = document.createElement('span');
    txt.textContent = 'Chat';
    unread = document.createElement('span');
    unread.id = 'chat-unread';
    unread.className = 'chat-unread';
    unread.hidden = true;
    fab.appendChild(ico);
    fab.appendChild(dot);
    fab.appendChild(txt);
    fab.appendChild(unread);
    fab.addEventListener('click', function () {
      if (abierto) cerrar(); else abrir();
    });
    document.body.appendChild(fab);

    box = document.createElement('div');
    box.id = 'chat-box';
    box.className = 'chat-box';
    box.hidden = true;

    var head = document.createElement('div');
    head.className = 'chat-head';
    var hleft = document.createElement('div');
    var kick = document.createElement('p');
    kick.className = 'chat-kicker';
    kick.textContent = 'Sala en vivo';
    var tit = document.createElement('h3');
    tit.className = 'chat-title';
    tit.textContent = 'Chat del taller';
    hleft.appendChild(kick);
    hleft.appendChild(tit);
    var bx = document.createElement('button');
    bx.type = 'button';
    bx.className = 'chat-x';
    bx.setAttribute('aria-label', 'Cerrar chat');
    bx.textContent = '✕';
    bx.addEventListener('click', cerrar);
    head.appendChild(hleft);
    head.appendChild(bx);
    box.appendChild(head);

    lista = document.createElement('div');
    lista.className = 'chat-msgs';
    lista.setAttribute('role', 'log');
    box.appendChild(lista);

    vacio = document.createElement('p');
    vacio.className = 'chat-vacio';
    vacio.textContent = 'Todavía no hay mensajes. Escribí algo para arrancar.';

    form = document.createElement('form');
    form.className = 'chat-form';
    form.setAttribute('autocomplete', 'off');
    input = document.createElement('input');
    input.id = 'chat-input';
    input.className = 'chat-input';
    input.type = 'text';
    input.maxLength = MAX;
    input.placeholder = 'Escribí un mensaje…';
    input.setAttribute('autocomplete', 'off');
    sendBtn = document.createElement('button');
    sendBtn.id = 'chat-send';
    sendBtn.className = 'chat-send';
    sendBtn.type = 'submit';
    sendBtn.textContent = 'Enviar';
    form.appendChild(input);
    form.appendChild(sendBtn);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      enviar();
    });
    box.appendChild(form);

    document.body.appendChild(box);
  }

  function abrir() {
    if (!activo) return;
    abierto = true;
    box.hidden = false;
    fab.hidden = true;
    noLeidos = 0;
    pintarUnread();
    refrescar(true);
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 40);
  }

  function cerrar() {
    abierto = false;
    if (box) box.hidden = true;
    if (fab) fab.hidden = false;
  }

  function pintarUnread() {
    if (!unread) return;
    if (noLeidos > 0) {
      unread.textContent = noLeidos > 99 ? '99+' : String(noLeidos);
      unread.hidden = false;
    } else {
      unread.hidden = true;
    }
  }

  /* ── admin ────────────────────────────────────────── */
  function revisarAdmin() {
    var t = token();
    if (!t) { soyAdmin = false; return Promise.resolve(false); }
    if (!window.fetch) return Promise.resolve(false);
    return fetch(API + '/collections/users/auth-refresh', {
      method: 'POST', headers: { 'Authorization': t }
    }).then(function (r) {
      if (!r.ok) throw new Error('x');
      return r.json();
    }).then(function (d) {
      try { localStorage.setItem(K_ADMIN, d.token); } catch (e) {}
      soyAdmin = true;
      pintarLista();
      return true;
    }).catch(function () {
      soyAdmin = false;
      pintarLista();
      return false;
    });
  }

  /* ── leer mensajes ────────────────────────────────── */
  function refrescar(forzarAbajo) {
    if (!activo || refrescando) return Promise.resolve();
    refrescando = true;
    return fetch(API + '/collections/' + COLL + '/records?perPage=100&sort=created', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); })
      .then(function (d) {
        var items = (d && d.items) || [];
        var nuevos = 0;
        var primera = msgs.length === 0;
        items.forEach(function (m) {
          if (!vistos[m.id]) {
            vistos[m.id] = true;
            if (!primera && !abierto && !esMio(m)) nuevos++;
          }
        });
        msgs = items;
        if (nuevos > 0) {
          noLeidos += nuevos;
          pintarUnread();
        }
        var abajo = false;
        if (lista) {
          var faltan = lista.scrollHeight - lista.scrollTop - lista.clientHeight;
          abajo = forzarAbajo || primera || faltan < 60;
        }
        pintarLista();
        if (abajo) {
          lista.scrollTop = lista.scrollHeight;
        }
      })
      .catch(function () {})
      .then(function () { refrescando = false; });
  }

  function esMio(m) {
    if (!m) return false;
    if (m.es_admin && soyAdmin) return true;
    return miUid && m.uid === miUid && !m.es_admin;
  }

  function pintarLista() {
    if (!lista) return;
    lista.innerHTML = '';
    if (!msgs.length) {
      lista.appendChild(vacio);
      return;
    }
    msgs.forEach(function (m) {
      var item = document.createElement('div');
      item.className = 'chat-item ' + (esMio(m) ? 'mia' : 'otro') + (m.es_admin ? ' admin' : '');

      var bur = document.createElement('div');
      bur.className = 'chat-burbuja';
      bur.textContent = m.texto || '';
      item.appendChild(bur);

      var pie = document.createElement('div');
      pie.className = 'chat-pie';

      if (m.es_admin) {
        var badge = document.createElement('span');
        badge.className = 'chat-badge-admin';
        badge.textContent = 'admin';
        pie.appendChild(badge);
      } else {
        var nom = document.createElement('span');
        var u = String(m.uid || '');
        nom.textContent = 'Usuario' + (u ? ' ' + u.slice(0, 4) : '');
        pie.appendChild(nom);
      }

      var h = document.createElement('span');
      h.textContent = horaDe(m.created);
      pie.appendChild(h);

      if (soyAdmin) {
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'chat-del';
        del.title = 'Borrar mensaje';
        del.textContent = '✕';
        del.addEventListener('click', function () { borrar(m.id, del); });
        pie.appendChild(del);
      }

      item.appendChild(pie);
      lista.appendChild(item);
    });
  }

  /* ── enviar ───────────────────────────────────────── */
  function enviar() {
    if (enviando) return;
    var texto = input.value.replace(/\s+$/g, '').replace(/^\s+/, '');
    if (!texto) { input.focus(); return; }
    if (texto.length > MAX) texto = texto.slice(0, MAX);

    enviando = true;
    sendBtn.disabled = true;
    sendBtn.textContent = '…';

    var headers = { 'Content-Type': 'application/json' };
    if (soyAdmin && token()) headers['Authorization'] = token();

    var cuerpo = { texto: texto, es_admin: !!soyAdmin, uid: miUid };

    fetch(API + '/collections/' + COLL + '/records', {
      method: 'POST', headers: headers, body: JSON.stringify(cuerpo)
    }).then(function (r) {
      if (r.ok) return r.json();
      if (soyAdmin && (r.status === 401 || r.status === 403)) {
        return revisarAdmin().then(function (ok) {
          if (!ok) throw new Error('sesion');
          return fetch(API + '/collections/' + COLL + '/records', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo)
          }).then(function (r2) { if (!r2.ok) throw new Error('x'); return r2.json(); });
        });
      }
      throw new Error('x');
    }).then(function () {
      input.value = '';
      enviando = false;
      sendBtn.disabled = false;
      sendBtn.textContent = 'Enviar';
      return refrescar(true);
    }).catch(function (e) {
      enviando = false;
      sendBtn.disabled = false;
      sendBtn.textContent = 'Enviar';
      input.placeholder = e && e.message === 'sesion'
        ? 'Tu sesión de dueño venció. Volvé a entrar al panel.'
        : 'No se pudo enviar. Probá de nuevo.';
      setTimeout(function () { input.placeholder = 'Escribí un mensaje…'; }, 2600);
    });
  }

  function borrar(id, boton) {
    boton.disabled = true;
    fetch(API + '/collections/' + COLL + '/records/' + id, {
      method: 'DELETE', headers: { 'Authorization': token() }
    }).then(function (r) {
      if (!r.ok) throw new Error('x');
      return refrescar(false);
    }).catch(function () { boton.disabled = false; });
  }

  /* ── activar / desactivar ─────────────────────────── */
  function activar() {
    if (activo) return;
    activo = true;
    var k = '';
    try { k = limpiar(localStorage.getItem(K_KEY) || ''); } catch (e) {}
    miUid = k ? uidDe(k) : 'dueno0';
    construir();
    revisarAdmin();
    refrescar(true);
    timer = setInterval(function () {
      if (document.hidden) return;
      refrescar(false);
    }, CADA);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && activo) refrescar(false);
    });
  }

  function desactivar() {
    activo = false;
    if (timer) { clearInterval(timer); timer = null; }
    if (fab && fab.parentNode) fab.parentNode.removeChild(fab);
    if (box && box.parentNode) box.parentNode.removeChild(box);
    fab = box = null;
    abierto = false;
  }

  window.DylanChat = {
    activar: activar,
    desactivar: desactivar,
    revisarAdmin: revisarAdmin,
    abrir: function () { if (!activo) activar(); abrir(); }
  };
})();
