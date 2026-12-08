import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, appendFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deltaE2000, parseColour, toHex, toLab, judgeColour, ownDistance, loadConfig, scan, regressions, markdown } from '../originality.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'originality.mjs');
const FIXTURE = join(HERE, 'fixtures', 'app');
const TEMPLATE = join(HERE, 'fixtures', 'template');
// Outside GitHub Actions, whatever runs the tests.
const env = { ...process.env, GITHUB_ACTIONS: '' };
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env });
const messages = (found) => found.map((f) => f.message);

/** A copy of the sample project to change without touching the original. */
function copyFixture(t, fixture = FIXTURE) {
  const dir = mkdtempSync(join(tmpdir(), 'originality-'));
  cpSync(fixture, dir, { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('CIEDE2000 matches the published test pairs (Sharma, Wu and Dalal 2005)', () => {
  const pairs = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
  ];
  for (const [a, b, expected] of pairs) assert.ok(Math.abs(deltaE2000(a, b) - expected) < 1e-4, `${a} / ${b}: ${deltaE2000(a, b)}`);
});

test('reads the CSS colour forms and nothing else', () => {
  assert.equal(toHex('#ABC'), '#aabbcc');
  assert.equal(toHex('#3b82f680'), '#3b82f6');
  assert.equal(toHex('rgb(59, 130, 246)'), '#3b82f6');
  assert.equal(toHex('rgb(59 130 246 / 50%)'), '#3b82f6');
  assert.equal(toHex('hsl(0 100% 50%)'), '#ff0000');
  assert.equal(toHex('hsl(0.5turn, 100%, 50%)'), '#00ffff');
  assert.equal(toHex('oklab(0.62796 0.22486 0.12585)'), '#ff0000');
  assert.equal(toHex('oklch(100% 0 0)'), '#ffffff');
  // Tailwind 4 publishes these hex values beside its oklch ones.
  assert.equal(toHex('oklch(62.3% 0.214 259.815)'), '#2b7fff');
  assert.equal(toHex('oklch(63.7% 0.237 25.331)'), '#fb2c36');
  assert.equal(parseColour('#0008').alpha, 0x88 / 255);
  assert.equal(parseColour('rgba(0, 0, 0, 0.2)').alpha, 0.2);
  assert.equal(toHex('RebeccaPurple'), '#663399');
  for (const not of ['bleu', 'transparent', 'currentColor', 'var(--x)', '#12345', 'rgb(1 2)', 'rgb(a b c)']) assert.equal(toHex(not), null, not);
});

test('Lab of white and black', () => {
  const [L, a, b] = toLab('#ffffff');
  assert.ok(Math.abs(L - 100) < 0.01 && Math.abs(a) < 0.01 && Math.abs(b) < 0.01);
  assert.ok(Math.abs(toLab('#000000')[0]) < 0.01);
});

test('judges stock, near and own colours', () => {
  const blue = judgeColour('#3b82f6');
  assert.equal(blue.verdict, 'stock');
  assert.equal(blue.distance, 0);
  assert.match(blue.nearest, /^Tailwind 3 blue-500/);
  assert.equal(judgeColour('rgb(180 65 44)').verdict, 'near');
  assert.equal(judgeColour('#8a5a3c').verdict, 'own');
  assert.equal(judgeColour('bleu'), null);
});

test("a big kit's every shade counts only when copied", () => {
  // Radix bronze-8: one of its 700 shades, not a main colour.
  const copy = judgeColour('#c2a499');
  assert.equal(copy.verdict, 'stock');
  assert.match(copy.nearest, /^Radix Colors bronze-8 /);
  // ΔE 1.7 from it, far from every main colour: its own.
  assert.equal(judgeColour('#c9a99d').verdict, 'own');
  assert.match(judgeColour('tomato').nearest, /^CSS named colours tomato/);
  // Main colours still catch near copies: Radix blue-9 is #0090ff.
  assert.equal(judgeColour('#0a8cf5').verdict, 'stock');
});

test('whites and neutral darks have their own bar', () => {
  assert.equal(ownDistance('#ffffff'), 4);
  assert.equal(ownDistance('#0c130f'), 6);
  assert.equal(ownDistance('#b4412c'), 8);
  // A dark with a strong tint is judged like any colour.
  assert.equal(ownDistance('#1a0a3a'), 8);
});

test('scans the sample project', () => {
  const now = scan(FIXTURE, loadConfig(FIXTURE));
  const tokens = Object.fromEntries(Object.entries(now.tokens).map(([name, t]) => [name, t.verdict]));
  assert.deepEqual(Object.keys(tokens), [
    'palette.background', 'palette.accent', 'palette.ink', 'palette.warn', 'palette.chart[1]', 'palette.chart[2]',
    ':root --page', ':root --brand', ':root --mark', ':root --muted', '@media (prefers-color-scheme: dark) :root --page',
  ]);
  assert.equal(now.tokens[':root --mark'].hex, '#663399');
  assert.equal(now.tokens[':root --muted'].hex, toHex('hsl(30 12% 40%)'));
  assert.equal(tokens['palette.accent'], 'stock');
  assert.equal(now.tokens['palette.warn'].hex, '#d65a31');
  assert.match(now.tokens[':root --brand'].nearest, /^Tailwind 4 blue-500/);
  // Where each one is, for --check to point at.
  assert.deepEqual([now.tokens['palette.chart[2]'], now.tokens[':root --brand'], now.tokens['@media (prefers-color-scheme: dark) :root --page']]
    .map((t) => `${t.file}:${t.line}`), ['src/theme.ts:7', 'src/tokens.css:4', 'src/tokens.css:9']);

  // #ef4444 in Home.tsx; in site.css #000, #fff, a translucent shadow, tomato,
  // black and white by name and a bare HSL custom property. The theme files, the
  // test file and the vendor folder don't count, and black, white and translucent
  // colours are counted but not judged: everyone's. Stock: #ef4444, tomato and the HSL one.
  assert.equal(now.colours.literals, 8);
  assert.equal(now.colours.files, 2);
  assert.equal(now.colours.stockLiterals, 3);
  assert.equal(now.colours.tailwindClasses, 1);

  // Fraunces twice (site.css and the NUMBER_FONT constant); Poppins from the Tailwind config.
  assert.deepEqual(now.fonts.map((f) => [f.family, f.overused, f.files]), [
    ['Fraunces', false, 2], ['Inter', true, 1], ['Poppins', true, 1], ['Space Grotesk', true, 1],
  ]);
  assert.deepEqual(now.phrases.map((p) => `${p.file}:${p.line} ${p.phrase}`), [
    'docs/notes.md:3 say goodbye to', 'index.html:5 seamless', 'src/Home.tsx:8 unleash',
  ]);
  assert.equal(now.emDashes, 1);
  assert.equal(now.shape.gradients, 2);
  assert.deepEqual(now.shape.radiusTop.map((r) => r.value).sort(), ['12', '14px', 'rounded-xl']);
  assert.deepEqual(now.icons, [{ set: 'Lucide', files: 1 }]);
  assert.match(markdown(now, loadConfig(FIXTURE)), /palette\.ink \| `#111827` .* stock \(kept on purpose\)/);
});

test('finds the theme of a project with no settings', () => {
  const now = scan(TEMPLATE, loadConfig(TEMPLATE));
  assert.equal(now.theme.auto, true);
  assert.deepEqual(now.theme.files, ['src/lib/colors.ts', 'src/theme/index.ts', 'tailwind.config.ts', 'src/index.css']);
  assert.deepEqual(Object.entries(now.tokens).map(([name, t]) => `${name} ${t.verdict}`), [
    'chart.sales own', 'chart.visits own', `theme.surface ${judgeColour('#f4efe6').verdict}`,
    'theme.extend.colors.brand.500 stock', 'theme.extend.colors.brand.600 stock', 'theme.extend.colors.blue.500 own',
    '@layer base :root --background stock', '@layer base :root --foreground stock', '@layer base :root --primary stock',
    '@layer base .dark --background stock', '@layer base .dark --primary stock',
  ]);
  assert.equal(now.tokens['@layer base :root --primary'].hex, toHex('hsl(262.1 83.3% 57.8%)'));
  // What's left in the style file (a badge and two gradients), and a file named tokens that isn't a theme.
  assert.equal(now.colours.literals, 6);
  assert.equal(now.colours.files, 2);
});

test('Tailwind classes whose colour the project redefines are not stock', (t) => {
  // theme.extend.colors.blue[500] and @theme { --color-rose-*: initial }.
  const now = scan(TEMPLATE, loadConfig(TEMPLATE));
  assert.equal(now.colours.tailwindClasses, 3); // text-blue-600, from-purple-600, text-slate-600
  assert.equal(now.colours.tailwindRedefined, 3); // bg-blue-500, to-blue-500, bg-rose-100

  // theme.colors replaces the whole palette, except what points back to it.
  const dir = copyFixture(t, TEMPLATE);
  writeFileSync(join(dir, 'tailwind.config.ts'), "import colors from 'tailwindcss/colors';\nexport default { theme: { colors: { blue: colors.blue, ink: '#1d1d1f' } } };\n");
  const replaced = scan(dir, loadConfig(dir));
  assert.equal(replaced.colours.tailwindClasses, 3); // the blues
  assert.equal(replaced.colours.tailwindRedefined, 3);

  // Spreading the default palette keeps it.
  writeFileSync(join(dir, 'tailwind.config.ts'), "export default { theme: { colors: { ...colors, ink: '#1d1d1f' } } };\n");
  assert.equal(scan(dir, loadConfig(dir)).colours.tailwindClasses, 5); // all but bg-rose-100
});

test('finds the template look: gradient text, glass, purple gradients, emoji, stock shapes of copy', () => {
  const now = scan(TEMPLATE, loadConfig(TEMPLATE));
  // A Tailwind gradient and two CSS ones; the orange-to-red one isn't purple.
  assert.equal(now.shape.gradients, 3);
  assert.equal(now.shape.purpleGradients, 2);
  // bg-clip-text, and the CSS pair with and without -webkit- counted once; the same for glass.
  assert.equal(now.shape.gradientText, 2);
  assert.equal(now.shape.glass, 2);
  assert.equal(now.emoji, 1);
  assert.deepEqual(now.phrases.map((p) => p.phrase), ["it's not just a", 'ready to get started?', 'join thousands of']);
});

test('an unchanged project has no regressions; new findings do', () => {
  const config = loadConfig(FIXTURE);
  const baseline = scan(FIXTURE, config);
  assert.deepEqual(regressions(baseline, baseline, config), []);

  const now = structuredClone(baseline);
  now.phrases.push({ file: 'src/Home.tsx', line: 9, phrase: 'unleash', text: 'Unleash it again' });
  now.colours.tailwindClasses += 1;
  now.emDashes += 1;
  now.emoji += 1;
  now.shape.glass += 1;
  now.fonts.push({ family: 'Montserrat', overused: true, files: 1 });
  const found = messages(regressions(now, baseline, config));
  assert.equal(found.length, 6);
  assert.match(found.join('\n'), /stock phrase "unleash" at src\/Home\.tsx:9/);
  assert.match(found.join('\n'), /overused font added: Montserrat/);
});

test('a baseline from before a measure existed starts that measure at the next baseline', () => {
  const config = loadConfig(FIXTURE);
  const now = scan(FIXTURE, config);
  const old = structuredClone(now);
  delete old.emoji;
  delete old.shape.glass;
  now.emoji += 2;
  now.shape.glass += 1;
  assert.deepEqual(regressions(now, old, config), []);
});

test('new theme colours must be their own, unless kept on purpose', () => {
  const config = loadConfig(FIXTURE);
  const now = scan(FIXTURE, config);
  const found = messages(regressions(now, { ...now, tokens: {} }, config));
  assert.ok(found.some((line) => line.startsWith('theme colour palette.accent #3b82f6')));
  assert.ok(!found.some((line) => line.includes('palette.ink')), 'kept colour flagged');
  assert.ok(!found.some((line) => line.includes('palette.background')), 'own colour flagged');

  // Looser: only a copy of a stock colour fails.
  const loose = messages(regressions(now, { ...now, tokens: {} }, { ...config, newThemeColours: 'not-stock' }));
  assert.ok(loose.some((line) => line.startsWith('theme colour palette.accent #3b82f6')));
  assert.ok(!loose.some((line) => line.includes('palette.warn')), 'near copy flagged when only stock should be');
});

test('command line: --colours', () => {
  const out = run('--colours', '#3b82f6, rgb(180 65 44) bleu');
  assert.equal(out.status, 1); // one of them isn't a colour
  const lines = out.stdout.trim().split('\n');
  assert.match(lines[0], /^#3b82f6 {2}stock {2}ΔE {4}0 from Tailwind 3 blue-500/);
  assert.match(lines[1], /^rgb\(180 65 44\) = #b4412c {2}near /);
  assert.match(lines[2], /^bleu {2}not a colour/);
  assert.equal(run('--colours', '#8a5a3c').status, 0);
});

test('command line: baseline and check', (t) => {
  const dir = copyFixture(t);
  assert.equal(run('--root', dir, '--check').status, 2); // no baseline yet
  assert.equal(run('--root', dir, '--write-baseline').status, 0);
  const clean = run('--root', dir, '--check');
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);

  appendFileSync(join(dir, 'src/Home.tsx'), "export const tagline = 'Elevate your mornings';\nexport const note = 'Plan, then rest — every week';\n");
  const theme = join(dir, 'src/theme.ts');
  writeFileSync(theme, readFileSync(theme, 'utf8').replace("background: '#0b1d26'", "background: '#0f172a'"));
  const dirty = run('--root', dir, '--check');
  assert.equal(dirty.status, 1);
  assert.match(dirty.stdout, /stock phrase "elevate your" at src\/Home\.tsx:13/);
  assert.match(dirty.stdout, /theme colour palette\.background #0f172a is ΔE 0 from Tailwind 3 slate-900/);
  // A count says which files it went up in.
  assert.match(dirty.stdout, /em dashes in what people read went up: 1 → 2 in src\/Home\.tsx /);
  assert.doesNotMatch(dirty.stdout, /^::error/m);

  // In a pull request each one is marked on its file, and line when it's known.
  const marked = spawnSync(process.execPath, [CLI, '--root', dir, '--check'], { encoding: 'utf8', env: { ...env, GITHUB_ACTIONS: 'true', GITHUB_WORKSPACE: dirname(dir) } });
  const lines = marked.stdout.split('\n').filter((line) => line.startsWith('::error'));
  const folder = basename(dir);
  assert.deepEqual(lines.map((line) => line.split('::')[1]), [
    `error file=${folder}/src/theme.ts,line=3,title=Originality`,
    `error file=${folder}/src/Home.tsx,line=13,title=Originality`,
    `error file=${folder}/src/Home.tsx,title=Originality`,
  ]);
  assert.match(lines[2], /::em dashes in what people read went up: 1 → 2 in src\/Home\.tsx/);
});

test('command line: rejects unknown options and missing values', () => {
  assert.equal(run('--colour', '#fff').status, 2);
  assert.equal(run('--root').status, 2);
});
