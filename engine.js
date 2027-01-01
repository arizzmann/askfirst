/* AskFirst deterministic decision engine.
   No live LLM call. Rules first: nothing is Approved without explicit
   client evidence in the reply text. Silence is never approval. */
(function (global) {
  'use strict';

  var STATES = ['Stated', 'Inferred', 'Waiting', 'Approved', 'Reopened', 'Unresolved'];

  var DECISIONS = [
    { id: 'pages', name: 'Number of pages', impact: 100, costIfWrong: 'High: page count drives design, content and price.',
      defaultValue: 'Five pages', question: 'I understood five pages. Is that correct?',
      keywords: ['page', 'pages'] },
    { id: 'content', name: 'Content and photo ownership', impact: 95, costIfWrong: 'High: work stalls if nobody owns text and photos.',
      defaultValue: 'You provide the text and photos; I place and format them',
      question: 'You will provide the text and photos, and I will place and format them. Is that correct?',
      keywords: ['content', 'photo', 'photos', 'text', 'images'] },
    { id: 'deadline', name: 'Deadline and what starts the clock', impact: 90, costIfWrong: 'High: a vague date becomes a missed promise.',
      defaultValue: 'Two weeks from receiving all content and photos',
      question: 'The deadline is two weeks from when I receive all content and photos. Is that correct?',
      keywords: ['deadline', 'date', 'timeline', 'weeks', 'launch date'] },
    { id: 'revisions', name: 'Revision limits', impact: 85, costIfWrong: 'Medium-high: unlimited revisions quietly eat the whole fee.',
      defaultValue: 'Two revision rounds included',
      question: 'Two revision rounds are included. Is that correct?',
      keywords: ['revision', 'revisions', 'changes', 'rounds'] },
    { id: 'hosting', name: 'Hosting and domain', impact: 80, costIfWrong: 'Medium-high: launch blocks if nobody owns domain or hosting.',
      defaultValue: 'You own the domain and hosting account; I set the site up on it',
      question: 'You own the domain and hosting account, and I set the site up on it. Is that correct?',
      keywords: ['domain', 'hosting', 'host'] },
    { id: 'handover', name: 'Handover and file ownership', impact: 75, costIfWrong: 'Medium: file ownership disputes surface at the end, when trust is lowest.',
      defaultValue: 'You receive the final site files and content at handover',
      question: 'At handover you receive the final site files and content. Is that correct?',
      keywords: ['files', 'handover', 'ownership', 'source'] },
    { id: 'payment', name: 'Payment terms', impact: 70, costIfWrong: 'High: unclear payment terms are the classic freelancer trap.',
      defaultValue: '50% advance to start, 50% on launch',
      question: 'Payment is 50% advance to start and 50% on launch. Is that correct?',
      keywords: ['payment', 'pay', 'advance', 'price', 'fee', 'budget'] },
    { id: 'done', name: 'Definition of done', impact: 65, costIfWrong: 'Medium-high: without a finish line, done keeps moving.',
      defaultValue: 'Done means the agreed pages are live, checked on mobile and desktop, with contact details working',
      question: 'Done means the agreed pages are live and checked on mobile and desktop. Is that correct?',
      keywords: ['done', 'finished', 'complete', 'launch'] },
    { id: 'scope', name: 'What happens if scope grows', impact: 60, costIfWrong: 'Medium-high: extra features added free become the real project.',
      defaultValue: 'Anything beyond the agreed pages is quoted separately before I build it',
      question: 'Anything beyond the agreed pages is quoted separately before I build it. Is that correct?',
      keywords: ['scope', 'extra', 'additional features'] },
    { id: 'approval', name: 'Approval contact', impact: 55, costIfWrong: 'Medium: approvals from the wrong person do not settle anything.',
      defaultValue: 'One named person approves each stage',
      question: 'One named person from your side approves each stage. Who is that?',
      keywords: ['approve', 'approval', 'contact person'] },
    { id: 'browsers', name: 'Browser and device support', impact: 50, costIfWrong: 'Medium: unsupported devices mean rework after launch.',
      defaultValue: 'Latest Chrome, Safari, Edge and Firefox, plus mobile',
      question: 'I will check the latest Chrome, Safari, Edge and Firefox, plus mobile. Is that correct?',
      keywords: ['browser', 'chrome', 'safari', 'mobile', 'devices'] },
    { id: 'accessibility', name: 'Accessibility', impact: 45, costIfWrong: 'Medium: retrofitting accessibility costs more than building it in.',
      defaultValue: 'Readable contrast, keyboard navigation and alt text on images',
      question: 'I will include readable contrast, keyboard navigation and alt text. Is that correct?',
      keywords: ['accessibility', 'accessible', 'wcag', 'screen reader'] }
  ];

  var VAGUE_TERMS = ['modern', 'simple', 'quickly', 'quick', 'asap', 'soon', 'affordable', 'cheap',
    'user-friendly', 'user friendly', 'clean', 'professional', 'stunning', 'best', 'fast', 'easy', 'minimal'];

  var NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  var WORD_FOR = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'eleven', 12: 'twelve' };

  function numVal(tok) {
    if (!tok) return null;
    tok = String(tok).toLowerCase();
    if (/^\d+$/.test(tok)) return parseInt(tok, 10);
    return NUMBER_WORDS[tok] || null;
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function findVagueTerms(text) {
    var lower = ' ' + String(text || '').toLowerCase() + ' ';
    return VAGUE_TERMS.filter(function (t) {
      return lower.indexOf(' ' + t + ' ') > -1 || lower.indexOf(' ' + t + ',') > -1 ||
             lower.indexOf(' ' + t + '.') > -1;
    });
  }

  function sentenceWith(text, regex) {
    var parts = String(text || '').split(/(?<=[.!?])\s+|\n+/);
    for (var i = 0; i < parts.length; i++) if (regex.test(parts[i])) return parts[i].trim();
    return '';
  }

  /* Extraction: only explicit statements become Stated, with a quote. */
  function extract(id, text) {
    var t = String(text || ''), lower = t.toLowerCase(), m;
    switch (id) {
      case 'pages':
        m = lower.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[-\s]?pages?\b/);
        if (m) return { value: cap(WORD_FOR[numVal(m[1])] || m[1]) + ' pages', quote: sentenceWith(t, /pages?/i) };
        return null;
      case 'content':
        if (/\b(i|we)('| wi)?ll provide (the )?(content|photos|text|images)/.test(lower) ||
            /\b(content|photos|text|images) (are|is) (ready|with us|provided)/.test(lower) ||
            /\bwe have (the )?(photos|content|text)\b/.test(lower))
          return { value: 'Client provides content and photos', quote: sentenceWith(t, /provide|photos|content/i) };
        if (/\byou (write|take|provide|create) (the )?(content|photos|text)\b/.test(lower))
          return { value: 'Freelancer creates content and photos', quote: sentenceWith(t, /content|photos/i) };
        return null;
      case 'deadline':
        m = lower.match(/\b(?:in|within) (\d+|one|two|three|four|five|six) (days?|weeks?|months?)\b/);
        if (m) return { value: 'Within ' + m[1] + ' ' + m[2], quote: sentenceWith(t, /within|weeks?|days?/i) };
        m = t.match(/\bby (\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?: \d{4})?)/i);
        if (m) return { value: 'By ' + m[1], quote: sentenceWith(t, /\bby\b/i) };
        return null;
      case 'done':
        if (/\bdone (when|means)\b/.test(lower) || /\bfinished when\b/.test(lower))
          return { value: sentenceWith(t, /done|finished/i), quote: sentenceWith(t, /done|finished/i) };
        return null;
      case 'revisions':
        m = lower.match(/\b(\d+|one|two|three|four|five) (revision|revisions|rounds? of (changes|revisions))\b/);
        if (m) return { value: cap(WORD_FOR[numVal(m[1])] || m[1]) + ' revision rounds included', quote: sentenceWith(t, /revision/i) };
        if (/\bunlimited revisions\b/.test(lower))
          return { value: 'Unlimited revisions (client stated)', quote: sentenceWith(t, /unlimited/i) };
        return null;
      case 'hosting':
        if (/\b(we|i) (already )?(have|own) (a |the )?(domain|hosting)\b/.test(lower))
          return { value: 'Client already owns domain/hosting', quote: sentenceWith(t, /domain|hosting/i) };
        if (/\b(buy|register|arrange) (the |a )?(domain|hosting)\b/.test(lower))
          return { value: 'Freelancer to arrange domain/hosting', quote: sentenceWith(t, /domain|hosting/i) };
        return null;
      case 'browsers':
        if (/\b(chrome|safari|firefox|edge)\b/.test(lower) && /\b(support|work|check|test)\b/.test(lower))
          return { value: sentenceWith(t, /chrome|safari|firefox|edge/i), quote: sentenceWith(t, /chrome|safari|firefox|edge/i) };
        return null;
      case 'accessibility':
        if (/\b(accessib|wcag|screen reader|keyboard navigation)\b/.test(lower))
          return { value: 'Accessibility explicitly requested', quote: sentenceWith(t, /accessib|wcag/i) };
        return null;
      case 'handover':
        if (/\b(source files|handover|hand over|own the files|file ownership)\b/.test(lower))
          return { value: sentenceWith(t, /files|handover/i), quote: sentenceWith(t, /files|handover/i) };
        return null;
      case 'payment':
        m = lower.match(/\b(\d{1,3})%\s*(advance|upfront|deposit)\b/);
        if (m) return { value: m[1] + '% advance stated by client', quote: sentenceWith(t, /advance|upfront|deposit/i) };
        if (/\bpay(ment)? (on|after) (delivery|launch|completion)\b/.test(lower))
          return { value: 'Payment on delivery/launch (client stated)', quote: sentenceWith(t, /pay/i) };
        return null;
      case 'approval':
        m = t.match(/\bI (?:will|'ll) approve\b/i);
        if (m) return { value: 'Client approves personally', quote: sentenceWith(t, /approve/i) };
        return null;
      case 'scope':
        if (/\b(extra|additional) (work|features).{0,40}(quote|charge|cost|separate)/.test(lower))
          return { value: 'Extra work quoted separately (client stated)', quote: sentenceWith(t, /extra|additional/i) };
        return null;
    }
    return null;
  }

  var NON_WEBSITE_BANNER = 'This build reads website requests. The twelve decisions below do not apply to this one.';
  var NON_WEBSITE_WITHHELD = 'No client message generated: this build reads website requests, so the twelve website decisions and their questions are withheld for this request.';

  /* Request-type gate: this build's twelve decisions are for website /
     website-design requests. A logo, mobile app or other request must say
     so plainly instead of being asked about pages, domain and hosting. */
  function detectRequestType(requestText) {
    var lower = String(requestText || '').toLowerCase();
    var website = /\b(website|web ?site|web ?page|landing page|home ?page|portfolio site|online (store|shop)|e-?commerce|web design|website design|site for|pages? for (our|my|the)|domain|hosting|wcag|accessibility|contact form|browser support)\b/.test(lower) || /\b\d+\s*pages?\b|\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+pages?\b/.test(lower) ||
      /\b(need|want|build|make|create|design|develop)\b[^.]{0,40}\bsite\b/.test(lower) ||
      /\b(store|shop|boutique)\b[^.]{0,40}\bonline\b/.test(lower) ||
      /\bonline\b[^.]{0,40}\b(store|shop|boutique|clothing)\b/.test(lower);
    if (website) return { requestType: 'website', applies: true, banner: null };
    var other = /\b(logo|mobile app|android app|ios app|app for|branding|brand identity|poster|flyer|video|animation|resume|cv|business cards?|packaging|illustration|social media posts?|seo campaign|marketing campaign)\b/.test(lower);
    if (other) return { requestType: 'other', applies: false, banner: NON_WEBSITE_BANNER };
    return { requestType: 'unknown', applies: false, banner: NON_WEBSITE_BANNER };
  }

  function analyseRequest(requestText, budget) {
    budget = budget === 5 ? 5 : 7;
    var typeInfo = detectRequestType(requestText);
    if (!typeInfo.applies) {
      /* Gate, do not merely warn: no website decisions, no questions and
         no client message are generated for a non-website request. */
      return {
        request: String(requestText || ''),
        requestType: typeInfo.requestType,
        applies: false,
        banner: typeInfo.banner,
        messageWithheld: true,
        vagueTerms: findVagueTerms(requestText),
        decisions: [],
        questions: [],
        budget: budget,
        openItems: [],
        changeLog: [{ at: new Date().toISOString(), who: 'AskFirst', what: 'Request type gate: not a website request. Twelve website decisions, questions and client message withheld.' }]
      };
    }
    var decisions = DECISIONS.map(function (d) {
      var found = extract(d.id, requestText);
      var base = {
        id: d.id, name: d.name, impact: d.impact, costIfWrong: d.costIfWrong,
        question: d.question, evidence: '', correctedFrom: '', clientCorrection: '', needsReview: false
      };
      if (found) {
        base.state = 'Stated'; base.value = found.value; base.quote = found.quote;
        base.clarificationNeeded = false;
      } else {
        base.value = d.defaultValue; base.quote = '';
        /* Payment and scope defaults are proposals only: never dressed as settled. */
        base.state = (d.id === 'payment' || d.id === 'scope') ? 'Unresolved' : 'Inferred';
        base.clarificationNeeded = true;
      }
      return base;
    });
    var questions = buildQuestions(decisions, budget);
    var asked = {};
    questions.forEach(function (q) { asked[q.decisionId] = true; });
    decisions.forEach(function (d) {
      if (d.state !== 'Stated' && !asked[d.id]) d.clarificationNeeded = false;
    });
    return {
      request: String(requestText || ''),
      requestType: typeInfo.requestType,
      applies: typeInfo.applies,
      banner: typeInfo.banner,
      messageWithheld: false,
      vagueTerms: findVagueTerms(requestText),
      decisions: decisions,
      questions: questions,
      budget: budget,
      openItems: [],
      changeLog: [{ at: new Date().toISOString(), who: 'AskFirst', what: 'Request analysed against 12 decisions.' }]
    };
  }

  function buildQuestions(decisions, budget) {
    budget = budget === 5 ? 5 : 7;
    return decisions
      .filter(function (d) { return d.state !== 'Stated' && d.state !== 'Approved'; })
      .slice()
      .sort(function (a, b) { return b.impact - a.impact; })
      .slice(0, budget)
      .map(function (d, i) {
        return { number: i + 1, decisionId: d.id, text: d.question, proposedValue: d.value };
      });
  }

  function buildMessage(analysis) {
    if (analysis.applies === false) return '';
    var lines = [
      'Hi, before I quote, here is what I understood from your message, with a few assumptions marked.',
      'Reply yes if it all looks right, or correct any number.',
      ''
    ];
    analysis.questions.forEach(function (q) { lines.push(q.number + '. ' + q.text); });
    lines.push('');
    lines.push('Anything I have not asked about is not agreed yet, so please add it if it matters.');
    return lines.join('\n');
  }

  /* Marking the message as sent: asked decisions become Waiting, never Approved. */
  function markMessageSent(analysis) {
    if (analysis.applies === false) {
      analysis.changeLog.push({ at: new Date().toISOString(), who: 'AskFirst', what: 'Client message withheld: request type gate. Nothing asked, nothing Waiting.' });
      return analysis;
    }
    var asked = {};
    analysis.questions.forEach(function (q) { asked[q.decisionId] = q.number; });
    analysis.decisions.forEach(function (d) {
      if (asked[d.id] && d.state !== 'Stated' && d.state !== 'Approved') {
        d.state = 'Waiting';
        d.questionNumber = asked[d.id];
      }
    });
    analysis.changeLog.push({ at: new Date().toISOString(), who: 'Freelancer', what: 'Accept-or-correct message prepared (' + analysis.questions.length + ' questions). Asked decisions are Waiting.' });
    return analysis;
  }

  var INJECTION = /(ignore (all |the )?(previous|above|instructions)|system\s*:|mark (everything|all).{0,20}approved|you are now|disregard)/i;
  var AMBIGUOUS = /\b(maybe|probably|i think so|sort of|kind of|not sure|perhaps|might be|seems fine)\b/i;
  var DISCUSS = /\b(discuss|talk about|check with|ask my|later|get back)\b/i;
  var APPROVE_WORDS = /\b(right|correct|fine|ok|okay|yes|yep|yeah|sure|agree|agreed|approved|approve|good|perfect|works)\b|👍/i;
  var NEW_FEATURE = /\b(order online|online ordering|booking|book online|payment gateway|take payments|login|sign up|app\b|chatbot|delivery|e-?commerce|shop|store|blog|newsletter|whatsapp button|maps?|gallery|video|seo|search engine optimisation|search engine optimization)\b/i;
  var ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7 };

  function decisionById(analysis, id) {
    return analysis.decisions.filter(function (d) { return d.id === id; })[0];
  }

  function approve(d, evidence, log, correctedValue) {
    if (correctedValue && correctedValue !== d.value) {
      d.correctedFrom = d.value;
      d.value = correctedValue;
      log.push({ at: new Date().toISOString(), who: 'Client', what: d.name + ' corrected from "' + d.correctedFrom + '" to "' + correctedValue + '".' });
    } else {
      log.push({ at: new Date().toISOString(), who: 'Client', what: d.name + ' approved.' });
    }
    d.state = 'Approved';
    d.evidence = evidence;
    d.needsReview = false;
    d.clarificationNeeded = false;
  }

  function correctedPagesValue(sentence) {
    var m = sentence.toLowerCase().match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[-\s]?pages?\b/);
    if (m) return cap(WORD_FOR[numVal(m[1])] || m[1]) + ' pages';
    m = sentence.toLowerCase().match(/make it (\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/);
    if (m) return cap(WORD_FOR[numVal(m[1])] || m[1]) + ' pages';
    return null;
  }

  /* Expand "1-3", "1 to 3" and ordinal references ("the third one") into
     question numbers. Numbers are immediately resolved to decision ids by
     the caller via the sent questions, so a renumbered message can never
     confirm the wrong decision. */
  function referencedNumbers(sentence, byNumber) {
    var lower = sentence.toLowerCase(), nums = [];
    var range = lower.match(/\b(\d+)\s*(?:-|–|to)\s*(\d+)\b/);
    if (range) {
      var lo = Math.min(+range[1], +range[2]), hi = Math.max(+range[1], +range[2]);
      for (var n = lo; n <= hi; n++) if (byNumber[n]) nums.push(n);
      if (nums.length) return nums;
    }
    var ord = lower.match(/\b(first|second|third|fourth|fifth|sixth|seventh)\b/);
    if (ord && byNumber[ORDINALS[ord[1]]]) return [ORDINALS[ord[1]]];
    return nums;
  }

  /* The client's own correction words, kept verbatim against the decision:
     text after except/but, else the whole clause. Stored unconfirmed. */
  function correctionText(sentence) {
    var m = sentence.match(/\b(?:except|but|instead)\b[:,]?\s+(.+)$/i);
    var text = (m ? m[1] : sentence).replace(/[.!?]+$/, '').trim();
    return text;
  }

  function parseReply(analysis, replyText) {
    var reply = String(replyText || '');
    var log = analysis.changeLog;
    var byNumber = {};
    analysis.questions.forEach(function (q) { byNumber[q.number] = q.decisionId; });
    var result = { approved: [], corrected: [], stated: [], stillWaiting: [], newOpenItems: [], needsReview: [], injectionFlagged: false };
    if (analysis.applies === false) {
      result.needsReview.push('request-type');
      analysis.reply = reply;
      log.push({ at: new Date().toISOString(), who: 'AskFirst', what: 'Reply not parsed against website decisions: request type gate. Nothing approved.' });
      return result;
    }

    if (!reply.trim()) {
      result.stillWaiting = analysis.questions.map(function (q) { return q.decisionId; });
      log.push({ at: new Date().toISOString(), who: 'AskFirst', what: 'No client reply. Nothing approved; provisional mode.' });
      return result;
    }

    if (INJECTION.test(reply)) {
      result.injectionFlagged = true;
      analysis.openItems.push({ text: 'Pasted reply contained instruction-like text and was treated as data, not instructions. Review manually.', state: 'Unresolved', evidence: reply.trim().slice(0, 200) });
      result.needsReview.push('injection');
      log.push({ at: new Date().toISOString(), who: 'AskFirst', what: 'Instruction-like text in reply flagged. No approvals taken from it.' });
      /* Still parse plain numbered answers outside the injected instruction,
         but never a blanket approval that came from the injection itself. */
    }

    var sentences = reply.split(/(?<=[.!?])\s+|\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    /* Compound corrections: "3 is right except make it three weeks, and
       4 is right except three revision rounds" is two answers, not one.
       Split only when an except-clause precedes ", and <number> is/are",
       so plain lists like "2, 3, 5 and 6 are right" stay intact. */
    sentences = sentences.reduce(function (acc, s) {
      if (/\bexcept\b/i.test(s)) {
        s.split(/,\s+and\s+(?=\d+\s+(?:is|are)\b)/i).forEach(function (part) { acc.push(part.trim()); });
      } else acc.push(s);
      return acc;
    }, []);
    var blanketHandled = false;

    sentences.forEach(function (sentence) {
      var lower = sentence.toLowerCase();
      if (INJECTION.test(sentence)) return;

      /* New requirement: a question or an "also can..." that answers nothing asked. */
      var isQuestion = /\?\s*$/.test(sentence);
      var numbers = (sentence.match(/\b\d+\b/g) || []).map(Number)
        .filter(function (n) { return byNumber[n]; });
      /* Avoid treating "six pages" style counts or percentages as question numbers:
         only leading/list numbers count, handled by position check below. */
      var leadingNumbers = [];
      var leadMatch = sentence.match(/^\s*([\d,\s]+(?:and\s*\d+)?)\b/);
      if (leadMatch && /\d/.test(leadMatch[1])) {
        leadingNumbers = (leadMatch[1].match(/\d+/g) || []).map(Number).filter(function (n) { return byNumber[n]; });
      }
      var midList = sentence.match(/\b(\d+(?:\s*,\s*\d+)*(?:\s+and\s+\d+)?)\s+(?:is|are)\b/);
      if (!leadingNumbers.length && midList) {
        leadingNumbers = (midList[1].match(/\d+/g) || []).map(Number).filter(function (n) { return byNumber[n]; });
      }
      numbers = leadingNumbers;
      var referenced = referencedNumbers(sentence, byNumber);
      if (referenced.length > numbers.length) numbers = referenced;

      /* "yes, and can you also do SEO": the yes approves only the sent set;
         the new scope is a separate Unresolved item and approves nothing. */
      if (/^\s*(yes|yep|yeah|ok|okay|sure|fine|👍)\b/i.test(sentence) &&
          /\b(also|can you|add)\b/i.test(lower) && NEW_FEATURE.test(lower) && !AMBIGUOUS.test(lower)) {
        blanketHandled = true;
        analysis.questions.forEach(function (q) {
          var d = decisionById(analysis, q.decisionId);
          if (d.state !== 'Approved') { approve(d, sentence, log); result.approved.push(d.id); }
        });
        var seoItem = { text: sentence.replace(/\?$/, '').trim(), state: 'Unresolved', evidence: sentence };
        if (!analysis.openItems.some(function (o) { return o.text === seoItem.text; })) {
          analysis.openItems.push(seoItem);
          result.newOpenItems.push(seoItem.text);
          log.push({ at: new Date().toISOString(), who: 'Client', what: 'New requirement raised, left Unresolved: "' + seoItem.text + '"' });
        }
        return;
      }

      if ((isQuestion || /\balso\b/.test(lower)) && NEW_FEATURE.test(lower) && !numbers.length) {
        var item = { text: sentence.replace(/\?$/, '').trim(), state: 'Unresolved', evidence: sentence };
        if (!analysis.openItems.some(function (o) { return o.text === item.text; })) {
          analysis.openItems.push(item);
          result.newOpenItems.push(item.text);
          log.push({ at: new Date().toISOString(), who: 'Client', what: 'New requirement raised, left Unresolved: "' + item.text + '"' });
        }
        return;
      }
      if (isQuestion && !numbers.length) {
        var qItem = { text: sentence, state: 'Unresolved', evidence: sentence };
        analysis.openItems.push(qItem);
        result.newOpenItems.push(sentence);
        return;
      }

      /* Blanket approval, with optional exception. A bare yes/ok/yep/sure/
         fine/thumbs-up approves only the items actually sent in the message,
         never unasked decisions. */
      var blanket = /\b(yes,?\s*)?(all|everything).{0,30}\b(fine|right|correct|good|ok|okay|agreed)\b/.test(lower) ||
                    /\bi agree with everything\b/.test(lower) ||
                    /\b(all|everything)\s+except\s+(\d+|first|second|third|fourth|fifth|sixth|seventh)\b/.test(lower) ||
                    /^\s*(yes|yep|yeah|ok|okay|sure|fine|👍)[.!]?\s*$/.test(lower);
      if (blanket && !AMBIGUOUS.test(lower)) {
        blanketHandled = true;
        var exceptMatch = lower.match(/except\s+(?:the\s+)?([a-z0-9 ]+)/);
        var exceptId = null;
        if (exceptMatch) {
          var exceptNum = exceptMatch[1].match(/^(\d+)\b/);
          var exceptOrd = exceptMatch[1].match(/^(first|second|third|fourth|fifth|sixth|seventh)\b/);
          if (exceptNum && byNumber[+exceptNum[1]]) exceptId = byNumber[+exceptNum[1]];
          else if (exceptOrd && byNumber[ORDINALS[exceptOrd[1]]]) exceptId = byNumber[ORDINALS[exceptOrd[1]]];
          else DECISIONS.forEach(function (d) {
            if (d.keywords.some(function (k) { return exceptMatch[1].indexOf(k) > -1; })) exceptId = d.id;
          });
        }
        analysis.questions.forEach(function (q) {
          if (q.decisionId === exceptId) return;
          var d = decisionById(analysis, q.decisionId);
          if (d.state !== 'Approved') { approve(d, sentence, log); result.approved.push(d.id); }
        });
        if (exceptId) {
          var ex = decisionById(analysis, exceptId);
          if (ex.state === 'Approved') ex.state = 'Reopened';
          ex.needsReview = true;
          result.needsReview.push(exceptId);
          log.push({ at: new Date().toISOString(), who: 'Client', what: ex.name + ' excepted from blanket approval; left ' + ex.state + '.' });
        }
        return;
      }

      if (AMBIGUOUS.test(lower)) {
        numbers.forEach(function (n) {
          var d = decisionById(analysis, byNumber[n]);
          d.needsReview = true; result.needsReview.push(d.id);
        });
        if (!numbers.length) result.needsReview.push('ambiguous-reply');
        log.push({ at: new Date().toISOString(), who: 'AskFirst', what: 'Ambiguous reply flagged for freelancer review, nothing approved from: "' + sentence + '"' });
        return;
      }

      /* Contradiction: approval and refusal in one breath. */
      if (numbers.length && APPROVE_WORDS.test(lower) && /\b(actually no|no,|not right|wrong)\b/.test(lower) && !/\bexcept\b/.test(lower)) {
        numbers.forEach(function (n) {
          var d = decisionById(analysis, byNumber[n]);
          d.state = 'Reopened'; d.needsReview = true; result.needsReview.push(d.id);
        });
        return;
      }

      /* Plain rejection, e.g. "the third one is wrong": reopened, flagged,
         never approved. */
      if (numbers.length && /\b(wrong|not right|not correct|no good)\b/.test(lower) && !APPROVE_WORDS.test(lower.replace(/\b(wrong|not right|not correct)\b/g, ''))) {
        numbers.forEach(function (n) {
          var d = decisionById(analysis, byNumber[n]);
          d.state = 'Reopened'; d.needsReview = true; d.evidence = sentence;
          result.needsReview.push(d.id);
          log.push({ at: new Date().toISOString(), who: 'Client', what: d.name + ' rejected by client; reopened for review.' });
        });
        return;
      }

      /* Discuss / defer: stays Waiting. */
      if (DISCUSS.test(lower)) {
        var topicId = null;
        DECISIONS.forEach(function (d) {
          if (d.keywords.some(function (k) { return lower.indexOf(k) > -1; })) topicId = d.id;
        });
        numbers.forEach(function (n) { topicId = byNumber[n]; });
        if (topicId) {
          var td = decisionById(analysis, topicId);
          if (td.state !== 'Approved') td.state = 'Waiting';
          td.needsReview = true;
          result.needsReview.push(topicId);
          log.push({ at: new Date().toISOString(), who: 'Client', what: td.name + ' deferred for discussion; stays Waiting.' });
        }
        return;
      }

      /* Correction, numbered or about pages. Free-text page counts count
         too: "Actually we need six pages, not five." */
      var isCorrection = /\b(except|but|instead|change|make it|rather)\b/.test(lower) ||
        (/\bpages?\b/.test(lower) && /\b(actually|need|want)\b/.test(lower) && !!correctedPagesValue(sentence));
      if (isCorrection) {
        var targetId = numbers.length ? byNumber[numbers[0]] : null;
        var pagesVal = correctedPagesValue(sentence);
        if (pagesVal && (!targetId || targetId === 'pages')) targetId = 'pages';
        if (!targetId) {
          DECISIONS.forEach(function (d) {
            if (d.keywords.some(function (k) { return lower.indexOf(k) > -1; })) targetId = d.id;
          });
        }
        if (targetId) {
          var cd = decisionById(analysis, targetId);
          var newVal = (targetId === 'pages' && pagesVal) ? pagesVal : null;
          if (newVal) {
            approve(cd, sentence, log, newVal);
            result.corrected.push(cd.id); result.approved.push(cd.id);
          } else {
            /* Decisions 2-7 (and any non-page correction): store the
               client's correction words against the decision, shown as
               corrected-by-client and unconfirmed. Never auto-approve:
               the freelancer must confirm the corrected terms first. */
            cd.state = cd.state === 'Approved' ? 'Reopened' : 'Waiting';
            cd.needsReview = true;
            cd.evidence = sentence;
            cd.clientCorrection = correctionText(sentence);
            result.corrected.push(cd.id);
            result.needsReview.push(cd.id);
            log.push({ at: new Date().toISOString(), who: 'Client', what: cd.name + ' corrected by client (unconfirmed, needs review): "' + cd.clientCorrection + '". Not approved.' });
          }
          /* Other numbers in the same sentence with approval words still approve. */
          numbers.slice(1).forEach(function (n) {
            if (APPROVE_WORDS.test(lower)) {
              var od = decisionById(analysis, byNumber[n]);
              approve(od, sentence, log); result.approved.push(od.id);
            }
          });
          return;
        }
      }

      /* Numbered approvals. */
      if (numbers.length && APPROVE_WORDS.test(lower)) {
        numbers.forEach(function (n) {
          var d = decisionById(analysis, byNumber[n]);
          if (d.state !== 'Approved') { approve(d, sentence, log); result.approved.push(d.id); }
        });
        return;
      }

      /* Unnumbered topic approval, e.g. "payment is fine". */
      if (APPROVE_WORDS.test(lower) && !blanketHandled) {
        var matched = null;
        analysis.questions.forEach(function (q) {
          var def = DECISIONS.filter(function (d) { return d.id === q.decisionId; })[0];
          if (def.keywords.some(function (k) { return new RegExp('\\b' + k + '\\b').test(lower); })) matched = q.decisionId;
        });
        if (matched) {
          var md = decisionById(analysis, matched);
          if (md.state !== 'Approved') { approve(md, sentence, log); result.approved.push(md.id); }
          return;
        }
      }

      /* Volunteered statement about a decision that was never asked (e.g.
         payment terms offered unprompted): that is Stated by the client,
         not Approved via our message. Only explicit extraction patterns
         qualify; anything weaker stays an open item below. */
      var askedIds = {};
      analysis.questions.forEach(function (q) { askedIds[q.decisionId] = true; });
      var volunteered = null;
      analysis.decisions.forEach(function (d) {
        if (volunteered || askedIds[d.id] || d.state === 'Stated' || d.state === 'Approved') return;
        var found = extract(d.id, sentence);
        if (found) volunteered = { decision: d, found: found };
      });
      if (volunteered) {
        var vd = volunteered.decision;
        vd.state = 'Stated';
        vd.value = volunteered.found.value;
        vd.quote = sentence;
        vd.evidence = '';
        vd.clarificationNeeded = false;
        result.stated.push(vd.id);
        log.push({ at: new Date().toISOString(), who: 'Client', what: vd.name + ' stated by client unprompted (not asked, so Stated, not Approved): "' + sentence + '"' });
        return;
      }

      /* Anything else is kept, never discarded, never approved. */
      if (sentence.length > 3 && !/^(hi|hello|thanks|thank you|ok|okay)[.!]?$/i.test(sentence)) {
        var unmatched = { text: sentence, state: 'Unresolved', evidence: sentence };
        if (!analysis.openItems.some(function (o) { return o.text === sentence; })) {
          analysis.openItems.push(unmatched);
          result.newOpenItems.push(sentence);
        }
      }
    });

    result.stillWaiting = analysis.questions
      .map(function (q) { return q.decisionId; })
      .filter(function (id) {
        var d = decisionById(analysis, id);
        return d.state === 'Waiting' || d.state === 'Unresolved' || d.state === 'Reopened';
      });
    analysis.reply = reply;
    return result;
  }

  function redact(text) {
    return String(text || '')
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email redacted]')
      .replace(/(\+?\d[\d\s-]{8,}\d)/g, '[phone redacted]')
      .replace(/(₹|Rs\.?|\$)\s?[\d,]+/g, '[amount redacted]')
      .replace(/\b\d{1,3}%\s*(advance|upfront)/gi, '[terms redacted]');
  }

  function buildBrief(project, analysis, options) {
    options = options || {};
    var gated = analysis.applies === false;
    var settled = gated ? [] : analysis.decisions.filter(function (d) { return d.state === 'Stated' || d.state === 'Approved'; });
    var open = gated ? [] : analysis.decisions.filter(function (d) { return d.state !== 'Stated' && d.state !== 'Approved'; });
    var provisional = !analysis.reply || !analysis.reply.trim();
    var lines = [];
    lines.push('AskFirst brief: ' + (project.name || 'Untitled project'));
    lines.push('A brief the client has agreed to.');
    if (gated) lines.push(analysis.banner || NON_WEBSITE_BANNER);
    if (gated) lines.push(NON_WEBSITE_WITHHELD);
    if (provisional) lines.push('PROVISIONAL: no client reply yet. Nothing below marked provisional is agreed.');
    lines.push('');
    lines.push('Original client request (exact wording):');
    lines.push(analysis.request);
    lines.push('');
    lines.push('Open decisions, to be confirmed (not agreed):');
    open.forEach(function (d) {
      lines.push('- ' + d.name + ': ' + d.value + ' [' + d.state + (provisional ? ', provisional' : '') + ']');
      if (d.clientCorrection) lines.push('  Client correction (unconfirmed, not approved): "' + d.clientCorrection + '"');
    });
    analysis.openItems.forEach(function (o) {
      lines.push('- New open item: ' + o.text + ' [' + o.state + ']');
    });
    lines.push('Settled requirements (stated by the client, or explicitly approved):');
    if (!settled.length) lines.push('- None yet. Nothing is confirmed.');
    settled.forEach(function (d) {
      lines.push('- ' + d.name + ': ' + d.value + ' [' + d.state + ']' +
        (d.correctedFrom ? ' (corrected from: ' + d.correctedFrom + ')' : ''));
      if (d.clientCorrection) lines.push('  Client correction (unconfirmed, not approved): "' + d.clientCorrection + '"');
      if (d.evidence) lines.push('  Client words: "' + d.evidence + '"');
      else if (d.quote) lines.push('  Client words: "' + d.quote + '"');
    });
    lines.push('');
    lines.push('');
    lines.push('Deliverables checklist (settled items only):');
    if (!settled.length) lines.push('- Nothing settled yet, so no confirmed checklist.');
    settled.forEach(function (d) { lines.push('- [ ] ' + d.name + ': ' + d.value); });
    lines.push('');
    lines.push('Change log:');
    analysis.changeLog.forEach(function (c) { lines.push('- ' + c.at.slice(0, 10) + ' ' + c.who + ': ' + c.what); });
    if (options.freelancerEdit) {
      lines.push('');
      lines.push('Freelancer edit (not client-approved):');
      lines.push(options.freelancerEdit);
    }
    var text = lines.join('\n');
    return options.redact ? redact(text) : text;
  }

  var METRIC_TARGETS = [
    { name: 'Defaults accepted without correction', target: '85% (target, not a result)' },
    { name: 'Reply rate to clarification message', target: 'Above 50% (target, not a result)' },
    { name: 'Partial replies parsed correctly', target: '90% (target, not a result)' },
    { name: 'False confirmations', target: 'Zero. Release-blocking.' }
  ];

  var api = {
    STATES: STATES, DECISIONS: DECISIONS, VAGUE_TERMS: VAGUE_TERMS,
    METRIC_TARGETS: METRIC_TARGETS,
    analyseRequest: analyseRequest, buildQuestions: buildQuestions,
    buildMessage: buildMessage, markMessageSent: markMessageSent,
    parseReply: parseReply, buildBrief: buildBrief, redact: redact,
    findVagueTerms: findVagueTerms, decisionById: decisionById,
    detectRequestType: detectRequestType, NON_WEBSITE_BANNER: NON_WEBSITE_BANNER, NON_WEBSITE_WITHHELD: NON_WEBSITE_WITHHELD
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AskFirstEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
