// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

/// Resolves the host's semantic roles in a built-in or userspace panel palette.
public protocol VaporPanelPalette: Sendable {
    func color(_ role: VaporColorRole, in appearance: VaporAppearance) -> VaporColorToken
}
