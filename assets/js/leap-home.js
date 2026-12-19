/* Starts the leaping monkey behind the home page and wires its pause button.
   A visitor's choice to pause is remembered in this browser. */
(function () {
  var cv = document.getElementById('leap-canvas'), ro = document.getElementById('leap-ro');
  if (!cv || !ro || !window.MonkeyLeap) return;
  var sim = new MonkeyLeap(cv, { mode: 'background', readout: ro, spark: ro.querySelector('canvas') });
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
    label(); MonkeyLeap.tick();
  });
  label();
  MonkeyLeap.tick();
})();
