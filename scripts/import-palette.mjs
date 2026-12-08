#!/usr/bin/env node
/**
 * Adds a palette to stockColours.json from a kit's own files, so its defaults can
 * be judged against without typing them in.
 *
 *   node scripts/import-palette.mjs <file> "<set name>" [options]
 *
 * The file is read the way a theme file is: CSS custom properties, a script's
 * objects and lists, or JSON. Each colour is named by where it sits, then:
 *
 *   --only <regex>          keep the colours whose name matches
 *   --rename <regex> <to>   rewrite names (a JavaScript replace, $1 for groups)
 *   --merge                 add to the set instead of replacing it
 *   --copies                a set that only counts when a colour is copied
 *                           exactly (the big kits, whose every shade would
 *                           otherwise cover the colour space)
 *
 * A colour already in the set under another name is left out. Wide-gamut colours
 * (oklch past sRGB) are clipped to sRGB, and colours this can't read (display-p3)
 * are skipped.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTokens, toHex } from '../originality.mjs';

const [file, set, ...rest] = process.argv.slice(2);
if (!file || !set) {
  console.error('usage: node scripts/import-palette.mjs <file> "<set name>" [--only <regex>] [--rename <regex> <to>] [--merge] [--copies]');
  process.exit(2);
}
const option = (flag, n = 1) => (rest.includes(flag) ? rest.slice(rest.indexOf(flag) + 1, rest.indexOf(flag) + 1 + n) : null);
const only = option('--only') && new RegExp(option('--only')[0]);
const rename = option('--rename', 2);

const path = join(dirname(fileURLToPath(import.meta.url)), '..', 'stockColours.json');
const data = JSON.parse(readFileSync(path, 'utf8'));
const group = rest.includes('--copies') ? 'copies' : 'sets';
data[group] ??= {};
const colours = rest.includes('--merge') ? { ...data[group][set] } : {};
const seen = new Set(Object.values(colours));
let added = 0;
for (const { name, value } of readTokens(file)) {
  const hex = toHex(value);
  if (!hex || (only && !only.test(name)) || seen.has(hex)) continue;
  colours[(rename ? name.replace(new RegExp(rename[0]), rename[1]) : name).trim()] = hex;
  seen.add(hex);
  added += 1;
}
if (!added && !rest.includes('--merge')) {
  console.error(`no colours found in ${file}`);
  process.exit(1);
}
data[group][set] = colours;
writeFileSync(path, JSON.stringify(data, null, 1) + '\n');
console.log(`${set}: ${added} colours added from ${file} (${Object.keys(colours).length} in the set)`);
