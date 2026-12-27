// The home menu: a pixel-art scene made from the game's own rock, clouds, flags and climber.
'use strict';
const Home = {
  W: 128, H: 22, // size of one option, in art pixels
  start(sheet) {
    this.el = $('menu'); this.cv = $('scene'); this.g = this.cv.getContext('2d'); this.sheet = sheet; this.alive = true; this.t = 0; this.pop = 0;
    const c = document.createElement('canvas'); c.width = sheet.width; c.height = sheet.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(sheet, 0, 0); this.px = g.getImageData(0, 0, c.width, c.height).data; this.pw = c.width;
    this.title = this.makeTitle(); this.plank = this.stone(this.W, this.H, g => { g.fillRect(1, 0, this.W - 2, this.H); g.fillRect(0, 1, this.W, this.H - 2); }, { snow: 2, dark: .55 });
    this.plankOn = this.stone(this.W, this.H, g => { g.fillRect(1, 0, this.W - 2, this.H); g.fillRect(0, 1, this.W, this.H - 2); }, { snow: 3, dark: .8, warm: true });
    this.flakes = Array.from({ length: 70 }, () => [Math.random(), Math.random(), .4 + Math.random(), Math.random() * 6, Math.random() < .25 ? 2 : 1]);
    this.calm = matchMedia('(prefers-reduced-motion:reduce)').matches; this.el.classList.add('ready'); this.onResize = () => this.layout(); addEventListener('resize', this.onResize); this.layout();
    let last = performance.now(); const tick = now => { if (!this.alive) return; const dt = Math.max(0, Math.min(.1, (now - last) / 1000)); last = now; this.t += this.calm ? 0 : dt; this.draw(dt); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  },
  stop() { this.el.id = ''; this.el.classList.add('leaving'); setTimeout(() => { this.alive = false; removeEventListener('resize', this.onResize); this.el.remove(); }, 400); },
  rnd(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); },
  // Turns any shape into rock: outline and pebbled rim from the edge tile, speckled inside from the middle tile, snow on top.
  stone(w, h, shape, { snow = 3, dark = 1, warm = false, back = false, caps = [] } = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; shape(g);
    const img = g.getImageData(0, 0, w, h), d = img.data, on = new Uint8Array(w * h), dist = new Uint8Array(w * h), R = 8; for (let i = 0; i < w * h; i++) on[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    const at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? (shape.open ? 1 : 0) : on[y * w + x], px = this.px, pw = this.pw;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, o = i * 4; if (!on[i]) { d[o + 3] = 0; continue; }
      let up = R, dn = R, lf = R, rt = R, dg = R; for (let k = 1; k <= R; k++) { if (up === R && !at(x, y - k)) up = k - 1; if (dn === R && !at(x, y + k)) dn = k - 1; if (lf === R && !at(x - k, y)) lf = k - 1; if (rt === R && !at(x + k, y)) rt = k - 1; if (dg === R && (!at(x - k, y - k) || !at(x + k, y - k) || !at(x - k, y + k) || !at(x + k, y + k))) dg = k; }
      const m = Math.min(up, dn, lf, rt, dg); let sx, sy;
      if (back) { sx = 50 + x % 28; sy = 50 + y % 28; }
      else if (m >= 7) { const v = this.rnd(x >> 3, y >> 3) * 8 | 0; let a = x & 7, b = y & 7; if (v & 1) a = 7 - a; if (v & 2) b = 7 - b; if (v & 4) [a, b] = [b, a]; sx = 8 + a; sy = (this.rnd(y >> 3, x >> 3) < .5 ? 40 : 72) + b; }
      else if (m === up) { sx = 8 + x % 8; sy = 32 + m; } else if (m === dn) { sx = 8 + x % 8; sy = 55 - m; } else if (m === lf) { sx = m; sy = 40 + y % 8; } else { sx = 23 - m; sy = 40 + y % 8; }
      const q = (sy * pw + sx) * 4; let r = px[q], G = px[q + 1], b = px[q + 2]; if (px[q + 3] < 128) { r = 46; G = 34; b = 47; }
      const s = back ? .8 : m >= 5 ? shape.open ? .72 + .28 * this.rnd(x >> 4, (y >> 4) + 40) : dark : 1; r *= s; G *= s; b *= s; if (warm && m >= 5) { r = r * 1.1 + 26; G = G * .9 + 6; b = b * .75; }
      if (!back && snow) { // lumpy snow on every upward face, with a blue shaded underside
        const n = snow + Math.round(1.6 * Math.sin(x * .33) + 1.4 * Math.sin(x * .81 + 2)) + (this.rnd(x, 7) < .25 ? 1 : 0);
        let u = up; for (const [cx, cy, cr] of caps) if (y - cy < cr + 4 * Math.abs(((x - cx + 99) % 9) / 4.5 - 1) - Math.abs(x - cx) * .2 && Math.abs(x - cx) < 40) u = 0;
        if (u < n) { const e = u >= n - 1 && u > 0 || (u === 0 && y && rt < 2); [r, G, b] = e ? [155, 184, 222] : [246, 251, 255]; }
      }
      d[o] = r; d[o + 1] = G; d[o + 2] = b; d[o + 3] = 255;
    }
    g.putImageData(img, 0, 0); return c;
  },
  makeTitle() {
    const w = 222, h = 72, poly = (g, p) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
    const face = this.stone(w, h, g => {
      poly(g, [[2, 14], [36, 14], [48, 22], [50, 34], [46, 46], [36, 52], [20, 52], [20, 71], [2, 71]]); // P
      poly(g, [[58, 14], [98, 14], [98, 29], [76, 29], [76, 36], [94, 36], [94, 49], [76, 49], [76, 56], [99, 56], [99, 71], [58, 71]]); // E
      poly(g, [[136, 0], [143, 9], [149, 22], [156, 34], [161, 48], [170, 71], [150, 71], [146, 61], [125, 61], [121, 71], [102, 71], [110, 50], [115, 38], [121, 28], [126, 14]]); // A, a mountain
      poly(g, [[174, 14], [192, 14], [192, 33], [202, 14], [221, 14], [207, 40], [221, 71], [201, 71], [192, 52], [192, 71], [174, 71]]); // K
      g.globalCompositeOperation = 'destination-out'; poly(g, [[20, 28], [32, 28], [32, 38], [20, 38]]); poly(g, [[136, 34], [141, 48], [130, 48]]); g.globalCompositeOperation = 'source-over';
    }, { snow: 4, caps: [[136, 0, 17]] });
    const c = document.createElement('canvas'); c.width = w + 4; c.height = h + 5; const g = c.getContext('2d'), sh = document.createElement('canvas'); sh.width = w; sh.height = h; const s = sh.getContext('2d');
    s.drawImage(face, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = '#1b1424'; s.fillRect(0, 0, w, h); for (let i = 4; i; i--) g.drawImage(sh, i * .75 | 0, i); g.drawImage(face, 0, 0); return c;
  },
  // A cliff on each side and ground along the bottom, with ledges cut out by a simple random walk.
  cliffs(w, h, reach, seed, back) {
    const f = g => {
      for (const side of [0, 1]) { let x = reach; for (let y = -8, i = 0; y < h; i++) { const r = this.rnd(i + side * 50, seed), step = 8 + 8 * Math.floor(r * 3); x = Math.max(8, Math.min(reach * 1.25 + y / h * 24, x + 8 * Math.round((this.rnd(i, seed + side + 3) - .46) * 5))) & ~7; g.fillRect(side ? w - x : 0, y, x, step); y += step; } }
      for (let x = 0, i = 0; x < w; i++) { const n = 8 + 8 * Math.floor(this.rnd(i, seed + 9) * 3), edge = Math.max(0, 1 - Math.min(x, w - x) / (reach + 30)), y = (back ? 26 : 14) + 8 * Math.floor(this.rnd(i, seed + 5) * 2) + edge * 26 & ~1; g.fillRect(x, h - y, n, y); x += n; }
    }; f.open = true; return this.stone(w, h, f, { snow: 3, back });
  },
  layout() {
    const dpr = devicePixelRatio || 1, vw = innerWidth, vh = innerHeight, wide = vh < 480 && vw > vh, btns = [...this.el.querySelectorAll('.items button')].filter(b => !b.hidden), rows = wide ? Math.ceil(btns.length / 2) : 5, need = [wide ? 2 * this.W + 40 : 240, 94 + rows * 25 + 15];
    const K = Math.max(1, Math.floor(Math.min(vw * dpr / need[0], vh * dpr / need[1]))), k = K / dpr, w = Math.ceil(vw / k), h = Math.ceil(vh / k); this.w = w; this.h = h;
    this.cv.width = w; this.cv.height = h; this.cv.style.width = w * k + 'px'; this.cv.style.height = h * k + 'px'; this.el.style.setProperty('--k', k + 'px'); this.g.imageSmoothingEnabled = false;
    const top = Math.round((h - need[1]) * .42), cx = Math.round(w / 2); this.tx = cx - 112; this.ty = top + 15;
    this.spots = btns.map((b, i) => { const r = wide ? i >> 1 : i, lone = wide && i === btns.length - 1 && !(i & 1), x = wide && !lone ? cx + (i & 1 ? 14 : -this.W - 6) : cx - this.W / 2 + (wide ? 4 : 0), y = top + 94 + r * 25; b.style.left = x * k + 'px'; b.style.top = y * k + 'px'; return { b, x, y }; });
    const by = this.el.querySelector('.small'); by.style.top = Math.min(h - 14, top + 94 + rows * 25 + 2) * k + 'px';
    const reach = Math.max(8, Math.min(110, (w - 250) / 2)); this.near = this.cliffs(w, h, reach * .42, 3, false); this.far = this.cliffs(w, h, reach * .78, 11, true); this.me = null;
  },
  sprite(n, x, y, flip) { const s = L.sprites[n].r, g = this.g; x = Math.round(x); y = Math.round(y); if (flip) { g.save(); g.translate(x + s[2], y); g.scale(-1, 1); x = y = 0; } g.drawImage(this.sheet, s[0], this.sheet.height - s[1] - s[3], s[2], s[3], x, y, s[2], s[3]); if (flip) g.restore(); },
  draw(dt) {
    const { g, w, h, t } = this, cx = Math.round(w / 2), hor = h - 4; g.globalAlpha = 1; g.fillStyle = '#4d9be6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(143,211,255,.13)'; g.fillRect(0, h * (.3 + i * .1) | 0, w, h); }
    const low = w > 330 && w < 560 && h > 220, sx = low ? cx - 101 : Math.max(34, cx - 150), sy = low ? this.ty + 100 : Math.max(26, this.ty + 8), // keep the sun clear of the cliffs
      disc = (r, c) => { g.fillStyle = c; for (let y = -r; y <= r; y++) { const q = Math.round(Math.sqrt(r * r - y * y)); g.fillRect(sx - q, sy + y, q * 2, 1); } }; const sun = () => { [40, 31, 23].forEach((r, i) => disc(r + Math.round(Math.sin(t * .8 + i)), 'rgba(255,240,190,.13)')); disc(15, '#ffe9a8'); disc(12, '#fffbe8'); }; if (!low) sun();
    const cloud = (n, y, v, a) => { const s = L.sprites[n].r[2], x = -(t * v % s); g.globalAlpha = a; for (let i = 0; i <= w / s + 1; i++) this.sprite(n, x + i * s, y); g.globalAlpha = 1; };
    cloud('Cloud3', this.ty - 30, 3, .9); g.globalAlpha = .82; this.sprite('Background', cx - 480, hor - 172, true); this.sprite('Background', cx + 160, hor - 172, true); this.sprite('Background', cx - 160, hor - 172); g.globalAlpha = 1;
    if (low) sun(); cloud('Cloud1', hor - 92, 2, .8); cloud('Cloud2', hor - 50, 6, 1); g.drawImage(this.far, 0, 0); g.drawImage(this.near, 0, 0);
    for (const f of this.flakes) { const x = ((f[0] * w + Math.sin(t * .7 + f[3]) * 9 - t * f[2] * 9) % w + w) % w, y = (f[1] * h + t * f[2] * 16) % h; g.fillStyle = f[4] > 1 ? '#fff' : 'rgba(235,245,255,.8)'; g.fillRect(x | 0, y | 0, f[4], f[4]); }
    this.sprite(L.wave[Math.floor(t * 6) % 4], this.tx + 132, this.ty - 14); g.drawImage(this.title, this.tx, this.ty);
    let pick = this.spots.find(s => s.b === document.activeElement); if (!pick) pick = this.spots.find(s => s.b === this.last) || this.spots[0]; this.last = pick.b;
    for (const s of this.spots) { const on = s === pick; g.fillStyle = 'rgba(20,14,30,.55)'; g.fillRect(s.x + 2, s.y + 3, this.W, this.H); g.drawImage(on ? this.plankOn : this.plank, s.x, s.y); s.b.classList.toggle('pick', on); }
    const goal = [pick.x - 9, pick.y + 4], me = this.me || (this.me = [...goal]), dx = goal[0] - me[0], dy = goal[1] - me[1], far = Math.hypot(dx, dy); // the climber leaps to whichever option is picked
    if (far > 1.5 && !this.calm) { const f = 1 - Math.exp(-14 * dt); me[0] += dx * f; me[1] += dy * f; g.fillStyle = 'rgba(77,155,230,.55)'; g.fillRect(me[0] - dx * .15 + 3 | 0, me[1] - dy * .15 + 6 | 0, 5, 5); g.save(); g.translate(Math.round(me[0]) + 5, Math.round(me[1]) + 8); g.rotate(-Math.floor(t * 20) * Math.PI / 2); this.sprite('s2', -8, -8); g.restore(); }
    else { me[0] = goal[0]; me[1] = goal[1]; const b = Math.sin(t * 3) > 0 ? 1 : 0; this.sprite('s1', me[0] - 2, me[1] + b); this.sprite('s0', pick.x - 2, pick.y + 2); this.sprite('s0', pick.x - 2, pick.y + 10); }
  }
};
