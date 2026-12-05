/* The Playhouse Post: share rail, writer cards, "Now reading" bar, most-read rail, lazy embeds and view counts. */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var API = (window.BP_CONFIG && window.BP_CONFIG.forms && window.BP_CONFIG.forms.api) || 'https://bentleys-playhouse-submissions.catabalzanoinc.workers.dev';
  var url = location.href.split('#')[0].split('?')[0];

  function init(root) {
    root = root || document;
    // ----- share rail -----
    var share = $('[data-bp-share]', root);
    if (share) {
      var toast = $('[data-bp-toast]', share), pop = $('#bp-share-more', share), more = $('[data-bp-more]', share), tmr;
      var say = function (msg) { toast.textContent = msg; toast.classList.add('is-on'); clearTimeout(tmr); tmr = setTimeout(function () { toast.classList.remove('is-on'); }, 2500); };
      var copy = function (app) {
        var ok = function () { say(app ? 'Link copied. Paste it in ' + app + '.' : 'Link copied'); };
        var bad = function () { say('Could not copy. The link is ' + url); };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(ok, bad);
        else { try { var t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy') ? ok() : bad(); t.remove(); } catch (e) { bad(); } }
      };
      $$('[data-bp-copy]', share).forEach(function (b) { b.addEventListener('click', function () { copy(b.getAttribute('data-bp-copy')); if (!pop.hidden) closePop(); }); });
      var closePop = function () { pop.hidden = true; more.setAttribute('aria-expanded', 'false'); };
      more.addEventListener('click', function (e) { e.stopPropagation(); var open = pop.hidden; pop.hidden = !open; more.setAttribute('aria-expanded', String(open)); if (open) { var f = $('a, button', pop); if (f) f.focus(); } });
      document.addEventListener('click', function (e) { if (!pop.hidden && !pop.contains(e.target)) closePop(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) { closePop(); more.focus(); } });
    }

    // ----- writer cards -----
    $$('[data-bp-heart]', root).forEach(function (btn) {
      var card = document.getElementById(btn.getAttribute('aria-controls'));
      if (!card) return;
      var close = function (back) { card.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (back) btn.focus(); };
      btn.addEventListener('click', function (e) { e.stopPropagation(); if (card.hidden) { $$('.bp-wcard', root).forEach(function (c) { c.hidden = true; }); card.hidden = false; btn.setAttribute('aria-expanded', 'true'); card.focus(); } else close(true); });
      card.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(true); });
      card.addEventListener('focusout', function (e) { if (e.relatedTarget && !card.contains(e.relatedTarget) && e.relatedTarget !== btn) close(false); });
      document.addEventListener('click', function (e) { if (!card.hidden && !card.contains(e.target) && e.target !== btn) close(false); });
    });

    // ----- "Now reading" bar: in once the site header has scrolled away -----
    var bar = $('[data-bp-bar]', root), header = document.querySelector('.site-header');
    if (bar && header && 'IntersectionObserver' in window) {
      var setBar = function (on) { bar.classList.toggle('is-on', on); bar.setAttribute('aria-hidden', String(!on)); $$('a, button', bar).forEach(function (x) { x.tabIndex = on ? 0 : -1; }); };
      new IntersectionObserver(function (en) { setBar(!en[0].isIntersecting); }).observe(header);
      var s = $('[data-bp-search]', bar);
      if (s) s.addEventListener('click', function () { var o = document.querySelector('[data-search-open]'); if (o) o.click(); });
    }

    // ----- embeds: load the platform's script only when the embed comes close -----
    var SCRIPTS = { instagram: 'https://www.instagram.com/embed.js', x: 'https://platform.twitter.com/widgets.js', tiktok: 'https://www.tiktok.com/embed.js', threads: 'https://www.threads.net/embed.js' };
    var loaded = {};
    var load = function (el) {
      var k = el.getAttribute('data-bp-embed'), u = el.getAttribute('data-url');
      if (k === 'youtube') { var id = (u.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1]; if (id) el.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + id + '" title="YouTube video" style="width:100%;aspect-ratio:' + (/shorts\//.test(u) ? '9/16;max-width:360px;display:block;margin:auto' : '16/9') + ';border:0;border-radius:var(--r-photo)" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>'; return; }
      if (k === 'facebook' && /\/(videos|reel|watch)\/?|fb\.watch\//.test(u)) { el.innerHTML = '<iframe src="https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(u) + '&show_text=false" title="Facebook video" style="width:100%;aspect-ratio:16/9;border:0;display:block" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>'; return; }
      if (k === 'facebook') { el.innerHTML = '<iframe src="https://www.facebook.com/plugins/post.php?href=' + encodeURIComponent(u) + '&width=500" style="width:100%;max-width:500px;height:640px;border:0;display:block;margin:auto" loading="lazy" allow="encrypted-media"></iframe>'; return; }
      var html = { instagram: '<blockquote class="instagram-media" data-instgrm-permalink="' + u + '" data-instgrm-version="14"></blockquote>', x: '<blockquote class="twitter-tweet"><a href="' + u + '"></a></blockquote>', tiktok: '<blockquote class="tiktok-embed" cite="' + u + '" data-video-id="' + ((u.match(/video\/(\d+)/) || [])[1] || '') + '"><section></section></blockquote>', threads: '<blockquote class="text-post-media" data-text-post-permalink="' + u + '"></blockquote>' }[k];
      if (!html) return;
      el.innerHTML = html;
      if (k === 'instagram' && window.instgrm) { window.instgrm.Embeds.process(); return; }
      if (k === 'x' && window.twttr && window.twttr.widgets) { window.twttr.widgets.load(el); return; }
      if (!loaded[k]) { loaded[k] = 1; var sc = document.createElement('script'); sc.src = SCRIPTS[k]; sc.async = true; document.body.appendChild(sc); }
    };
    var embeds = $$('[data-bp-embed]', root);
    if (embeds.length) {
      if ('IntersectionObserver' in window) { var io = new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) { io.unobserve(x.target); load(x.target); } }); }, { rootMargin: '600px' }); embeds.forEach(function (e) { io.observe(e); }); }
      else embeds.forEach(load);
    }
  }
  window.BP_NEWS_INIT = init;
  init();

  // ----- views + most-read rail (skipped in the preview) -----
  if (document.querySelector('[data-bp-preview]') || (window.BP_CONFIG && window.BP_CONFIG.mode === 'preview')) return; // previews never count views
  var m = location.pathname.match(/\/news\/([a-z0-9-]+)\/?$/);
  var reserved = { section: 1, tag: 1, writers: 1, preview: 1 };
  var editor = false; try { editor = !!localStorage.getItem('bp-editor'); } catch (e) {}
  var bot = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|lighthouse|headless/i.test(navigator.userAgent);
  if (m && !reserved[m[1]] && !editor && !bot && document.querySelector('[data-bp-body]')) {
    try { fetch(API + '/news/view/' + m[1], { method: 'POST', keepalive: true }); } catch (e) {}
  }
  var rail = document.querySelector('[data-bp-popular]');
  if (!rail) return;
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  Promise.all([fetch('/news/stories.json').then(function (r) { return r.json(); }), fetch(API + '/news/views').then(function (r) { return r.json(); })]).then(function (res) {
    var stories = res[0], views = (res[1] && res[1].views) || {}, here = m && m[1];
    var list = stories.filter(function (s) { return s.slug !== here; }).sort(function (a, b) { return (views[b.slug] || 0) - (views[a.slug] || 0); }).slice(0, 5);
    if (!list.length) return;
    rail.innerHTML = list.map(function (s, i) { return '<li class="bp-rail__item"><span class="bp-rail__n" aria-hidden="true">' + (i + 1) + '</span><div><a class="bp-rail__h" href="' + esc(s.url) + '">' + esc(s.title) + '</a><p class="bp-rail__by">By ' + esc(s.by) + '</p></div>' + (s.ph ? '<a class="bp-rail__ph" href="' + esc(s.url) + '" tabindex="-1" aria-hidden="true"><img src="' + esc(s.ph) + '" alt="" width="96" height="96" loading="lazy"></a>' : '<span class="bp-rail__ph"></span>') + '</li>'; }).join('');
  }).catch(function () { /* keep the newest-first list from the build */ });
})();
/* The Playhouse Post nameplate: today's date in Miami time, AP style (the page itself may be a few days old) */
(function () {
  var el = document.querySelector('[data-bp-today]'); if (!el || !window.Intl) return;
  var M = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'], p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
  el.textContent = p.weekday + ', ' + M[+p.month - 1] + ' ' + (+p.day) + ', ' + p.year;
})();
