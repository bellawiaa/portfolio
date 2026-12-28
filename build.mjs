// Turns content/*.json into static pages. Run: node build.mjs            -> dist/ (the real website)
//                                              node build.mjs --preview  -> preview/ (every page inside one file)
import { readFile, writeFile, mkdir, rm, cp, access } from 'node:fs/promises';
import path from 'node:path';

const PREVIEW = process.argv.includes('--preview');
const OUT = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? (PREVIEW ? 'preview' : 'dist');
const read = async (f, fallback) => {
  try { return JSON.parse(await readFile(f, 'utf8')); } catch (e) { if (fallback !== undefined && e.code === 'ENOENT') return fallback; throw e; }
};
const site = await read('content/site.json');
const allProjects = await read('content/projects.json');
const alt = await read('content/alt.json');
const sizes = await read('content/images.json', {});
const shapes = await read('src/shapes.json');
const pages = {};
for (const slug of ['landing', 'work', 'about-me', 'the-vault', 'contact', ...allProjects.map((p) => p.slug)]) {
  const page = await read(`content/pages/${slug}.json`, null);
  if (page) pages[slug] = page;
}
// A project without a page yet simply does not show up.
const projects = allProjects.filter((p) => pages[p.slug] && !p.hidden);
const BASE = PREVIEW ? '' : site.base;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const lines = (s) => esc(s).replace(/\n/g, '<br>');
const url = (slug) => (PREVIEW ? `#${slug === 'landing' ? 'home' : slug}` : slug === 'landing' ? BASE : `${BASE}${slug}/`);
const box = (o, extra = '') => `style="--x:${o.x};--y:${o.y};--w:${o.w}${o.h ? `;--h:${o.h}` : ''}${extra}"`;

const previewFiles = Object.keys(sizes);
const used = new Map();
function img(name, o = {}) {
  const s = sizes[name];
  const a = esc(o.alt ?? alt[name] ?? '');
  if (!s) return `<span class="missing" role="img" aria-label="${a}"></span>`;
  if (PREVIEW) { // one numbered file per picture, so the preview stays small enough to upload
    const w = s.widths.filter((v) => v <= 1700).at(-1) ?? s.widths[0];
    const n = previewFiles.indexOf(name) + 1;
    used.set(n, `public/img/${name}${w === s.widths.at(-1) ? '' : `-${w}`}.webp`);
    return `<img src="i/${n}.webp" width="${s.w}" height="${s.h}" alt="${a}"${o.eager ? '' : ' loading="lazy"'} decoding="async">`;
  }
  const src = (w) => `${BASE}img/${name}${w === s.widths.at(-1) ? '' : `-${w}`}.webp`;
  const set = s.widths.length > 1 ? ` srcset="${s.widths.map((w) => `${src(w)} ${w}w`).join(', ')}" sizes="(max-width: 820px) ${o.phone ?? '100vw'}, calc(100vh / 900 * ${Math.round(o.w)})"` : '';
  return `<img src="${src(s.widths.at(-1))}"${set} width="${s.w}" height="${s.h}" alt="${a}"${o.eager ? '' : ' loading="lazy"'} decoding="async">`;
}
const svg = (cls, vb, body, more = '') => `<svg class="${cls}" viewBox="${vb}" ${more}>${body}</svg>`;
const logo = svg('logo', '0 0 335.4 51.3', shapes.logo, 'aria-hidden="true"');
const roll = (text) => [...text].map((c) => (c === ' ' ? ' ' : `<span class="roll" aria-hidden="true"><i>${esc(c)}</i><i>${esc(c)}</i></span>`)).join('')
  .replace(/(?:<span class="roll"[^]*?<\/i><\/span>)+/g, (w) => `<span class="word">${w}</span>`);
const social = (cls = '') => `<ul class="social ${cls}">${site.social.map((s) => `<li><a href="${s.url}" target="_blank" rel="noopener">${s.name}</a></li>`).join('')}</ul>`;
const mail = `<a class="mail" href="mailto:${site.email}">${site.email.toUpperCase()}</a>`;

function project(p, { x, y0 = 48, half = 402, gap = 48, tag = 'h2' } = {}) {
  return `<a class="project${p.coverOnTop ? ' cover-top' : ''}" href="${url(p.slug)}" style="--y0:${y0};--half:${half};--gap:${gap};--cover:${p.colour}">
  <span class="cover">${img(p.cover, { w: 1025, alt: '' }).replace('<img ', `<img style="--iy:${p.coverY};--ih:${p.coverH}" `)}<i></i><i></i><i></i><i></i></span>
  <span class="name"><${tag}><span>${esc(p.name)}</span></${tag}><span class="year">${esc(p.year)}</span></span>
</a>`;
}

function item(o) {
  switch (o.t) {
    case 'title': {
      const tag = o.tag ?? (o.size >= 90 ? 'h2' : 'h3');
      return `<${tag} class="i title" ${box(o, `;--s:${o.size}${o.lh ? `;--lh:${o.lh}` : ''}${o.color ? `;color:${o.color}` : ''}`)}>${lines(o.text)}</${tag}>`;
    }
    case 'text': return `<p class="i text${o.wrap ? '' : ' one'}" ${box({ ...o, h: 0 }, `;--s:${o.size}`)}>${lines(o.text)}</p>`;
    case 'facts': return `<dl class="i facts" ${box(o)}>${o.rows.map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.text)}</dd>`).join('')}</dl>`;
    case 'logos': return `<ul class="i logos" ${box(o)} aria-label="Tools">${o.apps.map((a) => `<li>${svg('', `0 0 ${shapes.apps[a].w} ${shapes.apps[a].h}`, shapes.apps[a].p, `role="img" aria-label="${a}"`)}</li>`).join('')}</ul>`;
    case 'swatch': return `<span class="i swatch${o.back ? ' back' : ''}" ${box(o, `;background:${o.color}${o.line ? `;outline:1px solid ${o.line}` : ''}`)}></span>`;
    case 'wordmark': return `<div class="i wordmark" ${box(o)}>${svg('', `0 0 ${shapes.wordmark.w} ${shapes.wordmark.h}`, shapes.wordmark.p, 'role="img" aria-label="Tay Huyền wordmark"')}</div>`;
    case 'video': return `<div class="i video" ${box(o)}><button type="button" data-vimeo="${o.vimeo}" data-hash="${o.hash}" aria-label="Play ${esc(o.title)}">${img(o.img, o)}<span class="play">${svg('', '0 0 18 22', '<path d="M0 0 18 11 0 22z"/>', 'aria-hidden="true"')}</span></button></div>`;
    case 'img': return `<figure class="i pic${o.w / o.h < 1.15 && o.h < 500 ? ' small' : ''}" ${box(o, o.line ? `;outline:1px solid ${o.line}` : '')}>${img(o.img, { ...o, phone: o.strip ? '80vw' : undefined })}</figure>`;
  }
  throw new Error(`Unknown item type: ${o.t}`);
}
function items(list) {
  let html = ''; let strip = null;
  for (const o of list) {
    if (o.strip !== strip) { if (strip) html += '</div>'; if (o.strip) html += `<div class="strip ${o.strip}">`; strip = o.strip ?? null; }
    html += item(o);
  }
  return html + (strip ? '</div>' : '');
}

function steps(s) {
  return `<div class="steps">${s.steps.map((p, n) => `<article class="step${p.top ? '' : ' low'}" style="--open:${p.width};--c:${p.colour};--n:${p.numberColour}">
  <h3><button type="button" aria-expanded="false" aria-controls="step-${n + 1}">
    <span class="num" aria-hidden="true">${n + 1}</span><span class="step-title">${esc(p.title)}</span><span class="lead">${esc(p.lead)}</span><span class="sign" aria-hidden="true"></span>
  </button></h3>
  <div class="step-body" id="step-${n + 1}" inert><div class="step-in">
    ${p.notes.map((q, i) => `<section class="note" style="--x:${332 + i * 322}"><h4>${esc(q.title)}</h4><p>${esc(q.text)}</p></section>`).join('\n    ')}
    ${p.figures.map((f) => `<figure class="fig${f.y ? ' below' : ''}" style="--x:${f.x};--w:${f.w}">${img(f.img, { ...f, h: 372 })}<figcaption>${esc(f.caption)}</figcaption></figure>`).join('\n    ')}
  </div></div>
</article>`).join('\n')}</div>
<blockquote class="quote" style="color:${s.quote.color}"><p>${s.quote.lines.map((l) => `<span>${esc(l)}</span>`).join(' ')}</p><footer>${esc(s.quote.source)}</footer></blockquote>`;
}
function casePage(slug, d) {
  const i = projects.findIndex((p) => p.slug === slug);
  const next = projects[(i + 1) % projects.length];
  const secs = d.sections.map((s, n) => {
    const list = s.items.map((o, k) => (n === 0 && k === 0 ? { ...o, tag: 'h1' } : o));
    return `<section class="sec" id="${s.id}" style="--sw:${s.width}">${items(list)}</section>${s.steps ? steps(s) : ''}`;
  }).join('\n');
  return `${secs}
<section class="sec next" id="next" style="--sw:1256">
  <p class="i text one" style="--x:880;--y:104;--w:101;--s:12">NEXT PROJECT</p>
  ${project(next, { y0: 68, half: 410, gap: 12 })}
  <div class="end-links">${mail}${social()}</div>
</section>`;
}

const KNIGHT = svg('knight', '0 0 760 900', `<g class="squares"><rect x="78" y="699" width="201" height="201"/><rect x="279" y="249" width="201" height="201"/><rect x="480" y="699" width="201" height="201"/></g>
<g class="grid">${[48, 249, 450, 498, 699, 898].map((y) => `<rect class="row" x="78" y="${y}" width="603" height="2"/>`).join('')}${[77, 278, 479, 680].map((x) => `<rect class="col" x="${x}" y="48" width="2" height="402"/><rect class="col" x="${x}" y="498" width="2" height="402"/>`).join('')}</g><g class="piece">${shapes.knight}</g>`, 'aria-hidden="true" data-art="knight"');
const POT = svg('pot', '0 0 520 402', shapes.pot[0].map(([x, y, w]) => `<rect height="3" x="${x}" y="${y}" width="${w}"/>`).join('') + '<rect class="wheel" x="40" y="398" width="440" height="3"/>', `aria-hidden="true" data-art="pot" data-shapes='${JSON.stringify(shapes.pot)}'`);
const DIAL = svg('dial', '0 0 900 402', `<circle cx="450" cy="201" r="150" fill="#d91828"/>${[122, 94, 66, 38].map((r) => `<circle class="depth" cx="450" cy="201" r="${r}"/>`).join('')}
<path class="door left" d="M450 49A152 152 0 0 0 450 353Z"/><path class="door right" d="M450 49A152 152 0 0 1 450 353Z"/><circle class="ring" cx="450" cy="201" r="199"/>
<g class="ticks">${Array.from({ length: 60 }, (_, n) => { const big = n % 5 === 0; return `<rect x="${big ? 448 : 449}" y="15" width="${big ? 4 : 2}" height="${big ? 24 : 12}" transform="rotate(${n * 6} 450 201)"${n ? '' : ' fill="#d91828"'}/>`; }).join('')}</g>`, 'aria-hidden="true" data-art="dial"');

function openingLetters(text, from, step) {
  return [...text].map((c, n) => (c === ' ' ? '<span class="sp"> </span>' : `<span class="mask"><span style="--from:${from + step * n}">${esc(c)}</span></span>`)).join('');
}
const views = {
  landing(d) {
    const picks = site.landingProjects.map((s) => projects.find((p) => p.slug === s)).filter(Boolean);
    const [a, b, c] = d.lines;
    return `<section class="opening" data-opening>
  <h1 aria-label="${esc(d.lines.join(' '))}"><span class="top" aria-hidden="true">${openingLetters(a, -0.87, -0.307)}</span><span class="bottom" aria-hidden="true"><span class="rest">${openingLetters(b, 3.94, -0.2)}</span><span class="move">${[...c].map((l) => `<span class="mask"><span>${esc(l)}</span><span>${esc(l)}</span></span>`).join('')}</span></span></h1>
  <p class="who">${d.who.map(esc).join('<br>')}</p><p class="hint"><span class="wide">${esc(d.hint)}</span><span class="tall">${esc(d.hintPhone)}</span></p>
</section>
<section class="sec art-knight" style="--sw:1180"><a href="${url('work')}" tabindex="-1" aria-hidden="true">${KNIGHT}</a><p class="i text" style="--x:800;--y:84;--w:320;--s:12">${esc(d.work.text)}</p></section>
<section class="sec projects" style="--sw:${picks.length * 820 + 400}">${picks.map((p) => project(p)).join('\n')}<a class="i go" style="--x:${picks.length * 820 + 32};--y:84" href="${url('work')}">${esc(d.work.link)}</a></section>
<section class="sec art-about" style="--sw:1740"><h2><a class="i title red" style="--x:0;--y:84;--w:878;--s:150" href="${url('about-me')}">${esc(d.about.top)}</a><a class="i title red after" style="--x:700;--y:744;--w:735;--s:150" href="${url('about-me')}">${esc(d.about.bottom)}</a></h2><a class="art-pot" href="${url('about-me')}" tabindex="-1" aria-hidden="true">${POT}</a><p class="i text" style="--x:700;--y:530;--w:400;--s:12">${esc(d.about.text)}</p><a class="i go" style="--x:1020;--y:84" href="${url('about-me')}">${esc(d.about.link)}</a></section>
${pages['the-vault'] ? `<section class="sec art-vault" style="--sw:1398"><h2><a class="i title red" style="--x:0;--y:84;--w:1170;--s:330" href="${url('the-vault')}">${esc(d.vault.title)}</a></h2><a class="art-dial" href="${url('the-vault')}" tabindex="-1" aria-hidden="true">${DIAL}</a><p class="i text" style="--x:930;--y:530;--w:340;--s:12">${esc(d.vault.text)}</p><a class="i go" style="--x:930;--y:607" href="${url('the-vault')}">${esc(d.vault.link)}</a></section>` : ''}
<section class="sec art-contact" style="--sw:1460"><a class="big-move" href="${url('contact')}" aria-label="${esc(d.contact.big)}">${roll(d.contact.big)}</a><p class="i text" style="--x:252;--y:84;--w:340;--s:12">${esc(d.contact.text)}</p><p class="i text one" style="--x:252;--y:134;--w:194;--s:12">${mail}</p><a class="i go" style="--x:252;--y:173" href="${url('contact')}">${esc(d.contact.link)}</a></section>`;
  },
  work(d) {
    return `<section class="sec" style="--sw:963"><h1 class="i title red" style="--x:32;--y:84;--w:731;--s:330">${esc(d.heading)}</h1><p class="i text one" style="--x:32;--y:845;--w:400;--s:12">${esc(d.note)}</p></section>
<section class="sec projects" style="--sw:${projects.length * 820 + 160}">${projects.map((p) => project(p)).join('\n')}</section>`;
  },
  'about-me'(d) {
    const s = d.sections[0];
    return `<h1 class="sr">About Bella Bui</h1><section class="sec about" style="--sw:${s.width}">${items(s.items)}</section>
<section class="portrait"><button type="button" aria-pressed="false" aria-label="${esc(s.photo.note)}">${img('about/portrait-sky', { w: 1600, alt: '' })}<span class="words">${esc(s.photo.words)}</span>${img('about/portrait-cutout', { w: 1600, alt: 'Juan with a camera in front of a mountain range' })}<span class="note-photo">${esc(s.photo.note)}</span></button></section>`;
  },
  'the-vault'(d) { return d.sections.map((s) => `<section class="sec" id="${s.id}" style="--sw:${s.width}">${items(s.items)}</section>`).join('\n'); },
  contact(d) {
    return `<section class="contact"><h1 class="big-move" aria-label="${esc(d.big)}">${roll(d.big)}</h1>
<form class="letter" data-to="${site.email}" novalidate><p class="hello">${esc(d.hello)}</p>${d.fields.map((f) => `<label><span>${esc(f.label)}</span><input id="f-${f.id}" name="${f.id}" type="${f.type ?? 'text'}" placeholder="${esc(f.hint)}" autocomplete="${f.autocomplete ?? 'off'}"></label>`).join('')}
<button class="send" type="submit">${esc(d.send)}</button><p class="status" role="status"></p></form>
<div class="reach">${mail}${social()}</div></section>`;
  },
};

const isCase = (slug) => projects.some((p) => p.slug === slug);
const chapters = (slug) => [{ name: 'ALL WORK', href: url('work') }, ...pages[slug].sections.filter((s) => s.label).map((s) => ({ name: s.label, id: s.id })), { name: 'NEXT', id: 'next' }];
const view = (slug) => `<main id="view" data-slug="${slug}" data-title="${esc(slug === 'landing' ? pages[slug].title : `${pages[slug].title} | ${site.name}`)}" class="${isCase(slug) ? 'is-case' : 'is-page'}" tabindex="-1">
${isCase(slug) ? casePage(slug, pages[slug]) : views[slug](pages[slug])}
</main>
${isCase(slug) ? `<nav id="side" aria-label="${esc(pages[slug].title)}">${chapters(slug).map((c) => `<a class="hov" href="${c.href ?? (PREVIEW ? `#${slug}` : `#${c.id}`)}"${c.id ? ` data-jump="${c.id}"` : ''}><span>${esc(c.name)}</span><b aria-hidden="true">${esc(c.name)}</b></a>`).join('')}</nav>` : ''}`;

const bar = (real) => `<div class="bar bar-logo">${logo}</div><div class="bar bar-links">${site.nav.filter((n) => pages[n.slug]).map((n) => (real ? `<a class="hov" href="${url(n.slug)}" data-slug="${n.slug}"><span>${n.name}</span><b aria-hidden="true">${n.name}</b></a>` : `<span data-slug="${n.slug}">${n.name}</span>`)).join('')}</div>`;
const shell = (slug, body, extra = '') => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(slug === 'landing' ? pages[slug].title : `${pages[slug].title} | ${site.name}`)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(pages[slug].description ?? site.description)}">
${PREVIEW ? '<meta name="claude:search" content="Private preview of a graphic designer\'s portfolio website. Pages scroll sideways on a computer and downwards on a phone, in cream, black and red with large condensed capitals.">\n<meta name="robots" content="noindex">' : `<meta property="og:title" content="${esc(pages[slug].title)}"><meta property="og:description" content="${esc(pages[slug].description ?? site.description)}"><meta property="og:type" content="website">${site.url ? `<meta property="og:url" content="${site.url}${url(slug)}"><link rel="canonical" href="${site.url}${url(slug)}"><meta property="og:image" content="${site.url}${BASE}share.jpg"><meta name="twitter:card" content="summary_large_image">` : ''}`}
<meta name="theme-color" content="#fbf8f4">
<link rel="icon" href="${BASE}icon.svg" type="image/svg+xml">
<link rel="preload" href="${BASE}fonts/big-shoulders-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${BASE}style.css">
</head>
<body class="${isCase(slug) ? 'case' : ''}">
<a class="skip" href="#view">Skip to the work</a>
<div id="stage">${body}</div>
<header>
<div class="blend b1" aria-hidden="true">${bar()}</div><div class="blend b2" aria-hidden="true">${bar()}</div><div class="blend b3" aria-hidden="true">${bar()}</div><div class="blend b4" aria-hidden="true">${bar()}</div>
<p class="corner left">${site.topLeft}</p><p class="corner right">${site.topRight}</p>
<a class="home" href="${url('landing')}" aria-label="${site.name}, home"></a>
<nav id="mid" aria-label="Main">${bar(true).replace(/^.*?<\/svg><\/div>/s, '')}</nav>
</header>
${extra}
<script src="${BASE}main.js" type="module"></script>
</body>
</html>
`;

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp('public', OUT, { recursive: true, filter: (f) => !PREVIEW || !/public[\\/]img/.test(f) });
await cp('src/style.css', `${OUT}/style.css`);
await cp('src/main.js', `${OUT}/main.js`);
const order = Object.keys(pages);
if (PREVIEW) {
  const templates = order.map((s) => `<template data-view="${s === 'landing' ? 'home' : s}">${view(s)}</template>`).join('\n');
  await writeFile(`${OUT}/index.html`, shell('landing', '', templates));
  await mkdir(`${OUT}/i`);
  await Promise.all([...used].map(([n, f]) => cp(f, `${OUT}/i/${n}.webp`)));
} else {
  for (const s of order) {
    const file = s === 'landing' ? 'index.html' : `${s}/index.html`;
    await mkdir(path.dirname(`${OUT}/${file}`), { recursive: true });
    await writeFile(`${OUT}/${file}`, shell(s, view(s)));
  }
  await writeFile(`${OUT}/404.html`, shell('landing', view('landing')));
  if (site.url) await writeFile(`${OUT}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${order.map((s) => `<url><loc>${site.url}${url(s)}</loc></url>`).join('')}</urlset>`);
}
const missing = Object.keys(alt).filter((n) => !sizes[n]);
console.log(`${OUT}: ${order.length} pages (${order.join(', ')})${missing.length ? `, ${missing.length} images missing` : ''}`);
