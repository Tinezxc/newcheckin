/* CMDI notifications: own-user rows only; RLS enforces ownership. */
(() => {
  'use strict';

  const ALLOWED_PAGES = new Set([
    'staff-dashboard.html',
    'staff-guests.html',
    'staff-rooms.html',
    'staff-checkin.html',
    'staff-requests.html',
    'staff-reports.html',
    'staff-settings.html',
    'staff-qr-scanner.html'
  ]);
  const STAFF_ROLES = new Set([
    'manager',
    'front-desk',
    'housekeeping',
    'maintenance'
  ]);

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);

  const button = $('notifBtn');
  const menu = $('notifMenu');
  const list = menu?.querySelector('.notif-menu-list');
  const badge = button?.querySelector('.icon-badge');
  const markAll = menu?.querySelector('.notif-menu-header .link-muted');

  if (!button || !menu || !list) {
    console.error('[CMDI notifications] Missing #notifBtn, #notifMenu, or .notif-menu-list.');
    return;
  }

  let db = null;
  let userId = null;
  let channel = null;
  let timer = null;
  let rows = [];
  let loading = false;
  let queued = false;
  let initialized = false;
  let initPromise = null;

  function safeHref(value) {
    const href = String(value || '').trim();
    return ALLOWED_PAGES.has(href) ? href : null;
  }

  function ago(value) {
    const ms = Date.now() - new Date(value).getTime();
    if (!Number.isFinite(ms)) return '';
    const minutes = Math.max(0, Math.floor(ms / 60000));
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hr ago`;
    return `${Math.floor(hours / 24)} d ago`;
  }

  function render() {
    const unread = rows.filter(row => !row.is_read).length;

    if (badge) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.hidden = unread === 0;
    }

    button.setAttribute(
      'aria-label',
      unread ? `Notifications, ${unread} unread` : 'Notifications, none unread'
    );
    button.setAttribute('aria-expanded', String(!menu.hidden));

    if (markAll) markAll.disabled = !initialized || unread === 0;

    if (!rows.length) {
      list.innerHTML = '<li class="notif-empty">No notifications yet</li>';
      return;
    }

    list.innerHTML = rows.map(row => {
      const href = safeHref(row.href);
      return `<li class="${row.is_read ? '' : 'unread'}" data-notification-id="${esc(row.id)}" ${href ? `data-href="${href}"` : ''} tabindex="0" role="${href ? 'link' : 'button'}"><div class="notif-content"><p><strong>${esc(row.title || 'Notification')}</strong></p><p>${esc(row.message || '')}</p><span>${esc(ago(row.created_at))}</span></div></li>`;
    }).join('');
  }

  function showMessage(message) {
    list.innerHTML = `<li class="notif-empty">${esc(message)}</li>`;
  }

  async function load(quiet = false) {
    if (!db || !userId || !initialized) return;
    if (loading) {
      queued = true;
      return;
    }

    loading = true;
    try {
      const { data, error } = await db
        .from('notifications')
        .select('id,user_id,title,message,is_read,created_at,event_type,href')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) throw error;
      rows = Array.isArray(data) ? data : [];
      render();
    } catch (error) {
      console.error('[CMDI notifications load]', error);
      if (!quiet) showMessage('Notifications could not be loaded. Please refresh the page.');
    } finally {
      loading = false;
      if (queued) {
        queued = false;
        queueMicrotask(() => load(true));
      }
    }
  }

  async function markRead(id) {
    if (!db || !userId || !initialized) return false;

    const { error } = await db
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) {
      console.error('[CMDI mark notification read]', error);
      return false;
    }

    rows = rows.map(row => String(row.id) === String(id)
      ? { ...row, is_read: true }
      : row);
    render();
    return true;
  }

  async function activate(row) {
    const id = row?.dataset.notificationId;
    if (!id) return;
    const href = safeHref(row.dataset.href);
    if (await markRead(id) && href) window.location.assign(href);
  }

  async function initialize() {
    if (initialized) return true;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      // The script is deferred and should run after shared scripts, but show a
      // clear message instead of silently leaving the bell without data.
      db = window.supabaseClient || null;
      if (!db) {
        throw new Error('Supabase client is unavailable. Check js/supabase-client.js and script order.');
      }

      const rbac = window.RBAC;
      if (!rbac?.ready) {
        throw new Error('Staff RBAC is unavailable. Check js/rbac.js and script order.');
      }

      await rbac.ready;
      const role = String(rbac.realRole?.() || '').toLowerCase().trim();
      if (!STAFF_ROLES.has(role)) {
        throw new Error('This account does not have an authorized staff notification role.');
      }

      const { data, error } = await db.auth.getUser();
      if (error) throw error;
      userId = data.user?.id || null;
      if (!userId) throw new Error('No authenticated staff user was found. Please sign in again.');

      initialized = true;
      if (markAll) markAll.disabled = true;

      channel = db
        .channel(`cmdi-notifications-${userId}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`
        }, () => load(true))
        .subscribe(status => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.warn('[CMDI notifications realtime]', status);
          }
        });

      await load();
      if (markAll) markAll.disabled = rows.every(row => row.is_read) || rows.length === 0;

      if (!timer) timer = window.setInterval(() => load(true), 60000);
      console.info('[CMDI notifications] Initialized for role:', role);
      return true;
    })();

    try {
      return await initPromise;
    } catch (error) {
      console.error('[CMDI notifications init]', error);
      showMessage('Notifications are unavailable. Please refresh the page or sign in again.');
      return false;
    } finally {
      initPromise = null;
    }
  }

  // Bind the bell immediately. The dropdown can open while auth/RBAC/data load.
  // This avoids a slow or failed initial query preventing the click handler.
  button.type = 'button';
  button.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    menu.hidden = !menu.hidden;
    button.setAttribute('aria-expanded', String(!menu.hidden));

    if (!menu.hidden) {
      if (!initialized) {
        showMessage('Loading notifications…');
        const ready = await initialize();
        if (ready) await load(true);
      } else {
        await load(true);
      }
    }
  });

  markAll?.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    if (!initialized || !db || !userId) return;

    markAll.disabled = true;
    const { error } = await db
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) {
      console.error('[CMDI mark all read]', error);
      markAll.disabled = false;
      return;
    }

    rows = rows.map(row => ({ ...row, is_read: true }));
    render();
  });

  list.addEventListener('click', event => {
    const row = event.target.closest('[data-notification-id]');
    if (row) void activate(row);
  });

  list.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const row = event.target.closest('[data-notification-id]');
    if (!row) return;
    event.preventDefault();
    void activate(row);
  });

  document.addEventListener('click', event => {
    if (!menu.hidden && !event.target.closest('.topbar-icon-wrap')) {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      button.focus();
    }
  });

  window.addEventListener('beforeunload', () => {
    if (timer) window.clearInterval(timer);
    if (channel && db) db.removeChannel(channel);
  }, { once: true });

  // Start loading once shared scripts and DOM have completed, without delaying
  // the already-bound bell click handler.
  const start = () => { void initialize(); };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
