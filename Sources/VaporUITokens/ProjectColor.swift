// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

extension VaporColorRole {
    /// Resolves the persisted project slot without deriving a new assignment.
    public static func project(slot: Int) -> Self? {
        Self(rawValue: "project.slot\(slot)")
    }
}
