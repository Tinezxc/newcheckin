
(() => {
  'use strict';

  // ==========================================
  // CMDI CLIENT SERVICE REQUEST
  // Clean and corrected version
  // ==========================================

  const db = window.supabaseClient;
  const $ = (id) => document.getElementById(id);

  // HTML ELEMENTS
  const form = $('serviceRequestForm');
  const messageEl = $('pageMessage');
  const historyEl = $('requestHistoryList');
  const submitButton = $('submitRequestBtn');

  const categorySelect = $('requestCategory');
  const subjectInput = $('requestSubject');
  const descriptionInput = $('requestDescription');

  const refreshButton = $('refreshServiceRequests');
  const stayInfoEl = $('serviceRequestStayInfo');

  const categoryButtons = document.querySelectorAll(
    '[data-category]'
  );

  // STATE
  let currentUserId = null;
  let canSubmit = false;
  let submitting = false;
  let initialized = false;

  // ==========================================
  // MESSAGES
  // ==========================================

  function showMessage(message, type = 'info') {
    if (!messageEl) return;

    messageEl.textContent = message;
    messageEl.className = `sr-page-message ${type}`;
    messageEl.hidden = false;
  }

  function clearMessage() {
    if (!messageEl) return;

    messageEl.textContent = '';
    messageEl.hidden = true;
    messageEl.className = 'sr-page-message';
  }

  function showEmptyHistory(message) {
    if (!historyEl) return;

    historyEl.replaceChildren();

    const empty = document.createElement('div');
    empty.className = 'sr-history-empty';
    empty.textContent = message;

    historyEl.appendChild(empty);
  }

  // ==========================================
  // FORM STATE
  // ==========================================

  function setFormEnabled(enabled) {
    canSubmit = Boolean(enabled);

    const disabled = !canSubmit || submitting;

    if (form) {
      form.querySelectorAll(
        'input, select, textarea'
      ).forEach((element) => {
        element.disabled = disabled;
      });
    }

    categoryButtons.forEach((button) => {
      button.disabled = disabled;
    });

    if (submitButton) {
      submitButton.disabled = disabled;
      submitButton.textContent = submitting
        ? 'Submitting request…'
        : 'Submit Service Request';
    }
  }

  function setSubmitting(value) {
    submitting = Boolean(value);
    setFormEnabled(canSubmit);
  }

  // ==========================================
  // LABEL HELPERS
  // ==========================================

  function labelForType(type) {
    const normalized = String(type || '').toLowerCase();

    if (normalized === 'housekeeping') {
      return 'Housekeeping';
    }

    if (normalized === 'maintenance') {
      return 'Maintenance';
    }

    return 'Service Request';
  }

  function labelForStatus(status) {
    const normalized = String(status || '').toLowerCase();

    const labels = {
      submitted: 'Submitted',
      pending: 'Pending',
      assigned: 'Assigned',
      in_progress: 'In Progress',
      completed: 'Completed',
      cancelled: 'Cancelled'
    };

    return labels[normalized] ||
      String(status || 'Submitted')
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function classForStatus(status) {
    const normalized = String(status || '').toLowerCase();

    const allowed = [
      'submitted',
      'pending',
      'assigned',
      'in_progress',
      'completed',
      'cancelled'
    ];

    return allowed.includes(normalized)
      ? `status-${normalized}`
      : 'status-submitted';
  }

  function formatDate(value) {
    if (!value) return 'Date unavailable';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return 'Date unavailable';
    }

    return new Intl.DateTimeFormat('en-PH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(date);
  }

  // ==========================================
  // REQUEST DETAILS
  // ==========================================

  function extractSubject(details) {
    const value = String(details || '');

    const match = value.match(
      /^Subject:\s*([^\r\n]+)/i
    );

    return match
      ? match[1].trim()
      : 'Service Request';
  }

  function extractDescription(details) {
    return String(details || '')
      .replace(
        /^Subject:\s*[^\r\n]*\r?\n\s*/i,
        ''
      )
      .replace(/^Description:\s*/i, '')
      .trim();
  }

  // ==========================================
  // CATEGORY SELECTION
  // ==========================================

  function updateCategoryCards() {
    const selected = categorySelect?.value || '';

    categoryButtons.forEach((button) => {
      const active =
        button.dataset.category === selected;

      button.classList.toggle('is-selected', active);

      button.setAttribute(
        'aria-pressed',
        String(active)
      );
    });
  }

  function selectCategory(category) {
    if (!categorySelect || !canSubmit || submitting) {
      return;
    }

    categorySelect.value = category;

    updateCategoryCards();
    clearMessage();
  }

  // ==========================================
  // RENDER REQUEST HISTORY
  // ==========================================

  function renderHistory(requests) {
    if (!historyEl) return;

    historyEl.replaceChildren();

    if (!Array.isArray(requests) || requests.length === 0) {
      showEmptyHistory(
        'You have no service requests yet. Your submitted requests will appear here.'
      );

      return;
    }

    requests.forEach((request) => {
      const card = document.createElement('article');
      card.className = 'request-history-item';

      // HEADER
      const header = document.createElement('div');
      header.className = 'request-history-header';

      const headingWrap = document.createElement('div');

      const category = document.createElement('small');
      category.textContent = labelForType(request.type);
      category.style.display = 'block';
      category.style.marginBottom = '5px';

      const subject = document.createElement('strong');
      subject.className = 'request-history-subject';
      subject.textContent = extractSubject(request.details);

      headingWrap.append(category, subject);

      const status = document.createElement('span');
      status.className =
        `request-status ${classForStatus(request.status)}`;

      status.textContent = labelForStatus(request.status);

      header.append(headingWrap, status);

      // DESCRIPTION
      const description = document.createElement('p');
      description.className = 'request-history-details';

      description.textContent =
        extractDescription(request.details) ||
        'No additional details provided.';

      // FOOTER
      const footer = document.createElement('div');
      footer.className = 'request-history-date';

      const requestNumber = document.createElement('span');
      requestNumber.textContent = `Request #${request.id}`;

      const date = document.createElement('span');
      date.textContent = formatDate(request.created_at);

      footer.append(requestNumber, date);

      card.append(header, description, footer);

      historyEl.appendChild(card);
    });
  }

  // ==========================================
  // LOAD SERVICE REQUEST HISTORY
  // ==========================================

  async function loadHistory() {
    if (!db) {
      throw new Error(
        'Supabase is not initialized. Check js/supabase-client.js.'
      );
    }

    const { data, error } = await db.rpc(
      'get_my_client_service_requests'
    );

    if (error) throw error;

    if (!data || data.ok !== true) {
      throw new Error(
        data?.message ||
        'Could not load your service request history.'
      );
    }

    // ACCOMMODATION INFORMATION
    if (stayInfoEl) {
      if (
        data.has_active_stay &&
        data.room?.room_number
      ) {
        stayInfoEl.textContent =
          `Your current accommodation: Room ${data.room.room_number} · Floor ${data.room.floor}`;

        stayInfoEl.className =
          'service-request-stay-info is-ready';
      } else {
        stayInfoEl.textContent =
          'A checked-in room on Floor 2 or Floor 3 is required before submitting a service request.';

        stayInfoEl.className =
          'service-request-stay-info is-warning';
      }
    }

    renderHistory(data.requests || []);

    return data;
  }

  // ==========================================
  // CHECK CLIENT ACCOUNT
  // ==========================================

  async function checkClientAccess(userId) {
    const { data: profile, error } = await db
      .from('profiles')
      .select('role,status,registration_status')
      .eq('id', userId)
      .single();

    if (error) throw error;

    if (
      !profile ||
      String(profile.role || '').toLowerCase() !== 'client'
    ) {
      throw new Error(
        'This page is for CMDI client accounts.'
      );
    }

    const active =
      String(profile.status || 'active').toLowerCase() === 'active';

    const verified =
      String(profile.registration_status || '').toLowerCase() === 'verified';

    if (!active) {
      throw new Error(
        'Your account is inactive. Please contact CMDI Front Desk.'
      );
    }

    if (!verified) {
      throw new Error(
        'Your CMDI registration must be verified before submitting a request.'
      );
    }

    return {
      active,
      verified
    };
  }

  // ==========================================
  // SUBMIT SERVICE REQUEST
  // ==========================================

  async function submitRequest(event) {
    event.preventDefault();

    if (submitting) return;

    if (!canSubmit) {
      showMessage(
        'You need an active room stay before submitting a service request.',
        'error'
      );

      return;
    }

    clearMessage();

    const type = categorySelect?.value || '';
    const subject = subjectInput?.value.trim() || '';
    const description = descriptionInput?.value.trim() || '';

    if (!['housekeeping', 'maintenance'].includes(type)) {
      showMessage(
        'Please choose Housekeeping or Maintenance.',
        'error'
      );

      categorySelect?.focus();
      return;
    }

    if (!subject) {
      showMessage(
        'Please enter a subject for your request.',
        'error'
      );

      subjectInput?.focus();
      return;
    }

    if (description.length < 8) {
      showMessage(
        'Please describe your request using at least 8 characters.',
        'error'
      );

      descriptionInput?.focus();
      return;
    }

    const details =
      `Subject: ${subject}\n\nDescription: ${description}`;

    if (details.length > 1000) {
      showMessage(
        'Your subject and description must fit within 1,000 characters combined.',
        'error'
      );

      return;
    }

    setSubmitting(true);

    try {
      const { data, error } = await db.rpc(
        'create_client_service_request',
        {
          p_type: type,
          p_details: details
        }
      );

      if (error) throw error;

      if (!data || data.ok !== true) {
        throw new Error(
          data?.message ||
          'The system did not confirm that your request was saved.'
        );
      }

      if (form) form.reset();

      updateCategoryCards();

      showMessage(
        `Your ${labelForType(type).toLowerCase()} request was submitted successfully.`,
        'success'
      );

      // REFRESH HISTORY
      try {
        await loadHistory();
      } catch (historyError) {
        console.error(
          '[CMDI Service Request] History refresh failed:',
          historyError
        );

        showMessage(
          'Your request was submitted, but history could not refresh. Please refresh the history.',
          'info'
        );
      }

    } catch (error) {
      console.error(
        '[CMDI Service Request] Submission failed:',
        error
      );

      showMessage(
        error.message ||
        'Unable to submit your request. Please try again.',
        'error'
      );

    } finally {
      setSubmitting(false);
    }
  }

  // ==========================================
  // REFRESH HISTORY
  // ==========================================

  async function refreshHistory(button) {
    if (button?.disabled) return;

    if (button) {
      button.disabled = true;
      button.textContent = 'Refreshing…';
    }

    try {
      await loadHistory();

      showMessage(
        'Your service request history is up to date.',
        'success'
      );

    } catch (error) {
      console.error(
        '[CMDI Service Request] Refresh failed:',
        error
      );

      showMessage(
        error.message ||
        'Could not refresh your request history.',
        'error'
      );

    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Refresh history';
      }
    }
  }

  // ==========================================
  // INITIALIZE PAGE
  // ==========================================

  async function boot() {
    if (initialized) return;

    initialized = true;

    setFormEnabled(false);

    showEmptyHistory(
      'Loading your request history…'
    );

    try {
      if (!db) {
        throw new Error(
          'Supabase is not initialized. Please check js/supabase-client.js.'
        );
      }

      // CHECK LOGIN SESSION
      const {
        data: sessionData,
        error: sessionError
      } = await db.auth.getSession();

      if (sessionError) throw sessionError;

      const user = sessionData?.session?.user;

      if (!user?.id) {
        window.location.replace('index.html');
        return;
      }

      currentUserId = user.id;

      // CHECK CLIENT ACCESS
      const access = await checkClientAccess(
        currentUserId
      );

      if (!access.active || !access.verified) {
        throw new Error(
          'Your CMDI account is not eligible to use Service Request.'
        );
      }

      // LOAD HISTORY
      const history = await loadHistory();

      // ENABLE FORM ONLY WITH ACTIVE STAY
      setFormEnabled(
        Boolean(history.has_active_stay)
      );

      if (!history.has_active_stay) {
        showMessage(
          'You can submit a service request after you have an active room stay on Floor 2 or Floor 3.',
          'info'
        );
      }

      updateCategoryCards();

    } catch (error) {
      console.error(
        '[CMDI Service Request] Page initialization failed:',
        error
      );

      setFormEnabled(false);

      showMessage(
        error.message ||
        'Unable to load Service Request. Please refresh or contact CMDI Front Desk.',
        'error'
      );

      showEmptyHistory(
        'Unable to load your service request history.'
      );
    }
  }

  // ==========================================
  // EVENT LISTENERS
  // ==========================================

  // FORM SUBMISSION
  form?.addEventListener(
    'submit',
    submitRequest
  );

  // CATEGORY SELECT
  categorySelect?.addEventListener(
    'change',
    () => {
      updateCategoryCards();
      clearMessage();
    }
  );

  // CATEGORY BUTTONS
  categoryButtons.forEach((button) => {
    button.addEventListener('click', () => {
      selectCategory(
        button.dataset.category || ''
      );
    });
  });

  // REFRESH HISTORY
  refreshButton?.addEventListener('click', () => {
    refreshHistory(refreshButton);
  });

  // ==========================================
  // START
  // ==========================================

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      boot,
      { once: true }
    );
  } else {
    boot();
  }

})();
