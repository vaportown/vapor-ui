// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

//! The compact window header every Vapor desktop app draws its controls in.

use crate::Result;
use serde_json::Value;
use std::fmt::Write;

pub(super) struct Header {
    height: u64,
    buttons_inset: u64,
}

/// The limits are what `VaporWindowChrome.metrics` can report: a title bar of 24 to
/// 64 points, and an inset 12 points past a zoom button that ends between 20 and 140.
pub(super) fn read(doc: &Value) -> Result<Header> {
    let header = &doc["$extensions"]["town.vapor.window"];
    let points = |name: &str, least: u64, most: u64| {
        header[name]
            .as_u64()
            .filter(|n| (least..=most).contains(n))
            .ok_or(format!(
                "window {name} must be a whole number of points from {least} to {most}"
            ))
    };
    Ok(Header {
        height: points("headerHeight", 24, 64)?,
        buttons_inset: points("buttonsInset", 32, 152)?,
    })
}

pub(super) fn bindings(
    header: &Header,
    rs: &mut String,
    ts: &mut String,
    css: &mut String,
    notice: &str,
) -> String {
    let Header {
        height,
        buttons_inset,
    } = header;
    writeln!(rs, "\n/// Points. The window buttons sit inside the inset at the leading edge.\npub const WINDOW_HEADER_HEIGHT: u16 = {height};\npub const WINDOW_BUTTONS_INSET: u16 = {buttons_inset};").unwrap();
    writeln!(ts, "\nexport const vaporWindow = {{ headerHeight: {height}, buttonsInset: {buttons_inset} }} as const;").unwrap();
    writeln!(css, "\n/* The compact window header. The window buttons sit inside the inset at the leading edge. */\n:root {{\n  --vapor-window-header-height: {height}px;\n  --vapor-window-buttons-inset: {buttons_inset}px;\n}}").unwrap();
    format!(
        "{notice}\n/// Points. AppKit can report other values for a window; see `VaporWindowChrome.metrics`.\npublic enum VaporWindowHeader {{\n    public static let height = {height}\n    public static let buttonsInset = {buttons_inset}\n}}\n"
    )
}
