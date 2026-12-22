"""
A small made-up KB in the same shape as the Airtable REST response. The repo is
public, so the real KB is never committed. Rates are chosen to trip the faults
found on 22 December 2026, not to be current.
"""
import os
import sys
from pathlib import Path

import pytest

os.environ.setdefault("ANTHROPIC_API_KEY", "test")
os.environ.setdefault("AIRTABLE_API_KEY", "test")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as liq  # noqa: E402
from liq_guards import DailyLimiter  # noqa: E402

BANK = "Banking / financial services"


def _programme(pid, name, sector="Retail", **extra):
    return {"_id": pid, "Programme name": name, "Sector": sector,
            "LLM context block": f"KB block for {name}", **extra}


def _tier(tid, name, rank, pid):
    return {"_id": tid, "Tier name": name, "Tier rank": rank, "Programme": [pid]}


def _rate(rule, pid, category, value, unit="% cashback", tier=None, **extra):
    return {"_id": f"r-{rule}", "Rule name": rule, "Programme": [pid], "Spend category": category,
            "Earn rate value": value, "Earn rate unit": unit, "Tier": [tier] if tier else [], **extra}


CYOR_CAP = {"Cap type": "Hard stop, lower of amount or percentage", "Cap value": 2500,
            "Cap percent value": 20, "Cap basis": "Category spend"}


@pytest.fixture
def kb():
    return {
        "programmes": [
            _programme("clicks", "Clicks ClubCard", **{"Friction score": 0}),
            _programme("dis", "Better Rewards", **{"Friction score": 1}),
            _programme("xtra", "Xtra Savings", **{"Friction score": 1}),
            _programme("shell", "Shell V+", "Fuel / forecourt retail"),
            _programme("ucount", "UCount Rewards", BANK, **{"Friction score": 4, "Requires financial product": True}),
            _programme("absa", "ABSA Rewards", BANK, **{"Friction score": 3, "Requires financial product": True}),
            # Flag deliberately blank, as it is in Airtable.
            _programme("capitec", "Capitec Live Better", BANK, **{"Friction score": 0}),
            _programme("vitality", "Discovery Vitality", "Health / insurance", **{"Requires financial product": True}),
        ],
        "tiers": [
            _tier("u1", "Tier 1", 1, "ucount"), _tier("u5", "Tier 5", 5, "ucount"),
            _tier("a1", "Tier 1", 1, "absa"), _tier("a5", "Tier 5", 5, "absa"),
            _tier("s1", "V+ Regular", 1, "shell"), _tier("s6", "V+ Ultra", 4, "shell"),
        ],
        "earn_rates": [
            _rate("Clicks standard", "clicks", liq.CLICKS_CATEGORY, 1, "points per R5"),
            _rate("Clicks pharmacy", "clicks", "Pharmacy (RSA/eSwatini)", 1, "points per R5"),
            _rate("Dis-Chem base", "dis", "Health & Beauty", 10,
                  **{"Conditions / notes": "10% off qualifying products. Source: Stage 3 sign-off."}),
            _rate("Shell regular", "shell", "Fuel", 0.15, "R/litre", "s1"),
            _rate("Shell ultra", "shell", "Fuel", 0.5, "R/litre", "s6"),
            _rate("Tier 1 CYOR Grocery (Debit)", "ucount", "Grocery", 0.5, tier="u1", **CYOR_CAP),
            _rate("Tier 5 CYOR Grocery (Debit)", "ucount", "Grocery", 5, tier="u5", **CYOR_CAP),
            _rate("Tier 5 CYOR Grocery (Virtual)", "ucount", "Grocery", 40, tier="u5", **CYOR_CAP),
            _rate("Tier 5 CYOR Fashion (Debit)", "ucount", "Clothing", 5, tier="u5", **CYOR_CAP),
            _rate("Tier 1 Grocer (Debit)", "absa", "Grocery", 0.15, tier="a1"),
            _rate("Tier 5 Grocer (Debit)", "absa", "Grocery", 4.5, tier="a5"),
            _rate("Tier 5 Grocer (Credit)", "absa", "Grocery", 30, tier="a5"),
            _rate("Capitec card", "capitec", "Bank / non-partner", 1),
        ],
        "redemptions": [
            {"_id": "f", "Programme": ["absa"], "Category": "Travel", "Return value %": 100},
            {"_id": "h", "Programme": ["vitality"], "Category": "Groceries", "Return value %": 25},
        ],
        "partners": [],
    }


class FakeAnthropic:
    """Records calls and returns a set reply."""

    def __init__(self):
        self.reply, self.calls, self.messages = "Use your cards.", [], self

    def create(self, **kwargs):
        self.calls.append(kwargs)
        block = type("Block", (), {"text": self.reply})
        return type("Response", (), {"content": [block]})


@pytest.fixture
def model(monkeypatch):
    fake = FakeAnthropic()
    monkeypatch.setattr(liq, "anthropic_client", fake)
    return fake


@pytest.fixture
def client(monkeypatch, kb, model):
    monkeypatch.setattr(liq, "get_kb", lambda: kb)
    monkeypatch.setattr(liq, "limiter", DailyLimiter())
    liq.sessions.clear()
    return liq.app.test_client()
