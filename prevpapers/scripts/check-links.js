'use strict';
/*
 * Checks every paper, notification and official website link and writes a report
 * to reports/broken-links.md. Run weekly by GitHub Actions, or by hand:
 *
 *   npm run check-links
 *
 * A link is "broken" when it returns an error or does not answer. Some government
 * sites block automated checks, so a few false alarms are normal: open the link in
 * a browser before you change anything.
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadContent } = require('../lib/content');

const TIMEOUT = 20000;
const CONCURRENCY = 6;
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; PrevPapersLinkCheck/1.0)', Accept: '*/*' };

async function probe(url) {
  const attempt = async (method) => {
    const res = await fetch(url, { method, headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT) });
    if (method === 'GET') res.body && res.body.cancel && res.body.cancel().catch(() => {});
    return res.status;
  };
  try {
    let status = await attempt('HEAD');
    if (status >= 400) status = await attempt('GET'); // some servers refuse HEAD
    return { url, status, ok: status < 400 };
  } catch (e) {
    return { url, status: 0, ok: false, error: e.name === 'TimeoutError' ? 'timed out' : e.cause && e.cause.code ? e.cause.code : e.message };
  }
}

async function pool(items, worker) {
  const out = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await worker(items[i]);
      }
    })
  );
  return out;
}

async function main() {
  const { exams, papers, notifications, settings } = loadContent();
  const where = new Map(); // url -> list of places that use it
  const add = (url, label) => {
    if (!/^https?:\/\//i.test(String(url || ''))) return;
    if (!where.has(url)) where.set(url, []);
    where.get(url).push(label);
  };
  exams.forEach((e) => add(e.officialWebsite, 'Exam: ' + (e.shortName || e.name) + ' (official website)'));
  papers.forEach((p) => add(p.officialLink, 'Paper: ' + p.exam + ' ' + p.year + (p.shift ? ' ' + p.shift : '')));
  notifications.forEach((n) => add(n.officialLink, 'Notification: ' + n.title));
  Object.values(settings.social || {}).forEach((u) => add(u, 'Social link'));

  const urls = [...where.keys()];
  console.log('Checking ' + urls.length + ' unique link(s)...');
  const results = await pool(urls, probe);
  const broken = results.filter((r) => !r.ok);

  const lines = [];
  lines.push('# Link check report', '', 'Checked ' + urls.length + ' links on ' + new Date().toISOString().slice(0, 10) + '. **' + broken.length + ' need a look.**', '');
  if (broken.length) {
    lines.push('Open each link in a browser first. Some official sites block automatic checks even though they work for visitors.', '');
    lines.push('| Result | Link | Used in |', '| --- | --- | --- |');
    broken.forEach((r) => {
      const used = where.get(r.url).slice(0, 4).join('<br>') + (where.get(r.url).length > 4 ? '<br>and ' + (where.get(r.url).length - 4) + ' more' : '');
      lines.push('| ' + (r.status || r.error) + ' | ' + r.url + ' | ' + used + ' |');
    });
  } else {
    lines.push('All links answered correctly.');
  }
  lines.push('');

  const dir = path.join(ROOT, 'reports');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'broken-links.md'), lines.join('\n'));
  console.log(broken.length + ' broken or unreachable. Report saved to reports/broken-links.md');
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'broken=' + broken.length + '\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
