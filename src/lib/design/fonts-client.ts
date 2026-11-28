"use client";
/**
 * Browser font loader: fetches the same TTFs the server uses and parses them
 * with opentype.js so text outlines match the print files exactly.
 */
import { parse, type Font } from "opentype.js";
import type { FontSource } from "./render";
import { FONTS, type FontKey } from "./types";

const cache = new Map<FontKey, Promise<Font>>();
const loaded = new Map<FontKey, Font>();

export function loadFont(key: FontKey): Promise<Font> {
  let p = cache.get(key);
  if (!p) {
    p = fetch(`/fonts/${FONTS[key].file}`)
      .then((r) => {
        if (!r.ok) throw new Error(`Font ${key} failed to load`);
        return r.arrayBuffer();
      })
      .then((buf) => {
        const f = parse(buf);
        loaded.set(key, f);
        return f;
      });
    cache.set(key, p);
  }
  return p;
}

export async function loadFonts(keys: FontKey[]): Promise<FontSource> {
  await Promise.all(keys.map(loadFont));
  return clientFontSource;
}

export const clientFontSource: FontSource = { get: (k) => loaded.get(k) };
