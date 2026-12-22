"""Spend Check rules. Each one failed, or had no answer, before 22 Dec 2026."""
import itertools

import app as liq

SPEND = {"groceries": 4500, "clothing": 1000, "health_beauty": 800, "travel": 5000, "dining": 1000}
FREE = {"Clicks ClubCard", "Better Rewards", "Xtra Savings", "Shell V+"}


def run(kb, held, spend=SPEND):
    return liq.resolve_spend_routing({"categories": spend, "programmes_held": held}, kb)


def shown(result):
    """Every programme name a result puts forward."""
    names = set()
    for entry in result["categories"].values():
        names |= {entry["best_programme"], (entry.get("alternative") or {}).get("programme")}
    return names - {None}


def test_financial_products_are_never_offered_to_someone_who_does_not_hold_them(kb):
    names = [p["Programme name"] for p in kb["programmes"]]
    for size in range(4):
        for held in itertools.combinations(names, size):
            assert shown(run(kb, list(held))) <= set(held) | FREE


def test_no_total_is_returned(kb):
    result = run(kb, ["Clicks ClubCard"])
    assert result["total_monthly_uplift"] is None and result["friction_penalty_applied"] == 0


def test_result_depends_on_the_cards_held(kb):
    assert run(kb, []) != run(kb, ["Clicks ClubCard"])


def test_holding_another_card_never_lowers_a_return(kb):
    base = ["Clicks ClubCard"]
    more = base + [{"name": "ABSA Rewards", "tier": "Tier 5"}, "Capitec Live Better"]
    before, after = run(kb, base)["categories"], run(kb, more)["categories"]
    for category in SPEND:
        assert (after[category].get("estimated_monthly_return") or 0) >= (
            before[category].get("estimated_monthly_return") or 0)


def test_no_return_exceeds_a_fifth_of_spend(kb):
    held = [{"name": n, "tier": "Tier 5"} for n in ("ABSA Rewards", "UCount Rewards")] + ["Discovery Vitality"]
    for entry in run(kb, held)["categories"].values():
        assert (entry.get("estimated_monthly_return") or 0) <= entry["monthly_spend"] * 0.2


def test_bank_rate_that_varies_by_card_uses_the_lowest(kb):
    entry = run(kb, [{"name": "ABSA Rewards", "tier": "Tier 5"}])["categories"]["groceries"]
    assert entry["return_rate"] == 4.5 and entry["estimated_monthly_return"] == 202.5
    assert "Lowest published rate" in entry["notes"]


def test_missing_tier_is_asked_for_not_guessed(kb):
    result = run(kb, ["ABSA Rewards"])
    assert result["categories"]["groceries"]["best_programme"] is None
    assert "add your tier" in result["uncategorised_kb_matches"]["groceries"][0]


def test_up_to_redemption_is_listed_but_never_priced(kb):
    result = run(kb, [{"name": "ABSA Rewards", "tier": "Tier 1"}, "Discovery Vitality"])
    assert result["categories"]["travel"]["best_programme"] is None
    assert "up to 100%" in result["uncategorised_kb_matches"]["travel"][0]


def test_clicks_earns_two_percent_in_health_and_beauty_only(kb):
    spend = {"health_beauty": 800, "pharmacy": 600}
    result = run(kb, ["Clicks ClubCard"], spend)["categories"]
    assert result["health_beauty"]["best_programme"] == "Clicks ClubCard"
    assert result["health_beauty"]["estimated_monthly_return"] == 16
    assert result["pharmacy"]["best_programme"] is None


def test_better_free_programme_is_an_option_beside_the_held_one(kb):
    entry = run(kb, ["Clicks ClubCard"])["categories"]["health_beauty"]
    assert entry["alternative"]["programme"] == "Better Rewards"
    assert entry["alternative"]["estimated_monthly_return"] == 80
    assert "alternative" not in run(kb, ["Better Rewards"])["categories"]["health_beauty"]


def test_unheld_free_programme_is_priced_at_its_entry_tier(kb):
    entry = run(kb, [], {"fuel": 1000})["categories"]["fuel"]
    assert entry["alternative"]["return_rate"] == 0.15


def test_ucount_choices_are_flagged_as_one_or_the_other(kb):
    result = run(kb, [{"name": "UCount Rewards", "tier": "Tier 5"}])["categories"]
    for category in ("groceries", "clothing"):
        assert "only one of these" in result[category]["notes"]


def test_internal_notes_do_not_reach_the_user(kb):
    notes = run(kb, ["Better Rewards"])["categories"]["health_beauty"]["notes"]
    assert "10% off qualifying products." in notes and "Stage 3" not in notes


def test_unpriced_card_still_gets_useful_advice(kb):
    entry = run(kb, ["Xtra Savings"])["categories"]["groceries"]
    assert entry["best_programme"] is None and "Swipe Xtra Savings" in entry["notes"]
    assert "Xtra Savings" not in run(kb, [])["categories"]["groceries"]["notes"]


def test_monthly_cap_held_only_in_kb_prose_is_applied(kb):
    entry = run(kb, ["Better Rewards"], {"health_beauty": 50000})["categories"]["health_beauty"]
    assert entry["estimated_monthly_return"] == 850 and "Capped at R850" in entry["notes"]
