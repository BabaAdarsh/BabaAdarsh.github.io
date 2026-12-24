/* Starts the leaping monkey behind the home page and the robot arm in the left margin, and wires the pause button.
   Both follow the visitor's pointer (a tap on a touch screen); a click on a branch ahead of the monkey leaves it a fig.
   A visitor's choice to pause is remembered in this browser. */
(function () {
  var cv = document.getElementById('leap-canvas'), ro = document.getElementById('leap-ro');
  if (!cv || !ro || !window.MonkeyLeap2) return;
  // the text column: the monkey leaps in the margin beside it and fades behind it
  var col = document.getElementById('content'), hd = document.querySelector('.site-header');
  var avoid = function () {
    if (!col) return null;
    var a = col.getBoundingClientRect(), b = cv.getBoundingClientRect();
    // t: how far down the canvas the site header reaches (0 once it has scrolled away)
    var t = hd ? Math.max(0, hd.getBoundingClientRect().bottom - b.top) : 0;
    return { l: a.left - b.left, r: a.right - b.left, t: t };
  };
  var sim = new MonkeyLeap2(cv, { mode: 'background', readout: ro, spark: ro.querySelector('.leap-spark'), chart: ro.querySelector('.leap-chart'), avoid: avoid, interactive: true });
  var acv = document.getElementById('arm-canvas');
  var arm = acv && window.RobotArm ? new RobotArm(acv, { avoid: avoid }) : null;
  window.leapScene = { sim: sim, arm: arm };
  var btn = document.getElementById('leap-pause'), key = 'leapPaused';
  var stored = null;
  try { stored = localStorage.getItem(key); } catch (e) {}
  if (stored === '1') { sim.paused = true; if (arm) arm.paused = true; }
  if (!sim.active) sim.still();
  if (arm) arm.kick();
  function label() {
    btn.textContent = sim.active ? 'Pause' : 'Play';
    btn.setAttribute('aria-label', (sim.active ? 'Pause' : 'Play') + ' the leaping monkey and robot arm animation');
  }
  btn.addEventListener('click', function () {
    if (sim.active) { sim.paused = true; } else { sim.paused = false; sim.forcePlay = true; }
    if (arm) { arm.paused = sim.paused; arm.forcePlay = sim.forcePlay; arm.kick(); }
    try { localStorage.setItem(key, sim.paused ? '1' : '0'); } catch (e) {}
    label(); MonkeyLeap2.tick();
  });
  label();
  // the numbers and plots stay folded away until a visitor asks for them; the choice is remembered
  var more = document.getElementById('leap-more-btn'), mkey = 'leapDetails';
  function setMore(open) {
    ro.classList.toggle('open', open);
    more.setAttribute('aria-expanded', open ? 'true' : 'false');
    more.textContent = open ? 'Hide details' : 'How it decides';
  }
  var mstored = null;
  try { mstored = localStorage.getItem(mkey); } catch (e) {}
  setMore(mstored === '1');
  more.addEventListener('click', function () {
    var open = !ro.classList.contains('open');
    setMore(open);
    try { localStorage.setItem(mkey, open ? '1' : '0'); } catch (e) {}
    // the plots were last drawn while folded away, at zero width, so draw them again at their real size
    if (open) { try { sim.chartDraw(); } catch (e) {} try { sim.drawSpark(); } catch (e) {} }
    MonkeyLeap2.tick();
  });
  // the pointer: both watch it; on a touch screen a tap stands in for it for a few seconds
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    sim.setPointer(e.clientX, e.clientY, false);
    if (arm) arm.setPointer(e.clientX, e.clientY, false);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', function () { sim.clearPointer(); if (arm) arm.clearPointer(); });
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'touch') return;
    sim.setPointer(e.clientX, e.clientY, true);
    if (arm) arm.setPointer(e.clientX, e.clientY, true);
  }, { passive: true });
  // a click in the right margin, away from links and text, hangs a fig on the nearest branch the monkey has still to reach
  document.addEventListener('click', function (e) {
    if (e.button !== 0 || !sim.active) return;
    if (e.target.closest && e.target.closest('a, button, input, textarea, select, label, summary, [contenteditable], .leap-ro, .site-header, .site-footer')) return;
    var sel = window.getSelection ? String(window.getSelection()) : '';
    if (sel) return;
    var a = avoid();
    if (!a || e.clientX < a.r + 8) return;
    sim.dropFig(e.clientX, e.clientY);
  });
  MonkeyLeap2.tick();
})();
