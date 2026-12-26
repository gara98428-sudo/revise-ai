// Validate generated SEO HTML, sitemap, unique metadata, JSON-LD and internal links.
// Run: node tools/validate-seo.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://reviseaii.co.uk';

const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));

function walkHtml(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walkHtml(full, out);
    else if (name.endsWith('.html')) out.push(full);
  }
  return out;
}

function urlFromFile(full) {
  const rel = path.relative(root, full).replace(/\\/g, '/');
  if (rel === '404.html') return '/404.html';
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length);
  if (rel === 'index.html') return '/';
  return '/' + rel;
}

function fileFromUrl(urlPath) {
  const clean = urlPath.split('?')[0].split('#')[0];
  if (clean === '/') return 'index.html';
  if (clean.endsWith('/')) return clean.slice(1) + 'index.html';
  if (exists(clean.slice(1))) return clean.slice(1);
  if (exists(clean.slice(1) + '/index.html')) return clean.slice(1) + '/index.html';
  if (exists(clean.slice(1) + '.html')) return clean.slice(1) + '.html';
  return null;
}

function meta(html, name) {
  const re = new RegExp('<meta\\s+name="' + name + '"\\s+content="([^"]*)"', 'i');
  const m = html.match(re);
  return m ? m[1] : '';
}
function prop(html, name) {
  const re = new RegExp('<meta\\s+property="' + name + '"\\s+content="([^"]*)"', 'i');
  const m = html.match(re);
  return m ? m[1] : '';
}
function tag(html, re) {
  const m = html.match(re);
  return m ? m[1] : '';
}

assert.ok(exists('tools/build-seo.mjs'), 'missing generator');
assert.ok(exists('courses/index.html'), 'missing /courses/');
assert.ok(exists('btec/index.html'), 'missing /btec/');
assert.ok(exists('404.html'), 'missing 404.html');
assert.ok(exists('sitemap.xml'), 'missing sitemap.xml');
assert.ok(exists('functions/auth.js'), 'missing SPA function for /auth');
assert.ok(exists('functions/app/index.js'), 'missing SPA function for /app');
assert.ok(exists('functions/app/[[path]].js'), 'missing SPA function for /app/*');

const redirects = read('_redirects');
assert.doesNotMatch(redirects, /^\/\*\s+\/index\.html\s+200/m, 'catch-all SPA rewrite must stay removed');

const catalog = JSON.parse(read('data/catalog.json'));
const btec = catalog.courses.filter(c => c.level === 'BTEC' && c.offered);
assert.equal(btec.length, 26, 'expected 26 offered BTEC courses');

const htmlFiles = [
  path.join(root, '404.html'),
  ...walkHtml(path.join(root, 'courses')),
  ...walkHtml(path.join(root, 'btec'))
];

const titles = new Map();
const descriptions = new Map();
const canonicals = new Map();
const generatedUrls = [];

for (const full of htmlFiles) {
  const html = fs.readFileSync(full, 'utf8');
  const urlPath = urlFromFile(full);
  const rel = path.relative(root, full);
  assert.match(html, /<html lang="en-GB">/, rel + ' missing lang');
  assert.match(html, /<h1[\s>]/, rel + ' missing h1');
  assert.doesNotMatch(html, /<script src="\/app\.js/, rel + ' must be zero-JS content (no app.js)');

  const title = tag(html, /<title>([^<]*)<\/title>/);
  const description = meta(html, 'description');
  const canonical = tag(html, /<link rel="canonical" href="([^"]*)"/);
  assert.ok(title, rel + ' missing title');
  assert.ok(description, rel + ' missing description');
  assert.ok(canonical, rel + ' missing canonical');
  assert.ok(canonical.startsWith(SITE), rel + ' canonical must use ' + SITE);
  assert.equal(prop(html, 'og:title'), title, rel + ' og:title must match title');
  assert.equal(prop(html, 'og:url'), canonical, rel + ' og:url must match canonical');
  assert.ok(prop(html, 'og:description'), rel + ' missing og:description');

  if (urlPath !== '/404.html') {
    assert.equal(canonical, SITE + urlPath, rel + ' canonical path mismatch');
    generatedUrls.push(urlPath);
    assert.ok(!titles.has(title), 'duplicate title: ' + title + ' (' + rel + ' and ' + titles.get(title) + ')');
    assert.ok(!descriptions.has(description), 'duplicate description: ' + description);
    assert.ok(!canonicals.has(canonical), 'duplicate canonical: ' + canonical);
    titles.set(title, rel);
    descriptions.set(description, rel);
    canonicals.set(canonical, rel);

    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.ok(blocks.length, rel + ' missing JSON-LD');
    const types = [];
    for (const block of blocks) {
      let data;
      try { data = JSON.parse(block[1]); }
      catch (err) { throw new Error(rel + ' invalid JSON-LD: ' + err.message); }
      types.push(data['@type']);
      if (data['@type'] === 'BreadcrumbList') {
        assert.ok(Array.isArray(data.itemListElement) && data.itemListElement.length, rel + ' empty breadcrumbs');
      }
      if (data['@type'] === 'Course') {
        assert.ok(data.name && data.provider, rel + ' Course JSON-LD incomplete');
      }
    }
    assert.ok(types.includes('BreadcrumbList'), rel + ' missing BreadcrumbList');
    if (/^\/btec\/[^/]+\/$/.test(urlPath)) {
      assert.ok(types.includes('Course'), rel + ' course page missing Course JSON-LD');
    }
  } else {
    assert.match(html, /noindex/, '404.html should be noindex');
  }

  const hrefs = [...html.matchAll(/\shref="([^"]+)"/g)].map(m => m[1]);
  for (const href of hrefs) {
    if (/^(https?:|mailto:|tel:)/i.test(href)) continue;
    if (href.startsWith('#')) continue;
    const target = href.startsWith('/') ? href : '/' + href;
    const file = fileFromUrl(target);
    if (target.startsWith('/auth') || target.startsWith('/app') || target === '/' || target.startsWith('/styles.css') || target.startsWith('/favicon')) {
      continue;
    }
    assert.ok(file && exists(file), rel + ' broken internal link: ' + href);
  }
}

for (const course of btec) {
  assert.ok(exists('btec/' + course.slug + '/index.html'), 'missing course page ' + course.slug);
  const criteria = JSON.parse(read(course.criteriaPath));
  for (const unit of criteria.units || []) {
    const aims = unit.learningAims || [];
    const flat = aims.flatMap(a => a.criteria || []).concat(unit.criteria || []);
    if (!flat.length) continue;
    const htmlHits = generatedUrls.filter(u => u.startsWith('/btec/' + course.slug + '/unit-'));
    const titleNeedle = String(unit.title || '').slice(0, 18);
    const found = htmlHits.some(u => {
      const file = fileFromUrl(u);
      if (!file) return false;
      const html = read(file);
      return html.includes(unit.title) || (titleNeedle && html.includes(titleNeedle));
    });
    assert.ok(found, course.slug + ' unit ' + unit.number + ' (' + unit.title + ') missing from generated pages');
  }
}

const sitemap = read('sitemap.xml');
assert.match(sitemap, /<loc>https:\/\/reviseaii\.co\.uk\/<\/loc>/);
assert.doesNotMatch(sitemap, /auth\?mode=signup/);
const sitemapLocs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const sitemapPaths = sitemapLocs.map(loc => {
  assert.ok(loc.startsWith(SITE), 'sitemap loc must be canonical: ' + loc);
  return loc.slice(SITE.length) || '/';
});
assert.ok(sitemapPaths.includes('/courses/'));
assert.ok(sitemapPaths.includes('/btec/'));
for (const urlPath of generatedUrls) {
  assert.ok(sitemapPaths.includes(urlPath), 'sitemap missing ' + urlPath);
}
for (const p of sitemapPaths) {
  if (p === '/') continue;
  assert.ok(generatedUrls.includes(p), 'sitemap URL has no generated page: ' + p);
}

const unitPages = generatedUrls.filter(u => /^\/btec\/[^/]+\/unit-/.test(u));
assert.ok(unitPages.length >= 300, 'expected hundreds of unit pages, got ' + unitPages.length);

const robots = read('robots.txt');
assert.match(robots, /Sitemap: https:\/\/reviseaii\.co\.uk\/sitemap\.xml/);

console.log('validated', htmlFiles.length, 'HTML files');
console.log('unique titles/descriptions/canonicals:', titles.size);
console.log('BTEC course pages:', btec.length, 'unit pages:', unitPages.length);
console.log('sitemap URLs:', sitemapPaths.length);
