// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

#if os(macOS)
import AppKit

/// Flipped `NSClipView` with GPU-backed layer compositing (`layerContentsRedrawPolicy = .onSetNeedsDisplay`)
/// so the compositor can reuse existing layers while scrolling on ProMotion displays.
public final class VaporGPUClipView: NSClipView {
    override public var isFlipped: Bool { true }
    public var wheelTargetsViewport = false
    public var hasNestedScroll = false

    // spec[impl session.grid.scale]
    // A document with no nested scroll areas has one wheel target. Leave the
    // gesture, momentum, and elastic edges to the enclosing NSScrollView.
    public override func hitTest(_ point: NSPoint) -> NSView? {
        if wheelTargetsViewport, !hasNestedScroll, window?.currentEvent?.type == .scrollWheel,
           frame.contains(point), !isHiddenOrHasHiddenAncestor {
            return self
        }
        return super.hitTest(point)
    }

    override public init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layerContentsRedrawPolicy = .onSetNeedsDisplay
        drawsBackground = false
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
}

/// The system retains the drag target and autohide behavior.
public final class VaporOverlayScroller: NSScroller {
    override public class var isCompatibleWithOverlayScrollers: Bool { true }

    override public init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layerContentsRedrawPolicy = .onSetNeedsDisplay
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    // AppKit clips the paint and drag target to the native knob. Align
    // both by moving the local origin, keeping the frame inside the pane.
    override public func layout() {
        super.layout()
        let knob = rect(for: .knob)
        guard !knob.isEmpty else { return }
        let x = knob.maxX - bounds.width
        if bounds.minX != x { bounds.origin.x = x }
    }

    override public func drawKnobSlot(in slotRect: NSRect, highlight flag: Bool) {}

    override public func drawKnob() {
        guard let thumb = VaporScrollThumb.frame(in: bounds, knob: rect(for: .knob)) else { return }
        let path = NSBezierPath(roundedRect: thumb, xRadius: 2, yRadius: 2)
        let contrast = NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast
        let ink = (superview as? VaporOverlayScrollView)?.indicatorInk ?? NSColor.labelColor
        ink.withAlphaComponent(contrast ? 0.8 : 0.42).setFill()
        path.fill()
    }
}

/// One viewport for hosted documents, editors, and selectable native text.
/// AppKit can change the system scroller preference while a window is open.
open class VaporOverlayScrollView: NSScrollView {
    open var indicatorInk: NSColor { .labelColor }

    public override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        contentView = VaporGPUClipView(frame: .zero)
        automaticallyAdjustsContentInsets = false
        wantsLayer = true
        layerContentsRedrawPolicy = .onSetNeedsDisplay
        drawsBackground = false
        borderType = .noBorder
        hasVerticalScroller = true
        hasHorizontalScroller = false
        autohidesScrollers = true
        scrollerStyle = .overlay
        verticalScroller = VaporOverlayScroller()
        verticalScrollElasticity = .automatic
        horizontalScrollElasticity = .none
        usesPredominantAxisScrolling = true
    }

    @available(*, unavailable)
    public required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    public final override var scrollerStyle: NSScroller.Style {
        get { .overlay }
        set { super.scrollerStyle = .overlay }
    }
}
#endif
