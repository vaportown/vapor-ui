// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import Foundation

/// Keep the content inset inside the viewport so the scroller can reach its edge.
/// spec[impl ui.surfaces.shared]
public enum VaporPageMargin: CGFloat {
    case compact = 12
    case regular = 16
}

/// The thumb sits inside the viewport. A larger native hit target can surround it.
public enum VaporScrollThumb {
    public static func frame(in bounds: CGRect, knob: CGRect) -> CGRect? {
        guard bounds.width >= 4, knob.height > 4, !knob.isEmpty else { return nil }
        let rail = CGRect(x: bounds.maxX - 4, y: knob.minY + 2, width: 4, height: knob.height - 4)
        let clipped = rail.intersection(bounds)
        return clipped.isEmpty ? nil : clipped
    }

    public static func frame(in bounds: CGRect, document: CGFloat) -> CGRect? {
        let height = bounds.height
        guard bounds.width >= 4, height > 8, document.isFinite, document > height + 2 else { return nil }
        let track = height - 8
        let thumb = min(track, max(20, height / document * track))
        let progress = min(1, max(0, bounds.minY / (document - height)))
        return CGRect(x: bounds.maxX - 4, y: bounds.minY + 4 + progress * (track - thumb), width: 4, height: thumb)
    }
}

/// A section can share its viewport with other sections. Do not keep loading
/// the first section while the person reads another one farther down.
struct PageDemand {
    private var requested: AnyHashable?

    mutating func claim(_ id: AnyHashable, marker: CGRect, viewport: CGRect) -> Bool {
        guard requested != id, !viewport.isEmpty, !marker.isEmpty,
              marker.intersects(viewport.insetBy(dx: 0, dy: -viewport.height / 2)) else { return false }
        requested = id
        return true
    }
}
