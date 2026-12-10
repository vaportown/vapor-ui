// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

mod render;

use serde_json::{Map, Value};
use std::{collections::BTreeMap, env, fs, path::Path};

type Result<T> = std::result::Result<T, String>;
type Palette = BTreeMap<String, Color>;
const MODES: [&str; 4] = ["light", "dark", "lightContrast", "darkContrast"];
const ANSI: [&str; 16] = [
    "black",
    "red",
    "green",
    "yellow",
    "blue",
    "magenta",
    "cyan",
    "white",
    "brightBlack",
    "brightRed",
    "brightGreen",
    "brightYellow",
    "brightBlue",
    "brightMagenta",
    "brightCyan",
    "brightWhite",
];

#[derive(Debug)]
struct Color {
    hex: String,
    index: u8,
    ansi: String,
}

fn object<'a>(v: &'a Value, context: &str) -> Result<&'a Map<String, Value>> {
    v.as_object()
        .ok_or_else(|| format!("expected object at {context}"))
}

fn color(token: &Value) -> Result<Color> {
    let value = &token["$value"];
    let hex = value["hex"].as_str().ok_or("missing hex")?;
    let bytes = hex.strip_prefix('#').ok_or("expected #rrggbb")?;
    if bytes.len() != 6 || !bytes.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("expected six hex digits".into());
    }
    let comps = value["components"]
        .as_array()
        .ok_or("missing sRGB components")?;
    if value["colorSpace"] != "srgb"
        || comps.len() != 3
        || value.get("alpha").is_some_and(|v| v.as_f64() != Some(1.0))
    {
        return Err("expected opaque sRGB color".into());
    }
    for (i, component) in comps.iter().enumerate() {
        let c = component.as_f64().ok_or("invalid color component")?;
        let channel =
            u8::from_str_radix(&bytes[i * 2..i * 2 + 2], 16).map_err(|e| e.to_string())?;
        if !(0.0..=1.0).contains(&c) || (255.0 * c).round() != f64::from(channel) {
            return Err("sRGB components and hexadecimal fallback disagree".into());
        }
    }
    let term = &token["$extensions"]["town.vapor.terminal"];
    let index = term["index256"]
        .as_u64()
        .and_then(|i| u8::try_from(i).ok())
        .ok_or("invalid terminal index")?;
    let ansi = term["ansi16"]
        .as_str()
        .filter(|v| ANSI.contains(v))
        .ok_or("invalid ANSI role")?;
    Ok(Color {
        hex: hex.to_ascii_lowercase(),
        index,
        ansi: ansi.into(),
    })
}

fn name(s: &str) -> bool {
    s.starts_with(|c: char| c.is_ascii_lowercase())
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
}

fn read(source: &str) -> Result<Vec<Palette>> {
    let doc: Value = serde_json::from_str(source).map_err(|e| e.to_string())?;
    if doc["$type"] != "color" {
        return Err("expected color tokens".into());
    }
    let bases = object(&doc["base"], "base")?;
    let modes = object(&doc["appearance"], "appearance")?;
    if modes.len() != MODES.len() {
        return Err("unexpected set of appearances".into());
    }
    let mut themes: Vec<Palette> = Vec::new();
    for mode in MODES {
        let mut roles = Palette::new();
        for (group, fields) in object(modes.get(mode).ok_or("missing appearance")?, mode)? {
            for (field, token) in object(fields, group)? {
                if !name(group) || !name(field) {
                    return Err(format!("invalid role {group}.{field}"));
                }
                let role = format!("{group}.{field}");
                let key = token["$value"]
                    .as_str()
                    .and_then(|s| s.strip_prefix("{base.")?.strip_suffix('}'))
                    .ok_or_else(|| format!("expected base alias at {mode}.{role}"))?;
                let val = color(
                    bases
                        .get(key)
                        .ok_or_else(|| format!("undefined base {key}"))?,
                )
                .map_err(|e| format!("{mode}.{role}: {e}"))?;
                roles.insert(role, val);
            }
        }
        if roles.is_empty() || themes.first().is_some_and(|p| p.keys().ne(roles.keys())) {
            return Err(format!("inconsistent role set in {mode}"));
        }
        themes.push(roles);
    }
    Ok(themes)
}

fn run() -> Result<()> {
    let check = match env::args().skip(1).collect::<Vec<_>>().as_slice() {
        [] => false,
        [flag] if flag == "--check" => true,
        _ => return Err("usage: vapor-ui-gen [--check]".into()),
    };
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let source =
        fs::read_to_string(root.join("tokens/vapor.tokens.json")).map_err(|e| e.to_string())?;
    let themes = read(&source)?;
    for (file, content) in render::outputs(&themes) {
        let path = root.join(file);
        if check {
            if fs::read_to_string(path).as_deref().ok() != Some(&content) {
                return Err(format!("stale {file}; run cargo run -p vapor-ui-gen"));
            }
        } else {
            fs::write(path, content).map_err(|e| format!("{file}: {e}"))?;
        }
    }
    Ok(())
}

fn main() -> std::process::ExitCode {
    if let Err(error) = run() {
        eprintln!("{error}");
        return std::process::ExitCode::FAILURE;
    }
    std::process::ExitCode::SUCCESS
}

#[cfg(test)]
mod tests {
    use super::*;

    fn source() -> Value {
        serde_json::from_str(include_str!("../../../tokens/vapor.tokens.json")).unwrap()
    }

    #[test]
    fn invalid_aliases_and_incomplete_appearances_fail_before_emission() {
        let mut input = source();
        input["appearance"]["dark"]["ink"]["primary"]["$value"] = "{base.missing}".into();
        assert!(
            read(&input.to_string())
                .unwrap_err()
                .contains("undefined base")
        );
        let mut input = source();
        input["appearance"]["light"]["provider"]
            .as_object_mut()
            .unwrap()
            .remove("claude");
        assert!(
            read(&input.to_string())
                .unwrap_err()
                .contains("inconsistent role set")
        );
    }

    #[test]
    fn refuses_invalid_components_and_terminal_fallbacks() {
        let source = source();
        let first = source["base"].as_object().unwrap().values().next().unwrap();
        let mut invalid = first.clone();
        invalid["$value"]["components"][0] = Value::from(1.1);
        assert!(color(&invalid).unwrap_err().contains("disagree"));
        let mut invalid = first.clone();
        invalid["$extensions"]["town.vapor.terminal"]["index256"] = 256.into();
        assert!(color(&invalid).unwrap_err().contains("index"));
        let mut invalid = first.clone();
        invalid["$extensions"]["town.vapor.terminal"]["ansi16"] = "invented".into();
        assert!(color(&invalid).unwrap_err().contains("ANSI"));
    }
}
