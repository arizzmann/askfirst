/* AskFirst UI. All decision logic lives in engine.js (deterministic, testable). */
(function () {
  'use strict';
  var E = window.AskFirstEngine;
  var CAFE_REQUEST = 'Hi, we need a website for the cafe. Modern look, and quick. Menu, a few photos, and the address and timings. Let me know what you need from me.';
  var CAFE_REPLY = '1 is right except make it six pages, I want a page for the events we do. 2, 3, 5 and 6 are right. 4 is fine too. Also can people order online through it?';
  var LS_KEY = 'askfirst-projects-v1';
  var LS_CURRENT = 'askfirst-current-v1';
  var current = null; /* {id,name,analysis,updatedAt} */
  var currentScreen = 'dashboard';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loadProjects() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; }
  }
  /* Full current-project persistence: the whole analysis (12 decisions,
     questions, reply, open items, change log), the edited client message,
     form fields and current screen survive a page reload. Called on every
     state change, not only when a project is finished. */
  function saveCurrent() {
    try {
      if (!current) { localStorage.removeItem(LS_CURRENT); return; }
      localStorage.setItem(LS_CURRENT, JSON.stringify({
        project: current,
        screen: currentScreen,
        clientMessage: $('client-message') ? $('client-message').value : '',
        replyText: $('reply-text') ? $('reply-text').value : '',
        freelancerEditDraft: $('freelancer-edit') ? $('freelancer-edit').value : '',
        redact: $('redact-toggle') ? $('redact-toggle').checked : false
      }));
    } catch (e) { /* storage full/unavailable: app still works this session */ }
  }
  function saveProject() {
    if (!current) { saveCurrent(); return; }
    current.updatedAt = new Date().toISOString();
    var all = loadProjects().filter(function (p) { return p.id !== current.id; });
    all.unshift(current);
    try { localStorage.setItem(LS_KEY, JSON.stringify(all.slice(0, 20))); } catch (e) { /* storage full: app still works */ }
    saveCurrent();
    renderRecent();
  }
  function restoreCurrent() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS_CURRENT) || 'null'); } catch (e) { saved = null; }
    if (!saved || !saved.project || !saved.project.analysis) return false;
    current = saved.project;
    $('project-name').value = current.name || '';
    $('request-text').value = current.analysis.request || '';
    $('reply-text').value = saved.replyText || current.analysis.reply || '';
    $('freelancer-edit').value = saved.freelancerEditDraft || current.freelancerEdit || '';
    $('redact-toggle').checked = !!saved.redact;
    var budgetRadio = document.querySelector('input[name=budget][value="' + (current.analysis.budget === 5 ? 5 : 7) + '"]');
    if (budgetRadio) budgetRadio.checked = true;
    renderAnalysis();
    renderMessage();
    if (saved.clientMessage && current.analysis.applies !== false) $('client-message').value = saved.clientMessage;
    renderBrief();
    show(saved.screen && saved.screen !== 'dashboard' ? saved.screen : 'analysis');
    return true;
  }

  function show(screen) {
    currentScreen = screen;
    ['dashboard', 'analysis', 'message', 'brief'].forEach(function (s) {
      $('screen-' + s).classList.toggle('hidden', s !== screen);
    });
    document.querySelectorAll('.navbtn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-go') === screen);
    });
    window.scrollTo({ top: 0 });
    saveCurrent();
  }
  document.querySelectorAll('.navbtn').forEach(function (b) {
    b.addEventListener('click', function () { show(b.getAttribute('data-go')); });
  });

  function renderMetrics() {
    $('metrics').innerHTML = E.METRIC_TARGETS.map(function (m) {
      return '<li><span>' + esc(m.name) + '</span><strong>' + esc(m.target) + '</strong></li>';
    }).join('');
  }

  function renderRecent() {
    var all = loadProjects();
    if (!all.length) {
      $('recent-list').innerHTML = '<p class="muted">No projects yet. Start one, or try the cafe example.</p>';
      return;
    }
    $('recent-list').innerHTML = all.map(function (p) {
      var settled = p.analysis.decisions.filter(function (d) { return d.state === 'Stated' || d.state === 'Approved'; }).length;
      var stateLine = p.analysis.applies === false ? 'Not a website request: decisions withheld' : settled + ' of 12 settled';
      return '<div class="recent-item"><span><strong>' + esc(p.name || 'Untitled') + '</strong><br>' +
        '<small class="muted">' + esc((p.updatedAt || '').slice(0, 10)) + ' · ' + stateLine + '</small></span>' +
        '<button type="button" data-open="' + esc(p.id) + '">Open</button></div>';
    }).join('');
    $('recent-list').querySelectorAll('[data-open]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = loadProjects().filter(function (x) { return x.id === btn.getAttribute('data-open'); })[0];
        if (!p) return;
        current = p;
        $('project-name').value = p.name || '';
        $('request-text').value = p.analysis.request || '';
        $('reply-text').value = p.analysis.reply || '';
        $('freelancer-edit').value = p.freelancerEdit || '';
        renderAnalysis(); renderMessage(); renderBrief();
        saveProject();
        show('analysis');
      });
    });
  }

  function renderAnalysis() {
    if (!current) return;
    var a = current.analysis;
    $('analysis-result').classList.remove('hidden');
    var highlighted = esc(a.request);
    a.vagueTerms.forEach(function (t) {
      highlighted = highlighted.replace(new RegExp('\\b(' + t + ')\\b', 'i'), '<mark>$1</mark>');
    });
    $('original-quote').innerHTML = highlighted;
    $('vague-line').textContent = a.vagueTerms.length
      ? 'Vague terms highlighted: ' + a.vagueTerms.join(', ') + '. Each one is a guess waiting to happen, so the questions below pin them down.'
      : 'No vague terms spotted.';
    var typeInfo = (typeof a.applies === 'boolean')
      ? { applies: a.applies, banner: a.banner }
      : E.detectRequestType(a.request);
    var bannerEl = $('request-type-banner');
    if (bannerEl) {
      bannerEl.textContent = typeInfo.applies ? '' : (typeInfo.banner || E.NON_WEBSITE_BANNER);
      bannerEl.classList.toggle('hidden', !!typeInfo.applies);
    }
    $('decisions-heading').textContent = typeInfo.applies ? 'The 12 decisions' : 'The 12 decisions: not applicable to this request';
    $('btn-to-message').disabled = !typeInfo.applies;
    $('btn-to-message').textContent = typeInfo.applies ? 'Build the client message' : 'Client message withheld for non-website requests';
    if (!typeInfo.applies) {
      $('decisions').innerHTML = '<article class="decision"><h3>Withheld</h3>' +
        '<p class="value">No website decisions are shown for this request.</p>' +
        '<p class="muted">Pages, domain, hosting and the other website decisions do not apply here, so AskFirst does not ask about them and generates no client message.</p></article>';
      return;
    }
    $('decisions').innerHTML = a.decisions.map(function (d) {
      return '<article class="decision"><h3>' + esc(d.name) + '</h3>' +
        '<span class="badge b-' + esc(d.state) + '">' + esc(d.state) + '</span>' +
        (d.questionNumber ? ' <span class="muted">Question ' + d.questionNumber + '</span>' : '') +
        '<p class="value">' + esc(d.value) + '</p>' +
        (d.correctedFrom ? '<p class="muted">Corrected from: ' + esc(d.correctedFrom) + '</p>' : '') +
        (d.clientCorrection ? '<p class="quote">Client correction (unconfirmed, not approved): "' + esc(d.clientCorrection) + '"</p>' : '') +
        (d.quote ? '<p class="quote">Client said: "' + esc(d.quote) + '"</p>' : '') +
        (d.evidence ? '<p class="quote">Approval evidence: "' + esc(d.evidence) + '"</p>' : '') +
        '<p class="muted">If this is wrong: ' + esc(d.costIfWrong) + '</p>' +
        '<p class="muted">' + (d.state === 'Stated' || d.state === 'Approved'
          ? 'Settled. No clarification needed.'
          : d.clarificationNeeded || d.questionNumber
            ? 'Clarification needed: asked in the client message.'
            : 'Not asked this round (question budget). Stays unconfirmed.') + '</p>' +
        (d.needsReview ? '<p class="error">Flagged for your review. Not auto-approved.</p>' : '') +
        '</article>';
    }).join('');
  }

  function renderMessage() {
    if (!current) return;
    var gated = current.analysis.applies === false;
    var note = $('message-withheld');
    if (note) {
      note.textContent = gated ? E.NON_WEBSITE_WITHHELD : '';
      note.classList.toggle('hidden', !gated);
    }
    $('client-message').disabled = gated;
    $('btn-copy-message').disabled = gated;
    $('reply-text').disabled = gated;
    $('btn-parse').disabled = gated;
    $('btn-cafe-reply').disabled = gated;
    if (gated) { $('client-message').value = ''; current.clientMessage = ''; return; }
    /* Keep the freelancer's edited message; only regenerate when there is
       no saved edit for this project. */
    $('client-message').value = current.clientMessage || E.buildMessage(current.analysis);
  }

  function renderBrief() {
    if (!current) return;
    var a = current.analysis;
    var gated = a.applies === false;
    var settled = gated ? 0 : a.decisions.filter(function (d) { return d.state === 'Stated' || d.state === 'Approved'; }).length;
    var waiting = gated ? 0 : a.decisions.filter(function (d) { return d.state === 'Waiting'; }).length;
    var open = gated ? 0 : a.decisions.length - settled;
    $('brief-summary').innerHTML = (gated ? '<p class="banner">' + esc(a.banner || E.NON_WEBSITE_BANNER) + '</p>' : '') +
      '<div class="summary-grid">' +
      '<div><strong>Settled ' + settled + ' of 12</strong></div>' +
      '<div><strong>Still open ' + open + '</strong><small>of which waiting on the client: ' + waiting + '</small></div>' +
      '<div><strong>New items ' + a.openItems.length + '</strong></div></div>' +
      (!a.reply ? '<p class="muted">Provisional brief: no client reply yet, so nothing inferred is agreed.</p>' : '');
    $('brief-text').value = E.buildBrief(current, a, {
      redact: $('redact-toggle').checked,
      freelancerEdit: current.freelancerEdit || ''
    });
  }

  function analyse() {
    var request = $('request-text').value.trim();
    if (!request) {
      $('analyse-error').textContent = 'Paste the client request first.';
      return;
    }
    $('analyse-error').textContent = '';
    var budget = Number(document.querySelector('input[name=budget]:checked').value);
    current = {
      id: 'p' + Date.now(),
      name: $('project-name').value.trim() || 'Untitled project',
      analysis: E.analyseRequest(request, budget),
      freelancerEdit: '',
      clientMessage: ''
    };
    E.markMessageSent(current.analysis);
    renderAnalysis(); renderMessage(); renderBrief();
    saveProject();
  }

  $('btn-analyse').addEventListener('click', analyse);
  $('btn-new').addEventListener('click', function () {
    current = null;
    $('project-name').value = ''; $('request-text').value = ''; $('reply-text').value = '';
    $('client-message').value = ''; $('freelancer-edit').value = '';
    $('analysis-result').classList.add('hidden');
    saveCurrent();
    show('analysis');
  });
  $('btn-cafe').addEventListener('click', function () {
    $('project-name').value = 'Cafe website';
    $('request-text').value = CAFE_REQUEST;
    show('analysis');
    analyse();
  });
  $('btn-to-message').addEventListener('click', function () { renderMessage(); show('message'); });
  $('btn-cafe-reply').addEventListener('click', function () { $('reply-text').value = CAFE_REPLY; saveCurrent(); });

  function copyText(text, noteEl) {
    function done() { noteEl.textContent = 'Copied.'; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { noteEl.textContent = 'Select the text and copy manually.'; });
    } else {
      noteEl.textContent = 'Select the text and copy manually.';
    }
  }
  $('btn-copy-message').addEventListener('click', function () {
    copyText($('client-message').value, $('copy-note'));
  });
  $('btn-copy-brief').addEventListener('click', function () {
    copyText($('brief-text').value, $('brief-note'));
  });

  $('btn-parse').addEventListener('click', function () {
    if (!current) { $('parse-result').innerHTML = '<p class="error">Analyse a request first.</p>'; return; }
    if (current.analysis.applies === false) { $('parse-result').innerHTML = '<p class="error">' + esc(E.NON_WEBSITE_WITHHELD) + '</p>'; return; }
    var r = E.parseReply(current.analysis, $('reply-text').value);
    saveProject(); renderAnalysis(); renderBrief();
    var name = function (id) { return E.decisionById(current.analysis, id).name; };
    $('parse-result').innerHTML =
      '<p><strong>Approved:</strong> ' + (r.approved.length ? r.approved.map(name).join(', ') : 'none') + '</p>' +
      '<p><strong>Corrected:</strong> ' + (r.corrected.length ? r.corrected.map(name).join(', ') : 'none') + '</p>' +
      '<p><strong>Still waiting:</strong> ' + (r.stillWaiting.length ? r.stillWaiting.map(name).join(', ') : 'none') + '</p>' +
      '<p><strong>New open items:</strong> ' + (r.newOpenItems.length ? esc(r.newOpenItems.join(' · ')) : 'none') + '</p>' +
      (r.needsReview.length ? '<p class="error">Flagged for your review, not auto-approved: ' + esc(r.needsReview.join(', ')) + '</p>' : '') +
      '<div class="row"><button type="button" class="primary" id="btn-to-brief">See the brief</button></div>';
    $('btn-to-brief').addEventListener('click', function () { renderBrief(); show('brief'); });
  });

  $('redact-toggle').addEventListener('change', function () { renderBrief(); saveCurrent(); });
  $('btn-apply-edit').addEventListener('click', function () {
    if (!current) return;
    current.freelancerEdit = $('freelancer-edit').value.trim();
    current.analysis.changeLog.push({ at: new Date().toISOString(), who: 'Freelancer', what: 'Freelancer edit added (not client-approved).' });
    saveProject(); renderBrief();
    $('brief-note').textContent = 'Edit added and labelled as yours.';
  });
  $('btn-export').addEventListener('click', function () {
    if (!current) return;
    var blob = new Blob([$('brief-text').value], { type: 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'askfirst-brief.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('btn-delete-project').addEventListener('click', function () {
    if (!current) return;
    var all = loadProjects().filter(function (p) { return p.id !== current.id; });
    localStorage.setItem(LS_KEY, JSON.stringify(all));
    current = null;
    saveCurrent();
    renderRecent();
    show('dashboard');
  });
  $('btn-delete-all').addEventListener('click', function () {
    localStorage.removeItem(LS_KEY);
    current = null;
    saveCurrent();
    renderRecent();
  });

  /* Persist on every edit, so a refresh mid-work loses nothing. */
  ['project-name', 'request-text', 'reply-text', 'freelancer-edit'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      if (current && id === 'project-name') current.name = $('project-name').value;
      saveCurrent();
    });
  });
  $('client-message').addEventListener('input', function () {
    if (current) current.clientMessage = $('client-message').value;
    saveCurrent();
  });
  document.querySelectorAll('input[name=budget]').forEach(function (r) {
    r.addEventListener('change', saveCurrent);
  });

  var themeBtn=$('theme-toggle');
  function setTheme(t){document.documentElement.dataset.theme=t;localStorage.setItem('askfirst-theme',t);themeBtn.textContent=t==='dark'?'☀':'☾';themeBtn.setAttribute('aria-label',t==='dark'?'Switch to light theme':'Switch to dark theme');}
  setTheme(localStorage.getItem('askfirst-theme')||'light');
  themeBtn.addEventListener('click',function(){setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');});
  renderMetrics();
  renderRecent();
  if (!restoreCurrent()) show('dashboard');
})();
