(() => {
  // Account scope resolution for local business storage.
  // With no active account every key resolves to its historical name, so the
  // existing app behaves byte-identically. With an account, business keys move
  // into an owner namespace; device preferences stay global.
  const DEVICE = new Set(['easy-pro-theme', 'easy-pro-haptic', 'easy-pro-delight']);
  const PREFIX = 'easy-pro-account-scope:';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let owner = null;
  let epoch = 0;
  const listeners = new Set();

  window.EasyAccountScope = Object.freeze({
    get owner() { return owner; },
    get epoch() { return epoch; },
    isDeviceKey(base) { return DEVICE.has(base); },
    key(base) {
      if (typeof base !== 'string' || !base) return base;
      if (!owner || DEVICE.has(base)) return base;
      return PREFIX + owner + ':' + base;
    },
    // Switching owners invalidates in-flight work for the previous owner.
    setOwner(next) {
      const normalized = typeof next === 'string' && UUID.test(next) ? next.toLowerCase() : null;
      if (normalized === owner) return owner;
      owner = normalized;
      epoch++;
      for (const fn of listeners) { try { fn(owner, epoch); } catch {} }
      return owner;
    },
    // A request must present the epoch it started with, or it may not write.
    stale(started) { return started !== epoch; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  });
})();
