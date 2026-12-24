/* A two joint robot arm in the left margin of the home page that reaches for the visitor's pointer.
   It is controlled the way the living arm demo (/play/living-arm/) is: an optimal feedback controller acting on a
   Kalman filter's estimate of the arm, built from an efference copy and joint signals that arrive 100 ms late and
   noisy. It also sees the pointer 100 ms late, so it lags a moving pointer and overshoots when the pointer stops.
   Drawn: the arm, its own estimate of itself (dashed), the uncertainty of the estimated hand (grey cloud) and the
   pointer as it was 100 ms ago (small ring).
   Usage: new RobotArm(canvas, {avoid}) ; arm.setPointer(clientX, clientY, touch) ; arm.paused */
(function () {

const Arm = (() => {
  const L1 = 0.30, L2 = 0.33, M2 = 1.0, S2 = 0.16, I1 = 0.025, I2 = 0.045;
  const A1 = I1 + I2 + M2 * L1 * L1, A2 = M2 * L1 * S2, A3 = I2;
  const BV = [[0.05, 0.025], [0.025, 0.05]];
  const KX = [[14, 3.5], [3.5, 11]], BX = [[0.7, 0.18], [0.18, 0.55]];
  const TM = 0.05, TR = 0.30, DT = 0.01, SUB = 4, UMAX = 15, RING = 256;
  const Q2MIN = 0.12, Q2MAX = 2.75;
  const SDN = 0.15;
  const WP = 1, WV = 0.04, WT = 1e-4, RR = 1e-4;
  const SQ = 0.03, SV = 0.25, SA = 3.0;
  const NOISE = [0.15, 0.5, 1, 1.8, 3];

  const zeros = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));
  const eye = n => { const m = zeros(n, n); for (let i = 0; i < n; i++) m[i][i] = 1; return m; };
  const mm = (A, B) => { const r = A.length, c = B[0].length, k = B.length, o = zeros(r, c); for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) { let s = 0; for (let t = 0; t < k; t++) s += A[i][t] * B[t][j]; o[i][j] = s; } return o; };
  const tr = A => A[0].map((_, j) => A.map(r => r[j]));
  const add = (A, B) => A.map((r, i) => r.map((v, j) => v + B[i][j]));
  const sub = (A, B) => A.map((r, i) => r.map((v, j) => v - B[i][j]));
  const mv = (A, v) => A.map(r => r.reduce((s, a, j) => s + a * v[j], 0));
  function inv(A) {
    const n = A.length, M = A.map((r, i) => [...r, ...eye(n)[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      const d = M[c][c] || 1e-12;
      for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]; }
    }
    return M.map(r => r.slice(n));
  }
  let spare = null;
  function randn() {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let u = 0, v = 0; while (u === 0) u = Math.random(); v = Math.random();
    const r = Math.sqrt(-2 * Math.log(u)); spare = r * Math.sin(2 * Math.PI * v); return r * Math.cos(2 * Math.PI * v);
  }

  const hand = q => [L1 * Math.cos(q[0]) + L2 * Math.cos(q[0] + q[1]), L1 * Math.sin(q[0]) + L2 * Math.sin(q[0] + q[1])];
  const elbow = q => [L1 * Math.cos(q[0]), L1 * Math.sin(q[0])];
  const jac = q => { const s1 = Math.sin(q[0]), c1 = Math.cos(q[0]), s12 = Math.sin(q[0] + q[1]), c12 = Math.cos(q[0] + q[1]); return [[-L1 * s1 - L2 * s12, -L2 * s12], [L1 * c1 + L2 * c12, L2 * c12]]; };
  function ik(p) {
    let x = p[0], y = p[1], r = Math.hypot(x, y);
    const rmin = Math.sqrt(L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(Q2MAX - 0.05)), rmax = Math.sqrt(L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(Q2MIN + 0.05));
    if (r < 1e-6) { x = 0; y = rmin; r = rmin; }
    const rc = Math.min(rmax, Math.max(rmin, r)); x *= rc / r; y *= rc / r;
    const q2 = Math.acos(Math.max(-1, Math.min(1, (rc * rc - L1 * L1 - L2 * L2) / (2 * L1 * L2))));
    const q1 = Math.atan2(y, x) - Math.atan2(L2 * Math.sin(q2), L1 + L2 * Math.cos(q2));
    return [q1, q2];
  }

  function deriv(x, u, F, ks, b) {
    const q1 = x[0], q2 = x[1], d1 = x[2], d2 = x[3], c2 = Math.cos(q2), s2 = Math.sin(q2);
    const m11 = ks * (A1 + 2 * A2 * c2), m12 = ks * (A3 + A2 * c2), m22 = ks * A3, h = ks * A2 * s2;
    const e1 = q1 - x[6], e2 = q2 - x[7];
    let t1 = x[4] + h * d2 * (2 * d1 + d2) - (BV[0][0] + b * BX[0][0]) * d1 - (BV[0][1] + b * BX[0][1]) * d2 - b * (KX[0][0] * e1 + KX[0][1] * e2);
    let t2 = x[5] - h * d1 * d1 - (BV[1][0] + b * BX[1][0]) * d1 - (BV[1][1] + b * BX[1][1]) * d2 - b * (KX[1][0] * e1 + KX[1][1] * e2);
    if (q2 < Q2MIN) t2 += 60 * (Q2MIN - q2) - 1.5 * Math.min(0, d2);
    if (q2 > Q2MAX) t2 -= 60 * (q2 - Q2MAX) + 1.5 * Math.max(0, d2);
    if (F) { const J = jac([q1, q2]); t1 += J[0][0] * F[0] + J[1][0] * F[1]; t2 += J[0][1] * F[0] + J[1][1] * F[1]; }
    const det = m11 * m22 - m12 * m12;
    return [d1, d2, (m22 * t1 - m12 * t2) / det, (-m12 * t1 + m11 * t2) / det, (u[0] - x[4]) / TM, (u[1] - x[5]) / TM, (q1 - x[6]) / TR, (q2 - x[7]) / TR];
  }
  function integ(x, u, F, ks, b) {
    const h = DT / SUB; let y = x.slice();
    for (let s = 0; s < SUB; s++) {
      const k1 = deriv(y, u, F, ks, b), m = y.map((v, i) => v + 0.5 * h * k1[i]), k2 = deriv(m, u, F, ks, b);
      y = y.map((v, i) => v + h * k2[i]);
    }
    return y;
  }

  function linear(q, ks, b) {
    const c2 = Math.cos(q[1]);
    const Mi = inv([[ks * (A1 + 2 * A2 * c2), ks * (A3 + A2 * c2)], [ks * (A3 + A2 * c2), ks * A3]]);
    const K = KX.map(r => r.map(v => v * b)), B = BV.map((r, i) => r.map((v, j) => v + b * BX[i][j]));
    const MK = mm(Mi, K), MB = mm(Mi, B);
    const Ac = zeros(8, 8), Bc = zeros(8, 2);
    Ac[0][2] = 1; Ac[1][3] = 1;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      Ac[2 + i][j] = -MK[i][j]; Ac[2 + i][2 + j] = -MB[i][j]; Ac[2 + i][4 + j] = Mi[i][j]; Ac[2 + i][6 + j] = MK[i][j];
    }
    for (let i = 0; i < 2; i++) { Ac[4 + i][4 + i] = -1 / TM; Bc[4 + i][i] = 1 / TM; Ac[6 + i][i] = 1 / TR; Ac[6 + i][6 + i] = -1 / TR; }
    const Ah = Ac.map(r => r.map(v => v * DT)), Ah2 = mm(Ah, Ah), Ah3 = mm(Ah2, Ah);
    const A = add(add(eye(8), Ah), add(Ah2.map(r => r.map(v => v / 2)), Ah3.map(r => r.map(v => v / 6))));
    const G = add(eye(8).map(r => r.map(v => v * DT)), add(Ah.map(r => r.map(v => v * DT / 2)), Ah2.map(r => r.map(v => v * DT / 6))));
    return { A, B: mm(G, Bc) };
  }
  function cost(q) {
    const J = jac(q), JJ = mm(tr(J), J), Q = zeros(8, 8);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { Q[i][j] = WP * JJ[i][j] + (i === j ? 0.002 : 0); Q[2 + i][2 + j] = WV * JJ[i][j]; }
    Q[4][4] = Q[5][5] = WT;
    return Q;
  }

  function create() {
    const q0 = ik([0.05, 0.42]);
    const x0 = [q0[0], q0[1], 0, 0, 0, 0, q0[0], q0[1]];
    const S = {
      x: x0.slice(), xl: x0.slice(), xh: x0.slice(), k: 0, m: 0,
      P: eye(8).map(r => r.map(v => v * 1e-6)), Pf: eye(8).map(r => r.map(v => v * 1e-6)),
      V: null, L: zeros(2, 8), lin: null,
      delay: 10, noise: 2, brace: 0, senses: true, ks: 1.06,
      u: [0, 0], ubuf: new Array(RING), ybuf: new Array(RING), tbuf: new Array(RING), Fext: null, sens: hand(q0), tgtSeen: hand(q0)
    };
    for (let i = 0; i < RING; i++) { S.ubuf[i] = [0, 0]; S.ybuf[i] = [q0[0], q0[1], 0, 0]; S.tbuf[i] = hand(q0); }
    S.V = cost(q0);
    relin(S, 600);
    return S;
  }
  function relin(S, iters) {
    const q = [S.xh[0], S.xh[1]];
    S.lin = linear(q, S.ks, S.brace);
    const { A, B } = S.lin, Q = cost(q), R = eye(2).map(r => r.map(v => v * RR));
    const At = tr(A), Bt = tr(B);
    let V = S.V;
    for (let it = 0; it < iters; it++) {
      const VA = mm(V, A), VB = mm(V, B);
      const Lg = mm(inv(add(R, mm(Bt, VB))), mm(Bt, VA));
      V = add(Q, sub(mm(At, VA), mm(mm(At, VB), Lg)));
      S.L = Lg;
    }
    S.V = V;
  }
  function procNoise(S, u) {
    const Q = zeros(8, 8), sa = (SA * DT) ** 2, base = 0.03 + 0.25 * S.brace;
    Q[0][0] = Q[1][1] = 1e-10; Q[2][2] = Q[3][3] = sa; Q[6][6] = Q[7][7] = 1e-10;
    for (let i = 0; i < 2; i++) Q[4 + i][4 + i] = ((DT / TM) ** 2) * ((SDN * u[i]) ** 2 + base * base);
    return Q;
  }
  function measR(S) {
    const n = NOISE[S.noise] * NOISE[S.noise];
    return [[SQ * SQ * n, 0, 0, 0], [0, SQ * SQ * n, 0, 0], [0, 0, SV * SV * n, 0], [0, 0, 0, SV * SV * n]];
  }

  function step(S, target) {
    const k = S.k, d = S.delay;
    S.tbuf[k % RING] = target.slice();
    const tSeen = S.tbuf[Math.max(0, k - d) % RING];
    S.tgtSeen = tSeen;
    const qs = ik(tSeen), xs = [qs[0], qs[1], 0, 0, 0, 0, qs[0], qs[1]];
    const e = S.xh.map((v, i) => v - xs[i]);
    let u = mv(S.L, e).map(v => -v);
    u = u.map(v => Math.max(-UMAX, Math.min(UMAX, v)));
    S.u = u; S.ubuf[k % RING] = u.slice();
    const w = u.map(v => v + SDN * Math.abs(v) * randn() + (0.03 + 0.25 * S.brace) * randn());
    S.x = integ(S.x, w, S.Fext, 1, S.brace);
    const n = NOISE[S.noise];
    const y = [S.x[0] + SQ * n * randn(), S.x[1] + SQ * n * randn(), S.x[2] + SV * n * randn(), S.x[3] + SV * n * randn()];
    S.ybuf[(k + 1) % RING] = y;
    S.k = k + 1;

    const A = S.lin.A, At = tr(A), Rm = measR(S);
    const mNew = S.k - d;
    while (S.m < mNew) {
      const uu = S.ubuf[S.m % RING];
      S.xl = integ(S.xl, uu, null, S.ks, S.brace);
      S.P = add(mm(mm(A, S.P), At), procNoise(S, uu));
      S.m++;
      if (S.senses) {
        const yy = S.ybuf[S.m % RING];
        const PHt = S.P.map(r => r.slice(0, 4)), Sm = add(S.P.slice(0, 4).map(r => r.slice(0, 4)), Rm);
        const Kg = mm(PHt, inv(Sm));
        const innov = [yy[0] - S.xl[0], yy[1] - S.xl[1], yy[2] - S.xl[2], yy[3] - S.xl[3]];
        const dx = mv(Kg, innov);
        S.xl = S.xl.map((v, i) => v + dx[i]);
        const KH = Kg.map(r => [...r, 0, 0, 0, 0]);
        S.P = mm(sub(eye(8), KH), S.P);
        S.P = S.P.map((r, i) => r.map((v, j) => 0.5 * (v + S.P[j][i])));
      }
    }
    const trq = S.P[0][0] + S.P[1][1];
    if (trq > 0.08) S.P = S.P.map(r => r.map(v => v * 0.08 / trq));
    let xh = S.xl.slice(), Pf = S.P;
    for (let j = S.m; j < S.k; j++) {
      const uu = S.ubuf[j % RING];
      xh = integ(xh, uu, null, S.ks, S.brace);
      Pf = add(mm(mm(A, Pf), At), procNoise(S, uu));
    }
    S.xh = xh; S.Pf = Pf;
    const ys = S.ybuf[S.m % RING];
    S.sens = hand([ys[0], ys[1]]);
  }

  function setDelay(S, steps) { S.delay = Math.max(0, Math.min(RING - 40, steps)); }
  function handCov(S) {
    const J = jac([S.xh[0], S.xh[1]]), Pq = [[S.Pf[0][0], S.Pf[0][1]], [S.Pf[1][0], S.Pf[1][1]]];
    return mm(mm(J, Pq), tr(J));
  }
  function effMass(q, d) {
    const c2 = Math.cos(q[1]), Mi = inv([[A1 + 2 * A2 * c2, A3 + A2 * c2], [A3 + A2 * c2, A3]]), J = jac(q);
    const G = mm(mm(J, Mi), tr(J)), v = mv(G, d);
    return 1 / (d[0] * v[0] + d[1] * v[1]);
  }
  return { create, step, relin, setDelay, hand, elbow, jac, ik, handCov, effMass, DT, L1, L2 };
})();

  const REACH = Arm.L1 + Arm.L2;
  const all = [];
  class RobotArm {
    constructor(canvas, opt) {
      this.cv = canvas; this.c = canvas.getContext('2d'); this.avoid = opt.avoid || null;
      this.S = Arm.create(); Arm.setDelay(this.S, 10);
      this.rest = [0.08, 0.36];
      this.target = this.rest.slice(); this.ptr = null; this.paused = false; this.forcePlay = false; this.on = true;
      this.n = 0; this.acc = 0; this.still = 0; this.raf = 0; this.last = 0; this.shown = false;
      this.resize();
      new ResizeObserver(() => { this.resize(); this.draw(); this.kick(); }).observe(canvas);
      window.addEventListener('scroll', () => this.kick(), { passive: true });
      all.push(this);
    }
    resize() {
      const r = this.cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
      this.W = Math.max(1, r.width); this.H = Math.max(1, r.height); this.dpr = d;
      this.cv.width = Math.round(this.W * d); this.cv.height = Math.round(this.H * d);
    }
    // the arm hangs from a mount at the top of the left margin; it is hidden when that margin is too narrow
    layout() {
      const a = this.avoid && this.avoid();
      if (!a || a.l < 190) return null;
      const top = Math.max(0, a.t || 0) + 34;
      const R = Math.min(0.95 * a.l, 0.5 * (this.H - top));
      if (R < 140) return null;
      return { sx: Math.min(a.l * 0.42, 190), sy: top + 16, sc: R / REACH, a };
    }
    setPointer(cx, cy, touch) {
      const r = this.cv.getBoundingClientRect();
      this.ptr = { X: cx - r.left, Y: cy - r.top, t: performance.now(), hold: touch ? 3000 : 6000 };
      this.kick();
    }
    clearPointer() { this.ptr = null; }
    // it runs only where it can be seen: a hidden canvas or a margin too narrow for it stops the simulation
    get active() { return this.on && !this.paused && !document.hidden && (!RobotArm.reduced || this.forcePlay) && !!this.layout(); }
    kick() {
      if (this.raf || !this.active) { if (!this.raf) this.draw(); return; }
      this.last = performance.now(); this.still = 0;
      const loop = now => {
        const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
        if (!this.active) { this.raf = 0; return; }
        this.acc += dt; let k = 0;
        while (this.acc >= Arm.DT && k < 6) { this.stepSim(); this.acc -= Arm.DT; k++; }
        if (k === 6) this.acc = 0;
        this.draw();
        // once the pointer has gone quiet and the arm has settled at rest, stop computing
        // (motor noise keeps it from ever being perfectly still, so this counts time since the pointer went quiet)
        this.still = this.live() ? 0 : this.still + dt;
        if (this.still > 3) { this.raf = 0; return; }
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    }
    live() { return this.ptr && performance.now() - this.ptr.t < this.ptr.hold ? this.ptr : null; }
    stepSim() {
      const L = this.L || this.layout(), p = this.live();
      if (L && p) this.target = [(p.X - L.sx) / L.sc, (p.Y - L.sy) / L.sc];
      else this.target = this.rest.slice();
      Arm.step(this.S, this.target);
      if (++this.n % 6 === 0) Arm.relin(this.S, 6);
    }
    draw() {
      const c = this.c, W = this.W, H = this.H;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, W, H);
      const L = this.L = this.layout();
      if (!L || !this.on) return;
      const S = this.S, P = q => [L.sx + q[0] * L.sc, L.sy + q[1] * L.sc];
      const q = [S.x[0], S.x[1]], qh = [S.xh[0], S.xh[1]];
      const sh = [L.sx, L.sy], el = P(Arm.elbow(q)), hd = P(Arm.hand(q)), ele = P(Arm.elbow(qh)), hde = P(Arm.hand(qh));
      const u = L.sc / 500;                                     // widths scale with the arm
      c.lineCap = 'round'; c.lineJoin = 'round';
      // mount: a rail under the header and a short post
      c.globalAlpha = 0.9; c.strokeStyle = '#9a9a9a'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(L.sx - 34, L.sy - 22); c.lineTo(L.sx + 34, L.sy - 22); c.stroke();
      c.fillStyle = '#d9d9d9'; c.fillRect(L.sx - 7, L.sy - 22, 14, 14);
      // the uncertainty of the estimated hand: 2 sd ellipse
      const Cv = Arm.handCov(S), a = Cv[0][0], b = Cv[0][1], d = Cv[1][1], tr2 = (a + d) / 2, det = a * d - b * b, disc = Math.sqrt(Math.max(0, tr2 * tr2 - det));
      const l1 = Math.sqrt(Math.max(1e-12, tr2 + disc)), l2 = Math.sqrt(Math.max(1e-12, tr2 - disc)), ang = Math.abs(b) > 1e-14 ? Math.atan2(tr2 + disc - a, b) : (a >= d ? 0 : Math.PI / 2);
      c.globalAlpha = 0.14; c.fillStyle = '#6f6f6f';
      c.beginPath(); c.ellipse(hde[0], hde[1], Math.max(3, 2 * l1 * L.sc), Math.max(3, 2 * l2 * L.sc), ang, 0, 7); c.fill();
      // links and motor housings
      const link = (p0, p1, w0, w1) => {
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n, ny = dx / n;
        c.beginPath(); c.moveTo(p0[0] + nx * w0, p0[1] + ny * w0); c.lineTo(p1[0] + nx * w1, p1[1] + ny * w1);
        c.arc(p1[0], p1[1], w1, Math.atan2(ny, nx), Math.atan2(-ny, -nx)); c.lineTo(p0[0] - nx * w0, p0[1] - ny * w0);
        c.arc(p0[0], p0[1], w0, Math.atan2(-ny, -nx), Math.atan2(ny, nx)); c.closePath(); c.fill(); c.stroke();
      };
      c.globalAlpha = 0.92; c.fillStyle = '#e2e2e2'; c.strokeStyle = '#8c8c8c'; c.lineWidth = 1.2;
      link(sh, el, 15 * u, 11 * u); link(el, hd, 10 * u, 7 * u);
      // gripper: two fingers that open on the way and close on the target
      const fa = Math.atan2(hd[1] - el[1], hd[0] - el[0]), tg = this.live() ? P(this.target) : null;
      const near = tg ? Math.hypot(tg[0] - hd[0], tg[1] - hd[1]) : 1e9, open = clamp01((near - 6) / 40) * 0.5 + 0.12;
      c.strokeStyle = '#6f6f6f'; c.lineWidth = Math.max(2, 4 * u);
      for (const sgn of [-1, 1]) {
        const a1 = fa + sgn * open, m1 = [hd[0] + Math.cos(a1) * 16 * u, hd[1] + Math.sin(a1) * 16 * u], a2 = fa - sgn * 0.35;
        c.beginPath(); c.moveTo(hd[0], hd[1]); c.lineTo(m1[0], m1[1]); c.lineTo(m1[0] + Math.cos(a2) * 12 * u, m1[1] + Math.sin(a2) * 12 * u); c.stroke();
      }
      c.fillStyle = '#f2f2f2'; c.strokeStyle = '#7a7a7a'; c.lineWidth = 1.5;
      for (const [p, r] of [[sh, 13 * u], [el, 10 * u], [hd, 7 * u]]) { c.beginPath(); c.arc(p[0], p[1], Math.max(4, r), 0, 7); c.fill(); c.stroke(); }
      c.fillStyle = '#7a7a7a'; for (const p of [sh, el]) { c.beginPath(); c.arc(p[0], p[1], 2.2, 0, 7); c.fill(); }
      // its estimate of itself, drawn over it, dashed
      c.globalAlpha = 0.8; c.strokeStyle = '#3d3d3d'; c.lineWidth = 1; c.setLineDash([4, 4]);
      c.beginPath(); c.moveTo(sh[0], sh[1]); c.lineTo(ele[0], ele[1]); c.lineTo(hde[0], hde[1]); c.stroke(); c.setLineDash([]);
      // the pointer as the arm saw it, 100 ms ago
      if (tg) { const ts = P(S.tgtSeen); c.globalAlpha = 0.7; c.strokeStyle = '#3d3d3d'; c.lineWidth = 1; c.beginPath(); c.arc(ts[0], ts[1], 5, 0, 7); c.stroke(); }
      // caption at the mount
      c.globalAlpha = 0.85; c.fillStyle = '#6b6b6b'; c.font = '500 11px Inter, system-ui, sans-serif'; c.textAlign = 'left';
      const cx = 10, cw = Math.max(120, L.a.l - 22);
      const lines = wrapText(c, 'Robot arm. It sees your pointer 100 ms late, so it moves on a prediction. Dashed: where it thinks its arm is. Grey cloud: how unsure it is.', cw);
      // with the monkey's details open the panel fills the lower margin, so the caption is left out
      const panel = document.getElementById('leap-ro'), folded = !(panel && panel.classList.contains('open'));
      if (folded) lines.forEach((t, i) => c.fillText(t, cx, H - 120 - (lines.length - 1 - i) * 14 - this.capLift()));
      // keep the arm faint where it crosses the text column
      const A = L.a;
      c.globalAlpha = 1; c.globalCompositeOperation = 'destination-out';
      const g = c.createLinearGradient(A.l - 40, 0, A.r + 40, 0), e = 40 / (A.r - A.l + 80);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(e * 1.6, 'rgba(0,0,0,0.8)'); g.addColorStop(1 - e * 1.6, 'rgba(0,0,0,0.8)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(A.l - 40, 0, A.r - A.l + 80, H);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
    // the caption sits above the monkey's panel in the lower left, which grows when opened
    capLift() { const ro = document.getElementById('leap-ro'); if (!ro) return 0; const r = ro.getBoundingClientRect(); return r.height ? Math.max(0, r.height - 90) : -100; }
  }
  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function wrapText(c, t, w) {
    const out = []; let line = '';
    for (const word of t.split(' ')) { const tryL = line ? line + ' ' + word : word; if (c.measureText(tryL).width > w && line) { out.push(line); line = word; } else line = tryL; }
    if (line) out.push(line); return out;
  }
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  RobotArm.reduced = mq.matches;
  if (mq.addEventListener) mq.addEventListener('change', e => { RobotArm.reduced = e.matches; all.forEach(a => a.kick()); });
  document.addEventListener('visibilitychange', () => all.forEach(a => a.kick()));
  RobotArm.Arm = Arm;
  window.RobotArm = RobotArm;
})();
