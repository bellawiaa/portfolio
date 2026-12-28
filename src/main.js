// Page behaviour: sideways scrolling, page changes, reveals and the small animations.
const phone = matchMedia('(max-width: 820px), (max-aspect-ratio: 1/1)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const stage = document.getElementById('stage');
const PREVIEW = !!document.querySelector('template[data-view]');
const wait = (ms, signal) => new Promise((ok) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); }); });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let life = new AbortController(); // everything started for the page on screen stops when it leaves

/* ---- a normal mouse wheel moves the page sideways ---- */
let target = 0; let moving = 0; let last = 0;
const max = () => stage.scrollWidth - stage.clientWidth;
function glide(now) {
  const dt = Math.min(50, now - last); last = now;
  const from = stage.scrollLeft; const gap = target - from;
  if (Math.abs(gap) < 1) { stage.scrollLeft = target; moving = 0; return; }
  const step = gap * (1 - Math.exp(-dt / 90));
  stage.scrollLeft = from + (Math.abs(step) < 1 ? Math.sign(gap) : step);
  moving = requestAnimationFrame(glide);
}
function goTo(x, jump = calm.matches) {
  target = clamp(x, 0, max());
  if (jump) { cancelAnimationFrame(moving); moving = 0; stage.scrollLeft = target; return; }
  if (!moving) { last = performance.now(); moving = requestAnimationFrame(glide); }
}
const by = (d) => goTo((moving ? target : stage.scrollLeft) + d);
stage.addEventListener('wheel', (e) => {
  if (phone.matches || e.ctrlKey) return;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { cancelAnimationFrame(moving); moving = 0; return; } // sideways swipe: leave it to the browser
  e.preventDefault();
  by(e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerWidth : 1.2));
}, { passive: false });
addEventListener('keydown', (e) => {
  if (phone.matches || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, iframe')) return;
  const page = stage.clientWidth * 0.85;
  const move = { ArrowRight: 240, ArrowDown: 240, ArrowLeft: -240, ArrowUp: -240, PageDown: page, PageUp: -page }[e.key]
    ?? (e.key === ' ' && !e.target.closest('button, a') ? (e.shiftKey ? -page : page) : undefined);
  if (move) { e.preventDefault(); by(move); }
  if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); goTo(e.key === 'Home' ? 0 : max()); }
});
stage.addEventListener('focusin', (e) => { // keep keyboard focus in sight
  if (phone.matches || !e.target.matches(':focus-visible') || e.target.id === 'view') return;
  const r = e.target.getBoundingClientRect();
  if (r.left < 200 || r.right > innerWidth) goTo(stage.scrollLeft + r.left - innerWidth * 0.3);
});

/* ---- reveals ---- */
function onSight(els, cb, margin) {
  const io = new IntersectionObserver((list) => list.forEach((e) => cb(e.target, e.isIntersecting, io)), { rootMargin: margin });
  els.forEach((el) => io.observe(el));
  life.signal.addEventListener('abort', () => io.disconnect());
}

/* ---- big titles: letters come out of the line, one from below, the next from above ---- */
const EASE = 'cubic-bezier(.16,1,.3,1)';
function split(el) {
  const chars = []; const words = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
  const range = document.createRange(); const before = [];
  nodes.forEach((n) => [...n.data].forEach((c, i) => { if (c.trim()) { range.setStart(n, i); range.setEnd(n, i + 1); before.push(range.getBoundingClientRect()); } }));
  const label = nodes.map((n) => n.data).join(' ');
  nodes.forEach((n) => {
    const f = document.createDocumentFragment();
    n.data.split(/(\s+)/).forEach((w) => {
      if (!w.trim()) { f.append(w); return; }
      const word = Object.assign(document.createElement('span'), { className: 'wd' }); word.setAttribute('aria-hidden', 'true');
      [...w].forEach((c) => { const a = Object.assign(document.createElement('span'), { className: /[A-Z0-9.’]/.test(c) ? 'ch' : 'ch ac' }); a.append(Object.assign(document.createElement('span'), { textContent: c })); word.append(a); chars.push(a); });
      words.push(word); f.append(word);
    });
    n.replaceWith(f);
  });
  const name = Object.assign(document.createElement('span'), { className: 'sr', textContent: label }); el.append(name);
  // single letters lose the font's own pair spacing: measure the difference and put it back
  const size = parseFloat(getComputedStyle(el).fontSize); let off = 0;
  const after = chars.map((c) => c.getBoundingClientRect());
  chars.forEach((c, i) => { if (!i || Math.abs(before[i].top - before[i - 1].top) > size / 2) off = 0; const d = before[i].left - after[i].left - off; if (Math.abs(d) > 0.2) c.style.marginLeft = `${(d / size).toFixed(4)}em`; off += d; });
  return { chars, words };
}
async function letters(el, late = 0) {
  const parts = split(el); el.classList.add('set'); const n = parts.chars.length;
  await Promise.all(parts.chars.map((c, i) => c.firstChild.animate([{ translate: `0 ${i % 2 ? -150 : 150}%` }, { translate: '0 0' }], { duration: 1100, delay: late + i * Math.min(34, 420 / n), easing: EASE, fill: 'backwards' }).finished.catch(() => {})));
  return parts;
}
async function peek(el, { words }) { // THE VAULT opens up for a moment to show what is inside
  const { signal } = life; if (!el.dataset.peek || words.length < 2 || phone.matches) return;
  const gap = Object.assign(document.createElement('span'), { className: 'gap' }); gap.setAttribute('aria-hidden', 'true');
  const pics = el.dataset.peek.split(' ').map((src) => Object.assign(new Image(), { src, alt: '' }));
  await Promise.all(pics.map((p) => p.decode().catch(() => {}))); if (signal.aborted) return;
  gap.append(...pics); words[0].after(gap); pics[0].classList.add('now'); void gap.offsetWidth; gap.classList.add('open');
  let shown = true; onSight([el], (_, on) => { shown = on; }, '0px');
  for (let n = 1; !signal.aborted; n++) { await wait(n < pics.length ? 170 : 620, signal); if (shown) pics.forEach((p, i) => p.classList.toggle('now', i === n % pics.length)); }
}

/* ---- pictures: the top row opens downwards, the bottom row upwards, the large ones as a chessboard ---- */
let queue = 0;
async function openPicture(el) {
  const { signal } = life; const im = el.querySelector('img'); const up = el.classList.contains('up'); const big = el.classList.contains('big');
  if (im && !im.complete) await Promise.race([new Promise((ok) => { im.onload = im.onerror = ok; }), wait(1500)]);
  if (signal.aborted || !im) return;
  const now = performance.now(); queue = Math.max(now, queue + 50); const delay = Math.min(200, queue - now);
  const o = { duration: 950, delay, easing: EASE, fill: 'backwards' };
  el.classList.add('in');
  if (!big) { im.animate([{ clipPath: up ? 'inset(100% 0 0 0)' : 'inset(0 0 100% 0)', scale: 1.3 }, { clipPath: 'inset(0 0 0 0)', scale: 1 }], o); return; }
  const cells = Object.assign(document.createElement('span'), { className: 'cells' }); el.append(cells);
  im.animate([{ scale: 1.2 }, { scale: 1 }], o);
  await Promise.all(Array.from({ length: 8 }, (_, n) => { const c = n % 4; const r = n > 3 ? 1 : 0; const i = document.createElement('i'); i.style.cssText = `left:${c * 25}%;top:${r * 50}%;transform-origin:50% ${r ? 100 : 0}%`; cells.append(i);
    return i.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: 900, delay: delay + ((c + r) % 2 ? 260 : 0) + c * 40, easing: EASE, fill: 'both' }).finished.catch(() => {}); }));
  cells.remove();
}

/* ---- titles lean into the scroll, covers drift a little slower than the page ---- */
const leaning = new Set(); let speed = 0; let lastX = 0; let ticking = 0;
function lean() {
  const x = stage.scrollLeft; const v = clamp((x - lastX) / innerHeight * -115, -7, 7); lastX = x;
  speed += (v - speed) * 0.16; const still = Math.abs(speed) < 0.03 && Math.abs(v) < 0.03; if (still) speed = 0;
  leaning.forEach((el) => {
    if (el.classList.contains('project')) {
      const r = el.offsetLeft + el.offsetParent.offsetLeft * (el.offsetParent.id !== 'view') - x; const im = el.querySelector('.cover img');
      if (im) im.style.translate = `${clamp((r + el.offsetWidth / 2 - innerWidth / 2) / innerWidth, -1, 1) * -3}% 0`;
      el.querySelector('h2').style.transform = speed ? `skewX(${speed.toFixed(2)}deg)` : '';
    } else el.style.transform = speed ? `skewX(${speed.toFixed(2)}deg)` : '';
  });
  ticking = still ? 0 : requestAnimationFrame(lean);
}
const startLean = () => { if (!ticking && !phone.matches && !calm.matches) ticking = requestAnimationFrame(lean); };
stage.addEventListener('scroll', startLean, { passive: true });

/* ---- NOW IT'S YOUR MOVE: a wave runs through the letters ---- */
async function wave(el) {
  const { signal } = life; const rolls = [...el.querySelectorAll('.roll')]; let on = false; onSight([el], (_, v) => { on = v; }, '0px -15% 0px 0px');
  await wait(700, signal);
  while (!signal.aborted) {
    if (!on) { await wait(400, signal); continue; }
    for (const r of rolls) { if (signal.aborted) return; r.classList.add('up'); setTimeout(() => r.classList.remove('up'), 620); await wait(55, signal); }
    await wait(6000, signal);
  }
}

/* ---- the mouse: a red square says what a click does, and squares light up behind it ---- */
const mouse = matchMedia('(hover: hover) and (pointer: fine)');
if (mouse.matches && !calm.matches) {
  const tag = Object.assign(document.createElement('div'), { className: 'cursor' }); tag.setAttribute('aria-hidden', 'true'); document.body.append(tag);
  let x = 0; let y = 0; let tx = 0; let ty = 0; let run = 0; let cell = '';
  const follow = () => { x += (tx - x) * 0.2; y += (ty - y) * 0.2; tag.style.transform = `translate(${x}px, ${y}px)`; run = Math.abs(tx - x) + Math.abs(ty - y) > 0.3 ? requestAnimationFrame(follow) : 0; };
  const look = (t) => { const c = t?.closest?.('[data-cursor]'); if (c) tag.textContent = c.dataset.cursor; tag.classList.toggle('on', !!c && !phone.matches); return c; };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || phone.matches) return;
    const w = tag.offsetWidth; tx = e.clientX + (e.clientX + w + 30 > innerWidth ? -w - 14 : 18); ty = e.clientY + (e.clientY + w + 30 > innerHeight ? -w - 14 : 18);
    if (!tag.classList.contains('on')) { x = tx; y = ty; }
    look(e.target); if (!run) run = requestAnimationFrame(follow);
    const s = innerHeight / 9; const c = Math.floor((e.clientX + stage.scrollLeft) / s); const r = Math.floor(e.clientY / s);
    if (`${c},${r}` === cell) return; cell = `${c},${r}`; const view = document.getElementById('view');
    if ((c + r) % 2 || !view || view.dataset.slug === 'contact' && e.target.closest('form')) return;
    const d = Object.assign(document.createElement('i'), { className: 'trail' }); d.style.cssText = `left:${c * s}px;top:${r * s}px;width:${s}px;height:${s}px`; view.append(d);
    d.animate([{ opacity: 0.08 }, { opacity: 0 }], { duration: 1400, easing: 'ease-out', fill: 'forwards' }).finished.then(() => d.remove());
  }, { passive: true });
  stage.addEventListener('scroll', () => { if (tag.classList.contains('on')) look(document.elementFromPoint(tx - 18, ty - 18)); }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => tag.classList.remove('on'));
}

/* ---- between pages: chessboard squares close and open ---- */
let board;
async function closeBoard(colour) {
  if (calm.matches) return;
  board?.remove(); board = Object.assign(document.createElement('div'), { className: 'wipe' }); board.style.setProperty('--wipe', colour);
  const rows = phone.matches ? 6 : 4; const s = innerHeight / rows; const cols = Math.ceil(innerWidth / s);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = document.createElement('i'); i.style.cssText = `left:${c * s}px;top:${r * s}px;width:${s + 1}px;height:${s + 1}px`; i.late = ((c + r) % 2) * 170 + (c / cols) * 150; board.append(i); }
  document.body.append(board);
  await Promise.all([...board.children].map((i) => i.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 300, delay: i.late, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'both' }).finished));
}
function openBoard() {
  const b = board; if (!b) return; board = null;
  Promise.all([...b.children].map((i) => { i.style.transformOrigin = '50% 0'; return i.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: 420, delay: 60 + i.late, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'both' }).finished; })).then(() => b.remove());
}

/* ---- illustrations: they only move while they are on screen ---- */
const art = {
  async knight(svg, visible, signal) {
    const piece = svg.querySelector('.piece'); const squares = svg.querySelectorAll('.squares rect');
    const small = phone.matches; const rows = small ? [64.5, 265.5] : [265.5, 715.5];
    if (small) { svg.setAttribute('viewBox', '0 30 760 440'); squares[0].setAttribute('y', 249); squares[2].setAttribute('y', 249); squares[1].setAttribute('y', 48); }
    const at = (c, r) => `translate(${136.2 + c * 201}px, ${rows[r]}px)`;
    const go = async (from, to, ms) => { piece.style.transform = to; if (!calm.matches) await piece.animate([{ transform: from }, { transform: to }], { duration: ms, easing: 'cubic-bezier(.65,0,.35,1)' }).finished; };
    await visible(); svg.classList.add('drawn'); squares[0].classList.add('on');
    let here = at(0, 1); await go('translate(136.2px, 930px)', here, 1000);
    if (calm.matches) return;
    const path = [[1, 0], [2, 1], [1, 0], [0, 1]]; let col = 0;
    for (let n = 0; !signal.aborted; n = (n + 1) % 4) {
      await wait(900, signal); await visible();
      const [c, r] = path[n]; const corner = at(col, r);
      squares.forEach((s) => s.classList.remove('on'));
      await go(here, corner, 550); here = at(c, r); await go(corner, here, 400); col = c;
      squares[c].classList.add('on');
    }
  },
  async pot(svg, visible, signal) {
    const shapes = JSON.parse(svg.dataset.shapes); const rows = [...svg.querySelectorAll('rect:not(.wheel)')];
    let now = shapes[0]; let n = 0;
    if (calm.matches) return draw(shapes[2]);
    function draw(s) { rows.forEach((r, i) => { r.setAttribute('x', s[i][0]); r.setAttribute('y', s[i][1]); r.setAttribute('width', s[i][2]); }); }
    while (!signal.aborted) {
      await wait([500, 500, 900, 900][n], signal); await visible();
      n = (n + 1) % 4; const from = now; const to = shapes[n]; const t0 = performance.now();
      await new Promise((ok) => { const f = (t) => { const p = clamp((t - t0) / 900, 0, 1); const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2; now = from.map((a, i) => a.map((v, j) => v + (to[i][j] - v) * e)); draw(now); if (p < 1 && !signal.aborted) requestAnimationFrame(f); else ok(); }; requestAnimationFrame(f); });
      now = to;
    }
  },
  async dial(svg, visible, signal) {
    const ticks = svg.querySelector('.ticks'); const [left, right] = svg.querySelectorAll('.door'); let turn = 0;
    const set = (deg, gap, ms, ease) => { [ticks, left, right].forEach((el) => { el.style.transition = `transform ${ms}ms ${ease}`; }); ticks.style.transform = `rotate(${deg}deg)`; left.style.transform = `translateX(${-gap}px)`; right.style.transform = `translateX(${gap}px)`; };
    const open = async () => { const me = ++turn; set(150, 0, 800, 'cubic-bezier(.65,0,.35,1)'); await wait(800, signal); if (me === turn) set(90, 270, 800, 'cubic-bezier(.16,1,.3,1)'); };
    const close = () => { turn++; set(0, 0, 900, 'cubic-bezier(.65,0,.35,1)'); };
    if (matchMedia('(hover: hover)').matches) { const a = svg.closest('a'); a.addEventListener('mouseenter', open); a.addEventListener('mouseleave', close); return; }
    await visible(); await wait(400, signal); open();
  },
};
function startArt(svg) {
  let shown = false; let wake = [];
  onSight([svg], (_, on) => { shown = on; if (on) { wake.forEach((f) => f()); wake = []; } }, '0px -12% 0px -5%');
  art[svg.dataset.art](svg, () => (shown ? Promise.resolve() : new Promise((ok) => wake.push(ok))), life.signal);
}

/* ---- opening: MOVE goes first, the letters follow ---- */
async function startOpening(el) {
  const { signal } = life; const move = el.querySelector('.move'); const h1 = el.querySelector('h1');
  await Promise.race([document.fonts.ready, wait(1500)]);
  const r = move.getBoundingClientRect(); const own = new DOMMatrix(getComputedStyle(move).translate === 'none' ? '' : `translate(${getComputedStyle(move).translate.split(' ')[0]})`).m41;
  const edge = h1.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft || 0);
  move.style.setProperty('--first', `${edge - (r.left - own)}px`);
  if (!calm.matches) { await wait(400, signal); el.classList.add('go1'); await wait(950, signal); }
  if (signal.aborted) return;
  el.classList.add('go2');
  if (calm.matches) return;
  let on = true; onSight([el], (_, v) => { on = v; }, '0px');
  await wait(1300, signal);
  while (!signal.aborted) {
    await wait(2600, signal); if (!on || signal.aborted) continue;
    await Promise.all([...move.querySelectorAll('.mask')].map((m, i) => { const [a, b] = m.children; const d = i % 2 ? 105 : -105; const o = { duration: 700, easing: 'cubic-bezier(.7,0,.2,1)' };
      b.animate([{ translate: `0 ${-d}%` }, { translate: '0 0' }], o); return a.animate([{ translate: '0 0' }, { translate: `0 ${d}%` }], o).finished; }));
  }
}

/* ---- everything a page needs once it is on screen ---- */
function sectionLeft(id) { const el = document.getElementById(id); return el ? el.getBoundingClientRect().left + stage.scrollLeft - (200 * innerHeight) / 900 : 0; }
function wakeUp() {
  life = new AbortController(); const { signal } = life; const view = document.getElementById('view');
  view.querySelectorAll('[data-opening]').forEach(startOpening);
  view.querySelectorAll('[data-art]').forEach(startArt);
  onSight(view.querySelectorAll('.project'), (el, on, io) => { if (on) { el.classList.add('in'); io.unobserve(el); } }, phone.matches ? '0px 0px -20% 0px' : '0px -20% 0px 0px');

  const inside = phone.matches ? '0px 0px -8% 0px' : '0px -6% 0px 0px'; const late = fresh ? 0 : 250;
  if (!calm.matches) {
    document.fonts.load('900 40px "Big Shoulders"').catch(() => {}).then(() => { if (signal.aborted) return;
      onSight(view.querySelectorAll('.title:not(.set)'), async (el, on, io) => { if (!on) return; io.unobserve(el); peek(el, await letters(el, late)); }, inside); });
    onSight(view.querySelectorAll('.pic:not(.in)'), (el, on, io) => { if (on) { io.unobserve(el); openPicture(el); } }, '0px');
    view.querySelectorAll('.big-move').forEach(wave);
    leaning.clear(); onSight(view.querySelectorAll('.title, .project'), (el, on) => { if (on) leaning.add(el); else { leaning.delete(el); el.style.transform = ''; } startLean(); }, '0px');
  }

  view.querySelectorAll('.step button').forEach((b) => b.addEventListener('click', () => {
    const step = b.closest('.step'); const open = step.classList.toggle('open');
    b.setAttribute('aria-expanded', open); step.querySelector('.step-body').inert = !open;
    if (open && !phone.matches) goTo(stage.scrollLeft + step.getBoundingClientRect().left - (200 * innerHeight) / 900);
  }));
  view.querySelectorAll('.portrait button').forEach((b) => b.addEventListener('click', () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true')));
  view.querySelectorAll('[data-vimeo]').forEach((b) => b.addEventListener('click', () => {
    const q = `h=${b.dataset.hash}`;
    if (PREVIEW) { const a = Object.assign(document.createElement('a'), { href: `https://vimeo.com/${b.dataset.vimeo}/${b.dataset.hash}`, target: '_blank', rel: 'noopener' }); a.click(); return; }
    const f = document.createElement('iframe'); f.src = `https://player.vimeo.com/video/${b.dataset.vimeo}?${q}&autoplay=1&dnt=1`; f.allow = 'autoplay; fullscreen; picture-in-picture'; f.title = b.getAttribute('aria-label'); b.replaceWith(f); f.focus();
  }));
  const form = view.querySelector('.letter');
  form?.addEventListener('submit', (e) => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(form)); const say = form.querySelector('.status'); const words = JSON.parse(form.dataset.say);
    const fill = (s, o) => s.replace(/\[([^\]]*\{(\w+)\}[^\]]*)\]/g, (_, all, id) => (o[id]?.trim() ? all : '')).replace(/\{(\w+)\}/g, (_, id) => o[id]);
    const need = ['name', 'project', 'email'].map((id) => form.elements[id]); const mail = form.elements.email;
    need.forEach((i) => i.classList.toggle('bad', !i.value.trim())); if (!/^\S+@\S+\.\S+$/.test(mail.value.trim())) mail.classList.add('bad');
    const bad = form.querySelector('.bad'); if (bad) { say.textContent = words.missing; bad.focus(); return; }
    say.textContent = fill(words.open, { email: form.dataset.to.toUpperCase() });
    location.href = `mailto:${form.dataset.to}?subject=${encodeURIComponent(fill(words.subject, v))}&body=${encodeURIComponent(fill(words.letter, v))}`;
  });

  const side = document.getElementById('side');
  if (side) {
    const jumps = [...side.querySelectorAll('[data-jump]')];
    const mark = () => { const x = stage.scrollLeft + innerWidth * 0.35; let now; jumps.forEach((a) => { if (sectionLeft(a.dataset.jump) <= x) now = a; }); jumps.forEach((a) => a.classList.toggle('on', a === now)); };
    let queued = 0; stage.addEventListener('scroll', () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; mark(); }); }, { signal, passive: true }); mark();
  }
}

/* ---- changing pages without a reload ---- */
const slugOf = (el) => el?.dataset.slug;
const cache = new Map();
async function fetchView(key) {
  if (PREVIEW) return document.querySelector(`template[data-view="${CSS.escape(key)}"]`)?.content.cloneNode(true);
  if (!cache.has(key)) cache.set(key, fetch(key).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }));
  const doc = new DOMParser().parseFromString(await cache.get(key), 'text/html'); const f = document.createDocumentFragment();
  f.append(...doc.querySelectorAll('#view, #side')); return document.importNode(f, true);
}
function dress(oldLinks) {
  const view = document.getElementById('view'); const slug = slugOf(view); const isCase = view.classList.contains('is-case');
  document.querySelectorAll('.lang a').forEach((a) => { const base = document.querySelector('.home').pathname; const root = document.documentElement.lang === 'vi' ? base.replace(/vi\/$/, '') : base; a.href = `${root}${a.dataset.lang === 'vi' ? 'vi/' : ''}${slug === 'landing' ? '' : `${slug}/`}`; });
  document.title = view.dataset.title; document.body.classList.toggle('case', isCase);
  document.querySelectorAll('.bar-links [data-slug]').forEach((a) => { const on = a.dataset.slug === slug; a.classList.toggle('here', on); if (a.href) a.toggleAttribute('aria-current', on); });
  const side = document.getElementById('side');
  if (side && oldLinks?.length && !phone.matches && !calm.matches) { // the links travel from the middle of the page to the left
    side.querySelectorAll('a').forEach((a, i) => { const from = oldLinks[Math.min(i, oldLinks.length - 1)]; const to = a.getBoundingClientRect();
      a.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], { duration: 1100, delay: i * 40, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }); });
    side.animate([{ backgroundColor: 'transparent' }, { backgroundColor: '#fbf8f4' }], { duration: 700 });
  }
}
let busy = 0;
let fresh = true; // the first page of a visit
async function show(key, { x = 0, colour = 'var(--red)' } = {}) {
  const me = ++busy; const mid = document.getElementById('mid');
  const links = document.body.classList.contains('case') ? null : [...mid.querySelectorAll('a')].map((a) => a.getBoundingClientRect());
  document.body.classList.add('leaving');
  const [next] = await Promise.all([fetchView(key), closeBoard(colour)]);
  if (me !== busy) return; if (!next) throw new Error('no page');
  life.abort(); cancelAnimationFrame(moving); moving = 0;
  document.getElementById('side')?.remove(); stage.replaceChildren(next);
  const side = stage.querySelector('#side'); if (side) stage.after(side);
  dress(links); stage.scrollLeft = x; target = x; scrollTo(0, phone.matches ? x : 0);
  void stage.offsetWidth; document.body.classList.remove('leaving');
  document.getElementById('view').focus({ preventScroll: true }); fresh = false; lastX = x; wakeUp(); openBoard();
}
let clicked = false; let lastSpot = 0;
const here = () => (phone.matches ? scrollY : stage.scrollLeft);
const hashKey = () => { const k = location.hash.slice(1) || 'home'; return document.querySelector(`template[data-view="${CSS.escape(k)}"]`) ? k : 'home'; };
document.addEventListener('click', (e) => {
  const a = e.target.closest('a'); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
  if (a.dataset.jump) { e.preventDefault(); goTo(sectionLeft(a.dataset.jump)); return; }
  if (a.classList.contains('skip')) return;
  if (a.dataset.lang) { sessionStorage.setItem('spot', phone.matches ? scrollY / document.documentElement.scrollHeight : stage.scrollLeft / stage.scrollWidth); return; } // the other language opens at the same spot
  if (PREVIEW) { const h = a.getAttribute('href'); clicked = h !== (location.hash || '#home'); if (h?.startsWith('#') && !clicked) { e.preventDefault(); goTo(0); if (phone.matches) scrollTo({ top: 0, behavior: 'smooth' }); } return; }
  const to = new URL(a.href, location.href); if (to.origin !== location.origin || !/^https?:$/.test(to.protocol)) return;
  e.preventDefault();
  if (to.pathname === location.pathname) { goTo(0); if (phone.matches) scrollTo({ top: 0, behavior: 'smooth' }); return; }
  history.replaceState({ x: here() }, ''); history.pushState({ x: 0 }, '', to);
  show(to.pathname, { colour: a.style.getPropertyValue('--cover') || undefined }).catch(() => { location.href = to; });
});
if (PREVIEW) {
  const spots = new Map(); let at = hashKey(); // where each page was left, for the back button
  addEventListener('hashchange', () => { spots.set(at, lastSpot); at = hashKey(); show(at, { x: clicked ? 0 : spots.get(at) ?? 0 }); clicked = false; });
  const note = () => { if (!document.body.classList.contains('leaving')) lastSpot = here(); };
  addEventListener('scroll', note, { passive: true }); stage.addEventListener('scroll', note, { passive: true });
} else {
  history.scrollRestoration = 'manual';
  addEventListener('popstate', (e) => { show(location.pathname, { x: e.state?.x ?? 0 }).catch(() => location.reload()); });
}
if (PREVIEW) { stage.replaceChildren(await fetchView(hashKey())); const s = stage.querySelector('#side'); if (s) stage.after(s); } else { const s = stage.querySelector('#side'); if (s) stage.after(s); }
dress();
if (!PREVIEW && sessionStorage.getItem('spot')) { const s = +sessionStorage.getItem('spot'); sessionStorage.removeItem('spot'); if (phone.matches) scrollTo(0, s * document.documentElement.scrollHeight); else stage.scrollLeft = target = lastX = s * stage.scrollWidth; }
wakeUp();
phone.addEventListener('change', () => { stage.scrollLeft = 0; target = 0; life.abort(); wakeUp(); });
