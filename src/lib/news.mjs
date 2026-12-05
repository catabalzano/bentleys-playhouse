// The Playhouse Post (bentleysplayhouse.org/news/): Bentley's Playhouse's news section.
// Rebuilt Dec. 2026 from the design Cata approved in November (front page "Look B", stitched price-tag sections,
// slash topic tags, "Written by" box, "How we report", the kraft envelope support note and the article rail).
// Stories live in content/news/*.json, writers in content/news-writers/*.json, settings in content/news-settings.json.
// Only stories with status "published" (and a date that has arrived) are built on the live site. Drafts never are.
import fs from 'node:fs';
import path from 'node:path';
import { ctx, ROOT, CONTENT, esc, href, asset, fmtDate, logo, apTitle } from './core.mjs';
import { ico, ART } from './news-icons.mjs';

// ---------- data ----------
const readDir = (dir) => {
  const d = path.join(CONTENT, dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')));
};
export const tagSlug = (t) => String(t).toLowerCase().replace(/&/g, 'and').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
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
const SOC = [['instagram', 'Instagram'], ['threads', 'Threads'], ['tiktok', 'TikTok'], ['website', 'Website']];
const handle = (k, u) => (k === 'website' ? String(u).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : '@' + String(u).replace(/\/$/, '').split('/').pop().replace(/^@/, ''));
function socIcons(w, cls) {
  const s = w.social || {};
  const links = SOC.filter(([k]) => s[k]).map(([k, l]) => `<a class="bp-soc__a" href="${esc(s[k])}" target="_blank" rel="noopener" aria-label="${esc(w.name)} on ${l}" title="${esc(w.name)} on ${l}">${ico(k)}</a>`).join('');
  return links ? `<div class="bp-soc ${cls}">${links}</div>` : '';
}

// The stitched "How we report" box (front page and every article)
function standards(S, cls = '', id = 'bp-std-h') {
  return `<section class="bp-standards ${cls}" aria-labelledby="${id}"><p class="bp-tipbox__k">How we report</p><h2 class="bp-early__h" id="${id}">Verified, Sourced and Corrected</h2><ul>${S.standards.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
}

// The kraft envelope with the letter, Bentley stamp and The Playhouse Post postmark
function support(cls = '') {
  return `<aside class="bp-support ${cls}" aria-label="A note from Bentley's Playhouse"><span class="bp-support__envback" aria-hidden="true">${ART.envback}</span><div class="bp-support__note"><span class="bp-support__stamp" aria-hidden="true"><span><img src="${asset('img/bentley-head.png')}" alt="" width="497" height="574" loading="lazy"></span></span>${ART.post}<p class="bp-support__k">A note from Bentley’s Playhouse</p><h2 class="bp-support__h">Independent journalism <span class="bp-support__mark">depends on you${ART.squig}</span></h2><p class="bp-support__body">The truth reaches the public through independent media <br class="bp-support__br">and the journalists who do the reporting. At Bentley’s Playhouse, <br class="bp-support__br">we provide free, verified news about Miami’s animals, community and beyond. <br class="bp-support__br">Bentley’s Playhouse is volunteer-run. If you find our work useful, <br class="bp-support__br"><span class="bp-support__last">we’d love your support.</span></p><a class="btn btn--primary bp-support__btn" href="${href('donate/')}">${ART.supheart}Support Our Work</a></div><span class="bp-support__env" aria-hidden="true">${ART.env}</span></aside>`;
}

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
  <a class="bp-top__ph" href="${href(route(top))}" tabindex="-1" aria-hidden="true">${top.lead && top.lead.src ? `<img src="${W(top.lead.src, 1200)}" alt="" fetchpriority="high" style="object-position:${esc(top.lead.focus || '50% 50%')}">` : '<span class="bp-top__empty"></span>'}</a>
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
const EMBEDS = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', x: 'X', tiktok: 'TikTok', threads: 'Threads' };
export function embedKind(url) {
  const u = String(url || '');
  if (/youtube\.com|youtu\.be/.test(u)) return 'youtube';
  if (/facebook\.com|fb\.watch/.test(u)) return 'facebook';
  if (/instagram\.com/.test(u)) return 'instagram';
  if (/(twitter|x)\.com\//.test(u)) return 'x';
  if (/tiktok\.com/.test(u)) return 'tiktok';
  if (/threads\.(net|com)/.test(u)) return 'threads';
  return '';
}
// inline text is limited HTML from the editor: <strong>, <em>, <a href>, <br>
const inline = (t = '') => String(t)
  .replace(/<(?!\/?(strong|em|b|i|br|a)(\s|>|\/))[^>]*>/gi, '')
  .replace(/<a\s+href="(https?:\/\/[^"]+)"[^>]*>/gi, '<a href="$1" target="_blank" rel="noopener">');
function figure(b, cls = 'bp-fig') {
  if (!b.src) return '';
  return `<figure class="${cls}${b.narrow ? ' bp-fig--narrow' : ''}"><img src="${W(b.src, 1200)}" srcset="${srcset(b.src)}" sizes="(max-width: 767px) 100vw, 658px" alt="${esc(b.alt || '')}" loading="lazy"${b.focus ? ` style="object-position:${esc(b.focus)}"` : ''}>${caption(b)}</figure>`;
}
const caption = (b) => (b.caption || b.credit ? `<figcaption class="bp-caption">${b.caption ? `<span class="bp-cap__txt">${inline(b.caption)}</span>` : ''}${b.credit ? ` <span class="bp-cap__credit">Photo: ${esc(b.credit)}</span>` : ''}</figcaption>` : '');
function blocksHtml(N, s) {
  let firstP = true;
  return s.blocks.map((b) => {
    switch (b.type) {
      case 'p': {
        if (firstP && b.text) {
          firstP = false;
          const m = /^((?:<[^>]+>)*)([A-Za-z0-9“"‘'])/.exec(b.text);
          if (m) return `<p class="bp-first">${m[1]}<span class="bp-cap">${m[2]}</span>${inline(b.text.slice(m[0].length))}</p>`;
        }
        return `<p>${inline(b.text)}</p>`;
      }
      case 'h2': case 'h3': return `<${b.type}>${esc(b.text)}</${b.type}>`;
      case 'ul': case 'ol': return `<${b.type}>${(b.items || []).map((i) => `<li>${inline(i)}</li>`).join('')}</${b.type}>`;
      case 'quote': return `<blockquote><p>${inline(b.text)}</p>${b.cite ? `<cite>${esc(b.cite)}</cite>` : ''}</blockquote>`;
      case 'note': return `<p class="bp-note"><em>${inline(b.text)}</em></p>`;
      case 'hr': return '<hr>';
      case 'image': return figure(b);
      case 'images': return `<figure class="bp-fig"><div class="bp-two">${(b.images || []).slice(0, 2).map((i) => `<img src="${W(i.src, 800)}" alt="${esc(i.alt || '')}" loading="lazy">`).join('')}</div>${caption(b)}</figure>`;
      case 'embed': {
        const k = embedKind(b.url);
        if (!k) return '';
        return `<figure class="bp-embed"><div data-bp-embed="${k}" data-url="${esc(b.url)}"><a class="bp-embed__ph" href="${esc(b.url)}" target="_blank" rel="noopener">View on ${EMBEDS[k]}</a></div>${b.caption ? `<figcaption class="bp-caption"><span class="bp-cap__txt">${inline(b.caption)}</span></figcaption>` : ''}</figure>`;
      }
      case 'see': {
        const t = N.stories.find((x) => x.slug === b.slug);
        if (!t) return '';
        return `<aside class="bp-see"><span class="bp-see__k">See also</span><div><p class="bp-see__sec">${esc(secOf(N.settings, t.section).label)}</p><a class="bp-see__h" href="${href(route(t))}">${esc(t.title)}</a></div>${t.lead && t.lead.src ? `<a class="bp-see__ph" href="${href(route(t))}" tabindex="-1" aria-hidden="true"><img src="${SQ(t.lead.src, 200, t.lead.focus)}" alt="" width="90" height="90" loading="lazy"></a>` : ''}</aside>`;
      }
      default: return '';
    }
  }).join('\n');
}

// ---------- article ----------
function shareRail(s) {
  const url = `${ctx.site.siteUrl.replace(/\/$/, '')}/${route(s)}`;
  const u = encodeURIComponent(url), t = encodeURIComponent(s.title);
  return `<div class="bp-share" data-bp-share>
  <ul class="bp-share__list">
    <li><a class="bp-share__b" href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener" aria-label="Share on Facebook" title="Share on Facebook">${ico('facebook')}</a></li>
    <li><button type="button" class="bp-share__b" data-bp-copy="Instagram" aria-label="Copy the link to share on Instagram" title="Copy the link to share on Instagram">${ico('instagram')}</button></li>
    <li><button type="button" class="bp-share__b" data-bp-copy="TikTok" aria-label="Copy the link to share on TikTok" title="Copy the link to share on TikTok">${ico('tiktok')}</button></li>
    <li><a class="bp-share__b" href="https://x.com/intent/post?url=${u}&text=${t}" target="_blank" rel="noopener" aria-label="Share on X" title="Share on X">${ico('x')}</a></li>
    <li><a class="bp-share__b" href="https://t.me/share/url?url=${u}&text=${t}" target="_blank" rel="noopener" aria-label="Share on Telegram" title="Share on Telegram">${ico('telegram')}</a></li>
    <li><button type="button" class="bp-share__b" data-bp-more aria-expanded="false" aria-controls="bp-share-more" aria-label="More ways to share" title="More ways to share">${ico('more')}</button></li>
  </ul>
  <div class="bp-share__pop" id="bp-share-more" hidden>
    <a href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener">${ico('whatsapp', 18)}<span>WhatsApp</span></a>
    <a href="mailto:?subject=${t}&amp;body=${u}">${ico('mail', 18)}<span>Email</span></a>
    <button type="button" data-bp-copy="">${ico('link', 18)}<span>Copy link</span></button>
  </div>
  <p class="bp-toast" role="status" aria-live="polite" data-bp-toast></p>
</div>`;
}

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

function writerBox(w) {
  const s = w.social || {};
  const links = SOC.filter(([k]) => s[k]).map(([k, l]) => `<a class="bp-wsoc__a" href="${esc(s[k])}" target="_blank" rel="noopener" aria-label="${k === 'website' ? `${esc(w.name)}’s website` : `${esc(w.name)} on ${l}`}">${ico(k)}<span>${esc(handle(k, s[k]))}</span></a>`).join('');
  return `<section class="bp-writer"><span class="bp-writer__patch">Written by</span>${w.photo ? `<img class="bp-writer__ph" src="${SQ(w.photo, 200, w.photoFocus)}" alt="${esc(w.name)}" width="96" height="96" loading="lazy">` : ''}<div class="bp-writer__txt"><a class="bp-writer__name" href="${href(`news/writers/${w.slug}/`)}">${esc(w.name)}</a><p class="bp-writer__role">${esc(w.role || '')}</p>${w.bio ? `<p class="bp-writer__bio">${esc(w.bio)}</p>` : ''}${links ? `<div class="bp-wsoc">${links}</div>` : ''}</div></section>`;
}

export function articlePage(N, s, events) {
  const S = N.settings;
  const w = N.writers[s.writer] || { slug: 'bentleys-playhouse', name: "Bentley's Playhouse" };
  const L = s.lead || {};
  const lead = L.src ? `<figure class="bp-lead"><img src="${W(L.src, 1200)}" srcset="${srcset(L.src)}" sizes="(max-width: 767px) 100vw, (max-width: 900px) 92vw, 770px" alt="${esc(L.alt || '')}" style="object-position:${esc(L.focus || '50% 50%')};aspect-ratio:${esc(L.ratio || '3 / 2')}" fetchpriority="high">${caption(L)}</figure>` : '';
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
    ${secLink(S, s)}${draftChip(s, true)}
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
    ${kicker ? `<p class="bp-sec">${esc(kicker)}</p>` : ''}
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
    out.push([route(s), opts({ title: s.seo && s.seo.title || s.title, shareTitle: s.title, sharePhoto: s.lead && s.lead.src ? 'assets/img/' + s.lead.src : undefined, ogType: 'article', modified: s.updated || s.date,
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
