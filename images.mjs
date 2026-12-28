// Makes the web pictures. Run: node images.mjs   (only new or changed originals are done again; --all redoes everything)
// originals/<name>.jpg or .png  ->  public/img/<name>.webp plus smaller sizes, and content/images.json
import { readFile, writeFile, readdir, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ALL = process.argv.includes('--all');
const json = async (f) => JSON.parse(await readFile(f, 'utf8'));
// The biggest size each picture is shown at, on a screen 900 tall.
const shown = {};
const see = (name, w, h) => { const s = (shown[name] ??= [0, 0]); if (w * h > s[0] * s[1]) shown[name] = [w, h]; };
const walk = (o, h) => {
  if (Array.isArray(o)) o.forEach((v) => walk(v, h));
  else if (o && typeof o === 'object') { if (o.img && o.w) see(o.img, o.w, o.h ?? 372); Object.values(o).forEach((v) => walk(v, h)); }
};
for (const f of await readdir('content/pages')) walk(await json(`content/pages/${f}`));
for (const p of await json('content/projects.json')) see(p.cover, 1025, p.coverH * 1.25);
see('about/portrait-sky', 1600, 900); see('about/portrait-cutout', 1600, 900);

const old = await json('content/images.json').catch(() => ({}));
const out = {};
for (const n of Object.keys(shown)) if (old[n] && (await stat(`public/img/${n}.webp`).catch(() => null))) out[n] = old[n]; // pictures whose original is kept elsewhere
const files = (await readdir('originals', { recursive: true }).catch(() => [])).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
const one = async (file) => {
  const name = file.replace(/\.\w+$/, '').split(path.sep).join('/');
  if (!shown[name]) return console.log(`not used on any page: ${name}`);
  const src = `originals/${file}`;
  const [bw, bh] = shown[name];
  const meta = await sharp(src).metadata();
  const [ow, oh] = meta.orientation > 4 ? [meta.height, meta.width] : [meta.width, meta.height];
  const w1 = Math.min(ow, Math.ceil(Math.max(bw, (bh * ow) / oh)));
  const widths = [...new Set([w1 > 900 ? Math.round(w1 / 2) : 0, w1, Math.min(ow, w1 * 2)])].filter((w, i, l) => w && (i === l.length - 1 || w < l.at(-1) * 0.8));
  const h = Math.round((oh * widths.at(-1)) / ow);
  out[name] = { w: widths.at(-1), h, widths };
  const main = `public/img/${name}.webp`;
  const fresh = !ALL && JSON.stringify(old[name]?.widths) === JSON.stringify(widths) && (await stat(main).catch(() => 0)).mtimeMs > (await stat(src)).mtimeMs;
  if (fresh) return;
  await mkdir(path.dirname(main), { recursive: true });
  await Promise.all(widths.map((w) => sharp(src).rotate().resize(w).webp({ quality: 82 }).toFile(w === widths.at(-1) ? main : `public/img/${name}-${w}.webp`)));
};
const queue = [...files];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
await writeFile('content/images.json', JSON.stringify(Object.fromEntries(Object.entries(out).sort()), null, 0).replace(/\},/g, '},\n') + '\n');
for (const n of Object.keys(shown)) if (!out[n]) console.log(`no original for: ${n}`);
console.log(`${Object.keys(out).length} pictures ready`);
