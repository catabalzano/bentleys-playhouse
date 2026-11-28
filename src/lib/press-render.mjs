// Press release renderer, shared by the website build (src/lib/media.mjs) and the admin's Preview button
// (copied to dist/admin/press-render.mjs at build time). No imports, so it runs in Node and in the browser.
//
// Release data (content/press/<slug>.md front matter + Markdown body):
//   title, subtitle, date (YYYY-MM-DD), type (Launch | Announcement | Partnership | Statement), summary, status (published | draft)
//   dateline (default "MIAMI"), photo, photoCaption, photoCredit, photoAlt
//   quote, quoteBy, quoteRole
//   gallery: [{ image, caption, credit }]        → Assets: downloadable photos
//   videos:  [{ url, caption }]                 → Assets: YouTube / Instagram links
//   links:   [{ label, url, file }]             → Assets: extra links and downloads (PDFs etc.)

export const TYPES = { Launch: 'blue', Announcement: 'orange', Partnership: 'violet', Statement: 'gold' };
const MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];

export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function apDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}`;
}
export function dateParts(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? [MONTHS[+m[2] - 1], String(+m[3]), m[1]] : ['', '', ''];
}

// Small, safe Markdown: paragraphs, ## / ### headings, - lists, 1. lists, **bold**, *italic*, [links](https://…).
function inline(s) {
  let t = esc(s);
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|\/[^\s)]*)\)/g, (_, a, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${a}</a>`);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return t;
}
export function blocks(md) {
  const out = [];
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  let para = [], list = null;
  const flushP = () => { if (para.length) out.push({ t: 'p', html: inline(para.join(' ')) }); para = []; };
  const flushL = () => { if (list) out.push(list); list = null; };
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) { flushP(); flushL(); continue; }
    let m;
    if ((m = l.match(/^(#{2,3})\s+(.*)$/))) { flushP(); flushL(); out.push({ t: m[1].length === 2 ? 'h2' : 'h3', html: inline(m[2]) }); continue; }
    if ((m = l.match(/^[-*•]\s+(.*)$/)) || (m = l.match(/^\d+[.)]\s+(.*)$/))) {
      flushP();
      const kind = /^\d/.test(l) ? 'ol' : 'ul';
      if (!list || list.t !== kind) { flushL(); list = { t: kind, items: [] }; }
      list.items.push(inline(m[1])); continue;
    }
    flushL(); para.push(l);
  }
  flushP(); flushL();
  return out;
}
const blockHtml = (b) => (b.t === 'ul' || b.t === 'ol' ? `<${b.t}>${b.items.map((i) => `<li>${i}</li>`).join('')}</${b.t}>` : `<${b.t}>${b.html}</${b.t}>`);

export function ytId(u) { const m = String(u || '').match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([A-Za-z0-9_-]{11})/); return m ? m[1] : ''; }
export const videoKind = (u) => (ytId(u) ? 'YouTube' : /instagram\.com/i.test(u) ? 'Instagram' : 'Video');
export const fileName = (p) => String(p || '').split('/').pop().split('?')[0];

const IC = {
  download: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  link: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  image: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  external: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  file: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/></svg>',
};

/**
 * The release article (everything below the site header).
 * opts: { img(src) → URL, href(path) → URL, pdfUrl, zipUrl, pageUrl, contact: { name, role, email }, about, sizes: { [path]: "2.4 MB" }, more: [{ slug, title, date, type }], preview }
 */
export function releaseHtml(d, body, opts = {}) {
  const img = opts.img || ((s) => s);
  const href = opts.href || ((p) => '/' + p);
  const type = TYPES[d.type] ? d.type : 'Announcement';
  const tag = (label, color) => `<span class="tag${color && color !== 'gold' ? ' tag--' + color : ''}">${esc(label)}</span>`;
  const sizes = opts.sizes || {};
  const contact = opts.contact || {};
  const bl = blocks(body);
  if (bl.length && bl[0].t === 'p') bl[0] = { t: 'p', html: `<strong>${esc((d.dateline || 'MIAMI').toUpperCase())} (${esc(apDate(d.date))}) —</strong> ${bl[0].html}` };
  const quote = d.quote ? `<figure class="rl-quote"><blockquote>“${esc(String(d.quote).replace(/^["“]|["”]$/g, ''))}”</blockquote>${d.quoteBy ? `<figcaption><b>${esc(d.quoteBy)}</b>${d.quoteRole ? ', ' + esc(d.quoteRole) : ''}</figcaption>` : ''}</figure>` : '';
  // the quote goes after the second paragraph (or at the end of a short release)
  let pCount = 0, placed = false;
  const bodyHtml = bl.map((b) => { let h = blockHtml(b); if (b.t === 'p') { pCount++; if (pCount === 2 && quote) { h += quote; placed = true; } } return h; }).join('') + (quote && !placed ? quote : '');

  const gallery = (d.gallery || []).filter((g) => g && g.image);
  const videos = (d.videos || []).filter((v) => v && v.url);
  const links = (d.links || []).filter((l) => l && (l.url || l.file));
  const hasAssets = gallery.length || videos.length || links.length || d.photo;
  const lead = d.photo ? [{ image: d.photo, caption: d.photoCaption, credit: d.photoCredit, lead: true }] : [];
  const photos = lead.concat(gallery.filter((g) => g.image !== d.photo));

  const assetTile = (g) => `<div class="rl-at"><div class="rl-at__th"><img src="${esc(img(g.image))}" alt="${esc(g.caption || '')}" loading="lazy"><span class="rl-at__kind">Photo</span></div><div class="rl-at__bd">${g.caption ? `<span class="rl-at__cap">${esc(g.caption)}</span>` : ''}${g.credit ? `<span class="rl-at__cr">Credit: ${esc(g.credit)}</span>` : ''}<span class="rl-at__mt">${esc([fileName(g.image).split('.').pop().toUpperCase(), sizes[g.image]].filter(Boolean).join(' · '))}</span><a class="rl-at__dl" href="${esc(img(g.image))}" download>${IC.download} Download</a></div></div>`;
  const videoTile = (v) => { const id = ytId(v.url); return `<div class="rl-at"><div class="rl-at__th rl-at__th--video">${id ? `<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy">` : ''}<span class="rl-at__play" aria-hidden="true"></span><span class="rl-at__kind">Video</span></div><div class="rl-at__bd">${v.caption ? `<span class="rl-at__cap">${esc(v.caption)}</span>` : ''}<span class="rl-at__mt">${esc(videoKind(v.url))}</span><a class="rl-at__dl" href="${esc(v.url)}" target="_blank" rel="noopener">${IC.external} Watch on ${esc(videoKind(v.url))}</a></div></div>`; };
  const linkRow = (l) => { const u = l.file ? img(l.file) : l.url; return `<li><a href="${esc(u)}"${l.file ? ' download' : ' target="_blank" rel="noopener"'}>${l.file ? IC.file : IC.link} <span>${esc(l.label || fileName(l.file) || l.url)}</span>${l.file ? `<small>${esc([fileName(l.file).split('.').pop().toUpperCase(), sizes[l.file]].filter(Boolean).join(' · '))}</small>` : ''}</a></li>`; };

  const more = (opts.more || []).slice(0, 2);
  return `<article class="rl">
  <div class="wrap">
    <nav class="breadcrumb rl-crumb" aria-label="Breadcrumb"><a href="${href('')}">Home</a> › <a href="${href('media/')}">Press &amp; Media</a> › <span aria-current="page">Press release</span></nav>
    <div class="rl-top">${tag(type, TYPES[type])}<span class="rl-fir">For Immediate Release</span></div>
    <h1 class="rl-h">${esc(d.title || 'Headline')}</h1>
    ${d.subtitle ? `<p class="rl-sub">${esc(d.subtitle)}</p>` : ''}
    ${d.photo ? `<figure class="rl-hero"><img src="${esc(img(d.photo))}" alt="${esc(d.photoAlt || d.photoCaption || '')}">${d.photoCaption || d.photoCredit ? `<figcaption>${esc(d.photoCaption || '')}${d.photoCredit ? ` <span>Photo: ${esc(d.photoCredit)}</span>` : ''}</figcaption>` : ''}</figure>` : ''}
    <div class="rl-grid">
      <div class="rl-body">
        ${bodyHtml}
        <p class="rl-end" aria-label="End of release">###</p>
        <div class="rl-actions">
          <a class="btn btn--primary" href="${esc(opts.pdfUrl || '#')}" download>${IC.download}<span>Download Release (PDF)</span></a>
          ${hasAssets ? `<a class="btn btn--ghost" href="#assets">${IC.image}<span>Photos &amp; Assets</span></a>` : ''}
          <button class="btn btn--ghost" type="button" data-copy-link="${esc(opts.pageUrl || '')}">${IC.link}<span>Copy Link</span></button>
        </div>
        ${opts.about ? `<section class="rl-about"><h2>About Bentley’s Playhouse</h2><p>${esc(opts.about)}</p></section>` : ''}
      </div>
      <aside class="rl-aside">
        <div class="rl-card"><h2>Media Contact</h2>${contact.email ? `<a class="rl-card__l" href="mailto:${esc(contact.email)}?subject=${encodeURIComponent('Media inquiry: ' + (d.title || ''))}">${IC.mail} ${esc(contact.email)}</a>` : ''}</div>
        <div class="rl-card rl-card--dl"><h2>Download &amp; Share</h2><a class="rl-card__l" href="${esc(opts.pdfUrl || '#')}" download>${IC.download} <span>Release (PDF)</span></a>${opts.zipUrl && photos.length ? `<a class="rl-card__l" href="${esc(opts.zipUrl)}" download>${IC.download} <span>All photos (ZIP)</span></a>` : ''}${hasAssets ? `<a class="rl-card__l" href="#assets">${IC.image} <span>Photos &amp; Assets</span></a>` : ''}<button class="rl-card__l rl-card__btn" type="button" data-copy-link="${esc(opts.pageUrl || '')}">${IC.link} <span>Copy link</span></button></div>
      </aside>
    </div>
    ${hasAssets ? `<section class="rl-assets" id="assets" aria-labelledby="assets-h">
      <div class="rl-assets__h"><h2 id="assets-h">Assets</h2>${opts.zipUrl && photos.length ? `<a class="btn btn--primary btn--small" href="${esc(opts.zipUrl)}" download>${IC.download}<span>Download All Photos (ZIP)</span></a>` : ''}</div>
      <p class="rl-assets__note">Photos, video and files for this release. Free to use with coverage of this story; please credit as shown.</p>
      ${photos.length || videos.length ? `<div class="rl-ag">${photos.map(assetTile).join('')}${videos.map(videoTile).join('')}</div>` : ''}
      ${links.length ? `<h3 class="rl-links-h">Links &amp; Downloads</h3><ul class="rl-links" role="list">${links.map(linkRow).join('')}</ul>` : ''}
    </section>` : ''}
    ${more.length ? `<section class="rl-more"><h2>More Press Releases</h2><div class="rl-mg">${more.map((r) => { const [m, dd, y] = dateParts(r.date); const t = TYPES[r.type] ? r.type : 'Announcement'; return `<a class="rl-mr" href="${href('media/' + r.slug + '/')}"><span class="rl-mr__dt"><b>${dd}</b><span>${m} ${y}</span></span><span>${tag(t, TYPES[t])}<strong>${esc(r.title)}</strong></span></a>`; }).join('')}</div></section>` : ''}
  </div>
</article>`;
}
