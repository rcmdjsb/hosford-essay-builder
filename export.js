/* ==========================================================================
   Essay Blocks — Export, Rubric & Multi-Style Formatting (export.js)
   Supports MLA (9th ed.), APA (7th ed.), and Chicago (17th ed. N&B).
   Handles paragraph + intentional citation stitching, Works Cited / References /
   Bibliography export, rich/plain clipboard copy for Google Docs, and PDF print.
   ========================================================================== */

(function (global) {
  'use strict';

  var Citations = global.EssayBlocksCitations;

  var MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  var BASE_CHECKLIST_ITEMS = [
    {
      id: 'hook',
      text: 'My hook describes the topic without naming it directly.'
    },
    {
      id: 'context',
      text: 'I introduced the title/topic in my context before stating my claim.'
    },
    {
      id: 'evidence',
      text: 'Every quote has both a summary and an explanation connecting back to the topic sentence.'
    },
    {
      id: 'conclusion',
      text: 'My conclusion restates my claim in new words and ends with why it matters.'
    },
    {
      id: 'mla',
      text: 'My MLA heading, title, and paragraph indents are complete.'
    }
  ];

  var PROFICIENCY_LEVELS = [
    { code: 'DP', label: 'Developing Proficiency', score: 1 },
    { code: 'CP', label: 'Close to Proficiency', score: 2 },
    { code: 'PR', label: 'Proficient', score: 3 },
    { code: 'HP', label: 'Highly Proficient', score: 4 }
  ];

  var LEVEL_BY_CODE = Object.create(null);
  for (var l = 0; l < PROFICIENCY_LEVELS.length; l++) {
    LEVEL_BY_CODE[PROFICIENCY_LEVELS[l].code] = PROFICIENCY_LEVELS[l];
  }

  var BASE_RUBRIC_TRAITS = [
    {
      id: 'ideas',
      name: 'Ideas & Claim',
      descriptors: {
        DP: 'Claim is missing or unclear; ideas wander off-topic or need much more development.',
        CP: 'Claim is present, though broad or slightly unclear; most ideas connect to the topic.',
        PR: 'Clear, focused claim stated in the introduction and supported consistently across all paragraphs.',
        HP: 'Insightful, compelling claim sustained throughout with original ideas and a memorable "why it matters" takeaway.'
      }
    },
    {
      id: 'organization',
      name: 'Organization & Chunking',
      descriptors: {
        DP: 'Paragraphs are missing key parts (hook, topic sentences, or conclusion); ideas feel out of order.',
        CP: 'Most essay parts are present, though transitions or paragraph chunk order feel choppy in spots.',
        PR: 'Logical flow from hook, context, and claim through chunked body paragraphs to a clear restated conclusion.',
        HP: 'Seamless transitions and purposeful paragraph chunking guide the reader smoothly from an engaging hook to a strong ending.'
      }
    },
    {
      id: 'evidence',
      name: 'Evidence & Elaboration',
      descriptors: {
        DP: 'Little or no text evidence; quotes appear without summary or explanation.',
        CP: 'Includes quotes with brief summary, but explanations only partially prove the topic sentence.',
        PR: 'Relevant quotes are paired with clear summaries and solid explanations that prove each topic sentence.',
        HP: 'Well-chosen, smoothly integrated evidence paired with deep, persuasive analysis that convincingly proves the claim.'
      }
    },
    {
      id: 'voice',
      name: 'Voice & Word Choice',
      descriptors: {
        DP: 'Language is overly casual, repetitive, or unclear; academic voice feels inconsistent.',
        CP: 'Mostly appropriate academic tone with some strong words, though phrasing repeats at times.',
        PR: 'Clear, confident academic voice with precise vocabulary appropriate for a middle school essay.',
        HP: 'Engaging, authoritative voice with vivid, exact word choice and varied sentences that hold the reader\'s interest.'
      }
    },
    {
      id: 'conventions',
      name: 'Conventions & MLA Format',
      descriptors: {
        DP: 'Frequent grammar, spelling, or punctuation errors; MLA heading, title, or indents are missing.',
        CP: 'Some spelling, grammar, or punctuation errors or minor MLA formatting mistakes remain.',
        PR: 'Strong spelling, grammar, and punctuation; complete 4-line MLA heading, centered title, double-spacing, and 0.5" indents.',
        HP: 'Polished, virtually error-free conventions and spotless MLA formatting ready to publish.'
      }
    }
  ];

  function getChecklistItems(styleId, enabledSections) {
    var cfg = Citations.getStyleConfig(styleId);
    var sec = enabledSections || null;
    return BASE_CHECKLIST_ITEMS.filter(function (item) {
      if (!sec) return true;
      if (item.id === 'hook') return Boolean(sec.hook);
      if (item.id === 'context') return Boolean(sec.context || sec.thesis);
      if (item.id === 'evidence') return Boolean(sec.body1 || sec.body2 || sec.body3 || sec.counterargument);
      if (item.id === 'conclusion') return Boolean(sec.conclusion);
      return true;
    }).map(function (item) {
      if (item.id === 'mla') {
        return { id: item.id, text: cfg.checklistFinalItem };
      }
      return { id: item.id, text: item.text };
    });
  }

  function getRubricTraits(styleId) {
    var cfg = Citations.getStyleConfig(styleId);
    return BASE_RUBRIC_TRAITS.map(function (trait) {
      if (trait.id === 'conventions') {
        return {
          id: trait.id,
          name: cfg.rubricConventionsTrait,
          descriptors: cfg.rubricConventionsDescriptors
        };
      }
      return trait;
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeCssString(str) {
    return String(str || '')
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/</g, '\\3C ')
      .replace(/>/g, '\\3E ')
      .replace(/\r?\n/g, ' ')
      .slice(0, 120);
  }

  function cleanChunk(text) {
    if (!text) return '';
    return String(text)
      .replace(/\r\n/g, '\n')
      .replace(/\s*\n+\s*/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  function stitchParagraphParts(parts) {
    var htmlPieces = [];
    var textPieces = [];
    for (var i = 0; i < parts.length; i++) {
      var item = parts[i];
      if (!item) continue;
      if (typeof item === 'string') {
        var c = cleanChunk(item);
        if (c) {
          htmlPieces.push(escapeHtml(c));
          textPieces.push(c);
        }
      } else if (item.text) {
        htmlPieces.push(item.html);
        textPieces.push(item.text);
      }
    }
    return {
      html: htmlPieces.join(' '),
      text: textPieces.join(' ')
    };
  }

  function stitchParagraph(parts) {
    return stitchParagraphParts(parts).text;
  }

  function extractLastName(studentName) {
    var trimmed = cleanChunk(studentName);
    if (!trimmed) return '';
    var tokens = trimmed.split(' ');
    return tokens[tokens.length - 1];
  }

  function formatTodayMla() {
    var now = new Date();
    return now.getDate() + ' ' + MONTHS[now.getMonth()] + ' ' + now.getFullYear();
  }

  function formatTodayForStyle(styleId) {
    var now = new Date();
    if (styleId === 'apa' || styleId === 'chicago') {
      return MONTHS[now.getMonth()] + ' ' + now.getDate() + ', ' + now.getFullYear();
    }
    return formatTodayMla();
  }

  function countWordsInText(text) {
    var trimmed = cleanChunk(text);
    if (!trimmed) return 0;
    return trimmed.split(' ').filter(Boolean).length;
  }

  /**
   * Builds the complete stitched essay structure, including intentional citations,
   * optional Counterargument paragraph, Chicago footnotes, and alphabetized bibliography.
   */
  function buildAssembledEssay(state, styleId, enabledSections) {
    var activeStyle = styleId || 'mla';
    var sec = enabledSections || null;
    var setup = state.setup || {};
    var intro = state.intro || {};
    var bodyParagraphs = Array.isArray(state.bodyParagraphs) ? state.bodyParagraphs : [];
    var counterarg = state.counterargument || {};
    var conclusion = state.conclusion || {};
    var sources = Array.isArray(state.sources) ? state.sources : [];

    var sourceById = Object.create(null);
    for (var s = 0; s < sources.length; s++) {
      if (sources[s] && typeof sources[s].id === 'string') {
        sourceById[sources[s].id] = sources[s];
      }
    }

    var header = {
      studentName: cleanChunk(setup.studentName),
      teacherName: cleanChunk(setup.teacherName),
      classPeriod: cleanChunk(setup.classPeriod),
      date: cleanChunk(setup.date),
      school: cleanChunk(setup.school),
      subtitle: cleanChunk(setup.subtitle)
    };

    var title = cleanChunk(setup.title);
    var lastName = extractLastName(header.studentName);

    var paragraphs = [];
    var footnotes = [];
    var seenChicagoSources = Object.create(null);

    function stitchTextWithOptionalCitation(rawText, citationObj) {
      var textClean = cleanChunk(rawText);
      if (!textClean) return null;
      var sourceObj = citationObj && citationObj.sourceId ? sourceById[citationObj.sourceId] : null;
      if (!sourceObj) return textClean;

      var citationInfo = null;
      if (activeStyle === 'chicago') {
        var noteNumber = footnotes.length + 1;
        var isSubsequent = Boolean(seenChicagoSources[sourceObj.id]);
        seenChicagoSources[sourceObj.id] = true;
        footnotes.push(
          Citations.formatChicagoFootnote(sourceObj, citationObj.locator, noteNumber, isSubsequent)
        );
        citationInfo = { noteNumber: noteNumber };
      } else {
        citationInfo = {
          inText: Citations.formatInTextCitation(sourceObj, citationObj, activeStyle)
        };
      }
      return Citations.stitchQuoteWithCitation(textClean, citationInfo, activeStyle);
    }

    // Introduction Paragraph
    if (!sec || sec.hook || sec.context || sec.thesis) {
      var introParts = [];
      if (!sec || sec.hook) introParts.push(intro.hook);
      if (!sec || sec.context) introParts.push(intro.context);
      if (!sec || sec.thesis) introParts.push(intro.claim);
      var introStitched = stitchParagraphParts(introParts);
      paragraphs.push({
        key: 'intro',
        label: 'Introduction',
        text: introStitched.text,
        html: introStitched.html
      });
    }

    // Body Paragraphs 1..N (with intentional citation stitching)
    if (!sec || sec.body1 || sec.body2 || sec.body3) {
      for (var i = 0; i < bodyParagraphs.length; i++) {
        var bp = bodyParagraphs[i] || {};
        var pieces = [bp.topicSentence];
        var chunks = Array.isArray(bp.evidenceChunks) ? bp.evidenceChunks : [];

        for (var j = 0; j < chunks.length; j++) {
          var ch = chunks[j] || {};
          var quotePiece = stitchTextWithOptionalCitation(ch.quote, ch.citation);
          if (quotePiece) pieces.push(quotePiece);
          pieces.push(ch.summary, ch.explanation);
        }

        pieces.push(bp.concludingSentence);
        var bpStitched = stitchParagraphParts(pieces);

        paragraphs.push({
          key: 'body-' + i,
          label: 'Body Paragraph ' + (i + 1),
          text: bpStitched.text,
          html: bpStitched.html
        });
      }
    }

    // Counterargument & Rebuttal Paragraph (when enabled or populated)
    var hasCounterText = Boolean(
      cleanChunk(counterarg.counterclaim) ||
      cleanChunk(counterarg.rebuttal) ||
      cleanChunk(counterarg.tieBack)
    );
    if ((sec && sec.counterargument) || (!sec && hasCounterText)) {
      var counterPieces = [
        counterarg.counterclaim,
        stitchTextWithOptionalCitation(counterarg.rebuttal, counterarg.citation),
        counterarg.tieBack
      ];
      var counterStitched = stitchParagraphParts(counterPieces);
      paragraphs.push({
        key: 'counterargument',
        label: 'Counterargument',
        text: counterStitched.text,
        html: counterStitched.html
      });
    }

    // Conclusion Paragraph
    if (!sec || sec.conclusion) {
      var concStitched = stitchParagraphParts([
        conclusion.restatedClaim,
        conclusion.summaryOfBody,
        conclusion.whyItMatters
      ]);
      paragraphs.push({
        key: 'conclusion',
        label: 'Conclusion',
        text: concStitched.text,
        html: concStitched.html
      });
    }

    var nonEmptyParagraphs = paragraphs.filter(function (p) {
      return p.text.length > 0;
    });

    var wordCount = 0;
    for (var k = 0; k < nonEmptyParagraphs.length; k++) {
      wordCount += countWordsInText(nonEmptyParagraphs[k].text);
    }

    var bibliography = Citations.buildBibliography(state, activeStyle);

    return {
      styleId: activeStyle,
      header: header,
      lastName: lastName,
      title: title,
      paragraphs: paragraphs,
      nonEmptyParagraphs: nonEmptyParagraphs,
      footnotes: footnotes,
      bibliography: bibliography,
      wordCount: wordCount
    };
  }

  function countEssayWords(state, styleId, enabledSections) {
    return buildAssembledEssay(state, styleId, enabledSections).wordCount;
  }

  /**
   * Computes checklist and 4-level proficiency rubric summary metrics.
   */
  function buildSelfAssessmentSummary(state, styleId, enabledSections) {
    var review = (state && state.review) || {};
    var checklistState = review.checklist || {};
    var rubricState = review.rubric || {};
    var checklistDefs = getChecklistItems(styleId, enabledSections);
    var rubricDefs = getRubricTraits(styleId);

    var checklistItems = [];
    var checklistChecked = 0;
    for (var i = 0; i < checklistDefs.length; i++) {
      var item = checklistDefs[i];
      var checked = Boolean(checklistState[item.id]);
      if (checked) checklistChecked += 1;
      checklistItems.push({
        id: item.id,
        text: item.text,
        checked: checked
      });
    }

    var traits = [];
    var levelCounts = { DP: 0, CP: 0, PR: 0, HP: 0 };
    var ratedCount = 0;
    var scoreSum = 0;

    for (var t = 0; t < rubricDefs.length; t++) {
      var trait = rubricDefs[t];
      var code = rubricState[trait.id] || '';
      var levelObj = LEVEL_BY_CODE[code] || null;
      if (levelObj) {
        ratedCount += 1;
        scoreSum += levelObj.score;
        levelCounts[levelObj.code] += 1;
      }
      traits.push({
        id: trait.id,
        name: trait.name,
        code: levelObj ? levelObj.code : '',
        label: levelObj ? levelObj.label : 'Not rated yet',
        descriptor: levelObj ? trait.descriptors[levelObj.code] : ''
      });
    }

    var overallLevel = null;
    var averageScore = 0;
    if (ratedCount > 0) {
      averageScore = scoreSum / ratedCount;
      var rounded = Math.max(1, Math.min(4, Math.round(averageScore)));
      overallLevel = PROFICIENCY_LEVELS[rounded - 1];
    }

    return {
      checklistItems: checklistItems,
      checklistChecked: checklistChecked,
      checklistTotal: checklistDefs.length,
      traits: traits,
      ratedCount: ratedCount,
      rubricTotal: rubricDefs.length,
      levelCounts: levelCounts,
      averageScore: averageScore,
      overallLevel: overallLevel,
      hasAnyActivity: checklistChecked > 0 || ratedCount > 0,
      isComplete: checklistChecked === checklistDefs.length && ratedCount === rubricDefs.length
    };
  }

  /**
   * Builds plain text with preserved paragraph breaks for universal pasting.
   */
  function buildPlainText(state, styleId, enabledSections) {
    var activeStyle = styleId || 'mla';
    var cfg = Citations.getStyleConfig(activeStyle);
    var essay = buildAssembledEssay(state, activeStyle, enabledSections);
    var blocks = [];

    if (activeStyle === 'apa') {
      var apaTitleBlock = [
        essay.title,
        essay.header.studentName,
        essay.header.school,
        essay.header.classPeriod,
        essay.header.teacherName,
        essay.header.date
      ].filter(Boolean);
      if (apaTitleBlock.length) blocks.push(apaTitleBlock.join('\n'));
      if (essay.title) blocks.push(essay.title);
    } else if (activeStyle === 'chicago') {
      var chiTitleBlock = [
        essay.title,
        essay.header.subtitle,
        essay.header.studentName,
        essay.header.classPeriod,
        essay.header.teacherName,
        essay.header.date
      ].filter(Boolean);
      if (chiTitleBlock.length) blocks.push(chiTitleBlock.join('\n'));
    } else {
      var headerLines = [
        essay.header.studentName,
        essay.header.teacherName,
        essay.header.classPeriod,
        essay.header.date
      ].filter(Boolean);
      if (headerLines.length) blocks.push(headerLines.join('\n'));
      if (essay.title) blocks.push(essay.title);
    }

    for (var i = 0; i < essay.nonEmptyParagraphs.length; i++) {
      blocks.push('\t' + essay.nonEmptyParagraphs[i].text);
    }

    if (activeStyle === 'chicago' && essay.footnotes.length > 0) {
      var fnLines = ['Notes'].concat(
        essay.footnotes.map(function (fn) {
          return fn.text;
        })
      );
      blocks.push(fnLines.join('\n'));
    }

    if (essay.bibliography.length > 0) {
      var bibLines = [cfg.bibTitle].concat(
        essay.bibliography.map(function (b) {
          return b.text;
        })
      );
      blocks.push(bibLines.join('\n'));
    }

    return blocks.join('\n\n');
  }

  /**
   * Builds rich HTML for Google Docs pasting (Times New Roman 12pt, double-spaced,
   * centered title, 0.5-inch first-line indents, and hanging-indent bibliography).
   */
  function buildClipboardHtml(state, styleId, enabledSections) {
    var activeStyle = styleId || 'mla';
    var cfg = Citations.getStyleConfig(activeStyle);
    var essay = buildAssembledEssay(state, activeStyle, enabledSections);
    var baseStyle =
      "font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2; color: #000000; margin: 0; padding: 0;";

    var parts = [];
    parts.push('<div style="' + baseStyle + '">');

    if (activeStyle === 'apa') {
      if (essay.title) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: center; font-weight: bold;">' +
            escapeHtml(essay.title) +
          '</p>'
        );
      }
      var apaMeta = [
        essay.header.studentName,
        essay.header.school,
        essay.header.classPeriod,
        essay.header.teacherName,
        essay.header.date
      ].filter(Boolean);
      for (var am = 0; am < apaMeta.length; am++) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: center;">' +
            escapeHtml(apaMeta[am]) +
          '</p>'
        );
      }
      parts.push('<p style="' + baseStyle + '">&nbsp;</p>');
      if (essay.title) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: center; font-weight: bold;">' +
            escapeHtml(essay.title) +
          '</p>'
        );
      }
    } else if (activeStyle === 'chicago') {
      if (essay.title) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: center; font-weight: normal;">' +
            escapeHtml(essay.title) +
          '</p>'
        );
      }
      if (essay.header.subtitle) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: center; font-weight: normal;">' +
            escapeHtml(essay.header.subtitle) +
          '</p>'
        );
      }
      var chiMeta = [
        essay.header.studentName,
        essay.header.classPeriod,
        essay.header.teacherName,
        essay.header.date
      ].filter(Boolean);
      for (var cm = 0; cm < chiMeta.length; cm++) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: center;">' +
            escapeHtml(chiMeta[cm]) +
          '</p>'
        );
      }
      parts.push('<p style="' + baseStyle + '">&nbsp;</p>');
    } else {
      var headerLines = [
        essay.header.studentName,
        essay.header.teacherName,
        essay.header.classPeriod,
        essay.header.date
      ].filter(Boolean);

      for (var h = 0; h < headerLines.length; h++) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: left; text-indent: 0;">' +
            escapeHtml(headerLines[h]) +
          '</p>'
        );
      }

      if (essay.title) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: center; text-indent: 0; font-weight: normal;">' +
            escapeHtml(essay.title) +
          '</p>'
        );
      }
    }

    for (var i = 0; i < essay.nonEmptyParagraphs.length; i++) {
      parts.push(
        '<p style="' + baseStyle + ' text-align: left; text-indent: 0.5in;">' +
          essay.nonEmptyParagraphs[i].html +
        '</p>'
      );
    }

    if (activeStyle === 'chicago' && essay.footnotes.length > 0) {
      parts.push('<p style="' + baseStyle + '">&nbsp;</p>');
      parts.push('<p style="' + baseStyle + ' text-align: center; font-weight: normal;">Notes</p>');
      for (var f = 0; f < essay.footnotes.length; f++) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: left; text-indent: 0.5in; line-height: 1.5;">' +
            essay.footnotes[f].html +
          '</p>'
        );
      }
    }

    if (essay.bibliography.length > 0) {
      var bibTitleWeight = activeStyle === 'apa' ? 'bold' : 'normal';
      parts.push('<p style="' + baseStyle + '">&nbsp;</p>');
      parts.push(
        '<p style="' + baseStyle + ' text-align: center; font-weight: ' + bibTitleWeight + ';">' +
          escapeHtml(cfg.bibTitle) +
        '</p>'
      );
      for (var b = 0; b < essay.bibliography.length; b++) {
        parts.push(
          '<p style="' + baseStyle + ' text-align: left; padding-left: 0.5in; text-indent: -0.5in;">' +
            essay.bibliography[b].html +
          '</p>'
        );
      }
    }

    parts.push('</div>');
    return parts.join('');
  }

  function buildBibliographyClipboardPayload(state, styleId) {
    var activeStyle = styleId || 'mla';
    var cfg = Citations.getStyleConfig(activeStyle);
    var bib = Citations.buildBibliography(state, activeStyle);
    if (bib.length === 0) return { html: '', text: '' };

    var baseStyle =
      "font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2; color: #000000; margin: 0; padding: 0;";
    var weight = activeStyle === 'apa' ? 'bold' : 'normal';

    var htmlParts = ['<div style="' + baseStyle + '">'];
    htmlParts.push(
      '<p style="' + baseStyle + ' text-align: center; font-weight: ' + weight + ';">' +
        escapeHtml(cfg.bibTitle) +
      '</p>'
    );
    var textLines = [cfg.bibTitle];

    for (var i = 0; i < bib.length; i++) {
      htmlParts.push(
        '<p style="' + baseStyle + ' text-align: left; padding-left: 0.5in; text-indent: -0.5in;">' +
          bib[i].html +
        '</p>'
      );
      textLines.push(bib[i].text);
    }
    htmlParts.push('</div>');

    return {
      html: htmlParts.join(''),
      text: textLines.join('\n\n')
    };
  }

  function legacyCopyPlainText(text) {
    var textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();

    var success = false;
    try {
      success = document.execCommand('copy');
    } catch (err) {
      success = false;
    }

    document.body.removeChild(textarea);
    return success;
  }

  async function writeRichOrPlainClipboard(htmlText, plainText) {
    if (!plainText || !plainText.trim()) {
      return { ok: false, reason: 'empty' };
    }

    if (
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      try {
        var item = new ClipboardItem({
          'text/html': new Blob([htmlText], { type: 'text/html' }),
          'text/plain': new Blob([plainText], { type: 'text/plain' })
        });
        await navigator.clipboard.write([item]);
        return { ok: true, mode: 'rich' };
      } catch (err) {
        // Fall through
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(plainText);
        return { ok: true, mode: 'plain' };
      } catch (err) {
        // Fall through
      }
    }

    var fallbackOk = legacyCopyPlainText(plainText);
    return fallbackOk
      ? { ok: true, mode: 'plain' }
      : { ok: false, reason: 'blocked' };
  }

  async function copyPlainTextToClipboard(text) {
    if (!text || !String(text).trim()) {
      return { ok: false, reason: 'empty' };
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(String(text));
        return { ok: true, mode: 'plain' };
      } catch (err) {
        // Fall through
      }
    }
    var fallbackOk = legacyCopyPlainText(String(text));
    return fallbackOk ? { ok: true, mode: 'plain' } : { ok: false, reason: 'blocked' };
  }

  async function copyEssayToClipboard(state, styleId, enabledSections) {
    var activeStyle = styleId || 'mla';
    return writeRichOrPlainClipboard(
      buildClipboardHtml(state, activeStyle, enabledSections),
      buildPlainText(state, activeStyle, enabledSections)
    );
  }

  async function copyBibliographyToClipboard(state, styleId) {
    var payload = buildBibliographyClipboardPayload(state, styleId || 'mla');
    return writeRichOrPlainClipboard(payload.html, payload.text);
  }

  /**
   * Builds the full printable HTML bundle: formatted essay (MLA / APA / Chicago),
   * Works Cited / References / Bibliography page (if sources exist), and
   * Student Self-Assessment Summary page (when active).
   */
  function buildPrintBundleHtml(state, options) {
    var opts = options || {};
    var activeStyle = opts.styleId || 'mla';
    var enabledSections = opts.enabledSections || null;
    var cfg = Citations.getStyleConfig(activeStyle);
    var essay = buildAssembledEssay(state, activeStyle, enabledSections);
    var summary = buildSelfAssessmentSummary(state, activeStyle, enabledSections);
    var includeAssessment = opts.includeAssessment !== undefined
      ? Boolean(opts.includeAssessment)
      : summary.hasAnyActivity;

    var paragraphsHtml = essay.nonEmptyParagraphs
      .map(function (p) {
        return '<p class="mla-paragraph">' + p.html + '</p>';
      })
      .join('');

    var essaySection = '';

    if (activeStyle === 'apa') {
      var apaTitlePage =
        '<section class="mla-paper print-title-page">' +
          '<div class="mla-running-header">1</div>' +
          '<div class="title-page-apa-block">' +
            (essay.title ? '<p class="apa-title-bold">' + escapeHtml(essay.title) + '</p>' : '') +
            '<p class="title-page-spacer">&nbsp;</p>' +
            (essay.header.studentName ? '<p class="title-page-line">' + escapeHtml(essay.header.studentName) + '</p>' : '') +
            (essay.header.school ? '<p class="title-page-line">' + escapeHtml(essay.header.school) + '</p>' : '') +
            (essay.header.classPeriod ? '<p class="title-page-line">' + escapeHtml(essay.header.classPeriod) + '</p>' : '') +
            (essay.header.teacherName ? '<p class="title-page-line">' + escapeHtml(essay.header.teacherName) + '</p>' : '') +
            (essay.header.date ? '<p class="title-page-line">' + escapeHtml(essay.header.date) + '</p>' : '') +
          '</div>' +
        '</section>';

      var apaBody =
        '<article class="mla-paper print-mla-section print-page-break">' +
          (essay.title ? '<h1 class="mla-title apa-title-bold">' + escapeHtml(essay.title) + '</h1>' : '') +
          paragraphsHtml +
        '</article>';

      essaySection = apaTitlePage + apaBody;
    } else if (activeStyle === 'chicago') {
      var chiTitlePage =
        '<section class="mla-paper print-title-page">' +
          '<div class="title-page-chicago-top">' +
            (essay.title ? '<p class="chicago-title-main">' + escapeHtml(essay.title) + '</p>' : '') +
            (essay.header.subtitle ? '<p class="title-page-line">' + escapeHtml(essay.header.subtitle) + '</p>' : '') +
          '</div>' +
          '<div class="title-page-chicago-bottom">' +
            (essay.header.studentName ? '<p class="title-page-line">' + escapeHtml(essay.header.studentName) + '</p>' : '') +
            (essay.header.classPeriod ? '<p class="title-page-line">' + escapeHtml(essay.header.classPeriod) + '</p>' : '') +
            (essay.header.teacherName ? '<p class="title-page-line">' + escapeHtml(essay.header.teacherName) + '</p>' : '') +
            (essay.header.date ? '<p class="title-page-line">' + escapeHtml(essay.header.date) + '</p>' : '') +
          '</div>' +
        '</section>';

      var chiFootnotesHtml = essay.footnotes.length > 0
        ? '<div class="chicago-footnotes-block">' +
            '<hr class="chicago-fn-rule">' +
            essay.footnotes.map(function (fn) {
              return '<p class="chicago-fn-item">' + fn.html + '</p>';
            }).join('') +
          '</div>'
        : '';

      var chiBody =
        '<article class="mla-paper print-mla-section print-page-break">' +
          paragraphsHtml +
          chiFootnotesHtml +
        '</article>';

      essaySection = chiTitlePage + chiBody;
    } else {
      // MLA 9th Edition
      var headerHtml = [
        essay.header.studentName,
        essay.header.teacherName,
        essay.header.classPeriod,
        essay.header.date
      ]
        .filter(Boolean)
        .map(function (line) {
          return '<p class="mla-heading-line">' + escapeHtml(line) + '</p>';
        })
        .join('');

      var titleHtml = essay.title
        ? '<h1 class="mla-title">' + escapeHtml(essay.title) + '</h1>'
        : '';

      var runningHeaderHtml = essay.lastName
        ? '<div class="mla-running-header">' + escapeHtml(essay.lastName) + ' 1</div>'
        : '<div class="mla-running-header">1</div>';

      essaySection =
        '<article class="mla-paper print-mla-section">' +
          runningHeaderHtml +
          '<div class="mla-heading-block">' + headerHtml + '</div>' +
          titleHtml +
          paragraphsHtml +
        '</article>';
    }

    // Works Cited / References / Bibliography Page
    var bibSection = '';
    if (essay.bibliography.length > 0) {
      var bibTitleClass = activeStyle === 'apa' ? 'mla-title apa-title-bold' : 'mla-title';
      var bibEntryClass = activeStyle === 'chicago' ? 'bib-entry bib-entry-chicago' : 'bib-entry';
      bibSection =
        '<section class="mla-paper print-bib-section print-page-break">' +
          '<h2 class="' + bibTitleClass + '">' + escapeHtml(cfg.bibTitle) + '</h2>' +
          essay.bibliography.map(function (b) {
            return '<p class="' + bibEntryClass + '">' + b.html + '</p>';
          }).join('') +
        '</section>';
    }

    if (!includeAssessment) {
      return essaySection + bibSection;
    }

    var metaBits = [];
    if (essay.header.studentName) metaBits.push('<strong>Student:</strong> ' + escapeHtml(essay.header.studentName));
    if (essay.header.classPeriod) metaBits.push('<strong>Class/Period:</strong> ' + escapeHtml(essay.header.classPeriod));
    if (essay.header.date) metaBits.push('<strong>Date:</strong> ' + escapeHtml(essay.header.date));
    if (essay.title) metaBits.push('<strong>Essay Title:</strong> ' + escapeHtml(essay.title));
    metaBits.push('<strong>Format:</strong> ' + escapeHtml(cfg.shortName));

    var checklistRows = summary.checklistItems
      .map(function (item) {
        var mark = item.checked ? '\u2611' : '\u2610';
        var cls = item.checked ? 'print-check-item is-checked' : 'print-check-item';
        return (
          '<li class="' + cls + '">' +
            '<span class="print-check-box">' + mark + '</span>' +
            '<span>' + escapeHtml(item.text) + '</span>' +
          '</li>'
        );
      })
      .join('');

    var rubricRows = summary.traits
      .map(function (t) {
        var badgeCls = t.code ? 'print-level-badge level-' + t.code : 'print-level-badge level-none';
        var badgeText = t.code ? t.code + ' \u2014 ' + t.label : 'Not rated';
        var descText = t.descriptor || 'No level selected yet.';
        return (
          '<tr>' +
            '<td class="print-trait-name">' + escapeHtml(t.name) + '</td>' +
            '<td class="print-trait-score"><span class="' + badgeCls + '">' + escapeHtml(badgeText) + '</span></td>' +
            '<td class="print-trait-desc">' + escapeHtml(descText) + '</td>' +
          '</tr>'
        );
      })
      .join('');

    var overallText = summary.overallLevel
      ? summary.overallLevel.code + ' \u2014 ' + summary.overallLevel.label
      : 'Not rated yet';

    var breakdownParts = [];
    for (var p = PROFICIENCY_LEVELS.length - 1; p >= 0; p--) {
      var lv = PROFICIENCY_LEVELS[p];
      if (summary.levelCounts[lv.code] > 0) {
        breakdownParts.push(summary.levelCounts[lv.code] + ' ' + lv.code);
      }
    }
    var breakdownText = breakdownParts.length > 0 ? breakdownParts.join(' \u00B7 ') : 'No traits rated yet';

    var assessmentSection =
      '<section class="print-self-assessment">' +
        '<header class="print-sa-header">' +
          '<div class="print-sa-kicker">Essay Blocks \u00B7 ' + escapeHtml(cfg.fullName) + '</div>' +
          '<h2 class="print-sa-title">Student Self-Assessment Summary</h2>' +
          (metaBits.length > 0
            ? '<div class="print-sa-meta">' + metaBits.join(' &nbsp;|&nbsp; ') + '</div>'
            : '') +
        '</header>' +

        '<div class="print-sa-overview">' +
          '<div class="print-sa-stat">' +
            '<div class="print-sa-stat-label">Pre-Submission Checklist</div>' +
            '<div class="print-sa-stat-value">' + summary.checklistChecked + ' of ' + summary.checklistTotal + ' Checked</div>' +
          '</div>' +
          '<div class="print-sa-stat">' +
            '<div class="print-sa-stat-label">Rubric Traits Rated</div>' +
            '<div class="print-sa-stat-value">' + summary.ratedCount + ' of ' + summary.rubricTotal + ' Traits</div>' +
          '</div>' +
          '<div class="print-sa-stat">' +
            '<div class="print-sa-stat-label">Overall Self-Evaluation</div>' +
            '<div class="print-sa-stat-value">' + escapeHtml(overallText) + '</div>' +
            '<div class="print-sa-stat-sub">' + escapeHtml(breakdownText) + '</div>' +
          '</div>' +
        '</div>' +

        '<div class="print-sa-block">' +
          '<h3 class="print-sa-heading">Pre-Submission Student Checklist</h3>' +
          '<ul class="print-checklist">' + checklistRows + '</ul>' +
        '</div>' +

        '<div class="print-sa-block">' +
          '<h3 class="print-sa-heading">Traits of Writing Rubric Self-Evaluation (DP / CP / PR / HP)</h3>' +
          '<table class="print-rubric-table">' +
            '<thead>' +
              '<tr>' +
                '<th>Trait of Writing</th>' +
                '<th>Self-Assessed Level</th>' +
                '<th>Descriptor</th>' +
              '</tr>' +
            '</thead>' +
            '<tbody>' + rubricRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>';

    return essaySection + bibSection + assessmentSection;
  }

  /**
   * Populates the hidden print bundle and injects dynamic @page header rules.
   */
  function preparePrintBundle(state, options) {
    var opts = options || {};
    var activeStyle = opts.styleId || 'mla';
    var essay = buildAssembledEssay(state, activeStyle);
    var bundleEl = document.getElementById('print-bundle');
    if (bundleEl) {
      bundleEl.innerHTML = buildPrintBundleHtml(state, opts);
    }

    var styleId = 'mla-dynamic-print-style';
    var styleEl = document.getElementById(styleId);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    var headerPrefix = activeStyle === 'mla' && essay.lastName
      ? escapeCssString(essay.lastName) + ' '
      : '';

    styleEl.textContent =
      '@media print {\n' +
      '  @page {\n' +
      '    size: letter;\n' +
      '    margin: 1in;\n' +
      '    @top-right {\n' +
      '      content: "' + headerPrefix + '" counter(page);\n' +
      '      font-family: "Times New Roman", Times, serif;\n' +
      '      font-size: 12pt;\n' +
      '      color: #000000;\n' +
      '      vertical-align: bottom;\n' +
      '      padding-bottom: 0.25in;\n' +
      '    }\n' +
      '  }\n' +
      '  @page :first {\n' +
      '    @top-right {\n' +
      '      content: none;\n' +
      '    }\n' +
      '  }\n' +
      '  @page assessment {\n' +
      '    size: letter;\n' +
      '    margin: 0.7in;\n' +
      '    @top-right {\n' +
      '      content: none;\n' +
      '    }\n' +
      '  }\n' +
      '}\n';
  }

  function printEssay(state, options) {
    var opts = options || {};
    var activeStyle = opts.styleId || 'mla';
    var cfg = Citations.getStyleConfig(activeStyle);
    var essay = buildAssembledEssay(state, activeStyle);
    preparePrintBundle(state, opts);

    var originalTitle = document.title;
    var suggestedFilename = essay.title
      ? essay.title
      : (essay.lastName ? essay.lastName + ' - ' + cfg.shortName + ' Essay' : 'Essay Blocks - ' + cfg.shortName + ' Essay');
    document.title = suggestedFilename;

    var restoreTitle = function () {
      document.title = originalTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);

    window.print();
    setTimeout(restoreTitle, 1500);
  }

  global.EssayBlocksExport = {
    CHECKLIST_ITEMS: BASE_CHECKLIST_ITEMS,
    PROFICIENCY_LEVELS: PROFICIENCY_LEVELS,
    RUBRIC_TRAITS: BASE_RUBRIC_TRAITS,
    getChecklistItems: getChecklistItems,
    getRubricTraits: getRubricTraits,
    escapeHtml: escapeHtml,
    cleanChunk: cleanChunk,
    stitchParagraph: stitchParagraph,
    extractLastName: extractLastName,
    formatTodayMla: formatTodayMla,
    formatTodayForStyle: formatTodayForStyle,
    buildAssembledEssay: buildAssembledEssay,
    countEssayWords: countEssayWords,
    buildSelfAssessmentSummary: buildSelfAssessmentSummary,
    buildPlainText: buildPlainText,
    buildMlaClipboardHtml: buildClipboardHtml,
    buildClipboardHtml: buildClipboardHtml,
    copyPlainTextToClipboard: copyPlainTextToClipboard,
    copyEssayToClipboard: copyEssayToClipboard,
    copyBibliographyToClipboard: copyBibliographyToClipboard,
    buildPrintBundleHtml: buildPrintBundleHtml,
    preparePrintBundle: preparePrintBundle,
    printEssay: printEssay
  };
})(window);
