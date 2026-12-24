"""Who may call each route, and whether the routes the web UI calls exist."""

import re
from pathlib import Path

from conftest import add_user
from fastapi.testclient import TestClient

WEB = Path(__file__).resolve().parents[2] / "web"

PUBLIC = {"getAuthStatus", "setupAdmin", "login"}

# Every other route is admin-only. A new route is admin-only until it is listed here on
# purpose, so a forgotten guard fails this test instead of shipping.
USER_OPERATIONS = {
    "logout",
    "changePassword",
    "getAppearance",
    "setAppearance",
    "getSystemSettings",
    "getAiSettings",
    "getCapabilities",
    "getVersion",
    "getUpdateStatus",
    "getSelfUpdateStatus",
    "listAiConversations",
    "createAiConversation",
    "getAiConversation",
    "updateAiConversation",
    "deleteAiConversation",
}

# Calls the AI settings page makes that the server doesn't answer yet. They go when the
# assistant is rebuilt as an optional feature; nothing may be added.
KNOWN_MISSING = {
    ("PUT", "/api/ai/providers/{provider_id}"),
    ("POST", "/api/ai/providers/{provider_id}/test"),
}


def test_routes_are_admin_only_unless_listed(admin: TestClient) -> None:
    user = add_user(admin)
    anon = TestClient(admin.app)
    seen = set()
    for path, item in admin.app.openapi()["paths"].items():
        for method, spec in item.items():
            op, url = spec["operationId"], re.sub(r"\{[^}]+\}", "1", path)
            seen.add(op)
            if op in PUBLIC:
                continue
            assert anon.request(method, url).status_code == 401, f"{op} must need a session"
            if op not in USER_OPERATIONS:
                assert user.request(method, url).status_code == 403, f"{op} must be admin-only"
    assert seen >= PUBLIC | USER_OPERATIONS


def test_the_server_answers_what_the_ui_calls(admin: TestClient) -> None:
    served = {
        (method.upper(), path)
        for path, item in admin.app.openapi()["paths"].items()
        for method in item
    }
    call = re.compile(r"\.(GET|POST|PUT|PATCH|DELETE)(?:<[^()]*>)?\(\s*[\"`](/api/[^\"`]+)[\"`]")
    called = {
        match.groups()
        for folder in ("app", "components", "lib")
        for file in (WEB / folder).rglob("*.ts*")
        for match in call.finditer(file.read_text(encoding="utf-8"))
    }
    assert len(called) > 20, "the pattern no longer finds the UI's calls"
    assert called - served == KNOWN_MISSING
