#!/usr/bin/env python3
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT
"""Check published color roles, contrast, and the persisted project slot identities."""

import csv
import hashlib
import json
import tomllib
from math import dist
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def linear(hex_value):
    rgb = bytes.fromhex(hex_value.removeprefix("#"))
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
                 for x in (c / 255 for c in rgb))


def contrast(a, b):
    def luminance(color):
        return sum(v * w for v, w in zip(linear(color), (0.2126, 0.7152, 0.0722)))
    low, high = sorted((luminance(a), luminance(b)))
    return (high + 0.05) / (low + 0.05)


def oklab(hex_value):
    red, green, blue = linear(hex_value)
    light = (0.4122214708*red + 0.5363325363*green + 0.0514459929*blue) ** (1/3)
    medium = (0.2119034982*red + 0.6806995451*green + 0.1073969566*blue) ** (1/3)
    short = (0.0883024619*red + 0.2817188376*green + 0.6299787005*blue) ** (1/3)
    return (0.2104542553*light + 0.7936177850*medium - 0.0040720468*short,
            1.9779984951*light - 2.4285922050*medium + 0.4505937099*short,
            0.0259040371*light + 0.7827717662*medium - 0.8086757660*short)


def check_core_theme(dark, source):
    # Unmodified specs/ui/theme.toml from vaportown/vapor at bd3df085bc3c4ff6fffd2786f758ce25c602ba54.
    if hashlib.sha256(source).hexdigest() != "0d0e8cdfc99c219c8809977dc50ae1665db35d6d2e6a8aee666ff21b70025c23":
        raise ValueError("Core theme fixture differs from its pinned source")
    colors = tomllib.loads(source.decode("utf-8"))["colors"]
    names = {
        "ink.primary": "paper", "ink.secondary": "muted",
        "surface.field": "field", "surface.panel": "panel",
        "status.neutral": "rex_blue", "status.success": "ok",
        "status.warning": "warn", "status.error": "error",
        "provider.claude": "claude", "provider.codex": "codex",
        "provider.antigravity": "antigravity",
    }
    # Persisted project slots have their own native source fixture.
    actual = {key: value for key, value in dark.items() if not key.startswith("project.")}
    expected = {role: colors[name] for role, name in names.items()}
    if actual != expected:
        changed = sorted(key for key in actual.keys() | expected.keys() if actual.get(key) != expected.get(key))
        raise ValueError("Shared dark roles differ from the pinned core theme: " + ", ".join(changed))


def main():
    doc = json.loads((ROOT / "tokens/vapor.tokens.json").read_text())
    slots = json.loads((ROOT / "fixtures/legacy-project-slots.json").read_text())
    assert [s["slot"] for s in slots] == list(range(1, 9))
    tables = {}
    with (ROOT / "fixtures/colors.tsv").open() as f:
        for row in csv.DictReader(f, delimiter="\t"):
            mode, role = row["appearance"], row["role"]
            group, field = role.split(".")
            ref = doc["appearance"][mode][group][field]["$value"]
            token = doc["base"][ref.removeprefix("{base.").removesuffix("}")]
            hex_value = token["$value"]["hex"]
            assert hex_value == row["hex"], (mode, role)
            tables.setdefault(mode, {})[role] = hex_value
    check_core_theme(tables["dark"], (ROOT / "fixtures/core-theme.toml").read_bytes())
    # Terminals may customize individual ANSI colors. Their named foreground and
    # background roles must still preserve light/dark polarity and high contrast.
    standard_pairs = {
        "light": ({"white", "brightWhite"}, {"black", "brightBlack"}),
        "lightContrast": ({"brightWhite"}, {"black"}),
        "dark": ({"black"}, {"white", "brightWhite", "brightBlack"}),
        "darkContrast": ({"black"}, {"brightWhite"}),
    }
    with (ROOT / "fixtures/colors.tsv").open() as f:
        for row in csv.DictReader(f, delimiter="\t"):
            surfaces, inks = standard_pairs[row["appearance"]]
            if row["role"].startswith("surface."):
                assert row["ansi16"] in surfaces, row
            if row["role"].startswith("ink."):
                assert row["ansi16"] in inks, row
    # spec[verify ui.chip.palette-roles]
    for mode, table in tables.items():
        minimum_ink = 7 if mode.endswith("Contrast") else 4.5
        for surface in ("surface.panel", "surface.field"):
            for ink in ("ink.primary", "ink.secondary"):
                assert contrast(table[surface], table[ink]) >= minimum_ink, (mode, surface, ink)
        swatches = [table[f"project.slot{i}"] for i in range(1, 9)]
        reserved = [color for role, color in table.items() if role.startswith(("status.", "provider."))]
        assert len(set(swatches)) == 8 and set(swatches).isdisjoint(reserved)
        if mode in ("dark", "light"):
            assert swatches == [slot[mode] for slot in slots]
        for i, swatch in enumerate(swatches):
            for other in reserved + swatches[i+1:]:
                distance = dist(oklab(swatch), oklab(other))
                floor = 0.08 if i == 0 and other in reserved else 0.05
                assert distance >= floor, (mode, swatch, other, distance)
        print(mode, "text contrast and project colors passed")


if __name__ == "__main__":
    main()
