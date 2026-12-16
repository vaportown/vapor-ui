// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import XCTest
@testable import VaporViewport

final class VaporViewportTests: XCTestCase {
    // spec[verify ui.surfaces.shared]
    func testPrefetchWindowDoesNotChasePastSectionsOrRetryByItself() {
        var demand = PageDemand()
        let viewport = CGRect(x: 0, y: 800, width: 100, height: 200)
        func claim(_ id: String, _ y: CGFloat) -> Bool {
            demand.claim(id, marker: CGRect(x: 0, y: y, width: 100, height: 1), viewport: viewport)
        }
        XCTAssertFalse(claim("A", 0))
        XCTAssertFalse(claim("A", 1101))
        XCTAssertFalse(demand.claim("A", marker: .zero, viewport: viewport))
        XCTAssertFalse(demand.claim("A", marker: viewport, viewport: .zero))
        XCTAssertTrue(claim("A", 1099))
        XCTAssertFalse(claim("A", 825))
        XCTAssertFalse(claim("A", 1200))
        XCTAssertFalse(claim("A", 950))
        XCTAssertTrue(claim("B", 950))
    }

    func testScrollThumbClipsAndClampsElasticMovement() throws {
        let bounds = CGRect(x: 0, y: -22, width: 120, height: 100)
        let thumb = try XCTUnwrap(VaporScrollThumb.frame(in: bounds, document: 1500))
        XCTAssertEqual(thumb.maxX, bounds.maxX)
        XCTAssertEqual(thumb.minY, bounds.minY + 4)
        XCTAssertTrue(bounds.contains(thumb))
        let knob = CGRect(x: 0, y: -60, width: 12, height: 64)
        XCTAssertEqual(VaporScrollThumb.frame(in: bounds, knob: knob)?.minY, bounds.minY)
        XCTAssertNil(VaporScrollThumb.frame(in: bounds, document: .infinity))
        XCTAssertNil(VaporScrollThumb.frame(in: bounds, document: 99))
    }
}

#if os(macOS)
import AppKit

@MainActor
private final class FixtureWindow: NSWindow {
    override var canBecomeMain: Bool { false }
    override var canBecomeKey: Bool { false }
}

private final class FixtureDocument: NSView {
    override var isFlipped: Bool { true }
}

final class NativeViewportTests: XCTestCase {
    // spec[verify ui.design.shared-language]
    @MainActor func testChromeReservesWindowButtonsAndViewportStaysAtTheEdge() async throws {
        _ = NSApplication.shared
        let window = FixtureWindow(contentRect: NSRect(x: -4000, y: -4000, width: 420, height: 280),
                                   styleMask: [.titled, .closable, .resizable, .miniaturizable, .fullSizeContentView],
                                   backing: .buffered, defer: false)
        VaporWindowChrome.configure(window, title: "Fixture", background: .black, toolbarID: "Fixture")
        defer { window.close() }
        let scroll = VaporOverlayScrollView(frame: .zero)
        window.contentView = scroll
        XCTAssertTrue(window.titlebarAppearsTransparent)
        XCTAssertEqual(window.titleVisibility, .hidden)
        XCTAssertEqual(window.toolbarStyle, .unifiedCompact)
        XCTAssertEqual(window.titlebarSeparatorStyle, .none)
        for size in [NSSize(width: 420, height: 280), NSSize(width: 1240, height: 720)] {
            window.setContentSize(size)
            scroll.layoutSubtreeIfNeeded()
            let metrics = VaporWindowChrome.metrics(in: window)
            let zoom = try XCTUnwrap(window.standardWindowButton(.zoomButton))
            let button = try XCTUnwrap(zoom.superview).convert(zoom.frame, to: nil)
            XCTAssertGreaterThan(metrics.buttonsInset, button.maxX)
            XCTAssertTrue((24...64).contains(metrics.height))
        }
        scroll.scrollerStyle = .legacy
        XCTAssertEqual(scroll.scrollerStyle, .overlay)
        XCTAssertTrue(scroll.verticalScroller is VaporOverlayScroller)
        XCTAssertTrue(scroll.contentView is VaporGPUClipView)
        XCTAssertFalse(window.isVisible)
    }

    @MainActor func testScrollResizeAndDetachWhileAnUpdateIsPending() async throws {
        _ = NSApplication.shared
        let window = FixtureWindow(contentRect: NSRect(x: -4000, y: -4000, width: 420, height: 200),
                                   styleMask: [.borderless], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        let scroll = VaporOverlayScrollView(frame: .zero)
        window.contentView = scroll
        let document = FixtureDocument(frame: CGRect(x: 0, y: 0, width: 420, height: 3000))
        scroll.documentView = document
        let marker = VaporPageBoundary(frame: CGRect(x: 0, y: 1000, width: 380, height: 24))
        document.addSubview(marker)
        scroll.layoutSubtreeIfNeeded()
        var hits: [Int] = []
        marker.update(id: 1) { hits.append(1) }
        let flush = { @MainActor in await Task { @MainActor in }.value }
        await flush()
        XCTAssertEqual(hits, [])
        scroll.contentView.scroll(to: CGPoint(x: 0, y: 740))
        await flush()
        XCTAssertEqual(hits, [1])
        marker.update(id: 1) { hits.append(1) }
        marker.setFrameOrigin(CGPoint(x: 0, y: 980))
        await flush()
        XCTAssertEqual(hits, [1])
        marker.setFrameOrigin(CGPoint(x: 0, y: 1300))
        marker.update(id: 2) { hits.append(2) }
        await flush()
        XCTAssertEqual(hits, [1])
        window.setContentSize(CGSize(width: 420, height: 420))
        scroll.layoutSubtreeIfNeeded()
        await flush()
        XCTAssertEqual(hits, [1, 2])
        marker.update(id: 3) { hits.append(3) }
        marker.update(id: nil) {}
        await flush()
        marker.update(id: 4) { hits.append(4) }
        marker.removeFromSuperview()
        await flush()
        XCTAssertEqual(hits, [1, 2])
        document.addSubview(marker)
        await flush()
        XCTAssertEqual(hits, [1, 2, 4])
        XCTAssertNil(marker.hitTest(.zero))
        XCTAssertFalse(window.isVisible)
    }
}
#endif
