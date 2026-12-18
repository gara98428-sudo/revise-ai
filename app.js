'use strict';
/* ReviseAI recreation v1 — plain SPA, localStorage demo data.
   Real auth/data (Supabase) and the AI tutor key plug in later; see README. */

const $ = (s, el) => (el || document).querySelector(s);
const app = $('#app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- theme ---------------- */
function theme() { return document.documentElement.dataset.theme || 'dark'; }
function toggleTheme() {
  const next = theme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('reviseai_theme', next); } catch (e) {}
  document.querySelectorAll('[data-theme-btn]').forEach(b => { b.textContent = next === 'dark' ? '☀️' : '🌙'; });
}
const themeBtn = () =>
  `<button class="icon-btn" data-theme-btn aria-label="Toggle theme" title="Toggle theme">${theme() === 'dark' ? '☀️' : '🌙'}</button>`;

/* ---------------- toasts ---------------- */
function toast(msg, kind) {
  const t = document.createElement('div');
  t.className = 'toast' + (kind ? ' ' + kind : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 4200);
}

/* ---------------- logo + mascot (recreated SVG) ---------------- */
function logoSVG(size) {
  const id = 'lg' + Math.random().toString(36).slice(2, 8);
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#38BDF8"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient></defs>
    <path d="M32 16c-4-3.4-9.5-5-16-5v34c6.5 0 12 1.6 16 5 4-3.4 9.5-5 16-5V11c-6.5 0-12 1.6-16 5z" fill="url(#${id})"/>
    <path d="M32 16v34" stroke="rgba(10,15,26,.55)" stroke-width="3" stroke-linecap="round"/>
    <path d="M47 4l1.7 4.8L53.5 10.5l-4.8 1.7L47 17l-1.7-4.8L40.5 10.5l4.8-1.7z" fill="#FACC15"/>
  </svg>`;
}
const logo = () => `<a class="logo" href="/" data-link>${logoSVG(38)}<span>Revise<span class="ai">AI</span></span></a>`;

function mascotSVG() {
  return `<svg viewBox="0 0 460 380" role="img" aria-label="ReviseAI green brain mascot wearing glasses, with books and stars">
  <defs>
    <radialGradient id="glow" cx="50%" cy="55%" r="55%">
      <stop offset="0" stop-color="#2DD4BF" stop-opacity=".45"/><stop offset="1" stop-color="#2DD4BF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="brain" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4ADE80"/><stop offset="1" stop-color="#16A34A"/>
    </linearGradient>
  </defs>
  <ellipse cx="230" cy="205" rx="215" ry="165" fill="url(#glow)"/>
  <!-- floating books -->
  <g transform="rotate(-14 62 120)"><rect x="34" y="92" width="56" height="70" rx="8" fill="#38BDF8"/><rect x="42" y="102" width="40" height="8" rx="4" fill="#E0F2FE"/><rect x="42" y="118" width="40" height="8" rx="4" fill="#E0F2FE" opacity=".7"/></g>
  <g transform="rotate(13 398 110)"><rect x="370" y="80" width="56" height="70" rx="8" fill="#8B5CF6"/><rect x="378" y="90" width="40" height="8" rx="4" fill="#EDE9FE"/><rect x="378" y="106" width="40" height="8" rx="4" fill="#EDE9FE" opacity=".7"/></g>
  <g transform="rotate(-8 84 286)"><rect x="58" y="262" width="52" height="62" rx="8" fill="#F59E0B"/><rect x="66" y="272" width="36" height="8" rx="4" fill="#FEF3C7"/></g>
  <!-- stars / sparkles -->
  <path d="M120 52l4 12 12 4-12 4-4 12-4-12-12-4 12-4z" fill="#FACC15"/>
  <path d="M348 44l3.4 10 10 3.4-10 3.4-3.4 10-3.4-10-10-3.4 10-3.4z" fill="#FACC15"/>
  <path d="M392 238l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="#FDE68A"/>
  <circle cx="96" cy="196" r="5" fill="#7DD3FC"/><circle cx="366" cy="196" r="5" fill="#C4B5FD"/>
  <!-- feet -->
  <ellipse cx="182" cy="344" rx="34" ry="13" fill="#14532D"/><ellipse cx="282" cy="344" rx="34" ry="13" fill="#14532D"/>
  <!-- brain body -->
  <path d="M230 62c-14-16-44-18-60-2-24-6-48 12-48 36-20 8-28 34-16 52-14 18-8 46 12 58 2 26 28 44 54 38 12 18 44 20 58 4 14 16 46 14 58-4 26 6 52-12 54-38 20-12 26-40 12-58 12-18 4-44-16-52 0-24-24-42-48-36-16-16-46-14-60 2z" fill="url(#brain)"/>
  <path d="M230 66v238" stroke="#15803D" stroke-width="5" stroke-linecap="round" opacity=".55"/>
  <path d="M158 108c14-10 32-8 42 4M262 112c10-12 28-14 42-4M146 196c12 10 30 10 42 0M274 196c12 10 30 10 42 0" stroke="#15803D" stroke-width="5" fill="none" stroke-linecap="round" opacity=".5"/>
  <!-- arms -->
  <path d="M122 238c-26 6-40 24-38 44" stroke="#16A34A" stroke-width="20" fill="none" stroke-linecap="round"/>
  <path d="M340 232c24-8 34-28 30-50" stroke="#16A34A" stroke-width="20" fill="none" stroke-linecap="round"/>
  <!-- belly: orange brain -->
  <ellipse cx="230" cy="272" rx="52" ry="42" fill="#BBF7D0"/>
  <path d="M230 244c-7-8-22-8-29 1-11-2-21 7-19 17-8 6-7 18 3 23 2 11 15 17 26 12 6 7 20 7 26 0 11 5 24-1 26-12 10-5 11-17 3-23 2-10-8-19-19-17-7-9-22-9-29-1z" fill="#FB923C"/>
  <path d="M230 246v48" stroke="#EA580C" stroke-width="3.5" stroke-linecap="round" opacity=".7"/>
  <!-- lightning bolt badge -->
  <path d="M316 262l-26 40h17l-9 30 30-42h-18l12-28z" fill="#FACC15" stroke="#EAB308" stroke-width="3" stroke-linejoin="round"/>
  <!-- cheeks -->
  <ellipse cx="158" cy="196" rx="17" ry="11" fill="#FDA4AF" opacity=".85"/>
  <ellipse cx="304" cy="196" rx="17" ry="11" fill="#FDA4AF" opacity=".85"/>
  <!-- eyes -->
  <circle cx="192" cy="168" r="10" fill="#0F172A"/><circle cx="270" cy="168" r="10" fill="#0F172A"/>
  <circle cx="195" cy="164" r="3.4" fill="#fff"/><circle cx="273" cy="164" r="3.4" fill="#fff"/>
  <!-- glasses -->
  <g fill="none" stroke="#0F172A" stroke-width="7">
    <rect x="158" y="140" width="68" height="56" rx="20"/>
    <rect x="236" y="140" width="68" height="56" rx="20"/>
    <path d="M226 158h10M158 152l-26-12M304 152l26-12"/>
  </g>
  <!-- smile -->
  <path d="M206 212c14 14 34 14 48 0" stroke="#0F172A" stroke-width="7" fill="none" stroke-linecap="round"/>
</svg>`;
}

/* ---------------- storage / demo accounts ---------------- */
const store = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
/* Demo only: a non-cryptographic hash so passwords are not kept in plain text.
   Production replaces this whole layer with Supabase Auth (see README). */
function demoHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return 'h' + h.toString(36);
}
const users = () => store.get('reviseai_users', {});
const session = () => store.get('reviseai_session', null);
const currentUser = () => { const s = session(); return s ? (users()[s.email] || null) : null; };

function seedData(name) {
  return {
    xp: 120, streak: 1, lastActive: new Date().toISOString().slice(0, 10),
    activity: [20, 0, 35, 50, 15, 60, 40],
    weakTopics: [
      { topic: 'Quadratic equations', subject: 'Maths', score: 42 },
      { topic: 'Cell biology', subject: 'Science', score: 55 },
      { topic: 'Essay structure', subject: 'English', score: 61 }
    ],
    exams: [], quizScores: [], lessonsDone: [], friends: [],
    decks: [{
      id: 'seed1', title: 'Biology — Cells (starter deck)',
      cards: [
        { q: 'What does the mitochondria do?', a: 'Releases energy from glucose during respiration.', known: null },
        { q: 'What is the function of ribosomes?', a: 'They make proteins (protein synthesis).', known: null },
        { q: 'What controls what enters and leaves the cell?', a: 'The cell membrane.', known: null },
        { q: 'Where is DNA stored in a cell?', a: 'In the nucleus.', known: null }
      ]
    }]
  };
}
function data() {
  const u = currentUser(); if (!u) return seedData();
  return store.get('reviseai_data_' + u.email, null) || seedData(u.name);
}
function saveData(d) {
  const u = currentUser(); if (!u) return;
  store.set('reviseai_data_' + u.email, d);
}
function addXP(d, n) { d.xp += n; d.activity[6] += n; }

/* ---------------- router ---------------- */
function go(path) { history.pushState({}, '', path); render(); window.scrollTo(0, 0); }
document.addEventListener('click', e => {
  const a = e.target.closest('[data-link]');
  if (a) { e.preventDefault(); go(a.getAttribute('href')); }
  const tb = e.target.closest('[data-theme-btn]');
  if (tb) toggleTheme();
});
window.addEventListener('popstate', render);

function render() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return viewLanding();
  if (path === '/auth') return viewAuth();
  if (path === '/app' || path.startsWith('/app/')) {
    if (!currentUser()) return go('/auth?mode=login');
    return viewApp(path);
  }
  app.innerHTML = `<div class="wrap" style="padding:90px 24px;text-align:center">
    <h1 style="font-size:52px">Page not found</h1>
    <p>That page doesn't exist (yet).</p>
    <p class="mt"><a class="btn btn-grad" href="/" data-link>Back home</a></p></div>`;
}

/* ---------------- landing ---------------- */
function viewLanding() {
  const loggedIn = !!currentUser();
  const features = [
    ['tile-green', '🎯', 'Exam Ready', 'A plan built around your exam date.'],
    ['tile-sky', '🃏', 'AI Flashcards', 'Turn notes into decks instantly.'],
    ['tile-violet', '📚', 'Learn', 'Spec-matched lessons for every subject.'],
    ['tile-amber', '🤖', 'AI Tutor', 'Ask, get marked, improve.']
  ];
  const free = [
    'Unlimited flashcards & decks', 'Unlimited AI quizzes', 'Full AI tutor',
    'Advanced study planner', 'YouTube → flashcards', 'Import from Anki, Quizlet, CSV, Excel',
    'Friends & leaderboards', 'Full GCSE, A-Level, AS Level & BTEC content',
    'Personalised weak-topic recommendations', 'Progress tracking with charts'
  ];
  app.innerHTML = `
  <div class="wrap">
    <header class="nav">${logo()}<div class="spacer"></div>${themeBtn()}
      <a class="btn btn-green btn-sm" href="${loggedIn ? '/app' : '/auth?mode=signup'}" data-link>${loggedIn ? 'Open dashboard' : 'Sign up free'}</a>
    </header>
    <section class="hero">
      <span class="pill">Built for GCSE, A-Level, AS Level &amp; BTEC</span>
      <h1>Plan smarter.<br><span class="green">Revise faster.</span><br>Achieve more.</h1>
      <p class="sub">ReviseAI is the all-in-one revision platform for GCSE, A-Level, AS Level and BTEC.
      Personalised plans, AI flashcards, mock quizzes, an AI tutor, and friendly competition.</p>
      <div class="hero-ctas">
        <a class="btn btn-grad" href="${loggedIn ? '/app' : '/auth?mode=signup'}" data-link>Start free</a>
        <a class="btn btn-ghost" href="${loggedIn ? '/app' : '#how'}">${loggedIn ? 'Open dashboard' : 'See how it works'}</a>
      </div>
      <div class="ticks"><span>Personalised plans</span><span>Friend leaderboards</span><span>AI tutor &amp; marking</span></div>
      <div class="mascot-zone">${mascotSVG()}</div>
    </section>
    <section class="block" id="how">
      <h2>Everything you need, in one place</h2>
      <p class="lede">Four core tools. No setup. Start in seconds.</p>
      <div class="grid4">
        ${features.map(f => `<article class="card feature"><div class="tile ${f[0]}">${f[1]}</div><h3>${f[2]}</h3><p>${f[3]}</p></article>`).join('')}
      </div>
    </section>
    <section class="block">
      <h2>Free for every student. Forever.</h2>
      <p class="lede">No plans, no paywalls, no upgrades. Every tool is unlocked from day one.</p>
      <ul class="free-list">${free.map(f => `<li><span class="check">✓</span>${esc(f)}</li>`).join('')}</ul>
      <p class="center"><a class="btn btn-grad" href="${loggedIn ? '/app' : '/auth?mode=signup'}" data-link>Start revising — it's free</a></p>
    </section>
    <section class="block closing center">
      <h2>Plan smarter. Revise faster. Achieve more.</h2>
      <p>Join the students who plan, practise, and pass with ReviseAI.</p>
      <a class="btn btn-grad" href="${loggedIn ? '/app' : '/auth?mode=signup'}" data-link>Get started — it's free</a>
    </section>
    <footer>© 2026 ReviseAI. Built for GCSE, A-Level, AS Level &amp; BTEC students.</footer>
  </div>`;
}

/* ---------------- auth ---------------- */
function viewAuth() {
  if (currentUser()) return go('/app');
  const params = new URLSearchParams(location.search);
  let mode = params.get('mode') === 'login' ? 'login' : 'signup';
  let email = '';
  function draw() {
    const signup = mode === 'signup';
    app.innerHTML = `
    <div class="auth-shell">
      <div class="auth-top"><a class="back" href="/" data-link>← Back</a><div class="spacer" style="flex:1"></div>${themeBtn()}</div>
      <main class="auth-main"><div class="card auth-card">
        <p class="center">${logoSVG(54)}</p>
        <h1>${signup ? 'Create your account' : 'Welcome back'}</h1>
        <p class="sub">${signup ? 'Start revising free in seconds.' : 'Log in to keep your streak going.'}</p>
        <form id="auth-form" novalidate>
          ${signup ? `<label for="f-name">Name</label><input id="f-name" name="name" type="text" autocomplete="name" required placeholder="Your name">` : ''}
          <label for="f-email">Email</label>
          <input id="f-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com" value="${esc(email)}">
          <label for="f-pass">Password</label>
          <input id="f-pass" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6" placeholder="••••••••">
          ${signup ? '' : '<button type="button" class="forgot" id="forgot">Forgot password?</button>'}
          <button class="btn btn-grad btn-block ${signup ? 'mt' : ''}" type="submit">${signup ? 'Create account' : 'Log in'}</button>
        </form>
        <p class="switch">${signup ? 'Already have an account?' : 'New to ReviseAI?'}
          <button type="button" id="switch">${signup ? 'Log in' : 'Sign up free'}</button></p>
        <p class="demo-note">Demo build: accounts are stored only in this browser until Supabase auth is connected.</p>
      </div></main>
    </div>`;
    $('#switch').onclick = () => {
      email = $('#f-email').value;
      mode = signup ? 'login' : 'signup';
      history.replaceState({}, '', '/auth?mode=' + mode);
      draw();
    };
    const forgot = $('#forgot');
    if (forgot) forgot.onclick = () => {
      const em = $('#f-email').value.trim().toLowerCase();
      if (!em) return toast('Enter your email first, then tap Forgot password.', 'error');
      if (!users()[em]) return toast('No account found for that email. Check it or sign up free.', 'error');
      toast('Demo build: password reset emails need Supabase connected. Your account is saved in this browser.', 'success');
    };
    $('#auth-form').onsubmit = e => {
      e.preventDefault();
      const form = e.target;
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const em = $('#f-email').value.trim().toLowerCase();
      const pass = $('#f-pass').value;
      const all = users();
      if (signup) {
        const name = $('#f-name').value.trim();
        if (all[em]) { toast('An account with that email already exists. Log in instead.', 'error'); return; }
        all[em] = { name, email: em, passHash: demoHash(em + ':' + pass), created: Date.now() };
        store.set('reviseai_users', all);
        store.set('reviseai_data_' + em, seedData(name));
        store.set('reviseai_session', { email: em });
        toast('Welcome to ReviseAI, ' + name.split(' ')[0] + '! 🎉', 'success');
        go('/app');
      } else {
        const u = all[em];
        if (!u) { toast('No account found for that email. Sign up free to get started.', 'error'); return; }
        if (u.passHash !== demoHash(em + ':' + pass)) { toast('Incorrect password. Try again or use Forgot password.', 'error'); return; }
        store.set('reviseai_session', { email: em });
        toast('Welcome back, ' + u.name.split(' ')[0] + '! 🔥', 'success');
        go('/app');
      }
    };
  }
  draw();
}

/* ---------------- logged-in app ---------------- */
const NAV = [
  ['/app', '🏠', 'Dashboard'], ['/app/planner', '🎯', 'Exam Ready'],
  ['/app/flashcards', '🃏', 'Flashcards'], ['/app/learn', '📚', 'Learn'],
  ['/app/tutor', '🤖', 'AI Tutor'], ['/app/quizzes', '❓', 'Quizzes'],
  ['/app/friends', '🏆', 'Friends']
];
function viewApp(path) {
  const u = currentUser();
  const d = data();
  const links = NAV.map(n =>
    `<a href="${n[0]}" data-link class="${path === n[0] ? 'active' : ''}"><span>${n[1]}</span>${n[2]}</a>`).join('');
  app.innerHTML = `
  <div class="app-shell">
    <aside class="side">${logo()}<nav>${links}</nav>
      <div class="who"><strong style="color:var(--heading)">${esc(u.name)}</strong><br>${esc(u.email)}
        <p><button class="btn btn-ghost btn-sm" id="logout">Log out</button> ${themeBtn()}</p></div>
    </aside>
    <main class="main" id="main"></main>
    <nav class="bottom-nav">${NAV.map(n =>
      `<a href="${n[0]}" data-link class="${path === n[0] ? 'active' : ''}"><span style="font-size:19px">${n[1]}</span>${n[2].replace('Exam Ready', 'Planner').replace('AI Tutor', 'Tutor')}</a>`).join('')}
    </nav>
  </div>`;
  const lo = $('#logout');
  if (lo) lo.onclick = logout;
  const main = $('#main');
  if (path === '/app') return viewDashboard(main, u, d);
  if (path === '/app/planner') return viewPlanner(main, d);
  if (path === '/app/flashcards') return viewFlashcards(main, d);
  if (path === '/app/learn') return viewLearn(main, d);
  if (path === '/app/tutor') return viewTutor(main, d);
  if (path === '/app/quizzes') return viewQuizzes(main, d);
  if (path === '/app/friends') return viewFriends(main, u, d);
  main.innerHTML = '<h1>Not found</h1><p><a href="/app" data-link>Back to dashboard</a></p>';
}
function logout() {
  try { localStorage.removeItem('reviseai_session'); } catch (e) {}
  toast('Logged out. See you soon!', 'success');
  go('/');
}
function head(title, lede) { return `<h1>${title}</h1><p class="lede">${lede}</p>`; }

function viewDashboard(main, u, d) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Today'];
  const max = Math.max.apply(null, d.activity.concat([10]));
  const bars = d.activity.map((v, i) => {
    const h = Math.round((v / max) * 110) + 4;
    return `<g><rect x="${18 + i * 52}" y="${130 - h}" width="34" height="${h}" rx="8" fill="${i === 6 ? '#22C55E' : '#38BDF8'}"/>
      <text x="${35 + i * 52}" y="150" text-anchor="middle" font-size="12" fill="currentColor">${days[i]}</text>
      <text x="${35 + i * 52}" y="${122 - h}" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${v}</text></g>`;
  }).join('');
  const nextExam = d.exams.slice().sort((a, b) => a.date < b.date ? -1 : 1)[0];
  const daysLeft = nextExam ? Math.max(0, Math.ceil((new Date(nextExam.date) - Date.now()) / 864e5)) : null;
  main.innerHTML = `
    ${head('Hey, ' + esc(u.name.split(' ')[0]) + ' 👋', 'Here is your revision at a glance. Keep the streak alive.')}
    <div class="stats">
      <div class="card stat"><div class="num">🔥 ${d.streak}</div><div class="lbl">Day streak</div></div>
      <div class="card stat"><div class="num">⭐ ${d.xp}</div><div class="lbl">Total XP</div></div>
      <div class="card stat"><div class="num">🃏 ${d.decks.reduce((n, x) => n + x.cards.length, 0)}</div><div class="lbl">Flashcards</div></div>
      <div class="card stat"><div class="num">${nextExam ? '📅 ' + daysLeft : '📅 —'}</div><div class="lbl">${nextExam ? 'Days to ' + esc(nextExam.subject) : 'No exam set'}</div></div>
    </div>
    <div class="grid2">
      <div class="card"><h2>Progress this week (XP)</h2>
        <svg viewBox="0 0 390 160" width="100%" role="img" aria-label="XP earned each day this week">${bars}</svg>
        <p class="small">Earn XP from flashcards, lessons and quizzes.</p></div>
      <div class="card"><h2>Weak topics to fix</h2>
        ${d.weakTopics.map(w => `<div class="row"><span><strong style="color:var(--heading)">${esc(w.topic)}</strong><br>
          <span class="small">${esc(w.subject)}</span></span>
          <span class="badge ${w.score < 50 ? 'red' : 'amber'}">${w.score}%</span></div>
          <div class="bar"><i style="width:${w.score}%"></i></div>`).join('')}
        <p class="btn-row"><a class="btn btn-green btn-sm" href="/app/quizzes" data-link>Practise now</a>
        <a class="btn btn-ghost btn-sm" href="/app/learn" data-link>Open lessons</a></p></div>
      <div class="card"><h2>Your decks</h2>
        ${d.decks.length ? d.decks.map(x => `<div class="row"><span>${esc(x.title)}</span><span class="badge">${x.cards.length} cards</span></div>`).join('')
          : '<p>No decks yet.</p>'}
        <p class="btn-row"><a class="btn btn-green btn-sm" href="/app/flashcards" data-link>Study flashcards</a></p></div>
      <div class="card"><h2>Exam plan</h2>
        ${d.exams.length ? d.exams.map(x => `<div class="row"><span><strong style="color:var(--heading)">${esc(x.subject)}</strong>
          <br><span class="small">${esc(x.level)} · ${esc(x.date)}</span></span><span class="badge">${x.plan.length} sessions</span></div>`).join('')
          : '<p>No exams yet. Add one and we will build your plan around the date.</p>'}
        <p class="btn-row"><a class="btn btn-green btn-sm" href="/app/planner" data-link>Open Exam Ready</a></p></div>
    </div>
    <p class="mt"><button class="btn btn-ghost btn-sm" id="logout2">Log out</button> ${themeBtn()}</p>`;
  $('#logout2').onclick = logout;
}

/* ---------------- Exam Ready planner ---------------- */
const TOPICS = {
  Maths: ['Number & ratio', 'Algebra', 'Geometry & measures', 'Probability & statistics', 'Past paper practice'],
  English: ['Reading comprehension', 'Essay structure', 'Language analysis', 'Poetry & texts', 'Timed writing'],
  Science: ['Cell biology', 'Atomic structure', 'Forces & energy', 'Chemical reactions', 'Required practicals'],
  Business: ['Marketing', 'Finance', 'Operations', 'Human resources', 'Case study practice'],
  Psychology: ['Memory', 'Research methods', 'Health psychology', 'Social influence', 'Essay practice'],
  History: ['Key events timeline', 'Source analysis', 'Causation essays', 'Interpretations', 'Past paper practice']
};
function viewPlanner(main, d) {
  const today = new Date().toISOString().slice(0, 10);
  main.innerHTML = `
    ${head('🎯 Exam Ready', 'Tell us the exam date. We build the plan backwards from it.')}
    <div class="card"><h2>Add an exam</h2>
      <form id="exam-form">
        <label for="e-subject">Subject</label>
        <select id="e-subject" required>${Object.keys(TOPICS).map(s => `<option>${s}</option>`).join('')}</select>
        <label for="e-level">Level</label>
        <select id="e-level" required><option>GCSE</option><option>A-Level</option><option>AS Level</option><option>BTEC</option></select>
        <label for="e-date">Exam date</label>
        <input id="e-date" type="date" required min="${today}">
        <label for="e-per">Sessions per week</label>
        <select id="e-per"><option>2</option><option selected>3</option><option>4</option><option>5</option></select>
        <p class="mt"><button class="btn btn-grad" type="submit">Build my plan</button></p>
      </form></div>
    <div id="exam-list" class="mt"></div>`;
  function drawList() {
    $('#exam-list').innerHTML = d.exams.length ? d.exams.map((x, xi) => {
      const left = Math.max(0, Math.ceil((new Date(x.date) - Date.now()) / 864e5));
      return `<div class="card mt"><h2>${esc(x.subject)} <span class="badge">${esc(x.level)}</span>
        <span class="badge amber">${left} days left</span></h2>
        <p class="small">Exam date: ${esc(x.date)} · ${x.perWeek} sessions/week</p>
        ${x.plan.map((s, si) => `<div class="row"><span><input type="checkbox" data-done="${xi}:${si}" ${s.done ? 'checked' : ''}
          style="width:auto;margin-right:9px"><strong style="color:var(--heading)">${esc(s.topic)}</strong>
          <br><span class="small">${esc(s.when)} · ${s.mins} mins</span></span>
          ${s.done ? '<span class="badge">Done +20 XP</span>' : ''}</div>`).join('')}
        <p class="btn-row"><button class="btn btn-ghost btn-sm" data-del="${xi}">Delete exam</button></p></div>`;
    }).join('') : '<div class="card empty">No exams yet — add your first one above.</div>';
    main.querySelectorAll('[data-done]').forEach(cb => cb.onchange = () => {
      const [xi, si] = cb.dataset.done.split(':').map(Number);
      const s = d.exams[xi].plan[si];
      if (cb.checked && !s.done) { s.done = true; addXP(d, 20); toast('+20 XP — session done! 🎉', 'success'); }
      if (!cb.checked) s.done = false;
      saveData(d); drawList();
    });
    main.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      d.exams.splice(Number(b.dataset.del), 1); saveData(d); drawList(); toast('Exam deleted.');
    });
  }
  drawList();
  $('#exam-form').onsubmit = e => {
    e.preventDefault();
    const subject = $('#e-subject').value, level = $('#e-level').value;
    const date = $('#e-date').value, perWeek = Number($('#e-per').value);
    const days = Math.ceil((new Date(date) - Date.now()) / 864e5);
    if (days < 1) return toast('Pick a future exam date.', 'error');
    const total = Math.max(3, Math.min(30, Math.round((days / 7) * perWeek)));
    const topics = TOPICS[subject];
    const plan = [];
    for (let i = 0; i < total; i++) {
      const when = new Date(Date.now() + (days * (i + 1) / (total + 1)) * 864e5);
      plan.push({
        topic: topics[i % topics.length] + (i >= topics.length ? ' (round ' + (Math.floor(i / topics.length) + 1) + ')' : ''),
        when: when.toISOString().slice(0, 10), mins: i === total - 1 ? 60 : 35, done: false
      });
    }
    d.exams.push({ subject, level, date, perWeek, plan });
    saveData(d); drawList();
    toast('Plan built: ' + total + ' sessions before your ' + subject + ' exam. 🎯', 'success');
  };
}

/* ---------------- flashcards ---------------- */
function cardsFromNotes(notes) {
  const cards = [];
  notes.split(/\n+/).map(s => s.trim()).filter(Boolean).forEach(line => {
    const m = line.split(/\s*(?::|—|–|-)\s+/);
    if (m.length >= 2 && m[0].length > 1 && m[0].length < 90) {
      cards.push({ q: 'What is ' + m[0].replace(/\?$/, '') + '?', a: m.slice(1).join(' — '), known: null });
    } else {
      line.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 25).forEach(sent => {
        const words = sent.replace(/[.!?]$/, '').split(/\s+/);
        if (words.length > 5) {
          const cut = Math.max(3, Math.floor(words.length / 2));
          cards.push({ q: 'Complete: "' + words.slice(0, cut).join(' ') + ' …"', a: sent, known: null });
        }
      });
    }
  });
  return cards.slice(0, 60);
}
function viewFlashcards(main, d) {
  let study = null; // {deck, idx, flipped}
  main.innerHTML = `
    ${head('🃏 AI Flashcards', 'Paste notes, get a deck. Flip, mark know / don\'t know, repeat the weak ones.')}
    <div id="fc-zone"></div>
    <div class="grid2 mt">
      <div class="card"><h2>Create from notes</h2>
        <form id="deck-form">
          <label for="d-title">Deck title</label>
          <input id="d-title" required placeholder="e.g. Biology — Photosynthesis">
          <label for="d-notes">Your notes</label>
          <textarea id="d-notes" required placeholder="One fact per line works best, e.g.&#10;Mitochondria: releases energy in respiration&#10;Chlorophyll: green pigment that absorbs light"></textarea>
          <p class="mt"><button class="btn btn-grad" type="submit">Generate deck</button></p>
          <p class="small">Demo generation runs locally. The AI version plugs in with the tutor API key.</p>
        </form></div>
      <div class="card"><h2>Import a deck</h2>
        <p>CSV format: one card per line, <strong style="color:var(--heading)">question,answer</strong>.
        Anki / Quizlet exports saved as CSV work too.</p>
        <label for="csv-title">Deck title</label>
        <input id="csv-title" placeholder="Imported deck">
        <label for="csv-file">CSV file</label>
        <input id="csv-file" type="file" accept=".csv,text/csv,text/plain">
        <p class="mt"><button class="btn btn-green" id="csv-btn" type="button">Import CSV</button></p>
        <p class="small">YouTube → flashcards and Excel import arrive with the AI backend.</p></div>
    </div>
    <div class="card mt"><h2>Your decks</h2><div id="deck-list"></div></div>`;

  function drawDecks() {
    $('#deck-list').innerHTML = d.decks.length ? d.decks.map((x, i) => {
      const known = x.cards.filter(c => c.known === true).length;
      return `<div class="row"><span><strong style="color:var(--heading)">${esc(x.title)}</strong><br>
        <span class="small">${x.cards.length} cards · ${known} known</span></span>
        <span><button class="btn btn-green btn-sm" data-study="${i}">Study</button>
        <button class="btn btn-ghost btn-sm" data-del-deck="${i}">Delete</button></span></div>`;
    }).join('') : '<p>No decks yet — create one from your notes.</p>';
    main.querySelectorAll('[data-study]').forEach(b => b.onclick = () => {
      study = { deck: d.decks[Number(b.dataset.study)], idx: 0, flipped: false };
      drawStudy(); $('#fc-zone').scrollIntoView({ behavior: 'smooth' });
    });
    main.querySelectorAll('[data-del-deck]').forEach(b => b.onclick = () => {
      d.decks.splice(Number(b.dataset.delDeck), 1); saveData(d); drawDecks(); toast('Deck deleted.');
    });
  }
  function drawStudy() {
    const zone = $('#fc-zone');
    if (!study) { zone.innerHTML = ''; return; }
    const cards = study.deck.cards;
    if (study.idx >= cards.length) {
      const known = cards.filter(c => c.known === true).length;
      zone.innerHTML = `<div class="card center"><h2>Deck finished 🎉</h2>
        <p>You knew ${known} of ${cards.length}. Weak cards stay marked for next time.</p>
        <p class="btn-row" style="justify-content:center">
          <button class="btn btn-green" id="again">Study again</button>
          <button class="btn btn-ghost" id="close-study">Close</button></p></div>`;
      $('#again').onclick = () => { study.idx = 0; study.flipped = false; drawStudy(); };
      $('#close-study').onclick = () => { study = null; drawStudy(); drawDecks(); };
      return;
    }
    const c = cards[study.idx];
    zone.innerHTML = `
      <p class="small"><strong style="color:var(--heading)">${esc(study.deck.title)}</strong> · card ${study.idx + 1} of ${cards.length}</p>
      <div class="bar" style="margin-bottom:14px"><i style="width:${(study.idx / cards.length) * 100}%"></i></div>
      <div class="card flash" id="flash-card" role="button" tabindex="0" aria-label="Flashcard, tap to flip">
        <div class="q">${esc(study.flipped ? c.a : c.q)}</div>
        <div class="hint">${study.flipped ? 'Answer' : 'Tap card to flip'}</div>
      </div>
      <div class="btn-row" style="justify-content:center">
        <button class="btn btn-ghost" id="dont-know">✗ Don't know</button>
        <button class="btn btn-green" id="know">✓ Know it (+5 XP)</button>
      </div>`;
    const flip = () => { study.flipped = !study.flipped; drawStudy(); };
    $('#flash-card').onclick = flip;
    $('#flash-card').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } };
    $('#know').onclick = () => {
      if (c.known !== true) addXP(d, 5);
      c.known = true; study.idx++; study.flipped = false; saveData(d); drawStudy(); drawDecks();
    };
    $('#dont-know').onclick = () => {
      c.known = false; study.idx++; study.flipped = false; saveData(d); drawStudy(); drawDecks();
    };
  }
  drawDecks();
  $('#deck-form').onsubmit = e => {
    e.preventDefault();
    const cards = cardsFromNotes($('#d-notes').value);
    if (!cards.length) return toast('Add a few lines of notes first — one fact per line works best.', 'error');
    d.decks.unshift({ id: 'd' + Date.now(), title: $('#d-title').value.trim(), cards });
    saveData(d); drawDecks();
    toast('Deck created with ' + cards.length + ' cards. 🃏', 'success');
    e.target.reset();
  };
  $('#csv-btn').onclick = () => {
    const file = $('#csv-file').files[0];
    if (!file) return toast('Choose a CSV file first.', 'error');
    file.text().then(text => {
      const cards = text.split(/\r?\n/).map(line => {
        const i = line.indexOf(',');
        if (i < 1) return null;
        const q = line.slice(0, i).replace(/^"|"$/g, '').trim();
        const a = line.slice(i + 1).replace(/^"|"$/g, '').trim();
        return q && a ? { q, a, known: null } : null;
      }).filter(Boolean);
      if (!cards.length) return toast('No question,answer rows found in that file.', 'error');
      d.decks.unshift({ id: 'd' + Date.now(), title: $('#csv-title').value.trim() || file.name.replace(/\.csv$/i, ''), cards });
      saveData(d); drawDecks();
      toast('Imported ' + cards.length + ' cards. 🎉', 'success');
    }).catch(() => toast('Could not read that file.', 'error'));
  };
}

/* ---------------- Learn ---------------- */
const LESSONS = [
  ['GCSE', 'Maths', 'Quadratic equations', 'Factorise first: find two numbers that multiply to c and add to b. If it will not factorise, use the quadratic formula x = (−b ± √(b²−4ac)) / 2a. Always check by substituting back in.'],
  ['GCSE', 'Maths', 'Ratio & proportion', 'Share in a ratio by adding the parts, dividing the total by the parts, then multiplying. For proportion, find the value of one unit first.'],
  ['GCSE', 'Science', 'Cell biology', 'Mitochondria release energy in respiration. Ribosomes make proteins. The cell membrane controls entry and exit. Plant cells also have a cell wall, chloroplasts and a permanent vacuole.'],
  ['GCSE', 'Science', 'Atomic structure', 'Protons and neutrons sit in the nucleus; electrons orbit in shells (2, 8, 8). Atomic number = protons. Mass number = protons + neutrons. Isotopes have the same protons, different neutrons.'],
  ['GCSE', 'English', 'Essay structure', 'Point, Evidence, Explain, Link. Open with a clear thesis, use short quotations, analyse single words, and link every paragraph back to the question.'],
  ['A-Level', 'Maths', 'Differentiation basics', 'For y = xⁿ, dy/dx = nxⁿ⁻¹. The derivative is the gradient function: set it to zero to find stationary points, then use the second derivative to classify them.'],
  ['A-Level', 'Psychology', 'Memory models', 'The multi-store model splits memory into sensory register, short-term (7±2 items, ~18–30s) and long-term store. Rehearsal moves information into long-term memory.'],
  ['A-Level', 'Business', 'Marketing mix', 'Product, Price, Place, Promotion. Strong answers link each decision to the target market and to competitors, then judge which element matters most.'],
  ['BTEC', 'Business', 'Finance: break-even', 'Break-even output = fixed costs ÷ (selling price − variable cost per unit). Above break-even the business makes profit; below it, a loss. Show the formula, substitute, then conclude.'],
  ['BTEC', 'Science', 'Health psychology', 'Health belief models explain behaviour through perceived susceptibility, severity, benefits and barriers. Link each factor to a real example in your coursework.'],
  ['AS Level', 'Psychology', 'Research methods', 'Name the method, the design (independent groups / repeated measures / matched pairs), one strength, one limitation, and how you would improve reliability or validity.'],
  ['AS Level', 'Maths', 'Trigonometry', 'SOH CAH TOA for right-angled triangles. Sine rule for a side/angle pair, cosine rule when you know two sides and the included angle.']
];
function viewLearn(main, d) {
  let level = 'All';
  main.innerHTML = `
    ${head('📚 Learn', 'Spec-matched lessons for GCSE, A-Level, AS Level and BTEC. Finish a lesson for +15 XP.')}
    <div class="chips">${['All', 'GCSE', 'A-Level', 'AS Level', 'BTEC'].map(l =>
      `<button class="chip ${l === 'All' ? 'active' : ''}" data-level="${l}">${l}</button>`).join('')}</div>
    <div id="lesson-zone"></div>`;
  function draw() {
    const list = LESSONS.filter(l => level === 'All' || l[0] === level);
    $('#lesson-zone').innerHTML = '<div class="grid2">' + list.map(l => {
      const key = l[0] + ':' + l[2];
      const done = d.lessonsDone.includes(key);
      return `<article class="card"><span class="badge">${l[0]}</span> <span class="badge amber">${esc(l[1])}</span>
        <h3 style="margin:12px 0 8px">${esc(l[2])}</h3><p>${esc(l[3])}</p>
        <p class="btn-row"><button class="btn ${done ? 'btn-ghost' : 'btn-green'} btn-sm" data-lesson="${esc(key)}" ${done ? 'disabled' : ''}>
        ${done ? '✓ Completed' : 'Mark complete (+15 XP)'}</button></p></article>`;
    }).join('') + '</div>';
    main.querySelectorAll('[data-lesson]').forEach(b => b.onclick = () => {
      d.lessonsDone.push(b.dataset.lesson); addXP(d, 15); saveData(d); draw();
      toast('+15 XP — lesson complete! 📚', 'success');
    });
  }
  main.querySelectorAll('[data-level]').forEach(c => c.onclick = () => {
    level = c.dataset.level;
    main.querySelectorAll('[data-level]').forEach(x => x.classList.toggle('active', x === c));
    draw();
  });
  draw();
}

/* ---------------- AI tutor (demo brain + API stub) ---------------- */
function demoTutorReply(q) {
  const s = q.toLowerCase();
  if (/(quadratic|factoris|algebra|equation)/.test(s))
    return 'For quadratics: try factorising first — two numbers that multiply to c and add to b. No luck? Use x = (−b ± √(b²−4ac)) / 2a. Paste your exact question and I will walk it through step by step.';
  if (/(cell|mitochondria|biology|photosynthesis)/.test(s))
    return 'Key cell facts: mitochondria release energy in respiration, ribosomes make proteins, the membrane controls entry/exit, and chloroplasts (plants only) do photosynthesis. Want a 5-question quiz on this?';
  if (/(essay|english|paragraph|structure)/.test(s))
    return 'Use PEEL: Point, Evidence, Explain, Link. Short quotes, analyse single words, and link back to the question every paragraph. Paste a paragraph below in marking mode and I will give feedback.';
  if (/(exam|plan|revise|revision|timetable)/.test(s))
    return 'Best plan: little and often. Add your exam in Exam Ready and I will spread sessions backwards from the date, weakest topics first. Short daily sessions beat one huge cram.';
  if (/(break.?even|finance|business)/.test(s))
    return 'Break-even = fixed costs ÷ (selling price − variable cost per unit). Show formula, substitute the numbers, then write a one-line conclusion. That structure picks up the method marks.';
  if (/(memory|psychology)/.test(s))
    return 'Multi-store model: sensory register → short-term memory (7±2 items, about 18–30 seconds) → long-term memory, via rehearsal. Link each store to capacity, duration and coding for full marks.';
  if (/^(hi|hello|hey)\b/.test(s))
    return 'Hey! Ask me about a topic, or paste an answer and I will mark it. Try: "Explain quadratic equations" or "How do I structure an essay?"';
  return 'Good question. In the full version the AI tutor answers this properly — this demo build has a small local brain. Try asking about quadratics, cells, essays, break-even, memory, or your revision plan.';
}
function markingFeedback(text) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const paras = text.trim().split(/\n\s*\n/).filter(Boolean).length;
  const hasEvidence = /["“”']/.test(text) || /\bfor example\b/i.test(text);
  const hasLink = /\b(therefore|this shows|overall|in conclusion|because)\b/i.test(text);
  const score = Math.min(10, 3 + (words > 80 ? 2 : words > 40 ? 1 : 0) + (paras > 1 ? 2 : 0) + (hasEvidence ? 2 : 0) + (hasLink ? 1 : 0));
  return `Demo marking: ${score}/10 · ${words} words · ${paras} paragraph(s).\n` +
    (hasEvidence ? '✓ You used evidence/examples. ' : '✗ Add a short quotation or example as evidence. ') +
    (hasLink ? '✓ You linked points with connectives. ' : '✗ Link back with "this shows…" or "therefore…". ') +
    (words < 60 ? 'Develop each point further — aim for 100+ words.' : 'Good length. Now tighten your opening point.') +
    '\nFull AI marking switches on with the tutor API key.';
}
function viewTutor(main, d) {
  main.innerHTML = `
    ${head('🤖 AI Tutor', 'Ask, get marked, improve. Demo brain for now — the real AI plugs into /api/tutor.')}
    <div class="card">
      <div class="chat" id="chat">
        <div class="msg bot"><strong>ReviseAI Tutor:</strong> Hey! Ask me a question, or switch to marking and paste an answer.</div>
      </div>
      <div class="chips mt">
        <button class="chip active" id="mode-ask">Ask a question</button>
        <button class="chip" id="mode-mark">Get marked</button>
      </div>
      <form id="tutor-form">
        <label for="t-input" id="t-label">Your question</label>
        <textarea id="t-input" required placeholder="e.g. Explain quadratic equations simply"></textarea>
        <p class="mt"><button class="btn btn-grad" type="submit">Send</button></p>
      </form>
    </div>`;
  let mode = 'ask';
  const setMode = m => {
    mode = m;
    $('#mode-ask').classList.toggle('active', m === 'ask');
    $('#mode-mark').classList.toggle('active', m === 'mark');
    $('#t-label').textContent = m === 'ask' ? 'Your question' : 'Paste your answer to be marked';
    $('#t-input').placeholder = m === 'ask' ? 'e.g. Explain quadratic equations simply' : 'Paste your paragraph or essay answer here…';
  };
  $('#mode-ask').onclick = () => setMode('ask');
  $('#mode-mark').onclick = () => setMode('mark');
  function bubble(text, me) {
    const div = document.createElement('div');
    div.className = 'msg ' + (me ? 'me' : 'bot');
    div.textContent = text;
    $('#chat').appendChild(div);
    $('#chat').scrollTop = $('#chat').scrollHeight;
    return div;
  }
  $('#tutor-form').onsubmit = async e => {
    e.preventDefault();
    const text = $('#t-input').value.trim();
    if (!text) return;
    bubble(text, true);
    $('#t-input').value = '';
    const thinking = bubble('Thinking…', false);
    let reply = null;
    try {
      const r = await fetch('/api/tutor', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode, message: text })
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.reply) reply = j.reply;
    } catch (err) { /* local demo / API not configured: fall through */ }
    if (!reply) reply = mode === 'mark' ? markingFeedback(text) : demoTutorReply(text);
    thinking.textContent = reply;
    addXP(d, 2); saveData(d);
  };
}

/* ---------------- quizzes ---------------- */
const QUIZ = [
  ['Maths', 'What are the solutions to x² − 5x + 6 = 0?', ['x = 2 and x = 3', 'x = 1 and x = 6', 'x = −2 and x = −3', 'x = 5 and x = 6'], 0],
  ['Science', 'Which organelle releases energy in respiration?', ['Ribosome', 'Mitochondria', 'Nucleus', 'Vacuole'], 1],
  ['English', 'In PEEL, what does the second E stand for?', ['Example', 'Explain', 'Ending', 'Evidence'], 1],
  ['Maths', 'Share £60 in the ratio 2 : 3. How much is the larger share?', ['£24', '£30', '£36', '£40'], 2],
  ['Science', 'Atomic number tells you the number of…', ['Neutrons', 'Electrons in the outer shell', 'Protons', 'Shells'], 2],
  ['Business', 'Fixed costs are £1,000. Price £10, variable cost £6. Break-even output?', ['100 units', '250 units', '400 units', '1,000 units'], 1],
  ['Psychology', 'Short-term memory capacity is usually given as…', ['3±1 items', '7±2 items', '12±2 items', 'Unlimited'], 1],
  ['Maths', 'Differentiate y = x³', ['3x', 'x²', '3x²', '3x³'], 2]
];
function viewQuizzes(main, d) {
  let state = null;
  main.innerHTML = `
    ${head('❓ Quizzes', 'Mock quizzes with instant marking. Every correct answer is +10 XP.')}
    <div id="quiz-zone"></div>
    <div class="card mt"><h2>Past scores</h2><div id="score-list"></div></div>`;
  function drawScores() {
    $('#score-list').innerHTML = d.quizScores.length
      ? d.quizScores.slice().reverse().map(s =>
        `<div class="row"><span>${esc(s.date)}</span><span class="badge ${s.pct >= 70 ? '' : 'amber'}">${s.score}/${s.total} · ${s.pct}%</span></div>`).join('')
      : '<p>No quizzes yet — your scores will show here.</p>';
  }
  function draw() {
    const zone = $('#quiz-zone');
    if (!state) {
      zone.innerHTML = `<div class="card center"><h2>Mixed mock quiz</h2>
        <p>${QUIZ.length} questions across Maths, Science, English, Business and Psychology.</p>
        <p class="mt"><button class="btn btn-grad" id="start-quiz">Start quiz</button></p></div>`;
      $('#start-quiz').onclick = () => { state = { idx: 0, score: 0, picked: null }; draw(); };
      return;
    }
    if (state.idx >= QUIZ.length) {
      const pct = Math.round((state.score / QUIZ.length) * 100);
      zone.innerHTML = `<div class="card center"><h2>${pct >= 70 ? 'Strong work! 🎉' : 'Good effort — keep going 💪'}</h2>
        <p style="font-size:20px">You scored <strong style="color:var(--heading)">${state.score}/${QUIZ.length} (${pct}%)</strong>
        and earned ${state.score * 10} XP.</p>
        <p class="btn-row" style="justify-content:center">
          <button class="btn btn-green" id="retry">Try again</button>
          <a class="btn btn-ghost" href="/app/learn" data-link>Review lessons</a></p></div>`;
      $('#retry').onclick = () => { state = null; draw(); };
      return;
    }
    const [subject, q, options, answer] = QUIZ[state.idx];
    zone.innerHTML = `<div class="card">
      <p class="small">Question ${state.idx + 1} of ${QUIZ.length} · <span class="badge">${subject}</span> · Score ${state.score}</p>
      <div class="bar"><i style="width:${(state.idx / QUIZ.length) * 100}%"></i></div>
      <h2 style="margin-top:18px">${esc(q)}</h2>
      ${options.map((o, i) => {
        let cls = '';
        if (state.picked !== null) cls = i === answer ? 'right' : (i === state.picked ? 'wrong' : '');
        return `<button class="option ${cls}" data-opt="${i}" ${state.picked !== null ? 'disabled' : ''}>${esc(o)}</button>`;
      }).join('')}
      ${state.picked !== null ? `<p class="mt"><strong style="color:var(--heading)">${state.picked === answer ? '✓ Correct! +10 XP' : '✗ Not quite — the answer is highlighted.'}</strong></p>
        <p class="btn-row"><button class="btn btn-grad" id="next-q">${state.idx === QUIZ.length - 1 ? 'See result' : 'Next question'}</button></p>` : ''}
    </div>`;
    zone.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => {
      state.picked = Number(b.dataset.opt);
      if (state.picked === answer) { state.score++; addXP(d, 10); saveData(d); }
      draw();
    });
    const next = $('#next-q');
    if (next) next.onclick = () => {
      state.idx++; state.picked = null;
      if (state.idx >= QUIZ.length) {
        d.quizScores.push({ date: new Date().toISOString().slice(0, 10), score: state.score, total: QUIZ.length, pct: Math.round((state.score / QUIZ.length) * 100) });
        saveData(d); drawScores();
      }
      draw();
    };
  }
  draw(); drawScores();
}

/* ---------------- friends / leaderboard ---------------- */
function viewFriends(main, u, d) {
  const demo = [
    ['Maya K.', 1840], ['Jayden O.', 1625], ['Priya S.', 1490], ['Leo M.', 1210],
    ['Sofia R.', 980], ['Noah T.', 760], ['Ava L.', 540]
  ];
  function draw() {
    const rows = demo.concat(d.friends.map(f => [f, 300 + (f.length * 37) % 500]), [[u.name + ' (you)', d.xp]])
      .sort((a, b) => b[1] - a[1]);
    $('#board').innerHTML = `<table><thead><tr><th>#</th><th>Student</th><th>XP</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="${r[0].includes('(you)') ? 'me' : ''}">
        <td>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</td><td>${esc(r[0])}</td><td>${r[1]}</td></tr>`).join('')}
      </tbody></table>`;
  }
  main.innerHTML = `
    ${head('🏆 Friends & leaderboard', 'Friendly competition: climb the board with XP from flashcards, lessons and quizzes.')}
    <div class="grid2">
      <div class="card"><h2>This week</h2><div id="board"></div>
        <p class="small mt">Demo students for now — real friends arrive with Supabase accounts.</p></div>
      <div class="card"><h2>Add a friend</h2>
        <form id="friend-form">
          <label for="friend-name">Friend's name or code</label>
          <input id="friend-name" required placeholder="e.g. Maya K.">
          <p class="mt"><button class="btn btn-green" type="submit">Add friend</button></p>
        </form>
        <h3 class="mt">Your friends</h3>
        <div id="friend-list">${d.friends.length ? d.friends.map(f => `<div class="row"><span>${esc(f)}</span><span class="badge">Friend</span></div>`).join('') : '<p>No friends added yet.</p>'}</div>
      </div>
    </div>`;
  draw();
  $('#friend-form').onsubmit = e => {
    e.preventDefault();
    const name = $('#friend-name').value.trim();
    if (!name) return;
    d.friends.push(name); saveData(d);
    toast(name + ' added to your leaderboard. 🏆', 'success');
    viewFriends(main, u, d);
  };
}

render();
