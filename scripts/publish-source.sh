#!/usr/bin/env bash
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT
set -euo pipefail

: "${SOURCE_REVISION:?}" "${SOURCE_VERSION:?}" "${RUNNER_TEMP:?}"
test "${GITHUB_REPOSITORY:?}" = vaportown/vapor-ui
test "${GITHUB_REF:?}" = refs/heads/main
test "${GITHUB_EVENT_NAME:?}" = workflow_dispatch
export GH_REPO="$GITHUB_REPOSITORY"
assets=$(mktemp -d "$RUNNER_TEMP/vapor-ui-source.XXXXXXXX")
download=$(mktemp -d "$RUNNER_TEMP/vapor-ui-download.XXXXXXXX")
python3 scripts/source-archive.py "$SOURCE_REVISION" "$SOURCE_VERSION" "$assets"
tag="v$SOURCE_VERSION"
name="vapor-ui-$tag.tar.gz"

# The selected protected main commit must have finished this repository's CI.
run=$(gh run list --workflow ci.yml --branch main --event push --commit "$SOURCE_REVISION" --limit 1 \
    --json headSha,status,conclusion --jq '.[0] | [.headSha,.status,.conclusion] | join(" ")')
test "$run" = "$SOURCE_REVISION completed success"

# A released stable version is read-only. An interrupted stable draft may resume.
exists=false
draft=true
if gh release view "$tag" --json tagName,isDraft,isPrerelease > "$assets/release" 2>"$assets/release-error"; then
    jq -e --arg tag "$tag" '.tagName == $tag and .isPrerelease == false' "$assets/release" > /dev/null
    exists=true
    draft=$(jq -r .isDraft "$assets/release")
else
    grep -qi 'release not found' "$assets/release-error" || { cat "$assets/release-error" >&2; exit 1; }
fi
if test "$draft" = true; then
    gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" \
        --jq '.[] | select(.draft == false and .prerelease == false) | .tag_name' > "$assets/stable-tags"
    python3 - "$SOURCE_VERSION" "$assets/stable-tags" <<'PYTHON'
import re
import sys
from pathlib import Path

version = tuple(map(int, sys.argv[1].split(".")))
for tag in Path(sys.argv[2]).read_text().splitlines():
    match = re.fullmatch(r"v(\d+)\.(\d+)\.(\d+)", tag)
    if not match or tuple(map(int, match.groups())) >= version:
        sys.exit(f"Stable release order conflicts with {tag}")
PYTHON
fi

# A pre-existing tag names the source even when GitHub reports main as the
# release's targetCommitish. Keep tag creation separate from the draft.
if git ls-remote --exit-code origin "refs/tags/$tag" > "$assets/tag-ref"; then
    test "$(cut -f1 "$assets/tag-ref")" = "$SOURCE_REVISION"
else
    status=$?
    test "$status" = 2
    test "$exists" = false
    gh api --method POST "repos/$GITHUB_REPOSITORY/git/refs" -f ref="refs/tags/$tag" -f sha="$SOURCE_REVISION" > /dev/null
fi
test "$(git ls-remote origin "refs/tags/$tag" | cut -f1)" = "$SOURCE_REVISION"
if test "$exists" = false; then
    gh release create "$tag" --verify-tag --draft --title "Vapor UI $SOURCE_VERSION" \
        --notes "Source and generated Swift, Rust, CSS and TypeScript from commit $SOURCE_REVISION. Verify the download against SHA256SUMS."
fi
for file in "$name" SHA256SUMS; do
    gh release view "$tag" --json assets --jq '.assets[].name' > "$assets/asset-list"
    if ! grep -Fx "$file" "$assets/asset-list" >/dev/null; then
        test "$draft" = true
        gh release upload "$tag" "$assets/$file"
    fi
    gh release download "$tag" --pattern "$file" --dir "$download"
    cmp "$assets/$file" "$download/$file"
done
test "$(gh release view "$tag" --json assets --jq '.assets | length')" = 2
(cd "$download" && sha256sum -c SHA256SUMS)
test "$(git ls-remote origin "refs/tags/$tag" | cut -f1)" = "$SOURCE_REVISION"
gh release view "$tag" --json tagName,isDraft,isPrerelease > "$assets/release"
jq -e --arg tag "$tag" '.tagName == $tag and .isPrerelease == false' "$assets/release" > /dev/null
if test "$(jq -r .isDraft "$assets/release")" = true; then
    gh release edit "$tag" --draft=false --prerelease=false
fi
gh release view "$tag" --json tagName,isDraft,isPrerelease,isImmutable > "$assets/release"
jq -e --arg tag "$tag" \
    '.tagName == $tag and .isDraft == false and .isPrerelease == false and .isImmutable == true' \
    "$assets/release" > /dev/null
