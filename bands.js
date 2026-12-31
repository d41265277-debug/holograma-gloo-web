/* Fondo SAKU MODZ · cintas púrpura × aqua con movimiento · DYLAN HACK
   Crea una capa fija (position:fixed) detrás de todo el contenido:
   - .sk-glow     → resplandor púrpura/aqua que respira
   - .sk-ribbon   → 5 cintas que se mueven de lado a lado
   - .sk-glass    → marco de cristal
   - .sk-spark    → chispas que suben
   Los estilos van en bands.css. */
(function () {
  'use strict';
  if (window.__skBgReady) return;
  window.__skBgReady = true;

  var reduced = false;
  try {
    reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}

  var old = document.querySelector('.sk-stage');
  if (old) old.parentNode.removeChild(old);

  var stage = document.createElement('div');
  stage.className = 'sk-stage';
  stage.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(stage, document.body.firstChild);

  var glow = document.createElement('div');
  glow.className = 'sk-glow';
  stage.appendChild(glow);

  for (var i = 1; i <= 5; i++) {
    var r = document.createElement('div');
    r.className = 'sk-ribbon sk-r' + i;
    stage.appendChild(r);
  }

  var glass = document.createElement('div');
  glass.className = 'sk-glass';
  stage.appendChild(glass);

  /* ── chispas que suben ───────────────────────────── */
  var N = 14;
  for (var j = 0; j < N; j++) {
    var s = document.createElement('span');
    s.className = 'sk-spark';
    var sz = 2 + Math.random() * 2.4;
    s.style.left = (Math.random() * 100).toFixed(2) + '%';
    s.style.width = sz.toFixed(1) + 'px';
    s.style.height = sz.toFixed(1) + 'px';
    s.style.animationDuration = (7 + Math.random() * 7).toFixed(1) + 's';
    s.style.animationDelay = (-Math.random() * 14).toFixed(1) + 's';
    s.style.opacity = (0.35 + Math.random() * 0.5).toFixed(2);
    stage.appendChild(s);
  }

  if (reduced) document.documentElement.classList.add('sk-quiet');
})();
