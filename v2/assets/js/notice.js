/**
 * The announcement band — both placements.
 *
 * Two unrelated jobs in one file because they are one component:
 *   1. the in-page banner's sheen, started when it reaches the viewport;
 *   2. the header strip's dismissal.
 *
 * --- 1. Sheen ---------------------------------------------------------------
 *
 * The highlight sweep is CSS and starts paused (see .banner[data-banner-sheen]
 * in components.css). It used to run on a plain delay, which is right for the
 * strip — that is on screen at first paint — and wrong for a band sitting
 * several screens down a page: the animation played to an empty room and was
 * over before the reader arrived.
 *
 * Released once and then forgotten. A sweep that replays every time the band
 * scrolls back into view is a blinking advertisement, which is the opposite of
 * what it is for.
 *
 * --- 2. Dismissal -----------------------------------------------------------
 *
 * Dismissal only. Everything the strip does on the way in is CSS — it is in
 * the layout from the first paint, so there is nothing here to reveal — and
 * the "was this already closed?" check runs inline in header.html, where it
 * is guaranteed to happen before the strip can flash on screen.
 *
 * Closing animates the strip's own height to zero. nav.js has a
 * ResizeObserver on the header stack, so --header-h tracks that collapse and
 * the page slides up with it rather than snapping when the node goes.
 */
(function () {
  var bands = document.querySelectorAll('[data-banner-sheen]');

  if (bands.length && typeof IntersectionObserver === 'function') {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-seen');
        seen.unobserve(entry.target);
      });
    // Most of the band has to be in view, not one pixel of its top edge —
    // otherwise the sweep starts while it is still a sliver at the bottom of
    // the screen and is half over by the time it is readable.
    }, { threshold: 0.6 });

    Array.prototype.forEach.call(bands, function (band) {
      seen.observe(band);
    });
  } else {
    // No observer: run it rather than leaving the band permanently paused.
    Array.prototype.forEach.call(bands, function (band) {
      band.classList.add('is-seen');
    });
  }

  var notices = document.querySelectorAll('[data-notice]');
  if (!notices.length) return;

  Array.prototype.forEach.call(notices, function (notice) {
    var close = notice.querySelector('[data-notice-close]');
    if (!close) return;

    close.addEventListener('click', function () {
      // Remembered per notice id: changing the message means changing the id in
      // home.js, which is what lets a new notice reach someone who closed the
      // last one.
      try {
        var dismissKey = notice.dataset.noticeKey || notice.dataset.notice;
        localStorage.setItem('notice-dismissed:' + dismissKey, '1');
      } catch (e) {}

      // height: auto does not animate. Pin the measured height first, force the
      // style to land, and only then let the class take it to zero.
      notice.style.height = notice.getBoundingClientRect().height + 'px';
      void notice.offsetHeight;
      notice.classList.add('is-closing');

      // transitionend can fail to arrive — a background tab, or reduced motion
      // cutting the duration to nothing — and leaving a zero-height node behind
      // is harmless but leaves the aside in the accessibility tree. The timer is
      // the floor, the event is the fast path.
      var removed = false;
      function remove() {
        if (removed) return;
        removed = true;
        notice.remove();
        // Tells nav.js to re-measure the stack. Announced rather than reached
        // for, as with nav:toggle. A ResizeObserver has been tracking the
        // collapse all along and gets nothing new from this; a browser without
        // one gets its only chance to notice the strip is gone.
        document.dispatchEvent(new CustomEvent('header:resize'));
      }

      notice.addEventListener('transitionend', function (e) {
        if (e.propertyName === 'height') remove();
      });
      setTimeout(remove, 500);
    });
  });
})();
