"use strict";
// Tunneln: ljusportar, flytande krom och tavlan längst in. Ren WebGL2, inga bibliotek.
const Tunnel = (() => {
  const ATLAS = {
    w: 1280,
    h: 1648,
    c: {
      0: [0, 0, 256, 224, 0.7305],
      1: [256, 0, 256, 224, 0.4187],
      2: [512, 0, 256, 224, 0.6641],
      3: [768, 0, 256, 224, 0.6641],
      4: [1024, 0, 256, 224, 0.6875],
      5: [0, 224, 256, 224, 0.6383],
      6: [256, 224, 256, 224, 0.6773],
      7: [512, 224, 256, 224, 0.6008],
      8: [768, 224, 256, 224, 0.707],
      9: [1024, 224, 256, 224, 0.6773],
      Spela: [0, 448, 600, 200, 0.8449],
      Online: [600, 448, 680, 200, 0.829],
      "Mot datorn": [0, 648, 1080, 200, 0.9664],
      Turnering: [0, 848, 1020, 200, 0.8688],
      Träna: [0, 1048, 620, 200, 0.8813],
      Vinst: [620, 1048, 560, 200, 0.8758],
      Statistik: [0, 1248, 840, 200, 0.9695],
      "Välj spel": [0, 1448, 900, 200, 0.8458],
    },
  };
  const FLOOR = -1.6,
    GAP = 2.3,
    FIRST = 4.2,
    ARCHES = 11;
  const N = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  // två färger per sida: närmast och längst in
  const PAGE = [
      ["#3f9bff", "#ff2f93"],
      ["#8b5cff", "#ff7a3d"],
      ["#19d3c5", "#5b5bff"],
      ["#ff4f9a", "#ffc24a"],
      ["#ffb02e", "#ff2f6b"],
    ].map((p) => p.map(rgb)),
    // spelarnas flights: röd, blå, gul, grön, rosa och vit
    TURN = [
      ["#ff2f55", "#ff8a3d"],
      ["#3f78ff", "#c04bff"],
      ["#ffc02a", "#ff5fa0"],
      ["#14cf9c", "#3fa8ff"],
      ["#ff62b8", "#8b5cff"],
      ["#e9e2ff", "#6f7dff"],
    ].map((p) => p.map(rgb));
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let gl, cv, P, G, T, vp, eye, W, H, dpr, last, raf;
  let pos = 0,
    goal = 0,
    speed = 0,
    time = 0,
    fly = 0,
    flyDur = 1,
    flyFrom = 0,
    hue = 0,
    flash = 0,
    tilt = [0, 0],
    tiltTo = [0, 0],
    colNow = [
      [0, 0, 0],
      [0, 0, 0],
    ],
    turn = null,
    darts = [],
    slots = [],
    word = null,
    hit = { n: -1, ring: 0, t: 0 },
    slow = 0;

  function rgb(h) {
    const v = parseInt(h.slice(1), 16);
    return [v >> 16, (v >> 8) & 255, v & 255].map((c) => Math.pow(c / 255, 2.2));
  }
  const mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = (t) => t * t * (3 - 2 * t);
  const mod = (a, n) => ((a % n) + n) % n;

  // ---- matriser (kolumnvis) ----
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  // flytta, vrid (x, y, z) och skala
  function place(x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    const [a, b] = [Math.cos(rx), Math.sin(rx)],
      [c, d] = [Math.cos(ry), Math.sin(ry)],
      [e, f] = [Math.cos(rz), Math.sin(rz)];
    return new Float32Array([
      c * e * sx,
      (b * d * e + a * f) * sx,
      (b * f - a * d * e) * sx,
      0,
      -c * f * sy,
      (a * e - b * d * f) * sy,
      (a * d * f + b * e) * sy,
      0,
      d * sz,
      -b * c * sz,
      a * c * sz,
      0,
      x,
      y,
      z,
      1,
    ]);
  }
  function lens(fov, asp, n, f) {
    const s = 1 / Math.tan(fov / 2);
    return new Float32Array([s / asp, 0, 0, 0, 0, s, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
  }

  // ---- skuggprogram ----
  const HEAD = `#version 300 es
precision highp float;
uniform mat4 uVP, uM; uniform vec3 uEye; uniform float uMir, uTime; uniform vec3 uA, uB;
`;
  const VERT =
    HEAD +
    `in vec3 aP; in vec3 aN; in vec2 aU; out vec3 vP, vN; out vec2 vU; uniform float uBlob;
void main(){
  vec3 p=aP;
  if(uBlob>0.){ float w=sin(p.x*3.1+uTime*1.3)+sin(p.y*3.7-uTime*1.1)+sin(p.z*2.9+uTime*.9); p*=1.+uBlob*w; }
  vec4 w=uM*vec4(p,1.); vec3 n=mat3(uM)*aN;
  if(uMir>.5){ w.y=2.*${FLOOR.toFixed(2)}-w.y; n.y=-n.y; }
  vP=w.xyz; vN=n; vU=aU; gl_Position=uVP*w; }`;
  const FADE = `float mir(vec3 p){ return uMir>.5 ? .5*exp(-(${FLOOR.toFixed(2)}-p.y)*2.1) : 1.; }
float fog(vec3 p){ return exp(-max(0.,-p.z-6.)*.055); }
vec3 done(vec3 c){ c=c/(1.+max(max(c.r,c.g),c.b)*.12); return pow(max(c,0.),vec3(1./2.2)); }
`;
  // kromets omgivning: mjuka färgband som rinner långsamt
  const CHROME = `float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 env(vec3 r){
  vec3 q=r*1.35+vec3(0.,uTime*.10,uTime*.06); float n=n3(q+1.1*n3(q*1.3+4.)+3.);
  n=n*.72+.30*(r.y*.5+.5);
  vec3 dk=vec3(.010,.006,.030), c=dk;
  c=mix(c,mix(uA,vec3(.10,.03,1.),.35),smoothstep(.20,.36,n));
  c=mix(c,mix(uB,vec3(1.,.10,.45),.35),smoothstep(.36,.45,n));
  c=mix(c,vec3(1.,.93,.98),smoothstep(.45,.53,n));
  c=mix(c,vec3(1.,.50,.24),smoothstep(.55,.60,n));
  c=mix(c,vec3(1.),smoothstep(.61,.66,n));
  c=mix(c,vec3(.10,.68,1.),smoothstep(.68,.74,n));
  c=mix(c,vec3(.03,.012,.10),smoothstep(.76,.86,n));
  c+=vec3(1.3)*smoothstep(.80,.90,r.y)+.5*smoothstep(.90,.96,r.x);
  return c; }
`;
  const FRAG = {
    // blank krom, klot och pilar
    krom:
      HEAD +
      FADE +
      CHROME +
      `in vec3 vP,vN; out vec4 o; uniform float uK, uGlas;
void main(){ vec3 V=normalize(vP-uEye), n=normalize(vN); if(dot(n,V)>0.)n=-n;
  float f=pow(1.-abs(dot(n,V)),3.); vec3 c=env(reflect(V,n));
  c=mix(c,c*.35+.65*mix(uA,uB,.5+.5*n.y),uGlas*(1.-f)); c+=f*.5;
  o=vec4(done(c*uK*mir(vP)*fog(vP)),1.); }`,
    // ljuslister med sken
    ljus:
      HEAD +
      FADE +
      `in vec3 vP; in vec2 vU; out vec4 o; uniform vec3 uC; uniform float uK, uCore;
void main(){ float d=abs(vU.y); float g=pow(1.-d,3.2)*.30; float w=fwidth(d); float c=1.-smoothstep(uCore,uCore+w*1.5,d);
  vec3 q=(uC*g+(uC*1.5+.16)*c)*uK*mir(vP)*fog(vP)*vU.x; o=vec4(pow(q,vec3(1./2.2))*step(.0001,uK),0.); }`,
    tavla:
      HEAD +
      FADE +
      `in vec3 vP; in vec2 vU; out vec4 o; uniform sampler2D uTex; uniform vec3 uHit; uniform float uK;
void main(){ vec2 q=vU*2.-1.; float r=length(q); if(r>1.)discard; vec4 t=texture(uTex,vec2(vU.x,1.-vU.y)); vec3 c=pow(t.rgb,vec3(2.2));
  float a=mod(degrees(atan(q.x,q.y))+9.,360.)/18.; float R=r*225.;
  float s=uHit.y>5.5?step(R,6.35):uHit.y>4.5?step(6.35,R)*step(R,15.9):step(uHit.x,a)*step(a,uHit.x+1.)*(uHit.y>2.5?step(99.,R)*step(R,107.):uHit.y>1.5?step(162.,R)*step(R,170.):step(15.9,R)*step(R,162.)*(1.-step(99.,R)*step(R,107.)));
  c=mix(c,vec3(1.6,1.5,1.7),s*uHit.z);
  float sh=pow(max(0.,1.-length(q-vec2(-.35,.45))*.9),2.); c+=sh*.05; o=vec4(done(c*uK*mir(vP)),1.); }`,
    ring:
      HEAD +
      FADE +
      `in vec3 vP; in vec2 vU; out vec4 o; uniform vec3 uC; uniform float uK;
void main(){ float r=length(vU*2.-1.)*1.6; float d=abs(r-1.045); float g=exp(-d*9.)*.55+exp(-d*2.6)*.16; g*=smoothstep(1.6,1.25,r); float c=1.-smoothstep(.012,.02,d);
  if(r<1.)g*=0.; o=vec4(pow((uC*g+(uC+.6)*c)*uK*mir(vP),vec3(1./2.2)),0.); }`,
    // uppblåst text: a smälter om till b
    text:
      HEAD +
      FADE +
      CHROME +
      `in vec3 vP,vN; in vec2 vU; out vec4 o; uniform sampler2D uTex; uniform vec4 uCa,uCb; uniform float uT,uSide,uK,uAl,uLit; uniform mat4 uM2;
vec3 cell(vec4 c, vec2 u){ if(c.z<=0.||u.x<0.||u.y<0.||u.x>1.||u.y>1.)return vec3(.5,.5,0.); return texture(uTex,c.xy+u*c.zw).rgb; }
void main(){ vec2 u=vec2(vU.x,1.-vU.y); float m=4.*uT*(1.-uT);
  u+=m*.045*vec2(sin(u.y*13.+uTime*7.),sin(u.x*11.-uTime*6.));
  vec3 a=cell(uCa,u), b=uT>0.?cell(uCb,u):a; float t=smoothstep(0.,1.,uT);
  float sd=mix(a.b,b.b,t)+m*.05; float w=max(fwidth(sd),.004)*.75; float al=smoothstep(.5-w,.5+w,sd)*uAl;
  if(al<.02)discard;
  vec2 g=mix(a.rg,b.rg,t)*2.-1.; vec2 e=vec2(dFdx(sd),dFdy(sd));
  vec3 n=normalize(vec3(g,sqrt(max(.04,1.-dot(g,g)))));
  if(m>.01){ float l=length(e); vec3 k=normalize(vec3(l>0.?-e/l:vec2(0.),.9)); n=normalize(mix(n,k,m*(1.-smoothstep(.5,.95,sd)))); }
  vec3 V=normalize(vP-uEye);
  if(uSide>.5){ if(sd<.5||al<uAl*.6)discard; n=normalize(vec3(g.xy+1e-4,.12)); }
  n=normalize(mat3(uM2)*n); if(uMir>.5)n.y=-n.y;
  float f=pow(1.-clamp(dot(n,-V),0.,1.),3.); vec3 c=env(reflect(V,n)); c+=f*.45; c=mix(c,vec3(.93,.92,1.),uLit*(.35+.65*max(n.z,0.))); if(uSide>.5)c*=.42;
  o=vec4(done(c*uK*mir(vP)*fog(vP)),al); }`,
  };

  function prog(fs) {
    const p = gl.createProgram();
    for (const [t, s] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const sh = gl.createShader(t);
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    ["aP", "aN", "aU"].forEach((n, i) => gl.bindAttribLocation(p, i, n));
    gl.linkProgram(p);
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name } = gl.getActiveUniform(p, i);
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  let cur;
  function use(name, mir) {
    cur = P[name];
    gl.useProgram(cur.p);
    const u = cur.u;
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.uniform3fv(u.uEye, eye);
    gl.uniform1f(u.uMir, mir);
    gl.uniform1f(u.uTime, time);
    if (u.uA) gl.uniform3fv(u.uA, colNow[0]);
    if (u.uB) gl.uniform3fv(u.uB, colNow[1]);
    if (u.uBlob) gl.uniform1f(u.uBlob, 0);
    if (u.uGlas) gl.uniform1f(u.uGlas, 0);
  }
  const f1 = (n, v) => gl.uniform1f(cur.u[n], v);
  function draw(g, m) {
    if (m) gl.uniformMatrix4fv(cur.u.uM, false, m);
    gl.bindVertexArray(g.v);
    gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0);
  }

  // ---- former ----
  function geo(p, n, u, idx) {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    [
      [p, 3],
      [n, 3],
      [u, 2],
    ].forEach(([d, s], i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, s, gl.FLOAT, false, 0, 0);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    return { v, n: idx.length };
  }
  function grid(a, b, f) {
    const p = [],
      n = [],
      u = [],
      x = [];
    for (let i = 0; i <= a; i++)
      for (let j = 0; j <= b; j++) {
        const [q, m, t] = f(i, j);
        p.push(...q);
        n.push(...m);
        u.push(...t);
        if (i < a && j < b) {
          const k = i * (b + 1) + j;
          x.push(k, k + 1, k + b + 1, k + 1, k + b + 2, k + b + 1);
        }
      }
    return geo(p, n, u, x);
  }
  // portens linje: upp längs vänstra benet, över och ned igen, med rundade hörn
  function path() {
    const L = [],
      w0 = 1.3,
      w1 = 1.1,
      top = 1.9,
      r = 0.34;
    const push = (x, y) => L.push([x, y]);
    for (let i = 0; i <= 8; i++) push(mix(-w0, -w1, i / 8), mix(FLOOR, top - r, i / 8));
    for (let i = 1; i <= 7; i++) push(-w1 + r - r * Math.cos((i * Math.PI) / 16), top - r + r * Math.sin((i * Math.PI) / 16));
    for (let i = 0; i <= 8; i++) push(mix(-w1 + r, w1 - r, i / 8), top);
    for (let i = 1; i <= 7; i++) push(w1 - r + r * Math.sin((i * Math.PI) / 16), top - r + r * Math.cos((i * Math.PI) / 16));
    for (let i = 0; i <= 8; i++) push(mix(w1, w0, i / 8), mix(top - r, FLOOR, i / 8));
    return L;
  }
  function side(L, i) {
    const a = L[Math.max(0, i - 1)],
      b = L[Math.min(L.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  }
  function band(w) {
    const L = path();
    return grid(L.length - 1, 2, (i, j) => {
      const [nx, ny] = side(L, i),
        s = (j - 1) * w;
      return [
        [L[i][0] + nx * s, L[i][1] + ny * s, 0],
        [0, 0, 1],
        [1, j - 1],
      ];
    });
  }
  function tube(r) {
    const L = path();
    return grid(L.length - 1, 10, (i, j) => {
      const [nx, ny] = side(L, i),
        a = (j / 10) * 2 * Math.PI,
        c = Math.cos(a),
        s = Math.sin(a);
      return [
        [L[i][0] + nx * c * r, L[i][1] + ny * c * r, s * r * 1.5],
        [nx * c, ny * c, s],
        [0, 0],
      ];
    });
  }
  const ball = () =>
    grid(24, 32, (i, j) => {
      const a = (i / 24) * Math.PI,
        b = (j / 32) * 2 * Math.PI,
        n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
      return [n, n, [0, 0]];
    });
  const quad = () =>
    geo([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3]);
  // pilen ligger längs z med spetsen i origo
  function dartGeo() {
    const pr = [
      [0, 0.001],
      [0.04, 0.007],
      [0.33, 0.012],
      [0.35, 0.026],
      [0.38, 0.032],
    ];
    let y = 0.38;
    for (let q = 0; q < 13; q++, y += 0.028) pr.push([y + 0.005, 0.036], [y + 0.016, 0.036], [y + 0.02, 0.029], [y + 0.026, 0.029]);
    pr.push([y + 0.01, 0.036], [y + 0.07, 0.034], [y + 0.1, 0.026], [y + 0.11, 0.021], [y + 0.55, 0.021], [y + 0.57, 0.001]);
    const kropp = grid(pr.length - 1, 14, (i, j) => {
      const a = (j / 14) * 2 * Math.PI,
        p = pr[i],
        q = pr[Math.min(pr.length - 1, i + 1)],
        o = pr[Math.max(0, i - 1)],
        s = -(q[1] - o[1]) / (q[0] - o[0] || 1);
      return [
        [Math.cos(a) * p[1], Math.sin(a) * p[1], p[0]],
        [Math.cos(a), Math.sin(a), s],
        [0, 0],
      ];
    });
    const f = y + 0.24,
      V = [
        [0, 0.018],
        [0.14, 0.17],
        [0.19, 0.215],
        [0.37, 0.215],
        [0.45, 0.17],
        [0.48, 0.09],
        [0.48, 0.018],
      ],
      p = [],
      n = [],
      u = [],
      x = [];
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2,
        c = Math.cos(a),
        s = Math.sin(a),
        o = k * V.length;
      V.forEach(([z, r]) => {
        p.push(r * c, r * s, f + z);
        n.push(-s + (r - 0.1) * c * 2, c + (r - 0.1) * s * 2, (z - 0.24) * 1.5);
        u.push(0, 0);
      });
      for (let i = 1; i < V.length - 1; i++) x.push(o, o + i, o + i + 1);
    }
    return [kropp, geo(p, n, u, x)];
  }

  // ---- tavlan, ritad här så att den alltid är knivskarp ----
  function boardTex() {
    const S = 1024,
      c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"),
      k = S / 450,
      C = S / 2;
    g.fillStyle = "#0a0716";
    g.fillRect(0, 0, S, S);
    const wedge = (i, r0, r1, col) => {
      const a = ((i * 18 - 9 - 90) * Math.PI) / 180,
        b = a + Math.PI / 10;
      g.beginPath();
      g.arc(C, C, r1 * k, a, b);
      g.arc(C, C, r0 * k, b, a, true);
      g.closePath();
      g.fillStyle = col;
      g.fill();
    };
    N.forEach((n, i) => {
      const d = i % 2 === 0;
      wedge(i, 15.9, 170, d ? "#171130" : "#efeaff");
      for (const [a, b] of [
        [99, 107],
        [162, 170],
      ])
        wedge(i, a, b, d ? "#ff2f86" : "#4a6bff");
    });
    const disc = (r, col) => {
      g.beginPath();
      g.arc(C, C, r * k, 0, 7);
      g.fillStyle = col;
      g.fill();
    };
    disc(15.9, "#4a6bff");
    disc(6.35, "#ff2f86");
    g.strokeStyle = "#d9d2ff";
    g.lineWidth = 2.2;
    for (const r of [6.35, 15.9, 99, 107, 162, 170]) {
      g.beginPath();
      g.arc(C, C, r * k, 0, 7);
      g.stroke();
    }
    N.forEach((n, i) => {
      const a = ((i * 18 - 9 - 90) * Math.PI) / 180;
      g.beginPath();
      g.moveTo(C + Math.cos(a) * 15.9 * k, C + Math.sin(a) * 15.9 * k);
      g.lineTo(C + Math.cos(a) * 170 * k, C + Math.sin(a) * 170 * k);
      g.stroke();
    });
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `700 ${22 * k}px Unbounded, sans-serif`;
    N.forEach((n, i) => {
      const a = ((i * 18 - 90) * Math.PI) / 180;
      g.fillText(n, C + Math.cos(a) * 197 * k, C + Math.sin(a) * 197 * k + 2);
    });
    return c;
  }
  function tex(src, mip) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    return t;
  }

  function build() {
    P = {};
    for (const k in FRAG) P[k] = prog(FRAG[k]);
    const [kropp, vinge] = dartGeo();
    G = {
      band: band(0.33),
      tube: tube(0.034),
      ball: ball(),
      quad: quad(),
      kropp,
      vinge,
      streak: grid(1, 2, (i, j) => [
        [(j - 1) * 0.02, 0, -i],
        [0, 1, 0],
        [i ? 0 : 1, j - 1],
      ]),
    };
    T = { krom: tex(T0.krom, true), tavla: tex(boardTex(), true) };
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 1);
  }
  let T0 = {};
  async function start(canvas) {
    cv = canvas;
    const get = () => canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    gl = get();
    if (!gl) throw new Error("Ingen 3D i den här webbläsaren");
    const im = new Image();
    im.src = "img/krom.webp?4";
    await Promise.all([im.decode(), document.fonts.load("700 40px Unbounded", "20")]);
    T0.krom = im;
    build();
    canvas.addEventListener("webglcontextlost", (e) => (e.preventDefault(), cancelAnimationFrame(raf), (raf = 0)));
    canvas.addEventListener("webglcontextrestored", () => (build(), size(), wake()));
    colNow = PAGE[0].map((c) => c.slice());
    dpr = Math.min(devicePixelRatio || 1, 2);
    size();
    scene({}, 0);
    document.addEventListener("visibilitychange", () => (document.hidden ? (cancelAnimationFrame(raf), (raf = 0)) : wake()));
    addEventListener("deviceorientation", (e) => {
      if (e.gamma == null) return;
      tiltTo = [clamp(e.gamma / 35, -1, 1), clamp(((e.beta || 50) - 50) / 40, -1, 1)];
    });
    ready = true;
    wake();
  }
  // Kör slingan bara när den behövs: still = rita om enbart när något ändras
  let still = false,
    shut = false,
    ready = false,
    roll3 = 0,
    fps = 60;
  const moving = () =>
    tw < 1 ||
    fly > 0 ||
    flash > 0 ||
    Math.abs(speed) > 0.05 ||
    word?.t < 1 ||
    slots.some((s) => s.t < 1) ||
    darts.some((d) => d.t < 1) ||
    colNow.some((c, i) => c.some((x, k) => Math.abs(x - (turn || PAGE[hue])[i][k]) > 0.004));
  function wake() {
    if (raf || shut || !ready || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function size() {
    W = cv.clientWidth;
    H = cv.clientHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  function frame(now) {
    raf = 0;
    if (shut || gl.isContextLost()) return;
    const real = (now - last) / 1000,
      busy = moving();
    // när bara kromet rinner räcker trettio bilder i sekunden
    if (!busy && !calm && !still && real < 0.03) return (raf = requestAnimationFrame(frame));
    last = now;
    if (busy) {
      fps = mix(fps, 1 / Math.max(real, 0.001), 0.05);
      // orkar mobilen inte med ritar vi färre punkter i stället för att hacka
      if (real > 0.024 && real < 0.2) slow++;
      else slow = Math.max(0, slow - 0.5);
      if (slow > 40 && dpr > 1) {
        dpr = Math.max(1, dpr - 0.35);
        slow = 0;
        size();
      }
    }
    step(Math.min(real, 0.05));
    render();
    if (busy || !(still || calm)) raf = requestAnimationFrame(frame);
  }

  function step(dt) {
    time += dt;
    const was = pos;
    if (fly > 0) {
      fly = Math.max(0, fly - dt / flyDur);
      pos = mix(goal, flyFrom, ease(fly));
    }
    speed = mix(speed, (pos - was) / Math.max(dt, 0.001), 0.25);
    blend(dt);
    flash = Math.max(0, flash - dt * 0.8);
    hit.t = Math.max(0, hit.t - dt * 1.1);
    const sway = calm ? 0 : 1;
    tilt[0] += (tiltTo[0] + sway * 0.16 * Math.sin(time * 0.5) - tilt[0]) * 0.08;
    tilt[1] += (tiltTo[1] + sway * 0.1 * Math.sin(time * 0.37) - tilt[1]) * 0.08;
    const aim = turn || PAGE[hue];
    colNow = colNow.map((c, i) => mix3(c, aim[i], calm ? 1 : 1 - Math.exp(-dt * 5)));
    for (const s of slots) if (s.t < 1 && time > s.at) s.t = Math.min(1, s.t + dt / 0.55);
    for (const d of darts) d.t = Math.min(1, d.t + dt / 0.34);
    if (word) word.t = Math.min(1, word.t + dt / 0.6);
  }

  // ---- scener ----
  // En scen beskrivs i skärmpunkter, så att 3D-delarna alltid hamnar där sidan har plats för dem.
  const FOV = 1.082,
    NUMZ = 5.1;
  const focal = () => H / 2 / Math.tan(FOV / 2);
  let A = null, // det vi kommer från
    B0 = null, // det vi är på väg till
    S = null, // det som syns nu
    tw = 1,
    twDur = 1;
  function solve(q) {
    const F = focal(),
      cy = q.cy ?? H * 0.4,
      z = q.z || 6;
    return {
      cx: q.cx ?? W / 2,
      cy,
      z,
      r: ((q.r || 0) * z) / F,
      // tavlan får aldrig gå ner genom golvet
      eye: q.base == null ? Math.max(0, ((q.r || 0) * z) / F - 1.45) : FLOOR + ((q.base - cy) / F) * NUMZ,
      wide: q.wide || 1,
      tall: q.tall || 1,
      num: q.numW ? 1 : 0,
      numW: ((q.numW || 300) / F) * NUMZ,
      numH: ((q.numH || 90) / F) * NUMZ,
      k: q.k ?? 1,
      orb: q.orb || 0,
      lit: q.lit || 0,
    };
  }
  function scene(q, dur = 0.9) {
    still = !!q.still;
    B0 = solve(q);
    A = S || B0;
    tw = calm || !dur || !S ? 1 : 0;
    twDur = dur || 1;
    if (tw === 1) S = { ...B0 };
    wake();
  }
  function blend(dt) {
    if (tw >= 1) return;
    tw = Math.min(1, tw + dt / twDur);
    const t = ease(tw);
    S = {};
    for (const k in B0) S[k] = mix(A[k], B0[k], t);
  }
  function camera() {
    eye = [tilt[0] * 0.18, S.eye - tilt[1] * 0.08, 0];
    const kick = flash * 0.04 * Math.sin(time * 60),
      l = lens(FOV, W / H, 0.2, 60);
    // tunnelns mitt läggs där sidan vill ha den
    l[8] = -((S.cx / W) * 2 - 1);
    l[9] = -(1 - ((S.cy - roll3) / H) * 2);
    const turnM = place(0, 0, 0, 1, 1, 1, -tilt[1] * 0.014, tilt[0] * 0.03, tilt[0] * 0.008);
    vp = mul(mul(l, turnM), place(-eye[0] + kick, -eye[1], 0));
  }
  const board = () => ({ x: 0, y: S.eye, z: -S.z, r: S.r });
  function project(x, y, z) {
    const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    return [
      (((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w) * 0.5 + 0.5) * W,
      (0.5 - ((vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w) * 0.5) * H,
      w,
    ];
  }
  function glyph(s, mir) {
    // s: mitt (x, y, z), bredd/höjd på rutan, cell a och b, t
    const u = cur.u,
      rx = s.rx || 0,
      ry = s.ry || 0,
      M = (dz) => {
        const m = place(s.x, s.y, s.z, s.w / 2, s.h / 2, 1, rx, ry, s.rz || 0);
        m[12] += m[8] * dz;
        m[13] += m[9] * dz;
        m[14] += m[10] * dz;
        return m;
      };
    gl.uniformMatrix4fv(u.uM2, false, place(0, 0, 0, 1, 1, 1, rx, ry, s.rz || 0));
    const r = (c) => (c ? [c[0] / ATLAS.w, c[1] / ATLAS.h, c[2] / ATLAS.w, c[3] / ATLAS.h] : [0, 0, 0, 0]);
    gl.uniform4fv(u.uCa, r(s.a));
    gl.uniform4fv(u.uCb, r(s.b));
    f1("uT", s.t || 0);
    f1("uAl", s.al ?? 1);
    f1("uK", s.k || 1);
    f1("uLit", s.lit || 0);
    const lay = mir ? 1 : s.al < 0.98 ? 1 : 7;
    for (let i = lay - 1; i >= 0; i--) {
      f1("uSide", i ? 1 : 0);
      draw(G.quad, M(-(i * (s.deep || 0.1)) / 6));
    }
  }
  const texUnit = (t) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(cur.u.uTex, 0);
  };

  function digits() {
    if (S.num < 0.02 || !slots.length) return [];
    const wd = (c) => (c ? c[2] * c[4] + 5 : 0),
      ws = slots.map((s) => mix(wd(s.a), wd(s.b), ease(clamp(s.t)))),
      tot = ws.reduce((x, y) => x + y, 0),
      k = Math.min(S.numH / 150, S.numW / Math.max(tot, 1));
    let x = -tot / 2;
    return slots.map((s, i) => {
      const cx = x + ws[i] / 2,
        up = 1 - Math.pow(1 - clamp(S.num * 1.6 - i * 0.2), 3);
      x += ws[i];
      return {
        x: cx * k,
        y: FLOOR + (150 * k) / 2 + 0.02 - (1 - up) * 1.6,
        z: -NUMZ,
        w: 256 * k,
        h: 224 * k,
        a: s.a,
        b: s.b,
        t: s.t >= 1 ? 1 : ease(clamp(s.t)),
        al: 1,
        deep: 0.18,
        lit: S.lit,
        ry: -0.08 + tilt[0] * 0.2,
        rx: -tilt[1] * 0.1,
      };
    });
  }

  function world(mir) {
    const B = board(),
      wide = S.wide,
      tall = S.tall,
      f = pos - Math.floor(pos);
    // tavlan
    gl.disable(gl.BLEND);
    use("tavla", mir);
    texUnit(T.tavla);
    gl.uniform3f(cur.u.uHit, hit.n, hit.ring, ease(hit.t));
    f1("uK", 1.05);
    if (B.r > 0.02) draw(G.quad, place(B.x, B.y, B.z, B.r));
    // portarna i krom
    use("krom", mir);
    const L = [];
    for (let i = -2; i < ARCHES; i++) {
      const z = -(FIRST + (i - f) * GAP);
      if (z < -0.9) L.push([z, i]);
    }
    f1("uK", 0.75);
    for (const [z] of L) draw(G.tube, place(0, FLOOR - FLOOR * tall, z, wide, tall, 1));
    // pilar i tavlan
    for (const d of darts) {
      const t = 1 - Math.pow(1 - d.t, 2),
        r = B.r / 225,
        w = d.t >= 1 ? 0 : 1,
        x = mix(d.fx, B.x + d.x * r, t),
        y = mix(-1.9, B.y + d.y * r, t) + Math.sin(Math.PI * t) * 0.35,
        z = mix(-1.2, B.z + 0.02, t),
        q = Math.max(0, d.at + 0.34 - time) * 0;
      const m = place(x, y, z, 1, 1, 1, -0.2 - w * 0.25 * (1 - t) + q, 0.12 - d.x / 900, d.roll + w * t * 4);
      f1("uK", 1);
      f1("uGlas", 0);
      draw(G.kropp, m);
      f1("uGlas", 0.75);
      draw(G.vinge, m);
    }
    // flytande droppar som driver med i farten
    f1("uGlas", 0);
    if (!mir && S.orb > 0.02)
      for (let i = 0; i < 5; i++) {
        const z = -2.6 - mod(i * 3.3 - pos * GAP - (calm ? 0 : time * 0.12), 16),
          s = i % 2 ? 1 : -1,
          r = [0.13, 0.2, 0.09, 0.16, 0.11][i];
        if (z < B.z + 0.5) continue;
        f1("uBlob", 0.035);
        f1("uK", S.orb * clamp((-z - 2.6) * 1.2) * clamp((16.5 + z) * 0.6));
        draw(
          G.ball,
          place(
            s * (1.02 + 0.12 * Math.sin(i * 7)) * wide,
            -0.75 + i * 0.33 + 0.12 * Math.sin(time * 0.8 + i * 2),
            z,
            r * clamp((-z - 2.4) * 2),
          ),
        );
      }
    // skyltar och siffror
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    use("text", mir);
    texUnit(T.krom);
    for (const d of digits()) glyph(d, mir);
    if (word && !mir) {
      const c = ATLAS.c[word.n],
        F = focal(),
        t = 1 - Math.pow(1 - word.t, 3),
        z = 4.4,
        k = Math.min(((word.w / F) * z) / (c[2] * c[4]), ((word.h / F) * z) / 104) * mix(0.4, 1, t);
      glyph(
        {
          x: ((word.x - S.cx) / F) * z,
          y: S.eye + ((S.cy - word.y) / F) * z,
          z: -z,
          w: c[2] * k,
          h: c[3] * k,
          a: c,
          al: clamp(t * 2),
          deep: 0.1,
          ry: (1 - t) * 1.9 + tilt[0] * 0.3,
          rx: -tilt[1] * 0.15,
        },
        0,
      );
    }
    // ljuset, läggs ovanpå utan att skymma
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    use("ljus", mir);
    f1("uCore", 0.04);
    for (const [z, i] of L) {
      const d = clamp((i - f) / 9, 0, 1),
        pulse = flash > 0 ? 1 + 2.2 * flash * Math.max(0, Math.sin(time * 16 - i * 1.1)) : 1,
        near = clamp((-z - 1) / 1.8),
        c = mix3(colNow[0], colNow[1], ease(d));
      gl.uniform3fv(cur.u.uC, c);
      f1("uK", 1.15 * near * pulse * S.k);
      draw(G.band, place(0, FLOOR - FLOOR * tall, z + 0.055, wide, tall, 1));
    }
    // fartstreck
    const v = clamp((Math.abs(speed) - 2) / 9);
    if (v > 0.01 && !mir) {
      f1("uCore", 0.3);
      gl.uniform3fv(cur.u.uC, colNow[0]);
      f1("uK", v * 1.1);
      for (let i = 0; i < 26; i++) {
        const a = i * 2.399,
          z = -1 - mod(i * 1.37 - pos * GAP * 1.6, 17);
        draw(G.streak, place(Math.cos(a) * 1.15 * wide, Math.sin(a) * 1.35 + 0.1, z, 1, 1, 0.6 + 3 * v, 0, 0, a + 1.57));
      }
    }
    use("ring", mir);
    gl.uniform3fv(cur.u.uC, mix3(colNow[1], [1, 1, 1], 0.12));
    f1("uK", 1 + flash * 1.5);
    if (B.r > 0.02) draw(G.quad, place(B.x, B.y, B.z + 0.01, B.r * 1.6));
    gl.depthMask(true);
  }
  function render() {
    if (!gl || gl.isContextLost()) return;
    camera();
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    world(1);
    world(0);
  }

  // ---- utåt ----
  const cellOf = (ch) => (ch === " " ? null : ATLAS.c[ch]);
  function number(n) {
    const s = String(n).padStart(3, " ");
    if (!slots.length) slots = [...s].map((c) => ({ ch: c, a: cellOf(c), b: cellOf(c), t: 1, at: 0 }));
    [...s].forEach((c, i) => {
      const q = slots[i];
      if (q.ch === c) return;
      q.a = q.t >= 0.5 ? q.b : q.a;
      q.b = cellOf(c);
      q.ch = c;
      q.t = calm ? 1 : 0;
      q.at = time + (2 - i) * 0.07;
    });
    wake();
  }
  return {
    start,
    size,
    scene,
    number,
    has: (n) => !!ATLAS.c[n] && n.length > 1,
    // åk n portar framåt (eller bakåt)
    go(n, dur = 0.9) {
      if (calm || !n) return;
      flyFrom = pos;
      goal = Math.round(pos + n);
      fly = 1;
      flyDur = dur;
      wake();
    },
    // sidans färger, eller färgerna på spelaren som kastar
    page: (h) => ((hue = h), (turn = null), wake()),
    turn: (k) => ((turn = TURN[k]), wake()),
    kast(x, y) {
      darts.push({ x, y, t: calm ? 1 : 0, at: time, fx: (Math.random() - 0.5) * 0.8, roll: Math.random() * 1.2 });
      wake();
    },
    lift: () => ((darts = []), wake()),
    blast: (k = 1) => ((flash = calm ? 0 : k), wake()),
    // kromord mitt i (x, y), högst w brett och h högt
    say(n, x, y, w, h) {
      if (!n || !ATLAS.c[n]) word = null;
      else word = { n, x, y, w, h, t: calm || word?.n === n ? 1 : 0 };
      wake();
    },
    clear: () => ((slots = []), wake()),
    scroll(y) {
      roll3 = Math.min(y, H);
      wake();
    },
    // vila: något annat täcker skärmen
    rest(on) {
      shut = on;
      if (!on) wake();
    },
    // lämna tillbaka grafikminnet, så att kameran får det
    off(on) {
      if (on === shut && on === gl.isContextLost()) return;
      const x = gl.getExtension("WEBGL_lose_context") || Tunnel.x;
      Tunnel.x = x;
      shut = on;
      if (on) {
        x?.loseContext();
        cv.width = cv.height = 1;
      } else if (gl.isContextLost()) x?.restoreContext();
      else wake();
    },
    get fps() {
      return fps;
    },
    get dpr() {
      return dpr;
    },
    get text() {
      return slots
        .map((q) => q.ch)
        .join("")
        .trim();
    },
    get dull() {
      return !raf;
    },
    // för provbilder: stega klockan för hand
    test(dt, n = 1) {
      cancelAnimationFrame(raf);
      raf = 0;
      for (let i = 0; i < n; i++) step(dt);
      render();
      gl.finish();
    },
  };
})();
