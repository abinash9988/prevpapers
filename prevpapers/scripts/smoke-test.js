'use strict';
/* Quick checks on the built site (run `npm run build` first, or `npm run validate`).
   Fails with a clear message if a page is missing basics or a link goes nowhere. */
const fs = require('fs');
const path = require('path');

const DIST = path.resolve(__dirname, '..', 'dist');
const problems = [];
const fail = (msg) => problems.push(msg);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
}

const files = walk(DIST);
const html = files.filter((f) => f.endsWith('.html') && !f.includes(path.sep + 'admin' + path.sep));

function exists(urlPath) {
  const clean = urlPath.split('#')[0].split('?')[0];
  if (!clean) return true;
  const file = path.join(DIST, clean);
  if (fs.existsSync(file) && fs.statSync(file).isFile()) return true;
  return fs.existsSync(path.join(file, 'index.html'));
}

let links = 0;
html.forEach((f) => {
  const rel = path.relative(DIST, f);
  const text = fs.readFileSync(f, 'utf8');
  if (!/<title>[^<]{3,}<\/title>/.test(text)) fail(rel + ': missing <title>');
  if (!/<meta name="description" content="[^"]{20,}"/.test(text)) fail(rel + ': missing or short meta description');
  if (!/<link rel="canonical" href="https?:\/\//.test(text)) fail(rel + ': missing canonical link');
  if ((text.match(/<h1[ >]/g) || []).length !== 1) fail(rel + ': needs exactly one <h1>');
  if (/>undefined</.test(text) || /\[object Object\]/.test(text)) fail(rel + ': contains "undefined" or "[object Object]"');

  // Every structured data block must be valid JSON.
  (text.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || []).forEach((block) => {
    try {
      JSON.parse(block.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
    } catch (e) {
      fail(rel + ': invalid JSON-LD');
    }
  });

  // Internal links and assets must exist.
  const refs = [...text.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map((m) => m[1]);
  refs.forEach((r) => {
    if (r.startsWith('//')) return;
    links++;
    if (!exists(r)) fail(rel + ': broken internal link ' + r);
  });

  // Images and form controls need accessible names.
  (text.match(/<input\b[^>]*>/g) || []).forEach((tag) => {
    if (/type="(hidden|radio|submit)"/.test(tag)) return;
    const id = (tag.match(/id="([^"]+)"/) || [])[1];
    if (!id || !new RegExp('for="' + id + '"').test(text)) fail(rel + ': input without a label ' + tag.slice(0, 60));
  });
});

// Search index matches the exam pages.
const index = JSON.parse(fs.readFileSync(path.join(DIST, 'search-index.json'), 'utf8'));
index.exams.forEach((e) => {
  if (!exists('/exams/' + e.slug + '/')) fail('search-index.json: no page for ' + e.slug);
  if (e.paperCount !== Object.values(e.papers).reduce((n, list) => n + list.length, 0)) fail('search-index.json: paper count mismatch for ' + e.slug);
});

['sitemap.xml', 'robots.txt', '404.html', 'favicon.svg', 'admin/index.html', 'admin/config.yml'].forEach((f) => {
  if (!fs.existsSync(path.join(DIST, f))) fail('missing ' + f);
});

const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
if (/\/search\//.test(sitemap) || /\/admin\//.test(sitemap)) fail('sitemap should not list /search/ or /admin/');

if (problems.length) {
  console.error('Smoke test found ' + problems.length + ' problem(s):');
  problems.forEach((p) => console.error('  - ' + p));
  process.exit(1);
}
console.log('Smoke test passed: ' + html.length + ' pages, ' + links + ' internal links, ' + index.exams.length + ' exams in the search index.');
