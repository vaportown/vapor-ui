<!-- hraness-vapor:start -->
## Working on Vapor

Before changing Vapor, read the original project requests, full conversations, notes, and reviews you have permission to use. Keep private material local. Treat history as evidence. Give the most recent direction the most weight. State what the person wants to accomplish in their words and name any gaps in the evidence.

Question the model behind the problem. Compare different approaches with the same example, including what you can remove or reuse. Check primary sources where the choice depends on them. Coordinate with active work. Keep each fact in one place.

Prove the smallest useful change from start to finish before extending it. Try an interruption and a bad input. For a screen, use it from a fresh start at narrow and wide sizes. Check what people can see and do while data changes. Measure before and after. Lead with the result, show the evidence, and say what remains untested.
<!-- hraness-vapor:end -->

# Working on Vapor UI

<!-- watch[review.spec] -->
Read the rules for [appearance, status, and type](https://github.com/vaportown/vapor-spec/blob/d0690836efca85162aa7b157425ce9ca6c6a113c/behaviour/vapor-ui.md) and [project chips](https://github.com/vaportown/vapor-spec/blob/d0690836efca85162aa7b157425ce9ca6c6a113c/behaviour/vapor-app.md#project-chips) before changing a token. On each pull request, CI compares the index with the [locked spec revision](.spec/lock.json) and runs that revision’s checker.

<!-- watch[projects.slots] -->
Preserve the meaning of a saved project slot and keep names or icons beside colors. Keep both selectors on the [slot fixture](fixtures/legacy-project-slots.json). The root pointer `""` catches additions and reordering while ignoring formatting. The `/0` check pins the first slot and both swatches.

<!-- watch[tokens.outputs] -->
Edit `tokens/vapor.tokens.json`, regenerate all four language outputs, and update fixtures for an intentional appearance change.

Keep the Rust token crate independent of the filesystem, networking, native libraries, and asynchronous runtimes. The Swift package uses the Apple SDK on Apple and builds on Linux. Run the [README checks](README.md#change-a-color) before opening a pull request.

Use the locked Playwright browser for offline browser fixtures. Preserve its executable, real-path and feature-switch checks. Repository changes go through the required CI job. [Pinned product spec](.spec/lock.json)

## Replay session navigation

<!-- watch[focus.grid] -->
Start with the [keyboard and touch rules](README.md#keyboard-and-touch) and the [journey map](vlint.journeys.json). With Node 24 and Bun available, install the locked fixture once. Run the pinned map and walk commands from the repository root.

```sh
npm ci --ignore-scripts
npx --no-install playwright-core install chromium
vlint_package=https://github.com/vaportown/vlint/releases/download/v0.9.3/vaportown-vlint-0.9.3.tgz
bunx --package "$vlint_package" vlint map
bunx --package "$vlint_package" vlint walk navigate-session-grid
```

<!-- watch[focus.grid] -->
The replay runs headlessly with synthetic sessions. Inspect the separate outline and selection bar, the new column order and the 320-pixel touch view. Use the paths printed by vlint for the three screenshots. CI runs the same assertions with `node scripts/check-session-panel.mjs`. Keep the browser revision checks, offline route list and composition and single Tab stop tests intact.

## Review affected instructions

Use [Cumulus](https://github.com/vaportown/cumulus) 0.13 or later to find the passages a change can affect.

<!-- watch[review.passages] -->
```sh
cumulus affected --since origin/main --selectors
cumulus candidates --uncovered
cumulus test
```

<!-- claim[review.passages] -->
`affected` includes pending reviews for edited passages and reviews that have come due. Add `--changes-only` to limit the list to changed sources and their dependents. That filter can hide a README edit when the source stays the same.

<!-- watch[review.spec] -->
Run `cumulus spec show ui.chip.palette-roles` to read the rule for project colors. With a trusted vapor-spec clone beside this checkout, run `cumulus spec check --verify-pin ../vapor-spec --diff-base origin/main`. It compares the local index with the commit in `.spec/lock.json`.

<!-- watch[type.studio] -->
Try changing the family name of Studio’s reading face. Expect `type.studio` in both `affected` and `broken`. Changing the fallback at index 1 leaves that claim alone.

<!-- watch[type.studio] -->
```sh
cumulus probe tokens/vapor.tokens.json \
  --pointer '/typefaces/plexSerif/$value/0' --value '"IBM Plex Mono"' --json
```

Try restricting the Selection changed row to phones.

<!-- watch[review.passages] -->
```sh
cumulus probe README.md --before 'tick from API 34' \
  --after 'tick from API 34 only on phones' --json
```

<!-- watch[review.passages] -->
`probe` leaves the README untouched and exits 0. Expect only `haptics.selection` in `document` and `affected`. If you save this edit, `cumulus test` passes and the candidate list stays empty. Run `cumulus check --require-reviews --summary` to see why CI rejects the unreviewed row.

Run `cumulus explain ID` and compare each passage with the source and fixtures in [cumulus.json](cumulus.json). Use `claim` for the main assertion and `watch` for related instructions. For a standalone table row, use a unique quote with `"context": "line"`. Copy paths from `git ls-files`, including case.

Pair each risky edit with a nearby control in [cumulus.tests.json](cumulus.tests.json). Test the Android API cutoff in code. Add a `"kind": "document"` case for the same edit in the README table. Keep the quote intact. Changing the cutoff should flag `haptics.selection`. Changing the next event should flag nothing. Run `cumulus test --json` and inspect the passages with `cumulus chunks ID --jsonl`.

Check both edit outcomes. Moving the first slot must break `projects.slots`, so list it in both `expect` and `expectBroken`. Appending a ninth slot should prompt review with `"expectBroken": []`. Removing the `/0` identity check should make the first case fail.

Record the source, command, and result with `cumulus record`. Inspect the output in a separate file before replacing `cumulus.reviews.json`. Run `cumulus check --require-reviews --summary` before pushing.
