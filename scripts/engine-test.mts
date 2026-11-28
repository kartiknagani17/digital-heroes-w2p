// Dev-only: exercises the print engine without a database. Run:
//   npx tsx --conditions=react-server scripts/engine-test.ts
import { writeFileSync, mkdirSync } from "node:fs";
import { products, sampleRows } from "../src/lib/catalog/seed-data";
import { buildOutputs } from "../src/lib/print/engine";

mkdirSync(".tmp/engine", { recursive: true });
for (const slug of ["race-bibs", "custom-stickers", "self-inking-stamp", "mtb-race-board"]) {
  const p = products.find((x) => x.slug === slug)!;
  const t = p.templates[0];
  const rows = sampleRows[slug];
  const t0 = performance.now();
  const outs = await buildOutputs({
    orderNumber: "DH-10001", productSlug: p.slug, productName: p.name, materialName: p.materials[0].name,
    quantity: 100, copiesPerRow: 1, spec: p.print_spec, doc: t.document,
    vars: rows ? { fileName: "x.csv", headers: Object.keys(rows[0]), rows } : null,
    uploadPath: null, proofVersion: 1, date: new Date("2026-11-28"),
  });
  for (const o of outs) writeFileSync(`.tmp/engine/${o.fileName}`, o.bytes);
  console.log(slug, Math.round(performance.now() - t0) + "ms", outs.map((o) => `${o.fileName} (${o.bytes.byteLength}b)`).join(", "));
}
