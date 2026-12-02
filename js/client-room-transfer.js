
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  let latestRequestId = null;
  let db = null;

  const getClientName = () =>
    $('clientName') || document.querySelector('[data-client-name]');

  const getClientInitials = () =>
    $('clientInitials') || document.querySelector('[data-client-initials]');

  const msg = (text, type = '') => {
    const el = $('rtMessage');
    if (!el) {
      console.warn('[CMDI Room Transfer]', text);
      return;
    }

    el.textContent = text;
    el.className = 'rt-message' + (type ? ' ' + type : '');
    el.hidden = false;
  };

  const show = (id, visible) => {
    const el = $(id);
    if (el) el.hidden = !visible;
  };

  const initials = name =>
    String(name || 'Guest')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part[0]?.toUpperCase() || '')
      .join('') || 'G';

  async function getDatabase() {
    if (window.supabaseClientReady) {
      await window.supabaseClientReady;
    }

    if (!window.supabaseClient) {
      throw new Error('Supabase client is not initialized.');
    }

    return window.supabaseClient;
  }

  function render(data) {
    if (!data || data.ok === false) {
      throw new Error(data?.message || 'Invalid room transfer response.');
    }

    const room = data.room;

    if (!room) {
      latestRequestId = null;

      show('currentRoomCard', false);
      show('pendingCard', false);
      show('transferRequestCard', false);
      show('notEligibleCard', true);

      if ($('notEligibleText')) {
        $('notEligibleText').textContent =
          data.transfer_block_reason ||
          'Room transfer requires an active individual stay and an assigned room. Please contact CMDI Front Desk.';
      }

      msg('You do not currently have an active room eligible for transfer.');
      return;
    }

    show('currentRoomCard', true);
    show('notEligibleCard', false);

    if ($('currentRoom')) {
      $('currentRoom').textContent = 'Room ' + room.room_number;
    }

    if ($('currentRoomMeta')) {
      $('currentRoomMeta').textContent =
        `Floor ${room.floor} · ${room.occupants} of ${room.capacity} occupants`;
    }

    const people = Array.isArray(data.roommates) ? data.roommates : [];
    const roommateList = $('roommatesList');

    if ($('roommateCount')) {
      $('roommateCount').textContent =
        `${room.occupants ?? people.length} / ${room.capacity} assigned`;
    }

    if (roommateList) {
      roommateList.replaceChildren();

      people.forEach(person => {
        const item = document.createElement('span');
        item.textContent =
          (person.name || 'Guest') + (person.is_you ? ' (You)' : '');
        roommateList.append(item);
      });
    }

    const latest = data.latest_transfer || null;
    const isPending = String(latest?.status || '').toLowerCase() === 'pending';

    if (isPending) {
      latestRequestId = latest.id;

      show('pendingCard', true);
      show('transferRequestCard', false);

      if ($('pendingText')) {
        $('pendingText').textContent =
          `Your request to move from Room ${latest.from_room} to Room ${latest.to_room} is waiting for Front Desk review. Your current room will not change until approved.`;
      }

      msg('Your transfer request is pending.');
      return;
    }

    latestRequestId = null;
    show('pendingCard', false);

    if (data.can_transfer !== true) {
      show('notEligibleCard', true);
      show('transferRequestCard', false);

      if ($('notEligibleText')) {
        $('notEligibleText').textContent =
          data.transfer_block_reason ||
          'Room transfer is not available for this stay.';
      }

      msg('Room transfer is currently unavailable.');
      return;
    }

    show('transferRequestCard', true);

    const select = $('transferTargetRoom');

    if (!select) {
      msg('Missing destination room selector.', 'error');
      return;
    }

    select.replaceChildren(
      new Option('Select an available room', '')
    );

    const options = Array.isArray(data.transfer_options)
      ? data.transfer_options
      : [];

    options.forEach(roomOption => {
      select.add(
        new Option(
          `Room ${roomOption.room_number} · Floor ${roomOption.floor} · ${roomOption.available_beds} bed(s) available`,
          roomOption.room_number
        )
      );
    });

    const submitButton = $('submitTransferRequest');

    if (submitButton) {
      submitButton.disabled = options.length === 0;
    }

    if (!options.length) {
      msg('There are no compatible rooms with available beds right now.');
    } else {
      msg('Choose a destination room and submit your request.');
    }
  }

  async function load() {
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
      .select('id,full_name,role,status')
      .eq('id', user.id)
      .single();

    if (profileError) throw profileError;

    if (!profile || String(profile.role).toLowerCase() !== 'client') {
      throw new Error('This page is for CMDI client accounts.');
    }

    if (['inactive', 'suspended'].includes(
      String(profile.status || '').toLowerCase()
    )) {
      throw new Error(
        'Your account is inactive. Please contact CMDI Front Desk.'
      );
    }

    const name = profile.full_name || user.email || 'Guest';

    if (getClientName()) {
      getClientName().textContent = name;
    }

    if (getClientInitials()) {
      getClientInitials().textContent = initials(name);
    }

    // Existing CMDI RPC
    const { data, error } = await db.rpc('get_client_room_share');

    if (error) throw error;

    if (!data || data.ok !== true) {
      throw new Error(
        data?.message || 'Could not load your room transfer information.'
      );
    }

    render(data);
  }

  async function submitTransfer(event) {
    event.preventDefault();

    const button = $('submitTransferRequest');
    const target = $('transferTargetRoom')?.value;

    if (!target) {
      msg('Please choose a destination room.', 'error');
      return;
    }

    const originalText = button?.textContent || 'Submit transfer request';

    if (button) {
      button.disabled = true;
      button.textContent = 'Submitting…';
    }

    try {
      db = await getDatabase();

      // Existing CMDI RPC and exact parameters
      const { data, error } = await db.rpc(
        'request_client_room_transfer',
        {
          p_target_room: target,
          p_reason: $('transferReason')?.value.trim() || null
        }
      );

      if (error) throw error;

      if (!data?.ok) {
        throw new Error(
          data?.message || 'The transfer request was not confirmed.'
        );
      }

      if ($('transferReason')) {
        $('transferReason').value = '';
      }

      msg(
        `Your request to move from Room ${data.from_room} to Room ${data.to_room} was submitted. Your current room remains unchanged until approval.`,
        'success'
      );

      await load();

    } catch (error) {
      console.error('[CMDI Room Transfer]', error);
      msg(error.message || 'Could not submit your transfer request.', 'error');

    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
    }
  }

  async function cancelTransfer() {
    if (!latestRequestId) {
      msg('No pending transfer request was found.', 'error');
      return;
    }

    if (!confirm(
      'Cancel your pending room transfer request? Your current room will remain unchanged.'
    )) {
      return;
    }

    const button = $('cancelTransferRequest');

    if (button) button.disabled = true;

    try {
      db = await getDatabase();

      // Existing CMDI RPC; request ID is UUID
      const { data, error } = await db.rpc(
        'cancel_client_room_transfer',
        {
          p_request_id: latestRequestId
        }
      );

      if (error) throw error;

      if (data && data.ok === false) {
        throw new Error(data.message || 'Cancellation was not confirmed.');
      }

      latestRequestId = null;
      msg('Your transfer request was cancelled successfully.', 'success');

      await load();

    } catch (error) {
      console.error('[CMDI Room Transfer]', error);
      msg(error.message || 'Could not cancel your request.', 'error');

    } finally {
      if (button) button.disabled = false;
    }
  }

  async function signOut() {
    try {
      db = await getDatabase();

      const { error } = await db.auth.signOut();

      if (error) throw error;

      location.replace('index.html');

    } catch (error) {
      msg(error.message || 'Unable to sign out.', 'error');
    }
  }

  function start() {
    $('transferForm')?.addEventListener('submit', submitTransfer);
    $('cancelTransferRequest')?.addEventListener('click', cancelTransfer);
    $('signOutBtn')?.addEventListener('click', signOut);

    load().catch(error => {
      console.error('[CMDI Room Transfer]', error);
      msg(error.message || 'Unable to load room transfer.', 'error');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
