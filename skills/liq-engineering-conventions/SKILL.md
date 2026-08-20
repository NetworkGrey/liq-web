---
name: liq-engineering-conventions
description: >
  Standing engineering, audit, and KB-sourcing conventions for the LoyaltyIQ
  (LIQ) project. Consult this whenever working on LIQ, whether the task is
  Airtable schema/data changes, backend (app.py) changes, characterizing a
  bug or narration error, sourcing or verifying loyalty-programme data, or
  coordinating work between ARC, ENG, Audit, Design, Code, Legal, Security,
  Finance, Marketing, or any per-programme sourcing sub-agent. Trigger this
  proactively for LIQ work even if the request doesn't explicitly ask for
  "conventions" or "process", e.g. "add a field to Airtable", "is this a
  bug or a data problem", "write the Code instruction for X", "check this
  KB record", "should this go live" all depend on the rules here. Do not
  skip this and rely on general Airtable/engineering knowledge instead.
  Several of LIQ's conventions (e.g. create_field being unreachable via
  MCP, the three-way audit classification, and what survives an Elementor
  widget save) contradict what would otherwise be a reasonable default
  approach.
---

# LoyaltyIQ (LIQ) Engineering Conventions

LIQ is a South African loyalty-programme optimisation engine (Network Grey /
Gustav). Deterministic Python engine computes, LLM narrates, never the
reverse. This skill encodes the standing conventions that keep ARC, ENG,
Audit, Design, Code, and per-programme sourcing sub-agents working from the
same rules instead of re-deriving or contradicting them each thread.

> **How to correct this file.** Every claim here is meant to be falsifiable
> against a live surface. Three entries have been found wrong, each by an
> agent hitting it directly rather than by review. If you find a fourth,
> **do not patch it in place and move on** — report it, because the pattern
> matters more than the entry. Corrections carry an inline dated note
> saying what the file previously said and why it was wrong, so the next
> reader can tell a correction from an original claim.

## Multi-agent architecture

- **ARC (Architect) is the coordination point and the sole author of
  every instruction.** No sub-agent instructs Code directly. No Airtable
  or repo write happens without an ARC-authored instruction, even if a
  sub-agent drafts one first: ARC reviews and re-issues it, never relays
  a sub-agent's draft verbatim as-is.
- **ENG reviews every instruction and may block it. ENG does not
  co-author.** A reviewer who co-authors cannot independently review.
  ENG receives the primary evidence an instruction rests on, not only the
  instruction, or the review gate is decorative.
  *(Corrected 6 Aug 2026. This file previously named Engineering as the
  coordination point and instruction author, which was superseded on
  5 August. SOP v1.4 Part 3.1 governs.)*
- Sub-agents (Audit, Design, Finance, Marketing, per-LP sourcing threads,
  Code) don't talk to each other directly. A human relays messages
  between threads. Don't assume a fact "known" in one thread is visible in
  another unless it's been relayed or written to shared KB/memory.
- **Audit's mandate is read-only.** It detects, traces, and characterizes.
  It does not fix, and does not write to Airtable.
- When Code reports back, treat its capture as verbatim data, not something
  to paraphrase before forwarding to Audit, relay the actual text.

## Stage-gate protocol (KB/schema changes)

1. **Stage 1: source.** Primary source only. No fabrication. Single-source
   claims get tagged `[hypothesis]` or `[unverified]`, not stated as fact.
2. **Stage 2: structured snapshot.** Lay out exactly what will be written
   (schema, records, values) before writing anything.
3. **Stage 3: mandatory sign-off.** No Airtable write before explicit
   human confirmation of the Stage 2 snapshot. This is not optional or
   implied by "proceed" on an earlier, different question.
4. **Stage 4: Code instruction. Authored by ARC**, never accepted
   pre-drafted from a sub-agent thread and passed through unedited.
   *(Corrected 20 Aug 2026. This step still read "authored by Engineering
   directly" after the 6 August authorship correction was applied to the
   Multi-agent architecture section above and not here. Same error, same
   file, missed by an in-place patch.)*

## Three-way finding classification

Every narration-vs-source discrepancy gets classified as exactly one of:

1. **Wrong narration**: the model said something wrong given correct
   input. Model/ENG/Code owns the fix.
2. **Faithful reproduction of wrong source**: the model correctly
   repeated something wrong. KB/Audit owns the fix, at the source, not in
   code.
3. **Correct silence on an absent source**: the model correctly had
   nothing to say because the source had nothing there. This is a coverage
   gap, not a defect. Sourcing owns it, and it should not be logged as a
   fabrication or narration bug.

Don't collapse this back to two categories. A model confidently denying a
fact that's absent from source is shape 3 (correct); a model confidently
denying a fact that IS present in its context is shape 1, a distinct and
more serious failure signature. Treat repeats of that specific pattern as
their own line of evidence, not folded into general "hallucination."

**Absence of evidence ≠ confirmed negative.** "I searched the tables and
found nothing" is not the same as "the source explicitly states no
relationship exists." Only the latter is a clean shape-3 case. Hold the
former separately and close it with a targeted grep of the actual prose
`LLM context block` before treating it as equivalent.

This section, together with Evidence discipline below, is the canonical
audit-methodology reference for this project. Any Audit-specific skill
should link to it, not restate it, this supersedes the separately
proposed `liq-audit-methodology`.

## Evidence discipline

- **Validate the oracle before trusting the result.** `ADDED 6 Aug 2026`
  Where a test infers a finding from a value some other endpoint or
  field reports, that reporter is an oracle, and **the test must first
  establish that the oracle cannot produce the expected value for an
  unintended reason.** Otherwise a test can look passed while measuring
  nothing.
  This is not optional and it is not the tester's discretion. **State the
  control in the instruction.**
  Worked example, SEC-11: the reproduction used `GET /session` to read a
  remaining-message count, and treated a full allowance on an unseen
  `session_id` as proof that the cap resets. But `/session` also returns
  `RATE_LIMIT` as a bare constant on an empty `session_id`, without
  touching the store. Had that branch been reachable on a non-empty
  string, the expected `100` would have been a default response rather
  than evidence. ENG checked reachability first, found it unreachable,
  and only then reported the finding. **ARC's instruction did not ask for
  that check.** The finding survived because the reviewer was careful,
  which is not a control.
- **Verify against raw bytes, not a rendered DOM.** `ADDED 20 Aug 2026`
  A rendered page is not its source. `document.documentElement.innerHTML`
  returns the **serialised DOM**, after the parser has decoded entities —
  so a check for `&#038;` run against it re-serialises those characters
  as `&amp;` and cannot find the defect it was run to find. This produced
  a clean result that read as reassurance while measuring nothing.
  **Fetch the source. Say which surface a verification claim was made
  against.** Source-side and live-side checks are two different checks,
  not one described two ways.
- **A regression case is the exact payload, never a description of it.**
  `ADDED 6 Aug 2026`
  Whoever found a defect hands the **verbatim** query, mode, held
  programmes and request body to whoever verifies the fix. **Do not
  reconstruct a case from a written account of it**, however good the
  account.
  `detect_mode()` routes on literal substring matching, so a paraphrased
  query can land in a different mode entirely. The verifier then finds
  the symptom absent, reports the fix working, and has measured nothing.
  Same shape as the oracle problem above: **a test that cannot fail for
  the right reason is not a test.**
  This is SOP Part 5.4, relay the artifact not a description, applied to
  test cases.
- No prompt-only patch is trusted for a problem class that has already
  failed to close under a prompt-only fix once. Escalate to deterministic
  code-level handling instead of retrying the same category of fix.
- A finding needs reproduction before being escalated in severity or used
  to justify bigger architectural work. One instance can be noise; rerun
  before concluding.
- **Point-fix vs. general mechanism:** default to the smallest fix that
  closes the actual instance. Escalate to scoping a general mechanism only
  once independent instances of the *same shape* (not just superficially
  similar bugs) cross roughly three confirmed occurrences, and even then,
  rerun the newest instance before committing, since over-building on thin
  evidence has already cost real time on this project once (a broad
  architecture was scoped on two assumed cases; five of six turned out to
  be ordinary KB-completeness gaps).
- Fixes get verified live/standalone before being marked closed. A
  standalone throwaway venv with real project deps (Python 3.12, per
  `runtime.txt`) importing the actual module, not a hand-copied function,
  is the standard for pre-wiring verification.

## Airtable conventions

- **`create_field` is not reachable via the MCP connection.** New fields
  must be created manually in the Airtable UI (draft exact name/type/
  options for the human to enter), then retrieve the field IDs via
  `get_table_schema` before any programmatic write. Don't attempt
  `create_field` and assume it'll work this time.
- `typecast: true` is required on update calls that need to create new
  single-select options on the fly.
- Batch writes in groups of ~8 records per call, not one record at a time
  and not the full set in a single oversized call.
- `search_records` with `fields: ALL_SEARCHABLE_FIELDS` returns record IDs
  only, not field content. Always follow up with `list_records_for_table`
  passing explicit `recordIds` and `fieldIds` arrays to get actual values.
- The MCP tool returns singleSelect fields as objects
  (`{"id": "sel...", "name": "..."}`); the REST API returns bare strings.
  Any code or test harness built against MCP-returned data must account
  for this or category lookups will silently fail.
- For cross-programme interaction lookups (e.g. "does Programme A earn at
  Programme B's category"), search for the specific partner/merchant name
  directly rather than the held-programme name, the records are usually
  keyed that way.
- When two records independently describe what looks like the same
  real-world fact (same date, same mechanism, different composition or
  provenance), don't silently merge or silently ignore the duplication.
  Add an explicit cross-reference note on both pointing at the other,
  tagged `[cross-reference]` and `[hypothesis]` unless independently
  re-verified against primary source, so neither drifts out of sync and no
  downstream logic sums both as if additive.

This section is the canonical Airtable-conventions reference for this
project. Any Audit-specific skill should link to it, not restate it, this
supersedes the separately proposed `liq-airtable-verification`.

## KB precision rules

- The `LLM context block` field on Programme records is the actual prose
  fed to the model; it is the ground-truth target for narration-accuracy
  findings, not the structured Earn-rate records alone. The two can drift
  independently; check both.
- Conflicting source data is preserved with both dated value sets and
  tagged inline, never silently resolved to one figure.
- No fabricated KB data under any circumstances. Every claim traces to a
  primary source. Hypothesis-level findings carry the exact tag text
  (`[hypothesis]`, `[unverified]`, `[hypothesis, source-corroborated]`,
  `[source ambiguity]`, `[cross-reference]`) inline, not as a separate
  disclaimer elsewhere.
- Source notation gets written through literally even when it's internally
  odd (e.g. a stated band boundary that overlaps the previous band's upper
  bound by a small margin), don't silently "correct" the source's own
  numbers. Flag the oddity inline instead.

## Frontend / WordPress conventions

### What survives a widget save `REWRITTEN 20 AUG 2026`

This is the section that has been wrong most often. Read it before
touching either page.

- **Pages render from `_elementor_data`**, never from `post_content`. A
  direct REST write to `post_content` succeeds silently but never
  reaches the live page. Raw Backbone `.set()` on the model doesn't
  register a publishable change either. The only write path that actually
  works is Elementor's own `$e.run('document/elements/settings', ...)`
  command API, followed by a human clicking Publish.
- **The write path determines what survives, not the widget type alone.**
  Verified on scratch pages 139 and 144, August 2026:

  | | HTML widget | Text Editor widget |
  |---|---|---|
  | Written via command API | **Everything survives** | **Everything survives** |
  | Opened and saved through the editor UI | Safe | **Destroys content** |

  A Text Editor widget opened in the editor and saved round-trips through
  TinyMCE and `wp_kses_post`, which **strip inline `<svg>`, empty inline
  elements such as `<span class="x" style="y"></span>`, and `<style>`
  blocks**, and insert `<p>` and `<br>` into what remains. On post 10 that
  is a measured loss of 11 SVG icons and 24 carousel spans, invisible in
  the editor because the editor is already showing the stripped version.
- **`<style>` blocks: this file was previously wrong, both halves.**
  *(Corrected 20 Aug 2026. This file said "Elementor's Custom HTML widget
  strips embedded `<style>` blocks on publish. Inline style blocks will
  silently not render." Verified false on scratch page 144: the block is
  stored intact and its rules apply, computed, on a server render.)*
  - **HTML widget: `<style>` is safe by any write path.**
  - **Text Editor widget: `<style>` survives only when written via the
    command API.** An editor-UI save destroys it, along with everything
    else in the table above.
  - **Do not shorten this to "Text Editor preserves `<style>`."** Without
    the write-path condition that sentence is false, and it would be the
    fourth wrong entry in this section.
  - **Open, not yet closed:** confirmed for storage and draft render.
    **Not confirmed for a published render**, which is what the original
    claim was specifically about. Closing when post 6 publishes with a
    `<style>` block in its content.
  - **Consequence:** CSS may travel with the content that depends on it
    inside an HTML widget, rather than going into Additional CSS. **This
    is not a reason to move the 46,044 bytes already there** — they work,
    and moving them is a large change with no forcing reason.
- **Inline `style=` attributes survive on both widget types**, by any
  write path. 32 are live on the landing page today. Where a small amount
  of styling can ride on the element itself, that is the lowest-risk
  option available.
- **A frozen editor may already have saved.** Observed 20 August: the
  editor tab froze, the save had in fact completed server-side, and on
  recovery the editor still showed unsaved changes. **Do not re-save to
  be sure.** Check the server first, via
  `/wp/v2/pages/<id>?context=edit`. On post 10 or post 6 a reflexive
  re-save is the loss described above.

### Mandatory pre-publish checks

All required on every publish.

- **Grep the widget's script content for ANY bare `&`, not `&&`.**
  *(Corrected 6 Aug 2026. This file previously said `&&`. That was the
  V1.2 understanding and it is wrong. The failure class is any bare
  ampersand: the first fix shipped against this bug,
  `Boolean(a) & Boolean(b)`, was itself corrupted on the next publish
  because a single `&` survived. An agent following the old wording
  would run the check that already failed once.)*
  The corruption is non-deterministic per occurrence and turns `&` into
  `&#038;`, silently breaking the script. `||` is unaffected.
  **Scope the grep to widget script content only.** A grep of the whole
  rendered page returns three hits on a healthy page, from WordPress
  core oembed and the theme's Google Fonts enqueue. A check that fails
  on a healthy page gets ignored within a fortnight.
  **One live instance remains** at `liq.html:1854`, `"&quot;"` inside a
  template literal. Uncorrupted today, low severity if it corrupts, and
  it is the instance any check must classify correctly on day one.
  **Structural fix, now evidenced rather than proposed:** the HTML widget
  preserves a literal `&&` intact. Moving script out of Text Editor
  widgets retires this failure class rather than guarding it. See SOP
  risk 8.3.
- **CTA slug swap.** Repo CTA links are Railway-relative (`href="/"`);
  the WordPress copies need the live slug. Five occurrences, one
  direction, in `liq-onboarding.html`. **`wallet/index.html` must be
  excluded** — it is first-party Railway, never WordPress-embedded, and
  `/` is correct there. A repo-wide replace corrupts the wallet.
  **Derive the count from the file; never hardcode it**, or the check
  passes while a sixth CTA points at the wrong page.
- **Additional CSS regeneration.** The merged block renders publicly as
  `<style id="wp-custom-css">` with a provenance header naming its
  source commit, so the drift check is mechanical: read the commit from
  the live header, compare it to the commit being published, diff a
  fresh regeneration against the live block.
  **Note: the regeneration script does not exist and never has.** It
  lived in a previous Code thread's working session and is not in git
  history on any branch. Authoring it is an open Code deliverable, and
  until then this step cannot be executed as written.
- **Content parity.** Diff the live widget content against the repo file
  at the commit being published, normalised for the CTA slug swap. Any
  other difference fails. **Note that stored WordPress content carries
  `wpautop` output** — `<p>` and `<br>` that the repo source does not
  have — so a zero-difference comparison can never pass. Compare
  structure and content, not bytes.
  *(Added 20 Aug 2026. Its absence is how eight stale `#1457e6` values
  survived a colour swap that was reported as verified live.)*
- **Element-count regression check.** Before and after any write to
  either page: `<svg>` count and empty-inline-element count. On post 10
  today those are 11 and 24. They are the first things a bad save
  removes, and they are invisible in the editor.
- Check computed heading colour after publish. Both pages carry a
  latent per-widget "Text Color" override in `post-{ID}.css` that can
  resurface once other explicit colour rules are removed or a page
  starts relying on inheritance instead.

### CSS and source-of-truth

- **CSS-collision-check methodology.** Both pages share one sitewide
  Additional CSS field. Before consolidating into it or adding to it,
  diff duplicate selectors and `:root` variables as full raw-text blocks
  between the two pages, not as a merged, last-one-wins map. A
  same-named selector or variable can genuinely carry different values
  per page, and a map comparison will silently hide that. Where values
  are confirmed identical or safely mergeable, consolidate globally;
  where a difference is genuinely page-purpose-driven, scope it via
  WordPress's own auto-generated `body.page-id-N` class rather than
  renaming variables.
- **Additional CSS is live on save.** One field, both pages, no draft
  state, no preview, no publish click. Any change to it is a live change
  and needs to be authorised as one. The same is true of
  `_elementor_page_settings` post meta, including `hide_title`: there is
  no draft copy of post meta, so writing it on a published page takes
  effect for visitors immediately.
- **GitHub is the source of truth for frontend files**; WordPress is
  maintained by deliberate re-write into the widget, not synced
  automatically. This has failed silently before: a fix landed only in
  WordPress and was never backported to the committed source, then
  regressed. Treat "committed to git" and "live on WordPress" as two
  separate claims, each needing its own verification, not one implying
  the other.
- **`main` auto-deploys to Railway.** `liq-onboarding.html` is served at
  `/onboarding` and `liq.html` at `/`, so a push is a live change to a
  second origin with no publish gate in front of it. Root-relative
  `/wp-content/uploads/...` paths resolve on WordPress and 404 there.
- **Git hunk-splitting**, for isolating one fix per commit out of a larger
  local diff: `git diff --unified=3`, parse on `@@` boundaries, `git apply
  --cached` per hunk/commit, and re-diff fresh between extractions rather
  than trusting a previous diff's line numbers. Watch for `git stash pop`
  triggering a 3-way merge that can silently resurrect stashed content.
- Moving a token block from page-local to sitewide (e.g. Additional CSS)
  changes cascade behaviour for every other page that still has its own
  local copy of the same variable names; check for that collision
  whenever a page with its own embedded tokens is next touched.

## Product boundaries

- LIQ recommends optimal spend routing across programmes the user already
  holds or is evaluating. It does not give comparative financial advice
  (e.g. which bank has the best interest rate). Tier-level differences in
  reward rates within a single programme are KB data, not advice, and are
  in scope.
- Advertising is not a revenue model for this product (rejected explicitly,
  Mint cited as the cautionary case).
