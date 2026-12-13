// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

#if canImport(CoreText)
import CoreText
#endif
import Foundation
import XCTest
import VaporUITokens

final class ColorsTests: XCTestCase {
    func testTypefaceDefaultsAndNativeResources() throws {
        for palette in VaporPalette.allCases {
            XCTAssertEqual(palette.typography, VaporTypography())
        }
        #if canImport(CoreText) && canImport(SwiftUI)
        XCTAssertNil(VaporTypeface.host.registeredPostScriptName)
        for face in [VaporTypeface.plexSans, .plexSerif, .plexMono] {
            let name = try XCTUnwrap(face.registeredPostScriptName)
            XCTAssertEqual(name, face.postScriptName)
            XCTAssertEqual(face.registeredPostScriptName, name)
            // Core Text returns a fallback font for an unknown PostScript name.
            let font = CTFontCreateWithName(name as CFString, 13, nil)
            XCTAssertEqual(CTFontCopyPostScriptName(font) as String, name)
        }
        #endif
    }

    func testPaletteColorsPreserveStatusAndIncreasedContrast() {
        XCTAssertEqual(VaporPalette.linen.color(.surfaceField, in: .light).rgb, 0xeee2cf)
        XCTAssertEqual(VaporPalette.fjord.color(.surfaceField, in: .dark).index256, 233)
        for palette in VaporPalette.allCases {
            for mode in VaporAppearance.allCases {
                for role in VaporColorRole.allCases where
                    mode == .lightContrast || mode == .darkContrast ||
                    !(role.rawValue.hasPrefix("surface.") || role.rawValue.hasPrefix("ink.")) {
                    XCTAssertEqual(palette.color(role, in: mode), role.color(in: mode))
                }
            }
        }
    }

    func testAllAppearanceAndTerminalColorsMatchTheSharedFixture() throws {
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
        let fixture = try String(contentsOf: root.appendingPathComponent("fixtures/colors.tsv"), encoding: .utf8)
        var pairs = Set<String>()
        for line in fixture.split(separator: "\n").dropFirst() {
            let fields = line.split(separator: "\t").map(String.init)
            XCTAssertEqual(fields.count, 5)
            guard fields.count == 5 else { continue }
            let mode = try XCTUnwrap(VaporAppearance(rawValue: fields[0]))
            let role = try XCTUnwrap(VaporColorRole(rawValue: fields[1]))
            let color = role.color(in: mode)
            XCTAssertEqual(String(format: "#%06x", color.rgb), fields[2])
            XCTAssertEqual(String(color.index256), fields[3])
            XCTAssertEqual(color.ansi16, fields[4])
            #if canImport(CoreGraphics)
            let components = try XCTUnwrap(color.cgColor.components)
            let rgb = components.prefix(3).map { String(format: "%02x", Int(($0 * 255).rounded())) }.joined()
            XCTAssertEqual("#" + rgb, fields[2])
            XCTAssertEqual(components.last, 1)
            #endif
            XCTAssertTrue(pairs.insert(fields[0] + "." + fields[1]).inserted)
        }
        XCTAssertEqual(pairs.count, VaporAppearance.allCases.count * VaporColorRole.allCases.count)
        for slot in 1...8 {
            XCTAssertEqual(VaporColorRole.project(slot: slot)?.rawValue, "project.slot\(slot)")
        }
        XCTAssertNil(VaporColorRole.project(slot: -1))
        XCTAssertNil(VaporColorRole.project(slot: 0))
        XCTAssertNil(VaporColorRole.project(slot: 9))
    }
}
