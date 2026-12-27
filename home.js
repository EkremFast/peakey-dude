// The home menu: the game's own mountain, clouds and rock at the game's own pixel size.
'use strict';
const Home = {
  names: ['crag', 'title'],
  async load() { const a = await Promise.all(this.names.map(n => image('assets/home/' + n + '.png'))); this.art = Object.fromEntries(this.names.map((n, i) => [n, a[i]])); },
  start(sheet) {
    this.el = $('menu'); this.cv = $('scene'); this.g = this.cv.getContext('2d'); this.sheet = sheet; this.alive = true; this.t = 0;
    this.flakes = Array.from({ length: 36 }, () => [Math.random(), Math.random(), .4 + Math.random(), Math.random() * 6, Math.random() < .25 ? 2 : 1]);
    this.calm = matchMedia('(prefers-reduced-motion:reduce)').matches; this.el.classList.add('ready'); this.onResize = () => this.layout(); addEventListener('resize', this.onResize); this.layout();
    let last = performance.now(); const tick = now => { if (!this.alive) return; const dt = Math.max(0, Math.min(.1, (now - last) / 1000)); last = now; this.t += this.calm ? 0 : dt; this.draw(dt); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  },
  stop() { this.el.id = ''; this.el.classList.add('leaving'); setTimeout(() => { this.alive = false; removeEventListener('resize', this.onResize); this.el.remove(); }, 400); },
  layout() {
    const dpr = devicePixelRatio || 1, vw = innerWidth, vh = innerHeight, pw = vw * dpr, ph = vh * dpr, wide = vw > vh * 1.1, { title, crag } = this.art;
    // one art pixel is a whole number of screen pixels, so everything stays sharp
    let K = Math.max(1, wide ? Math.min(Math.round(ph / 180), Math.floor(ph / 158)) : Math.floor(Math.min(pw / 172, ph / 270)));
    const k = K / dpr, w = Math.ceil(vw / k), h = Math.ceil(vh / k); Object.assign(this, { w, h, wide }); this.cv.width = w; this.cv.height = h; this.cv.style.width = w * k + 'px'; this.cv.style.height = h * k + 'px'; this.g.imageSmoothingEnabled = false;
    this.el.style.setProperty('--k', k + 'px'); this.el.classList.toggle('wide', wide);
    this.px = Math.round(w * (wide ? .61 : .5)); this.sun = wide ? [Math.round(w * .9), Math.round(h * .17)] : [Math.round(w * .16), h - 146];
    this.tx = wide ? Math.round(w * .025) : Math.round((w - title.width) / 2); this.ty = Math.round(wide ? Math.max(2, h * .035) : h * .03); this.cy = h - crag.height + (wide ? 4 : 18);
    const btns = [...this.el.querySelectorAll('.items button')].filter(b => !b.hidden), top = this.ty + title.height + (wide ? 3 : 8), step = Math.min(20, Math.floor((h - top - 14) / 5)), bw = 110;
    this.step = step; this.spots = btns.map((b, i) => { const x = wide ? this.tx + 16 : Math.round((w - bw) / 2), y = top + i * step; b.style.left = x * k + 'px'; b.style.top = y * k + 'px'; b.style.height = step * k + 'px'; return { b, x, y }; });
    this.el.querySelector('.small').style.left = (wide ? this.tx + 4 : 0) * k + 'px'; this.back = this.makeBack(); this.me = null;
  },
  makeBack() { // sky, mountains and the sun's glow, painted once
    const { w, h, px, sun } = this, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), live = this.g; this.g = g; g.fillStyle = '#4d9be6'; g.fillRect(0, 0, w, h);
    g.globalAlpha = .6; this.sprite('Background', px - 515, h - 172, true); this.sprite('Background', px + 125, h - 172, true); this.sprite('Background', px - 195, h - 172); g.globalAlpha = 1; this.g = live;
    const r = g.createRadialGradient(...sun, 8, ...sun, 90); r.addColorStop(0, 'rgba(255,250,225,.95)'); r.addColorStop(.18, 'rgba(230,248,250,.5)'); r.addColorStop(.5, 'rgba(190,232,255,.16)'); r.addColorStop(1, 'rgba(190,232,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fffff8'; for (let y = -11; y <= 11; y++) { const q = Math.round(Math.sqrt(121 - y * y)); g.fillRect(sun[0] - q, sun[1] + y, q * 2, 1); } return c;
  },
  sprite(n, x, y, flip) { const s = L.sprites[n].r, g = this.g; x = Math.round(x); y = Math.round(y); if (flip) { g.save(); g.translate(x + s[2], y); g.scale(-1, 1); x = y = 0; } g.drawImage(this.sheet, s[0], this.sheet.height - s[1] - s[3], s[2], s[3], x, y, s[2], s[3]); if (flip) g.restore(); },
  draw(dt) {
    const { g, w, h, t, art, wide } = this, drift = (n, from, y, v) => { const s = L.sprites[n].r[2]; let x = Math.round(from - t * v) % s; if (x > 0) x -= s; for (; x < w; x += s) this.sprite(n, x, y); };
    g.drawImage(this.back, 0, 0); drift('Cloud3', wide ? -130 : -250, wide ? -14 : h - 200, 2.5); drift('Cloud2', -60, h - 34, 4); drift('Cloud1', wide ? 10 : -100, h - 68, 1.5);
    if (wide) { const s = g.createLinearGradient(0, 0, w * .42, 0); s.addColorStop(0, 'rgba(50,51,83,.5)'); s.addColorStop(1, 'rgba(50,51,83,0)'); g.fillStyle = s; g.fillRect(0, 0, w, h); }
    g.drawImage(art.crag, w - art.crag.width, this.cy);
    for (const f of this.flakes) { const x = ((f[0] * w + Math.sin(t * .7 + f[3]) * 6 - t * f[2] * 8) % w + w) % w, y = (f[1] * h + t * f[2] * 9) % h; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x | 0, y | 0, 1, 1); }
    g.drawImage(art.title, this.tx, this.ty);
    const pick = this.spots.find(s => s.b === document.activeElement) || this.spots.find(s => s.b === this.last) || this.spots[0]; this.last = pick.b; for (const s of this.spots) s.b.classList.toggle('pick', s === pick);
    // a spinning climber leaps to whichever option is picked
    const goal = [wide ? pick.x - 13 : Math.round(w / 2 - pick.b.firstChild.length * 3.2 - 18), pick.y + Math.round((this.step - 17) / 2)], me = this.me || (this.me = [...goal]), dx = goal[0] - me[0], dy = goal[1] - me[1];
    if (Math.hypot(dx, dy) > 1.5 && !this.calm) { const f = 1 - Math.exp(-14 * dt); me[0] += dx * f; me[1] += dy * f; g.fillStyle = 'rgba(143,211,255,.6)'; g.fillRect(me[0] - dx * .15 + 3 | 0, me[1] - dy * .15 + 6 | 0, 5, 5); g.save(); g.translate(Math.round(me[0]) + 5, Math.round(me[1]) + 8); g.rotate(-Math.floor(t * 20) * Math.PI / 2); this.sprite('s2', -8, -8); g.restore(); }
    else { me[0] = goal[0]; me[1] = goal[1]; this.sprite('s1', me[0], me[1]); }
  }
};
