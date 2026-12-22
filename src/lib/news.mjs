// The Playhouse Post (bentleysplayhouse.org/news/): Bentley's Playhouse's news section.
// Rebuilt Dec. 2026 from the design Cata approved in November (front page "Look B", stitched price-tag sections,
// slash topic tags, "Written by" box, "How we report", the kraft envelope support note and the article rail).
// Stories live in content/news/*.json, writers in content/news-writers/*.json, settings in content/news-settings.json.
// Only stories with status "published" (and a date that has arrived) are built on the live site. Drafts never are.
import fs from 'node:fs';
import path from 'node:path';
import { ctx, ROOT, CONTENT, esc, href, asset, fmtDate, logo, apTitle } from './core.mjs';
import { ico } from './news-icons.mjs';
import { esc as _esc, inline, caption, blocksHtml as renderBlocks, standards as renderStandards, support as renderSupport, shareRail as renderShare, writerBox as renderWriter, socIcons, leadFigure, FOLLOW } from './news-render.mjs';
export { embedKind, tagSlug } from './news-render.mjs';

// ---------- data ----------
const readDir = (dir) => {
  const d = path.join(CONTENT, dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => ({ slug: f.replace(/\.json$/, ''), ...JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')) }));
};
import { tagSlug } from './news-render.mjs';
const miamiToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

/** Load everything. Live builds keep published stories whose date has arrived; preview builds also show drafts (labeled). */
export function loadNews() {
  const settings = JSON.parse(fs.readFileSync(path.join(CONTENT, 'news-settings.json'), 'utf8'));
  const writers = Object.fromEntries(readDir('news-writers').map((w) => [w.slug, w]));
  const today = miamiToday();
  const all = readDir('news').filter((s) => s.slug && s.title);
  const isLive = (s) => s.status === 'published' && String(s.date || '') <= today;
  const stories = all
    .filter((s) => isLive(s) || (ctx.mode === 'preview' && s.status !== 'archived'))
    .map((s) => ({ ...s, draft: !isLive(s), tags: s.tags || [], blocks: s.blocks || [] }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.title.localeCompare(b.title));
  return { settings, writers, stories };
}

// ---------- photo sizes (made at the end of the build with sharp; see makeNewsSizes) ----------
const jobs = new Map();
const base = (src) => String(src).replace(/^\/?(assets\/)?(img\/)?/, '').replace(/\.[a-z]+$/i, '').replace(/\//g, '-');
const focusXY = (focus) => { const m = /^(\d{1,3})% (\d{1,3})%$/.exec(String(focus || '')); return m ? [+m[1], +m[2]] : [50, 50]; };
function sized(src, kind) {
  const name = `${base(src)}-${kind}.jpg`;
  jobs.set(name, { src: String(src).replace(/^\/?(assets\/)?(img\/)?/, ''), kind });
  return asset('img/news-sizes/' + name);
}
const W = (src, w) => sized(src, 'w' + w);
const SQ = (src, px, focus) => { const [x, y] = focusXY(focus); return sized(src, `sq${px}-${x}-${y}`); };
const srcset = (src) => [400, 800, 1200, 1600, 2400].map((w) => `${W(src, w)} ${w}w`).join(', ');
const R = { W, SQ, srcset, href: (r) => href(r), asset: (p) => asset(p), get siteUrl() { return ctx.site.siteUrl.replace(/\/$/, ''); } };
const standards = (S, cls, id) => renderStandards(S.standards, cls, id);
const support = (cls) => renderSupport(R, cls);
const writerBox = (w) => renderWriter(w, R);
const shareRail = (s) => renderShare(`${R.siteUrl}/${route(s)}`, s.title);
const blocksHtml = (N, s) => renderBlocks(s.blocks, R, (slug) => { const t = N.stories.find((x) => x.slug === slug); return t && { title: t.title, sectionLabel: secOf(N.settings, t.section).label, url: href(route(t)), lead: t.lead }; });

export async function makeNewsSizes(OUT) {
  if (!jobs.size) return;
  let sharp; try { sharp = (await import('sharp')).default; } catch (e) { console.log('News photos: sharp not installed, skipping'); return; }
  const dir = path.join(OUT, 'assets/img/news-sizes');
  fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const [name, j] of jobs) {
    const file = path.join(ROOT, 'src/assets/img', j.src);
    if (!fs.existsSync(file)) { console.warn('  ⚠ news photo missing:', j.src); continue; }
    try {
      let img = sharp(fs.readFileSync(file), { failOn: 'none' }).rotate();
      const w = /^w(\d+)$/.exec(j.kind), sq = /^sq(\d+)-(\d+)-(\d+)$/.exec(j.kind);
      if (w) img = img.resize({ width: +w[1], withoutEnlargement: true });
      else if (sq) {
        const m = await sharp(fs.readFileSync(file)).rotate().toBuffer({ resolveWithObject: true });
        const { width: iw, height: ih } = m.info, side = Math.min(iw, ih);
        const left = Math.round((iw - side) * (+sq[2] / 100)), top = Math.round((ih - side) * (+sq[3] / 100));
        img = sharp(m.data).extract({ left, top, width: side, height: side }).resize(+sq[1], +sq[1]);
      }
      await img.jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(dir, name)); n++;
    } catch (e) { console.warn('  ⚠ news photo failed:', name, e.message); }
  }
  console.log(`News photos: ${n} sizes`);
}

// ---------- small pieces ----------
const route = (s) => `news/${s.slug}/`;
const secOf = (S, id) => (S.sections || []).find((x) => x.id === id) || { id, label: apTitle(String(id || 'News').replace(/-/g, ' ')) };
const secLink = (S, s, cls = 'bp-sec') => { const sec = secOf(S, s.section); return `<a class="${cls}" href="${href(`news/section/${sec.id}/`)}">${esc(sec.label)}</a>`; };
const draftChip = (s, long = false) => (s.draft ? `<span class="bp-draft">${long ? 'Draft · not on the live site' : 'Draft'}</span>` : '');
const byName = (N, s) => esc((N.writers[s.writer] || {}).name || "Bentley's Playhouse");
const first = (name) => String(name).split(' ')[0];
// "More From Bentley's Playhouse": Pawsome Pooches, the Community Calendar and the emergency guide
function helpCards(id = 'bp-help-h') {
  const c = (r, img, sec, h, by) => `<article class="bp-card bp-card--mid"><a class="bp-card__ph" href="${href(r)}" tabindex="-1" aria-hidden="true"><img src="${W('covers/' + img, 800)}" alt="" loading="lazy"></a><div class="bp-card__txt"><span class="bp-card__sec">${sec}</span><h3 class="bp-card__h"><a href="${href(r)}">${h}</a></h3><p class="bp-card__by">${by}</p></div></article>`;
  return `<section class="bp-more bp-more--help" aria-labelledby="${id}"><h2 class="bp-more__k" id="${id}">More From Bentley’s Playhouse</h2><div class="bp-three bp-three--help">${[
    c('pawsome-pooches/', 'adopt-dont-shop.jpg', 'Adopt &amp; Foster', 'Pawsome Pooches', 'Dogs in our community who need a home, updated every week.'),
    c('events/', 'events.jpg', 'Community Calendar', 'Dog Events in South Florida', 'Adoption events, low-cost clinics, pack walks and fundraisers.'),
    c('get-help/emergency/', 'guide-emergency.jpg', 'Get Help', 'A Dog Is Hurt or in Danger', 'Who to call, in what order, and how to stay safe.'),
  ].join('')}</div></section>`;
}

// story cards
function card(N, s, kind = 'mid', { dek = false } = {}) {
  const L = s.lead || {};
  const ph = L.src ? `<a class="bp-card__ph" href="${href(route(s))}" tabindex="-1" aria-hidden="true"><img src="${W(L.src, kind === 'lead' ? 1200 : 800)}" alt="" loading="lazy" style="object-position:${esc(L.focus || '50% 50%')}"></a>` : '';
  return `<article class="bp-card bp-card--${kind}">
  ${ph}
  <div class="bp-card__txt">${secLink(N.settings, s, 'bp-card__sec')}${draftChip(s)}
  <h3 class="bp-card__h"><a href="${href(route(s))}">${esc(s.title)}</a></h3>
  ${dek && s.dek ? `<p class="bp-card__dek">${esc(s.dek)}</p>` : ''}
  <p class="bp-card__by">By <span>${byName(N, s)}</span> · ${fmtDate(s.date)}</p></div>
</article>`;
}

// "What's pawpping?" (most read; the build lists the newest, news.js re-sorts by views). Only with 5+ stories.
function popular(N, except) {
  const list = N.stories.filter((s) => s.slug !== except).slice(0, 5);
  return `<h2 class="bp-rail__k" id="bp-rail-h">What’s pawpping?</h2><ol class="bp-rail__list" data-bp-popular>${list.map((s, i) => `<li class="bp-rail__item"><span class="bp-rail__n" aria-hidden="true">${i + 1}</span><div><a class="bp-rail__h" href="${href(route(s))}">${esc(s.title)}</a><p class="bp-rail__by">By ${byName(N, s)}</p></div>${s.lead && s.lead.src ? `<a class="bp-rail__ph" href="${href(route(s))}" tabindex="-1" aria-hidden="true"><img src="${SQ(s.lead.src, 200, s.lead.focus)}" alt="" width="96" height="96" loading="lazy"></a>` : '<span class="bp-rail__ph"></span>'}</li>`).join('')}</ol>`;
}

// "Coming Up": the next 3 Community Calendar events that start today or later
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function comingUp(events) {
  const today = miamiToday();
  const next = (events || []).filter((e) => e.date >= today).slice(0, 3);
  if (!next.length) return '';
  return `<section class="bp-rbox bp-rbox--events" aria-labelledby="bp-ev-h"><h2 class="bp-rail__k" id="bp-ev-h">Coming Up</h2><ul class="bp-ev__list">${next.map((e) => {
    const d = new Date(e.date + 'T12:00:00');
    const where = [e.venue, e.city].filter(Boolean).join(', ');
    return `<li class="bp-ev"><span class="bp-ev__d" aria-hidden="true"><small>${DOW[d.getDay()]}</small><b>${d.getDate()}</b><small>${MON[d.getMonth()]}</small></span><div><a class="bp-ev__t" href="${href('events/')}">${esc(e.title)}</a><p class="bp-ev__m"><time datetime="${e.date}">${fmtDate(e.date)}</time>${e.time ? ' · ' + esc(e.time) : ''}${where ? '<br>' + esc(where) : ''}</p></div></li>`;
  }).join('')}</ul><a class="bp-rbox__more" href="${href('events/')}">See the Community Calendar <span aria-hidden="true">→</span></a></section>`;
}

// Pet Supermarket monthly Adoption Pawrty card; shows the next date when it's on the Community Calendar
function pawrty(S, events) {
  const P = S.pawrty || {};
  const today = miamiToday();
  const next = (events || []).find((e) => e.date >= today && new RegExp(P.match || 'Pet Supermarket', 'i').test(`${e.title} ${e.venue}`));
  const btn = next
    ? `<a class="bp-rbox__btn" href="${href('events/')}">Next Pawrty: ${fmtDate(next.date)}</a>`
    : `<a class="bp-rbox__btn" href="${esc(ctx.site.social.instagram.url)}" target="_blank" rel="noopener">Follow us for the next date</a>`;
  return `<section class="bp-rbox bp-rbox--partner" aria-labelledby="bp-ps-h"><div class="bp-ps__lock"><img src="${asset('img/logo-main.png')}" alt="Bentley’s Playhouse" width="720" height="714" loading="lazy"><span aria-hidden="true">×</span><img class="bp-ps__logo" src="${asset('img/news/pet-supermarket-logo.png')}" alt="Pet Supermarket" width="818" height="216" loading="lazy"></div><p class="bp-ps__k">In pawrtnership</p><h2 class="bp-ps__h" id="bp-ps-h">Monthly Adoption Pawrty</h2><p class="bp-ps__b">Local rescues bring adoptable dogs and cats to Pet Supermarket every month. Come meet them, and you might go home with a new family member.</p><p class="bp-ps__w"><b>${esc(P.store)}</b><br>${esc(P.address)}<br>${esc(P.hours)}</p>${btn}</section>`;
}

function rail(N, events, except) {
  const pop = N.stories.length >= 5 ? `<section class="bp-rbox" aria-labelledby="bp-rail-h">${popular(N, except)}</section>` : '';
  return `<aside class="bp-rail" aria-label="More from Bentley’s Playhouse"><div class="bp-rail__in">${pop}${comingUp(events)}${pawrty(N.settings, events)}</div></aside>`;
}

const sectionNav = (N, current, cls = 'bp-list__nav bp-mast__nav', label = 'Playhouse Post sections') => {
  const used = N.settings.sections.filter((x) => N.stories.some((s) => s.section === x.id));
  if (!used.length) return '';
  return `<nav class="${cls}" aria-label="${label}"><a href="${href('news/')}"${current ? '' : ' aria-current="page"'}>All</a>${used.map((x) => `<a href="${href(`news/section/${x.id}/`)}"${current === x.id ? ' aria-current="page"' : ''}>${esc(x.label)}</a>`).join('')}</nav>`;
};

// ---------- front page ----------
export function frontPage(N, events) {
  const S = N.settings;
  const [top, ...rest] = N.stories;
  const early = N.stories.length < 5;
  const tip = `<p class="bp-top__tip"><span class="bp-tipbox__k">Have a tip?</span>Tell us about an animal in danger or a story we should look into. <a href="${href('submit-a-tip/')}">Submit a tip</a></p>`;
  const topHtml = top ? `<section class="bp-top" aria-label="Top story">
  <a class="bp-top__ph" href="${href(route(top))}" tabindex="-1" aria-hidden="true">${top.lead && top.lead.src ? `<img src="${W(top.lead.src, 1200)}" alt="" fetchpriority="high" style="object-position:${esc(top.lead.focus || '50% 50%')}">${top.lead.inset ? `<img class="bp-lead__inset" src="${W(top.lead.inset, 600)}" alt="" style="object-position:${esc(top.lead.insetFocus || '50% 50%')}">` : ''}` : '<span class="bp-top__empty"></span>'}</a>
  <div class="bp-top__txt">
    ${secLink(S, top)}${draftChip(top)}
    <h2 class="bp-top__h"><a href="${href(route(top))}">${esc(top.title)}</a></h2>
    ${top.dek ? `<p class="bp-top__dek">${esc(top.dek)}</p>` : ''}
    <p class="bp-card__by">By <span>${byName(N, top)}</span> · ${fmtDate(top.date)}</p>
    ${tip}
  </div>
</section>` : `<section class="bp-top bp-top--none" aria-label="Top story">
  <div class="bp-top__txt">
    <h2 class="bp-top__h">The first stories are on their way.</h2>
    <p class="bp-top__dek">Verified news about animals in Miami-Dade, Broward and Palm Beach, from Bentley’s Playhouse.</p>
    ${tip}
  </div>
</section>`;
  let middle;
  if (early) {
    middle = `${rest.length ? `<div class="bp-three">${rest.map((s) => card(N, s)).join('')}</div>` : ''}
  <div class="bp-early">
    ${standards(S)}
  </div>
  ${support('bp-support--front')}`;
  } else {
    const three = rest.slice(0, 3), latest = rest.slice(3, 13);
    const rows = S.sections.map((x) => {
      const list = N.stories.filter((s) => s.section === x.id).slice(0, 4);
      if (!list.length) return '';
      return `<section class="bp-row" aria-labelledby="bp-row-${x.id}"><div class="bp-row__head"><p class="bp-row__k">Section</p><h2 class="bp-row__h" id="bp-row-${x.id}">${esc(x.label)}</h2><a class="bp-row__all" href="${href(`news/section/${x.id}/`)}">All ${esc(x.label)}</a></div><div class="bp-more__grid">${list.map((s) => card(N, s)).join('')}</div></section>`;
    }).join('');
    middle = `<div class="bp-three">${three.map((s) => card(N, s)).join('')}</div>
  <div class="bp-cols bp-front__cols"><div class="bp-main"><h2 class="bp-front__h">The Latest</h2><div class="bp-latest">${latest.map((s) => card(N, s, 'row', { dek: true })).join('')}</div></div>${rail(N, events)}</div>
  ${rows}
  ${standards(S, 'bp-standards--article')}
  ${support('bp-support--front')}`;
  }
  return `<div class="bp-news"><div class="bp-page bp-front${early ? ' bp-front--early' : ''}">
  <header class="bp-mast">
    <h1 class="bp-mast__h">${esc(S.name)}</h1>
    <div class="bp-mast__bar"><span data-bp-today>${todayLong()}</span><span>${esc(S.tagline)}</span><span>${esc(S.region)}</span></div>
    ${sectionNav(N, '')}
  </header>
  ${topHtml}
  ${middle}
  ${helpCards()}
</div></div>`;
}
function todayLong() {
  const p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  const M = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  return `${p.weekday}, ${M[+p.month - 1]} ${+p.day}, ${p.year}`;
}

// ---------- article blocks ----------
// ---------- article ----------
function writerCard(N, s, w) {
  const top = N.stories.filter((x) => x.writer === w.slug).slice(0, 3);
  return `<div class="bp-wcard" id="bp-wcard-${w.slug}" role="dialog" aria-label="About ${esc(w.name)}" tabindex="-1" hidden>
  <div class="bp-wcard__top">
    ${w.photo ? `<img class="bp-wcard__ph" src="${SQ(w.photo, 200, w.photoFocus)}" alt="${esc(w.name)}" width="72" height="72" loading="lazy">` : ''}
    <div><a class="bp-wcard__name" href="${href(`news/writers/${w.slug}/`)}">${esc(w.name)}</a><p class="bp-wcard__role">${esc(w.role || '')}</p>${socIcons(w, 'bp-soc--card')}</div>
  </div>
  <p class="bp-wcard__k">${esc(first(w.name))}’s top stories</p><ol class="bp-wcard__list" data-bp-top="${w.slug}">${top.map((x) => `<li><a href="${href(route(x))}">${esc(x.title)}</a></li>`).join('')}</ol>
  <a class="bp-wcard__all" href="${href(`news/writers/${w.slug}/`)}">View all</a>
</div>`;
}

export function articlePage(N, s, events) {
  const S = N.settings;
  const w = N.writers[s.writer] || { slug: 'bentleys-playhouse', name: "Bentley's Playhouse" };
  const L = s.lead || {};
  const lead = leadFigure(L, R);
  const more = N.stories.filter((x) => x.slug !== s.slug && x.section === s.section).slice(0, 3);
  return `<div class="bp-news">
<div class="bp-bar" data-bp-bar aria-hidden="true">
  <a class="bp-bar__logo" href="${href('news/')}" tabindex="-1">${logo('bp-bar__img', { alt: '' })}<span class="visually-hidden">${esc(S.name)}</span></a>
  <p class="bp-bar__now"><span class="bp-bar__k">Now reading</span><span class="bp-bar__t">${esc(s.title)}</span></p>
  <button type="button" class="bp-bar__search" data-bp-search tabindex="-1" aria-label="Search the site">${ico('search', 22)}</button>
</div>
<div class="bp-page">
<article class="bp-article">
  <header class="bp-head">
    <div class="bp-head__top"><a class="bp-home" href="${href('news/')}" aria-label="Back to ${esc(S.name)}"><span class="bp-home__arrow" aria-hidden="true">←</span>Back</a><span class="bp-home__sep" aria-hidden="true"></span>${secLink(S, s)}${draftChip(s, true)}</div>
    <h1 class="bp-h1">${esc(s.title)}</h1>
    ${s.dek ? `<p class="bp-dek">${esc(s.dek)}</p>` : ''}
    <div class="bp-byrow"><p class="bp-by">By <span class="bp-by__w"><a class="bp-by__name" href="${href(`news/writers/${w.slug}/`)}">${esc(w.name)}</a><button type="button" class="bp-heart" aria-label="More about ${esc(w.name)}" aria-expanded="false" aria-controls="bp-wcard-${w.slug}" data-bp-heart>${ico('heart', 12)}</button></span><span class="bp-by__dot" aria-hidden="true">·</span><time datetime="${s.date}">${fmtDate(s.date)}</time>${s.updated ? ` <span class="bp-by__dot" aria-hidden="true">·</span>Updated <time datetime="${s.updated}">${fmtDate(s.updated)}</time>` : ''}</p>${writerCard(N, s, w)}</div>
  </header>
  <div class="bp-cols">
    <div class="bp-main">
      ${lead}
      <div class="bp-read">
        ${shareRail(s)}
        <div class="bp-body" data-bp-body>
${blocksHtml(N, s)}
${s.correction ? `<p class="bp-note"><em><strong>Correction:</strong> ${inline(s.correction)}</em></p>` : ''}
${FOLLOW}
        </div>
      </div>
      <footer class="bp-foot">
        ${s.tags.length ? `<div class="bp-tags"><span class="bp-tags__k">Read more about:</span><ul>${s.tags.map((t) => `<li><a href="${href(`news/tag/${tagSlug(t)}/`)}">${esc(t)}</a></li>`).join('')}</ul></div>` : ''}
        ${writerBox(w)}
      </footer>
    </div>
    ${rail(N, events, s.slug)}
  </div>
  ${standards(S, 'bp-standards--article', 'bp-std-h-bpstandardsarticle')}
  ${support()}
</article>
${helpCards('bp-help-h-a')}
${more.length ? `<section class="bp-more" aria-labelledby="bp-more-h"><h2 class="bp-more__k" id="bp-more-h">More in ${esc(secOf(S, s.section).label)}</h2><div class="bp-three">${more.map((x) => card(N, x)).join('')}</div></section>` : ''}
</div>
</div>`;
}

// ---------- lists: section, topic tag, writer ----------
export function listPage(N, { kicker = '', title, list, nav = '', writer = null, events }) {
  const w = writer;
  return `<div class="bp-news"><div class="bp-page bp-list">
  <header class="bp-list__head">
    ${kicker ? (kicker === N.settings.name ? `<p class="bp-sec"><a class="bp-home" href="${href('news/')}">${esc(kicker)}</a></p>` : `<p class="bp-sec">${esc(kicker)}</p>`) : ''}
    ${w && w.photo ? `<img class="bp-list__wph" src="${SQ(w.photo, 400, w.photoFocus)}" alt="${esc(w.name)}" width="120" height="120">` : ''}
    <h1 class="bp-list__h">${esc(title)}</h1>
    ${w ? `<p class="bp-writer__role">${esc(w.role || '')}</p>${w.bio ? `<p class="bp-dek">${esc(w.bio)}</p>` : ''}${socIcons(w, 'bp-soc--box')}` : ''}
    ${nav}
  </header>
  <div class="bp-cols"><div class="bp-main">${list.length ? card(N, list[0], 'lead', { dek: true }) + (list.length > 1 ? `<div class="bp-list__grid">${list.slice(1).map((s) => card(N, s)).join('')}</div>` : '') : '<p class="bp-list__empty">No stories here yet.</p>'}</div>${rail(N, events)}</div>
</div></div>`;
}

// ---------- routes ----------
/** Every page of The Playhouse Post, as [route, emit options]. */
export function newsRoutes(N, events) {
  const S = N.settings, out = [];
  const opts = (o) => ({ bodyClass: 'is-news', styles: ['css/news.css'], scripts: ['js/news.js'], shareKicker: S.name, ...o });
  out.push(['news/', opts({ title: S.name, seoTitle: `${S.name}: Miami Animal News`, description: S.description, body: () => frontPage(N, events) })]);
  for (const s of N.stories) {
    out.push([route(s), opts({ title: s.seo && s.seo.title || s.title, shareTitle: s.title, sharePhoto: s.lead && s.lead.src ? 'assets/img/' + String(s.lead.src).replace(/^\/?(assets\/)?(img\/)?/, '') : undefined, shareLayout: 'photo-label', shareFocus: (s.lead && s.lead.focus) || '50% 50%', ogType: 'article', modified: s.updated || s.date,
      description: s.seo && s.seo.description || s.dek || s.title, noindex: s.draft, body: () => articlePage(N, s, events) })]);
  }
  for (const x of S.sections) {
    const list = N.stories.filter((s) => s.section === x.id);
    if (!list.length) continue;
    out.push([`news/section/${x.id}/`, opts({ title: `${x.label} · ${S.name}`, description: `${x.label}: verified news about animals in South Florida from Bentley's Playhouse.`, body: () => listPage(N, { kicker: S.name, title: x.label, list, nav: sectionNav(N, x.id, 'bp-list__nav', 'News sections'), events }) })]);
  }
  const tags = new Map();
  for (const s of N.stories) for (const t of s.tags) { const k = tagSlug(t); if (!tags.has(k)) tags.set(k, { label: t, list: [] }); tags.get(k).list.push(s); }
  for (const [k, t] of tags) out.push([`news/tag/${k}/`, opts({ title: `${t.label} · ${S.name}`, description: `Stories about ${t.label} from ${S.name}, Bentley's Playhouse's news section.`, body: () => listPage(N, { kicker: 'Read more about', title: t.label, list: t.list, events }) })]);
  for (const w of Object.values(N.writers)) {
    const list = N.stories.filter((s) => s.writer === w.slug);
    if (!list.length) continue;
    out.push([`news/writers/${w.slug}/`, opts({ title: `${w.name} · ${S.name}`, description: w.bio || `Stories by ${w.name}.`, sharePhoto: w.photo ? 'assets/img/' + w.photo : undefined, body: () => listPage(N, { title: w.name, list, writer: w, events }) })]);
  }
  return out;
}

/** news/stories.json: the published list news.js uses for the most-read rail. */
export function storiesJson(N) {
  for (const s of N.stories) if (!s.draft && s.lead && s.lead.src) SQ(s.lead.src, 200, s.lead.focus);
  return JSON.stringify(N.stories.filter((s) => !s.draft).map((s) => ({ slug: s.slug, title: s.title, by: (N.writers[s.writer] || {}).name || "Bentley's Playhouse", url: '/' + route(s), ph: s.lead && s.lead.src ? `/assets/img/news-sizes/${base(s.lead.src)}-sq200-${focusXY(s.lead.focus).join('-')}.jpg` : '' })));
}
