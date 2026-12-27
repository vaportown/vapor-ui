// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import Foundation

/// Save the semantic name. Each native client can resolve it in its own icon set.
/// spec[impl ui.glyphs.no-raw-pua]
public struct VaporBadgeGlyph: Sendable, Equatable {
    public let id: String
    public let symbol: String

    private init(_ id: String, _ symbol: String) {
        self.id = id
        self.symbol = symbol
    }

    public static let all: [Self] = [
        .init("person", "person.fill"), .init("work", "briefcase.fill"),
        .init("home", "house.fill"), .init("team", "person.2.fill"),
        .init("code", "chevron.left.forwardslash.chevron.right"), .init("chart", "chart.bar.fill"),
        .init("design", "paintpalette.fill"), .init("lab", "flask.fill"),
        .init("globe", "globe"), .init("cloud", "cloud.fill"),
        .init("terminal", "terminal.fill"), .init("server", "server.rack"),
        .init("branch", "arrow.triangle.branch"), .init("package", "shippingbox.fill"),
        .init("bug", "ladybug.fill"), .init("chip", "cpu.fill"),
        .init("search", "magnifyingglass"), .init("book", "book.fill"),
        .init("folder", "folder.fill"), .init("document", "doc.text.fill"),
        .init("notes", "note.text"), .init("pen", "pencil"),
        .init("calendar", "calendar"), .init("bookmark", "bookmark.fill"),
        .init("chat", "bubble.left.fill"), .init("mail", "envelope.fill"),
        .init("phone", "phone.fill"), .init("news", "newspaper.fill"),
        .init("broadcast", "antenna.radiowaves.left.and.right"), .init("megaphone", "megaphone.fill"),
        .init("camera", "camera.fill"), .init("music", "music.note"),
        .init("shop", "bag.fill"), .init("cart", "cart.fill"),
        .init("card", "creditcard.fill"), .init("bank", "building.columns.fill"),
        .init("building", "building.2.fill"), .init("key", "key.fill"),
        .init("shield", "shield.fill"), .init("lock", "lock.fill"),
        .init("map", "map.fill"), .init("pin", "mappin"),
        .init("plane", "airplane"), .init("car", "car.fill"),
        .init("bike", "bicycle"), .init("boat", "sailboat.fill"),
        .init("mountain", "mountain.2.fill"), .init("compass", "location.north.fill"),
        .init("sun", "sun.max.fill"), .init("moon", "moon.fill"),
        .init("star", "star.fill"), .init("sparkles", "sparkles"),
        .init("bolt", "bolt.fill"), .init("fire", "flame.fill"),
        .init("water", "drop.fill"), .init("snow", "snowflake"),
        .init("leaf", "leaf.fill"), .init("tree", "tree.fill"),
        .init("paw", "pawprint.fill"), .init("bird", "bird.fill"),
        .init("heart", "heart.fill"), .init("game", "gamecontroller.fill"),
        .init("gift", "gift.fill"), .init("flag", "flag.fill"),
    ]
}

/// Allocate slots once per identity. Each new hue splits a largest remaining
/// gap in OKLCH. Inserting a badge never changes the earlier assignments.
/// This scale is independent of the persisted project slots and status roles.
/// spec[impl ui.surfaces.shared]
public struct VaporBadgeColor: Equatable, Sendable {
    public let hue: Double
    public let rgb: UInt32

    public init(slot: Int, in appearance: VaporAppearance) {
        var n = max(0, slot)
        var degrees = 252.0
        var step = 180.0
        while n > 0 {
            if n & 1 == 1 { degrees += step }
            n >>= 1
            step /= 2
        }
        hue = degrees.truncatingRemainder(dividingBy: 360)
        let lightness: Double
        switch appearance {
        case .dark: lightness = 0.79
        case .darkContrast: lightness = 0.88
        case .light: lightness = 0.44
        case .lightContrast: lightness = 0.34
        }
        let angle = hue * .pi / 180
        let x = cos(angle), y = sin(angle)
        // Reduce chroma at the sRGB boundary, preserving hue and lightness.
        var low = 0.0, high = 0.13
        for _ in 0..<9 {
            let mid = (low + high) / 2
            let channels = Self.linear(lightness, mid * x, mid * y)
            if channels.allSatisfy({ (0...1).contains($0) }) { low = mid } else { high = mid }
        }
        rgb = Self.linear(lightness, low * x, low * y).reduce(UInt32(0)) { value, c in
            let gamma = c <= 0.0031308 ? 12.92 * c : 1.055 * pow(c, 1 / 2.4) - 0.055
            return (value << 8) | UInt32((gamma * 255).rounded())
        }
    }

    // OKLab to linear sRGB, https://bottosson.github.io/posts/oklab/
    private static func linear(_ lightness: Double, _ a: Double, _ b: Double) -> [Double] {
        func cube(_ x: Double) -> Double { x * x * x }
        let l = cube(lightness + 0.3963377774 * a + 0.2158037573 * b)
        let m = cube(lightness - 0.1055613458 * a - 0.0638541728 * b)
        let s = cube(lightness - 0.0894841775 * a - 1.2914855480 * b)
        return [
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
        ]
    }
}
