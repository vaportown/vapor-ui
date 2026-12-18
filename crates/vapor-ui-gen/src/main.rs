// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

mod actions;
mod families;
mod render;
mod typography;
mod window;

use serde_json::{Map, Value};
use std::{collections::BTreeMap, env, fs, io::Read, path::Path};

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

fn has_private_use(s: &str) -> bool {
    s.chars()
        .any(|c| matches!(c, '\u{E000}'..='\u{F8FF}' | '\u{F0000}'..='\u{10FFFD}'))
}

fn reject_private_use(v: &Value) -> Result<()> {
    match v {
        Value::String(s) if has_private_use(s) => {
            Err("token document must not contain Unicode Private Use Area codepoints".into())
        }
        Value::Array(items) => items.iter().try_for_each(reject_private_use),
        Value::Object(entries) => {
            for (k, val) in entries {
                if has_private_use(k) {
                    return Err(
                        "token document must not contain Unicode Private Use Area codepoints"
                            .into(),
                    );
                }
                reject_private_use(val)?;
            }
            Ok(())
        }
        _ => Ok(()),
    }
}

fn read(doc: &Value) -> Result<Vec<Palette>> {
    reject_private_use(doc)?;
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

fn read_pack(
    doc: &Value,
    families: &families::Families,
    pack: &mut Value,
) -> Result<families::Families> {
    if pack["$type"] != "color" {
        return Err("expected a color token pack".into());
    }
    reject_private_use(pack)?;
    if pack.get("typefaces").is_some() {
        return Err("personal panels must reference the bundled typeface catalog".into());
    }
    let mut bases = object(&doc["base"], "base")?.clone();
    if let Some(extra) = pack.get("base") {
        for (id, color) in object(extra, "pack base")? {
            if bases.insert(id.clone(), color.clone()).is_some() {
                return Err(format!("pack redefines shipped color {id}"));
            }
        }
    }
    pack["base"] = Value::Object(bases);
    pack["typefaces"] = doc["typefaces"].clone();
    let additional = families::read(pack)?;
    if additional.is_empty() || additional.keys().any(|id| families.contains_key(id)) {
        return Err("pack requires a distinct palette identifier".into());
    }
    Ok(additional)
}

fn run() -> Result<()> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let doc: Value = serde_json::from_str(include_str!("../../../tokens/vapor.tokens.json"))
        .map_err(|e| e.to_string())?;
    let themes = read(&doc)?;
    let families = families::read(&doc)?;
    let args: Vec<_> = env::args().skip(1).collect();
    let check = match args.as_slice() {
        [] => false,
        [flag] if flag == "--check" => true,
        [input, path, emit, target] if input == "--palette-file" && emit == "--emit" => {
            let suffix = match target.as_str() {
                "rust" => ".rs",
                "swift" => ".swift",
                "css" => ".css",
                "typescript" => ".ts",
                _ => return Err("expected rust, swift, css or typescript".into()),
            };
            const MAX_PACK_BYTES: u64 = 256 * 1024;
            let mut source = String::new();
            fs::File::open(path)
                .map_err(|e| e.to_string())?
                .take(MAX_PACK_BYTES + 1)
                .read_to_string(&mut source)
                .map_err(|e| e.to_string())?;
            if source.len() as u64 > MAX_PACK_BYTES {
                return Err("palette pack exceeds 256 KiB".into());
            }
            let mut pack = serde_json::from_str(&source).map_err(|e| e.to_string())?;
            let additional = read_pack(&doc, &families, &mut pack)?;
            for (file, content) in render::pack_outputs(&additional) {
                if file.ends_with(suffix) {
                    print!("{content}");
                }
            }
            return Ok(());
        }
        _ => return Err(
            "usage: vapor-ui-gen [--check | --palette-file PATH --emit rust|swift|css|typescript]"
                .into(),
        ),
    };
    for (file, content) in render::outputs(
        &themes,
        &families,
        &typography::read(&doc)?,
        &actions::read(&doc)?,
        &window::read(&doc)?,
    ) {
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
        assert!(read(&input).unwrap_err().contains("undefined base"));
        let mut input = source();
        input["appearance"]["light"]["provider"]
            .as_object_mut()
            .unwrap()
            .remove("claude");
        assert!(read(&input).unwrap_err().contains("inconsistent role set"));
    }

    #[test]
    fn a_personal_pack_inherits_shipped_colors_and_cannot_redefine_shipped_ids() {
        let doc = source();
        let mut families = families::read(&doc).unwrap();
        let mut pack: Value =
            serde_json::from_str(include_str!("../../../fixtures/studio-palette.json")).unwrap();
        let extra = read_pack(&doc, &families, &mut pack.clone()).unwrap();
        families.extend(extra);
        assert_eq!(
            families["studio"].colors[0]["surface.field"].hex,
            families["linen"].colors[0]["surface.field"].hex
        );
        assert_eq!(
            families["studio"].colors[1]["ink.primary"].index,
            families["fjord"].colors[1]["ink.primary"].index
        );
        assert!(
            read_pack(&doc, &families, &mut pack.clone())
                .unwrap_err()
                .contains("distinct palette")
        );
        pack["base"]["000000-black"] = Value::Null;
        assert!(
            read_pack(&doc, &families, &mut pack)
                .unwrap_err()
                .contains("redefines shipped color")
        );
    }

    #[test]
    fn palette_patches_reject_hidden_role_changes_and_unreadable_terminal_fallbacks() {
        let key = "town.vapor.panel-palettes";
        let mut doc = source();
        doc["$extensions"][key]["linen"]["light"]["provider.claude"] = "{base.invalid}".into();
        assert!(families::read(&doc).is_err());
        let mut doc = source();
        let ink = doc["$extensions"][key]["linen"]["dark"]["ink.primary"].clone();
        doc["$extensions"][key]["linen"]["dark"]["surface.panel"] = ink;
        assert!(families::read(&doc).is_err());
        let mut doc = source();
        doc["base"]["34271e-black"]["$extensions"]["town.vapor.terminal"]["index256"] = 231.into();
        assert!(families::read(&doc).unwrap_err().contains("contrast"));
    }

    #[test]
    fn refuses_a_window_header_appkit_would_not_report() {
        assert!(window::read(&source()).is_ok());
        for (name, value) in [
            ("headerHeight", serde_json::json!(23)),
            ("headerHeight", serde_json::json!(65)),
            ("headerHeight", serde_json::json!(38.5)),
            ("buttonsInset", serde_json::json!(32)),
            ("buttonsInset", serde_json::json!(152)),
            ("buttonsInset", serde_json::json!("78")),
        ] {
            let mut doc = source();
            doc["$extensions"]["town.vapor.window"][name] = value;
            assert!(window::read(&doc).is_err(), "{name}");
        }
        let mut doc = source();
        doc["$extensions"]
            .as_object_mut()
            .unwrap()
            .remove("town.vapor.window");
        assert!(window::read(&doc).is_err());
    }

    #[test]
    fn rejects_missing_or_unsafe_font_names_before_emission() {
        for name in [Value::Null, "".into(), "../Mono".into(), "Mono\"".into()] {
            let mut doc = source();
            doc["typefaces"]["plexMono"]["$extensions"]["town.vapor.postscript-name"] = name;
            assert!(typography::read(&doc).is_err());
        }
    }

    #[test]
    fn a_personal_pack_may_only_name_curated_faces_for_semantic_roles() {
        let doc = source();
        let families = families::read(&doc).unwrap();
        let pack: Value =
            serde_json::from_str(include_str!("../../../fixtures/studio-palette.json")).unwrap();
        for (role, face) in [("ui", "url(remote)"), ("arbitrary", "plexSans")] {
            let mut invalid = pack.clone();
            invalid["$extensions"]["town.vapor.panel-palettes"]["studio"]["typefaces"][role] =
                face.into();
            assert!(read_pack(&doc, &families, &mut invalid).is_err());
        }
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

    // spec[verify ui.glyphs.no-raw-pua]
    #[test]
    fn token_sources_contain_no_private_use_codepoints_and_reject_raw_pua() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tokens");
        let mut count = 0usize;
        for item in fs::read_dir(&dir).unwrap() {
            let path = item.unwrap().path();
            if path.is_file() {
                count += 1;
                let text = fs::read_to_string(&path).unwrap();
                assert!(
                    !has_private_use(&text),
                    "raw Private Use Area codepoint in {}",
                    path.display()
                );
                let parsed: Value = serde_json::from_str(&text).unwrap();
                assert!(
                    reject_private_use(&parsed).is_ok(),
                    "escaped Private Use Area codepoint in {}",
                    path.display()
                );
            }
        }
        assert!(count >= 1);

        let doc = source();
        let families = families::read(&doc).unwrap();
        let pack: Value =
            serde_json::from_str(include_str!("../../../fixtures/studio-palette.json")).unwrap();
        for pua in ['\u{E000}', '\u{F8FF}', '\u{F0000}', '\u{10FFFD}'] {
            let mut bad_doc = doc.clone();
            bad_doc["$description"] = format!("Icon {pua}").into();
            assert!(read(&bad_doc).is_err());

            let mut bad_glyph = doc.clone();
            bad_glyph["$extensions"]["town.vapor.actions"]["copy"]["glyph"] =
                pua.to_string().into();
            assert!(actions::read(&bad_glyph).is_err());

            let mut bad_label = doc.clone();
            bad_label["$extensions"]["town.vapor.actions"]["copy"]["label"] =
                format!("Copy {pua}").into();
            assert!(actions::read(&bad_label).is_err());

            let mut bad_pack = pack.clone();
            bad_pack["$description"] = format!("Pack {pua}").into();
            assert!(read_pack(&doc, &families, &mut bad_pack).is_err());
        }
    }
}
