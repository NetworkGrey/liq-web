import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_wordpress  # noqa: E402


def test_wordpress_files_are_up_to_date():
    for name, html in build_wordpress.build().items():
        assert (ROOT / "wordpress" / name).read_text(encoding="utf-8") == html, "run tools/build_wordpress.py"


def test_tool_script_is_served_as_javascript(client):
    response = client.get("/static/js/liq-ask.js")
    assert response.status_code == 200 and "javascript" in response.content_type


def test_every_id_the_script_reads_on_load_is_in_the_page():
    html = (ROOT / "wordpress" / "liq-ask.html").read_text(encoding="utf-8")
    for element in ("tab-ask", "tab-review", "panel-review", "ask-btn", "analyse-btn", "shared-programme-grid",
                    "tier-panel-section", "join-body", "join-title", "output-area"):
        assert re.search(rf'id="{element}"', html), element
