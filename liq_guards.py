"""
Deterministic guards around the LIQ engine. No LLM calls, no Flask, no I/O.

  - clean_user_spec():  validates request input before it reaches the engine
                        or the system prompt
  - public_note():      strips internal sourcing commentary from KB notes
  - plain_summary():    puts a Spend Check result into words
  - safe_reply():       removes untraceable figures from Ask and Should I Join
  - DailyLimiter:       per-session, per-IP and service-wide daily limits
"""

import math
import re
import threading
from datetime import datetime, timedelta, timezone

SAST = timezone(timedelta(hours=2))  # South Africa has no daylight saving

MAX_MONTHLY_SPEND = 1_000_000  # rand per category; above this is a typo or abuse
MAX_HELD = 25


class InvalidSpec(ValueError):
    """The request's user_spec can't be used. The message is safe to show."""


def _norm(value) -> str:
    return str(value or "").strip().lower()


# ─── Input ────────────────────────────────────────────────────────────────────

def clean_user_spec(raw, known_categories, programme_tiers: dict[str, list[str]]) -> dict:
    """
    Returns {"categories": {...}, "programmes_held": [{"name", "tier"}]}.

    programme_tiers maps canonical Programme name -> its tier names. Held
    programmes are matched case-insensitively and rewritten to the canonical
    name. Unknown names and tiers are dropped, because held names are placed
    in the system prompt and must never carry free text from the caller.
    """
    if raw in (None, ""):
        raw = {}
    if not isinstance(raw, dict):
        raise InvalidSpec("Spend profile is not in the expected format.")

    raw_categories = raw.get("categories") or {}
    if not isinstance(raw_categories, dict):
        raise InvalidSpec("Spend categories are not in the expected format.")

    categories = {}
    for key, value in raw_categories.items():
        if key not in known_categories:
            continue
        if isinstance(value, bool):
            raise InvalidSpec("Monthly spend must be a number.")
        try:
            amount = float(value or 0)
        except (TypeError, ValueError):
            raise InvalidSpec("Monthly spend must be a number.") from None
        if not math.isfinite(amount) or amount < 0 or amount > MAX_MONTHLY_SPEND:
            raise InvalidSpec("Monthly spend must be between R0 and R1,000,000.")
        if amount:
            categories[key] = int(amount) if amount.is_integer() else round(amount, 2)

    raw_held = raw.get("programmes_held") or []
    if not isinstance(raw_held, list):
        raise InvalidSpec("Held programmes are not in the expected format.")

    canonical = {_norm(name): name for name in programme_tiers}
    held = {}
    for entry in raw_held[:MAX_HELD]:
        name = entry.get("name") if isinstance(entry, dict) else entry
        tier = entry.get("tier") if isinstance(entry, dict) else None
        real_name = canonical.get(_norm(name))
        if not real_name:
            continue
        tiers = {_norm(t): t for t in programme_tiers[real_name]}
        held[real_name] = tiers.get(_norm(tier)) or held.get(real_name)

    return {
        "categories": categories,
        "programmes_held": [{"name": n, "tier": t} for n, t in held.items()],
    }


# ─── KB notes ─────────────────────────────────────────────────────────────────

_TAG = re.compile(r"\[[^\]]*\]")
_DISPUTED = re.compile(r"\[(?:unverified|source ambiguity)", re.IGNORECASE)
_INTERNAL = re.compile(
    r"\bstage \d|gustav|cross.?check|\bsourc|flagged|hypothes|screenshot|blended"
    r"|\bprior\b|\bpreviously\b|unchanged|same conditions as|\bmatches\b|\.md\b"
    r"|\brecords?\b|\bthread\b|\bKB\b|\brec[A-Za-z0-9]{14}\b|supersed|confirmed"
    r"|\bverified\b|not modelled|estimator|\bper above\b|rate table|undisclosed"
    r"|devaluation|corroborat|\bdocx\b|dated conflict|transcription|\brecorded\b"
    r"|context block|\bcut (?:to|at)\b|\bcarved\b|\blower row\b|\bduplicate\b|same as\b"
    r"|^same\b|out of scope|left blank|^tier:|^see tier|exclusion list",
    re.IGNORECASE,
)


def public_note(note: str | None) -> str:
    """
    The KB notes double as the sourcing audit trail. Keep the sentences a
    member can use, drop the ones written for us. A disputed fact is still
    disclosed, in plain words, rather than silently cleaned away.
    """
    text = note or ""
    disputed = bool(_DISPUTED.search(text))
    text = _TAG.sub(" ", text)
    kept = []
    for sentence in re.split(r"(?<=[.;])\s+|\n+", text):
        sentence = sentence.strip(" ,;")
        if len(sentence) > 2 and not _INTERNAL.search(sentence):
            kept.append(sentence if sentence.endswith(".") else sentence + ".")
    if disputed:
        kept.append("Published details differ on this one, so check with the programme.")
    return " ".join(kept)


# ─── Answers ────────────────────────────────────────────────────────────────

_RAND = re.compile(r"\bR\s?(\d[\d,\u00a0 ]*(?:\.\d+)?)")
_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
_PERCENT = re.compile(r"(\d+(?:\.\d+)?)\s?%")


def _amounts(pattern, text: str) -> set[float]:
    found = set()
    for match in pattern.findall(text):
        digits = re.sub(r"[,\u00a0 ]", "", match).rstrip(".")
        if digits:
            found.add(round(float(digits), 2))
    return found


_THINKING = re.compile(
    r"\bmode [123]\b|\bthe user(?:'s|’s)?\b|\bthis is a \w+ query\b|\bi (?:should|need to|will) (?:note|check|treat|answer)\b",
    re.IGNORECASE,
)

NOTHING_LEFT = (
    "LoyaltyIQ can't give a reliable answer to that from its current data. "
    "Check the programme's website for the exact rate."
)


def safe_reply(reply: str, said: str, kb_text: str) -> tuple[str, list[str]]:
    """
    Checks an Ask or Should I Join answer sentence by sentence. Returns the
    reply with failing sentences removed, and what was removed.

    A sentence is removed if it shows the model's own working, or holds a
    figure that can't be traced. A percentage must be in the KB text or the
    user's words. A rand amount must be too, or must equal an amount the user
    gave times a KB percentage, which is recalculated here.
    """
    # People write "600 rand" and "R600", so any number they typed counts.
    said_rands = _amounts(_RAND, said) | _amounts(_NUMBER, said)
    kb_percents = _amounts(_PERCENT, kb_text)
    products = {round(a * p / 100, 2) for a in said_rands for p in kb_percents}
    rands = said_rands | _amounts(_RAND, kb_text) | products | {float(round(r)) for r in products}
    percents = kb_percents | _amounts(_PERCENT, said)

    removed = []

    def keep(sentence: str) -> bool:
        ok = (
            not _THINKING.search(sentence)
            and _amounts(_RAND, sentence) <= rands
            and _amounts(_PERCENT, sentence) <= percents
        )
        if not ok:
            removed.append(sentence.strip())
        return ok

    lines = []
    for line in reply.split("\n"):
        kept = "".join(part for part in re.split(r"(?<=[.!?])(?=\s+[A-Z*\"'])", line) if keep(part))
        if kept.strip() or not line.strip():
            lines.append(kept)
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    return (text if re.search(r"\w", text) else NOTHING_LEFT), removed


# "Better Rewards" alone doesn't say whose programme it is.
DISPLAY_NAMES = {"Better Rewards": "Dis-Chem Better Rewards"}
CATEGORY_LABELS = {"health_beauty": "Health and beauty", "travel": "SAA-operated flights"}


def plain_summary(routing: dict) -> str:
    """The Spend Check answer in words, built from the engine output alone."""
    name = lambda programme: DISPLAY_NAMES.get(programme, programme)
    lines = []
    for category, entry in routing.get("categories", {}).items():
        label = CATEGORY_LABELS.get(category, category.replace("_", " ").capitalize())
        if entry.get("best_programme"):
            amount = entry.get("estimated_monthly_return")
            value = f", about R{amount:,.2f} a month" if amount is not None else ""
            lines.append(f"- **{label}:** use **{name(entry['best_programme'])}**{value}.")
        else:
            lines.append(f"- **{label}:** {entry.get('notes') or 'no rate LIQ can price.'}")
            continue  # an empty row's note already names the free option
        option = entry.get("alternative")
        if option and option.get("estimated_monthly_return") is not None:
            lines.append(
                f"  Free to join: **{name(option['programme'])}**, up to "
                f"R{option['estimated_monthly_return']:,.2f} a month."
            )
    lines.append("")
    lines.append("These are estimates. Check the programme's website for your exact rate.")
    return "\n".join(lines)


# ─── Limits ───────────────────────────────────────────────────────────────────

class DailyLimiter:
    """
    In-memory counters that reset at midnight SAST. Correct only while the
    app runs as ONE process, which is how app.py starts it.
    """

    def __init__(self, now=None):
        self._now = now or (lambda: datetime.now(SAST))
        self._lock = threading.Lock()
        self._day = None
        self._counts: dict[str, int] = {}

    def _roll(self):
        today = self._now().date()
        if today != self._day:
            self._day, self._counts = today, {}

    def take(self, limits: dict[str, int]) -> bool:
        """Count one query against every key, or against none if any is full."""
        with self._lock:
            self._roll()
            if any(self._counts.get(k, 0) >= limit for k, limit in limits.items()):
                return False
            for k in limits:
                self._counts[k] = self._counts.get(k, 0) + 1
            return True

    def remaining(self, limits: dict[str, int]) -> int:
        with self._lock:
            self._roll()
            return max(0, min(limit - self._counts.get(k, 0) for k, limit in limits.items()))
