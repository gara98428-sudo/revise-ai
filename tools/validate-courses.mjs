// Validate every ReviseAI course file, overlay, criteria map and backend wiring.
// Run: node tools/validate-courses.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const readJSON = rel => {
  const full = path.join(root, rel);
  assert.ok(fs.existsSync(full), 'missing file: ' + rel);
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    throw new Error(rel + ' is not valid JSON: ' + err.message);
  }
};

const catalog = readJSON('data/catalog.json');
assert.ok(Array.isArray(catalog.courses), 'catalog.courses must be an array');

const offered = catalog.courses.filter(c => c.offered);
const hidden = catalog.courses.filter(c => !c.offered);
assert.equal(offered.length, 203, 'expected 203 offered courses, got ' + offered.length);
assert.equal(hidden.length, 31, 'expected 31 not-offered board/subject rows, got ' + hidden.length);

const keys = new Set();
const overlayHashes = new Map();
let checked = 0;

for (const course of catalog.courses) {
  const id = [course.level, course.board, course.slug].join('|');
  assert.ok(!keys.has(id), 'duplicate catalog row ' + id);
  keys.add(id);
  assert.ok(course.dataPath, id + ' missing dataPath');
  const core = readJSON(course.dataPath);
  assert.equal(core.slug, course.slug, id + ' core slug mismatch');
  assert.ok(Array.isArray(core.topics) && core.topics.length, id + ' has no topics');
  assert.ok(Array.isArray(core.flashcards) && core.flashcards.length, id + ' has no flashcards');
  assert.ok(Array.isArray(core.questions) && core.questions.length, id + ' has no questions');
  assert.ok(Array.isArray(core.glossary) && core.glossary.length, id + ' has no glossary');
  const subtopics = core.topics.reduce((n, t) => n + ((t.subtopics || []).length), 0);
  assert.ok(subtopics > 0, id + ' has no subtopics');
  const actual = {
    flashcards: core.flashcards.length,
    questions: core.questions.length,
    glossary: core.glossary.length,
    subtopics
  };
  assert.deepEqual(course.counts, actual, id + ' catalog counts do not match ' + course.dataPath);

  if (!course.offered) {
    assert.equal(course.overlayPath, null, id + ' not-offered row should not point at an overlay');
    continue;
  }

  assert.ok(course.overlayPath, id + ' offered course missing overlayPath');
  const overlay = readJSON(course.overlayPath);
  assert.equal(overlay.slug, course.slug, id + ' overlay slug mismatch');
  assert.equal(overlay.board, course.board, id + ' overlay board mismatch');
  assert.ok(overlay.overlay && typeof overlay.overlay === 'object', id + ' overlay payload missing');
  const innerKeys = Object.keys(overlay.overlay).filter(k => overlay.overlay[k] != null && overlay.overlay[k] !== '');
  assert.ok(innerKeys.length >= 2, id + ' overlay is an empty stub');
  const raw = fs.readFileSync(path.join(root, course.overlayPath), 'utf8');
  const hashKey = course.level + '|' + course.slug + '|' + raw;
  const prev = overlayHashes.get(hashKey);
  assert.ok(!prev, id + ' overlay is identical to ' + prev);
  overlayHashes.set(hashKey, id);

  if (course.specCode && overlay.specCode) {
    const a = String(course.specCode);
    const b = String(overlay.specCode);
    assert.ok(a === b || a.includes(b) || b.includes(a.split(/[/,]/)[0].trim()),
      id + ' catalog specCode ' + a + ' disagrees with overlay ' + b);
  }

  if (course.level === 'BTEC') {
    assert.ok(course.criteriaPath, id + ' BTEC course missing criteriaPath');
    const criteria = readJSON(course.criteriaPath);
    const units = criteria.units || [];
    assert.ok(units.length, id + ' criteria file has no units');
    for (const unit of units) {
      const aims = unit.learningAims || unit.aims || [];
      const flat = aims.flatMap(a => a.criteria || []);
      const direct = unit.criteria || [];
      assert.ok(flat.length || direct.length,
        id + ' unit ' + unit.number + ' (' + (unit.suite || '') + ') has no criteria');
    }
  }
  checked++;
}

assert.equal(checked, 203);

const eduqasSoc = offered.find(c => c.level === 'GCSE' && c.board === 'wjec-eduqas' && c.slug === 'sociology');
assert.ok(eduqasSoc, 'GCSE WJEC Eduqas Sociology must be offered');
assert.equal(eduqasSoc.overlayPath, 'data/overlays/gcse/wjec-eduqas/sociology.json');
assert.equal(eduqasSoc.specCode, 'C200QS');
const eduqasOverlay = readJSON(eduqasSoc.overlayPath);
assert.ok(eduqasOverlay.overlay.papers && eduqasOverlay.overlay.papers.length,
  'Eduqas GCSE Sociology overlay must include papers');

const psych = offered.find(c => c.level === 'BTEC' && c.slug === 'applied-psychology');
assert.deepEqual(psych.counts, { flashcards: 178, questions: 95, glossary: 87, subtopics: 71 });

const sport = readJSON('data/btec/sport.json');
const sportU27 = (sport.units || []).find(u => Number(u.number) === 27);
assert.equal(sportU27 && sportU27.title, 'Principles and Practices for Outdoor and Adventurous Activities');
assert.ok(sport.topics.some(t => t.title.includes('Outdoor and Adventurous Activities')),
  'Sport Learn topics must include official Unit 27');
assert.ok(!JSON.stringify(sport).includes("The Athlete's Lifestyle"),
  'Sport data must not keep the incorrect Unit 27 title');
const sportU24 = (sport.units || []).find(u => Number(u.number) === 24);
assert.equal(sportU24 && sportU24.title, 'Sports Performance Analysis');
assert.ok(!(sport.units || []).some(u => Number(u.number) === 28),
  'Sport must not list Sports Performance Analysis as Unit 28');
const sportCriteria = readJSON('data/criteria/sport.json');
const sportCrit24 = (sportCriteria.units || []).find(u => Number(u.number) === 24);
assert.equal(sportCrit24 && sportCrit24.title, 'Sports Performance Analysis');

const agriculture = readJSON('data/btec/agriculture.json');
const agU28 = (agriculture.units || []).find(u => Number(u.number) === 28);
assert.equal(agU28 && agU28.title, 'Applied Agricultural Farming Practice');
assert.equal(agU28 && agU28.assessment, 'internal');

const creative = readJSON('data/btec/creative-media-production.json');
const creativeU4 = (creative.units || []).find(u => Number(u.number) === 4);
assert.equal(creativeU4 && creativeU4.title, 'Pre Production Portfolio');

const enterprise = readJSON('data/btec/enterprise-and-entrepreneurship.json');
const enterpriseU10 = (enterprise.units || []).find(u => Number(u.number) === 10);
assert.equal(enterpriseU10 && enterpriseU10.title, 'Recruitment and Selection Process');

const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
assert.match(app, /function overlayHTML/);
assert.match(app, /picker-overlay/);
assert.match(app, /overlayHTML\(course, ov\)/);
assert.doesNotMatch(app, /fetchJSON\(course\.overlayPath\)\.catch\(\(\) => null\)/);

const backendSrc = fs.readFileSync(path.join(root, 'backend.js'), 'utf8');
assert.match(backendSrc, /\/rest\/v1\//);
assert.match(backendSrc, /user_state\?on_conflict=user_id/);
assert.match(backendSrc, /profiles\?on_conflict=id/);
assert.match(backendSrc, /Authorization: 'Bearer '/);

const schema = fs.readFileSync(path.join(root, 'supabase/schema.sql'), 'utf8');
assert.match(schema, /create table if not exists public\.profiles/);
assert.match(schema, /create table if not exists public\.user_state/);
assert.match(schema, /create or replace view public\.leaderboard/);

const { onRequestGet } = await import('../functions/api/config.js');
const cfg = onRequestGet({ env: {
  SUPABASE_URL: 'https://abcd1234.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_example_key_123456',
  AI_API_KEY: 'secret'
} });
const cfgBody = await cfg.json();
assert.equal(cfgBody.supabaseUrl, 'https://abcd1234.supabase.co');
assert.equal(cfgBody.aiConfigured, true);
assert.ok(!JSON.stringify(cfgBody).includes('secret'));

const tutor = await import('../functions/api/tutor.js');
assert.equal(tutor.validateBody({ mode: 'ask', message: 'Explain osmosis' }).mode, 'ask');
const noKey = await tutor.onRequestPost({
  request: new Request('https://x/api/tutor', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'ask', message: 'hi' })
  }),
  env: {}
});
assert.equal(noKey.status, 501);

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};
globalThis.location = { origin: 'https://reviseaii.co.uk' };
const Backend = require('../backend.js');
Backend._test.setConfig({
  supabaseUrl: 'https://abcd1234.supabase.co',
  supabaseAnonKey: 'anon-key',
  aiConfigured: true
});
const headers = Backend._test.authHeaders();
assert.equal(headers.apikey, 'anon-key');
assert.equal(headers.Authorization, 'Bearer anon-key');
Backend._test.setSession({ access_token: 'user-jwt', user: { id: 'u1', email: 'a@school.com' } });
assert.equal(Backend._test.authHeaders().Authorization, 'Bearer user-jwt');

console.log('validated', offered.length, 'offered courses,', hidden.length, 'not-offered rows');
console.log('Eduqas GCSE Sociology overlay present with papers');
console.log('backend config/auth/tutor wiring checks passed');
