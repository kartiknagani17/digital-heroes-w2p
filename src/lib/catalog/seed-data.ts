/**
 * Seed catalogue: six divisions, nine parameter-driven products, materials,
 * volume tiers, starter templates and gallery pieces.
 *
 * Imported by scripts/seed.ts (run with Node's native TypeScript support), so
 * this file only uses relative imports.
 */
import { shapeEl, textEl } from "../design/factory";
import type { DesignDoc, PrintSpec, ShapeKind } from "../design/types";
import type { PricingParams, SizePreset } from "./types";

export interface SeedDivision {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  accent: string;
  icon: string;
  sort: number;
}

export interface SeedTemplate {
  name: string;
  description: string;
  is_default?: boolean;
  document: DesignDoc;
}

export interface SeedProduct {
  division: string;
  slug: string;
  name: string;
  summary: string;
  description: string;
  sort: number;
  size_mode: "custom" | "preset";
  min_width_mm: number;
  max_width_mm: number;
  min_height_mm: number;
  max_height_mm: number;
  default_width_mm: number;
  default_height_mm: number;
  size_presets: SizePreset[];
  shapes: ShapeKind[];
  min_qty: number;
  max_qty: number;
  pricing: PricingParams;
  print_spec: PrintSpec;
  supports_variable_data: boolean;
  turnaround_days: number;
  materials: { name: string; description: string; price_multiplier: number; swatch: string }[];
  tiers: [number, number][];
  templates: SeedTemplate[];
}

export const divisions: SeedDivision[] = [
  {
    slug: "labels-stickers",
    name: "Labels & Stickers",
    tagline: "Die-cut, kiss-cut, on the roll.",
    description: "Custom-shaped vinyl stickers and roll labels for products, packaging and brands — any size, any quantity.",
    accent: "#DB2777",
    icon: "sticker",
    sort: 1,
  },
  {
    slug: "race-numbers",
    name: "Race & Event Numbers",
    tagline: "Every bib unique. Every row merged.",
    description: "Tear-proof race bibs with automatic number and name merge from your entry list CSV.",
    accent: "#0891B2",
    icon: "flag",
    sort: 2,
  },
  {
    slug: "mtb-boards",
    name: "MTB Boards",
    tagline: "Mud-proof plates, zip-tie ready.",
    description: "Rigid polypropylene number boards with punched fixing holes for enduro, XC and downhill events.",
    accent: "#16A34A",
    icon: "bike",
    sort: 3,
  },
  {
    slug: "stamps",
    name: "Stamps",
    tagline: "Crisp impressions, mirrored for you.",
    description: "Self-inking and wooden-handle rubber stamps. Designed the right way round — we mirror for production.",
    accent: "#4F46FF",
    icon: "stamp",
    sort: 4,
  },
  {
    slug: "trophies",
    name: "Trophies",
    tagline: "Engraved plates and acrylic awards.",
    description: "Engraved trophy plates and acrylic awards — merge a whole season of winners from one CSV.",
    accent: "#D97706",
    icon: "trophy",
    sort: 5,
  },
  {
    slug: "laser-cut",
    name: "Laser-Cut Work",
    tagline: "Cut, engraved, finished in-house.",
    description: "Laser-cut and engraved signage, keyrings and display pieces in ply, oak, MDF and acrylic.",
    accent: "#E11D48",
    icon: "scissors",
    sort: 6,
  },
];

const doc = (w: number, h: number, shape: ShapeKind, background: string, elements: DesignDoc["elements"], cornerRadiusMm = 0): DesignDoc => ({
  version: 1,
  widthMm: w,
  heightMm: h,
  shape,
  cornerRadiusMm,
  background,
  elements,
});

const INK = "#141412";
const SIGNAL = "#FF4D00";

export const products: SeedProduct[] = [
  // ------------------------------------------------------------ LABELS -----
  {
    division: "labels-stickers",
    slug: "custom-stickers",
    name: "Custom Die-Cut Stickers",
    summary: "Weatherproof vinyl stickers cut to any shape and size.",
    description:
      "Printed on 80µm vinyl with UV-stable inks and cut to circle, square, rounded or oval shapes. Choose any size from 25 mm to 300 mm — priced by area, discounted automatically by volume.",
    sort: 1,
    size_mode: "custom",
    min_width_mm: 25,
    max_width_mm: 300,
    min_height_mm: 25,
    max_height_mm: 300,
    default_width_mm: 75,
    default_height_mm: 75,
    size_presets: [
      { label: "50 mm circle", widthMm: 50, heightMm: 50, shape: "circle" },
      { label: "75 mm circle", widthMm: 75, heightMm: 75, shape: "circle" },
      { label: "100 × 50 mm", widthMm: 100, heightMm: 50, shape: "rounded" },
      { label: "A6 105 × 148 mm", widthMm: 105, heightMm: 148, shape: "rect" },
    ],
    shapes: ["circle", "rounded", "rect", "oval"],
    min_qty: 10,
    max_qty: 50000,
    pricing: { setupFee: 0, baseUnit: 0.09, ratePerCm2: 0.011, minUnit: 0.12, shapeSurcharge: 1.05 },
    print_spec: { bleedMm: 2, safeMm: 2.5, dpi: 300, colourMode: "cmyk", cutLine: true, mockup: "sticker" },
    supports_variable_data: false,
    turnaround_days: 3,
    materials: [
      { name: "Gloss white vinyl", description: "Bright, wipe-clean, outdoor rated 3 years", price_multiplier: 1, swatch: "#ffffff" },
      { name: "Matte white vinyl", description: "Soft non-glare finish", price_multiplier: 1, swatch: "#f4f4f0" },
      { name: "Clear vinyl", description: "Transparent where unprinted", price_multiplier: 1.15, swatch: "#e6f3f7" },
      { name: "Holographic", description: "Rainbow foil shimmer", price_multiplier: 1.6, swatch: "#c7c3ff" },
      { name: "Kraft paper", description: "Natural brown, indoor use", price_multiplier: 0.85, swatch: "#c9a26b" },
    ],
    tiers: [
      [50, 5],
      [100, 12],
      [250, 20],
      [500, 28],
      [1000, 35],
      [5000, 45],
    ],
    templates: [
      {
        name: "Round badge",
        description: "Bold circular logo badge",
        is_default: true,
        document: doc(75, 75, "circle", INK, [
          shapeEl({ name: "Ring", shape: "ellipse", x: 5, y: 5, w: 65, h: 65, fill: "none", stroke: SIGNAL, strokeWidth: 1.2 }),
          textEl({ name: "Brand", text: "MAKERS & CO.", x: 14, y: 18, w: 47, h: 9, font: "oswald", fontSize: 20, color: "#ffffff", tracking: 60 }),
          textEl({ name: "Headline", text: "HAND\nMADE", x: 13, y: 28, w: 49, h: 24, font: "anton", fontSize: 40, color: SIGNAL, lineHeight: 0.95 }),
          textEl({ name: "Since", text: "EST. 2026", x: 22, y: 54, w: 31, h: 6, font: "plex-mono", fontSize: 11, color: "#ffffff", tracking: 100 }),
        ]),
      },
      {
        name: "Rounded promo",
        description: "Rectangular sticker with a call-out",
        document: doc(
          100,
          50,
          "rounded",
          SIGNAL,
          [
            textEl({ name: "Headline", text: "STAY WEIRD", x: 6, y: 7, w: 88, h: 22, font: "archivo-black", fontSize: 44, color: "#ffffff" }),
            textEl({ name: "Tagline", text: "small batch · big ideas", x: 6, y: 31, w: 88, h: 10, font: "plex-mono", fontSize: 14, color: INK }),
          ],
          6,
        ),
      },
    ],
  },
  {
    division: "labels-stickers",
    slug: "roll-labels",
    name: "Product Labels on Rolls",
    summary: "Machine-ready roll labels with batch-code merge.",
    description:
      "Labels supplied on 76 mm cores for hand or machine application. Ideal for jars, bottles and packaging — merge batch codes or best-before dates from a CSV.",
    sort: 2,
    size_mode: "custom",
    min_width_mm: 20,
    max_width_mm: 150,
    min_height_mm: 15,
    max_height_mm: 150,
    default_width_mm: 90,
    default_height_mm: 50,
    size_presets: [
      { label: "Jar 90 × 50 mm", widthMm: 90, heightMm: 50, shape: "rounded" },
      { label: "Bottle 70 × 100 mm", widthMm: 70, heightMm: 100, shape: "rect" },
      { label: "Lid Ø 60 mm", widthMm: 60, heightMm: 60, shape: "circle" },
    ],
    shapes: ["rounded", "rect", "oval", "circle"],
    min_qty: 250,
    max_qty: 100000,
    pricing: { setupFee: 25, baseUnit: 0.03, ratePerCm2: 0.006, minUnit: 0.04, shapeSurcharge: 1.04 },
    print_spec: { bleedMm: 2, safeMm: 2, dpi: 300, colourMode: "cmyk", cutLine: true, mockup: "label" },
    supports_variable_data: true,
    turnaround_days: 4,
    materials: [
      { name: "White semi-gloss paper", description: "Permanent adhesive", price_multiplier: 1, swatch: "#ffffff" },
      { name: "White polypropylene", description: "Oil & water resistant", price_multiplier: 1.25, swatch: "#fafafa" },
      { name: "Textured wine paper", description: "Felt-marked premium stock", price_multiplier: 1.4, swatch: "#f3efe4" },
    ],
    tiers: [
      [500, 8],
      [1000, 15],
      [2500, 22],
      [5000, 30],
      [10000, 38],
    ],
    templates: [
      {
        name: "Jar label",
        description: "Brand, product and a merged batch code",
        is_default: true,
        document: doc(
          90,
          50,
          "rounded",
          "#f3efe4",
          [
            shapeEl({ name: "Band", x: -2, y: -2, w: 94, h: 13, fill: "#2b4a3a", bleed: true }),
            textEl({ name: "Brand", text: "WILD HONEY CO.", x: 5, y: 2.5, w: 80, h: 7, font: "oswald", fontSize: 16, color: "#f3efe4", tracking: 120 }),
            textEl({ name: "Product", text: "Raw Wildflower Honey", x: 5, y: 14, w: 80, h: 16, font: "playfair", fontSize: 30, color: "#2b4a3a" }),
            textEl({ name: "Weight", text: "340 g · Product of Wales", x: 5, y: 31, w: 80, h: 6, font: "inter", fontSize: 11, color: "#2b4a3a" }),
            textEl({ name: "Batch", text: "BATCH {{batch}}  ·  BEST BEFORE {{best_before}}", x: 5, y: 40, w: 80, h: 5, font: "plex-mono", fontSize: 9, color: "#2b4a3a" }),
          ],
          4,
        ),
      },
    ],
  },
  // ------------------------------------------------------- RACE NUMBERS ----
  {
    division: "race-numbers",
    slug: "race-bibs",
    name: "Race Bibs",
    summary: "Tear-proof bibs with CSV number & name merge.",
    description:
      "Tyvek or waterproof synthetic bibs, pre-punched for safety pins. Upload your entry list as CSV and every bib is generated server-side with its own number and name — long names auto-shrink to fit.",
    sort: 1,
    size_mode: "custom",
    min_width_mm: 100,
    max_width_mm: 300,
    min_height_mm: 80,
    max_height_mm: 250,
    default_width_mm: 210,
    default_height_mm: 148,
    size_presets: [
      { label: "A5 landscape 210 × 148", widthMm: 210, heightMm: 148, shape: "rect" },
      { label: "Marathon 240 × 200", widthMm: 240, heightMm: 200, shape: "rect" },
      { label: "Kids A6 148 × 105", widthMm: 148, heightMm: 105, shape: "rect" },
    ],
    shapes: ["rect", "rounded"],
    min_qty: 10,
    max_qty: 20000,
    pricing: { setupFee: 15, baseUnit: 0.25, ratePerCm2: 0.0035, minUnit: 0.3 },
    print_spec: {
      bleedMm: 3,
      safeMm: 5,
      dpi: 300,
      colourMode: "cmyk",
      mockup: "bib",
      holes: [
        { anchor: "tl", dx: 9, dy: 9, r: 2.5 },
        { anchor: "tr", dx: 9, dy: 9, r: 2.5 },
        { anchor: "bl", dx: 9, dy: 9, r: 2.5 },
        { anchor: "br", dx: 9, dy: 9, r: 2.5 },
      ],
    },
    supports_variable_data: true,
    turnaround_days: 5,
    materials: [
      { name: "Tyvek 75 gsm", description: "Tear-proof, water-resistant", price_multiplier: 1, swatch: "#ffffff" },
      { name: "Waterproof synthetic", description: "For triathlon & swim-run", price_multiplier: 1.2, swatch: "#f7f7f7" },
      { name: "130 gsm silk paper", description: "Budget indoor events", price_multiplier: 0.7, swatch: "#fbfaf6" },
    ],
    tiers: [
      [100, 10],
      [250, 18],
      [500, 25],
      [1000, 32],
      [2500, 38],
    ],
    templates: [
      {
        name: "City 10K",
        description: "Event band, big number, runner name",
        is_default: true,
        document: doc(210, 148, "rect", "#ffffff", [
          shapeEl({ name: "Top band", x: -3, y: -3, w: 216, h: 34, fill: "#00A3FF", bleed: true }),
          textEl({ name: "Event", text: "RIVERSIDE CITY 10K · 2026", x: 18, y: 7, w: 174, h: 16, font: "archivo-black", fontSize: 34, color: "#ffffff" }),
          textEl({ name: "Number", text: "{{number}}", x: 14, y: 36, w: 182, h: 72, font: "anton", fontSize: 230, color: INK, fit: { mode: "shrink", minSize: 90, maxSize: 230, minTracking: -30, minScaleX: 0.8 } }),
          textEl({ name: "Runner", text: "{{name}}", x: 20, y: 110, w: 170, h: 14, font: "oswald", fontSize: 36, color: INK, tracking: 40, fit: { mode: "shrink", minSize: 14, maxSize: 36, minTracking: -20, minScaleX: 0.7 } }),
          shapeEl({ name: "Sponsor strip", x: 16, y: 128, w: 178, h: 12, fill: "#141412", radius: 2 }),
          textEl({ name: "Sponsor", text: "POWERED BY DIGITAL HEROES PRINT", x: 18, y: 129.5, w: 174, h: 9, font: "plex-mono", fontSize: 14, color: "#ffffff", tracking: 80 }),
        ]),
      },
      {
        name: "Trail Ultra",
        description: "Earthy tones with distance category",
        document: doc(210, 148, "rect", "#f1ebe0", [
          shapeEl({ name: "Side band", x: -3, y: -3, w: 40, h: 154, fill: "#2b4a3a", bleed: true }),
          textEl({ name: "Distance", text: "{{distance}}", x: 6, y: 20, w: 28, h: 108, font: "bebas", fontSize: 60, color: "#f1ebe0", rotation: 0 }),
          textEl({ name: "Event", text: "BRECON TRAIL ULTRA", x: 45, y: 10, w: 155, h: 14, font: "oswald", fontSize: 30, color: "#2b4a3a", tracking: 60 }),
          textEl({ name: "Number", text: "{{number}}", x: 45, y: 28, w: 155, h: 78, font: "anton", fontSize: 220, color: "#c2410c", fit: { mode: "shrink", minSize: 90, maxSize: 220, minTracking: -30, minScaleX: 0.8 } }),
          textEl({ name: "Runner", text: "{{name}}", x: 45, y: 112, w: 155, h: 14, font: "inter-bold", fontSize: 30, color: "#2b4a3a", fit: { mode: "shrink", minSize: 12, maxSize: 30, minTracking: -20, minScaleX: 0.7 } }),
        ]),
      },
    ],
  },
  // ------------------------------------------------------------ MTB -------
  {
    division: "mtb-boards",
    slug: "mtb-race-board",
    name: "MTB Race Number Boards",
    summary: "Rigid zip-tie boards with punched fixing holes.",
    description:
      "0.8 mm polypropylene boards with three punched fixing holes for cable ties. Artwork is kept clear of the holes automatically; merge rider numbers and categories from CSV.",
    sort: 1,
    size_mode: "custom",
    min_width_mm: 150,
    max_width_mm: 300,
    min_height_mm: 120,
    max_height_mm: 250,
    default_width_mm: 230,
    default_height_mm: 180,
    size_presets: [
      { label: "Standard 230 × 180", widthMm: 230, heightMm: 180, shape: "rounded" },
      { label: "Enduro 260 × 200", widthMm: 260, heightMm: 200, shape: "rounded" },
      { label: "Kids 180 × 140", widthMm: 180, heightMm: 140, shape: "rounded" },
    ],
    shapes: ["rounded"],
    min_qty: 1,
    max_qty: 5000,
    pricing: { setupFee: 20, baseUnit: 1.2, ratePerCm2: 0.006, minUnit: 1.5 },
    print_spec: {
      bleedMm: 2,
      safeMm: 8,
      dpi: 300,
      colourMode: "cmyk",
      mockup: "board",
      cornerRadiusMm: 14,
      cutLine: true,
      holes: [
        { anchor: "tl", dx: 14, dy: 14, r: 3 },
        { anchor: "tr", dx: 14, dy: 14, r: 3 },
        { anchor: "bc", dx: 0, dy: 12, r: 3 },
      ],
    },
    supports_variable_data: true,
    turnaround_days: 5,
    materials: [
      { name: "Polypropylene 0.8 mm", description: "Flexible, unbreakable", price_multiplier: 1, swatch: "#ffffff" },
      { name: "Correx 3 mm", description: "Lightweight fluted board", price_multiplier: 0.9, swatch: "#f2f2f2" },
      { name: "Rigid PVC 1.5 mm", description: "Premium stiff board", price_multiplier: 1.25, swatch: "#ffffff" },
    ],
    tiers: [
      [25, 8],
      [50, 14],
      [100, 20],
      [250, 28],
    ],
    templates: [
      {
        name: "Enduro Series",
        description: "Series header, big number, category",
        is_default: true,
        document: doc(
          230,
          180,
          "rounded",
          "#ffffff",
          [
            shapeEl({ name: "Header", x: -2, y: -2, w: 234, h: 42, fill: "#2BB673", bleed: true }),
            textEl({ name: "Series", text: "GRAVITY ENDURO SERIES", x: 26, y: 12, w: 178, h: 18, font: "archivo-black", fontSize: 34, color: "#ffffff" }),
            textEl({ name: "Number", text: "{{number}}", x: 12, y: 46, w: 206, h: 92, font: "anton", fontSize: 280, color: INK, fit: { mode: "shrink", minSize: 100, maxSize: 280, minTracking: -30, minScaleX: 0.8 } }),
            textEl({ name: "Category", text: "{{category}}", x: 40, y: 142, w: 150, h: 14, font: "oswald", fontSize: 32, color: "#2BB673", tracking: 100, fit: { mode: "shrink", minSize: 12, maxSize: 32, minTracking: -10, minScaleX: 0.8 } }),
          ],
          14,
        ),
      },
    ],
  },
  // ----------------------------------------------------------- STAMPS -----
  {
    division: "stamps",
    slug: "self-inking-stamp",
    name: "Self-Inking Stamps",
    summary: "Address, logo and approval stamps — 10,000+ impressions.",
    description:
      "Laser-engraved rubber in a self-inking body. Pick a standard plate size, design it the right way round, and we mirror the plate automatically in the production file.",
    sort: 1,
    size_mode: "preset",
    min_width_mm: 20,
    max_width_mm: 80,
    min_height_mm: 10,
    max_height_mm: 80,
    default_width_mm: 47,
    default_height_mm: 18,
    size_presets: [
      { label: "38 × 14 mm", widthMm: 38, heightMm: 14, shape: "rect" },
      { label: "47 × 18 mm", widthMm: 47, heightMm: 18, shape: "rect" },
      { label: "58 × 22 mm", widthMm: 58, heightMm: 22, shape: "rect" },
      { label: "70 × 30 mm", widthMm: 70, heightMm: 30, shape: "rect" },
      { label: "Ø 40 mm round", widthMm: 40, heightMm: 40, shape: "circle" },
    ],
    shapes: ["rect", "circle"],
    min_qty: 1,
    max_qty: 500,
    pricing: { setupFee: 0, baseUnit: 12.5, ratePerCm2: 0.6, minUnit: 12.5 },
    print_spec: {
      bleedMm: 0,
      safeMm: 1,
      dpi: 600,
      colourMode: "mono",
      mirror: true,
      mockup: "stamp",
      inks: [
        { name: "Black ink", hex: "#141412" },
        { name: "Blue ink", hex: "#1d3fbf" },
        { name: "Red ink", hex: "#c8102e" },
        { name: "Green ink", hex: "#0f7b3f" },
      ],
    },
    supports_variable_data: false,
    turnaround_days: 2,
    materials: [
      { name: "Self-inking body", description: "Built-in replaceable pad", price_multiplier: 1, swatch: "#2a2a2a" },
      { name: "Wooden handle", description: "Classic, use with ink pad", price_multiplier: 0.85, swatch: "#b5835a" },
      { name: "Pre-inked flash stamp", description: "50,000 sharp impressions", price_multiplier: 1.4, swatch: "#1d1d1d" },
    ],
    tiers: [
      [5, 5],
      [10, 10],
      [25, 15],
      [50, 20],
    ],
    templates: [
      {
        name: "Address stamp",
        description: "Three-line business address",
        is_default: true,
        document: doc(47, 18, "rect", "#ffffff", [
          textEl({ name: "Company", text: "DIGITAL HEROES LTD", x: 2, y: 1.5, w: 43, h: 5.5, font: "inter-bold", fontSize: 12, color: INK }),
          textEl({ name: "Address", text: "Unit 4, Foundry Lane\nBristol BS1 4XY", x: 2, y: 7.2, w: 43, h: 9, font: "inter", fontSize: 9, color: INK, lineHeight: 1.15 }),
        ]),
      },
      {
        name: "APPROVED round",
        description: "Circular approval stamp",
        document: doc(40, 40, "circle", "#ffffff", [
          shapeEl({ name: "Ring", shape: "ellipse", x: 2, y: 2, w: 36, h: 36, fill: "none", stroke: "#c8102e", strokeWidth: 0.8 }),
          textEl({ name: "Word", text: "APPROVED", x: 6, y: 15, w: 28, h: 10, font: "archivo-black", fontSize: 16, color: "#c8102e" }),
          textEl({ name: "Dept", text: "QUALITY DEPT", x: 9, y: 26, w: 22, h: 4, font: "plex-mono", fontSize: 7, color: "#c8102e" }),
          textEl({ name: "Org", text: "DH PRINT", x: 10, y: 9, w: 20, h: 5, font: "oswald", fontSize: 10, color: "#c8102e" }),
        ]),
      },
    ],
  },
  // ---------------------------------------------------------- TROPHIES ----
  {
    division: "trophies",
    slug: "trophy-plates",
    name: "Engraved Trophy Plates",
    summary: "Brushed metal plates — merge a season of winners.",
    description:
      "Laser-engraved brushed aluminium plates with self-adhesive backing. Upload a CSV of winners and every plate is engraved with its own name, award and year.",
    sort: 1,
    size_mode: "custom",
    min_width_mm: 30,
    max_width_mm: 200,
    min_height_mm: 15,
    max_height_mm: 100,
    default_width_mm: 70,
    default_height_mm: 25,
    size_presets: [
      { label: "60 × 20 mm", widthMm: 60, heightMm: 20, shape: "rounded" },
      { label: "70 × 25 mm", widthMm: 70, heightMm: 25, shape: "rounded" },
      { label: "80 × 30 mm", widthMm: 80, heightMm: 30, shape: "rounded" },
      { label: "100 × 40 mm", widthMm: 100, heightMm: 40, shape: "rounded" },
    ],
    shapes: ["rounded", "rect"],
    min_qty: 1,
    max_qty: 1000,
    pricing: { setupFee: 0, baseUnit: 3.5, ratePerCm2: 0.09, minUnit: 3.5 },
    print_spec: {
      bleedMm: 0,
      safeMm: 2,
      dpi: 600,
      colourMode: "mono",
      mockup: "trophy",
      cornerRadiusMm: 2,
      inks: [{ name: "Engraved", hex: "#141412" }],
    },
    supports_variable_data: true,
    turnaround_days: 2,
    materials: [
      { name: "Brushed gold", description: "Engraves black", price_multiplier: 1, swatch: "#c9a54b" },
      { name: "Brushed silver", description: "Engraves black", price_multiplier: 1, swatch: "#c4c8cc" },
      { name: "Black & gold", description: "Engraves gold", price_multiplier: 1.15, swatch: "#1b1b1b" },
      { name: "Clear acrylic", description: "Frosted engraving", price_multiplier: 1.25, swatch: "#dcecf2" },
    ],
    tiers: [
      [10, 8],
      [25, 12],
      [50, 18],
      [100, 25],
    ],
    templates: [
      {
        name: "Season award",
        description: "Award title, winner name, year",
        is_default: true,
        document: doc(
          70,
          25,
          "rounded",
          "#c9a54b",
          [
            textEl({ name: "Award", text: "{{award}}", x: 3, y: 2.5, w: 64, h: 6, font: "oswald", fontSize: 12, color: INK, tracking: 80, fit: { mode: "shrink", minSize: 6, maxSize: 12, minTracking: 0, minScaleX: 0.8 } }),
            textEl({ name: "Winner", text: "{{name}}", x: 3, y: 9, w: 64, h: 9, font: "playfair", fontSize: 20, color: INK, fit: { mode: "shrink", minSize: 8, maxSize: 20, minTracking: -20, minScaleX: 0.75 } }),
            textEl({ name: "Year", text: "SEASON 2026", x: 3, y: 18.5, w: 64, h: 4, font: "plex-mono", fontSize: 8, color: INK, tracking: 120 }),
          ],
          2,
        ),
      },
    ],
  },
  {
    division: "trophies",
    slug: "acrylic-awards",
    name: "Acrylic Award Blocks",
    summary: "10 mm optical acrylic, deep-engraved.",
    description: "Free-standing 10 mm polished acrylic awards with deep laser engraving. A premium alternative to the classic cup.",
    sort: 2,
    size_mode: "preset",
    min_width_mm: 80,
    max_width_mm: 200,
    min_height_mm: 100,
    max_height_mm: 260,
    default_width_mm: 120,
    default_height_mm: 180,
    size_presets: [
      { label: "Small 100 × 150", widthMm: 100, heightMm: 150, shape: "rounded" },
      { label: "Medium 120 × 180", widthMm: 120, heightMm: 180, shape: "rounded" },
      { label: "Large 150 × 220", widthMm: 150, heightMm: 220, shape: "rounded" },
    ],
    shapes: ["rounded", "rect"],
    min_qty: 1,
    max_qty: 200,
    pricing: { setupFee: 0, baseUnit: 18, ratePerCm2: 0.05, minUnit: 18 },
    print_spec: { bleedMm: 0, safeMm: 8, dpi: 600, colourMode: "mono", mockup: "trophy", cornerRadiusMm: 8, inks: [{ name: "Frosted engraving", hex: "#5d7480" }] },
    supports_variable_data: true,
    turnaround_days: 4,
    materials: [
      { name: "Clear 10 mm acrylic", description: "Polished edges", price_multiplier: 1, swatch: "#e3f1f6" },
      { name: "Clear + black base", description: "Slotted gloss base", price_multiplier: 1.3, swatch: "#141412" },
    ],
    tiers: [
      [5, 5],
      [10, 10],
      [25, 15],
    ],
    templates: [
      {
        name: "Excellence award",
        description: "Centred award with recipient",
        is_default: true,
        document: doc(
          120,
          180,
          "rounded",
          "#e3f1f6",
          [
            shapeEl({ name: "Star", shape: "ellipse", x: 45, y: 18, w: 30, h: 30, fill: "none", stroke: "#5d7480", strokeWidth: 1.5 }),
            textEl({ name: "Mark", text: "★", x: 48, y: 22, w: 24, h: 22, font: "inter-bold", fontSize: 50, color: "#5d7480" }),
            textEl({ name: "Award", text: "AWARD OF\nEXCELLENCE", x: 12, y: 60, w: 96, h: 32, font: "oswald", fontSize: 34, color: "#5d7480", lineHeight: 1.05, tracking: 40 }),
            textEl({ name: "Recipient", text: "{{name}}", x: 12, y: 100, w: 96, h: 18, font: "playfair", fontSize: 30, color: "#5d7480", fit: { mode: "shrink", minSize: 12, maxSize: 30, minTracking: -10, minScaleX: 0.8 } }),
            textEl({ name: "Org", text: "Digital Heroes · 2026", x: 12, y: 148, w: 96, h: 10, font: "inter", fontSize: 14, color: "#5d7480" }),
          ],
          8,
        ),
      },
    ],
  },
  // --------------------------------------------------------- LASER-CUT ----
  {
    division: "laser-cut",
    slug: "laser-signage",
    name: "Laser-Cut Signs",
    summary: "Engraved and cut signage in ply, oak and acrylic.",
    description:
      "House signs, shop fronts and wayfinding — engraved and contour-cut in one pass. The production file includes an engraving layer and a vector cut path.",
    sort: 1,
    size_mode: "custom",
    min_width_mm: 50,
    max_width_mm: 600,
    min_height_mm: 30,
    max_height_mm: 400,
    default_width_mm: 300,
    default_height_mm: 120,
    size_presets: [
      { label: "Door sign 200 × 80", widthMm: 200, heightMm: 80, shape: "rounded" },
      { label: "House sign 300 × 120", widthMm: 300, heightMm: 120, shape: "rounded" },
      { label: "Round Ø 250", widthMm: 250, heightMm: 250, shape: "circle" },
    ],
    shapes: ["rounded", "rect", "circle", "oval"],
    min_qty: 1,
    max_qty: 500,
    pricing: { setupFee: 12, baseUnit: 4, ratePerCm2: 0.025, minUnit: 6, shapeSurcharge: 1.08 },
    print_spec: { bleedMm: 0, safeMm: 4, dpi: 600, colourMode: "mono", cutLine: true, mockup: "laser", cornerRadiusMm: 10, inks: [{ name: "Engraved", hex: "#3b2414" }] },
    supports_variable_data: false,
    turnaround_days: 5,
    materials: [
      { name: "Birch ply 3 mm", description: "Warm natural grain", price_multiplier: 1, swatch: "#dcbf91" },
      { name: "MDF 3 mm", description: "Smooth, paintable", price_multiplier: 0.85, swatch: "#a57c52" },
      { name: "Oak veneer 3 mm", description: "Premium hardwood face", price_multiplier: 1.5, swatch: "#c49a6c" },
      { name: "Black acrylic 3 mm", description: "Gloss, engraves white", price_multiplier: 1.3, swatch: "#1b1b1b" },
      { name: "Mirror gold acrylic", description: "Statement finish", price_multiplier: 1.7, swatch: "#d4af37" },
    ],
    tiers: [
      [5, 5],
      [10, 10],
      [25, 15],
      [50, 22],
    ],
    templates: [
      {
        name: "House sign",
        description: "Name with an engraved rule",
        is_default: true,
        document: doc(
          300,
          120,
          "rounded",
          "#dcbf91",
          [
            textEl({ name: "Name", text: "The Old Workshop", x: 20, y: 22, w: 260, h: 50, font: "playfair", fontSize: 90, color: "#3b2414" }),
            shapeEl({ name: "Rule", shape: "line", x: 80, y: 78, w: 140, h: 4, stroke: "#3b2414", fill: "#3b2414", strokeWidth: 1 }),
            textEl({ name: "Number", text: "No. 14", x: 100, y: 86, w: 100, h: 16, font: "oswald", fontSize: 30, color: "#3b2414", tracking: 120 }),
          ],
          10,
        ),
      },
    ],
  },
  {
    division: "laser-cut",
    slug: "laser-keyrings",
    name: "Engraved Keyrings",
    summary: "Personalised wooden & acrylic keyrings.",
    description: "Contour-cut keyrings with a punched ring hole. Merge names from CSV for events, weddings and team gifts.",
    sort: 2,
    size_mode: "custom",
    min_width_mm: 30,
    max_width_mm: 80,
    min_height_mm: 20,
    max_height_mm: 80,
    default_width_mm: 60,
    default_height_mm: 30,
    size_presets: [
      { label: "Tag 60 × 30", widthMm: 60, heightMm: 30, shape: "rounded" },
      { label: "Round Ø 40", widthMm: 40, heightMm: 40, shape: "circle" },
    ],
    shapes: ["rounded", "circle", "oval"],
    min_qty: 10,
    max_qty: 5000,
    pricing: { setupFee: 15, baseUnit: 0.9, ratePerCm2: 0.05, minUnit: 1 },
    print_spec: {
      bleedMm: 0,
      safeMm: 2,
      dpi: 600,
      colourMode: "mono",
      cutLine: true,
      mockup: "laser",
      cornerRadiusMm: 6,
      inks: [{ name: "Engraved", hex: "#3b2414" }],
      holes: [{ anchor: "ml", dx: 6, dy: 0, r: 2.5 }],
    },
    supports_variable_data: true,
    turnaround_days: 4,
    materials: [
      { name: "Birch ply 3 mm", description: "Natural wood", price_multiplier: 1, swatch: "#dcbf91" },
      { name: "Walnut 3 mm", description: "Dark hardwood", price_multiplier: 1.4, swatch: "#6b4a33" },
      { name: "Frosted acrylic", description: "Translucent", price_multiplier: 1.2, swatch: "#e8eef0" },
    ],
    tiers: [
      [50, 10],
      [100, 18],
      [250, 25],
      [500, 32],
    ],
    templates: [
      {
        name: "Name tag",
        description: "Single merged name",
        is_default: true,
        document: doc(
          60,
          30,
          "rounded",
          "#dcbf91",
          [
            textEl({ name: "Name", text: "{{name}}", x: 13, y: 5, w: 44, h: 13, font: "pacifico", fontSize: 26, color: "#3b2414", fit: { mode: "shrink", minSize: 9, maxSize: 26, minTracking: -10, minScaleX: 0.75 } }),
            textEl({ name: "Event", text: "SUMMER CAMP '26", x: 13, y: 19, w: 44, h: 5, font: "plex-mono", fontSize: 8, color: "#3b2414", tracking: 80 }),
          ],
          6,
        ),
      },
    ],
  },
];

/** Sample rows used to render gallery pieces & demo CSVs. */
export const sampleRows: Record<string, Record<string, string>[]> = {
  "race-bibs": [
    { number: "1042", name: "Amelia Hart", distance: "50K" },
    { number: "7", name: "Kwame Mensah-Boateng", distance: "100K" },
    { number: "318", name: "Li Wei", distance: "25K" },
  ],
  "mtb-race-board": [
    { number: "27", category: "ELITE MEN" },
    { number: "141", category: "U18 WOMEN" },
  ],
  "trophy-plates": [
    { award: "PLAYERS' PLAYER", name: "Jordan Okafor" },
    { award: "TOP SCORER", name: "Siobhán Ní Bhriain" },
  ],
  "acrylic-awards": [{ name: "Priya Raman" }],
  "laser-keyrings": [{ name: "Isla" }, { name: "Mohammed" }],
  "roll-labels": [{ batch: "WH-0426", best_before: "04/2028" }],
};
