/* Stetoskop: scena 3D (czyste WebGL2). Obiekty pokryte białym wywoływaczem, prawdopodobieństwo uszkodzenia
   wsiąka jak czerwony penetrant; w ciemnym motywie świeci jak penetrant fluorescencyjny w ultrafiolecie. */
const Scena = (() => {
  const { PI, sin, cos, tan, sqrt, abs, min, max, exp, hypot, floor, round, atan2 } = Math,
    TW = 256,
    TH = 96;
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
    return o;
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    unit = (a) => {
      const l = hypot(...a) || 1;
      return a.map((x) => x / l);
    };
  const look = (e, at, up) => {
    const z = unit(sub(e, at)),
      x = unit(cross(up, z)),
      y = cross(z, x);
    return new Float32Array([
      x[0],
      y[0],
      z[0],
      0,
      x[1],
      y[1],
      z[1],
      0,
      x[2],
      y[2],
      z[2],
      0,
      -dot(x, e),
      -dot(y, e),
      -dot(z, e),
      1,
    ]);
  };
  const persp = (f, a, n, r) => {
    const t = 1 / tan(f / 2);
    return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, (2 * r * n) / (n - r), 0]);
  };
  const ortho = (s, n, f) =>
    new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
  const LIGHT = unit([-0.52, 0.22, 0.86]),
    FOV = 0.5;
  const HEAD = '#version 300 es\nprecision highp float; precision highp sampler2D;\n';
  const SH = `uniform sampler2D uSh; uniform mat4 uLV; uniform float uLS; float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float cien(vec3 p,float bias){ vec4 q=uLV*vec4(p,1.); vec3 s=q.xyz*.5+.5; if(s.x<0.||s.x>1.||s.y<0.||s.y>1.) return 0.; float a=hash(gl_FragCoord.xy)*6.2832,d=0.,n=0.;
 for(int i=0;i<12;i++){ float r=sqrt((float(i)+.5)/12.),t=a+float(i)*2.39996; float z=texture(uSh,s.xy+vec2(cos(t),sin(t))*r*.055/uLS).r; if(z<s.z-bias){d+=z;n+=1.;} } if(n<.5) return 0.;
 float w=clamp((s.z-d/n)*3.2,.0025*uLS,.075)/uLS,o=0.; for(int i=0;i<22;i++){ float r=sqrt((float(i)+.5)/22.),t=a+float(i)*2.39996; o+=step(texture(uSh,s.xy+vec2(cos(t),sin(t))*r*w).r,s.z-bias); } return o/22.; }`;
  const SRC = {
    gleb: [
      HEAD + 'layout(location=0) in vec3 p; uniform mat4 uVP; void main(){ gl_Position=uVP*vec4(p,1.); }',
      HEAD + 'void main(){}',
    ],
    pod: [
      HEAD +
        'layout(location=0) in vec2 p; uniform mat4 uVP; uniform float uZ; out vec3 w; void main(){ w=vec3(p*60.,uZ); gl_Position=uVP*vec4(w,1.); }',
      HEAD +
        `in vec3 w; out vec4 o; uniform vec3 uTlo; uniform float uNoc,uR; ${SH} void main(){ float s=cien(w,.0012); float d=length(w.xy)/uR; vec3 c=mix(uTlo, uTlo*(uNoc>.5?vec3(.35):vec3(.70,.715,.74)), s*.9); if(uNoc>.5) c+=vec3(.055,.03,.12)*exp(-d*d*.5); o=vec4(c,1.); }`,
    ],
    czesc: [
      HEAD +
        `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 uv; layout(location=3) in float m; uniform mat4 uVP; out vec3 w,nn; out vec2 q; out float k; void main(){ w=p; nn=n; q=uv; k=m; gl_Position=uVP*vec4(p,1.); }`,
      HEAD +
        `in vec3 w,nn; in vec2 q; in float k; out vec4 o; uniform vec3 uL,uEye,uTlo; uniform sampler2D uMapa; uniform float uNoc,uTryb,uGrz; uniform vec2 uFil; ${SH}
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=dot(i,vec3(1.,57.,113.)); vec4 h=fract(sin(vec4(a,a+1.,a+57.,a+58.))*43758.5453),g=fract(sin(vec4(a+113.,a+114.,a+170.,a+171.))*43758.5453); vec4 r=mix(h,g,f.z); vec2 s=mix(r.xz,r.yw,f.x); return mix(s.x,s.y,f.y); }
void main(){ vec3 n=normalize(nn),e=normalize(uEye-w); if(dot(n,e)<0.) n=-n; float s=cien(w+n*.006,.0016),d=max(dot(n,uL),0.)*(1.-s),sk=.5+.5*n.z,fr=pow(1.-max(dot(n,e),0.),3.);
 float ziar=vn(w*90.)*.6+vn(w*210.)*.4; float h=0.; bool jez=k>4.5&&k<5.5; if(k<.5||jez) h=texture(uMapa,q).r; else if(k>1.5&&k<2.5) h=uFil.x; else if(k>2.5&&k<3.5) h=uFil.y; else if(k>7.5) h=q.x*uGrz;
 vec3 baza=vec3(.955,.955,.945)*(.955+.06*ziar)*(k>7.5&&uNoc<.5?.89:1.); if(k>.5&&k<1.5) baza=vec3(.50,.53,.56); if(k>3.5&&k<4.5) baza=vec3(.13,.14,.16); if(k>4.5&&k<5.5) baza=vec3(.36,.37,.39); if(k>5.5&&k<6.5) baza=vec3(.90,.72,.10); if(k>6.5&&k<7.5) baza=vec3(.16,.27,.42);
 float pl=vn(w*17.)*.42+vn(w*43.)*.33+vn(w*120.)*.25; vec3 c;
 if(uTryb>.5&&(k<.5||k>1.5&&k<3.5||jez&&h>.004)){ vec3 r=mix(vec3(.93,.94,.94),mix(vec3(.62,.76,.84),vec3(.07,.20,.36),smoothstep(.0,1.,h)),step(.004,h)); if(uNoc>.5) r=mix(vec3(.22,.18,.32),mix(vec3(.18,.34,.52),vec3(.62,.93,1.),h),step(.004,h)); c=r*(.44+.30*sk+.58*d); }
 else { float dye=h<.003?0.:smoothstep(.30,.66,h+(pl-.5)*.62*(1.-h*.5)); float halo=h<.003?0.:smoothstep(.03,.55,h+(pl-.5)*.24)*.42;
  if(uNoc<.5){ vec3 b=mix(baza,vec3(.93,.45,.47),halo*(k<.5||k>1.5&&k<3.5||k>7.5?1.:jez?.5:0.)); b=mix(b,vec3(.74,.015,.075)*(.86+.28*pl),dye); float w2=max(dot(n,normalize(vec3(.55,-.75,.35))),0.); c=b*(vec3(.335,.355,.39)+vec3(.15,.155,.16)*sk+vec3(.60,.575,.53)*d+vec3(.10,.115,.14)*w2); c+=pow(max(dot(n,normalize(uL+e)),0.),36.)*(1.-s)*(.06+.34*dye); }
  else { vec3 b=baza*vec3(.235,.17,.46); c=b*(.66+.42*sk+.95*d)+vec3(.26,.14,.62)*fr*.42; c=mix(c,vec3(.70,1.,.10)*(.86+.24*sk)*(.92+.2*pl),min(1.,dye+halo*.75)); } }
 o=vec4(c,1.); }`,
    ],
    linia: [
      HEAD +
        'layout(location=0) in vec3 p; uniform mat4 uVP; void main(){ gl_Position=uVP*vec4(p,1.); gl_Position.z-=.0012*gl_Position.w; }',
      HEAD + 'out vec4 o; uniform vec3 uKol; void main(){ o=vec4(uKol,1.); }',
    ],
  };

  // ───────── geometria: tablice wierzchołków + odwzorowanie na węzły modelu (do drgań) ─────────
  class Siatka {
    constructor() {
      this.P = [];
      this.N = [];
      this.U = [];
      this.M = [];
      this.I = [];
      this.W = [];
    }
    get n() {
      return this.P.length / 3;
    }
    v(p, n, u, m, w = null) {
      this.P.push(...p);
      this.N.push(...n);
      this.U.push(...u);
      this.M.push(m);
      this.W.push(w);
      return this.n - 1;
    }
    // powierzchnia (nu+1)x(nv+1) z funkcji f(u,v) → {p, uv, w}
    plat(nu, nv, f, m, odwr = false) {
      const b = this.n,
        id = (i, j) => b + i * (nv + 1) + j;
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const q = f(i / nu, j / nv);
          this.v(q.p, [0, 0, 0], q.uv || [0, 0], q.m ?? m, q.w || null);
        }
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const a = id(i, j),
            c = id(i + 1, j),
            d = id(i + 1, j + 1),
            e = id(i, j + 1);
          if (odwr) this.I.push(a, d, c, a, e, d);
          else this.I.push(a, c, d, a, d, e);
        }
      return this;
    }
    quad(
      a,
      b,
      c,
      d,
      m,
      uv = [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      w = [null, null, null, null],
    ) {
      const n = unit(cross(sub(b, a), sub(d, a))),
        k = [a, b, c, d].map((p, i) => this.v(p, n, uv[i], m, w[i]));
      this.I.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    }
    blok(a, b, m) {
      const [x0, y0, z0] = a,
        [x1, y1, z1] = b;
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], m);
      this.quad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], m);
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], m);
      this.quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], m);
      this.quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], m);
      this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], m);
    }
    walec(c, r, h, m, ns = 28) {
      const b = this.n;
      for (let i = 0; i <= ns; i++) {
        const a = (2 * PI * i) / ns;
        this.v([c[0] + r * cos(a), c[1] + r * sin(a), c[2]], [cos(a), sin(a), 0], [0, 0], m);
        this.v([c[0] + r * cos(a), c[1] + r * sin(a), c[2] + h], [cos(a), sin(a), 0], [0, 0], m);
      }
      for (let i = 0; i < ns; i++) {
        const k = b + 2 * i;
        this.I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
      const s = this.v([c[0], c[1], c[2] + h], [0, 0, 1], [0, 0], m);
      for (let i = 0; i <= ns; i++) {
        const a = (2 * PI * i) / ns;
        this.v([c[0] + r * cos(a), c[1] + r * sin(a), c[2] + h], [0, 0, 1], [0, 0], m);
      }
      for (let i = 0; i < ns; i++) this.I.push(s, s + 1 + i, s + 2 + i);
    }
    gotowa() {
      const n = this.n,
        P = Float32Array.from(this.P),
        I = Uint32Array.from(this.I),
        stale = this.N.some((v, i) => i % 3 === 0 && hypot(this.N[i], this.N[i + 1], this.N[i + 2]) > 0.5);
      const g = {
        n,
        P0: P,
        I,
        U: Float32Array.from(this.U),
        M: Float32Array.from(this.M),
        W: this.W,
        N0: Float32Array.from(this.N),
      };
      g.gl = new Float32Array(n);
      for (let i = 0; i < n; i++) g.gl[i] = hypot(g.N0[3 * i], g.N0[3 * i + 1], g.N0[3 * i + 2]) < 0.5 ? 1 : 0;
      return g;
    }
  }
  const PR = () => Obiekty.P;
  // środek i skala do jednostek sceny
  const OB = {
    lopatka() {
      const p = PR().lopatka,
        S = 1 / 0.062,
        s = new Siatka(),
        rd = PI / 180,
        NX = 14,
        NS = 36;
      const punkt = (xi, z, ze) => {
        const c = p.c0 + (p.c1 - p.c0) * z,
          t = (p.t0 + (p.t1 - p.t0) * z) * (p.krawedz + (1 - p.krawedz) * (1 - xi * xi)),
          b = (p.skret0 + (p.skret1 - p.skret0) * z) * rd,
          h = (p.strzalka0 + (p.strzalka1 - p.strzalka0) * z) * c,
          a = atan2((-4 * h * xi) / c, 1),
          u = (xi * c) / 2 - (sin(a) * ze * t) / 2,
          w = h * (1 - xi * xi) + (cos(a) * ze * t) / 2;
        return [(z * p.H - p.H / 2) * S, (u * cos(b) - w * sin(b)) * S, (u * sin(b) + w * cos(b)) * S];
      };
      const wz = (xi, z) => {
        const x = ((xi + 1) / 2) * NX,
          y = z * NS,
          i = min(NX - 1, floor(x)),
          j = min(NS - 1, floor(y)),
          a = x - i,
          b = y - j,
          id = (i, j) => j * (NX + 1) + i;
        return [
          [id(i, j), (1 - a) * (1 - b)],
          [id(i + 1, j), a * (1 - b)],
          [id(i, j + 1), (1 - a) * b],
          [id(i + 1, j + 1), a * b],
        ];
      };
      for (const ze of [1, -1])
        s.plat(
          110,
          40,
          (a, b) => {
            const xi = -cos(PI * b);
            return { p: punkt(xi, a, ze), uv: [a, (xi + 1) / 2], w: wz(xi, a) };
          },
          0,
          ze < 0,
        );
      for (const xi of [-1, 1])
        s.plat(110, 2, (a, b) => ({ p: punkt(xi, a, 1 - 2 * b), uv: [a, (xi + 1) / 2], w: wz(xi, a) }), 0, xi > 0);
      s.plat(
        40,
        2,
        (a, b) => {
          const xi = -cos(PI * a);
          return { p: punkt(xi, 1, 1 - 2 * b), uv: [1, (xi + 1) / 2], w: wz(xi, 1) };
        },
        0,
      );
      const x0 = (-p.H / 2) * S,
        k = S / 1000,
        HB = 41,
        pr = [
          [0, 15],
          [-6, 15],
          [-8, 9],
          [-13, 8],
          [-17, 14],
          [-21, 13.5],
          [-24, 6.5],
          [-29, 6],
          [-33, 10.5],
          [-37, 9.5],
          [-39, 5],
        ].map(([a, b]) => [x0 + a * k, b * k]),
        obr = [
          ...pr,
          ...pr
            .slice()
            .reverse()
            .map(([a, b]) => [a, -b]),
        ]; // półka i zamek jodełkowy
      for (let i = 0; i < obr.length; i++) {
        const [a, b] = obr[i],
          [c, d] = obr[(i + 1) % obr.length];
        s.quad([a, -HB * k, b], [a, HB * k, b], [c, HB * k, d], [c, -HB * k, d], 1);
      }
      for (const y of [-1, 1])
        for (let i = 0; i < pr.length - 1; i++) {
          const [a, b] = pr[i],
            [c, d] = pr[i + 1],
            Y = y * HB * k;
          y < 0
            ? s.quad([a, Y, b], [c, Y, d], [c, Y, -d], [a, Y, -b], 1)
            : s.quad([a, Y, -b], [c, Y, -d], [c, Y, d], [a, Y, b], 1);
        }
      return {
        s,
        os: (v) => [v[2], v[0], v[1]],
        ziemia: -0.8,
        prom: 1.8,
        sr: [-0.3, 0, 0.02],
        kat: [-0.42, 0.5],
        skala: S,
        punkt: (u, ze = 1) => punkt(u[1] * 2 - 1, u[0], ze),
        amp: 0.13,
      };
    },
    tarcza() {
      const p = PR().tarcza,
        S = 1 / 0.105,
        s = new Siatka(),
        g = p.g / 2,
        k = p.gk / 2,
        nt = 80,
        zt = p.H,
        NA = 180;
      const prof = [];
      for (let i = 0; i <= 5; i++) prof.push([p.R0 + ((p.Rk - p.R0) * i) / 5, p.H]);
      for (let i = 1; i <= 3; i++) prof.push([p.Rk, p.H * (1 - i / 3)]);
      for (let i = 1; i <= 6; i++) prof.push([p.Rk + ((p.R1 - p.Rk) * i) / 6, 0]);
      const mm = prof.length;
      const wz = (a, j) => {
        const x = ((((a / 2 / PI) % 1) + 1) % 1) * nt,
          i = floor(x),
          f = x - i,
          j0 = min(mm - 2, floor(j)),
          h = j - j0,
          id = (i, j) => (i % nt) * mm + j;
        return [
          [id(i, j0), (1 - f) * (1 - h)],
          [id(i + 1, j0), f * (1 - h)],
          [id(i, j0 + 1), (1 - f) * h],
          [id(i + 1, j0 + 1), f * h],
        ];
      };
      const J = (r, z) =>
        z > g * 1.01 && r < p.Rk + k * 1.01
          ? r < p.Rk - k * 0.99 || z > zt + k * 0.9
            ? ((r - p.R0) / (p.Rk - p.R0)) * 5
            : 5 + (1 - max(0, z) / p.H) * 3
          : r <= p.Rk + k
            ? 8
            : 8 + ((r - p.Rk) / (p.R1 - p.Rk)) * 6;
      const obrot = (r0, z0, r1, z1, nr, pierscien) =>
        s.plat(
          NA,
          nr,
          (a, b) => {
            const th = 2 * PI * a,
              r = r0 + (r1 - r0) * b,
              z = z0 + (z1 - z0) * b;
            return {
              p: [r * cos(th) * S, r * sin(th) * S, z * S],
              uv: [a, pierscien ? max(0, (r - p.Rk) / (p.R1 - p.Rk)) : 0],
              w: wz(th, max(0, min(mm - 1, J(r, z)))),
              m: pierscien ? 0 : 0,
            };
          },
          0,
        );
      const f = 0.0012;
      obrot(p.Rk + k, g, p.R1 - f, g, 16, true);
      obrot(p.R1 - f, g, p.R1, g - f, 1, true);
      obrot(p.R1, g - f, p.R1, -g + f, 2, true);
      obrot(p.R1, -g + f, p.R1 - f, -g, 1, true);
      obrot(p.R1 - f, -g, p.Rk - k, -g, 16, true);
      obrot(p.Rk + k, zt + k - f, p.Rk + k, g, 8, false);
      obrot(p.Rk + k - f, zt + k, p.Rk + k, zt + k - f, 1, false);
      obrot(p.R0, zt + k, p.Rk + k - f, zt + k, 12, false);
      obrot(p.R0, zt - k, p.R0, zt + k, 2, false);
      obrot(p.Rk - k, -g, p.Rk - k, zt - k, 6, false);
      obrot(p.Rk - k, zt - k, p.R0, zt - k, 6, false);
      s.uv0 = true;
      for (let i = 0; i < p.ns; i++) {
        const a = (2 * PI * i) / p.ns,
          c = [p.Rs * cos(a) * S, p.Rs * sin(a) * S, (zt + k) * S + 0.0015];
        const b = s.n;
        s.v(c, [0, 0, 1], [0, 0], 4);
        for (let q = 0; q <= 24; q++)
          s.v(
            [c[0] + p.rs * S * cos((2 * PI * q) / 24), c[1] + p.rs * S * sin((2 * PI * q) / 24), c[2]],
            [0, 0, 1],
            [0, 0],
            4,
          );
        for (let q = 0; q < 24; q++) s.I.push(b, b + 1 + q, b + 2 + q);
      }
      return {
        s,
        ziemia: -g * S - 0.16,
        prom: 1.62,
        sr: [0, 0, 0.1],
        kat: [0.35, 0.74],
        skala: S,
        punkt: (u) => {
          const r = p.Rk + (p.R1 - p.Rk) * u[1],
            a = 2 * PI * u[0];
          return [r * cos(a) * S, r * sin(a) * S, g * S + 0.004];
        },
        amp: 0.1,
      };
    },
    most() {
      const p = PR().most,
        S = 1 / 15,
        s = new Siatka(),
        L = 58,
        w = p.wspornik,
        e = (p.B - p.Bs) / 2,
        yc = p.B / 2,
        os = (x, y, z) => [(x - L / 2) * S, (y - yc) * S, z * S];
      const wz = (x, y) => ({ x, y }),
        U = (x, y) => [(x + w) / (L + 2 * w), y / p.B];
      // obrys przekroju: [y, z] dookoła
      const ob = [
        [0, p.h],
        [p.B, p.h],
        [p.B, p.h - 0.22],
        [p.B - e, p.h - 0.34],
        [p.B - e, 0],
        [e, 0],
        [e, p.h - 0.34],
        [0, p.h - 0.22],
        [0, p.h],
      ];
      for (let i = 0; i < ob.length - 1; i++) {
        const [y0, z0] = ob[i],
          [y1, z1] = ob[i + 1],
          ny = max(1, round(hypot(y1 - y0, z1 - z0) / 0.7));
        s.plat(
          128,
          ny,
          (a, b) => {
            const x = -w + (L + 2 * w) * a,
              y = y0 + (y1 - y0) * b,
              z = z0 + (z1 - z0) * b;
            return { p: os(x, y, z), uv: U(x, y), w: wz(x, y), m: 0 };
          },
          0,
          false,
        );
      }
      s.plat(
        128,
        6,
        (a, b) => {
          const x = -w + (L + 2 * w) * a,
            y = 0.9 + (p.B - 1.8) * b;
          return { p: os(x, y, p.h + 0.02), uv: U(x, y), w: wz(x, y), m: 5 };
        },
        5,
        true,
      );
      for (const x of [-w, L + w]) s.quad(os(x, e, 0), os(x, p.B - e, 0), os(x, p.B - e, p.h), os(x, e, p.h), 1);
      for (const y of [0.12, p.B - 0.12])
        for (let i = 0; i <= 30; i++) {
          const x = -w + ((L + 2 * w) * i) / 30;
          s.blok(os(x - 0.05, y - 0.05, p.h), os(x + 0.05, y + 0.05, p.h + 0.95), 1);
        }
      for (const y of [0.12, p.B - 0.12])
        for (const z of [0.55, 0.95]) s.blok(os(-w, y - 0.04, p.h + z - 0.04), os(L + w, y + 0.04, p.h + z + 0.03), 1);
      [14, 44].forEach((x, i) => {
        const f = p.filarB / 2,
          t = p.filarT / 2;
        s.plat(1, 10, (a, b) => ({ p: os(x - t, yc - f + 2 * f * a, -p.filarH * (1 - b)) }), 2 + i, true);
        s.plat(1, 10, (a, b) => ({ p: os(x + t, yc - f + 2 * f * a, -p.filarH * (1 - b)) }), 2 + i);
        s.plat(1, 10, (a, b) => ({ p: os(x - t + 2 * t * a, yc - f, -p.filarH * (1 - b)) }), 2 + i);
        s.plat(1, 10, (a, b) => ({ p: os(x - t + 2 * t * a, yc + f, -p.filarH * (1 - b)) }), 2 + i, true);
        s.blok(os(x - 1.3, yc - f - 0.7, -p.filarH - 0.02), os(x + 1.3, yc + f + 0.7, -p.filarH + 0.28), 1);
      });
      for (const [x0, x1] of [
        [-w - 5, 0],
        [L, L + w + 5],
      ]) {
        const l = x0 < 0,
          xa = l ? -0.4 : L + 0.4;
        s.quad(
          os(l ? -w - 6 : L + 7.5, -2, -p.filarH),
          os(l ? 7.5 : L + w + 6, -2, -p.filarH),
          os(xa, -2, -0.12),
          os(l ? -w - 6 : L + w + 6, -2, -0.12),
          1,
        );
        s.quad(
          os(l ? -w - 6 : L - 7.5, p.B + 2, -p.filarH),
          os(l ? 7.5 : L + w + 6, p.B + 2, -p.filarH),
          os(l ? xa : L + w + 6, p.B + 2, -0.12),
          os(l ? -w - 6 : xa, p.B + 2, -0.12),
          1,
        );
        s.quad(
          os(l ? 7.5 : L - 7.5, -2, -p.filarH),
          os(l ? 7.5 : L - 7.5, p.B + 2, -p.filarH),
          os(xa, p.B + 2, -0.12),
          os(xa, -2, -0.12),
          1,
        );
        s.quad(
          os(l ? -w - 6 : L + w + 6, -2, -0.12),
          os(xa, -2, -0.12),
          os(xa, p.B + 2, -0.12),
          os(l ? -w - 6 : L + w + 6, p.B + 2, -0.12),
          1,
        );
      }
      s.quad(
        os(19, -16, -p.filarH + 0.02),
        os(27.5, -16, -p.filarH + 0.02),
        os(27.5, p.B + 16, -p.filarH + 0.02),
        os(19, p.B + 16, -p.filarH + 0.02),
        5,
      );
      s.quad(
        os(30.5, -16, -p.filarH + 0.02),
        os(39, -16, -p.filarH + 0.02),
        os(39, p.B + 16, -p.filarH + 0.02),
        os(30.5, p.B + 16, -p.filarH + 0.02),
        5,
      );
      return {
        s,
        ziemia: -p.filarH * S,
        prom: 2.02,
        sr: [0, 0, -0.1],
        kat: [-0.5, 0.27],
        skala: S,
        most: true,
        punkt: (u) => os(u[0] * (L + 2 * w) - w, u[1] * p.B, 0),
        os,
        amp: 0.1,
      };
    },
  };

  class Widok {
    constructor(canvas) {
      const gl = (this.gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      }));
      if (!gl) throw Error('Ta przeglądarka nie ma WebGL2');
      this.c = canvas;
      this.P = {};
      this.noc = false;
      this.tlo = [0.965, 0.967, 0.963];
      this.yaw = -0.5;
      this.pitch = 0.6;
      this.zoom = 1;
      this.brudne = true;
      this.a = [];
      this.t = 0;
      this.tryb = 0;
      this.fil = [0, 0];
      this.ins = { g: 0, d: 0 };
      for (const [k, [v, f]] of Object.entries(SRC)) {
        const p = gl.createProgram();
        for (const [t, s] of [
          [gl.VERTEX_SHADER, v],
          [gl.FRAGMENT_SHADER, f],
        ]) {
          const o = gl.createShader(t);
          gl.shaderSource(o, s);
          gl.compileShader(o);
          if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(k + ': ' + gl.getShaderInfoLog(o));
          gl.attachShader(p, o);
        }
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(k + gl.getProgramInfoLog(p));
        const u = {};
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
          const n = gl.getActiveUniform(p, i).name;
          u[n] = gl.getUniformLocation(p, n);
        }
        this.P[k] = { p, u };
      }
      this.SZ = 2048;
      this.ct = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.ct);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT32F, this.SZ, this.SZ, 0, gl.DEPTH_COMPONENT, gl.FLOAT, null);
      for (const [a, b] of [
        [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
        [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_2D, a, b);
      this.fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.ct, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.mt = gl.createTexture();
      this.mapaTeraz = new Float32Array(TW * TH);
      this.mapaCel = new Float32Array(TW * TH);
      this.pv = gl.createVertexArray();
      gl.bindVertexArray(this.pv);
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      gl.enable(gl.DEPTH_TEST);
      this.dod = null;
      this.lin = null;
      this.wgraj();
    }
    vao(o, P, N, U, M, I) {
      const gl = this.gl;
      o.v = o.v || gl.createVertexArray();
      o.b = o.b || [0, 1, 2, 3, 4].map(() => gl.createBuffer());
      gl.bindVertexArray(o.v);
      [
        [P, 3, gl.DYNAMIC_DRAW],
        [N, 3, gl.DYNAMIC_DRAW],
        [U, 2, gl.STATIC_DRAW],
        [M, 1, gl.STATIC_DRAW],
      ].forEach(([d, k, t], i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, o.b[i]);
        gl.bufferData(gl.ARRAY_BUFFER, d, t);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, k, gl.FLOAT, false, 0, 0);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.b[4]);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      o.k = I.length;
      return o;
    }
    ustaw(ob) {
      this.ob = ob;
      const d = (this.d = OB[ob]()),
        g = (this.g = d.s.gotowa());
      this.Pt = Float32Array.from(g.P0);
      this.Nt = new Float32Array(g.n * 3);
      this.normalne();
      this.gm = this.vao(this.gm || {}, this.Pt, this.Nt, g.U, g.M, g.I);
      this.a = [];
      this.W = null;
      [this.yaw, this.pitch] = d.kat;
      this.zoom = 1;
      this.mapaTeraz.fill(0);
      this.mapaCel.fill(0);
      this.fil = [0, 0];
      this.filCel = [0, 0];
      this.prawda(null);
      this.dodatki([]);
      this.wgraj();
      this.brudne = true;
    }
    // bryła z obcego modelu: gotowe trójkąty z wątku obliczeniowego (silnik/podglad.js)
    obcy(G) {
      this.ob = 'obcy';
      const n = G.P.length / 3;
      this.d = { ziemia: G.dol - 0.02, prom: 1.62, sr: [0, 0, 0], kat: [-0.6, 0.42], skala: 1, amp: 0.09 };
      this.g = {
        n,
        P0: G.P,
        I: Uint32Array.from({ length: n }, (_, i) => i),
        U: new Float32Array(2 * n),
        M: new Float32Array(n).fill(8),
        W: null,
        N0: G.N,
        gl: new Float32Array(n),
      };
      this.Pt = Float32Array.from(G.P);
      this.Nt = Float32Array.from(G.N);
      this.gm = this.vao(this.gm || {}, this.Pt, this.Nt, this.g.U, this.g.M, this.g.I);
      this.a = [];
      this.W = null;
      [this.yaw, this.pitch] = this.d.kat;
      this.zoom = 1;
      this.grz = 0;
      this.F = null;
      this.kotwica = null;
      this.dod = null;
      this.tryb = 0;
      this.brudne = true;
    }
    obcyDrgania(o) {
      this.f = o.f;
      this.W = o.W;
    }
    barwa(H) {
      const U = this.g.U;
      U.fill(0);
      if (H) for (let i = 0; i < H.length; i++) U[2 * i] = H[i];
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.gm.b[2]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, U);
      this.grz = 0;
      this.grzCel = H ? 1 : 0;
      this.brudne = true;
    }
    normalne() {
      const { P0, I, gl: gd, N0, n } = this.g,
        P = this.Pt,
        N = this.Nt;
      N.fill(0);
      for (let i = 0; i < I.length; i += 3) {
        const a = 3 * I[i],
          b = 3 * I[i + 1],
          c = 3 * I[i + 2];
        if (!gd[I[i]]) continue;
        const ux = P[b] - P[a],
          uy = P[b + 1] - P[a + 1],
          uz = P[b + 2] - P[a + 2],
          vx = P[c] - P[a],
          vy = P[c + 1] - P[a + 1],
          vz = P[c + 2] - P[a + 2],
          x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx;
        for (const k of [a, b, c]) {
          N[k] += x;
          N[k + 1] += y;
          N[k + 2] += z;
        }
      }
      for (let i = 0; i < n; i++) {
        const k = 3 * i;
        if (!gd[i]) {
          N[k] = N0[k];
          N[k + 1] = N0[k + 1];
          N[k + 2] = N0[k + 2];
          continue;
        }
        const l = 1 / (sqrt(N[k] ** 2 + N[k + 1] ** 2 + N[k + 2] ** 2) || 1);
        N[k] *= l;
        N[k + 1] *= l;
        N[k + 2] *= l;
      }
      if (this.ob === 'tarcza') {
        const m = 180; /* szew obwodu */
      }
    }
    // drgania: W[k] = przemieszczenia węzłów modelu; przeliczamy raz na wierzchołki rysunku
    drgania(o) {
      const g = this.g,
        n = g.n,
        os = this.d.most ? (v) => v : this.d.os || ((v) => v);
      this.f = o.f;
      this.W = o.W.map((w) => {
        const u = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const q = g.W[i];
          if (!q) continue;
          let v = [0, 0, 0];
          if (this.d.most) {
            const X = o.gx,
              Y = o.yt;
            let a = 0;
            while (a < X.length - 2 && q.x > X[a + 1]) a++;
            let b = 0;
            while (b < Y.length - 2 && q.y > Y[b + 1]) b++;
            const s = (q.x - X[a]) / (X[a + 1] - X[a]),
              t = (q.y - Y[b]) / (Y[b + 1] - Y[b]);
            for (const [i1, j1, c] of [
              [a, b, (1 - s) * (1 - t)],
              [a + 1, b, s * (1 - t)],
              [a, b + 1, (1 - s) * t],
              [a + 1, b + 1, s * t],
            ]) {
              const k = o.idx[i1][j1] * 3;
              for (let c2 = 0; c2 < 3; c2++) v[c2] += c * w[k + c2];
            }
          } else for (const [k, c] of q) for (let c2 = 0; c2 < 3; c2++) v[c2] += c * w[k * 3 + c2];
          u.set(os(v), i * 3);
        }
        return u;
      });
    }
    stuknij(sila = 1) {
      if (!this.W) return;
      this.t = 0;
      const r = this.W.map(
          (_, k) => (0.35 + 0.65 * abs(sin(3.7 * k + 1.3 + performance.now() * 0.001))) / (1 + k * 0.32),
        ),
        s = r.reduce((a, b) => a + b, 0);
      this.a = r.map((v) => (v / s) * 1.5 * sila * this.d.amp);
      this.brudne = true;
    }
    mapa(m, fil = [0, 0], tryb = 0) {
      this.mapaCel = m && !tryb ? this.wsiak(m) : m || new Float32Array(TW * TH);
      this.filCel = fil;
      if (tryb !== this.tryb) {
        this.mapaTeraz.set(this.mapaCel);
        this.fil = [...fil];
        this.wgraj();
      }
      this.tryb = tryb;
      this.brudne = true;
      this.rusz = 1;
    }
    // penetrant rozchodzi się w wywoływaczu: rozmycie o stały promień w milimetrach, szew obwodu tarczy zszyty
    wsiak(m) {
      const [rx, ry] = { lopatka: [5, 7], tarcza: [4, 8], most: [3, 6] }[this.ob],
        kol = this.ob === 'tarcza',
        g = (r) => {
          const k = [];
          for (let i = -2 * r; i <= 2 * r; i++) k.push(exp(-0.5 * (i / r) ** 2));
          return k;
        },
        gx = g(rx),
        gy = g(ry),
        a = new Float32Array(TW * TH),
        b = new Float32Array(TW * TH);
      for (let y = 0; y < TH; y++)
        for (let x = 0; x < TW; x++) {
          let s = 0,
            w = 0;
          for (let i = 0; i < gx.length; i++) {
            let q = x + i - 2 * rx;
            if (kol) q = (q + TW) % TW;
            else if (q < 0 || q >= TW) continue;
            s += gx[i] * m[y * TW + q];
            w += gx[i];
          }
          a[y * TW + x] = s / w;
        }
      let mx = 1e-9,
        m0 = 0;
      for (let y = 0; y < TH; y++)
        for (let x = 0; x < TW; x++) {
          let s = 0,
            w = 0;
          for (let i = 0; i < gy.length; i++) {
            const q = y + i - 2 * ry;
            if (q < 0 || q >= TH) continue;
            s += gy[i] * a[q * TW + x];
            w += gy[i];
          }
          const v = (b[y * TW + x] = s / w);
          if (v > mx) mx = v;
          m0 = max(m0, m[y * TW + x]);
        }
      for (let i = 0; i < b.length; i++) b[i] = max((b[i] / mx) * m0 * 0.96, m[i] * 0.55);
      return b;
    }
    wgraj() {
      const gl = this.gl,
        u = this.u8 || (this.u8 = new Uint8Array(TW * TH));
      for (let i = 0; i < u.length; i++) u[i] = min(255, round(this.mapaTeraz[i] * 255));
      gl.bindTexture(gl.TEXTURE_2D, this.mt);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, TW, TH, 0, gl.RED, gl.UNSIGNED_BYTE, u);
      for (const [a, b] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, this.ob === 'tarcza' ? gl.REPEAT : gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_2D, a, b);
    }
    // prawdziwe uszkodzenie: wstążka na powierzchni + punkt zaczepienia podpisu
    prawda(u) {
      this.kotwica = null;
      this.lin = null;
      if (!u) {
        this.brudne = true;
        return;
      }
      const S = new Siatka(),
        d = this.d,
        P = PR()[this.ob],
        L = [];
      const wst = (F, w = 0.011) => {
        for (const f of F) {
          const pk = f,
            N = pk.length;
          for (let i = 0; i < N - 1; i++) {
            const a = pk[i],
              b = pk[i + 1],
              t = unit(sub(b, a)),
              e = unit(sub(this.oko(), a)),
              s = unit(cross(t, e)).map((v) => v * w);
            L.push(
              a[0] - s[0],
              a[1] - s[1],
              a[2] - s[2],
              a[0] + s[0],
              a[1] + s[1],
              a[2] + s[2],
              b[0] + s[0],
              b[1] + s[1],
              b[2] + s[2],
              a[0] - s[0],
              a[1] - s[1],
              a[2] - s[2],
              b[0] + s[0],
              b[1] + s[1],
              b[2] + s[2],
              b[0] - s[0],
              b[1] - s[1],
              b[2] - s[2],
            );
          }
        }
      };
      const lin = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
      let F = [],
        K = null;
      if (this.ob === 'lopatka') {
        const cs = (s) => P.c0 + (P.c1 - P.c0) * s;
        if (u.typ === 'pekniecie') {
          const l = u.a / cs(u.s);
          for (const z of [1.05, -1.05]) F.push(lin(8, (t) => d.punkt([u.s, u.brzeg < 0 ? l * t : 1 - l * t], z)));
          K = d.punkt([u.s, u.brzeg < 0 ? l / 2 : 1 - l / 2]);
        } else if (u.typ === 'ubytek') {
          for (const z of [1.05, -1.05])
            F.push(
              lin(36, (t) =>
                d.punkt(
                  [
                    u.s + (u.R / P.H) * cos(2 * PI * t),
                    max(0, min(1, (u.xi + 1) / 2 + (u.R / cs(u.s)) * sin(2 * PI * t))),
                  ],
                  z,
                ),
              ),
            );
          K = d.punkt([u.s, (u.xi + 1) / 2]);
        } else {
          const s = u.typ === 'luz' ? 0.012 : u.s;
          for (const z of [1.05, -1.05])
            F.push(
              lin(30, (t) => d.punkt([s, u.typ === 'luz' && u.strona ? (u.strona < 0 ? t / 2 : 0.5 + t / 2) : t], z)),
            );
          K = d.punkt([s, 0.5]);
        }
      } else if (this.ob === 'tarcza') {
        const W = P.R1 - P.Rk,
          a = u.th / 2 / PI;
        if (u.typ === 'pekniecie') {
          F.push(lin(8, (t) => d.punkt([a, 1 - (u.a / W) * t])));
          K = d.punkt([a, 1 - u.a / W / 2]);
        } else if (u.typ === 'ubytek') {
          F.push(
            lin(40, (t) => {
              const x = u.r * cos(u.th) + u.R * cos(2 * PI * t),
                y = u.r * sin(u.th) + u.R * sin(2 * PI * t);
              return d.punkt([atan2(y, x) / 2 / PI, max(0, min(1, (hypot(x, y) - P.Rk) / W))]);
            }),
          );
          K = d.punkt([a, (u.r - P.Rk) / W]);
        } else {
          F.push(lin(120, (t) => d.punkt([t, 0.97])));
          K = d.punkt([0.8, 0.97]);
        }
      } else {
        const yy = u.strona > 0 ? [P.B / 2, P.B] : u.strona < 0 ? [0, P.B / 2] : [0, P.B],
          e = (P.B - P.Bs) / 2,
          os = d.os;
        if (u.typ === 'luz') {
          const x = u.filar ? 44 : 14,
            f = P.filarB / 2 + 0.06,
            t = P.filarT / 2 + 0.06,
            y = P.B / 2;
          for (const z of [-P.filarH + 0.5, -P.filarH + 1.1])
            F.push([
              os(x - t, y - f, z),
              os(x + t, y - f, z),
              os(x + t, y + f, z),
              os(x - t, y + f, z),
              os(x - t, y - f, z),
            ]);
          K = os(x, y - f, -P.filarH + 0.8);
        } else {
          const xs = u.typ === 'pekniecie' ? [u.x] : [u.x - u.L / 2, u.x + u.L / 2],
            h = u.typ === 'pekniecie' ? u.a * P.h : 0.1;
          for (const x of xs) {
            if (yy[0] === 0) F.push([os(x, e - 0.05, -0.03), os(x, e - 0.05, max(0.12, h))]);
            if (yy[1] === P.B) F.push([os(x, P.B - e + 0.05, -0.03), os(x, P.B - e + 0.05, max(0.12, h))]);
            F.push([os(x, max(e, yy[0]) - 0.04, -0.03), os(x, min(P.B - e, yy[1]) + 0.04, -0.03)]);
          }
          if (u.typ === 'ubytek')
            for (const y of [max(e, yy[0]), min(P.B - e, yy[1])]) F.push([os(xs[0], y, -0.03), os(xs[1], y, -0.03)]);
          K = os(u.x, yy[0] === 0 ? e : P.B / 2, 0);
        }
      }
      this.F = { F, w: this.ob === 'most' ? 0.014 : 0.011 };
      this.wst = wst;
      this.kotwica = K;
      this.brudne = true;
      this.Lb = L;
    }
    // magnesy, ciężarówka, czujniki
    dodatki(L) {
      if (!L.length) {
        this.dod = null;
        this.brudne = true;
        return;
      }
      const s = new Siatka(),
        P = PR()[this.ob],
        S = this.d.skala;
      for (const q of L) {
        if (this.ob === 'tarcza') {
          const r = P.R1 - 0.009;
          s.walec([r * cos(q.th) * S, r * sin(q.th) * S, (P.g / 2) * S], 0.0085 * S, 0.007 * S, 7);
        } else if (this.ob === 'lopatka') {
          const p = this.d.punkt([min(0.985, q.s), max(0.06, min(0.94, (q.xi + 1) / 2))]);
          s.walec(p, 0.0038 * S, 0.0035 * S, 7);
        } else if (q.typ === 'masa') {
          const o = this.d.os,
            x = q.x,
            h = P.h + 0.03,
            y = 0.95;
          s.blok(o(x - 5, y, h + 0.95), o(x + 3, y + 2.5, h + 3.4), 6);
          s.blok(o(x + 3.3, y, h + 0.7), o(x + 5.5, y + 2.5, h + 3), 7);
          s.blok(o(x - 5, y + 0.2, h + 0.55), o(x + 5.4, y + 2.3, h + 0.95), 4);
          s.blok(o(x + 5.45, y + 0.15, h + 1.7), o(x + 5.53, y + 2.35, h + 2.75), 4);
          for (const wx of [-4.2, -2.9, 1.8, 4.3])
            for (const wy of [y - 0.02, y + 2.12]) {
              const c = o(x + wx, wy, h + 0.5);
              const b = s.n;
              for (let i = 0; i <= 20; i++) {
                const a = (2 * PI * i) / 20;
                for (const k of [0, 0.4 * S])
                  s.v([c[0] + 0.5 * S * cos(a), c[1] + k, c[2] + 0.5 * S * sin(a)], [cos(a), 0, sin(a)], [0, 0], 4);
              }
              for (let i = 0; i < 20; i++) {
                const k = b + 2 * i;
                s.I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
              }
              for (const k of [0, 1]) {
                const m = s.v([c[0], c[1] + k * 0.4 * S, c[2]], [0, k ? 1 : -1, 0], [0, 0], 4);
                for (let i = 0; i <= 20; i++) {
                  const a = (2 * PI * i) / 20;
                  s.v(
                    [c[0] + 0.5 * S * cos(a), c[1] + k * 0.4 * S, c[2] + 0.5 * S * sin(a)],
                    [0, k ? 1 : -1, 0],
                    [0, 0],
                    4,
                  );
                }
                for (let i = 0; i < 20; i++) s.I.push(m, m + 1 + i, m + 2 + i);
              }
            }
        } else
          for (const x of [q.x, 58 - q.x]) {
            const o = this.d.os;
            s.blok(o(x - 0.35, 0.25, P.h), o(x + 0.35, 0.95, P.h + 0.6), 7);
            s.blok(o(x - 0.06, 0.55, P.h + 0.6), o(x + 0.06, 0.67, P.h + 1.7), 6);
          }
      }
      const g = s.gotowa();
      this.dod = this.vao(this.dodB || (this.dodB = {}), g.P0, g.N0, g.U, g.M, g.I);
      this.brudne = true;
    }
    motyw(noc, tlo) {
      this.noc = noc;
      this.tlo = tlo;
      this.brudne = true;
    }
    odl() {
      const a = this.w / max(1, this.h),
        t = tan(FOV / 2);
      return (
        this.d.prom /
        Math.min(
          t * min(a, 3) * min(1, 0.62 + 0.22 * a),
          t * 1.25 * (1 - (this.ins.g + this.ins.d) / max(1, this.c.clientHeight)),
        ) /
        1.12 /
        this.zoom
      );
    }
    oko() {
      const d = this.odl(),
        c = this.d.sr,
        cp = cos(this.pitch);
      return [c[0] + d * cp * sin(this.yaw), c[1] - d * cp * cos(this.yaw), c[2] + d * sin(this.pitch)];
    }
    macierz() {
      const e = this.oko(),
        P = persp(FOV, this.w / max(1, this.h), 0.1, 60),
        y = (this.ins.d - this.ins.g) / max(1, this.c.clientHeight);
      P[9] -= y;
      return mul(P, look(e, this.d.sr, [0, 0, 1]));
    }
    rozmiar() {
      const c = this.c,
        r = min(2, window.devicePixelRatio || 1),
        w = max(1, round(c.clientWidth * r)),
        h = max(1, round(c.clientHeight * r));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
        this.brudne = true;
      }
      this.w = w;
      this.h = h;
    }
    naEkran(p) {
      const M = this.macierz(),
        w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15];
      return [
        (((M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / w) * 0.5 + 0.5) * this.c.clientWidth,
        (0.5 - ((M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / w) * 0.5) * this.c.clientHeight,
      ];
    }
    traf(cx, cy) {
      // promień → najbliższy trójkąt obiektu → {u, v, m}
      const r = this.c.getBoundingClientRect(),
        y = (this.ins.d - this.ins.g) / max(1, this.c.clientHeight),
        nx = ((cx - r.left) / r.width) * 2 - 1,
        ny = 1 - ((cy - r.top) / r.height) * 2 - y,
        e = this.oko(),
        f = unit(sub(this.d.sr, e)),
        x = unit(cross(f, [0, 0, 1])),
        yy = cross(x, f),
        t = tan(FOV / 2),
        a = this.w / this.h,
        D = unit([0, 1, 2].map((i) => f[i] + x[i] * nx * t * a + yy[i] * ny * t)),
        P = this.g.P0,
        I = this.g.I,
        U = this.g.U;
      let b = 1e9,
        h = null;
      for (let i = 0; i < I.length; i += 3) {
        const A = 3 * I[i],
          B = 3 * I[i + 1],
          C = 3 * I[i + 2],
          e1 = [P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]],
          e2 = [P[C] - P[A], P[C + 1] - P[A + 1], P[C + 2] - P[A + 2]],
          q = cross(D, e2),
          d = dot(e1, q);
        if (abs(d) < 1e-12) continue;
        const s = [e[0] - P[A], e[1] - P[A + 1], e[2] - P[A + 2]],
          u = dot(s, q) / d;
        if (u < 0 || u > 1) continue;
        const z = cross(s, e1),
          v = dot(D, z) / d;
        if (v < 0 || u + v > 1) continue;
        const l = dot(e2, z) / d;
        if (l > 0 && l < b) {
          b = l;
          h = [i, u, v];
        }
      }
      if (!h) return null;
      const [i, u, v] = h,
        k = [I[i], I[i + 1], I[i + 2]],
        W = [1 - u - v, u, v],
        m = this.g.M[k[0]];
      return {
        u: k.reduce((s, q, j) => s + W[j] * U[2 * q], 0),
        v: k.reduce((s, q, j) => s + W[j] * U[2 * q + 1], 0),
        m,
        p: [0, 1, 2].map((c) => k.reduce((s, q, j) => s + W[j] * P[3 * q + c], 0)),
      };
    }
    klatka(dt) {
      if (!this.d) return;
      const gl = this.gl;
      this.rozmiar();
      this.t += dt;
      let zyje = false;
      if (this.W && this.a.length) {
        const P = this.Pt,
          P0 = this.g.P0;
        P.set(P0);
        let e = 0;
        this.a.forEach((a, k) => {
          const A = a * exp(-this.t * (1.1 + 0.35 * k));
          if (abs(A) < 4e-4) return;
          e = max(e, abs(A));
          const c = A * sin(2 * PI * this.t * 1.7 * (this.f[k] / this.f[0]) ** 0.5),
            w = this.W[k];
          for (let i = 0; i < P.length; i++) P[i] += c * w[i];
        });
        if (e === 0) this.a = [];
        else zyje = true;
        this.normalne();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.gm.b[0]);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, P);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.gm.b[1]);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.Nt);
        this.brudne = true;
      }
      if ((this.grzCel || 0) !== (this.grz || 0)) {
        const d = this.grzCel - this.grz;
        this.grz = abs(d) < 0.01 ? this.grzCel : this.grz + d * (1 - exp(-dt * 3.2));
        this.brudne = true;
        zyje = true;
      }
      if (this.rusz) {
        let r = 0;
        const k = 1 - exp(-dt * 3.2),
          A = this.mapaTeraz,
          B = this.mapaCel;
        for (let i = 0; i < A.length; i++) {
          const d = B[i] - A[i];
          A[i] += d * k;
          if (abs(d) > r) r = abs(d);
        }
        for (const i of [0, 1]) {
          const d = this.filCel[i] - this.fil[i];
          this.fil[i] += d * k;
          r = max(r, abs(d));
        }
        if (r < 0.004) {
          A.set(B);
          this.fil = [...this.filCel];
          this.rusz = 0;
        }
        this.wgraj();
        this.brudne = true;
        zyje = true;
      }
      if (!this.brudne) return zyje;
      this.brudne = false;
      const R = this.d.prom * 1.35,
        c = this.d.sr,
        LV = mul(
          ortho(R, 0.1, 30),
          look(
            c.map((v, i) => v + LIGHT[i] * 12),
            c,
            [0, 1, 0],
          ),
        ),
        VP = this.macierz(),
        E = this.oko(),
        rys = (o) => {
          gl.bindVertexArray(o.v);
          gl.drawElements(gl.TRIANGLES, o.k, gl.UNSIGNED_INT, 0);
        };
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.viewport(0, 0, this.SZ, this.SZ);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      let q = this.P.gleb;
      gl.useProgram(q.p);
      gl.uniformMatrix4fv(q.u.uVP, false, LV);
      rys(this.gm);
      if (this.dod) rys(this.dod);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.w, this.h);
      gl.clearColor(...this.tlo, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.mt);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.ct);
      const uz = (k) => {
        const q = this.P[k],
          u = q.u;
        gl.useProgram(q.p);
        gl.uniformMatrix4fv(u.uVP, false, VP);
        if (u.uLV) gl.uniformMatrix4fv(u.uLV, false, LV);
        if (u.uLS) gl.uniform1f(u.uLS, R);
        if (u.uSh) gl.uniform1i(u.uSh, 0);
        if (u.uMapa) gl.uniform1i(u.uMapa, 1);
        if (u.uL) gl.uniform3fv(u.uL, LIGHT);
        if (u.uEye) gl.uniform3fv(u.uEye, E);
        if (u.uTlo) gl.uniform3fv(u.uTlo, this.tlo);
        if (u.uNoc) gl.uniform1f(u.uNoc, this.noc ? 1 : 0);
        if (u.uTryb) gl.uniform1f(u.uTryb, this.tryb);
        if (u.uFil) gl.uniform2fv(u.uFil, this.fil);
        if (u.uGrz) gl.uniform1f(u.uGrz, this.grz ?? 0);
        return q;
      };
      if (E[2] > this.d.ziemia + 0.05) {
        // spod spodu podłoże zasłaniałoby część
        q = uz('pod');
        gl.uniform1f(q.u.uZ, this.d.ziemia);
        gl.uniform1f(q.u.uR, this.d.prom);
        gl.bindVertexArray(this.pv);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      uz('czesc');
      rys(this.gm);
      if (this.dod) rys(this.dod);
      if (this.F && this.kotwica) {
        this.Lb.length = 0;
        this.wst(this.F.F, this.F.w);
        const L = new Float32Array(this.Lb);
        this.lv = this.lv || gl.createVertexArray();
        this.lb = this.lb || gl.createBuffer();
        gl.bindVertexArray(this.lv);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lb);
        gl.bufferData(gl.ARRAY_BUFFER, L, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        q = uz('linia');
        gl.uniform3fv(q.u.uKol, this.noc ? [1, 1, 1] : [0.04, 0.05, 0.07]);
        gl.drawArrays(gl.TRIANGLES, 0, L.length / 3);
      }
      gl.bindVertexArray(null);
      return true;
    }
  }
  return { Widok, TW, TH };
})();
