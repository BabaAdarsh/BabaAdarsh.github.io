/* Leaping monkey: a small sensorimotor model drawn as a live figure.
   Each leap: noisy vision of the gap, a prior from past gaps, a Bayesian belief,
   an aim chosen to trade catch probability against effort, a launch with
   signal-dependent motor noise, an in-flight reach correction after a feedback
   delay, and learning of a context-specific push memory (dry vs wet bark)
   from the sensory prediction error (landing relative to aim).
   Usage: new MonkeyLeap(canvas, {mode:'background'|'corner', readout: element}) */
(function () {
  const G = 9.81;          // m/s^2
  const BH = 0.17;         // body centre above the branch when standing (m)
  const RMAX = 0.32;       // furthest forward reach of the hands (m)
  const R0 = 0.17;         // relaxed reach (m)
  const DELAY = 0.13;      // visual feedback delay before the reach can be adjusted (s)
  const WEBER = 0.07;      // visual noise grows with distance
  const SV = 0.035;        // signal-dependent noise on take-off speed (fraction)
  const STH = 0.02;        // take-off angle noise (rad)
  const ETA = 0.4;         // learning rate of the push memory
  const FLIGHT_SLOW = 0.5; // flight shown at half speed

  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(rnd(a, b + 1));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  function randn() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function erf(x) {
    const s = Math.sign(x); x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x ** 2));
    return s * y;
  }
  const Phi = x => 0.5 * (1 + erf(x / Math.SQRT2));
  const pdf = (x, m, s) => Math.exp(-(((x - m) / s) ** 2) / 2) / (s * Math.sqrt(2 * Math.PI));

  // horizontal range for a launch (v, th) that comes down at height H relative to take-off
  function range(v, th, H) {
    const vy = v * Math.sin(th), d = vy * vy - 2 * G * H;
    if (d < 0) return null;
    return v * Math.cos(th) * (vy + Math.sqrt(d)) / G;
  }
  function speedFor(A, th, H) {
    const den = 2 * Math.cos(th) ** 2 * (A * Math.tan(th) - H);
    return den > 0.02 ? Math.sqrt(G * A * A / den) : null;
  }

  const COL = {
    ink: '#33312e', trunk: '#8b8a83', canopy: '#dfe2da', ground: '#bdbcb6', far: '#e6e6e2',
    plan: '#3f6ea8', act: '#b0612f', ok: '#4f7f52', miss: '#b2453c', rain: '#8fa6bd', text: '#5c5c5c'
  };

  /* ---------- the canopy ---------- */
  class World {
    constructor() {
      this.trees = [{ x: 0, hl: 4.2, Ll: 1.1, hr: 4.6, Lr: 1.1, hlow: 2.6, Llow: 1.4, top: 6.6, wl: 0.07, wr: 0.07, blobs: this.blobs(6.6) }];
      for (let i = 0; i < 5; i++) this.extend();
      this.far = Array.from({ length: 14 }, (_, i) => ({ x: i * 3.1 + rnd(-1, 1), h: rnd(4, 8) }));
    }
    blobs(top) { return Array.from({ length: 5 }, () => ({ dx: rnd(-1.3, 1.3), dy: rnd(-0.9, 0.5), r: rnd(0.6, 1.1) })).map(b => ({ ...b, y: top + b.dy })); }
    extend() {
      const p = this.trees[this.trees.length - 1];
      const D = rnd(1.5, 3.2) * (Math.random() < 0.18 ? 1.15 : 1);
      const Ll = rnd(0.9, 1.4);
      const x = p.x + p.Lr + D + Ll;
      const hl = clamp(p.hr + rnd(-1.0, 0.7), 2.8, 6.2);
      const hr = clamp(hl + rnd(-1.1, 1.1), 2.8, 6.2);
      const top = Math.max(hl, hr) + rnd(1.6, 2.4);
      this.trees.push({ x, hl, Ll, hr, Lr: rnd(0.8, 1.25), hlow: Math.max(1.1, hl - rnd(1.4, 1.9)), Llow: Ll + rnd(0.35, 0.6), top, wl: rnd(0.05, 0.085), wr: rnd(0.05, 0.085), blobs: this.blobs(top) });
    }
  }

  /* ---------- the brain ---------- */
  class Brain {
    constructor() {
      this.gaps = [2.1, 2.6, 2.3, 2.8];       // experience that forms the prior
      this.push = { dry: 1.0, wet: 1.0 };     // learned fraction of the planned speed that the push delivers
      this.used = { dry: true, wet: false };
      this.hist = [];
    }
    prior() {
      const g = this.gaps.slice(-14), m = g.reduce((a, b) => a + b, 0) / g.length;
      const sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length);
      return { m, s: Math.max(0.3, sd) + 0.08 };
    }
    plan(D, H, Lb, ctx) {
      const pr = this.prior();
      const hidden = Math.random() < 0.2;    // leaves sometimes hide the branch tip
      const sSeen = (WEBER * D + 0.05) * (hidden ? 2.3 : 1);
      const seen = D + randn() * sSeen;
      const w = 1 / sSeen ** 2, wp = 1 / pr.s ** 2;
      const mu = (seen * w + pr.m * wp) / (w + wp), s = Math.sqrt(1 / (w + wp));
      const th = clamp(Math.atan2(H, mu) + 0.55, 0.4, 1.05);
      // landing scatter from motor noise, by propagating speed and angle noise through the range equation
      const v0 = speedFor(mu, th, H) || 5;
      const R = range(v0, th, H) || mu;
      const dRv = ((range(v0 * 1.01, th, H) || R) - R) / (0.01 * v0);
      const dRt = ((range(v0, th + 0.01, H) || R) - R) / 0.01;
      const sM = Math.hypot(dRv * SV * v0, dRt * STH);
      const sT = Math.hypot(s, sM);
      // aim: maximise P(catch) minus a small effort cost per metre
      let best = null;
      for (let k = -10; k <= 35; k++) {
        const A = mu + k * 0.02, off = A - mu;
        const p = Phi((Lb - off) / sT) - Phi((-RMAX - off) / sT);
        const u = p - 0.25 * A;
        if (!best || u > best.u) best = { A, p, u };
      }
      let thP = th, v = speedFor(best.A, thP, H);
      while (!v && thP < 1.3) { thP += 0.05; v = speedFor(best.A, thP, H); }
      const lam = this.push[ctx];
      let note;
      if (hidden) note = 'Leaves hide the branch tip. Vision is vague.';
      else if (ctx === 'wet' && !this.used.wet) note = 'Wet bark, and no memory for it yet.';
      else if (ctx === 'wet') note = 'Wet bark. Recalling the wet push memory.';
      else if (s > 0.22) note = 'The gap is hard to judge, so the prior carries weight.';
      else if (best.A - mu > 0.12) note = 'Unsure, so aiming a little long. Short is worse.';
      else note = 'Clear view. Trusting the eyes.';
      return { seen, sSeen, prior: pr, mu, s, th: thP, A: best.A, p: best.p, sT, v, vCmd: v / lam, lam, ctx, note };
    }
    learn(J) {
      const Ract = J.xc !== null ? J.xc - J.x0 : J.P.A * 0.8;
      const ratio = clamp(Ract / J.P.A, 0.6, 1.4);
      // sensory prediction error: where it landed relative to where it aimed (not whether it caught)
      this.push[J.ctx] = clamp(this.push[J.ctx] * (1 + ETA * (Math.sqrt(ratio) - 1)), 0.75, 1.15);
      this.used[J.ctx] = true;
      this.gaps.push(J.D);
      const err = J.xc !== null ? J.xc - J.tip : -0.9;
      this.hist.push({ err: clamp(err, -0.9, 1.2), ok: J.ok, ctx: J.ctx, win: J.Lb });
      if (this.hist.length > 40) this.hist.shift();
    }
  }

  /* ---------- drawing the monkey ---------- */
  function ik(bx, by, tx, ty, a, b, bend) {
    let dx = tx - bx, dy = ty - by, d = Math.hypot(dx, dy);
    const dm = Math.min(d, a + b - 1e-4), ux = dx / (d || 1), uy = dy / (d || 1);
    const x = (a * a - b * b + dm * dm) / (2 * dm), h = Math.sqrt(Math.max(0, a * a - x * x));
    return [bx + ux * x - uy * h * bend, by + uy * x + ux * h * bend, bx + ux * dm, by + uy * dm];
  }
  function limb(c, bx, by, tx, ty, bend) {
    const [ex, ey, fx, fy] = ik(bx, by, tx, ty, 0.15, 0.15, bend);
    c.beginPath(); c.moveTo(bx, by); c.lineTo(ex, ey); c.lineTo(fx, fy); c.stroke();
  }
  // pose: {ang, kind, ph, reach, crouch}
  function drawMonkey(c, pose, alpha) {
    const ph = pose.ph || 0, k = pose.kind;
    let A = [], L = [], tail = 0.25;
    if (k === 'walk') {
      const s1 = Math.sin(ph), s2 = Math.sin(ph + Math.PI);
      A = [[0.14 + 0.07 * s1, -0.17 + 0.03 * Math.max(0, Math.cos(ph))], [0.14 + 0.07 * s2, -0.17 + 0.03 * Math.max(0, -Math.cos(ph))]];
      L = [[-0.13 + 0.07 * s2, -0.17 + 0.03 * Math.max(0, -Math.cos(ph))], [-0.13 + 0.07 * s1, -0.17 + 0.03 * Math.max(0, Math.cos(ph))]];
      tail = 0.18 + 0.04 * Math.sin(ph * 0.5);
    } else if (k === 'crouch') {
      const cr = pose.crouch || 0;
      A = [[0.15, -0.17 + 0.06 * cr], [0.11, -0.17 + 0.06 * cr]];
      L = [[-0.08, -0.17 + 0.07 * cr], [-0.12, -0.17 + 0.07 * cr]];
      tail = 0.3;
    } else if (k === 'flight') {
      const r = pose.reach || R0;
      A = [[0.13 + r, 0.04], [0.11 + r * 0.9, 0.0]];
      L = [[-0.38, -0.07], [-0.34, -0.11]];
      tail = 0.5;
    } else if (k === 'hang') {
      A = [[0.03, 0.36], [-0.03, 0.36]];
      L = [[-0.25, -0.12], [-0.2, -0.16]];
      tail = -0.1;
    } else { // fall
      A = [[0.1, 0.3], [0.2, 0.25]];
      L = [[-0.3, -0.1], [-0.22, 0.05]];
      tail = 0.6;
    }
    c.save();
    c.rotate(pose.ang || 0);
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = COL.ink; c.fillStyle = COL.ink;
    // far limbs
    c.globalAlpha = alpha * 0.55; c.lineWidth = 0.04;
    limb(c, 0.13, -0.01, A[1][0], A[1][1], -1);
    limb(c, -0.13, -0.01, L[1][0], L[1][1], 1);
    c.globalAlpha = alpha;
    // tail
    c.lineWidth = 0.028;
    c.beginPath(); c.moveTo(-0.18, 0.02);
    c.bezierCurveTo(-0.3, -0.06, -0.42, -0.02 + tail * 0.3, -0.48, tail * 0.55);
    c.stroke();
    // body and head
    c.beginPath(); c.ellipse(0, 0, 0.2, 0.085, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(0.25, 0.06, 0.075, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(0.31, 0.04, 0.042, 0, Math.PI * 2); c.fill();
    // near limbs
    c.lineWidth = 0.046;
    limb(c, 0.13, -0.01, A[0][0], A[0][1], -1);
    limb(c, -0.13, -0.01, L[0][0], L[0][1], 1);
    c.restore();
  }

  /* ---------- the simulation and figure ---------- */
  const all = [];
  class MonkeyLeap {
    constructor(canvas, opt) {
      this.cv = canvas; this.c = canvas.getContext('2d');
      this.mode = opt.mode || 'corner';
      this.ro = opt.readout || null;
      this.spark = opt.spark || null;
      this.bg = this.mode === 'background';
      this.viewH = this.bg ? 11 : 5;
      this.fade = this.bg ? 0.5 : 1;
      this.ms = this.bg ? 1.25 : 1.35;   // monkey drawn a little larger than life so it reads at small sizes
      this.running = false; this.visible = true; this.paused = false;
      this.reset();
      this.resize();
      const roObs = new ResizeObserver(() => { this.resize(); this.draw(); });
      roObs.observe(canvas);
      const io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting; MonkeyLeap.tick(); });
      io.observe(canvas);
      all.push(this);
    }
    reset() {
      this.w = new World(); this.b = new Brain();
      this.ti = 0; this.n = 0;
      this.ctx = 'dry'; this.ctxLeft = rint(8, 12); this.rainA = 0;
      const t = this.w.trees[0];
      this.m = { x: t.x + 0.16, y: t.hr + BH, ang: 0, ph: 0, kind: 'walk' };
      this.cam = this.m.x - 2;
      this.camY = this.bg ? -0.35 : this.m.y + 2.7 - this.viewH;
      this.path = [[t.x + 0.16, t.hr + BH], [t.x + t.Lr - 0.05, t.hr + BH]];
      this.pi = 0; this.phase = 'walk'; this.t = 0;
      this.J = null; this.annoA = 0;
    }
    resize() {
      const r = this.cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
      this.W = Math.max(1, r.width); this.H = Math.max(1, r.height);
      this.cv.width = Math.round(this.W * d); this.cv.height = Math.round(this.H * d);
      this.dpr = d;
      this.s = this.H / this.viewH;
      if (this.W / this.s < 6) this.s = this.W / 6;   // narrow screens: keep at least 6 m in view
    }
    /* ----- state machine ----- */
    step(dt) {
      const m = this.m;
      this.t += dt;
      this.rainA = lerp(this.rainA, this.ctx === 'wet' ? 1 : 0, Math.min(1, dt * 1.5));
      if (this.phase === 'walk') {
        if (this.J) this.annoA = Math.max(0, this.annoA - dt * 0.7);
        const a = this.path[this.pi], b = this.path[this.pi + 1];
        if (!b) { this.beginCrouch(); return; }
        const dx = b[0] - m.x, dy = b[1] - m.y, d = Math.hypot(dx, dy);
        const vert = Math.abs(dy) > Math.abs(dx);
        const sp = (vert ? 1.0 : 1.5) * dt;
        m.kind = 'walk'; m.ph += sp * 2 * Math.PI / 0.5;
        m.ang = lerp(m.ang, vert ? Math.PI / 2 : 0, Math.min(1, dt * 8));
        if (d <= sp) { m.x = b[0]; m.y = b[1]; this.pi++; } else { m.x += dx / d * sp; m.y += dy / d * sp; }
        void a;
      } else if (this.phase === 'crouch') {
        m.kind = 'crouch'; m.ang = lerp(m.ang, 0.18, Math.min(1, dt * 4));
        m.crouch = smooth(this.t / 1.2);
        m.y = this.J.y0 - 0.06 * m.crouch;
        this.annoA = Math.min(1, this.annoA + dt * 2);
        if (this.t > 2.1) this.launch();
      } else if (this.phase === 'flight') {
        const J = this.J, ft = (J.ft += dt * FLIGHT_SLOW);
        m.x = J.x0 + J.vx * ft; m.y = J.y0 + J.vy * ft - G * ft * ft / 2;
        const vy = J.vy - G * ft;
        m.kind = 'flight';
        m.ang = clamp(Math.atan2(vy, J.vx) * 0.55, -0.7, 0.7);
        const tc = J.tc || 1;
        m.reach = ft < DELAY ? R0 : lerp(R0, J.reach, smooth((ft - DELAY) / Math.max(0.1, tc * 0.6 - DELAY)));
        J.trail.push([m.x, m.y]);
        if (ft - J.lastGhost > 0.11) { J.lastGhost = ft; J.ghosts.push({ x: m.x, y: m.y, pose: { kind: 'flight', ang: m.ang, reach: m.reach } }); }
        if (J.ok && ft >= J.tc) {
          m.x = J.xc; m.y = J.y0 + J.vy * J.tc - G * J.tc * J.tc / 2;
          this.phase = 'land'; this.t = 0; J.yc = m.y; J.xcm = m.x;
        } else if (!J.ok && vy < 0 && m.y <= J.next.hlow - 0.24) {
          m.x = clamp(m.x, J.next.x - J.next.Llow + 0.1, J.next.x - 0.25); m.y = J.next.hlow - 0.24;
          this.phase = 'hang'; this.t = 0; this.finish();
        } else if (m.y < -1) { // safety
          m.x = J.next.x - 0.4; m.y = J.next.hlow - 0.24; this.phase = 'hang'; this.t = 0; this.finish();
        }
      } else if (this.phase === 'land') {
        const J = this.J, e = smooth(this.t / 0.7);
        m.x = lerp(J.xcm, J.xf, e); m.y = lerp(J.yc, J.next.hl + BH, e) - 0.22 * Math.sin(Math.PI * e);
        m.kind = e < 0.6 ? 'flight' : 'walk'; m.ang = lerp(m.ang, 0, Math.min(1, dt * 6)); m.reach = J.reach;
        if (this.t >= 0.7) { this.finish(); this.phase = 'rest'; this.t = 0; }
      } else if (this.phase === 'hang') {
        m.kind = 'hang'; m.ang = Math.sin(this.t * 3) * 0.12 * Math.max(0, 1 - this.t);
        if (this.t > 0.9) { m.kind = 'walk'; m.ang = 0; }
        const J = this.J;
        if (this.t > 0.9) m.y = lerp(J.next.hlow - 0.24, J.next.hlow + BH, smooth((this.t - 0.9) / 0.5));
        if (this.t > 1.4) { this.phase = 'rest'; this.t = 0; }
      } else if (this.phase === 'rest') {
        m.kind = 'walk';
        if (this.t > 1.5) this.nextPath();
      }
      // camera and world upkeep
      const want = m.x - (this.W / this.s) * (this.bg ? 0.6 : 0.42);
      this.cam = lerp(this.cam, want, Math.min(1, dt * 1.2));
      if (!this.bg) {
        const J = this.J, act = J && this.phase !== 'walk';
        const yw = (act ? Math.max(J.y0, J.next.hl + BH) : m.y) + 2.75 - this.H / this.s;
        this.camY = lerp(this.camY, yw, Math.min(1, dt * 1.5));
      }
      while (this.w.trees.length < this.ti + 5) this.w.extend();
      while (this.ti > 2) { this.w.trees.shift(); this.ti--; }
    }
    beginCrouch() {
      const cur = this.w.trees[this.ti], nx = this.w.trees[this.ti + 1];
      if (--this.ctxLeft <= 0) {
        this.ctx = this.ctx === 'dry' ? 'wet' : 'dry';
        this.ctxLeft = this.ctx === 'wet' ? rint(6, 9) : rint(8, 13);
      }
      const x0 = this.m.x, y0 = this.m.y, tip = nx.x - nx.Ll, D = tip - x0, H = nx.hl - cur.hr;
      const Lb = nx.Ll - 0.12;
      const P = this.b.plan(D, H, Lb, this.ctx);
      this.n++;
      this.J = { n: this.n, x0, y0, D, H, tip, Lb, base: nx.x - 0.1, next: nx, P, ctx: this.ctx, trail: [], ghosts: [], ft: 0, lastGhost: -1, done: false };
      this.phase = 'crouch'; this.t = 0; this.annoA = 0;
      this.readout('plan');
    }
    launch() {
      const J = this.J, P = J.P, lamTrue = J.ctx === 'wet' ? 0.8 : 1.0;
      const v = P.vCmd * lamTrue * (1 + SV * randn()), th = P.th + STH * randn();
      J.v = v; J.th = th; J.vx = v * Math.cos(th); J.vy = v * Math.sin(th);
      const Hc = J.H;
      const vy = J.vy, d = vy * vy - 2 * G * Hc;
      if (d >= 0) { J.tc = (vy + Math.sqrt(d)) / G; J.xc = J.x0 + J.vx * J.tc; } else { J.tc = null; J.xc = null; }
      // in-flight correction: after the delay, a noisy look at where the body will come down sets the reach
      if (J.xc !== null) {
        const seenXc = J.xc + randn() * 0.05;
        J.reach = clamp(J.tip - seenXc + 0.1, 0.12, RMAX);
        J.ok = J.xc + J.reach >= J.tip && J.xc <= J.base + 0.15;
        J.long = J.xc > J.base - 0.25;
        const hand = clamp(J.xc + J.reach, J.tip + 0.02, J.base);
        J.xf = clamp(hand - 0.12, J.tip + 0.12, J.base - 0.1);
      } else { J.ok = false; J.reach = RMAX; }
      J.outcome = !J.ok ? 'missed, caught a lower branch' : J.long ? 'long, braked on the trunk' : J.reach > RMAX - 0.03 ? 'caught at full stretch' : 'caught';
      this.phase = 'flight'; this.t = 0; this.m.crouch = 0;
    }
    finish() {
      if (this.J.done) return;
      this.J.done = true; this.b.learn(this.J); this.readout('land'); this.drawSpark();
    }
    nextPath() {
      const nx = this.w.trees[this.ti + 1], m = this.m;
      this.ti++;
      const xL = nx.x - 0.16, xR = nx.x + 0.16, yr = nx.hr + BH;
      this.path = [[m.x, m.y], [xL, m.y], [xL, yr], [xR, yr], [nx.x + nx.Lr - 0.05, yr]];
      this.pi = 0; this.phase = 'walk'; this.t = 0;
    }
    /* ----- readout ----- */
    readout(when) {
      if (!this.ro) return;
      const J = this.J, P = J.P, q = k => this.ro.querySelector('[data-k="' + k + '"]');
      const set = (k, v) => { const e = q(k); if (e) e.textContent = v; };
      if (when === 'plan') {
        set('n', 'Leap ' + J.n + (J.ctx === 'wet' ? ', rain' : ''));
        set('note', P.note);
        set('seen', P.seen.toFixed(2) + ' m, sd ' + P.sSeen.toFixed(2));
        set('prior', P.prior.m.toFixed(2) + ' m, sd ' + P.prior.s.toFixed(2));
        set('belief', P.mu.toFixed(2) + ' m, sd ' + P.s.toFixed(2));
        set('aim', P.A.toFixed(2) + ' m (' + (P.A - P.mu >= 0 ? '+' : '') + (P.A - P.mu).toFixed(2) + ')');
        set('v', P.v.toFixed(1) + ' m/s at ' + Math.round(P.th * 180 / Math.PI) + '\u00b0');
        set('p', Math.round(P.p * 100) + '%');
        set('out', 'in the air');
        const o = q('out'); if (o) o.style.color = '';
      } else {
        const err = J.xc !== null ? J.xc - J.tip : null;
        set('out', J.outcome + (err !== null ? ', ' + (err >= 0 ? '+' : '') + err.toFixed(2) + ' m' : ''));
        const o = q('out'); if (o) o.style.color = J.ok ? COL.ok : COL.miss;
        set('mem', 'dry ' + this.b.push.dry.toFixed(2) + ', wet ' + (this.b.used.wet ? this.b.push.wet.toFixed(2) : 'untried'));
      }
    }
    drawSpark() {
      const cv = this.spark; if (!cv) return;
      const r = cv.getBoundingClientRect(), d = this.dpr || 1;
      cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
      const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
      const W = r.width, H = r.height, h = this.b.hist, n = 24, y = e => H / 2 - e * (H / 2.4);
      c.clearRect(0, 0, W, H);
      const dx = W / n, start = Math.max(0, h.length - n);
      for (let i = start; i < h.length; i++) {
        const x = (i - start) * dx;
        if (h[i].ctx === 'wet') { c.fillStyle = 'rgba(143,166,189,0.18)'; c.fillRect(x, 0, dx, H); }
        c.fillStyle = 'rgba(0,0,0,0.06)'; c.fillRect(x, y(h[i].win), dx, y(-RMAX) - y(h[i].win));
      }
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y(0) + 0.5); c.lineTo(W, y(0) + 0.5); c.stroke();
      for (let i = start; i < h.length; i++) {
        c.fillStyle = h[i].ok ? COL.ok : COL.miss;
        c.beginPath(); c.arc((i - start + 0.5) * dx, clamp(y(h[i].err), 3, H - 3), 2.6, 0, Math.PI * 2); c.fill();
      }
    }
    /* ----- drawing ----- */
    X(x) { return (x - this.cam) * this.s; }
    Y(y) { return this.H - (y - this.camY) * this.s; }
    draw() {
      const c = this.c, s = this.s, W = this.W, H = this.H, F = this.fade;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.lineCap = 'round';
      // far trees, half parallax
      c.globalAlpha = F; c.strokeStyle = COL.far; c.lineWidth = Math.max(1, 0.12 * s);
      const span = 14 * 3.1, off = this.cam * 0.5;
      for (const f of this.w.far) {
        let x = ((f.x - off) % span + span) % span - 2;
        const px = x * s;
        if (px < -20 || px > W + 20) continue;
        c.beginPath(); c.moveTo(px, this.Y(0)); c.lineTo(px, this.Y(f.h)); c.stroke();
      }
      // ground and scale bar
      c.strokeStyle = COL.ground; c.lineWidth = 1;
      if (this.Y(0) < H) { c.beginPath(); c.moveTo(0, this.Y(0) + 0.5); c.lineTo(W, this.Y(0) + 0.5); c.stroke(); }
      const sbx = 12, sby = this.bg ? Math.min(H - 8, this.Y(0) + 14) : H - 10;
      {
        c.beginPath(); c.moveTo(sbx, sby); c.lineTo(sbx + s, sby); c.moveTo(sbx, sby - 3); c.lineTo(sbx, sby + 3); c.moveTo(sbx + s, sby - 3); c.lineTo(sbx + s, sby + 3); c.stroke();
        this.label('1 m', sbx + s + 6, sby + 4, COL.text, 'left');
      }
      // trees
      for (const t of this.w.trees) this.drawTree(t);
      // rain
      if (this.rainA > 0.02) {
        c.globalAlpha = F * this.rainA * 0.5; c.strokeStyle = COL.rain; c.lineWidth = 1;
        const tt = performance.now() / 1000;
        c.beginPath();
        for (let i = 0; i < 70; i++) {
          const x = ((i * 97.3 + tt * 40) % (W + 60)) - 30, y = ((i * 53.7 + tt * 260) % (H + 40)) - 20;
          c.moveTo(x, y); c.lineTo(x - 3, y + 11);
        }
        c.stroke();
        c.globalAlpha = F * this.rainA;
        this.label('rain: bark is wet', W - 10, 18, COL.rain, 'right');
      }
      if (this.J && this.annoA > 0.01) this.drawAnno();
      // monkey
      c.save();
      c.translate(this.X(this.m.x), this.Y(this.m.y)); c.scale(s * this.ms, -s * this.ms);
      drawMonkey(c, this.m, Math.min(1, F * 1.6));
      c.restore();
      c.globalAlpha = 1;
    }
    drawTree(t) {
      const c = this.c, s = this.s, F = this.fade, X = this.X(t.x);
      if (X < -4 * s || X > this.W + 4 * s) return;
      c.globalAlpha = F * 0.9; c.fillStyle = COL.canopy;
      for (const b of t.blobs) { c.beginPath(); c.arc(this.X(t.x + b.dx), this.Y(b.y), b.r * s, 0, Math.PI * 2); c.fill(); }
      c.globalAlpha = F * 0.8; c.fillStyle = COL.trunk; c.strokeStyle = COL.trunk;
      c.beginPath();
      c.moveTo(this.X(t.x - 0.16), this.Y(0)); c.lineTo(this.X(t.x - 0.05), this.Y(t.top - 0.6));
      c.lineTo(this.X(t.x + 0.05), this.Y(t.top - 0.6)); c.lineTo(this.X(t.x + 0.16), this.Y(0)); c.fill();
      const br = (x0, x1, h, w) => {
        c.lineWidth = Math.max(1.2, w * s);
        c.beginPath(); c.moveTo(this.X(x0), this.Y(h)); c.quadraticCurveTo(this.X((x0 + x1) / 2), this.Y(h + 0.03), this.X(x1), this.Y(h - 0.02)); c.stroke();
      };
      br(t.x, t.x - t.Ll, t.hl, t.wl);
      br(t.x, t.x + t.Lr, t.hr, t.wr);
      br(t.x, t.x - t.Llow, t.hlow, 0.06);
    }
    drawAnno() {
      const c = this.c, s = this.s, J = this.J, P = J.P, a = this.annoA * this.fade * (this.bg ? 1.25 : 1);
      const showA = (t0) => this.phase === 'crouch' ? smooth((this.t - t0) / 0.35) : 1;
      const x0 = J.x0, yT = J.next.hl + BH;
      // panel of distance beliefs
      const yb = Math.max(J.y0, yT) + 1.55, k = 0.75 * P.s * Math.sqrt(2 * Math.PI), xs = 4.2;
      c.globalAlpha = a; c.strokeStyle = COL.text; c.lineWidth = 1;
      c.beginPath(); c.moveTo(this.X(x0), this.Y(yb)); c.lineTo(this.X(x0 + xs), this.Y(yb)); c.stroke();
      for (let d = 0; d <= 4; d++) {
        c.beginPath(); c.moveTo(this.X(x0 + d), this.Y(yb)); c.lineTo(this.X(x0 + d), this.Y(yb) + 3); c.stroke();
      }
      this.label('gap, m', this.X(x0 + xs) + 4, this.Y(yb) + 4, COL.text, 'left');
      const curve = (m, sd, col, dash, fill, a2) => {
        c.globalAlpha = a * a2;
        c.beginPath();
        for (let i = 0; i <= 60; i++) { const d = i / 60 * xs, y = yb + Math.min(1.1, k * pdf(d, m, sd)); i ? c.lineTo(this.X(x0 + d), this.Y(y)) : c.moveTo(this.X(x0 + d), this.Y(y)); }
        if (fill) { c.lineTo(this.X(x0 + xs), this.Y(yb)); c.lineTo(this.X(x0), this.Y(yb)); c.fillStyle = col; c.globalAlpha = a * a2 * 0.18; c.fill(); c.globalAlpha = a * a2; }
        c.setLineDash(dash); c.strokeStyle = col; c.lineWidth = 1.3; c.stroke(); c.setLineDash([]);
      };
      const pk = (m, sd) => yb + Math.min(1.1, k * pdf(m, m, sd));
      const a1 = showA(0.15), a2 = showA(0.55), a3 = showA(0.95), a4 = showA(1.35);
      if (a1 > 0) { curve(P.prior.m, P.prior.s, '#8d8d88', [], false, a1); c.globalAlpha = a * a1; const xl = P.prior.m - 1.6 * P.prior.s; this.label('prior', this.X(x0 + xl) - 3, this.Y(yb + k * pdf(xl, P.prior.m, P.prior.s)) - 2, '#7a7a75', 'right'); }
      if (a2 > 0) { curve(P.seen, P.sSeen, COL.plan, [3, 3], false, a2 * 0.8); c.globalAlpha = a * a2; this.label('seen', this.X(x0 + P.seen) + 10, this.Y(pk(P.seen, P.sSeen)) - 3, COL.plan, 'left'); }
      if (a3 > 0) { curve(P.mu, P.s, COL.plan, [], true, a3); c.globalAlpha = a * a3; this.label('belief', this.X(x0 + P.mu) - 8, this.Y(pk(P.mu, P.s)) - 4, COL.plan, 'right'); }
      if (J.done) { // reveal the true gap
        c.globalAlpha = a; c.strokeStyle = COL.act; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(this.X(x0 + J.D), this.Y(yb) - 1); c.lineTo(this.X(x0 + J.D), this.Y(yb) + 7); c.stroke();
        this.label('true', this.X(x0 + J.D), this.Y(yb) + 18, COL.act, 'center');
      }
      if (a4 > 0) {
        // planned arc (internal model) and expected landing scatter
        c.globalAlpha = a * a4; c.strokeStyle = COL.plan; c.lineWidth = 1.4; c.setLineDash([5, 4]);
        const vx = P.v * Math.cos(P.th), vy = P.v * Math.sin(P.th), T = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * G * J.H))) / G;
        c.beginPath();
        for (let i = 0; i <= 40; i++) { const t = i / 40 * T * 1.08, x = x0 + vx * t, y = J.y0 + vy * t - G * t * t / 2; i ? c.lineTo(this.X(x), this.Y(y)) : c.moveTo(this.X(x), this.Y(y)); }
        c.stroke(); c.setLineDash([]);
        const xa = x0 + P.A, ky = 0.3 * P.sT * Math.sqrt(2 * Math.PI);
        c.beginPath();
        for (let i = 0; i <= 30; i++) { const d = (i / 30 - 0.5) * 6 * P.sT, y = yT + 0.22 + ky * pdf(d, 0, P.sT); i ? c.lineTo(this.X(xa + d), this.Y(y)) : c.moveTo(this.X(xa + d), this.Y(y)); }
        c.stroke();
        // reach window on the target branch
        c.strokeStyle = 'rgba(80,80,80,0.6)'; c.lineWidth = 1;
        const wy = this.Y(J.next.hl) + 9;
        c.beginPath(); c.moveTo(this.X(J.tip - RMAX), wy - 3); c.lineTo(this.X(J.tip - RMAX), wy); c.lineTo(this.X(J.base), wy); c.lineTo(this.X(J.base), wy - 3); c.stroke();
        if (!this.bg || s > 45) this.label('reach window', this.X((J.tip - RMAX + J.base) / 2), wy + 13, COL.text, 'center');
        // take-off velocity
        const L = 0.11 * P.v, ex = x0 + L * Math.cos(P.th), ey = J.y0 + L * Math.sin(P.th);
        c.strokeStyle = COL.plan; c.lineWidth = 1.6;
        this.arrow(this.X(x0), this.Y(J.y0), this.X(ex), this.Y(ey));
        this.label(P.v.toFixed(1) + ' m/s, ' + Math.round(P.th * 180 / Math.PI) + '\u00b0', this.X(x0) - 8, this.Y(J.y0) - 12, COL.plan, 'right');
        const tq = T * 0.3;
        this.label('planned', this.X(x0 + vx * tq) + 6, this.Y(J.y0 + vy * tq - G * tq * tq / 2) + 16, COL.plan, 'left');
        if (this.phase === 'crouch') this.label('P(catch) ' + Math.round(P.p * 100) + '%', this.X(xa + 2.2 * P.sT) + 4, this.Y(yT + 0.3), COL.plan, 'left');
      }
      // flown path: ghosts and trace
      if (J.trail.length > 1) {
        for (const g of J.ghosts) {
          c.save(); c.translate(this.X(g.x), this.Y(g.y)); c.scale(s * this.ms, -s * this.ms);
          drawMonkey(c, g.pose, a * 0.22); c.restore();
        }
        c.globalAlpha = a; c.strokeStyle = COL.act; c.lineWidth = 1.6;
        c.beginPath(); J.trail.forEach(([x, y], i) => i ? c.lineTo(this.X(x), this.Y(y)) : c.moveTo(this.X(x), this.Y(y))); c.stroke();
        if (J.done) {
          const [lx, ly] = J.trail[J.trail.length - 1];
          this.label(J.ok ? 'flown' : 'flown, short', this.X(lx) + 8, this.Y(ly) + (J.ok ? -16 : 4), J.ok ? COL.act : COL.miss, 'left');
        }
      }
      c.globalAlpha = 1;
    }
    arrow(x1, y1, x2, y2) {
      const c = this.c, an = Math.atan2(y2 - y1, x2 - x1);
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
      c.moveTo(x2, y2); c.lineTo(x2 - 7 * Math.cos(an - 0.4), y2 - 7 * Math.sin(an - 0.4));
      c.moveTo(x2, y2); c.lineTo(x2 - 7 * Math.cos(an + 0.4), y2 - 7 * Math.sin(an + 0.4));
      c.stroke();
    }
    label(t, x, y, col, al) {
      const c = this.c;
      c.font = '500 ' + (this.bg ? 11 : 11) + 'px Inter, system-ui, sans-serif';
      c.textAlign = al; c.fillStyle = col; c.fillText(t, x, y);
    }
    /* ----- run control ----- */
    get active() { return this.visible && !this.paused && !document.hidden && (!MonkeyLeap.reduced || this.forcePlay); }
    // one still frame for reduced motion: a leap frozen mid-flight with its estimates
    still() {
      let guard = 0;
      while (guard++ < 4000) {
        this.step(1 / 30);
        if (this.phase === 'flight' && this.J.tc && this.J.ft > this.J.tc * 0.62) break;
      }
      this.draw();
    }
    static tick() {
      if (MonkeyLeap.raf) return;
      let last = performance.now(), acc = 0;
      const loop = now => {
        const live = all.filter(m => m.active);
        if (!live.length) { MonkeyLeap.raf = 0; return; }
        const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
        if (acc >= 1 / 32) {   // about 30 frames a second is plenty and saves battery
          for (const m of live) { m.step(acc); m.draw(); }
          acc = 0;
        }
        MonkeyLeap.raf = requestAnimationFrame(loop);
      };
      MonkeyLeap.raf = requestAnimationFrame(loop);
    }
  }
  MonkeyLeap.raf = 0;
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  MonkeyLeap.reduced = mq.matches;
  mq.addEventListener && mq.addEventListener('change', e => { MonkeyLeap.reduced = e.matches; MonkeyLeap.tick(); });
  document.addEventListener('visibilitychange', () => MonkeyLeap.tick());
  window.MonkeyLeap = MonkeyLeap;
})();
