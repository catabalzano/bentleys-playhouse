// Pawsome Pooches: connecting people, rescues and the folks who list pups.
//
//  POST /interest            public: "I want to adopt" form on a pup's page → admin inbox + emails
//                             (to the person, and to the rescue + whoever listed the pup, if they agreed)
//  POST /adopted             public, with the private code from the "listing is live" email:
//                             marks the pup adopted on the site and tells us in the admin inbox
//  cron (every 5 minutes)    sends "your listing is live" emails once the new listing page is online
//  GET /still-available      from the monthly check-in email: the lister confirms the pup is still looking
//  cron (every 20 minutes)   once a month (first Monday, after 2 p.m. Miami time) emails every lister to ask if their pup is still available
import { githubToken, commitFiles, parseMd, stringifyMd, sessionUser } from './admin.js';
import { sendMail, pupsIndex, adoptToken, adoptLink, interestToAdopter, interestToRescue, listingApproved, submissionReceived, stillAvailableCheck } from './mail.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (msg, status = 400) => Object.assign(new Error(msg), { publicMessage: msg, status });
const clean = (v, max = 300) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (v, max = 2000) => String(v == null ? '' : v).replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const newId = () => new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + crypto.randomUUID().slice(0, 8);
async function sha256(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
/** Only the Story images that are really online (an image that isn't there shows as broken in the email). */
async function onlineStories(stories) {
  const out = [];
  for (const st of stories || []) if (await fetch(st.url, { method: 'HEAD', cf: { cacheTtl: 0 } }).then((r) => r.ok).catch(() => false)) out.push(st);
  return out;
}
const site = (env) => (env.SITE_URL || 'https://bentleysplayhouse.org').replace(/\/$/, '');
async function turnstileOk(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(token), remoteip: ip }) }).then((r) => r.json()).catch(() => ({}));
  return !!v.success;
}
/** Emails of the person (and second email) who submitted a pup through the form, if any. */
async function listerEmails(env, submissionId) {
  if (!submissionId) return { emails: [], firstName: '' };
  const r = await env.SUBMISSIONS.get(`sub:${submissionId}`, 'json');
  if (!r || !r.submitter) return { emails: [], firstName: '' };
  return { emails: [r.submitter.email, r.submitter.email2].filter(Boolean), firstName: r.submitter.firstName || '' };
}

// ---------- "I want to adopt" ----------
export async function receiveInterest(req, env, ctx) {
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  const rlKey = `rli:${await sha256(ip)}:${new Date().toISOString().slice(0, 13)}`;
  const used = Number(await env.SUBMISSIONS.get(rlKey)) || 0;
  if (used >= 10) throw fail('Too many requests from this connection. Please try again in an hour.', 429);
  let f;
  try { f = await req.formData(); } catch (e) { throw fail('Please use the form on the website.'); }
  if (clean(f.get('website'))) return json({ ok: true }); // honeypot
  if (!(await turnstileOk(env, f.get('cf-turnstile-response'), ip))) throw fail('Please complete the "I am human" check and try again.');

  const m = {
    id: newId(), form: 'adopt', createdAt: new Date().toISOString(), read: false,
    firstName: clean(f.get('firstName'), 60), lastName: clean(f.get('lastName'), 60), city: clean(f.get('city'), 80),
    phone: clean(f.get('phone'), 30), email: clean(f.get('email'), 120), message: cleanLong(f.get('message'), 1500),
    pup: clean(f.get('pup'), 90), shareWithRescue: f.get('share') === 'yes',
  };
  const missing = [];
  if (!m.firstName) missing.push('first name'); if (!m.lastName) missing.push('last name'); if (!m.city) missing.push('city');
  if (m.phone.replace(/\D/g, '').length < 7) missing.push('phone number'); if (!isEmail(m.email)) missing.push('email');
  if (missing.length) throw fail('Please add your ' + missing.join(', ') + '.');

  const pups = await pupsIndex(env);
  const pup = pups[m.pup];
  if (!pup) throw fail("We couldn't find that pup. Please refresh the page and try again.", 404);
  m.verb = pup.needs === 'foster' ? 'foster' : 'adopt';
  m.name = `${m.firstName} ${m.lastName}`;
  m.area = m.city;
  m.topic = `Wants to ${m.verb} ${pup.name}`;
  m.pupName = pup.name; m.pupUrl = pup.url;
  m.rescue = pup.rescue ? pup.rescue.name : '';

  await env.SUBMISSIONS.put(`msg:${m.id}`, JSON.stringify(m));
  await env.SUBMISSIONS.put(rlKey, String(used + 1), { expirationTtl: 3700 });

  // Who else hears about it: the rescue (from the listing) and whoever submitted the pup, unless it's a family rehoming (we screen those).
  const direct = pup.rescue && pup.locType !== 'family';
  const work = (async () => {
    let notified = false;
    if (direct && m.shareWithRescue) {
      const lister = await listerEmails(env, pup.submissionId);
      const r = interestToRescue(env, { m, pup });
      const to = [pup.rescue.email, ...lister.emails].filter(Boolean);
      if (to.length) {
        const res = await sendMail(env, { to: to[0], cc: to.slice(1), subject: r.subject, html: r.html, text: r.text, tag: 'adopt-interest-rescue' });
        notified = !!(res && res.id);
        m.sentTo = to;
        await env.SUBMISSIONS.put(`msg:${m.id}`, JSON.stringify(m));
      }
    }
    const a = interestToAdopter(env, { m, pup, rescue: direct ? pup.rescue : null, rescueNotified: notified });
    const res = await sendMail(env, { to: m.email, subject: a.subject, html: a.html, text: a.text, tag: 'adopt-interest' });
    // so the admin can show "Confirmation email sent" on the message
    m.confirm = { subject: a.subject, at: new Date().toISOString(), status: res && res.id ? 'sent' : res && res.skipped ? 'off' : 'failed', id: (res && res.id) || '' };
    await env.SUBMISSIONS.put(`msg:${m.id}`, JSON.stringify(m));
  })().catch((e) => console.error('interest mail', e && e.message));
  if (ctx && ctx.waitUntil) ctx.waitUntil(work); else await work;
  return json({ ok: true, rescue: direct ? pup.rescue : null, shared: !!(direct && m.shareWithRescue) });
}

// ---------- "Mark as adopted" (from the button in the listing email) ----------
export async function markAdopted(req, env) {
  const b = await req.json().catch(() => ({}));
  const slug = clean(b.pup, 90);
  if (!/^[a-z0-9][a-z0-9-]{0,89}$/.test(slug)) throw fail('That link looks incomplete. Please use the button in your email.');
  const good = await adoptToken(env, slug);
  if (clean(b.code, 64) !== good) throw fail('That link looks incomplete. Please use the button in your email.', 403);
  const token = await githubToken(env);
  const path = `content/pawsome/${slug}.md`;
  const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}?ref=${env.GITHUB_BRANCH || 'main'}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json', 'User-Agent': 'bentleys-playhouse-admin', 'X-GitHub-Api-Version': '2022-11-28' } });
  if (r.status === 404) throw fail('This pup is no longer on the website.', 404);
  if (!r.ok) throw fail('Something went wrong. Please try again in a minute.', 502);
  const { data, body } = parseMd(await r.text());
  const name = data.name || slug;
  if (data.status === 'adopted') return json({ ok: true, already: true, name });
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  data.status = 'adopted'; data.adoptedDate = today;
  await commitFiles(env, token, `Pawsome Pooches: ${name} was adopted (marked by the person who listed them)`, [{ path, content: stringifyMd(data, body) }]);
  // tell us: a note in the admin inbox
  const note = { id: newId(), form: 'adopted', createdAt: new Date().toISOString(), read: false, name, topic: `${name} was adopted`, pup: slug, pupName: name, pupUrl: `${site(env)}/pawsome-pooches/${slug}/`, message: `${name} was marked as adopted by the person who listed them (from the button in their email). The listing now shows "Adopted" and Share to Stories is hidden. Nothing else to do, unless you'd like to celebrate on Instagram.`, email: '' };
  await env.SUBMISSIONS.put(`msg:${note.id}`, JSON.stringify(note));
  return json({ ok: true, name });
}

// ---------- "Your listing is live" emails, sent once the page is online ----------
export async function queueApprovalEmail(env, rec, result, stories) {
  const S = rec.submitter || {};
  const to = [S.email, S.email2].filter(isEmail);
  if (!to.length) return;
  await env.SUBMISSIONS.put(`mailq:${rec.id}`, JSON.stringify({ sid: rec.id, slug: result.slug, name: result.name, url: result.url, photo: result.photo, needs: rec.dog.needs, firstName: S.firstName || '', to, stories, queuedAt: new Date().toISOString() }));
}
export async function sendQueuedEmails(env) {
  const page = await env.SUBMISSIONS.list({ prefix: 'mailq:' });
  for (const k of page.keys) {
    const q = await env.SUBMISSIONS.get(k.name, 'json');
    if (!q) { await env.SUBMISSIONS.delete(k.name); continue; }
    const age = Date.now() - Date.parse(q.queuedAt);
    const live = await fetch(q.url, { method: 'HEAD', cf: { cacheTtl: 0 } }).then((r) => r.ok).catch(() => false);
    const imgs = !q.stories.length || await fetch(q.stories[0].url, { method: 'HEAD', cf: { cacheTtl: 0 } }).then((r) => r.ok).catch(() => false);
    if (!(live && imgs) && age < 6 * 3600 * 1000) continue; // try again in 5 minutes (give up waiting after 6 hours)
    if (!env.RESEND_API_KEY) { if (age > 3 * 24 * 3600 * 1000) await env.SUBMISSIONS.delete(k.name); continue; } // waits for email to be switched on
    const e = listingApproved(env, { name: q.name, url: q.url, firstName: q.firstName, adoptUrl: await adoptLink(env, q.slug, q.name), stories: await onlineStories(q.stories), photo: q.photo, needs: q.needs });
    const res = await sendMail(env, { to: q.to[0], cc: q.to.slice(1), subject: e.subject, html: e.html, text: e.text, tag: 'listing-live' });
    if (res && res.error) continue;
    await env.SUBMISSIONS.delete(k.name);
    const rec = await env.SUBMISSIONS.get(`sub:${q.sid}`, 'json');
    if (rec) { rec.liveEmailSentAt = new Date().toISOString(); await env.SUBMISSIONS.put(`sub:${rec.id}`, JSON.stringify(rec), { metadata: { status: rec.status, name: rec.dog.name, createdAt: rec.createdAt } }); }
  }
}

// ---------- "Send me a test email" (admin) ----------
// Sends the 4 Pawsome Pooches emails, filled in with a real pup from the website, to the address given.
export async function sendTestEmails(req, env) {
  const me = await sessionUser(env, req);
  if (!me) throw fail('Please sign in again.', 401);
  const b = await req.json().catch(() => ({}));
  const to = clean(b.to, 120) || me.email || 'hello@bentleysplayhouse.org';
  if (!isEmail(to)) throw fail('Please enter a valid email address.');
  if (!env.RESEND_API_KEY) throw fail('Email isn\'t switched on yet (no Resend key).', 409);
  const pups = await pupsIndex(env);
  const slug = Object.keys(pups).find((k) => pups[k].status !== 'adopted' && pups[k].rescue) || Object.keys(pups)[0];
  const pup = { slug, ...(pups[slug] || { name: 'Belle', url: `${site(env)}/pawsome-pooches/belle/` }) };
  const rescue = pup.rescue || { name: 'Joy and Love Rescue' };
  const fake = { id: 'test', createdAt: new Date().toISOString(), dog: { name: pup.name, breed: 'Mixed breed', needs: pup.needs || 'adoption', locationType: 'rescue', orgName: rescue.name }, submitter: { firstName: 'Cata', email: to } };
  const m = { firstName: 'Cata', lastName: 'Test', city: 'Miami', phone: '305-555-0100', email: to, message: 'This is a test message.', verb: pup.needs === 'foster' ? 'foster' : 'adopt' };
  const mails = [
    submissionReceived(env, fake),
    listingApproved(env, { name: pup.name, url: pup.url, firstName: 'Cata', adoptUrl: await adoptLink(env, slug, pup.name), stories: await onlineStories(['Scrapbook', 'Ticket', 'Poster'].map((l) => ({ label: l, url: `${site(env)}/assets/img/pawsome/stories/${slug}-story-${l.toLowerCase()}.jpg` }))), photo: pup.photo, needs: pup.needs }),
    interestToAdopter(env, { m, pup, rescue: pup.rescue, rescueNotified: false }),
    interestToRescue(env, { m, pup }),
  ];
  const sent = [];
  for (const e of mails) {
    const r = await sendMail(env, { to, subject: '[Test] ' + e.subject, html: e.html, text: e.text, tag: 'test' });
    if (r && r.error) throw fail(`Resend said no (${r.error}). Check that the key has Sending access for bentleysplayhouse.org.`, 502);
    sent.push(e.subject);
  }
  return json({ ok: true, to, sent });
}

// ---------- Monthly check-in (Cata, Dec. 5): ask everyone who listed a pup if it's still available ----------
// Runs from the 20-minute cron; sends once per month, on the first Monday after 2 p.m. Miami time.
// Pups without a form submission (no email on file) are skipped; Cata checks those in the weekly review.
const workerUrl = (env) => (env.WORKER_URL || 'https://bentleys-playhouse-submissions.catabalzanoinc.workers.dev').replace(/\/$/, '');
const stillLink = async (env, slug, name) => `${workerUrl(env)}/still-available?pup=${encodeURIComponent(slug)}&name=${encodeURIComponent(name)}&code=${await adoptToken(env, slug)}`;
export async function monthlyCheckins(env, { force = false } = {}) {
  const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  const month = `${p.year}-${p.month}`;
  if (!force && !(p.weekday === 'Mon' && +p.day <= 7 && +p.hour >= 14)) return { skipped: 'not the first Monday after 2 p.m.' };
  if (await env.SUBMISSIONS.get(`checkin:${month}`)) return { skipped: 'already sent this month' };
  if (!env.RESEND_API_KEY) return { skipped: 'email not switched on' };
  const pups = await pupsIndex(env);
  const sent = [], skipped = [];
  for (const [slug, pup] of Object.entries(pups)) {
    if (pup.status === 'adopted') continue;
    const lister = await listerEmails(env, pup.submissionId);
    if (!lister.emails.length) { skipped.push(pup.name); continue; }
    const e = stillAvailableCheck(env, { name: pup.name, url: pup.url, firstName: lister.firstName, adoptUrl: await adoptLink(env, slug, pup.name), stillUrl: await stillLink(env, slug, pup.name), photo: pup.photo });
    const r = await sendMail(env, { to: lister.emails[0], cc: lister.emails.slice(1), subject: e.subject, html: e.html, text: e.text, tag: 'monthly-checkin' });
    if (r && r.error) { skipped.push(pup.name + ' (email failed)'); continue; }
    sent.push(pup.name);
  }
  await env.SUBMISSIONS.put(`checkin:${month}`, JSON.stringify({ at: new Date().toISOString(), sent, skipped }));
  // a note in the admin inbox so Cata sees who was asked and who has no email on file
  const note = { id: newId(), form: 'checkin', createdAt: new Date().toISOString(), read: false, name: 'Monthly check-in', topic: `Monthly check-in sent for ${sent.length} pup${sent.length === 1 ? '' : 's'}`, message: `Asked the people who listed these pups if they're still available: ${sent.join(', ') || 'none'}.${skipped.length ? ` No email on file (check these yourself): ${skipped.join(', ')}.` : ''}` };
  await env.SUBMISSIONS.put(`msg:${note.id}`, JSON.stringify(note));
  return { sent, skipped };
}
export async function confirmStillAvailable(env, url) {
  const slug = clean(url.searchParams.get('pup'), 90), name = clean(url.searchParams.get('name'), 80) || slug;
  const page = (title, msg) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="margin:0;background:#FFF8F0;font-family:Figtree,Segoe UI,Helvetica,Arial,sans-serif;color:#1F1D2B"><main style="max-width:520px;margin:12vh auto;padding:32px 28px;background:#fff;border-radius:20px;box-shadow:6px 6px 0 #FFD36B;text-align:center"><h1 style="font-family:Fredoka,Arial Rounded MT Bold,Arial,sans-serif;font-size:28px;margin:0 0 12px">${title}</h1><p style="font-size:17px;line-height:1.6;margin:0 0 22px">${msg}</p><a href="${site(env)}/pawsome-pooches/${encodeURIComponent(slug)}/" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#FF914D;color:#1F1D2B;font-weight:700;text-decoration:none">See the listing</a></main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (!/^[a-z0-9][a-z0-9-]{0,89}$/.test(slug) || clean(url.searchParams.get('code'), 64) !== await adoptToken(env, slug)) return page('That link looks incomplete', 'Please use the button in your email, or just reply to it and we\'ll take care of it.');
  const safe = name.replace(/[<>&"]/g, '');
  await env.SUBMISSIONS.put(`still:${slug}`, new Date().toISOString());
  const note = { id: newId(), form: 'still', createdAt: new Date().toISOString(), read: false, name: safe, topic: `${safe} is still looking`, pup: slug, pupName: safe, pupUrl: `${site(env)}/pawsome-pooches/${slug}/`, message: `The person who listed ${safe} confirmed they're still available (monthly check-in).` };
  await env.SUBMISSIONS.put(`msg:${note.id}`, JSON.stringify(note));
  return page(`Thank You!`, `We'll keep <strong>${safe}</strong> on Pawsome Pooches. When ${safe} finds a home, tap the "Adopted" button in your email so we can celebrate.`);
}
