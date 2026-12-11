# Vapor UI

Shared color roles for Vapor’s native apps, terminal and web surfaces. Each role has an opaque sRGB value and terminal fallbacks for 256 and 16 colors. The four appearances are light, dark, light with increased contrast and dark with increased contrast.

## Use the colors

Swift applications can depend on the `VaporUITokens` SwiftPM product at a reviewed Git revision. Rust applications can use the dependency-free `vapor-ui-spec` crate at the same revision. Web applications can load the stylesheet or import the TypeScript table. [Swift sources](Sources/VaporUITokens/) · [Rust crate](crates/vapor-ui-spec/) · [Stylesheet](web/vapor-tokens.css) · [TypeScript](web/vapor-tokens.ts)

```swift
let ink = VaporColorRole.inkPrimary.color(in: .light)
let swatch = VaporColorRole.project(slot: 1)?.color(in: .dark)
```

```rust
use vapor_ui_spec::{Appearance, Role};

let ink = Role::InkPrimary.color(Appearance::Light);
let swatch = Role::project(1).map(|role| role.color(Appearance::Dark));
```

```css
.session-row {
  color: var(--vapor-ink-primary);
  background: var(--vapor-surface-panel);
}
```

The stylesheet follows system appearance and contrast preferences. Set `data-vapor-appearance` to `light`, `dark`, `lightContrast` or `darkContrast` to select an explicit appearance.

## Project slots

Read the project’s saved slot, numbered 1 through 8. Purple occupies the first slot. A new project receives its slot from the application’s existing assignment store. Keep the project name beside the swatch so a reused color or a limited terminal palette still identifies the project. The fixture records the existing native dark and light swatches in storage order. [Saved slot fixture](fixtures/legacy-project-slots.json) · [Native project assignment](https://github.com/vaportown/vapor-mac/blob/f1056223f51921ea6bf59f0fad703d3449213989/Sources/VaporMacCore/SessionGrid.swift)

The color check compares every dark surface, ink, status and provider role with a byte-exact fixture from the pinned Vapor Surface theme. Light surface and ink roles start from the site’s Paper appearance. Provider and status colors are accents. Use the ink roles for text and pair a state with a label or icon. [Core theme](https://github.com/vaportown/vapor/blob/bd3df085bc3c4ff6fffd2786f758ce25c602ba54/specs/ui/theme.toml) · [Web foundation](https://github.com/vaportown/vaportown/blob/05154d3b7ca814029d66c50bd4fe1b27eb199bb8/apps/web/public/styles/vapor-foundation.css)

## Change a color

Edit the base token or appearance alias, then run `cargo run --locked -p vapor-ui-gen`. The generator emits Swift, Rust, CSS and TypeScript from the same source. Update the shared conformance fixture when a role intentionally changes. Each foreground ink must achieve 4.5∶1 against both surfaces in normal appearance and 7∶1 in increased contrast. Project colors have pairwise and reserved-color separation checks in OKLab. [Token source](tokens/vapor.tokens.json) · [Conformance fixture](fixtures/colors.tsv) · [DTCG color format](https://www.designtokens.org/TR/2025.10/color/)

```sh
cargo fmt --all -- --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo run --locked -p vapor-ui-gen -- --check
cargo test --locked --workspace
swift test
python3 scripts/check-dependencies.py
python3 scripts/check-colors.py
npm ci --ignore-scripts
node scripts/check-web.mjs
node scripts/check-browser-selection.mjs
npx --no-install playwright-core install chromium
node scripts/check-browser.mjs
```

The browser fixture runs against the Chromium revision supplied by the locked Playwright package. It checks the computed CSS values in an offline page under all four system and explicit appearances. The Swift and Rust tests exercise their public lookup APIs against the same fixture.

## Choose a panel palette

Vapor is the default palette. Linen has warm paper and umber surfaces. Fjord has cool mist and slate surfaces. Each has a light and a dark appearance. Both increased-contrast appearances use Vapor’s shared 7∶1 inks. Project slot identities, status indicators and provider marks keep their shared values across all palettes.

Set `data-vapor-palette="linen"` or `"fjord"` on the document root. The appearance follows the system preference. On a nested panel set both the palette and `data-vapor-appearance` on that element. Swift clients can call `VaporPalette.linen.color(.surfacePanel, in: .light)`. Rust clients can call `PaletteFamily::Fjord.color(Appearance::Dark, Role::SurfacePanel)`. TypeScript clients can call `vaporColor("surface.panel", "dark", "fjord")`. The returned token includes the 256-color index and named ANSI fallback.

A userspace project can keep its own palette file across framework updates. The example Studio pack uses Linen for light reading and Fjord after dark. Compile it against the current framework with `cargo run --quiet --locked -p vapor-ui-gen -- --palette-file fixtures/studio-palette.json --emit css > studio.css`. The same command emits `swift`, `rust` or `typescript`. Load the emitted CSS after the shared stylesheet. A Swift or Rust pack supplies `StudioPalette` using the installed framework’s token, role and appearance types. It conforms to `VaporPanelPalette` on Swift and `PanelPalette` on Rust. In TypeScript, pass the exported `studioPalette` object as the third argument to the framework’s `vaporColor`. [Studio pack](fixtures/studio-palette.json)

To author a family, add a lowercase ID to `town.vapor.panel-palettes` in the pack. A pack may supply its own DTCG base colors or reference published base aliases. Choose distinct IDs for new colors and families. Point the two surfaces and two inks in each normal appearance at base colors. Keep both inks darker than both light surfaces and lighter than both dark surfaces. The generator checks all four pairings at 4.5∶1 in sRGB and the standard xterm-256 palette. Use named dark and light ANSI fallbacks for terminals with user-defined 16-color palettes. Regenerate the bindings with the command above. New semantic roles inherit their shipped values.

## Personal panel typography

Interface labels, reading passages and code use the independent roles `ui`, `reading` and `code`. Each inherits its host’s existing font by default. Dense rows and project labels use regular weight. The session-review reference provides three selectors under **Customize the panel → Typefaces**. It remembers only their IDs for that view on this browser. Its terminal-text preview can use the code role. A real terminal retains the font selected in its emulator.

A palette pack can set any of the three roles under `typefaces`. The Studio pack selects IBM Plex Sans for controls, IBM Plex Serif for prose and IBM Plex Mono for code. Omitted roles inherit the host’s settings. The SDK registers a selected face inside the Apple process and returns the supplied host font if registration fails. On the web, load the generated stylesheet with its relative font resources and use `var(--vapor-font-ui)`, `var(--vapor-font-reading)` or `var(--vapor-font-code)`. A pane can override its theme with `data-vapor-font-reading="plexSerif"`. Rust consumers can read `PanelPalette::typography()`, and TypeScript consumers can resolve a role with `vaporTypeface(role, palette)`. [Personal pack](fixtures/studio-palette.json)

```swift
let body = palette.typography.reading.font(size: 17, relativeTo: .body, inheriting: .body)
```

The three original regular OpenType files total 374,780 bytes. A browser fetches a selected face locally on first use. System fallback stacks cover missing glyphs. The package includes the upstream SIL Open Font License and its copyright notice. [Pinned IBM Plex source](https://github.com/IBM/plex/tree/ba3013d72a8419a22c758cc51c44e04ac7ea565b/packages) · [Font license](Sources/VaporUITokens/Resources/Plex/LICENSE.txt)

## Try an editable session panel

The reference panel shows three synthetic session snapshots. Open it in a browser to scrub the timeline, select a cell or passage, collect several cells with a rectangle or Shift-Space, and find comments by passage, session reference or comment text. The example stores comments in the current tab's memory. It runs offline once the local files have loaded.

From the repository root, run `python3 -m http.server 8080 --bind 127.0.0.1` and open the [session review example](http://127.0.0.1:8080/examples/session-review/). With Node 24 or later, `node examples/session-review/terminal.mjs 1` prints the same projected rows at the second snapshot.

Try renaming **Project** to **Workspace**, then apply the upstream update. The updated title and Activity heading appear alongside your own heading. Reload, rename **Status**, and apply the update again. The two edits address the same heading, so the panel keeps the personal version and identifies the conflict.

The fixture pairs a bounded, versioned session query with ordered columns. The renderer receives an authorized snapshot from its caller. A cell can refer only to name, status or project. Replaying a snapshot has no effects. A selection names its view, revision, snapshot, column and session, with a code-point range and surrounding text for quotes. The prototype exercises the query and update design locally. The production daemon registry, Field persistence and native application renderers are separate integrations. [Example document](fixtures/session-view.json) · [View operations](web/view-document.mjs) · [Product design for view edits](https://github.com/vaportown/vapor-spec/blob/6abd560e6c353b1305aabe2d6718cb057d1e03b0/decisions/0502-view-descriptions-and-typed-operations.md)

```sh
node --test Tests/*.test.mjs
node scripts/check-session-panel.mjs
```

## Source releases

Run `bash scripts/dispatch-source.sh COMMIT VERSION` with a qualified main commit and its declared version. The command checks that GitHub has enabled immutable releases before dispatching. The publishing workflow uses its own repository identity. It requires successful main CI on that exact commit, builds the source archive from Git, verifies the uploaded bytes, and checks that GitHub marked the published release and its two assets immutable.

## License

[Functional Source License 1.1, MIT future license](LICENSE)
