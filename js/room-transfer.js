(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  let db = null;
  let latestRequestId = null;
  let loading = false;

  const initials = name => String(name || 'Guest')
    .trim().split(/\s+/).slice(0, 2)
    .map(part => part[0]?.toUpperCase() || '').join('') || 'G';

  function show(id, visible) {
    const el = $(id);
    if (el) el.hidden = !visible;
  }

  function message(text, type = 'info') {
    const el = $('rtMessage');
    if (!el) return;
    el.textContent = text;
    el.className = 'rt-message' + (type ? ' ' + type : '');
    el.hidden = !text;
  }

  function setLoading(isLoading) {
    loading = isLoading;
    show('rtLoadingCard', isLoading);
    if ($('retryTransferLoad')) $('retryTransferLoad').disabled = isLoading;
  }

  function showLoadError(error) {
    const text = error?.message || 'Unable to load room transfer information.';
    setLoading(false);
    show('rtLoadErrorCard', true);
    if ($('rtLoadErrorText')) $('rtLoadErrorText').textContent = text;
    message(text, 'error');
    console.error('[CMDI Room Transfer]', error);
  }

  async function getDatabase() {
    if (window.supabaseClientReady) {
      try {
        await window.supabaseClientReady;
      } catch (error) {
        throw new Error(error?.message || 'Supabase client failed to initialize.');
      }
    }
    if (!window.supabaseClient) {
      throw new Error('Supabase client is missing. Check the Supabase CDN and js/supabase-client.js script paths.');
    }
    return window.supabaseClient;
  }

  function clearContentCards() {
    ['currentRoomCard', 'transferRequestCard', 'pendingCard', 'notEligibleCard']
      .forEach(id => show(id, false));
  }

  function render(data) {
    if (!data || typeof data !== 'object') {
      throw new Error('The room transfer RPC returned an empty or invalid response.');
    }
    if (data.ok === false) {
      throw new Error(data.message || 'CMDI could not load your room transfer information.');
    }

    const room = data.room || null;
    if (!room) {
      latestRequestId = null;
      show('notEligibleCard', true);
      if ($('notEligibleText')) {
        $('notEligibleText').textContent = data.transfer_block_reason ||
          'Room transfer requires an active individual stay and an assigned room. Please contact CMDI Front Desk.';
      }
      message('No active room eligible for transfer was returned for this account.', 'info');
      return;
    }

    show('currentRoomCard', true);
    if ($('currentRoom')) $('currentRoom').textContent = 'Room ' + (room.room_number ?? '—');
    if ($('currentRoomMeta')) {
      const floor = room.floor != null ? `Floor ${room.floor}` : 'Floor information unavailable';
      const occupancy = room.occupants != null && room.capacity != null
        ? `${room.occupants} of ${room.capacity} occupants` : 'Occupancy information unavailable';
      $('currentRoomMeta').textContent = `${floor} · ${occupancy}`;
    }

    const people = Array.isArray(data.roommates) ? data.roommates : [];
    if ($('roommateCount')) {
      $('roommateCount').textContent = room.occupants != null && room.capacity != null
        ? `${room.occupants} / ${room.capacity} assigned`
        : `${people.length} listed`;
    }
    if ($('roommatesList')) {
      $('roommatesList').replaceChildren();
      if (!people.length) {
        const empty = document.createElement('span');
        empty.textContent = 'Roommate details are not available.';
        $('roommatesList').append(empty);
      } else {
        people.forEach(person => {
          const chip = document.createElement('span');
          chip.textContent = (person.name || 'Guest') + (person.is_you ? ' (You)' : '');
          $('roommatesList').append(chip);
        });
      }
    }

    const latest = data.latest_transfer || null;
    if (String(latest?.status || '').toLowerCase() === 'pending') {
      latestRequestId = latest.id || null;
      show('pendingCard', true);
      show('transferRequestCard', false);
      if ($('pendingText')) {
        $('pendingText').textContent =
          `Your request to move from Room ${latest.from_room} to Room ${latest.to_room} is waiting for Front Desk review. Your current room will not change until approved.`;
      }
      if (!$('pendingText')?.textContent) $('pendingText').textContent = 'Your transfer request is waiting for Front Desk review.';
      message('Your transfer request is pending.', 'info');
      return;
    }

    latestRequestId = null;
    if (data.can_transfer !== true) {
      show('notEligibleCard', true);
      if ($('notEligibleText')) {
        $('notEligibleText').textContent = data.transfer_block_reason ||
          'Room transfer is not available for this stay.';
      }
      message('Your current room is loaded, but transfer is not available for this stay.', 'info');
      return;
    }

    show('transferRequestCard', true);
    const select = $('transferTargetRoom');
    const options = Array.isArray(data.transfer_options) ? data.transfer_options : [];
    if (!select) throw new Error('Missing #transferTargetRoom in room-transfer.html.');

    select.replaceChildren(new Option('Select an available room', ''));
    options.forEach(option => {
      if (!option || option.room_number == null) return;
      const floor = option.floor != null ? `Floor ${option.floor}` : 'Floor not specified';
      const beds = option.available_beds != null ? `${option.available_beds} bed(s) available` : 'Availability confirmed by CMDI';
      select.add(new Option(`Room ${option.room_number} · ${floor} · ${beds}`, String(option.room_number)));
    });

    const submit = $('submitTransferRequest');
    if (submit) submit.disabled = options.length === 0;
    message(options.length
      ? 'Choose a destination room and submit your request. Your current room will remain unchanged until approval.'
      : 'Your room is loaded, but CMDI did not return any compatible rooms with available beds.', 'info');
  }

  async function load() {
    if (loading) return;
    setLoading(true);
    show('rtLoadErrorCard', false);
    clearContentCards();
    message('');

    try {
      db = await getDatabase();
      const { data: sessionData, error: sessionError } = await db.auth.getSession();
      if (sessionError) throw sessionError;

      const user = sessionData?.session?.user;
      if (!user) {
        location.replace('index.html');
        return;
      }

      const { data: profile, error: profileError } = await db
        .from('profiles')
        .select('id,full_name,role,status')
        .eq('id', user.id)
        .single();
      if (profileError) throw profileError;
      if (!profile || String(profile.role || '').toLowerCase() !== 'client') {
        throw new Error('This page is for CMDI client accounts.');
      }
      if (['inactive', 'suspended'].includes(String(profile.status || '').toLowerCase())) {
        throw new Error('Your account is inactive. Please contact CMDI Front Desk.');
      }

      const name = profile.full_name || user.email || 'Guest';
      if ($('clientName')) $('clientName').textContent = name;
      if ($('clientInitials')) $('clientInitials').textContent = initials(name);

      // Existing CMDI RPC. Its returned JSON contract is preserved.
      const { data, error } = await db.rpc('get_client_room_share');
      if (error) throw error;
      console.info('[CMDI Room Transfer] get_client_room_share response:', data);
      if (!data) throw new Error('The room transfer service returned no data.');
      if (data.ok !== true) {
        throw new Error(data.message || 'The room transfer service did not confirm a valid response.');
      }

      render(data);
      setLoading(false);
      show('rtLoadErrorCard', false);
    } catch (error) {
      showLoadError(error);
    } finally {
      loading = false;
    }
  }

  async function submitTransfer(event) {
    event.preventDefault();

    const button = $('submitTransferRequest');
    const target = $('transferTargetRoom')?.value;
    if (!target) {
      message('Please choose a destination room.', 'error');
      return;
    }

    const originalText = button?.textContent || 'Submit transfer request';
    if (button) {
      button.disabled = true;
      button.textContent = 'Submitting…';
    }

    try {
      // Initialize Supabase inside the guarded block so failures are shown on the page.
      if (!db) db = await getDatabase();
      const { data, error } = await db.rpc('request_client_room_transfer', {
        p_target_room: target,
        p_reason: $('transferReason')?.value.trim() || null
      });
      if (error) throw error;
      if (!data || data.ok !== true) {
        throw new Error(data?.message || 'The transfer request was not confirmed by CMDI.');
      }
      if ($('transferReason')) $('transferReason').value = '';
      message(`Your transfer request from Room ${data.from_room} to Room ${data.to_room} was submitted. Your current room remains unchanged until Front Desk approval.`, 'success');
      await load();
    } catch (error) {
      console.error('[CMDI Room Transfer] submission failed:', error);
      message(error.message || 'Could not submit your transfer request.', 'error');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
    }
  }

  async function cancelTransfer() {
    if (!latestRequestId) {
      message('No pending transfer request ID was returned by CMDI.', 'error');
      return;
    }
    if (!confirm('Cancel your pending room transfer request? Your current room will remain unchanged.')) return;

    const button = $('cancelTransferRequest');
    if (button) button.disabled = true;
    try {
      db = db || await getDatabase();
      const { data, error } = await db.rpc('cancel_client_room_transfer', {
        p_request_id: latestRequestId
      });
      if (error) throw error;
      if (!data || data.ok !== true) {
        throw new Error(data?.message || 'Cancellation was not confirmed by CMDI.');
      }
      latestRequestId = null;
      message('Your transfer request was cancelled successfully.', 'success');
      await load();
    } catch (error) {
      console.error('[CMDI Room Transfer] cancellation failed:', error);
      message(error.message || 'Could not cancel your transfer request.', 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function signOut() {
    try {
      db = db || await getDatabase();
      const { error } = await db.auth.signOut();
      if (error) throw error;
      location.replace('index.html');
    } catch (error) {
      message(error.message || 'Unable to sign out.', 'error');
    }
  }

  function start() {
    $('transferForm')?.addEventListener('submit', submitTransfer);
    $('cancelTransferRequest')?.addEventListener('click', cancelTransfer);
    $('signOutBtn')?.addEventListener('click', signOut);
    $('retryTransferLoad')?.addEventListener('click', load);
    load();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
