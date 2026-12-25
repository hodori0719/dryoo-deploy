/**
 * Contact Page Conversion Funnel Controller
 *  - 1-tap chip selectors for Language & Best Time
 *  - Live US phone auto-formatting (201) 555-0123 + field-level validation
 *  - Automatic URL ?topic= & ?from= pre-selection + source-page attribution
 *  - Submits directly to Cloudflare Workers Free callback relay with Turnstile
 *  - Rich post-submit confirmation with Directions/Maps shortcut + reset option
 *  - Graceful Day-0 mailto/copy fallback if endpoint is ever unset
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
  var langInput = form.querySelector('[name="lang"]');
  var timeInput = form.querySelector('[name="bestTime"]');
  var nameErr = form.querySelector('[data-err="name"]');
  var phoneErr = form.querySelector('[data-err="phone"]');

  var sourcePage = window.location.pathname;

  // 1. Wire 1-tap pill chip groups (Language, Best Time, Topic)
  var chipControllers = {};
  function initChipGroup(groupAttr, hiddenInput) {
    var group = form.querySelector('[data-chip-group="' + groupAttr + '"]');
    if (!group || !hiddenInput) return null;
    var chips = Array.from(group.querySelectorAll('[data-chip-val]'));
    function setVal(val) {
      if (!chips.some(function (c) { return c.getAttribute('data-chip-val') === val; })) return false;
      hiddenInput.value = val;
      chips.forEach(function (c) {
        var on = c.getAttribute('data-chip-val') === val;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      return true;
    }
    chips.forEach(function (c) {
      c.addEventListener('click', function () {
        setVal(c.getAttribute('data-chip-val'));
      });
    });
    setVal(hiddenInput.value || (chips[0] && chips[0].getAttribute('data-chip-val')) || '');
    chipControllers[groupAttr] = setVal;
    return setVal;
  }

  initChipGroup('lang', langInput);
  initChipGroup('bestTime', timeInput);
  initChipGroup('topic', topicInput);

  // 2. Read ?topic= and ?from= query params (or internal referrer) for smart pre-fill & attribution
  try {
    var params = new URLSearchParams(window.location.search);
    var preTopic = params.get('topic');
    if (preTopic && chipControllers.topic) {
      chipControllers.topic(preTopic);
    }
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

  // 3. Live US phone formatter: (201) 555-0123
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

  // 4. Wire partner/referrer inquiry shortcut buttons
  document.querySelectorAll('[data-prefill-topic]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.getAttribute('data-prefill-topic');
      if (val && chipControllers.topic) chipControllers.topic(val);
      var target = document.getElementById('callback-form');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (nameInput) setTimeout(function () { nameInput.focus(); }, 350);
      }
    });
  });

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

  function getActiveChipLabel(groupAttr) {
    var active = form.querySelector('[data-chip-group="' + groupAttr + '"] .is-active');
    return active ? active.textContent.trim() : '';
  }

  function buildSummaryText(data) {
    var topicLabel = getActiveChipLabel('topic') || data.topic;
    var timeLabel = getActiveChipLabel('bestTime') || data.bestTime;
    return [
      'Name: ' + data.name,
      'Phone: ' + data.phone,
      'Language: ' + (data.lang === 'kr' ? 'Korean (한국어)' : 'English'),
      'Topic: ' + topicLabel,
      'Best time to call: ' + timeLabel,
      'Source Page: ' + data.pageUrl,
      'Note: ' + (data.note || '(None)'),
    ].join('\n');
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
    var chosenTimeLabel = getActiveChipLabel('bestTime');

    var payload = {
      name: name,
      phone: formattedPhone,
      lang: String(fd.get('lang') || lang),
      bestTime: String(fd.get('bestTime') || 'anytime'),
      topic: String(fd.get('topic') || 'general'),
      note: String(fd.get('note') || '').trim().slice(0, 400),
      company_website: String(fd.get('company_website') || ''),
      pageUrl: sourcePage,
      turnstileToken: String(fd.get('cf-turnstile-response') || ''),
    };

    // Mode 1: Live Cloudflare Worker endpoint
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
        form.hidden = true;
        showMessage(
          'success',
          isKr ? '전화 요청이 정상적으로 접수되었습니다.' : 'Callback request received.',
          isKr
            ? formattedPhone + ' 번호로 ' + (chosenTimeLabel ? '(' + chosenTimeLabel + ') ' : '') + '진료시간 중 데스크에서 직접 연락드리겠습니다.'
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
            another.textContent = isKr ? '다른 문의 남기기' : 'Send another request';
            another.addEventListener('click', function () {
              form.reset();
              initChipGroup('lang', langInput);
              initChipGroup('bestTime', timeInput);
              initChipGroup('topic', topicInput);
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

    // Mode 2: Graceful mailto/copy fallback if endpoint is unset
    var summary = buildSummaryText(payload);
    var subject = (payload.topic === 'partner-referral' ? '[Partner/Referral] ' : '[Callback Request] ') + name + ' — ' + formattedPhone;
    var mailtoUrl =
      'mailto:' +
      encodeURIComponent(fallbackEmail) +
      '?subject=' +
      encodeURIComponent(subject) +
      '&body=' +
      encodeURIComponent(summary);

    showMessage(
      'success',
      isKr ? '이메일로 바로 전송해 주세요.' : 'Ready to send via email.',
      isKr
        ? '아래 버튼을 눌러 이메일 앱에서 바로 보내시거나 내용을 복사해 (201) 408-5151로 문의해 주세요.'
        : 'Tap below to send your pre-filled callback request via email, or copy it and call (201) 408-5151.',
      function (container) {
        var row = document.createElement('div');
        row.className = 'funnel-fallback-actions';

        var sendA = document.createElement('a');
        sendA.className = 'button button--compact';
        sendA.href = mailtoUrl;
        sendA.textContent = isKr ? '이메일로 바로 보내기' : 'Send via Email';
        row.appendChild(sendA);

        var copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'button button--ghost button--compact';
        copyBtn.textContent = isKr ? '내용 복사' : 'Copy Details';
        copyBtn.addEventListener('click', function () {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(summary).then(function () {
              copyBtn.textContent = isKr ? '복사됨' : 'Copied';
            });
          }
        });
        row.appendChild(copyBtn);
        container.appendChild(row);
      }
    );
  });
})();
