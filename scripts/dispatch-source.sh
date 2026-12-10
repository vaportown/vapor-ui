#!/usr/bin/env bash
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT
set -euo pipefail

if test "$#" != 2; then
    echo 'Usage: bash scripts/dispatch-source.sh COMMIT VERSION' >&2
    exit 2
fi
repo=vaportown/vapor-ui
# GitHub exposes this setting to administrators. The publishing job itself
# needs only Actions read and contents write, and verifies the actual release.
test "$(gh api "repos/$repo/immutable-releases" --jq .enabled)" = true
gh workflow run source-release.yml --repo "$repo" --ref main -f "revision=$1" -f "version=$2"
