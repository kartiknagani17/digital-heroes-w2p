/**
 * Design document model.
 *
 * A DesignDoc is a small JSON scene graph measured in millimetres. The exact same
 * document is rendered by the in-browser designer, the proof preview and the
 * server-side print-file engine (see ./render.ts), which is how we guarantee that
 * "what is approved matches what is printed".
 *
 * Coordinate system: origin at the top-left of the TRIM box, y pointing down.
 * Bleed extends into negative coordinates and past width/height.
 */

export type ShapeKind = "rect" | "rounded" | "circle" | "oval";

export type FontKey =
  | "inter"
  | "inter-bold"
  | "oswald"
  | "anton"
  | "archivo-black"
  | "bebas"
  | "roboto-slab"
  | "playfair"
  | "pacifico"
  | "plex-mono";

export const FONTS: Record<FontKey, { label: string; file: string; css: string }> = {
  inter: { label: "Inter", file: "Inter-400.ttf", css: "dh-inter" },
  "inter-bold": { label: "Inter Bold", file: "Inter-700.ttf", css: "dh-inter-bold" },
  oswald: { label: "Oswald", file: "Oswald-600.ttf", css: "dh-oswald" },
  anton: { label: "Anton", file: "Anton.ttf", css: "dh-anton" },
  "archivo-black": { label: "Archivo Black", file: "ArchivoBlack.ttf", css: "dh-archivo-black" },
  bebas: { label: "Bebas Neue", file: "BebasNeue.ttf", css: "dh-bebas" },
  "roboto-slab": { label: "Roboto Slab", file: "RobotoSlab-600.ttf", css: "dh-roboto-slab" },
  playfair: { label: "Playfair Display", file: "PlayfairDisplay-700.ttf", css: "dh-playfair" },
  pacifico: { label: "Pacifico", file: "Pacifico.ttf", css: "dh-pacifico" },
  "plex-mono": { label: "IBM Plex Mono", file: "IBMPlexMono-500.ttf", css: "dh-plex-mono" },
};

export const FONT_KEYS = Object.keys(FONTS) as FontKey[];

/** Per-placeholder fitting rules (PRD §04 / §07). */
export interface FitRules {
  /** 'shrink' = shrink-to-fit inside the box; 'none' = fixed size (may overflow). */
  mode: "shrink" | "none";
  /** Smallest allowed font size in pt. */
  minSize: number;
  /** Largest allowed font size in pt (the size used when content is short). */
  maxSize: number;
  /** Tightest tracking (1/1000 em) the engine may apply before condensing. */
  minTracking: number;
  /** Smallest horizontal scale (0.5–1) the engine may apply as a last resort. */
  minScaleX: number;
}

interface BaseElement {
  id: string;
  /** Top-left of the un-rotated box, mm. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees, clockwise, around the box centre. */
  rotation: number;
  name?: string;
  locked?: boolean;
  /** Background-type elements may extend into bleed; content must stay in the safe area. */
  bleed?: boolean;
}

export interface TextElement extends BaseElement {
  type: "text";
  /** May contain {{placeholders}} for CSV variable-data merge. */
  text: string;
  font: FontKey;
  /** Nominal font size in pt (used when fit.mode = 'none'). */
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
  vAlign: "top" | "middle" | "bottom";
  lineHeight: number;
  /** Tracking in 1/1000 em. */
  tracking: number;
  fit: FitRules;
}

export interface ImageElement extends BaseElement {
  type: "image";
  /** `storage:artwork/<path>` for uploaded assets, or an https/data URL. */
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  fit: "contain" | "cover";
}

export interface ShapeElement extends BaseElement {
  type: "shape";
  shape: "rect" | "ellipse" | "line";
  fill: string; // hex or 'none'
  stroke: string; // hex or 'none'
  strokeWidth: number; // mm
  radius: number; // mm, rect only
}

export type DesignElement = TextElement | ImageElement | ShapeElement;

export interface DesignDoc {
  version: 1;
  widthMm: number;
  heightMm: number;
  shape: ShapeKind;
  cornerRadiusMm: number;
  background: string; // hex or 'transparent'
  elements: DesignElement[];
}

/** Production parameters attached to each product (products.print_spec). */
export interface HoleSpec {
  anchor: "tl" | "tr" | "bl" | "br" | "tc" | "bc" | "ml" | "mr";
  /** Offset from the anchored edges towards the centre, mm. */
  dx: number;
  dy: number;
  r: number;
}

export interface InkSpec {
  name: string;
  hex: string;
}

export interface PrintSpec {
  bleedMm: number;
  safeMm: number;
  dpi: number;
  /** 'cmyk' = full colour; 'mono' = single ink / engraving. */
  colourMode: "cmyk" | "mono";
  inks?: InkSpec[];
  /** Rubber stamps are produced mirrored. */
  mirror?: boolean;
  /** Output a CutContour / dieline layer (stickers, laser-cut). */
  cutLine?: boolean;
  holes?: HoleSpec[];
  mockup: "sticker" | "bib" | "board" | "stamp" | "trophy" | "laser" | "label";
  cornerRadiusMm?: number;
}

export interface VariableData {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
}

export type PreflightLevel = "error" | "warning" | "info";
export interface PreflightIssue {
  level: PreflightLevel;
  code: string;
  message: string;
  elementId?: string;
}
