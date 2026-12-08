# Calibration

What the check finds on eleven public projects: eight built with AI tools or from templates, three designed by hand.
Run on 8 December 2026 with no settings, so the theme was found automatically. It's a small sample picked by hand,
not a benchmark. It shows what the numbers look like and where they overlap.

## Results

| Project | Kind | Theme colours | Stock | Stock without greys | Default Tailwind classes | Gradients (purple) | Gradient text | Glass | Emoji | Em dashes | Stock phrases |
|---|---|---|---|---|---|---|---|---|---|---|---|
| vercel/ai-chatbot | Vercel template (shadcn/ui) | 34 | 94% | 91% | 50 | 9 (0) | 1 | 14 | 0 | 0 | 0 |
| shadcn-ui/taxonomy | shadcn/ui example app | 15 | 93% | 88% | 17 | 1 (0) | 0 | 3 | 0 | 0 | 0 |
| gsm-fullweb/careconnect | Lovable, Portuguese copy | 27 | 81% | 62% | 2311 | 66 (4) | 0 | 18 | 18 | 21 | 0 |
| sirmakau/my-financial-compass | Lovable | 38 | 92% | 92% | 36 | 6 (0) | 0 | 4 | 0 | 24 | 0 |
| eryngordon/quiz-lead-magnet-maker | Lovable | 21 | 95% | 89% | 21 | 0 (0) | 0 | 0 | 0 | 0 | 20 |
| thefixer3x/sync-plan-flow | Lovable | 43 | 77% | 52% | 301 | 45 (7) | 6 | 20 | 14 | 19 | 3 |
| saisrinivas77/Smart-Study-Planner | Lovable | 49 | 69% | 50% | 17 | 8 (2) | 1 | 5 | 3 | 0 | 4 |
| Lman177/ivory-scroll-studio | Lovable | 32 | 81% | 64% | 45 | 3 (0) | 0 | 3 | 0 | 0 | 3 |
| excalidraw/excalidraw | by hand, on Open Color | 173 | 73% | 64% | 0 | 10 (0) | 0 | 0 | 1 | 6 | 0 |
| mastodon/mastodon | by hand | 95 | 60% | 52% | 0 | 21 (0) | 0 | 19 | 0 | 0 | 0 |
| sveltejs/svelte.dev | by hand | 53 | 64% | 40% | 0 | 36 (0) | 2 | 8 | 1 | 2 | 3 |

"Theme colours" counts different colours. "Stock" is the share of them under ΔE 3 from a main stock colour or copied
from any shade. Commits: ai-chatbot a8989b5, taxonomy 298a885, careconnect e515b3d, my-financial-compass bf511f3,
quiz-lead-magnet-maker ee2cdcf, sync-plan-flow 9bbf2bf, Smart-Study-Planner b409a88e, ivory-scroll-studio 7fd2726,
excalidraw f50332d, mastodon c89a650, svelte.dev 022402f.

## What it says

- **No single number separates them.** Template projects have 69% to 95% of their theme colours stock, and the
  hand-designed ones 60% to 73%. Greys and whites match stock ones whoever picks them. Leaving them out helps
  (templates 50% to 92%, by hand 40% to 64%), but the ranges still overlap.
- **Excalidraw scores like a template on colour, and it should.** Its palette is Open Color, a stock palette, used on
  purpose. "Stock" means "the same as a default", not "made by AI".
- **The copies are exact.** In five of the eight template projects the median theme colour is the stock colour itself
  (ΔE under 0.5). In the hand-designed ones the median is ΔE 1.7 to 2.3, and in the other three templates 1 to 1.8.
- **What separates them is the set together.** Every template project uses default Tailwind colour classes (17 to
  2,311); none of the hand-designed ones do. Four of the five Lovable projects with English copy have stock
  phrases, and the most emoji, gradient text and purple gradients are in Lovable projects.
- **Glass and em dashes aren't signs on their own.** Mastodon has 19 frosted-glass surfaces and Excalidraw 6 em dashes.
- **svelte.dev's three phrases are fair finds in the wrong place.** Two are "blazing fast" in a tutorial that teaches
  with that string, and one is a package's own description quoted in its package list.
- **The phrases are English only.** careconnect's copy is Portuguese, so it has none.
- **The two shadcn/ui examples have no stock phrases.** Their copy was written by developers; their colours are
  shadcn/ui's defaults untouched.

So the check is better at pointing at choices than at giving a score: which colours are copies, which classes are
defaults, which lines of copy are stock. The ratchet (`--check`) uses it that way.

## What the runs changed

The first run on these projects found gaps that are fixed now:

- **No theme was read on any of the eight template projects.** shadcn/ui and Lovable keep colours as bare HSL
  (`--primary: 222.2 47.4% 11.2%`), which wasn't read, and without settings no theme was looked for. Both are read now.
- **Every shade of every kit covered the colour space.** With all 2,400 stock colours judged for near copies, 61% of
  random colours came out stock and 2% own. The big kits' shades now count only as exact copies (see
  [Main colours and copies](README.md#main-colours-and-copies)): 31% stock, 15% own.
- **Excalidraw's emoji were all console output** from its `scripts/` folder. Scripts and test folders are skipped now.
- **An auth file named `tokens.ts` was taken for design tokens.** `tokens` now only counts as a JSON file, or as
  `design-tokens`.
- **On a hand-designed project, requiring ΔE 8 fails nearly every new colour.** `"newThemeColours": "not-stock"`
  fails only copies.
- **Orizo's theme in `src/theme/index.ts` wasn't found.** Index files of folders named like a theme are now.

## Running it again

Clone each project at the commit above into its own folder (a shallow clone is enough), then run
`node originality.mjs --root <folder> --json` and read `tokens`, `colours`, `shape`, `emoji`, `emDashes` and
`phrases` from the output.
