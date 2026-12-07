/* ==========================================================================
   Essay Blocks — Application Controller (app.js)
   Manages wizard state, localStorage auto-save, dynamic body paragraphs,
   repeatable evidence chunks, confirmation modal, and live MLA rendering.
   ========================================================================== */

(function () {
  'use strict';

  var Citations = window.EssayBlocksCitations;
  var Export = window.EssayBlocksExport;
  var ACTIVE_STYLE = (document.body && document.body.getAttribute('data-essay-style')) || 'mla';
  var STYLE_CFG = Citations.getStyleConfig(ACTIVE_STYLE);

  var ALL_SECTION_KEYS = [
    'hook',
    'context',
    'thesis',
    'body1',
    'body2',
    'body3',
    'counterargument',
    'conclusion',
    'worksCited'
  ];

  function createDefaultSectionsMap() {
    return {
      hook: true,
      context: true,
      thesis: true,
      body1: true,
      body2: true,
      body3: true,
      counterargument: false,
      conclusion: true,
      worksCited: false
    };
  }

  var MAX_URL_DATA_CHARS = 16000;
  var MAX_JSON_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
  var MAX_BODY_PARAGRAPHS = 30;
  var MAX_CHUNKS_PER_BODY = 20;
  var MAX_SOURCES = 100;

  function sanitizeSafeId(rawId, fallbackPrefix) {
    if (typeof rawId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(rawId)) {
      if (rawId !== '__proto__' && rawId !== 'constructor' && rawId !== 'prototype') {
        return rawId;
      }
    }
    return makeId(fallbackPrefix);
  }

  function encodeAssignmentData(payload) {
    var json = JSON.stringify(payload);
    var bytes = new TextEncoder().encode(json);
    var binary = '';
    for (var i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeAssignmentData(rawParam) {
    var fallback = {
      title: '',
      instructions: '',
      sections: createDefaultSectionsMap()
    };
    if (!rawParam || typeof rawParam !== 'string' || rawParam.length > MAX_URL_DATA_CHARS) {
      return fallback;
    }

    var parsed = null;
    try {
      if (rawParam.charAt(0) === '{') {
        parsed = JSON.parse(rawParam);
      } else {
        var b64 = rawParam.replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        var binary = window.atob(b64);
        var bytes = new Uint8Array(binary.length);
        for (var idx = 0; idx < binary.length; idx++) {
          bytes[idx] = binary.charCodeAt(idx);
        }
        var decodedStr = new TextDecoder().decode(bytes);
        parsed = JSON.parse(decodedStr);
      }
    } catch (err) {
      return fallback;
    }

    if (!parsed || typeof parsed !== 'object') return fallback;

    var sections = {};
    if (Array.isArray(parsed.s)) {
      var enabledLookup = Object.create(null);
      for (var i = 0; i < parsed.s.length; i++) {
        if (typeof parsed.s[i] === 'string') {
          enabledLookup[parsed.s[i]] = true;
        }
      }
      for (var j = 0; j < ALL_SECTION_KEYS.length; j++) {
        var k = ALL_SECTION_KEYS[j];
        sections[k] = Boolean(enabledLookup[k]);
      }
    } else if (parsed.sections && typeof parsed.sections === 'object') {
      for (var m = 0; m < ALL_SECTION_KEYS.length; m++) {
        var key = ALL_SECTION_KEYS[m];
        sections[key] = Boolean(parsed.sections[key]);
      }
    } else {
      sections = createDefaultSectionsMap();
    }

    return {
      title: (typeof parsed.t === 'string' ? parsed.t.trim() : (typeof parsed.title === 'string' ? parsed.title.trim() : '')).slice(0, 200),
      instructions: (typeof parsed.i === 'string' ? parsed.i.trim() : (typeof parsed.instructions === 'string' ? parsed.instructions.trim() : '')).slice(0, 4000),
      sections: sections
    };
  }

  function slugifyAssignmentKey(title) {
    var slug = String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return slug || 'default';
  }

  function buildStudentUrl(config) {
    var enabledKeys = [];
    for (var i = 0; i < ALL_SECTION_KEYS.length; i++) {
      var k = ALL_SECTION_KEYS[i];
      if (config.sections && config.sections[k]) {
        enabledKeys.push(k);
      }
    }
    var compactPayload = {
      t: String(config.title || '').trim(),
      i: String(config.instructions || '').trim(),
      s: enabledKeys
    };
    var params = new URLSearchParams();
    params.set('mode', 'student');
    params.set('data', encodeAssignmentData(compactPayload));
    var baseUrl = window.location.href.split('?')[0].split('#')[0];
    return baseUrl + '?' + params.toString();
  }

  var urlParams = new URLSearchParams(window.location.search);
  var IS_STUDENT_MODE = urlParams.get('mode') === 'student';
  document.documentElement.setAttribute('data-app-mode', IS_STUDENT_MODE ? 'student' : 'teacher');

  var ASSIGNMENT = IS_STUDENT_MODE
    ? decodeAssignmentData(urlParams.get('data'))
    : { title: '', instructions: '', sections: createDefaultSectionsMap() };
  var ENABLED_SECTIONS = ASSIGNMENT.sections;

  var STORAGE_KEY = IS_STUDENT_MODE
    ? 'essay_blocks_student_' + ACTIVE_STYLE + '_' + slugifyAssignmentKey(ASSIGNMENT.title)
    : STYLE_CFG.storageKey;
  var VIDEO_SETTINGS_KEY = 'essay_blocks_video_settings_v1';
  var SCHEMA_VERSION = 2;

  function getInitialBodyCount() {
    var count = 0;
    if (ENABLED_SECTIONS.body1) count += 1;
    if (ENABLED_SECTIONS.body2) count += 1;
    if (ENABLED_SECTIONS.body3) count += 1;
    return count;
  }

  var DEFAULT_BODY_PARAGRAPHS = Math.max(1, getInitialBodyCount());

  /* ========================================================================
     Teacher-Configurable Default YouTube Mini-Lesson Videos
     Swap any URL below to change the default videos for all students, or
     customize per browser via the "Video Settings" button in the header.
     ======================================================================== */
  var DEFAULT_VIDEO_LESSONS = {
    intro: {
      kicker: 'Introduction Paragraph \u00B7 Video Mini-Lesson',
      title: 'How to Write an Eye-Catching Essay Introduction',
      url: 'https://www.youtube.com/watch?v=msaynBwwxkA'
    },
    body: {
      kicker: 'Body Paragraph \u00B7 Video Mini-Lesson',
      title: 'How to Write Strong Essay Body Paragraphs',
      url: 'https://www.youtube.com/watch?v=I0SMvLu2D1Y'
    },
    conclusion: {
      kicker: 'Conclusion Paragraph \u00B7 Video Mini-Lesson',
      title: 'How to Write a Strong Essay Conclusion',
      url: 'https://www.youtube.com/watch?v=2UElC_YZ0Eo'
    }
  };

  /* ========================================================================
     Sentence Stems Bank (Customizable Popout Stems for Every Essay Part)
     ======================================================================== */
  var SENTENCE_STEMS = {
    hook: {
      kicker: 'Introduction \u00B7 Sentence Stems',
      title: 'Hook (Without Naming the Topic)',
      tip: 'Describe the situation, feeling, or big idea without naming the book, article, or topic yet.',
      stems: [
        'Imagine a world where ',
        'Imagine walking into a room and realizing that ',
        'Every day, people face moments where they have to decide whether to ',
        'Picture a time when everything seemed impossible, yet ',
        'Most people believe that ______, but in reality, ',
        'Have you ever felt like '
      ]
    },
    context: {
      kicker: 'Introduction \u00B7 Sentence Stems',
      title: 'Context',
      tip: 'Bridge from your hook to your claim by naming the text, author, or topic and giving quick background.',
      stems: [
        'This is what happens in [Title] by [Author], when ',
        'This is what happens with [Topic], especially when ',
        'In the book "[Title]" by [Author], readers learn about ',
        'In the article "[Title]" by [Author], the central issue is ',
        'Throughout [Title], the main character struggles with '
      ]
    },
    claim: {
      kicker: 'Introduction \u00B7 Sentence Stems',
      title: 'Claim Statement',
      tip: 'State your main argument clearly in one focused sentence that your body paragraphs will prove.',
      stems: [
        'Ultimately, [Author] shows that ',
        'In [Title], [Character/Topic] proves that ',
        'Because of ______, it is clear that ',
        'Although some people think ______, the stronger truth is that ',
        'Through ______, [Title/Topic] demonstrates that '
      ]
    },
    topicSentence: {
      kicker: 'Body Paragraph \u00B7 Sentence Stems',
      title: 'Topic Sentence',
      tip: 'Introduce the single main point of this body paragraph and connect it directly to your claim.',
      stems: [
        'First, [Title/Topic] shows that ',
        'One major reason why [claim] is that ',
        'Another important way [Author/Topic] proves this is through ',
        'In addition, [Character/Topic] demonstrates that ',
        'Finally, the strongest evidence for [claim] appears when '
      ]
    },
    quote: {
      kicker: 'Body Paragraph \u00B7 Sentence Stems',
      title: 'Evidence Chunk (Quote / Concrete Detail)',
      tip: 'Lead smoothly into your quote or concrete detail and remember quotation marks plus your citation.',
      stems: [
        'For example, the author writes, "',
        'According to [Author], "',
        'In the text, [Character] says, "',
        'This is clear when the text states, "',
        'On page __, the author explains, "',
        'One powerful moment occurs when the text describes, "'
      ]
    },
    summary: {
      kicker: 'Body Paragraph \u00B7 Sentence Stems',
      title: 'Summary of the Quote',
      tip: 'Briefly explain in your own words what is happening in the quote before you analyze it.',
      stems: [
        'In this moment, ',
        'Here, [Character/Author] is explaining that ',
        'In other words, this quote shows ',
        'At this point in the text, ',
        'What is happening here is that '
      ]
    },
    explanation: {
      kicker: 'Body Paragraph \u00B7 Sentence Stems',
      title: 'Explanation / Analysis',
      tip: 'Explain HOW and WHY this quote proves your topic sentence and supports your overall claim.',
      stems: [
        'This quote proves [topic point] because ',
        'This evidence matters because it reveals that ',
        'By saying this, [Author/Character] shows that ',
        'This connects back to my claim because ',
        'As a result, the reader can clearly see that ',
        'Without this moment, it would not be as clear that '
      ]
    },
    concludingSentence: {
      kicker: 'Body Paragraph \u00B7 Sentence Stems',
      title: 'Concluding Sentence',
      tip: 'Wrap up this paragraph by tying your evidence back to the topic sentence and your main claim.',
      stems: [
        'Therefore, this evidence makes it clear that ',
        'All of this shows that ',
        'Clearly, [topic point] plays a major role in proving that ',
        'Because of this, readers can see why ',
        'In short, this moment confirms that '
      ]
    },
    restatedClaim: {
      kicker: 'Conclusion \u00B7 Sentence Stems',
      title: 'Restated Claim',
      tip: 'Say your original claim again using fresh words and a new sentence structure.',
      stems: [
        'Looking back, it is clear that ',
        'Throughout [Title/Topic], one message stands out: ',
        'In the end, the evidence proves that ',
        'All things considered, [Author/Topic] makes a powerful case that ',
        'Ultimately, we can see that '
      ]
    },
    summaryOfBody: {
      kicker: 'Conclusion \u00B7 Sentence Stems',
      title: 'Summary of Body Paragraphs',
      tip: 'Recap your key body-paragraph points briefly without adding brand-new quotes or evidence.',
      stems: [
        'From ______ to ______, the evidence shows how ',
        'Not only does [point 1], but [point 2] also proves that ',
        'Whether looking at [point 1] or [point 2], it becomes obvious that ',
        'Each example\u2014from ______ to ______\u2014highlights that ',
        'Together, these moments prove that '
      ]
    },
    whyItMatters: {
      kicker: 'Conclusion \u00B7 Sentence Stems',
      title: 'Why It All Matters (Mic Drop)',
      tip: 'Leave your reader with 1\u20132 memorable sentences explaining the bigger lesson or real-world meaning.',
      stems: [
        'This matters today because in our own lives, ',
        'The next time you face ______, remember that ',
        'If people truly understood this lesson, our world would ',
        'In a society where ______, this message reminds us to ',
        'Long after finishing [Title], readers are left to think about how '
      ]
    },
    counterclaim: {
      kicker: 'Counterargument \u00B7 Sentence Stems',
      title: 'Counterclaim (The Other Side)',
      tip: 'Fairly acknowledge the strongest reason why someone might disagree with your claim.',
      stems: [
        'Some people might argue that ',
        'On the other hand, critics often point out that ',
        'It is understandable to believe that ______, because ',
        'At first glance, it might seem like ',
        'A common opposing viewpoint is that '
      ]
    },
    rebuttal: {
      kicker: 'Counterargument \u00B7 Sentence Stems',
      title: 'Rebuttal & Evidence',
      tip: 'Politely push back with stronger evidence or reasoning showing why your claim still holds true.',
      stems: [
        'However, this view overlooks the fact that ',
        'While that may be true in some cases, the stronger evidence shows that ',
        'Even so, [Author/Text] proves otherwise when ',
        'Despite this concern, the reality is that ',
        'What this argument misses is that '
      ]
    },
    tieBack: {
      kicker: 'Counterargument \u00B7 Sentence Stems',
      title: 'Tie-Back Sentence',
      tip: 'Wrap up your rebuttal and reinforce why your main thesis is still the strongest answer.',
      stems: [
        'Therefore, even after considering the other side, it is clear that ',
        'Because of this, my claim that ______ remains stronger.',
        'Ultimately, this proves that ',
        'For this reason, the evidence still points directly to '
      ]
    }
  };

  var idCounter = 1;
  function makeId(prefix) {
    idCounter += 1;
    return prefix + '-' + Date.now() + '-' + idCounter;
  }

  function createEmptyChunk() {
    return {
      id: makeId('ev'),
      quote: '',
      citation: {
        sourceId: '',
        locator: '',
        authorInSentence: false
      },
      summary: '',
      explanation: ''
    };
  }

  function createEmptyBodyParagraph() {
    return {
      id: makeId('bp'),
      topicSentence: '',
      evidenceChunks: [createEmptyChunk()],
      concludingSentence: ''
    };
  }

  function createEmptyReview() {
    var checklist = {};
    var checklistDefs = Export.getChecklistItems(ACTIVE_STYLE);
    for (var i = 0; i < checklistDefs.length; i++) {
      checklist[checklistDefs[i].id] = false;
    }
    var rubric = {};
    var rubricDefs = Export.getRubricTraits(ACTIVE_STYLE);
    for (var j = 0; j < rubricDefs.length; j++) {
      rubric[rubricDefs[j].id] = '';
    }
    return {
      checklist: checklist,
      rubric: rubric
    };
  }

  function createDefaultState() {
    var defaultBodies = [];
    for (var i = 0; i < DEFAULT_BODY_PARAGRAPHS; i++) {
      defaultBodies.push(createEmptyBodyParagraph());
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      currentPageIndex: 0,
      setup: {
        studentName: '',
        teacherName: '',
        classPeriod: '',
        date: '',
        title: '',
        school: '',
        subtitle: ''
      },
      intro: {
        hook: '',
        context: '',
        claim: ''
      },
      bodyParagraphs: defaultBodies,
      counterargument: {
        counterclaim: '',
        rebuttal: '',
        citation: {
          sourceId: '',
          locator: '',
          authorInSentence: false
        },
        tieBack: ''
      },
      sources: [],
      conclusion: {
        restatedClaim: '',
        summaryOfBody: '',
        whyItMatters: ''
      },
      review: createEmptyReview()
    };
  }

  function normalizeState(raw) {
    var base = createDefaultState();
    if (!raw || typeof raw !== 'object') return base;

    if (raw.setup && typeof raw.setup === 'object') {
      base.setup.studentName = typeof raw.setup.studentName === 'string' ? raw.setup.studentName : '';
      base.setup.teacherName = typeof raw.setup.teacherName === 'string' ? raw.setup.teacherName : '';
      base.setup.classPeriod = typeof raw.setup.classPeriod === 'string' ? raw.setup.classPeriod : '';
      base.setup.date = typeof raw.setup.date === 'string' ? raw.setup.date : '';
      base.setup.title = typeof raw.setup.title === 'string' ? raw.setup.title : '';
      base.setup.school = typeof raw.setup.school === 'string' ? raw.setup.school : '';
      base.setup.subtitle = typeof raw.setup.subtitle === 'string' ? raw.setup.subtitle : '';
    }

    if (raw.intro && typeof raw.intro === 'object') {
      base.intro.hook = typeof raw.intro.hook === 'string' ? raw.intro.hook : '';
      base.intro.context = typeof raw.intro.context === 'string' ? raw.intro.context : '';
      base.intro.claim = typeof raw.intro.claim === 'string' ? raw.intro.claim : '';
    }

    if (Array.isArray(raw.sources)) {
      base.sources = raw.sources
        .slice(0, MAX_SOURCES)
        .filter(function (s) {
          return s && typeof s === 'object';
        })
        .map(function (s) {
          var validType = s.sourceType === 'article' || s.sourceType === 'video' ? s.sourceType : 'book';
          return {
            id: sanitizeSafeId(s.id, 'src'),
            sourceType: validType,
            authorFirst: typeof s.authorFirst === 'string' ? s.authorFirst : '',
            authorLast: typeof s.authorLast === 'string' ? s.authorLast : '',
            title: typeof s.title === 'string' ? s.title : '',
            containerTitle: typeof s.containerTitle === 'string' ? s.containerTitle : '',
            publisher: typeof s.publisher === 'string' ? s.publisher : '',
            city: typeof s.city === 'string' ? s.city : '',
            year: typeof s.year === 'string' ? s.year : '',
            url: typeof s.url === 'string' ? s.url : ''
          };
        });
    }

    var oldBodyCount = 0;
    if (Array.isArray(raw.bodyParagraphs) && raw.bodyParagraphs.length > 0) {
      base.bodyParagraphs = raw.bodyParagraphs.slice(0, MAX_BODY_PARAGRAPHS).map(function (bp) {
        var chunks = [];
        if (bp && Array.isArray(bp.evidenceChunks) && bp.evidenceChunks.length > 0) {
          chunks = bp.evidenceChunks.slice(0, MAX_CHUNKS_PER_BODY).map(function (ch) {
            var cit = (ch && ch.citation && typeof ch.citation === 'object') ? ch.citation : {};
            return {
              id: sanitizeSafeId(ch && ch.id, 'ev'),
              quote: (ch && typeof ch.quote === 'string') ? ch.quote : '',
              citation: {
                sourceId: typeof cit.sourceId === 'string' ? cit.sourceId : '',
                locator: typeof cit.locator === 'string' ? cit.locator : '',
                authorInSentence: Boolean(cit.authorInSentence)
              },
              summary: (ch && typeof ch.summary === 'string') ? ch.summary : '',
              explanation: (ch && typeof ch.explanation === 'string') ? ch.explanation : ''
            };
          });
        } else {
          chunks = [createEmptyChunk()];
        }

        return {
          id: sanitizeSafeId(bp && bp.id, 'bp'),
          topicSentence: (bp && typeof bp.topicSentence === 'string') ? bp.topicSentence : '',
          evidenceChunks: chunks,
          concludingSentence: (bp && typeof bp.concludingSentence === 'string') ? bp.concludingSentence : ''
        };
      });
      oldBodyCount = base.bodyParagraphs.length;
    }

    // Migrate v1 states (which started with 1 body paragraph) to include 3 body paragraphs by default
    var migratedAdded = 0;
    if ((raw.schemaVersion || 1) < SCHEMA_VERSION) {
      while (base.bodyParagraphs.length < DEFAULT_BODY_PARAGRAPHS) {
        base.bodyParagraphs.push(createEmptyBodyParagraph());
        migratedAdded += 1;
      }
    }
    base.schemaVersion = SCHEMA_VERSION;

    if (raw.counterargument && typeof raw.counterargument === 'object') {
      var caCit = (raw.counterargument.citation && typeof raw.counterargument.citation === 'object')
        ? raw.counterargument.citation
        : {};
      base.counterargument.counterclaim = typeof raw.counterargument.counterclaim === 'string' ? raw.counterargument.counterclaim : '';
      base.counterargument.rebuttal = typeof raw.counterargument.rebuttal === 'string' ? raw.counterargument.rebuttal : '';
      base.counterargument.citation = {
        sourceId: typeof caCit.sourceId === 'string' ? caCit.sourceId : '',
        locator: typeof caCit.locator === 'string' ? caCit.locator : '',
        authorInSentence: Boolean(caCit.authorInSentence)
      };
      base.counterargument.tieBack = typeof raw.counterargument.tieBack === 'string' ? raw.counterargument.tieBack : '';
    }

    if (raw.conclusion && typeof raw.conclusion === 'object') {
      base.conclusion.restatedClaim = typeof raw.conclusion.restatedClaim === 'string' ? raw.conclusion.restatedClaim : '';
      base.conclusion.summaryOfBody = typeof raw.conclusion.summaryOfBody === 'string' ? raw.conclusion.summaryOfBody : '';
      base.conclusion.whyItMatters = typeof raw.conclusion.whyItMatters === 'string' ? raw.conclusion.whyItMatters : '';
    }

    if (raw.review && typeof raw.review === 'object') {
      if (raw.review.checklist && typeof raw.review.checklist === 'object') {
        for (var ci = 0; ci < Export.CHECKLIST_ITEMS.length; ci++) {
          var cid = Export.CHECKLIST_ITEMS[ci].id;
          base.review.checklist[cid] = Boolean(raw.review.checklist[cid]);
        }
      }
      if (raw.review.rubric && typeof raw.review.rubric === 'object') {
        var validCodes = { DP: true, CP: true, PR: true, HP: true };
        for (var ri = 0; ri < Export.RUBRIC_TRAITS.length; ri++) {
          var rid = Export.RUBRIC_TRAITS[ri].id;
          var val = raw.review.rubric[rid];
          base.review.rubric[rid] = validCodes[val] ? val : '';
        }
      }
    }

    var hasBibPage = Citations.hasAnyCitationOrSource(base);
    var totalPages = (hasBibPage ? 6 : 5) + base.bodyParagraphs.length;
    if (typeof raw.currentPageIndex === 'number' && raw.currentPageIndex >= 0) {
      var adjustedIndex = raw.currentPageIndex;
      if (migratedAdded > 0 && oldBodyCount > 0 && raw.currentPageIndex >= 2 + oldBodyCount) {
        adjustedIndex += migratedAdded;
      }
      base.currentPageIndex = Math.min(adjustedIndex, totalPages - 1);
    }

    return base;
  }

  function loadState() {
    try {
      var saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) return createDefaultState();
      var parsed = JSON.parse(saved);
      var normalized = normalizeState(parsed);
      if ((parsed && parsed.schemaVersion) !== SCHEMA_VERSION) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      }
      return normalized;
    } catch (err) {
      return createDefaultState();
    }
  }

  var state = loadState();
  var saveTimer = null;
  var toastTimer = null;
  var pendingConfirmAction = null;

  // DOM References
  var elPageContent = document.getElementById('page-content');
  var elMainContainer = document.getElementById('wizard-stage');
  var elStepPills = document.getElementById('step-pills');
  var elProgressFill = document.getElementById('progress-fill');
  var elProgressTrack = document.getElementById('progress-track');
  var elProgressStepLabel = document.getElementById('progress-step-label');
  var elWordCountBadge = document.getElementById('word-count-badge');
  var elSaveIndicator = document.getElementById('save-indicator');
  var elSaveIndicatorText = document.getElementById('save-indicator-text');
  var elBtnClearEssay = document.getElementById('btn-clear-essay');
  var elConfirmDialog = document.getElementById('confirm-dialog');
  var elConfirmTitle = document.getElementById('confirm-title');
  var elConfirmMessage = document.getElementById('confirm-message');
  var elConfirmOk = document.getElementById('confirm-ok');
  var elConfirmCancel = document.getElementById('confirm-cancel');
  var elToast = document.getElementById('toast');

  // Video Help & Teacher Video Settings DOM References
  var elBtnVideoSettings = document.getElementById('btn-video-settings');
  var elVideoDialog = document.getElementById('video-dialog');
  var elVideoKicker = document.getElementById('video-dialog-kicker');
  var elVideoTitle = document.getElementById('video-dialog-title');
  var elVideoFrameWrap = document.getElementById('video-embed-frame');
  var elVideoIframe = document.getElementById('video-iframe');
  var elVideoEmptyState = document.getElementById('video-empty-state');
  var elVideoOpenYoutube = document.getElementById('video-open-youtube');
  var elVideoClose = document.getElementById('video-dialog-close');
  var elVideoDone = document.getElementById('video-dialog-done');
  var elBtnModalVideoSettings = document.getElementById('btn-modal-video-settings');
  var elBtnEmptyOpenVideoSettings = document.getElementById('btn-empty-open-video-settings');

  var elSettingsDialog = document.getElementById('video-settings-dialog');
  var elSettingsForm = document.getElementById('video-settings-form');
  var elSettingsClose = document.getElementById('video-settings-close');
  var elSettingsCancel = document.getElementById('video-settings-cancel');
  var elBtnResetVideos = document.getElementById('btn-reset-videos');
  var elSettingsError = document.getElementById('video-settings-error');
  var elInputVideoIntro = document.getElementById('video-url-intro');
  var elInputVideoBody = document.getElementById('video-url-body');
  var elInputVideoConclusion = document.getElementById('video-url-conclusion');

  var activeVideoType = null;

  /* ========================================================================
     YouTube Video Helpers & Teacher Settings Persistence
     ======================================================================== */
  function parseYouTubeId(input) {
    var trimmed = String(input || '').trim();
    if (!trimmed) return '';

    if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
      return trimmed;
    }

    try {
      var parsed = new URL(trimmed);
      var host = parsed.hostname.replace(/^www\./, '').toLowerCase();

      if (host === 'youtu.be') {
        var shortId = parsed.pathname.split('/').filter(Boolean)[0] || '';
        return /^[A-Za-z0-9_-]{11}$/.test(shortId) ? shortId : null;
      }

      if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
        var vParam = parsed.searchParams.get('v');
        if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) {
          return vParam;
        }
        var segments = parsed.pathname.split('/').filter(Boolean);
        if (
          segments.length >= 2 &&
          (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live') &&
          /^[A-Za-z0-9_-]{11}$/.test(segments[1])
        ) {
          return segments[1];
        }
      }
    } catch (err) {
      return null;
    }

    return null;
  }

  function loadVideoSettings() {
    var result = {
      intro: DEFAULT_VIDEO_LESSONS.intro.url,
      body: DEFAULT_VIDEO_LESSONS.body.url,
      conclusion: DEFAULT_VIDEO_LESSONS.conclusion.url
    };
    try {
      var saved = window.localStorage.getItem(VIDEO_SETTINGS_KEY);
      if (!saved) return result;
      var parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.intro === 'string') result.intro = parsed.intro;
        if (typeof parsed.body === 'string') result.body = parsed.body;
        if (typeof parsed.conclusion === 'string') result.conclusion = parsed.conclusion;
      }
    } catch (err) {
      // Fall back to defaults
    }
    return result;
  }

  var videoUrls = loadVideoSettings();

  function saveVideoSettings() {
    try {
      window.localStorage.setItem(VIDEO_SETTINGS_KEY, JSON.stringify(videoUrls));
    } catch (err) {
      // Ignore storage errors
    }
  }

  function buildVideoHelpButtonHtml(paragraphType) {
    return (
      '<button type="button" class="btn btn-video-help" id="btn-watch-video" data-video-type="' + paragraphType + '">' +
        '<span class="video-play-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 12 12" width="10" height="10" fill="currentColor" xmlns="http://www.w3.org/2000/svg">' +
            '<path d="M2.5 1.75L10.25 6L2.5 10.25V1.75Z" />' +
          '</svg>' +
        '</span>' +
        '<span>Watch Video Help</span>' +
      '</button>'
    );
  }

  function openVideoModal(paragraphType) {
    var meta = DEFAULT_VIDEO_LESSONS[paragraphType];
    if (!meta) return;

    activeVideoType = paragraphType;
    var rawUrl = videoUrls[paragraphType] || '';
    var videoId = parseYouTubeId(rawUrl);

    elVideoKicker.textContent = meta.kicker;
    elVideoTitle.textContent =
      rawUrl === meta.url
        ? meta.title
        : meta.kicker.split(' \u00B7 ')[0] + ' Help Video';

    if (videoId) {
      elVideoIframe.src = 'https://www.youtube-nocookie.com/embed/' + videoId + '?rel=0';
      elVideoIframe.title = elVideoTitle.textContent;
      elVideoFrameWrap.hidden = false;
      elVideoEmptyState.hidden = true;
      elVideoOpenYoutube.href = 'https://www.youtube.com/watch?v=' + videoId;
      elVideoOpenYoutube.hidden = false;
    } else {
      elVideoIframe.src = '';
      elVideoFrameWrap.hidden = true;
      elVideoEmptyState.hidden = false;
      elVideoOpenYoutube.hidden = true;
    }

    if (typeof elVideoDialog.showModal === 'function') {
      elVideoDialog.showModal();
    } else if (videoId) {
      window.open('https://www.youtube.com/watch?v=' + videoId, '_blank', 'noopener,noreferrer');
    }
  }

  function closeVideoModal() {
    elVideoIframe.src = '';
    if (elVideoDialog.open) {
      elVideoDialog.close();
    }
  }

  function openVideoSettingsModal() {
    closeVideoModal();
    elInputVideoIntro.value = videoUrls.intro || '';
    elInputVideoBody.value = videoUrls.body || '';
    elInputVideoConclusion.value = videoUrls.conclusion || '';
    elSettingsError.hidden = true;
    elSettingsError.textContent = '';

    if (typeof elSettingsDialog.showModal === 'function') {
      elSettingsDialog.showModal();
    }
  }

  function closeVideoSettingsModal() {
    if (elSettingsDialog.open) {
      elSettingsDialog.close();
    }
  }

  elVideoClose.addEventListener('click', closeVideoModal);
  elVideoDone.addEventListener('click', closeVideoModal);
  elVideoDialog.addEventListener('close', function () {
    elVideoIframe.src = '';
  });
  elVideoDialog.addEventListener('click', function (e) {
    if (e.target === elVideoDialog) {
      closeVideoModal();
    }
  });

  elBtnVideoSettings.addEventListener('click', openVideoSettingsModal);
  elBtnModalVideoSettings.addEventListener('click', openVideoSettingsModal);
  elBtnEmptyOpenVideoSettings.addEventListener('click', openVideoSettingsModal);

  elSettingsClose.addEventListener('click', closeVideoSettingsModal);
  elSettingsCancel.addEventListener('click', closeVideoSettingsModal);
  elSettingsDialog.addEventListener('click', function (e) {
    if (e.target === elSettingsDialog) {
      closeVideoSettingsModal();
    }
  });

  elBtnResetVideos.addEventListener('click', function () {
    elInputVideoIntro.value = DEFAULT_VIDEO_LESSONS.intro.url;
    elInputVideoBody.value = DEFAULT_VIDEO_LESSONS.body.url;
    elInputVideoConclusion.value = DEFAULT_VIDEO_LESSONS.conclusion.url;
    elSettingsError.hidden = true;
    showToast('Restored default video links. Click Save Video Links to apply.');
  });

  elSettingsForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var fields = [
      { key: 'intro', label: 'Introduction Paragraph Video', val: elInputVideoIntro.value.trim() },
      { key: 'body', label: 'Body Paragraphs Video', val: elInputVideoBody.value.trim() },
      { key: 'conclusion', label: 'Conclusion Paragraph Video', val: elInputVideoConclusion.value.trim() }
    ];

    var normalizedUrls = {};
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (!f.val) {
        normalizedUrls[f.key] = '';
      } else {
        var parsedId = parseYouTubeId(f.val);
        if (!parsedId) {
          elSettingsError.textContent =
            'Please enter a valid YouTube link (or leave blank) for "' + f.label + '".';
          elSettingsError.hidden = false;
          return;
        }
        normalizedUrls[f.key] = 'https://www.youtube.com/watch?v=' + parsedId;
      }
    }

    videoUrls = normalizedUrls;
    saveVideoSettings();
    closeVideoSettingsModal();
    showToast('Video links saved!');

    if (activeVideoType) {
      var reopenType = activeVideoType;
      activeVideoType = null;
      var watchBtn = document.getElementById('btn-watch-video');
      if (watchBtn && watchBtn.getAttribute('data-video-type') === reopenType) {
        openVideoModal(reopenType);
      }
    }
  });

  function wireVideoHelpButton() {
    var watchBtn = document.getElementById('btn-watch-video');
    if (watchBtn) {
      watchBtn.addEventListener('click', function () {
        openVideoModal(watchBtn.getAttribute('data-video-type'));
      });
    }
  }

  /* ========================================================================
     Sentence Stems Popout Drawer Controller
     ======================================================================== */
  var elStemsPopout = document.getElementById('stems-popout');
  var elStemsKicker = document.getElementById('stems-popout-kicker');
  var elStemsTitle = document.getElementById('stems-popout-title');
  var elStemsTip = document.getElementById('stems-popout-tip');
  var elStemsList = document.getElementById('stems-list');
  var elStemsClose = document.getElementById('stems-popout-close');
  var elStemsDone = document.getElementById('stems-popout-done');

  var activeStemTargetId = null;

  function buildStemsButtonHtml(stemKey, targetInputId) {
    return (
      '<button type="button" class="btn-stems-trigger" data-stem-key="' +
        stemKey + '" data-stem-target="' + targetInputId + '">' +
        '<span aria-hidden="true">\u2726</span>' +
        '<span>Sentence Stems</span>' +
      '</button>'
    );
  }

  function closeStemsPopout() {
    if (elStemsPopout.open) {
      elStemsPopout.close();
    }
  }

  function insertStemIntoTarget(stemText) {
    var targetId = activeStemTargetId;
    closeStemsPopout();
    if (!targetId) return;

    var ta = document.getElementById(targetId);
    if (!ta) return;

    var existing = ta.value || '';
    var prefix = existing.length > 0 && !/\s$/.test(existing) ? ' ' : '';
    var nextValue = existing + prefix + stemText;

    ta.value = nextValue;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    try {
      ta.setSelectionRange(nextValue.length, nextValue.length);
    } catch (err) {
      // Ignore selection range errors
    }
    showToast('Inserted sentence stem!');
  }

  function openStemsPopout(stemKey, targetInputId) {
    var config = SENTENCE_STEMS[stemKey];
    if (!config) return;

    activeStemTargetId = targetInputId;
    elStemsKicker.textContent = config.kicker;
    elStemsTitle.textContent = config.title;
    elStemsTip.textContent = config.tip;

    elStemsList.innerHTML = '';
    for (var i = 0; i < config.stems.length; i++) {
      (function (stemText) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'stem-item-btn';
        btn.innerHTML =
          '<span class="stem-item-text">' + Export.escapeHtml(stemText) + '</span>' +
          '<span class="stem-insert-pill">+ Insert</span>';
        btn.addEventListener('click', function () {
          insertStemIntoTarget(stemText);
        });
        elStemsList.appendChild(btn);
      })(config.stems[i]);
    }

    if (typeof elStemsPopout.showModal === 'function') {
      elStemsPopout.showModal();
    }
  }

  elStemsClose.addEventListener('click', closeStemsPopout);
  elStemsDone.addEventListener('click', closeStemsPopout);
  elStemsPopout.addEventListener('click', function (e) {
    if (e.target === elStemsPopout) {
      closeStemsPopout();
    }
  });

  function wireStemsButtons() {
    var triggers = elPageContent.querySelectorAll('.btn-stems-trigger');
    for (var i = 0; i < triggers.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          openStemsPopout(
            btn.getAttribute('data-stem-key'),
            btn.getAttribute('data-stem-target')
          );
        });
      })(triggers[i]);
    }
  }

  /* ========================================================================
     Intentional Citation & Source Builder Controller
     ======================================================================== */
  var elCitationDialog = document.getElementById('citation-dialog');
  var elCitationForm = document.getElementById('citation-form');
  var elCitationClose = document.getElementById('citation-dialog-close');
  var elCitationCancel = document.getElementById('citation-dialog-cancel');
  var elCitationSave = document.getElementById('citation-dialog-save');
  var elCitationTitle = document.getElementById('citation-dialog-title');
  var elCitationKicker = document.getElementById('citation-dialog-kicker');
  var elCitationReuseBar = document.getElementById('citation-reuse-bar');
  var elCitationExistingSelect = document.getElementById('citation-existing-source');
  var elCitationSourceFields = document.getElementById('citation-source-fields');
  var elCitationLocatorBox = document.getElementById('citation-locator-box');
  var elCitationLocator = document.getElementById('citation-locator');
  var elCitationAuthorRow = document.getElementById('citation-author-in-sentence-row');
  var elCitationAuthorCheck = document.getElementById('citation-author-in-sentence');
  var elCitationPreviewInTextRow = document.getElementById('citation-preview-intext-row');
  var elCitationPreviewInTextLabel = document.getElementById('citation-preview-intext-label');
  var elCitationPreviewInText = document.getElementById('citation-preview-intext');
  var elCitationPreviewBibLabel = document.getElementById('citation-preview-bib-label');
  var elCitationPreviewBib = document.getElementById('citation-preview-bib');
  var elCitationFooterHint = document.getElementById('citation-footer-hint');
  var elCitationError = document.getElementById('citation-form-error');

  var elSrcAuthorFirst = document.getElementById('src-author-first');
  var elSrcAuthorLast = document.getElementById('src-author-last');
  var elSrcTitle = document.getElementById('src-title');
  var elSrcTitleLabel = document.getElementById('src-title-label');
  var elSrcContainerGroup = document.getElementById('src-container-group');
  var elSrcContainer = document.getElementById('src-container');
  var elSrcContainerLabel = document.getElementById('src-container-label');
  var elSrcPublisher = document.getElementById('src-publisher');
  var elSrcPublisherLabel = document.getElementById('src-publisher-label');
  var elSrcYear = document.getElementById('src-year');
  var elSrcCityGroup = document.getElementById('src-city-group');
  var elSrcCity = document.getElementById('src-city');
  var elSrcUrlGroup = document.getElementById('src-url-group');
  var elSrcUrl = document.getElementById('src-url');
  var elTypeTabs = elCitationDialog ? elCitationDialog.querySelectorAll('.citation-type-tab') : [];

  var citationModalContext = {
    mode: 'chunk',
    bodyIndex: 0,
    chunkIndex: 0,
    editingSourceId: '',
    sourceType: 'book'
  };

  function findSourceById(sourceId) {
    if (!sourceId || !Array.isArray(state.sources)) return null;
    for (var i = 0; i < state.sources.length; i++) {
      if (state.sources[i].id === sourceId) return state.sources[i];
    }
    return null;
  }

  function applySourceTypeUi(type) {
    citationModalContext.sourceType = type;
    for (var i = 0; i < elTypeTabs.length; i++) {
      var tab = elTypeTabs[i];
      var active = tab.getAttribute('data-source-type') === type;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    if (type === 'article') {
      elSrcTitleLabel.textContent = 'Article or Webpage Title';
      elSrcTitle.placeholder = 'e.g., Why Sleep Matters for Teens';
      elSrcContainerGroup.hidden = false;
      elSrcContainerLabel.textContent = 'Website or Publication Name';
      elSrcContainer.placeholder = 'e.g., Newsela, Scholastic, or Smithsonian Magazine';
      elSrcPublisherLabel.textContent = 'Organization / Publisher (optional)';
      elSrcPublisher.placeholder = 'e.g., National Geographic';
      elSrcCityGroup.hidden = true;
      elSrcUrlGroup.hidden = false;
    } else if (type === 'video') {
      elSrcTitleLabel.textContent = 'Video or Film Title';
      elSrcTitle.placeholder = 'e.g., How to Write Strong Essay Body Paragraphs';
      elSrcContainerGroup.hidden = false;
      elSrcContainerLabel.textContent = 'Platform';
      elSrcContainer.placeholder = 'e.g., YouTube, Vimeo, or Netflix';
      elSrcPublisherLabel.textContent = 'Channel / Uploader / Studio';
      elSrcPublisher.placeholder = 'e.g., Scribbr';
      elSrcCityGroup.hidden = true;
      elSrcUrlGroup.hidden = false;
    } else {
      elSrcTitleLabel.textContent = 'Book Title';
      elSrcTitle.placeholder = 'e.g., The Outsiders';
      elSrcContainerGroup.hidden = true;
      elSrcPublisherLabel.textContent = 'Publisher';
      elSrcPublisher.placeholder = 'e.g., Viking Press';
      elSrcCityGroup.hidden = false;
      elSrcUrlGroup.hidden = true;
    }
  }

  function fillSourceInputs(src) {
    var s = src || {};
    applySourceTypeUi(s.sourceType || 'book');
    elSrcAuthorFirst.value = s.authorFirst || '';
    elSrcAuthorLast.value = s.authorLast || '';
    elSrcTitle.value = s.title || '';
    elSrcContainer.value = s.containerTitle || '';
    elSrcPublisher.value = s.publisher || '';
    elSrcYear.value = s.year || '';
    elSrcCity.value = s.city || '';
    elSrcUrl.value = s.url || '';
  }

  function readDraftSourceFromModal() {
    return {
      id: citationModalContext.editingSourceId || 'preview',
      sourceType: citationModalContext.sourceType,
      authorFirst: elSrcAuthorFirst.value.trim(),
      authorLast: elSrcAuthorLast.value.trim(),
      title: elSrcTitle.value.trim(),
      containerTitle: elSrcContainer.value.trim(),
      publisher: elSrcPublisher.value.trim(),
      city: elSrcCity.value.trim(),
      year: elSrcYear.value.trim(),
      url: elSrcUrl.value.trim()
    };
  }

  function updateCitationLivePreview() {
    var draftSource = readDraftSourceFromModal();
    var hasMinimal = Boolean(draftSource.title || draftSource.authorLast || draftSource.authorFirst);
    var draftCit = {
      locator: elCitationLocator.value.trim(),
      authorInSentence: elCitationAuthorCheck.checked
    };

    elCitationPreviewBibLabel.textContent = STYLE_CFG.bibTitle + ' Entry Preview';

    if (!hasMinimal) {
      elCitationPreviewInText.textContent = 'Fill in a title or author above to preview...';
      elCitationPreviewBib.textContent = 'Fill in a title or author above to preview...';
      return;
    }

    if (citationModalContext.mode === 'chunk' || citationModalContext.mode === 'counterargument') {
      if (ACTIVE_STYLE === 'chicago') {
        elCitationPreviewInTextLabel.textContent = 'Chicago Footnote Preview';
        var fn = Citations.formatChicagoFootnote(draftSource, draftCit.locator, 1, false);
        elCitationPreviewInText.innerHTML = 'In text: <sup>1</sup> &nbsp;&bull;&nbsp; Footnote: ' + fn.html;
      } else {
        elCitationPreviewInTextLabel.textContent = STYLE_CFG.shortName + ' In-Text Citation Preview';
        var inText = Citations.formatInTextCitation(draftSource, draftCit, ACTIVE_STYLE);
        elCitationPreviewInText.textContent = inText || '(Enter a page number or uncheck "already named author")';
      }
    }

    var bibEntry = Citations.formatBibliographyEntry(draftSource, ACTIVE_STYLE);
    elCitationPreviewBib.innerHTML = bibEntry.html;
  }

  function closeCitationModal() {
    if (elCitationDialog && elCitationDialog.open) {
      elCitationDialog.close();
    }
  }

  function openCitationModal(options) {
    var opts = options || {};
    citationModalContext.mode = opts.mode || 'chunk';
    citationModalContext.bodyIndex = typeof opts.bodyIndex === 'number' ? opts.bodyIndex : 0;
    citationModalContext.chunkIndex = typeof opts.chunkIndex === 'number' ? opts.chunkIndex : 0;
    citationModalContext.editingSourceId = opts.sourceId || '';
    elCitationError.hidden = true;
    elCitationError.textContent = '';

    elCitationKicker.textContent = 'Intentional Citation Tool \u00B7 ' + STYLE_CFG.shortName;
    elCitationLocator.placeholder = STYLE_CFG.locatorPlaceholder;
    elCitationFooterHint.textContent = 'Automatically updates your ' + STYLE_CFG.bibGeneratorTitle + '.';

    if (citationModalContext.mode === 'chunk' || citationModalContext.mode === 'counterargument') {
      var existingCit = { sourceId: '', locator: '', authorInSentence: false };
      if (citationModalContext.mode === 'counterargument') {
        existingCit = (state.counterargument && state.counterargument.citation) || existingCit;
      } else {
        var bp = state.bodyParagraphs[citationModalContext.bodyIndex];
        var chunk = bp && bp.evidenceChunks[citationModalContext.chunkIndex];
        existingCit = (chunk && chunk.citation) || existingCit;
      }
      var linkedSource = findSourceById(existingCit.sourceId);

      elCitationTitle.textContent = linkedSource ? 'Edit Quote Citation' : 'Cite This Quote';
      elCitationSave.textContent = ACTIVE_STYLE === 'chicago' ? 'Save & Attach Footnote' : 'Save & Attach Citation';
      elCitationLocatorBox.hidden = false;
      elCitationPreviewInTextRow.hidden = false;
      elCitationAuthorRow.hidden = ACTIVE_STYLE === 'chicago';
      elCitationLocator.value = existingCit.locator || '';
      elCitationAuthorCheck.checked = Boolean(existingCit.authorInSentence);

      if (state.sources.length > 0) {
        elCitationReuseBar.hidden = false;
        elCitationExistingSelect.innerHTML = '';
        var newOpt = document.createElement('option');
        newOpt.value = '__new__';
        newOpt.textContent = '+ Create a brand-new source';
        elCitationExistingSelect.appendChild(newOpt);

        for (var i = 0; i < state.sources.length; i++) {
          var src = state.sources[i];
          var opt = document.createElement('option');
          opt.value = src.id;
          opt.textContent = Citations.getSourceLabel(src);
          elCitationExistingSelect.appendChild(opt);
        }

        if (linkedSource) {
          elCitationExistingSelect.value = linkedSource.id;
          citationModalContext.editingSourceId = linkedSource.id;
          fillSourceInputs(linkedSource);
        } else {
          elCitationExistingSelect.value = '__new__';
          citationModalContext.editingSourceId = '';
          fillSourceInputs(null);
        }
      } else {
        elCitationReuseBar.hidden = true;
        citationModalContext.editingSourceId = '';
        fillSourceInputs(null);
      }
    } else {
      // Editing or adding a source directly from Works Cited / References / Bibliography page
      var srcToEdit = findSourceById(citationModalContext.editingSourceId);
      elCitationTitle.textContent = srcToEdit ? 'Edit Source' : 'Add Source to ' + STYLE_CFG.bibTitle;
      elCitationSave.textContent = srcToEdit ? 'Save Changes' : 'Add Source';
      elCitationReuseBar.hidden = true;
      elCitationLocatorBox.hidden = true;
      elCitationPreviewInTextRow.hidden = true;
      elCitationLocator.value = '';
      elCitationAuthorCheck.checked = false;
      fillSourceInputs(srcToEdit);
    }

    updateCitationLivePreview();

    if (typeof elCitationDialog.showModal === 'function') {
      elCitationDialog.showModal();
    }
  }

  if (elCitationDialog) {
    for (var ti = 0; ti < elTypeTabs.length; ti++) {
      (function (tab) {
        tab.addEventListener('click', function () {
          applySourceTypeUi(tab.getAttribute('data-source-type'));
          updateCitationLivePreview();
        });
      })(elTypeTabs[ti]);
    }

    elCitationExistingSelect.addEventListener('change', function () {
      var val = elCitationExistingSelect.value;
      if (val === '__new__') {
        citationModalContext.editingSourceId = '';
        fillSourceInputs(null);
      } else {
        var found = findSourceById(val);
        citationModalContext.editingSourceId = found ? found.id : '';
        fillSourceInputs(found);
      }
      updateCitationLivePreview();
    });

    [
      elSrcAuthorFirst,
      elSrcAuthorLast,
      elSrcTitle,
      elSrcContainer,
      elSrcPublisher,
      elSrcYear,
      elSrcCity,
      elSrcUrl,
      elCitationLocator
    ].forEach(function (inp) {
      inp.addEventListener('input', updateCitationLivePreview);
    });
    elCitationAuthorCheck.addEventListener('change', updateCitationLivePreview);

    elCitationClose.addEventListener('click', closeCitationModal);
    elCitationCancel.addEventListener('click', closeCitationModal);
    elCitationDialog.addEventListener('click', function (e) {
      if (e.target === elCitationDialog) {
        closeCitationModal();
      }
    });

    elCitationForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var draft = readDraftSourceFromModal();
      if (!draft.title && !draft.authorLast && !draft.authorFirst) {
        elCitationError.textContent = 'Please enter at least a title or author name for this source.';
        elCitationError.hidden = false;
        elSrcTitle.focus();
        return;
      }

      var wasUnlocked = Citations.hasAnyCitationOrSource(state);
      var savedSourceId = citationModalContext.editingSourceId;

      if (savedSourceId) {
        var existing = findSourceById(savedSourceId);
        if (existing) {
          existing.sourceType = draft.sourceType;
          existing.authorFirst = draft.authorFirst;
          existing.authorLast = draft.authorLast;
          existing.title = draft.title;
          existing.containerTitle = draft.containerTitle;
          existing.publisher = draft.publisher;
          existing.city = draft.city;
          existing.year = draft.year;
          existing.url = draft.url;
        }
      } else {
        savedSourceId = makeId('src');
        draft.id = savedSourceId;
        state.sources.push(draft);
      }

      if (citationModalContext.mode === 'chunk') {
        var bp = state.bodyParagraphs[citationModalContext.bodyIndex];
        var ch = bp && bp.evidenceChunks[citationModalContext.chunkIndex];
        if (ch) {
          ch.citation = {
            sourceId: savedSourceId,
            locator: elCitationLocator.value.trim(),
            authorInSentence: ACTIVE_STYLE === 'chicago' ? false : elCitationAuthorCheck.checked
          };
        }
      } else if (citationModalContext.mode === 'counterargument') {
        state.counterargument.citation = {
          sourceId: savedSourceId,
          locator: elCitationLocator.value.trim(),
          authorInSentence: ACTIVE_STYLE === 'chicago' ? false : elCitationAuthorCheck.checked
        };
      }

      saveState();
      closeCitationModal();
      render();

      if (!wasUnlocked && !ENABLED_SECTIONS.worksCited && Citations.hasAnyCitationOrSource(state)) {
        showToast('Citation added! Your ' + STYLE_CFG.bibGeneratorTitle + ' is now unlocked in the step bar.');
      } else if (citationModalContext.mode === 'chunk' || citationModalContext.mode === 'counterargument') {
        showToast('Intentional citation attached!');
      } else {
        showToast('Source saved to ' + STYLE_CFG.bibTitle + '.');
      }
    });
  }

  /* ========================================================================
     Persistence & Feedback Helpers
     ======================================================================== */
  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      elSaveIndicator.classList.add('is-saving');
      elSaveIndicatorText.textContent = 'Saving...';
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        elSaveIndicator.classList.remove('is-saving');
        elSaveIndicatorText.textContent = 'Auto-saved';
      }, 450);
    } catch (err) {
      elSaveIndicatorText.textContent = 'Save unavailable';
    }
  }

  function showToast(message) {
    elToast.textContent = message;
    elToast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      elToast.hidden = true;
    }, 3000);
  }

  function openConfirmModal(options) {
    elConfirmTitle.textContent = options.title || 'Confirm Action';
    elConfirmMessage.textContent = options.message || 'Are you sure?';
    elConfirmOk.textContent = options.confirmText || 'Confirm';
    pendingConfirmAction = options.onConfirm || null;

    if (typeof elConfirmDialog.showModal === 'function') {
      elConfirmDialog.showModal();
    } else if (window.confirm(options.message)) {
      if (pendingConfirmAction) pendingConfirmAction();
      pendingConfirmAction = null;
    }
  }

  function closeConfirmModal() {
    pendingConfirmAction = null;
    if (elConfirmDialog.open) {
      elConfirmDialog.close();
    }
  }

  elConfirmCancel.addEventListener('click', closeConfirmModal);
  elConfirmDialog.addEventListener('cancel', function () {
    pendingConfirmAction = null;
  });
  elConfirmOk.addEventListener('click', function () {
    var action = pendingConfirmAction;
    closeConfirmModal();
    if (typeof action === 'function') {
      action();
    }
  });

  elBtnClearEssay.addEventListener('click', function () {
    openConfirmModal({
      title: 'Clear & Start a New Essay?',
      message:
        'This will permanently erase everything you have written on every page and reset Essay Blocks to a blank essay. Make sure you have copied or saved your work first.',
      confirmText: 'Yes, Clear Everything',
      onConfirm: function () {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch (err) {
          // Ignore storage errors
        }
        state = createDefaultState();
        saveState();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast('Cleared! Ready for a brand new essay.');
      }
    });
  });

  /* ========================================================================
     Wizard Structure & Page Metadata
     ======================================================================== */
  function getPages() {
    var pages = [
      {
        type: 'setup',
        shortLabel: STYLE_CFG.setupShortLabel,
        title: STYLE_CFG.setupTitle
      }
    ];

    if (ENABLED_SECTIONS.hook || ENABLED_SECTIONS.context || ENABLED_SECTIONS.thesis) {
      pages.push({
        type: 'intro',
        shortLabel: 'Introduction',
        title: 'Introduction Paragraph'
      });
    }

    if (ENABLED_SECTIONS.body1 || ENABLED_SECTIONS.body2 || ENABLED_SECTIONS.body3) {
      for (var i = 0; i < state.bodyParagraphs.length; i++) {
        pages.push({
          type: 'body',
          bodyIndex: i,
          shortLabel: 'Body ' + (i + 1),
          title: 'Body Paragraph ' + (i + 1)
        });
      }
    }

    if (ENABLED_SECTIONS.counterargument) {
      pages.push({
        type: 'counterargument',
        shortLabel: 'Counterargument',
        title: 'Counterargument & Rebuttal'
      });
    }

    if (ENABLED_SECTIONS.conclusion) {
      pages.push({
        type: 'conclusion',
        shortLabel: 'Conclusion',
        title: 'Conclusion Paragraph'
      });
    }

    if (ENABLED_SECTIONS.worksCited || Citations.hasAnyCitationOrSource(state)) {
      pages.push({
        type: 'bibliography',
        shortLabel: STYLE_CFG.bibShortLabel,
        title: STYLE_CFG.bibGeneratorTitle
      });
    }

    pages.push({
      type: 'final',
      shortLabel: STYLE_CFG.finalShortLabel,
      title: STYLE_CFG.finalTitle
    });

    pages.push({
      type: 'review',
      shortLabel: 'Review & Rubric',
      title: 'Review & Self-Assessment Rubric'
    });

    return pages;
  }

  function isPageCompleted(page) {
    if (page.type === 'setup') {
      var s = state.setup;
      return Boolean(
        s.studentName.trim() ||
        s.teacherName.trim() ||
        s.classPeriod.trim() ||
        s.date.trim() ||
        s.title.trim()
      );
    }
    if (page.type === 'intro') {
      var intro = state.intro;
      return Boolean(intro.hook.trim() || intro.context.trim() || intro.claim.trim());
    }
    if (page.type === 'body') {
      var bp = state.bodyParagraphs[page.bodyIndex];
      if (!bp) return false;
      if (bp.topicSentence.trim() || bp.concludingSentence.trim()) return true;
      for (var i = 0; i < bp.evidenceChunks.length; i++) {
        var ch = bp.evidenceChunks[i];
        if (ch.quote.trim() || ch.summary.trim() || ch.explanation.trim()) return true;
      }
      return false;
    }
    if (page.type === 'counterargument') {
      var ca = state.counterargument || {};
      return Boolean((ca.counterclaim || '').trim() || (ca.rebuttal || '').trim() || (ca.tieBack || '').trim());
    }
    if (page.type === 'conclusion') {
      var c = state.conclusion;
      return Boolean(c.restatedClaim.trim() || c.summaryOfBody.trim() || c.whyItMatters.trim());
    }
    if (page.type === 'bibliography') {
      return Array.isArray(state.sources) && state.sources.length > 0;
    }
    if (page.type === 'final') {
      return Export.countEssayWords(state, ACTIVE_STYLE, ENABLED_SECTIONS) > 0;
    }
    if (page.type === 'review') {
      return Export.buildSelfAssessmentSummary(state, ACTIVE_STYLE, ENABLED_SECTIONS).isComplete;
    }
    return false;
  }

  function goToPage(index, focusSelector) {
    var pages = getPages();
    var clamped = Math.max(0, Math.min(index, pages.length - 1));
    state.currentPageIndex = clamped;
    saveState();
    render();

    if (focusSelector) {
      var target = elPageContent.querySelector(focusSelector);
      if (target) {
        target.focus({ preventScroll: true });
      }
    }

    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }

  function autoResizeTextarea(el) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    el.style.height = 'auto';
    el.style.height = Math.max(el.scrollHeight + 2, 92) + 'px';
  }

  function autoResizeAllTextareas() {
    var textareas = elPageContent.querySelectorAll('textarea');
    for (var i = 0; i < textareas.length; i++) {
      autoResizeTextarea(textareas[i]);
    }
  }

  /* ========================================================================
     Header Progress Bar & Step Pills Update
     ======================================================================== */
  function updateProgressAndMeta() {
    var pages = getPages();
    var total = pages.length;
    var currentIdx = Math.max(0, Math.min(state.currentPageIndex, total - 1));
    var currentPage = pages[currentIdx];

    var pct = Math.round(((currentIdx + 1) / total) * 100);
    elProgressFill.style.width = pct + '%';
    elProgressTrack.setAttribute('aria-valuenow', String(pct));
    elProgressStepLabel.textContent =
      'Page ' + (currentIdx + 1) + ' of ' + total + ' \u00B7 ' + currentPage.title;

    var wordCount = Export.countEssayWords(state, ACTIVE_STYLE, ENABLED_SECTIONS);
    elWordCountBadge.textContent = wordCount + (wordCount === 1 ? ' word' : ' words');

    // Render clickable step pills
    elStepPills.innerHTML = '';
    for (var i = 0; i < pages.length; i++) {
      (function (idx, page) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'step-pill';
        var completed = isPageCompleted(page);
        if (idx === currentIdx) {
          btn.classList.add('is-active');
          btn.setAttribute('aria-current', 'step');
        }
        if (completed) {
          btn.classList.add('is-completed');
        }

        var checkHtml = completed
          ? '<span class="step-check" aria-hidden="true">\u2713</span>'
          : '';
        btn.innerHTML =
          checkHtml +
          '<span>' + (idx + 1) + '. ' + Export.escapeHtml(page.shortLabel) + '</span>';

        btn.addEventListener('click', function () {
          goToPage(idx);
        });
        elStepPills.appendChild(btn);
      })(i, pages[i]);
    }
  }

  function updateLiveBadgesWithoutRerender() {
    var wordCount = Export.countEssayWords(state, ACTIVE_STYLE, ENABLED_SECTIONS);
    elWordCountBadge.textContent = wordCount + (wordCount === 1 ? ' word' : ' words');

    var pages = getPages();
    var pills = elStepPills.querySelectorAll('.step-pill');
    for (var i = 0; i < pages.length; i++) {
      var pill = pills[i];
      if (!pill) continue;
      var completed = isPageCompleted(pages[i]);
      var hasCheck = pill.querySelector('.step-check');
      if (completed) {
        pill.classList.add('is-completed');
        if (!hasCheck) {
          var span = document.createElement('span');
          span.className = 'step-check';
          span.setAttribute('aria-hidden', 'true');
          span.textContent = '\u2713';
          pill.insertBefore(span, pill.firstChild);
        }
      } else {
        pill.classList.remove('is-completed');
        if (hasCheck) {
          hasCheck.remove();
        }
      }
    }
  }

  /* ========================================================================
     Shared Footer Navigation Builder
     ======================================================================== */
  function buildFooterNavHtml(pages, currentIdx, extraCenterHtml) {
    var hasPrev = currentIdx > 0;
    var hasNext = currentIdx < pages.length - 1;
    var prevPage = hasPrev ? pages[currentIdx - 1] : null;
    var nextPage = hasNext ? pages[currentIdx + 1] : null;

    var leftBtn = hasPrev
      ? '<button type="button" class="btn btn-secondary" id="btn-nav-back">\u2190 Back: ' +
        Export.escapeHtml(prevPage.shortLabel) +
        '</button>'
      : '<div></div>';

    var centerBlock = extraCenterHtml
      ? '<div class="page-footer-center">' + extraCenterHtml + '</div>'
      : '';

    var rightBtn = hasNext
      ? '<button type="button" class="btn btn-primary" id="btn-nav-next">Next: ' +
        Export.escapeHtml(nextPage.shortLabel) +
        ' \u2192</button>'
      : '';

    return (
      '<div class="page-footer">' +
        leftBtn +
        centerBlock +
        rightBtn +
      '</div>'
    );
  }

  function wireFooterNav(currentIdx) {
    var backBtn = document.getElementById('btn-nav-back');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        goToPage(currentIdx - 1);
      });
    }
    var nextBtn = document.getElementById('btn-nav-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        goToPage(currentIdx + 1);
      });
    }
  }

  /* ========================================================================
     Page 1: Style-Aware Setup (MLA Header / APA Title Page / Chicago Title Page)
     ======================================================================== */
  function renderSetupPage(pages, currentIdx) {
    var s = state.setup;
    var todayStr = Export.formatTodayForStyle(ACTIVE_STYLE);
    var lastName = Export.extractLastName(s.studentName);
    var headerPreview = (lastName || 'LastName') + ' 1';

    var extraStyleFieldHtml = '';
    var calloutHtml = '';

    if (ACTIVE_STYLE === 'apa') {
      extraStyleFieldHtml =
        '<div class="field-group">' +
          '<label class="field-label" for="setup-school">School / Affiliation</label>' +
          '<input type="text" id="setup-school" class="input-text" ' +
            'placeholder="e.g., Oakridge Middle School" value="' + Export.escapeHtml(s.school) + '">' +
        '</div>';
      calloutHtml =
        '<div class="info-callout">' +
          '<strong>APA 7th-Edition Title Page:</strong> Your bold centered title, student name, school, course, instructor, and due date will appear automatically on a dedicated Title Page (Page 1), with your essay starting on Page 2.' +
        '</div>';
    } else if (ACTIVE_STYLE === 'chicago') {
      extraStyleFieldHtml =
        '<div class="field-group">' +
          '<label class="field-label" for="setup-subtitle">Subtitle <span class="field-sublabel">(optional)</span></label>' +
          '<input type="text" id="setup-subtitle" class="input-text" ' +
            'placeholder="Optional subtitle below your main title" value="' + Export.escapeHtml(s.subtitle) + '">' +
        '</div>';
      calloutHtml =
        '<div class="info-callout">' +
          '<strong>Chicago 17th-Edition Format:</strong> Your title, subtitle, student name, course, instructor, and date will appear on a dedicated Title Page, with numbered superscript footnotes and a Bibliography generated automatically.' +
        '</div>';
    } else {
      calloutHtml =
        '<div class="info-callout">' +
          '<strong>MLA Top-Right Page Header Preview:</strong> ' +
          '<span id="mla-header-live-preview">' + Export.escapeHtml(headerPreview) + '</span> ' +
          '&mdash; Your last name is added automatically to the top-right corner of your final essay.' +
        '</div>';
    }

    elPageContent.innerHTML =
      '<div class="page-header-bar">' +
        '<div>' +
          '<span class="page-kicker">Page 1 \u00B7 ' + Export.escapeHtml(STYLE_CFG.shortName) + ' Setup</span>' +
          '<h2 class="page-title">' + Export.escapeHtml(STYLE_CFG.setupTitle) + '</h2>' +
          '<p class="page-description">' + Export.escapeHtml(STYLE_CFG.setupDesc) + '</p>' +
        '</div>' +
      '</div>' +

      '<div class="form-stack">' +
        '<div class="form-grid-2">' +
          '<div class="field-group">' +
            '<label class="field-label" for="setup-student-name">Student Name</label>' +
            '<input type="text" id="setup-student-name" class="input-text" autocomplete="name" ' +
              'placeholder="e.g., Jordan Alvarez" value="' + Export.escapeHtml(s.studentName) + '">' +
          '</div>' +
          '<div class="field-group">' +
            '<label class="field-label" for="setup-teacher-name">' + (ACTIVE_STYLE === 'mla' ? 'Teacher Name' : 'Instructor Name') + '</label>' +
            '<input type="text" id="setup-teacher-name" class="input-text" ' +
              'placeholder="e.g., Ms. Rivera" value="' + Export.escapeHtml(s.teacherName) + '">' +
          '</div>' +
        '</div>' +

        '<div class="form-grid-2">' +
          '<div class="field-group">' +
            '<label class="field-label" for="setup-class-period">' + (ACTIVE_STYLE === 'mla' ? 'Class / Period' : 'Course / Period') + '</label>' +
            '<input type="text" id="setup-class-period" class="input-text" ' +
              'placeholder="e.g., Language Arts, Period 3" value="' + Export.escapeHtml(s.classPeriod) + '">' +
          '</div>' +
          '<div class="field-group">' +
            '<label class="field-label" for="setup-date">Date <span class="field-sublabel">(' + Export.escapeHtml(STYLE_CFG.datePlaceholderHint) + ')</span></label>' +
            '<div class="date-input-row">' +
              '<input type="text" id="setup-date" class="input-text" ' +
                'placeholder="e.g., ' + Export.escapeHtml(todayStr) + '" value="' + Export.escapeHtml(s.date) + '">' +
              '<button type="button" class="btn btn-outline-teal btn-small" id="btn-fill-today" title="Insert today\'s date">Today</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="field-group">' +
          '<label class="field-label" for="setup-title">Essay Title</label>' +
          '<input type="text" id="setup-title" class="input-text" ' +
            'placeholder="Give your essay a clear, interesting title (you can always change it later)" value="' + Export.escapeHtml(s.title) + '">' +
        '</div>' +

        extraStyleFieldHtml +
        calloutHtml +
      '</div>' +

      buildFooterNavHtml(pages, currentIdx);

    var bindings = [
      { id: 'setup-student-name', key: 'studentName' },
      { id: 'setup-teacher-name', key: 'teacherName' },
      { id: 'setup-class-period', key: 'classPeriod' },
      { id: 'setup-date', key: 'date' },
      { id: 'setup-title', key: 'title' },
      { id: 'setup-school', key: 'school' },
      { id: 'setup-subtitle', key: 'subtitle' }
    ];

    bindings.forEach(function (item) {
      var input = document.getElementById(item.id);
      if (!input) return;
      input.addEventListener('input', function () {
        state.setup[item.key] = input.value;
        saveState();
        updateLiveBadgesWithoutRerender();
        if (item.key === 'studentName') {
          var livePreview = document.getElementById('mla-header-live-preview');
          if (livePreview) {
            var ln = Export.extractLastName(input.value);
            livePreview.textContent = (ln || 'LastName') + ' 1';
          }
        }
      });
    });

    document.getElementById('btn-fill-today').addEventListener('click', function () {
      var dateInput = document.getElementById('setup-date');
      dateInput.value = Export.formatTodayForStyle(ACTIVE_STYLE);
      state.setup.date = dateInput.value;
      saveState();
      updateLiveBadgesWithoutRerender();
      dateInput.focus();
    });

    wireFooterNav(currentIdx);
  }

  /* ========================================================================
     Page 2: Introduction Paragraph (3 Separate Input Boxes)
     ======================================================================== */
  function renderIntroPage(pages, currentIdx) {
    var intro = state.intro;

    var hookFieldHtml = ENABLED_SECTIONS.hook
      ? '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="intro-hook">Hook <span class="field-sublabel">(Describe the topic without naming it directly)</span></label>' +
            buildStemsButtonHtml('hook', 'intro-hook') +
          '</div>' +
          '<textarea id="intro-hook" class="input-textarea" ' +
            'placeholder="For example, start with \'Imagine...\' and describe the situation or big idea without naming the book, article, or topic yet.">' +
            Export.escapeHtml(intro.hook) +
          '</textarea>' +
        '</div>'
      : '';

    var contextFieldHtml = ENABLED_SECTIONS.context
      ? '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="intro-context">Context</label>' +
            buildStemsButtonHtml('context', 'intro-context') +
          '</div>' +
          '<textarea id="intro-context" class="input-textarea" ' +
            'placeholder="Introduce the topic, book, or article by explaining: \'This is what happens in...\' or \'This is what happens with...\'">' +
            Export.escapeHtml(intro.context) +
          '</textarea>' +
        '</div>'
      : '';

    var claimFieldHtml = ENABLED_SECTIONS.thesis
      ? '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="intro-claim">Claim Statement / Thesis</label>' +
            buildStemsButtonHtml('claim', 'intro-claim') +
          '</div>' +
          '<p class="field-hint">State your main thesis or claim clearly &mdash; this is the big idea your body paragraphs will prove.</p>' +
          '<textarea id="intro-claim" class="input-textarea" ' +
            'placeholder="Write one strong, clear sentence stating your main claim or argument...">' +
            Export.escapeHtml(intro.claim) +
          '</textarea>' +
        '</div>'
      : '';

    elPageContent.innerHTML =
      '<div class="page-header-bar">' +
        '<div>' +
          '<span class="page-kicker">Page ' + (currentIdx + 1) + ' \u00B7 Introduction</span>' +
          '<h2 class="page-title">Introduction Paragraph</h2>' +
          '<p class="page-description">Build your opening paragraph in clear parts. They will automatically combine into one smooth paragraph on the final page.</p>' +
        '</div>' +
        '<div class="page-header-actions">' +
          buildVideoHelpButtonHtml('intro') +
        '</div>' +
      '</div>' +

      '<div class="form-stack">' +
        hookFieldHtml +
        contextFieldHtml +
        claimFieldHtml +
      '</div>' +

      buildFooterNavHtml(pages, currentIdx);

    [
      { id: 'intro-hook', key: 'hook' },
      { id: 'intro-context', key: 'context' },
      { id: 'intro-claim', key: 'claim' }
    ].forEach(function (item) {
      var ta = document.getElementById(item.id);
      if (!ta) return;
      ta.addEventListener('input', function () {
        state.intro[item.key] = ta.value;
        autoResizeTextarea(ta);
        saveState();
        updateLiveBadgesWithoutRerender();
      });
    });

    autoResizeAllTextareas();
    wireVideoHelpButton();
    wireStemsButtons();
    wireFooterNav(currentIdx);
  }

  /* ========================================================================
     Pages 3..N: Body Paragraph Pages (Chunked Boxes + Repeatable Evidence)
     ======================================================================== */
  function renderBodyPage(pages, currentIdx, bodyIndex) {
    var bp = state.bodyParagraphs[bodyIndex];
    var bpNumber = bodyIndex + 1;
    var canDeleteBody = state.bodyParagraphs.length > 1;
    var canDeleteChunk = bp.evidenceChunks.length > 1;

    function getChicagoNoteNumber(targetBpIdx, targetChIdx) {
      var n = 0;
      for (var bi = 0; bi < state.bodyParagraphs.length; bi++) {
        var bChunks = state.bodyParagraphs[bi].evidenceChunks || [];
        for (var ci = 0; ci < bChunks.length; ci++) {
          var cObj = bChunks[ci].citation;
          if (cObj && cObj.sourceId && findSourceById(cObj.sourceId)) {
            n += 1;
            if (bi === targetBpIdx && ci === targetChIdx) return n;
          }
        }
      }
      return 1;
    }

    var chunksHtml = bp.evidenceChunks.map(function (chunk, chunkIdx) {
      var chunkNum = chunkIdx + 1;
      var removeChunkBtn = canDeleteChunk
        ? '<button type="button" class="btn btn-ghost-danger btn-remove-chunk" data-chunk-index="' + chunkIdx + '">Remove Chunk</button>'
        : '';

      var cit = chunk.citation || {};
      var linkedSource = cit.sourceId ? findSourceById(cit.sourceId) : null;
      var citationBarHtml = '';

      if (linkedSource) {
        var previewLabel = '';
        if (ACTIVE_STYLE === 'chicago') {
          var fnNum = getChicagoNoteNumber(bodyIndex, chunkIdx);
          previewLabel = 'Footnote ' + fnNum;
        } else {
          previewLabel = Citations.formatInTextCitation(linkedSource, cit, ACTIVE_STYLE) || STYLE_CFG.shortName + ' Cited';
        }
        var sourceSummary = Citations.getSourceLabel(linkedSource) + (cit.locator ? ' \u00B7 ' + cit.locator : '');

        citationBarHtml =
          '<div class="citation-chunk-bar has-citation">' +
            '<div class="citation-chunk-info">' +
              '<div class="citation-chunk-title">' +
                '<span>' + (ACTIVE_STYLE === 'chicago' ? 'Footnote Attached:' : 'In-Text Citation Attached:') + '</span>' +
                '<span class="citation-pill-preview">' + Export.escapeHtml(previewLabel) + '</span>' +
              '</div>' +
              '<span class="citation-chunk-sub">' + Export.escapeHtml(sourceSummary) + ' \u2014 Added automatically to your quote &amp; ' + Export.escapeHtml(STYLE_CFG.bibTitle) + '.</span>' +
            '</div>' +
            '<div class="citation-chunk-actions">' +
              '<button type="button" class="btn btn-secondary btn-small btn-open-citation" data-chunk-index="' + chunkIdx + '">Edit Citation</button>' +
              '<button type="button" class="btn btn-ghost-danger btn-remove-citation" data-chunk-index="' + chunkIdx + '">Remove</button>' +
            '</div>' +
          '</div>';
      } else {
        citationBarHtml =
          '<div class="citation-chunk-bar">' +
            '<div class="citation-chunk-info">' +
              '<div class="citation-chunk-title">Intentional Citation (' + Export.escapeHtml(STYLE_CFG.shortName) + ')</div>' +
              '<span class="citation-chunk-sub">Attach the source &amp; page number for this quote to auto-format ' + Export.escapeHtml(STYLE_CFG.inTextExample) + ' and unlock your ' + Export.escapeHtml(STYLE_CFG.bibGeneratorTitle) + '.</span>' +
            '</div>' +
            '<div class="citation-chunk-actions">' +
              '<button type="button" class="btn btn-outline-teal btn-small btn-open-citation" data-chunk-index="' + chunkIdx + '">+ Cite This Quote</button>' +
            '</div>' +
          '</div>';
      }

      return (
        '<div class="evidence-chunk-card" data-chunk-index="' + chunkIdx + '">' +
          '<div class="evidence-chunk-header">' +
            '<div class="evidence-chunk-badge">' +
              '<span class="evidence-chunk-num">' + chunkNum + '</span>' +
              '<span>Evidence Chunk ' + chunkNum + '</span>' +
            '</div>' +
            removeChunkBtn +
          '</div>' +

          '<div class="field-group">' +
            '<div class="field-label-row">' +
              '<label class="field-label" for="bp-quote-' + chunkIdx + '">Evidence Chunk ' + chunkNum + ' <span class="field-sublabel">(Quote / Concrete Detail)</span></label>' +
              buildStemsButtonHtml('quote', 'bp-quote-' + chunkIdx) +
            '</div>' +
            '<textarea id="bp-quote-' + chunkIdx + '" class="input-textarea is-compact" data-chunk-field="quote" data-chunk-index="' + chunkIdx + '" ' +
              'placeholder="Introduce and include your quote or specific evidence from the text (use Cite This Quote below to attach your ' + Export.escapeHtml(STYLE_CFG.shortName) + ' citation automatically).">' +
              Export.escapeHtml(chunk.quote) +
            '</textarea>' +
          '</div>' +

          citationBarHtml +

          '<div class="field-group">' +
            '<div class="field-label-row">' +
              '<label class="field-label" for="bp-summary-' + chunkIdx + '">Summary of the Quote <span class="field-sublabel">(What is happening in the quote?)</span></label>' +
              buildStemsButtonHtml('summary', 'bp-summary-' + chunkIdx) +
            '</div>' +
            '<textarea id="bp-summary-' + chunkIdx + '" class="input-textarea is-compact" data-chunk-field="summary" data-chunk-index="' + chunkIdx + '" ' +
              'placeholder="In your own words, briefly explain what is happening in this quote or moment...">' +
              Export.escapeHtml(chunk.summary) +
            '</textarea>' +
          '</div>' +

          '<div class="field-group">' +
            '<div class="field-label-row">' +
              '<label class="field-label" for="bp-explanation-' + chunkIdx + '">Explanation / Analysis <span class="field-sublabel">(How does this quote prove the topic sentence?)</span></label>' +
              buildStemsButtonHtml('explanation', 'bp-explanation-' + chunkIdx) +
            '</div>' +
            '<textarea id="bp-explanation-' + chunkIdx + '" class="input-textarea" data-chunk-field="explanation" data-chunk-index="' + chunkIdx + '" ' +
              'placeholder="Explain why this evidence matters and how it clearly proves your topic sentence and claim...">' +
              Export.escapeHtml(chunk.explanation) +
            '</textarea>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var deleteBodyBtn = canDeleteBody
      ? '<button type="button" class="btn btn-ghost-danger" id="btn-delete-body">Delete Body Paragraph ' + bpNumber + '</button>'
      : '';

    var addBodyBtn =
      '<button type="button" class="btn btn-outline-teal" id="btn-add-body">+ Add Another Body Paragraph</button>';

    elPageContent.innerHTML =
      '<div class="page-header-bar">' +
        '<div>' +
          '<span class="page-kicker">Page ' + (currentIdx + 1) + ' \u00B7 Body Paragraph</span>' +
          '<h2 class="page-title">Body Paragraph ' + bpNumber + '</h2>' +
          '<p class="page-description">Support your claim with a clear topic sentence, text evidence, analysis, and a strong wrap-up sentence.</p>' +
        '</div>' +
        '<div class="page-header-actions">' +
          buildVideoHelpButtonHtml('body') +
          deleteBodyBtn +
        '</div>' +
      '</div>' +

      '<div class="form-stack">' +
        '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="bp-topic">Topic Sentence</label>' +
            buildStemsButtonHtml('topicSentence', 'bp-topic') +
          '</div>' +
          '<textarea id="bp-topic" class="input-textarea is-compact" ' +
            'placeholder="State the main point of Body Paragraph ' + bpNumber + ' and connect it back to your claim...">' +
            Export.escapeHtml(bp.topicSentence) +
          '</textarea>' +
        '</div>' +

        '<div class="evidence-chunks-list" id="evidence-chunks-list">' +
          chunksHtml +
        '</div>' +

        '<div class="add-chunk-row">' +
          '<button type="button" class="btn btn-dashed" id="btn-add-evidence-chunk">+ Add Another Evidence Chunk</button>' +
        '</div>' +

        '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="bp-concluding">Concluding Sentence</label>' +
            buildStemsButtonHtml('concludingSentence', 'bp-concluding') +
          '</div>' +
          '<textarea id="bp-concluding" class="input-textarea is-compact" ' +
            'placeholder="Wrap up Body Paragraph ' + bpNumber + ' by tying your evidence back to your topic sentence and claim...">' +
            Export.escapeHtml(bp.concludingSentence) +
          '</textarea>' +
        '</div>' +
      '</div>' +

      buildFooterNavHtml(pages, currentIdx, addBodyBtn);

    // Wire Topic & Concluding Sentences
    var topicEl = document.getElementById('bp-topic');
    topicEl.addEventListener('input', function () {
      bp.topicSentence = topicEl.value;
      autoResizeTextarea(topicEl);
      saveState();
      updateLiveBadgesWithoutRerender();
    });

    var concludingEl = document.getElementById('bp-concluding');
    concludingEl.addEventListener('input', function () {
      bp.concludingSentence = concludingEl.value;
      autoResizeTextarea(concludingEl);
      saveState();
      updateLiveBadgesWithoutRerender();
    });

    // Wire Evidence Chunk textareas
    var chunkInputs = elPageContent.querySelectorAll('[data-chunk-field]');
    for (var i = 0; i < chunkInputs.length; i++) {
      (function (ta) {
        var idx = parseInt(ta.getAttribute('data-chunk-index'), 10);
        var field = ta.getAttribute('data-chunk-field');
        ta.addEventListener('input', function () {
          if (bp.evidenceChunks[idx]) {
            bp.evidenceChunks[idx][field] = ta.value;
            autoResizeTextarea(ta);
            saveState();
            updateLiveBadgesWithoutRerender();
          }
        });
      })(chunkInputs[i]);
    }

    // Wire "+ Add Another Evidence Chunk"
    document.getElementById('btn-add-evidence-chunk').addEventListener('click', function () {
      bp.evidenceChunks.push(createEmptyChunk());
      var newChunkIndex = bp.evidenceChunks.length - 1;
      saveState();
      render();
      var newQuoteBox = document.getElementById('bp-quote-' + newChunkIndex);
      if (newQuoteBox) {
        newQuoteBox.focus();
        newQuoteBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      showToast('Added Evidence Chunk ' + (newChunkIndex + 1) + '.');
    });

    // Wire "Remove Chunk" buttons
    var removeChunkBtns = elPageContent.querySelectorAll('.btn-remove-chunk');
    for (var r = 0; r < removeChunkBtns.length; r++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var chunkIdx = parseInt(btn.getAttribute('data-chunk-index'), 10);
          var targetChunk = bp.evidenceChunks[chunkIdx];
          if (!targetChunk || bp.evidenceChunks.length <= 1) return;

          var hasText = Boolean(
            targetChunk.quote.trim() ||
            targetChunk.summary.trim() ||
            targetChunk.explanation.trim()
          );

          var doRemove = function () {
            bp.evidenceChunks.splice(chunkIdx, 1);
            saveState();
            render();
            showToast('Evidence chunk removed.');
          };

          if (hasText) {
            openConfirmModal({
              title: 'Remove Evidence Chunk ' + (chunkIdx + 1) + '?',
              message:
                'This evidence chunk has writing in it. Removing it will permanently delete the quote, summary, and explanation inside this chunk.',
              confirmText: 'Remove Chunk',
              onConfirm: doRemove
            });
          } else {
            doRemove();
          }
        });
      })(removeChunkBtns[r]);
    }

    function findBodyPageIndex(targetBodyIdx) {
      var updatedPages = getPages();
      for (var p = 0; p < updatedPages.length; p++) {
        if (updatedPages[p].type === 'body' && updatedPages[p].bodyIndex === targetBodyIdx) {
          return p;
        }
      }
      return 1;
    }

    // Wire "+ Add Another Body Paragraph"
    document.getElementById('btn-add-body').addEventListener('click', function () {
      state.bodyParagraphs.push(createEmptyBodyParagraph());
      var newBodyNumber = state.bodyParagraphs.length;
      var newPageIndex = findBodyPageIndex(state.bodyParagraphs.length - 1);
      goToPage(newPageIndex, '#bp-topic');
      showToast('Added Body Paragraph ' + newBodyNumber + '!');
    });

    // Wire "Delete Body Paragraph"
    var deleteBodyEl = document.getElementById('btn-delete-body');
    if (deleteBodyEl) {
      deleteBodyEl.addEventListener('click', function () {
        if (state.bodyParagraphs.length <= 1) return;

        var hasText = isPageCompleted({ type: 'body', bodyIndex: bodyIndex });
        var doDeleteBody = function () {
          state.bodyParagraphs.splice(bodyIndex, 1);
          var targetBodyIdx = bodyIndex > 0 ? bodyIndex - 1 : 0;
          goToPage(findBodyPageIndex(targetBodyIdx));
          showToast('Body Paragraph ' + bpNumber + ' deleted.');
        };

        if (hasText) {
          openConfirmModal({
            title: 'Delete Body Paragraph ' + bpNumber + '?',
            message:
              'This body paragraph contains writing. Deleting it will permanently remove this page and all of its evidence chunks.',
            confirmText: 'Delete Paragraph',
            onConfirm: doDeleteBody
          });
        } else {
          doDeleteBody();
        }
      });
    }

    autoResizeAllTextareas();
    wireVideoHelpButton();
    wireStemsButtons();

    // Wire Intentional Citation buttons inside each Evidence Chunk
    var openCiteBtns = elPageContent.querySelectorAll('.btn-open-citation');
    for (var oc = 0; oc < openCiteBtns.length; oc++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var cIdx = parseInt(btn.getAttribute('data-chunk-index'), 10);
          openCitationModal({
            mode: 'chunk',
            bodyIndex: bodyIndex,
            chunkIndex: cIdx
          });
        });
      })(openCiteBtns[oc]);
    }

    var removeCiteBtns = elPageContent.querySelectorAll('.btn-remove-citation');
    for (var rc = 0; rc < removeCiteBtns.length; rc++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var cIdx = parseInt(btn.getAttribute('data-chunk-index'), 10);
          if (bp.evidenceChunks[cIdx]) {
            bp.evidenceChunks[cIdx].citation = { sourceId: '', locator: '', authorInSentence: false };
            saveState();
            render();
            showToast('Citation detached from Evidence Chunk ' + (cIdx + 1) + '.');
          }
        });
      })(removeCiteBtns[rc]);
    }

    wireFooterNav(currentIdx);
  }

  /* ========================================================================
     Counterargument & Rebuttal Page (When Enabled by Teacher)
     ======================================================================== */
  function renderCounterargumentPage(pages, currentIdx) {
    var ca = state.counterargument || {
      counterclaim: '',
      rebuttal: '',
      citation: { sourceId: '', locator: '', authorInSentence: false },
      tieBack: ''
    };
    state.counterargument = ca;

    var cit = ca.citation || {};
    var linkedSource = cit.sourceId ? findSourceById(cit.sourceId) : null;
    var citationBarHtml = '';

    if (linkedSource) {
      var previewLabel = ACTIVE_STYLE === 'chicago'
        ? 'Chicago Footnote'
        : (Citations.formatInTextCitation(linkedSource, cit, ACTIVE_STYLE) || STYLE_CFG.shortName + ' Cited');
      var sourceSummary = Citations.getSourceLabel(linkedSource) + (cit.locator ? ' \u00B7 ' + cit.locator : '');
      citationBarHtml =
        '<div class="citation-chunk-bar has-citation">' +
          '<div class="citation-chunk-info">' +
            '<div class="citation-chunk-title">' +
              '<span>' + (ACTIVE_STYLE === 'chicago' ? 'Footnote Attached:' : 'In-Text Citation Attached:') + '</span>' +
              '<span class="citation-pill-preview">' + Export.escapeHtml(previewLabel) + '</span>' +
            '</div>' +
            '<span class="citation-chunk-sub">' + Export.escapeHtml(sourceSummary) + ' \u2014 Added automatically to your rebuttal &amp; ' + Export.escapeHtml(STYLE_CFG.bibTitle) + '.</span>' +
          '</div>' +
          '<div class="citation-chunk-actions">' +
            '<button type="button" class="btn btn-secondary btn-small" id="btn-ca-edit-citation">Edit Citation</button>' +
            '<button type="button" class="btn btn-ghost-danger" id="btn-ca-remove-citation">Remove</button>' +
          '</div>' +
        '</div>';
    } else {
      citationBarHtml =
        '<div class="citation-chunk-bar">' +
          '<div class="citation-chunk-info">' +
            '<div class="citation-chunk-title">Intentional Citation (' + Export.escapeHtml(STYLE_CFG.shortName) + ')</div>' +
            '<span class="citation-chunk-sub">Using evidence in your rebuttal? Attach the source &amp; page number here.</span>' +
          '</div>' +
          '<div class="citation-chunk-actions">' +
            '<button type="button" class="btn btn-outline-teal btn-small" id="btn-ca-edit-citation">+ Cite Rebuttal Evidence</button>' +
          '</div>' +
        '</div>';
    }

    elPageContent.innerHTML =
      '<div class="page-header-bar">' +
        '<div>' +
          '<span class="page-kicker">Page ' + (currentIdx + 1) + ' \u00B7 Counterargument</span>' +
          '<h2 class="page-title">Counterargument &amp; Rebuttal</h2>' +
          '<p class="page-description">Strengthen your argument by fairly addressing an opposing viewpoint, then proving why your claim is still stronger.</p>' +
        '</div>' +
        '<div class="page-header-actions">' +
          buildVideoHelpButtonHtml('body') +
        '</div>' +
      '</div>' +

      '<div class="form-stack">' +
        '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="ca-counterclaim">Counterclaim <span class="field-sublabel">(What might someone who disagrees say?)</span></label>' +
            buildStemsButtonHtml('counterclaim', 'ca-counterclaim') +
          '</div>' +
          '<textarea id="ca-counterclaim" class="input-textarea" ' +
            'placeholder="Introduce the strongest point from the other side fairly and respectfully...">' +
            Export.escapeHtml(ca.counterclaim) +
          '</textarea>' +
        '</div>' +

        '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="ca-rebuttal">Rebuttal &amp; Evidence <span class="field-sublabel">(Why is your claim still stronger?)</span></label>' +
            buildStemsButtonHtml('rebuttal', 'ca-rebuttal') +
          '</div>' +
          '<textarea id="ca-rebuttal" class="input-textarea" ' +
            'placeholder="Push back against the counterclaim using clear reasoning or text evidence...">' +
            Export.escapeHtml(ca.rebuttal) +
          '</textarea>' +
        '</div>' +

        citationBarHtml +

        '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="ca-tieback">Tie-Back Sentence</label>' +
            buildStemsButtonHtml('tieBack', 'ca-tieback') +
          '</div>' +
          '<textarea id="ca-tieback" class="input-textarea is-compact" ' +
            'placeholder="Wrap up this paragraph by connecting back to your main thesis/claim...">' +
            Export.escapeHtml(ca.tieBack) +
          '</textarea>' +
        '</div>' +
      '</div>' +

      buildFooterNavHtml(pages, currentIdx);

    [
      { id: 'ca-counterclaim', key: 'counterclaim' },
      { id: 'ca-rebuttal', key: 'rebuttal' },
      { id: 'ca-tieback', key: 'tieBack' }
    ].forEach(function (item) {
      var ta = document.getElementById(item.id);
      ta.addEventListener('input', function () {
        state.counterargument[item.key] = ta.value;
        autoResizeTextarea(ta);
        saveState();
        updateLiveBadgesWithoutRerender();
      });
    });

    document.getElementById('btn-ca-edit-citation').addEventListener('click', function () {
      openCitationModal({ mode: 'counterargument' });
    });

    var btnCaRemove = document.getElementById('btn-ca-remove-citation');
    if (btnCaRemove) {
      btnCaRemove.addEventListener('click', function () {
        state.counterargument.citation = { sourceId: '', locator: '', authorInSentence: false };
        saveState();
        render();
        showToast('Citation detached from rebuttal.');
      });
    }

    autoResizeAllTextareas();
    wireVideoHelpButton();
    wireStemsButtons();
    wireFooterNav(currentIdx);
  }

  /* ========================================================================
     Second-to-Last Page: Conclusion Paragraph (3 Separate Input Boxes)
     ======================================================================== */
  function renderConclusionPage(pages, currentIdx) {
    var c = state.conclusion;
    var originalClaim = Export.cleanChunk(state.intro.claim);

    var claimReferenceHtml = !ENABLED_SECTIONS.thesis
      ? ''
      : (originalClaim
          ? '<div class="claim-reference-box">' +
              '<div class="claim-reference-label">Your Original Claim (from Page 2)</div>' +
              '<p class="claim-reference-text">\u201C' + Export.escapeHtml(originalClaim) + '\u201D</p>' +
            '</div>'
          : '<div class="claim-reference-box">' +
              '<div class="claim-reference-label">Your Original Claim (from Page 2)</div>' +
              '<p class="claim-reference-empty">' +
                '<span>You haven\u2019t written your Claim Statement on Page 2 yet.</span>' +
                '<button type="button" class="btn-link-inline" id="btn-jump-claim">Go to Page 2</button>' +
              '</p>' +
            '</div>');

    elPageContent.innerHTML =
      '<div class="page-header-bar">' +
        '<div>' +
          '<span class="page-kicker">Page ' + (currentIdx + 1) + ' \u00B7 Conclusion</span>' +
          '<h2 class="page-title">Conclusion Paragraph</h2>' +
          '<p class="page-description">Bring your essay to a strong finish by restating your claim in fresh words, summarizing your main points, and leaving your reader with a lasting takeaway.</p>' +
        '</div>' +
        '<div class="page-header-actions">' +
          buildVideoHelpButtonHtml('conclusion') +
        '</div>' +
      '</div>' +

      '<div class="form-stack">' +
        claimReferenceHtml +

        '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="conc-restated-claim">Restated Claim</label>' +
            buildStemsButtonHtml('restatedClaim', 'conc-restated-claim') +
          '</div>' +
          '<p class="field-hint">Rewrite your original claim statement above using fresh words and a new sentence structure.</p>' +
          '<textarea id="conc-restated-claim" class="input-textarea" ' +
            'placeholder="Say your main claim again in a fresh, confident way without copying Page 2 word-for-word...">' +
            Export.escapeHtml(c.restatedClaim) +
          '</textarea>' +
        '</div>' +

        '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="conc-summary">Summary of Body Paragraphs</label>' +
            buildStemsButtonHtml('summaryOfBody', 'conc-summary') +
          '</div>' +
          '<textarea id="conc-summary" class="input-textarea" ' +
            'placeholder="Write a short recap of the main points you proved in your body paragraphs...">' +
            Export.escapeHtml(c.summaryOfBody) +
          '</textarea>' +
        '</div>' +

        '<div class="field-group">' +
          '<div class="field-label-row">' +
            '<label class="field-label" for="conc-mic-drop">Why It All Matters <span class="field-sublabel">(Mic Drop)</span></label>' +
            buildStemsButtonHtml('whyItMatters', 'conc-mic-drop') +
          '</div>' +
          '<textarea id="conc-mic-drop" class="input-textarea" ' +
            'placeholder="Write 1\u20132 strong sentences explaining the bigger takeaway, lesson, or real-world significance...">' +
            Export.escapeHtml(c.whyItMatters) +
          '</textarea>' +
        '</div>' +
      '</div>' +

      buildFooterNavHtml(pages, currentIdx);

    var jumpBtn = document.getElementById('btn-jump-claim');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', function () {
        goToPage(1, '#intro-claim');
      });
    }

    [
      { id: 'conc-restated-claim', key: 'restatedClaim' },
      { id: 'conc-summary', key: 'summaryOfBody' },
      { id: 'conc-mic-drop', key: 'whyItMatters' }
    ].forEach(function (item) {
      var ta = document.getElementById(item.id);
      ta.addEventListener('input', function () {
        state.conclusion[item.key] = ta.value;
        autoResizeTextarea(ta);
        saveState();
        updateLiveBadgesWithoutRerender();
      });
    });

    autoResizeAllTextareas();
    wireVideoHelpButton();
    wireStemsButtons();
    wireFooterNav(currentIdx);
  }

  /* ========================================================================
     Works Cited / References / Bibliography Generator Page
     (Automatically unlocked when the student adds their first citation)
     ======================================================================== */
  function renderBibliographyPage(pages, currentIdx) {
    var entries = Citations.buildBibliography(state, ACTIVE_STYLE);
    var typeLabels = { book: 'Book', article: 'Article / Website', video: 'Video / Film' };

    var sourceCardsHtml = entries.map(function (entry) {
      var usage = Citations.countSourceUsage(state, entry.id);
      var usageLabel = usage > 0
        ? 'Cited in ' + usage + (usage === 1 ? ' quote' : ' quotes')
        : 'Saved source (not linked to a quote yet)';

      return (
        '<div class="bib-source-card">' +
          '<div class="bib-source-main">' +
            '<div class="bib-source-meta">' +
              '<span class="bib-source-type-tag">' + Export.escapeHtml(typeLabels[entry.source.sourceType] || 'Source') + '</span>' +
              '<span class="bib-source-usage">' + Export.escapeHtml(usageLabel) + '</span>' +
            '</div>' +
            '<p class="bib-source-entry">' + entry.html + '</p>' +
          '</div>' +
          '<div class="bib-source-actions">' +
            '<button type="button" class="btn btn-secondary btn-small btn-edit-source" data-source-id="' + Export.escapeHtml(entry.id) + '">Edit</button>' +
            '<button type="button" class="btn btn-ghost-danger btn-delete-source" data-source-id="' + Export.escapeHtml(entry.id) + '">Delete</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var previewTitleClass = ACTIVE_STYLE === 'apa' ? 'mla-title apa-title-bold' : 'mla-title';
    var previewEntryClass = ACTIVE_STYLE === 'chicago' ? 'bib-entry bib-entry-chicago' : 'bib-entry';
    var previewEntriesHtml = entries.length > 0
      ? entries.map(function (entry) {
          return '<p class="' + previewEntryClass + '">' + entry.html + '</p>';
        }).join('')
      : '<p class="mla-paragraph mla-placeholder">No sources added yet. Click "+ Add Source" above or cite a quote in your Body Paragraphs to build your alphabetized ' + Export.escapeHtml(STYLE_CFG.bibTitle) + ' automatically.</p>';

    var sourceListSectionHtml = entries.length > 0
      ? '<div class="bib-sources-list">' + sourceCardsHtml + '</div>'
      : '<div class="empty-essay-banner"><p>No sources cited yet! Cite any quote in your Body Paragraphs or add a source directly here.</p></div>';

    elPageContent.innerHTML =
      '<div class="page-header-bar">' +
        '<div>' +
          '<span class="page-kicker">Page ' + (currentIdx + 1) + ' \u00B7 Source List Generator</span>' +
          '<h2 class="page-title">' + Export.escapeHtml(STYLE_CFG.bibGeneratorTitle) + '</h2>' +
          '<p class="page-description">' + Export.escapeHtml(STYLE_CFG.bibDesc) + '</p>' +
        '</div>' +
      '</div>' +

      '<div class="mla-toolbar">' +
        '<div class="mla-toolbar-actions">' +
          '<button type="button" class="btn btn-primary" id="btn-bib-add-source">' + (entries.length > 0 ? '+ Add Another Source' : '+ Add First Source') + '</button>' +
          '<button type="button" class="btn btn-secondary" id="btn-copy-bib">Copy ' + Export.escapeHtml(STYLE_CFG.bibTitle) + '</button>' +
        '</div>' +
        '<span class="word-count-badge">' +
          entries.length + ' ' + (entries.length === 1 ? 'source' : 'sources') + ' \u00B7 Alphabetized' +
        '</span>' +
      '</div>' +

      sourceListSectionHtml +

      '<div class="mla-sheet-wrapper">' +
        '<article class="mla-paper" aria-label="' + Export.escapeHtml(STYLE_CFG.bibTitle) + ' formatted preview">' +
          '<h3 class="' + previewTitleClass + '">' + Export.escapeHtml(STYLE_CFG.bibTitle) + '</h3>' +
          previewEntriesHtml +
        '</article>' +
      '</div>' +

      buildFooterNavHtml(pages, currentIdx);

    document.getElementById('btn-bib-add-source').addEventListener('click', function () {
      openCitationModal({ mode: 'source', sourceId: '' });
    });

    var btnCopyBib = document.getElementById('btn-copy-bib');
    btnCopyBib.addEventListener('click', async function () {
      var result = await Export.copyBibliographyToClipboard(state, ACTIVE_STYLE);
      if (result.ok) {
        var orig = btnCopyBib.textContent;
        btnCopyBib.textContent = '\u2713 Copied!';
        showToast(STYLE_CFG.bibTitle + ' copied! Paste into Google Docs to keep italics and hanging indents.');
        setTimeout(function () {
          btnCopyBib.textContent = orig;
        }, 2200);
      } else {
        showToast('Could not copy automatically. Try selecting the entries manually.');
      }
    });

    var editBtns = elPageContent.querySelectorAll('.btn-edit-source');
    for (var i = 0; i < editBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          openCitationModal({ mode: 'source', sourceId: btn.getAttribute('data-source-id') });
        });
      })(editBtns[i]);
    }

    var deleteBtns = elPageContent.querySelectorAll('.btn-delete-source');
    for (var j = 0; j < deleteBtns.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var srcId = btn.getAttribute('data-source-id');
          var usage = Citations.countSourceUsage(state, srcId);
          var doDelete = function () {
            state.sources = state.sources.filter(function (s) {
              return s.id !== srcId;
            });
            for (var bi = 0; bi < state.bodyParagraphs.length; bi++) {
              var chunks = state.bodyParagraphs[bi].evidenceChunks || [];
              for (var ci = 0; ci < chunks.length; ci++) {
                if (chunks[ci].citation && chunks[ci].citation.sourceId === srcId) {
                  chunks[ci].citation = { sourceId: '', locator: '', authorInSentence: false };
                }
              }
            }
            saveState();
            render();
            showToast('Source deleted from ' + STYLE_CFG.bibTitle + '.');
          };

          if (usage > 0) {
            openConfirmModal({
              title: 'Delete This Source?',
              message:
                'This source is currently linked to ' + usage + (usage === 1 ? ' quote' : ' quotes') +
                ' in your body paragraphs. Deleting it will also remove those linked in-text citations.',
              confirmText: 'Delete Source',
              onConfirm: doDelete
            });
          } else {
            doDelete();
          }
        });
      })(deleteBtns[j]);
    }

    wireFooterNav(currentIdx);
  }

  /* ========================================================================
     Final Essay Page: Live MLA / APA / Chicago Formatted Essay
     ======================================================================== */
  function renderFinalEssayPage(pages, currentIdx) {
    var essay = Export.buildAssembledEssay(state, ACTIVE_STYLE, ENABLED_SECTIONS);
    var summary = Export.buildSelfAssessmentSummary(state, ACTIVE_STYLE, ENABLED_SECTIONS);
    var hasBodyText = essay.nonEmptyParagraphs.length > 0;

    function fieldOrPlaceholder(val, placeholder) {
      if (val) return Export.escapeHtml(val);
      return '<span class="mla-placeholder">' + Export.escapeHtml(placeholder) + '</span>';
    }

    var paragraphsHtml = hasBodyText
      ? essay.nonEmptyParagraphs.map(function (p) {
          return '<p class="mla-paragraph">' + p.html + '</p>';
        }).join('')
      : '<p class="mla-paragraph mla-placeholder">Your stitched essay paragraphs will appear here automatically as you fill in the Introduction, Body Paragraphs, and Conclusion pages.</p>';

    var emptyBannerHtml = hasBodyText
      ? ''
      : '<div class="empty-essay-banner">' +
          '<p>Your essay paragraphs are still empty! Use the steps above to write your Introduction, Body Paragraphs, and Conclusion.</p>' +
          '<button type="button" class="btn btn-primary btn-small" id="btn-jump-intro">Start Writing Introduction</button>' +
        '</div>';

    var assessmentCalloutText = summary.hasAnyActivity
      ? '<strong>Self-Assessment Included on Print/PDF:</strong> Checklist ' +
          summary.checklistChecked + '/' + summary.checklistTotal +
          ' \u00B7 Rubric ' + summary.ratedCount + '/' + summary.rubricTotal +
          (summary.overallLevel
            ? ' \u00B7 Overall: <strong>' + Export.escapeHtml(summary.overallLevel.code) + ' (' + Export.escapeHtml(summary.overallLevel.label) + ')</strong>'
            : '')
      : '<strong>Next Step &mdash; Review &amp; Rubric:</strong> Complete your Pre-Submission Checklist and 4-Level Proficiency Rubric on the next page to attach your self-evaluation summary when printing or saving as PDF.';

    var paperSheetsHtml = '';

    if (ACTIVE_STYLE === 'apa') {
      paperSheetsHtml =
        '<article class="mla-paper" aria-label="APA title page preview">' +
          '<div class="mla-running-header">1</div>' +
          '<div class="title-page-apa-block">' +
            '<p class="title-page-line apa-title-bold">' + fieldOrPlaceholder(essay.title, 'Essay Title') + '</p>' +
            '<p class="title-page-spacer">&nbsp;</p>' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.studentName, 'Student Name') + '</p>' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.school, 'School / Affiliation') + '</p>' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.classPeriod, 'Course / Period') + '</p>' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.teacherName, 'Instructor Name') + '</p>' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.date, 'Due Date') + '</p>' +
          '</div>' +
        '</article>' +
        '<div class="paper-page-divider"><span>Page 2 \u00B7 Essay Body</span></div>' +
        '<article class="mla-paper" id="mla-paper" aria-label="APA formatted essay body preview">' +
          '<div class="mla-running-header">2</div>' +
          '<h3 class="mla-title apa-title-bold">' + fieldOrPlaceholder(essay.title, 'Essay Title') + '</h3>' +
          paragraphsHtml +
        '</article>';
    } else if (ACTIVE_STYLE === 'chicago') {
      var footnotesPreviewHtml = essay.footnotes.length > 0
        ? '<div class="chicago-footnotes-block">' +
            '<hr class="chicago-fn-rule">' +
            essay.footnotes.map(function (fn) {
              return '<p class="chicago-fn-item">' + fn.html + '</p>';
            }).join('') +
          '</div>'
        : '';

      paperSheetsHtml =
        '<article class="mla-paper" aria-label="Chicago title page preview">' +
          '<div class="title-page-chicago-top">' +
            '<p class="chicago-title-main">' + fieldOrPlaceholder(essay.title, 'Essay Title') + '</p>' +
            (essay.header.subtitle ? '<p class="title-page-line">' + Export.escapeHtml(essay.header.subtitle) + '</p>' : '') +
          '</div>' +
          '<div class="title-page-chicago-bottom">' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.studentName, 'Student Name') + '</p>' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.classPeriod, 'Course / Period') + '</p>' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.teacherName, 'Instructor Name') + '</p>' +
            '<p class="title-page-line">' + fieldOrPlaceholder(essay.header.date, 'Date') + '</p>' +
          '</div>' +
        '</article>' +
        '<div class="paper-page-divider"><span>Page 1 \u00B7 Essay Body &amp; Footnotes</span></div>' +
        '<article class="mla-paper" id="mla-paper" aria-label="Chicago formatted essay body preview">' +
          '<div class="mla-running-header">1</div>' +
          paragraphsHtml +
          footnotesPreviewHtml +
        '</article>';
    } else {
      var runningHeaderText = essay.lastName
        ? Export.escapeHtml(essay.lastName) + ' 1'
        : '<span class="mla-placeholder">LastName</span> 1';

      paperSheetsHtml =
        '<article class="mla-paper" id="mla-paper" aria-label="MLA formatted essay preview">' +
          '<div class="mla-running-header">' + runningHeaderText + '</div>' +
          '<div class="mla-heading-block">' +
            '<p class="mla-heading-line">' + fieldOrPlaceholder(essay.header.studentName, 'Student Name') + '</p>' +
            '<p class="mla-heading-line">' + fieldOrPlaceholder(essay.header.teacherName, 'Teacher Name') + '</p>' +
            '<p class="mla-heading-line">' + fieldOrPlaceholder(essay.header.classPeriod, 'Class / Period') + '</p>' +
            '<p class="mla-heading-line">' + fieldOrPlaceholder(essay.header.date, 'Date') + '</p>' +
          '</div>' +
          '<h3 class="mla-title">' + fieldOrPlaceholder(essay.title, 'Essay Title') + '</h3>' +
          paragraphsHtml +
        '</article>';
    }

    // Automatically attach Works Cited / References / Bibliography sheet when sources exist
    if (essay.bibliography.length > 0) {
      var bibTitleCls = ACTIVE_STYLE === 'apa' ? 'mla-title apa-title-bold' : 'mla-title';
      var bibEntryCls = ACTIVE_STYLE === 'chicago' ? 'bib-entry bib-entry-chicago' : 'bib-entry';
      paperSheetsHtml +=
        '<div class="paper-page-divider"><span>' + Export.escapeHtml(STYLE_CFG.bibTitle) + ' Page</span></div>' +
        '<article class="mla-paper" aria-label="' + Export.escapeHtml(STYLE_CFG.bibTitle) + ' preview">' +
          '<h3 class="' + bibTitleCls + '">' + Export.escapeHtml(STYLE_CFG.bibTitle) + '</h3>' +
          essay.bibliography.map(function (b) {
            return '<p class="' + bibEntryCls + '">' + b.html + '</p>';
          }).join('') +
        '</article>';
    }

    elPageContent.innerHTML =
      '<div class="page-header-bar">' +
        '<div>' +
          '<span class="page-kicker">Page ' + (currentIdx + 1) + ' \u00B7 ' + Export.escapeHtml(STYLE_CFG.shortName) + ' Preview &amp; Export</span>' +
          '<h2 class="page-title">' + Export.escapeHtml(STYLE_CFG.finalTitle) + '</h2>' +
          '<p class="page-description">' + Export.escapeHtml(STYLE_CFG.finalDesc) + '</p>' +
        '</div>' +
      '</div>' +

      '<div class="mla-toolbar">' +
        '<div class="mla-toolbar-actions">' +
          '<button type="button" class="btn btn-primary" id="btn-copy-essay">Copy Essay to Clipboard</button>' +
          '<button type="button" class="btn btn-secondary" id="btn-print-essay">Print / Save as PDF</button>' +
          '<button type="button" class="btn btn-outline-teal" id="btn-jump-review">Review &amp; Rubric \u2192</button>' +
        '</div>' +
        '<span class="word-count-badge">' +
          essay.nonEmptyParagraphs.length + ' ' + (essay.nonEmptyParagraphs.length === 1 ? 'paragraph' : 'paragraphs') +
          ' \u00B7 ' + essay.wordCount + ' ' + (essay.wordCount === 1 ? 'word' : 'words') +
          (essay.bibliography.length > 0 ? ' \u00B7 ' + essay.bibliography.length + ' ' + (essay.bibliography.length === 1 ? 'source' : 'sources') : '') +
        '</span>' +
      '</div>' +

      '<div class="assessment-status-banner' + (summary.isComplete ? ' is-complete' : '') + '">' +
        '<span>' + assessmentCalloutText + '</span>' +
      '</div>' +

      '<p class="mla-tip">' +
        '<strong>Google Docs Tip:</strong> Click <em>Copy Essay to Clipboard</em> and press <strong>Ctrl+V</strong> (or <strong>Cmd+V</strong>) in Google Docs to keep paragraph breaks, ' + Export.escapeHtml(STYLE_CFG.shortName) + ' spacing, and ' + Export.escapeHtml(STYLE_CFG.bibTitle) + ' hanging indents. For PDF export, choose <em>Save as PDF</em> and uncheck browser <em>Headers and footers</em>.' +
      '</p>' +

      emptyBannerHtml +

      '<div class="mla-sheet-wrapper">' +
        paperSheetsHtml +
      '</div>' +

      buildFooterNavHtml(pages, currentIdx);

    var btnJumpIntro = document.getElementById('btn-jump-intro');
    if (btnJumpIntro) {
      btnJumpIntro.addEventListener('click', function () {
        goToPage(1, '#intro-hook');
      });
    }

    document.getElementById('btn-jump-review').addEventListener('click', function () {
      goToPage(currentIdx + 1);
    });

    var btnCopy = document.getElementById('btn-copy-essay');
    btnCopy.addEventListener('click', async function () {
      var result = await Export.copyEssayToClipboard(state, ACTIVE_STYLE, ENABLED_SECTIONS);
      if (result.ok) {
        var originalLabel = btnCopy.textContent;
        btnCopy.textContent = '\u2713 Copied to Clipboard!';
        showToast('Essay copied! Paste into Google Docs with Ctrl+V or Cmd+V.');
        setTimeout(function () {
          btnCopy.textContent = originalLabel;
        }, 2200);
      } else if (result.reason === 'empty') {
        showToast('Write some text in your essay before copying.');
      } else {
        showToast('Could not access clipboard automatically. Try selecting the essay text manually.');
      }
    });

    var btnPrint = document.getElementById('btn-print-essay');
    btnPrint.addEventListener('click', function () {
      Export.printEssay(state, { styleId: ACTIVE_STYLE, enabledSections: ENABLED_SECTIONS });
    });

    Export.preparePrintBundle(state, { styleId: ACTIVE_STYLE, enabledSections: ENABLED_SECTIONS });
    wireFooterNav(currentIdx);
  }

  /* ========================================================================
     Review & Rubric Page: Interactive Checklist + 4-Level Proficiency Rubric
     ======================================================================== */
  function buildSelfEvalSummaryInnerHtml(summary) {
    var overallBadgeHtml = summary.overallLevel
      ? '<span class="level-badge level-badge--' + summary.overallLevel.code + '">' +
          Export.escapeHtml(summary.overallLevel.code) + ' \u2014 ' + Export.escapeHtml(summary.overallLevel.label) +
        '</span>'
      : '<span class="level-badge level-badge--none">Select scores above</span>';

    var breakdownChips = [];
    for (var i = Export.PROFICIENCY_LEVELS.length - 1; i >= 0; i--) {
      var lv = Export.PROFICIENCY_LEVELS[i];
      if (summary.levelCounts[lv.code] > 0) {
        breakdownChips.push(
          '<span class="level-chip level-badge--' + lv.code + '">' +
            summary.levelCounts[lv.code] + ' ' + lv.code +
          '</span>'
        );
      }
    }

    var traitRecapHtml = summary.traits
      .map(function (t) {
        var badgeCls = t.code ? 'level-badge level-badge--' + t.code : 'level-badge level-badge--none';
        var badgeText = t.code ? t.code + ' \u2014 ' + t.label : 'Not rated yet';
        return (
          '<div class="summary-trait-row">' +
            '<span class="summary-trait-name">' + Export.escapeHtml(t.name) + '</span>' +
            '<span class="' + badgeCls + '">' + Export.escapeHtml(badgeText) + '</span>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="summary-stats-grid">' +
        '<div class="summary-stat-card">' +
          '<span class="summary-stat-label">Pre-Submission Checklist</span>' +
          '<strong class="summary-stat-value">' + summary.checklistChecked + ' of ' + summary.checklistTotal + ' checked</strong>' +
        '</div>' +
        '<div class="summary-stat-card">' +
          '<span class="summary-stat-label">Rubric Traits Rated</span>' +
          '<strong class="summary-stat-value">' + summary.ratedCount + ' of ' + summary.rubricTotal + ' rated</strong>' +
        '</div>' +
        '<div class="summary-stat-card">' +
          '<span class="summary-stat-label">Overall Self-Assessment</span>' +
          '<div class="summary-stat-overall">' + overallBadgeHtml + '</div>' +
          (breakdownChips.length > 0
            ? '<div class="summary-breakdown-chips">' + breakdownChips.join('') + '</div>'
            : '') +
        '</div>' +
      '</div>' +
      '<div class="summary-trait-list">' + traitRecapHtml + '</div>'
    );
  }

  function renderReviewRubricPage(pages, currentIdx) {
    var summary = Export.buildSelfAssessmentSummary(state, ACTIVE_STYLE, ENABLED_SECTIONS);
    var rubricTraits = Export.getRubricTraits(ACTIVE_STYLE);

    var checklistHtml = summary.checklistItems
      .map(function (item) {
        return (
          '<label class="checklist-card' + (item.checked ? ' is-checked' : '') + '" data-checklist-card="' + item.id + '">' +
            '<input type="checkbox" class="checklist-checkbox" data-checklist-id="' + item.id + '"' +
              (item.checked ? ' checked' : '') + '>' +
            '<span class="checklist-custom-box" aria-hidden="true">' + (item.checked ? '\u2713' : '') + '</span>' +
            '<span class="checklist-text">' + Export.escapeHtml(item.text) + '</span>' +
          '</label>'
        );
      })
      .join('');

    var headerColsHtml = Export.PROFICIENCY_LEVELS.map(function (lv) {
      return (
        '<th scope="col" class="rubric-col-header rubric-col-' + lv.code + '">' +
          '<span class="rubric-code-pill level-badge--' + lv.code + '">' + lv.code + '</span>' +
          '<span class="rubric-col-title">' + Export.escapeHtml(lv.label) + '</span>' +
        '</th>'
      );
    }).join('');

    var rubricRowsHtml = rubricTraits.map(function (trait) {
      var selectedCode = state.review.rubric[trait.id] || '';
      var cellsHtml = Export.PROFICIENCY_LEVELS.map(function (lv) {
        var isSelected = selectedCode === lv.code;
        return (
          '<td class="rubric-td">' +
            '<button type="button" class="rubric-cell-btn' + (isSelected ? ' is-selected is-selected-' + lv.code : '') + '" ' +
              'role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '" ' +
              'data-trait-id="' + trait.id + '" data-level-code="' + lv.code + '">' +
              '<span class="rubric-cell-top">' +
                '<span class="rubric-cell-code">' + lv.code + '</span>' +
                '<span class="rubric-cell-selected-tag">' + (isSelected ? '\u2713 Selected' : 'Select') + '</span>' +
              '</span>' +
              '<span class="rubric-cell-desc">' + Export.escapeHtml(trait.descriptors[lv.code]) + '</span>' +
            '</button>' +
          '</td>'
        );
      }).join('');

      return (
        '<tr class="rubric-row" role="radiogroup" aria-label="' + Export.escapeHtml(trait.name) + '">' +
          '<th scope="row" class="rubric-trait-cell">' +
            '<span class="rubric-trait-title">' + Export.escapeHtml(trait.name) + '</span>' +
            '<span class="rubric-trait-current" data-trait-status="' + trait.id + '">' +
              (selectedCode ? 'Selected: ' + selectedCode : 'Click a box to rate') +
            '</span>' +
          '</th>' +
          cellsHtml +
        '</tr>'
      );
    }).join('');

    elPageContent.innerHTML =
      '<div class="page-header-bar">' +
        '<div>' +
          '<span class="page-kicker">Final Step \u00B7 Student Self-Assessment</span>' +
          '<h2 class="page-title">Review &amp; Self-Assessment Rubric</h2>' +
          '<p class="page-description">Check your ' + Export.escapeHtml(STYLE_CFG.shortName) + ' essay against the pre-submission checklist and click a proficiency level for each Trait of Writing. Your self-assessment summary is automatically included when you Print or Save as PDF.</p>' +
        '</div>' +
      '</div>' +

      /* Section 1: Pre-Submission Student Checklist */
      '<section class="review-section" aria-labelledby="checklist-heading">' +
        '<div class="review-section-header">' +
          '<div>' +
            '<h3 class="review-section-title" id="checklist-heading">1. Pre-Submission Student Checklist</h3>' +
            '<p class="review-section-sub">Check off each item once you have verified it in your ' + Export.escapeHtml(STYLE_CFG.shortName) + ' essay.</p>' +
          '</div>' +
          '<span class="word-count-badge' + (summary.checklistChecked === summary.checklistTotal ? ' is-complete' : '') + '" id="checklist-counter-badge">' +
            summary.checklistChecked + ' of ' + summary.checklistTotal + ' complete' +
          '</span>' +
        '</div>' +
        '<div class="checklist-stack">' + checklistHtml + '</div>' +
      '</section>' +

      /* Section 2: Interactive 4-Level Proficiency Rubric */
      '<section class="review-section" aria-labelledby="rubric-heading">' +
        '<div class="review-section-header">' +
          '<div>' +
            '<h3 class="review-section-title" id="rubric-heading">2. Traits of Writing Proficiency Rubric (DP, CP, PR, HP)</h3>' +
            '<p class="review-section-sub">Click one box in each row to highlight your self-assessed proficiency level.</p>' +
          '</div>' +
          '<span class="word-count-badge' + (summary.ratedCount === summary.rubricTotal ? ' is-complete' : '') + '" id="rubric-counter-badge">' +
            summary.ratedCount + ' of ' + summary.rubricTotal + ' traits rated' +
          '</span>' +
        '</div>' +
        '<div class="rubric-table-wrap">' +
          '<table class="rubric-table">' +
            '<thead>' +
              '<tr>' +
                '<th scope="col" class="rubric-corner-header">Traits of Writing</th>' +
                headerColsHtml +
              '</tr>' +
            '</thead>' +
            '<tbody>' + rubricRowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>' +

      /* Section 3: Self-Evaluation Summary & Export */
      '<section class="self-eval-summary" aria-labelledby="summary-heading">' +
        '<div class="self-eval-summary-header">' +
          '<div>' +
            '<h3 class="review-section-title" id="summary-heading">3. Your Self-Evaluation Summary</h3>' +
            '<p class="review-section-sub">This summary will print neatly on a separate page right after your ' + Export.escapeHtml(STYLE_CFG.shortName) + ' essay.</p>' +
          '</div>' +
          '<div class="mla-toolbar-actions">' +
            '<button type="button" class="btn btn-primary" id="btn-print-with-assessment">Print / Save Essay + Self-Assessment (PDF)</button>' +
            '<button type="button" class="btn btn-secondary" id="btn-copy-essay-review">Copy Essay to Clipboard</button>' +
          '</div>' +
        '</div>' +
        '<div id="self-eval-summary-body">' +
          buildSelfEvalSummaryInnerHtml(summary) +
        '</div>' +
      '</section>' +

      buildFooterNavHtml(pages, currentIdx);

    function refreshSummaryInPlace() {
      var updated = Export.buildSelfAssessmentSummary(state, ACTIVE_STYLE, ENABLED_SECTIONS);
      var checklistBadge = document.getElementById('checklist-counter-badge');
      checklistBadge.textContent = updated.checklistChecked + ' of ' + updated.checklistTotal + ' complete';
      checklistBadge.classList.toggle('is-complete', updated.checklistChecked === updated.checklistTotal);

      var rubricBadge = document.getElementById('rubric-counter-badge');
      rubricBadge.textContent = updated.ratedCount + ' of ' + updated.rubricTotal + ' traits rated';
      rubricBadge.classList.toggle('is-complete', updated.ratedCount === updated.rubricTotal);

      document.getElementById('self-eval-summary-body').innerHTML = buildSelfEvalSummaryInnerHtml(updated);
      Export.preparePrintBundle(state, { styleId: ACTIVE_STYLE, enabledSections: ENABLED_SECTIONS, includeAssessment: true });
      updateLiveBadgesWithoutRerender();
    }

    Export.preparePrintBundle(state, { styleId: ACTIVE_STYLE, enabledSections: ENABLED_SECTIONS, includeAssessment: true });

    // Wire interactive checklist checkboxes
    var checkboxes = elPageContent.querySelectorAll('.checklist-checkbox');
    for (var c = 0; c < checkboxes.length; c++) {
      (function (cb) {
        cb.addEventListener('change', function () {
          var id = cb.getAttribute('data-checklist-id');
          state.review.checklist[id] = cb.checked;
          var card = cb.closest('.checklist-card');
          if (card) {
            card.classList.toggle('is-checked', cb.checked);
            var box = card.querySelector('.checklist-custom-box');
            if (box) box.textContent = cb.checked ? '\u2713' : '';
          }
          saveState();
          refreshSummaryInPlace();
        });
      })(checkboxes[c]);
    }

    // Wire interactive rubric grid buttons
    var rubricBtns = elPageContent.querySelectorAll('.rubric-cell-btn');
    for (var b = 0; b < rubricBtns.length; b++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var traitId = btn.getAttribute('data-trait-id');
          var levelCode = btn.getAttribute('data-level-code');
          var current = state.review.rubric[traitId];
          var nextCode = current === levelCode ? '' : levelCode;
          state.review.rubric[traitId] = nextCode;

          var rowBtns = elPageContent.querySelectorAll('.rubric-cell-btn[data-trait-id="' + traitId + '"]');
          for (var k = 0; k < rowBtns.length; k++) {
            var rb = rowBtns[k];
            var rbCode = rb.getAttribute('data-level-code');
            var selected = rbCode === nextCode;
            rb.classList.remove('is-selected', 'is-selected-DP', 'is-selected-CP', 'is-selected-PR', 'is-selected-HP');
            if (selected) {
              rb.classList.add('is-selected', 'is-selected-' + rbCode);
            }
            rb.setAttribute('aria-checked', selected ? 'true' : 'false');
            var tag = rb.querySelector('.rubric-cell-selected-tag');
            if (tag) tag.textContent = selected ? '\u2713 Selected' : 'Select';
          }

          var traitStatus = elPageContent.querySelector('[data-trait-status="' + traitId + '"]');
          if (traitStatus) {
            traitStatus.textContent = nextCode ? 'Selected: ' + nextCode : 'Click a box to rate';
          }

          saveState();
          refreshSummaryInPlace();
        });
      })(rubricBtns[b]);
    }

    // Wire Print Essay + Self-Assessment button
    document.getElementById('btn-print-with-assessment').addEventListener('click', function () {
      Export.printEssay(state, { styleId: ACTIVE_STYLE, enabledSections: ENABLED_SECTIONS, includeAssessment: true });
    });

    // Wire Copy Essay button
    var btnCopyReview = document.getElementById('btn-copy-essay-review');
    btnCopyReview.addEventListener('click', async function () {
      var result = await Export.copyEssayToClipboard(state, ACTIVE_STYLE, ENABLED_SECTIONS);
      if (result.ok) {
        var orig = btnCopyReview.textContent;
        btnCopyReview.textContent = '\u2713 Copied to Clipboard!';
        showToast('Essay copied! Paste into Google Docs with Ctrl+V or Cmd+V.');
        setTimeout(function () {
          btnCopyReview.textContent = orig;
        }, 2200);
      } else if (result.reason === 'empty') {
        showToast('Write some text in your essay before copying.');
      } else {
        showToast('Could not access clipboard automatically. Try selecting the essay text manually.');
      }
    });

    wireFooterNav(currentIdx);
  }

  /* ========================================================================
     Student Mode: Pinned Assignment Banner & Local .json Backup Controls
     ======================================================================== */
  function initAssignmentBanner() {
    var banner = document.getElementById('assignment-banner');
    var titleEl = document.getElementById('assignment-banner-title');
    var instrEl = document.getElementById('assignment-banner-instructions');
    var toggleBtn = document.getElementById('btn-toggle-assignment-banner');
    if (!banner) return;

    var hasTitle = Boolean(ASSIGNMENT.title);
    var hasInstructions = Boolean(ASSIGNMENT.instructions);
    if (!hasTitle && !hasInstructions) {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;
    titleEl.textContent = ASSIGNMENT.title || (STYLE_CFG.shortName + ' Essay Assignment');
    if (hasInstructions) {
      instrEl.textContent = ASSIGNMENT.instructions;
      instrEl.hidden = false;
      toggleBtn.hidden = false;
      toggleBtn.addEventListener('click', function () {
        var nowHidden = !instrEl.hidden;
        instrEl.hidden = nowHidden;
        toggleBtn.setAttribute('aria-expanded', nowHidden ? 'false' : 'true');
        toggleBtn.textContent = nowHidden ? 'Show Instructions' : 'Hide Instructions';
      });
    } else {
      instrEl.hidden = true;
      toggleBtn.hidden = true;
    }
  }

  function initJsonBackupControls() {
    var btnExportJson = document.getElementById('btn-export-json');
    var btnImportJson = document.getElementById('btn-import-json');
    var fileInput = document.getElementById('json-import-input');

    if (btnExportJson) {
      btnExportJson.addEventListener('click', function () {
        var backupPayload = {
          app: 'Essay Blocks',
          format: ACTIVE_STYLE,
          assignmentTitle: ASSIGNMENT.title || '',
          exportedAt: new Date().toISOString(),
          essay: state
        };
        var blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        var fileSlug = slugifyAssignmentKey(
          (state.setup && state.setup.studentName ? state.setup.studentName + '-' : '') +
          (ASSIGNMENT.title || state.setup.title || (ACTIVE_STYLE + '-essay'))
        );
        a.href = url;
        a.download = fileSlug + '.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 1000);
        showToast('Saved local .json backup! Keep this file to resume on any Chromebook.');
      });
    }

    if (btnImportJson && fileInput) {
      btnImportJson.addEventListener('click', function () {
        fileInput.value = '';
        fileInput.click();
      });

      fileInput.addEventListener('change', function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (file.size > MAX_JSON_IMPORT_BYTES) {
          showToast('That file is too large (max 2 MB). Please select an essay .json backup.');
          return;
        }

        var reader = new FileReader();
        reader.onload = function () {
          try {
            var parsed = JSON.parse(String(reader.result || ''));
            var rawEssay = (parsed && parsed.essay && typeof parsed.essay === 'object') ? parsed.essay : parsed;
            if (!rawEssay || typeof rawEssay !== 'object' || (!rawEssay.setup && !rawEssay.intro && !rawEssay.bodyParagraphs)) {
              showToast('That file does not look like an Essay Blocks .json backup.');
              return;
            }

            var applyLoaded = function () {
              state = normalizeState(rawEssay);
              saveState();
              render();
              showToast('Loaded your essay backup from .json!');
            };

            var existingWords = Export.countEssayWords(state, ACTIVE_STYLE, ENABLED_SECTIONS);
            if (existingWords > 0) {
              openConfirmModal({
                title: 'Load Essay Backup?',
                message: 'Loading this .json file will replace your current local draft for this assignment. Continue?',
                confirmText: 'Yes, Load Backup',
                onConfirm: applyLoaded
              });
            } else {
              applyLoaded();
            }
          } catch (err) {
            showToast('Could not read that .json file. Please check that it is a valid backup.');
          }
        };
        reader.readAsText(file);
      });
    }
  }

  /* ========================================================================
     Teacher Home Page Controller (Default when ?mode=student is NOT present)
     ======================================================================== */
  function initTeacherHomePage() {
    var form = document.getElementById('teacher-builder-form');
    var titleInput = document.getElementById('teacher-assignment-title');
    var instructionsInput = document.getElementById('teacher-instructions');
    var sectionsGrid = document.getElementById('teacher-sections-grid');
    var errorEl = document.getElementById('teacher-builder-error');
    var btnLoadDemo = document.getElementById('btn-load-demo');
    var btnPreview = document.getElementById('btn-preview-student-link');
    var generatedBox = document.getElementById('generated-link-box');
    var generatedInput = document.getElementById('generated-link-input');
    var btnCopyGenerated = document.getElementById('btn-copy-generated-link');
    var btnOpenGenerated = document.getElementById('btn-open-generated-link');
    var btnPresetClassic = document.getElementById('btn-preset-classic');
    var btnPresetArg = document.getElementById('btn-preset-argument');
    var btnPresetAll = document.getElementById('btn-preset-all');

    if (!form) return;

    function getCheckedSections() {
      var map = {};
      for (var i = 0; i < ALL_SECTION_KEYS.length; i++) {
        map[ALL_SECTION_KEYS[i]] = false;
      }
      var boxes = sectionsGrid.querySelectorAll('input[type="checkbox"][name="section"]');
      for (var b = 0; b < boxes.length; b++) {
        map[boxes[b].value] = boxes[b].checked;
      }
      return map;
    }

    function applySectionPreset(keys) {
      var lookup = {};
      for (var i = 0; i < keys.length; i++) lookup[keys[i]] = true;
      var boxes = sectionsGrid.querySelectorAll('input[type="checkbox"][name="section"]');
      for (var b = 0; b < boxes.length; b++) {
        boxes[b].checked = Boolean(lookup[boxes[b].value]);
      }
      errorEl.hidden = true;
    }

    if (btnPresetClassic) {
      btnPresetClassic.addEventListener('click', function () {
        applySectionPreset(['hook', 'context', 'thesis', 'body1', 'body2', 'body3', 'conclusion', 'worksCited']);
      });
    }
    if (btnPresetArg) {
      btnPresetArg.addEventListener('click', function () {
        applySectionPreset(['hook', 'context', 'thesis', 'body1', 'body2', 'counterargument', 'conclusion', 'worksCited']);
      });
    }
    if (btnPresetAll) {
      btnPresetAll.addEventListener('click', function () {
        applySectionPreset(ALL_SECTION_KEYS);
      });
    }

    function buildValidatedLinkFromForm() {
      errorEl.hidden = true;
      var sections = getCheckedSections();
      var anyChecked = false;
      for (var i = 0; i < ALL_SECTION_KEYS.length; i++) {
        if (sections[ALL_SECTION_KEYS[i]]) {
          anyChecked = true;
          break;
        }
      }
      if (!anyChecked) {
        errorEl.textContent = 'Please select at least one Required Writing Section for your students.';
        errorEl.hidden = false;
        return null;
      }

      var title = titleInput.value.trim();
      var instructions = instructionsInput.value.trim();
      if (!title) {
        title = STYLE_CFG.shortName + ' Essay Assignment';
      }

      return buildStudentUrl({
        title: title,
        instructions: instructions,
        sections: sections
      });
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var studentUrl = buildValidatedLinkFromForm();
      if (!studentUrl) return;

      generatedInput.value = studentUrl;
      btnOpenGenerated.href = studentUrl;
      generatedBox.hidden = false;

      var copyRes = await Export.copyPlainTextToClipboard(studentUrl);
      if (copyRes.ok) {
        showToast('Student link generated & copied to clipboard!');
      } else {
        showToast('Student link generated! Select and copy the URL below.');
      }
      generatedInput.focus();
      generatedInput.select();
    });

    if (btnCopyGenerated) {
      btnCopyGenerated.addEventListener('click', async function () {
        if (!generatedInput.value) return;
        var res = await Export.copyPlainTextToClipboard(generatedInput.value);
        if (res.ok) {
          showToast('Student link copied to clipboard!');
        }
      });
    }

    if (btnPreview) {
      btnPreview.addEventListener('click', function () {
        var studentUrl = buildValidatedLinkFromForm();
        if (!studentUrl) return;
        window.location.href = studentUrl;
      });
    }

    if (btnLoadDemo) {
      btnLoadDemo.addEventListener('click', function () {
        var demoUrl = buildStudentUrl({
          title: 'The Outsiders: What Makes a True Hero?',
          instructions:
            'Write a clear, evidence-based essay answering: Who is the truest hero in S. E. Hinton\'s The Outsiders\u2014Ponyboy, Johnny, or Dally? Include a hook without naming the book, strong context and claim, at least two cited quotes using the Intentional Citation tool, a thoughtful counterargument & rebuttal, and a conclusion explaining why heroism still matters today.',
          sections: {
            hook: true,
            context: true,
            thesis: true,
            body1: true,
            body2: true,
            body3: true,
            counterargument: true,
            conclusion: true,
            worksCited: true
          }
        });
        window.location.href = demoUrl;
      });
    }
  }

  /* ========================================================================
     Master Render Loop & Browser Print Hook
     ======================================================================== */
  window.addEventListener('beforeprint', function () {
    if (!IS_STUDENT_MODE) return;
    var pages = getPages();
    var activePage = pages[state.currentPageIndex];
    var onReviewPage = activePage && activePage.type === 'review';
    Export.preparePrintBundle(state, {
      styleId: ACTIVE_STYLE,
      enabledSections: ENABLED_SECTIONS,
      includeAssessment: onReviewPage || Export.buildSelfAssessmentSummary(state, ACTIVE_STYLE, ENABLED_SECTIONS).hasAnyActivity
    });
  });

  function render() {
    var pages = getPages();
    if (state.currentPageIndex >= pages.length) {
      state.currentPageIndex = pages.length - 1;
    }
    if (state.currentPageIndex < 0) {
      state.currentPageIndex = 0;
    }

    var currentIdx = state.currentPageIndex;
    var page = pages[currentIdx];

    elMainContainer.classList.toggle(
      'is-wide',
      page.type === 'final' || page.type === 'review' || page.type === 'bibliography'
    );
    updateProgressAndMeta();

    if (page.type === 'setup') {
      renderSetupPage(pages, currentIdx);
    } else if (page.type === 'intro') {
      renderIntroPage(pages, currentIdx);
    } else if (page.type === 'body') {
      renderBodyPage(pages, currentIdx, page.bodyIndex);
    } else if (page.type === 'counterargument') {
      renderCounterargumentPage(pages, currentIdx);
    } else if (page.type === 'conclusion') {
      renderConclusionPage(pages, currentIdx);
    } else if (page.type === 'bibliography') {
      renderBibliographyPage(pages, currentIdx);
    } else if (page.type === 'final') {
      renderFinalEssayPage(pages, currentIdx);
    } else if (page.type === 'review') {
      renderReviewRubricPage(pages, currentIdx);
    }
  }

  // Entry Flow Switch: Teacher Home Page (default) vs. Distraction-Free Student View (?mode=student)
  if (IS_STUDENT_MODE) {
    initAssignmentBanner();
    initJsonBackupControls();
    render();
  } else {
    initTeacherHomePage();
  }
})();
