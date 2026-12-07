# Essay Blocks — Project Rules & Architecture

## 1. Mission & Audience
**Essay Blocks** is a clean, distraction-free, multi-page student essay writing web application built for middle school students on Chromebooks and desktop browsers. Every paragraph is broken into scaffolded, chunked blocks on its own wizard page, then automatically stitched into a properly formatted MLA, APA, or Chicago essay ready for Google Docs or PDF export.

## 2. Technical Constraints
- **Zero external dependencies**: Pure HTML5, CSS3, and vanilla JavaScript. No npm packages, bundlers, frameworks, or external CDN fonts/scripts required.
- **Instant execution**: Must run seamlessly both over a local/static HTTP server and directly via `file://` in Chrome/Chromebooks (classic deferred scripts with clean namespaced modules rather than CORS-restricted `file://` ES modules).
- **Modular file structure**:
  - `index.html`, `apa.html`, `chicago.html` — Dedicated format entry pages (`data-essay-style="mla" | "apa" | "chicago"`) with header format switcher buttons (**MLA** | **APA** | **Chicago**), accessible modal `<dialog>` elements, progress bar, and main stage container.
  - `style.css` — Essay Blocks design tokens, responsive Chromebook-first layout, wizard controls, intentional citation builder, authentic MLA/APA/Chicago preview sheets, hanging-indent bibliographies, and dedicated `@media print` rules.
  - `mode-init.js` — Synchronous zero-FOUC mode initializer (`teacher` vs `student`) allowing a strict `script-src 'self'` Content Security Policy.
  - `citations.js` — Style configurations (`MLA 9th`, `APA 7th`, `Chicago 17th N&B`), intentional in-text citation formatter, Chicago footnote builder, smart quote+citation stitcher, and alphabetized Works Cited / References / Bibliography generator (`window.EssayBlocksCitations`).
  - `export.js` — Multi-style essay stitching, rich HTML/plain-text clipboard export for Google Docs (including hanging-indent bibliographies), and PDF/print bundle builder (`window.EssayBlocksExport`).
  - `app.js` — Style-aware state schema with independent `localStorage` drafts per format, dynamic Body Paragraphs & repeatable Evidence Chunks, Intentional Citation tool, auto-unlocked Works Cited / References / Bibliography page, Sentence Stems popout, Video Help, and Review & Rubric self-assessment.
  - `PROJECT_RULES.md` — Architectural guidelines, branding standards, and data conventions.

## 3. Branding & Visual System (Essay Blocks)
| Token | Hex | Usage |
|---|---|---|
| `--brand-teal` | `#1F7A99` | Primary buttons, active step pills, focus outlines, progress bar fill |
| `--brand-teal-hover` | `#17617A` | Hover/active states for primary actions |
| `--brand-cyan` | `#7CC9E8` | Light accents, focus rings, badge highlights, subtle borders |
| `--brand-navy` | `#061A22` | Top application header, primary high-contrast headings |
| `--surface-bg` | `#F2F6F8` | Soft light-slate outer canvas to reduce eye strain |
| `--surface-card` | `#FFFFFF` | High-contrast white writing cards and inputs |
| `--text-primary` | `#0F222B` | High-contrast body text (WCAG AAA on white) |
| `--text-muted` | `#4A626E` | Helper prompts, step subtitles, labels |

### Chromebook Ergonomics & Accessibility
- Minimum `16px` input font size with `1.6` line height and auto-expanding textareas.
- High-contrast focus rings (`:focus-visible`) on all interactive controls.
- Keyboard-accessible modal `<dialog>` for destructive confirmations (never raw `window.confirm`).
- Distraction-free layout: one essay section per page, clear visual hierarchy, no unnecessary chrome.

## 4. Wizard Flow & Paragraph Scaffolding
1. **Page 1 — MLA Header & Setup**: Student Name, Teacher Name, Class/Period, Date (with one-click MLA date helper), and Essay Title.
2. **Page 2 — Introduction Paragraph**:
   - *Hook* (describe the topic without naming it directly)
   - *Context* ("This is what happens in/with...")
   - *Claim Statement* (main thesis/claim)
3. **Pages 3..5+ — Body Paragraph 1, 2, 3 (default 3 body paragraphs, dynamically expandable)**:
   - Starts with **3 dedicated Body Paragraph pages** out of the box (classic 5-paragraph essay structure: Intro + Body 1, Body 2, Body 3 + Conclusion).
   - *Topic Sentence*
   - *Evidence Chunk 1..M* (repeatable via `+ Add Another Evidence Chunk` right above Concluding Sentence, each containing Quote/Concrete Detail, Summary of the Quote, and Explanation/Analysis, with a Remove option when multiple chunks exist)
   - *Concluding Sentence*
   - `+ Add Another Body Paragraph` dynamically appends Body Paragraph 4, 5, etc., with the identical structure, and extra body paragraphs can be deleted if fewer are needed.
4. **Second-to-Last Page — Conclusion Paragraph**:
   - Reference callout displaying the original *Claim Statement* from Page 2 above the first input.
   - *Restated Claim*
   - *Summary of Body Paragraphs*
   - *Why It All Matters (Mic Drop)*
5. **Page 7 — Final MLA Essay**:
   - Live stitched essay in true MLA 9th Edition formatting.
   - One-click **Copy Essay to Clipboard** (Google Docs ready), **Print / Save as PDF**, and status link to Step 8.
6. **Page 8 — Review & Rubric (Interactive Student Self-Assessment)**:
   - **Pre-Submission Student Checklist**: 5 interactive checkboxes covering Hook, Context/Claim, Quote Summary & Explanation, Conclusion, and MLA formatting.
   - **4-Level Proficiency Rubric (DP, CP, PR, HP)**: Clickable Traits of Writing grid (`Ideas & Claim`, `Organization & Chunking`, `Evidence & Elaboration`, `Voice & Word Choice`, `Conventions & MLA Format`) across `DP` (Developing Proficiency), `CP` (Close to Proficiency), `PR` (Proficient), and `HP` (Highly Proficient).
   - **Self-Evaluation Summary & Print Integration**: Displays live self-assessment summary and attaches a clean, formatted Self-Assessment Summary sheet on a new page right after the MLA essay when printing/saving as PDF.

## 5. Dual-Mode Entry Flow & Zero-PII Privacy Architecture
- **Teacher Home Page (Default — no `?mode=student` parameter)**:
  - Displays the **Teacher Assignment Builder** home screen (`Assignment Title`, `Custom Teacher Instructions / Essay Prompt`, and checkboxes for Required Writing Sections: `Hook`, `Context`, `Thesis`, `Body 1–3`, `Counterargument`, `Conclusion`, `Works Cited` / `References` / `Bibliography`).
  - Includes a prominent creator credit footer (`Created by Chris Bach — FailedStudent.com`) and a **Load Sample Middle School Demo** button.
  - **Generate & Copy Student Link** encodes the teacher's title, prompt, and enabled sections into compact URL query parameters (`?mode=student&data=...` using `URLSearchParams` + UTF-8 base64url) and copies the full link to the clipboard.
- **Distraction-Free Student View (`?mode=student` present)**:
  - Zero-FOUC mode detection sets `data-app-mode="student"` in `<head>` before first paint, completely hiding the Teacher Assignment Builder, the `FailedStudent.com` credit footer/links, the format switcher, and all teacher controls.
  - Decodes the assignment title, prompt instructions (pinned in a collapsible banner at the top of the workspace), and enabled sections (dynamically showing/hiding Intro boxes, Body Paragraphs, the dedicated Counterargument & Rebuttal page, Conclusion, and Works Cited/References/Bibliography).
  - Student drafts persist strictly locally via `localStorage` keyed to format + assignment title (`essay_blocks_student_<style>_<assignment-slug>`) and local `.json` backup export/import (`Save .json` / `Load .json`). Zero backend database, zero logins, and zero student PII ever transmitted externally.
- Teacher video settings storage key: `essay_blocks_video_settings_v1` in `localStorage` (preserved even when students click **Clear / Start New Essay**).
- **Clear / Start New Essay** requires explicit modal confirmation before clearing essay storage and resetting state.

## 6. Intentional Citation Tool & Auto-Unlocked Works Cited / References / Bibliography Generator
- Every Evidence Chunk inside Body Paragraphs 1..N includes an **Intentional Citation Bar** (`+ Cite This Quote`) that opens `#citation-dialog`.
- Students can add a **Book**, **Article / Website**, or **Video / Film** source (or pick an already-saved source from their Source Library), enter the specific **Page # / Paragraph # / Timestamp** for that quote, and indicate whether they already named the author in their sentence (MLA/APA).
- Entering the **first in-text citation** automatically unlocks the dedicated **Works Cited** (MLA) / **References** (APA) / **Bibliography** (Chicago) Generator page in the wizard stepper, alphabetizes entries with true hanging indents (`0.5in`), and automatically attaches the source page to the Final Formatted Essay, Google Docs copy, and Print/PDF bundle.

## 7. Multi-Style Format Support (MLA, APA, Chicago)
- Top header buttons (**MLA** → `index.html`, **APA** → `apa.html`, **Chicago** → `chicago.html`) switch between three dedicated essay builders with independent `localStorage` drafts:
  - **MLA (9th ed.)**: Top-left 4-line MLA heading, centered plain title, top-right `<LastName> 1`, `(Author Page)` citations, and **Works Cited**.
  - **APA (7th ed. Student Paper)**: Dedicated APA Title Page (Page 1, centered bold title, student/school/course/instructor/date), Essay starting on Page 2 with repeated bold title, `(Author, Year, p. X)` citations, and **References**.
  - **Chicago (17th ed. Notes & Bibliography)**: Dedicated Chicago Title Page, Essay body with superscript footnote numbers (`¹`, `²`), formatted numbered footnotes block (full first note + shortened subsequent notes), and **Bibliography**.

## 6. Paragraph Video Help & Teacher Customization
- Each paragraph writing page (**Introduction**, **Body Paragraphs 1..N**, and **Conclusion**) displays a distraction-free **Watch Video Help** button in the page header.
- Clicking it opens a modal `<dialog>` player embedding the video via privacy-enhanced `https://www.youtube-nocookie.com/embed/<ID>?rel=0`, clears the iframe `src` on close so audio never plays in the background, and includes an **Open on YouTube** fallback link for filtered school networks.
- Default URLs are configured in `DEFAULT_VIDEO_LESSONS` at the top of `app.js` and can also be customized directly in the browser via the **Video Settings** modal (supports full YouTube URLs, `youtu.be` short links, embed/shorts URLs, or bare 11-character IDs, plus a **Reset to Defaults** button).

## 7. Sentence Stems Popout Drawer
- Every paragraph-writing part across Introduction (Hook, Context, Claim Statement), Body Paragraphs 1..N (Topic Sentence, Evidence Chunk Quote, Summary of the Quote, Explanation/Analysis, Concluding Sentence), and Conclusion (Restated Claim, Summary of Body Paragraphs, Why It All Matters) includes a **Sentence Stems** pill button right on its label row.
- Clicking **Sentence Stems** opens a right-side `<dialog class="stems-popout">` drawer configured via `SENTENCE_STEMS` in `app.js`.
- Clicking any stem inserts it straight into that writing box, auto-resizes the box, triggers `localStorage` auto-save, closes the drawer, and focuses the box so the student can immediately keep typing.

## 6. MLA Formatting & Export Rules
- Font: `Times New Roman`, `12pt`.
- Line spacing: True double-spacing (`line-height: 2`) throughout heading, title, and body paragraphs with zero extra blank spacing between paragraphs.
- Margins: `1in` all around on print/PDF (`@page { size: letter; margin: 1in; }`).
- Running header: Top-right `<Student Last Name> <Page Number>`.
- Top-left 4-line MLA heading: Student Name, Teacher Name, Class/Period, Date.
- Title: Centered, plain 12pt Times New Roman (no bold, italic, underline, or all-caps).
- Paragraphs: Left-aligned with `0.5in` first-line indentation.
- Stitching rule: Each chunked box is trimmed, internal line breaks are normalized to spaces, empty boxes are skipped cleanly, and non-empty sentences are joined with a single space into one cohesive paragraph.
