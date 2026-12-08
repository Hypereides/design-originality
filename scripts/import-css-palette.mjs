#!/usr/bin/env node
/**
 * Adds a palette to stockColours.json from the colour variables in a CSS file,
 * so a kit's defaults can be judged against without typing them in.
 *
 *   node scripts/import-css-palette.mjs <file.css> "<set name>" [--prefix --color-]
 *
 * Every `<prefix><name>: <colour>;` becomes "<name>": "#hex". Wide-gamut colours
 * (oklch past sRGB) are clipped to sRGB. A set with the same name is replaced.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toHex } from '../originality.mjs';

const [file, set, ...rest] = process.argv.slice(2);
if (!file || !set) {
  console.error('usage: node scripts/import-css-palette.mjs <file.css> "<set name>" [--prefix --color-]');
  process.exit(2);
}
const prefix = rest.includes('--prefix') ? rest[rest.indexOf('--prefix') + 1] : '--color-';
const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const colours = {};
for (const [, name, value] of readFileSync(file, 'utf8').matchAll(new RegExp(`${escaped}([\\w-]+)\\s*:\\s*([^;]+);`, 'g'))) {
  const hex = toHex(value);
  if (hex) colours[name] = hex;
}
if (!Object.keys(colours).length) {
  console.error(`no ${prefix}* colours found in ${file}`);
  process.exit(1);
}

const path = join(dirname(fileURLToPath(import.meta.url)), '..', 'stockColours.json');
const data = JSON.parse(readFileSync(path, 'utf8'));
data.sets[set] = colours;
writeFileSync(path, JSON.stringify(data, null, 1) + '\n');
console.log(`${set}: ${Object.keys(colours).length} colours written to stockColours.json`);
