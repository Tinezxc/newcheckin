(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  function setOpen(element, button, open) {
    if (!element || !button) return;
    element.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }

  function initNotifications() {
    const button = $('notificationBellBtn');
    const panel = $('notificationPanel');
    const close = $('closeNotificationPanel');
    if (!button || !panel) return;

    const closePanel = () => setOpen(panel, button, false);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      setOpen(panel, button, panel.hidden);
    });
    close?.addEventListener('click', closePanel);
    document.addEventListener('click', (event) => {
      if (!panel.hidden && !panel.contains(event.target) && !button.contains(event.target)) {
        closePanel();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closePanel();
    });
  }

  function initChooseRoomModal() {
    const modal = $('chooseRoomModal');
    const frame = $('chooseRoomFrame');
    const close = $('closeChooseRoomModal');
    if (!modal || !frame || !close) return;

    let lastFocus = null;
    const open = (trigger) => {
      lastFocus = trigger || document.activeElement;
      if (frame.getAttribute('src') === 'about:blank') {
        frame.setAttribute('src', frame.dataset.src || 'choose-room.html');
      }
      modal.hidden = false;
      modal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('portal-modal-open');
      close.focus();
    };
    const shut = () => {
      modal.hidden = true;
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('portal-modal-open');
      lastFocus?.focus?.();
    };

    document.querySelectorAll('[data-open-choose-room]').forEach((trigger) => {
      trigger.addEventListener('click', (event) => {
        event.preventDefault();
        open(trigger);
      });
    });
    close.addEventListener('click', shut);
    modal.addEventListener('click', (event) => {
      if (event.target === modal) shut();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !modal.hidden) shut();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initNotifications();
    initChooseRoomModal();
  });
})();
