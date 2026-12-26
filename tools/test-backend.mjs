// Mock tests for backend.js + functions/api/{config,tutor}.js
// Run: node tools/test-backend.mjs   (no network, no real keys)
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

/* --- browser globals backend.js expects --- */
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};
globalThis.location = { origin: 'https://revise-ai-4sc.pages.dev' };
let fetchImpl = async () => { throw new Error('no fetch mock set'); };
globalThis.fetch = (...a) => fetchImpl(...a);
const calls = [];
const mockFetch = handler => async (url, opts = {}) => {
  calls.push({ url, opts });
  const { status = 200, body = {} } = handler(url, opts) || {};
  return { ok: status >= 200 && status < 300, status, json: async () => body };
};

const Backend = require('../backend.js');
const { onRequestGet } = await import('../functions/api/config.js');
const tutor = await import('../functions/api/tutor.js');

let passed = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { passed++; console.log('ok -', name); });

/* --- /api/config --- */
await ok('config: no env -> nulls + aiConfigured false', async () => {
  const r = onRequestGet({ env: {} });
  assert.deepEqual(await r.json(), { supabaseUrl: null, supabaseAnonKey: null, aiConfigured: false });
});
await ok('config: valid env -> public values, AI key never returned', async () => {
  const r = onRequestGet({ env: {
    SUPABASE_URL: 'https://abcd1234.supabase.co/', SUPABASE_ANON_KEY: 'anon-key-1234567890abcd',
    AI_API_KEY: 'SECRET-DO-NOT-LEAK' } });
  const j = await r.json();
  assert.equal(j.supabaseUrl, 'https://abcd1234.supabase.co');
  assert.equal(j.aiConfigured, true);
  assert.ok(!JSON.stringify(j).includes('SECRET'));
});
await ok('config: junk URL rejected', async () => {
  const r = onRequestGet({ env: { SUPABASE_URL: 'https://evil.example.com', SUPABASE_ANON_KEY: 'x'.repeat(30) } });
  assert.equal((await r.json()).supabaseUrl, null);
});

/* --- config fallback (demo mode) --- */
await ok('init: /api/config unreachable -> disabled, no throw', async () => {
  fetchImpl = async () => { throw new Error('offline'); };
  assert.equal(await Backend.init(), false);
  assert.equal(Backend.enabled(), false);
});
await ok('init: config nulls -> disabled (demo fallback)', async () => {
  fetchImpl = mockFetch(() => ({ body: { supabaseUrl: null, supabaseAnonKey: null, aiConfigured: false } }));
  assert.equal(await Backend.init(), false);
  assert.equal(Backend.enabled(), false);
});

/* --- auth request shaping --- */
const SB = 'https://abcd1234.supabase.co';
Backend._test.setConfig({ supabaseUrl: SB, supabaseAnonKey: 'anon-key', aiConfigured: false });
await ok('signUp: posts name in user_metadata, session saved + mirrored', async () => {
  calls.length = 0;
  fetchImpl = mockFetch(() => ({ body: {
    access_token: 'at1', refresh_token: 'rt1', expires_in: 3600,
    user: { id: 'u1', email: 'a@school.com', user_metadata: { name: 'Alex Smith' } } } }));
  const res = await Backend.signUp('Alex Smith', 'a@school.com', 'hunter22');
  assert.equal(res.needsConfirmation, false);
  assert.ok(calls[0].url.startsWith(SB + '/auth/v1/signup?redirect_to='));
  assert.equal(calls[0].opts.headers.apikey, 'anon-key');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer anon-key');
  assert.deepEqual(JSON.parse(calls[0].opts.body).data, { name: 'Alex Smith', full_name: 'Alex Smith' });
  assert.equal(JSON.parse(store.get('reviseai_session')).email, 'a@school.com');
  assert.equal(JSON.parse(store.get('reviseai_users'))['a@school.com'].name, 'Alex Smith');
});
await ok('signUp: no session -> needsConfirmation (email confirm on)', async () => {
  fetchImpl = mockFetch(() => ({ body: { id: 'u2', email: 'b@school.com', identities: [] } }));
  const res = await Backend.signUp('Bea', 'b@school.com', 'hunter22');
  assert.equal(res.needsConfirmation, true);
});
await ok('signIn: password grant; bad creds throw provider message', async () => {
  fetchImpl = mockFetch(() => ({ status: 400, body: { msg: 'Invalid login credentials' } }));
  await assert.rejects(() => Backend.signIn('a@school.com', 'wrong'), /Invalid login credentials/);
  fetchImpl = mockFetch((url) => {
    assert.ok(url.includes('/auth/v1/token?grant_type=password'));
    return { body: { access_token: 'at2', refresh_token: 'rt2', expires_in: 3600,
      user: { id: 'u1', email: 'a@school.com', user_metadata: { name: 'Alex Smith' } } } };
  });
  await Backend.signIn('a@school.com', 'hunter22');
  assert.equal(Backend.user().id, 'u1');
});
await ok('recover: posts email with redirect', async () => {
  calls.length = 0;
  fetchImpl = mockFetch(() => ({ body: {} }));
  await Backend.recover('a@school.com');
  assert.ok(calls[0].url.startsWith(SB + '/auth/v1/recover?redirect_to='));
  assert.deepEqual(JSON.parse(calls[0].opts.body), { email: 'a@school.com' });
});

/* --- data sync shaping --- */
await ok('pushState: upserts profile + user_state with JWT', async () => {
  calls.length = 0;
  fetchImpl = mockFetch(() => ({ status: 201, body: {} }));
  const done = await Backend.pushState({ xp: 250, streak: 3, course: { level: 'GCSE' }, decks: [] }, 'Alex Smith');
  assert.equal(done, true);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].url.includes('/rest/v1/profiles?on_conflict=id'));
  assert.ok(calls[1].url.includes('/rest/v1/user_state?on_conflict=user_id'));
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer at2');
  assert.equal(calls[0].opts.headers.apikey, 'anon-key');
  assert.equal(JSON.parse(calls[0].opts.body).xp, 250);
  assert.equal(JSON.parse(calls[1].opts.body).state.xp, 250);
});
await ok('loadRemoteState + leaderboard parse rows', async () => {
  fetchImpl = mockFetch(url => url.includes('leaderboard')
    ? { body: [{ id: 'u1', display_name: 'Alex Smith', xp: 250 }] }
    : url.includes('profiles')
      ? { body: [{ id: 'u1', display_name: 'Alex Smith', xp: 250, streak: 3 }] }
      : { body: [{ state: { xp: 250, decks: [] } }] });
  const remote = await Backend.loadRemoteState();
  assert.equal(remote.state.xp, 250);
  assert.equal((await Backend.leaderboard())[0].display_name, 'Alex Smith');
});
await ok('parseAuthHash: signup/recovery tokens, error link, junk', () => {
  const h = Backend._test.parseAuthHash(
    '#access_token=at9&refresh_token=rt9&expires_in=3600&type=recovery');
  assert.equal(h.type, 'recovery');
  assert.equal(h.access_token, 'at9');
  assert.equal(h.refresh_token, 'rt9');
  assert.equal(Backend._test.parseAuthHash('#access_token=a&type=signup').type, 'signup');
  const err = Backend._test.parseAuthHash('#error=access_denied&error_description=Email+link+is+invalid');
  assert.equal(err.type, 'error');
  assert.equal(err.message, 'Email link is invalid');
  assert.equal(Backend._test.parseAuthHash(''), null);
  assert.equal(Backend._test.parseAuthHash('#section-2'), null);
});
await ok('updatePassword + updateDisplayName: PUT /auth/v1/user', async () => {
  calls.length = 0;
  fetchImpl = mockFetch(() => ({ body: { id: 'u1', email: 'a@school.com',
    user_metadata: { name: 'Alexandra Smith' } } }));
  await Backend.updatePassword('newpass1');
  assert.equal(calls[0].opts.method, 'PUT');
  assert.ok(calls[0].url.endsWith('/auth/v1/user'));
  assert.deepEqual(JSON.parse(calls[0].opts.body), { password: 'newpass1' });
  await Backend.updateDisplayName('Alexandra Smith');
  assert.deepEqual(JSON.parse(calls[1].opts.body),
    { data: { name: 'Alexandra Smith', full_name: 'Alexandra Smith' } });
  assert.equal(JSON.parse(store.get('reviseai_users'))['a@school.com'].name, 'Alexandra Smith');
});
await ok('syncStatus: saved after push, listeners notified', async () => {
  const seen = [];
  const off = Backend.onSync(st => seen.push(st.state));
  fetchImpl = mockFetch(() => ({ status: 201, body: {} }));
  await Backend.pushState({ xp: 1, streak: 1, decks: [] }, 'Alexandra Smith');
  off();
  assert.deepEqual(seen, ['saving', 'saved']);
  assert.equal(Backend.syncStatus().state, 'saved');
  assert.ok(Backend.syncStatus().lastSyncAt);
});
await ok('deleteSavedData: deletes state row, resets profile counters', async () => {
  calls.length = 0;
  fetchImpl = mockFetch(() => ({ status: 204, body: {} }));
  assert.equal(await Backend.deleteSavedData('Alexandra Smith'), true);
  assert.ok(calls.some(c => c.opts.method === 'DELETE' &&
    c.url.includes('/rest/v1/user_state?user_id=eq.u1')));
  const profile = calls.find(c => c.url.includes('/rest/v1/profiles'));
  const body = JSON.parse(profile.opts.body);
  assert.equal(body.xp, 0); assert.equal(body.streak, 0);
  assert.equal(body.selected_course, null);
});
await ok('signOut: calls logout, clears local session', async () => {
  fetchImpl = mockFetch(() => ({ body: {} }));
  await Backend.signOut();
  assert.equal(Backend.user(), null);
  assert.equal(store.has('reviseai_session'), false);
});

await ok('init: recovery hash establishes session, cleans URL, sets event', async () => {
  let cleaned = null;
  globalThis.location = { origin: 'https://revise-ai-4sc.pages.dev',
    pathname: '/auth', search: '?mode=login',
    hash: '#access_token=atR&refresh_token=rtR&expires_in=3600&type=recovery' };
  globalThis.history = { replaceState: (a, b, url) => { cleaned = url; } };
  fetchImpl = mockFetch(url => url.includes('/api/config')
    ? { body: { supabaseUrl: SB, supabaseAnonKey: 'anon-key', aiConfigured: false } }
    : { body: { id: 'u1', email: 'a@school.com', user_metadata: { name: 'Alex' } } });
  assert.equal(await Backend.init(), true);
  assert.equal(Backend.user().email, 'a@school.com');
  assert.equal(cleaned, '/auth?mode=login');
  assert.equal(Backend.authEvent().type, 'recovery');
  assert.equal(Backend.authEvent(), null); // consumed once
  globalThis.location = { origin: 'https://revise-ai-4sc.pages.dev' };
});

/* --- tutor validation / parsing / fallback --- */
await ok('tutor validateBody: modes, limits, snippet caps', () => {
  assert.equal(tutor.validateBody({ message: 'hi' }).mode, 'ask');
  assert.ok(tutor.validateBody({ mode: 'ask', message: 'x'.repeat(4001) }).error);
  assert.ok(!tutor.validateBody({ mode: 'flashcards', message: 'x'.repeat(15000) }).error);
  const v = tutor.validateBody({ mode: 'ask', message: 'q',
    context: { course: 'GCSE Biology', snippets: Array(9).fill('s'.repeat(2000)) } });
  assert.equal(v.snippets.length, 5);
  assert.equal(v.snippets[0].length, 1200);
});
await ok('tutor parseCards: fenced JSON, aliases, junk rejected', () => {
  assert.deepEqual(tutor.parseCards('```json\n[{"q":"Q1","a":"A1"}]\n```'), [{ q: 'Q1', a: 'A1' }]);
  assert.deepEqual(tutor.parseCards('[{"question":"Q","answer":"A"}]'), [{ q: 'Q', a: 'A' }]);
  assert.equal(tutor.parseCards('no cards here'), null);
});
const tutorReq = body => new Request('https://x/api/tutor', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
await ok('tutor: no AI key -> 501 fallback preserved', async () => {
  const r = await tutor.onRequestPost({ request: tutorReq({ mode: 'ask', message: 'hi' }), env: {} });
  assert.equal(r.status, 501);
});
await ok('tutor: flashcards mode returns parsed cards (mock provider)', async () => {
  fetchImpl = mockFetch((url, opts) => {
    const sent = JSON.parse(opts.body);
    assert.ok(sent.messages[0].content.includes('JSON array'));
    assert.ok(sent.messages[0].content.includes('GCSE Biology'));
    return { body: { choices: [{ message: { content: '[{"q":"Q1","a":"A1"},{"q":"Q2","a":"A2"}]' } }] } };
  });
  globalThis.fetch = fetchImpl;
  const r = await tutor.onRequestPost({
    request: tutorReq({ mode: 'flashcards', message: 'notes', context: { course: 'GCSE Biology' } }),
    env: { AI_API_KEY: 'test-key' } });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).cards.length, 2);
});
await ok('tutor: provider error mapped, body not leaked', async () => {
  globalThis.fetch = mockFetch(() => ({ status: 500, body: { error: 'SECRET-DETAIL' } }));
  const r = await tutor.onRequestPost({
    request: tutorReq({ mode: 'ask', message: 'hi' }), env: { AI_API_KEY: 'test-key' } });
  assert.equal(r.status, 502);
  assert.ok(!(await r.text()).includes('SECRET-DETAIL'));
});

await ok('resendConfirmation: POST /auth/v1/resend type signup + redirect', async () => {
  Backend._test.setConfig({ supabaseUrl: SB, supabaseAnonKey: 'anon-key', aiConfigured: false });
  globalThis.fetch = (...a) => fetchImpl(...a); // tutor tests replaced global fetch
  calls.length = 0;
  fetchImpl = mockFetch(() => ({ body: {} }));
  assert.equal(await Backend.resendConfirmation('b@school.com'), true);
  assert.ok(calls[0].url.startsWith(SB + '/auth/v1/resend?redirect_to='));
  assert.deepEqual(JSON.parse(calls[0].opts.body), { type: 'signup', email: 'b@school.com' });
});
await ok('signIn: error_code preserved for email_not_confirmed mapping', async () => {
  fetchImpl = mockFetch(() => ({ status: 400,
    body: { error_code: 'email_not_confirmed', msg: 'Email not confirmed' } }));
  await assert.rejects(() => Backend.signIn('b@school.com', 'hunter22'),
    e => e.code === 'email_not_confirmed' && e.status === 400);
});
await ok('init: expired session + network failure keeps session (no logout)', async () => {
  Backend._test.setSession(null);
  store.set('reviseai_supabase_session', JSON.stringify({
    access_token: 'atOld', refresh_token: 'rtOld', expires_at: 1,
    user: { id: 'u1', email: 'a@school.com', user_metadata: { name: 'Alex' } } }));
  store.delete('reviseai_session');
  fetchImpl = async url => {
    if (String(url).includes('/api/config')) {
      return { ok: true, status: 200, json: async () =>
        ({ supabaseUrl: SB, supabaseAnonKey: 'anon-key', aiConfigured: false }) };
    }
    throw new Error('network down');
  };
  assert.equal(await Backend.init(), true);
  assert.equal(Backend.user().email, 'a@school.com');
  assert.equal(JSON.parse(store.get('reviseai_session')).email, 'a@school.com');
  assert.equal(Backend.ensureMirror(), true);
});
await ok('init: refresh token definitively rejected (400) clears session', async () => {
  Backend._test.setSession(null);
  fetchImpl = mockFetch(url => String(url).includes('/api/config')
    ? { body: { supabaseUrl: SB, supabaseAnonKey: 'anon-key', aiConfigured: false } }
    : { status: 400, body: { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } });
  assert.equal(await Backend.init(), false);
  assert.equal(Backend.user(), null);
  assert.equal(store.has('reviseai_session'), false);
});

console.log('\n' + passed + ' tests passed');
