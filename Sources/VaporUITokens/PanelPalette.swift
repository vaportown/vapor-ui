// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

/// Resolves the host's semantic roles in a built-in or userspace panel palette.
public protocol VaporPanelPalette: Sendable {
    var typography: VaporTypography { get }
    func color(_ role: VaporColorRole, in appearance: VaporAppearance) -> VaporColorToken
}


public extension VaporPanelPalette {
    var typography: VaporTypography { VaporTypography() }
}

/// Each host supplies its current face when the user keeps the default.
public struct VaporTypography: Sendable, Equatable {
    public var ui, reading, code: VaporTypeface

    public init(ui: VaporTypeface = .host, reading: VaporTypeface = .host, code: VaporTypeface = .host) {
        self.ui = ui
        self.reading = reading
        self.code = code
    }
}
