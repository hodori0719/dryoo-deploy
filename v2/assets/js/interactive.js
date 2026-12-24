/**
 * Lightweight, zero-dependency interactive controller for patient-facing
 * educational explorers (triage / symptom locator / comparison tabs).
 * 100% client-side, zero PHI, progressive enhancement.
 */
(function () {
  function initWidget(root) {
    const buttons = Array.from(root.querySelectorAll('[data-ix-tab]'));
    const panels = Array.from(root.querySelectorAll('[data-ix-panel]'));
    if (!buttons.length || !panels.length) return;

    function activate(key) {
      buttons.forEach((btn) => {
        const active = btn.getAttribute('data-ix-tab') === key;
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      });
      panels.forEach((panel) => {
        const active = panel.getAttribute('data-ix-panel') === key;
        panel.hidden = !active;
        panel.classList.toggle('is-active', active);
      });
    }

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => activate(btn.getAttribute('data-ix-tab')));
    });

    const initial = buttons[0].getAttribute('data-ix-tab');
    activate(initial);
  }

  document.querySelectorAll('[data-ix-widget]').forEach(initWidget);
})();
