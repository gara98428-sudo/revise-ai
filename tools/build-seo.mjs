// Deterministic static HTML generator for ReviseAI programmatic SEO pages.
// Reads data/catalog.json, data/btec/*, data/overlays/btec/*, data/criteria/*
// and writes crawlable hub, course and unit pages plus sitemap.xml and 404.html.
//
// Run: node tools/build-seo.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://reviseaii.co.uk';
const CSS_V = '20261226c';

const readJSON = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
};
const writeFile = (rel, body) => {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, body);
};

function suiteKey(value) {
  const t = String(value || '').toLowerCase();
  if (t.includes('aaq')) return 'aaq';
  if (t.includes('qcf')) return 'qcf';
  return 'rqf';
}
function suiteLabel(value) {
  const key = suiteKey(value);
  if (key === 'aaq') return 'AAQ 2025';
  if (key === 'qcf') return 'QCF legacy';
  const raw = String(value || '').trim();
  return raw ? clip(raw, 42) : 'RQF';
}
function shortSuite(value) {
  const t = String(value || '');
  if (/aaq/i.test(t) && /rqf/i.test(t)) return 'RQF and AAQ';
  if (/aaq/i.test(t)) return 'AAQ 2025';
  if (/qcf/i.test(t)) return 'QCF legacy';
  const m = t.match(/20\d\d(?:\/\d\d)?\s*RQF/i);
  if (m) return m[0].replace(/\s+/g, ' ');
  const year = t.match(/20\d\d/);
  return year ? year[0] + ' RQF' : 'Pearson BTEC';
}
function parseUnitNumber(raw) {
  const s = String(raw ?? '').trim();
  const aaq = s.match(/^AAQ\s+(.+)$/i);
  if (aaq) return { raw: s, num: aaq[1].trim(), aaqPrefixed: true };
  return { raw: s, num: s, aaqPrefixed: false };
}
function numericId(raw) {
  return parseUnitNumber(raw).num.replace(/[^\dA-Za-z]+/g, '') || String(raw);
}
function isInternal(assessment) {
  return /internal/i.test(String(assessment || ''));
}
function assessmentLabel(assessment) {
  const t = String(assessment || '').trim();
  if (!t) return 'See specification';
  if (/internal/i.test(t) && /external/i.test(t)) return t;
  if (/internal/i.test(t)) return 'Internal';
  if (/external/i.test(t)) return 'External';
  return t;
}
function unitGlh(unit) {
  const keys = ['glh', 'GLH', 'guidedLearningHours', 'guided_learning_hours'];
  for (const k of keys) {
    if (unit && unit[k] != null && unit[k] !== '') return String(unit[k]);
  }
  return '';
}
function parseSizes(sizes) {
  return (sizes || []).map(item => {
    const text = typeof item === 'string' ? item : [
      item.size || item.name || '',
      item.glh != null ? item.glh + ' GLH' : '',
      item.qualification_number || item.qn || ''
    ].filter(Boolean).join(' · ');
    const glh = (text.match(/glh:\s*(\d+)/i) || text.match(/(\d+)\s*GLH/i) || [])[1] || '';
    const size = ((text.match(/size:\s*([^\n]+)/i) || [])[1]
      || (text.match(/^([^\n(]+?)(?:\s*\(|$)/) || [])[1]
      || text.split('\n')[0] || '').trim();
    const qn = ((text.match(/qualification_number:\s*([^\n]+)/i) || [])[1] || '').trim();
    const suite = ((text.match(/suite:\s*([^\n]+)/i) || [])[1] || '').trim();
    return { text, glh, size, qn, suite };
  }).filter(s => s.size || s.glh || s.text);
}
function criteriaList(unit) {
  const aims = unit.learningAims || unit.aims || [];
  const fromAims = aims.flatMap(a => (a.criteria || []).map(c => ({ ...c, aim: a })));
  const direct = (unit.criteria || []).map(c => ({ ...c, aim: null }));
  return fromAims.concat(direct).filter(c => c && (c.code || c.paraphrase || c.text));
}
function hasRealCriteria(unit) {
  const list = criteriaList(unit);
  if (!list.length) return false;
  return list.some(c => /pass|merit|distinction/i.test(String(c.grade || '')) || c.code);
}
function unitPathSlug(unit, collisions) {
  const parsed = parseUnitNumber(unit.number);
  const id = numericId(unit.number);
  const aaq = parsed.aaqPrefixed || suiteKey(unit.suite) === 'aaq';
  if (parsed.aaqPrefixed) return 'unit-aaq-' + id.toLowerCase();
  if (collisions.has(id) && aaq) return 'unit-' + id.toLowerCase() + '-aaq';
  return 'unit-' + id.toLowerCase();
}
function coachHref(slug, unitNumber) {
  const next = '/app/coursework/unit?subject=' + encodeURIComponent(slug)
    + (unitNumber != null ? '&unit=' + encodeURIComponent(unitNumber) : '');
  return '/auth?mode=signup&next=' + encodeURIComponent(next);
}
function courseCoachHref(slug) {
  const next = '/app/coursework?subject=' + encodeURIComponent(slug);
  return '/auth?mode=signup&next=' + encodeURIComponent(next);
}

function jsonLd(data) {
  return '<script type="application/ld+json">' + JSON.stringify(data) + '</script>';
}
function breadcrumbs(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: SITE + item.path
    }))
  };
}

function layout({ title, description, canonicalPath, ogType, jsonLdBlocks, body, robots }) {
  const canonical = SITE + canonicalPath;
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${robots ? `<meta name="robots" content="${esc(robots)}">\n` : ''}<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta name="theme-color" content="#1a9e4b">
<meta property="og:type" content="${esc(ogType || 'website')}">
<meta property="og:site_name" content="ReviseAI">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&family=Fredoka:wght@500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css?v=${CSS_V}">
<script>
  try {
    var saved = localStorage.getItem('reviseai-theme');
    document.documentElement.dataset.theme =
      (saved === 'dark' || saved === 'light') ? saved
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  } catch (e) { document.documentElement.dataset.theme = 'light'; }
</script>
${(jsonLdBlocks || []).map(jsonLd).join('\n')}
</head>
<body class="seo-body">
<a class="seo-skip" href="#main">Skip to content</a>
<div class="wrap">
  <header class="nav">
    <a class="logo" href="/"><img src="/favicon.svg" alt="">Revise<span class="ai">AI</span></a>
    <div class="nav-right">
      <a class="btn btn-ghostnav" href="/courses/">Courses</a>
      <a class="btn btn-ghostnav nav-login" href="/btec/">BTEC</a>
      <a class="btn btn-green" href="/auth?mode=signup">Sign up free</a>
    </div>
  </header>
  <main id="main">
${body}
  </main>
  <footer>
    <div class="seo-foot">
      <span><strong>ReviseAI</strong><br>Plan smarter. Revise faster. Achieve more.</span>
      <span><a href="/courses/">All courses</a> · <a href="/btec/">BTEC units</a> · <a href="/">Home</a><br>GCSE · A-Level · BTEC · Everything free for now</span>
      <span>© 2026 ReviseAI</span>
    </div>
  </footer>
</div>
</body>
</html>
`;
}

function crumbNav(items) {
  return `<nav class="seo-crumbs" aria-label="Breadcrumb">${items.map((item, i) =>
    i === items.length - 1
      ? `<span aria-current="page">${esc(item.name)}</span>`
      : `<a href="${esc(item.path)}">${esc(item.name)}</a>`
  ).join('<span aria-hidden="true">/</span>')}</nav>`;
}

function ctaBlock({ heading, text, href, label }) {
  return `<section class="card seo-cta">
    <h2>${esc(heading)}</h2>
    <p>${esc(text)}</p>
    <p class="seo-cta-actions">
      <a class="btn btn-grad btn-lg" href="${esc(href)}">${esc(label)}</a>
      <a class="btn btn-outline btn-lg" href="/auth?mode=signup">Create a free account</a>
    </p>
    <p class="small">The coach gives feedback against the criteria. It never writes or rewrites assessed work. Follow your college rules on AI help.</p>
  </section>`;
}

function faqBlock(items) {
  return `<section class="seo-faq">
    <h2>Questions students ask</h2>
    ${items.map(item => `<details class="rb-faq"><summary>${esc(item.q)}</summary><p>${esc(item.a)}</p></details>`).join('\n    ')}
  </section>`;
}

function loadBtecCourses() {
  const catalog = readJSON('data/catalog.json');
  return catalog.courses
    .filter(c => c.level === 'BTEC' && c.offered)
    .sort((a, b) => a.subject.localeCompare(b.subject, 'en-GB'));
}

function loadCourseBundle(course) {
  const core = readJSON(course.dataPath);
  const overlayDoc = course.overlayPath ? readJSON(course.overlayPath) : { overlay: {} };
  const overlay = overlayDoc.overlay || {};
  const criteria = course.criteriaPath ? readJSON(course.criteriaPath) : { units: [] };
  return { course, core, overlay, overlayDoc, criteria };
}

function criteriaCollisions(units) {
  const counts = new Map();
  for (const u of units) {
    const id = numericId(u.number);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id));
}

function titlesCompatible(a, b) {
  const left = String(a || '').toLowerCase().trim();
  const right = String(b || '').toLowerCase().trim();
  if (!left || !right) return false;
  return left === right || left.startsWith(right) || right.startsWith(left);
}
function bestTitle(critUnit, coreUnit) {
  const critTitle = String((critUnit && critUnit.title) || '').trim();
  const coreTitle = String((coreUnit && coreUnit.title) || '').trim();
  if (critTitle && coreTitle && titlesCompatible(critTitle, coreTitle)) {
    return coreTitle.length >= critTitle.length ? coreTitle : critTitle;
  }
  return critTitle || coreTitle;
}
function matchCoreUnit(coreUnits, critUnit) {
  const wantId = numericId(critUnit.number);
  const wantSuite = suiteKey(critUnit.suite);
  const wantTitle = String(critUnit.title || '');
  const sameNumber = (coreUnits || []).filter(u => numericId(u.number) === wantId);
  if (!sameNumber.length) return null;
  const suiteHits = sameNumber.filter((u, idx) => {
    const parsed = parseUnitNumber(u.number);
    if (parsed.aaqPrefixed) return wantSuite === 'aaq';
    const inferred = inferCoreSuite(coreUnits, u, coreUnits.indexOf(u));
    if (inferred) return inferred === wantSuite;
    return wantSuite !== 'aaq' || sameNumber.length === 1;
  });
  const pool = suiteHits.length ? suiteHits : sameNumber;
  const titled = pool.find(u => titlesCompatible(u.title, wantTitle));
  return titled || pool[0];
}

function inferCoreSuite(coreUnits, unit, index) {
  const parsed = parseUnitNumber(unit.number);
  if (parsed.aaqPrefixed) return 'aaq';
  const same = coreUnits.filter(u => numericId(u.number) === numericId(unit.number));
  if (same.length < 2) return null;
  const firstIndex = coreUnits.findIndex(u => u === same[0]);
  return index > firstIndex ? 'aaq' : 'rqf';
}

function sampleFlashcards(core, limit = 6) {
  const cards = Array.isArray(core.flashcards) ? core.flashcards : [];
  if (cards.length <= limit) return cards;
  const step = Math.max(1, Math.floor(cards.length / limit));
  const out = [];
  for (let i = 0; i < cards.length && out.length < limit; i += step) out.push(cards[i]);
  return out;
}

function sampleLesson(core) {
  const topic = (core.topics || [])[0];
  const sub = topic && (topic.subtopics || [])[0];
  if (!sub) return null;
  return {
    topic: topic.title,
    title: sub.title,
    notes: clip(sub.notes || '', 420),
    keyPoints: (sub.keyPoints || []).slice(0, 4)
  };
}

function rmGenerated() {
  for (const dir of ['courses', 'btec', 'gcse', 'a-level']) {
    const full = path.join(root, dir);
    if (fs.existsSync(full)) fs.rmSync(full, { recursive: true, force: true });
  }
}

function build() {
  rmGenerated();
  const bundles = loadBtecCourses().map(loadCourseBundle);
  const pages = [];
  const sitemap = ['/'];

  const addPage = (relPath, urlPath, html) => {
    writeFile(relPath, html);
    pages.push({ relPath, urlPath });
    if (!sitemap.includes(urlPath)) sitemap.push(urlPath);
  };

  // ----- hubs -----
  const coursesHubBody = `
    ${crumbNav([{ name: 'Home', path: '/' }, { name: 'Courses', path: '/courses/' }])}
    <section class="seo-hero">
      <p class="pill">GCSE · A-Level · BTEC</p>
      <h1>ReviseAI courses</h1>
      <p class="seo-lede">Spec-matched revision for UK students. Start with BTEC unit lists and Pass, Merit and Distinction criteria — GCSE and A-Level hubs plug in here next.</p>
    </section>
    <section class="seo-hub-grid">
      <a class="card seo-hub-card" href="/btec/">
        <p class="seo-kicker">Available now</p>
        <h2>BTEC Level 3</h2>
        <p>${bundles.length} Pearson BTEC courses with unit tables, internally assessed criteria pages, flashcards and a free coursework coach.</p>
        <span class="seo-go">Browse BTEC courses →</span>
      </a>
      <div class="card seo-hub-card seo-hub-soon">
        <p class="seo-kicker">Coming next</p>
        <h2>GCSE</h2>
        <p>Board-matched GCSE course pages will use this same hub layout: <code>/gcse/</code> with subject and topic URLs.</p>
      </div>
      <div class="card seo-hub-card seo-hub-soon">
        <p class="seo-kicker">Coming next</p>
        <h2>A-Level</h2>
        <p>A-Level hubs will follow at <code>/a-level/</code>, keeping GCSE, A-Level and BTEC crawl paths separate and predictable.</p>
      </div>
    </section>`;
  addPage('courses/index.html', '/courses/', layout({
    title: 'ReviseAI courses — GCSE, A-Level and BTEC revision',
    description: 'Browse ReviseAI courses. BTEC Level 3 unit lists and coursework criteria are live now, with GCSE and A-Level hubs structured to follow.',
    canonicalPath: '/courses/',
    jsonLdBlocks: [breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Courses', path: '/courses/' }])],
    body: coursesHubBody
  }));

  const btecCards = bundles.map(({ course, core, criteria }) => {
    const units = core.units || [];
    const internal = units.filter(u => isInternal(u.assessment)).length;
    const critPages = (criteria.units || []).filter(hasRealCriteria).length;
    return `<a class="card seo-course-card" href="/btec/${esc(course.slug)}/">
      <p class="seo-kicker">${esc(shortSuite(course.suite || core.suite))}</p>
      <h2>${esc(course.subject)}</h2>
      <p>${units.length} units · ${internal} internally assessed · ${critPages} criteria pages</p>
      <span class="seo-go">Open ${esc(course.subject)} →</span>
    </a>`;
  }).join('\n');

  addPage('btec/index.html', '/btec/', layout({
    title: 'BTEC Level 3 courses, units and coursework criteria | ReviseAI',
    description: `All ${bundles.length} ReviseAI BTEC courses with unit counts, internally assessed Pass Merit Distinction criteria, and a free coursework coach.`,
    canonicalPath: '/btec/',
    jsonLdBlocks: [breadcrumbs([
      { name: 'Home', path: '/' },
      { name: 'Courses', path: '/courses/' },
      { name: 'BTEC', path: '/btec/' }
    ])],
    body: `
    ${crumbNav([{ name: 'Home', path: '/' }, { name: 'Courses', path: '/courses/' }, { name: 'BTEC', path: '/btec/' }])}
    <section class="seo-hero">
      <p class="pill">Pearson BTEC Level 3</p>
      <h1>BTEC courses and unit criteria</h1>
      <p class="seo-lede">${bundles.length} BTEC subjects with official unit titles, internal and external assessment types, and full Pass, Merit and Distinction criteria for internally assessed units.</p>
      <p class="seo-cta-actions"><a class="btn btn-grad btn-lg" href="/auth?mode=signup">Start the free coursework coach</a></p>
    </section>
    <section class="seo-course-grid">${btecCards}</section>`
  }));

  let unitPageCount = 0;
  let skippedThin = 0;

  for (const bundle of bundles) {
    const { course, core, overlay, criteria } = bundle;
    const slug = course.slug;
    const subject = course.subject;
    const coreUnits = core.units || [];
    const critUnits = (criteria.units || []).filter(hasRealCriteria);
    skippedThin += (criteria.units || []).length - critUnits.length;
    const collisions = criteriaCollisions(critUnits);
    const unitPages = critUnits.map(u => {
      const dir = unitPathSlug(u, collisions);
      const coreUnit = matchCoreUnit(coreUnits, u);
      return {
        crit: u,
        coreUnit,
        dir,
        path: `/btec/${slug}/${dir}/`,
        title: bestTitle(u, coreUnit),
        numberLabel: parseUnitNumber(u.number).aaqPrefixed ? String(u.number) : String(u.number),
        suite: u.suite || course.suite || core.suite
      };
    }).sort((a, b) => a.path.localeCompare(b.path, 'en-GB'));

    const unitLinkForCore = (unit, index) => {
      const id = numericId(unit.number);
      const inferred = inferCoreSuite(coreUnits, unit, index);
      const title = String(unit.title || '').toLowerCase();
      const hit = unitPages.find(p => {
        const sameId = numericId(p.crit.number) === id;
        const sameTitle = String(p.title || '').toLowerCase() === title
          || String(p.crit.title || '').toLowerCase() === title;
        if (!sameId && !sameTitle) return false;
        if (inferred && suiteKey(p.suite) !== inferred && !(parseUnitNumber(unit.number).aaqPrefixed && suiteKey(p.suite) === 'aaq')) {
          return sameTitle;
        }
        return sameId || sameTitle;
      });
      return hit || null;
    };

    const sizes = parseSizes(overlay.sizes);
    const internalCount = coreUnits.filter(u => isInternal(u.assessment)).length;
    const externalCount = coreUnits.filter(u => /external/i.test(u.assessment || '')).length;
    const mixedSuites = new Set(coreUnits.map((u, i) => inferCoreSuite(coreUnits, u, i)).filter(Boolean)).size > 1
      || coreUnits.some(u => parseUnitNumber(u.number).aaqPrefixed);

    const unitRows = coreUnits.map((unit, index) => {
      const link = isInternal(unit.assessment) ? unitLinkForCore(unit, index) : null;
      const inferred = inferCoreSuite(coreUnits, unit, index);
      const suiteBit = mixedSuites
        ? `<span class="seo-suite">${esc(parseUnitNumber(unit.number).aaqPrefixed || inferred === 'aaq' ? 'AAQ 2025' : suiteLabel(course.suite))}</span>`
        : '';
      const glh = unitGlh(unit);
      const num = esc(unit.number);
      const title = esc(unit.title);
      const titleCell = link
        ? `<a href="${esc(link.path)}">${title}</a>`
        : title;
      return `<tr>
        <td>${num}${suiteBit}</td>
        <td>${titleCell}</td>
        <td>${esc(assessmentLabel(unit.assessment))}</td>
        <td>${glh ? esc(glh) : '—'}</td>
      </tr>`;
    }).join('\n');

    const cards = sampleFlashcards(core).map(card => `<article class="seo-flash">
      <h3>${esc(card.front)}</h3>
      <p>${esc(card.back)}</p>
      ${card.topic ? `<p class="small">${esc(card.topic)}</p>` : ''}
    </article>`).join('\n');

    const lesson = sampleLesson(core);
    const sizeBits = sizes.slice(0, 6).map(s => {
      const bits = [s.size, s.glh ? s.glh + ' GLH' : '', s.qn].filter(Boolean);
      return `<li>${esc(bits.join(' · ') || clip(s.text, 80))}</li>`;
    }).join('');

    const faqs = [
      {
        q: `How is BTEC ${subject} assessed?`,
        a: `${subject} uses ${internalCount} internally assessed unit${internalCount === 1 ? '' : 's'} and ${externalCount} external unit${externalCount === 1 ? '' : 's'}. Internal units are graded Pass, Merit or Distinction against published criteria. ${clip(overlay.assessment_overview || core.overview || '', 280)}`
      },
      {
        q: `Where can I see the Pass, Merit and Distinction criteria for ${subject}?`,
        a: `Open any internally assessed unit from the table on this page. Each criteria page lists the learning aims and the P/M/D requirements ReviseAI holds for that unit, plus examiner notes and common failures.`
      },
      {
        q: `Can ReviseAI check my ${subject} coursework draft?`,
        a: `Yes. The free BTEC coursework coach compares your draft with that unit’s criteria and tells you what is met, what is not yet, and the next fix. It never writes the assignment for you.`
      },
      {
        q: `Which specification suite does this ${subject} page follow?`,
        a: clip(course.suite || overlay.suite || core.suite || 'Pearson BTEC Level 3 Nationals.', 320)
      }
    ];

    const courseTitle = `BTEC ${subject} units and coursework criteria | ReviseAI`;
    const courseDesc = clip(`BTEC ${subject}: ${coreUnits.length} units, ${internalCount} internally assessed. Official titles, assessment type, Pass Merit Distinction criteria and a free coursework coach.`, 158);
    const coursePath = `/btec/${slug}/`;
    const crumbs = [
      { name: 'Home', path: '/' },
      { name: 'Courses', path: '/courses/' },
      { name: 'BTEC', path: '/btec/' },
      { name: subject, path: coursePath }
    ];

    addPage(`btec/${slug}/index.html`, coursePath, layout({
      title: courseTitle,
      description: courseDesc,
      canonicalPath: coursePath,
      jsonLdBlocks: [
        breadcrumbs(crumbs),
        {
          '@context': 'https://schema.org',
          '@type': 'Course',
          name: `BTEC Level 3 ${subject}`,
          description: courseDesc,
          url: SITE + coursePath,
          provider: { '@type': 'Organization', name: 'ReviseAI', url: SITE + '/' },
          educationalLevel: 'Level 3',
          inLanguage: 'en-GB',
          isAccessibleForFree: true,
          about: subject
        }
      ],
      body: `
    ${crumbNav(crumbs)}
    <section class="seo-hero">
      <p class="pill">Pearson BTEC · ${esc(clip(course.suite || core.suite || 'Level 3', 56))}</p>
      <h1>BTEC ${esc(subject)} units and criteria</h1>
      <p class="seo-lede">${esc(clip(core.overview || `Revise BTEC ${subject} with the official unit list, internally assessed criteria and a free coursework coach.`, 280))}</p>
      <p class="seo-cta-actions">
        <a class="btn btn-grad btn-lg" href="${esc(courseCoachHref(slug))}">Check a ${esc(subject)} draft free</a>
        <a class="btn btn-outline btn-lg" href="/btec/">All BTEC courses</a>
      </p>
    </section>
    <section class="card seo-meta">
      <h2>Qualification details</h2>
      <dl class="seo-dl">
        <div><dt>Subject</dt><dd>${esc(subject)}</dd></div>
        <div><dt>Awarding body</dt><dd>${esc(course.boardLabel || 'Pearson BTEC')}</dd></div>
        <div><dt>Suite</dt><dd>${esc(course.suite || overlay.suite || core.suite || 'See specification')}</dd></div>
        <div><dt>Units</dt><dd>${coreUnits.length} listed · ${internalCount} internal · ${externalCount} external</dd></div>
        ${course.specCode ? `<div><dt>Spec code</dt><dd>${esc(course.specCode)}</dd></div>` : ''}
        ${overlay.official_subject_page ? `<div><dt>Pearson page</dt><dd><a href="${esc(overlay.official_subject_page)}" rel="noopener noreferrer">${esc(overlay.official_subject_page.replace(/^https?:\/\//, ''))}</a></dd></div>` : ''}
      </dl>
      ${overlay.assessment_overview ? `<p>${esc(overlay.assessment_overview)}</p>` : ''}
      ${sizeBits ? `<h3>Qualification sizes</h3><ul class="seo-sizes">${sizeBits}</ul>` : ''}
    </section>
    <section class="card">
      <h2>Unit list</h2>
      <p class="small">Internal units with criteria data link through to the full Pass, Merit and Distinction page. GLH is shown when the unit record includes it; otherwise qualification GLH is listed above.</p>
      <div class="seo-table-wrap">
        <table class="seo-table">
          <thead><tr><th>Unit</th><th>Title</th><th>Assessment</th><th>GLH</th></tr></thead>
          <tbody>
            ${unitRows}
          </tbody>
        </table>
      </div>
    </section>
    ${unitPages.length ? `<section class="card">
      <h2>Internally assessed criteria pages</h2>
      <ul class="seo-unit-links">${unitPages.map(p => `<li><a href="${esc(p.path)}">Unit ${esc(p.numberLabel)}: ${esc(p.title)}</a> <span class="small">${esc(suiteLabel(p.suite))}</span></li>`).join('')}</ul>
    </section>` : ''}
    ${cards ? `<section>
      <h2>Sample flashcards</h2>
      <div class="seo-flash-grid">${cards}</div>
    </section>` : ''}
    ${lesson ? `<section class="card">
      <h2>Study preview</h2>
      <p class="seo-kicker">${esc(lesson.topic)}</p>
      <h3>${esc(lesson.title)}</h3>
      <p>${esc(lesson.notes)}</p>
      ${lesson.keyPoints.length ? `<ul>${lesson.keyPoints.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    </section>` : ''}
    ${faqBlock(faqs)}
    ${ctaBlock({
      heading: `Check your ${subject} coursework against the criteria`,
      text: `Open ReviseAI’s free BTEC coursework coach, pick ${subject}, and paste a draft. You get criterion-by-criterion feedback for the exact unit you are working on.`,
      href: courseCoachHref(slug),
      label: 'Open the free coursework coach'
    })}`
    }));

    for (const page of unitPages) {
      unitPageCount++;
      const crit = page.crit;
      const aims = crit.learningAims || [];
      const siblings = unitPages.filter(p => p.path !== page.path);
      const unitTitle = page.title;
      const numLabel = page.numberLabel;
      const pageTitle = `BTEC ${subject} Unit ${numLabel}: ${unitTitle} criteria | ReviseAI`;
      const pageDesc = clip(`Pass, Merit and Distinction criteria for BTEC ${subject} Unit ${numLabel} ${unitTitle}. Learning aims, examiner notes and a free draft check.`, 158);
      const unitCrumbs = [
        { name: 'Home', path: '/' },
        { name: 'Courses', path: '/courses/' },
        { name: 'BTEC', path: '/btec/' },
        { name: subject, path: coursePath },
        { name: `Unit ${numLabel}`, path: page.path }
      ];
      const aimHtml = aims.map(aim => {
        const rows = (aim.criteria || []).map(c => `<tr>
          <td><span class="badge grade-${esc(({ Pass: 'p', Merit: 'm', Distinction: 'd' }[c.grade] || String(c.grade || '').toLowerCase()))}">${esc(c.code || '')}</span></td>
          <td>${esc(c.grade || '')}</td>
          <td>${esc(c.paraphrase || c.text || '')}</td>
          <td>${esc(Array.isArray(c.evidenceTypes) ? c.evidenceTypes.join('; ') : (c.evidenceTypes || c.evidence || '—'))}</td>
        </tr>
        <tr class="seo-crit-notes"><td colspan="4">
          ${c.examinerNotes ? `<p><strong>Examiner notes.</strong> ${esc(c.examinerNotes)}</p>` : ''}
          ${(c.commonFailures || []).length ? `<p><strong>Common failures.</strong> ${esc([].concat(c.commonFailures).join(' '))}</p>` : ''}
        </td></tr>`).join('\n');
        return `<section class="card">
          <h2>Learning aim ${esc(aim.code || '')}: ${esc(aim.title || '')}</h2>
          <div class="seo-table-wrap">
            <table class="seo-table seo-crit-table">
              <thead><tr><th>Code</th><th>Grade</th><th>What the criterion asks for</th><th>Typical evidence</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </section>`;
      }).join('\n');

      const coreAims = page.coreUnit && Array.isArray(page.coreUnit.learningAims) ? page.coreUnit.learningAims : [];
      const officialAims = aims.length
        ? aims.map(a => `<li><strong>${esc(a.code || '')}</strong> ${esc(a.title || '')}</li>`).join('')
        : coreAims.map(a => `<li>${esc(typeof a === 'string' ? a : (a.title || ''))}</li>`).join('');

      addPage(`btec/${slug}/${page.dir}/index.html`, page.path, layout({
        title: pageTitle,
        description: pageDesc,
        canonicalPath: page.path,
        jsonLdBlocks: [breadcrumbs(unitCrumbs)],
        body: `
    ${crumbNav(unitCrumbs)}
    <section class="seo-hero">
      <p class="pill">${esc(suiteLabel(page.suite))} · Internally assessed</p>
      <h1>Unit ${esc(numLabel)}: ${esc(unitTitle)}</h1>
      <p class="seo-lede">Pass, Merit and Distinction criteria for BTEC ${esc(subject)}. Use this page to see what each learning aim requires, then check a draft in the free coursework coach.</p>
      <p class="seo-cta-actions">
        <a class="btn btn-grad btn-lg" href="${esc(coachHref(slug, crit.number))}">Check a draft for this unit</a>
        <a class="btn btn-outline btn-lg" href="${esc(coursePath)}">${esc(subject)} unit list</a>
      </p>
    </section>
    <section class="card">
      <h2>Learning aims</h2>
      <ul class="seo-aims">${officialAims}</ul>
      ${crit.assignmentEvidence ? `<h3>Assignment evidence</h3><p>${esc(crit.assignmentEvidence)}</p>` : ''}
    </section>
    ${aimHtml}
    <section class="card">
      <h2>Study guidance</h2>
      ${crit.distinctionStretch ? `<h3>What Distinction needs</h3><p>${esc(crit.distinctionStretch)}</p>` : ''}
      ${page.coreUnit && page.coreUnit.examTechnique ? `<h3>Unit guidance</h3><p>${esc(page.coreUnit.examTechnique).replace(/\n/g, '<br>')}</p>` : ''}
      <p class="small">Criteria wording on this page is a student-facing paraphrase of the published Pearson requirements, checked against the specification. Always confirm against the current Pearson unit specification and your assignment brief.</p>
    </section>
    <section class="card">
      <h2>Other ${esc(subject)} units</h2>
      <ul class="seo-unit-links">
        <li><a href="${esc(coursePath)}">Back to BTEC ${esc(subject)}</a></li>
        ${siblings.map(s => `<li><a href="${esc(s.path)}">Unit ${esc(s.numberLabel)}: ${esc(s.title)}</a></li>`).join('')}
      </ul>
    </section>
    ${ctaBlock({
      heading: `Check a draft against Unit ${numLabel}`,
      text: `Paste your ${subject} Unit ${numLabel} draft into ReviseAI’s free coursework coach. It marks against these exact Pass, Merit and Distinction criteria and never writes the work for you.`,
      href: coachHref(slug, crit.number),
      label: 'Check this unit in the free coach'
    })}`
      }));
    }
  }

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map(loc => `  <url>
    <loc>${SITE}${loc === '/' ? '/' : loc}</loc>
  </url>`).join('\n')}
</urlset>
`;
  writeFile('sitemap.xml', sitemapXml);

  writeFile('404.html', layout({
    title: 'Page not found | ReviseAI',
    description: 'That ReviseAI page does not exist. Browse BTEC courses and unit criteria, or return home.',
    canonicalPath: '/404.html',
    robots: 'noindex, follow',
    jsonLdBlocks: [],
    body: `
    <section class="seo-hero seo-404">
      <p class="pill">404</p>
      <h1>Page not found</h1>
      <p class="seo-lede">That address is not a ReviseAI page. Try the course hubs, or go back home.</p>
      <p class="seo-cta-actions">
        <a class="btn btn-grad btn-lg" href="/">Back home</a>
        <a class="btn btn-outline btn-lg" href="/btec/">BTEC courses</a>
        <a class="btn btn-outline btn-lg" href="/courses/">All courses</a>
      </p>
    </section>`
  }));

  const summary = {
    hubs: 2,
    btecCourses: bundles.length,
    unitPages: unitPageCount,
    skippedThin,
    sitemapUrls: sitemap.length,
    htmlPages: pages.length + 1
  };
  writeFile('data/seo-manifest.json', JSON.stringify({ generated: pages.map(p => p.urlPath), summary }, null, 2) + '\n');
  console.log('Generated', summary.htmlPages, 'HTML files');
  console.log('Hubs:', summary.hubs, 'BTEC courses:', summary.btecCourses, 'unit pages:', summary.unitPages);
  console.log('Skipped thin criteria units:', summary.skippedThin);
  console.log('Sitemap URLs:', summary.sitemapUrls);
}

build();
