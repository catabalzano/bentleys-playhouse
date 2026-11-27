// Press & Media landing page (/media/). Releases: content/press/*.md. Coverage: content/press-coverage.json. Downloads: src/static/press-kit/.
import fs from 'fs';
import path from 'path';
import { ctx, esc, href, asset, tag, breadcrumb, readCollection, readJSON, ROOT, AP_MONTHS } from './core.mjs';
import { icon } from './icons.mjs';
import { releaseHtml } from './press-render.mjs';

const TYPES = { Launch: 'blue', Announcement: 'orange', Partnership: 'violet', Statement: 'gold' };
const PLURAL = { Launch: 'Launches', Announcement: 'Announcements', Partnership: 'Partnerships', Statement: 'Statements' };
const KIT_DIR = path.join(ROOT, 'src/static/press-kit');
const kitFile = (f) => (fs.existsSync(path.join(KIT_DIR, f)) ? href('press-kit/' + f) : '');
const size = (f) => { try { const b = fs.statSync(path.join(KIT_DIR, f)).size; return b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB'; } catch { return ''; } };

const KIT = [
  { t: 'Logos', d: 'Badge and wordmark, for light and dark backgrounds (PNG).', art: 'logos', file: 'bentleys-playhouse-logos.zip' },
  { t: 'Photos', d: 'Photos of Bentley, Cata and our pups, with captions and credits.', art: 'photos', file: 'bentleys-playhouse-photos.zip' },
  { t: 'Founder Bio & Headshot', d: 'Short and long bio of Cata Balzano, plus a headshot.', art: 'founder', file: 'cata-balzano-bio-and-headshot.zip' },
  { t: 'Fact Sheet', d: 'One page: who we are, what we do and how to reach us.', art: 'pdf', label: 'Fact Sheet', file: 'bentleys-playhouse-fact-sheet.pdf' },
  { t: 'Media Kit', d: 'Our full story in six pages.', art: 'pdf', label: 'Media Kit', file: 'bentleys-playhouse-media-kit.pdf' },
  { t: 'Brand Colors & Fonts', d: 'Bright Blue #5271FF, Playhouse Blue #2F45C8, Golden Shadow #FFBD59, Paw Orange #FF914D, Cream Blue #F2F5FF and Ink #1F1D2B. Fonts: Fredoka, Figtree and Caveat.', art: 'colors' },
];

const fmt = (iso) => { const d = new Date(iso + 'T12:00:00'); return [AP_MONTHS[d.getMonth()], String(d.getDate()), String(d.getFullYear())]; };

export function pressReleases() {
  return readCollection('press').filter((r) => r.title && r.date && r.status !== 'draft')
    .map((r) => ({ ...r, type: TYPES[r.type] ? r.type : 'Announcement' }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

const FLAT = {
  calendar: '<rect x="14" y="20" width="72" height="66" rx="12" fill="#5271FF"/><rect x="14" y="20" width="72" height="22" rx="11" fill="#FFBD59"/><rect x="14" y="31" width="72" height="11" fill="#FFBD59"/><rect x="29" y="11" width="9" height="20" rx="4.5" fill="#5271FF"/><rect x="62" y="11" width="9" height="20" rx="4.5" fill="#5271FF"/><g fill="#fff"><circle cx="33" cy="56" r="4.5"/><circle cx="50" cy="56" r="4.5"/><circle cx="67" cy="56" r="4.5"/><circle cx="33" cy="72" r="4.5"/><circle cx="50" cy="72" r="4.5"/></g><circle cx="67" cy="72" r="6" fill="#FFBD59"/>',
  pin: '<ellipse cx="50" cy="90" rx="20" ry="5" fill="#FFBD59"/><path d="M50 88C50 88 20 60 20 39a30 30 0 0 1 60 0c0 21-30 49-30 49z" fill="#FF914D"/><circle cx="50" cy="39" r="13" fill="#FFBD59"/><path d="M31 33a20 20 0 0 1 10-12" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>',
  hand: '<path transform="translate(146 10) scale(0.68)" d="M241 87.1l15 20.7 15-20.7C296 52.5 336.2 32 378.9 32 452.4 32 512 91.6 512 165.1l0 2.6c0 112.2-139.9 242.5-212.9 298.2-12.4 9.4-27.6 14.1-43.1 14.1s-30.8-4.6-43.1-14.1C139.9 410.2 0 279.9 0 167.7l0-2.6C0 91.6 59.6 32 133.1 32 175.8 32 216 52.5 241 87.1z" fill="#FFBD59"/><path d="M216 121q14 -42 56 -49" stroke="#fff" stroke-width="21" stroke-linecap="round" fill="none"/><path d="M40 64c22.1 0 40 17.9 40 40l0 160.2c0 17 6.7 33.3 18.7 45.3l51.1 51.1c8.3 8.3 21.3 9.6 31 3.1 12.9-8.6 14.7-26.9 3.7-37.8-7.3-7.3-23.1-23.1-47.2-47.2-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0c24.1 24.1 39.9 39.9 47.2 47.2l0 0 25.3 25.3c21 21 32.8 49.5 32.8 79.2l0 78.9c0 26.5-21.5 48-48 48l-66.7 0c-17 0-33.3-6.7-45.3-18.7L28.1 393.4C10.1 375.4 0 351 0 325.5L0 104C0 81.9 17.9 64 40 64zm560 0c22.1 0 40 17.9 40 40l0 221.5c0 25.5-10.1 49.9-28.1 67.9L512 493.3c-12 12-28.3 18.7-45.3 18.7L400 512c-26.5 0-48-21.5-48-48l0-78.9c0-29.7 11.8-58.2 32.8-79.2l25.3-25.3 0 0c7.3-7.3 23.1-23.1 47.2-47.2 12.5-12.5 32.8-12.5 45.3 0s12.5 32.8 0 45.3c-24.1 24.1-39.9 39.9-47.2 47.2-11 11-9.2 29.2 3.7 37.8 9.7 6.5 22.7 5.2 31-3.1l51.1-51.1c12-12 18.7-28.3 18.7-45.3L560 104c0-22.1 17.9-40 40-40z" fill="#2F45C8"/>',
  bone: '<circle cx="50" cy="17" r="9" fill="none" stroke="#FFBD59" stroke-width="5"/><rect x="46.5" y="24" width="7" height="24" rx="3.5" fill="#FFBD59"/><g fill="#2F45C8"><circle cx="24" cy="48" r="13"/><circle cx="24" cy="70" r="13"/><circle cx="76" cy="48" r="13"/><circle cx="76" cy="70" r="13"/><rect x="22" y="44" width="56" height="30" rx="8"/></g><rect x="33" y="51" width="34" height="16" rx="8" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="0.1 6" stroke-linecap="round"/>',
};
// The hands in FLAT.hand are from Font Awesome Free (hands-holding-circle), CC BY 4.0, https://fontawesome.com/license/free
const VIEW = { hand: '-10 -81 660 660' };
const flat = (k) => `<svg viewBox="${VIEW[k] || '0 0 100 100'}" width="64" height="64" aria-hidden="true">${k === 'hand' ? '<!-- Hands: Font Awesome Free, CC BY 4.0 -->' : ''}${FLAT[k]}</svg>`;

const FACTS = [
  { ic: 'calendar', fi: 'calendar', k: 'Founded', v: 'Aug. 2022', d: 'It started with Romeo, a French bulldog rescued from a backyard breeder.' },
  { ic: 'map', fi: 'pin', k: 'Home Base', v: 'Miami, Florida', d: 'We help dogs in Miami-Dade and back rescues across South Florida.' },
  { ic: 'hands', fi: 'hand', k: 'Run By', v: 'Volunteers', d: 'Founded and run by Cata Balzano and funded almost entirely by our community.' },
  { ic: 'paw', fi: 'bone', k: 'Named After', v: 'Bentley', d: 'Cata’s French bulldog, our first pup and the face in our logo.' },
];

function kitArt(k) {
  if (k.art === 'logos') return `<div class="mk-art mk-art--logos"><span><img src="${asset('img/logo-badge.png')}" alt=""></span><span class="is-dark"><img src="${asset('img/logo-main-dark.png')}" alt=""></span></div>`;
  if (k.art === 'photos') return `<div class="mk-art mk-art--photos"><img src="${asset('img/bentley-colosseum.jpg')}" alt=""><img src="${asset('img/cata-romeo-bentley.jpg')}" alt=""><img src="${asset('img/kiara-sleeping.jpg')}" alt=""></div>`;
  if (k.art === 'founder') return `<div class="mk-art mk-art--founder"><img src="${asset('img/cata-and-pups.jpg')}" alt=""></div>`;
  if (k.art === 'colors') return `<div class="mk-art mk-art--colors"><i style="background:#5271FF;flex:3"></i><i style="background:#2F45C8;flex:3"></i><i style="background:#FFBD59;flex:2"></i><i style="background:#FF914D;flex:1"></i><i style="background:#F2F5FF;flex:3"></i><i style="background:#1F1D2B;flex:1"></i></div>`;
  return `<div class="mk-art mk-art--pdf"><span class="mk-doc"><b>${k.label}</b><i></i><i></i><i></i><i class="s"></i><em>PDF</em></span></div>`;
}

const dateBlock = (r) => { const [m, d, y] = fmt(r.date); return `<span class="mk-date"><b>${d}</b><span>${m} ${y}</span></span>`; };
const relHref = (r) => href(`media/${r.slug}/`);

function latestCard(r) {
  const [m, d, y] = fmt(r.date);
  return `<article class="mk-latest${r.photo ? '' : ' mk-latest--nophoto'}">
      ${r.photo ? `<a class="mk-latest__img" href="${relHref(r)}" tabindex="-1" aria-hidden="true"><img src="${/^https?:/.test(r.photo) ? r.photo : href(String(r.photo).replace(/^\/+/, ''))}" alt=""></a>` : ''}
      <div class="mk-latest__body">
        <p class="mk-meta">${tag(r.type, TYPES[r.type])} <time datetime="${esc(r.date)}">${m} ${d}, ${y}</time></p>
        <h3 class="mk-latest__h"><a href="${relHref(r)}">${esc(r.title)}</a></h3>
        ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
        <a class="btn btn--primary btn--small" href="${relHref(r)}"><span>Read the Release</span>${icon('arrow', { size: 18 })}</a>
      </div>
      <span class="mk-stamp mk-stamp--card" aria-hidden="true">New</span>
    </article>`;
}

// ---------- one press release page (/media/<slug>/) ----------
export const ABOUT = "Bentley’s Playhouse is a grassroots, volunteer-run dog rescue and advocacy organization founded by Cata Balzano in Miami in August 2022. Rescue. Rehab. Rehome. Repeat. Learn more at bentleysplayhouse.org.";
export const CONTACT = () => ({ name: 'Cata Balzano', role: 'Founder, Bentley’s Playhouse', email: ctx.site.contact.email });
const fileSize = (p) => { try { const b = fs.statSync(path.join(ROOT, 'src', String(p).replace(/^\/+/, ''))).size; return b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB'; } catch { return ''; } };
export function releasePage(r, all) {
  const files = [r.photo, ...(r.gallery || []).map((g) => g && g.image), ...(r.links || []).map((l) => l && l.file)].filter(Boolean);
  const sizes = Object.fromEntries(files.map((f) => [f, fileSize(f)]));
  const img = (p) => (/^https?:/.test(p) ? p : href(String(p).replace(/^\/+/, '')));
  return releaseHtml(r, r.body, {
    img, href, sizes, about: ABOUT, contact: CONTACT(),
    pdfUrl: href(`media/${r.slug}/${r.slug}.pdf`), zipUrl: href(`media/${r.slug}/${r.slug}-photos.zip`),
    pageUrl: ctx.site.siteUrl.replace(/\/$/, '') + `/media/${r.slug}/`,
    more: all.filter((x) => x.slug !== r.slug),
  });
}

export function mediaPage() {
  const s = ctx.site;
  const mail = `mailto:${s.contact.email}?subject=Media%20inquiry`;
  const releases = pressReleases();
  const [latest, ...rest] = releases;
  const types = [...new Set(releases.map((r) => r.type))];
  const coverage = (() => { try { return readJSON('press-coverage.json').filter((c) => c.url && c.title); } catch { return []; } })();
  const all = kitFile('bentleys-playhouse-press-kit.zip');
  const tiles = KIT.filter((k) => !k.file || kitFile(k.file));
  return `
<div class="bp-media">
<section class="page-head mk-head"><div class="wrap">
  ${breadcrumb([['Home', ''], ['Press & Media', '']])}
  <div class="mk-head__grid">
    <div>
      <p>${tag('Press Room', 'blue')}</p>
      <h1 class="page-h">Press &amp; Media</h1>
      <p class="page-lede">Press releases, announcements and resources for journalists covering Bentley’s Playhouse.</p>
      <div class="btn-row">
        <a class="btn btn--primary" href="${esc(mail)}">${icon('mail', { size: 20 })}<span>Media Inquiries</span></a>
        <a class="btn btn--ghost" href="#press-kit">${icon('download', { size: 20 })}<span>Download Press Kit</span></a>
      </div>
    </div>
    <figure class="arch-cover mk-cover"><img src="https://images.unsplash.com/photo-1753685728459-d443fca74862?fm=jpg&q=78&w=1400&fit=max" alt="A smiling woman lying on a bed, photographing her Shiba Inu with a camera" width="1400" height="788" fetchpriority="high"><figcaption>Photo: <a href="https://unsplash.com/photos/rxZzFfhauM8" target="_blank" rel="noopener">Vitaly Gariev / Unsplash</a></figcaption></figure>
</div>
  </div>
</div></section>

<div class="wrap">
  ${latest ? `<section class="mk-sec" aria-labelledby="latest-h">
    <h2 id="latest-h" class="mk-kicker">Latest Release</h2>
    ${latestCard(latest)}
  </section>` : ''}

  <section class="mk-sec" aria-labelledby="rel-h">
    <div class="section-head">
      <h2 id="rel-h" class="section-h">Press Releases</h2>
      ${rest.length >= 4 && types.length > 1 ? `<div class="mk-filters" role="group" aria-label="Filter by type" data-mk-filters>
        <button type="button" class="is-on" aria-pressed="true" data-type="">All</button>${types.map((t) => `<button type="button" aria-pressed="false" data-type="${t}">${PLURAL[t]}</button>`).join('')}
      </div>` : ''}
    </div>
    ${rest.length ? `<ol class="mk-list" role="list">
      ${rest.map((r) => `<li data-type="${r.type}"><a class="mk-row" href="${relHref(r)}">
        ${dateBlock(r)}
        <span class="mk-row__t">${tag(r.type, TYPES[r.type])}<strong>${esc(r.title)}</strong>${r.summary ? `<span>${esc(r.summary)}</span>` : ''}</span>
        <span class="mk-row__go">${icon('arrow', { size: 22 })}</span>
      </a></li>`).join('')}
    </ol>` : latest ? '' : `<div class="mk-empty">
      <span class="mk-stamp mk-stamp--empty" aria-hidden="true">Coming Soon</span>
      <p class="mk-empty__h">Our first press release is on the way.</p>
      <p>Want it the day it’s out? <a href="${esc(mail)}">Email us</a> and we’ll add you to our media list.</p>
    </div>`}
  </section>

  ${coverage.length ? `<section class="mk-sec" aria-labelledby="news-h">
    <h2 id="news-h" class="section-h">In the News</h2>
    <div class="mk-clips">
      ${coverage.map((n, i) => `<a class="mk-clip mk-clip--${i % 3}" href="${esc(n.url)}" target="_blank" rel="noopener"><span class="mk-clip__o">${esc(n.outlet || '')}</span><strong>${esc(n.title)}</strong><span class="mk-clip__d">${n.date ? fmt(n.date).slice(0, 2).join(' ') + ', ' + fmt(n.date)[2] + ' · ' : ''}Read the story ${icon('external', { size: 15 })}<span class="visually-hidden"> (${ctx.t('externalLink')})</span></span></a>`).join('')}
    </div>
  </section>` : ''}

  <section class="mk-sec" aria-labelledby="facts-h">
    <h2 id="facts-h" class="section-h">Bentley’s Playhouse at a Glance</h2>
    <div class="mk-card">
      ${FACTS.map((f) => `<div class="mk-card__row">${flat(f.fi)}<div><span class="mk-card__k">${f.k}</span><strong class="mk-card__v">${f.v}</strong><span class="mk-card__d">${f.d}</span></div></div>`).join('')}
    </div>
  </section>

  <section class="mk-sec mk-contact" aria-labelledby="contact-h">
    <div class="mk-pass">
      <div class="mk-pass__card">
        <span class="mk-pass__slot" aria-hidden="true"></span>
        <div class="mk-pass__hd"><img src="${asset('img/logo-main-dark.png')}" alt=""><span class="mk-pass__press">Press</span><small>Media<br>Credential</small></div>
        <div class="mk-pass__bd">
          <img class="mk-pass__ph" src="${asset('img/cata-and-pups.jpg')}" alt="Cata Balzano">
          <div>
            <span class="mk-pass__k">Media Contact</span>
            <span class="mk-pass__n">Cata Balzano</span>
            <span class="mk-pass__r">Founder, Bentley’s Playhouse</span>
            <a class="mk-pass__e" href="${esc(mail)}">${icon('mail', { size: 16 })} ${esc(s.contact.email)}</a>
            <span class="mk-pass__bc" aria-hidden="true"></span>
          </div>
          <span class="mk-pass__seal" aria-hidden="true">${icon('paw', { size: 22 })}</span>
        </div>
        <div class="mk-pass__strip">All Access · Media</div>
      </div>
    </div>
    <div class="mk-contact__t">
      <h2 id="contact-h" class="section-h">Working on a Story?</h2>
      <p>We’d love to help. Email us with “Media inquiry” in the subject line, your outlet, your deadline and what you need: an interview, photos or background. We usually reply within 24 to 48 hours.</p>
      <div class="btn-row"><a class="btn btn--primary" href="${esc(mail)}">${icon('mail', { size: 20 })}<span>Email Us</span></a></div>
      <p class="mk-urgent">${icon('alert', { size: 20 })} <span><strong>This inbox isn’t for emergencies.</strong> If a dog is hurt or in danger in Miami-Dade, call 311 or 305-468-5900. <a href="${href('get-help/emergency/')}">See what to do if a dog is hurt or in danger</a>.</span></p>
    </div>
  </section>
  <section class="mk-sec" id="press-kit" aria-labelledby="kit-h">
    <div class="section-head">
      <h2 id="kit-h" class="section-h">Press Kit</h2>
      ${all ? `<a class="btn btn--ghost btn--small" href="${all}" download>${icon('download', { size: 18 })}<span>Download Everything (ZIP, ${size('bentleys-playhouse-press-kit.zip')})</span></a>` : ''}
    </div>
    <div class="mk-kit">
      ${tiles.map((k) => `<div class="mk-tile">${kitArt(k)}<h3>${k.t}</h3><p>${k.d}</p>${k.file ? `<a class="mk-dl" href="${kitFile(k.file)}" download>${icon('download', { size: 18 })} <span class="mk-dl__t">Download</span> <span class="mk-dl__s">${k.file.endsWith('.pdf') ? 'PDF' : 'ZIP'}, ${size(k.file)}</span><span class="visually-hidden"> ${k.t}</span></a>` : ''}</div>`).join('')}
    </div>
  </section>
</div>
</div>`;
}
