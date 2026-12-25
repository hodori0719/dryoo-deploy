/**
 * Contact Page Conversion Funnel Controller
 *  - Handles zero-PHI callback & partner inquiry form submission
 *  - Submits directly to Cloudflare Workers Free callback relay when configured
 *  - Provides graceful pre-filled email + 1-tap copy fallback before Worker deploy
 *  - Wires "Send partner / referral inquiry" button to jump & pre-select partner topic
 */
(function () {
  var form = document.querySelector('[data-callback-form]');
  if (!form) return;

  var endpoint = (form.getAttribute('data-endpoint') || '').trim();
  var fallbackEmail = (form.getAttribute('data-fallback-email') || 'dryoorehab@gmail.com').trim();
  var turnstileKey = (form.getAttribute('data-turnstile-key') || '').trim();
  var lang = form.getAttribute('data-lang') || 'en';
  var isKr = lang === 'kr';

  var submitBtn = form.querySelector('[type="submit"]');
  var feedback = document.querySelector('[data-callback-feedback]');
  var topicSelect = form.querySelector('[name="topic"]');

  // Wire partner/referrer inquiry shortcut buttons
  document.querySelectorAll('[data-prefill-topic]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.getAttribute('data-prefill-topic');
      if (topicSelect && val) topicSelect.value = val;
      var target = document.getElementById('callback-form');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        var nameInput = form.querySelector('[name="name"]');
        if (nameInput) setTimeout(function () { nameInput.focus(); }, 350);
      }
    });
  });

  // Load Cloudflare Turnstile only when site key is configured
  var turnstileContainer = form.querySelector('[data-turnstile-slot]');
  if (turnstileKey && turnstileContainer) {
    var tsDiv = document.createElement('div');
    tsDiv.className = 'cf-turnstile';
    tsDiv.setAttribute('data-sitekey', turnstileKey);
    turnstileContainer.appendChild(tsDiv);
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    s.async = true;
    s.defer = true;
    document.head.appendChild(s);
  }

  function showMessage(kind, text, extraBuilder) {
    if (!feedback) return;
    feedback.hidden = false;
    feedback.className = 'funnel-feedback' + (kind ? ' funnel-feedback--' + kind : '');
    feedback.textContent = '';
    var p = document.createElement('p');
    p.style.margin = '0';
    p.textContent = text;
    feedback.appendChild(p);
    if (extraBuilder) extraBuilder(feedback);
  }

  function buildSummaryText(data) {
    var topicLabel = topicSelect
      ? topicSelect.options[topicSelect.selectedIndex].text
      : data.topic;
    var timeSel = form.querySelector('[name="bestTime"]');
    var timeLabel = timeSel ? timeSel.options[timeSel.selectedIndex].text : data.bestTime;
    return [
      'Name: ' + data.name,
      'Phone: ' + data.phone,
      'Language: ' + (data.lang === 'kr' ? 'Korean (한국어)' : 'English'),
      'Topic: ' + topicLabel,
      'Best time to call: ' + timeLabel,
      'Note: ' + (data.note || '(None)'),
    ].join('\n');
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();

    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    var phone = String(fd.get('phone') || '').trim();
    var digits = phone.replace(/\D/g, '');

    if (!name || digits.length < 10) {
      showMessage(
        'error',
        isKr
          ? '성함과 연락받으실 전화번호(10자리)를 입력해 주세요.'
          : 'Please enter your name and a 10-digit phone number.'
      );
      return;
    }

    var payload = {
      name: name,
      phone: phone,
      lang: String(fd.get('lang') || lang),
      bestTime: String(fd.get('bestTime') || 'anytime'),
      topic: String(fd.get('topic') || 'general'),
      note: String(fd.get('note') || '').trim().slice(0, 400),
      company_website: String(fd.get('company_website') || ''),
      pageUrl: window.location.pathname,
      turnstileToken: String(fd.get('cf-turnstile-response') || ''),
    };

    // Mode 1: Live Cloudflare Worker endpoint configured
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
        form.reset();
        showMessage(
          'success',
          isKr
            ? '요청이 접수되었습니다. 진료시간(월~금 오전 9시~오후 5시 30분) 중 남겨주신 번호로 연락드리겠습니다.'
            : 'Request received. Our office will call you back at the number you provided during business hours (Mon–Fri, 9:00 AM – 5:30 PM).'
        );
      } catch (err) {
        showMessage(
          'error',
          isKr
            ? '일시적 오류로 전송되지 않았습니다. (201) 408-5151로 전화하시거나 아래 이메일로 바로 보내주세요.'
            : 'We could not send your request automatically. Please call (201) 408-5151 or send via email below.'
        );
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = origLabel;
        }
      }
      return;
    }

    // Mode 2: Day-0 graceful handoff (before Cloudflare Worker URL is pasted into client.json)
    var summary = buildSummaryText(payload);
    var subject = (payload.topic === 'partner-referral' ? '[Partner/Referral] ' : '[Callback Request] ') + name + ' — ' + phone;
    var mailtoUrl =
      'mailto:' +
      encodeURIComponent(fallbackEmail) +
      '?subject=' +
      encodeURIComponent(subject) +
      '&body=' +
      encodeURIComponent(summary);

    showMessage(
      'success',
      isKr
        ? '아래 버튼을 눌러 이메일 앱에서 바로 보내시거나 내용을 복사해 (201) 408-5151로 문의해 주세요.'
        : 'Tap below to send your pre-filled callback request via email, or copy it and call (201) 408-5151.',
      function (container) {
        var row = document.createElement('div');
        row.className = 'funnel-fallback-actions';

        var sendA = document.createElement('a');
        sendA.className = 'funnel-fallback-btn funnel-fallback-btn--primary';
        sendA.href = mailtoUrl;
        sendA.textContent = isKr ? '이메일로 바로 보내기' : 'Send via Email';
        row.appendChild(sendA);

        var copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'funnel-fallback-btn';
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
