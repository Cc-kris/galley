import importlib.metadata
import json
import subprocess
import sys
from pathlib import Path

import pytest

from runner import im_dependencies


def test_missing_and_wrong_version_are_distinct() -> None:
    spec = im_dependencies.DEPENDENCIES["qq"][0]

    def missing(_: str) -> str:
        raise importlib.metadata.PackageNotFoundError

    assert im_dependencies.probe_dependency(spec, missing)["reason"] == "missing"
    wrong = im_dependencies.probe_dependency(spec, lambda _: "0.0.0")
    assert wrong["ok"] is False
    assert wrong["reason"] == "version_mismatch"
    assert wrong["actual"] == "0.0.0"


def test_probe_does_not_import_or_install() -> None:
    before = set(sys.modules)
    im_dependencies.probe_platform("dingtalk")
    assert "dingtalk_stream" not in set(sys.modules) - before
    assert "subprocess" not in Path(im_dependencies.__file__).read_text()


@pytest.mark.parametrize("platform", ["qq", "dingtalk", "wecom", "mesh"])
def test_cli_is_json_and_offline(platform: str) -> None:
    result = subprocess.run(
        [sys.executable, "-m", "runner.im_dependencies", platform],
        cwd=Path(__file__).parents[2], text=True, capture_output=True, check=False,
    )
    payload = json.loads(result.stdout)
    assert payload["platform"] == platform
    assert payload["dependencies"]
    assert result.returncode == (0 if all(x["ok"] for x in payload["dependencies"]) else 1)
