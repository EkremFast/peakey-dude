// Plays the game's original particle effects from the settings in assets/level.json.
'use strict';
const rand = (a, b) => a + Math.random() * (b - a);
const curve = (c, t) => { if (!c) return 1; const x = Math.min(Math.max(t, 0), 1) * 16, i = Math.min(x | 0, 15); return c[i] + (c[i + 1] - c[i]) * (x - i); };
const EMISSION = { GlowingParticle: [0, 1.247, 8], GlowingParticleOrange: [8, 2.352, 0], GlowingParticleRed: [8, .15, 0] };
const FULL_UV = [0, 0, 1, 0, 1, 1, 0, 1];
const wobble = (x, y, z) => Math.sin(x * 1.7 + z) * Math.cos(y * 2.3 - z * 1.3) + .5 * Math.sin(y * 3.1 + x * 1.1 + z * 2.1);

class Effect {
  // onBurst fires when particles appear, as the original does for sound, shake and hit-stop.
  constructor(def, onBurst) { this.def = def; this.onBurst = onBurst; this.x = this.y = this.ang = 0; this.ps = []; this.was = false; this.dist = 0; this.n = 0; this.kids = def.kids.map(k => new Effect(k, onBurst)); }
  place(x, y, ang) {
    this.x = x; this.y = y; if (ang !== undefined) this.ang = ang;
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    for (const k of this.kids) { const [a, b] = k.def.pos; k.place(x + a * c - b * s, y + a * s + b * c, this.ang); }
  }
  play() { this.on = true; this.lx = this.x; this.ly = this.y; for (let i = 0; i < this.def.burst; i++) this.emit(this.x, this.y); this.kids.forEach(k => k.play()); }
  stop() { this.on = false; this.kids.forEach(k => k.stop()); }
  emit(x, y) {
    const d = this.def, s = d.shape; let px = 0, py = 0, vx = 0, vy = 0;
    if (s) {
      if (s.type === 10) {
        const a = rand(0, s.arc) * Math.PI / 180, r = s.r * (s.thick ? Math.sqrt(Math.random()) : 1);
        px = Math.cos(a) * s.scale[0]; py = Math.sin(a) * s.scale[1]; const l = Math.hypot(px, py) || 1; vx = px / l; vy = py / l; px *= r; py *= r;
      } else if (s.type === 5) { px = rand(-.5, .5) * s.scale[0]; py = rand(-.5, .5) * s.scale[1]; }
      else vy = 1;
      const a = s.rot * Math.PI / 180, c = Math.cos(a), n = Math.sin(a);
      [px, py] = [px * c - py * n + s.pos[0], px * n + py * c + s.pos[1]]; [vx, vy] = [vx * c - vy * n, vx * n + vy * c];
    }
    const c = Math.cos(this.ang), n = Math.sin(this.ang), v = rand(...d.speed);
    this.ps.push({ x: x + px * c - py * n, y: y + px * n + py * c, vx: (vx * c - vy * n) * v, vy: (vx * n + vy * c) * v, t: 0, life: rand(...d.life), w: rand(...d.size), h: d.sizeY ? rand(...d.sizeY) : 0, r: 0, n: this.n++ });
  }
  update(dt) {
    const d = this.def;
    if (this.on && d.perUnit) {
      const l = Math.hypot(this.x - this.lx, this.y - this.ly), step = 1 / d.perUnit; this.dist += l;
      while (l > 0 && this.dist >= step) { this.dist -= step; const f = 1 - this.dist / l; this.emit(this.lx + (this.x - this.lx) * f, this.ly + (this.y - this.ly) * f); }
      this.lx = this.x; this.ly = this.y;
    }
    let j = 0;
    for (const p of this.ps) {
      if (p.fresh) { p.t += dt; if (p.t >= p.life) continue; } else p.fresh = true;
      const f = p.t / p.life, m = d.speedC ? curve(d.speedC, f) : 1;
      if (d.drag) { const v = Math.hypot(p.vx, p.vy), k = 1 / (1 + d.drag * p.w * curve(d.sizeC, f) * v * dt); p.vx *= k; p.vy *= k; }
      p.x += p.vx * m * dt; p.y += p.vy * m * dt; if (d.spin) p.r += d.spin * dt;
      if (d.noise) { p.x += wobble(p.x * .5, p.y * .5, p.t) * dt; p.y += wobble(p.y * .5 + 9, p.x * .5, p.t) * dt; }
      this.ps[j++] = p;
    }
    this.ps.length = j;
    if (j > 0 && !this.was && d.link) this.onBurst(d.link, this.x, this.y);
    this.was = j > 0;
    this.kids.forEach(k => k.update(dt));
  }
  draw(R, cam) {
    const d = this.def, em = EMISSION[d.mat], mode = em ? 1 : d.mat === 'NonGlowingParticle' ? 2 : 0, tex = d.tex || 'white';
    for (const p of this.ps) {
      const f = p.t / p.life; let w = p.w * curve(d.sizeC, f), h = (p.h || p.w) * curve(d.sizeCY || d.sizeC, f), x = p.x, y = p.y, a = p.r;
      if (d.mode === 1) { const v = Math.hypot(p.vx, p.vy) || 1; h = w; w *= d.len; a = Math.atan2(p.vy, p.vx); x -= p.vx / v * w / 2; y -= p.vy / v * w / 2; }
      else if (d.align === 2) a += this.ang;
      if (d.pivotY) y += d.pivotY * h;
      const reach = (w + h) / 2; if (Math.abs(x - cam.x) > HALF_W + reach || Math.abs(y - cam.y) > HALF_H + reach || w <= 0 || h <= 0) continue;
      const c = Math.cos(a) / 2, s = Math.sin(a) / 2, ax = c * w, ay = s * w, bx = -s * h, by = c * h;
      R.quad(d.order, tex, mode, [x - ax - bx, y - ay - by, x + ax - bx, y + ay - by, x + ax + bx, y + ay + by, x - ax + bx, y - ay + by], FULL_UV,
        [d.color[0], d.color[1], d.color[2], d.color[3] * (d.alphaC ? curve(d.alphaC, f) : 1)], em);
    }
    if (d.ribbons) for (let i = 0; i + d.ribbons < this.ps.length; i++) {
      const p = this.ps[i], q = this.ps[i + d.ribbons]; if (q.n - p.n !== d.ribbons) continue;
      const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, u = p.w * curve(d.sizeC, p.t / p.life) / 2, v = q.w * curve(d.sizeC, q.t / q.life) / 2, nx = -dy / l, ny = dx / l;
      R.quad(d.order, 'white', 2, [p.x - nx * u, p.y - ny * u, q.x - nx * v, q.y - ny * v, q.x + nx * v, q.y + ny * v, p.x + nx * u, p.y + ny * u], FULL_UV, d.color);
    }
    this.kids.forEach(k => k.draw(R, cam));
  }
}

class Trail {
  constructor(width, color, mode) { this.w = width; this.c = color; this.mode = mode; this.pts = []; }
  clear() { this.pts = []; }
  update(x, y, dt) {
    for (const p of this.pts) p.t += dt; while (this.pts.length && this.pts[0].t > .3) this.pts.shift();
    const l = this.pts[this.pts.length - 1]; if (!l || Math.hypot(x - l.x, y - l.y) >= .1) this.pts.push({ x, y, t: 0 }); this.x = x; this.y = y;
  }
  draw(R) {
    const p = this.pts.concat({ x: this.x, y: this.y, t: 0 }); if (p.length < 3) return;
    let total = 0; const at = [0]; for (let i = 1; i < p.length; i++) at.push(total += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y)); if (total < .05) return;
    const side = p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, w = this.w * at[i] / total / 2; return [-(b.y - a.y) / l * w, (b.x - a.x) / l * w]; });
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], [u, v] = side[i - 1], [m, n] = side[i];
      R.quad(0, 'white', this.mode, [a.x - u, a.y - v, b.x - m, b.y - n, b.x + m, b.y + n, a.x + u, a.y + v], FULL_UV, this.c, undefined, 0); }
  }
}
