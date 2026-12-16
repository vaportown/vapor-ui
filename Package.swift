// swift-tools-version: 6.0
// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import PackageDescription

let package = Package(
    name: "VaporUITokens",
    platforms: [.macOS(.v14), .iOS(.v17)],
    products: [
        .library(name: "VaporUITokens", targets: ["VaporUITokens"]),
        .library(name: "VaporViewport", targets: ["VaporViewport"]),
        .library(name: "VaporUISelections", targets: ["VaporUISelections"]),
    ],
    targets: [
        .target(name: "VaporUITokens", resources: [.copy("Resources/Plex")]),
        .target(name: "VaporViewport"),
        .testTarget(name: "VaporViewportTests", dependencies: ["VaporViewport"]),
        .target(name: "CVaporSelectionDigest", linkerSettings: [.linkedLibrary("crypto", .when(platforms: [.linux]))]),
        .target(name: "VaporUISelections", dependencies: ["CVaporSelectionDigest"]),
        .testTarget(name: "VaporUISelectionsTests", dependencies: ["VaporUISelections"]),
        .testTarget(name: "VaporUITokensTests", dependencies: ["VaporUITokens"]),
    ]
)
