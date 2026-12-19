/* Leaping monkey, version 2 (naturalist art): a sensorimotor model of arboreal leaping drawn as a live figure.
   Per leap: repeated looks at the gap (each look noisy, noise grows with distance) combined
   with a prior from past gaps; an aim that trades catch probability against effort; a crouch
   and push-off from a springy branch that gives under load and recoils; take-off speed with
   signal-dependent noise; flight with body pitch countered by the tail; a reach correction
   after a feedback delay with the hands tracking the branch; and an outcome that can be a
   clean catch, a one-handed catch and swing, a fingertip slip, a fall caught on a lower
   branch, or a drop to the ground and a climb back. A context-specific push memory (dry vs
   wet bark) learns from where the body came down relative to where it aimed.
   Usage: new MonkeyLeap2(canvas, {mode:'background'|'corner', readout, spark, chart, avoid}) */
(function () {
  const G = 9.81;
  const BH = 0.2;            // centre of mass above the branch when standing (m)
  const HANG = 0.38;         // centre of mass below the hands when hanging (m)
  const RMAX = 0.34;         // furthest the hands reach ahead of the body (m)
  const DELAY = 0.12;        // visual feedback delay before the reach can be adjusted (s)
  const WEBER = 0.06;        // visual noise per look: 6% of the gap
  const SV = 0.035;          // signal-dependent noise on take-off speed
  const STH = 0.02;          // take-off angle noise (rad)
  const ETA = 0.4;           // learning rate of the push memory
  const SLOW = 0.5;          // push and flight shown at half speed
  const PUSH = 0.16;         // push-off duration (s, real time)
  const PUSHD = 0.13;        // distance the body travels during the push (m)

  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(rnd(a, b + 1));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function randn() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function erf(x) {
    const s = Math.sign(x); x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x ** 2)));
  }
  const Phi = x => 0.5 * (1 + erf(x / Math.SQRT2));
  const pdf = (x, m, s) => Math.exp(-(((x - m) / s) ** 2) / 2) / (s * Math.sqrt(2 * Math.PI));
  function range(v, th, H) {
    const vy = v * Math.sin(th), d = vy * vy - 2 * G * H;
    return d < 0 ? null : v * Math.cos(th) * (vy + Math.sqrt(d)) / G;
  }
  function speedFor(A, th, H) {
    const den = 2 * Math.cos(th) ** 2 * (A * Math.tan(th) - H);
    return den > 0.02 ? Math.sqrt(G * A * A / den) : null;
  }

  const COL = {
    ink: '#3a332e', trunk: '#8d8981', bark: '#a29e95', leaf: '#cdd4c4', leaf2: '#bcc5b2', far: '#e7ebec', mid: '#dbe1dc',
    ground: '#bdbcb6', plan: '#3f6ea8', act: '#b0612f', ok: '#4f7f52', warn: '#a4812f', miss: '#b2453c', rain: '#8fa6bd', text: '#5c5c5c'
  };
  // art palette (muted): fur, the far limbs seen through the body, belly, face; bark and foliage tones
  const ART = {
    fur: '#3a332e', furFar: '#6e665f', belly: '#54493f', face: '#a38f80', faceDk: '#7f6c5f', eye: '#1c1815',
    barkLt: '#a6a299', barkDk: '#74706a', fiss: '#6c6862',
    lfBack: '#dde2d8', lfDk: '#a7b19d', lfMid: '#bbc4b0', lfLt: '#d0d7c5', lfFront: '#b5bfa9'
  };

  /* ---------- springy branches ---------- */
  class Branch {
    constructor(tree, dir, h, L, w) {
      this.t = tree; this.dir = dir; this.h = h; this.L = L; this.w = w;
      this.C = clamp(0.05 * (0.07 / w) ** 3, 0.015, 0.16);   // tip sag per body weight (m): thinner gives more
      this.om = 2 * Math.PI * clamp(1.6 * Math.sqrt(0.05 / this.C), 1.0, 3.5);
      this.d = 0; this.v = 0; this.F = 0; this.u = 0;
    }
    get tip() { return this.t.x + this.dir * this.L; }
    uAt(x) { return clamp((x - this.t.x) * this.dir / this.L, 0, 1); }
    yAt(x) { const u = this.uAt(x); return this.h - this.d * u * u; }
    step(dt) {
      const n = Math.ceil(dt / 0.02), h = dt / n;
      for (let i = 0; i < n; i++) {
        const tgt = this.C * this.F * this.u * this.u;
        this.v += (-(this.om ** 2) * (this.d - tgt) - 0.25 * this.om * this.v) * h;
        this.d += this.v * h;
      }
      this.F = 0;
    }
    load(x, F) { this.u = this.uAt(x); this.F = F; }
  }

  /* ---------- the canopy ---------- */
  class World {
    constructor() {
      this.trees = [];
      this.add(0, { hl: 4.2, Ll: 1.1, hr: 4.6, Lr: 1.15 });
      for (let i = 0; i < 5; i++) this.extend();
      this.far = Array.from({ length: 14 }, (_, i) => ({ x: i * 3.3 + rnd(-0.8, 0.8), h: rnd(5, 9), r: rnd(0.9, 1.6) }));
      this.mid = Array.from({ length: 12 }, (_, i) => ({ x: i * 3.7 + rnd(-1, 1), h: rnd(5, 8), r: rnd(0.6, 1.1) }));
    }
    add(x, p) {
      const t = { x, top: Math.max(p.hl, p.hr) + rnd(1.5, 2.3) };
      t.L = new Branch(t, -1, p.hl, p.Ll, rnd(0.045, 0.085));
      t.R = new Branch(t, 1, p.hr, p.Lr, rnd(0.045, 0.085));
      t.low = new Branch(t, -1, Math.max(1.2, p.hl - rnd(1.4, 1.9)), p.Ll + rnd(0.4, 0.7), 0.08);
      t.leaves = Array.from({ length: 7 }, () => ({ dx: rnd(-1.4, 1.4), dy: rnd(-0.8, 0.6), r: rnd(0.55, 1.0), k: Math.random() < 0.5 }));
      t.twigs = [t.L, t.R].map(b => ({ b, a: rnd(0.4, 0.8) }));
      this.trees.push(t);
      return t;
    }
    extend() {
      const p = this.trees[this.trees.length - 1];
      const D = rnd(1.5, 3.2) * (Math.random() < 0.18 ? 1.15 : 1);
      const Ll = rnd(0.9, 1.4);
      const hl = clamp(p.R.h + rnd(-1.0, 0.7), 2.8, 6.2);
      this.add(p.R.tip + D + Ll, { hl, Ll, hr: clamp(hl + rnd(-1.1, 1.1), 2.8, 6.2), Lr: rnd(0.85, 1.3) });
    }
  }

  /* ---------- the brain ---------- */
  class Brain {
    constructor() {
      this.gaps = [2.1, 2.6, 2.3, 2.8];
      this.push = { dry: 1.0, wet: 1.0 };
      this.used = { dry: true, wet: false };
      this.hist = [];
    }
    prior() {
      const g = this.gaps.slice(-14), m = g.reduce((a, b) => a + b, 0) / g.length;
      const sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length);
      return { m, s: Math.max(0.3, sd) + 0.08 };
    }
    // one look at the gap: returns the updated posterior
    look(D, post, hidden) {
      const sd = (WEBER * D + 0.03) * (hidden ? 2.2 : 1);
      const y = D + randn() * sd, w = 1 / sd ** 2, wp = 1 / post.s ** 2;
      return { m: (y * w + post.m * wp) / (w + wp), s: Math.sqrt(1 / (w + wp)), y, sd };
    }
    plan(J) {
      const { mu, s } = J, br = J.to, from = J.from;
      const th = clamp(Math.atan2(J.H0, mu) + 0.55, 0.4, 1.05);
      // the push moves the body before it leaves the branch: plan from the launch point
      const dx = PUSHD * Math.cos(th), dy = PUSHD * Math.sin(th) - 0.06;
      const muL = mu - dx, H = J.H0 - dy;
      const v0 = speedFor(muL, th, H) || 5, R = range(v0, th, H) || muL;
      const dRv = ((range(v0 * 1.01, th, H) || R) - R) / (0.01 * v0);
      const dRt = ((range(v0, th + 0.01, H) || R) - R) / 0.01;
      const sM = Math.hypot(dRv * SV * v0, dRt * STH), sT = Math.hypot(s, sM);
      const Lb = br.L - 0.15, curve = [];
      let best = null;
      for (let k = -15; k <= 30; k++) {
        const off = k * 0.02, A = muL + off;
        const p = Phi((Lb - off) / sT) - Phi((-RMAX - off) / sT);
        const u = p - 0.25 * A;
        curve.push({ off, p, u });
        if (!best || u > best.u) best = { A, off, p, u };
      }
      let thP = th, v = speedFor(best.A, thP, H);
      while (!v && thP < 1.3) { thP += 0.05; v = speedFor(best.A, thP, H); }
      const give = 1 - 0.8 * from.C;                       // energy the springy branch soaks up
      const giveSeen = give * (1 + randn() * 0.012);
      const lam = this.push[J.ctx];
      let note;
      if (J.hidden) note = 'Leaves hide the tip, so it looks again.';
      else if (J.ctx === 'wet' && !this.used.wet) note = 'Wet bark, and no memory for it yet.';
      else if (J.ctx === 'wet') note = 'Wet bark. Recalling the wet push memory.';
      else if (J.looks > 2) note = 'Long gap, so it takes another look.';
      else if (best.off > 0.12) note = 'Unsure, so aiming a little long. Short is worse.';
      else note = 'Clear view. Trusting the eyes.';
      return { th: thP, A: best.A, off: best.off, p: best.p, sT, v, vCmd: v / (lam * giveSeen), lam, give, giveSeen, note, curve, muL, H, dx, dy };
    }
    learn(J) {
      const Ract = J.xc !== null ? J.xc - J.x0 : J.P.A * 0.8;
      const ratio = clamp(Ract / J.P.A, 0.6, 1.4);
      this.push[J.ctx] = clamp(this.push[J.ctx] * (1 + ETA * (Math.sqrt(ratio) - 1)), 0.75, 1.15);
      this.used[J.ctx] = true;
      this.gaps.push(J.D);
      this.hist.push({ err: clamp(J.xc !== null ? J.xc - J.tip : -0.9, -0.9, 1.2), out: J.out, ctx: J.ctx, win: J.to.L - 0.15 });
      if (this.hist.length > 40) this.hist.shift();
    }
  }

  /* ---------- drawing the monkey ---------- */
  // Drawn opaque into a small offscreen canvas and then laid on the figure at the requested alpha,
  // so overlapping parts never darken each other (this keeps the faint flight ghosts clean).
  function ik(bx, by, tx, ty, a, b, bend) {
    const dx = tx - bx, dy = ty - by, d = Math.hypot(dx, dy) || 1e-6;
    const dm = Math.min(d, a + b - 1e-4), ux = dx / d, uy = dy / d;
    const x = (a * a - b * b + dm * dm) / (2 * dm), h = Math.sqrt(Math.max(0, a * a - x * x));
    return [bx + ux * x - uy * h * bend, by + uy * x + ux * h * bend, bx + ux * dm, by + uy * dm];
  }
  // a tapered limb segment with muscle bellies: r1, r2 radii at the joints, bl and br the extra
  // fullness on the left and right of the bone, f where along the segment the belly sits
  function bone(c, x1, y1, x2, y2, r1, r2, bl, br, f) {
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-6, nx = -dy / L, ny = dx / L, a = Math.atan2(dy, dx);
    f = f === undefined ? 0.45 : f; bl = bl || 0; br = br === undefined ? bl : br;
    const mx = x1 + dx * f, my = y1 + dy * f, rm = r1 + (r2 - r1) * f, base = (r1 + r2) / 2;
    const kl = 2 * (rm + bl) - base, kr = 2 * (rm + br) - base;
    c.beginPath();
    c.moveTo(x1 + nx * r1, y1 + ny * r1);
    c.quadraticCurveTo(mx + nx * kl, my + ny * kl, x2 + nx * r2, y2 + ny * r2);
    c.arc(x2, y2, r2, a + Math.PI / 2, a - Math.PI / 2, true);
    c.quadraticCurveTo(mx - nx * kr, my - ny * kr, x1 - nx * r1, y1 - ny * r1);
    c.arc(x1, y1, r1, a - Math.PI / 2, a + Math.PI / 2, true);
    c.closePath(); c.fill();
  }
  // which side of a segment (+1 left, -1 right) faces the point (qx, qy)
  const sideOf = (x1, y1, x2, y2, qx, qy) => ((x2 - x1) * (qy - y1) - (y2 - y1) * (qx - x1)) >= 0 ? 1 : -1;
  function ell(c, x, y, rx, ry, r) { c.beginPath(); c.ellipse(x, y, rx, ry, r || 0, 0, 7); c.fill(); }

  // limb geometry in the body frame
  function armGeo(sx, sy, tx, ty, bend, ang) {
    const [ex, ey, hx, hy] = ik(sx, sy, tx, ty, 0.15, 0.15, bend);
    const fa = Math.atan2(hy - ey, hx - ex);
    // a supporting hand lies flat along the branch (world forward), a reaching or gripping hand follows the forearm
    const wy = Math.sin(ang) * (hx - sx) + Math.cos(ang) * (hy - sy);
    const flat = -ang - 0.1, sup = wy < -0.1 ? 0.85 : 0;
    const ha = fa + wrap(flat - fa) * sup + (sup ? 0 : -0.35);
    return { sx, sy, ex, ey, hx, hy, ha };
  }
  function legGeo(hx, hy, tx, ty, bend, fa) {
    const [kx, ky, ax, ay] = ik(hx, hy, tx, ty, 0.16, 0.16, bend);
    return { hx, hy, kx, ky, ax, ay, fa };
  }
  function drawArm(c, g) {
    const { sx, sy, ex, ey, hx, hy, ha } = g;
    // biceps on the inside of the elbow, triceps on the outside
    const sU = sideOf(sx, sy, ex, ey, hx, hy);
    bone(c, sx, sy, ex, ey, 0.034, 0.021, sU > 0 ? 0.004 : 0.009, sU > 0 ? 0.009 : 0.004, 0.38);
    bone(c, ex, ey, hx, hy, 0.022, 0.0125, 0.005, 0.005, 0.28);
    // hand: palm with curled fingers and a thumb
    const ca = Math.cos(ha), sa = Math.sin(ha);
    ell(c, hx + ca * 0.014, hy + sa * 0.014, 0.027, 0.0145, ha);
    ell(c, hx + ca * 0.036 + sa * 0.006, hy + sa * 0.036 - ca * 0.006, 0.012, 0.011, ha);
    bone(c, hx + ca * 0.006, hy + sa * 0.006, hx + ca * 0.024 + sa * 0.016, hy + sa * 0.024 - ca * 0.016, 0.007, 0.005, 0, 0, 0.5);
  }
  function drawLeg(c, g) {
    const { hx, hy, kx, ky, ax, ay, fa } = g;
    // thigh: heavy, quadriceps in front and hamstrings behind; shank: calf belly on the inside of the knee
    const sT = sideOf(hx, hy, kx, ky, ax, ay), sS = sideOf(kx, ky, ax, ay, hx, hy);
    bone(c, hx, hy, kx, ky, 0.056, 0.027, sT > 0 ? 0.01 : 0.014, sT > 0 ? 0.014 : 0.01, 0.38);
    bone(c, kx, ky, ax, ay, 0.026, 0.014, sS > 0 ? 0.011 : 0.002, sS > 0 ? 0.002 : 0.011, 0.3);
    // a long grasping foot: heel behind the ankle, toes ahead, the big toe opposed below
    const ca = Math.cos(fa), sa = Math.sin(fa);
    bone(c, ax - ca * 0.022, ay - sa * 0.022, ax + ca * 0.092, ay + sa * 0.092, 0.017, 0.0085, 0.003, 0.004, 0.35);
    const ta = fa - 0.75;
    bone(c, ax + ca * 0.03, ay + sa * 0.03, ax + ca * 0.03 + Math.cos(ta) * 0.035, ay + sa * 0.03 + Math.sin(ta) * 0.035, 0.008, 0.006, 0, 0, 0.5);
  }
  function drawTail(c, p) {
    // a smooth, tapering tail through the simulated segments (stored as world angles)
    const n = p.tail.length, P = [[-0.2, 0.02]], R = [0.021];
    for (let i = 0; i < n; i++) {
      const la = p.tail[i] - p.ang, q = P[i];
      P.push([q[0] + 0.065 * Math.cos(la), q[1] + 0.065 * Math.sin(la)]); R.push(0.021 * Math.pow(0.875, i + 1));
    }
    const Lf = [], Rt = [];
    for (let i = 0; i <= n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      const nx = -dy / d, ny = dx / d;
      Lf.push([P[i][0] + nx * R[i], P[i][1] + ny * R[i]]); Rt.push([P[i][0] - nx * R[i], P[i][1] - ny * R[i]]);
    }
    const e = P[n], pe = P[n - 1], ae = Math.atan2(e[1] - pe[1], e[0] - pe[0]);
    c.beginPath(); c.moveTo(Lf[0][0], Lf[0][1]);
    for (let i = 1; i < n; i++) c.quadraticCurveTo(Lf[i][0], Lf[i][1], (Lf[i][0] + Lf[i + 1][0]) / 2, (Lf[i][1] + Lf[i + 1][1]) / 2);
    c.lineTo(Lf[n][0], Lf[n][1]);
    c.arc(e[0], e[1], R[n], ae + Math.PI / 2, ae - Math.PI / 2, true);
    for (let i = n - 1; i > 0; i--) c.quadraticCurveTo(Rt[i][0], Rt[i][1], (Rt[i][0] + Rt[i - 1][0]) / 2, (Rt[i][1] + Rt[i - 1][1]) / 2);
    c.lineTo(Rt[0][0], Rt[0][1]); c.closePath(); c.fill();
    return P;
  }
  function drawTorso(c, hx, hy) {
    // deep chest, narrower loins, a rounded haunch, a short neck running into the head
    c.beginPath();
    c.moveTo(-0.215, 0.03);
    c.bezierCurveTo(-0.21, 0.09, -0.155, 0.11, -0.1, 0.1);
    c.bezierCurveTo(-0.05, 0.09, -0.005, 0.076, 0.045, 0.082);
    c.bezierCurveTo(0.085, 0.09, 0.12, 0.112, 0.158, 0.106);
    c.bezierCurveTo(0.19, 0.102, hx - 0.075, hy + 0.05, hx - 0.035, hy + 0.04);
    c.lineTo(hx - 0.005, hy - 0.04);
    c.bezierCurveTo(hx - 0.035, hy - 0.075, 0.22, -0.01, 0.21, -0.04);
    c.bezierCurveTo(0.205, -0.088, 0.17, -0.125, 0.1, -0.126);
    c.bezierCurveTo(0.05, -0.126, 0.01, -0.085, -0.035, -0.072);
    c.bezierCurveTo(-0.08, -0.064, -0.12, -0.088, -0.165, -0.08);
    c.bezierCurveTo(-0.21, -0.07, -0.232, -0.025, -0.215, 0.03);
    c.closePath(); c.fill();
  }
  function drawHead(c, hx, hy) {
    c.fillStyle = ART.fur;
    ell(c, hx - 0.008, hy + 0.006, 0.058, 0.052);                    // cranium
    ell(c, hx + 0.012, hy - 0.028, 0.05, 0.032, -0.15);              // cheek and jaw
    ell(c, hx + 0.06, hy - 0.026, 0.04, 0.027, -0.22);               // muzzle
    ell(c, hx - 0.042, hy + 0.044, 0.017, 0.021, 0.3);               // ear
    // the bare face, lighter, from under the brow round the muzzle
    c.fillStyle = ART.face;
    c.beginPath();
    c.moveTo(hx + 0.018, hy + 0.012);
    c.quadraticCurveTo(hx + 0.05, hy + 0.024, hx + 0.07, hy + 0.012);
    c.quadraticCurveTo(hx + 0.088, hy + 0.0, hx + 0.1, hy - 0.016);
    c.quadraticCurveTo(hx + 0.104, hy - 0.034, hx + 0.088, hy - 0.044);
    c.quadraticCurveTo(hx + 0.06, hy - 0.058, hx + 0.03, hy - 0.046);
    c.quadraticCurveTo(hx + 0.012, hy - 0.026, hx + 0.018, hy + 0.012);
    c.closePath(); c.fill();
    c.fillStyle = ART.faceDk; ell(c, hx - 0.042, hy + 0.042, 0.008, 0.011, 0.3);   // inside of the ear
    c.fillStyle = ART.eye; ell(c, hx + 0.038, hy + 0.002, 0.009, 0.007, -0.1);
    c.fillStyle = ART.fur; ell(c, hx + 0.036, hy + 0.019, 0.032, 0.012, -0.12);   // brow ridge over the eye
  }
  // the coat: short locks lying back along the outline of the back and the belly, so the edge reads as fur
  function locks() {
    const out = [];
    const cub = (P, t) => {
      const u = 1 - t, x = u * u * u * P[0] + 3 * u * u * t * P[2] + 3 * u * t * t * P[4] + t * t * t * P[6];
      const y = u * u * u * P[1] + 3 * u * u * t * P[3] + 3 * u * t * t * P[5] + t * t * t * P[7];
      const dx = 3 * u * u * (P[2] - P[0]) + 6 * u * t * (P[4] - P[2]) + 3 * t * t * (P[6] - P[4]);
      const dy = 3 * u * u * (P[3] - P[1]) + 6 * u * t * (P[5] - P[3]) + 3 * t * t * (P[7] - P[5]);
      return [x, y, Math.atan2(dy, dx)];
    };
    // back: rump to withers (traversed forwards, so the coat lies against the direction of travel, tipped up)
    const back = [[-0.215, 0.03, -0.21, 0.09, -0.155, 0.11, -0.1, 0.1], [-0.1, 0.1, -0.05, 0.09, -0.005, 0.076, 0.045, 0.082], [0.045, 0.082, 0.085, 0.09, 0.12, 0.112, 0.158, 0.106]];
    back.forEach((P, j) => { for (let i = 0; i < 6; i++) { const [x, y, a] = cub(P, (i + 0.5 + (j === 0 ? 1.5 : 0)) / (j === 0 ? 7.5 : 6)); out.push([x, y, a + Math.PI - 0.5, 0.012 + 0.006 * ((i * 7 + j * 3) % 4) / 3]); } });
    // belly: chest to groin (traversed backwards, so the coat lies along it, tipped down)
    const bel = [[0.21, -0.04, 0.205, -0.088, 0.17, -0.125, 0.1, -0.126], [0.1, -0.126, 0.05, -0.126, 0.01, -0.085, -0.035, -0.072]];
    bel.forEach((P, j) => { for (let i = 0; i < 5; i++) { const [x, y, a] = cub(P, (i + 0.5) / 5); if (j === 0 && i < 2) continue; out.push([x, y, a + 0.45, 0.013 + 0.005 * ((i * 5 + j) % 3) / 2]); } });
    return out;
  }
  const TUFTS = locks();
  const HTUFTS = [[-0.02, 0.055, 2.6, 0.016], [-0.05, 0.035, 2.95, 0.015], [-0.03, -0.043, -2.6, 0.02], [0.0, -0.056, -2.2, 0.015]];
  function tufts(c, list, ox, oy) {
    c.beginPath();
    for (const [x, y, a, l] of list) {
      const ca = Math.cos(a), sa = Math.sin(a), px = ox + x - ca * 0.006, py = oy + y - sa * 0.006, w = 0.0065, L = l + 0.006;
      // a slightly curved lock: wide at the root, curling to a point
      c.moveTo(px - sa * w, py + ca * w);
      c.quadraticCurveTo(px + ca * L * 0.55 - sa * w * 0.9, py + sa * L * 0.55 + ca * w * 0.9, px + ca * L - sa * w * 0.6, py + sa * L + ca * w * 0.6);
      c.quadraticCurveTo(px + ca * L * 0.5, py + sa * L * 0.5, px + sa * w, py - ca * w);
    }
    c.fill();
  }

  let OFF = null, OFFC = null;
  // p: {ang, A:[[x,y],[x,y]], Lg:[[x,y],[x,y]], head:[x,y], foot, tail:[world angles]}
  function drawMonkey(c, p, alpha) {
    if (alpha <= 0.003) return;
    const [hx, hy] = p.head, fa = p.foot || 0, ang = p.ang;
    const arms = [armGeo(0.13, 0.03, p.A[0][0], p.A[0][1], -1, ang), armGeo(0.12, 0.035, p.A[1][0], p.A[1][1], -1, ang)];
    const legs = [legGeo(-0.13, 0.0, p.Lg[0][0], p.Lg[0][1], 1, fa), legGeo(-0.14, 0.005, p.Lg[1][0], p.Lg[1][1], 1, fa)];
    // tail tip for the bounds
    let tx = -0.2, ty = 0.02;
    for (const a of p.tail) { tx += 0.065 * Math.cos(a - ang); ty += 0.065 * Math.sin(a - ang); }
    const pts = [[tx, ty], [hx + 0.12, hy], [hx, hy + 0.08], [hx, hy - 0.07], [-0.25, 0.12], [0.22, -0.13], [-0.25, -0.12], [0.22, 0.12]];
    for (const g of arms) pts.push([g.ex, g.ey], [g.hx, g.hy]);
    for (const g of legs) pts.push([g.kx, g.ky], [g.ax + 0.1 * Math.cos(fa), g.ay + 0.1 * Math.sin(fa)], [g.ax, g.ay]);
    let x = -0.2, y = 0.02;
    for (const a of p.tail) { x += 0.065 * Math.cos(a - ang); y += 0.065 * Math.sin(a - ang); pts.push([x, y]); }
    // device-pixel bounds of the figure
    const T = c.getTransform(), ca = Math.cos(ang), sa = Math.sin(ang);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [u, v] of pts) {
      const bx = u * ca - v * sa, by = u * sa + v * ca, X = T.a * bx + T.c * by + T.e, Y = T.b * bx + T.d * by + T.f;
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
    const k = Math.hypot(T.a, T.b), pad = Math.ceil(0.07 * k) + 2;
    const i0 = Math.floor(x0) - pad, j0 = Math.floor(y0) - pad, w = Math.ceil(x1) + pad - i0, h = Math.ceil(y1) + pad - j0;
    if (w <= 0 || h <= 0 || w > 4000 || h > 4000) return;
    if (!OFF) { OFF = document.createElement('canvas'); OFF.width = 64; OFF.height = 64; }
    if (OFF.width < w || OFF.height < h) { OFF.width = Math.max(OFF.width, w + 32); OFF.height = Math.max(OFF.height, h + 32); OFFC = null; }
    const o = OFFC || (OFFC = OFF.getContext('2d'));
    o.setTransform(1, 0, 0, 1, 0, 0); o.globalAlpha = 1; o.clearRect(0, 0, w, h);
    o.setTransform(T.a, T.b, T.c, T.d, T.e - i0, T.f - j0); o.rotate(ang);
    o.lineCap = 'round'; o.lineJoin = 'round';
    // far limbs, a little lighter so the near ones read in front of them
    o.fillStyle = ART.furFar;
    drawArm(o, arms[1]); drawLeg(o, legs[1]);
    o.fillStyle = ART.fur;
    drawTail(o, p);
    drawTorso(o, hx, hy);
    const lite = alpha < 0.2;      // a faint flight ghost needs only the silhouette
    if (!lite) {
    // a slightly lighter belly
    o.fillStyle = ART.belly;
    o.beginPath(); o.moveTo(0.19, -0.09);
    o.bezierCurveTo(0.16, -0.118, 0.12, -0.122, 0.09, -0.121);
    o.bezierCurveTo(0.04, -0.118, 0.0, -0.08, -0.05, -0.068);
    o.bezierCurveTo(-0.03, -0.054, 0.03, -0.074, 0.1, -0.098);
    o.bezierCurveTo(0.13, -0.104, 0.17, -0.096, 0.19, -0.09);
    o.fill();
    o.fillStyle = ART.fur;
    tufts(o, TUFTS, 0, 0);
    }
    drawLeg(o, legs[0]);
    // the near arm passes under the chin when it reaches forward, so the head is drawn over it
    drawArm(o, arms[0]);
    if (lite) { ell(o, hx - 0.009, hy + 0.007, 0.065, 0.058); ell(o, hx + 0.013, hy - 0.031, 0.056, 0.036, -0.15); ell(o, hx + 0.067, hy - 0.029, 0.045, 0.03, -0.22); }
    else {
      // the head a little larger than the torso alone would suggest, as in a macaque
      o.save(); o.translate(hx, hy); o.scale(1.12, 1.12);
      drawHead(o, 0, 0); o.fillStyle = ART.fur; tufts(o, HTUFTS, 0, 0);
      o.restore();
    }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = Math.min(1, alpha);
    c.drawImage(OFF, 0, 0, w, h, i0, j0, w, h);
    c.restore();
  }

  /* ---------- tree art: shapes made once per tree ---------- */
  // leaf: base (x, y), angle, length, tone index
  function spray(out, x, y, R, n, droop, tone, sz) {
    for (let i = 0; i < n; i++) {
      const a0 = rnd(0, 2 * Math.PI), r = Math.sqrt(Math.random()) * R * 0.8;
      const bx = x + r * Math.cos(a0), by = y + r * Math.sin(a0) * 0.75;
      let a = a0 + rnd(-0.7, 0.7);
      a = a - droop * Math.cos(a) * Math.sign(Math.sin(a) + 0.4) * 0.35;      // leaves hang a little
      const len = rnd(0.085, 0.13) * (sz || 1);
      const ty = by + Math.sin(a) * len - y;
      let tn = tone;
      if (tn === undefined) {
        tn = ty > 0.06 ? 3 : ty < -0.05 ? 1 : 2;
        if (Math.random() < 0.2) tn = clamp(tn + (Math.random() < 0.5 ? -1 : 1), 1, 3);
      }
      out.push([bx, by, a, len, tn]);
    }
  }
  function leafPath(c, l, X, Y, s) {
    const [bx, by, a, len] = l, ca = Math.cos(a), sa = Math.sin(a), w = len * 0.42;
    const x0 = X(bx), y0 = Y(by), ex = x0 + ca * len * s, ey = y0 - sa * len * s;
    const mx = x0 + ca * len * s * 0.45, my = y0 - sa * len * s * 0.45, nx = -sa * w * s, ny = -ca * w * s;
    c.moveTo(x0, y0); c.quadraticCurveTo(mx + nx, my + ny, ex, ey); c.quadraticCurveTo(mx - nx, my - ny, x0, y0);
  }
  function treeArt(t) {
    const hmax = Math.max(t.L.h, t.R.h), yMin = hmax + 0.62, tTop = t.top - 0.55;
    const A = { tTop, lean: rnd(-0.015, 0.015), limbs: [], twigs: [], leaves: [], front: [], fiss: [], spr: null };
    // bark fissures on the trunk, as fractions of the local half width
    for (let i = 0; i < 7; i++) { const y = rnd(0.25, tTop - 0.6); A.fiss.push([rnd(-0.55, 0.55), y, rnd(0.35, 0.9), rnd(-0.12, 0.12)]); }
    // the crown: limbs spreading up from the top of the trunk, ending in leaf clusters
    const cx = t.x + rnd(-0.15, 0.15), cy = Math.max(t.top - 0.2, yMin + 0.75), rx = rnd(1.15, 1.5), ry = rnd(0.7, 0.9);
    const nL = rint(3, 4), ends = [];
    const qb = (L, u) => [(1 - u) * (1 - u) * L[0] + 2 * u * (1 - u) * L[2] + u * u * L[4], (1 - u) * (1 - u) * L[1] + 2 * u * (1 - u) * L[3] + u * u * L[5]];
    for (let i = 0; i < nL; i++) {
      const side = i % 2 ? 1 : -1, sp = (i < 2 ? rnd(0.6, 0.95) : rnd(0.25, 0.5)) * rx;
      const ex = cx + side * sp, ey = Math.max(yMin + 0.2, cy + (i < 2 ? rnd(-0.3, 0.1) : rnd(0.25, 0.6)) * ry);
      const y0 = tTop - (i < 2 ? rnd(0.35, 0.7) : rnd(0.05, 0.25));
      const L = [t.x, y0, t.x + side * sp * rnd(0.3, 0.5), (y0 + ey) / 2 + rnd(0.05, 0.25), ex, ey, i < 2 ? 0.06 : 0.048];
      A.limbs.push(L); ends.push([ex, ey]);
      // a fork part way out, turning upward
      const u = rnd(0.45, 0.65), [fx, fy] = qb(L, u), gx = fx + side * rnd(0.1, 0.35), gy = fy + rnd(0.35, 0.6);
      A.limbs.push([fx, fy, (fx + gx) / 2 + side * 0.05, (fy + gy) / 2, gx, gy, 0.03]); ends.push([gx, gy]);
    }
    A.limbs.push([t.x, tTop - 0.2, t.x + rnd(-0.1, 0.1), cy, cx + rnd(-0.15, 0.15), cy + ry * 0.8, 0.045]);
    ends.push([A.limbs[A.limbs.length - 1][4], A.limbs[A.limbs.length - 1][5]]);
    const cl = [];
    for (const [ex, ey] of ends) {
      cl.push([ex, ey, rnd(0.2, 0.26)]);
      // side twigs per limb end
      for (let j = 0; j < 1; j++) {
        const a = rnd(0.3, 2.8), d = rnd(0.25, 0.42), qx = ex + Math.cos(a) * d, qy = Math.max(yMin + 0.1, ey + Math.sin(a) * d * 0.8);
        A.twigs.push([ex, ey, qx, qy]); cl.push([qx, qy, rnd(0.15, 0.22)]);
      }
    }
    // extra clusters filling the dome, kept above the branches the monkey uses
    let g = 0;
    while (cl.length < 30 && g++ < 300) {
      const u = rnd(-1, 1), v = rnd(-1, 1);
      if (u * u + v * v > 1) continue;
      const qx = cx + u * rx, qy = cy + v * ry;
      if (qy < yMin + 0.12) continue;
      cl.push([qx, qy, rnd(0.15, 0.24)]);
      let best = ends[0], bd = 1e9;
      for (const e of ends) { const d = Math.hypot(e[0] - qx, e[1] - qy); if (d < bd) { bd = d; best = e; } }
      if (bd < 0.9) A.twigs.push([best[0], best[1], qx, qy]);
    }
    // a few clusters further back, lighter and cooler, for depth inside the crown
    const back = [];
    for (let i = 0; i < 13; i++) {
      const u = rnd(-1, 1) * 1.05, v = rnd(-0.6, 1.1);
      const qy = cy + v * ry; if (qy < yMin + 0.2) continue;
      spray(back, cx + u * rx, qy, rnd(0.25, 0.34), 26, 0.5, 0, 1.15);
    }
    const fr = [];
    for (const [qx, qy, R] of cl) spray(fr, qx, qy, R, Math.round(R * 105), 0.6, undefined, 1.12);
    A.leaves = back.concat(fr.sort((a, b) => a[4] - b[4]));
    // one low spray in front, at the edge of the crown, for depth over the figure
    const fx = cx + (Math.random() < 0.5 ? -1 : 1) * rx * rnd(0.55, 0.85), fy = Math.max(yMin + 0.15, cy - ry * rnd(0.3, 0.6));
    spray(A.front, fx, fy, 0.2, 11, 0.7, 4);
    // decorative twigs rising from the real branches, each with a small spray, clear of the walking surface
    A.bt = [];
    for (const b of [t.L, t.R, t.low]) {
      const n = Math.random() < 0.6 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const u = n === 2 ? (i ? rnd(0.62, 0.78) : rnd(0.3, 0.45)) : rnd(0.35, 0.7), xa = t.x + b.dir * b.L * u;
        const th = rnd(0.95, 1.3), len = rnd(0.42, 0.62), dx = b.dir * Math.cos(th) * len, dy = Math.sin(th) * len;
        const lv = [];
        spray(lv, dx, dy + 0.02, 0.19, 14, 0.6);
        const fk = Math.random() < 0.6 ? [dx * 0.55, dy * 0.55, dx * 0.55 + b.dir * 0.18, dy * 0.55 + 0.16] : null;
        if (fk) spray(lv, fk[2], fk[3] + 0.02, 0.14, 9, 0.6, undefined, 0.9);
        A.bt.push({ b, xa, dx, dy, fk, lv: lv.sort((p, q) => p[4] - q[4]) });
      }
    }
    // bounds of the crown sprite
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const grow = (x, y, m) => { x0 = Math.min(x0, x - m); x1 = Math.max(x1, x + m); y0 = Math.min(y0, y - m); y1 = Math.max(y1, y + m); };
    for (const l of A.leaves) grow(l[0], l[1], 0.16);
    for (const L of A.limbs) { grow(L[0], L[1], 0.08); grow(L[4], L[5], 0.08); }
    A.box = [x0, y0, x1, y1];
    return A;
  }
  // per far or mid tree: a scalloped crown outline (one shape, cheap to fill), made once; it winds
  // clockwise on screen like the stem, so overlaps fill as one tone instead of cutting holes
  function farArt(f) {
    const n = rint(15, 19), pts = [], rot = rnd(0, 6.3);
    for (let i = 0; i < n; i++) {
      const a = rot - (i / n) * 2 * Math.PI + rnd(-0.08, 0.08), q = rnd(0.86, 1.1) * (1 + 0.1 * Math.sin(i * 1.7));
      pts.push([Math.cos(a) * 1.25 * q, Math.sin(a) * 0.95 * q + (Math.sin(a) > 0 ? 0.1 : 0)]);
    }
    f.art = { pts, bump: rnd(0.12, 0.18) };
    return f.art;
  }
  const leafTone = [ART.lfBack, ART.lfDk, ART.lfMid, ART.lfLt, ART.lfFront];
  // draw a small static piece once into its own canvas: box [x0, y0, x1, y1] in metres, k pixels per metre
  function bake(old, k, box, fn) {
    const [x0, y0, x1, y1] = box, w = Math.max(1, Math.ceil((x1 - x0) * k)), h = Math.max(1, Math.ceil((y1 - y0) * k));
    const cv = old ? old.cv : document.createElement('canvas');
    cv.width = w; cv.height = h;
    const o = cv.getContext('2d');
    o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, w, h); o.globalAlpha = 1; o.lineCap = 'round'; o.lineJoin = 'round';
    fn(o, x => (x - x0) * k, y => (y1 - y) * k);
    return { k, cv, w, h, box };
  }
  function leafBox(list, m) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const l of list) { x0 = Math.min(x0, l[0] - m); x1 = Math.max(x1, l[0] + m); y0 = Math.min(y0, l[1] - m); y1 = Math.max(y1, l[1] + m); }
    return [x0, y0, x1, y1];
  }

  /* ---------- the simulation and figure ---------- */
  const all = [];
  class MonkeyLeap2 {
    constructor(canvas, opt) {
      this.cv = canvas; this.c = canvas.getContext('2d');
      this.mode = opt.mode || 'corner'; this.bg = this.mode === 'background';
      this.ro = opt.readout || null; this.spark = opt.spark || null; this.chart = opt.chart || null;
      this.avoid = opt.avoid || null;
      this.viewH = this.bg ? 12 : 5;
      this.fade = this.bg ? 0.7 : 1;
      this.ms = this.bg ? 1.4 : 1.3;      // the monkey is drawn a little larger than life so it reads at small sizes
      this.visible = true; this.paused = false;
      this.reset(); this.resize();
      new ResizeObserver(() => { this.resize(); this.draw(); }).observe(canvas);
      new IntersectionObserver(es => { this.visible = es[0].isIntersecting; MonkeyLeap2.tick(); }).observe(canvas);
      all.push(this);
    }
    reset() {
      this.w = new World(); this.b = new Brain();
      this.ti = 0; this.n = 0; this.ctx = 'dry'; this.ctxLeft = rint(8, 12); this.rainA = 0;
      const t = this.w.trees[0];
      this.m = { x: t.x + 0.18, y: t.R.h + BH, ang: 0, om: 0, ph: 0, cr: 0, tail: Array.from({ length: 9 }, (_, i) => Math.PI - 0.3 - i * 0.08), headBob: 0 };
      this.path = [{ k: 'br', br: t.R, to: t.R.tip - 0.08 }];
      this.on = t.R; this.phase = 'walk'; this.t = 0; this.J = null; this.annoA = 0;
      this.cam = this.m.x - 2; this.camY = this.bg ? -0.35 : this.m.y + 2.7 - this.viewH;
    }
    resize() {
      const r = this.cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
      this.W = Math.max(1, r.width); this.H = Math.max(1, r.height); this.dpr = d;
      this.cv.width = Math.round(this.W * d); this.cv.height = Math.round(this.H * d);
      this.s = this.H / this.viewH;
      if (this.W / this.s < 6) this.s = this.W / 6;
    }
    get trees() { return this.w.trees; }
    /* ----- state machine ----- */
    step(dt) {
      const m = this.m, sdt = dt * SLOW;
      this.t += dt;
      this.rainA = lerp(this.rainA, this.ctx === 'wet' ? 1 : 0, Math.min(1, dt * 1.5));
      const prevAng = m.ang;
      const ph = this.phase, J = this.J;
      if (ph === 'walk') {
        if (J) this.annoA = Math.max(0, this.annoA - dt * 0.6);
        this.walk(dt);
      } else if (ph === 'look') {
        // head bobs: each look is a fresh, noisy sample of the gap
        this.stand(dt);
        const k = Math.floor(this.t / 0.55);
        m.headBob = Math.sin((this.t % 0.55) / 0.55 * Math.PI) * 0.05;
        if (k > J.looks - 1 && J.looks < J.maxLooks && !J.stop) {
          const r = this.b.look(J.D, { m: J.mu, s: J.s }, J.hidden);
          J.mu = r.m; J.s = r.s; J.seen.push(r.y); J.sd1 = r.sd; J.looks++;
          if (J.s < 0.12 || J.looks >= J.maxLooks) J.stop = true;
          this.readout('look');
        }
        this.annoA = Math.min(1, this.annoA + dt * 2);
        if (J.stop && this.t > J.looks * 0.55 + 0.1) { J.P = this.b.plan(J); this.readout('plan'); this.chartDraw(); this.phase = 'crouch'; this.t = 0; }
      } else if (ph === 'crouch') {
        m.headBob = 0;
        m.cr = smooth(this.t / 0.5);
        this.stand(dt, 1 + 0.4 * m.cr);
        m.ang = lerp(m.ang, 0.12, Math.min(1, dt * 5));
        if (this.t > 0.85) { this.phase = 'push'; this.t = 0; J.sx = m.x; J.sy = m.y; }
      } else if (ph === 'push') {
        const P = J.P, f = clamp(this.t * SLOW / PUSH, 0, 1), e = f * f;
        m.x = J.sx + PUSHD * e * Math.cos(P.th); m.y = J.sy + (PUSHD * Math.sin(P.th)) * e;
        m.cr = 1 - f; m.ang = lerp(0.12, P.th * 0.7, f);
        this.on.load(J.sx, 1 + 2.2 * Math.sin(Math.PI * Math.min(1, f * 1.2)));
        if (f >= 1) this.launch();
      } else if (ph === 'flight') {
        const ft = (J.ft += sdt);
        m.x = J.x0 + J.vx * ft; m.y = J.y0 + J.vy * ft - G * ft * ft / 2;
        const prog = clamp(ft / (J.tc || 0.8), 0, 1);
        m.ang = lerp(J.th * 0.7, -0.2, smooth(prog));
        J.trail.push([m.x, m.y]);
        if (ft - J.lastGhost > 0.13) { J.lastGhost = ft; J.ghosts.push({ x: m.x, y: m.y, pose: this.pose() }); }
        if (J.tc !== null && ft >= J.tc) this.contact();
        else if (J.tc === null && ft > 0.9) this.toFall();
      } else if (ph === 'slip') {
        // fingers on the tip for a moment, then the grip fails
        const hx = J.hand[0];
        m.x += J.vx * 0.25 * sdt; m.y = lerp(m.y, J.to.yAt(hx) - HANG * 0.6, Math.min(1, dt * 6));
        J.to.load(hx, 0.8);
        if (this.t > 0.45) { J.vx *= 0.3; J.vy = -0.6; J.fx = m.x; J.fy = m.y; J.ft2 = 0; this.phase = 'fall'; this.t = 0; }
      } else if (ph === 'fall') {
        J.ft2 += sdt;
        m.x = J.fx + J.vx * J.ft2; m.y = J.fy + J.vy * J.ft2 - G * J.ft2 * J.ft2 / 2;
        m.ang = lerp(m.ang, -0.6, Math.min(1, dt * 2));
        J.trail.push([m.x, m.y]);
        const lo = J.next.low, inLow = (m.x - lo.t.x) * lo.dir > 0.05 && (m.x - lo.t.x) * lo.dir < lo.L;
        if (inLow && m.y <= lo.yAt(m.x) - 0.05 && m.y > lo.yAt(m.x) - 0.6 && !J.passedLow) {
          J.hand = [m.x + 0.05, lo.yAt(m.x + 0.05)]; this.hang(lo, 'swing', 0.8); J.caughtLow = true;
        } else if (m.y <= BH * 0.6) {
          m.y = BH * 0.6; this.phase = 'ground'; this.t = 0; m.vland = Math.abs(J.vy - G * J.ft2);
        }
        if (inLow && m.y < lo.yAt(m.x) - 0.6) J.passedLow = true;
      } else if (ph === 'hang') {
        // a pendulum about the hands, damped by the arms
        const hx = J.hand[0], br = J.hold, hy = br.yAt(hx);
        J.phd += (-(G / HANG) * Math.sin(J.phi) - J.damp * J.phd) * dt * 0.75;
        J.phi += J.phd * dt * 0.75;
        m.x = hx + HANG * Math.sin(J.phi); m.y = hy - HANG * Math.cos(J.phi);
        m.ang = J.phi + Math.PI / 2;
        br.load(hx, 1 + 0.6 * Math.abs(J.phd));
        if (this.t > J.hangT) { this.phase = 'mantle'; this.t = 0; J.mx = m.x; J.my = m.y; J.mang = m.ang; }
      } else if (ph === 'mantle') {
        const br = J.hold, e = smooth(this.t / 0.8), xf = clamp(J.hand[0] - 0.05, Math.min(br.tip, br.t.x) + 0.1, Math.max(br.tip, br.t.x) - 0.15);
        m.x = lerp(J.mx, xf, e); m.y = lerp(J.my, br.yAt(xf) + BH, e) + 0.12 * Math.sin(Math.PI * e);
        m.ang = lerp(J.mang, 0, e);
        br.load(m.x, 1);
        if (this.t >= 0.8) { this.on = br; this.settle(); }
      } else if (ph === 'land') {
        // feet first on top: absorb the impact by crouching, the branch bends and rings
        const br = J.to, e = smooth(this.t / 0.5);
        m.x = lerp(J.xl, J.xf, e); m.y = br.yAt(m.x) + BH - 0.07 * Math.sin(Math.PI * e);
        m.ang = lerp(m.ang, 0, Math.min(1, dt * 8)); m.cr = Math.sin(Math.PI * e);
        br.load(m.x, 1 + 1.5 * (1 - e));
        if (this.t >= 0.5) { this.on = br; this.settle(); }
      } else if (ph === 'ground') {
        m.cr = Math.sin(Math.PI * smooth(this.t / 0.5)); m.ang = lerp(m.ang, 0, Math.min(1, dt * 8));
        m.y = BH * 0.6 + 0.08 * (1 - m.cr);
        if (this.t > 0.6) { this.on = null; this.settle(); }
      } else if (ph === 'rest') {
        this.stand(dt);
        if (this.t > 1.4) this.nextPath();
      }
      // body rotation rate drives the tail (it swings against the body, as in a leaping primate)
      m.om = lerp(m.om, wrap(m.ang - prevAng) / Math.max(dt, 1e-3), 0.3);
      this.tailStep(dt);
      for (const t of this.trees) { t.L.step(dt); t.R.step(dt); t.low.step(dt); }
      // camera
      const anchor = this.anchor();
      this.cam = lerp(this.cam, m.x - anchor / this.s, Math.min(1, dt * 1.2));
      if (!this.bg) {
        const act = J && ph !== 'walk' && ph !== 'rest';
        const yw = (act ? Math.max(J.y00 || m.y, J.to.h + BH) : m.y) + 2.75 - this.H / this.s;
        this.camY = lerp(this.camY, yw, Math.min(1, dt * 1.5));
      }
      while (this.trees.length < this.ti + 5) this.w.extend();
      while (this.ti > 2) { this.trees.shift(); this.ti--; }
    }
    anchor() {
      const r = this.avoid && this.avoid();
      if (r && this.W - r.r > 2.8 * this.s) return r.r + 0.15 * this.s;     // take off at the edge of the text, leap into the right margin
      return this.W * (this.bg ? 0.6 : 0.42);
    }
    stand(dt, F) { const m = this.m; if (this.on) { m.y = this.on.yAt(m.x) + BH - 0.07 * (m.cr || 0); this.on.load(m.x, F || 1); } }
    walk(dt) {
      const m = this.m, seg = this.path[0];
      if (!seg) { this.beginLook(); return; }
      m.cr = 0; m.headBob = 0;
      if (seg.k === 'br' || seg.k === 'ground') {
        const dx = seg.to - m.x, st = 1.3 * dt;
        m.ang = lerp(m.ang, 0, Math.min(1, dt * 8));
        if (Math.abs(dx) <= st) { m.x = seg.to; this.path.shift(); } else m.x += Math.sign(dx) * st;
        m.ph += st * 2 * Math.PI / 0.55;
        if (seg.k === 'br') { this.on = seg.br; m.y = seg.br.yAt(m.x) + BH; seg.br.load(m.x, 1); } else { this.on = null; m.y = BH * 0.6 + 0.05; }
      } else if (seg.k === 'trunk') {
        const dy = seg.to - m.y, st = 0.9 * dt;
        m.ang = lerp(m.ang, Math.PI / 2, Math.min(1, dt * 8)); this.on = null;
        m.x = lerp(m.x, seg.x, Math.min(1, dt * 8));
        if (Math.abs(dy) <= st) { m.y = seg.to; this.path.shift(); } else m.y += Math.sign(dy) * st;
        m.ph += st * 2 * Math.PI / 0.45;
      }
    }
    beginLook() {
      const cur = this.trees[this.ti], nx = this.trees[this.ti + 1];
      if (--this.ctxLeft <= 0) { this.ctx = this.ctx === 'dry' ? 'wet' : 'dry'; this.ctxLeft = this.ctx === 'wet' ? rint(6, 9) : rint(8, 13); }
      const m = this.m, to = nx.L, tip = to.tip, D = tip - m.x, H0 = to.h - cur.R.h;
      const pr = this.b.prior(), hidden = Math.random() < 0.2;
      this.n++;
      this.J = {
        n: this.n, from: cur.R, to, next: nx, tip, D, H0, ctx: this.ctx, hidden, prior: pr, mu: pr.m, s: pr.s, seen: [], looks: 0,
        maxLooks: D > 2.7 || hidden ? 4 : 3, stop: false, xs: m.x, y00: m.y, trail: [], ghosts: [], ft: 0, lastGhost: -1, done: false
      };
      this.phase = 'look'; this.t = 0; this.annoA = 0;
      this.readout('start');
    }
    launch() {
      const J = this.J, P = J.P, m = this.m, lamTrue = J.ctx === 'wet' ? 0.8 : 1.0;
      const v = P.vCmd * lamTrue * P.give * (1 + SV * randn()), th = P.th + STH * randn();
      J.x0 = m.x; J.y0 = m.y; J.th = th; J.v = v; J.vx = v * Math.cos(th); J.vy = v * Math.sin(th);
      // where the body crosses the grasp height of the target branch
      const yg = J.to.h + 0.1, d = J.vy ** 2 - 2 * G * (yg - J.y0);
      if (d >= 0) { J.tc = (J.vy + Math.sqrt(d)) / G; J.xc = J.x0 + J.vx * J.tc; } else { J.tc = null; J.xc = null; }
      // in-flight correction: after the delay, a noisy look at where the body will come down sets the reach
      if (J.xc !== null) {
        const seen = J.xc + randn() * 0.05;
        J.reach = clamp(J.tip - seen + 0.08, 0.1, RMAX);
        const margin = J.xc + J.reach - J.tip;
        const pSlip = J.ctx === 'wet' ? 0.9 : 0.55;
        if (margin < 0) J.out = 'fall';
        else if (J.xc > J.to.t.x - 0.12) J.out = 'cling';
        else if (margin < 0.05) J.out = Math.random() < pSlip ? 'slip' : 'swing';
        else if (margin < 0.14) J.out = 'swing';
        else if (J.xc > J.tip + 0.22) J.out = 'feet';
        else J.out = 'grab';
      } else { J.reach = RMAX; J.out = 'fall'; }
      J.ok = J.out !== 'fall' && J.out !== 'slip';
      this.on.v += 0.9;               // the take-off branch recoils
      this.on = null;
      this.phase = 'flight'; this.t = 0; m.cr = 0;
    }
    contact() {
      const J = this.J, m = this.m, br = J.to;
      const hx = clamp(J.xc + J.reach, J.tip + 0.02, br.t.x - 0.12);
      J.hand = [hx, br.yAt(hx)];
      const vyc = J.vy - G * J.tc;
      br.v += 0.35 * Math.abs(vyc);   // impact sets the landing branch ringing
      this.finish();
      if (J.out === 'grab') this.hang(br, 'grab', 2.4);
      else if (J.out === 'swing') this.hang(br, 'swing', 0.7);
      else if (J.out === 'slip') { this.phase = 'slip'; this.t = 0; }
      else if (J.out === 'feet') { J.xl = m.x; J.xf = clamp(J.xc + 0.1, J.tip + 0.15, br.t.x - 0.15); this.phase = 'land'; this.t = 0; }
      else if (J.out === 'cling') { J.hand = [br.t.x - 0.14, br.h + 0.1]; this.hang(br, 'grab', 3.0); }
      else this.toFall();
    }
    toFall() {
      const J = this.J, m = this.m, ft = J.ft;
      J.fx = m.x; J.fy = m.y; J.vy = J.vy - G * ft; J.ft2 = 0;
      if (!J.done) this.finish();
      this.phase = 'fall'; this.t = 0;
    }
    hang(br, kind, damp) {
      const J = this.J, m = this.m;
      J.hold = br; J.damp = damp; J.hangT = kind === 'grab' ? 1.0 : 2.6;
      const dx = m.x - J.hand[0], dy = m.y - J.hand[1];
      J.phi = Math.atan2(dx, -dy);
      const vx = J.vx * 0.8, vy = (J.vy - G * (J.ft2 !== undefined ? J.ft2 : J.tc || 0)) * 0.5;
      J.phd = clamp((vx * Math.cos(J.phi) + vy * Math.sin(J.phi)) / HANG, -6, 6);
      J.hangKind = kind;
      this.phase = 'hang'; this.t = 0;
    }
    settle() { this.phase = 'rest'; this.t = 0; this.m.cr = 0; }
    finish() {
      if (this.J.done) return;
      this.J.done = true; this.b.learn(this.J); this.readout('land'); this.drawSpark();
    }
    nextPath() {
      const nx = this.trees[this.ti + 1], m = this.m;
      this.ti++;
      const xL = nx.x - 0.17, xR = nx.x + 0.17, yr = nx.R.h + BH, p = [];
      if (this.on) p.push({ k: 'br', br: this.on, to: xL + 0.02 }); else p.push({ k: 'ground', to: xL });
      p.push({ k: 'trunk', x: xL, to: yr }, { k: 'br', br: nx.R, to: xR }, { k: 'br', br: nx.R, to: nx.R.tip - 0.08 });
      void m;
      this.path = p; this.phase = 'walk'; this.t = 0;
    }
    /* ----- pose ----- */
    tailStep(dt) {
      const m = this.m, ph = this.phase, n = m.tail.length;
      let base, curl, k;
      if (ph === 'hang' || ph === 'slip') { base = -Math.PI / 2 - 0.2; curl = 0.05; k = 6; }
      else if (ph === 'flight' || ph === 'fall') { base = m.ang + Math.PI + 0.35 - 0.25 * clamp(m.om, -4, 4); curl = -0.12; k = 10; }
      else if (this.path[0] && this.path[0].k === 'trunk' && ph === 'walk') { base = -Math.PI / 2; curl = 0.04; k = 6; }
      else { base = m.ang + Math.PI + 0.75; curl = -0.2 + 0.05 * Math.sin(m.ph * 0.5); k = 7; }
      let prev = base;
      for (let i = 0; i < n; i++) {
        const tgt = i === 0 ? base : prev + curl;
        m.tail[i] += wrap(tgt - m.tail[i]) * Math.min(1, dt * k * (1 - i * 0.06));
        prev = m.tail[i];
      }
    }
    pose() {
      const m = this.m, ph = this.phase, J = this.J, s1 = Math.sin(m.ph), c1 = Math.cos(m.ph);
      let A, Lg, head = [0.27, 0.07 + (m.headBob || 0) * 0.3], foot = 0;
      const sup = -BH + 0.07 * (m.cr || 0);
      if (ph === 'walk' && this.path[0] && this.path[0].k === 'trunk') {
        // climbing: limbs grip the trunk on the belly side
        A = [[0.18 + 0.06 * s1, -0.14], [0.18 - 0.06 * s1, -0.12]];
        Lg = [[-0.12 - 0.06 * s1, -0.15], [-0.12 + 0.06 * s1, -0.13]]; foot = -1.2;
      } else if (ph === 'walk' || ph === 'rest' || ph === 'ground') {
        const sw = ph === 'walk' ? 1 : 0;
        A = [[0.16 + 0.07 * s1 * sw, sup + 0.03 * Math.max(0, c1) * sw], [0.16 - 0.07 * s1 * sw, sup + 0.03 * Math.max(0, -c1) * sw]];
        Lg = [[-0.12 - 0.07 * s1 * sw, sup + 0.03 * Math.max(0, -c1) * sw], [-0.12 + 0.07 * s1 * sw, sup + 0.03 * Math.max(0, c1) * sw]];
      } else if (ph === 'look' || ph === 'crouch') {
        const cr = m.cr || 0;
        A = [[0.17, sup], [0.14, sup]];
        Lg = [[-0.06 - 0.04 * cr, sup], [-0.1 - 0.04 * cr, sup]];
        head = [0.27 + (m.headBob || 0), 0.08 + (m.headBob || 0) * 0.4];
      } else if (ph === 'push') {
        // legs extend behind as the body leaves the branch
        const f = 1 - (m.cr || 0);
        A = [[0.3 + 0.08 * f, 0.06], [0.28 + 0.06 * f, 0.02]];
        Lg = [[-0.12 - 0.2 * f, sup - 0.04 * f], [-0.15 - 0.18 * f, sup - 0.06 * f]]; foot = -2.6;
      } else if (ph === 'flight') {
        const prog = clamp(J.ft / (J.tc || 0.8), 0, 1);
        // early: legs trail; mid: tucked; late: hands reach for the branch
        const tuck = smooth((prog - 0.15) / 0.4);
        Lg = [[lerp(-0.4, -0.06, tuck), lerp(-0.08, -0.16, tuck)], [lerp(-0.37, -0.1, tuck), lerp(-0.12, -0.18, tuck)]];
        foot = lerp(-2.8, -0.3, tuck);
        const reach = J.ft * 1 < DELAY ? 0.18 : lerp(0.18, J.reach, smooth((prog - 0.3) / 0.5));
        let tx = 0.14 + reach, ty = 0.04;
        if (prog > 0.55 && J.hand === undefined) {
          // track the branch tip with the hands, within reach
          const wx = J.tip + 0.03 - m.x, wy = J.to.yAt(J.tip) - m.y, ca = Math.cos(-m.ang), sa = Math.sin(-m.ang);
          const lx = wx * ca - wy * sa, ly = wx * sa + wy * ca, dd = Math.hypot(lx - 0.13, ly - 0.03), k = Math.min(1, (RMAX + 0.1) / (dd || 1));
          const w = smooth((prog - 0.55) / 0.3);
          tx = lerp(tx, 0.13 + (lx - 0.13) * k, w); ty = lerp(ty, 0.03 + (ly - 0.03) * k, w);
        }
        A = [[tx, ty], [tx - 0.03, ty - 0.03]];
      } else if (ph === 'hang' || ph === 'slip' || ph === 'mantle') {
        // hands on the branch: place them in the body frame
        const hx = J.hand ? J.hand[0] : m.x, hy = (J.hold || J.to).yAt(hx), ca = Math.cos(-m.ang), sa = Math.sin(-m.ang);
        const wx = hx - m.x, wy = hy - m.y, lx = wx * ca - wy * sa, ly = wx * sa + wy * ca;
        A = [[lx, ly], [lx - 0.04, ly]];
        const sw = ph === 'hang' ? Math.sin(this.t * 4) * 0.04 : 0;
        Lg = ph === 'mantle' ? [[-0.1, -0.16], [-0.14, -0.18]] : [[-0.3 + sw, -0.05], [-0.28 - sw, -0.1]];
        foot = -2.2;
      } else { // fall
        const f = Math.sin(this.t * 9) * 0.05;
        A = [[0.15 + f, 0.32], [0.24 - f, 0.26]];
        Lg = [[-0.32, -0.1 + f], [-0.22, 0.04 - f]]; foot = -2;
      }
      return { ang: m.ang, A, Lg, head, foot, tail: m.tail.slice() };
    }
    /* ----- readout ----- */
    readout(when) {
      if (!this.ro) return;
      const J = this.J, P = J.P, q = k => this.ro.querySelector('[data-k="' + k + '"]');
      const set = (k, v) => { const e = q(k); if (e) e.textContent = v; };
      if (when === 'start') {
        set('n', 'Leap ' + J.n + (J.ctx === 'wet' ? ', rain' : ''));
        set('note', J.hidden ? 'Leaves hide the branch tip.' : 'Sizing up the gap.');
        set('prior', J.prior.m.toFixed(2) + ' m, sd ' + J.prior.s.toFixed(2));
        for (const k of ['looks', 'belief', 'aim', 'v', 'give', 'p']) set(k, '...');
        set('out', 'looking'); const o = q('out'); if (o) o.style.color = '';
      } else if (when === 'look') {
        set('looks', J.looks + ' (each sd ' + J.sd1.toFixed(2) + ' m)');
        set('belief', J.mu.toFixed(2) + ' m, sd ' + J.s.toFixed(2));
      } else if (when === 'plan') {
        set('note', P.note);
        set('aim', (P.A + P.dx).toFixed(2) + ' m (' + (P.off >= 0 ? '+' : '') + P.off.toFixed(2) + ')');
        set('v', P.v.toFixed(1) + ' m/s at ' + Math.round(P.th * 180 / Math.PI) + '\u00b0');
        set('give', Math.round((1 - P.giveSeen) * 100) + '% of the push');
        set('p', Math.round(P.p * 100) + '%');
        set('out', 'in the air');
      } else {
        const names = { grab: 'caught with both hands', swing: 'one hand, swung up', slip: 'fingertips slipped', feet: 'landed on its feet', cling: 'long, clung to the trunk', fall: 'missed' };
        const err = J.xc !== null ? J.xc - J.tip : null;
        set('out', names[J.out] + (err !== null ? ', ' + (err >= 0 ? '+' : '') + err.toFixed(2) + ' m' : ''));
        const o = q('out'); if (o) o.style.color = J.ok ? (J.out === 'swing' ? COL.warn : COL.ok) : COL.miss;
        set('mem', 'dry ' + this.b.push.dry.toFixed(2) + ', wet ' + (this.b.used.wet ? this.b.push.wet.toFixed(2) : 'untried'));
      }
    }
    canvas2(cv) {
      const r = cv.getBoundingClientRect(), d = this.dpr || 1;
      cv.width = Math.max(1, Math.round(r.width * d)); cv.height = Math.max(1, Math.round(r.height * d));
      const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, r.width, r.height);
      return [c, r.width, r.height];
    }
    drawSpark() {
      if (!this.spark) return;
      const [c, W, H] = this.canvas2(this.spark), h = this.b.hist, n = 24, y = e => H / 2 - e * (H / 2.4);
      const dx = W / n, st = Math.max(0, h.length - n);
      for (let i = st; i < h.length; i++) {
        const x = (i - st) * dx;
        if (h[i].ctx === 'wet') { c.fillStyle = 'rgba(143,166,189,0.18)'; c.fillRect(x, 0, dx, H); }
        c.fillStyle = 'rgba(0,0,0,0.06)'; c.fillRect(x, y(h[i].win), dx, y(-RMAX) - y(h[i].win));
      }
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y(0) + 0.5); c.lineTo(W, y(0) + 0.5); c.stroke();
      for (let i = st; i < h.length; i++) {
        const o = h[i].out, col = o === 'fall' || o === 'slip' ? COL.miss : o === 'swing' ? COL.warn : COL.ok;
        c.fillStyle = col; c.beginPath(); c.arc((i - st + 0.5) * dx, clamp(y(h[i].err), 3, H - 3), 2.6, 0, 7); c.fill();
      }
    }
    // the decision: probability of a catch and the effort cost across possible aims
    chartDraw() {
      if (!this.chart) return;
      const [c, W, H] = this.canvas2(this.chart), P = this.J.P, cv = P.curve;
      const x = o => 6 + (o - cv[0].off) / (cv[cv.length - 1].off - cv[0].off) * (W - 12), y = v => H - 12 - v * (H - 20);
      const umin = Math.min(...cv.map(d => d.u)), umax = Math.max(...cv.map(d => d.u)), yu = u => y((u - umin) / Math.max(1e-3, umax - umin));
      c.lineWidth = 1.4;
      c.strokeStyle = COL.plan; c.beginPath(); cv.forEach((d, i) => i ? c.lineTo(x(d.off), y(d.p)) : c.moveTo(x(d.off), y(d.p))); c.stroke();
      c.setLineDash([3, 3]); c.strokeStyle = '#8d8d88'; c.beginPath(); cv.forEach((d, i) => i ? c.lineTo(x(d.off), yu(d.u)) : c.moveTo(x(d.off), yu(d.u))); c.stroke(); c.setLineDash([]);
      c.strokeStyle = COL.act; c.beginPath(); c.moveTo(x(P.off), 4); c.lineTo(x(P.off), H - 12); c.stroke();
      c.strokeStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.moveTo(x(0), H - 12); c.lineTo(x(0), H - 8); c.stroke();
      c.font = '10px Inter, system-ui, sans-serif'; c.fillStyle = '#6b6b6b'; c.textAlign = 'left';
      c.fillText('aim beyond belief, m', 6, H - 1); c.textAlign = 'right'; c.fillStyle = COL.plan; c.fillText('P(catch)', W - 4, 10);
      c.fillStyle = '#7a7a75'; c.fillText('minus effort', W - 4, 21);
    }
    /* ----- drawing ----- */
    X(x) { return (x - this.cam) * this.s; }
    Y(y) { return this.H - (y - this.camY) * this.s; }
    label(t, x, y, col, al) {
      const c = this.c; c.font = '500 11px Inter, system-ui, sans-serif'; c.textAlign = al; c.fillStyle = col; c.fillText(t, x, y);
    }
    draw() {
      const c = this.c, s = this.s, W = this.W, H = this.H, F = this.fade;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.lineCap = 'round'; c.lineJoin = 'round';
      // depth: far canopy band and mid trees move slower than the near trees; flat, pale, cool silhouettes
      const layer = (arr, par, span, col, a, trunkW) => {
        c.globalAlpha = F * a; c.fillStyle = col; c.strokeStyle = col;
        const off = this.cam * par, sc = 0.6 + 0.4 * par;
        c.beginPath();
        for (const f of arr) {
          const x = ((f.x - off) % span + span) % span - 3, px = x * s * sc;
          if (px < -3 * s || px > W + 3 * s) continue;
          const base = this.Y(0) + (1 - par) * 0.6 * s, top = base - f.h * s * sc, R = f.r * s * sc, A = f.art || farArt(f);
          // crown: rounded lobes between the outline points, each bulging outward like a clump of foliage
          const Q = A.pts, n = Q.length;
          for (let i = 0; i < n; i++) {
            const [ax, ay] = Q[i], [bx, by] = Q[(i + 1) % n], mx = (ax + bx) / 2, my = (ay + by) / 2, ml = Math.hypot(mx, my) || 1;
            const kx = mx + mx / ml * A.bump * 1.4, ky = my + my / ml * A.bump * 1.4;
            if (!i) c.moveTo(px + ax * R, top - ay * R);
            c.quadraticCurveTo(px + kx * R, top - ky * R, px + bx * R, top - by * R);
          }
          c.closePath();
          // the stem goes in the same path, wound the same way, so the layer fills as one even tone
          const tw = trunkW * s;
          c.moveTo(px - tw * 0.75, base); c.quadraticCurveTo(px - tw * 0.4, base - (base - top) * 0.3, px - tw * 0.25, top + R * 0.3);
          c.lineTo(px + tw * 0.25, top + R * 0.3); c.quadraticCurveTo(px + tw * 0.4, base - (base - top) * 0.3, px + tw * 0.75, base); c.closePath();
        }
        c.fill();
      };
      layer(this.w.far, 0.25, 14 * 3.3, COL.far, 0.55, 0.08);
      layer(this.w.mid, 0.55, 12 * 3.7, COL.mid, 0.6, 0.1);
      // ground and scale bar
      c.globalAlpha = F; c.strokeStyle = COL.ground; c.lineWidth = 1;
      if (this.Y(0) < H) { c.beginPath(); c.moveTo(0, this.Y(0) + 0.5); c.lineTo(W, this.Y(0) + 0.5); c.stroke(); }
      const sbx = 12, sby = this.bg ? Math.min(H - 8, this.Y(0) + 14) : H - 10;
      c.beginPath(); c.moveTo(sbx, sby); c.lineTo(sbx + s, sby); c.moveTo(sbx, sby - 3); c.lineTo(sbx, sby + 3); c.moveTo(sbx + s, sby - 3); c.lineTo(sbx + s, sby + 3); c.stroke();
      this.label('1 m', sbx + s + 6, sby + 4, COL.text, 'left');
      for (const t of this.trees) this.drawTree(t);
      if (this.rainA > 0.02) {
        c.globalAlpha = F * this.rainA * 0.5; c.strokeStyle = COL.rain; c.lineWidth = 1;
        const tt = performance.now() / 1000;
        c.beginPath();
        for (let i = 0; i < 70; i++) { const x = ((i * 97.3 + tt * 40) % (W + 60)) - 30, y = ((i * 53.7 + tt * 260) % (H + 40)) - 20; c.moveTo(x, y); c.lineTo(x - 3, y + 11); }
        c.stroke();
        c.globalAlpha = F * this.rainA; this.label('rain: bark is wet', W - 10, 18, COL.rain, 'right');
      }
      // on a narrow screen there is no margin to leap in, so the figure stays faint and unlabelled behind the text
      const rr = this.bg && this.avoid && this.avoid(), narrow = rr && this.W - rr.r <= 2.8 * this.s;
      if (this.J && this.annoA > 0.01 && !narrow) this.drawAnno();
      c.save();
      c.translate(this.X(this.m.x), this.Y(this.m.y)); c.scale(s * this.ms, -s * this.ms);
      drawMonkey(c, this.pose(), Math.min(1, F * 1.6));
      c.restore();
      // leaves in front of the monkey on its own tree, for depth
      for (const t of this.trees) this.drawLeaves(t, true);
      // keep the figure out of the text column: fade it there
      const r = this.bg && this.avoid && this.avoid();
      if (r) {
        c.globalAlpha = 1; c.globalCompositeOperation = 'destination-out';
        // strong where there are margins to leap in, lighter on narrow screens where the text fills the width
        const k = this.W - r.r > 2.8 * this.s ? 0.85 : 0.8;
        const g = c.createLinearGradient(r.l - 50, 0, r.r + 50, 0), e = 50 / (r.r - r.l + 100);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(e * 1.6, 'rgba(0,0,0,' + k + ')');
        g.addColorStop(1 - e * 1.6, 'rgba(0,0,0,' + k + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(r.l - 50, 0, r.r - r.l + 100, H);
        c.globalCompositeOperation = 'source-over';
      }
      c.globalAlpha = 1;
    }
    drawLeaves(t, front) {
      const A = t.art;
      if (!A) return;
      const c = this.c, s = this.s, F = this.fade;
      if (front) {
        // one light spray in front of the figure, at the edge of the crown (drawn once per scale)
        const kf = s * this.dpr;
        if (!A.fspr || A.fspr.k !== kf) A.fspr = bake(A.fspr, kf, leafBox(A.front, 0.16), (o, SX, SY) => {
          o.fillStyle = ART.lfFront; o.beginPath(); for (const l of A.front) leafPath(o, l, SX, SY, kf); o.fill();
        });
        const bf = A.fspr.box, pfx = this.X(bf[0]);
        if (pfx > this.W || pfx + A.fspr.w / this.dpr < 0) return;
        c.globalAlpha = F * 0.42;
        c.drawImage(A.fspr.cv, Math.round(pfx * this.dpr) / this.dpr, Math.round(this.Y(bf[3]) * this.dpr) / this.dpr, A.fspr.w / this.dpr, A.fspr.h / this.dpr);
        return;
      }
      // the crown, drawn once per scale into its own canvas
      const k = s * this.dpr, [x0, y0, x1, y1] = A.box;
      if (!A.spr || A.spr.k !== k) {
        const w = Math.max(1, Math.ceil((x1 - x0) * k)), h = Math.max(1, Math.ceil((y1 - y0) * k));
        const cv = A.spr ? A.spr.cv : document.createElement('canvas');
        cv.width = w; cv.height = h;
        const o = cv.getContext('2d');
        o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, w, h); o.lineCap = 'round'; o.lineJoin = 'round';
        const SX = x => (x - x0) * k, SY = y => (y1 - y) * k;
        // limbs: tapered curves out of the top of the trunk
        o.fillStyle = COL.trunk;
        for (const [ax, ay, bx, by, ex, ey, w0] of A.limbs) {
          const L = [], R = [];
          for (let i = 0; i <= 8; i++) {
            const u = i / 8, x = (1 - u) * (1 - u) * ax + 2 * u * (1 - u) * bx + u * u * ex, y = (1 - u) * (1 - u) * ay + 2 * u * (1 - u) * by + u * u * ey;
            const tx = 2 * (1 - u) * (bx - ax) + 2 * u * (ex - bx), ty = 2 * (1 - u) * (by - ay) + 2 * u * (ey - by), d = Math.hypot(tx, ty) || 1;
            const r = lerp(w0, 0.012, u) / 2;
            L.push([SX(x - ty / d * r), SY(y + tx / d * r)]); R.push([SX(x + ty / d * r), SY(y - tx / d * r)]);
          }
          o.beginPath(); L.forEach(([x, y], i) => i ? o.lineTo(x, y) : o.moveTo(x, y)); for (let i = R.length - 1; i >= 0; i--) o.lineTo(R[i][0], R[i][1]); o.fill();
        }
        o.strokeStyle = COL.trunk; o.lineWidth = Math.max(1, 0.012 * k);
        o.beginPath(); for (const [ax, ay, bx, by] of A.twigs) { o.moveTo(SX(ax), SY(ay)); o.quadraticCurveTo(SX((ax + bx) / 2), SY(Math.max(ay, by) + 0.05), SX(bx), SY(by)); } o.stroke();
        // leaves, back to front: the lighter, cooler back of the crown, then shade, mid and lit tones
        for (let tn = 0; tn < 4; tn++) {
          o.fillStyle = leafTone[tn]; o.beginPath();
          for (const l of A.leaves) if (l[4] === tn) leafPath(o, l, SX, SY, k);
          o.fill();
        }
        A.spr = { k, cv, w, h };
      }
      const px = Math.round(this.X(x0) * this.dpr) / this.dpr, py = Math.round(this.Y(y1) * this.dpr) / this.dpr;
      if (px > this.W || px + A.spr.w / this.dpr < 0) return;
      c.globalAlpha = F * 0.95;
      c.drawImage(A.spr.cv, px, py, A.spr.w / this.dpr, A.spr.h / this.dpr);
    }
    drawTree(t) {
      const c = this.c, s = this.s, F = this.fade, X = this.X(t.x);
      if (X < -4 * s || X > this.W + 4 * s) return;
      const A = t.art || (t.art = treeArt(t)), dpr = this.dpr, k = s * dpr;
      // trunk: root flare at the ground, tapering up into the crown, lit from the upper left (drawn once per scale)
      const hw = y => (0.058 + 0.075 * Math.max(0, 1 - y / A.tTop) + 0.045 * Math.exp(-y / 0.3)) * (1 - 0.55 * smooth((y - A.tTop + 0.45) / 0.45));
      const xc = y => t.x + A.lean * Math.sin(y * 0.9);
      const tx0 = t.x - 0.26, ty1 = A.tTop + 0.02;
      if (!A.tspr || A.tspr.k !== k) {
        const w = Math.ceil(0.52 * k), h = Math.ceil((ty1 + 0.02) * k);
        const cv = A.tspr ? A.tspr.cv : document.createElement('canvas');
        cv.width = w; cv.height = h;
        const o = cv.getContext('2d'), Xf = x => (x - tx0) * k, Yf = y => (ty1 - y) * k;
        o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, w, h); o.lineCap = 'round';
        const ys = [0, 0.05, 0.12, 0.22, 0.38, 0.65, 1.1];
        for (let i = 1; i <= 4; i++) ys.push(1.1 + (A.tTop - 1.1) * i / 4);
        const band = (f0, f1, col, al) => {
          o.globalAlpha = al; o.fillStyle = col; o.beginPath();
          ys.forEach((y, i) => { const x = Xf(xc(y) + f0 * hw(y)); i ? o.lineTo(x, Yf(y)) : o.moveTo(x, Yf(y)); });
          for (let i = ys.length - 1; i >= 0; i--) o.lineTo(Xf(xc(ys[i]) + f1 * hw(ys[i])), Yf(ys[i]));
          o.fill();
        };
        band(-1, 1, COL.trunk, 0.88);
        band(0.3, 1, ART.barkDk, 0.5);
        band(-0.85, -0.5, ART.barkLt, 0.55);
        o.globalAlpha = 0.45; o.strokeStyle = ART.fiss; o.lineWidth = Math.max(1, dpr);
        o.beginPath();
        for (const [f, y, l, wob] of A.fiss) {
          o.moveTo(Xf(xc(y) + f * hw(y)), Yf(y));
          o.quadraticCurveTo(Xf(xc(y + l / 2) + (f + wob) * hw(y + l / 2)), Yf(y + l / 2), Xf(xc(y + l) + f * hw(y + l)), Yf(y + l));
        }
        o.stroke();
        A.tspr = { k, cv, w, h };
      }
      c.globalAlpha = F;
      c.drawImage(A.tspr.cv, Math.round(this.X(tx0) * dpr) / dpr, Math.round(this.Y(ty1) * dpr) / dpr, A.tspr.w / dpr, A.tspr.h / dpr);
      this.drawLeaves(t, false);
      // decorative twigs rising from the real branches (they ride on the branch as it bends)
      // decorative twigs rising from the real branches, each baked once with its spray; they ride on the branch as it bends
      c.globalAlpha = F * 0.9;
      for (const q of A.bt) {
        if (!q.spr || q.spr.k !== k) {
          const bx = leafBox(q.lv, 0.16);
          q.spr = bake(q.spr, k, [Math.min(bx[0], -0.05), Math.min(bx[1], -0.05), Math.max(bx[2], 0.05), Math.max(bx[3], 0.05)], (o, SX, SY) => {
            o.strokeStyle = COL.trunk; o.globalAlpha = 0.94;
            o.lineWidth = Math.max(1, 0.022 * k); o.beginPath(); o.moveTo(SX(0), SY(0)); o.lineTo(SX(q.dx * 0.5), SY(q.dy * 0.5)); o.stroke();
            o.lineWidth = Math.max(1, 0.013 * k); o.beginPath(); o.moveTo(SX(q.dx * 0.45), SY(q.dy * 0.45)); o.lineTo(SX(q.dx), SY(q.dy));
            if (q.fk) { o.moveTo(SX(q.fk[0]), SY(q.fk[1])); o.lineTo(SX(q.fk[2]), SY(q.fk[3])); }
            o.stroke(); o.globalAlpha = 1;
            for (let tn = 1; tn < 4; tn++) { o.fillStyle = leafTone[tn]; o.beginPath(); for (const l of q.lv) if (l[4] === tn) leafPath(o, l, SX, SY, k); o.fill(); }
          });
        }
        const sp = q.spr, yb = q.b.yAt(q.xa);
        c.drawImage(sp.cv, Math.round(this.X(q.xa + sp.box[0]) * dpr) / dpr, Math.round(this.Y(yb + sp.box[3]) * dpr) / dpr, sp.w / dpr, sp.h / dpr);
      }
      for (const b of [t.low, t.L, t.R]) {
        // a tapered limb bent by its current load, with a collar where it leaves the trunk;
        // the walking surface b.yAt(x) runs along its upper side
        const n = 10, xs = t.x + b.dir * hw(b.h) * 0.3, top = [], bot = [], mid = [];
        for (let i = 0; i <= n; i++) {
          const x = xs + (b.tip - xs) * i / n, u = b.uAt(x), y = b.yAt(x), wl = b.w * (1 - 0.6 * u), col = Math.max(0, 1 - u / 0.16) ** 2;
          top.push([this.X(x), this.Y(y + wl * 0.25 + col * b.w * 0.15)]);
          bot.push([this.X(x), this.Y(y - wl * 0.75 - col * b.w * 0.9)]);
          mid.push([this.X(x), this.Y(y - wl * 0.18)]);
        }
        const tipX = this.X(b.tip + b.dir * b.w * 0.15), tipY = this.Y(b.yAt(b.tip) - b.w * 0.25);
        c.globalAlpha = F * 0.88; c.fillStyle = COL.trunk; c.beginPath();
        top.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.lineTo(tipX, tipY);
        for (let i = n; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]);
        c.fill();
        c.globalAlpha = F * 0.5; c.fillStyle = ART.barkDk; c.beginPath();
        mid.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.lineTo(tipX, tipY);
        for (let i = n; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]);
        c.fill();
      }
    }
    drawAnno() {
      const c = this.c, s = this.s, J = this.J, P = J.P, a = this.annoA * this.fade * (this.bg ? 1.25 : 1);
      const x0 = J.xs, yT = J.to.h + BH, y00 = J.y00;
      const yb = Math.max(y00, yT) + 1.55, xs = Math.min(4.2, Math.ceil(J.D + 0.9)), k = 0.75 * Math.max(0.08, J.s) * Math.sqrt(2 * Math.PI);
      c.globalAlpha = a; c.strokeStyle = COL.text; c.lineWidth = 1;
      c.beginPath(); c.moveTo(this.X(x0), this.Y(yb)); c.lineTo(this.X(x0 + xs), this.Y(yb)); c.stroke();
      for (let d = 0; d <= xs; d++) { c.beginPath(); c.moveTo(this.X(x0 + d), this.Y(yb)); c.lineTo(this.X(x0 + d), this.Y(yb) + 3); c.stroke(); }
      this.label('gap, m', this.X(x0 + xs) + 4, this.Y(yb) + 4, COL.text, 'left');
      const curve = (m, sd, col, dash, fill) => {
        c.beginPath();
        for (let i = 0; i <= 60; i++) { const d = i / 60 * xs, y = yb + Math.min(1.1, k * pdf(d, m, sd)); i ? c.lineTo(this.X(x0 + d), this.Y(y)) : c.moveTo(this.X(x0 + d), this.Y(y)); }
        if (fill) { const g = c.globalAlpha; c.lineTo(this.X(x0 + xs), this.Y(yb)); c.lineTo(this.X(x0), this.Y(yb)); c.fillStyle = col; c.globalAlpha = g * 0.18; c.fill(); c.globalAlpha = g; }
        c.setLineDash(dash); c.strokeStyle = col; c.lineWidth = 1.3; c.stroke(); c.setLineDash([]);
      };
      const ph = this.phase;
      // prior
      c.globalAlpha = a; curve(J.prior.m, J.prior.s, '#8d8d88', [], false);
      const xl = J.prior.m - 1.6 * J.prior.s;
      this.label('prior', this.X(x0 + xl) - 3, this.Y(yb + k * pdf(xl, J.prior.m, J.prior.s)) - 2, '#7a7a75', 'right');
      // each look as a tick, the latest look as a dashed likelihood
      c.strokeStyle = COL.plan;
      J.seen.forEach((y, i) => {
        c.globalAlpha = a * (i === J.seen.length - 1 ? 1 : 0.5);
        c.beginPath(); c.moveTo(this.X(x0 + y), this.Y(yb) + 2); c.lineTo(this.X(x0 + y), this.Y(yb) - 6); c.stroke();
      });
      if (J.seen.length) {
        c.globalAlpha = a * 0.8; curve(J.seen[J.seen.length - 1], J.sd1, COL.plan, [3, 3], false);
        c.globalAlpha = a; curve(J.mu, J.s, COL.plan, [], true);
        const pk = yb + Math.min(1.1, k * pdf(J.mu, J.mu, J.s));
        this.label('belief after ' + J.looks + (J.looks > 1 ? ' looks' : ' look'), this.X(x0 + J.mu) - 8, this.Y(pk) - 4, COL.plan, 'right');
      }
      if (J.done) {
        c.globalAlpha = a; c.strokeStyle = COL.act; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(this.X(x0 + J.D), this.Y(yb) - 1); c.lineTo(this.X(x0 + J.D), this.Y(yb) + 7); c.stroke();
        this.label('true', this.X(x0 + J.D), this.Y(yb) + 18, COL.act, 'center');
      }
      if (P && ph !== 'look') {
        const show = ph === 'crouch' ? smooth(this.t / 0.4) : 1;
        c.globalAlpha = a * show;
        const lx = J.sx !== undefined ? J.sx + P.dx : x0 + P.dx, ly = (J.sy !== undefined ? J.sy : y00 - 0.07) + P.dy + 0.06;
        const vx = P.v * Math.cos(P.th), vy = P.v * Math.sin(P.th), T = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * G * P.H))) / G;
        c.strokeStyle = COL.plan; c.lineWidth = 1.4; c.setLineDash([5, 4]);
        c.beginPath();
        for (let i = 0; i <= 40; i++) { const t = i / 40 * T * 1.08, x = lx + vx * t, y = ly + vy * t - G * t * t / 2; i ? c.lineTo(this.X(x), this.Y(y)) : c.moveTo(this.X(x), this.Y(y)); }
        c.stroke(); c.setLineDash([]);
        const xa = lx + P.A, ky = 0.3 * P.sT * Math.sqrt(2 * Math.PI), yl = J.to.h + 0.1 + 0.12;
        c.beginPath();
        for (let i = 0; i <= 30; i++) { const d = (i / 30 - 0.5) * 6 * P.sT, y = yl + ky * pdf(d, 0, P.sT); i ? c.lineTo(this.X(xa + d), this.Y(y)) : c.moveTo(this.X(xa + d), this.Y(y)); }
        c.stroke();
        c.strokeStyle = 'rgba(80,80,80,0.6)'; c.lineWidth = 1;
        const wy = this.Y(J.to.h) + 10;
        c.beginPath(); c.moveTo(this.X(J.tip - RMAX), wy - 3); c.lineTo(this.X(J.tip - RMAX), wy); c.lineTo(this.X(J.to.t.x - 0.12), wy); c.lineTo(this.X(J.to.t.x - 0.12), wy - 3); c.stroke();
        if (!this.bg || s > 45) this.label('reach window', this.X((J.tip - RMAX + J.to.t.x) / 2), wy + 13, COL.text, 'center');
        const L = 0.11 * P.v, ex = lx + L * Math.cos(P.th), ey = ly + L * Math.sin(P.th);
        c.strokeStyle = COL.plan; c.lineWidth = 1.6; this.arrow(this.X(lx), this.Y(ly), this.X(ex), this.Y(ey));
        this.label(P.v.toFixed(1) + ' m/s, ' + Math.round(P.th * 180 / Math.PI) + '\u00b0', this.X(x0) - 10, this.Y(y00) - 14, COL.plan, 'right');
        const tq = T * 0.3;
        this.label('planned', this.X(lx + vx * tq) + 6, this.Y(ly + vy * tq - G * tq * tq / 2) + 16, COL.plan, 'left');
        if (ph === 'crouch' || ph === 'push') this.label('P(catch) ' + Math.round(P.p * 100) + '%', this.X(xa + 2.2 * P.sT) + 4, this.Y(yl + 0.1), COL.plan, 'left');
        if (ph === 'crouch' || ph === 'push') this.label('branch gives ' + Math.round((1 - P.giveSeen) * 100) + '%', this.X(x0), this.Y(J.from.h) + 26, COL.text, 'center');
      }
      if (J.trail.length > 1) {
        for (const g of J.ghosts) { c.save(); c.translate(this.X(g.x), this.Y(g.y)); c.scale(s * this.ms, -s * this.ms); drawMonkey(c, g.pose, a * 0.09); c.restore(); }
        c.globalAlpha = a; c.strokeStyle = COL.act; c.lineWidth = 1.6;
        c.beginPath(); J.trail.forEach(([x, y], i) => i ? c.lineTo(this.X(x), this.Y(y)) : c.moveTo(this.X(x), this.Y(y))); c.stroke();
        // the in-flight correction: how far the hands were sent past where the body would come down
        if (J.xc !== null && J.ft > DELAY && J.reach) {
          const yy = this.Y(J.to.h + 0.1);
          c.strokeStyle = COL.act; c.setLineDash([2, 3]);
          c.beginPath(); c.moveTo(this.X(J.xc), yy); c.lineTo(this.X(J.xc + J.reach), yy); c.stroke(); c.setLineDash([]);
        }
        if (J.done) {
          const names = { grab: 'caught', swing: 'one hand, swing', slip: 'fingertips slip', feet: 'feet first', cling: 'long, onto the trunk', fall: J.caughtLow ? 'missed, caught lower' : 'missed' };
          const [lx2, ly2] = J.trail[J.trail.length - 1];
          const col = J.ok ? (J.out === 'swing' ? COL.warn : COL.act) : COL.miss;
          this.label(names[J.out], this.X(lx2) + 10, this.Y(ly2) - 18, col, 'left');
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
    /* ----- run control ----- */
    get active() { return this.visible && !this.paused && !document.hidden && (!MonkeyLeap2.reduced || this.forcePlay); }
    still() {
      let g = 0;
      while (g++ < 5000) { this.step(1 / 30); if (this.phase === 'flight' && this.J.tc && this.J.ft > this.J.tc * 0.6) break; }
      this.draw();
    }
    static tick() {
      if (MonkeyLeap2.raf) return;
      let last = performance.now(), acc = 0;
      const loop = now => {
        const live = all.filter(m => m.active);
        if (!live.length) { MonkeyLeap2.raf = 0; return; }
        const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
        if (acc >= 1 / 32) { for (const m of live) { m.step(acc); m.draw(); } acc = 0; }
        MonkeyLeap2.raf = requestAnimationFrame(loop);
      };
      MonkeyLeap2.raf = requestAnimationFrame(loop);
    }
  }
  MonkeyLeap2.raf = 0;
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  MonkeyLeap2.reduced = mq.matches;
  if (mq.addEventListener) mq.addEventListener('change', e => { MonkeyLeap2.reduced = e.matches; MonkeyLeap2.tick(); });
  document.addEventListener('visibilitychange', () => MonkeyLeap2.tick());
  window.MonkeyLeap2 = MonkeyLeap2;
})();
