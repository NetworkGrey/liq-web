"""
Builds the two paste-ready WordPress pages from the repo pages.

    python tools/build_wordpress.py            write wordpress/*.html
    python tools/build_wordpress.py --check    fail if they are out of date

Neither output holds a script of its own. WordPress rewrites scripts kept in
page content, so the tool page loads its script from Railway and the homepage
uses none: its fade-in and live programme count are dropped, which also means it
still reads if Railway is down.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAILWAY = "https://web-production-0a66a.up.railway.app"
TOOL_PAGE = "https://liq.networkgrey.co.za/liq-ask/"


def _body(filename: str) -> str:
    page = (ROOT / filename).read_text(encoding="utf-8")
    return re.search(r"<body[^>]*>(.*)</body>", page, re.S).group(1)


def _tidy(html: str) -> str:
    """No indents, blank lines or comments: blank lines are what WordPress turns into <p>."""
    html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    return "\n".join(line.strip() for line in html.splitlines() if line.strip()) + "\n"


def build() -> dict[str, str]:
    home = re.sub(r"<script\b.*?</script>", "", _body("liq-onboarding.html"), flags=re.S)
    home = re.sub(r'href="/(#[\w-]+)?"', lambda m: f'href="{TOOL_PAGE}{m.group(1) or ""}"', home)
    home = re.sub(r'(class="[^"]*?)\s*\breveal\b', r"\1", home)
    tool = _body("liq.html").replace('src="/static/', f'src="{RAILWAY}/static/')
    pages = {"home.html": _tidy(home), "liq-ask.html": _tidy(tool)}
    for name, html in pages.items():
        for problem, pattern in {
            "inline script": r"<script(?![^>]*\bsrc=)",
            "bare ampersand": r"&(?!#?\w+;)",
            "link that only works on Railway": r'(?:href|src)="/',
        }.items():
            if re.search(pattern, html):
                raise SystemExit(f"{name}: {problem}")
    return pages


if __name__ == "__main__":
    out = ROOT / "wordpress"
    out.mkdir(exist_ok=True)
    stale = []
    for name, html in build().items():
        target = out / name
        if "--check" in sys.argv:
            if not target.exists() or target.read_text(encoding="utf-8") != html:
                stale.append(name)
        else:
            target.write_text(html, encoding="utf-8")
    if stale:
        raise SystemExit(f"Out of date, run python tools/build_wordpress.py: {', '.join(stale)}")
