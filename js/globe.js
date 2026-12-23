// The picture: a globe of still water, black land, and the real currents drawn as ink that never stops moving.
const R = Math.PI / 180, W = 720, H = 336;
export const v3 = (la, lo) => { const c = Math.cos(la * R); return [c * Math.cos(lo * R), c * Math.sin(lo * R), Math.sin(la * R)]; };

const SEA_FS = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform vec2 size, mid; uniform float rad, dpr; uniform mat3 back; uniform sampler2D coast, zone; uniform float zoneOn, lens; uniform vec3 paper, water, ink;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){
  vec2 p=(gl_FragCoord.xy-mid)/rad; float r=length(p); vec3 c=paper;
  float grain=(h(floor(gl_FragCoord.xy/dpr))-.5)*.014;
  float edge=1.-smoothstep(1.-1.5/rad,1.+1.5/rad,r);
  if(r<1.01){ float z=sqrt(max(0.,1.-r*r)); vec3 g=back*vec3(p,z);
    vec2 uv=vec2(atan(g.y,g.x)/6.2831853+.5, asin(clamp(g.z,-1.,1.))/3.14159265+.5);
    vec3 w=mix(water*.86,water,smoothstep(0.,.75,z)); 
    float d=textureLod(coast,uv,0.).r*12.; // rings of still water round every coast, like dropped ink
    float px=.9/(rad*z*.0157+1.); float a=0.; for(int i=1;i<4;i++){ float k=float(i)*.9; a+=(1.-smoothstep(px*.35,px*1.1,abs(d-k)))*(.30-.08*float(i)); }
    w=mix(w,ink,a*smoothstep(.1,.5,z));
    if(zoneOn>0.){ float t=textureLod(zone,uv,0.).r; w=mix(w,mix(w,paper*.80,.75),zoneOn*(1.-smoothstep(.35,.65,t))); }
    c=mix(c,w,edge*(1.-smoothstep(lens-1.,lens+1.,r*rad))); }
  o=vec4(c+grain,1.); }`;
const QUAD_VS = `#version 300 es
out vec2 q; void main(){ q=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.; gl_Position=vec4(q,0,1); }`;
const LAND_VS = `#version 300 es
in vec2 p; uniform mat3 turn; uniform vec2 size, mid; uniform float rad; out float z;
void main(){ vec2 a=p/182.*0.017453293; vec3 g=turn*vec3(cos(a.y)*cos(a.x),cos(a.y)*sin(a.x),sin(a.y)); z=g.z; vec2 s=g.xy; if(z<0.) s=normalize(s); gl_Position=vec4((mid+s*rad)/size*2.-1.,0,1); }`;
const LAND_FS = `#version 300 es
precision highp float; in float z; out vec4 o; uniform vec3 land; uniform vec2 mid; uniform float lens; void main(){ if(z<-.02) discard; o=vec4(land+(1.-smoothstep(0.,.5,z))*.07,1)*(1.-smoothstep(lens-1.,lens+1.,length(gl_FragCoord.xy-mid))); }`;
const INK_VS = `#version 300 es
precision highp float; uniform highp sampler2D past; uniform mat3 turn; uniform vec2 size, mid; uniform float rad, width; uniform int slot, slots, rows; out float a; out float v;
vec4 at(int i,int k){ int s=(slot-k+slots*4)%slots; return texelFetch(past,ivec2(i%1024,s*rows+i/1024),0); }
void main(){ int k=gl_VertexID>>1; float side=float(gl_VertexID&1)*2.-1.; vec4 n=at(gl_InstanceID,0); int age=int(n.w); k=min(k,max(age-1,0));
  vec4 P=at(gl_InstanceID,k), A=at(gl_InstanceID,max(k-1,0)), B=at(gl_InstanceID,min(k+1,age>k?min(k+1,slots-2):k));
  vec3 p=turn*P.xyz,q=turn*A.xyz,r=turn*B.xyz; vec2 d=q.xy-r.xy; float L=length(d); vec2 t=L>1e-7?vec2(-d.y,d.x)/L:vec2(0); v=fract(n.w);
  float f=float(k)/float(slots-2); float w=width*(.45+1.7*v)*(1.-f*.8); a=(1.-f)*smoothstep(0.,5.,float(age))*smoothstep(.02,.35,p.z)*(.28+.85*v); if(p.z<0.) w=0.;
  gl_Position=vec4((mid+p.xy*rad+t*side*w)/size*2.-1.,0,1); }`;
const INK_FS = `#version 300 es
precision highp float; in float a; in float v; out vec4 o; uniform vec3 ink; uniform vec2 mid; uniform float lens, power; void main(){ o=vec4(ink,1.)*min(a,.95)*power*(1.-smoothstep(lens-1.,lens+1.,length(gl_FragCoord.xy-mid))); }`;

export class Globe {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true }); if (!gl) throw new Error('webgl2');
    this.canvas = canvas; this.lat = 12; this.lon = 62; this.zoom = 1; this.fields = new Map(); this.day = 2.5; this.zoneOn = 0; this.shift = [0, 0]; this.flow = 1;
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
      gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
    this.sea = prog(QUAD_VS, SEA_FS); this.land = prog(LAND_VS, LAND_FS); this.ink = prog(INK_VS, INK_FS);
    this.none = gl.createVertexArray();
    this.coast = this.tex(gl.LINEAR); this.zoneTex = this.tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    gl.bindTexture(gl.TEXTURE_2D, this.coast); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    const small = Math.min(innerWidth, innerHeight) < 600; this.count = small ? 3072 : 7168; this.slots = small ? 24 : 34; this.rows = this.count / 1024;
    this.past = this.tex(gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, this.rows * this.slots, 0, gl.RGBA, gl.FLOAT, null);
    this.row = new Float32Array(this.count * 4); this.slot = 0; this.p = new Float32Array(this.count * 2); this.life = new Float32Array(this.count); this.age = new Uint16Array(this.count); this.tick = 0;
    this.paper = [.925, .929, .906]; this.water = [.835, .886, .871]; this.inkC = [.07, .13, .36]; this.landC = [.055, .058, .066]; this.resize();
  }
  tex(f) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, f === gl.LINEAR ? gl.REPEAT : gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
  resize() { const d = this.dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight; this.w = w; this.h = h; this.canvas.width = w * d; this.canvas.height = h * d; }
  get tall() { return this.w <= 640 || this.w <= 760 && this.h > 520 || this.w <= 900 && this.h >= this.w; }   // stacked, as on a phone
  get lens() { return Math.min(this.w * (this.tall ? .47 : this.w < 780 ? .2 : this.w < 1000 ? .275 : .287), this.h * (this.tall ? this.w > 600 ? .285 : .36 : this.h < 521 ? .4 : .425)); }          // the round window the globe is seen through
  get radius() { return this.lens * this.zoom; }
  get mid() { return [this.w / 2 + this.shift[0], this.h / 2 + this.shift[1]]; }

  setMask(mask) {                                // distance from the coast, for the rings
    const N = W * 360, d = new Float32Array(N).fill(99); this.mask = mask;
    for (let y = 0; y < 360; y++) for (let x = 0; x < W; x++) { const j = Math.round((-90 + y / 2 + 78) * 4), i = (x * 2 + 720) % 1440; if (j < 0 || (j < 672 && !mask[j * 1440 + i])) d[y * W + x] = 0; }
    const go = (y, x, dy, dx, c) => { const a = y + dy; if (a < 0 || a > 359) return; const v = d[a * W + (x + dx + W) % W] + c; if (v < d[y * W + x]) d[y * W + x] = v; };
    for (let pass = 0; pass < 2; pass++) { for (let y = 0; y < 360; y++) { const e = Math.max(.15, Math.cos((y / 2 - 90) * R)) * .5, g = Math.hypot(e, .5); for (let x = 0; x < W; x++) { go(y, x, -1, 0, .5); go(y, x, 0, -1, e); go(y, x, -1, -1, g); go(y, x, -1, 1, g); } }
      for (let y = 359; y >= 0; y--) { const e = Math.max(.15, Math.cos((y / 2 - 90) * R)) * .5, g = Math.hypot(e, .5); for (let x = W - 1; x >= 0; x--) { go(y, x, 1, 0, .5); go(y, x, 0, 1, e); go(y, x, 1, 1, g); go(y, x, 1, -1, g); } } }
    const b = new Float32Array(N); for (let y = 0; y < 360; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const a = y + j; if (a < 0 || a > 359) continue; s += d[a * W + (x + i + W) % W]; n++; } b[y * W + x] = s / n; }
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.coast); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, 360, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(b, v => Math.min(255, v / 12 * 255)));
  }
  setLand(buf) {
    const gl = this.gl, dv = new Uint32Array(buf.buffer.slice(0, 8)), v = new Int16Array(buf.buffer.slice(8, 8 + dv[0] * 4)), i = new Uint32Array(buf.buffer.slice(8 + dv[0] * 4, 8 + dv[0] * 4 + dv[1] * 4));
    this.landVao = gl.createVertexArray(); gl.bindVertexArray(this.landVao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); const l = gl.getAttribLocation(this.land.p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.SHORT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW); this.landN = dv[1]; gl.bindVertexArray(null);
  }
  setZone(fn) {                                  // which water is in play
    const gl = this.gl; this.zoneGoal = fn ? 1 : 0; if (!fn) return; const a = new Uint8Array(360 * 180); for (let y = 0; y < 180; y++) for (let x = 0; x < 360; x++) a[y * 360 + x] = fn(y - 89.5, x - 179.5) ? 255 : 0;
    gl.bindTexture(gl.TEXTURE_2D, this.zoneTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 360, 180, 0, gl.RED, gl.UNSIGNED_BYTE, a);
  }
  // rows of the turning matrix: screen right, screen up, towards the eye
  axes() { const a = this.lat * R, o = this.lon * R, sa = Math.sin(a), ca = Math.cos(a), so = Math.sin(o), co = Math.cos(o); return this.m = [-so, co, 0, -sa * co, -sa * so, ca, ca * co, ca * so, sa]; }
  project(la, lo) { const m = this.m, [x, y, z] = v3(la, lo), r = this.radius, c = this.mid; return [c[0] + r * (m[0] * x + m[1] * y + m[2] * z), c[1] - r * (m[3] * x + m[4] * y + m[5] * z), m[6] * x + m[7] * y + m[8] * z]; }
  unproject(px, py) { const r = this.radius, c = this.mid; if (Math.hypot(px - c[0], py - c[1]) > this.lens) return null; const x = (px - c[0]) / r, y = (c[1] - py) / r, q = x * x + y * y; if (q > 1) return null; const z = Math.sqrt(1 - q), m = this.m, g = [0, 1, 2].map(i => m[i] * x + m[3 + i] * y + m[6 + i] * z); return [Math.asin(g[2]) / R, Math.atan2(g[1], g[0]) / R]; }

  speed(la, lo) {                                // current now, m/s
    const k = Math.max(0, Math.min(144, Math.floor((this.day - 2.5) / 5))), f = (this.day - 2.5) / 5 - k, F = this.fields.get(k) || this.last, G = this.fields.get(k + 1) || F; if (!F) return null; this.last = F;
    const y = (la + 78) * 2, x = ((lo + 360) % 360) * 2, j = Math.max(0, Math.min(H - 2, y | 0)), i = (x | 0) % W, i1 = (i + 1) % W, fy = Math.max(0, Math.min(1, y - j)), fx = x - (x | 0);
    const a = 2 * (j * W + i), b = 2 * (j * W + i1), c = a + 2 * W, d = b + 2 * W, w = (1 - fy) * (1 - fx), w1 = (1 - fy) * fx, w2 = fy * (1 - fx), w3 = fy * fx, g = (q, o) => w * q[a + o] + w1 * q[b + o] + w2 * q[c + o] + w3 * q[d + o];
    return [(g(F, 0) * (1 - f) + g(G, 0) * f) / 1000, (g(F, 1) * (1 - f) + g(G, 1) * f) / 1000];
  }
  wet(la, lo) { const j = Math.round((la + 78) * 4), i = Math.round(((lo + 360) % 360) * 4) % 1440; return j >= 0 && (j > 671 || !!this.mask[j * 1440 + i]); }
  spawn(i) {
    for (let t = 0; t < 12; t++) { let g; { const a = Math.random() * 6.2832, q = Math.sqrt(Math.random()) * Math.min(this.radius, this.lens) * .99, c = this.mid; g = this.unproject(c[0] + q * Math.cos(a), c[1] + q * Math.sin(a)); }
      if (g && this.wet(g[0], g[1])) { this.p[2 * i] = g[0]; this.p[2 * i + 1] = g[1]; break; } }
    this.age[i] = 0; this.life[i] = 90 + Math.random() * 260;
  }
  drift(dt) {                                    // dt: days of sea time this frame
    if (!this.mask || !(this.fields.size || this.last)) return; const K = 86.4 / 6371 / R * dt; const next = ++this.tick % 3 === 0; if (next) this.slot = (this.slot + 1) % this.slots; const m = this.m;
    for (let i = 0; i < this.count; i++) {
      let la = this.p[2 * i], lo = this.p[2 * i + 1]; if (this.life[i]-- <= 0 || !this.wet(la, lo)) { this.spawn(i); la = this.p[2 * i]; lo = this.p[2 * i + 1]; }
      const s = this.speed(la, lo), q = Math.hypot(s[0], s[1]) + 1e-4, e = K * Math.min(3, Math.pow(.3 / q, .45)); la += s[1] * e; lo += s[0] * e / Math.max(.1, Math.cos(la * R)); if (lo > 180) lo -= 360; else if (lo < -180) lo += 360; if (Math.abs(la) > 88) this.life[i] = 0;
      this.p[2 * i] = la; this.p[2 * i + 1] = lo; const c = Math.cos(la * R), x = c * Math.cos(lo * R), y = c * Math.sin(lo * R), z = Math.sin(la * R), o = 4 * i; if (m[6] * x + m[7] * y + m[8] * z < -.05) this.life[i] = Math.min(this.life[i], 4);
      this.row[o] = x; this.row[o + 1] = y; this.row[o + 2] = z; this.row[o + 3] = this.age[i] + Math.min(.98, Math.sqrt(q) * .88); if (next) this.age[i]++;
    }
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.past); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, this.slot * this.rows, 1024, this.rows, gl.RGBA, gl.FLOAT, this.row);
  }
  draw() {
    const gl = this.gl, d = this.dpr, m = this.axes(), r = this.radius * d, c = [this.mid[0] * d, (this.h - this.mid[1]) * d], size = [this.canvas.width, this.canvas.height]; gl.viewport(0, 0, ...size);
    this.zoneOn += ((this.zoneGoal || 0) - this.zoneOn) * .1;
    const turn = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];  // column-major
    const use = q => { gl.useProgram(q.p); gl.uniform2fv(q.u.size, size); gl.uniform2fv(q.u.mid, c); gl.uniform1f(q.u.rad, r); gl.uniform1f(q.u.lens, this.lens * d); return q.u; };
    gl.disable(gl.BLEND); gl.bindVertexArray(this.none); let u = use(this.sea); gl.uniformMatrix3fv(u.back, false, m); gl.uniform1f(u.dpr, d); gl.uniform3fv(u.paper, this.paper); gl.uniform3fv(u.water, this.water); gl.uniform3fv(u.ink, this.inkC); gl.uniform1f(u.zoneOn, this.zoneOn);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.coast); gl.uniform1i(u.coast, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.zoneTex); gl.uniform1i(u.zone, 1); gl.activeTexture(gl.TEXTURE0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.last && this.flow) { u = use(this.ink); gl.uniformMatrix3fv(u.turn, false, turn); gl.bindTexture(gl.TEXTURE_2D, this.past); gl.uniform1i(u.past, 0); gl.uniform1i(u.slot, this.slot); gl.uniform1i(u.slots, this.slots); gl.uniform1i(u.rows, this.rows); gl.uniform1f(u.width, .8 * d * Math.min(1.8, Math.sqrt(this.zoom))); gl.uniform1f(u.power, this.flow); gl.uniform3fv(u.ink, this.inkC); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (this.slots - 1), this.count); }
    if (this.landVao) { u = use(this.land); gl.uniformMatrix3fv(u.turn, false, turn); gl.uniform3fv(u.land, this.landC); gl.bindVertexArray(this.landVao); gl.drawElements(gl.TRIANGLES, this.landN, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); }
  }
}
