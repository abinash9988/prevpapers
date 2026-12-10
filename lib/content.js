'use strict';
/*
 * Loads everything the manager edits in the admin (the /content folder).
 * Shared by the site build, the CSV importer, the link checker and the
 * notification fetcher so they all read the data the same way.
 */
const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

const ROOT = path.resolve(__dirname, '..');
const CONTENT = process.env.PP_CONTENT_DIR ? path.resolve(process.env.PP_CONTENT_DIR) : path.join(ROOT, 'content');

const EXAM_CATEGORIES = ['SSC', 'Banking', 'Railway', 'UPSC', 'State PSC', 'Defence', 'Teaching', 'Police', 'Other'];
const NOTIFICATION_CATEGORIES = ['Recruitment', 'Admit card', 'Result', 'Answer key', 'Exam date', 'Syllabus', 'Other'];

const warnings = [];
function warn(msg) {
  warnings.push(msg);
  console.warn('  warning: ' + msg);
}

function readJsonFolder(folder) {
  const dir = path.join(CONTENT, folder);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const file = path.join(dir, f);
      let data;
      try {
        data = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (e) {
        throw new Error('Could not read ' + path.relative(ROOT, file) + ': ' + e.message);
      }
      return Object.assign({}, data, { slug: f.replace(/\.json$/, ''), _file: path.relative(ROOT, file) });
    });
}

function readPages() {
  const dir = path.join(CONTENT, 'pages');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const parsed = matter(fs.readFileSync(path.join(dir, f), 'utf8'));
      return {
        slug: f.replace(/\.md$/, ''),
        title: parsed.data.title || f.replace(/\.md$/, ''),
        description: parsed.data.description || '',
        body: parsed.content,
      };
    });
}

function toInt(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

function loadContent() {
  const settingsFile = path.join(CONTENT, 'settings.json');
  const settings = Object.assign(
    {
      siteName: 'PrevPapers',
      siteUrl: 'https://example.com',
      tagline: 'Previous year papers for government exams',
      featuredExams: [],
      featuredMockTest: '',
      adsensePublisherId: '',
      adSlots: {},
      showAdPlaceholders: true,
      showSampleNotice: false,
      social: {},
      contactEmail: '',
    },
    fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {}
  );
  settings.siteUrl = String(settings.siteUrl || '').replace(/\/+$/, '');

  const exams = readJsonFolder('exams').map((e) =>
    Object.assign({}, e, {
      keywords: Array.isArray(e.keywords) ? e.keywords.filter(Boolean) : [],
      featured: !!e.featured,
    })
  );
  const examBySlug = new Map(exams.map((e) => [e.slug, e]));

  const papers = [];
  for (const p of readJsonFolder('papers')) {
    const year = toInt(p.year);
    if (!examBySlug.has(p.exam)) {
      warn(p._file + ': exam "' + p.exam + '" does not exist, paper skipped');
      continue;
    }
    if (!year) {
      warn(p._file + ': year is missing, paper skipped');
      continue;
    }
    papers.push(Object.assign({}, p, { year }));
  }

  const notifications = readJsonFolder('notifications').filter((n) => {
    if (n.status === 'draft') return false;
    if (n.exam && !examBySlug.has(n.exam)) {
      warn(n._file + ': exam "' + n.exam + '" does not exist, notification shown without an exam');
      n.exam = '';
    }
    return true;
  });
  notifications.sort((a, b) => String(b.publishedDate || '').localeCompare(String(a.publishedDate || '')));

  const mockTests = [];
  for (const t of readJsonFolder('mock-tests')) {
    if (t.status === 'draft') continue;
    const qs = Array.isArray(t.questions) ? t.questions : [];
    const bad = qs.findIndex(
      (q) =>
        !q ||
        !q.question ||
        !Array.isArray(q.options) ||
        q.options.length !== 4 ||
        q.options.some((o) => !String(o).trim()) ||
        !(toInt(q.correct) >= 1 && toInt(q.correct) <= 4)
    );
    if (!qs.length) {
      warn(t._file + ': no questions, test skipped');
      continue;
    }
    if (bad !== -1) {
      warn(t._file + ': question ' + (bad + 1) + ' needs text, 4 options and a correct option from 1 to 4. Test skipped');
      continue;
    }
    if (t.exam && !examBySlug.has(t.exam)) {
      warn(t._file + ': exam "' + t.exam + '" does not exist, test shown without an exam');
      t.exam = '';
    }
    mockTests.push(
      Object.assign({}, t, {
        durationMinutes: Number(t.durationMinutes) > 0 ? Number(t.durationMinutes) : 30,
        totalMarks: Number(t.totalMarks) > 0 ? Number(t.totalMarks) : qs.length,
        negativeMarking: Number(t.negativeMarking) > 0 ? Number(t.negativeMarking) : 0,
        questions: qs.map((q) => ({
          question: String(q.question),
          options: q.options.map(String),
          correct: toInt(q.correct) - 1,
          explanation: q.explanation ? String(q.explanation) : '',
        })),
      })
    );
  }

  return { settings, exams, examBySlug, papers, notifications, mockTests, pages: readPages(), warnings };
}

module.exports = { ROOT, CONTENT, EXAM_CATEGORIES, NOTIFICATION_CATEGORIES, loadContent, readJsonFolder };
