# Vapor UI

Shared color roles for [Vapor](https://vapor.town)’s native apps, terminal, and web surfaces. Each role has an opaque sRGB value and terminal fallbacks for 256 and 16 colors. The four appearances are light, dark, light with increased contrast, and dark with increased contrast.

[Choose a control](#choose-a-control) · [Keyboard and touch](#keyboard-and-touch) · [Use the colors](#use-the-colors) · [Mobile haptics](#mobile-haptics) · [Panel palettes](#choose-a-panel-palette) · [Typography](#personal-panel-typography) · [Session panel](#try-an-editable-session-panel) · [Vocabulary](https://vapor.town/vocab) · [Docs](https://vapor.town/docs) · [vapor.town](https://vapor.town)

## Choose a control

<!-- claim[actions.launch] -->
Choose an action by what happens when you press it. A check reads a previous result. Sending a prompt again can start another session and spend fuel twice.

```swift
let style = VaporAction.checkLaunch.style
let name = style.label                         // Check launch
let form = style.presentation(at: .compactToolbar) // .label
let primary = VaporAction.primary([(.checkLaunch, true), (.editDraft, true)])
```

```rust
use vapor_ui_spec::{Action, Placement, Presentation};

let style = Action::CheckLaunch.style();
assert_eq!(style.presentation(Placement::Terminal), Presentation::Label);
assert_eq!(Action::primary(&[(Action::CheckLaunch, true)]), Some(Action::CheckLaunch));
```

```ts
import { vaporActions, vaporPrimaryAction } from "./web/vapor-tokens";

const { label, hint, presentation } = vaporActions.checkLaunch;
const primary = vaporPrimaryAction([{ action: "checkLaunch", enabled: true }]);
```

| Where the action appears | What to show |
| --- | --- |
| Form, card, or recovery message | Use a verb and object. Put cost, destination, or loss beside the choice. |
| Compact toolbar | A familiar utility can use an icon with an accessible name, a hint, and a shortcut where available. |
| Adjacent controls that look alike | Add a distinguishing symbol to the label. Back keeps its leading chevron. |
| Permission, payment, or removal | Keep the words visible. Give the person a way back. |
| Terminal | Pair a key with the label. Preserve the meaning at the narrowest width. |

<!-- claim[actions.primary] -->
Order the candidates by what helps the person next. The helper returns the first enabled action eligible for emphasis. It skips utility, permission, payment, and destructive actions, along with Back, Cancel, and Details. Omit the primary action in a reading view. The host checks permissions, destination, and duplicate risk before it offers a choice. Emphasis never grants permission or assigns a keyboard default.

<!-- watch[actions.launch] -->
For an unanswered send, offer Check launch when a receipt is available. Keep the draft available. Offer Send again only after showing the original destination and the risk of starting a second session.

Clearing a filter returns to the list. Show that action for an empty search and a creation action for an empty workspace.

The [control fixture](fixtures/actions.tsv) tests the same decisions in Swift, Rust, and TypeScript. Set the accessible name from the label, add the purpose from the hint when needed, and map glyph roles to native symbols. Edit `town.vapor.actions` in the [token source](tokens/vapor.tokens.json), run `cargo run --locked -p vapor-ui-gen`, and test all three bindings. [Decision on action names and emphasis](https://github.com/vaportown/vapor-spec/blob/d424214fab169c1a7406677bc1036a18333ed745/decisions/0511-action-names-and-emphasis.md)

## Keyboard and touch

The control with focus owns navigation. Route each keystroke once, starting with the innermost active control. Keep modified arrow keys available for editing and shortcuts. Moving focus never activates a choice or sends a draft. Keep the focus indicator visible against both the selected and unselected states.

| Surface | Keyboard | Touch |
| --- | --- | --- |
| Prompt or search field | Let the input method finish composing. Keep the caret, text selection and editing shortcuts in the field. Escape leaves the editor with its draft and destination intact. | Provide a visible way back to the results. Keep drafts when the software keyboard closes. |
| Read-only preview with choices | Up and Down scroll the text. At the top, Up moves focus to choices above. At the bottom, Down moves focus to choices below. Reverse direction to resume reading where you left off. | Let people tap a choice directly. Apply the same review requirements to taps and keystrokes. |
| Dropdown or overlay | Start at the chosen value. Up and Down move the highlight past unavailable options. Reveal it as the list scrolls. Return confirms a choice. Escape closes one layer and restores its trigger. | Show the current choice, scroll long lists inside the available height, and offer a direct dismissal. |
| Segmented control | Left and Right move along the displayed strip, including in right-to-left layouts. Stop at the ends. | Give each segment a labeled hit area. Keep the selected segment distinguishable without hover. |
| Session grid or list | Tab enters or leaves the group. Arrows follow visible rows and columns. Preserve the same session through a refresh. If it disappears, require a fresh choice before activation. | Give each cell a direct action. On a narrow screen, keep the same actions available in the visible order. |

<!-- claim[focus.grid] -->
In [Session review](#try-an-editable-session-panel), Tab visits the grid once. The outline marks keyboard focus and the bottom bar marks each selected cell. Arrow keys move the outline without changing the note. Home and End go to the row edges. Control-Home and Control-End go to the grid corners. Space or Enter selects the focused cell. Shift-Space adds or removes it. Escape in Comment and **Back to cells** keep the unsaved text.

<!-- watch[focus.grid] -->
On a phone, tap a cell, turn on **Add cells by touch or click**, then tap another. Each grid cell is at least 44 CSS pixels high and the example checks both dimensions at 320 CSS pixels. The [headless journey](vlint.journeys.json) also checks a reordered table, keyboard ownership during composition and reopening the saved selection. Apply these checks to each renderer with its native controls.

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

<!-- claim[colors.appearance] -->
The stylesheet follows system appearance and contrast preferences. Set `data-vapor-appearance` to `light`, `dark`, `lightContrast`, or `darkContrast` to select an explicit appearance.

## Project slots

<!-- claim[projects.slots] -->
Read the project’s saved slot, numbered 1 through 8. Purple occupies the first slot. A new project receives its slot from the application’s existing assignment store. Keep the project name beside the swatch so a reused color or a limited terminal palette still identifies the project. The fixture records the existing native dark and light swatches in storage order. [Saved slot fixture](fixtures/legacy-project-slots.json) · [Native project assignment](https://github.com/vaportown/vapor-mac/blob/f1056223f51921ea6bf59f0fad703d3449213989/Sources/VaporMacCore/SessionGrid.swift)

The color check compares every dark surface, ink, status and provider role with a byte-exact fixture from the pinned Vapor Surface theme. Light surface and ink roles start from the site’s Paper appearance. Provider and status colors are accents. Use the ink roles for text and pair a state with a label or icon. [Core theme](https://github.com/vaportown/vapor/blob/bd3df085bc3c4ff6fffd2786f758ce25c602ba54/specs/ui/theme.toml) · [Web foundation](https://github.com/vaportown/vaportown/blob/05154d3b7ca814029d66c50bd4fe1b27eb199bb8/apps/web/public/styles/vapor-foundation.css)

## Mobile haptics

<!-- claim[haptics.selection] -->
Show the selection and give it a name or value a screen reader can announce. Call the feedback helper when a gesture moves between choices. It ignores equal or missing values. Skip the call when restoring a different value or opening a list.

```swift
import VaporUITokens

let policy = VaporHapticPolicy(enabled: enabled, active: active, recording: recording, supported: supported)
if let event = VaporHapticEvent.selection(from: before, to: after),
   policy.pattern(for: event) == .selection {
    selectionGenerator.selectionChanged()
}
```

```java
// Share one instance across the controls in the foreground window.
VaporHaptics feedback = new VaporHaptics();
feedback.selectionChanged(view, before, after);
```

Choose the event by its meaning. Let standard controls and system notifications provide their own feedback. Keep ordinary taps, typing, transcription updates, and progress silent.

| Event | Give feedback when | iOS | Android |
| --- | --- | --- | --- |
| Selection changed | A custom control moves between choices | Selection | Segment tick from API 34, context click on API 23 through 33, and no tick below API 23 |
| Actions revealed | A long press opens a custom action menu | Light impact | Long press |
| Completed | A requested action finishes successfully | Success | Confirm from API 30 |
| Failed | An action fails and the person can respond | Error | Reject from API 30 |
| Needs you | A live session asks for input in the foreground | Warning | Visual cue only |

Pair each result with a visible state and an accessible name or value. For Needs you, show the badge, skip history and reconnection, group bursts, and avoid a second alert for the same request.

<!-- watch[haptics.selection] -->
Keep a preference for touch feedback. During microphone capture, set `VaporHaptics.isRecording` in the Apple app or call `feedback.setRecording(true)` on Android. Restore it when capture ends. Drop suppressed events.

The [Apple app](https://github.com/vaportown/vapor-mac) uses UIKit generators behind `VaporHaptics.selectionChanged(from:to:)` and the other VaporUI controls. The [Swift policy](Sources/VaporUITokens/MobileHaptics.swift) takes the app preference, foreground state, recording state, and device capability as inputs. Include the [Android source](android/src/main/java/town/vapor/ui/VaporHaptics.java) in a Java 17 Android module with compile SDK 36. Pass the app preference to `setEnabled`. The adapter calls `View.performHapticFeedback` on a visible, focused view and respects system and view settings without a vibration permission. Swift and Android test against the same [role fixture](fixtures/mobile-haptics-v1.tsv). [Apple’s guidance](https://developer.apple.com/design/human-interface-guidelines/playing-haptics) · [Android’s guidance](https://developer.android.com/develop/ui/views/haptics/haptic-feedback)

On a device that supports the selection pattern with feedback enabled, change a selection twice and reselect it. Expect two ticks. Repeat with feedback disabled and while recording. Check that every selection remains visible and announced, with no pulse.

## Change a color

<!-- claim[tokens.outputs] -->
Edit the base token or appearance alias, then run `cargo run --locked -p vapor-ui-gen`. The generator emits Swift, Rust, CSS, and TypeScript from the same source. Update the shared conformance fixture when a role intentionally changes.

<!-- claim[colors.contrast] -->
Each foreground ink must achieve 4.5∶1 against both surfaces in normal appearance and 7∶1 in increased contrast.

Project colors have pairwise and reserved-color separation checks in OKLab. [Token source](tokens/vapor.tokens.json) · [Conformance fixture](fixtures/colors.tsv) · [DTCG color format](https://www.designtokens.org/TR/2025.10/color/)

```sh
cargo fmt --all -- --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo run --locked -p vapor-ui-gen -- --check
cargo test --locked --workspace
swift test
python3 scripts/check-dependencies.py
python3 scripts/check-mobile-haptics.py
python3 scripts/check-colors.py
npm ci --ignore-scripts
node scripts/check-web.mjs
node scripts/check-browser-selection.mjs
npx --no-install playwright-core install chromium
node scripts/check-browser.mjs
```

The haptics check needs JDK 17 or later and `ANDROID_HOME` pointing to the Android SDK with platform 36. The browser fixture runs against the Chromium revision supplied by the locked Playwright package. It checks the computed CSS values in an offline page under all four system and explicit appearances. The Swift and Rust tests exercise their public lookup APIs against the same fixture.

## Choose a panel palette

Vapor is the default palette. Linen has warm paper and umber surfaces. Fjord has cool mist and slate surfaces. Each has a light and a dark appearance. Project slots, status indicators, and provider marks keep their shared values across palettes.

Both increased-contrast appearances use Vapor’s shared 7∶1 inks.

Set `data-vapor-palette="linen"` or `"fjord"` on the document root. The appearance follows the system preference. On a nested panel set both the palette and `data-vapor-appearance` on that element.

Swift clients can call `VaporPalette.linen.color(.surfacePanel, in: .light)`. Rust clients can call `PaletteFamily::Fjord.color(Appearance::Dark, Role::SurfacePanel)`. TypeScript clients can call `vaporColor("surface.panel", "dark", "fjord")`. The returned token includes the 256-color index and named ANSI fallback.

A userspace project can keep its own palette file across framework updates. The example Studio pack uses Linen for light reading and Fjord after dark. Compile it against the current framework with `cargo run --quiet --locked -p vapor-ui-gen -- --palette-file fixtures/studio-palette.json --emit css > studio.css`. The same command emits `swift`, `rust`, or `typescript`.

Load the emitted CSS after the shared stylesheet. A Swift or Rust pack supplies `StudioPalette` using the installed framework’s token, role and appearance types. It conforms to `VaporPanelPalette` on Swift and `PanelPalette` on Rust. In TypeScript, pass the exported `studioPalette` object as the third argument to the framework’s `vaporColor`. [Studio pack](fixtures/studio-palette.json)

<!-- claim[palette.input] -->
Keep the pack at or below 256 KiB. Under `town.vapor.panel-palettes`, name each family with 1 to 32 lowercase ASCII letters. Choose a name other than `vapor`, `self`, or a bundled family name. A pack can reference published base colors or add DTCG colors with distinct IDs.

Point the two surfaces and two inks in each normal appearance at base colors. Keep both inks darker than both light surfaces and lighter than both dark surfaces. The generator checks all four pairings at 4.5∶1 in sRGB and the standard xterm-256 palette.

Use named dark and light ANSI fallbacks for terminals with user-defined 16-color palettes. Regenerate the bindings with the command above. New semantic roles inherit their shipped values.

## Personal panel typography

Interface labels, reading passages and code use the independent roles `ui`, `reading` and `code`. Each inherits its host’s existing font by default. Dense rows and project labels use regular weight. The session-review reference provides three selectors under **Customize the panel → Typefaces**. It remembers only their IDs for that view on this browser. Its terminal-text preview can use the code role. A real terminal retains the font selected in its emulator.

A palette pack can set any of the three roles under `typefaces`. The Studio pack selects IBM Plex Sans for controls, IBM Plex Serif for prose and IBM Plex Mono for code. Omitted roles inherit the host’s settings. The SDK registers a selected face inside the Apple process and returns the supplied host font if registration fails. On the web, load the generated stylesheet with its relative font resources and use `var(--vapor-font-ui)`, `var(--vapor-font-reading)` or `var(--vapor-font-code)`. A pane can override its theme with `data-vapor-font-reading="plexSerif"`. Rust consumers can read `PanelPalette::typography()`, and TypeScript consumers can resolve a role with `vaporTypeface(role, palette)`. [Personal pack](fixtures/studio-palette.json)

```swift
let body = palette.typography.reading.font(size: 17, relativeTo: .body, inheriting: .body)
```

The three original regular OpenType files total 374,780 bytes. A browser fetches a selected face locally on first use. System fallback stacks cover missing glyphs. The package includes the upstream SIL Open Font License and its copyright notice. [Pinned IBM Plex source](https://github.com/IBM/plex/tree/ba3013d72a8419a22c758cc51c44e04ac7ea565b/packages) · [Font license](Sources/VaporUITokens/Resources/Plex/LICENSE.txt)

## Inspect a local host recording

Open the [host readings panel](examples/host-health/) from the same local web server as the Sessions example. The panel starts with a synthetic trace. **Open recording** accepts a version 1 NDJSON file from `vapor host health record --count 60 --every-ms 1000`. Use the metric selector and keyboard-accessible slot slider to inspect CPU, disk, memory, network, battery, charging power, temperature or input idle. A shaded interval marks missing slots. Each measured value shows its actual UTC window. To inspect the third CPU reading slot in a terminal, run `node examples/host-health/terminal.mjs cpu 3 < recording.ndjson`. The slot number starts at one. Choose **Inspect largest change** or use `node examples/host-health/terminal.mjs disk change < recording.ndjson` to jump to the largest observed rise or fall between adjacent comparable slots. The comparison spans the start of the first reading through the end of the second. A tie selects the earlier pair. Gaps and missing measurements break the comparison. CPU and network comparisons also require consistent counters, and a changed interface, disk capacity or data-directory scope breaks the corresponding pair. Version 1 identifies disks only by their scope and capacity, so two volumes with the same capacity can look identical.

The browser reads the selected file in memory. Opening a file clears example session associations. A host application can use `readHostRecording` and `sessionsDuring` from `web/host-health-view.mjs` with independently scoped host, clock and session intervals. A clock discontinuity or sampling gap starts a new segment. Host-wide values show overlapping work. Attributing usage to an individual process requires separate process evidence.

## Try an editable session panel

The reference panel shows three synthetic session snapshots. Open it in a browser to scrub the timeline, select a cell or passage, collect several cells with a rectangle or Shift-Space, and find comments by passage, session reference or comment text. The example keeps verified notes in this tab across reloads. Open it with `?fork=studio` for a separately identified personal panel. It runs offline once the local files have loaded. A selection can expand from a passage to its cell, row and table. Saving a row or table records its visible cells at that frame.

From the repository root, run `python3 -m http.server 8080 --bind 127.0.0.1` and open the [session review example](http://127.0.0.1:8080/examples/session-review/). With Node 24 or later, `node examples/session-review/terminal.mjs 1` prints the same projected rows at the second snapshot.

Try renaming **Project** to **Workspace**, then apply the upstream update. The updated title and Activity heading appear alongside your own heading. Reload, rename **Status**, and apply the update again. The two edits address the same heading, so the panel keeps the personal version and identifies the conflict.

The fixture pairs a bounded, versioned session query with ordered columns. The renderer receives an authorized snapshot from its caller. A cell can refer only to name, status or project. Replaying a snapshot has no effects. Pointer selection names a view, revision, frame, column and session. To save or reopen a selection, bind that projection to the panel instance and source snapshot, then verify its fingerprints. The prototype exercises the query and update design locally. The production daemon registry, Field persistence and native application renderers are separate integrations. [Example document](fixtures/session-view.json) · [View operations](web/view-document.mjs) · [Product design for view edits](https://github.com/vaportown/vapor-spec/blob/6abd560e6c353b1305aabe2d6718cb057d1e03b0/decisions/0502-view-descriptions-and-typed-operations.md)

```sh
node --test Tests/*.test.mjs
node scripts/check-session-panel.mjs
```

To move columns from a chat, paste a `vapor-view-edit` proposal into **Review a chat edit**. For example:

````markdown
```vapor-view-edit
{"viewId":"sessions","baseRevision":1,"edits":[{"op":"orderColumns","ids":["session-project","session-name","session-status"]}]}
```
````

The review displays the resulting headings. Applying it preserves each cell's source, the selected passage, and a focused cell's position in keyboard navigation. The proposal includes each visible column ID exactly once. Its authority ends when the fork, edition or rendered table changes. Text-only clients use the same column sequence.

### Keep a personal panel through shipped updates

Run the session-review example in Node 24. It creates a temporary SQLite file and renders both forks against the same synthetic session snapshot.

```sh
node examples/session-review/personal-panel.mjs
```

The desktop fork calls its first column **Conversation**. The studio fork calls its status column **State**. When the publisher changes **Status** to **Activity**, the desktop accepts the update with its own wording intact. The studio stays on its previous edition and receives the exact conflicting column and field. A person can replace that edit and retry. The example reopens the database, restores the desktop’s earlier edition, and shows what a stale editor receives. [Runnable example](examples/session-review/personal-panel.mjs)

Personal column ordering is stored per edition. A publisher can change labels, add columns or independently reorder other pairs. The reader combines compatible order changes and keeps new publisher columns with their published neighbors. A conflicting cycle, removed moved column or rebound field leaves the last working edition active. Older readers retain personal headings and hidden columns. An older writer can update a heading or move to a release with the same column structure while preserving the newer order. A structural upgrade uses a reader that understands both orders.

Each host-owned instance has a stable ID and a pinned publisher. The host authenticates publishers, admits releases and grants data access before invoking this sample. A release is identified by its publisher, view ID and revision. All forks of that publisher share its normalized document and SHA-256 digest. Different publishers can use the same view ID and revision. Only definitions and personal edits are persisted. Renderers still receive session rows from their caller. [SQLite store](examples/session-review/panel-store.mjs) · [Shared view operations](web/view-document.mjs)

Pass generation zero to install a new instance. Read its current generation before replacing its complete edit batch, installing an update or restoring an edition. A changed edition receives a new generation even when it restores an older release. Repeating the current state returns `current`. A stale caller receives `stale` and can reread before retrying. Conflicts preserve the complete active edition. The release, edition and active pointer commit together. Keep the file in a private host directory. All writers in this sample share one local SQLite authority. Independent replicas need their own merge protocol. The sample retains edition history for rollback.

The Node tests open the same new file from two processes, race edits from the same generation, and kill an updating process at five points around commit. Each reopened database passes integrity and foreign-key checks and can retry. Run the process-death cases on macOS or Linux. [Recovery and concurrency tests](Tests/panel-store.test.mjs)

```sh
node --test Tests/panel-store.test.mjs
```

### Save and reopen an exact selection

<!-- claim[selection.ids] -->
Keep the panel instance ID when editing a fork and allocate a fresh ID for a new fork. Supply the source ID, immutable snapshot ID, and zero-based frame from the host’s authorized history. Instance, source, and snapshot IDs accept 1 to 128 ASCII letters, digits, periods, underscores, colons, or hyphens. A UUID works here.

For a view, column, or session row ID, start with a lowercase ASCII letter. Use lowercase ASCII letters, digits, or hyphens for the rest, up to 64 characters in total. A row ID of `reader` produces the reference `session/reader`.

```js
import {prepareSelectionReceipts, projectSessions} from './web/session-projection.mjs';

const snapshot = projectSessions(view, authorizedRows);
const scope = {instanceId, sourceId, snapshotId, frame};
const context = await prepareSelectionReceipts(snapshot, scope);
const saved = await context.capture('session/reader', 'session-name', {start:1, end:3});

// Rebuild the context from the caller's current read grant and registered history.
const reopened = await authorizedContext.resolve(JSON.parse(JSON.stringify(saved)));
if (reopened) highlight(reopened);
```

<!-- claim[selection.passage] -->
The synchronous `selectionTarget` remains available during pointer and keyboard interaction. A version 1 receipt adds three SHA-256 digests. The SDK hashes the view and projected rows once per immutable projection and binds each saved target to those hashes, its identities, frame, row, column, and optional passage. Reopening returns a freshly derived target when every field matches. A mismatch, a legacy target lacking these identities, or an unavailable historical source leaves the selection unresolved. The host decides who may read each projected snapshot.

For a native implementation, encode each ordered preimage in the [version 1 test vector](fixtures/selection-receipt-v1.json) as compact UTF-8 JSON without a BOM, spaces between tokens or a trailing newline. Preserve input order, use minimal decimal integers, preserve Unicode scalar values without normalization, and escape only the JSON quotation mark and backslash in these printable strings. Reject unpaired surrogates and compare saved quote strings by their exact scalar sequence, including combining marks. Hash the bytes with SHA-256 and use lowercase hexadecimal. The view tuple holds its schema, ID, revision, query, title and ordered column triples. The data tuple holds ordered row references and displayed cell strings. A selection tuple ends in `null` for a cell or `[start,end]` for a passage. Passage offsets count Unicode scalars, end exclusive, with up to 16 scalars of context on either side. The fixture includes all three domain-separated tuples and the complete expected receipt.

The SwiftPM product `VaporUISelections` captures and reopens the same version 1 session receipts on Apple and Linux. Construct a `VaporSessionProjection` with the host-authorized rows in display order, only the visible cells, and explicit instance, source, snapshot, and frame identities. Call `capture(ref:columnID:scalarRange:)` to obtain a selection and its JSON receipt. On reopen, obtain the currently authorized projection and pass the original JSON bytes to `resolve`. The Swift reader accepts up to 8 KiB of JSON, rejects duplicate keys, and preserves exact Unicode scalar spelling. The returned selection contains freshly derived text. Linux builds of this product use the system OpenSSL development headers and libcrypto. Apple builds use CommonCrypto.

### Review a Fuel chart

In the session-review example, open **Review a chat edit**, review the proposed switch to `fuel.window`, and choose **Apply Fuel chart**. Select a bin to inspect its mark and source revision. **Restore personal table** returns to the fork’s headings. The terminal example renders the same synthetic series with `node examples/session-review/terminal.mjs --fuel`. [Browser example](examples/session-review/index.html) · [Terminal example](examples/session-review/terminal.mjs)

<!-- claim[fuel.admission] -->
A host mounts `mountFuelPanel(element, reader)` in an inline chat message, a Forum view, or a panel and calls `update()` when the source or authorization changes. Call `close()` on unmount. Create the reader with `fuelReader({hostId,grantId}, readAdmission)`. The host callback `readAdmission(purpose, audience)` returns null or a current decision containing `hostId`, `grantId`, the exact requested `purpose`, and that purpose’s serialized FuelSeries in `wire`. It may authorize different aggregates for `display`, `model`, and `retain`. For model use, the host verifies the opaque audience object against its intended recipient and includes that same object in its decision. An owner handling a disconnect, revocation, or source change supplies no admission and updates the mounted views. The host initiates reads and owns delivery. Replaying a permitted recorded aggregate uses `mode: "saved"`. [Reader](web/fuel-view.mjs) · [DOM renderer](web/fuel-panel.mjs) · [Themed bars](web/fuel-panel.css)

<!-- claim[fuel.labels] -->
Each bin’s button gives its UTC interval, exact measured Fuel, and counts of measured and unpriced passes. The interval includes the start and excludes the end. A measured zero reads `0 Fuel measured`. A bin with only unpriced passes reads `Fuel unknown`. The button’s accessible name includes the interval and values. The decorative bar stays out of the accessibility tree.

<!-- watch[fuel.admission] -->
`modelText(audience)` provides only the semantic form authorized for that host-selected recipient. `retainedPages()` prepares `vapor-view-v1` cards for an explicitly permitted saved Chat or Forum post. Each card identifies the saved data and includes mark/revision references. The host owns delivery and retention.

<!-- claim[fuel.window] -->
Mount up to eight panels per document. The chart shows up to eight bins per page. **Show text** lists every bin. Each series accepts up to 64 bins and 256 passes, counting measured and unpriced passes together. Keep the incoming JSON at or below 32 KiB.

The SQLite example records the presentation choice beside the existing table edition. Older readers can open the preserved personal table. A different fork, changed generation or stale layout makes the proposal inapplicable. A compatible shipped table update preserves the chart choice and the personal headings. Restoring an edition restores presentation only. Only the presentation choice is recorded in the edition. [SQLite example](examples/session-review/personal-panel.mjs)

## Brand marks

Vapor products show a logo beside the name of each third-party tool or site they mention. `marks/` holds each logo with its source and license.

```js
import index from './marks/index.json' with {type: 'json'};
import {markFor} from './web/marks.mjs';

markFor(index, 'https://web.whatsapp.com/'); // {id: 'whatsapp', file: 'files/whatsapp.svg', ...}
markFor(index, 'github.com/features/copilot'); // {id: 'githubcopilot', ...}
```

`markFor` accepts an ID, a URL, or a host. A subdomain matches its parent, and the longest domain or path wins. Matching ignores case.

### Add a brand

1. Run `node scripts/marks.mjs find stripe.com` to list candidate files in each source.
2. Add the brand to `marks/sources.json` with its name, domains, and one source.
3. Run `node scripts/marks.mjs sync stripe` and inspect the file on a light and a dark page.
4. Commit `marks/` with `node scripts/marks.mjs check` passing.

Sources in order of preference:

| Source | License | Used for |
| --- | --- | --- |
| [Lobe Icons](https://github.com/lobehub/lobe-icons) | MIT | AI models and coding agents, in color |
| [gilbarbara/logos](https://github.com/gilbarbara/logos) | CC0-1.0 | Sites and developer services, in color |
| [svgl](https://github.com/pheralb/svgl) | MIT | Brands missing from the first two |
| [Simple Icons](https://github.com/simple-icons/simple-icons) | CC0-1.0 | One-color paths, filled with the brand color |
| [Devicon](https://github.com/devicons/devicon) | MIT | Languages and developer tools |
| A project's own repository | Its license | Open-source tools, pinned to a commit |
| Google's favicon service | None | Last resort: the site's own icon, stored once |

`sync` reads each library and repository at its pinned version or commit. A favicon has no pin: Google returns the site's current icon. `sync` accepts only the SVG elements and attributes that static logos use, with references inside the file. It leaves a Simple Icons path black when the brand color would nearly vanish on the light tile (under 1.5:1). The marks keep their own licenses, listed in [marks/LICENSES.txt](marks/LICENSES.txt). A collection's license covers its files, and the artwork's owners keep their trademarks. Show a mark only beside the name of the product it identifies.

## Source releases

Run `bash scripts/dispatch-source.sh COMMIT VERSION` with a qualified main commit and its declared version. The command checks that GitHub has enabled immutable releases before dispatching. The publishing workflow uses its own repository identity. It requires successful main CI on that exact commit, builds the source archive from Git, verifies the uploaded bytes, and checks that GitHub marked the published release and its two assets immutable.

## Vapor suite

- **[vapor.town](https://vapor.town)**: product overview, interactive tools, and documentation ([vapor.town/docs](https://vapor.town/docs))
- **[Vapor Engineering Vocabulary](https://vapor.town/vocab)**: design engineering terms, live specimens, and visual lint rules
- **[vapor](https://github.com/vaportown/vapor)**: CLI and daemon for Claude Code, Codex, and Antigravity ([vapor.town/harness](https://vapor.town/harness))
- **[vapor-mac](https://github.com/vaportown/vapor-mac)**: native macOS menu bar app, desktop session window, and iOS companion ([vapor.town/app](https://vapor.town/app))
- **[vapor-spec](https://github.com/vaportown/vapor-spec)**: shared glossary, behaviour specs, and offline checker
- **[vapor-diagrams](https://github.com/vaportown/vapor-diagrams)**: deterministic light and dark architecture SVGs sharing Vapor color tokens

## License

[Functional Source License 1.1, MIT future license](LICENSE)

The generated stylesheet `web/vapor-tokens.css` is under the [MIT License](LICENSES/MIT.txt), so a product under another license can carry a copy.
