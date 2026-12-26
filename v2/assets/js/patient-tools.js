/**
 * Module C3 — Zero-dependency client-side controller for Dr. Yoo Rehab Clinic's
 * 3 bilingual educational tools:
 *   - carAccident: NJ Car Accident Recovery & PIP Coverage Checker
 *   - painPattern: Nerve & Spine Pain Pattern Explorer
 *   - emgMri: EMG vs. MRI & Non-Surgical Options Explorer
 *
 * 100% client-side, zero PHI, zero network calls.
 */
(function () {
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function appendLinks(container, links) {
    if (!links || !links.length) return;
    const seen = new Set();
    const wrap = el('div', 'tool-links');
    links.forEach((lnk) => {
      if (!lnk || !lnk.url || seen.has(lnk.url)) return;
      seen.add(lnk.url);
      const a = el('a', 'tool-link');
      a.href = lnk.url;
      a.textContent = lnk.label + ' ';
      const arrow = el('span', null, '→');
      arrow.setAttribute('aria-hidden', 'true');
      a.appendChild(arrow);
      wrap.appendChild(a);
    });
    if (wrap.childNodes.length) container.appendChild(wrap);
  }

  /* =========================================================================
     TOOL 1: NJ Car Accident Recovery & PIP Coverage Checker
     ========================================================================= */
  function initCarAccident(root, data) {
    const timingBtns = Array.from(root.querySelectorAll('[data-mva-timing]'));
    const symChecks = Array.from(root.querySelectorAll('[data-mva-symptom]'));
    const policyBtns = Array.from(root.querySelectorAll('[data-mva-policy]'));
    const out = root.querySelector('[data-mva-output]');
    if (!out) return;

    let activeTiming = data.timings[0].key;
    let activePolicy = data.policies[0].key;
    const selectedSymptoms = new Set([data.symptoms[0].key]);

    function syncControls() {
      timingBtns.forEach((b) => {
        const on = b.getAttribute('data-mva-timing') === activeTiming;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      policyBtns.forEach((b) => {
        const on = b.getAttribute('data-mva-policy') === activePolicy;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      symChecks.forEach((inp) => {
        const key = inp.getAttribute('data-mva-symptom');
        const on = selectedSymptoms.has(key);
        inp.checked = on;
        const lbl = inp.closest('.tool-check');
        if (lbl) lbl.classList.toggle('is-checked', on);
      });
    }

    function render() {
      syncControls();
      out.textContent = '';

      const tObj = data.timings.find((t) => t.key === activeTiming) || data.timings[0];
      const pObj = data.policies.find((p) => p.key === activePolicy) || data.policies[0];
      const sList = data.symptoms.filter((s) => selectedSymptoms.has(s.key));

      // 1. Timing
      const sec1 = el('div', 'tool-result-section');
      sec1.appendChild(el('p', 'tool-kicker', data.outputLabels.timing));
      sec1.appendChild(el('h3', 'tool-result-heading', tObj.heading));
      sec1.appendChild(el('p', 'tool-result-text', tObj.detail));
      out.appendChild(sec1);

      // 2. Symptoms
      const sec2 = el('div', 'tool-result-section');
      sec2.appendChild(el('p', 'tool-kicker', data.outputLabels.symptoms));
      if (!sList.length) {
        sec2.appendChild(el('p', 'tool-result-text', data.outputLabels.noSymptoms));
      } else {
        const list = el('div', 'tool-insight-list');
        sList.forEach((s) => {
          const item = el('div', 'tool-insight-item');
          item.appendChild(el('h4', null, s.insightTitle));
          item.appendChild(el('p', null, s.insight));
          list.appendChild(item);
        });
        sec2.appendChild(list);
      }
      out.appendChild(sec2);

      // 3. Insurance
      const sec3 = el('div', 'tool-result-section');
      sec3.appendChild(el('p', 'tool-kicker', data.outputLabels.insurance));
      sec3.appendChild(el('h3', 'tool-result-heading', pObj.heading));
      sec3.appendChild(el('p', 'tool-result-text', pObj.detail));
      out.appendChild(sec3);

      // 4. Related links
      const links = [];
      sList.forEach((s) => (s.links || []).forEach((l) => links.push(l)));
      if (pObj.link) links.push(pObj.link);
      if (links.length) {
        const sec4 = el('div', 'tool-result-section');
        sec4.appendChild(el('p', 'tool-kicker', data.outputLabels.related));
        appendLinks(sec4, links.slice(0, 6));
        out.appendChild(sec4);
      }
    }

    timingBtns.forEach((b) =>
      b.addEventListener('click', () => {
        activeTiming = b.getAttribute('data-mva-timing');
        render();
      })
    );
    policyBtns.forEach((b) =>
      b.addEventListener('click', () => {
        activePolicy = b.getAttribute('data-mva-policy');
        render();
      })
    );
    symChecks.forEach((inp) =>
      inp.addEventListener('change', () => {
        const key = inp.getAttribute('data-mva-symptom');
        if (inp.checked) selectedSymptoms.add(key);
        else selectedSymptoms.delete(key);
        render();
      })
    );

    render();
  }

  /* =========================================================================
     TOOL 2: Nerve & Spine Pain Pattern Explorer
     ========================================================================= */
  function initPainPattern(root, data) {
    const regionBtns = Array.from(root.querySelectorAll('[data-pp-region]'));
    const patternWrap = root.querySelector('[data-pp-patterns]');
    const out = root.querySelector('[data-pp-output]');
    if (!patternWrap || !out) return;

    let activeRegion = data.regions[0].key;
    let activePattern = data.regions[0].patterns[0].key;

    function renderOutput(pat) {
      out.textContent = '';

      const sec1 = el('div', 'tool-result-section');
      sec1.appendChild(el('h3', 'tool-result-heading', pat.heading));
      sec1.appendChild(el('p', 'tool-result-text', pat.summary));
      out.appendChild(sec1);

      const sec2 = el('div', 'tool-result-section');
      sec2.appendChild(el('p', 'tool-kicker', data.outputLabels.causes));
      const list = el('div', 'tool-insight-list');
      pat.causes.forEach((c) => {
        const item = el('div', 'tool-insight-item');
        item.appendChild(el('h4', null, c.name));
        item.appendChild(el('p', null, c.note));
        list.appendChild(item);
      });
      sec2.appendChild(list);
      out.appendChild(sec2);

      const sec3 = el('div', 'tool-result-section');
      sec3.appendChild(el('p', 'tool-kicker', data.outputLabels.test));
      sec3.appendChild(el('p', 'tool-result-text', pat.test));
      out.appendChild(sec3);

      if (pat.links && pat.links.length) {
        const sec4 = el('div', 'tool-result-section');
        sec4.appendChild(el('p', 'tool-kicker', data.outputLabels.links));
        appendLinks(sec4, pat.links);
        out.appendChild(sec4);
      }
    }

    function renderPatterns() {
      const reg = data.regions.find((r) => r.key === activeRegion) || data.regions[0];
      regionBtns.forEach((b) => {
        const on = b.getAttribute('data-pp-region') === reg.key;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });

      if (!reg.patterns.some((p) => p.key === activePattern)) {
        activePattern = reg.patterns[0].key;
      }

      patternWrap.textContent = '';
      reg.patterns.forEach((p) => {
        const btn = el('button', 'tool-btn', p.label);
        btn.type = 'button';
        const on = p.key === activePattern;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.addEventListener('click', () => {
          activePattern = p.key;
          renderPatterns();
        });
        patternWrap.appendChild(btn);
      });

      const pat = reg.patterns.find((p) => p.key === activePattern) || reg.patterns[0];
      renderOutput(pat);
    }

    regionBtns.forEach((b) =>
      b.addEventListener('click', () => {
        activeRegion = b.getAttribute('data-pp-region');
        renderPatterns();
      })
    );

    renderPatterns();
  }

  /* =========================================================================
     TOOL 3: EMG vs. MRI & Non-Surgical Options Explorer
     ========================================================================= */
  function initEmgMri(root, data) {
    const modeBtns = Array.from(root.querySelectorAll('[data-em-mode]'));
    const scenarioLabel = root.querySelector('[data-em-intro]');
    const scenarioWrap = root.querySelector('[data-em-scenarios]');
    const out = root.querySelector('[data-em-output]');
    const isKr = document.documentElement.lang === 'ko';
    if (!scenarioWrap || !out) return;

    let activeMode = 'diag';
    let activeDiag = data.diagScenarios[0].key;
    let activeCare = data.careScenarios[0].key;

    function render() {
      modeBtns.forEach((b) => {
        const on = b.getAttribute('data-em-mode') === activeMode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });

      scenarioWrap.textContent = '';
      out.textContent = '';

      if (activeMode === 'diag') {
        if (scenarioLabel) scenarioLabel.textContent = data.diagIntro;
        data.diagScenarios.forEach((sc) => {
          const btn = el('button', 'tool-btn', sc.label);
          btn.type = 'button';
          const on = sc.key === activeDiag;
          btn.classList.toggle('is-active', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          btn.addEventListener('click', () => {
            activeDiag = sc.key;
            render();
          });
          scenarioWrap.appendChild(btn);
        });

        const sc = data.diagScenarios.find((s) => s.key === activeDiag) || data.diagScenarios[0];
        out.appendChild(el('p', 'tool-kicker', sc.bestTest));
        out.appendChild(el('h3', 'tool-result-heading', sc.heading));
        out.appendChild(el('p', 'tool-result-text', sc.summary));

        const grid = el('div', 'tool-compare-grid');
        sc.columns.forEach((col) => {
          const card = el('div', 'tool-compare-col');
          card.appendChild(el('h4', null, col.title));

          const pSees = el('p', 'tool-compare-meta');
          pSees.appendChild(el('strong', null, isKr ? '확인하는 것: ' : 'What it shows: '));
          pSees.appendChild(document.createTextNode(col.sees));
          card.appendChild(pSees);

          const pMiss = el('p', 'tool-compare-meta');
          pMiss.appendChild(el('strong', null, isKr ? '한계: ' : 'Limitations: '));
          pMiss.appendChild(document.createTextNode(col.misses));
          card.appendChild(pMiss);

          grid.appendChild(card);
        });
        out.appendChild(grid);

        if (sc.yooNote) {
          out.appendChild(el('div', 'tool-callout', sc.yooNote));
        }
        appendLinks(out, sc.links);
      } else {
        if (scenarioLabel) scenarioLabel.textContent = data.careIntro;
        data.careScenarios.forEach((sc) => {
          const btn = el('button', 'tool-btn', sc.label);
          btn.type = 'button';
          const on = sc.key === activeCare;
          btn.classList.toggle('is-active', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          btn.addEventListener('click', () => {
            activeCare = sc.key;
            render();
          });
          scenarioWrap.appendChild(btn);
        });

        const sc = data.careScenarios.find((s) => s.key === activeCare) || data.careScenarios[0];
        out.appendChild(el('h3', 'tool-result-heading', sc.heading));
        out.appendChild(el('p', 'tool-result-text', sc.summary));

        const grid = el('div', 'tool-compare-grid');
        sc.paths.forEach((p) => {
          const card = el('div', 'tool-compare-col');
          card.appendChild(el('h4', null, p.name));
          card.appendChild(el('div', 'tool-compare-role', p.role));

          const pBest = el('p', 'tool-compare-meta');
          pBest.appendChild(el('strong', null, isKr ? '주로 고려하는 경우: ' : 'Best suited for: '));
          pBest.appendChild(document.createTextNode(p.bestFor));
          card.appendChild(pBest);

          const pNote = el('p', 'tool-compare-meta', p.notes);
          card.appendChild(pNote);

          if (p.link) {
            appendLinks(card, [p.link]);
          }
          grid.appendChild(card);
        });
        out.appendChild(grid);
      }
    }

    modeBtns.forEach((b) =>
      b.addEventListener('click', () => {
        activeMode = b.getAttribute('data-em-mode');
        render();
      })
    );

    render();
  }

  document.querySelectorAll('[data-tool-app]').forEach((root) => {
    const payloadNode = root.querySelector('script[data-tool-payload]');
    if (!payloadNode) return;
    let payload;
    try {
      payload = JSON.parse(payloadNode.textContent);
    } catch (e) {
      return;
    }
    const kind = root.getAttribute('data-tool-app');
    if (kind === 'carAccident') initCarAccident(root, payload);
    else if (kind === 'painPattern') initPainPattern(root, payload);
    else if (kind === 'emgMri') initEmgMri(root, payload);
  });
})();
