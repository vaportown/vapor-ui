// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import Foundation
import XCTest
import VaporUITokens

final class MobileHapticsTests: XCTestCase {
    // spec[verify ui.seam.data]
    func testMobileRolesAndSilenceRules() throws {
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
        let fixture = try String(contentsOf: root.appendingPathComponent("fixtures/mobile-haptics-v1.tsv"), encoding: .utf8)
        let rows = fixture.split(separator: "\n")
        XCTAssertEqual(rows.first, "event\tios\tandroid28\tandroid30\tandroid34")
        var expected = Set(VaporHapticEvent.allCases)
        for row in rows.dropFirst() {
            let fields = row.split(separator: "\t")
            XCTAssertEqual(fields.count, 5)
            guard fields.count == 5 else { continue }
            let event = try XCTUnwrap(VaporHapticEvent(rawValue: String(fields[0])))
            XCTAssertNotNil(expected.remove(event))
            let pattern = try XCTUnwrap(VaporHapticPolicy.Pattern(rawValue: String(fields[1])))
            for mask in 0..<16 {
                let enabled = mask & 1 != 0, active = mask & 2 != 0
                let recording = mask & 4 != 0, supported = mask & 8 != 0
                let policy = VaporHapticPolicy(enabled: enabled, active: active, recording: recording, supported: supported)
                let shouldPlay = enabled && active && !recording && supported
                XCTAssertEqual(policy.canPlay, shouldPlay)
                XCTAssertEqual(policy.pattern(for: event), shouldPlay ? pattern : nil)
            }
        }
        XCTAssertTrue(expected.isEmpty)
    }

    func testSelectionOnlyMarksAChangeBetweenValues() {
        XCTAssertEqual(VaporHapticEvent.selection(from: "a", to: "b"), .selectionChanged)
        XCTAssertNil(VaporHapticEvent.selection(from: "a", to: "a"))
        XCTAssertNil(VaporHapticEvent.selection(from: nil, to: "a"))
        XCTAssertNil(VaporHapticEvent.selection(from: "b", to: nil))
    }
}
