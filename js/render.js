// Moteur de rendu WebGL2 écrit pour ce jeu : aucune librairie, une poignée d'appels de dessin,
// et rien n'est redessiné quand rien ne bouge (batterie).
import { DIRS, opp } from './gen.js';
import { palette } from './orbite.js';

const PV = 7;                       // sommets par tranche de ruban
// Styles de flèche : demi-largeur du corps, de la pointe, longueur de la pointe, relief, matière
export const SKINS = {
  classique: { nom: 'Classique', w: .172, hw: .365, hl: .49, h: .17, k: 0 }, fine: { nom: 'Fine', w: .1, hw: .27, hl: .42, h: .12, k: 0 },
  ruban: { nom: 'Ruban', w: .205, hw: .39, hl: .46, h: .075, k: 1 }, raye: { nom: 'Rayée', w: .175, hw: .37, hl: .48, h: .17, k: 2 },
  bois: { nom: 'Bois', w: .18, hw: .375, hl: .49, h: .14, k: 4 }, perles: { nom: 'Perles', w: .165, hw: .35, hl: .46, h: .19, k: 5 },
  neon: { nom: 'Néon', w: .125, hw: .31, hl: .44, h: .12, k: 3 }, tricot: { nom: 'Tricot', w: .19, hw: .38, hl: .48, h: .16, k: 7 },
  chrome: { nom: 'Chrome', w: .165, hw: .36, hl: .49, h: .18, k: 6 }, cristal: { nom: 'Cristal', w: .175, hw: .37, hl: .5, h: .2, k: 8 },
  ecailles: { nom: 'Écailles', w: .18, hw: .375, hl: .49, h: .17, k: 9 }, paillettes: { nom: 'Paillettes', w: .172, hw: .365, hl: .49, h: .18, k: 10 },
};
const TAIL = .3, TIP = .42;
const V = 32;                       // octets par sommet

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
const ST = 10, EDGE = .2, TURN = .32, BEV = .15, JUMP = .01;
export function makeTrack(g, seq, exitDir, fine = 6) {
  let out = []; const jumps = []; let s = 0, last = null;
  const push = (p, n, side) => {
    if (last) { const d = Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]); if (d < 1e-5) return; s += d; }
    last = p; out.push(s, ...p, ...n, ...side);
  };
  const at = (c, d1, a, d2 = 0, b = 0) => {
    const C = g.cells[c], A = DIRS[d1], B = DIRS[d2];
    return [C.px + A[0] * a + B[0] * b, C.py + A[1] * a + B[1] * b, C.pz + A[2] * a + B[2] * b];
  };
  const mids = [], bend = fine > 4 ? 4 : 3;
  for (let k = 0; k < seq.length; k++) {
    const { c, i, o } = seq[k], n = DIRS[g.cells[c].d], { jump, land } = seq[k], prevFold = k && !land && g.nt[seq[k - 1].c * 6 + seq[k - 1].o] !== 0;
    const next = seq[k + 1], fold = next && !jump && g.nt[c * 6 + o] !== 0;
    const sI = cross(n, DIRS[i]), sO = cross(n, DIRS[o]);
    if (land) { push(at(c, i, 0), n, sI); mids.push(s); }
    else push(at(c, i, prevFold ? -.5 + EDGE : -.5), n, sI);
    if (jump) { push(at(c, i, 0), n, sI); mids.push(s); jumps.push(s); s += JUMP; last = null; continue; }
    if (land) { /* déjà posé au centre */ } else if (i === o) { mids.push(s + (prevFold ? .5 - EDGE : .5)); }
    else {
      const s0 = s;
      for (let a = 0; a <= fine; a++) {
        const t = a / fine * Math.PI / 2, u = 1 - Math.sin(t), v = 1 - Math.cos(t), S = Math.sin(t), K = Math.cos(t);
        push(at(c, i, -TURN * u, o, TURN * v), n, [sI[0] * K + sO[0] * S, sI[1] * K + sO[1] * S, sI[2] * K + sO[2] * S]);
      }
      mids.push((s0 + s) / 2 + .09);
    }
    if (fold) {
      const m = DIRS[g.cells[next.c].d], A = at(c, o, .5 - EDGE), C = at(c, o, .5), B = at(next.c, next.i, -.5 + EDGE);
      for (let a = 0; a <= bend; a++) {
        const t = a / bend, u = 1 - t, nn = [0, 1, 2].map(j => n[j] * u + m[j] * t), l = Math.hypot(...nn);
        push([0, 1, 2].map(j => u * u * A[j] + 2 * u * t * C[j] + t * t * B[j]), nn.map(x => x / l), sO);
      }
    } else push(at(c, o, .5), n, sO);
  }
  const end = seq[seq.length - 1], edge = s;
  if (exitDir !== undefined) { // envol : ligne droite qui se soulève un peu
    const n = DIRS[g.cells[end.c].d], D = DIRS[end.o], b = at(end.c, end.o, .5), side = cross(n, D);
    for (const d of [1, 2, 4, 7, 11, 17, 26]) { const l = d * d * .012; push([0, 1, 2].map(j => b[j] + D[j] * d + n[j] * l), n, side); }
  }
  // Sur une ligne droite, seuls les deux bouts comptent
  const keep = [], N = out.length / ST, same = (i, j) => { for (let k = 4; k < 10; k++) if (Math.abs(out[i * ST + k] - out[j * ST + k]) > 1e-4) return false; return true; };
  for (let i = 0; i < N; i++) {
    if (i && out[i * ST] < edge - .01 && same(i, i - 1) && same(i, i + 1) && !jumps.some(j => Math.abs(out[i * ST] - j) < .02)) continue;
    for (let k = 0; k < ST; k++) keep.push(out[i * ST + k]);
  }
  return { a: new Float32Array(keep), n: keep.length / ST, mids, edge, end: s, jumps };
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
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aS; layout(location=3) in float aW; layout(location=4) in vec4 aCol; layout(location=5) in float aL;
uniform float uRise; uniform vec2 uK; out vec3 vN; out vec3 vV; out vec3 vT; out vec4 vC; out float vH; out float vL; out float vX; out float vQ;
const vec2 PR[7]=vec2[7](vec2(1.,0.),vec2(.97,.62),vec2(.74,.93),vec2(0.,1.),vec2(-.74,.93),vec2(-.97,.62),vec2(-1.,0.));
const vec2 PN[7]=vec2[7](vec2(1.,.0),vec2(.88,.47),vec2(.34,.94),vec2(0.,1.),vec2(-.34,.94),vec2(-.88,.47),vec2(-1.,.0));
void main(){ int i=gl_VertexID%7; float h=uK.y*uRise*min(1.,.4+aW/uK.x*.6)*min(1.,aW/.02);
 vec3 p=aP+aS.xyz*PR[i].x*aW+aN.xyz*(PR[i].y*h+.004);
 vN=rot(normalize(aS.xyz*PN[i].x+aN.xyz*PN[i].y)); vT=rot(cross(aS.xyz,aN.xyz)); vV=view(p); vC=aCol; vH=PR[i].y; vL=aL; vX=PR[i].x*aW/uK.x;
 vQ=0.; for(int j=3;j<i;j++) vQ+=length((PR[j+1]-PR[j])*vec2(aW,h)); for(int j=3;j>i;j--) vQ-=length((PR[j-1]-PR[j])*vec2(aW,h)); gl_Position=proj(vV);}`;
const ENV = `float box(vec3 r){ vec3 q=r/max(r.y,.001); float b=smoothstep(.95,.55,abs(q.x+.35))*smoothstep(.95,.5,abs(q.z-.55)); return r.y>0.?b:0.; }
vec3 lit(vec3 base,vec3 n0,vec3 v,float gloss,vec3 shade,vec3 rough){ vec3 n=normalize(n0+rough); float up=n.y*.5+.5, k=max(dot(n,normalize(vec3(-.55,.62,.62))),0.), side=max(dot(n,normalize(vec3(.9,.1,.3))),0.);
 vec3 c=base*mix(shade,vec3(1.),clamp(.12+.38*up+.62*k+.12*side,0.,1.)); n=n0; vec3 r=reflect(-v,n); float fr=.25+.75*pow(1.-max(dot(n,v),0.),4.);
 return c+(box(r)*.75+max(r.y,0.)*.12)*gloss*fr; }`;
// Grain de la matière : accroché à la surface, donc il tourne avec le cube. Sa finesse suit la distance : toujours net, jamais de taches.
const GRAIN = `uniform sampler2D uN; uniform float uGr;
vec3 grain(vec2 p){ vec2 a=dFdx(p), b=dFdy(p); float l=-log2(512.*uGr*max(sqrt(abs(a.x*b.y-a.y*b.x)),1e-5)), f=fract(l), s=exp2(l-f), e=.5*log2(max(dot(a,a),dot(b,b)))+log2(512.*s);
 return (mix(textureLod(uN,p*s,e).rgb,textureLod(uN,p*s*2.+.37,e+1.).rgb,f)*2.-1.)/sqrt(f*f+(1.-f)*(1.-f)); }`;
const ARROW_F = `${HEAD} in vec3 vN; in vec3 vV; in vec3 vT; in vec4 vC; in float vH; in float vL; in float vX; in float vQ; out vec4 o; uniform float uGloss; uniform float uSkin; ${ENV}${GRAIN}
float hs(vec2 p){ return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1.,0.)),f.x),mix(hs(i+vec2(0.,1.)),hs(i+vec2(1.,1.)),f.x),f.y); }
void main(){ vec3 n=normalize(vN), v=normalize(-vV), c=vC.rgb; float ax=abs(vX), g=uGloss*1.7, dk=1., sp=0.; int k=int(uSkin+.5);
 vec3 t=grain(vec2(vL,vQ)+c.rg*3.), rg=vec3(0.); if(k!=6&&k!=3){ vec3 T=normalize(vT); rg=(T*t.x+cross(n,T)*t.y)*.16; c*=1.+t.z*.135; g*=1.+t.x*.55; }
 if(k==1){ float w=fwidth(vX); float e=smoothstep(.6-w,.6+w,ax)*(1.-smoothstep(.8-w,.8+w,ax)); c=mix(c,mix(c,vec3(1.),.65),e); }
 else if(k==2){ float u=vL*2.1+vX*.24, w=fwidth(u), f=abs(fract(u)-.5); float b=smoothstep(.25-w,.25+w,f); c=mix(c,mix(c,vec3(1.),.74),mix(.5,b,1.-smoothstep(.35,.7,w))); }
 else if(k==3){ float q=1.-smoothstep(.12,.62,ax); vec3 e=c*(.82+.3*vH)+q*(1.05-c)*.85; o=vec4(e,1.); return; }
 else if(k==4){ float a=1.-smoothstep(1.,2.4,fwidth(vX*9.)), id=dot(c,vec3(3.1,5.3,7.7)); float r=.5+.5*sin((vX*1.5+ns(vec2(vL*.8,id))*1.5+ns(vec2(vL*2.1,id+5.))*.3)*7.); c=mix(c,vec3(.74,.47,.27),.42)*1.14; dk=1.08-a*(.52*smoothstep(.3,1.,r)+.36*ns(vec2(vL*.7,vX*10.+id))); g*=.6; }
 else if(k==5){ float u=vL*2.7, w=fwidth(u), p=fract(u)-.5, a=1.-smoothstep(.3,.7,w); n=normalize(n+normalize(vT)*p*2.3*a); dk=1.-.5*a*smoothstep(.3,.5,abs(p)); g*=1.5; }
 else if(k==6){ vec3 r=reflect(-v,n); float s=smoothstep(-.35,.15,r.y)*.55+smoothstep(.2,.75,r.y)*.6; s*=1.-.55*smoothstep(.0,.12,r.y)*(1.-smoothstep(.12,.34,r.y)); vec3 m=mix(c,vec3(1.),.22); o=vec4(m*(.28+s)+box(r)*.5+pow(1.-max(dot(n,v),0.),4.)*.25,1.); return; }
 else if(k==7){ float u=vL*3.4+ax*1.05, w=fwidth(u), a=1.-smoothstep(.35,.8,w), f=abs(fract(u)-.5)*2.; dk=1.-a*(.42*(1.-smoothstep(.0,.55,1.-f))+.3*(1.-smoothstep(.04,.2,ax))); g*=.12; }
 else if(k==8){ n=normalize(floor(n*2.2+.5)+n*.35); float f=pow(1.-max(dot(normalize(vN),v),0.),2.); c=mix(c,mix(c,vec3(1.),.55),f); g*=2.2; dk=.92+.16*step(.5,fract(vL*1.3+vX*.5)); }
 else if(k==9){ vec2 q=vec2(vX*1.5,vL*3.1); float a=1.-smoothstep(.35,.9,fwidth(q.y)), r=floor(q.y); q.x+=mod(r,2.)*.5; float d=length(vec2(fract(q.x)-.5,fract(q.y)*.62)); dk=1.-a*.5*smoothstep(.34,.6,d); c=mix(c,mix(c,vec3(1.),.4),a*(1.-smoothstep(.0,.42,d))); g*=1.3; }
 else if(k==10){ vec2 q=vec2(vL*8.,vX*3.2); float a=1.-smoothstep(.7,1.7,fwidth(q.x)), h=hs(floor(q)), t=fract(h*17.+v.x*3.+v.y*2.3+n.x*.6), e=1.-smoothstep(.28,.5,length(fract(q)-.5)); dk=1.-a*.34*h; sp=a*e*smoothstep(.72,1.,t)*.85; g*=1.3; }
 o=vec4(lit(c,n,v,g,vec3(.42,.42,.5),rg)*mix(.62,1.,smoothstep(0.,.75,vH))*dk+sp*(c*.4+.6),1.);}`;

const SHADOW_V = `${HEAD}${XF}
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aS; layout(location=3) in float aW; layout(location=4) in vec4 aCol;
uniform float uRise; out float vX; out float vA;
void main(){ int i=gl_VertexID%7; vX=1.-float(i)/3.; float w=aW+.15; vec3 v=view(aP+aS.xyz*vX*w+aN.xyz*.006);
 float f=dot(rot(aN.xyz),normalize(-v)); vA=smoothstep(.0,.2,f)*min(1.,aW/.1)*uRise*aCol.a; v+=vec3(.03,-.06,0.)*uS; gl_Position=proj(v); gl_Position.z-=.0004*gl_Position.w;}`;
const SHADOW_F = `${HEAD} in float vX; in float vA; uniform vec4 uSh; out vec4 o; void main(){ float a=1.-abs(vX); a=smoothstep(0.,.8,a); o=vec4(uSh.rgb,uSh.a*a*vA);}`;

// Cube : arêtes et coins réellement arrondis, éclairage satiné
const GLASS_V = `${HEAD}${XF}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU; layout(location=3) in vec4 aE; layout(location=4) in vec3 aC; layout(location=5) in vec4 aM;
uniform float uBurst; out vec2 vU; out vec2 vG; out vec3 vN; out vec3 vF; out vec3 vV; flat out vec4 vE; out float vA;
void main(){ vU=aU; vec3 m=abs(aM.xyz); vG=m.x>.5?aP.yz:m.y>.5?aP.zx:aP.xy; float k=uBurst; vec3 p=mix(aP,aC,k*k); p+=(aM.xyz*(1.+aM.w*4.)+(aC-uC)*.35*aM.w)*k*(2.-k)*2.2;
 vN=rot(aN); vF=rot(aM.xyz); vE=aE; vV=view(p); vA=1.-k; gl_Position=proj(vV);}`;
const GLASS_F = `${HEAD} in vec2 vU; in vec2 vG; in vec3 vN; in vec3 vF; in vec3 vV; flat in vec4 vE; in float vA; out vec4 o; ${ENV}${GRAIN}
uniform vec3 uGlass; uniform vec3 uEdge; uniform vec3 uGold; uniform vec3 uDot; uniform vec3 uShade; uniform float uAlpha; uniform float uGloss;
// vE : +T, -T, +B, -B ; 0 rien, 1 saillante, 2 dorée, 3 rentrante
void main(){ vec3 n=normalize(vN), v=normalize(-vV); float ndv=dot(n,v); if(ndv<=0.) discard;
 vec4 d=vec4(1.-vU.x,1.+vU.x,1.-vU.y,1.+vU.y)*.5; vec4 au=step(1.5,vE)*step(vE,vec4(2.5)), conc=step(2.5,vE);
 float bend=1.-dot(n,normalize(vF)); vec3 base=mix(uGlass,uEdge,smoothstep(.0,.2,bend)*.7);
 float r=length(vU)*.5, w=fwidth(r); base=mix(base,uDot,(1.-smoothstep(.05-w,.05+w,r))*.5);
 float fw=(fwidth(vU.x)+fwidth(vU.y))*.35; vec4 gl=(1.-smoothstep(vec4(.17-fw),vec4(.17+fw),d))*au; float gd=max(max(gl.x,gl.y),max(gl.z,gl.w)); base=mix(base,uGold,gd);
 vec4 oc=(1.-smoothstep(vec4(0.),vec4(.6),d))*conc; float occ=1.-.3*max(max(oc.x,oc.y),max(oc.z,oc.w));
 vec3 t=grain(vG); base*=1.+t.z*.068;
 vec3 c=lit(base,n,v,uGloss*(1.+gd)*(1.+t.x*.7),uShade,t*.07)*occ;
 o=vec4(c,mix(uAlpha,1.,max(gd,smoothstep(.0,.15,bend)))*vA);}`;
const DEPTH_F = `${HEAD} in vec3 vN; in vec3 vV; out vec4 o; void main(){ if(dot(vN,-vV)<=0.) discard; o=vec4(0.);}`;

const BG_V = `${HEAD} out vec2 vU; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vU=p; gl_Position=vec4(p,.9999,1.);}`;
const BG_F = `${HEAD} in vec2 vU; out vec4 o; uniform vec3 uA; uniform vec3 uB; uniform vec4 uBlob; uniform float uAsp; uniform sampler2D uN; uniform float uGr;
float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){ vec2 p=vec2(vU.x*uAsp,vU.y); float g=smoothstep(1.7,0.,length(p-vec2(0.,.35))); vec3 c=mix(uB,uA,g);
 vec2 q=(p-uBlob.xy)/vec2(uBlob.z,uBlob.z*.22); c*=1.-uBlob.w*exp(-dot(q,q)*1.6); float t=texture(uN,gl_FragCoord.xy/512./uGr).b-.5; c+=t*.055*(.3+.7*dot(c,vec3(.3,.6,.1))); o=vec4(c+(h(gl_FragCoord.xy)-.5)/255.,1.);}`;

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

// Cristaux à collectionner : nom, [clair, moyen, reflet]
export const GEMS = [['Quartz rose', ['#ff9fc0', '#e8558c', '#ffd9e6']], ['Émeraude', ['#4fd69c', '#119a63', '#c3f6df']], ['Saphir', ['#6aa8ff', '#2461d8', '#d2e4ff']], ['Ambre', ['#ffc04d', '#e08a00', '#ffebc2']], ['Améthyste', ['#b98bff', '#7a3fe0', '#e6d8ff']], ['Rubis', ['#ff6b6b', '#c81e3a', '#ffd0d0']], ['Aigue-marine', ['#74e4ec', '#1f9fb0', '#d9fbff']], ['Obsidienne', ['#6b6f86', '#24263a', '#c9ccdd']]];

/* ---------- Grain ---------- */
// Bruit fin qui se répète sans couture
const NN = 512; let noiseData = null;
function noise() {
  if (noiseData) return noiseData; const h = new Float32Array(NN * NN); let s = 7; const rnd = () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 1013904223 | 0; return (s >>> 8 & 65535) / 65535 - .5; };
  for (const z of [1, 2]) {
    const m = NN / z, g = Float32Array.from({ length: m * m }, rnd);
    for (let y = 0; y < NN; y++) { const v = y / z, y0 = v | 0, fy = v - y0, r0 = y0 * m, r1 = (y0 + 1) % m * m; for (let x = 0; x < NN; x++) { const u = x / z, x0 = u | 0, fx = u - x0, x1 = (x0 + 1) % m; h[y * NN + x] += (z > 1 ? .7 : 1) * ((g[r0 + x0] * (1 - fx) + g[r0 + x1] * fx) * (1 - fy) + (g[r1 + x0] * (1 - fx) + g[r1 + x1] * fx) * fy); } }
  }
  const d = noiseData = new Uint8Array(NN * NN * 4), at = (x, y) => Math.max(0, Math.min(255, 128 + h[(y & NN - 1) * NN + (x & NN - 1)] * 150));
  for (let y = 0, o = 0; y < NN; y++) for (let x = 0; x < NN; x++, o += 4) { d[o] = at(x + 171, y + 67); d[o + 1] = at(x + 313, y + 401); d[o + 2] = at(x, y); d[o + 3] = 255; }
  return d;
}

/* ---------- Le nom, dessiné en traits : « dedalo » ---------- */
const WORD = { w: .2, hw: .47, hl: .6, h: .22 }, BAR = .6; let WORDW = 0;
function stroke(pts, z = 0, zz = 0) { // ligne de points à plat, avec tangentes lissées
  const a = []; let s = 0; pts.forEach((p, i) => { if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); const q = pts[Math.max(0, i - 1)], r = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; a.push(s, p[0], p[1], z + zz * i / pts.length, 0, 0, 1, (r[1] - q[1]) / l, -(r[0] - q[0]) / l, 0); });
  return { a: new Float32Array(a), n: pts.length, jumps: [], end: s };
}
function glyphs() {
  const out = [], arc = (cx, a, b, n = 72) => Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n; return [cx + BAR * Math.cos(t), BAR + BAR * Math.sin(t)]; }), P = Math.PI, put = (l, pts, o = {}) => out.push({ l, T: stroke(pts, o.ring ? 0 : .02, o.zz), ...o }), foot = -.1; let x = 0, l = 0;
  for (const c of 'dedalo') {
    const m = x + BAR;
    if (c === 'l') { put(l, [[x, foot], [x, 2.06]]); x += .66; } else {
      if (c === 'e') { put(l, [[x + .04, BAR], [x + 1.16, BAR]]); put(l, arc(m, 0, P * 1.74)); } else if (c === 'd') put(l, [...arc(m, P * .12, P * 2), [x + 1.2, l ? 2.06 : 2.42]], { tip: !l, zz: .06 }); // un seul trait : une flèche du jeu, pliée en d
      else put(l, arc(m, 0, P * 2.02), { ring: true });
      if (c === 'a') put(l, [[x + 1.2, 1.24], [x + 1.2, foot]]);
      x += 1.2 + .66 + (l ? 0 : .12);
    } l++;
  }
  WORDW = x - .66; return out;
}
function wordColors(T) { // couleurs du thème qui se détachent bien du fond
  const d = (a, b) => Math.hypot((a[0] - b[0]) * 1.2, (a[1] - b[1]) * 1.6, a[2] - b[2]), ok = T.arrows.slice(0, 5).filter(c => d(c, T.bgA) > .62 && d(c, T.bgB) > .5); return ok.length > 1 ? ok : [...T.arrows].sort((a, b) => d(b, T.bgA) - d(a, T.bgA)).slice(0, 2);
}

/* ---------- Moteur ---------- */
export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.dprCap = 2; this.K = SKINS.classique; this.lost = false;
    this.aim(-.65, .5);
    this.zoom = 1; this.pan = [0, 0]; this.scale = 1; this.rise = 1; this.burst = 0; this.shift = 0; this.pulse = 0; this.glassAlpha = .8;
    this.parts = []; this.toks = []; this.level = null; this.badges = [];
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); if (this.level) this.setLevel(this.level, this.poses); this.onrestore?.(); });
    this.init();
  }
  /* Orientation : `goal` est la cible, `q` la suit en douceur à chaque image. */
  aim(yaw, pitch, now = true) { this.goal = qmul(qaxis(1, 0, 0, pitch), qaxis(0, 1, 0, yaw)); this.top = 2; if (now) this.q = this.goal; this.rate = 14; this.dirty = true; }
  // Axe du cube qui pointe vers le haut de l'écran (0..5), avec un peu d'inertie pour ne pas hésiter
  upAxis() {
    let b = this.top ?? 2, bs = qrot(this.goal, DIRS[b])[1] + .14;
    for (let d = 0; d < 6; d++) { const y = qrot(this.goal, DIRS[d])[1]; if (y > bs) { bs = y; b = d; } }
    this.top = b; return qrot(this.goal, DIRS[b]);
  }
  turn(dx, dy) { // la surface suit le doigt, dans les deux sens et sans butée
    const u = this.upAxis(); this.goal = qnorm(qmul(qmul(qaxis(1, 0, 0, dy), qaxis(u[0], u[1], u[2], dx)), this.goal)); this.rate = 30; this.dirty = true;
  }
  upright(k) { const u = this.upAxis(), a = Math.atan2(u[0], u[1]) * Math.hypot(u[0], u[1]); if (Math.abs(a) < .0015) return false; this.goal = qnorm(qmul(qaxis(0, 0, 1, a * k), this.goal)); return true; }
  follow(dt) {
    const a = this.q, b = this.goal, d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); if (d > .9999995) { if (a !== b) { this.q = b; this.dirty = true; } return false; }
    this.q = qslerp(a, b, 1 - Math.exp(-dt * this.rate)); this.dirty = true; return true;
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
    for (const k of ['arrow', 'shade', 'live', 'liveShade', 'tok', 'word', 'glass', 'spr', 'pt', 'bg']) { this.va[k] = gl.createVertexArray(); this.b[k] = gl.createBuffer(); }
    this.b.idx = gl.createBuffer(); this.b.idxS = gl.createBuffer(); this.b.idxT = gl.createBuffer(); this.b.idxW = gl.createBuffer(); this.key = []; this.wordK = WORD; this.tokOk = this.titleOk = false;    const attr = (i, n, type, norm, stride, off, div) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, stride, off); if (div) gl.vertexAttribDivisor(i, 1); };
    const F = gl.FLOAT, B = gl.BYTE, U = gl.UNSIGNED_BYTE, bind = k => { gl.bindVertexArray(this.va[k]); gl.bindBuffer(gl.ARRAY_BUFFER, this.b[k]); };
    for (const [va, vb, ix] of [['arrow', 'arrow', 'idx'], ['shade', 'arrow', 'idxS'], ['live', 'live', 'idx'], ['tok', 'tok', 'idxT'], ['word', 'word', 'idxW'], ['liveShade', 'live', 'idxS']]) {
      gl.bindVertexArray(this.va[va]); gl.bindBuffer(gl.ARRAY_BUFFER, this.b[vb]); attr(0, 3, F, false, V, 0); attr(1, 4, B, true, V, 12); attr(2, 4, B, true, V, 16); attr(3, 1, F, false, V, 20); attr(4, 4, U, true, V, 24); attr(5, 1, F, false, V, 28);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.b[ix]);
    }
    bind('glass'); [3, 3, 2, 4, 3, 4].reduce((o, n, i) => (attr(i, n, F, false, 76, o), o + n * 4), 0);
    bind('spr'); [3, 3, 3, 4].reduce((o, n, i) => (attr(i, n, F, false, 52, o, 1), o + n * 4), 0);
    bind('pt'); attr(0, 4, F, false, 32, 0); attr(1, 4, F, false, 32, 16);
    gl.bindVertexArray(null);
    this.tile = document.createElement('canvas'); this.tile.width = this.tile.height = 128; this.ax = this.tile.getContext('2d', { willReadFrequently: true });
    this.noise = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NN, NN, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise()); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE0);
    for (const o of Object.values(this.P)) if (o.u.uN) { gl.useProgram(o.p); gl.uniform1i(o.u.uN, 1); }
    this.tex = gl.createTexture(); this.tiles = new Map(); this.multi = gl.getExtension('WEBGL_multi_draw');
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.resize(true);
  }
  resize(force) {
    const w = this.cv.clientWidth, h = this.cv.clientHeight, d = Math.min(devicePixelRatio || 1, this.dprCap, Math.sqrt(3.2e6 / Math.max(1, w * h)));
    const W2 = Math.round(w * d), H2 = Math.round(h * d);
    if (!force && this.cv.width === W2 && this.cv.height === H2) return;
    this.cv.width = W2; this.cv.height = H2; this.w = w; this.h = h; this.gl.viewport(0, 0, W2, H2); this.dirty = true;
  }
  setOrbital(v) { if (!!this.orbital === v) return; this.orbital = v; this.margin = v ? 330 : 250; if (this.theme) this.T.arrows = (v ? palette(this.theme.gl) : this.theme.gl.arrows).map(hex); this.toks = []; this.tokens(true); }
  setSkin(id) { const K = SKINS[id] || SKINS.classique; if (K === this.K) return; this.K = K; this.tokens(true); if (this.level) { const b = this.burst; this.setLevel(this.level, this.poses); this.burst = b; } }
  // Couleur d'une flèche ; en couleur unique, celle du thème qui tranche le plus sur le cube
  tint(i) { return this.mono && !this.orbital ? this.T.solo : this.T.arrows[this.level.arrows[i].color]; }
  setMono(v) { v = !!v; if (this.mono === v) return; this.mono = v; if (this.theme && this.level) this.setTheme(this.theme); }
  setTheme(t) {
    this.theme = t; this.T = Object.fromEntries(Object.entries(t.gl).map(([k, v]) => [k, Array.isArray(v) ? v.map(hex) : typeof v === 'string' ? hex(v) : v]));
    const lum = c => c[0] * .3 + c[1] * .59 + c[2] * .11, g = lum(this.T.glass); this.T.solo = t.gl.arrows.map(hex).sort((a, b) => Math.abs(lum(b) - g) - Math.abs(lum(a) - g))[0];
    this.T.arrows = (this.orbital ? palette(t.gl) : t.gl.arrows).map(hex); this.tokens(true); this.tiles.clear(); this.drawBadges();
    this.key = []; if (this.level) for (let i = 0; i < this.level.arrows.length; i++) this.pose(i);
    this.dirty = true;
  }

  /* --- Chargement d'un niveau --- */
  setLevel(L, poses) {
    const gl = this.gl, g = L.g, big = L.spec.n > 10, fine = L.spec.n > 11 ? 3 : L.spec.n > 8 ? 4 : 6; this.level = L; this.big = big; this.poses = poses; this.parts = []; this.burst = 0;
    this.center = [g.X / 2, g.Y / 2, g.Z / 2]; this.radius = Math.hypot(g.X, g.Y, g.Z) / 2;
    const va = [], T1 = [0, .35, .7, 1];
    g.cells.forEach((c, i) => {
      const n = DIRS[c.d], td = (c.d + 2) % 6 & ~1, t = DIRS[td], b = cross(n, t), bd = DIRS.findIndex(D => D[0] === b[0] && D[1] === b[1] && D[2] === b[2]);
      const E = [td, opp(td), bd, opp(bd)].map(d => { const k = i * 6 + d; return g.nt[k] === 2 ? 3 : g.nt[k] === 1 ? (g.gold[k] ? 2 : 1) : 0; }), cv = e => e === 1 || e === 2;
      const axis = (hi, lo) => { // [position dans la case, position rentrée, tangente du biseau]
        const o = []; if (cv(lo)) for (const k of T1) o.push([-.5 + BEV * k, -.5 + BEV, -(1 - k)]); else o.push([-.5, -.5, 0]);
        if (cv(hi)) for (const k of [...T1].reverse()) o.push([.5 - BEV * k, .5 - BEV, 1 - k]); else o.push([.5, .5, 0]); return o;
      };
      const X = axis(E[0], E[1]), Y = axis(E[2], E[3]), C = [c.px, c.py, c.pz], rnd = ((i * 7919) % 101) / 101;
      // Le biseau s'efface là où l'arête bute contre un mur, sinon il resterait un trou
      const D4 = [td, opp(td), bd, opp(bd)], stops = (d, e) => { const k = i * 6 + e; return !(g.nt[k] === 1 || (g.nt[k] === 0 && g.nt[g.nx[k] * 6 + d] === 1)); };
      const vert = (x, y) => {
        const tx = Math.tan(x[2] * Math.PI / 4), ty = Math.tan(y[2] * Math.PI / 4), l = Math.hypot(1, tx, ty), N = [0, 1, 2].map(k => (n[k] + t[k] * tx + b[k] * ty) / l), h = tx || ty ? BEV : 0;
        const flatX = x[2] && Math.abs(y[0]) === .5 && !y[2] && stops(D4[x[2] > 0 ? 0 : 1], D4[y[0] > 0 ? 2 : 3]), flatY = y[2] && Math.abs(x[0]) === .5 && !x[2] && stops(D4[y[2] > 0 ? 2 : 3], D4[x[0] > 0 ? 0 : 1]);
        va.push(...(flatX || flatY ? [0, 1, 2].map(k => C[k] + t[k] * x[0] + b[k] * y[0]) : [0, 1, 2].map(k => C[k] + t[k] * x[1] + b[k] * y[1] - n[k] * h + N[k] * h)), ...N, x[0] * 2, y[0] * 2, ...E, ...C, ...n, rnd);
      };
      for (let y = 0; y < Y.length - 1; y++) for (let x = 0; x < X.length - 1; x++) { vert(X[x], Y[y]); vert(X[x + 1], Y[y]); vert(X[x + 1], Y[y + 1]); vert(X[x], Y[y]); vert(X[x + 1], Y[y + 1]); vert(X[x], Y[y + 1]); }
    });
    this.nGlass = va.length / 19; gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.glass); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(va), gl.STATIC_DRAW);
    // Un emplacement par flèche, plus un pour l'aperçu de trajectoire
    let base = 0; this.slots = L.arrows.map((ar, i) => {
      const f = makeTrack(g, [...ar.body, ...ar.ray], ar.exit, fine), len = f.mids[ar.body.length - 1] - f.mids[0] + TAIL + TIP;
      const s = { f, len: ar.body.length, base }; let cap = maxWindow(f, len + .1);
      if (ar.two) { s.b = makeTrack(g, [...ar.body].reverse().map(x => ({ c: x.c, i: opp(x.o), o: opp(x.i) })).concat(ar.two.ray), ar.two.exit, fine); cap = Math.max(cap, maxWindow(s.b, len + .1)); }
      s.cap = cap + 22 + f.jumps.length * 4 + (s.b ? s.b.jumps.length * 4 : 0); base += s.cap; return s;
    });
    this.slots.push({ base, cap: 420 });
    this.buf = new ArrayBuffer(base * PV * V); this.f32 = new Float32Array(this.buf); this.i8 = new Int8Array(this.buf); this.u8 = new Uint8Array(this.buf);
    // Les flèches au repos sont rangées bout à bout pour partir en un seul appel de dessin
    this.live = new Set(); this.key = []; this.hold = true; let cur = 0;
    for (let i = 0; i < L.arrows.length; i++) { const S = this.slots[i]; S.base = cur; this.pose(i); cur += L.arrows[i].pads ? S.cap : S.n; }
    this.hold = false; const rows = Math.max(cur, 3000); this.maxRows = rows;
    const mk = (list, buf) => { const idx = new Uint32Array((rows - 1) * list.length * 6); let k = 0; for (let r = 0; r < rows - 1; r++) for (const [p, q] of list) { const v = r * PV; idx[k++] = v + p; idx[k++] = v + q; idx[k++] = v + PV + p; idx[k++] = v + q; idx[k++] = v + PV + q; idx[k++] = v + PV + p; } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); return list.length * 6; };
    gl.bindVertexArray(null); this.per = mk(big ? [[0, 2], [2, 4], [4, 6]] : [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]], this.b.idx); this.perS = mk([[0, 3], [3, 6]], this.b.idxS);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.arrow); gl.bufferData(gl.ARRAY_BUFFER, this.u8.subarray(0, Math.max(1, cur) * PV * V), gl.STATIC_DRAW); this.liveBuf = new Uint8Array(0);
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
    this.dirty = true; if (p.gone) { this.live.delete(i); this.slots[i].n = 0; return; }
    const rest = !p.slide && !(p.flash > 0) && !(p.lift > 0) && !p.rev && (p.thin ?? 1) === 1, key = rest ? `${p.off}|${this.states?.[i]?.ice > 0}|${this.states?.[i]?.locked}` : '';
    if (rest && this.key[i] === key) { this.slots[i].n = this.slots[i].rest; this.live.delete(i); return; }
    const { T, s0, s1 } = this.span(i); let c = this.tint(i);
    const st = this.states?.[i];
    if (st?.ice > 0) c = c.map((v, k) => v * .22 + this.T.ice[k] * .78);
    else if (st?.locked && ar.kind === 'lock') c = c.map((v, k) => v * .25 + this.T.lock[k] * .75);
    if (p.flash > 0) { const f = p.flash, k = p.flashCol || this.T.bad; c = c.map((v, j) => v + (k[j] - v) * f); }
    if (p.lift > 0) c = c.map(v => v + (1 - v) * .22 * p.lift);
    // S'amincit une fois sortie du cube
    const out = Math.max(0, s0 - T.edge), thin = Math.max(0, 1 - out / 9) * (p.thin ?? 1);
    this.write(i, { T, s0, s1, c, wide: (1 + (p.lift || 0) * .16) * thin, two: !!ar.two, a: 1, rest }); if (rest) { this.key[i] = key; this.slots[i].rest = this.slots[i].n; }
  }
  write(i, o) {
    const S = this.slots[i]; this.dirty = true; if (!o || o.s1 - o.s0 < .01) { S.n = 0; this.live.delete(i); return; }
    if (!o.rest && !S.f32) { S.buf = new ArrayBuffer(S.cap * PV * V); S.f32 = new Float32Array(S.buf); S.i8 = new Int8Array(S.buf); S.u8 = new Uint8Array(S.buf); }
    const { f32, i8, u8 } = o.rest ? this : S, B0 = o.rest ? S.base : 0, start = B0 * PV * V; let n = 0;
    {
      const { T, s0, s1, c, wide, two, a } = o, L = s1 - s0, tmp = this._t || (this._t = new Float32Array(9));
      const R = Math.min(255, c[0] * 255), G = Math.min(255, c[1] * 255), B = Math.min(255, c[2] * 255), al = a * 255;
      const J = T.jumps; let jk = 0; while (jk < J.length && J[jk] < s0) jk++;
      const emit = (s, w) => { while (jk < J.length && s > J[jk]) { row(J[jk], w); row(J[jk], 0); row(J[jk] + JUMP, 0); row(J[jk] + JUMP, w); jk++; } row(s, w); };
      const row = (s, w) => {
        if (n >= S.cap) return; trackAt(T, s, tmp); w *= wide;
        const v0 = (B0 + n) * PV * V; f32[v0 / 4] = tmp[0]; f32[v0 / 4 + 1] = tmp[1]; f32[v0 / 4 + 2] = tmp[2];
        for (let k = 0; k < 3; k++) { i8[v0 + 12 + k] = tmp[3 + k] * 127; i8[v0 + 16 + k] = tmp[6 + k] * 127; }
        f32[v0 / 4 + 5] = w; f32[v0 / 4 + 7] = s - s0; u8[v0 + 24] = R; u8[v0 + 25] = G; u8[v0 + 26] = B; u8[v0 + 27] = al;
        for (let p = 1; p < PV; p++) f32.copyWithin(v0 / 4 + p * 8, v0 / 4, v0 / 4 + 8);
        n++;
      };
      const K = o.K || this.K, w0 = o.w || K.w, hw = o.w ? w0 * 2.6 : K.hw, hl = o.w ? .3 : K.hl;
      const headUp = [[0, 0], [0, .02], [.02, .055], [.06, .085], [hl - .05, hw - .02], [hl - .01, hw], [hl + .03, hw - .06], [hl + .035, w0]];
      let from;
      if (o.ring) from = s0;
      else if (two) { for (const [d, w] of headUp) emit(s0 + d, w); from = s0 + hl + .04; }
      else { emit(s0, 0); for (const d of [0, .02, .06, .11, w0]) emit(s0 + d, w0 * Math.sqrt(Math.max(.02, 1 - (1 - d / w0) ** 2))); from = s0 + w0 + .01; }
      const to = o.ring ? s1 + 1 : o.blunt ? s1 - w0 - .01 : s1 - hl - .04, A = T.a; let lo = 0, hi = T.n;
      while (lo < hi) { const m = (lo + hi) >> 1; if (A[m * ST] <= from - (o.ring ? 1 : 0)) lo = m + 1; else hi = m; }
      for (; lo < T.n && A[lo * ST] < to; lo++) emit(A[lo * ST], w0);
      if (o.ring) ; else if (o.blunt) { for (const d of [w0, .11, .06, .02, 0]) emit(s1 - d * w0 / .18, w0 * Math.sqrt(Math.max(.02, 1 - (1 - Math.min(1, d / .18)) ** 2))); emit(s1, 0); }
      else for (let k = headUp.length - 1; k >= 0; k--) emit(s1 - headUp[k][0], headUp[k][1]);
    }
    S.n = n;
    if (!o.rest) this.live.add(i);
    else { this.live.delete(i); if (!this.hold) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.b.arrow); gl.bufferSubData(gl.ARRAY_BUFFER, start, u8, start, n * PV * V); } }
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
    const gl = this.gl, x = this.ax; let touched = false; gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (!this.up) { gl.texStorage2D(gl.TEXTURE_2D, 8, gl.RGBA8, 1024, 1024); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); this.up = true; this.tiles.clear(); }
    const keys = this.badges.map(b => b.kind + b.text); if (this.tiles.size + new Set(keys.filter(k => !this.tiles.has(k))).size > 64) this.tiles.clear();
    this.badges.forEach((b, i) => {
      const key = keys[i]; if (this.tiles.has(key) || this.tiles.size > 63) return; const t = this.tiles.size; this.tiles.set(key, t); touched = true;
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 128, 128); x.translate(64, 64); this.icon(x, b); gl.texSubImage2D(gl.TEXTURE_2D, 0, t % 8 * 128, (t >> 3) * 128, gl.RGBA, gl.UNSIGNED_BYTE, this.tile);
    });
    if (touched) gl.generateMipmap(gl.TEXTURE_2D);
    const a = new Float32Array(this.badges.length * 13);
    this.badges.forEach((b, i) => a.set([...b.p, ...b.n, ...b.t, this.tiles.get(keys[i]) ?? 0, b.size, b.flat ? 1 : 0, b.alpha ?? 1], i * 13));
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
    } else if (b.kind === 'num') {
      const [k, m, on] = b.text.split('.'); disc(on === '1' ? T.good : [.36, .39, .45], [1, 1, 1]); x.fillStyle = '#fff'; x.font = '800 66px "Radio Canada Big",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(k, 0, 5); if (m === '1') { x.beginPath(); x.arc(0, 0, 36, 0, 7); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 5; x.stroke(); }
    } else if (b.kind === 'free') {
      disc(T.good, [1, 1, 1]); x.strokeStyle = '#fff'; x.lineWidth = 11; x.beginPath(); x.moveTo(-20, 2); x.lineTo(-6, 17); x.lineTo(22, -15); x.stroke();
    } else if (b.kind === 'gem') {
      const G = GEMS[+b.text % GEMS.length][1], P = [[-34, -22], [-16, -42], [16, -42], [34, -22], [0, 44]], poly = (l, c) => { x.beginPath(); l.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.closePath(); x.fillStyle = c; x.fill(); };
      x.beginPath(); P.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.closePath(); x.strokeStyle = '#fff'; x.lineWidth = 16; x.stroke(); poly(P, G[1]); poly([P[0], P[1], [-14, -20]], G[0]); poly([P[1], P[2], [14, -20], [-14, -20]], G[2]); poly([[-14, -20], [14, -20], P[4]], G[0]); poly([P[2], P[3], [14, -20]], G[1]);
    } else if (b.kind === 'gate') {
      const c = [[.55, .3, .9], [.05, .62, .6]][+b.text % 2]; x.beginPath(); x.arc(0, 0, 58, 0, 7); x.fillStyle = css(c); x.fill(); x.beginPath(); x.arc(0, 0, 44, 0, 7); x.fillStyle = css(c.map(v => v * .32)); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 11; x.beginPath(); x.moveTo(-18, 6); x.lineTo(0, -14); x.lineTo(18, 6); x.moveTo(0, -12); x.lineTo(0, 24); x.stroke();
    } else if (b.kind === 'turn') {
      x.beginPath(); x.roundRect(-56, -56, 112, 112, 24); x.fillStyle = css(T.turn); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 13; x.beginPath(); x.moveTo(-26, 22); x.lineTo(0, -6); x.lineTo(26, 22); x.moveTo(-26, -8); x.lineTo(0, -36); x.lineTo(26, -8); x.stroke();
    } else if (b.kind === 'pad') {
      x.beginPath(); x.roundRect(-56, -56, 112, 112, 24); x.fillStyle = css(T.pad); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.roundRect(-25, -30, 17, 60, 6); x.roundRect(8, -30, 17, 60, 6); x.fill();
    }
  }

  /* --- Jetons de l'anneau (mode Orbite) : une petite flèche par couleur, placée en pixels d'écran --- */
  tokens(stale) { if (stale) { this.tokOk = this.titleOk = false; this.dirty = true; } }
  buildTokens() {
    const gl = this.gl, N = this.T.arrows.length, T = { a: new Float32Array([0, 0, -.56, 0, 0, 0, 1, 1, 0, 0, 1.12, 0, .56, 0, 0, 0, 1, 1, 0, 0]), n: 2, jumps: [] }, rows = [], live = this.live, sl = this.slots; let n = 0;
    this.live = new Set(); this.slots = this.T.arrows.map(() => ({ cap: 40 })); this.tokAt = [];
    this.T.arrows.forEach((c, i) => { this.write(i, { T, s0: 0, s1: 1.12, c, wide: 1.1, a: 1 }); const S = this.slots[i]; this.tokAt.push([n, S.n]); rows.push(S.u8.slice(0, S.n * PV * V)); n += S.n; });
    this.live = live; this.slots = sl; const all = new Uint8Array(n * PV * V); let o = 0; for (const r of rows) { all.set(r, o); o += r.length; }
    const idx = []; for (let r = 0; r < n - 1; r++) for (let p = 0; p < PV - 1; p++) { const v = r * PV + p; idx.push(v, v + 1, v + PV, v + 1, v + PV + 1, v + PV); }
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.b.tok); gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.b.idxT); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); this.tokOk = N > 0;
  }
  drawTokens(use) { // toks : { c, x, y, s, q } en pixels
    if (!this.tokOk) this.buildTokens(); const gl = this.gl, d = this.f * this.h / 2, u = use(this.P.arrow), near = d - 300, far = d + 300;
    gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.bindVertexArray(this.va.tok); gl.uniform2f(u.uK, this.K.w, this.K.h); gl.uniform1f(u.uSkin, this.K.k); gl.uniform1f(u.uRise, 1); gl.uniform3f(u.uC, 0, 0, 0); gl.uniform4f(u.uP, this.f / this.asp, this.f, -(far + near) / (far - near), -2 * far * near / (far - near));
    for (const t of this.toks) { const [a, n] = this.tokAt[t.c] || [0, 0]; if (n < 2 || t.s < .5) continue; gl.uniform4fv(u.uQ, t.q); gl.uniform1f(u.uS, t.s); gl.uniform4f(u.uCam, t.x - this.w / 2, this.h / 2 - t.y, d, 0); gl.drawElements(gl.TRIANGLES, (n - 1) * (PV - 1) * 6, gl.UNSIGNED_INT, a * (PV - 1) * 6 * 4); }
    gl.enable(gl.BLEND); gl.depthMask(false);
  }
  /* --- Le titre et l'icône : des lettres faites des mêmes tubes que les flèches --- */
  buildTitle() {
    const gl = this.gl, G = glyphs(), live = this.live, sl = this.slots, K = { ...this.wordK, k: this.K.k }, col = this.titleCols || wordColors(this.T), rows = []; let n = 0;
    this.live = new Set(); this.slots = G.map(() => ({ cap: 100 })); this.wordAt = [];
    G.forEach((g, i) => { this.write(i, { T: g.T, s0: 0, s1: g.T.end, c: col[g.l % col.length], wide: 1, a: 1, blunt: !g.tip, ring: g.ring, K }); const S = this.slots[i]; rows.push(S.u8.slice(0, S.n * PV * V)); this.wordAt.push([n, S.n, g]); n += S.n; });
    this.live = live; this.slots = sl; const all = new Uint8Array(n * PV * V); let o = 0; for (const r of rows) { all.set(r, o); o += r.length; }
    const idx = []; for (let r = 0; r < n - 1; r++) for (let p = 0; p < PV - 1; p++) { const v = r * PV + p; idx.push(v, v + 1, v + PV, v + 1, v + PV + 1, v + PV); }
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.b.word); gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.b.idxW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); this.titleOk = true;
  }
  drawTitle(use, t) { // t : { x, y, w, q, fly, only } en pixels ; only = nombre de lettres à dessiner
    if (!this.titleOk) this.buildTitle(); const gl = this.gl, d = this.f * this.h / 2, u = use(this.P.arrow), near = d - 900, far = d + 900, W2 = t.only ? 1.2 : WORDW, s = t.w / (W2 + .4), k = (n, m) => gl.drawElements(gl.TRIANGLES, (m - 1) * (PV - 1) * 6, gl.UNSIGNED_INT, n * (PV - 1) * 6 * 4);
    gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.bindVertexArray(this.va.word); gl.uniform2f(u.uK, this.wordK.w, this.wordK.h); gl.uniform1f(u.uSkin, this.K.k); gl.uniform1f(u.uGloss, this.T.gloss); gl.uniform1f(u.uRise, 1);
    gl.uniform4f(u.uP, this.f / this.asp, this.f, -(far + near) / (far - near), -2 * far * near / (far - near)); gl.uniform4fv(u.uQ, t.q); gl.uniform1f(u.uS, s); gl.uniform4f(u.uCam, t.x - this.w / 2, this.h / 2 - t.y, d, 0);
    for (const [a, n, g] of this.wordAt) { if (t.only && g.l >= t.only) continue; gl.uniform3f(u.uC, W2 / 2, 1.02 - (g.tip ? t.fly || 0 : 0), 0); k(a, n); }
    gl.enable(gl.BLEND); gl.depthMask(false);
  }
  icon1024(cols) { // l'icône de l'app : la première lettre, seule
    const gl = this.gl, T = this.T; this.titleCols = cols.map(hex); this.wordK = { w: .27, hw: .62, hl: .74, h: .3 }; this.titleOk = false; this.cam = () => ({ cam: [0, 0, 10, 0], P: [1, 1, 1, 1] }); this.f = 1 / Math.tan(.25); this.asp = 1;
    const use = o => { gl.useProgram(o.p); if (o.u.uGr) gl.uniform1f(o.u.uGr, Math.max(1, this.w / 900)); return o.u; }; gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.depthMask(false); gl.bindVertexArray(this.va.bg); const u = use(this.P.bg);
    gl.uniform3fv(u.uA, T.bgA); gl.uniform3fv(u.uB, T.bgB); gl.uniform1f(u.uAsp, 1); gl.uniform4f(u.uBlob, .02, -.66, .5, .34); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.drawTitle(use, { x: this.w * .488, y: this.h * .512, w: this.w * .42, q: qmul(qaxis(0, 1, 0, -.42), qaxis(1, 0, 0, -.2)), only: 1 });
  }
  unproject(x, y, near = 0) { // pixel d'écran vers le repère du cube, à hauteur du centre (ou plus près de l'œil)
    const { cam } = this.cam(), z = near * this.radius, k = cam[2] - z, iq = [-this.q[0], -this.q[1], -this.q[2], this.q[3]];
    return qrot(iq, [(x / this.w * 2 - 1) * this.asp / this.f * k - cam[0], (1 - y / this.h * 2) / this.f * k - cam[1], z]).map((v, i) => v + this.center[i]);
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
    const asp = this.w / this.h, f = 1 / Math.tan(.25), fit = this.radius * 1.01 / Math.sin(Math.atan(Math.tan(.25) * Math.min(1 - (this.margin || 250) / Math.max(500, this.h), asp * 1.02)));
    const d = fit / this.zoom; this.camZ = d; this.f = f; this.asp = asp;
    const near = Math.max(.1, d - this.radius * 2.6), far = d + this.radius * 9;
    return { cam: [this.pan[0], this.pan[1] + this.shift * this.radius, d, 0], P: [f / asp, f, -(far + near) / (far - near), -2 * far * near / (far - near)], fit };
  }
  pack() { // rassemble les flèches en mouvement et liste les plages fixes à dessiner
    const gl = this.gl, runs = []; let rows = 0; for (const i of this.live) rows += this.slots[i].n;
    this.liveRows = rows;
    if (rows) {
      const need = rows * PV * V; if (this.liveBuf.length < need) this.liveBuf = new Uint8Array(need * 2); let o = 0;
      for (const i of this.live) { const S = this.slots[i], l = S.n * PV * V; this.liveBuf.set(S.u8.subarray(0, l), o); o += l; }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.b.live); gl.bufferData(gl.ARRAY_BUFFER, this.liveBuf, gl.STREAM_DRAW, 0, need);
    }
    let end = -1;
    for (let i = 0; i < this.slots.length - 1; i++) {
      const S = this.slots[i]; if (S.n < 2 || this.live.has(i)) continue;
      if (S.base === end) runs[runs.length - 1] += S.n; else runs.push(S.base, S.n - 1);
      end = S.base + S.n;
    }
    return runs;
  }
  ribbons(fixed, live, per, runs) {
    const gl = this.gl, m = runs.length / 2; gl.bindVertexArray(this.va[fixed]);
    if (this.multi && m > 2) { const c = new Int32Array(m), o = new Int32Array(m); for (let k = 0; k < m; k++) { c[k] = runs[k * 2 + 1] * per; o[k] = runs[k * 2] * per * 4; } this.multi.multiDrawElementsWEBGL(gl.TRIANGLES, c, 0, gl.UNSIGNED_INT, o, 0, m); }
    else for (let k = 0; k < runs.length; k += 2) gl.drawElements(gl.TRIANGLES, runs[k + 1] * per, gl.UNSIGNED_INT, runs[k] * per * 4);
    if (this.liveRows > 1) { gl.bindVertexArray(this.va[live]); gl.drawElements(gl.TRIANGLES, (Math.min(this.liveRows, this.maxRows) - 1) * per, gl.UNSIGNED_INT, 0); }
  }
  draw() {
    if (this.lost || !this.level || !this.T) return; const gl = this.gl, T = this.T, { cam, P } = this.cam();
    this.dirty = false; gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE);
    const use = o => { gl.useProgram(o.p); const u = o.u; if (u.uQ) { gl.uniform4fv(u.uQ, this.q); gl.uniform3fv(u.uC, this.center); gl.uniform4fv(u.uCam, cam); gl.uniform4fv(u.uP, P); gl.uniform1f(u.uS, this.scale); } if (u.uGloss) gl.uniform1f(u.uGloss, T.gloss); if (u.uGr) gl.uniform1f(u.uGr, Math.max(1, this.cv.width / this.w * .62)); if (u.uRise) gl.uniform1f(u.uRise, this.rise); return u; };
    let u;
    gl.disable(gl.BLEND);
    // flèches
    const runs = this.pack(); u = use(this.P.arrow); gl.uniform2f(u.uK, this.K.w, this.K.h); gl.uniform1f(u.uSkin, this.K.k); if (this.rise > .01) this.ribbons('arrow', 'live', this.per, runs);
    // fond, derrière tout le reste
    gl.depthMask(false); gl.bindVertexArray(this.va.bg); u = use(this.P.bg); gl.uniform3fv(u.uA, T.bgA); gl.uniform3fv(u.uB, T.bgB); gl.uniform1f(u.uAsp, this.asp);
    const sc = this.f / cam[2]; gl.uniform4f(u.uBlob, cam[0] * sc, (cam[1] - this.radius * 1.25) * sc, this.radius * .95 * sc * this.scale, T.blob * this.scale * (1 - this.burst)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    // verre, puis sa profondeur seule
    if (this.burst < 1) {
      gl.bindVertexArray(this.va.glass); u = use(this.P.glass); gl.uniform1f(u.uBurst, this.burst); gl.uniform3fv(u.uGlass, T.glass); gl.uniform3fv(u.uEdge, T.edge); gl.uniform3fv(u.uGold, T.gold); gl.uniform3fv(u.uDot, T.dot); gl.uniform1f(u.uAlpha, this.glassAlpha); gl.uniform3fv(u.uShade, T.shade);
      gl.drawArrays(gl.TRIANGLES, 0, this.nGlass);
      if (!this.burst) {
        gl.depthMask(true); gl.colorMask(false, false, false, false); u = use(this.P.depth); gl.uniform1f(u.uBurst, 0); gl.drawArrays(gl.TRIANGLES, 0, this.nGlass); gl.colorMask(true, true, true, true); gl.depthMask(false);
        gl.bindVertexArray(this.va.spr); u = use(this.P.spr); gl.bindTexture(gl.TEXTURE_2D, this.tex);
        const flats = this.badges.filter(b => b.flat).length; if (flats) gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, flats);
        u = use(this.P.shadow); gl.uniform4f(u.uSh, ...T.shadow, T.shadowA); this.ribbons('shade', 'liveShade', this.perS, runs);
        if (this.badges.length > flats) { gl.bindVertexArray(this.va.spr); use(this.P.spr); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.badges.length); }
      }
    }
    if (this.title) this.drawTitle(use, this.title);
    if (this.toks.length) this.drawTokens(use);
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
