'use strict';
/* ReviseAI real-backend layer: Supabase Auth + PostgREST via direct fetch.
   Direct REST (not supabase-js CDN) keeps the no-build-step site free of a
   third-party script dependency; the surface we need is small.
   Config comes from GET /api/config (Cloudflare env). The anon key is
   public by design — row-level security protects the data. The
   service_role key must NEVER appear in frontend code.
   If config is absent/unreachable, enabled=false and app.js keeps using
   the existing localStorage demo exactly as before. */
(function (global) {
  const SESSION_KEY = 'reviseai_supabase_session';
  let config = null;          // { supabaseUrl, supabaseAnonKey, aiConfigured }
  let session = null;         // { access_token, refresh_token, expires_at, user }
  let syncTimer = null;
  let lastSyncError = null;
  let lastSyncAt = null;      // ISO time of last successful save/load
  let syncState = 'idle';     // idle | saving | saved | error | offline
  let syncListeners = [];
  let pendingAuthEvent = null; // { type: 'signup'|'recovery'|'magiclink'|'error', message? }

  const ls = {
    get(k, fb) { try { const v = global.localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } },
    set(k, v) { try { global.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    remove(k) { try { global.localStorage.removeItem(k); } catch (e) {} }
  };
  const fetchFn = () => global.fetch.bind(global);

  /* ---- sync status (account page + dashboard indicator) ---- */
  function syncStatus() {
    return { enabled: enabled(), signedIn: !!user(), state: syncState,
             lastSyncAt, lastSyncError };
  }
  function emitSync() {
    const st = syncStatus();
    syncListeners.slice().forEach(cb => { try { cb(st); } catch (e) {} });
  }
  function setSync(state, err) {
    syncState = state;
    if (err !== undefined) lastSyncError = err;
    if (state === 'saved') { lastSyncAt = new Date().toISOString(); lastSyncError = null; }
    emitSync();
  }
  function onSync(cb) {
    syncListeners.push(cb);
    return () => { syncListeners = syncListeners.filter(x => x !== cb); };
  }
  function authEvent() { const e = pendingAuthEvent; pendingAuthEvent = null; return e; }

  function enabled() { return !!(config && config.supabaseUrl && config.supabaseAnonKey); }
  function aiConfigured() { return !!(config && config.aiConfigured); }
  function user() { return session && session.user ? session.user : null; }

  function authHeaders(extra) {
    /* PostgREST and Auth both expect apikey. Send the user JWT when signed
       in; otherwise send the public anon/publishable key as Bearer so the
       request is never treated as an unauthenticated anonymous role. */
    const bearer = (session && session.access_token) || (config && config.supabaseAnonKey) || '';
    return Object.assign({
      apikey: config.supabaseAnonKey,
      Authorization: 'Bearer ' + bearer,
      'content-type': 'application/json'
    }, extra || {});
  }

  async function readJson(r) { try { return await r.json(); } catch (e) { return null; } }
  function apiError(status, body, fallback) {
    const msg = (body && (body.msg || body.message || body.error_description || body.error)) || fallback;
    const err = new Error(msg); err.status = status; err.body = body;
    err.code = (body && (body.error_code || body.code)) || null;
    return err;
  }

  /* ---- config + session boot ---- */
  async function loadConfig() {
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
      const r = await fetchFn()('/api/config', ctrl ? { signal: ctrl.signal } : undefined);
      if (timer) clearTimeout(timer);
      if (!r.ok) return null;
      const j = await readJson(r);
      if (!j || !/^https:\/\//.test(j.supabaseUrl || '') || !j.supabaseAnonKey) {
        config = { aiConfigured: !!(j && j.aiConfigured) };
        return config;
      }
      config = {
        supabaseUrl: String(j.supabaseUrl).replace(/\/+$/, ''),
        supabaseAnonKey: String(j.supabaseAnonKey),
        aiConfigured: !!j.aiConfigured
      };
      return config;
    } catch (e) { return null; }
  }

  function saveSession(s) {
    session = s || null;
    if (s) ls.set(SESSION_KEY, s); else ls.remove(SESSION_KEY);
    mirrorLocalUser();
  }
  /* Keep app.js's synchronous currentUser() working: mirror the Supabase
     user into the existing local session/users keys (no password stored). */
  function mirrorLocalUser() {
    const u = user();
    if (!u) return;
    const name = (u.user_metadata && (u.user_metadata.name || u.user_metadata.full_name)) || u.email.split('@')[0];
    const all = ls.get('reviseai_users', {});
    all[u.email] = { name, email: u.email, id: u.id, supabase: true };
    ls.set('reviseai_users', all);
    ls.set('reviseai_session', { email: u.email });
  }
  function clearLocalSession() { ls.remove('reviseai_session'); }

  function normaliseSession(j) {
    if (!j || !j.access_token) return null;
    return {
      access_token: j.access_token,
      refresh_token: j.refresh_token || null,
      expires_at: j.expires_at || (Math.floor(Date.now() / 1000) + (j.expires_in || 3600)),
      user: j.user || null
    };
  }

  /* Returns true (refreshed), false (refresh token definitively rejected:
     session cleared) or 'transient' (network/server failure: session kept,
     so a flaky connection can never log the student out). */
  async function refreshSession() {
    if (!enabled() || !session || !session.refresh_token) return false;
    let r;
    try {
      r = await fetchFn()(config.supabaseUrl + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
    } catch (e) { return 'transient'; }
    const j = await readJson(r);
    if (!r.ok || !normaliseSession(j)) {
      if (r.status === 400 || r.status === 401) { saveSession(null); clearLocalSession(); return false; }
      return 'transient';
    }
    saveSession(normaliseSession(j));
    return true;
  }

  let fetchUserTransient = false;
  async function fetchUser() {
    fetchUserTransient = false;
    let r;
    try {
      r = await fetchFn()(config.supabaseUrl + '/auth/v1/user', { headers: authHeaders() });
    } catch (e) { fetchUserTransient = true; return user(); }
    const j = await readJson(r);
    if (!r.ok || !j || !j.id) {
      if (r.status !== 401 && r.status !== 403) { fetchUserTransient = true; return user(); }
      return null;
    }
    session.user = j; saveSession(session);
    return j;
  }
  /* Re-mirror the Supabase user into app.js's local keys if they were
     cleared (e.g. another tab / storage cleanup) while the real
     session still exists. Returns true if a user is signed in. */
  function ensureMirror() {
    if (!user()) return false;
    mirrorLocalUser();
    return true;
  }

  /* Supabase email links (confirmation, recovery, magic link) return the
     session in the URL hash: #access_token=...&refresh_token=...&type=...
     Parse it, establish the session, then strip the tokens from the URL
     so they never linger in history or get shared by copy-paste. */
  function parseAuthHash(hash) {
    if (!hash || hash.length < 2) return null;
    let params;
    try { params = new URLSearchParams(hash.replace(/^#/, '')); } catch (e) { return null; }
    const error = params.get('error_description') || params.get('error');
    if (error) return { type: 'error', message: error.replace(/\+/g, ' ') };
    const access = params.get('access_token');
    if (!access) return null;
    return {
      type: params.get('type') || 'magiclink',
      access_token: access,
      refresh_token: params.get('refresh_token') || null,
      expires_in: Number(params.get('expires_in')) || 3600,
      expires_at: Number(params.get('expires_at')) || null
    };
  }
  function cleanAuthHash() {
    try {
      const loc = global.location;
      if (loc && global.history && global.history.replaceState) {
        global.history.replaceState({}, '', loc.pathname + (loc.search || ''));
      }
    } catch (e) {}
  }

  /* Boot: load config; if Supabase is on, restore/refresh session and pull
     remote state into the local cache. Returns true if UI should re-render
     with a signed-in user. Never throws — demo fallback on any failure. */
  async function init(hooks) {
    hooks = hooks || {};
    await loadConfig();
    if (!enabled()) return false;
    const fromHash = parseAuthHash(global.location && global.location.hash);
    if (fromHash) {
      cleanAuthHash();
      if (fromHash.type === 'error') {
        pendingAuthEvent = fromHash;
      } else {
        saveSession(normaliseSession(fromHash));
        pendingAuthEvent = { type: fromHash.type };
      }
    }
    session = session || ls.get(SESSION_KEY, null);
    if (!session || !session.access_token) {
      /* Real auth is on: a leftover demo session must not look signed in. */
      const demo = ls.get('reviseai_session', null);
      const all = ls.get('reviseai_users', {});
      if (demo && !(all[demo.email] && all[demo.email].supabase)) clearLocalSession();
      return false;
    }
    mirrorLocalUser();
    try {
      const soon = Math.floor(Date.now() / 1000) + 60;
      if (!session.expires_at || session.expires_at < soon) {
        if ((await refreshSession()) === false) return false;
        /* 'transient': keep the session; sync will retry later. */
      }
      if (!(await fetchUser())) {
        if (fetchUserTransient) return !!user();
        const refreshed = await refreshSession();
        if (refreshed === true) await fetchUser();
        if (!user()) {
          if (refreshed === 'transient') return false;
          saveSession(null); clearLocalSession(); return false;
        }
      }
      if (hooks.onLogin) await hooks.onLogin(user());
      return true;
    } catch (e) { return !!user(); }
  }

  /* ---- auth actions ---- */
  function redirectTo() {
    try { return global.location.origin + '/auth?mode=login'; } catch (e) { return undefined; }
  }
  async function signUp(name, email, password) {
    const url = config.supabaseUrl + '/auth/v1/signup' +
      (redirectTo() ? '?redirect_to=' + encodeURIComponent(redirectTo()) : '');
    const r = await fetchFn()(url, {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ email, password, data: { name, full_name: name } })
    });
    const j = await readJson(r);
    if (!r.ok) throw apiError(r.status, j, 'Sign up failed. Please try again.');
    const s = normaliseSession(j);
    if (s && s.user) { saveSession(s); return { session: s, needsConfirmation: false }; }
    /* Email confirmation on (or obfuscated duplicate): no session returned. */
    return { session: null, needsConfirmation: true, user: j };
  }
  async function signIn(email, password) {
    const r = await fetchFn()(config.supabaseUrl + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ email, password })
    });
    const j = await readJson(r);
    if (!r.ok) throw apiError(r.status, j, 'Log in failed. Please try again.');
    const s = normaliseSession(j);
    if (!s) throw apiError(r.status, j, 'Log in failed. Please try again.');
    saveSession(s);
    if (!s.user) await fetchUser();
    return { session };
  }
  async function signOut() {
    try {
      if (enabled() && session) {
        await fetchFn()(config.supabaseUrl + '/auth/v1/logout', {
          method: 'POST', headers: authHeaders(), body: '{}'
        });
      }
    } catch (e) { /* local sign-out still happens */ }
    saveSession(null); clearLocalSession();
    lastSyncAt = null; setSync('idle', null);
  }
  async function resendConfirmation(email) {
    const url = config.supabaseUrl + '/auth/v1/resend' +
      (redirectTo() ? '?redirect_to=' + encodeURIComponent(redirectTo()) : '');
    const r = await fetchFn()(url, {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ type: 'signup', email })
    });
    if (!r.ok) throw apiError(r.status, await readJson(r), 'Could not resend the confirmation email.');
    return true;
  }
  async function recover(email) {
    const url = config.supabaseUrl + '/auth/v1/recover' +
      (redirectTo() ? '?redirect_to=' + encodeURIComponent(redirectTo()) : '');
    const r = await fetchFn()(url, {
      method: 'POST', headers: authHeaders(), body: JSON.stringify({ email })
    });
    if (!r.ok) throw apiError(r.status, await readJson(r), 'Could not send reset email.');
    return true;
  }

  /* ---- account actions (signed-in user) ---- */
  async function updatePassword(password) {
    const r = await fetchFn()(config.supabaseUrl + '/auth/v1/user', {
      method: 'PUT', headers: authHeaders(), body: JSON.stringify({ password })
    });
    const j = await readJson(r);
    if (!r.ok) throw apiError(r.status, j, 'Could not change your password.');
    if (j && j.id && session) { session.user = j; saveSession(session); }
    return true;
  }
  async function updateDisplayName(name) {
    const r = await fetchFn()(config.supabaseUrl + '/auth/v1/user', {
      method: 'PUT', headers: authHeaders(),
      body: JSON.stringify({ data: { name, full_name: name } })
    });
    const j = await readJson(r);
    if (!r.ok) throw apiError(r.status, j, 'Could not save your name.');
    if (j && j.id && session) { session.user = j; saveSession(session); }
    return user();
  }
  /* Delete saved progress rows and reset the profile counters. The auth
     account itself (email + password) remains: deleting that needs the
     service_role key on a server, which must never ship in the browser. */
  async function deleteSavedData(displayName) {
    if (!enabled() || !user()) return false;
    setSync('saving');
    try {
      const id = encodeURIComponent(user().id);
      const [sr, pr] = await Promise.all([
        rest('user_state?user_id=eq.' + id, { method: 'DELETE' }),
        rest('profiles?on_conflict=id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: { id: user().id, display_name: displayName || user().email.split('@')[0],
                  xp: 0, streak: 0, selected_course: null,
                  updated_at: new Date().toISOString() }
        })
      ]);
      if (!sr.ok || !pr.ok) { setSync('error', 'delete failed (' + (!sr.ok ? sr.status : pr.status) + ')'); return false; }
      setSync('saved');
      return true;
    } catch (e) { setSync('offline', 'offline'); return false; }
  }

  /* ---- data sync (PostgREST, RLS: own rows only) ---- */
  function rest(path, opts) {
    opts = opts || {};
    return fetchFn()(config.supabaseUrl + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: authHeaders(opts.headers),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
  }
  async function loadRemoteState() {
    if (!enabled() || !user()) return null;
    const id = encodeURIComponent(user().id);
    const [pr, sr] = await Promise.all([
      rest('profiles?id=eq.' + id + '&select=id,display_name,xp,streak,selected_course,updated_at'),
      rest('user_state?user_id=eq.' + id + '&select=state,updated_at')
    ]);
    if (!pr.ok || !sr.ok) {
      const status = !pr.ok ? pr.status : sr.status;
      setSync('error', 'load failed (' + status + ')');
      throw apiError(status, null, 'Could not load your saved progress.');
    }
    const profiles = await readJson(pr), states = await readJson(sr);
    setSync('saved');
    return {
      profile: profiles && profiles[0] ? profiles[0] : null,
      state: states && states[0] ? states[0].state : null
    };
  }
  async function pushState(d, displayName) {
    if (!enabled() || !user() || !d) return false;
    setSync('saving');
    const u = user();
    const profile = {
      id: u.id,
      display_name: displayName || (u.user_metadata && u.user_metadata.name) || u.email.split('@')[0],
      xp: Math.max(0, Math.round(d.xp || 0)),
      streak: Math.max(0, Math.round(d.streak || 0)),
      selected_course: d.course || null,
      updated_at: new Date().toISOString()
    };
    const [pr, sr] = await Promise.all([
      rest('profiles?on_conflict=id', {
        method: 'POST', body: profile,
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
      }),
      rest('user_state?on_conflict=user_id', {
        method: 'POST',
        body: { user_id: u.id, state: d, updated_at: new Date().toISOString() },
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
      })
    ]);
    if (!pr.ok || !sr.ok) {
      setSync('error', 'sync failed (' + (!pr.ok ? pr.status : sr.status) + ')');
      return false;
    }
    setSync('saved');
    return true;
  }
  /* Debounced save; local cache is written synchronously by app.js first,
     so offline changes survive and sync on the next successful push. */
  function scheduleSync(getState, displayName) {
    if (!enabled() || !user()) return;
    if (syncTimer) clearTimeout(syncTimer);
    setSync('saving');
    syncTimer = setTimeout(() => {
      pushState(getState(), displayName).catch(() => setSync('offline', 'offline'));
    }, 1200);
  }
  async function leaderboard(limit) {
    if (!enabled() || !user()) return null;
    const r = await rest('leaderboard?select=id,display_name,xp&order=xp.desc&limit=' + (limit || 20));
    if (!r.ok) return null;
    const rows = await readJson(r);
    return Array.isArray(rows) ? rows : null;
  }

  const api = {
    init, enabled, aiConfigured, user, signUp, signIn, signOut, recover, resendConfirmation, ensureMirror,
    updatePassword, updateDisplayName, deleteSavedData,
    loadRemoteState, pushState, scheduleSync, leaderboard,
    syncStatus, onSync, authEvent,
    _test: { normaliseSession, apiError, parseAuthHash, authHeaders, get config() { return config; },
             setConfig(c) { config = c; }, setSession(s) { session = s; } }
  };
  global.ReviseAIBackend = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
