// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
#![no_std]

#[rustfmt::skip]
mod generated;
pub use generated::{
    Action, ActionEffect, ActionStyle, Appearance, Color, PaletteFamily, Placement, Presentation,
    Role, Typeface, WINDOW_BUTTONS_INSET, WINDOW_HEADER_HEIGHT,
};

impl Role {
    // spec[impl ui.chip.palette-roles]
    /// The persisted slot number stored with a project. An unknown slot has no swatch.
    pub const fn project(slot: u8) -> Option<Self> {
        match slot {
            1 => Some(Self::ProjectSlot1),
            2 => Some(Self::ProjectSlot2),
            3 => Some(Self::ProjectSlot3),
            4 => Some(Self::ProjectSlot4),
            5 => Some(Self::ProjectSlot5),
            6 => Some(Self::ProjectSlot6),
            7 => Some(Self::ProjectSlot7),
            8 => Some(Self::ProjectSlot8),
            _ => None,
        }
    }
}

/// Preferences for graphical text. A terminal renderer leaves its terminal's typeface intact.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Typography {
    pub ui: Typeface,
    pub reading: Typeface,
    pub code: Typeface,
}

/// A palette supplied by Vapor or a userspace library.
pub trait PanelPalette {
    fn color(&self, appearance: Appearance, role: Role) -> Color;
    fn typography(&self) -> Typography {
        Typography::default()
    }
}

impl PanelPalette for PaletteFamily {
    fn typography(&self) -> Typography {
        (*self).typography()
    }
    fn color(&self, appearance: Appearance, role: Role) -> Color {
        (*self).color(appearance, role)
    }
}
