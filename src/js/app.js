/* PrevPapers — shared behaviour: theme, "coming soon" dialog, cookie consent,
   ad loading and "Closed" badges. No dependencies. */
(function () {
  'use strict';

  var root = document.documentElement;

  function get(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  function set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {}
  }

  /* ---------- Theme ---------- */
  var themeBtn = document.getElementById('theme-toggle');
  function syncThemeButton() {
    if (themeBtn) themeBtn.setAttribute('aria-pressed', root.getAttribute('data-theme') === 'dark' ? 'true' : 'false');
  }
  if (themeBtn) {
    syncThemeButton();
    themeBtn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      set('pp-theme', next);
      syncThemeButton();
    });
  }

  /* ---------- Login and sign up: coming soon ---------- */
  var soon = document.getElementById('soon-dialog');
  document.querySelectorAll('[data-soon]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (soon && soon.showModal) soon.showModal();
      else alert('Accounts are coming soon. You can use every feature without one.');
    });
  });
  if (soon) {
    var closeSoon = soon.querySelector('[data-close]');
    if (closeSoon) closeSoon.addEventListener('click', function () { soon.close(); });
  }

  /* ---------- Advertising, only after the visitor accepts ---------- */
  var client = document.body.getAttribute('data-adsense') || '';
  var adsReady = false;

  window.ppAds = {
    // Call with a container to load ads that were hidden until now.
    load: function (scope) {
      if (!adsReady) return;
      (scope || document).querySelectorAll('ins.adsbygoogle:not([data-pp-loaded])').forEach(function (el) {
        if (el.offsetParent === null) return; // still hidden, load later
        el.setAttribute('data-pp-loaded', '1');
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch (e) {}
      });
    },
  };

  function enableAds() {
    if (!client || adsReady) return;
    adsReady = true;
    var s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(client);
    document.head.appendChild(s);
    window.ppAds.load();
  }

  var consent = get('pp-consent');
  var banner = document.getElementById('consent');
  if (consent === 'granted') enableAds();
  if (banner && !consent) {
    banner.hidden = false;
    banner.addEventListener('click', function (e) {
      var choice = e.target.getAttribute && e.target.getAttribute('data-consent');
      if (!choice) return;
      set('pp-consent', choice === 'accept' ? 'granted' : 'denied');
      banner.hidden = true;
      if (choice === 'accept') enableAds();
    });
  }

  /* ---------- Mock test list: your recent attempts ---------- */
  var attemptsBox = document.getElementById('attempts-box');
  if (attemptsBox) {
    var saved = [];
    try {
      saved = JSON.parse(localStorage.getItem('pp-attempts')) || [];
    } catch (e) {}
    if (saved.length) {
      var ul = document.getElementById('attempts');
      saved.slice(0, 8).forEach(function (a) {
        var li = document.createElement('li');
        var link = document.createElement('a');
        link.className = 'title';
        link.href = '/mock-tests/' + encodeURIComponent(a.slug) + '/';
        link.textContent = a.title;
        var meta = document.createElement('div');
        meta.className = 'meta';
        var when = new Date(a.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
        [when, 'Score ' + a.score + ' of ' + a.total, a.accuracy + '% accuracy'].forEach(function (t) {
          var s = document.createElement('span');
          s.textContent = t;
          meta.appendChild(s);
        });
        li.appendChild(link);
        li.appendChild(meta);
        ul.appendChild(li);
      });
      attemptsBox.hidden = false;
    }
  }

  /* ---------- Notifications: filter by exam and type ---------- */
  var filters = document.getElementById('notif-filters');
  if (filters) {
    filters.hidden = false;
    var fExam = document.getElementById('f-exam');
    var fCat = document.getElementById('f-cat');
    var items = document.querySelectorAll('#notif-list li');
    var none = document.getElementById('notif-empty');
    var apply = function () {
      var shown = 0;
      items.forEach(function (li) {
        var ok =
          (!fExam.value || li.getAttribute('data-exam') === fExam.value) &&
          (!fCat.value || li.getAttribute('data-category') === fCat.value);
        li.hidden = !ok;
        if (ok) shown++;
      });
      none.hidden = shown !== 0;
    };
    fExam.addEventListener('change', apply);
    fCat.addEventListener('change', apply);
  }

  /* ---------- Closed badges for past last dates ---------- */
  var d = new Date();
  var today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  document.querySelectorAll('[data-last-date]').forEach(function (el) {
    var last = el.getAttribute('data-last-date');
    if (last && last < today) {
      var badge = document.createElement('span');
      badge.className = 'badge badge-closed';
      badge.textContent = 'Closed';
      el.appendChild(document.createTextNode(' '));
      el.appendChild(badge);
    }
  });
})();
