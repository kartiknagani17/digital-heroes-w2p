// Dev-only: renders every seed template to SVG + PNG in .tmp/ for eyeballing.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse, type Font } from "opentype.js";
import { Resvg } from "@resvg/resvg-js";
import { products, sampleRows } from "../src/lib/catalog/seed-data";
import { buildScene, sceneToSvg } from "../src/lib/design/render";
import { preflight } from "../src/lib/design/preflight";
import { FONTS, FONT_KEYS, type FontKey } from "../src/lib/design/types";

const fonts = new Map<FontKey, Font>();
for (const k of FONT_KEYS) {
  const b = readFileSync(path.join("public/fonts", FONTS[k].file));
  fonts.set(k, parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
}
for (const p of products) {
  for (const t of p.templates) {
    const row = sampleRows[p.slug]?.[1] ?? null;
    const t0 = performance.now();
    const scene = buildScene(t.document, p.print_spec, { get: (k) => fonts.get(k) }, row);
    const svg = sceneToSvg(scene, { guides: { doc: t.document, spec: p.print_spec } });
    const png = new Resvg(svg, { fitTo: { mode: "width", value: 800 } }).render().asPng();
    const name = `${p.slug}-${t.name.replace(/\W+/g, "-")}`;
    writeFileSync(`.tmp/${name}.png`, png);
    const issues = preflight(t.document, p.print_spec, scene, row ? { fileName: "x", headers: Object.keys(row), rows: [row] } : null);
    console.log(name, Math.round(performance.now() - t0) + "ms", issues.map((i) => `${i.level}:${i.message}`).join(" | "));
  }
}
