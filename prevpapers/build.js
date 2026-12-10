'use strict';
/*
 * PrevPapers static site build.
 * Reads /content (what the admin edits) and writes plain HTML, CSS and JS to /dist.
 * Run with: npm run build
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { marked } = require('marked');
const { ROOT, EXAM_CATEGORIES, NOTIFICATION_CATEGORIES, loadContent } = require('./lib/content');

const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const MAX_STRIP_YEARS = 12;

/* ---------- Small helpers ---------- */
const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const jsonSafe = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');
const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch (e) {
    return '';
  }
};
const fmtDate = (s) => {
  if (!s) return '';
  const d = new Date(String(s).slice(0, 10) + 'T00:00:00Z');
  return isNaN(d) ? String(s) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const trim = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '\u2026');

function write(rel, content) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

/* ---------- Load and prepare data ---------- */
console.log('Building PrevPapers...');
const { settings, exams, examBySlug, papers, notifications, mockTests, pages, warnings } = loadContent();
const SITE = settings.siteName || 'PrevPapers';
const BASE = settings.siteUrl;

const papersByExam = new Map(exams.map((e) => [e.slug, []]));
papers.forEach((p) => papersByExam.get(p.exam).push(p));
papersByExam.forEach((list) => list.sort((a, b) => b.year - a.year || String(a.shift).localeCompare(String(b.shift))));

function statsFor(exam) {
  const list = papersByExam.get(exam.slug);
  const years = [...new Set(list.map((p) => p.year))].sort((a, b) => a - b);
  return {
    list,
    years,
    count: list.length,
    min: years[0] || null,
    max: years[years.length - 1] || null,
  };
}
const stats = new Map(exams.map((e) => [e.slug, statsFor(e)]));

const allYears = [...new Set(papers.map((p) => p.year))].sort((a, b) => b - a);
const nowYear = new Date().getFullYear();
let rangeMax = allYears.length ? allYears[0] : nowYear;
let rangeMin = allYears.length ? allYears[allYears.length - 1] : nowYear - 4;
if (rangeMax - rangeMin + 1 > MAX_STRIP_YEARS) rangeMin = rangeMax - MAX_STRIP_YEARS + 1;

const testsByExam = new Map();
mockTests.forEach((t) => {
  if (!t.exam) return;
  if (!testsByExam.has(t.exam)) testsByExam.set(t.exam, []);
  testsByExam.get(t.exam).push(t);
});
const testBySlug = new Map(mockTests.map((t) => [t.slug, t]));
const notesByExam = new Map();
notifications.forEach((n) => {
  if (!n.exam) return;
  if (!notesByExam.has(n.exam)) notesByExam.set(n.exam, []);
  notesByExam.get(n.exam).push(n);
});

const examTitle = (e) => e.shortName || e.name;
const examUrl = (e) => '/exams/' + e.slug + '/';
const countText = (s) => (s.count ? plural(s.count, 'paper') + (s.min === s.max ? ' (' + s.min + ')' : ' (' + s.min + '\u2013' + s.max + ')') : 'No papers listed yet');

/* ---------- Assets (hashed names so browsers cache them safely) ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

const A = {};
function addAsset(key, srcFile, outDir, ext) {
  const buf = fs.readFileSync(srcFile);
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);
  const name = path.basename(srcFile, ext) + '.' + hash + ext;
  fs.mkdirSync(path.join(DIST, outDir), { recursive: true });
  fs.writeFileSync(path.join(DIST, outDir, name), buf);
  A[key] = '/' + outDir + '/' + name;
}
addAsset('css', path.join(SRC, 'css/style.css'), 'css', '.css');
addAsset('app', path.join(SRC, 'js/app.js'), 'js', '.js');
addAsset('search', path.join(SRC, 'js/search.js'), 'js', '.js');
addAsset('mocktest', path.join(SRC, 'js/mocktest.js'), 'js', '.js');
addAsset('fuse', path.join(ROOT, 'node_modules/fuse.js/dist/fuse.min.js'), 'js', '.js');

const FONT = 'schibsted-grotesk-latin-wght-normal.woff2';
fs.mkdirSync(path.join(DIST, 'fonts'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'node_modules/@fontsource-variable/schibsted-grotesk/files', FONT), path.join(DIST, 'fonts', FONT));
fs.copyFileSync(path.join(SRC, 'assets/favicon.svg'), path.join(DIST, 'favicon.svg'));
fs.cpSync(path.join(SRC, 'admin'), path.join(DIST, 'admin'), { recursive: true });
if (fs.existsSync(path.join(ROOT, 'public'))) fs.cpSync(path.join(ROOT, 'public'), DIST, { recursive: true });

/* ---------- Ads ---------- */
let pub = String(settings.adsensePublisherId || '').trim();
if (pub && !/^ca-/.test(pub)) pub = 'ca-' + pub;

function ad(name) {
  const slot = settings.adSlots && settings.adSlots[name];
  if (pub && slot) {
    return (
      '<div class="ad" role="group" aria-label="Advertisement"><span class="ad-label">Advertisement</span>' +
      '<ins class="adsbygoogle" style="display:block" data-ad-client="' + esc(pub) + '" data-ad-slot="' + esc(slot) +
      '" data-ad-format="auto" data-full-width-responsive="true"></ins></div>'
    );
  }
  if (!pub && settings.showAdPlaceholders) {
    return '<div class="ad ad-placeholder" role="group" aria-label="Advertisement placeholder">Advertisement space (' + esc(name) + ')</div>';
  }
  return '';
}

/* ---------- Shared HTML pieces ---------- */
const NAV = [
  ['home', '/', 'Home'],
  ['exams', '/exams/', 'Exams'],
  ['notifications', '/notifications/', 'Notifications'],
  ['mock-tests', '/mock-tests/', 'Mock Tests'],
  ['about', '/about/', 'About'],
];

const LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="12" cy="12" r="5" fill="#ffd23f" stroke="currentColor" stroke-width="2"/></svg>';

function breadcrumbs(items) {
  // items: [[name, path], ...] with the last one being the current page
  const visible =
    '<nav class="crumbs" aria-label="Breadcrumb"><ol>' +
    items.map((it, i) => (i === items.length - 1 ? '<li aria-current="page">' + esc(it[0]) + '</li>' : '<li><a href="' + it[1] + '">' + esc(it[0]) + '</a></li>')).join('') +
    '</ol></nav>';
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it[0], item: BASE + it[1] })),
  };
  return { html: visible, ld };
}

function layout(o) {
  const url = BASE + o.path;
  const title = o.path === '/' ? o.title : o.title + ' | ' + SITE;
  const ld = (o.ld || []).map((x) => '<script type="application/ld+json">' + jsonSafe(x) + '</script>').join('');
  const nav = NAV.map(
    (n) => '<li><a href="' + n[1] + '"' + (o.current === n[0] ? ' aria-current="page"' : '') + '>' + n[2] + '</a></li>'
  ).join('');
  const social = Object.entries(settings.social || {})
    .filter(([, v]) => safeUrl(v))
    .map(([k, v]) => '<li><a href="' + esc(v) + '" rel="noopener noreferrer">' + esc(k.charAt(0).toUpperCase() + k.slice(1)) + '</a></li>')
    .join('');
  const sampleNotice = settings.showSampleNotice
    ? '<section class="sample-notice" aria-label="Sample content notice"><div class="wrap"><p><strong>Sample content.</strong> The exams, papers, notifications and mock tests on this site are examples. Paper links go to the official home page of each exam body.</p></div></section>'
    : '';
  const scripts = (o.scripts || []).map((s) => '<script src="' + s + '" defer></script>').join('');

  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(title) + '</title>' +
    '<meta name="description" content="' + esc(o.description) + '">' +
    '<link rel="canonical" href="' + esc(url) + '">' +
    (o.noindex ? '<meta name="robots" content="noindex,follow">' : '') +
    '<meta property="og:site_name" content="' + esc(SITE) + '">' +
    '<meta property="og:type" content="website">' +
    '<meta property="og:title" content="' + esc(title) + '">' +
    '<meta property="og:description" content="' + esc(o.description) + '">' +
    '<meta property="og:url" content="' + esc(url) + '">' +
    '<meta name="twitter:card" content="summary">' +
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">' +
    '<script>(function(){try{var t=localStorage.getItem("pp-theme");if(!t){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})();</script>' +
    '<link rel="preload" href="/fonts/' + FONT + '" as="font" type="font/woff2" crossorigin>' +
    '<link rel="stylesheet" href="' + A.css + '">' +
    ld +
    '</head><body' + (pub ? ' data-adsense="' + esc(pub) + '"' : '') + '>' +
    '<a class="skip" href="#main">Skip to content</a>' +
    sampleNotice +
    '<header class="site-header"><div class="wrap"><div class="header-top">' +
    '<a class="logo" href="/">' + LOGO + esc(SITE) + '</a>' +
    '<div class="header-actions">' +
    '<button type="button" class="btn btn-quiet theme-toggle" id="theme-toggle" aria-pressed="false" aria-label="Dark theme" title="Switch between light and dark theme">' +
    '<svg class="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>' +
    '<svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' +
    '</button>' +
    '<button type="button" class="btn btn-quiet btn-sm" data-soon title="Coming soon">Log in</button>' +
    '<button type="button" class="btn btn-sm" data-soon title="Coming soon">Sign up</button>' +
    '</div></div></div>' +
    '<nav class="site-nav" aria-label="Main"><div class="wrap"><ul>' + nav + '</ul></div></nav></header>' +
    '<main id="main">' + o.body + '</main>' +
    '<footer class="site-footer"><div class="wrap">' +
    '<ul class="footer-links">' +
    '<li><a href="/exams/">Exams</a></li><li><a href="/notifications/">Notifications</a></li><li><a href="/mock-tests/">Mock tests</a></li>' +
    '<li><a href="/about/">About</a></li><li><a href="/contact/">Contact</a></li><li><a href="/privacy/">Privacy policy</a></li>' +
    '<li><a href="/disclaimer/">Disclaimer</a></li><li><a href="/terms/">Terms</a></li>' + social +
    '</ul>' +
    '<p>' + esc(SITE) + ' is not affiliated with any government body. Papers and notifications link to official sources.</p>' +
    (settings.contactEmail ? '<p>Contact: <a href="mailto:' + esc(settings.contactEmail) + '">' + esc(settings.contactEmail) + '</a></p>' : '') +
    '<p>&copy; ' + new Date().getFullYear() + ' ' + esc(SITE) + '</p>' +
    '</div></footer>' +
    '<div class="consent" id="consent" role="region" aria-label="Cookies" hidden>' +
    '<p>We use cookies to show ads that keep this site free. Choose Accept to allow them, or Decline to browse without ads. Read the <a href="/privacy/">privacy policy</a>.</p>' +
    '<div class="row"><button type="button" class="btn btn-sm" data-consent="accept">Accept</button>' +
    '<button type="button" class="btn btn-quiet btn-sm" data-consent="decline">Decline</button></div></div>' +
    '<dialog id="soon-dialog" aria-labelledby="soon-title"><h2 id="soon-title">Accounts are coming soon</h2>' +
    '<p>You do not need an account. Search, papers, notifications and mock tests all work without one.</p>' +
    '<div class="row"><button type="button" class="btn" data-close>Got it</button></div></dialog>' +
    '<script src="' + A.app + '" defer></script>' + scripts +
    '</body></html>'
  );
}

function stripHtml(years) {
  const on = new Set(years);
  const listed = [];
  let dots = '';
  for (let y = rangeMin; y <= rangeMax; y++) {
    if (on.has(y)) listed.push(y);
    dots += '<i' + (on.has(y) ? ' class="on"' : '') + '></i>';
  }
  const label = listed.length ? 'Papers listed for ' + listed.join(', ') : 'No papers listed yet';
  return (
    '<div class="strip-box"><span class="strip" role="img" aria-label="' + esc(label) + '">' + dots + '</span>' +
    '<div class="strip-ends" aria-hidden="true"><span>' + rangeMin + '</span><span>' + rangeMax + '</span></div></div>'
  );
}

function examCard(e) {
  const s = stats.get(e.slug);
  return (
    '<article class="exam-card"><h3><a href="' + examUrl(e) + '">' + esc(examTitle(e)) + '</a></h3>' +
    '<p class="body">' + esc(e.conductingBody) + '</p>' +
    '<p class="count">' + esc(countText(s)) + '</p>' + stripHtml(s.years) + '</article>'
  );
}

function notificationItem(n, showExam) {
  const exam = n.exam ? examBySlug.get(n.exam) : null;
  return (
    '<li><a class="title" href="/notifications/' + n.slug + '/">' + esc(n.title) + '</a><div class="meta">' +
    '<span>' + esc(n.category || 'Other') + '</span>' +
    (showExam && exam ? '<span>' + esc(examTitle(exam)) + '</span>' : '') +
    (n.publishedDate ? '<span>Posted ' + esc(fmtDate(n.publishedDate)) + '</span>' : '') +
    (n.lastDate ? '<span data-last-date="' + esc(String(n.lastDate).slice(0, 10)) + '">Last date ' + esc(fmtDate(n.lastDate)) + '</span>' : '') +
    '</div></li>'
  );
}

function yearOptions(selected) {
  return (
    '<option value="">All years</option>' +
    allYears.map((y) => '<option value="' + y + '"' + (String(selected) === String(y) ? ' selected' : '') + '>' + y + '</option>').join('')
  );
}

function searchForm(q, y) {
  return (
    '<form class="search" id="search-form" action="/search/" method="get" role="search">' +
    '<div><label class="sr" for="q">Exam name</label>' +
    '<input id="q" name="q" type="search" placeholder="Search an exam, like SSC CGL" autocomplete="off" value="' + esc(q || '') + '" style="width:100%"></div>' +
    '<div><label class="sr" for="year">Year</label><select id="year" name="year" style="width:100%">' + yearOptions(y) + '</select></div>' +
    '<button class="btn" type="submit">Search papers</button></form>'
  );
}

/* ---------- Pages ---------- */
let sitemap = [];
function emit(rel, p, html, indexed) {
  write(rel, html);
  if (indexed !== false) sitemap.push(p);
}

// Home
(function home() {
  let featured = [];
  (settings.featuredExams || []).forEach((slug) => {
    if (examBySlug.has(slug)) featured.push(examBySlug.get(slug));
  });
  exams.filter((e) => e.featured).forEach((e) => {
    if (!featured.includes(e)) featured.push(e);
  });
  if (!featured.length) featured = exams.slice(0, 6);
  featured = featured.slice(0, 8);

  const tryLinks = featured
    .slice(0, 4)
    .map((e) => '<a href="/search/?q=' + encodeURIComponent(examTitle(e)) + '">' + esc(examTitle(e)) + '</a>')
    .join('');
  const featuredTest = testBySlug.get(settings.featuredMockTest) || mockTests[0];

  const body =
    '<div class="wrap"><section class="hero"><h1>Previous year papers for every government exam</h1>' +
    '<p class="lede">Search an exam, pick a year and open the paper on the official website. Practise with free mock tests and follow the latest notifications.</p>' +
    searchForm('', '') +
    (tryLinks ? '<p class="try">Popular searches: ' + tryLinks + '</p>' : '') +
    '</section>' +
    '<section class="section" aria-labelledby="popular"><div class="section-head"><h2 id="popular">Most useful exams</h2><a href="/exams/">All exams</a></div>' +
    '<p class="legend"><span class="strip"><i class="on"></i><i class="on"></i><i></i></span> Each dot is a year. A filled dot means a paper is listed for that year.</p>' +
    '<div class="grid">' + featured.map(examCard).join('') + '</div></section>' +
    (notifications.length
      ? '<section class="section" aria-labelledby="latest"><div class="section-head"><h2 id="latest">Latest notifications</h2><a href="/notifications/">All notifications</a></div>' +
        '<ul class="list">' + notifications.slice(0, 8).map((n) => notificationItem(n, true)).join('') + '</ul></section>'
      : '') +
    (featuredTest
      ? '<section class="section" aria-labelledby="free-test"><div class="feature"><h2 id="free-test">Free mock test</h2>' +
        '<h3>' + esc(featuredTest.title) + '</h3>' +
        '<p>' + esc(featuredTest.description || 'Practise under exam conditions and review every answer with an explanation.') + '</p>' +
        '<p>' + plural(featuredTest.questions.length, 'question') + ' &middot; ' + featuredTest.durationMinutes + ' minutes &middot; no sign-up needed</p>' +
        '<a class="btn" href="/mock-tests/' + featuredTest.slug + '/">Start the test</a></div></section>'
      : '') +
    '</div>';

  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE,
      url: BASE + '/',
      potentialAction: { '@type': 'SearchAction', target: BASE + '/search/?q={search_term_string}', 'query-input': 'required name=search_term_string' },
    },
  ];
  emit('index.html', '/', layout({
    title: SITE + ': previous year papers, mock tests and notifications for government exams',
    description: settings.tagline + '. Search an exam, see how many previous year papers are listed and open them on the official website.',
    path: '/',
    current: 'home',
    body,
    ld,
  }));
})();

// Search
(function search() {
  const body =
    '<div class="wrap"><section class="page-head"><h1>Search papers</h1>' + searchForm('', '') + '</section>' +
    '<section class="section" aria-live="polite"><h2 class="sr">Matching exams</h2><p class="results-meta" id="results-meta"></p>' +
    ad('searchResults') +
    '<div id="results"><noscript><div class="empty"><p>Search needs JavaScript. You can <a href="/exams/">browse all exams</a> instead.</p></div></noscript></div></section></div>';
  emit('search/index.html', '/search/', layout({
    title: 'Search previous year papers',
    description: 'Search any government exam and see how many previous year papers are listed.',
    path: '/search/',
    current: 'exams',
    noindex: true,
    body,
    scripts: [A.fuse, A.search],
  }), false);

  // Search index for the browser
  const index = {
    years: allYears,
    range: [rangeMin, rangeMax],
    exams: exams.map((e) => {
      const s = stats.get(e.slug);
      const byYear = {};
      s.list.forEach((p) => {
        const link = safeUrl(p.officialLink) || safeUrl(e.officialWebsite);
        (byYear[p.year] = byYear[p.year] || []).push({ shift: p.shift || '', link });
      });
      return {
        slug: e.slug,
        name: e.name,
        shortName: examTitle(e),
        conductingBody: e.conductingBody || '',
        category: e.category || '',
        keywords: e.keywords,
        paperCount: s.count,
        minYear: s.min,
        maxYear: s.max,
        years: s.years,
        papers: byYear,
      };
    }),
  };
  write('search-index.json', JSON.stringify(index));
})();

// Exams
(function examPages() {
  const groups = EXAM_CATEGORIES.concat([...new Set(exams.map((e) => e.category).filter((c) => c && !EXAM_CATEGORIES.includes(c)))])
    .map((c) => [c, exams.filter((e) => (e.category || 'Other') === c)])
    .filter((g) => g[1].length);
  const crumbs = breadcrumbs([['Home', '/'], ['Exams', '/exams/']]);
  const body =
    '<div class="wrap"><section class="page-head">' + crumbs.html + '<h1>All exams</h1>' +
    '<p class="muted">' + plural(exams.length, 'exam') + ' with ' + plural(papers.length, 'previous year paper') + '. Each dot below an exam is a year.</p></section>' +
    groups.map(([c, list]) => '<section class="section" aria-labelledby="cat-' + esc(c.replace(/\W+/g, '-')) + '"><h2 id="cat-' + esc(c.replace(/\W+/g, '-')) + '">' + esc(c) + '</h2><div class="grid">' + list.map(examCard).join('') + '</div></section>').join('') +
    '</div>';
  emit('exams/index.html', '/exams/', layout({
    title: 'All government exams with previous year papers',
    description: 'Browse government exams by category and see how many previous year papers are listed for each.',
    path: '/exams/',
    current: 'exams',
    body,
    ld: [crumbs.ld],
  }));

  exams.forEach((e) => {
    const s = stats.get(e.slug);
    const t = examTitle(e);
    const tests = testsByExam.get(e.slug) || [];
    const notes = (notesByExam.get(e.slug) || []).slice(0, 5);
    const crumbsE = breadcrumbs([['Home', '/'], ['Exams', '/exams/'], [t, examUrl(e)]]);
    const hosts = [...new Set(s.list.map((p) => host(safeUrl(p.officialLink) || safeUrl(e.officialWebsite))).concat(host(safeUrl(e.officialWebsite))).filter(Boolean))];

    const rows = s.list
      .map((p) => {
        const link = safeUrl(p.officialLink) || safeUrl(e.officialWebsite);
        return (
          '<tr><td><strong>' + p.year + '</strong></td><td>' + esc(p.shift || '') + '</td><td>' + esc(p.language || '') + '</td><td>' +
          (link
            ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">Open on official site<span class="sr"> (' + p.year + ' ' + esc(t) + ', opens in a new tab)</span></a><span class="host">' + esc(host(link)) + '</span>'
            : '<span class="muted">Link not available</span>') +
          (p.sample ? ' <span class="badge badge-sample">Sample link</span>' : '') +
          '</td></tr>'
        );
      })
      .join('');

    const papersBlock = s.count
      ? '<div class="table-wrap"><table><caption class="sr">' + esc(t) + ' previous year papers</caption><thead><tr><th scope="col">Year</th><th scope="col">Shift or tier</th><th scope="col">Language</th><th scope="col">Paper</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<div class="empty"><p>No papers are listed for ' + esc(t) + ' yet. Check back soon, or <a href="/contact/">tell us</a> which year you need.</p></div>';

    const testBtn = tests.length
      ? '<a class="btn" href="/mock-tests/' + tests[0].slug + '/">Take free mock test</a>' +
        (tests.length > 1 ? '<span class="muted small">More: ' + tests.slice(1).map((x) => '<a href="/mock-tests/' + x.slug + '/">' + esc(x.title) + '</a>').join(', ') + '</span>' : '')
      : '<span class="muted">No mock test for this exam yet.</span> <a class="btn btn-quiet" href="/mock-tests/">See all mock tests</a>';

    const faq = [
      [
        'How many ' + t + ' previous year papers are listed?',
        s.count ? plural(s.count, 'paper') + (s.min === s.max ? ' from ' + s.min : ' from ' + s.min + ' to ' + s.max) + ' are listed on this page.' : 'No papers are listed yet.',
      ],
      [
        'Where can I get the ' + t + ' papers?',
        'Each paper links to the official source' + (hosts.length ? ' (' + hosts.join(', ') + ')' : '') + '. ' + SITE + ' does not host copies.',
      ],
      [
        'Is there a free ' + t + ' mock test?',
        tests.length ? 'Yes. You can take ' + tests.map((x) => x.title).join(' or ') + ' for free in your browser, with no sign-up.' : 'Not yet. Check the mock tests page for tests on other exams.',
      ],
    ];
    const faqLd = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map((f) => ({ '@type': 'Question', name: f[0], acceptedAnswer: { '@type': 'Answer', text: f[1] } })),
    };

    const detail = (h, text) => (text ? '<div><h3>' + h + '</h3><p>' + esc(text) + '</p></div>' : '');
    const site = safeUrl(e.officialWebsite);
    const body =
      '<div class="wrap"><section class="page-head">' + crumbsE.html +
      '<h1>' + esc(t) + ' previous year papers' + (e.sample ? ' <span class="badge badge-sample">Sample</span>' : '') + '</h1>' +
      '<p class="muted">' + esc(e.name) + ' &middot; ' + esc(e.conductingBody || '') + '</p>' +
      (e.description ? '<p>' + esc(e.description) + '</p>' : '') +
      '<p><strong>' + esc(countText(s)) + '</strong></p>' + stripHtml(s.years) + '</section>' +
      ad('examTop') +
      '<section class="section" aria-labelledby="papers"><h2 id="papers">Previous year papers</h2>' + papersBlock + '</section>' +
      ad('examBottom') +
      '<section class="section" aria-labelledby="details"><h2 id="details">About this exam</h2><div class="details">' +
      detail('Conducted by', e.conductingBody) + detail('Exam pattern', e.pattern) + detail('Syllabus', e.syllabus) + detail('Eligibility', e.eligibility) +
      (site ? '<div><h3>Official website</h3><p><a href="' + esc(site) + '" target="_blank" rel="noopener noreferrer">' + esc(host(site)) + '</a></p></div>' : '') +
      '</div></section>' +
      '<section class="section" aria-labelledby="notes"><h2 id="notes">Latest notifications</h2>' +
      (notes.length ? '<ul class="list">' + notes.map((n) => notificationItem(n, false)).join('') + '</ul>' : '<div class="empty"><p>No notifications for ' + esc(t) + ' yet.</p></div>') + '</section>' +
      '<section class="section" aria-labelledby="mock"><h2 id="mock">Free mock test</h2><div class="cta-row">' + testBtn + '</div></section>' +
      '<section class="section faq" aria-labelledby="faq"><h2 id="faq">Questions</h2>' +
      faq.map((f) => '<details><summary>' + esc(f[0]) + '</summary><p>' + esc(f[1]) + '</p></details>').join('') + '</section></div>';

    emit('exams/' + e.slug + '/index.html', examUrl(e), layout({
      title: t + ' previous year papers' + (s.count ? ' (' + s.min + (s.min === s.max ? '' : '\u2013' + s.max) + ')' : ''),
      description: trim(
        s.count
          ? 'Find ' + plural(s.count, t + ' previous year paper') + ' (' + s.min + (s.min === s.max ? '' : '\u2013' + s.max) + ') with links to the official source, exam details and a free mock test.'
          : t + ' exam details and a free mock test. Previous year papers will be added soon.',
        158
      ),
      path: examUrl(e),
      current: 'exams',
      body,
      ld: [crumbsE.ld, faqLd],
    }));
  });
})();

// Notifications
(function notificationPages() {
  const crumbs = breadcrumbs([['Home', '/'], ['Notifications', '/notifications/']]);
  const usedExams = exams.filter((e) => notesByExam.has(e.slug));
  const usedCats = NOTIFICATION_CATEGORIES.concat([...new Set(notifications.map((n) => n.category).filter((c) => c && !NOTIFICATION_CATEGORIES.includes(c)))]).filter((c) => notifications.some((n) => (n.category || 'Other') === c));
  const items = notifications
    .map((n) => {
      const li = notificationItem(n, true);
      return li.replace('<li>', '<li data-exam="' + esc(n.exam || '') + '" data-category="' + esc(n.category || 'Other') + '">');
    })
    .join('');
  const body =
    '<div class="wrap"><section class="page-head">' + crumbs.html + '<h1>Exam notifications</h1>' +
    '<p class="muted">Recruitment, admit cards, results and exam dates. Every item links to the official notice.</p></section>' +
    '<section class="section">' +
    (notifications.length
      ? '<div class="filters" id="notif-filters" hidden>' +
        '<label>Exam<select id="f-exam"><option value="">All exams</option>' + usedExams.map((e) => '<option value="' + esc(e.slug) + '">' + esc(examTitle(e)) + '</option>').join('') + '</select></label>' +
        '<label>Type<select id="f-cat"><option value="">All types</option>' + usedCats.map((c) => '<option>' + esc(c) + '</option>').join('') + '</select></label></div>' +
        '<ul class="list" id="notif-list">' + items + '</ul><p class="muted" id="notif-empty" hidden>No notifications match these filters.</p>'
      : '<div class="empty"><p>No notifications yet.</p></div>') +
    '</section></div>';
  emit('notifications/index.html', '/notifications/', layout({
    title: 'Government exam notifications',
    description: 'Latest government exam notifications: recruitment, admit cards, results, answer keys and exam dates, with links to the official notice.',
    path: '/notifications/',
    current: 'notifications',
    body,
    ld: [crumbs.ld],
  }));

  notifications.forEach((n) => {
    const exam = n.exam ? examBySlug.get(n.exam) : null;
    const p = '/notifications/' + n.slug + '/';
    const link = safeUrl(n.officialLink);
    const c = breadcrumbs([['Home', '/'], ['Notifications', '/notifications/'], [trim(n.title, 50), p]]);
    const body =
      '<div class="wrap"><section class="page-head">' + c.html +
      '<h1>' + esc(n.title) + (n.sample ? ' <span class="badge badge-sample">Sample</span>' : '') + '</h1>' +
      '<div class="meta"><span>' + esc(n.category || 'Other') + '</span>' +
      (exam ? '<span><a href="' + examUrl(exam) + '">' + esc(examTitle(exam)) + '</a></span>' : '') +
      (n.publishedDate ? '<span>Posted ' + esc(fmtDate(n.publishedDate)) + '</span>' : '') +
      (n.lastDate ? '<span data-last-date="' + esc(String(n.lastDate).slice(0, 10)) + '">Last date ' + esc(fmtDate(n.lastDate)) + '</span>' : '') +
      '</div></section><section class="section prose">' +
      (n.summary ? '<p>' + esc(n.summary) + '</p>' : '') +
      (link ? '<p><a class="btn" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">Read the official notice<span class="sr"> (opens in a new tab)</span></a></p><p class="muted small">Opens ' + esc(host(link)) + '. Always confirm dates and eligibility there before you apply.</p>' : '') +
      '</section></div>';
    emit('notifications/' + n.slug + '/index.html', p, layout({
      title: n.title,
      description: trim(n.summary || n.title + '. Read the official notice and key dates.', 158),
      path: p,
      current: 'notifications',
      body,
      ld: [c.ld],
    }));
  });
})();

// Mock tests
(function mockTestPages() {
  const crumbs = breadcrumbs([['Home', '/'], ['Mock tests', '/mock-tests/']]);
  const cards = mockTests
    .map((t) => {
      const exam = t.exam ? examBySlug.get(t.exam) : null;
      return (
        '<article class="exam-card"><h3><a href="/mock-tests/' + t.slug + '/">' + esc(t.title) + '</a></h3>' +
        (exam ? '<p class="body">' + esc(examTitle(exam)) + '</p>' : '') +
        '<p class="count">' + plural(t.questions.length, 'question') + ' &middot; ' + t.durationMinutes + ' min</p>' +
        (t.description ? '<p class="body">' + esc(t.description) + '</p>' : '') + '</article>'
      );
    })
    .join('');
  const body =
    '<div class="wrap"><section class="page-head">' + crumbs.html + '<h1>Free mock tests</h1>' +
    '<p class="muted">Timed practice tests that run in your browser. No sign-up, and your scores stay on this device.</p></section>' +
    '<section class="section" id="attempts-box" hidden><h2>Your recent attempts</h2><ul class="list" id="attempts"></ul></section>' +
    '<section class="section"><h2 class="sr">Available tests</h2>' + (cards ? '<div class="grid">' + cards + '</div>' : '<div class="empty"><p>No mock tests yet.</p></div>') + '</section></div>';
  emit('mock-tests/index.html', '/mock-tests/', layout({
    title: 'Free mock tests for government exams',
    description: 'Take free timed mock tests in your browser and review every answer with an explanation. No sign-up needed.',
    path: '/mock-tests/',
    current: 'mock-tests',
    body,
    ld: [crumbs.ld],
  }));

  mockTests.forEach((t) => {
    const exam = t.exam ? examBySlug.get(t.exam) : null;
    const p = '/mock-tests/' + t.slug + '/';
    const c = breadcrumbs([['Home', '/'], ['Mock tests', '/mock-tests/'], [trim(t.title, 50), p]]);
    const perQ = t.totalMarks / t.questions.length;
    const num = (x) => Number(x.toFixed(2));
    const clientData = { slug: t.slug, title: t.title, durationMinutes: t.durationMinutes, totalMarks: t.totalMarks, negativeMarking: t.negativeMarking, questions: t.questions };

    const body =
      '<section id="start"><div class="wrap"><div class="page-head">' + c.html +
      '<h1>' + esc(t.title) + (t.sample ? ' <span class="badge badge-sample">Sample</span>' : '') + '</h1>' +
      (t.description ? '<p>' + esc(t.description) + '</p>' : '') +
      '<ul class="mt-info"><li>' + plural(t.questions.length, 'question') + '</li><li>' + t.durationMinutes + ' minutes</li><li>' + t.totalMarks + ' marks</li>' +
      (t.negativeMarking ? '<li>Negative marking: \u2212' + num(t.negativeMarking * perQ) + ' per wrong answer</li>' : '<li>No negative marking</li>') + '</ul></div>' +
      '<div class="mt-card"><h2>Before you start</h2><ul>' +
      '<li>The timer starts when you press Start test. The test submits itself when time ends.</li>' +
      '<li>Each correct answer earns ' + num(perQ) + (perQ === 1 ? ' mark' : ' marks') + '.' + (t.negativeMarking ? ' Each wrong answer loses ' + num(t.negativeMarking * perQ) + '. Unanswered questions lose nothing.' : '') + '</li>' +
      '<li>You can mark a question for review, clear an answer and move between questions freely.</li>' +
      '<li>If you close the page, your answers are kept on this device until time runs out.</li></ul>' +
      '<div class="cta-row"><button type="button" class="btn" id="start-btn">Start test</button>' +
      '<div id="resume-box" hidden><p>You have a test in progress.</p><div class="cta-row"><button type="button" class="btn" id="resume-btn">Resume test</button><button type="button" class="btn btn-quiet" id="discard-btn">Discard it</button></div></div>' +
      (exam ? '<a href="' + examUrl(exam) + '">Back to ' + esc(examTitle(exam)) + '</a>' : '') + '</div></div>' +
      '<div class="mt-card" id="past" hidden><h2>Your earlier attempts</h2><ul id="past-list"></ul></div>' +
      ad('mockStart') + '</div></section>' +

      '<section id="runner" hidden aria-label="Test"><div class="mt-bar"><div class="wrap"><span class="name" role="heading" aria-level="1">' + esc(t.title) + '</span>' +
      '<span class="timer" id="timer" role="timer" aria-label="Time left">00:00</span>' +
      '<button type="button" class="btn btn-sm" id="submit">Submit test</button></div></div>' +
      '<div class="wrap mt-layout"><div class="mt-card">' +
      '<div class="q-meta"><span id="q-number"></span><span>Marks: <span id="q-marks"></span></span></div>' +
      '<fieldset><legend class="q-text" id="q-text"></legend><div id="options"></div></fieldset>' +
      '<div class="q-actions"><button type="button" class="btn btn-quiet" id="prev">Previous</button>' +
      '<button type="button" class="btn btn-quiet" id="mark" aria-pressed="false">Mark for review</button>' +
      '<button type="button" class="btn btn-quiet" id="clear">Clear answer</button><span class="spacer"></span>' +
      '<button type="button" class="btn" id="next">Save and next</button></div></div>' +
      '<section class="mt-card" aria-label="Question palette"><h2 style="font-size:1rem;margin:0">Questions</h2><div class="palette-grid" id="palette"></div>' +
      '<ul class="pal-legend"><li>Filled: answered</li><li>Yellow and underlined: marked for review</li><li>Dashed: seen, not answered</li><li>Plain: not visited</li></ul></section></div>' +
      '<div class="sr" id="live" aria-live="polite"></div></section>' +

      '<section id="result" hidden><div class="wrap result-head"><h2 id="result-title" aria-level="1" style="font-size:clamp(1.8rem,4.4vw,2.6rem)">Your result</h2>' +
      '<p id="r-note" class="muted"></p>' +
      '<div class="score"><span class="big" id="r-score">0</span><span class="muted" id="r-total"></span></div>' +
      '<dl class="stats"><div><dt>Correct</dt><dd id="r-correct">0</dd></div><div><dt>Wrong</dt><dd id="r-wrong">0</dd></div><div><dt>Not attempted</dt><dd id="r-skipped">0</dd></div>' +
      '<div><dt>Accuracy</dt><dd id="r-accuracy">0%</dd></div><div><dt>Time taken</dt><dd id="r-time">00:00</dd></div></dl>' +
      '<div class="cta-row"><button type="button" class="btn" id="retake">Retake test</button>' +
      (exam ? '<a class="btn btn-quiet" href="' + examUrl(exam) + '">Back to ' + esc(examTitle(exam)) + '</a>' : '') +
      '<a class="btn btn-quiet" href="/mock-tests/">All mock tests</a></div>' +
      ad('mockResult') +
      '<h2>Review your answers</h2><div id="review"></div></div></section>' +

      '<dialog id="confirm" aria-labelledby="confirm-title"><h2 id="confirm-title">Submit the test?</h2><p id="confirm-text"></p>' +
      '<div class="row"><button type="button" class="btn btn-quiet" id="confirm-no">Keep going</button><button type="button" class="btn" id="confirm-yes">Submit test</button></div></dialog>' +
      '<script type="application/json" id="test-data">' + jsonSafe(clientData) + '</script>';

    emit('mock-tests/' + t.slug + '/index.html', p, layout({
      title: t.title + ': free online mock test',
      description: trim((t.description ? t.description + ' ' : '') + plural(t.questions.length, 'question') + ', ' + t.durationMinutes + ' minutes. Free, with answers and explanations.', 158),
      path: p,
      current: 'mock-tests',
      body,
      scripts: [A.mocktest],
      ld: [c.ld],
    }));
  });
})();

// Static pages (About, Contact, Privacy, Disclaimer, Terms)
pages.forEach((pg) => {
  const p = '/' + pg.slug + '/';
  const c = breadcrumbs([['Home', '/'], [pg.title, p]]);
  const body = '<div class="wrap"><section class="page-head">' + c.html + '<h1>' + esc(pg.title) + '</h1></section><div class="prose">' + marked.parse(pg.body) + '</div></div>';
  emit(pg.slug + '/index.html', p, layout({
    title: pg.title,
    description: pg.description || pg.title + ' on ' + SITE + '.',
    path: p,
    current: pg.slug === 'about' ? 'about' : '',
    body,
    ld: [c.ld],
  }));
});

// 404
write('404.html', layout({
  title: 'Page not found',
  description: 'This page does not exist.',
  path: '/404.html',
  noindex: true,
  current: '',
  body:
    '<div class="wrap"><section class="page-head"><h1>We could not find that page</h1>' +
    '<p>The link may be old or mistyped. Search for the exam you need, or go to the home page.</p>' +
    searchForm('', '') + '<p class="try"><a href="/">Home</a><a href="/exams/">All exams</a><a href="/notifications/">Notifications</a><a href="/mock-tests/">Mock tests</a></p></section></div>',
}));

/* ---------- Sitemap, robots, headers ---------- */
write(
  'sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    sitemap.map((p) => '  <url><loc>' + esc(BASE + p) + '</loc></url>').join('\n') + '\n</urlset>\n'
);
write('robots.txt', 'User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /search/\n\nSitemap: ' + BASE + '/sitemap.xml\n');

console.log(
  'Done: ' + plural(exams.length, 'exam') + ', ' + plural(papers.length, 'paper') + ', ' + plural(notifications.length, 'notification') + ', ' +
    plural(mockTests.length, 'mock test') + ', ' + plural(sitemap.length, 'page') + ' in the sitemap.' + (warnings.length ? ' ' + plural(warnings.length, 'warning') + ' above.' : '')
);
