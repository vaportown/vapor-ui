// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

//! Control names and placements are product rules, independent of palette packs.

use crate::{Result, object, render::pascal};
use serde_json::Value;
use std::fmt::Write;

pub(super) struct Action<'a> {
    id: &'a str,
    label: &'a str,
    hint: &'a str,
    effect: &'a str,
    glyph: &'a str,
}

fn identifier(text: &str) -> bool {
    text.starts_with(|c: char| c.is_ascii_lowercase())
        && text.len() <= 48
        && text.bytes().all(|c| c.is_ascii_alphanumeric())
}

fn copy(value: &Value, max: usize) -> Result<&str> {
    value
        .as_str()
        .filter(|s| {
            !s.is_empty()
                && s.trim() == *s
                && s.chars().count() <= max
                && !s.chars().any(|c| {
                    c.is_control()
                        || matches!(
                            c,
                            '"' | '\\'
                                | '\u{2028}'
                                | '\u{2029}'
                                | '\u{E000}'..='\u{F8FF}'
                                | '\u{F0000}'..='\u{10FFFD}'
                        )
                })
        })
        .ok_or_else(|| "expected short, single-line action copy".into())
}

pub(super) fn read(doc: &Value) -> Result<Vec<Action<'_>>> {
    let table = object(&doc["$extensions"]["town.vapor.actions"], "actions")?;
    let mut rows = Vec::with_capacity(table.len());
    for (id, token) in table {
        if !identifier(id) || id == "self" || object(token, id)?.len() != 4 {
            return Err(format!("invalid action {id}"));
        }
        let label = copy(&token["label"], 36)?;
        let hint = copy(&token["hint"], 120)?;
        let glyph = token["glyph"].as_str().ok_or("missing glyph")?;
        let effect = token["effect"].as_str().ok_or("missing effect")?;
        if !(glyph.is_empty() || identifier(glyph))
            || !matches!(
                effect,
                "utility"
                    | "navigate"
                    | "inspect"
                    | "edit"
                    | "start"
                    | "permission"
                    | "payment"
                    | "destructive"
            )
            || effect == "utility" && glyph.is_empty()
            || matches!(effect, "permission" | "payment" | "destructive") && !glyph.is_empty()
        {
            return Err(format!("invalid action effect or glyph for {id}"));
        }
        rows.push(Action {
            id,
            label,
            hint,
            effect,
            glyph,
        });
    }
    for (id, effect) in [
        ("checkLaunch", "inspect"),
        ("sendAgain", "start"),
        ("send", "start"),
        ("back", "navigate"),
        ("deny", "permission"),
        ("allowOnce", "permission"),
        ("subscribe", "payment"),
        ("delete", "destructive"),
    ] {
        if table.get(id).is_none_or(|token| token["effect"] != effect) {
            return Err(format!("verify the effect of {id}"));
        }
    }
    if table["checkLaunch"]["label"] == table["sendAgain"]["label"]
        || table["back"]["glyph"] != "back"
    {
        return Err(
            "launch checks and repeat sends need distinct names, and Back needs its chevron".into(),
        );
    }
    Ok(rows)
}

impl Action<'_> {
    // spec[impl ui.button.effect]
    // spec[impl ui.button.icon]
    // spec[impl ui.button.group-label]
    fn placements(&self) -> [&'static str; 4] {
        let standard = if self.id == "back" {
            "chevronLabel"
        } else {
            "label"
        };
        let toolbar = if self.effect == "utility" {
            "icon"
        } else {
            standard
        };
        let distinguish = if self.glyph.is_empty() || self.id == "back" {
            standard
        } else {
            "iconLabel"
        };
        [standard, toolbar, distinguish, "label"]
    }

    // spec[impl ui.action.primary]
    fn can_emphasize(&self) -> bool {
        !matches!(
            self.effect,
            "utility" | "permission" | "payment" | "destructive"
        ) && !matches!(self.id, "back" | "cancel" | "details")
    }
}

pub(super) fn bindings(actions: &[Action<'_>], rs: &mut String, sw: &mut String, ts: &mut String) {
    rs.push_str(
        r#"
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ActionEffect { Utility, Navigate, Inspect, Edit, Start, Permission, Payment, Destructive }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Placement { Standard, CompactToolbar, DistinguishNeighbors, Terminal }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Presentation { Label, Icon, IconLabel, ChevronLabel }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ActionStyle {
    pub id: &'static str,
    pub label: &'static str,
    pub hint: &'static str,
    pub glyph: Option<&'static str>,
    pub effect: ActionEffect,
    pub can_emphasize: bool,
    placements: [Presentation; 4],
}
impl ActionStyle {
    pub const fn presentation(self, at: Placement) -> Presentation {
        self.placements[at as usize]
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
"#,
    );
    sw.push_str(r#"
public enum VaporActionEffect: String, Sendable { case utility, navigate, inspect, edit, start, permission, payment, destructive }
public enum VaporActionPlacement: Int, CaseIterable, Sendable { case standard, compactToolbar, distinguishNeighbors, terminal }
public enum VaporActionPresentation: String, Sendable { case label, icon, iconLabel, chevronLabel }

public struct VaporActionStyle: Sendable {
    public let label: String
    public let hint: String
    public let glyph: String?
    public let effect: VaporActionEffect
    public let canEmphasize: Bool
    fileprivate let placements: [VaporActionPresentation]

    public func presentation(at placement: VaporActionPlacement) -> VaporActionPresentation {
        placements[placement.rawValue]
    }
}

public enum VaporAction: String, CaseIterable, Sendable {
"#);
    ts.push_str("\nexport const vaporActions = {\n");
    for action in actions {
        writeln!(rs, "    {},", pascal(action.id)).unwrap();
        writeln!(sw, "    case `{}`", action.id).unwrap();
    }
    rs.push_str("}\nimpl Action {\n    pub const ALL: &'static [Self] = &[\n");
    for action in actions {
        writeln!(rs, "        Self::{},", pascal(action.id)).unwrap();
    }
    rs.push_str("    ];\n    pub const fn style(self) -> ActionStyle {\n        use Presentation::*;\n        match self {\n");
    sw.push_str("    public var style: VaporActionStyle {\n        switch self {\n");
    for a in actions {
        let Action {
            id,
            label,
            hint,
            effect,
            glyph,
        } = *a;
        let primary = a.can_emphasize();
        let places = a.placements();
        let rs_places = places.map(pascal).join(", ");
        let sw_places = places.map(|p| format!(".{p}")).join(", ");
        let rs_glyph = if glyph.is_empty() {
            "None".into()
        } else {
            format!("Some(\"{glyph}\")")
        };
        let sw_glyph = if glyph.is_empty() {
            "nil".into()
        } else {
            format!("\"{glyph}\"")
        };
        let ts_glyph = if glyph.is_empty() {
            "null".into()
        } else {
            format!("\"{glyph}\"")
        };
        writeln!(rs,"            Self::{} => ActionStyle {{ id: \"{id}\", label: \"{label}\", hint: \"{hint}\", glyph: {rs_glyph}, effect: ActionEffect::{}, can_emphasize: {primary}, placements: [{rs_places}] }},",pascal(id),pascal(effect)).unwrap();
        writeln!(sw,"        case .{id}: return VaporActionStyle(label: \"{label}\", hint: \"{hint}\", glyph: {sw_glyph}, effect: .{effect}, canEmphasize: {primary}, placements: [{sw_places}])").unwrap();
        let [standard, compact, adjacent, terminal] = places;
        writeln!(ts,"  {id}: {{ label: \"{label}\", hint: \"{hint}\", glyph: {ts_glyph}, effect: \"{effect}\", canEmphasize: {primary}, presentation: {{ standard: \"{standard}\", compactToolbar: \"{compact}\", distinguishNeighbors: \"{adjacent}\", terminal: \"{terminal}\" }} }},").unwrap();
    }
    rs.push_str(
        r#"        }
    }

    /// Pass only the actions suitable for emphasis in decision order.
    pub fn primary(candidates: &[(Self, bool)]) -> Option<Self> {
        candidates.iter().find(|(a, enabled)| *enabled && a.style().can_emphasize).map(|(a, _)| *a)
    }
}
"#,
    );
    sw.push_str(
        r#"        }
    }

    /// Pass only the actions suitable for emphasis in decision order.
    public static func primary(_ candidates: [(action: Self, enabled: Bool)]) -> Self? {
        candidates.first { $0.enabled && $0.action.style.canEmphasize }?.action
    }
}
"#,
    );
    ts.push_str(r#"} as const;
export type VaporAction = keyof typeof vaporActions;
export function vaporPrimaryAction(candidates: readonly { action: VaporAction, enabled: boolean }[]): VaporAction | undefined {
  return candidates.find(({ action, enabled }) => enabled && vaporActions[action].canEmphasize)?.action;
}
"#);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dangerous_or_ambiguous_shortcuts_and_unknown_fields_are_rejected() {
        let original: Value =
            serde_json::from_str(include_str!("../../../tokens/vapor.tokens.json")).unwrap();
        assert!(read(&original).is_ok());
        let mut invalid = original.clone();
        let actions = &mut invalid["$extensions"]["town.vapor.actions"];
        actions["self"] = actions["copy"].clone();
        assert!(read(&invalid).is_err());
        for (id, key, value) in [
            ("checkLaunch", "effect", "start"),
            ("checkLaunch", "label", "Send again"),
            ("delete", "glyph", "trash"),
            ("subscribe", "glyph", "card"),
            ("subscribe", "effect", "utility"),
            ("sendAgain", "effect", "utility"),
            ("back", "glyph", ""),
            ("editDraft", "hint", "invalid\nline"),
            ("more", "glyph", ""),
            ("search", "new", "value"),
            ("refresh", "hint", "unsafe\\(text)"),
            ("cancel", "label", ""),
        ] {
            let mut doc = original.clone();
            doc["$extensions"]["town.vapor.actions"][id][key] = Value::from(value);
            assert!(read(&doc).is_err(), "{id} {key}");
        }
    }
}
