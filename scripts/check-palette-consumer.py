#!/usr/bin/env python3
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT
"""Compile a personal pack in a consumer that also imports the published SDK types."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]

def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)

with TemporaryDirectory() as directory:
    work = Path(directory)
    for target, name in [("rust", "studio.rs"), ("swift", "Studio.swift"), ("typescript", "studio.mts"), ("css", "studio.css")]:
        with (work / name).open("w") as output:
            run("cargo", "run", "--quiet", "--locked", "-p", "vapor-ui-gen", "--", "--palette-file",
                "fixtures/studio-palette.json", "--emit", target, cwd=ROOT, stdout=output)

    pack = json.loads((ROOT / "fixtures/studio-palette.json").read_text())
    palettes = pack["$extensions"]["town.vapor.panel-palettes"]
    palettes["panel"] = palettes.pop("studio")
    (work / "panel.json").write_text(json.dumps(pack))
    with (work / "panel.rs").open("w") as output:
        run("cargo", "run", "--quiet", "--locked", "-p", "vapor-ui-gen", "--", "--palette-file",
            work / "panel.json", "--emit", "rust", cwd=ROOT, stdout=output)
    run("rustc", "--edition=2024", "--crate-type=rlib", "--crate-name=vapor_ui_spec",
        ROOT / "crates/vapor-ui-spec/src/lib.rs", "--out-dir", work)
    (work / "main.rs").write_text("""
mod studio;
mod panel;
use vapor_ui_spec::{Appearance, Color, PanelPalette, Role};
fn read(palette: &dyn PanelPalette, role: Role) -> Color { palette.color(Appearance::Dark, role) }
fn main() {
    assert_eq!(read(&studio::StudioPalette, Role::SurfaceField).rgb, 0x101f2a);
    assert_eq!(read(&panel::PanelPalette, Role::SurfaceField).rgb, 0x101f2a);
}
""")
    run("rustc", "--edition=2024", "--extern", f"vapor_ui_spec={work}/libvapor_ui_spec.rlib",
        work / "main.rs", "-o", work / "rust-consumer")
    run(work / "rust-consumer")

    swiftc = ["xcrun", "--sdk", "macosx", "swiftc"] if sys.platform == "darwin" else ["swiftc"]
    run(*swiftc, "-parse-as-library", "-whole-module-optimization", "-emit-object", "-emit-module",
        "-module-name", "VaporUITokens", "-emit-module-path", work / "VaporUITokens.swiftmodule",
        *sorted((ROOT / "Sources/VaporUITokens").glob("*.swift")), "-o", work / "sdk.o")
    (work / "main.swift").write_text("""
import VaporUITokens
func read(_ palette: any VaporPanelPalette, _ role: VaporColorRole) -> VaporColorToken {
    palette.color(role, in: .light)
}
precondition(read(StudioPalette(), .surfaceField).rgb == 0xeee2cf)
""")
    run(*swiftc, "-I", work, work / "Studio.swift", work / "main.swift", work / "sdk.o", "-o", work / "swift-consumer")
    run(work / "swift-consumer")

    (work / "main.mjs").write_text(f'''
import assert from 'node:assert/strict';
import {{vaporColor, vaporColors}} from {str((ROOT / "web/vapor-tokens.ts").as_uri())!r};
import {{studioPalette}} from './studio.mts';
assert.equal(vaporColor('surface.field', 'dark', studioPalette).hex, '#101f2a');
const extra = {{...studioPalette, light: {{...studioPalette.light, 'status.neutral': studioPalette.light['ink.primary']}}}};
assert.equal(vaporColor('status.neutral', 'light', extra), vaporColors.light['status.neutral']);
assert.equal(vaporColor('ink.primary', 'darkContrast', studioPalette), vaporColors.darkContrast['ink.primary']);
''')
    run("node", work / "main.mjs")
    css = (work / "studio.css").read_text()
    assert '[data-vapor-palette="studio"]' in css and '--vapor-status-' not in css and '--vapor-project-' not in css

print("An external Swift, Rust and TypeScript consumer resolved the Studio pack using the installed SDK types.")
