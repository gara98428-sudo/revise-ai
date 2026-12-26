// Study Engine tests: pure round generation against real BTEC Business
// data + DOM-stub render checks for /auth and dashboard.
// Run: node tools/test-study-engine.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const backendSrc = fs.readFileSync(path.join(root, 'backend.js'), 'utf8');

let passed = 0;
const ok = (name, fn) => Promise.resolve().then(fn)
  .then(() => { passed++; console.log('ok -', name); });

/* ---------- DOM stub ---------- */
const ALL_HTML = [];
function makeEl() {
  const el = {
    children: [], dataset: {}, value: '', textContent: '',
    style: { setProperty() {} }, offsetWidth: 100, offsetHeight: 50,
    scrollHeight: 500, scrollTop: 0, clientHeight: 400, isConnected: true,
    classList: { _s: new Set(),
      add(...c) { c.forEach(x => this._s.add(x)); },
      remove(...c) { c.forEach(x => this._s.delete(x)); },
      toggle(c, force) { if (force) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); } },
    addEventListener() {}, removeEventListener() {},
    setAttribute() {}, getAttribute() { return null; },
    appendChild(c) { el.children.push(c); return c; },
    insertBefore(c) { el.children.unshift(c); return c; },
    prepend(c) { el.children.unshift(c); }, append(c) { el.children.push(c); },
    firstChild: null, scrollLeft: 0,
    after() {}, before() {}, remove() {}, focus() {}, select() {},
    scrollIntoView() {}, click() { if (el.onclick) el.onclick({ target: el }); },
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    closest() { return null; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 40 }; },
    setPointerCapture() {}
  };
  let html = '';
  Object.defineProperty(el, 'innerHTML', {
    get: () => html, set: v => { html = String(v); ALL_HTML.push(html); }
  });
  return el;
}

function boot(pathname, search, seedUser) {
  const appEl = makeEl();
  const store = new Map();
  if (seedUser) {
    store.set('reviseai_session', JSON.stringify({ email: 'a@school.com' }));
    store.set('reviseai_users', JSON.stringify({
      'a@school.com': { name: 'Alex Smith', email: 'a@school.com' } }));
    store.set('reviseai_data_a@school.com', JSON.stringify({
      xp: 40, streak: 2, activity: [0, 0, 0, 0, 0, 0, 10], exams: [],
      quizScores: [], subtopicsDone: [], course: { level: 'BTEC', board: 'pearson-btec', slug: 'business' },
      courses: [], friends: [], outcomes: {}, criteriaTicks: {},
      streakInfo: { freezes: 0, lastStudy: null, prevStreak: 0, repairFor: null, freezeAwarded: [] },
      decks: [], onboarding: { completed: true, dailyGoalMins: 20 },
      lastActivity: null, prefs: {}
    }));
  }
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    URLSearchParams, Map, Set, Promise, JSON, Math, Date, Object, Array,
    String, Number, Boolean, RegExp, Error,
    performance: { now: () => Date.now() },
    requestAnimationFrame: f => f(),
    IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: {
      getItem: k => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { pathname, search: search || '', hash: '',
      origin: 'https://reviseaii.co.uk',
      href: 'https://reviseaii.co.uk' + pathname + (search || '') },
    history: { pushState() {}, replaceState() {} },
    navigator: {},
    fetch: async url => {
      const p = String(url).replace(/^\//, '');
      if (p.startsWith('api/')) {
        return { ok: true, status: 200,
          json: async () => ({ supabaseUrl: null, supabaseAnonKey: null, aiConfigured: false }) };
      }
      const file = path.join(root, p);
      const body = JSON.parse(fs.readFileSync(file, 'utf8'));
      return { ok: true, status: 200, json: async () => body };
    },
    document: {
      querySelector: s => (s === '#app' ? appEl : makeEl()),
      querySelectorAll: () => [],
      createElement: () => makeEl(),
      createDocumentFragment: () => makeEl(),
      addEventListener() {}, removeEventListener() {},
      documentElement: Object.assign(makeEl(), { dataset: { theme: 'light' } }),
      body: makeEl()
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.addEventListener = () => {};
  sandbox.window.matchMedia = sandbox.matchMedia;
  sandbox.window.scrollTo = () => {};
  sandbox.window.innerHeight = 800;
  sandbox.REVISEAI_ASSETS = {};
  vm.createContext(sandbox);
  vm.runInContext(backendSrc, sandbox, { filename: 'backend.js' });
  vm.runInContext(appSrc, sandbox, { filename: 'app.js' });
  return { sandbox, appEl };
}
const tick = () => new Promise(r => setTimeout(r, 80));

/* ---------- render checks ---------- */
await ok('auth login renders form', async () => {
  const { appEl } = boot('/auth', '?mode=login', false);
  await tick();
  assert.match(appEl.innerHTML, /Welcome back/);
  assert.match(appEl.innerHTML, /f-email/);
});
await ok('auth signup renders form', async () => {
  const { appEl } = boot('/auth', '?mode=signup', false);
  await tick();
  assert.match(appEl.innerHTML, /f-name/);
  assert.match(appEl.innerHTML, /Everything free/);
});
await ok('dashboard decluttered: hero/today/stats only', async () => {
  ALL_HTML.length = 0;
  boot('/app', '', true);
  await tick(); await tick(); await tick(); await tick();
  const all = ALL_HTML.join('\n');
  assert.match(all, /Daily quest/);
  assert.match(all, /Start studying|Jump back in/);
  assert.match(all, /Today plan/);
  assert.match(all, /Business/);
  for (const gone of [/Your subject path/, /Readiness by unit/,
      /Progress this week/, /Your decks/, /Exam plan/, /Daily reminder/,
      /My account/, /Install the ReviseAI app/]) {
    assert.ok(!gone.test(all), 'dashboard still shows ' + gone);
  }
});
await ok('bottom nav fixed outside app-shell, sessions hide it', async () => {
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(css, /\.bottom-nav\{position:fixed/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /\.app-shell\.is-session ~ \.bottom-nav/);
  assert.ok(!/html,body\{overflow-x:hidden\}/.test(css),
    'overflow-x:hidden breaks fixed nav on iOS');
  const shell = appSrc.indexOf('class="app-shell');
  const nav = appSrc.indexOf('<nav class="bottom-nav"');
  const mainClose = appSrc.indexOf('<main class="main page-in"');
  assert.ok(shell > -1 && nav > mainClose, 'nav after main');
  assert.ok(appSrc.slice(mainClose, nav).includes('</div>\n  </div>'),
    'app-shell closed before bottom nav');
  ALL_HTML.length = 0;
  boot('/app/learn', '', true);
  await tick(); await tick(); await tick();
  assert.match(ALL_HTML.join('\n'), /Unit 1: Exploring Business/,
    'subject path units live in Learn');
  ALL_HTML.length = 0;
  boot('/app/account', '', true);
  await tick(); await tick();
  const acct = ALL_HTML.join('\n');
  assert.match(acct, /Daily reminder/, 'reminder moved to Account');
  assert.match(acct, /Progress this week/, 'week XP moved to Account');
});
await ok('landing renders', async () => {
  const { appEl } = boot('/', '', false);
  await tick();
  assert.match(appEl.innerHTML, /Plan smarter/);
});

/* ---------- pure engine logic vs real data ---------- */
const { sandbox } = boot('/', '', false);
await tick();
const SE = sandbox.StudyEngine;
assert.ok(SE, 'StudyEngine exposed');
const core = JSON.parse(fs.readFileSync(path.join(root, 'data/btec/business.json'), 'utf8'));
const course = { level: 'BTEC', board: 'pearson-btec', boardLabel: 'Pearson BTEC',
  subject: 'Business', slug: 'business' };
const pool = SE.seBuildItems(core);
const emptyD = { outcomes: {}, prefs: {}, onboarding: { dailyGoalMins: 20 } };

await ok('item pool built from glossary/keypoints/misconceptions/flashcards/questions', () => {
  const kinds = {};
  pool.forEach(i => { kinds[i.kind] = (kinds[i.kind] || 0) + 1; });
  console.log('   pool:', kinds);
  assert.ok(kinds.term >= 40 && kinds.keypoint >= 50 &&
    kinds.misconception >= 20 && kinds.flashcard >= 200 && kinds.question >= 100);
});

await ok('round generates 10+ valid questions with answers in options', () => {
  for (let trial = 0; trial < 25; trial++) {
    const q = SE.seBuildRound(emptyD, course, pool, { count: 10 });
    assert.ok(q.length >= 10, 'round length ' + q.length);
    for (const question of q) {
      assert.ok(question.format, 'format present');
      if (question.format === 'mcq') {
        assert.ok(question.options.length >= 3);
        assert.ok(question.options.includes(question.answer),
          'answer among options: ' + question.prompt);
        assert.equal(new Set(question.options.map(o => SE.seNorm(o))).size,
          question.options.length, 'distractors distinct');
      }
      if (question.format === 'matching') {
        assert.ok(question.pairs.length >= 4);
        question.pairs.forEach(p => assert.ok(p.left && p.right));
      }
      if (['typed', 'cloze', 'truefalse'].includes(question.format)) {
        assert.ok(question.answer, 'answer present for ' + question.format);
      }
    }
  }
});

await ok('escalation: stage0 MCQ-ish, stage2 typed/cloze', () => {
  const terms = pool.filter(i => i.kind === 'term');
  const gloss = terms.map(i => i.term);
  let mcq = 0, typedOrCloze = 0;
  for (const t of terms.slice(0, 30)) {
    const q0 = SE.seMakeQuestion(t, pool, gloss, 0, {});
    if (q0 && (q0.format === 'mcq' || q0.format === 'truefalse')) mcq++;
    const q2 = SE.seMakeQuestion(t, pool, gloss, 2, {});
    if (q2 && (q2.format === 'typed' || q2.format === 'cloze')) typedOrCloze++;
  }
  assert.ok(mcq >= 25, 'stage0 recognition formats: ' + mcq);
  assert.ok(typedOrCloze >= 25, 'stage2 recall formats: ' + typedOrCloze);
});

await ok('typed grading accepts typo/case, rejects wrong', () => {
  assert.equal(SE.seGradeTyped('limited liabilty', 'Limited liability'), true);
  assert.equal(SE.seGradeTyped('LIMITED LIABILITY', 'Limited liability'), true);
  assert.equal(SE.seGradeTyped('the stakeholder', 'Stakeholder'), true);
  assert.equal(SE.seGradeTyped('unlimited liability', 'Limited liability'), false);
  assert.equal(SE.seGradeTyped('banana', 'Stakeholder'), false);
  assert.equal(SE.seGradeTyped('', 'Stakeholder'), false);
});

await ok('cloze blanks a real term', () => {
  const cz = SE.seCloze('A stakeholder is anyone affected by a business.',
    ['stakeholder', 'limited liability']);
  assert.ok(cz && cz.text.includes('_____') && /stakeholder/i.test(cz.answer));
});

await ok('mastery derives from outcomes, unseen = 0', () => {
  assert.equal(SE.seMastery(emptyD, course, pool), 0);
  const d = { outcomes: {}, prefs: {}, xp: 0, streak: 0,
    activity: [0,0,0,0,0,0,0],
    streakInfo: { freezes: 0, lastStudy: null, prevStreak: 0, repairFor: null, freezeAwarded: [] } };
  const terms = pool.filter(i => i.kind === 'term').slice(0, 40);
  sandbox.__d = d; sandbox.__course = course; sandbox.__terms = terms;
  vm.runInContext('__terms.forEach(i => { recordOutcome(__d, __course, "term", i.term, i.topic, true, {typed:true}); recordOutcome(__d, __course, "term", i.term, i.topic, true, {typed:true}); })', sandbox);
  /* Honest coverage (audit 21 Dec 2026): mastering 40 items of a
     several-hundred-item pool must NOT read as >50% course mastery. */
  const whole = SE.seMastery(d, course, pool);
  assert.ok(whole > 0 && whole <= 15, 'whole-pool mastery after 40 items: ' + whole);
  assert.equal(SE.seMastery(d, course, terms), 100);
});

await ok('settings can disable typed/matching', () => {
  const q = SE.seBuildRound(emptyD, course, pool,
    { count: 10, settings: { typed: false, matching: false } });
  assert.ok(!q.some(x => x.format === 'typed' || x.format === 'matching'));
});

await ok('topic round stays on topic when pool allows', () => {
  const topic = core.topics[0].title;
  const q = SE.seBuildRound(emptyD, course, pool, { count: 8, topic });
  const onTopic = q.filter(x => x.format === 'matching' ||
    x.item.topic === topic).length;
  assert.ok(onTopic >= Math.ceil(q.length * 0.5),
    `on-topic ${onTopic}/${q.length} for ${topic}`);
});

await ok('study/learn/quizzes/tutor hubs render as menus', async () => {
  for (const [pathName, needle] of [
    ['/app/flashcards', /Decks[\s\S]*My decks[\s\S]*Official decks/],
    ['/app/learn', /Unit 1: Exploring Business/],
    ['/app/quizzes', /Study round/],
    ['/app/tutor', /AI Tutor|Quiz me/]
  ]) {
    ALL_HTML.length = 0;
    boot(pathName, '', true);
    await tick(); await tick(); await tick();
    assert.match(ALL_HTML.join('\n'), needle, pathName);
  }
});

await ok('dedicated session screens render (own page, back header)', async () => {
  for (const [pathName, search, needle] of [
    ['/app/study', '', /Study round|back-link/],
    ['/app/study/flip', '', /Flip|back-link/],
    ['/app/learn/unit', '?unit=0', /Study this unit/],
    ['/app/learn/lesson', '?unit=0&lesson=0', /Check me|Part 1 of/],
    ['/app/quizzes/test', '', /Start test/],
    ['/app/quizzes/match', '', /How Match works/],
    ['/app/coursework', '', /Coursework Coach/],
    ['/app/coursework/unit', '?unit=1', /Criteria checklist/],
    ['/app/decks/create', '', /Create from notes/],
    ['/app/decks/import', '', /Import a deck/],
    ['/app/decks/youtube', '', /YouTube/],
    ['/app/decks/record', '', /Record lecture/],
    ['/app/decks/manual', '', /Build a deck/],
    ['/app/decks/course', '', /Official course decks/],
    ['/app/live', '', /Live study room/],
    ['/app/account', '', /My account/],
    ['/app/planner', '', /Exam Ready/]
  ]) {
    ALL_HTML.length = 0;
    boot(pathName, search, true);
    await tick(); await tick(); await tick(); await tick();
    assert.match(ALL_HTML.join('\n'), needle, pathName + search);
  }
});

await ok('test/match timers do not start before Start', async () => {
  for (const pathName of ['/app/quizzes/test', '/app/quizzes/match']) {
    ALL_HTML.length = 0;
    boot(pathName, '', true);
    await tick(); await tick(); await tick();
    const all = ALL_HTML.join('\n');
    assert.doesNotMatch(all, /left<|match-clock|test-clock/, pathName + ' clock running early');
  }
});

await ok('set-tasks removed: no nav, route redirects to dashboard', async () => {
  assert.doesNotMatch(appSrc, /Set Tasks|viewSetTasks/);
  ALL_HTML.length = 0;
  boot('/app/set-tasks', '', true);
  await tick(); await tick(); await tick();
  assert.match(ALL_HTML.join('\n'), /Daily quest/);
});

await ok('flip card: no double space-flip, drag cancel resets, deep routes revalidate', () => {
  assert.match(appSrc, /e\.preventDefault\(\); e\.stopPropagation\(\); flip\(\);/);
  assert.match(appSrc, /addEventListener\('pointercancel'/);
  const headers = fs.readFileSync(path.join(root, '_headers'), 'utf8');
  assert.match(headers, /\/app\/\*\n {2}Cache-Control: public, max-age=0, must-revalidate/);
});

await ok('misconception polarity: confident served TF, ambiguous paused', () => {
  const P = SE.seMisconceptionPolarity;
  // Hand-labelled sample cases (100-item validation: 30 confident, 30/30)
  assert.equal(P('Marketing is not just advertising'), 'true');
  assert.equal(P('Plant mass comes mainly from CO2, not soil'), 'true');
  assert.equal(P('Not all Christians practise sacraments in the same way'), 'true');
  assert.equal(P('Automation always improves quality for every scale'), 'false');
  assert.equal(P('Stakeholders are only shareholders'), 'false');
  assert.equal(P('Correlation proves causation.'), 'false');
  assert.equal(P('Treating heritage as only old buildings; language is heritage too.'), null);
  assert.equal(P('Assuming the biggest earthquake always causes the most deaths'), null);
  assert.equal(P('Oxygen released comes from water splitting'), null);
  assert.equal(P('Links need not be tested before sending'), null);
  const mcs = pool.filter(i => i.kind === 'misconception');
  const gloss = pool.filter(i => i.kind === 'term').map(i => i.term);
  let served = 0;
  for (const mc of mcs) {
    const q = SE.seMakeQuestion(mc, pool, gloss, 1, {});
    if (!mc.polarity) assert.equal(q, null, 'ambiguous served: ' + mc.prompt);
    else {
      served++;
      assert.equal(q.format, 'truefalse');
      assert.equal(q.answer, mc.polarity === 'true' ? 'True' : 'False');
      assert.ok(q.why, 'why-feedback present');
    }
  }
  console.log('   misconceptions served/paused:', served, '/', mcs.length - served);
});

await ok('daily round includes applied exam questions + why-feedback', () => {
  for (let trial = 0; trial < 10; trial++) {
    const q = SE.seBuildRound(emptyD, course, pool, { count: 10, includeExam: true });
    assert.ok(q.filter(x => x.format === 'exam').length >= 2,
      'exam questions in round: ' + q.map(x => x.format).join(','));
    for (const x of q) if (x.format !== 'matching' && x.format !== 'exam') {
      assert.ok(x.why, 'why missing for ' + x.format + ': ' + x.prompt);
    }
  }
  assert.match(appSrc, /Mark my answer with AI/);
  assert.match(appSrc, /mode: 'mark'/);
  assert.match(appSrc, /se-why/);
});

await ok('tier/target profile: stretch vs essentials ordering', () => {
  assert.equal(SE.seProfile({ onboarding: { tier: 'Higher', targetGrade: 'Grade 9' } }), 'stretch');
  assert.equal(SE.seProfile({ onboarding: { tier: 'Foundation', targetGrade: 'Grade 5' } }), 'essentials');
  assert.equal(SE.seProfile({ onboarding: { tier: 'Distinction aim' } }), 'stretch');
  assert.equal(SE.seProfile({ onboarding: { confidence: { Maths: 'Struggling' } } }), 'essentials');
  assert.equal(SE.seProfile({ onboarding: {} }), 'standard');
  const stretchD = { outcomes: {}, prefs: {}, onboarding: { tier: 'Higher', targetGrade: 'Grade 9' } };
  const q = SE.seBuildRound(stretchD, course, pool, { count: 10, includeExam: true });
  assert.ok(q.filter(x => x.format === 'exam').length >= 3, 'stretch exam count');
  const essD = { outcomes: {}, prefs: {}, onboarding: { tier: 'Foundation' } };
  const q2 = SE.seBuildRound(essD, course, pool, { count: 10, includeExam: true });
  assert.ok(q2.every(x => x.format === 'matching' || SE.seItemDifficulty(x.item) <= 2),
    'essentials holds back hard items');
});

await ok('diagnostic/today/cram/reminders/lesson-gate wiring present', async () => {
  for (const needle of [/Today plan/, /Due today — all subjects/, /viewDiagnostic/,
      /Cram mode/, /reminderICS/, /no push server/, /checksAttempted/,
      /weakest high-yield/, /spacedDaysFor/, /Which tier or aim/,
      /How confident are you/, /Any topics you already know are weak/]) {
    assert.match(appSrc, needle);
  }
  ALL_HTML.length = 0;
  boot('/app/diagnostic', '', true);
  await tick(); await tick(); await tick(); await tick();
  assert.match(ALL_HTML.join('\n'), /Diagnostic/);
  ALL_HTML.length = 0;
  boot('/app', '', true);
  await tick(); await tick(); await tick(); await tick();
  assert.match(ALL_HTML.join('\n'), /Today plan/);
});

await ok('blank topics recovered in shipped data (Business)', () => {
  const blank = core.flashcards.concat(core.questions).filter(i => !i.topic).length;
  const total = core.flashcards.length + core.questions.length;
  console.log('   business blank topics:', blank, '/', total);
  assert.ok(blank < total * 0.4, 'too many blank topics remain');
});

await ok('landing claims only features that exist', async () => {
  const { appEl } = boot('/', '', false);
  await tick();
  const html = appEl.innerHTML;
  for (const gone of ['YouTube', 'Excel', 'Advanced study planner',
                      'Personalised weak-topic', 'Friends & leaderboards',
                      'mock quizzes', 'friendly competition']) {
    assert.ok(!html.includes(gone), 'landing still claims: ' + gone);
  }
  assert.match(html, /BTEC coursework criteria coach/);
  assert.match(html, /Import decks from CSV/);
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(!/friend leaderboards|Personalised exam plans/.test(index),
    'index meta still overclaims');
});

await ok('BTEC marking guard strips scores, invented stats and rewrites', async () => {
  const tutor = await import(path.join(root, 'functions/api/tutor.js'));
  const msg = 'COURSEWORK CRITERIA CHECK. Criteria: A.P1 explain segmentation. ' +
    'STUDENT DRAFT: Tesco segments by age and income.';
  assert.equal(tutor.isBtecMarking('mark', msg), true);
  assert.equal(tutor.isBtecMarking('ask', msg), false);
  const reply = [
    'Score: 4/15 — each criterion is worth 5 marks.',
    '1. A.P1 — NOT YET. You mention age but do not explain the bases. ' +
      'Tesco has over 6,800 stores and 2% higher market share.',
    "Improved sentence: 'Tesco segments its market by age to target families.'",
    'Next fix: explain which bases you used and why, in your own words.'
  ].join('\n');
  const clean = tutor.sanitizeBtecMarking(reply, msg);
  assert.ok(!/4\/15|worth 5|6,800|2%|Improved sentence/.test(clean),
    'guard leaked: ' + clean);
  assert.match(clean, /A\.P1 — NOT YET/);
  assert.match(clean, /Next fix/);
  const prompt = tutor.systemPrompt('mark', 'BTEC Business', [], msg);
  assert.match(prompt, /NOT worth marks/);
  assert.match(prompt, /NEVER invent statistics/);
  assert.match(
    tutor.systemPrompt('mark', 'GCSE Biology', [], 'Mark my answer (4 marks): ...'),
    /never provide an improved sentence/,
    'generic marking still offers a rewrite');
});

await ok('shipped Biology topics filled, Maths practicals not corrupted', () => {
  const bio = JSON.parse(fs.readFileSync(
    path.join(root, 'data/gcse/biology.json'), 'utf8'));
  const titles = new Set(bio.topics.map(t => t.title));
  assert.ok(bio.questions.every(q => titles.has(q.topic)),
    'Biology question with blank/unknown topic');
  assert.ok(bio.flashcards.every(f => f.topic),
    'Biology flashcard with blank topic');
  const maths = JSON.parse(fs.readFileSync(
    path.join(root, 'data/gcse/mathematics.json'), 'utf8'));
  assert.ok(!maths.practicals.some(p => String(p.name || '').trim().length <= 1),
    'Maths practicals still single-character rows');
});

await ok('PWA: manifest, icons, service worker, install UX wired', () => {
  const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(man.short_name, 'ReviseAI');
  assert.equal(man.start_url, '/app');
  assert.equal(man.display, 'standalone');
  assert.ok(man.theme_color && man.background_color);
  const sizes = man.icons.map(i => i.sizes + ':' + (i.purpose || 'any'));
  assert.ok(sizes.includes('192x192:any') && sizes.includes('512x512:any')
    && sizes.includes('512x512:maskable'), 'manifest icons incomplete: ' + sizes);
  const iconFn = fs.readFileSync(path.join(root, 'functions/icons/[name].js'), 'utf8');
  for (const [file, px] of [['icons/icon-192.png', 192], ['icons/icon-512.png', 512],
      ['icons/maskable-512.png', 512], ['icons/apple-touch-icon.png', 180]]) {
    const disk = path.join(root, file);
    let buf;
    if (fs.existsSync(disk)) buf = fs.readFileSync(disk);
    else {
      const name = path.basename(file);
      const m = iconFn.match(new RegExp('"' + name.replace('.', '\\.') + '":\\s*"([^"]+)"'));
      assert.ok(m, 'missing icon ' + name + ' in functions/icons/[name].js');
      buf = Buffer.from(m[1], 'base64');
    }
    assert.equal(buf.toString('ascii', 1, 4), 'PNG', file + ' not PNG');
    assert.equal(buf.readUInt32BE(16), px, file + ' width');
    assert.equal(buf.readUInt32BE(20), px, file + ' height');
  }
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const idx = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const ver = (idx.match(/\?v=([0-9a-z]+)/) || [])[1];
  assert.ok(ver && sw.includes("VERSION = '" + ver + "'"),
    'sw VERSION must match index cache-buster ' + ver);
  assert.match(sw, /startsWith\('\/api\/'\)/);
  assert.match(sw, /stale-while-revalidate|DATA_CACHE/);
  assert.match(idx, /rel="manifest"/);
  assert.match(idx, /apple-mobile-web-app-capable/);
  assert.match(idx, /apple-touch-icon/);
  assert.match(idx, /beforeinstallprompt/);
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /serviceWorker\.register\('\/sw\.js'\)/);
  assert.match(app, /pwaInstallCardHTML/);
  assert.match(app, /Add to Home Screen/);
  assert.match(app, /pwa-offline|You are offline/);
  const headers = fs.readFileSync(path.join(root, '_headers'), 'utf8');
  assert.match(headers, /\/sw\.js[\s\S]*must-revalidate/);
});

await ok('Gizmo features: HUD, decks, create sheet, live, coins/keys', async () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  for (const needle of [/se-hud/, /se-progress-dot/, /se-topic-select/, /Ask a friend/,
      /navigator\.share/, /Ask AI friend/, /keys: 8/, /d\.keys\+\+/,
      /Hearts refilled free/, /My decks/, /Official decks/, /hexRingHTML/,
      /View archived decks/, /fab-create/, /openCreateSheet/, /What shall we study/,
      /viewDeckYouTube/, /viewDeckRecord/, /SpeechRecognition/, /viewDeckManual/,
      /viewDeckCourse/, /viewLive/, /liveRoom/, /Spend coins/, /buy-key/, /buy-freeze/])
    assert.match(app, needle, String(needle));
  for (const needle of [/\.se-options\{display:grid/, /\.se-pills\{display:grid/,
      /\.deck-card/, /\.hex-ring/, /\.fab-create\{position:fixed/, /\.create-sheet/,
      /livePulse/])
    assert.match(css, needle, String(needle));
  assert.ok(!/Set Tasks/.test(app), 'Set Tasks must stay removed');
});

await ok('board overlays render and course loader does not swallow missing overlays', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /function overlayHTML/);
  assert.match(app, /overlayHTML\(course, overlay\)/);
  assert.match(app, /picker-overlay/);
  assert.match(app, /applyOverlayToCore/);
  assert.doesNotMatch(app, /overlayPath\)\.catch\(\(\) => null\)/);
  const learn = app.slice(app.indexOf('function viewLearn'), app.indexOf('function viewLearnUnit'));
  assert.match(learn, /overlayHTML\(course, overlay\)/);
});

await ok('youtube caption parsing + id extraction', async () => {
  const yt = await import(path.join(root, 'functions/api/youtube.js'));
  assert.equal(yt.videoIdFromUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(yt.videoIdFromUrl('https://youtu.be/dQw4w9WgXcQ?t=3'), 'dQw4w9WgXcQ');
  assert.equal(yt.videoIdFromUrl('https://example.com/nope'), null);
  assert.equal(
    yt.parseCaptionXml('<transcript><text start="0">Ionic &amp; covalent</text><text>bonding</text></transcript>'),
    'Ionic & covalent bonding');
  assert.equal(
    yt.parseCaptionJson3({ events: [{ segs: [{ utf8: 'Hello ' }, { utf8: 'world' }] }] }),
    'Hello world');
});

console.log('\n' + passed + ' study-engine tests passed');

process.exit(0);
