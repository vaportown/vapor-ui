// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import XCTest
import VaporUITokens
#if canImport(AppKit)
import AppKit
#endif

final class BadgeTests: XCTestCase {
    // spec[verify ui.glyphs.no-raw-pua]
    func testNamedGlyphsAreDistinctAndAvailable() {
        let pack = VaporBadgeGlyph.all
        XCTAssertEqual(pack.count, 64)
        XCTAssertEqual(Set(pack.map(\.id)).count, pack.count)
        XCTAssertEqual(Set(pack.map(\.symbol)).count, pack.count)
        for glyph in pack {
            XCTAssertTrue(glyph.id.allSatisfy { $0.isASCII && $0.isLowercase })
            #if canImport(AppKit)
            XCTAssertNotNil(NSImage(systemSymbolName: glyph.symbol, accessibilityDescription: nil), glyph.id)
            #endif
        }
    }

    // spec[verify ui.surfaces.shared]
    func testEachDoublingBisectsTheGapsAndPreservesEarlierSlots() {
        for count in [2, 4, 8, 16, 32, 64] {
            let hues = (0..<count).map { VaporBadgeColor(slot: $0, in: .dark).hue }.sorted()
            for i in hues.indices {
                let next = i + 1 < count ? hues[i + 1] : hues[0] + 360
                XCTAssertEqual(next - hues[i], 360 / Double(count), accuracy: 0.0001)
            }
        }
    }

    func testBadgeInkAgainstBothSurfaces() {
        func luminance(_ rgb: UInt32) -> Double {
            func linear(_ value: UInt32) -> Double {
                let c = Double(value & 255) / 255
                return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
            }
            return 0.2126 * linear(rgb >> 16) + 0.7152 * linear(rgb >> 8) + 0.0722 * linear(rgb)
        }
        for appearance in VaporAppearance.allCases {
            let inks = (0..<64).map { VaporBadgeColor(slot: $0, in: appearance).rgb }
            XCTAssertEqual(Set(inks).count, inks.count)
            for role in [VaporColorRole.surfacePanel, .surfaceField] {
                let paper = luminance(role.color(in: appearance).rgb) + 0.05
                for color in inks {
                    let ink = luminance(color) + 0.05
                    let ratio = max(ink, paper) / min(ink, paper)
                    XCTAssertGreaterThanOrEqual(ratio, [.dark, .light].contains(appearance) ? 4.5 : 7)
                }
            }
        }
    }
}
