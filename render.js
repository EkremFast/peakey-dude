// WebGL2 renderer: draws at the game's native 320x180, then bloom, colour and lens effects.
'use strict';
const W = 320, H = 180, HALF_W = 20, HALF_H = 11.25;

class Renderer {
  constructor(canvas) {
    canvas.width = W; canvas.height = H;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) throw new Error('This game needs WebGL 2, which this browser does not support.');
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.tex = {}; this.items = []; this.seq = 0;
    const head = '#version 300 es\nprecision highp float;';
    this.main = this.prog(head + `
      layout(location=0) in vec2 p; layout(location=1) in vec2 t; layout(location=2) in vec4 c;
      uniform vec2 cam; out vec2 uv; out vec4 col;
      void main(){ uv=t; col=c; gl_Position=vec4((p-cam)/vec2(${HALF_W}.,${HALF_H}),0.,1.); }`, head + `
      in vec2 uv; in vec4 col; uniform sampler2D s; uniform int mode; uniform vec3 em; uniform float cut; out vec4 o;
      void main(){ vec4 t=texture(s,uv);
        if(mode==0){ o=t*col; if(o.a<=0.) discard; }
        else if(mode==1){ if(t.a*col.a<.5) discard; o=vec4(t.rgb*col.rgb+em,1.); }
        else { float a=t.a*col.a; if(a<cut) discard; o=vec4(t.rgb+col.rgb,a); } }`);
    const vs = head + `out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
    this.pre = this.prog(vs, head + `in vec2 uv; uniform sampler2D s; out vec4 o;
      void main(){ vec3 c=min(texture(s,uv).rgb,vec3(64.)); float b=max(c.r,max(c.g,c.b));
        float k=clamp(b-.5,0.,1.); k=k*k/2.0001; o=vec4(c*max(b-1.,k)/max(b,1e-4),1.); }`);
    this.blur = this.prog(vs, head + `in vec2 uv; uniform sampler2D s; uniform vec2 d; out vec4 o;
      void main(){ vec3 c=texture(s,uv).rgb*.22702703;
        c+=(texture(s,uv+d*1.38461538).rgb+texture(s,uv-d*1.38461538).rgb)*.31621622;
        c+=(texture(s,uv+d*3.23076923).rgb+texture(s,uv-d*3.23076923).rgb)*.07027027; o=vec4(c,1.); }`);
    this.up = this.prog(vs, head + `in vec2 uv; uniform sampler2D s,lo; out vec4 o;
      void main(){ o=vec4(mix(texture(s,uv).rgb,texture(lo,uv).rgb,.68),1.); }`);
    this.sun = this.prog(vs, head + `in vec2 uv; uniform sampler2D s; uniform vec2 pos; out vec4 o;
      void main(){ float d=length((uv-pos)*vec2(40.,22.5))/42.51;
        o=vec4(vec3(.977,1.,.741)*.08*max(0.,1.-d)*(1.-texture(s,uv).r),0.); }`);
    this.flat = this.prog(head + `layout(location=0) in vec2 p; uniform vec2 cam;
      void main(){ gl_Position=vec4((p-cam)/vec2(${HALF_W}.,${HALF_H}),0.,1.); }`, head + `out vec4 o; void main(){ o=vec4(1.); }`);
    this.final = this.prog(vs, head + `in vec2 uv; uniform sampler2D s,b; uniform float ca,ex,w; out vec4 o;
      void main(){ vec2 c=2.*uv-1.; vec2 d=-c*dot(c,c)*ca*.05/3.;
        vec3 r=vec3(texture(s,uv).r,texture(s,uv+d).g,texture(s,uv+2.*d).b)+texture(b,uv).rgb;
        r*=exp2(ex); r*=mix(vec3(1.),vec3(1.,.1368,.1368),w); r=clamp(r,0.,1.);
        r=mix(vec3(dot(r,vec3(.2126,.7152,.0722))),r,1.-w); o=vec4(r,1.); }`);
    this.vao = gl.createVertexArray(); this.vbo = gl.createBuffer(); this.setupVao(this.vao, this.vbo);
    this.empty = gl.createVertexArray();
    this.shadowVao = gl.createVertexArray(); this.shadowBuf = gl.createBuffer();
    gl.bindVertexArray(this.shadowVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    this.scene = this.target(W, H); this.mask = this.target(W, H);
    this.pyr = []; for (let i = 1; i <= 5; i++) this.pyr.push([this.target(W >> i, H >> i), this.target(W >> i, H >> i), this.target(W >> i, H >> i)]);
    this.tex.white = this.makeTex(new Uint8Array([255, 255, 255, 255]), 1, 1);
  }
  prog(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  setupVao(vao, vbo) {
    const gl = this.gl; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    [[2, 0], [2, 8], [4, 16]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); });
  }
  makeTex(px, w, h) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); return { t, w, h };
  }
  addImage(name, img, pixel) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (!pixel) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, pixel ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, pixel ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex[name] = { t, w: img.width, h: img.height };
  }
  target(w, h) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }
  // Four corners (x,y pairs: bottom-left, bottom-right, top-right, top-left).
  quad(order, tex, mode, q, uv, c, em, cut) {
    this.items.push({ order, seq: this.seq++, tex, mode, q, uv, c, em, cut: cut === undefined ? .5 : cut });
  }
  // Tiles never move, so they live on the GPU sorted by row and only visible rows are drawn.
  staticTiles(tiles, tint) {
    const gl = this.gl, sorted = tiles.slice().sort((a, b) => a.y - b.y), d = new Float32Array(sorted.length * 48), rows = new Map();
    sorted.forEach((t, i) => {
      if (!rows.has(t.y)) rows.set(t.y, i);
      [0, 1, 2, 0, 2, 3].forEach((k, j) => d.set([t.q[k * 2], t.q[k * 2 + 1], t.uv[k * 2], t.uv[k * 2 + 1], ...tint], i * 48 + j * 8));
    });
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(); this.setupVao(vao, vbo); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    const ys = [...rows.keys()], n = sorted.length;
    const at = y => { for (const k of ys) if (k >= y) return rows.get(k); return n; };
    return { vao, range: (a, b) => [at(a), at(b)] };
  }
  tiles(order, layer, y0, y1) { const [a, b] = layer.range(y0, y1); if (b > a) this.items.push({ order, seq: this.seq++, layer, a, b, tex: 'sheet', mode: 0 }); }
  full(prog, dst, texs, set) {
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H);
    gl.useProgram(prog.p); gl.bindVertexArray(this.empty);
    texs.forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(prog.u[n], i); });
    gl.activeTexture(gl.TEXTURE0); if (set) set(prog.u); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  render(cam, sun, shadows, fx) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.f); gl.viewport(0, 0, W, H); gl.clearColor(.302, .608, .902, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.useProgram(this.main.p); gl.uniform2f(this.main.u.cam, cam.x, cam.y); gl.uniform1i(this.main.u.s, 0);
    this.items.sort((a, b) => a.order - b.order || a.seq - b.seq);
    const dyn = this.items.filter(i => !i.layer), buf = new Float32Array(dyn.length * 48);
    dyn.forEach((it, i) => { it.at = i; let k = i * 48; for (const v of [0, 1, 2, 0, 2, 3]) { buf[k++] = it.q[v * 2]; buf[k++] = it.q[v * 2 + 1]; buf[k++] = it.uv[v * 2]; buf[k++] = it.uv[v * 2 + 1]; for (let j = 0; j < 4; j++) buf[k++] = it.c[j]; } });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
    for (let i = 0; i < this.items.length;) {
      const it = this.items[i]; let j = i + 1;
      if (!it.layer) while (j < this.items.length) { const n = this.items[j]; if (n.layer || n.tex !== it.tex || n.mode !== it.mode || n.em !== it.em || n.cut !== it.cut) break; j++; }
      gl.bindTexture(gl.TEXTURE_2D, (this.tex[it.tex] || this.tex.white).t); gl.uniform1i(this.main.u.mode, it.mode);
      const e = it.em || [0, 0, 0]; gl.uniform3f(this.main.u.em, e[0], e[1], e[2]); gl.uniform1f(this.main.u.cut, it.cut || 0);
      if (it.mode === 0) gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else if (it.mode === 1) gl.blendFunc(gl.ONE, gl.ZERO); else gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.bindVertexArray(it.layer ? it.layer.vao : this.vao);
      if (it.layer) gl.drawArrays(gl.TRIANGLES, it.a * 6, (it.b - it.a) * 6); else gl.drawArrays(gl.TRIANGLES, it.at * 6, (j - i) * 6);
      i = j;
    }
    this.items.length = 0; this.seq = 0;
    // Sun rays, blocked by the mountain.
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, this.mask.f); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (shadows.length) {
      gl.useProgram(this.flat.p); gl.uniform2f(this.flat.u.cam, cam.x, cam.y); gl.bindVertexArray(this.shadowVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shadows), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, shadows.length / 2);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    this.full(this.sun, this.scene, [['s', this.mask]], u => gl.uniform2f(u.pos, (sun.x - cam.x) / 40 + .5, (sun.y - cam.y) / 22.5 + .5));
    gl.disable(gl.BLEND);
    // Bloom
    let src = this.scene;
    this.pyr.forEach(([a, b], i) => {
      if (i === 0) { this.full(this.pre, a, [['s', src]]); src = a; }
      else { this.full(this.blur, b, [['s', src]], u => gl.uniform2f(u.d, 1 / a.w, 0)); this.full(this.blur, a, [['s', b]], u => gl.uniform2f(u.d, 0, 1 / a.h)); src = a; }
    });
    let lo = this.pyr[4][0];
    for (let i = 3; i >= 0; i--) { this.full(this.up, this.pyr[i][2], [['s', this.pyr[i][0]], ['lo', lo]]); lo = this.pyr[i][2]; }
    this.full(this.final, null, [['s', this.scene], ['b', lo]], u => { gl.uniform1f(u.ca, fx.chroma); gl.uniform1f(u.ex, fx.exposure); gl.uniform1f(u.w, fx.aim); });
  }
}
