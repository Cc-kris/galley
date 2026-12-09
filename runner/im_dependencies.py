"""Read-only runtime dependency checks for optional IM and mesh features.

No SDK is imported here: importlib.metadata is sufficient to diagnose missing
or incompatible distributions without executing vendor code or touching the
network. Installation always remains an explicit user/release action.
"""

from __future__ import annotations

import argparse
import importlib.metadata
import json
import sys
from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class DependencySpec:
    distribution: str
    version: str
    module: str
    install_url: str


DEPENDENCIES: dict[str, tuple[DependencySpec, ...]] = {
    "qq": (
        DependencySpec("qq-botpy", "1.2.1", "botpy", "https://pypi.org/project/qq-botpy/1.2.1/"),
    ),
    "dingtalk": (
        DependencySpec(
            "dingtalk-stream", "0.24.3", "dingtalk_stream",
            "https://pypi.org/project/dingtalk-stream/0.24.3/",
        ),
    ),
    "wecom": (
        DependencySpec(
            "wecom-aibot-sdk", "1.0.8", "wecom_aibot_sdk",
            "https://pypi.org/project/wecom-aibot-sdk/1.0.8/",
        ),
    ),
    "mesh": (
        DependencySpec("cryptography", "51.0.0", "cryptography", "https://pypi.org/project/cryptography/51.0.0/"),
    ),
}


def probe_dependency(
    spec: DependencySpec,
    version_of: Callable[[str], str] = importlib.metadata.version,
) -> dict[str, str | bool | None]:
    """Return one stable, JSON-serializable result for a single SDK."""
    try:
        actual = version_of(spec.distribution)
    except importlib.metadata.PackageNotFoundError:
        return {
            "distribution": spec.distribution,
            "expected": spec.version,
            "actual": None,
            "ok": False,
            "reason": "missing",
            "installUrl": spec.install_url,
        }
    ok = actual == spec.version
    return {
        "distribution": spec.distribution,
        "expected": spec.version,
        "actual": actual,
        "ok": ok,
        "reason": None if ok else "version_mismatch",
        "installUrl": spec.install_url,
    }


def probe_platform(platform: str) -> list[dict[str, str | bool | None]]:
    if platform not in DEPENDENCIES:
        raise ValueError(f"unsupported dependency platform: {platform}")
    return [probe_dependency(spec) for spec in DEPENDENCIES[platform]]


def dependency_error(platform: str) -> str | None:
    """Machine-readable supervisor error; no package manager is ever called."""
    problems = [item for item in probe_platform(platform) if not item["ok"]]
    if not problems:
        return None
    detail = "; ".join(
        f"{item['distribution']}=={item['expected']} "
        f"({'missing' if item['actual'] is None else 'found ' + str(item['actual'])})"
        for item in problems
    )
    return f"IM_SDK_MISSING: {detail}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Probe Galley optional runtime dependencies")
    parser.add_argument("platform", choices=sorted(DEPENDENCIES))
    args = parser.parse_args(argv)
    results = probe_platform(args.platform)
    print(json.dumps({"platform": args.platform, "dependencies": results}, ensure_ascii=False))
    return 0 if all(item["ok"] for item in results) else 1


if __name__ == "__main__":
    sys.exit(main())
