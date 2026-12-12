// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

/// Semantic events from Vapor UI's mobile-haptics-v1 fixture.
/// spec[impl ui.seam.data]
public enum VaporHapticEvent: String, CaseIterable, Sendable {
    case selectionChanged = "SELECTION_CHANGED"
    case actionsRevealed = "ACTIONS_REVEALED"
    case completed = "COMPLETED"
    case failed = "FAILED"
    case needsYou = "NEEDS_YOU"

    /// Only a move between choices has a direction. Binding and clearing are silent.
    public static func selection<Value: Equatable>(from before: Value?, to after: Value?) -> Self? {
        guard let before, let after, before != after else { return nil }
        return .selectionChanged
    }
}

/// Choose a native iOS pattern only while feedback is active and available.
/// Android maps the same events to view constants in its native adapter.
public struct VaporHapticPolicy: Sendable {
    public enum Pattern: String, Sendable {
        case selection, lightImpact, success, error, warning
    }

    public let canPlay: Bool

    public init(enabled: Bool, active: Bool, recording: Bool, supported: Bool) {
        canPlay = enabled && active && !recording && supported
    }

    public func pattern(for event: VaporHapticEvent) -> Pattern? {
        guard canPlay else { return nil }
        return switch event {
        case .selectionChanged: .selection
        case .actionsRevealed: .lightImpact
        case .completed: .success
        case .failed: .error
        case .needsYou: .warning
        }
    }
}
