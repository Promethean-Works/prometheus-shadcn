import json
import os
from pathlib import Path

import pytest

from prometheus import cli
from prometheus.config import Settings


def test_serve_options_reach_the_app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []
    monkeypatch.setattr(os, "environ", os.environ.copy())
    monkeypatch.setattr(cli.uvicorn, "run", lambda app, **kwargs: calls.append((app, kwargs)))
    cli.main(["serve", "--host", "127.0.0.2", "--port", "9001", "--data-dir", str(tmp_path)])
    app, kwargs = calls[0]
    assert app == "prometheus.main:create_app"
    assert (kwargs["host"], kwargs["port"]) == ("127.0.0.2", 9001)
    assert Settings().data_dir == tmp_path


def test_openapi_writes_the_schema_without_touching_data(
    tmp_path: Path, default_data_dir: Path
) -> None:
    out = tmp_path / "openapi.json"
    cli.main(["openapi", "--output", str(out)])
    assert "/api/users" in json.loads(out.read_text())["paths"]
    assert not default_data_dir.exists()
