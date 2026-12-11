// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

#if SWIFT_PACKAGE && canImport(SwiftUI) && canImport(CoreText)
import CoreText
import Foundation
import os
import SwiftUI

private let installedTypefaces = OSAllocatedUnfairLock(initialState: [String: Bool]())

public extension VaporTypeface {
    /// The selected face follows Dynamic Type. The host supplies its own exact fallback font.
    func font(size: CGFloat, relativeTo style: Font.TextStyle, inheriting host: Font) -> Font {
        guard let name = registeredPostScriptName else { return host }
        return .custom(name, size: size, relativeTo: style)
    }

    /// Registration is process-local. No font is installed for other applications.
    var registeredPostScriptName: String? {
        guard let name = postScriptName else { return nil }
        let available = installedTypefaces.withLock { installed in
            if let cached = installed[name] { return cached }
            guard let url = Bundle.module.url(forResource: name, withExtension: "otf", subdirectory: "Plex") else { return false }
            // A host can already have registered this bundle's face for another window.
            if !CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil) {
                let current = CTFontCreateWithName(name as CFString, 13, nil)
                let source = CTFontCopyAttribute(current, kCTFontURLAttribute) as? URL
                let matches = CTFontCopyPostScriptName(current) as String == name && source?.standardizedFileURL == url.standardizedFileURL
                installed[name] = matches
                return matches
            }
            installed[name] = true
            return true
        }
        return available ? name : nil
    }
}
#endif
