// Peak: browser port. Mirrors the logic of the original Unity scripts.
'use strict';
const STEP = .02, clamp01 = v => Math.min(1, Math.max(0, v)), lerp = (a, b, t) => a + (b - a) * clamp01(t), snap = v => Math.round(v * 8) / 8;
const SHAKES = { CrutchHit: [20, 0, .1, .15, 1], Flag: [30, .01, .7, .6, .6], Gunhit: [20, 0, .05, .5, .15] }; // roughness, fade in, fade out, x, y
const $ = id => document.getElementById(id);
const DEBUG = /[?&]debug\b/.test(location.search);

/* ---------- sound ---------- */
const Sound = {
  buf: {}, live: {}, muted: false,
  init() { const C = window.AudioContext || window.webkitAudioContext; if (C) { this.ctx = new C(); this.out = this.ctx.createGain(); this.out.connect(this.ctx.destination); } },
  async load(n) { if (!this.ctx) return; const b = await (await fetch('assets/' + n.replace(' ', '_') + '.mp3')).arrayBuffer(); this.buf[n] = await new Promise((r, j) => this.ctx.decodeAudioData(b, r, j)); },
  play(n, vol = 1, rate = 1, loop = 0, key = n) {
    if (!this.ctx || !this.buf[n]) return; this.stop(key);
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buf[n]; s.playbackRate.value = rate; g.gain.value = vol;
    if (loop) { s.loop = true; s.loopEnd = Math.min(loop, s.buffer.duration); }
    s.connect(g); g.connect(this.out); s.start(); return this.live[key] = { s, g };
  },
  stop(k) { const l = this.live[k]; if (l) { try { l.s.stop(); } catch (e) { } delete this.live[k]; } },
  mute() { this.muted = !this.muted; if (this.out) this.out.gain.value = this.muted ? 0 : 1; document.querySelectorAll('.soundBtn').forEach(b => { b.textContent = this.muted ? 'Sound: off' : 'Sound: on'; }); }
};

/* ---------- level ---------- */
let L, R, world, player, fixtures = [];
const boxes = []; // grab ledges, flags, the crutch pickup, the planted crutches
function spriteUV(n) { const s = L.sprites[n], t = R.tex[s.t], [x, y, w, h] = s.r; return [x / t.w, y / t.h, (x + w) / t.w, y / t.h, (x + w) / t.w, (y + h) / t.h, x / t.w, (y + h) / t.h]; }
// (rx,ry) is the sprite's right axis and (ux,uy) its up axis; both carry scale.
function sprite(order, n, x, y, o = {}) {
  const s = L.sprites[n], w = s.r[2] / s.u, h = s.r[3] / s.u, { rx = 1, ry = 0, ux = -ry, uy = rx, c = [1, 1, 1, 1], mode = 0, em } = o;
  let uv = spriteUV(n); if (o.flipX) uv = [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]; if (o.flipY) uv = [uv[6], uv[7], uv[4], uv[5], uv[2], uv[3], uv[0], uv[1]];
  const l = -s.p[0] * w, r = l + w, b = -s.p[1] * h, t = b + h, q = []; for (const [i, j] of [[l, b], [r, b], [r, t], [l, t]]) q.push(x + rx * i + ux * j, y + ry * i + uy * j);
  R.quad(order, s.t, mode, q, uv, c, em);
}
function buildLevel() {
  const M = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0], [-1, 0, 0, 1]], uvs = L.names.map(spriteUV);
  const layer = (a, tint) => {
    const out = []; for (let i = 0; i < a.length; i += 3) {
      const m = M[a[i + 2] % 8], x = a[i] + .5, y = a[i + 1] + .5, q = []; for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) q.push(x + m[0] * u + m[1] * v, y + m[2] * u + m[3] * v);
      out.push({ y: a[i + 1], q, uv: uvs[a[i + 2] >> 3] });
    } return R.staticTiles(out, tint);
  };
  L.gpu = { Tiles: layer(L.layers.Tiles, [1, 1, 1, 1]), Back: layer(L.layers.Back, [.557, .557, .557, 1]), Ungrabbable: layer(L.layers.Ungrabbable, [1, 1, 1, 1]) };
  const P = planck; P.Settings.velocityThreshold = 1; P.Settings.maxTranslation = 100;
  world = new P.World({ x: 0, y: -40 }); L.edges = [];
  for (const kind of ['Tiles', 'Ungrabbable']) {
    const b = world.createBody(); b.kind = kind;
    for (const p of L.paths[kind]) {
      const v = []; for (let i = 0; i < p.length; i += 2) { const q = { x: Math.round(p[i] * 100) / 100, y: Math.round(p[i + 1] * 100) / 100 }, e = v[v.length - 1]; if (!e || Math.hypot(e.x - q.x, e.y - q.y) > .02) v.push(q); }
      if (v.length > 2 && Math.hypot(v[0].x - v[v.length - 1].x, v[0].y - v[v.length - 1].y) < .02) v.pop();
      if (v.length < 3) continue; b.createFixture(new P.Chain(v, true), { friction: 0 });
      v.forEach((a, i) => { const c = v[(i + 1) % v.length]; L.edges.push([a.x, a.y, c.x, c.y]); });
    }
  }
  for (const [x, y] of L.ledges) { boxes.push({ layer: 3, wall: true, x, y, w: 1, h: 1 }, { layer: 6, x, y: y + .4, w: 1, h: .2 }); }
  S.flags = L.flags.map(([x, y, heli]) => { const f = { x, y, heli, t: -1, fx: new Effect(L.fx.flag, burst) }; f.fx.place(x, y, 0); boxes.push({ layer: 3, flag: f, x, y: y + .5, w: 1, h: 2 }); return f; });
  boxes.push(S.pickup = { layer: 3, pickup: true, x: -1, y: 310.69, w: 1, h: 2 });
  S.plant = { layer: 3, wall: true, off: true, x: 0, y: 0, w: 1, h: 3, ang: 0 }; S.plantBar = { layer: 6, off: true, x: 0, y: 0, w: .2, h: 2.5, ang: 0 }; boxes.push(S.plant, S.plantBar);
  player = world.createBody({ type: 'dynamic', bullet: true, fixedRotation: true, allowSleep: false }); playerSize(.7, 1.2);
}
function playerSize(w, h) {
  if (S.pw === w && S.ph === h) return; S.pw = w; S.ph = h; fixtures.forEach(f => player.destroyFixture(f));
  const P = planck, r = w / 2, d = (h - w) / 2, o = { density: 1, friction: 0, restitution: 1 };
  fixtures = d > .001 ? [new P.Circle({ x: 0, y: d }, r), new P.Circle({ x: 0, y: -d }, r), new P.Box(r, d)].map(s => player.createFixture(s, o)) : [player.createFixture(new P.Circle(r), o)];
  player.setMassData({ mass: 1, center: { x: 0, y: 0 }, I: 0 });
}
function boxRay(b, ox, oy, dx, dy, max) {
  const a = b.ang || 0, c = Math.cos(a), s = Math.sin(a), X = ox - b.x, Y = oy - b.y, o = [X * c + Y * s, Y * c - X * s], d = [dx * c + dy * s, dy * c - dx * s], e = [b.w / 2, b.h / 2];
  let t0 = -Infinity, t1 = Infinity, n = [0, 0];
  for (let i = 0; i < 2; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (Math.abs(o[i]) > e[i]) return null; continue; }
    let p = (-e[i] - o[i]) / d[i], q = (e[i] - o[i]) / d[i], g = -1; if (p > q) { [p, q] = [q, p]; g = 1; } if (p > t0) { t0 = p; n = i ? [0, g] : [g, 0]; } t1 = Math.min(t1, q);
  }
  if (t0 > t1 || t1 < 0 || t0 > max) return null;
  if (t0 < 0) return { d: 0, x: ox, y: oy, nx: -dx, ny: -dy, box: b }; // started inside
  return { d: t0, x: ox + dx * t0, y: oy + dy * t0, nx: n[0] * c - n[1] * s, ny: n[0] * s + n[1] * c, box: b };
}
function raycast(ox, oy, dx, dy, max, layers, hitPlayer) {
  const l = Math.hypot(dx, dy); if (!l) return null; dx /= l; dy /= l; let best = null;
  world.rayCast({ x: ox, y: oy }, { x: ox + dx * max, y: oy + dy * max }, (f, p, n, fr) => {
    const isP = f.getBody() === player; if (isP ? !hitPlayer : !layers.includes(3)) return -1;
    best = { d: fr * max, x: p.x, y: p.y, nx: n.x, ny: n.y, player: isP }; return fr;
  });
  for (const b of boxes) if (!b.off && layers.includes(b.layer) && Math.abs(b.y - oy) < max + 4) { const h = boxRay(b, ox, oy, dx, dy, best ? best.d : max); if (h && (!best || h.d < best.d)) best = h; }
  return best;
}
function touchesPlayer(b) { // player capsule against a box
  const a = b.ang || 0, c = Math.cos(a), s = Math.sin(a), p = player.getPosition(), k = Math.max(0, (S.ph - S.pw) / 2);
  for (const o of k ? [-k, 0, k] : [0]) { const X = p.x - b.x, Y = p.y + o - b.y, u = X * c + Y * s, v = Y * c - X * s; if (Math.hypot(Math.max(0, Math.abs(u) - b.w / 2), Math.max(0, Math.abs(v) - b.h / 2)) < S.pw / 2) return true; }
  return false;
}

/* ---------- state ---------- */
const S = {
  time: 0, scale: 1, acc: 0, grabbed: true, grabObj: null, hands: [[0, 0], [0, 0]], cool: 0, kin: false, touching: {}, prev: { x: 0, y: 0 },
  spin: 0, sq: { x: 1, y: 1, over: 1, dir: [0, 1], up: [0, 1], tmp: [0, 0], dif: 0 }, hold: [0, 0], drag: null, stretch: null,
  cam: { x: 0, y: 0, wantY: 0 }, spawn: { x: 0, y: 0 }, trans: false, wipe: null, shakes: [], shake: [0, 0], chroma: .049, exposure: 0, aimW: 0,
  crutch: { has: false, x: -1.07, y: 310.88, thrown: false, aim: null, tween: null, n: [0, 1] },
  heli: { on: false, x: 28, y: 542, vx: 0, vy: 0, want: [0, 0], cool: 0, stay: false, flip: 1 }, music: [.5, 0]
};
const timers = [], stops = [];
const after = (t, fn) => timers.push({ t, fn });
const mouse = { x: .5, y: .5, l: false, r: false, ld: false, lu: false, rd: false, ru: false, reset: false };
const mouseWorld = () => ({ x: S.cam.x + (mouse.x - .5) * 40, y: S.cam.y + (.5 - mouse.y) * 22.5 });
let FX;
function burst(k, x, y) {
  const p = player.getPosition(), dist = Math.hypot(p.x - x, p.y - y), m = k.max ? clamp01((k.max - dist) / k.max) : 0, s = SHAKES[k.shake];
  if (s && m) S.shakes.push({ s, m, f: 0, out: false, n: 0, seed: Math.random() * 1000 });
  S.chroma = Math.max(S.chroma, clamp01(k.chroma * m)); S.exposure = Math.max(S.exposure, k.exposure * m);
  if (Math.abs(x - S.cam.x) <= HALF_W && Math.abs(y - S.cam.y) <= HALF_H && dist < k.stopDist) { stops.push({ t: k.stop, old: S.scale }); S.scale = .1; }
  if (k.snd) Sound.play(k.snd[0], k.snd[1], k.snd[2], 0, k.snd[0] + k.shake);
}
function resetPlayer() {
  Sound.play('HitMed'); player.setLinearVelocity({ x: 0, y: 0 }); S.grabbed = false; player.setPosition(S.spawn); S.prev = { ...S.spawn }; S.trans = true; S.wipe = { t: 0, end: false };
  hold = { ...START, ...world2save(), x: S.spawn.x, y: S.spawn.y, cam: snap(S.spawn.y), hands: [[S.spawn.x, S.spawn.y], [S.spawn.x, S.spawn.y]] }; store();
  after(.34, () => { Object.assign(S.heli, { x: 28, y: 542 }); S.wipe = { t: 0, end: true }; S.trans = false; S.cam.x = 0; S.cam.y = S.cam.wantY = snap(player.getPosition().y); });
}
function hitstop(t) {
  const v = { ...player.getLinearVelocity() }; player.setLinearVelocity({ x: 0, y: 0 }); player.setType('kinematic'); S.kin = true; S.cool = t;
  after(t, () => { S.cool = -1; S.kin = false; player.setType('dynamic'); player.setMassData({ mass: 1, center: { x: 0, y: 0 }, I: 0 }); player.setLinearVelocity(v); });
}
function startGrab(obj) {
  S.grabbed = true; S.grabObj = obj; const p = player.getPosition(), hands = [[0, 0], [0, 0]];
  for (const h of [0, 1]) for (let i = 59; i >= 0; i--) { // the original keeps the last hit of its sweep, so search from the end
    const a = (h ? Math.PI : 0) + (h ? 1 : -1) * i * 6 * Math.PI / 180, r = raycast(p.x, p.y, Math.cos(a), Math.sin(a), 1.5, [3, 6]); if (r) { hands[h] = [r.x, r.y]; break; }
    if (!i) hands[h] = [p.x, p.y];
  }
  S.hands = hands; FX.grab.place(p.x, p.y, 0); FX.grab.play(); playerSize(1.4, 1.8); S.spin = 0; S.sq.up = [0, 1];
}
function bounceFx(nx, ny) { const p = player.getPosition(); FX.bounce.place(p.x, p.y, Math.atan2(ny, nx)); FX.bounce.play(); }

/* ---------- 50 Hz physics ---------- */
function fixedStep() {
  const q = player.getPosition(); S.prev = { x: q.x, y: q.y };
  const v0 = player.getLinearVelocity(), sq = S.sq; sq.dif = Math.hypot(v0.x, v0.y) * 2 - Math.hypot(...sq.tmp); sq.tmp = [lerp(sq.tmp[0], v0.x, .6), lerp(sq.tmp[1], v0.y, .6)];
  const h = S.heli; if (h.on) { const dx = h.want[0] - h.x, dy = h.want[1] - h.y, l = Math.hypot(dx, dy) || 1, f = 10 * STEP * 1.2, d = 1 / (1 + STEP * 2); h.vx = (h.vx + dx / l * f) * d; h.vy = (h.vy + dy / l * f) * d; h.x += h.vx * STEP; h.y += h.vy * STEP; }
  const began = {}, on = c => { const a = c.getFixtureA().getBody(), b = c.getFixtureB().getBody(), o = a === player ? b : a; const n = c.getWorldManifold(null).normal, g = a === player ? -1 : 1; began[o.kind] = [n.x * g, n.y * g]; };
  world.on('begin-contact', on); world.step(STEP, 8, 3); world.off('begin-contact', on);
  const now = { ...began }; for (let e = player.getContactList(); e; e = e.next) if (e.contact.isTouching() && e.other.kind && !now[e.other.kind]) now[e.other.kind] = [0, 1];
  for (const kind of ['Tiles', 'Ungrabbable']) {
    if (!now[kind]) { S.touching[kind] = false; continue; }
    const enter = !S.touching[kind], wall = kind === 'Tiles'; S.touching[kind] = true;
    if (enter) {
      const n = began[kind] || [0, 1];
      if (S.cool > 0 || S.kin) { if (!S.grabbed && !S.kin) { hitstop(.1); bounceFx(...n); } }
      else if (wall) startGrab(null); else if (!S.grabbed) { hitstop(.1); bounceFx(...n); }
    } else if (!(S.cool > 0) && !S.kin && wall) startGrab(null);
    if (S.kin) S.touching = {};
  }
  for (const b of boxes) {
    if (b.layer !== 3) continue; const t = !b.off && Math.abs(b.y - q.y) < 5 && touchesPlayer(b), enter = t && !b.in; b.in = t; if (!enter) continue;
    if (b.wall && S.cool <= -.05) startGrab(b);
    if (b.flag && b.flag.t < 0) { const f = b.flag; f.t = 0; if (f.heli) heliActive(f.heli > 0); f.fx.play(); S.spawn = { x: f.x, y: f.y }; }
    if (b.pickup) { b.off = true; S.crutch.has = true; FX.get.place(S.crutch.x, S.crutch.y, 0); FX.get.play(); Sound.play('BoostStart', .3, 1, 0, 'get'); }
  }
}

/* ---------- helicopter ---------- */
function heliActive(on) { const h = S.heli; if (h.on === on) return; h.on = on; h.id = (h.id || 0) + 1; if (on) shootLoop(h.id); }
function shootLoop(id) {
  const h = S.heli, wait = (t, f) => after(t, () => { if (h.on && h.id === id) f(); });
  wait(2, () => {
    const p = player.getPosition(), old = { x: p.x, y: p.y }; FX.aim.place(old.x, old.y, 0); FX.aim.play(); h.stay = true;
    const shot = i => {
      if (i === 5) { h.stay = false; shootLoop(id); return; }
      const a = Math.atan2(old.y - h.y, old.x - h.x) + rand(-3, 3) * Math.PI / 180, tilt = -h.vx * Math.PI / 180;
      FX.gun.place(h.x - 2.08 * h.flip * Math.cos(tilt), h.y - 2.08 * h.flip * Math.sin(tilt), a); FX.gun.play();
      const r = raycast(h.x, h.y, Math.cos(a), Math.sin(a), 50, [3], true);
      if (r) { FX.heliHit.place(r.x, r.y, 0); FX.heliHit.play(); if (r.player) { resetPlayer(); FX.slowHit.place(r.x, r.y, 0); FX.slowHit.play(); } }
      wait(.07, () => shot(i + 1));
    };
    wait(1, () => shot(0));
  });
}

/* ---------- per-frame logic ---------- */
function updatePlayer(dt) {
  S.cool -= dt; const p = player.getPosition(), m = mouseWorld(), sq = S.sq;
  if (S.grabbed) {
    S.cool = .02; const v = player.getLinearVelocity(), k = 10 * dt, h = S.hands;
    player.setLinearVelocity({ x: lerp(v.x, 7 * ((h[0][0] + h[1][0]) / 2 - p.x), k), y: lerp(v.y, 7 * ((h[0][1] + h[1][1]) / 2 - p.y), k) });
    if (mouse.ld) S.drag = { ...m };
    if (S.drag) {
      const dx = S.drag.x - m.x, dy = S.drag.y - m.y, l = Math.hypot(dx, dy), pow = clamp01(l * .15), n = l > 1e-5 ? [dx / l, dy / l] : [0, 0];
      if (mouse.l) { S.hold = [-n[0] * pow * 1.5, -n[1] * pow * 1.5]; sq.over = 1 - pow * .4; if (l > 1e-5) sq.dir = n; S.aim = l > 1e-5 ? n : [0, 1]; }
      if (mouse.lu) { player.setLinearVelocity({ x: pow * n[0] * 30, y: pow * n[1] * 30 }); S.grabbed = false; S.drag = null; S.aim = null; bounceFx(n[0], n[1]); }
    }
    if (S.grabObj && S.grabObj.off) { S.grabbed = false; S.drag = null; S.aim = null; }
    Sound.stop('Spin');
  } else {
    S.drag = null; S.aim = null; S.hold = [0, 0]; S.spin -= 3000 * dt * Math.PI / 180; playerSize(1.2, 1.2);
    const s = Sound.live.Spin || Sound.play('Spin', .15, 1, 9); if (s) s.s.playbackRate.value = Math.max(.01, S.scale);
  }
  const v = player.getLinearVelocity(), l = Math.hypot(v.x, v.y);
  let tx, ty, k;
  if (!S.grabbed) { sq.up = l > 1e-5 ? [v.x / l, v.y / l] : [0, 1]; const n = Math.min(2, Math.max(.2, 1 + sq.dif * .05)); tx = 1 / (n * .5 + .5); ty = n; k = 20; sq.over = 1; sq.dir = [0, 1]; }
  else { sq.up = sq.dir; tx = 1 / (sq.over * .5 + .5); ty = sq.over; k = 15; }
  sq.x = lerp(sq.x, tx, k * dt); sq.y = lerp(sq.y, ty, k * dt);
}
function updateCrutch(dt) {
  const c = S.crutch; if (!c.has) return; const p = player.getPosition(), m = mouseWorld();
  if (c.tween) { c.tween.t += dt; const f = clamp01(c.tween.t / .02), e = f * (2 - f); c.x = lerp(c.tween.x0, c.tween.x1, e); c.y = lerp(c.tween.y0, c.tween.y1, e); if (f >= 1) c.tween = null; }
  if (c.thrown) { if (mouse.ru) { c.thrown = false; S.plant.off = S.plantBar.off = true; c.n = [0, 1]; c.trail.clear(); } }
  else {
    c.x = lerp(c.x, p.x + 1, 6 * dt); c.y = lerp(c.y, p.y + Math.sin(S.time * 4) * .5, 6 * dt);
    const dx = m.x - p.x, dy = m.y - p.y, l = Math.hypot(dx, dy) || 1;
    if (mouse.r) { if (!c.aim) Sound.play('Die', .4); c.aim = [dx / l, dy / l]; S.aimW = lerp(S.aimW, .5, 50 * dt); c.x = p.x + dx / l * 2; c.y = p.y + dy / l * 2; S.scale = .3; }
    if (mouse.ru && c.aim) {
      c.aim = null; S.aimW = 0; Sound.stop('Die'); S.scale = 1; const h = raycast(p.x, p.y, dx, dy, 35, [3]);
      if (h) {
        FX.throw.place(c.x, c.y, Math.atan2(c.y - h.y, c.x - h.x)); FX.throw.play(); FX.fly.place(c.x, c.y, Math.atan2(c.y - h.y, c.x - h.x) - Math.PI / 2); FX.fly.play();
        const bx = c.x - h.x, by = c.y - h.y, bl = Math.hypot(bx, by) || 1; c.thrown = true; c.n = [bx / bl, by / bl]; c.tween = { t: 0, x0: c.x, y0: c.y, x1: snap(h.x), y1: snap(h.y) }; c.trail.clear();
        after(.02, () => {
          if (!c.thrown) return; c.x = snap(h.x); c.y = snap(h.y); c.tween = null; c.n = [h.nx, h.ny]; FX.fly.place(c.x, c.y); FX.fly.stop(); FX.hit.place(c.x, c.y, Math.atan2(h.ny, h.nx)); FX.hit.play();
          plantCrutches(c.x, c.y, h.nx, h.ny);
        });
      }
    }
  }
  if (c.thrown && c.tween) FX.fly.place(c.x, c.y);
  if (FX.get.ps.length || FX.get.was) FX.get.place(c.x, c.y, 0);
  c.trail.update(c.thrown ? c.x + c.n[0] * 1.07 : c.x, c.thrown ? c.y + c.n[1] * 1.07 : c.y, dt);
}
function updateHeli(dt) {
  const h = S.heli; if (!h.on) return; const p = player.getPosition(); h.cool -= dt;
  if (h.cool < 0 && !h.stay && (Math.hypot(h.x - p.x, h.y - p.y) > 10 || h.cool < -2)) { h.cool = .5; h.want = [p.x + rand(-20, 20), p.y]; }
  h.flip = p.x > h.x ? -1 : 1;
}
function noise(x, seed) { const h = n => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; }, i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; }
function updateCamera(dt, real) {
  const p = player.getPosition(), c = S.cam; if (p.y > c.y) c.wantY = p.y;
  c.x = 0; c.y = snap(lerp(c.y, c.wantY, 6 * dt));
  if ((Math.abs(p.x - c.x) > HALF_W || Math.abs(p.y - c.y) > HALF_H) && !S.trans) resetPlayer();
  if (mouse.reset) resetPlayer();
  const m = S.music; if (S.heli.on) { m[0] = lerp(m[0], 0, dt); m[1] = lerp(m[1], .5, dt); } else { m[0] = lerp(m[0], .5, .5 * dt); m[1] = lerp(m[1], 0, .5 * dt); }
  if (Sound.live.calm) { Sound.live.calm.g.gain.value = m[0]; Sound.live.fast.g.gain.value = m[1]; }
  let sx = 0, sy = 0;
  S.shakes = S.shakes.filter(k => {
    const [rough, fin, fout, ix, iy] = k.s; sx += noise(k.n, k.seed) * k.m * k.f * ix; sy += noise(k.n + 50, k.seed) * k.m * k.f * iy; k.n += dt * rough * k.f;
    if (!k.out) { k.f = fin ? k.f + dt / fin : 1; if (k.f >= 1) { k.f = 1; k.out = true; } } else k.f -= dt / fout; return k.f > 0 || !k.out;
  });
  S.shake = [sx, sy]; S.chroma = lerp(S.chroma, 0, 4 * dt); S.exposure = lerp(S.exposure, 0, 4 * dt); if (S.wipe) S.wipe.t += dt;
}
const list = () => Object.values(FX).concat(S.flags.map(f => f.fx));
function frame(real) {
  let dt = real * S.scale; S.time += dt; S.acc += dt; let n = 0; while (S.acc >= STEP) { S.acc -= STEP; fixedStep(); if (++n > 20) { S.acc = 0; break; } }
  updateCamera(dt); updatePlayer(dt); updateCrutch(dt); updateHeli(dt);
  for (let i = 0; i < timers.length; i++) timers[i].t -= dt; const due = timers.filter(t => t.t <= 0); if (due.length) { timers.splice(0, timers.length, ...timers.filter(t => t.t > 0)); due.forEach(t => t.fn()); }
  for (let i = stops.length - 1; i >= 0; i--) if ((stops[i].t -= real) <= 0) { if (S.scale !== 1) S.scale = stops[i].old; stops.splice(i, 1); }
  if (!stops.length && S.scale === .1) S.scale = 1; // never leave the game stuck in slow motion
  const p = player.getPosition(); FX.grab.place(p.x, p.y); FX.bounce.place(p.x, p.y); S.trail.update(p.x, p.y, dt);
  list().forEach(e => e.update(dt)); S.flags.forEach(f => { if (f.t >= 0) f.t += dt; });
  mouse.ld = mouse.lu = mouse.rd = mouse.ru = mouse.reset = false;
  if ((S.saveIn = (S.saveIn || 0) - real) <= 0) { S.saveIn = .5; saveHere(); }
  updateFlags();
}

/* ---------- saving and the pause menu ---------- */
const SAVE_KEY = 'peak-save-1', START = { v: 1, x: 0, y: 0, cam: 0, spawn: { x: 0, y: 0 }, flags: [], has: false, plant: null, heli: null, hands: [[0, 0], [0, 0]] };
let paused = false, hold = START; // hold = the last place the climber was hanging on
const num = v => typeof v === 'number' && isFinite(v), pair = a => Array.isArray(a) && a.length === 2 && a.every(num);
function store() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(hold)); } catch (e) { } }
function readSave() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY));
    const ok = d && d.v === 1 && [d.x, d.y, d.cam].every(num) && d.spawn && num(d.spawn.x) && num(d.spawn.y) && Array.isArray(d.flags) && Array.isArray(d.hands) && d.hands.length === 2 && d.hands.every(pair)
      && (!d.plant || ([d.plant.x, d.plant.y].every(num) && pair(d.plant.n))) && (!d.heli || pair(d.heli)); return ok ? d : null;
  } catch (e) { return null; }
}
// Everything that is not the climber's position, so a flag or the crutches count at once.
const world2save = () => ({ spawn: { ...S.spawn }, flags: S.flags.flatMap((f, i) => f.t >= 0 ? [i] : []), has: S.crutch.has, heli: S.heli.on ? [S.heli.x, S.heli.y] : null });
function saveHere() {
  if (!S.grabbed || S.trans || S.kin) { hold = { ...hold, ...world2save() }; return store(); }
  const p = player.getPosition(), c = S.crutch; if (Math.abs(p.y - S.cam.y) > HALF_H) return;
  hold = { v: 1, x: p.x, y: p.y, cam: S.cam.y, hands: S.hands, plant: S.grabObj === S.plant && !S.plant.off ? { x: c.x, y: c.y, n: c.n } : null, ...world2save() }; store();
}
function dropInput() { // forget any half-finished drag or crutch aim
  mouse.l = mouse.r = mouse.ld = mouse.lu = mouse.rd = mouse.ru = mouse.reset = false; S.drag = S.aim = null; S.hold = [0, 0]; S.sq.over = 1; S.sq.dir = [0, 1];
  if (S.crutch.aim) { S.crutch.aim = null; S.aimW = 0; S.scale = 1; Sound.stop('Die'); }
}
function plantCrutches(x, y, nx, ny) {
  const a = Math.atan2(ny, nx) - Math.PI / 2, c = S.crutch; c.x = x; c.y = y; c.n = [nx, ny]; c.thrown = true;
  Object.assign(S.plant, { off: false, in: false, x: x + nx * .5, y: y + ny * .5, ang: a }); Object.assign(S.plantBar, { off: false, x, y, ang: a });
}
function restore(d) {
  timers.length = stops.length = 0; dropInput(); heliActive(false); S.scale = 1; S.acc = 0; S.shakes = []; S.chroma = .049; S.exposure = 0; S.kin = S.trans = false; S.wipe = null; S.touching = {}; S.cool = .02;
  list().forEach(function clear(e) { e.ps = []; e.on = e.was = false; e.kids.forEach(clear); });
  player.setType('dynamic'); player.setMassData({ mass: 1, center: { x: 0, y: 0 }, I: 0 }); player.setPosition({ x: d.x, y: d.y }); player.setLinearVelocity({ x: 0, y: 0 });
  S.prev = { x: d.x, y: d.y }; S.grabbed = true; S.spin = 0; S.hands = d.hands; S.grabObj = null; playerSize(1.4, 1.8); S.trail.clear();
  S.cam.x = 0; S.cam.y = S.cam.wantY = d.cam; S.spawn = { ...d.spawn }; S.flags.forEach((f, i) => { f.t = d.flags.includes(i) ? 0 : -1; }); boxes.forEach(b => { b.in = false; });
  const c = S.crutch; c.has = !!d.has; c.thrown = false; c.tween = null; c.n = [0, 1]; c.trail.clear(); S.pickup.off = c.has; S.plant.off = S.plantBar.off = true; if (c.has) { c.x = d.x + 1; c.y = d.y; } else { c.x = -1.07; c.y = 310.88; }
  if (d.plant && c.has) { plantCrutches(d.plant.x, d.plant.y, ...d.plant.n); S.plant.in = true; S.grabObj = S.plant; }
  Object.assign(S.heli, { x: d.heli ? d.heli[0] : 28, y: d.heli ? d.heli[1] : 542, vx: 0, vy: 0, cool: 0, stay: false }); if (d.heli) heliActive(true);
  hold = d;
}
function setPaused(on) {
  if (on === paused || $('menu')) return; paused = on; dropInput(); $('pause').hidden = !on; $('menuBtn').hidden = on; disarm();
  if (Sound.ctx) on ? Sound.ctx.suspend() : Sound.ctx.resume();
  if (on) { saveHere(); $('resume').focus(); } else { $('controls').hidden = true; if (document.activeElement) document.activeElement.blur(); }
}
// Flag count: a number while playing, one little flag per checkpoint in the menus.
const FLAG = '<svg><use href="#flag"/></svg>';
let shown = '';
function updateFlags() {
  const got = S.flags.map(f => f.t >= 0), key = got.join(); if (key === shown) return; const n = got.filter(Boolean).length, total = got.length, first = !shown; shown = key;
  $('hudCount').textContent = n + ' / ' + total; const h = $('hud'); h.classList.remove('pop'); if (!first && n) { void h.offsetWidth; h.classList.add('pop'); }
  document.querySelectorAll('.pips').forEach(p => { if (!p.children.length) p.innerHTML = FLAG.repeat(total); got.forEach((g, i) => p.children[i].classList.toggle('on', g)); });
  document.querySelectorAll('.count').forEach(c => { c.innerHTML = '<b>' + n + '</b> of <b>' + total + '</b> flags reached'; });
}
function disarm() { document.querySelectorAll('.rehike').forEach(b => { b.classList.remove('warn'); b.textContent = 'Rehike'; }); }
function setupMenus() {
  const each = (q, f) => document.querySelectorAll(q).forEach(f), openMenu = () => !$('controls').hidden ? $('controls') : $('menu') || (paused ? $('pause') : null); let from;
  each('.motes', m => { for (let i = 0; i < 16; i++) { const e = document.createElement('i'), t = 9 + Math.random() * 12; e.style.cssText = `left:${Math.random() * 105 - 8}%;animation-duration:${t}s;animation-delay:${-Math.random() * t}s`; m.append(e); } });
  each('.items button', b => { b.addEventListener('pointerenter', () => b.focus({ preventScroll: true })); b.addEventListener('blur', () => { if (b.classList.contains('warn')) disarm(); }); });
  each('.controlsBtn', b => { b.onclick = () => { from = b; $('controls').hidden = false; $('back').focus(); }; });
  const closeControls = () => { $('controls').hidden = true; from.focus(); }; $('back').onclick = closeControls;
  each('.soundBtn', b => { b.onclick = () => Sound.mute(); });
  each('.fullBtn', b => { b.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); }; });
  const rehike = then => e => { const b = e.currentTarget; if (!b.classList.contains('warn')) { b.classList.add('warn'); b.textContent = 'Erase this climb?'; return; } disarm(); restore(START); store(); updateFlags(); then(); };
  $('rehike').onclick = rehike(() => setPaused(false)); $('startRehike').onclick = rehike(() => $('play').click());
  $('resume').onclick = () => setPaused(false); $('toflag').onclick = () => { setPaused(false); resetPlayer(); };
  $('menuBtn').onclick = () => setPaused(true);
  addEventListener('keydown', e => {
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { e.preventDefault(); if (!$('controls').hidden) closeControls(); else setPaused(!paused); return; }
    const step = { ArrowDown: 1, KeyS: 1, ArrowUp: -1, KeyW: -1 }[e.code], m = openMenu(); if (!step || !m) return; e.preventDefault();
    const l = [...m.querySelectorAll('.items button')].filter(b => !b.hidden && !b.disabled), i = l.indexOf(document.activeElement); if (l.length) l[i < 0 ? 0 : (i + step + l.length) % l.length].focus();
  });
  document.addEventListener('fullscreenchange', () => { each('.fullBtn', b => { b.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; }); if (!document.fullscreenElement) setPaused(true); }); // browsers use Esc to leave full screen
  addEventListener('pagehide', () => { if (!$('menu')) saveHere(); });
}

/* ---------- drawing ---------- */
const loop = (t, len, x0, x1) => x0 + (x1 - x0) * ((t % len) / len);
function draw() {
  const cx = snap(S.cam.x + S.shake[0]), cy = snap(S.cam.y + S.shake[1]), cam = { x: cx, y: cy }, a = S.acc / STEP, q = player.getPosition(), px = lerp(S.prev.x, q.x, a), py = lerp(S.prev.y, q.y, a), t = S.time;
  sprite(-300, 'Background', cx, cy - .93, { c: [1, 1, 1, .525] });
  const sun = { x: cx - 9.55, y: cy + 7 }; sprite(-99, 'Circle', sun.x, sun.y, { rx: 2, mode: 1, em: [8, 5.361, 0] });
  for (const [o, n, y, len, x0, x1, w] of [[-50, 'Cloud1', -4.47, 301.8, 7.26, -47.35, 54.6], [-49, 'Cloud2', -7.82, 60, 7.35, -47.38, 54.7], [-50, 'Cloud3', 4.17, 120.2, 6.44, -48.35, 54.7]]) { const x = cx + loop(t, len, x0, x1); sprite(o, n, x, cy + y); sprite(o, n, x + w, cy + y); }
  const lo = Math.floor(cy - 13), hi = Math.ceil(cy + 13); R.tiles(-1, L.gpu.Back, lo, hi); R.tiles(0, L.gpu.Tiles, lo, hi); R.tiles(0, L.gpu.Ungrabbable, lo, hi);
  for (const f of S.flags) if (Math.abs(f.y - cy) < 14) { const k = f.t % .6833; sprite(0, f.t < 0 ? L.flag0 : L.wave[k < .1667 ? 0 : k < .3333 ? 1 : k < .5 ? 2 : 3], f.x, f.y); }
  if (Math.abs(cy - 829) < 40) { const e = 5.83 / 105, w = 360 * e, h = 80 * e, x0 = -9 - 357 * e / 2, y0 = 829 + 32.13 * e - 2 * e; R.quad(0, 'end', 0, [x0, y0, x0 + w, y0, x0 + w, y0 + h, x0, y0 + h], FULL_UV, [1, 1, 1, 1]); }
  if (!S.pickup.off) sprite(0, 's3', -1, 310.69);
  const c = S.crutch; if (c.has) {
    c.trail.draw(R); const [nx, ny] = c.n; if (c.thrown) sprite(1, 's3', c.x, c.y, { rx: ny, ry: -nx, ux: nx, uy: ny, flipY: true }); else sprite(3, 's88', c.x, c.y);
    if (c.aim) { const [ux, uy] = c.aim; sprite(2, 'Triangle', c.x + ux * 2.17, c.y + uy * 2.17, { rx: uy * .58, ry: -ux * .58, ux: ux * 4, uy: uy * 4, c: [.831, .212, .212, 1] }); }
  }
  S.trail.draw(R);
  const sq = S.sq, [ux, uy] = sq.up, bx = px + S.hold[0], by = py + S.hold[1];
  if (S.grabbed) for (const h of S.hands) sprite(1, 's0', h[0], h[1], { flipX: true });
  const r = S.grabbed ? 0 : S.spin, co = Math.cos(r), si = Math.sin(r), ax = [uy * sq.x, -ux * sq.x], ay = [ux * sq.y, uy * sq.y];
  sprite(2, S.grabbed ? 's1' : 's2', bx, by, { rx: ax[0] * co + ay[0] * si, ry: ax[1] * co + ay[1] * si, ux: -ax[0] * si + ay[0] * co, uy: -ax[1] * si + ay[1] * co });
  if (S.grabbed && S.aim) { const [x, y] = S.aim; sprite(1, 'Triangle', px + x * 1.07, py + y * 1.07, { rx: y * .58, ry: -x * .58, ux: x * 1.3, uy: y * 1.3, c: [1, .667, .137, 1] }); }
  const h = S.heli; if (h.on) { const k = -h.vx * Math.PI / 180, u = Math.cos(k), v = Math.sin(k); sprite(3, 's89', h.x, h.y, { rx: u * h.flip, ry: v * h.flip, ux: -v, uy: u }); }
  list().forEach(e => e.draw(R, cam));
  const sh = []; for (const [x0, y0, x1, y1] of L.edges) {
    if (Math.max(y0, y1) < cy - 13 || Math.min(y0, y1) > cy + 13) continue; const k = 60, A = [x0 + (x0 - sun.x) * k, y0 + (y0 - sun.y) * k], B = [x1 + (x1 - sun.x) * k, y1 + (y1 - sun.y) * k];
    sh.push(x0, y0, x1, y1, ...B, x0, y0, ...B, ...A);
  }
  R.render(cam, sun, sh, { chroma: lerp(S.chroma, .293, S.aimW), exposure: S.exposure, aim: S.aimW }); drawWipe();
}
let star, starImg;
function drawWipe() {
  const g = star, w = S.wipe; g.clearRect(0, 0, 960, 540); if (!w) return; const t = Math.min(w.t, 1 / 3), f = t * 3; if (w.end && f >= 1) { S.wipe = null; return; }
  const size = (w.end ? 10000 * (1 - f) : 9000 * f) / 2, y = (w.end ? 0 : -1000) + 1000 * f * f * (3 - 2 * f); g.save(); g.translate(480, 270 - y / 2); g.rotate(-(w.end ? 90 + 90 * f : 90 * f) * Math.PI / 180); g.drawImage(starImg, -size / 2, -size / 2, size, size); g.restore();
}

/* ---------- input ---------- */
function setupInput() {
  const at = e => { const r = $('game').getBoundingClientRect(); mouse.x = (e.clientX - r.left) / r.width; mouse.y = (e.clientY - r.top) / r.height; };
  const down = b => { if (b === 0) { mouse.l = mouse.ld = true; } if (b === 2) { mouse.r = mouse.rd = true; } if (b === 1) mouse.reset = true; };
  const up = b => { if (b === 0 && mouse.l) { mouse.l = false; mouse.lu = true; } if (b === 2 && mouse.r) { mouse.r = false; mouse.ru = true; } };
  addEventListener('mousemove', at); addEventListener('mouseup', e => { at(e); up(e.button); });
  $('stage').addEventListener('mousedown', e => { e.preventDefault(); at(e); down(e.button); });
  addEventListener('contextmenu', e => e.preventDefault()); addEventListener('auxclick', e => e.preventDefault());
  addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) Sound.mute(); if (e.repeat || paused || $('menu')) return; if (e.code === 'KeyR') mouse.reset = true; if (e.code === 'Space') { e.preventDefault(); down(2); } });
  addEventListener('keyup', e => { if (e.code === 'Space') up(2); }); addEventListener('blur', () => { up(0); up(2); });
  const ids = new Map(); // first finger = left button, second finger = crutches
  const st = $('stage'); st.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) { const b = [...ids.values()].includes(0) ? 2 : 0; ids.set(t.identifier, b); at(t); down(b); } }, { passive: false });
  st.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (![...ids.values()].includes(2) || ids.get(t.identifier) === 2) at(t); }, { passive: false });
  const end = e => { for (const t of e.changedTouches) { const b = ids.get(t.identifier); ids.delete(t.identifier); if (b !== undefined) { at(t); up(b); } } }; st.addEventListener('touchend', end); st.addEventListener('touchcancel', end);
}
const image = src => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => j(new Error('Could not load ' + src)); i.src = src; });

async function boot() {
  R = new Renderer($('game')); Sound.init(); const T = ['Circle', 'Triangle', 'circle_02', 'dingbats-366', 'dingbats-489', 'light_03', 'magic_03', 'shape_star_1', 'end'];
  const [lv, sheet, st, ...imgs] = await Promise.all([fetch('assets/level.json').then(r => { if (!r.ok) throw new Error('Could not load the level'); return r.json(); }), image('assets/sheet.png'), image('assets/shape_star_16.png'), ...T.map(n => image('assets/' + n + '.png'))]);
  L = lv; R.addImage('sheet', sheet, true); T.forEach((n, i) => R.addImage(n, imgs[i]));
  starImg = document.createElement('canvas'); starImg.width = starImg.height = 256; const g = starImg.getContext('2d'); g.drawImage(st, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillRect(0, 0, 256, 256);
  $('wipe').width = 960; $('wipe').height = 540; star = $('wipe').getContext('2d');
  const sounds = Promise.all(['BoostStart', 'Chill theme', 'Die', 'Fast theme', 'Grapes', 'Gun', 'HitMed', 'Jump', 'Spin', 'SwordSlash', 'Upgrade', 'WaterHit'].map(n => Sound.load(n).catch(e => console.warn('sound', n, e))));
  buildLevel(); FX = {}; for (const k of ['hit', 'throw', 'fly', 'get', 'grab', 'bounce', 'heliHit', 'slowHit', 'aim', 'gun']) FX[k] = new Effect(L.fx[k], burst);
  S.trail = new Trail(1, [0, .58, 1, .188], 2); S.crutch.trail = new Trail(.5, [.91, .231, .231, 1], 0);
  if (DEBUG) window.peak = { S, mouse, frame, draw, world, get player() { return player; }, raycast, L, resetPlayer, restore, readSave }; const saved = readSave(); if (saved) { restore(saved); } const going = !!saved && (saved.flags.length > 0 || saved.y > 1); updateFlags(); draw(); await sounds; setupInput(); setupMenus();
  const b = $('play'); b.disabled = false; b.textContent = going ? 'Continue' : 'Play'; $('startRehike').hidden = !going; b.focus();
  b.onclick = () => {
    $('menu').remove(); $('hud').hidden = $('menuBtn').hidden = false; b.blur(); if (Sound.ctx) Sound.ctx.resume(); Sound.play('Chill theme', .5, 1, 66, 'calm'); Sound.play('Fast theme', 0, 1, 60, 'fast');
    let last = performance.now(); const tick = now => { const d = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now; try { if (!paused) { frame(d); draw(); } } catch (e) { fail(e); return; } requestAnimationFrame(tick); }; if (!window.peakManual) requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', () => { if (Sound.ctx) document.hidden || paused ? Sound.ctx.suspend() : Sound.ctx.resume(); });
  };
}
function fail(e) { console.error(e); const d = $('error'); d.hidden = false; d.textContent = 'Something went wrong: ' + e.message; }
boot().catch(fail);
