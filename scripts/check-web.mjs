// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vaporActions, vaporColors, vaporPrimaryAction, vaporWindow } from "../web/vapor-tokens.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../web/vapor-tokens.css");
const palettes = new Map();
for (const [, mode, body] of css.matchAll(/\[data-vapor-appearance="(\w+)"\]\s*\{([^}]+)\}/g)) {
  const roles = new Map(Array.from(body.matchAll(/--vapor-([\w-]+): (#[a-f0-9]{6});/g), ([, role, hex]) => [role, hex]));
  assert(!palettes.has(mode));
  palettes.set(mode, roles);
}
const rows = read("../fixtures/colors.tsv").trimEnd().split("\n").slice(1);
const keys = new Set();
for (const row of rows) {
  const [mode, role, hex, index256, ansi16] = row.split("\t");
  const key = mode + "." + role;
  assert(!keys.has(key)); keys.add(key);
  assert.deepEqual(vaporColors[mode][role], { hex, index256: Number(index256), ansi16 });
  assert.equal(palettes.get(mode).get(role.replace(".", "-")), hex);
}
assert.equal(palettes.size, 4);
assert.equal([...palettes.values()].reduce((n, roles) => n + roles.size, 0), keys.size);
assert.equal(Object.values(vaporColors).reduce((n, roles) => n + Object.keys(roles).length, 0), keys.size);
console.log("CSS and TypeScript match", keys.size, "fixture rows.");

const header = JSON.parse(read("../tokens/vapor.tokens.json")).$extensions["town.vapor.window"];
assert.deepEqual({...vaporWindow}, header);
assert.equal(css.match(/--vapor-window-header-height: (\d+)px;/)?.[1], String(header.headerHeight));
assert.equal(css.match(/--vapor-window-buttons-inset: (\d+)px;/)?.[1], String(header.buttonsInset));
assert.match(read("../Sources/VaporViewport/GeneratedWindowHeader.swift"),
  new RegExp(`height = ${header.headerHeight}\\n    public static let buttonsInset = ${header.buttonsInset}\\n`));
// A product under another license can carry the stylesheet.
assert.match(css.split("\n")[0], /SPDX-License-Identifier: MIT$/);
console.log("CSS, TypeScript, and Swift share the window header.");

// spec[verify ui.button.effect]
// spec[verify ui.action.primary]
// spec[verify ui.action.check-before-repeat]
const pending = new Set(Object.keys(vaporActions));
for (const line of read("../fixtures/actions.tsv").trim().split("\n").slice(1)) {
  const [id, label, effect, glyph, canEmphasize, standard, compactToolbar, distinguishNeighbors, terminal] = line.split("\t");
  assert(pending.delete(id));
  const style = vaporActions[id];
  assert.equal(style.label, label);
  assert(style.hint.length > 0);
  assert.equal(style.effect, effect);
  assert.equal(style.glyph ?? "-", glyph);
  assert.equal(style.canEmphasize, canEmphasize === "true");
  assert.deepEqual(style.presentation, { standard, compactToolbar, distinguishNeighbors, terminal });
}
assert.equal(pending.size, 0);
assert.equal(vaporActions.checkLaunch.effect, "inspect");
assert.equal(vaporActions.sendAgain.effect, "start");
assert.equal(vaporPrimaryAction([{action: "allowOnce", enabled: true}, {action: "checkLaunch", enabled: false}]), undefined);
assert.equal(vaporPrimaryAction([{action: "checkLaunch", enabled: true}, {action: "editDraft", enabled: true}]), "checkLaunch");
console.log("Action labels, placement, and emphasis match the shared fixture.");
