//
//    Mobile navigation toggle
//
(function () {
  var nav = document.querySelector('#navigation');
  if (!nav) return;

  var menu = nav.querySelector('#navbar-menu');
  var burger = nav.querySelector('.hamburger-menu');
  if (!menu || !burger) return;

  // The sheet opens flush under the header, so it needs the header's real
  // height rather than an assumed one — it changes with font scaling.
  function publishHeaderHeight() {
    document.documentElement.style.setProperty(
      '--header-h',
      nav.getBoundingClientRect().height + 'px'
    );
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(publishHeaderHeight).observe(nav);
  } else {
    window.addEventListener('resize', publishHeaderHeight);
  }
  publishHeaderHeight();

  function setOpen(open) {
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.classList.toggle('clicked', open);
    menu.classList.toggle('open', open);
    // Lets the header drop its shadow while the sheet is open.
    nav.classList.toggle('menu-open', open);
    // The sheet covers the footer, so the action bar has to stop dressing
    // itself as the footer's edge while it is out — see components.css.
    document.documentElement.classList.toggle('nav-open', open);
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
