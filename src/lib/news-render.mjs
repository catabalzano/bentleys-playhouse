// The Playhouse Post: the article pieces shared by the site build (src/lib/news.mjs) and the admin's Preview button.
// No Node imports here, so the browser can load it too (the build copies it to admin/news-render.mjs with news-icons.mjs).
// R = { W(src, width), SQ(src, px, focus), srcset(src), href(route), asset(path), siteUrl }
import { ico, ART } from './news-icons.mjs';

export const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
export function apDate(iso) {
  if (!iso) return '';
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
  return isNaN(d) ? String(iso) : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
export const tagSlug = (t) => String(t).toLowerCase().replace(/&/g, 'and').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Call to action under every article (Cata, Dec. 13, 2026). */
export const FOLLOW = '<p class="bp-follow">Follow us on Instagram <a href="https://www.instagram.com/bentleysplayhouse/" target="_blank" rel="noopener">@bentleysplayhouse</a></p>';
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
// inline text from the editor: limited HTML (<strong>, <em>, <a href>, <br>)
export const inline = (t = '') => String(t)
  .replace(/<(?!\/?(strong|em|b|i|br|a)(\s|>|\/))[^>]*>/gi, '')
  .replace(/<a\s+href="(https?:\/\/[^"]+)"[^>]*>/gi, '<a href="$1" target="_blank" rel="noopener">');

export const caption = (b) => (b.caption || b.credit ? `<figcaption class="bp-caption">${b.caption ? `<span class="bp-cap__txt">${inline(b.caption)}</span>` : ''}${b.credit ? ` <span class="bp-cap__credit">Photo: ${esc(b.credit)}</span>` : ''}</figcaption>` : '');
function figure(b, R) {
  if (!b.src) return '';
  return `<figure class="bp-fig${b.narrow ? ' bp-fig--narrow' : ''}"><img src="${R.W(b.src, 1200)}" srcset="${R.srcset(b.src)}" sizes="(max-width: 767px) 100vw, 658px" alt="${esc(b.alt || '')}" loading="lazy"${b.focus ? ` style="object-position:${esc(b.focus)}"` : ''}>${caption(b)}</figure>`;
}

/** The story body. findStory(slug) → { title, sectionLabel, url, lead } for "See also" boxes. */
export function blocksHtml(blocks, R, findStory = () => null) {
  let firstP = true;
  return (blocks || []).map((b) => {
    switch (b.type) {
      case 'p': {
        if (!b.text) return '';
        if (firstP) {
          firstP = false;
          const m = /^((?:<[^>]+>)*)([A-Za-z0-9“"‘'])/.exec(b.text);
          if (m) return `<p class="bp-first">${m[1]}<span class="bp-cap">${m[2]}</span>${inline(b.text.slice(m[0].length))}</p>`;
        }
        return `<p>${inline(b.text)}</p>`;
      }
      case 'h2': case 'h3': return b.text ? `<${b.type}>${esc(b.text)}</${b.type}>` : '';
      case 'ul': case 'ol': return `<${b.type}>${(b.items || []).filter(Boolean).map((i) => `<li>${inline(i)}</li>`).join('')}</${b.type}>`;
      case 'quote': return b.text ? `<blockquote><p>${inline(b.text)}</p>${b.cite ? `<cite>${esc(b.cite)}</cite>` : ''}</blockquote>` : '';
      case 'note': return b.text ? `<p class="bp-note"><em>${inline(b.text)}</em></p>` : '';
      case 'hr': return '<hr>';
      case 'image': return figure(b, R);
      case 'images': return `<figure class="bp-fig"><div class="bp-two">${(b.images || []).filter((i) => i && i.src).slice(0, 2).map((i) => `<img src="${R.W(i.src, 800)}" alt="${esc(i.alt || '')}" loading="lazy">`).join('')}</div>${caption(b)}</figure>`;
      case 'embed': {
        const k = embedKind(b.url);
        if (!k) return '';
        return `<figure class="bp-embed"><div data-bp-embed="${k}" data-url="${esc(b.url)}"><a class="bp-embed__ph" href="${esc(b.url)}" target="_blank" rel="noopener">View on ${EMBEDS[k]}</a></div>${b.caption ? `<figcaption class="bp-caption"><span class="bp-cap__txt">${inline(b.caption)}</span></figcaption>` : ''}</figure>`;
      }
      case 'see': {
        const t = findStory(b.slug);
        if (!t) return '';
        return `<aside class="bp-see"><span class="bp-see__k">See also</span><div><p class="bp-see__sec">${esc(t.sectionLabel)}</p><a class="bp-see__h" href="${t.url}">${esc(t.title)}</a></div>${t.lead && t.lead.src ? `<a class="bp-see__ph" href="${t.url}" tabindex="-1" aria-hidden="true"><img src="${R.SQ(t.lead.src, 200, t.lead.focus)}" alt="" width="90" height="90" loading="lazy"></a>` : ''}</aside>`;
      }
      default: return '';
    }
  }).join('\n');
}

export const SOC = [['instagram', 'Instagram'], ['threads', 'Threads'], ['tiktok', 'TikTok'], ['website', 'Website']];
export const handle = (k, u) => (k === 'website' ? String(u).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : '@' + String(u).replace(/\/$/, '').split('/').pop().replace(/^@/, ''));
export function socIcons(w, cls) {
  const s = w.social || {};
  const links = SOC.filter(([k]) => s[k]).map(([k, l]) => `<a class="bp-soc__a" href="${esc(s[k])}" target="_blank" rel="noopener" aria-label="${esc(w.name)} on ${l}" title="${esc(w.name)} on ${l}">${ico(k)}</a>`).join('');
  return links ? `<div class="bp-soc ${cls}">${links}</div>` : '';
}

// The "Written by" box at the end of every story
export function writerBox(w, R) {
  const s = w.social || {};
  const links = SOC.filter(([k]) => s[k]).map(([k, l]) => `<a class="bp-wsoc__a" href="${esc(s[k])}" target="_blank" rel="noopener" aria-label="${k === 'website' ? `${esc(w.name)}’s website` : `${esc(w.name)} on ${l}`}">${ico(k)}<span>${esc(handle(k, s[k]))}</span></a>`).join('');
  return `<section class="bp-writer"><span class="bp-writer__patch">Written by</span>${w.photo ? `<img class="bp-writer__ph" src="${R.SQ(w.photo, 200, w.photoFocus)}" alt="${esc(w.name)}" width="96" height="96" loading="lazy">` : ''}<div class="bp-writer__txt"><a class="bp-writer__name" href="${R.href(`news/writers/${w.slug}/`)}">${esc(w.name)}</a><p class="bp-writer__role">${esc(w.role || '')}</p>${w.bio ? `<p class="bp-writer__bio">${esc(w.bio)}</p>` : ''}${links ? `<div class="bp-wsoc">${links}</div>` : ''}</div></section>`;
}

// The stitched "How we report" box (front page and every article)
export function standards(list, cls = '', id = 'bp-std-h') {
  return `<section class="bp-standards ${cls}" aria-labelledby="${id}"><p class="bp-tipbox__k">How we report</p><h2 class="bp-early__h" id="${id}">Verified, Sourced and Corrected</h2><ul>${(list || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
}

// The kraft envelope with the letter, Bentley stamp and The Playhouse Post postmark
export function support(R, cls = '') {
  return `<aside class="bp-support ${cls}" aria-label="A note from Bentley's Playhouse"><span class="bp-support__envback" aria-hidden="true">${ART.envback}</span><div class="bp-support__note"><span class="bp-support__stamp" aria-hidden="true"><span><img src="${R.asset('img/bentley-head.png')}" alt="" width="497" height="574" loading="lazy"></span></span>${ART.post}<p class="bp-support__k">A note from Bentley’s Playhouse</p><h2 class="bp-support__h">Independent journalism <span class="bp-support__mark">depends on you${ART.squig}</span></h2><p class="bp-support__body">The truth reaches the public through independent media <br class="bp-support__br">and the journalists who do the reporting. At Bentley’s Playhouse, <br class="bp-support__br">we provide free, verified news about Miami’s animals, community and beyond. <br class="bp-support__br">Bentley’s Playhouse is volunteer-run. If you find our work useful, <br class="bp-support__br"><span class="bp-support__last">we’d love your support.</span></p><a class="btn btn--primary bp-support__btn" href="${R.href('donate/')}">${ART.supheart}Support Our Work</a></div><span class="bp-support__env" aria-hidden="true">${ART.env}</span></aside>`;
}

export function shareRail(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title);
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

export function leadFigure(L, R) {
  if (!(L && L.src)) return '';
  // Optional round inset photo in the top-right corner of the lead (white ring + gold offset shadow).
  const inset = L.inset ? `<img class="bp-lead__inset" src="${R.W(L.inset, 600)}" alt="${esc(L.insetAlt || '')}" style="object-position:${esc(L.insetFocus || '50% 50%')}" loading="eager">` : '';
  const credit = [L.credit, L.inset && L.insetCredit ? `circle photo: ${L.insetCredit}` : ''].filter(Boolean).join('; ');
  return `<figure class="bp-lead"><div class="bp-lead__wrap"><img src="${R.W(L.src, 1200)}" srcset="${R.srcset(L.src)}" sizes="(max-width: 767px) 100vw, (max-width: 900px) 92vw, 770px" alt="${esc(L.alt || '')}" style="object-position:${esc(L.focus || '50% 50%')};aspect-ratio:${esc(L.ratio || '3 / 2')}" fetchpriority="high">${inset}</div>${caption({ caption: L.caption, credit })}</figure>`;
}

/** The story itself (headline to the writer box), for the admin preview. The site build uses the same pieces. */
export function previewArticle(s, w, settings, R) {
  const sec = (settings.sections || []).find((x) => x.id === s.section) || { label: s.section || 'News' };
  w = w || { slug: 'bentleys-playhouse', name: "Bentley's Playhouse" };
  const url = `${R.siteUrl}/news/${s.slug || 'preview'}/`;
  return `<div class="bp-news" data-bp-preview><div class="bp-page"><article class="bp-article">
  <header class="bp-head">
    <div class="bp-head__top"><a class="bp-home" href="#" aria-label="Back to ${esc(settings.name || 'The Playhouse Post')}"><span class="bp-home__arrow" aria-hidden="true">←</span>Back</a><span class="bp-home__sep" aria-hidden="true"></span><span class="bp-sec">${esc(sec.label)}</span>${s.status !== 'published' ? '<span class="bp-draft">Draft · not on the live site</span>' : ''}</div>
    <h1 class="bp-h1">${esc(s.title || 'Headline goes here')}</h1>
    ${s.dek ? `<p class="bp-dek">${esc(s.dek)}</p>` : ''}
    <div class="bp-byrow"><p class="bp-by">By <span class="bp-by__w"><a class="bp-by__name" href="#">${esc(w.name)}</a></span><span class="bp-by__dot" aria-hidden="true">·</span><time datetime="${esc(s.date || '')}">${apDate(s.date)}</time></p></div>
  </header>
  <div class="bp-cols"><div class="bp-main">
    ${leadFigure(s.lead, R)}
    <div class="bp-read">${shareRail(url, s.title || '')}<div class="bp-body" data-bp-body>${blocksHtml(s.blocks, R)}${s.correction ? `<p class="bp-note"><em><strong>Correction:</strong> ${inline(s.correction)}</em></p>` : ''}${FOLLOW}</div></div>
    <footer class="bp-foot">${(s.tags || []).length ? `<div class="bp-tags"><span class="bp-tags__k">Read more about:</span><ul>${s.tags.map((t) => `<li><a href="#">${esc(t)}</a></li>`).join('')}</ul></div>` : ''}${w.name ? writerBox(w, R) : ''}</footer>
  </div></div>
  ${standards(settings.standards, 'bp-standards--article', 'bp-std-h-p')}
  ${support(R)}
</article></div></div>`;
}
