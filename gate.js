/* Acceso con key · DYLAN HACK */
(function () {
  'use strict';

  /* si otro sitio intenta incrustar el taller, se sale del marco */
  try {
    if (window.top !== window.self) { window.top.location = window.self.location; }
  } catch (e) {}

  var API = '/api';
  var COLL = 'licencias';
  var COLL_DEV = 'dispositivos';
  var COLL_ACC = 'acceso';
  var COLL_ARC = 'archivos';
  var OWNER_EMAIL = 'dueno@holotaller.local';
  var POLL_MS = 4000;

  var K_KEY = 'gh_key_v1';
  var K_ADMIN = 'gh_admin_v1';
  var K_DEV = 'gh_dev_v1';
  var K_AVISO = 'gh_aviso_v1';
  var K_SALTEO = 'gh_saltar_intro_v1';

  var DIAS = { '1d': 1, '7d': 7, '30d': 30, 'perm': 0 };
  var TIPO_TXT = { '1d': '1 día', '7d': '7 días', '30d': '30 días', 'perm': 'Permanente' };

  var $ = function (id) { return document.getElementById(id); };

  var gate = $('gate'), form = $('gate-form'), input = $('gate-key'),
      btn = $('gate-btn'), msg = $('gate-msg'),
      panel = $('panel'), panelList = $('panel-list'), panelNew = $('panel-new'),
      master = $('master'), masterForm = $('master-form'), masterInput = $('master-input'),
      masterMsg = $('master-msg'), masterBtn = $('master-btn');

  var appCargada = false;
  var expulsando = false;
  var recActual = null;
  var pieTxt = null;
  var timerVence = null, tickVence = null, checkVence = null;
  var vigilando = false;
  var credKey = null, credOwner = null;
  var recursos = null;
  var esRealtime = null;
  var canal = null;

  /* ── utilidades ───────────────────────────────────── */
  function limpiar(v) { return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function bonita(k) { return k.replace(/(.{5})(?=.)/g, '$1-'); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function azar15() {
    var abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var buf = new Uint32Array(15);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    var s = '';
    for (var i = 0; i < 15; i++) s += abc[buf[i] % abc.length];
    return s;
  }
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function fecha(ms) {
    try {
      var d = new Date(Number(ms));
      return pad(d.getDate()) + ' ' + MESES[d.getMonth()] + ' ' + d.getFullYear();
    } catch (e) { return ''; }
  }
  function fechaHora(ms) {
    try {
      var d = new Date(Number(ms));
      return fecha(ms) + ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    } catch (e) { return ''; }
  }
  function restante(ms) {
    var d = Number(ms) - Date.now();
    if (d <= 0) return '0s';
    var dias = Math.floor(d / 86400000);
    var hs = Math.floor((d % 86400000) / 3600000);
    var mi = Math.floor((d % 3600000) / 60000);
    var se = Math.floor((d % 60000) / 1000);
    if (dias >= 1) return dias + 'd ' + pad(hs) + 'h ' + pad(mi) + 'm ' + pad(se) + 's';
    if (hs >= 1) return hs + 'h ' + pad(mi) + 'm ' + pad(se) + 's';
    return mi + 'm ' + pad(se) + 's';
  }
  function decir(texto, ok) {
    msg.textContent = texto || '';
    msg.setAttribute('data-ok', ok ? '1' : '0');
  }
  function avisoYCerrarSesion(texto) {
    try {
      sessionStorage.setItem(K_AVISO, texto || '');
      sessionStorage.setItem(K_SALTEO, '1');
    } catch (e) {}
  }

  /* ── dispositivo (una key = un solo aparato) ──────── */
  function idDispositivo() {
    var d = null;
    try { d = localStorage.getItem(K_DEV); } catch (e) {}
    if (!d) {
      var buf = new Uint32Array(4);
      (window.crypto || window.msCrypto).getRandomValues(buf);
      d = Array.prototype.map.call(buf, function (n) {
        return ('00000000' + n.toString(16)).slice(-8);
      }).join('');
      try { localStorage.setItem(K_DEV, d); } catch (e) {}
    }
    return d;
  }

  function hashSimple(txt) {
    var h1 = 0x811c9dc5, h2 = 0x1000193;
    for (var i = 0; i < txt.length; i++) {
      h1 = (h1 ^ txt.charCodeAt(i)) >>> 0;
      h1 = Math.imul(h1, 16777619) >>> 0;
      h2 = (h2 + txt.charCodeAt(i) * (i + 1)) >>> 0;
    }
    return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
  }

  function hashDispositivo(k) {
    var txt = idDispositivo() + '|' + k;
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        return crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)).then(function (buf) {
          return Array.prototype.map.call(new Uint8Array(buf), function (b) {
            return ('0' + b.toString(16)).slice(-2);
          }).join('');
        });
      } catch (e) {}
    }
    return Promise.resolve('d' + hashSimple(txt));
  }

  /* El registro de dispositivo usa la propia key como id (15 chars).
     Así se consulta por id sin poder listar todas las keys desde fuera. */
  function verDispositivo(k) {
    return fetch(API + '/collections/' + COLL_DEV + '/records/' + k, { cache: 'no-store' })
      .then(function (r) {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('x');
        return r.json();
      });
  }

  function asegurarDispositivo(k) {
    return hashDispositivo(k).then(function (h) {
      var bloqueo = 'Esta key ya está activa en otro dispositivo. Cada key sirve para un solo teléfono.';
      return verDispositivo(k).then(function (rec) {
        if (rec) return rec.hash === h ? { ok: true } : { ok: false, texto: bloqueo };
        return fetch(API + '/collections/' + COLL_DEV + '/records', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: k, key: k, hash: h })
        }).then(function (r) {
          if (r.ok) return { ok: true };
          return verDispositivo(k).then(function (rec2) {
            if (rec2 && rec2.hash === h) return { ok: true };
            if (!rec2) return { ok: true };
            return { ok: false, texto: bloqueo };
          });
        });
      });
    }).catch(function () {
      return { ok: false, texto: 'No hay conexión. Probá de nuevo.' };
    });
  }

  /* ── validación de key ────────────────────────────── */
  function validarKey(raw) {
    var k = limpiar(raw);
    if (k.length !== 15) {
      return Promise.resolve({ ok: false, texto: 'La key tiene 15 caracteres. Revisala.' });
    }
    return fetch(API + '/collections/' + COLL + '/records/' + k, { cache: 'no-store' })
      .then(function (r) {
        if (r.status === 404) return { ok: false, texto: 'Esa key no existe.' };
        if (!r.ok) return { ok: false, texto: 'No se pudo verificar la key. Probá de nuevo.' };
        return r.json().then(function (rec) { return { ok: true, rec: rec }; });
      })
      .then(function (res) {
        if (!res.ok) return res;
        var rec = res.rec;
        if (rec.anulada) return { ok: false, texto: 'Esa key fue anulada.' };
        var v = Number(rec.vence || 0);
        if (v && v < Date.now()) return { ok: false, texto: 'Esa key venció el ' + fechaHora(v) + '.' };
        return asegurarDispositivo(k).then(function (dev) {
          if (!dev.ok) return dev;
          return { ok: true, rec: rec };
        });
      })
      .catch(function () {
        return { ok: false, texto: 'No hay conexión. Probá de nuevo.' };
      });
  }

  /* ── expulsar: al vencer o anular la key ──────────── */
  function cerrarRealtime() {
    if (esRealtime) { try { esRealtime.close(); } catch (e) {} esRealtime = null; }
  }

  function limpiarApp() {
    clearInterval(tickVence); clearTimeout(timerVence); clearInterval(checkVence);
    cerrarRealtime();
    try { if (window.DylanChat && window.DylanChat.desactivar) window.DylanChat.desactivar(); } catch (e) {}
    var root = $('root');
    if (root) root.innerHTML = '';
    Array.prototype.forEach.call(document.querySelectorAll('script[data-gh-app], style#gh-app-css, link#gh-app-css'), function (n) {
      try { n.remove(); } catch (e) {}
    });
    var pie = $('gh-pie');
    if (pie) pie.remove();
    pieTxt = null;
    recActual = null;
    recursos = null;
    appCargada = false;
  }

  function expulsar(texto) {
    if (expulsando) return;
    expulsando = true;
    var aviso = texto || 'Tu key ya no es válida. Ingresá una key nueva.';
    try { if (canal) canal.postMessage({ tipo: 'kick', texto: aviso }); } catch (e) {}
    try { localStorage.removeItem(K_KEY); } catch (e) {}
    avisoYCerrarSesion(aviso);
    limpiarApp();
    try { location.reload(); } catch (e) {}
  }

  /* ── recursos protegidos: solo se bajan con key activa o como dueño ── */
  function b64bytes(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function cargarRecursos() {
    if (recursos) return Promise.resolve(recursos);
    var base = API + '/collections/' + COLL_ARC + '/records';
    var qk = credKey ? ('&k=' + encodeURIComponent(credKey)) : '';
    var hdr = (!credKey && credOwner) ? { 'Authorization': credOwner } : {};

    return fetch(base + '?perPage=20&fields=id,nombre' + qk, { headers: hdr, cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('sin permiso');
        return r.json();
      })
      .then(function (data) {
        var idx = {};
        (data.items || []).forEach(function (it) { idx[it.nombre] = it.id; });
        function leer(nombre) {
          var id = idx[nombre];
          if (!id) return Promise.reject(new Error('falta ' + nombre));
          var url = base + '/' + id + (credKey ? ('?k=' + encodeURIComponent(credKey)) : '');
          return fetch(url, { headers: hdr, cache: 'no-store' })
            .then(function (r2) {
              if (!r2.ok) throw new Error('sin permiso');
              return r2.json();
            })
            .then(function (rec) { return rec.contenido || ''; });
        }
        return Promise.all([leer('app.js'), leer('engine.zip')]);
      })
      .then(function (arr) {
        recursos = { js: arr[0], engine: arr[1] };
        return recursos;
      });
  }

  function instalarCss(css) {
    if ($('gh-app-css')) return;
    var st = document.createElement('style');
    st.id = 'gh-app-css';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function instalarMotor(b64) {
    window.__ghEngineZip = b64;
    if (window.__ghFetchListo) return;
    window.__ghFetchListo = true;
    var orig = window.fetch ? window.fetch.bind(window) : null;
    if (!orig) return;
    window.fetch = function (input, init) {
      var url = '';
      try { url = (typeof input === 'string') ? input : ((input && input.url) || ''); } catch (e) {}
      if (/engine\.json(\?|$)/.test(url)) {
        try {
          var bytes = b64bytes(window.__ghEngineZip || '');
          return Promise.resolve(new Response(bytes, {
            status: 200,
            headers: { 'Content-Type': 'application/zip', 'Content-Length': String(bytes.length) }
          }));
        } catch (e) {}
      }
      return orig(input, init);
    };
  }

  /* ── desbloqueo ───────────────────────────────────── */
  function cargarApp() {
    if (appCargada) return;
    appCargada = true;
    cargarRecursos().then(function (a) {
      instalarMotor(a.engine);
      var blob = new Blob([a.js], { type: 'text/javascript' });
      var url = URL.createObjectURL(blob);
      var s = document.createElement('script');
      s.type = 'module';
      s.src = url;
      s.setAttribute('data-gh-app', '1');
      s.onerror = function () {
        expulsar('No se pudo cargar el taller. Probá de nuevo.');
      };
      document.head.appendChild(s);
    }).catch(function () {
      expulsar('No se pudo verificar tu acceso. Ingresá tu key de nuevo.');
    });
  }

  function textoPie(rec, v) {
    if (!v) return 'Key permanente · sin vencimiento';
    return 'Key activa · vence ' + fechaHora(v) + ' · falta ' + restante(v);
  }

  function pintarPie(rec) {
    if ($('gh-pie')) return;
    var pie = document.createElement('div');
    pie.id = 'gh-pie';
    pie.className = 'gh-pie';

    var sw = document.createElement('span');
    sw.className = 'pie-swatch';
    pie.appendChild(sw);

    var v = Number(rec && rec.vence || 0);
    var span = document.createElement('span');
    span.id = 'gh-pie-txt';
    span.innerHTML = '<b>' + textoPie(rec, v) + '</b>';
    pie.appendChild(span);
    pieTxt = span;

    if (localStorage.getItem(K_ADMIN)) {
      var pn = document.createElement('button');
      pn.type = 'button';
      pn.textContent = 'Panel';
      pn.addEventListener('click', function () { abrirPanel(); });
      pie.appendChild(pn);
    }

    var out = document.createElement('button');
    out.type = 'button';
    out.textContent = 'Salir';
    out.addEventListener('click', function () {
      try { localStorage.removeItem(K_KEY); } catch (e) {}
      location.reload();
    });
    pie.appendChild(out);
    document.body.appendChild(pie);
  }

  function refrescarPie() {
    if (!pieTxt || !recActual) return;
    var v = Number(recActual.vence || 0);
    pieTxt.innerHTML = '<b>' + textoPie(recActual, v) + '</b>';
    var pie = $('gh-pie');
    if (pie) {
      if (v && (v - Date.now()) < 60000) pie.classList.add('urgente');
      else pie.classList.remove('urgente');
    }
  }

  function revisarKey() {
    var k = null;
    try { k = localStorage.getItem(K_KEY); } catch (e) {}
    if (!k) return;
    fetch(API + '/collections/' + COLL + '/records/' + k, { cache: 'no-store' })
      .then(function (r) {
        if (r.status === 404) { expulsar('Tu key ya no es válida. Ingresá una key nueva.'); return null; }
        if (!r.ok) return null;
        return r.json();
      })
      .then(function (rec) {
        if (!rec) return;
        if (rec.anulada) { expulsar('Tu key fue anulada por el dueño.'); return; }
        var v = Number(rec.vence || 0);
        if (v && v <= Date.now()) {
          expulsar('Tu key venció el ' + fechaHora(v) + '. Ingresá una key nueva para entrar.');
          return;
        }
        var mismo = recActual && (
          Number(recActual.vence || 0) === Number(rec.vence || 0) && !!recActual.anulada === !!rec.anulada
        );
        recActual = rec;
        if (!mismo) vigilar();
      })
      .catch(function () {});
  }

  function conectarRealtime(k) {
    cerrarRealtime();
    if (!window.EventSource || !k) return;
    try {
      var es = new EventSource(API + '/realtime');
      esRealtime = es;
      es.addEventListener('PB_CONNECT', function (ev) {
        try {
          var d = JSON.parse(ev.data);
          fetch(API + '/realtime', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clientId: d.clientId, subscriptions: ['licencias/' + k] })
          }).catch(function () {});
        } catch (e) {}
      });
      es.addEventListener('licencias/' + k, function (ev) {
        try {
          var d = JSON.parse(ev.data);
          var rec = d.record || null;
          if (d.action === 'delete') { expulsar('Tu key ya no es válida. Ingresá una key nueva.'); return; }
          if (rec && rec.anulada) { expulsar('Tu key fue anulada por el dueño.'); return; }
          var v = Number(rec && rec.vence || 0);
          if (v && v <= Date.now()) {
            expulsar('Tu key venció el ' + fechaHora(v) + '. Ingresá una key nueva para entrar.');
            return;
          }
          if (rec) { recActual = rec; refrescarPie(); }
        } catch (e) {}
      });
    } catch (e) {
      esRealtime = null;
    }
  }

  function vigilar() {
    clearInterval(tickVence); clearTimeout(timerVence); clearInterval(checkVence);

    var v = Number(recActual && recActual.vence || 0);
    refrescarPie();

    tickVence = setInterval(function () {
      if (v && Date.now() >= v) {
        expulsar('Tu key venció el ' + fechaHora(v) + '. Ingresá una key nueva para entrar.');
        return;
      }
      refrescarPie();
    }, 1000);

    if (v) {
      var resta = v - Date.now();
      if (resta > 0 && resta < 2147483000) {
        timerVence = setTimeout(function () {
          expulsar('Tu key venció el ' + fechaHora(v) + '. Ingresá una key nueva para entrar.');
        }, resta + 300);
      }
    }

    checkVence = setInterval(revisarKey, POLL_MS);

    if (credKey) conectarRealtime(credKey);

    if (!vigilando) {
      vigilando = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && recActual) revisarKey();
      });
      window.addEventListener('focus', function () {
        if (recActual) revisarKey();
      });
      window.addEventListener('online', function () {
        if (recActual) revisarKey();
      });
      window.addEventListener('pageshow', function (ev) {
        if (ev && ev.persisted) {
          try { if (!localStorage.getItem(K_KEY)) { location.reload(); return; } } catch (e) {}
          revisarKey();
        }
      });
      window.addEventListener('storage', function (ev) {
        if (ev.key === K_KEY && !ev.newValue) {
          expulsar('Tu sesión se cerró. Ingresá tu key de nuevo.');
        }
      });
      try {
        if (window.BroadcastChannel) {
          canal = new BroadcastChannel('gh_dylan');
          canal.onmessage = function (ev) {
            var d = ev.data || {};
            if (d.tipo === 'kick') expulsar(d.texto || 'Tu key ya no es válida. Ingresá una key nueva.');
          };
        }
      } catch (e) {}
    }
  }

  function abrirApp(rec) {
    recActual = rec;
    document.documentElement.classList.add('gh-libre');
    gate.hidden = true;
    cargarApp();
    pintarPie(rec);
    vigilar();
    if (window.DylanChat) window.DylanChat.activar();
  }

  function bloquear() {
    try { localStorage.removeItem(K_KEY); } catch (e) {}
    document.documentElement.classList.remove('gh-libre');
    gate.hidden = false;
    var pie = $('gh-pie');
    if (pie) pie.remove();
    pieTxt = null;
    recActual = null;
    cerrarRealtime();
    if (window.DylanChat) window.DylanChat.desactivar();
  }

  /* ── entrada ──────────────────────────────────────── */
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var texto = input.value;
    if (!limpiar(texto)) { decir('Escribí tu key para entrar.'); input.focus(); return; }
    decir('', false);
    btn.disabled = true;
    btn.textContent = 'Verificando…';
    validarKey(texto).then(function (res) {
      btn.disabled = false;
      btn.textContent = 'Entrar';
      if (!res.ok) { decir(res.texto); input.focus(); input.select(); return; }
      var kk = limpiar(texto);
      try { localStorage.setItem(K_KEY, kk); } catch (e) {}
      credKey = kk;
      credOwner = null;
      decir('', true);
      abrirApp(res.rec);
    });
  });

  input.addEventListener('input', function () {
    if (msg.textContent) decir('');
  });

  $('gate-admin-link').addEventListener('click', function () {
    abrirPanel();
  });

  /* ── sesión del panel ─────────────────────────────── */
  function token() { return localStorage.getItem(K_ADMIN) || ''; }

  function cabeceras() {
    return { 'Content-Type': 'application/json', 'Authorization': token() };
  }

  function refrescarToken() {
    return fetch(API + '/collections/users/auth-refresh', {
      method: 'POST', headers: { 'Authorization': token() }
    }).then(function (r) {
      if (!r.ok) throw new Error('sin sesión');
      return r.json();
    }).then(function (d) {
      localStorage.setItem(K_ADMIN, d.token);
      return true;
    }).catch(function () {
      localStorage.removeItem(K_ADMIN);
      return false;
    });
  }

  function abrirPanel() {
    if (!token()) { pedirMaestra(); return; }
    refrescarToken().then(function (ok) {
      if (ok) mostrarPanel(); else pedirMaestra();
    });
  }

  function pedirMaestra() {
    master.hidden = false;
    masterMsg.textContent = '';
    masterInput.value = '';
    setTimeout(function () { masterInput.focus(); }, 30);
  }

  masterForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var clave = masterInput.value;
    if (!clave) { masterMsg.textContent = 'Escribí la key maestra.'; return; }
    masterMsg.textContent = '';
    masterBtn.disabled = true;
    masterBtn.textContent = 'Comprobando…';

    fetch(API + '/collections/users/auth-with-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: OWNER_EMAIL, password: clave })
    }).then(function (r) {
      if (!r.ok) throw new Error('no');
      return r.json();
    }).then(function (d) {
      localStorage.setItem(K_ADMIN, d.token);
      masterBtn.disabled = false;
      masterBtn.textContent = 'Abrir panel';
      master.hidden = true;
      masterInput.value = '';
      credOwner = d.token;
      credKey = null;
      /* la key maestra también abre el taller */
      if (!appCargada) abrirApp({ vence: 0 });
      if (window.DylanChat) window.DylanChat.revisarAdmin();
      mostrarPanel();
    }).catch(function () {
      masterBtn.disabled = false;
      masterBtn.textContent = 'Abrir panel';
      masterMsg.textContent = 'Key maestra incorrecta.';
      masterInput.focus();
      masterInput.select();
    });
  });

  $('master-cancel').addEventListener('click', function () {
    master.hidden = true;
  });

  /* ── panel ────────────────────────────────────────── */
  function mostrarPanel() {
    panel.hidden = false;
    if (panelNew) { panelNew.hidden = true; panelNew.innerHTML = ''; }
    document.body.style.overflow = 'hidden';
    cargarLista();
  }

  function cerrarPanel() {
    panel.hidden = true;
    document.body.style.overflow = '';
  }

  $('panel-close').addEventListener('click', cerrarPanel);

  $('panel-logout').addEventListener('click', function () {
    localStorage.removeItem(K_ADMIN);
    cerrarPanel();
    if (!localStorage.getItem(K_KEY)) {
      bloquear();
    }
    location.reload();
  });

  $('panel-refresh').addEventListener('click', function () { cargarLista(); });

  /* ── borrar anuladas/vencidas (mantener presionado) ── */
  var btnClear = $('panel-clear');

  function esMuerta(rec) {
    var v = Number(rec.vence || 0);
    return !!rec.anulada || (v > 0 && v < Date.now());
  }

  function borrarMuertas() {
    if (!btnClear || btnClear.disabled) return;
    var txt = btnClear.querySelector('.hold-txt');
    var original = txt ? txt.textContent : '';
    btnClear.disabled = true;
    if (txt) txt.textContent = 'Borrando…';

    var cab = cabeceras();
    fetch(API + '/collections/' + COLL + '/records?perPage=500&sort=-created&fields=id,vence,anulada',
      { headers: cab })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) { sesionVencida(); return null; }
        if (!r.ok) throw new Error('x');
        return r.json();
      })
      .then(function (data) {
        if (!data) return 0;
        var muertas = (data.items || []).filter(esMuerta);
        if (!muertas.length) return 0;
        var hechas = 0;
        var cadena = Promise.resolve();
        muertas.forEach(function (rec) {
          cadena = cadena.then(function () {
            return fetch(API + '/collections/' + COLL + '/records/' + rec.id, { method: 'DELETE', headers: cab })
              .then(function (r) { if (r.ok || r.status === 404) hechas++; })
              .catch(function () {})
              .then(function () {
                return fetch(API + '/collections/' + COLL_ACC + '/records/' + rec.id, { method: 'DELETE', headers: cab })
                  .catch(function () {});
              });
          });
        });
        return cadena.then(function () {
          /* limpiar también las vinculaciones de dispositivo de esas keys */
          return fetch(API + '/collections/' + COLL_DEV + '/records?perPage=500&fields=id,key', { headers: cab })
            .then(function (r) { return r.ok ? r.json() : { items: [] }; })
            .catch(function () { return { items: [] }; })
            .then(function (d2) {
              var ids = {};
              muertas.forEach(function (m) { ids[m.id] = 1; });
              var sobran = (d2.items || []).filter(function (d) { return ids[d.key]; });
              return Promise.all(sobran.map(function (d) {
                return fetch(API + '/collections/' + COLL_DEV + '/records/' + d.id, { method: 'DELETE', headers: cab })
                  .catch(function () {});
              }));
            })
            .then(function () { return hechas; });
        });
      })
      .then(function (n) {
        btnClear.disabled = false;
        if (txt) txt.textContent = n ? ('Borradas ' + n + ' ✓') : 'No había anuladas';
        cargarLista();
        setTimeout(function () { if (txt) txt.textContent = original; }, 2600);
      })
      .catch(function () {
        btnClear.disabled = false;
        if (txt) txt.textContent = 'No se pudo, probá otra vez';
        setTimeout(function () { if (txt) txt.textContent = original; }, 2600);
      });
  }

  if (btnClear) {
    var manteniendo = false, holdTimer = null;

    var bajar = function () {
      if (btnClear.disabled) return;
      manteniendo = true;
      btnClear.classList.add('holding');
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () {
        if (!manteniendo) return;
        manteniendo = false;
        btnClear.classList.remove('holding');
        borrarMuertas();
      }, 700);
    };
    var soltar = function () {
      manteniendo = false;
      clearTimeout(holdTimer);
      btnClear.classList.remove('holding');
    };

    btnClear.addEventListener('pointerdown', bajar);
    btnClear.addEventListener('pointerup', soltar);
    btnClear.addEventListener('pointerleave', soltar);
    btnClear.addEventListener('pointercancel', soltar);
    btnClear.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    btnClear.addEventListener('keydown', function (ev) {
      if (ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault();
        if (!manteniendo) bajar();
      }
    });
    btnClear.addEventListener('keyup', function (ev) {
      if (ev.key === ' ' || ev.key === 'Enter') soltar();
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('.panel-genbtn'), function (b) {
    b.addEventListener('click', function () {
      generar(b.getAttribute('data-tipo'), b);
    });
  });

  function generar(tipo, boton) {
    var dias = DIAS[tipo];
    if (dias === undefined) return;
    var id = azar15();
    var vence = dias ? (Date.now() + dias * 86400000) : 0;
    var datos = {
      id: id,
      tipo: tipo,
      dias: dias,
      vence: vence,
      anulada: false
    };
    boton.disabled = true;
    fetch(API + '/collections/' + COLL + '/records', {
      method: 'POST', headers: cabeceras(), body: JSON.stringify(datos)
    }).then(function (r) {
      boton.disabled = false;
      if (r.status === 401 || r.status === 403) { sesionVencida(); return false; }
      if (!r.ok) return r.json().then(function (e) { throw new Error('error'); }, function () { throw new Error('error'); });
      /* habilita la descarga de la app para esta key */
      return fetch(API + '/collections/' + COLL_ACC + '/records', {
        method: 'POST', headers: cabeceras(), body: JSON.stringify({ id: id, key: id })
      }).then(function () { return true; }, function () { return true; });
    }).then(function (ok) {
      if (ok === false) return;
      panelNew.hidden = false;
      panelNew.innerHTML = '';
      var code = document.createElement('code');
      code.textContent = bonita(id);
      var sp = document.createElement('span');
      sp.textContent = dias ? ('vence el ' + fechaHora(vence)) : 'permanente';
      var cp = document.createElement('button');
      cp.type = 'button'; cp.className = 'panel-mini'; cp.textContent = 'Copiar';
      cp.addEventListener('click', function () { copiar(bonita(id), cp); });
      panelNew.appendChild(code);
      panelNew.appendChild(sp);
      panelNew.appendChild(cp);
      cargarLista();
    }).catch(function () {
      boton.disabled = false;
      panelNew.hidden = false;
      panelNew.textContent = 'No se pudo generar la key. Probá de nuevo.';
    });
  }

  function sesionVencida() {
    localStorage.removeItem(K_ADMIN);
    cerrarPanel();
    pedirMaestra();
  }

  function copiar(texto, boton) {
    var listo = function () {
      var prev = boton.textContent;
      boton.textContent = 'Copiado';
      setTimeout(function () { boton.textContent = prev; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(listo, respaldo);
    } else respaldo();

    function respaldo() {
      var ta = document.createElement('textarea');
      ta.value = texto; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); listo(); } catch (e) {}
      ta.remove();
    }
  }

  function estadoDe(rec) {
    var v = Number(rec.vence || 0);
    if (rec.anulada) return { txt: 'Anulada', cls: 'muerta' };
    if (!v) return { txt: 'Permanente', cls: 'perm' };
    if (v < Date.now()) return { txt: 'Vencida', cls: 'muerta' };
    return { txt: 'Activa · falta ' + restante(v), cls: 'activa' };
  }

  function cargarLista() {
    panelList.innerHTML = '';
    var vacio = document.createElement('p');
    vacio.className = 'panel-empty';
    vacio.textContent = 'Cargando…';
    panelList.appendChild(vacio);

    var pLic = fetch(API + '/collections/' + COLL + '/records?perPage=100&sort=-created&fields=id,tipo,vence,anulada,created',
      { headers: cabeceras() })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) { sesionVencida(); return null; }
        if (!r.ok) throw new Error('x');
        return r.json();
      });

    var pDev = fetch(API + '/collections/' + COLL_DEV + '/records?perPage=500&fields=id,key',
      { headers: cabeceras() })
      .then(function (r) {
        if (!r.ok) return { items: [] };
        return r.json();
      })
      .catch(function () { return { items: [] }; });

    var pAcc = fetch(API + '/collections/' + COLL_ACC + '/records?perPage=100&fields=id',
      { headers: cabeceras() })
      .then(function (r) {
        if (!r.ok) return { items: [] };
        return r.json();
      })
      .catch(function () { return { items: [] }; });

    Promise.all([pLic, pDev, pAcc])
      .then(function (par) {
        var data = par[0];
        var devs = par[1] || { items: [] };
        var accs = par[2] || { items: [] };
        if (!data) return;
        panelList.innerHTML = '';
        var mapa = {};
        (devs.items || []).forEach(function (d) {
          if (!mapa[d.key]) mapa[d.key] = [];
          mapa[d.key].push(d.id);
        });
        var enAcceso = {};
        (accs.items || []).forEach(function (a) { enAcceso[a.id] = 1; });
        var items = data.items || [];
        /* mantener sincronizado el permiso de descarga con el estado de la key */
        items.forEach(function (rec) {
          var vv = Number(rec.vence || 0);
          var viva = !rec.anulada && !(vv && vv < Date.now());
          if (viva && !enAcceso[rec.id]) {
            fetch(API + '/collections/' + COLL_ACC + '/records', {
              method: 'POST', headers: cabeceras(), body: JSON.stringify({ id: rec.id, key: rec.id })
            }).catch(function () {});
          } else if (!viva && enAcceso[rec.id]) {
            fetch(API + '/collections/' + COLL_ACC + '/records/' + rec.id, {
              method: 'DELETE', headers: cabeceras()
            }).catch(function () {});
          }
        });
        if (!items.length) {
          var p = document.createElement('p');
          p.className = 'panel-empty';
          p.textContent = 'Todavía no generaste ninguna key.';
          panelList.appendChild(p);
          return;
        }
        items.forEach(function (rec) {
          panelList.appendChild(fila(rec, mapa[rec.id] || []));
        });
      })
      .catch(function () {
        panelList.innerHTML = '';
        var p = document.createElement('p');
        p.className = 'panel-empty';
        p.textContent = 'No se pudo cargar la lista.';
        panelList.appendChild(p);
      });
  }

  function fila(rec, idsDev) {
    var row = document.createElement('div');
    row.className = 'panel-row';

    var code = document.createElement('code');
    code.textContent = bonita(rec.id);
    row.appendChild(code);

    var est = estadoDe(rec);
    var estado = document.createElement('span');
    estado.className = 'estado ' + est.cls;
    estado.textContent = est.txt;
    row.appendChild(estado);

    var fe = document.createElement('span');
    fe.className = 'fecha';
    fe.textContent = rec.vence ? ('vence el ' + fechaHora(rec.vence)) : 'sin vencimiento';
    row.appendChild(fe);

    var dv = document.createElement('span');
    dv.className = 'fecha';
    dv.textContent = idsDev.length ? 'vinculada a ' + idsDev.length + ' dispositivo' + (idsDev.length === 1 ? '' : 's') : 'sin vincular a ningún dispositivo';
    row.appendChild(dv);

    var ac = document.createElement('span');
    ac.className = 'acciones';
    var cp = document.createElement('button');
    cp.type = 'button'; cp.className = 'panel-mini'; cp.textContent = 'Copiar';
    cp.addEventListener('click', function () { copiar(bonita(rec.id), cp); });
    ac.appendChild(cp);

    if (!rec.anulada) {
      var an = document.createElement('button');
      an.type = 'button'; an.className = 'panel-mini'; an.textContent = 'Anular';
      an.style.marginLeft = '8px';
      an.addEventListener('click', function () {
        an.disabled = true;
        fetch(API + '/collections/' + COLL + '/records/' + rec.id, {
          method: 'PATCH', headers: cabeceras(), body: JSON.stringify({ anulada: true })
        }).then(function (r) {
          an.disabled = false;
          if (r.status === 401 || r.status === 403) { sesionVencida(); return; }
          if (r.ok) {
            fetch(API + '/collections/' + COLL_ACC + '/records/' + rec.id, {
              method: 'DELETE', headers: cabeceras()
            }).catch(function () {});
            cargarLista();
          }
        }).catch(function () { an.disabled = false; });
      });
      ac.appendChild(an);
    }

    if (idsDev.length) {
      var lib = document.createElement('button');
      lib.type = 'button'; lib.className = 'panel-mini'; lib.textContent = 'Liberar dispositivo';
      lib.style.marginLeft = '8px';
      lib.addEventListener('click', function () {
        lib.disabled = true;
        Promise.all(idsDev.map(function (id) {
          return fetch(API + '/collections/' + COLL_DEV + '/records/' + id, {
            method: 'DELETE', headers: cabeceras()
          });
        })).then(function () {
          cargarLista();
        }).catch(function () { lib.disabled = false; });
      });
      ac.appendChild(lib);
    }

    row.appendChild(ac);
    return row;
  }

  /* ── arranque ─────────────────────────────────────── */
  (function arrancar() {
    var aviso = '';
    try {
      aviso = sessionStorage.getItem(K_AVISO) || '';
      sessionStorage.removeItem(K_AVISO);
    } catch (e) {}

    var guardada = null;
    try { guardada = localStorage.getItem(K_KEY); } catch (e) {}

    if (!guardada) {
      if (aviso) decir(aviso);
      return;
    }
    validarKey(guardada).then(function (res) {
      if (!res.ok) {
        bloquear();
        decir(res.texto);
        return;
      }
      credKey = guardada;
      credOwner = null;
      abrirApp(res.rec);
    });
  })();
})();
