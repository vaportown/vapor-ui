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

    func testInteriorByteOrderMarkHasTheLiteralECMAScriptUTF8Preimage() throws {
        let projection = try Projection(viewID: "sessions", revision: 1, title: "A\u{feff}Title",
            columns: [.init(id: "name", field: .name, label: "Name")],
            rows: [.init(id: "a", cells: ["A\u{feff}e\u{301}🦋Z"])],
            scope: .init(instanceID: "w", sourceID: "h", snapshotID: "s", frame: 0))
        let capture = try XCTUnwrap(projection.capture(ref: "session/a", columnID: "name", scalarRange: 1..<5))
        let actual = try object(capture.receipt)
        XCTAssertEqual(actual["viewDigest"] as? String, "f46c88847e770698810eb8ada50584ac5c4187f1230937f1e804a1b67aa2dfc4")
        XCTAssertEqual(actual["dataDigest"] as? String, "143bc22aba32de27260ff483f3ab164af2223a7f2f6f0b47f103c507d5443f3d")
        XCTAssertEqual(actual["selectionDigest"] as? String, "8cfa6b09f48a661584a224f56b0cace25e2a620160c09d4cc88b84ad2c741e9d")
        XCTAssertEqual(projection.resolve(capture.receipt)?.text.unicodeScalars.map(\.value), [0xfeff, 0x65, 0x301, 0x1f98b])
        let encoded = try XCTUnwrap(String(data: capture.receipt, encoding: .utf8))
        for modified in [encoded + "x", encoded.replacingOccurrences(of: "\"version\":1", with: #""version":1,"\u0076ersion":1"#),
                         encoded.replacingOccurrences(of: "\"version\":1", with: "\"version\":true"),
                         encoded.replacingOccurrences(of: "}", with: ",}"),
                         encoded.replacingOccurrences(of: "\"start\":1", with: "\"start\":1,\"start\":1")] {
            XCTAssertNil(projection.resolve(Data(modified.utf8)))
        }
        XCTAssertNil(projection.resolve(Data(repeating: 32, count: 8193)))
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
