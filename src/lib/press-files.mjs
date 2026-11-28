// Build-time files for each press release: a branded PDF of the release and a ZIP of its photos.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import PDFDocument from 'pdfkit';
import { blocks, apDate, fileName, videoKind } from './press-render.mjs';

const FONTS = 'src/assets/fonts/pdf';
const C = { blue: '#2F45C8', bright: '#5271FF', gold: '#FFBD59', ink: '#1F1D2B', muted: '#5B566B', line: '#D9E0F5', beige: '#FAF5EF' };
const plain = (html) => String(html).replace(/<a [^>]*>([^<]*)<\/a>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const local = (ROOT, p) => { if (!p || /^https?:/.test(p)) return null; const f = path.join(ROOT, 'src', String(p).replace(/^\/+/, '')); return fs.existsSync(f) ? f : null; };

export function releasePdf(ROOT, r, { site, url, outFile }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', bufferPages: true, margins: { top: 54, bottom: 60, left: 64, right: 64 }, info: { Title: r.title, Author: "Bentley's Playhouse", Subject: 'Press release' } });
    const out = fs.createWriteStream(outFile);
    out.on('finish', resolve); out.on('error', reject);
    doc.pipe(out);
    const F = (n) => path.join(ROOT, FONTS, n);
    doc.registerFont('H', F('fredoka-latin-700-normal.woff'));
    doc.registerFont('B', F('figtree-latin-400-normal.woff'));
    doc.registerFont('BI', F('figtree-latin-400-italic.woff'));
    doc.registerFont('BB', F('figtree-latin-700-normal.woff'));
    doc.registerFont('K', F('figtree-latin-800-normal.woff'));
    const W = doc.page.width - 128, X = 64;

    // letterhead
    const logo = path.join(ROOT, 'src/assets/img/logo-badge.png');
    if (fs.existsSync(logo)) doc.image(logo, X, 46, { width: 52 });
    doc.font('H').fontSize(15).fillColor(C.ink).text("Bentley's Playhouse", X + 64, 54);
    doc.font('B').fontSize(9).fillColor(C.muted).text('Miami dog rescue · bentleysplayhouse.org · ' + site.contact.email, X + 64, 74);
    doc.moveTo(X, 110).lineTo(X + W, 110).lineWidth(2).strokeColor(C.gold).stroke();
    doc.y = 126;
    doc.font('K').fontSize(8.5).fillColor(C.blue).text(`PRESS RELEASE  ·  ${String(r.type || 'Announcement').toUpperCase()}  ·  FOR IMMEDIATE RELEASE`, X, doc.y, { characterSpacing: 1.2 });
    doc.moveDown(0.3);
    doc.moveDown(0.6).font('H').fontSize(24).fillColor(C.ink).text(r.title || '', { lineGap: 1 });
    if (r.subtitle) doc.moveDown(0.35).font('B').fontSize(13).fillColor(C.muted).text(r.subtitle, { lineGap: 2 });
    doc.moveDown(0.8);

    // lead photo
    const lead = local(ROOT, r.photo);
    if (lead && /\.(jpe?g|png)$/i.test(lead)) {
      try {
        const h = 230; if (doc.y + h > doc.page.height - 80) doc.addPage();
        doc.image(lead, X, doc.y, { fit: [W, h], align: 'center' }); doc.y += h + 6;
        if (r.photoCaption || r.photoCredit) doc.font('BI').fontSize(8.5).fillColor(C.muted).text([r.photoCaption, r.photoCredit && 'Photo: ' + r.photoCredit].filter(Boolean).join('  '), { align: 'left' });
        doc.moveDown(0.8);
      } catch (e) { /* skip images pdfkit can't read */ }
    }

    // body
    const bl = blocks(r.body);
    let pCount = 0, quoted = false;
    const quote = () => {
      if (!r.quote || quoted) return; quoted = true;
      doc.moveDown(0.3);
      const y0 = doc.y;
      doc.font('H').fontSize(14).fillColor(C.blue).text('“' + String(r.quote).replace(/^["“]|["”]$/g, '') + '”', X + 16, y0, { width: W - 16, lineGap: 2 });
      if (r.quoteBy) doc.moveDown(0.25).font('BB').fontSize(10).fillColor(C.ink).text(r.quoteBy + (r.quoteRole ? ', ' : ''), X + 16, doc.y, { continued: !!r.quoteRole }).font('B').fillColor(C.muted).text(r.quoteRole || '');
      doc.rect(X, y0, 4, doc.y - y0).fill(C.gold);
      doc.x = X; doc.moveDown(0.8);
    };
    bl.forEach((b, i) => {
      if (b.t === 'h2' || b.t === 'h3') { doc.moveDown(0.4).font('H').fontSize(b.t === 'h2' ? 15 : 12.5).fillColor(C.ink).text(plain(b.html), X, doc.y, { width: W }); doc.moveDown(0.3); return; }
      if (b.t === 'ul' || b.t === 'ol') { b.items.forEach((it, n) => doc.font('B').fontSize(11).fillColor(C.ink).text((b.t === 'ol' ? n + 1 + '. ' : '•  ') + plain(it), X + 12, doc.y, { width: W - 12, lineGap: 2.5 })); doc.moveDown(0.6); return; }
      const txt = plain(b.html);
      if (i === 0) doc.font('BB').fontSize(11).fillColor(C.ink).text(`${(r.dateline || 'MIAMI').toUpperCase()} (${apDate(r.date)}) — `, X, doc.y, { continued: true, width: W }).font('B').text(txt, { lineGap: 2.5 });
      else doc.font('B').fontSize(11).fillColor(C.ink).text(txt, X, doc.y, { width: W, lineGap: 2.5 });
      doc.moveDown(0.7);
      if (++pCount === 2) quote();
    });
    quote();
    doc.font('K').fontSize(11).fillColor(C.muted).text('###', X, doc.y, { width: W, align: 'center', characterSpacing: 4 });
    doc.moveDown(1);

    // about + contact
    const about = "Bentley's Playhouse is a grassroots, volunteer-run dog rescue and advocacy organization founded by Cata Balzano in Miami in August 2022. Rescue. Rehab. Rehome. Repeat. Learn more at bentleysplayhouse.org.";
    doc.font('K').fontSize(8.5).fillColor(C.muted).text("ABOUT BENTLEY'S PLAYHOUSE", { characterSpacing: 1.2 });
    doc.moveDown(0.25).font('B').fontSize(10).fillColor(C.ink).text(about, { lineGap: 2 });
    doc.moveDown(0.9).font('K').fontSize(8.5).fillColor(C.muted).text('MEDIA CONTACT', { characterSpacing: 1.2 });
    doc.moveDown(0.25).font('BB').fontSize(10).fillColor(C.ink).text(site.contact.email);

    // assets
    const gallery = [].concat(r.photo ? [{ image: r.photo, caption: r.photoCaption, credit: r.photoCredit }] : [], (r.gallery || []).filter((g) => g && g.image && g.image !== r.photo));
    const vids = (r.videos || []).filter((v) => v && v.url), lnks = (r.links || []).filter((l) => l && (l.url || l.file));
    if (gallery.length || vids.length || lnks.length) {
      doc.moveDown(0.9).font('K').fontSize(8.5).fillColor(C.muted).text('ASSETS', { characterSpacing: 1.2 });
      doc.moveDown(0.25).font('B').fontSize(10).fillColor(C.ink).text('Photos, video and files for this release: ' + url + '#assets', { lineGap: 2 });
      gallery.forEach((g) => doc.font('B').fontSize(9.5).fillColor(C.muted).text('•  Photo: ' + [g.caption, g.credit && 'credit ' + g.credit].filter(Boolean).join(', ') + ' (' + fileName(g.image) + ')', { lineGap: 1.5 }));
      vids.forEach((v) => doc.font('B').fontSize(9.5).fillColor(C.muted).text('•  ' + videoKind(v.url) + ' video: ' + [v.caption, v.url].filter(Boolean).join(' · '), { lineGap: 1.5 }));
      lnks.forEach((l) => doc.font('B').fontSize(9.5).fillColor(C.muted).text('•  ' + (l.label || fileName(l.file) || l.url) + ': ' + (l.file ? site.siteUrl.replace(/\/$/, '') + l.file : l.url), { lineGap: 1.5 }));
    }

    // footer on every page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const mb = doc.page.margins.bottom; doc.page.margins.bottom = 0;
      doc.font('B').fontSize(8).fillColor(C.muted).text(`${url}  ·  Page ${i + 1} of ${range.count}`, X, doc.page.height - 40, { width: W, align: 'center', lineBreak: false });
      doc.page.margins.bottom = mb;
    }
    doc.end();
  });
}

// Minimal ZIP writer (files stored with deflate), so a "Download all photos" ZIP needs no extra packages.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function writeZip(entries, outFile) {
  const parts = [], central = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8'), comp = zlib.deflateRawSync(data), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(((2026 - 1980) << 9) | (1 << 5) | 1, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(0, 28);
    parts.push(h, nameBuf, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(((2026 - 1980) << 9) | (1 << 5) | 1, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(offset, 16);
  fs.writeFileSync(outFile, Buffer.concat([...parts, cd, e]));
}

export function releaseZip(ROOT, r, outFile) {
  const imgs = [].concat(r.photo ? [{ image: r.photo, caption: r.photoCaption, credit: r.photoCredit }] : [], (r.gallery || []).filter((g) => g && g.image && g.image !== r.photo));
  const entries = [], lines = [`${r.title}\nPhotos for this press release from Bentley's Playhouse. Please credit as shown.\n`];
  imgs.forEach((g, i) => { const f = local(ROOT, g.image); if (!f) return; const name = `${String(i + 1).padStart(2, '0')}-${fileName(f)}`; entries.push({ name, data: fs.readFileSync(f) }); lines.push(`${name}\n  ${g.caption || ''}${g.credit ? `\n  Credit: ${g.credit}` : ''}\n`); });
  if (!entries.length) return false;
  entries.push({ name: 'captions-and-credits.txt', data: Buffer.from(lines.join('\n'), 'utf8') });
  writeZip(entries, outFile);
  return true;
}
