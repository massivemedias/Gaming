// Moteur de rendu WebGL2 écrit pour ce jeu : aucune librairie, une poignée d'appels de dessin,
// et rien n'est redessiné quand rien ne bouge (batterie).
import { DIRS, opp } from './gen.js';

const PV = 7;                       // sommets par tranche de ruban
const W = .172, HW = .365, HL = .49; // demi-largeur du corps, de la pointe, longueur de la pointe
const TAIL = .3, TIP = .42;
const V = 28;                       // octets par sommet

/* ---------- Petite algèbre ---------- */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qaxis = (x, y, z, t) => { const s = Math.sin(t / 2); return [x * s, y * s, z * s, Math.cos(t / 2)]; };
export const qnorm = q => { const l = Math.hypot(...q); return q.map(v => v / l); };
export const qrot = (q, v) => {
  const [x, y, z, w] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]];
};
export const qslerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map(v => -v); d = -d; }
  if (d > .9995) return qnorm(a.map((v, i) => v + (b[i] - v) * t));
  const o = Math.acos(d), s = Math.sin(o); return a.map((v, i) => (v * Math.sin((1 - t) * o) + b[i] * Math.sin(t * o)) / s);
};
export const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

/* ---------- Trajectoires : ligne centrale échantillonnée sur la surface ---------- */
// Échantillon = [s, px,py,pz, nx,ny,nz, sx,sy,sz]
const ST = 10, EDGE = .16, TURN = .32;
export function makeTrack(g, seq, exitDir) {
  const out = []; let s = 0, last = null;
  const push = (p, n, side) => {
    if (last) { const d = Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]); if (d < 1e-5) return; s += d; }
    last = p; out.push(s, ...p, ...n, ...side);
  };
  const at = (c, d1, a, d2 = 0, b = 0) => {
    const C = g.cells[c], A = DIRS[d1], B = DIRS[d2];
    return [C.px + A[0] * a + B[0] * b, C.py + A[1] * a + B[1] * b, C.pz + A[2] * a + B[2] * b];
  };
  const mids = [];
  for (let k = 0; k < seq.length; k++) {
    const { c, i, o } = seq[k], n = DIRS[g.cells[c].d], prevFold = k && g.nt[seq[k - 1].c * 6 + seq[k - 1].o] !== 0;
    const next = seq[k + 1], fold = next && g.nt[c * 6 + o] !== 0;
    const sI = cross(n, DIRS[i]), sO = cross(n, DIRS[o]);
    push(at(c, i, prevFold ? -.5 + EDGE : -.5), n, sI);
    if (i === o) { mids.push(s + (prevFold ? .5 - EDGE : .5)); }
    else {
      const s0 = s;
      for (let a = 0; a <= 6; a++) {
        const t = a / 6 * Math.PI / 2, u = 1 - Math.sin(t), v = 1 - Math.cos(t), S = Math.sin(t), K = Math.cos(t);
        push(at(c, i, -TURN * u, o, TURN * v), n, [sI[0] * K + sO[0] * S, sI[1] * K + sO[1] * S, sI[2] * K + sO[2] * S]);
      }
      mids.push((s0 + s) / 2 + .09);
    }
    if (fold) {
      const m = DIRS[g.cells[next.c].d], A = at(c, o, .5 - EDGE), C = at(c, o, .5), B = at(next.c, next.i, -.5 + EDGE);
      for (let a = 0; a <= 4; a++) {
        const t = a / 4, u = 1 - t, nn = [0, 1, 2].map(j => n[j] * u + m[j] * t), l = Math.hypot(...nn);
        push([0, 1, 2].map(j => u * u * A[j] + 2 * u * t * C[j] + t * t * B[j]), nn.map(x => x / l), sO);
      }
    } else push(at(c, o, .5), n, sO);
  }
  const end = seq[seq.length - 1], edge = s;
  if (exitDir !== undefined) { // envol : ligne droite qui se soulève un peu
    const n = DIRS[g.cells[end.c].d], D = DIRS[end.o], b = at(end.c, end.o, .5), side = cross(n, D);
    for (const d of [1, 2, 4, 7, 11, 17, 26]) { const l = d * d * .012; push([0, 1, 2].map(j => b[j] + D[j] * d + n[j] * l), n, side); }
  }
  return { a: new Float32Array(out), n: out.length / ST, mids, edge, end: s };
}
export function trackAt(T, s, o) {
  const a = T.a; let lo = 0, hi = T.n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m * ST] <= s) lo = m; else hi = m; }
  const i = lo * ST, j = hi * ST, t = Math.max(0, Math.min(1, (s - a[i]) / (a[j] - a[i] || 1)));
  for (let k = 0; k < 9; k++) o[k] = a[i + 1 + k] + (a[j + 1 + k] - a[i + 1 + k]) * t;
  return o;
}
function maxWindow(T, len) {
  let m = 0, j = 0; for (let i = 0; i < T.n; i++) { while (T.a[i * ST] - T.a[j * ST] > len) j++; m = Math.max(m, i - j + 1); } return m;
}

/* ---------- Nuanceurs ---------- */
const HEAD = `#version 300 es
precision highp float;`;
const XF = `uniform vec4 uQ; uniform vec3 uC; uniform vec4 uCam; uniform vec4 uP; uniform float uS;
vec3 rot(vec3 v){return v+2.*cross(uQ.xyz,cross(uQ.xyz,v)+uQ.w*v);}
vec3 view(vec3 p){return rot((p-uC)*uS)+vec3(uCam.xy,-uCam.z);}
vec4 proj(vec3 v){return vec4(v.x*uP.x,v.y*uP.y,v.z*uP.z+uP.w,-v.z);}`;

const ARROW_V = `${HEAD}${XF}
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aS; layout(location=3) in float aW; layout(location=4) in vec4 aCol;
uniform float uRise; out vec3 vN; out vec3 vV; out vec4 vC; out float vH;
const vec2 PR[7]=vec2[7](vec2(1.,0.),vec2(.97,.62),vec2(.74,.93),vec2(0.,1.),vec2(-.74,.93),vec2(-.97,.62),vec2(-1.,0.));
const vec2 PN[7]=vec2[7](vec2(1.,.0),vec2(.88,.47),vec2(.34,.94),vec2(0.,1.),vec2(-.34,.94),vec2(-.88,.47),vec2(-1.,.0));
void main(){ int i=gl_VertexID%7; float h=.15*uRise*min(1.,.35+aW/.172*.65)*(.4+.6*aCol.a);
 vec3 p=aP+aS.xyz*PR[i].x*aW+aN.xyz*(PR[i].y*h+.004);
 vN=rot(normalize(aS.xyz*PN[i].x+aN.xyz*PN[i].y)); vV=view(p); vC=aCol; vH=PR[i].y; gl_Position=proj(vV);}`;
const ARROW_F = `${HEAD} in vec3 vN; in vec3 vV; in vec4 vC; in float vH; out vec4 o; uniform vec3 uL; uniform float uGloss;
void main(){ vec3 n=normalize(vN), v=normalize(-vV), l=normalize(uL); float d=dot(n,l)*.5+.5;
 vec3 c=vC.rgb*(.52+.62*d*d)*mix(.72,1.,vH);
 float s=pow(max(dot(n,normalize(l+v)),0.),48.)*uGloss; float f=pow(1.-max(dot(n,v),0.),3.)*.18;
 o=vec4(c+s+f*mix(vec3(1.),vC.rgb,.5),1.);}`;

const SHADOW_V = `${HEAD}${XF}
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aS; layout(location=3) in float aW; layout(location=4) in vec4 aCol;
uniform float uRise; out float vX; out float vA;
void main(){ int i=gl_VertexID%7; vX=1.-float(i)/3.; float w=aW+.15; vec3 v=view(aP+aS.xyz*vX*w+aN.xyz*.006);
 float f=dot(rot(aN.xyz),normalize(-v)); vA=smoothstep(.0,.2,f)*min(1.,aW/.1)*uRise*aCol.a; v+=vec3(.03,-.06,0.)*uS; gl_Position=proj(v); gl_Position.z-=.0004*gl_Position.w;}`;
const SHADOW_F = `${HEAD} in float vX; in float vA; uniform vec4 uSh; out vec4 o; void main(){ float a=1.-abs(vX); a=smoothstep(0.,.8,a); o=vec4(uSh.rgb,uSh.a*a*vA);}`;

// Verre : un quadrilatère par case, les arêtes et le biseau sont calculés dans le nuanceur
const GLASS_V = `${HEAD}${XF}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aT; layout(location=3) in vec4 aE; layout(location=4) in float aR;
uniform float uBurst; out vec2 vU; out vec3 vN; out vec3 vT; out vec3 vB; out vec3 vV; flat out vec4 vE; out float vF;
void main(){ vec2 q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1., gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:-1.); vU=q;
 vec3 b=cross(aN,aT); float k=uBurst, z=1.-k*k; vec3 p=aP+(aT*q.x+b*q.y)*.5*z;
 p+=(aN*(1.+aR*4.)+(aP-uC)*.35*aR)*k*(2.-k)*2.2;
 vN=rot(aN); vT=rot(aT); vB=rot(b); vE=aE; vV=view(p); vF=1.-k; gl_Position=proj(vV);}`;
const GLASS_F = `${HEAD} in vec2 vU; in vec3 vN; in vec3 vT; in vec3 vB; in vec3 vV; flat in vec4 vE; in float vF; out vec4 o;
uniform vec3 uL; uniform vec3 uGlass; uniform vec3 uEdge; uniform vec3 uGold; uniform vec3 uDot; uniform float uAlpha; uniform float uPulse;
// vE : +T, -T, +B, -B ; 0 rien, 1 saillante, 2 dorée, 3 rentrante
void main(){ vec3 n=normalize(vN), v=normalize(-vV); float ndv=dot(n,v); if(ndv<=0.) discard;
 vec4 d=vec4(1.-vU.x,1.+vU.x,1.-vU.y,1.+vU.y)*.5; vec4 conv=step(.5,vE)*step(vE,vec4(2.5)); vec4 au=step(1.5,vE)*step(vE,vec4(2.5)); vec4 conc=step(2.5,vE);
 vec4 bev=(1.-smoothstep(vec4(0.),vec4(.13),d))*conv;
 vec3 m=normalize(n+(vT*(bev.x-bev.y)+vB*(bev.z-bev.w))*.9);
 vec3 l=normalize(uL); float li=dot(m,l)*.5+.5; vec3 c=uGlass*(.66+.36*li);
 float e=max(max(bev.x,bev.y),max(bev.z,bev.w)); c=mix(c,uEdge,e*.55);
 vec4 occ=(1.-smoothstep(vec4(0.),vec4(.5),d))*conc; c*=1.-.28*max(max(occ.x,occ.y),max(occ.z,occ.w));
 float r=length(vU)*.5, w=fwidth(r); c=mix(c,uDot,(1.-smoothstep(.045-w,.045+w,r))*.75);
 float fw=fwidth(vU.x)*.5+fwidth(vU.y)*.5; vec4 gl=(1.-smoothstep(vec4(.13-fw),vec4(.13+fw),d))*au; float gd=max(max(gl.x,gl.y),max(gl.z,gl.w));
 vec3 gc=uGold*(.75+.5*li)*(1.+.12*uPulse); c=mix(c,gc,gd);
 float s=pow(max(dot(m,normalize(l+v)),0.),60.); c+=s*.14;
 float a=mix(uAlpha,.97,max(max(e*.8,gd),pow(1.-ndv,3.)*.8)); o=vec4(c,a*vF);}`;
const DEPTH_F = `${HEAD} in vec3 vN; in vec3 vV; out vec4 o; void main(){ if(dot(vN,-vV)<=0.) discard; o=vec4(0.);}`;

const BG_V = `${HEAD} out vec2 vU; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vU=p; gl_Position=vec4(p,.9999,1.);}`;
const BG_F = `${HEAD} in vec2 vU; out vec4 o; uniform vec3 uA; uniform vec3 uB; uniform vec4 uBlob; uniform float uAsp;
float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){ vec2 p=vec2(vU.x*uAsp,vU.y); float g=smoothstep(1.7,0.,length(p-vec2(0.,.35))); vec3 c=mix(uB,uA,g);
 vec2 q=(p-uBlob.xy)/vec2(uBlob.z,uBlob.z*.22); c*=1.-uBlob.w*exp(-dot(q,q)*1.6); o=vec4(c+(h(gl_FragCoord.xy)-.5)/255.,1.);}`;

const SPR_V = `${HEAD}${XF}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aT; layout(location=3) in vec4 aI; // tuile, taille, à plat, alpha
out vec2 vU; out float vA; void main(){ vec2 q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1., gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:-1.);
 float t=aI.x; vU=(vec2(mod(t,8.),floor(t/8.))+.5+q*vec2(.5,-.5)*.98)/8.; vec3 b=cross(aN,aT); vec3 v;
 if(aI.z>.5){ v=view(aP+(aT*q.y-b*q.x)*aI.y+aN*.012); } else { v=view(aP+aN*.2); v.xy+=q*aI.y*uS; v.z+=.25*uS; }
 float f=dot(rot(aN),normalize(-view(aP))); vA=aI.w*smoothstep(aI.z>.5?.0:.1,aI.z>.5?.1:.3,f); gl_Position=proj(v);}`;
const SPR_F = `${HEAD} in vec2 vU; in float vA; uniform sampler2D uT; out vec4 o; void main(){ vec4 c=texture(uT,vU); if(c.a*vA<.01) discard; o=vec4(c.rgb/max(c.a,.001),c.a*vA);}`;

const PT_V = `${HEAD}${XF} layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; uniform float uPx; out vec4 vC; flat out float vR;
void main(){ vec3 v=view(aP.xyz); gl_Position=proj(v); gl_PointSize=max(1.,uPx*abs(aP.w)*uS/-v.z); vC=aC; vR=aP.w*40.+float(gl_VertexID);}`;
const PT_F = `${HEAD} in vec4 vC; flat in float vR; out vec4 o; void main(){ vec2 p=gl_PointCoord-.5; float c=cos(vR),s=sin(vR); p=mat2(c,-s,s,c)*p; vec2 q=abs(p)-.22; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.08; float a=1.-smoothstep(-.03,.03,d); if(a*vC.a<.02) discard; o=vec4(vC.rgb,vC.a*a);}`;

/* ---------- Moteur ---------- */
export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.dprCap = 2.5; this.lost = false;
    this.q = qnorm(qmul(qaxis(1, 0, 0, .5), qaxis(0, 1, 0, -.65)));
    this.zoom = 1; this.pan = [0, 0]; this.scale = 1; this.rise = 1; this.burst = 0; this.shift = 0; this.pulse = 0; this.glassAlpha = .8;
    this.parts = []; this.level = null; this.badges = [];
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); if (this.level) this.setLevel(this.level, this.poses); this.onrestore?.(); });
    this.init();
  }
  init() {
    const gl = this.gl = this.cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
    if (!gl) throw new Error('WebGL2 absent');
    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h) + s.slice(0, 200)); }
      gl.linkProgram(p); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
      return { p, u };
    };
    this.P = { arrow: prog(ARROW_V, ARROW_F), shadow: prog(SHADOW_V, SHADOW_F), glass: prog(GLASS_V, GLASS_F), depth: prog(GLASS_V, DEPTH_F), bg: prog(BG_V, BG_F), spr: prog(SPR_V, SPR_F), pt: prog(PT_V, PT_F) };
    this.va = {}; this.b = {};
    for (const k of ['arrow', 'glass', 'spr', 'pt', 'bg']) { this.va[k] = gl.createVertexArray(); this.b[k] = gl.createBuffer(); }
    this.b.idx = gl.createBuffer();
    const attr = (i, n, type, norm, stride, off, div) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, stride, off); if (div) gl.vertexAttribDivisor(i, 1); };
    const F = gl.FLOAT, B = gl.BYTE, U = gl.UNSIGNED_BYTE, bind = k => { gl.bindVertexArray(this.va[k]); gl.bindBuffer(gl.ARRAY_BUFFER, this.b[k]); };
    bind('arrow'); attr(0, 3, F, false, V, 0); attr(1, 4, B, true, V, 12); attr(2, 4, B, true, V, 16); attr(3, 1, F, false, V, 20); attr(4, 4, U, true, V, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.b.idx);
    bind('glass'); [3, 3, 3, 4, 1].reduce((o, n, i) => (attr(i, n, F, false, 56, o, 1), o + n * 4), 0);
    bind('spr'); [3, 3, 3, 4].reduce((o, n, i) => (attr(i, n, F, false, 52, o, 1), o + n * 4), 0);
    bind('pt'); attr(0, 4, F, false, 32, 0); attr(1, 4, F, false, 32, 16);
    gl.bindVertexArray(null);
    this.atlas = document.createElement('canvas'); this.atlas.width = this.atlas.height = 1024; this.ax = this.atlas.getContext('2d');
    this.tex = gl.createTexture(); this.tileKey = [];
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.resize(true);
  }
  resize(force) {
    const w = this.cv.clientWidth, h = this.cv.clientHeight, d = Math.min(devicePixelRatio || 1, this.dprCap);
    const W2 = Math.round(w * d), H2 = Math.round(h * d);
    if (!force && this.cv.width === W2 && this.cv.height === H2) return;
    this.cv.width = W2; this.cv.height = H2; this.w = w; this.h = h; this.gl.viewport(0, 0, W2, H2); this.dirty = true;
  }
  setTheme(t) {
    this.T = Object.fromEntries(Object.entries(t.gl).map(([k, v]) => [k, Array.isArray(v) ? v.map(hex) : typeof v === 'string' ? hex(v) : v]));
    this.tileKey = []; this.drawBadges();
    if (this.level) for (let i = 0; i < this.level.arrows.length; i++) this.pose(i);
    this.dirty = true;
  }

  /* --- Chargement d'un niveau --- */
  setLevel(L, poses) {
    const gl = this.gl, g = L.g; this.level = L; this.poses = poses; this.parts = []; this.burst = 0;
    this.center = [g.X / 2, g.Y / 2, g.Z / 2]; this.radius = Math.hypot(g.X, g.Y, g.Z) / 2;
    const a = new Float32Array(g.N * 14);
    g.cells.forEach((c, i) => {
      const n = DIRS[c.d], t = (c.d + 2) % 6 & ~1, b = cross(n, DIRS[t]), bd = DIRS.findIndex(D => D[0] === b[0] && D[1] === b[1] && D[2] === b[2]);
      const E = d => { const k = i * 6 + d; return g.nt[k] === 2 ? 3 : g.nt[k] === 1 ? (g.gold[k] ? 2 : 1) : 0; };
      a.set([c.px, c.py, c.pz, ...n, ...DIRS[t], E(t), E(opp(t)), E(bd), E(opp(bd)), ((i * 7919) % 101) / 101], i * 14);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.glass); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    // Un emplacement par flèche, plus un pour l'aperçu de trajectoire
    let base = 0; this.slots = L.arrows.map((ar, i) => {
      const f = makeTrack(g, [...ar.body, ...ar.ray], ar.exit), len = f.mids[ar.body.length - 1] - f.mids[0] + TAIL + TIP;
      const s = { f, len: ar.body.length, base }; let cap = maxWindow(f, len + .1);
      if (ar.two) { s.b = makeTrack(g, [...ar.body].reverse().map(x => ({ c: x.c, i: opp(x.o), o: opp(x.i) })).concat(ar.two.ray), ar.two.exit); cap = Math.max(cap, maxWindow(s.b, len + .1)); }
      s.cap = cap + 22; base += s.cap; return s;
    });
    this.slots.push({ base, cap: 420 }); base += 420;
    this.buf = new ArrayBuffer(base * PV * V); this.f32 = new Float32Array(this.buf); this.i8 = new Int8Array(this.buf); this.u8 = new Uint8Array(this.buf);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.b.arrow); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    const idx = new Uint32Array(base * (PV - 1) * 6); let k = 0;
    for (const s of this.slots) for (let r = 0; r < s.cap - 1; r++) for (let p = 0; p < PV - 1; p++) {
      const v = (s.base + r) * PV + p; idx[k++] = v; idx[k++] = v + 1; idx[k++] = v + PV; idx[k++] = v + 1; idx[k++] = v + PV + 1; idx[k++] = v + PV;
    }
    this.nIdx = k; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.b.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx.subarray(0, k), gl.STATIC_DRAW);
    for (let i = 0; i < L.arrows.length; i++) this.pose(i);
    this.preview(null); this.dirty = true;
  }

  /* pose = { off, slide, rev, lift, flash, flashCol, dim, gone, thin } ; slide en unités de longueur */
  span(i) {
    const s = this.slots[i], p = this.poses[i], T = p.rev ? s.b : s.f, m = T.mids, o = p.rev ? 0 : p.off;
    return { T, s0: m[o] - TAIL + p.slide, s1: m[o + s.len - 1] + TIP + p.slide };
  }
  dist(i, steps, rev) { // distance entre la tête et la case située `steps` plus loin
    const s = this.slots[i], T = rev ? s.b : s.f, h = (rev ? 0 : this.poses[i].off) + s.len - 1; return T.mids[Math.min(h + steps, T.mids.length - 1)] - T.mids[h];
  }
  pose(i) {
    const p = this.poses[i], ar = this.level.arrows[i];
    if (p.gone) return this.write(i, null);
    const { T, s0, s1 } = this.span(i); let c = this.T.arrows[ar.color];
    const st = this.states?.[i];
    if (st?.ice > 0) c = c.map((v, k) => v * .22 + this.T.ice[k] * .78);
    else if (st?.locked) c = c.map((v, k) => v * .25 + this.T.lock[k] * .75);
    if (p.flash > 0) { const f = p.flash, k = p.flashCol || this.T.bad; c = c.map((v, j) => v + (k[j] - v) * f); }
    if (p.lift > 0) c = c.map(v => v + (1 - v) * .22 * p.lift);
    // S'amincit une fois sortie du cube
    const out = Math.max(0, s0 - T.edge), thin = Math.max(0, 1 - out / 9) * (p.thin ?? 1);
    this.write(i, { T, s0, s1, c, wide: (1 + (p.lift || 0) * .16) * thin, two: !!ar.two, a: 1 });
  }
  write(i, o) {
    const S = this.slots[i], { f32, i8, u8 } = this, start = S.base * PV * V; let n = 0;
    if (!o || o.s1 - o.s0 < .01) f32.fill(0, start / 4, start / 4 + S.cap * PV * 7);
    else {
      const { T, s0, s1, c, wide, two, a } = o, L = s1 - s0, tmp = this._t || (this._t = new Float32Array(9));
      const R = Math.min(255, c[0] * 255), G = Math.min(255, c[1] * 255), B = Math.min(255, c[2] * 255), al = a * 255;
      const emit = (s, w) => {
        if (n >= S.cap) return; trackAt(T, s, tmp); w *= wide;
        const v0 = (S.base + n) * PV * V; f32[v0 / 4] = tmp[0]; f32[v0 / 4 + 1] = tmp[1]; f32[v0 / 4 + 2] = tmp[2];
        for (let k = 0; k < 3; k++) { i8[v0 + 12 + k] = tmp[3 + k] * 127; i8[v0 + 16 + k] = tmp[6 + k] * 127; }
        f32[v0 / 4 + 5] = w; u8[v0 + 24] = R; u8[v0 + 25] = G; u8[v0 + 26] = B; u8[v0 + 27] = al;
        for (let p = 1; p < PV; p++) f32.copyWithin(v0 / 4 + p * 7, v0 / 4, v0 / 4 + 7);
        n++;
      };
      const w0 = o.w || W, hw = o.w ? w0 * 2.6 : HW, hl = o.w ? .3 : HL;
      const headUp = [[0, 0], [0, .02], [.02, .055], [.06, .085], [hl - .05, hw - .02], [hl - .01, hw], [hl + .03, hw - .06], [hl + .035, w0]];
      let from;
      if (two) { for (const [d, w] of headUp) emit(s0 + d, w); from = s0 + hl + .04; }
      else { emit(s0, 0); for (const d of [0, .02, .06, .11, w0]) emit(s0 + d, w0 * Math.sqrt(Math.max(.02, 1 - (1 - d / w0) ** 2))); from = s0 + w0 + .01; }
      const to = s1 - hl - .04, A = T.a; let lo = 0, hi = T.n;
      while (lo < hi) { const m = (lo + hi) >> 1; if (A[m * ST] <= from) lo = m + 1; else hi = m; }
      for (; lo < T.n && A[lo * ST] < to; lo++) emit(A[lo * ST], w0);
      for (let k = headUp.length - 1; k >= 0; k--) emit(s1 - headUp[k][0], headUp[k][1]);
      const lastV = (S.base + n - 1) * PV * 7;
      for (let k = n; k < S.cap; k++) f32.copyWithin((S.base + k) * PV * 7, lastV, lastV + PV * 7);
    }
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.b.arrow);
    gl.bufferSubData(gl.ARRAY_BUFFER, start, this.u8, start, S.cap * PV * V); this.dirty = true;
  }
  preview(o) { // o = { i, steps, rev, ok }
    const k = this.slots.length - 1; if (!o) return this.write(k, null);
    const { T, s1 } = this.span(o.i), s = this.slots[o.i], T2 = o.rev ? s.b : T, h = (o.rev ? 0 : this.poses[o.i].off) + s.len - 1;
    const a = o.rev ? T2.mids[h] + TIP : s1, end = o.ok ? T2.edge + 1.1 : T2.mids[Math.min(h + o.steps, T2.mids.length - 1)] + .45;
    this.write(k, end - a > .2 ? { T: T2, s0: a + .08, s1: end, c: o.ok ? this.T.good : this.T.bad, wide: 1, w: .055, a: 1 } : null);
  }

  /* --- Pastilles et cases spéciales --- */
  setBadges(list) { this.badges = list; this.drawBadges(); }
  drawBadges() {
    if (!this.T) return;
    const gl = this.gl, x = this.ax; let touched = false;
    this.badges.forEach((b, i) => {
      if (i > 63) return; const key = b.kind + b.text; if (this.tileKey[i] === key) return; this.tileKey[i] = key; touched = true;
      const X = i % 8 * 128, Y = (i >> 3) * 128; x.save(); x.clearRect(X, Y, 128, 128); x.beginPath(); x.rect(X, Y, 128, 128); x.clip(); x.translate(X + 64, Y + 64); this.icon(x, b); x.restore();
    });
    if (touched || !this.up) {
      gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); this.up = true;
    }
    const a = new Float32Array(this.badges.length * 13);
    this.badges.forEach((b, i) => a.set([...b.p, ...b.n, ...b.t, i, b.size, b.flat ? 1 : 0, b.alpha ?? 1], i * 13));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.spr); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW); this.dirty = true;
  }
  icon(x, b) {
    const css = c => `rgb(${c.map(v => v * 255 | 0)})`, T = this.T, disc = (bg, ring) => { x.beginPath(); x.arc(0, 0, 54, 0, 7); x.fillStyle = css(ring); x.fill(); x.beginPath(); x.arc(0, 0, 47, 0, 7); x.fillStyle = css(bg); x.fill(); };
    x.lineCap = x.lineJoin = 'round';
    if (b.kind === 'ice' || b.kind === 'bomb') {
      const ice = b.kind === 'ice', hot = !ice && +b.text <= 5; disc(ice ? T.ice : hot ? T.bad : [.13, .13, .16], ice ? [1, 1, 1] : T.gold);
      x.fillStyle = ice ? '#17324a' : '#fff'; x.font = `800 ${b.text.length > 1 ? 56 : 66}px "Radio Canada Big",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(b.text, 0, 5);
    } else if (b.kind === 'lock') {
      disc(T.lock, T.gold); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(0, -10, 14, Math.PI, 0); x.lineTo(14, 2); x.moveTo(-14, -10); x.lineTo(-14, 2); x.stroke(); x.beginPath(); x.roundRect(-23, -2, 46, 32, 7); x.fill();
    } else if (b.kind === 'key') {
      disc(T.gold, [1, 1, 1]); x.strokeStyle = '#2b1d00'; x.lineWidth = 9; x.beginPath(); x.arc(-14, 0, 13, 0, 7); x.moveTo(0, 0); x.lineTo(30, 0); x.lineTo(30, 13); x.moveTo(17, 0); x.lineTo(17, 11); x.stroke();
    } else if (b.kind === 'turn') {
      x.beginPath(); x.roundRect(-56, -56, 112, 112, 24); x.fillStyle = css(T.turn); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 13; x.beginPath(); x.moveTo(-26, 22); x.lineTo(0, -6); x.lineTo(26, 22); x.moveTo(-26, -8); x.lineTo(0, -36); x.lineTo(26, -8); x.stroke();
    } else if (b.kind === 'pad') {
      x.beginPath(); x.roundRect(-56, -56, 112, 112, 24); x.fillStyle = css(T.pad); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.roundRect(-25, -30, 17, 60, 6); x.roundRect(8, -30, 17, 60, 6); x.fill();
    }
  }

  /* --- Particules --- */
  spark(p, dir, col, n, speed = 3, spread = 1.6, size = .16) {
    for (let k = 0; k < n && this.parts.length < 420; k++) {
      const r = () => (Math.random() - .5) * spread * 2;
      this.parts.push({ p: [...p], v: [dir[0] * speed * Math.random() + r(), dir[1] * speed * Math.random() + r(), dir[2] * speed * Math.random() + r()], c: col, z: size * (.5 + Math.random()), t: 0, l: .5 + Math.random() * .6 });
    }
  }
  step(dt) {
    if (!this.parts.length) return false;
    const k = Math.exp(-dt * 2.2);
    for (const q of this.parts) { q.t += dt; for (let j = 0; j < 3; j++) { q.p[j] += q.v[j] * dt; q.v[j] *= k; } }
    this.parts = this.parts.filter(q => q.t < q.l); this.dirty = true; return true;
  }

  /* --- Caméra --- */
  cam() {
    const asp = this.w / this.h, f = 1 / Math.tan(.30), fit = this.radius * 1.01 / Math.sin(Math.atan(Math.tan(.30) * Math.min(1, asp * 1.02)));
    const d = fit / this.zoom; this.camZ = d; this.f = f; this.asp = asp;
    const near = Math.max(.1, d - this.radius * 2.6), far = d + this.radius * 9;
    return { cam: [this.pan[0], this.pan[1] + this.shift * this.radius, d, 0], P: [f / asp, f, -(far + near) / (far - near), -2 * far * near / (far - near)], fit };
  }
  draw() {
    if (this.lost || !this.level || !this.T) return; const gl = this.gl, T = this.T, { cam, P } = this.cam();
    this.dirty = false; gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE);
    const use = o => { gl.useProgram(o.p); const u = o.u; if (u.uQ) { gl.uniform4fv(u.uQ, this.q); gl.uniform3fv(u.uC, this.center); gl.uniform4fv(u.uCam, cam); gl.uniform4fv(u.uP, P); gl.uniform1f(u.uS, this.scale); } if (u.uL) gl.uniform3f(u.uL, -.45, .85, .75); if (u.uRise) gl.uniform1f(u.uRise, this.rise); return u; };
    let u;
    gl.disable(gl.BLEND);
    // flèches
    gl.bindVertexArray(this.va.arrow); u = use(this.P.arrow); gl.uniform1f(u.uGloss, T.gloss); if (this.rise > .01) gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0);
    // fond, derrière tout le reste
    gl.depthMask(false); gl.bindVertexArray(this.va.bg); u = use(this.P.bg); gl.uniform3fv(u.uA, T.bgA); gl.uniform3fv(u.uB, T.bgB); gl.uniform1f(u.uAsp, this.asp);
    const sc = this.f / cam[2]; gl.uniform4f(u.uBlob, cam[0] * sc, (cam[1] - this.radius * 1.25) * sc, this.radius * .95 * sc * this.scale, T.blob * this.scale * (1 - this.burst)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    // verre, puis sa profondeur seule
    if (this.burst < 1) {
      gl.bindVertexArray(this.va.glass); u = use(this.P.glass); gl.uniform1f(u.uBurst, this.burst); gl.uniform3fv(u.uGlass, T.glass); gl.uniform3fv(u.uEdge, T.edge); gl.uniform3fv(u.uGold, T.gold); gl.uniform3fv(u.uDot, T.dot); gl.uniform1f(u.uAlpha, this.glassAlpha); gl.uniform1f(u.uPulse, this.pulse);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.level.g.N);
      if (!this.burst) {
        gl.depthMask(true); gl.colorMask(false, false, false, false); u = use(this.P.depth); gl.uniform1f(u.uBurst, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.level.g.N); gl.colorMask(true, true, true, true); gl.depthMask(false);
        gl.bindVertexArray(this.va.spr); u = use(this.P.spr); gl.bindTexture(gl.TEXTURE_2D, this.tex);
        const flats = this.badges.filter(b => b.flat).length; if (flats) gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, flats);
        gl.bindVertexArray(this.va.arrow); u = use(this.P.shadow); gl.uniform4f(u.uSh, ...T.shadow, T.shadowA); gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0);
        if (this.badges.length > flats) { gl.bindVertexArray(this.va.spr); use(this.P.spr); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.badges.length); }
      }
    }
    if (this.parts.length) {
      const a = new Float32Array(this.parts.length * 8); this.parts.forEach((q, i) => { const k = 1 - q.t / q.l; a.set([...q.p, q.z * (.4 + .6 * k), ...q.c, Math.min(1, k * 2)], i * 8); });
      gl.bindVertexArray(this.va.pt); gl.bindBuffer(gl.ARRAY_BUFFER, this.b.pt); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW); u = use(this.P.pt); gl.uniform1f(u.uPx, this.cv.height * this.f * .5); gl.drawArrays(gl.POINTS, 0, this.parts.length);
    }
    gl.bindVertexArray(null);
  }
  project(p) { // point du modèle vers l'écran, en pixels CSS
    const { cam } = this.cam(), v = qrot(this.q, [0, 1, 2].map(k => (p[k] - this.center[k]) * this.scale)), z = cam[2] - v[2];
    return [(1 + (v[0] + cam[0]) * this.f / this.asp / z) * this.w / 2, (1 - (v[1] + cam[1]) * this.f / z) * this.h / 2, z];
  }
  facing(p, n) { const { cam } = this.cam(), v = qrot(this.q, [0, 1, 2].map(k => p[k] - this.center[k])), m = qrot(this.q, n); return -(m[0] * (v[0] + cam[0]) + m[1] * (v[1] + cam[1]) + m[2] * (v[2] - cam[2])); }

  /* --- Visée : la flèche sous le doigt, sinon la plus proche --- */
  pick(x, y, occ) {
    const { cam } = this.cam(), iq = [-this.q[0], -this.q[1], -this.q[2], this.q[3]], c = this.center;
    const o = qrot(iq, [-cam[0], -cam[1], cam[2]]).map((v, k) => v + c[k]), d = qrot(iq, [(x / this.w * 2 - 1) * this.asp / this.f, (1 - y / this.h * 2) / this.f, -1]);
    const cells = this.level.g.cells; let best = -1, bt = 1e9, hit;
    for (let i = 0; i < cells.length; i++) {
      const q = cells[i], ax = q.d >> 1, s = q.d & 1 ? -1 : 1; if (d[ax] * s >= 0) continue;
      const P = [q.px, q.py, q.pz], t = (P[ax] + s * .1 - o[ax]) / d[ax]; if (t <= 0 || t >= bt) continue;
      const h = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], a = (ax + 1) % 3, b = (ax + 2) % 3;
      if (Math.abs(h[a] - P[a]) <= .5 && Math.abs(h[b] - P[b]) <= .5) { best = i; bt = t; hit = h; }
    }
    if (best >= 0 && occ[best] >= 0) return occ[best];
    // Case vide ou bord du cube : aimantation douce vers la flèche la plus proche à l'écran
    let r = -1, rd = best >= 0 ? 26 : 30;
    for (let i = 0; i < cells.length; i++) {
      const q = cells[i]; if (occ[i] < 0) continue; const P = [q.px, q.py, q.pz];
      if (best >= 0 && (q.d !== cells[best].d || Math.hypot(P[0] - hit[0], P[1] - hit[1], P[2] - hit[2]) > 1.25)) continue;
      if (this.facing(P, DIRS[q.d]) <= 0) continue;
      const s = this.project(P), e = Math.hypot(s[0] - x, s[1] - y); if (e < rd) { rd = e; r = occ[i]; }
    }
    return r;
  }
}
