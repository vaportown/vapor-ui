#!/usr/bin/env python3
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT
"""Exercise the source publisher with a private Git remote and synthetic GitHub data."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent


def mock_github(args):
    room = Path(os.environ["VAPOR_RELEASE_FIXTURE"])
    assets = room / "assets"
    release = room / "release.json"
    info = json.loads(release.read_text()) if release.exists() else {}
    revision = os.environ["SOURCE_REVISION"]
    tag = "v" + os.environ["SOURCE_VERSION"]

    def option(flag):
        return args[args.index(flag) + 1]

    def save():
        release.write_text(json.dumps(info))

    if args[:2] == ["run", "list"]:
        print(revision, "completed success")
    elif args[0] == "api" and "--method" in args:
        subprocess.run(["git", "--git-dir", room / "origin.git", "update-ref", "refs/tags/" + tag,
                        revision, "0" * 40], check=True)
    elif args[0] == "api" and "--paginate" in args:
        print((room / "stable-tags").read_text(), end="")
    elif args[:2] == ["release", "view"]:
        if not info:
            sys.exit("release not found")
        fields = option("--json").split(",")
        if fields == ["assets"]:
            names = sorted(path.name for path in assets.iterdir())
            print(len(names) if option("--jq") == ".assets | length" else "\n".join(names))
        elif "--jq" in args:
            print(json.dumps(info[fields[0]]))
        else:
            print(json.dumps({field: info[field] for field in fields}))
    elif args[:2] == ["release", "create"]:
        if "--target" in args:
            sys.exit("The source already has its exact tag")
        info = {"tagName": tag, "targetCommitish": "main", "isDraft": True,
                "isPrerelease": False, "isImmutable": False}
        save()
    elif args[:2] == ["release", "upload"]:
        src = Path(args[3])
        dest = assets / src.name
        assert info["isDraft"] and not dest.exists()
        shutil.copyfile(src, dest)
    elif args[:2] == ["release", "download"]:
        name = option("--pattern")
        shutil.copyfile(assets / name, Path(option("--dir")) / name)
    elif args[:2] == ["release", "edit"]:
        info.update(isDraft=False, isImmutable=True)
        save()
    else:
        raise ValueError(f"Unexpected fixture call {args}")


class SourcePublisher(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.room = Path(temp.name)
        self.checkout = self.room / "checkout"
        self.checkout.mkdir()
        for name in ("bin", "assets", "runner"):
            (self.room / name).mkdir()
        (self.room / "stable-tags").write_text("")
        (self.room / "bin/gh").symlink_to(Path(__file__).resolve())
        self.git("init", "-qb", "main")
        self.git("config", "user.email", "fixture@example.invalid")
        self.git("config", "user.name", "Fixture")
        (self.checkout / "Cargo.toml").write_text('[workspace.package]\nversion="0.1.0"\n')
        (self.checkout / "package.json").write_text('{"version":"0.1.0"}')
        self.git("add", ".")
        self.git("commit", "-qm", "Fixture")
        self.revision = self.git("rev-parse", "HEAD").strip()
        self.git("init", "--bare", "-q", str(self.room / "origin.git"))
        self.git("remote", "add", "origin", str(self.room / "origin.git"))
        self.git("push", "-q", "origin", "main")
        (self.checkout / "scripts").mkdir()
        shutil.copyfile(SCRIPTS / "source-archive.py", self.checkout / "scripts/source-archive.py")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.checkout, text=True)

    def publish(self, success):
        env = dict(os.environ, PATH=str(self.room / "bin") + os.pathsep + os.environ["PATH"],
                   VAPOR_RELEASE_FIXTURE=str(self.room), RUNNER_TEMP=str(self.room / "runner"),
                   GITHUB_REPOSITORY="vaportown/vapor-ui", GITHUB_REF="refs/heads/main",
                   GITHUB_EVENT_NAME="workflow_dispatch", SOURCE_REVISION=self.revision, SOURCE_VERSION="0.1.0")
        result = subprocess.run(["bash", SCRIPTS / "publish-source.sh"], cwd=self.checkout, env=env,
                                capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, success, result.stderr)

    def test_publish_replay_and_mutated_asset_refusal(self):
        self.publish(True)
        state = json.loads((self.room / "release.json").read_text())
        self.assertEqual((state["isDraft"], state["isPrerelease"], state["isImmutable"]), (False, False, True))
        (self.room / "stable-tags").write_text("v0.2.0\n")
        self.publish(True)
        (self.room / "assets/SHA256SUMS").write_text("damaged fixture")
        self.publish(False)

    def test_resume_verified_partial_draft(self):
        self.publish(True)
        release = self.room / "release.json"
        state = json.loads(release.read_text())
        state.update(isDraft=True, isImmutable=False)
        release.write_text(json.dumps(state))
        (self.room / "assets/SHA256SUMS").unlink()
        self.publish(True)
        self.assertTrue(json.loads(release.read_text())["isImmutable"])

    def test_prerelease_draft_is_never_promoted(self):
        self.git("push", "-q", "origin", "HEAD:refs/tags/v0.1.0")
        info = dict(tagName="v0.1.0", targetCommitish=self.revision, isDraft=True,
                    isPrerelease=True, isImmutable=False)
        state = self.room / "release.json"
        state.write_text(json.dumps(info))
        self.publish(False)
        self.assertEqual(json.loads(state.read_text()), info)
        self.assertEqual(list((self.room / "assets").iterdir()), [])

    def test_new_release_cannot_go_behind_published_stable(self):
        (self.room / "stable-tags").write_text("v0.10.0\nv0.0.9\n")
        self.publish(False)
        self.assertEqual(self.git("ls-remote", "origin", "refs/tags/v0.1.0"), "")
        self.assertFalse((self.room / "release.json").exists())


if __name__ == "__main__":
    if "VAPOR_RELEASE_FIXTURE" in os.environ:
        mock_github(sys.argv[1:])
    else:
        unittest.main()
