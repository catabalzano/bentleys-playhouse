// Media & Communications landing page (/media/). Releases: content/press/*.md. Coverage: content/press-coverage.json. Downloads: src/static/press-kit/.
import fs from 'fs';
import path from 'path';
import { ctx, esc, href, asset, tag, breadcrumb, readCollection, readJSON, ROOT, AP_MONTHS } from './core.mjs';
import { icon } from './icons.mjs';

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

const FACTS = [
  ['Founded', 'Aug. 2022'],
  ['Based in', 'Miami, Florida'],
  ['Run by', 'Volunteers'],
  ['Our work', 'Rescue. Rehab. Rehome. Repeat.'],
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
      ${r.photo ? `<a class="mk-latest__img" href="${relHref(r)}" tabindex="-1" aria-hidden="true"><img src="${asset('img/' + r.photo)}" alt=""></a>` : ''}
      <div class="mk-latest__body">
        <p class="mk-meta">${tag(r.type, TYPES[r.type])} <time datetime="${esc(r.date)}">${m} ${d}, ${y}</time></p>
        <h3 class="mk-latest__h"><a href="${relHref(r)}">${esc(r.title)}</a></h3>
        ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
        <a class="btn btn--primary btn--small" href="${relHref(r)}"><span>Read the Release</span>${icon('arrow', { size: 18 })}</a>
      </div>
      <span class="mk-stamp mk-stamp--card" aria-hidden="true">New</span>
    </article>`;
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
  ${breadcrumb([['Home', ''], ['Media & Communications', '']])}
  <div class="mk-head__grid">
    <div>
      <p>${tag('Press Room', 'blue')}</p>
      <h1 class="page-h">Media &amp; Communications</h1>
      <p class="page-lede">Press releases, announcements and resources for journalists covering Bentley’s Playhouse.</p>
      <div class="btn-row">
        <a class="btn btn--primary" href="${esc(mail)}">${icon('mail', { size: 20 })}<span>Media Inquiries</span></a>
        <a class="btn btn--ghost" href="#press-kit">${icon('download', { size: 20 })}<span>Download Press Kit</span></a>
      </div>
    </div>
    <div class="mk-stack" aria-hidden="true">
      <span class="mk-sheet mk-sheet--3"></span><span class="mk-sheet mk-sheet--2"></span>
      <span class="mk-sheet mk-sheet--1"><b>Press Release</b><i></i><i></i><i class="s"></i><i></i><i class="s"></i><em>###</em></span>
      <span class="mk-stamp">For Immediate Release</span>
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

  <section class="mk-sec" id="press-kit" aria-labelledby="kit-h">
    <div class="section-head">
      <h2 id="kit-h" class="section-h">Press Kit</h2>
      ${all ? `<a class="btn btn--ghost btn--small" href="${all}" download>${icon('download', { size: 18 })}<span>Download Everything (ZIP, ${size('bentleys-playhouse-press-kit.zip')})</span></a>` : ''}
    </div>
    <div class="mk-kit">
      ${tiles.map((k) => `<div class="mk-tile">${kitArt(k)}<h3>${k.t}</h3><p>${k.d}</p>${k.file ? `<a class="mk-dl" href="${kitFile(k.file)}" download>${icon('download', { size: 18 })} <span class="mk-dl__t">Download</span> <span class="mk-dl__s">${k.file.endsWith('.pdf') ? 'PDF' : 'ZIP'}, ${size(k.file)}</span><span class="visually-hidden"> ${k.t}</span></a>` : ''}</div>`).join('')}
    </div>
  </section>

  <section class="mk-sec" aria-labelledby="facts-h">
    <h2 id="facts-h" class="section-h">Quick Facts</h2>
    <ul class="mk-facts" role="list">
      ${FACTS.map(([k, v]) => `<li><span>${k}</span><strong>${v}</strong></li>`).join('')}
    </ul>
  </section>

  <section class="mk-sec mk-contact" aria-labelledby="contact-h">
    <div class="mk-pass">
      <span class="mk-pass__clip" aria-hidden="true"></span>
      <div class="mk-pass__top"><span>Press</span><img src="${asset('img/logo-main-dark.png')}" alt=""></div>
      <div class="mk-pass__body">
        <img class="mk-pass__ph" src="${asset('img/cata-and-pups.jpg')}" alt="Cata Balzano">
        <p class="mk-pass__k">Media Contact</p>
        <p class="mk-pass__n">Cata Balzano</p>
        <p class="mk-pass__r">Founder, Bentley’s Playhouse</p>
        <a class="mk-pass__e" href="${esc(mail)}">${icon('mail', { size: 18 })} ${esc(s.contact.email)}</a>
      </div>
      <div class="mk-pass__bar" aria-hidden="true"></div>
    </div>
    <div class="mk-contact__t">
      <h2 id="contact-h" class="section-h">Working on a Story?</h2>
      <p>We’d love to help. Email us with “Media inquiry” in the subject line, your outlet, your deadline and what you need: an interview, photos or background. We usually reply within 24 to 48 hours.</p>
      <div class="btn-row"><a class="btn btn--primary" href="${esc(mail)}">${icon('mail', { size: 20 })}<span>Email Us</span></a></div>
      <p class="mk-urgent">${icon('alert', { size: 20 })} <span><strong>This inbox isn’t for emergencies.</strong> If a dog is hurt or in danger in Miami-Dade, call 311 or 305-468-5900.</span></p>
    </div>
  </section>
</div>
</div>`;
}
