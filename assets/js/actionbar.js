/**
 * Sticky action bar behaviour.
 *
 * 1. Publishes the bar's real height as `--actionbar-h` so the page can
 *    reserve exactly the right amount of space. Measuring rather than
 *    hard-coding is what keeps this correct when the user has bumped their
 *    font size, when the address wraps to another line, or when the bar
 *    collapses.
 * 2. Collapses the bar to just its buttons while the reader is scrolling
 *    down, and restores it when they scroll back up, reach the top, or reach
 *    the bottom. The phone and directions buttons never go away.
 */
(function () {
  var bar = document.getElementById('actionbar');
  if (!bar) return;

  var root = document.documentElement;

  function publishHeight() {
    // getBoundingClientRect, not offsetHeight: offsetHeight rounds to a whole
    // pixel, and the bar's height is fractional and animated. Rounding up by
    // half a pixel leaves the reserved strip taller than the bar itself.
    root.style.setProperty(
      '--actionbar-h',
      bar.getBoundingClientRect().height + 'px'
    );
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(publishHeight).observe(bar);
  } else {
    window.addEventListener('resize', publishHeight);
  }
  publishHeight();

  // Only collapse where the bar actually shows.
  var mq = window.matchMedia('(max-width: 62.4375em)');

  var lastY = window.scrollY;
  var ticking = false;
  // Enough travel to be a deliberate scroll, not a thumb wobble.
  var THRESHOLD = 8;
  var ENGAGE_AFTER = 140;

  // Held compact for as long as the burger sheet is out, whatever the scroll
  // is doing. See the nav:toggle listener below.
  var navOpen = false;

  function update() {
    ticking = false;
    if (navOpen) return;
    if (!mq.matches) {
      bar.classList.remove('is-compact');
      return;
    }

    var y = window.scrollY;
    var atTop = y < ENGAGE_AFTER;
    var atBottom =
      window.innerHeight + y >= document.documentElement.scrollHeight - 4;
    var delta = y - lastY;

    // At the very bottom the bar stops being an overlay and becomes the
    // page's own bottom edge, so its hairline reads as a seam between two
    // navy blocks rather than as the footer's edge. See components.css.
    bar.classList.toggle('is-at-bottom', atBottom);

    if (atTop || atBottom) {
      bar.classList.remove('is-compact');
    } else if (delta > THRESHOLD) {
      bar.classList.add('is-compact');
    } else if (delta < -THRESHOLD) {
      bar.classList.remove('is-compact');
    }

    if (Math.abs(delta) > THRESHOLD) lastY = y;
  }

  window.addEventListener(
    'scroll',
    function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    },
    { passive: true }
  );

  mq.addEventListener
    ? mq.addEventListener('change', update)
    : mq.addListener(update);

  /* ---------------------------------------------------------------------
     Collapse while the burger sheet is open
     The sheet covers the page but not this bar, and expanded it eats the
     bottom of the menu — the sheet already reserves --actionbar-h for it, so
     the taller the bar the fewer rows are reachable. It goes compact the
     moment the menu opens, from whatever state it was in, and returns to
     exactly that state on close rather than to whatever the scroll position
     would imply: the reader did not scroll, they opened a menu, so nothing
     about the bar should have changed by the time they close it again.
     ------------------------------------------------------------------- */
  var wasCompact = false;

  document.addEventListener('nav:toggle', function (e) {
    var open = e.detail && e.detail.open;
    if (open) {
      wasCompact = bar.classList.contains('is-compact');
      navOpen = true;
      bar.classList.add('is-compact');
    } else {
      navOpen = false;
      bar.classList.toggle('is-compact', wasCompact);
      // The page may have moved under the sheet. Re-baseline so the next
      // scroll is measured from here and not read as one huge delta.
      lastY = window.scrollY;
    }
  });

  /* ---------------------------------------------------------------------
     Blend into the static footer
     When the dark footer scrolls into view the bar stops being an overlay on
     light page content, so it takes the footer's colours and reads as part of
     it rather than a slab sitting on top.
     ------------------------------------------------------------------- */
  var siteFooter = document.getElementById('footer');
  if (siteFooter && 'IntersectionObserver' in window) {
    new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          bar.classList.toggle('is-on-footer', e.isIntersecting);
        });
      },
      // Fire as the footer reaches the bar, not the bottom of the viewport.
      { rootMargin: '0px 0px -' + Math.round(bar.offsetHeight) + 'px 0px' }
    ).observe(siteFooter);
  }

  /* ---------------------------------------------------------------------
     Tuck mobile sticky bar away while the user is inside #callback-form
     Prevents showing a redundant "Request a Callback" sticky bar over
     the very form the visitor is currently reading or typing into.
     ------------------------------------------------------------------- */
  var cbSection = document.getElementById('callback-form');
  if (cbSection) {
    var cbVisible = false;
    var cbFocused = false;
    var syncObscured = function () {
      bar.classList.toggle('is-form-obscured', mq.matches && (cbVisible || cbFocused));
    };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(
        function (entries) {
          entries.forEach(function (e) {
            cbVisible = e.isIntersecting;
            syncObscured();
          });
        },
        { threshold: 0.25 }
      ).observe(cbSection);
    }
    cbSection.addEventListener('focusin', function () {
      cbFocused = true;
      syncObscured();
    });
    cbSection.addEventListener('focusout', function () {
      setTimeout(function () {
        cbFocused = cbSection.contains(document.activeElement);
        syncObscured();
      }, 60);
    });
  }

  /* ---------------------------------------------------------------------
     "Open now" indicator
     Opening hours are Eastern Time, but the visitor's clock may be anywhere.
     Intl with an explicit timeZone reads the current wall-clock time in New
     York regardless of where the device is, and handles DST on its own — so
     this needs no server.
     ------------------------------------------------------------------- */
  var dot = bar.querySelector('[data-open-dot]');

  var OPEN_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  // Official hours (live green dot & Open/Closed status copy): Mon-Fri 09:00 - 17:30 ET
  var OPEN_FROM = 9 * 60;          // 09:00
  var OPEN_UNTIL = 17 * 60 + 30;   // 17:30
  // Lenient Call-Primary CTA window: Mon-Fri 08:00 - 19:00 ET (keeps Call
  // primary during morning/evening shoulder hours while status labels stay
  // strictly honest about 9:00 AM - 5:30 PM ET office hours).
  var CALL_FROM = 8 * 60;          // 08:00
  var CALL_UNTIL = 19 * 60;        // 19:00

  function getNewYorkWindow() {
    var parts;
    try {
      parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(new Date());
    } catch (err) {
      // No Intl time zone support: say nothing rather than guess wrong.
      return null;
    }
    var find = function (type) {
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === type) return parts[i].value;
      }
      return null;
    };
    var day = find('weekday');
    var minutes = parseInt(find('hour'), 10) * 60 + parseInt(find('minute'), 10);
    if (OPEN_DAYS.indexOf(day) === -1) {
      return { officialOpen: false, callPrimary: false };
    }
    return {
      officialOpen: minutes >= OPEN_FROM && minutes < OPEN_UNTIL,
      callPrimary: minutes >= CALL_FROM && minutes < CALL_UNTIL
    };
  }

  function getForcedHoursState() {
    try {
      var q = new URLSearchParams(window.location.search).get('hours');
      if (q === 'open') return { officialOpen: true, callPrimary: true };
      if (q === 'closed') return { officialOpen: false, callPrimary: false };
    } catch (e) {}
    return null;
  }

  function inferTopicFromPath(pathname) {
    var p = (pathname || '').toLowerCase();
    if (/car-accident|pip|whiplash|concussion|crash|collision|airbag|rear-end/.test(p)) {
      return 'car-accident';
    }
    if (/emg|sciatica|disc|stenosis|radiculopathy|neuropathy|carpal|cubital|epidural|nerve|neck|back|spine|spondylosis/.test(p)) {
      return 'spine-nerve';
    }
    if (/knee|shoulder|rotator|frozen-shoulder|hip|foot|ankle|plantar|achilles|prp|joint|tendon|elbow|wrist|bursitis|meniscus|arthritis/.test(p)) {
      return 'joint-sports';
    }
    return '';
  }

  function decorateCallbackHref(baseHref) {
    if (!baseHref || baseHref.indexOf('#callback-form') === -1) return baseHref;
    var path = window.location.pathname || '/';
    // If already on /contact/ or /kr/contact/, just jump cleanly in-page
    if (/^\/(kr\/)?contact\/?$/.test(path)) return '#callback-form';
    var parts = baseHref.split('#');
    var topic = inferTopicFromPath(path);
    var qs = [];
    if (topic) qs.push('topic=' + encodeURIComponent(topic));
    qs.push('from=' + encodeURIComponent(path));
    return parts[0] + '?' + qs.join('&') + '#' + parts[1];
  }

  function refreshOpenState() {
    var state = getForcedHoursState() || getNewYorkWindow();

    if (state === null) {
      if (dot) dot.hidden = true;
      return;
    }

    var officialOpen = state.officialOpen;
    var callPrimary = state.callPrimary;

    root.setAttribute('data-clinic-status', callPrimary ? 'open' : 'closed');
    if (dot) dot.hidden = !officialOpen;

    // 1. Mobile sticky actionbar CTA, icon swap & after-hours compact call button
    var barCta = bar.querySelector('[data-bar-cta]');
    var barCtaText = bar.querySelector('[data-bar-cta-text]');
    var barHours = bar.querySelector('[data-bar-hours-text]');
    var barIconOpen = bar.querySelector('[data-bar-icon-open]');
    var barIconClosed = bar.querySelector('[data-bar-icon-closed]');
    var barCallAlt = bar.querySelector('[data-bar-call-alt]');
    if (barCta && barCtaText) {
      var barHref = callPrimary
        ? barCta.getAttribute('data-open-href')
        : decorateCallbackHref(barCta.getAttribute('data-closed-href'));
      barCta.setAttribute('href', barHref);
      barCta.setAttribute('aria-label', barCta.getAttribute(callPrimary ? 'data-open-aria' : 'data-closed-aria'));
      barCta.setAttribute('data-pulse', callPrimary ? 'lead.call' : 'lead.callback_cta');
      barCtaText.textContent = barCta.getAttribute(callPrimary ? 'data-open-text' : 'data-closed-text');
    }
    if (barIconOpen) {
      if (callPrimary) barIconOpen.removeAttribute('hidden');
      else barIconOpen.setAttribute('hidden', '');
    }
    if (barIconClosed) {
      if (callPrimary) barIconClosed.setAttribute('hidden', '');
      else barIconClosed.removeAttribute('hidden');
    }
    if (barCallAlt) {
      if (callPrimary) barCallAlt.setAttribute('hidden', '');
      else barCallAlt.removeAttribute('hidden');
    }
    if (barHours) {
      barHours.textContent = barHours.getAttribute(officialOpen ? 'data-open-hours' : 'data-closed-hours');
    }

    // 2. Desktop header CTA
    var headerCta = document.querySelector('[data-header-cta]');
    if (headerCta) {
      var hTitle = headerCta.querySelector('[data-header-cta-title]');
      var hSub = headerCta.querySelector('[data-header-cta-sub]');
      var hHref = callPrimary
        ? headerCta.getAttribute('data-open-href')
        : decorateCallbackHref(headerCta.getAttribute('data-closed-href'));
      headerCta.setAttribute('href', hHref);
      headerCta.setAttribute('data-pulse', callPrimary ? 'lead.call' : 'lead.callback_cta');
      if (hTitle) hTitle.textContent = headerCta.getAttribute(callPrimary ? 'data-open-title' : 'data-closed-title');
      if (hSub) hSub.textContent = headerCta.getAttribute(officialOpen ? 'data-open-sub' : 'data-closed-sub');
    }

    // 3. Dynamic button priority across CTA bands, Contact, and Tool groups
    document.querySelectorAll('[data-hours-swap]').forEach(function (swapGroup) {
      var tone = swapGroup.getAttribute('data-hours-swap') || 'light';
      var callBtn = swapGroup.querySelector('[data-role="call"]');
      var cbBtn = swapGroup.querySelector('[data-role="callback"]');
      if (cbBtn) {
        var rawCb = cbBtn.getAttribute('data-base-href') || cbBtn.getAttribute('href');
        if (!cbBtn.getAttribute('data-base-href')) cbBtn.setAttribute('data-base-href', rawCb);
        cbBtn.setAttribute('href', decorateCallbackHref(rawCb));
      }
      if (callBtn && cbBtn) {
        if (tone === 'dark') {
          callBtn.classList.toggle('button--on-dark', callPrimary);
          callBtn.classList.toggle('button--on-dark-quiet', !callPrimary);
          cbBtn.classList.toggle('button--on-dark', !callPrimary);
          cbBtn.classList.toggle('button--on-dark-quiet', callPrimary);
        } else {
          callBtn.classList.toggle('button--ghost', !callPrimary);
          cbBtn.classList.toggle('button--ghost', callPrimary);
        }
        if (callPrimary) {
          if (swapGroup.firstElementChild !== callBtn) {
            swapGroup.insertBefore(callBtn, cbBtn);
          }
        } else {
          if (swapGroup.firstElementChild !== cbBtn) {
            swapGroup.insertBefore(cbBtn, callBtn);
          }
        }
      }
    });

    // 4. Single-button hero CTAs (Homepage hero, Flagship/Editorial detail heroes)
    document.querySelectorAll('[data-hours-single]').forEach(function (btn) {
      var href = callPrimary
        ? btn.getAttribute('data-open-href')
        : decorateCallbackHref(btn.getAttribute('data-closed-href'));
      btn.setAttribute('href', href);
      btn.setAttribute('data-pulse', callPrimary ? 'lead.call' : 'lead.callback_cta');
      var lbl = btn.querySelector('[data-hours-label]');
      if (lbl) {
        lbl.textContent = btn.getAttribute(callPrimary ? 'data-open-text' : 'data-closed-text');
      }
      var ico = btn.querySelector('[data-hours-icon]');
      if (ico) {
        ico.hidden = !callPrimary;
      }
    });

    var statusLine = document.querySelector('[data-contact-status]');
    if (statusLine) {
      statusLine.classList.toggle('is-open', officialOpen);
      var statusText = statusLine.querySelector('[data-contact-status-text]');
      if (statusText) {
        statusText.textContent = statusLine.getAttribute(officialOpen ? 'data-open-msg' : 'data-closed-msg');
      }
    }
  }

  refreshOpenState();
  // Catch the transition across an opening or closing time on a page left open.
  setInterval(refreshOpenState, 60000);
})();
