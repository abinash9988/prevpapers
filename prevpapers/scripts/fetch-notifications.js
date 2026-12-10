'use strict';
/*
 * Checks the official sources in config/sources.json and saves anything new as a
 * DRAFT notification in content/notifications. Nothing is ever published by this
 * script: the manager reviews each draft in the admin and sets Status to "published".
 *
 *   npm run fetch-notifications            (writes drafts)
 *   npm run fetch-notifications -- --dry   (only shows what it would add)
 */
const fs = require('fs');
const path = require('path');
const { CONTENT, readJsonFolder } = require('../lib/content');

const DRY = process.argv.includes('--dry');
const CONFIG = process.env.PP_SOURCES_FILE || path.join(__dirname, '..', 'config', 'sources.json');
const MAX_NEW_PER_SOURCE = 10;

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
const decode = (s) =>
  String(s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function parseRss(xml) {
  const items = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  blocks.forEach((b) => {
    const title = (b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
    let link = (b.match(/<link[^>]*>([^<]+)<\/link>/i) || [])[1];
    if (!link) link = (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1];
    const date = (b.match(/<(?:pubDate|updated|published|dc:date)[^>]*>([\s\S]*?)<\//i) || [])[1];
    if (title && link) items.push({ title: decode(title), link: decode(link), date: date ? decode(date) : '' });
  });
  return items;
}

function parsePage(html, base) {
  const items = [];
  const re = /<a\s[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const title = decode(m[2]);
    if (title.length < 12) continue;
    try {
      items.push({ title, link: new URL(decode(m[1]), base).toString(), date: '' });
    } catch (e) {}
  }
  return items;
}

function isoDate(s) {
  const d = s ? new Date(s) : null;
  const ok = d && !isNaN(d) && d.getFullYear() > 2000;
  return (ok ? d : new Date()).toISOString().slice(0, 10);
}

async function get(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'PrevPapersBot/1.0 (+notification check)', Accept: 'text/html,application/xml,application/rss+xml,*/*' },
    signal: AbortSignal.timeout(20000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.text();
}

async function main() {
  if (!fs.existsSync(CONFIG)) {
    console.log('No ' + path.relative(process.cwd(), CONFIG) + ' found. Nothing to check.');
    return;
  }
  const sources = (JSON.parse(fs.readFileSync(CONFIG, 'utf8')).sources || []).filter((s) => s.enabled);
  if (!sources.length) {
    console.log('No sources are turned on in config/sources.json (set "enabled": true). Nothing to check.');
    return;
  }

  const known = new Set();
  readJsonFolder('notifications').forEach((n) => {
    if (n.officialLink) known.add(n.officialLink);
    if (n.title) known.add(n.title.trim().toLowerCase());
  });
  const examSlugs = new Set(readJsonFolder('exams').map((e) => e.slug));

  const created = [];
  const failed = [];
  for (const src of sources) {
    try {
      const body = await get(src.url);
      const items = src.type === 'rss' ? parseRss(body) : parsePage(body, src.url);
      const words = (src.match || []).map((w) => String(w).toLowerCase());
      let added = 0;
      for (const it of items) {
        if (added >= MAX_NEW_PER_SOURCE) break;
        if (!/^https?:\/\//i.test(it.link)) continue;
        if (words.length && !words.some((w) => it.title.toLowerCase().includes(w))) continue;
        if (known.has(it.link) || known.has(it.title.toLowerCase())) continue;
        known.add(it.link);
        known.add(it.title.toLowerCase());
        const published = isoDate(it.date);
        const data = {
          title: it.title,
          exam: src.exam && examSlugs.has(src.exam) ? src.exam : '',
          category: src.category || 'Other',
          publishedDate: published,
          lastDate: '',
          officialLink: it.link,
          summary: 'Found automatically on ' + (new URL(src.url).hostname) + '. Read the official notice and write a short summary here before you publish.',
          status: 'draft',
        };
        const file = path.join(CONTENT, 'notifications', published + '-' + slugify(it.title) + '.json');
        created.push({ file: path.relative(process.cwd(), file), title: it.title, source: src.name });
        if (!DRY) {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
        }
        added++;
      }
      console.log(src.name + ': ' + added + ' new');
    } catch (e) {
      failed.push(src.name + ': ' + e.message);
      console.log(src.name + ': could not check (' + e.message + ')');
    }
  }

  console.log((DRY ? 'Would add ' : 'Added ') + created.length + ' draft notification(s).');
  created.forEach((c) => console.log('  - ' + c.title));
  if (failed.length) console.log(failed.length + ' source(s) failed. Check their addresses in config/sources.json.');

  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'count=' + created.length + '\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
