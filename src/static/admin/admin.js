/* Bentley's Playhouse admin. Talks to the private service (window.BP_ADMIN.api); saving commits to the site, which redeploys in ~2 minutes. */
(function () {
  'use strict';
  var CFG = window.BP_ADMIN || {};
  var API = String(CFG.api || '').replace(/\/$/, '');
  var app = document.getElementById('app');
  var SKEY = 'bp.session';
  var S = { session: null, cache: {}, subs: null, preview: {} };

  // ---------- helpers ----------
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function today() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function slugify(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item'; }
  function get(o, path) { return path.split('.').reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
  function set(o, path, v) { var ks = path.split('.'), last = ks.pop(); var t = ks.reduce(function (a, k) { if (a[k] == null || typeof a[k] !== 'object') a[k] = {}; return a[k]; }, o); t[last] = v; }
  function toast(msg) { var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3800); }
  // After a save, watch for the website to finish publishing (the build writes /build.json with its time).
  var live = { since: 0, timer: null, el: null };
  function liveBadge(text, done) {
    if (!live.el) { live.el = document.createElement('div'); live.el.className = 'live-badge'; live.el.setAttribute('role', 'status'); document.body.appendChild(live.el); }
    live.el.className = 'live-badge' + (done ? ' is-done' : '');
    live.el.innerHTML = done ? text : '<span class="live-dot"></span>' + text;
  }
  function watchLive() {
    live.since = Date.now(); var started = live.since;
    liveBadge('Publishing to the website… (about 2 minutes)');
    clearTimeout(live.timer);
    (function check() {
      fetch('/build.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (b) {
        if (started !== live.since) return;
        if (b && b.t > live.since) {
          liveBadge('✅ Live on the website now. Reload the page (Cmd + Shift + R) to see it.', true);
          live.timer = setTimeout(function () { if (live.el) { live.el.remove(); live.el = null; } }, 20000);
        } else if (Date.now() - started > 10 * 60 * 1000) {
          liveBadge('Still publishing. This is taking longer than usual; check the site again in a few minutes.', true);
        } else live.timer = setTimeout(check, 10000);
      });
    })();
  }
  function imgSrc(p) { if (!p) return ''; if (S.preview[p]) return S.preview[p]; return /^https?:|^data:/.test(p) ? p : (p.charAt(0) === '/' ? p : '/assets/img/' + p).replace(/^\/assets\//, '../assets/'); }

  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({}, opts.headers || {});
    if (S.session) opts.headers.Authorization = 'Session ' + S.session;
    if (opts.json !== undefined) { opts.body = JSON.stringify(opts.json); opts.headers['Content-Type'] = 'application/json'; delete opts.json; }
    var publishes = /^(PUT|POST|DELETE)$/i.test(opts.method || '') && /^\/(api\/(content|settings|translate)|admin\/approve)\//.test(path);
    return fetch(API + path, opts).then(function (r) {
      if (publishes && r.ok) watchLive();
      var ct = r.headers.get('Content-Type') || '';
      if (ct.indexOf('json') > -1) return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Something went wrong.'); e.status = r.status; throw e; } return j; });
      if (!r.ok) throw new Error('Something went wrong (' + r.status + ').');
      return r.blob();
    }).catch(function (e) {
      if (e.status === 401 && S.session) { S.session = null; store(SKEY, null); gate('Your sign-in expired. Please sign in again.'); }
      throw e;
    });
  }

  // Resize phone photos in the browser (max 1600px JPEG) so saving is quick.
  // Crop & zoom (Dec. 5, 2026): drag the photo inside the square and zoom with the slider; "Use this crop" makes a new
  // square JPEG (up to 1600 px) from the original, so a badly framed photo becomes a well framed one everywhere on the site.
  // The website's copies of pup photos carry the watermark, so cropping always starts from the clean original in the repo
  // (or the photo just added in this session). Otherwise the build would add a second watermark on top (Dec. 5, 2026).
  var REPO_RAW = 'https://raw.githubusercontent.com/catabalzano/bentleys-playhouse/main/src';
  function originalSrc(p) {
    if (!p) return '';
    if (S.preview[p]) return S.preview[p];
    if (/^data:|^blob:/.test(p)) return p;
    if (/^https?:/.test(p)) return p;
    var path = (p.charAt(0) === '/' ? p : '/assets/img/' + p).split('?')[0];
    return /^\/assets\//.test(path) ? REPO_RAW + path + '?t=' + Date.now() : imgSrc(p);
  }
  function cropper(box, src, done, cancel) {
    var V = 280;
    box.innerHTML = '<div class="crop"><div class="crop__vp" data-vp><img alt="" draggable="false" data-cimg><span class="crop__grid" aria-hidden="true"></span></div>' +
      '<label class="crop__zoom"><span>Zoom</span><input type="range" min="1" max="4" step="0.01" value="1" data-z></label>' +
      '<p class="hint">Drag the photo to move it. Keep the dog\'s face in the middle.</p>' +
      '<div class="crop__btns"><button type="button" class="btn btn--go btn--sm" data-use>✓ Use this crop</button><button type="button" class="btn btn--ghost btn--sm" data-cancel>Cancel</button></div></div>';
    var vp = $('[data-vp]', box), im = $('[data-cimg]', box), zi = $('[data-z]', box);
    var W = 0, H = 0, s0 = 1, z = 1, x = 0, y = 0;
    function clamp() { var s = s0 * z; x = Math.min(0, Math.max(V - W * s, x)); y = Math.min(0, Math.max(V - H * s, y)); }
    function paint() { var s = s0 * z; clamp(); im.style.width = W * s + 'px'; im.style.height = H * s + 'px'; im.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
    im.onload = function () { W = im.naturalWidth; H = im.naturalHeight; s0 = Math.max(V / W, V / H); x = (V - W * s0) / 2; y = (V - H * s0) / 2; paint(); };
    im.onerror = function () { box.innerHTML = '<p class="msg err">Couldn\'t open the original of this photo. If you just added it, save first and try again in a few minutes.</p><button type="button" class="btn btn--ghost btn--sm" data-cancel>Back</button>'; $('[data-cancel]', box).onclick = cancel; };
    if (/^https?:/.test(src)) im.crossOrigin = 'anonymous';
    im.src = src;
    zi.oninput = function () { var c = V / 2, s = s0 * z, nz = +zi.value, ns = s0 * nz; x = c - (c - x) * ns / s; y = c - (c - y) * ns / s; z = nz; paint(); };
    var drag = null;
    vp.onpointerdown = function (e) { drag = { px: e.clientX, py: e.clientY, x: x, y: y }; try { vp.setPointerCapture(e.pointerId); } catch (er) {} };
    vp.onpointermove = function (e) { if (!drag) return; x = drag.x + e.clientX - drag.px; y = drag.y + e.clientY - drag.py; paint(); };
    vp.onpointerup = vp.onpointercancel = function () { drag = null; };
    vp.onwheel = function (e) { e.preventDefault(); zi.value = Math.min(4, Math.max(1, z * (e.deltaY < 0 ? 1.06 : 1 / 1.06))); zi.oninput(); };
    $('[data-cancel]', box).onclick = cancel;
    $('[data-use]', box).onclick = function () {
      var s = s0 * z, sw = V / s, out = Math.round(Math.min(1600, sw)), c = document.createElement('canvas');
      c.width = c.height = out;
      c.getContext('2d').drawImage(im, -x / s, -y / s, sw, sw, 0, 0, out, out);
      try { done(c.toDataURL('image/jpeg', 0.88)); } catch (er) { toast('Couldn\'t crop this photo. Try again after saving.'); }
    };
  }

  function shrink(file, max) {
    max = max || 1600;
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) { var fr = new FileReader(); fr.onload = function () { resolve({ dataUrl: fr.result, name: file.name }); }; fr.onerror = reject; fr.readAsDataURL(file); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        resolve({ dataUrl: c.toDataURL('image/jpeg', max > 1600 ? 0.9 : 0.86), name: 'photo.jpg' });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('We couldn\'t read "' + file.name + '". Please use a JPG or PNG photo.')); };
      img.src = url;
    });
  }

  // ---------- what each section contains ----------
  var YN = [['yes', 'Yes'], ['no', 'No'], ['some', 'Partly / some'], ['unknown', 'Not sure yet']];
  var LOC = [['rescue', 'A rescue'], ['mdas-doral', 'MDAS · Doral'], ['mdas-medley', 'MDAS · Medley'], ['broward', 'Broward County Animal Care'], ['family', 'A family rehoming'], ['foster', 'In a foster home'], ['other', 'Other']];
  var LOCL = {}; LOC.forEach(function (x) { LOCL[x[0]] = x[1]; });
  var STATUS = [['available', 'Available'], ['pending', 'Adoption pending'], ['adopted', 'Adopted']];
  var STL = { available: 'Available', pending: 'Pending', adopted: 'Adopted' };
  var PLS = { open: 'Pledging open', pulled: 'Pulled!', closed: 'Closed' };

  var COLS = {
    pawsome: {
      label: 'Pawsome Pooches', one: 'pup', icon: '🐾', titleKey: 'name',
      intro: 'Community dogs featured each week. Adopted pups move to "Happy tails" on the site.',
      filters: [['available', 'Available'], ['pending', 'Pending'], ['adopted', 'Adopted'], ['all', 'All']], filterKey: 'status',
      thumb: function (d) { return (d.photos || [])[0]; },
      sub: function (d) { return [STL[d.status] || d.status, d.breed, LOCL[get(d, 'location.type')], d.featuredWeek && 'week of ' + d.featuredWeek].filter(Boolean).join(' · '); },
      sort: function (a, b) { return String(b.data.featuredWeek || '').localeCompare(a.data.featuredWeek || ''); },
      quick: function (it) { return it.data.status !== 'adopted' ? { label: '🎉 Mark adopted', patch: { status: 'adopted', adoptedDate: today() } } : null; },
      defaults: function () { return { status: 'available', featuredWeek: today(), needs: 'adoption', fixed: 'unknown', vaccinated: 'unknown', microchipped: 'unknown', heartworm: 'unknown', goodWithDogs: 'unknown', goodWithCats: 'unknown', goodWithKids: 'unknown', location: { type: 'rescue' }, contact: { instagram: 'bentleysplayhouse' } }; },
      groups: [
        ['The basics', [
          { k: 'name', label: 'Name', req: true, hint: 'For two dogs listed together, e.g. "Zeus & Star"' },
          { k: 'status', label: 'Status', type: 'chips1', options: STATUS, req: true },
          { k: 'adoptedDate', label: 'Adopted on', type: 'date', show: function (d) { return d.status === 'adopted'; } },
          { k: 'featuredWeek', label: 'Featured week', type: 'date', req: true, hint: 'The newest week gets a "New this week" ribbon.' },
          { k: 'needs', label: 'Looking for', type: 'chips1', options: [['adoption', 'Adopters'], ['foster', 'A foster'], ['both', 'Either']] },
          { k: 'urgent', label: 'Urgent (shows a ribbon and moves to the front)', type: 'bool' },
          { k: 'count', label: 'Number of dogs in this listing', type: 'number', hint: 'Leave empty for one dog. Use 2 for a pair.' },
          { k: 'pair', label: 'Listed together as a pair', type: 'bool' },
        ]],
        ['Photos', [
          { k: 'photos', label: 'Photos', type: 'images', wide: true, hint: 'The first photo is the main one. Use the arrows to reorder.' },
          { k: 'photoFocus', label: 'Frame the photos', type: 'focus', src: 'photos', wide: true, hint: 'Pick a photo, then tap the dog\'s face. The previews on the right are exactly how it looks on the website.' },
          { k: 'video', label: 'Video (optional)', type: 'video', wide: true, hint: 'One short video of the pup, up to 25 MB (about 30 seconds). It shows under the photos on the pup\'s page.' },
          { k: 'sharePhoto', label: 'Photo for social shares (optional)', type: 'image', hint: 'A wide photo works best. Leave empty to use the first photo.' },
          { k: 'photoAlt', label: 'Photo description', hint: 'For screen readers, e.g. "Luna, a tan pit mix, sitting in the grass"' },
        ]],
        ['About the pup', [
          { k: 'tagline', label: 'One-line intro', wide: true },
          { k: 'breed', label: 'Breed' }, { k: 'age', label: 'Age', hint: 'e.g. "About 2 years"' },
          { k: 'sex', label: 'Sex', hint: 'e.g. "Female"' }, { k: 'size', label: 'Size', type: 'chips1', options: [['Small', 'Small'], ['Medium', 'Medium'], ['Large', 'Large'], ['Extra large', 'Extra large']] },
          { k: 'weight', label: 'Weight', hint: 'e.g. "45 lb"' }, { k: 'energy', label: 'Energy', type: 'chips1', options: [['Low', 'Low'], ['Medium', 'Medium'], ['High', 'High']] },
          { k: 'fee', label: 'Adoption fee', hint: 'e.g. "$150" or "Fee waived"' },
          { k: 'personality', label: 'Personality', type: 'tags', hint: 'Short words like "Cuddly" or "Loves walks". Press Enter after each.' },
          { k: 'body', label: 'Story', type: 'markdown', wide: true, hint: 'Use **double stars** for bold.' },
        ]],
        ['Health', [
          { k: 'fixed', label: 'Spayed or neutered', type: 'chips1', options: YN }, { k: 'fixedNote', label: 'Spay/neuter note' },
          { k: 'vaccinated', label: 'Vaccines up to date', type: 'chips1', options: YN }, { k: 'microchipped', label: 'Microchipped', type: 'chips1', options: YN },
          { k: 'heartworm', label: 'Heartworm negative', type: 'chips1', options: YN }, { k: 'medical', label: 'Medical notes', type: 'text' },
        ]],
        ['Gets along with', [
          { k: 'goodWithDogs', label: 'Dogs', type: 'chips1', options: YN }, { k: 'goodWithCats', label: 'Cats', type: 'chips1', options: YN },
          { k: 'goodWithKids', label: 'Kids', type: 'chips1', options: YN }, { k: 'goodNote', label: 'Note', hint: 'e.g. "Needs a home without cats"' },
        ]],
        ['Where the pup is', [
          { k: 'location.type', label: 'The pup is with', type: 'select', options: LOC, req: true },
          { k: 'location.name', label: 'Name of the rescue or place', hint: 'Leave empty for shelters.' },
          { k: 'location.url', label: 'Rescue website or Instagram link', hint: 'Optional. Shown as a link on the pup\'s page.' },
          { k: 'location.city', label: 'City or area' }, { k: 'location.animalId', label: 'Shelter animal ID', hint: 'e.g. A1234567. For 2 pups, add the name: Star (A2826706)' },
          { k: 'location.animalId2', label: 'Second pup\'s shelter ID', hint: 'Only when 2 pups are listed together, e.g. Zeus (A2826707)' },
        ]],
        ['How to adopt', [
          { k: 'contact.instagram', label: 'Instagram handle', hint: 'Without the @' }, { k: 'contact.website', label: 'Website' },
          { k: 'contact.applyUrl', label: 'Application link' }, { k: 'contact.phone', label: 'Phone' }, { k: 'contact.email', label: 'Email' },
          { k: 'contact.instructions', label: 'Instructions', type: 'text', wide: true, hint: 'Optional. Leave empty to use the standard steps for this location.' },
        ]],
      ],
    },
    stories: {
      label: 'Rescue stories', one: 'story', icon: '📸', titleKey: 'title',
      intro: 'The polaroid wall on the Our Story page. Lower order numbers show first.',
      thumb: function (d) { return d.photo; }, sub: function (d) { return (d.tags || []).join(' · '); },
      sort: function (a, b) { return (a.data.order || 99) - (b.data.order || 99); },
      defaults: function () { return {}; },
      groups: [['Story', [
        { k: 'title', label: 'Pup\'s name', req: true }, { k: 'order', label: 'Order', type: 'number', hint: 'Lower numbers show first' },
        { k: 'photo', label: 'Photo', type: 'image', req: true }, { k: 'photoAlt', label: 'Photo description' },
        { k: 'tags', label: 'Tags', type: 'tags', wide: true, hint: 'e.g. "Owner surrender", "Spayed". Press Enter after each.' },
        { k: 'summary', label: 'Their story', type: 'text', req: true, wide: true, hint: 'This is what shows on the back of the polaroid.' },
      ]]],
    },
    rescues: {
      label: 'Rescues you can help', one: 'rescue', icon: '🏠', titleKey: 'name',
      intro: 'Miami-Dade rescues and shelters people can support. Lower order numbers show first.',
      thumb: function (d) { return d.logo; }, sub: function (d) { return [d.area, d.instagram && '@' + d.instagram].filter(Boolean).join(' · '); },
      sort: function (a, b) { return (a.data.order || 99) - (b.data.order || 99); },
      defaults: function () { return {}; },
      groups: [['Rescue', [
        { k: 'name', label: 'Name', req: true }, { k: 'order', label: 'Order', type: 'number' },
        { k: 'instagram', label: 'Instagram handle', hint: 'Without the @' }, { k: 'website', label: 'Website' },
        { k: 'area', label: 'Area / type', hint: 'e.g. "Rescue · Homestead"' }, { k: 'logo', label: 'Logo', type: 'image' },
        { k: 'summary', label: 'Short description', type: 'text', wide: true },
        { k: 'needs', label: 'What they need', type: 'chips', wide: true, options: [['fosters', 'Foster homes'], ['adopters', 'Adopters'], ['volunteers', 'Volunteers'], ['supplies', 'Supplies'], ['donations', 'Donations'], ['transport', 'Transport'], ['sharing', 'Shares on social']] },
        { k: 'wishlist', label: 'Wishlist link' }, { k: 'donate', label: 'Donation link' },
        { k: 'body', label: 'How to help', type: 'markdown', wide: true },
      ]]],
    },
    dogs: {
      label: 'Our dogs', one: 'dog', icon: '🐶', titleKey: 'name',
      intro: 'Dogs in Bentley\'s Playhouse\'s own care, shown on Adopt & Foster.',
      thumb: function (d) { return d.photo; }, sub: function (d) { return [STL[d.status] || d.status, d.age, d.sex].filter(Boolean).join(' · '); },
      sort: function (a, b) { return String(b.data.date || '').localeCompare(a.data.date || ''); },
      defaults: function () { return { source: 'bentleys', status: 'available', date: today() }; },
      groups: [['Dog', [
        { k: 'name', label: 'Name', req: true }, { k: 'status', label: 'Status', type: 'chips1', options: [['available', 'Available'], ['pending', 'Adoption pending'], ['adopted', 'Adopted (hidden)']] },
        { k: 'source', label: 'Whose dog', type: 'chips1', options: [['bentleys', 'Bentley\'s Playhouse'], ['partner', 'Partner rescue']] }, { k: 'partnerName', label: 'Partner rescue name', show: function (d) { return d.source === 'partner'; } },
        { k: 'photo', label: 'Photo', type: 'image' }, { k: 'photoAlt', label: 'Photo description' },
        { k: 'age', label: 'Age' }, { k: 'sex', label: 'Sex' }, { k: 'size', label: 'Size' }, { k: 'energy', label: 'Energy' },
        { k: 'goodWith', label: 'Good with' }, { k: 'medical', label: 'Medical notes' },
        { k: 'date', label: 'Date listed', type: 'date' }, { k: 'inquiryUrl', label: 'Application link for this dog' },
        { k: 'summary', label: 'Summary', type: 'text', wide: true }, { k: 'body', label: 'About', type: 'markdown', wide: true },
      ]]],
    },
    pledges: {
      label: 'Pledge drives', one: 'pledge drive', icon: '🙏', titleKey: 'name',
      intro: 'A page where people promise an amount to help pull a shelter dog. The link is bentleysplayhouse.org/pledge/name-anumber/.',
      thumb: function (d) { return d.photo; }, sub: function (d) { return [PLS[d.status] || 'Pledging open', d.animalId].filter(Boolean).join(' · '); },
      sort: function (a, b) { return String(b.data.date || '').localeCompare(a.data.date || ''); },
      slugFrom: function (d) { return slugify([d.name, d.animalId].filter(Boolean).join(' ')); },
      defaults: function () { return { status: 'open', shelter: 'Miami-Dade Animal Services', onHomepage: true, date: today() }; },
      groups: [['Pledge drive', [
        { k: 'name', label: 'Dog\'s name', req: true }, { k: 'animalId', label: 'Shelter ID (A number)', hint: 'e.g. "A2828453". It becomes part of the link.' },
        { k: 'status', label: 'Status', type: 'chips1', options: [['open', 'Pledging open'], ['pulled', 'Pulled! (page says he\'s safe)'], ['closed', 'Closed']] },
        { k: 'onHomepage', label: 'Show a "Pledge for …" button on the homepage (while pledging is open)', type: 'bool' },
        { k: 'shelter', label: 'Shelter', hint: 'e.g. "Miami-Dade Animal Services"' }, { k: 'shelterSite', label: 'Which location', hint: 'e.g. "Doral" or "Medley". Leave empty if you\'re not sure.' },
        { k: 'pronoun', label: 'Him, her or them', type: 'chips1', options: [['him', 'Him'], ['her', 'Her'], ['them', 'Them']] },
        { k: 'goal', label: 'Goal amount (optional)', type: 'number', hint: 'While pledging is open, the page shows only how many people have pledged. Once you close pledges, it shows the amount raised and the bar toward this goal.' },
        { k: 'photo', label: 'Photo', type: 'image' }, { k: 'photoAlt', label: 'Photo description' },
        { k: 'sharePhoto', label: 'Different photo for the social card (optional)', type: 'image', hint: 'Leave empty to use the photo above.' },
        { k: 'shareFocus', label: 'Frame the social card', type: 'sharefocus', src: 'photo', alt: 'sharePhoto', shareKicker: 'Pledge to help a shelter pup', titleFrom: 'name', wide: true, hint: 'Drag the photo to move it and use the slider to zoom. This is exactly the picture people see when you send the link in a text, on Instagram or on Facebook. It updates about 2 minutes after you save.' },
        { k: 'date', label: 'Started', type: 'date' },
        { k: 'summary', label: 'About (two or three sentences)', type: 'text', wide: true },
        { k: 'body', label: 'More about the dog (optional)', type: 'markdown', wide: true },
      ]]],
    },
    money: {
      label: 'Money in & out', one: 'entry', icon: '💸', titleKey: 'description',
      intro: 'Every purchase or donation shown on "Where the money goes". Black out card numbers and addresses on receipts first.',
      thumb: function () { return null; }, ph: function (d) { return d.type === 'income' ? '💚' : '🧾'; },
      sub: function (d) { return [d.date + (d.hideDate ? ' (private)' : ''), (d.type === 'income' ? '+' : '−') + '$' + Number(d.amount || 0).toFixed(2), d.paid_to_or_from].filter(Boolean).join(' · '); },
      sort: function (a, b) { return String(b.data.date || '').localeCompare(a.data.date || ''); },
      slugFrom: function (d) { return (d.date || today()) + '-' + slugify(d.description).slice(0, 40); },
      defaults: function () { return { date: today(), type: 'expense' }; },
      groups: [['Entry', [
        { k: 'date', label: 'Date', type: 'date', req: true },
        { k: 'hideDate', label: 'Keep the date private on the website (shows a dash instead)', type: 'bool' },
        { k: 'type', label: 'Money', type: 'chips1', options: [['expense', 'Spent'], ['income', 'Received']], req: true },
        { k: 'category', label: 'Category', type: 'select', options: (CFG.categories || []).map(function (c) { return [c.value, c.label]; }), req: true },
        { k: 'amount', label: 'Amount ($)', type: 'number', step: '0.01', req: true },
        { k: 'description', label: 'What it was for', req: true, hint: 'e.g. "Spay surgery for Luna"' },
        { k: 'paid_to_or_from', label: 'Paid to / received from', hint: 'For donations write "Individual donors". Never list donor names without permission.' },
        { k: 'dog', label: 'Dog it helped' }, { k: 'receipt', label: 'Receipt (photo or PDF)', type: 'file' },
        { k: 'notes', label: 'Notes', type: 'text', wide: true },
      ]]],
    },
  };
  COLS.events = {
    label: 'Community Calendar', one: 'event', icon: '📅', titleKey: 'title',
    intro: 'Dog events around South Florida shown on the Events page. Past events drop off on their own.',
    thumb: function () { return null; }, ph: function () { return '📅'; },
    sub: function (d) { return [d.date, d.time, d.city, EVC[d.category]].filter(Boolean).join(' · '); },
    sort: function (a, b) { return String(b.data.date || '').localeCompare(a.data.date || ''); },
    slugFrom: function (d) { return (d.date || today()) + '-' + slugify(d.title).slice(0, 40); },
    defaults: function () { return { date: today(), category: 'adopt', price: 'Free' }; },
    groups: [['Event', [
      { k: 'title', label: 'Event name', req: true, hint: 'e.g. "Free spay/neuter clinic"' },
      { k: 'category', label: 'Kind of event', type: 'chips1', req: true, options: [['spay', 'Spay/neuter'], ['walk', 'Dog walk'], ['adopt', 'Adoption'], ['clinic', 'Vaccines & chips'], ['fund', 'Fundraiser']] },
      { k: 'date', label: 'Date', type: 'date', req: true }, { k: 'endDate', label: 'Last day (only if it runs several days)', type: 'date' },
      { k: 'time', label: 'Time', hint: 'e.g. "9am–2pm"' }, { k: 'price', label: 'Cost', hint: 'e.g. "Free", "$20", "Reduced fees"' },
      { k: 'venue', label: 'Place name', hint: 'e.g. "Tropical Park"' }, { k: 'city', label: 'City or neighborhood', hint: 'e.g. "Coral Gables"' },
      { k: 'address', label: 'Street address', wide: true },
      { k: 'organizer', label: 'Hosted by' }, { k: 'link', label: 'Event link', hint: 'The organizer\'s page or post for this event' },
      { k: 'hidden', label: 'Hide this event from the website', type: 'bool' },
      { k: 'body', label: 'Description', type: 'markdown', wide: true },
    ]]],
  };
  // Pups in My City episodes (content/episodes) → "Watch a Few Episodes" on /pupsinmycity/
  function ytId(u) { var m = String(u || '').match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([A-Za-z0-9_-]{11})/); return m ? m[1] : ''; }
  COLS.episodes = {
    label: 'Pups in My City', one: 'episode', icon: '🎬', titleKey: 'title',
    intro: 'Episodes shown under "Watch a Few Episodes" on the Pups in My City page. Paste the YouTube link. The page shows one episode: the featured one, or the newest.',
    thumb: function (d) { var id = ytId(d.youtube); return id ? 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg' : null; }, ph: function () { return '🎬'; },
    sub: function (d) { return [d.date, d.hidden ? 'Hidden' : (d.featured ? '⭐ Featured' : ''), ytId(d.youtube) ? '' : '⚠️ Check the YouTube link'].filter(Boolean).join(' · '); },
    sort: function (a, b) { return String(b.data.date || '').localeCompare(a.data.date || ''); },
    slugFrom: function (d) { return (d.date || today()) + '-' + slugify(d.title).slice(0, 40); },
    defaults: function () { return { date: today() }; },
    groups: [['Episode', [
      { k: 'title', label: 'Episode title', req: true, hint: 'e.g. "Brunch With Luna in Wynwood"' },
      { k: 'youtube', label: 'YouTube link', req: true, wide: true, hint: 'Copy it from YouTube (Share → Copy link). Regular videos and Shorts both work.' },
      { k: 'date', label: 'Date posted', type: 'date', req: true, hint: 'The newest episodes show first.' },
      { k: 'featured', label: 'Feature it (this one shows on the page, even if it\'s not the newest)', type: 'bool' },
      { k: 'hidden', label: 'Hide this episode from the website', type: 'bool' },
      { k: 'summary', label: 'One or two sentences about it (optional)', type: 'text', wide: true },
    ]]],
  };

  // Press releases (content/press) → /media/ list + /media/<slug>/ page with a PDF and an Assets section
  var PRESS_TYPES = [['Launch', 'Launch'], ['Announcement', 'Announcement'], ['Partnership', 'Partnership'], ['Statement', 'Statement']];
  COLS.press = {
    label: 'Press releases', one: 'press release', icon: '📣', titleKey: 'title',
    intro: 'Releases on the Press & Media page. Each one gets its own page, a downloadable PDF and an Assets section with its photos, videos and files.',
    filters: [['published', 'Published'], ['draft', 'Drafts'], ['all', 'All']], filterKey: 'status',
    thumb: function (d) { return d.photo; }, ph: function () { return '📣'; },
    sub: function (d) { return [d.date, d.type, d.status === 'draft' ? 'Draft (not on the website)' : 'Published'].filter(Boolean).join(' · '); },
    sort: function (a, b) { return String(b.data.date || '').localeCompare(a.data.date || ''); },
    slugFrom: function (d) { return slugify(d.title).slice(0, 60); },
    defaults: function () { return { date: today(), type: 'Announcement', status: 'draft', dateline: 'MIAMI' }; },
    preview: true,
    groups: [
      ['The basics', [
        { k: 'title', label: 'Headline', req: true, wide: true, hint: 'Title case, e.g. "Bentley’s Playhouse Launches a Free Community Calendar"' },
        { k: 'subtitle', label: 'Subhead', type: 'text', wide: true, hint: 'One sentence under the headline that sums up the news.' },
        { k: 'date', label: 'Release date', type: 'date', req: true },
        { k: 'type', label: 'Type', type: 'chips1', options: PRESS_TYPES, req: true },
        { k: 'status', label: 'Status', type: 'chips1', options: [['draft', 'Draft (only you see it)'], ['published', 'Published (on the website)']], req: true },
        { k: 'dateline', label: 'Dateline city', hint: 'Starts the first paragraph, e.g. MIAMI (Dec. 1, 2026) —' },
        { k: 'summary', label: 'One-line summary', type: 'text', wide: true, hint: 'Shown in the list on the Press & Media page and in link previews.' },
      ]],
      ['Lead photo', [
        { k: 'photo', label: 'Lead photo', type: 'image', max: 3000, hint: 'The big photo at the top. It is also the first photo in the Assets section.' },
        { k: 'photoCaption', label: 'Caption' }, { k: 'photoCredit', label: 'Photo credit', hint: 'e.g. "Bentley’s Playhouse" or the photographer’s name' },
        { k: 'photoAlt', label: 'Photo description (for screen readers)', wide: true },
      ]],
      ['The release', [
        { k: 'body', label: 'Release text', type: 'markdown', wide: true, req: true, hint: 'Start with who, what, when, where and why. A blank line starts a new paragraph. ## Heading makes a section heading. **bold**, *italic*, [link text](https://…) for links, and - at the start of a line for a bulleted list. The dateline is added for you.' },
      ]],
      ['Quote box', [
        { k: 'quote', label: 'Quote', type: 'text', wide: true, hint: 'Without quotation marks. It appears in a quote box after the second paragraph.' },
        { k: 'quoteBy', label: 'Who said it', hint: 'e.g. "Cata Balzano"' }, { k: 'quoteRole', label: 'Their title', hint: 'e.g. "founder of Bentley’s Playhouse"' },
      ]],
      ['Assets: photos', [
        { k: 'gallery', label: 'More photos', type: 'repeat', wide: true, add: 'Add a photo', of: [{ k: 'image', label: 'Photo', type: 'image', max: 3000 }, { k: 'caption', label: 'Caption' }, { k: 'credit', label: 'Credit' }], hint: 'Journalists can download every photo, and all of them at once as a ZIP. Photos are kept at high resolution.' },
      ]],
      ['Assets: videos', [
        { k: 'videos', label: 'Video links', type: 'repeat', wide: true, add: 'Add a video link', of: [{ k: 'url', label: 'YouTube or Instagram link' }, { k: 'caption', label: 'Short description' }] },
      ]],
      ['Assets: links & downloads', [
        { k: 'links', label: 'Links and files', type: 'repeat', wide: true, add: 'Add a link or file', of: [{ k: 'label', label: 'Name', hint: 'e.g. "Event flyer (PDF)"' }, { k: 'url', label: 'Link (or upload a file below)' }, { k: 'file', label: 'File', type: 'file' }] },
      ]],
    ],
  };
  // The Playhouse Post (content/news/*.json → /news/<slug>/). Drafts never go on the website; Preview shows the story as it will look.
  var NEWSCFG = (window.BP_ADMIN && window.BP_ADMIN.news) || { sections: [{ id: 'community', label: 'Community' }], standards: [], siteUrl: '' };
  COLS.news = {
    label: 'The Playhouse Post', one: 'story', icon: '📰', titleKey: 'title',
    intro: 'Stories for The Playhouse Post (bentleysplayhouse.org/news). Drafts stay off the website until you set them to Published. Use Preview to see a story exactly as readers will.',
    filters: [['draft', 'Drafts'], ['published', 'Published'], ['all', 'All']], filterKey: 'status',
    thumb: function (d) { return d.lead && d.lead.src; }, ph: function () { return '📰'; },
    sub: function (d) { var w = (S.cache['news-writers'] || []).filter(function (x) { return x.slug === d.writer; })[0]; return [d.date, w && w.data.name, d.status === 'published' ? (d.date > today() ? 'Scheduled' : 'Published') : 'Draft (not on the website)'].filter(Boolean).join(' · '); },
    sort: function (a, b) { return String(b.data.date || '').localeCompare(a.data.date || ''); },
    slugFrom: function (d) { return slugify(d.title).slice(0, 60); },
    defaults: function () { return { status: 'draft', date: today(), section: (NEWSCFG.sections[0] || {}).id, writer: 'cata-balzano', tags: [], blocks: [{ type: 'p', text: '' }], lead: {} }; },
    before: function () { return fetchCol('news-writers').catch(function () { return []; }); },
    preview: 'news',
    groups: [
      ['The story', [
        { k: 'title', label: 'Headline', req: true, wide: true, hint: 'Title case, e.g. "Why Were Chickens Removed From The Underline? Lisle Bowen Answers"' },
        { k: 'dek', label: 'Subhead', type: 'text', wide: true, hint: 'One or two sentences under the headline. Also used in link previews and on the front page.' },
        { k: 'section', label: 'Section', type: 'chips1', req: true, options: function () { return NEWSCFG.sections.map(function (x) { return [x.id, x.label]; }); } },
        { k: 'writer', label: 'Written by', type: 'select', req: true, options: function () { return (S.cache['news-writers'] || []).map(function (w) { return [w.slug, w.data.name || w.slug]; }); }, hint: 'Add writers under 🖋️ Writers.' },
        { k: 'date', label: 'Publish date', type: 'date', req: true, hint: 'A future date schedules it: it appears on the website that day (the site updates a few times a day).' },
        { k: 'status', label: 'Status', type: 'chips1', req: true, options: [['draft', 'Draft (only you see it)'], ['published', 'Published (on the website)']] },
      ]],
      ['Lead photo', [
        { k: 'lead.src', label: 'Lead photo', type: 'image', max: 3000, hint: 'The big photo under the headline. Wide photos work best.' },
        { k: 'lead.focus', label: 'Frame the lead photo', type: 'focus', src: 'lead.src', wide: true, hint: 'Tap the most important part of the photo so it stays in view.' },
        { k: 'lead.caption', label: 'Caption', type: 'text', wide: true, hint: 'Say what the photo shows. If it\'s a stock photo, say so.' },
        { k: 'lead.credit', label: 'Photo credit', hint: 'e.g. "Paul Harrison / Pexels" or "Bentley’s Playhouse"' },
        { k: 'lead.alt', label: 'Photo description (for screen readers)', wide: true },
        { k: 'lead.inset', label: 'Circle photo (optional)', type: 'image', max: 1600, hint: 'A small round photo in the top-right corner of the lead photo, with a white ring and gold shadow. Square photos work best. Leave empty for no circle.' },
        { k: 'lead.insetFocus', label: 'Frame the circle photo', type: 'focus', src: 'lead.inset', wide: true, hint: 'Tap the most important part so it stays inside the circle.' },
        { k: 'lead.insetCredit', label: 'Circle photo credit', hint: 'e.g. "Pexels" or "The White House". Shows after the lead photo credit.' },
        { k: 'lead.insetAlt', label: 'Circle photo description (for screen readers)', wide: true },
      ]],
      ['Story text', [
        { k: 'blocks', label: 'The story', type: 'blocks', wide: true, hint: 'Each box is a paragraph or element. Paste a whole article into the first box and it splits into paragraphs. Select words and use B, I or 🔗 for bold, italics and links.' },
      ]],
      ['Topics & search', [
        { k: 'tags', label: 'Topics ("Read more about")', type: 'tags', wide: true, hint: 'Type a topic and press Enter, e.g. The Underline, Chickens, Brickell.' },
        { k: 'seo.title', label: 'Google headline (optional)', wide: true, hint: 'Leave empty to use the headline.' },
        { k: 'seo.description', label: 'Google description (optional)', type: 'text', wide: true, hint: 'Leave empty to use the subhead.' },
      ]],
      ['Corrections & notes', [
        { k: 'updated', label: 'Updated on (optional)', type: 'date', hint: 'Shows "Updated" next to the date.' },
        { k: 'correction', label: 'Correction note (optional)', type: 'text', wide: true, hint: 'Shown at the end of the story, e.g. "An earlier version misstated the date of the removal."' },
        { k: 'notes', label: 'Notes to self', type: 'text', wide: true, hint: 'Not shown on the website, but saved with the story file, which is public on GitHub. Keep anything private out of here.' },
      ]],
    ],
  };
  COLS['news-writers'] = {
    label: 'Writers', one: 'writer', icon: '🖋️', titleKey: 'name',
    intro: 'Writers for The Playhouse Post: the "Written by" box at the end of each story and their page with all their stories.',
    thumb: function (d) { return d.photo; }, ph: function () { return '🖋️'; },
    sub: function (d) { return d.role || ''; },
    sort: function (a, b) { return String(a.data.name || '').localeCompare(b.data.name || ''); },
    slugFrom: function (d) { return slugify(d.name); },
    defaults: function () { return { social: {} }; },
    groups: [
      ['Writer', [
        { k: 'name', label: 'Name', req: true },
        { k: 'role', label: 'Title', hint: 'e.g. "Founder, Bentley’s Playhouse"' },
        { k: 'photo', label: 'Headshot', type: 'image', max: 1600 },
        { k: 'photoFocus', label: 'Frame the headshot', type: 'focus', src: 'photo', wide: true, hint: 'Tap the face. The photo shows in a circle.' },
        { k: 'bio', label: 'Bio', type: 'text', wide: true },
      ]],
      ['Social (icons in the "Written by" box)', [
        { k: 'social.instagram', label: 'Instagram link' }, { k: 'social.threads', label: 'Threads link' },
        { k: 'social.tiktok', label: 'TikTok link' }, { k: 'social.website', label: 'Website' },
      ]],
    ],
  };
  var EVC = { spay: 'Spay/neuter', walk: 'Dog walk', adopt: 'Adoption', clinic: 'Vaccines & chips', fund: 'Fundraiser' };
  var ORDER = ['pawsome', 'events', 'news', 'news-writers', 'episodes', 'stories', 'rescues', 'dogs', 'press', 'money'];

  // ---------- sign-in ----------
  function card(inner) { app.className = ''; app.innerHTML = '<div class="gate"><div class="gate__card"><div class="card-top"></div><img class="gate__logo" src="../assets/img/logo-main.png" alt="">' + inner + '</div></div>'; }
  function signedIn(j) { S.session = j.session; store(SKEY, j.session); shell(); route(); if (j.recoveryLeft != null && j.recoveryLeft < 3) toast('You have ' + j.recoveryLeft + ' backup codes left. Make new ones in Profile & security.'); }
  function gate(msg) {
    api('/auth/status').then(function (st) {
      var setup = !st.setup;
      var ghToken = load('bp.ghToken');
      if (!ghToken) { try { var u = JSON.parse(load('sveltia-cms.user') || 'null'); if (u && u.token) ghToken = u.token; } catch (e) {} }
      card('<h1>' + (setup ? 'Create your admin login' : 'Welcome back') + '</h1>' +
        '<p>' + (setup ? 'Choose a username and password for the admin.' : 'Sign in to manage Bentley\'s Playhouse.') + '</p>' +
        '<form novalidate><div class="f"><label for="un">Username</label><input type="text" id="un" autocomplete="username" autocapitalize="off" spellcheck="false"></div>' +
        (setup ? '<div class="f"><label for="pw1">Password</label><input type="password" id="pw1" autocomplete="new-password" minlength="10" required><p class="hint">At least 10 characters.</p></div><div class="f"><label for="pw2">Type it again</label><input type="password" id="pw2" autocomplete="new-password" required></div>' +
          (ghToken ? '' : '<div class="f"><label for="ght">GitHub token (one time only)</label><input type="password" id="ght" autocomplete="off"><p class="hint">This proves you own the site. You won\'t need it again.</p></div>')
          : '<div class="f"><label for="pw">Password</label><input type="password" id="pw" autocomplete="current-password" required></div>') +
        '<p class="msg err" role="alert">' + esc(msg || '') + '</p><button class="btn btn--go" type="submit">' + (setup ? 'Create login & sign in' : 'Sign in') + '</button></form>');
      var form = $('form', app), m = $('.msg', app);
      $('#un').focus();
      // one video per pup (admins only)
      $$('[data-video]').forEach(function (box) {
        var k = box.getAttribute('data-video');
        function draw() {
          var v = get(data, k);
          box.innerHTML = (v ? '<video src="' + esc(uploads[v] ? uploads[v].base64 : imgSrc(v)) + '" controls playsinline preload="metadata" style="display:block;width:100%;max-width:360px;border-radius:14px;background:#000;margin-bottom:8px"></video>' : '') +
            '<div class="row__act" style="justify-content:flex-start"><label class="btn btn--ghost btn--sm"><input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" hidden>🎬 ' + (v ? 'Replace video' : 'Add a video') + '</label>' + (v ? '<button type="button" class="btn btn--ghost btn--sm" data-rm>Remove video</button>' : '') + '</div>';
          var rm = $('[data-rm]', box); if (rm) rm.onclick = function () { set(data, k, ''); dirty = true; draw(); };
          var inp = $('input', box);
          inp.onchange = function () {
            var f = inp.files[0]; if (!f) return;
            if (!/^video\//.test(f.type)) { toast('Please choose a video file.'); return; }
            if (f.size > 25 * 1024 * 1024) { toast('That video is ' + Math.round(f.size / 1048576) + ' MB. Please use one under 25 MB (trim it to about 30 seconds).'); return; }
            var ext = /quicktime/.test(f.type) || /\.mov$/i.test(f.name) ? 'mov' : /webm/.test(f.type) ? 'webm' : 'mp4';
            var fr = new FileReader();
            fr.onload = function () { set(data, k, addUpload(fr.result, 'video.' + ext)); dirty = true; draw(); };
            fr.onerror = function () { toast('We couldn\'t read that video. Please try another one.'); };
            fr.readAsDataURL(f);
          };
        }
        draw();
      });

      form.onsubmit = function (e) {
        e.preventDefault(); m.textContent = '';
        var un = $('#un').value.trim(), req;
        if (setup) {
          var a = $('#pw1').value, b = $('#pw2').value;
          if (!/^[A-Za-z0-9._-]{3,30}$/.test(un)) { m.textContent = 'Usernames are 3 to 30 letters or numbers.'; return; }
          if (a.length < 10) { m.textContent = 'Please use at least 10 characters.'; return; }
          if (a !== b) { m.textContent = 'The two passwords don\'t match.'; return; }
          req = api('/auth/setup', { method: 'POST', json: { username: un, password: a, githubToken: ghToken || ($('#ght') && $('#ght').value) } });
        } else req = api('/auth/login', { method: 'POST', json: { username: un, password: $('#pw').value } });
        $('button', form).disabled = true;
        req.then(function (j) {
          if (setup) { store('bp.ghToken', null); store('sveltia-cms.user', null); }
          if (j.needCode) return codeStep(j.pending);
          signedIn(j);
        }).catch(function (err) { m.textContent = err.message; $('button', form).disabled = false; });
      };
    }).catch(function () { card('<h1>Can\'t reach the admin</h1><p>Please check your connection and reload.</p>'); });
  }
  function codeStep(pending) {
    card('<h1>Enter your code</h1><p>Open your authenticator app and type the 6-digit code for Bentley\'s Playhouse.</p>' +
      '<form novalidate><div class="f"><label for="cd">6-digit code</label><input type="text" id="cd" inputmode="numeric" autocomplete="one-time-code" maxlength="11" style="font-size:24px;letter-spacing:.2em;text-align:center"></div>' +
      '<p class="hint">Lost your phone? Type one of your backup codes instead.</p><p class="msg err" role="alert"></p><button class="btn btn--go" type="submit">Verify</button></form>');
    var form = $('form', app), m = $('.msg', app), cd = $('#cd');
    cd.focus();
    cd.addEventListener('input', function () { if (/^\d{6}$/.test(cd.value.trim())) form.requestSubmit(); });
    form.onsubmit = function (e) {
      e.preventDefault(); m.textContent = ''; $('button', form).disabled = true;
      api('/auth/code', { method: 'POST', json: { pending: pending, code: cd.value } }).then(signedIn)
        .catch(function (err) { if (/too long/.test(err.message)) return gate(err.message); m.textContent = err.message; cd.value = ''; cd.focus(); $('button', form).disabled = false; });
    };
  }

  // ---------- shell ----------
  function shell() {
    app.className = '';
    app.innerHTML = '<div class="shell"><aside class="side" aria-label="Admin sections">' +
      '<a class="side__brand" href="#home"><img src="../assets/img/logo-main-dark.png" alt="Bentley\'s Playhouse"><small>Admin</small></a>' +
      '<a class="side__me" href="#profile" data-nav="profile"><span class="avatar" data-avatar></span><span><b data-myname>My profile</b><small>Profile &amp; security</small></span></a>' +
      '<a class="side__site" href="../" target="_blank" rel="noopener">🌐 View the website <span aria-hidden="true">↗</span><span class="sr-only"> (opens in a new tab)</span></a>' +
      '<a class="nav" href="#home" data-nav="home">🏡 Home</a>' +
      '<a class="nav" href="#submissions" data-nav="submissions">📥 Submitted pups <span class="count" data-subcount></span></a>' +
      '<a class="nav" href="#messages" data-nav="messages">📬 Messages <span class="count" data-msgcount></span></a>' +
      '<a class="nav" href="#cases" data-nav="cases">🐾 Adoption cases <span class="count" data-casecount></span></a>' +
      '<a class="nav" href="#rescues" data-nav="rescues">🤝 Rescue contacts</a>' +
      '<a class="nav" href="#pledges" data-nav="pledges">🙏 Pledges</a>' +
      '<a class="nav" href="#contacts" data-nav="contacts">👥 Contacts</a>' +
      '<a class="nav" href="#eventreqs" data-nav="eventreqs">📨 Event requests <span class="count" data-evcount></span></a>' +
      ORDER.map(function (k) { return '<a class="nav" href="#c/' + k + '" data-nav="c/' + k + '">' + COLS[k].icon + ' ' + esc(COLS[k].label) + '</a>'; }).join('') +
      '<a class="nav" href="#homephoto" data-nav="homephoto">🖼️ Homepage photo</a>' +
      '<a class="nav" href="#donations" data-nav="donations">💛 Donations</a>' +
      '<a class="nav" href="#spanish" data-nav="spanish">🌎 Spanish</a>' +
      '<a class="nav" href="#style" data-nav="style">🎨 Style guide</a>' +
      '<div class="side__sep"></div><a class="nav" href="#users" data-nav="users">👥 Manage users</a><a class="nav" href="#profile" data-nav="profile">⚙️ Profile &amp; security</a>' +
      '<div class="side__foot"><a href="../" target="_blank" rel="noopener">View the website ↗</a></div></aside>' +
      '<div><div class="topbar"><button type="button" data-menu>☰ Menu</button><b>Admin</b></div><main class="main" id="main" tabindex="-1"></main></div></div>';
    $('[data-menu]').onclick = function () { $('.shell').classList.toggle('menu-open'); };
    $$('.nav').forEach(function (n) { n.addEventListener('click', function () { $('.shell').classList.remove('menu-open'); }); });
    loadSubs(); loadMe(); loadEvReqs().catch(function () {}); api('/api/cases').then(function (j) { caseCount(j.cases); }).catch(function () {});
  }
  function main() { return $('#main'); }
  function loadMe() {
    return api('/auth/me').then(function (me) {
      S.me = me;
      if (!me.username && location.hash !== '#profile') { location.hash = '#profile'; toast('Choose a username for signing in, then click Save profile.'); }
      var n = $('[data-myname]'); if (n) n.textContent = me.name || me.username || 'My profile';
      var av = $('[data-avatar]'); if (av) av.innerHTML = me.photo ? '<img alt="" src="' + esc(me.photo) + '">' : esc(((me.name || me.username || '?').trim()[0] || '?').toUpperCase());
      return me;
    });
  }
  function loadSubs() {
    return api('/admin/list').then(function (j) { S.subs = j.submissions || []; var n = S.subs.filter(function (s) { return s.status === 'pending'; }).length; var c = $('[data-subcount]'); if (c) c.textContent = n ? n : ''; return S.subs; });
  }

  // ---------- router ----------
  var dirty = false;
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('hashchange', function () { if (dirty && !confirm('You have unsaved changes. Leave without saving?')) { dirty = false; return; } dirty = false; route(); });
  function route() {
    if (!S.session) return gate();
    var h = (location.hash || '#home').slice(1), p = h.split('/');
    $$('.nav, .side__me').forEach(function (n) { var k = n.getAttribute('data-nav'); n.setAttribute('aria-current', h === k || (k !== 'home' && h.indexOf(k + '/') === 0) ? 'page' : 'false'); });
    window.scrollTo(0, 0);
    if (h === 'home') return home();
    if (h === 'submissions') return submissions();
    if (h === 'donations') return donations();
    if (h === 'homephoto') return homePhoto();
    if (h === 'messages') return messages();
    if (h === 'rescues') return rescues();
    if (h === 'contacts') return contacts();
    if (p[0] === 'pledges') return pledges(p[1] ? decodeURIComponent(p[1]) : null);
    if (p[0] === 'cases') return cases(p[1] || null);
    if (h === 'eventreqs') return eventReqs();
    if (h === 'settings' || h === 'profile') return profile();
    if (h === 'users') return manageUsers();
    if (p[0] === 'spanish') return spanish(decodeURIComponent(p.slice(1).join('/') || ''));
    if (h === 'style') return styleGuide();
    if (p[0] === 'c' && COLS[p[1]]) return p[2] ? editor(p[1], p[2] === 'new' ? null : p[2]) : list(p[1]);
    location.hash = '#home';
  }

  // ---------- Spanish ----------
  // The Spanish site translates new English text automatically (worker/src/translate.js, about every 20 minutes).
  // Here a person can translate right away, fix anything that sounds off and approve it (approved Spanish always wins).
  function spanish(q) {
    main().innerHTML = '<div class="head"><div><h1>🌎 Spanish</h1><p>New text on the website is translated into Spanish automatically, usually within 20 minutes after it goes live. Read the automatic Spanish here, fix anything that sounds off and click Approve.</p></div><button class="btn btn--go" data-run>🌎 Translate new text now</button></div>' +
      '<div class="card"><label for="sp-q"><b>Find text</b></label><input id="sp-q" type="search" placeholder="A pup\'s name, an event, a word…" value="' + esc(q || '') + '" style="width:100%;margin-top:6px"><p class="hint">Keep the little tags like &lt;t1&gt;…&lt;/t1&gt; in the Spanish text, in the same places. They are links and bold words.</p></div>' +
      '<div data-sp><p class="empty">Loading…</p></div>';
    var all = [], box = $('[data-sp]'), qi = $('#sp-q');
    function draw() {
      var term = qi.value.trim().toLowerCase();
      var rows = all.filter(function (r) { return !term || r.en.toLowerCase().indexOf(term) > -1 || r.es.toLowerCase().indexOf(term) > -1; }).slice(0, 80);
      if (!all.length) { box.innerHTML = '<p class="empty">No automatic translations yet. When new text goes live on the website, it shows up here.</p>'; return; }
      if (!rows.length) { box.innerHTML = '<p class="empty">Nothing matches “' + esc(qi.value) + '” yet. If you just saved it, it shows up here after it\'s translated. Click “Translate new text now” about 2 minutes after saving.</p>'; return; }
      box.innerHTML = (rows.some(function (r) { return !r.approved; }) ? '<p><button class="btn btn--ghost btn--sm" data-all>✓ Approve everything shown</button></p>' : '') + rows.map(function (r, i) {
        return '<div class="card sp-row" data-i="' + i + '"><p class="sp-en"><span class="pill' + (r.approved ? ' ok' : ' warn') + '">' + (r.approved ? 'Approved' : 'Automatic') + '</span> ' + esc(r.en) + '</p><textarea rows="' + Math.min(8, Math.max(2, Math.ceil(r.es.length / 80))) + '" aria-label="Spanish">' + esc(r.es) + '</textarea><div class="actions"><button class="btn btn--go btn--sm" data-ok>✓ ' + (r.approved ? 'Save changes' : 'Approve') + '</button><span class="msg" data-msg role="status"></span></div></div>';
      }).join('');
      function save(list, btn) {
        if (btn) btn.disabled = true;
        return api('/api/translate/approve', { method: 'PUT', json: { items: list.map(function (x) { return { en: x.r.en, es: x.ta.value }; }) } }).then(function () {
          list.forEach(function (x) { x.r.approved = true; x.r.es = x.ta.value; });
          toast('Saved. The Spanish site updates in about 2 minutes.'); draw();
        }, function (e) { if (btn) btn.disabled = false; toast(e.message); });
      }
      $$('.sp-row', box).forEach(function (el) {
        var r = rows[+el.getAttribute('data-i')], ta = $('textarea', el);
        $('[data-ok]', el).onclick = function () { save([{ r: r, ta: ta }], this); };
      });
      var allBtn = $('[data-all]', box);
      if (allBtn) allBtn.onclick = function () { save($$('.sp-row', box).map(function (el) { return { r: rows[+el.getAttribute('data-i')], ta: $('textarea', el) }; }).filter(function (x) { return !x.r.approved; }), this); };
    }
    qi.addEventListener('input', draw);
    function load() { return api('/api/translate/list').then(function (j) { all = j.items || []; draw(); }, function (e) { box.innerHTML = '<p class="empty">' + esc(e.message) + '</p>'; }); }
    load();
    $('[data-run]').onclick = function () {
      var b = this; b.disabled = true; b.textContent = 'Translating…';
      api('/api/translate/run', { method: 'POST' }).then(function (j) {
        toast(j.translated ? 'Translated ' + j.translated + ' new ' + (j.translated === 1 ? 'piece' : 'pieces') + ' of text. The Spanish site updates in about 2 minutes.' : 'Everything on the website already has Spanish.');
        b.disabled = false; b.textContent = '🌎 Translate new text now'; return load();
      }, function (e) { toast(e.message); b.disabled = false; b.textContent = '🌎 Translate new text now'; });
    };
  }

  // ---------- style guide ----------
  function styleGuide() {
    var sw = function (hex, name, use) { return '<div class="sg-sw"><span style="background:' + hex + '"></span><b>' + name + '</b><code>' + hex + '</code><small>' + use + '</small></div>'; };
    main().innerHTML = '<div class="head"><div><h1>🎨 Style guide</h1><p>How Bentley\'s Playhouse looks and sounds. Start here before adding a new page, section or design, so everything keeps feeling like one place.</p></div></div>' +
      '<section class="card"><h2>Colors</h2><div class="sg-sws">' +
        sw('#2F45C8', 'Playhouse Blue', 'Buttons, links, header, footer') + sw('#5271FF', 'Bright Blue', 'Logo blue, accents') + sw('#FFBD59', 'Golden Shadow', 'Offset shadows, tape, tags') +
        sw('#FF914D', 'Paw Orange', 'Small accents (never burnt orange)') + sw('#8C52FF', 'Violet', 'Sparingly') + sw('#F2F5FF', 'Cream Blue', 'Page background') + sw('#FFFFFF', 'Paper', 'Cards and notes') + sw('#1F1D2B', 'Ink', 'Text') +
      '</div><p class="hint">Always light (no dark mode). No glows, no dark navy blocks, no grey pills on photos.</p></section>' +
      '<section class="card"><h2>Fonts</h2><p class="sg-f1">Fredoka: Headings and Big Names</p><p class="sg-f2">Figtree: everything you read. Body text, buttons, labels.</p><p class="sg-f3">Caveat: handwritten notes, tape labels</p><p class="hint">Caveat is only for short handwritten touches, like the sticky notes on the photo board.</p></section>' +
      '<section class="card"><h2>The look</h2><ul class="sg-list">' +
        '<li><b>Scrapbook and bulletin board.</b> White notes, see-through washi tape with torn ends, polaroid-style photos, real cork with an oak frame, an event ticket for the calendar.</li>' +
        '<li><b>Gold offset shadow</b> on things you can tap (buttons, round social buttons, notes on hover).</li>' +
        '<li><b>Round white social buttons</b> with blue icons. The name shows when you hover.</li>' +
        '<li><b>Photos:</b> wide and centered on phones; page header photos are arches. Photo credit is tiny vertical text along the right edge. Frame each pup\'s face with “Frame the main photo.”</li>' +
        '<li><b>Text is left-aligned</b>, never centered like a poem. Logos can be centered.</li>' +
        '<li><b>No emojis on the website</b> (hand-drawn doodles instead).</li>' +
        '<li><b>Phones first:</b> nothing clumped together; give every block room.</li>' +
      '</ul></section>' +
      '<section class="card"><h2>Writing</h2><ul class="sg-list">' +
        '<li><b>AP style.</b> The website fixes times, dates and common spellings for you when it publishes (5 p.m., 10 a.m. to 2 p.m., noon, Oct. 1, 2026).</li>' +
        '<li><b>No Oxford comma:</b> “food, vet visits and toys.”</li>' +
        '<li><b>Titles and headings in title case:</b> “What to Bring,” “The First 72 Hours.”</li>' +
        '<li><b>Numbers:</b> spell out one to nine (“three days”), figures for 10 and up. Ages are always figures (“4 months old”).</li>' +
        '<li><b>Breeds:</b> lowercase except names of places: “French bulldog,” “pit bull mix,” “German shepherd.”</li>' +
        '<li><b>Spanish:</b> neutral Latin American Spanish, “tú,” warm and plain. New text is translated automatically; approve it in 🌎 Spanish.</li>' +
        '<li><b>Voice:</b> warm, direct, practical. Say what to do, in order. No guilt.</li>' +
        '<li><b>Keep as written:</b> menu labels “Adopt & Foster” and “Contact & FAQ,” the homepage tag and other groups\' event names.</li>' +
      '</ul></section>';
  }

  // ---------- home ----------
  function home() {
    var pending = (S.subs || []).filter(function (s) { return s.status === 'pending'; }).length;
    main().innerHTML = '<div class="head"><div><h1>Hi ' + esc((S.me && (S.me.name || '').split(' ')[0]) || 'there') + '! 🐾</h1><p>Everything you save here goes live on the website in about 2 minutes.</p></div><a class="btn btn--ghost" href="../" target="_blank" rel="noopener">View the website ↗</a></div>' +
      '<div class="home-cards">' +
      '<a class="home-card" href="#submissions"><span class="big">' + (S.subs ? pending : '…') + '</span><b>Submitted pups</b><span>' + (pending ? 'waiting for your review' : 'Nothing new to review') + '</span></a>' +
      '<a class="home-card" href="#messages"><span class="big">' + (S.msgs ? unread() : '…') + '</span><b>Messages</b><span>From the Contact and Get Involved forms</span></a>' +
      '<a class="home-card" href="#cases"><span class="big">🐾</span><b>Adoption cases</b><span>Steps to follow for every “I want to adopt”</span></a>' +
      '<a class="home-card" href="#contacts"><span class="big">👥</span><b>Contacts</b><span>Everyone who pledged, and who wants the newsletter</span></a>' +
      '<a class="home-card" href="#pledges"><span class="big">🙏</span><b>Pledges</b><span>Who pledged to help pull a shelter dog</span></a>' +
      '<a class="home-card" href="#rescues"><span class="big">🤝</span><b>Rescue contacts</b><span>Every rescue and foster that listed a pup</span></a>' +
      '<a class="home-card" href="#c/pawsome/new"><span class="big">＋</span><b>Add a Pawsome Pooch</b><span>Feature a dog yourself</span></a>' +
      ORDER.map(function (k) { return '<a class="home-card" href="#c/' + k + '"><span class="big">' + COLS[k].icon + '</span><b>' + esc(COLS[k].label) + '</b><span>' + esc(COLS[k].intro) + '</span></a>'; }).join('') +
      '<a class="home-card" href="#homephoto"><span class="big">🖼️</span><b>Homepage photo</b><span>The big photo at the top of the home page</span></a>' +
      '<a class="home-card" href="#donations"><span class="big">💛</span><b>Donations</b><span>Payment handles, amounts and the Donate button</span></a>' +
      '</div>';
    if (!S.msgs) loadMsgs().then(function () { if ((location.hash || '#home') === '#home') home(); }).catch(function () {});
    if (!S.subs) loadSubs().then(function () { if ((location.hash || '#home') === '#home') home(); }).catch(function () {});
  }

  // ---------- list ----------
  function fetchCol(key, force) {
    if (S.cache[key] && !force) return Promise.resolve(S.cache[key]);
    return api('/api/content/' + key).then(function (j) { S.cache[key] = j.items; return j.items; });
  }
  function list(key, filter) {
    var C = COLS[key];
    filter = filter || (C.filters ? C.filters[0][0] : 'all');
    main().innerHTML = '<div class="head"><div><h1>' + C.icon + ' ' + esc(C.label) + '</h1><p>' + esc(C.intro) + '</p></div><a class="btn btn--go" href="#c/' + key + '/new">＋ Add ' + esc(C.one) + '</a></div>' +
      (C.filters ? '<div class="tabs" role="group" aria-label="Show">' + C.filters.map(function (f) { return '<button class="tab" data-f="' + f[0] + '" aria-pressed="' + (f[0] === filter) + '">' + f[1] + '</button>'; }).join('') + '</div>' : '') +
      '<div class="list" data-list><p class="empty">Loading…</p></div>';
    $$('[data-f]').forEach(function (b) { b.onclick = function () { list(key, b.getAttribute('data-f')); }; });
    fetchCol(key).then(function (items) {
      var shown = items.filter(function (it) { return !C.filters || filter === 'all' || it.data[C.filterKey] === filter; }).sort(C.sort);
      var L = $('[data-list]');
      if (!L) return;
      if (!shown.length) { L.innerHTML = '<p class="empty">Nothing here yet.</p>'; return; }
      L.innerHTML = shown.map(function (it) {
        var d = it.data, t = C.thumb(d), q = C.quick && C.quick(it);
        return '<div class="row" data-slug="' + esc(it.slug) + '" role="link" tabindex="0">' + (t ? '<img class="row__img" alt="" src="' + esc(imgSrc(t)) + '">' : '<span class="row__ph" aria-hidden="true">' + (C.ph ? C.ph(d) : C.icon) + '</span>') +
          '<div class="row__main"><div class="row__t">' + esc(d[C.titleKey] || it.slug) + '</div><div class="row__s">' + esc(C.sub(d)) + '</div></div>' +
          '<div class="row__act">' + (q ? '<button class="btn btn--ghost btn--sm" data-quick>' + q.label + '</button>' : '') + '<button class="btn btn--blue btn--sm" data-open>Edit</button></div></div>';
      }).join('');
      $$('.row', L).forEach(function (r) {
        var slug = r.getAttribute('data-slug'), open = function () { location.hash = '#c/' + key + '/' + slug; };
        r.addEventListener('click', function (e) { if (!e.target.closest('[data-quick]')) open(); });
        r.addEventListener('keydown', function (e) { if (e.key === 'Enter') open(); });
        var qb = $('[data-quick]', r);
        if (qb) qb.onclick = function () {
          var it = items.filter(function (x) { return x.slug === slug; })[0], q = C.quick(it);
          qb.disabled = true; qb.textContent = 'Saving…';
          var data = Object.assign({}, it.data, q.patch);
          api('/api/content/' + key + '/' + slug, { method: 'PUT', json: { data: data, body: it.body } }).then(function () { it.data = data; toast(it.data[C.titleKey] + ' marked adopted. The site updates in about 2 minutes.'); list(key, filter); })
            .catch(function (e) { toast(e.message); qb.disabled = false; qb.textContent = q.label; });
        };
      });
    }).catch(function (e) { var L = $('[data-list]'); if (L) L.innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }

  // ---------- editor ----------
  function editor(key, slug) {
    var C = COLS[key];
    main().innerHTML = '<p class="empty">Loading…</p>';
    (C.before ? C.before() : Promise.resolve()).then(function () { return fetchCol(key); }).then(function (items) {
      var it = slug ? items.filter(function (x) { return x.slug === slug; })[0] : null;
      if (slug && !it) { main().innerHTML = '<p class="empty">This ' + esc(C.one) + ' wasn\'t found. <a href="#c/' + key + '">Back</a></p>'; return; }
      var data = JSON.parse(JSON.stringify(it ? it.data : C.defaults()));
      data.body = it ? it.body : '';
      var uploads = {}, upN = 0;
      function addUpload(dataUrl, name) { var id = 'upload:' + (++upN) + ':' + name; uploads[id] = { id: id, name: name, base64: dataUrl }; S.preview[id] = dataUrl; return id; }

      main().innerHTML = '<a class="back" href="#c/' + key + '">← ' + esc(C.label) + '</a><div class="head"><div><h1>' + esc(it ? (it.data[C.titleKey] || slug) : 'New ' + C.one) + '</h1></div>' + (it && key === 'pawsome' ? '<a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="../pawsome-pooches/' + esc(slug) + '/">View on site ↗</a>' : '') + (it && key === 'news' && it.data.status === 'published' ? '<a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="../news/' + esc(slug) + '/">View on site ↗</a>' : '') + (it && key === 'press' && it.data.status !== 'draft' ? '<a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="../media/' + esc(slug) + '/">View on site ↗</a>' : '') + '</div>' +
        '<form novalidate data-form>' + C.groups.map(function (g) { return '<section class="card"><h2>' + esc(g[0]) + '</h2><div class="grid">' + g[1].map(fieldHtml).join('') + '</div></section>'; }).join('') +
        '<div class="actions"><button class="btn btn--go" type="submit">💾 Save' + (it ? ' changes' : '') + '</button>' + (C.preview ? '<button class="btn btn--blue" type="button" data-preview>👀 Preview</button>' : '') + (it ? '<a class="btn btn--ghost" href="#spanish/' + encodeURIComponent(String(it.data[C.titleKey] || slug)) + '">🌎 Translate to Spanish</a>' : '') + (it ? '<button class="btn btn--danger" type="button" data-del>Delete</button>' : '') + '<span class="msg" data-msg role="status"></span></div></form>';

      function fieldHtml(f) {
        var id = 'f-' + f.k.replace(/\./g, '-'), v = f.k === 'body' ? data.body : get(data, f.k), cls = 'f' + (f.wide || ['images', 'markdown', 'focus', 'repeat', 'blocks'].indexOf(f.type) > -1 ? ' wide' : '');
        var lab = '<label for="' + id + '">' + esc(f.label) + (f.req ? ' <span class="req">*</span>' : '') + '</label>';
        var hint = f.hint ? '<p class="hint">' + esc(f.hint) + '</p>' : '';
        var hide = f.show && !f.show(data) ? ' hidden' : '';
        var t = f.type || 'string', inner;
        if (typeof f.options === 'function') f = Object.assign({}, f, { options: f.options() });
        if (t === 'string') inner = lab + '<input type="text" id="' + id + '" data-k="' + f.k + '" value="' + esc(v || '') + '">';
        else if (t === 'number') inner = lab + '<input type="number" id="' + id + '" data-k="' + f.k + '" step="' + (f.step || '1') + '" min="0" value="' + esc(v == null ? '' : v) + '">';
        else if (t === 'date') inner = lab + '<input type="date" id="' + id + '" data-k="' + f.k + '" value="' + esc(v || '') + '">';
        else if (t === 'text') inner = lab + '<textarea id="' + id + '" data-k="' + f.k + '">' + esc(v || '') + '</textarea>';
        else if (t === 'markdown') inner = lab + '<textarea class="big" id="' + id + '" data-k="' + f.k + '">' + esc(v || '') + '</textarea>';
        else if (t === 'select') inner = lab + '<select id="' + id + '" data-k="' + f.k + '"><option value="">Choose…</option>' + f.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
        else if (t === 'bool') inner = '<label class="switch"><input type="checkbox" data-k="' + f.k + '"' + (v ? ' checked' : '') + '> ' + esc(f.label) + '</label>';
        else if (t === 'chips1' || t === 'chips') inner = '<span class="lbl" id="' + id + '">' + esc(f.label) + (f.req ? ' <span class="req">*</span>' : '') + '</span><div class="chips" role="group" aria-labelledby="' + id + '">' + f.options.map(function (o) {
          var on = t === 'chips' ? (v || []).indexOf(o[0]) > -1 : v === o[0];
          return '<label class="chip"><input type="' + (t === 'chips' ? 'checkbox' : 'radio') + '" name="' + id + '" data-k="' + f.k + '" value="' + esc(o[0]) + '"' + (on ? ' checked' : '') + '><span>' + esc(o[1]) + '</span></label>'; }).join('') + '</div>';
        else if (t === 'tags') inner = lab + '<div class="tagsbox" data-tags="' + f.k + '"></div>';
        else if (t === 'images' || t === 'image') inner = '<span class="lbl">' + esc(f.label) + (f.req ? ' <span class="req">*</span>' : '') + '</span><div class="photos" data-imgs="' + f.k + '" data-multi="' + (t === 'images') + '"></div>';
        else if (t === 'file') inner = lab + '<div class="fileline" data-file="' + f.k + '"></div>';
        else if (t === 'repeat') inner = '<span class="lbl">' + esc(f.label) + '</span><div class="repeat" data-repeat="' + f.k + '"></div>';
        else if (t === 'video') inner = '<span class="lbl">' + esc(f.label) + '</span><div class="videobox" data-video="' + f.k + '"></div>';
        else if (t === 'sharefocus') inner = '<span class="lbl">' + esc(f.label) + '</span><div class="sharebox" data-sharefocus="' + f.k + '"></div>';
        else if (t === 'blocks') inner = '<span class="lbl">' + esc(f.label) + '</span><div class="blocks" data-blocks="' + f.k + '"></div>';
        else if (t === 'focus') inner = '<span class="lbl">' + esc(f.label) + '</span><div class="focusbox" data-focus="' + f.k + '" data-src="' + f.src + '"></div>';
        return '<div class="' + cls + '" data-field="' + f.k + '"' + hide + '>' + inner + hint + '</div>';
      }

      var form = $('[data-form]'), msg = $('[data-msg]');
      form.addEventListener('input', function () { dirty = true; });
      form.addEventListener('change', function (e) {
        dirty = true;
        var el = e.target, k = el.getAttribute('data-k'); if (!k) return;
        readField(k, el);
        C.groups.forEach(function (g) { g[1].forEach(function (f) { if (f.show) { var w = $('[data-field="' + f.k + '"]'); if (w) w.hidden = !f.show(data); } }); });
      });
      function readField(k, el) {
        var f = findField(k), t = f.type || 'string', v;
        if (t === 'bool') v = el.checked;
        else if (t === 'number') v = el.value === '' ? '' : Number(el.value);
        else if (t === 'chips') v = $$('input[data-k="' + k + '"]:checked').map(function (x) { return x.value; });
        else v = el.value;
        if (k === 'body') data.body = v; else set(data, k, v);
      }
      function findField(k) { var r; C.groups.forEach(function (g) { g[1].forEach(function (f) { if (f.k === k) r = f; }); }); return r; }

      // tags
      $$('[data-tags]').forEach(function (box) {
        var k = box.getAttribute('data-tags');
        function draw() {
          var arr = get(data, k) || [];
          box.innerHTML = arr.map(function (t, i) { return '<span class="t">' + esc(t) + '<button type="button" data-i="' + i + '" aria-label="Remove ' + esc(t) + '">✕</button></span>'; }).join('') + '<input type="text" placeholder="Type and press Enter" aria-label="Add">';
          $$('button', box).forEach(function (b) { b.onclick = function () { arr.splice(+b.getAttribute('data-i'), 1); set(data, k, arr); dirty = true; draw(); }; });
          var inp = $('input', box);
          inp.onkeydown = function (e) { if ((e.key === 'Enter' || e.key === ',') && inp.value.trim()) { e.preventDefault(); arr.push(inp.value.trim().replace(/,$/, '')); set(data, k, arr); dirty = true; draw(); $('input', box).focus(); } };
          inp.onblur = function () { if (inp.value.trim()) { arr.push(inp.value.trim()); set(data, k, arr); dirty = true; draw(); } };
        }
        draw();
      });
      // story blocks (The Playhouse Post): paragraphs, headings, lists, quotes, notes, photos, embeds, "See also", dividers
      $$('[data-blocks]').forEach(function (box) {
        var k = box.getAttribute('data-blocks');
        var TYPES = [['p', '¶ Paragraph'], ['h2', 'Heading'], ['h3', 'Small heading'], ['ul', '• List'], ['ol', '1. List'], ['quote', '❝ Quote'], ['note', 'Note (italic)'], ['image', '🖼️ Photo'], ['images', '🖼️🖼️ Two photos'], ['embed', '▶️ Embed a post or video'], ['see', '👉 See also'], ['hr', '— Divider']];
        var NAME = {}; TYPES.forEach(function (t) { NAME[t[0]] = t[1]; });
        // the text boxes use **bold**, *italics* and [link text](https://…); the story file stores simple HTML
        function toEdit(h) { return String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, '**$2**').replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, '*$2*').replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
        function toHtml(t) { return esc(String(t || '').trim()).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g, '<a href="$2">$1</a>').replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>').replace(/\n/g, '<br>'); }
        // what's typed in a paragraph box → the simple HTML the website accepts (bold, italics, links, line breaks)
        function cleanHtml(h) {
          var tpl = document.createElement('template'); tpl.innerHTML = String(h || '');
          function walk(n) {
            var out = '';
            n.childNodes.forEach(function (c) {
              if (c.nodeType === 3) { out += esc(c.nodeValue.replace(/\u00a0/g, ' ')); return; }
              if (c.nodeType !== 1) return;
              var tag = c.tagName.toLowerCase(), inner = walk(c);
              if (tag === 'br') out += '<br>';
              else if (tag === 'b' || tag === 'strong' || (tag === 'span' && /bold|[6-9]00/.test(c.style.fontWeight))) out += inner ? '<strong>' + inner + '</strong>' : '';
              else if (tag === 'i' || tag === 'em' || (tag === 'span' && c.style.fontStyle === 'italic')) out += inner ? '<em>' + inner + '</em>' : '';
              else if (tag === 'a' && /^(https?:\/\/|\/)/.test(c.getAttribute('href') || '')) out += '<a href="' + esc(c.getAttribute('href')) + '">' + inner + '</a>';
              else if (tag === 'div' || tag === 'p') out += (out && !/<br>$/.test(out) ? '<br>' : '') + inner;
              else out += inner;
            });
            return out;
          }
          return walk(tpl.content).replace(/(<br>)+$/, '').replace(/<\/strong><strong>/g, '').replace(/<\/em><em>/g, '').trim();
        }
        function arr() { var a = get(data, k); if (!Array.isArray(a)) { a = []; set(data, k, a); } return a; }
        function changed() { dirty = true; }
        var TEXTY = { p: 1, quote: 1, note: 1 };
        function photoPick(b, field, label) {
          var v = field ? (b.images[field] || {}).src : b.src;
          return '<div class="blk__ph" data-phf="' + (field == null ? '' : field) + '">' + (v ? '<img alt="" src="' + esc(imgSrc(v)) + '"><button type="button" class="btn btn--ghost btn--sm" data-phx>Remove</button>' : '') + '<label class="btn btn--ghost btn--sm">' + (v ? 'Replace' : '＋ ' + label) + '<input type="file" accept="image/*" hidden data-phin></label></div>';
        }
        function bodyOf(b, i) {
          var t = b.type;
          if (TEXTY[t]) return '<div class="blk__tools"><button type="button" data-fmt="bold" title="Bold (select words first)"><b>B</b></button><button type="button" data-fmt="italic" title="Italics (select words first)"><i>I</i></button><button type="button" data-fmt="link" title="Link (select words first)">🔗 Link</button><button type="button" data-fmt="unlink" title="Remove link">Remove link</button></div><div class="blk__ed" contenteditable="true" role="textbox" aria-multiline="true" data-bk="text" data-ph="' + (t === 'p' && i === 0 ? 'Start writing, or paste the whole story here…' : t === 'quote' ? 'The quote, without quotation marks' : t === 'note' ? 'e.g. This interview has been edited for length and clarity.' : 'Write a paragraph…') + '">' + cleanHtml(b.text) + '</div>' + (t === 'quote' ? '<input type="text" data-bk="cite" placeholder="Who said it" value="' + esc(b.cite || '') + '">' : '');
          if (t === 'h2' || t === 'h3') return '<input type="text" data-bk="text" placeholder="' + (t === 'h2' ? 'Heading' : 'Small heading') + '" value="' + esc(b.text || '') + '">';
          if (t === 'ul' || t === 'ol') return '<textarea data-bk="items" rows="4" placeholder="One item per line">' + esc((b.items || []).map(toEdit).join('\n')) + '</textarea>';
          if (t === 'image') return photoPick(b, null, 'Add a photo') + '<input type="text" data-bk="caption" placeholder="Caption" value="' + esc(toEdit(b.caption)) + '"><input type="text" data-bk="credit" placeholder="Photo credit" value="' + esc(b.credit || '') + '"><input type="text" data-bk="alt" placeholder="Photo description (for screen readers)" value="' + esc(b.alt || '') + '"><label class="switch"><input type="checkbox" data-bk="narrow"' + (b.narrow ? ' checked' : '') + '> Smaller photo (for tall photos)</label>';
          if (t === 'images') { b.images = b.images || [{}, {}]; return '<div class="blk__two">' + photoPick(b, 0, 'First photo') + photoPick(b, 1, 'Second photo') + '</div><input type="text" data-bk="caption" placeholder="Caption for both photos" value="' + esc(toEdit(b.caption)) + '">'; }
          if (t === 'embed') { var kd = embedName(b.url); return '<input type="url" data-bk="url" placeholder="Paste the link to the Instagram, YouTube, Facebook, X, TikTok or Threads post" value="' + esc(b.url || '') + '"><p class="hint" data-embk>' + (b.url ? (kd ? '✓ ' + kd + ' post. It shows on the website (Preview shows a placeholder).' : '⚠️ This link isn\'t from Instagram, YouTube, Facebook, X, TikTok or Threads.') : '') + '</p><input type="text" data-bk="caption" placeholder="Caption (optional)" value="' + esc(toEdit(b.caption)) + '">'; }
          if (t === 'see') { var others = (S.cache.news || []).filter(function (x) { return x.data.status === 'published'; }); return '<select data-bk="slug"><option value="">Choose a published story…</option>' + others.map(function (x) { return '<option value="' + esc(x.slug) + '"' + (x.slug === b.slug ? ' selected' : '') + '>' + esc(x.data.title || x.slug) + '</option>'; }).join('') + '</select>' + (others.length ? '' : '<p class="hint">Once you publish other stories, you can link to them here.</p>'); }
          return '<p class="hint">A thin line between parts of the story.</p>';
        }
        function embedName(u) { u = String(u || ''); return /youtube\.com|youtu\.be/.test(u) ? 'YouTube' : /facebook\.com|fb\.watch/.test(u) ? 'Facebook' : /instagram\.com/.test(u) ? 'Instagram' : /(twitter|x)\.com\//.test(u) ? 'X' : /tiktok\.com/.test(u) ? 'TikTok' : /threads\.(net|com)/.test(u) ? 'Threads' : ''; }
        function addBar(at) { return '<div class="blk-add" data-at="' + at + '"><span class="hint">Add:</span>' + TYPES.map(function (t) { return '<button type="button" class="chip-btn" data-add="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>'; }
        function draw() {
          var a = arr();
          box.innerHTML = a.map(function (b, i) {
            return '<div class="blk blk--' + esc(b.type) + '" data-i="' + i + '"><div class="blk__head"><span class="blk__k">' + esc(NAME[b.type] || b.type) + '</span><span class="blk__btns">' + (i ? '<button type="button" data-up title="Move up" aria-label="Move up">↑</button>' : '') + (i < a.length - 1 ? '<button type="button" data-dn title="Move down" aria-label="Move down">↓</button>' : '') + '<button type="button" data-ins title="Add something above" aria-label="Add above">＋</button><button type="button" data-rm title="Remove" aria-label="Remove">✕</button></span></div>' + bodyOf(b, i) + '<div class="blk__insert" hidden>' + addBar(i) + '</div></div>';
          }).join('') + addBar(a.length);
          $$('.blk', box).forEach(function (el) {
            var i = +el.getAttribute('data-i'), b = a[i];
            var up = $('[data-up]', el), dn = $('[data-dn]', el);
            if (up) up.onclick = function () { a.splice(i - 1, 0, a.splice(i, 1)[0]); changed(); draw(); };
            if (dn) dn.onclick = function () { a.splice(i + 1, 0, a.splice(i, 1)[0]); changed(); draw(); };
            $('[data-ins]', el).onclick = function () { var x = $('.blk__insert', el); x.hidden = !x.hidden; };
            $('[data-rm]', el).onclick = function () { var empty = !(b.text || b.src || b.url || (b.items && b.items.length) || b.slug); if (!empty && !confirm('Remove this ' + (NAME[b.type] || 'part').replace(/^\W+\s*/, '').toLowerCase() + '?')) return; a.splice(i, 1); changed(); draw(); };
            $$('[data-bk]', el).forEach(function (inp) {
              var f = inp.getAttribute('data-bk');
              var read = function () {
                if (inp.type === 'checkbox') b[f] = inp.checked;
                else if (f === 'items') b.items = inp.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).map(toHtml);
                else if (f === 'text' && TEXTY[b.type]) b.text = cleanHtml(inp.innerHTML);
                else if (f === 'caption') b.caption = toHtml(inp.value);
                else b[f] = inp.value.trim();
                if (f === 'url') { var kd = embedName(b.url), h = $('[data-embk]', el); if (h) h.textContent = b.url ? (kd ? '✓ ' + kd + ' post. It shows on the website (Preview shows a placeholder).' : '⚠️ This link isn\'t from Instagram, YouTube, Facebook, X, TikTok or Threads.') : ''; }
                changed();
              };
              inp.addEventListener('input', read); inp.addEventListener('change', read);
              // pasting several paragraphs into a paragraph box splits them into separate paragraphs
              // pasting: plain text only (no fonts or colors from other apps); several paragraphs become separate paragraph boxes
              if (f === 'text' && TEXTY[b.type]) inp.addEventListener('paste', function (e) {
                e.preventDefault();
                var txt = String((e.clipboardData || window.clipboardData).getData('text') || '').replace(/\r/g, '');
                var parts = txt.split(/\n\s*\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
                if (b.type !== 'p' || parts.length < 2) { document.execCommand('insertText', false, txt.replace(/\n+/g, ' ')); return; }
                var empty = !inp.textContent.trim();
                var nb = parts.map(function (x) { return { type: 'p', text: esc(x).replace(/\n/g, '<br>') }; });
                a.splice.apply(a, [empty ? i : i + 1, empty ? 1 : 0].concat(nb));
                changed(); draw(); toast(parts.length + ' paragraphs added. Check them, and turn questions bold or into headings where needed.');
              });
            });
            $$('[data-fmt]', el).forEach(function (btn) {
              btn.onmousedown = function (e) { e.preventDefault(); }; // keep the selected words selected
              btn.onclick = function () {
                var ed = $('.blk__ed', el), w = btn.getAttribute('data-fmt'), sel = window.getSelection();
                if (!sel.rangeCount || !ed.contains(sel.anchorNode) || (w !== 'unlink' && sel.isCollapsed)) { toast('Select the words first, then click ' + (w === 'bold' ? 'B' : w === 'italic' ? 'I' : 'Link') + '.'); return; }
                if (w === 'link') { var r = sel.getRangeAt(0); var u = prompt('Paste the link (starts with https://)', 'https://'); if (!u || !/^https?:\/\/\S+$/.test(u.trim())) return; sel.removeAllRanges(); sel.addRange(r); document.execCommand('createLink', false, u.trim()); }
                else document.execCommand(w, false, null);
                ed.dispatchEvent(new Event('input'));
              };
            });
            $$('[data-phf]', el).forEach(function (ph) {
              var fld = ph.getAttribute('data-phf'), slot = fld === '' ? null : +fld;
              var setSrc = function (v) { if (slot == null) b.src = v; else { b.images[slot] = b.images[slot] || {}; b.images[slot].src = v; } changed(); draw(); };
              var x = $('[data-phx]', ph); if (x) x.onclick = function () { setSrc(''); };
              $('[data-phin]', ph).onchange = function () { var file = this.files && this.files[0]; if (!file) return; shrink(file, 3000).then(function (r) { setSrc(addUpload(r.dataUrl, r.name)); }).catch(function (er) { toast(er.message); }); };
            });
          });
          $$('[data-add]', box).forEach(function (btn) {
            btn.onclick = function () {
              var t = btn.getAttribute('data-add'), at = +btn.closest('[data-at]').getAttribute('data-at');
              var nb = { type: t }; if (t === 'images') nb.images = [{}, {}]; if (t === 'ul' || t === 'ol') nb.items = [];
              a.splice(at, 0, nb); changed(); draw();
              var f2 = $('.blk[data-i="' + at + '"] .blk__ed, .blk[data-i="' + at + '"] textarea, .blk[data-i="' + at + '"] input[type=text], .blk[data-i="' + at + '"] input[type=url]', box); if (f2) f2.focus();
            };
          });
        }
        draw();
      });
      // photo framing: every photo gets its own framing point (Cata, Dec. 5, 2026). Stored as photoFrames { "file.jpg": "x% y%" };
      // the main photo's point is also kept in photoFocus (the card, the share card and the watermark read it).
      var focusRedraw = function () {};
      $$('[data-focus]').forEach(function (box) {
        var k = box.getAttribute('data-focus'), srcK = box.getAttribute('data-src'), sel = 0;
        var single = !Array.isArray(get(data, srcK)) && srcK !== 'photos', ownFrames = {};
        function list() { var v = get(data, srcK); return (Array.isArray(v) ? v : v ? [v] : []).map(function (p) { return typeof p === 'string' ? p : p && p.image; }).filter(Boolean); }
        var key = function (p) { return String(p).split('?')[0].split('/').pop(); };
        function frames() { if (single) return ownFrames; if (!data.photoFrames || typeof data.photoFrames !== 'object') data.photoFrames = {}; return data.photoFrames; }
        function pos(p, i) { var v = String(frames()[key(p)] || (i === 0 ? get(data, k) : '') || ''); var m = v.match(/^(\d{1,3})% (\d{1,3})%$/); return m ? [+m[1], +m[2]] : [50, 50]; }
        function save(p, i, v) {
          var f = frames(); if (v) f[key(p)] = v; else delete f[key(p)];
          if (i === 0) set(data, k, v || '');
          dirty = true;
        }
        function draw() {
          var arr = list();
          if (!arr.length) { box.innerHTML = '<p class="hint">Add a photo first.</p>'; return; }
          if (sel >= arr.length) sel = 0;
          var p = arr[sel], xy = pos(p, sel), src = esc(imgSrc(p)), op = xy[0] + '% ' + xy[1] + '%';
          box.innerHTML = (arr.length > 1 ? '<div class="focus__pick" role="group" aria-label="Choose a photo to frame">' + arr.map(function (q, i) { return '<button type="button" class="focus__thumb' + (i === sel ? ' is-on' : '') + '" data-sel="' + i + '" aria-pressed="' + (i === sel) + '"><img alt="" src="' + esc(imgSrc(q)) + '" style="object-position:' + pos(q, i).join('% ') + '%"><span>' + (i ? 'Photo ' + (i + 1) : 'Main') + '</span></button>'; }).join('') + '</div>' : '') +
            '<div class="focus__full" data-pick title="Tap the dog\'s face"><img alt="" src="' + src + '" draggable="false"><span class="focus__dot" style="left:' + xy[0] + '%;top:' + xy[1] + '%"></span></div>' +
            '<div class="focus__side">' + (single ? '<span class="focus__cap">How it looks</span><div class="focus__card focus__card--' + esc(srcK.replace(/\W/g, '')) + '"><img alt="" src="' + src + '" style="object-position:' + op + '"></div>' : (sel === 0 ? '<span class="focus__cap">How the card looks</span><div class="focus__card"><img alt="" src="' + src + '" style="object-position:' + op + '"><span class="focus__ribbon">NEW THIS WEEK</span></div>' : '') +
            '<span class="focus__cap">On the pup\'s page</span><div class="focus__sq"><img alt="" src="' + src + '" style="object-position:' + op + '"></div>') +
            '<button type="button" class="btn btn--blue btn--sm" data-crop>✂️ Crop &amp; zoom</button><button type="button" class="btn btn--ghost btn--sm" data-reset>Center it again</button></div>';
          $$('[data-sel]', box).forEach(function (b) { b.onclick = function () { sel = +b.getAttribute('data-sel'); draw(); }; });
          $('[data-crop]', box).onclick = function () {
            var slot = document.createElement('div'); slot.className = 'crop-slot'; $('[data-pick]', box).replaceWith(slot); $('.focus__side', box).hidden = true;
            cropper(slot, originalSrc(p), function (dataUrl) {
              var name = key(p).replace(/^upload:\d+:/, '').replace(/\.[a-z]+$/i, '') + '-crop.jpg';
              var id = addUpload(dataUrl, name);
              if (single) set(data, srcK, id);
              else { var all = get(data, srcK) || []; var j = all.findIndex(function (q) { return (typeof q === 'string' ? q : q && q.image) === p; }); if (j > -1) all[j] = id; set(data, srcK, all); }
              save(p, sel, ''); dirty = true;
              if (imagesRedraw) imagesRedraw(); draw();
            }, draw);
          };
          var pick = $('[data-pick]', box), dragging = false;
          function setFrom(e) {
            var r = $('img', pick).getBoundingClientRect();
            var x = Math.round(Math.min(100, Math.max(0, (e.clientX - r.left) / r.width * 100)));
            var y = Math.round(Math.min(100, Math.max(0, (e.clientY - r.top) / r.height * 100)));
            var v = x + '% ' + y + '%'; save(p, sel, v);
            $('.focus__dot', box).style.left = x + '%'; $('.focus__dot', box).style.top = y + '%';
            $$('.focus__card img, .focus__sq img, .focus__thumb.is-on img', box).forEach(function (im) { im.style.objectPosition = v; });
          }
          pick.onpointerdown = function (e) { dragging = true; try { pick.setPointerCapture(e.pointerId); } catch (er) {} setFrom(e); };
          pick.onpointermove = function (e) { if (dragging) setFrom(e); };
          pick.onpointerup = pick.onpointercancel = function () { dragging = false; };
          $('[data-reset]', box).onclick = function () { save(p, sel, ''); draw(); };
        }
        focusRedraw = draw;
        draw();
      });
      // social card framing (pledge drives): same math as frameBox() in src/lib/covers.mjs
      $$('[data-sharefocus]').forEach(function (box) {
        var k = box.getAttribute('data-sharefocus'), F = null;
        C.groups.forEach(function (g) { g[1].forEach(function (x) { if (x.k === k) F = x; }); });
        function src() { return get(data, F.alt) || get(data, F.src) || ''; }
        function val() { var m = String(get(data, k) || '').match(/^(\d{1,3}(?:\.\d+)?)% (\d{1,3}(?:\.\d+)?)%(?: (\d(?:\.\d+)?))?$/); return m ? { x: +m[1], y: +m[2], z: m[3] ? +m[3] : 1 } : { x: 50, y: 50, z: 1 }; }
        function save(v) { set(data, k, Math.round(v.x) + '% ' + Math.round(v.y) + '% ' + (Math.round(v.z * 100) / 100)); dirty = true; }
        var PW = 680, PH = 630;
        function draw() {
          var p = src();
          if (!p) { box.innerHTML = '<p class="hint">Add a photo first.</p>'; return; }
          var title = 'Pledge for ' + (get(data, F.titleFrom) || '…') + '!';
          box.innerHTML = '<div class="sc"><div class="sc__card"><div class="sc__panel"><span class="sc__kick">' + esc(F.shareKicker.toUpperCase()) + '</span><b class="sc__title">' + esc(title) + '</b></div>' +
            '<div class="sc__photo" data-drag title="Drag to move the photo"><img alt="" draggable="false" src="' + esc(imgSrc(p)) + '"></div></div>' +
            '<div class="sc__ctl"><label>Zoom <input type="range" min="1" max="3" step="0.05" data-zoom></label><button type="button" class="btn btn--ghost btn--sm" data-reset>Center it again</button></div></div>';
          var ph = $('[data-drag]', box), img = $('img', ph), v = val(), nat = null;
          $('[data-zoom]', box).value = v.z;
          function place() {
            if (!nat) return;
            var s = Math.max(PW / nat[0], PH / nat[1]) * v.z, w = nat[0] * s, h = nat[1] * s;
            img.style.width = (w / PW * 100) + '%'; img.style.height = (h / PH * 100) + '%';
            img.style.left = ((PW - w) * v.x / 100 / PW * 100) + '%'; img.style.top = ((PH - h) * v.y / 100 / PH * 100) + '%';
          }
          img.onload = function () { nat = [img.naturalWidth, img.naturalHeight]; place(); };
          if (img.complete && img.naturalWidth) img.onload();
          $('[data-zoom]', box).oninput = function () { v.z = +this.value; place(); save(v); };
          $('[data-reset]', box).onclick = function () { v = { x: 50, y: 50, z: 1 }; $('[data-zoom]', box).value = 1; place(); set(data, k, ''); dirty = true; };
          var last = null;
          ph.onpointerdown = function (e) { last = [e.clientX, e.clientY]; try { ph.setPointerCapture(e.pointerId); } catch (er) {} };
          ph.onpointermove = function (e) {
            if (!last || !nat) return;
            var r = ph.getBoundingClientRect(), k2 = PW / r.width;
            var s = Math.max(PW / nat[0], PH / nat[1]) * v.z, slackX = PW - nat[0] * s, slackY = PH - nat[1] * s;
            if (slackX < -0.5) v.x = Math.min(100, Math.max(0, v.x + (e.clientX - last[0]) * k2 / slackX * 100));
            if (slackY < -0.5) v.y = Math.min(100, Math.max(0, v.y + (e.clientY - last[1]) * k2 / slackY * 100));
            last = [e.clientX, e.clientY]; place(); save(v);
          };
          ph.onpointerup = ph.onpointercancel = function () { last = null; };
        }
        var prev = focusRedraw; focusRedraw = function () { prev(); draw(); };
        draw();
      });
      // images
      var imagesRedraw = null;
      $$('[data-imgs]').forEach(function (box) {
        var k = box.getAttribute('data-imgs'), multi = box.getAttribute('data-multi') === 'true';
        function val() { var v = get(data, k); return multi ? (v || []).map(function (x) { return typeof x === 'string' ? x : x && x.image; }).filter(Boolean) : (v ? [v] : []); }
        function put(arr) { set(data, k, multi ? arr : (arr[0] || '')); dirty = true; draw(); focusRedraw(); }
        function draw() {
          var arr = val();
          box.innerHTML = arr.map(function (p, i) {
            return '<div class="ph' + (multi ? ' is-list' : '') + '"><img alt="" src="' + esc(imgSrc(p)) + '">' + (multi ? '<span class="tag">' + (i ? i + 1 : 'Main') + '</span>' : '') +
              '<span class="tools">' + (multi && i ? '<button type="button" data-l="' + i + '" aria-label="Move left">←</button>' : '') + (multi && i < arr.length - 1 ? '<button type="button" data-r="' + i + '" aria-label="Move right">→</button>' : '') + '<button type="button" data-x="' + i + '" aria-label="Remove photo">✕</button></span></div>';
          }).join('') + ((multi || !arr.length) ? '<label class="add-ph"><input type="file" accept="image/*" ' + (multi ? 'multiple ' : '') + 'hidden>＋<br>Add photo' + (multi ? 's' : '') + '</label>' : '<label class="add-ph"><input type="file" accept="image/*" hidden>Replace photo</label>');
          $$('[data-x]', box).forEach(function (b) { b.onclick = function () { arr.splice(+b.getAttribute('data-x'), 1); put(arr); }; });
          $$('[data-l]', box).forEach(function (b) { b.onclick = function () { var i = +b.getAttribute('data-l'); arr.splice(i - 1, 0, arr.splice(i, 1)[0]); put(arr); }; });
          $$('[data-r]', box).forEach(function (b) { b.onclick = function () { var i = +b.getAttribute('data-r'); arr.splice(i + 1, 0, arr.splice(i, 1)[0]); put(arr); }; });
          if (k === 'photos') imagesRedraw = draw;
          var inp = $('input[type=file]', box);
          inp.onchange = function () {
            var files = Array.prototype.slice.call(inp.files || []);
            var fmax = (findField(k) || {}).max; Promise.all(files.map(function (f2) { return shrink(f2, fmax); })).then(function (rs) { var ids = rs.map(function (r) { return addUpload(r.dataUrl, r.name); }); put(multi ? arr.concat(ids) : ids.slice(0, 1)); }).catch(function (e) { toast(e.message); });
          };
        }
        draw();
      });
      // file (receipt)
      $$('[data-file]').forEach(function (box) {
        var k = box.getAttribute('data-file');
        function draw() {
          var v = get(data, k);
          box.innerHTML = (v ? (uploads[v] ? '<span>📎 New file ready to save</span>' : '<a href="' + esc(imgSrc(v)) + '" target="_blank" rel="noopener">📎 View current file</a>') + ' <button type="button" class="btn btn--ghost btn--sm" data-rm>Remove</button>' : '') +
            '<label class="btn btn--ghost btn--sm"><input type="file" accept="image/*,application/pdf" hidden>' + (v ? 'Replace' : 'Upload') + '</label>';
          var rm = $('[data-rm]', box); if (rm) rm.onclick = function () { set(data, k, ''); dirty = true; draw(); };
          var inp = $('input', box);
          inp.onchange = function () { var f = inp.files[0]; if (!f) return; shrink(f).then(function (r) { set(data, k, addUpload(r.dataUrl, f.type === 'application/pdf' ? 'receipt.pdf' : 'receipt.jpg')); dirty = true; draw(); }).catch(function (e) { toast(e.message); }); };
        }
        draw();
      });

      // repeatable lists (press release photos, video links, links & files)
      $$('[data-repeat]').forEach(function (box) {
        var k = box.getAttribute('data-repeat'), f = findField(k);
        function arr() { var a = get(data, k); return Array.isArray(a) ? a : []; }
        function save(a) { set(data, k, a); dirty = true; }
        function draw() {
          var a = arr();
          box.innerHTML = a.map(function (item, i) {
            return '<div class="rep">' + f.of.map(function (sf) {
              var v = item[sf.k] || '', id = 'r-' + k + '-' + i + '-' + sf.k;
              if (sf.type === 'image') return '<div class="rep__f rep__img"><span class="lbl">' + esc(sf.label) + '</span>' + (v ? '<img alt="" src="' + esc(imgSrc(v)) + '">' : '') + '<label class="btn btn--ghost btn--sm"><input type="file" accept="image/*" hidden data-ri="' + i + '" data-rk="' + sf.k + '">' + (v ? 'Replace photo' : '＋ Choose photo') + '</label></div>';
              if (sf.type === 'file') return '<div class="rep__f"><span class="lbl">' + esc(sf.label) + '</span>' + (v ? (uploads[v] ? '<span>📎 New file ready to save</span> ' : '<a href="' + esc(imgSrc(v)) + '" target="_blank" rel="noopener">📎 ' + esc(String(v).split('/').pop()) + '</a> ') + '<button type="button" class="btn btn--ghost btn--sm" data-rclear="' + i + '" data-rk="' + sf.k + '">Remove file</button> ' : '') + '<label class="btn btn--ghost btn--sm"><input type="file" hidden data-ri="' + i + '" data-rk="' + sf.k + '" data-rfile>' + (v ? 'Replace file' : '＋ Upload a file') + '</label></div>';
              return '<div class="rep__f"><label for="' + id + '">' + esc(sf.label) + '</label><input type="text" id="' + id + '" value="' + esc(v) + '" data-ri="' + i + '" data-rk="' + sf.k + '">' + (sf.hint ? '<p class="hint">' + esc(sf.hint) + '</p>' : '') + '</div>';
            }).join('') + '<div class="rep__tools">' + (i ? '<button type="button" class="btn btn--ghost btn--sm" data-rup="' + i + '">↑ Move up</button>' : '') + '<button type="button" class="btn btn--danger btn--sm" data-rdel="' + i + '">Remove</button></div></div>';
          }).join('') + '<button type="button" class="btn btn--blue btn--sm" data-radd>＋ ' + esc(f.add || 'Add') + '</button>';
          $$('input[type=text][data-ri]', box).forEach(function (inp) { inp.oninput = function () { var a2 = arr(); a2[+inp.getAttribute('data-ri')][inp.getAttribute('data-rk')] = inp.value; save(a2); }; });
          $$('input[type=file][data-ri]', box).forEach(function (inp) {
            inp.onchange = function () {
              var file = inp.files[0]; if (!file) return;
              var i = +inp.getAttribute('data-ri'), sk = inp.getAttribute('data-rk'), sf = f.of.filter(function (x) { return x.k === sk; })[0];
              shrink(file, sf.max).then(function (r) { var a2 = arr(); a2[i][sk] = addUpload(r.dataUrl, inp.hasAttribute('data-rfile') ? file.name.replace(/[^\w.-]+/g, '-') : r.name); save(a2); draw(); }).catch(function (e) { toast(e.message); });
            };
          });
          $$('[data-rclear]', box).forEach(function (b) { b.onclick = function () { var a2 = arr(); a2[+b.getAttribute('data-rclear')][b.getAttribute('data-rk')] = ''; save(a2); draw(); }; });
          $$('[data-rdel]', box).forEach(function (b) { b.onclick = function () { var a2 = arr(); a2.splice(+b.getAttribute('data-rdel'), 1); save(a2); draw(); }; });
          $$('[data-rup]', box).forEach(function (b) { b.onclick = function () { var a2 = arr(), i = +b.getAttribute('data-rup'); a2.splice(i - 1, 0, a2.splice(i, 1)[0]); save(a2); draw(); }; });
          $('[data-radd]', box).onclick = function () { var a2 = arr(); var o = {}; f.of.forEach(function (sf) { o[sf.k] = ''; }); a2.push(o); save(a2); draw(); };
        }
        draw();
      });

      // Preview: the release exactly as it will look on the website (same renderer as the site)
      var pv = $('[data-preview]');
      if (pv && C.preview === 'news') pv.onclick = function () {
        var w = window.open('', '_blank');
        if (!w) { toast('Please allow pop-ups to see the preview.'); return; }
        import('./news-render.mjs?v=' + Date.now().toString(36)).then(function (R) {
          var d = JSON.parse(JSON.stringify(data)); d.slug = slug || slugify(d.title);
          var abs = function (u) { return /^(data:|https?:)/.test(u) ? u : new URL(u, location.href).href; };
          var pic = function (v) { return v ? abs(imgSrc(v)) : ''; };
          var wr = (S.cache['news-writers'] || []).filter(function (x) { return x.slug === d.writer; })[0];
          var helpers = { W: pic, SQ: pic, srcset: function (v) { return pic(v) + ' 1200w'; }, href: function (p2) { return abs('../' + p2); }, asset: function (p2) { return abs('../assets/' + p2); }, siteUrl: NEWSCFG.siteUrl || location.origin };
          var art = R.previewArticle(d, wr ? Object.assign({ slug: wr.slug }, wr.data) : null, NEWSCFG, helpers);
          var css = function (h) { return '<link rel="stylesheet" href="' + abs(h) + '">'; };
          var html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preview: ' + R.esc(d.title || 'Story') + '</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:ital,wght@0,400..800;1,400..600&family=Fredoka:wght@400..700&family=Caveat:wght@600;700&display=swap">' + css('../assets/css/site.css') + css('../assets/css/news.css') +
            '<style>.pv-bar{position:sticky;top:0;z-index:50;background:#1F1D2B;color:#fff;font:700 14px/1.4 Figtree,sans-serif;padding:10px 16px;text-align:center}</style></head><body class="is-news"><p class="pv-bar">Preview only. ' + (d.status === 'published' ? 'This story is set to Published: it goes on the website when you save.' : 'This story is a draft. Nobody else can see it.') + '</p><main id="main">' + art + '</main><script>window.BP_CONFIG={mode:"preview"};<\/script><script src="' + abs('../assets/js/news.js') + '" defer><\/script></body></html>';
          w.location.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        }).catch(function (er) { w.close(); toast('The preview couldn’t load. Please try again in a minute.'); console.error(er); });
      };
      else if (pv) pv.onclick = function () {
        var w = window.open('', '_blank');
        if (!w) { toast('Please allow pop-ups to see the preview.'); return; }
        import('./press-render.mjs').then(function (R) {
          var d = JSON.parse(JSON.stringify(data)), body = d.body || '';
          var abs = function (u) { return /^(data:|https?:)/.test(u) ? u : new URL(u, location.href).href; };
          var art = R.releaseHtml(d, body, { img: function (v) { return abs(imgSrc(v)); }, href: function (p2) { return abs('../' + p2); }, pdfUrl: '#', zipUrl: '#', about: 'Bentley’s Playhouse is a grassroots, volunteer-run dog rescue and advocacy organization founded by Cata Balzano in Miami in August 2022. Rescue. Rehab. Rehome. Repeat. Learn more at bentleysplayhouse.org.', contact: { email: 'hello@bentleysplayhouse.org' } });
          var html = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preview: ' + R.esc(d.title || '') + '</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400..800&family=Fredoka:wght@400..700&family=Caveat:wght@700&display=swap"><link rel="stylesheet" href="' + abs('../assets/css/site.css') + '"><style>body{background:var(--cream)}.pv-bar{position:sticky;top:0;z-index:9;background:#8C52FF;color:#fff;font:700 14px/1.4 Figtree,sans-serif;padding:10px 16px;text-align:center}</style></head><body><div class="pv-bar">Preview: this is how the release will look. ' + (d.status === 'draft' ? 'It is a draft, so it isn’t on the website yet.' : 'Save to publish your changes.') + ' The PDF and ZIP are made when you save.</div><main>' + art + '</main></body></html>');
          w.location.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        }).catch(function () { w.close(); toast('The preview couldn’t load. Please try again in a minute.'); });
      };

      form.onsubmit = function (e) {
        e.preventDefault();
        $$('[aria-invalid]', form).forEach(function (x) { x.removeAttribute('aria-invalid'); });
        var missing = [];
        C.groups.forEach(function (g) { g[1].forEach(function (f) {
          if (!f.req || (f.show && !f.show(data))) return;
          var v = f.k === 'body' ? data.body : get(data, f.k);
          if (v == null || v === '' || (Array.isArray(v) && !v.length)) { missing.push(f.label); var el = $('[data-field="' + f.k + '"] input, [data-field="' + f.k + '"] select, [data-field="' + f.k + '"] textarea', form); if (el) el.setAttribute('aria-invalid', 'true'); }
        }); });
        if (missing.length) { msg.className = 'msg err'; msg.textContent = 'Please fill in: ' + missing.join(', ') + '.'; return; }
        // AP style check: the website fixes times, dates, breeds and common spellings by itself when it publishes.
        // A serial (Oxford) comma needs a person, because "A, B, and C" isn't always a list.
        var texts = []; JSON.stringify(data, function (k2, v2) { if (typeof v2 === 'string' && !/^(upload:|data:|\/assets\/|https?:)/.test(v2)) texts.push(v2); return v2; });
        var oxford = null; var oxRe = /([\w'’-]+(?: [\w'’-]+){0,2}, [\w'’-]+(?: [\w'’-]+){0,2}), (and|or) [\w'’-]+/g;
        // Skip what isn't a list: a date ("Sept. 30, 2023, and") or an official name in capitals ("Farm, Food, and National Security Act").
        var notList = function (m) { if (/\b\d{4}$/.test(m[1])) return true; var parts = m[1].split(', '); var first = parts[0].split(' ').pop(), second = parts[1] || '', after = m[0].split(' ').pop(); return [first, second, after].every(function (w) { return /^[A-Z]/.test(w); }); };

        texts.some(function (t) { var m; oxRe.lastIndex = 0; while ((m = oxRe.exec(t))) { if (!notList(m)) { oxford = m[0]; return true; } } return false; });
        if (oxford && form.getAttribute('data-ap-ok') !== oxford) {
          form.setAttribute('data-ap-ok', oxford);
          msg.className = 'msg err'; msg.textContent = 'AP style check: “' + oxford + '” looks like an Oxford comma. If it\'s a list, remove the comma before “and”/“or” (“food, toys and beds”). If it\'s fine as is, click Save again.';
          return;
        }
        var body = data.body; var out = JSON.parse(JSON.stringify(data)); delete out.body;
        if (key === 'pawsome' && typeof out.count === 'number' && out.count <= 1) delete out.count;
        var newSlug = slug || (C.slugFrom ? C.slugFrom(out) : slugify(out[C.titleKey]));
        var used = {}; JSON.stringify(out, function (k2, v2) { if (typeof v2 === 'string' && uploads[v2]) used[v2] = uploads[v2]; return v2; });
        $('button[type=submit]', form).disabled = true; msg.className = 'msg'; msg.textContent = 'Saving…';
        api('/api/content/' + key + '/' + newSlug, { method: 'PUT', json: { data: out, body: body, isNew: !slug, uploads: Object.keys(used).map(function (u) { return used[u]; }) } }).then(function (j) {
          // keep showing the new photos until the site finishes publishing them
          mapPreviews(out, j.data);
          dirty = false;
          var items2 = S.cache[key] || []; var ex = items2.filter(function (x) { return x.slug === newSlug; })[0];
          if (ex) { ex.data = j.data; ex.body = body; } else items2.push({ slug: newSlug, data: j.data, body: body });
          toast('Saved! The website updates in about 2 minutes.');
          location.hash = '#c/' + key;
        }).catch(function (err) { msg.className = 'msg err'; msg.textContent = err.message; $('button[type=submit]', form).disabled = false; });
      };
      var del = $('[data-del]');
      if (del) del.onclick = function () {
        if (!confirm('Delete "' + (it.data[C.titleKey] || slug) + '" from the website? This can\'t be undone here.')) return;
        del.disabled = true;
        api('/api/content/' + key + '/' + slug, { method: 'DELETE' }).then(function () { S.cache[key] = (S.cache[key] || []).filter(function (x) { return x.slug !== slug; }); dirty = false; toast('Deleted. The website updates in about 2 minutes.'); location.hash = '#c/' + key; })
          .catch(function (e) { msg.className = 'msg err'; msg.textContent = e.message; del.disabled = false; });
      };
    }).catch(function (e) { main().innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }
  // After saving, the server swaps "upload:…" ids for real paths. Point those paths at the local preview until the site publishes them.
  function mapPreviews(sent, saved) {
    (function walk(a, b) {
      if (typeof a === 'string' && typeof b === 'string' && a !== b && S.preview[a]) S.preview[b] = S.preview[a];
      else if (a && b && typeof a === 'object') Object.keys(a).forEach(function (k) { walk(a[k], b[k]); });
    })(sent, saved);
  }

  // ---------- submissions ----------
  var SLOC = { 'mdas-doral': 'MDAS · Doral', 'mdas-medley': 'MDAS · Medley', broward: 'Broward shelter', rescue: 'Rescue', foster: 'In foster', family: 'Family rehoming', other: 'Other' };
  var SYN = { yes: 'Yes', no: 'No', some: 'Some / depends', unknown: 'Not sure' };
  var photoUrls = {};
  function submissions(tab) {
    tab = tab || 'pending';
    main().innerHTML = '<div class="head"><div><h1>📥 Submitted pups</h1><p>Pups sent through the "Submit a pup" form. Nothing goes on the site until you approve it.</p></div><a class="btn btn--ghost btn--sm" href="../pawsome-pooches/submit/" target="_blank" rel="noopener">See the form ↗</a></div><div class="tabs" data-tabs></div><div data-subs><p class="empty">Loading…</p></div>';
    loadSubs().then(function (list) {
      var c = { pending: 0, approved: 0, rejected: 0 }; list.forEach(function (s) { c[s.status] = (c[s.status] || 0) + 1; });
      $('[data-tabs]').innerHTML = [['pending', 'To review'], ['approved', 'Approved'], ['rejected', 'Rejected']].map(function (t) { return '<button class="tab" data-t="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + ' (' + c[t[0]] + ')</button>'; }).join('');
      $$('[data-t]').forEach(function (b) { b.onclick = function () { submissions(b.getAttribute('data-t')); }; });
      var items = list.filter(function (s) { return s.status === tab; });
      var box = $('[data-subs]');
      box.innerHTML = items.length ? items.map(subCard).join('') : '<p class="empty">' + (tab === 'pending' ? 'No new submissions. 🐶' : 'Nothing here yet.') + '</p>';
      items.forEach(function (s) { wireSub(s, tab); });
    }).catch(function (e) { $('[data-subs]').innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }
  function subCard(s) {
    var d = s.dog, p = s.submitter, photos = '';
    for (var i = 0; i < s.photoCount; i++) photos += '<figure data-i="' + i + '"' + (i === 0 ? ' class="main"' : '') + '><img alt="Photo ' + (i + 1) + '" data-ph="' + s.id + '/' + i + '"><figcaption>' + (i ? i + 1 : 'Main') + '</figcaption></figure>';
    var social = String(p.social || '').replace(/^@/, '');
    return '<article class="card" id="s-' + s.id + '"><div class="sub"><div><div class="photos" data-photos>' + (photos || '<p class="hint">Photos removed.</p>') + '</div>' + (s.status === 'pending' && s.photoCount > 1 ? '<p class="hint">Tap a photo to make it the main one.</p>' : '') + (s.status === 'pending' && s.photoCount ? '<div class="sub-frame"><span class="lbl">Frame the photos</span><p class="hint">Pick a photo, then tap the dog\'s face. The previews show exactly how it will look on the website.</p><div class="focusbox" data-subframe></div></div>' : '') + '</div><div>' +
      '<p><span class="pill ' + (s.status === 'approved' ? 'ok' : s.status === 'rejected' ? 'bad' : 'warn') + '">' + s.status + '</span><span class="pill">' + esc(SLOC[d.locationType] || d.locationType) + '</span><span class="pill">' + esc(d.needs === 'both' ? 'Adopt or foster' : d.needs === 'foster' ? 'Needs foster' : 'Needs adopter') + '</span></p>' +
      '<h2>' + esc(d.name) + '</h2><p class="hint">Submitted ' + esc(new Date(s.createdAt).toLocaleString()) + '</p>' +
      '<dl class="facts"><dt>Breed</dt><dd>' + esc(d.breed) + '</dd><dt>Age</dt><dd>' + esc(d.age) + '</dd><dt>Sex</dt><dd>' + esc(d.sex) + '</dd><dt>Spayed/neutered</dt><dd>' + SYN[d.fixed] + '</dd><dt>Vaccines</dt><dd>' + SYN[d.vaccinated] + '</dd><dt>Microchip</dt><dd>' + SYN[d.microchipped] + '</dd><dt>Heartworm neg.</dt><dd>' + SYN[d.heartworm] + '</dd>' +
      '<dt>Good with</dt><dd>Dogs: ' + SYN[d.goodWithDogs] + ' · Cats: ' + SYN[d.goodWithCats] + ' · Kids: ' + SYN[d.goodWithKids] + '</dd><dt>Where</dt><dd>' + esc([d.orgName, SLOC[d.locationType], d.city].filter(Boolean).join(', ')) + '</dd>' + (d.orgUrl ? '<dt>Rescue website</dt><dd><a href="' + esc(d.orgUrl) + '" target="_blank" rel="noopener">' + esc(d.orgUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) + ' ↗</a></dd>' : '') + (d.animalId ? '<dt>Shelter ID</dt><dd>' + esc(d.animalId) + '</dd>' : '') + '</dl>' +
      '<div class="private"><h3>Submitted by (private)</h3><dl class="facts"><dt>Name</dt><dd>' + esc(p.firstName + ' ' + p.lastName) + '</dd><dt>Social</dt><dd><a href="https://www.instagram.com/' + encodeURIComponent(social) + '/" target="_blank" rel="noopener">@' + esc(social) + '</a></dd><dt>Phone</dt><dd><a href="tel:' + esc(String(p.phone).replace(/[^\d+]/g, '')) + '">' + esc(p.phone) + '</a></dd><dt>Email</dt><dd><a href="mailto:' + esc(p.email) + '">' + esc(p.email) + '</a></dd>' + (p.email2 ? '<dt>Second email</dt><dd><a href="mailto:' + esc(p.email2) + '">' + esc(p.email2) + '</a></dd>' : '') + '</dl></div>' +
      (d.orgEmail || d.orgPhone || d.orgSocial ? '<div class="private"><h3>Rescue contact (shown on the listing)</h3><dl class="facts">' + (d.orgEmail ? '<dt>Email</dt><dd>' + esc(d.orgEmail) + '</dd>' : '') + (d.orgPhone ? '<dt>Phone</dt><dd>' + esc(d.orgPhone) + '</dd>' : '') + (d.orgSocial ? '<dt>Social</dt><dd>' + esc(d.orgSocial) + '</dd>' : '') + '</dl></div>' : '') +
      (s.status === 'pending' ?
        '<div class="grid"><div class="f wide"><label for="n-' + s.id + '">Name on the site</label><input type="text" id="n-' + s.id + '" value="' + esc(d.name) + '"></div>' +
        '<div class="f wide"><label for="t-' + s.id + '">One-line intro</label><input type="text" id="t-' + s.id + '" maxlength="220" placeholder="e.g. A goofy, gentle pit mix who loves car rides"></div>' +
        '<div class="f wide"><label for="b-' + s.id + '">Story</label><textarea id="b-' + s.id + '">' + esc(d.about) + '</textarea></div>' +
        '<label class="switch wide"><input type="checkbox" id="u-' + s.id + '"> Mark as urgent</label></div>' +
        '<div class="actions" style="position:static"><button class="btn btn--go" data-approve>✓ Approve &amp; publish</button><button class="btn btn--danger" data-reject>Reject</button><span class="msg" data-msg role="status"></span></div>'
        : s.status === 'approved' ? (s.reviewedAt && Date.now() - Date.parse(s.reviewedAt) < 4 * 60000 ? '<p class="msg">⏳ Going live in about 2 minutes. The website is rebuilding' + (s.published ? ', then it will be <a href="' + esc(s.published.url) + '" target="_blank" rel="noopener">here</a>' : '') + '.</p>' : '<p class="msg ok">Published' + (s.published ? ': <a href="' + esc(s.published.url) + '" target="_blank" rel="noopener">view on site</a>' : '') + '</p>') + '<p class="hint">' + (s.liveEmailSentAt ? '✉️ "Your listing is live" email sent ' + esc(new Date(s.liveEmailSentAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) + '. ' : '✉️ The "your listing is live" email goes out once the page is online. ') + 'Edit it or mark it adopted under Pawsome Pooches.</p>'
        : '<div class="actions" style="position:static"><button class="btn btn--ghost" data-delete>Delete for good</button><span class="msg" data-msg role="status"></span></div>') +
      '</div></div></article>';
  }
  // The 3 "Share to Stories" designs (js/story.js), drawn here so the "your listing is live" email can include them
  var SLONG = { 'mdas-doral': 'Miami-Dade Animal Services (Doral)', 'mdas-medley': 'Miami-Dade Animal Services (Medley)', broward: 'Broward County Animal Care', family: 'With their family', foster: 'In a foster home', rescue: 'A local rescue', other: '' };
  function storyImages(s, name, photo) {
    if (!window.BPStory || !photo) return Promise.resolve([]);
    var d = s.dog, slug = String(name || d.name).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'pup';
    var cap = function (x) { return x ? x.charAt(0).toUpperCase() + x.slice(1) : ''; };
    var btn = document.createElement('button');
    btn.setAttribute('data-pp-story', 'admin-' + s.id + '-' + Date.now());
    btn.setAttribute('data-story', JSON.stringify({ slug: slug, name: name || d.name, age: d.age, sex: cap(d.sex), breed: d.breed, needs: d.needs, where: d.orgName || SLONG[d.locationType] || '', city: d.city,
      fixed: d.fixed, vaccinated: d.vaccinated, microchipped: d.microchipped, good: { dogs: d.goodWithDogs, cats: d.goodWithCats, kids: d.goodWithKids }, photo: photo, focus: '', logo: '../assets/img/logo-badge.png' }));
    return Promise.all(window.BPStory.styles.map(function (st) {
      return window.BPStory.render(btn, st[0]).then(function (blob) {
        return new Promise(function (res) {
          var im = new Image(); im.onload = function () { var c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); URL.revokeObjectURL(im.src); res({ label: st[1], data: c.toDataURL('image/jpeg', 0.86) }); };
          im.onerror = function () { res(null); }; im.src = URL.createObjectURL(blob);
        });
      }).catch(function () { return null; });
    })).then(function (a) { return a.filter(Boolean); }).catch(function () { return []; });
  }
  function wireSub(s, tab) {
    var el = document.getElementById('s-' + s.id); if (!el) return;
    $$('img[data-ph]', el).forEach(function (img) {
      var k = img.getAttribute('data-ph'); if (photoUrls[k]) { img.src = photoUrls[k]; return; }
      api('/admin/photo/' + k).then(function (b) { photoUrls[k] = URL.createObjectURL(b); img.src = photoUrls[k]; drawFrame(); }).catch(function () {});
    });
    var order = []; for (var i = 0; i < s.photoCount; i++) order.push(i);
    // framing each photo before approving (Dec. 5, 2026): frames[original photo number] = "x% y%"
    var frames = {}, crops = {}, fsel = 0, fbox = $('[data-subframe]', el);
    // a cropped photo replaces the original everywhere in this card (and is what gets published)
    function showCrop(i) { var im = $('figure[data-i="' + i + '"] img', el); if (im) im.src = crops[i] || photoUrls[s.id + '/' + i] || ''; }
    function drawFrame() {
      if (!fbox) return;
      var src = function (i) { return crops[i] || photoUrls[s.id + '/' + i] || ''; };
      if (fsel >= order.length) fsel = 0;
      var cur = order[fsel], xy = (frames[cur] || '50% 50%').split(' ').map(parseFloat), op = xy[0] + '% ' + xy[1] + '%';
      if (!src(cur)) { fbox.innerHTML = '<p class="hint">Loading the photos…</p>'; return; }
      fbox.innerHTML = (order.length > 1 ? '<div class="focus__pick" role="group" aria-label="Choose a photo to frame">' + order.map(function (i, n) { return '<button type="button" class="focus__thumb' + (n === fsel ? ' is-on' : '') + '" data-fsel="' + n + '" aria-pressed="' + (n === fsel) + '"><img alt="" src="' + esc(src(i)) + '" style="object-position:' + (frames[i] || '50% 50%') + '"><span>' + (n ? 'Photo ' + (n + 1) : 'Main') + '</span></button>'; }).join('') + '</div>' : '') +
        '<div class="focus__full" data-pick title="Tap the dog\'s face"><img alt="" src="' + esc(src(cur)) + '" draggable="false"><span class="focus__dot" style="left:' + xy[0] + '%;top:' + xy[1] + '%"></span></div>' +
        '<div class="focus__side">' + (fsel === 0 ? '<span class="focus__cap">How the card looks</span><div class="focus__card"><img alt="" src="' + esc(src(cur)) + '" style="object-position:' + op + '"><span class="focus__ribbon">NEW THIS WEEK</span></div>' : '') +
        '<span class="focus__cap">On the pup\'s page</span><div class="focus__sq"><img alt="" src="' + esc(src(cur)) + '" style="object-position:' + op + '"></div>' +
        '<button type="button" class="btn btn--blue btn--sm" data-fcrop>✂️ Crop &amp; zoom</button><button type="button" class="btn btn--ghost btn--sm" data-freset>' + (crops[cur] ? 'Undo the crop' : 'Center it again') + '</button></div>';
      $$('[data-fsel]', fbox).forEach(function (b) { b.onclick = function () { fsel = +b.getAttribute('data-fsel'); drawFrame(); }; });
      var pick = $('[data-pick]', fbox), dragging = false;
      function setFrom(e) {
        var r = $('img', pick).getBoundingClientRect();
        var x = Math.round(Math.min(100, Math.max(0, (e.clientX - r.left) / r.width * 100))), y = Math.round(Math.min(100, Math.max(0, (e.clientY - r.top) / r.height * 100)));
        frames[cur] = x + '% ' + y + '%';
        $('.focus__dot', fbox).style.left = x + '%'; $('.focus__dot', fbox).style.top = y + '%';
        $$('.focus__card img, .focus__sq img, .focus__thumb.is-on img', fbox).forEach(function (im) { im.style.objectPosition = frames[cur]; });
      }
      pick.onpointerdown = function (e) { dragging = true; try { pick.setPointerCapture(e.pointerId); } catch (er) {} setFrom(e); };
      pick.onpointermove = function (e) { if (dragging) setFrom(e); };
      pick.onpointerup = pick.onpointercancel = function () { dragging = false; };
      $('[data-freset]', fbox).onclick = function () { if (crops[cur]) { delete crops[cur]; showCrop(cur); } delete frames[cur]; drawFrame(); };
      $('[data-fcrop]', fbox).onclick = function () {
        var slot = document.createElement('div'); slot.className = 'crop-slot'; $('[data-pick]', fbox).replaceWith(slot); $('.focus__side', fbox).hidden = true;
        cropper(slot, photoUrls[s.id + '/' + cur], function (dataUrl) { crops[cur] = dataUrl; delete frames[cur]; showCrop(cur); drawFrame(); }, drawFrame);
      };
    }
    drawFrame();
    var box = $('[data-photos]', el);
    if (s.status === 'pending') $$('figure', el).forEach(function (f) {
      f.onclick = function () { var i = +f.getAttribute('data-i'); order = [i].concat(order.filter(function (x) { return x !== i; })); order.forEach(function (x, n) { var fig = $('figure[data-i="' + x + '"]', box); box.appendChild(fig); fig.classList.toggle('main', n === 0); $('figcaption', fig).textContent = n ? n + 1 : 'Main'; }); fsel = 0; drawFrame(); };
    });
    var msg = $('[data-msg]', el), ap = $('[data-approve]', el), rj = $('[data-reject]', el), dl = $('[data-delete]', el);
    if (ap) ap.onclick = function () {
      ap.disabled = rj.disabled = true; msg.className = 'msg'; msg.textContent = 'Making the Instagram Story images…';
      var nm = $('#n-' + s.id).value;
      storyImages(s, nm, crops[order[0]] || photoUrls[s.id + '/' + order[0]]).then(function (stories) {
        msg.textContent = 'Publishing…';
        return api('/admin/approve/' + s.id, { method: 'POST', json: { name: nm, tagline: $('#t-' + s.id).value, story: $('#b-' + s.id).value, urgent: $('#u-' + s.id).checked, photoOrder: order, photoFrames: frames, photoCrops: crops, stories: stories } });
      })
        .then(function () { delete S.cache.pawsome; toast('Approved! It will be on Pawsome Pooches in about 2 minutes, while the website rebuilds.'); submissions(tab); })
        .catch(function (e) { msg.className = 'msg err'; msg.textContent = e.message; ap.disabled = rj.disabled = false; });
    };
    if (rj) rj.onclick = function () {
      if (!confirm('Reject "' + s.dog.name + '"? The photos will be deleted.')) return;
      rj.disabled = ap.disabled = true;
      api('/admin/reject/' + s.id, { method: 'POST', json: {} }).then(function () { toast('Rejected.'); submissions(tab); }).catch(function (e) { msg.className = 'msg err'; msg.textContent = e.message; rj.disabled = ap.disabled = false; });
    };
    if (dl) dl.onclick = function () {
      if (!confirm('Delete this submission for good?')) return;
      api('/admin/delete/' + s.id, { method: 'POST', json: {} }).then(function () { submissions(tab); }).catch(function (e) { msg.className = 'msg err'; msg.textContent = e.message; });
    };
  }

  // ---------- donations ----------
  // ---------- messages ----------
  function unread() { return (S.msgs || []).filter(function (m) { return !m.read; }).length; }
  function msgCount() { var c = $('[data-msgcount]'); if (c) c.textContent = unread() || ''; }
  function loadMsgs() { return api('/api/messages').then(function (j) { S.msgs = j.messages || []; msgCount(); return S.msgs; }); }
  // Reply opens the Mail app on the computer. In Mail → Settings → Composing, "Send new messages from" is set to
  // hello@bentleysplayhouse.org, so replies go out as Bentley's Playhouse.
  function gmailReply(m, subj) {
    var first = String(m.firstName || m.name || '').split(' ')[0];
    var subject = 'Re: ' + String(subj).replace(/^\S+ /, '') + ' - Bentley\'s Playhouse';
    return 'mailto:' + encodeURIComponent(m.email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent('Hi ' + first + ',\n\n');
  }
  function confirmLine(m) { return confirmLine0(m) + caseLink(m); }
  function confirmLine0(m) {
    var c = m.confirm;
    if (m.form !== 'adopt') return '';
    if (!c) return '<p class="msg-confirm is-unknown">✉️ Confirmation email: not recorded</p>';
    var when = new Date(c.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    if (c.status === 'sent') return '<p class="msg-confirm is-ok">✅ ' + esc(m.firstName || 'They') + ' got the confirmation email “' + esc(c.subject) + '” · ' + esc(when) + '</p>';
    if (c.status === 'off') return '<p class="msg-confirm is-warn">⚠️ No confirmation email: email sending was off</p>';
    return '<p class="msg-confirm is-bad">⚠️ The confirmation email didn\'t go through · ' + esc(when) + '. Reply to them yourself.</p>';  }
  function caseLink(m) { return m.form === 'adopt' ? ' <a class="btn btn--ghost btn--sm" href="#cases/' + esc(m.id) + '">🐾 Open case</a>' : ''; }
  // adoption / foster applications from /applications/… (worker/src/applications.js): every answer, grouped by section
  function appAnswers(m) {
    var last = '', out = '';
    m.answers.forEach(function (x) {
      if (x.s !== last) { out += (last ? '</dl>' : '') + '<h4 class="app-ans__h">' + esc(x.s) + '</h4><dl class="msg-dl app-ans__dl">'; last = x.s; }
      var a = Array.isArray(x.a) ? x.a.join(', ') : x.a;
      out += '<dt>' + esc(x.q) + '</dt><dd>' + (a ? esc(a).replace(/\n/g, '<br>') : '<span class="hint">—</span>') + '</dd>';
    });
    return '<details class="app-ans"' + (m.read ? '' : ' open') + '><summary>See all ' + m.answers.length + ' answers</summary>' + out + '</dl></details>';
  }
  function messages() {
    main().innerHTML = '<div class="head"><div><h1>📬 Messages</h1><p>What people send through the Contact form, the "Raise your hand" form, and "I want to adopt" on Pawsome Pooches, plus a note whenever a pup is marked adopted. Only admins can see these.</p></div><button class="btn btn--ghost" data-testmail>✉️ Send me test emails</button></div><div class="tabs" data-mtabs></div><div data-msgs><p class="empty">Loading…</p></div>';
    var tab = 'all';
    function draw() {
      var all = S.msgs || [], list = all.filter(function (m) { return tab === 'all' || (tab === 'unread' ? !m.read : m.form === tab); });
      var T = [['all', 'All', all.length], ['unread', 'Unread', unread()], ['contact', 'Contact', all.filter(function (m) { return m.form === 'contact'; }).length], ['involved', 'Get Involved', all.filter(function (m) { return m.form === 'involved'; }).length], ['adopt', 'Want to adopt', all.filter(function (m) { return m.form === 'adopt'; }).length], ['tip', 'Tips', all.filter(function (m) { return m.form === 'tip'; }).length], ['adoptapp', 'Adoption applications', all.filter(function (m) { return m.form === 'adoptapp'; }).length], ['fosterapp', 'Foster applications', all.filter(function (m) { return m.form === 'fosterapp'; }).length], ['adopted', 'Adopted', all.filter(function (m) { return m.form === 'adopted'; }).length]];
      $('[data-mtabs]').innerHTML = T.map(function (t) { return '<button class="tab" aria-pressed="' + (t[0] === tab) + '" data-t="' + t[0] + '">' + t[1] + ' <span>' + t[2] + '</span></button>'; }).join('');
      $$('[data-t]').forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-t'); draw(); }; });
      if (!list.length) { $('[data-msgs]').innerHTML = '<p class="empty">' + (all.length ? 'Nothing here.' : 'No messages yet. When someone uses a form on the website, it shows up here.') + '</p>'; return; }
      $('[data-msgs]').innerHTML = list.map(function (m) {
        var subj = m.form === 'tip' ? '🛡️ ' + (m.topic || 'Tip') : m.form === 'adoptapp' ? '📝 ' + (m.topic || 'Adoption application') : m.form === 'fosterapp' ? '🏡 Foster application' : m.form === 'contact' ? (m.topic || 'Contact form') : m.form === 'adopt' ? '🏡 ' + (m.topic || 'Wants to adopt') : m.form === 'adopted' ? '🎉 ' + (m.topic || 'Adopted') : 'Raise your hand';
        var rows = [['Pup', m.pupUrl ? '<a href="' + esc(m.pupUrl) + '" target="_blank" rel="noopener">' + esc(m.pupName || m.pup) + ' ↗</a>' : ''], ['Phone', m.phone && esc(m.phone)], [m.form === 'adopt' ? 'City' : 'Area', m.area && esc(m.area)], ['Interested in', esc((m.interests || []).join(', '))], ['Rescue', m.rescue && esc(m.rescue)], ['Details sent to', esc((m.sentTo || []).join(', '))]].filter(function (r) { return r[1]; });
        return '<section class="card msg-card' + (m.read ? '' : ' is-new') + '" data-id="' + esc(m.id) + '">' +
          '<div class="msg-top"><div><b>' + esc(m.name) + '</b> ' + (m.read ? '' : '<span class="pill">New</span>') + '<div class="hint">' + esc(subj) + ' · ' + esc(new Date(m.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</div></div>' +
          (m.email ? '<a class="btn btn--blue btn--sm" href="' + esc(gmailReply(m, subj)) + '">✉️ Reply</a>' : '') + '</div>' +
          (m.email ? '<p class="msg-email"><a href="mailto:' + esc(m.email) + '">' + esc(m.email) + '</a></p>' : '') +
          confirmLine(m) +
          (rows.length ? '<dl class="msg-dl">' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>' : '') +
          (m.message ? '<p class="msg-body">' + esc(m.message) + '</p>' : '') +
          (m.answers ? appAnswers(m) : '') +
          ((m.files || []).length ? '<div class="msg-files"><b>📎 Attachments</b>' + m.files.map(function (f) { return '<button type="button" class="btn btn--ghost btn--sm" data-file="' + f.n + '">' + esc(f.name) + ' <span class="hint">' + (f.size > 1048576 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB') + '</span></button>'; }).join('') + '</div>' : '') +
          '<div class="row__act" style="justify-content:flex-start;margin-top:10px"><button class="btn btn--ghost btn--sm" data-rd>' + (m.read ? 'Mark as unread' : 'Mark as read') + '</button><button class="btn btn--danger btn--sm" data-dl>Delete</button></div></section>';
      }).join('');
      $$('.msg-card').forEach(function (card) {
        var id = card.getAttribute('data-id'), m = S.msgs.filter(function (x) { return x.id === id; })[0];
        $$('[data-file]', card).forEach(function (b) {
          b.onclick = function () {
            var n = Number(b.getAttribute('data-file')), f = m.files.filter(function (x) { return x.n === n; })[0], w = window.open('', '_blank');
            b.disabled = true;
            api('/api/messages/' + id + '/file/' + n).then(function (blob) {
              var url = URL.createObjectURL(new Blob([blob], { type: f.type }));
              if (w && /^(application\/pdf|image\/(jpeg|png|webp))$/.test(f.type)) w.location = url;
              else { if (w) w.close(); var a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); }
              setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
            }).catch(function (e) { if (w) w.close(); alert(e.message); }).then(function () { b.disabled = false; });
          };
        });
        $('[data-rd]', card).onclick = function () { api('/api/messages/' + id + '/read', { method: 'POST', json: { read: !m.read } }).then(function () { m.read = !m.read; msgCount(); draw(); }).catch(function (e) { alert(e.message); }); };
        $('[data-dl]', card).onclick = function () { if (!confirm('Delete the message from ' + m.name + ' for good?')) return; api('/api/messages/' + id, { method: 'DELETE' }).then(function () { S.msgs = S.msgs.filter(function (x) { return x.id !== id; }); msgCount(); draw(); }).catch(function (e) { alert(e.message); }); };
      });
    }
    $('[data-testmail]').onclick = function () {
      var b = this, to = prompt('Send the 4 Pawsome Pooches emails (as tests) to which email address?', (S.me && S.me.email) || '');
      if (!to) return;
      b.disabled = true; b.textContent = 'Sending…';
      api('/api/mail/test', { method: 'POST', json: { to: to.trim() } }).then(function (j) { toast('Sent ' + j.sent.length + ' test emails to ' + j.to + '. Check your inbox (and spam, just in case).'); }, function (e) { alert(e.message); })
        .then(function () { b.disabled = false; b.textContent = '✉️ Send me test emails'; });
    };
    loadMsgs().then(draw).catch(function (e) { $('[data-msgs]').innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }

  // ---------- rescue contacts ----------
  // Every rescue/foster that sends a pup through the Pawsome Pooches form is added here automatically (worker/src/rescues.js).
  var RTYPE = { rescue: 'Rescue', foster: 'Foster', other: 'Other' };
  function socialLink(v) {
    v = String(v || '').trim();
    if (/^https?:\/\//i.test(v)) return '<a href="' + esc(v) + '" target="_blank" rel="noopener">' + esc(v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) + ' ↗</a>';
    var hnd = v.replace(/^@/, '');
    if (/^[\w.]{1,30}$/.test(hnd)) return '<a href="https://www.instagram.com/' + esc(hnd) + '/" target="_blank" rel="noopener">@' + esc(hnd) + ' ↗</a>';
    return esc(v);
  }
  function telLinks(p) { var d = String(p).replace(/[^\d+]/g, ''); return esc(p) + ' <a class="hint" href="tel:' + esc(d) + '">Call</a> · <a class="hint" href="sms:' + esc(d) + '">Text</a>'; }
  function day(iso) { return iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
  // ---------- contacts ----------
  // One private address book (worker/src/contacts.js). Everyone who pledges lands here; "Newsletter" = they left
  // "Send me Pups in My City" ticked. Pups in My City is on Substack (no API): download the list, import it there.
  function contacts() {
    main().innerHTML = '<div class="head"><div><h1>👥 Contacts</h1><p>Everyone who pledges for a pup is saved here automatically, one row per person. <b>Newsletter</b> means they asked for Pups in My City. People who pledged before that box existed are saved with it off.</p></div></div><div data-ct><p class="empty">Loading…</p></div>';
    var box = $('[data-ct]'), list = [], q = '', only = false;
    var day = function (iso) { return iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; };
    api('/api/contacts').then(function (j) { list = j.contacts || []; draw(); }, function (e) { box.innerHTML = '<p class="empty">' + esc(e.message) + '</p>'; });
    function csv(rows, name) {
      var cell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n')], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    }
    function draw() {
      var news = list.filter(function (c) { return c.news; });
      var shown = list.filter(function (c) {
        if (only && !c.news) return false;
        if (!q) return true;
        return (c.first + ' ' + c.last + ' ' + c.email + ' ' + c.social + ' ' + c.from).toLowerCase().indexOf(q) > -1;
      });
      box.innerHTML = '<section class="card">' +
        '<div class="pd-top"><div><h2 style="margin:0">' + list.length + (list.length === 1 ? ' contact' : ' contacts') + '</h2><p class="hint" style="margin:4px 0 0">' + news.length + ' asked for the newsletter</p></div>' +
        '<div class="row__act" style="flex-wrap:wrap"><button class="btn btn--ghost btn--sm" type="button" data-all' + (list.length ? '' : ' disabled') + '>⬇️ Download all contacts</button><button class="btn btn--go btn--sm" type="button" data-news' + (news.length ? '' : ' disabled') + '>⬇️ Newsletter list for Substack</button></div></div>' +
        '<p class="hint" style="margin:12px 0 0">To add the newsletter list to Pups in My City: in Substack, open <b>Subscribers</b>, choose <b>Add subscribers › Import</b> and upload the file.</p>' +
        '<div class="row__act" style="justify-content:flex-start;flex-wrap:wrap;margin:16px 0 4px;gap:12px"><input type="search" placeholder="Search name, email or social" data-q value="' + esc(q) + '" style="min-width:240px"><label class="pd-paid"><input type="checkbox" data-only' + (only ? ' checked' : '') + '> Newsletter only</label></div>' +
        (shown.length ? '<div class="pd-wrap"><table class="pd-table"><thead><tr><th>Name</th><th>Email</th><th>Social</th><th>Where from</th><th>Last seen</th><th>Newsletter</th><th><span class="sr-only">Remove</span></th></tr></thead><tbody>' +
          shown.map(function (c, i) {
            var soc = String(c.social || ''), ig = /^@[\w.]{1,30}$/.test(soc) ? 'https://www.instagram.com/' + soc.slice(1) + '/' : (/^https?:\/\//.test(soc) ? soc : '');
            return '<tr data-id="' + esc(c.id) + '"><td><b>' + esc((c.first + ' ' + c.last).trim() || '—') + '</b></td>' +
              '<td><a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a></td>' +
              '<td>' + (ig ? '<a href="' + esc(ig) + '" target="_blank" rel="noopener">' + esc(soc) + '</a>' : esc(soc)) + '</td>' +
              '<td>' + esc(c.from || '') + '</td><td>' + esc(day(c.lastAt)) + '</td>' +
              '<td><label class="pd-paid"><input type="checkbox" data-n' + (c.news ? ' checked' : '') + '> Yes</label></td>' +
              '<td><button class="btn btn--ghost btn--sm" type="button" data-rm aria-label="Remove ' + esc(c.first || c.email) + '">✕</button></td></tr>';
          }).join('') + '</tbody></table></div>' : '<p class="empty">' + (list.length ? 'No one matches.' : 'No contacts yet. Everyone who pledges will show up here.') + '</p>') +
        '</section>';
      var qi = $('[data-q]', box); qi.oninput = function () { q = this.value.trim().toLowerCase(); var pos = this.selectionStart; draw(); var n = $('[data-q]', box); n.focus(); n.setSelectionRange(pos, pos); };
      $('[data-only]', box).onchange = function () { only = this.checked; draw(); };
      $('[data-all]', box).onclick = function () {
        csv([['First name', 'Last name', 'Email', 'Social', 'Newsletter', 'Where from', 'First seen', 'Last seen']].concat(list.map(function (c) { return [c.first, c.last, c.email, c.social, c.news ? 'Yes' : 'No', c.from, (c.firstAt || '').slice(0, 10), (c.lastAt || '').slice(0, 10)]; })), 'contacts-' + today() + '.csv');
      };
      $('[data-news]', box).onclick = function () {
        csv([['email', 'name']].concat(news.map(function (c) { return [c.email, (c.first + ' ' + c.last).trim()]; })), 'pups-in-my-city-subscribers-' + today() + '.csv');
      };
      $$('tr[data-id]', box).forEach(function (tr) {
        var c = list.find(function (x) { return x.id === tr.getAttribute('data-id'); });
        $('[data-n]', tr).onchange = function () {
          var cb = this;
          if (cb.checked && !confirm('Only turn this on if ' + (c.first || 'they') + ' asked for the newsletter. Turn it on?')) { cb.checked = false; return; }
          api('/api/contacts/' + c.id, { method: 'PUT', json: { news: cb.checked } }).then(function () { c.news = cb.checked; toast(cb.checked ? 'Added to the newsletter list.' : 'Taken off the newsletter list.'); draw(); }, function (e) { cb.checked = !cb.checked; toast(e.message); });
        };
        $('[data-rm]', tr).onclick = function () {
          if (!confirm('Remove ' + ((c.first + ' ' + c.last).trim() || c.email) + ' from Contacts? Their pledges stay in Pledges. This can\'t be undone.')) return;
          api('/api/contacts/' + c.id, { method: 'DELETE' }).then(function () { list = list.filter(function (x) { return x !== c; }); toast('Removed.'); draw(); }, function (e) { toast(e.message); });
        };
      });
    }
  }

  // ---------- pledges ----------
  // Pledge drives (content/pledges) + who pledged (worker/src/pledges.js). Nothing is charged; once the dog is pulled,
  // "Email everyone who pledged" sends each person their amount and how to pay.
  function pledges(slug) {
    main().innerHTML = '<div class="head"><div><h1>🙏 Pledges</h1><p>People who promised money to help get a shelter pup out. Pledges go directly to the rescue that pulls the pup; we never collect the money. Once the pup is out, email everyone with how to pay the rescue, then tick who paid.</p></div><div class="row__act"><a class="btn btn--go" href="#c/pledges/new">＋ New pledge drive</a></div></div><div data-pd><p class="empty">Loading…</p></div>';
    var box = $('[data-pd]');
    var money = function (n) { n = Number(n) || 0; return '$' + (Math.round(n * 100) % 100 ? n.toFixed(2) : Math.round(n).toLocaleString('en-US')); };
    var day = function (iso) { return iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; };
    fetchCol('pledges', true).then(function (items) {
      items = (items || []).slice().sort(COLS.pledges.sort);
      if (!items.length) { box.innerHTML = '<p class="empty">No pledge drives yet. Click “New pledge drive” to make one.</p>'; return; }
      var cur = items.find(function (x) { return x.slug === slug; }) || items[0];
      box.innerHTML = (items.length > 1 ? '<div class="card"><label for="pd-pick"><b>Pledge drive</b></label> <select id="pd-pick">' + items.map(function (x) { return '<option value="' + esc(x.slug) + '"' + (x.slug === cur.slug ? ' selected' : '') + '>' + esc(x.data.name) + (x.data.animalId ? ' · ' + esc(x.data.animalId) : '') + ' (' + esc(PLS[x.data.status] || 'Pledging open') + ')</option>'; }).join('') + '</select></div>' : '') + '<div data-one><p class="empty">Loading…</p></div>';
      var pick = $('#pd-pick'); if (pick) pick.onchange = function () { location.hash = '#pledges/' + encodeURIComponent(pick.value); };
      drive(cur);
    }, function (e) { box.innerHTML = '<p class="empty">' + esc(e.message) + '</p>'; });

    function drive(it) {
      var d = it.data, one = $('[data-one]'), url = 'https://bentleysplayhouse.org/pledge/' + it.slug + '/';
      api('/api/pledges/' + encodeURIComponent(it.slug)).then(function (j) {
        var list = j.pledges || [], paid = list.filter(function (x) { return x.paid; });
        var paidSum = paid.reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0);
        one.innerHTML = '<section class="card">' +
          '<div class="pd-top"><div><h2 style="margin:0">' + esc(d.name) + (d.animalId ? ' · ' + esc(d.animalId) : '') + ' <span class="pill' + (d.status === 'pulled' ? ' ok' : '') + '">' + esc(PLS[d.status] || 'Pledging open') + '</span></h2>' +
          '<p class="hint" style="margin:4px 0 0"><a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(url.replace('https://', '')) + ' ↗</a> <button class="btn btn--ghost btn--sm" type="button" data-copy>Copy link</button></p></div>' +
          '<div class="pd-sum"><b>' + money(j.total) + '</b><span>' + j.count + (j.count === 1 ? ' pledge' : ' pledges') + (d.goal ? ' · goal ' + money(d.goal) : '') + '</span><span>' + money(paidSum) + ' paid so far</span></div></div>' +
          (Number(d.goal) ? (function () { var g = Number(d.goal), pct = Math.min(100, Math.round(j.total / g * 100)), met = j.total >= g; return '<div class="pd-goal" style="margin-top:14px"><div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:6px"><span>' + money(j.total) + ' of ' + money(g) + '</span><span' + (met ? ' style="color:#1B6E45"' : '') + '>' + (met ? '🎉 Goal met!' : pct + '%') + '</span></div><div style="height:14px;background:#DDE4FF;border-radius:999px;overflow:hidden"><span style="display:block;height:100%;width:' + pct + '%;min-width:14px;background:' + (met ? '#1B6E45' : '#FF914D') + ';border-radius:999px"></span></div></div>'; })() : '') +
          '<div class="row__act" style="justify-content:flex-start;flex-wrap:wrap;margin:16px 0 4px">' +
            '<a class="btn btn--ghost btn--sm" href="#c/pledges/' + encodeURIComponent(it.slug) + '">✏️ Edit page, photo or status</a>' +
            (d.status === 'open' ? '<button class="btn btn--danger btn--sm" type="button" data-close>🔒 Close pledges</button>' : '<button class="btn btn--ghost btn--sm" type="button" data-reopen>🔓 Reopen pledges</button>') +
            '<button class="btn btn--go btn--sm" type="button" data-mail' + (list.length ? '' : ' disabled') + '>✉️ Email everyone who pledged</button>' +
            '<button class="btn btn--ghost btn--sm" type="button" data-csv' + (list.length ? '' : ' disabled') + '>⬇️ Download spreadsheet</button></div>' +
          '<div data-closebox></div><div data-compose></div>' +
          (list.length ? '<div class="pd-wrap"><table class="pd-table"><thead><tr><th>Name</th><th>Email</th><th>Social</th><th class="num">Pledge</th><th>Date</th><th>Paid?</th><th><span class="sr-only">Remove</span></th></tr></thead><tbody>' +
            list.map(function (x, i) {
              var soc = String(x.social || ''), ig = /^@[\w.]{1,30}$/.test(soc) ? 'https://www.instagram.com/' + soc.slice(1) + '/' : (/^https?:\/\//.test(soc) ? soc : '');
              return '<tr data-i="' + i + '"><td><b>' + esc(x.first + ' ' + x.last) + '</b>' + (x.emailedAt ? '<br><small class="hint">✉️ Emailed ' + esc(day(x.emailedAt)) + '</small>' : '') + '</td>' +
                '<td><a href="mailto:' + esc(x.email) + '">' + esc(x.email) + '</a></td>' +
                '<td>' + (ig ? '<a href="' + esc(ig) + '" target="_blank" rel="noopener">' + esc(soc) + '</a>' : esc(soc)) + '</td>' +
                '<td class="num"><b>' + money(x.amount) + '</b></td><td>' + esc(day(x.at)) + '</td>' +
                '<td><label class="pd-paid"><input type="checkbox" data-paid' + (x.paid ? ' checked' : '') + '> Paid</label></td>' +
                '<td><button class="btn btn--ghost btn--sm" type="button" data-rm aria-label="Remove ' + esc(x.first) + '\'s pledge">✕</button></td></tr>';
            }).join('') + '</tbody></table></div>' : '<p class="empty">No pledges yet. Share the link: every pledge shows up here.</p>') +
          '</section>';
        $('[data-copy]', one).onclick = function () { navigator.clipboard.writeText(url).then(function () { toast('Link copied.'); }); };
        // close or reopen the drive: saves the status on the drive's page (the site updates in about 2 minutes)
        function setStatus(st, msg) {
          var data = {}; for (var k in d) data[k] = d[k]; data.status = st;
          return api('/api/content/pledges/' + encodeURIComponent(it.slug), { method: 'PUT', json: { data: data, body: it.body } }).then(function () { d.status = st; it.data = data; delete S.cache.pledges; toast(msg); drive(it); }, function (e) { toast(e.message); });
        }
        var cl = $('[data-close]', one), ro = $('[data-reopen]', one);
        if (cl) cl.onclick = function () {
          var cb = $('[data-closebox]', one);
          cb.innerHTML = '<div class="card" style="background:#FFF4EA;box-shadow:none"><h3 style="margin:0 0 6px">Close pledges for ' + esc(d.name) + '?</h3><p class="hint" style="margin:0 0 10px">The page stops taking pledges and shows "Pledges closed" with how much was raised' + (Number(d.goal) ? ' and the bar toward the ' + money(d.goal) + ' goal' : '') + '. You can reopen it any time.</p>' +
            '<div class="row__act" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn btn--go btn--sm" type="button" data-st="pulled">🎉 ' + esc(d.name) + ' is safe: close pledges</button><button class="btn btn--ghost btn--sm" type="button" data-st="closed">Close pledges (not pulled)</button><button class="btn btn--ghost btn--sm" type="button" data-cx>Cancel</button></div></div>';
          $('[data-cx]', cb).onclick = function () { cb.innerHTML = ''; };
          $$('[data-st]', cb).forEach(function (b) { b.onclick = function () { b.disabled = true; setStatus(b.getAttribute('data-st'), 'Pledges closed. The page updates in about 2 minutes.'); }; });
        };
        if (ro) ro.onclick = function () { if (confirm('Reopen pledges for ' + d.name + '? The page will take pledges again.')) setStatus('open', 'Pledges reopened. The page updates in about 2 minutes.'); };
        $$('tr[data-i]', one).forEach(function (tr) {
          var x = list[+tr.getAttribute('data-i')];
          $('[data-paid]', tr).onchange = function () {
            var cb = this;
            api('/api/pledges/' + encodeURIComponent(it.slug) + '/' + x.id, { method: 'PUT', json: { paid: cb.checked } }).then(function () { x.paid = cb.checked; toast(cb.checked ? 'Marked as paid.' : 'Marked as not paid.'); }, function (e) { cb.checked = !cb.checked; toast(e.message); });
          };
          $('[data-rm]', tr).onclick = function () {
            if (!confirm('Remove ' + x.first + ' ' + x.last + '\'s ' + money(x.amount) + ' pledge? This can\'t be undone.')) return;
            api('/api/pledges/' + encodeURIComponent(it.slug) + '/' + x.id, { method: 'DELETE' }).then(function () { toast('Removed.'); drive(it); }, function (e) { toast(e.message); });
          };
        });
        var csv = $('[data-csv]', one);
        csv.onclick = function () {
          var cell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
          var out = [['First name', 'Last name', 'Email', 'Social', 'Pledge', 'Date', 'Paid', 'Emailed']].concat(list.map(function (x) { return [x.first, x.last, x.email, x.social, Number(x.amount).toFixed(2), (x.at || '').slice(0, 10), x.paid ? 'Yes' : 'No', (x.emailedAt || '').slice(0, 10)]; }))
            .map(function (r) { return r.map(cell).join(','); }).join('\r\n');
          var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + out], { type: 'text/csv' })); a.download = 'pledges-' + it.slug + '-' + today() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
        };
        $('[data-mail]', one).onclick = function () {
          // Nov 2: built from fields (rescue + ways to pay) so every email looks on brand; no pasted captions
          var c = $('[data-compose]', one), nm = d.name;
          var TYPES = [['zeffy', 'Zeffy link'], ['zelle', 'Zelle'], ['venmo', 'Venmo'], ['cashapp', 'Cash App'], ['paypal', 'PayPal'], ['check', 'Check'], ['link', 'Other donation page'], ['other', 'Other']];
          var PH = { zeffy: 'https://www.zeffy.com/… (the full link from the browser bar)', zelle: 'Email or phone for Zelle', venmo: '@username', cashapp: '$cashtag', paypal: 'PayPal email or paypal.me link', check: 'Mailing address (two lines is fine)', link: 'https://…', other: 'Details' };
          function rowHtml(m) {
            m = m || { type: 'zeffy', value: '', payee: '' };
            return '<div class="pm-row" style="display:grid;grid-template-columns:150px 1fr auto;gap:8px;align-items:start;margin-top:8px"><select data-t aria-label="Way to pay">' + TYPES.map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === m.type ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select>' +
              '<div><input type="text" data-p placeholder="Make the check out to…" value="' + esc(m.payee || '') + '" style="width:100%;margin-bottom:6px' + (m.type === 'check' || m.type === 'link' || m.type === 'other' ? '' : ';display:none') + '"><textarea data-v rows="' + (m.type === 'check' ? 2 : 1) + '" style="width:100%;min-height:0" placeholder="' + esc(PH[m.type]) + '">' + esc(m.value || '') + '</textarea></div>' +
              '<button type="button" class="btn btn--ghost btn--sm" data-rmrow aria-label="Remove">✕</button></div>';
          }
          c.innerHTML = '<div class="card" style="background:#F2F5FF;box-shadow:none"><h3 style="margin:0 0 8px">Email everyone who pledged</h3>' +
            '<p class="hint">Each person gets their own branded email from hello@bentleysplayhouse.org with their name, their pledge amount and the ways to pay below. {first} becomes their first name and {amount} their pledge.</p>' +
            '<div class="f"><label for="pm-to">Send to</label><select id="pm-to"><option value="all">Everyone (' + list.length + ')</option><option value="unpaid">Only people who haven\'t paid (' + list.filter(function (x) { return !x.paid; }).length + ')</option><option value="unemailed">Only people not emailed yet (' + list.filter(function (x) { return !x.emailedAt; }).length + ')</option></select></div>' +
            '<div class="f" style="margin-top:10px"><label for="pm-s">Subject</label><input id="pm-s" type="text" style="width:100%" value="' + esc(nm) + ' is safe! Here\'s how to send your pledge"></div>' +
            '<div class="f" style="margin-top:10px"><label for="pm-m">Opening line</label><textarea id="pm-m" rows="2" style="width:100%">' + esc(nm + ' is out of the shelter, and you helped make it happen. Thank you!') + '</textarea></div>' +
            '<div class="grid" style="margin-top:10px"><div class="f"><label for="pm-rn">Rescue that pulled ' + esc(nm) + ' <span class="req">*</span></label><input id="pm-rn" type="text" placeholder="For example The Pittie Party of Central Florida"></div><div class="f"><label for="pm-ri">Their Instagram (optional)</label><input id="pm-ri" type="text" placeholder="@handle"></div></div>' +
            '<div class="f" style="margin-top:10px"><b>Ways to send the pledge</b><p class="hint">One per line. Paste the full link for Zeffy (from the browser bar, not from an Instagram caption, where links get cut with "...").</p><div data-rows>' + rowHtml() + '</div><button type="button" class="btn btn--ghost btn--sm" data-addrow style="margin-top:8px">+ Add another way</button></div>' +
            '<div class="row__act" style="justify-content:flex-start;margin-top:12px"><button class="btn btn--ghost btn--sm" type="button" data-prev>👀 Preview the email</button><button class="btn btn--go btn--sm" type="button" data-send>✉️ Send</button><button class="btn btn--ghost btn--sm" type="button" data-x>Cancel</button><span class="msg" data-m></span></div><div data-pv></div></div>';
          var rows = $('[data-rows]', c);
          function wire() {
            $$('.pm-row', rows).forEach(function (r) {
              $('[data-rmrow]', r).onclick = function () { r.remove(); };
              $('[data-t]', r).onchange = function () { var t = this.value, v = $('[data-v]', r), pp = $('[data-p]', r); v.placeholder = PH[t]; v.rows = t === 'check' ? 2 : 1; pp.style.display = (t === 'check' || t === 'link' || t === 'other') ? '' : 'none'; pp.placeholder = t === 'check' ? 'Make the check out to…' : 'What to call it (for example Amazon wishlist)'; };
            });
          }
          wire();
          $('[data-addrow]', c).onclick = function () { rows.insertAdjacentHTML('beforeend', rowHtml({ type: 'zelle' })); wire(); };
          $('[data-x]', c).onclick = function () { c.innerHTML = ''; };
          function payload(extra) {
            var o = { subject: $('#pm-s', c).value, intro: $('#pm-m', c).value, rescue: { name: $('#pm-rn', c).value, instagram: $('#pm-ri', c).value }, only: $('#pm-to', c).value,
              methods: $$('.pm-row', rows).map(function (r) { return { type: $('[data-t]', r).value, value: $('[data-v]', r).value, payee: $('[data-p]', r).value }; }) };
            for (var k in extra) o[k] = extra[k];
            return o;
          }
          $('[data-prev]', c).onclick = function () {
            var pv = $('[data-pv]', c);
            api('/api/pledges/' + encodeURIComponent(it.slug) + '/email', { method: 'POST', json: payload({ preview: true }) }).then(function (r) {
              pv.innerHTML = '<p class="hint" style="margin-top:12px">Preview (sample name and amount):</p><iframe title="Email preview" style="width:100%;height:720px;border:1px solid #dde;border-radius:12px;background:#fff"></iframe>';
              $('iframe', pv).srcdoc = r.html;
            }, function (e) { $('[data-m]', c).textContent = e.message; });
          };
          $('[data-send]', c).onclick = function () {
            var b = this, to = $('#pm-to', c);
            var n = to.options[to.selectedIndex].text.replace(/.*\((\d+)\).*/, '$1');
            if (!confirm('Send this email to ' + n + ' ' + (n === '1' ? 'person' : 'people') + '?')) return;
            b.disabled = true; $('[data-m]', c).textContent = 'Sending… this takes about a second per person.';
            api('/api/pledges/' + encodeURIComponent(it.slug) + '/email', { method: 'POST', json: payload({}) }).then(function (r) {
              toast('Sent ' + r.sent + ' of ' + r.of + (r.failed ? '. ' + r.failed + ' didn\'t send; try "Only people not emailed yet".' : '.')); drive(it);
            }, function (e) { b.disabled = false; $('[data-m]', c).textContent = e.message; });
          };
        };
      }, function (e) { one.innerHTML = '<p class="empty">' + esc(e.message) + '</p>'; });
    }
  }

  function rescues() {
    main().innerHTML = '<div class="head"><div><h1>🤝 Rescue contacts</h1><p>Every rescue and foster that lists a pup on Pawsome Pooches is saved here automatically, with the person who sent it in. Only admins can see this. You can also add one yourself, fix details and write notes.</p></div><div class="row__act"><button class="btn btn--ghost" data-csv>⬇️ Download spreadsheet</button><button class="btn btn--go" data-add>＋ Add a rescue</button></div></div>' +
      '<div class="card"><label for="rq"><b>Find a rescue</b></label><input id="rq" type="search" placeholder="Name, email, phone, Instagram, city or pup…" style="width:100%;margin-top:6px"></div>' +
      '<div data-new></div><div data-rs><p class="empty">Loading…</p></div>' +
      '<p class="hint" style="margin-top:8px">Missing someone? <button class="btn btn--ghost btn--sm" data-imp>🔄 Collect again from all pups</button></p>';
    var list = [], live = {}, box = $('[data-rs]'), q = $('#rq');
    function form(r) {
      r = r || { type: 'rescue', emails: [], phones: [], socials: [], cities: [] };
      var ta = function (id, label, v, hint) { return '<div class="f"><label for="' + id + '">' + label + '</label><textarea id="' + id + '" rows="2" style="min-height:0">' + esc((v || []).join('\n')) + '</textarea>' + (hint ? '<p class="hint">' + hint + '</p>' : '') + '</div>'; };
      return '<form class="r-form" novalidate><div class="grid">' +
        '<div class="f"><label for="rn">Name <span class="req">*</span></label><input type="text" id="rn" value="' + esc(r.name || '') + '" maxlength="120"></div>' +
        '<div class="f"><label for="rt">Type</label><select id="rt">' + Object.keys(RTYPE).map(function (k) { return '<option value="' + k + '"' + (r.type === k ? ' selected' : '') + '>' + RTYPE[k] + '</option>'; }).join('') + '</select></div>' +
        ta('re', 'Emails', r.emails, 'One per line') + ta('rp', 'Phone numbers', r.phones, 'One per line') +
        ta('rs', 'Social media', r.socials, '@handle or a link, one per line') + ta('rc', 'City or area', r.cities) +
        '<div class="f wide"><label for="rw">Website</label><input type="url" id="rw" value="' + esc(r.website || '') + '" placeholder="https://"></div>' +
        '<div class="f wide"><label for="rno">Notes (only admins see these)</label><textarea id="rno" rows="3">' + esc(r.notes || '') + '</textarea></div>' +
        '</div><div class="row__act" style="justify-content:flex-start;margin-top:12px"><button class="btn btn--go btn--sm" type="submit">💾 Save</button><button class="btn btn--ghost btn--sm" type="button" data-cancel>Cancel</button><span class="msg" data-msg role="status"></span></div></form>';
    }
    function readForm(f) { var v = function (id) { return $('#' + id, f).value; }; return { name: v('rn'), type: v('rt'), emails: v('re'), phones: v('rp'), socials: v('rs'), cities: v('rc'), website: v('rw'), notes: v('rno') }; }
    function hay(r) { return [r.name, r.notes, r.website].concat(r.emails, r.phones, r.socials, r.cities || [], (r.pups || []).map(function (p) { return p.name; }), (r.people || []).map(function (p) { return p.name + ' ' + p.email + ' ' + p.phone; })).join(' ').toLowerCase(); }
    function card(r) {
      var pups = (r.pups || []).map(function (p) {
        var L = p.slug && live[p.slug], st = L ? L.status : (p.status === 'pending' ? 'waiting for review' : p.status === 'rejected' ? 'not published' : '');
        var url = (L && L.url) || p.url;
        return (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(p.name) + ' ↗</a>' : esc(p.name)) + (st ? ' <span class="pill' + (st === 'adopted' ? ' ok' : '') + '">' + esc(st === 'available' ? 'Available' : st === 'adopted' ? 'Adopted' : st) + '</span>' : '');
      });
      var people = (r.people || []).map(function (p) { return '<b>' + esc(p.name || '') + '</b>' + (p.email ? ' · <a href="mailto:' + esc(p.email) + '">' + esc(p.email) + '</a>' : '') + (p.phone ? ' · ' + telLinks(p.phone) : '') + (p.social ? ' · ' + socialLink(p.social) : ''); });
      var rows = [
        ['Email', r.emails.map(function (e) { return '<a href="mailto:' + esc(e) + '">' + esc(e) + '</a>'; }).join('<br>') || '<span class="hint">Not on file yet</span>'],
        ['Phone', r.phones.map(telLinks).join('<br>') || '<span class="hint">Not on file yet</span>'],
        ['Social', r.socials.map(socialLink).join('<br>')],
        ['Website', r.website && socialLink(r.website)],
        ['City', esc((r.cities || []).join(', '))],
        ['Pups', pups.join('<br>')],
        ['Listed by', people.join('<br>')],
      ].filter(function (x) { return x[1]; });
      return '<section class="card msg-card" data-id="' + esc(r.id) + '">' +
        '<div class="msg-top"><div><b>' + esc(r.name) + '</b> <span class="pill">' + esc(RTYPE[r.type] || 'Rescue') + '</span><div class="hint">In the list since ' + esc(day(r.firstSeen)) + (r.addedBy === 'admin' ? ' · added by hand' : '') + '</div></div>' +
        (r.emails.length ? '<a class="btn btn--blue btn--sm" href="mailto:' + esc(r.emails.join(',')) + '?subject=' + encodeURIComponent('Bentley\'s Playhouse') + '">✉️ Email</a>' : '') + '</div>' +
        '<dl class="msg-dl">' + rows.map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + x[1] + '</dd>'; }).join('') + '</dl>' +
        (r.notes ? '<p class="msg-body">' + esc(r.notes) + '</p>' : '') +
        '<div data-edit></div><div class="row__act" style="justify-content:flex-start;margin-top:10px"><button class="btn btn--ghost btn--sm" data-ed>✏️ Edit</button><button class="btn btn--ghost btn--sm" data-cp>📋 Copy contact info</button><button class="btn btn--danger btn--sm" data-dl>Remove</button></div></section>';
    }
    function wire(f, r, done) {
      $('[data-cancel]', f).onclick = done;
      f.onsubmit = function (e) {
        e.preventDefault();
        var b = $('button[type=submit]', f), m = $('[data-msg]', f); b.disabled = true; m.className = 'msg'; m.textContent = 'Saving…';
        api(r ? '/api/rescues/' + r.id : '/api/rescues', { method: r ? 'PUT' : 'POST', json: readForm(f) }).then(function (j) {
          if (r) list = list.map(function (x) { return x.id === r.id ? j.rescue : x; }); else list.push(j.rescue);
          list.sort(function (a, b2) { return a.name.localeCompare(b2.name, 'en', { sensitivity: 'base' }); });
          toast('Saved.'); done(); draw();
        }, function (er) { b.disabled = false; m.className = 'msg err'; m.textContent = er.message; });
      };
    }
    function draw() {
      var t = q.value.trim().toLowerCase(), rows = list.filter(function (r) { return !t || hay(r).indexOf(t) > -1; });
      if (!list.length) { box.innerHTML = '<p class="empty">No rescues yet. When someone lists a pup that\'s with a rescue or a foster, they show up here.</p>'; return; }
      if (!rows.length) { box.innerHTML = '<p class="empty">No rescue matches “' + esc(q.value) + '”.</p>'; return; }
      box.innerHTML = '<p class="hint" style="margin:0 0 10px">' + rows.length + ' of ' + list.length + (list.length === 1 ? ' rescue' : ' rescues') + '</p>' + rows.map(card).join('');
      $$('.msg-card', box).forEach(function (el) {
        var r = list.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
        $('[data-ed]', el).onclick = function () {
          var slot = $('[data-edit]', el), view = $$('.msg-dl, .msg-body, .row__act', el);
          slot.innerHTML = form(r); view.forEach(function (v) { v.hidden = true; });
          wire($('form', slot), r, function () { slot.innerHTML = ''; view.forEach(function (v) { v.hidden = false; }); }); $('#rn', slot).focus();
        };
        $('[data-cp]', el).onclick = function () {
          var txt = [r.name].concat(r.emails, r.phones, r.socials, r.website ? [r.website] : []).join('\n');
          (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast('Copied ' + r.name + '\'s contact info.'); }, function () { prompt('Copy this:', txt); });
        };
        $('[data-dl]', el).onclick = function () {
          if (!confirm('Remove ' + r.name + ' from Rescue contacts? Their pups stay on the website.')) return;
          api('/api/rescues/' + r.id, { method: 'DELETE' }).then(function () { list = list.filter(function (x) { return x.id !== r.id; }); draw(); }).catch(function (e) { alert(e.message); });
        };
      });
    }
    q.addEventListener('input', draw);
    $('[data-add]').onclick = function () { var slot = $('[data-new]'); slot.innerHTML = '<section class="card"><h2>Add a rescue</h2>' + form() + '</section>'; wire($('form', slot), null, function () { slot.innerHTML = ''; }); $('#rn', slot).focus(); };
    $('[data-csv]').onclick = function () {
      var cell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      var out = [['Name', 'Type', 'Emails', 'Phones', 'Social media', 'Website', 'City', 'Pups', 'Listed by', 'Notes', 'In the list since']].concat(list.map(function (r) {
        return [r.name, RTYPE[r.type] || '', r.emails.join('; '), r.phones.join('; '), r.socials.join('; '), r.website, (r.cities || []).join('; '), (r.pups || []).map(function (p) { return p.name; }).join('; '), (r.people || []).map(function (p) { return [p.name, p.email, p.phone].filter(Boolean).join(' '); }).join('; '), r.notes, day(r.firstSeen)];
      })).map(function (row) { return row.map(cell).join(','); }).join('\r\n');
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + out], { type: 'text/csv' })); a.download = 'rescue-contacts-' + today() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    };
    function collect(btn) {
      if (btn) { btn.disabled = true; btn.textContent = 'Collecting…'; }
      return api('/api/rescues/import', { method: 'POST' }).then(function (j) { if (btn) toast(j.added ? 'Added ' + j.added + ' new ' + (j.added === 1 ? 'rescue' : 'rescues') + '.' : 'Everything was already here. Details are up to date.'); return load(); })
        .catch(function (e) { toast(e.message); }).then(function () { if (btn) { btn.disabled = false; btn.textContent = '🔄 Collect again from all pups'; } });
    }
    $('[data-imp]').onclick = function () { collect(this); };
    function load() {
      return Promise.all([api('/api/rescues'), fetch('../pawsome-pooches/pups.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })])
        .then(function (res) { list = res[0].rescues || []; live = res[1] || {}; draw(); return list; });
    }
    load().then(function (l) { if (!l.length) return collect(null); }).catch(function (e) { box.innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }

  // ---------- 🐾 Adoption cases (worker/src/cases.js) ----------
  // Every "I want to adopt" message is a case with steps to follow, depending on where the pup is.
  // Red when nobody replied within 48 hours; flagged when the pup was adopted by someone else.
  var KIND = { shelter: 'Shelter pup', rescue: 'Rescue pup', family: 'Family rehoming' };
  function caseFlags(c, all) {
    var f = [];
    if (c.outcome) return f;
    var replied = c.steps.some(function (s) { return (s.key === 'reply' || s.key === 'screen') && s.done; });
    if (!replied && Date.now() - new Date(c.createdAt).getTime() > 48 * 3600 * 1000) f.push(['bad', '⏰ No reply yet after 48 hours']);
    else if (!replied) f.push(['warn', 'Reply within 48 hours (by ' + new Date(new Date(c.createdAt).getTime() + 48 * 3600 * 1000).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + ')']);
    if (c.pup.status === 'adopted') f.push(['bad', '🏠 ' + c.pup.name + ' is marked adopted on the website. Let ' + (c.person.firstName || 'them') + ' know.']);
    else if (all.some(function (o) { return o !== c && o.pup.slug === c.pup.slug && (o.outcome === 'adopted' || o.outcome === 'fostered'); })) f.push(['bad', '🏠 ' + c.pup.name + ' went home with another adopter. Let ' + (c.person.firstName || 'them') + ' know.']);
    if (c.pup.status === 'pending') f.push(['warn', 'Adoption pending on the website']);
    return f;
  }
  function caseCount(list) { var cc = $('[data-casecount]'); if (cc) cc.textContent = (list || []).filter(function (c) { return caseFlags(c, list).some(function (f) { return f[0] === 'bad'; }); }).length || ''; }
  function cases(openId) {
    main().innerHTML = '<div class="head"><div><h1>🐾 Adoption cases</h1><p>Every “I want to adopt” message is a case. Tick each step as it happens so nothing falls through the cracks. Steps the website does itself tick on their own.</p></div></div>' +
      '<div class="tabs" data-ctabs></div><div class="card"><input id="cq" type="search" placeholder="Find by person, pup, email or phone…" style="width:100%"></div><div data-cases><p class="empty">Loading…</p></div>';
    var list = [], OUT = {}, tab = 'open', box = $('[data-cases]'), q = $('#cq');
    function when(iso) { return iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; }
    function stepRow(c, s, i) {
      var isResult = s.key === 'result';
      return '<li class="cs-step' + (s.done ? ' is-done' : '') + '">' +
        (isResult ? '<span class="cs-dot">' + (s.done ? '✓' : (i + 1)) + '</span><div class="cs-body"><b>Result</b> <select data-out><option value="">Still open</option>' + Object.keys(OUT).map(function (k) { return '<option value="' + k + '"' + (c.outcome === k ? ' selected' : '') + '>' + esc(OUT[k]) + '</option>'; }).join('') + '</select>' + (s.done ? ' <span class="hint">' + esc(when(s.at)) + '</span>' : '') + '</div>'
          : '<label class="cs-dot"><input type="checkbox" data-step="' + s.key + '"' + (s.done ? ' checked' : '') + ' aria-label="' + esc(s.label) + '"><span>' + (s.done ? '✓' : (i + 1)) + '</span></label><div class="cs-body"><b>' + esc(s.label) + '</b>' +
            (s.done ? '<div class="hint">' + esc(when(s.at)) + (s.by === 'system' ? ' · done by the website' : s.by ? ' · ' + esc(s.by) : '') + (s.note ? ' · ' + esc(s.note) : '') + '</div>' : '') + '</div>') +
        '</li>';
    }
    function card(c) {
      var flags = caseFlags(c, list), P = c.pup, R = P.rescue;
      var where = c.kind === 'shelter' ? (P.animalIds.length ? 'Animal ID' + (P.animalIds.length > 1 ? 's' : '') + ': <b>' + P.animalIds.map(esc).join(', ') + '</b>' : 'No animal ID on file') :
        c.kind === 'rescue' && R ? esc(R.name) + (R.email ? ' · <a href="mailto:' + esc(R.email) + '">' + esc(R.email) + '</a>' : '') + (R.phone ? ' · ' + telLinks(R.phone) : '') : '';
      var subj = 'Re: ' + P.name + ' - Bentley\'s Playhouse';
      return '<section class="card msg-card cs-card' + (flags.some(function (f) { return f[0] === 'bad'; }) ? ' is-late' : '') + (c.outcome ? ' is-closed' : '') + '" id="case-' + esc(c.id) + '" data-id="' + esc(c.id) + '">' +
        '<div class="msg-top"><div class="cs-who">' + (P.thumb ? '<img src="' + esc(P.thumb) + '" alt="">' : '') + '<div><b>' + esc(c.person.name) + '</b> wants to ' + esc(c.verb) + ' ' + (P.url ? '<a href="' + esc(P.url) + '" target="_blank" rel="noopener">' + esc(P.name) + ' ↗</a>' : esc(P.name)) +
        '<div class="hint">' + esc(when(c.createdAt)) + ' · <span class="pill">' + esc(KIND[c.kind]) + '</span>' + (P.status === 'adopted' ? '<span class="pill ok">Adopted on site</span>' : P.status === 'gone' ? '<span class="pill">Not on site</span>' : '') + (c.outcome ? '<span class="pill ok">' + esc(OUT[c.outcome]) + '</span>' : '') + '</div></div></div>' +
        '<a class="btn btn--blue btn--sm" href="' + esc('mailto:' + encodeURIComponent(c.person.email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent('Hi ' + (c.person.firstName || '') + ',\n\n')) + '">✉️ Reply</a></div>' +
        flags.map(function (f) { return '<p class="msg-confirm is-' + (f[0] === 'bad' ? 'bad' : 'warn') + '">' + esc(f[1]) + '</p>'; }).join(' ') +
        '<dl class="msg-dl"><dt>Email</dt><dd><a href="mailto:' + esc(c.person.email) + '">' + esc(c.person.email) + '</a></dd><dt>Phone</dt><dd>' + telLinks(c.person.phone || '') + '</dd><dt>City</dt><dd>' + esc(c.person.city || '') + '</dd>' + (where ? '<dt>' + (c.kind === 'shelter' ? 'Shelter' : 'Rescue') + '</dt><dd>' + where + '</dd>' : '') + '</dl>' +
        (c.message ? '<details class="cs-msg"><summary>Their message</summary><p class="msg-body">' + esc(c.message) + '</p></details>' : '') +
        '<ol class="cs-steps">' + c.steps.map(function (s, i) { return stepRow(c, s, i); }).join('') + '</ol>' +
        '<div class="f"><label for="cn-' + esc(c.id) + '">Notes (only admins see these)</label><textarea id="cn-' + esc(c.id) + '" rows="2" data-notes placeholder="Calls, what the shelter said, next steps…">' + esc(c.notes) + '</textarea></div>' +
        '<div class="row__act" style="justify-content:flex-start"><button class="btn btn--ghost btn--sm" data-savenotes hidden>💾 Save notes</button><span class="msg" data-msg role="status"></span></div></section>';
    }
    function hay(c) { return [c.person.name, c.person.email, c.person.phone, c.person.city, c.pup.name, c.notes].join(' ').toLowerCase(); }
    function inTab(c) { var bad = caseFlags(c, list).some(function (f) { return f[0] === 'bad'; }); return tab === 'all' || (tab === 'open' && !c.outcome) || (tab === 'attention' && bad) || (tab === 'closed' && !!c.outcome); }
    function tabs() {
      var n = function (t) { var keep = tab; tab = t; var k = list.filter(inTab).length; tab = keep; return k; };
      $('[data-ctabs]').innerHTML = [['attention', '⚠️ Needs attention'], ['open', 'Open'], ['closed', 'Closed'], ['all', 'All']].map(function (t) { return '<button class="tab" aria-pressed="' + (tab === t[0]) + '" data-t="' + t[0] + '">' + t[1] + ' <span class="count">' + n(t[0]) + '</span></button>'; }).join('');
      $$('[data-t]').forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-t'); draw(); }; });
    }
    function save(c, body, el) {
      var m = $('[data-msg]', el); m.className = 'msg'; m.textContent = 'Saving…';
      return api('/api/cases/' + c.id, { method: 'PUT', json: body }).then(function (j) {
        list = list.map(function (x) { return x.id === c.id ? j.case : x; }); caseCount(list); draw(); toast('Saved.');
      }, function (e) { m.className = 'msg err'; m.textContent = e.message; });
    }
    function draw() {
      tabs(); caseCount(list);
      var t = q.value.trim().toLowerCase(), rows = list.filter(function (c) { return inTab(c) && (!t || hay(c).indexOf(t) > -1); });
      if (!list.length) { box.innerHTML = '<p class="empty">No adoption cases yet. When someone taps “I want to adopt” on a pup, it shows up here.</p>'; return; }
      box.innerHTML = rows.length ? rows.map(card).join('') : '<p class="empty">Nothing here right now. 🎉</p>';
      $$('.cs-card', box).forEach(function (el) {
        var c = list.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
        $$('[data-step]', el).forEach(function (cb) {
          cb.onchange = function () {
            var body = { step: cb.getAttribute('data-step'), done: cb.checked, by: (S.me && (S.me.name || '').split(' ')[0]) || '' };
            if (cb.checked && /contact|confirm|rcontact|screen|intro/.test(body.step)) { var n = prompt('Add a short note? (optional)', ''); if (n === null) { cb.checked = false; return; } body.note = n; }
            save(c, body, el);
          };
        });
        var out = $('[data-out]', el); if (out) out.onchange = function () { save(c, { outcome: out.value }, el); };
        var ta = $('[data-notes]', el), sb = $('[data-savenotes]', el);
        ta.oninput = function () { sb.hidden = false; };
        sb.onclick = function () { save(c, { notes: ta.value }, el); };
      });
      if (openId) { var target = document.getElementById('case-' + openId); if (target) { target.scrollIntoView({ block: 'start' }); target.classList.add('is-focus'); } openId = null; }
    }
    q.addEventListener('input', draw);
    api('/api/cases').then(function (j) {
      list = j.cases || []; OUT = j.outcomes || {};
      if (openId) { var c = list.filter(function (x) { return x.id === openId; })[0]; if (c) tab = c.outcome ? 'closed' : 'open'; }
      else if (list.some(function (c) { return caseFlags(c, list).some(function (f) { return f[0] === 'bad'; }); })) tab = 'attention';
      draw();
    }).catch(function (e) { box.innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }

  // ---------- event requests + event partners (worker/src/events.js) ----------
  function evCount(list) { var c = $('[data-evcount]'); if (c) c.textContent = (list || []).filter(function (r) { return r.status === 'pending'; }).length || ''; }
  function loadEvReqs() { return api('/api/eventreqs').then(function (j) { S.evreqs = j.requests || []; evCount(S.evreqs); return S.evreqs; }); }
  function eventReqs() {
    main().innerHTML = '<div class="head"><div><h1>📨 Event requests</h1><p>Events sent by your event partners from the <a href="../events/add/" target="_blank" rel="noopener">Add an event</a> page. Nothing goes on the Community Calendar until you approve it.</p></div></div><div class="tabs" data-etabs></div><div data-ebox><p class="empty">Loading…</p></div>';
    var tab = 'pending', partners = null;
    function tabs() {
      var R = S.evreqs || [], n = function (st) { return R.filter(function (r) { return r.status === st; }).length; };
      var T = [['pending', 'To review', n('pending')], ['approved', 'Approved', n('approved')], ['rejected', 'Rejected', n('rejected')], ['partners', 'Event partners & codes', partners ? partners.length : '…']];
      $('[data-etabs]').innerHTML = T.map(function (t) { return '<button class="tab" aria-pressed="' + (t[0] === tab) + '" data-t="' + t[0] + '">' + t[1] + ' <span>' + t[2] + '</span></button>'; }).join('');
      $$('[data-t]').forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-t'); draw(); }; });
    }
    function draw() { tabs(); if (tab === 'partners') drawPartners(); else drawReqs(); }
    function drawReqs() {
      var box = $('[data-ebox]'), list = (S.evreqs || []).filter(function (r) { return r.status === tab; });
      if (!list.length) { box.innerHTML = '<p class="empty">' + (tab === 'pending' ? 'Nothing to review. When an event partner sends an event, it shows up here.' : 'Nothing here yet.') + '</p>'; return; }
      box.innerHTML = list.map(function (r) {
        var e = r.event, rows = [['Kind', EVC[e.category]], ['Date', e.date + (e.endDate ? ' to ' + e.endDate : '')], ['Time', e.time], ['Cost', e.price], ['Place', [e.venue, e.address, e.city].filter(Boolean).join(', ')], ['Hosted by', e.organizer], ['Link', e.link ? '<a href="' + esc(e.link) + '" target="_blank" rel="noopener">' + esc(e.link.replace(/^https?:\/\/(www\.)?/, '')) + ' ↗</a>' : '']].filter(function (x) { return x[1]; });
        return '<section class="card msg-card' + (r.status === 'pending' ? ' is-new' : '') + '" data-id="' + esc(r.id) + '"><div class="msg-top"><div><b>' + esc(e.title) + '</b><div class="hint">From ' + esc(r.partner.name + (r.partner.org ? ' (' + r.partner.org + ')' : '')) + ' · ' + esc(new Date(r.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</div></div></div>' +
          '<dl class="msg-dl">' + rows.map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + (x[0] === 'Link' ? x[1] : esc(x[1])) + '</dd>'; }).join('') + '</dl>' +
          '<p class="msg-body">' + esc(e.description) + '</p>' +
          '<div class="row__act" style="justify-content:flex-start;margin-top:10px">' +
          (r.status === 'pending' ? '<button class="btn btn--go btn--sm" data-ok>✓ Approve</button><button class="btn btn--ghost btn--sm" data-no>Reject</button>' : '') +
          (r.status === 'approved' && r.slug ? '<a class="btn btn--ghost btn--sm" href="#c/events/' + esc(r.slug) + '">✏️ Edit on the calendar</a>' : '') +
          '<button class="btn btn--danger btn--sm" data-dl>Delete</button></div></section>';
      }).join('');
      $$('.msg-card', box).forEach(function (card) {
        var id = card.getAttribute('data-id'), r = S.evreqs.filter(function (x) { return x.id === id; })[0];
        var ok = $('[data-ok]', card), no = $('[data-no]', card);
        if (ok) ok.onclick = function () { ok.disabled = true; ok.textContent = 'Publishing…'; api('/api/eventreqs/' + id + '/approve', { method: 'POST', json: {} }).then(function (j) { r.status = 'approved'; r.slug = j.slug; watchLive(); toast('Approved. It shows on the calendar in about 2 minutes.'); evCount(S.evreqs); draw(); }, function (e) { ok.disabled = false; ok.textContent = '✓ Approve'; alert(e.message); }); };
        if (no) no.onclick = function () { if (!confirm('Reject "' + r.event.title + '"? It won\'t go on the calendar.')) return; api('/api/eventreqs/' + id + '/reject', { method: 'POST', json: {} }).then(function () { r.status = 'rejected'; evCount(S.evreqs); draw(); }, function (e) { alert(e.message); }); };
        $('[data-dl]', card).onclick = function () { if (!confirm('Delete this request? (Approved events stay on the calendar.)')) return; api('/api/eventreqs/' + id, { method: 'DELETE' }).then(function () { S.evreqs = S.evreqs.filter(function (x) { return x.id !== id; }); evCount(S.evreqs); draw(); }, function (e) { alert(e.message); }); };
      });
    }
    function pform(p) {
      p = p || {};
      return '<form class="r-form" novalidate><div class="grid">' +
        '<div class="f"><label for="pn">Name <span class="req">*</span></label><input type="text" id="pn" value="' + esc(p.name || '') + '" placeholder="e.g. FOMA"></div>' +
        '<div class="f"><label for="pc">Access code</label><input type="text" id="pc" value="' + esc(p.code || '') + '" placeholder="Leave empty to make one up" style="text-transform:uppercase"><p class="hint">6 to 20 letters or numbers, e.g. FOMAPETS.</p></div>' +
        '<div class="f"><label for="po">Organization</label><input type="text" id="po" value="' + esc(p.org || '') + '"></div>' +
        '<div class="f"><label for="pe">Email</label><input type="email" id="pe" value="' + esc(p.email || '') + '"></div>' +
        '<div class="f"><label for="pp">Phone</label><input type="text" id="pp" value="' + esc(p.phone || '') + '"></div>' +
        '</div><div class="row__act" style="justify-content:flex-start;margin-top:12px"><button class="btn btn--go btn--sm" type="submit">💾 Save</button><button class="btn btn--ghost btn--sm" type="button" data-cancel>Cancel</button><span class="msg" data-msg role="status"></span></div></form>';
    }
    function pwire(f, p, done) {
      $('[data-cancel]', f).onclick = done;
      f.onsubmit = function (ev) {
        ev.preventDefault();
        var m = $('[data-msg]', f), body = { name: $('#pn', f).value, code: $('#pc', f).value, org: $('#po', f).value, email: $('#pe', f).value, phone: $('#pp', f).value };
        m.className = 'msg'; m.textContent = 'Saving…';
        api(p ? '/api/partners/' + p.id : '/api/partners', { method: p ? 'PUT' : 'POST', json: body }).then(function (j) {
          if (p) partners = partners.map(function (x) { return x.id === p.id ? j.partner : x; }); else partners.push(j.partner);
          toast(p ? 'Saved.' : 'Added. Their code is ' + j.partner.code + '.'); done(); draw();
        }, function (e) { m.className = 'msg err'; m.textContent = e.message; });
      };
    }
    function drawPartners() {
      var box = $('[data-ebox]');
      if (!partners) { box.innerHTML = '<p class="empty">Loading…</p>'; return; }
      var link = location.origin + '/events/add/';
      box.innerHTML = '<div class="card"><p style="margin:0 0 6px"><b>How it works:</b> send a partner the link <a href="../events/add/" target="_blank" rel="noopener">' + esc(link) + '</a> and their code. Their events come to “To review.” Turn a code off anytime.</p><div class="row__act" style="justify-content:flex-start"><button class="btn btn--go btn--sm" data-padd>＋ Add an event partner</button></div><div data-pnew></div></div>' +
        (partners.length ? partners.map(function (p) {
          return '<section class="card msg-card" data-pid="' + esc(p.id) + '"><div class="msg-top"><div><b>' + esc(p.name) + '</b> ' + (p.active === false ? '<span class="pill">Code turned off</span>' : '') + (p.org ? '<div class="hint">' + esc(p.org) + '</div>' : '') + '</div></div>' +
            '<dl class="msg-dl"><dt>Access code</dt><dd><code style="font-size:16px;font-weight:800;letter-spacing:.05em">' + esc(p.code) + '</code></dd>' + (p.email ? '<dt>Email</dt><dd><a href="mailto:' + esc(p.email) + '">' + esc(p.email) + '</a></dd>' : '') + (p.phone ? '<dt>Phone</dt><dd>' + esc(p.phone) + '</dd>' : '') + '<dt>Events sent</dt><dd>' + (S.evreqs || []).filter(function (r) { return r.partner.id === p.id; }).length + '</dd></dl>' +
            '<div data-pedit></div><div class="row__act" style="justify-content:flex-start;margin-top:10px"><button class="btn btn--ghost btn--sm" data-pcopy>📋 Copy link + code</button><button class="btn btn--ghost btn--sm" data-ped>✏️ Edit</button><button class="btn btn--ghost btn--sm" data-ptog>' + (p.active === false ? 'Turn code on' : 'Turn code off') + '</button><button class="btn btn--danger btn--sm" data-pdel>Remove</button></div></section>';
        }).join('') : '<p class="empty">No event partners yet.</p>');
      $('[data-padd]', box).onclick = function () { var slot = $('[data-pnew]', box); slot.innerHTML = pform(); pwire($('form', slot), null, function () { slot.innerHTML = ''; }); $('#pn', slot).focus(); };
      $$('[data-pid]', box).forEach(function (card) {
        var p = partners.filter(function (x) { return x.id === card.getAttribute('data-pid'); })[0];
        $('[data-pcopy]', card).onclick = function () { var txt = 'Add events to the Bentley\'s Playhouse Community Calendar here: ' + link + '\nYour access code: ' + p.code; (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast('Copied. Paste it in a message to ' + p.name + '.'); }, function () { prompt('Copy this:', txt); }); };
        $('[data-ped]', card).onclick = function () { var slot = $('[data-pedit]', card); slot.innerHTML = pform(p); pwire($('form', slot), p, function () { slot.innerHTML = ''; }); };
        $('[data-ptog]', card).onclick = function () { api('/api/partners/' + p.id, { method: 'PUT', json: { active: p.active === false } }).then(function (j) { partners = partners.map(function (x) { return x.id === p.id ? j.partner : x; }); draw(); }, function (e) { alert(e.message); }); };
        $('[data-pdel]', card).onclick = function () { if (!confirm('Remove ' + p.name + '? Their code stops working. Events already on the calendar stay.')) return; api('/api/partners/' + p.id, { method: 'DELETE' }).then(function () { partners = partners.filter(function (x) { return x.id !== p.id; }); draw(); }, function (e) { alert(e.message); }); };
      });
    }
    Promise.all([loadEvReqs(), api('/api/partners').then(function (j) { partners = j.partners || []; })]).then(draw).catch(function (e) { $('[data-ebox]').innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }

  // ---------- homepage photo ----------
  function heroShrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, 2400 / img.naturalWidth), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('We couldn\'t read that file. Please use a JPG or PNG photo.')); };
      img.src = url;
    });
  }
  function homePhoto() {
    main().innerHTML = '<div class="head"><div><h1>🖼️ Homepage photo</h1><p>The big photo at the top of the home page. Use a wide (landscape) photo you\'re allowed to use, with the dogs near the middle.</p></div></div><div data-hp><p class="empty">Loading…</p></div>';
    api('/api/settings').then(function (st) {
      var h = st.hero || {}, picked = null;
      var cur = h.image ? '../assets/img/' + encodeURIComponent(h.image) : '';
      $('[data-hp]').innerHTML = '<form data-hform novalidate><section class="card">' +
        '<div class="hp-prev" data-prev>' + (cur ? '<img src="' + cur + '" alt="">' : '<span>Right now the home page shows the Bentley doorway illustration.</span>') + '</div>' +
        '<p class="hint">On phones the photo is shown a bit taller, so the left and right edges get trimmed.</p>' +
        '<div class="actions" style="margin:12px 0 6px"><label class="btn btn--blue"><input type="file" accept="image/*" data-file hidden>📷 Choose a photo</label>' + (h.image ? '<button class="btn btn--ghost" type="button" data-rm>Use the illustration instead</button>' : '') + '</div>' +
        '<div class="f"><label for="halt">Describe the photo (for screen readers and Google)</label><input type="text" id="halt" maxlength="200" value="' + esc(h.imageAlt || '') + '" placeholder="e.g. Four happy dogs sitting together in a sunny garden"></div>' +
        '</section><div class="actions"><button class="btn btn--go" type="submit">💾 Save</button><span class="msg" data-msg role="status"></span></div></form>';
      var f = $('[data-hform]'), msg = $('[data-msg]', f), btn = $('button[type=submit]', f);
      function busy(t) { btn.disabled = true; msg.className = 'msg'; msg.textContent = t; }
      function done(t) { dirty = false; msg.className = 'msg ok'; msg.textContent = t; btn.disabled = false; }
      function oops(er) { msg.className = 'msg err'; msg.textContent = er.message; btn.disabled = false; }
      f.addEventListener('input', function () { dirty = true; });
      $('[data-file]', f).onchange = function () {
        var file = this.files && this.files[0]; if (!file) return;
        busy('Getting the photo ready…');
        heroShrink(file).then(function (d) { picked = d; $('[data-prev]').innerHTML = '<img src="' + d + '" alt="">'; dirty = true; msg.className = 'msg'; msg.textContent = 'Looks good? Add a short description and press Save.'; btn.disabled = false; }).catch(oops);
      };
      var rm = $('[data-rm]', f);
      if (rm) rm.onclick = function () {
        if (!confirm('Go back to the doorway illustration?')) return;
        busy('Saving…');
        api('/api/settings', { method: 'PUT', json: { hero: { remove: true } } }).then(function () { done('Done. The illustration is back in about 2 minutes.'); setTimeout(homePhoto, 1500); }).catch(oops);
      };
      f.onsubmit = function (e) {
        e.preventDefault();
        var alt = $('#halt').value.trim();
        if ((picked || h.image) && !alt) { msg.className = 'msg err'; msg.textContent = 'Please add a short description of the photo.'; return; }
        if (!picked && alt === (h.imageAlt || '')) { msg.className = 'msg'; msg.textContent = 'Choose a photo first.'; return; }
        busy('Saving…');
        api('/api/settings', { method: 'PUT', json: { hero: picked ? { base64: picked, alt: alt } : { alt: alt } } })
          .then(function () { picked = null; done('Saved! The home page updates in about 2 minutes.'); }).catch(oops);
      };
    }).catch(function (e) { $('[data-hp]').innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }

  function donations() {
    main().innerHTML = '<div class="head"><div><h1>💛 Donations</h1><p>Your payment handles, the amounts people can pick and whether the Donate button shows on the site.</p></div></div><div data-don><p class="empty">Loading…</p></div>';
    api('/api/settings').then(function (st) {
      var d = st.donate || {}; var methods = d.methods || []; var tiers = d.tiers || [];
      var PH = { paypal: 'your paypal.me name', venmo: 'your Venmo @username', zelle: 'email or phone for Zelle', cashapp: 'your Cash App $tag' };
      $('[data-don]').innerHTML = '<form data-dform novalidate>' +
        '<section class="card"><h2>Donate button</h2><label class="switch"><input type="checkbox" data-show' + (d.showButton ? ' checked' : '') + '> Show the Donate button on the website</label><p class="hint">When no payment option is turned on below, the pop-up says "Online giving opens soon".</p></section>' +
        '<section class="card"><h2>Payment options</h2><p class="hint">Type the handle and turn it on. The first one turned on with ⭐ becomes the big orange button.</p>' +
        methods.map(function (m, i) { return '<div class="method"><b>' + esc(m.name) + '</b><input type="text" data-h="' + i + '" value="' + esc(m.handle || '') + '" placeholder="' + esc(PH[m.type] || 'handle') + '" aria-label="' + esc(m.name) + ' handle"><label class="switch"><input type="checkbox" data-v="' + i + '"' + (m.verified ? ' checked' : '') + '> On</label><label class="switch" title="Main button"><input type="radio" name="primary" data-p="' + i + '"' + (m.primary ? ' checked' : '') + '> ⭐</label></div>'; }).join('') + '</section>' +
        '<section class="card"><h2>Amounts</h2><p class="hint">What each amount pays for. Leave the amount empty for "Any". The selected one is picked by default.</p>' +
        tiers.map(function (t, i) { return '<div class="tier-row" style="margin-bottom:8px"><input type="text" data-ta="' + i + '" value="' + esc(t.amount) + '" placeholder="Any" aria-label="Amount"><input type="text" data-te="' + i + '" value="' + esc(t.emoji) + '" aria-label="Emoji"><input type="text" data-tl="' + i + '" value="' + esc(t.label) + '" aria-label="What it pays for"><label class="switch"><input type="radio" name="deftier" data-td="' + i + '"' + (t.default ? ' checked' : '') + '> Default</label></div>'; }).join('') + '</section>' +
        '<section class="card"><h2>Adoption emails</h2><div class="f"><label for="pe">"Email us about [pup]" goes to</label><input type="email" id="pe" value="' + esc((st.pawsome && st.pawsome.email) || '') + '"></div></section>' +
        '<div class="actions"><button class="btn btn--go" type="submit">💾 Save</button><span class="msg" data-msg role="status"></span></div></form>';
      var f = $('[data-dform]'), msg = $('[data-msg]', f);
      f.addEventListener('input', function () { dirty = true; });
      f.onsubmit = function (e) {
        e.preventDefault();
        methods.forEach(function (m, i) { m.handle = $('[data-h="' + i + '"]').value.trim(); m.verified = $('[data-v="' + i + '"]').checked && !!m.handle; m.primary = $('[data-p="' + i + '"]').checked; });
        if (methods.some(function (m) { return $('[data-v="' + methods.indexOf(m) + '"]').checked && !m.handle; })) { msg.className = 'msg err'; msg.textContent = 'Add a handle for each option you turned on.'; return; }
        tiers.forEach(function (t, i) { t.amount = $('[data-ta="' + i + '"]').value; t.emoji = $('[data-te="' + i + '"]').value; t.label = $('[data-tl="' + i + '"]').value; t.default = $('[data-td="' + i + '"]').checked; });
        $('button[type=submit]', f).disabled = true; msg.className = 'msg'; msg.textContent = 'Saving…';
        api('/api/settings', { method: 'PUT', json: { donate: { methods: methods, tiers: tiers, showButton: $('[data-show]').checked }, pawsome: { email: $('#pe').value } } })
          .then(function () { dirty = false; msg.className = 'msg ok'; msg.textContent = 'Saved! The website updates in about 2 minutes.'; $('button[type=submit]', f).disabled = false; })
          .catch(function (er) { msg.className = 'msg err'; msg.textContent = er.message; $('button[type=submit]', f).disabled = false; });
      };
    }).catch(function (e) { $('[data-don]').innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }

  // ---------- profile & security ----------
  function profile() {
    main().innerHTML = '<p class="empty">Loading…</p>';
    loadMe().then(function (me) {
      var photo = me.photo || '';
      main().innerHTML = '<div class="head"><div><h1>⚙️ Profile &amp; security</h1><p>Your login, your details and two-step sign-in.</p></div></div>' +
        '<section class="card"><h2>Profile</h2><form data-prof novalidate><div class="grid">' +
        '<div class="f wide"><span class="lbl">Photo</span><div class="me-photo"><span class="avatar avatar--lg" data-ph></span><label class="btn btn--ghost btn--sm"><input type="file" accept="image/*" hidden data-phin>Choose photo</label><button type="button" class="btn btn--ghost btn--sm" data-phrm>Remove</button></div></div>' +
        '<div class="f"><label for="p-name">Your name</label><input type="text" id="p-name" value="' + esc(me.name) + '" autocomplete="name"></div>' +
        '<div class="f"><label for="p-user">Username <span class="req">*</span></label><input type="text" id="p-user" value="' + esc(me.username) + '" autocomplete="username" autocapitalize="off" spellcheck="false"><p class="hint">You\'ll sign in with this. Letters, numbers, dots or dashes.</p></div>' +
        '<div class="f"><label for="p-mail">Email</label><input type="email" id="p-mail" value="' + esc(me.email) + '" autocomplete="email"></div>' +
        '</div><div class="actions" style="position:static"><button class="btn btn--go" type="submit">💾 Save profile</button><span class="msg" data-m0 role="status"></span></div></form></section>' +
        '<section class="card"><h2>Two-step sign-in</h2><div data-2fa></div></section>' +
        '<section class="card"><h2>Change password</h2><form data-pw class="grid" novalidate><div class="f"><label for="cur">Current password</label><input type="password" id="cur" autocomplete="current-password"></div><div class="f"><label for="np">New password</label><input type="password" id="np" autocomplete="new-password"><p class="hint">At least 10 characters.</p></div><div class="wide"><button class="btn btn--blue" type="submit">Change password</button> <span class="msg" data-m1 role="status"></span></div></form></section>' +
        '<section class="card"><h2>Website connection</h2><p class="hint" data-ghs>Checking…</p>' +
          '<form data-gha class="grid" novalidate><div class="f"><label for="gaid">GitHub App ID</label><input type="text" id="gaid" inputmode="numeric" autocomplete="off"><p class="hint">The number next to "App ID" on your GitHub App\'s page.</p></div><div class="f"><label for="gakey">Key file (.pem)</label><input type="file" id="gakey" accept=".pem,application/x-pem-file,application/x-x509-ca-cert,text/plain"><p class="hint">The file GitHub downloaded when you clicked "Generate a private key". It stays private and never expires.</p></div><div class="wide"><button class="btn btn--blue" type="submit">Connect with key file</button> <span class="msg" data-mga role="status"></span></div></form>' +
          '<details style="margin-top:12px"><summary class="hint">Or use a GitHub token instead</summary><form data-gh class="grid" novalidate><div class="f wide"><label for="gt">New GitHub token</label><input type="password" id="gt" autocomplete="off"></div><div class="wide"><button class="btn btn--ghost" type="submit">Reconnect</button> <span class="msg" data-m2 role="status"></span></div></form></details></section>' +
        '<section class="card"><h2>Sign out</h2><p class="hint">Signs this browser out of the admin.</p><button class="btn btn--danger" data-out>Sign out</button></section>';
      function drawPhoto() { $('[data-ph]').innerHTML = photo ? '<img alt="" src="' + esc(photo) + '">' : esc(((me.name || me.username || '?')[0] || '?').toUpperCase()); $('[data-phrm]').hidden = !photo; }
      drawPhoto();
      $('[data-phin]').onchange = function () {
        var f = this.files[0]; if (!f) return;
        var url = URL.createObjectURL(f), img = new Image();
        img.onload = function () { var c = document.createElement('canvas'), z = 240, k = Math.max(z / img.naturalWidth, z / img.naturalHeight); c.width = c.height = z; var w = img.naturalWidth * k, h = img.naturalHeight * k; c.getContext('2d').drawImage(img, (z - w) / 2, (z - h) / 2, w, h); photo = c.toDataURL('image/jpeg', 0.85); URL.revokeObjectURL(url); drawPhoto(); };
        img.onerror = function () { toast('Please choose a JPG or PNG photo.'); }; img.src = url;
      };
      $('[data-phrm]').onclick = function () { photo = ''; drawPhoto(); };
      $('[data-prof]').onsubmit = function (e) {
        e.preventDefault(); var m = $('[data-m0]'); m.className = 'msg'; m.textContent = 'Saving…';
        api('/auth/profile', { method: 'POST', json: { username: $('#p-user').value, name: $('#p-name').value, email: $('#p-mail').value, photo: photo } })
          .then(function () { m.className = 'msg ok'; m.textContent = 'Saved.'; loadMe(); }).catch(function (er) { m.className = 'msg err'; m.textContent = er.message; });
      };
      twoFactor(me);
      $('[data-pw]').onsubmit = function (e) { e.preventDefault(); var m = $('[data-m1]'); m.className = 'msg'; m.textContent = 'Saving…'; api('/auth/password', { method: 'POST', json: { current: $('#cur').value, password: $('#np').value } }).then(function () { m.className = 'msg ok'; m.textContent = 'Password changed.'; $('#cur').value = $('#np').value = ''; }).catch(function (er) { m.className = 'msg err'; m.textContent = er.message; }); };
      api('/auth/github-status').then(function (st) { var el = $('[data-ghs]'); if (!el) return; el.textContent = st.mode === 'app' ? 'Connected with the GitHub App (key file). Nothing to renew.' : 'Connected with a GitHub token, which expires. Connect the GitHub App key file below so it never runs out.'; if (st.appId) $('#gaid').value = st.appId; }).catch(function () { var el = $('[data-ghs]'); if (el) el.textContent = ''; });
      $('[data-gha]').onsubmit = function (e) {
        e.preventDefault(); var m = $('[data-mga]'), file = $('#gakey').files[0]; m.className = 'msg';
        if (!$('#gaid').value.trim() || !file) { m.className = 'msg err'; m.textContent = 'Add the App ID and choose the key file.'; return; }
        m.textContent = 'Checking…';
        file.text().then(function (pem) { return api('/auth/github-app', { method: 'POST', json: { appId: $('#gaid').value.trim(), privateKey: pem } }); })
          .then(function () { m.className = 'msg ok'; m.textContent = 'Connected. The admin can now save to the website without any renewals. You can delete the key file from your Downloads.'; $('#gakey').value = ''; $('[data-ghs]').textContent = 'Connected with the GitHub App (key file). Nothing to renew.'; })
          .catch(function (er) { m.className = 'msg err'; m.textContent = er.message; });
      };
      $('[data-gh]').onsubmit = function (e) { e.preventDefault(); var m = $('[data-m2]'); m.className = 'msg'; m.textContent = 'Checking…'; api('/auth/github', { method: 'POST', json: { githubToken: $('#gt').value } }).then(function () { m.className = 'msg ok'; m.textContent = 'Connected.'; $('#gt').value = ''; }).catch(function (er) { m.className = 'msg err'; m.textContent = er.message; }); };
      $('[data-out]').onclick = function () { api('/auth/logout', { method: 'POST', json: {} }).catch(function () {}).then(function () { S.session = null; store(SKEY, null); gate(); }); };
    }).catch(function (e) { main().innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }
  function showCodes(box, codes, intro) {
    box.innerHTML = '<p class="msg ok">' + intro + '</p><p>Save these backup codes somewhere safe (like your password manager or a note). Each one works <b>once</b> if you ever lose your phone.</p>' +
      '<ul class="codes">' + codes.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' +
      '<div class="btn-line"><button type="button" class="btn btn--ghost btn--sm" data-copy>Copy codes</button><button type="button" class="btn btn--ghost btn--sm" data-dl>Download as a file</button><button type="button" class="btn btn--go btn--sm" data-done>I saved them</button></div>';
    var text = "Bentley's Playhouse admin backup codes\n" + codes.join('\n') + '\n';
    $('[data-copy]', box).onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied.'); }, function () { toast('Copy didn\'t work. Please write them down.'); }); };
    $('[data-dl]', box).onclick = function () { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = 'bentleys-playhouse-backup-codes.txt'; a.click(); };
    $('[data-done]', box).onclick = function () { loadMe().then(twoFactor); };
  }
  function twoFactor(me) {
    var box = $('[data-2fa]'); if (!box) return;
    if (me.twoFactor) {
      box.innerHTML = '<p><span class="pill ok">On</span> When you sign in, you\'ll also type a 6-digit code from your authenticator app.</p><p class="hint">Backup codes left: <b>' + me.recoveryLeft + '</b></p>' +
        '<div class="grid"><div class="f"><label for="p2">Your password (to make changes)</label><input type="password" id="p2" autocomplete="current-password"></div></div>' +
        '<div class="btn-line"><button type="button" class="btn btn--ghost btn--sm" data-newcodes>Make new backup codes</button><button type="button" class="btn btn--danger btn--sm" data-off>Turn off two-step sign-in</button><span class="msg" data-m3 role="status"></span></div>';
      $('[data-newcodes]', box).onclick = function () { api('/auth/recovery', { method: 'POST', json: { password: $('#p2').value } }).then(function (j) { showCodes(box, j.recoveryCodes, 'New backup codes made. The old ones no longer work.'); }).catch(function (er) { var m = $('[data-m3]'); m.className = 'msg err'; m.textContent = er.message; }); };
      $('[data-off]', box).onclick = function () { if (!confirm('Turn off two-step sign-in? Your account will be less protected.')) return; api('/auth/2fa-disable', { method: 'POST', json: { password: $('#p2').value } }).then(function () { toast('Two-step sign-in is off.'); loadMe().then(twoFactor); }).catch(function (er) { var m = $('[data-m3]'); m.className = 'msg err'; m.textContent = er.message; }); };
      return;
    }
    box.innerHTML = '<p><span class="pill warn">Off</span> Add a second step to signing in: after your password, you type a 6-digit code from an app on your phone. Even if someone learns your password, they can\'t get in.</p>' +
      '<button type="button" class="btn btn--go" data-start>Turn on two-step sign-in</button>';
    $('[data-start]', box).onclick = function () {
      api('/auth/2fa-start', { method: 'POST', json: {} }).then(function (j) {
        box.innerHTML = '<ol class="steps"><li>On your phone, open an authenticator app. Google Authenticator, Microsoft Authenticator and 1Password all work. If you have none, install <b>Google Authenticator</b> (free).</li>' +
          '<li>In the app, tap <b>+</b> and scan this code:<div class="qr" data-qr></div><details><summary>Can\'t scan? Type this key instead</summary><code class="key">' + esc(j.secret.replace(/(.{4})/g, '$1 ').trim()) + '</code></details></li>' +
          '<li>Type the 6-digit code the app shows:<div class="code-row"><input type="text" id="c1" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="6-digit code"><button type="button" class="btn btn--go" data-confirm>Turn on</button></div><p class="msg" data-m4 role="status"></p></li></ol>';
        drawQr($('[data-qr]', box), j.uri);
        $('#c1').focus();
        $('[data-confirm]', box).onclick = function () {
          var m = $('[data-m4]'); m.className = 'msg'; m.textContent = 'Checking…';
          api('/auth/2fa-confirm', { method: 'POST', json: { code: $('#c1').value } }).then(function (r) { showCodes(box, r.recoveryCodes, '✓ Two-step sign-in is on.'); }).catch(function (er) { m.className = 'msg err'; m.textContent = er.message; });
        };
      }).catch(function (er) { toast(er.message); });
    };
  }
  function drawQr(el, text) {
    function go() { var q = window.qrcode(0, 'M'); q.addData(text); q.make(); el.innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); }
    if (window.qrcode) return go();
    var sc = document.createElement('script'); sc.src = 'qr.js'; sc.onload = go;
    sc.onerror = function () { el.innerHTML = '<p class="hint">The code picture couldn\'t load. Use "Type this key instead" below.</p>'; };
    document.head.appendChild(sc);
  }


  // ---------- manage users (several admins, like Fénix) ----------
  function fmtDate(iso) { if (!iso) return '–'; var d = new Date(iso); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
  function modal(html) {
    var d = document.createElement('dialog'); d.className = 'modal'; d.innerHTML = '<div class="modal__in">' + html + '</div>';
    document.body.appendChild(d); d.showModal();
    d.addEventListener('close', function () { d.remove(); });
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    $$('[data-close]', d).forEach(function (b) { b.onclick = function () { d.close(); }; });
    return d;
  }
  function manageUsers() {
    main().innerHTML = '<div class="head"><div><h1>👥 Manage users</h1><p>Everyone who can sign in to this admin. Each person gets their own username and password.</p></div><button class="btn btn--go" data-new>＋ New admin</button></div><div data-users><p class="empty">Loading…</p></div>';
    $('[data-new]').onclick = function () { userForm(null); };
    api('/auth/users').then(function (j) {
      var box = $('[data-users]'); if (!box) return;
      box.innerHTML = '<div class="card ut-wrap"><table class="ut"><thead><tr><th>Username</th><th>Display name</th><th>Email</th><th>Status</th><th>2FA</th><th>Created</th><th>Actions</th></tr></thead><tbody>' +
        j.users.map(function (u) {
          var you = u.id === j.me;
          return '<tr data-id="' + esc(u.id) + '"><td data-l="Username"><b>' + esc(u.username || '(not set)') + '</b>' + (you ? ' <span class="pill">You</span>' : '') + '</td><td data-l="Display name">' + esc(u.name || '–') + '</td><td data-l="Email">' + esc(u.email || '–') + '</td>' +
            '<td data-l="Status"><span class="pill ' + (u.active ? 'ok' : 'bad') + '">' + (u.active ? 'Active' : 'Off') + '</span></td>' +
            '<td data-l="2FA"><span class="pill ' + (u.twoFactor ? 'ok' : 'warn') + '">' + (u.twoFactor ? 'On' : 'Off') + '</span></td>' +
            '<td data-l="Created">' + esc(fmtDate(u.createdAt)) + '</td>' +
            '<td data-l="Actions"><div class="ut-act"><button class="btn btn--ghost btn--sm" data-a="edit">✏️ Edit</button>' +
            (u.twoFactor ? '<button class="btn btn--ghost btn--sm" data-a="2fa-off">Disable 2FA</button>' : '<button class="btn btn--ghost btn--sm" data-a="2fa-on">🔐 Enable 2FA</button>') +
            (you ? '' : '<button class="btn btn--ghost btn--sm" data-a="toggle">' + (u.active ? '⏸ Deactivate' : '▶ Activate') + '</button><button class="btn btn--danger btn--sm" data-a="del" aria-label="Delete ' + esc(u.username) + '">🗑</button>') +
            '</div></td></tr>';
        }).join('') + '</tbody></table></div>';
      $$('tr[data-id]', box).forEach(function (tr) {
        var u = j.users.filter(function (x) { return x.id === tr.getAttribute('data-id'); })[0], you = u.id === j.me;
        $$('[data-a]', tr).forEach(function (b) {
          b.onclick = function () {
            var a = b.getAttribute('data-a');
            if (a === 'edit') return you ? (location.hash = '#profile') : userForm(u);
            if (a === '2fa-on') return you ? (location.hash = '#profile') : userTwoFactor(u);
            if (a === '2fa-off') {
              if (you) { location.hash = '#profile'; return; }
              if (!confirm('Turn off two-step sign-in for ' + u.username + '?')) return;
              return api('/auth/users/' + u.id + '/2fa-disable', { method: 'POST', json: {} }).then(function () { toast('Two-step sign-in is off for ' + u.username + '.'); manageUsers(); }).catch(function (e) { toast(e.message); });
            }
            if (a === 'toggle') {
              if (u.active && !confirm('Turn off ' + u.username + '\'s account? They\'ll be signed out and can\'t sign in until you turn it back on.')) return;
              return api('/auth/users/' + u.id + '/active', { method: 'POST', json: { active: !u.active } }).then(function () { manageUsers(); }).catch(function (e) { toast(e.message); });
            }
            if (a === 'del') {
              if (!confirm('Delete ' + u.username + '\'s account for good?')) return;
              return api('/auth/users/' + u.id, { method: 'DELETE', json: {} }).then(function () { toast('Deleted.'); manageUsers(); }).catch(function (e) { toast(e.message); });
            }
          };
        });
      });
    }).catch(function (e) { var b = $('[data-users]'); if (b) b.innerHTML = '<p class="empty msg err">' + esc(e.message) + '</p>'; });
  }
  function userForm(u) {
    var d = modal('<button class="modal__x" data-close aria-label="Close">✕</button><h2>' + (u ? 'Edit ' + esc(u.username) : 'New admin') + '</h2>' +
      '<form novalidate class="grid" style="margin-top:14px"><div class="f wide"><label for="nu-user">Username <span class="req">*</span></label><input type="text" id="nu-user" value="' + esc(u ? u.username : '') + '" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' +
      '<div class="f wide"><label for="nu-name">Display name</label><input type="text" id="nu-name" value="' + esc(u ? u.name : '') + '" autocomplete="off"></div>' +
      '<div class="f wide"><label for="nu-mail">Email <span class="hint">(optional)</span></label><input type="email" id="nu-mail" value="' + esc(u ? u.email : '') + '" autocomplete="off"></div>' +
      '<div class="f wide"><label for="nu-pw">' + (u ? 'New password' : 'Password <span class="req">*</span>') + '</label><input type="password" id="nu-pw" autocomplete="new-password"><p class="hint">' + (u ? 'Leave blank to keep their current password.' : 'At least 10 characters. Share it with them privately; they can change it in Profile &amp; security.') + '</p></div>' +
      '<p class="msg err wide" data-m role="alert"></p><div class="btn-line wide"><button class="btn btn--go" type="submit">' + (u ? 'Save' : 'Create admin') + '</button><button class="btn btn--ghost" type="button" data-close>Cancel</button></div></form>');
    $('#nu-user', d).focus();
    $('form', d).onsubmit = function (e) {
      e.preventDefault(); var m = $('[data-m]', d); m.textContent = '';
      var body = { username: $('#nu-user', d).value, name: $('#nu-name', d).value, email: $('#nu-mail', d).value, password: $('#nu-pw', d).value };
      if (!u && body.password.length < 10) { m.textContent = 'Please give them a password with at least 10 characters.'; return; }
      $('button[type=submit]', d).disabled = true;
      api(u ? '/auth/users/' + u.id : '/auth/users', { method: 'POST', json: body }).then(function () { d.close(); toast(u ? 'Saved.' : 'Admin created.'); manageUsers(); })
        .catch(function (er) { m.textContent = er.message; $('button[type=submit]', d).disabled = false; });
    };
  }
  function userTwoFactor(u) {
    var d = modal('<button class="modal__x" data-close aria-label="Close">✕</button><h2>Two-step sign-in for ' + esc(u.username) + '</h2><div data-2fabox><p class="empty">Loading…</p></div>');
    var box = $('[data-2fabox]', d);
    api('/auth/users/' + u.id + '/2fa-start', { method: 'POST', json: {} }).then(function (j) {
      box.innerHTML = '<p class="hint" style="margin:8px 0 12px">Do this with ' + esc(u.name || u.username) + ' next to you, using their phone.</p><ol class="steps"><li>On their phone, open an authenticator app (like Google Authenticator) and tap <b>+</b>.</li>' +
        '<li>Scan this code:<div class="qr" data-qr></div><details><summary>Can\'t scan? Type this key instead</summary><code class="key">' + esc(j.secret.replace(/(.{4})/g, '$1 ').trim()) + '</code></details></li>' +
        '<li>Type the 6-digit code their app shows:<div class="code-row"><input type="text" data-c inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="6-digit code"><button type="button" class="btn btn--go" data-ok>Turn on</button></div><p class="msg" data-m role="status"></p></li></ol>';
      drawQr($('[data-qr]', box), j.uri);
      $('[data-ok]', box).onclick = function () {
        var m = $('[data-m]', box); m.className = 'msg'; m.textContent = 'Checking…';
        api('/auth/users/' + u.id + '/2fa-confirm', { method: 'POST', json: { code: $('[data-c]', box).value } }).then(function (r) {
          showCodes(box, r.recoveryCodes, '✓ Two-step sign-in is on for ' + esc(u.username) + '. Give them these backup codes.');
          $('[data-done]', box).onclick = function () { d.close(); manageUsers(); };
        }).catch(function (er) { m.className = 'msg err'; m.textContent = er.message; });
      };
    }).catch(function (e) { box.innerHTML = '<p class="msg err">' + esc(e.message) + '</p>'; });
  }

  // ---------- start ----------
  if (!API) { app.innerHTML = '<div class="gate"><div class="gate__card"><h1>Admin not connected</h1><p>content/site.json → pawsome.submitEndpoint is empty.</p></div></div>'; return; }
  S.session = load(SKEY);
  if (S.session) { api('/auth/status').then(function (st) { if (st.session) { shell(); route(); } else { S.session = null; store(SKEY, null); gate(); } }).catch(function () { gate(); }); }
  else gate();
})();
