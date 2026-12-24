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

  function initGuideFinder(root) {
    const input = root.querySelector('[data-guide-input]');
    const chips = Array.from(root.querySelectorAll('[data-guide-topic]'));
    const countEl = root.querySelector('[data-guide-count]');
    const emptyEl = root.querySelector('[data-guide-empty]');
    const groups = Array.from(document.querySelectorAll('[data-guide-group]'));
    const cards = Array.from(document.querySelectorAll('[data-guide-card]'));
    if (!input || !cards.length) return;

    const countTpl = root.getAttribute('data-count-tpl') || '{n} of {total}';
    const emptyMsg = root.getAttribute('data-empty-msg') || 'No matching guides.';
    let activeTopic = 'all';

    function applyFilter() {
      const q = input.value.trim().toLowerCase();
      let shown = 0;

      cards.forEach((card) => {
        const topic = card.getAttribute('data-guide-card');
        const matchesTopic = activeTopic === 'all' || topic === activeTopic;
        const matchesText = !q || card.textContent.toLowerCase().includes(q);
        const visible = matchesTopic && matchesText;
        card.hidden = !visible;
        if (visible) shown += 1;
      });

      groups.forEach((group) => {
        const section = group.closest('section');
        const hasVisible = Array.from(group.querySelectorAll('[data-guide-card]')).some((c) => !c.hidden);
        if (section) section.hidden = !hasVisible;
      });

      if (countEl) {
        countEl.textContent = countTpl.replace('{n}', String(shown)).replace('{total}', String(cards.length));
      }
      if (emptyEl) {
        emptyEl.hidden = shown > 0;
        if (shown === 0) emptyEl.textContent = emptyMsg;
      }
    }

    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        activeTopic = chip.getAttribute('data-guide-topic') || 'all';
        chips.forEach((c) => {
          const on = c === chip;
          c.classList.toggle('is-active', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        applyFilter();
      });
    });

    input.addEventListener('input', applyFilter);
  }

  document.querySelectorAll('[data-ix-widget]').forEach(initWidget);
  document.querySelectorAll('[data-guide-finder]').forEach(initGuideFinder);
})();
