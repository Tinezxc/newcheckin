(() => {
  'use strict';

  const db = window.supabaseClient;
  const $ = (id) => document.getElementById(id);

  const form = $('serviceRequestForm');
  const messageEl = $('serviceRequestMessage');
  const historyEl = $('serviceRequestHistory');
  const emptyEl = $('serviceRequestEmpty');
  const stayInfoEl = $('serviceRequestStayInfo');
  const submitButton = $('submitRequestBtn');
  const categorySelect = $('requestCategory');
  const subjectInput = $('requestSubject');
  const descriptionInput = $('requestDescription');

  let currentUserId = null;
  let canSubmit = false;
  let submitting = false;

  function showMessage(message, type = 'info') {
    if (!messageEl) return;
    messageEl.textContent = message;
    messageEl.className = `portal-alert service-request-message${type === 'success' ? ' success' : type === 'error' ? ' error' : ' info'}`;
    messageEl.hidden = false;
  }

  function clearMessage() {
    if (!messageEl) return;
    messageEl.hidden = true;
    messageEl.textContent = '';
  }

  function setFormEnabled(enabled) {
    canSubmit = Boolean(enabled);
    if (!form) return;
    form.querySelectorAll('input, select, textarea, button[type="submit"]').forEach((element) => {
      element.disabled = !canSubmit || submitting;
    });
    document.querySelectorAll('[data-service-category]').forEach((button) => {
      button.disabled = !canSubmit || submitting;
    });
    if (submitButton) {
      submitButton.disabled = !canSubmit || submitting;
      submitButton.textContent = submitting ? 'Submitting request…' : 'Submit Service Request';
    }
  }

  function setSubmitting(value) {
    submitting = Boolean(value);
    setFormEnabled(canSubmit);
  }

  function labelForType(type) {
    const normalized = String(type || '').toLowerCase();
    if (normalized === 'housekeeping') return 'Housekeeping';
    if (normalized === 'maintenance') return 'Maintenance';
    return 'Service Request';
  }

  function labelForStatus(status) {
    const normalized = String(status || '').toLowerCase();
    const labels = {
      submitted: 'Submitted',
      assigned: 'Assigned',
      in_progress: 'In Progress',
      completed: 'Completed',
      cancelled: 'Cancelled'
    };
    return labels[normalized] || String(status || 'Submitted').replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function classForStatus(status) {
    const normalized = String(status || '').toLowerCase();
    if (normalized === 'completed') return 'is-completed';
    if (normalized === 'cancelled') return 'is-cancelled';
    if (normalized === 'in_progress') return 'is-progress';
    if (normalized === 'assigned') return 'is-assigned';
    return 'is-submitted';
  }

  function formatDate(value) {
    if (!value) return 'Date unavailable';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Date unavailable';
    return new Intl.DateTimeFormat('en-PH', {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit'
    }).format(date);
  }

  function extractSubject(details) {
    const text = String(details || '');
    const match = text.match(/^Subject:\s*([^\r\n]+)/i);
    return match ? match[1].trim() : labelForType('');
  }

  function extractDescription(details) {
    const text = String(details || '');
    return text
      .replace(/^Subject:\s*[^\r\n]*\r?\n\s*/i, '')
      .replace(/^Description:\s*/i, '')
      .trim();
  }

  function renderHistory(requests) {
    if (!historyEl || !emptyEl) return;
    historyEl.replaceChildren();

    if (!Array.isArray(requests) || requests.length === 0) {
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;

    requests.forEach((request) => {
      const card = document.createElement('article');
      card.className = 'service-request-item';

      const top = document.createElement('div');
      top.className = 'service-request-item-top';

      const headingWrap = document.createElement('div');
      headingWrap.className = 'service-request-item-heading';

      const category = document.createElement('span');
      category.className = 'service-request-item-category';
      category.textContent = labelForType(request.type);

      const title = document.createElement('h3');
      title.textContent = extractSubject(request.details) || labelForType(request.type);

      headingWrap.append(category, title);

      const status = document.createElement('span');
      status.className = `service-request-status ${classForStatus(request.status)}`;
      status.textContent = labelForStatus(request.status);

      top.append(headingWrap, status);

      const description = document.createElement('p');
      description.className = 'service-request-item-description';
      description.textContent = extractDescription(request.details) || 'No additional details provided.';

      const meta = document.createElement('div');
      meta.className = 'service-request-item-meta';

      const requestNumber = document.createElement('span');
      requestNumber.textContent = `Request #${request.id}`;

      const created = document.createElement('span');
      created.textContent = formatDate(request.created_at);

      meta.append(requestNumber, created);
      card.append(top, description, meta);
      historyEl.append(card);
    });
  }

  function updateCategoryCards() {
    const selected = categorySelect?.value || '';
    document.querySelectorAll('[data-service-category]').forEach((button) => {
      const active = button.dataset.serviceCategory === selected;
      button.classList.toggle('is-selected', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  async function loadHistory() {
    if (!db) throw new Error('Supabase is not available. Please check js/supabase-client.js.');

    const { data, error } = await db.rpc('get_my_client_service_requests');
    if (error) throw error;
    if (!data || data.ok !== true) {
      throw new Error(data?.message || 'Could not load your service request history.');
    }

    const room = data.room;
    if (stayInfoEl) {
      if (data.has_active_stay && room?.room_number) {
        stayInfoEl.textContent = `Your current accommodation: Room ${room.room_number} · Floor ${room.floor}`;
        stayInfoEl.className = 'service-request-stay-info is-ready';
      } else {
        stayInfoEl.textContent = 'A checked-in room on Floor 2 or Floor 3 is required before submitting a service request. Please contact Front Desk if you have already checked in.';
        stayInfoEl.className = 'service-request-stay-info is-warning';
      }
    }

    renderHistory(data.requests || []);
    return data;
  }

  async function checkClientAccess(userId) {
    const { data: profile, error } = await db
      .from('profiles')
      .select('role,status,registration_status')
      .eq('id', userId)
      .single();

    if (error) throw error;
    if (!profile || String(profile.role || '').toLowerCase() !== 'client') {
      throw new Error('This page is for CMDI client accounts.');
    }

    const active = String(profile.status || 'active').toLowerCase() === 'active';
    const verified = String(profile.registration_status || '').toLowerCase() === 'verified';
    return { active, verified };
  }

  async function submitRequest(event) {
    event.preventDefault();
    if (submitting) return;
    clearMessage();

    const type = categorySelect?.value || '';
    const subject = subjectInput?.value.trim() || '';
    const description = descriptionInput?.value.trim() || '';

    if (!['housekeeping', 'maintenance'].includes(type)) {
      showMessage('Please choose Housekeeping or Maintenance.', 'error');
      categorySelect?.focus();
      return;
    }
    if (!subject) {
      showMessage('Please enter a subject for your request.', 'error');
      subjectInput?.focus();
      return;
    }
    if (description.length < 8) {
      showMessage('Please describe your request using at least 8 characters.', 'error');
      descriptionInput?.focus();
      return;
    }

    // The existing RPC accepts only p_type and p_details. Keep the subject
    // inside p_details rather than inventing a new database column/argument.
    const details = `Subject: ${subject}\n\nDescription: ${description}`;
    if (details.length > 1000) {
      showMessage('Your subject and description must fit within 1,000 characters combined.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await db.rpc('create_client_service_request', {
        p_type: type,
        p_details: details
      });
      if (error) throw error;
      if (!data || data.ok !== true) {
        throw new Error(data?.message || 'The system did not confirm that your request was saved.');
      }

      form.reset();
      updateCategoryCards();
      showMessage(`Your ${labelForType(type).toLowerCase()} request #${data.request_id} was submitted successfully.`, 'success');

      try {
        await loadHistory();
      } catch (historyError) {
        console.error('[CMDI Service Request] History refresh failed:', historyError);
        showMessage(`Your request #${data.request_id} was submitted, but the history could not refresh. Use Refresh history to try again.`, 'info');
      }
    } catch (error) {
      console.error('[CMDI Service Request] Submission failed:', error);
      showMessage(error.message || 'Unable to submit your request. Please contact CMDI Front Desk.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function boot() {
    setFormEnabled(false);
    if (!db) throw new Error('Supabase is not initialized. Please check js/supabase-client.js.');

    const { data: sessionData, error: sessionError } = await db.auth.getSession();
    if (sessionError) throw sessionError;
    const user = sessionData?.session?.user;
    if (!user?.id) {
      window.location.replace('index.html');
      return;
    }
    currentUserId = user.id;

    const access = await checkClientAccess(currentUserId);
    if (!access.active) {
      throw new Error('Your account is inactive. Please contact CMDI Front Desk for assistance.');
    }
    if (!access.verified) {
      throw new Error('Your CMDI registration must be verified before submitting a service request.');
    }

    const history = await loadHistory();
    setFormEnabled(Boolean(history.has_active_stay));
    if (!history.has_active_stay) {
      showMessage('You can submit a service request after you have an active room stay on Floor 2 or Floor 3.', 'info');
    }
    updateCategoryCards();
  }

  form?.addEventListener('submit', submitRequest);
  categorySelect?.addEventListener('change', updateCategoryCards);
  document.querySelectorAll('[data-service-category]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled || !categorySelect) return;
      categorySelect.value = button.dataset.serviceCategory || '';
      updateCategoryCards();
    });
  });

  $('refreshServiceRequests')?.addEventListener('click', async () => {
    const button = $('refreshServiceRequests');
    if (button) {
      button.disabled = true;
      button.textContent = 'Refreshing…';
    }
    try {
      await loadHistory();
      showMessage('Your service request history is up to date.', 'success');
    } catch (error) {
      console.error('[CMDI Service Request] Refresh failed:', error);
      showMessage(error.message || 'Could not refresh service request history.', 'error');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Refresh history';
      }
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    boot().catch((error) => {
      console.error('[CMDI Service Request] Page initialization failed:', error);
      setFormEnabled(false);
      showMessage(error.message || 'Unable to load Service Request. Please refresh or contact CMDI Front Desk.', 'error');
    });
  });
})();
