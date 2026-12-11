// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import Foundation

/// The v1 payload has one root and one optional quote object. Read just that grammar
/// so duplicate keys cannot disappear into a dictionary. JSONDecoder preserves a
/// leading U+FEFF in a string on Apple platforms; JSONSerialization may strip it.
struct SelectionReceiptJSON {
    let bytes: [UInt8]
    var cursor = 0
    private var next: UInt8? { cursor < bytes.count ? bytes[cursor] : nil }

    static func read(_ data: Data) -> [String: Any]? {
        guard !data.isEmpty, data.count <= 8192 else { return nil }
        var reader = Self(bytes: Array(data))
        guard let record = reader.object(quote: false) else { return nil }
        reader.whitespace()
        return reader.next == nil ? record : nil
    }

    private mutating func whitespace() {
        while let b = next, b == 32 || b == 9 || b == 10 || b == 13 { cursor += 1 }
    }

    private mutating func take(_ byte: UInt8) -> Bool {
        whitespace()
        guard next == byte else { return false }
        cursor += 1
        return true
    }

    private mutating func object(quote: Bool) -> [String: Any]? {
        guard take(123) else { return nil }
        var fields: [String: Any] = [:]
        repeat {
            guard let key = string(), fields[key] == nil, take(58) else { return nil }
            switch (quote, key) {
            case (false, "quote"):
                guard let child = object(quote: true) else { return nil }
                fields[key] = child
            case (false, "version"), (false, "revision"), (false, "frame"), (true, "start"), (true, "end"):
                guard let value = integer() else { return nil }
                fields[key] = value
            case (false, "instanceId"), (false, "sourceId"), (false, "snapshotId"), (false, "viewDigest"),
                 (false, "dataDigest"), (false, "selectionDigest"), (false, "viewId"), (false, "ref"),
                 (false, "columnId"), (false, "field"), (true, "exact"), (true, "prefix"), (true, "suffix"):
                guard let value = string() else { return nil }
                fields[key] = value
            default: return nil
            }
            if take(125) { return fields }
        } while take(44)
        return nil
    }

    private mutating func string() -> String? {
        whitespace()
        let start = cursor
        guard take(34) else { return nil }
        while let byte = next {
            cursor += 1
            if byte < 32 { return nil }
            if byte == 34 {
                return try? JSONDecoder().decode(String.self, from: Data(bytes[start..<cursor]))
            }
            if byte == 92 {
                guard next != nil else { return nil }
                cursor += 1
            }
        }
        return nil
    }

    private mutating func integer() -> Int? {
        whitespace()
        let start = cursor
        while let b = next, (48...57).contains(b) || b == 45 || b == 43 || b == 46 || b == 69 || b == 101 { cursor += 1 }
        guard cursor != start else { return nil }
        return try? JSONDecoder().decode(Int.self, from: Data(bytes[start..<cursor]))
    }
}
