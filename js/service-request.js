
(() => {
  'use strict';

<<<<<<< HEAD
  const db = window.supabaseClient;
  const $ = (id) => document.getElementById(id);

=======
  // ==========================================
  // CMDI CLIENT SERVICE REQUEST
  // Compatible with the supplied service-request.html
  // Uses existing Supabase RPC functions.
  // ==========================================

  const db = window.supabaseClient;
  const $ = (id) => document.getElementById(id);

  // HTML ELEMENTS
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
  const form = $('serviceRequestForm');
  const messageEl = $('pageMessage');
  const historyEl = $('requestHistoryList');
  const submitButton = $('submitRequestBtn');
  const categorySelect = $('requestCategory');
  const subjectInput = $('requestSubject');
  const descriptionInput = $('requestDescription');
<<<<<<< HEAD
  const categoryButtons = document.querySelectorAll('[data-category]');

  let canSubmit = false;
  let submitting = false;
=======

  const categoryButtons = document.querySelectorAll(
    '[data-category]'
  );

  let currentUserId = null;
  let canSubmit = false;
  let submitting = false;
  let initialized = false;

  // ==========================================
  // MESSAGE HANDLING
  // ==========================================
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894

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

<<<<<<< HEAD
  function setFormEnabled(enabled) {
    canSubmit = Boolean(enabled);

    if (form) {
      form.querySelectorAll('input, select, textarea').forEach((element) => {
        element.disabled = !canSubmit || submitting;
      });
    }

    categoryButtons.forEach((button) => {
      button.disabled = !canSubmit || submitting;
    });

    if (submitButton) {
      submitButton.disabled = !canSubmit || submitting;
=======
  // ==========================================
  // FORM STATE
  // ==========================================

  function setFormEnabled(enabled) {
    canSubmit = Boolean(enabled);

    if (!form) return;

    const disabled = !canSubmit || submitting;

    form.querySelectorAll(
      'input, select, textarea'
    ).forEach((element) => {
      element.disabled = disabled;
    });

    categoryButtons.forEach((button) => {
      button.disabled = disabled;
    });

    if (submitButton) {
      submitButton.disabled = disabled;

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
      submitButton.textContent = submitting
        ? 'Submitting request…'
        : 'Submit Service Request';
    }
  }

  function setSubmitting(value) {
    submitting = Boolean(value);
    setFormEnabled(canSubmit);
  }

<<<<<<< HEAD
  function labelForType(type) {
    const normalized = String(type || '').toLowerCase();

    if (normalized === 'housekeeping') return 'Housekeeping';
    if (normalized === 'maintenance') return 'Maintenance';
=======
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
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894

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

<<<<<<< HEAD
  function statusClass(status) {
    const normalized = String(status || '').toLowerCase();

    if (normalized === 'assigned') return 'status-assigned';
    if (normalized === 'in_progress') return 'status-in_progress';
    if (normalized === 'completed') return 'status-completed';
    if (normalized === 'cancelled') return 'status-cancelled';

    return '';
=======
  function classForStatus(status) {
    const normalized = String(status || '').toLowerCase();

    const allowed = [
      'assigned',
      'in_progress',
      'completed',
      'cancelled'
    ];

    return allowed.includes(normalized)
      ? `status-${normalized}`
      : 'status-submitted';
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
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

<<<<<<< HEAD
  function extractSubject(details) {
    const text = String(details || '');
    const match = text.match(/^Subject:\s*([^\r\n]+)/i);

    return match ? match[1].trim() : 'Service Request';
=======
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
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
  }

  function extractDescription(details) {
    return String(details || '')
<<<<<<< HEAD
      .replace(/^Subject:\s*[^\r\n]*\r?\n\s*/i, '')
      .replace(/^Description:\s*/i, '')
      .trim();
  }

=======
      .replace(
        /^Subject:\s*[^\r\n]*\r?\n\s*/i,
        ''
      )
      .replace(
        /^Description:\s*/i,
        ''
      )
      .trim();
  }

  // ==========================================
  // CATEGORY BUTTONS
  // ==========================================

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
  function updateCategoryCards() {
    const selected = categorySelect?.value || '';

    categoryButtons.forEach((button) => {
<<<<<<< HEAD
      const active = button.dataset.category === selected;

      button.classList.toggle('is-selected', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

=======
      const active =
        button.dataset.category === selected;

      button.classList.toggle(
        'is-selected',
        active
      );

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

    const validCategories = [
      'housekeeping',
      'maintenance'
    ];

    if (!validCategories.includes(category)) {
      return;
    }

    categorySelect.value = category;
    updateCategoryCards();
    clearMessage();
  }

  // ==========================================
  // EMPTY HISTORY
  // ==========================================

  function showEmptyHistory(message) {
    if (!historyEl) return;

    historyEl.replaceChildren();

    const empty = document.createElement('div');

    empty.className = 'sr-history-empty';
    empty.textContent = message;

    historyEl.appendChild(empty);
  }

  // ==========================================
  // RENDER REQUEST HISTORY
  // ==========================================

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
  function renderHistory(requests) {
    if (!historyEl) return;

    historyEl.replaceChildren();

    if (!Array.isArray(requests) || requests.length === 0) {
<<<<<<< HEAD
      const empty = document.createElement('div');
      empty.className = 'sr-history-empty';
      empty.textContent = 'You have no service requests yet.';

      historyEl.appendChild(empty);
=======
      showEmptyHistory(
        'You have no service requests yet. Your submitted requests will appear here.'
      );

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
      return;
    }

    requests.forEach((request) => {
      const card = document.createElement('article');
<<<<<<< HEAD
      card.className = 'request-history-item';

      const header = document.createElement('div');
=======

      card.className = 'request-history-item';

      // HEADER
      const header = document.createElement('div');

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
      header.className = 'request-history-header';

      const headingWrap = document.createElement('div');

      const category = document.createElement('small');
<<<<<<< HEAD
      category.textContent = labelForType(request.type);

      const subject = document.createElement('strong');
      subject.className = 'request-history-subject';
      subject.textContent = extractSubject(request.details);

      headingWrap.append(category, subject);

      const status = document.createElement('span');
      status.className = `request-status ${statusClass(request.status)}`;
      status.textContent = labelForStatus(request.status);

      header.append(headingWrap, status);

      const description = document.createElement('p');
      description.className = 'request-history-details';
      description.textContent =
        extractDescription(request.details) ||
        'No additional details provided.';

      const date = document.createElement('small');
      date.className = 'request-history-date';
      date.textContent = formatDate(request.created_at);

      const requestNumber = document.createElement('small');
      requestNumber.className = 'request-history-date';
      requestNumber.textContent = `Request #${request.id}`;

      card.append(header, description, requestNumber, date);
=======

      category.textContent = labelForType(request.type);

      category.style.display = 'block';
      category.style.marginBottom = '5px';
      category.style.color = '#718078';

      const subject = document.createElement('strong');

      subject.className = 'request-history-subject';

      subject.textContent =
        extractSubject(request.details);

      headingWrap.append(category, subject);

      // STATUS
      const status = document.createElement('span');

      status.className =
        `request-status ${classForStatus(request.status)}`;

      status.textContent =
        labelForStatus(request.status);

      header.append(headingWrap, status);

      // DESCRIPTION
      const details = document.createElement('p');

      details.className = 'request-history-details';

      details.textContent =
        extractDescription(request.details) ||
        'No additional details provided.';

      // FOOTER
      const footer = document.createElement('div');

      footer.className = 'request-history-date';

      const requestNumber = document.createElement('span');

      requestNumber.textContent =
        `Request #${request.id}`;

      const date = document.createElement('span');

      date.textContent =
        formatDate(request.created_at);

      footer.append(requestNumber, date);

      card.append(header, details, footer);

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
      historyEl.appendChild(card);
    });
  }

<<<<<<< HEAD
  async function loadHistory() {
    if (!db) {
      throw new Error(
        'Supabase is not available. Check js/supabase-client.js.'
=======
  // ==========================================
  // LOAD SERVICE REQUEST HISTORY
  // ==========================================

  async function loadHistory() {
    if (!db) {
      throw new Error(
        'Supabase is not initialized. Check js/supabase-client.js.'
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
      );
    }

    const { data, error } = await db.rpc(
      'get_my_client_service_requests'
    );

    if (error) throw error;

    if (!data || data.ok !== true) {
      throw new Error(
<<<<<<< HEAD
        data?.message || 'Could not load your service request history.'
      );
    }

=======
        data?.message ||
        'Could not load your service request history.'
      );
    }

    // ACCOMMODATION INFORMATION
    const stayInfoEl = $('serviceRequestStayInfo');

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

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
    renderHistory(data.requests || []);

    return data;
  }

<<<<<<< HEAD
=======
  // ==========================================
  // CHECK CLIENT ACCOUNT
  // ==========================================

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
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
<<<<<<< HEAD
      throw new Error('This page is for CMDI client accounts.');
=======
      throw new Error(
        'This page is for CMDI client accounts.'
      );
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
    }

    const active =
      String(profile.status || 'active').toLowerCase() === 'active';

    const verified =
      String(profile.registration_status || '').toLowerCase() === 'verified';

<<<<<<< HEAD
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

    return true;
  }

  async function submitRequest(event) {
    event.preventDefault();

    if (submitting || !canSubmit) return;
=======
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
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894

    clearMessage();

    const type = categorySelect?.value || '';
<<<<<<< HEAD
    const subject = subjectInput?.value.trim() || '';
    const description = descriptionInput?.value.trim() || '';

    if (!['housekeeping', 'maintenance'].includes(type)) {
=======

    const subject =
      subjectInput?.value.trim() || '';

    const description =
      descriptionInput?.value.trim() || '';

    // VALIDATE CATEGORY
    if (
      !['housekeeping', 'maintenance'].includes(type)
    ) {
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
      showMessage(
        'Please choose Housekeeping or Maintenance.',
        'error'
      );

      categorySelect?.focus();
<<<<<<< HEAD
      return;
    }

    if (!subject) {
      showMessage('Please enter a subject.', 'error');
      subjectInput?.focus();
      return;
    }

=======

      return;
    }

    // VALIDATE SUBJECT
    if (!subject) {
      showMessage(
        'Please enter a subject for your request.',
        'error'
      );

      subjectInput?.focus();

      return;
    }

    // VALIDATE DESCRIPTION
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
    if (description.length < 8) {
      showMessage(
        'Please describe your request using at least 8 characters.',
        'error'
      );

      descriptionInput?.focus();
<<<<<<< HEAD
      return;
    }

=======

      return;
    }

    // EXISTING RPC FORMAT
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
    const details =
      `Subject: ${subject}\n\nDescription: ${description}`;

    if (details.length > 1000) {
      showMessage(
        'Your subject and description must fit within 1,000 characters combined.',
        'error'
      );
<<<<<<< HEAD
=======

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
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
<<<<<<< HEAD
          data?.message || 'The system did not confirm that your request was saved.'
        );
      }

      form.reset();
      updateCategoryCards();

      showMessage(
        `Your ${labelForType(type).toLowerCase()} request was submitted successfully.`,
        'success'
      );

=======
          data?.message ||
          'The system did not confirm that your request was saved.'
        );
      }

      // RESET FORM
      form.reset();

      updateCategoryCards();

      showMessage(
        `Your ${labelForType(type).toLowerCase()} request #${data.request_id} was submitted successfully.`,
        'success'
      );

      // REFRESH HISTORY
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
      try {
        await loadHistory();
      } catch (historyError) {
        console.error(
          '[CMDI Service Request] History refresh failed:',
          historyError
        );

        showMessage(
<<<<<<< HEAD
          'Your request was submitted, but history could not refresh. Please use Refresh history.',
=======
          `Your request #${data.request_id} was submitted, but the history could not refresh. Please reload the page.`,
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
          'info'
        );
      }

    } catch (error) {
      console.error(
        '[CMDI Service Request] Submission failed:',
        error
      );

      showMessage(
<<<<<<< HEAD
        error.message || 'Unable to submit your request. Please try again.',
=======
        error.message ||
        'Unable to submit your request. Please contact CMDI Front Desk.',
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
        'error'
      );

    } finally {
      setSubmitting(false);
    }
  }

<<<<<<< HEAD
  async function refreshHistory(button) {
    if (button) {
      button.disabled = true;
      button.textContent = 'Refreshing…';
    }

    try {
      await loadHistory();
=======
  // ==========================================
  // INITIALIZE PAGE
  // ==========================================

  async function boot() {
    if (initialized) return;

    initialized = true;

    setFormEnabled(false);
    showEmptyHistory('Loading your request history…');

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

      if (!access.active) {
        throw new Error(
          'Your account is inactive. Please contact CMDI Front Desk for assistance.'
        );
      }

      if (!access.verified) {
        throw new Error(
          'Your CMDI registration must be verified before submitting a service request.'
        );
      }

      // LOAD HISTORY
      const history = await loadHistory();

      // ENABLE ONLY IF ACTIVE STAY EXISTS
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

      if (
        historyEl &&
        historyEl.textContent.includes('Loading')
      ) {
        showEmptyHistory(
          'Unable to load your service request history.'
        );
      }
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

  // OPTIONAL REFRESH BUTTON
  const refreshButton = $('refreshServiceRequests');

  refreshButton?.addEventListener('click', async () => {
    if (refreshButton.disabled) return;

    refreshButton.disabled = true;
    refreshButton.textContent = 'Refreshing…';

    try {
      await loadHistory();

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
      showMessage(
        'Your service request history is up to date.',
        'success'
      );
<<<<<<< HEAD
=======

>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894
    } catch (error) {
      console.error(
        '[CMDI Service Request] Refresh failed:',
        error
      );

      showMessage(
<<<<<<< HEAD
        error.message || 'Could not refresh your request history.',
        'error'
      );
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Refresh history';
      }
    }
  }

  async function boot() {
    setFormEnabled(false);

    if (!db) {
      throw new Error(
        'Supabase is not initialized. Check js/supabase-client.js.'
      );
    }

    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    const user = data?.session?.user;

    if (!user?.id) {
      window.location.replace('index.html');
      return;
    }

    await checkClientAccess(user.id);

    const history = await loadHistory();

    setFormEnabled(Boolean(history.has_active_stay));

    if (!history.has_active_stay) {
      showMessage(
        'You need an active room stay before submitting a service request. Please contact Front Desk if you have already checked in.',
        'info'
      );
    }

    updateCategoryCards();
  }

  // Form submission
  form?.addEventListener('submit', submitRequest);

  // Category selection buttons
  categoryButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled || !categorySelect) return;

      categorySelect.value = button.dataset.category || '';
      updateCategoryCards();
    });
  });

  // Dropdown selection
  categorySelect?.addEventListener('change', updateCategoryCards);

  // Refresh history
  $('refreshServiceRequests')?.addEventListener('click', (event) => {
    refreshHistory(event.currentTarget);
  });

  // Initialize page.
  // Script is loaded with defer, so the HTML is already parsed.
  boot().catch((error) => {
    console.error(
      '[CMDI Service Request] Page initialization failed:',
      error
    );

    setFormEnabled(false);

    showMessage(
      error.message ||
      'Unable to load Service Request. Please refresh the page.',
      'error'
    );
  });
=======
        error.message ||
        'Could not refresh service request history.',
        'error'
      );

    } finally {
      refreshButton.disabled = false;
      refreshButton.textContent = 'Refresh history';
    }
  });

  // RUN AFTER HTML IS READY
  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      boot,
      { once: true }
    );
  } else {
    boot();
  }
>>>>>>> 06e09ef628f40756b5ee7cbf1084ef58f2131894

})();
