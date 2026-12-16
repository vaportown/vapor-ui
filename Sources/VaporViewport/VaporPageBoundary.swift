// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

#if os(macOS)
import AppKit
public typealias VaporBoundaryView = NSView
#elseif os(iOS)
import UIKit
public typealias VaporBoundaryView = UIView
#endif

#if os(macOS) || os(iOS)
/// Place this transparent marker at the end of a section or behind its
/// continuation button. Use the query and cursor as the ID. A failed request
/// can be retried by the button without starting an automatic retry loop.
/// spec[impl ui.surfaces.shared]
@MainActor
public final class VaporPageBoundary: VaporBoundaryView {
    private var demand = PageDemand()
    private var cursor: AnyHashable?
    private var action: (@MainActor () -> Void)?
    private var scheduled = false

    public override init(frame: CGRect) {
        super.init(frame: frame)
        #if os(macOS)
        wantsLayer = true
        layerContentsRedrawPolicy = .onSetNeedsDisplay
        setAccessibilityElement(false)
        #else
        isUserInteractionEnabled = false
        isAccessibilityElement = false
        #endif
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    /// Nil suspends automatic loading. To restart the same query from scratch,
    /// include a new generation in the ID.
    public func update(id: AnyHashable?, action: @escaping @MainActor () -> Void) {
        cursor = id
        self.action = id == nil ? nil : action
        schedule()
    }

    // SwiftUI can change the action, cursor, and document height in one update.
    // Read the final geometry outside the layout pass, once per run-loop turn.
    private func schedule() {
        guard !scheduled, cursor != nil, action != nil, window != nil else { return }
        scheduled = true
        Task { @MainActor [weak self] in
            guard let self else { return }
            scheduled = false
            guard let cursor, let viewport, window != nil, let action else { return }
            let marker = convert(bounds, to: viewport)
            guard demand.claim(cursor, marker: marker, viewport: viewport.bounds) else { return }
            self.action = nil
            action()
        }
    }

    #if os(macOS)
    private weak var clip: NSClipView?
    private var viewport: NSView? { isHiddenOrHasHiddenAncestor ? nil : clip }

    public override func hitTest(_ point: NSPoint) -> NSView? { nil }
    public override func viewDidMoveToWindow() { super.viewDidMoveToWindow(); attach() }
    public override func viewDidMoveToSuperview() { super.viewDidMoveToSuperview(); attach() }
    public override func viewDidUnhide() { super.viewDidUnhide(); schedule() }
    public override func setFrameOrigin(_ point: NSPoint) { super.setFrameOrigin(point); schedule() }
    public override func setFrameSize(_ size: NSSize) { super.setFrameSize(size); schedule() }

    private func attach() {
        let next = window == nil ? nil : enclosingScrollView?.contentView
        if clip !== next {
            let center = NotificationCenter.default
            center.removeObserver(self, name: NSView.boundsDidChangeNotification, object: clip)
            center.removeObserver(self, name: NSView.frameDidChangeNotification, object: clip)
            clip = next
            if let next {
                next.postsBoundsChangedNotifications = true
                next.postsFrameChangedNotifications = true
                for name in [NSView.boundsDidChangeNotification, NSView.frameDidChangeNotification] {
                    center.addObserver(self, selector: #selector(moved), name: name, object: next)
                }
            }
        }
        schedule()
    }

    @objc private func moved() { schedule() }
    #else
    private weak var scroll: UIScrollView?
    private var observations: [NSKeyValueObservation] = []
    private var viewport: UIView? {
        var ancestor: UIView? = self
        while let view = ancestor {
            if view.isHidden || view.alpha == 0 { return nil }
            ancestor = view.superview
        }
        return scroll
    }

    public override func didMoveToWindow() { super.didMoveToWindow(); attach() }
    public override func didMoveToSuperview() { super.didMoveToSuperview(); attach() }
    public override func layoutSubviews() { super.layoutSubviews(); schedule() }
    public override var center: CGPoint { didSet { schedule() } }

    private func attach() {
        var ancestor = window == nil ? nil : superview
        while let view = ancestor, !(view is UIScrollView) { ancestor = view.superview }
        let next = ancestor as? UIScrollView
        if scroll !== next {
            observations.removeAll()
            scroll = next
            if let next {
                // Leave the scroll delegate to the host, including its keyboard
                // dismissal, scroll thumb, and pull-to-refresh behavior.
                observations = [
                    next.observe(\.contentOffset) { [weak self] _, _ in MainActor.assumeIsolated { self?.schedule() } },
                    next.observe(\.bounds) { [weak self] _, _ in MainActor.assumeIsolated { self?.schedule() } },
                    next.observe(\.contentSize) { [weak self] _, _ in MainActor.assumeIsolated { self?.schedule() } },
                ]
            }
        }
        schedule()
    }
    #endif
}
#endif
