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
test "$(gh api "repos/$GITHUB_REPOSITORY/immutable-releases" --jq .enabled)" = true

# Create the tag only if absent. Concurrent or divergent writers cannot replace it.
if git ls-remote --exit-code origin "refs/tags/$tag" > "$assets/tag-ref"; then
    test "$(cut -f1 "$assets/tag-ref")" = "$SOURCE_REVISION"
else
    status=$?
    test "$status" = 2
    gh api --method POST "repos/$GITHUB_REPOSITORY/git/refs" -f ref="refs/tags/$tag" -f sha="$SOURCE_REVISION" > /dev/null
fi
test "$(git ls-remote origin "refs/tags/$tag" | cut -f1)" = "$SOURCE_REVISION"

# Resume an interrupted draft. Verify any uploaded bytes before publication.
if gh release view "$tag" --json tagName,targetCommitish > "$assets/release" 2>"$assets/release-error"; then
    test "$(jq -r .tagName "$assets/release")" = "$tag"
    test "$(jq -r .targetCommitish "$assets/release")" = "$SOURCE_REVISION"
else
    grep -qi 'release not found' "$assets/release-error" || { cat "$assets/release-error" >&2; exit 1; }
    gh release create "$tag" --verify-tag --target "$SOURCE_REVISION" --draft --title "Vapor UI $SOURCE_VERSION" \
        --notes "Source and generated Swift, Rust, CSS and TypeScript from commit $SOURCE_REVISION. Verify the download against SHA256SUMS."
fi
for file in "$name" SHA256SUMS; do
    gh release view "$tag" --json assets --jq '.assets[].name' > "$assets/asset-list"
    if ! grep -Fx "$file" "$assets/asset-list" >/dev/null; then
        gh release upload "$tag" "$assets/$file"
    fi
    gh release download "$tag" --pattern "$file" --dir "$download"
    cmp "$assets/$file" "$download/$file"
done
test "$(gh release view "$tag" --json assets --jq '.assets | length')" = 2
(cd "$download" && sha256sum -c SHA256SUMS)
if test "$(gh release view "$tag" --json isDraft --jq .isDraft)" = true; then
    gh release edit "$tag" --draft=false
fi
test "$(gh release view "$tag" --json isImmutable --jq .isImmutable)" = true
