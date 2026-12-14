// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

use std::collections::BTreeSet;
use vapor_ui_spec::{Action, ActionEffect, Placement, Presentation};

// spec[verify ui.button.effect]
// spec[verify ui.button.icon]
// spec[verify ui.button.group-label]
#[test]
fn every_action_has_a_shared_name_and_four_consistent_presentations() {
    let mut seen = BTreeSet::new();
    for line in include_str!("../../../fixtures/actions.tsv")
        .lines()
        .skip(1)
    {
        let row: [&str; 9] = line.split('\t').collect::<Vec<_>>().try_into().unwrap();
        assert!(seen.insert(row[0]));
        let style = Action::ALL
            .iter()
            .find(|a| a.style().id == row[0])
            .unwrap()
            .style();
        assert_eq!(style.label, row[1]);
        assert!(!style.hint.is_empty());
        assert_eq!(format!("{:?}", style.effect).to_lowercase(), row[2]);
        assert_eq!(style.glyph.unwrap_or("-"), row[3]);
        assert_eq!(style.can_emphasize, row[4] == "true");
        let placements = [
            Placement::Standard,
            Placement::CompactToolbar,
            Placement::DistinguishNeighbors,
            Placement::Terminal,
        ];
        for (at, name) in placements.into_iter().zip(&row[5..]) {
            let expected = match *name {
                "label" => Presentation::Label,
                "icon" => Presentation::Icon,
                "chevronLabel" => Presentation::ChevronLabel,
                "iconLabel" => Presentation::IconLabel,
                _ => panic!("unexpected fixture style"),
            };
            assert_eq!(style.presentation(at), expected, "{line}");
        }
        assert_eq!(style.presentation(Placement::Terminal), Presentation::Label);
    }
    assert_eq!(seen.len(), Action::ALL.len());
}

// spec[verify ui.action.primary]
// spec[verify ui.action.check-before-repeat]
#[test]
fn a_receipt_check_is_an_inspection_and_a_repeat_starts_work() {
    assert_eq!(Action::CheckLaunch.style().effect, ActionEffect::Inspect);
    assert_eq!(Action::SendAgain.style().effect, ActionEffect::Start);
    let options = [
        (Action::Delete, true),
        (Action::AllowOnce, true),
        (Action::CheckLaunch, false),
        (Action::Review, true),
        (Action::SendAgain, true),
    ];
    assert_eq!(Action::primary(&options[..3]), None);
    assert_eq!(Action::primary(&options), Some(Action::Review));
}

// spec[verify ui.glyphs.no-raw-pua]
#[test]
fn emitted_controls_use_named_semantic_glyph_ids_without_private_use_codepoints() {
    let is_pua = |c: char| matches!(c, '\u{E000}'..='\u{F8FF}' | '\u{F0000}'..='\u{10FFFD}');
    for control in Action::ALL {
        let style = control.style();
        assert!(!style.id.chars().any(is_pua));
        assert!(!style.label.chars().any(is_pua));
        assert!(!style.hint.chars().any(is_pua));
        if let Some(glyph) = style.glyph {
            assert!(!glyph.chars().any(is_pua));
            assert!(glyph.starts_with(|c: char| c.is_ascii_lowercase()));
            assert!(glyph.bytes().all(|b| b.is_ascii_alphanumeric()));
        }
    }
}
