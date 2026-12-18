// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

#if os(macOS)
import AppKit

/// An empty compact toolbar centers the window buttons over the app's own controls.
/// spec[impl ui.design.shared-language]
@MainActor
public enum VaporWindowChrome {
    public struct Metrics: Equatable, Sendable {
        public var height = CGFloat(VaporWindowHeader.height)
        public var buttonsInset = CGFloat(VaporWindowHeader.buttonsInset)
        public init() {}
    }

    public static func configure(_ window: NSWindow, title: String, background: NSColor,
                                 toolbarID: NSToolbar.Identifier) {
        window.title = title
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.backgroundColor = background
        window.isReleasedWhenClosed = false
        window.isMovableByWindowBackground = false
        window.tabbingMode = .disallowed
        window.collectionBehavior = [.fullScreenPrimary]
        let toolbar = NSToolbar(identifier: toolbarID)
        toolbar.displayMode = .iconOnly
        toolbar.allowsUserCustomization = false
        window.toolbar = toolbar
        window.toolbarStyle = .unifiedCompact
        window.titlebarSeparatorStyle = .none
    }

    /// Measure after installing a full-size content view. Keep room for the
    /// buttons during transitions where AppKit reports a zero-sized title bar.
    public static func metrics(in window: NSWindow) -> Metrics {
        var result = Metrics()
        let titlebar = window.frame.height - window.contentLayoutRect.height
        if (24...64).contains(titlebar) { result.height = titlebar.rounded() }
        if let zoom = window.standardWindowButton(.zoomButton), let host = zoom.superview {
            let frame = host.convert(zoom.frame, to: nil)
            if frame.maxX > 20, frame.maxX < 140 { result.buttonsInset = (frame.maxX + 12).rounded() }
        }
        return result
    }
}
#endif
