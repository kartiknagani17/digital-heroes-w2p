/**
 * The 3D stage: one fixed, full-screen WebGL canvas that lives behind the whole
 * story. Each chapter of the page owns a group of objects; the group's
 * visibility and choreography are driven by where that chapter's DOM section
 * sits in the viewport, so the 3D world scrolls in lock-step with the story.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { approvedTexture, bibTexture, dotTexture, halftonePlate, INK, labelTexture, proofTexture, ribbonTexture, stampTexture, stickerTexture } from "./textures";

export type ChapterKey = "hero" | "plates" | "warp" | "press" | "proof" | "trophy" | "finale";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ---------- GLSL: simplex noise (Ashima / Ian McEwan, MIT) ---------- */
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const BLOB_VERT = /* glsl */ `
uniform float uTime; uniform float uAmp; uniform float uFreq; uniform vec2 uMouse;
varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
${NOISE}
float disp(vec3 n){
  float d = snoise(n*uFreq + vec3(uTime*0.18)) * uAmp;
  d += snoise(n*uFreq*2.1 - vec3(uTime*0.3)) * uAmp * 0.22;
  d += smoothstep(0.3, 1.0, dot(n, normalize(vec3(uMouse, 0.6)))) * 0.22 * length(uMouse);
  return d;
}
vec3 displaced(vec3 n){ return n * (1.0 + disp(n)); }
void main(){
  vec3 n = normalize(position);
  vec3 t = normalize(cross(n, abs(n.y) < 0.99 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0)));
  vec3 b = cross(n, t);
  float e = 0.012;
  vec3 p0 = displaced(n);
  vec3 p1 = displaced(normalize(n + t*e));
  vec3 p2 = displaced(normalize(n + b*e));
  vec3 nn = normalize(cross(p1 - p0, p2 - p0));
  vD = disp(n);
  vPos = p0;
  vec4 mv = modelViewMatrix * vec4(p0, 1.0);
  vN = normalize(normalMatrix * nn);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const BLOB_FRAG = /* glsl */ `
uniform float uTime; uniform float uOpacity;
varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
void main(){
  float ndv = max(dot(vN, vView), 0.0);
  float fres = pow(1.0 - ndv, 2.4);
  vec3 cC = vec3(0.0, 0.88, 1.0);
  vec3 cM = vec3(1.0, 0.17, 0.84);
  vec3 cY = vec3(1.0, 0.88, 0.3);
  vec3 cV = vec3(0.45, 0.17, 1.0);
  float t = vD * 4.0 + vN.y * 1.2 + vN.x * 0.6 + uTime * 0.12;
  vec3 col = mix(cC, cM, 0.5 + 0.5 * sin(t * 2.6));
  col = mix(col, cV, 0.5 + 0.5 * sin(t * 1.7 + 1.3));
  col = mix(col, cY, smoothstep(0.75, 1.0, 0.5 + 0.5 * sin(t * 2.1 + 2.0)) * 0.7);
  vec3 L = normalize(vec3(0.5, 0.8, 0.6));
  vec3 H = normalize(L + vView);
  float spec = pow(max(dot(vN, H), 0.0), 80.0);
  vec3 base = vec3(0.02, 0.02, 0.035) + col * 0.06;
  vec3 c = mix(base, col, fres) + spec * 0.9 + col * pow(ndv, 6.0) * 0.08;
  // fine halftone shimmer
  float dots = smoothstep(0.55, 0.45, length(fract(gl_FragCoord.xy / 5.0) - 0.5));
  c += col * dots * fres * 0.15;
  gl_FragColor = vec4(pow(max(c, 0.0), vec3(2.2)), uOpacity);
}`;

const POINTS_VERT = /* glsl */ `
attribute float aSize; attribute vec3 aColor; attribute float aSeed;
uniform float uTime; uniform float uScroll; uniform float uPixel;
varying vec3 vColor; varying float vTw;
void main(){
  vec3 p = position;
  p.y = mod(p.y + uScroll * (0.6 + aSeed * 1.4) + 20.0, 40.0) - 20.0;
  p.x += sin(uTime * 0.3 + aSeed * 30.0) * 0.25;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPixel * (30.0 / -mv.z);
  vColor = aColor;
  vTw = 0.55 + 0.45 * sin(uTime * (1.0 + aSeed * 3.0) + aSeed * 50.0);
}`;
const POINTS_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform float uOpacity;
varying vec3 vColor; varying float vTw;
void main(){
  vec4 t = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(vColor, t.a * vTw * uOpacity); // aColor is already linear (THREE.Color)
}`;

/** Scroll-speed "misregistration": the frame splits into offset colour channels, radially. */
const MISREG = {
  uniforms: { tDiffuse: { value: null }, uShift: { value: 0 }, uTime: { value: 0 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uShift; uniform float uTime; varying vec2 vUv;
    void main(){
      vec2 c = vUv - 0.5;
      float d = dot(c, c);
      vec2 dir = normalize(c + 1e-5) * uShift * (0.25 + d * 2.5);
      vec4 base = texture2D(tDiffuse, vUv);
      float r = texture2D(tDiffuse, vUv + dir).r;
      float b = texture2D(tDiffuse, vUv - dir).b;
      vec3 col = vec3(r, base.g, b);
      // gentle vignette lift so colour pools in the centre
      col *= 1.0 - d * 0.35;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

type Fadeable = { mats: THREE.Material[]; base: number[] };

function collectMats(root: THREE.Object3D): Fadeable {
  const mats: THREE.Material[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mm of Array.isArray(m) ? m : [m]) if (!mats.includes(mm)) mats.push(mm);
  });
  for (const m of mats) m.transparent = true;
  return { mats, base: mats.map((m) => m.opacity) };
}
function setOpacity(f: Fadeable, o: number) {
  f.mats.forEach((m, i) => {
    m.opacity = f.base[i] * o;
    m.depthWrite = o > 0.98 && f.base[i] >= 1;
  });
}

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private raf = 0;
  private sections = new Map<ChapterKey, HTMLElement>();
  private mouse = new THREE.Vector2();
  private mouseT = new THREE.Vector2();
  private velocity = 0;
  private scrollY = 0;
  private reduced: boolean;
  private disposed = false;

  private blob!: THREE.Mesh<THREE.IcosahedronGeometry, THREE.ShaderMaterial>;
  private heroItems: { obj: THREE.Object3D; r: number; a: number; y: number; speed: number; spin: THREE.Vector3 }[] = [];
  private heroGroup = new THREE.Group();
  private heroFade!: Fadeable;
  private points!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private plates = new THREE.Group();
  private plateMeshes: THREE.Mesh[] = [];
  private platesFade!: Fadeable;
  private press = new THREE.Group();
  private rollers: THREE.Mesh[] = [];
  private ribbon!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private pressFade!: Fadeable;
  private trophy = new THREE.Group();
  private trophyFade!: Fadeable;
  private sparks!: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private warp = new THREE.Group();
  private warpSets: { mesh: THREE.InstancedMesh; d: { r: number; a: number; z: number; s: number; rx: number; ry: number; vx: number; vy: number }[] }[] = [];
  private warpFade!: Fadeable;
  private sheetGroup = new THREE.Group();
  private sheetU = { value: 0 };
  private stampMesh!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private stampOn = false;
  private stampT = 0;
  private sheetFade!: Fadeable;
  private confetti!: THREE.InstancedMesh;
  private conf: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; w: THREE.Vector3; s: number }[] = [];
  private confArmed = true;
  private confMat!: THREE.MeshStandardMaterial;
  private composer!: EffectComposer;
  private misreg!: ShaderPass;
  private introAt = -1;
  private dummy = new THREE.Object3D();
  private lightC = new THREE.PointLight(INK.c, 30, 30);
  private lightM = new THREE.PointLight(INK.m, 30, 30);

  constructor(private canvas: HTMLCanvasElement) {
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, window.innerWidth < 768 ? 1.5 : 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x000000, 1); // see buildComposer: clears land in the buffer un-linearised
    this.scene.fog = new THREE.Fog(0x060609, 16, 62);

    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(0, 0, 10);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.75;
    pmrem.dispose();

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.25));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(4, 6, 6);
    this.scene.add(key);
    this.lightC.position.set(-5, 2, 4);
    this.lightM.position.set(5, -3, 3);
    this.scene.add(this.lightC, this.lightM);

    this.buildBlob();
    this.buildHeroItems();
    this.buildParticles();
    this.buildPlates();
    this.buildPress();
    this.buildTrophy();
    this.buildWarp();
    this.buildSheet();
    this.buildConfetti();
    this.buildComposer();

    window.addEventListener("resize", this.onResize);
  }

  /* ------------------------------ builders ------------------------------ */

  private buildBlob() {
    const geo = new THREE.IcosahedronGeometry(1, window.innerWidth < 768 ? 64 : 110);
    const mat = new THREE.ShaderMaterial({
      vertexShader: BLOB_VERT,
      fragmentShader: BLOB_FRAG,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uAmp: { value: 0.16 },
        uFreq: { value: 1.05 },
        uMouse: { value: new THREE.Vector2() },
        uOpacity: { value: 1 },
      },
    });
    this.blob = new THREE.Mesh(geo, mat);
    this.blob.scale.setScalar(1.75);
    this.scene.add(this.blob);
  }

  private printed(map: THREE.Texture, w: number, h: number, d = 0.04, edge = "#f4f1ea") {
    const side = new THREE.MeshPhysicalMaterial({ color: edge, roughness: 0.6 });
    const face = new THREE.MeshPhysicalMaterial({ map, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 });
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, side, side, face, face]);
  }

  private buildHeroItems() {
    const r = this.renderer;
    const bib = this.printed(bibTexture(r), 1.6, 1.2);
    const bib2 = this.printed(bibTexture(r, "7", "JO PARK"), 1.6, 1.2);
    const label = this.printed(labelTexture(r), 1.5, 0.94, 0.03, "#14110d");

    const disc = (t: THREE.Texture, rad: number) => {
      const side = new THREE.MeshPhysicalMaterial({ color: "#fafafa", roughness: 0.4 });
      const face = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.04, 96), [side, face, face]);
      m.rotation.x = Math.PI / 2;
      const g = new THREE.Group();
      g.add(m);
      return g;
    };
    const sticker = disc(stickerTexture(r), 0.62);
    const sticker2 = disc(stickerTexture(r, INK.m, "#fff", "WOW"), 0.5);
    const sticker3 = disc(stickerTexture(r, INK.c, INK.k, "GO!"), 0.42);

    // self-inking stamp: handle + body + rubber face
    const stamp = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.46, 0.5, 64),
      new THREE.MeshPhysicalMaterial({ color: "#1d1d24", roughness: 0.25, clearcoat: 1 }),
    );
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.3, 48, 32), new THREE.MeshPhysicalMaterial({ color: INK.m, roughness: 0.2, clearcoat: 1 }));
    knob.position.y = 0.42;
    const faceMat = new THREE.MeshStandardMaterial({ map: stampTexture(r), roughness: 0.7 });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.46, 64), faceMat);
    face.rotation.x = Math.PI / 2;
    face.position.y = -0.251;
    stamp.add(body, knob, face);

    const items: [THREE.Object3D, number, number, number][] = [
      [bib, 3.6, 0.2, 0.6],
      [sticker, 3.1, 1.6, -0.9],
      [label, 3.8, 2.9, 0.3],
      [stamp, 3.2, 4.1, -0.6],
      [sticker2, 2.9, 5.0, 1.1],
      [bib2, 4.2, 3.6, -1.3],
      [sticker3, 2.7, 0.9, 1.4],
    ];
    for (const [obj, rad, a, y] of items) {
      this.heroGroup.add(obj);
      this.heroItems.push({
        obj,
        r: rad,
        a,
        y,
        speed: 0.06 + Math.random() * 0.05,
        spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.6),
      });
    }
    this.scene.add(this.heroGroup);
    this.heroFade = collectMats(this.heroGroup);
  }

  private buildParticles() {
    const n = window.innerWidth < 768 ? 900 : 2200;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const seed = new Float32Array(n);
    const palette = [INK.c, INK.m, INK.y, "#ffffff", "#7a2bff"].map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 40;
      pos[i * 3 + 2] = -Math.random() * 18 + 2;
      const c = palette[i % 9 < 5 ? 3 : i % palette.length];
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = Math.random() < 0.06 ? 4 + Math.random() * 4 : 0.8 + Math.random() * 1.6;
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: POINTS_VERT,
      fragmentShader: POINTS_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uScroll: { value: 0 },
        uPixel: { value: this.renderer.getPixelRatio() },
        uMap: { value: dotTexture() },
        uOpacity: { value: 0.9 },
      },
    });
    this.points = new THREE.Points(geo, mat);
    this.scene.add(this.points);
  }

  private buildPlates() {
    const r = this.renderer;
    (["y", "m", "c", "k"] as const).forEach((ch, i) => {
      const mat = new THREE.MeshBasicMaterial({
        map: halftonePlate(r, ch),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), mat);
      m.renderOrder = i;
      // faint glass substrate so each plate reads as an object when separated
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(3.5, 3.5),
        new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.035, depthWrite: false, side: THREE.DoubleSide }),
      );
      glass.position.z = -0.005;
      m.add(glass);
      this.plates.add(m);
      this.plateMeshes.push(m);
    });
    this.scene.add(this.plates);
    this.platesFade = collectMats(this.plates);
  }

  private buildPress() {
    const steel = new THREE.MeshStandardMaterial({ color: "#2a2a33", metalness: 0.9, roughness: 0.28 });
    const chrome = new THREE.MeshStandardMaterial({ color: "#d9dbe4", metalness: 1, roughness: 0.12 });
    const inks = [INK.c, INK.m, INK.y, "#24242c"];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 5.2, 72, 1), i % 2 ? steel : chrome);
      roller.rotation.z = Math.PI / 2;
      g.add(roller);
      // inked band + grooves give the rotation something to show
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.635, 0.635, 4.2, 72, 1, true),
        new THREE.MeshPhysicalMaterial({ color: inks[i], roughness: 0.25, clearcoat: 1, side: THREE.DoubleSide }),
      );
      band.rotation.z = Math.PI / 2;
      g.add(band);
      for (let k = 0; k < 6; k++) {
        const groove = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.04, 0.04), steel);
        const a = (k / 6) * Math.PI * 2;
        groove.position.set(0, Math.cos(a) * 0.64, Math.sin(a) * 0.64);
        g.add(groove);
      }
      const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.6, 32), chrome);
      capL.rotation.z = Math.PI / 2;
      capL.position.x = -2.9;
      const capR = capL.clone();
      capR.position.x = 2.9;
      g.add(capL, capR);
      g.position.set(0, i % 2 ? -0.66 : 0.66, -3 + i * 2);
      this.press.add(g);
      this.rollers.push(g as unknown as THREE.Mesh);
    }
    const ribbonMat = new THREE.MeshStandardMaterial({ map: ribbonTexture(this.renderer), roughness: 0.55, side: THREE.DoubleSide });
    this.ribbon = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 14, 1, 1), ribbonMat);
    this.ribbon.rotation.x = -Math.PI / 2;
    this.ribbon.material.map!.repeat.set(1, 1);
    this.ribbon.material.map!.wrapT = THREE.RepeatWrapping;
    this.ribbon.material.map!.wrapS = THREE.RepeatWrapping;
    // the ribbon geometry is rotated, so re-map uv so labels run along the travel axis
    const uv = this.ribbon.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 3.5, uv.getX(i));
    uv.needsUpdate = true;
    this.press.add(this.ribbon);
    this.press.rotation.set(0.55, -0.6, 0.12);
    this.scene.add(this.press);
    this.pressFade = collectMats(this.press);
  }

  private buildTrophy() {
    const gold = new THREE.MeshStandardMaterial({ color: "#f0c25a", metalness: 1, roughness: 0.16 });
    const dark = new THREE.MeshPhysicalMaterial({ color: "#121218", roughness: 0.2, clearcoat: 1, metalness: 0.3 });
    // cup profile, revolved
    const prof: THREE.Vector2[] = [
      [0, 0], [0.5, 0], [0.52, 0.06], [0.16, 0.16], [0.11, 0.4], [0.1, 0.8], [0.2, 0.95],
      [0.55, 1.08], [0.82, 1.35], [0.95, 1.75], [0.98, 2.2], [0.93, 2.24], [0.88, 2.2], [0.84, 1.8], [0.7, 1.45], [0.0, 1.2],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const cup = new THREE.Mesh(new THREE.LatheGeometry(prof, 128), gold);
    cup.position.y = 0.7;
    // handles
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 24, 64, Math.PI * 1.1), gold);
      h.position.set(s * 0.95, 2.35, 0);
      h.rotation.z = s > 0 ? -Math.PI / 2 - 0.1 : Math.PI / 2 + 0.1;
      this.trophy.add(h);
    }
    const base1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 1.5), dark);
    base1.position.y = 0.17;
    const base2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 1.2), dark);
    base2.position.y = 0.5;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.18, 0.02), gold);
    plate.position.set(0, 0.17, 0.76);
    // star on top
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.16 : 0.38;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starMesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(star, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4 }),
      gold,
    );
    starMesh.position.set(0, 3.45, -0.06);
    this.trophy.add(cup, base1, base2, plate, starMesh);
    this.trophy.position.y = -1.8;
    const wrap = new THREE.Group();
    wrap.add(this.trophy);
    this.scene.add(wrap);

    // laser sparks
    const n = 400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.4 + Math.random() * 2.2;
      pos.set([Math.cos(a) * r, -1.5 + Math.random() * 4.5, Math.sin(a) * r], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.sparks = new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: "#ffd27a", size: 0.05, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: dotTexture() }),
    );
    wrap.add(this.sparks);
    this.trophyFade = collectMats(wrap);
    this.trophy.userData.wrap = wrap;
  }

  /** Hundreds of printed things streaming through a tunnel past the camera. */
  private buildWarp() {
    const r = this.renderer;
    const narrow = window.innerWidth < 768;
    const kinds: [THREE.BufferGeometry, THREE.Texture, number][] = [
      [new THREE.PlaneGeometry(1.6, 1.2), bibTexture(r, "2026", "TRAIL ULTRA"), 46],
      [new THREE.PlaneGeometry(1.6, 1.2), bibTexture(r, "42", "SAM OKAFOR"), 30],
      [new THREE.CircleGeometry(0.6, 48), stickerTexture(r), 46],
      [new THREE.CircleGeometry(0.5, 48), stickerTexture(r, INK.m, "#fff", "WOW"), 40],
      [new THREE.CircleGeometry(0.45, 48), stickerTexture(r, INK.c, INK.k, "GO!"), 40],
      [new THREE.PlaneGeometry(1.5, 0.94), labelTexture(r), 40],
      [new THREE.CircleGeometry(0.5, 48), stampTexture(r), 24],
    ];
    for (const [geo, map, count] of kinds) {
      const n = Math.round(count * (narrow ? 0.5 : 1));
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.42 }), n);
      mesh.frustumCulled = false;
      const d = Array.from({ length: n }, () => ({
        r: 2.6 + Math.random() * 8,
        a: Math.random() * Math.PI * 2,
        z: -62 + Math.random() * 70,
        s: 0.55 + Math.random() * 0.9,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
        vx: (Math.random() - 0.5) * 1.6,
        vy: (Math.random() - 0.5) * 1.6,
      }));
      this.warp.add(mesh);
      this.warpSets.push({ mesh, d });
    }
    this.scene.add(this.warp);
    this.warpFade = collectMats(this.warp);
  }

  /** A paper proof that unrolls in 3D and takes an APPROVED stamp. */
  private buildSheet() {
    const W = 3.2, H = 4.2;
    const mat = new THREE.MeshStandardMaterial({ map: proofTexture(this.renderer), roughness: 0.75, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uUnroll = this.sheetU;
      sh.vertexShader =
        "uniform float uUnroll;\n" +
        sh.vertexShader
          .replace(
            "#include <beginnormal_vertex>",
            `float sAlong = ${(H / 2).toFixed(2)} - position.y;
            float L = uUnroll * ${H.toFixed(2)};
            float e = max(sAlong - L, 0.0);
            float R = max(0.26 - e * 0.012, 0.08);
            float ang = e / R;
            vec3 objectNormal = e > 0.0 ? vec3(0.0, sin(ang), cos(ang)) : vec3(0.0, 0.0, 1.0);
            #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
            #endif`,
          )
          .replace(
            "#include <begin_vertex>",
            `vec3 transformed = e > 0.0 ? vec3(position.x, ${(H / 2).toFixed(2)} - L - R * sin(ang), R * (1.0 - cos(ang))) : position;`,
          );
    };
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(W, H, 1, 160), mat);
    this.stampMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 1.03),
      new THREE.MeshBasicMaterial({ map: approvedTexture(this.renderer), transparent: true, depthWrite: false, opacity: 0 }),
    );
    this.stampMesh.position.set(0.1, -0.75, 0.03);
    this.stampMesh.rotation.z = 0.16;
    this.sheetGroup.add(sheet, this.stampMesh);
    this.scene.add(this.sheetGroup);
    this.sheetFade = collectMats(sheet);
  }

  /** CMYK paper confetti for the finale. */
  private buildConfetti() {
    const n = window.innerWidth < 768 ? 260 : 560;
    this.confMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.45, metalness: 0.25, transparent: true });
    this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.2), this.confMat, n);
    this.confetti.frustumCulled = false;
    const palette = [INK.c, INK.m, INK.y, "#ffffff", "#f0c25a", "#7a2bff"].map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      this.confetti.setColorAt(i, palette[i % palette.length]);
      this.conf.push({
        p: new THREE.Vector3(0, -100, 0),
        v: new THREE.Vector3(),
        r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        w: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 6),
        s: 0.6 + Math.random() * 0.9,
      });
    }
    this.scene.add(this.confetti);
  }

  private buildComposer() {
    const w = window.innerWidth, h = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.misreg = new ShaderPass(MISREG);
    this.composer.addPass(this.misreg);
    this.composer.addPass(new OutputPass());
  }

  /* ------------------------------ public API ------------------------------ */
  /** Camera flies in from deep space — call when the curtain lifts. */
  playIntro() {
    if (this.introAt < 0) this.introAt = this.clock.elapsedTime;
  }
  setStamp(on: boolean) {
    if (on !== this.stampOn) this.stampT = 0;
    this.stampOn = on;
  }

  register(key: ChapterKey, el: HTMLElement) {
    this.sections.set(key, el);
  }
  setMouse(x: number, y: number) {
    this.mouseT.set(x, y);
  }
  setScroll(y: number, velocity: number) {
    this.scrollY = y;
    this.velocity = velocity;
  }
  start() {
    this.clock.start();
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.composer?.dispose();
    this.renderer.dispose();
  }

  /* ------------------------------ per-frame ------------------------------ */

  private onResize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
  };

  /** Where is a chapter? p: 0→1 from entering bottom to leaving top; e/x: enter/exit; s: sticky progress. */
  private chapter(key: ChapterKey) {
    const el = this.sections.get(key);
    if (!el) return { p: 0, e: 0, x: 0, s: 0, w: 0 };
    const vh = window.innerHeight;
    const r = el.getBoundingClientRect();
    const total = r.height + vh;
    const p = (vh - r.top) / total;
    const a = vh / total;
    const e = smooth(p / a);
    const x = smooth((p - (1 - a)) / a);
    const s = clamp((p - a) / Math.max(1e-3, 1 - 2 * a));
    const w = p <= 0 || p >= 1 ? 0 : e * (1 - x);
    return { p, e, x, s, w };
  }

  private frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    const motion = this.reduced ? 0.15 : 1;
    this.mouse.lerp(this.mouseT, 1 - Math.pow(0.0015, dt));
    const vel = clamp(Math.abs(this.velocity) / 40, 0, 1);
    const narrow = window.innerWidth < 768;

    // camera parallax
    this.camera.position.x = this.mouse.x * 0.45;
    this.camera.position.y = this.mouse.y * 0.3;
    const intro = this.introAt < 0 ? 0 : clamp((t - this.introAt) / 3.2);
    const ei = 1 - Math.pow(1 - intro, 4);
    this.camera.position.z = mix(30, 10, ei);
    this.camera.rotation.z = 0;
    this.camera.lookAt(0, 0, 0);
    this.camera.rotateZ(mix(-0.5, 0, ei));

    const hero = this.chapter("hero");
    const plates = this.chapter("plates");
    const press = this.chapter("press");
    const trophy = this.chapter("trophy");
    const warp = this.chapter("warp");
    const proof = this.chapter("proof");
    const finale = this.chapter("finale");

    /* blob: centre stage in the hero, drifts right through the manifesto, returns for the finale */
    const b = this.blob;
    const bu = b.material.uniforms;
    bu.uTime.value = t * motion;
    bu.uMouse.value.copy(this.mouse);
    bu.uAmp.value = mix(bu.uAmp.value, 0.15 + vel * 0.3 + hero.s * 0.06, 0.08);
    const heroBlobW = hero.p < 1 ? 1 - hero.x : 0;
    const finW = finale.e;
    if (heroBlobW >= finW) {
      const drift = easeInOut(clamp(hero.s * 1.4));
      b.position.set(mix(narrow ? 0 : 1.5, narrow ? 0.6 : 2.7, drift), hero.x * 6 + (narrow ? mix(1.4, 1.8, drift) : 0), 0);
      b.scale.setScalar(mix(1.75, narrow ? 1 : 1.25, drift) * (narrow ? 0.8 : 1));
      bu.uOpacity.value = heroBlobW;
    } else {
      b.position.set(0, -(1 - finale.e) * 6, -1);
      b.scale.setScalar((narrow ? 1.4 : 2.1) * mix(0.6, 1, finale.e));
      bu.uOpacity.value = finW;
    }
    b.rotation.y = t * 0.08 * motion + this.mouse.x * 0.3;
    b.rotation.x = this.mouse.y * -0.2;
    b.visible = bu.uOpacity.value > 0.005;

    /* hero objects orbit the blob, then scatter outward as the story begins */
    const scatter = easeInOut(clamp(hero.s * 1.6));
    const heroW = (1 - scatter) * (hero.p < 1 ? 1 : 0);
    this.heroGroup.visible = heroW > 0.01;
    if (this.heroGroup.visible) {
      setOpacity(this.heroFade, heroW);
      this.heroItems.forEach((it, i) => {
        const a = it.a + t * it.speed * motion + this.scrollY * 0.0004;
        const rr = it.r * (narrow ? 0.62 : 1) * (1 + scatter * 1.8);
        it.obj.position.set(
          Math.cos(a) * rr + b.position.x * 0.9,
          it.y * (narrow ? 1.3 : 1) + (narrow ? 1.6 : 0) + Math.sin(t * 0.6 + i) * 0.18 + scatter * (i % 2 ? 3 : -3) - hero.x * 4,
          Math.sin(a) * rr * 0.55 + scatter * 3,
        );
        it.obj.rotation.x += it.spin.x * dt * motion;
        it.obj.rotation.y += it.spin.y * dt * motion + vel * dt * 2;
        it.obj.rotation.z += it.spin.z * dt * motion;
        it.obj.scale.setScalar(narrow ? 0.7 : 1);
      });
    }

    /* particles: ever-present ink dust, pushed by scroll speed */
    const pu = this.points.material.uniforms;
    pu.uTime.value = t * motion;
    pu.uScroll.value = this.scrollY * 0.004;
    this.points.rotation.y = this.mouse.x * 0.08;

    /* plates: stacked artwork → exploded CMYK separations → re-registered */
    this.plates.visible = plates.w > 0.001;
    if (this.plates.visible) {
      setOpacity(this.platesFade, plates.w);
      const s = plates.s;
      const open = smooth((s - 0.08) / 0.32) * (1 - smooth((s - 0.78) / 0.18));
      this.plates.position.set(narrow ? 0 : mix(0, 0.2, open), (1 - plates.e) * -7 + plates.x * 7 + (narrow ? 0.2 : -0.2), 0);
      this.plates.rotation.set(mix(0, -0.5, open) + this.mouse.y * 0.1, mix(0, 0.85, open) + this.mouse.x * 0.15, mix(0, 0.12, open));
      const sc = narrow ? 0.62 : 0.78;
      this.plates.scale.setScalar(sc);
      this.plateMeshes.forEach((m, i) => {
        const z = (i - 1.5) * open * 1.5;
        m.position.set((i - 1.5) * open * 0.35, (i - 1.5) * open * -0.12, z);
        // slight mis-registration wobble while apart
        m.rotation.z = Math.sin(t * 0.8 + i) * 0.02 * open;
      });
    }

    /* press: rollers spin, the printed web runs through them */
    this.press.visible = press.w > 0.001;
    if (this.press.visible) {
      setOpacity(this.pressFade, press.w);
      const speed = (0.6 + vel * 4) * motion;
      this.rollers.forEach((r, i) => (r.rotation.x += dt * speed * 1.6 * (i % 2 ? 1 : -1)));
      this.ribbon.material.map!.offset.x -= dt * speed * 0.16;
      this.press.position.set(narrow ? 0 : 2.1, (1 - press.e) * -7 + press.x * 7 + (narrow ? 0.4 : 0.3), mix(-2.6, -0.6, press.s));
      this.press.rotation.set(0.55 + this.mouse.y * 0.1, mix(-0.9, -0.3, press.s) + this.mouse.x * 0.15, 0.12);
      this.press.scale.setScalar(narrow ? 0.5 : 0.72);
    }

    /* trophy: rises, turns in the light, throws sparks */
    const wrap = this.trophy.userData.wrap as THREE.Group;
    wrap.visible = trophy.w > 0.001;
    if (wrap.visible) {
      setOpacity(this.trophyFade, trophy.w);
      wrap.position.set(narrow ? 0 : -2.2, (1 - trophy.e) * -7 + trophy.x * 7, 0);
      wrap.scale.setScalar(narrow ? 0.75 : 1);
      this.trophy.rotation.y = trophy.s * Math.PI * 2.2 + t * 0.25 * motion + this.mouse.x * 0.4;
      this.trophy.rotation.x = this.mouse.y * 0.1;
      this.sparks.rotation.y = -t * 0.15;
      const sp = this.sparks.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < sp.count; i++) {
        let y = sp.getY(i) + dt * (0.4 + (i % 7) * 0.12) * motion;
        if (y > 3.2) y = -1.5;
        sp.setY(i, y);
      }
      sp.needsUpdate = true;
    }

    /* warp: the tunnel of prints, speed tied to scroll velocity */
    this.warp.visible = warp.w > 0.001;
    if (this.warp.visible) {
      setOpacity(this.warpFade, warp.w);
      const speed = (5 + vel * 70) * motion;
      this.warp.rotation.z = t * 0.06 + warp.s * 2.2;
      this.warp.position.y = (1 - warp.e) * -6 + warp.x * 6;
      for (const set of this.warpSets) {
        set.d.forEach((d, i) => {
          d.z += speed * dt;
          if (d.z > 10) d.z -= 72;
          d.rx += d.vx * dt * motion;
          d.ry += d.vy * dt * motion;
          const a = d.a + t * 0.04;
          this.dummy.position.set(Math.cos(a) * d.r, Math.sin(a) * d.r, d.z);
          this.dummy.rotation.set(d.rx, d.ry, a);
          this.dummy.scale.setScalar(d.s * clamp((d.z + 62) / 12));
          this.dummy.updateMatrix();
          set.mesh.setMatrixAt(i, this.dummy.matrix);
        });
        set.mesh.instanceMatrix.needsUpdate = true;
      }
    }

    /* proof sheet: unrolls, holds, takes the stamp, then lifts away */
    this.sheetGroup.visible = proof.w > 0.001;
    if (this.sheetGroup.visible) {
      const sheetW = proof.w * (narrow ? 0.28 : 1); // on phones it sits behind the copy
      setOpacity(this.sheetFade, sheetW);
      this.sheetU.value = mix(0.04, 1, easeInOut(clamp((proof.p - 0.12) / 0.3)));
      this.stampT = Math.min(1, this.stampT + dt * (this.stampOn ? 3.2 : 6));
      const st = this.stampOn ? this.stampT : 1 - this.stampT;
      const back = (k: number) => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
      this.stampMesh.scale.setScalar(this.stampOn ? mix(3.2, 1, back(this.stampT)) : 1);
      this.stampMesh.material.opacity = clamp(st * 1.6) * sheetW;
      const thump = this.stampOn ? Math.max(0, 1 - this.stampT * 3) * Math.sin(this.stampT * 60) * 0.05 : 0;
      this.sheetGroup.position.set(narrow ? 0 : -3.2, (narrow ? -0.4 : -1.35) + (1 - proof.e) * -6 + proof.x * 6 + thump, narrow ? -1.5 : 0);
      this.sheetGroup.rotation.set(-0.12 + this.mouse.y * 0.12 + Math.sin(t * 0.6) * 0.03, 0.32 + this.mouse.x * 0.2, -0.04 + Math.sin(t * 0.4) * 0.02);
      this.sheetGroup.scale.setScalar(narrow ? 0.62 : 0.66);
    }

    /* confetti: bursts when the finale arrives, then drifts down forever */
    this.confetti.visible = finale.w > 0.01;
    if (finale.e < 0.05) this.confArmed = true;
    if (this.confetti.visible) {
      this.confMat.opacity = finale.e;
      if (this.confArmed && finale.e > 0.45) {
        this.confArmed = false;
        for (const c of this.conf) {
          c.p.set((Math.random() - 0.5) * 1.5, -2.6 + Math.random() * 0.5, (Math.random() - 0.5) * 1.5);
          const a = Math.random() * Math.PI * 2;
          const sp = 5 + Math.random() * 9;
          c.v.set(Math.cos(a) * sp * 0.7, 6 + Math.random() * 10, Math.sin(a) * sp * 0.4);
        }
      }
      this.conf.forEach((c, i) => {
        c.v.y -= 9 * dt;
        c.v.multiplyScalar(1 - Math.min(1, 2.2 * dt));
        if (c.v.y < -1.4) c.v.y = -1.4;
        c.v.x += Math.sin(t * 2.3 + i) * dt * 1.2;
        c.p.addScaledVector(c.v, dt);
        if (c.p.y < -7) {
          c.p.set((Math.random() - 0.5) * 16, 6 + Math.random() * 3, (Math.random() - 0.5) * 6);
          c.v.set(0, -0.8, 0);
        }
        c.r.addScaledVector(c.w, dt * motion);
        this.dummy.position.copy(c.p);
        this.dummy.rotation.set(c.r.x, c.r.y, c.r.z);
        this.dummy.scale.setScalar(c.s);
        this.dummy.updateMatrix();
        this.confetti.setMatrixAt(i, this.dummy.matrix);
      });
      this.confetti.instanceMatrix.needsUpdate = true;
    }

    // coloured lights orbit slowly for living reflections
    this.lightC.position.set(Math.cos(t * 0.4) * 6, 2 + Math.sin(t * 0.3) * 2, 4);
    this.lightM.position.set(Math.cos(t * 0.4 + Math.PI) * 6, -2, 4);

    const mu = this.misreg.uniforms;
    mu.uShift.value = mix(mu.uShift.value, (0.0012 + vel * 0.028) * motion, 0.12);
    mu.uTime.value = t;
    this.composer.render(dt);
  }
}
