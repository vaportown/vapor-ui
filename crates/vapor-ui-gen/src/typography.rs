// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

use super::{Result, object};
use serde_json::Value;
use std::{collections::BTreeMap, fmt::Write};

pub(super) struct Face {
    family: String,
    fallback: String,
    resource: String,
    postscript_name: String,
}
pub(super) type Faces = BTreeMap<String, Face>;
pub(super) const ROLES: [&str; 3] = ["ui", "reading", "code"];

pub(super) fn read(doc: &Value) -> Result<Faces> {
    let mut faces = Faces::new();
    for (id, token) in object(&doc["typefaces"], "bundled typefaces")? {
        let stack = token["$value"]
            .as_array()
            .ok_or("expected font family stack")?;
        let family = stack.first().and_then(Value::as_str).unwrap_or_default();
        let fallback = stack.get(1).and_then(Value::as_str).unwrap_or_default();
        let resource = token["$extensions"]["town.vapor.font-resource"]
            .as_str()
            .unwrap_or_default();
        let postscript_name = token["$extensions"]["town.vapor.postscript-name"]
            .as_str()
            .unwrap_or_default();
        if !id.starts_with(|c: char| c.is_ascii_lowercase())
            || id.len() > 32
            || !id.bytes().all(|c| c.is_ascii_alphanumeric())
            || matches!(id.as_str(), "host" | "self")
            || token["$type"] != "fontFamily"
            || stack.len() != 2
            || family.is_empty()
            || family.len() > 64
            || !family
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b' ')
            || !matches!(fallback, "sans-serif" | "serif" | "monospace")
            || [resource, postscript_name].iter().any(|name| {
                name.is_empty()
                    || name.len() > 64
                    || !name.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
            })
        {
            return Err(format!("invalid bundled typeface {id}"));
        }
        faces.insert(
            id.clone(),
            Face {
                family: family.into(),
                fallback: fallback.into(),
                resource: resource.into(),
                postscript_name: postscript_name.into(),
            },
        );
    }
    if faces.is_empty() {
        return Err("expected bundled typefaces".into());
    }
    Ok(faces)
}

// spec[impl ui.design.site-and-app]
pub(super) fn bindings(
    faces: &Faces,
    rs: &mut String,
    sw: &mut String,
    ts: &mut String,
    css: &mut String,
) {
    rs.push_str("\n#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]\npub enum Typeface { #[default] Host,\n");
    sw.push_str("\npublic enum VaporTypeface: String, CaseIterable, Sendable {\n    case host\n");
    ts.push_str("\nexport const vaporTypefaces = {\n");
    css.push_str("\n/* Font resources load only when a panel selects a bundled face. */\n");
    let mut variables = String::new();
    for (id, face) in faces {
        let variant = super::render::pascal(id);
        writeln!(rs, "    {variant},").unwrap();
        writeln!(sw, "    case `{id}`").unwrap();
        writeln!(
            ts,
            "  {id}: {{ family: '{}', generic: '{}', postScriptName: '{}' }},",
            face.family, face.fallback, face.postscript_name
        )
        .unwrap();
        writeln!(css, "@font-face {{ font-family: '{}'; src: url('../Sources/VaporUITokens/Resources/Plex/{}.otf') format('opentype'); font-style: normal; font-weight: 400; font-display: swap; }}",face.family,face.resource).unwrap();
        writeln!(
            variables,
            "  --vapor-face-{id}: '{}', {};",
            face.family, face.fallback
        )
        .unwrap();
    }
    rs.push_str("}\nimpl Typeface {\n    pub const fn postscript_name(self) -> Option<&'static str> {\n        match self { Self::Host => None,\n");
    sw.push_str("    public var postScriptName: String? { bundledFont?.postScriptName }\n    var bundledFont: (resource: String, postScriptName: String)? {\n        switch self {\n        case .host: return nil\n");
    for (id, face) in faces {
        writeln!(
            rs,
            "            Self::{} => Some(\"{}\"),",
            super::render::pascal(id),
            face.postscript_name
        )
        .unwrap();
        writeln!(
            sw,
            "        case .`{id}`: return (\"{}\", \"{}\")",
            face.resource, face.postscript_name
        )
        .unwrap();
    }
    rs.push_str("        }\n    }\n}\n");
    sw.push_str("        }\n    }\n}\n");
    ts.push_str("} as const;\nexport type VaporTypeface = 'host' | keyof typeof vaporTypefaces;\nexport type VaporFontRole = 'ui' | 'reading' | 'code';\n");
    writeln!(css, ":root {{\n{variables}}}").unwrap();
    css.push_str(":where(:root, [data-vapor-palette]) {\n  --vapor-font-ui: var(--vapor-host-font-ui, system-ui, sans-serif);\n  --vapor-font-reading: var(--vapor-host-font-reading, system-ui, sans-serif);\n  --vapor-font-code: var(--vapor-host-font-code, ui-monospace, monospace);\n}\n");
    for role in ROLES {
        for id in faces.keys() {
            writeln!(css, "[data-vapor-font-{role}=\"{id}\"][data-vapor-font-{role}] {{ --vapor-font-{role}: var(--vapor-face-{id}); }}").unwrap();
        }
    }
}
