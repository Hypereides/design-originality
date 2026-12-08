# design-originality

Checks how close an interface sits to the stock choices that templates and AI tools reach for: default palettes,
overused fonts, stock marketing phrases, em dashes and emoji, gradient text, frosted glass, purple gradients and stock
icon sets.

It does **not** detect whether something was made by AI. Someone who picks Tailwind's `blue-500` by hand gets
flagged; an AI working from a palette sampled off real photos passes. What it measures is sameness, which is what
makes a product *look* machine-made.

One file, no dependencies, Node 18 or newer.

## Quick start

Judge colours before you use them:

```
$ node originality.mjs --colours "#B4412C, #3b82f6, oklch(62.3% 0.214 259.815), tomato"
#b4412c  near   ΔE  4.7 from Material 3 baseline error #b3261e  (own needs 8+)
#3b82f6  stock  ΔE    0 from Tailwind 3 blue-500 #3b82f6  (own needs 8+)
oklch(62.3% 0.214 259.815) = #2b7fff  stock  ΔE    0 from Tailwind 4 blue-500 #2b7fff  (own needs 8+)
tomato = #ff6347  stock  ΔE    0 from CSS named colours tomato #ff6347  (own needs 8+)
```

Only colours marked `own` are clear of every stock palette. Reads hex, `rgb()`, `hsl()`, `oklch()`, `oklab()` and
the CSS colour names.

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

`--check` only fails on what is new, so an existing project can adopt it without fixing everything first. It says
where each new finding is: the file and line for theme colours and phrases, the files a count went up in. When a
change fixes findings, write the baseline again in the same change so the totals go down. Don't write a new
baseline to let a new finding through.

No settings are needed to start. The theme is found by itself (see `theme` under [Settings](#settings)), and the
report says where it found it.

## As a plugin for coding agents

This repository is also a plugin for Claude Code and Codex. With it installed, the agent checks colours before it
proposes them, avoids the overused fonts, stock phrases and template effects while it builds, and runs the report on
what it changed. Both use the same skill, `skills/originality/SKILL.md`.

Claude Code:

```
/plugin marketplace add Hypereides/design-originality
/plugin install design-originality@design-originality
```

Then it works on its own during UI work, or ask for it: `/design-originality:originality #B4412C #3b82f6` judges
colours, and with no arguments it reports on the project.

Codex:

```
codex plugin marketplace add Hypereides/design-originality
codex plugin add design-originality@design-originality
```

Then it works on its own during UI work, or ask for the originality skill by name.

`npm link` in this folder gives you an `originality` command instead of `node originality.mjs`.

## What it measures

| What | How | `--check` fails when |
|---|---|---|
| Theme colours | CIEDE2000 distance (ΔE) from the stock palettes: Tailwind 3 and 4, shadcn/ui, Radix Colors, Ant Design, Open Color and Mantine, Chakra UI 2, DaisyUI 5, Bootstrap 5, Material 2 and 3, iOS system colours, the CSS colour names, flat UI, fitness-app staples, AI product colours | a new or changed theme colour isn't `own` (or, with `"newThemeColours": "not-stock"`, is stock) |
| Colours typed outside the theme | hex, colour functions, colour names where a colour goes, bare HSL custom properties | the count goes up, or more of them are stock |
| Tailwind palette classes | `bg-slate-900`, `text-blue-500` and so on, unless the project's Tailwind theme redefines that colour | the count goes up |
| Fonts | `font-family`, `fontFamily`, `*_FONT` constants, Tailwind config, Google Fonts links, `@fontsource`, `next/font/google` | a font on the overused list is added |
| Stock phrases | 73 in what people read: words ("seamless", "unleash", "elevate your", "a testament to") and the shapes machine-written copy falls into ("It's not just a planner, it's a coach", "Where style meets substance", "Ready to get started?", "Join thousands of") | a phrase is added |
| Em dashes and emoji | counts in what people read | either count goes up |
| Gradients | CSS gradients, `LinearGradient`, Tailwind gradient classes; how many run purple to blue or pink | the count goes up |
| Gradient text | `bg-clip-text`, `background-clip: text` | the count goes up |
| Frosted glass | `backdrop-blur`, `backdrop-filter: blur()`, `BlurView` | the count goes up |
| Corner radius | the five most used values and their share | reported only |
| Icons | imports from stock icon sets (Lucide, Heroicons, Material, Font Awesome, Phosphor...) | reported only |

"What people read" is string literals and JSX text in scripts, text and `alt`/`title`/`placeholder`/`aria-label`/`content`
attributes in HTML, and Markdown when you turn it on. Comments, imports, code blocks, test files, stories and minified
files are skipped, and so are folders of tests and tooling scripts (see `exclude`).

A colour name counts only where a colour goes: a colour property in CSS (also inline styles and CSS-in-JS), a colour
key in a style object (`color: 'tomato'`), a colour attribute (`fill="red"`), or a custom property whose whole value
is a name. "Bare HSL" is how shadcn/ui and other Tailwind 3 themes keep colours: `--primary: 222.2 47.4% 11.2%;`.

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

### Main colours and copies

The big kits have hundreds of shades each: Radix 700, DaisyUI 500, Ant Design 260. Judged for near copies, every
shade of every kit would cover most of the colour space. Tried that way (2,400 stock colours in all), 61% of random
colours came out `stock` and 2% `own`, which says nothing. So `stockColours.json` keeps them in two groups:

- **sets**: the common palettes, plus each big kit's main colours (Radix step 9, Ant Design 6, Open Color 6,
  Chakra 500, DaisyUI's default themes). Colours are judged for copies and near copies against these.
- **copies**: every shade of the big kits, and the CSS colour names. These count only when a colour is copied
  exactly (ΔE under 1).

With that, random colours come out 31% stock, 54% near copies and 15% own.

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
  "phrases": ["\\bbest[- ]in[- ]class\\b"],
  "fonts": ["Fira Sans"]
}
```

| Key | What it does | Default |
|---|---|---|
| `theme` | Files or folders that define the theme. Each colour in them is judged on its own and named by where it sits: `palette.accent`, `palette.chart[2]`, `:root --brand`, or the key path in a JSON or design-token file. Colours anywhere else count as typed in. | found: CSS custom properties in every style file, Tailwind configs, scripts and JSON named like a theme (`theme`, `colors`, `palette`, `tokens.json`...), and the index file of a folder named like one (`src/theme/index.ts`) |
| `kept` | Theme colours you keep on purpose even though they're near a stock one, by token name. Kept by hex: change the colour and it is judged again. | none |
| `newThemeColours` | What a new or changed theme colour must be for `--check` to pass: `"own"`, or `"not-stock"` (only not a copy). On hand-designed projects most colours sit ΔE 3 to 8 from some stock colour, so `"own"` fails nearly every new one there. | `"own"` |
| `include` | What to scan, relative to the root. | `["."]` |
| `exclude` | Folder names skipped anywhere. Hidden folders are always skipped. | `node_modules`, `vendor`, `dist`, `build`, `out`, `coverage`, `storybook-static`, `android`, `ios`, `__tests__`, `__mocks__`, `__fixtures__`, `test`, `tests`, `e2e`, `cypress`, `playwright`, `fixtures`, `scripts` |
| `extensions` | File types to scan. This replaces the list, so name them all. | scripts (js, ts, jsx, tsx, vue, svelte, astro...), html, css, scss, sass, less |
| `baseline` | Where the baseline is saved. | `originality-baseline.json` |
| `phrases` | More stock phrases, as regular expressions (case-insensitive). | none |
| `fonts` | More fonts for the overused list. | none |
| `stockColours` | More stock sets: `{ "Our old brand": { "green": "#2e7d32" } }`. | none |
| `ignoreStockSets` | Stock sets to leave out, by name, like `"Fitness-app staples"`. | none |
| `tailwindClasses` | Count Tailwind palette classes. Classes whose colour the project redefines aren't counted anyway: an `@theme` block (`--color-blue-500`, `--color-blue-*: initial`, `--color-*: initial`), or `theme.colors` / `theme.extend.colors` in a Tailwind 3 config. | `true` |
| `thresholds` | `stock`, `own`, `copy`, `whiteLightness`, `ownWhite`, `blackLightness`, `blackChroma`, `ownBlack`. | 3, 8, 1, 88, 4, 30, 10, 6 |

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

In GitHub Actions each new finding is also printed as a workflow error, so the pull request marks it on its file
(and line, when known). `--github` does the same anywhere else. A baseline written by an older version doesn't hold the
newer measures; they start counting once the baseline is written again, and `--check` says so.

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

## How well it tells them apart

[CALIBRATION.md](CALIBRATION.md) has the results on eleven public projects: eight built from AI tools and templates,
three designed by hand. In short, no single number separates them; the theme colours of every project lean stock,
because greys and whites can hardly be anyone's own. What separates them is the set together: exact copies of
stock colours, default Tailwind classes, stock phrases, gradient text and emoji in the copy.

## Adding a palette

To add a kit's colours from its own files:

```
node scripts/import-palette.mjs path/to/theme.css "Kit name" --only '^.* --color-' --rename '^.* --color-' ''
```

The file is read the way a theme file is: CSS custom properties, a script's objects and lists, or JSON. `--only`
keeps the names that match, `--rename` rewrites them, `--merge` adds to a set instead of replacing it, and `--copies`
puts the set with the copies (see [Main colours and copies](#main-colours-and-copies)). `scripts/palettes.sh`
rebuilds every kit palette this way, at the versions it names.

## Limits

- It reads code with patterns, not a parser. Unusual layouts can hide a colour or a font, or now and then catch
  something that isn't one.
- `var()` isn't followed, and colours kept as three bare RGB numbers (`--brand: 59 130 246`) aren't read: they look
  like any other three numbers.
- Wide-gamut colours (oklch past sRGB) are clipped to sRGB before they're compared.
- The phrases are English only.
- It checks values, not layout: the usual template page (a big headline over three cards) passes.
- Stock colours marked "(approx.)" in `stockColours.json` are approximations of colours that aren't published.

## Files

| File | |
|---|---|
| `originality.mjs` | the tool, also usable as a module (`judgeColour`, `deltaE`, `scan`, `regressions`...) |
| `stockColours.json` | the stock palettes and where they come from |
| `scripts/import-palette.mjs` | adds a palette from a kit's files |
| `scripts/palettes.sh` | rebuilds the kit palettes from their published packages |
| `CALIBRATION.md` | what it finds on eleven public projects |
| `CREDITS.md` | where each stock palette comes from, and its licence |
| `skills/originality/` | the skill the agent plugins share |
| `.claude-plugin/`, `.codex-plugin/`, `.agents/plugins/` | the plugin manifests and marketplaces for Claude Code and Codex |
| `test/` | `npm test`: the CIEDE2000 reference pairs (Sharma, Wu and Dalal 2005), colour parsing, and two sample projects |

## Licence

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Panagiotis Polymeros. The stock palettes come from other kits under
their own licences, all MIT except Google's Material code (Apache 2.0); [CREDITS.md](CREDITS.md) lists them.
