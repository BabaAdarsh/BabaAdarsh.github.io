/* Starts the leaping monkey behind the home page and wires its pause button.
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
  var sim = new MonkeyLeap2(cv, { mode: 'background', readout: ro, spark: ro.querySelector('.leap-spark'), chart: ro.querySelector('.leap-chart'), avoid: avoid });
  var btn = document.getElementById('leap-pause'), key = 'leapPaused';
  var stored = null;
  try { stored = localStorage.getItem(key); } catch (e) {}
  if (stored === '1') sim.paused = true;
  if (!sim.active) sim.still();
  function label() {
    btn.textContent = sim.active ? 'Pause' : 'Play';
    btn.setAttribute('aria-label', (sim.active ? 'Pause' : 'Play') + ' the leaping monkey animation');
  }
  btn.addEventListener('click', function () {
    if (sim.active) { sim.paused = true; } else { sim.paused = false; sim.forcePlay = true; }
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
  MonkeyLeap2.tick();
})();
