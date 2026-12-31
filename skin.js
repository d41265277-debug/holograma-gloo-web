/* Piel azul noche · arma la barra, el menú lateral y el hero · DYLAN HACK */
(function () {
  'use strict';
  if (window.__dhSkinReady) return;
  window.__dhSkinReady = true;

  var ICON = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.6 12 3l9 7.6V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    mods: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/></svg>',
    mesa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0L8 8m4-4 4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>',
    out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 7 5 5-5 5"/><path d="M13 17h6"/></svg>',
    guia: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 18.5z"/><path d="M8 7h8M8 11h8"/></svg>',
    soporte: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/></svg>'
  };

  var CROWN = '<svg class="dh-side-crown" viewBox="0 0 64 64" aria-hidden="true">' +
    '<defs><linearGradient id="dhCg" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#eafaff"/><stop offset=".5" stop-color="#6fdcff"/><stop offset="1" stop-color="#1b7dff"/>' +
    '</linearGradient></defs>' +
    '<path d="M7 47 3 17l15 11L32 6l14 22 15-11-4 30z" fill="url(#dhCg)" fill-opacity=".85" stroke="#bff0ff" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<path d="M9 51h46" stroke="#9deeff" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="32" cy="11" r="3" fill="#eafaff"/><circle cx="7" cy="19" r="2.4" fill="#c9f4ff"/><circle cx="57" cy="19" r="2.4" fill="#c9f4ff"/>' +
    '</svg>';

  var built = false;

  function makeSide() {
    var side = document.createElement('aside');
    side.id = 'dh-side';
    side.className = 'dh-side';
    side.setAttribute('aria-label', 'Menú');
    side.innerHTML =
      '<div class="dh-side-brand">' + CROWN +
      '<div><b>DYLAN <em>HACK</em></b><small>Panel · v1.0</small></div></div>' +
      '<nav class="dh-nav">' +
      '<a data-go="inicio" class="active">' + ICON.home + 'Inicio</a>' +
      '<a data-go="modulos">' + ICON.mods + 'Módulos</a>' +
      '<a data-go="mesa">' + ICON.mesa + 'Mesa de trabajo</a>' +
      '<a data-go="salida">' + ICON.out + 'Salida</a>' +
      '<a data-go="guia">' + ICON.guia + 'Guía rápida</a>' +
      '<a data-go="soporte">' + ICON.soporte + 'Soporte</a>' +
      '</nav>' +
      '<div class="dh-side-foot">Taller local · assets Unity</div>';
    document.body.appendChild(side);

    side.addEventListener('click', function (ev) {
      var a = ev.target.closest ? ev.target.closest('a[data-go]') : null;
      if (!a) return;
      ev.preventDefault();
      go(a.getAttribute('data-go'));
      setActive(a);
      document.body.classList.remove('dh-menu-open');
    });
    return side;
  }

  function setActive(a) {
    var all = document.querySelectorAll('#dh-side .dh-nav a');
    for (var i = 0; i < all.length; i++) all[i].classList.remove('active');
    if (a) a.classList.add('active');
  }

  function scrollToEl(el) {
    if (!el) return;
    var top = el.getBoundingClientRect().top + window.pageYOffset - 76;
    window.scrollTo({ top: top < 0 ? 0 : top, behavior: 'smooth' });
  }

  function go(what) {
    if (what === 'inicio') { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (what === 'modulos') { scrollToEl(document.getElementById('modulos-titulo')); return; }
    if (what === 'mesa') { scrollToEl(document.querySelector('#root aside')); return; }
    if (what === 'salida') { scrollToEl(document.querySelector('#root section[aria-live="polite"]')); return; }
    if (what === 'guia') { scrollToEl(document.getElementById('guia')); return; }
    if (what === 'soporte') {
      var fab = document.getElementById('chat-fab');
      var box = document.getElementById('chat-box');
      if (box && box.hidden === false) return;
      if (fab && !fab.hidden) { fab.click(); return; }
      if (box) box.hidden = false;
      if (fab) fab.hidden = true;
    }
  }

  function makeBurger() {
    var b = document.createElement('button');
    b.id = 'dh-burger';
    b.className = 'dh-burger';
    b.type = 'button';
    b.setAttribute('aria-label', 'Menú');
    b.innerHTML = '<span></span><span></span><span></span>';
    document.body.appendChild(b);

    b.addEventListener('click', function () {
      var desktop = window.matchMedia && window.matchMedia('(min-width:1024px)').matches;
      if (desktop) document.documentElement.classList.toggle('dh-side-off');
      else document.body.classList.toggle('dh-menu-open');
    });
  }

  function makeOverlay() {
    var o = document.createElement('div');
    o.className = 'dh-overlay';
    o.addEventListener('click', function () { document.body.classList.remove('dh-menu-open'); });
    document.body.appendChild(o);
  }

  function makeHero() {
    var hero = document.createElement('section');
    hero.id = 'dh-hero';
    hero.className = 'dh-hero';
    hero.innerHTML =
      '<div class="dh-hero-rings" aria-hidden="true"></div>' +
      '<img class="dh-crown" src="/crown.png" alt="" aria-hidden="true">' +
      '<h2 class="dh-hero-title">DYLAN HACK</h2>' +
      '<p class="dh-hero-sub">Tu panel de control premium <span>⚡</span></p>';
    return hero;
  }

  function boot() {
    if (built) return;
    var header = document.querySelector('#root header');
    var main = document.querySelector('#root main');
    if (!header || !main || !main.parentNode) return;
    built = true;

    document.documentElement.classList.add('dh-app');

    if (!document.getElementById('dh-hero')) {
      main.parentNode.insertBefore(makeHero(), main);
    }
    if (!document.getElementById('dh-burger')) makeBurger();
    if (!document.getElementById('dh-side')) makeSide();
    if (!document.querySelector('.dh-overlay')) makeOverlay();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 50); });
  } else {
    setTimeout(boot, 50);
  }

  try {
    var mo = new MutationObserver(function () { boot(); if (built) mo.disconnect(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
  var tries = 0;
  var iv = setInterval(function () {
    boot();
    if (built || ++tries > 200) clearInterval(iv);
  }, 250);
})();
