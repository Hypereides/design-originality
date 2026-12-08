---
name: originality
description: Keep an interface from looking like every template and AI-made app. Use when choosing colours, fonts or copy for a UI, when building or restyling screens, pages or components, when reviewing a frontend for a stock or generic look, or when asked to judge colours. Runs the design-originality check, which measures how close colours sit to stock palettes (CIEDE2000) and finds overused fonts, stock phrases, em dashes, emoji, gradient text, frosted glass and default Tailwind classes.
argument-hint: "[colours to judge, or a folder to report on]"
---

# Design originality

The check is `originality.mjs` at the root of this plugin: two folders up from this file (`../../originality.mjs`
from the folder this SKILL.md is in). It needs Node 18 or newer and nothing else. Below, `CHECK` stands for
`node <that path>`.

It measures sameness, not authorship: a colour copied from Tailwind is flagged whoever picked it. Never describe it as
detecting AI-made work.

## When invoked with arguments

- Colours (`#B4412C`, `rgb(...)`, `oklch(...)`, a CSS name): run `CHECK --colours "<them>"` and explain each verdict.
- A folder, or nothing: run `CHECK --root <folder, default the project root>` and summarise the report (see below).

## While designing

**Colours.** Before proposing any colour for a theme, accent, chart or state, run `CHECK --colours` on the candidates
and only propose ones marked `own`. A `near` colour is a slightly changed stock one: move it until it is `own`, and
show the verdict next to each colour you propose. Near-whites and neutral near-blacks have their own lower bar,
which the output shows. If a stock colour is required (an existing brand colour, a platform colour), say so rather
than presenting it as a choice. Put colours in the theme, not typed into components.

**Fonts.** Avoid the overused families (Inter, Roboto, Poppins, Montserrat, Open Sans, Lato, Nunito, Manrope, Plus
Jakarta Sans, DM Sans, Space Grotesk, Outfit, Geist, Urbanist, Sora, Raleway, Work Sans, Rubik, Figtree, Lexend,
Satoshi, Instrument Sans and the like) unless the project already uses one. The platform's system font is fine.

**Copy.** Write plainly and specifically. Leave out:
- marketing filler ("seamless", "unleash", "elevate your", "effortless", "empower", "cutting-edge", "next level",
  "your journey", "world-class", "stunning");
- the shapes machine-written copy falls into: "It's not just X, it's Y", "Where X meets Y", "Whether you're...",
  "Ready to get started?", "Join thousands of...", "Trusted by...";
- em dashes and decorative emoji.

**Look.** Don't reach for gradient-filled headlines, frosted glass (backdrop blur), purple-to-blue or purple-to-pink
gradients, or default Tailwind palette classes (`bg-slate-900`, `text-blue-500`) unless the design asks for them. One
corner radius everywhere and stock icon sets are worth questioning too.

## After building or changing a UI

1. Run `CHECK --root <project>` and read the report.
2. Fix what it flags in the code you changed: stock or near theme colours, typed-in colours, stock phrases, em
   dashes, emoji, gradient text, glass. Leave findings in code you didn't touch, but mention them.
3. If the project has a baseline (`originality-baseline.json`, or the `baseline` setting in
   `originality.config.json`), run `CHECK --root <project> --check` and fix every new finding. Write the baseline
   again (`--write-baseline`) only when a change removed findings, so the totals go down; never to let a new one
   through.

## Reading the report

- **Theme colours**: each colour's nearest stock colour and ΔE. Under ΔE 3 is `stock` (it is that colour), under 8 a
  `near` copy, 8 or more `own`. The summary gives the shares with and without greys, whites and blacks; the second
  says more, since greys can hardly be anyone's own.
- **Colours typed outside the theme**, **default Tailwind classes**, **fonts**, **words** (em dashes, emoji),
  **stock phrases** with file and line, **sameness** (radius, gradients, gradient text, glass) and **icons**.

When summarising, lead with what to change and where, file and line first. Say which findings are matters of taste
(one radius everywhere, a stock icon set) and which are copies (a stock colour, a stock phrase).

## Settings

Projects can keep an `originality.config.json` at the root: `theme` (theme files; found automatically when left
out), `kept` (stock colours kept on purpose, by token name), `newThemeColours` (`"own"` or `"not-stock"`),
`include`, `exclude`, `extensions` (add `md` when copy lives in Markdown), `phrases`, `fonts`. The README next to
`originality.mjs` has the full list.
