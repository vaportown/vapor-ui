// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import CoreFoundation
import CVaporSelectionDigest
import Foundation

/// The caller supplies a currently authorized view and only the cells it may display.
/// Preparing a projection binds both ordered tuples once for all selections in this snapshot.
public struct VaporSessionProjection: Sendable {
    public enum Field: String, Sendable { case name, status, project }

    public struct Column: Sendable {
        public let id: String
        public let field: Field
        public let label: String

        public init(id: String, field: Field, label: String) {
            self.id = id
            self.field = field
            self.label = label
        }
    }

    public struct Row: Sendable {
        public let id: String
        public let cells: [String]
        /// Cells are in the same order as the view's columns. An omitted field never enters this API.
        public init(id: String, cells: [String]) { self.id = id; self.cells = cells }
    }

    public struct Scope: Sendable {
        public let instanceID, sourceID, snapshotID: String
        public let frame: Int

        public init(instanceID: String, sourceID: String, snapshotID: String, frame: Int) {
            self.instanceID = instanceID
            self.sourceID = sourceID
            self.snapshotID = snapshotID
            self.frame = frame
        }
    }

    public struct Selection: Sendable {
        public let ref, columnID, text: String
        public let field: Field
        public let scalarRange: Range<Int>?
        /// Version 1 JSON, interoperable with web/session-projection.mjs.
        public let receipt: Data
    }

    public enum Invalid: Error { case view, rows, scope, digest }

    private let scope: Scope
    private let viewID: String
    private let revision: Int
    private let columns: [Column]
    private let cellsByRef: [String: [String]]
    private let viewDigest, dataDigest: String
    private static let safeInteger = 9_007_199_254_740_991

    public init(viewID: String, revision: Int, title: String, columns: [Column], rows: [Row], scope: Scope) throws {
        guard Self.identifier(viewID), (1...Self.safeInteger).contains(revision), Self.label(title),
              (1...16).contains(columns.count), Set(columns.map(\.id)).count == columns.count,
              columns.allSatisfy({ Self.identifier($0.id) && Self.label($0.label) }) else { throw Invalid.view }
        guard (0...Self.safeInteger).contains(scope.frame),
              [scope.instanceID, scope.sourceID, scope.snapshotID].allSatisfy(Self.scopeID) else { throw Invalid.scope }
        guard rows.count <= 256 else { throw Invalid.rows }

        var byRef: [String: [String]] = [:]
        var ordered: [[Any]] = []
        for row in rows {
            guard Self.identifier(row.id), row.cells.count == columns.count else { throw Invalid.rows }
            let ref = "session/" + row.id
            guard byRef[ref] == nil else { throw Invalid.rows }
            var fields: [Field: String] = [:]
            var cells: [String] = []
            for (column, value) in zip(columns, row.cells) {
                guard value.utf16.prefix(513).count <= 512 else { throw Invalid.rows }
                let text = String(String.UnicodeScalarView(value.unicodeScalars.map { Self.control($0) ? " " : $0 }))
                if let previous = fields[column.field], !previous.utf8.elementsEqual(text.utf8) { throw Invalid.rows }
                fields[column.field] = text
                cells.append(text)
            }
            byRef[ref] = cells
            ordered.append([ref, cells])
        }
        self.scope = scope
        self.viewID = viewID
        self.revision = revision
        self.columns = columns
        cellsByRef = byRef
        viewDigest = try Self.digest(["vapor.session-view.v1", 1, viewID, revision, "sessions.list", title,
                                      columns.map { [$0.id, $0.field.rawValue, $0.label] }])
        dataDigest = try Self.digest(["vapor.session-rows.v1", ordered])
    }

    /// Offsets count Unicode scalars. A nil range selects the entire cell.
    public func capture(ref: String, columnID: String, scalarRange: Range<Int>? = nil) -> Selection? {
        guard let cells = cellsByRef[ref], let index = columns.firstIndex(where: { $0.id == columnID }) else { return nil }
        let column = columns[index], cell = cells[index]
        var record: [String: Any] = ["version": 1, "instanceId": scope.instanceID, "sourceId": scope.sourceID,
            "snapshotId": scope.snapshotID, "viewDigest": viewDigest, "dataDigest": dataDigest, "viewId": viewID,
            "revision": revision, "frame": scope.frame, "ref": ref, "columnId": columnID, "field": column.field.rawValue]
        var offsets: Any = NSNull()
        var selected = cell
        if let range = scalarRange {
            let points = Array(cell.unicodeScalars)
            guard range.lowerBound >= 0, !range.isEmpty, range.upperBound <= points.count else { return nil }
            func slice(_ r: Range<Int>) -> String { String(String.UnicodeScalarView(points[r])) }
            selected = slice(range)
            record["quote"] = ["start": range.lowerBound, "end": range.upperBound, "exact": selected,
                               "prefix": slice(max(0, range.lowerBound - 16)..<range.lowerBound),
                               "suffix": slice(range.upperBound..<min(points.count, range.upperBound + 16))]
            offsets = [range.lowerBound, range.upperBound]
        }
        guard let proof = try? Self.digest(["vapor.session-selection.v1", scope.instanceID, scope.sourceID,
            scope.snapshotID, scope.frame, viewDigest, dataDigest, ref, columnID, offsets]) else { return nil }
        record["selectionDigest"] = proof
        guard let wire = try? JSONSerialization.data(withJSONObject: record, options: [.sortedKeys, .withoutEscapingSlashes]) else { return nil }
        return Selection(ref: ref, columnID: columnID, text: selected, field: column.field, scalarRange: scalarRange, receipt: wire)
    }

    /// Decode a bounded v1 receipt without losing duplicate keys or leading Unicode scalars.
    public func resolve(_ receipt: Data) -> Selection? {
        guard let record = SelectionReceiptJSON.read(receipt) else { return nil }
        return resolve(record)
    }

    /// Resolve an already parsed JSON object against this authorized projection. A wire reader
    /// should reject duplicate keys before parsing. Return freshly derived text only.
    public func resolve(_ record: [String: Any]) -> Selection? {
        let quote = record["quote"] as? [String: Any]
        let hasQuote = record["quote"] != nil
        guard record.count == (hasQuote ? 14 : 13), !hasQuote || quote?.count == 5,
              Self.integer(record["version"]) == 1, Self.integer(record["revision"]) == revision,
              Self.integer(record["frame"]) == scope.frame,
              record["instanceId"] as? String == scope.instanceID, record["sourceId"] as? String == scope.sourceID,
              record["snapshotId"] as? String == scope.snapshotID, record["viewId"] as? String == viewID,
              record["viewDigest"] as? String == viewDigest, record["dataDigest"] as? String == dataDigest,
              let ref = record["ref"] as? String, ref.utf8.prefix(73).count <= 72,
              let id = record["columnId"] as? String, Self.identifier(id),
              let proof = record["selectionDigest"] as? String, proof.utf8.prefix(65).count == 64 else { return nil }
        var range: Range<Int>?
        if let quote {
            guard let start = Self.integer(quote["start"]), let end = Self.integer(quote["end"]),
                  start >= 0, start < end, end <= 512,
                  ["exact", "prefix", "suffix"].allSatisfy({ key in
                      guard let text = quote[key] as? String else { return false }
                      return text.utf16.prefix(513).count <= 512
                  }) else { return nil }
            range = start..<end
        }
        guard let fresh = capture(ref: ref, columnID: id, scalarRange: range),
              record["field"] as? String == fresh.field.rawValue,
              let wire = try? JSONSerialization.data(withJSONObject: record, options: [.sortedKeys, .withoutEscapingSlashes]),
              wire == fresh.receipt else { return nil }
        return fresh
    }

    private static func integer(_ value: Any?) -> Int? {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
              let int = Int(exactly: number.doubleValue), (0...safeInteger).contains(int) else { return nil }
        return int
    }

    private static func control(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar.value {
        case 0...31, 127...159, 0x61c, 0x200e...0x200f, 0x2028...0x202e, 0x2066...0x206f: true
        default: false
        }
    }

    private static func identifier(_ id: String) -> Bool {
        guard let first = id.utf8.first, (97...122).contains(first), id.utf8.prefix(65).count <= 64 else { return false }
        return id.utf8.allSatisfy { (97...122).contains($0) || (48...57).contains($0) || $0 == 45 }
    }

    private static func scopeID(_ id: String) -> Bool {
        !id.isEmpty && id.utf8.prefix(129).count <= 128 && id.utf8.allSatisfy {
            (65...90).contains($0) || (97...122).contains($0) || (48...57).contains($0) || [45, 46, 58, 95].contains($0)
        }
    }

    private static func label(_ text: String) -> Bool {
        text.utf16.prefix(97).count <= 96 && !text.unicodeScalars.contains(where: control) &&
        text.unicodeScalars.contains { !$0.properties.isWhitespace && $0.value != 0xfeff }
    }

    private static func digest(_ tuple: [Any]) throws -> String {
        let bytes = try JSONSerialization.data(withJSONObject: tuple, options: [.withoutEscapingSlashes])
        var digest = [UInt8](repeating: 0, count: 32)
        let ok = bytes.withUnsafeBytes { vapor_selection_sha256($0.bindMemory(to: UInt8.self).baseAddress, $0.count, &digest) }
        guard ok == 1 else { throw Invalid.digest }
        return digest.map { String(format: "%02x", $0) }.joined()
    }
}
