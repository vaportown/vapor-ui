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
        guard let face = bundledFont else { return nil }
        let available = installedTypefaces.withLock { installed in
            if let cached = installed[face.resource] { return cached }
            guard let url = Bundle.module.url(forResource: face.resource, withExtension: "otf", subdirectory: "Plex") else { return false }
            // Another window may have registered this file. Check the resolved face in either case.
            _ = CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            let current = CTFontCreateWithName(face.postScriptName as CFString, 13, nil)
            let source = CTFontCopyAttribute(current, kCTFontURLAttribute) as? URL
            let matches = CTFontCopyPostScriptName(current) as String == face.postScriptName
                && source?.standardizedFileURL == url.standardizedFileURL
            installed[face.resource] = matches
            return matches
        }
        return available ? face.postScriptName : nil
    }
}
#endif
