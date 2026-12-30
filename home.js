(function () {
  'use strict';

  var WEBHOOK_URL = '{{WEBHOOK_URL_CRM}}';
  var ATTRIBUTION_KEY = 'hiweb_attribution_v1';
  var LAST_LEAD_KEY = 'hiweb_last_lead';
  var CONSENT_KEY = 'hiweb_consent_v2';

  function generateEventId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      var v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function onlyDigits(str) {
    return (str || '').replace(/\D/g, '');
  }

  function formatBrPhone(value) {
    var digits = onlyDigits(value);
    if (digits.length >= 12 && digits.slice(0, 2) === '55') {
      digits = digits.slice(2);
    }
    digits = digits.slice(0, 11);
    if (digits.length === 0) return '';
    if (digits.length <= 2) return '(' + digits;
    if (digits.length <= 6) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2);
    if (digits.length <= 10) {
      return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 6) + '-' + digits.slice(6);
    }
    return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 7) + '-' + digits.slice(7, 11);
  }

  function captureAttribution() {
    var params = new URLSearchParams(window.location.search);
    var keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'];
    var stored = {};
    try {
      var raw = sessionStorage.getItem(ATTRIBUTION_KEY);
      if (raw) stored = JSON.parse(raw) || {};
    } catch (_) {
      stored = {};
    }
    keys.forEach(function (k) {
      var val = params.get(k);
      if (val) stored[k] = val.trim();
      else if (!stored[k]) stored[k] = '';
    });
    if (!stored.landing_page) stored.landing_page = window.location.href;
    if (!stored.referrer) stored.referrer = document.referrer || '';
    try {
      sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(stored));
    } catch (_) {}
    return stored;
  }

  function updateGtagConsent(granted) {
    var state = granted ? 'granted' : 'denied';
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    gtag('consent', 'update', {
      ad_storage: state,
      analytics_storage: state,
      ad_user_data: state,
      ad_personalization: state
    });
    window.dataLayer.push({ event: 'hiweb_consent_update', consent_state: state });
  }

  function initConsentBanner() {
    var banner = document.getElementById('cookie-banner');
    if (!banner) return;
    var saved = null;
    try { saved = localStorage.getItem(CONSENT_KEY); } catch (_) {}
    if (saved === 'granted' || saved === 'denied') {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    var acceptBtn = document.getElementById('cookie-accept');
    var essentialBtn = document.getElementById('cookie-essential');
    function saveChoice(choice) {
      try { localStorage.setItem(CONSENT_KEY, choice); } catch (_) {}
      updateGtagConsent(choice === 'granted');
      banner.hidden = true;
    }
    if (acceptBtn) acceptBtn.addEventListener('click', function () { saveChoice('granted'); });
    if (essentialBtn) essentialBtn.addEventListener('click', function () { saveChoice('denied'); });
  }

  function setFieldError(input, message) {
    var errEl = document.getElementById(input.id + '-error');
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      if (errEl) {
        errEl.textContent = message;
        errEl.classList.add('is-visible');
      }
      return false;
    }
    input.removeAttribute('aria-invalid');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.remove('is-visible');
    }
    return true;
  }

  function postWebhookWithTimeout(payload, timeoutMs) {
    if (!WEBHOOK_URL || WEBHOOK_URL.indexOf('{{') !== -1) {
      return Promise.resolve({ ok: false, skipped: true });
    }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, timeoutMs);
    return fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) { clearTimeout(timer); return res; })
      .catch(function () { clearTimeout(timer); return { ok: false, error: true }; });
  }

  function initHomeForm(attribution) {
    var form = document.getElementById('home-contact-form');
    if (!form) return;

    var whatsappInput = form.elements.whatsapp;
    var submitBtn = document.getElementById('home-submit-btn');
    var statusEl = document.getElementById('home-form-status');
    var cookieBanner = document.getElementById('cookie-banner');
    var isSubmitting = false;

    if (whatsappInput) {
      whatsappInput.addEventListener('input', function (e) {
        e.target.value = formatBrPhone(e.target.value);
      });
    }

    form.addEventListener('focusin', function () {
      if (cookieBanner && !cookieBanner.hidden) cookieBanner.classList.add('is-keyboard-hidden');
    });
    form.addEventListener('focusout', function () {
      if (cookieBanner && !cookieBanner.hidden) {
        setTimeout(function () {
          if (!form.contains(document.activeElement)) cookieBanner.classList.remove('is-keyboard-hidden');
        }, 150);
      }
    });
    form.addEventListener('input', function (e) {
      if (e.target && e.target.getAttribute('aria-invalid') === 'true') setFieldError(e.target, '');
    });
    form.addEventListener('change', function (e) {
      if (e.target && e.target.getAttribute('aria-invalid') === 'true') setFieldError(e.target, '');
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (isSubmitting) return;

      var isValid = true;
      var firstInvalid = null;
      function fail(el, msg) {
        setFieldError(el, msg);
        isValid = false;
        if (!firstInvalid) firstInvalid = el;
      }

      if (!form.elements.nome.value.trim() || form.elements.nome.value.trim().length < 2) {
        fail(form.elements.nome, 'Informe seu nome completo.');
      } else { setFieldError(form.elements.nome, ''); }

      if (!form.elements.empresa.value.trim()) {
        fail(form.elements.empresa, 'Informe o nome da sua empresa.');
      } else { setFieldError(form.elements.empresa, ''); }

      var phoneDigits = onlyDigits(form.elements.whatsapp.value);
      if (phoneDigits.length >= 12 && phoneDigits.slice(0, 2) === '55') phoneDigits = phoneDigits.slice(2);
      phoneDigits = phoneDigits.slice(0, 11);
      if (phoneDigits.length < 10 || phoneDigits.length > 11) {
        fail(form.elements.whatsapp, 'Informe um WhatsApp válido com DDD.');
      } else { setFieldError(form.elements.whatsapp, ''); }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.elements.email.value.trim())) {
        fail(form.elements.email, 'Informe um e-mail válido.');
      } else { setFieldError(form.elements.email, ''); }

      if (!form.elements.servico.value) {
        fail(form.elements.servico, 'Selecione um serviço de interesse.');
      } else { setFieldError(form.elements.servico, ''); }

      if (!form.elements.lgpd_consent.checked) {
        fail(form.elements.lgpd_consent, 'Concorde com a Política de Privacidade para continuar.');
      } else { setFieldError(form.elements.lgpd_consent, ''); }

      if (!isValid) {
        if (firstInvalid) firstInvalid.focus();
        if (statusEl) {
          statusEl.textContent = 'Revise os campos destacados acima.';
          statusEl.classList.add('form-status--error');
        }
        return;
      }

      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Enviando...';
      }
      if (statusEl) {
        statusEl.textContent = 'Registrando sua solicitação...';
        statusEl.classList.remove('form-status--error');
      }

      var eventId = generateEventId();
      var servicoSelect = form.elements.servico;
      var servicoLabel = servicoSelect.options[servicoSelect.selectedIndex]
        ? servicoSelect.options[servicoSelect.selectedIndex].text
        : servicoSelect.value;

      var payload = {
        event_id: eventId,
        timestamp_iso: new Date().toISOString(),
        origin_form: 'home',
        nome: form.elements.nome.value.trim(),
        empresa: form.elements.empresa.value.trim(),
        whatsapp: form.elements.whatsapp.value.trim(),
        whatsapp_digits: phoneDigits,
        email: form.elements.email.value.trim().toLowerCase(),
        objetivo: servicoSelect.value,
        objetivo_label: servicoLabel,
        lgpd_consent: true,
        utm_source: attribution.utm_source || 'site_home',
        utm_medium: attribution.utm_medium || '',
        utm_campaign: attribution.utm_campaign || 'institucional',
        gclid: attribution.gclid || '',
        fbclid: attribution.fbclid || '',
        landing_page: attribution.landing_page || window.location.href,
        referrer: attribution.referrer || ''
      };

      try {
        sessionStorage.setItem(LAST_LEAD_KEY, JSON.stringify({
          event_id: eventId,
          nome: payload.nome,
          empresa: payload.empresa,
          objetivo_label: payload.objetivo_label,
          utm_source: payload.utm_source,
          utm_campaign: payload.utm_campaign
        }));
      } catch (_) {}

      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: 'hiweb_lead_submit',
        event_id: eventId,
        lead_origin: 'home',
        lead_service: payload.objetivo,
        user_data: {
          email: payload.email,
          phone_number: '+55' + payload.whatsapp_digits
        }
      });

      postWebhookWithTimeout(payload, 2500).then(function () {
        window.location.href = 'obrigado/?eid=' + encodeURIComponent(eventId);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var attribution = captureAttribution();
    initConsentBanner();
    initHomeForm(attribution);
  });
})();
