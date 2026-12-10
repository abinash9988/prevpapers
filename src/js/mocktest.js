/* PrevPapers — mock test engine. Runs fully in the browser.
   Attempts are saved in localStorage; nothing is sent to a server. */
(function () {
  'use strict';

  var data = JSON.parse(document.getElementById('test-data').textContent);
  var Q = data.questions;
  var N = Q.length;
  var perQ = data.totalMarks / N;
  var penalty = data.negativeMarking * perQ;
  var RUN_KEY = 'pp-run-' + data.slug;
  var ATT_KEY = 'pp-attempts';
  var LETTERS = ['A', 'B', 'C', 'D'];

  function $(id) { return document.getElementById(id); }
  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function drop(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function num(x) { return Number(x.toFixed(2)); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function clock(sec) { return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60); }
  function spoken(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m ? m + ' min ' : '') + s + ' sec';
  }
  function show(id) {
    ['start', 'runner', 'result'].forEach(function (s) { $(s).hidden = s !== id; });
    window.scrollTo(0, 0);
    if (window.ppAds) window.ppAds.load($(id));
  }

  var state = null;
  var timerId = null;

  function fresh() {
    var answers = [], marked = [], visited = [];
    for (var i = 0; i < N; i++) { answers.push(null); marked.push(false); visited.push(false); }
    return {
      startedAt: Date.now(),
      endAt: Date.now() + data.durationMinutes * 60000,
      current: 0,
      answers: answers,
      marked: marked,
      visited: visited,
    };
  }

  function save() { write(RUN_KEY, state); }

  /* ---------- Start screen ---------- */
  function showPastAttempts() {
    var all = read(ATT_KEY) || [];
    var mine = all.filter(function (a) { return a.slug === data.slug; }).slice(0, 3);
    var box = $('past');
    if (!mine.length) { box.hidden = true; return; }
    box.hidden = false;
    var list = $('past-list');
    list.textContent = '';
    mine.forEach(function (a) {
      var li = el('li', null, new Date(a.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) +
        ': ' + a.score + ' out of ' + a.total + ' marks, ' + a.accuracy + '% accuracy');
      list.appendChild(li);
    });
  }

  function begin(resume) {
    if (!resume) state = fresh();
    save();
    show('runner');
    $('timer').classList.remove('low');
    tick();
    clearInterval(timerId);
    timerId = setInterval(tick, 500);
    render();
  }

  /* ---------- Timer ---------- */
  var announced = {};
  function tick() {
    var left = Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
    $('timer').textContent = clock(left);
    $('timer').classList.toggle('low', left <= 60);
    if ((left === 300 || left === 60) && !announced[left]) {
      announced[left] = true;
      $('live').textContent = spoken(left) + ' left';
    }
    if (left <= 0) finish(true);
  }

  /* ---------- Question view ---------- */
  function render() {
    var i = state.current;
    var q = Q[i];
    state.visited[i] = true;

    $('q-number').textContent = 'Question ' + (i + 1) + ' of ' + N;
    $('q-marks').textContent = '+' + num(perQ) + (penalty ? ' / −' + num(penalty) : '');
    $('q-text').textContent = q.question;

    var opts = $('options');
    opts.textContent = '';
    q.options.forEach(function (text, k) {
      var label = el('label', 'opt');
      var input = document.createElement('input');
      input.type = 'radio';
      input.name = 'option';
      input.value = String(k);
      input.checked = state.answers[i] === k;
      input.addEventListener('change', function () {
        state.answers[i] = k;
        save();
        paletteUpdate();
        $('clear').disabled = false;
      });
      label.appendChild(input);
      label.appendChild(el('span', 'key', LETTERS[k]));
      label.appendChild(el('span', null, text));
      opts.appendChild(label);
    });

    $('clear').disabled = state.answers[i] === null;
    $('prev').disabled = i === 0;
    $('next').textContent = i === N - 1 ? 'Save answer' : 'Save and next';
    $('mark').textContent = state.marked[i] ? 'Remove review mark' : 'Mark for review';
    $('mark').setAttribute('aria-pressed', state.marked[i] ? 'true' : 'false');
    paletteUpdate();
    save();
  }

  function buildPalette() {
    var grid = $('palette');
    grid.textContent = '';
    for (var i = 0; i < N; i++) {
      (function (idx) {
        var b = el('button', 'pal', String(idx + 1));
        b.type = 'button';
        b.addEventListener('click', function () { state.current = idx; render(); });
        grid.appendChild(b);
      })(i);
    }
  }

  function paletteUpdate() {
    var buttons = $('palette').children;
    for (var i = 0; i < N; i++) {
      var b = buttons[i];
      var cls = 'pal';
      var status = 'not visited';
      if (state.marked[i]) { cls += ' marked'; status = state.answers[i] !== null ? 'answered and marked for review' : 'marked for review'; }
      else if (state.answers[i] !== null) { cls += ' answered'; status = 'answered'; }
      else if (state.visited[i]) { cls += ' seen'; status = 'not answered'; }
      if (i === state.current) cls += ' current';
      b.className = cls;
      b.setAttribute('aria-label', 'Question ' + (i + 1) + ', ' + status);
      if (i === state.current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  }

  /* ---------- Submit ---------- */
  function counts() {
    var answered = 0, marked = 0;
    for (var i = 0; i < N; i++) {
      if (state.answers[i] !== null) answered++;
      if (state.marked[i]) marked++;
    }
    return { answered: answered, left: N - answered, marked: marked };
  }

  function askSubmit() {
    var c = counts();
    var dlg = $('confirm');
    $('confirm-text').textContent =
      c.answered + ' answered, ' + c.left + ' not answered, ' + c.marked + ' marked for review. You cannot change answers after you submit.';
    if (dlg.showModal) dlg.showModal();
    else if (confirm('Submit the test now?')) finish(false);
  }

  function finish(auto) {
    clearInterval(timerId);
    var left = Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
    var used = Math.min(data.durationMinutes * 60, Math.round((Date.now() - state.startedAt) / 1000));
    if (auto) used = data.durationMinutes * 60;
    var correct = 0, wrong = 0, skipped = 0;
    state.answers.forEach(function (a, i) {
      if (a === null) skipped++;
      else if (a === Q[i].correct) correct++;
      else wrong++;
    });
    var score = num(correct * perQ - wrong * penalty);
    var attempted = correct + wrong;
    var accuracy = attempted ? Math.round((correct / attempted) * 100) : 0;
    var result = {
      slug: data.slug,
      title: data.title,
      at: Date.now(),
      score: score,
      total: data.totalMarks,
      correct: correct,
      wrong: wrong,
      skipped: skipped,
      accuracy: accuracy,
      seconds: used,
    };
    var all = read(ATT_KEY) || [];
    all.unshift(result);
    write(ATT_KEY, all.slice(0, 50));
    var answers = state.answers.slice();
    drop(RUN_KEY);
    showResult(result, answers, auto);
  }

  /* ---------- Result and answer review ---------- */
  function showResult(r, answers, auto) {
    $('r-note').textContent = auto ? 'Time is up, so the test was submitted for you.' : '';
    $('r-score').textContent = String(r.score);
    $('r-total').textContent = 'out of ' + r.total + ' marks';
    $('r-correct').textContent = String(r.correct);
    $('r-wrong').textContent = String(r.wrong);
    $('r-skipped').textContent = String(r.skipped);
    $('r-accuracy').textContent = r.accuracy + '%';
    $('r-time').textContent = clock(r.seconds) + ' min';

    var list = $('review');
    list.textContent = '';
    Q.forEach(function (q, i) {
      var a = answers[i];
      var art = el('article', 'review');
      var h = el('h3');
      var st = el('span', 'status ' + (a === null ? 'skip' : a === q.correct ? 'ok' : 'bad'),
        a === null ? 'Not attempted' : a === q.correct ? 'Correct' : 'Wrong');
      h.appendChild(st);
      h.appendChild(document.createTextNode((i + 1) + '. ' + q.question));
      art.appendChild(h);
      var ol = document.createElement('ol');
      q.options.forEach(function (text, k) {
        var li = el('li', k === q.correct ? 'is-correct' : a === k ? 'is-wrong' : '', text);
        if (k === q.correct) li.appendChild(el('span', 'tag', 'Correct answer'));
        if (a === k) li.appendChild(el('span', 'tag', 'Your answer'));
        ol.appendChild(li);
      });
      art.appendChild(ol);
      if (q.explanation) art.appendChild(el('p', 'explain', q.explanation));
      list.appendChild(art);
    });

    show('result');
    var head = $('result-title');
    head.setAttribute('tabindex', '-1');
    head.focus();
  }

  /* ---------- Wire up ---------- */
  buildPalette();
  showPastAttempts();

  $('start-btn').addEventListener('click', function () { announced = {}; begin(false); });
  $('resume-btn').addEventListener('click', function () { begin(true); });
  $('discard-btn').addEventListener('click', function () {
    drop(RUN_KEY);
    $('resume-box').hidden = true;
    $('start-btn').hidden = false;
  });
  $('prev').addEventListener('click', function () { if (state.current > 0) { state.current--; render(); } });
  $('next').addEventListener('click', function () { if (state.current < N - 1) state.current++; render(); });
  $('clear').addEventListener('click', function () { state.answers[state.current] = null; render(); });
  $('mark').addEventListener('click', function () { state.marked[state.current] = !state.marked[state.current]; render(); });
  $('submit').addEventListener('click', askSubmit);
  $('confirm-yes').addEventListener('click', function () { $('confirm').close(); finish(false); });
  $('confirm-no').addEventListener('click', function () { $('confirm').close(); });
  $('retake').addEventListener('click', function () { announced = {}; showPastAttempts(); begin(false); });

  // A test that was in progress when the page closed.
  var saved = read(RUN_KEY);
  if (saved && saved.answers && saved.answers.length === N) {
    state = saved;
    if (state.endAt > Date.now()) {
      $('resume-box').hidden = false;
      $('start-btn').hidden = true;
    } else {
      finish(true);
    }
  }
})();
