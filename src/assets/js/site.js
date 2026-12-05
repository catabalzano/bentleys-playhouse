var T = window.BP_T || function (s) { return s; };
/* Bentley's Playhouse — small, dependency-free enhancements. Every page works without this file. */
(function () {
  'use strict';
  var CFG = window.BP_CONFIG || { strings: {}, forms: {} };
  var S = CFG.strings || {};
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  /* ---------- mobile menu ---------- */
  var btn = $('.menu-btn'), nav = $('#site-nav');
  if (btn && nav) {
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      nav.classList.toggle('is-open', !open);
      if (!open) { var first = $('a', nav); if (first) first.focus(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') {
        btn.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); btn.focus();
      }
    });
  }

  /* ---------- copy link / copy text / print ---------- */
  function status(el, msg) { var s = el.closest('header, section, div') && $('.copy-status'); if (s) { s.textContent = msg; setTimeout(function () { s.textContent = ''; }, 4000); } }
  function copy(text, el, okMsg) {
    var done = function () { status(el, okMsg); };
    var fail = function () { status(el, S.copyFailed || 'Copy failed'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, fail); }
      else fail();
    } catch (e) { fail(); }
  }
  $$('[data-copy-link]').forEach(function (b) {
    b.addEventListener('click', function () { copy(location.href.split('#')[0], b, S.copied || 'Link copied'); });
  });
  $$('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () { copy(b.getAttribute('data-copy'), b, T('Copied')); });
  });
  $$('[data-print]').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('details.acc').forEach(function (d) { d.setAttribute('data-was-open', d.open ? '1' : ''); d.open = true; });
      window.print();
    });
  });
  window.addEventListener('afterprint', function () {
    $$('details.acc[data-was-open]').forEach(function (d) { d.open = d.getAttribute('data-was-open') === '1'; });
  });
  // open an accordion if the URL points at it
  function openHash() { var id = location.hash.slice(1); if (!id) return; var el = document.getElementById(id); if (el && el.tagName === 'DETAILS') el.open = true; }
  openHash(); window.addEventListener('hashchange', openHash);

  /* ---------- library search + filters ---------- */
  var lib = $('[data-library]');
  if (lib) {
    var q = $('#lib-q', lib), area = $('#lib-area', lib), clear = $('.search__clear', lib);
    var chips = $$('.chip', lib), cards = $$('.rcard', lib), blocks = $$('[data-cat-block]', lib);
    var countEl = $('[data-count]', lib), labelEl = $('[data-count-label]', lib), empty = $('.lib-empty', lib);
    var topic = '';
    var norm = function (s) { return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    function apply(push) {
      var terms = norm(q.value).split(/\s+/).filter(Boolean);
      var a = area.value, shown = 0;
      cards.forEach(function (c) {
        var text = norm(c.getAttribute('data-search'));
        var ca = c.getAttribute('data-area');
        var okArea = !a || ca === a || (a === 'local' && ca === 'southFlorida');
        var ok = (!topic || c.getAttribute('data-cat') === topic) && okArea && terms.every(function (t) { return text.indexOf(t) > -1; });
        c.hidden = !ok; if (ok) shown++;
      });
      blocks.forEach(function (b) { b.hidden = !$$('.rcard:not([hidden])', b).length; });
      countEl.textContent = shown;
      labelEl.textContent = shown === 1 ? T('result') : T('results');
      empty.hidden = shown > 0;
      clear.hidden = !q.value;
      chips.forEach(function (ch) { ch.setAttribute('aria-pressed', String(ch.getAttribute('data-topic') === topic)); });
      if (push) {
        try {
          var u = new URL(location.href);
          q.value ? u.searchParams.set('q', q.value) : u.searchParams.delete('q');
          topic ? u.searchParams.set('topic', topic) : u.searchParams.delete('topic');
          a ? u.searchParams.set('area', a) : u.searchParams.delete('area');
          u.hash = topic ? 'topic-' + topic : '';
          history.replaceState(null, '', u);
        } catch (e) { /* not available in some frames */ }
      }
    }
    var t; q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { apply(true); }, 120); });
    area.addEventListener('change', function () { apply(true); });
    clear.addEventListener('click', function () { q.value = ''; apply(true); q.focus(); });
    chips.forEach(function (ch) { ch.addEventListener('click', function () { topic = ch.getAttribute('data-topic'); apply(true); }); });
    // initial state from ?q=&topic=&area= or #topic-xyz
    try {
      var p = new URL(location.href).searchParams;
      if (p.get('q')) q.value = p.get('q');
      if (p.get('topic')) topic = p.get('topic');
      if (p.get('area')) area.value = p.get('area');
    } catch (e) { /* ignore */ }
    var h = location.hash.match(/^#topic-([a-z-]+)$/); if (h) topic = h[1];
    if (q.value || topic || area.value) apply(false);
  }

  /* ---------- checklists (ticks saved in this browser only) ---------- */
  $$('[data-checklist]').forEach(function (list) {
    var key = 'bp-check-' + list.getAttribute('data-checklist');
    var boxes = $$('input[type="checkbox"]', list);
    var saved = store.get(key) || {};
    var doneEl = $('[data-done]', list), totalEl = $('[data-total]', list);
    function update() {
      var state = {}, n = 0;
      boxes.forEach(function (b) { if (b.checked) { state[b.getAttribute('data-key')] = 1; n++; } });
      doneEl.textContent = n; totalEl.textContent = boxes.length;
      return state;
    }
    boxes.forEach(function (b) { b.checked = !!saved[b.getAttribute('data-key')]; b.addEventListener('change', function () { store.set(key, update()); }); });
    var reset = $('[data-reset]', list);
    if (reset) reset.addEventListener('click', function () { boxes.forEach(function (b) { b.checked = false; }); store.del(key); update(); });
    update();
  });

  /* ---------- forms: real endpoint only, honeypot + timing check ---------- */
  $$('form[data-form]').forEach(function (form) {
    var started = Date.now();
    try { if (/[?&]topic=event\b/.test(location.search)) { var tp = form.querySelector('select[name="topic"]'); if (tp) { tp.value = 'A community event for the calendar'; var mg = form.querySelector('textarea[name="message"]'); if (mg && !mg.value) mg.placeholder = T('Event name, date, time, place, cost, who runs it and a link if there is one.'); } } } catch (e) {}
    var statusEl = $('.form__status', form);
    var route = '<a href="https://www.instagram.com/bentleysplayhouse/" target="_blank" rel="noopener">' + (CFG.preferredRoute || 'Instagram') + '</a>';
    function say(msg, kind) { msg = msg.replace('{email}', '<strong>' + (CFG.email || 'us on Instagram') + '</strong>'); statusEl.innerHTML = msg; statusEl.className = 'form__status' + (kind ? ' is-' + kind : ''); }
    // attachments: show what's picked, allow drag & drop, check size/type before sending
    var fileInput = form.querySelector('[data-files]'), fileList = form.querySelector('[data-file-list]'), picked = [];
    var OKTYPE = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/, OKEXT = /\.(pdf|jpe?g|png|webp|heic|heif)$/i;
    function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
    function drawFiles() {
      if (!fileList) return;
      fileList.innerHTML = '';
      picked.forEach(function (f, i) {
        var li = document.createElement('li'); li.className = 'file-list__item';
        var nm = document.createElement('span'); nm.className = 'file-list__name'; nm.textContent = f.name;
        var sz = document.createElement('span'); sz.className = 'file-list__size'; sz.textContent = kb(f.size);
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'file-list__rm'; rm.textContent = T('Remove'); rm.setAttribute('aria-label', T('Remove') + ' ' + f.name);
        rm.onclick = function () { picked.splice(i, 1); drawFiles(); };
        li.appendChild(nm); li.appendChild(sz); li.appendChild(rm); fileList.appendChild(li);
      });
    }
    function addFiles(list) {
      var bad = [];
      Array.prototype.forEach.call(list, function (f) {
        if (!(OKTYPE.test(f.type) || OKEXT.test(f.name))) bad.push('"' + f.name + '" ' + T("isn't a PDF or photo."));
        else if (f.size > 8 * 1048576) bad.push('"' + f.name + '" ' + T('is over 8 MB.'));
        else if (picked.length >= 3) bad.push(T('You can attach up to 3 files.'));
        else picked.push(f);
      });
      drawFiles(); say(bad.length ? bad[0] : '', bad.length ? 'error' : '');
    }
    if (fileInput) {
      fileInput.addEventListener('change', function () { addFiles(fileInput.files); fileInput.value = ''; });
      var drop = fileInput.closest('.file-drop');
      ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (ev) { ev.preventDefault(); drop.classList.add('is-over'); }); });
      ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function (ev) { ev.preventDefault(); drop.classList.remove('is-over'); }); });
      drop.addEventListener('drop', function (ev) { if (ev.dataTransfer && ev.dataTransfer.files) addFiles(ev.dataTransfer.files); });
    }
    if (form.querySelector('.cf-turnstile') && !document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]')) {
      var ts = document.createElement('script'); ts.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; ts.async = true; ts.defer = true; document.head.appendChild(ts);
    }
    function resetTs() { if (window.turnstile && form.querySelector('.cf-turnstile')) try { window.turnstile.reset(form.querySelector('.cf-turnstile')); } catch (x) {} }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.hasAttribute('data-disconnected')) { say((S['form.notConnected'] || '').replace('{route}', route), 'error'); return; }
      // validate
      var firstBad = null;
      $$('[required]', form).forEach(function (f) {
        var bad = f.type === 'checkbox' ? !f.checked : !f.value.trim() || (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value));
        f.setAttribute('aria-invalid', bad ? 'true' : 'false');
        if (bad && !firstBad) firstBad = f;
      });
      if (firstBad) { say(T('Please check the highlighted fields.'), 'error'); firstBad.focus(); return; }
      // spam checks: honeypot filled, or submitted faster than a person could type
      var hp = form.querySelector('[name="website"]');
      if ((hp && hp.value) || Date.now() - started < 3000) { say(S['form.spam'] || 'Not sent.', 'error'); return; }
      var tsBox = form.querySelector('.cf-turnstile');
      if (tsBox) { var tok = form.querySelector('[name="cf-turnstile-response"]'); if (!tok || !tok.value) { say(T('Please complete the "I am human" check above the Send button.'), 'error'); return; } }
      var btnEl = form.querySelector('[type="submit"]');
      btnEl.disabled = true; say(picked.length ? T('Sending your message and files…') : (S['form.sending'] || T('Sending…')));
      var data = new FormData(form); data.delete('website'); data.delete('_started'); data.delete('files');
      picked.forEach(function (f) { data.append('files', f, f.name); });
      fetch(form.getAttribute('data-endpoint'), { method: 'POST', body: data, headers: { Accept: 'application/json' } })
        .then(function (res) {
          if (!res.ok) return res.json().catch(function () { return {}; }).then(function (j) { var er = new Error(j.error || ''); er.pub = !!j.error; throw er; });
          form.reset(); picked = []; drawFiles(); say(S['form.sent'] || 'Sent.', 'ok');
        })
        .catch(function (er) { say(er && er.pub ? er.message.replace(/[<>]/g, '') : (S['form.error'] || 'Not sent.').replace('{route}', route), 'error'); })
        .then(function () { btnEl.disabled = false; resetTs(); });
    });
  });
})();

/* Instagram: latest posts from a Behold JSON feed (https://behold.so). Falls back to the static tiles. */
(function () {
  'use strict';
  var grid = document.querySelector('[data-ig-feed]');
  if (!grid || !window.fetch) return;
  // Sticky-note label: the post's first sentence when it's short, otherwise a friendly rotating label
  var LABELS = [T('Tap to read'), T('Playhouse life'), T('New pup news!'), T('Go say hi!'), T('Read the story'), T('Must see!')];
  function shortCap(c, i) {
    var t = String(c).split(/\n/)[0].replace(/[#@][\w.]+/g, '').replace(/\s+/g, ' ').trim();
    t = t.split(/(?<=[.!?])\s/)[0];
    return t && t.length <= 26 ? t : LABELS[i % LABELS.length];
  }

  fetch(grid.getAttribute('data-ig-feed'))
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var posts = (Array.isArray(data) ? data : data.posts || []).slice(0, 6);
      if (!posts.length) return;
      grid.innerHTML = '';
      grid.removeAttribute('aria-hidden');
      grid.classList.add('community__grid--feed');
      posts.forEach(function (p, i) {
        var src = (p.sizes && p.sizes.medium && p.sizes.medium.mediaUrl) || p.thumbnailUrl || p.mediaUrl;
        if (!src) return;
        var a = document.createElement('a');
        a.className = 'ig-post'; a.href = p.permalink; a.target = '_blank'; a.rel = 'noopener';
        var img = document.createElement('img');
        img.src = src; img.loading = 'lazy';
        var cap = (p.altText || p.prunedCaption || p.caption || T('Instagram post')).replace(/\s+/g, ' ').trim();
        img.alt = cap.length > 120 ? cap.slice(0, 117) + '…' : cap;
        var tape = document.createElement('span'); tape.className = 'ig-post__tape'; tape.setAttribute('aria-hidden', 'true');
        a.appendChild(tape);
        a.appendChild(img);
        var note = document.createElement('span'); note.className = 'ig-post__note'; note.setAttribute('aria-hidden', 'true');
        note.textContent = shortCap(p.prunedCaption || p.caption || '', i);
        if (note.textContent) a.appendChild(note);
        if (p.mediaType === 'VIDEO') { var b = document.createElement('span'); b.className = 'ig-post__badge'; b.textContent = T('Video'); a.appendChild(b); }
        var sr = document.createElement('span'); sr.className = 'visually-hidden'; sr.textContent = T(' (opens Instagram in a new tab)'); a.appendChild(sr);
        grid.appendChild(a);
      });
    })
    .catch(function () { /* keep the fallback tiles */ });
})();

/* Scroll-triggered entrance for [data-reveal] elements. Without JS (or with reduced motion) everything simply shows. */
(function () {
  'use strict';
  var els = document.querySelectorAll('[data-reveal]');
  if (!els.length || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('js-reveal');
  // children of a panel wait for the panel, then rise one after another
  // desktop: Rescue → Rehab → Rehome → Repeat rise in one by one once the top of their section reaches the top of the screen
  var mq = window.matchMedia ? window.matchMedia('(min-width: 821px)') : null;
  function deskSteps() { return !!(mq && mq.matches); }
  Array.prototype.forEach.call(document.querySelectorAll('[data-steps]'), function (list) {
    var sec = list.closest('section') || list;
    function check() {
      if (!deskSteps()) return;
      if (sec.getBoundingClientRect().top <= 1) {
        list.classList.add('steps-go');
        Array.prototype.forEach.call(list.querySelectorAll('[data-reveal]'), function (c) { c.classList.add('is-in'); });
        window.removeEventListener('scroll', check); window.removeEventListener('resize', check);
      }
    }
    requestAnimationFrame(function () { requestAnimationFrame(function () { list.classList.add('steps-armed'); }); });
    window.addEventListener('scroll', check, { passive: true }); window.addEventListener('resize', check); check();
  });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      Array.prototype.forEach.call(e.target.querySelectorAll('[data-reveal]'), function (c) { if (!(deskSteps() && c.closest('[data-steps]'))) c.classList.add('is-in'); });
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  Array.prototype.forEach.call(els, function (el) { if (!el.parentElement.closest('[data-reveal="panel"]')) io.observe(el); });
})();

/* Pin point for the stacked section: stick when its bottom reaches the bottom of the screen (works for tall sections on phones too). */
(function () {
  'use strict';
  var els = document.querySelectorAll('.stack > :first-child');
  if (!els.length) return;
  function set() { Array.prototype.forEach.call(els, function (el) { el.style.setProperty('--stick-top', Math.min(0, window.innerHeight - el.offsetHeight) + 'px'); }); }
  set(); window.addEventListener('resize', set);
})();

/* Donate: gift pop-up (and the same block on the Donate page). Without JS the nav button just opens /donate/. */
(function () {
  'use strict';
  function wireGift(g) {
    var go = g.querySelector('[data-gift-go]'), label = g.querySelector('[data-gift-label]');
    var tiers = Array.prototype.slice.call(g.querySelectorAll('.gift-tier'));
    var pays = Array.prototype.slice.call(g.querySelectorAll('[data-pay-tpl]'));
    function pick(t) {
      var amt = t.getAttribute('data-amount');
      tiers.forEach(function (o) { o.setAttribute('aria-checked', String(o === t)); });
      pays.forEach(function (a) { var tpl = a.getAttribute('data-pay-tpl'); if (tpl && tpl !== '#') a.href = amt ? tpl.replace('{amount}', amt) : a.getAttribute('data-pay-base'); });
      if (label) label.textContent = T('Donate') + (amt ? ' $' + amt : '') + (go && go.getAttribute('data-name') ? T(' with ') + go.getAttribute('data-name') : '');
    }
    tiers.forEach(function (t, i) {
      t.addEventListener('click', function () { pick(t); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!d) return; e.preventDefault(); var n = tiers[(i + d + tiers.length) % tiers.length]; n.focus(); pick(n);
      });
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-gift]'), wireGift);
  var dlg = document.querySelector('[data-donate-dialog]');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  var last = null;
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-donate-open]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault(); last = document.activeElement; dlg.showModal();
    var on = dlg.querySelector('.gift-tier[aria-checked="true"]'); if (on) on.focus();
  });
  dlg.querySelector('[data-donate-close]').addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', function () { if (last && last.focus) last.focus(); });
  if (location.hash === '#donate') dlg.showModal();
})();

/* Rescue stories polaroids: tap to flip to the story on the back */
(function () {
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-pol]');
    if (!b) return;
    var on = b.getAttribute('aria-pressed') === 'true';
    b.setAttribute('aria-pressed', String(!on));
  });
})();

/* Cookie choice: a small notice until the visitor picks; analytics loads only after "Accept". Also powers the Cookie Policy buttons. */
(function () {
  'use strict';
  if (typeof window.bpLoadGA !== 'function') return; // analytics not set up on this build
  var KEY = 'bp.cookies';
  function get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function set(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function clearGA() { document.cookie.split(';').forEach(function (c) { var n = c.split('=')[0].trim(); if (/^_ga/.test(n)) { ['', '; domain=' + location.hostname, '; domain=.' + location.hostname.replace(/^www\./, '')].forEach(function (d) { document.cookie = n + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + d; }); } }); }
  function choose(v) { set(v); if (v === 'yes') window.bpLoadGA(); else clearGA(); var b = document.querySelector('.cookie-note'); if (b) b.remove(); sync(); }
  function sync() { var st = document.querySelector('[data-cookie-status]'); if (!st) return; var v = get(); st.textContent = v === 'yes' ? T('You’re allowing analytics cookies.') : v === 'no' ? T('You’ve turned analytics cookies off.') : T('You haven’t made a choice yet.'); }
  document.addEventListener('click', function (e) { var t = e.target.closest('[data-cookie-choice]'); if (t) choose(t.getAttribute('data-cookie-choice')); });
  sync();
  if (get() || document.querySelector('[data-cookie-page]')) return;
  var base = (document.querySelector('link[rel="stylesheet"][href*="css/site.css"]') || {}).getAttribute ? document.querySelector('link[rel="stylesheet"][href*="css/site.css"]').getAttribute('href').replace(/assets\/css\/site\.css.*$/, '') : '/';
  var n = document.createElement('div');
  n.className = 'cookie-note'; n.setAttribute('role', 'region'); n.setAttribute('aria-label', T('Cookie choice'));
  n.innerHTML = '<p><svg class="doodle cookie-note__icon" width="28" height="28" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M38.6 24.3c.6 8.2-6.1 15.5-14.5 15.8C15.7 40.5 8.5 34 8.2 25.5 7.9 17 14.4 9.6 22.8 9.3c-.4 3.6 2.2 6.6 5.6 6.6.3 3.5 3.2 6.1 6.8 5.8.3 1.1 1.8 2.3 3.4 2.6z"/><path class="d-acc" stroke-width="4" d="M17 20.2v.1M25.5 27.2v.1M16.5 30.5v.1M30.8 31.9v.1M21.7 35.4v.1"/></svg> ' + T('We use a few analytics cookies to see which guides help people most. Nothing else, and never for ads.') + ' <a href="' + base + (window.BP_LANG === 'es' ? 'es/' : '') + 'cookies/">' + T('Cookie policy') + '</a></p><div class="cookie-note__btns"><button type="button" class="btn btn--primary btn--small" data-cookie-choice="yes">' + T('Accept') + '</button><button type="button" class="btn btn--ghost btn--small" data-cookie-choice="no">' + T('No thanks') + '</button></div>';
  document.body.appendChild(n);
})();

/* Click counting for Google Analytics (only sends anything after the visitor accepts analytics cookies).
   Event names say what was tapped, so they show up as separate rows in GA4 → Reports → Engagement → Events. */
(function () {
  'use strict';
  window.bpTrack = function (name, params) { try { if (window.gtag) window.gtag('event', name, params || {}); } catch (e) { /* ignore */ } };
  var where = function (el) { return el.closest('.site-footer') ? 'footer' : el.closest('.utility') ? 'top_bar' : el.closest('.community') ? 'homepage' : 'page_header'; };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a, button'); if (!a) return;
    var page = location.pathname;
    if (a.matches('.soc a, .utility__ig')) {
      var h = a.getAttribute('href') || '';
      var net = /instagram/.test(h) ? 'instagram' : /facebook/.test(h) ? 'facebook' : /threads/.test(h) ? 'threads' : /youtube/.test(h) ? 'youtube' : /^mailto:/.test(h) ? 'email' : 'other';
      window.bpTrack('social_click_' + net, { network: net, location: where(a), page: page });
    } else if (a.matches('.cal-cta')) window.bpTrack('calendar_ticket_click', { page: page });
    else if (a.matches('[data-pp-story]')) window.bpTrack('share_to_stories_open', { pup: a.getAttribute('data-pp-story'), page: page });
    else if (a.matches('[data-pp-share]')) window.bpTrack('share_pup_link', { pup: a.getAttribute('data-pp-share'), page: page });
  }, true);
})();

/* Home: shelters by county as folder tabs (arrow keys move between tabs). Without JS every county shows. */
(function () {
  var box = document.querySelector('[data-ctabs]');
  if (!box) return;
  var list = box.querySelector('[role="tablist"]'), tabs = [].slice.call(box.querySelectorAll('[role="tab"]'));
  var panels = tabs.map(function (t) { return document.getElementById(t.getAttribute('aria-controls')); });
  function show(i, focus) {
    // the open folder is rank 0 (front); the others keep their order behind it (rank 1, then 2)
    var r = 0, ranks = tabs.map(function (t, j) { return j === i ? 0 : ++r; });
    tabs.forEach(function (t, j) {
      t.setAttribute('aria-selected', j === i ? 'true' : 'false'); t.tabIndex = j === i ? 0 : -1; panels[j].classList.toggle('is-off', j !== i); panels[j].inert = j !== i; panels[j].setAttribute('aria-hidden', j !== i ? 'true' : 'false');
      t.setAttribute('data-rank', ranks[j]);
      var back = box.querySelector('[data-cback="' + t.id.replace('ctab-', '') + '"]'); if (back) back.setAttribute('data-rank', ranks[j]);
    });
    if (focus) tabs[i].focus();
  }
  list.hidden = false; box.classList.add('is-tabs'); show(0);
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function (e) { if (e.detail) box.classList.remove('is-kb'); show(i); });
    t.addEventListener('keydown', function (e) {
      var n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
      box.classList.add('is-kb'); if (n === null) return; e.preventDefault(); show((n + tabs.length) % tabs.length, true);
    });
  });
})();

/* Site search: header magnifying glass → full-screen "What Are You Sniffing For?" with results as you type (index: /search.json) */
(function () {
  var dlg = document.getElementById('site-search');
  if (!dlg || typeof dlg.showModal !== 'function' || !window.fetch) return;
  var T = window.BP_T || function (s) { return s; };
  var openers = Array.prototype.slice.call(document.querySelectorAll('[data-search-open]'));
  openers.forEach(function (b) { b.hidden = false; });
  var form = dlg.querySelector('[data-search-form]'), input = dlg.querySelector('#site-q');
  var list = dlg.querySelector('[data-search-results]'), popular = dlg.querySelector('[data-search-popular]'), status = dlg.querySelector('[data-search-status]');
  var es = (document.documentElement.lang || '').slice(0, 2) === 'es';
  var root = dlg.getAttribute('data-root') || '/';
  var pretty = root.charAt(0) === '/';
  var data = null, loading = null, last = null, timer = null;
  var norm = function (s) { return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var today = new Date(); today = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
  var AP = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  var ESM = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'];
  function day(d) { var p = d.split('-'); var m = +p[1] - 1, n = +p[2]; return es ? n + ' ' + ESM[m] : AP[m] + ' ' + n; }
  function load() {
    if (loading) return loading;
    loading = fetch(root + (es ? 'es/' : '') + 'search.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (rows) {
      data = rows.map(function (e) { e._t = norm(e.t); e._h = norm(e.h); e._d = norm(e.d); e._x = norm(e.x); return e; });
      return data;
    }).catch(function () { loading = null; data = null; });
    return loading;
  }
  function link(r) { return root + (pretty || /\.html$/.test(r) ? r : r + 'index.html'); }
  function hl(text, terms) {
    var out = esc(text), n = norm(text);
    var marks = [];
    terms.forEach(function (t) { var i = n.indexOf(t); while (i > -1) { marks.push([i, i + t.length]); i = n.indexOf(t, i + t.length); } });
    if (!marks.length) return out;
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var res = '', pos = 0;
    marks.forEach(function (m) { if (m[0] < pos) return; res += esc(text.slice(pos, m[0])) + '<mark>' + esc(text.slice(m[0], m[1])) + '</mark>'; pos = m[1]; });
    return res + esc(text.slice(pos));
  }
  function snippet(e, terms) {
    if (e.d && terms.some(function (t) { return e._d.indexOf(t) > -1; })) return e.d;
    var i = -1;
    terms.forEach(function (t) { var j = e._x.indexOf(t); if (j > -1 && (i < 0 || j < i)) i = j; });
    if (i < 0) return e.d || e.x.slice(0, 150);
    var a = Math.max(0, i - 60), b = Math.min(e.x.length, i + 110);
    while (a > 0 && e.x.charAt(a - 1) !== ' ') a--;
    return (a > 0 ? '…' : '') + e.x.slice(a, b).trim() + (b < e.x.length ? '…' : '');
  }
  function search(q) {
    var terms = norm(q).split(/[^a-z0-9ñ'’]+/).filter(function (t) { return t.length > 1 || /\d/.test(t); });
    if (!terms.length) terms = norm(q).trim() ? [norm(q).trim()] : [];
    if (!terms.length || !data) return { terms: terms, hits: [] };
    var hits = [];
    data.forEach(function (e) {
      if (e.k === 'event' && e.end && e.end < today) return;
      var s = 0, all = true;
      terms.forEach(function (t) {
        var f = 0;
        if (e._t.indexOf(t) > -1) f += (new RegExp('(^|[^a-z0-9])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(e._t) ? 20 : 12);
        if (e._h.indexOf(t) > -1) f += 5;
        if (e._d.indexOf(t) > -1) f += 4;
        if (e._x.indexOf(t) > -1) f += 1 + Math.min(4, e._x.split(t).length - 2);
        if (!f) all = false; s += f;
      });
      if (all && s) hits.push({ e: e, s: s + (e.k === 'event' ? 1 : 0) });
    });
    hits.sort(function (a, b) { return b.s - a.s; });
    return { terms: terms, hits: hits.slice(0, 12) };
  }
  var KIND = { page: 'Page', guide: 'Guide', pup: 'Pup', event: 'Event' };
  function render() {
    var q = input.value.trim();
    if (!q) { list.hidden = true; list.innerHTML = ''; popular.hidden = false; status.textContent = ''; return; }
    if (!data) { load().then(function () { if (data) render(); else { list.hidden = false; popular.hidden = false; list.innerHTML = '<li class="search-ov__none">' + esc(T('Search isn’t available right now. Try one of the popular links.')) + '</li>'; } }); return; }
    var r = search(q);
    list.hidden = false;
    if (!r.hits.length) {
      popular.hidden = false;
      list.innerHTML = '<li class="search-ov__none">' + esc(T('No matches for')) + ' “' + esc(q) + '”. ' + esc(T('Try another word, or one of the popular links.')) + '</li>';
      status.textContent = T('No matches');
      return;
    }
    popular.hidden = true;
    list.innerHTML = r.hits.map(function (h) {
      var e = h.e;
      var tag = T(KIND[e.k] || 'Page') + (e.k === 'event' && e.date ? ' · ' + (e.end && e.end !== e.date && e.date < today ? T('Through') + ' ' + day(e.end) : day(e.date)) : '');
      return '<li><a class="search-ov__hit" href="' + esc(link(e.r)) + '"><span class="search-ov__tag search-ov__tag--' + e.k + '">' + esc(tag) + '</span><span class="search-ov__title">' + hl(e.t, r.terms) + '</span><span class="search-ov__snip">' + hl(snippet(e, r.terms), r.terms) + '</span></a></li>';
    }).join('');
    status.textContent = r.hits.length + ' ' + (r.hits.length === 1 ? T('result') : T('results'));
  }
  function open(from) {
    last = from || document.activeElement;
    load();
    dlg.showModal();
    document.documentElement.classList.add('search-open');
    input.focus(); input.select();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-search-open]');
    if (b) { e.preventDefault(); open(b); }
  });
  dlg.querySelector('[data-search-close]').addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('close', function () { document.documentElement.classList.remove('search-open'); if (last && last.focus) last.focus(); });
  input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(render, 120); });
  form.addEventListener('submit', function (e) {
    e.preventDefault(); clearTimeout(timer); render();
    var first = list.querySelector('a'); if (first && document.activeElement !== input) first.focus();
  });
  // "/" opens search from anywhere (not while typing in a field)
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || dlg.open || e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target; if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
    e.preventDefault(); open(openers.filter(function (b) { return b.offsetParent; })[0]);
  });
})();

/* Pawsome Pooches: "week of" shows the Monday of the current week (Miami time), in English or Spanish */
(function () {
  var els = document.querySelectorAll('[data-pp-week]');
  if (!els.length) return;
  var p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
  var back = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[p.weekday] || 0;
  var d = new Date(+p.year, +p.month - 1, +p.day - back, 12);
  var es = (document.documentElement.lang || '').slice(0, 2) === 'es';
  var AP = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  var ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var text = es ? d.getDate() + ' de ' + ES[d.getMonth()] + ' de ' + d.getFullYear() : AP[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  for (var i = 0; i < els.length; i++) els[i].textContent = text;
})();
