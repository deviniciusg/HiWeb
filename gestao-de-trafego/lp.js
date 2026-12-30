(function () {
  'use strict';

  var WEBHOOK_URL = '{{WEBHOOK_URL_CRM}}';
  var ATTRIBUTION_KEY = 'hiweb_attribution_v1';
  var LAST_LEAD_KEY = 'hiweb_last_lead';
  var CONSENT_KEY = 'hiweb_consent_v2';

  /* ========================================================================
     1. Utilitários de Rastreamento (UTMs, Click IDs, Cookies Meta)
     ======================================================================== */
  function getCookie(name) {
    var match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/([$?*|{}()[\]\\/+^])/g, '\\$1') + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : '';
  }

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
      if (val) {
        stored[k] = val.trim();
      } else if (!stored[k]) {
        stored[k] = '';
      }
    });

    stored._fbp = getCookie('_fbp') || stored._fbp || '';
    stored._fbc = getCookie('_fbc') || stored._fbc || '';
    if (!stored.landing_page) {
      stored.landing_page = window.location.href;
    }
    if (!stored.referrer) {
      stored.referrer = document.referrer || '';
    }

    try {
      sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(stored));
    } catch (_) {
      // Ignore storage quota / privacy mode errors
    }

    return stored;
  }

  /* ========================================================================
     2. Consent Mode v2 (Banner LGPD Leve)
     ======================================================================== */
  function updateGtagConsent(granted) {
    var state = granted ? 'granted' : 'denied';
    window.dataLayer = window.dataLayer || [];
    function gtag() {
      window.dataLayer.push(arguments);
    }
    gtag('consent', 'update', {
      ad_storage: state,
      analytics_storage: state,
      ad_user_data: state,
      ad_personalization: state
    });
    window.dataLayer.push({
      event: 'hiweb_consent_update',
      consent_state: state
    });
  }

  function initConsentBanner() {
    var banner = document.getElementById('cookie-banner');
    if (!banner) return;

    var saved = null;
    try {
      saved = localStorage.getItem(CONSENT_KEY);
    } catch (_) {
      saved = null;
    }

    if (saved === 'granted' || saved === 'denied') {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;

    var acceptBtn = document.getElementById('cookie-accept');
    var essentialBtn = document.getElementById('cookie-essential');

    function saveChoice(choice) {
      try {
        localStorage.setItem(CONSENT_KEY, choice);
      } catch (_) {}
      updateGtagConsent(choice === 'granted');
      banner.hidden = true;
    }

    if (acceptBtn) {
      acceptBtn.addEventListener('click', function () {
        saveChoice('granted');
      });
    }
    if (essentialBtn) {
      essentialBtn.addEventListener('click', function () {
        saveChoice('denied');
      });
    }
  }

  /* ========================================================================
     3. Máscara de WhatsApp BR & Validação Acessível
     ======================================================================== */
  function onlyDigits(str) {
    return (str || '').replace(/\D/g, '');
  }

  function formatBrPhone(value) {
    var digits = onlyDigits(value);
    // Remove código do país +55 quando preenchido via autofill do iOS/Android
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

  function validateForm(form) {
    var isValid = true;
    var firstInvalid = null;

    function fail(el, msg) {
      setFieldError(el, msg);
      isValid = false;
      if (!firstInvalid) firstInvalid = el;
    }

    var nome = form.elements.nome;
    if (!nome.value.trim() || nome.value.trim().length < 2) {
      fail(nome, 'Informe seu nome completo.');
    } else {
      setFieldError(nome, '');
    }

    var empresa = form.elements.empresa;
    if (!empresa.value.trim()) {
      fail(empresa, 'Informe o nome da sua empresa.');
    } else {
      setFieldError(empresa, '');
    }

    var whatsapp = form.elements.whatsapp;
    var phoneDigits = onlyDigits(whatsapp.value);
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      fail(whatsapp, 'Informe um WhatsApp válido com DDD (10 ou 11 dígitos).');
    } else {
      setFieldError(whatsapp, '');
    }

    var email = form.elements.email;
    var emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailPattern.test(email.value.trim())) {
      fail(email, 'Informe um e-mail válido.');
    } else {
      setFieldError(email, '');
    }

    ['segmento', 'verba_midia', 'objetivo'].forEach(function (fieldName) {
      var select = form.elements[fieldName];
      if (!select.value) {
        fail(select, 'Selecione uma opção.');
      } else {
        setFieldError(select, '');
      }
    });

    var consent = form.elements.lgpd_consent;
    if (!consent.checked) {
      fail(consent, 'Você precisa concordar com a Política de Privacidade para continuar.');
    } else {
      setFieldError(consent, '');
    }

    if (firstInvalid) {
      firstInvalid.focus();
    }

    return isValid;
  }

  /* ========================================================================
     4. Classificação de Lead Tier & Envio ao Webhook
     ======================================================================== */
  function classifyLeadTier(verbaMidia) {
    if (verbaMidia === '3000_10000' || verbaMidia === 'acima_10000') return 'tier_a';
    if (verbaMidia === '1500_3000') return 'tier_b';
    return 'tier_c';
  }

  function postWebhookWithTimeout(payload, timeoutMs) {
    if (!WEBHOOK_URL || WEBHOOK_URL.indexOf('{{') !== -1) {
      console.info('[HiWeb LP] Webhook placeholder ativo. Payload simulado:', payload);
      return Promise.resolve({ ok: false, skipped: true });
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (controller) controller.abort();
    }, timeoutMs);

    return fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        clearTimeout(timer);
        return res;
      })
      .catch(function (err) {
        clearTimeout(timer);
        console.warn('[HiWeb LP] Falha não bloqueante ao enviar webhook:', err);
        return { ok: false, error: true };
      });
  }

  function initLeadForm(attribution) {
    var form = document.getElementById('lead-form');
    if (!form) return;

    var whatsappInput = form.elements.whatsapp;
    var submitBtn = document.getElementById('lead-submit-btn');
    var formStatus = document.getElementById('form-status');
    var isSubmitting = false;

    if (whatsappInput) {
      whatsappInput.addEventListener('input', function (e) {
        e.target.value = formatBrPhone(e.target.value);
      });
    }

    // Limpa erro inline ao editar campo e evita sobreposição do banner LGPD com teclado mobile
    var cookieBanner = document.getElementById('cookie-banner');
    form.addEventListener('focusin', function () {
      if (cookieBanner && !cookieBanner.hidden) {
        cookieBanner.classList.add('is-keyboard-hidden');
      }
    });
    form.addEventListener('focusout', function () {
      if (cookieBanner && !cookieBanner.hidden) {
        setTimeout(function () {
          if (!form.contains(document.activeElement)) {
            cookieBanner.classList.remove('is-keyboard-hidden');
          }
        }, 150);
      }
    });
    form.addEventListener('input', function (e) {
      if (e.target && e.target.getAttribute('aria-invalid') === 'true') {
        setFieldError(e.target, '');
      }
    });
    form.addEventListener('change', function (e) {
      if (e.target && e.target.getAttribute('aria-invalid') === 'true') {
        setFieldError(e.target, '');
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (isSubmitting) return;

      if (!validateForm(form)) {
        if (formStatus) {
          formStatus.textContent = 'Revise os campos destacados acima.';
          formStatus.classList.add('form-status--error');
        }
        return;
      }

      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Enviando...';
      }
      if (formStatus) {
        formStatus.textContent = 'Registrando sua solicitação...';
        formStatus.classList.remove('form-status--error');
      }

      var eventId = generateEventId();
      var verbaMidia = form.elements.verba_midia.value;
      var leadTier = classifyLeadTier(verbaMidia);
      var whatsappDigits = onlyDigits(form.elements.whatsapp.value);
      if (whatsappDigits.length >= 12 && whatsappDigits.slice(0, 2) === '55') {
        whatsappDigits = whatsappDigits.slice(2);
      }
      whatsappDigits = whatsappDigits.slice(0, 11);
      var objetivoSelect = form.elements.objetivo;
      var objetivoLabel = objetivoSelect.options[objetivoSelect.selectedIndex]
        ? objetivoSelect.options[objetivoSelect.selectedIndex].text
        : form.elements.objetivo.value;

      var payload = {
        event_id: eventId,
        timestamp_iso: new Date().toISOString(),
        lead_tier: leadTier,
        nome: form.elements.nome.value.trim(),
        empresa: form.elements.empresa.value.trim(),
        whatsapp: form.elements.whatsapp.value.trim(),
        whatsapp_digits: whatsappDigits,
        email: form.elements.email.value.trim().toLowerCase(),
        segmento: form.elements.segmento.value,
        verba_midia: verbaMidia,
        objetivo: form.elements.objetivo.value,
        objetivo_label: objetivoLabel,
        lgpd_consent: true,
        utm_source: attribution.utm_source || '',
        utm_medium: attribution.utm_medium || '',
        utm_campaign: attribution.utm_campaign || '',
        utm_content: attribution.utm_content || '',
        utm_term: attribution.utm_term || '',
        gclid: attribution.gclid || '',
        fbclid: attribution.fbclid || '',
        _fbp: attribution._fbp || '',
        _fbc: attribution._fbc || '',
        landing_page: attribution.landing_page || window.location.href,
        referrer: attribution.referrer || ''
      };

      try {
        sessionStorage.setItem(LAST_LEAD_KEY, JSON.stringify({
          event_id: eventId,
          nome: payload.nome,
          empresa: payload.empresa,
          objetivo_label: payload.objetivo_label,
          lead_tier: leadTier,
          utm_source: payload.utm_source,
          utm_campaign: payload.utm_campaign
        }));
      } catch (_) {}

      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: 'hiweb_lead_submit',
        event_id: eventId,
        lead_tier: leadTier,
        lead_segment: payload.segmento,
        lead_budget_range: payload.verba_midia,
        user_data: {
          email: payload.email,
          phone_number: '+55' + payload.whatsapp_digits
        }
      });

      postWebhookWithTimeout(payload, 2500).then(function () {
        window.location.href = '../obrigado/?eid=' + encodeURIComponent(eventId);
      });
    });
  }

  /* ========================================================================
     Bootstrap
     ======================================================================== */
  document.addEventListener('DOMContentLoaded', function () {
    var attribution = captureAttribution();
    initConsentBanner();
    initLeadForm(attribution);
  });
})();
