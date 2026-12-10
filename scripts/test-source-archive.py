#!/usr/bin/env python3
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT

import hashlib
import os
import runpy
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path


build = runpy.run_path(str(Path(__file__).with_name("source-archive.py")))["build"]


class SourceArchive(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        cwd = Path.cwd()
        self.addCleanup(os.chdir, cwd)
        os.chdir(self.tmp.name)
        self.git("init", "-qb", "main")
        self.git("config", "user.email", "fixture@example.invalid")
        self.git("config", "user.name", "Fixture")
        Path("Cargo.toml").write_text('[workspace.package]\nversion = "0.1.0"\n')
        Path("package.json").write_text('{"version":"0.1.0"}')
        self.git("add", ".")
        self.git("commit", "-qm", "fixture")
        self.head = self.git("rev-parse", "HEAD").decode().strip()
        self.git("update-ref", "refs/remotes/origin/main", self.head)
        self.out = Path(self.tmp.name) / "out"
        self.out.mkdir()

    def git(self, *args):
        return subprocess.check_output(["git", *args])

    def test_reproducible_complete_source_and_confirmed_hash(self):
        Path("private-untracked-file").write_text("test")
        build(self.head, "0.1.0", self.out)
        archive = self.out / "vapor-ui-v0.1.0.tar.gz"
        first = archive.read_bytes()
        with tarfile.open(archive) as tar:
            self.assertEqual(tar.pax_headers["comment"], self.head)
            self.assertEqual({m.name for m in tar if m.isfile()},
                             {"vapor-ui-v0.1.0/Cargo.toml", "vapor-ui-v0.1.0/package.json"})
        self.assertEqual((self.out / "SHA256SUMS").read_text(),
                         f"{hashlib.sha256(first).hexdigest()}  {archive.name}\n")
        build(self.head, "0.1.0", self.out)
        self.assertEqual(first, archive.read_bytes())

    def test_rejects_unmerged_source_wrong_versions_and_malformed_refs(self):
        self.git("commit", "--allow-empty", "-qm", "not governed")
        newer = self.git("rev-parse", "HEAD").decode().strip()
        with self.assertRaises(subprocess.CalledProcessError):
            build(newer, "0.1.0", self.out)
        for rev, version in [(self.head, "0.1.1"), (self.head, "../0.1.0"), ("main", "0.1.0")]:
            with self.assertRaises(ValueError):
                build(rev, version, self.out)


if __name__ == "__main__":
    unittest.main()
