// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

use std::fmt::Write;
use vapor_ui_spec::{Appearance, Color, PaletteFamily, Role};

use crate::{ALL_APPEARANCES, appearance_name, family_name, hex_rgb, rgb_channels};

const GROUP_ORDER: [&str; 5] = ["surface", "ink", "status", "provider", "project"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AppearanceSelection {
    Single(Appearance),
    All,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PaletteOptions {
    pub appearance: AppearanceSelection,
    pub family: PaletteFamily,
    pub use_color: bool,
}

impl Default for PaletteOptions {
    fn default() -> Self {
        Self {
            appearance: AppearanceSelection::Single(Appearance::Dark),
            family: PaletteFamily::Vapor,
            use_color: true,
        }
    }
}

pub fn render_palette(options: PaletteOptions) -> String {
    let mut out = String::new();
    let appearances: &[Appearance] = match options.appearance {
        AppearanceSelection::Single(ref a) => std::slice::from_ref(a),
        AppearanceSelection::All => &ALL_APPEARANCES,
    };

    for (idx, &appearance) in appearances.iter().enumerate() {
        if idx > 0 {
            out.push('\n');
        }
        render_appearance(&mut out, options.family, appearance, options.use_color);
    }
    out
}

fn render_appearance(
    out: &mut String,
    family: PaletteFamily,
    appearance: Appearance,
    use_color: bool,
) {
    writeln!(
        out,
        "Vapor palette ({} / {})",
        family_name(family),
        appearance_name(appearance)
    )
    .unwrap();

    let mut groups: Vec<&str> = Vec::new();
    for group in GROUP_ORDER {
        if Role::ALL
            .iter()
            .any(|(_, name)| name.split('.').next() == Some(group))
        {
            groups.push(group);
        }
    }
    for (_, name) in Role::ALL {
        if let Some(group) = name.split('.').next()
            && !groups.contains(&group)
        {
            groups.push(group);
        }
    }

    let role_width = Role::ALL
        .iter()
        .map(|(_, name)| name.len())
        .max()
        .unwrap_or(20);

    for group in groups {
        writeln!(out, "\n  {group}").unwrap();
        for &(role, name) in Role::ALL {
            if name.split('.').next() != Some(group) {
                continue;
            }
            let color = family.color(appearance, role);
            write_row(out, name, role_width, color, use_color);
        }
    }
}

fn write_row(out: &mut String, name: &str, role_width: usize, color: Color, use_color: bool) {
    let hex = hex_rgb(color.rgb);
    if use_color {
        let (r, g, b) = rgb_channels(color.rgb);
        writeln!(
            out,
            "    \x1b[48;2;{r};{g};{b}m    \x1b[0m  {name:<role_width$}  {hex}  256:{:>3}  ansi16:{}",
            color.index256, color.ansi16
        )
        .unwrap();
    } else {
        writeln!(
            out,
            "    ----  {name:<role_width$}  {hex}  256:{:>3}  ansi16:{}",
            color.index256, color.ansi16
        )
        .unwrap();
    }
}
