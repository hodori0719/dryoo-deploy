/**
 * Contact Page Conversion Funnel Controller
 *  - Minimal 4-control form: Name, Phone, Flexible Callback Scheduler, Optional Note
 *  - Silent page-language & URL ?topic= / ?from= attribution (zero extra fields)
 *  - Live US phone auto-formatting (201) 555-0123 + field-level validation
 *  - Lazy-loaded Cloudflare Turnstile (zero eager third-party load cost)
 *  - Submits directly to Cloudflare Workers Free callback relay
 */
(function () {
  var form = document.querySelector('[data-callback-form]');
  if (!form) return;

  var endpoint = (form.getAttribute('data-endpoint') || '').trim();
  var fallbackEmail = (form.getAttribute('data-fallback-email') || 'info@dryoopain.com').trim();
  var turnstileKey = (form.getAttribute('data-turnstile-key') || '').trim();
  var lang = form.getAttribute('data-lang') || 'en';
  var isKr = lang === 'kr';

  var submitBtn = form.querySelector('[type="submit"]');
  var feedback = document.querySelector('[data-callback-feedback]');
  var nameInput = form.querySelector('[name="name"]');
  var phoneInput = form.querySelector('[name="phone"]');
  var topicInput = form.querySelector('[name="topic"]');
  var timeInput = form.querySelector('[name="bestTime"]');
  var nameErr = form.querySelector('[data-err="name"]');
  var phoneErr = form.querySelector('[data-err="phone"]');
  var partnerBadge = document.querySelector('[data-partner-badge]');
  var clearPartnerBtn = document.querySelector('[data-clear-partner]');

  var schedulerEl = form.querySelector('[data-scheduler]');
  var daysWrap = form.querySelector('[data-scheduler-days]');
  var slotsWrap = form.querySelector('[data-scheduler-slots]');
  var schedNoteInput = form.querySelector('[data-scheduler-note]');

  var sourcePage = window.location.pathname;
  var selectedDay = isKr ? '요일 무관' : 'Any day';
  var selectedSlot = '9:00–11:00 AM';
  var selectedSlotBucket = 'morning';
  var timeMode = 'anytime';

  // 1. Populate next 5 open weekdays (Mon–Fri in America/New_York) inside "Pick a time"
  function buildWeekdayChips() {
    if (!daysWrap) return;
    daysWrap.textContent = '';

    var options = [{ val: isKr ? '요일 무관' : 'Any day', label: isKr ? '요일 무관' : 'Any day' }];
    var now = new Date();
    var cursor = new Date(now.getTime());
    var found = 0;
    var guard = 0;
    var wdFmt = new Intl.DateTimeFormat(isKr ? 'ko-KR' : 'en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
      month: 'numeric',
      day: 'numeric',
    });
    var enWdFmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
    });

    while (found < 5 && guard < 14) {
      guard++;
      var wd = enWdFmt.format(cursor);
      if (wd !== 'Sat' && wd !== 'Sun') {
        var lbl = wdFmt.format(cursor);
        options.push({ val: lbl, label: lbl });
        found++;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    options.forEach(function (opt, idx) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'funnel-mini-chip' + (idx === 0 ? ' is-active' : '');
      btn.setAttribute('data-day-val', opt.val);
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.textContent = opt.label;
      btn.addEventListener('click', function () {
        selectedDay = opt.val;
        daysWrap.querySelectorAll('.funnel-mini-chip').forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
      daysWrap.appendChild(btn);
    });
    selectedDay = options[0].val;
  }

  buildWeekdayChips();

  if (slotsWrap) {
    var slotBtns = Array.from(slotsWrap.querySelectorAll('[data-slot-val]'));
    slotBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedSlot = btn.getAttribute('data-slot-val') || '9:00–11:00 AM';
        selectedSlotBucket = btn.getAttribute('data-slot-bucket') || 'anytime';
        if (timeMode === 'custom' && timeInput) timeInput.value = selectedSlotBucket;
        slotBtns.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
    });
  }

  // 2. Wire main 1-row "When should we call?" pill selector
  var timeGroup = form.querySelector('[data-chip-group="bestTime"]');
  function setTimeMode(val) {
    timeMode = val;
    if (timeGroup) {
      timeGroup.querySelectorAll('[data-chip-val]').forEach(function (c) {
        var on = c.getAttribute('data-chip-val') === val;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    var isCustom = val === 'custom';
    if (schedulerEl) schedulerEl.hidden = !isCustom;
    if (timeInput) timeInput.value = isCustom ? selectedSlotBucket : val;
  }

  if (timeGroup) {
    timeGroup.querySelectorAll('[data-chip-val]').forEach(function (c) {
      c.addEventListener('click', function () {
        setTimeMode(c.getAttribute('data-chip-val'));
      });
    });
  }

  // 3. Silent ?topic= & ?from= attribution + optional partner context badge
  function setTopic(val) {
    if (topicInput) topicInput.value = val || 'general';
    if (partnerBadge) partnerBadge.hidden = val !== 'partner-referral';
  }

  try {
    var params = new URLSearchParams(window.location.search);
    var preTopic = params.get('topic');
    if (preTopic) setTopic(preTopic);
    var fromParam = params.get('from');
    if (fromParam && fromParam.charAt(0) === '/') {
      sourcePage = fromParam;
    } else if (document.referrer) {
      var refUrl = new URL(document.referrer);
      if (refUrl.hostname === window.location.hostname && refUrl.pathname !== window.location.pathname) {
        sourcePage = refUrl.pathname;
      }
    }
  } catch (e) {}

  if (clearPartnerBtn) {
    clearPartnerBtn.addEventListener('click', function () {
      setTopic('general');
    });
  }

  document.querySelectorAll('[data-prefill-topic]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.getAttribute('data-prefill-topic');
      setTopic(val);
      var target = document.getElementById('callback-form');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (nameInput) setTimeout(function () { nameInput.focus(); }, 350);
      }
    });
  });

  // 4. Live US phone formatter: (201) 555-0123
  function formatPhone(raw) {
    var d = raw.replace(/\D/g, '');
    if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
    d = d.slice(0, 10);
    if (d.length <= 3) return d;
    if (d.length <= 6) return '(' + d.slice(0, 3) + ') ' + d.slice(3);
    return '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6);
  }

  if (phoneInput) {
    phoneInput.addEventListener('input', function () {
      var formatted = formatPhone(phoneInput.value);
      if (phoneInput.value !== formatted) phoneInput.value = formatted;
      if (phoneErr) phoneErr.hidden = true;
      phoneInput.removeAttribute('aria-invalid');
    });
  }

  if (nameInput) {
    nameInput.addEventListener('input', function () {
      if (nameErr) nameErr.hidden = true;
      nameInput.removeAttribute('aria-invalid');
    });
  }

  // 5. Lazy-load Cloudflare Turnstile only when #callback-form nears view or user interacts
  var turnstileContainer = form.querySelector('[data-turnstile-slot]');
  var turnstileLoaded = false;
  function loadTurnstile() {
    if (turnstileLoaded || !turnstileKey || !turnstileContainer) return;
    turnstileLoaded = true;
    var tsDiv = document.createElement('div');
    tsDiv.className = 'cf-turnstile';
    tsDiv.setAttribute('data-sitekey', turnstileKey);
    tsDiv.setAttribute('data-theme', 'light');
    turnstileContainer.appendChild(tsDiv);
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    s.async = true;
    s.defer = true;
    document.head.appendChild(s);
  }
  if (turnstileKey && turnstileContainer) {
    if ('IntersectionObserver' in window) {
      var tsObserver = new IntersectionObserver(
        function (entries) {
          if (entries.some(function (e) { return e.isIntersecting; })) {
            loadTurnstile();
            tsObserver.disconnect();
          }
        },
        { rootMargin: '240px 0px' }
      );
      tsObserver.observe(form);
    } else {
      loadTurnstile();
    }
    form.addEventListener('focusin', loadTurnstile, { once: true });
    form.addEventListener('pointerdown', loadTurnstile, { once: true });
    if (window.location.hash === '#callback-form') loadTurnstile();
  }

  function clearFieldErrors() {
    if (nameErr) nameErr.hidden = true;
    if (phoneErr) phoneErr.hidden = true;
    if (nameInput) nameInput.removeAttribute('aria-invalid');
    if (phoneInput) phoneInput.removeAttribute('aria-invalid');
  }

  function showMessage(kind, title, text, extraBuilder) {
    if (!feedback) return;
    feedback.hidden = false;
    feedback.className = 'funnel-feedback' + (kind ? ' funnel-feedback--' + kind : '');
    feedback.textContent = '';
    if (title) {
      var h = document.createElement('p');
      h.className = 'funnel-feedback__title';
      h.textContent = title;
      feedback.appendChild(h);
    }
    var p = document.createElement('p');
    p.style.margin = '0';
    p.textContent = text;
    feedback.appendChild(p);
    if (extraBuilder) extraBuilder(feedback);
    feedback.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function getChosenTimeSummary() {
    if (timeMode === 'custom') {
      var customNote = schedNoteInput ? schedNoteInput.value.trim() : '';
      var parts = [selectedDay, selectedSlot];
      if (customNote) parts.push(customNote);
      return parts.join(' · ');
    }
    var active = timeGroup ? timeGroup.querySelector('.is-active') : null;
    return active ? active.textContent.trim() : '';
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearFieldErrors();

    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    var phone = String(fd.get('phone') || '').trim();
    var digits = phone.replace(/\D/g, '');
    if (digits.length === 11 && digits.charAt(0) === '1') digits = digits.slice(1);

    var hasErr = false;
    if (!name) {
      hasErr = true;
      if (nameInput) nameInput.setAttribute('aria-invalid', 'true');
      if (nameErr) {
        nameErr.textContent = isKr ? '성함을 입력해 주세요.' : 'Please enter your name.';
        nameErr.hidden = false;
      }
    }
    if (digits.length !== 10) {
      hasErr = true;
      if (phoneInput) phoneInput.setAttribute('aria-invalid', 'true');
      if (phoneErr) {
        phoneErr.textContent = isKr
          ? '미국 전화번호 10자리를 입력해 주세요. (예: 201-555-0123)'
          : 'Please enter a valid 10-digit US phone number.';
        phoneErr.hidden = false;
      }
    }
    if (hasErr) {
      if (!name && nameInput) nameInput.focus();
      else if (phoneInput) phoneInput.focus();
      return;
    }

    var formattedPhone = formatPhone(phone);
    var chosenTimeLabel = getChosenTimeSummary();
    var rawNote = String(fd.get('note') || '').trim();
    var combinedNote = rawNote;
    if (timeMode === 'custom' && chosenTimeLabel) {
      var prefix = '[Preferred callback: ' + chosenTimeLabel + ']';
      combinedNote = rawNote ? prefix + '\n' + rawNote : prefix;
    }

    var payload = {
      name: name,
      phone: formattedPhone,
      lang: String(fd.get('lang') || lang),
      bestTime: String(fd.get('bestTime') || 'anytime'),
      topic: String(fd.get('topic') || 'general'),
      note: combinedNote.slice(0, 400),
      company_website: String(fd.get('company_website') || ''),
      pageUrl: sourcePage,
      turnstileToken: String(fd.get('cf-turnstile-response') || ''),
    };

    if (endpoint) {
      var origLabel = submitBtn ? submitBtn.textContent : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = isKr ? '전송 중...' : 'Sending...';
      }
      try {
        var res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        var body = await res.json().catch(function () { return {}; });
        if (!res.ok || !body.ok) {
          throw new Error(body.error || 'Request failed');
        }
        if (window.__pulse && typeof window.__pulse.track === 'function') {
          window.__pulse.track('lead.callback_submit', {
            declared: true,
            place: 'contact-form',
            lang: payload.lang,
            topic: payload.topic,
            time_mode: payload.bestTime,
            has_note: Boolean(rawNote),
          }, { now: true });
        }
        form.hidden = true;
        if (partnerBadge) partnerBadge.hidden = true;
        showMessage(
          'success',
          isKr ? '문의가 정상적으로 접수되었습니다.' : 'Message received.',
          isKr
            ? formattedPhone + ' 번호로 ' + (chosenTimeLabel ? '(' + chosenTimeLabel + ') ' : '') + '진료시간 중 데스크에서 연락드리겠습니다.'
            : 'Our office will call ' + formattedPhone + (chosenTimeLabel ? ' (' + chosenTimeLabel + ')' : '') + ' during business hours (Mon–Fri, 9:00 AM – 5:30 PM).',
          function (container) {
            var row = document.createElement('div');
            row.className = 'funnel-fallback-actions';

            var dirA = document.createElement('a');
            dirA.className = 'button button--compact';
            dirA.href = '#directions';
            dirA.textContent = isKr ? '오시는 길·주차 보기' : 'View directions & parking';
            row.appendChild(dirA);

            var another = document.createElement('button');
            another.type = 'button';
            another.className = 'button button--ghost button--compact';
            another.textContent = isKr ? '다른 문의 남기기' : 'Send another message';
            another.addEventListener('click', function () {
              form.reset();
              setTimeMode('anytime');
              setTopic('general');
              form.hidden = false;
              feedback.hidden = true;
              if (window.turnstile && typeof window.turnstile.reset === 'function') {
                window.turnstile.reset();
              }
            });
            row.appendChild(another);
            container.appendChild(row);
          }
        );
      } catch (err) {
        if (window.turnstile && typeof window.turnstile.reset === 'function') {
          window.turnstile.reset();
        }
        showMessage(
          'error',
          isKr ? '전송에 실패했습니다.' : 'Could not send right now.',
          isKr
            ? '잠시 후 다시 시도하시거나 (201) 408-5151로 전화 또는 ' + fallbackEmail + '로 이메일을 보내주세요.'
            : 'Please try again, call (201) 408-5151, or email ' + fallbackEmail + ' directly.'
        );
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = origLabel;
        }
      }
      return;
    }

    // Graceful mailto fallback if endpoint is ever unset
    var summary = [
      'Name: ' + payload.name,
      'Phone: ' + payload.phone,
      'Language: ' + (payload.lang === 'kr' ? 'Korean (한국어)' : 'English'),
      'Preferred Time: ' + (chosenTimeLabel || payload.bestTime),
      'Source Page: ' + payload.pageUrl,
      'Message: ' + (payload.note || '(None)'),
    ].join('\n');
    var subject = (payload.topic === 'partner-referral' ? '[Partner/Referral] ' : '[Message] ') + name + ' — ' + formattedPhone;
    var mailtoUrl = 'mailto:' + encodeURIComponent(fallbackEmail) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(summary);

    showMessage(
      'success',
      isKr ? '이메일로 바로 전송해 주세요.' : 'Ready to send via email.',
      isKr ? '아래 버튼을 눌러 이메일 앱에서 보내주세요.' : 'Tap below to send your message via email.',
      function (container) {
        var row = document.createElement('div');
        row.className = 'funnel-fallback-actions';
        var sendA = document.createElement('a');
        sendA.className = 'button button--compact';
        sendA.href = mailtoUrl;
        sendA.textContent = isKr ? '이메일로 보내기' : 'Send via Email';
        row.appendChild(sendA);
        container.appendChild(row);
      }
    );
  });
})();
