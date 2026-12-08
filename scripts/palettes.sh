#!/usr/bin/env bash
# Rebuilds the kit palettes in stockColours.json from the kits' published files,
# at the versions below. Needs curl, gh (for shadcn/ui) and node.
#
#   bash scripts/palettes.sh
#
# A big kit goes in twice: every shade under "copies", which only count when a
# colour is copied exactly, and its main colours under "sets", which near copies
# are judged against too. Every shade of every kit judged for near copies would
# cover most of the colour space. The sets typed in by hand (Bootstrap, Material,
# iOS, flat UI and the rest) and Tailwind 3 aren't touched.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cdn=https://cdn.jsdelivr.net/npm
add() { node scripts/import-palette.mjs "$@" >/dev/null; }
files() { curl -sSf "https://data.jsdelivr.com/v1/packages/npm/$1" | node -e "$2"; }

# Tailwind 4: theme.css custom properties, oklch clipped to sRGB.
curl -sSf "$cdn/tailwindcss@4.1.11/theme.css" -o "$work/tailwind.css"
add "$work/tailwind.css" "Tailwind 4" --only '^.* --color-' --rename '^.* --color-' ''

# Radix Colors: every scale, light and dark (the alpha and P3 files are left out).
first=1
for f in $(files @radix-ui/colors@3.0.0 "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).files.filter(f=>/^[a-z]+(-dark)?\.css$/.test(f.name)).map(f=>f.name).join(' ')))"); do
  curl -sSf "$cdn/@radix-ui/colors@3.0.0/$f" -o "$work/$f"
  case $f in *-dark.css) to='$1 dark' ;; *) to='$1' ;; esac
  merge=$([ $first = 1 ] || echo --merge)
  add "$work/$f" "Radix Colors" --rename '^.* --(.*)$' "$to" --copies $merge
  # Step 9 is the solid accent.
  add "$work/$f" "Radix Colors" --only -9$ --rename '^.* --(.*)$' "$to" $merge
  first=0
done

# Ant Design: the preset palettes, light and dark.
curl -sSf "$cdn/@ant-design/colors@8.0.1/es/presets.js" -o "$work/ant.js"
add "$work/ant.js" "Ant Design" --only '\[' --rename '\[(\d+)\]$' '-$1' --copies
add "$work/ant.js" "Ant Design" --only '^[a-z]+\[6\]$' --rename '\[(\d+)\]$' '-$1'

# Open Color, which Mantine's default theme is, plus Mantine's own dark scale.
curl -sSf "$cdn/open-color@1.9.1/open-color.json" -o "$work/open-color.json"
curl -sSf "$cdn/@mantine/core@9.9.0/esm/core/MantineProvider/default-colors.mjs" -o "$work/mantine.js"
add "$work/open-color.json" "Open Color and Mantine" --rename '\.' '-' --copies
add "$work/mantine.js" "Open Color and Mantine" --only '^DEFAULT_COLORS\.dark' --rename '^DEFAULT_COLORS\.' 'Mantine ' --copies --merge
# Shade 6 is Mantine's filled colour.
add "$work/open-color.json" "Open Color and Mantine" --only '\.6$' --rename '\.' '-'

# Chakra UI 2: the theme colours, without the translucent white and black scales.
curl -sSf "$cdn/@chakra-ui/theme@3.4.6/dist/esm/foundations/colors.mjs" -o "$work/chakra.js"
add "$work/chakra.js" "Chakra UI 2" --only '^colors\.(?!whiteAlpha|blackAlpha)' --rename '^colors\.(\w+)(?:\.(\d+))?$' '$1 $2' --copies
add "$work/chakra.js" "Chakra UI 2" --only '^colors\.\w+\.500$' --rename '^colors\.(\w+)\.(\d+)$' '$1 $2'

# DaisyUI 5: every built-in theme.
first=1
for t in $(files daisyui@5.8.3 "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).files.find(f=>f.name==='theme').files.filter(f=>f.type==='directory').map(f=>f.name).join(' ')))"); do
  curl -sSf "$cdn/daisyui@5.8.3/theme/$t/object.js" -o "$work/daisy-$t.js"
  if [ $first = 1 ]; then add "$work/daisy-$t.js" "DaisyUI 5" --rename '^--color-' "$t " --copies; first=0
  else add "$work/daisy-$t.js" "DaisyUI 5" --rename '^--color-' "$t " --copies --merge; fi
done
# The default light and dark themes' colours, without the backgrounds and the text on them.
add "$work/daisy-light.js" "DaisyUI 5" --only '^--color-(?!base|.*content)' --rename '^--color-' 'light '
add "$work/daisy-dark.js" "DaisyUI 5" --only '^--color-(?!base|.*content)' --rename '^--color-' 'dark ' --merge

# shadcn/ui: the Tailwind 3 themes (HSL). Its Tailwind 4 themes use Tailwind 4's own colours.
gh api "repos/shadcn-ui/ui/contents/apps/v4/registry/_legacy-base-colors.ts?ref=c666d3cf934de461faf5ebfb24717cf06ab3bbd5" --jq .content | base64 -d >"$work/shadcn.ts"
add "$work/shadcn.ts" "shadcn/ui Tailwind 3 themes" --only 'cssVars' --rename '^baseColors\.cssVars\.' ''

# The CSS named colours.
node --input-type=module -e "
import { NAMED_COLOURS } from './originality.mjs';
import { writeFileSync } from 'node:fs';
writeFileSync('$work/named.json', JSON.stringify(Object.fromEntries(NAMED_COLOURS)));"
add "$work/named.json" "CSS named colours" --copies

node -e "const d=require('./stockColours.json');for(const g of ['sets','copies'])for(const [s,c] of Object.entries(d[g]))console.log(g.padEnd(7),String(Object.keys(c).length).padStart(4),s)"
