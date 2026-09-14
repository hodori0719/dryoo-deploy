//
//    Mobile navigation toggle
//
(function () {
  var nav = document.querySelector('#navigation');
  if (!nav) return;

  var menu = nav.querySelector('#navbar-menu');
  var burger = nav.querySelector('.hamburger-menu');
  if (!menu || !burger) return;

  // Two measurements, because two things need different answers.
  //
  // --header-h is the whole fixed stack: the bar plus anything attached under
  // it. That is what the page has to clear, so main offsets by it. Because it
  // is measured live, a notice closing animates its own height to zero and
  // main's padding runs down with it, frame by frame, rather than jumping at
  // the end.
  //
  // --nav-h is the bar alone, and it is where the menu sheet starts: the menu
  // opens OVER anything attached below the bar. A notice is a message about
  // the page, and the page is what the reader just left to go looking for
  // somewhere else — leaving it stranded above an open menu makes the sheet
  // read as a third layer rather than as the header opening up.
  //
  // Measured rather than assumed: both change with font scaling.
  var stack = document.getElementById('site-header') || nav;

  function publishHeights() {
    var style = document.documentElement.style;
    style.setProperty('--header-h', stack.getBoundingClientRect().height + 'px');
    style.setProperty('--nav-h', nav.getBoundingClientRect().height + 'px');
  }

  if ('ResizeObserver' in window) {
    var ro = new ResizeObserver(publishHeights);
    ro.observe(stack);
    if (stack !== nav) ro.observe(nav);
  } else {
    window.addEventListener('resize', publishHeights);
  }
  publishHeights();

  // Anything that changes the stack's height without the window resizing says
  // so — see notice.js. Redundant where a ResizeObserver is watching, and the
  // only trigger there is where one is not: without this, dismissing the
  // notice leaves --header-h describing a header that is 46px taller than the
  // one on screen, and main keeps padding for a strip that is gone.
  document.addEventListener('header:resize', publishHeights);

  function setOpen(open) {
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.classList.toggle('clicked', open);
    menu.classList.toggle('open', open);
    // Lets the header drop its shadow while the sheet is open.
    nav.classList.toggle('menu-open', open);
    // The sheet covers the footer, so the action bar has to stop dressing
    // itself as the footer's edge while it is out — see components.css.
    document.documentElement.classList.toggle('nav-open', open);

    // The action bar is the one piece of chrome the sheet does not cover, so
    // it has to get out of the way: actionbar.js collapses it to its buttons
    // for as long as the menu is out, and puts it back afterwards. Announced
    // rather than reached for, so neither script has to know the other's
    // internals.
    document.dispatchEvent(
      new CustomEvent('nav:toggle', { detail: { open: open } })
    );
  }

  function isOpen() {
    return menu.classList.contains('open');
  }

  burger.addEventListener('click', function () {
    setOpen(!isOpen());
  });

  // Escape closes it and returns focus to the button, so keyboard users are
  // not stranded inside an open menu.
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpen()) {
      setOpen(false);
      burger.focus();
    }
  });

  // Tapping anywhere outside closes it — expected of any dropdown, and the
  // only way out on touch besides finding the button again.
  document.addEventListener('click', function (e) {
    if (isOpen() && !nav.contains(e.target)) setOpen(false);
  });

  // Following a link should not leave the menu open behind the new page.
  menu.addEventListener('click', function (e) {
    if (e.target.closest('a')) setOpen(false);
  });
})();
