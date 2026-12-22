# LoyaltyIQ Web (liq-web)

LoyaltyIQ is a personalised SA loyalty programme optimiser built by Network Grey, powered by Anthropic Claude.

## Architecture

Forked from `NetworkGrey/aiga-web`. Retains the Flask + Railway architecture.

## Endpoints

| Route | Method | Description |
|---|---|---|
| /health | GET | Health check |
| /ping | GET | Ping |
| / | GET | LIQ UI |
| /analyse | POST | Single-shot spend routing — structured input, JSON verdict |
| /chat | POST | Conversational adviser — multi-turn, session-managed |

## Environment variables

| Variable | Required | Description |
|---|---|---|
| ANTHROPIC_API_KEY | Yes | Anthropic API key |
| AIRTABLE_API_KEY | Yes | Airtable personal access token |
| PORT | No | Port (default 5000, Railway sets automatically) |
| CLAUDE_MODEL | No | Model id (default `claude-sonnet-4-6`) |
| RATE_LIMIT | No | Queries per session per day (default 100, testing value) |
| RATE_LIMIT_IP | No | Queries per IP per day (default 200) |
| RATE_LIMIT_SERVICE | No | Queries per day across everyone (default 500) |

## KB

Live-fetched from Airtable base `appOHcS0fhY2jLyJJ` at server start. Cached for 60 minutes. No redeployment needed when KB data changes in Airtable.

## Tests

`pip install -r requirements.txt -r requirements-dev.txt`, then `python -m pytest`. They run on every pull request and need no API keys.

## Stack

| Component | Detail |
|---|---|
| Language | Python 3.12.8 |
| Framework | Flask + Flask-CORS |
| AI backend | Anthropic Claude Sonnet 4.6, override with `CLAUDE_MODEL` |
| KB | Airtable REST API |
| Hosting | Railway.app |
| Deployment | Auto-deploy from main branch |

Built by Network Grey | Powered by Anthropic Claude
