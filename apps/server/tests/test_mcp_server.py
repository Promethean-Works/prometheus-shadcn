import json

from conftest import add_user, user_id
from fastapi.testclient import TestClient

HEADERS = {"Accept": "application/json, text/event-stream"}


def token(admin: TestClient, **options: object) -> str:
    res = admin.post("/api/mcp/tokens", json={"name": "cli", **options})
    assert res.status_code == 201, res.text
    return res.json()["token"]


def rpc(client: TestClient, secret: str, method: str, **params: object):
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    # A fresh client: no cookie, only the token.
    plain = TestClient(client.app)
    plain.portal = client.portal
    return plain.post(
        "/api/mcp", json=body, headers={**HEADERS, "Authorization": f"Bearer {secret}"}
    )


def names(client: TestClient, secret: str) -> set[str]:
    return {t["name"] for t in rpc(client, secret, "tools/list").json()["result"]["tools"]}


def call(client: TestClient, secret: str, name: str, **arguments: object) -> dict:
    res = rpc(client, secret, "tools/call", name=name, arguments=arguments)
    return res.json()["result"]


def test_a_read_token_only_reads(admin: TestClient) -> None:
    secret = token(admin)
    assert "list_users" in names(admin, secret)
    assert not {"set_update_notice", "run_program"} & names(admin, secret)
    result = call(admin, secret, "list_users")
    assert json.loads(result["content"][0]["text"]) == [{"username": "admin", "is_admin": True}]
    assert call(admin, secret, "set_update_notice", enabled=True)["isError"]
    assert not admin.get("/api/settings/update").json()["enabled"]


def test_a_change_token_changes_and_is_audited_but_never_runs_programs(
    admin: TestClient,
) -> None:
    secret = token(admin, allow_changes=True)
    assert "set_update_notice" in names(admin, secret)
    assert "run_program" not in names(admin, secret)
    assert not call(admin, secret, "set_update_notice", enabled=True)["isError"]
    assert admin.get("/api/settings/update").json()["enabled"]
    assert "mcp.call" in [e["action"] for e in admin.get("/api/audit").json()]
    assert call(admin, secret, "set_update_notice", enabled="maybe")["isError"]


def test_tokens_stop_working(admin: TestClient) -> None:
    assert rpc(admin, "wrong", "tools/list").status_code == 401
    bob = add_user(admin, "bob", is_admin=True)
    secret = token(bob)
    assert rpc(admin, secret, "tools/list").status_code == 200
    admin.patch(f"/api/users/{user_id(admin, 'bob')}", json={"is_admin": False})
    assert rpc(admin, secret, "tools/list").status_code == 401

    mine = token(admin)
    [row] = admin.get("/api/mcp/tokens").json()
    assert "token" not in row and "token_hash" not in row
    assert admin.delete(f"/api/mcp/tokens/{row['id']}").status_code == 204
    assert rpc(admin, mine, "tools/list").status_code == 401
