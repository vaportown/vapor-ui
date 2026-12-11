// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

use super::{Color, Palette, Result, color, object};
use serde_json::Value;
use std::collections::BTreeMap;

pub(super) type Families = BTreeMap<String, [Palette; 2]>;
const ROLES: [&str; 4] = [
    "ink.primary",
    "ink.secondary",
    "surface.field",
    "surface.panel",
];

fn luminance(rgb: [u8; 3]) -> f64 {
    let [r, g, b] = rgb.map(|channel| {
        let c = f64::from(channel) / 255.0;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    });
    0.2126 * r + 0.7152 * g + 0.0722 * b
}

fn luminances(color: &Color) -> Result<[f64; 2]> {
    let rgb = u32::from_str_radix(&color.hex[1..], 16).map_err(|e| e.to_string())?;
    let [_, r, g, b] = rgb.to_be_bytes();
    let index = color.index;
    let terminal = match index {
        0..16 => return Err("panel palette needs a fixed xterm-256 fallback in 16..255".into()),
        16..232 => {
            let i = index - 16;
            [i / 36, (i / 6) % 6, i % 6].map(|n| [0, 95, 135, 175, 215, 255][usize::from(n)])
        }
        _ => [8 + (index - 232) * 10; 3],
    };
    Ok([luminance([r, g, b]), luminance(terminal)])
}

fn patch(doc: &Value, value: &Value, mode: &str) -> Result<Palette> {
    let roles = object(value, mode)?;
    if roles.len() != ROLES.len() {
        return Err(format!("expected two surfaces and two inks in {mode}"));
    }
    let mut patch = Palette::new();
    for role in ROLES {
        let target = roles
            .get(role)
            .and_then(Value::as_str)
            .and_then(|s| s.strip_prefix("{base.")?.strip_suffix('}'))
            .ok_or_else(|| format!("missing base alias for {role}"))?;
        let picked = color(&doc["base"][target])?;
        let ansi = picked.ansi.as_str();
        let is_light = mode == "light";
        let is_ink = role.starts_with("ink.");
        let allowed = match (is_light, is_ink) {
            (true, true) => matches!(ansi, "black" | "brightBlack"),
            (false, false) => ansi == "black",
            _ => matches!(ansi, "white" | "brightWhite"),
        };
        if !allowed {
            return Err(format!(
                "terminal foreground/background polarity for {mode}.{role}"
            ));
        }
        patch.insert(role.to_owned(), picked);
    }
    for ink in ["ink.primary", "ink.secondary"] {
        for surface in ["surface.panel", "surface.field"] {
            for (i, s) in luminances(&patch[ink])?
                .into_iter()
                .zip(luminances(&patch[surface])?)
            {
                let (lighter, darker) = if mode == "light" { (s, i) } else { (i, s) };
                if (lighter + 0.05) / (darker + 0.05) < 4.5 {
                    return Err(format!("{ink} contrast below 4.5:1 on {mode}.{surface}"));
                }
            }
        }
    }
    Ok(patch)
}

pub(super) fn read(doc: &Value) -> Result<Families> {
    let mut result = Families::new();
    for (id, family) in object(
        &doc["$extensions"]["town.vapor.panel-palettes"],
        "panel palettes",
    )? {
        if id.is_empty()
            || id.len() > 32
            || !id.bytes().all(|b| b.is_ascii_lowercase())
            || matches!(id.as_str(), "vapor" | "self")
        {
            return Err(format!("invalid palette identifier {id}"));
        }
        if object(family, id)?.len() != 2 {
            return Err(format!("expected light and dark patches for {id}"));
        }
        result.insert(
            id.clone(),
            [
                patch(doc, &family["light"], "light")?,
                patch(doc, &family["dark"], "dark")?,
            ],
        );
    }
    Ok(result)
}
