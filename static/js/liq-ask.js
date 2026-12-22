/*
 * LIQ tool page script. Served from Railway and used by both copies of the
 * page: liq.html here, and /liq-ask/ on WordPress. Merging a change to main
 * updates both, with no WordPress publish. It is a file, not inline, because
 * WordPress rewrites scripts kept in page content and has broken this one
 * three times.
 */
const API_BASE = "https://web-production-0a66a.up.railway.app";
const DAILY_LIMIT = 100;

function getSessionId() {
  try {
    let id = localStorage.getItem("liq_session_id");
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
      localStorage.setItem("liq_session_id", id);
    }
    return id;
  } catch { return Math.random().toString(36).slice(2); }
}

function getRemaining() {
  try { return parseInt(localStorage.getItem("liq_remaining") ?? DAILY_LIMIT, 10); }
  catch { return DAILY_LIMIT; }
}

function setRemaining(n) {
  try { localStorage.setItem("liq_remaining", n); } catch {}
  updateCounters(n);
}

function updateCounters(n) {
  const text = `${n} / ${DAILY_LIMIT} queries remaining`;
  document.getElementById("ask-counter").textContent = text;
  document.getElementById("review-counter").textContent = text;
  const joinCounter = document.getElementById("join-counter");
  if (joinCounter) joinCounter.textContent = text;
}

function switchTab(active) {
  // active = "ask" | "review"; selected panel expands directly below its tab.
  ["ask", "review"].forEach(t => {
    const tab = document.getElementById(`tab-${t}`);
    const panel = document.getElementById(`panel-${t}`);
    const isActive = t === active;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", isActive);
    tab.setAttribute("aria-expanded", isActive);
    panel.hidden = !isActive;
  });
  clearOutput();
  currentAnswerEl = null;
  const activeTab = document.getElementById(`tab-${active}`);
  activeTab.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function clearOutput() {
  document.getElementById("output-area").innerHTML = "";
}

let currentAnswerEl = null;

function setLoading(isLoading) {
  document.getElementById("ask-btn").disabled = isLoading;
  document.getElementById("analyse-btn").disabled = isLoading;
}

function appendTurn(question) {
  const area = document.getElementById("output-area");
  const turn = document.createElement("div");
  turn.className = "thread-turn";
  const q = document.createElement("div");
  q.className = "thread-question";
  q.textContent = question;
  const a = document.createElement("div");
  a.className = "thread-answer";
  a.innerHTML = `<p class="thinking">Analysing…</p>`;
  turn.appendChild(q);
  turn.appendChild(a);
  area.appendChild(turn);
  currentAnswerEl = a;
  turn.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderResponse(data, mode, targetEl) {
  const area = targetEl || document.getElementById("output-area");
  area.innerHTML = "";

  // Routing output (Mode 2 — only when routing is populated)
  if (mode === "2" ? (data.routing ? (data.routing.categories ? Object.keys(data.routing.categories).length : false) : false) : false) {
    area.appendChild(renderRouting(data.routing));
  }

  // LLM prose
  if (data.response) {
    area.appendChild(renderProse(data.response));
  }
}

function inlineFormat(s) {
  return s
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>');
}

function renderMarkdownTable(tableLines) {
  const parseRow = line => line.replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
  const headerCells = parseRow(tableLines[0]);
  const isSeparator = row => /^[\s:|-]+$/.test(row);
  const bodyStart = tableLines[1] ? (isSeparator(tableLines[1]) ? 2 : 1) : 1;
  const bodyRows = tableLines.slice(bodyStart).map(parseRow);

  let html = '<table class="prose-table"><thead><tr>';
  headerCells.forEach(c => { html += `<th>${inlineFormat(c)}</th>`; });
  html += "</tr></thead><tbody>";
  bodyRows.forEach(row => {
    html += "<tr>";
    row.forEach(c => { html += `<td>${inlineFormat(c)}</td>`; });
    html += "</tr>";
  });
  html += "</tbody></table>";
  return html;
}

function renderProse(text) {
  const div = document.createElement("div");
  div.className = "prose-output";

  // FIX: a "##" that appears mid-sentence (LLM didn't put it on its
  // own line) is forced onto a new line before block parsing below.
  const normalized = text.replace(/([^\n])##/g, "$1\n##");

  // Block-level parse: markdown tables, ## / # headings, --- rules.
  // Everything else passes through with inline bold/italic only.
  const lines = normalized.split("\n");
  let cleaned = "";
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (/^\|.*\|$/.test(trimmed)) {
      const tableLines = [];
      while (i < lines.length ? /^\|.*\|$/.test(lines[i].trim()) : false) {
        tableLines.push(lines[i].trim());
        i++;
      }
      cleaned += renderMarkdownTable(tableLines);
      continue;
    }

    const h3Match = trimmed.match(/^##\s+(.*)/);
    const h2Match = trimmed.match(/^#\s+(.*)/);

    if (h3Match) {
      cleaned += `<h3 class="prose-h3">${inlineFormat(h3Match[1])}</h3>`;
    } else if (h2Match) {
      cleaned += `<h2 class="prose-h2">${inlineFormat(h2Match[1])}</h2>`;
    } else if (/^---+$/.test(trimmed)) {
      cleaned += '<hr class="section-rule">';
    } else {
      cleaned += inlineFormat(lines[i]) + "\n";
    }
    i++;
  }

  const prose = document.createElement("div");
  prose.className = "prose-body";
  prose.innerHTML = cleaned;
  div.appendChild(prose);

  return div;
}

// Escapes a value for safe innerHTML interpolation. Needed here because
// category keys in routing.categories come straight from the request's
// user_spec.categories object — the shipped frontend only ever sends the
// six known keys, but /analyse is a public endpoint and nothing stops a
// raw request from putting arbitrary text in that key.
function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value == null ? "" : String(value);
  return div.innerHTML;
}

// resolve_spend_routing() (app.py) only ever emits "percent" and
// "per_litre" for a priced category (grep-verified against every
// return_type literal in that function) — the fallback covers any
// future addition without silently rendering "undefined".
function formatReturnRate(returnType, rate) {
  switch (returnType) {
    case "percent": return `${rate}%`;
    case "per_litre": return `R${rate}/litre`;
    default: return `${rate} ${escapeHtml(returnType)}`;
  }
}

// Friction score's Airtable field description documents a 0–3 scale,
// but live data already has a record at 4 (UCount Rewards) — bucket with
// an open-ended top end rather than a closed 1-5 range so it doesn't
// silently mis-bucket the next outlier.
function frictionBucket(score) {
  if (score == null) return null;
  if (score <= 1) return "low";
  if (score === 2) return "medium";
  return "high";
}

function renderAlternativeHtml(alt) {
  const rateText = formatReturnRate(alt.return_type, alt.return_rate);
  const notes = alt.notes ? ` — ${escapeHtml(alt.notes)}` : "";
  return `<div class="routing-alternative">Alternative: <strong>${escapeHtml(programmeLabel(alt.programme))}</strong> — ${rateText}${notes}</div>`;
}

const CATEGORY_LABELS = {
  groceries: "Groceries", dining: "Dining", clothing: "Clothing",
  travel: "SAA-operated flights", health_beauty: "Health and beauty",
};
const categoryLabel = key => CATEGORY_LABELS[key] || key;
// "Better Rewards" alone doesn't say whose programme it is.
const programmeLabel = name => (PROGRAMME_CATALOG_BY_VALUE[name] || { label: name }).label;

function renderRoutingRow(categoryName, cat) {
  const row = document.createElement("div");
  row.className = "routing-row";

  if (!cat.best_programme) {
    row.classList.add("routing-row-empty");
    row.innerHTML = `
      <div class="routing-row-main">
        <div class="routing-category">${escapeHtml(categoryLabel(categoryName))}</div>
        <div class="routing-empty-msg">No rand value</div>
      </div>
      ${cat.notes ? `<div class="routing-notes">${escapeHtml(cat.notes)}</div>` : ""}
    `;
    return row;
  }

  const rateText = formatReturnRate(cat.return_type, cat.return_rate);
  const returnText = cat.estimated_monthly_return != null ? `R${cat.estimated_monthly_return}` : "—";
  const bucket = frictionBucket(cat.friction_score);
  const frictionHtml = bucket
    ? `<div class="routing-friction friction-${bucket}" title="Friction score: ${cat.friction_score}">${bucket.toUpperCase()}</div>`
    : "<div></div>";

  row.innerHTML = `
    <div class="routing-row-main">
      <div class="routing-category">${escapeHtml(categoryLabel(categoryName))}</div>
      <div class="routing-programme">${escapeHtml(programmeLabel(cat.best_programme))}</div>
      <div class="routing-rate">${rateText}</div>
      <div class="routing-return">${returnText}</div>
      ${frictionHtml}
    </div>
    ${cat.requires_financial_product ? `<div class="routing-flags">⚠️ Requires a new financial product</div>` : ""}
    ${cat.notes ? `<div class="routing-notes">${escapeHtml(cat.notes)}</div>` : ""}
    ${cat.alternative ? renderAlternativeHtml(cat.alternative) : ""}
  `;
  return row;
}

function renderUncategorised(entries) {
  const div = document.createElement("div");
  div.className = "routing-uncategorised";
  const title = document.createElement("p");
  title.className = "routing-uncategorised-title";
  title.textContent = "Also confirmed, not priced";
  div.appendChild(title);
  entries.forEach(([categoryName, matches]) => {
    const row = document.createElement("p");
    row.className = "routing-uncategorised-row";
    row.innerHTML = `<strong>${escapeHtml(categoryLabel(categoryName))}:</strong> ${escapeHtml(matches.join(", "))}`;
    div.appendChild(row);
  });
  return div;
}

function renderRouting(routing) {
  const div = document.createElement("div");
  div.className = "routing-output";

  if (routing.total_monthly_uplift != null) {
    const summary = document.createElement("div");
    summary.className = "routing-summary";
    const penaltyNote = routing.friction_penalty_applied
      ? `<span class="routing-friction-note">Friction penalty applied: R${routing.friction_penalty_applied}</span>`
      : "";
    summary.innerHTML = `Estimated monthly uplift: R${routing.total_monthly_uplift}${penaltyNote}`;
    div.appendChild(summary);
  }

  const categoryEntries = Object.entries(routing.categories || {});
  if (categoryEntries.length) {
    const list = document.createElement("div");
    list.className = "routing-list";
    categoryEntries.forEach(([categoryName, cat]) => {
      list.appendChild(renderRoutingRow(categoryName, cat));
    });
    div.appendChild(list);
  }

  const uncategorisedEntries = Object.entries(routing.uncategorised_kb_matches || {})
    .filter(([, matches]) => matches ? matches.length : false);
  if (uncategorisedEntries.length) {
    div.appendChild(renderUncategorised(uncategorisedEntries));
  }

  return div;
}

async function submitAsk() {
  const input = document.getElementById("ask-input");
  const message = input.value.trim();
  if (!message) return;

  const remaining = getRemaining();
  if (remaining <= 0) {
    showError("You've used your daily query limit. Come back tomorrow.");
    return;
  }

  input.value = "";
  appendTurn(message);
  setLoading(true);

  const programmes_held = getProgrammesHeldPayload();
  const noCardsSelected = programmes_held.length === 0;
  const otherAckText = getOtherAcknowledgement();

  try {
    const res = await fetch(`${API_BASE}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        session_id: getSessionId(),
        user_spec: { programmes_held }
      })
    });

    if (res.status === 429) {
      setRemaining(0);
      currentAnswerEl.innerHTML = `<p class="error-msg">You've used your daily query limit. Come back tomorrow.</p>`;
      return;
    }

    const data = await res.json();
    setRemaining(data.remaining ?? remaining - 1);
    renderResponse(data, data.mode ?? "1", currentAnswerEl);
    // Ask is exempt from the zero-cards gate (Spend Check/Should I Join
    // both block instead) -- proceeds with a general, unpersonalised
    // answer and closes with a nudge toward Spend Check every time. The
    // Other-acknowledgement line is independent and can appear alongside
    // it -- they say different things and aren't mutually exclusive.
    appendOtherAcknowledgement(currentAnswerEl, otherAckText);
    // No literal ampersand anywhere in this file's script, not even a
    // single one -- WordPress's render pipeline for this widget (Text
    // Editor storing raw code it isn't built for) has been observed to
    // entity-corrupt a bare ampersand inside a script tag on some
    // publishes, both a doubled one and a lone one from an earlier fix
    // attempt, each time silently breaking the whole script.
    // .every(Boolean) on a short-lived array is the ampersand-free
    // truthiness-only stand-in used throughout this file -- none of
    // these conditions depend on the actual, non-boolean value the
    // logical-AND form would have returned, only on its truthiness, and
    // none need the array to persist past this one expression.
    if ([noCardsSelected, currentAnswerEl].every(Boolean)) {
      const nudge = document.createElement("p");
      nudge.className = "ask-nudge";
      nudge.textContent = "Select your cards and go to Spend Check to see what you're leaving on the table.";
      currentAnswerEl.appendChild(nudge);
    }

  } catch {
    if (currentAnswerEl) currentAnswerEl.innerHTML = `<p class="error-msg">LoyaltyIQ is unavailable right now. Try again in a moment.</p>`;
  } finally {
    setLoading(false);
  }
}

async function submitAnalyse() {
  const remaining = getRemaining();
  if (remaining <= 0) {
    showError("You've used your daily query limit. Come back tomorrow.");
    return;
  }

  // Real held LPs only -- "Other" must never satisfy this gate, ticking
  // it isn't the same as holding a card LIQ can actually price.
  if (heldState.size === 0) {
    if ([otherHeld.checked, otherHeld.text.trim()].every(Boolean)) {
      showError("Other isn't included in your results yet. Tick at least one covered programme to continue.");
    } else {
      showError("Select at least one card first, LIQ needs to know what you hold to give you a real answer.");
    }
    return;
  }

  const categories = {
    groceries: parseFloat(document.getElementById("cat-groceries").value) || 0,
    dining:    parseFloat(document.getElementById("cat-dining").value) || 0,
    clothing:  parseFloat(document.getElementById("cat-clothing").value) || 0,
    travel:    parseFloat(document.getElementById("cat-travel").value) || 0,
    health_beauty: parseFloat(document.getElementById("cat-healthbeauty").value) || 0,
  };

  const programmes_held = getProgrammesHeldPayload();
  const otherAckText = getOtherAcknowledgement();

  const area = document.getElementById("output-area");
  area.innerHTML = `<p class="thinking">Analysing…</p>`;
  setLoading(true);

  try {
    const res = await fetch(`${API_BASE}/analyse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "",
        user_spec: { categories, programmes_held }
      })
    });

    if (res.status === 429) {
      setRemaining(0);
      showError("You've used your daily query limit. Come back tomorrow.");
      return;
    }

    const data = await res.json();
    if (!res.ok) {
      showError(data.error || "Something went wrong. Please try again.");
      return;
    }
    setRemaining(remaining - 1);
    renderResponse(data, "2");
    appendOtherAcknowledgement(area, otherAckText);

  } catch {
    showError("LoyaltyIQ is unavailable right now. Try again in a moment.");
  } finally {
    setLoading(false);
  }
}

function showError(msg) {
  const area = document.getElementById("output-area");
  area.innerHTML = `<p class="error-msg">${msg}</p>`;
}

// ─── Shared programme selector: one catalog, one selection state, ───────
// used by Ask, Spend Check, and Should I Join alike. Tick once, applies
// everywhere. Retires the three independently-drifted lists this used to
// be (Ask's own checkboxes, Spend Check's own checkboxes, JOIN_PROGRAMMES).

// Canonical casing matches Airtable's Programme name field exactly (e.g.
// "Absa Rewards", not the old JOIN_PROGRAMMES "ABSA Rewards") -- `value`
// is the only thing ever submitted to the backend, `label` is display
// text only, identical across all three moments now (no more per-panel
// abbreviations). Order is alphabetical by each item's own sort name,
// "Other" pinned last regardless -- the Woolworths row sorts by its
// first child, "MyDifference", not by "Woolworths" itself.
// `financial` marks programmes that need a bank, card or insurance product.
// They can be held, but are never offered under Should I Join.
const PROGRAMME_CATALOG = [
  { key: "absa", value: "Absa Rewards", financial: true, label: "Absa Rewards",
    tiers: ["Tier 1", "Tier 2", "Tier 3", "Tier 4", "Tier 5"],
    pointsLabel: "Current Absa Rewards balance (optional)" },
  { key: "betterrewards", value: "Better Rewards", label: "Dis-Chem Better Rewards" },
  { key: "capitec", value: "Capitec Live Better", financial: true, label: "Capitec Live Better" },
  { key: "clicks", value: "Clicks ClubCard", label: "Clicks ClubCard" },
  { key: "vitality", value: "Discovery Vitality", financial: true, label: "Discovery Vitality",
    tiers: ["Blue", "Bronze", "Silver", "Gold", "Diamond"],
    pointsLabel: "Current Vitality points this year (optional)" },
  { key: "fnbebucks", value: "FNB eBucks", financial: true, label: "FNB eBucks",
    tiers: ["FNB Easy PAYU", "FNB Easy Bundle", "FNB Aspire", "FNB Premier", "FNB Private Clients", "FNB Private Wealth", "RMB Private Bank"],
    pointsLabel: "Current eBucks balance (optional)" },
  { isGroup: true, groupLabel: "Woolworths", children: [
      { key: "mydifference", value: "MyDifference", label: "MyDifference",
        tiers: ["Loyal", "Ambassador", "VIP"] },
      { key: "mydifferenceplus", value: "MyDifference PLUS", financial: true, label: "MyDifference PLUS" },
    ] },
  { key: "voyager", value: "SAA Voyager", label: "SAA Voyager",
    tiers: ["Blue", "Silver", "Gold", "Platinum"],
    pointsLabel: "Current Voyager Miles balance (optional)" },
  { key: "shellvplus", value: "Shell V+", label: "Shell V+",
    tiers: ["V+ Regular", "V+ Super", "V+ Premium", "V+ Ultra", "V+ Ultra Plus", "V+ Ultra *****"],
    pointsLabel: "Current ZAR cashback balance this period (optional)" },
  { key: "ucount", value: "UCount Rewards", financial: true, label: "Standard Bank UCount",
    tiers: ["Tier 1", "Tier 2", "Tier 3", "Tier 4", "Tier 5"],
    pointsLabel: "Current UCount Rewards points balance (optional)" },
  { key: "xtrasavings", value: "Xtra Savings", label: "Xtra Savings" },
  { isOther: true, key: "other", label: "Other" },
];

// Flattened view (Woolworths' two children in place of the group
// wrapper, "Other" excluded) -- used wherever a plain list of real,
// nameable programmes is needed: Should I Join's candidate picker and
// payload building. "Other" isn't a real programme name, so it's never
// a join-evaluation candidate and never appears here.
function catalogFlat() {
  const flat = [];
  PROGRAMME_CATALOG.forEach(item => {
    if (item.isGroup) flat.push(...item.children);
    else if (!item.isOther) flat.push(item);
  });
  return flat;
}

const PROGRAMME_CATALOG_BY_KEY = {};
catalogFlat().forEach(c => { PROGRAMME_CATALOG_BY_KEY[c.key] = c; });

const PROGRAMME_CATALOG_BY_VALUE = {};
catalogFlat().forEach(c => { PROGRAMME_CATALOG_BY_VALUE[c.value] = c; });

// Top-level standalone items only (no Woolworths children, no Other) --
// these are the ones rendered as chip-toggle buttons in the shared
// selector. Woolworths stays a checkbox pair, Other stays a checkbox +
// text field, both unchanged from the existing build.
function catalogFlatStandalone() {
  return PROGRAMME_CATALOG.filter(item => [!item.isGroup, !item.isOther].every(Boolean));
}

// Single source of truth for "what do you hold" -- value -> {tier,
// balance}. Ticking a box in any one panel updates this and re-renders
// every other mounted panel so they immediately reflect it too. This is
// the actual "tick once, applies everywhere" mechanism.
const heldState = new Map();
let otherHeld = { checked: false, text: "" };

// ─── Eligibility flags: self-declared personal attributes ───────────────
// A card is a possession, an eligibility flag is a personal attribute --
// kept visually and structurally separate from the card selector on
// purpose, never a programmes_held entry, never usable to satisfy the
// "select at least one card" gate. Same "tick once, applies everywhere"
// sharing as the card selector. Adding a second flag later (students,
// nurses) is a data change to this array, not a markup rebuild.
const ELIGIBILITY_FLAGS = [
  { key: "60plus", label: "60 or older? You may qualify for extra discounts." },
];

const eligibilityState = new Set();

function isEligible(flagKey) {
  return eligibilityState.has(flagKey);
}

const HELD_STATE_STORAGE_KEY = "liq_held_state";

function saveHeldStateToSession() {
  try {
    const held = [];
    heldState.forEach((meta, value) => held.push({ value, tier: meta.tier, balance: meta.balance }));
    sessionStorage.setItem(HELD_STATE_STORAGE_KEY, JSON.stringify({
      held, other: otherHeld, eligibility: Array.from(eligibilityState),
    }));
  } catch {}
}

function restoreHeldStateFromSession() {
  try {
    const raw = sessionStorage.getItem(HELD_STATE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    (parsed.held || []).forEach(h => heldState.set(h.value, { tier: h.tier, balance: h.balance }));
    if (parsed.other) otherHeld = parsed.other;
    (parsed.eligibility || []).forEach(k => eligibilityState.add(k));
  } catch {}
}

function getProgrammesHeldPayload() {
  // "Other" is deliberately excluded here, always -- it has no KB match
  // (neither the unverified Programme pool nor the verified Programmes
  // table is a safe target, per the settled Design debate) and must
  // never reach /chat or /analyse, ticked or not, regardless of text.
  const entries = [];
  heldState.forEach((meta, value) => {
    const entry = { name: value };
    if (meta.tier) entry.tier = meta.tier;
    if ([meta.balance != null, !Number.isNaN(meta.balance)].every(Boolean)) entry.balance = meta.balance;
    entries.push(entry);
  });
  return entries;
}

// Returns the fixed acknowledgement sentence when Other was ticked with
// non-empty text, else null -- inert doesn't mean silent, dropping
// stated input without saying so is the same failure shape as showing
// unsourced data, just in a different spot.
function getOtherAcknowledgement() {
  if ([otherHeld.checked, otherHeld.text.trim()].every(Boolean)) {
    return `You mentioned ${otherHeld.text.trim()}, that's not one of LIQ's covered programmes yet, so it isn't reflected below.`;
  }
  return null;
}

function appendOtherAcknowledgement(targetEl, ackText) {
  if (!ackText || !targetEl) return;
  const p = document.createElement("p");
  p.className = "other-ack";
  p.textContent = ackText; // textContent, not innerHTML -- name is untrusted input.
  targetEl.appendChild(p);
}

// Standalone catalog items render as chip-toggle buttons (matches the
// approved visual redesign). No inline drilldown here at all -- tier
// and balance capture for held tiered cards lives in a single
// consolidated panel inside Spend Check instead (see renderTierPanelHtml
// below), not attached per-row to the shared selector.
function renderProgrammeChip(item, idPrefix) {
  const id = `${idPrefix}-${item.key}`;
  const held = heldState.has(item.value);
  return `<button class="prog-chip${held ? " prog-chip-held" : ""}" data-value="${item.value}" id="${id}" type="button" aria-pressed="${held}">${item.label}</button>`;
}

// Woolworths' two children stay checkboxes, not chips -- same as the
// Other row below, this predates the mockup and isn't being reconciled
// to it, matches the existing, already-approved visual language for
// "grouped under one merchant name" specifically.
function renderProgrammeRow(item, idPrefix, isGroupChild) {
  const id = `${idPrefix}-${item.key}`;
  const checked = heldState.has(item.value) ? "checked" : "";
  return `
    <div class="programme-row">
      <label class="prog-checkbox-label${isGroupChild ? " ask-merchant-sub" : ""}">
        <input class="shared-prog-checkbox" data-value="${item.value}" data-prog-key="${item.key}" id="${id}" type="checkbox" value="${item.value}" ${checked}/>
        ${item.label}
      </label>
    </div>`;
}

function renderOtherRow(idPrefix) {
  const id = `${idPrefix}-other`;
  const checked = otherHeld.checked ? "checked" : "";
  return `
    <div class="programme-row">
      <label class="prog-checkbox-label">
        <input class="shared-other-checkbox" id="${id}" type="checkbox" ${checked}/>
        Other
      </label>
      <input class="shared-other-input" id="${id}-text" placeholder="Programme name" type="text" value="${otherHeld.text.replace(/"/g, "&quot;")}"/>
      <p class="wallet-note other-caption">Not one of LIQ's covered programmes yet, won't be included in your results.</p>
    </div>`;
}

function renderChecklistHtml(idPrefix) {
  const chips = catalogFlatStandalone().map(item => renderProgrammeChip(item, idPrefix)).join("");
  const groupHtml = PROGRAMME_CATALOG.filter(i => i.isGroup).map(item => {
    const rows = item.children.map(c => renderProgrammeRow(c, idPrefix, true)).join("");
    return `<div class="ask-merchant-group"><div class="ask-merchant-name">${item.groupLabel}</div>${rows}</div>`;
  }).join("");
  const otherHtml = renderOtherRow(idPrefix);
  return `<div class="chip-row">${chips}</div>${groupHtml}${otherHtml}`;
}

const mountedChecklists = []; // [{ containerId, idPrefix }]

function mountChecklist(containerId, idPrefix) {
  mountedChecklists.push({ containerId, idPrefix });
  renderMountedChecklist(containerId, idPrefix);
}

function renderMountedChecklist(containerId, idPrefix) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = renderChecklistHtml(idPrefix);
  wireChecklistEvents(container);
}

// Directly below the card selector, but its own container -- a card is
// a possession, an eligibility flag is a personal attribute, kept
// visually and structurally separate on purpose.
function renderEligibilityHtml(idPrefix) {
  const rows = ELIGIBILITY_FLAGS.map(flag => {
    const id = `${idPrefix}-eligibility-${flag.key}`;
    const checked = eligibilityState.has(flag.key) ? "checked" : "";
    return `
      <div class="programme-row">
        <label class="prog-checkbox-label">
          <input class="shared-eligibility-checkbox" data-flag-key="${flag.key}" id="${id}" type="checkbox" ${checked}/>
          ${flag.label}
        </label>
      </div>`;
  }).join("");
  return `
    <div class="eligibility-section">
      <p class="eligibility-heading">Any of these apply to you?</p>
      <p class="wallet-note">Optional, self-declared, shared by Ask, Spend Check and Should I Join</p>
      ${rows}
    </div>`;
}

const mountedEligibilitySections = []; // [{ containerId, idPrefix }]

function mountEligibilitySection(containerId, idPrefix) {
  mountedEligibilitySections.push({ containerId, idPrefix });
  renderMountedEligibilitySection(containerId, idPrefix);
}

function renderMountedEligibilitySection(containerId, idPrefix) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = renderEligibilityHtml(idPrefix);
  container.querySelectorAll(".shared-eligibility-checkbox").forEach(cb => {
    cb.addEventListener("change", () => {
      const key = cb.dataset.flagKey;
      if (cb.checked) eligibilityState.add(key);
      else eligibilityState.delete(key);
      onEligibilityChanged();
    });
  });
}

// Re-renders every mounted instance so ticking in one panel is reflected
// in the other immediately, same "tick once, applies everywhere"
// mechanism as the card selector, persisted the same way.
function onEligibilityChanged() {
  saveHeldStateToSession();
  mountedEligibilitySections.forEach(({ containerId, idPrefix }) => {
    renderMountedEligibilitySection(containerId, idPrefix);
  });
}

function wireChecklistEvents(container) {
  container.querySelectorAll(".shared-prog-checkbox").forEach(cb => {
    cb.addEventListener("change", () => {
      const value = cb.dataset.value;
      if (cb.checked) {
        if (!heldState.has(value)) heldState.set(value, {});
      } else {
        heldState.delete(value);
      }
      onHeldStateChanged();
    });
  });
  container.querySelectorAll(".prog-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      const value = chip.dataset.value;
      if (heldState.has(value)) {
        heldState.delete(value);
      } else {
        heldState.set(value, {});
      }
      onHeldStateChanged();
    });
  });
  const otherCb = container.querySelector(".shared-other-checkbox");
  const otherInput = container.querySelector(".shared-other-input");
  if (otherCb) {
    otherCb.addEventListener("change", () => {
      otherHeld.checked = otherCb.checked;
      onHeldStateChanged();
    });
  }
  if (otherInput) {
    otherInput.addEventListener("input", () => {
      otherHeld.text = otherInput.value;
      onOtherTextChanged();
    });
  }
}

// Re-renders every mounted instance so a tick in one panel is reflected
// in the others immediately, and persists to sessionStorage so it
// survives a reload within the same tab session (same durability the
// old per-panel state never actually had to begin with).
function onHeldStateChanged() {
  saveHeldStateToSession();
  mountedChecklists.forEach(({ containerId, idPrefix }) => {
    renderMountedChecklist(containerId, idPrefix);
  });
  renderJoinHeldSummary();
  renderMountedTierPanel();
}

// Other's free text doesn't re-render the whole list (would steal focus
// mid-keystroke) -- just syncs the other instances' text value directly.
function onOtherTextChanged() {
  saveHeldStateToSession();
  mountedChecklists.forEach(({ idPrefix }) => {
    const input = document.getElementById(`${idPrefix}-other-text`);
    if ([input, document.activeElement !== input].every(Boolean)) input.value = otherHeld.text;
  });
  renderJoinHeldSummary();
}

// Consolidated tier/balance capture for held cards that have a tier
// structure, lives inside Spend Check only (#tier-panel-section) rather
// than inline per-chip in the shared selector -- keeps the chip row
// itself a plain toggle, matching the mockup's chip-only interaction,
// while still capturing tier and balance where the field already
// existed in the prior build (not dropped, just relocated).
let tierPanelContainerId = null;

function mountTierPanel(containerId) {
  tierPanelContainerId = containerId;
  renderMountedTierPanel();
}

function renderTierPanelHtml() {
  const entries = Array.from(heldState.entries())
    .map(([value, meta]) => ({ value, meta, item: PROGRAMME_CATALOG_BY_VALUE[value] }))
    .filter(({ item }) => Boolean(item?.tiers));
  if (!entries.length) {
    return `<p class="wallet-note">Tick a card with tiers above (in "My Cards") to record its tier or balance here.</p>`;
  }
  return entries.map(({ value, meta, item }) => {
    const id = `tierpanel-${item.key}`;
    const tierOptions = item.tiers.map(t =>
      `<option value="${t}" ${meta.tier === t ? "selected" : ""}>${t}</option>`
    ).join("");
    return `
      <div class="tier-panel-row">
        <div class="tier-panel-name">${item.label}</div>
        <div class="field-group-sm">
          <label for="${id}-tier">Tier (optional)</label>
          <select class="prog-tier-select" data-prog-value="${value}" id="${id}-tier">
            <option value="">Not sure / skip</option>
            ${tierOptions}
          </select>
        </div>
        ${item.pointsLabel ? `
        <div class="field-group-sm">
          <label for="${id}-points">${item.pointsLabel}</label>
          <input class="prog-points-input" data-prog-value="${value}" id="${id}-points" inputmode="numeric" min="0" type="number" value="${meta.balance != null ? meta.balance : ""}"/>
        </div>` : ""}
      </div>`;
  }).join("");
}

function renderMountedTierPanel() {
  if (!tierPanelContainerId) return;
  const container = document.getElementById(tierPanelContainerId);
  if (!container) return;
  container.innerHTML = renderTierPanelHtml();
  container.querySelectorAll(".prog-tier-select").forEach(sel => {
    sel.addEventListener("change", () => {
      const meta = heldState.get(sel.dataset.progValue);
      if (meta) { meta.tier = sel.value || undefined; saveHeldStateToSession(); }
    });
  });
  container.querySelectorAll(".prog-points-input").forEach(inp => {
    inp.addEventListener("input", () => {
      const meta = heldState.get(inp.dataset.progValue);
      if (meta) { meta.balance = inp.value ? parseFloat(inp.value) : undefined; saveHeldStateToSession(); }
    });
  });
}

// ─── Should I Join: free and open, no Spend Check needed first ─────────

function renderJoinSection() {
  const body = document.getElementById("join-body");
  body.innerHTML = renderJoinPickerHtml();
  wireJoinUnlocked();
}

// Candidate list sources the same canonical catalog now (fixes
// JOIN_PROGRAMMES' stale "ABSA Rewards" casing and its missing SAA
// Voyager) -- "Other" excluded, evaluating "should I join" a free-text
// unknown isn't a groundable question. This answers a different
// question (which NEW programme to evaluate) than the shared held
// state (what you already hold), so it stays its own radio picker
// rather than merging into the checkbox state.
function renderJoinPickerHtml() {
  const radios = catalogFlat().filter(p => !p.financial).map(p =>
    `<label class="prog-checkbox-label"><input class="join-prog-radio" name="join-programme" type="radio" value="${p.value}"/> ${p.label}</label>`
  ).join("");

  return `
    <p class="ask-selector-label">Which programme are you considering?</p>
    <div class="checkbox-grid" id="join-programme-grid">${radios}</div>
    <p class="wallet-note">Programmes that need a bank account, card or insurance product aren't listed. LoyaltyIQ doesn't advise on those.</p>
    <div class="join-held-section" id="join-held-section"></div>
    <button disabled="" id="join-evaluate-btn" type="button">Evaluate now</button>
    <div aria-live="polite" class="counter" id="join-counter"></div>
  `;
}

// Read-only recap of the shared held state -- always in sync with
// Spend Check, nothing to separately confirm now that ticking is
// shared ("tick once, applies everywhere" would be contradicted by a
// second confirm-and-re-edit step here). Edit happens in Spend Check.
function renderJoinHeldSummary() {
  const section = document.getElementById("join-held-section");
  if (!section) return;
  const payload = getProgrammesHeldPayload();
  if (!payload.length) {
    section.innerHTML = `<p class="ask-selector-label">No cards selected yet. Tick the ones you hold under My Cards above.</p>`;
    return;
  }
  const slots = payload.map(p => `<div class="wallet-slot wallet-filled">${p.name}</div>`).join("");
  section.innerHTML = `
    <p class="ask-selector-label">Your held cards</p>
    <div class="wallet-grid join-recap-grid">${slots}</div>
  `;
}

function updateJoinEvaluateState() {
  const btn = document.getElementById("join-evaluate-btn");
  if (!btn) return;
  const hasSelection = !!document.querySelector(".join-prog-radio:checked");
  btn.disabled = !hasSelection;
}

function wireJoinUnlocked() {
  renderJoinHeldSummary();
  document.querySelectorAll(".join-prog-radio").forEach(r => {
    r.addEventListener("change", updateJoinEvaluateState);
  });
  updateCounters(getRemaining());
  document.getElementById("join-evaluate-btn").addEventListener("click", submitJoinEvaluate);
  updateJoinEvaluateState();
}

async function submitJoinEvaluate() {
  const selected = document.querySelector(".join-prog-radio:checked");
  if (!selected) return;

  const remaining = getRemaining();
  if (remaining <= 0) {
    showError("You've used your daily query limit. Come back tomorrow.");
    return;
  }

  // Canonical Programme name embedded in natural language — detect_mode()
  // needs "worth it" for Mode 3, _detect_evaluated_programme() needs the
  // exact Programme name (not Common name) to ground the evaluation.
  const message = `Is ${selected.value} worth it?`;
  const otherAckText = getOtherAcknowledgement();

  const area = document.getElementById("output-area");
  area.innerHTML = `<p class="thinking">Analysing…</p>`;
  area.scrollIntoView({ behavior: "smooth", block: "nearest" });
  setLoading(true);
  document.getElementById("join-evaluate-btn").disabled = true;

  try {
    const res = await fetch(`${API_BASE}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        session_id: getSessionId(),
        user_spec: { programmes_held: getProgrammesHeldPayload() }
      })
    });

    if (res.status === 429) {
      setRemaining(0);
      showError("You've used your daily query limit. Come back tomorrow.");
      return;
    }

    const data = await res.json();
    setRemaining(data.remaining ?? remaining - 1);
    renderResponse(data, data.mode ?? "3");
    appendOtherAcknowledgement(area, otherAckText);

  } catch {
    showError("LoyaltyIQ is unavailable right now. Try again in a moment.");
  } finally {
    setLoading(false);
    updateJoinEvaluateState();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  restoreHeldStateFromSession();
  updateCounters(getRemaining());
  mountChecklist("shared-programme-grid", "cards");
  mountEligibilitySection("shared-eligibility-section", "cards");
  mountTierPanel("tier-panel-section");
  renderJoinSection();

  // Sync remaining count from server on load — overrides stale localStorage
  fetch(`${API_BASE}/session?session_id=${encodeURIComponent(getSessionId())}`)
    .then(r => r.json())
    .then(d => { if (d.remaining != null) setRemaining(d.remaining); })
    .catch(() => {});

  document.getElementById("tab-ask").addEventListener("click", () => switchTab("ask"));
  document.getElementById("tab-review").addEventListener("click", () => switchTab("review"));

  document.getElementById("ask-btn").addEventListener("click", submitAsk);
  document.getElementById("ask-input").addEventListener("keydown", e => {
    if (e.key === "Enter") submitAsk();
  });

  document.getElementById("analyse-btn").addEventListener("click", submitAnalyse);

  openFromHash();
  window.addEventListener("hashchange", openFromHash);
});

// Lets the homepage link straight to a moment: /#spend-check, /#should-i-join
function openFromHash() {
  if (location.hash === "#spend-check") switchTab("review");
  if (location.hash === "#should-i-join") {
    document.getElementById("join-title").scrollIntoView({ block: "center" });
  }
}

// bfcache restores (back-button navigation) don't re-fire DOMContentLoaded,
// so Join's gate would otherwise show whatever was rendered before
// navigating away — always re-derive it fresh from session state.
window.addEventListener("pageshow", () => {
  renderJoinSection();
});
