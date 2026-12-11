// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

use std::collections::BTreeSet;
use vapor_ui_spec::{Appearance, PaletteFamily, Role};

#[test]
fn terminal_and_truecolor_roles_match_the_shared_fixture() {
    let fixture = include_str!("../../../fixtures/colors.tsv");
    let roles: std::collections::BTreeMap<_, _> =
        Role::ALL.iter().map(|(role, key)| (*key, *role)).collect();
    let mut seen = BTreeSet::new();
    for line in fixture.lines().skip(1) {
        let row: [&str; 5] = line.split('\t').collect::<Vec<_>>().try_into().unwrap();
        let appearance = match row[0] {
            "light" => Appearance::Light,
            "dark" => Appearance::Dark,
            "lightContrast" => Appearance::LightContrast,
            "darkContrast" => Appearance::DarkContrast,
            _ => panic!("unknown appearance"),
        };
        let color = roles[row[1]].color(appearance);
        assert!(seen.insert((row[0], row[1])));
        assert_eq!(format!("#{:06x}", color.rgb), row[2], "{line}");
        assert_eq!(color.index256.to_string(), row[3], "{line}");
        assert_eq!(color.ansi16, row[4], "{line}");
    }
    assert_eq!(seen.len(), 4 * roles.len());
    for slot in 1..=8 {
        assert_eq!(
            Role::project(slot),
            roles.get(format!("project.slot{slot}").as_str()).copied()
        );
    }
    assert_eq!(Role::project(0), None);
    assert_eq!(Role::project(9), None);
}

#[test]
fn panel_palettes_keep_semantic_roles_and_high_contrast_tokens() {
    assert_eq!(
        PaletteFamily::Fjord
            .color(Appearance::Dark, Role::SurfaceField)
            .rgb,
        0x101f2a
    );
    assert_eq!(
        PaletteFamily::Linen
            .color(Appearance::Light, Role::InkPrimary)
            .index256,
        235
    );
    for palette in [
        PaletteFamily::Vapor,
        PaletteFamily::Linen,
        PaletteFamily::Fjord,
    ] {
        for appearance in [
            Appearance::Light,
            Appearance::Dark,
            Appearance::LightContrast,
            Appearance::DarkContrast,
        ] {
            for &(role, name) in Role::ALL {
                if matches!(
                    appearance,
                    Appearance::LightContrast | Appearance::DarkContrast
                ) || !(name.starts_with("ink.") || name.starts_with("surface."))
                {
                    assert_eq!(palette.color(appearance, role), role.color(appearance));
                }
            }
        }
    }
}
