'use strict';
/*
 * Bulk import from a spreadsheet saved as CSV.
 *
 *   npm run import:papers -- templates/papers.csv
 *   npm run import:questions -- my-test-slug templates/questions.csv --title "SSC CGL practice test 1" --exam ssc-cgl-previous-year-papers
 *
 * Papers CSV columns:     exam, year, shift, language, officialLink
 * Questions CSV columns:  question, optionA, optionB, optionC, optionD, correct, explanation
 *
 * See README-ADMIN.md for the step-by-step guide.
 */
const fs = require('fs');
const path = require('path');
const { CONTENT, readJsonFolder } = require('../lib/content');

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r, i) => {
    const o = { _line: i + 2 };
    head.forEach((h, k) => { o[h] = (r[k] || '').trim(); });
    return o;
  });
}

function args(list) {
  const flags = {}, rest = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].startsWith('--')) {
      const key = list[i].slice(2);
      if (['overwrite'].includes(key)) flags[key] = true;
      else flags[key] = list[++i];
    } else rest.push(list[i]);
  }
  return { flags, rest };
}

function readCsv(file) {
  if (!file || !fs.existsSync(file)) {
    console.error('Cannot find the CSV file: ' + file);
    process.exit(1);
  }
  return parseCsv(fs.readFileSync(file, 'utf8'));
}

function writeJson(rel, data) {
  const file = path.join(CONTENT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

function importPapers(file, flags) {
  const rows = readCsv(file);
  const exams = readJsonFolder('exams');
  const find = (name) => {
    const n = String(name).trim().toLowerCase();
    return exams.find((e) => e.slug === n || String(e.shortName).toLowerCase() === n || String(e.name).toLowerCase() === n || slugify(e.shortName) === slugify(n));
  };
  let added = 0, skipped = 0;
  const errors = [];
  rows.forEach((r) => {
    const exam = find(r.exam);
    const year = parseInt(r.year, 10);
    if (!exam) return errors.push('line ' + r._line + ': exam "' + r.exam + '" not found. Use the exam short name or its web address name.');
    if (!(year >= 1950 && year <= 2100)) return errors.push('line ' + r._line + ': year "' + r.year + '" is not a valid year.');
    if (!/^https?:\/\//i.test(r.officiallink || '')) return errors.push('line ' + r._line + ': officialLink must start with https://');
    const shift = r.shift || 'Single shift';
    const name = 'papers/' + exam.slug + '-' + year + '-' + slugify(shift) + '.json';
    if (fs.existsSync(path.join(CONTENT, name)) && !flags.overwrite) { skipped++; return; }
    writeJson(name, { exam: exam.slug, year, shift, language: r.language || 'English, Hindi', officialLink: r.officiallink, sample: false });
    added++;
  });
  console.log('Papers: ' + added + ' added, ' + skipped + ' already existed' + (skipped ? ' (use --overwrite to replace them)' : '') + ', ' + errors.length + ' problem(s).');
  errors.forEach((e) => console.log('  - ' + e));
  process.exitCode = errors.length ? 1 : 0;
}

function importQuestions(slug, file, flags) {
  if (!slug) { console.error('Give the mock test name, e.g. npm run import:questions -- my-test questions.csv'); process.exit(1); }
  const rows = readCsv(file);
  const rel = 'mock-tests/' + slugify(slug) + '.json';
  const full = path.join(CONTENT, rel);
  let test;
  if (fs.existsSync(full)) test = JSON.parse(fs.readFileSync(full, 'utf8'));
  else {
    test = {
      title: flags.title || slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
      exam: flags.exam || '',
      description: '',
      durationMinutes: Number(flags.minutes) || 30,
      totalMarks: Number(flags.marks) || 0,
      negativeMarking: flags.negative !== undefined ? Number(flags.negative) : 0,
      status: 'draft',
      sample: false,
      questions: [],
    };
    console.log('Creating new mock test "' + test.title + '" as a draft.');
  }
  const seen = new Set(test.questions.map((q) => q.question.trim().toLowerCase()));
  let added = 0, dup = 0;
  const errors = [];
  rows.forEach((r) => {
    const options = [r.optiona, r.optionb, r.optionc, r.optiond];
    let correct = String(r.correct || '').trim().toUpperCase();
    correct = /^[A-D]$/.test(correct) ? correct.charCodeAt(0) - 64 : parseInt(correct, 10);
    if (!r.question) return errors.push('line ' + r._line + ': question is empty.');
    if (options.some((o) => !o)) return errors.push('line ' + r._line + ': all four options (optionA to optionD) are needed.');
    if (!(correct >= 1 && correct <= 4)) return errors.push('line ' + r._line + ': correct must be A, B, C, D or 1 to 4.');
    if (seen.has(r.question.toLowerCase())) { dup++; return; }
    seen.add(r.question.toLowerCase());
    test.questions.push({ question: r.question, options, correct, explanation: r.explanation || '' });
    added++;
  });
  if (!test.totalMarks) test.totalMarks = test.questions.length;
  writeJson(rel, test);
  console.log('Questions: ' + added + ' added, ' + dup + ' skipped as duplicates, ' + errors.length + ' problem(s). The test now has ' + test.questions.length + ' questions.');
  errors.forEach((e) => console.log('  - ' + e));
  process.exitCode = errors.length ? 1 : 0;
}

const { flags, rest } = args(process.argv.slice(2));
const kind = rest[0];
if (kind === 'papers') importPapers(rest[1], flags);
else if (kind === 'questions') importQuestions(rest[1], rest[2], flags);
else {
  console.log('Usage:\n  npm run import:papers -- file.csv [--overwrite]\n  npm run import:questions -- test-name file.csv [--title "..."] [--exam exam-slug] [--minutes 30] [--marks 50] [--negative 0.25]');
  process.exitCode = 1;
}
