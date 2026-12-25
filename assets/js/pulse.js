/* pulse tag — property: dryoo — built 2026-09-16T07:31:15.698Z */
window.__PULSE_CONFIG__ = {
  "property": "dryoo",
  "endpoint": "https://pulse-collector.hodori2003.workers.dev",
  "devEndpoint": "http://127.0.0.1:8787",
  "conversions": {
    "lead.call": {
      "primary": true,
      "note": "tel: tap — a claim, not an observation"
    },
    "lead.callback_submit": {
      "primary": true,
      "note": "confirmed contact callback form submission (HTTP 200)"
    },
    "lead.kakao": {
      "note": "KakaoTalk channel; inactive while client.kakaoChannel is empty"
    },
    "lead.email": {},
    "intent.map": {
      "note": "directions — intent, not a lead"
    }
  },
  "schemes": {
    "tel:": "lead.call",
    "mailto:": "lead.email"
  },
  "sections": [
    "hero",
    "treatments",
    "conditions",
    "credentials",
    "reviews",
    "location",
    "cta"
  ],
  "scrollMarks": [
    25,
    50,
    75,
    90
  ]
};
/**
 * Pulse — the browser tag.
 *
 * One instance per page, booted once, holding the session's state for as long
 * as the document lives. Everything it knows how to do is generic; everything
 * it knows about a particular business arrives as configuration, either baked
 * in at build time from a property manifest or declared on the page as
 * `data-pulse` attributes. There is no clinic in this file and there must
 * never be one.
 *
 * WHAT IT SENDS, AND WHAT IT REFUSES TO
 *
 * Paths, never query strings. An allowlist of attribution parameters, never
 * the raw search string. No text a visitor typed, no element contents, no
 * form values — on a medical property, a query string is the most common way
 * something that should never have been collected ends up in an analytics
 * database, and the cheapest defence is a tag that structurally cannot carry
 * it.
 *
 * WHAT IT DOES NOT DO
 *
 * It does not decide anything. It does not classify a referrer, resolve a
 * channel, or know what a conversion is worth. It reports what happened; the
 * conclusions are drawn later, on the server, where the rules can change and
 * improve all of history rather than only the future.
 */
(function () {
  'use strict';

  // A second copy of the tag on one page would double every number, and that
  // is exactly the kind of thing that happens when a tag manager and a
  // template both include it.
  if (window.__pulse) return;

  // ---------------------------------------------------------------------
  // Configuration
  // ---------------------------------------------------------------------

  // Replaced at build time from properties/<name>.manifest.js. The defaults
  // here are what an unbuilt copy does: nothing, loudly.
  var CONFIG = window.__PULSE_CONFIG__ || {
    property: null,
    endpoint: null,
    conversions: {},
    sections: [],
    scrollMarks: [25, 50, 75, 90],
  };

  if (!CONFIG.property || !CONFIG.endpoint) {
    console.warn('[pulse] unbuilt tag: no property or endpoint');
    return;
  }

  /**
   * Development traffic must not land in production data.
   *
   * One built file serves both, choosing its collector by hostname. The
   * alternative — remembering to rebuild with the right endpoint before each
   * deploy — fails exactly once and then quietly poisons a month of campaign
   * numbers with the developer's own clicking. There is no warning when that
   * happens and no way to unpick it afterwards, because a local pageview looks
   * like any other.
   */
  var isLocal =
    /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(location.hostname) ||
    /\.local$/.test(location.hostname) ||
    location.protocol === 'file:';

  var ENDPOINT = (isLocal && CONFIG.devEndpoint) ? CONFIG.devEndpoint : CONFIG.endpoint;

  // A local page with no dev collector configured stays silent rather than
  // reporting to production.
  if (isLocal && !CONFIG.devEndpoint) {
    console.info('[pulse] local host and no devEndpoint — not tracking');
    return;
  }

  // Must match ALLOWED_PARAMS in the collector. Filtered here as a courtesy —
  // to keep the payload small and the address bar clean — and filtered again
  // on the server, because this copy runs on the visitor's machine and is
  // therefore a suggestion rather than a guarantee.
  var ALLOWED_PARAMS = [
    'gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid', 'ttclid',
    'li_fat_id', 'twclid', 'epik', 'irclickid',
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
    'utm_id', 'pk',
  ];

  // Fifteen seconds, not five.
  //
  // The archive writes one object per REQUEST, not per event, so batching
  // harder cuts R2 operations — the only thing that can actually bill — by
  // roughly two thirds at no analytical cost. Nothing that decides money waits
  // for this timer: conversions, page.leave, section.dwell and vitals all flush
  // on the spot via { now: true }, and the queue also drains when the tab is
  // hidden. What a longer interval risks is a handful of scroll and section
  // events on a hard browser kill, which is a fair trade.
  var FLUSH_MS = 15000;
  var MAX_QUEUE = 25;

  // ---------------------------------------------------------------------
  // Session state
  // ---------------------------------------------------------------------

  function rid() {
    return (
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 10)
    );
  }

  /**
   * The session id is a HINT and is labelled as one all the way to the
   * database. It groups tabs correctly in a way that server-side inactivity
   * inference cannot, which is worth having — but it is browser state, it
   * vanishes when the tab closes, it is absent in private windows that throw
   * on storage access, and it is trivially editable. The authoritative
   * sessions are derived on the server; this exists so the two can be
   * compared, and the rate at which they disagree is itself a measurement.
   */
  function sessionHint() {
    try {
      var k = 'pulse.s';
      var v = sessionStorage.getItem(k);
      if (!v) { v = rid(); sessionStorage.setItem(k, v); isEntry = true; }
      return v;
    } catch (e) {
      // Private windows and blocked storage land here. Entry then reads true
      // on every page, which is wrong but wrong in a visible, explainable
      // direction rather than silently.
      isEntry = true;
      return null;
    }
  }

  /**
   * Events are buffered whether or not the debug panel exists yet.
   *
   * Declared HERE, with the other state, and not down beside the panel that
   * consumes it. `var` hoists the declaration but not the assignment, so a
   * buffer declared at the bottom is `undefined` when the first events fire —
   * and since hudLog runs inside track(), that threw on every boot event and
   * took the rest of initialisation down with it. The symptom was a panel
   * showing an empty log beside a non-zero "sent" counter.
   */
  var hudBuffer = [];
  var HUD_BUFFER_MAX = 60;

  var isEntry = false;

  // Resolved at the top of the file rather than at the bottom where the panel
  // is built: track() runs long before that, and the buffer has to be filling
  // from the very first event.
  var debugOn = (function () {
    try {
      if (/[?&]_pulse=debug/.test(window.location.search)) {
        sessionStorage.setItem('pulse.debug', '1');
        return true;
      }
      return Boolean(sessionStorage.getItem('pulse.debug'));
    } catch (e) {
      return /[?&]_pulse=debug/.test(window.location.search);
    }
  })();

  /**
   * Traffic that knows it is not a patient says so.
   *
   * Anybody with the debug panel open is developing, not booking an
   * appointment, and `?_pulse=test` marks a session deliberately without
   * opening the panel. Both set a flag that rides on every event for the life
   * of the tab.
   *
   * This replaces reconstructing the same fact afterwards from geography and
   * memory, which worked once, on one machine, for as long as the memory
   * lasted. Declared at the moment it is certain, it needs no per-machine
   * state and is correct on a fresh checkout.
   */
  var syntheticOn = (function () {
    try {
      if (/[?&]_pulse=(debug|test)/.test(window.location.search)) {
        sessionStorage.setItem('pulse.synthetic', '1');
        return true;
      }
      return Boolean(sessionStorage.getItem('pulse.synthetic'));
    } catch (e) {
      return debugOn;
    }
  })();

  /**
   * The navigation chain: which view preceded this one, within this tab.
   *
   * Sessions are otherwise reconstructed on the server from timestamp gaps,
   * and that inference fails precisely where journeys get interesting — two
   * open tabs interleave into an order neither visitor ever experienced, and
   * no amount of server-side cleverness can unpick it, because the evidence
   * only exists in the browser.
   *
   * So the tab records it. Like `session_hint`, this is a HINT: sessionStorage
   * is per-tab and disappears when the tab does, so a link opened in a new tab
   * legitimately starts a fresh chain. That is the correct answer, not a gap.
   */
  function navChain(viewId) {
    var chain = { entry: isEntry, seq: 1, from: null, fromPath: null };
    try {
      var raw = sessionStorage.getItem('pulse.nav');
      if (raw) {
        var prev = JSON.parse(raw);
        chain.from = prev.v || null;
        chain.fromPath = prev.p || null;
        chain.seq = (prev.n || 0) + 1;
        chain.entry = false;
      }
      sessionStorage.setItem('pulse.nav', JSON.stringify({
        v: viewId, n: chain.seq, p: window.location.pathname,
      }));
    } catch (e) { /* storage blocked; the chain is simply unavailable */ }
    return chain;
  }

  var S = {
    session: sessionHint(),
    view: rid(),
    lang: document.documentElement.lang === 'ko' ? 'kr' : 'en',
    params: {},
    queue: [],
    once: {},
    sentCount: 0,
    chain: null,
    engagedMs: 0,
    lastTick: Date.now(),
    visible: document.visibilityState === 'visible',
  };

  // ---------------------------------------------------------------------
  // Attribution parameters
  // ---------------------------------------------------------------------

  /**
   * Harvest, then clean the address bar.
   *
   * The strip matters for a reason unrelated to tracking: a visitor who copies
   * the URL to send to their spouse should not be sending a link that
   * reattributes them, and a page whose address carries gclid gets shared,
   * bookmarked and occasionally indexed that way.
   *
   * Harvest first, strip second, and only ever with replaceState — pushState
   * would put a phantom entry in the back button.
   */
  (function readParams() {
    var search = window.location.search;
    if (!search || search.length < 2) return;

    var found = false;
    var usp = new URLSearchParams(search);
    for (var i = 0; i < ALLOWED_PARAMS.length; i++) {
      var k = ALLOWED_PARAMS[i];
      var v = usp.get(k);
      if (v) { S.params[k] = v.slice(0, 200); found = true; }
      usp.delete(k);
    }
    if (!found) return;

    try {
      var rest = usp.toString();
      history.replaceState(
        history.state,
        '',
        window.location.pathname + (rest ? '?' + rest : '') + window.location.hash
      );
    } catch (e) { /* replaceState is blocked in some embedded contexts */ }
  })();

  /**
   * The session's FIRST-TOUCH attribution, remembered for display only.
   *
   * What goes on the wire stays what this page observed: a visitor on the
   * third page of a visit did not arrive there from an ad, and sending the
   * gclid again would say they did. First touch is a conclusion, and
   * conclusions are derived on the server where the rule can change — see
   * v_sessions.
   *
   * But a person staring at the debug panel on page three needs to know the
   * campaign is still attached to the session, and "attrib: none" reads as a
   * broken tag. So it is kept here, shown, and never transmitted.
   */
  var firstTouch = null;
  try {
    var stored = sessionStorage.getItem('pulse.attr');
    if (stored) {
      firstTouch = JSON.parse(stored);
    } else if (Object.keys(S.params).length) {
      firstTouch = S.params;
      sessionStorage.setItem('pulse.attr', JSON.stringify(firstTouch));
    }
  } catch (e) { /* storage blocked; the panel simply shows this page only */ }

  // ---------------------------------------------------------------------
  // Transport
  // ---------------------------------------------------------------------

  function envelope(events) {
    return JSON.stringify({
      p: CONFIG.property,
      s: S.session,
      v: S.view,
      l: S.lang,
      u: window.location.pathname,
      q: S.params,
      syn: syntheticOn ? 1 : 0,
      r: document.referrer || null,
      e: events,
    });
  }

  /**
   * fetch with keepalive first, sendBeacon second.
   *
   * Both survive the page going away, which is the whole requirement — the
   * most valuable event on this site fires as the browser is handing off to
   * the dialler. fetch is preferred because credentials and headers are
   * explicit: sendBeacon's cookie behaviour across origins is subtle enough
   * that relying on it is how a visitor cookie quietly stops being sent.
   */
  function send(events) {
    if (!events.length) return;
    var body = envelope(events);

    try {
      if (window.fetch) {
        window.fetch(ENDPOINT + '/e', {
          method: 'POST',
          body: body,
          keepalive: true,
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          mode: 'cors',
        }).catch(noop);
        return;
      }
    } catch (e) { /* fall through */ }

    try {
      navigator.sendBeacon(ENDPOINT + '/e', body);
    } catch (e) { /* nothing left to try; the event is lost */ }
  }

  function noop() {}

  function flush() {
    if (!S.queue.length) return;
    var batch = S.queue;
    S.queue = [];
    S.sentCount += batch.length;
    send(batch);
  }

  /**
   * `d` is a free-form bag and is meant to be used generously. Storage is
   * cheap, a question you did not record is expensive, and anything in here
   * can be promoted to a real column later by replaying the archive.
   */
  function track(name, d, opts) {
    // Settle engaged time BEFORE the caller reads it.
    //
    // The accumulator used to advance only on the five-second flush and on
    // visibility changes, so anything happening in the first five seconds
    // recorded atMs: 0 — including most conversions, since a visitor who
    // arrives knowing they want to call taps almost immediately. The field
    // meant to say "how long they engaged before converting" was reading zero
    // for precisely the visitors it was most interesting about.
    tick();

    var e = { n: name, t: Date.now() };
    if (d) e.d = d;
    S.queue.push(e);

    // The debug panel must never be able to break the thing it is debugging.
    // It runs inside track(), so an exception here would abort the caller
    // mid-initialisation — which is exactly what a hoisting mistake in it did.
    try { hudLog(name, d); } catch (err) {
      if (window.console) console.warn('[pulse] debug panel error', err);
    }

    if ((opts && opts.now) || S.queue.length >= MAX_QUEUE) flush();
  }

  /** Fires at most once per page view. Scroll marks, section reveals, etc. */
  function once(key, fn) {
    if (S.once[key]) return;
    S.once[key] = 1;
    fn();
  }

  window.__pulse = { track: track, flush: flush, state: S };

  // ---------------------------------------------------------------------
  // Page view and engaged time
  // ---------------------------------------------------------------------

  var nav = performance.getEntriesByType
    ? performance.getEntriesByType('navigation')[0]
    : null;

  var chain = navChain(S.view);
  S.chain = chain;

  track('page.view', {
    // Where this page sits in the visitor's path through the site. `entry`
    // is what the browser knows and the server can only guess at; `from`
    // chains views together deterministically, which is what makes a journey
    // across pages reconstructable rather than inferred.
    entry: chain.entry,
    seq: chain.seq,
    from: chain.from,
    fromPath: chain.fromPath,
    // Context that is cheap to collect and impossible to reconstruct later.
    // Viewport and font scale in particular: an older visitor reading at 200%
    // sees a different page than the one the layout was designed against, and
    // for a pain clinic that is a meaningful share of the audience rather than
    // an edge case.
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    fontScale: fontScale(),
    reducedMotion: matchMediaSafe('(prefers-reduced-motion: reduce)'),
    darkMode: matchMediaSafe('(prefers-color-scheme: dark)'),
    conn: (navigator.connection || {}).effectiveType || null,
    navType: nav ? nav.type : null,
    title: document.title.slice(0, 120),
  });

  function fontScale() {
    try {
      var probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;visibility:hidden;font-size:1rem';
      document.documentElement.appendChild(probe);
      var px = parseFloat(getComputedStyle(probe).fontSize);
      probe.remove();
      return Math.round((px / 16) * 100) / 100;
    } catch (e) { return null; }
  }

  function matchMediaSafe(q) {
    try { return window.matchMedia(q).matches; } catch (e) { return null; }
  }

  /**
   * Engaged time, not wall-clock.
   *
   * Wall-clock time on page counts the twenty minutes a tab spent in the
   * background while someone made lunch. Only time with the document actually
   * visible is accumulated, which is the number that means anything when
   * comparing how two landing pages hold attention.
   */
  // Declared as a function statement rather than assigned to a var, so it is
  // hoisted and can be called from track() above, which runs earlier.
  function tick() {
    var now = Date.now();
    if (S.visible) S.engagedMs += now - S.lastTick;
    S.lastTick = now;
  }

  /**
   * Visibility changes are a FLUSH TRIGGER, not an event.
   *
   * They used to be both, and the first real day of production data showed
   * what that costs: 961 page.hide and 904 page.show rows against 61
   * pageviews. Browsers fire visibilitychange far more than a person changes
   * their mind — every tab switch, every app switch on a phone, every window
   * occlusion — and each one was writing two rows and forcing an immediate
   * flush, which is one HTTP request and one archive object apiece. The
   * archive ended up holding about two events per object.
   *
   * None of it was worth keeping. Engaged time already rides on every event
   * as `atMs` and is reported in full by page.leave; the hide/show pair added
   * no fact that was not already recorded.
   *
   * The flush stays, because a page going away is exactly when the queue must
   * drain — but throttled, so a window flapping in and out of focus cannot
   * turn one visit into fifty requests.
   */
  var lastHideFlush = 0;
  var HIDE_FLUSH_MIN_MS = 10000;

  document.addEventListener('visibilitychange', function () {
    tick();
    S.visible = document.visibilityState === 'visible';
    if (S.visible) return;

    var now = Date.now();
    if (now - lastHideFlush >= HIDE_FLUSH_MIN_MS) {
      lastHideFlush = now;
      flush();
    }
  });

  window.addEventListener('pagehide', function () {
    tick();
    track('page.leave', { engagedMs: S.engagedMs, maxScroll: maxScroll }, { now: true });
  });

  setInterval(function () { tick(); flush(); }, FLUSH_MS);

  // ---------------------------------------------------------------------
  // Scroll depth
  // ---------------------------------------------------------------------

  var maxScroll = 0;
  var scrollQueued = false;

  window.addEventListener('scroll', function () {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(function () {
      scrollQueued = false;
      var doc = document.documentElement;
      var scrollable = doc.scrollHeight - window.innerHeight;
      if (scrollable <= 0) return;

      var pct = Math.round((window.scrollY / scrollable) * 100);
      if (pct <= maxScroll) return;
      maxScroll = pct;

      for (var i = 0; i < CONFIG.scrollMarks.length; i++) {
        var mark = CONFIG.scrollMarks[i];
        if (pct >= mark) {
          (function (m) {
            once('scroll:' + m, function () {
              // Time-to-mark, not just the mark. Reaching 75% in four seconds
              // is a reader skimming past; reaching it in four minutes is one
              // who read the page.
              track('scroll.depth', { pct: m, engagedMs: S.engagedMs });
            });
          })(mark);
        }
      }
    });
  }, { passive: true });

  // ---------------------------------------------------------------------
  // Section dwell
  // ---------------------------------------------------------------------

  /**
   * Which blocks were actually on screen, and for how long, before the
   * conversion. This is the measurement that tells you which part of the page
   * does the persuading, and therefore what the ad creative should be about.
   *
   * Opt-in per element via `data-pulse-section="name"`, so the page decides
   * what is worth measuring rather than the tag guessing.
   */
  if (window.IntersectionObserver) {
    var dwell = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var name = entry.target.getAttribute('data-pulse-section');
        if (!name) return;

        if (entry.isIntersecting) {
          dwell[name] = dwell[name] || { enteredAt: 0, totalMs: 0, views: 0 };
          dwell[name].enteredAt = Date.now();
          dwell[name].views++;
          once('section:' + name, function () {
            track('section.view', { section: name, atMs: S.engagedMs });
          });
        } else if (dwell[name] && dwell[name].enteredAt) {
          dwell[name].totalMs += Date.now() - dwell[name].enteredAt;
          dwell[name].enteredAt = 0;
        }
      });
    }, { threshold: 0.5 });

    document.querySelectorAll('[data-pulse-section]').forEach(function (el) {
      io.observe(el);
    });

    window.addEventListener('pagehide', function () {
      var out = {};
      for (var name in dwell) {
        var d = dwell[name];
        if (d.enteredAt) d.totalMs += Date.now() - d.enteredAt;
        out[name] = Math.round(d.totalMs);
      }
      if (Object.keys(out).length) track('section.dwell', out, { now: true });
    });
  }

  // ---------------------------------------------------------------------
  // Conversions
  // ---------------------------------------------------------------------

  /**
   * Declarative binding. The page marks an element and the tag reports it:
   *
   *     <a href="tel:..." data-pulse="lead.call">
   *
   * No selectors compiled into the tag, which is what keeps this file free of
   * any particular business. Bound on the document rather than per-element so
   * that markup rendered after boot still works.
   */
  /**
   * Some actions are named by their URL scheme, not by the page.
   *
   * A `tel:` link is a phone-call intent in any business on earth, so the tag
   * can name it without knowing what the business is — the manifest supplies
   * the name it prefers. This used to be a fallback with a DIFFERENT name
   * (`intent.tel`) for links nobody had tagged, which meant the event name
   * recorded whether someone remembered an attribute rather than what the
   * visitor did. Every query then had to union two names, and forgetting to
   * silently undercounted conversions — a newly added phone link would just
   * quietly stop appearing in reports.
   *
   * A declared name still wins, so a page that deliberately wants something
   * else gets it. The difference is recorded as `declared` instead of as a
   * second event name.
   */
  function schemeName(href) {
    var schemes = CONFIG.schemes || {};
    if (/^tel:/i.test(href)) return schemes['tel:'] || 'tel.click';
    if (/^mailto:/i.test(href)) return schemes['mailto:'] || 'mailto.click';
    return null;
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-pulse]') : null;
    var link = ev.target.closest ? ev.target.closest('a[href]') : null;
    var linkHref = link ? (link.getAttribute('href') || '') : '';
    var canonical = schemeName(linkHref);

    if (el || canonical) {
      var name = (el && el.getAttribute('data-pulse')) || canonical;
      var node = el || link;
      track(name, {
        // Was this element LABELLED by the site at all — either with a name or
        // with a place. Some links cannot be given a name in the markup
        // because their destination is data-driven and may or may not be a
        // phone number; those carry a place only and let the URL scheme name
        // them. They are still labelled, and flagging them as undeclared
        // would cry wolf on the one signal that is supposed to mean "somebody
        // added a link and forgot".
        declared: Boolean(
          (el && el.getAttribute('data-pulse')) || node.getAttribute('data-pulse-place')
        ),
        text: (node.textContent || '').trim().slice(0, 60),
        href: node.getAttribute('href') || null,
        // WHICH of several identical conversion surfaces was used. A page
        // carries the same phone number in a header, a sticky bar, a hero
        // button and a footer, and they are not interchangeable: knowing that
        // the sticky bar does most of the work, or none of it, is directly
        // actionable in a way that a single merged total never is.
        place: node.getAttribute('data-pulse-place') || null,
        section: nearestSection(node),
        atMs: S.engagedMs,
        scroll: maxScroll,
      }, { now: true });
      return;
    }

    // Outbound links nobody thought to tag. Unlike tel: and mailto:, the tag
    // cannot name these: that a particular host is a map, a booking partner
    // or a directory is business knowledge, and this file must not hold any.
    if (!link) return;
    if (/^https?:/i.test(linkHref) && link.hostname !== window.location.hostname) {
      track('outbound.click', {
        host: link.hostname,
        place: link.getAttribute('data-pulse-place') || null,
        section: nearestSection(link),
        atMs: S.engagedMs,
      });
    }
  }, true);

  function nearestSection(el) {
    var s = el.closest ? el.closest('[data-pulse-section]') : null;
    return s ? s.getAttribute('data-pulse-section') : null;
  }

  /**
   * The desktop conversion nobody instruments.
   *
   * A phone number is a link you tap on a phone and a string you copy on a
   * desktop. Counting only tel: clicks systematically undercounts desktop
   * intent, and a report built on that will tell you desktop does not convert
   * and to move the budget to mobile — which would be a conclusion drawn
   * entirely from an instrumentation gap.
   *
   * Only the shape is recorded: how many digits were copied, never the
   * selection itself.
   */
  document.addEventListener('copy', function () {
    var text = '';
    try { text = String(window.getSelection() || ''); } catch (e) { return; }
    if (!text) return;

    var digits = text.replace(/\D/g, '');
    if (digits.length >= 10 && digits.length <= 15) {
      track('intent.copy_phone', { digits: digits.length, atMs: S.engagedMs });
    }
  });

  /**
   * Language switching.
   *
   * Someone landing on a Korean page from an English ad and immediately
   * switching is a targeting failure. It is invisible in any per-page report,
   * because both pages look like ordinary views, and it is the single most
   * actionable signal a bilingual site can collect about its own ad buying.
   */
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a || a.hostname !== window.location.hostname) return;

    var toKr = a.pathname.indexOf('/kr') === 0;
    var fromKr = S.lang === 'kr';
    if (toKr !== fromKr) {
      track('lang.switch', { from: S.lang, to: toKr ? 'kr' : 'en', atMs: S.engagedMs });
    }
  }, true);

  // ---------------------------------------------------------------------
  // Web vitals
  // ---------------------------------------------------------------------

  /**
   * Collected here rather than in a separate tool for one reason: correlated
   * with campaign. A slow landing page does not fail evenly — it fails hardest
   * on the cheap mobile traffic a broad campaign buys, and that is invisible
   * when speed lives in one dashboard and conversion in another.
   */
  if (window.PerformanceObserver) {
    if (nav) {
      track('perf.nav', {
        ttfb: Math.round(nav.responseStart),
        dom: Math.round(nav.domContentLoadedEventEnd),
        load: Math.round(nav.loadEventEnd) || null,
      });
    }

    // Declared before the observers that assign them. PerformanceObserver
    // callbacks are asynchronous so hoisting would have covered it, but a
    // variable initialised after the code that writes to it is a trap for
    // whoever edits this next.
    var cls = 0;
    var lcp = null;

    observe('largest-contentful-paint', function (entries) {
      var last = entries[entries.length - 1];
      if (last) lcp = Math.round(last.startTime);
    });

    observe('layout-shift', function (entries) {
      entries.forEach(function (e) { if (!e.hadRecentInput) cls += e.value; });
    });

    window.addEventListener('pagehide', function () {
      track('perf.vitals', { lcp: lcp, cls: Math.round(cls * 1000) / 1000 }, { now: true });
    });
  }

  function observe(type, cb) {
    try {
      new PerformanceObserver(function (list) { cb(list.getEntries()); })
        .observe({ type: type, buffered: true });
    } catch (e) { /* unsupported entry type */ }
  }

  // ---------------------------------------------------------------------
  // Debug HUD
  // ---------------------------------------------------------------------

  /**
   * `?_pulse=debug` puts a live panel in the corner of the page.
   *
   * This exists for the check before a campaign starts spending, and the first
   * version of it was not good enough for that: it streamed event names and
   * nothing else, so the questions you actually have at eleven at night — am I
   * pointed at the dev collector or the real one, did the gclid survive the
   * redirect, is this being counted as a new session, did that phone link
   * actually carry its attribute — all still needed a console and a database.
   *
   * So the panel leads with state and keeps the stream underneath. The one
   * line that matters most is the endpoint badge: a page reporting to PROD
   * from a laptop is the single most expensive mistake available here, and it
   * is invisible in an event stream.
   *
   * textContent everywhere and never innerHTML. This renders referrers, URLs
   * and page text, all of which are attacker-controlled; an HTML-rendering
   * debug panel is reflected XSS you built on purpose.
   */
  var hud = null;
  var hudLogEl = null;
  var hudStatusEl = null;



  function row(parent, label, value, tone) {
    var line = document.createElement('div');
    line.style.cssText = 'display:flex;gap:6px;padding:1px 0';
    var k = document.createElement('span');
    k.textContent = label;
    k.style.cssText = 'color:#7a7a7a;flex:0 0 62px';
    var v = document.createElement('span');
    v.textContent = value == null || value === '' ? '—' : String(value);
    v.style.cssText = 'color:' + (tone || '#ddd') + ';word-break:break-all';
    line.appendChild(k); line.appendChild(v);
    parent.appendChild(line);
    return line;
  }

  function renderStatus() {
    if (!hudStatusEl) return;
    hudStatusEl.textContent = '';

    var isDev = ENDPOINT === CONFIG.devEndpoint;
    row(hudStatusEl, 'endpoint', (isDev ? 'DEV  ' : 'PROD ') + ENDPOINT,
        isDev ? '#7fd1ff' : '#ff9d5c');
    row(hudStatusEl, 'property', CONFIG.property + '  ·  lang ' + S.lang);
    row(hudStatusEl, 'sess id', S.session);
    row(hudStatusEl, 'view id', S.view);

    if (S.chain) {
      row(hudStatusEl, 'entry',
          (S.chain.entry ? 'yes' : 'no') + '  ·  seq ' + S.chain.seq,
          S.chain.entry ? '#8ae28a' : '#ddd');
      row(hudStatusEl, 'from', S.chain.fromPath);
    }

    function fmt(o) {
      var k = Object.keys(o || {});
      return k.length ? k.map(function (x) { return x + '=' + o[x]; }).join('  ') : null;
    }
    var onPage = fmt(S.params);
    var atStart = fmt(firstTouch);
    row(hudStatusEl, 'this page', onPage || 'none', onPage ? '#e8d07a' : '#7a7a7a');
    // Shown separately because they answer different questions: whether THIS
    // request carried attribution, and whether the SESSION has any at all.
    row(hudStatusEl, 'session', atStart || 'none', atStart ? '#e8d07a' : '#7a7a7a');
    row(hudStatusEl, 'referrer', document.referrer || 'none');
    row(hudStatusEl, 'engaged',
        (S.engagedMs / 1000).toFixed(1) + 's  ·  scroll ' + maxScroll + '%' +
        (S.visible ? '' : '  ·  HIDDEN'));
    row(hudStatusEl, 'events', S.sentCount + ' sent  ·  ' + S.queue.length + ' queued');
  }

  function hudLog(name, d) {
    hudBuffer.unshift([name, d]);
    while (hudBuffer.length > HUD_BUFFER_MAX) hudBuffer.pop();
    if (!hudLogEl) return;
    renderLine(name, d);
    renderStatus();
  }

  function renderLine(name, d) {
    var line = document.createElement('div');
    line.style.cssText = 'padding:2px 0;border-top:1px solid #262626';

    var t = document.createElement('strong');
    t.textContent = name;
    // A conversion that arrived WITHOUT its data-pulse attribute is the thing
    // this panel most needs to shout about: it still counts, but it means a
    // link was added to the site and nobody wired it up.
    var undeclared = d && d.declared === false;
    t.style.color = undeclared ? '#ff6b6b' : (/^lead\./.test(name) ? '#8ae28a' : '#7fd1ff');
    line.appendChild(t);

    if (undeclared) {
      var warn = document.createElement('span');
      warn.textContent = ' UNDECLARED';
      warn.style.cssText = 'color:#ff6b6b;font-weight:700';
      line.appendChild(warn);
    }

    if (d) {
      var body = document.createElement('div');
      body.textContent = JSON.stringify(d);
      body.style.cssText = 'color:#9a9a9a;padding-left:4px';
      line.appendChild(body);
    }

    hudLogEl.insertBefore(line, hudLogEl.firstChild);
    while (hudLogEl.children.length > HUD_BUFFER_MAX) {
      hudLogEl.removeChild(hudLogEl.lastChild);
    }
  }

  function buildHud() {
    hud = document.createElement('div');
    hud.setAttribute('role', 'log');
    hud.style.cssText =
      'position:fixed;right:8px;bottom:8px;z-index:2147483647;width:min(360px,92vw);' +
      'background:#0d0d0d;color:#ddd;font:11px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;' +
      'border-radius:8px;box-shadow:0 6px 28px rgba(0,0,0,.55);overflow:hidden';

    var head = document.createElement('button');
    head.type = 'button';
    head.textContent = 'pulse · ' + CONFIG.property + ' · click to collapse';
    head.style.cssText =
      'all:unset;display:block;width:100%;box-sizing:border-box;padding:6px 8px;' +
      'background:#1a1a1a;color:#7fd1ff;cursor:pointer;font:inherit;font-weight:700';

    var bodyEl = document.createElement('div');

    hudStatusEl = document.createElement('div');
    hudStatusEl.style.cssText = 'padding:6px 8px;background:#121212';

    hudLogEl = document.createElement('div');
    hudLogEl.style.cssText = 'padding:2px 8px 8px;max-height:34vh;overflow:auto';

    bodyEl.appendChild(hudStatusEl);
    bodyEl.appendChild(hudLogEl);
    hud.appendChild(head);
    hud.appendChild(bodyEl);

    // Collapsed state survives navigation, because the panel is most useful
    // while walking several pages and re-collapsing it on each one is how a
    // debug tool gets turned off and left off.
    try {
      if (sessionStorage.getItem('pulse.debug.collapsed') === '1') bodyEl.hidden = true;
    } catch (e) {}

    head.addEventListener('click', function () {
      bodyEl.hidden = !bodyEl.hidden;
      try {
        sessionStorage.setItem('pulse.debug.collapsed', bodyEl.hidden ? '1' : '0');
      } catch (e) {}
    });

    document.body.appendChild(hud);

    // Replay everything that happened before the panel existed. page.view,
    // perf.nav and the first section views all fire during boot, which is
    // before DOMContentLoaded and therefore before this runs — and they are
    // the events you most want to see. Oldest rendered last, so the newest
    // stays on top.
    for (var i = hudBuffer.length - 1; i >= 0; i--) {
      renderLine(hudBuffer[i][0], hudBuffer[i][1]);
    }

    renderStatus();
    setInterval(renderStatus, 500);
  }

  if (debugOn) {
    if (document.body) buildHud();
    else document.addEventListener('DOMContentLoaded', buildHud);
  }
})();
