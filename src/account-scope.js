(() => {
  // Account scope resolution for local business storage.
  // Three explicit phases replace the old "enabled but nobody signed in" state:
  //   local   - no account is active; every key resolves to its historical name
  //             and the legacy app behaves exactly as before.
  //   locked  - an account transition is in flight (restore, switch, sign-out).
  //             No private business data may be read or written.
  //   account - a verified owner is active; business keys live in its namespace
  //             and device preferences stay global.
  const DEVICE = new Set(['easy-pro-theme', 'easy-pro-haptic', 'easy-pro-delight']);
  const PREFIX = 'easy-pro-account-scope:';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  // Accounts are the default. A device may still opt out explicitly, and the
  // legacy query switches keep working for old clients and diagnostics.
  const enabled = (() => {
    try {
      if (typeof location !== 'undefined') {
        const params = new URLSearchParams(location.search || '');
        if (params.get('epaccount') === '1') return true;
        if (params.get('epaccount') === '0') return false;
      }
      return localStorage.getItem('easy-pro-account-opt-in') !== '0';
    } catch { return true; }
  })();
  let owner = null;
  let epoch = 0;
  // A device that already chose local mode must stay usable, including offline.
  // Every other device stays locked until the session is resolved.
  const localChosen=(()=>{try{return localStorage.getItem('easy-pro-account-local-mode')==='1';}catch{return false;}})();
  let phase = enabled && !localChosen ? 'locked' : 'local';
  const listeners = new Set();
  const notify = () => { for (const fn of listeners) { try { fn(owner, epoch); } catch {} } };

  window.EasyAccountScope = Object.freeze({
    get enabled() { return enabled; },
    get owner() { return owner; },
    get epoch() { return epoch; },
    get phase() { return phase; },
    // True only while an account transition is in flight.
    get locked() { return enabled && phase === 'locked'; },
    // True only while a verified owner is active.
    get account() { return enabled && phase === 'account' && Boolean(owner); },
    isDeviceKey(base) { return DEVICE.has(base); },
    key(base) {
      if (typeof base !== 'string' || !base) return base;
      if (DEVICE.has(base)) return base;
      if (owner) return PREFIX + owner + ':' + base;
      // No verified owner. In a locked transition no private business data may be read or
      // written, and the legacy shared keys are nobody's to touch: reads see nothing and writes
      // land in a quarantine namespace that is never synced, exported or migrated.
      return phase === 'locked' ? PREFIX + 'locked:' + base : base;
    },
    // Resolve a business key for an owner before that owner is activated.
    keyFor(next, base) {
      if (typeof base !== 'string' || !base || DEVICE.has(base)) return base;
      const id = typeof next === 'string' && UUID.test(next) ? next.toLowerCase() : null;
      return id ? PREFIX + id + ':' + base : base;
    },
    // Switching owners invalidates in-flight work for the previous owner.
    setOwner(next) {
      const normalized = typeof next === 'string' && UUID.test(next) ? next.toLowerCase() : null;
      if (normalized === owner) return owner;
      owner = normalized;
      epoch++;
      notify();
      return owner;
    },
    // The entry owns the phase. 'account' requires an owner; anything else
    // clears it, so a locked or local phase can never expose an owner namespace.
    setPhase(next) {
      if (!enabled) { phase = 'local'; return phase; }
      if (!['local', 'locked', 'account'].includes(next)) throw new Error('无效的账户阶段');
      if (next === 'account' && !owner) throw new Error('账户阶段需要已验证的身份');
      if (next === phase) return phase;
      phase = next;
      if (next !== 'account' && owner) { owner = null; }
      epoch++;
      notify();
      return phase;
    },
    // A request must present the epoch it started with, or it may not write.
    stale(started) { return started !== epoch; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  });
})();
