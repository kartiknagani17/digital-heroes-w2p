/**
 * Procedural canvas textures for the 3D stage — every "printed" object in the
 * scene is drawn here at runtime, so the site ships with zero image assets.
 */
import * as THREE from "three";

export const INK = {
  c: "#00e1ff",
  m: "#ff2bd6",
  y: "#ffe14d",
  k: "#0b0b10",
  paper: "#f4f1ea",
};

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return { c, ctx };
}

function tex(c: HTMLCanvasElement, renderer?: THREE.WebGLRenderer) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  t.needsUpdate = true;
  return t;
}

function crop(ctx: CanvasRenderingContext2D, w: number, h: number, inset: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  const l = 34;
  for (const [x, y, dx, dy] of [
    [inset, inset, 1, 1],
    [w - inset, inset, -1, 1],
    [inset, h - inset, 1, -1],
    [w - inset, h - inset, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x - dx * 14, y);
    ctx.lineTo(x + dx * l, y);
    ctx.moveTo(x, y - dy * 14);
    ctx.lineTo(x, y + dy * l);
    ctx.stroke();
  }
}

/** Race bib: number, runner name, sponsor band, safety-pin holes. */
export function bibTexture(renderer: THREE.WebGLRenderer, num = "128", name = "ALEX MORGAN") {
  const W = 1024, H = 768;
  const { c, ctx } = canvas(W, H);
  ctx.fillStyle = INK.paper;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, INK.m);
  g.addColorStop(1, "#7a2bff");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 150);
  ctx.fillStyle = "#fff";
  ctx.font = "800 64px 'Arial Black', Arial, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("RIVERSIDE 10K", 60, 78);
  ctx.textAlign = "right";
  ctx.font = "700 40px Arial, sans-serif";
  ctx.fillText("2026", W - 60, 80);
  ctx.textAlign = "center";
  ctx.fillStyle = INK.k;
  ctx.font = "900 330px 'Arial Black', Arial, sans-serif";
  ctx.fillText(num, W / 2, 400);
  ctx.font = "700 56px Arial, sans-serif";
  ctx.fillText(name, W / 2, 620);
  ctx.fillStyle = INK.c;
  ctx.fillRect(0, H - 60, W, 60);
  ctx.fillStyle = "#cfcac0";
  for (const [x, y] of [[50, 200], [W - 50, 200], [50, H - 110], [W - 50, H - 110]]) {
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  return tex(c, renderer);
}

/** Circular sticker with a starburst and arched type. */
export function stickerTexture(renderer: THREE.WebGLRenderer, bg = INK.y, fg = INK.k, word = "HERO") {
  const S = 1024;
  const { c, ctx } = canvas(S, S);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);
  ctx.translate(S / 2, S / 2);
  ctx.fillStyle = fg;
  ctx.beginPath();
  const spikes = 16;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 300 : 230;
    const a = (i / (spikes * 2)) * Math.PI * 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = bg;
  ctx.font = "900 170px 'Arial Black', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(word, 0, 10);
  ctx.fillStyle = fg;
  ctx.font = "800 52px Arial, sans-serif";
  const text = "• DIGITAL HEROES • PRINT HOUSE ";
  for (let i = 0; i < text.length; i++) {
    ctx.save();
    ctx.rotate((i / text.length) * Math.PI * 2);
    ctx.fillText(text[i], 0, -405);
    ctx.restore();
  }
  return tex(c, renderer);
}

/** Product label: honey-jar style roll label with batch code. */
export function labelTexture(renderer: THREE.WebGLRenderer) {
  const W = 1024, H = 640;
  const { c, ctx } = canvas(W, H);
  ctx.fillStyle = "#14110d";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = INK.y;
  ctx.lineWidth = 6;
  ctx.strokeRect(30, 30, W - 60, H - 60);
  ctx.lineWidth = 2;
  ctx.strokeRect(46, 46, W - 92, H - 92);
  ctx.fillStyle = INK.y;
  ctx.textAlign = "center";
  ctx.font = "italic 400 70px Georgia, serif";
  ctx.fillText("Wild", W / 2, 190);
  ctx.font = "900 150px 'Arial Black', Arial, sans-serif";
  ctx.fillText("HONEY", W / 2, 345);
  ctx.font = "600 34px 'Courier New', monospace";
  ctx.fillText("BATCH A-1027 · BEST BEFORE 06/2028", W / 2, 470);
  // hexagons
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 9; i++) {
    const x = 120 + i * 100;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.lineTo(x + Math.cos(a) * 26, 545 + Math.sin(a) * 26);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return tex(c, renderer);
}

/** Rubber-stamp face: mirrored text in red ink. */
export function stampTexture(renderer: THREE.WebGLRenderer) {
  const S = 768;
  const { c, ctx } = canvas(S, S);
  ctx.fillStyle = "#1a1a1f";
  ctx.fillRect(0, 0, S, S);
  ctx.translate(S / 2, S / 2);
  ctx.strokeStyle = "#ff3b3b";
  ctx.fillStyle = "#ff3b3b";
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(0, 0, 300, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 255, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(-0.18);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 120px 'Arial Black', Arial, sans-serif";
  ctx.fillText("PASSED", 0, -10);
  ctx.font = "700 44px 'Courier New', monospace";
  ctx.fillText("QC · 01.12.26", 0, 90);
  return tex(c, renderer);
}

/** A long sheet of printed labels for the press ribbon (tiles horizontally). */
export function ribbonTexture(renderer: THREE.WebGLRenderer) {
  const W = 2048, H = 512;
  const { c, ctx } = canvas(W, H);
  ctx.fillStyle = INK.paper;
  ctx.fillRect(0, 0, W, H);
  const colors = [INK.c, INK.m, INK.y, "#7a2bff"];
  const n = 4;
  const cw = W / n;
  for (let i = 0; i < n; i++) {
    const x = i * cw;
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.roundRect(x + 40, 70, cw - 80, H - 140, 40);
    ctx.fill();
    ctx.fillStyle = i === 2 ? INK.k : "#fff";
    ctx.font = "900 150px 'Arial Black', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(1040 + i * 7), x + cw / 2, H / 2 - 20);
    ctx.font = "700 34px Arial, sans-serif";
    ctx.fillText(["AMELIA HART", "LI WEI", "JO PARK", "K. MENSAH"][i], x + cw / 2, H / 2 + 100);
    crop(ctx, cw, H, 22, "rgba(0,0,0,.35)");
    ctx.translate(cw, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // registration strip
  ctx.fillStyle = INK.k;
  for (let x = 0; x < W; x += 64) ctx.fillRect(x, 0, 28, 14);
  for (let x = 32; x < W; x += 64) ctx.fillRect(x, H - 14, 28, 14);
  const t = tex(c, renderer);
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

/**
 * One colour separation of the "HERO" artwork rendered as a rotated halftone
 * screen — the way a real plate sees the world.
 */
export function halftonePlate(renderer: THREE.WebGLRenderer, channel: "c" | "m" | "y" | "k") {
  const S = 1024;
  // 1) draw the source artwork as a greyscale coverage map for this channel
  const src = canvas(S, S);
  const s = src.ctx;
  s.fillStyle = "#000";
  s.fillRect(0, 0, S, S);
  const cov: Record<typeof channel, () => void> = {
    c: () => {
      const g = s.createRadialGradient(S * 0.3, S * 0.3, 40, S * 0.4, S * 0.45, S * 0.7);
      g.addColorStop(0, "#fff");
      g.addColorStop(1, "#000");
      s.fillStyle = g;
      s.fillRect(0, 0, S, S);
    },
    m: () => {
      s.fillStyle = "#fff";
      s.beginPath();
      const spikes = 5;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? 380 : 160;
        const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
        s.lineTo(S / 2 + Math.cos(a) * r, S / 2 + 30 + Math.sin(a) * r);
      }
      s.closePath();
      s.fill();
    },
    y: () => {
      const g = s.createLinearGradient(0, S, S, 0);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.6, "#555");
      g.addColorStop(1, "#000");
      s.fillStyle = g;
      s.beginPath();
      s.arc(S / 2, S / 2, 470, 0, Math.PI * 2);
      s.fill();
    },
    k: () => {
      s.fillStyle = "#fff";
      s.font = "900 300px 'Arial Black', Arial, sans-serif";
      s.textAlign = "center";
      s.textBaseline = "middle";
      s.fillText("HERO", S / 2, S / 2 + 40);
    },
  };
  cov[channel]();
  const data = s.getImageData(0, 0, S, S).data;

  // 2) halftone it at the classic screen angle for the channel
  const out = canvas(S, S);
  const o = out.ctx;
  const angle = { c: 15, m: 75, y: 0, k: 45 }[channel] * (Math.PI / 180);
  const color = { c: INK.c, m: INK.m, y: INK.y, k: "#ffffff" }[channel];
  const step = 18;
  o.fillStyle = color;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const R = S * 0.75;
  for (let u = -R; u < R; u += step) {
    for (let v = -R; v < R; v += step) {
      const x = S / 2 + u * cos - v * sin;
      const y = S / 2 + u * sin + v * cos;
      if (x < 0 || y < 0 || x >= S || y >= S) continue;
      const lum = data[((y | 0) * S + (x | 0)) * 4] / 255;
      if (lum < 0.04) continue;
      o.beginPath();
      o.arc(x, y, (step / 2) * Math.sqrt(lum) * 1.05, 0, Math.PI * 2);
      o.fill();
    }
  }
  // plate frame + registration targets
  o.strokeStyle = color;
  o.globalAlpha = 0.7;
  o.lineWidth = 4;
  o.strokeRect(8, 8, S - 16, S - 16);
  for (const [x, y] of [[60, 60], [S - 60, 60], [60, S - 60], [S - 60, S - 60]]) {
    o.beginPath();
    o.arc(x, y, 18, 0, Math.PI * 2);
    o.moveTo(x - 32, y);
    o.lineTo(x + 32, y);
    o.moveTo(x, y - 32);
    o.lineTo(x, y + 32);
    o.stroke();
  }
  return tex(out.c, renderer);
}

/** Soft round sprite for particles. */
export function dotTexture() {
  const S = 64;
  const { c, ctx } = canvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,.8)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

/** A full proof sheet: job header, the artwork, crop marks and a CMYK control strip. */
export function proofTexture(renderer: THREE.WebGLRenderer) {
  const W = 1024, H = 1344;
  const { c, ctx } = canvas(W, H);
  ctx.fillStyle = "#fbf9f4";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK.k;
  ctx.font = "700 30px 'Courier New', monospace";
  ctx.fillText("PROOF v2 · ORDER DH-1027", 70, 90);
  ctx.textAlign = "right";
  ctx.fillText("RACE BIB · 210×148", W - 70, 90);
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(0,0,0,.12)";
  ctx.fillRect(70, 112, W - 140, 2);
  // the artwork, framed by crop marks
  const art = bibTexture(renderer, "128", "ALEX MORGAN").image as HTMLCanvasElement;
  const ax = 130, ay = 190, aw = W - 260, ah = aw * 0.75;
  ctx.shadowColor = "rgba(0,0,0,.18)";
  ctx.shadowBlur = 30;
  ctx.drawImage(art, ax, ay, aw, ah);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = INK.m;
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.strokeRect(ax + 24, ay + 24, aw - 48, ah - 48);
  ctx.setLineDash([]);
  ctx.strokeStyle = INK.k;
  ctx.lineWidth = 2;
  for (const [x, y, dx, dy] of [[ax, ay, -1, -1], [ax + aw, ay, 1, -1], [ax, ay + ah, -1, 1], [ax + aw, ay + ah, 1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * 12, y);
    ctx.lineTo(x + dx * 60, y);
    ctx.moveTo(x, y + dy * 12);
    ctx.lineTo(x, y + dy * 60);
    ctx.stroke();
  }
  // notes
  ctx.fillStyle = INK.k;
  ctx.font = "600 28px Arial, sans-serif";
  const notes = ["✓ Safe area respected", "✓ 3 mm bleed", "✓ 2,400 names merged from CSV", "✓ Fonts outlined"];
  notes.forEach((n, i) => ctx.fillText(n, 110, ay + ah + 110 + i * 52));
  // CMYK control strip
  const sw = (W - 140) / 12;
  const strip = [INK.c, INK.m, INK.y, INK.k];
  for (let i = 0; i < 12; i++) {
    ctx.globalAlpha = 1 - Math.floor(i / 4) * 0.3;
    ctx.fillStyle = strip[i % 4];
    ctx.fillRect(70 + i * sw, H - 120, sw - 4, 50);
  }
  ctx.globalAlpha = 1;
  return tex(c, renderer);
}

/** Red "APPROVED" rubber-stamp impression on a transparent background. */
export function approvedTexture(renderer: THREE.WebGLRenderer) {
  const W = 1024, H = 460;
  const { c, ctx } = canvas(W, H);
  ctx.translate(W / 2, H / 2);
  ctx.strokeStyle = "#ff2d3d";
  ctx.fillStyle = "#ff2d3d";
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.roundRect(-470, -190, 940, 380, 40);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(-440, -160, 880, 320, 26);
  ctx.stroke();
  ctx.font = "900 190px 'Arial Black', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("APPROVED", 0, 0, 820);
  // ink-starved grain so it reads as a real impression
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 2600; i++) {
    ctx.globalAlpha = Math.random() * 0.9;
    ctx.beginPath();
    ctx.arc(Math.random() * W, Math.random() * H, Math.random() * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  return tex(c, renderer);
}
