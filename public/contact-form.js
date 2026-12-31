(() => {
  const form = document.getElementById('contact-enquiry-form');
  if (!form) return;

  const formLoadedAtMs = Date.now();
  const createKey = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  let idempotencyKey = createKey();
  let inFlight = false;

  const nameInput = document.getElementById('contact-name');
  const emailInput = document.getElementById('contact-email');
  const topicSelect = document.getElementById('contact-topic');
  const messageInput = document.getElementById('contact-message');
  const websiteInput = document.getElementById('contact-website');
  const submitBtn = document.getElementById('contact-submit');
  const statusEl = document.getElementById('contact-status');

  const params = new URLSearchParams(window.location.search);
  const requestedTopic = params.get('topic');
  if (requestedTopic && topicSelect) {
    for (const option of topicSelect.options) {
      if (option.value.toLowerCase() === requestedTopic.toLowerCase()) {
        topicSelect.value = option.value;
        break;
      }
    }
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const clearErrors = () => {
    for (const key of ['senderName', 'senderEmail', 'message']) {
      const el = document.getElementById(`error-${key}`);
      if (el) {
        el.textContent = '';
        el.hidden = true;
      }
    }
  };

  const showFieldError = (key, message) => {
    const el = document.getElementById(`error-${key}`);
    if (el && message) {
      el.textContent = message;
      el.hidden = false;
    }
  };

  const setStatus = (text, tone) => {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.dataset.tone = tone;
    statusEl.hidden = false;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (inFlight) return;
    clearErrors();
    if (statusEl) statusEl.hidden = true;

    const name = nameInput ? nameInput.value.trim() : '';
    const email = emailInput ? emailInput.value.trim() : '';
    const topic = topicSelect ? topicSelect.value : 'General Enquiry';
    const message = messageInput ? messageInput.value.trim() : '';
    const website = websiteInput ? websiteInput.value : '';

    let hasError = false;
    if (name.length < 2) {
      showFieldError('senderName', 'Enter your name (at least 2 characters).');
      hasError = true;
    }
    if (!emailPattern.test(email)) {
      showFieldError('senderEmail', 'Enter a valid email address (e.g. name@domain.com).');
      hasError = true;
    }
    if (message.length < 15) {
      showFieldError('message', 'Provide at least 15 characters describing your enquiry.');
      hasError = true;
    }
    if (hasError) return;

    inFlight = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';
    }

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          topic,
          message,
          website,
          formLoadedAtMs,
          idempotencyKey,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!data) {
        setStatus("Your enquiry couldn't be submitted right now. Please try again.", 'error');
        return;
      }
      if (data.fieldErrors && typeof data.fieldErrors === 'object') {
        for (const [key, val] of Object.entries(data.fieldErrors)) {
          if (typeof val === 'string') showFieldError(key, val);
        }
      }
      if (!res.ok || !data.ok || data.persisted !== true) {
        const msg =
          data.code === 'BACKEND_UNCONFIGURED'
            ? 'The enquiry form is temporarily unavailable. Please try again later or email directly.'
            : data.code === 'RATE_LIMITED'
              ? 'Too many enquiries were sent recently. Please wait a moment and try again.'
              : data.error ||
                data.message ||
                "Your enquiry couldn't be submitted right now. Please try again.";
        setStatus(msg, 'error');
        return;
      }

      const emailStatus = data.emailStatus || (data.emailDispatched ? 'sent' : 'not_configured');
      const okMsg =
        emailStatus === 'failed'
          ? 'Your enquiry was received, but email notification could not be completed.'
          : emailStatus === 'not_configured'
            ? 'Thank you. Your enquiry has been received for review.'
            : 'Thank you. Your enquiry has been received.';
      setStatus(okMsg, 'success');
      if (messageInput) messageInput.value = '';
      idempotencyKey = createKey();
    } catch {
      setStatus('Network error. Please check your connection and try again.', 'error');
    } finally {
      inFlight = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send enquiry';
      }
    }
  });
})();
