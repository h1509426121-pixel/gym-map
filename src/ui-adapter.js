/* Easy Pro shared interaction adapter over Framework7 8.3.4.
 * One owner for transient feedback and blocking busy states. The existing
 * EasyInteraction dialogs, navigation and EasyViewport stay authoritative.
 */
(() => {
  'use strict';
  let app = null;
  let fallbackToast = null;

  function boot() {
    if (app || !window.Framework7) return;
    try {
      app = new window.Framework7({
        el: '.app',
        theme: 'ios',
        router: false,
      });
      app.on('resize', () => window.EasyViewport?.schedule?.());
    } catch (error) {
      app = null;
    }
  }

  function fallbackToastNow(text) {
    fallbackToast?.remove();
    const el = document.createElement('div');
    el.className = 'health-toast';
    el.setAttribute('role', 'status');
    el.textContent = text;
    document.body.append(el);
    fallbackToast = el;
    setTimeout(() => { el.remove(); if (fallbackToast === el) fallbackToast = null; }, 1700);
  }

  const api = {
    get app() { return app; },
    get ready() { return !!app; },
    boot,
    toast(text, options = {}) {
      if (!text) return;
      boot();
      if (!app || typeof app.toast?.create !== 'function') return fallbackToastNow(text);
      const { duration = 1700, position = 'bottom' } = options;
      app.toast.create({
        text,
        closeTimeout: duration,
        position,
        destroyOnClose: true,
      }).open();
    },
    busy(show, text = '处理中…') {
      boot();
      if (!app || typeof app.dialog?.preloader !== 'function') return;
      if (show) app.dialog.preloader(text);
      else app.dialog.close();
    },
    close() {
      if (app && typeof app.dialog?.close === 'function') app.dialog.close();
    },
  };

  window.EasyUI = api;
  document.addEventListener('DOMContentLoaded', boot, { once: true });
  if (document.readyState !== 'loading') boot();
})();
