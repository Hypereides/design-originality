#!/usr/bin/env node
/**
 * Does it look like everything else?
 *
 * Measures what makes an interface read as template- or AI-made. It can't tell
 * who made something; it measures how close each choice sits to the defaults
 * that templates and AI tools reach for:
 *   1. theme colours a glance away from a stock palette (CIEDE2000 distance);
 *   2. colours typed into the code instead of the theme, and stock Tailwind colour classes;
 *   3. fonts from the overused list;
 *   4. stock marketing phrases and em dashes in what people read;
 *   5. sameness: one corner radius everywhere, gradients;
 *   6. icons imported from stock icon sets.
 *
 * It ratchets: --write-baseline saves today's findings and --check fails only
 * when a change adds a new one. A new or changed theme colour must be at least
 * the "own" distance from every stock colour.
 *
 *   originality --colours "#B4412C, rgb(232 197 71)"   judge colours
 *   originality                                        report on the project in this folder
 *   originality --root ../app --markdown report.md
 *   originality --write-baseline                       after fixing findings
 *   originality --check                                in CI: fail on anything new
 */
import { readFileSync, readdirSync, lstatSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { join, relative, dirname, extname, resolve, basename, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- settings
export const DEFAULTS = {
  // What to scan, relative to the project root.
  include: ['.'],
  // Folder names skipped wherever they are: dependencies, builds, native projects,
  // tests and tooling scripts. Hidden folders are always skipped.
  exclude: ['node_modules', 'vendor', 'dist', 'build', 'out', 'coverage', 'storybook-static', 'android', 'ios',
    '__tests__', '__mocks__', '__fixtures__', 'test', 'tests', 'e2e', 'cypress', 'playwright', 'fixtures', 'scripts'],
  // Markdown is left out: in most projects it's notes for developers, not what
  // people read. Add "md" and "mdx" where the copy lives in Markdown (blogs, docs sites).
  extensions: ['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'vue', 'svelte', 'astro', 'html', 'htm', 'css', 'scss', 'sass', 'less'],
  // Files or folders that define the theme. Their colours are judged one by one;
  // a colour anywhere else counts as typed in. Left empty, the theme is found:
  // CSS custom properties, Tailwind configs and files named like a theme.
  theme: [],
  // Theme colours kept on purpose although they sit near a stock one, by token
  // name: { "palette.ink": "#111827" } or { "palette.ink": { "hex": "#111827", "why": "..." } }.
  // Kept by hex, so changing one gets it judged again.
  kept: {},
  // What a new or changed theme colour must be for --check to pass: "own" (the
  // own distance from every stock colour) or "not-stock" (only not a copy of one).
  newThemeColours: 'own',
  baseline: 'originality-baseline.json',
  phrases: [], // more stock phrases, as regular expressions
  fonts: [], // more overused font families
  stockColours: {}, // more stock sets: { "Set name": { "name": "#hex" } }
  ignoreStockSets: [],
  tailwindClasses: true,
  thresholds: {
    // Below `stock` a colour is the stock one; below `own` it is a near copy.
    stock: 3,
    own: 8,
    // The big kits' every shade (the "copies" in stockColours.json) only count
    // when a colour is copied: closer than this.
    copy: 1,
    // Whites can't be owned: every colour lighter than L* 88 is within ΔE 6 of a
    // stock white (Tailwind's 50 to 200 shades cover them all). For a near-white
    // the bar is "not a stock white".
    whiteLightness: 88,
    ownWhite: 4,
    // Near-blacks have the same problem: every neutral dark is within ΔE 5 of a
    // stock dark, and past ΔE 6 the tint needed starts to show.
    blackLightness: 30,
    blackChroma: 10,
    ownBlack: 6,
  },
};

export function loadConfig(root = process.cwd(), file) {
  const path = file ? resolve(file) : join(root, 'originality.config.json');
  if (file && !existsSync(path)) throw new Error(`no config at ${path}`);
  const own = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
  const config = { ...DEFAULTS, ...own, thresholds: { ...DEFAULTS.thresholds, ...own.thresholds } };
  if (!['own', 'not-stock'].includes(config.newThemeColours)) throw new Error(`newThemeColours is "own" or "not-stock", not "${config.newThemeColours}"`);
  return config;
}

// ---------------------------------------------------------------- colour maths
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(%|deg|grad|rad|turn)?$/i;
const clamp = (x) => Math.min(1, Math.max(0, x));
/** A number, with a percentage read as a share of `full`. */
const amount = (part, full) => (part.endsWith('%') ? (parseFloat(part) / 100) * full : parseFloat(part));
const hue = (part) => {
  const n = parseFloat(part);
  const deg = part.endsWith('turn') ? n * 360 : part.endsWith('grad') ? n * 0.9 : part.endsWith('rad') ? (n * 180) / Math.PI : n;
  return ((deg % 360) + 360) % 360;
};

function hslToRgb(h, s, l) {
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** OKLab to gamma-encoded sRGB. Colours outside sRGB come back past 0 or 1 and are clipped by the caller. */
function oklabToRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
}

// The CSS named colours, "name rrggbb" pairs.
export const NAMED_COLOURS = new Map((
  'aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 ' +
  'black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 ' +
  'chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff ' +
  'darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 ' +
  'darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 ' +
  'darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f ' +
  'darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 ' +
  'dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ' +
  'ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 ' +
  'honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa ' +
  'lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff ' +
  'lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 ' +
  'lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 ' +
  'lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 ' +
  'mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 ' +
  'mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 ' +
  'midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 ' +
  'oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa ' +
  'palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f ' +
  'pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f ' +
  'royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee ' +
  'sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa ' +
  'springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 ' +
  'violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32'
).trim().split(' ').reduce((pairs, word, i, words) => (i % 2 ? pairs : [...pairs, [word, `#${words[i + 1]}`]]), []));

/** A CSS colour (hex, rgb, hsl, oklch, oklab or a name) as { hex, alpha }, or null. var() isn't read. */
export function parseColour(value) {
  const text = String(value).trim().toLowerCase();
  if (NAMED_COLOURS.has(text)) return { hex: NAMED_COLOURS.get(text), alpha: 1 };
  const hex = text.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    const h = hex[1];
    if (h.length === 3 || h.length === 4) {
      const full = h.split('').map((c) => c + c).join('');
      return { hex: `#${full.slice(0, 6)}`, alpha: h.length === 4 ? parseInt(full.slice(6), 16) / 255 : 1 };
    }
    if (h.length === 6 || h.length === 8) return { hex: `#${h.slice(0, 6)}`, alpha: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
    return null;
  }
  const fn = text.match(/^(rgba?|hsla?|oklch|oklab)\(([^()]*)\)$/);
  if (!fn) return null;
  const parts = fn[2].split(/[\s,/]+/).filter(Boolean).map((p) => (p === 'none' ? '0' : p));
  if (parts.length < 3 || parts.length > 4 || parts.some((p) => !NUMBER.test(p))) return null;
  const [x, y, z] = parts;
  let rgb;
  if (fn[1].startsWith('rgb')) rgb = [x, y, z].map((p) => amount(p, 255) / 255);
  else if (fn[1].startsWith('hsl')) rgb = hslToRgb(hue(x), amount(y, 100) / 100, amount(z, 100) / 100);
  else if (fn[1] === 'oklch') {
    const chroma = amount(y, 0.4), angle = (hue(z) * Math.PI) / 180;
    rgb = oklabToRgb(amount(x, 1), chroma * Math.cos(angle), chroma * Math.sin(angle));
  } else rgb = oklabToRgb(amount(x, 1), amount(y, 0.4), amount(z, 0.4));
  return {
    hex: `#${rgb.map((c) => Math.round(clamp(c) * 255).toString(16).padStart(2, '0')).join('')}`,
    alpha: parts[3] ? clamp(amount(parts[3], 1)) : 1,
  };
}

export const toHex = (value) => parseColour(value)?.hex ?? null;

/** CIE L*a*b* (D65) of a #rrggbb colour. */
export function toLab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92));
  // Full-precision sRGB matrix: its rows add up to the D65 white, so greys have no tint.
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const rad = (d) => (d * Math.PI) / 180;
/** CIEDE2000 between two Lab colours: how different they look. About 2 is barely visible. */
export function deltaE2000([L1, a1, b1], [L2, a2, b2]) {
  const Cm = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G), a2p = a2 * (1 + G);
  const C1 = Math.hypot(a1p, b1), C2 = Math.hypot(a2p, b2);
  const h1 = ((Math.atan2(b1, a1p) * 180) / Math.PI + 360) % 360, h2 = ((Math.atan2(b2, a2p) * 180) / Math.PI + 360) % 360;
  const dL = L2 - L1, dC = C2 - C1;
  let dh = 0;
  if (C1 * C2 !== 0) dh = Math.abs(h2 - h1) <= 180 ? h2 - h1 : h2 > h1 ? h2 - h1 - 360 : h2 - h1 + 360;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin(rad(dh / 2));
  const Lm = (L1 + L2) / 2, Cmp = (C1 + C2) / 2;
  let hm = h1 + h2;
  if (C1 * C2 !== 0) hm = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  const T = 1 - 0.17 * Math.cos(rad(hm - 30)) + 0.24 * Math.cos(rad(2 * hm)) + 0.32 * Math.cos(rad(3 * hm + 6)) - 0.2 * Math.cos(rad(4 * hm - 63));
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cmp, SH = 1 + 0.015 * Cmp * T;
  const RT = -2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7)) * Math.sin(rad(60 * Math.exp(-(((hm - 275) / 25) ** 2))));
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

export const deltaE = (a, b) => deltaE2000(toLab(toHex(a)), toLab(toHex(b)));

const stockCache = new WeakMap();
/**
 * Every stock colour, with its Lab worked out once per config. `copy` marks the
 * big kits' every shade, which only count when a colour is copied exactly.
 */
export function stockColours(config = DEFAULTS) {
  if (stockCache.has(config)) return stockCache.get(config);
  const { sets, copies = {} } = JSON.parse(readFileSync(join(HERE, 'stockColours.json'), 'utf8'));
  const read = (group, copy) => Object.entries(group)
    .filter(([set]) => !config.ignoreStockSets.includes(set))
    .flatMap(([set, colours]) => Object.entries(colours).map(([name, value]) => {
      const hex = toHex(value);
      if (!hex) throw new Error(`stock colour "${set} ${name}" is not a colour: ${value}`);
      return { set, name, hex, lab: toLab(hex), copy };
    }));
  const list = [...read({ ...sets, ...config.stockColours }, false), ...read(copies, true)];
  stockCache.set(config, list);
  return list;
}

/** The ΔE a colour needs from every stock colour to count as its own. */
export function ownDistance(colour, t = DEFAULTS.thresholds) {
  const [L, a, b] = Array.isArray(colour) ? colour : toLab(toHex(colour));
  if (L >= t.whiteLightness) return t.ownWhite;
  if (L <= t.blackLightness && Math.hypot(a, b) <= t.blackChroma) return t.ownBlack;
  return t.own;
}

/** The closest stock colour, and whether this one is stock, a near copy or its own. */
export function judgeColour(value, config = DEFAULTS) {
  const hex = toHex(value);
  if (!hex) return null;
  const lab = toLab(hex);
  let main = null, copied = null;
  for (const stock of stockColours(config)) {
    const distance = deltaE2000(lab, stock.lab);
    if (stock.copy) {
      if (!copied || distance < copied.distance) copied = { ...stock, distance };
    } else if (!main || distance < main.distance) main = { ...stock, distance };
  }
  const t = config.thresholds;
  const needs = ownDistance(lab, t);
  let best = main, verdict = main.distance >= needs ? 'own' : main.distance < Math.min(t.stock, needs) ? 'stock' : 'near';
  if (verdict !== 'stock' && copied?.distance < t.copy) [best, verdict] = [copied, 'stock'];
  // Rounded down, so a near copy never shows the distance it would need.
  return { value: String(value), hex, nearest: `${best.set} ${best.name} ${best.hex}`, distance: Math.floor(best.distance * 10) / 10, needs, verdict };
}

const keptHex = (config, name) => {
  const kept = config.kept[name];
  const value = typeof kept === 'string' ? kept : kept?.hex;
  return value ? toHex(value) : null;
};

// ---------------------------------------------------------------- the source
const KINDS = {
  script: ['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'vue', 'svelte', 'astro'],
  markup: ['html', 'htm'],
  style: ['css', 'scss', 'sass', 'less', 'pcss'],
  prose: ['md', 'mdx'],
};
const kindOf = (path) => {
  const ext = extname(path).slice(1).toLowerCase();
  return Object.keys(KINDS).find((kind) => KINDS[kind].includes(ext)) ?? 'other';
};
// Tests, stories and built files aren't what people see.
const NOT_SOURCE = /\.(?:test|spec|stories)\.[^.]+$|\.min\.[^.]+$|\.d\.ts$/;

function collect(root, entries, config, accept) {
  const skip = new Set(config.exclude);
  const out = new Set();
  const visit = (path, top) => {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink()) return;
    const name = basename(path);
    if (stat.isDirectory()) {
      if (!top && (name.startsWith('.') || skip.has(name))) return;
      for (const child of readdirSync(path)) visit(join(path, child), false);
    } else if (top || accept(name, path)) out.add(path);
  };
  for (const entry of entries) visit(resolve(root, entry), true);
  return [...out].sort();
}

function sourceFiles(root, config) {
  const extensions = new Set(config.extensions.map((e) => e.replace(/^\./, '').toLowerCase()));
  return collect(root, config.include, config, (name) => extensions.has(extname(name).slice(1).toLowerCase()) && !NOT_SOURCE.test(name));
}

// Found when no theme is set: a Tailwind config, a script or JSON file named like a
// theme, or the index of a folder named like one (src/theme/index.ts).
const THEME_NAME = /^(?:tailwind\.config\.(?:[cm]?js|ts)|(?:app|base|default)?[-_.]?(?:theme|colou?rs|palette)\.(?:[cm]?js|tsx?|json)|(?:design[-_]?)?tokens\.json|design[-_]?tokens\.(?:[cm]?js|ts))$/i;

/** The files that are all theme, and whether custom properties in every style file count as theme too. */
function themeFiles(root, config) {
  if (config.theme.length) {
    for (const entry of config.theme) if (!existsSync(resolve(root, entry))) throw new Error(`theme entry not found: ${entry}`);
    return { auto: false, files: collect(root, config.theme, config, (name) => kindOf(name) !== 'other' || name.endsWith('.json')) };
  }
  const named = (path) => {
    const name = basename(path);
    if (NOT_SOURCE.test(name)) return false;
    return THEME_NAME.test(name) || (/^index\.(?:[cm]?js|ts)$/.test(name) && THEME_FOLDER.test(basename(dirname(path))));
  };
  return { auto: true, files: collect(root, config.include, config, (name, path) => named(path)).filter(named) };
}

const THEME_FOLDER = /^(?:themes?|colou?rs|palettes?|tokens|design[-_]?tokens)$/i;
const CUSTOM_PROPERTY = /(?<![\w-])--[\w-]+\s*:[^;{}]*;?/g;
const isCustomProperty = (name) => /(?:^| )--[\w-]+(?: \[\d+\])?$/.test(name);

// A colour written in code. Hex needs a valid length and no word or & before it,
// so "&#123;" and "#12345" aren't colours.
const COLOUR_SRC = String.raw`#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\b(?:rgba?|hsla?|oklch|oklab)\([^()'"\x60]*\)`;
const COLOUR_RE = new RegExp(String.raw`(?<![\w&])(?:${COLOUR_SRC})`, 'g');
const NAMED_SRC = [...NAMED_COLOURS.keys()].join('|');
// A name is only a colour where a colour goes: a colour property in CSS (also in
// inline styles and CSS-in-JS), a colour key in a style object, a colour attribute.
const CSS_COLOUR_PROPERTY = String.raw`(?:background-)?color|background|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?|outline(?:-color)?|fill|stroke|(?:text-decoration|caret|accent|column-rule|stop|flood|lighting)-color|(?:box|text)-shadow`;
const NAMED_IN_CSS = new RegExp(String.raw`(?:^|[{;\s"'\x60])(?:${CSS_COLOUR_PROPERTY})\s*:\s*(?!['"\x60])([^;{}'"\x60\n]*)`, 'gim');
const NAMED_WORD = new RegExp(String.raw`(?<![-\w$.#])(?:${NAMED_SRC})(?![-\w.(])`, 'gi');
const NAMED_IN_SCRIPT = new RegExp(String.raw`\b(?:[a-z]*[cC]olor|background|fill|stroke)\s*[:=]\s*\{?\s*['"\x60](${NAMED_SRC})['"\x60]`, 'g');
const NAMED_PROPERTY = new RegExp(String.raw`(?<![\w-])--[\w-]+\s*:\s*(${NAMED_SRC})\s*(?=[;}\n]|$)`, 'gi');
// shadcn and Tailwind 3 themes keep HSL without the function: --primary: 222.2 47.4% 11.2%;
const BARE_HSL = String.raw`-?[\d.]+(?:deg)?\s+[\d.]+%\s+[\d.]+%(?:\s*\/\s*[\d.]+%?)?`;
const BARE_HSL_PROPERTY = new RegExp(String.raw`(?<![\w-])--[\w-]+\s*:\s*(${BARE_HSL})\s*(?=[;}\n]|$)`, 'g');

/** Every colour typed into a file: functions and hex anywhere, names where a colour goes, bare HSL custom properties. */
function coloursIn(src) {
  const out = src.match(COLOUR_RE) || [];
  for (const [, value] of src.matchAll(NAMED_IN_CSS)) out.push(...(value.replace(/\b(?:var|url)\([^)]*\)/g, '').match(NAMED_WORD) || []));
  for (const [, name] of src.matchAll(NAMED_IN_SCRIPT)) out.push(name);
  for (const [, name] of src.matchAll(NAMED_PROPERTY)) out.push(name);
  for (const [, value] of src.matchAll(BARE_HSL_PROPERTY)) out.push(`hsl(${value})`);
  return out;
}

/** Theme colours in a script: `name: '#hex'` inside nested objects and lists, named by their path. */
function scriptTokens(src) {
  const colour = `${COLOUR_SRC}|${NAMED_SRC}|${BARE_HSL}`;
  const bare = new RegExp(`^${BARE_HSL}$`);
  const value = (quoted) => (bare.test(quoted.slice(1, -1)) ? `hsl(${quoted.slice(1, -1)})` : quoted.slice(1, -1));
  const quoted = `'(?:${colour})'|"(?:${colour})"|\`(?:${colour})\``;
  const re = new RegExp(String.raw`(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|([\w$]+|'[^'\n]*'|"[^"\n]*")\s*[:=]\s*([{[]|${quoted})|(${quoted})|([{[])|([}\]])`, 'g');
  const out = [], stack = [], unnamed = new Map();
  let line = 1, counted = 0;
  const lineAt = (index) => {
    for (; counted < index; counted += 1) if (src[counted] === '\n') line += 1;
    return line;
  };
  for (const m of src.matchAll(re)) {
    if (m[1]) continue;
    if (m[6]) stack.pop();
    else if (m[5]) stack.push('');
    else if (m[4]) {
      // A colour in a list: named by where it sits and its place, palette.chart[2].
      const at = stack.filter(Boolean).join('.') || 'colour';
      unnamed.set(at, (unnamed.get(at) || 0) + 1);
      out.push({ name: `${at}[${unnamed.get(at)}]`, value: value(m[4]), line: lineAt(m.index) });
    } else {
      const key = m[2].replace(/^['"]|['"]$/g, '');
      if (m[3] === '{' || m[3] === '[') stack.push(key);
      else out.push({ name: [...stack.filter(Boolean), key].join('.'), value: value(m[3]), line: lineAt(m.index) });
    }
  }
  return out;
}

/** Theme colours in CSS, SCSS or Less: each declaration named by its selectors, `:root --brand`. */
function styleTokens(src) {
  const out = [], stack = [];
  let buffer = '', line = 1, at = 1;
  const declare = () => {
    const m = buffer.match(/^\s*([$@]?[\w-]+)\s*:\s*([\s\S]+?)\s*$/);
    buffer = '';
    if (!m) return;
    const colours = coloursIn(`${m[1]}: ${m[2]};`);
    colours.forEach((value, i) => out.push({ name: [...stack, m[1]].join(' ') + (colours.length > 1 ? ` [${i + 1}]` : ''), value, line: at }));
  };
  // Comments go, their line breaks stay, so lines still count right.
  for (const ch of src.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, '')).replace(/^\s*\/\/.*$/gm, '')) {
    if (ch === '\n') line += 1;
    if (ch === '{') {
      stack.push(buffer.trim().replace(/\s+/g, ' '));
      buffer = '';
    } else if (ch === '}') {
      declare();
      stack.pop();
    } else if (ch === ';') declare();
    else {
      if (!buffer.trim() && /\S/.test(ch)) at = line;
      buffer += ch;
    }
  }
  return out;
}

/** Theme colours in JSON, including design-token files ({ "brand": { "$value": "#..." } }). */
function jsonTokens(node, path = [], out = []) {
  if (typeof node === 'string' && toHex(node)) out.push({ name: path.filter((p) => p !== '$value' && p !== 'value').join('.'), value: node });
  else if (node && typeof node === 'object') for (const [key, value] of Object.entries(node)) jsonTokens(value, [...path, key], out);
  return out;
}

/** The colours a theme file defines, named by where they sit: { name, value }[]. */
export function readTokens(path) {
  const src = readFileSync(path, 'utf8');
  if (path.endsWith('.json')) {
    // JSON keeps no positions: the line of the value's first appearance.
    const lineOf = (value) => src.slice(0, Math.max(0, src.indexOf(JSON.stringify(value)))).split('\n').length;
    return jsonTokens(JSON.parse(src)).map((token) => ({ ...token, line: lineOf(token.value) }));
  }
  return kindOf(path) === 'style' ? styleTokens(src) : scriptTokens(src);
}

function themeTokens(root, config, theme) {
  const tokens = {};
  // Found automatically: the theme files, then the custom properties of every style file.
  const styles = theme.auto ? sourceFiles(root, config).filter((path) => kindOf(path) === 'style' && !theme.files.includes(path)) : [];
  for (const path of [...theme.files, ...styles]) {
    let found;
    try {
      found = readTokens(path);
    } catch (error) {
      if (theme.auto) continue; // a JSON file named like a theme that isn't one
      throw error;
    }
    if (!theme.files.includes(path)) found = found.filter(({ name }) => isCustomProperty(name));
    const file = relative(root, path).split(sep).join('/');
    for (const { name, value, line } of found) {
      const judged = judgeColour(value, config);
      if (judged) tokens[tokens[name] ? `${name} (${file})` : name] = { ...judged, file, line };
    }
  }
  return tokens;
}

// Words people read that stock marketing and AI-written copy reach for. Each is
// a phrase, not a single word, where the word alone is ordinary ("Unlock" a door).
export const STOCK_PHRASES = [
  /\bunlock (?:your|the) (?:potential|full|best|true|ultimate)\b/i, /\bunleash\b/i, /\belevate (?:your|the)\b/i,
  /\bseamless(?:ly)?\b/i, /\beffortless(?:ly)?\b/i, /\bempower(?:s|ing)?\b/i, /\bembark\b/i, /\byour (?:fitness |health |wellness )?journey\b/i,
  /\bdive (?:in|into|deeper)\b/i, /\bsupercharge\b/i, /\bgame[- ]chang(?:er|ing)\b/i, /\brevolutioni[sz]e\b/i, /\bharness (?:the|your)\b/i,
  /\b(?:to|take it to) the next level\b/i, /\bnext-level\b/i, /\bcrush (?:it|your goals)\b/i, /\btransform your\b/i, /\ball-in-one\b/i,
  /\bcutting[- ]edge\b/i, /\bstate[- ]of[- ]the[- ]art\b/i, /\bleverage\b/i, /\bdelve\b/i, /\bin today's (?:fast-paced|busy|digital|modern) world\b/i,
  /\blook no further\b/i, /\bwhether you're\b/i, /\bsay goodbye to\b/i, /\bwe've got you covered\b/i, /\bboost your\b/i, /\bmaximi[sz]e your\b/i,
  /\bunparalleled\b/i, /\brobust\b/i, /\btapestry\b/i, /\ba testament to\b/i, /\bever[- ]evolving\b/i, /\bnavigat(?:e|ing) the complexities\b/i,
  /\bmeticulous(?:ly)?\b/i, /\bit's worth noting\b/i, /\bplays? a (?:crucial|pivotal|vital) role\b/i, /\bat your fingertips\b/i,
  /\breimagin(?:e|ed|ing)\b/i, /\bbeautifully (?:designed|crafted|simple)\b/i, /\bblazing(?:ly)? fast\b/i, /\bfrictionless\b/i,
  // The shapes machine-written copy falls into, not only its words.
  /\bit['’]?s not just (?:a|an|about)\b/i, /(?<!\bit['’]?s )\bnot just (?:a|an|another) [\w-]+(?: [\w-]+)?\s*[,;:—–-]+\s*(?:it['’]?s|it is|but)\b/i,
  /\bmore than just (?:a|an)\b/i, /\bit['’]?s not about [^.,;]+[,;—–]\s*it['’]?s about\b/i, /\bwhere \w+ meets \w+\b/i,
  /\bready to [^.?!]{3,40}\?/i, /\bjoin (?:thousands|millions|hundreds) of\b/i,
  /\bjoin (?:over |more than )?\d[\d,.]*\s*[km]?\+? (?:\w+ )?(?:users|people|teams|customers|creators|members|athletes)\b/i,
  /\b(?:trusted|loved) by (?:thousands|millions|teams|leading|over|\d)/i, /\bthe future of\b/i, /\bstreamlin(?:e|es|ed|ing)\b/i,
  /\bredefin(?:e|es|ed|ing) (?:the way|how|what)\b/i, /\bhassle[- ]free\b/i, /\bskyrocket/i, /\bturbocharge/i, /\bstay ahead of the (?:curve|competition|game)\b/i,
  /\bin the realm of\b/i, /\b(?:ever-changing|rapidly evolving|digital|modern|competitive) landscape\b/i, /\bholistic\b/i,
  /\btransformative\b/i, /\beverything you need,? (?:in one place|to succeed|and more)\b/i, /\bnext-gen(?:eration)?\b/i,
  /\bworld[- ]class\b/i, /\b(?:to|reach) new heights\b/i, /\bstunning\b/i, /\bsleek\b/i, /\bresonates? with\b/i,
  /\bvibrant community\b/i, /\bcrafted with (?:care|love|passion)\b/i, /\bsecret sauce\b/i,
];

// Emoji as emoji (not ©, ™ or ✓, which are text unless asked otherwise).
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}️/gu;

const hasWords = (text) => /[a-z] [a-z]/i.test(text);

/** Text a person reads in a script: string literals and JSX text, comments removed. */
function scriptText(line) {
  if (/^\s*(\*|\/\/|\/\*|import\b|export \{)/.test(line)) return [];
  const code = line.replace(/\/\*.*?\*\//g, '').replace(/(^|[^:])\/\/.*$/, '$1');
  const strings = [...code.matchAll(/'((?:[^'\\]|\\.){3,})'|"((?:[^"\\]|\\.){3,})"|`((?:[^`\\]|\\.){3,})`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  const jsx = [...code.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)].map((m) => m[1]);
  return [...strings, ...jsx].filter(hasWords);
}

/** Text a person reads in HTML: what's between tags, and the attributes shown or read aloud. */
function markupText(line) {
  const attributes = [...line.matchAll(/\b(?:alt|title|placeholder|aria-label|content|label)=["']([^"']+)["']/gi)].map((m) => m[1]);
  const text = line.replace(/<[^>]*>/g, ' ').replace(/<[^>]*$|^[^<]*>/g, ' ').trim();
  return [...attributes, text].filter(hasWords);
}

/** Readable text per line, by kind of file. */
function readable(kind, src) {
  const blank = (block) => block.replace(/[^\n]/g, ' ');
  const lines = (kind === 'markup' ? src.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, blank) : src).split('\n');
  let fenced = false;
  return lines.map((line) => {
    if (kind === 'script') return scriptText(line);
    if (kind === 'markup') return markupText(line);
    if (kind !== 'prose') return [];
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      return [];
    }
    const text = line.replace(/`[^`]*`/g, ' ').replace(/\]\([^)]*\)/g, ']').replace(/<[^>]*>/g, ' ');
    return !fenced && hasWords(text) ? [text] : [];
  });
}

const fontKey = (family) => family.toLowerCase().replace(/[\s_-]/g, '');
export const OVERUSED_FONTS = ['Inter', 'Roboto', 'Poppins', 'Montserrat', 'Open Sans', 'Lato', 'Nunito', 'Manrope', 'Plus Jakarta Sans',
  'DM Sans', 'Space Grotesk', 'Outfit', 'Geist', 'Urbanist', 'Sora', 'Barlow', 'Barlow Condensed', 'Oswald', 'Bebas Neue', 'Anton',
  'Raleway', 'Work Sans', 'Rubik', 'Figtree', 'Lexend', 'Satoshi', 'Instrument Sans'];

const GENERIC_FONT = /^(?:system-ui|system|-apple-system|blinkmacsystemfont|ui-(?:sans-serif|serif|monospace|rounded)|sans-serif|serif|monospace|cursive|fantasy|emoji|math|fangsong|inherit|initial|unset|revert(?:-layer)?)$/i;
function fontName(raw) {
  const family = raw.split(',')[0].trim().replace(/^['"`]|['"`]$/g, '').trim();
  // A family name is a few words; anything longer or with a full stop is copy that matched by accident.
  if (!family || GENERIC_FONT.test(family) || /^\d|[${}().!?]/.test(family) || family.length > 40 || family.split(/\s+/).length > 5) return null;
  return family.replace(/[-_ ](?:Regular|Medium|Semi ?Bold|Extra ?Bold|Bold|Light|Extra ?Light|Thin|Black|Heavy|Italic|Variable|VF|\d{3}\w*)+$/i, '').trim() || null;
}

/** Font families a file asks for: style objects, font constants, CSS, Tailwind config, Google Fonts links, font packages. */
function fontsIn(src) {
  const out = [];
  for (const m of src.matchAll(/fontFamily:\s*(['"`])([^'"`]+)\1/g)) out.push(m[2]);
  for (const m of src.matchAll(/(?<!\btype\s+)\b[\w$]*(?:FONT|Font|FONT_FAMILY|FontFamily)\s*[:=]\s*['"]([^'"]+)['"]/g)) out.push(m[1]);
  for (const m of src.matchAll(/(?:font-family|--font-[\w-]+):\s*([^;}\n]+)/g)) out.push(m[1]);
  // Tailwind 3 config: fontFamily: { sans: ['Inter', ...] }
  for (const [, block] of src.matchAll(/fontFamily\s*:\s*\{([^}]*)\}/g)) {
    for (const m of block.matchAll(/[\w$'"-]+\s*:\s*\[\s*['"]([^'"]+)['"]/g)) out.push(m[1]);
  }
  for (const m of src.matchAll(/fonts\.googleapis\.com\/css2?\?([^'"\s)>]+)/g)) {
    for (const [, family] of m[1].matchAll(/family=([^&]+)/g)) {
      let decoded = family;
      try { decoded = decodeURIComponent(family); } catch {}
      for (const one of decoded.split('|')) out.push(one.split(':')[0].replace(/\+/g, ' '));
    }
  }
  for (const [, name] of src.matchAll(/@(?:fontsource(?:-variable)?|expo-google-fonts)\/([a-z0-9-]+)/g)) {
    if (name !== 'dev') out.push(name.replace(/-/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()));
  }
  for (const [, names] of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]next\/font\/google['"]/g)) {
    for (const name of names.split(',')) out.push(name.trim().split(/\s+as\s+/)[0].replace(/_/g, ' '));
  }
  return out.map(fontName).filter(Boolean);
}

export const STOCK_ICON_SETS = {
  Lucide: /['"](?:lucide(?:-react|-vue-next|-svelte|-react-native|-angular)?|@lucide\/[\w-]+)['"/]/,
  Heroicons: /['"]@heroicons\//,
  'React Icons': /['"]react-icons\//,
  'Material Design': /['"](?:@mdi\/|@mui\/icons-material|@material-ui\/icons|material-icons|material-symbols|@material-symbols\/)|fonts\.googleapis\.com\/(?:icon|css2\?family=Material)/,
  'Expo/RN vector icons': /['"](?:@expo\/vector-icons|react-native-vector-icons)/,
  'Font Awesome': /['"]@fortawesome\/|font-?awesome/i,
  Phosphor: /['"](?:@phosphor-icons\/|phosphor-react)/,
  Tabler: /['"]@tabler\/icons/,
  Feather: /['"](?:react-feather|feather-icons)['"/]/,
  'Radix icons': /['"]@radix-ui\/react-icons['"]/,
  'Bootstrap Icons': /bootstrap-icons/,
  Ionicons: /['"]ionicons/,
};

const GRADIENT = /<(?:[Ll]inear|[Rr]adial)Gradient\b|\b(?:linear|radial|conic)-gradient\(|\bbg-(?:gradient-to|linear-to|linear|radial|conic)(?:-[a-z0-9]+)*\b/g;
// Headline text filled with a gradient, and frosted glass: two of the first things a template reaches for.
const GRADIENT_TEXT = /\bbg-clip-text\b|(?:-webkit-)?background-clip\s*:\s*text\b|(?:Webkit|webkit)?[Bb]ackgroundClip\s*:\s*['"]text['"]/g;
const GLASS = /\bbackdrop-blur(?:-[a-z0-9]+)?\b|(?:-webkit-)?backdrop-filter\s*:[^;}]*blur\(|(?:Webkit|webkit)?[Bb]ackdropFilter\s*:\s*['"`][^'"`]*blur\(|<BlurView\b/g;

/** Matches of `re`, with matches less than `gap` characters apart counted once (a prefixed and plain pair). */
function countApart(src, re, gap = 200) {
  let count = 0, last = -Infinity;
  for (const m of src.matchAll(re)) {
    if (m.index - last > gap) count += 1;
    last = m.index;
  }
  return count;
}

// The purple-to-blue (or to pink) gradient: by Lab hue, violet to fuchsia is 295° to 330°,
// and its partners run from cyan (about 220°) round to pink and rose (about 25°).
const PURPLE_HUES = ['purple', 'violet', 'indigo', 'fuchsia'];
const PARTNER_HUES = [...PURPLE_HUES, 'blue', 'sky', 'cyan', 'pink', 'rose'];
const labHue = (hex) => {
  const [, a, b] = toLab(hex);
  return { hue: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, chroma: Math.hypot(a, b) };
};
function purpleGradient(colours) {
  const stops = colours.map(toHex).filter(Boolean).map(labHue).filter((s) => s.chroma > 30);
  if (stops.length < 2 || !stops.some((s) => s.hue >= 295 && s.hue <= 330)) return false;
  if (!stops.every((s) => s.hue >= 215 || s.hue <= 25)) return false;
  const hues = stops.map((s) => (s.hue <= 25 ? s.hue + 360 : s.hue));
  return Math.max(...hues) - Math.min(...hues) >= 15;
}

/** Gradients that run purple to blue or pink: Tailwind from/via/to classes on a line, CSS gradients, LinearGradient colours. */
function purpleGradients(src) {
  let count = 0;
  for (const line of src.split('\n')) {
    const hues = [...line.matchAll(/\b(?:from|via|to)-([a-z]+)-(?:50|[1-9]00|950)\b/g)].map((m) => m[1]);
    if (new Set(hues).size >= 2 && hues.every((h) => PARTNER_HUES.includes(h)) && hues.some((h) => PURPLE_HUES.includes(h))) count += 1;
  }
  for (const m of src.matchAll(/\b(?:linear|radial|conic)-gradient\(/g)) {
    if (purpleGradient(braced(src, m.index + m[0].length - 1).match(COLOUR_RE) || [])) count += 1;
  }
  for (const [, list] of src.matchAll(/<(?:[Ll]inear|[Rr]adial)Gradient\b[^>]*?colors=\{\s*\[([^\]]*)\]/g)) {
    if (purpleGradient(list.match(COLOUR_RE) || [])) count += 1;
  }
  return count;
}
// Corner radii as written: style objects, CSS, and sized Tailwind classes (a bare
// "rounded" is too often an ordinary word to count).
const RADIUS = /borderRadius:\s*(\d+(?:\.\d+)?)|border-radius:\s*([\d.]+(?:px|rem|em|%)?)|\b(rounded(?:-[trblse]{1,2})?-(?:none|xs|sm|md|lg|xl|2xl|3xl|4xl|full))(?![\w-])/g;

/** Tailwind classes that use a default palette colour, like bg-slate-900. Built from the Tailwind sets in stockColours.json. */
function tailwindClassPattern(config) {
  const hues = [...new Set(stockColours(config).filter((s) => s.set.startsWith('Tailwind')).map((s) => s.name.match(/^([a-z]+)-\d+$/)?.[1]).filter(Boolean))];
  if (!hues.length) return null;
  const utilities = 'bg|text|border(?:-[trblxyse])?|from|via|to|ring|ring-offset|fill|stroke|outline|decoration|divide|placeholder|accent|caret|shadow|inset-shadow|inset-ring';
  return new RegExp(String.raw`\b(?:${utilities})-(${hues.join('|')})-(50|[1-9]00|950)\b`, 'g');
}

/** The text between the brace at `open` and its partner. */
function braced(src, open) {
  let depth = 0, quote = null;
  for (let i = open; i < src.length; i += 1) {
    const ch = src[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '}' || ch === ']' || ch === ')') {
      depth -= 1;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  return src.slice(open + 1);
}

/** The top-level `key: value` entries of an object's text, values as text. */
function entries(body) {
  const out = new Map();
  let depth = 0, quote = null, start = 0;
  const parts = [];
  for (let i = 0; i <= body.length; i += 1) {
    const ch = body[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if ('{[('.includes(ch ?? '_')) depth += 1;
    else if ('}])'.includes(ch ?? '_')) depth -= 1;
    else if ((ch === ',' && depth === 0) || i === body.length) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  for (const part of parts) {
    const m = part.match(/^\s*(?:\.\.\.([\w$.]+)|(['"]?)([\w$-]+)\2\s*:\s*([\s\S]*?))\s*$/);
    if (m) out.set(m[1] ? `...${m[1]}` : m[3], m[1] ? '' : m[4]);
  }
  return out;
}

const valueOf = (map, key) => {
  const value = map.get(key)?.trim();
  return value?.startsWith('{') ? entries(braced(value, 0)) : null;
};

/**
 * Tailwind palette colours the project redefines, so classes using them aren't
 * stock: @theme blocks (Tailwind 4) and theme.colors / theme.extend.colors in a
 * Tailwind config (Tailwind 3). { all, hues: Set, shades: Set("blue-500") }.
 */
function tailwindRedefined(root, config) {
  const out = { all: false, kept: new Set(), hues: new Set(), shades: new Set() };
  const files = collect(root, config.include, config, (name) => /^tailwind\.config\.(?:[cm]?js|ts)$/.test(name) || kindOf(name) === 'style');
  for (const path of files) {
    const src = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    if (kindOf(path) === 'style') {
      for (const block of src.matchAll(/@theme\b[^{]*\{([^}]*)\}/g)) {
        if (/--color-\*\s*:\s*initial/.test(block[1])) out.all = true;
        for (const [, hue] of block[1].matchAll(/--color-([a-z]+)-\*\s*:\s*initial/g)) out.hues.add(hue);
        for (const [, shade] of block[1].matchAll(/--color-([a-z]+-(?:50|[1-9]00|950))\s*:/g)) out.shades.add(shade);
      }
      continue;
    }
    const at = src.search(/\btheme\s*:\s*\{/);
    if (at < 0) continue;
    const theme = entries(braced(src, src.indexOf('{', at)));
    const replaced = valueOf(theme, 'colors');
    if (replaced) {
      // theme.colors replaces the palette, except what it spreads or points back to.
      if (![...replaced.keys()].some((key) => /^\.\.\.(?:colors|defaultTheme\.colors|tailwindColors)$/.test(key))) {
        out.all = true;
        for (const [key, value] of replaced) if (/^colors\.\w+$/.test(value.trim())) out.kept.add(key);
      }
    }
    const extended = valueOf(valueOf(theme, 'extend') ?? new Map(), 'colors');
    for (const [hue, value] of extended ?? []) {
      if (!value.trim().startsWith('{')) continue; // a single colour is bg-blue, not a shade
      for (const shade of entries(braced(value.trim(), 0)).keys()) out.shades.add(`${hue}-${shade}`);
    }
  }
  return out;
}

const byCount = (a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]));

export function scan(root = process.cwd(), config = loadConfig(root)) {
  root = resolve(root);
  const theme = themeFiles(root, config);
  const themes = new Set(theme.files);
  const phrases = [...STOCK_PHRASES, ...config.phrases.map((p) => new RegExp(p, 'i'))];
  const overused = new Set([...OVERUSED_FONTS, ...config.fonts].map(fontKey));
  const tailwind = config.tailwindClasses ? tailwindClassPattern(config) : null;
  const redefined = tailwind ? tailwindRedefined(root, config) : null;
  const isRedefined = (hue, shade) => (redefined.all && !redefined.kept.has(hue)) || redefined.hues.has(hue) || redefined.shades.has(`${hue}-${shade}`);
  const stockHex = new Map();
  const isStock = (hex) => {
    if (!stockHex.has(hex)) stockHex.set(hex, judgeColour(hex, config).verdict === 'stock');
    return stockHex.get(hex);
  };
  const literalCounts = new Map(), radius = new Map(), fonts = new Map(), icons = new Map(), found = [];
  let literals = 0, literalFiles = 0, stockLiterals = 0, tailwindClasses = 0, tailwindRedefinedClasses = 0, gradients = 0, emDashes = 0;
  let emoji = 0, gradientText = 0, glass = 0, purple = 0;
  // Each count per file, so --check can say where a count went up.
  const byFile = {};
  const tally = (file, key, n) => {
    if (n) (byFile[file] ??= {})[key] = (byFile[file][key] ?? 0) + n;
    return n;
  };
  for (const path of sourceFiles(root, config)) {
    const kind = kindOf(path);
    if (kind === 'other') continue;
    const rel = relative(root, path).split(sep).join('/');
    const src = readFileSync(path, 'utf8');
    readable(kind, src).forEach((texts, index) => {
      for (const text of texts) {
        emDashes += tally(rel, 'emDashes', (text.match(/—/g) || []).length);
        emoji += tally(rel, 'emoji', (text.match(EMOJI) || []).length);
        for (const phrase of phrases) {
          const hit = text.match(phrase);
          if (hit) found.push({ file: rel, line: index + 1, phrase: hit[0].toLowerCase(), text: text.trim().slice(0, 120) });
        }
      }
    });
    if (kind === 'prose') continue; // the rest is about the interface, not docs about it
    // The theme files are the theme itself, not colours typed in.
    if (!themes.has(path)) {
      // Found automatically, custom properties are the theme: what's left is typed in.
      const colours = coloursIn(theme.auto && kind === 'style' ? src.replace(CUSTOM_PROPERTY, '') : src);
      if (colours.length) literalFiles += 1;
      literals += tally(rel, 'literals', colours.length);
      for (const value of colours) {
        const key = value.toLowerCase().replace(/\s+/g, ' ');
        literalCounts.set(key, (literalCounts.get(key) || 0) + 1);
        // Translucent colours (shadows, scrims) and pure black and white are
        // everyone's: counted, not judged.
        const colour = parseColour(value);
        if (colour && colour.alpha === 1 && !/^#(?:000000|ffffff)$/.test(colour.hex) && isStock(colour.hex)) stockLiterals += tally(rel, 'stockLiterals', 1);
      }
    }
    if (tailwind) {
      for (const [, hue, shade] of src.matchAll(tailwind)) {
        if (isRedefined(hue, shade)) tailwindRedefinedClasses += 1;
        else tailwindClasses += tally(rel, 'tailwindClasses', 1);
      }
    }
    gradients += tally(rel, 'gradients', (src.match(GRADIENT) || []).length);
    gradientText += tally(rel, 'gradientText', countApart(src, GRADIENT_TEXT));
    glass += tally(rel, 'glass', countApart(src, GLASS));
    purple += purpleGradients(src);
    for (const m of src.matchAll(RADIUS)) {
      const value = m[1] ?? m[2] ?? m[3];
      radius.set(value, (radius.get(value) || 0) + 1);
    }
    for (const family of new Set(fontsIn(src))) {
      const entry = fonts.get(fontKey(family)) ?? { family, overused: overused.has(fontKey(family)), files: 0, file: rel };
      entry.files += 1;
      fonts.set(fontKey(family), entry);
    }
    for (const [set, pattern] of Object.entries(STOCK_ICON_SETS)) if (pattern.test(src)) icons.set(set, (icons.get(set) || 0) + 1);
  }
  const tokens = themeTokens(root, config, theme);
  const radii = [...radius.entries()].sort(byCount);
  const radiusTotal = radii.reduce((sum, [, n]) => sum + n, 0);
  return {
    theme: { auto: theme.auto, files: theme.auto ? [...new Set(Object.values(tokens).map((t) => t.file))] : theme.files.map((path) => relative(root, path).split(sep).join('/')) },
    tokens,
    colours: {
      literals, files: literalFiles, distinct: literalCounts.size, stockLiterals, tailwindClasses, tailwindRedefined: tailwindRedefinedClasses,
      top: [...literalCounts.entries()].sort(byCount).slice(0, 10).map(([value, count]) => ({ value, count })),
    },
    fonts: [...fonts.values()].sort((a, b) => a.family.localeCompare(b.family)),
    emDashes,
    emoji,
    phrases: found,
    shape: {
      radiusTop: radii.slice(0, 5).map(([value, count]) => ({ value, share: Math.round((count / radiusTotal) * 100) })),
      gradients, purpleGradients: purple, gradientText, glass,
    },
    icons: [...icons.entries()].sort(byCount).map(([set, files]) => ({ set, files })),
    byFile,
  };
}

/**
 * What a change made worse than the saved baseline: { message, at: [{ file, line }] }[].
 * Each entry fails --check; `at` is where, when it can be told.
 */
export function regressions(now, baseline, config = DEFAULTS) {
  const out = [];
  for (const [name, token] of Object.entries(now.tokens)) {
    if (baseline.tokens?.[name]?.hex === token.hex) continue; // unchanged: listed in the report, not a new failure
    if (keptHex(config, name) === token.hex) continue; // kept on purpose, listed in the report
    const strict = config.newThemeColours === 'own';
    if (strict ? token.verdict !== 'own' : token.verdict === 'stock') {
      const needs = strict ? token.needs : Math.min(config.thresholds.stock, token.needs);
      out.push({ message: `theme colour ${name} ${token.hex} is ΔE ${token.distance} from ${token.nearest}; a new theme colour needs ${needs}+`, at: token.file ? [{ file: token.file, line: token.line }] : [] });
    }
  }
  // A baseline written before a measure existed doesn't hold it: that measure starts at the next baseline.
  const rose = (key, what, before, after = 0, hint = '') => {
    if (before === undefined || after <= before) return;
    // The files where it went up, when the baseline has counts per file.
    const files = baseline.byFile
      ? Object.keys(now.byFile ?? {}).filter((file) => (now.byFile[file][key] ?? 0) > (baseline.byFile[file]?.[key] ?? 0))
      : [];
    const where = files.length ? ` in ${files.slice(0, 5).join(', ')}${files.length > 5 ? ` and ${files.length - 5} more` : ''}` : '';
    out.push({ message: `${what} went up: ${before} → ${after}${where}${hint}`, at: files.map((file) => ({ file })) });
  };
  rose('literals', 'colours typed outside the theme', baseline.colours.literals, now.colours.literals, ' (use the theme)');
  rose('stockLiterals', 'typed-in stock colours', baseline.colours.stockLiterals, now.colours.stockLiterals);
  rose('tailwindClasses', 'stock Tailwind colour classes', baseline.colours.tailwindClasses, now.colours.tailwindClasses);
  const known = new Map();
  for (const p of baseline.phrases) known.set(`${p.file}|${p.phrase}`, (known.get(`${p.file}|${p.phrase}`) || 0) + 1);
  for (const p of now.phrases) {
    const key = `${p.file}|${p.phrase}`;
    if (known.get(key) > 0) known.set(key, known.get(key) - 1);
    else out.push({ message: `stock phrase "${p.phrase}" at ${p.file}:${p.line}: ${p.text}`, at: [{ file: p.file, line: p.line }] });
  }
  const knownFonts = new Set(baseline.fonts.filter((f) => f.overused).map((f) => fontKey(f.family)));
  for (const f of now.fonts) {
    if (f.overused && !knownFonts.has(fontKey(f.family))) out.push({ message: `overused font added: ${f.family}${f.file ? ` in ${f.file}` : ''}`, at: f.file ? [{ file: f.file }] : [] });
  }
  rose('gradients', 'gradients', baseline.shape.gradients, now.shape.gradients);
  rose('gradientText', 'gradient text', baseline.shape.gradientText, now.shape.gradientText);
  rose('glass', 'frosted glass (backdrop blur)', baseline.shape.glass, now.shape.glass);
  rose('emDashes', 'em dashes in what people read', baseline.emDashes, now.emDashes, ' (a stock tell of machine-written copy)');
  rose('emoji', 'emoji in what people read', baseline.emoji, now.emoji);
  return out;
}

export function markdown(now, config = DEFAULTS) {
  const t = config.thresholds;
  const lines = ['# Does it look like everything else?', '',
    `A colour under ΔE ${t.stock} from a stock colour is the stock one; under ΔE ${t.own} a near copy (ΔE ${t.ownWhite} for near-whites and ${t.ownBlack} for near-blacks, which can't be owned).`,
    '', '## Theme colours', ''];
  const tokens = Object.entries(now.tokens);
  if (now.theme?.auto) {
    const files = now.theme.files.length ? `: ${now.theme.files.map((f) => `\`${f}\``).join(', ')}` : '';
    lines.push(`Found automatically (custom properties in style files, Tailwind configs and files named like a theme)${files}. To choose the files, set \`"theme"\` in originality.config.json.`, '');
  }
  if (!tokens.length) lines.push('No theme colours found.');
  else {
    const distinct = [...new Map(tokens.map(([, c]) => [c.hex, c])).values()];
    const share = (list, verdict) => `${Math.round((100 * list.filter((c) => c.verdict === verdict).length) / list.length)}%`;
    const shares = (list) => `${share(list, 'stock')} stock, ${share(list, 'near')} near copies, ${share(list, 'own')} own`;
    // Greys, whites and blacks can hardly be anyone's own, so the shares without them say more.
    const colourful = distinct.filter((c) => Math.hypot(...toLab(c.hex).slice(1)) > t.blackChroma);
    const without = colourful.length && colourful.length < distinct.length ? ` Without greys, whites and blacks (${colourful.length}): ${shares(colourful)}.` : '';
    lines.push(`${distinct.length} different colours: ${shares(distinct)}.${without}`, '');
    lines.push('| Token | Colour | Nearest stock colour | ΔE | Verdict |', '|---|---|---|---|---|');
    for (const [name, c] of tokens) {
      const kept = keptHex(config, name) === c.hex ? ' (kept on purpose)' : '';
      lines.push(`| ${name} | \`${c.hex}\` | ${c.nearest} | ${c.distance} | ${c.verdict}${kept} |`);
    }
  }
  const c = now.colours;
  lines.push('', '## Colours typed outside the theme', '',
    `${c.literals} in ${c.files} files (${c.distinct} different); ${c.stockLiterals} of them are stock colours.` +
      (c.top.length ? ` Most used: ${c.top.map((v) => `\`${v.value}\` ×${v.count}`).join(', ')}.` : ''));
  if (config.tailwindClasses) {
    const own = c.tailwindRedefined ? ` Not counted: ${c.tailwindRedefined} that use colours the project's Tailwind theme redefines.` : '';
    lines.push('', `Tailwind classes using a default palette colour (like \`bg-slate-900\`): ${c.tailwindClasses}.${own}`);
  }
  lines.push('', '## Fonts', '', ...(now.fonts.length ? now.fonts.map((f) => `- ${f.family}${f.overused ? ' (on the overused list)' : ''}`) : ['None found.']));
  lines.push('', '## Words', '', `Em dashes in what people read: ${now.emDashes}. Emoji: ${now.emoji}.`);
  lines.push('', `## Stock phrases (${now.phrases.length})`, '',
    ...(now.phrases.length ? now.phrases.map((p) => `- "${p.phrase}" · ${p.file}:${p.line}: ${p.text}`) : ['None.']));
  const radii = now.shape.radiusTop.map((r) => `${r.value} (${r.share}%)`).join(', ') || 'none found';
  const s = now.shape;
  lines.push('', '## Sameness', '', `Corner radius, most used: ${radii}.`, '',
    `Gradients: ${s.gradients}, of which ${s.purpleGradients} run purple to blue or pink. Gradient text: ${s.gradientText}. Frosted glass (backdrop blur): ${s.glass}.`);
  lines.push('', '## Icons', '', now.icons.length
    ? `Imported from stock icon sets: ${now.icons.map((i) => `${i.set} in ${i.files} file${i.files === 1 ? '' : 's'}`).join(', ')}.`
    : 'No stock icon set imports found.');
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------- command line
const HELP = `Does it look like everything else?

  originality --colours "#B4412C, rgb(232 197 71)"   judge colours against the stock palettes
  originality                                        report on the project in this folder
  originality --markdown report.md                   write the report to a file
  originality --json                                 the report as JSON
  originality --write-baseline                       save today's findings as the baseline
  originality --check                                fail (exit 1) on anything new since the baseline

  --root <dir>      the project to scan (default: this folder)
  --config <file>   settings (default: <root>/originality.config.json)
  --github          with --check, mark each new finding on its file in a pull
                    request (on by itself in GitHub Actions)
`;

/** GitHub Actions workflow commands: each new finding as an error on its file and line. */
function annotations(found, root) {
  const data = (text) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const property = (text) => data(text).replace(/:/g, '%3A').replace(/,/g, '%2C');
  // Paths from the repository root, which is where GitHub looks for them.
  const base = process.env.GITHUB_WORKSPACE || process.cwd();
  return found.flatMap(({ message, at }) => (at.length ? at : [{}]).map(({ file, line }) => {
    const where = file ? [`file=${property(relative(base, join(root, file)).split(sep).join('/'))}`, ...(line ? [`line=${line}`] : [])] : [];
    return `::error ${[...where, 'title=Originality'].join(',')}::${data(message)}`;
  }));
}

/** Splits "a, rgb(1 2 3) #fff" on commas and spaces outside brackets. */
function splitColours(text) {
  const out = [];
  let depth = 0, current = '';
  for (const ch of text) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (depth === 0 && /[\s,]/.test(ch)) {
      if (current) out.push(current);
      current = '';
    } else current += ch;
  }
  if (current) out.push(current);
  return out;
}

function main(args) {
  const valued = ['--root', '--config', '--colours', '--colors', '--markdown'];
  const flags = ['--write-baseline', '--check', '--json', '--github', '--help', '-h'];
  for (let i = 0; i < args.length; i += 1) {
    if (valued.includes(args[i])) {
      if (args[i + 1] === undefined) {
        process.stderr.write(`${args[i]} needs a value\n\n${HELP}`);
        return 2;
      }
      i += 1;
    } else if (!flags.includes(args[i])) {
      process.stderr.write(`unknown option: ${args[i]}\n\n${HELP}`);
      return 2;
    }
  }
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(HELP);
    return 0;
  }
  const root = resolve(value('--root') ?? process.cwd());
  const config = loadConfig(root, value('--config'));

  const colours = value('--colours') ?? value('--colors');
  if (colours !== undefined) {
    let unreadable = 0;
    for (const colour of splitColours(colours)) {
      const j = judgeColour(colour, config);
      if (!j) {
        unreadable += 1;
        console.log(`${colour}  not a colour this reads (hex, rgb, hsl, oklch, oklab, a CSS name)`);
        continue;
      }
      const label = colour.startsWith('#') ? j.hex : `${colour} = ${j.hex}`;
      const needs = j.verdict === 'own' ? '' : `  (own needs ${j.needs}+)`;
      console.log(`${label}  ${j.verdict.padEnd(5)}  ΔE ${String(j.distance).padStart(4)} from ${j.nearest}${needs}`);
    }
    return unreadable ? 1 : 0;
  }

  const now = scan(root, config);
  const baselinePath = resolve(root, config.baseline);
  if (args.includes('--write-baseline')) {
    writeFileSync(baselinePath, JSON.stringify(now, null, 1) + '\n');
    console.log(`Baseline written: ${relative(process.cwd(), baselinePath) || baselinePath}`);
  }
  const report = value('--markdown');
  if (report) writeFileSync(report, markdown(now, config));
  if (args.includes('--check')) {
    if (!existsSync(baselinePath)) {
      process.stderr.write(`No baseline at ${baselinePath}. Run with --write-baseline first.\n`);
      return 2;
    }
    const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
    const found = regressions(now, baseline, config);
    if (baseline.emoji === undefined || baseline.shape?.glass === undefined) {
      console.log('The baseline is from an older version: emoji, gradient text and glass start counting once it is written again.');
    }
    if (!found.length) {
      console.log('No new findings since the baseline.');
      return 0;
    }
    console.log(`New since the baseline (${found.length}):`);
    for (const { message } of found) console.log(`  ${message}`);
    if (args.includes('--github') || process.env.GITHUB_ACTIONS === 'true') for (const line of annotations(found, root)) console.log(line);
    return 1;
  }
  if (args.includes('--json')) console.log(JSON.stringify(now, null, 1));
  else if (!report && !args.includes('--write-baseline')) process.stdout.write(markdown(now, config));
  return 0;
}

const invoked = process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  }
}
