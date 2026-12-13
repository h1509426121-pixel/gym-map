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
  // The identity this device last verified, used ONLY to read its own local cache while
  // locked (offline cold start). Writes never use it: they stay in the quarantine namespace.
  let previewOwner = null;
  // Writing into that identity's own namespace is a separate grant: it is given only after this
  // device checked that the local cache really belongs to the stored identity, and it is revoked
  // by any scope change, a definite sign-out, a switch, an invalid session or a foreign cache.
  let previewWritable = false;
  let previewProfileId = null;
  // A device that already chose local mode must stay usable, including offline.
  // Every other device stays locked until the session is resolved.
  const localChosen=(()=>{try{return localStorage.getItem('easy-pro-account-local-mode')==='1';}catch{return false;}})();
  let phase = enabled && !localChosen ? 'locked' : 'local';
  // Boot state, separate from the phase: 'pending' while the identity is still being
  // confirmed, 'unverified' when it could not be confirmed, 'ready' once it is settled.
  // Business views must not present a real empty state while this is not 'ready'.
  // Local mode is settled from the first frame; only a device that must confirm an identity
  // starts pending.
  let boot = phase === 'local' ? 'ready' : 'pending';
  const listeners = new Set();
  // `why` tells listeners what moved: 'scope' (owner or phase) or 'boot' (startup state and
  // read-only preview identity). A view that must reset on an identity change listens for 'scope'.
  const notify = (why = 'scope') => { for (const fn of listeners) { try { fn(owner, epoch, why); } catch {} } };

  window.EasyAccountScope = Object.freeze({
    get enabled() { return enabled; },
    get owner() { return owner; },
    get epoch() { return epoch; },
    get phase() { return phase; },
    // True only while an account transition is in flight.
    get locked() { return enabled && phase === 'locked'; },
    // True only while a verified owner is active.
    get account() { return enabled && phase === 'account' && Boolean(owner); },
    // 'pending' | 'unverified' | 'ready'. Not 'ready' means: do not show a real empty state.
    get boot() { return boot; },
    setBoot(next) {
      if (!['pending', 'unverified', 'ready'].includes(next)) throw new Error('无效的启动状态');
      if (next === boot) return boot;
      boot = next;
      notify('boot');
      return boot;
    },
    // The last verified identity, for read-only cache display while locked. null clears it.
    // `profileId` is the training profile that identity selected when it was last verified
    // (legacy_profile_id or the account id) — never guessed from a name.
    get previewOwner() { return previewOwner; },
    get previewProfileId() { return previewProfileId; },
    // True while the identity is still being verified in the cloud but this device may already
    // read AND write that identity's own namespace. Never true without a preview identity.
    get provisional() { return enabled && phase === 'locked' && Boolean(previewOwner) && previewWritable; },
    get previewWritable() { return previewWritable; },
    setPreviewOwner(next, profileId = null) {
      const normalized = typeof next === 'string' && UUID.test(next) ? next.toLowerCase() : null;
      const pid = normalized && typeof profileId === 'string' && profileId ? profileId : null;
      if (normalized === previewOwner && pid === previewProfileId) return previewOwner;
      previewOwner = normalized;
      previewProfileId = pid;
      previewWritable = false;
      notify('boot');
      return previewOwner;
    },
    setPreviewWritable(on) {
      const next = Boolean(on) && phase === 'locked' && Boolean(previewOwner);
      if (next === previewWritable) return previewWritable;
      previewWritable = next;
      notify('boot');
      return previewWritable;
    },
    // Read-only key: while locked it resolves to the preview owner's namespace so an offline
    // cold start can show that account's own cache. Never use this to write.
    readKey(base) {
      if (typeof base !== 'string' || !base) return base;
      if (DEVICE.has(base)) return base;
      if (owner) return PREFIX + owner + ':' + base;
      if (phase === 'locked' && previewOwner) return PREFIX + previewOwner + ':' + base;
      return phase === 'locked' ? PREFIX + 'locked:' + base : base;
    },
    isDeviceKey(base) { return DEVICE.has(base); },
    key(base) {
      if (typeof base !== 'string' || !base) return base;
      if (DEVICE.has(base)) return base;
      if (owner) return PREFIX + owner + ':' + base;
      // A granted provisional identity writes into its own namespace, the same one readKey()
      // reads, so a record made while the cloud check is still running can never land anywhere else.
      if (phase === 'locked' && previewOwner && previewWritable) return PREFIX + previewOwner + ':' + base;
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
      previewWritable = false;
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
      // A write grant never survives a phase change: only a locked transition may hold one.
      previewWritable = false;
      epoch++;
      notify();
      return phase;
    },
    // A request must present the epoch it started with, or it may not write.
    stale(started) { return started !== epoch; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  });
})();
