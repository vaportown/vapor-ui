# Working on Vapor UI

Read the public product rules for appearance, status, type and project chips before changing a token. The checked-in spec lock names the revision used by CI. Preserve the meaning of a saved project slot and keep names or icons beside colors. [Canonical UI behavior](https://github.com/vaportown/vapor-spec/blob/6abd560e6c353b1305aabe2d6718cb057d1e03b0/behaviour/vapor-ui.md) · [Project slot behavior](https://github.com/vaportown/vapor-spec/blob/6abd560e6c353b1305aabe2d6718cb057d1e03b0/behaviour/vapor-app.md#project-chips)

Edit the authored token document, regenerate all four language outputs, and update fixtures for an intentional appearance change. Keep the Rust token crate independent of the filesystem, networking, native libraries and asynchronous runtimes. The Swift package uses the Apple SDK on Apple and builds on Linux. Run the checks listed in the README before opening a pull request. [Validation commands](README.md#change-a-color)

Use the locked Playwright browser for offline browser fixtures. Preserve its executable, real-path and feature-switch checks. Repository changes go through the required CI job. [Pinned product spec](.spec/lock.json)
