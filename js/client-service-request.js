
(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  let db = null;
  let accountCanSubmit = false;

  const getClientName = () =>
    $('clientName') || document.querySelector('[data-client-name]');

  const getClientInitials = () =>
    $('clientInitials') || document.querySelector('[data-client-initials]');

  function message(text, type = 'info') {
    const el = $('pageMessage') || $('portalMessage');

    if (!el) {
      console.warn('[CMDI Service Request]', text);
      return;
    }

    el.textContent = text;
    el.className =
      'sr-alert' +
      (type === 'success' ? ' success' :
       type === 'info' ? ' info' : ' error');

    el.hidden = false;
  }

  function initials(name) {
    return String(name || 'Guest')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part[0]?.toUpperCase() || '')
      .join('') || 'G';
  }

  async function getDatabase() {
    if (window.supabaseClientReady) {
      await window.supabaseClientReady;
    }

    if (!window.supabaseClient) {
      throw new Error(
        'Supabase is not initialized. Check js/supabase-client.js.'
      );
    }

    return window.supabaseClient;
  }

  function setFormEnabled(enabled) {
    const form = $('serviceRequestForm');
    if (!form) return;

    form.querySelectorAll('input, select, textarea, button')
      .forEach(element => {
        element.disabled = !enabled;
      });
  }

  function formatDate(value) {
    if (!value) return '';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '';

    return date.toLocaleString('en-PH', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  }

  function statusLabel(status) {
    const labels = {
      submitted: 'Submitted',
      pending: 'Submitted',
      assigned: 'Assigned',
      in_progress: 'In Progress',
      completed: 'Completed',
      cancelled: 'Cancelled'
    };

    return labels[String(status || '').toLowerCase()] || 'Submitted';
  }

  function renderHistory(requests) {
    const list = $('requestHistoryList');
    const empty = $('requestHistoryEmpty');

    if (!list) {
      console.warn(
        '[CMDI Service Request] Missing #requestHistoryList in HTML.'
      );
      return;
    }

    list.replaceChildren();

    if (!Array.isArray(requests) || requests.length === 0) {
      if (empty) empty.hidden = false;

      const fallback = document.createElement('p');
      fallback.className = 'request-history-empty';
      fallback.textContent = 'You have not submitted any service requests yet.';

      list.append(fallback);
      return;
    }

    if (empty) empty.hidden = true;

    requests.forEach(request => {
      const card = document.createElement('article');
      card.className = 'request-history-item';

      const header = document.createElement('div');
      header.className = 'request-history-header';

      const title = document.createElement('strong');
      title.textContent =
        String(request.type || 'Service request')
          .replaceAll('_', ' ')
          .replace(/\b\w/g, letter => letter.toUpperCase());

      const status = document.createElement('span');
      const normalizedStatus = String(request.status || 'submitted')
        .toLowerCase();

      status.className =
        'request-status status-' +
        normalizedStatus.replace(/[^a-z_]/g, '');

      status.textContent = statusLabel(normalizedStatus);

      header.append(title, status);

      const details = document.createElement('p');
      details.className = 'request-history-details';

      // Subject is stored in the existing details field.
      const rawDetails = String(request.details || '');
      const subjectMatch = rawDetails.match(
        /^Subject:\s*(.*?)\n\n([\s\S]*)$/i
      );

      if (subjectMatch) {
        const subject = document.createElement('strong');
        subject.className = 'request-history-subject';
        subject.textContent = subjectMatch[1];

        const description = document.createElement('span');
        description.textContent = subjectMatch[2];

        details.append(subject, document.createElement('br'), description);
      } else {
        details.textContent = rawDetails || 'No additional details.';
      }

      const date = document.createElement('small');
      date.className = 'request-history-date';
      date.textContent = formatDate(request.created_at);

      card.append(header, details, date);
      list.append(card);
    });
  }

  async function loadHistory() {
    db = await getDatabase();

    // Existing CMDI RPC
    const { data, error } = await db.rpc(
      'get_my_client_service_requests'
    );

    if (error) throw error;

    if (!data || data.ok !== true) {
      throw new Error(
        data?.message || 'Could not load your service request history.'
      );
    }

    renderHistory(data.requests);

    accountCanSubmit =
      accountCanSubmit && data.has_active_stay === true;

    setFormEnabled(accountCanSubmit);

    if (!data.has_active_stay && $('serviceRequestForm')) {
      message(
        'An active room stay is required before submitting a service request. Please contact CMDI Front Desk after check-in.',
        'info'
      );
    }

    return data;
  }

  async function submitRequest(event) {
    event.preventDefault();

    const form = $('serviceRequestForm');
    const button = $('submitRequestBtn');

    if (!form || !button) {
      message('The Service Request form is incomplete.', 'error');
      return;
    }

    if (!accountCanSubmit) {
      message(
        'Your account or room stay is not eligible to submit a service request.',
        'error'
      );
      return;
    }

    const category = $('requestCategory')?.value.trim();
    const subject = $('requestSubject')?.value.trim();
    const description = $('requestDescription')?.value.trim();

    if (!category || !subject || !description) {
      message('Please complete all required fields.', 'error');
      return;
    }

    // The backend accepts only these two request types.
    if (!['housekeeping', 'maintenance'].includes(category)) {
      message(
        'Please choose Housekeeping or Maintenance.',
        'error'
      );
      return;
    }

    // The backend has p_type and p_details only.
    // Subject is stored together with description in details.
    const details = `Subject: ${subject}\n\n${description}`.trim();

    if (details.length < 8 || details.length > 1000) {
      message(
        'Your combined subject and description must be between 8 and 1,000 characters.',
        'error'
      );
      return;
    }

    const originalText = button.textContent;

    button.disabled = true;
    button.textContent = 'Submitting request…';

    try {
      db = await getDatabase();

      // Existing CMDI RPC and exact SQL parameters
      const { data, error } = await db.rpc(
        'create_client_service_request',
        {
          p_type: category,
          p_details: details
        }
      );

      if (error) throw error;

      if (!data || data.ok !== true) {
        throw new Error(
          data?.message || 'The request was not confirmed by the system.'
        );
      }

      form.reset();

      // Clear selected category card state.
      document.querySelectorAll('.service-category').forEach(card => {
        card.classList.remove('selected');
        card.setAttribute('aria-pressed', 'false');
      });

      message(
        `Your ${category} request was submitted successfully. Request #${data.request_id}.`,
        'success'
      );

      // Refresh history after successful submission.
      try {
        await loadHistory();
      } catch (historyError) {
        console.error(
          '[CMDI Service Request History]',
          historyError
        );
      }

    } catch (error) {
      console.error('[CMDI Service Request]', error);
      message(
        error.message || 'Unable to submit your request. Please try again.',
        'error'
      );

    } finally {
      button.disabled = !accountCanSubmit;
      button.textContent = originalText;
    }
  }

  function bindCategoryCards() {
    document.querySelectorAll('.service-category[data-category]')
      .forEach(card => {
        card.addEventListener('click', () => {
          const category = card.dataset.category;
          const select = $('requestCategory');

          if (!select || !accountCanSubmit) return;

          select.value = category;

          document.querySelectorAll('.service-category')
            .forEach(item => {
              const selected = item === card;
              item.classList.toggle('selected', selected);
              item.setAttribute('aria-pressed', String(selected));
            });
        });
      });
  }

  async function signOut() {
    try {
      db = await getDatabase();

      const { error } = await db.auth.signOut();

      if (error) throw error;

      location.replace('index.html');

    } catch (error) {
      message(error.message || 'Unable to sign out.', 'error');
    }
  }

  async function boot() {
    db = await getDatabase();

    const { data: sessionData, error: sessionError } =
      await db.auth.getSession();

    if (sessionError) throw sessionError;

    const user = sessionData?.session?.user;

    if (!user) {
      location.replace('index.html');
      return;
    }

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('id,full_name,role,status,registration_status')
      .eq('id', user.id)
      .single();

    if (profileError) throw profileError;

    if (!profile || String(profile.role).toLowerCase() !== 'client') {
      throw new Error('This page is for CMDI client accounts.');
    }

    const name = profile.full_name || user.email || 'Guest';

    if (getClientName()) {
      getClientName().textContent = name;
    }

    if (getClientInitials()) {
      getClientInitials().textContent = initials(name);
    }

    const activeAccount =
      !['inactive', 'suspended'].includes(
        String(profile.status || '').toLowerCase()
      );

    const verifiedAccount =
      String(profile.registration_status || '').toLowerCase() === 'verified';

    accountCanSubmit = activeAccount && verifiedAccount;

    setFormEnabled(accountCanSubmit);

    if (!activeAccount) {
      message(
        'Your account is inactive. Please contact CMDI Front Desk for assistance.',
        'error'
      );
    } else if (!verifiedAccount) {
      message(
        'Your CMDI registration must be verified before submitting a service request.',
        'info'
      );
    }

    // Load request history and active-stay eligibility.
    await loadHistory();

    bindCategoryCards();
  }

  function start() {
    $('serviceRequestForm')?.addEventListener('submit', submitRequest);
    $('signOutBtn')?.addEventListener('click', signOut);

    boot().catch(error => {
      console.error('[CMDI Service Request]', error);
      message(
        error.message || 'Unable to load your account.',
        'error'
      );
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
