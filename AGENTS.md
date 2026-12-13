# Working on Vapor UI

Read the public product rules for appearance, status, type, and project chips before changing a token. The spec lock names the revision used by CI. [Canonical UI behavior](https://github.com/vaportown/vapor-spec/blob/d424214fab169c1a7406677bc1036a18333ed745/behaviour/vapor-ui.md) · [Project slot behavior](https://github.com/vaportown/vapor-spec/blob/d424214fab169c1a7406677bc1036a18333ed745/behaviour/vapor-app.md#project-chips)

<!-- watch[projects.slots] -->
Preserve the meaning of a saved project slot and keep names or icons beside colors.

<!-- watch[tokens.outputs] -->
Edit `tokens/vapor.tokens.json`, regenerate all four language outputs, and update fixtures for an intentional appearance change.

Keep the Rust token crate independent of the filesystem, networking, native libraries, and asynchronous runtimes. The Swift package uses the Apple SDK on Apple and builds on Linux. Run the [README checks](README.md#change-a-color) before opening a pull request.

Use the locked Playwright browser for offline browser fixtures. Preserve its executable, real-path and feature-switch checks. Repository changes go through the required CI job. [Pinned product spec](.spec/lock.json)

## Review affected instructions

Use [Cumulus](https://github.com/vaportown/cumulus) 0.3 or later to find passages that depend on the code you changed.

```sh
cumulus affected --since origin/main --summary
cumulus candidates
```

Read each passage and follow its review procedure in [cumulus.json](cumulus.json). Use `claim` for the main assertion and `watch` for related instructions. For a standalone table row, use a unique quote with `"context": "line"`.

In a disposable copy, edit the Android API cutoff in the selection row. Expect a review for `haptics.selection`. Restore that row and edit the next one. The selection review should stay current.

Record the source, command, and result with `cumulus record`. Inspect the output in a separate file before replacing `cumulus.reviews.json`. Run `cumulus check --require-reviews --summary` before pushing.
