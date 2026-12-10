/* PrevPapers — search page. Fuse.js runs in the browser over /search-index.json,
   so there is no server and no database. */
(function () {
  'use strict';

  var out = document.getElementById('results');
  var meta = document.getElementById('results-meta');
  var form = document.getElementById('search-form');
  if (!out || !form) return;

  var params = new URLSearchParams(location.search);
  var q = (params.get('q') || '').trim();
  var year = (params.get('year') || '').trim();

  form.q.value = q;
  if (year) form.year.value = year;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function strip(exam, range) {
    var box = el('div', 'strip-box');
    var s = el('span', 'strip');
    s.setAttribute('role', 'img');
    var has = {};
    exam.years.forEach(function (y) { has[y] = true; });
    var listed = [];
    for (var y = range[0]; y <= range[1]; y++) {
      var dot = document.createElement('i');
      if (has[y]) {
        dot.className = 'on';
        listed.push(y);
      }
      s.appendChild(dot);
    }
    s.setAttribute('aria-label', listed.length ? 'Papers listed for ' + listed.join(', ') : 'No papers listed yet');
    box.appendChild(s);
    var ends = el('div', 'strip-ends');
    ends.setAttribute('aria-hidden', 'true');
    ends.appendChild(el('span', null, String(range[0])));
    ends.appendChild(el('span', null, String(range[1])));
    box.appendChild(ends);
    return box;
  }

  function card(exam, index, wantedYear) {
    var c = el('article', 'exam-card');
    var h = el('h3');
    var a = el('a', null, exam.shortName);
    a.href = '/exams/' + exam.slug + '/';
    h.appendChild(a);
    c.appendChild(h);
    c.appendChild(el('p', 'body', exam.name + ' · ' + exam.conductingBody));
    var count = exam.paperCount === 1 ? '1 paper' : exam.paperCount + ' papers';
    if (exam.paperCount) {
      count += exam.minYear === exam.maxYear ? ' (' + exam.minYear + ')' : ' (' + exam.minYear + '–' + exam.maxYear + ')';
    }
    c.appendChild(el('p', 'count', count));
    if (wantedYear) {
      var papers = exam.papers[wantedYear] || [];
      var direct = el('div', 'direct');
      if (papers.length) {
        papers.forEach(function (p) {
          var link = el('a', 'btn btn-sm', 'Open ' + wantedYear + (p.shift ? ' ' + p.shift : '') + ' paper');
          link.href = p.link;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          direct.appendChild(link);
        });
      } else {
        direct.appendChild(el('span', 'muted small', 'No ' + wantedYear + ' paper listed yet'));
      }
      c.appendChild(direct);
    }
    c.appendChild(strip(exam, index.range));
    return c;
  }

  var index;

  fetch('/search-index.json')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      index = data;

      // "ssc cgl 2023" works too: a listed year in the text acts as the year filter.
      var text = q;
      var wantedYear = year;
      if (!wantedYear) {
        var m = text.match(/\b(19|20)\d{2}\b/);
        if (m && data.years.indexOf(parseInt(m[0], 10)) !== -1) {
          wantedYear = m[0];
          text = text.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
        }
      }

      var found;
      if (text) {
        var fuse = new Fuse(data.exams, {
          keys: [
            { name: 'shortName', weight: 0.4 },
            { name: 'name', weight: 0.3 },
            { name: 'keywords', weight: 0.2 },
            { name: 'conductingBody', weight: 0.05 },
            { name: 'category', weight: 0.05 },
          ],
          threshold: 0.35,
          ignoreLocation: true,
          minMatchCharLength: 2,
        });
        found = fuse.search(text).map(function (r) { return r.item; });
      } else {
        found = data.exams.slice();
      }
      if (wantedYear && !text) {
        found = found.filter(function (e) { return e.papers[wantedYear]; });
      }

      out.textContent = '';
      var label = [];
      if (text) label.push('“' + text + '”');
      if (wantedYear) label.push('year ' + wantedYear);
      var summary = found.length + (found.length === 1 ? ' exam' : ' exams');
      meta.textContent = label.length ? summary + ' for ' + label.join(', ') : summary + ' listed';

      if (!found.length) {
        var empty = el('div', 'empty');
        empty.appendChild(el('p', null, 'No exam matches that search.'));
        var tip = el('p', 'muted');
        tip.appendChild(document.createTextNode('Try the short name, like CGL or NTPC, or '));
        var all = el('a', null, 'browse all exams');
        all.href = '/exams/';
        tip.appendChild(all);
        tip.appendChild(document.createTextNode('.'));
        empty.appendChild(tip);
        out.appendChild(empty);
        return;
      }
      var grid = el('div', 'grid');
      found.forEach(function (e) { grid.appendChild(card(e, data, wantedYear)); });
      out.appendChild(grid);
    })
    .catch(function () {
      meta.textContent = '';
      out.textContent = '';
      var err = el('div', 'empty');
      err.appendChild(el('p', null, 'Search could not load. Check your connection and reload, or '));
      var all = el('a', null, 'browse all exams');
      all.href = '/exams/';
      err.firstChild.appendChild(all);
      err.firstChild.appendChild(document.createTextNode('.'));
      out.appendChild(err);
    });
})();
