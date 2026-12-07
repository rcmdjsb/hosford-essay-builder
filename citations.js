/* ==========================================================================
   Hosford Essay Builder — Citation & Style Engine (citations.js)
   Supports MLA (9th ed.), APA (7th ed. Student), and Chicago (17th ed. N&B).
   Handles style configuration, intentional in-text citations, Chicago footnotes,
   and Works Cited / References / Bibliography generation & sorting.
   ========================================================================== */

(function (global) {
  'use strict';

  var STYLE_CONFIGS = {
    mla: {
      id: 'mla',
      shortName: 'MLA',
      fullName: 'MLA Format (9th Edition)',
      appSubtitle: 'Hosford Middle School Writing Studio \u00B7 MLA',
      storageKey: 'hosford_essay_builder_v1',
      setupShortLabel: 'MLA Setup',
      setupTitle: 'MLA Header & Setup',
      setupDesc:
        'Fill out your essay heading details. These automatically build your MLA header, title, and top-right page number.',
      finalShortLabel: 'Final MLA Essay',
      finalTitle: 'Live MLA Formatted Essay',
      finalDesc:
        'Every chunked box has been automatically stitched into complete, properly indented MLA paragraphs.',
      bibShortLabel: 'Works Cited',
      bibTitle: 'Works Cited',
      bibGeneratorTitle: 'Works Cited Generator',
      bibDesc:
        'Automatically built in alphabetical order from your in-text citations with true MLA 9th-edition formatting and hanging indents.',
      checklistFinalItem: 'My MLA heading, title, and paragraph indents are complete.',
      rubricConventionsTrait: 'Conventions & MLA Format',
      rubricConventionsDescriptors: {
        DP: 'Frequent grammar, spelling, or punctuation errors; MLA heading, title, or indents are missing.',
        CP: 'Some spelling, grammar, or punctuation errors or minor MLA formatting mistakes remain.',
        PR: 'Strong spelling, grammar, and punctuation; complete 4-line MLA heading, centered title, double-spacing, and 0.5" indents.',
        HP: 'Polished, virtually error-free conventions and spotless MLA formatting ready to publish.'
      },
      inTextExample: '(Hinton 42)',
      locatorPlaceholder: 'e.g., 42 or 42-43 (page number)',
      datePlaceholderHint: 'MLA format: Day Month Year'
    },
    apa: {
      id: 'apa',
      shortName: 'APA',
      fullName: 'APA Format (7th Edition)',
      appSubtitle: 'Hosford Middle School Writing Studio \u00B7 APA',
      storageKey: 'hosford_essay_builder_apa_v1',
      setupShortLabel: 'APA Title Page',
      setupTitle: 'APA Title Page & Setup',
      setupDesc:
        'Fill out your APA 7th-edition student paper details. These automatically build your dedicated APA title page, bold essay title, and top-right page numbers.',
      finalShortLabel: 'Final APA Essay',
      finalTitle: 'Live APA Formatted Essay',
      finalDesc:
        'Automatically assembled with a dedicated APA 7th-edition title page, bold title, double-spaced indented paragraphs, and References list.',
      bibShortLabel: 'References',
      bibTitle: 'References',
      bibGeneratorTitle: 'References Generator',
      bibDesc:
        'Automatically built in alphabetical order from your in-text citations with APA 7th-edition formatting and hanging indents.',
      checklistFinalItem: 'My APA title page, in-text (Author, Year) citations, and paragraph indents are complete.',
      rubricConventionsTrait: 'Conventions & APA Format',
      rubricConventionsDescriptors: {
        DP: 'Frequent grammar, spelling, or punctuation errors; APA title page, citations, or indents are missing.',
        CP: 'Some spelling, grammar, or punctuation errors or minor APA formatting mistakes remain.',
        PR: 'Strong conventions; complete APA student title page, bold title, double-spacing, 0.5" indents, and accurate (Author, Year) citations.',
        HP: 'Polished, virtually error-free conventions and spotless APA 7th-edition formatting ready to publish.'
      },
      inTextExample: '(Hinton, 1967, p. 42)',
      locatorPlaceholder: 'e.g., 42, 42-43, or para. 4',
      datePlaceholderHint: 'APA format: Month Day, Year'
    },
    chicago: {
      id: 'chicago',
      shortName: 'Chicago',
      fullName: 'Chicago Style (17th Edition)',
      appSubtitle: 'Hosford Middle School Writing Studio \u00B7 Chicago',
      storageKey: 'hosford_essay_builder_chicago_v1',
      setupShortLabel: 'Chicago Title Page',
      setupTitle: 'Chicago Title Page & Setup',
      setupDesc:
        'Fill out your Chicago 17th-edition student paper details. These automatically build your dedicated Chicago title page, footnotes, and Bibliography.',
      finalShortLabel: 'Final Chicago Essay',
      finalTitle: 'Live Chicago Formatted Essay',
      finalDesc:
        'Automatically assembled with a Chicago title page, numbered superscript footnotes, double-spaced indented paragraphs, and Bibliography.',
      bibShortLabel: 'Bibliography',
      bibTitle: 'Bibliography',
      bibGeneratorTitle: 'Bibliography Generator',
      bibDesc:
        'Automatically built in alphabetical order from your footnote citations with Chicago 17th-edition formatting and hanging indents.',
      checklistFinalItem: 'My Chicago title page, numbered footnotes, Bibliography, and paragraph indents are complete.',
      rubricConventionsTrait: 'Conventions & Chicago Format',
      rubricConventionsDescriptors: {
        DP: 'Frequent grammar, spelling, or punctuation errors; Chicago title page, footnotes, or indents are missing.',
        CP: 'Some spelling, grammar, or punctuation errors or minor Chicago formatting mistakes remain.',
        PR: 'Strong conventions; complete Chicago title page, double-spacing, 0.5" indents, numbered footnotes, and Bibliography.',
        HP: 'Polished, virtually error-free conventions and spotless Chicago 17th-edition formatting ready to publish.'
      },
      inTextExample: 'Footnote 1',
      locatorPlaceholder: 'e.g., 42 or 42-43 (page number)',
      datePlaceholderHint: 'Chicago format: Month Day, Year'
    }
  };

  function getStyleConfig(styleId) {
    return STYLE_CONFIGS[styleId] || STYLE_CONFIGS.mla;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clean(str) {
    return String(str || '').replace(/\s+/g, ' ').trim();
  }

  function ensurePeriod(str) {
    var s = clean(str);
    if (!s) return '';
    if (/[.!?]$/.test(s)) return s;
    return s + '.';
  }

  function stripTrailingPeriod(str) {
    return clean(str).replace(/\.+$/, '');
  }

  function extractYear(dateStr) {
    var s = clean(dateStr);
    if (!s) return '';
    var match = s.match(/\b(1[5-9]\d{2}|20\d{2}|21\d{2})\b/);
    return match ? match[1] : s;
  }

  function formatApaInitials(firstName) {
    var parts = clean(firstName).split(' ').filter(Boolean);
    if (parts.length === 0) return '';
    return parts
      .map(function (p) {
        var letter = p.charAt(0).toUpperCase();
        return letter + '.';
      })
      .join(' ');
  }

  function formatAuthorLastFirst(source) {
    var first = clean(source.authorFirst);
    var last = clean(source.authorLast);
    if (last && first) return last + ', ' + first;
    if (last) return last;
    if (first) return first;
    return '';
  }

  function formatAuthorFirstLast(source) {
    var first = clean(source.authorFirst);
    var last = clean(source.authorLast);
    if (first && last) return first + ' ' + last;
    if (last) return last;
    if (first) return first;
    return '';
  }

  function formatApaAuthor(source) {
    var first = clean(source.authorFirst);
    var last = clean(source.authorLast);
    if (last && first) return last + ', ' + formatApaInitials(first);
    if (last) return last;
    if (first) return first;
    return '';
  }

  function shortTitleForInText(source) {
    var raw = clean(source.title);
    if (!raw) return 'Untitled';
    var words = raw.split(' ');
    var shortened = words.length > 4 ? words.slice(0, 4).join(' ') : raw;
    if (source.sourceType === 'book') {
      return shortened;
    }
    return '"' + shortened + '"';
  }

  function formatApaLocator(locator) {
    var loc = clean(locator);
    if (!loc) return '';
    if (/^(p\.|pp\.|para\.|ch\.|sec\.)/i.test(loc)) return loc;
    if (/^\d+\s*[-\u2013]\s*\d+$/.test(loc)) return 'pp. ' + loc.replace(/\s+/g, '');
    if (/^\d+$/.test(loc)) return 'p. ' + loc;
    return loc;
  }

  function formatMlaLocator(locator) {
    var loc = clean(locator);
    if (!loc) return '';
    return loc.replace(/^pp?\.\s*/i, '');
  }

  /**
   * Formats a compact label for dropdowns / badges.
   */
  function getSourceLabel(source) {
    if (!source) return 'Unknown Source';
    var author = clean(source.authorLast) || clean(source.authorFirst) || clean(source.publisher) || 'No Author';
    var title = clean(source.title) || 'Untitled Source';
    var year = extractYear(source.year);
    return author + ' \u2014 ' + title + (year ? ' (' + year + ')' : '');
  }

  /**
   * Formats an in-text citation string for MLA or APA (or preview for Chicago).
   */
  function formatInTextCitation(source, citation, styleId, noteNumber) {
    if (!source) return '';
    var loc = clean(citation && citation.locator);
    var authorInSentence = Boolean(citation && citation.authorInSentence);

    if (styleId === 'chicago') {
      var num = noteNumber || 1;
      return '[' + num + ']';
    }

    var authorKey = clean(source.authorLast) || clean(source.authorFirst) || shortTitleForInText(source);

    if (styleId === 'apa') {
      var year = extractYear(source.year) || 'n.d.';
      var apaLoc = formatApaLocator(loc);
      var parts = [];
      if (!authorInSentence) {
        parts.push(authorKey);
      }
      parts.push(year);
      if (apaLoc) {
        parts.push(apaLoc);
      }
      return '(' + parts.join(', ') + ')';
    }

    // Default: MLA
    var mlaLoc = formatMlaLocator(loc);
    if (authorInSentence) {
      return mlaLoc ? '(' + mlaLoc + ')' : '';
    }
    return mlaLoc ? '(' + authorKey + ' ' + mlaLoc + ')' : '(' + authorKey + ')';
  }

  /**
   * Formats a Chicago 17th-edition numbered footnote (full note on first use,
   * shortened note on subsequent uses of the same source).
   */
  function formatChicagoFootnote(source, locator, noteNumber, isSubsequent) {
    if (!source) return { html: '', text: '' };
    var loc = formatMlaLocator(locator);
    var authorFull = formatAuthorFirstLast(source);
    var authorLast = clean(source.authorLast) || clean(source.authorFirst);
    var title = clean(source.title) || 'Untitled';
    var container = clean(source.containerTitle);
    var publisher = clean(source.publisher);
    var city = clean(source.city);
    var year = clean(source.year);
    var url = clean(source.url);

    var html = '';
    var text = '';

    if (isSubsequent) {
      var sAuthor = authorLast ? authorLast + ', ' : '';
      var sTitleHtml = source.sourceType === 'book'
        ? '<i>' + escapeHtml(title) + '</i>'
        : '\u201C' + escapeHtml(title) + (loc ? ',\u201D' : '.\u201D');
      var sTitleText = source.sourceType === 'book'
        ? title
        : '"' + title + (loc ? ',"' : '."');

      if (source.sourceType === 'book') {
        html = escapeHtml(sAuthor) + sTitleHtml + (loc ? ', ' + escapeHtml(loc) : '') + '.';
        text = sAuthor + sTitleText + (loc ? ', ' + loc : '') + '.';
      } else {
        html = escapeHtml(sAuthor) + sTitleHtml + (loc ? ' ' + escapeHtml(loc) + '.' : '');
        text = sAuthor + sTitleText + (loc ? ' ' + loc + '.' : '');
      }
      return {
        number: noteNumber,
        html: noteNumber + '. ' + html,
        text: noteNumber + '. ' + text
      };
    }

    // Full first footnote
    var prefixHtml = authorFull ? escapeHtml(authorFull) + ', ' : '';
    var prefixText = authorFull ? authorFull + ', ' : '';

    if (source.sourceType === 'book') {
      var pubBits = [];
      if (city && publisher) {
        pubBits.push(city + ': ' + publisher);
      } else if (publisher) {
        pubBits.push(publisher);
      } else if (city) {
        pubBits.push(city);
      }
      if (year) pubBits.push(year);
      var pubParen = pubBits.length > 0 ? ' (' + pubBits.join(', ') + ')' : '';

      html = prefixHtml + '<i>' + escapeHtml(title) + '</i>' + escapeHtml(pubParen) + (loc ? ', ' + escapeHtml(loc) : '') + '.';
      text = prefixText + title + pubParen + (loc ? ', ' + loc : '') + '.';
    } else if (source.sourceType === 'video') {
      var vBits = [];
      if (container) vBits.push(container);
      if (publisher && publisher !== authorFull) vBits.push(publisher);
      if (year) vBits.push(year);
      if (loc) vBits.push(loc);
      if (url) vBits.push(url);
      var vTail = vBits.length > 0 ? ', ' + vBits.join(', ') : '';

      html = prefixHtml + '\u201C' + escapeHtml(title) + ',\u201D' + (vTail ? ' ' + escapeHtml(vTail.slice(2)) : '') + '.';
      text = prefixText + '"' + title + ',"' + (vTail ? ' ' + vTail.slice(2) : '') + '.';
    } else {
      // Article / Website
      var aHtmlParts = [];
      var aTextParts = [];
      if (container) {
        aHtmlParts.push('<i>' + escapeHtml(container) + '</i>');
        aTextParts.push(container);
      }
      if (year) {
        aHtmlParts.push(escapeHtml(year));
        aTextParts.push(year);
      }
      if (loc) {
        aHtmlParts.push(escapeHtml(loc));
        aTextParts.push(loc);
      }
      if (url) {
        aHtmlParts.push(escapeHtml(url));
        aTextParts.push(url);
      }

      html = prefixHtml + '\u201C' + escapeHtml(title) + (aHtmlParts.length ? ',\u201D ' + aHtmlParts.join(', ') + '.' : '.\u201D');
      text = prefixText + '"' + title + (aTextParts.length ? '," ' + aTextParts.join(', ') + '.' : '."');
    }

    return {
      number: noteNumber,
      html: noteNumber + '. ' + html,
      text: noteNumber + '. ' + text
    };
  }

  /**
   * Formats a single bibliography / Works Cited / References entry (HTML + plain text).
   */
  function formatBibliographyEntry(source, styleId) {
    if (!source) return { html: '', text: '', sortKey: '' };
    var type = source.sourceType || 'book';
    var title = stripTrailingPeriod(source.title) || 'Untitled';
    var container = stripTrailingPeriod(source.containerTitle);
    var publisher = stripTrailingPeriod(source.publisher);
    var city = stripTrailingPeriod(source.city);
    var yearRaw = stripTrailingPeriod(source.year);
    var yearOnly = extractYear(yearRaw);
    var url = clean(source.url);

    var html = '';
    var text = '';
    var sortKey = '';

    if (styleId === 'apa') {
      var apaAuthor = formatApaAuthor(source);
      var apaYear = yearRaw ? '(' + yearRaw + ').' : '(n.d.).';
      sortKey = (apaAuthor || title).toLowerCase().replace(/^["'\u201C]+/, '');

      if (type === 'book') {
        var bHtml = [];
        var bText = [];
        if (apaAuthor) {
          bHtml.push(escapeHtml(ensurePeriod(apaAuthor)));
          bText.push(ensurePeriod(apaAuthor));
          bHtml.push(escapeHtml(apaYear));
          bText.push(apaYear);
          bHtml.push('<i>' + escapeHtml(title) + '</i>.');
          bText.push(title + '.');
        } else {
          bHtml.push('<i>' + escapeHtml(title) + '</i>.');
          bText.push(title + '.');
          bHtml.push(escapeHtml(apaYear));
          bText.push(apaYear);
        }
        if (publisher) {
          bHtml.push(escapeHtml(ensurePeriod(publisher)));
          bText.push(ensurePeriod(publisher));
        }
        html = bHtml.join(' ');
        text = bText.join(' ');
      } else if (type === 'video') {
        var creator = apaAuthor || publisher || container;
        var vHtml = [];
        var vText = [];
        if (creator) {
          vHtml.push(escapeHtml(ensurePeriod(creator)));
          vText.push(ensurePeriod(creator));
          vHtml.push(escapeHtml(apaYear));
          vText.push(apaYear);
          vHtml.push('<i>' + escapeHtml(title) + '</i> [Video].');
          vText.push(title + ' [Video].');
        } else {
          vHtml.push('<i>' + escapeHtml(title) + '</i> [Video].');
          vText.push(title + ' [Video].');
          vHtml.push(escapeHtml(apaYear));
          vText.push(apaYear);
        }
        var platform = container || 'YouTube';
        vHtml.push(escapeHtml(ensurePeriod(platform)));
        vText.push(ensurePeriod(platform));
        if (url) {
          vHtml.push(escapeHtml(url));
          vText.push(url);
        }
        html = vHtml.join(' ');
        text = vText.join(' ');
      } else {
        // APA Article / Website
        var aHtml = [];
        var aText = [];
        if (apaAuthor) {
          aHtml.push(escapeHtml(ensurePeriod(apaAuthor)));
          aText.push(ensurePeriod(apaAuthor));
          aHtml.push(escapeHtml(apaYear));
          aText.push(apaYear);
          aHtml.push(escapeHtml(ensurePeriod(title)));
          aText.push(ensurePeriod(title));
        } else {
          aHtml.push(escapeHtml(ensurePeriod(title)));
          aText.push(ensurePeriod(title));
          aHtml.push(escapeHtml(apaYear));
          aText.push(apaYear);
        }
        if (container) {
          aHtml.push('<i>' + escapeHtml(container) + '</i>.');
          aText.push(container + '.');
        }
        if (publisher && publisher !== container) {
          aHtml.push(escapeHtml(ensurePeriod(publisher)));
          aText.push(ensurePeriod(publisher));
        }
        if (url) {
          aHtml.push(escapeHtml(url));
          aText.push(url);
        }
        html = aHtml.join(' ');
        text = aText.join(' ');
      }
      return { html: html, text: text, sortKey: sortKey };
    }

    if (styleId === 'chicago') {
      var chiAuthor = formatAuthorLastFirst(source);
      sortKey = (chiAuthor || title).toLowerCase().replace(/^["'\u201C]+/, '');

      if (type === 'book') {
        var cbHtml = [];
        var cbText = [];
        if (chiAuthor) {
          cbHtml.push(escapeHtml(ensurePeriod(chiAuthor)));
          cbText.push(ensurePeriod(chiAuthor));
        }
        cbHtml.push('<i>' + escapeHtml(title) + '</i>.');
        cbText.push(title + '.');
        var pubLine = '';
        if (city && publisher) pubLine = city + ': ' + publisher;
        else if (publisher) pubLine = publisher;
        else if (city) pubLine = city;
        if (yearOnly || yearRaw) {
          pubLine = pubLine ? pubLine + ', ' + (yearOnly || yearRaw) : (yearOnly || yearRaw);
        }
        if (pubLine) {
          cbHtml.push(escapeHtml(ensurePeriod(pubLine)));
          cbText.push(ensurePeriod(pubLine));
        }
        html = cbHtml.join(' ');
        text = cbText.join(' ');
      } else if (type === 'video') {
        var cvHtml = [];
        var cvText = [];
        var vCreator = chiAuthor || publisher;
        if (vCreator) {
          cvHtml.push(escapeHtml(ensurePeriod(vCreator)));
          cvText.push(ensurePeriod(vCreator));
        }
        cvHtml.push('\u201C' + escapeHtml(title) + '.\u201D');
        cvText.push('"' + title + '."');
        var vMeta = [];
        if (container) vMeta.push(container);
        if (yearRaw) vMeta.push(yearRaw);
        if (vMeta.length) {
          cvHtml.push(escapeHtml(ensurePeriod(vMeta.join(', '))));
          cvText.push(ensurePeriod(vMeta.join(', ')));
        }
        if (url) {
          cvHtml.push(escapeHtml(ensurePeriod(url)));
          cvText.push(ensurePeriod(url));
        }
        html = cvHtml.join(' ');
        text = cvText.join(' ');
      } else {
        // Chicago Article / Website
        var caHtml = [];
        var caText = [];
        if (chiAuthor) {
          caHtml.push(escapeHtml(ensurePeriod(chiAuthor)));
          caText.push(ensurePeriod(chiAuthor));
        }
        caHtml.push('\u201C' + escapeHtml(title) + '.\u201D');
        caText.push('"' + title + '."');
        if (container && yearRaw) {
          caHtml.push('<i>' + escapeHtml(container) + '</i>, ' + escapeHtml(ensurePeriod(yearRaw)));
          caText.push(container + ', ' + ensurePeriod(yearRaw));
        } else if (container) {
          caHtml.push('<i>' + escapeHtml(container) + '</i>.');
          caText.push(container + '.');
        } else if (yearRaw) {
          caHtml.push(escapeHtml(ensurePeriod(yearRaw)));
          caText.push(ensurePeriod(yearRaw));
        }
        if (url) {
          caHtml.push(escapeHtml(ensurePeriod(url)));
          caText.push(ensurePeriod(url));
        }
        html = caHtml.join(' ');
        text = caText.join(' ');
      }
      return { html: html, text: text, sortKey: sortKey };
    }

    // Default: MLA 9th Edition
    var mlaAuthor = formatAuthorLastFirst(source);
    sortKey = (mlaAuthor || title).toLowerCase().replace(/^["'\u201C]+/, '');

    if (type === 'book') {
      var mbHtml = [];
      var mbText = [];
      if (mlaAuthor) {
        mbHtml.push(escapeHtml(ensurePeriod(mlaAuthor)));
        mbText.push(ensurePeriod(mlaAuthor));
      }
      mbHtml.push('<i>' + escapeHtml(title) + '</i>.');
      mbText.push(title + '.');
      var mlaPub = [];
      if (publisher) mlaPub.push(publisher);
      if (yearOnly || yearRaw) mlaPub.push(yearOnly || yearRaw);
      if (mlaPub.length) {
        mbHtml.push(escapeHtml(ensurePeriod(mlaPub.join(', '))));
        mbText.push(ensurePeriod(mlaPub.join(', ')));
      }
      html = mbHtml.join(' ');
      text = mbText.join(' ');
    } else if (type === 'video') {
      var mvHtml = [];
      var mvText = [];
      if (mlaAuthor) {
        mvHtml.push(escapeHtml(ensurePeriod(mlaAuthor)));
        mvText.push(ensurePeriod(mlaAuthor));
      }
      mvHtml.push('\u201C' + escapeHtml(title) + '.\u201D');
      mvText.push('"' + title + '."');
      var mvDetailsHtml = [];
      var mvDetailsText = [];
      var vPlat = container || 'YouTube';
      mvDetailsHtml.push('<i>' + escapeHtml(vPlat) + '</i>');
      mvDetailsText.push(vPlat);
      if (publisher) {
        mvDetailsHtml.push('uploaded by ' + escapeHtml(publisher));
        mvDetailsText.push('uploaded by ' + publisher);
      }
      if (yearRaw) {
        mvDetailsHtml.push(escapeHtml(yearRaw));
        mvDetailsText.push(yearRaw);
      }
      if (url) {
        mvDetailsHtml.push(escapeHtml(url));
        mvDetailsText.push(url);
      }
      mvHtml.push(mvDetailsHtml.join(', ') + '.');
      mvText.push(mvDetailsText.join(', ') + '.');
      html = mvHtml.join(' ');
      text = mvText.join(' ');
    } else {
      // MLA Article / Website
      var maHtml = [];
      var maText = [];
      if (mlaAuthor) {
        maHtml.push(escapeHtml(ensurePeriod(mlaAuthor)));
        maText.push(ensurePeriod(mlaAuthor));
      }
      maHtml.push('\u201C' + escapeHtml(title) + '.\u201D');
      maText.push('"' + title + '."');
      var maTailHtml = [];
      var maTailText = [];
      if (container) {
        maTailHtml.push('<i>' + escapeHtml(container) + '</i>');
        maTailText.push(container);
      }
      if (publisher && publisher !== container) {
        maTailHtml.push(escapeHtml(publisher));
        maTailText.push(publisher);
      }
      if (yearRaw) {
        maTailHtml.push(escapeHtml(yearRaw));
        maTailText.push(yearRaw);
      }
      if (url) {
        maTailHtml.push(escapeHtml(url));
        maTailText.push(url);
      }
      if (maTailHtml.length) {
        maHtml.push(maTailHtml.join(', ') + '.');
        maText.push(maTailText.join(', ') + '.');
      }
      html = maHtml.join(' ');
      text = maText.join(' ');
    }

    return { html: html, text: text, sortKey: sortKey };
  }

  /**
   * Stitches a quote chunk cleanly with an intentional in-text citation (MLA/APA)
   * or a Chicago superscript footnote reference, placing punctuation properly.
   */
  function stitchQuoteWithCitation(quoteText, citationInfo, styleId) {
    var q = clean(quoteText);
    if (!q) return { html: '', text: '' };
    if (!citationInfo || (!citationInfo.inText && !citationInfo.noteNumber)) {
      return { html: escapeHtml(q), text: q };
    }

    if (styleId === 'chicago' && citationInfo.noteNumber) {
      var num = citationInfo.noteNumber;
      return {
        html: escapeHtml(q) + '<sup class="chicago-fn-ref">' + num + '</sup>',
        text: q + '[' + num + ']'
      };
    }

    var cite = citationInfo.inText;
    if (!cite) {
      return { html: escapeHtml(q), text: q };
    }

    // Avoid duplicating if the student already typed the exact same citation
    if (q.indexOf(cite) !== -1) {
      return { html: escapeHtml(q), text: q };
    }

    // Smart MLA/APA punctuation: move final period after parenthetical citation
    var combined = q;
    if (/\."$/.test(q)) {
      combined = q.slice(0, -2) + '" ' + cite + '.';
    } else if (/\.\u201D$/.test(q)) {
      combined = q.slice(0, -2) + '\u201D ' + cite + '.';
    } else if (/[?!]["\u201D]$/.test(q)) {
      combined = q + ' ' + cite + '.';
    } else if (/\.$/.test(q)) {
      combined = q.slice(0, -1) + ' ' + cite + '.';
    } else {
      combined = q + ' ' + cite + '.';
    }

    return { html: escapeHtml(combined), text: combined };
  }

  /**
   * Returns all alphabetized bibliography entries for the current essay state.
   */
  function buildBibliography(state, styleId) {
    var sources = Array.isArray(state && state.sources) ? state.sources : [];
    var entries = sources.map(function (src) {
      var formatted = formatBibliographyEntry(src, styleId);
      return {
        id: src.id,
        source: src,
        html: formatted.html,
        text: formatted.text,
        sortKey: formatted.sortKey
      };
    });

    entries.sort(function (a, b) {
      return a.sortKey.localeCompare(b.sortKey);
    });

    return entries;
  }

  /**
   * Checks whether at least one in-text citation or source exists in the essay,
   * which unlocks the Works Cited / References / Bibliography generator.
   */
  function hasAnyCitationOrSource(state) {
    if (!state) return false;
    if (Array.isArray(state.sources) && state.sources.length > 0) return true;
    var bps = Array.isArray(state.bodyParagraphs) ? state.bodyParagraphs : [];
    for (var i = 0; i < bps.length; i++) {
      var chunks = Array.isArray(bps[i].evidenceChunks) ? bps[i].evidenceChunks : [];
      for (var j = 0; j < chunks.length; j++) {
        if (chunks[j] && chunks[j].citation && chunks[j].citation.sourceId) {
          return true;
        }
      }
    }
    if (
      state.counterargument &&
      state.counterargument.citation &&
      state.counterargument.citation.sourceId
    ) {
      return true;
    }
    return false;
  }

  /**
   * Counts how many evidence chunks currently cite a given sourceId.
   */
  function countSourceUsage(state, sourceId) {
    var count = 0;
    var bps = Array.isArray(state && state.bodyParagraphs) ? state.bodyParagraphs : [];
    for (var i = 0; i < bps.length; i++) {
      var chunks = Array.isArray(bps[i].evidenceChunks) ? bps[i].evidenceChunks : [];
      for (var j = 0; j < chunks.length; j++) {
        if (chunks[j] && chunks[j].citation && chunks[j].citation.sourceId === sourceId) {
          count += 1;
        }
      }
    }
    if (
      state &&
      state.counterargument &&
      state.counterargument.citation &&
      state.counterargument.citation.sourceId === sourceId
    ) {
      count += 1;
    }
    return count;
  }

  global.HosfordCitations = {
    STYLE_CONFIGS: STYLE_CONFIGS,
    getStyleConfig: getStyleConfig,
    getSourceLabel: getSourceLabel,
    formatInTextCitation: formatInTextCitation,
    formatChicagoFootnote: formatChicagoFootnote,
    formatBibliographyEntry: formatBibliographyEntry,
    stitchQuoteWithCitation: stitchQuoteWithCitation,
    buildBibliography: buildBibliography,
    hasAnyCitationOrSource: hasAnyCitationOrSource,
    countSourceUsage: countSourceUsage
  };
})(window);
