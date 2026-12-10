#!/usr/bin/env python3
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT

"""Enforce the dependency boundary for the shared color and view contracts."""

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
metadata = json.loads(subprocess.check_output(
    ["cargo", "metadata", "--locked", "--no-deps", "--format-version", "1"], cwd=ROOT))
packages = {p["name"]: p for p in metadata["packages"]}
assert "vapor-ui-spec" in packages, "the shared token contract is missing"
for name, allowed in [("vapor-ui-spec", set()), ("vapor-ui-view", {"serde", "serde_json"})]:
    if name in packages:
        deps = {dep["name"] for dep in packages[name]["dependencies"]}
        assert deps <= allowed, f"{name} has forbidden dependencies: {sorted(deps - allowed)}"
swift = json.loads(subprocess.check_output(["swift", "package", "dump-package"], cwd=ROOT))
assert swift["dependencies"] == [], "Swift tokens have an external dependency"
assert all(target["type"] != "binary" for target in swift["targets"]), "unexpected binary target"
print("Rust contract and Swift package dependency boundaries passed.")
