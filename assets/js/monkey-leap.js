/* Leaping monkey, version 2 (naturalist art): a sensorimotor model of arboreal leaping drawn as a live figure.
   Everything runs on one real-time clock. Per leap: repeated looks at the gap (noise per look plus a part
   shared by all looks of the leap) combined with a prior from past gaps; an aim that trades the chance of
   landing against effort; a crouch and a push whose force over distance gives the take-off speed, limited on
   wet bark by friction at the feet; flight with conserved angular momentum and a tail that steers pitch; an
   in-flight correction of the reach after a feedback delay; and an outcome decided by contact geometry and
   mechanics: usually a landing on top of the branch, hands then feet, the limbs absorbing the load against the
   bending branch; after a short leap a hand catch, hang and pull-up; a grip that fails by friction; a fall
   caught on a lower branch; or a drop to the ground and a climb back. A context-specific push memory (dry vs
   wet bark) learns from where the body came down relative to where it aimed.
   Interactive option (interactive: true): the monkey's head follows a pointer, it stops on the branch to watch and
   point at it, and a fig dropped on a branch ahead (dropFig) is walked and leapt to and eaten. These change only the
   drawn head and near arm and where a walk stops, never the leap physics.
   Usage: new MonkeyLeap2(canvas, {mode:'background'|'corner', readout, spark, chart, avoid, interactive}) */
(function () {
  const G = 9.81;
  const BH = 0.2;            // centre of mass above the branch when standing (m)
  const HANG = 0.38;         // centre of mass below the hands when hanging (m)
  const RMAX = 0.18;         // furthest short of the tip the CoM may cross the touch height and still land on top with hands and feet (m), measured from the landing model
  const ARM = 0.29;          // shoulder to palm with the elbow nearly straight (upper arm 0.15 + forearm 0.15 m)
  const LEG = 0.30;          // hip to sole with the knee nearly straight (thigh 0.16 + shank 0.16 m)
  const YT = 0.25;           // CoM height above the branch top when the reaching palms touch it (m)
  const DELAY = 0.12;        // visual feedback delay before the reach can be adjusted (s); macaque arm muscles respond at about 90 ms
  // Visual noise on the gap: an independent part per look and a part shared by every look of one leap
  // (fixed errors in vergence, eye height, the scene) that repeated looks cannot average away
  const W_IND = 0.035;       // per look, fraction of the gap (plus 3 cm)
  const W_SH = 0.025;        // shared within a leap, fraction of the gap
  const LOOKT = 0.25;        // one look (a fixation with a small head bob), s; rhesus fixations last about 0.2 s
  const SV = 0.025;          // signal-dependent noise on take-off speed (CV)
  const STH = 0.02;          // take-off angle noise (rad)
  const ETA = 0.4;           // learning rate of the push memory
  // Playback: every phase runs on one real-time clock. Slowing only the leap would make gravity read as g/4.
  const SLOW = 1;
  // Walking along a branch and climbing a trunk (m/s); stride lengths for the gait cycle (m)
  const VWALK = 0.65, VCLIMB = 0.45, STRIDE = 0.4, CSTRIDE = 0.3;
  const AWALK = 2.0;         // speeding up and braking while walking (m/s^2, about 0.2 g)
  // Gait: each limb (near fore, far fore, near hind, far hind) has its own phase. A primate walks in diagonal
  // sequence (a hind foot is followed by the forefoot of the same side: LH 0, LF 0.28, RH 0.5, RF 0.78;
  // Cartmill et al. 2002) with long contacts on a branch (duty factor 0.7; Schmitt 1999). A hold in stance stays
  // where it was put down; in swing it moves one stride ahead on a minimum-jerk path. Fast run-outs use a half-bound.
  const DUTY = 0.7, GAIT_WALK = [0.28, 0.78, 0, 0.5], GAIT_BOUND = [0.5, 0.56, 0, 0.06];
  const NEU = [0.17, 0.14, -0.08, -0.12];       // neutral places of the holds along the body (m): palms under the shoulders, feet under the hips
  function gaitRel(gp, amp, S, offs, lh) {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const ph = ((gp + offs[i]) % 1 + 1) % 1;
      if (ph < DUTY) out.push([amp * S * (DUTY / 2 - ph), 0]);
      else { const u = (ph - DUTY) / (1 - DUTY), mj = u * u * u * (10 - 15 * u + 6 * u * u); out.push([amp * S * DUTY * (mj - 0.5), amp * lh * Math.sin(Math.PI * u)]); }
    }
    return out;
  }
  // Take-off: from a crouch the hind limbs extend and the centre of mass (CoM) travels PUSHD along the
  // take-off line. The ground reaction force follows a half-sine, so the push lasts T = 2 PUSHD / v and the
  // peak acceleration is pi v^2 / (4 PUSHD). Speed therefore comes from force over the push distance.
  const PUSHD = 0.34;        // CoM travel from the deepest crouch to toe-off (m)
  const CROUCH = 0.08;       // how far the body sinks in the crouch (m); the slim chest (0.14 m deep) still clears the bark by 4 cm
  const VMAX = 5.5;          // most take-off speed the hind limbs can deliver (m/s); peak force then stays under 8 body weights
  const FLAT = 0.1;          // take-off a little flatter than the angle that needs the least speed (rad)
  const SIGE = 0.0025;       // scatter in where the push force passes the CoM (m); sets spin noise
  const TAILK = 2.2;         // tail gain: rad of tail swing per rad of predicted pitch error at arrival
  const ARRIVE = -0.2;       // trunk pitch wanted at the catch: level, chest a little down (rad)
  // the body: a 5.3 kg long-tailed macaque as 14 rigid segments (masses and CoM from SOURCES.md)
  const BODY_M = 5.3;        // kg
  const GYR = 0.3;           // radius of gyration of a limb segment about its CoM, fraction of its length
  // Segment mass fractions. Limbs: patas monkey (Young et al. 2007, Table 5); forelimbs 10.3% and hind limbs
  // 19.9% of body mass, close to gray langurs (11.6%, 21.6%; Underwood et al. 2013). Head plus trunk keeps the
  // patas total (68.1%), but the patas "head" (24%, listed 56 cm long) cannot be a head alone; the head is set
  // to 8%, above the 5.5 to 6.6% of chimpanzees (Schoonaert et al. 2007) since a monkey's head is relatively
  // larger. Tail 3.5% (see SOURCES). All other fractions scaled so the total is 100%.
  const FR = (() => {
    const tail = 0.035, k = (1 - tail) / (1 - 0.0181), ht = (0.2405 + 0.4404) * k, head = 0.08;
    return { head, trunk: ht - head, uarm: 0.03634 * k, farm: 0.01116 * k, hand: 0.00381 * k,
      thigh: 0.07036 * k, shank: 0.02259 * k, foot: 0.00626 * k, tail };
  })();
  const TAILL = 0.065;       // length of each of the 9 tail segments (m), as drawn
  // tail mass falls off along the tail as the square of its drawn radius (0.875 per segment): 77% of it
  // then lies in the proximal half, close to the 78% measured in squirrel monkeys (Young et al. 2021)
  const TAILW = (() => { const w = Array.from({ length: 9 }, (_, i) => Math.pow(0.875, 2 * i)), s = w.reduce((a, b) => a + b, 0); return w.map(x => x / s); })();

  const MU_DRY = 0.6;        // friction of palm skin on dry bark
  const MU_WET = 0.45;       // a water film on the bark lubricates the contact
  const GRIP = 0.7;          // finger flexor force of one hand (body weights)
  const KARM = 2500;         // stiffness of the arms and shoulders taking up the catch (N/m)
  const ZARM = 0.5;          // their damping ratio
  const BRACE = 8, BRACE_T = 0.12;   // extra swing damping while the arms and shoulders brace at the catch (1/s, s)
  const SLIDE = 8;           // a sliding hand moves at (excess force) / (SLIDE * mass) (1/s)
  const KLEG = 6000;         // leg stiffness on landing (N/m)
  const ELEG = 0.2;          // coefficient of restitution of the landing (legs absorb most of the energy)
  const MANTLE = 0.9;        // pull-up from a hang onto the branch (s)
  const CSLOW = 1;           // the catch and landing run in real time like everything else
  // landing on top: each limb pair is a strut (spring and damper along the limb) from its joint to its hold,
  // plus active braking along the branch; the load along the branch is limited by friction and grip
  const KFORE = 1800, KHIND = 2400;    // limb stiffness normal to the bark, forelimb and hind limb pairs (N/m)
  const HMIN = 0.11;                   // CoM height above the holds with the limbs fully flexed (m)
  const ZLIMB = 0.9;                   // damping ratio of the standing posture
  const SHARE = 0.45;                  // share of body weight on the forelimbs when standing
  const CBRAKE = 40;                   // braking along the branch per limb pair (N s/m)
  const MU_PUSH_WET = 0.45, FOOTWRAP = 0.7 * Math.PI;   // the grasping feet wrap about a third of a turn round the take-off branch
  const NEAR = { skid: 1, scramble: 1, grab: 1, swing: 1 };   // near misses and recoveries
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
    ground: '#bdbcb6', plan: '#3f6ea8', act: '#b0612f', near: '#7a7a75', miss: '#3d3a37', rain: '#8fa6bd', text: '#5c5c5c'
  };
  // art palette (muted): fur, the far limbs seen through the body, belly, face; bark and foliage tones
  // Macaca fascicularis: agouti grey brown to golden brown above, crown and shoulders a little darker, cream to
  // pale grey belly, chest, chin and inner limbs; bare pinkish grey face with pale upper lids; dark grey hands and feet
  const ART = {
    fur: '#7a6a52', furDk: '#5e5040', furFar: '#5a4e40', tail: '#6e6150', tailTip: '#5a4e40', belly: '#c2b59e', agouti: '#a39274',
    skin: '#4a423c', skinFar: '#3d3631', face: '#c4a497', muzzle: '#b08f84', lid: '#e2d2c6', whisk: '#a89c8c', ear: '#b89a8e', nose: '#6b5a52', eye: '#1c1815',
    barkLt: '#a6a299', barkDk: '#74706a', fiss: '#6c6862',
    lfBack: '#dde2d8', lfDk: '#a7b19d', lfMid: '#bbc4b0', lfLt: '#d0d7c5', lfFront: '#b5bfa9'
  };

  /* ---------- springy branches ---------- */
  const MASS = BODY_M;       // the same long-tailed macaque as the body model (kg)
  const WGT = MASS * G;      // its body weight (N)
  const EWOOD = 4.0e9;       // effective Young's modulus of a living branch, diameter over bark (Pa)
  const RHO = 850;           // density of green wood (kg/m^3)
  const FOLIAGE = 0.3;       // leaves and twigs carried on the outer half of a branch (kg)
  const TAPER = 0.4;         // tip diameter over base diameter
  const ZRIDE = 0.15;        // extra damping ratio while the monkey's limbs are on the branch
  const NB = 48;             // nodes in the shape table
  function pushBW(f, vy, T) {
    // vertical support force (body weights) through a push of duration T that starts at standing
    // load (1) and ends at take-off (0) and gives a vertical take-off speed vy on a rigid support
    const A = (vy / (G * T) + 0.5) * Math.PI / 2;
    return Math.max(0, (1 - f) + A * Math.sin(Math.PI * clamp(f, 0, 1)));
  }
  const MOR = 50e6;           // bending strength of green hardwood (Pa)
  // thinnest base diameter that does not break when a catch pulls 8 body weights at 0.9 L: 32 M / (pi d^3) = MOR
  const dmin = L => Math.cbrt(32 * 8 * WGT * 0.9 * L / (Math.PI * MOR));
  class Branch {
    constructor(tree, dir, h, L, w) {
      this.t = tree; this.dir = dir; this.h = h; this.L = L; this.w = w;
      this.E = EWOOD * rnd(0.85, 1.15);
      this.zeta = rnd(0.035, 0.075);                     // damping ratio of a leafy branch on its own
      const N = NB, ds = L / N, dia = u => w * (1 - (1 - TAPER) * u), I = u => Math.PI * dia(u) ** 4 / 64;
      const psi = new Float64Array(N + 1);
      let th = 0, y = 0;
      for (let i = 0; i < N; i++) {
        const s = (i + 0.5) * ds, kap = (L - s) / (this.E * I(s / L));    // curvature under a unit tip load
        y += th * ds + kap * ds * ds / 2; th += kap * ds; psi[i + 1] = y;
      }
      this.k = 1 / psi[N];                                // tip stiffness, 3EI/L^3 for a uniform beam (N/m)
      for (let i = 0; i <= N; i++) psi[i] /= psi[N];
      this.psi = psi;
      let me = 0, mt = 0;
      for (let i = 0; i < N; i++) {
        const u = (i + 0.5) / N, ps = (psi[i] + psi[i + 1]) / 2;
        const mu = RHO * Math.PI * dia(u) ** 2 / 4 + (u > 0.5 ? FOLIAGE / (0.5 * L) : 0);
        me += mu * ps * ps * ds; mt += mu * ds;
      }
      this.meff = me; this.mass = mt;                     // modal mass at the tip and total mass (kg)
      this.om = Math.sqrt(this.k / me);                   // first mode, unloaded (rad/s)
      this.c = 2 * this.zeta * Math.sqrt(this.k * me);
      this.C = WGT / this.k;                              // tip sag per body weight (m)
      this.d = 0; this.v = 0; this.a = 0; this.F = 0; this.u = 0; this.rm = 0; this.W = 0;
      // rest shape: the limb leaves the trunk rising (about 8 to 12 degrees) and is level beyond its inner 30%,
      // so the take-off and landing geometry the planner knows is unchanged
      this.rise = rnd(0.035, 0.05);
    }
    get tip() { return this.t.x + this.dir * this.L; }
    uAt(x) { return clamp((x - this.t.x) * this.dir / this.L, 0, 1); }
    psiAt(u) { const f = clamp(u, 0, 1) * NB, i = Math.min(NB - 1, Math.floor(f)); return this.psi[i] + (this.psi[i + 1] - this.psi[i]) * (f - i); }
    yAt(x) { const u = this.uAt(x), r = Math.max(0, 1 - u / 0.3); return this.h - this.d * this.psiAt(u) - this.rise * r * r; }
    slopeAt(x) { const e = 0.01; return (this.yAt(x + e) - this.yAt(x - e)) / (2 * e); }
    // natural frequency (Hz) with a mass m (kg) riding at u
    freq(u, m) { const p = this.psiAt(u); return Math.sqrt(this.k / (this.meff + (m || 0) * p * p)) / (2 * Math.PI); }
    // one small step with a force F (N) at x, the body's mass not riding: used when the limbs are modelled
    // as springs between the body and the branch and the two are integrated together
    adv(x, F, h) {
      const u = this.uAt(x), ps = this.psiAt(u);
      this.a = (F * ps - this.k * this.d - this.c * this.v) / this.meff;
      this.v += this.a * h; this.d += this.v * h; this.W += F * ps * this.v * h;
      this.u = u; this.held = true;
    }
    step(dt) {
      if (this.held) { this.held = false; this.F = 0; this.rm = 0; return; }   // already moved with the limbs this frame
      const n = Math.ceil(dt / 0.0015), h = dt / n, ps = this.psiAt(this.u), m = this.meff + this.rm * ps * ps;
      const c = this.c + (this.rm > 0 ? 2 * ZRIDE * Math.sqrt(this.k * m) : 0), Fg = this.F * ps;
      for (let i = 0; i < n; i++) {
        this.a = (Fg - this.k * this.d - c * this.v) / m;
        this.v += this.a * h; this.d += this.v * h;
        this.W += Fg * this.v * h;                         // work done on the branch by the monkey (J)
      }
      this.F = 0; this.rm = 0;
    }
    // F in body weights at x; ride is the fraction of the body's mass that moves with the branch there
    load(x, F, ride) { this.u = this.uAt(x); this.F = F * WGT; this.rm = (ride === undefined ? 1 : ride) * MASS; }
    release() { this.F = 0; this.rm = 0; }
    // the fraction of take-off speed left after the branch took work W - W0 out of a push meant to give vR
    giveOf(W0, vR) { return Math.sqrt(clamp(1 - (this.W - W0) / (0.5 * MASS * vR * vR), 0.5, 1.06)); }
    // run the push through a copy of this branch's state: the planner's model of the springy support
    pushGive(x, vR, th) {
      const sv = [this.d, this.v, this.a, this.W, this.F, this.u, this.rm], n = 40, T = 2 * PUSHD / Math.max(1, vR), h = T / n, W0 = this.W;
      for (let i = 0; i < n; i++) { this.load(x, pushBW((i + 0.5) / n, vR * Math.sin(th), T), 0); this.step(h); }
      const g = this.giveOf(W0, vR);
      [this.d, this.v, this.a, this.W, this.F, this.u, this.rm] = sv;
      return g;
    }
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
      const thin = () => Math.random() < 0.35 ? rnd(0.03, 0.04) : rnd(0.045, 0.085);   // about a third are slender terminal supports that sag and ring
      t.L = new Branch(t, -1, p.hl, p.Ll, Math.max(thin(), 0.8 * dmin(p.Ll)));
      t.R = new Branch(t, 1, p.hr, p.Lr, Math.max(thin(), 0.8 * dmin(p.Lr)));
      t.low = new Branch(t, -1, Math.max(1.2, p.hl - rnd(1.4, 1.9)), p.Ll + rnd(0.4, 0.7), rnd(0.075, 0.095));
      t.leaves = Array.from({ length: 7 }, () => ({ dx: rnd(-1.4, 1.4), dy: rnd(-0.8, 0.6), r: rnd(0.55, 1.0), k: Math.random() < 0.5 }));
      t.twigs = [t.L, t.R].map(b => ({ b, a: rnd(0.4, 0.8) }));
      this.trees.push(t);
      return t;
    }
    extend() {
      const p = this.trees[this.trees.length - 1];
      // level or upward gaps up to about 2.4 m; longer gaps only with a drop (macaques leap short; Schmidt 2010)
      const Ll = rnd(0.9, 1.4);
      const hl = clamp(p.R.h + rnd(-1.3, 0.6), 2.8, 6.2), drop = p.R.h - hl;
      const D = rnd(1.2, 2.4 + 0.6 * clamp(drop, -0.7, 1.6));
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
    // one more look at the gap. Each look y_i = D + b + e_i: b is shared by every look of this leap (sd sh),
    // e_i is fresh each look (sd si). The mean of n looks has variance sh^2 + si^2 / n, so the belief stops
    // sharpening after two or three looks. The observer knows this structure (an ideal observer).
    look(J) {
      const D = J.D, k = J.hidden ? 2.2 : 1, si = (W_IND * D + 0.03) * k, sh = W_SH * D * k;
      if (J.bias === undefined) J.bias = randn() * sh;
      const y = D + J.bias + randn() * si;
      J.seen.push(y);
      const n = J.seen.length, ybar = J.seen.reduce((a, b) => a + b, 0) / n, vl = sh * sh + si * si / n;
      const w = 1 / vl, wp = 1 / J.prior.s ** 2;
      return { m: (ybar * w + J.prior.m * wp) / (w + wp), s: Math.sqrt(1 / (w + wp)), y, sd: Math.hypot(si, sh) };
    }
    plan(J) {
      const { mu, s } = J, br = J.to, from = J.from;
      // The CoM leaves from the crouch plus the push and must cross the touch height (YT above the far
      // branch, where the reaching palms meet its top) at the aim point. The take-off angle sits a little below the one that needs the least
      // speed, 45 deg plus half the elevation of the target: speed, and so push force, is the binding
      // limit, and the slightly flatter path shortens the flight. Solved by fixed-point iteration.
      // The CoM displacement over the push follows the same support-force law as prepPush (the path bows a little
      // above the straight take-off line), so the plan and the executed push agree.
      let th = 0.7, dx, dy, muL, H, vg = 4.5;
      for (let it = 0; it < 5; it++) {
        const cx = vg * Math.cos(th), cy = vg * Math.sin(th);
        let T = 2 * PUSHD / vg;
        for (let k = 0; k < 20; k++) T *= PUSHD / Math.hypot(cx * T / 2, cy * T / 2 + G * T * T / 12);
        dx = cx * T / 2; const dyc = cy * T / 2 + G * T * T / 12; dy = dyc - 0.06;
        muL = mu - COMX - dx; H = J.H0 + YT - BH + CROUCH - COMY - dyc;
        th = clamp(Math.PI / 4 + Math.atan2(H, muL) / 2 - FLAT, 0.35, 1.1);
        vg = clamp(speedFor(muL, th, H) || vg, 2, VMAX);
      }
      const v0 = speedFor(muL, th, H) || 5, R = range(v0, th, H) || muL;
      const dRv = ((range(v0 * 1.01, th, H) || R) - R) / (0.01 * v0);
      const dRt = ((range(v0, th + 0.01, H) || R) - R) / 0.01;
      const sM = Math.hypot(dRv * SV * v0, dRt * STH), sT = 1.6 * Math.hypot(s, sM, J.ctx === 'wet' ? 0.04 : 0);   // 1.6: scatter the planner does not model (branch give, learned gain), calibrated on simulated leaps
      const Lb = br.L - 0.15, curve = [];
      let best = null;
      for (let k = -15; k <= 30; k++) {
        const off = k * 0.02, A = muL + off;
        const p = Phi((Lb - off) / sT) - Phi((0.02 - off) / sT);   // a clean landing on top; the last 4 cm before the tip end in scrambles
        const u = p - 0.25 * A;
        curve.push({ off, p, u });
        if (!best || u > best.u) best = { A, off, p, u };
      }
      let thP = th, v = speedFor(best.A, thP, H);
      while (!v && thP < 1.3) { thP += 0.05; v = speedFor(best.A, thP, H); }
      // energy the springy branch soaks up: the planner runs its model of the branch through the planned push
      let give = 1; for (let i = 0; i < 2; i++) give = from.pushGive(J.xs, (v || 5) / give, thP);
      const giveSeen = Math.min(1, 1 - (1 - give) * (1 + 0.2 * randn()));   // misjudges the compliance by about 20%; never banks on a rebound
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
    return { sx, sy, ex, ey, hx, hy, ha, grip: sup > 0 };
  }
  function legGeo(hx, hy, tx, ty, bend, fa, grip) {
    const [kx, ky, ax, ay] = ik(hx, hy, tx, ty, 0.16, 0.16, bend);
    return { hx, hy, kx, ky, ax, ay, fa, grip };
  }
  // upper arm 13 cm and forearm 13 cm of bone inside a slim, furred limb; a long hand (about 8 cm) of bare dark skin
  function drawArm(c, g, fur, skin) {
    const { sx, sy, ex, ey, hx, hy, ha } = g;
    const sU = sideOf(sx, sy, ex, ey, hx, hy);
    c.fillStyle = fur;
    bone(c, sx, sy, ex, ey, 0.026, 0.017, sU > 0 ? 0.003 : 0.007, sU > 0 ? 0.007 : 0.003, 0.38);
    bone(c, ex, ey, hx, hy, 0.017, 0.0105, 0.004, 0.004, 0.28);
    c.fillStyle = skin;
    const ca = Math.cos(ha), sa = Math.sin(ha);
    ell(c, hx + ca * 0.017, hy + sa * 0.017, 0.022, 0.0105, ha);                    // palm
    const fx = hx + ca * 0.035, fy = hy + sa * 0.035;
    if (g.grip) {
      // the four fingers curl over the bark as one hook; the thumb is a short stub on the near side
      const a1 = ha - 0.35, mx = fx + Math.cos(a1) * 0.012, my = fy + Math.sin(a1) * 0.012, a2 = ha - 1.45;
      bone(c, fx, fy, mx, my, 0.0058, 0.005, 0, 0, 0.5);
      bone(c, mx, my, mx + Math.cos(a2) * 0.011, my + Math.sin(a2) * 0.011, 0.005, 0.0042, 0, 0, 0.5);
      const ta = ha - 1.25; bone(c, hx + ca * 0.006, hy + sa * 0.006, hx + ca * 0.006 + Math.cos(ta) * 0.016, hy + sa * 0.006 + Math.sin(ta) * 0.016, 0.0055, 0.0042, 0, 0, 0.5);
    } else {
      // reaching: long fingers open, thumb apart
      const a1 = ha - 0.12; bone(c, fx, fy, fx + Math.cos(a1) * 0.03, fy + Math.sin(a1) * 0.03, 0.0062, 0.0042, 0, 0, 0.5);
      const ta = ha - 0.7; bone(c, hx + ca * 0.008, hy + sa * 0.008, hx + ca * 0.008 + Math.cos(ta) * 0.02, hy + sa * 0.008 + Math.sin(ta) * 0.02, 0.0055, 0.004, 0, 0, 0.5);
    }
  }
  // thigh 15 cm, shank 14 cm, a slim limb (thigh about 7.5 cm thick); a long grasping foot with four toes and an opposed hallux
  function drawLeg(c, g, fur, skin) {
    const { hx, hy, kx, ky, ax, ay, fa } = g;
    const sT = sideOf(hx, hy, kx, ky, ax, ay), sS = sideOf(kx, ky, ax, ay, hx, hy);
    c.fillStyle = fur;
    bone(c, hx, hy, kx, ky, 0.038, 0.022, sT > 0 ? 0.008 : 0.01, sT > 0 ? 0.01 : 0.008, 0.38);
    bone(c, kx, ky, ax, ay, 0.02, 0.011, sS > 0 ? 0.008 : 0.002, sS > 0 ? 0.002 : 0.008, 0.3);
    c.fillStyle = skin;
    const ca = Math.cos(fa), sa = Math.sin(fa);
    bone(c, ax - ca * 0.02, ay - sa * 0.02, ax + ca * 0.068, ay + sa * 0.068, 0.0125, 0.0078, 0.002, 0.003, 0.35);   // sole
    const tx = ax + ca * 0.064, ty = ay + sa * 0.064, curl = g.grip ? 0.45 : 0.1;
    for (let j = 0; j < 4; j++) {
      const a = fa - curl - 0.07 + j * 0.14 * (g.grip ? -0.6 : 1) - 0.1;
      bone(c, tx, ty, tx + Math.cos(a) * 0.024, ty + Math.sin(a) * 0.024, 0.0047, 0.0037, 0, 0, 0.5);
    }
    // the big toe leaves the sole behind the toe bases and wraps the far side of the branch
    const bx = ax + ca * 0.034, by = ay + sa * 0.034, a = fa - (g.grip ? 1.05 : 0.85);
    bone(c, bx, by, bx + Math.cos(a) * 0.034, by + Math.sin(a) * 0.034, 0.0068, 0.005, 0, 0, 0.5);
  }
  function drawTail(c, p) {
    // a smooth, tapering tail through the simulated segments (stored as world angles)
    const n = p.tail.length, P = [[-0.2, 0.02]], R = [0.015];
    for (let i = 0; i < n; i++) {
      const la = p.tail[i] - p.ang, q = P[i];
      P.push([q[0] + 0.065 * Math.cos(la), q[1] + 0.065 * Math.sin(la)]); R.push(0.015 * Math.pow(0.91, i + 1));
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
  // the trunk outline (body frame, metres): a slim chest about 0.14 m deep under the withers, a shallow loin,
  // a rounded haunch; the same curves give the coat locks and the pale belly
  const BACK = [[-0.215, 0.02, -0.212, 0.06, -0.17, 0.072, -0.11, 0.068], [-0.11, 0.068, -0.05, 0.064, 0.0, 0.056, 0.045, 0.061], [0.045, 0.061, 0.085, 0.067, 0.12, 0.08, 0.158, 0.078]];
  const BELLY = [[0.205, -0.04, 0.2, -0.07, 0.17, -0.088, 0.11, -0.088], [0.11, -0.088, 0.06, -0.088, 0.02, -0.062, -0.03, -0.052], [-0.03, -0.052, -0.08, -0.047, -0.12, -0.062, -0.165, -0.058]];
  function drawTorso(c, hx, hy) {
    c.beginPath();
    c.moveTo(BACK[0][0], BACK[0][1]);
    for (const P of BACK) c.bezierCurveTo(P[2], P[3], P[4], P[5], P[6], P[7]);
    c.bezierCurveTo(0.19, 0.076, hx - 0.075, hy + 0.045, hx - 0.035, hy + 0.035);
    c.lineTo(hx - 0.005, hy - 0.035);
    c.bezierCurveTo(hx - 0.035, hy - 0.065, 0.215, -0.02, BELLY[0][0], BELLY[0][1]);
    for (const P of BELLY) c.bezierCurveTo(P[2], P[3], P[4], P[5], P[6], P[7]);
    c.bezierCurveTo(-0.205, -0.05, -0.228, -0.02, BACK[0][0], BACK[0][1]);
    c.closePath(); c.fill();
  }
  // the pale ventral coat: chin, chest and belly to the groin, and the inside of the near thigh
  function drawBelly(c, hx, hy) {
    c.beginPath(); c.moveTo(hx - 0.01, hy - 0.04);
    c.bezierCurveTo(hx - 0.035, hy - 0.066, 0.212, -0.024, 0.2, -0.05);
    c.bezierCurveTo(0.19, -0.075, 0.16, -0.087, 0.11, -0.087);
    c.bezierCurveTo(0.06, -0.087, 0.02, -0.061, -0.03, -0.051);
    c.bezierCurveTo(-0.07, -0.046, -0.1, -0.05, -0.12, -0.052);
    c.bezierCurveTo(-0.08, -0.03, -0.02, -0.036, 0.03, -0.05);
    c.bezierCurveTo(0.08, -0.064, 0.14, -0.06, 0.17, -0.045);
    c.bezierCurveTo(0.19, -0.035, hx - 0.06, hy - 0.04, hx - 0.01, hy - 0.04);
    c.fill();
  }
  // head in head units (drawn 1.12 times): a sloping crown with a short pointed crest, ears at the side of the head
  // half hidden by the swept back grey cheek whiskers, a bare pinkish grey face with a brow ridge and pale lids
  const WHISK = [[0.004, -0.044, 2.95, 0.026], [-0.016, -0.04, 2.85, 0.03], [-0.032, -0.03, 2.75, 0.033], [-0.043, -0.016, 2.65, 0.034], [-0.048, -0.001, 2.55, 0.032], [-0.046, 0.014, 2.45, 0.028], [-0.04, 0.027, 2.4, 0.024], [-0.026, -0.046, 3.05, 0.022]];
  function drawHead(c) {
    c.fillStyle = ART.fur;
    ell(c, -0.006, 0.004, 0.052, 0.044);                 // cranium, sloping to the brow
    ell(c, 0.012, -0.026, 0.047, 0.03, -0.15);           // cheek and jaw
    ell(c, 0.058, -0.024, 0.038, 0.025, -0.22);          // muzzle
    c.fillStyle = ART.furDk;
    c.beginPath(); c.moveTo(-0.034, 0.038); c.quadraticCurveTo(-0.03, 0.054, -0.024, 0.063); c.quadraticCurveTo(-0.012, 0.052, 0.006, 0.045); c.closePath(); c.fill();   // short pointed crest
    ell(c, -0.004, 0.03, 0.04, 0.016, 0.05);             // darker crown
    c.fillStyle = ART.ear; ell(c, -0.03, 0.006, 0.011, 0.015, 0.2);
    c.fillStyle = ART.whisk; tufts(c, WHISK, 0, 0, 0.0055);
    c.fillStyle = ART.face;
    c.beginPath();
    c.moveTo(0.018, 0.012);
    c.quadraticCurveTo(0.05, 0.024, 0.07, 0.012);
    c.quadraticCurveTo(0.088, 0.0, 0.1, -0.016);
    c.quadraticCurveTo(0.104, -0.034, 0.088, -0.044);
    c.quadraticCurveTo(0.06, -0.058, 0.03, -0.046);
    c.quadraticCurveTo(0.012, -0.026, 0.018, 0.012);
    c.closePath(); c.fill();
    c.fillStyle = ART.muzzle; ell(c, 0.088, -0.024, 0.014, 0.017, -0.2);
    c.fillStyle = ART.lid; ell(c, 0.042, 0.0065, 0.0105, 0.0045, -0.1);
    c.fillStyle = ART.eye; ell(c, 0.043, 0.0, 0.0062, 0.0048, -0.1);
    c.fillStyle = ART.furDk; ell(c, 0.04, 0.0145, 0.016, 0.0045, -0.12);   // brow ridge
    c.fillStyle = ART.nose; ell(c, 0.094, -0.01, 0.003, 0.0026);
    c.strokeStyle = ART.nose; c.lineWidth = 0.0028; c.beginPath(); c.moveTo(0.09, -0.034); c.quadraticCurveTo(0.075, -0.039, 0.06, -0.039); c.stroke();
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
    BACK.forEach((P, j) => { for (let i = 0; i < 7; i++) { const [x, y, a] = cub(P, (i + 0.5 + (j === 0 ? 1.5 : 0)) / (j === 0 ? 8.5 : 7)); out.push([x, y, a + Math.PI - 0.5, 0.01 + 0.005 * ((i * 7 + j * 3) % 4) / 3]); } });
    // belly: chest to groin (traversed backwards, so the coat lies along it, tipped down)
    BELLY.slice(0, 2).forEach((P, j) => { for (let i = 0; i < 5; i++) { const [x, y, a] = cub(P, (i + 0.5) / 5); if (j === 0 && i < 2) continue; out.push([x, y, a + 0.45, 0.011 + 0.004 * ((i * 5 + j) % 3) / 2]); } });
    return out;
  }
  const TUFTS = locks();
  // agouti: every second lock is light tipped
  const TUFTS_A = TUFTS.filter((_, i) => i % 2), TUFTS_B = TUFTS.filter((_, i) => !(i % 2));
  function tufts(c, list, ox, oy, wd) {
    c.beginPath();
    const w = wd || 0.0058;
    for (const [x, y, a, l] of list) {
      const ca = Math.cos(a), sa = Math.sin(a), px = ox + x - ca * 0.006, py = oy + y - sa * 0.006, L = l + 0.006;
      // a slightly curved lock: wide at the root, curling to a point
      c.moveTo(px - sa * w, py + ca * w);
      c.quadraticCurveTo(px + ca * L * 0.55 - sa * w * 0.9, py + sa * L * 0.55 + ca * w * 0.9, px + ca * L - sa * w * 0.6, py + sa * L + ca * w * 0.6);
      c.quadraticCurveTo(px + ca * L * 0.5, py + sa * L * 0.5, px + sa * w, py - ca * w);
    }
    c.fill();
  }

  let OFF = null, OFFC = null, OFF2 = null, OFF2C = null, MBOX = null;
  function offscreen(w, h) {
    if (!OFF) { OFF = document.createElement('canvas'); OFF.width = 64; OFF.height = 64; }
    if (OFF.width < w || OFF.height < h) { OFF.width = Math.max(OFF.width, w + 32); OFF.height = Math.max(OFF.height, h + 32); OFFC = null; }
    return OFFC || (OFFC = OFF.getContext('2d'));
  }
  // p: {ang, A:[[x,y],[x,y]], Lg:[[x,y],[x,y]], head:[x,y], foot, tail:[world angles]}
  // mode: 'main' (records the screen box of the animal for the labels), 'ghost' (a thin outline only)
  function drawMonkey(c, p, alpha, mode) {
    if (alpha <= 0.003) return;
    const [hx, hy] = p.head, fa = p.foot || 0, ang = p.ang, ghost = mode === 'ghost';
    const arms = [armGeo(0.13, 0.03, p.A[0][0], p.A[0][1], -1, ang), armGeo(0.12, 0.035, p.A[1][0], p.A[1][1], -1, ang)];
    const fgrip = !!p.grip;
    const legs = [legGeo(-0.13, 0.0, p.Lg[0][0], p.Lg[0][1], 1, fa, fgrip), legGeo(-0.14, 0.005, p.Lg[1][0], p.Lg[1][1], 1, fa, fgrip)];
    const pts = [[hx + 0.12, hy], [hx, hy + 0.08], [hx - 0.06, hy - 0.05], [hx, hy - 0.07], [-0.25, 0.09], [0.22, -0.1], [-0.25, -0.09], [0.22, 0.09]];
    for (const g of arms) pts.push([g.ex, g.ey], [g.hx, g.hy], [g.hx + 0.065 * Math.cos(g.ha), g.hy + 0.065 * Math.sin(g.ha)]);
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
    const k = Math.hypot(T.a, T.b), pad = Math.ceil(0.05 * k) + 3;
    const i0 = Math.floor(x0) - pad, j0 = Math.floor(y0) - pad, w = Math.ceil(x1) + pad - i0, h = Math.ceil(y1) + pad - j0;
    if (w <= 0 || h <= 0 || w > 4000 || h > 4000) return;
    if (mode === 'main') MBOX = [x0, y0, x1, y1];
    const o = offscreen(w, h);
    o.setTransform(1, 0, 0, 1, 0, 0); o.globalAlpha = 1; o.globalCompositeOperation = 'source-over'; o.clearRect(0, 0, w, h);
    o.setTransform(T.a, T.b, T.c, T.d, T.e - i0, T.f - j0); o.rotate(ang);
    o.lineCap = 'round'; o.lineJoin = 'round';
    if (ghost) {
      // silhouette only, turned into a thin outline below
      o.fillStyle = '#000';
      drawArm(o, arms[1], '#000', '#000'); drawLeg(o, legs[1], '#000', '#000'); drawTail(o, p); drawTorso(o, hx, hy);
      drawLeg(o, legs[0], '#000', '#000'); drawArm(o, arms[0], '#000', '#000');
      ell(o, hx - 0.007, hy + 0.004, 0.058, 0.05); ell(o, hx + 0.013, hy - 0.029, 0.053, 0.034, -0.15); ell(o, hx + 0.065, hy - 0.027, 0.043, 0.028, -0.22);
      if (!OFF2) { OFF2 = document.createElement('canvas'); OFF2.width = 64; OFF2.height = 64; }
      if (OFF2.width < OFF.width || OFF2.height < OFF.height) { OFF2.width = OFF.width; OFF2.height = OFF.height; OFF2C = null; }
      const g2 = OFF2C || (OFF2C = OFF2.getContext('2d')), d = clamp(k / 110, 1, 2);
      g2.setTransform(1, 0, 0, 1, 0, 0); g2.globalCompositeOperation = 'source-over'; g2.clearRect(0, 0, w + 4, h + 4);
      for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) g2.drawImage(OFF, 0, 0, w, h, dx, dy, w, h);
      g2.globalCompositeOperation = 'source-in'; g2.fillStyle = '#8e8e89'; g2.fillRect(0, 0, w, h);
      g2.globalCompositeOperation = 'destination-out'; g2.drawImage(OFF, 0, 0, w, h, 0, 0, w, h);
      g2.globalCompositeOperation = 'source-over';
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = Math.min(1, alpha);
      c.drawImage(OFF2, 0, 0, w, h, i0, j0, w, h);
      c.restore();
      return;
    }
    // far limbs one step darker than the near ones (they are in the body's shadow)
    drawArm(o, arms[1], ART.furFar, ART.skinFar); drawLeg(o, legs[1], ART.furFar, ART.skinFar);
    o.fillStyle = ART.tail; drawTail(o, p);
    o.fillStyle = ART.fur; drawTorso(o, hx, hy);
    // form shading over the body mass: top light, ventral shadow (light from above)
    o.globalCompositeOperation = 'source-atop';
    const g = o.createLinearGradient(0, 0.085, 0, -0.1);
    g.addColorStop(0, 'rgba(176,158,120,0.55)'); g.addColorStop(0.4, 'rgba(160,140,108,0)'); g.addColorStop(0.62, 'rgba(70,60,48,0)'); g.addColorStop(1, 'rgba(70,60,48,0.4)');
    o.fillStyle = g; o.fillRect(-0.7, -0.7, 1.4, 1.4);
    o.globalCompositeOperation = 'source-over';
    o.fillStyle = ART.belly; o.globalAlpha = 0.85; drawBelly(o, hx, hy); o.globalAlpha = 1;
    o.fillStyle = ART.fur; tufts(o, TUFTS_B, 0, 0);
    o.fillStyle = ART.agouti; tufts(o, TUFTS_A, 0, 0);
    drawLeg(o, legs[0], ART.fur, ART.skin);
    // the near arm passes under the chin when it reaches forward, so the head is drawn over it
    drawArm(o, arms[0], ART.fur, ART.skin);
    // light from above in the world frame: the limbs darken toward the hands and feet
    o.globalCompositeOperation = 'source-atop';
    o.save(); o.rotate(-ang);
    const g3 = o.createLinearGradient(0, 0.12, 0, -0.26);
    g3.addColorStop(0, 'rgba(190,172,136,0.28)'); g3.addColorStop(0.45, 'rgba(0,0,0,0)'); g3.addColorStop(1, 'rgba(40,34,28,0.3)');
    o.fillStyle = g3; o.fillRect(-0.7, -0.7, 1.4, 1.4); o.restore();
    o.globalCompositeOperation = 'source-over';
    // the head a little larger than the torso alone would suggest, as in a macaque
    o.save(); o.translate(hx, hy); o.scale(1.12, 1.12); if (p.headRot) o.rotate(p.headRot); drawHead(o); o.restore();
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = Math.min(1, alpha);
    c.drawImage(OFF, 0, 0, w, h, i0, j0, w, h);
    c.restore();
  }
  /* ---------- the body as linked rigid segments ---------- */
  // Every segment of the drawn figure, in the trunk frame at true scale (metres): mass, CoM, angle and
  // moment of inertia about its own CoM. Limb geometry comes from the same inverse kinematics the drawing
  // uses, so the mechanics and the picture are one body.
  function segAdd(S, m, x1, y1, x2, y2, f) {
    const L = Math.hypot(x2 - x1, y2 - y1);
    S.push({ m, x: x1 + (x2 - x1) * f, y: y1 + (y2 - y1) * f, a: Math.atan2(y2 - y1, x2 - x1), I: m * (GYR * L) ** 2 });
  }
  function bodySegs(p) {
    const M = BODY_M, S = [], ang = p.ang, fa = p.foot || 0;
    // trunk, hip to shoulder (CoM at the middle, 51% in patas), as an ellipsoid 0.43 m long and 0.17 m deep
    const mt = FR.trunk * M; S.push({ m: mt, x: 0, y: 0.015, a: 0, I: mt * (0.215 ** 2 + 0.085 ** 2) / 5 });
    // head as an ellipsoid at the drawn head
    const mh = FR.head * M; S.push({ m: mh, x: p.head[0] + 0.02, y: p.head[1] - 0.01, a: 0, I: mh * (0.065 ** 2 + 0.055 ** 2) / 5 });
    const sh = [[0.13, 0.03], [0.12, 0.035]], hp = [[-0.13, 0.0], [-0.14, 0.005]];
    for (let k = 0; k < 2; k++) {
      const g = armGeo(sh[k][0], sh[k][1], p.A[k][0], p.A[k][1], -1, ang);
      segAdd(S, FR.uarm * M, g.sx, g.sy, g.ex, g.ey, 0.58);
      segAdd(S, FR.farm * M, g.ex, g.ey, g.hx, g.hy, 0.595);
      segAdd(S, FR.hand * M, g.hx, g.hy, g.hx + 0.06 * Math.cos(g.ha), g.hy + 0.06 * Math.sin(g.ha), 0.569);
      const l = legGeo(hp[k][0], hp[k][1], p.Lg[k][0], p.Lg[k][1], 1, fa), cf = Math.cos(fa), sf = Math.sin(fa);
      segAdd(S, FR.thigh * M, l.hx, l.hy, l.kx, l.ky, 0.589);
      segAdd(S, FR.shank * M, l.kx, l.ky, l.ax, l.ay, 0.6);
      segAdd(S, FR.foot * M, l.ax - 0.022 * cf, l.ay - 0.022 * sf, l.ax + 0.092 * cf, l.ay + 0.092 * sf, 0.548);
    }
    let x = -0.2, y = 0.02;
    for (let i = 0; i < p.tail.length; i++) {
      const a = p.tail[i] - ang, x2 = x + TAILL * Math.cos(a), y2 = y + TAILL * Math.sin(a);
      segAdd(S, FR.tail * M * TAILW[i], x, y, x2, y2, 0.5);
      x = x2; y = y2;
    }
    let cx = 0, cy = 0;
    for (const q of S) { cx += q.m * q.x; cy += q.m * q.y; }
    S.cx = cx / M; S.cy = cy / M;
    return S;
  }
  // a change of body shape from S0 to S1 over dt (s): returns the whole-body moment of inertia about the
  // CoM and the angular momentum the shape change itself carries (relative motion of the segments)
  function shapeMomentum(S0, S1, dt) {
    let I = 0, Hs = 0;
    for (let i = 0; i < S1.length; i++) {
      const a = S0[i], b = S1[i];
      const x0 = a.x - S0.cx, y0 = a.y - S0.cy, x1 = b.x - S1.cx, y1 = b.y - S1.cy;
      const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, vx = (x1 - x0) / dt, vy = (y1 - y0) / dt;
      I += b.m * (xm * xm + ym * ym) + b.I;
      Hs += b.m * (xm * vy - ym * vx) + b.I * wrap(b.a - a.a) / dt;
    }
    return { I, Hs };
  }
  function inertia(S) {
    let I = 0;
    for (const b of S) I += b.m * ((b.x - S.cx) ** 2 + (b.y - S.cy) ** 2) + b.I;
    return I;
  }

  // CoM of the standing figure (body frame) and of the crouched figure (world offset from the drawn origin,
  // trunk pitched 0.12 rad), and the shoulder and hip relative to the CoM
  const TAIL0 = Array.from({ length: 9 }, (_, i) => Math.PI + 0.75 - 0.2 * i);
  const S_STAND = bodySegs({ ang: 0, A: [[0.16, -BH], [0.16, -BH]], Lg: [[-0.12, -BH], [-0.12, -BH]], head: [0.27, 0.07], foot: 0, tail: TAIL0 });
  const CX0 = S_STAND.cx, CY0 = S_STAND.cy;
  const S_CR = bodySegs({ ang: 0.12, A: [[0.17, -BH + CROUCH], [0.14, -BH + CROUCH]], Lg: [[-0.12, -BH + CROUCH], [-0.16, -BH + CROUCH]], head: [0.27, 0.08], foot: 0, tail: TAIL0.map(a => a + 0.12) });
  const COMX = S_CR.cx * Math.cos(0.12) - S_CR.cy * Math.sin(0.12), COMY = S_CR.cx * Math.sin(0.12) + S_CR.cy * Math.cos(0.12);
  const SHO = [0.125 - CX0, 0.032 - CY0], HIP = [-0.135 - CX0, 0.002 - CY0];
  // standing limb lengths: shoulder to palm and hip to sole
  const LST_F = Math.hypot(0.16 - 0.125, -BH - 0.032), LST_H = Math.hypot(-0.12 + 0.135, -BH - 0.002);

  /* ---------- tree art: shapes made once per tree ---------- */
  // leaf: base (x, y), angle, length, tone index
  function spray(out, x, y, R, n, droop, tone, sz) {
    for (let i = 0; i < n; i++) {
      const a0 = rnd(0, 2 * Math.PI), r = Math.sqrt(Math.random()) * R * 0.8;
      const bx = x + r * Math.cos(a0), by = y + r * Math.sin(a0) * 0.75;
      let a = a0 + rnd(-0.7, 0.7);
      a = a - droop * Math.cos(a) * Math.sign(Math.sin(a) + 0.4) * 0.35;      // leaves hang a little
      const len = rnd(0.085, 0.13) * rnd(0.75, 1.25) * (sz || 1);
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
    // the trunk leans 2 to 3.5 degrees and bends in one slow half wave; it passes through t.x at the height of
    // its two branches, which the physics roots there
    const yb = (t.L.h + t.R.h) / 2, lean = (Math.random() < 0.5 ? -1 : 1) * rnd(0.035, 0.06), wav = rnd(-0.05, 0.05);
    const A = { tTop, lean, yb, limbs: [], twigs: [], leaves: [], front: [], fiss: [], ridge: [], spr: null };
    A.xc = y => t.x + lean * (y - yb) + wav * Math.sin(Math.PI * (y - yb) / (2 * tTop));
    // bark: many short, irregular vertical fissures and a few lighter ridges, as fractions of the local half width
    for (let i = 0; i < 46; i++) { const y = rnd(0.05, tTop - 0.35); A.fiss.push([rnd(-0.8, 0.8), y, rnd(0.06, 0.24), rnd(-0.18, 0.18)]); }
    for (let i = 0; i < 16; i++) { const y = rnd(0.05, tTop - 0.35); A.ridge.push([rnd(-0.75, 0.3), y, rnd(0.08, 0.3), rnd(-0.12, 0.12)]); }
    // the crown: limbs spreading up from the top of the trunk, ending in leaf clusters
    const cx = t.x + rnd(-0.15, 0.15), cy = Math.max(t.top - 0.2, yMin + 0.75), rx = rnd(1.15, 1.5), ry = rnd(0.7, 0.9);
    const nL = rint(3, 4), ends = [];
    const qb = (L, u) => [(1 - u) * (1 - u) * L[0] + 2 * u * (1 - u) * L[2] + u * u * L[4], (1 - u) * (1 - u) * L[1] + 2 * u * (1 - u) * L[3] + u * u * L[5]];
    for (let i = 0; i < nL; i++) {
      const side = i % 2 ? 1 : -1, sp = (i < 2 ? rnd(0.6, 0.95) : rnd(0.25, 0.5)) * rx;
      const ex = cx + side * sp, ey = Math.max(yMin + 0.2, cy + (i < 2 ? rnd(-0.3, 0.1) : rnd(0.25, 0.6)) * ry);
      const y0 = tTop - (i < 2 ? rnd(0.35, 0.7) : rnd(0.05, 0.25));
      const x0 = A.xc(y0), L = [x0, y0, x0 + side * sp * rnd(0.3, 0.5), (y0 + ey) / 2 + rnd(0.05, 0.25), ex, ey, i < 2 ? 0.06 : 0.048];
      A.limbs.push(L); ends.push([ex, ey]);
      // a fork part way out, turning upward
      const u = rnd(0.45, 0.65), [fx, fy] = qb(L, u), gx = fx + side * rnd(0.1, 0.35), gy = fy + rnd(0.35, 0.6);
      A.limbs.push([fx, fy, (fx + gx) / 2 + side * 0.05, (fy + gy) / 2, gx, gy, 0.03]); ends.push([gx, gy]);
    }
    A.limbs.push([A.xc(tTop - 0.2), tTop - 0.2, A.xc(tTop) + rnd(-0.1, 0.1), cy, cx + rnd(-0.15, 0.15), cy + ry * 0.8, 0.045]);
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
      // the branch does not end in a cut: it runs on as a thin terminal shoot with a leaf spray (the animal
      // leaps into foliage), forking once
      const dx = b.dir * rnd(0.24, 0.34), dy = rnd(-0.02, 0.05), lv = [];
      spray(lv, dx, dy + 0.01, 0.15, 13, 0.6, undefined, 0.85);
      const fk = [dx * 0.45, dy * 0.45, dx * 0.45 + b.dir * 0.12, dy * 0.45 + rnd(0.1, 0.16)];
      spray(lv, fk[2], fk[3] + 0.01, 0.11, 8, 0.6, undefined, 0.8);
      A.bt.push({ b, tip: true, xa: b.tip, dx, dy, fk, w: 0.009, lv: lv.sort((p, q) => p[4] - q[4]) });
      // short bark marks along the limb (u, offset across, length)
      b.marks = Array.from({ length: Math.round(b.L * 9) }, () => [rnd(0.05, 0.9), rnd(-0.5, 0.3), rnd(0.03, 0.08)]);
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
  // a far tree in aerial perspective: the same architecture as a near tree (a leaning stem, limbs forking upward,
  // the crown as clumps of foliage at the limb ends), in units of the crown radius
  function farArt(f) {
    const n = rint(3, 5), limbs = [], clumps = [[0, 0.15, rnd(0.4, 0.5)], [rnd(-0.3, 0.3), 0.5, rnd(0.3, 0.4)]];
    const lean = rnd(-0.08, 0.08);
    for (let i = 0; i < n; i++) {
      const a = lerp(0.45, Math.PI - 0.45, (i + 0.5) / n) + rnd(-0.18, 0.18), len = rnd(0.8, 1.1), y0 = -rnd(0.45, 0.85);
      const ex = Math.cos(a) * len * 1.3, ey = y0 + Math.sin(a) * len;
      limbs.push([lean * (-y0), y0, ex * 0.45, y0 + (ey - y0) * 0.6, ex, ey]);
      // foliage in several small clumps round each limb end, so the crown edge is broken, not a cloud
      const m = rint(3, 4);
      for (let j = 0; j < m; j++) { const b = rnd(0, 2 * Math.PI), d = rnd(0.1, 0.36); clumps.push([ex + Math.cos(b) * d, ey + Math.sin(b) * d * 0.8 + 0.05, rnd(0.24, 0.36)]); }
      // a side twig with its own clump
      const fx = ex * 0.6, fy = y0 + (ey - y0) * 0.65; limbs.push([fx, fy, fx + Math.cos(a + 0.5) * 0.15, fy + 0.15, fx + Math.cos(a + 0.6) * 0.35, fy + 0.3]);
      clumps.push([fx + Math.cos(a + 0.6) * 0.35, fy + 0.32, rnd(0.22, 0.32)]);
    }
    f.art = { limbs, clumps, lean };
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
      // background: about 107 px per metre on an 800 px page, so the animal (head and body about 45 cm) shows its anatomy
      this.viewH = this.bg ? 7.5 : 4.3;
      this.fade = this.fade0 = this.bg ? 0.7 : 1;
      this.ms = 1;                         // drawn at true size, so the 1 m scale bar holds for the monkey too
      this.visible = true; this.paused = false;
      // interactive state: the pointer it watches, the fig it chases, the head turn and the pointing arm (drawn only)
      this.play = !!opt.interactive; this.ptr = null; this.fig = null; this.miss = null; this.hr = 0; this.pw = 0; this.eat = 0; this.watched = 0;
      this.reset(); this.resize();
      new ResizeObserver(() => { this.resize(); this.draw(); }).observe(canvas);
      new IntersectionObserver(es => { this.visible = es[0].isIntersecting; MonkeyLeap2.tick(); }).observe(canvas);
      all.push(this);
    }
    reset() {
      this.w = new World(); this.b = new Brain();
      this.ti = 0; this.n = 0; this.ctx = 'dry'; this.ctxLeft = rint(8, 12); this.rainA = 0;
      const t = this.w.trees[0];
      this.m = { x: t.x + 0.18, y: t.R.h + BH, ang: 0, om: 0, gp: 0, v: 0, S: STRIDE, gofs: GAIT_WALK, hw: 0, cr: 0, tail: Array.from({ length: 9 }, (_, i) => Math.PI - 0.3 - i * 0.08), headBob: 0 };
      // the walk ends with both palms 4 to 5 cm inside the tip (palms sit 0.14 to 0.17 m ahead of the body origin)
      this.path = [{ k: 'br', br: t.R, to: t.R.tip - t.R.dir * 0.22 }];
      this.restT = 1.4;
      this.on = t.R; this.phase = 'walk'; this.t = 0; this.J = null; this.annoA = 0;
      this.cam = this.m.x - 2; this.camY = this.bg ? -0.35 : this.m.y + 2.45 - this.viewH;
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
        const k = Math.floor(this.t / LOOKT);
        m.headBob = Math.sin((this.t % LOOKT) / LOOKT * Math.PI) * 0.04;
        if (k > J.looks - 1 && J.looks < J.maxLooks && !J.stop) {
          const r = this.b.look(J);
          J.mu = r.m; J.s = r.s; J.sd1 = r.sd; J.looks++;
          if (J.s < 0.09 || J.looks >= J.maxLooks) J.stop = true;
          this.readout('look');
        }
        this.annoA = Math.min(1, this.annoA + dt * 2);
        if (J.stop && this.t > J.looks * LOOKT + J.lookPad) {
          J.P = this.b.plan(J); this.readout('plan'); this.chartDraw(); this.phase = 'crouch'; this.t = 0;
          // a faster leap takes a slightly deeper, longer countermovement; every crouch differs a little
          J.crT = clamp(0.4 + 0.05 * (J.P.v - 3.5), 0.38, 0.6) * rnd(0.93, 1.07);
        }
      } else if (ph === 'crouch') {
        // a voluntary crouch (countermovement) in real time: the hind limbs fold and the CoM sinks CROUCH
        m.headBob = 0;
        m.cr = smooth(this.t / (J.crT - 0.1));
        this.stand(dt);
        if (this.on) m.y -= (CROUCH - 0.07) * m.cr;
        m.ang = lerp(m.ang, this.slopeAng() + 0.12, Math.min(1, dt * 6));
        if (this.t > J.crT) { this.prepPush(); this.phase = 'push'; this.t = 0; }
      } else if (ph === 'push') {
        // the CoM follows the path the push force gives it (integrated in prepPush); the toes stay on the bark
        const T = J.Tp, u = Math.min(1, this.t / T), pp = J.pp, f = u * (pp.length - 1), i0 = Math.min(pp.length - 2, Math.floor(f)), w = f - i0;
        const q = k => pp[i0][k] + (pp[i0 + 1][k] - pp[i0][k]) * w;
        const cx = J.sx + q(0), cy = J.sy + q(1);
        // trunk pitch: from the crouch to the take-off pitch, arriving with the spin the push gives
        const h01 = u * u * (3 - 2 * u), h11 = u * u * (u - 1);
        m.ang = J.ang0 + (J.angT - J.ang0) * h01 + T * J.om0 * h11;
        m.cr = 1 - u;
        for (let it = 0; it < 2; it++) this.place(cx, cy, bodySegs(this.pose()));
        // the branch carries the ground reaction force, in body weights
        J.grf = Math.hypot(q(2), q(3) + G) / G;
        this.on.load(J.toe[0][0], J.grf);
        // toe-off: the time past the end of the push is flown, so the body never pauses for a frame
        if (u >= 1) { const ov = this.t - T; this.launch(); if (ov > 1e-5) this.fly(ov * SLOW); }
      } else if (ph === 'flight') {
        this.fly(sdt);
      } else if (ph === 'fall') {
        if (!J.fallInit) {
          // the fall starts from the drawn body: find its CoM, and keep the spin it had (none off a slip)
          J.fallInit = true;
          const S = bodySegs(this.pose()), ca = Math.cos(m.ang), sa = Math.sin(m.ang), k = this.ms;
          J.fcx = J.fx + k * (S.cx * ca - S.cy * sa); J.fcy = J.fy + k * (S.cx * sa + S.cy * ca);
          if (this.lastPh !== 'flight' || J.H === undefined) J.H = -0.25 * inertia(S);   // off the fingertips: a slow tip forward
          m.trel = m.tail.map(a => wrap(a - m.ang)); J.segs = S;
        }
        J.ft2 += sdt;
        this.tailFly(sdt);
        const S1 = bodySegs(this.pose()), q = shapeMomentum(J.segs, S1, sdt);
        J.om = (J.H - q.Hs) / q.I; m.ang += J.om * sdt;
        for (let i = 0; i < m.tail.length; i++) m.tail[i] = m.ang + m.trel[i];
        const fcx = J.fcx + J.vx * J.ft2, fcy = J.fcy + J.vy * J.ft2 - G * J.ft2 * J.ft2 / 2;
        this.place(fcx, fcy, S1); J.segs = S1;
        J.trail.push([fcx, fcy]);
        const lo = J.next.low, inLow = (m.x - lo.t.x) * lo.dir > 0.05 && (m.x - lo.t.x) * lo.dir < lo.L;
        if (inLow && m.y <= lo.yAt(m.x) - 0.05 && m.y > lo.yAt(m.x) - 0.6 && !J.passedLow) {
          J.hand = [m.x + 0.05, lo.yAt(m.x + 0.05)]; this.hang(lo, 'swing', 0.8); J.caughtLow = true;
        } else if (m.y <= BH * 0.6) {
          m.y = BH * 0.6; this.phase = 'ground'; this.t = 0; m.vland = Math.abs(J.vy - G * J.ft2); m.gvx = J.vx;
        }
        if (inLow && m.y < lo.yAt(m.x) - 0.6) J.passedLow = true;
      } else if (ph === 'hang' || ph === 'slip') {
        // a pendulum about the hands, coupled to the bending branch; friction decides whether the hands hold
        const br = J.hold, H = J.HS;
        this.hangPhys(H, br, dt * CSLOW);
        // the trunk turns to hang below the hands only while the arms pull; it does not flip over in a slack moment
        m.x = H.bx; m.y = H.by;
        // the trunk has its own pitch dynamics: the shoulders act as a rotational spring and damper toward hanging
        // in line with the arms (about 2 Hz, damping ratio 0.6), always on, with a soft end stop at the shoulder range
        if (J.hwFor !== H) { J.hwFor = H; m.hw = clamp(m.om || 0, -6, 6); }
        const phS = H.phi > 0 ? 0.9 * Math.tanh(H.phi / 0.9) : 1.0 * Math.tanh(H.phi / 1.0), tgt = phS + Math.PI / 2, w0 = 4 * Math.PI, nH = 4, hH = dt / nH;
        for (let i = 0; i < nH; i++) { const e = wrap(m.ang - tgt); m.hw += (-w0 * w0 * e - 2 * 0.6 * w0 * m.hw) * hH; m.ang += m.hw * hH; }
        J.hand = [H.p, br.yAt(H.p)];
        if (H.off || (ph === 'slip' && H.age > (J.slipAt !== undefined ? J.slipAt + 0.25 : 1.2))) this.letGo();
        else if (ph === 'hang' && ((H.age > J.hangT && Math.abs(H.vt) < 0.5) || H.age > J.hangT + 1.5)) {
          this.phase = 'mantle'; this.t = 0; J.mx = m.x; J.my0 = m.y - br.yAt(m.x); J.mang = m.ang;
          J.mT = MANTLE * clamp((BH - J.my0) / (BH + HANG), 0.8, 1.25) * rnd(0.92, 1.08);   // a deeper hang takes longer to pull up from
        }
      } else if (ph === 'mantle') {
        // pull-up onto the branch: the body rises HANG + BH relative to the branch in MANTLE seconds
        const MT = J.mT || MANTLE, br = J.hold, xf = clamp(J.hand[0] - 0.05, Math.min(br.tip, br.t.x) + 0.1, Math.max(br.tip, br.t.x) - 0.45);
        const rel = t => { const e = smooth(t / MT); return lerp(J.my0, BH, e) + 0.12 * Math.sin(Math.PI * e); };
        const e = smooth(this.t / MT), q = 0.01, acc = (rel(this.t + q) - 2 * rel(this.t) + rel(Math.max(0, this.t - q))) / (q * q);
        m.x = lerp(J.mx, xf, e); m.y = br.yAt(m.x) + rel(this.t) + (this.bodyY(br, m.x) - BH - br.yAt(m.x)) * e;
        m.ang = lerp(J.mang, this.slopeAng(br), e);
        br.load(m.x, Math.max(0, 1 + acc / G));          // weight plus the force that accelerates the body up
        if (this.t >= MT) { this.on = br; this.settle(); }
      } else if (ph === 'land') {
        // on top of the branch: palms first, then the soles; limb struts, braking and friction against the bending branch
        const L = J.L, br = J.to;
        if (!L.done) {
          this.landSim(L, br, dt);
          if (L.feetMiss) { this.scramble(); return this.afterStep(dt, prevAng); }
          m.ang = L.ang; this.place(L.bx, L.by, bodySegs(this.pose()));
          // the drawn origin's own speed, carried into the walk-out so the body does not jerk at the hand-over
          L.ovx = (m.x - (L.prevX === undefined ? m.x : L.prevX)) / dt; L.ovy = (m.y - (L.prevY === undefined ? m.y : L.prevY)) / dt; L.prevX = m.x; L.prevY = m.y;
          if (L.t < 0.35) J.trail.push([L.bx, L.by]);
        } else if (L.run) {
          // walking out the remaining speed: deceleration 0.35 g (more if the trunk is near), stopping with the face
          // clear of the trunk. Stride length grows with speed so the stride frequency stays near 2 to 3 Hz; above
          // 1.5 m/s the first steps are a half-bound (hind pair, then fore pair), then the walk.
          if (L.ph === 0) { L.ph = 1; m.gofs = L.vx > 1.5 ? GAIT_BOUND : GAIT_WALK; m.gp = 0; }
          const xs = br.t.x - 0.58, lim = Math.max(xs, m.x - 0.02) + 0.07, a = Math.max(0.35 * G, L.vx * L.vx / (2 * Math.max(0.05, xs - m.x))), dx = (L.vx + ((L.ovx || 0) - L.vx) * Math.exp(-L.st / 0.08)) * dt;
          L.vx = Math.max(0, L.vx - a * dt); L.st += dt;
          const e = smooth(L.st / 0.25);
          const x1 = Math.min(m.x + dx * (0.15 + 0.85 * smooth((lim - m.x) / 0.08)), lim), ddx = x1 - m.x; m.x = x1; if (m.x >= lim - 0.002) L.vx = 0;
          m.S = Math.min(0.9, STRIDE * (1 + 0.6 * L.vx)); m.gp += ddx / m.S; m.v = L.vx;
          m.ang = lerp(L.ang, this.slopeAng(br), e); m.cr = lerp(L.cr, 0, e);
          m.y = lerp(L.y0 + (L.ovy || 0) * 0.08 * (1 - Math.exp(-L.st / 0.08)), this.bodyY(br, m.x), e); br.load(m.x, 1);
          if (L.vx < 0.05 && L.st > 0.25) { m.v = 0; m.S = STRIDE; m.gofs = GAIT_WALK; this.on = br; this.settle(); }
        } else {
          // at rest on the limbs: step the hands and feet into the standing stance, ease to standing height
          L.st += dt; const e = smooth(L.st / 0.3);
          m.ang = lerp(L.ang, this.slopeAng(br), e); m.cr = lerp(L.cr, 0, e);
          m.y = lerp(L.y0 + (L.ovy || 0) * 0.08 * (1 - Math.exp(-L.st / 0.08)), this.bodyY(br, m.x), e); br.load(m.x, 1);
          if (L.st >= 0.3) { this.on = br; this.settle(); }
        }
      } else if (ph === 'ground') {
        m.cr = Math.sin(Math.PI * smooth(this.t / 0.5)); m.ang = lerp(m.ang, 0, Math.min(1, dt * 8));
        // the horizontal speed of the fall is braked out over about 0.25 m, not stopped in one frame
        if (m.gvx) {
          const ab = Math.max(4, m.gvx * m.gvx / 0.5), nv = Math.sign(m.gvx) * Math.max(0, Math.abs(m.gvx) - ab * dt);
          m.x = Math.min(m.x + (m.gvx + nv) / 2 * dt, J ? J.next.x - 0.6 : m.x); m.gvx = nv;
        }
        // the legs take up the impact over about 0.1 s (a dip from the touchdown height), then it stands to the
        // height it walks at on the ground
        m.y = lerp(BH * 0.6, this.bodyY(null), smooth(this.t / 0.6)) - Math.min(0.06, 0.012 * (m.vland || 0)) * Math.sin(Math.PI * Math.min(1, this.t / 0.3));
        if (this.t > 0.6) { this.on = null; this.settle(); }
      } else if (ph === 'rest') {
        this.stand(dt);
        if (this.play && this.figNear()) this.startEat('rest');
        else if (this.t > (this.fig ? Math.min(this.restT, 0.5) : this.restT) && !this.holdRest()) this.nextPath();
      } else if (ph === 'eat') {
        // the fig goes to the mouth and is chewed (head bobs), then the walk or the pause carries on
        this.stand(dt);
        m.headBob = this.t > 0.5 ? Math.sin(this.t * 14) * 0.012 : 0;
        if (this.t > 0.45 && this.fig && this.fig.eaten === undefined) { this.fig.eaten = this.t; }
        if (this.t > 1.9) { this.fig = null; m.headBob = 0; this.phase = this.eatNext; this.t = this.eatNext === 'rest' ? this.restT : 0; this.note('Fig eaten. On to the next tree.'); }
      }
      this.afterStep(dt, prevAng);
    }
    // one step of flight: CoM on a true parabola; trunk pitch from conservation of angular momentum about the CoM
    // (the hands track the branch in world space, so the shape depends on where the body is: iterate)
    fly(sdt) {
      const J = this.J, m = this.m;
      const S0 = J.segs, ft = (J.ft += sdt), ang0 = m.ang;
      (J.hist = J.hist || []).push([ft, m.ang, J.om || 0]);
      while (J.hist.length > 1 && J.hist[1][0] <= ft - DELAY) J.hist.shift();
      J.angSeen = J.hist[0][1]; J.omSeen = J.hist[0][2];
      const cx = J.x0 + J.vx * ft, cy = J.y0 + J.vy * ft - G * ft * ft / 2;
      this.tailFly(sdt);
      let S1;
      for (let it = 0; it < 3; it++) {
        S1 = bodySegs(this.pose());
        const q = shapeMomentum(S0, S1, sdt);
        J.om = (J.H - q.Hs) / q.I; m.ang = ang0 + J.om * sdt;
        for (let i = 0; i < m.tail.length; i++) m.tail[i] = m.ang + m.trel[i];
        this.place(cx, cy, S1);
      }
      J.segs = S1;
      J.trail.push([cx, cy]);
      if (ft - J.lastGhost >= 0.1) { J.lastGhost = ft; J.ghosts.push({ x: m.x, y: m.y, pose: this.pose() }); }
      if (J.tc !== null && ft >= J.tc) this.contact();
      else if (J.tc === null && ft > 0.9) this.toFall();
    }
    afterStep(dt, prevAng) {
      const m = this.m, J = this.J, ph = this.phase;
      // body rotation rate drives the tail (it swings against the body, as in a leaping primate)
      m.om = lerp(m.om, wrap(m.ang - prevAng) / Math.max(dt, 1e-3), 0.3);
      this.tailStep(dt);
      const bdt = dt * this.bscale(ph);                    // branches run on the same clock as the body
      for (const t of this.trees) { t.L.step(bdt); t.R.step(bdt); t.low.step(bdt); }
      // camera
      const anchor = this.anchor();
      this.cam = lerp(this.cam, m.x - anchor / this.s, Math.min(1, dt * 1.2));
      {
        const act = J && ph !== 'walk' && ph !== 'rest' && ph !== 'eat';
        let yw = (act ? Math.max(J.y00 || m.y, J.to.h + BH) : m.y) + 2.45 - this.H / this.s;
        if (this.bg) yw = Math.max(-0.35, yw + 0.6);
        this.camY = lerp(this.camY, yw, Math.min(1, dt * 1.5));
      }
      while (this.trees.length < this.ti + 5) this.w.extend();
      while (this.ti > 2) { this.trees.shift(); this.ti--; }
      if (this.play) this.attend(dt);
    }
    anchor() {
      const r = this.avoid && this.avoid();
      if (r && this.W - r.r > 2.8 * this.s) return r.r + 0.45 * this.s;     // take off just clear of the text fade     // take off at the edge of the text, leap into the right margin
      return this.W * (this.bg ? 0.6 : 0.42);
    }
    stand(dt) {
      // standing or crouching: the support force is the weight plus what accelerates the body relative to the branch
      const m = this.m; if (!this.on) return;
      const off = -0.07 * (m.cr || 0);
      if (!this.st || this.st.ph !== this.phase) this.st = { o1: off, o2: off, ph: this.phase };
      const st = this.st;
      const a = dt > 0 ? clamp((off - 2 * st.o1 + st.o2) / (dt * dt), -0.5 * G, 0.5 * G) : 0;
      st.o2 = st.o1; st.o1 = off;
      m.y = this.bodyY(this.on, m.x) + off; this.on.load(m.x, 1 + a / G);
    }
    // the bark angle between the fore and hind holds, and the body height that puts both on the bark
    slopeAng(br) { br = br || this.on; if (!br) return 0; const x = this.m.x; return Math.atan2(br.yAt(x + 0.15) - br.yAt(x - 0.1), 0.25); }
    bodyY(br, x) { return br ? 0.5 * (br.yAt(x + 0.15) + br.yAt(x - 0.1)) + BH : BH * 0.6 + 0.05; }
    walk(dt) {
      const m = this.m, seg = this.path[0];
      if (!seg) { if (this.on) this.on.load(m.x, 1); if (this.play && this.figNear()) { this.startEat('walk'); return; } this.beginLook(); return; }   // the branch keeps carrying the body
      m.cr = 0; m.headBob = 0;
      const next = this.path[1];
      if (seg.k === 'br' || seg.k === 'ground') {
        const br = seg.k === 'br' ? seg.br : null;
        this.on = br;
        if (seg.dm === undefined) {
          // stepping off the trunk: pitch down over 0.5 s, the body moving out onto the branch
          seg.dm = m.ang > 0.6 ? { t: 0, T: 0.5, x0: m.x, y0: m.y, a0: m.ang, x1: m.x + 0.16 } : null;
          seg.h0 = seg.dm ? this.climbHolds() : null;
        }
        if (seg.dm) {
          const D = seg.dm; D.t += dt; const e = smooth(D.t / D.T);
          const xo = m.x; m.x = lerp(D.x0, D.x1, e);
          m.ang = lerp(D.a0, this.slopeAng(br), e); m.y = lerp(D.y0, this.bodyY(br, m.x), e);
          m.v = 0; m.gp += (m.x - xo) / STRIDE;
          if (br) br.load(m.x, 1);
          if (D.t >= D.T) { seg.dm = null; seg.h0 = null; }
          return;
        }
        // a fig at the near palm is taken at once; one ahead on this branch: the walk stops with the near palm at it
        if (this.play && this.figNear()) { m.v = 0; this.startEat('walk'); return; }
        if (this.play && br && this.fig && !this.fig.eaten && this.fig.br === br && seg.figTo === undefined) {
          const sx = this.fig.x - 0.17, dir = Math.sign(seg.to - m.x || 1);
          if ((sx - m.x) * dir > 0.01 && (seg.to - sx) * dir > 0) { seg.figTo = seg.to; seg.to = sx; }
        }
        // speed ramps up and brakes at about 0.2 g; the walk stops only where the path turns (the trunk) or ends
        const dist = (seg.to - m.x) * Math.sign(seg.to - m.x || 1), stops = !next || next.k === 'trunk' || seg.figTo !== undefined;
        const tgt = stops ? Math.min(VWALK, Math.sqrt(2 * AWALK * Math.max(0, dist))) : VWALK;
        m.v = clamp(tgt, m.v - 1.6 * AWALK * dt, m.v + AWALK * dt);
        const st = m.v * dt, dir = Math.sign(seg.to - m.x);
        const xo = m.x;
        if (dist <= st || (stops && dist < 0.004 && m.v < 0.05)) {
          m.x = seg.to; this.path.shift(); if (stops) m.v = 0;
          if (seg.figTo !== undefined) { this.path.unshift({ k: 'br', br, to: seg.figTo }); if (this.figNear()) { m.v = 0; this.startEat('walk'); return; } }
        }
        else m.x += dir * st;
        m.S = STRIDE; m.gofs = GAIT_WALK; m.gp += Math.abs(m.x - xo) / STRIDE;
        m.ang = lerp(m.ang, this.slopeAng(br), Math.min(1, dt * 10));
        m.y = this.bodyY(br, m.x);
        if (br) br.load(m.x, 1);
      } else if (seg.k === 'trunk') {
        if (seg.mt === undefined) { seg.h0 = this.gaitHolds(this.on, smooth(m.v / 0.3), 0); seg.mt = 0; seg.mT = 0.55; seg.x0 = m.x; seg.y0 = m.y; seg.a0 = m.ang; m.v = 0; }
        this.on = null;
        if (seg.mt < seg.mT) {
          // mounting: the forelimbs reach to the trunk and the body pitches up over 0.55 s while it closes in
          seg.mt += dt; const e = smooth(seg.mt / seg.mT);
          m.ang = lerp(seg.a0, Math.PI / 2, e); m.x = lerp(seg.x0, seg.x, e); m.y = seg.y0 + 0.12 * e;
          return;
        }
        const dist = Math.abs(seg.to - m.y), tgt = Math.min(VCLIMB, Math.sqrt(2 * 1.5 * dist));
        m.v = clamp(tgt, m.v - 2.4 * dt, m.v + 1.5 * dt);
        const st = m.v * dt, yo = m.y;
        m.ang = Math.PI / 2; m.x = seg.x;
        if (dist <= Math.max(st, 0.003)) { m.y = seg.to; this.path.shift(); m.v = 0; } else m.y += Math.sign(seg.to - m.y) * st;
        m.gp += (m.y - yo) / CSTRIDE;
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
        maxLooks: D > 2.2 || hidden ? 4 : 3, stop: false, xs: m.x, y00: m.y, trail: [], ghosts: [], ft: 0, lastGhost: -1, done: false,
        lookPad: rnd(0.08, 0.32), crT: 0.5
      };
      this.phase = 'look'; this.t = 0; this.annoA = 0;
      this.readout('start');
    }
    // put the drawn body so that its CoM (the segments S, drawn ms times life size) sits at (cx, cy)
    place(cx, cy, S) {
      const m = this.m, ca = Math.cos(m.ang), sa = Math.sin(m.ang), k = this.ms;
      m.x = cx - k * (S.cx * ca - S.cy * sa); m.y = cy - k * (S.cx * sa + S.cy * ca);
    }
    // at the bottom of the crouch: fix the take-off speed and angle, the push timing and force, and the
    // angular momentum the push will give
    prepPush() {
      const J = this.J, P = J.P, m = this.m, k = this.ms;
      // the commanded take-off velocity, with signal-dependent noise, after the energy the branch soaks up
      const vc = Math.min(VMAX, P.vCmd * P.give * (1 + SV * randn())), thc = P.th + STH * randn();
      const p = this.pose(), S = bodySegs(p), ca = Math.cos(m.ang), sa = Math.sin(m.ang);
      const W = (x, y) => [m.x + k * (x * ca - y * sa), m.y + k * (x * sa + y * ca)];
      [J.sx, J.sy] = W(S.cx, S.cy);
      // the toes stay where they are on the bark while the leg extends
      J.toe = p.Lg.map(([x, y]) => W(x + 0.092 * Math.cos(p.foot || 0), y + 0.092 * Math.sin(p.foot || 0)));
      J.toeOff = J.toe.map(t => t[1] - (this.on ? this.on.yAt(t[0]) : t[1]));
      J.Acr = p.A.map(a => a.slice());
      J.faw0 = m.ang + (p.foot || 0);
      // Integrate the push. The commanded net CoM acceleration is a half-sine along the take-off line, so on a
      // firm hold it gives exactly vc at thc. The load along the branch must be held by the soles: at most
      // mu (normal load + squeeze of the wrapped feet). Wet bark (mu 0.45, illustrative) can cap the
      // horizontal push of a flat, fast leap; the leap then leaves slower and steeper.
      // The support force, not the net force, is shaped: from body weight in the still crouch it falls to zero at
      // toe-off (a ballistic body leaves the branch when the branch stops pushing). Vertical Fy/m = G (1 - u) +
      // Ay sin(pi u), horizontal Fx/m = Ax sin(pi u); T is solved so that the CoM travels PUSHD.
      const cth = Math.cos(thc), sth = Math.sin(thc), vxC = vc * cth, vyC = vc * sth, n = 48;
      let T = 2 * PUSHD / vc;
      for (let it = 0; it < 30; it++) T *= PUSHD / Math.hypot(vxC * T / 2, vyC * T / 2 + G * T * T / 12);
      const Ax = Math.PI * vxC / (2 * T), Ay = Math.PI * (vyC + G * T / 2) / (2 * T), h = T / n;
      const mu = J.ctx === 'wet' ? MU_PUSH_WET : MU_DRY, q = 2 * GRIP * G * FOOTWRAP;
      let vx = 0, vy = 0, x = 0, y = 0, gpk = 0, cap = 0;
      const pp = [[0, 0, 0, 0]];
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, sn = Math.sin(Math.PI * u), ay = -G * u + Ay * sn, lim = mu * (ay + G + q);
        let ax = Ax * sn; if (ax > lim) { ax = lim; cap++; }
        x += (vx + ax * h / 2) * h; y += (vy + ay * h / 2) * h; vx += ax * h; vy += ay * h;
        pp.push([x, y, ax, ay]); gpk = Math.max(gpk, Math.hypot(ax, ay + G) / G);
      }
      const v = Math.hypot(vx, vy), th = Math.atan2(vy, vx);
      J.pp = pp; J.vT = v; J.thT = th; J.Tp = T; J.grfPk = gpk; J.capLoss = cap ? 1 - vx / (vc * cth) : 0;
      J.x0 = J.sx + x; J.y0 = J.sy + y; J.vx = vx; J.vy = vy;
      J.ang0 = m.ang; J.angT = 0.7 * th;
      // The push must give the angular momentum H that turns the trunk from its take-off pitch to ARRIVE
      // by the touchdown, given how the limbs and tail will move. With the shape sequence known, the trunk rate
      // is (H - Hs(t)) / I(t), so H = (ARRIVE - angT + sum(Hs/I dt)) / sum(dt/I).
      const dd = vy * vy - 2 * G * (J.to.h + YT - J.y0), tc = dd >= 0 ? (vy + Math.sqrt(dd)) / G : 0.6;
      const keep = { ph: this.phase, ang: m.ang, tail: m.tail.slice(), trel: m.trel };
      this.phase = 'flight'; J.pre = true; J.ft = 0; J.tcP = tc; m.ang = J.angT;
      m.trel = m.tail.map(a => wrap(a - keep.ang));
      const N = 24, hN = tc / N;
      let S0 = bodySegs(this.pose()), a1 = 0, a2 = 0;
      const seq = [];
      for (let i = 1; i <= N; i++) {
        J.ft = i * hN; this.tailFly(hN, true);
        for (let j = 0; j < m.tail.length; j++) m.tail[j] = m.ang + m.trel[j];
        const S1 = bodySegs(this.pose()), qq = shapeMomentum(S0, S1, hN);
        a1 += hN / qq.I; a2 += qq.Hs / qq.I * hN; S0 = S1; seq.push(qq);
      }
      this.phase = keep.ph; m.ang = keep.ang; m.tail = keep.tail; m.trel = keep.trel; J.pre = false; J.ft = 0;
      J.Hdes = (ARRIVE - J.angT + a2) / a1;
      // the planned pitch over the flight, which the tail later steers the trunk back towards
      J.plan = { h: hN, ang: [J.angT], om: [] };
      for (const qq of seq) { const w = (J.Hdes - qq.Hs) / qq.I; J.plan.om.push(w); J.plan.ang.push(J.plan.ang[J.plan.ang.length - 1] + w * hN); }
      // motor noise: the force line misses its mark by about SIGE, and the momentum it gives scales with the impulse
      J.H = J.Hdes + randn() * SIGE * BODY_M * v;
      J.om0 = J.plan.om[0] + (J.H - J.Hdes) / inertia(bodySegs(this.pose()));   // the push ends with the rate the flight starts with
    }
    // where the CoM, shoulder and hand are t seconds after take-off (pitch taken as the planned ARRIVE)
    ballistic(J, t) { return [J.x0 + J.vx * t, J.y0 + J.vy * t - G * t * t / 2, J.vy - G * t]; }
    // Decide contact from geometry along the flight. After DELAY a noisy look at where the body will meet
    // the touch height sets how far ahead of the shoulder the palms reach (aiming 8 cm inside the tip).
    // Top landing: a palm comes down onto the branch top with at least half the palm (3 cm) on the wood.
    // Otherwise the hands reach for the branch as the body passes the tip: a full grip if the shoulder gets
    // within arm's length of a point 6 cm inside the tip, a fingertip hold if only the tip is reached, else a miss.
    sweep(J) {
      const br = J.to, tip = J.tip, ca = Math.cos(ARRIVE), sa = Math.sin(ARRIVE);
      const sox = SHO[0] * ca - SHO[1] * sa, soy = SHO[0] * sa + SHO[1] * ca;
      const yg = br.h + YT, d = J.vy ** 2 - 2 * G * (yg - J.y0);
      J.xc = d >= 0 ? J.x0 + J.vx * (J.vy + Math.sqrt(d)) / G : null;
      const seen = (J.xc !== null ? J.xc : tip - 0.3) + randn() * 0.05;
      const rho = clamp(tip + 0.08 - (seen + sox), 0.1, 0.22), drop = Math.sqrt(ARM * ARM - rho * rho);
      J.rho = rho; J.reach = sox + rho;
      const yAt = x => br.yAt(clamp(x, tip, br.t.x));
      let top = true, wasAbove = false, eb = -1, tb = 0;
      for (let t = 0.02; t < 1.6; t += 0.002) {
        const [cx, cy, vy] = this.ballistic(J, t), shx = cx + sox, shy = cy + soy, hx = shx + rho, hy = shy - drop;
        if (hx > br.t.x - 0.1 || cx > br.t.x - 0.15) return { k: 'cling', t };
        const above = hy > yAt(hx) + 0.01;
        if (top) {
          if (!above && wasAbove && vy < 0) { if (hx - tip >= 0.03) return { k: 'top', t, hx }; top = false; }
          else if (!above && hx >= tip + 0.03) top = false;      // the hand meets the branch from below or beside
          wasAbove = above;
        }
        if (!top) {
          const yb = yAt(tip + 0.06), dy = shy - yb;
          if (Math.abs(dy) < ARM) {
            const e = shx + Math.sqrt(ARM * ARM - dy * dy) - tip;
            if (e >= 0.06) return { k: 'grab', t, hx: tip + clamp(e, 0.06, 0.12) };
            if (e > eb) { eb = e; tb = t; }
          }
          if (dy < -ARM || cy < br.h - 1.2) return eb >= 0 ? { k: 'tips', t: tb, hx: tip + Math.max(0.01, eb) } : { k: 'miss', t };
        }
      }
      return eb >= 0 ? { k: 'tips', t: tb, hx: tip + Math.max(0.01, eb) } : { k: 'miss', t: 1.6 };
    }
    launch() {
      const J = this.J, m = this.m;
      J.th = J.thT; J.v = J.vT;
      const c = this.sweep(J);
      J.tc = c.t; J.cont = c;
      J.out = { top: 'land', grab: 'grab', tips: 'swing', miss: 'fall', cling: 'cling' }[c.k];
      J.ok = J.out !== 'fall';
      // the limbs leave the bark in the shape the push ended in; the flight pose takes over from there
      const p = this.pose();
      J.A0 = p.A.map(a => a.slice()); J.Lg0 = p.Lg.map(a => a.slice()); J.foot0 = p.foot;
      m.trel = m.tail.map(a => wrap(a - m.ang));
      this.on.release();              // the take-off branch springs back from the bend it holds
      this.on = null;
      this.phase = 'flight'; this.t = 0; m.cr = 0; J.ft = 0;
      J.segs = bodySegs(this.pose());
      J.angArr = ARRIVE;
    }
    contact() {
      const J = this.J, m = this.m, br = J.to, c = J.cont, t = J.tc;
      const [cx, cy, vy] = this.ballistic(J, t);
      if (c.k === 'top') {
        const pf = this.pose(); J.Afl = { A: pf.A, Lg: pf.Lg, foot: pf.foot };
        J.hand = [c.hx, br.yAt(c.hx)];
        J.L = this.landState(cx, cy, J.vx, vy, m.ang, J.om || 0, c.hx);
        // run the landing ahead on a copy (the branch state is restored): do the feet find the branch, does anything slide?
        const pr = this.predictLand(br, J.L);
        if (pr.feetMiss) {
          J.damp = pr.e >= 0.06 ? 2.4 : 0.8;
          const H = this.catchState(br, pr.hx, pr.bx, pr.by, pr.vx, pr.vy, pr.e >= 0.06 ? 'grab' : 'slip');
          J.out = this.predictCatchFrom(br, H, pr) !== null ? 'slip' : 'scramble';
        } else if (pr.slide > 0.03) J.out = 'skid';
        J.ok = J.out !== 'slip';
        J.Fpk = pr.Fpk;
        this.finish();
        this.phase = 'land'; this.t = 0;
        // the contact came part way through the last flight step: the landing runs on from that instant
        const ov = J.ft - J.tc;
        if (ov > 1e-5) { this.landSim(J.L, br, ov); m.ang = J.L.ang; this.place(J.L.bx, J.L.by, bodySegs(this.pose())); }
        J.L.prevX = m.x; J.L.prevY = m.y;
      } else if (c.k === 'grab' || c.k === 'tips') {
        J.hand = [c.hx, br.yAt(c.hx)];
        const kind = c.k === 'grab' ? 'grab' : 'slip';
        const H = this.catchState(br, c.hx, cx, cy, J.vx, vy, kind);
        J.damp = kind === 'grab' ? 2.4 : 0.8;
        H.damp = J.damp;
        const off = this.predictCatch(br, H);
        if (off !== null) { J.out = 'slip'; J.slipAt = off; }
        J.ok = J.out !== 'slip';
        this.finish();
        J.hold = br; J.HS = H; J.hangT = kind === 'grab' ? 0.5 : 1.2; J.hangKind = kind;
        this.phase = J.out === 'slip' ? 'slip' : 'hang'; this.t = 0;
        const ov = J.ft - J.tc;
        if (ov > 1e-5) { this.hangPhys(H, br, ov); m.x = H.bx; m.y = H.by; }
      } else if (c.k === 'cling') { J.hand = [br.t.x - 0.14, br.h + 0.1]; this.finish(); this.hang(br, 'cling', 3.0); }
      else this.toFall();
    }
    // the landing state at palm touchdown
    landState(bx, by, vx, vy, ang, om, hx) {
      const S = bodySegs(this.pose());
      const ca = Math.cos(ang), sa = Math.sin(ang), jx = bx + SHO[0] * ca - SHO[1] * sa, jy = by + SHO[0] * sa + SHO[1] * ca;
      const l0 = Math.hypot(jx - hx, jy - this.J.to.yAt(hx));
      return { bx, by, vx, vy, ang, om, I: inertia(S), t: 0, fore: { x: hx, on: true, l0, t0: 0 }, hind: { x: 0, on: false, l0: 0, t0: 0 },
        slide: 0, steps: 0, Fpk: 0, done: false, feetMiss: false, still: 0, cr: 0 };
    }
    // One landing step (2 ms substeps). The body is a rigid body (mass, pitch inertia) on its limbs. The limbs act
    // as a stance controller (a virtual-model controller, as used for legged robots): a normal force on the CoM
    // (see below), braking
    // in proportion to the forward speed, and a levelling torque on the trunk. These are shared between the fore
    // and hind holds by statics; a hold can only push (no pull into the bark), and its load along the bark is
    // capped by friction on its normal load plus the squeeze of the wrapped digits. Beyond the cap the hold
    // slides. If the holds cannot give the levelling torque, the animal brakes less rather than pitch over.
    // Once the impact is taken and the CoM has passed over the hands, the remaining speed is walked out.
    landSim(L, br, dt) {
      const n = Math.max(1, Math.ceil(dt / 0.002)), h = dt / n, tip = this.J.tip, xmax = br.t.x - 0.1;
      const mu = this.J.ctx === 'wet' ? MU_WET : MU_DRY, Q2 = 2 * GRIP * WGT * 0.5 * Math.PI;   // squeeze of a pair of hands or feet, each wrapped a quarter turn (N)
      const K = KFORE + KHIND;
      for (let s = 0; s < n && !L.done && !L.feetMiss; s++) {
        L.t += h;
        const ca = Math.cos(L.ang), sa = Math.sin(L.ang), F = L.fore, Hd = L.hind;
        const hipx = L.bx + HIP[0] * ca - HIP[1] * sa, hipy = L.by + HIP[0] * sa + HIP[1] * ca;
        const shx = L.bx + SHO[0] * ca - SHO[1] * sa;
        if (!Hd.on) {
          // the hind limbs reach down and a little forward; the soles touch when the hip is a leg length above the bark
          const fx = hipx + 0.05, fy = br.yAt(clamp(fx, tip, br.t.x));
          if (L.t > 0.01 && hipy - fy <= LEG && fx >= tip + 0.02) { Hd.on = true; Hd.x = fx; Hd.t0 = L.t; Hd.sw = 0; }
          else if (fx < tip + 0.02 && hipy - br.yAt(tip) < 0.12) { L.feetMiss = true; break; }
        }
        const act = [F, Hd].filter(c => c.on && !(c.sw > 0));
        const P = act.map(c => [c.x, br.yAt(c.x), -br.psiAt(br.uAt(c.x)) * br.v]);
        const yh = P.reduce((a, q) => a + q[1], 0) / Math.max(1, P.length), vh = P.reduce((a, q) => a + q[2], 0) / Math.max(1, P.length);
        const hc = L.by - yh, hcd = L.vy - vh;
        // Normal force. While the body is still dropping fast, the limbs set the force that stops it within the
        // stroke left before they are fully flexed (constant deceleration: the ideal shock absorber, which keeps the
        // peak force lowest); otherwise a spring and damper hold the standing height. Muscle force cannot jump, so
        // the force follows its target with a 12 ms rise time.
        const Kn = Hd.on ? K : KFORE, Cn = 2 * 1.0 * Math.sqrt(Kn * MASS);   // critically damped hold: it cannot throw the body off the branch
        const stroke = Math.max(0.03, hc - HMIN), aStop = hcd < 0 ? hcd * hcd / (2 * stroke) : 0;
        const stop = hcd < -0.3;
        L.hs = stop || L.hs === undefined ? hc : L.hs + (BH - L.hs) * Math.min(1, h / 0.15);    // the held height returns to standing gently
        const Fhold = WGT * (Hd.on ? 1 : SHARE) + Kn * (L.hs - hc) - Cn * hcd;
        // one force law during impact (constant deceleration over the stroke left), then the hold; a rising body is never pushed up harder than its share of weight
        const Ftgt = act.length ? (stop ? MASS * (G + aStop) : (hcd > 0 ? Math.min(Fhold, WGT * (Hd.on ? 1 : SHARE)) : Fhold)) : 0;
        L.Fy = (L.Fy || 0) + (Ftgt - (L.Fy || 0)) * Math.min(1, h / 0.012);
        let Fy = Math.max(0, L.Fy);
        let Fx = -CBRAKE * act.length * L.vx;
        const w = 2 * Math.PI * 2.5, tauD = -L.I * (w * w * L.ang + 1.6 * w * L.om);
        let f = [];
        if (act.length === 2) {
          // The braking force acts at the holds, hc below the CoM, and pitches the trunk forward. With both holds
          // pushing (ff, fh >= 0) the vertical forces give a moment between Fy amin and Fy amax, so the braking is
          // limited to the range that still lets the trunk be levelled; it never turns into a forward push.
          const af = P[0][0] - L.bx, ahh = P[1][0] - L.bx, amin = Math.min(af, ahh), amax = Math.max(af, ahh);
          const lo = (tauD - Fy * amax) / Math.max(0.05, hc), hi = (tauD - Fy * amin) / Math.max(0.05, hc);
          Fx = Fx >= 0 ? clamp(clamp(Fx, lo, hi), 0, Fx) : clamp(clamp(Fx, lo, hi), Fx, 0);   // only ever less braking, never a push
          const tq = clamp(tauD - hc * Fx, Fy * amin, Fy * amax), fh = Math.abs(ahh - af) > 1e-3 ? (tq - Fy * af) / (ahh - af) : Fy / 2;
          f = [Fy - fh, fh];
        } else if (act.length === 1) {
          // one limb pair alone (the hands before the feet are down): its force runs along the limb, from the hold
          // through the shoulder or hip, so its horizontal part brakes and its moment about the CoM is small
          const c = act[0], jx = c === F ? shx : hipx, jy = c === F ? L.by + SHO[0] * sa + SHO[1] * ca : hipy;
          const dy = Math.max(0.05, jy - P[0][1]);
          f = [Fy]; Fx = Fy * (jx - P[0][0]) / dy;
        }
        // friction plus grip: share the braking by capacity; beyond it the holds slide toward the trunk
        let Fxa = 0, tau = 0, Fd = 0, xd = 0;
        const caps = f.map(q => mu * (q + Q2)), capT = caps.reduce((a, b) => a + b, 0);
        for (let k = 0; k < act.length; k++) {
          const c = act[k];
          let fx = capT > 0 ? Fx * caps[k] / capT : 0;
          if (Math.abs(Fx) > capT) {
            fx = Math.sign(Fx) * 0.8 * caps[k];
            const vs = Math.max(0, L.vx) * (1 - capT / Math.abs(Fx));        // the hold is dragged along by the share of the load it cannot hold
            c.x = Math.min(xmax, c.x + vs * h); L.slide += vs * h;
          }
          const ax = P[k][0] - L.bx, ay = P[k][1] - L.by;
          Fxa += fx; tau += ax * f[k] - ay * fx; Fd += f[k]; xd += f[k] * P[k][0];
        }
        if (act.length === 1) {
          // moment of a force along the limb: its line passes through the joint
          const c = act[0], jx = (c === F ? shx : hipx) - L.bx, jy = (c === F ? SHO[0] * sa + SHO[1] * ca : HIP[0] * sa + HIP[1] * ca);
          tau = jx * f[0] - jy * Fxa;
        }
        L.vx += Fxa / MASS * h; L.vy += (Fd / MASS - G) * h; L.om += tau / L.I * h;
        L.bx += L.vx * h; L.by += L.vy * h; L.ang += L.om * h;
        if (Fd > 0) br.adv(xd / Fd, Fd, h); else br.adv(F.x, 0, h);
        L.Fpk = Math.max(L.Fpk, Fd / WGT); L.Fd = Fd;
        // once the impact is taken and the CoM has passed over the hands, the rest of the speed is run out in walking steps
        if (Hd.on && L.t > 0.08 && L.bx > F.x - 0.02 && (Math.abs(hcd) < 0.5 || L.t > 0.2)) { L.done = true; L.run = true; L.st = 0; L.y0 = this.m.y; L.cr = clamp((BH - hc) / 0.07, 0, 1.4); L.ph = 0; break; }
        // standing still on all fours: hand over to the standing posture
        if (Hd.on && L.t > 0.25 && Math.abs(L.vx) < 0.12 && Math.abs(hcd) < 0.12 && Math.abs(L.om) < 0.5 && !(F.sw > 0) && !(Hd.sw > 0)) L.still += h; else L.still = 0;
        if (L.still > 0.06 || L.t > 1.0 || Math.abs(L.ang) > 0.9) {
          L.done = true; L.st = 0; L.y0 = this.m.y; L.cr = clamp((BH - hc) / 0.07, 0, 1.4);
        }
      }
    }
    // the landing run ahead on a copy; returns where it ends (or the state when the feet miss)
    predictLand(br, L0) {
      const sv = [br.d, br.v, br.a, br.W, br.F, br.u, br.rm, br.held], L = JSON.parse(JSON.stringify(L0)), m = this.m, my = m.y;
      for (let i = 0; i < 200 && !L.done && !L.feetMiss; i++) { this.landSim(L, br, 1 / 120); br.held = false; }
      const ca = Math.cos(L.ang), sa = Math.sin(L.ang);
      const out = { feetMiss: L.feetMiss, slide: L.slide, Fpk: L.Fpk, hx: L.fore.x, e: L.fore.x - this.J.tip,
        bx: L.bx, by: L.by, vx: L.vx, vy: L.vy, br: [br.d, br.v, br.a] };
      void ca; void sa;
      [br.d, br.v, br.a, br.W, br.F, br.u, br.rm, br.held] = sv; m.y = my;
      return out;
    }
    // predict a catch that starts from a predicted state (the branch starts as the prediction left it)
    predictCatchFrom(br, H, pr) {
      const sv = [br.d, br.v, br.a, br.W, br.F, br.u, br.rm, br.held];
      [br.d, br.v, br.a] = pr.br;
      const off = this.predictCatch(br, H);
      [br.d, br.v, br.a, br.W, br.F, br.u, br.rm, br.held] = sv;
      return off;
    }
    // the hind feet missed the branch: the body drops below the hands and hangs from them
    scramble() {
      const J = this.J, L = J.L, br = J.to, e = L.fore.x - J.tip;
      J.hand = [L.fore.x, br.yAt(L.fore.x)];
      const kind = e >= 0.06 ? 'grab' : 'slip';
      J.damp = kind === 'grab' ? 2.4 : 0.8;
      J.HS = this.catchState(br, L.fore.x, L.bx, L.by, L.vx, L.vy, kind);
      J.hold = br; J.hangT = 0.6; J.hangKind = kind;
      this.m.x = L.bx; this.m.y = L.by;
      this.phase = J.out === 'slip' ? 'slip' : 'hang'; this.t = 0;
    }
    toFall() {
      const J = this.J, m = this.m, ft = J.ft;
      J.fx = m.x; J.fy = m.y; J.vy = J.vy - G * ft; J.ft2 = 0;
      if (!J.done) this.finish();
      this.phase = 'fall'; this.t = 0;
    }
    hang(br, kind, damp) {
      const J = this.J, m = this.m;
      J.hold = br; J.damp = damp; J.hangKind = kind;
      const vy = J.vy - G * (J.ft2 !== undefined ? J.ft2 : J.tc || 0);
      J.HS = this.catchState(br, J.hand[0], m.x, m.y, J.vx, vy, kind);
      J.hangT = kind === 'grab' ? 0.5 : 1.2;
      this.phase = J.out === 'slip' && br === J.to ? 'slip' : 'hang'; this.t = 0;
    }
    settle() {
      this.phase = 'rest'; this.t = 0; this.m.cr = 0; this.m.v = 0; this.m.gvx = 0;
      this.restT = clamp(1.3 * Math.exp(0.35 * randn()), 0.8, 2.5);     // each pause differs
    }
    bscale() { return 1; }
    catchState(br, hx, bx, by, vx, vy, kind) {
      const J = this.J, hy = br.yAt(hx);
      // hands and how far the fingers wrap round the branch (rad): two full grips, one, or fingertips only
      const g = { grab: [2, 1.5 * Math.PI], swing: [1, 1.5 * Math.PI], slip: [1, 0.5 * Math.PI], cling: [8, 2 * Math.PI] }[kind] || [1, 1.5 * Math.PI];
      return {
        p: hx, pv: 0, bx, by, bvx: vx, bvy: vy, age: 0, off: false, sliding: false, T: 0, Tmax: 0,
        phi: Math.atan2(bx - hx, -(by - hy)), l: Math.hypot(bx - hx, by - hy), vt: 0,
        Lr0: clamp(Math.hypot(bx - hx, by - hy), 0.16, HANG - 0.18),   // the elbows are bent as the hands close
        mu: J.ctx === 'wet' ? MU_WET : MU_DRY, nh: g[0], wrap: g[1], damp: J.damp
      };
    }
    hangPhys(H, br, hh) {
      const n = Math.max(1, Math.ceil(hh / 0.002)), h = hh / n, dir = br.dir, Lf = HANG - WGT / KARM, CA = 2 * ZARM * Math.sqrt(KARM * MASS);
      for (let i = 0; i < n; i++) {
        const ps = br.psiAt(br.uAt(H.p)), s = br.slopeAt(H.p), hy = br.yAt(H.p), vh = -ps * br.v;
        const dx = H.bx - H.p, dy = H.by - hy, l = Math.hypot(dx, dy) || 1e-6, ex = dx / l, ey = dy / l;
        const rvx = H.bvx - H.pv, rvy = H.bvy - vh, lv = rvx * ex + rvy * ey, vt = -rvx * ey + rvy * ex;
        const Lr = Lf + (H.Lr0 - Lf) * Math.exp(-H.age / 0.25);
        const T = Math.max(0, KARM * (l - Lr) + CA * lv);                       // pull along the arms
        const damp = H.damp + BRACE * Math.exp(-H.age / BRACE_T), Fd = -MASS * damp * vt * (T > 0 ? 1 : 0);   // shoulders brake the swing
        // forces on the body: the arms' pull toward the hands, the shoulders' braking across them, gravity
        const fbx = -T * ex - Fd * ey, fby = -T * ey + Fd * ex;
        H.bvx += fbx / MASS * h; H.bvy += (fby / MASS - G) * h; H.bx += H.bvx * h; H.by += H.bvy * h;
        // the same force on the hands, resolved along the branch (positive toward the tip) and into it
        const fx = -fbx, fy = -fby, nr = Math.hypot(1, s), Fax = dir * (fx + fy * s) / nr, Nn = (s * fx - fy) / nr;
        // the fingers hold the pull like a rope wrapped round a post (capstan): at most flexor force times e^(mu wrap)
        if (T > H.nh * GRIP * WGT * Math.exp(H.mu * H.wrap)) H.off = true;
        // along the branch the hands hold by friction from the pull into the branch plus their squeeze
        const cap = H.mu * (Math.max(0, Nn) + H.nh * GRIP * WGT);
        let pvT = 0;
        if (Math.abs(Fax) > (H.sliding ? 0.8 * cap : cap)) { H.sliding = true; pvT = dir * Math.sign(Fax) * (Math.abs(Fax) - 0.8 * cap) / (SLIDE * MASS); }
        else H.sliding = false;
        H.pv += (pvT - H.pv) * Math.min(1, h * 40);
        H.p += H.pv * h;
        const r = (H.p - br.t.x) * dir;
        if (r < 0.1) { H.p = br.t.x + dir * 0.1; H.pv = 0; }
        if (r > br.L - 0.005) H.off = true;
        H.age += h; H.T = T; H.Tmax = Math.max(H.Tmax, T); H.phi = Math.atan2(dx, -dy); H.l = l; H.vt = vt;
        br.adv(H.p, Math.max(0, -fy), h);                                       // the branch feels the downward part
      }
    }
    predictCatch(br, H) {
      const sv = [br.d, br.v, br.a, br.W, br.F, br.u, br.rm, br.held], Hc = Object.assign({}, H), h = 1 / 120;
      let off = null;
      for (let i = 0; i < 150 && off === null; i++) { this.hangPhys(Hc, br, h); if (Hc.off) off = Hc.age; }
      [br.d, br.v, br.a, br.W, br.F, br.u, br.rm, br.held] = sv;
      return off;
    }
    letGo() {
      // the hands slide off the end: the body falls with the velocity it had on the pendulum
      const J = this.J, m = this.m, H = J.HS, br = J.hold;
      J.vx = H.bvx; J.vy = H.bvy;
      J.fx = m.x; J.fy = m.y; J.ft2 = 0;
      if (br === J.next.low) J.passedLow = true;
      if (!J.done) this.finish();
      this.phase = 'fall'; this.t = 0;
    }
    finish() {
      if (this.J.done) return;
      this.J.done = true; this.b.learn(this.J); this.readout('land'); this.drawSpark();
    }
    nextPath() {
      const nx = this.trees[this.ti + 1], m = this.m;
      this.ti++;
      // stop with the face clear of the trunk, pitch up onto it, climb to the next branch, step off and walk out
      const xL = nx.x - 0.17, xR = nx.x + 0.17, yr = nx.R.yAt(xL + 0.16) + BH, p = [];
      if (this.on) p.push({ k: 'br', br: this.on, to: Math.min(m.x + 0.02, xL - 0.3) < m.x ? m.x : xL - 0.3 }); else p.push({ k: 'ground', to: Math.min(xL - 0.3, Math.max(m.x, xL - 0.6)) });
      p.push({ k: 'trunk', x: xL, to: yr }, { k: 'br', br: nx.R, to: xR }, { k: 'br', br: nx.R, to: nx.R.tip - nx.R.dir * 0.22 });
      void m;
      this.path = p; this.phase = 'walk'; this.t = 0;
    }
    /* ----- pose ----- */
    // In the air the tail is driven at its base, in the trunk frame, and the rest of it follows with a lag.
    // A tail swing changes no angular momentum, so it turns the trunk the other way: after the feedback
    // delay the base is swung by TAILK times the predicted pitch error at the catch.
    tailFly(h, pre) {
      const m = this.m, J = this.J, n = m.trel.length;
      let base = Math.PI - 0.45;           // raised at the root in the air
      if (!pre && this.phase === 'flight' && J.plan && J.ft > DELAY) {
        // pitch error against the plan, seen DELAY late, with the rate error projected a little ahead
        const P = J.plan, k = clamp(Math.floor((J.ft - DELAY) / P.h), 0, P.om.length - 1);
        const e = (J.angSeen - P.ang[k]) + (J.omSeen - P.om[k]) * 0.15;
        base += clamp(TAILK * e, -1.1, 1.1);
      }
      if (this.phase === 'fall') base = Math.PI + 0.6 + 0.4 * Math.sin(J.ft2 * 7);   // flailing for balance
      const kr = Math.min(1, h * 14);
      m.trel[0] += wrap(base - m.trel[0]) * kr;
      for (let i = 1; i < n; i++) m.trel[i] += wrap(m.trel[i - 1] + (this.phase === 'fall' ? -0.12 : 0.13) - m.trel[i]) * Math.min(1, kr * (1 - i * 0.05));   // curving down toward the tip
    }
    tailStep(dt) {
      const m = this.m, ph = this.phase, n = m.tail.length;
      this.lastPh = ph;
      if (this.J && ph !== 'fall' && ph !== 'walk' && ph !== 'rest' && ph !== 'eat') this.J.fp0 = this.pose();   // a fall swings in from here
      if (ph === 'flight' || ph === 'fall') return;          // driven by tailFly inside the ballistic phases
      let base, curl, k;
      if (ph === 'hang' || ph === 'slip') { base = -Math.PI / 2 - 0.2; curl = 0.05; k = 6; }
      else if (ph === 'push') { base = m.ang + Math.PI + 0.45; curl = -0.1; k = 10; }
      else if (this.path[0] && this.path[0].k === 'trunk' && ph === 'walk') { base = -Math.PI / 2; curl = 0.04; k = 6; }
      else { base = m.ang + Math.PI + 0.25; curl = 0.085 + 0.02 * Math.sin((m.gp || 0) * Math.PI); k = 7; }   // a relaxed tail: level at the root, hanging in a long curve
      let prev = base;
      for (let i = 0; i < n; i++) {
        const tgt = i === 0 ? base : prev + curl;
        m.tail[i] += wrap(tgt - m.tail[i]) * Math.min(1, dt * k * (1 - i * 0.06));
        prev = m.tail[i];
      }
    }
    // a hold at body-frame x on the support under it (bark, or the ground), lifted by lift; returned in the body frame
    holdB(br, bx, lift) {
      const m = this.m, ca = Math.cos(m.ang), sa = Math.sin(m.ang), k = this.ms;
      const xw = m.x + k * bx * ca, yw = (br ? br.yAt(xw) : 0) + (lift || 0);
      const dx = (xw - m.x) / k, dy = (yw - m.y) / k;
      return [dx * ca + dy * sa, -dx * sa + dy * ca];
    }
    // the four holds of the gait on a support: a stance hold stays where it was put down in the world
    gaitHolds(br, amp, crHind) {
      const m = this.m, ca = Math.cos(m.ang), sa = Math.sin(m.ang), k = this.ms, g = gaitRel(m.gp || 0, amp, m.S || STRIDE, m.gofs || GAIT_WALK, 0.026);
      return g.map(([dx, lift], i) => {
        const xw = m.x + k * (NEU[i] - (i > 1 ? crHind || 0 : 0)) * ca + k * dx, yw = (br ? br.yAt(xw) : 0) + lift;
        const ex = (xw - m.x) / k, ey = (yw - m.y) / k;
        return [ex * ca + ey * sa, -ex * sa + ey * ca];
      });
    }
    climbHolds() {
      const g = gaitRel(this.m.gp || 0, 1, CSTRIDE, GAIT_WALK, 0.03), NC = [0.18, 0.15, -0.1, -0.13], Y = [-0.14, -0.12, -0.15, -0.13];
      return g.map(([dx, lift], i) => [NC[i] + dx, Y[i] + lift]);
    }
    pose() {
      const m = this.m, ph = this.phase, J = this.J;
      let A, Lg, head = [0.27, 0.07 + (m.headBob || 0) * 0.3], foot = 0, grip = false;
      const seg = this.path[0];
      if (ph === 'walk' && seg && seg.k === 'trunk' && !seg.dm) {
        // climbing: the limbs grip the trunk on the belly side in the same diagonal sequence, stance holds pinned
        const P = this.climbHolds();
        const e = seg.mt !== undefined ? smooth(seg.mt / seg.mT) : 1;
        if (e < 1 && seg.h0) { for (let i = 0; i < 4; i++) P[i] = [lerp(seg.h0[i][0], P[i][0], e), lerp(seg.h0[i][1], P[i][1], e)]; }
        A = [P[0], P[1]]; Lg = [P[2], P[3]]; foot = lerp(0, -1.2, e); grip = true;
      } else if (ph === 'walk' || ph === 'rest' || ph === 'ground' || ph === 'eat') {
        const br = ph === 'ground' ? null : this.on, amp = ph === 'walk' ? smooth((m.v || 0) / 0.3) : 0;
        const P = this.gaitHolds(br, amp, 0);
        A = [P[0], P[1]]; Lg = [P[2], P[3]]; grip = true;
        if (seg && seg.dm && seg.h0) {
          // stepping off the trunk onto the branch
          const e = smooth(seg.dm.t / seg.dm.T);
          A = A.map((a, i) => [lerp(seg.h0[i][0], a[0], e), lerp(seg.h0[i][1], a[1], e)]);
          Lg = Lg.map((a, i) => [lerp(seg.h0[i + 2][0], a[0], e), lerp(seg.h0[i + 2][1], a[1], e)]);
          foot = lerp(-1.2, 0, e);
        }
      } else if (ph === 'look' || ph === 'crouch') {
        // standing then crouching on the bark: palms planted inside the tip, the hind feet drawn forward as the hips fold
        const cr = m.cr || 0, P = this.gaitHolds(this.on, 0, 0.04 * cr);
        A = [P[0], P[1]]; Lg = [P[2], P[3]]; grip = true;
        head = [0.27 + (m.headBob || 0), 0.08 + (m.headBob || 0) * 0.4];
      } else if (ph === 'push') {
        // the toes stay on the bark while the heel lifts and the leg extends; the hands leave first and reach
        const f = 1 - (m.cr || 0), ca = Math.cos(m.ang), sa = Math.sin(m.ang), k = this.ms;
        const faw = lerp(J.faw0, -1.0, smooth(f * 1.3));
        if (this.on && J.toeOff) J.toe.forEach((t, i) => { t[1] = this.on.yAt(t[0]) + J.toeOff[i]; });   // the toes ride the bending branch
        Lg = J.toe.map(([tx, ty]) => {
          const wx = tx - 0.092 * k * Math.cos(faw) - m.x, wy = ty - 0.092 * k * Math.sin(faw) - m.y;
          return [(wx * ca + wy * sa) / k, (-wx * sa + wy * ca) / k];
        });
        foot = faw - m.ang; grip = true;
        const fe = smooth(f * 1.6), A0 = J.Acr || [[0.17, -BH + CROUCH], [0.14, -BH + CROUCH]];
        A = [[lerp(A0[0][0], 0.4, fe), lerp(A0[0][1], -0.02, fe)], [lerp(A0[1][0], 0.37, fe), lerp(A0[1][1], -0.06, fe)]];
      } else if (ph === 'flight') {
        const prog = clamp(J.ft / (J.tc || J.tcP || 0.6), 0, 1), ca = Math.cos(m.ang), sa = Math.sin(m.ang);
        // just after toe-off the hind limbs trail fully extended behind, in line with the trunk; through mid flight
        // they swing forward under the body; before contact the feet come forward and down, ready to grasp
        const sw = smooth((prog - 0.3) / 0.55);
        Lg = [[lerp(-0.4, -0.02, sw), lerp(-0.04, -0.19, sw)], [lerp(-0.37, -0.06, sw), lerp(-0.08, -0.21, sw)]];
        foot = lerp(-2.95, -m.ang - 0.1, smooth((prog - 0.18) / 0.37));
        // forelimbs: forward during the flight; after the feedback delay they are set by the in-flight correction:
        // the palms reach rho ahead of the shoulder with the arm nearly straight, angled down to meet the bark
        let tx = 0.3, ty = 0.02;
        if (!J.pre && J.rho !== undefined && J.ft > DELAY) {
          const dr = Math.sqrt(ARM * ARM - J.rho * J.rho) * 0.97, wx = J.rho * 0.97, wy = -dr;
          const w = smooth((J.ft - DELAY) / Math.max(0.1, (J.tc || 0.5) - DELAY - 0.05));
          tx = lerp(tx, 0.125 + wx * ca + wy * sa, w); ty = lerp(ty, 0.032 - wx * sa + wy * ca, w);
        }
        A = [[tx, ty], [tx - 0.03, ty - 0.01]];
        // the limbs leave the bark in the shape the push ended in and swing into the flight pose over 0.15 s
        if (!J.pre && J.A0) {
          const w = smooth(J.ft / 0.15);
          A = A.map((a, i) => [lerp(J.A0[i][0], a[0], w), lerp(J.A0[i][1], a[1], w)]);
          Lg = Lg.map((a, i) => [lerp(J.Lg0[i][0], a[0], w), lerp(J.Lg0[i][1], a[1], w)]);
          foot = lerp(J.foot0, foot, w);
        }
      } else if (ph === 'land') {
        // palms planted on the bark, elbows giving; soles planted once down, knees and hips flexing; then a step into the stance
        const L = J.L, br = J.to, k = this.ms, ca = Math.cos(m.ang), sa = Math.sin(m.ang);
        const toB = (wx, wy) => { const dx = (wx - m.x) / k, dy = (wy - m.y) / k; return [dx * ca + dy * sa, -dx * sa + dy * ca]; };
        // a hold that is being stepped to moves along an arc over the 0.1 s swing
        const hold = c => { if (c.sw > 0 && c.px !== undefined) { const u = 1 - c.sw / 0.1, x = lerp(c.px, c.x, smooth(u)); return [x, br.yAt(x) + 0.05 * Math.sin(Math.PI * u)]; } return [c.x, br.yAt(c.x)]; };
        const hf = hold(L.fore), hpl = toB(hf[0] + 0.012, hf[1]);
        A = [hpl, [hpl[0] - 0.03, hpl[1]]];
        if (L.hind.on) { const hh = hold(L.hind), f = toB(hh[0] - 0.04, hh[1]); Lg = [f, [f[0] - 0.035, f[1]]]; foot = -m.ang; grip = true; }
        else { Lg = [[-0.06, -0.24], [-0.1, -0.24]]; foot = -m.ang - 0.1; }
        // the limbs move from their flight pose onto the holds over 50 ms (no jump at palm contact)
        if (J.Afl) {
          const w = smooth(L.t / 0.05), wl = smooth(L.t / 0.08);
          A = A.map((a, i) => [lerp(J.Afl.A[i][0], a[0], w), lerp(J.Afl.A[i][1], a[1], w)]);
          Lg = Lg.map((a, i) => [lerp(J.Afl.Lg[i][0], a[0], wl), lerp(J.Afl.Lg[i][1], a[1], wl)]);
          foot = lerp(J.Afl.foot, foot, wl);
        }
        if (L.done) {
          // into the stance (at rest) or into the gait (running out the speed), holds on the bark
          const e = smooth(L.st / (L.run ? 0.2 : 0.3)), P = this.gaitHolds(br, L.run ? smooth((m.v || 0) / 0.3) : 0, 0);
          const lift = L.run ? 0 : 0.03 * Math.sin(Math.PI * e);
          A = A.map((a, i) => [lerp(a[0], P[i][0], e), lerp(a[1], P[i][1], e) + lift]);
          Lg = Lg.map((a, i) => [lerp(a[0], P[i + 2][0], e), lerp(a[1], P[i + 2][1], e) + lift]);
          foot = lerp(foot, 0, e); grip = true;
        }
      } else if (ph === 'hang' || ph === 'slip' || ph === 'mantle') {
        // hands on the branch: place them in the body frame
        const hx = J.hand ? J.hand[0] : m.x, hy = (J.hold || J.to).yAt(hx), ca = Math.cos(-m.ang), sa = Math.sin(-m.ang), k = this.ms;
        const wx = (hx - m.x) / k, wy = (hy - m.y) / k, lx = wx * ca - wy * sa, ly = wx * sa + wy * ca;
        A = [[lx, ly], [lx - 0.04, ly]];
        const sw = ph === 'hang' ? Math.sin(this.t * 4) * 0.04 : 0;
        Lg = ph === 'mantle' ? [[-0.1, -0.16], [-0.14, -0.18]] : [[-0.3 + sw, -0.05], [-0.28 - sw, -0.1]];
        foot = -2.2;
      } else { // fall: arms thrown up and limbs flailing, swung in from the pose the fall began in
        const t2 = J.ft2 || 0, f = Math.sin(t2 * 9) * 0.05;
        A = [[0.15 + f, 0.32], [0.24 - f, 0.26]];
        Lg = [[-0.32, -0.1 + f], [-0.22, 0.04 - f]]; foot = -2;
        if (J.fp0) {
          const w = smooth(t2 / 0.2), F = J.fp0;
          A = A.map((a, i) => [lerp(F.A[i][0], a[0], w), lerp(F.A[i][1], a[1], w)]);
          Lg = Lg.map((a, i) => [lerp(F.Lg[i][0], a[0], w), lerp(F.Lg[i][1], a[1], w)]);
          foot = lerp(F.foot || 0, foot, w);
        }
      }
      return { ang: m.ang, A, Lg, head, foot, grip, tail: m.tail.slice() };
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
        const names = { land: 'landed on top, hands then feet', skid: 'landed, a hold skidded', scramble: 'hands on, feet missed, pulled up', grab: 'short, caught with both hands', swing: 'short, one hand held', slip: 'grip failed', cling: 'long, clung to the trunk', fall: 'missed' };
        const err = J.xc !== null ? J.xc - J.tip : null;
        set('out', names[J.out] + (err !== null ? ', ' + (err >= 0 ? '+' : '') + err.toFixed(2) + ' m' : ''));
        const o = q('out'); if (o) o.style.color = J.ok ? (NEAR[J.out] ? COL.near : COL.act) : COL.miss;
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
      // outcome by marker shape: filled circle a clean landing, open circle a near miss or recovery, cross a miss
      c.lineWidth = 1.3;
      for (let i = st; i < h.length; i++) {
        const o = h[i].out, px = (i - st + 0.5) * dx, py = clamp(y(h[i].err), 3.5, H - 3.5);
        if (o === 'fall' || o === 'slip') {
          c.strokeStyle = COL.miss; c.beginPath(); c.moveTo(px - 2.6, py - 2.6); c.lineTo(px + 2.6, py + 2.6); c.moveTo(px + 2.6, py - 2.6); c.lineTo(px - 2.6, py + 2.6); c.stroke();
        } else if (NEAR[o]) { c.strokeStyle = COL.act; c.beginPath(); c.arc(px, py, 2.4, 0, 7); c.stroke(); }
        else { c.fillStyle = COL.act; c.beginPath(); c.arc(px, py, 2.6, 0, 7); c.fill(); }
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
      c.lineJoin = 'round'; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 3;
      c.strokeText('aim beyond belief, m', 6, H - 1); c.fillText('aim beyond belief, m', 6, H - 1);
      c.textAlign = 'right'; c.strokeText('P(catch)', W - 4, 10); c.fillStyle = COL.plan; c.fillText('P(catch)', W - 4, 10);
      c.strokeText('minus effort', W - 4, 21); c.fillStyle = '#7a7a75'; c.fillText('minus effort', W - 4, 21);
    }
    /* ----- drawing ----- */
    X(x) { return (x - this.cam) * this.s; }
    Y(y) { return this.H - (y - this.camY) * this.s; }
    label(t, x, y, col, al) {
      const c = this.c; c.font = '500 11px Inter, system-ui, sans-serif';
      const w = c.measureText(t).width, d = this.dpr || 1;
      let x0 = clamp(al === 'right' ? x - w : al === 'center' ? x - w / 2 : x, 4, this.W - 4 - w);
      const mb = MBOX && this.mboxOn ? [MBOX[0] / d - 4, MBOX[1] / d - 4, MBOX[2] / d + 4, MBOX[3] / d + 4] : null;
      // on the home page the site header covers the top of the canvas, so no label may sit under it
      const ra = this.bg && this.avoid && this.avoid(), top = Math.max(2, (ra && ra.t) || 0) + 2;
      const hit = (bx0, by) => { const b = [bx0, by - 10, bx0 + w, by + 3];
        if (b[1] < top || b[3] > this.H - 1) return true;
        const ov = q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1];
        return (mb && ov(mb)) || this.lbox.some(ov); };
      let y0 = y;
      for (const dy of [0, -13, 13, -26, 26, -39]) { if (!hit(x0, y + dy)) { y0 = y + dy; break; } }
      if (y0 - 10 < top) y0 = top + 10;
      this.lbox.push([x0, y0 - 10, x0 + w, y0 + 3]);
      c.textAlign = 'left'; c.lineJoin = 'round';
      const ga = c.globalAlpha; c.globalAlpha = ga * 0.85; c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.strokeText(t, x0, y0); c.globalAlpha = ga;
      c.fillStyle = col; c.fillText(t, x0, y0);
    }
    draw() {
      // on a narrow screen the whole canvas lies under the full-strength part of the text fade: the same result is
      // had by drawing everything fainter, without compositing the fade over the whole canvas
      const rf = this.bg && this.avoid && this.avoid(), kf = rf ? (this.W - rf.r > 2.8 * this.s ? 0.85 : 0.8) : 0;
      const fold = !!rf && rf.l + 30 <= 0 && rf.r - 30 >= this.W;
      this.fade = this.fade0 * (fold ? 1 - kf : 1);
      // the full-strength part of the text fade (screen x): pale detail lying wholly inside it would show at a few
      // percent at most, so it is not drawn
      this.plat = rf && !fold && this.W - rf.r > 2.8 * this.s ? [rf.l + 30, rf.r - 30] : null;
      const c = this.c, s = this.s, W = this.W, H = this.H, F = this.fade;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.lineCap = 'round'; c.lineJoin = 'round';
      this.lbox = []; this.mboxOn = !!MBOX;
      // depth: far and mid trees move slower than the near trees; pale, cool, in aerial perspective, with the
      // same architecture as the near trees (stem, forking limbs, clumps of foliage)
      const layer = (arr, par, span, col, a, trunkW) => {
        c.globalAlpha = F * a;
        const off = this.cam * par, sc = 0.6 + 0.4 * par, list = [];
        const base = this.Y(0) + (1 - par) * 0.6 * s;
        for (const f of arr) {
          const x = ((f.x - off) % span + span) % span - 3, px = x * s * sc;
          if (px < -3 * s || px > W + 3 * s) continue;
          const top = base - f.h * s * sc, R = f.r * s * sc;
          if (this.plat && px - 1.9 * R > this.plat[0] && px + 1.9 * R < this.plat[1]) continue;
          list.push([f.art || farArt(f), px, top, R]);
        }
        if (!list.length) return;
        // the stems fade into the mist at the forest floor
        const g = c.createLinearGradient(0, base - 1.6 * s * sc, 0, base);
        g.addColorStop(0, col[0]); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.strokeStyle = col[0]; c.beginPath();
        for (const [A, px, top, R] of list) {
          const tw = trunkW * s * sc, lx = A.lean * R * 0.6;
          c.moveTo(px - tw * 0.8 - lx, base); c.quadraticCurveTo(px - tw * 0.45, base - (base - top) * 0.5, px - tw * 0.25, top + R * 0.35);
          c.lineTo(px + tw * 0.25, top + R * 0.35); c.quadraticCurveTo(px + tw * 0.45, base - (base - top) * 0.5, px + tw * 0.8 - lx, base); c.closePath();
        }
        c.fill();
        c.fillStyle = col[1]; c.beginPath();
        for (const [A, px, top, R] of list) for (const [x, y, r] of A.clumps) { c.moveTo(px + (x + r) * R, top - y * R); c.arc(px + x * R, top - y * R, r * R, 0, 2 * Math.PI); }
        c.fill();
        c.lineWidth = Math.max(1, trunkW * s * sc * 0.35); c.beginPath();
        for (const [A, px, top, R] of list) for (const [x0, y0, x1, y1, x2, y2] of A.limbs) { c.moveTo(px + x0 * R, top - y0 * R); c.quadraticCurveTo(px + x1 * R, top - y1 * R, px + x2 * R, top - y2 * R); }
        c.stroke();
      };
      layer(this.w.far, 0.25, 14 * 3.3, ['#e1e5e2', '#e7eae7'], 0.85, 0.055);
      layer(this.w.mid, 0.55, 12 * 3.7, ['#d4dad5', '#dbe0dc'], 0.85, 0.07);
      for (const t of this.trees) this.drawTree(t);
      // scale bar
      c.globalAlpha = F; c.strokeStyle = COL.text; c.lineWidth = 1;
      const sbx = 12, sby = H - 10;
      c.beginPath(); c.moveTo(sbx, sby); c.lineTo(sbx + s, sby); c.moveTo(sbx, sby - 3); c.lineTo(sbx, sby + 3); c.moveTo(sbx + s, sby - 3); c.lineTo(sbx + s, sby + 3); c.stroke();
      this.label('1 m', sbx + s + 6, sby + 4, COL.text, 'left');
      if (this.rainA > 0.02) {
        c.globalAlpha = F * this.rainA * 0.5; c.strokeStyle = COL.rain; c.lineWidth = 1;
        const tt = performance.now() / 1000;
        c.beginPath();
        for (let i = 0; i < 70; i++) { const x = ((i * 97.3 + tt * 40) % (W + 60)) - 30, y = ((i * 53.7 + tt * 260) % (H + 40)) - 20; c.moveTo(x, y); c.lineTo(x - 3, y + 11); }
        c.stroke();
        c.globalAlpha = F * this.rainA; this.label('rain: wet bark, friction 0.6 to 0.45 (illustrative)', W - 10, 18, COL.rain, 'right');
      }
      // on a narrow screen there is no margin to leap in, so the figure stays faint and unlabelled behind the text
      const rr = this.bg && this.avoid && this.avoid(), narrow = rr && this.W - rr.r <= 2.8 * this.s;
      if (this.J && this.annoA > 0.01 && !narrow) this.drawAnno();
      // a soft contact shadow on the bark under the animal while it stands or walks on a branch
      const sbr = this.on || (this.phase === 'land' && this.J ? this.J.to : null);
      if (sbr && this.phase !== 'push' && !(this.path[0] && this.path[0].k === 'trunk' && this.phase === 'walk')) {
        const xm = this.m.x - 0.02, yb2 = sbr.yAt(xm);
        c.globalAlpha = F * 0.12; c.fillStyle = '#000'; c.beginPath(); c.ellipse(this.X(xm), this.Y(yb2) + 0.004 * s, 0.15 * s, 0.016 * s, -Math.atan(sbr.slopeAt(xm)), 0, 7); c.fill();
      }
      if (this.play) { c.save(); this.drawFig(fold ? 1 - kf : 1); c.restore(); }
      c.save();
      c.translate(this.X(this.m.x), this.Y(this.m.y)); c.scale(s * this.ms, -s * this.ms);
      drawMonkey(c, this.play ? this.lookPose(this.pose()) : this.pose(), Math.min(1, this.fade0 * 1.6) * (fold ? 1 - kf : 1), 'main');
      c.restore();
      // leaves in front of the monkey on its own tree, for depth
      for (const t of this.trees) this.drawLeaves(t, true);
      // keep the figure out of the text column: fade it there
      const r = !fold && this.bg && this.avoid && this.avoid();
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
      // trunk: root flare at the ground, tapering about 15% up to the crown, leaning and gently bent; lit from the
      // upper left (a light left third, a shaded right side) with short bark fissures (drawn once per scale)
      const hw = y => (0.058 + 0.075 * Math.max(0, 1 - y / A.tTop) + 0.045 * Math.exp(-y / 0.3)) * (1 - 0.55 * smooth((y - A.tTop + 0.45) / 0.45));
      const xc = A.xc;
      const ty1 = A.tTop + 0.02;
      let xlo = 1e9, xhi = -1e9;
      for (let y = 0; y <= ty1; y += 0.2) { xlo = Math.min(xlo, xc(y) - hw(y)); xhi = Math.max(xhi, xc(y) + hw(y)); }
      const tx0 = xlo - 0.04, twd = xhi - xlo + 0.08;
      if (!A.tspr || A.tspr.k !== k) {
        const w = Math.ceil(twd * k), h = Math.ceil((ty1 + 0.02) * k);
        const cv = A.tspr ? A.tspr.cv : document.createElement('canvas');
        cv.width = w; cv.height = h;
        const o = cv.getContext('2d'), Xf = x => (x - tx0) * k, Yf = y => (ty1 - y) * k;
        o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, w, h); o.lineCap = 'round';
        const ys = [0, 0.05, 0.12, 0.22, 0.38, 0.65, 1.1];
        for (let i = 1; i <= 8; i++) ys.push(1.1 + (A.tTop - 1.1) * i / 8);
        const band = (f0, f1, col, al) => {
          o.globalAlpha = al; o.fillStyle = col; o.beginPath();
          ys.forEach((y, i) => { const x = Xf(xc(y) + f0 * hw(y)); i ? o.lineTo(x, Yf(y)) : o.moveTo(x, Yf(y)); });
          for (let i = ys.length - 1; i >= 0; i--) o.lineTo(Xf(xc(ys[i]) + f1 * hw(ys[i])), Yf(ys[i]));
          o.fill();
        };
        band(-1, 1, COL.trunk, 0.92);
        // soft form shading as stacked bands: a gradient across the round stem
        band(0.15, 1, ART.barkDk, 0.18); band(0.45, 1, ART.barkDk, 0.2); band(0.72, 1, ART.barkDk, 0.22);
        band(-0.9, -0.2, ART.barkLt, 0.3); band(-0.75, -0.4, '#b9b5ac', 0.35);
        const strokes = (list, col, al, lw) => {
          o.globalAlpha = al; o.strokeStyle = col; o.lineWidth = lw; o.beginPath();
          for (const [f, y, l, wob] of list) {
            o.moveTo(Xf(xc(y) + f * hw(y)), Yf(y));
            o.quadraticCurveTo(Xf(xc(y + l / 2) + (f + wob) * hw(y + l / 2)), Yf(y + l / 2), Xf(xc(y + l) + (f + wob * 0.4) * hw(y + l)), Yf(y + l));
          }
          o.stroke();
        };
        strokes(A.ridge, '#bdb9b0', 0.5, Math.max(1, 1.3 * dpr));
        strokes(A.fiss, ART.fiss, 0.5, Math.max(1, 0.9 * dpr));
        // no ground line: the trunk fades into a white mist near the forest floor
        o.globalAlpha = 1; o.globalCompositeOperation = 'destination-out';
        const g = o.createLinearGradient(0, Yf(1.3), 0, Yf(0)); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.92)');
        o.fillStyle = g; o.fillRect(0, Yf(1.3), w, Yf(0) - Yf(1.3) + 1); o.globalCompositeOperation = 'source-over';
        A.tspr = { k, cv, w, h };
      }
      c.globalAlpha = F;
      c.drawImage(A.tspr.cv, Math.round(this.X(tx0) * dpr) / dpr, Math.round(this.Y(ty1) * dpr) / dpr, A.tspr.w / dpr, A.tspr.h / dpr);
      this.drawLeaves(t, false);
      const hidden = this.plat && X - 2.2 * s > this.plat[0] && X + 2.2 * s < this.plat[1];
      // twigs rising from the real branches and the terminal shoots at their tips, each baked once with its
      // spray; they ride on the branch as it bends
      c.globalAlpha = F * 0.92;
      for (const q of (hidden ? [] : A.bt)) {
        if (!q.spr || q.spr.k !== k) {
          const bx = leafBox(q.lv, 0.16), w0 = q.w || 0.022;
          q.spr = bake(q.spr, k, [Math.min(bx[0], -0.05), Math.min(bx[1], -0.05), Math.max(bx[2], 0.05), Math.max(bx[3], 0.05)], (o, SX, SY) => {
            o.strokeStyle = COL.trunk; o.globalAlpha = 0.94;
            o.lineWidth = Math.max(1, w0 * k); o.beginPath(); o.moveTo(SX(0), SY(0)); o.quadraticCurveTo(SX(q.dx * 0.3), SY(q.dy * 0.3 + (q.tip ? 0.01 : 0)), SX(q.dx * 0.5), SY(q.dy * 0.5)); o.stroke();
            o.lineWidth = Math.max(0.8, w0 * 0.55 * k); o.beginPath(); o.moveTo(SX(q.dx * 0.45), SY(q.dy * 0.45)); o.lineTo(SX(q.dx), SY(q.dy));
            if (q.fk) { o.moveTo(SX(q.fk[0]), SY(q.fk[1])); o.quadraticCurveTo(SX((q.fk[0] + q.fk[2]) / 2), SY(q.fk[1] + 0.02), SX(q.fk[2]), SY(q.fk[3])); }
            o.stroke(); o.globalAlpha = 1;
            for (let tn = 1; tn < 4; tn++) { o.fillStyle = leafTone[tn]; o.beginPath(); for (const l of q.lv) if (l[4] === tn) leafPath(o, l, SX, SY, k); o.fill(); }
          });
        }
        const sp = q.spr, yb = q.b.yAt(q.xa) - (q.tip ? q.b.w * 0.12 : 0);
        c.drawImage(sp.cv, Math.round(this.X(q.xa + sp.box[0]) * dpr) / dpr, Math.round(this.Y(yb + sp.box[3]) * dpr) / dpr, sp.w / dpr, sp.h / dpr);
      }
      for (const b of [t.low, t.L, t.R]) {
        // a tapered limb bent by its current load, swelling smoothly into the trunk (a collar of the same bark);
        // the walking surface b.yAt(x) runs along its upper side
        const n = 12, x0 = xc(b.h) + b.dir * hw(b.h) * 0.2, top = [], bot = [], mid = [];
        for (let i = 0; i <= n; i++) {
          const f = i / n, x = x0 + (b.tip - x0) * f * f * 0.35 + (b.tip - x0) * f * 0.65, u = b.uAt(x), y = b.yAt(x), wl = b.w * (1 - 0.6 * u);
          const fl = Math.exp(-Math.max(0, Math.abs(x - xc(b.h)) - hw(b.h)) / 0.035) * b.w * 0.55;
          top.push([this.X(x), this.Y(y + wl * 0.0 + fl * 0.6)]);
          bot.push([this.X(x), this.Y(y - wl - fl)]);
          mid.push([this.X(x), this.Y(y - wl * 0.45 - fl * 0.6)]);
        }
        const tipX = this.X(b.tip + b.dir * b.w * 0.15), tipY = this.Y(b.yAt(b.tip) - b.w * 0.25);
        c.globalAlpha = F * 0.92; c.fillStyle = COL.trunk; c.beginPath();
        top.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.lineTo(tipX, tipY);
        for (let i = n; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]);
        c.fill();
        // shaded underside, lit upper edge, a few bark marks
        c.globalAlpha = F * 0.35; c.fillStyle = ART.barkDk; c.beginPath();
        mid.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.lineTo(tipX, tipY);
        for (let i = n; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]);
        c.fill();
        c.globalAlpha = F * 0.8; c.strokeStyle = '#b6b2a9'; c.lineWidth = 1; c.beginPath();
        top.forEach(([x, y], i) => i ? c.lineTo(x, y + 0.6) : c.moveTo(x, y + 0.6)); c.stroke();
        if (b.marks && s > 50 && !hidden) {
          c.globalAlpha = F * 0.45; c.strokeStyle = ART.fiss; c.beginPath();
          for (const [u, o, l] of b.marks) {
            const xa = b.t.x + b.dir * b.L * u, xb = xa + b.dir * l, wl = b.w * (1 - 0.6 * u);
            c.moveTo(this.X(xa), this.Y(b.yAt(xa) - wl * (0.5 - o * 0.5))); c.lineTo(this.X(xb), this.Y(b.yAt(xb) - wl * (0.5 - o * 0.5)));
          }
          c.stroke();
        }
      }
    }
    drawAnno() {
      const c = this.c, s = this.s, J = this.J, P = J.P, a = this.annoA * this.fade * (this.bg ? 1.25 : 1);
      const x0 = J.xs, yT = J.to.h + BH, y00 = J.y00;
      const top = this.camY + this.H / s - 0.3, yb = Math.min(Math.max(y00, yT) + 1.2, top - 0.6);
      // the gap axis stays inside the canvas (in the background, inside the right margin, 24 px from its edge)
      const xs = Math.max(1, Math.min(4.2, Math.ceil(J.D + 0.9), (this.W - (this.bg ? 70 : 52) - this.X(x0)) / s)), k = 0.75 * Math.max(0.08, J.s) * Math.sqrt(2 * Math.PI);
      const hcap = Math.max(0.3, Math.min(0.95, top - yb));
      c.globalAlpha = a; c.strokeStyle = COL.text; c.lineWidth = 1;
      c.beginPath(); c.moveTo(this.X(x0), this.Y(yb)); c.lineTo(this.X(x0 + xs), this.Y(yb)); c.stroke();
      for (let d = 0; d <= xs; d++) { c.beginPath(); c.moveTo(this.X(x0 + d), this.Y(yb)); c.lineTo(this.X(x0 + d), this.Y(yb) + 3); c.stroke(); }
      this.label('gap, m', this.X(x0 + xs) + 4, this.Y(yb) + 4, COL.text, 'left');
      const curve = (m, sd, col, dash, fill) => {
        c.beginPath();
        for (let i = 0; i <= 60; i++) { const d = i / 60 * xs, y = yb + Math.min(hcap, k * pdf(d, m, sd)); i ? c.lineTo(this.X(x0 + d), this.Y(y)) : c.moveTo(this.X(x0 + d), this.Y(y)); }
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
        const pk = yb + Math.min(hcap, k * pdf(J.mu, J.mu, J.s));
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
        const xa = lx + P.A, ky = 0.3 * P.sT * Math.sqrt(2 * Math.PI), yl = J.to.h + YT + 0.12;
        c.beginPath();
        for (let i = 0; i <= 30; i++) { const d = (i / 30 - 0.5) * 6 * P.sT, y = yl + ky * pdf(d, 0, P.sT); i ? c.lineTo(this.X(xa + d), this.Y(y)) : c.moveTo(this.X(xa + d), this.Y(y)); }
        c.stroke();
        c.strokeStyle = 'rgba(80,80,80,0.6)'; c.lineWidth = 1;
        const wy = this.Y(J.to.h) + 10;
        c.beginPath(); c.moveTo(this.X(J.tip - RMAX), wy - 3); c.lineTo(this.X(J.tip - RMAX), wy); c.lineTo(this.X(J.to.t.x - 0.12), wy); c.lineTo(this.X(J.to.t.x - 0.12), wy - 3); c.stroke();
        if (!this.bg || s > 45) this.label('reach window', this.X((J.tip - RMAX + J.to.t.x) / 2), wy + 13, COL.text, 'center');
        const L = 0.11 * P.v, ex = lx + L * Math.cos(P.th), ey = ly + L * Math.sin(P.th);
        c.strokeStyle = COL.plan; c.lineWidth = 1.6; this.arrow(this.X(lx), this.Y(ly), this.X(ex), this.Y(ey));
        // the speed label: left of the take-off in the corner figure; in the background it sits above the arrow on
        // the margin side, never in the text fade
        if (this.bg) this.label(P.v.toFixed(1) + ' m/s, ' + Math.round(P.th * 180 / Math.PI) + '\u00b0', this.X(lx), this.Y(ey) - 16, COL.plan, 'left');
        else this.label(P.v.toFixed(1) + ' m/s, ' + Math.round(P.th * 180 / Math.PI) + '\u00b0', this.X(x0) - 10, this.Y(y00) - 14, COL.plan, 'right');
        const tq = T * 0.3;
        this.label('planned', this.X(lx + vx * tq) + 6, this.Y(ly + vy * tq - G * tq * tq / 2) + 16, COL.plan, 'left');
        if (ph === 'crouch' || ph === 'push') this.label('P(catch) ' + Math.round(P.p * 100) + '%', this.X(xa + 2.2 * P.sT) + 4, this.Y(yl + 0.1), COL.plan, 'left');
        if ((ph === 'crouch' || ph === 'push') && P.giveSeen < 0.97) this.label('branch gives ' + Math.round((1 - P.giveSeen) * 100) + '%', this.X(x0), this.Y(J.from.h) + 26, COL.text, 'center');
      }
      if (J.trail.length > 1) {
        // chronophotography: the body every 0.1 s as a thin outline, never a filled blob
        const gall = J.ghosts.length > 4 ? [0, 1, 2, 3].map(i => J.ghosts[Math.round(i * (J.ghosts.length - 1) / 3)]) : J.ghosts;
        const gs = gall.filter(g => Math.hypot(g.x - this.m.x, g.y - this.m.y) > 0.45);   // never an outline over the animal itself
        const kd = s * this.dpr, hs = Math.ceil(0.85 * kd);
        for (const g of gs) {
          // each outline is made once (it never changes) and then only moved with the camera
          if (!g.spr || g.spr.k !== kd) {
            const cv = (g.spr && g.spr.cv) || document.createElement('canvas'); cv.width = cv.height = 2 * hs;
            const o = cv.getContext('2d'); o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, 2 * hs, 2 * hs);
            o.translate(hs, hs); o.scale(kd * this.ms, -kd * this.ms); drawMonkey(o, g.pose, 1, 'ghost');
            g.spr = { k: kd, cv };
          }
          c.globalAlpha = a * 0.5;
          c.drawImage(g.spr.cv, Math.round((this.X(g.x) - hs / this.dpr) * this.dpr) / this.dpr, Math.round((this.Y(g.y) - hs / this.dpr) * this.dpr) / this.dpr, 2 * hs / this.dpr, 2 * hs / this.dpr);
        }
        c.globalAlpha = a; c.strokeStyle = COL.act; c.lineWidth = 1.6;
        c.beginPath(); J.trail.forEach(([x, y], i) => i ? c.lineTo(this.X(x), this.Y(y)) : c.moveTo(this.X(x), this.Y(y))); c.stroke();
        // the in-flight correction: how far the hands were sent past where the body would come down
        if (J.xc !== null && J.ft > DELAY && J.reach) {
          const yy = this.Y(J.to.h + YT);
          c.strokeStyle = COL.act; c.setLineDash([2, 3]);
          c.beginPath(); c.moveTo(this.X(J.xc), yy); c.lineTo(this.X(J.xc + J.reach), yy); c.stroke(); c.setLineDash([]);
        }
        if (J.done) {
          const names = { land: 'landed', skid: 'landed, skid', scramble: 'feet missed, hung', grab: 'short, hand catch', swing: 'short, one hand', slip: J.caughtLow ? 'grip failed, caught lower' : 'grip failed', cling: 'long, onto the trunk', fall: J.caughtLow ? 'missed, caught lower' : 'missed' };
          const [lx2, ly2] = J.trail[J.trail.length - 1];
          const col = J.ok ? (NEAR[J.out] ? COL.near : COL.act) : COL.miss;
          // kept inside the figure: shifted left when the text would run past the right edge
          const fit = (t, y, cl) => { c.font = '500 11px Inter, system-ui, sans-serif'; const w = c.measureText(t).width; this.label(t, Math.min(this.X(lx2) + 10, this.W - 6 - w), y, cl, 'left'); };
          fit(names[J.out], this.Y(ly2) - 30, col);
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
    /* ----- interaction: the pointer, the fig ----- */
    // a point on the canvas (CSS px) in metres in the scene
    toWorld(X, Y) { return [this.cam + X / this.s, this.camY + (this.H - Y) / this.s]; }
    // where the visitor's pointer is (client px), or null when it has left; touch taps hold for a few seconds
    setPointer(cx, cy, touch) {
      const r = this.cv.getBoundingClientRect();
      this.ptr = { X: cx - r.left, Y: cy - r.top, t: performance.now(), hold: touch ? 3000 : 2500 };
    }
    clearPointer() { this.ptr = null; }
    ptrLive() { return this.ptr && performance.now() - this.ptr.t < this.ptr.hold ? this.ptr : null; }
    note(t) { if (!this.ro) return; const e = this.ro.querySelector('[data-k="note"]'); if (e) e.textContent = t; }
    // the branch it is on or heading for, and how far along it is; branches before this are behind it
    progress() {
      const m = this.m, ph = this.phase, J = this.J;
      if (this.on && (ph === 'walk' || ph === 'rest' || ph === 'eat' || ph === 'look' || ph === 'crouch')) return [this.on, ph === 'look' || ph === 'crouch' ? m.x + 0.3 : m.x + 0.1];
      if (ph === 'walk') { const s = this.path.find(q => q.k === 'br' && q.br); if (s) return [s.br, -1e9]; }
      if (J && (ph === 'push' || ph === 'flight' || ph === 'land' || ph === 'hang' || ph === 'slip' || ph === 'mantle')) return [J.to, -1e9];
      if (J) return [J.next.R, -1e9];
      return null;
    }
    // a click or tap at client (cx, cy): hang a fig on the nearest point of a branch the monkey has still to reach
    dropFig(cx, cy) {
      if (!this.play) return false;
      const r = this.cv.getBoundingClientRect(), X = cx - r.left, Y = cy - r.top, pr = this.progress();
      if (!pr) return false;
      const list = []; for (const t of this.trees) list.push(t.L, t.R);
      const i0 = list.indexOf(pr[0]);
      let best = null;
      list.forEach((b, i) => {
        if (i0 < 0 || i < i0) return;
        const a = b.dir > 0 ? b.t.x + 0.22 : b.tip + 0.3, z = b.dir > 0 ? b.tip - 0.04 : b.t.x - 0.22;
        for (let x = a; x <= z; x += 0.03) {
          if (i === i0 && x < pr[1]) continue;
          const d = Math.hypot(this.X(x) - X, this.Y(b.yAt(x) - 0.06) - Y);
          if (!best || d < best.d) best = { d, b, x };
        }
      });
      if (!best || best.d > 120) { this.miss = { X, Y, t: performance.now() }; MonkeyLeap2.tick(); return false; }
      this.fig = { br: best.b, x: best.x, t: performance.now() };
      this.note('A fig! It heads for it.');
      MonkeyLeap2.tick();
      return true;
    }
    figNear() {
      const f = this.fig; if (!f || f.eaten !== undefined || this.on !== f.br) return false;
      // after a landing it can reach back for a fig it came down just past
      const e = f.x - (this.m.x + 0.17);
      return e > (this.phase === 'rest' ? -0.8 : -0.3) && e < 0.12;
    }
    startEat(next) { this.eatNext = next; this.phase = 'eat'; this.t = 0; this.m.v = 0; this.note('Got the fig.'); }
    // it stays to watch a pointer that moves near it, for up to 12 s
    holdRest() {
      const p = this.play && this.ptrLive(); if (!p || this.fig) return false;
      const [wx] = this.toWorld(p.X, p.Y);
      return Math.abs(wx - this.m.x) < 6 && this.t < this.restT + 12;
    }
    // what it attends to: the fig first, then the pointer; head turn with a smooth pursuit lag, near arm points
    attend(dt) {
      const m = this.m, ph = this.phase, f = this.fig;
      // a fig the monkey left behind, or one on a tree that is gone, is dropped
      if (f && f.eaten === undefined) {
        const gone = !this.trees.some(t => t.L === f.br || t.R === f.br), pr = this.progress();
        if (gone || (ph === 'walk' && this.on === f.br && f.x < m.x - 0.3)) { this.fig = null; this.note('Missed the fig.'); }
      }
      let g = null;
      if (this.fig && this.fig.eaten === undefined) g = [this.fig.x, this.fig.br.yAt(this.fig.x) - 0.06];
      else { const p = this.ptrLive(); if (p) g = this.toWorld(p.X, p.Y); }
      const free = ph === 'walk' && !(this.path[0] && this.path[0].k === 'trunk') || ph === 'rest' || ph === 'ground';
      let hr = 0, pw = 0;
      if (g && free) {
        const ca = Math.cos(m.ang), sa = Math.sin(m.ang), dx = (g[0] - m.x) / this.ms, dy = (g[1] - m.y) / this.ms;
        const bx = dx * ca + dy * sa - 0.27, by = -dx * sa + dy * ca - 0.07;
        const a = Math.atan2(by, bx);
        hr = clamp(a, -0.75, 0.85);
        if (Math.abs(a) > 2.2) hr = 0.35 * Math.sign(a);          // behind it: a glance over the shoulder
        this.pa = Math.atan2(-dx * sa + dy * ca - 0.03, dx * ca + dy * sa - 0.13);
        if (ph === 'rest' && this.t > 0.25 && Math.hypot(dx, dy) > 0.25) pw = 1;
      }
      if (ph === 'eat') { hr = -0.12; pw = 0; }
      const k = Math.abs(hr - this.hr) > 0.5 ? 14 : 6;             // a quick shift for a big jump, then pursuit
      this.hr += (hr - this.hr) * Math.min(1, dt * k);
      this.pw += (pw - this.pw) * Math.min(1, dt * 5);
      this.eat = ph === 'eat' ? Math.min(1, this.eat + dt * 4) : Math.max(0, this.eat - dt * 4);
      if (pw) this.watched += dt;
    }
    // the drawn pose: head turned to what it attends to; the near arm pointing, or bringing the fig to the mouth
    lookPose(p) {
      if (!this.play) return p;
      p.headRot = this.hr;
      const sh = [0.13, 0.03];
      if (this.pw > 0.01 && this.pa !== undefined) {
        const a = clamp(wrap(this.pa), -0.9, 2.3), tx = sh[0] + 0.27 * Math.cos(a), ty = sh[1] + 0.27 * Math.sin(a);
        const w = smooth(this.pw);
        p.A = [[lerp(p.A[0][0], tx, w), lerp(p.A[0][1], ty, w)], p.A[1]];
      }
      if (this.eat > 0.01) {
        const w = smooth(this.eat), mx = p.head[0] + 0.07, my = p.head[1] - 0.05;
        p.A = [[lerp(p.A[0][0], mx, w), lerp(p.A[0][1], my, w)], p.A[1]];
      }
      return p;
    }
    drawFig(alpha) {
      const c = this.c, f = this.fig, s = this.s;
      if (this.miss) {
        const age = (performance.now() - this.miss.t) / 700;
        if (age > 1) this.miss = null;
        else { c.globalAlpha = (1 - age) * 0.6 * alpha; c.strokeStyle = COL.text; c.lineWidth = 1; c.beginPath(); c.arc(this.miss.X, this.miss.Y, 8 + 14 * age, 0, 7); c.stroke(); this.label('no branch ahead here', this.miss.X + 12, this.miss.Y + 4, COL.text, 'left'); }
      }
      if (!f) return;
      let x = this.X(f.x), y = this.Y(f.br.yAt(f.x) - 0.06), r = Math.max(6, 0.04 * s);   // drawn a little larger than life so it can be seen
      if (f.eaten !== undefined) {
        // held in the near hand on its way to the mouth, then gone
        const ca = Math.cos(this.m.ang), sa = Math.sin(this.m.ang), hx = 0.34, hy = 0.02;
        x = this.X(this.m.x + (hx * ca - hy * sa) * this.ms); y = this.Y(this.m.y + (hx * sa + hy * ca) * this.ms);
        r *= Math.max(0, 1 - (this.t - f.eaten) / 1.2);
        if (r < 0.5) return;
      }
      const grow = Math.min(1, (performance.now() - f.t) / 250);
      c.globalAlpha = alpha;
      if (f.eaten === undefined) { c.strokeStyle = '#5b5a45'; c.lineWidth = Math.max(1, 0.006 * s); c.beginPath(); c.moveTo(x, y - r * 1.9); c.lineTo(x, y - r * 0.9); c.stroke(); }
      c.fillStyle = '#5e3f52'; c.beginPath(); c.ellipse(x, y, r * 0.85 * grow, r * grow, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.ellipse(x - r * 0.3, y - r * 0.35, r * 0.22 * grow, r * 0.3 * grow, -0.5, 0, 7); c.fill();
      if (f.eaten === undefined && performance.now() - f.t < 4000) this.label('fig', x + r + 4, y + 4, COL.text, 'left');
    }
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
  // for the page text and for tests: the playback factor of the push and flight, and the body model
  MonkeyLeap2.SLOWMO = SLOW;
  MonkeyLeap2.body = { mass: BODY_M, pushDistance: PUSHD, crouch: CROUCH, vmax: VMAX, segs: bodySegs, inertia };
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  MonkeyLeap2.reduced = mq.matches;
  if (mq.addEventListener) mq.addEventListener('change', e => { MonkeyLeap2.reduced = e.matches; MonkeyLeap2.tick(); });
  document.addEventListener('visibilitychange', () => MonkeyLeap2.tick());
  window.MonkeyLeap2 = MonkeyLeap2;
  window.MonkeyLeapPhys = MonkeyLeap2;
})();
