from datetime import datetime, timedelta

import pytest

import app as liq

SPEC = {"categories": {"health_beauty": 800, "groceries": 4500}, "programmes_held": ["Clicks ClubCard"]}


def analyse(client, spec=SPEC, **headers):
    return client.post("/analyse", json={"message": "", "user_spec": spec}, headers=headers)


def test_analyse_shape_the_live_page_depends_on(client, model):
    body = analyse(client).get_json()
    assert body["routing"]["total_monthly_uplift"] is None
    assert body["response"] == model.reply
    assert model.calls[0]["temperature"] == liq.TEMPERATURE


def test_analyse_replaces_a_narration_with_an_invented_figure(client, model):
    model.reply = "Your total uplift is R1,240 a month."
    text = analyse(client).get_json()["response"]
    assert "1,240" not in text and "R16.00" in text


def test_spend_check_prompt_leaves_out_banks_not_held(client, model):
    analyse(client)
    prompt = model.calls[0]["system"]
    assert "KB block for Clicks ClubCard" in prompt and "KB block for Better Rewards" in prompt
    assert "KB block for UCount" not in prompt and "KB block for Capitec" not in prompt


@pytest.mark.parametrize("spec", [None, {}, {"categories": {"groceries": -5}}, {"categories": {"nope": 5}}])
def test_bad_analyse_requests_get_400_and_cost_nothing(client, model, spec):
    assert analyse(client, spec).status_code == 400 and not model.calls


def test_new_session_ids_do_not_reset_the_ip_limit(client, model, monkeypatch):
    monkeypatch.setattr(liq, "RATE_LIMIT_IP", 2)
    codes = [client.post("/chat", json={"message": "hi", "session_id": f"s{i}"},
                         headers={"X-Real-IP": "1.2.3.4", "X-Forwarded-For": f"9.9.9.{i}"}).status_code for i in range(3)]
    assert codes == [200, 200, 429] and len(model.calls) == 2
    assert analyse(client, **{"X-Real-IP": "1.2.3.4"}).status_code == 429
    assert analyse(client, **{"X-Real-IP": "5.6.7.8"}).status_code == 200


def test_service_limit_stops_everyone(client, model, monkeypatch):
    monkeypatch.setattr(liq, "RATE_LIMIT_SERVICE", 1)
    assert [analyse(client, **{"X-Real-IP": ip}).status_code for ip in ("1.1.1.1", "2.2.2.2")] == [200, 429]


def test_should_i_join_a_bank_programme_is_answered_without_the_model(client, model):
    body = client.post("/chat", json={"message": "Is UCount Rewards worth it?"}).get_json()
    assert "doesn't advise" in body["response"] and not model.calls


def test_should_i_join_works_for_free_programmes_and_held_banks(client, model):
    client.post("/chat", json={"message": "Is Better Rewards worth it?"})
    client.post("/chat", json={"message": "Is UCount Rewards worth it?",
                               "user_spec": {"programmes_held": ["UCount Rewards"]}})
    assert len(model.calls) == 2


def test_session_check_is_free_and_creates_nothing(client):
    assert client.get("/session?session_id=abc").get_json() == {"remaining": liq.RATE_LIMIT}
    assert not liq.sessions


@pytest.fixture
def cache(monkeypatch):
    monkeypatch.setattr(liq, "kb_cache", {"programmes": ["old"]})
    monkeypatch.setattr(liq, "kb_last_fetched", datetime.utcnow() - timedelta(days=1, minutes=10))


def test_cache_older_than_a_day_refreshes(cache, monkeypatch):
    monkeypatch.setattr(liq, "load_kb", lambda: {"programmes": ["new"]})
    assert liq.get_kb() == {"programmes": ["new"]}


def test_airtable_outage_serves_the_last_good_copy(cache, monkeypatch):
    calls = []

    def down():
        calls.append(1)
        raise OSError("down")

    monkeypatch.setattr(liq, "load_kb", down)
    assert liq.get_kb() == liq.get_kb() == {"programmes": ["old"]}
    assert len(calls) == 1  # waits before retrying
