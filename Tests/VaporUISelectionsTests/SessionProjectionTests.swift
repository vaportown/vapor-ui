// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import Foundation
import VaporUISelections
import XCTest

final class SessionProjectionTests: XCTestCase {
    typealias Projection = VaporSessionProjection

    private func object(_ data: Data) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func projection(instance: String = "personal-3f1", source: String = "demo-host",
                            snapshot: String = "snapshot-52", title: String = "Café / café",
                            project: String = "Cafe\u{301}") throws -> Projection {
        try .init(viewID: "sessions", revision: 7, title: title,
                  columns: [.init(id: "session-name", field: .name, label: "Name “α”"),
                            .init(id: "session-project", field: .project, label: "Project")],
                  rows: [.init(id: "reader", cells: ["A🪶読B", project]),
                         .init(id: "chart", cells: ["A \"quoted\" \\ name", "Field/Forum"])],
                  scope: .init(instanceID: instance, sourceID: source, snapshotID: snapshot, frame: 2))
    }

    func testFrozenBrowserReceiptMatchesSwiftAndEveryHash() throws {
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        let vector = try object(Data(contentsOf: root.appendingPathComponent("fixtures/selection-receipt-v1.json")))
        let receipt = try XCTUnwrap(vector["receipt"] as? [String: Any])
        let projection = try projection()
        let made = try XCTUnwrap(projection.capture(ref: "session/reader", columnID: "session-name", scalarRange: 1..<3))
        let expected = try JSONSerialization.data(withJSONObject: receipt, options: [.sortedKeys, .withoutEscapingSlashes])
        XCTAssertEqual(made.receipt, expected)
        XCTAssertEqual(projection.resolve(receipt)?.receipt, expected)
        XCTAssertEqual(made.text, "🪶読")
        XCTAssertEqual(made.scalarRange, 1..<3)
    }

    func testReopenVerifiesScopeDataAndExactScalarSpelling() throws {
        let basis = try projection()
        let captured = try XCTUnwrap(basis.capture(ref: "session/reader", columnID: "session-project", scalarRange: 0..<5))
        var record = try object(captured.receipt)
        for other in [try projection(instance: "another"), try projection(source: "elsewhere"),
                      try projection(snapshot: "later"), try projection(title: "Sessions"),
                      try projection(project: "Café")] {
            XCTAssertNil(other.resolve(record))
        }
        var quote = try XCTUnwrap(record["quote"] as? [String: Any])
        quote["exact"] = "Café"
        record["quote"] = quote
        XCTAssertNil(basis.resolve(record))
        XCTAssertNil(basis.capture(ref: "session/reader", columnID: "session-project", scalarRange: 0..<6))
        XCTAssertNil(basis.capture(ref: "session/reader", columnID: "session-status"))
    }

    func testUngroundedLegacyCoordinatesInvalidNumbersAndUnknownKeysAreRejected() throws {
        let projection = try projection()
        let valid = try object(XCTUnwrap(projection.capture(ref: "session/chart", columnID: "session-name")).receipt)
        XCTAssertNotNil(projection.resolve(valid))
        XCTAssertNil(projection.resolve(["viewId": "sessions", "ref": "session/chart"]))
        for (key, value): (String, Any) in [("version", true), ("extra", 1), ("quote", NSNull()),
                                ("field", "status"), ("selectionDigest", String(repeating: "0", count: 64))] {
            var changed = valid
            changed[key] = value
            XCTAssertNil(projection.resolve(changed))
        }
    }

    func testOnlyBoundedFlatDisplayedValuesAndUnambiguousRowsEnterReceipt() throws {
        let name = Projection.Column(id: "a", field: .name, label: "Name")
        let alias = Projection.Column(id: "b", field: .name, label: "Alias")
        let scope = Projection.Scope(instanceID: "window", sourceID: "host", snapshotID: "frame", frame: 1)
        func make(_ columns: [Projection.Column], _ rows: [Projection.Row]) throws -> Projection {
            try .init(viewID: "sessions", revision: 1, title: "Sessions", columns: columns, rows: rows, scope: scope)
        }
        let row = Projection.Row(id: "one", cells: ["a\n\u{202E}b"])
        let made = try make([name], [row])
        XCTAssertEqual(made.capture(ref: "session/one", columnID: "a")?.text, "a  b")
        XCTAssertThrowsError(try make([name], Array(repeating: row, count: 257)))
        XCTAssertThrowsError(try make([name], [row, row]))
        XCTAssertThrowsError(try make([name], [.init(id: "session/one", cells: ["x"])]))
        XCTAssertThrowsError(try make([name], [.init(id: "one", cells: [String(repeating: "🪶", count: 257)])]))
        XCTAssertThrowsError(try make([name, alias], [.init(id: "one", cells: ["é", "e\u{301}"])]))
        XCTAssertThrowsError(try make([name, name], []))
    }
}
