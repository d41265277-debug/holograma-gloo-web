/* Intro de bienvenida · DYLAN HACK
   Tres luces (cian → azul → hielo) cruzando de lado a lado,
   animado con requestAnimationFrame + estela para que corra suave a cualquier refresco. */
(function () {
  'use strict';
  if (window.__dylanIntroReady) return;
  window.__dylanIntroReady = true;

  var PAL = [
    { c: [56, 205, 255], b: [150, 235, 255] },  /* 1 · Cian claro  */
    { c: [31, 124, 255], b: [120, 190, 255] },  /* 2 · Azul hondo  */
    { c: [120, 232, 255], b: [210, 248, 255] }  /* 3 · Hielo       */
  ];

  var PASS = 1100;     /* duración de cada pasada (ms) */
  var STEP = 850;      /* cada cuánto arranca la siguiente pasada (se pisan un poco) */
  var TITLE_AT = 1750; /* aparece el título */
  var END = 3500;      /* fin de la intro */

  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function ease(t) { return 0.75 * t + 0.25 * t * t * (3 - 2 * t); }

  var playing = false;

  function play(onDone) {
    if (playing) return;
    try {
      if (sessionStorage.getItem('gh_saltar_intro_v1') === '1') {
        sessionStorage.removeItem('gh_saltar_intro_v1');
        if (typeof onDone === 'function') onDone();
        return;
      }
    } catch (e) {}
    playing = true;

    var reduced = false;
    try {
      reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {}

    var root = document.createElement('div');
    root.id = 'dylan-intro';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Bienvenido a Dylan Hack');
    root.innerHTML =
      '<canvas class="di-cv"></canvas>' +
      '<div class="di-vignette"></div>' +
      '<div class="di-fps"><b>144</b> FPS</div>' +
      '<div class="di-stage">' +
        '<p class="di-kicker">BIENVENIDO A</p>' +
        '<h1 class="di-title"><span>DYLAN HACK</span></h1>' +
        '<div class="di-rule"></div>' +
        '<p class="di-sub">Taller de assets · <b>Unity</b></p>' +
      '</div>' +
      '<p class="di-skip">tocá para entrar</p>';

    document.body.appendChild(root);

    var stage = root.querySelector('.di-stage');
    var cv = root.querySelector('.di-cv');
    var ctx = cv.getContext('2d', { alpha: false });

    var W = 0, H = 0, dpr = 1, raf = 0, ended = false;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = root.clientWidth || window.innerWidth;
      H = root.clientHeight || window.innerHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#04070a';
      ctx.fillRect(0, 0, W, H);
    }

    function quad(cx, w, slant) {
      ctx.beginPath();
      ctx.moveTo(cx - w / 2 + slant, 0);
      ctx.lineTo(cx + w / 2 + slant, 0);
      ctx.lineTo(cx + w / 2 - slant, H);
      ctx.lineTo(cx - w / 2 - slant, H);
      ctx.closePath();
      ctx.fill();
    }

    function band(cx, w, slant, rgb, alpha) {
      var g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
      g.addColorStop(0, rgba(rgb, 0));
      g.addColorStop(0.34, rgba(rgb, alpha * 0.22));
      g.addColorStop(0.5, rgba(rgb, alpha));
      g.addColorStop(0.66, rgba(rgb, alpha * 0.22));
      g.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = g;
      quad(cx, w, slant);
    }

    function cleanup() {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', skip);
      root.removeEventListener('pointerdown', skip);
      if (root.parentNode) root.parentNode.removeChild(root);
      playing = false;
      if (typeof onDone === 'function') onDone();
    }

    function finish() {
      if (ended) return;
      ended = true;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      root.classList.add('di-out');
      setTimeout(cleanup, 600);
    }

    function skip() { finish(); }

    if (reduced) {
      root.querySelector('.di-stage').classList.add('di-on');
      root.classList.add('di-skip-on');
      setTimeout(finish, 500);
      return;
    }

    resize();
    window.addEventListener('resize', resize);
    root.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', skip);
    setTimeout(function () { root.classList.add('di-skip-on'); }, 700);

    var t0 = performance.now();
    var last = t0;
    var shown = false;

    function frame(now) {
      if (ended) return;
      var dt = now - last;
      last = now;
      if (dt > 100) dt = 100;
      var el = now - t0;

      /* estela: el fondo se desvanece un toque cada cuadro (independiente del refresco) */
      var fade = 1 - Math.exp(-dt / 70);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(4,7,10,' + fade.toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);

      for (var i = 0; i < 3; i++) {
        var st = i * STEP;
        var p = (el - st) / PASS;
        if (p <= 0 || p >= 1) continue;

        var col = PAL[i];
        var w = Math.max(W * 0.42, 340);
        var slant = H * 0.17;
        var left = (i % 2 === 0);
        var a = left ? (-w / 2 - slant) : (W + w / 2 + slant);
        var b = left ? (W + w / 2 + slant) : (-w / 2 - slant);
        var cx = a + (b - a) * ease(p);

        ctx.globalCompositeOperation = 'lighter';

        /* resplandor ancho */
        var halo = ctx.createLinearGradient(cx - w * 1.1, 0, cx + w * 1.1, 0);
        halo.addColorStop(0, rgba(col.c, 0));
        halo.addColorStop(0.5, rgba(col.c, 0.10));
        halo.addColorStop(1, rgba(col.c, 0));
        ctx.fillStyle = halo;
        quad(cx, w * 2.2, slant);

        /* cuerpo + núcleo de la pasada */
        band(cx, w, slant, col.c, 0.55);
        band(cx, w * 0.55, slant, col.c, 0.85);
        band(cx, w * 0.24, slant, col.b, 1);
        band(cx, w * 0.085, slant, [255, 255, 255], 0.9);
      }

      if (!shown && el >= TITLE_AT) {
        shown = true;
        stage.classList.add('di-on');
      }

      if (el >= END) { finish(); return; }
      raf = requestAnimationFrame(frame);
    }

    raf = requestAnimationFrame(frame);
  }

  window.DylanIntro = { play: play };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { play(); });
  } else {
    play();
  }
})();
