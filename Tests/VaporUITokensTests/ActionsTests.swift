// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import Foundation
import XCTest
import VaporUITokens

final class ActionsTests: XCTestCase {
    // spec[verify ui.button.effect]
    // spec[verify ui.button.icon]
    // spec[verify ui.button.group-label]
    func testControlsMatchTheSharedNamesAndPlacements() throws {
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
        let text = try String(contentsOf: root.appendingPathComponent("fixtures/actions.tsv"), encoding: .utf8)
        var remaining = Set(VaporAction.allCases)
        for row in text.split(separator: "\n").dropFirst() {
            let fields = row.split(separator: "\t").map(String.init)
            guard fields.count == 9 else { return XCTFail("Unexpected action fields") }
            let action = try XCTUnwrap(VaporAction(rawValue: fields[0]))
            XCTAssertNotNil(remaining.remove(action))
            let style = action.style
            XCTAssertEqual(style.label, fields[1])
            XCTAssertFalse(style.hint.isEmpty)
            XCTAssertEqual(style.effect.rawValue, fields[2])
            XCTAssertEqual(style.glyph ?? "-", fields[3])
            XCTAssertEqual(style.canEmphasize, fields[4] == "true")
            XCTAssertEqual(VaporActionPlacement.allCases.map { style.presentation(at: $0).rawValue }, Array(fields.dropFirst(5)))
        }
        XCTAssertTrue(remaining.isEmpty)
    }

    // spec[verify ui.action.primary]
    // spec[verify ui.action.check-before-repeat]
    func testOnlyAnAvailableCandidateCanBePrimary() {
        XCTAssertNil(VaporAction.primary([(.delete, true), (.allowOnce, true), (.checkLaunch, false)]))
        XCTAssertEqual(VaporAction.primary([(.checkLaunch, true), (.editDraft, true)]), .checkLaunch)
        XCTAssertEqual(VaporAction.checkLaunch.style.effect, .inspect)
        XCTAssertEqual(VaporAction.sendAgain.style.effect, .start)
    }
}
