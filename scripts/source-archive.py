#!/usr/bin/env python3
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT
"""Build a deterministic source archive of a version already merged into main."""

import argparse
import gzip
import hashlib
import json
import re
import shutil
import subprocess
import tomllib
from pathlib import Path


def git(*args):
    return subprocess.check_output(["git", *args])


def build(revision, version, output):
    number = r"(?:0|[1-9][0-9]*)"
    if not re.fullmatch(rf"{number}\.{number}\.{number}", version) or not re.fullmatch("[0-9a-f]{40}", revision):
        raise ValueError("Supply the complete Git commit and the three-part stable version.")
    if git("rev-parse", f"{revision}^{{commit}}").decode().strip() != revision:
        raise ValueError("The source must be a commit.")
    subprocess.run(["git", "merge-base", "--is-ancestor", revision, "origin/main"], check=True)
    cargo = tomllib.loads(git("show", revision + ":Cargo.toml").decode())
    web = json.loads(git("show", revision + ":package.json"))
    if (cargo["workspace"]["package"]["version"], web["version"]) != (version, version):
        raise ValueError("The selected source does not declare this version in both manifests.")
    basename = "vapor-ui-v" + version
    tar = output / (basename + ".tar")
    archive = output / (basename + ".tar.gz")
    subprocess.run(["git", "archive", "--format=tar", "--prefix=" + basename + "/",
                    "--output", str(tar), revision], check=True)
    with tar.open("rb") as raw, archive.open("wb") as out:
        with gzip.GzipFile(filename="", mode="wb", fileobj=out, compresslevel=9, mtime=0) as compressed:
            shutil.copyfileobj(raw, compressed)
    tar.unlink()
    with archive.open("rb") as out:
        digest = hashlib.file_digest(out, "sha256").hexdigest()
    (output / "SHA256SUMS").write_text(f"{digest}  {archive.name}\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision")
    parser.add_argument("version")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.revision, args.version, args.output.resolve())
