import "server-only";
/**
 * Server font loader for the print-file engine. Fonts live in /public/fonts and
 * are traced into serverless bundles via next.config.ts (outputFileTracingIncludes).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse, type Font } from "opentype.js";
import type { FontSource } from "./render";
import { FONTS, FONT_KEYS, type FontKey } from "./types";

const loaded = new Map<FontKey, Font>();

export async function loadServerFonts(keys: FontKey[] = FONT_KEYS): Promise<FontSource> {
  await Promise.all(
    keys
      .filter((k) => !loaded.has(k) && FONTS[k])
      .map(async (k) => {
        const buf = await readFile(path.join(process.cwd(), "public", "fonts", FONTS[k].file));
        loaded.set(k, parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
      }),
  );
  return { get: (k) => loaded.get(k) };
}
