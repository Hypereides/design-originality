# design-originality

Checks how close an interface sits to the stock choices that templates and AI tools reach for: default palettes,
overused fonts, stock marketing phrases, em dashes, gradients and stock icon sets.

It does **not** detect whether something was made by AI. Someone who picks Tailwind's `blue-500` by hand gets
flagged; an AI working from a palette sampled off real photos passes. What it measures is sameness, which is what
makes a product *look* machine-made.

One file, no dependencies, Node 18 or newer.

## Quick start

Judge colours before you use them:

```
$ node originality.mjs --colours "#B4412C, #3b82f6, oklch(62.3% 0.214 259.815)"
#b4412c  near   ΔE  4.7 from Material 3 baseline error #b3261e  (own needs 8+)
#3b82f6  stock  ΔE    0 from Tailwind 3 blue-500 #3b82f6  (own needs 8+)
oklch(62.3% 0.214 259.815) = #2b7fff  stock  ΔE    0 from Tailwind 4 blue-500 #2b7fff  (own needs 8+)
```

Only colours marked `own` are clear of every stock palette. Reads hex, `rgb()`, `hsl()`, `oklch()` and `oklab()`.

Report on a project:

```
node originality.mjs --root ../my-app                 # Markdown report to the terminal
node originality.mjs --root ../my-app --markdown report.md
node originality.mjs --root ../my-app --json
```

Keep it from getting worse (the ratchet):

```
node originality.mjs --root ../my-app --write-baseline   # accept today's findings
node originality.mjs --root ../my-app --check            # exit 1 if a change adds a new one
```

`--check` only fails on what is new, so an existing project can adopt it without fixing everything first. When a
change fixes findings, write the baseline again in the same change so the totals go down. Don't write a new
baseline to let a new finding through.

`npm link` in this folder gives you an `originality` command instead of `node originality.mjs`.

## What it measures

| What | How | `--check` fails when |
|---|---|---|
| Theme colours | CIEDE2000 distance (ΔE) from 546 stock colours: Tailwind 3 and 4, Bootstrap 5, Material 2 and 3, iOS system colours, flat UI, fitness-app staples, AI product colours | a new or changed theme colour isn't `own` |
| Colours typed outside the theme | hex and colour functions in code, outside the theme files | the count goes up, or more of them are stock |
| Tailwind palette classes | `bg-slate-900`, `text-blue-500` and so on | the count goes up |
| Fonts | `font-family`, `fontFamily`, `*_FONT` constants, Tailwind config, Google Fonts links, `@fontsource`, `next/font/google` | a font on the overused list is added |
| Stock phrases | 43 phrases in what people read ("seamless", "unleash", "elevate your", "whether you're", "a testament to"...) | a phrase is added |
| Em dashes | count in what people read | the count goes up |
| Gradients | CSS gradients, `LinearGradient`, Tailwind gradient classes | the count goes up |
| Corner radius | the five most used values and their share | reported only |
| Icons | imports from stock icon sets (Lucide, Heroicons, Material, Font Awesome, Phosphor...) | reported only |

"What people read" is string literals and JSX text in scripts, text and `alt`/`title`/`placeholder`/`aria-label`/`content`
attributes in HTML, and Markdown when you turn it on. Comments, imports, code blocks, test files, stories and minified
files are skipped.

## How colours are judged

ΔE is CIEDE2000, the standard measure of how different two colours look. About 2 is barely visible.

- under **ΔE 3** from any stock colour: `stock` (it is that colour)
- under **ΔE 8**: `near` (a near copy)
- **8 or more**: `own`

Two exceptions, because these colours can't be owned:

- **Near-whites** (L\* 88 or lighter) need ΔE 4. Every colour that light is within ΔE 6 of a stock white, so none
  can be 8 away. For a white the bar is "not a stock white".
- **Neutral near-blacks** (L\* 30 or darker, chroma 10 or less) need ΔE 6. Every neutral dark is within ΔE 5 of a
  stock dark, and past ΔE 6 the tint needed starts to show.

Typed-in pure black, pure white and translucent colours (shadows, scrims) are counted but not judged.

All thresholds can be changed in the settings.

## Settings

Put `originality.config.json` in the project root (or pass `--config`). Everything is optional.
`originality.config.example.json` has a full example.

```json
{
  "theme": ["src/theme/palette.ts", "src/styles/tokens.css"],
  "kept": {
    "palette.text": { "hex": "#111827", "why": "picked on purpose after comparing three greys" }
  },
  "include": ["src", "app"],
  "extensions": ["ts", "tsx", "css", "html", "md"],
  "phrases": ["\\bworld[- ]class\\b"],
  "fonts": ["Fira Sans"]
}
```

| Key | What it does | Default |
|---|---|---|
| `theme` | Files or folders that define the theme. Each colour in them is judged on its own and named by where it sits: `palette.accent`, `palette.chart[2]`, `:root --brand`, or the key path in a JSON or design-token file. Colours anywhere else count as typed in. | none |
| `kept` | Theme colours you keep on purpose even though they're near a stock one, by token name. Kept by hex: change the colour and it is judged again. | none |
| `include` | What to scan, relative to the root. | `["."]` |
| `exclude` | Folder names skipped anywhere. Hidden folders are always skipped. | `node_modules`, `vendor`, `dist`, `build`, `out`, `coverage`, `android`, `ios`, `__tests__`, `__mocks__` |
| `extensions` | File types to scan. This replaces the list, so name them all. | scripts (js, ts, jsx, tsx, vue, svelte, astro...), html, css, scss, sass, less |
| `baseline` | Where the baseline is saved. | `originality-baseline.json` |
| `phrases` | More stock phrases, as regular expressions (case-insensitive). | none |
| `fonts` | More fonts for the overused list. | none |
| `stockColours` | More stock sets: `{ "Our old brand": { "green": "#2e7d32" } }`. | none |
| `ignoreStockSets` | Stock sets to leave out, by name, like `"Fitness-app staples"`. | none |
| `tailwindClasses` | Count Tailwind palette classes. Turn off if your Tailwind config replaces the default colours. | `true` |
| `thresholds` | `stock`, `own`, `whiteLightness`, `ownWhite`, `blackLightness`, `blackChroma`, `ownBlack`. | 3, 8, 88, 4, 30, 10, 6 |

Markdown isn't scanned by default: in most projects it's notes for developers, not what people read. Add `md` and
`mdx` to `extensions` when your copy lives in Markdown, such as a blog or a docs site.

## In CI

Copy this folder into the project (for example `tools/design-originality/`), write the baseline once, commit it, then:

```yaml
- uses: actions/setup-node@v4
  with:
    node-version: 20
- run: node tools/design-originality/originality.mjs --check
```

Exit codes: `0` nothing new, `1` new findings (or an unreadable colour with `--colours`), `2` a usage problem
such as a missing baseline.

## Numbers aren't enough

The check catches stock values, not stock feel. Two habits that go with it:

1. **Take the core identity from outside the tools.** The mark, two or three colours, the typeface and the icon style
   come from a designer or from real references (photos of places and objects you choose, colours sampled from them).
   AI tools are fine for applying that system everywhere.
2. **Five-second test.** Before a new look ships, show five to ten people who don't know the product four screens for
   five seconds each, unlabelled, mixed with screens from two other products. Ask what it reminds them of, whether any
   of it looks AI-made, and which one they'd remember. Write the answers down. A look that two or more people call
   "AI-made" or "like X" goes back.

## Adding a palette

To add a kit's colours from its CSS:

```
node scripts/import-css-palette.mjs path/to/theme.css "Kit name" --prefix --color-
```

Every `--color-<name>: <colour>;` becomes a stock colour. That is how the Tailwind 4 set was made, from
`tailwindcss@4.1.11/theme.css`.

## Limits

- It reads code with patterns, not a parser. Unusual layouts can hide a colour or a font, or now and then catch
  something that isn't one.
- Named colours (`red`, `rebeccapurple`) and `var()` aren't read.
- Wide-gamut colours (oklch past sRGB) are clipped to sRGB before they're compared.
- Tailwind classes are counted as stock on the assumption that the default palette is in use.
- Stock colours marked "(approx.)" in `stockColours.json` are approximations of colours that aren't published.

## Files

| File | |
|---|---|
| `originality.mjs` | the tool, also usable as a module (`judgeColour`, `deltaE`, `scan`, `regressions`...) |
| `stockColours.json` | the stock palettes and where they come from |
| `scripts/import-css-palette.mjs` | adds a palette from a CSS file |
| `test/` | `npm test`: the CIEDE2000 reference pairs (Sharma, Wu and Dalal 2005), colour parsing, and a sample project |
